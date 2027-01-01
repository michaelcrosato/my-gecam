// Headless Chrome driver for WebGPU pages. Node 24, no dependencies.
//
//   import { launch } from './chrome.mjs';
//   const browser = await launch();                 // finds the GPU, falls back to SwiftShader, says which
//   console.log(browser.gpu.summary);
//   const page = await browser.newPage({ width: 960, height: 720 });
//   await page.goto('game.html');
//   await page.clock.stop();
//   await page.clock.step(60);                      // 60 frames of exactly 1/60 s
//   await page.screenshot('shot.png');              // the WebGPU canvas itself, not a picture of the page
//   await browser.close();
//
// Chrome is driven over two pipes, not a port. When this process dies, even by SIGKILL, the pipes close and
// Chrome quits by itself. Everything that waits has a time limit, and close() never hangs: it asks, then
// terminates, then kills the whole process group, then looks for leftovers by their profile directory.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findChrome as whichChrome } from './find-chrome.mjs'; import { encodePng } from './png.mjs';

const HOOK = readFileSync(new URL('./page-hook.js', import.meta.url), 'utf8');
const PREFIX = 'gc-chrome-';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isWin = process.platform === 'win32';

export class DriverError extends Error {
  constructor(message, detail) { super(message); this.name = 'DriverError'; Object.assign(this, detail); }
}

export function findChrome() {
  const env = process.env.CHROME_PATH;
  if (env) { if (existsSync(env)) return env; throw new DriverError(`CHROME_PATH points to ${env}, which does not exist`); }
  const found = whichChrome(); if (found) return found;
  throw new DriverError('Chrome was not found.\n  Fix: ./setup fetches one, or set CHROME_PATH to its executable.');
}

const COMMON = [
  '--headless=new', '--remote-debugging-pipe', '--no-first-run', '--no-default-browser-check', '--mute-audio',
  '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update', '--disable-default-apps',
  '--disable-breakpad', '--metrics-recording-only', '--password-store=basic', '--use-mock-keychain', '--hide-scrollbars',
  '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding',
  '--force-color-profile=srgb', '--enable-unsafe-webgpu',
];
// Chrome reads only the last --enable-features and --disable-features, so all of them are merged into one each.
export const MODES = {
  gpu: {
    linux: { flags: ['--use-angle=vulkan', '--disable-vulkan-surface'], enable: ['Vulkan'] },
    darwin: { flags: ['--use-angle=metal'], enable: [] },
    win32: { flags: ['--use-angle=d3d11'], enable: [] },
  },
  swiftshader: {
    linux: { flags: ['--use-webgpu-adapter=swiftshader', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], enable: ['Vulkan'] },
    darwin: { flags: ['--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader'], enable: [] },
    win32: { flags: ['--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader'], enable: [] },
  },
};
const SOFTWARE = /swiftshader|llvmpipe|lavapipe|softpipe|basic render/i;

// ------------------------------------------------------------------ processes left behind
const live = new Set(); // browsers of this process that are still running
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

// Every process of a Chrome that has this profile directory: each of them says so. Whoever only has it, or what lies in or beside it, among his arguments is somebody else.
function processesOf(dir) {
  const found = [], says = `--user-data-dir=${dir}`, its = (line) => { const at = line.indexOf(says); return at >= 0 && /^(?:[\0\s]|$)/.test(line.slice(at + says.length)); };
  if (process.platform === 'linux') {
    for (const p of readdirSync('/proc')) {
      if (!/^\d+$/.test(p) || +p === process.pid) continue;
      try { if (its(readFileSync(`/proc/${p}/cmdline`, 'latin1'))) found.push(+p); } catch {}
    }
  } else if (!isWin) {
    try {
      for (const l of execFileSync('ps', ['-axo', 'pid=,args='], { encoding: 'utf8', timeout: 3000 }).split('\n'))
        if (its(l)) { const pid = parseInt(l, 10); if (pid && pid !== process.pid) found.push(pid); }
    } catch {}
  }
  return found;
}
function killTree(browser, signal) {
  const pid = browser.child?.pid;
  if (!pid) return;
  if (isWin) { try { execFileSync('taskkill', ['/T', '/F', '/PID', String(pid)], { stdio: 'ignore', timeout: 5000 }); } catch {} return; }
  try { process.kill(-pid, signal); } catch {} // the whole group: Chrome was started as its leader
}
function killNow(browser) {
  killTree(browser, 'SIGKILL');
  if (browser.child?.pid) for (const p of processesOf(browser.profile)) try { process.kill(p, 'SIGKILL'); } catch {} // one that never started has left nobody behind
  try { rmSync(browser.root, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }); } catch {}
  live.delete(browser);
}
let guarded = false;
function guardExit() {
  if (guarded) return;
  guarded = true;
  process.on('exit', () => { for (const b of [...live]) killNow(b); });
  for (const [sig, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]])
    process.on(sig, () => { for (const b of [...live]) killNow(b); process.exit(code); });
}
// Profiles of drivers that were killed with SIGKILL: their Chrome is gone, only the directory is left.
function sweepStale(base) {
  let names = [];
  try { names = readdirSync(base); } catch { return; }
  for (const n of names) {
    const m = n.match(/^gc-chrome-(\d+)-/);
    if (m && !alive(+m[1])) try { rmSync(join(base, n), { recursive: true, force: true }); } catch {}
  }
}

// ------------------------------------------------------------------ DevTools protocol over pipes
class Cdp {
  #out; #pending = new Map(); #id = 0; #parts = []; #listeners = new Map(); closed = null; timeout = 30000;
  constructor(out, input) {
    this.#out = out;
    out.on('error', (e) => this.fail(new DriverError(`Chrome's pipe broke: ${e.message}`)));
    input.on('data', (d) => this.#read(d));
    input.on('error', () => {});
    input.on('close', () => this.fail(new DriverError('Chrome closed its pipe')));
  }
  #read(chunk) {
    let i;
    while ((i = chunk.indexOf(0)) >= 0) {
      this.#parts.push(chunk.subarray(0, i));
      const text = this.#parts.length === 1 ? this.#parts[0].toString() : Buffer.concat(this.#parts).toString();
      this.#parts = [];
      chunk = chunk.subarray(i + 1);
      this.#message(JSON.parse(text));
    }
    if (chunk.length) this.#parts.push(chunk);
  }
  #message(m) {
    if (m.id) {
      const p = this.#pending.get(m.id);
      if (!p) return; // answered after its time limit
      this.#pending.delete(m.id); clearTimeout(p.timer);
      m.error ? p.reject(new DriverError(`${p.method}: ${m.error.message}${m.error.data ? ` (${m.error.data})` : ''}`)) : p.resolve(m.result);
      return;
    }
    for (const key of [`${m.sessionId ?? ''}:${m.method}`, `*:${m.method}`])
      for (const f of [...(this.#listeners.get(key) ?? [])]) f(m.params, m.sessionId);
  }
  // session '' is the browser itself, '*' hears every session
  on(method, fn, session = '') {
    const key = `${session}:${method}`;
    if (!this.#listeners.has(key)) this.#listeners.set(key, new Set());
    this.#listeners.get(key).add(fn);
    return () => this.#listeners.get(key)?.delete(fn);
  }
  send(method, params = {}, session, timeout = this.timeout) {
    if (this.closed) return Promise.reject(this.closed);
    return new Promise((resolve, reject) => {
      const id = ++this.#id;
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new DriverError(`${method} did not answer within ${timeout} ms`, { timedOut: true }));
      }, timeout);
      this.#pending.set(id, { resolve, reject, timer, method });
      this.#out.write(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }) + '\0');
    });
  }
  fail(error) {
    if (this.closed) return;
    this.closed = error;
    for (const p of this.#pending.values()) { clearTimeout(p.timer); p.reject(error); }
    this.#pending.clear();
  }
}

// ------------------------------------------------------------------ launch
/**
 * @param {object} o
 * @param {'auto'|'gpu'|'swiftshader'} [o.gpu]  auto tries the graphics card and falls back to software
 * @param {number} [o.timeout]    limit for one protocol call and for launching, ms (30000)
 * @param {number} [o.lifetime]   kill Chrome after this many ms whatever happens (none)
 * @param {boolean} [o.uncapped]  no 60 fps limit
 * @param {string[]} [o.args]     more Chrome flags; --enable-features and --disable-features are merged
 * @param {string[]} [o.drop]     Chrome flags of the chosen mode to leave out
 * @param {object} [o.env]        more environment variables for Chrome
 * @param {string} [o.chrome]     path of the executable
 * @param {string} [o.tmp]        where the throw-away profile goes
 * @param {string} [o.profile]    instead of that a profile of one's own, for whoever comes back to what a page has kept there; it stays when Chrome is closed
 * @param {(line:string)=>void} [o.log]
 */
export async function launch(o = {}) {
  const want = o.gpu ?? process.env.GC_GPU ?? 'auto';
  if (!['auto', 'gpu', 'swiftshader'].includes(want)) throw new DriverError(`gpu must be auto, gpu or swiftshader, not ${want}`);
  // Where there is a card it is asked twice before anything is drawn in software: one that has much to do gives nothing now and then, and a game drawn by the processor takes twenty times as long.
  const tries = want === 'auto' ? [...(hasCard() ? ['gpu'] : []), 'gpu', 'swiftshader'] : [want];
  const reasons = [];
  for (const [n, mode] of tries.entries()) {
    let browser; if (n && mode === 'gpu') await sleep(1000);
    try {
      browser = await start(mode, o);
      const info = await probe(browser, mode);
      const hardware = info.adapter && !info.software;
      if (mode === 'gpu' && !hardware) {
        const why = info.adapter ? `only a software adapter was offered (${info.adapter.architecture || info.adapter.vendor})` : `no adapter (${info.error ?? 'requestAdapter gave null'}; Chrome says webgpu is ${info.feature})`;
        if (!reasons.includes(why)) reasons.push(why);
        await browser.close();
        if (want === 'gpu') throw new DriverError(`WebGPU on the graphics card is not available: ${why}`);
        continue;
      }
      if (!info.adapter) { await browser.close(); throw new DriverError(`SwiftShader gave no WebGPU adapter: ${info.error ?? 'null'}`); }
      const name = info.deviceString.match(/\(([^()]*(?:GeForce|Radeon|Arc|Graphics|Apple|Adreno|Mali|Quadro|RTX|Tesla)[^()]*)/)?.[1]?.replace(/^NVIDIA NVIDIA/, 'NVIDIA').trim();
      browser.gpu = {
        mode, hardware: !!hardware, ...info.adapter, device: name || info.deviceString, driver: info.driverVersion, warmupTries: info.tries, reasons,
        summary: hardware
          ? `GPU: ${name || info.adapter.vendor} (${info.adapter.vendor}/${info.adapter.architecture}, driver ${info.driverVersion})`
          : `SOFTWARE: SwiftShader on the CPU, slow${reasons.length ? `, because ${reasons.join('; ')}` : ' as requested'}`,
      };
      o.log?.(browser.gpu.summary);
      return browser;
    } catch (e) {
      if (browser) await browser.close(); else if (tries[n + 1] === mode) tries.splice(n + 1, 1); // what never starts has been tried often enough
      if (n === tries.length - 1 || want !== 'auto') throw e;
      if (!reasons.includes(e.message)) reasons.push(e.message);
    }
  }
}

/** Does this machine have something that looks like a graphics card? Elsewhere than on Linux it always has. */
const hasCard = () => process.platform !== 'linux' || ['/dev/dri', '/dev/nvidia0', '/dev/dxg'].some((p) => existsSync(p));
// Containers, root shells and some Linux systems do not let Chrome build its sandbox. The only pages opened here are the
// agent's own local games, so it then runs without one instead of not at all.
let sandbox = !(process.platform === 'linux' && process.getuid?.() === 0);
/** How often a Chrome that breaks down while it starts is started. On a machine with much to do that happens now and then ("Failed to receive boot message from zygote"), says nothing about the graphics card, and the next one starts. */
const STARTS = 4;
async function start(mode, o) {
  for (let n = 1; ; n++) try { return await startOnce(mode, o); } catch (e) {
    // The zygote is what the sandbox is built round: when it has died twice, the third time does without.
    if (sandbox && (/sandbox/i.test(e.said ?? '') || (n > 1 && /zygote/i.test(e.said ?? '')))) { sandbox = false; if (n < STARTS) continue; }
    if (!e.broke || n >= STARTS || /error while loading/.test(e.said)) throw e; await sleep(250 * n);
  }
}
async function startOnce(mode, o) {
  guardExit();
  const chrome = o.chrome ?? findChrome(), base = resolve(o.tmp ?? tmpdir()); // before there is a folder that somebody would have to clear away
  mkdirSync(base, { recursive: true });
  sweepStale(base);
  const root = mkdtempSync(join(base, `${PREFIX}${process.pid}-`)), profile = o.profile ? resolve(o.profile) : join(root, 'profile');
  const spec = MODES[mode][process.platform] ?? MODES[mode].linux;
  const enable = [...spec.enable], disable = ['Translate', 'MediaRouter', 'OptimizationHints', 'LocalNetworkAccessChecks'], extra = [];
  for (const a of [...(o.args ?? [])]) {
    if (a.startsWith('--enable-features=')) enable.push(...a.slice(18).split(','));
    else if (a.startsWith('--disable-features=')) disable.push(...a.slice(19).split(','));
    else extra.push(a);
  }
  const args = [
    ...[...COMMON, ...spec.flags].filter((f) => !o.drop?.includes(f)), `--user-data-dir=${profile}`,
    ...(o.autoplay === false ? [] : ['--autoplay-policy=no-user-gesture-required']),
    ...(o.uncapped ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : []),
    ...(enable.length ? [`--enable-features=${enable.join(',')}`] : []), `--disable-features=${disable.join(',')}`,
    ...(sandbox ? [] : ['--no-sandbox']), ...extra, 'about:blank',
  ];
  // Chrome puts a socket into the folder for temporary files, and a socket's path may have some 107 letters: whoever works far down in folders of long names had no browser at all. Told from its own folder the way is short.
  const deep = !isWin && Buffer.byteLength(tmpdir()) > 60; if (deep) mkdirSync(join(root, 't'));
  const child = spawn(chrome.includes('/') ? resolve(chrome) : chrome, args, {
    ...(deep ? { cwd: root } : {}), stdio: ['ignore', 'pipe', 'pipe', 'pipe', 'pipe'], detached: !isWin,
    // Chrome keeps some files outside its profile; pointing HOME-like paths at the throw-away folder keeps the user's own clean.
    // Without the session bus it also stays in the control group it was started in, so that a memory limit set for us holds for it as well.
    env: { ...process.env, DBUS_SESSION_BUS_ADDRESS: 'disabled:', XDG_CONFIG_HOME: join(root, 'config'), XDG_CACHE_HOME: join(root, 'cache'), ...(deep ? { TMPDIR: './t' } : {}), ...o.env },
  });
  const browser = new Browser(child, root, profile, o);
  live.add(browser);
  await new Promise((ok, no) => { child.once('spawn', ok); child.once('error', (e) => { killNow(browser); no(new DriverError(`Chrome did not start: ${e.message}`)); }); });
  browser.connect();
  if (o.lifetime) browser.armLifetime(o.lifetime);
  try { browser.version = (await browser.cdp.send('Browser.getVersion', {}, undefined, o.timeout ?? 30000)).product; }
  catch (e) {
    const broke = await Promise.race([browser.exit.then(() => true), sleep(500).then(() => false)]), said = browser.stderrTail(200); await browser.close(); // its pipe may be shut a moment before it has gone
    const why = said.split('\n').find((l) => /FATAL|ERROR|error while loading/.test(l)) ?? said.split('\n').slice(-3).join('\n');
    throw new DriverError(`Chrome did not answer after starting: ${e.message}${why ? `\n${why}` : ''}`, { said, broke });
  }
  await browser.cdp.send('Target.setDiscoverTargets', { discover: true });
  return browser;
}

// The first requestAdapter() of a fresh browser gives null once, so asking again belongs to a correct probe.
async function probe(browser, mode) {
  const file = join(browser.root, 'probe.html');
  writeFileSync(file, '<!doctype html><meta charset=utf-8><title>probe</title>');
  const page = await browser.newPage({ hook: false });
  try {
    await page.goto(file);
    const ask = (tries) => page.eval(async (n) => {
      if (!navigator.gpu) return { error: 'navigator.gpu is missing' };
      for (let i = 1; i <= n; i++) {
        const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null);
        if (a) return { tries: i, adapter: { vendor: a.info.vendor, architecture: a.info.architecture, description: a.info.description, fallback: !!a.info.isFallbackAdapter, features: [...a.features].sort(), limits: Object.fromEntries(['maxTextureDimension2D', 'maxTextureArrayLayers', 'maxBufferSize', 'maxStorageBufferBindingSize', 'maxStorageBuffersPerShaderStage', 'maxComputeInvocationsPerWorkgroup', 'maxColorAttachmentBytesPerSample'].map((k) => [k, a.limits[k]])) } };
        await new Promise((r) => setTimeout(r, 40 * i));
      }
      return { error: `requestAdapter gave null ${n} times` };
    }, tries);
    let adapter = await ask(4);
    const sys = await browser.cdp.send('SystemInfo.getInfo').catch(() => null);
    // Slow machines get more patience, but not when Chrome itself has switched WebGPU off.
    if (!adapter.adapter && !/^(disabled|unavailable_off)/.test(sys?.gpu.featureStatus?.webgpu ?? '')) adapter = await ask(12);
    const dev = sys?.gpu.devices[0] ?? {};
    const a = adapter.adapter;
    return { ...adapter, deviceString: dev.deviceString ?? '', driverVersion: dev.driverVersion ?? '?', feature: sys?.gpu.featureStatus?.webgpu ?? '?',
      software: a && (a.fallback || SOFTWARE.test(`${a.vendor} ${a.architecture} ${a.description}`)) };
  } finally { await page.close(); }
}

export class Browser {
  gpu = null; version = ''; pages = new Set(); exited = null;
  #err = []; #closing = null; #life = null;
  constructor(child, root, profile, options) {
    Object.assign(this, { child, root, profile, options });
    this.exit = new Promise((r) => child.once('exit', (code, signal) => { this.exited = { code, signal }; r(this.exited); }));
    child.once('exit', () => this.cdp?.fail(new DriverError(`Chrome exited (${this.exited.signal ?? this.exited.code})${this.dying ? `: ${this.dying}` : ''}`, { chromeExited: true })));
    const keep = (d) => { for (const l of String(d).split('\n')) if (l.trim() && !/artificially reduced|loader_get_json/.test(l)) { this.#err.push(l); if (this.#err.length > 200) this.#err.shift(); } };
    child.stderr.on('data', keep); child.stdout.on('data', keep);
  }
  connect() { this.cdp = new Cdp(this.child.stdio[3], this.child.stdio[4]); this.cdp.timeout = this.options.timeout ?? 30000; }
  stderrTail(n = 8) { return this.#err.slice(-n).join('\n'); }
  armLifetime(ms) {
    clearTimeout(this.#life);
    this.#life = setTimeout(() => { this.dying = `its lifetime of ${ms} ms is over`; this.cdp.fail(new DriverError(`Chrome was killed: ${this.dying}`, { timedOut: true })); this.kill(); }, ms);
    this.#life.unref();
  }
  async newPage(o = {}) {
    const { targetId } = await this.cdp.send('Target.createTarget', { url: 'about:blank', newWindow: true, width: o.width ?? 960, height: o.height ?? 720 });
    const { sessionId } = await this.cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const page = new Page(this, targetId, sessionId, o);
    this.pages.add(page);
    await page.init();
    return page;
  }
  processes() { return processesOf(this.profile); }
  kill() { killNow(this); }
  /** Always resolves. Says how Chrome went: 'quit', 'SIGTERM' or 'SIGKILL', and which processes had to be killed by hand. */
  close({ grace = 2500 } = {}) { return (this.#closing ??= this.#close(grace)); }
  async #close(grace) {
    clearTimeout(this.#life);
    const t0 = performance.now(), gone = () => this.exited !== null;
    const within = (ms) => { let t; return Promise.race([this.exit, new Promise((r) => { t = setTimeout(r, ms); })]).finally(() => clearTimeout(t)); }; // a clock that nobody stops would keep every command two and a half seconds longer
    let how = 'quit';
    if (!gone()) { this.cdp?.send('Browser.close', {}, undefined, grace).catch(() => {}); await within(grace); }
    if (!gone()) { how = 'SIGTERM'; killTree(this, 'SIGTERM'); await within(1000); }
    if (!gone()) { how = 'SIGKILL'; killTree(this, 'SIGKILL'); await within(2000); }
    // Helpers normally follow within a few ms. What is still there after that is killed by name.
    let left = processesOf(this.profile);
    for (let i = 0; i < 20 && left.length; i++) { await sleep(25); left = processesOf(this.profile); }
    const swept = left;
    if (left.length) { killTree(this, 'SIGKILL'); for (const p of left) try { process.kill(p, 'SIGKILL'); } catch {} await sleep(100); }
    for (let i = 0; i < 10; i++) { try { rmSync(this.root, { recursive: true, force: true }); break; } catch { await sleep(100); } }
    this.cdp?.fail(new DriverError('the browser is closed'));
    live.delete(this);
    return { how, swept, left: processesOf(this.profile), ms: Math.round(performance.now() - t0) };
  }
  async [Symbol.asyncDispose]() { await this.close(); }
}

// ------------------------------------------------------------------ page
const text = (r) => {
  if (r.type === 'string') return r.value;
  if ('value' in r) return typeof r.value === 'object' ? JSON.stringify(r.value) : String(r.value);
  if (r.unserializableValue) return r.unserializableValue;
  if (r.subtype === 'error') return r.description;
  if (r.preview) return r.preview.subtype === 'array' ? `[${r.preview.properties.map((p) => p.value).join(', ')}${r.preview.overflow ? ', …' : ''}]` : `${r.preview.description === 'Object' ? '' : r.preview.description + ' '}{${r.preview.properties.map((p) => `${p.name}: ${p.value}`).join(', ')}${r.preview.overflow ? ', …' : ''}}`;
  return r.description ?? r.type;
};

export class Page {
  logs = []; errors = [];
  #listeners = new Set(); #offs = []; #downKeys = new Map(); #mouse = { x: 0, y: 0, buttons: 0 }; #hookId = null;
  constructor(browser, targetId, session, options) {
    Object.assign(this, { browser, targetId, session, options, cdp: browser.cdp });
    this.clock = {
      stop: (at) => this.eval((t) => __gc.stop(t ?? undefined), at ?? null),
      start: () => this.eval(() => __gc.start()),
      now: () => this.eval(() => performance.now()),
      step: (n = 1, dt = 1000 / 60, timeout) => this.evalWith({ timeout: timeout ?? Math.max(this.cdp.timeout, n * 1000) }, (a, b) => __gc.step(a, b), n, dt),
    };
    this.gamepad = {
      connect: (i = 0) => this.eval((a) => __gc.pad.connect(a), i),
      set: (state, i = 0) => this.eval((a, b) => __gc.pad.set(a, b), i, state),
      disconnect: (i = 0) => this.eval((a) => __gc.pad.disconnect(a), i),
    };
  }
  send(method, params, timeout) { return this.cdp.send(method, params, this.session, timeout); }
  on(method, fn) { const off = this.cdp.on(method, fn, this.session); this.#offs.push(off); return off; }
  /** Called with every { type, text, where } as it happens. */
  onLog(fn) { this.#listeners.add(fn); return () => this.#listeners.delete(fn); }
  #log(type, message, where = '') {
    const e = { type, text: message, where };
    this.logs.push(e);
    if (this.logs.length > 5000) this.logs.shift();
    if (type === 'error' || type === 'exception' || type.startsWith('webgpu') || type === 'wgsl' || type === 'crash') this.errors.push(e);
    for (const f of this.#listeners) f(e);
  }
  #watch(session, tag) {
    const at = (f) => (f ? `${f.url.replace(/^.*\//, '').slice(0, 80)}:${f.lineNumber + 1}` : '');
    this.#offs.push(this.cdp.on('Runtime.consoleAPICalled', (e) => this.#log(e.type === 'warning' ? 'warn' : e.type, e.args.map(text).join(' '), tag + at(e.stackTrace?.callFrames[0])), session));
    this.#offs.push(this.cdp.on('Runtime.exceptionThrown', ({ exceptionDetails: d }) => this.#log('exception', d.exception?.description ?? d.exception?.value ?? d.text, tag + at({ url: d.url ?? '', lineNumber: d.lineNumber })), session));
    // Chrome repeats some messages in its log: console calls of workers, and WebGPU errors as mere warnings.
    const twice = (e) => e.source === 'worker' || (e.source === 'rendering' && this.logs.slice(-20).some((l) => l.type === 'webgpu' && l.text.includes(e.text.trim().slice(0, 200))));
    this.#offs.push(this.cdp.on('Log.entryAdded', ({ entry: e }) => twice(e) || this.#log(e.level === 'warning' ? 'warn' : e.level, e.text + (e.url && !e.text.includes(e.url) ? ` (${e.url.slice(0, 200)})` : ''), tag + e.source), session));
  }
  async init() {
    const o = this.options, { width = 960, height = 720 } = o;
    this.#watch(this.session, '');
    this.on('Inspector.targetCrashed', () => { this.crashed = true; this.#log('crash', 'the page crashed (often: out of memory)'); });
    this.on('Runtime.bindingCalled', (e) => { if (e.name === '__gcEvent') { const { kind, text: t } = JSON.parse(e.payload); this.#log(kind, t); } });
    this.on('Page.javascriptDialogOpening', (e) => { this.#log('dialog', `${e.type}: ${e.message}`); this.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); });
    // Workers get the same console and error capture; they wait until it is in place, so nothing is missed.
    this.on('Target.attachedToTarget', ({ sessionId, targetInfo }) => {
      const tag = `[${targetInfo.type}] `;
      this.#watch(sessionId, tag);
      this.cdp.send('Runtime.enable', {}, sessionId).catch(() => {});
      this.cdp.send('Log.enable', {}, sessionId).catch(() => {});
      this.cdp.send('Runtime.runIfWaitingForDebugger', {}, sessionId).catch(() => {});
    });
    await Promise.all([
      this.send('Page.enable'), this.send('Runtime.enable'), this.send('Log.enable'),
      this.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }),
      this.send('Emulation.setFocusEmulationEnabled', { enabled: true }),
      this.setViewport({ width, height, dpr: o.dpr ?? 1, mobile: !!o.mobile }),
      ...(o.touch || o.mobile ? [this.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })] : []),
      ...(o.userAgent ? [this.send('Emulation.setUserAgentOverride', { userAgent: o.userAgent })] : []),
    ]);
    if (o.hook !== false) {
      await this.send('Runtime.addBinding', { name: '__gcEvent' });
      const options = { seed: o.seed ?? null, epoch: o.epoch ?? undefined, shaderMessages: o.shaderMessages };
      this.#hookId = (await this.send('Page.addScriptToEvaluateOnNewDocument', { source: HOOK.replace('__GC_OPTIONS__', JSON.stringify(options)) })).identifier;
    }
  }
  setViewport({ width, height, dpr = 1, mobile = false }) {
    this.viewport = { width, height, dpr, mobile };
    return this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile });
  }
  /** target: a URL, or a path of a local file. Waits for the load event, then for `until` if given. */
  async goto(target, { timeout = this.cdp.timeout, until } = {}) {
    const url = /^[a-z][a-z0-9+.-]+:/i.test(target) && !/^[a-z]:[\\/]/i.test(target) ? target : pathToFileURL(resolve(target)).href;
    let off; const t0 = performance.now();
    const loaded = new Promise((r) => { off = this.on('Page.loadEventFired', r); });
    try {
      const r = await this.send('Page.navigate', { url }, timeout);
      if (r.errorText) throw new DriverError(`cannot open ${url}: ${r.errorText}`);
      await this.#limit(loaded, timeout, `${url} did not finish loading`);
    } finally { off(); }
    if (until) await this.waitFor(until, { timeout: Math.max(1, timeout - (performance.now() - t0)) });
    return url;
  }
  async #limit(promise, ms, what) {
    let timer; const gone = this.cdp;
    const limit = new Promise((_, no) => { timer = setTimeout(() => no(new DriverError(`${what} within ${ms} ms${this.tail()}`, { timedOut: true })), ms); });
    // A crash or an exit of Chrome must end the wait too, not only the timer.
    const watch = new Promise((_, no) => { const t = setInterval(() => { if (gone.closed) { clearInterval(t); no(gone.closed); } else if (this.crashed) { clearInterval(t); no(new DriverError(`the page crashed${this.tail()}`)); } }, 50); promise.finally(() => clearInterval(t)).catch(() => {}); limit.catch(() => clearInterval(t)); });
    try { return await Promise.race([promise, limit, watch]); } finally { clearTimeout(timer); }
  }
  tail(n = 5) { const l = (this.errors.length ? this.errors : this.logs).slice(-n).map((e) => `  ${e.type}: ${e.text.slice(0, 400)}`); return l.length ? `\nLast messages of the page:\n${l.join('\n')}` : ''; }
  eval(fn, ...args) { return this.evalWith({}, fn, ...args); }
  async evalWith({ timeout = this.cdp.timeout, gesture = true } = {}, fn, ...args) {
    const expression = typeof fn === 'function' ? `(${fn})(${args.map((a) => (a === undefined ? 'undefined' : JSON.stringify(a))).join(',')})` : String(fn);
    if (this.crashed) throw new DriverError(`the page has crashed${this.tail()}`);
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: gesture }, timeout);
    if (r.exceptionDetails) { const d = r.exceptionDetails; throw new DriverError(`in the page: ${d.exception?.description ?? d.exception?.value ?? d.text}`); }
    return r.result.value;
  }
  /** fn runs in the page until it gives something truthy, which is returned. */
  async waitFor(fn, { timeout = this.cdp.timeout, poll = 50 } = {}, ...args) {
    const t0 = performance.now();
    for (;;) {
      const v = await this.evalWith({ timeout: Math.max(1, timeout - (performance.now() - t0)) }, fn, ...args);
      if (v) return v;
      if (performance.now() - t0 > timeout) throw new DriverError(`waited ${timeout} ms in vain for ${String(fn).slice(0, 120)}${this.tail()}`, { timedOut: true });
      await sleep(poll);
    }
  }
  /** Raw pixels of the WebGPU canvas: { width, height, data } with 4 bytes per pixel, RGBA. */
  async pixels({ selector, step, dt = 1000 / 60, timeout } = {}) {
    const r = await this.evalWith({ timeout }, async (sel, n, d) => {
      const s = n === null && !__gc.clock.stopped ? await __gc.capture(sel ?? undefined) : await __gc.step(n ?? 1, n === null ? 0 : d, { grab: sel ?? '' });
      return { width: s.width, height: s.height, data: __gc.base64(s.data) };
    }, selector ?? null, step ?? null, dt);
    return { width: r.width, height: r.height, data: Buffer.from(r.data, 'base64') };
  }
  /**
   * Saves a PNG and returns its bytes. source 'canvas' (default): the exact pixels of the WebGPU canvas; if the clock is
   * stopped, the page draws the current moment once more without time passing. source 'page': the page with its HTML,
   * with the canvas pixels put in by hand, because headless Chrome on a graphics card leaves WebGPU canvases black.
   */
  async screenshot(path, { source = 'canvas', ...o } = {}) {
    let png;
    if (source === 'page') {
      if (this.#hookId) await this.eval(() => __gc.cover());
      try { png = Buffer.from((await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, ...o })).data, 'base64'); }
      finally { if (this.#hookId) await this.eval(() => __gc.undo()).catch(() => {}); }
    }
    else { const s = await this.pixels(o); png = encodePng(s.data, s.width, s.height); }
    if (path) { mkdirSync(dirname(resolve(path)), { recursive: true }); writeFileSync(path, png); }
    return png;
  }

  // ---------------------------------------------------------------- input
  get #modifiers() { const d = this.#downKeys; const has = (...c) => c.some((x) => d.has(x)); return (has('AltLeft', 'AltRight') ? 1 : 0) | (has('ControlLeft', 'ControlRight') ? 2 : 0) | (has('MetaLeft', 'MetaRight') ? 4 : 0) | (has('ShiftLeft', 'ShiftRight') ? 8 : 0); }
  /** Keys are KeyboardEvent.code names: KeyW, ArrowUp, ShiftLeft, Space, Digit1, F5 … */
  keyDown(code) {
    const k = keyOf(code), repeat = this.#downKeys.has(code); this.#downKeys.set(code, k);
    const shifted = this.#modifiers & 8 && k.shift ? k.shift : k.key;
    const typed = shifted.length === 1 && !(this.#modifiers & 6) ? shifted : k.code === 'Enter' ? '\r' : undefined;
    return this.send('Input.dispatchKeyEvent', { type: typed ? 'keyDown' : 'rawKeyDown', code, key: shifted, windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk, location: k.location, isKeypad: k.location === 3, autoRepeat: repeat, modifiers: this.#modifiers, ...(typed ? { text: typed, unmodifiedText: k.key.length === 1 ? k.key : typed } : {}) });
  }
  keyUp(code) {
    const k = keyOf(code); this.#downKeys.delete(code);
    return this.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: k.key, windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk, location: k.location, modifiers: this.#modifiers });
  }
  async press(code, holdMs = 0) { await this.keyDown(code); if (holdMs) await sleep(holdMs); await this.keyUp(code); }
  async releaseAll() { for (const c of [...this.#downKeys.keys()]) await this.keyUp(c); }
  type(string) { return this.send('Input.insertText', { text: string }); }
  async #mouseEvent(type, extra) { return this.send('Input.dispatchMouseEvent', { type, x: this.#mouse.x, y: this.#mouse.y, buttons: this.#mouse.buttons, modifiers: this.#modifiers, pointerType: 'mouse', ...extra }); }
  mouseMove(x, y) { this.#mouse.x = x; this.#mouse.y = y; return this.#mouseEvent('mouseMoved', {}); }
  /**
   * Relative movement, as a locked pointer reports it: whole pixels, any distance, also far outside the window.
   * The browser hands mouse moves to the page once per screen frame, so each awaited call takes up to 16 ms. fast
   * makes the event inside the page at once instead; it carries the same fields, but isTrusted is false.
   */
  mouseBy(dx, dy, { fast = false } = {}) {
    this.#mouse.x += dx; this.#mouse.y += dy;
    if (!fast) return this.#mouseEvent('mouseMoved', {});
    return this.eval((x, y, dX, dY, buttons) => {
      const el = document.pointerLockElement ?? document.elementFromPoint(x, y) ?? document.body;
      const init = { bubbles: true, composed: true, cancelable: true, view: window, clientX: x, clientY: y, movementX: dX, movementY: dY, buttons, pointerType: 'mouse', pointerId: 1, isPrimary: true };
      el.dispatchEvent(new PointerEvent('pointermove', init)); el.dispatchEvent(new MouseEvent('mousemove', init));
    }, this.#mouse.x, this.#mouse.y, dx, dy, this.#mouse.buttons);
  }
  mouseDown(button = 'left') { this.#mouse.buttons |= BUTTONS[button]; return this.#mouseEvent('mousePressed', { button, clickCount: 1 }); }
  mouseUp(button = 'left') { this.#mouse.buttons &= ~BUTTONS[button]; return this.#mouseEvent('mouseReleased', { button, clickCount: 1 }); }
  async click(x, y, button = 'left') { await this.mouseMove(x, y); await this.mouseDown(button); await this.mouseUp(button); }
  wheel(dx, dy) { return this.#mouseEvent('mouseWheel', { deltaX: dx, deltaY: dy }); }
  /**
   * points: [{ id, x, y }] that are on the glass now. Whoever is not among them any more is lifted where he was last; the others may move meanwhile, and new ones come. An empty list lifts
   * all fingers. Needs { touch: true } or { mobile: true }.
   */
  async touch(points) {
    const before = this.touching ?? new Map(), after = new Map(points.map((p, i) => [p.id ?? i, { id: p.id ?? i, x: p.x, y: p.y, radiusX: 8, radiusY: 8, force: p.force ?? 1 }]));
    this.touching = after;
    const gone = [...before.values()].filter((p) => !after.has(p.id)), here = [...after.values()], modifiers = this.#modifiers, sent = [], send = (type, touchPoints) => sent.push(this.send('Input.dispatchTouchEvent', { type, touchPoints, modifiers }));
    // Chrome lifts the fingers that a touchEnd names, not those it leaves out, and all of them where it names nobody. Both are on their way before anybody waits: a tap is two calls at once.
    if (gone.length) send('touchEnd', here.length ? gone : []);
    if (here.length) send(here.some((p) => !before.has(p.id)) ? 'touchStart' : 'touchMove', here);
    await Promise.all(sent);
  }
  async close() {
    for (const f of this.#offs) f();
    this.browser.pages.delete(this);
    await this.cdp.send('Target.closeTarget', { targetId: this.targetId }, undefined, 3000).catch(() => {});
  }
}

const BUTTONS = { left: 1, right: 2, middle: 4, back: 8, forward: 16 };
const KEYS = {
  Enter: ['Enter', 13], Escape: ['Escape', 27], Backspace: ['Backspace', 8], Tab: ['Tab', 9], Space: [' ', 32], Delete: ['Delete', 46], Insert: ['Insert', 45],
  Home: ['Home', 36], End: ['End', 35], PageUp: ['PageUp', 33], PageDown: ['PageDown', 34], ArrowLeft: ['ArrowLeft', 37], ArrowUp: ['ArrowUp', 38], ArrowRight: ['ArrowRight', 39], ArrowDown: ['ArrowDown', 40],
  ShiftLeft: ['Shift', 16, 1], ShiftRight: ['Shift', 16, 2], ControlLeft: ['Control', 17, 1], ControlRight: ['Control', 17, 2], AltLeft: ['Alt', 18, 1], AltRight: ['Alt', 18, 2], MetaLeft: ['Meta', 91, 1], MetaRight: ['Meta', 92, 2], CapsLock: ['CapsLock', 20],
  Minus: ['-', 189, 0, '_'], Equal: ['=', 187, 0, '+'], BracketLeft: ['[', 219, 0, '{'], BracketRight: [']', 221, 0, '}'], Semicolon: [';', 186, 0, ':'], Quote: ["'", 222, 0, '"'], Backquote: ['`', 192, 0, '~'], Backslash: ['\\', 220, 0, '|'], Comma: [',', 188, 0, '<'], Period: ['.', 190, 0, '>'], Slash: ['/', 191, 0, '?'],
};
function keyOf(code) {
  let m;
  if (KEYS[code]) { const [key, vk, location = 0, shift] = KEYS[code]; return { code, key, vk, location, shift }; }
  if ((m = code.match(/^Key([A-Z])$/))) return { code, key: m[1].toLowerCase(), vk: m[1].charCodeAt(0), location: 0, shift: m[1] };
  if ((m = code.match(/^Digit(\d)$/))) return { code, key: m[1], vk: 48 + +m[1], location: 0, shift: ')!@#$%^&*('[+m[1]] };
  if ((m = code.match(/^Numpad(\d)$/))) return { code, key: m[1], vk: 96 + +m[1], location: 3 };
  if ((m = code.match(/^F(\d{1,2})$/))) return { code, key: code, vk: 111 + +m[1], location: 0 };
  throw new DriverError(`unknown key code ${code}; use KeyboardEvent.code names such as KeyW, ArrowUp, ShiftLeft`);
}

export const DRIVER_DIR = dirname(fileURLToPath(import.meta.url));

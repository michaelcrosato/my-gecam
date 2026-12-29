// Second half of ./setup: packages, Chrome, voices, and a real picture to prove that it all works.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync, spawnSync } from 'node:child_process';
const ROOT = path.resolve(import.meta.dirname, '..'), TOOLS = path.join(ROOT, '.tools'), linux = process.platform === 'linux', t0 = Date.now();
const say = (what, how) => console.log(`${what.padEnd(9)} ${how}`);
const stop = (what, fix) => { console.error(`${what}\n  Fix: ${fix}`); process.exit(1); };
fs.mkdirSync(TOOLS, { recursive: true });

// ---- packages
const stamp = path.join(ROOT, 'node_modules/.gecam-lock'), lock = fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8');
if (!fs.existsSync(stamp) || fs.readFileSync(stamp, 'utf8') !== lock) {
  const r = spawnSync('npm', ['ci', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'], shell: process.platform === 'win32', env: { ...process.env, npm_config_update_notifier: 'false' } });
  if (r.status !== 0) stop('npm could not install the packages.', 'check the network connection, then ./setup again.');
  fs.writeFileSync(stamp, lock);
}
say('packages', 'three.js, esbuild, TypeScript');

// ---- Chrome
const { findChrome } = await import('./lib/find-chrome.mjs');
const key = { 'linux-x64': 'linux64', 'darwin-arm64': 'mac-arm64', 'darwin-x64': 'mac-x64', 'win32-x64': 'win64' }[`${process.platform}-${process.arch}`];
let chrome = findChrome({ chromium: !key }); // where Google publishes one it is better than the Chromium of a distribution, which may be locked up in a sandbox of its own
if (!chrome) {
  if (!key) stop(`Google publishes no Chrome for ${process.platform} on ${process.arch}.`, 'install Chromium yourself and set CHROME_PATH to its executable.');
  const list = await (await fetch('https://googlechromelabs.github.io/chrome-for-testing/last-known-good-versions-with-downloads.json')).json(), { version, downloads } = list.channels.Stable, url = downloads.chrome.find((d) => d.platform === key).url;
  say('chrome', `downloading Chrome for Testing ${version}`);
  const zip = path.join(TOOLS, 'chrome.zip'); fs.writeFileSync(zip, Buffer.from(await (await fetch(url)).arrayBuffer()));
  const { unzip } = await import('./lib/unzip.mjs'), into = path.join(TOOLS, 'chrome'); fs.rmSync(into, { recursive: true, force: true }); unzip(zip, into); fs.unlinkSync(zip);
  chrome = findChrome(); if (!chrome) stop('Chrome was downloaded but its program is missing.', `look into ${into}.`);
}
if (linux) {
  // Chrome needs a few system libraries that a bare server does not have.
  const missing = () => { try { return [...execFileSync('ldd', [fs.realpathSync(chrome)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).matchAll(/^\s*(\S+) => not found/gm)].map((m) => m[1]); } catch { return []; } };
  let need = missing();
  if (need.length) {
    const root = process.getuid() === 0, sudo = !root && spawnSync('sudo', ['-n', 'true'], { stdio: 'ignore' }).status === 0, apt = spawnSync('apt-get', ['--version'], { stdio: 'ignore' }).status === 0;
    const pkgs = 'libnss3 libnspr4 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2 libpango-1.0-0 libcairo2 libatspi2.0-0 libx11-6 libxcb1 libxext6 libdbus-1-3 libexpat1 libglib2.0-0 ca-certificates'.split(' ');
    if (apt && (root || sudo)) {
      say('chrome', `installing ${need.length} system libraries`);
      const run = (...a) => spawnSync(root ? 'apt-get' : 'sudo', root ? a : ['-n', 'apt-get', ...a], { stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, DEBIAN_FRONTEND: 'noninteractive' } });
      run('update');
      // Newer systems renamed some of them (…t64): take whichever name exists.
      const names = pkgs.map((p) => [p + 't64', p].find((n) => /^Candidate: (?!\(none\))|^\s+Candidate: (?!\(none\))/m.test(spawnSync('apt-cache', ['policy', n], { encoding: 'utf8' }).stdout ?? '')) ?? p);
      const r = run('install', '-y', '--no-install-recommends', ...names); if (r.status !== 0) stop(`apt-get failed: ${String(r.stderr).trim().split('\n').pop()}`, `install these by hand: ${names.join(' ')}`);
      need = missing();
    }
    if (need.length) stop(`Chrome cannot start: these system libraries are missing: ${need.join(', ')}.`, `as an administrator: apt-get install -y ${pkgs.join(' ')}   (then ./setup again)`);
  }
}
say('chrome', `${execFileSync(chrome, ['--version'], { encoding: 'utf8' }).trim()}${chrome.startsWith(ROOT) ? ' (inside .tools)' : ''}`);

// ---- voices
if (fs.existsSync(path.join(ROOT, 'tools/lib/voices.mjs'))) { const v = await import('./lib/voices.mjs'); if (v.install) say('voices', await v.install(TOOLS, (t) => say('voices', t))); }

// ---- proof
process.env.CHROME_PATH = chrome;
const { launch } = await import('./lib/chrome.mjs'), b = await launch({ timeout: 120000 }).catch((e) => stop(`Chrome does not start: ${e.message}`, 'run DEBUG=1 ./setup for details.'));
say('graphics', b.gpu.hardware ? b.gpu.summary : `${b.gpu.summary}. Everything works, only slower.`); await b.close();
console.log(`Ready in ${((Date.now() - t0) / 1000).toFixed(0)} s. Read GUIDE.md, then: ./gecam new my-game`);

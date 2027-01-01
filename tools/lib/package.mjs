// ./gecam package <game>: the finished game the way 52in1's catalogue wants it handed in (https://52in1.com/lib/hub/catalogue.md, "The package"): one page and three pictures, and
// nothing else beside them. Then 52in1's own checker reads it.
import fs from 'node:fs'; import path from 'node:path'; import { spawn } from 'node:child_process';
import { asks, author, buildGame, kb } from './more.mjs'; import { ROOT } from './library.mjs';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Letters that are Latin and do not come apart into one and its accent. */
const LATIN = { Æ: 'AE', æ: 'ae', Ø: 'O', ø: 'o', Œ: 'OE', œ: 'oe', ẞ: 'SS', ß: 'ss', Ł: 'L', ł: 'l', Đ: 'D', đ: 'd', Ð: 'D', ð: 'd', Þ: 'Th', þ: 'th', ı: 'i' };
/**
 * 'LAST MAIL TO KESTREL' is Last-Mail-to-Kestrel: letters, digits and hyphens. The wall makes the game's address from it, and no two games have the same. A title in other letters would keep
 * less than half of them: then it is named after its folder, `dir`, which is Latin and stands once in games/.
 */
export function fileNameOf(name, dir = 'game') {
  const words = (t) => t.replace(/\p{Lu}ß/gu, (c) => c[0] + 'SS').replace(/[ÆæØøŒœẞßŁłĐđÐðÞþı]/g, (c) => LATIN[c]).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’]/g, '').split(/[^A-Za-z0-9]+/).filter(Boolean);
  const all = (name.match(/\p{L}/gu) ?? []).length, own = words(name), kept = own.join('').replace(/\d/g, '').length, latin = kept && kept * 2 >= all ? own : words(dir).map((w) => w[0].toUpperCase() + w.slice(1));
  return latin.map((w, i) => (w === w.toUpperCase() && /[A-Z]{2}/.test(w) ? (i && /^(THE|A|AN|OF|TO|IN|ON|AT|AND|OR|FOR|BY)$/.test(w) ? w.toLowerCase() : w[0] + w.slice(1).toLowerCase()) : w)).join('-');
}

/** In the page: how much a picture shows, by what the eye finds first: light and dark side by side, edges as sharp as they get (a smear has none), and somebody in it. */
const WORTH = () => { globalThis.gcWorth = async (c) => {
  if (!c) { const W = 480, H = 360; c = new OffscreenCanvas(W, H); c.getContext('2d').putImageData(new ImageData(await __gecamSession.engine.photo(W, H), W, H), 0, 0); } // what is on the screen now
  const W = 240, H = 180, small = new OffscreenCanvas(W, H), q = small.getContext('2d', { willReadFrequently: true }); q.imageSmoothingQuality = 'high'; q.drawImage(c, 0, 0, W, H);
  const d = q.getImageData(0, 0, W, H).data, y = []; for (let i = 0; i < d.length; i += 4) y.push((d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255);
  const mean = y.reduce((a, b) => a + b) / y.length, sorted = [...y].sort((a, b) => a - b), spread = sorted[Math.floor(y.length * 0.95)] - sorted[Math.floor(y.length * 0.05)];
  let edges = 0; for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) edges += Math.abs(y[j * W + i] - y[j * W + i + 1]) + Math.abs(y[j * W + i] - y[(j + 1) * W + i]); edges /= (W - 1) * (H - 1);
  const g = __gecamSession.run, seen = (g.made.get('people')?.all ?? []).filter((p) => p.alive && p.object.visible && p !== g.made.get('player')?.person).map((p) => g.cam.inFrame(p.eye(), { seen: true })).filter((p) => p && p.x > 0.08 && p.x < 0.92 && p.y > 0.05 && p.y < 0.8), near = Math.max(0, ...seen.map((p) => Math.min(1, p.size * 3)));
  return Math.min(1, spread * 1.3) + Math.min(1.4, edges * 16) + near * 0.7 - (mean < 0.06 || mean > 0.85 ? 1 : 0);
}; };
/** In the page: plays to these moments without pictures and takes one of each. `clip`: the scene to play, else the run of a player from its beginning. `demo`: as the title plays it. */
const TAKE = async ({ clip, at, seed, demo = false }) => {
  const s = __gecamSession, e = s.engine, out = [], idle = () => new Promise((r) => setTimeout(r)); s.stop(); await new Promise((r) => setTimeout(r, 120)); s.screens.closeAll(); s.replays = false; let from = 0;
  // As the player's own run, so that the picture has everything in it that he sees there.
  const { reel } = s.screens, scene = clip ? reel.named(clip) : null; s.asPlayer = !demo; if (demo) reel.want = scene; s.scene = scene && reel.sceneOf(scene); await s.begin(true, clip ? undefined : seed); s.screens.closeAll(); s.screens.sign(null); from = s.run.time;
  for (const t of at) { // three seconds of pictures before each: less, and the camera has not got used to the light behind a cut
    let last = null; for (let n = 1; !s.run.over && s.run.time - from < t; n++) { s.step(); const left = t - (s.run.time - from); if (left < 3) { if (e.due) { last = e.draw(); if (n % 4 === 0) { await last; await e.idle(); await e.device.queue.onSubmittedWorkDone(); await idle(); } } /* idle: whatever came while nobody looked has its shaders then, and a car its body. And the card gets a turn to say what its light meter saw: without one the iris stayed as it was ten minutes earlier, by day, and a scene at night came out black */ } else if (e.due) e.pictureDebt -= 1; if (n % 240 === 0) await idle(); } await last; if (s.run.over && out.length) break;
    const W = 1920, H = 1440, c = new OffscreenCanvas(W, H); c.getContext('2d').putImageData(new ImageData(await e.photo(W, H), W, H), 0, 0);
    const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer()); let t64 = ''; for (let i = 0; i < b.length; i += 0x8000) t64 += String.fromCharCode(...b.subarray(i, i + 0x8000));
    out.push({ at: Math.round((s.run.time - from) * 10) / 10, missed: s.run.time - from < t, clip: clip ?? null, score: await gcWorth(c), jpeg: btoa(t64) }); if (s.run.over) break;
  }
  return out;
};
/**
 * The three pictures of the wall: the title, and two moments of play. `covers`: what the author wants them of, seconds of the autopilot's run, names of clips (the best of five moments), or a clip and the second in
 * it; otherwise the best of a dozen. They come in his order, and with three of them the first stands for the title. `seed`: the world of a player's first run, `seconds`: how long that is.
 */
export async function takeCovers(browser, file, { covers = [], seconds = null, clips = [], seed = 1 } = {}) {
  const page = await browser.newPage({ width: 960, height: 720, dpr: 2 }), better = (a, b) => b.score - a.score, broken = () => { if (page.errors.length) throw new Error(page.errors[0].text.split('\n').slice(0, 3).join('\n')); };
  try {
    await page.goto(file, { timeout: 240000 }); for (const t0 = Date.now(); (await page.eval(() => globalThis.__gecamSession?.phase)) !== 'title'; await wait(150)) { broken(); if (Date.now() - t0 > 240000) throw new Error('the title screen did not come within four minutes'); }
    await page.eval(WORTH); const titles = []; for (const ms of [3500, 2300, 2300]) { await wait(ms); titles.push({ score: await page.eval(() => gcWorth()), jpeg: await page.screenshot(undefined, { source: 'page', format: 'jpeg', quality: 90 }) }); } // its card is up for ten seconds, and the scene behind it goes on
    const all = [], ask = async (o) => { const p = await page.evalWith({ timeout: 600000 }, TAKE, o); broken(); return p; }, wanted = covers.slice(0, 3), times = [...new Set(wanted.filter((c) => typeof c === 'number'))].sort((a, b) => a - b), own = [];
    /** Whoever plays a scene himself has nothing that saves him, and it may be over before the moment that was asked for: then it is taken as the title plays it. */
    const from = async (clip, at) => { const p = await ask({ clip, at }); return p[0].missed ? ask({ clip, at, demo: true }) : p; }, timed = times.length ? await ask({ at: times, seed }) : [];
    for (const c of wanted) { if (typeof c === 'number') { const p = timed[times.indexOf(c)]; if (p && !own.includes(p)) own.push(p); continue; } const [clip, second] = [c].flat(), long = clips.find((x) => x.name === clip)?.seconds ?? 10; own.push((await from(clip, second !== undefined ? [second] : [0.25, 0.4, 0.55, 0.7, 0.88].map((k) => k * long))).sort(better)[0]); }
    if (own.length < 2) { const end = Math.min(seconds ?? 120, 400), edge = Math.min(4, end / 3); all.push(...(await ask({ at: [...Array(12)].map((_, i) => edge + ((end - 2 * edge) * (i + 0.6)) / 12), seed }))); }
    const best = [...own], rest = all.sort(better); for (const far of [Math.max(15, (seconds ?? 60) / 4), 8, 0.05]) for (const p of rest) if (best.length < 2 && !best.includes(p) && best.every((q) => q.clip || Math.abs(q.at - p.at) >= far)) best.push(p); if (!own.length) best.sort((a, b) => a.at - b.at); // two moments that lie apart show more than two good ones side by side
    titles.sort(better); for (const t of titles.slice(1)) if (best.length < 2) best.push({ jpeg: t.jpeg.toString('base64'), at: 0, clip: 'the title once more' }); // a run that is over at once has no two moments, and the wall wants three pictures
    const three = own.length > 2 ? own.slice(0, 3) : null; return { chosen: !!three, title: three ? Buffer.from(three[0].jpeg, 'base64') : titles[0].jpeg, play: (three ? three.slice(1) : best.slice(0, 2)).map((p) => ({ jpeg: Buffer.from(p.jpeg, 'base64'), at: p.at, clip: p.clip })) };
  } finally { await page.close(); }
}

/** The command. */
export async function pack(c) {
  const newer = c.flags.checker === undefined ? null : path.resolve(String(c.flags.checker)); if (newer && !fs.statSync(newer, { throwIfNoEntry: false })?.isFile()) c.oops(`--checker is "${c.flags.checker}", and there is no such file`, 'the way to a newer catalogue-check.mjs of 52in1, with the files it reads beside it: --checker ../hub/catalogue-check.mjs');
  const dir = c.gameDir(), who = author(c), was = path.join(dir, 'PACKAGE/games'), old = [path.join(dir, 'game.html'), ...(fs.existsSync(was) ? fs.readdirSync(was).filter((f) => /\.html$/.test(f)).map((f) => path.join(was, f)).sort((a, b) => fs.statSync(a).mtimeMs - fs.statSync(b).mtimeMs) : [])]; // translations are put into the page that is handed in, too, and there they count
  const { html, run, offer, spec, notes } = await buildGame(dir, { stage: c.stage, key: asks(c), seconds: c.flags.seconds === undefined ? 900 : c.num('seconds'), old, say: (t) => { if (/^voices|Fix:|murmur|^\(/.test(t)) console.log(t); }, who }), name = fileNameOf(offer.name, path.basename(dir)), out = path.join(dir, 'PACKAGE'), { slugOf } = await import('../hub/catalogue-check.mjs'), { slug } = slugOf(name);
  if (!name) c.oops(`"${offer.name}" and the folder "${path.basename(dir)}" have no letter that an address can hold`, 'give the folder a name in small letters and digits: games/night-shift. The page on 52in1 is called after it, whatever the title is written in.');
  if (!fileNameOf(offer.name, '')) console.log(`"${offer.name}" has hardly a letter that an address can hold: the file, and with it the page on 52in1, is called after the game's folder, ${name}. No two games there have the same.`);
  for (const n of offer.notes) console.log(`For 52in1: ${n}`); for (const n of notes) console.log(`${n.what}\n  Fix: ${n.fix}`);
  const lacks = ['model', 'effort', 'harness'].filter((k) => !(who[k] || offer[k])); if (lacks.length) console.log(`52in1 names whoever wrote a build, and this one does not say it: ${lacks.map((k) => `--${k}`).join(', ')} ${lacks.length > 1 ? 'are' : 'is'} missing.\n  Fix: ./gecam package ${c.rel(dir)} --model "Claude Opus 5.6" --effort max --harness "Claude Code"   (the model's name as its maker writes it; or once and for all in game({ hub: { model, effort, harness } }))`);
  // The pictures are taken from a copy that lies elsewhere. The package there is gives way when all of the new one is there: a browser that does not start, or a clip nobody knows, costs nobody what he had.
  const { launch } = await import('./chrome.mjs'), { takeSlot } = await import('./queue.mjs'), free = await takeSlot(), cache = path.join(ROOT, '.cache/shaders'), copy = path.join(ROOT, '.cache/package', String(process.pid)); for (const d of [cache, copy]) fs.mkdirSync(d, { recursive: true }); let browser, taken;
  try {
    fs.writeFileSync(path.join(copy, 'game.html'), html); browser = await launch({ gpu: c.flags.soft ? 'swiftshader' : undefined, timeout: 240000, env: { __GL_SHADER_DISK_CACHE: '1', __GL_SHADER_DISK_CACHE_PATH: cache, __GL_SHADER_DISK_CACHE_SKIP_CLEANUP: '1' } });
    taken = await takeCovers(browser, path.join(copy, 'game.html'), { covers: spec.hub?.covers, seconds: run.over ? run.time : null, clips: Object.entries(spec.clips ?? {}).map(([n, x]) => ({ name: n, ...x })), seed: typeof spec.seed === 'number' ? spec.seed : 1 });
  } finally { await browser?.close(); free(); fs.rmSync(copy, { recursive: true, force: true }); }
  // Of an earlier package only what one like this has written is cleared away: its page, under whatever name, and its three pictures.
  const clear = (d, ours) => { if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) if (ours(f, path.join(d, f))) fs.rmSync(path.join(d, f)); }, { title, play, chosen } = taken; clear(path.join(out, 'games'), (f, at) => /\.html$/.test(f) && fs.readFileSync(at, 'latin1').includes('<meta name="gecam:usage"')); if (fs.existsSync(path.join(out, 'covers'))) for (const d of fs.readdirSync(path.join(out, 'covers'))) { clear(path.join(out, 'covers', d), (f) => /^[0-2]\.jpg$/.test(f)); try { fs.rmdirSync(path.join(out, 'covers', d)); } catch { /* somebody keeps something of his own there: the checker will say so */ } }
  const file = path.join(out, 'games', `${name}.html`), covers = path.join(out, 'covers', slug); for (const d of [path.dirname(file), covers]) fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(file, html); [title, ...play.map((p) => p.jpeg)].forEach((b, i) => fs.writeFileSync(path.join(covers, `${i}.jpg`), b));
  console.log(`${c.rel(file)}   ${kb(html.length)}\n${c.rel(covers)}/0.jpg 1.jpg 2.jpg   (${chosen ? 'the three hub.covers names, in their order' : `the title, ${play.map((p) => (p.clip ? `"${p.clip}"` : `${p.at.toFixed(0)} s into the run`)).join(', ')}`}; others: hub: { covers: [12, 'the name of a clip'] })`);
  // Its own checker has the last word. It also compares with the games that are there already: a plain download, and nothing of this game leaves this machine.
  const code = await new Promise((r) => { const p = spawn(process.execPath, [newer ?? path.join(ROOT, 'tools/hub/catalogue-check.mjs'), out, ...(c.flags.offline ? ['--offline'] : [])], { stdio: 'inherit' }); p.once('exit', (n) => r(n ?? 1)); }); if (code) process.exitCode = code;
  else console.log(`Next: ./gecam hub ${c.rel(dir)}   (every round 52in1 tries before friends may play it together)`);
}

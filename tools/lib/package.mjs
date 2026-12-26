// ./gecam package <game>: the finished game the way 52in1's catalogue wants it handed in (https://52in1.com/lib/hub/catalogue.md, "The package"): one page and three pictures, and
// nothing else beside them. Then 52in1's own checker reads it.
import fs from 'node:fs'; import path from 'node:path'; import { spawn } from 'node:child_process';
import { author, buildGame, kb } from './more.mjs'; import { ROOT } from './library.mjs';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** 'LAST MAIL TO KESTREL' is Last-Mail-to-Kestrel: letters, digits and hyphens. The wall makes the game's address from it. */
export const fileNameOf = (name) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’]/g, '').split(/[^A-Za-z0-9]+/).filter(Boolean).map((w, i) => (w === w.toUpperCase() && /[A-Z]{2}/.test(w) ? (i && /^(THE|A|AN|OF|TO|IN|ON|AT|AND|OR|FOR|BY)$/.test(w) ? w.toLowerCase() : w[0] + w.slice(1).toLowerCase()) : w)).join('-') || 'Game';

/**
 * In the page: plays to these moments without pictures, takes one of each and says how good it is, by what the eye finds first: light and dark side by side, and somebody in the picture.
 * `clip`: the scene to play, else the run of a player from its beginning.
 */
const TAKE = async ({ clip, at, seed }) => {
  const s = __gecamSession, e = s.engine, out = [], idle = () => new Promise((r) => setTimeout(r)); s.stop(); await new Promise((r) => setTimeout(r, 120)); s.screens.closeAll(); s.replays = false; let from = 0;
  if (clip) { s.asPlayer = false; s.screens.reel.want = s.screens.reel.named(clip); await s.begin(true); from = s.run.time; } else { s.asPlayer = true; s.scene = null; await s.begin(true, seed); }
  for (const t of at) {
    let last = null; for (let n = 1; !s.run.over && s.run.time - from < t; n++) { s.step(); const left = t - (s.run.time - from); if (left < 1.3) { if (e.due) { last = e.draw(); if (n % 4 === 0) await last; } } else if (e.due) e.pictureDebt -= 1; if (n % 240 === 0) await idle(); } await last; if (s.run.over) break;
    const W = 1920, H = 1440, c = new OffscreenCanvas(W, H); c.getContext('2d').putImageData(new ImageData(await e.photo(W, H), W, H), 0, 0); const small = new OffscreenCanvas(96, 72), q = small.getContext('2d', { willReadFrequently: true }); q.imageSmoothingQuality = 'high'; q.drawImage(c, 0, 0, 96, 72);
    const d = q.getImageData(0, 0, 96, 72).data, y = []; for (let i = 0; i < d.length; i += 4) y.push((d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255); const mean = y.reduce((a, b) => a + b) / y.length, sorted = [...y].sort((a, b) => a - b), spread = sorted[Math.floor(y.length * 0.95)] - sorted[Math.floor(y.length * 0.05)];
    let edges = 0; for (let j = 0; j < 71; j++) for (let i = 0; i < 95; i++) edges += Math.abs(y[j * 96 + i] - y[j * 96 + i + 1]) + Math.abs(y[j * 96 + i] - y[(j + 1) * 96 + i]); edges /= 95 * 71;
    const g = s.run, seen = (g.made.get('people')?.all ?? []).filter((p) => p.alive && p.object.visible && p !== g.made.get('player')?.person).map((p) => g.cam.inFrame(p.eye(), { seen: true })).filter((p) => p && p.x > 0.08 && p.x < 0.92 && p.y > 0.05 && p.y < 0.8), near = Math.max(0, ...seen.map((p) => Math.min(1, p.size * 3)));
    const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer()); let t64 = ''; for (let i = 0; i < b.length; i += 0x8000) t64 += String.fromCharCode(...b.subarray(i, i + 0x8000));
    out.push({ at: Math.round((s.run.time - from) * 10) / 10, clip: clip ?? null, score: Math.min(1, spread * 1.3) + Math.min(1, edges * 9) + near * 0.7 - (mean < 0.06 || mean > 0.85 ? 1 : 0), jpeg: btoa(t64) });
  }
  return out;
};
/** The three pictures of the wall: the title, and two moments of play. `covers`: what the author wants them of, seconds of the autopilot's run or names of clips; otherwise the best of a dozen. */
export async function takeCovers(browser, file, { covers = [], seconds = null, clips = [] } = {}) {
  const page = await browser.newPage({ width: 960, height: 720, dpr: 2 }); let title;
  try {
    await page.goto(file, { timeout: 240000 }); for (const t0 = Date.now(); (await page.eval(() => globalThis.__gecamSession?.phase)) !== 'title'; await wait(150)) { if (page.errors.length) throw new Error(page.errors[0].text.split('\n').slice(0, 3).join('\n')); if (Date.now() - t0 > 240000) throw new Error('the title screen did not come within four minutes'); }
    await wait(3500); title = await page.screenshot(undefined, { source: 'page', format: 'jpeg', quality: 90 });
    const all = [], ask = async (o) => { all.push(...(await page.evalWith({ timeout: 600000 }, TAKE, o))); }, wanted = covers.slice(0, 3), times = wanted.filter((c) => typeof c === 'number').sort((a, b) => a - b), named = wanted.filter((c) => typeof c === 'string');
    for (const clip of named) await ask({ clip, at: [(clips.find((c) => c.name === clip)?.seconds ?? 10) * 0.6] }); if (times.length) await ask({ at: times, seed: 1 }); const own = all.splice(0);
    if (own.length < 2) { const end = Math.min(seconds ?? 120, 400); await ask({ at: [...Array(12)].map((_, i) => 4 + ((end - 8) * (i + 0.6)) / 12), seed: 1 }); if (page.errors.length) throw new Error(page.errors[0].text.split('\n').slice(0, 3).join('\n')); }
    const best = [...own], rest = all.sort((a, b) => b.score - a.score); for (const far of [end3(seconds), 8, 0]) for (const p of rest) if (best.length < 2 && !best.includes(p) && best.every((q) => q.clip || Math.abs(q.at - p.at) >= far)) best.push(p); best.sort((a, b) => a.at - b.at); // two moments that lie apart show more than two good ones side by side
    const three = wanted.length > 2 ? own.slice(0, 3) : null; return { title: three ? Buffer.from(three[0].jpeg, 'base64') : title, play: (three ? three.slice(1) : best.slice(0, 2)).map((p) => ({ jpeg: Buffer.from(p.jpeg, 'base64'), at: p.at, clip: p.clip })) };
  } finally { await page.close(); }
}
const end3 = (seconds) => Math.max(15, (seconds ?? 60) / 4);

/** The command. */
export async function pack(c) {
  const dir = c.gameDir(), who = author(c), { html, run, offer, spec, notes } = await buildGame(dir, { stage: c.stage, say: (t) => { if (/^voices|Fix:|murmur|^\(/.test(t)) console.log(t); }, who }), name = fileNameOf(offer.name), out = path.join(dir, 'PACKAGE'), { slugOf } = await import('../hub/catalogue-check.mjs'), { slug } = slugOf(name);
  for (const n of offer.notes) console.log(`For 52in1: ${n}`); for (const n of notes) console.log(`${n.what}\n  Fix: ${n.fix}`);
  const lacks = ['model', 'effort', 'harness'].filter((k) => !(who[k] || offer[k])); if (lacks.length) console.log(`52in1 names whoever wrote a build, and this one does not say it: ${lacks.map((k) => `--${k}`).join(', ')} ${lacks.length > 1 ? 'are' : 'is'} missing.\n  Fix: ./gecam package ${c.rel(dir)} --model "Claude Opus 5.6" --effort max --harness "Claude Code"   (the model's name as its maker writes it; or once and for all in game({ hub: { model, effort, harness } }))`);
  // Of an earlier package only what one like this has written is cleared away.
  const clear = (d, like) => { if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) if (like.test(f)) fs.rmSync(path.join(d, f)); }; clear(path.join(out, 'games'), /\.html$/); if (fs.existsSync(path.join(out, 'covers'))) for (const d of fs.readdirSync(path.join(out, 'covers'))) { clear(path.join(out, 'covers', d), /^\d\.jpg$/); try { fs.rmdirSync(path.join(out, 'covers', d)); } catch { /* somebody keeps something of his own there: the checker will say so */ } }
  const file = path.join(out, 'games', `${name}.html`), covers = path.join(out, 'covers', slug); for (const d of [path.dirname(file), covers]) fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(file, html);
  const { launch } = await import('./chrome.mjs'), { takeSlot } = await import('./queue.mjs'), free = await takeSlot(), cache = path.join(ROOT, '.cache/shaders'); fs.mkdirSync(cache, { recursive: true }); let browser;
  try {
    browser = await launch({ gpu: c.flags.soft ? 'swiftshader' : undefined, timeout: 240000, env: { __GL_SHADER_DISK_CACHE: '1', __GL_SHADER_DISK_CACHE_PATH: cache, __GL_SHADER_DISK_CACHE_SKIP_CLEANUP: '1' } });
    const { title, play } = await takeCovers(browser, file, { covers: spec.hub?.covers, seconds: run.over ? run.time : null, clips: Object.entries(spec.clips ?? {}).map(([n, x]) => ({ name: n, ...x })) }); [title, ...play.map((p) => p.jpeg)].forEach((b, i) => fs.writeFileSync(path.join(covers, `${i}.jpg`), b));
    console.log(`${c.rel(file)}   ${kb(html.length)}\n${c.rel(covers)}/0.jpg 1.jpg 2.jpg   (the title, ${play.map((p) => (p.clip ? `"${p.clip}"` : `${p.at.toFixed(0)} s into the run`)).join(', ')}; others: hub: { covers: [12, 'the name of a clip'] })`);
  } finally { await browser?.close(); free(); }
  // Its own checker has the last word. It also compares with the games that are there already: a plain download, and nothing of this game leaves this machine.
  const code = await new Promise((r) => { const p = spawn(process.execPath, [path.join(ROOT, 'tools/hub/catalogue-check.mjs'), out, ...(c.flags.offline ? ['--offline'] : [])], { stdio: 'inherit' }); p.once('exit', (n) => r(n ?? 1)); }); if (code) process.exitCode = code;
  else console.log(`Next: ./gecam hub ${c.rel(dir)}   (every round 52in1 tries before friends may play it together)`);
}

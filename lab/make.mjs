// node lab/make.mjs   The start page as 52in1.com/lab has it: PACKAGE/games/gecam/, one folder with the page, its footage and the finished games, and PACKAGE/covers/gecam/.
// Its words in ten other languages: lab/words/<code>.json (node lab/words.mjs). Before it: ./gecam package for BACKLOT and each of the seven games, ./gecam build games/interview, node lab/film.mjs. Then, over there: pnpm ingest <this folder>/PACKAGE
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path';
import { loadingScreen, stagesOf, TEXT } from '../tools/lib/loading.mjs';
import { encodePng } from '../tools/lib/png.mjs';
import { glyph } from '../engine/src/input/glyphs.ts';
import { DISPLAY, dots, romSVG } from '../engine/src/ui/rom.ts';
import { blocks } from './words.mjs';

const HERE = import.meta.dirname, ROOT = path.join(HERE, '..'), RAW = path.join(HERE, 'out/raw'), OUT = path.join(HERE, 'PACKAGE/games/gecam'), COVERS = path.join(HERE, 'PACKAGE/covers/gecam');
const GAMES = { backlot: 'tape', 'night-ferry': 'tape', 'lights-out': 'tape', 'big-feet': 'station', wangan: 'race', kestrel: 'film', warrant: 'evidence', tape4: 'tape' }, WHO = { model: 'Claude Opus 5.6', effort: 'max', harness: 'Claude Code' };
const read = (f) => fs.readFileSync(path.join(HERE, f), 'utf8'), mb = (n) => `${(n / 1e6).toFixed(1)} MB`, stop = (t) => { console.error(t); process.exit(1); }, newer = (a, b) => !fs.existsSync(b) || fs.statSync(a).mtimeMs > fs.statSync(b).mtimeMs;
for (const d of ['film', 'pics', 'play', 'fonts']) fs.mkdirSync(path.join(OUT, d), { recursive: true }); fs.mkdirSync(COVERS, { recursive: true });
const ffmpeg = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { stdio: 'inherit' });

// ---- the games, each with the way back to this page
const loads = [], saves = [], USAGE = '<meta name="gecam:usage" content="added on import">';
/** What their first versions took (bench/README.md), for the credits of each: the packer leaves that line to whoever publishes. */
const FIRST = { backlot: 'One night, and a dozen agents side by side', 'night-ferry': '104 minutes', 'lights-out': '92 minutes', 'big-feet': '52 minutes and $4.63', wangan: '61 minutes and $3.32', kestrel: '57 minutes and $4.36', warrant: '73 minutes and $5.82', tape4: '47 minutes and $4.47' };
for (const [id, style] of [...Object.entries(GAMES), ['post-and-all', 'station']]) {
  const dir = path.join(ROOT, 'games', id === 'post-and-all' ? 'interview' : id), packed = path.join(dir, 'PACKAGE/games'), from = id === 'post-and-all' ? path.join(dir, 'game.html') : fs.existsSync(packed) ? path.join(packed, fs.readdirSync(packed).find((f) => f.endsWith('.html'))) : '';
  if (!from || !fs.existsSync(from)) stop(`${path.relative(ROOT, dir)} is not built yet.`); const page = fs.readFileSync(from), at = page.indexOf('<title>'); if (at < 0 || at > 2e5) stop(`${from}: no title in its head`);
  const home = Buffer.from(`<meta name="gecam:home" content="../index.html#/${id}">\n`), took = FIRST[id], use = page.indexOf(USAGE); if (took && use < at) stop(`${from}: the line for what it took is not where it was`);
  const rest = took ? [page.subarray(at, use), Buffer.from(USAGE.replace('added on import', took.includes('$') ? `${took} of tokens for the first version. It has grown since` : took)), page.subarray(use + USAGE.length)] : [page.subarray(at)];
  fs.writeFileSync(path.join(OUT, 'play', `${id}.html`), Buffer.concat([page.subarray(0, at), home, ...rest]));
  // For 52in1 all of this is one thing, and so is what a player keeps in it: the first page names the keys of all the games (https://52in1.com/lib/hub/saves.md).
  saves.push(.../<meta name="hub:saves" content="([^"]*)">/.exec(page.subarray(0, page.indexOf('</head>') < 0 ? 2e5 : page.indexOf('</head>')).toString())?.[1].split(', ') ?? []);
  const title = /<title>(.*?)(?: — .*)?<\/title>/.exec(page.subarray(at, at + 400).toString())[1]; loads.push(`<template id="load-${id}">${loadingScreen({ title, style, text: TEXT, stages: stagesOf(), id }).html}</template>`);
}

// ---- the footage: small enough for a phone, and its first picture as a still
const FINER = ['report', 'cast']; // seventy faces need it
for (const f of fs.readdirSync(RAW).filter((x) => x.endsWith('.mkv') && !x.includes('.part'))) {
  const name = path.basename(f, '.mkv'), raw = path.join(RAW, f), film = path.join(OUT, 'film', `${name}.mp4`), still = path.join(OUT, 'pics', `${name}.webp`), tags = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
  if (newer(raw, film)) ffmpeg('-i', raw, '-vf', 'scale=in_color_matrix=bt601:out_color_matrix=bt709:out_range=tv', '-c:v', 'libx264', '-preset', 'veryslow', '-crf', String(FINER.includes(name) ? 26 : 29), '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-g', '60', ...tags, '-movflags', '+faststart', '-an', film);
  if (newer(raw, still)) ffmpeg('-i', raw, '-frames:v', '1', '-vf', 'scale=in_color_matrix=bt601', '-c:v', 'libwebp', '-quality', '72', still);
}

// ---- the page
const fonts = ['broadcast', 'hand', 'typewriter', 'race', 'gothic-jp', 'film']; for (const f of fonts) fs.copyFileSync(path.join(ROOT, 'library/fonts', `${f}.woff2`), path.join(OUT, 'fonts', `${f}.woff2`));
const css = read('page/page.css').replace('{{loading-css}}', () => loadingScreen({ title: '', text: TEXT, stages: stagesOf(), id: '' }).css.trim()), js = read('page/page.js').replace('{{glyphs}}', () => JSON.stringify({ cross: glyph('cross'), a: glyph('cross', 'xbox'), enter: glyph('Enter', 'playstation', 'Enter') }));
// 52in1 takes the beginning of a key as well, and 300 letters for all of them: of what a game keeps only `saved` begins with an s, and only `place` with pl (core/store.ts).
for (const [i, k] of saves.entries()) if (saves.join(', ').length > 300) saves[i] = k.replace(/:(s|pl)(?:aved|ace)$/, ':$1*');
if (saves.length > 16 || saves.join(', ').length > 300) stop(`hub:saves would have ${saves.length} names in ${saves.join(', ').length} letters: 52in1 takes 16 in 300`);
const words = blocks(); if (words.missing.length) console.log(`The start page is not whole in every language, and shows English there: ${words.missing.slice(0, 12).join('; ')}${words.missing.length > 12 ? ` and ${words.missing.length - 12} more` : ''}. node lab/words.mjs says what to do.`);
const html = read('page/index.html').replace('{{words}}', () => words.html).replace('{{css}}', () => css).replace('{{js}}', () => js).replace('{{loading}}', () => loads.join('\n')).replace(/\{\{rom:([^}]*)\}\}/g, (_, t) => romSVG(t)).replace(/\{\{(\w+)\}\}/g, (_, k) => ({ ...WHO, saves: saves.join(', ') })[k] ?? stop(`{{${k}}} in the page`));
fs.writeFileSync(path.join(OUT, 'index.html'), html);

// ---- its emblem: the deck's own arrow on its own blue
{ const N = 96, k = 5, a = dots(DISPLAY, '▶'), x0 = Math.round((N - 11 * k) / 2), y0 = Math.round((N - 18 * k) / 2), p = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const on = (a[Math.floor((y - y0) / k)] ?? 0) >> Math.floor((x - x0) / k) & 1 && x >= x0; p.set(on ? [241, 238, 228, 255] : [26, 39, 166, 255], (y * N + x) * 4); }
  fs.writeFileSync(path.join(OUT, 'pics/icon.png'), encodePng(p, N, N)); }

// ---- who made what is in here
const items = JSON.parse(fs.readFileSync(path.join(ROOT, 'library/index/fonts.json'), 'utf8'));
fs.writeFileSync(path.join(OUT, 'licences.txt'), `gecam, its start page and the games on it: Apache License 2.0, in full at https://www.apache.org/licenses/LICENSE-2.0
Source: https://github.com/michaelcrosato/my-gecam

Each game under play/ carries the notices of everything that is in it: open it and choose Credits.

The letterings of this page:
${fonts.map((f) => { const i = items[`font_${f.replace('-', '_')}`]; return `  ${f}.woff2: ${i.author}, ${i.licence}, ${i.source}`; }).join('\n')}

The footage was recorded from these games, from the report and from one more scene in the same repository (lab/scenes/cast). Nobody in it exists.
`);

// ---- three stills for the Lab's card, as 52in1 wants them: 960 x 720 at twice the size. The report, the cast, and the page itself.
{ const { launch } = await import('../tools/lib/chrome.mjs'), { serve } = await import('../tools/lib/serve.mjs'), server = await serve(OUT), browser = await launch({ timeout: 60000 }), page = await browser.newPage({ width: 960, height: 720, dpr: 2 });
  await page.goto(server.url + 'index.html', { timeout: 60000 });
  for (const [i, [name, at, whole]] of [['report', 1.2, true], ['backlot', 2.6, true], ['backlot', 4.3, false]].entries()) {
    await page.eval(async (name, at, whole) => {
      select(rows.find((r) => r.dataset.film === name), 'hand'); await new Promise((r) => setTimeout(r, 1500)); const v = document.querySelector('#tv video.up'); v.pause(); v.currentTime = at; await new Promise((r) => (v.onseeked = r));
      document.getElementById('tv').style.cssText = whole ? 'inset:0;width:100vw;height:100vh;z-index:9' : ''; await new Promise((r) => setTimeout(r, 300));
    }, name, at, whole);
    fs.writeFileSync(path.join(COVERS, `${i}.jpg`), Buffer.from((await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 90, captureBeyondViewport: false })).data, 'base64'));
  }
  await browser.close(); await server.close(); }

// ---- does it fit where it is going?
const all = fs.readdirSync(OUT, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => { const f = path.join(e.parentPath, e.name); return [path.relative(OUT, f), fs.statSync(f).size]; }), sum = all.reduce((s, [, n]) => s + n, 0);
for (const [f, n] of all.sort((a, b) => b[1] - a[1]).slice(0, 26)) console.log(`${mb(n).padStart(9)}  ${f}`);
console.log(`${mb(sum).padStart(9)}  in ${all.length} files${sum > 100 * 2 ** 20 ? ': more than the 100 MiB 52in1 takes unless its owner says so' : ''}`);
if (all.some(([, n]) => n > 25 * 2 ** 20)) console.log('A file of more than 25 MiB will be sent in parts.');

#!/usr/bin/env node
// Photographs every library model from the front into library/models/thumbs (maintainers only; needs a graphics card and ImageMagick).
//   node library/make/models/thumbs.mjs [id ...]        without ids: all that have no picture yet
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const ROOT = path.resolve(import.meta.dirname, '../../..'), OUT = path.join(ROOT, 'library/models/thumbs'), { Stage } = await import(path.join(ROOT, 'tools/lib/stage.mjs'));
fs.mkdirSync(OUT, { recursive: true });
const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'library/index/models.json'), 'utf8')), args = process.argv.slice(2), ids = Object.keys(index).filter((i) => index[i].kind === 'model' && (args.length ? args.includes(i) : !fs.existsSync(path.join(OUT, i + '.webp'))));
for (let k = 0; k < ids.length; k += 30) {
  const some = ids.slice(k, k + 30).map((id) => ({ id, kind: 'model' })), dir = path.join(ROOT, '.cache/look', 'thumbs' + process.pid); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'game.ts'), fs.readFileSync(path.join(ROOT, 'tools/studio.ts'), 'utf8').replace('[/* THINGS */]', JSON.stringify(some)).replace('at: [x, 0], facing: 158, solid: false', "at: [x, /ceiling|lamp_caged|overhead_crane|wall_clock|satellite|wall_lantern|life_ring_board/.test(id) ? 1.6 : 0, 0], facing: 158, solid: false"));
  const s = await Stage.open(dir);
  try { await s.call('begin', true); for (let i = 0; i < some.length; i++) { await s.page.eval((n) => gecam.session.state.show(n), i); await s.call('advance', 0.8, 0.6); const f = path.join(OUT, some[i].id); await s.photo(f + '.png', 480, 360); execFileSync('convert', [f + '.png', '-resize', '256x192', '-quality', '72', f + '.webp']); fs.unlinkSync(f + '.png'); } } finally { await s.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  console.log(Math.min(ids.length, k + 30), 'of', ids.length);
}
process.exit(0);

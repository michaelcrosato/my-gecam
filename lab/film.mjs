// node lab/film.mjs [name ...]   Films what the start page shows, picture by picture, straight from the games: into out/raw/, without loss.
// Every take is one of a game's own title scenes, or a scene of lab/scenes. The page itself is put together by make.mjs.
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path';
import { Stage } from '../tools/lib/stage.mjs';
import { CAMERAS, FOOTAGE, SAME } from './footage.mjs';

const HERE = import.meta.dirname, RAW = path.join(HERE, 'out/raw'), asked = process.argv.slice(2);
const all = { ...FOOTAGE, ...Object.fromEntries(Object.entries(CAMERAS).map(([id, c]) => [`cam-${id}`, { ...c, game: 'games/interview', machine: id, takes: [SAME] }])) };
fs.mkdirSync(RAW, { recursive: true });

for (const [name, f] of Object.entries(all)) {
  if (asked.length && !asked.includes(name)) continue;
  const rate = f.rate ?? 60, file = path.join(RAW, `${name}.mkv`), t0 = Date.now(); let n = 0;
  const film = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(rate), '-i', '-', '-c:v', 'libx264', '-qp', '0', '-preset', 'veryfast', '-pix_fmt', 'yuv444p', `${file}.part.mkv`], { stdio: ['pipe', 'inherit', 'inherit'] }), done = new Promise((r) => film.on('close', r));
  for (const take of f.takes) {
    const s = await Stage.open(path.join(HERE, '..', take.game ?? f.game), { width: 960, height: 720, args: { ...f.args, ...take.args }, captions: take.captions ?? null });
    try {
      const spec = await s.call('spec'), { seconds, ...scene } = (take.clip && spec.clips?.[take.clip]) || {}; if (take.clip && !seconds) throw new Error(`${name}: there is no scene "${take.clip}"`);
      await s.call('begin', true, take.seed ?? undefined, true, take.clip ? scene : null); if (take.bare) await s.page.eval(() => { globalThis.gecam.session.run.ui.hud.bare = 'most'; });
      // Another machine in the same hands, behind the same lens, or every picture would show something else.
      if (f.machine) await s.page.eval((id, stamp) => { const { run, engine } = globalThis.gecam.session, { fov, zoom } = engine.view.model.lens; run.cam.use(id); const m = engine.view.model; run.cam.use({ ...m, lens: { ...m.lens, fov, zoom } }); if (stamp) run.cam.stamp(stamp); }, f.machine, f.stamp ?? null);
      if (take.from > 0) await s.call('advance', take.from, Math.min(1.2, take.from));
      // The world goes on by sixtieths of a second: 24 pictures a second take two of them and three in turn.
      const sixtieths = (i) => Math.round((i * 60) / rate);
      for (let i = 0; i < Math.round((take.to - take.from) * rate); i++) { const on = (sixtieths(i + 1) - sixtieths(i)) / 60; await s.call('advance', on, on); const png = Buffer.from(await s.call('photo', 960, 720), 'base64'); n++; if (!film.stdin.write(png)) await new Promise((r) => film.stdin.once('drain', r)); }
    } finally { await s.close(); }
  }
  film.stdin.end(); if (await done) throw new Error(`${name}: ffmpeg failed`); fs.renameSync(`${file}.part.mkv`, file);
  console.log(`${name}: ${n} pictures, ${(n / rate).toFixed(1)} s of film in ${Math.round((Date.now() - t0) / 1000)} s`);
}

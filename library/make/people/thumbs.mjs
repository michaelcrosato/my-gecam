// Photographs every person for library/people/thumbs, in batches so that the graphics card is not filled up.
//   cd ~/people-work && node <repo>/library/make/people/thumbs.mjs [--only id,id] [--sheet FILE]
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { need } from './lib/need.mjs'; import { Stage } from '../../../tools/lib/stage.mjs';
const { default: sharp } = await need('sharp'), HERE = import.meta.dirname, LIB = path.resolve(HERE, '../..'), OUT = path.join(LIB, 'people/thumbs'), rest = process.argv.slice(2), opt = (k) => { const i = rest.indexOf('--' + k); return i < 0 ? null : rest[i + 1]; };
const index = JSON.parse(fs.readFileSync(path.join(LIB, 'index/people.json'), 'utf8')), ids = (opt('only')?.split(',') ?? Object.keys(index).filter((k) => index[k].kind === 'person')), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-thumbs-')); fs.mkdirSync(OUT, { recursive: true });
for (let k = 0; k < ids.length; k += 10) {
  const batch = ids.slice(k, k + 10);
  fs.writeFileSync(path.join(dir, 'game.ts'), `import { game, THREE } from 'gecam'; import { PARTS } from 'gecam/parts.ts'; import { People } from 'gecam/people/index.ts'; (PARTS as any).people = People;
const IDS = ${JSON.stringify(batch).replace(/"/g, "'")};
export default game({ title: 'THUMBS', camera: 'betacam', date: '1994-06-18 10:40', weather: 'overcast', faces: 'shown', controls: 'walk', build(g) {
  g.world.add(new THREE.Mesh(new THREE.PlaneGeometry(900, 200).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#8b897f', roughness: 0.95 })), { surface: 'concrete' });
  g.world.add(new THREE.Mesh(new THREE.BoxGeometry(900, 9, 0.3), new THREE.MeshStandardMaterial({ color: '#8f8b7d', roughness: 0.95 })), { at: [0, 4.5, -3.4] });
  const all = IDS.map((id, i) => { const p = g.people.add(id, { at: [i * 20, 0], facing: 160 }); p.lookAt([i * 20 - 0.6, 1.5, 6]); return p; }), size = IDS.map((id) => (g as any).assets.item(id).data.height as number);
  const show = (i: number, near: boolean) => { const h = size[i], x = i * 20; g.cam.cut(() => { if (near) g.cam.tripod([x - 0.22, h * 0.94, 1.5], [x, h * 0.885, 0]); else g.cam.tripod([x - 0.5, h * 0.62, h * 1.85], [x, h * 0.5, 0]); }); g.cam.focus(near ? 1.5 : h * 1.9); };
  show(0, false); return { all, show }; }, autopilot() {} });`);
  const s = await Stage.open(dir, {});
  try {
    await s.call('begin', true);
    for (let i = 0; i < batch.length; i++) {
      const shot = async (near) => { await s.page.eval((a, b) => gecam.session.state.show(a, b), i, near); await s.call('advance', 1.1, 0.8); return sharp(await s.photo(undefined, 960, 720)); }, a = await (await shot(false)).extract({ left: 300, top: 0, width: 360, height: 720 }).resize(180, 360).toBuffer(), b = await (await shot(true)).extract({ left: 210, top: 0, width: 540, height: 720 }).resize(270, 360).toBuffer();
      await sharp({ create: { width: 450, height: 360, channels: 3, background: '#222' } }).composite([{ input: a, left: 0, top: 0 }, { input: b, left: 180, top: 0 }]).jpeg({ quality: 72, mozjpeg: true }).toFile(path.join(OUT, batch[i] + '.jpg'));
    }
  } finally { await s.close(); }
  console.log(`${Math.min(ids.length, k + 10)} of ${ids.length}`);
}
fs.rmSync(dir, { recursive: true, force: true });
if (opt('sheet')) { const per = 20; for (let k = 0; k < ids.length; k += per) { const l = ids.slice(k, k + per), W = 450, H = 384; await sharp({ create: { width: W * 4, height: H * Math.ceil(l.length / 4), channels: 3, background: '#1c1c1c' } }).composite(l.flatMap((id, i) => [{ input: path.join(OUT, id + '.jpg'), left: (i % 4) * W, top: Math.floor(i / 4) * H }, { input: Buffer.from(`<svg width="${W}" height="24"><text x="6" y="17" font-size="16" font-family="sans-serif" fill="#eee">${id}</text></svg>`), left: (i % 4) * W, top: Math.floor(i / 4) * H + 360 }])).jpeg({ quality: 82 }).toFile(opt('sheet').replace(/\.jpg$/, `_${k / per + 1}.jpg`)); } }

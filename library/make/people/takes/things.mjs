// The real things of engine/src/props/things, made in Node: where the handle is and where the end that works, so that a hammer meets the nail. `real('hammer')`.
import fs from 'node:fs'; import path from 'node:path';
import * as THREE from 'three/webgpu';
const R = path.resolve(import.meta.dirname, '../../../..'), L = path.join(R, 'library');
const { Random } = await import(`${R}/engine/src/core/random.ts`), { Look } = await import(`${R}/engine/src/place/buildings/look.ts`), { Craft } = await import(`${R}/engine/src/props/craft.ts`), { THINGS } = await import(`${R}/engine/src/props/things/index.ts`);
const lib = Object.assign({}, ...fs.readdirSync(path.join(L, 'index')).filter((f) => f.endsWith('.json') && f !== 'things.json').map((f) => JSON.parse(fs.readFileSync(path.join(L, 'index', f), 'utf8')))), blank = new THREE.Texture();
export const real = (id) => {
  const t = THINGS[id]; if (!t) throw new Error(`no thing "${id}" yet: ${Object.keys(THINGS).join(' ')}`);
  const stand = (x) => ({ item: lib[x], material: new THREE.MeshStandardMaterial({ map: blank }), metres: lib[x]?.data?.metres ?? 1, color: blank, glow: null, nits: 1 }), assets = { source: { items: lib }, has: () => false, get: stand };
  const k = new Craft(new Look({ engine: { sky: { map: null } }, assets }), new Random(3), t.age ?? 0.45), root = new THREE.Group(); t.make(k); root.add(k.made('made'));
  const { works, hold, weight, radius, slide, slide2, thumbs, two, worn } = t; root.userData = { hold, handling: JSON.parse(JSON.stringify({ weight, radius, slide, slide2, thumbs, two, worn })) }; root.name = id;
  if (works) { const names = Object.keys(works); root.userData.work = (a, what = names[0]) => works[what]?.(root, a, {}); }
  return root;
};

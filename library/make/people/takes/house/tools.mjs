// What the takes of this folder have in common, on top of ../take.mjs: where each recording comes from, and some ways to drive one that are not there.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { fromPack, Take, V } from '../take.mjs'; import { writeRaw } from '../../lib/rawclip.mjs'; export { Take, V };
const HERE = import.meta.dirname, CUTS = new Map(JSON.parse(fs.readFileSync(path.join(HERE, 'cuts.json'), 'utf8')).map((j) => [j.name, j])), run = (c, ...a) => execFileSync(c, a, { stdio: ['ignore', 'ignore', 'inherit'] }), smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

// ---------------------------------------------------------------------------------------------- the sources
/** Whose recordings have been opened since this was last asked: a clip that is joined out of several has to name them all. */
const whose = new Set(), noted = (t, credit) => { whose.add(credit); return t; }; export const owed = () => { const all = [...whose].join('; '); whose.clear(); return all; };
/** A piece of a take of CMU, by its name in cuts.json. It lies in tmp/cuts; where it is missing it is cut first, and the take fetched if need be. */
export function cmu(name) {
  const job = CUTS.get(name), to = `tmp/cuts/${name}`; if (!job) throw new Error(`cuts.json knows no "${name}": ${[...CUTS.keys()].join(' ')}`);
  if (!fs.existsSync(`${to}.json`)) { const bvh = `dl/cmu/bvh/${job.file}.bvh`; if (!fs.existsSync(bvh)) run('curl', '-sSf', '-A', 'gecam-library/1.0', '--create-dirs', '-o', bvh, `https://raw.githubusercontent.com/una-dinosauria/cmu-mocap/master/data/${job.file.split('_')[0].padStart(3, '0')}/${job.file}.bvh`);
    fs.mkdirSync('tmp/cuts', { recursive: true }); fs.writeFileSync(`${to}.job.json`, JSON.stringify([job])); run('node', path.join(HERE, '../../retarget.mjs'), `${to}.job.json`, 'tmp/cuts'); fs.rmSync(`${to}.job.json`); if (!fs.existsSync(`${to}.json`)) throw new Error(`"${name}" could not be cut out of ${bvh}`); }
  return noted(Take.open(`cuts/${name}`), `CMU Graphics Lab Motion Capture Database (free for all uses); BVH by B. Hahne [${job.file}]`);
}
/** Out of Microsoft Rocketbox, by the name of its file: ../../rebuild.sh has put it on our skeleton. */
export const rocketbox = (name) => noted(Take.open(`rocketbox/${name}`), `Microsoft Rocketbox, MIT [${name}]`);
/** Out of RoboMoCap, by its name in ../../sources/list.mjs without the h1_. */
export const robomocap = (name) => { const t = Take.open(`new/h1_${name}`); return noted(t, t.c.credit); };
/** A clip that another file here has put together: its raw one if that lies in the work folder, else as it is in the pack. `credit`: whose recordings that was made of. */
export const library = async (name, credit) => noted(fs.existsSync(`tmp/new/${name}.json`) ? Take.open(`new/${name}`) : await fromPack(name), credit);

// ---------------------------------------------------------------------------------------------- ways to drive one
/** From second a to second b as it was recorded; the other way round in time if b comes first. */
export const stretch = (t, a, b) => t.clock(Array.from({ length: Math.round(Math.abs(b - a) * t.fps) + 1 }, (_, k) => a + (Math.sign(b - a) * k) / t.fps));
/** A piece in which somebody hardly moves, as a stretch of time that goes round without a seam: to and fro through it, softly. */
export const alive = (t, a, b, seconds) => { const n = Math.round(seconds * t.fps), m = (a + b) / 2, r = (b - a) / 2; return t.clock(Array.from({ length: n + 1 }, (_, k) => m - r * Math.cos((2 * Math.PI * k) / n))); };
/** A joint that has flipped over in the data for a while: from second a to second b it goes straight from how it was to how it is again. */
export const mend = (t, joint, a, b) => { const { rot, bones } = t.c, k = bones.indexOf(joint), i0 = t.frame(a), i1 = t.frame(b), g = (i) => [...rot.slice((i * t.B + k) * 4, (i * t.B + k) * 4 + 4)], p = g(i0), q = g(i1), d = p.reduce((m, v, x) => m + v * q[x], 0) < 0 ? -1 : 1; for (let i = i0 + 1; i < i1; i++) { const w = smooth((i - i0) / (i1 - i0)), r = p.map((v, x) => v * (1 - w) + d * q[x] * w), l = Math.hypot(...r); for (let x = 0; x < 4; x++) rot[(i * t.B + k) * 4 + x] = r[x] / l; } return t; };
/** How he gets into it, the stretch that goes round while he stays so, and how he comes out of it again: hk_<name>_in, _on, _out. */
export const three = (name, make, into, hold, out, source = 'cmu') => ({ [`hk_${name}_in`]: () => [make().cut(...into), { source }], [`hk_${name}_on`]: () => [alive(make(), ...hold), { loop: true, source }], ...(out ? { [`hk_${name}_out`]: () => [make().cut(...out), { source }] } : {}) });
/** As `join` in ../take.mjs, but the next one lies where it is in the room: it is not turned to where this one ends. */
Take.prototype.over = function (next, fade = 8) {
  const { c, B } = this, d = next.c, n = this.n + next.n - fade, o = { ...c, n, rot: new Float32Array(n * B * 4), hips: new Float32Array(n * 3), root: new Float32Array(n * 3) }, s = this.n - fade;
  for (let k = 0; k < n; k++) { const i = Math.min(k, this.n - 1), j = Math.max(0, k - s), w = k < s ? 0 : k >= this.n ? 1 : smooth((k - s + 0.5) / fade); for (let b = 0; b < B; b++) { const z = (k * B + b) * 4, p = (i * B + b) * 4, q = (j * B + b) * 4; let e = 0, l = 0; for (let m = 0; m < 4; m++) e += c.rot[p + m] * d.rot[q + m]; const r = [0, 1, 2, 3].map((m) => { const v = c.rot[p + m] * (1 - w) + d.rot[q + m] * (e < 0 ? -w : w); l += v * v; return v; }); l = Math.sqrt(l) || 1; for (let m = 0; m < 4; m++) o.rot[z + m] = r[m] / l; }
    for (let m = 0; m < 3; m++) o.hips[k * 3 + m] = c.hips[i * 3 + m] * (1 - w) + d.hips[j * 3 + m] * w; let y = d.root[j * 3 + 2] - c.root[i * 3 + 2]; y -= Math.round(y / (2 * Math.PI)) * 2 * Math.PI; for (let m = 0; m < 2; m++) o.root[k * 3 + m] = c.root[i * 3 + m] * (1 - w) + d.root[j * 3 + m] * w; o.root[k * 3 + 2] = c.root[i * 3 + 2] + y * w; }
  for (let k = this.n; k < n; k++) o.root[k * 3 + 2] = o.root[(this.n - 1) * 3 + 2] + d.root[(k - s) * 3 + 2] - d.root[(this.n - 1 - s) * 3 + 2]; // the turn goes on from where the seam left it, whole turns more or less
  return new Take(o);
};
/** Writes it to tmp/new/<name>. `save` of ../take.mjs puts ankles right as well; these were made without that, and stay as they are. */
export function write(t, name, o = {}) { const { c, B } = t, { rot } = c; for (let i = 1; i < t.n; i++) for (let b = 0; b < B; b++) { const p = ((i - 1) * B + b) * 4, q = (i * B + b) * 4; if (rot[p] * rot[q] + rot[p + 1] * rot[q + 1] + rot[p + 2] * rot[q + 2] + rot[p + 3] * rot[q + 3] < 0) for (let k = 0; k < 4; k++) rot[q + k] = -rot[q + k]; } const { frames, ...head } = c; fs.mkdirSync('tmp/new', { recursive: true }); writeRaw(`tmp/new/${name}`, { ...head, name, source: 'cmu', ...o, faceD: c.faceD?.length ? c.faceD : new Float32Array(0) }); }

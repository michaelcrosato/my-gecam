// People made of blobs: their files, their levels, how they are bent and what is made from them. The second half films one in the browser, beside the mesh he comes from.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { Matrix4, Vector3 } from 'three/webgpu';
import { type BlobColumns, type BlobFile, inOrder, readBlobFile, writeBlobs } from '../engine/src/people/blobs-file.ts';
import { ALL, blobAt, blobBody, LATE, TIP } from '../engine/src/people/blobs.ts';
import { elbowRoom } from '../engine/src/people/elbows.ts';
import { grimace } from '../engine/src/people/grimace.ts';
import { coarser, fewer } from '../engine/src/people/levels.ts';
import { FITS, matrices, type Prototype, skinned, softPerson, SOLID, standIn } from '../engine/src/people/load.ts';
import { palmOf } from '../engine/src/people/palm.ts';
import { J, JOINTS, N, Skeleton80 } from '../engine/src/people/rig.ts';
import { shell } from '../engine/src/people/shell.ts';
import { levelsAt, PART, PULL, STEPS, WORDS } from '../engine/src/render/blobs.ts';
import { calm } from '../tools/lib/blobs-calm.mjs';
import { onePiece } from '../tools/lib/blobs-worn.mjs';
import { Stage } from '../tools/lib/stage.mjs';
import { doll } from './helpers/doll.ts';
import { bodies, clips, index, lab, LIB, load, read, slab, spot } from './people-lab.ts';

const percent = (l: number[], p: number): number => [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * p))], S = (L: ArrayLike<number>, o: number): number[] => { const l = [[L[o], 0, 0], [L[o + 1], L[o + 2], 0], [L[o + 3], L[o + 4], L[o + 5]]]; return l.flatMap((r) => l.map((q) => r[0] * q[0] + r[1] * q[1] + r[2] * q[2])); };
const strong = (b: Uint8Array) => deflateRawSync(b, { level: 9 }), item = (id: string): any => ({ id, ...index.man_denim_jacket });
let base: Prototype, file: BlobFile; before(async () => { await load(); base = bodies.get('man_denim_jacket')!; file = doll(base.rest, base.hip); });
/** The older kind of file, as tools write it that have no encoder: 16-bit columns, and levels that nobody reads any more. */
function old(f: BlobFile, change: (h: any) => void = () => {}): Uint8Array<ArrayBuffer> {
  const b = f.blobs, n = b.n, all = n + 2, box = [-1.2, -0.2, -0.6, 1.2, 2.2, 0.6], half = (v: number) => { const F = new Float32Array([v]), x = new Uint32Array(F.buffer)[0], e = ((x >>> 23) & 255) - 112; return e <= 0 ? ((x >>> 16) & 0x8000) | Math.round(Math.abs(v) * 2 ** 24) : ((x >>> 16) & 0x8000) | (e << 10) | ((x >>> 13) & 1023); }, planes: Uint8Array[] = [];
  const wide = (get: (i: number) => number, delta: boolean) => { const p = new Uint8Array(all * 2); let was = 0; for (let i = 0; i < all; i++) { const v = get(Math.min(i, n - 1)), d = delta ? (v - was) & 0xffff : v; was = v; p[i] = d & 255; p[all + i] = d >> 8; } planes.push(p); }, byte = (a: ArrayLike<number>, k: number) => { for (let c = 0; c < k; c++) planes.push(Uint8Array.from({ length: all }, (_, i) => a[Math.min(i, n - 1) * k + c])); };
  for (let k = 0; k < 3; k++) wide((i) => Math.round(((b.place[i * 3 + k] - box[k]) / (box[k + 3] - box[k])) * 65535), true); for (let k = 0; k < 6; k++) wide((i) => half(b.shape[i * 6 + k]), false); byte(b.alpha, 1); byte(b.color, 3); byte(b.normal, 3); byte(b.rough, 1); byte(b.joint, 4); byte(b.weight, 4); byte(b.part, 1);
  const h = { n: [n, 1, 1], box, rest: [...f.rest], hip: f.hip, height: f.height, sex: f.sex, skin: f.skin, layout: [['pos', 3, 2, 1], ['chol', 6, 2, 0], ['alpha', 1, 1, 0], ['color', 3, 1, 0], ['normal', 3, 1, 0], ['rough', 1, 1, 0], ['joint', 4, 1, 0], ['weight', 4, 1, 0], ['part', 1, 1, 0]] }; change(h);
  const head = new TextEncoder().encode(JSON.stringify(h)), body = deflateRawSync(Buffer.concat(planes)), out = new Uint8Array(8 + head.length + body.length); out.set([71, 66, 76, 49]); new DataView(out.buffer).setUint32(4, head.length, true); out.set(head, 8); out.set(body, 8 + head.length); return out;
}
/** How far two sets of blobs in the same order are from each other. */
function apart(a: BlobColumns, b: BlobColumns) {
  const place: number[] = [], shape: number[] = [], turn: number[] = [], weight: number[] = []; let color = 0;
  for (let i = 0; i < a.n; i++) {
    place.push(Math.hypot(...[0, 1, 2].map((k) => a.place[i * 3 + k] - b.place[i * 3 + k])) * 1000); const p = S(a.shape, i * 6), q = S(b.shape, i * 6); shape.push(Math.hypot(...p.map((v, k) => v - q[k])) / Math.hypot(...p));
    const u = [0, 1, 2].map((k) => a.normal[i * 3 + k]), v = [0, 1, 2].map((k) => b.normal[i * 3 + k]); turn.push((Math.acos(Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v)))) * 180) / Math.PI); for (let k = 0; k < 3; k++) color += (a.color[i * 3 + k] - b.color[i * 3 + k]) ** 2 / (a.n * 3);
    const m = new Map<number, number>(); for (let k = 0; k < 4; k++) { m.set(a.joint[i * 4 + k], (m.get(a.joint[i * 4 + k]) ?? 0) + a.weight[i * 4 + k]); m.set(b.joint[i * 4 + k], (m.get(b.joint[i * 4 + k]) ?? 0) - b.weight[i * 4 + k]); } weight.push([...m.values()].reduce((s, x) => s + Math.abs(x), 0) / 510);
  }
  return { place, shape, turn, weight, color: Math.sqrt(color) };
}

describe('what the people of the library wear', () => {
  const people = Object.keys(index).filter((id) => index[id].files.blobs), worn = new Map<string, BlobColumns>(); before(async () => { for (const id of people) worn.set(id, (await readBlobFile(new Uint8Array(fs.readFileSync(path.join(LIB, index[id].files.blobs))), id)).blobs); });
  const OVER_HAIR = new Set(['man_down_jacket', 'woman_wool_coat']); // their collars lie where the bodies they were made over have hair
  test('top, trousers and shoes are each of one piece, so that a dye takes the whole garment and nothing else', () => {
    const wrong: string[] = []; for (const [id, b] of worn) {
      if (!b.worn) { wrong.push(`${id} does not say which garment each blob belongs to`); continue; } const n = [0, 0, 0, 0]; let head = 0; for (let i = 0; i < b.n; i++) { n[b.worn[i]]++; if (b.worn[i] && b.part[i] >= PART.face && b.part[i] <= PART.lid && !(b.part[i] === PART.hair && OVER_HAIR.has(id))) head++; }
      const { split, loose } = onePiece(b); if (split > 1000) wrong.push(`${id}: top and trousers part in the middle of one cloth, not at a hem (${split} pairs of neighbours)`); for (const k of [0, 1]) if (loose[k] > 0.03) wrong.push(`${id}: ${(loose[k] * 100).toFixed(1)} % of the ${['top', 'trousers'][k]} lies about in crumbs`);
      if (head) wrong.push(`${id}: ${head} blobs of face or hair take a dye`); if (n[1] < 4000 || n[2] < 700 || n[3] < 500) wrong.push(`${id}: hardly anything is top (${n[1]}), trousers (${n[2]}) or shoes (${n[3]})`);
    } assert.deepEqual(wrong, []);
  });
  test('coats, aprons and long shirts are of one garment down to the hem', () => {
    for (const [id, hem] of Object.entries({ cook: 0.36, fighter_afghan: 0.6, man_heavy_coat: 0.68, woman_long_cardigan: 0.78, woman_wool_coat: 0.42 })) {
      const b = worn.get(id)!, [front, back] = [1, -1].map((side) => { let top = 0, all = 0; for (let i = 0; i < b.n; i++) { const y = b.place[i * 3 + 1]!; if (b.part[i] === PART.clothes && y > hem && y < hem + 0.2 && Math.abs(b.place[i * 3]!) < 0.3 && b.normal[i * 3 + 2]! * side > 40) { all++; if (b.worn![i] === 1) top++; } } return top / all; });
      assert.ok(Math.max(front!, back!) > 0.97, `${id}: of what hangs above the hem only ${Math.round(front! * 100)} % in front and ${Math.round(back! * 100)} % behind is top`); // an apron is open behind, a cardigan in front
    }
  });
  test('the way it is measured finds a shirt that is dyed in rags', () => {
    const b = worn.get('man_dark_tshirt')!, rags = Uint8Array.from(b.worn!, (w, i) => (w === 1 && b.place[i * 3 + 1] < 1.1 + 0.08 * Math.sin(b.place[i * 3] * 150) * Math.cos(b.place[i * 3 + 2] * 130) ? 2 : w)), specks = Uint8Array.from(b.worn!, (w, i) => (w === 1 && i % 9 === 0 ? 2 : w)), good = onePiece(b); assert.ok(good.split < 200);
    assert.ok(onePiece(b, rags).split > 1000, `${onePiece(b, rags).split}`); assert.ok(onePiece(b, specks).split > 5000 && onePiece(b, specks).loose[1] > 0.1);
  });
});

describe('files of people made of blobs', () => {
  test('a file is small, and what comes out of it is what went in, as far as anybody can see', async () => {
    for (const thinSays of [true, false]) {
      const f = doll(base.rest, base.hip, { count: 20000, thinSays }), bytes = await writeBlobs(f, f.blobs, strong), g = await readBlobFile(bytes, 'doll'), e = apart(inOrder(f.blobs), g.blobs), what = thinSays ? 'flat blobs' : 'blobs that look elsewhere';
      assert.equal(g.blobs.n, f.blobs.n); assert.ok(bytes.length / f.blobs.n < 13, `${what}: ${(bytes.length / f.blobs.n).toFixed(1)} bytes each`); assert.ok(Math.max(...e.place) < 0.5, `${what}: places ${Math.max(...e.place)} mm`); assert.ok(percent(e.shape, 0.5) < 0.05 && percent(e.shape, 0.95) < 0.09, `${what}: shapes ${percent(e.shape, 0.5)}, ${percent(e.shape, 0.95)}`);
      assert.ok(percent(e.turn, 0.95) < 4, `${what}: directions ${percent(e.turn, 0.95)} degrees`); assert.ok(e.color < 1.6, `${what}: colours ${e.color}`); assert.ok(percent(e.weight, 0.95) < 0.04); assert.deepEqual(g.blobs.part, inOrder(f.blobs).part); assert.ok(g.rest.every((v, i) => Math.abs(v - f.rest[i]) < 1e-4) && g.hip === +f.hip.toFixed(5) && g.sex === 'm');
    }
  });
  test('weights of three joints keep their shares', async () => {
    const f = doll(base.rest, base.hip, { count: 3000 }), b = f.blobs; for (let i = 0; i < b.n; i++) { const a = i % 200, c = (i * 7) % (255 - a), d = 255 - a - c; b.joint.set([J.spine, J.chest, J.hips, 0], i * 4); b.weight.set([a, c, d, 0], i * 4); }
    const e = apart(inOrder(b), (await readBlobFile(await writeBlobs(f, b), 'doll')).blobs); assert.ok(Math.max(...e.weight) < 0.05, `${Math.max(...e.weight)}`);
  });
  test('a file can say which garment each blob belongs to: then that counts and no guess, and nothing else about him changes', async () => {
    const b = inOrder(file.blobs), worn = Uint8Array.from(b.part, (p, i) => (p === PART.clothes ? Math.floor(i / 40) % 3 : p === PART.shoes ? 3 : 0)), said = await readBlobFile(await writeBlobs(file, { ...b, worn }), 'doll'), plain = await readBlobFile(await writeBlobs(file, b), 'doll');
    assert.equal(plain.blobs.worn, undefined); assert.deepEqual(said.blobs.worn, worn); assert.deepEqual(said.blobs.part, b.part); assert.deepEqual((await readBlobFile(old({ ...file, blobs: { ...b, part: b.part.map((p, i) => p | (worn[i]! << 3)) } }, (h) => (h.worn = true)), 'doll')).blobs.worn!.reduce((s, v) => s + v, 0), worn.reduce((s, v) => s + v, 0));
    const p = blobBody(plain, 'doll').cloud, q = blobBody(said, 'doll').cloud, bits = 3 << 19; let other = 0; assert.deepEqual(p.n, q.n); p.words.forEach((v, i) => { if (v === q.words[i]) return; assert.ok(i % WORDS === 1 && (v & ~bits) === (q.words[i]! & ~bits), `number ${i % WORDS} of blob ${Math.floor(i / WORDS)} is another one`); other++; }); assert.ok(other > 1000, `${other}`);
    for (let i = 0; i < q.n[0]!; i += 7) assert.equal(blobAt(q, i).code, worn[i]); const four = coarser({ ...b, worn }, 4); for (let i = 0; i < four.n; i += 3) assert.ok(worn.subarray(four.from[i], four.from[i + 1]).includes(four.worn![i]!));
    const few = fewer({ ...b, worn }, Math.round(b.n * 0.75)), share = (w: Uint8Array, k: number) => w.reduce((s, v) => s + +(v === k), 0) / w.length; for (const k of [0, 1, 2, 3]) assert.ok(Math.abs(share(few.worn!, k) - share(worn, k)) < 0.03); await assert.rejects(writeBlobs(file, { ...b, worn: worn.map(() => 5) }).then((f) => readBlobFile(f, 'joe')), /joe[\s\S]*garment 5/);
  });
  test('the older kind is still read', async () => {
    const a = file.blobs, { blobs: b } = await readBlobFile(old(file), 'doll'); assert.equal(b.n, a.n); // in another order: each looks for its own
    for (let i = 0; i < a.n; i += 41) { let near = 0, d = 9; for (let j = 0; j < b.n; j++) { const e = Math.hypot(a.place[i * 3] - b.place[j * 3], a.place[i * 3 + 1] - b.place[j * 3 + 1], a.place[i * 3 + 2] - b.place[j * 3 + 2]); if (e < d) { d = e; near = j; } } assert.ok(d < 5e-5, `${d} m`); assert.deepEqual([...b.color.slice(near * 3, near * 3 + 3), b.joint[near * 4], b.part[near]], [...a.color.slice(i * 3, i * 3 + 3), a.joint[i * 4], a.part[i]]); const p = S(a.shape, i * 6), q = S(b.shape, near * 6); assert.ok(Math.hypot(...p.map((v, k) => v - q[k])) < Math.hypot(...p) * 0.01); }
  });
  test('blobs that look elsewhere than all around them are turned, and folds stay', () => {
    const f = doll(base.rest, base.hip, { count: 30000 }).blobs, true_ = Int8Array.from(f.normal), off = (i: number) => Math.acos(Math.max(-1, Math.min(1, [0, 1, 2].reduce((s, k) => s + f.normal[i * 3 + k] * true_[i * 3 + k], 0) / 127 / 127))) * 57.3, odd: number[] = [];
    for (let i = 7; i < f.n; i += 40) { const [x, y, z] = f.normal.subarray(i * 3, i * 3 + 3), l = Math.hypot(y, z, x + y) || 1; f.normal.set([-y, x, z].map((v) => Math.round((v / (Math.hypot(x, y, z) || l)) * 127)), i * 3); if (off(i) > 60) odd.push(i); }
    const n = calm(f); assert.ok(odd.length > 200 && n >= odd.length * 0.9 && n < odd.length * 1.6, `${n} turned, ${odd.length} were wrong`); assert.ok(percent(odd.map(off), 0.95) < 12, `${percent(odd.map(off), 0.95)} degrees left`); const others = Array.from({ length: f.n }, (_, i) => i).filter((i) => i % 40 !== 7 && f.part[i] !== PART.shoes); assert.ok(percent(others.map(off), 0.98) < 12, `${percent(others.map(off), 0.98)} degrees off what was right`);
  });
  test('a broken file says what is wrong with it, whose it is, and what to do', async () => {
    const good = await writeBlobs(file, file.blobs), says = async (bytes: Uint8Array<ArrayBuffer>, re: RegExp) => assert.rejects(readBlobFile(bytes, 'joe'), (e: Error) => { assert.match(e.message, /blobs of "joe"/); assert.match(e.message, re); assert.match(e.message, /Fix: /); return true; }), head = (change: (h: any) => void) => old(file, change);
    await says(new Uint8Array([1, 2, 3]), /does not begin with "GBL2"/); await says(good.slice(0, 40), /cut off/); await says(good.slice(0, good.length - 900), /unpack/); await says(head((h) => { h.rest.length = 10; }), /rest has 10 numbers.*240/); await says(head((h) => { h.n = [5, 5]; }), /n is \[5,5\]/); await says(head((h) => { h.layout.pop(); }), /"part" is missing/); await says(head((h) => { h.sex = 'x'; }), /sex is "x"/);
    const b = file.blobs, bad = { ...b, joint: b.joint.slice() }; bad.joint[0] = 99; await says(old({ ...file, blobs: bad }), /joint 99, and there are 80/);
  });
  test('a file whose numbers are out of this world is refused with a reason, and before it has taken any memory', async () => {
    const good = await writeBlobs(file, file.blobs, strong), long = new DataView(good.buffer).getUint32(4, true), head = JSON.parse(new TextDecoder().decode(good.slice(8, 8 + long))), raw = new Uint8Array(inflateRawSync(good.slice(8 + long))), n = head.n;
    const made = (h: unknown, body: Uint8Array = raw): Uint8Array<ArrayBuffer> => { const t = new TextEncoder().encode(JSON.stringify(h)), b = strong(body), o = new Uint8Array(8 + t.length + b.length); o.set([71, 66, 76, 50]); new DataView(o.buffer).setUint32(4, t.length, true); o.set(t, 8); o.set(b, 8 + t.length); return o; };
    const refused = async (b: Uint8Array<ArrayBuffer>, why: RegExp) => assert.rejects(readBlobFile(b, 'stranger'), (e: Error) => { assert.match(e.message, /stranger/); assert.match(e.message, why); assert.match(e.message, /Fix/); return true; }), changed = (at: number, ...v: number[]) => { const r = raw.slice(); r.set(v, at); return r; };
    assert.equal((await readBlobFile(made(head), 'stranger')).blobs.n, n); for (const h of [null, [], 'x', 5]) await refused(made(h), /its head is .*an object/); for (const k of [100, NaN]) await refused(made({ ...head, step: head.step * k }), /step/); await refused(made({ ...head, lo: [900, 0, 0] }), /far from his skeleton/);
    const stray = changed(n - 1, 0xfe); stray[2 * n - 1] = 0xff; await refused(made(head, stray), new RegExp(`blob ${n - 1} lies .* 0 to 4095`)); await refused(made({ ...head, hip: `${head.hip}` }), /hip is "/); await refused(made({ ...head, n: 1e8 }, new Uint8Array(1)), /number of blobs, 400000 at most/); await refused(made(head, changed((head.flat ? 18 : 17) * n + 3, 77)), /blob 3 belongs to part 77/);
    const last = (head.flat ? 19 : 20) * n; await refused(made(head, changed(last + 3 * n + 5, 40)), /blob 5 hangs on its second joint with 40 shares, and there are 30/); if (head.flat) await refused(made(head, changed(12 * n + 5, 200)), /blob 5 faces the way 200/); const idle = changed(last + 2 * n + 5, 250); idle[last + 4 * n + 5] = 0; assert.equal((await readBlobFile(made(head, idle), 'stranger')).blobs.joint[5 * 4 + 2], 0, 'a joint that is none, and nothing hangs on it');
    await refused(made(head, new Uint8Array(6e7)), /unpacks to more than the/); // it stops there: how much more nobody will ever know
  });
});

describe('levels', () => {
  /** How much they cover, and where and in which colour on the whole. */
  const sum = (c: BlobColumns) => { let w = 0; const at = [0, 0, 0], col = [0, 0, 0]; for (let i = 0; i < c.n; i++) { const s = S(c.shape, i * 6), area = Math.sqrt(Math.max(0, s[0] * s[4] - s[1] * s[1] + s[0] * s[8] - s[2] * s[2] + s[4] * s[8] - s[5] * s[5])) * c.alpha[i]; w += area; for (let k = 0; k < 3; k++) { at[k] += area * c.place[i * 3 + k]; col[k] += area * c.color[i * 3 + k]; } } return { w, at: at.map((v) => v / w), col: col.map((v) => v / w) }; };
  test('are joined from neighbours: a quarter and a sixteenth, as tight as before, in the same place and colour', () => {
    const b = inOrder(file.blobs), was = sum(b);
    for (const many of [4, 16]) { const c = coarser(b, many), is = sum(c); assert.ok(c.n > b.n / many - 1 && c.n < (b.n / many) * 1.7, `${b.n} -> ${c.n} by ${many}`); assert.ok(is.w > was.w * 0.8 && is.w < was.w * 1.25, `cover ${is.w / was.w}`); for (let k = 0; k < 3; k++) { assert.ok(Math.abs(is.at[k] - was.at[k]) < 0.01); assert.ok(Math.abs(is.col[k] - was.col[k]) < 3); } for (let i = 0; i < c.n; i++) { assert.equal(c.weight[i * 4] + c.weight[i * 4 + 1] + c.weight[i * 4 + 2] + c.weight[i * 4 + 3], 255); assert.ok(Math.hypot(c.normal[i * 3], c.normal[i * 3 + 1], c.normal[i * 3 + 2]) > 120); } }
  });
  test('somebody keeps his looks with seven tenths of his blobs, for a page that has to be small', async () => {
    const b = inOrder(file.blobs), c = fewer(b, Math.round(b.n * 0.7)), was = sum(b), is = sum(c); assert.ok(Math.abs(c.n / b.n - 0.7) < 0.01, `${b.n} -> ${c.n}`); assert.ok(is.w > was.w * 0.8 && is.w < was.w * 1.1, `cover ${is.w / was.w}`); for (let k = 0; k < 3; k++) { assert.ok(Math.abs(is.at[k] - was.at[k]) < 0.004); assert.ok(Math.abs(is.col[k] - was.col[k]) < 1.5); }
    const count = (q: BlobColumns, part: number) => q.part.filter((x) => x === part).length; for (const part of new Set(b.part)) assert.ok(count(c, part) > count(b, part) * 0.45, `part ${part}: ${count(b, part)} -> ${count(c, part)}`); assert.equal(fewer(b, b.n), b);
  });
  test('no blob of a coarser level lies inside a limb: both sides of a hand never become one', () => { const c = coarser(inOrder(file.blobs), 16), at = blobBody(file, 'doll').at; let deep = 0, all = 0; for (let i = 0; i < c.n; i++) { if (c.part[i] !== PART.hand) continue; const s = c.joint[i * 4] < J.rightShoulder ? 'left' : 'right', y = c.place[i * 3 + 1] - at[J[s + 'Hand'] * 3 + 1], z = c.place[i * 3 + 2] - at[J[s + 'Hand'] * 3 + 2]; all++; if (Math.hypot(y, z) < 0.018) deep++; } assert.ok(all > 8 && deep <= all * 0.1, `${deep} of ${all}`); });
  test('give way to each other without a jump', () => {
    let was = levelsAt(1000); assert.deepEqual(was, [{ level: 0, share: 1 }]); for (let ppm = 1000; ppm > 5; ppm *= 0.997) { const l = levelsAt(ppm), sum = l.reduce((s, x) => s + x.share, 0); assert.ok(Math.abs(sum - 1) < 1e-9 && l.length <= 2); for (const x of [...l, ...was]) { const a = l.find((q) => q.level === x.level)?.share ?? 0, b = was.find((q) => q.level === x.level)?.share ?? 0; assert.ok(Math.abs(a - b) < 0.03, `level ${x.level} at ${ppm.toFixed(1)}: ${b} -> ${a}`); } was = l; }
    assert.deepEqual(was, [{ level: 2, share: 1 }]); assert.equal(levelsAt(200)[0].level, 0); assert.equal(levelsAt(200, 2)[0].level, 1);
  });
});

describe('bending', () => {
  test('the card gets the joints of the skeleton: a blob on one bone goes where that bone goes', () => {
    const L = lab(3, true), p = L.people.add('man_denim_jacket', { at: [1, 2], facing: 70 }), soft = put(L, 'soft'), q = L.people.add('soft', { at: [1, 2], facing: 70 }); void p; q.act('wave'); L.run(1.5); const b = (q as any).body, c = b.blobs.cloud, at = (b.proto as Prototype).blobs!.at, W = b.root.children[0].matrixWorld as Matrix4, seen = new Set<number>();
    for (let i = 0; i < c.n[0]; i += 7) { const x = blobAt(c, i), j = x.joints[0]; if (x.weights[0] < 0.99 || j >= N) continue; seen.add(j); const rel = new Vector3(...[0, 1, 2].map((k) => x.place[k] - at[j * 3 + k])), want = rel.applyMatrix4(b.bones[j].matrixWorld), got = new Vector3(...x.place).applyMatrix4(new Matrix4().fromArray(b.blobs.now, j * 16)).applyMatrix4(W); assert.ok(want.distanceTo(got) < 1e-3, `${JOINTS[j]}: ${want.distanceTo(got)}`); }
    assert.ok(seen.size > 8, [...seen].map((j) => JOINTS[j]).join()); assert.ok(soft.blobs);
  });
  test('a run goes the same way whether somebody is a mesh or made of blobs', () => {
    const go = (id: string) => { const L = lab(5, true); if (id === 'soft') put(L, 'soft'); const p = L.people.add(id, { at: [0, 0], facing: 0, seed: 'x', name: 'Joe' }); p.hold(slab(0, 0, 0, 0.04, 0.04, 0.2)); p.goTo([3, -4]); L.run(3); p.sit([3, 0.45, -5], 180); L.run(2.5); p.act('wave'); L.run(1); return [p.position.toArray(), spot(p, 'head').toArray(), spot(p, 'leftFoot').toArray(), p.busy].flat().map((v) => (typeof v === 'number' ? +v.toFixed(3) : v)); };
    assert.deepEqual(go('soft'), go('man_denim_jacket'));
  });
  test('loose cloth hangs partly where it was a tenth of a second ago, and comes to rest', () => {
    const L = lab(7, true); put(L, 'soft'); const p = L.people.add('soft', { at: [0, 0], facing: 0 }), b = (p as any).body.blobs, off = () => LATE.map((j, i) => { let d = 0; for (let k = 0; k < 16; k++) d = Math.max(d, Math.abs(b.now[(TIP + 1 + i) * 16 + k] - b.now[j * 16 + k])); return d; }), most = () => Math.max(...off());
    assert.equal(b.cloud.joints, ALL); L.run(1); p.face(180); let far = 0; L.run(1, () => { far = Math.max(far, most()); }); assert.ok(far > 0.1, `turning: ${far}`); L.run(4); assert.ok(most() < 0.03, `at rest: ${most()}`);
  });
  test('blobs know how the skin around them is stretched, and the plain body bends as they do', () => {
    const b = blobBody(doll(base.rest, base.hip, { count: 30000, smooth: true }), 'x'), own = shell(b.cloud, b.at), k = new Skeleton80(b.rest), c = all().get('m_crouch_idle')!; k.q.fill(0); k.hips.fill(0); c.sample(1, 1, k.q); c.hips(1, 1, b.hip, k.hips); k.solve(); const M = new Float32Array(ALL * 16); M.set(matrices(k, b.inverse)); LATE.forEach((j, i) => M.copyWithin((N + 1 + i) * 16, j * 16, j * 16 + 16));
    const n = b.cloud.n[0], W = b.cloud.words, now: number[][] = [], bent: number[][] = [], rest: number[][] = [], ten = (v: number) => ((v << 22) >> 22) * (PULL / STEPS);
    for (let i = 0; i < n; i++) { // as the card does it: turned by all joints, and stretched where the share of the first ones changes
      const q = blobAt(b.cloud, i), A = new Array(9).fill(0), h = [0, 0, 0], x = [0, 0, 0], g = W[i * WORDS + 9], first = g >>> 30; let own = 0; q.joints.forEach((j, s) => { const w = q.weights[s]; if (!w) return; for (let r = 0; r < 3; r++) { let v = M[j * 16 + 12 + r]; for (let a = 0; a < 3; a++) { A[r * 3 + a] += w * M[j * 16 + a * 4 + r]; v += M[j * 16 + a * 4 + r] * q.place[a]; } h[r] += w * v; if (s < first) x[r] += w * v; } if (s < first) own += w; });
      if (first && own < 1) { const d = [ten(g), ten(g >>> 10), ten(g >>> 20)]; for (let r = 0; r < 3; r++) for (let a = 0; a < 3; a++) A[r * 3 + a] += ((x[r] / own - h[r]) / Math.max(0.02, 1 - own)) * d[a]; } now.push(h); bent.push(A); rest.push(q.place);
    }
    const know: number[] = [], turn: number[] = []; for (let i = 0; i < n; i++) for (let j = i + 1; j < Math.min(n, i + 6); j++) { const d = rest[j].map((v, a) => v - rest[i][a]), l = Math.hypot(...d); if (l > 0.03 || l < 0.004 || blobAt(b.cloud, i).code !== blobAt(b.cloud, j).code) continue; const real = Math.hypot(...now[j].map((v, a) => v - now[i][a])) / l; if (real > 1.35 && real < 2.6) { know.push(Math.hypot(...[0, 1, 2].map((r) => bent[i][r * 3] * d[0] + bent[i][r * 3 + 1] * d[1] + bent[i][r * 3 + 2] * d[2])) / l / real); turn.push(1 / real); } }
    assert.ok(know.length > 100, `${know.length} stretched pairs`); assert.ok(percent(know, 0.5) > 0.82 && percent(know, 0.5) < 1.1, `they believe ${percent(know, 0.5).toFixed(2)} of it, by turning alone ${percent(turn, 0.5).toFixed(2)}`);
    const P = skinned(own.shape, M).P; let off = 0, all2 = 0; for (let i = 0; i < P.length / 3; i += 3) { if (own.shape.J[i * 4] === J.head || !own.shape.W[i * 4 + 1]) continue; let near = 9; for (let j = 0; j < n; j += 2) near = Math.min(near, Math.hypot(P[i * 3] - now[j][0], P[i * 3 + 1] - now[j][1], P[i * 3 + 2] - now[j][2])); all2++; if (near > 0.03) off++; } assert.ok(all2 > 40 && off < all2 * 0.1, `${off} of ${all2} corners of the plain body leave the skin`);
  });
  test('faces speak, blink and smile with their joints', () => {
    const k = new Skeleton80(base.rest), rest = () => { k.q.fill(0); for (let i = 0; i < N; i++) k.q[i * 4 + 3] = 1; k.t.fill(0); k.solve(); }; rest(); const y = (n: string) => k.P[J[n] * 3 + 1], x = (n: string) => k.P[J[n] * 3], shut = y('lipTop') - y('lipBottom'), corner = y('leftMouthCorner'), lid = y('leftLidTop');
    assert.equal(grimace(k, {}), 0); assert.ok(grimace(k, { jawOpen: 0.4 }) > 0.3); k.solve(); assert.ok(y('lipTop') - y('lipBottom') > shut + 0.004); rest(); assert.ok(grimace(k, { viseme_PP: 1 }) < 0.01); k.solve(); assert.ok(y('lipTop') - y('lipBottom') < shut); rest(); grimace(k, { blinkLeft: 1 }); k.solve(); assert.ok(y('leftLidTop') < lid - 0.008); rest(); grimace(k, { smile: 1 }); k.solve(); assert.ok(y('leftMouthCorner') > corner + 0.003); assert.ok(Math.abs(x('leftMouthCorner') + x('rightMouthCorner')) < 0.002);
  });
});

/** Puts somebody made of blobs into a world of tests. */
function put(L: ReturnType<typeof lab>, id: string, o: Parameters<typeof doll>[2] = {}): Prototype { const p = softPerson(item(id), blobBody(doll(base.rest, base.hip, o), id)); L.g.assets.source.items[id] = item(id); L.g.assets.ready.set(id, p); return p; }
const all = () => new Map([...clips.values()].flat().map((c) => [c.name, c]));

describe('what is made from the blobs', () => {
  test('the plain body for rays lies just below the skin everywhere, and nowhere is a slit', () => {
    const b = blobBody(file, 'doll'), s = shell(b.cloud, b.at), t = s.trunk; assert.ok(s.shape.I.length / 3 > 800 && s.shape.I.length / 3 < 2600, `${s.shape.I.length / 3} triangles`); assert.ok([...s.shape.P].every(Number.isFinite)); let out = 0, deep = 0, n = 0;
    for (let i = 0; i < s.shape.P.length / 3; i++) { if (s.shape.J[i * 4] !== J.leftUpperLeg || s.shape.W[i * 4] < 0.99 || s.shape.P[i * 3 + 1] > base.hip - 0.12) continue; const a = b.at, r = Math.hypot(s.shape.P[i * 3] - a[J.leftUpperLeg * 3], s.shape.P[i * 3 + 2] - a[J.leftUpperLeg * 3 + 2]); if (r < 0.03) continue; n++; if (r > 0.086) out++; if (r < 0.072) deep++; } assert.ok(n > 20 && out === 0 && deep === 0, `${out} outside, ${deep} too deep of ${n}`);
    for (let y = 0.1; y < base.hip + 0.4; y += 0.01) { let wide = 0; for (let i = 0; i < s.shape.I.length; i += 3) { const v = [0, 1, 2].map((k) => s.shape.I[i + k]), h = v.map((k) => s.shape.P[k * 3 + 1]); if (Math.min(...h) <= y && Math.max(...h) >= y) wide = Math.max(wide, ...v.map((k) => Math.abs(s.shape.P[k * 3]))); } assert.ok(wide > 0.1, `a slit at ${y.toFixed(2)} m`); }
    assert.ok(t.wide.some((w) => Math.abs(w - 0.15) < 0.012), `trunk ${Math.max(...t.wide)}`); assert.ok(s.share[1] > s.share[2] && s.share[2] > s.share[3] && s.share[3] > 0); const p = softPerson(item('soft'), b), rays = standIn(p, all()); assert.ok(rays.geometry.index!.count / 3 > 600); assert.deepEqual(rays.names, ['body', 'top', 'trousers', 'shoes', 'head']); assert.equal(rays.materials.length, 5); // each garment has its own dye in a mirror
  });
  /** Of a face, the share that lies in the shade of its own head when the sun stands 65 degrees high before it: points between brows and mouth, rays that begin a little off the skin. */
  const shade = (s: { shape: { P: Float32Array; I: Uint32Array }; ranges: [number, number][] }, face: number[][]): number => {
    const { P } = s.shape, I = s.shape.I.subarray(s.ranges[1][0], s.ranges[1][0] + s.ranges[1][1]), d = [0.1, 0.906, 0.41]; let dark = 0;
    for (const p of face) { const o = [p[0], p[1], p[2] + 0.012]; for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3], e = [0, 1, 2].map((k) => P[b + k] - P[a + k]), f = [0, 1, 2].map((k) => P[c + k] - P[a + k]), h = [d[1] * f[2] - d[2] * f[1], d[2] * f[0] - d[0] * f[2], d[0] * f[1] - d[1] * f[0]], det = e[0] * h[0] + e[1] * h[1] + e[2] * h[2], t = [0, 1, 2].map((k) => o[k] - P[a + k]), u = (t[0] * h[0] + t[1] * h[1] + t[2] * h[2]) / det, q = [t[1] * e[2] - t[2] * e[1], t[2] * e[0] - t[0] * e[2], t[0] * e[1] - t[1] * e[0]], v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det, far = (f[0] * q[0] + f[1] * q[1] + f[2] * q[2]) / det; if (det < 0 || u < 0 || v < 0 || u + v > 1 || far < 0.004) continue; dark++; break; } } return dark / face.length; // det > 0: met from outside
  };
  test('a cap keeps its peak in the plain body, a helmet its rim and a head its chin: the face lies in their shade, and a bare one does not', async () => {
    const dolls = [true, false].map((cap) => { const b = blobBody(doll(base.rest, base.hip, { cap, count: 30000 }), 'x'), s = shell(b.cloud, b.at), h = J.head * 3, face: number[][] = []; for (let i = 0; i < b.cloud.n[0]; i++) { const q = blobAt(b.cloud, i); if (q.part === PART.face && q.normal[2] > 0.75 && Math.abs(q.place[1] - b.at[h + 1] - 0.09) < 0.05) face.push(q.place); } assert.ok(face.length > 100); return shade(s, face); });
    assert.ok(dolls[0] > 0.9, `only ${(dolls[0] * 100).toFixed(0)} % of the doll's face are in the shade of its cap`); assert.ok(dolls[1] < 0.1, `${(dolls[1] * 100).toFixed(0)} % of a bare face lie in the shade`);
    for (const [id, from, to] of [['pilot_white_shirt', 0.7, 1], ['police_patrol', 0.7, 1], ['soldier_olive', 0.7, 1], ['man_denim_cap', 0.6, 1], ['firefighter', 0.5, 1], ['man_blue_shirt', 0, 0.35]] as const) {
      const p = await read(id), { cloud, at } = p.blobs!, eye = at[J.leftEye * 3 + 1], face: number[][] = []; for (let i = 0; i < cloud.n[0]; i++) { const q = blobAt(cloud, i); if (q.part === PART.face && q.alpha > 0.5 && q.normal[2] > 0.6 && q.place[1] < eye && q.place[1] > eye - 0.05 && Math.abs(q.place[0]) < 0.045) face.push(q.place); }
      const s = shade(p.far as any, face); assert.ok(face.length > 100 && s >= from && s <= to, `${id}: ${(s * 100).toFixed(0)} % of ${face.length} places between eyes and mouth lie in the shade`);
    }
  });
  test('the body for rays is as thick as one sees it, trunk and legs too, but for what stands out somewhere', async () => {
    for (const id of ['pilot_white_shirt', 'man_heavy_coat', 'woman_long_hair']) {
      const p = await read(id), k = new Skeleton80(p.rest), f = FITS[0], c = all().get(p.sex === 'f' ? f[1] : f[0])!; k.q.fill(0); k.hips.fill(0); c.sample(f[2], 1, k.q); c.hips(f[2], 1, p.hip, k.hips); k.solve();
      const seen = skinned(p.far.shape, matrices(k, p.inverse)).P, { geometry: g } = standIn(p, all()), P = g.attributes.position, bone = g.attributes.skinIndex; let n = 0, there = 0;
      for (let v = 0; v < P.count; v++) if (/hips|spine|[cC]hest|Leg/.test(JOINTS[SOLID[bone.getX(v)]])) { n++; if (Math.hypot(P.getX(v) - seen[v * 3], P.getY(v) - seen[v * 3 + 1], P.getZ(v) - seen[v * 3 + 2]) < 0.001) there++; }
      assert.ok(there > n * 0.6, `${id}: only ${there} of ${n} corners of trunk and legs are where one sees them`);
    }
  });
  test('the head of the plain body is closed, looks outwards, has nothing inside, lies on the blobs, and takes no more room than the ball did', async () => {
    for (const id of ['pilot_white_shirt', 'soldier_woodland', 'woman_long_hair', 'man_down_jacket', 'firefighter']) {
      const { shape: s, ranges: [, [from, n]] } = (await read(id)).far, edges = new Map<string, number>(), at = (v: number) => [0, 1, 2].map((k) => Math.round(s.P[v * 3 + k] * 1e5)).join(); let litres = 0; assert.ok(n / 3 <= 420 && s.I.length / 3 < 2200, `${id}: ${n / 3} triangles`);
      for (let i = from; i < from + n; i += 3) { const v = [s.I[i], s.I[i + 1], s.I[i + 2]], [a, b, c] = v.map((q) => [s.P[q * 3], s.P[q * 3 + 1] - 1.5, s.P[q * 3 + 2]]); litres += ((a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6) * 1000; for (let k = 0; k < 3; k++) { const x = at(v[k]), y = at(v[(k + 1) % 3]); if (x !== y) edges.set(x < y ? `${x} ${y}` : `${y} ${x}`, (edges.get(x < y ? `${x} ${y}` : `${y} ${x}`) ?? 0) + (x < y ? 1 : -1)); } }
      const open = [...edges.values()].filter(Boolean).length; assert.ok(open < 12, `${id}: ${open} of ${edges.size} edges are open`); assert.ok(litres > 4.5 && litres < 12, `${id}: ${litres.toFixed(1)} litres, so it looks inwards or is hollow`);
    }
  });
  test('arms keep off a belly, and slim people move as before', () => {
    for (const belly of [0.12, 0.26]) {
      const p = softPerson(item('x'), blobBody(doll(base.rest, base.hip, { belly }), 'x')), k = new Skeleton80(p.rest), c = all().get('m_idle_neutral_01')!; let most = 0, near = 9;
      for (let t = 0; t < 4; t += 0.5) { k.q.fill(0); k.hips.fill(0); c.sample(t, 1, k.q); c.hips(t, 1, p.hip, k.hips); k.solve(); const was = k.P.slice(); elbowRoom(k, p.blobs!); for (const s of ['left', 'right']) for (const n of ['LowerArm', 'Hand']) { const j = J[s + n] * 3; most = Math.max(most, Math.hypot(k.P[j] - was[j], k.P[j + 1] - was[j + 1], k.P[j + 2] - was[j + 2])); if (n === 'LowerArm') near = Math.min(near, Math.abs(k.P[j] - k.P[J.spine * 3])); } }
      if (belly < 0.2) assert.ok(most < 0.05, `slim: ${most}`); else assert.ok(near > 0.27 && most < 0.35, `elbows ${near} from the middle, moved ${most}`);
    }
  });
  test('top, trousers and shoes are told apart, and a second one wears other clothes', () => {
    const b = blobBody(file, 'doll'), c = b.cloud, seen = [0, 0, 0, 0]; let wrong = 0; for (let i = 0; i < c.n[0]; i++) { const x = blobAt(c, i); seen[x.code]++; if (x.part === PART.clothes && (x.color[0] > x.color[2]) !== (x.code === 1)) wrong++; } assert.ok(wrong < c.n[0] * 0.01, `${wrong} wrong`); assert.ok(seen.every((n) => n > 100)); assert.ok(b.mean[0]![0] > b.mean[0]![2] * 4 && b.mean[1]![2] > b.mean[1]![0] * 4);
    const L = lab(2); put(L, 'soft'); const [p, q] = [0, 1].map((i) => L.people.add('soft', { at: [i, 0] })) as any[], d = (x: any) => x.body.blobs.dye.map((v: any) => v.toArray().map((y: number) => +y.toFixed(3)).join()).join(' '); assert.notEqual(d(p), d(q)); assert.ok(p.body.blobs.dye[0].x > 0.8 && p.body.blobs.dye[0].x < 1.2);
  });
  test('long hair hangs on a joint of its own', () => { const long = blobBody(doll(base.rest, base.hip, { hair: true }), 'x'), short = blobBody(file, 'x'); assert.ok(long.loose && !short.loose); let tips = 0; for (let i = 0; i < long.cloud.n[0]; i++) { const x = blobAt(long.cloud, i); if (x.part === PART.hair && x.joints.some((j, k) => j === TIP && x.weights[k] > 0.5)) tips++; } assert.ok(tips > 100); });
  test('a dark collar or a shadow on the throat that the file calls hair does not swing, nor do a few stray blobs behind the neck', () => {
    const like = (where: (x: number, y: number, z: number) => boolean, most: number) => { const f = doll(base.rest, base.hip), part = f.blobs.part.slice(), at = blobBody(file, 'x').at, o = J.head * 3; let n = 0; for (let i = 0; i < f.blobs.n && n < most; i++) if (where(f.blobs.place[i * 3] - at[o], f.blobs.place[i * 3 + 1] - at[o + 1], f.blobs.place[i * 3 + 2] - at[o + 2])) { part[i] = PART.hair; n++; } return { n, loose: blobBody({ ...f, blobs: { ...f.blobs, part } }, 'x').loose }; };
    const collar = like((x, y, z) => y < -0.13 && y > -0.4 && Math.abs(x) < 0.05 && z > 0.05, 1e9), stray = like((_, y, z) => y < -0.13 && z < -0.03, 12), hair = like((_, y, z) => y < -0.13 && y > -0.5 && z < -0.03, 1e9); assert.ok(collar.n > 20 && !collar.loose, `${collar.n} at the throat`); assert.ok(stray.n === 12 && !stray.loose); assert.ok(hair.n > 40 && hair.loose, `${hair.n} on the back`);
  });
  test('his own hands are measured for whoever closes them round a wheel', () => { const h = palmOf(softPerson(item('soft'), blobBody(doll(base.rest, base.hip, { count: 30000 }), 'soft'))); assert.ok(h.part.some((l) => l.length > 0)); assert.equal(h.kind, palmOf(base).kind); for (const k of [h, palmOf(base)]) { const up = k.part.flatMap((l) => Array.from({ length: l.length / 7 }, (_, i) => l[i * 7 + 1])); assert.ok(Math.min(...up) > -0.07 && Math.max(...up) < 0.07, `skin ${(Math.min(...up) * 1000).toFixed(0)} to ${(Math.max(...up) * 1000).toFixed(0)} mm above the wrist`); } });
  test('a face can be shown: then its head carries no mark', () => { const L = lab(4); put(L, 'soft'); for (const id of ['soft', 'man_denim_jacket']) { const p = L.people.add(id, { at: [0, 0] }) as any, marks = () => (p.body.blobs ? p.body.blobs.looks.filter((m: any) => m.userData.surface.face).length : p.body.meshes.filter((m: any) => m.material.userData.surface?.face).length); assert.ok(marks() > 0, id); p.body.masked = false; assert.equal(marks(), 0, id); p.body.masked = true; assert.ok(marks() > 0, id); } });
});

const soft = process.env.GC_GPU === 'swiftshader';
describe('people made of blobs before the lens', { timeout: 900000 }, () => {
  let s: any; before(async () => { s = await Stage.open(path.join(import.meta.dirname, 'games/blobs'), { gpu: soft ? 'swiftshader' : undefined, width: 640, height: 480 }); }); after(async () => { await s?.close(); });
  const js = (fn: any, ...a: unknown[]): Promise<any> => s.page.evalWith({ timeout: 300000 }, fn, ...a);
  const show = async (args: Record<string, string>, seconds = soft ? 0.5 : 1): Promise<void> => { await js((a: any) => { (globalThis as any).gecam.session.args = a; }, args); await s.call('begin', false, 1); await s.call('advance', seconds, soft ? 0.15 : 0.6); };
  /** A texture of the G-buffer, or the light on it, as numbers, one row after the other. */
  const read = async (what: 'albedo' | 'velocity' | 'id' | 'depth' | 'light'): Promise<{ w: number; h: number; at: (x: number, y: number) => number[] }> => {
    const r = await js(async (what: string) => { const e = (globalThis as any).gecam.session.engine, t = what === 'light' ? e.view.lighting.color : e.renderer.backend.get(e.view.gbuffer[what]).texture, d = e.gpu.device, row = Math.ceil((t.width * (what === 'light' ? 8 : 4)) / 256) * 256, b = d.createBuffer({ size: row * t.height, usage: 9 }), enc = d.createCommandEncoder(); enc.copyTextureToBuffer({ texture: t, aspect: what === 'depth' ? 'depth-only' : 'all' }, { buffer: b, bytesPerRow: row }, [t.width, t.height]); d.queue.submit([enc.finish()]); await b.mapAsync(1); const u = new Uint8Array(b.getMappedRange()); let a = ''; for (let i = 0; i < u.length; i += 0x8000) a += String.fromCharCode(...u.subarray(i, i + 0x8000)); b.destroy(); return { w: t.width, h: t.height, row, data: btoa(a) }; }, what);
    const b = Buffer.from(r.data, 'base64'), half = (h: number) => { const x = (h >> 10) & 31, m = h & 1023; return (h & 0x8000 ? -1 : 1) * (x ? 2 ** (x - 15) * (1 + m / 1024) : 2 ** -14 * (m / 1024)); }; return { w: r.w, h: r.h, at: (x, y) => { const k = y * r.row + x * (what === 'light' ? 8 : 4); return what === 'light' ? [0, 2, 4].map((o) => half(b.readUInt16LE(k + o))) : what === 'albedo' ? [b[k], b[k + 1], b[k + 2]] : what === 'velocity' ? [half(b.readUInt16LE(k)), half(b.readUInt16LE(k + 2))] : what === 'id' ? [b.readUInt32LE(k)] : [b.readFloatLE(k)]; } };
  };
  /** Pixels of people, found by the material of what is there: neither the grey of the wall nor sky. */
  const people = async () => { const id = await read('id'), a = await read('albedo'), rows: number[] = await js(() => { const e = (globalThis as any).gecam.session.engine, l: number[] = []; e.scene.traverse((o: any) => { if (o.isBlobs) l.push(...o.rows); else if (o.isSkinnedMesh && o.name !== 'rays') l.push(o.material.userData.gid); }); return l; }), set = new Set(rows), on: [number, number][] = []; for (let y = 0; y < id.h; y++) for (let x = 0; x < id.w; x++) if (set.has(id.at(x, y)[0] >>> 20)) on.push([x, y]); const mean = [0, 1, 2].map((k) => on.reduce((c, [x, y]) => c + a.at(x, y)[k], 0) / Math.max(1, on.length)); return { on, mean, w: id.w, h: id.h, id, a }; };

  test('he fills the same pixels in the same colours as his mesh', async () => {
    await show({ as: 'mesh' }); const m = await people(); await show({ as: 'blobs' }); const b = await people(), key = ([x, y]: [number, number]) => y * m.w + x, have = new Set(m.on.map(key)), both = b.on.filter((p) => have.has(key(p))).length, share = both / (m.on.length + b.on.length - both); assert.ok(m.on.length > 300, `${m.on.length} pixels of the mesh`); assert.ok(share > (soft ? 0.7 : 0.86), `${(share * 100).toFixed(0)} % of the pixels in common`);
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(m.mean[k] - b.mean[k]) < 14, `colour ${m.mean.map(Math.round)} as a mesh, ${b.mean.map(Math.round)} as blobs`);
  });
  test('is lit like his mesh', async () => {
    const lit = async () => { const { on } = await people(), l = await read('light'); return [0, 1, 2].map((k) => on.reduce((c, [x, y]) => c + l.at(x, y)[k], 0) / on.length); }; await show({ as: 'mesh' }); const m = await lit(); await show({ as: 'blobs' }); const b = await lit();
    for (let k = 0; k < 3; k++) assert.ok(m[k] > 0.01 && Math.abs(b[k] / m[k] - 1) < (soft ? 0.3 : 0.2), `light ${m.map((v) => v.toFixed(3))} from the mesh, ${b.map((v) => v.toFixed(3))} from the blobs`);
  });
  test('the ground before him stays lit, also in the small pictures of a machine without a card', async () => { // there corners are drawn on a coarse grid, and rays once began below the ground
    await show({}); const seen: number[] = []; for (let i = 0; i < 24; i++) { await s.call('advance', 1 / 60, 1 / 60); const l = await read('light'); for (const [x, y] of [[0.1, 0.9], [0.4, 0.97], [0.9, 0.9], [0.9, 0.78]]) seen.push(l.at(Math.floor(x * l.w), Math.floor(y * l.h))[1]); } const usual = percent(seen, 0.5), least = Math.min(...seen); assert.ok(usual > 0.05 && least > usual * 0.7, `usually ${usual.toFixed(3)}, but once ${least.toFixed(3)}`);
  });
  test('what stands before him hides him, whole or half', async () => { await show({ do: 'stand' }); const all = (await people()).on, foot = Math.max(...all.map((p) => p[1])); await show({ do: 'gone' }); assert.equal((await people()).on.length, 0); await show({ do: 'behind' }); const half = (await people()).on; assert.ok(half.length > all.length * 0.3 && half.length < all.length * 0.75, `${half.length} of ${all.length}`); assert.ok(Math.max(...half.map((p) => p[1])) < foot - 8); });
  test('when he crouches his shirt has no holes', async () => {
    await show({ do: 'crouch' }, soft ? 0.6 : 1.2); const { on, w } = await people(), rows = new Map<number, number[]>(); for (const [x, y] of on) (rows.get(y) ?? rows.set(y, []).get(y)!).push(x); let gaps = 0; for (const l of rows.values()) { l.sort((a, b) => a - b); for (let i = 1; i < l.length; i++) { const d = l[i] - l[i - 1] - 1; if (d > 0 && d < w * 0.012) gaps += d; } } assert.ok(on.length > 300 && gaps < on.length * 0.012, `${gaps} pixels of the wall show through ${on.length} of him`);
  });
  test('two of them who hide each other: every pixel belongs to one, the nearer one in front', async () => { await show({ do: 'two' }); const { on, id } = await people(), who = new Map<number, number>(); for (const [x, y] of on) { const g = id.at(x, y)[0] & 0xfffff; who.set(g, (who.get(g) ?? 0) + 1); } const n = [...who.values()].filter((v) => v > on.length * 0.02).sort((a, b) => b - a); assert.equal(n.length, 2, `${n}`); // the lining that shows in a gap here and there has an id of its own
    assert.ok(n[1] > n[0] * 0.15 && n[1] < n[0] * 0.8, n.join()); });
  test('the shutter knows how fast he goes', async () => {
    await show({ do: 'walk' }, 1.4); const { on } = await people(), v = await read('velocity'), z = await read('depth'), speed = await js(() => (globalThis as any).gecam.session.run.people.all[0].speed), P = await js(() => (globalThis as any).gecam.session.engine.view.camera.projectionMatrix.elements), all: number[] = on.map(([x, y]) => (v.at(x, y)[0] * ((0.05 * 130000) / (0.05 + z.at(x, y)[0] * 130000)) * 60) / P[0]);
    assert.ok(Math.abs(percent(all, 0.5) - speed) < speed * 0.25, `${percent(all, 0.5).toFixed(2)} m/s in the picture, ${speed.toFixed(2)} on the ground`);
  });
  test('the recorder finds the face in the ids, unless it may be shown', async () => {
    const faces = async () => { const { on, id, h } = await people(), rows: number[] = await js(() => { const e = (globalThis as any).gecam.session.engine; return Array.from({ length: 4096 }, (_, i) => i).filter((i) => e.table.ints[i * 16 + 8] & 64); }), set = new Set(rows), f = on.filter(([x, y]) => set.has(id.at(x, y)[0] >>> 20)); void h; return { f, on }; };
    await show({}); const { f, on } = await faces(), top = Math.min(...on.map((p) => p[1])), foot = Math.max(...on.map((p) => p[1])); assert.ok(f.length > on.length * 0.03, `${f.length} of ${on.length}`); assert.ok(f.every(([, y]) => y < top + (foot - top) * 0.25)); await js(() => { (globalThis as any).gecam.session.run.people.all[0].body.masked = false; }); await s.call('advance', 0.1, 0.1); assert.equal((await faces()).f.length, 0);
    // Blobs of his own arms beside the lens, off the picture, once grew until their faint edges lay over all of him, and his face was a sleeve.
    await show({ do: 'wheel' }); const w = await faces(); assert.ok(w.f.length > w.on.length * 0.2, `${w.f.length} of ${w.on.length} at the wheel, the lens between his arms`);
  });
  test('half as a plain body and half as blobs he is whole, in every picture that is taken of him', async () => {
    await show({ do: 'crowd' }, soft ? 0.3 : 0.7); const r: { what: string; all: number; gone: number; own: number }[] = await js(async () => {
      const S = (globalThis as any).gecam.session, e = S.engine, d = e.gpu.device, c = S.run.people.crowds[0], was = c.approach.bind(c); let half = 1; c.approach = (...a: number[]) => { was(...a); for (const m of c.members) if (m.soft) m.share = m.soft.share = half; }; for (const x of e.extra) { x.every = 1; x.view.index = e.view.index + 29; } // a second picture counts for itself, only every other one
      const read = async (v: any) => { const t = e.renderer.backend.get(v.gbuffer.id).texture, row = Math.ceil((t.width * 4) / 256) * 256, b = d.createBuffer({ size: row * t.height, usage: 9 }), k = d.createCommandEncoder(); k.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: row }, [t.width, t.height]); d.queue.submit([k.finish()]); await b.mapAsync(1); return new Uint32Array(b.getMappedRange().slice(0)); };
      const blobs = new Set<number>(), his = new Set<number>(); const out: any[] = []; for (const v of [e.view, ...e.extra.map((x: any) => x.view)]) {
        const [i0, i, f] = [e.view.index, v.index, v.lighting.frame], shoot = async (share: number) => { half = share; e.view.index = i0; v.index = i; v.lighting.frame = f; await e.draw(); return read(v); }, a = await shoot(1), b = await shoot(0.5); for (const m of c.members) if (m.soft) for (const q of m.soft.rows) { blobs.add(q); his.add(q); } c.object.children.forEach((q: any) => { if (q.isMesh && !q.isInstancedMesh) his.add(q.material.userData.gid); });
        let all = 0, gone = 0; for (let k = 0; k < a.length; k++) if (blobs.has(a[k] >>> 20)) { all++; if (!his.has(b[k] >>> 20)) gone++; } out.push({ what: v === e.view ? 'the main camera' : 'the second picture', all, gone, own: Math.abs(i - i0) % 64 });
      } return out;
    });
    assert.equal(r.length, 2); assert.ok(r[1].own > 0, 'both count alike: this proves nothing'); for (const { what, all, gone } of r) { assert.ok(all > 400, `${what}: ${all} pixels of people`); assert.ok(gone < all * (soft ? 0.14 : 0.1), `${what}: ${((100 * gone) / all).toFixed(0)} % of him are missing`); }
  });
  test('hair that looks away does not outweigh all the rest', async () => {
    await show({ as: 'doll' }); const r: { n: number; most: number; odd: number; away: number } = await js(async () => {
      const e = (globalThis as any).gecam.session.engine, L = e.view.people, d = e.gpu.device, get = async (g: any) => { const c = d.createBuffer({ size: g.size, usage: 9 }), enc = d.createCommandEncoder(); enc.copyBufferToBuffer(g, 0, c, 0, g.size); d.queue.submit([enc.finish()]); await c.mapAsync(1); return new Uint32Array(c.getMappedRange().slice(0)); };
      await e.draw(); const recs = await get(L.b.recs), keys = await get(L.b.keys), n = L.stats.blobs, half = (h: number) => { const x = (h >> 10) & 31, m = h & 1023; return (h & 0x8000 ? -1 : 1) * (x === 31 ? Infinity : x ? 2 ** (x - 15) * (1 + m / 1024) : 2 ** -14 * (m / 1024)); }; let most = 0, k = 0, odd = 0, away = 0;
      for (let i = 0; i < n; i++) { if (keys[i] === 0xffffffff) continue; k++; const w = recs[i * 12 + 7], l = Math.hypot(half(w & 65535), half(w >>> 16)); most = Math.max(most, l); if (l > 2.5) away++; if (l > 2.7) odd++; } return { n: k, most, odd, away };
    });
    assert.ok(r.n > 300 && r.away > r.n * 0.02, `${r.away} of ${r.n} blobs look away`); assert.equal(r.odd, 0, `${r.odd} of ${r.n} blobs lie farther out than the edge, up to ${r.most.toFixed(0)} times as far as one that is seen edge-on`);
  });
  test('with his hands behind his back nobody has a dark patch on arm or chest, and folded arms still take light from what is under them', async () => {
    const light = async (stance: string, bare: boolean) => { await show({ as: 'police_patrol', do: stance, near: 'yes', sky: 'overcast', ...(bare ? { bare: 'yes' } : {}) }, soft ? 0.7 : 1.4); return { ...(await people()), l: await read('light') }; };
    /** Of what one sees of him, how much has less than a quarter of the light it would have without the body that rays meet, in patches (under chin and arms it is a third); and how much light that body takes on the average. */
    const lost = async (stance: string) => { const a = await light(stance, false), b = await light(stance, true), on = new Set(b.on.map(([x, y]) => y * b.w + x)), left = new Map<number, number>(); for (const [x, y] of a.on) if (on.has(y * a.w + x)) left.set(y * a.w + x, a.l.at(x, y)[1] / Math.max(1e-4, b.l.at(x, y)[1])); let dark = 0, sum = 0; for (const [i, v] of left) { sum += v; if (v > 0.25) continue; let same = 0; for (const j of [i - 1, i + 1, i - a.w, i + a.w]) if ((left.get(j) ?? 1) < 0.35) same++; if (same > 2) dark++; } return { patches: (dark / left.size) * 100, left: sum / left.size }; };
    const guard = await lost('guard'), folded = await lost('folded'); console.log(`      hands behind the back: ${guard.patches.toFixed(2)} % in dark patches, ${(guard.left * 100).toFixed(0)} % of the light left; folded arms: ${folded.patches.toFixed(2)} %, ${(folded.left * 100).toFixed(0)} %`);
    for (const [n, l] of [['behind his back', guard], ['folded', folded]] as const) assert.ok(l.patches < 0.15, `arms ${n}: ${l.patches.toFixed(2)} % of him lie in dark patches`); assert.ok(folded.left < 0.97, 'light goes through his arms');
  });
  test('the peak of a cap throws its shadow on the face below it, in the sun and under a lamp', async () => {
    const lit = async (as: string, time: string): Promise<number> => { await show({ as, time, ...(time === '23:30' ? { lamp: 'yes' } : {}) }); const { on } = await people(), a = await read('albedo'), l = await read('light'), top = Math.min(...on.map((p) => p[1])), foot = Math.max(...on.map((p) => p[1])), face = on.filter(([x, y]) => { const [r, g, b] = a.at(x, y); return r > 150 && g > 105 && g < 185 && b < 165 && y > top + (foot - top) * 0.05 && y < top + (foot - top) * 0.12; }); assert.ok(face.length > 20, `${face.length} pixels of the face`); return face.reduce((s, [x, y]) => s + l.at(x, y)[1], 0) / face.length; };
    for (const [time, most] of [['13:00', soft ? 0.92 : 0.75], ['23:30', soft ? 0.7 : 0.5]] as const) { const bare = await lit('doll', time), cap = await lit('capped', time); console.log(`      ${time}: his face has ${bare.toFixed(3)} without a cap and ${cap.toFixed(3)} with one`); assert.ok(bare > 0.02 && cap < bare * most, `at ${time} his face has ${bare.toFixed(3)} without a cap and ${cap.toFixed(3)} with one`); } // by day the sky still lights it; without a card his face is a few dozen pixels, and not all of them lie in the shade
  });
  test('the card bends blobs as the processor does', async () => {
    await show({ do: 'walk' }, 1); const off: { most: number; n: number } = await js(async () => {
      const e = (globalThis as any).gecam.session.engine, L = e.view.people, b = e.blobs.list[0], d = e.gpu.device, n = b.cloud.n[0], get = async (g: any) => { const c = d.createBuffer({ size: g.size, usage: 9 }), enc = d.createCommandEncoder(); enc.copyBufferToBuffer(g, 0, c, 0, g.size); d.queue.submit([enc.finish()]); await c.mapAsync(1); return c.getMappedRange(); }; L.only = 0; const p = e.view.settling; void p; await e.draw(); const recs = new Float32Array(await get(L.b.recs)), keys = new Uint32Array(await get(L.b.keys)), W = b.cloud.words, each = W.length / b.cloud.n.reduce((t: number, v: number) => t + v, 0), box = b.cloud.box, V = e.view.camera, M = b.matrixWorld.elements, vi = V.matrixWorldInverse.elements, P = V.projectionMatrix.elements, w = L.width, h = L.height, j = e.view.lighting.jitter; let most = 0, seen = 0;
      for (let i = 0; i < n; i += 11) { if (keys[i] === 0xffffffff) continue; const o = i * each, x = [0, 1, 2].map((k) => box[k] + ([W[o] & 65535, W[o] >>> 16, W[o + 1] & 65535][k] / 65535) * (box[k + 3] - box[k])), q = [0, 0, 0]; for (let k = 0; k < 4; k++) { const g = ((W[o + 8] >>> (8 * k)) & 255) / 255, m = ((W[o + 7] >>> (8 * k)) & 255) * 16; if (g) for (let r = 0; r < 3; r++) q[r] += g * (b.now[m + r] * x[0] + b.now[m + 4 + r] * x[1] + b.now[m + 8 + r] * x[2] + b.now[m + 12 + r]); } const a = [0, 1, 2].map((r) => M[r] * q[0] + M[4 + r] * q[1] + M[8 + r] * q[2] + M[12 + r]), v = [0, 1, 2].map((r) => vi[r] * a[0] + vi[4 + r] * a[1] + vi[8 + r] * a[2] + vi[12 + r]), px = w / 2 - j[0] + ((P[0] * w) / 2) * (v[0] / -v[2]), py = h / 2 - j[1] - ((P[5] * h) / 2) * (v[1] / -v[2]); most = Math.max(most, Math.hypot(recs[i * 12] - px, recs[i * 12 + 1] - py), Math.abs(recs[i * 12 + 2] + v[2]) * 100); seen++; } L.only = null; return { most, n: seen };
    }); assert.ok(off.n > 800, `${off.n} blobs`); assert.ok(off.most < 0.05, `off by ${off.most} pixels or centimetres`);
  });
});

describe('whoever comes into the picture for the first time', { timeout: soft ? 900000 : 300000 }, () => {
  let s: any; before(async () => { s = await Stage.open(path.join(import.meta.dirname, 'games/blobs'), { gpu: soft ? 'swiftshader' : undefined, width: 640, height: 480 }); }); after(async () => { await s?.close(); });
  test('makes nobody wait: everything the card needs for him is there before the game begins, made of blobs or not, behind the lens or hidden', async () => {
    const js = (fn: any, ...a: unknown[]): Promise<any> => s.page.evalWith({ timeout: 300000 }, fn, ...a); await js(() => { (globalThis as any).gecam.session.args = { do: 'late' }; }); await s.call('begin', false, 1); await s.call('advance', soft ? 0.1 : 0.4, soft ? 0.1 : 0.4);
    const r: { name: string; made: string[]; before: number; after: number }[] = await js(async () => {
      const S = (globalThis as any).gecam.session, e = S.engine, d = e.gpu.device, made: string[] = []; for (const k of ['createRenderPipeline', 'createRenderPipelineAsync', 'createComputePipeline', 'createComputePipelineAsync']) { const was = d[k]; d[k] = function (o: any) { made.push(`${k} ${o.label ?? ''}`); return was.call(d, o); }; }
      const gb = e.view.gbuffer, of = (t: any) => e.renderer.backend.get(t).texture.format, real = { albedo: of(gb.albedo), normal: of(gb.normal), glow: of(gb.emissive), velocity: of(gb.velocity), id: of(gb.id), depth: of(gb.depth) }; if (JSON.stringify(real) !== JSON.stringify(gb.formats)) made.push(`the G-buffer is ${JSON.stringify(real)}, and prepared for ${JSON.stringify(gb.formats)}`);
      const seen = async (o: any) => { const x = o.object ?? o, t = e.renderer.backend.get(gb.id).texture, row = Math.ceil((t.width * 4) / 256) * 256, b = d.createBuffer({ size: row * t.height, usage: 9 }), k = d.createCommandEncoder(); k.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: row }, [t.width, t.height]); d.queue.submit([k.finish()]); await b.mapAsync(1); const ids = new Uint32Array(b.getMappedRange()), rows = new Set<number>(); x.traverse((q: any) => { if (q.isBlobs) for (const r of q.rows) rows.add(r); else if (q.isMesh && q.name !== 'rays') for (const m of [q.material].flat()) rows.add(m.userData.gid); }); let n = 0; for (const v of ids) if (rows.has(v >>> 20)) n++; return n; };
      const out: any[] = []; for (const [i, o] of S.state.late.entries()) { made.length = i ? 0 : made.length; const before = await seen(o); if (o.object?.visible === false) o.object.visible = true; else o.position.set(i - 1, i > 1 ? 1 : 0, -2); S.step(); await e.draw(); out.push({ name: o.name || o.type, made: [...made], before, after: await seen(o) }); } return out;
    });
    assert.equal(r.length, 5); for (const [i, { name, made, before: was, after: is }] of r.entries()) { assert.equal(was, 0, `${name} was in the picture already`); if (i < 4) assert.ok(is > 100, `${name}: ${is} pixels`); /* glass is drawn after the light */ assert.deepEqual(made, [], `${name} comes in, and only now these are made`); }
  });
});

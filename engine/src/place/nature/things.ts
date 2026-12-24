import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, MeshStandardNodeMaterial, type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Game } from '../../contract.ts';

const { Fn, positionGeometry, positionPrevious, uniform, vec3, vec4, sin, cos, select, fract, uv } = TSL as any;

/** Library models that may or may not be there yet: a place without them still works. */
export function prop(g: Game, id: string, o: Parameters<Game['props']['add']>[1]): Object3D | null {
  const a = (g as any).assets;
  return a?.source?.items?.[id]?.kind === 'model' && a.has(id) ? g.props.add(id, o) : null;
}

/** A wind sock on its pole: turns with g.sky.wind and stands out straighter the harder it blows. */
export function windSock(g: Game, at: Vector3, height = 5.5): Group {
  const o = new Group(), pole = new Mesh(new CylinderGeometry(0.035, 0.05, height, 8), new MeshStandardMaterial({ color: 0x9a9a92, roughness: 0.6, metalness: 0.4 })), cloth = new CylinderGeometry(0.24, 0.11, 2.3, 14, 14, true).rotateX(-Math.PI / 2).translate(0, 0, -1.15);
  pole.position.y = height / 2; o.name = 'wind sock';
  const m = new MeshStandardNodeMaterial({ side: DoubleSide, roughness: 0.85 }), head = uniform(0), lift = uniform(0.4), now = uniform(0), was = uniform(0);
  const place = (t: any) => { const p = positionGeometry, l = p.z.negate().div(2.3), sag = lift.oneMinus().mul(1.35), a = sag.mul(l.mul(0.55).add(0.45)).add(sin(t.mul(9).sub(l.mul(6))).mul(l).mul(lift).mul(0.12)), z = p.z.mul(cos(a)).add(p.y.mul(0.2).mul(sin(a))), y = p.y.mul(cos(a).mul(0.4).add(0.6)).add(p.z.mul(sin(a))), x = p.x.add(sin(t.mul(7).sub(l.mul(5))).mul(l).mul(lift).mul(0.1)); return vec3(x.mul(cos(head)).add(z.mul(sin(head))), y, z.mul(cos(head)).sub(x.mul(sin(head)))); };
  m.positionNode = Fn(() => { positionPrevious.assign(place(was)); return place(now); })();
  m.colorNode = vec4(select(fract(uv().y.mul(2.5)).greaterThan(0.5), vec3(0.72, 0.17, 0.025), vec3(0.62, 0.58, 0.52)), 1);
  m.color = new Color(0.6, 0.25, 0.1); m.userData.surface = { thin: 0.5 };
  const sock = new Mesh(cloth, m); sock.position.y = height - 0.12; sock.frustumCulled = false; sock.userData.rays = false; sock.userData.solid = false;
  o.add(pole, sock); o.position.copy(at);
  g.world.add(o, { surface: 'metal' });
  g.engine.use('wind sock ' + o.id, { frame() { const w = g.sky.wind, gust = w.speed * (1 + 0.3 * Math.sin(g.time * 0.7 + o.id)); was.value = now.value; now.value = g.time; head.value = (-w.heading * Math.PI) / 180 + 0.25 * Math.sin(g.time * 0.9 + o.id); lift.value += (Math.min(1, gust / 8) - lift.value) * 0.04; } }, 11);
  return o;
}
/** Triangles of several simple shapes in one geometry. */
function joined(list: BufferGeometry[]): BufferGeometry {
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const g of list) { const n = pos.length / 3; pos.push(...(g.attributes.position.array as Float32Array)); nrm.push(...(g.attributes.normal.array as Float32Array)); uv.push(...(g.attributes.uv.array as Float32Array)); for (let i = 0; i < g.index!.count; i++) idx.push(g.index!.getX(i) + n); g.dispose(); }
  const o = new BufferGeometry(); o.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); o.setAttribute('normal', new BufferAttribute(Float32Array.from(nrm), 3)); o.setAttribute('uv', new BufferAttribute(Float32Array.from(uv), 2)); o.setIndex(idx);
  return o;
}
const drum = (): BufferGeometry => joined([new CylinderGeometry(0.285, 0.285, 0.86, 16).translate(0, 0.44, 0), ...[0.02, 0.3, 0.58, 0.86].map((y) => new CylinderGeometry(0.297, 0.297, 0.03, 16).translate(0, y, 0)), new CylinderGeometry(0.035, 0.035, 0.03, 8).translate(0.17, 0.885, 0)]);
const crate = (): BufferGeometry => joined([new BoxGeometry(0.74, 0.44, 0.5).translate(0, 0.24, 0), ...[0.05, 0.24, 0.43].flatMap((y) => [-0.262, 0.262].map((z) => new BoxGeometry(0.8, 0.13, 0.02).translate(0, y, z))), ...[-0.36, 0.36].flatMap((x) => [-0.275, 0.275].map((z) => new BoxGeometry(0.07, 0.48, 0.02).translate(x, 0.24, z)))]);
interface Ground { at(d: number, side: number): { point: Vector3; heading: number }; length: number; width: number; /** An airfield: boards along the edges, a second hut. */ field?: boolean }

/** What a bush strip gets from whoever uses it: drums at its corners, a wind sock, fuel and crates at the side; the first one a hut. All on the flatter, drier side. */
export function furnish(g: Game, strips: readonly Ground[], root: Object3D): void {
  const colours = [0x5e2417, 0x23405e, 0x3b402a], drums: Matrix4[][] = colours.map(() => []), crates: Matrix4[] = [], boards: Matrix4[] = [], q = new Quaternion(), up = new Vector3(0, 1, 0), one = new Vector3(1, 1, 1);
  strips.forEach((s, n) => {
    const r = g.rng.fork(`strip ${n}`), w = s.width / 2, home = n === 0, off = (e: number) => { const d = s.length * (home ? 0.24 : 0.5), p = s.at(d, e * (w + 26)).point; return g.world.ground(p.x, p.z).surface === 'water' ? 99 : Math.abs(p.y - s.at(d, 0).point.y); }, side = off(1) <= off(-1) ? 1 : -1, base = s.at(s.length * (home ? 0.24 : 0.5), side * (w + 13)), a = (base.heading * Math.PI) / 180, colour = r.int(0, 2);
    const put = (list: Matrix4[], p: Vector3, lying = false) => { const e = new Quaternion().setFromAxisAngle(up, r.range(0, 6.28)); if (lying) e.multiply(q.setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)); list.push(new Matrix4().compose(lying ? p.clone().setY(p.y + 0.28) : p, e, one)); }, by = (x: number, z: number) => { const X = base.point.x + Math.cos(a) * x * side + Math.sin(a) * z, Z = base.point.z + Math.sin(a) * x * side - Math.cos(a) * z; return new Vector3(X, g.world.ground(X, Z).y, Z); };
    for (const d of [4, s.length - 4]) for (const e of [-1, 1]) put(drums[colour], s.at(d, e * (w + 1.5)).point);
    windSock(g, s.at(s.length * 0.18, side * (w + 9)).point);
    for (let i = 0; i < (home ? 9 : 4); i++) put(drums[r.chance(0.6) ? colour : r.int(0, 2)], by((i % 3) * 0.66 + r.range(-0.05, 0.05), Math.floor(i / 3) * 0.68), i === 3);
    for (let i = 0; i < (home ? 4 : 2); i++) put(crates, by(0.3 + i * 0.95, -1.6 - r.range(0, 0.4)));
    if (home || s.field) hut(g, by(12, 9), base.heading + (side > 0 ? -90 : 90)); if (s.field) { hut(g, by(13, 24), base.heading + (side > 0 ? -90 : 90)); for (let d = 0; d <= s.length + 1; d += s.length / 10) for (const e of [-1, 1]) { const p = s.at(d, e * (w + 0.8)); boards.push(new Matrix4().compose(p.point, new Quaternion().setFromAxisAngle(up, (-p.heading * Math.PI) / 180), one)); } }
  });
  const many = (geo: BufferGeometry, at: Matrix4[], m: MeshStandardMaterial, name: string, surface: 'metal' | 'wood') => { if (!at.length) return; const im = new InstancedMesh(geo, m, at.length); at.forEach((x, i) => im.setMatrixAt(i, x)); im.name = name; im.computeBoundingSphere(); root.add(im); g.world.add(im, { surface }); };
  colours.forEach((c, i) => many(drum(), drums[i], new MeshStandardMaterial({ color: c, roughness: 0.62, metalness: 0.25 }), 'drums', 'metal'));
  many(new BoxGeometry(0.32, 0.36, 1.5).translate(0, 0.14, 0), boards, new MeshStandardMaterial({ color: 0xc9c4b4, roughness: 0.8 }), 'edge boards', 'wood');
  many(crate(), crates, new MeshStandardMaterial({ color: 0x7d6440, roughness: 0.9 }), 'crates', 'wood');
}
/** A board hut with a tin roof, a door, a window and a stove pipe. */
function hut(g: Game, at: Vector3, heading: number): void {
  const o = new Group(), W = 4.4, D = 5.6, H = 2.3, R = 1.25, mat = (color: number, roughness = 0.9, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness }), add = (list: BufferGeometry[], m: MeshStandardMaterial) => o.add(new Mesh(joined(list), m)), slope = Math.atan2(R, W / 2), half = Math.hypot(W / 2, R) + 0.35;
  const boards: BufferGeometry[] = [new BoxGeometry(W - 0.06, H, D - 0.06).translate(0, H / 2, 0)];
  for (let i = 0; i < 12; i++) { const y = 0.1 + i * 0.19; boards.push(new BoxGeometry(W, 0.165, D).rotateX((i % 2 ? 1 : -1) * 0.003).translate((i % 3) * 0.004, y, 0)); }
  for (let i = 0; i < 7; i++) { const w = W * (1 - (i + 0.5) / 7); boards.push(new BoxGeometry(w, R / 7 - 0.015, D - 0.02).translate(0, H + ((i + 0.5) * R) / 7, 0)); }
  add([new BoxGeometry(W + 0.1, 1.6, D + 0.1).translate(0, -0.78, 0)], mat(0x55524c)); // footing: the ground may slope
  add(boards, mat(0x4d4032)); add([-1, 1].map((e) => new BoxGeometry(half, 0.05, D + 0.7).rotateZ(-e * slope).translate((e * W) / 4 * 1.08, H + R / 2 + 0.06, 0)), mat(0x7b6d5f, 0.55, 0.6));
  add([new BoxGeometry(0.86, 1.95, 0.08).translate(-0.7, 0.98, D / 2 + 0.02)], mat(0x2d3a34, 0.8)); add([new BoxGeometry(0.9, 0.7, 0.06).translate(0.95, 1.45, D / 2 + 0.02)], mat(0x0c0e10, 0.08)); add([new BoxGeometry(1.0, 0.08, 0.1).translate(0.95, 1.06, D / 2 + 0.04), new BoxGeometry(1.0, 0.08, 0.1).translate(0.95, 1.84, D / 2 + 0.04), new BoxGeometry(0.08, 0.8, 0.1).translate(0.45, 1.45, D / 2 + 0.04), new BoxGeometry(0.08, 0.8, 0.1).translate(1.45, 1.45, D / 2 + 0.04), new BoxGeometry(1.7, 0.18, 0.7).translate(-0.7, 0.09, D / 2 + 0.4)], mat(0x8d8574));
  add([new CylinderGeometry(0.08, 0.08, 1.5, 10).translate(1.1, H + R + 0.15, -1.2)], mat(0x2a2624, 0.6, 0.5));
  g.world.add(o, { at: [at.x, at.y - 0.05, at.z], facing: heading, surface: 'wood' });
}

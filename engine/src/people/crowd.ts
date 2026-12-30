import { BufferAttribute, Color, DataTexture, FloatType, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, MeshStandardNodeMaterial, NearestFilter, Object3D, Quaternion, RGBAFormat, Sphere, Vector3, type Vector4 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Area, Game } from '../contract.ts';
import { presentOf, sightsOf } from '../core/seats.ts';
import type { Random } from '../core/random.ts';
import type { World } from '../world/index.ts';
import { inArea } from '../props/index.ts';
import type { Clip } from './clips.ts';
import { elbowRoom } from './elbows.ts';
import { onThing, vehicleAt } from './footing.ts';
import type { Prototype } from './load.ts';
import { eyesOf, FACE, matrices, secret, skinned } from './load.ts';
import { ALL, inOnePiece, LATE, TIP } from './blobs.ts';
import { Blobs } from '../render/blobs.ts';
import { blobLooks, dress, type Dye, forRays, grain } from './look.ts';
import { J, JOINTS, N, PARENT, Skeleton80 } from './rig.ts';
import { geometryOf, type Shape } from './shape.ts';
import { carrier } from './small.ts';

const { attribute, cos, dot, Fn, float, fract, floor, If, instanceIndex, int, ivec2, materialReference, max, mix, mod, normalLocal, positionGeometry, normalGeometry, positionPrevious, sin, step: edge, texture, varying, vec3, vec4 } = TSL as any;

/** The joints a distant body needs; fingers go with the hand, the face with the head. */
const MAIN = JOINTS.map((_, i) => i).filter((i) => !/Thumb|Index|Middle|Ring|Little|Eye|jaw/.test(JOINTS[i]) && i < J.lipBottom), MAIN_OF = JOINTS.map((_, i) => { let k = i; while (!MAIN.includes(k)) k = PARENT[k]; return MAIN.indexOf(k); }), WIDE = MAIN.length * 3;
/** Texels per member: place now, motion now, place before, motion before, three dyes, the motion being left, now and before, and how much of him is drawn here (the rest is made of blobs). */
const PER = 10;
/**
 * So many members at once, of all crowds together, are drawn as well as anybody else, if their kind is made of blobs; those larger than so many pixels per metre. A picture has room for 64
 * people made of blobs (render/blobs.ts), and whoever finds none there is drawn by nobody: so people with a name come first, and a few places stay free for whoever is on his way out.
 */
const NEAR = 24, LARGE = 42, PLACES = 52;
/** So many heads are named to each lens. Its recorder has places for 128, the nearest (camera/faces.ts); some more are named, because a few of them are only just beside the picture. And the cosine of the angle at which somebody looks past a lens so far that it has nothing to hide, a little beyond the recorder's own. */
const HEADS = 160, TURNED = -0.55;
/** How high they sit in the recordings, metres. */
const SEAT = 0.455;
interface Motion { base: number; rows: number; seconds: number; length: number }
export type CrowdDoing = 'walk' | 'stand' | 'cheer' | 'sit' | 'dance' | 'mosh';
interface Member { /** What he does where he stands when nobody tells him anything; told to do something there he does not walk off; and whether he shoves those next to him. */ calm: Motion; held: boolean; shoves: boolean; x: number; y: number; z: number; h: number; size: number; motion: Motion; phase: number; speed: number; want: number; /** Blobs that stand in for him right now, and whether they did in the last picture. */ soft: Blobs | null; share: number; /** How far he is from the nearest lens, as a part of the way at which he is too small to be made of blobs; 9 out of all pictures. And whether he was in one the last time. */ far: number; seen: boolean; /** Carries his head for recorders, while he is so near that his face could be told from others. */ known: Object3D | null; dye: Dye; was: Motion; wasPhase: number; fade: number; goalX: number; goalZ: number; wait: number; look: number; kind: Kind; slot: number; rest: Motion; walk: Motion; run: Motion; ground: number; flee: number; /** How fast he goes compared with others. */ pace: number; /** Whom he is out with, how far to that one's side he keeps, where he goes just now (1 there, 2 on the other side, 3 behind, 0: there is no way to any of them), and whether something stands before him. */ lead: Member | null; side: number; beside: number; stopped: boolean; /** Where he was when he was last looked after. */ hereX: number; hereZ: number; /** The seat he belongs to, whether he is to stand before it, and how far he has got up, 0..1; and what he has been told to do in so many seconds. */ seat: { x: number; z: number } | null; up: boolean; rise: number; told: { to: Motion; up: boolean; in: number; shoves?: boolean; /** Where he runs to for it. */ at?: readonly [x: number, z: number] } | null; /** Where he was in the beginning. */ home: { x: number; z: number } }
interface Kind { proto: Prototype; members: Member[]; data: Float32Array; tex: DataTexture; shadow: InstancedMesh; table: Table; near: Blobs[]; /** Where the eyes are in the head, and how large it is, for recorders. */ face: { eyes: Vector3; size: number } }
interface Table { tex: DataTexture; motions: Map<string, Motion> }

const rowsOf = (c: Clip, gait: boolean): number => (gait ? 28 : Math.min(96, Math.max(10, Math.round(c.seconds * 8))));
/** All poses of some clips for one skeleton, one per row, 3 x 4 numbers per joint. */
function table(proto: Prototype, clips: Clip[]): Table {
  const motions = new Map<string, Motion>(); let rows = 0; for (const c of clips) { const n = rowsOf(c, !!c.strikes); motions.set(c.name, { base: rows, rows: n, seconds: c.seconds, length: c.strikes ? ((c.speed * proto.hip) / c.hip) * c.seconds : 0 }); rows += n; }
  const d = new Float32Array(rows * WIDE * 4), sk = new Skeleton80(proto.rest);
  for (const c of clips) { const m = motions.get(c.name)!; for (let r = 0; r < m.rows; r++) {
    const t = (r / m.rows) * c.seconds; sk.q.fill(0); sk.hips.fill(0); c.sample(t, 1, sk.q); c.hips(t, 1, proto.hip, sk.hips); for (let i = 0; i < N; i++) { const o = i * 4, l = Math.hypot(sk.q[o], sk.q[o + 1], sk.q[o + 2], sk.q[o + 3]) || 1; for (let k = 0; k < 4; k++) sk.q[o + k] /= l; } sk.solve(); if (proto.blobs) elbowRoom(sk, proto.blobs);
    const M = matrices(sk, proto.inverse); MAIN.forEach((j, k) => { for (let a = 0; a < 3; a++) for (let b = 0; b < 4; b++) d[((m.base + r) * WIDE + k * 3 + a) * 4 + b] = M[j * 16 + b * 4 + a]; }); } }
  return { tex: floats(d, WIDE, rows), motions };
}
function floats(d: Float32Array, w: number, h: number): DataTexture { const t = new DataTexture(d as any, w, h, RGBAFormat, FloatType); t.minFilter = t.magFilter = NearestFilter; t.needsUpdate = true; return t; }

/** Skinning by looking poses up in a table; every member has its own movement, phase, place and clothes. */
function material(kind: { tex: DataTexture; table: Table; near?: Blobs[] }, map: any, orm: any, dyed: boolean, cut: boolean, soft = false): MeshStandardNodeMaterial {
  const inst = texture(kind.tex), poses = texture(kind.table.tex), at = (k: number) => inst.load(ivec2(k, int(instanceIndex))), idx = attribute('skinIndex', 'uvec4'), wgt = attribute('skinWeight', 'vec4');
  const x = new MeshStandardNodeMaterial({ map, roughness: 0.85, metalness: 0, ...(orm ? { roughnessMap: orm } : {}), side: cut ? 2 : 0 } as any);
  const bend = (motion: any, p: any, direction: boolean) => { // motion: first row, rows, phase 0..1, size
    const f = fract(motion.z).mul(motion.y), r0 = int(motion.x.add(floor(f))), r1 = int(motion.x.add(mod(floor(f).add(1), motion.y))), t = fract(f); let out = vec3(0);
    for (const c of ['x', 'y', 'z', 'w']) { const j = int(idx[c]).mul(3), row = (a: number) => mix(poses.load(ivec2(j.add(a), r0)), poses.load(ivec2(j.add(a), r1)), t), q = vec4(p, direction ? 0 : 1); out = out.add(vec3(dot(row(0), q), dot(row(1), q), dot(row(2), q)).mul(wgt[c])); }
    return out; };
  const turn = (p: any, h: any) => vec3(p.x.mul(cos(h)).add(p.z.mul(sin(h))), p.y, p.z.mul(cos(h)).sub(p.x.mul(sin(h))));
  x.positionNode = Fn(() => {
    const a = at(0), m = at(1), b = at(2), n = at(3), u = at(7), v = at(8);
    const now = bend(m, positionGeometry, false).toVar(), before = bend(n, positionGeometry, false).toVar(), nrm = bend(m, normalGeometry, true).toVar();
    If(max(u.w, v.w).greaterThan(0.001), () => { now.assign(mix(now, bend(u, positionGeometry, false), u.w)); before.assign(mix(before, bend(v, positionGeometry, false), v.w)); nrm.assign(mix(nrm, bend(u, normalGeometry, true), u.w)); });
    normalLocal.assign(turn(nrm, a.w));
    positionPrevious.assign(turn(before.mul(n.w), b.w).add(b.xyz));
    return turn(now.mul(m.w), a.w).add(a.xyz);
  })();
  const c = materialReference('map', 'texture'), shade = attribute('color', 'vec4').rgb;
  if (dyed) {
    const d = [4, 5, 6].map((k) => varying(at(k))), code = materialReference('roughnessMap', 'texture').r.mul(3), is = (k: number) => edge(k - 0.5, code).mul(edge(code, k + 0.5)), dye = vec4(1, 1, 1, 1).mul(edge(code, 0.5)).add(d[0].mul(is(1))).add(d[1].mul(is(2))).add(d[2].mul(edge(2.5, code)));
    x.colorNode = vec4(mix(vec3(dot(c.rgb, vec3(0.2126, 0.7152, 0.0722))), c.rgb, dye.a).mul(dye.rgb).mul(shade), 1); x.userData.surface = { sheen: 0.4 };
  } else x.colorNode = vec4(c.rgb.mul(shade), cut ? c.a : float(1));
  if (cut) x.alphaTest = 0.42;
  if (soft) { x.alphaTest = 0.5; x.colorNode = vec4((x.colorNode as any).rgb, edge(varying(at(9)).x, grain)); x.userData.cover = 1; } // whoever is near is made of blobs: they have their pixels, this has the others
  x.userData.soft = true; // rays start a little off the skin: the figure they meet stands still while this one moves
  return x;
}
const CLIPS: Record<CrowdDoing, { m: string[]; f: string[] }> = {
  walk: { m: ['m_idle_neutral_01', 'm_idle_look_around_01', 'm_gestic_talk_neutral_02', 'm_gestic_listen_neutral_01'], f: ['f_idle_neutral_01', 'f_idle_look_around_01', 'f_gestic_talk_neutral_01', 'f_gestic_listen_neutral_01'] },
  stand: { m: ['m_idle_neutral_01', 'm_idle_waiting_01', 'm_gestic_talk_neutral_02', 'm_gestic_listen_neutral_01', 'm_gestic_talk_relaxed_01', 'idle_hands_in_pockets', 'm_idle_look_around_02'], f: ['f_idle_neutral_01', 'f_idle_waiting_01', 'f_gestic_talk_neutral_01', 'f_gestic_listen_neutral_01', 'f_idle_look_around_01'] },
  cheer: { m: ['m_cheer_01', 'm_cheer_02', 'm_cheer_04', 'm_claphands_01', 'm_idle_waiting_01'], f: ['f_cheer_01', 'f_cheer_03', 'f_claphands_01', 'f_idle_waiting_01'] },
  sit: { m: ['m_sit_chair_idle_neutral_01', 'm_sit_chair_idle_nervous_01', 'own_seat_m2'], f: ['f_sit_chair_idle_neutral_01', 'own_seat_f2'] },
  // most people step from side to side; one can really dance, and one cannot
  dance: { m: ['dance_step', 'dance_two_step', 'dance_easy', 'dance_step_hands', 'dance_bounce', 'dance_stiff', 'dance_groove', 'm_dancing_neutral'], f: ['dance_step', 'dance_disco', 'dance_step_hands', 'dance_easy', 'dance_shy', 'dance_reach', 'dance_groove', 'f_dancing_neutral'] },
  mosh: { m: ['dance_jump', 'dance_bounce', 'dance_power', 'dance_lunge', 'm_cheer_02'], f: ['dance_jump', 'dance_bounce', 'dance_power', 'f_cheer_01'] },
};

/** What a crowd can be told to do from now on (`tell`). Whoever sits has all of it in his table: a stand full of people jumps up, claps, and sits down again. */
export type Told = 'sit' | 'stand' | 'cheer' | 'clap' | 'dance' | 'mosh';
const SEATED: readonly Told[] = ['sit', 'stand', 'cheer', 'clap'], TOLD: Record<Told, { m: string[]; f: string[] }> = { dance: CLIPS.dance, mosh: CLIPS.mosh, sit: CLIPS.sit, stand: { m: ['m_idle_waiting_01', 'm_idle_neutral_01'], f: ['f_idle_waiting_01', 'f_idle_neutral_01'] }, cheer: { m: ['m_cheer_01', 'm_cheer_02', 'm_cheer_04'], f: ['f_cheer_01', 'f_cheer_03'] }, clap: { m: ['m_claphands_01'], f: ['f_claphands_01'] } };
/** So far before his seat somebody stands who was sitting on it, metres. */
const RISEN = 0.36;

/** Many people for little: one draw per piece of clothing kind, no skeletons on the processor. */
export class Crowd {
  readonly object = new Group();
  readonly members: Member[] = [];
  private kinds: Kind[] = [];
  private g: Game; private area: Area; private r: Random; private doing: CrowdDoing; private turn = 0; private panic = 0; private from = new Vector3();
  constructor(g: Game, protos: Prototype[], clips: ReadonlyMap<string, Clip>, o: { area: Area; count: number; doing: CrowdDoing; look?: Vector3 | null; seats?: readonly Vector3[] | null; knows?: readonly Told[] | null }, r: Random) {
    this.g = g; this.area = o.area; this.r = r; this.doing = o.doing; this.object.name = 'crowd'; this.object.userData.crowd = true; this.object.userData.solid = false; this.object.userData.tell = this.tell.bind(this);
    const tables = new Map<string, Table>(), get = (n: string) => clips.get(n)!;
    const spots = o.seats ? r.shuffle([...o.seats]).slice(0, o.count).map((q) => ({ x: q.x, y: q.y - SEAT, z: q.z, h: 0, role: 'alone' })) : this.spread(o.count, o.doing), per = protos.map(() => [] as number[]); spots.forEach((_, i) => per[i % protos.length].push(i));
    protos.forEach((proto, k) => {
      const list = per[k]; if (!list.length) return; if (proto.blobs && (g as any).spec?.clothes === 'notSkin') inOnePiece(proto.blobs.cloud); const f = proto.sex === 'f', names = CLIPS[o.doing][f ? 'f' : 'm'].filter((n) => clips.has(n)), gaits = f ? ['f_walk_neutral', 'f_run_neutral', 'f_walk_slow_01'] : ['m_walk_neutral', 'm_run_neutral', 'm_walk_stroll_01'], key = proto.blobs ? proto.id : proto.sex + proto.hip.toFixed(3);
      let tb = tables.get(key); if (!tb) tables.set(key, (tb = table(proto, [...new Set([...gaits, ...names, ...[...(o.doing === 'sit' ? SEATED : []), ...(o.knows ?? [])].flatMap((q) => TOLD[q][f ? 'f' : 'm'])])].filter((n) => clips.has(n)).map(get))));
      const data = new Float32Array(list.length * PER * 4), kind: Kind = { proto, members: [], data, tex: floats(data, PER, list.length), table: tb, shadow: null as any, near: [], face: eyesOf(proto) };
      list.forEach((s, slot) => {
        const p = spots[s], calm = names.filter((n) => !/talk|listen/.test(n)), group = names.filter((n) => /talk/.test(n)), hears = names.filter((n) => /listen/.test(n)), rest = tb.motions.get(p.role === 'talk' && group.length ? r.pick(group) : p.role === 'hear' && hears.length ? r.pick(hears) : r.pick(calm))!;
        const m: Member = { calm: rest, held: false, shoves: false, x: p.x, y: p.y, z: p.z, h: p.h, size: r.range(0.94, 1.05), motion: rest, rest, walk: tb.motions.get(r.chance(0.7) ? gaits[0] : gaits[2])!, run: tb.motions.get(gaits[1])!, phase: r.next(), speed: 0, want: 0, was: rest, wasPhase: 0, fade: 0, goalX: p.x, goalZ: p.z, wait: o.doing === 'walk' ? r.range(0, 3) : 1e9, look: p.h, kind, slot, ground: p.y, flee: 0, pace: r.range(0.86, 1.14) * (r.chance(0.16) ? 1.28 : r.chance(0.24) || proto.age > 62 ? 0.76 : 1), lead: null, side: 0, beside: 1, stopped: false, hereX: NaN, hereZ: 0, seat: o.doing === 'sit' ? { x: p.x, z: p.z } : null, up: false, rise: 0, told: null, home: { x: p.x, z: p.z }, soft: null, share: 0, far: 9, seen: false, known: null, dye: null as any };
        kind.members.push(m); this.members.push(m);
        const d = (m.dye = dress(proto.wear, proto.dye, r, slot === 0, (g as any).spec?.clothes === 'notSkin')); d.forEach((v, i) => v.toArray(data, (slot * PER + 4 + i) * 4));
      });
      this.build(kind); this.kinds.push(kind);
      if (o.look) for (const m of kind.members) m.h = m.look = Math.atan2(o.look.x - m.x, o.look.z - m.z) + r.bell(0.12);
    });
    if (o.doing === 'walk') this.company(r.fork('company')); if (o.doing === 'walk' || o.doing === 'stand') this.pack(r.fork('bags'));
    this.frame(0, 0); this.frame(0, 0);
  }
  /** Half of those who are out are not out alone: they go side by side, wait for each other, and talk where they stop. */
  private company(r: Random): void {
    const free = r.shuffle([...this.members]), w = this.g.world; while (free.length > 1) { const L = free.pop()!; if (!r.chance(0.36)) continue; const n = r.chance(0.2) ? 2 : 1, say = (m: Member, what: RegExp) => { const l = [...m.kind.table.motions].filter(([k]) => what.test(k)); if (l.length) { if (m.motion === m.rest) m.motion = m.was = l[0][1]; m.rest = l[0][1]; } };
      for (let i = 0; i < n && free.length; i++) { const m = free.pop()!, side = (i ? -1 : 1) * r.range(0.56, 0.74), x = L.x + Math.cos(L.h) * side, z = L.z - Math.sin(L.h) * side, g = w.ground(x, z, L.y + 0.8); if (Math.abs(g.y - L.y) > 0.4 || !w.sees(a.set(L.x, L.y + 0.9, L.z), b.set(x, L.y + 0.9, z))) continue; Object.assign(m, { lead: L, side, x, y: g.y, z, ground: g.y, h: L.h, wait: 1e9 }); say(m, /listen/); say(L, /talk/); L.pace = Math.min(L.pace, 1); } }
  }
  /** Where place number `k` is, from whom he is out with. */
  private besides(m: Member, L: Member, k: number): readonly [number, number] { const s = Math.sin(L.h), c = Math.cos(L.h), q = k === 2 ? -m.side : k === 3 ? m.side * 0.35 : m.side, back = k === 3 ? (m.side < 0 ? 1.5 : 0.95) : 0; return [c * q - s * back, -s * q - c * back]; }
  /** The first of them that both of them see: between two walls one goes behind the other. */
  private place(m: Member, L: Member): number {
    const w = this.g.world; for (let k = 1; k < 4; k++) { const [x, z] = this.besides(m, L, k); b.set(L.x + x, L.y + 0.6, L.z + z); if (w.sees(a.set(L.x, L.y + 0.6, L.z), b) && w.sees(a.set(m.x, m.y + 0.6, m.z), b)) return k; } return 0;
  }
  /** Bags that hang from their hands: of the shops, of leather, of cloth. */
  private bags: { mesh: InstancedMesh; who: Member[]; hand: number; at: Vector3[] } | null = null;
  private pack(r: Random): void {
    const who = this.members.filter(() => r.chance(0.34)); if (!who.length) return; const mesh = new InstancedMesh(carrier(), new MeshStandardMaterial({ roughness: 0.55, side: 2 }), who.length), c = new Color(), COLOURS = ['#a59c88', '#b8b4a8', '#7a2f28', '#2b3a4a', '#4a3524', '#1d1b1a', '#8a6a3c', '#5c6b4a']; mesh.name = 'crowd bags'; mesh.frustumCulled = false; mesh.userData.rays = false; mesh.userData.solid = false;
    const hand = MAIN.indexOf(J.rightHand); who.forEach((m, i) => mesh.setColorAt(i, c.set(r.pick(COLOURS)).multiplyScalar(r.range(0.7, 1.05)))); this.object.add(mesh);
    this.bags = { mesh, who, hand, at: who.map((m) => { const I = m.kind.proto.inverse, o = J.rightHand * 16; return new Vector3(-I[o + 12] - 0.075, -I[o + 13] - 0.03, -I[o + 14]); }) };
  }
  private carry(): void {
    const q = this.bags; if (!q) return; q.who.forEach((m, i) => { // where the hand is in this picture, from the same table as on the card
      const t = m.kind.table.tex.image.data as unknown as Float32Array, f = (m.phase - Math.floor(m.phase)) * m.motion.rows, r0 = Math.floor(f), k = f - r0, p = q.at[i], P = [0, 0, 0]; for (const [row, w] of [[m.motion.base + r0, 1 - k], [m.motion.base + ((r0 + 1) % m.motion.rows), k]]) for (let a = 0; a < 3; a++) { const o = (row * WIDE + q.hand * 3 + a) * 4; P[a] += (t[o] * p.x + t[o + 1] * p.y + t[o + 2] * p.z + t[o + 3]) * w; }
      const c = Math.cos(m.h), s = Math.sin(m.h); X.compose(a.set(m.x + (P[0] * c + P[2] * s) * m.size, m.y + P[1] * m.size, m.z + (P[2] * c - P[0] * s) * m.size), Q.setFromAxisAngle(UP, m.h), b.setScalar(m.kind.proto.child ? 0.7 : 1)); q.mesh.setMatrixAt(i, X); }); q.mesh.instanceMatrix.needsUpdate = true;
  }
  /** Where they stand: groups that talk, rows that watch, or anybody anywhere. */
  private spread(count: number, doing: CrowdDoing): { x: number; y: number; z: number; h: number; role: string }[] {
    const out: { x: number; y: number; z: number; h: number; role: string }[] = [], r = this.r, w = this.g.world, apart = doing === 'mosh' ? 0.46 : doing === 'dance' ? 0.75 : 0.6, free = (x: number, z: number) => out.every((q) => Math.hypot(q.x - x, q.z - z) > apart);
    const put = (x: number, z: number, h: number, role: string): boolean => { const g = w.ground(x, z); if (g.normal.y < 0.8 || !free(x, z)) return false; const c = new Vector3(x, g.y, z); if (doing !== 'sit' && (vehicleAt(this.g, x, g.y, z, 0.3) || onThing(w as World, c) !== null)) return false; /* not on a car's roof, nor in it */ c.y += 1; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (w.ray(c, new Vector3(dx, 0, dz), 0.35, { people: false })) return false; out.push({ x, y: g.y, z, h, role }); return true; };
    for (let tries = 0; out.length < count && tries < count * 14; tries++) {
      const [x, z] = inArea(this.area, r), h = r.range(0, 6.283);
      if (doing === 'stand' && r.chance(0.55) && count - out.length > 1) { const n = Math.min(count - out.length, r.int(2, 4)), rad = 0.5 + n * 0.09; let speaks = r.int(0, n - 1); for (let i = 0; i < n; i++) { const a = h + (i / n) * 6.283 + r.range(-0.2, 0.2); if (!put(x + Math.sin(a) * rad, z + Math.cos(a) * rad, a + Math.PI, i === speaks ? 'talk' : 'hear') && i === speaks) speaks++; } } else put(x, z, h, 'alone');
    }
    return out;
  }
  private build(k: Kind): void {
    const { shape, ranges, names, maps, orm } = k.proto.far, s: Shape = { ...shape, J: shape.J.map((j) => MAIN_OF[j]) };
    names.forEach((name, i) => {
      const g = geometryOf(s), all = g.index!.array.slice(ranges[i][0], ranges[i][0] + ranges[i][1]); g.setIndex(new BufferAttribute(all as any, 1)); g.boundingSphere = new Sphere(new Vector3(), 1e6);
      const look = material(k, maps[i], name === 'body' ? orm[i] : null, name === 'body', name === 'hair', !!k.proto.blobs), m = new Mesh(g, look); if (FACE.test(name) && secret(k.proto)) look.userData.surface = { ...look.userData.surface, face: true }; (m as any).count = k.members.length; m.frustumCulled = false; m.userData.rays = false; m.userData.solid = false; m.name = `crowd ${name}`; this.object.add(m);
    });
    // For shadows and mirrors a stiff figure per member is enough.
    const sk = new Skeleton80(k.proto.rest), t = k.table.tex.image.data as unknown as Float32Array, row = k.members[0].rest.base, M = new Float32Array(N * 16); for (let j = 0; j < N; j++) for (let a = 0; a < 3; a++) for (let b = 0; b < 4; b++) M[j * 16 + b * 4 + a] = t[(row * WIDE + MAIN_OF[j] * 3 + a) * 4 + b]; void sk;
    const p = skinned(shape, M); for (let i = 0; i < p.P.length; i++) p.P[i] -= p.N[i] * 0.032; const im = new InstancedMesh(geometryOf({ ...shape, P: p.P, N: p.N }, ranges), names.map((n, i) => { const m = forRays(maps[i], { skin: n === 'head', cut: n === 'hair' ? 0.75 : undefined }); m.userData.shy = true; return m; }) as any, k.members.length); /* it stands still while he moves: nothing of it may shade him from close by */ im.userData.solid = false; im.frustumCulled = false; im.name = 'crowd rays'; im.instanceColor = new InstancedBufferAttribute(new Float32Array(k.members.length * 3).fill(1), 3); k.shadow = im; this.object.add(im);
  }

  /** A shot, a crash: everybody runs from it, a moment later. Whoever was on his way somewhere stops, or he would go on towards it; but only the first one makes him stop and think: under a gun that goes on firing nobody would ever set off. */
  scare(at: Vector3, seconds = 9): void { this.panic = seconds; this.from.copy(at); for (const m of this.members) { const calm = m.flee <= 0; m.flee = seconds * this.r.range(0.7, 1.3); const wait = this.r.range(0.1, 0.7); if (calm) { m.want = 0; m.wait = wait; } } }

  /**
   * Tells them what to do from now on, all of them or those for whom `who` says yes, each a moment after the other (`late` seconds at most): the ones who sit or stand to cheer, clap, stand or sit; the ones who walk about to stop where they are and
   * to go on; everybody to go back to where he was in the beginning. What else it `knows` it does as well, wherever it is: 'dance', and 'mosh', for which they run together first. For games: `crowd.userData.tell('cheer', (at) => at.x > 3)`.
   */
  tell(what: Told | 'stop' | 'go' | 'back', who: ((at: Vector3, i: number) => boolean) | null = null, late = 0.35): void {
    const r = this.r, all = this.members.filter((m, i) => !who || who(b.set(m.x, m.y, m.z), i)); let mid = [0, 0]; if (what === 'mosh') { mid = [0, 1].map((k) => all.reduce((s, m) => s + (k ? m.z : m.x), 0) / Math.max(1, all.length)); all.sort((p, q) => Math.hypot(p.x - mid[0]!, p.z - mid[1]!) - Math.hypot(q.x - mid[0]!, q.z - mid[1]!)); } // whoever is in the middle stays in the middle
    all.forEach((m, k) => {
      const wait = r.range(0, late);
      if (what === 'stop' || what === 'go' || what === 'back') { m.flee = 0; m.told = null; m.shoves = false; if (m.held) m.rest = m.calm; else m.calm = m.rest; m.held = what === 'stop'; /* then nobody goes to stand beside his friend either */ if (what === 'back' && Math.hypot(m.home.x - m.x, m.home.z - m.z) > 0.5) { m.goalX = m.home.x; m.goalZ = m.home.z; m.want = 1.5 * m.pace; this.change(m, m.walk, r.next()); } else { m.want = 0; m.wait = what === 'go' ? wait : 1e9; } return; }
      const l = TOLD[what][m.kind.proto.sex === 'f' ? 'f' : 'm'].map((n) => m.kind.table.motions.get(n)).filter((q) => !!q); if (!l.length) return; if (!m.seat) { if (!m.held) m.calm = m.rest; m.held = true; if (m.told || m.want > 0) m.want = 0; m.wait = 1e9; }
      m.told = { to: r.pick(l), up: what !== 'sit', in: wait, shoves: what === 'mosh' }; if (what === 'mosh' && !m.seat) { const far = 0.45 * Math.sqrt(k + 0.5), turn = k * 2.4; m.told.at = [mid[0]! + Math.cos(turn) * far, mid[1]! + Math.sin(turn) * far]; } // shoulder to shoulder
    });
  }
  /** Changes what somebody does over a third of a second. */
  private change(m: Member, to: Motion, phase: number): void { if (m.motion === to) return; m.was = m.motion; m.wasPhase = m.phase; m.fade = 1; m.motion = to; m.phase = phase; }
  /** `film`: says who is between a lens and the face it films, or about to walk in there: they go round it, whoever stands there walks on a few steps. */
  step(dt: number, film: { before(x: number, y: number, z: number, wide: number): { dx: number; dz: number; fx: number; fz: number } | null } | null = null): void {
    const r = this.r, w = this.g.world, M = this.members, players = presentOf(this.g); this.turn++;
    if (this.panic > 0) this.panic -= dt;
    for (let i = 0; i < M.length; i++) {
      const m = M[i]; const s = film && m.flee <= 0 && this.doing !== 'sit' ? film.before(m.x, m.y, m.z, m.want === 0 ? 0.6 : 1.3) : null; if (s && m.want === 0) { const a = s.dz * s.fx - s.dx * s.fz, k = (a >= 0 ? 1 : -1) * 1.15 - a; m.goalX = m.x - s.fz * k; m.goalZ = m.z + s.fx * k; m.want = 0.9; this.change(m, m.walk, r.next()); }
      if (m.told && (m.told.in -= dt) <= 0) { const q = m.told; m.rest = q.to; m.up = q.up; m.shoves = !!q.shoves; m.told = null; if (q.at && Math.hypot(q.at[0] - m.x, q.at[1] - m.z) > 0.5) { m.goalX = q.at[0]; m.goalZ = q.at[1]; m.want = 2.6 * m.pace; this.change(m, m.run, r.next()); } } if (m.flee > 0) m.seat = null;
      if (m.seat && m.rise !== (m.up ? 1 : 0)) { m.rise = m.up ? Math.min(1, m.rise + dt * 2.4) : Math.max(0, m.rise - dt * 1.8); const k = m.rise * m.rise * (3 - 2 * m.rise) * RISEN; m.x = m.seat.x + Math.sin(m.h) * k; m.z = m.seat.z + Math.cos(m.h) * k; }
      if (m.flee > 0) m.flee -= dt; if (m.fade > 0) { m.fade = Math.max(0, m.fade - dt * 3); m.wasPhase += m.was.length ? (m.speed * dt) / (m.was.length * m.size) : dt / m.was.seconds; }
      const L = m.lead; if (L && (i + this.turn) % 12 === 0) { m.beside = this.place(m, L); if (!m.beside && m.wait > 1e8) m.wait = r.range(0.2, 0.8); a.set(m.x, m.y + 0.6, m.z); b.set(Math.sin(m.h), 0, Math.cos(m.h)); m.stopped = !!w.ray(a, b, 0.55, { people: false }); }
      if (L && m.beside && m.flee <= 0 && L.flee <= 0 && !m.held) { // beside whom he is out with, wherever that is
        const [sx, sz] = this.besides(m, L, m.beside), fx = Math.sin(L.h), fz = Math.cos(L.h), go = L.want > 0 && L.speed > 0.2, ox = L.x + sx - m.x, oz = L.z + sz - m.z, off = Math.hypot(ox, oz); m.goalX = L.x + sx + (go ? fx * 1.6 : 0); m.goalZ = L.z + sz + (go ? fz * 1.6 : 0);
        if (go || off > 0.6) { if (m.want === 0) this.change(m, m.walk, L.phase + 0.5); m.want = Math.min(2.4, Math.max(0.4, L.speed + (ox * fx + oz * fz) * 1.2)); if (m.stopped) { m.want = 0.01; m.speed = 0; } } else { m.want = 0; m.wait = 1e9; const to = Math.atan2(L.x - m.x, L.z - m.z), turn = to - m.h - Math.round((to - m.h) / 6.283185) * 6.283185; m.h += turn * Math.min(1, dt * 1.6); if (L.want === 0) { const back = to + Math.PI, t2 = back - L.h - Math.round((back - L.h) / 6.283185) * 6.283185; if (Math.abs(t2) > 0.5) L.h += t2 * Math.min(1, dt * 0.8) * 0.5; } }
      }
      if (m.want === 0) { // standing: until it is time to go somewhere
        if (this.doing !== 'walk' && !L && m.flee <= 0 && m.h !== m.look) { const turn = m.look - m.h - Math.round((m.look - m.h) / 6.283185) * 6.283185; m.h = Math.abs(turn) < 0.01 ? m.look : m.h + turn * Math.min(1, dt * 3); } /* back from where a shot has driven him: to whom he talked with, to what he was watching */
        m.speed = Math.max(0, m.speed - dt * 3); if (m.speed < 0.3 && m.motion !== m.rest) this.change(m, m.rest, r.next());
        if (m.motion === m.rest) m.phase += dt / m.rest.seconds; else m.phase += (m.speed * dt) / (m.motion.length * m.size);
        if ((this.doing === 'mosh' || m.shoves) && m.flee <= 0) { const t = this.turn / 60; m.x += (0.42 * Math.cos(t * 3.1 + i * 2.4) + 0.24 * Math.cos(t * 0.9 + m.z * 0.8)) * dt; m.z += (0.42 * Math.cos(t * 2.7 + i * 1.7) + 0.24 * Math.cos(t * 0.7 + m.x * 0.8)) * dt; } // they shove each other, and all of it surges to and fro
        if ((m.wait -= dt) > 0) { if (m.motion !== m.rest) { m.x += Math.sin(m.h) * m.speed * dt; m.z += Math.cos(m.h) * m.speed * dt; } continue; }
        m.wait = r.range(0.3, 1.2);
        const scared = m.flee > 0; if (this.doing !== 'walk' && !scared) { m.wait = 1e9; continue; }
        let x: number, z: number; if (scared) { const a = Math.atan2(m.x - this.from.x, m.z - this.from.z) + r.range(-0.7, 0.7), d = r.range(8, 16); x = m.x + Math.sin(a) * d; z = m.z + Math.cos(a) * d; } else [x, z] = inArea(this.area, r);
        const d = Math.hypot(x - m.x, z - m.z); if (d < 2) continue; const g = w.ground(x, z, m.y + 2); if (Math.abs(g.y - m.y) > 1.5) continue;
        a.set(m.x, m.y + 0.55, m.z); b.set(x, g.y + 0.55, z); if (!w.sees(a, b)) continue;
        m.goalX = x; m.goalZ = z; m.want = scared ? r.range(2.8, 3.8) : (m.walk.length / m.walk.seconds) * m.pace * r.range(0.95, 1.05); this.change(m, scared ? m.run : m.walk, r.next());
      }
      let dx = m.goalX - m.x, dz = m.goalZ - m.z; const d = Math.hypot(dx, dz); if (d < 0.4) { m.want = 0; m.wait = m.held ? 1e9 : m.flee > 0 ? 0.05 : r.chance(0.5) ? r.range(0.2, 1) : r.range(3, 14); continue; }
      dx /= d; dz /= d;
      // Neighbours: a few looked at per step is enough to flow round each other.
      for (let k = 1; k <= 6; k++) { const o = M[(i + k * 7 + this.turn) % M.length]; if (o === m || o === L || o.lead === m || (L && o.lead === L)) continue; const ex = m.x - o.x, ez = m.z - o.z, e = Math.hypot(ex, ez); if (e < 1.1 && e > 0.01) { dx += (ex / e) * (1.1 - e) * 2.4; dz += (ez / e) * (1.1 - e) * 2.4; } }
      if (s) { const a = (s.dz * s.fx - s.dx * s.fz >= 0 ? 1 : -1) * 1.6; dx -= s.fz * a; dz += s.fx * a; }
      for (const { position: player } of players) { const ex = m.x - player.x, ez = m.z - player.z, e = Math.hypot(ex, ez); if (e < 1.3 && e > 0.01) { dx += (ex / e) * (1.3 - e) * 3; dz += (ez / e) * (1.3 - e) * 3; } }
      const want = Math.atan2(dx, dz), turn = want - m.h - Math.round((want - m.h) / 6.283185) * 6.283185; m.h += Math.max(-3.4 * dt, Math.min(3.4 * dt, turn * 6 * dt)); m.speed += Math.max(-3 * dt, Math.min(2.5 * dt, m.want * (Math.abs(turn) > 1.2 ? 0.3 : 1) - m.speed));
      m.x += Math.sin(m.h) * m.speed * dt; m.z += Math.cos(m.h) * m.speed * dt; m.phase += (m.speed * dt) / (m.motion.length * m.size);
      if ((i + this.turn) % 12 === 0) {
        // Whoever goes along a wall may be pushed into it, and never finds out again: with something between here and where he was a moment ago he is back there.
        a.set(m.hereX, m.y + 0.6, m.hereZ); if (m.hereX === m.hereX && !w.sees(a, b.set(m.x, m.y + 0.6, m.z))) { m.x = m.hereX; m.z = m.hereZ; m.speed = 0; if (!L) { m.want = 0; m.wait = r.range(0.1, 0.5); m.h += 1.6; } } else { m.hereX = m.x; m.hereZ = m.z; }
        const g = w.ground(m.x, m.z, m.y + 0.8); if (Math.abs(g.y - m.y) < 0.9) m.ground = g.y; else { m.want = 0; m.wait = 0.2; } a.set(m.x, m.y + 0.6, m.z); b.set(Math.sin(m.h), 0, Math.cos(m.h)); if (!(L && m.beside) && w.ray(a, b, 0.7, { people: false })) { m.want = 0; m.wait = r.range(0.1, 0.5); m.speed = 0; m.h += 1.6; } }
      m.y += (m.ground - m.y) * Math.min(1, dt * 8);
    }
  }
  /** How far everybody is who is near enough to a lens to be made of blobs, by `Member.far`: to any that is filming, for all of them draw the same people. */
  near(): number[] {
    const e = this.g.engine, out: number[] = []; if (!this.kinds.some((k) => k.proto.blobs)) return out;
    const lenses = sightsOf(this.g).map(({ view: v }) => { const P = v.camera.projectionMatrix.elements; return { c: v.camera.matrixWorld.elements, wide: P[0], reach: (P[5] * v.lighting.height) / 2 / (LARGE * (e.low ? 1.6 : 1)) }; });
    for (const m of this.members) {
      if (!m.kind.proto.blobs) continue; let r = 9; for (const { c, wide, reach } of lenses) { const x = m.x - c[12], y = m.y + 0.9 - c[13], z = m.z - c[14], d = -(c[8] * x + c[9] * y + c[10] * z), aside = Math.abs(c[0] * x + c[1] * y + c[2] * z); if (d > -1 && (aside - 1.2) * wide < Math.max(d, 0.5) * 1.1) r = Math.min(r, Math.max(0.3, d) / reach); }
      m.seen = m.far < 9; m.far = r; if (r < 1) out.push(r);
    } return out;
  }
  /**
   * Nobody changes at once: on his way in and out he is there on more and more pixels, by where he is between the first who finds no place, `end`, and four fifths of that. When somebody leaves the
   * picture or the lens turns, that end leaps, so nobody goes faster than all the way in a third of a second. Only whoever was not to be seen a moment ago is at once what he ought to be.
   */
  private approach(dt: number, end: number): void {
    for (const m of this.members) {
      if (!m.kind.proto.blobs) continue; const u = Math.min(1, Math.max(0, (end - m.far) / (end * 0.2 || 1))), want = u * u * (3 - 2 * u), most = m.seen && m.far < 9 ? dt * 3 : 1, share = m.share + Math.min(most, Math.max(-most, want - m.share));
      if (share < 1e-3) { if (m.soft) m.soft.visible = false; m.soft = null; m.share = 0; continue; }
      const k = m.kind; let b = m.soft; const known = !!b;
      if (!b) { b = k.near.find((q) => !q.visible) ?? null; if (!b) { b = new Blobs(k.proto.blobs!.cloud, blobLooks(true), new Float32Array(ALL * 16), new Float32Array(ALL * 16), new Float32Array(MAIN.length * 3)); b.userData.solid = false; k.near.push(b); this.object.add(b); } m.soft = b; b.visible = true; b.dye = m.dye; }
      m.share = b.share = share; b.position.set(m.x, m.y, m.z); b.rotation.set(0, m.h, 0); b.scale.setScalar(m.size); b.last.set(b.now); this.bend(m, b); if (!known) b.last.set(b.now);
    }
  }
  /** Joints of a member out of the table of poses, as the card reads it for the others. */
  private bend(m: Member, b: Blobs): void {
    const d = m.kind.table.tex.image.data as unknown as Float32Array, at = m.kind.proto.blobs!.at, row = (q: Motion, phase: number): [number, number, number] => { const f = (phase - Math.floor(phase)) * q.rows, i = Math.floor(f); return [(q.base + (i % q.rows)) * WIDE * 4, (q.base + ((i + 1) % q.rows)) * WIDE * 4, f - i]; }, [a0, a1, t] = row(m.motion, m.phase), w = m.fade * m.fade * (3 - 2 * m.fade), [b0, b1, bt] = w > 0.001 ? row(m.was, m.wasPhase) : [0, 0, 0];
    for (let j = 0; j < ALL; j++) { const k = MAIN_OF[j < N ? j : j === TIP ? J.head : LATE[j - TIP - 1]] * 12, o = j * 16; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) { const e = k + r * 4 + c; let v = d[a0 + e] * (1 - t) + d[a1 + e] * t; if (w > 0.001) v += (d[b0 + e] * (1 - bt) + d[b1 + e] * bt - v) * w; b.now[o + c * 4 + r] = v; } }
    MAIN.forEach((j, i) => { const o = j * 16, x = at[j * 3], y = at[j * 3 + 1], z = at[j * 3 + 2]; for (let r = 0; r < 3; r++) b.points[i * 3 + r] = b.now[o + r] * x + b.now[o + 4 + r] * y + b.now[o + 8 + r] * z + b.now[o + 12 + r]; });
  }
  /** Recorders hide the faces of whoever is near enough for it. Each has its own places: so for each lens the largest who are turned to it, asked as the recorder asks (camera/faces.ts). */
  private meet(): void {
    if (this.g.engine.faces === 'shown') return; const heads = new Map<Member, Matrix4>(), now = new Set<Member>();
    for (const { view: v } of sightsOf(this.g)) {
      const c = v.camera.matrixWorld.elements, P = v.camera.projectionMatrix.elements, tall = 0.1 * v.shape.lines * P[5], list: { m: Member; deep: number }[] = [];
      for (const m of this.members) {
        if (!secret(m.kind.proto)) continue; let x = m.x - c[12], y = m.y + 1.5 - c[13], z = m.z - c[14]; const away = -(c[8] * x + c[9] * y + c[10] * z); if (away < -1 || away > tall / 7 + 1 || Math.abs(c[0] * x + c[1] * y + c[2] * z) > (Math.max(0, away) * 1.1) / P[0] + 1.4) continue; // roughly, without his pose
        let h = heads.get(m); if (!h) heads.set(m, (h = this.head(m))); const E = h.elements, { eyes, size } = m.kind.face; a.copy(eyes).applyMatrix4(h); x = a.x - c[12]; y = a.y - c[13]; z = a.z - c[14];
        const deep = -(c[8] * x + c[9] * y + c[10] * z); if (deep < 0 || tall * size < 7 * deep || Math.abs(c[0] * x + c[1] * y + c[2] * z) > (deep * 1.1) / P[0] + 0.3 || Math.abs(c[4] * x + c[5] * y + c[6] * z) > (deep * 1.1) / P[5] + 0.3) continue; /* nobody below the picture either: from a height the nearest are, and would take the places of those in it */ if (-(E[8] * x + E[9] * y + E[10] * z) > TURNED * Math.hypot(x, y, z) * m.size) list.push({ m, deep });
      }
      if (list.length > HEADS) { list.sort((a, b) => a.deep - b.deep); list.length = HEADS; } for (const { m } of list) now.add(m);
    }
    for (const m of this.members) if (m.known) m.known.visible = now.has(m);
    for (const m of now) { if (!m.known) { m.known = new Object3D(); m.known.name = 'head'; m.known.userData = { solid: false, head: { joint: new Matrix4(), ...m.kind.face, hidden: true } }; this.object.add(m.known); } m.known.userData.head.joint.copy(heads.get(m)!); }
  }
  /** Where his head is in this picture: its joint, in the world. */
  private head(m: Member): Matrix4 {
    const M = this.poses(m, MAIN.indexOf(J.head)); X.compose(a.set(m.x, m.y, m.z), Q.setFromAxisAngle(UP, m.h), b.setScalar(m.size));
    return new Matrix4().set(M[0], M[1], M[2], M[3], M[4], M[5], M[6], M[7], M[8], M[9], M[10], M[11], 0, 0, 0, 1).premultiply(X).multiply(X.copy(m.kind.proto.inverses[J.head]).invert());
  }
  /** Joint number `k` of a member (of `MAIN`) out of the table of poses, three rows of four numbers. */
  private poses(m: Member, k: number): number[] {
    const d = m.kind.table.tex.image.data as unknown as Float32Array, one = (q: Motion, phase: number, i: number): number => { const f = (phase - Math.floor(phase)) * q.rows, r = Math.floor(f), t = f - r, o = k * 12 + i; return d[(q.base + (r % q.rows)) * WIDE * 4 + o] * (1 - t) + d[(q.base + ((r + 1) % q.rows)) * WIDE * 4 + o] * t; }, w = m.fade * m.fade * (3 - 2 * m.fade);
    return Array.from({ length: 12 }, (_, i) => { const v = one(m.motion, m.phase, i); return w > 0.001 ? v + (one(m.was, m.wasPhase, i) - v) * w : v; });
  }
  /** A picture, `dt` seconds after the last one; `end`: how near one has to be to find a place among those made of blobs. */
  frame(dt: number, end: number): void {
    this.approach(dt, end); this.meet();
    for (const k of this.kinds) {
      const d = k.data; let any = false;
      for (const m of k.members) { const o = m.slot * PER * 4; for (let i = 0; i < 8; i++) d[o + 8 + i] = d[o + i]; const moved = d[o] !== Math.fround(m.x) || d[o + 1] !== Math.fround(m.y) || d[o + 2] !== Math.fround(m.z) || d[o + 3] !== Math.fround(m.h) || !this.ready; any ||= moved; d[o] = m.x; d[o + 1] = m.y; d[o + 2] = m.z; d[o + 3] = m.h; d[o + 4] = m.motion.base; d[o + 5] = m.motion.rows; d[o + 6] = m.phase - Math.floor(m.phase); d[o + 7] = m.size; for (let i = 0; i < 4; i++) d[o + 32 + i] = d[o + 28 + i]; d[o + 28] = m.was.base; d[o + 29] = m.was.rows; d[o + 30] = m.wasPhase - Math.floor(m.wasPhase); d[o + 31] = m.fade * m.fade * (3 - 2 * m.fade); d[o + 36] = m.share; if (moved) k.shadow.setMatrixAt(m.slot, X.compose(a.set(m.x, m.y, m.z), Q.setFromAxisAngle(UP, m.h), b.setScalar(m.size))); }
      k.tex.needsUpdate = true; if (any) k.shadow.instanceMatrix.needsUpdate = true;
    }
    this.carry();
    this.ready = true;
  }
  private ready = false;
}
const a = new Vector3(), b = new Vector3(), X = new Matrix4(), Q = new Quaternion(), UP = new Vector3(0, 1, 0);
/** A picture of all crowds: they share the places for people made of blobs with each other, and with `others` who have a name. */
export function film(crowds: readonly Crowd[], dt: number, low: boolean, others: number): void {
  if (!crowds.length) return; const near = crowds.flatMap((c) => c.near()).sort((p, q) => p - q), end = Math.min(1, near[Math.max(0, Math.min(low ? 6 : NEAR, PLACES - others))] ?? 1); for (const c of crowds) c.frame(dt, end);
}

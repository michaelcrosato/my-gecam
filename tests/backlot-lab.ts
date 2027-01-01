// BACKLOT without a browser: its whole lot with real walls, cars and models, and the people who play there. Only pictures are missing.
// Builds the lot without a browser: a real session with real walls, cars and models; only pictures are missing. `built(['house'])` gives the run and the lot.
import { Card } from './card-lab.ts'; // first of all: it makes the card's names known
import { load, sessionOf } from './seats-lab.ts';
import fs from 'node:fs'; import path from 'node:path'; import { readGlb } from './glb-lab.ts';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture } from 'three/webgpu';
const LIB = path.join(import.meta.dirname, '../library'), items: any = Object.assign({}, ...fs.readdirSync(path.join(LIB, 'index')).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(LIB, 'index', f), 'utf8')))); for (const id in items) items[id].id = id;
(globalThis as any).ImageData ??= class { data: Uint8ClampedArray; width: number; height: number; constructor(d: Uint8ClampedArray, w: number, h: number) { this.data = d; this.width = w; this.height = h; } };
const pen: any = new Proxy({ measureText: (t: string) => ({ width: t.length * 12 }), getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) } as any, { get: (t, k) => t[k] ?? (() => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } }); (globalThis as any).OffscreenCanvas ??= class { width: number; height: number; constructor(w: number, h: number) { this.width = w; this.height = h; } getContext() { return pen; } };
const sheet = { color: { width: 1024, height: 1024 }, normal: { width: 512, height: 512 } }, still = (): void => {};
/** A graphics card that only keeps count, for what grows. */
function card(engine: any): void { const d: any = new Card().device, encoder = d.createCommandEncoder, back = new WeakMap<object, any>(), rec = (o: object): any => { let r = back.get(o); if (!r) back.set(o, (r = {})); return r; }; d.limits.maxTextureArrayLayers = 256; d.createCommandEncoder = (q: any) => { const e = encoder(q), open = e.beginRenderPass; e.beginRenderPass = (p: any) => new Proxy(open(p), { get: (t: any, k) => t[k] ?? still }); return e; }; const texture = (label: string, w: number, h: number, format = 'rgba8unorm') => d.createTexture({ label, size: [w, h], format });
  engine.device = d; engine.renderer = { initTexture: (t: any) => { rec(t).texture ??= texture('three', t.image?.width ?? 1, t.image?.height ?? 1); }, backend: { get: rec } }; engine.gpu = { device: d, pass: () => ({ run: still }), buffer: (label: string, size: number, usage: number) => d.createBuffer({ label, size, usage }), texture, ready: async () => {} }; engine.sky.map = texture('sky', 512, 256); engine.drop ??= still; }
/** Models whose shape could not be read. */
export const boxes = new Set<string>();
const blank = new Texture(), stand = (id: string): any => { const item = items[id], d = item?.data ?? {}; if (!item) throw new Error(`there is nothing called "${id}" in the library`); const [w, h, l] = d.size ?? [1, 1, 1]; if (item.kind === 'plant') return { item, ...sheet }; if (item.kind === 'model' || item.files?.model) { const f = item.files?.model ? path.join(LIB, item.files.model) : ''; let scene: Group | null = null; if (f && fs.existsSync(f)) scene = readGlb(f); else if (item.files && !item.files.model) return { item, scene, size: [w, h, l], ground: d.surface }; /* the engine makes it by code */ else { scene = new Group(); scene.add(new Mesh(new BoxGeometry(w, h, l).translate(0, h / 2, 0), new MeshStandardMaterial())); boxes.add(id); } return { item, scene, size: [w, h, l], ground: d.surface }; } return { item, ground: d.surface, material: Object.assign(new MeshStandardMaterial({ map: blank }), { userData: { ground: d.surface } }), metres: d.metres ?? 1, color: blank, glow: blank, size: d.size ?? [1, 1], nits: d.nits ?? 120 }; };
await load(); const { lot, PLAN } = await import('../games/backlot/lot.ts'), { NEEDS } = await import('../games/backlot/kit.ts');
export { PLAN };
export async function built(only?: string[], after?: (g: any, l: any) => void): Promise<{ g: any; l: any; s: any }> {
  let l: any, g: any; const { s, bench } = sessionOf({ assets: NEEDS, date: '1993-10-14 15:50', controls: ['walk', 'drive'], *build(run: any) { g = run; run.engine.faces = 'shown'; /* as in the game */ for (const o of [...run.scene.children]) run.world.remove(o); /* the floor of the laboratory: the lot brings its own */ l = yield* (lot as any)(run, only ? { only } : {}); run.player.walk({ at: l.start }); after?.(run, l); return {}; } }), A = (card(bench), s.assets as any), ready = A.ready as Map<string, any>, get = ready.get.bind(ready), hasIt = ready.has.bind(ready);
  ready.has = (id: string) => hasIt(id) || Object.hasOwn(items, id); ready.get = (id: string) => { let v = get(id); if (v === undefined && Object.hasOwn(items, id)) ready.set(id, (v = stand(id))); return v; }; Object.assign(A.source.items, Object.fromEntries(Object.entries(items).filter(([id]) => !(id in A.source.items))));
  s.replays = false; s.asPlayer = true; s.sit(null, {}); await s.begin(false, 1); for (let i = 0; i < 30; i++) s.step();
  // Where houses stand is not reckoned anew in every step: half of the time went into that. What swings in them says so itself; what does not is three steps late at most.
  for (const c of g.scene.children) { let n = 0; c.traverse(() => { n++; }); if (n < 60) continue; const all = c.updateMatrixWorld.bind(c); let i = 0; c.updateMatrixWorld = (force?: boolean): void => { if (force || i++ % 4 === 0) all(force); }; }
  return { g, l, s };
}

import type { Director } from '../games/backlot/director.ts';
import type { Person } from '../engine/src/people/index.ts';
import { bodies, read } from '../tools/moves/bench.ts';
import { Measure, plays } from '../tools/moves/check.ts';
import { MOVES } from '../engine/src/people/moves/index.ts';
/** The lot with its programme and its director, who shows one spot at a time. */
export interface OnLot { g: any; l: any; s: any; d: Director; homeless: string[]; said: string[]; /** One step of the world, the director's first. */ step(): void }
export async function onLot(only?: string[]): Promise<OnLot> {
  const { Director } = await import('../games/backlot/director.ts'), { programmes } = await import('../games/backlot/programme.ts'), { g, l, s } = await built(only), { all, homeless } = programmes(l), d = Object.assign(new Director(g, l, all, 'nobody'), { strict: true }), said: string[] = [], log = g.log; g.log = (...a: unknown[]) => { said.push(a.map(String).join(' ')); return log?.apply(g, a); }; return { g, l, s, d, homeless, said, step() { d.step(1 / 60); s.step(); } };
}
/** What came of a scene that was played on the lot. */
export interface Played { spot: string; title: string; moves: string[]; seconds: number; error: string | null; /** Movements it promises that were not seen in it. */ missing: string[]; /** What the engine complained about meanwhile. */ said: string[]; /** Nothing in it ever came to its end. */ endless: boolean; measure: Measure['r'] }
/** Reads the people of a spot, who are not in the laboratory by themselves. */
async function cast(lot: OnLot, spot: string): Promise<void> { const A = lot.s.assets.ready as Map<string, unknown>; for (const id of [...lot.d.programmes[spot]!.cast, ...(/rows|speaker|arena/.test(spot) ? (await import('../games/backlot/scenes/standing.ts')).EXTRAS : [])]) { if (!bodies.has(id)) bodies.set(id, await read(id)); A.set(id, bodies.get(id)); } }
/** Plays one scene of a spot, from 'Action' to the cut, with the visitor standing where one sees it best. `each` is called after every step of it. */
export async function playOn(lot: OnLot, spot: string, at: number, each?: (t: number, people: Person[]) => void): Promise<Played> {
  const { g, l, d, said } = lot, p = l.spots[spot], scene = d.programmes[spot]!.scenes[at]!, moves = scene.moves.split(' '), r: Played = { spot, title: scene.title, moves, seconds: 0, error: null, missing: [], said: [], endless: false, measure: { jolt: { by: 0, of: '', at: 0 }, slide: { by: 0, at: 0 }, sinks: 0, short: { by: 0, of: '', at: 0 } } }, from = said.length, seen = new Set<string>();
  // Every scene throws its own dice: what comes of it does not hang on what was played before. GC_DICE=2: another throw.
  { let h = 2166136261; for (const c of `${spot}: ${scene.title}${process.env.GC_DICE ?? ''}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619); (g.rng as any).dice = h >>> 0; (g.people as any).seen?.clear(); }
  try {
    await cast(lot, spot); d.only = spot; g.player.warp?.(p.view, g.world.heading(p.look, p.view)); d.next(d.live.get(spot) ?? d.dress(spot), at); const live = d.live.get(spot)!; for (let i = 0; i < 240 && live.state !== 'action'; i++) lot.step(); if (live.state !== 'action') throw new Error('it never begins');
    const people = live.take.players as unknown as Person[], m = new Measure(g, people), most = scene.most ?? 40; let t = 0; m.sweeps = (q) => /^(swing_foot|scuff_ground|shake_leg|tap_foot)$/.test((q as any).deed?.name ?? '') && !moves.includes((q as any).deed.name); for (; live.state === 'action' && live.take.scene === scene && t < most + 1; t += 1 / 60) { m.begin(); lot.step(); m.end(t); for (const n of moves) if (!seen.has(n) && MOVES[n] && people.some((q) => plays(MOVES[n]!, q) || (q as any).busy === n)) seen.add(n); each?.(t, people); }
    r.seconds = t; r.endless = t >= most - 0.1; r.measure = m.r;
  } catch (e) { if (process.env.STACK) console.log((e as Error).stack); r.error = String((e as Error)?.message ?? e).split('\n').slice(0, 2).join(' '); }
  r.said = said.slice(from).filter((x) => /does not|no way|nothing|cannot|needs|locked|fell|not here/i.test(x)); r.missing = moves.filter((n) => !seen.has(n) && MOVES[n] && !!(MOVES[n]!.m || MOVES[n]!.keys)); try { d.strike(spot); } catch { /* it was broken already */ } return r;
}

/** What may be in certain scenes, and why: "spot: title". */
const LET: Record<string, { jolt?: number; slide?: number; short?: number; said?: boolean; why: string }> = {
  'frisk_car: There is a way round': { jolt: 5.5, why: 'he lands behind the bonnet out of a run' }, 'arena: That was a save': { slide: 90, why: 'he slides on his knees: that is what it is about' }, 'gym_mat2: Now you': { slide: 33, why: 'he steps back into the roll, and that step goes close over the mat' },
  'railing: Careful, it is loaded': { jolt: 9.5, why: 'he falls from the platform onto the mats, and the rail lies there already' }, 'crash_mats: Two metres are nothing': { jolt: 30, why: 'he bows himself off the edge of the mats' }, 'crash_mats: He does his own stunts': { jolt: 11, why: 'two run up the scaffold, and one of them falls down from it' },
  'lawn: You were snoring': { jolt: 4.5, why: 'his hand comes out from under him as he gets up' },
  'pickup: It is all in the preparation': { jolt: 5.5, why: 'he turns on one foot for a way of a single step' },
  'stunt_mat: Morning exercises': { jolt: 13, why: 'his hand at the lace, behind the knee' }, 'box_fall: He does not move': { slide: 17, why: 'he gets up from boxes that give way' }, 'padded_wall: Imagine the gun': { slide: 24, why: 'his feet slip away before him as he slides down the wall' }, 'breakaway_bar: One of them only drinks': { slide: 27, why: 'the stool knocks him off his feet, and one of them skids away under him' }, 'ring: A long clinch': { slide: 28, why: 'who dances as slowly as that drags his feet' }, 'flag: At ease': { jolt: 5, why: 'she presses his hand down, and her elbow gives way' },
  'raid_door: Escaped: one': { jolt: 6, why: 'the squad turns on its heels from room to room, where nobody sees it' }, 'arrest_room: How do these work?': { short: 65, why: 'he reaches in from outside for the door, behind the wall' }, 'cover_car: He takes his time': { jolt: 5.5, why: 'he lets the pistol sink' }, 'sandbags: Room service': { jolt: 6.5, why: 'he crawls on his elbows, pull by pull' },
  'taxi_kerb: To the hotel, please': { jolt: 175, slide: 95, why: 'he gets in and out where nobody sees it, 18 m behind the visitor, and is there at once' }, 'stoop: How was that?': { slide: 30, why: 'the step is as high as a chair: her feet are set down on the one below it as she sits down' }, 'alley_wall: A pause in the chase': { jolt: 5.5, why: 'he lands from a wall of two metres' },
  'obstacles: Do not spill it': { jolt: 5.5, why: 'he trips over the beam, and is meant to' }, 'crossing: No, after you': { jolt: 5, slide: 18, short: 32, why: 'he is out of the car in a hurry, and she is a small woman for the strap of a door that is wide open' },
  'hut_window: There is somebody in there': { jolt: 5, why: 'the ape comes to a stand out of his walk, and his head goes up' }, 'star_car: For one minute': { short: 16, why: 'she does not reach the door of the low sports car while she sits down' },
  'wood_edge: Nine years now': { jolt: 40, why: 'the ape is put behind the cloth, where nobody sees it' },
  'sign_in: Sign here, please': { slide: 18, why: 'he turns on the spot, and the foot that steps is hardly lifted, as recorded' }, 'hall: The coat stand': { slide: 16, why: 'the same' }, 'back_seat: The star arrives': { jolt: 4.6, slide: 28, short: 18, why: 'her elbow as she gets up from the seat; her first step goes close over the ground; and the door is wide open when she reaches for it from inside' }, 'traffic_stop: Licence and registration': { slide: 19, why: 'he turns on the spot' },
  'tank_edge: A little further back': { jolt: 32, slide: 60, why: 'he falls backwards off the jetty into the water' }, 'tank_stern: Is that acting?': { jolt: 60, why: 'he pulls himself out of the water and over the rail' },
  'bed: Quiet on the set': { slide: 18, why: 'he turns round before the bed' }, 'gate_bench: It is for you': { slide: 30, why: 'comes to the seat from the side and sits down: the other foot follows along the ground' }, 'extras_chairs: No, please': { slide: 48, why: 'the same' }, 'rows: The wave': { slide: 17, why: 'the same' }, 'desk: It is a start': { jolt: 7.5, slide: 30, why: 'he sits down between chair and desk, where hardly anybody fits; later on he sits there already' },
  'dance_floor_edge: Do not count': { slide: 22, why: 'a slow dance: she draws one foot after the other over the floor, as people do' },
  'kerb_sedan: Where are the keys?': { short: 29, why: 'a small woman and the strap of a door that is wide open' }, 'stairs: The ghost is late': { jolt: 5.2, slide: 17, why: 'the first tread, and a turn on the stairs' }, 'kitchen_table: Just what I wanted': { slide: 28, why: 'she steps back out of the hug, and her foot is hardly lifted at first, as recorded' }, 'bedroom_window: What is on today?': { jolt: 7.2, why: 'his knee as he steps up to the window over the radiator' },
};
/** The scenes that were written for the lot, those of every so-and-so-many-th spot: a test for each spot. What everybody does by one line of code is seen to in moves.test.ts; how it looks at all the spots, `node tools/moves/scene.mjs --all` tells. */
export async function scenes(part: number, of: number): Promise<void> {
  const { test } = await import('node:test'), assert: typeof import('node:assert/strict') = (await import('node:assert/strict')).default as any, { SCENES } = await import('../games/backlot/scenes/index.ts'), lot = await onLot();
  for (const spot of Object.keys(SCENES).filter((k) => lot.d.programmes[k]).filter((_, i) => i % of === part - 1)) test(`the scenes at "${spot}"`, async () => {
    const wrong: string[] = []; for (const [i, s] of lot.d.programmes[spot]!.scenes.entries()) {
      if (!SCENES[spot]!.includes(s)) continue; const r = await playOn(lot, spot, i), l = LET[`${spot}: ${s.title}`] ?? { why: '' }, m = r.measure, say = (what: string): unknown => wrong.push(`${s.title}: ${what}`);
      if (r.error) say(r.error); if (r.endless) say(`is not over after ${r.seconds.toFixed(0)} s`); if (r.missing.length) say(`${r.missing.join(', ')} was not seen in it`); if (r.said.length && !l.said) say(r.said[0]!);
      if (m.jolt.by > (l.jolt ?? 4)) say(`${m.jolt.of} leaps at ${m.jolt.at.toFixed(2)} s (${m.jolt.by.toFixed(1)})`); if (m.slide.by > (l.slide ?? 14)) say(`a foot slides ${m.slide.by.toFixed(0)} cm at ${m.slide.at.toFixed(2)} s`); if (m.short.by > (l.short ?? 14)) say(`${m.short.of} stays ${m.short.by.toFixed(0)} cm short at ${m.short.at.toFixed(2)} s`);
    } assert.deepEqual(wrong, []);
  });
}

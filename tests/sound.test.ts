import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describe, test } from 'node:test';
import * as THREE from 'three/webgpu';
import { MODELS } from '../engine/src/camera/models.ts';
import { Random } from '../engine/src/core/random.ts';
import { Scripts } from '../engine/src/core/script.ts';
import { CAST, keyOf, plan, secondsOf, throatOf } from '../engine/src/sound/cast.ts';
import { Clip } from '../engine/src/sound/clip.ts';
import { DROP, HIT, RUN, SCRAPE, STEP } from '../engine/src/sound/contacts.ts';
import { createEngineCore } from '../engine/src/sound/engine-core.ts';
import { ENGINES } from '../engine/src/sound/engines.ts';
import { Sound } from '../engine/src/sound/index.ts';
import { inRoom, LINKS, throughLink } from '../engine/src/sound/links.ts';
import { machineOf, MACHINES } from '../engine/src/sound/machines.ts';
import { ENGINE_NAMES } from '../engine/src/sound/motors.ts';
import { murmur } from '../engine/src/sound/murmur.ts';
import { createRecorderCore } from '../engine/src/sound/recorder-core.ts';
import { createStudioCore, LAYOUT } from '../engine/src/sound/studio-core.ts';
import { Surroundings, Ways } from '../engine/src/sound/surroundings.ts';
import { studioSource } from '../engine/src/sound/tape.ts';
import { World } from '../engine/src/world/index.ts';
import { loadIndex } from '../tools/lib/library.mjs';
import { clean, wav, whisper, written } from '../tools/lib/voices.mjs';

const SR = 48000, B = 128, { HEAD, ECHO, SOUND, ENGINE } = LAYOUT, V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), dB = (x: number) => 20 * Math.log10(x + 1e-12);
const near = (a: number, b: number, off: number, what = '') => assert.ok(Math.abs(a - b) <= off, `${what} ${a} should be ${b} +- ${off}`);
/** A recorder that changes nothing: out comes the pressure at the microphone. */
const plain: any = () => ({ process(l: Float32Array, r: Float32Array, a: Float32Array, b: Float32Array) { a.set(l); b.set(r ?? l); }, bump() {}, cut() {}, meter: () => ({ gainDb: 0, level: 0, clip: 0, clipped: 0 }) });
const tone = (hz: number, secs: number, rate = 32000) => { const x = new Int16Array(Math.round(secs * rate) + 8); for (let i = 0; i < x.length - 8; i++) x[i + 4] = Math.sin((2 * Math.PI * hz * i) / rate) * 16384; return x; };
const rms = (x: ArrayLike<number>, a = 0, b = x.length) => { let e = 0; for (let i = a | 0; i < (b | 0); i++) e += x[i] ** 2; return Math.sqrt(e / Math.max(1, (b | 0) - (a | 0))); };
const pitch = (x: number[], a: number, b: number) => { let n = 0, first = -1, last = 0; for (let i = a * SR; i < b * SR; i++) if (x[i] <= 0 && x[i + 1] > 0) { const t = i - x[i] / (x[i + 1] - x[i]); if (first < 0) first = t; else n++; last = t; } return n / ((last - first) / SR); };
function rig(recorder: any = plain) {
  const core = createStudioCore(SR, recorder, createEngineCore), L: number[] = [], R: number[] = []; core.mail({ machine: 'x', spec: MACHINES.hi8 }); let debt = 0;
  return { core, L, R, room: { t60: 0.4, free: 3, level: 0 }, step(sounds: number[][], engines: number[][] = [], n = 1) { for (let k = 0; k < n; k++) { const f = new Float32Array(HEAD + sounds.length * SOUND + engines.length * ENGINE); f[1] = sounds.length; f[2] = engines.length; f[9] = f[10] = f[11] = this.room.t60; f[12] = this.room.free; f[13] = this.room.level; f[15] = f[16] = 1; let o = HEAD; for (const e of sounds) { f.set(e, o); o += SOUND; } for (const e of engines) { f.set(e, o); o += ENGINE; } core.mail({ step: f }); debt += SR / 60; while (debt >= B) { debt -= B; const l = new Float32Array(B), r = new Float32Array(B); core.process(l, r); L.push(...l); R.push(...r); } } } };
}

describe('the studio', () => {
  test('plays at the right loudness, pitch and moment, and stops', () => {
    const r = rig(); r.core.mail({ buf: 1, x: tone(1000, 1), rate: 32000 }); r.core.mail({ start: { id: 5, buf: 1, from: 0, to: 32000, wait: 0.1 } }); r.step([[5, 1, 0.5, 20000, 1, 1, 0, 0]], [], 90);
    near(rms(r.L, SR * 0.3, SR * 0.9), 0.3536, 0.003, 'left'); near(rms(r.R, SR * 0.3, SR * 0.9), 0.1768, 0.002, 'right'); near(pitch(r.L, 0.3, 0.9), 1000, 0.5, 'pitch'); assert.equal(rms(r.L, 0, SR * 0.09), 0, 'silent while the sound is on its way'); assert.equal(rms(r.L, SR * 1.2, SR * 1.4), 0, 'silent afterwards');
  });
  test('what drives away sounds lower', () => { const r = rig(); r.core.mail({ buf: 1, x: tone(1000, 2), rate: 32000 }); r.core.mail({ start: { id: 5, buf: 1, from: 0, to: 64000 } }); r.step([[5, 1, 1, 20000, 1, 1 - 30 / 343, 0, 0]], [], 60); near(pitch(r.L, 0.3, 0.9), 912.5, 1); });
  test('loops without a click', () => { const r = rig(); r.core.mail({ buf: 1, x: tone(500, 1.2), rate: 32000 }); r.core.mail({ start: { id: 5, buf: 1, from: 3200, to: 35200, loop: [3200, 35200] } }); r.step([[5, 1, 1, 20000, 1, 1, 0, 0]], [], 200); let j = 0; for (let i = SR; i < SR * 3; i++) j = Math.max(j, Math.abs(r.L[i + 1] - r.L[i])); assert.ok(j < 0.034, `jump ${j}`); });
  test('a small loudspeaker has no deep notes', () => { const level = (hz: number, small: boolean) => { const r = rig(); r.core.mail({ buf: 1, x: tone(hz, 1.2), rate: 32000 }); r.core.mail({ start: { id: 5, buf: 1, from: 0, to: 38000, small } }); r.step([[5, 1, 1, 20000, 1, 1, 0, 0]], [], 60); return dB(rms(r.L, SR * 0.3, SR * 0.9)); }; assert.ok(level(60, false) - level(60, true) > 16, 'a bass'); near(level(1500, true), level(1500, false), 1.6, 'a voice'); });
  test('halls last as long and are as loud as they should', () => {
    for (const [t60, free, level] of [[0.4, 2.3, 1.7], [2.5, 9, 0.2]]) {
      const run = (direct: number, send: number) => { const r = rig(); r.room = { t60, free, level }; r.step([], [], 20); const x = new Int16Array(1608); const q = new Random(4); for (let i = 0; i < 1600; i++) x[4 + i] = q.chance(0.5) ? 8000 : -8000; r.core.mail({ buf: 1, x, rate: 32000 }); r.core.mail({ start: { id: 5, buf: 1, from: 0, to: 1600 } }); const a = r.L.length; r.step([[5, direct, direct, 20000, 1, 1, send, 0]], [], Math.round(60 * (send ? t60 * 1.6 + 0.4 : 0.4))); return r.L.slice(a); }, y = run(0, 1), x = run(1, 0), e = (q: number[]) => q.reduce((s, v) => s + v * v, 0);
      near(Math.sqrt(e(y) / e(x)) / level, 1, 0.15, 'loudness'); let c = 0; const left: number[] = []; for (let i = y.length - 1; i >= 0; i--) { c += y[i] ** 2; left[i] = c; } const at = (d: number) => left.findIndex((q) => 10 * Math.log10(q / c) < d); near(((at(-25) - at(-5)) / SR) * 3 / t60, 1, 0.12, 'length');
    }
  });
  test('engines in full and from loops agree, and nothing ever breaks', () => {
    for (const [k, turns] of [['turbo6', 5000], ['newsHeli', 1], ['cessna', 2400]] as const) { const [a, b] = [false, true].map((far) => { const r = rig(); r.core.mail({ engine: { id: 9, key: k, spec: ENGINES[k], seed: 3, far, tyre: false } }); r.step([], [[9, turns, 1, 0, 1, 1, 20000, 1, 0, 0.01, 1, 1, 20000, 1, 0, 0.01, 0]], 240); return dB(rms(r.L, SR * 3, SR * 4) / 2e-5); }); near(a, b, 4, k); }
    for (const [k, spec] of Object.entries(ENGINES)) { const c = createEngineCore(SR, spec, 2), l = new Float32Array(B), r = new Float32Array(B); for (const u of [{ speed: 0, load: 0, air: 0 }, { speed: 1e5, load: 2, air: 300 }, { speed: 1, load: 0.5, air: 10 }]) for (let i = 0; i < 40; i++) { c.process(l, r, u); assert.ok(l.every(Number.isFinite) && r.every(Number.isFinite), `${k} at ${u.speed}`); } }
  });
  test('falls silent when the game stops stepping, and comes back', () => { const r = rig(), l = new Float32Array(B), o = new Float32Array(B); r.core.mail({ buf: 1, x: tone(300, 3), rate: 32000 }); r.core.mail({ start: { id: 5, buf: 1, from: 0, to: 90000, loop: [100, 90000] } }); const s = [[5, 1, 1, 20000, 1, 1, 0, 0]]; r.step(s, [], 30); let on = true; for (let i = 0; i < 400; i++) on = r.core.process(l, o); assert.equal(on, false); r.step(s, [], 30); assert.ok(rms(r.L.slice(-2000)) > 0.2); });
  test('the source for the audio thread stands on its own', () => {
    let made: any; const src = studioSource(); new Function('AudioWorkletProcessor', 'registerProcessor', 'sampleRate', src)(class { port = { postMessage() {}, onmessage: null }; }, (_: string, c: any) => { made = c; }, SR);
    const p = new made(); p.port.onmessage({ data: { machine: 'vhs', spec: MACHINES.vhs } }); p.port.onmessage({ data: { step: new Float32Array(HEAD).fill(0.5, 9, 14) } }); const o = [[new Float32Array(B), new Float32Array(B)]]; for (let i = 0; i < 60; i++) assert.equal(p.process([], o), true); assert.ok(rms(o[0][0]) > 1e-5, 'tape hiss');
  });
});

describe('microphone and tape', () => {
  test('every camera has a machine, also one of the game\'s own', () => { for (const id of Object.keys(MODELS)) assert.ok(MACHINES[id], id); assert.equal(machineOf({ ...MODELS.film16, id: 'mine' } as any).medium.kind, 'linear'); });
  test('the gain control lifts whispers, ducks after a shot and recovers', () => {
    for (const [id, spec] of Object.entries(MACHINES)) {
      const c = createRecorderCore(SR, { ...spec, seed: 2 }), i = new Float32Array(B), l = new Float32Array(B), r = new Float32Array(B), st = { wind: 0, handling: 0, motor: 0, zoom: 0, wear: 0 }, out: number[] = []; let t = 0;
      const go = (spl: number, secs: number) => { const a = 2e-5 * 10 ** (spl / 20) * Math.SQRT2, from = out.length; for (let n = 0; n < (secs * SR) / B; n++) { for (let k = 0; k < B; k++) i[k] = a * Math.sin((2 * Math.PI * 700 * t++) / SR); c.process(i, i, l, r, st); for (const x of l) out.push(x); } return dB(rms(out, from + (out.length - from) * 0.6)); };
      const soft = go(58, 6), hard = go(110, 0.6), after = go(58, 0.25), later = go(58, spec.agc.release * 4 + 1); assert.ok(hard - soft < 34, `${id}: 52 dB come out as ${(hard - soft).toFixed(0)}`); assert.ok(after < soft - 6, `${id}: ducked, ${after.toFixed(0)} after ${soft.toFixed(0)}`); near(later, soft, 3.5, `${id}: recovered`);
    }
  });
});

describe('the place around the microphone', () => {
  const world = () => { const g: any = { scene: new THREE.Scene() }, w = new World(g); g.world = w; return w; }, box = (w: World, x: number, y: number, z: number, a: number, b: number, c: number, surface: any) => { const m = new THREE.Mesh(new THREE.BoxGeometry(a, b, c), new THREE.MeshStandardMaterial()); m.position.set(x, y, z); return w.add(m, { surface }); };
  const room = (w: World, a: number, b: number, h: number, wall: any, floor: any) => { box(w, 0, -0.5, 0, a, 1, b, floor); box(w, 0, h + 0.5, 0, a, 1, b, wall); box(w, a / 2 + 0.5, h / 2, 0, 1, h + 2, b, wall); box(w, -a / 2 - 0.5, h / 2, 0, 1, h + 2, b, wall); box(w, 0, h / 2, b / 2 + 0.5, a + 2, h + 2, 1, wall); box(w, 0, h / 2, -b / 2 - 0.5, a + 2, h + 2, 1, wall); };
  const feel = (w: World, at = V(0.3, 1.6, 0.4)) => { const s = new Surroundings(); for (let i = 0; i < 240; i++) s.step(w, at, []); return s; };
  test('rooms, halls and open land sound like themselves', () => {
    const a = world(); room(a, 5, 4, 2.5, 'concrete', 'carpet'); const small = feel(a); const b = world(); room(b, 30, 20, 9, 'concrete', 'tile'); const hall = feel(b); const c = world(); box(c, 0, -0.5, 0, 400, 1, 400, 'grass'); const field = feel(c);
    assert.ok(small.t60[1] > 0.2 && small.t60[1] < 1.1, `room ${small.t60[1]}`); assert.ok(hall.t60[1] > 2 * small.t60[1], `hall ${hall.t60[1]}`); assert.ok(field.t60[1] < 0.5, `field ${field.t60[1]}`); assert.ok(small.t60[2] < small.t60[0], 'carpet swallows treble'); assert.ok(small.roof > 0.9 && hall.roof > 0.9 && field.roof < 0.05); assert.ok(small.level > hall.level && hall.level > field.level * 0.8); assert.ok(small.walls.length >= 3, 'walls that answer');
  });
  test('trunks, walls and doors stand in the way, each in its manner', () => {
    const w = world(); box(w, 0, -0.5, 0, 60, 1, 60, 'grass'); const ways = new Ways(w), way = () => ({ db: 0, hz: 20000, via: null as any, length: 0 }), mic = V(0, 1.6, 0);
    assert.equal(ways.find(way(), V(0, 1.6, -8), mic, [], false).db, 0); box(w, 0, 2, -4, 0.5, 4, 0.5, 'wood'); const trunk = ways.find(way(), V(0, 1.6, -8), mic, [], false); assert.ok(trunk.db > 2 && trunk.db < 10, `trunk ${trunk.db}`);
    box(w, 0, 2, 5, 30, 8, 0.2, 'concrete'); const wall = ways.find(way(), V(0, 1.6, 8), mic, [], false); assert.ok(wall.db > 18 && wall.hz < 500, `wall ${wall.db}`);
    const d = world(); box(d, 0, -0.5, 0, 40, 1, 40, 'wood'); box(d, -9.2, 4, 0, 17, 9, 0.2, 'concrete'); box(d, 9.2, 4, 0, 17, 9, 0.2, 'concrete'); const door = new Ways(d).find(way(), V(5, 1.6, -3), V(5, 1.6, 3), [], true); assert.ok(door.via && door.db < 16, `through the door: ${door.db} dB`); near(door.via!.x, 0, 1.2, 'it comes from the door');
  });
});

describe('voices', () => {
  test('lines are filed by voice, manner and words', () => {
    const a = plan('Did you  hear \u201Cthat\u201D?', 'man'), b = plan('did you hear "that"?', 'man'); assert.equal(keyOf(a), keyOf(b)); assert.notEqual(keyOf(a), keyOf(plan('Did you hear "that"?', 'woman'))); assert.equal(plan('Go!', 'man', 'calm', true).how, 'loud'); assert.equal(plan('Go!', 'man', 'angry').how, 'loud'); assert.equal(plan('No.', 'man', 'tired').how, 'sad');
    const w = plan('[whisper] It is here.', 'woman'); assert.equal(w.how, 'air'); assert.equal(w.text, 'It is here.'); assert.equal(plan('[whisper] It is here.', 'woman').how, 'air', 'the second time as well'); assert.equal(new Set(Array.from({ length: 6 }, (_, i) => JSON.stringify(throatOf('man', i)))).size, 6, 'six men, six throats');
  });
  test('a murmur has the length and the rhythm of the line', () => { const t = 'Hello there. Did you see anybody on the road tonight?', s = secondsOf(t); assert.ok(s > 2 && s < 4.5, String(s)); const x = murmur(t, 'old_woman', 'calm', s); near(x.length / 16000, s, 0.01); const l = new Clip('m', { spl: 60, pa: 0.1 }, x, 16000).loud; assert.ok(Math.max(...l) > 0.1); let falls = 0; for (let i = 1; i < l.length; i++) if (l[i] < 0.05 && l[i - 1] >= 0.05) falls++; assert.ok(falls >= 2, 'it pauses'); assert.ok(x.every(Number.isFinite)); });
  test('radios and telephones narrow a voice', () => { const x = Float32Array.from({ length: 24000 }, (_, i) => Math.sin(i * 0.02) * 0.2 + Math.sin(i * 0.4) * 0.2 + Math.sin(i * 2.1) * 0.2); for (const k of Object.keys(LINKS) as (keyof typeof LINKS)[]) { const y = throughLink(x, 24000, k); assert.ok(y.length >= x.length && y.every(Number.isFinite), k); assert.ok(rms(y) > 0.02, `${k} is audible`); } });
  test('the tool finds who says what, also through lists, choices and helpers', () => {
    const src = `const TAUNTS = ['You will never leave.', 'I hear you.'];\nconst talk = (who, words) => who.say(words);\nexport default game({ build(g) { const ranger = g.people.add('ranger', { at: [1, 2], name: 'Ray', voice: 'man_gravel' }); // ranger.say('not this')\n const s = { ranger, mother: g.people.add('woman_cardigan', { at: [0, 0] }) };\n ranger.say('Loud one!', { loud: true }); talk(ranger, 'Through a helper.'); ranger.say(g.rng.pick(TAUNTS)); s.mother.say(left > 1 ? 'More than one.' : 'Only one.'); ranger.say(\`\${n} to go.\`); g.sound.speak('Stand by.', { voice: 'pilot', radio: 'aircraft' }); } });`;
    const r: any = written([{ file: 'game.ts', text: src }]), find = (t: string) => r.find((l: any) => l.text === t); assert.equal(find('Loud one!').loud, true); assert.equal(find('Loud one!').line, 5); assert.equal(find('Through a helper.').who, 'ranger'); assert.equal(find('I hear you.').who, 'ranger'); assert.equal(find('Only one.').who, 'mother'); assert.equal(find('Stand by.').voice, 'pilot'); assert.equal(find('Stand by.').radio, 'aircraft'); assert.ok(r.some((l: any) => l.dynamic)); assert.ok(!find('not this')); assert.equal(r.cast.ranger.voice, 'man_gravel');
  });
  test('speech is cut and levelled, and a whisper has no voice in it', () => { const x = new Float32Array(48000); for (let i = 12000; i < 36000; i++) x[i] = 0.05 * (Math.sin(i * 0.031) + 0.5 * Math.sin(i * 0.062) + 0.3 * Math.sin(i * 0.31)); const y = clean(x); near(y.length / 24000, 1.16, 0.06, 'length'); near(rms(y, 4000, 20000), 0.13, 0.03, 'level'); const w = whisper(y); let c = 0, e = 0; const lag = Math.round((2 * Math.PI) / 0.031); for (let i = 4000; i < 18000; i++) { c += w[i] * w[i + lag]; e += w[i] ** 2; } assert.ok(Math.abs(c / e) < 0.3, `still hums: ${c / e}`); const f = wav(new Int16Array(200), 48000); assert.equal(f.length, 444); assert.equal(f.toString('latin1', 0, 4), 'RIFF'); });
});

describe('the sound library', () => {
  const items: Record<string, any> = loadIndex(), of = (k: string) => Object.values(items).filter((i) => i.kind === k);
  test('voices in the index are the voices in the code', () => { assert.deepEqual(of('voice').map((v) => v.id).sort(), Object.keys(CAST).sort()); });
  test('every voice can speak', () => { const files = Object.keys(items['voice:models']?.files ?? {}).sort(); assert.deepEqual(files, Object.keys(CAST).sort()); });
  test('everything that is touched has a sound', () => { const ids = new Set([STEP, HIT, DROP, SCRAPE].flatMap((t) => Object.values(t).flatMap((x) => [...x[0]]))); for (const id of [...ids, ...Object.values(RUN), 'rain_heavy', 'rain_light', 'rain_roof', 'rain_car', 'wind_trees', 'wind_open', 'wind_howl', 'thunder_close', 'thunder_far', 'breath_run', 'breath_panic', 'explosion_close', 'explosion_far', 'explosion_debris', 'gun_casing', 'fire_big', 'fire_camp', 'tape_insert', 'branch_snap']) assert.equal(items[id]?.kind, 'sound', id); });
  test('every weapon has its shot', () => { for (const w of ['pistol', 'revolver', 'shotgun_police', 'shotgun_pump', 'smg', 'rifle', 'rifle_ak', 'rifle_bolt', 'machine_gun']) assert.equal(items[`shot_${w}`]?.kind, 'sound', w); });
  test('takes and loops lie inside their files, levels are sane', () => { for (const i of [...of('sound'), ...of('music')]) { const d = i.data; assert.ok(d.pa > 0 && Number.isFinite(d.pa) && d.spl > 10 && d.spl < 200, i.id); if (d.loop) assert.ok(d.loop[1] - d.loop[0] > 0.4, i.id); for (const [a, l] of d.takes ?? []) assert.ok(a >= 0 && l > 0.02, i.id); } });
  test('what the starter games ask for exists', () => { for (const n of ['forest_night', 'city_night', 'city', 'highway', 'suburb_day', 'house']) assert.equal(items['amb_' + n]?.kind, 'ambience', n); });
  test('stays within its share of 14 MB', () => { let n = 0; for (const d of ['sounds', 'voices']) for (const f of fs.readdirSync(new URL(`../library/${d}/`, import.meta.url))) n += fs.statSync(new URL(`../library/${d}/${f}`, import.meta.url)).size; assert.ok(n < 14e6, `${(n / 1e6).toFixed(1)} MB`); });
});

describe('g.sound', () => {
  const noise = (secs: number, a = 0.2) => Float32Array.from({ length: secs * 32000 }, (_, i) => a * Math.sin(i * i * 0.37));
  function make(items: Record<string, any> = {}) {
    const g: any = { scene: new THREE.Scene(), time: 0, rng: new Random(3), journal: [] as string[], log: (w: string) => g.journal.push(w), said: [] as string[] }; g.world = new World(g); const floor = new THREE.Mesh(new THREE.BoxGeometry(200, 1, 200), new THREE.MeshStandardMaterial()); floor.position.y = -0.5; g.world.add(floor, { surface: 'wood' });
    const all: Record<string, any> = { bell: { id: 'bell', kind: 'sound', data: { spl: 90, pa: 3 }, about: '' }, step_wood: { id: 'step_wood', kind: 'sound', data: { spl: 58, pa: 0.1, takes: [[0, 0.3], [0.4, 0.3]] } }, hum: { id: 'hum', kind: 'sound', data: { spl: 60, pa: 0.1, loop: [0.1, 1.1] } }, ...items }, ready = new Map<string, any>(Object.values(all).filter((i) => i.kind === 'sound').map((i) => [i.id, new Clip(i.id, i.data, noise(1.3), 32000)]));
    g.assets = { source: { items: all }, used: new Set(), has: (id: string) => ready.has(id), get: (id: string, k: string, where: string) => { g.assets.item(id, k, where); return ready.get(id); }, item: (id: string, _k: string, where: string) => { if (!all[id]) throw new Error(`${where}: there is no "${id}"`); return all[id]; }, load: async () => undefined };
    g.sky = { wind: { speed: 1 }, falling: 0 }; g.player = { person: null, fear: 0, speed: 1, tired: 0 }; g.ui = { subtitle: (t: string) => g.said.push(t) }; g.cam = { position: V(0, 1.6, 0), quaternion: new THREE.Quaternion(), holder: null }; g.engine = { view: { model: MODELS.hi8, electronics: { zoom: 1, damage: 0 } } }; g.after = () => undefined;
    const s = new Sound(g); g.sound = s; return { g, s, run: (secs: number) => { for (let i = 0; i < Math.round(secs * 60); i++) { g.time += 1 / 60; s.step(1 / 60); } } };
  }
  test('sounds end by the clock of the game, loops when they are told to', () => { const { s, run } = make(), a = s.play('bell', { at: [0, -34.3] }), b = s.play('hum', { at: [2, 0], loop: true }); run(1.2); assert.equal(a.done, false, 'still on its way for 0.1 s'); run(0.4); assert.equal(a.done, true); assert.equal(b.done, false); b.stop(0.1); run(0.1); assert.equal(b.done, true); });
  test('nearer is louder, and the same run gives the same loudness', () => { const at = (z: number) => { const { s, run } = make(); s.play('hum', { at: [0, z], loop: true }); run(1); return s.level2; }; near(at(-4) - at(-16), 12, 1.5, 'four times as far'); assert.equal(at(-7), at(-7)); });
  test('a line without a recording still takes its time, moves the lips and is written down', () => { const { g, s, run } = make(), l = s.speak('Is anybody out there? Hello?', { voice: 'man_gravel', at: { position: V(1, 1.6, -2) } }); assert.ok(l.seconds > 1 && l.seconds < 4); let top = 0; for (let i = 0; i < 60; i++) { run(1 / 60); top = Math.max(top, l.level); } assert.ok(top > 0.4 && top <= 1, `level ${top}`); run(l.seconds); assert.equal(l.done, true); assert.equal(l.level, 0); assert.deepEqual(g.said, ['Is anybody out there? Hello?']); const w = s.wanted(); assert.equal(w.lines[0].voice, 'man_gravel'); assert.match(g.journal[0], /says man_gravel/); });
  test('the opening line is heard from its first word, also from the next room', () => {
    const { g, s, run } = make({ meadow: { id: 'meadow', kind: 'sound', data: { spl: 46, pa: 0.03, loop: [0.1, 1.1] } }, amb_yard: { id: 'amb_yard', kind: 'ambience', needs: ['meadow'], data: { where: 'out', layers: [['meadow', 1]] } } }); const has = g.assets.has; g.assets.has = (id: string) => id === 'amb_yard' || has(id); s.ambience('yard');
    const wall = new THREE.Mesh(new THREE.BoxGeometry(40, 9, 0.3), new THREE.MeshStandardMaterial()); wall.position.set(0, 3, -4); g.world.add(wall, { surface: 'concrete' }); s.speak('Danny, look at Daddy! Wave!', { voice: 'woman_warm', at: { position: V(0, 1.6, -9) } });
    s.listen(); run(2.2); const l = s.heard().heard.find((x) => x.speech)!; assert.ok(l.above >= 3, `${l.above} dB above the rest`); assert.ok(l.at < 0.15);
  });
  test('works without loudspeakers and keeps a tape for the tools', () => { const { s, run } = make(); assert.equal(s.output, null); s.listen(); s.play('hum', { at: [0, -2], loop: true }); s.speak('Testing.', { voice: 'woman' }); run(2); const h = s.heard(); near(h.pcm.length / 2 / h.rate, 2, 0.01); assert.ok(rms(h.pcm) > 300, 'something is on it'); assert.ok(h.heard.some((x) => x.what === 'hum') && h.heard.some((x) => x.speech)); });
  test('narrators lie over the programme, the owner of the camera is close to it', () => {
    const { s, run } = make(), n = s.speak('For the people of the valley it was the beginning.', { voice: 'narrator' }); let top = 0; for (let i = 0; i < 40; i++) { run(1 / 60); top = Math.max(top, s.level2); } assert.ok(top < 20, `not in the scene: ${top}`); n.stop(); run(0.5);
    s.speak('Is this thing on?', { voice: 'man' }); top = 0; for (let i = 0; i < 60; i++) { run(1 / 60); top = Math.max(top, s.level2); } assert.ok(top > 62, `close to the lens: ${top}`);
  });
  test('commentators take turns, wait for each other and may break in', () => {
    const { g, s, run } = make(), say = (text: string, voice: string, o = {}) => s.speak(text, { voice, over: true, ...o }), a = say('And here they come, out of turn four!', 'announcer_race', { name: 'Ken' }), b = say('Look at that blue car go.', 'man_southern'), c = say('Unbelievable.', 'announcer_race'); near(s.booth, a.seconds + b.seconds + c.seconds + 0.6, 0.05, 'seconds to come'); assert.equal(s.booth > 0, true);
    run(0.2); assert.deepEqual(g.said, ['And here they come, out of turn four!'], 'captions come when it is said, not before'); assert.deepEqual([a.done, b.done, c.done, b.level], [false, false, false, 0]); run(a.seconds - 0.1); assert.deepEqual([a.done, b.done], [true, false]); run(0.4); assert.ok(b.level > 0, 'his turn'); assert.match(g.journal[0], /says Ken: And here/); assert.match(g.journal[1], /says man_southern: Look/);
    const d = say('Trouble! Big trouble in turn one!', 'man_southern', { loud: true, interrupt: true }); assert.equal(c.done, true, 'what waited is dropped'); run(0.1); assert.deepEqual([b.done, d.done], [true, false]); assert.match(g.journal.at(-1), /Trouble/); const e = say('Oh my.', 'announcer_race'); e.stop(); assert.equal(e.done, true); run(d.seconds + 0.3); assert.equal(d.done, true); assert.equal(s.booth, 0); assert.ok(s.level2 < 20, 'nothing of it is in the world');
  });
  test('the recording goes down under a commentator and comes back; his voice is not in the world', () => {
    const { s, run } = make(), loud = (t: { pcm: Int16Array; rate: number }, a: number, b: number) => dB(rms(t.pcm, a * t.rate * 2, b * t.rate * 2) / 32768); s.play('hum', { at: [0, -2], loop: true, gain: 30 }); s.listen(); run(4); const l = s.speak('Two laps to go and nobody lifts.', { voice: 'man_british', over: true, gain: 0.0001 }); run(l.seconds); run(4); const t = s.heard();
    near(loud(t, 3, 3.9) - loud(t, 4 + l.seconds * 0.6, 4 + l.seconds), 8, 1, 'lowered by'); near(loud(t, 3, 3.9) - loud(t, 7.5 + l.seconds, 7.9 + l.seconds), 0, 0.7, 'and back');
    const r = make(); r.s.play('hum', { at: [0, -2], loop: true, gain: 30 }); r.s.listen(); r.run(2); r.s.speak('Two laps to go and nobody lifts.', { voice: 'man_british', over: true }); r.run(3); const h = r.s.heard().heard.find((x) => x.speech)!; assert.equal(h.laid, true); assert.ok(h.above > 6, `${h.above} dB above the race`); assert.ok(h.db < 0 && h.db > -30, `${h.db} dBFS`);
  });
  test('a booth is a small room with a headset, a studio is close and warm', () => {
    const x = Float32Array.from({ length: 24000 }, (_, i) => (i < 12000 ? 0.2 * Math.sin(i * 0.013) + 0.05 * Math.sin(i * 0.9) : 0)); for (const kind of ['booth', 'studio'] as const) { const y = inRoom(x, 24000, kind, 3); assert.ok(y.length > x.length && y.every(Number.isFinite) && y.every((v) => Math.abs(v) <= 1), kind); assert.equal(rms(y, 16000, 24000) < 1e-3, true, 'quiet after a third of a second'); }
    const low = (k: 'booth' | 'studio') => rms(inRoom(Float32Array.from({ length: 24000 }, (_, i) => 0.2 * Math.sin((i * 2 * Math.PI * 60) / 24000)), 24000, k), 6000, 20000), mid = (k: 'booth' | 'studio') => rms(inRoom(Float32Array.from({ length: 24000 }, (_, i) => 0.2 * Math.sin((i * 2 * Math.PI * 1000) / 24000)), 24000, k), 6000, 20000); assert.ok(dB(low('booth') / mid('booth')) < -7, 'a headset has no deep notes'); assert.ok(dB(low('studio') / mid('studio')) > -5);
  });
  test('music is laid over by itself, or plays in the room', () => {
    const song = { song: { id: 'song', kind: 'music', data: { spl: 72, pa: 0.4, loop: [0.1, 1.1] } } }, { g, s, run } = make(song); const get = g.assets.get, tune = new Clip('song', song.song.data as any, noise(1.3), 32000); g.assets.get = (id: string, k: string, w: string) => (id === 'song' ? tune : get(id, k, w));
    const m = s.music('song', { over: true }); run(1); assert.equal(m.done, false); assert.ok(s.level2 < 20, 'not in the world'); assert.equal(s.music(null).done, true); run(1.5); assert.equal(m.done, true); s.music('song', { from: { position: V(0, 1, -2) } }); run(1); assert.ok(s.level2 > 40, `in the room: ${s.level2}`); assert.throws(() => s.music('song', { over: true, from: { position: V(0, 1, -2) } }), /either/);
  });
  test('people close together take turns, with a breath in between', () => {
    const { g, s, run } = make(), at = (x: number, z: number) => ({ position: V(x, 1.6, z) }), seen = () => g.said.splice(0), a = s.speak('Did you lock the back door before we left?', { voice: 'man', at: at(0, -3) }), b = s.speak('I thought you did.', { voice: 'woman', at: at(2, -4) }), c = s.speak('Nobody ever tells me anything.', { voice: 'man_gravel', at: at(40, -3) });
    run(0.1); assert.deepEqual(seen(), ['Did you lock the back door before we left?', 'Nobody ever tells me anything.'], 'who is forty metres away does not wait'); run(a.seconds - 0.05); assert.deepEqual([a.done, b.done, b.level], [true, false, 0]); assert.deepEqual(seen(), [], 'a breath first'); run(0.42); assert.deepEqual(seen(), ['I thought you did.']); assert.ok(b.level > 0); run(b.seconds + 0.1); assert.equal(b.done, true); void c;
  });
  test('radio and people let the player finish, he himself never waits', () => {
    const { g, s, run } = make(), shout = s.speak('Police! Nobody move!', { voice: 'man_deep', loud: true }), radio = s.speak('Unit four, report.', { voice: 'woman_dispatcher', radio: true }), far = s.speak('Okay! Okay!', { voice: 'man', loud: true, at: { position: V(0, 1.6, -10) } });
    run(0.1); assert.deepEqual(g.said, ['Police! Nobody move!'], 'a shout is heard ten metres away'); run(shout.seconds + 0.5); assert.deepEqual(g.said.slice(1).sort(), ['Okay! Okay!', 'Unit four, report.'], 'both after him; the man over there does not hear my radio'); const again = s.speak('On the ground, now!', { voice: 'man_deep', loud: true }); run(1 / 60); assert.equal(g.said.at(-1), 'On the ground, now!', 'the player presses a button and is heard'); run(again.seconds + radio.seconds + far.seconds + 1.5); assert.equal(g.said.length, 4); assert.deepEqual([radio.done, far.done], [true, true]);
    g.said.length = 0; s.speak('All units, two eleven in progress, liquor store at Sixth and Alvarado.', { voice: 'woman_dispatcher', radio: true }); s.speak('This way!', { voice: 'man', at: { position: V(0, 1.6, -2) } }); run(0.1); assert.equal(g.said.length, 2, 'nobody waits for a radio');
  });
  test('old remarks are dropped, what must be said is not, and over: true talks over everybody', () => {
    const { g, s, run } = make(), at = { position: V(0, 1.6, -3) }, long = 'This is a very long story about my uncle and his boat, and the day he found the island, and everything that happened to him there afterwards.', a = s.speak(long, { voice: 'narrator', at }), late = s.speak('What was that?', { voice: 'man', at }), must = s.speak('The bridge is out.', { voice: 'woman', at, must: true }), crowd = s.speak('Run!', { voice: 'man_young', at, over: true }); assert.ok(a.seconds > 5);
    run(1 / 60); assert.deepEqual(g.said, [long, 'Run!']); assert.equal(crowd.level >= 0, true); run(3.5); assert.equal(late.done, false); run(0.8); assert.equal(late.done, true, 'dropped, and whoever yields goes on'); assert.match(g.journal.join('\n'), /not said, the others kept talking: What was that\?/); run(a.seconds + must.seconds); assert.deepEqual(g.said, [long, 'Run!', 'The bridge is out.']); assert.equal(must.done, true);
  });
  test('lines of one g.run follow each other however long it takes; the dead do not wait, nor finish', () => {
    const { g, s, run } = make(), scripts = new Scripts(); g.engine.scripts = scripts; const far = (x: number) => ({ position: V(x, 1.6, -3) }), all = ['One small step for a man, and a very long sentence for somebody who waits.', 'And another one, just as long as the first one was, to use up the time.', 'And the third one is said as well, after more than four seconds.'], end: number[] = [];
    scripts.run(function* () { s.speak(all[0], { voice: 'man', at: far(-30) }); s.speak(all[1], { voice: 'woman', at: far(30) }); yield s.speak(all[2], { voice: 'man', at: far(-30) }); end.push(g.time); }); for (let i = 0; i < 60 * 20 && !end.length; i++) { scripts.step(1 / 60); run(1 / 60); } assert.deepEqual(g.said, all); assert.ok(end[0] > 9, `${end[0]} s`);
    const guard: any = { position: V(0, 0, -3), alive: true, name: 'Guard', say() {} }, b = s.speak('Stay where you are, I am telling you!', { voice: 'man', at: guard, begins: () => undefined }), c = s.speak('Hands up!', { voice: 'man', at: guard, begins: () => undefined }); run(0.4); assert.equal(b.done, false); guard.alive = false; run(0.1); assert.deepEqual([b.done, c.done], [true, true]);
  });
  test('whoever moves lips to a line is told when it begins', () => {
    const { g, s, run } = make(), ann: any = { position: V(0, 0, -3), alive: true, name: 'Ann', say() {} }, told: string[] = [], line = (t: string) => s.speak(t, { voice: 'woman', at: ann, begins: (secs: number) => told.push(`${t} ${secs > 0.3}`) }); const a = line('First.'), b = line('Second.'); assert.deepEqual(told, ['First. true']); run(a.seconds + 0.5); assert.deepEqual(told, ['First. true', 'Second. true']); assert.deepEqual(g.said, [], 'he writes the caption himself'); run(b.seconds + 0.1); assert.equal(b.done, true);
    const old = s.speak('Third.', { voice: 'woman', at: ann }), older = s.speak('Fourth.', { voice: 'woman', at: ann }); run(1 / 60); assert.ok(g.journal.at(-1).includes('Fourth.'), 'without begins nothing is delayed'); void old; void older;
  });
  test('lines can be named beforehand for the voice tool', () => { const { g, s, run } = make(); s.prepare('Trouble in turn one!', { voice: 'announcer_race', loud: true }); s.prepare('Pit this time.', { voice: 'man_gravel', radio: true }); run(0.5); assert.deepEqual(g.said, []); assert.deepEqual(s.wanted().lines.map((l) => [l.how, l.radio]), [['loud', 'booth'], ['calm', 'police']]); });
  test('steps are heard, far steps cost nothing', () => { const { s, run } = make(); s.contact('step', 'wood', V(0, 0, -2), 0.6); run(0.05); const close = s.level2; assert.ok(close > 35, `${close}`); run(2); s.contact('step', 'wood', V(0, 0, -300), 1); run(0.05); assert.ok(s.level2 < 20, `${s.level2}`); });
  test('engines are heard by rpm and load, and stop', () => { const { s, run } = make(), car = { position: V(0, 0.5, -10) }, m = s.engine('truck', car); m.rpm = 1500; m.load = 0.8; run(1); assert.ok(s.level2 > 60, `${s.level2}`); m.stop(); run(3); assert.ok(s.level2 < 40, `${s.level2}`); for (const k of Object.keys(ENGINE_NAMES)) assert.ok(ENGINES[ENGINE_NAMES[k]], k); });
  test('mistakes explain themselves', () => {
    const { s } = make(); assert.throws(() => s.speak('Hi there', { voice: 'man_gravle' }), /man_gravel/); assert.throws(() => s.speak('', { voice: 'man' }), /what is said/); assert.throws(() => s.speak('[whisper]', { voice: 'man' }), /stage direction/); assert.throws(() => s.speak('Hi', { voice: 'man', radio: 'polcie' as any }), /police/); assert.throws(() => s.speak('Hi', { voice: 'man', interrupt: true }), /over: true/); assert.throws(() => s.speak('Hi', { voice: 'man', at: [0, 1], over: true, interrupt: true }), /commentary booth/); assert.throws(() => s.engine('truk', { position: V(0, 0, 0) }), /truck/); assert.throws(() => s.engine('truck', undefined as any), /vehicle/); assert.throws(() => s.contact('stepp' as any, 'wood', V(0, 0, 0)), /step/); assert.throws(() => s.contact('step', 'woood' as any, V(0, 0, 0)), /wood/); assert.throws(() => s.play('bell', { volume: 2 } as any), /unknown option "volume"/);
  });
});

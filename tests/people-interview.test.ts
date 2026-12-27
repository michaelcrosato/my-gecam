// Two people before a camera: a microphone that goes to and fro, hands that stay down while people talk, a look at what is behind, a thing in the hand with something on it, and the station's sign.
import { load, play, type Play, V } from './seats-lab.ts'; // first of all: it reads the cars before the engine learns to decode sounds
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import * as THREE from 'three/webgpu';
import { decent } from '../engine/src/people/person.ts';
import { J } from '../engine/src/people/rig.ts';

before(load);
const wrap = (a: number): number => ((((a + 180) % 360) + 360) % 360) - 180, at = (o: THREE.Object3D): THREE.Vector3 => { o.updateWorldMatrix(true, false); return o.getWorldPosition(V(0, 0, 0)); };
/** A point of somebody's head: so far up and out in front of the joint. */
const head = (p: any, up: number, ahead: number): THREE.Vector3 => { const o = p.joint('head') as THREE.Object3D; o.updateWorldMatrix(true, false); return o.localToWorld(V(0, up, ahead)); }, mouth = (p: any) => head(p, -0.01, 0.1);
/** Where somebody's nose points, degrees. */
const nose = (p: any): number => { const o = p.joint('head') as THREE.Object3D; o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements; return (Math.atan2(e[8]!, -e[10]!) * 180) / Math.PI; };

describe('an interview', () => {
  const two = (o: object = {}, build: (g: any, a: any, b: any) => void = (_g, a, b) => a.interview(b), seed = 1): Promise<Play> => play({ controls: 'none', build(g: any) {
    const carol = g.people.add('woman_cardigan', { at: [-0.42, 1.08], facing: 21, name: 'Carol', holds: 'microphone', signed: true }), gene = g.people.add('man_denim_jacket', { at: [0, 0], facing: 200, name: 'Gene' }); g.cam.tripod([1, 3.5], gene); build(g, carol, gene); return { carol, gene };
  }, ...o }, { seed });
  const of = (p: Play) => { const { carol, gene } = (p.session as any).state, mic = carol.holding().getObjectByName('mic') as THREE.Object3D; return { carol, gene, hers: () => at(mic).distanceTo(mouth(carol)), his: () => at(mic).distanceTo(mouth(gene)) }; };
  test('she asks into it, holds it out to him, and takes it back for her next question', async () => {
    const p = await two(), { carol, gene, hers, his } = of(p), near = (who: 'her' | 'him', when: string) => { const [a, b] = [hers(), his()]; assert.ok(who === 'her' ? a < 0.2 && b > 0.8 : b < 0.64 && a > 0.33, `${when}: ${(a * 100).toFixed(0)} cm from her mouth, ${(b * 100).toFixed(0)} cm from his`); };
    p.go(1); near('her', 'before anybody has said a word'); carol.say('When did you first notice that it was gone?'); p.go(0.6); near('her', 'while she asks'); while (carol.talking) p.go(0.1); p.go(0.6); near('him', 'after the question');
    gene.say('Monday. I come out for the paper, and it is across the road.'); p.go(1); near('him', 'while he answers'); while (gene.talking) p.go(0.1); p.go(2); near('him', 'while everybody waits for more');
    carol.say('So you put it back.'); p.go(0.6); near('her', 'when she asks again'); while (carol.talking) p.go(0.1); p.go(0.6); near('him', 'and it is his once more'); carol.interview(null); p.go(0.8); near('her', 'the interview is over'); gene.say('Is that all?'); p.go(1); near('her', 'whatever he says');
    // A report that begins in the middle of it: the game holds it out itself, and her first word takes it back.
    carol.interview(gene); carol.aimAt(gene); p.go(1); near('him', 'the game has held it out'); carol.say('And you saw it move?'); p.go(0.6); near('her', 'at her first word');
  });
  test('close to him her elbow bends, and the microphone stops before his chin, wherever she stands', async () => {
    for (const d of [0.6, 0.75, 1.16]) {
      const p = await two({}, (_g, a, b) => { a.position.set(-0.36 * d, 0, 0.93 * d); a.interview(b); b.say('Monday. I come out for the paper, and it is across the road, standing on its head.'); }), { carol, his } = of(p); p.go(1.6);
      const [u, l, h] = ['rightUpperArm', 'rightLowerArm', 'rightHand'].map((n) => at(carol.joint(n))) as [THREE.Vector3, THREE.Vector3, THREE.Vector3], bend = (u.clone().sub(l).angleTo(h.clone().sub(l)) * 180) / Math.PI, cm = his() * 100;
      assert.ok(d > 1 ? bend > 140 : bend < 150 - (0.75 - d) * 100, `${d} m apart her elbow is at ${bend.toFixed(0)} degrees`); assert.ok(cm > 9 && cm < (d > 1 ? 64 : 34), `${d} m apart it is ${cm.toFixed(0)} cm from his mouth`);
    }
  });
  test('they look at each other, unless the game has given one of them something else to look at', async () => {
    const p = await two(), { carol, gene } = of(p); p.go(1.5); const to = (a: any, b: any) => Math.abs(wrap(nose(a) - p.run.world.heading(b.position, a.position))); assert.ok(to(gene, carol) < 25 && to(carol, gene) < 25, `${to(gene, carol)} ${to(carol, gene)}`);
    const q = await two({}, (g, a, b) => { b.lookAt([9, 1.2, 3]); a.interview(b); }), s = of(q); q.go(1.5); assert.ok(Math.abs(wrap(nose(s.gene) - q.run.world.heading([9, 3], s.gene.position))) < 35, 'he looks where he was told to');
  });
  test('and at the end she looks into the lens: at the height it has, and turns to it', async () => {
    const p = await two(), { carol } = of(p); p.go(1); carol.interview(null); carol.lookAt(p.run.cam); carol.say('On Sugar Run Road, Carol Dunn, Channel Six News.'); p.go(2.2); const eye = p.run.cam.position as THREE.Vector3, o = carol.joint('head') as THREE.Object3D; o.updateWorldMatrix(true, false); const to = o.worldToLocal(eye.clone()).sub(V(0, 0.08, 0)), yaw = Math.abs((Math.atan2(to.x, to.z) * 180) / Math.PI), up = (Math.atan2(to.y, Math.hypot(to.x, to.z)) * 180) / Math.PI;
    assert.ok(yaw < 25 && Math.abs(up) < 14, `${yaw.toFixed(0)} degrees beside it, ${up.toFixed(0)} above`); assert.ok(Math.abs(wrap(carol.heading - p.run.world.heading([eye.x, eye.z], carol.position))) < 70, 'as to somebody she talks to');
  });
  test('while she walks up to him she carries it, and whoever has none is told how to get one', async () => {
    const p = await two({}, (_g, a, b) => { a.position.set(-3, 0, 6); a.interview(b); b.say('What do you want from me?'); }), { carol, gene, hers, his } = of(p); p.go(1); assert.ok(hers() < 0.2, 'he is too far off'); const t = carol.goTo(gene, { near: 1.1 }); while (!t.done) p.go(0.1); p.go(0.8); assert.ok(hers() > 0.33, `${hers()}`);
    const q = await two({}, (_g, a, b) => { assert.throws(() => b.interview(a), /holds no microphone[^]*holds: 'microphone'/); assert.throws(() => a.interview(a), /himself/); }); q.go(0.1);
  });
  test('`ready = 1` holds it out, as the help says of everything one carries; `aimAt` holds it to somebody\'s mouth', async () => {
    const p = await two({}, () => {}), { carol, gene, hers, his } = of(p); p.go(0.5); assert.ok(hers() < 0.2); carol.ready = 1; p.go(0.8); assert.ok(hers() > 0.28, `${hers()} m from her own mouth`); carol.ready = 0; carol.aimAt(gene); p.go(0.8); assert.ok(hers() > 0.33 && his() < 0.64, `${hers()} ${his()}`);
    const mic = at(carol.holding().getObjectByName('mic')), high = mouth(gene).y; assert.ok(Math.abs(mic.y - high) < 0.15, `${mic.y.toFixed(2)} m high, and his mouth is at ${high.toFixed(2)}`); assert.ok(Math.abs(wrap(p.run.world.heading([mic.x, mic.z], carol.position) - p.run.world.heading(gene.position, carol.position))) < 25, 'towards him');
  });
});

describe('nobody wipes his face while people talk with him', () => {
  const TIPS = ['leftIndexDistal', 'rightIndexDistal', 'leftMiddleDistal', 'rightMiddleDistal', 'leftThumbDistal', 'rightThumbDistal'] as const;
  const reach = (p: any): number => { const face = head(p, 0.05, 0.03); let d = 9; for (const n of TIPS) d = Math.min(d, p.body.jointAt(J[n], V(0, 0, 0)).distanceTo(face)); return d; };
  const LINES = ['Well, yeah. I figured kids.', 'And you saw it move?', 'Dug it in deep. Next morning it is out past the gate.', 'What does your wife say?', 'She thinks it is me.', 'In the truck. All night.'];
  for (const [ids, moods] of [[['man_denim_jacket', 'woman_cardigan'], ['tired', 'calm']], [['woman_long_hair', 'man_denim_jacket'], ['sad', 'angry']]] as const) test(`${moods.join(' and ')}: a minute and a half with pauses, eight times over`, async () => {
    const seen: string[] = [];
    for (let seed = 1; seed <= 8; seed++) {
      const p = await play({ controls: 'none', build(g: any) { const a = g.people.add(ids[0], { at: [0, 0], facing: 200, mood: moods[0], signed: true }), b = g.people.add(ids[1], { at: [-0.42, 1.08], facing: 20, mood: moods[1], signed: true }); a.lookAt(b); b.lookAt(a); g.cam.tripod([1, 3.5], a); return { a, b }; } }, { seed }), { a, b } = (p.session as any).state;
      let n = seed, quiet = 1, late = 0; p.go(90, (t) => { if (!a.talking && !b.talking && (quiet -= 1 / 60) <= 0) { (n % 2 ? b : a).say(LINES[n % LINES.length]!); n++; quiet = [0.3, 0.6, 1.2, 2.4][n % 4]!; } if (Math.round(t * 60) % 6) return; for (const q of [a, b]) { const d = reach(q); if (d < 0.17 && t > 1.5 && t - late > 1) { late = t; seen.push(`world ${seed}, ${t.toFixed(1)} s: ${q.id}, ${(d * 100).toFixed(0)} cm`); } } });
    }
    assert.deepEqual(seen, []);
  });
  test('left alone they do it as before', async () => {
    let n = 0; for (let seed = 1; seed <= 6; seed++) { const p = await play({ controls: 'none', build(g: any) { const a = g.people.add('man_denim_jacket', { at: [0, 0], facing: 200 }); g.cam.tripod([1, 3.5], a); return { a }; } }, { seed }), { a } = (p.session as any).state; let was = false; p.go(90, (t) => { if (Math.round(t * 60) % 6) return; const on = reach(a) < 0.17; if (on && !was) n++; was = on; }); } assert.ok(n >= 4, `${n} times in nine minutes`);
  });
  test('a line begins where the recording of a talk has no hand before the mouth, and nowhere else than drawn where there is none', () => {
    const sad = { name: 'f_gestic_talk_sad_01', seconds: 12 }; for (let t = 0.3; t < 11; t += 0.37) { const from = decent(sad, t, 1.6)!; assert.ok(from >= 0 && from < 12 && ![[1.6, 2.4], [3.3, 3.7], [6, 7.1], [8.6, 9.3]].some(([a, b]) => from < b! && from + 1.6 > a!), `${t}: ${from}`); }
    assert.equal(decent({ name: 'm_gestic_talk_neutral_01', seconds: 14 }, 3.3, 5), 3.3); assert.equal(decent(sad, 9.7, 1.5), 9.7); assert.equal(decent(sad, 3, 4), null, 'four seconds without one it does not have');
  });
});

describe('lookAt', () => {
  const START = 200, turn = async (what: 'thing' | 'person' | 'place', off: number, says: boolean): Promise<{ way: number; most: number; off: number }> => {
    const p = await play({ controls: 'none', build(g: any) {
      const a = ((START + off) * Math.PI) / 180, P = [Math.sin(a) * 6, 1.1, -Math.cos(a) * 6], man = g.people.add('man_denim_jacket', { at: [0, 0], facing: START }), her = g.people.add('woman_cardigan', { at: [-0.42, 1.08], facing: 20 }), box = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3)); g.cam.tripod([1, 3.5], man); man.lookAt(her);
      return { man, her, to: what === 'place' ? P : what === 'person' ? g.people.add('woman_long_hair', { at: [P[0], P[2]], facing: START + off + 180 }) : g.world.add(box, { at: P, solid: false }) };
    } }), { man, to } = (p.session as any).state; p.go(1); let was = man.heading, way = 0, most = 0; man.lookAt(to); const count = (s: number) => p.go(s, () => { way += wrap(man.heading - was); was = man.heading; most = Math.max(most, Math.abs(wrap(man.heading - START))); });
    count(2.5); if (says) { man.say('There it is again, I tell you.'); count(2); } return { way, most, off: Math.abs(wrap(nose(man) - (START + off))) };
  };
  test('what is behind him he turns to by the short way, no further than he must, and then he sees it', async () => {
    for (const what of ['thing', 'person', 'place'] as const) for (const off of [125, 150, 175, -175, -150, -125]) { const r = await turn(what, off, false); assert.ok(Math.sign(r.way) === Math.sign(off) && Math.abs(r.way - Math.sign(r.way) * r.most) < 3, `${what} at ${off}: turned by ${r.way.toFixed(0)}`); assert.ok(r.most > Math.abs(off) - 85 && r.most < Math.abs(off) - 50, `${what} at ${off}: his feet turned by ${r.most.toFixed(0)}`); assert.ok(r.off < 30, `${what} at ${off}: looks ${r.off.toFixed(0)} beside it`); }
  });
  test('what is beside him he sees over his shoulder, and a thing does not make him turn his back on whom he talks to', async () => {
    for (const off of [60, 100, -100]) for (const what of ['thing', 'place'] as const) { const r = await turn(what, off, what === 'thing'); assert.ok(r.most < 2, `${what} at ${off}: his feet turned by ${r.most.toFixed(0)}`); if (what === 'place') assert.ok(r.off < 35, `${off}: looks ${r.off.toFixed(0)} beside it`); }
    const far = await turn('thing', 150, true); assert.ok(far.most < 100, `turned by ${far.most.toFixed(0)}: his back to her`); assert.ok((await turn('person', 100, true)).most > 85, 'to somebody he talks to he turns altogether');
  });
  test('an order to stand in a certain way outlasts an older one to look somewhere, and what he does by himself is no order', async () => {
    const p = await play({ controls: 'none', build(g: any) { const man = g.people.add('man_denim_jacket', { at: [0, 0], facing: 0 }), her = g.people.add('woman_cardigan', { at: [0, -1.2], facing: 180 }); g.cam.tripod([1, 3.5], man); return { man, her }; } }), { man, her } = (p.session as any).state, at = (h: number) => Math.abs(wrap(man.heading - h));
    man.lookAt([0, 1.4, 6]); const t = man.face(0); p.go(2.5); assert.ok(t.done && at(0) < 5, `stands at ${man.heading.toFixed(0)}`); man.lookAt([0, 1.4, 6]); p.go(2.5); assert.ok(at(180) < 80, `told again he turns: ${man.heading.toFixed(0)}`); man.heading = 0; p.go(2.5); assert.ok(at(0) < 5, 'nor when the game has put him that way');
    man.lookAt(her); man.pointAt([0, 1, 9], { seconds: 1 }); p.go(1); assert.ok(at(180) < 40, 'he points behind him'); p.go(3); assert.ok(at(0) < 80, `and turns back to her: ${man.heading.toFixed(0)}`);
  });
  test('who has something to look at does not look about, and not to the other side of it', async () => {
    for (let seed = 1; seed <= 5; seed++) for (const off of [95, -95]) {
      const p = await play({ controls: 'none', build(g: any) { const a = (off * Math.PI) / 180, man = g.people.add('man_denim_jacket', { at: [0, 0], facing: 0 }); man.lookAt([Math.sin(a) * 6, 1.4, -Math.cos(a) * 6]); g.cam.tripod([1, 3.5], man); return { man }; } }, { seed }), { man } = (p.session as any).state; let wrong = 0; p.go(40, (t) => { if (t > 1.5 && Math.sign(wrap(nose(man))) !== Math.sign(off)) wrong++; }); assert.ok(wrong < 6, `world ${seed}, ${off}: ${(wrong / 60).toFixed(1)} s to the other side`);
    }
  });
});

describe('what a hand holds', () => {
  test('has its origin in its middle, so that what is added to it sits on it, and hangs in the hand as it did', async () => {
    for (const id of ['microphone', 'torch', 'torch_old', 'camcorder', 'radio', 'crowbar', 'bat', 'extinguisher', 'pistol']) {
      const p = await play({ controls: 'none', build(g: any) { const a = g.people.add('man_denim_jacket', { at: [0, 0], facing: 180, holds: id }); g.cam.tripod([1, 3.5], a); return { a }; } }), { a } = (p.session as any).state, thing = a.holding() as THREE.Object3D, own = new THREE.Box3().setFromObject(thing), size = own.getSize(V(0, 0, 0)); p.go(0.5); thing.updateWorldMatrix(true, true);
      const knob = new THREE.Object3D(); thing.add(knob); const off = at(knob).distanceTo(new THREE.Box3().setFromObject(thing).getCenter(V(0, 0, 0))); assert.ok(off < 0.02 + size.length() * 0.06, `${id}: what is added to it lies ${(off * 100).toFixed(1)} cm beside its middle`);
      const grip = thing.getObjectByName('grip'); if (grip) assert.ok(at(grip).distanceTo(at(a.joint('rightHand'))) < 0.13, `${id}: ${(at(grip).distanceTo(at(a.joint('rightHand'))) * 100).toFixed(0)} cm from the hand to its grip`);
    }
  });
});

describe('the station', () => {
  /** What is written on canvases while `fn` runs: Node has none. */
  const written = async (fn: () => Promise<void>): Promise<string[]> => {
    const all: string[] = [], g = globalThis as any, was = g.OffscreenCanvas; g.OffscreenCanvas = class { width: number; height: number; constructor(w: number, h: number) { this.width = w; this.height = h; } getContext() { return new Proxy({}, { get: (_t, k) => (k === 'fillText' ? (t: string) => void all.push(t) : k === 'measureText' ? (t: string) => ({ width: t.length * 40 }) : () => {}), set: () => true }); } };
    try { await fn(); } finally { if (was) g.OffscreenCanvas = was; else delete g.OffscreenCanvas; } return all;
  };
  const signs = (o: THREE.Object3D): THREE.Mesh[] => { const l: THREE.Mesh[] = []; o.traverse((m) => { if (m.name === 'station sign') l.push(m as THREE.Mesh); }); return l; };
  test('has its number on the cube of its microphone, in a reporter\'s hand, on a table and in the player\'s own', async () => {
    const said = await written(async () => {
      const p = await play({ station: '6', controls: 'none', build(g: any) { const a = g.people.add('woman_cardigan', { at: [0, 0], facing: 180, holds: 'microphone' }); g.cam.tripod([1, 3.5], a); return { a, b: g.props.add('microphone', { at: [2, 1, 0] }) }; } }), { a, b } = (p.session as any).state; p.go(0.2);
      for (const o of [a.holding(), b] as THREE.Object3D[]) { const [sign, more] = signs(o); assert.ok(sign && !more); assert.equal(((sign.parent as THREE.Mesh).material as { name: string }).name, 'flag'); const box = new THREE.Box3().setFromObject(sign), blank = (sign.parent as THREE.Mesh).geometry.boundingBox!; assert.ok(box.getSize(V(0, 0, 0)).length() > 0.09 && sign.position.distanceTo(blank.getCenter(V(0, 0, 0))) < 1e-6, 'it covers the blank one'); }
      const q = await play({ station: 'KDRZ', build(g: any) { g.player.walk({ at: [0, 0] }); g.weapons.give('microphone'); return {}; } }); q.go(0.2); assert.equal(signs((q.run.weapons as any).things.get('microphone').object).length, 1);
    });
    assert.deepEqual(said, ['6', 'KDRZ'], 'printed once for every run');
  });
  test('a game without one has a blank cube', async () => { const said = await written(async () => { const p = await play({ controls: 'none', build(g: any) { const a = g.people.add('woman_cardigan', { at: [0, 0], holds: 'microphone' }); g.cam.tripod([1, 3.5], a); return { a }; } }); assert.equal(signs((p.session as any).state.a.holding()).length, 0); }); assert.deepEqual(said, []); });
});

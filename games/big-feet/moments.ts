import { type Challenge, type Game, type Pad, THREE } from 'gecam';

/**
 * What 52in1 opens straight into: single scenes of the report, each with one thing to do. `s` is what build() of game.ts gives back; `scene` keeps the programme from running.
 */
type All = Record<string, Challenge<any>>;
type XZ = [number, number];
/** How bright the lamp on the camera is in the evening: at 1 every trunk he passes is a white wall. */
export const LAMP = 0.65;
/** How many people watch when the report begins. */
export const START = 320;
const flat = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);

/** Stands where the line from the lens to him goes through: the lens looks north, so east is on the right. */
export function covers(g: Game, s: any, pad: Pad, me: any): void {
  const lens = g.cam.position, f = s.foot.position, d = me.position, k = (d.z - lens.z) / (f.z - lens.z), x = lens.x + (f.x - lens.x) * k - d.x;
  if (Math.abs(x) > (g.demo ? 0.2 : 0.08)) pad.vector('move', Math.max(-1, Math.min(1, x * (g.demo ? 2 : 4))), 0);      // on the title he is a little late, or there would be nothing to laugh at
}
/** The goal in the picture, with the button in it, instead of the goal first and the button afterwards. */
const told = (g: Game, text: string, seconds: number) => g.after(0, () => { g.ui.goal(null); g.ui.tell(text, { seconds }); });
/** Somebody walks past behind Dale's back, from one side to the other, and is gone. */
function* passes(g: Game, who: any, from: XZ, to: XZ, speed: number): Generator<any, any, any> {
  who.position.copy(g.world.point(from)); who.face(to); who.object.visible = true; yield who.goTo(to, { speed });
}

export const moments: All = {
  /** The oldest joke of the programme. Sometimes it is only Norm. */
  'behind-you': {
    kind: 'moment', seconds: 13, verb: 'catch', goal: 'Bigfoot walks past behind you. Shout when he does', label: 'seconds of Bigfoot', target: 1.5, args: { scene: 'behind' },
    set(g, s) {
      s.open([0, -15], 180, { clock: '14:20' }); g.cam.cut(() => g.cam.tripod([0.5, -11.7], s.dale)); s.foot.object.visible = false;
      const way = g.rng.chance(0.5) ? 1 : -1, first = g.rng.chance(0.5), z = -24.5; if (first) s.norm.position.copy(g.world.point([-13 * way, z + 1.5]));
      told(g, 'Bigfoot walks past behind you. Press {decoy} when he does.', 7);
      g.run(function* () {
        yield 0.4; s.dale.say("Today? No. It's very quiet today."); if (first) { g.run(() => passes(g, s.norm, [-13 * way, z + 1.5], [15 * way, z + 1], 3.2)); yield g.rng.range(3.4, 4.4); } else yield g.rng.range(1.6, 3.2);
        s.walks = true; g.run(function* () { yield () => s.called; s.foot.lookAt(g.cam.position.clone()); s.foot.act('wave'); yield 0.35; g.cam.zoom(2.4); });
        yield* passes(g, s.foot, [-14 * way, z], [15 * way, z], 3.1); s.walks = false; s.foot.object.visible = false; s.gone = true;
      });
    },
    watch: (_g, s) => ({ score: Math.min(1.5, s.footage), lost: !s.called && (s.gone || s.trust < 0.9) }),
    autopilot(_g, s, pad) { if (s.apeInShot > 0.2 && !s.called) pad.press('decoy'); },
  },

  /** He is shy, and he is quick. */
  'step-aside': {
    kind: 'moment', seconds: 12, verb: 'dodge', goal: 'Bigfoot hides behind you. Step aside so they see him', label: 'seconds of Bigfoot', target: 5, args: { scene: 'aside' },
    set(g, s) {
      const { foot } = s, z = -24.6; s.open([0, -15], 180, { clock: '14:20' }); s.steps = 0; s.reach = 1.4; g.cam.cut(() => g.cam.tripod([0, -11.7], [0, 1.3, -16])); foot.position.copy(g.world.point([0.9, z])); foot.object.visible = true; foot.face(g.cam.position.clone());
      g.run(function* () { yield 0.3; yield s.dale.say('Not a thing. Go home, everybody. Drive safe.'); g.ui.goal(null); });       // he needs the whole width
      let to: any = null; g.every(0.12, () => {                                  // he runs to where nobody can see him: behind whoever stands before the lens
        const lens = g.cam.position, d = s.dale.position, k = (z - lens.z) / (d.z - lens.z), x = lens.x + (d.x - lens.x) * k, off = x - foot.position.x;
        if (Math.abs(off) > 0.7 && (to === null || Math.abs(to - x) > 0.5)) { to = x; foot.goTo([x, z], { speed: 4.7 }); } else if (Math.abs(off) < 0.3 && to !== null) { to = null; foot.stop(); foot.face(g.cam.position.clone()); }
      });
    },
    watch: (_g, s) => Math.min(5, s.footage),
    autopilot(_g, s, pad) { const x = s.dale.position.x; s.way ??= -1; if (x * s.way > 1.3 && s.showing < 0.5) s.way = -s.way; pad.vector('move', s.way, 0); },
  },

  /** The crew films a woodpile, and his own camera films him. */
  'wooden-foot': {
    kind: 'moment', seconds: 10, verb: 'sneak', goal: 'Make them look away, then press the wooden foot', label: 'per cent of a footprint', target: 100, args: { scene: 'foot' },
    set(g, s) {
      s.foot.object.visible = false; s.mud([-5.5, -23.6]); s.open([-4.9, -22.6], 330, { distance: 3.4, clock: '14:20' });
      told(g, 'Press {decoy} and they look away. Then hold {interact}.', 6);
    },
    watch: (_g, s) => ({ score: Math.floor(s.print * 100), lost: s.strikes > 0 }),
    autopilot(g, s, pad) { if (g.time < 0.6) return; if (s.trust > 0.9) return void pad.press('decoy'); if (s.print < 1 ? s.lost > 0.15 || s.stamping.size : s.seen && s.score > 0.3 && g.time > 7) pad.set('interact', true); },      // and then he finds it, on the title
  },

  /** Norm counts his gnomes, and looks round after every few. */
  gary: {
    kind: 'moment', seconds: 15, verb: 'sneak', goal: 'Take the gnome. Freeze when Norm looks', label: 'metres', target: 5, args: { scene: 'gary' },
    set(g, s) {
      const { norm, dale } = s, stands: XZ = [2.5, -13], gary: XZ = [1.3, -13.5], from: XZ = [-5.3, -13.4];
      s.foot.object.visible = false; s.open(from, 90, { clock: '15:20' }); s.act = 2; g.cam.cut(() => g.cam.tripod([-1.3, -21.4], [-1.15, 1.5, -13])); g.cam.exposure = 0.2;
      norm.stop(); norm.position.copy(g.world.point(stands)); norm.heading = 90; norm.lookAt(null);
      for (let i = 0; i < 10; i++) g.props.add('garden_gnome', { at: [stands[0] + 1.3 + (i % 2) * 0.35, stands[1] - 1.6 + i * 0.36], facing: 270 });
      const thing = g.props.add('garden_gnome', { at: gary, facing: 270 }); s.far = flat(dale.position, thing.position); s.gary = s.mark = thing;
      g.player.usable(thing, { label: 'Take the gnome', reach: 1.25, when: () => !s.taken, use() { s.taken = true; s.mark = null; g.world.remove(thing); dale.hold('garden_gnome'); dale.say('This is Gary. Gary is the bait.'); } });
      const COUNT = g.rng.shuffle([() => norm.say('One. Two. Three.'), () => norm.say('Four, five, six.'), () => norm.say('Seven. Eight.'), () => norm.say('Nine. Ten.')]);
      g.run(function* () {
        for (let i = 0; !s.taken && !s.nabbed; i++) {
          const line = COUNT[i % 4]!(), until = g.time + g.rng.range(1.1, 2.4); yield () => line.done || g.time > until || s.startled;      // he does not always wait for the end of the row, and he hears whoever runs
          norm.face(dale); norm.lookAt(dale); yield s.startled ? 0.2 : 0.42; s.startled = false; s.looks = g.time; yield g.rng.range(0.9, 1.4); s.looks = null; norm.lookAt(null); norm.face(90); yield 0.15;
        }
      });
      g.after(5, () => g.ui.goal(null));
      g.every(1 / 30, () => { if (dale.speed > 2.7 && !s.looks) s.startled = true; if (s.looks && g.time > s.looks + 0.12 && dale.speed > 0.45 && !s.taken && !s.nabbed) { s.nabbed = true; s.crow = false; g.player.frozen = true; g.input.rumble({ strong: 0.7, seconds: 0.25 }); norm.say("They're fourteen ninety-five."); } else { const crow = !!s.looks && !s.nabbed && dale.speed < 0.3; if (crow && !s.crow) dale.face(g.cam.position.clone()); s.crow = crow; } });
    },
    watch: (_g, s) => (s.taken ? 5 : { score: Math.max(0, Math.min(4.9, s.far - flat(s.gary.position, s.dale.position))), lost: !!s.nabbed }),
    autopilot(_g, s, pad) { if (s.looks || s.norm.heading < 78 || s.norm.heading > 102) return; if (pad.walkTo(s.gary, { near: 1 })) pad.press('interact'); },
  },

  /** The report is about Norm for once. */
  'norms-picture': {
    kind: 'moment', seconds: 10, verb: 'reach', goal: 'They film Norm. Run into his picture and wave', label: 'metres', target: 16, args: { scene: 'norm' },
    set(g, s) {
      const { norm, dale } = s, side = g.rng.chance(0.5) ? 1 : -1, at: XZ = [-0.95 * side, -12.4], from: XZ = [3.2 * side, -28.6];
      for (const [x, z, f] of [[-3.2, -19.2, 20], [-3.6, -17.9, 100], [-4.6, -18.9, 60]] as const) g.props.add('hay_bale', { at: [x * side, z], facing: f });
      s.foot.object.visible = false; s.open(from, 180, { clock: '14:40' }); norm.stop(); norm.position.copy(g.world.point(at)); norm.heading = 180; g.cam.cut(() => g.cam.tripod([0, -9.5], [0.15 * side, 1.15, -20])); norm.lookAt([0, 1.5, -9.5]);
      s.far = flat(dale.position, norm.position); s.hamIndex = 0; told(g, 'They film Norm. Run into his picture and press {ham}.', 6);
      g.run(function* () { yield 0.5; yield norm.say("I've seen strange things in this yard. Most of them were Dale."); yield 0.6; yield norm.say("Dale is my best customer. He's never bought anything."); });
    },
    watch(g, s) { const near = flat(s.dale.position, s.norm.position); if (s.joked && s.sees.get(s.dale) && near < 4.4) return 16; return Math.max(0, Math.min(15, Math.floor(((s.far - near) / (s.far - 2)) * 15))); },
    autopilot(g, s, pad) { const n = s.norm.position, side = s.dale.position.x > n.x ? 1.5 : -1.5; if (pad.walkTo([n.x + side, n.z - 0.7], { near: 0.6, run: true }) && s.sees.get(s.dale)) pad.press('ham'); },
  },

  /** The end of the story, or how it might have ended. */
  'just-trees': {
    kind: 'moment', seconds: 12, verb: 'block', goal: 'You are live. Stand in front of him: nobody may see him', lasts: true, args: { scene: 'live' },
    set(g, s) {
      s.open([2, -66], 180); s.minutes = 19 * 60; g.sky.time = '18:50'; g.sky.moonlight = 24; g.sound.ambience('forest_night'); g.cam.lamp = true; const { lamp } = s.den(); s.act = 3; s.finale = true;
      g.cam.cut(() => s.goLive(lamp));
      g.run(function* () { yield 0.9; g.run(() => s.potters(14)); yield 3; g.ui.goal(null); });
      g.run(function* () { yield 0.5; yield s.dale.say("Good evening. There's nothing out here. Just trees."); yield g.sound.speak('Nothing at all?', { voice: 'woman_reporter', name: 'Debbie' }); yield s.dale.say('Not a thing. Go home, everybody. Drive safe.'); });
    },
    watch: (_g, s) => ({ score: 0, lost: s.out > 3.2 || s.tells }),
    autopilot: (g, s, pad) => covers(g, s, pad, s.dale),
  },

  /** It is dark, something chews, and everybody hopes. */
  apples: {
    kind: 'moment', seconds: 13, verb: 'catch', goal: 'Something is eating the apples. Catch it', label: 'metres', target: 24, args: { scene: 'apples' },
    set(g, s) {
      const { norm, dale } = s, at: XZ = [18.4, -47.4], from: XZ = [-4.4, -37];
      s.foot.object.visible = false; s.open(from, 105, { side: 'behind', distance: 3.4 }); s.minutes = 18 * 60 + 41; g.sky.time = '18:36'; g.sky.moonlight = 24; g.sound.ambience('forest_night'); g.cam.lamp = true; g.cam.lampObject.level = LAMP; g.player.torch = { on: true, battery: 1, drain: 0 }; s.act = 3;
      const bucket = g.props.add('bucket_bait', { at: [19, -47] }); norm.position.copy(g.world.point(at)); norm.stop(); norm.heading = 80; norm.act('crouch_talk', { loop: true });
      s.far = flat(dale.position, norm.position); s.alarm = { point: norm.position.clone() }; s.bucket = bucket; g.sound.play('impact_metal', { at: bucket, gain: 1.4 }); g.every(2.2, () => { if (!s.found) g.sound.play(g.rng.pick(['twig_snap', 'impact_metal']), { at: bucket, gain: 1.1 }); });
    },
    watch(g, s) {
      const near = flat(s.dale.position, s.norm.position); if (near < 3.4 && !s.found) { s.found = true; s.busy = true; g.ui.goal(null); s.pair(s.dale, s.norm, s.bucket.position); s.dale.aimAt(s.bucket); s.lit(false); g.run(function* () { yield s.dale.say("Nobody move! It's him!", { loud: true }); s.norm.stop(); s.norm.face(s.dale); yield 0.5; yield s.norm.say("They're good apples, Dale."); }); } return s.found ? 24 : Math.max(0, Math.min(23, Math.floor(((s.far - near) / (s.far - 3.4)) * 24))); },
    autopilot(_g, s, pad) { pad.walkTo(s.alarm.point, { near: 2.6, run: true }); },
  },

  // ---- longer ones: acts of the programme, without the interviews before them
  'three-signs': {
    kind: 'short', verb: 'find', goal: 'Find three signs of Bigfoot and show them to the camera', label: 'signs', target: 3, args: { act: '1' },
    watch: (_g, s) => Math.min(3, s.told),
  },
  'more-viewers': {
    kind: 'short', seconds: 120, most: true, verb: 'score', goal: 'Win as many new viewers as you can in two minutes', label: 'new viewers', target: 120, args: { act: '1' },
    watch: (_g, s) => Math.max(0, Math.round(s.viewers - START)),
  },
  'three-traps': {
    kind: 'medium', verb: 'build', goal: 'Carry the three baits to the three hollows in the wood', label: 'traps', target: 3, skip: 0.5, args: { act: '2' }, from: { act: 2, proof: 36, viewers: 360, trust: 1, strikes: 0 },
    watch: (_g, s) => Math.min(3, s.told),
  },
  'the-evening': {
    kind: 'medium', verb: 'find', goal: 'Look into every noise, and find the eleven gnomes', label: 'discoveries', target: 4, skip: 0.5, args: { act: '3' }, from: { act: 3, proof: 82, viewers: 420, trust: 1, strikes: 0 },
    watch: (_g, s) => (s.ring ? 4 : Math.min(3, s.checked)),
  },
  'the-report': {
    kind: 'long', verb: 'score', goal: 'Get PROOF to 100% before seven, and keep them watching', label: 'per cent of proof', target: 100, args: { act: '1' },
    watch: (_g, s) => Math.floor(s.proof),
  },
};

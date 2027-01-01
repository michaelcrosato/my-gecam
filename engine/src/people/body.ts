import { Bone, Box3, type BufferGeometry, DetachedBindMode, Group, Matrix4, Object3D, Quaternion, Skeleton, SkinnedMesh, Vector3 } from 'three/webgpu';
import type { Mood } from '../contract.ts';
import type { Random } from '../core/random.ts';
import { type Closed, FINGERS, type HandSkin, JOINTS as PHALANGES, THUMB } from '../vehicles/grip.ts';
import type { Clip } from './clips.ts';
import { elbowOut, elbowRoom } from './elbows.ts';
import { Face } from './face.ts';
import { Gait } from './gait.ts';
import { Stoop } from './level.ts';
import { clearance, flatness, level, resting, settle } from './lie.ts';
import { grimace } from './grimace.ts';
import { eyesOf, FACE, GARMENTS, type Prototype, secret, SOLID, standIn, TIPS } from './load.ts';
import { ALL, inOnePiece, LATE, TIP } from './blobs.ts';
import { Blobs } from '../render/blobs.ts';
import { blobLooks, dress, type Dye, faceLook, forRays, type Near, PLAIN, toneOf, worn } from './look.ts';
import { palmOf } from './palm.ts';
import { keepOut } from './skin.ts';
import { addMirrored, Stance } from './stance.ts';
import { SMALL } from './small.ts';
import { axisAngle, axisOf, BELOW, between, euler, J, JOINTS, N, PARENT, qmul, Skeleton80 } from './rig.ts';

const RAD = Math.PI / 180, SIDES = ['left', 'right'] as const;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)), ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt), smooth = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const angle = (a: number) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

/** Bone matrices that this part of the engine works out itself; three only uploads them. */
class Bones extends Skeleton {
  readonly now = new Float32Array(N * 16);
  /** As of the last picture: what the shutter blurs from. */
  readonly last = new Float32Array(N * 16);
  readonly shown = new Float32Array(N * 16);
  override update(): void {
    this.previousBoneMatrices?.set(this.last); // also right for somebody who has just walked into the picture
    this.boneMatrices!.set(this.shown);
    if (this.boneTexture) this.boneTexture.needsUpdate = true;
  }
}

/** Which joints a layer moves, 0..1. */
const mask = (f: (n: string) => number) => Float32Array.from(JOINTS, f);
export const UPPER = mask((n) => (/Leg|Foot|Toes|hips/.test(n) ? 0 : n === 'spine' ? 0.35 : n === 'chest' ? 0.7 : 1));
export const ARMS = mask((n) => (/Shoulder|Arm|Hand|Thumb|Index|Middle|Ring|Little/.test(n) ? 1 : n === 'upperChest' ? 0.4 : 0));
export const HEAD = mask((n) => (/neck|head|jaw|Eye/.test(n) ? 1 : 0));
export const WHOLE = mask(() => 1);

export interface Layer { /** Counts the movements this body has begun. */ id: number; clip: Clip; t: number; w: number; to: number; fade: number; speed: number; loop: boolean; mask: Float32Array | null; /** Keeps the last pose when it is over. */ hold: boolean; done: boolean; from: number; until: number; /** Left for right. */ mirror?: boolean; /** Metres to his left and ahead that his hips are nearer to his middle than recorded: he has gone there himself. */ aside?: readonly [number, number] }
/** A recording that was cut out of a longer one does not end as it began: for so many seconds its end goes over into its beginning. */
export const overlap = (l: Layer): number => (l.loop && (l.clip.cut || !l.clip.loop) ? Math.min(0.8, (l.until - l.from) / 3) : 0);
/** How far its end has gone over into its beginning by now, 0..1. */
export const joined = (l: Layer): number => { const o = overlap(l); return o ? smooth((l.t - l.until + o) / o) : 0; };
/** Something in the hands, and how it is carried. */
export interface Held { object: Object3D; kind: string; hand: 'left' | 'right'; grip: Matrix4; grip2: Matrix4 | null; /** Of a box in both arms: how wide, high and deep it is. */ size?: Vector3; /** A box on the palm of one hand. */ palmed?: boolean; /** How the hand closes round it, and the other one, as it was worked out for them (props/fit.ts). */ closed?: Closed; closed2?: Closed; /** Its own way of being carried by somebody who only stands or walks; `floor`: so high over the ground he has it who stands it there; `eyes`: seen from between his eyes, not from his chest. */ carry?: Carry & { floor?: number; eyes?: boolean } }
export interface GroundPoint { y: number; nx: number; ny: number; nz: number }

/** How an item's own axes (+Z business end, +Y thumb side) lie in the hand, in the axes of the right hand's joint. */
const SOCKET: Record<string, [z: number[], y: number[], at: number[]]> = {
  gun: [[-0.948, 0.259, -0.185], [-0.202, -0.042, 0.978], [-0.085, -0.034, 0.012]],
  tube: [[-0.55, 0.05, 0.83], [-0.83, 0.1, -0.55], [-0.085, -0.036, 0.004]], // torch, club, microphone: lies across the palm, out at the thumb
  flat: [[-1, 0, 0], [0, 0, 1], [-0.085, -0.036, 0.006]],
  hang: [[0, 0, 1], [1, 0, 0], [-0.085, -0.036, 0.006]], // suitcase, bucket, bag: hangs from the fingers
  box: [[-0.902, 0.192, 0.386], [0.251, -0.495, 0.832], [-0.085, -0.036, 0.006]], // one of two hands at the sides of a box and a little under it, the fingers forward
  pen: [[-0.74, -0.58, 0.34], [0.1, 0.4, 0.91], [-0.148, -0.042, 0.022]], // between thumb and first fingers, its point ahead of them
  smoke: [[-0.12, 0.97, 0.18], [0.1, -0.15, 1], [-0.128, -0.014, 0.0125]], // between the first two fingers, its far end out at the back of the hand
  stick: [[-0.12, 0.05, 0.99], [0, 1, -0.05], [-0.085, -0.036, 0.004]], // the hand on top of a handle that points forward
  edge: [[-0.99, 0.05, 0.1], [0.05, 0.1, 0.99], [-0.12, -0.03, 0.012]], // the rim of a sheet between thumb and fingers
  palm: [[0, 0, 1], [0, 1, 0], [-0.079, -0.035, -0.004]], // the hand itself, seen from where vehicles/grip.ts lays a bar across it: there it stays on it, whatever the size of the body
};
const SOCKET_OF: Record<string, string> = { cup: 'flat', pistol: 'gun', long: 'gun', torch: 'tube', mic: 'tube', club: 'tube', radio: 'flat', camera: 'flat', ball: 'flat', carry: 'hang', palm: 'palm', box: 'box', pole: 'tube', push: 'tube', umbrella: 'tube', stick: 'stick', pen: 'pen', sheet: 'edge', smoke: 'smoke' };
function socket(kind: string, side: 'left' | 'right'): Matrix4 {
  const [z, y, at] = SOCKET[SOCKET_OF[kind] ?? 'flat'], f = side === 'left' ? -1 : 1, Z = [z[0] * f, z[1], z[2]], Y = [y[0] * f, y[1], y[2]], l = Math.hypot(...Z);
  for (let i = 0; i < 3; i++) Z[i] /= l;
  const X = [Y[1] * Z[2] - Y[2] * Z[1], Y[2] * Z[0] - Y[0] * Z[2], Y[0] * Z[1] - Y[1] * Z[0]], k = Math.hypot(...X); for (let i = 0; i < 3; i++) X[i] /= k;
  Y[0] = Z[1] * X[2] - Z[2] * X[1]; Y[1] = Z[2] * X[0] - Z[0] * X[2]; Y[2] = Z[0] * X[1] - Z[1] * X[0];
  return new Matrix4().set(X[0], Y[0], Z[0], at[0] * f, X[1], Y[1], Z[1], at[1], X[2], Y[2], Z[2], at[2], 0, 0, 0, 1);
}
/** Curl of the fingers around a thing, degrees per joint (near, middle, far; the index finger apart). */
const CURL: Record<string, [number, number, number, number, number, number]> = { gun: [62, 75, 45, 30, 50, 22], tube: [66, 80, 48, 60, 76, 44], flat: [46, 58, 34, 40, 52, 30], fist: [80, 95, 60, 80, 95, 60], point: [70, 85, 50, 4, 6, 4], open: [8, 10, 6, 4, 6, 4], rest: [20, 28, 16, 14, 22, 12], hook: [42, 52, 30, 34, 44, 24], palm: [10, 14, 8, 7, 11, 6], shake: [30, 34, 18, 20, 26, 12], pinch: [52, 60, 34, 42, 38, 18], thumb: [82, 96, 62, 82, 96, 62], knob: [38, 46, 26, 34, 42, 22], pen: [58, 66, 36, 44, 40, 20], stick: [52, 66, 38, 46, 60, 34], edge: [34, 40, 22, 28, 34, 18] };
/** How far the thumb lies over the palm, radians: less than nothing stands it up. */
const THUMBS: Record<string, number> = { open: 0.05, palm: 0.12, shake: -0.12, thumb: -0.55, pinch: 0.55, pen: 0.6, edge: 0.5 };
/**
 * Shapes in which every finger goes its own way (signs people make with their fingers): how far index, middle, ring and little finger bend, three joints each, degrees; how far each of them is spread outwards; and the thumb, radians: across the
 * palm, out of it, its two ends across the palm, its two ends down with the fingers.
 */
const FINE: Record<string, readonly [bend: readonly number[], spread: readonly number[], thumb: readonly [across: number, out: number, tip: number, low: number]]> = {
  five: [[-2, 2, 2, -3, 2, 2, 0, 4, 2, 2, 6, 4], [-9, -1, 7, 15], [-0.42, 0, 0, 0]],
  two: [[2, 4, 2, 2, 4, 2, 84, 96, 62, 86, 98, 62], [-8, 5, 0, 0], [0.95, 0, 0.9, 0]],
  smoke: [[14, 20, 10, 18, 24, 12, 46, 58, 34, 54, 64, 38], [-3, 2, 0, 0], [0.45, 0, 0.3, 0]],
  three: [[2, 4, 2, 0, 4, 2, 4, 6, 4, 86, 98, 62], [-8, 0, 8, 0], [0.95, 0, 0.9, 0]],
  four: [[2, 4, 2, 0, 4, 2, 2, 5, 3, 6, 8, 4], [-8, -1, 6, 14], [1.0, 0, 0.6, 0]],
  quote: [[38, 58, 34, 40, 58, 34, 84, 96, 62, 86, 98, 62], [-7, 4, 0, 0], [0.95, 0, 0.9, 0]],
  okay: [[52, 54, 26, 14, 18, 8, 8, 12, 6, 2, 8, 4], [-2, 0, 6, 14], [0.3, 0.85, 0.05, 0.08]],
  call: [[84, 96, 62, 84, 96, 62, 80, 94, 60, 2, 8, 4], [0, 0, 0, 18], [-0.62, 0, 0, 0]],
  bit: [[40, 44, 20, 84, 96, 62, 84, 96, 62, 86, 98, 62], [-3, 0, 0, 0], [0.25, 0.75, 0, 0.35]],
  bunch: [[58, 26, 12, 62, 28, 14, 64, 30, 14, 64, 28, 12], [7, 1, -6, -12], [0.3, 1.05, 0.05, 0.12]],
  beak: [[76, 6, 4, 78, 6, 4, 78, 6, 4, 76, 8, 4], [0, 0, 0, 0], [0.25, 1.2, 0, 0.3]],
  jaw: [[36, 8, 5, 38, 8, 5, 38, 8, 5, 36, 10, 5], [0, 0, 0, 0], [0.2, 1.25, 0, 0.8]],
  ell: [[0, 3, 2, 84, 96, 62, 84, 96, 62, 86, 98, 62], [-3, 0, 0, 0], [-0.62, 0, 0, 0]],
  crossed: [[-2, 5, 3, 14, 16, 6, 84, 96, 62, 86, 98, 62], [7, -13, 0, 0], [0.95, 0, 0.9, 0]],
  claw: [[6, 58, 42, 4, 60, 44, 8, 60, 44, 12, 56, 40], [-11, -2, 8, 17], [-0.3, 0, 0.5, 0]],
};
/** Somebody or something that has a say in what the arms do: a gesture, a touch, a hand on a door. Set by the person, asked in every pose. */
export interface Worker { /** Before the feet look for the ground: where the hips are. */ pelvis?(b: Body): void; /** Once the feet have found the ground: for feet that go somewhere else, over a threshold. */ legs?(b: Body, dt: number): void; /** Before the head turns to what it looks at: bends the trunk after a hand that cannot get there otherwise. */ lean?(b: Body, dt: number): void; /** After everything else that arms do. */ hands(b: Body, dt: number): void; /** Has this arm to itself. */ busy(side: 'left' | 'right'): boolean; readonly trunk?: readonly number[]; readonly head?: readonly number[]; readonly low?: number }

/** Where things are carried: position in the chest's space (forward +Z, up +Y, left +X), direction as yaw to the left and pitch down, degrees. */
type Carry = { at: [number, number, number]; yaw: number; down: number; roll?: number; both: boolean };
const CARRY: Record<string, { rest: Carry | null; ready: Carry; aim: Carry }> = {
  pistol: { rest: null, ready: { at: [-0.03, -0.17, 0.33], yaw: 0, down: 38, both: true }, aim: { at: [-0.025, 0.1, 0.5], yaw: 0, down: 0, both: true } },
  long: { rest: { at: [-0.17, -0.27, 0.2], yaw: 48, down: 32, both: true }, ready: { at: [-0.13, -0.08, 0.25], yaw: 14, down: 34, both: true }, aim: { at: [-0.105, 0.065, 0.27], yaw: 0, down: 0, both: true } },
  torch: { rest: { at: [-0.2, -0.24, 0.3], yaw: 4, down: 9, both: false }, ready: { at: [-0.2, -0.16, 0.34], yaw: 2, down: 5, both: false }, aim: { at: [-0.19, -0.05, 0.36], yaw: 0, down: 0, both: false } },
  mic: { rest: { at: [-0.05, -0.05, 0.21], yaw: 0, down: -62, both: false }, ready: { at: [-0.06, 0.02, 0.5], yaw: 0, down: -24, both: false }, aim: { at: [-0.06, 0.02, 0.5], yaw: 0, down: -28, both: false } }, // to her own mouth; held out straight ahead; held out to somebody
  camera: { rest: { at: [-0.13, 0.19, 0.17], yaw: 0, down: 0, both: true }, ready: { at: [-0.13, 0.19, 0.17], yaw: 0, down: 0, both: true }, aim: { at: [-0.13, 0.19, 0.17], yaw: 0, down: 0, both: true } },
  radio: { rest: null, ready: { at: [-0.09, 0.07, 0.17], yaw: 160, down: -10, both: false }, aim: { at: [-0.09, 0.07, 0.17], yaw: 160, down: -10, both: false } },
  club: { rest: null, ready: { at: [-0.22, 0.12, 0.2], yaw: 20, down: -75, both: false }, aim: { at: [-0.24, 0.26, 0.08], yaw: 0, down: -110, both: false } },
  ball: { rest: null, ready: { at: [-0.22, -0.05, 0.28], yaw: 0, down: 0, both: false }, aim: { at: [-0.3, 0.26, -0.05], yaw: 0, down: 0, both: false } },
  cup: { rest: { at: [-0.15, -0.23, 0.24], yaw: 28, down: 2, both: false }, ready: { at: [-0.12, -0.12, 0.28], yaw: 24, down: 0, both: false }, aim: { at: [-0.12, -0.05, 0.32], yaw: 0, down: 0, both: false } }, // upright, or it would run out
  box: { rest: { at: [0, -0.37, 0.16], yaw: 0, down: 0, both: true }, ready: { at: [0, -0.2, 0.33], yaw: 0, down: 0, both: true }, aim: { at: [0, -0.15, 0.36], yaw: 0, down: 0, both: true } }, // before the belly in both arms, or held out to somebody; its size comes on top
  sheet: { rest: { at: [-0.2, -0.1, 0.36], yaw: 0, down: -32, both: true }, ready: { at: [-0.2, -0.02, 0.4], yaw: 0, down: -20, both: true }, aim: { at: [-0.2, -0.02, 0.4], yaw: 0, down: -20, both: true } }, // open before him in both hands, tilted towards his eyes
  umbrella: { rest: { at: [-0.12, -0.12, 0.24], yaw: 0, down: -84, both: false }, ready: { at: [-0.12, -0.05, 0.26], yaw: 0, down: -84, both: false }, aim: { at: [-0.12, -0.05, 0.26], yaw: 0, down: -84, both: false } }, // upright, over his head
  carry: { rest: null, ready: { at: [-0.05, -0.18, 0.32], yaw: 0, down: 0, both: true }, aim: { at: [-0.05, -0.1, 0.36], yaw: 0, down: 0, both: true } },
};

/** The same with a camera on the chest: everything low enough for the lens to look over arms and gun. */
const CHEST: Record<string, { rest: Carry | null; ready: Carry; aim: Carry }> = {
  pistol: { rest: null, ready: { at: [-0.03, -0.33, 0.44], yaw: 0, down: 24, both: true }, aim: { at: [-0.015, -0.21, 0.5], yaw: 0, down: 0, both: true } }, // not at arm's length: a straight arm goes past the lens from the shoulder, and its sleeve hides a third of the picture
  long: { rest: { at: [-0.15, -0.42, 0.25], yaw: 44, down: 26, both: true }, ready: { at: [-0.13, -0.38, 0.22], yaw: 10, down: 16, both: true }, aim: { at: [-0.1, -0.29, 0.21], yaw: 0, down: 0, both: true } },
  torch: { rest: { at: [-0.19, -0.24, 0.42], yaw: 3, down: 5, both: false }, ready: { at: [-0.18, -0.22, 0.44], yaw: 2, down: 3, both: false }, aim: { at: [-0.17, -0.2, 0.46], yaw: 0, down: 0, both: false } },
};
/** The same with a camera on the forehead: weapons and lights stay near the line of sight. */
const BROW: Record<string, { rest: Carry | null; ready: Carry; aim: Carry }> = {
  pistol: { rest: null, ready: { at: [-0.05, 0.1, 0.5], yaw: 2, down: 9, both: true }, aim: { at: [-0.012, 0.176, 0.56], yaw: 0, down: 0, both: true } },
  long: { rest: { at: [-0.15, 0, 0.38], yaw: 30, down: 12, both: true }, ready: { at: [-0.13, 0.05, 0.42], yaw: 6, down: 4, both: true }, aim: { at: [-0.012, 0.176, 0.4], yaw: 0, down: 0, both: true } },
  torch: { rest: { at: [-0.18, 0.08, 0.46], yaw: 3, down: 4, both: false }, ready: { at: [-0.17, 0.1, 0.47], yaw: 2, down: 3, both: false }, aim: { at: [-0.17, 0.11, 0.48], yaw: 0, down: 0, both: false } },
  club: { rest: null, ready: { at: [-0.11, -0.02, 0.45], yaw: 5, down: -51, both: false }, aim: { at: [-0.24, 0.26, 0.08], yaw: 0, down: -110, both: false } },
};
const FILMED = { chest: CHEST, head: BROW };
/** With something solid right in front the arms fold: a pistol sinks before the belly, a long gun points at the floor along the leg, a torch goes up beside the neck and shines on ahead. Place, and degrees down (null: as before). */
const FOLDED: Record<string, readonly [x: number, y: number, z: number, down: number | null]> = { pistol: [-0.08, -0.34, 0.1, 72], long: [-0.21, -0.27, 0.02, 88], torch: [-0.21, 0.07, -0.05, null] };

const NO_ELBOW = new Float64Array(3), bendWay = new Float64Array(3);
/** On its way to a value without a jerk at either end, however long the step is: where it is then, and how fast. */
const gently = (x: number, v: number, to: number, k: number, dt: number): [number, number] => { const e = Math.exp(-k * dt), d = x - to, j = (v + k * d) * dt; return [to + (d + j) * e, (v - k * j) * e]; };
/** Radians. */
const TWIST = 0.8;
/** How high a foot is in a step of its own. It leaves the ground softly: a straight leg bends at the knee much faster than its foot rises. */
const lifted = (f: Foot): number => { const s = Math.sin(Math.min(1, f.step) * Math.PI); return s * s * f.high; };
interface Foot { /** It rises onto something it met in the air, softly, until it is up there. */ soft?: boolean; left: boolean; /** Height of the ground it came down on, in the world. */ tread?: number; /** In the air on a walk: where it was in the last picture, how fast it was at its fastest since it left the ground, metres a second, and the height in the world at which it will land, once that is decided. */ went?: { x: number; z: number; most: number; lands?: number }; /** Height of its lowest part in the recording, above the ground he goes by. */ low?: number; /** How fast it comes down in a recording, metres a second, at its fastest just now. */ falls?: number; on: boolean; /** Lifts off a little before the recording says so. */ spent?: boolean; /** Where it stands in the world: x, z and the direction of the toes. */ x: number; z: number; yaw: number; /** The same for the ball of the foot, once the heel lifts. */ bx: number; bz: number; ball: boolean; /** How far the foot is from where the motion wants it. */ ox: number; oz: number; oyaw: number; step: number; /** How far it is lifted in a step within the walk. */ high: number; sx: number; sz: number; syaw: number; y: number; /** How fast it goes up or down there. */ vy: number; slope: [number, number, number]; fell: boolean; seen: boolean; /** Heel, ball and tip of the toes over the ground as the recording had them in the last picture, and how far the foot is lifted or let down so that its sole lies on the ground. */ sole: Float64Array; known: boolean; raise: number }

const backs = new WeakMap<Prototype, number>();
/** How far his clothes reach behind the joint of the hips where cuffed hands lie, metres: a coat with a lining is 8 cm thicker than a shirt. */
function backOf(p: Prototype): number {
  let far = backs.get(p); if (far !== undefined) return far; const sk = new Skeleton80(p.rest), h = J.hips * 3, { P } = p.far.shape; sk.solve(); far = 0;
  for (let i = 0; i < P.length; i += 3) { const up = P[i + 1] - sk.P[h + 1]; if (Math.abs(P[i] - sk.P[h]) < 0.08 && up > -0.02 && up < 0.13) far = Math.max(far, sk.P[h + 2] - P[i + 2]); } backs.set(p, far); return far;
}

/** The visible person: skeleton, meshes, motion. Decides nothing; `Person` tells it what to do. */
export class Body {
  readonly proto: Prototype;
  /** Stands at the person's feet and faces where the person faces. */
  readonly root = new Group();
  readonly sk: Skeleton80;
  readonly face: Face;
  readonly gait: Gait;
  readonly meshes: SkinnedMesh[] = [];
  /** What the lens sees of somebody made of blobs. */
  readonly blobs: Blobs | null = null;
  readonly scale: [number, number, number];
  // ---- what the person wants
  /** Speed over the ground in the person's own space, m/s: forward and to the left. */
  forward = 0;
  sideways = 0;
  turning = 0;
  crouch = 0;
  /** 0 up .. 1 squatting on the spot, as low as one gets: behind cover, hiding, looking at something on the ground. */
  duck = 0;
  private ducked = 0;
  /** He is on his way somewhere: whoever creeps does not squat down first. */ goes = false;
  private squat: Clip | null = null;
  /** Point to look at in the world, and how much of the way the head goes. */
  gaze: Vector3 | null = null;
  gazeShare = 0.8;
  /** 1: the head goes as in the movement he is in the middle of, for that has his eyes; 0: to what he looks at. */
  heeds = 0;
  /** Direction the hands point something: world point, or null. */
  aim: Vector3 | null = null; /** What a microphone was held out to: while it sinks it still points there, and does not leap to the front. */ private readonly aimed = new Vector3();
  /** 0 hangs at rest, 1 ready in both hands. */
  alert = 0;
  mood: Mood = 'calm';
  /** In the middle of a roll or a somersault: the ground does not lay him flat. */ rolls = false;
  private readonly rest = resting(); private rolled = 0;
  /** What his face says for now, whatever he feels. */ looks: Mood | null = null;
  /** Extra bend of the trunk, radians: forward, to the left, turned to the left. Set by the person for leaning out and flinching. */
  lean: [number, number, number] = [0, 0, 0];
  handsUp = 0;
  /** Changing the magazine: 0..1 while it lasts, negative otherwise. */
  reload = -1;
  /** What the free hand points at. */
  point: Vector3 | null = null;
  private pointed = new Vector3(); private pointW = 0;
  /** Where it hurts: the hands press on it. */
  wound: 'belly' | 'leg' | 'arm' | null = null;
  private pressed: 'belly' | 'leg' | 'arm' = 'belly'; private pressW = 0;
  /** How much higher or lower than usual the seat is, metres; and whether there is one. */
  seat = 0;
  sitting = false; /** On a chair, a sofa, a kerb: however low that is, he does not lie. */ benched = false;
  private seatNow = 0; /** How high the seat was that the recording knows, metres. */ seatWas = 0.46;
  /** Hands behind the back, in cuffs: 0 free .. 1 shut. It stays so whatever else the body does. */
  bound = 0; private boundW = 0; private readonly irons: Object3D[] = [];
  /** The right hand goes to the back of the belt, where a gun may be. */
  belt = 0; private beltW = 0;
  /** What the right hand holds on to: the arm of somebody who is led. */
  grab: Vector3 | null = null; private grabW = 0; /** Where that is, or was when he could still reach it, from his shoulder. */ private readonly grabbed = new Vector3();
  /** Hands that go to a place in the world by themselves, over whatever else the arms do: to give something, to take it, to hold a lamp up. Null: back again. */
  readonly out: { left: Vector3 | null; right: Vector3 | null } = { left: null, right: null };
  private readonly outW = { left: 0, right: 0 }; private readonly outAt = { left: new Vector3(), right: new Vector3() };
  /** How far such a hand is on its way, 0..1. */
  reached(side: 'left' | 'right'): number { return this.out[side] ? this.outW[side] : 0; }
  /** The camera is strapped to this chest: things are held where it can see them, as people with such cameras learn to do. */
  filming: 'chest' | 'head' | null = null;
  /** 0 arms as they like, 1 folded, because a wall leaves no room for what they hold. */
  fold = 0;
  readonly held: { right: Held | null; left: Held | null } = { right: null, left: null };
  /**
   * Both hands on something that is not carried: a steering wheel, a yoke, a rail. World matrices of the two grips, on which the hands make fists. With `closed`
   * they are those of the hands themselves (wrist, fingers along X), each shut just as far as it says: vehicles/grip.ts. `fit` is told once whose hands these are.
   */
  wheel: { left: Matrix4; right: Matrix4; /** The steering wheel itself, in the world: its middle, its axis, metres from there to the outer edge of the rim. */ disc?: { readonly at: Vector3; readonly axis: Vector3; readonly radius: number }; closed?: { left: Closed; right: Closed }; fit?(hand: HandSkin): void } | null = null; private fitted: unknown = null;
  /** How much each hand holds on to that, 0..1: less while somebody only gets in, or has one of them on the door. */
  readonly grip = { left: 1, right: 1 };
  dead = false;
  /** In the water (swimming.ts): how much of him goes by it, how level he lies there, and how: laid over whatever he did on land, under what his arms do besides. @internal */
  afloat: { readonly w: number; readonly flat: number; pose(q: Float32Array, hips: Float32Array, hip: number): void } | null = null;
  /** Set while a limp body drives the joints. */
  limp: ((sk: Skeleton80) => void) | null = null;
  ground: ((x: number, z: number, y: number) => GroundPoint) | null = null;
  /** How much of the way between two places is free of walls and furniture, 0..1. Asked while `minds`: hands that nothing gives a task then stay out of the chair beside them. */
  free: ((from: Vector3, to: Vector3) => number) | null = null; minds = false;
  private room = { left: 1, right: 1, sideLeft: 1, sideRight: 1 }; private roomIn = 0; private roomNow = { left: 1, right: 1 };
  /** A foot has come down: which one, and how fast the person goes. */
  onStep: ((left: boolean, x: number, z: number, /** In a recording: how fast it came down, metres a second. */ hard?: number) => void) | null = null;
  /** Those who have a say in what the arms do now. */
  readonly workers: Worker[] = []; /** How far he bows from the hips to what his hands want: `stoop` asks for it. */ readonly bow = new Stoop();
  /** Where the palms are by the recording alone, before anything draws them to what they touch: in the world, as of the last pose. */
  readonly bare = { left: new Vector3(), right: new Vector3() };
  /** From the world into his own space, for this pose. */
  readonly back = new Matrix4();
  /** Runs on for ever, for what is never quite still. */
  get life(): number { return this.breath; }
  // ---- motion state
  base: Layer[] = [];
  uppers: Layer[] = [];
  private walk = 0;
  /** While he is over something (over.ts): metres of the recording that the ground he goes by is above the floor and that are in its hips, the same in this place, and how high the thing was and is. */ over: { layer: Layer; by: number; up: number; high: number; real: number; /** The floor under a foot at this place, if it is not the same on both sides: from a quay onto a deck. */ floor?(x: number, z: number): number } | null = null; /** How much of the recording is seen while it comes in and goes. */ private part = 0;
  /** While a recording leads his feet: how much of him goes by the gait already, or still. Null: as fast as he moves. */ led: number | null = null;
  /** How much of him walks, 0..1. */ get striding(): number { return this.walk; }
  /** He is in the middle of a step, all of him. */ strides(): void { this.walk = 1; }
  private legYaw = 0; private legSpin = 0; private strode = false; private rise = 0;
  private feet: Foot[];
  private sink = 0; /** And how fast that changes: hips have weight, from one stair to the next as well. */ private heave = 0;
  private headYaw = 0; private headPitch = 0; private bodyYaw = 0; private eyeYaw = 0; private eyePitch = 0; private gazeW = 0; /** How much of the recording's own turning of the head gives way to what he looks at. */ private ownW = 1;
  private breath: number;
  private breathRate: number;
  private recoil = 0;
  private carryW = 0; private bothW = 0; private carryV = 0; private bothV = 0; private aimW = 0; private readyW = 0; private foldW = 0;
  /** For so many poses what the hands hold is where it belongs at once, without the half second it takes to raise it: a run begins with the gun and the torch up. */
  quick = 0;
  private flinch = [0, 0, 0, 0, 0, 0]; /** What a blow or a bullet has given him that has not reached him yet: a body has weight, it takes a twentieth of a second. */ private struck = [0, 0, 0, 0, 0, 0];
  private upW = 0;
  private skeleton: Bones;
  private bones: Bone[] = [];
  private anchors = new Map<number, Object3D>();
  private q2 = new Float32Array(N * 4);
  private h2 = new Float32Array(3);
  private lastX = NaN; private lastZ = 0;
  /** How he stands when nothing else is asked of him. */
  readonly stance: Stance; private folded: Clip | null = null; private q3 = new Float32Array(N * 4);
  /** What makes this one move a little differently from everybody else. */
  readonly ways: { swing: number; stoop: number; sway: number; toes: number; chin: number; pace: number };

  /** What he wears, and for a game without anything like skin which of its tops that is; -1: a uniform, or nobody asks. */
  readonly dye: Dye; readonly tone: number;
  /** `near`: who is there already, so that he looks like none of them. `like`: he takes somebody's place, in his clothes. */
  constructor(proto: Prototype, clips: ReadonlyMap<string, Clip>, r: Random, original: boolean, notSkin = false, near: readonly Near[] = [], like: Dye | null = null) {
    this.proto = proto;
    this.sk = new Skeleton80(proto.rest);
    this.face = new Face(r.fork('face'));
    this.gait = new Gait(clips, proto.sex, proto.hip, proto.age > 60);
    const old = proto.age > 58 ? 1 : 0, tall = (proto.item.data?.scale ?? 1) * r.range(0.965, 1.03), wide = tall * r.range(0.97, 1.045);
    this.scale = original && !proto.item.data?.scale ? [1, 1, 1] : [wide, tall, wide];
    this.ways = { swing: r.range(0.65, 1.2) * (old ? 0.75 : 1), stoop: r.range(-0.02, 0.05) + old * 0.09 + (proto.item.data?.stoop ?? 0), sway: r.range(0.7, 1.35), toes: r.range(-0.02, 0.12), chin: r.range(-0.05, 0.05) - old * 0.04, pace: r.range(0.93, 1.07) * (old ? 0.85 : 1) };
    const styles = old ? ['walk_heavy', 'walk_relaxed', 'm_walk_stroll_01'] : proto.sex === 'f' ? ['walk_relaxed', 'walk_proud', 'f_walk_slow_01'] : ['m_walk_cool_01', 'walk_relaxed', 'walk_proud', 'walk_heavy', 'm_walk_stroll_01', 'm_walk_fast_01'];
    this.gait.style = this.gait.pace(clips.get(r.pick(styles))); this.gait.styleShare = r.range(0.1, old ? 0.6 : 0.45);
    this.stance = new Stance(r.fork('stance'), proto); this.folded = clips.get('idle_arms_folded') ?? null;
    this.squat = clips.get('m_crouch_idle') ?? null; this.breath = r.range(0, 6.28); this.breathRate = r.range(0.2, 0.29);
    this.feet = [true, false].map((left) => ({ left, on: false, x: 0, z: 0, yaw: 0, bx: 0, bz: 0, ball: false, ox: 0, oz: 0, oyaw: 0, step: -1, high: 0, sx: 0, sz: 0, syaw: 0, y: 0, vy: 0, slope: [0, 1, 0], fell: false, seen: false, sole: new Float64Array(6), known: false, raise: 0 }));
    // ---- meshes
    this.root.name = proto.id;
    for (let i = 0; i < N; i++) { const b = new Bone(); b.name = JOINTS[i]; b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; if (PARENT[i] >= 0) this.bones[PARENT[i]].add(b); this.bones.push(b); }
    this.skeleton = new Bones(this.bones, proto.inverses);
    const size = new Group(); size.scale.set(...this.scale); this.root.add(size); size.userData.head = this.head = { joint: this.bones[J.head].matrixWorld, ...eyesOf(proto), hidden: true, of: size };
    const dye = (this.dye = like ? (like.map((v) => v.clone()) as unknown as Dye) : dress(proto.wear, proto.dye, r.fork('clothes'), original, notSkin, near)), id = new Matrix4(), top = proto.dye?.mean?.[0]; this.tone = notSkin && proto.wear !== 'uniform' && top ? toneOf(worn(top, dye[0])) : -1;
    const room = new Box3(new Vector3(-0.3, 0, -0.22), new Vector3(0.3, proto.height, 0.24)); // for whoever asks how big a person is
    for (const p of proto.parts) {
      const m = new SkinnedMesh(p.geometry, p.material); m.name = p.name; m.bindMode = DetachedBindMode; m.bind(p.loose ? (this.locks ??= new Bones(this.bones, proto.inverses)) : this.skeleton, id); m.boundingSphere = p.geometry.boundingSphere!; m.boundingBox = room; m.userData.rays = false; m.userData.solid = false; m.userData.dye = dye; m.updateMorphTargets(); size.add(m); this.meshes.push(m);
    }
    if (proto.blobs) {
      if (notSkin) inOnePiece(proto.blobs.cloud); const b = (this.blobs = new Blobs(proto.blobs.cloud, blobLooks(true), new Float32Array(ALL * 16), new Float32Array(ALL * 16), this.sk.P)); b.dye = dye; b.userData.solid = false; size.add(b); if (proto.blobs.loose) this.locks = new Bones(this.bones, proto.inverses);
      const l = proto.lining!, m = new SkinnedMesh(l.geometry, l.material); m.name = 'lining'; m.bindMode = DetachedBindMode; m.bind(this.skeleton, id); m.boundingSphere = l.geometry.boundingSphere!; m.boundingBox = room; m.userData.rays = false; m.userData.solid = false; m.userData.dye = dye; size.add(m);
    }
    // In mirrors and bounced light each garment has its dye as one tint; where they could not be told apart, all of them have the mean of it.
    const rays = standIn(proto, clips), apart = rays.names.some((n) => GARMENTS.indexOf(n) > 0), mats = rays.materials.map((m, i) => { const k = GARMENTS.indexOf(rays.names[i]); return k < 0 || !proto.dye || dye === PLAIN || (apart && !k) ? m : forRays(m.map, { color: this.tint(dye, k) }); });
    // Its bones have no parents on purpose: the ray world joins small pieces to the parent, and then forearms would not bend.
    const solid = SOLID.map((j) => { const b = new Bone(); b.name = JOINTS[j]; b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; b.matrixWorld = this.bones[j].matrixWorld; return b; });
    const shadow = new SkinnedMesh(rays.geometry, mats as any); shadow.name = 'rays'; shadow.bindMode = DetachedBindMode; shadow.bind(new Skeleton(solid, rays.inverses), id); shadow.boundingSphere = rays.geometry.boundingSphere!; shadow.boundingBox = room; shadow.userData.solid = false; size.add(shadow);
    this.masked = secret(proto);
  }
  /**
   * Is this a face that television would hide? Then its head has rows of its own in the material table, with `FLAG.face`, and whoever hides faces (camera/faces.ts) finds every pixel of it
   * in the G-buffer's ids. All are, until somebody says otherwise; only creatures and masks are not.
   */
  get masked(): boolean { return this.hides; }
  set masked(on: boolean) { if (on === this.hides) return; this.hides = on; this.head.hidden = on; if (this.blobs) this.blobs.looks = blobLooks(on); this.meshes.forEach((m, i) => { if (FACE.test(m.name)) m.material = faceLook(this.proto.parts[i].material, on); }); }
  private hides = true;
  private head!: { joint: Matrix4; eyes: Vector3; size: number; hidden: boolean; of: Object3D };
  /** What garment `only` (1 top, 2 trousers, 3 shoes) is multiplied with to have its dye; 0: all of them together. */
  private tint(dye: readonly { x: number; y: number; z: number; w: number }[], only: number): [number, number, number] {
    const d = this.proto.dye!, out: [number, number, number] = [0, 0, 0]; let W = 0;
    for (let k = 0; k < 3; k++) { const m = d.mean[k], s = only ? +(only === k + 1) : d.share[k + 1]; if (!m || !s) continue; const l = 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2], t = [dye[k].x, dye[k].y, dye[k].z]; for (let i = 0; i < 3; i++) out[i] += (s * (l + (m[i] - l) * dye[k].w) * t[i]) / Math.max(0.004, m[i]); W += s; }
    return W ? [clamp(out[0] / W, 0.05, 4), clamp(out[1] / W, 0.05, 4), clamp(out[2] / W, 0.05, 4)] : [1, 1, 1];
  }

  /** An object that follows a joint: for things worn or held. */
  anchor(j: number): Object3D {
    let a = this.anchors.get(j); this.exact = true;
    if (!a) { a = new Object3D(); a.name = JOINTS[j]; a.matrixAutoUpdate = a.matrixWorldAutoUpdate = false; a.matrixWorld.copy(this.bones[j].matrixWorld); this.root.add(a); this.anchors.set(j, a); }
    return a;
  }
  /** Position of a joint in the world as of the last pose. */
  jointAt(j: number, out: Vector3): Vector3 { return out.setFromMatrixPosition(this.bones[j].matrixWorld); }
  /** A direction of a joint in the world as of the last pose: 0, 0, 1 is ahead, 1, 0, 0 to his left. */
  axis(j: number, x: number, y: number, z: number, out: Vector3): Vector3 { return out.set(x, y, z).transformDirection(this.bones[j].matrixWorld); }
  /**
   * People whose joints matter to the game (who hold something, think, or are asked for a joint) are posed in every step, all
   * others only for pictures. So a run goes the same way whether or not anybody films it.
   */
  get exact(): boolean { return this.live; }
  set exact(on: boolean) { if (on && !this.live) this.fresh = true; this.live = on; }
  private live = false;
  /** Begins to matter with the next pose. What pictures have left in him (where the head is on its way to, where a foot came down) must not decide how the run goes on: all of it arrives. */
  private fresh = false;
  private plain: Skeleton80 | null = null; private plainTick = -1;
  /** A joint for the rules of the game: exact, or from the bare motion without the finish that only pictures get. */
  spot(j: number, tick: number, out: Vector3): Vector3 {
    if (this.exact || this.limp) return this.jointAt(j, out);
    const k = (this.plain ??= new Skeleton80(this.proto.rest)); if (this.plainTick !== tick) { this.plainTick = tick; this.motion(k); k.solve(); }
    const r = this.root, c = Math.cos(r.rotation.y), s = Math.sin(r.rotation.y), x = k.P[j * 3] * this.scale[0], z = k.P[j * 3 + 2] * this.scale[2]; return out.set(r.position.x + x * c + z * s, r.position.y + k.P[j * 3 + 1] * this.scale[1], r.position.z - x * s + z * c);
  }

  // ---------------------------------------------------------------------------------------------- layers
  private begun = 0;
  play(list: 'base' | 'upper', clip: Clip, o: { fade?: number; loop?: boolean; speed?: number; from?: number; until?: number; mask?: Float32Array; weight?: number; hold?: boolean; keep?: boolean; mirror?: boolean } = {}): Layer {
    const l: Layer = { id: ++this.begun, clip, t: o.from ?? 0, from: o.from ?? 0, until: o.until ?? clip.seconds, w: 0, to: o.weight ?? 1, fade: o.fade ?? 0.3, speed: o.speed ?? 1, loop: o.loop ?? clip.loop, mask: o.mask ?? (list === 'upper' ? UPPER : null), hold: !!o.hold, done: false, mirror: o.mirror }, all = list === 'base' ? this.base : this.uppers;
    if (!o.keep) for (const x of all) { x.to = 0; x.fade = l.fade; }
    if (list === 'base' && !all.length) l.w = l.to;
    all.push(l);
    return l;
  }
  /** The pose he is in as if somebody had recorded it: another recording can take over from it. `like`: for everything that is not asked for. `turned`: told by somebody who looks the other way. */
  held_(like: Clip, turned = false): Clip {
    this.bend.left.ok = this.bend.right.ok = false; this.lately.left = this.lately.right = null; this.rolled = 1; // where his elbows pointed before does not hold them now, and the ground lays him flat by and by
    const q0 = this.sk.q.slice(), h = this.sk.hips.slice(), H = J.hips * 4; if (turned) { const [x, y, z, w] = [q0[H], q0[H + 1], q0[H + 2], q0[H + 3]]; q0[H] = z; q0[H + 1] = w; q0[H + 2] = -x; q0[H + 3] = -y; h[0] = -h[0]; h[2] = -h[2]; } const own = {
      name: 'as he lies', loop: true, faces: (): void => {}, hips: (_: number, w: number, __: number, out: Float32Array): void => { for (let i = 0; i < 3; i++) out[i] += h[i] * w; },
      sample: (_: number, w: number, q: Float32Array): void => { for (let o = 0; o < N * 4; o += 4) { const m = q[o] * q0[o] + q[o + 1] * q0[o + 1] + q[o + 2] * q0[o + 2] + q[o + 3] * q0[o + 3] < 0 ? -w : w; for (let i = 0; i < 4; i++) q[o + i] += q0[o + i] * m; } },
    };
    return Object.create(like, Object.getOwnPropertyDescriptors(own)) as Clip;
  }
  fadeOut(l: Layer | null | undefined, seconds = 0.35): void { if (l) { l.to = 0; l.fade = seconds; } }
  /** A jolt that goes through the body and dies away: forward, sideways, turn (radians), and the same for the head. */
  knock(...f: [number, number, number, number, number, number]): void { for (let i = 0; i < 6; i++) this.struck[i] = clamp(this.struck[i] + f[i], -0.9, 0.9); }
  kick(strength: number): void { this.recoil = Math.min(1.4, this.recoil + strength); }

  /** Moves clocks. Runs every step of the game, whether or not a picture is taken. */
  /** Cuts to the movement that was begun last: nothing of what he did before is left in it, no half step and no gesture. */
  /** For a cut in a film: nothing of what his hands, his back and his knees were at is left, not even on its way out. */
  startsAfresh(): void { this.cut(); for (let i = 0; i < 4 && this.workers.length; i++) for (const w of [...this.workers]) if ((w as { step?(dt: number): boolean }).step?.(0.6) === false) this.workers.splice(this.workers.indexOf(w), 1); /* each puts in order what it has to: a pedal, a leg on the ground */ this.workers.length = 0; this.bow.rises(); this.ducked = 0; }
  cut(): void { this.base.splice(0, this.base.length - 1); this.uppers.length = 0; for (const l of this.base) l.w = l.to; this.walk = 0; }
  advance(dt: number): void {
    for (const list of [this.base, this.uppers]) {
      for (const l of list) {
        l.w += Math.sign(l.to - l.w) * Math.min(Math.abs(l.to - l.w), dt / Math.max(0.01, l.fade));
        l.t += dt * l.speed;
        if (l.t >= l.until && !(l.loop && !l.to && !overlap(l) && l.until < l.clip.seconds - 0.05)) { if (l.loop) { const o = overlap(l); l.t = l.from + o + ((l.t - l.from - o) % Math.max(0.05, l.until - l.from - o)); } else { l.t = l.until; l.done = true; } }
      }
      for (let i = list.length - 1; i >= 0; i--) if (list[i].to === 0 && list[i].w <= 0.001) list.splice(i, 1);
    }
    const v = Math.hypot(this.forward, this.sideways), going = v > 0.12 ? 1 : 0;
    if (this.led !== null) this.walk = this.led; else { if (going && this.walk === 0) { if (this.crouch < 0.05) this.gait.begins(this.first()); /* else he stands in the middle of a step already */ this.rise = 0; } const more = ((going ? smooth(v / this.gait.full) * 0.9 + 0.1 : 0) - this.walk) * ease(going ? 9 : 6.5, dt); this.walk += this.gait.told && going ? (this.rise = Math.min(more, this.rise + dt * 0.7)) : more; } // into a bent back or a stiff leg he gets by and by
    if (this.walk < 0.004) this.walk = 0;
    const back = this.forward < -0.1 && Math.abs(this.sideways) < -this.forward * 2.2;
    let dir = v > 0.15 ? Math.atan2(this.sideways, this.forward) : 0; if (back) dir = angle(dir + Math.PI);
    { const to = this.led !== null ? 0 : clamp(dir, -1.25, 1.25) * going, k = 13, t = Math.min(dt, 0.05); this.legSpin += ((to - this.legYaw) * k * k - this.legSpin * 2 * k) * t; this.legYaw += this.legSpin * t; if (!going && Math.abs(this.legYaw) + Math.abs(this.legSpin) * 0.1 < 1e-3) this.legYaw = this.legSpin = 0; } // legs get into the turn, too
    this.gait.choose(back ? -v : v, this.crouch, this.walk > 0.02 ? dt : 1);
    if (v > 0.05) this.gait.advance(v * dt, this.led !== null ? 1 : Math.max(this.walk, 0.25));
    else if (this.crouch > 0.05) { const f = this.gait.phase - Math.floor(this.gait.phase), to = f < 0.3 ? 0.06 : f < 0.8 ? 0.56 : 1.06; this.gait.phase += clamp(to - f, -dt, dt); } // squats with both feet down
    let low = this.goes ? 0 : this.duck; for (const o of this.workers) low = Math.max(low, o.low ?? 0); this.ducked += (Math.max(0, low - Math.max(0, v - 0.25) * 2) - this.ducked) * ease(this.duck > 0.5 ? (this.alert > 0.3 ? 9 : 4.5) : this.goes ? 5 : 7, dt); if (this.ducked < 0.004) this.ducked = 0;
    this.breath += dt * this.breathRate * 6.283 * (1 + Math.min(1.6, v * 0.4)) * (this.mood === 'scared' ? 1.9 : 1);
    this.recoil *= Math.exp(-dt * 13);
    for (let i = 0; i < 6; i++) { const k = this.struck[i] * (1 - Math.exp(-dt * 26)); this.struck[i] -= k; this.flinch[i] = clamp(this.flinch[i] * Math.exp(-dt * (i < 3 ? 5.5 : 7)) + k, -0.9, 0.9); }
    this.occupied(); this.stance.mood = this.mood; { const m = MOOD_POSE[this.mood], k = this.fresh ? 1 : ease(5, dt); for (let i = 0; i < 3; i++) this.bearing[i]! += (m[i]! - this.bearing[i]!) * k; } this.stance.step(dt);
    this.face.mood = this.looks ?? this.mood;
    this.face.step(dt, !this.dead);
    // Feet that must follow along even when nobody films.
    void this.turning;
  }

  /** Which foot goes first when he sets off: the one that stands further from where it should be, as after a turn, or the one behind. True: the left one. */
  private first(): boolean { const [l, r] = this.feet, s = Math.sin(this.root.rotation.y), c = Math.cos(this.root.rotation.y), x = this.forward * s + this.sideways * c, z = this.forward * c - this.sideways * s, bad = (f: Foot): number => (f.step >= 0 ? 1 : 0) + Math.hypot(f.ox, f.oz) / 0.13 + Math.abs(f.oyaw) / 0.42 - ((f.x * x + f.z * z) / Math.max(0.1, Math.hypot(x, z))) * 4; return bad(l!) > bad(r!); }

  /** How much each arm is busy with a gesture or an act. */
  private readonly played = { left: 0, right: 0 };
  /** Tells the stance which arms are taken: by what they hold, by a gesture, by pain or by cuffs. */
  private occupied(): void {
    const all = this.handsUp || this.wound || this.bound || this.wheel || this.reload >= 0 || this.held.right?.size || this.held.left?.size ? 0 : 1; for (const s of SIDES) { const h = J[s + 'LowerArm']; let play = 0; for (const l of this.uppers) play = Math.max(play, (l.to && !l.done ? 1 : l.w) * (l.mask ?? UPPER)[h]); for (const o of this.workers) if (o.busy(s)) play = 1; this.played[s] = play; let k = this.held[s] || (s === 'right' && (this.grab || this.belt)) ? 0 : Math.min(all, 1 - play); if (this.point && s === (this.held.right ? 'left' : 'right')) k = 0; const f = this.stance.free; f[s] += clamp(k - f[s], this.stance.away(s) ? -0.032 : -0.08, 0.03); }
  }

  // ---------------------------------------------------------------------------------------------- the pose
  /** Works out the pose for this picture. `x, y, z, yaw` say where the root stands (yaw = rotation about +Y in radians). */
  pose(dt: number): void {
    const { sk } = this; this.root.updateWorldMatrix(true, false);
    if (this.limp) { this.limp(sk); this.write(); if (this.locks) this.swing(dt); return; }
    let t = dt; if (this.fresh) { this.fresh = false; t = 30; this.boundW = this.bound; this.upW = this.handsUp; this.pressW = this.wound ? 1 : 0; /* the trunk asks for them before the arms get there */ for (const f of this.feet) f.seen = false; }
    this.bow.step(t); this.back.multiplyMatrices(this.root.matrixWorld, M1.makeScale(...this.scale)).invert(); this.motion(sk); if (this.over && this.over.layer.to === 0 && this.over.layer.w < 0.004) this.over = null; if (this.over) { let W = 0; for (const l of this.base) W += smooth(l.w); this.part = W > 0 ? (smooth(this.over.layer.w) * (1 - this.walk)) / W : 0; sk.hips[1] -= this.over.by * this.part; }
    if (this.blobs) this.blobs.mouth = grimace(sk, this.face.now);
    sk.solve();
    if (this.legYaw) this.twistLegs();
    this.stance.pelvis(this);
    for (const o of this.workers) o.pelvis?.(this); this.bow.pelvis(this);
    if (this.afloat && this.afloat.w > 0.999) this.replant(); else this.stand(t); /* in deep water there is no ground for his feet */
    for (const o of this.workers) o.legs?.(this, t);
    for (const o of this.workers) o.lean?.(this, t);
    this.look(t);
    if (this.proto.blobs) elbowRoom(sk, this.proto.blobs);
    this.hands(t);
    for (const f of SIDES) { const j = J[f + 'Hand']; axisOf(sk.Q, j * 4, f === 'left' ? 0.085 : -0.085, -0.03, 0, v3); this.bare[f].set(sk.P[j * 3] + v3[0], sk.P[j * 3 + 1] + v3[1], sk.P[j * 3 + 2] + v3[2]).multiply(vx.set(...this.scale)).applyMatrix4(this.root.matrixWorld); }
    if (this.boundW < 0.01) for (const o of this.workers) o.hands(this, t);
    this.sinks(t);
    if (!/creature/.test(this.proto.id)) for (const s of SIDES) keepOut(this, s, 'head', 1, t); // whoever the recording was made with, no hand goes into a head
    for (const s of SIDES) if (!this.wheel || this.grip[s] < 0.3 /* a boy at the wheel of a bus has it nearer than that */) this.unfold(s); this.elbows(t); // last of all, whatever moved the hands
    this.write(); this.hangs(dt); if (this.locks) this.swing(dt);
  }
  /** Where a hand was that has just let go of what it held, in his own space: from there it sinks to where it belongs, and is not there at once. */
  private readonly lately: Record<'left' | 'right', { at: Float64Array; turn: Float64Array; t: number; /** With what it still holds. */ on?: boolean } | null> = { left: null, right: null };
  private keeps(o: 'left' | 'right', on = false): void { const j = J[o + 'Hand'], { P, Q } = this.sk; this.lately[o] = { at: Float64Array.from([P[j * 3], P[j * 3 + 1], P[j * 3 + 2]]), turn: Float64Array.from([Q[j * 4], Q[j * 4 + 1], Q[j * 4 + 2], Q[j * 4 + 3]]), t: 0, on }; }
  private sinks(dt: number): void {
    const { P, Q } = this.sk; for (const s of SIDES) {
      const l = this.lately[s]; if (!l) continue; const j = J[s + 'Hand'], far = Math.hypot(P[j * 3] - l.at[0], P[j * 3 + 1] - l.at[1], P[j * 3 + 2] - l.at[2]); if ((l.t += dt / clamp(0.2 + far * 0.75, 0.42, 0.85)) >= 1 || (this.held[s] && !l.on) || dt > 0.2) { this.lately[s] = null; continue; } const u = l.t * l.t * (3 - 2 * l.t), at = new Float64Array(3), turn = new Float64Array(4); let d = 0, n = 0; for (let k = 0; k < 4; k++) d += l.turn[k] * Q[j * 4 + k];
      for (let k = 0; k < 3; k++) at[k] = l.at[k] + (P[j * 3 + k] - l.at[k]) * u; for (let k = 0; k < 4; k++) { turn[k] = l.turn[k] * (1 - u) * (d < 0 ? -1 : 1) + Q[j * 4 + k] * u; n += turn[k] ** 2; } n = Math.sqrt(n) || 1; for (let k = 0; k < 4; k++) turn[k] /= n; this.put(s, at, turn, NO_ELBOW, 0, 1);
    }
  }
  /** Which way each elbow pointed in the last picture. */
  private readonly bend: Record<'left' | 'right', { x: number; y: number; z: number; ok: boolean }> = { left: { x: 0, y: 0, z: 0, ok: false }, right: { x: 0, y: 0, z: 0, ok: false } };
  /** No elbow goes round the line from the shoulder to the hand faster than an arm can: where it may bend to two sides equally well, it would leap from the one to the other. */
  private elbows(dt: number): void {
    if (dt === 0) return; /* a pose that is only tried on, to measure him in it: nobody has seen it */ const sk = this.sk, { P, Q } = sk; for (const s of SIDES) {
      const a = J[s + 'UpperArm'], b = J[s + 'LowerArm'], h = J[s + 'Hand'], A = a * 3, B = b * 3, H = h * 3, was = this.bend[s]; let ux = P[H] - P[A], uy = P[H + 1] - P[A + 1], uz = P[H + 2] - P[A + 2]; const l = Math.hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l;
      let ex = P[B] - P[A], ey = P[B + 1] - P[A + 1], ez = P[B + 2] - P[A + 2]; const along = ex * ux + ey * uy + ez * uz; ex -= along * ux; ey -= along * uy; ez -= along * uz; const r = Math.hypot(ex, ey, ez); if (r < 0.022 || dt > 0.2) { was.ok = false; continue; } ex /= r; ey /= r; ez /= r;
      if (was.ok) {
        const k = was.x * ux + was.y * uy + was.z * uz; let px = was.x - k * ux, py = was.y - k * uy, pz = was.z - k * uz; const n = Math.hypot(px, py, pz); if (n > 0.25) {
          px /= n; py /= n; pz /= n; const by = Math.atan2((py * ez - pz * ey) * ux + (pz * ex - px * ez) * uy + (px * ey - py * ex) * uz, px * ex + py * ey + pz * ez), most = dt * 13;
          if (Math.abs(by) > most) { const q = [Q[h * 4], Q[h * 4 + 1], Q[h * 4 + 2], Q[h * 4 + 3]]; axisAngle(e4, ux, uy, uz, Math.sign(by) * most - by); sk.turn(a, e4); sk.setQ(h, q); sk.below(h); ex = P[B] - P[A] - along * ux; ey = P[B + 1] - P[A + 1] - along * uy; ez = P[B + 2] - P[A + 2] - along * uz; const m = Math.hypot(ex, ey, ez) || 1; ex /= m; ey /= m; ez /= m; }
        }
      }
      was.x = ex; was.y = ey; was.z = ez; was.ok = true;
    }
  }
  /** Long hair: its tips hang from the head on a damped pendulum, so they come after every turn and step. */
  private locks: Bones | null = null; private tip = new Vector3(); private tipSpeed = new Vector3(); private swung = false;
  private swing(dt: number): void {
    const L = this.locks!, now = L.now, R = 0.2, head = this.bones[J.head].matrixWorld; now.set(this.skeleton.now); if (dt <= 0) return;
    vA.set(0, -1, -0.12).transformDirection(head); vB.setFromMatrixPosition(head); vC.copy(vB).addScaledVector(vA, R); // where the tips would be if the hair were stiff
    if (!this.swung || this.tip.distanceTo(vC) > 0.45) { this.swung = true; this.tip.copy(vC); this.tipSpeed.set(0, 0, 0); }
    for (let left = Math.min(dt, 0.1); left > 1e-5; left -= 1 / 60) { const h = Math.min(left, 1 / 60), v = this.tipSpeed, p = this.tip; v.x += (vC.x - p.x) * 58 * h; v.y += ((vC.y - p.y) * 58 - 9.8) * h; v.z += (vC.z - p.z) * 58 * h; v.multiplyScalar(Math.exp(-6.5 * h)); vD.copy(p); p.addScaledVector(v, h).sub(vB).setLength(R).add(vB); v.subVectors(p, vD).divideScalar(h); }
    vD.subVectors(this.tip, vB).normalize(); const a = this.root.rotation.y, c = Math.cos(a), s = Math.sin(a), turn = (v: Vector3) => v.set(v.x * c - v.z * s, v.y, v.x * s + v.z * c); turn(vA); turn(vD); // into the person's space
    const dot = Math.min(1, vA.dot(vD)), angle_ = Math.acos(dot), most = 0.5; if (angle_ < 1e-3) { now.copyWithin(TIPS * 16, J.head * 16, J.head * 16 + 16); return; }
    vC.crossVectors(vA, vD).normalize(); axisAngle(e4, vC.x, vC.y, vC.z, Math.min(angle_, most)); const [x, y, z, w] = e4, P = this.sk.P, hx = P[J.head * 3], hy = P[J.head * 3 + 1], hz = P[J.head * 3 + 2];
    for (let k = 0; k < 4; k++) { const o = J.head * 16 + k * 4, t = TIPS * 16 + k * 4, q = k === 3 ? 1 : 0, ux = now[o] - hx * q, uy = now[o + 1] - hy * q, uz = now[o + 2] - hz * q, cx = 2 * (y * uz - z * uy), cy = 2 * (z * ux - x * uz), cz = 2 * (x * uy - y * ux); now[t] = ux + w * cx + y * cz - z * cy + hx * q; now[t + 1] = uy + w * cy + z * cx - x * cz + hy * q; now[t + 2] = uz + w * cz + x * cy - y * cx + hz * q; now[t + 3] = q; }
  }
  /** Hands the pose to the graphics card for the next picture, `dt` after the last one. */
  show(dt = 1 / 60): void {
    for (const s of this.locks ? [this.skeleton, this.locks] : [this.skeleton]) { s.last.set(s.shown); s.shown.set(s.now); } this.shapes();
    const b = this.blobs; if (!b) return; b.lids = Math.max(this.face.now.blinkLeft ?? 0, this.face.now.blinkRight ?? 0); b.last.set(b.now); b.now.set(this.skeleton.now); const tip = this.locks ? TIPS : J.head; b.now.set((this.locks ?? this.skeleton).now.subarray(tip * 16, tip * 16 + 16), TIP * 16); this.trail(b.now, dt);
  }
  /**
   * Where the joints that cloth hangs on were a tenth of a second ago, as seen from where he stands now: a coat comes after a turn and after a stride, but does not stay behind because
   * somebody walks on evenly. After a cut there is no before.
   */
  private readonly past: { age: number; turn: Quaternion; at: Vector3; m: Float32Array }[] = [];
  private trail(now: Float32Array, dt: number): void {
    const P = this.past, r = this.root; for (const p of P) p.age += dt; if (P.length && P[0].at.distanceTo(vA.setFromMatrixPosition(r.matrixWorld)) > 1.5) P.length = 0;
    const e: (typeof P)[0] = P.length > 1 && P[P.length - 2].age > 0.11 ? P.pop()! : { age: 0, turn: new Quaternion(), at: new Vector3(), m: new Float32Array(LATE.length * 16) }; e.age = 0; e.turn.setFromRotationMatrix(r.matrixWorld); e.at.setFromMatrixPosition(r.matrixWorld); LATE.forEach((j, i) => e.m.set(now.subarray(j * 16, j * 16 + 16), i * 16)); P.unshift(e);
    let k = 0; while (k < P.length - 1 && P[k + 1].age <= 0.1) k++; const a = P[k], c = P[Math.min(k + 1, P.length - 1)], u = c.age > a.age ? clamp((0.1 - a.age) / (c.age - a.age), 0, 1) : 0, back = Q1.copy(e.turn).invert();
    for (const [p, w] of [[a, 1 - u], [c, u]] as const) { M1.makeRotationFromQuaternion(Q2.copy(back).multiply(p.turn)); for (let i = 0; i < LATE.length; i++) { const o = (TIP + 1 + i) * 16; M2.fromArray(p.m, i * 16).premultiply(M1); for (let n = 0; n < 16; n++) now[o + n] = (p === a ? 0 : now[o + n]) + M2.elements[n] * w; if (a === c) for (let n = 0; n < 16; n++) now[o + n] = M2.elements[n]; } if (a === c) break; }
  }
  /** The recorded motions, mixed, with this one's ways and mood. */
  private motion(sk: Skeleton80): void {
    const q = sk.q; q.fill(0); sk.hips.fill(0); sk.t.fill(0);
    // --- legs and trunk: standing or doing something, mixed with walking
    const w = this.base.length ? Math.max(this.walk, smooth(this.crouch)) : 1; let W = 0;
    for (const l of this.base) W += smooth(l.w); // no movement of the whole body stops dead at the end of a fade
    if (W > 0 && w < 1) for (const l of this.base) if (l.w > 0) {
      const o = overlap(l), u = o ? smooth((l.t - l.until + o) / o) : 0, K = (smooth(l.w) / W) * (1 - w); // its end goes over into its beginning
      for (let i = 0; i < (u > 0 ? 2 : 1); i++) { const t = i ? l.t - l.until + o + l.from : l.t, k = K * (i ? u : 1 - u); if (l.mirror) { const x = sk.hips[0]; this.q3.fill(0); l.clip.sample(t, 1, this.q3); addMirrored(this.q3, k, q); l.clip.hips(t, k, this.proto.hip, sk.hips); sk.hips[0] = 2 * x - sk.hips[0]; } else { l.clip.sample(t, k, q); l.clip.hips(t, k, this.proto.hip, sk.hips); } if (l.aside) { sk.hips[0] -= l.aside[0] * k; sk.hips[2] -= l.aside[1] * k; } l.clip.faces(t, k, sk.t); }
    }
    if (w > 0 || W <= 0) this.gait.sample(W > 0 ? w : 1, q, sk.hips, null);
    if (this.ducked > 0 && this.squat) { const k = smooth(this.ducked), t = (this.breath * 0.4) % this.squat.seconds; for (let i = 0; i < N * 4; i++) q[i] *= 1 - k; for (let i = 0; i < 3; i++) sk.hips[i] *= 1 - k; this.squat.sample(t, k, q); this.squat.hips(t, k, this.proto.hip, sk.hips); }
    for (let i = 0; i < N; i++) { const o = i * 4, l = Math.hypot(q[o], q[o + 1], q[o + 2], q[o + 3]); if (l > 1e-6) { q[o] /= l; q[o + 1] /= l; q[o + 2] /= l; q[o + 3] /= l; } else q[o + 3] = 1; }
    if (this.walk > 0.05) this.manner(q);
    this.stance.crossed(q, this.folded ?? undefined, this.q2, this.q3, ARMS, mixQ); if (this.afloat) this.afloat.pose(q, sk.hips, this.proto.hip);
    // --- the upper body may do something else
    for (const l of this.uppers) if (l.w > 0.002) {
      const p = this.q2, m = l.mask ?? UPPER, k = smooth(l.w), o = overlap(l), u = o ? smooth((l.t - l.until + o) / o) : 0; p.fill(0); l.clip.sample(l.t, 1 - u, p); if (u > 0) { l.clip.sample(l.t - l.until + o + l.from, u, p); for (let j = 0; j < N * 4; j += 4) { const n = Math.hypot(p[j], p[j + 1], p[j + 2], p[j + 3]) || 1; for (let c = 0; c < 4; c++) p[j + c] /= n; } } this.h2.fill(0);
      for (let j = 0; j < N; j++) { const a = k * m[j]; if (a > 0.002) mixQ(q, j * 4, p, j * 4, a); }
      if (l.clip.face.length) { for (let j = 55 * 3; j < N * 3; j++) sk.t[j] *= 1 - k; l.clip.faces(l.t, k, sk.t); }
    }
    this.posture(sk);
  }

  /** How this one walks: wider or tighter arms, toes in or out. */
  private manner(q: Float32Array): void {
    const k = this.walk, s = 1 + (this.ways.swing - 1) * k * (1 - this.gait.exact); // a walk he was told is as it was recorded: a hand at the ear, on the hip or on a stick has to get there
    for (const n of SWING) scaleAbout(q, J[n] * 4, s, n);
    for (const side of SIDES) { euler(e4, 0, (side === 'left' ? 1 : -1) * this.ways.toes * k, 0); pre(q, J[side + 'UpperLeg'] * 4, e4); }
  }
  /** How his mood bends him just now. */ private readonly bearing: [number, number, number] = [0, 0, 0];
  /** Breath, stoop, mood and jolts, laid over every motion. */
  private posture(sk: Skeleton80): void {
    const { q } = sk;
    const b = Math.sin(this.breath) * 0.5 + 0.5, deep = this.mood === 'scared' ? 2 : this.mood === 'tired' || this.mood === 'hurt' ? 1.6 : 1, f = this.flinch, m = this.bearing, [lf, ls, lt] = this.lean;
    const up = smooth((sk.hips[1] / this.proto.hip - 0.3) * 6) * (this.afloat ? 1 - this.afloat.flat : 1); // whoever lies neither stoops nor hangs his head
    let wf = 0, ws = 0, wt = 0, hd = 0, ht = 0, hl = 0; for (const o of this.workers) { const a = o.trunk, h = o.head; if (a) { wf += a[0] * RAD; ws += a[1] * RAD; wt += a[2] * RAD; } if (h) { hd += h[0] * RAD; ht += h[1] * RAD; hl += h[2] * RAD; } } wf += this.bow.trunk * RAD;
    const bend = (this.ways.stoop + m[0]) * up + lf + f[0] + this.crouch * 0.12 + wf, side = ls + f[1] + ws, turn = lt + f[2] + wt, nod = m[1] * up;
    euler(e4, bend * 0.4, turn * 0.35, -side * 0.45); pre(q, J.spine * 4, e4);
    euler(e4, bend * 0.35, turn * 0.35, -side * 0.35); pre(q, J.chest * 4, e4);
    euler(e4, bend * 0.25 - 0.014 * b * deep, turn * 0.3, -side * 0.2); pre(q, J.upperChest * 4, e4);
    euler(e4, -bend * 0.45 + nod * 0.5 + f[3] * 0.5 + this.ways.chin * up + 0.01 * b + hd * 0.45, f[5] * 0.4 + ht * 0.45, side * 0.3 - f[4] * 0.4 - hl * 0.45); pre(q, J.neck * 4, e4);
    euler(e4, -bend * 0.35 + nod * 0.5 + f[3] * 0.5 + hd * 0.55, f[5] * 0.6 + ht * 0.55, side * 0.4 - f[4] * 0.6 - hl * 0.55); pre(q, J.head * 4, e4);
    for (const s of SIDES) { const k = s === 'left' ? 1 : -1; euler(e4, 0, 0, k * (0.016 * b * deep + m[2])); pre(q, J[s + 'Shoulder'] * 4, e4); }
    if (this.pressW > 0.02 && sk.hips[1] < this.proto.hip * 0.36) this.writhe(q, smooth(this.pressW));
    this.kneels(q, sk === this.sk ? Math.max(this.boundW, this.upW) : Math.max(this.bound, this.handsUp)); // how far his arms are by now only pictures know: for the rules what he was told counts
  }
  /** Whoever was told to kneel, in cuffs or with his hands up, holds himself upright and only bows his head: the recording is of somebody at work on the ground, and from behind he had no head. */
  private kneels(q: Float32Array, arms: number): void {
    let k = 0, all = 0; for (const l of this.base) { all += l.w; if (l.hold && l.clip.name === 'kneel_fix') k += l.w * smooth(l.t / 0.9); }
    k = all > 0 ? (k / all) * smooth(arms) : 0; if (k < 0.01) return;
    const pitch = (upTo: number[]): number => { g4[0] = g4[1] = g4[2] = 0; g4[3] = 1; for (const j of upTo) { qmul(h4, 0, g4, 0, q, j * 4); g4.set(h4); } axisOf(g4, 0, 0, 1, 0, v3); return Math.atan2(v3[2], v3[1]); }, lean = (j: number, a: number): void => { euler(e4, a, 0, 0); pre(q, j * 4, e4); };
    const trunk = [J.hips, J.spine, J.chest, J.upperChest], back = Math.min(0, 0.1 - pitch(trunk)) * k; lean(J.spine, back * 0.42); lean(J.chest, back * 0.33); lean(J.upperChest, back * 0.25);
    const nod = Math.min(0, 0.32 - pitch([...trunk, J.neck, J.head])) * k; lean(J.neck, nod * 0.5); lean(J.head, nod * 0.5);
  }
  /** Walking one way and facing another: the hips turn towards the way, the trunk stays. */
  private twistLegs(): void {
    const sk = this.sk, a = this.legYaw; axisAngle(e4, 0, 1, 0, a); sk.turn(J.hips, e4); for (const j of [J.spine, J.chest, J.upperChest]) { axisAngle(e4, 0, 1, 0, -a * (j === J.spine ? 0.3 : 0.35)); sk.turn(j, e4); }
  }

  /** The floor has moved and he with it (world/carry.ts): what his feet know of places goes along, or he would leave them where the deck was. `turn`: about the vertical, as three.js counts. */
  carry(m: Matrix4, turn: number): void {
    const e = m.elements, y = this.root.position.y, c = Math.cos(turn), s = Math.sin(turn), X = (x: number, z: number): number => e[0]! * x + e[4]! * y + e[8]! * z + e[12]!, Z = (x: number, z: number): number => e[2]! * x + e[6]! * y + e[10]! * z + e[14]!, up = e[1]! * this.root.position.x + e[5]! * y + e[9]! * this.root.position.z + e[13]! - y;
    for (const f of this.feet) {
      let x = f.x, z = f.z; f.x = X(x, z); f.z = Z(x, z); x = f.bx; z = f.bz; f.bx = X(x, z); f.bz = Z(x, z); f.yaw += turn; x = f.ox; z = f.oz; f.ox = x * c + z * s; f.oz = z * c - x * s; x = f.sx; z = f.sz; f.sx = x * c + z * s; f.sz = z * c - x * s;
      for (let i = 0; i < 6; i += 2) { x = f.sole[i]!; z = f.sole[i + 1]!; f.sole[i] = X(x, z); f.sole[i + 1] = Z(x, z); } if (f.tread !== undefined) f.tread += up; if (f.went) { x = f.went.x; z = f.went.z; f.went.x = X(x, z); f.went.z = Z(x, z); if (f.went.lands !== undefined) f.went.lands += up; }
    }
    const x = this.lastX, z = this.lastZ; this.lastX = X(x, z); this.lastZ = Z(x, z); for (const s of SIDES) { this.outAt[s].applyMatrix4(m); this.out[s]?.applyMatrix4(m); } // what a hand of his is stretched out to goes along as well
  }
  /** Forgets where his feet stood: from now on they stand where he has them. */
  replant(): void { for (const f of this.feet) f.seen = f.on = false; }
  /** No leg is twisted further than this: a foot that stands goes round on its ball. */
  private pivot(f: Foot, wyaw: number): void { const to = wyaw + Math.sign(f.oyaw) * TWIST, r = 0.13 * this.scale[0]; f.x += (Math.sin(f.yaw) - Math.sin(to)) * r; f.z += (Math.cos(f.yaw) - Math.cos(to)) * r; f.yaw = to; f.oyaw = Math.sign(f.oyaw) * TWIST; }
  /** The floor under his middle went up or down by so much in one step, as at a kerb: he and his feet stay at the height they had, and get to the new one by and by. */
  rose(by: number, dt: number): void { const most = 0.7 * dt, over = by - clamp(by, -most, most); if (Math.abs(over) < 1e-4 || Math.abs(by) > 0.6) return; this.sink = clamp(this.sink - over, -0.4, 0.4); for (const f of this.feet) f.y = clamp(f.y - over, -0.6, 0.6); }
  /** Feet: they stay where they came down, find the ground, and take small steps when the body has turned or drifted away. */
  private stand(dt: number): void {
    const sk = this.sk, P = sk.P, root = this.root, X = root.position.x, Y = root.position.y, Z = root.position.z, yaw = root.rotation.y, c = Math.cos(yaw), s = Math.sin(yaw), [sw, sh] = this.scale;
    if (!(Math.abs(X - this.lastX) < 1.2 && Math.abs(Z - this.lastZ) < 1.2)) for (const f of this.feet) f.seen = false; // moved by a cut
    this.lastX = X; this.lastZ = Z;
    const walking = this.walk > 0.35 && Math.hypot(this.forward, this.sideways) > 0.08, low = Math.min(P[J.leftFoot * 3 + 1], P[J.rightFoot * 3 + 1]), lying = (!this.over && !this.benched && P[J.hips * 3 + 1] < this.proto.hip * 0.36) || !!this.wheel;
    const halts = this.strode && !walking; this.strode = walking; let sink = 0, carried = 0; const own = walking || lying ? null : this.tread(), want: { x: number; y: number; z: number; yaw: number; lift: number }[] = [];
    for (const f of this.feet) {
      const j = J[f.left ? 'leftFoot' : 'rightFoot'], ax = P[j * 3] * sw, az = P[j * 3 + 2] * sw, wx = X + ax * c + az * s, wz = Z - ax * s + az * c;
      axisOf(sk.Q, j * 4, 0, 0, 1, v3); const wyaw = yaw + Math.atan2(v3[0], v3[2]);
      if (!f.seen) { f.seen = true; f.on = false; f.ox = f.oz = f.oyaw = 0; f.step = -1; f.y = this.floorAt(wx, wz, Y, f); }
      let lift = 0;
      const near = P[j * 3 + 1] < low + 0.05;
      if (lying) { f.on = false; if (f.step >= 0) { f.step += dt / 0.26; const u = smooth(f.step); f.ox = f.sx * (1 - u); f.oz = f.sz * (1 - u); f.oyaw = f.syaw * (1 - u); lift = lifted(f); if (f.step >= 1) f.step = -1; } /* a step that is under way while he gets down comes to its end */ else { const k = Math.exp(-dt * 7); f.ox *= k; f.oz *= k; f.oyaw *= k; } }
      else if (walking) {
        const stands = this.gait.planted(f.left), down = stands && !f.spent; if (!stands) f.spent = false;
        if (f.step >= 0) { // left behind, by a quick turn: it is lifted and comes after, it does not jump
          f.step += dt / 0.26; const u = smooth(f.step); f.ox = f.sx * (1 - u); f.oz = f.sz * (1 - u); f.oyaw = f.syaw * (1 - u); lift = lifted(f); f.on = false; if (f.step >= 1) f.step = -1;
        } else if (down) { if (!f.on) { f.on = true; f.ball = false; f.x = wx + f.ox; f.z = wz + f.oz; f.yaw = wyaw + f.oyaw; f.fell = true; this.onStep?.(f.left, f.x, f.z); }
          // A foot rolls: first the heel stays where it is, then the ball.
          const roll = smooth((this.gait.stance(f.left) - 0.12) / 0.3), t = j + 1, tx = P[t * 3] * sw - ax, tz = P[t * 3 + 2] * sw - az, yy = yaw + f.oyaw, ux = wx + tx * Math.cos(yy) + tz * Math.sin(yy), uz = wz - tx * Math.sin(yy) + tz * Math.cos(yy); if (!f.ball) { if (roll > 0) { f.ball = true; f.bx = ux + f.ox; f.bz = uz + f.oz; } }
          f.ox = (f.x - wx) * (1 - roll) + (f.ball ? (f.bx - ux) * roll : 0); f.oz = (f.z - wz) * (1 - roll) + (f.ball ? (f.bz - uz) * roll : 0); f.oyaw = angle(f.yaw - wyaw); if (Math.abs(f.oyaw) > TWIST) this.pivot(f, wyaw); if (this.gait.stance(f.left) > 0.7 && Math.hypot(f.ox, f.oz) > 0.07 && this.walk > 0.97 && Math.hypot(this.forward, this.sideways) > this.gait.full) f.spent = true; /* it has done its work and is on its way already: held back any longer the leg would be drawn out straight, and snap */ if (Math.hypot(f.ox, f.oz) > 0.3) { f.step = 0; f.sx = f.ox; f.sz = f.oz; f.syaw = f.oyaw; f.high = 0.06; f.on = false; } }
        else if (f.on && (Math.hypot(f.ox, f.oz) > 0.05 || Math.abs(f.oyaw) > 0.25 || this.walk < 0.9 /* while he sets off the recording is only half there and lifts it by half */)) { f.step = 0; f.sx = f.ox; f.sz = f.oz; f.syaw = f.oyaw; f.high = Math.max(0.08 * smooth(1.6 - Math.hypot(this.forward, this.sideways) / this.gait.full * 2), 0.09 * Math.min(1, (1 - this.walk) * 1.6), Math.min(0.06, Math.hypot(f.ox, f.oz) * 0.3)); /* who has all but come to a stand lifts it by himself */ f.on = false; }
        else { f.on = false; const k = Math.exp(-dt * 11); f.ox *= k; f.oz *= k; f.oyaw *= k; }
      } else if (own) { // the recording says when a foot stands; while it does, that part of the sole stays where it is that moves least: so he may turn on heel or ball, and nothing slides
        const other = this.feet[f.left ? 1 : 0], down = own.clip.down(f.left !== !!own.mirror, own.t), S = f.sole, was = f.known, t = j + 1; let low3 = 1e9, best = 1e9, bx = 0, bz = 0;
        for (let i = 0; i < 3; i++) { if (i === 1) { v3[0] = v3[1] = v3[2] = 0; } else axisOf(sk.Q, (i ? t : j) * 4, 0, i ? 0 : -0.1, i ? 0.075 : -0.055, v3); const o = (i ? t : j) * 3, px = (P[o] + v3[0]) * sw, pz = (P[o + 2] + v3[2]) * sw, x = X + px * c + pz * s, z = Z - px * s + pz * c; low3 = Math.min(low3, (P[o + 1] + v3[1]) * sh - (i ? 0.012 : 0)); const dx = x - S[i * 2], dz = z - S[i * 2 + 1], d = Math.hypot(dx, dz); if (d < best) { best = d; bx = dx; bz = dz; } S[i * 2] = x; S[i * 2 + 1] = z; } f.known = true; f.falls = Math.max((f.falls ?? 0) * Math.exp(-dt * 3), was && f.low !== undefined ? (f.low - low3) / Math.max(dt, 1e-3) : 0);
        if (f.step >= 0) { f.step += dt / 0.32; const u = smooth(f.step); f.ox = f.sx * (1 - u); f.oz = f.sz * (1 - u); f.oyaw = f.syaw * (1 - u); lift = lifted(f); if (f.step >= 1) { f.step = -1; this.onStep?.(f.left, wx, wz, 0.5); } }
        else if (down) {
          if (was && best < 0.2) { f.ox -= bx; f.oz -= bz; } if (!f.on && was) { this.onStep?.(f.left, wx + f.ox, wz + f.oz, f.falls); f.falls = 0; } f.oyaw *= Math.exp(-dt * 3); const far = Math.hypot(f.ox, f.oz); if (far > 0.34) { const k = far > 0.95 ? 0.34 / far : Math.max(0.34 / far, 1 - dt * 5); f.ox *= k; f.oz *= k; } /* it comes nearer, and is not there at once */
          if ((far > (this.over?.floor ? 0.34 : 0.13) || Math.abs(f.oyaw) > 0.5) && other.step < 0) { f.step = 0; f.high = 0.055; f.sx = f.ox; f.sz = f.oz; f.syaw = f.oyaw; } // it stood somewhere else when this began
        } else { const k = Math.exp(-dt * 7); f.ox *= k; f.oz *= k; f.oyaw *= k; }
        f.low = low3; const near = this.over ? Math.min(Math.abs(low3 + this.over.by * sh), Math.abs(low3 + this.over.by * sh - this.over.high)) : 0, flat = this.over ? (near > 0.1 ? 0 : clamp(Math.abs(low3 + this.over.by * sh) < Math.abs(low3 + this.over.by * sh - this.over.high) ? -low3 - this.over.by * sh : this.over.high - low3 - this.over.by * sh, -0.09, 0.09)) : clamp(-low3, -0.09, 0.09); const lifts = was && !this.over && own.w < 1 ? Math.sin(Math.PI * own.w) * Math.min(this.benched ? 0.05 : 0.025, (best / Math.max(dt, 1e-3)) * 0.05) : 0; /* while one movement goes over into another the foot that changes its place is lifted, not pushed over the floor: from one way of sitting into another, or where a recording begins in the middle of a step */ f.raise += ((down ? flat : this.over ? 0 : Math.max(0, flat) + lifts) - f.raise) * ease(flat > f.raise ? 45 : down ? 16 : 10, dt); /* out of the ground at once, down to it softly */ lift += f.raise; f.on = down && f.step < 0; f.x = wx + f.ox; f.z = wz + f.oz; f.yaw = wyaw + f.oyaw; f.ball = false;
      } else {
        const other = this.feet[f.left ? 1 : 0]; if (halts && f.on) { f.x = wx + f.ox; f.z = wz + f.oz; f.yaw = wyaw + f.oyaw; } else if (halts && f.step < 0) { f.step = 0; f.sx = f.ox; f.sz = f.oz; f.syaw = f.oyaw; f.high = 0.05 + 0.11 * Math.min(1, Math.hypot(ax - (f.left ? 0.09 : -0.09), az) * 2); } // he has come to a stand: on the ball of this foot, there it is and not where its heel was; or with this foot in the air, and then he puts it down
        if (f.step >= 0) { // a small step to where the body wants the foot
          if (f.high < 0.05 && Math.hypot(f.ox, f.oz) > 0.05) f.high += (0.065 - f.high) * ease(16, dt); f.step += dt / (0.34 - 0.11 * Math.min(1, Math.abs(this.turning) / 200)); const u = smooth(f.step); f.ox = f.sx * (1 - u); f.oz = f.sz * (1 - u); f.oyaw = f.syaw * (1 - u); lift = lifted(f);
          if (f.step >= 1) { f.step = -1; f.on = true; f.ball = false; /* where its ball stood on the last walk is over: whoever sets off in the next picture would throw his foot back there */ f.x = wx; f.z = wz; f.yaw = wyaw; f.ox = f.oz = f.oyaw = 0; this.onStep?.(f.left, wx, wz); }
        } else if (near || f.on) {
          if (!f.on || f.ball) { f.on = true; f.ball = false; f.x = wx + f.ox; f.z = wz + f.oz; f.yaw = wyaw + f.oyaw; }
          f.oyaw = angle(f.yaw - wyaw); if (Math.abs(f.oyaw) > TWIST) this.pivot(f, wyaw); f.ox = f.x - wx; f.oz = f.z - wz;
          const off = Math.hypot(f.ox, f.oz) / 0.13 + Math.abs(f.oyaw) / 0.42, theirs = Math.hypot(other.ox, other.oz) / 0.13 + Math.abs(other.oyaw) / 0.42;
          if (off > 1 && other.step < 0 && off >= theirs) { f.step = 0; f.high = 0.05 + 0.05 * Math.min(1, Math.hypot(f.ox, f.oz) * 3); f.sx = f.ox; f.sz = f.oz; f.syaw = f.oyaw; f.on = false; if (Math.hypot(f.ox, f.oz) > 0.7) { f.sx = f.sz = 0; f.ox = f.oz = 0; } }
        } else { f.on = false; const k = Math.exp(-dt * 9); f.ox *= k; f.oz *= k; f.oyaw *= k; }
      }
      const gx = wx + f.ox, gz = wz + f.oz, ux0 = Math.sin(wyaw + f.oyaw), uz0 = Math.cos(wyaw + f.oyaw), g = this.over ? (own ? this.higher(f, gx, gz, Y, this.over) : 0) : walking && (!f.on || (f.went && f.tread === undefined)) ? this.ahead(gx, gz, Y, f, ux0, uz0, dt) : walking && f.on && f.tread !== undefined && Math.abs(f.tread - Y) < 0.4 ? f.tread - Y : !walking && f.step >= 0 && !own ? this.floorAt(wx, wz, Y, f, Math.sin(wyaw) * 0.1, Math.cos(wyaw) * 0.1) /* a small step goes to the height it will land on, whatever it passes over */ : this.stays(f, walking, this.floorAt(gx, gz, Y, f, ux0 * 0.1, uz0 * 0.1)); if (!walking || f.on) f.went = undefined; if (!walking || !f.on) f.tread = undefined; else f.tread ??= Y + g; // what it came down on stays under it, also when it rolls out over the edge of the next stair
      if (!own || Math.abs(g - f.y) < 0.01) f.soft = false; else if (g - f.y > 0.05) f.soft = true; // a recording swings or scuffs it against the foot of a bar stool
      if (this.over?.floor && own) { f.vy = 0; f.y += clamp(g - f.y, -dt * 7, dt * 7); } /* what it is told there changes as evenly as the recording; a spring would be late, and he would tread through the deck */ else if (f.soft || !f.on && (this.over || walking || f.step >= 0 /* a small step on the spot, at the edge of a kerb: for one picture the ground is up there, and in the next it is not */)) { const k = f.soft ? 15 : 23, t = Math.min(dt, 0.05); f.vy += ((g - f.y) * k * k - f.vy * 2 * k) * t; f.y += f.vy * t; } else { const was = f.y; f.y += clamp(g - f.y, -dt * 2.6, dt * 3.4); f.vy = clamp((f.y - was) / Math.max(dt, 1e-3), -1.5, 1.5); } if (!own) { f.known = false; let deep = 0; if ((walking || this.walk > 0.02) && P[j * 3 + 1] < 0.24) { axisOf(sk.Q, j * 4, 0, -0.1, -0.055, v3); deep = P[j * 3 + 1] + v3[1]!; axisOf(sk.Q, (j + 1) * 4, 0, 0, 0.075, v3); deep = clamp(-Math.min(deep, P[(j + 1) * 3 + 1] + v3[1]! - 0.012) * sh, 0, 0.09); } /* the toes of somebody else's step do not go into the ground */ f.raise = deep > 0 && deep > f.raise ? Math.min(deep, f.raise + dt * 0.9) : f.raise + (deep - f.raise) * ease(12, dt); lift += f.raise; }
      if (walking) { const w = f.on ? 0.02 + smooth(Math.min(1, this.gait.stance(f.left) / 0.35)) * smooth(Math.min(1, (1 - this.gait.stance(f.left)) / 0.25)) : 0; carried += w; sink += w * f.y; } else if (f.on || !this.over?.floor /* a leg that swings lower than it was recorded does not take his hips along */) sink = Math.min(sink, f.y + Math.min(0, f.raise));
      want.push({ x: gx, y: f.y, z: gz, yaw: f.oyaw, lift });
    }
    // As he walks his hips go by the leg that carries him, not by the one that is still a stair below, or he would climb with his knees bent; how far down they have to come for both to reach is seen to below.
    if (!walking) this.sink += (sink - this.sink) * ease(13, dt); else { const k = 14, h = Math.min(dt, 0.05); this.heave += (carried > 0 ? (sink / carried - this.sink) * k * k - this.heave * 2 * k : -this.heave * k) * h; this.sink += this.heave * h; } if (!walking) this.heave = 0;
    let flat = 0; const floor = (x: number, z: number): number => { if (!this.ground) return 0; const u = x * sw, v = z * sw, g = this.ground(X + u * c + v * s, Z - u * s + v * c, Y).y - Y; return Math.abs(g) < 0.5 ? g / sh : 0; };
    if (lying && !this.wheel) { // the lowest part of the body rests on the ground, whatever the ground is like there; of somebody who lies flat, back or belly
      this.rolled += ((this.rolls ? 1 : 0) - this.rolled) * ease(9, dt); flat = this.limp ? 0 : (1 - this.rolled) * flatness(sk) * smooth((0.36 - P[J.hips * 3 + 1] / this.proto.hip) / 0.12) * smooth((0.5 - P[J.upperChest * 3 + 1] / this.proto.hip) / 0.2) /* who squats and bends over has a level back as well */; /* the ground gets hold of him as he comes down to it, not all at once */ let gap = 1e9; if (flat < 1) for (const [j, r] of REST) { const x = P[j * 3], z = P[j * 3 + 2], h = P[j * 3 + 1] - r; gap = Math.min(gap, (h - (h < 0.25 ? floor(x, z) : 0)) * sh); } if (flat > 0) { level(sk, this.proto, floor, flat); const own = clearance(sk, this.proto, floor) * sh; gap = flat < 1 ? gap + (own - gap) * flat : own; }
      this.sink += (-gap - this.sink) * ease(16, dt);
    } else if (this.wheel) this.sink = 0;
    this.seatNow += (this.seat - this.seatNow) * ease(5, dt); const down = this.seat || Math.abs(this.seatNow) > 1e-3 ? smooth((this.proto.hip * 0.97 - P[1]) / Math.max(0.06, this.proto.hip * 0.97 - this.seatWas - 0.11)) : 0 /* it only counts as far as he is down on it: before that he stands on the floor like anybody */, dry = this.afloat ? 1 - this.afloat.w : 1, drop = dry * (this.sink + this.seatNow * down - this.crouch * (1 - this.ducked) * 0.16 * sh); // creeping along: knees well bent
    if (Math.abs(drop) > 1e-4) { sk.hips[1] += drop / sh; P[1] = sk.hips[1]; sk.below(0); }
    if (flat > 0) settle(sk, this.proto, floor, flat, 1 - 0.8 * smooth(this.pressW) * smooth(Math.sin(this.breath * 0.23 + 1) * 1.7 - 0.7), 1 - Math.max(this.pressW, this.boundW), this.rest, ease(9, dt)); else this.rest.fill(0); // somebody who is hurt lifts his head now and then, to look
    if (this.minds || this.roomNow.left + this.roomNow.right < 1.98) this.spare(dt);
    if (lying) { this.dip = 0; return; }
    // A foot that stands further away than its leg is long: he goes down at the hips for it, as everybody does, and the leg never snaps from straight to bent.
    const legs = this.feet.map((f, i) => { const t = want[i], side = f.left ? 'left' : 'right', a = J[side + 'UpperLeg'], b = J[side + 'LowerLeg'], j = J[side + 'Foot'], dx = t.x - X, dz = t.z - Z, A = a * 3, B = b * 3, F = j * 3; return { a, b, j, x: (dx * c - dz * s) / sw, z: (dx * s + dz * c) / sw, y: P[F + 1] - drop / sh + (t.y + t.lift) / sh, long: Math.hypot(P[B] - P[A], P[B + 1] - P[A + 1], P[B + 2] - P[A + 2]) + Math.hypot(P[F] - P[B], P[F + 1] - P[B + 1], P[F + 2] - P[B + 2]), own: Math.hypot(P[F] - P[A], P[F + 1] - P[A + 1], P[F + 2] - P[A + 2]) }; });
    let dip = 0; if (!this.wheel && !this.sitting) for (const l of legs) { const A = l.a * 3, flat2 = (l.x - P[A]) ** 2 + (l.z - P[A + 2]) ** 2, most = Math.max(l.own, l.long * 0.985); dip = Math.max(dip, P[A + 1] - l.y - Math.sqrt(Math.max(0, most * most - flat2))); }
    this.dip += (Math.min(walking && this.gait.stride ? 0.3 : 0.1 * smooth((P[J.hips * 3 + 1] / this.proto.hip - 0.36) / 0.12) /* whoever crawls drags his feet: he does not go down for them */, dip) - this.dip) * ease(dip > this.dip ? 20 : 8, dt); if (this.dip > 1e-4) { sk.hips[1] -= this.dip; P[1] = sk.hips[1]; sk.below(0); }
    const held = dry * (this.benched || this.over || this.wheel ? 1 : smooth((P[J.hips * 3 + 1] / this.proto.hip - 0.36) / 0.11)); // whoever is nearly down on the ground does not stand on his feet any more
    this.feet.forEach((f, i) => {
      const t = want[i], { a, b, j, long } = legs[i]; let { x: mx, y: my, z: mz } = legs[i]; if (held < 1) { mx = P[j * 3] + (mx - P[j * 3]) * held; my = P[j * 3 + 1] + (my - P[j * 3 + 1]) * held; mz = P[j * 3 + 2] + (mz - P[j * 3 + 2]) * held; }
      if (Math.abs(mx - P[j * 3]) + Math.abs(mz - P[j * 3 + 2]) + Math.abs(my - P[j * 3 + 1]) + Math.abs(t.yaw) < 1e-4 && f.slope[1] > 0.999) return;
      if (Math.abs(t.yaw) > 1e-3 || f.slope[1] < 0.999) { // toes keep their direction and follow the slope
        axisAngle(e4, 0, 1, 0, t.yaw); const n = f.slope, lx = n[0] * c - n[2] * s, lz = n[0] * s + n[2] * c, flat = P[j * 3 + 1] < 0.2 ? 0.8 : 0.3; between(g4, 0, 1, 0, lx * flat, 1 - (1 - n[1]) * flat, lz * flat); qmul(h4, 0, g4, 0, e4, 0); qmul(e4, 0, h4, 0, sk.Q, j * 4); sk.setQ(j, e4);
      }
      const A = a * 3, hx = P[A], hy = P[A + 1], hz = P[A + 2], far = Math.hypot(mx - hx, my - hy, mz - hz), room = long * 0.03, over = far - (long - room); if (over > 0) { const k = 1 + ((long - room + room * (1 - Math.exp(-over / room))) / far - 1) * Math.min(1, (Math.hypot(f.ox, f.oz) + t.lift + Math.abs(t.y) + this.dip) / 0.05); mx = hx + (mx - hx) * k; my = hy + (my - hy) * k; mz = hz + (mz - hz) * k; }
      sk.reach(a, b, j, mx, my, mz);
    });
  }
  /** A foot that was so high in the recording is higher or lower here by as much as the thing is that he goes over; and one that swings does not go through it. */
  private higher(f: Foot, x: number, z: number, Y: number, o: NonNullable<Body['over']>): number {
    if (o.floor) { const low = Math.max(0, f.low ?? 0); return (o.floor(x, z) - Y + (low < o.high ? low * (o.real / Math.max(0.05, o.high) - 1) : o.real - o.high)) * this.part; }
    const low = f.low ?? 0, by = o.by * this.scale[1], a = Math.max(0, low + by), g = (a < o.high ? a * (o.real / Math.max(0.05, o.high) - 1) : o.real - o.high) - (o.up - by), top = !f.on && o.real < 3 && this.ground ? this.ground(x, z, Y + 0.9).y - Y : -9, up = top + 0.03 - low; return (top > 0.05 && top < o.real - o.up + 0.06 ? Math.max(g, up * (1 - smooth((up - 0.08) / 0.1))) /* a hand's breadth; whoever is further down is beside it */ : g) * this.part;
  }
  /** Metres he has gone down at the hips so that both legs get to where their feet stand. */
  private dip = 0;
  /** The movement he is in the middle of, if he takes steps in it. */
  private tread(): Layer | null { let own: Layer | null = null; for (const l of this.base) if (l.to > 0 && l.w > 0.02 && l.clip.treads && (!own || l.id > own.id)) own = l; for (const l of this.base) if (own && l.to > 0 && l.id > own.id) return null; return own; }
  /** Looks every quarter of a second whether an arm is in something, and draws it in as far as it takes. */
  private spare(dt: number): void {
    const { sk, room, roomNow } = this, P = sk.P, W = M6.copy(this.root.matrixWorld).scale(vx.set(...this.scale)), on = this.minds && !!this.free && !this.wheel && !this.held.left && !this.held.right, look = on && (this.roomIn -= dt) <= 0; if (look) this.roomIn = 0.25;
    for (const s of SIDES) {
      const u = J[s + 'UpperArm'], h = J[s + 'Hand']; vA.set(P[u * 3], P[u * 3 + 1], P[u * 3 + 2]); vB.set(P[h * 3], P[h * 3 + 1], P[h * 3 + 2]); if (look) { const f = this.free!(vC.copy(vA).applyMatrix4(W), vD.copy(vA).lerp(vB, 1.12).applyMatrix4(W)) * 1.12; room[s] = f > 0.94 ? 1 : Math.max(0.3, f - 0.14); } else if (!on) room[s] = 1;
      const k = (roomNow[s] += (room[s] - roomNow[s]) * ease(7, dt)); if (k > 0.99) continue; vB.lerpVectors(vA, vB, k); sk.reach(u, J[s + 'LowerArm'], h, vB.x, vB.y, vB.z, vA.x + (s === 'left' ? 0.4 : -0.4), vA.y - 0.15, vA.z - 0.1, 0.5 * (1 - k));
    }
  }
  /** The same for a foot that is on its way: it has to clear the edge of the next stair before it gets there, and stays up until it is past the edge of the last one. */
  private ahead(x: number, z: number, y: number, f: Foot, ux: number, uz: number, dt: number): number {
    // It looks no further than it will get: a foot that slows down has 0.35 m to go, times the square of its share of its top speed, as measured on our walks, fast and slow. So one that lands before a kerb does not rise for it. With five centimetres to go
    // it is decided on which stair it lands, and so it stays; in doubt the higher one, on its toes. Otherwise it went up and down again beside every edge.
    const was = f.went, v = was && dt > 0 ? Math.hypot(x - was.x, z - was.z) / dt : 0, slow = was && v < was.most ? v / was.most : 1; if (dt > 0 && !f.on) { const w = (f.went ??= { x, z, most: 0 }); w.x = x; w.z = z; w.most = Math.max(w.most, v); }
    const way = Math.atan2(this.sideways, this.forward) + this.root.rotation.y, far = Math.min(0.1 + 0.09 * Math.min(1, Math.hypot(this.forward, this.sideways)), 0.35 * slow * slow + 0.015), on = this.floorAt(x + Math.sin(way) * far, z + Math.cos(way) * far, y, f, ux * 0.1, uz * 0.1), here = this.floorAt(x, z, y, f, ux * 0.1, uz * 0.1), g = on - here > 0.04 && on - here < 0.3 ? on : here;
    if (!was) return g; if (slow > 0.6) was.lands = undefined; else if (slow < 0.4) was.lands ??= y + g; return was.lands !== undefined && Math.abs(was.lands - y) < 0.42 ? was.lands - y : g;
  }
  /** Height of the ground under a foot compared with where the person stands. */
  private floorAt(x: number, z: number, y: number, f: Foot, ax = 0, az = 0): number { // measured under the ball of the foot, which carries on stairs
    if (!this.ground || this.sitting) { f.slope[0] = f.slope[2] = 0; f.slope[1] = 1; return 0; }
    const g = this.ground(x + ax, z + az, y); f.slope[0] = g.nx; f.slope[1] = g.ny; f.slope[2] = g.nz;
    const h = g.y + (g.nx * ax + g.nz * az) / Math.max(0.3, g.ny) - y; if (h > 0.12 && h < 0.42 && h - f.y > 0.12) { const low = this.thin(x + ax, z + az, y, h); if (low !== null) { f.slope[0] = f.slope[2] = 0; f.slope[1] = 1; return Math.abs(low) < 0.42 ? low : 0; } } return Math.abs(h) < 0.42 ? h : 0;
  }
  /** Whoever turns on the spot next to a box is not lifted onto it by the tip of a shoe that comes over its edge: the foot stays on what it stands on. */
  private stays(f: Foot, walking: boolean, g: number): number { return !walking && f.on && f.step < 0 && g - f.y > 0.12 ? f.y : g; }
  /** The strut of a table, a rail, the leg of a chair: nobody stands on that, and a foot that passes over it does not hop up for two pictures. Says how high it is beside it. */
  private thin(x: number, z: number, y: number, h: number): number | null {
    const c = Math.cos(this.root.rotation.y) * 0.09, s = Math.sin(this.root.rotation.y) * 0.09; for (const [dx, dz] of [[s, c], [c, -s]] as const) { const most = Math.max(this.ground!(x + dx, z + dz, y).y, this.ground!(x - dx, z - dz, y).y) - y; if (h - most > 0.12) return most; } return null;
  }

  /** Eyes jump to it, the head follows and goes part of the way, the shoulders give a little. */
  private slump = 0;
  private look(dt: number): void {
    if (this.dead && this.sitting) { this.slump += (1 - this.slump) * ease(5, dt); for (const [j, a] of [[J.neck, 0.45], [J.head, 0.4]] as const) { axisOf(this.sk.Q, J.upperChest * 4, 1, 0, 0, v3); axisAngle(e4, v3[0], v3[1], v3[2], a * this.slump); this.sk.turn(j, e4); } return; }
    const sk = this.sk; let ty = 0, tp = 0; this.gazeW += (((this.gaze || this.stance.eyes) && !this.dead ? 1 - this.heeds : 0) - this.gazeW) * ease(5, dt);
    const down = this.stance.eyes, g = this.gaze ?? (down ? vE : null);
    if (g) { if (down) { v3[0] = down[0]; v3[1] = down[1]; v3[2] = down[2]; } else local(this, g, v3); const hx = sk.P[J.head * 3], hy = sk.P[J.head * 3 + 1] + 0.09, hz = sk.P[J.head * 3 + 2]; const dx = v3[0] - hx, dy = v3[1] - hy, dz = v3[2] - hz; ty = Math.atan2(dx, dz); tp = Math.atan2(dy, Math.hypot(dx, dz)); }
    // Where the chest already points, and which way the motion turns the head by itself: somebody who looks about in his recording and has something to look at must not look past it.
    axisOf(sk.Q, J.upperChest * 4, 0, 0, 1, v3); const upright = smooth((Math.hypot(v3[0], v3[2]) - 0.4) / 0.35), chest = Math.atan2(v3[0], v3[2]), rel = angle(ty - chest), share = this.gazeShare, reach = Math.abs(rel) > 2.3 ? 0 : 1; axisOf(sk.Q, J.head * 4, 0, 0, 1, v3); this.ownW += (reach - this.ownW) * ease(4, dt); const ownYaw = clamp(angle(Math.atan2(v3[0], v3[2]) - chest), -1.8, 1.8) * 0.85 * this.ownW, ownPitch = clamp(Math.asin(clamp(v3[1], -1, 1)), -0.9, 0.9) * 0.6 * this.ownW;
    const head = clamp(rel * share, -1.15, 1.15) * reach, pitch = clamp(tp * share, -0.6, 0.55) * reach, shoulders = clamp((Math.abs(rel) - 0.5) * 0.45, 0, this.wheel || this.stance.leaning > 0.3 ? 0.08 : 0.45) * Math.sign(rel) * reach * share; // hands on a wheel keep the shoulders in front of it, and a wall keeps them where they are
    const slow = ease(this.aim ? 12 : 5.5, dt); this.headYaw += (head - shoulders * 0.6 - this.headYaw) * slow; this.headPitch += (pitch - this.headPitch) * slow; this.bodyYaw += (shoulders - this.bodyYaw) * ease(2.6, dt);
    const k = this.gazeW * upright;
    if (k > 0.002) {
      // The motion's own head movement stays in part, so that nobody stares like a gun turret.
      const third = Math.abs(this.bodyYaw) > 0.002 ? (this.bodyYaw * k) / 3 : 0, c = Math.cos(third * 3), s = Math.sin(third * 3), put = (i: number, r: ArrayLike<number>): void => { for (let n = 0; n < 4; n++) bends[i * 4 + n] = r[n]; }; axisAngle(e4, 0, 1, 0, third); for (let i = 0; i < 3; i++) put(i, e4); axisOf(sk.Q, J.upperChest * 4, 1, 0, 0, v3); const ax = v3[0] * c + v3[2] * s, ay = v3[1], az = v3[2] * c - v3[0] * s;
      for (let i = 0; i < 2; i++) { const part = i ? 0.6 : 0.4; axisAngle(e4, ax, ay, az, (ownPitch - this.headPitch) * part * k); axisAngle(g4, 0, 1, 0, (this.headYaw - ownYaw) * part * k); qmul(h4, 0, g4, 0, e4, 0); put(3 + i, h4); } sk.chain(TRUNK, bends);
    }
    // --- eyes: what is left of the way after the head
    axisOf(sk.Q, J.head * 4, 0, 0, 1, v3); const hy = Math.atan2(v3[0], v3[2]), hp = Math.asin(clamp(v3[1], -1, 1)), ey = clamp(angle(ty - hy), -0.5, 0.5) * reach, ep = clamp(tp - hp, -0.35, 0.3) * reach, jump = ease(38, dt);
    if (Math.abs(ey - this.eyeYaw) > 0.35) this.face.wink();
    this.eyeYaw += (ey - this.eyeYaw) * jump; this.eyePitch += (ep - this.eyePitch) * jump;
    if (k > 0.01) for (const n of ['leftEye', 'rightEye']) { euler(e4, -this.eyePitch, this.eyeYaw, 0); mixQ(sk.q, J[n] * 4, e4, 0, k); sk.setQ(J[n], mulLocal(sk, J[n])); }
  }

  /** Arms: first what they carry and do, then what is done to them. */
  private hands(dt: number): void {
    this.stance.hands(this);
    this.boundW += (this.bound - this.boundW) * ease(5, dt); if (this.boundW < 0.99) this.arms(dt); else this.upW = this.carryW = 0;
    const rests = this.boundW > 0.01; if (rests) this.behind(smooth(this.boundW)); if (rests !== this.irons.length > 0 && (this.bound >= 1 || !rests)) this.shackle(rests);
    this.beltW += (this.belt - this.beltW) * ease(9, dt); if (this.beltW > 0.02 && !rests) this.hipward(smooth(this.beltW));
    { let near = false; if (this.grab) { local(this, this.grab, v3); const { P } = this.sk, u = J.rightUpperArm * 3, x = v3[0] - P[u], y = v3[1] - P[u + 1], z = v3[2] - P[u + 2]; if (Math.hypot(x, y, z) < 0.95) { near = true; this.grabbed.set(x, y, z); } } /* too far away to be held: the hand lets go and sinks, and comes back once he is near enough; it is not here and there at once */ this.grabW += ((near ? 1 : 0) - this.grabW) * ease(near ? 6 : 8, dt); } if (this.grabW > 0.02 && !rests) this.gripArm(smooth(this.grabW));
    for (const s of SIDES) { const o = this.out[s]; if (o) { if (this.outW[s] < 0.03) this.outAt[s].copy(o); else this.outAt[s].lerp(o, ease(8, dt)); } this.outW[s] = clamp(this.outW[s] + (o ? dt : -dt) * 1.9, 0, 1); if (this.outW[s] > 0 && !rests) this.stretch(s, smooth(this.outW[s])); }
  }
  /** Which way a joint faces: front, left and up, in the body's space. */
  private readonly axes = { f: new Float64Array(3), l: new Float64Array(3), u: new Float64Array(3) };
  private facing(j: number): { f: Float64Array; l: Float64Array; u: Float64Array } { const Q = this.sk.Q, o = this.axes; axisOf(Q, j * 4, 0, 0, 1, o.f); axisOf(Q, j * 4, 1, 0, 0, o.l); axisOf(Q, j * 4, 0, 1, 0, o.u); return o; }
  /** Puts a hand somewhere, by `w`: the place, the way the fingers point and the back of the hand faces, and which way the elbow goes. */
  lay(side: 'left' | 'right', x: number, y: number, z: number, fingers: number[], back: number[], elbow: number[], w: number): void {
    const sk = this.sk, P = sk.P, j = J[side + 'Hand'], u = J[side + 'UpperArm'] * 3, px = P[j * 3], py = P[j * 3 + 1], pz = P[j * 3 + 2]; frame(e4, fingers, back, side === 'left' ? 1 : -1); mixTo(sk, j, e4, w);
    const a = J[side + 'UpperArm'], b = J[side + 'LowerArm'], tx = px + (x - px) * w, ty = py + (y - py) * w, tz = pz + (z - pz) * w; sk.reach(a, b, j, tx, ty, tz, P[u] + elbow[0], P[u + 1] + elbow[1], P[u + 2] + elbow[2], w);
    // A coat is wider than the people these places were measured on: the elbow goes round it, the hand stays.
    if (this.proto.blobs && elbowOut(sk, this.proto.blobs, side, v3)) sk.reach(a, b, j, tx, ty, tz, v3[0] * 3 - P[b * 3] * 2, v3[1] * 3 - P[b * 3 + 1] * 2, v3[2] * 3 - P[b * 3 + 2] * 2, w);
  }
  /**
   * Puts a hand somewhere: the wrist, how the hand is turned, which way the elbow goes seen from the shoulder, and how much that counts. `w`: how much of all this against what the arm does by itself. No arm gets longer: if it does not
   * reach, the hand stays short of the place, on the way there.
   */
  put(side: 'left' | 'right', at: ArrayLike<number>, turn: Float64Array, elbow: ArrayLike<number>, pole: number, w: number): void {
    if (w < 0.003) return; const sk = this.sk, P = sk.P, j = J[side + 'Hand'], a = J[side + 'UpperArm'], b = J[side + 'LowerArm'], u = a * 3, e = b * 3, h = j * 3;
    // What is out of reach counts as the point the arm gets to: a hundredth of the way to a handle ten metres off would be a hand's breadth at once.
    const long = Math.hypot(P[u] - P[e], P[u + 1] - P[e + 1], P[u + 2] - P[e + 2]) + Math.hypot(P[h] - P[e], P[h + 1] - P[e + 1], P[h + 2] - P[e + 2]), k = Math.min(1, long / Math.max(1e-6, Math.hypot(at[0] - P[u], at[1] - P[u + 1], at[2] - P[u + 2]))); const x = P[h] + (P[u] + (at[0] - P[u]) * k - P[h]) * w, y = P[h + 1] + (P[u + 1] + (at[1] - P[u + 1]) * k - P[h + 1]) * w, z = P[h + 2] + (P[u + 2] + (at[2] - P[u + 2]) * k - P[h + 2]) * w;
    mixTo(sk, j, turn, w); sk.reach(a, b, j, x, y, z, P[u] + elbow[0], P[u + 1] + elbow[1], P[u + 2] + elbow[2], pole * w);
    if (this.proto.blobs && elbowOut(sk, this.proto.blobs, side, v3)) sk.reach(a, b, j, x, y, z, v3[0] * 3 - P[b * 3] * 2, v3[1] * 3 - P[b * 3 + 1] * 2, v3[2] * 3 - P[b * 3 + 2] * 2, w);
  }
  /** No hand comes nearer to its own shoulder than an arm can be folded: on its way to an ear it goes round it, before him. Straight through, the elbow would not know where to go. */
  private unfold(side: 'left' | 'right'): void {
    const { P, Q } = this.sk, u = J[side + 'UpperArm'] * 3, e = J[side + 'LowerArm'] * 3, j = J[side + 'Hand'], h = j * 3, dx = P[h] - P[u], dy = P[h + 1] - P[u + 1], dz = P[h + 2] - P[u + 2], near = Math.hypot(dx, dy, dz), least = (Math.hypot(P[u] - P[e], P[u + 1] - P[e + 1], P[u + 2] - P[e + 2]) + Math.hypot(P[h] - P[e], P[h + 1] - P[e + 1], P[h + 2] - P[e + 2])) * 0.25; if (near >= least) return;
    axisOf(Q, J.upperChest * 4, 0, 0, 1, v3); const o = 1.4 * (least - near), v = [dx + v3[0] * o, dy + v3[1] * o, dz + v3[2] * o], m = Math.max(1, least / (Math.hypot(v[0]!, v[1]!, v[2]!) || 1)), turn = Float64Array.from([Q[j * 4], Q[j * 4 + 1], Q[j * 4 + 2], Q[j * 4 + 3]]); this.put(side, [P[u] + v[0]! * m, P[u + 1] + v[1]! * m, P[u + 2] + v[2]! * m], turn, NO_ELBOW, 0, 1);
  }
  /** How far the wrist would stay short of a place, metres, and the way there in `out`: what the trunk may help with. */
  short(side: 'left' | 'right', at: ArrayLike<number>, out: Float64Array): number {
    const P = this.sk.P, a = J[side + 'UpperArm'] * 3, b = J[side + 'LowerArm'] * 3, c = J[side + 'Hand'] * 3, long = (Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]) + Math.hypot(P[c] - P[b], P[c + 1] - P[b + 1], P[c + 2] - P[b + 2])) * 0.955; for (let i = 0; i < 3; i++) out[i] = at[i] - P[a + i];
    const far = Math.hypot(out[0], out[1], out[2]) || 1; for (let i = 0; i < 3; i++) out[i] /= far; return Math.max(0, far - long);
  }
  /**
   * The trunk helps an arm that is too short for a place, by `help` metres at most; says how much is lacking then. For a place below him one turn is not enough: a shoulder that is straight above the hips
   * comes forward first, and then down. Always as many turns, or he would twitch from one picture to the next.
   */
  stoop(side: 'left' | 'right', at: ArrayLike<number>, help: number, w: number): number {
    this.bow.ask(this, side, at, help > 0.15 ? w : 0); let far = this.short(side, at, bendWay), bent = 0; const goal = Math.max(0, far - help), stop = goal + (far - goal) * (1 - w), P = this.sk.P, a = J.spine * 3, b = J.upperChest * 3, tilt = Math.acos(clamp((P[b + 1] - P[a + 1]) / (Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]) || 1), -1, 1)), most = clamp(1.75 - tilt, 0, 0.95) * w; /* whoever is bent down already does not go on until his head is between his feet */ if (far > 1e-4) for (let i = 0; i < 6; i++) { bent += this.follow(side, bendWay, far - stop, most - bent); far = this.short(side, at, bendWay); } return Math.max(goal, w > 0.99 ? far : 0);
  }
  /** Turns the trunk from the hips up so that a shoulder comes `far` metres that way, by `most` radians at most; says by how many it was. The head goes along; `look` sets it right afterwards. */
  follow(what: 'left' | 'right' | 'head', way: ArrayLike<number>, far: number, most = 0.75): number {
    if (far < 1e-4 || most <= 0) return 0; const sk = this.sk, P = sk.P, a = J[what === 'head' ? 'head' : what + 'UpperArm'] * 3, s = J.spine * 3, rx = P[a] - P[s], ry = P[a + 1] - P[s + 1], rz = P[a + 2] - P[s + 2], r2 = rx * rx + ry * ry + rz * rz, x = ry * way[2] - rz * way[1], y = rz * way[0] - rx * way[2], z = rx * way[1] - ry * way[0], l = Math.hypot(x, y, z); if (l < 1e-4) return 0; const by = Math.min(0.75, most, (far * l) / r2);
    axisAngle(e4, x, y, z, by / 3); for (let i = 0; i < 3; i++) for (let k = 0; k < 4; k++) bends[i * 4 + k] = e4[k]; sk.chain(TRUNK, bends, 3); return by;
  }
  /** Wrists together at the small of the back, the backs of the hands against each other. Goes along with the hips: standing, kneeling, lying face down. On the way there the hands go round the body, not through it. */
  private behind(w: number): void {
    const P = this.sk.P, h = J.hips * 3, far = Math.max(0.178, backOf(this.proto) + 0.02), { f, l, u } = this.facing(J.hips), round = Math.sin(Math.PI * w), W = M6.copy(this.root.matrixWorld).scale(vx.set(...this.scale)); if (w < 0.1 && this.free) for (const s of SIDES) { const k = s === 'left' ? 0.72 : -0.72; this.room[s === 'left' ? 'sideLeft' : 'sideRight'] = this.free(vC.set(P[h], P[h + 1] + 0.05, P[h + 2]).applyMatrix4(W), vD.set(P[h] + l[0] * k, P[h + 1] + l[1] * k + 0.05, P[h + 2] + l[2] * k).applyMatrix4(W)); }
    for (const s of SIDES) { const k = s === 'left' ? 1 : -1, wide = Math.max(0.3, 0.72 * (s === 'left' ? this.room.sideLeft : this.room.sideRight) - 0.1), at = (i: number) => P[h + i] + u[i] * 0.07 - f[i] * far + l[i] * k * (0.042 + wide * round); this.lay(s, at(0), at(1), at(2), [0, 1, 2].map((i) => -u[i] * 0.93 - f[i] * 0.2 - l[i] * k * 0.22), [0, 1, 2].map((i) => -l[i] * k - f[i] * 0.25), [0, 1, 2].map((i) => l[i] * k * 0.42 - f[i] * 0.55 - u[i] * 0.1), w); this.curl(s, 'flat', w); }
  }
  /** The cuffs themselves: a ring round each wrist, and the links between them. */
  private shackle(on: boolean): void { for (const o of this.irons.splice(0)) o.removeFromParent(); if (on) for (const s of SIDES) { const o = SMALL.cuff(); if (s === 'right') o.getObjectByName('links')?.removeFromParent(); o.traverse((x) => { x.userData.solid = false; }); this.anchor(J[s + 'Hand']).add(o); this.irons.push(o); } }
  private hipward(w: number): void { const P = this.sk.P, h = J.hips * 3, { f, l, u } = this.facing(J.hips), at = (i: number) => P[h + i] + u[i] * 0.08 - f[i] * 0.13 - l[i] * 0.13; this.lay('right', at(0), at(1), at(2), [0, 1, 2].map((i) => -u[i] * 0.8 + l[i] * 0.5), [0, 1, 2].map((i) => -f[i]), [0, 1, 2].map((i) => -l[i] * 0.55 - f[i] * 0.45), w); this.curl('right', 'gun', w); }
  /** The hand of somebody who leads somebody else by the arm. */
  private gripArm(w: number): void {
    const P = this.sk.P, u = J.rightUpperArm * 3, { x, y, z } = this.grabbed, d = Math.hypot(x, y, z) || 1, k = Math.min(1, 0.6 / d);
    this.lay('right', P[u] + x * k, P[u + 1] + y * k, P[u + 2] + z * k, [x / d, y / d + 0.15, z / d], [-0.5, 0.75, -0.2], [-0.35, -0.5, -0.1], w); this.curl('right', 'gun', w);
  }

  /** A hand on its way to somewhere, as far as the arm is long. What hangs from it goes on hanging, so the fist is above and the fingers point down; what is flat lies in the palm, and an empty hand comes with the palm up. */
  private stretch(side: 'left' | 'right', w: number): void {
    const P = this.sk.P, a = J[side + 'UpperArm'], b = J[side + 'LowerArm'], j = J[side + 'Hand'], f = side === 'left' ? 1 : -1, gap = (m: number, n: number) => Math.hypot(P[m * 3] - P[n * 3], P[m * 3 + 1] - P[n * 3 + 1], P[m * 3 + 2] - P[n * 3 + 2]), h = this.held[side], hangs = !!h && !h.size && SOCKET_OF[h.kind] === 'hang'; local(this, this.outAt[side], v3);
    let x = v3[0] - P[a * 3], y = v3[1] - P[a * 3 + 1], z = v3[2] - P[a * 3 + 2]; const flat = Math.hypot(x, z) || 1, dx = x / flat, dz = z / flat, dy = clamp(y / flat, -0.5, 0.5); if (hangs) y += 0.09; else { x -= dx * 0.085; y -= dy * 0.085; z -= dz * 0.085; } // the wrist stays a palm behind the place
    const far = Math.hypot(x, y, z) || 1, k = Math.min(1, ((gap(a, b) + gap(b, j)) * 0.975) / far);
    this.lay(side, P[a * 3] + x * k, P[a * 3 + 1] + y * k, P[a * 3 + 2] + z * k, hangs ? [dx * 0.3, -1, dz * 0.3] : [dx, h ? 0 : dy + 0.1, dz], hangs ? [dx, 0.25, dz] : h ? [0, -1, 0] : [dz * f * 0.35, -0.9, -dx * f * 0.35], [f * 0.3, -0.5, -0.12], w); this.curl(side, h ? (hangs ? 'hook' : SOCKET_OF[h.kind] ?? 'flat') : 'rest', w);
  }

  /** Carried things, aiming, a steering wheel, hands in the air. */
  private arms(dt: number): void {
    const sk = this.sk;
    this.upW += (this.handsUp - this.upW) * ease(7, dt);
    if (this.upW > 0.01) for (const s of SIDES) {
      const k = s === 'left' ? 1 : -1, hx = sk.P[J.head * 3], hy = sk.P[J.head * 3 + 1], hz = sk.P[J.head * 3 + 2], j = J[s + 'Hand'], sway = Math.sin(this.breath * 0.7 + k) * 0.012, x = hx + k * (0.3 + sway), y = hy + 0.1 + sway, z = hz + 0.12;
      frame(e4, [0, 1, 0.12], [0, 0.12, -1], k); // fingers up, palms forward
      const w = smooth(this.upW), px = sk.P[j * 3], py = sk.P[j * 3 + 1], pz = sk.P[j * 3 + 2]; mixTo(sk, j, e4, w);
      sk.reach(J[s + 'UpperArm'], J[s + 'LowerArm'], j, px + (x - px) * w, py + (y - py) * w, pz + (z - pz) * w, hx + k * 0.6, hy - 0.5, hz - 0.05, w);
      this.curl(s, 'open', w);
    }
    if (this.wheel) {
      const h = this.wheel; if (h.fit && this.fitted !== h) h.fit(palmOf(this.proto)); this.fitted = h;
      for (const s of SIDES) { const w = this.grip[s]; if (w < 0.01) continue; if (h.closed) { this.handTo(s, M6.multiplyMatrices(h[s], socketOf('palm', s)), 'palm', w); if (w > 0.5) this.shut(s, h.closed[s]); } else { this.handTo(s, h[s], 'tube', w); this.curl(s, 'fist', w); } } return;
    }
    this.pressW += ((this.wound ? 1 : 0) - this.pressW) * ease(4, dt); if (this.wound) this.pressed = this.wound; if (this.pressW > 0.02) { this.press(smooth(this.pressW)); return; }
    if (this.point) this.pointed.copy(this.point); let before = !!this.point; if (before) { local(this, this.pointed, v3); const a = J[(this.held.right ? 'left' : 'right') + 'UpperArm'] * 3, dz = v3[2] - sk.P[a + 2]; before = dz / (Math.hypot(v3[0] - sk.P[a], v3[1] - sk.P[a + 1], dz) || 1) > -0.1; } // the arm comes up when the body has turned far enough
    this.pointW += ((before ? 1 : 0) - this.pointW) * ease(7, dt);
    if (this.pointW > 0.02 && !(this.held.right && this.held.left)) this.pointAt(this.held.right ? 'left' : 'right');
    const main = this.held.right ?? this.held.left; if (!main) { this.carryW = this.aimW = this.bothW = this.carryV = this.bothV = 0; return; }
    const kind = main.kind in CARRY ? main.kind : 'carry', own = main.carry, c = (this.filming && FILMED[this.filming][kind]) || (own ? { rest: own, ready: own, aim: own } : CARRY[kind]), calm = c.rest;
    const quick = this.quick > 0, nears = (rate: number): number => (quick ? 1 : ease(rate, dt)); if (quick) this.quick--;
    if (this.aim) this.aimed.copy(this.aim); const goal = this.aim ?? (this.aimW > 0.01 && !quick ? this.aimed : null); this.aimW += ((this.aim ? 1 : 0) - this.aimW) * nears(9); this.readyW += (this.alert - this.readyW) * nears(7); this.foldW += (this.fold - this.foldW) * nears(16);
    // Position and direction in the chest's space, mixed from the three ways of carrying.
    const rest = calm ?? c.ready, a = smooth(this.aimW), r = smooth(this.readyW) * (1 - a), n = 1 - a - r, on = (main.kind === 'cup' ? 1 - this.played[main.hand] : calm || this.reload >= 0 ? 1 : Math.max(a, r + a)) * (this.afloat ? 1 - this.afloat.flat : 1) /* whoever swims keeps it in his hand and needs his arms */, at = [0, 1, 2].map((i) => rest.at[i] * n + c.ready.at[i] * r + c.aim.at[i] * a), mirrored = main.hand === 'left' ? -1 : 1;
    const yaw = rest.yaw * n + c.ready.yaw * r, down = rest.down * n + c.ready.down * r + c.aim.down * a, both = (rest.both ? n : 0) + (c.ready.both ? r : 0) + (c.aim.both ? a : 0);
    if (main.size) { at[0] -= main.size.x / 2 / this.scale[0]; at[2] += main.size.z / 2 / this.scale[0]; }
    // A hand that lifts a camera sets off gently and arrives gently; a gun is up sooner.
    if (quick) { this.carryW = on; this.bothW = both; this.carryV = this.bothV = 0; } else { const k = calm ? 7 : 16; [this.carryW, this.carryV] = gently(this.carryW, this.carryV, on, k, dt); [this.bothW, this.bothV] = gently(this.bothW, this.bothV, both, k, dt); }
    for (const s of SIDES) { const h = this.held[s]; if (h) this.curl(s, SOCKET_OF[h.kind] ?? 'flat', 1); }
    if (this.carryW < 0.01) { this.place(); return; }
    // The chest's frame, upright: guns do not roll with the ribs.
    // A lens on the forehead goes where the head goes, and looks along the sights.
    const brow = this.filming === 'head', cj = (brow ? J.head : J.upperChest) * 3, bx = sk.P[cj], by = sk.P[cj + 1] + (brow ? -0.146 : 0.12), bz = sk.P[cj + 2] - (brow ? 0.028 : 0); const gun = main.kind === 'pistol' || main.kind === 'long', hip = brow || (this.filming && gun) ? a * clamp((1 - this.readyW) / 0.45, 0, 1) : 0, pump = this.filming === 'chest' && /shotgun/.test(main.object.name), heavy = pump || (this.filming === 'chest' && /bolt/.test(main.object.name)); if (brow) { at[0] -= 0.1 * hip; at[1] += a * (0.07 - ((main.object.userData.sightHeight as number) ?? 0.07)) - 0.07 * hip; } else { if (hip) { at[1] -= (pump ? 0.02 : main.kind === 'long' ? 0.07 : 0.1) * hip; at[2] -= 0.05 * hip; } if (heavy) at[2] -= 0.09 * a; } axisOf(sk.Q, J.upperChest * 4, 0, 0, 1, v3); const cy = Math.atan2(v3[0], v3[2]);
    let dirYaw = cy + yaw * RAD * mirrored, dirDown = down * RAD;
    if (goal && a > 0.01) {
      local(this, goal, v3); if (main.kind === 'mic') at[2] -= a * Math.max(0, at[2] - Math.max(0.24, Math.hypot(v3[0] - bx, v3[2] - bz) / this.scale[0] - 0.22)); /* no further than to a hand's width before his chin: close to him her elbow bends */ const gx = bx + Math.sin(cy) * at[2] + Math.cos(cy) * at[0] * mirrored, gy = by + at[1], gz = bz + Math.cos(cy) * at[2] - Math.sin(cy) * at[0] * mirrored, dx = v3[0] - gx, dy = v3[1] - gy, dz = v3[2] - gz, ay = Math.atan2(dx, dz), ap = -Math.atan2(dy, Math.hypot(dx, dz));
      // The trunk turns as far as it can, the arms do the rest.
      const off = clamp(angle(ay - cy), -0.9, 0.9) * a; for (const j of [J.spine, J.chest, J.upperChest]) { axisAngle(e4, 0, 1, 0, off / 3); sk.turn(j, e4); }
      dirYaw = cy + angle(ay - cy) * a + yaw * RAD * mirrored * (1 - a); dirDown = ap * a + dirDown * (1 - a);
    }
    const busy = this.reload >= 0 ? smooth(Math.min(this.reload / 0.12, (1 - this.reload) / 0.1)) : 0; if (busy) { const [x, y, z] = this.filming === 'head' ? [main.kind === 'long' ? -0.1 : -0.03, 0.1, 0.42] : this.filming ? (main.kind === 'long' ? [-0.12, -0.24, 0.32] : [-0.02, -0.13, 0.46]) : [-0.08, -0.13, 0.27]; at[0] += (x - at[0]) * busy; at[1] += (y - at[1]) * busy; at[2] += (z - at[2]) * busy; dirYaw += 0.3 * busy * mirrored; dirDown += (-0.42 - dirDown) * busy; } // a camera on the chest sees the hands at work
    const w = smooth(this.foldW), into = FOLDED[main.kind], fold = into ? w * (1 - busy) : 0; if (fold) for (let i = 0; i < 3; i++) at[i] += ((into[i] as number) - at[i]) * fold;
    const kick = this.recoil, turnYaw = goal ? cy + angle(dirYaw - cy) * (this.aim ? 1 : a) : cy, sp = Math.sin(dirDown), lift = goal ? -sp * at[2] * 0.9 * a * (1 - fold) * (this.filming === 'chest' && sp < 0 ? (1 - hip) * (main.kind === 'long' ? 0.25 : 1) : 1) : 0, /* before the breast the arms stay under the lens, also up a staircase */ ahead = at[2] * (1 - 0.22 * Math.abs(sp) * a) - kick * 0.045;
    const x = bx + Math.sin(turnYaw) * ahead + Math.cos(turnYaw) * at[0] * mirrored, y = by + at[1] + lift + kick * 0.02, z = bz + Math.cos(turnYaw) * ahead - Math.sin(turnYaw) * at[0] * mirrored, pd = dirDown + (fold && into[3] !== null ? (into[3] * RAD - dirDown) * fold : 0) + (brow || pump ? 0 : 0.11 * hip * (1 - fold)) - kick * 0.1;
    // Item frame: +Z along the direction, +Y up.
    M1.makeBasis(vx.set(Math.cos(dirYaw), 0, -Math.sin(dirYaw)), vy.set(Math.sin(dirYaw) * Math.sin(pd), Math.cos(pd), Math.cos(dirYaw) * Math.sin(pd)), vz.set(Math.sin(dirYaw) * Math.cos(pd), -Math.sin(pd), Math.cos(dirYaw) * Math.cos(pd))).setPosition(x, y, z);
    if (own?.roll && !this.aim) M1.multiply(M3.makeRotationZ(own.roll * RAD * mirrored)); if (own?.floor && !this.aim) M1.elements[13] = own.floor + this.sink; /* at a kerb he comes up softly, and so does his stick */ if (own?.eyes && !this.aim) { const l = J.leftEye * 3, e = J.rightEye * 3, P = sk.P, c = Math.cos(turnYaw), s = Math.sin(turnYaw); M1.setPosition((P[l] + P[e]) / 2 + s * at[2] + c * at[0] * mirrored, (P[l + 1] + P[e + 1]) / 2 + at[1], (P[l + 2] + P[e + 2]) / 2 + c * at[2] - s * at[0] * mirrored); }
    this.handTo(main.hand, M1, main.kind, this.carryW, true);
    const other = main.hand === 'right' ? 'left' : 'right';
    // A torch in the other hand is held up beside the pistol and shines where the look goes, also while the pistol is down.
    if (main.kind === 'pistol' && this.held[other]?.kind === 'torch' && this.reload < 0) {
      const [tx, ty, tz] = FOLDED.torch, to = v3b.set(0.15 * mirrored, -0.02, -0.06).applyMatrix4(M1); to.x += (bx + Math.sin(turnYaw) * tz - Math.cos(turnYaw) * tx * mirrored - to.x) * fold; to.y += (by + ty - to.y) * fold; to.z += (bz + Math.cos(turnYaw) * tz + Math.sin(turnYaw) * tx * mirrored - to.z) * fold;
      M2.makeBasis(vx.set(Math.cos(dirYaw), 0, -Math.sin(dirYaw)), vy.set(Math.sin(dirYaw) * Math.sin(dirDown), Math.cos(dirDown), Math.cos(dirYaw) * Math.sin(dirDown)), vz.set(Math.sin(dirYaw) * Math.cos(dirDown), -Math.sin(dirDown), Math.cos(dirYaw) * Math.cos(dirDown))).setPosition(to); this.handTo(other, M2, 'torch', this.carryW, true);
    }
    if (this.reload >= 0 && !this.held[other]) { this.fetch(this.reload, M1, main.kind === 'long', bx, by, bz, cy, mirrored, vx); const hx = vx.x, hy = vx.y, hz = vx.z, j = J[other + 'Hand'], up = J[other + 'UpperArm'] * 3, f = other === 'left' ? 1 : -1; frame(e4, [Math.sin(cy) * 0.5 - f * 0.45 * Math.cos(cy), this.reload > 0.3 && this.reload < 0.6 ? -0.9 : 0.35, Math.cos(cy) * 0.6], [0, 0.4, -0.6], f); mixTo(sk, j, e4, 0.8); sk.reach(J[other + 'UpperArm'], J[other + 'LowerArm'], j, hx, hy - 0.02, hz - 0.03, sk.P[up] + f * 0.3, sk.P[up + 1] - 0.5, sk.P[up + 2] - 0.1, 0.9); this.curl(other, 'flat', 1); return; }
    if (this.bothW > 0.02 && !this.held[other]) {
      if (main.kind === 'sheet' && main.grip2) { M2.copy(M1).multiply(M3.copy(main.grip).invert()).multiply(main.grip2); this.handTo(other, M2, 'sheet', this.bothW * this.carryW, true); } else if (main.size) { M2.copy(M1).multiply(M3.makeTranslation((main.size.x / this.scale[0]) * mirrored, 0, 0)); this.handTo(other, M2, 'box', this.bothW * this.carryW, true); }
      else if (main.grip2 || main.kind === 'long') { if (this.filming === 'chest' && main.kind === 'long') M1.multiply(M3.makeTranslation(0, -0.02, -0.15)); /* the hand at the magazine: stretched to the fore-end the arm would hide the picture */ if (main.grip2) M2.copy(M1).multiply(M3.copy(main.grip).invert()).multiply(main.grip2); else M2.copy(M1).multiply(M3.makeTranslation(0, 0.025, 0.34)); this.handTo(other, M2, main.kind === 'pistol' ? 'pistol' : main.object.userData.handling?.two && /^(camera|pole|push)$/.test(main.kind) ? main.kind : 'support', this.bothW * this.carryW, true); }
      else if (kind === 'pistol') { M2.copy(M1).multiply(M3.makeTranslation(0.022 * mirrored, -0.028, 0.012)); this.handTo(other, M2, 'pistol', this.bothW * this.carryW, true); }
      else return this.place();
      this.curl(other, kind === 'camera' || kind === 'box' ? 'flat' : kind === 'sheet' ? 'edge' : 'gun', this.bothW);
    }
    this.place();
  }
  /** Hands flat on a wound: in the belly both, one over the other; on the thigh; on the other arm. */
  private press(w: number): void {
    const sk = this.sk, P = sk.P;
    for (const s of SIDES) { // a hurt arm rests on the belly itself, and the other hand holds it
      const [a, b, k, out] = PRESS[this.pressed === 'arm' && s === 'left' ? 'belly' : this.pressed], A = J[a] * 3, B = J[b] * 3; axisOf(sk.Q, (a === 'leftUpperArm' ? J.chest : J[a]) * 4, 0, 0, 1, v3); const fx = v3[0], fy = v3[1], fz = v3[2]; axisOf(sk.Q, J.chest * 4, 1, 0, 0, v3); const lx = v3[0], ly = v3[1], lz = v3[2];
      const f = s === 'left' ? 1 : -1, apart = this.pressed === 'arm' ? 0 : 0.075, x = P[A] + (P[B] - P[A]) * k + fx * out, y = P[A + 1] + (P[B + 1] - P[A + 1]) * k + fy * out, z = P[A + 2] + (P[B + 2] - P[A + 2]) * k + fz * out, j = J[s + 'Hand'], u = J[s + 'UpperArm'] * 3, over = s === 'left' ? 0.03 : 0, px = P[j * 3], py = P[j * 3 + 1], pz = P[j * 3 + 2], [side, front] = this.pressed === 'arm' && s === 'right' ? [0.2, 0.9] : [0.5, 0.15]; // across the chest the elbow comes forward
      frame(e4, [-lx * f, -ly * f - 0.15, -lz * f], [fx, fy, fz], f); mixTo(sk, j, e4, w);
      sk.reach(J[s + 'UpperArm'], J[s + 'LowerArm'], j, px + (x + fx * over + lx * f * apart - px) * w, py + (y + fy * over + ly * f * apart - py) * w, pz + (z + fz * over + lz * f * apart - pz) * w, P[u] + lx * f * side + fx * front, P[u + 1] + ly * f * side + fy * front, P[u + 2] + lz * f * side + fz * front, w); this.curl(s, 'flat', w);
    }
  }
  /** Somebody in pain on the ground: one knee comes up and goes down again, the trunk rolls, the head turns. */
  private writhe(q: Float32Array, w: number): void {
    const t = this.breath * 0.62, up = (o: number) => smooth(clamp(Math.sin(t + o) * 1.7 - 0.35, 0, 1)), leg = this.pressed === 'leg';
    for (const [s, k] of [['right', leg ? 0.62 + up(0) * 0.12 : up(0) * 0.78], ['left', up(leg ? 1.2 : 3.4) * 0.6]] as const) { euler(e4, -k * w, 0, 0); pre(q, J[s + 'UpperLeg'] * 4, e4); euler(e4, 2 * k * w, 0, 0); pre(q, J[s + 'LowerLeg'] * 4, e4); } // the heel slides along the ground
    euler(e4, 0.05 * w * up(5), Math.sin(t * 0.83) * 0.1 * w, Math.sin(t * 0.57 + 1) * 0.05 * w); pre(q, J.spine * 4, e4); euler(e4, 0.1 * w * up(2), Math.sin(t * 0.61 + 2) * 0.34 * w, 0); pre(q, J.neck * 4, e4);
  }
  /** One arm stretched towards something, first finger out. */
  private pointAt(side: 'left' | 'right'): void {
    const sk = this.sk, k = smooth(this.pointW), a = J[side + 'UpperArm'] * 3, j = J[side + 'Hand'], f = side === 'left' ? 1 : -1; local(this, this.pointed, v3); const ax = sk.P[a], ay = sk.P[a + 1], az = sk.P[a + 2]; let dx = v3[0] - ax, dy = v3[1] - ay, dz = v3[2] - az; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l; if (dz < -0.2) return; // behind the back: the body has to turn first
    const reach = 0.53 * (this.proto.hip / 0.9), px = sk.P[j * 3], py = sk.P[j * 3 + 1], pz = sk.P[j * 3 + 2]; frame(e4, [dx, dy, dz], [dy * -dx, 1 - dy * dy, dy * -dz], f); mixTo(sk, j, e4, k);
    sk.reach(J[side + 'UpperArm'], J[side + 'LowerArm'], j, px + (ax + dx * reach - px) * k, py + (ay + dy * reach - 0.02 - py) * k, pz + (az + dz * reach - pz) * k, ax + f * 0.4, ay - 0.5, az - 0.1, k); this.curl(side, 'point', k);
  }
  /** The other hand while the magazine is changed: to the gun, to the belt, back, and over the breech. Out: a point in the person's space. */
  private fetch(u: number, item: Matrix4, long: boolean, bx: number, by: number, bz: number, cy: number, m: number, out: Vector3): void {
    const at = (x: number, y: number, z: number, o: Vector3) => o.set(x * m, y, z).applyMatrix4(item), belt = (o: Vector3) => o.set(bx + Math.sin(cy) * 0.1 + Math.cos(cy) * 0.19 * m, by - 0.52, bz + Math.cos(cy) * 0.1 - Math.sin(cy) * 0.19 * m), mag = long ? [0, -0.13, 0.13] : [0.01, -0.1, 0.0], keys: [number, (o: Vector3) => Vector3][] = [[0, (o) => at(0.02, long ? 0 : -0.03, long ? 0.3 : 0.01, o)], [0.12, (o) => at(mag[0], mag[1], mag[2], o)], [0.22, (o) => at(mag[0], mag[1] - 0.14, mag[2], o)], [0.42, belt], [0.5, belt], [0.7, (o) => at(mag[0], mag[1] - 0.1, mag[2], o)], [0.77, (o) => at(mag[0], mag[1], mag[2], o)], [0.86, (o) => at(0.03, 0.06, long ? 0.08 : -0.02, o)], [0.91, (o) => at(0.03, 0.06, long ? 0 : -0.07, o)], [1, (o) => at(0.02, long ? 0 : -0.03, long ? 0.3 : 0.01, o)]];
    let i = 0; while (i < keys.length - 2 && u > keys[i + 1][0]) i++; const w = smooth((u - keys[i][0]) / (keys[i + 1][0] - keys[i][0])); keys[i][1](vy); keys[i + 1][1](vz); out.lerpVectors(vy, vz, w);
  }
  /** Brings a hand to a grip given in the person's space (or the world's). */
  private handTo(side: 'left' | 'right', grip: Matrix4, kind: string, w: number, own = false): void {
    const sk = this.sk, j = J[side + 'Hand']; if (w < 0.01) return;
    if (!own) { M4.copy(this.root.children[0].matrixWorld).invert().multiply(grip); grip = M4; }
    // Under a fore-end the palm faces up.
    const s = kind === 'support' ? SUPPORT[side] : socketOf(kind, side);
    M3.copy(grip).multiply(M5.copy(s).invert()); M3.decompose(vx, Q1, vy); e4[0] = Q1.x; e4[1] = Q1.y; e4[2] = Q1.z; e4[3] = Q1.w;
    if (kind === 'palm') { // where the arm is too short, at full lock of a large wheel, the shoulder comes along
      const P = sk.P, a = J[side + 'UpperArm'], b = J[side + 'LowerArm'], gap = (m: number, n: number) => Math.hypot(P[m * 3] - P[n * 3], P[m * 3 + 1] - P[n * 3 + 1], P[m * 3 + 2] - P[n * 3 + 2]), x = vx.x - P[a * 3], y = vx.y - P[a * 3 + 1], z = vx.z - P[a * 3 + 2], far = Math.hypot(x, y, z), short = Math.min(0.1, far - (gap(a, b) + gap(b, j)) * 0.985) / far;
      if (short > 0) for (const i of [a, ...BELOW[a]]) { P[i * 3] += x * short; P[i * 3 + 1] += y * short; P[i * 3 + 2] += z * short; }
    }
    const px = sk.P[j * 3], py = sk.P[j * 3 + 1], pz = sk.P[j * 3 + 2], k = smooth(w), out = side === 'left' ? 1 : -1; mixTo(sk, j, e4, k);
    const sx = sk.P[J[side + 'UpperArm'] * 3], sy = sk.P[J[side + 'UpperArm'] * 3 + 1], sz = sk.P[J[side + 'UpperArm'] * 3 + 2];
    sk.reach(J[side + 'UpperArm'], J[side + 'LowerArm'], j, px + (vx.x - px) * k, py + (vx.y - py) * k, pz + (vx.z - pz) * k, sx + out * 0.22, sy - 0.5, sz - 0.08, k * 0.85);
  }
  /** Closes the fingers of a hand. */
  curl(side: 'left' | 'right', shape: string, w: number): void {
    const h = this.held[side], main = h ?? this.held[side === 'left' ? 'right' : 'left'], own = main && shape === (SOCKET_OF[main.kind] ?? 'flat') ? (h ? main.closed : main.closed2) : undefined; if (own) { this.shut(side, own, w); return; } // round what he holds they close as it was worked out for it
    const g = FINE[shape]; if (g) { this.fine(side, g, w); return; }
    const c = CURL[shape] ?? CURL.flat, q = this.sk.q, f = side === 'left' ? -1 : 1;
    for (const n of ['Index', 'Middle', 'Ring', 'Little']) ['Proximal', 'Intermediate', 'Distal'].forEach((g, i) => { axisAngle(e4, 0, 0, 1, f * (n === 'Index' ? c[3 + i] : c[i]) * RAD); mixQ(q, J[side + n + g] * 4, e4, 0, w); });
    axisAngle(e4, 0, 1, 0, -f * (THUMBS[shape] ?? 0.35)); mixQ(q, J[side + 'ThumbMetacarpal'] * 4, e4, 0, w * 0.7);
    this.sk.below(J[side + 'Hand']);
  }
  /** The same for a shape in which each finger is told by itself. */
  private fine(side: 'left' | 'right', [bend, spread, [across, out, tip, low]]: (typeof FINE)[string], w: number): void {
    const q = this.sk.q, f = side === 'left' ? -1 : 1, two = (j: string, y: number, o: 'x' | 'z', a: number, k: number): void => { const sy = Math.sin(y / 2), cy = Math.cos(y / 2), sa = Math.sin(a / 2), ca = Math.cos(a / 2); if (o === 'z') { e4[0] = sy * sa; e4[1] = sy * ca; e4[2] = cy * sa; } else { e4[0] = cy * sa; e4[1] = sy * ca; e4[2] = -sy * sa; } e4[3] = cy * ca; mixQ(q, J[j] * 4, e4, 0, k); };
    FINGERS.forEach((n, i) => PHALANGES.forEach((g, k) => two(side + n + g, k ? 0 : -f * spread[i] * RAD, 'z', f * bend[i * 3 + k] * RAD, w))); two(side + 'ThumbMetacarpal', -f * across, 'x', out, w * 0.85); two(side + 'ThumbProximal', -f * tip, 'z', f * low, w); two(side + 'ThumbDistal', -f * tip, 'z', f * low * 0.6, w); this.sk.below(J[side + 'Hand']);
  }
  /** Closes a hand round something exactly as it was worked out for it. */
  private shut(side: 'left' | 'right', c: Closed, w = 1): void {
    const q = this.sk.q, f = side === 'left' ? -1 : 1; FINGERS.forEach((n, i) => PHALANGES.forEach((g, k) => { axisAngle(e4, 0, 0, 1, f * c.bend[i * 3 + k]); mixQ(q, J[side + n + g] * 4, e4, 0, w); }));
    THUMB.forEach((g, k) => { const t = c.thumb[k]; e4[0] = t.x; e4[1] = t.y * f; e4[2] = t.z * f; e4[3] = t.w; mixQ(q, J[side + 'Thumb' + g] * 4, e4, 0, w); }); this.sk.below(J[side + 'Hand']);
  }
  private place(): void { /* things in the hands hang from the anchors: write() moves them */ }

  /** Where a thing lies in the hand that holds it so, seen from the hand's joint. */
  fits(h: Held): Matrix4 { return new Matrix4().copy(socketOf(h.kind, h.hand)).multiply(M3.copy(h.grip).invert()); }
  hold(side: 'left' | 'right', h: Held | null): void {
    if (!h && this.held[side] && !this.fresh && !this.limp) for (const o of SIDES) if (o === side || (this.bothW > 0.3 && !this.held[o])) this.keeps(o);
    const was = this.held[side], led = this.held.right ?? this.held.left; if (was) was.object.removeFromParent();
    this.held[side] = h; const leads = this.held.right ?? this.held.left; if (led && leads && led.hand !== leads.hand && !this.fresh && !this.limp) for (const o of SIDES) this.keeps(o, true); // the thing in his right hand says how he carries: when that changes, both hands have a way to go
    if (!h) return;
    const a = this.anchor(J[side + 'Hand']), m = this.fits(h);
    // The hand is scaled with the body, the thing is not.
    m.decompose(h.object.position, h.object.quaternion, vy); h.object.scale.multiplyScalar(1); a.add(h.object); h.object.traverse((o) => { o.userData.solid = false; });
  }

  /** What hangs from the fingers (a suitcase, a bucket, a bag) goes on hanging while the arm swings, and comes a little after it. Not while he does something with it. */
  private hangs(dt: number): void {
    for (const s of SIDES) { const h = this.held[s]; if (!h || SOCKET_OF[h.kind] !== 'hang' || h.object.userData.works?.length || this.workers.some((o) => o.busy(s))) { this.plumb[s] = null; continue; } const b = this.bones[J[s + 'Hand']].matrixWorld.elements, m = this.fits(h), e = m.elements, p = socketOf(h.kind, h.hand).elements;
      vA.set(p[4]!, p[5]!, p[6]!).normalize(); /* its own grip says where up is: models of suitcases lie on their large side */ vB.set(b[1]!, b[5]!, b[9]!).normalize(); const lean = vA.angleTo(vB), k = 0.8 * (1 - smooth((lean - 1) / 0.6)); Q1.setFromUnitVectors(vA, vB); Q2.identity().slerp(Q1, k); // about its handle, back to where down is
      if (this.long(h)) { const P = this.sk.P, l = J.leftUpperLeg * 3, r = J.rightUpperLeg * 3, sx = P[l]! - P[r]!, sz = P[l + 2]! - P[r + 2]!, o = this.root.matrixWorld.elements, x = o[8]! * sx - o[0]! * sz, z = o[10]! * sx - o[2]! * sz; vC.set(b[0]! * x + b[2]! * z, b[4]! * x + b[6]! * z, b[8]! * x + b[10]! * z); /* ahead of his hips, in the axes of the hand */ vA.set(p[8]!, p[9]!, p[10]!).applyQuaternion(Q2); vA.addScaledVector(vB, -vA.dot(vB)).normalize(); vC.addScaledVector(vB, -vC.dot(vB)).normalize(); if (vA.dot(vC) < 0) vA.negate(); const off = Math.atan2(vD.crossVectors(vA, vC).dot(vB), vA.dot(vC)), most = 0.12; if (Math.abs(off) > most) Q2.premultiply(Q1.setFromAxisAngle(vB, ((off - Math.sign(off) * most) * k) / 0.8)); } // what is long stays beside the leg however the arm turns: its near end would go through his thigh
      const was = this.plumb[s]; if (was && !this.fresh) Q2.slerp(was, Math.exp(-14 * dt)); this.plumb[s] = (was ?? new Quaternion()).copy(Q2); m.decompose(h.object.position, h.object.quaternion, vy); vC.set(p[12]!, p[13]!, p[14]!); h.object.position.sub(vC).applyQuaternion(Q2).add(vC); h.object.quaternion.premultiply(Q2); }
  }
  private readonly plumb: { left: Quaternion | null; right: Quaternion | null } = { left: null, right: null };
  /** Whether it is as long as a suitcase along the leg of whoever has it in one hand. */
  private long(h: Held): boolean {
    let l = LONG.get(h.object); if (l === undefined) { const from = new Matrix4().copy(h.object.matrixWorld).multiply(h.grip).invert(), all = new Box3(), one = new Box3(), m = new Matrix4(); h.object.traverse((o) => { const g = (o as { geometry?: BufferGeometry }).geometry; if (!g?.attributes?.position) return; if (!g.boundingBox) g.computeBoundingBox(); all.union(one.copy(g.boundingBox!).applyMatrix4(m.multiplyMatrices(from, o.matrixWorld))); }); const x = all.max.x - all.min.x, z = all.max.z - all.min.z; LONG.set(h.object, (l = z > 0.42 && z > 1.4 * x)); } return l;
  }
  /** Bone matrices for the graphics card, joints in the world for rays and for held things. */
  private write(): void {
    const { Q, P } = this.sk, I = this.proto.inverse, out = this.skeleton.now, W = this.root.children[0].matrixWorld; W.multiplyMatrices(this.root.matrixWorld, M1.makeScale(...this.scale)); const w = W.elements;
    for (let i = 0; i < N; i++) {
      const k = i * 4, x = Q[k], y = Q[k + 1], z = Q[k + 2], s = Q[k + 3], px = P[i * 3], py = P[i * 3 + 1], pz = P[i * 3 + 2];
      const a0 = 1 - 2 * (y * y + z * z), a1 = 2 * (x * y + z * s), a2 = 2 * (x * z - y * s), b0 = 2 * (x * y - z * s), b1 = 1 - 2 * (x * x + z * z), b2 = 2 * (y * z + x * s), c0 = 2 * (x * z + y * s), c1 = 2 * (y * z - x * s), c2 = 1 - 2 * (x * x + y * y), o = i * 16;
      for (let c = 0; c < 4; c++) { const e = o + c * 4, u = I[e], v = I[e + 1], t = I[e + 2], l = c === 3 ? 1 : 0; out[e] = a0 * u + b0 * v + c0 * t + px * l; out[e + 1] = a1 * u + b1 * v + c1 * t + py * l; out[e + 2] = a2 * u + b2 * v + c2 * t + pz * l; out[e + 3] = l; }
      const m = this.bones[i].matrixWorld.elements;
      m[0] = w[0] * a0 + w[4] * a1 + w[8] * a2; m[1] = w[1] * a0 + w[5] * a1 + w[9] * a2; m[2] = w[2] * a0 + w[6] * a1 + w[10] * a2;
      m[4] = w[0] * b0 + w[4] * b1 + w[8] * b2; m[5] = w[1] * b0 + w[5] * b1 + w[9] * b2; m[6] = w[2] * b0 + w[6] * b1 + w[10] * b2;
      m[8] = w[0] * c0 + w[4] * c1 + w[8] * c2; m[9] = w[1] * c0 + w[5] * c1 + w[9] * c2; m[10] = w[2] * c0 + w[6] * c1 + w[10] * c2;
      m[12] = w[0] * px + w[4] * py + w[8] * pz + w[12]; m[13] = w[1] * px + w[5] * py + w[9] * pz + w[13]; m[14] = w[2] * px + w[6] * py + w[10] * pz + w[14];
    }
    for (const [j, a] of this.anchors) a.matrixWorld.copy(this.bones[j].matrixWorld);
  }
  /** Hands the face to the graphics card. */
  private shapes(): void { const f = this.face.now; this.meshes.forEach((m, i) => { const names = this.proto.parts[i].morphs, t = m.morphTargetInfluences; if (!t) return; for (let k = 0; k < names.length; k++) t[k] = f[names[k]] ?? 0; }); }
}

/** Parts that can touch the ground, and how thick they are there. */
/** Where a wound is: between two joints, how far along, and how far out in front. */
const PRESS: Record<'belly' | 'leg' | 'arm', [string, string, number, number]> = { belly: ['spine', 'hips', 0.2, 0.15], leg: ['rightUpperLeg', 'rightLowerLeg', 0.42, 0.11], arm: ['leftUpperArm', 'leftLowerArm', 0.55, 0.12] };
const REST: [number, number][] = [[J.hips, 0.1], [J.upperChest, 0.12], [J.head, 0.02], [J.leftFoot, 0.07], [J.rightFoot, 0.07], [J.leftLowerLeg, 0.055], [J.rightLowerLeg, 0.055], [J.leftLowerArm, 0.045], [J.rightLowerArm, 0.045], [J.leftHand, 0.025], [J.rightHand, 0.025], [J.leftToes, 0.02], [J.rightToes, 0.02]];
const SWING = ['leftUpperArm', 'rightUpperArm', 'leftLowerArm', 'rightLowerArm'];
/** Trunk forward, head forward, shoulders up, in radians: how a mood stands. */
const MOOD_POSE: Record<Mood, [number, number, number]> = { calm: [0, 0, 0], happy: [-0.03, -0.04, 0], angry: [0.06, 0.03, 0.02], scared: [0.07, 0.02, 0.09], sad: [0.09, 0.2, -0.02], tired: [0.12, 0.13, -0.04], hurt: [0.22, 0.12, 0.05], drunk: [0.05, 0.06, -0.02] };
const TRUNK = [J.spine, J.chest, J.upperChest, J.neck, J.head], bends = new Float64Array(20);
const vA = new Vector3(), vB = new Vector3(), vC = new Vector3(), vD = new Vector3(), vE = new Vector3();
const LONG = new WeakMap<Object3D, boolean>();
const e4 = new Float64Array(4), g4 = new Float64Array(4), h4 = new Float64Array(4), v3 = new Float64Array(3), M1 = new Matrix4(), M2 = new Matrix4(), M3 = new Matrix4(), M4 = new Matrix4(), M5 = new Matrix4(), M6 = new Matrix4(), Q1 = new Quaternion(), Q2 = new Quaternion(), vx = new Vector3(), vy = new Vector3(), vz = new Vector3(), v3b = new Vector3();
const sockets = new Map<string, Matrix4>();
export const socketOf = (kind: string, side: 'left' | 'right'): Matrix4 => { const k = kind + side; let m = sockets.get(k); if (!m) sockets.set(k, (m = socket(kind, side))); return m; };
/** The supporting hand lies under the fore-end, palm up, fingers across. */
const SUPPORT: Record<'left' | 'right', Matrix4> = { left: supportOf(1), right: supportOf(-1) };
function supportOf(f: number): Matrix4 { const z = [f * 0.55, 0.12, 0.83], y = [0, -1, 0.14], l = Math.hypot(...z); for (let i = 0; i < 3; i++) z[i] /= l; const x = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]], k = Math.hypot(...x); for (let i = 0; i < 3; i++) x[i] /= k; const u = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]]; return new Matrix4().set(x[0], u[0], z[0], f * 0.08, x[1], u[1], z[1], -0.03, x[2], u[2], z[2], 0.0, 0, 0, 0, 1); }

/** World point to the person's own unscaled space. */
function local(b: Body, p: { x: number; y: number; z: number }, out: Float64Array): void { M5.copy(b.root.children[0].matrixWorld).invert(); const e = M5.elements; out[0] = e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12]; out[1] = e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13]; out[2] = e[2] * p.x + e[6] * p.y + e[10] * p.z + e[14]; }
/** a = a towards b by w, both rotations. */
function mixQ(a: Float32Array | Float64Array, i: number, b: Float32Array | Float64Array, k: number, w: number): void {
  const s = a[i] * b[k] + a[i + 1] * b[k + 1] + a[i + 2] * b[k + 2] + a[i + 3] * b[k + 3] < 0 ? -w : w, o = 1 - w, x = a[i] * o + b[k] * s, y = a[i + 1] * o + b[k + 1] * s, z = a[i + 2] * o + b[k + 2] * s, r = a[i + 3] * o + b[k + 3] * s, l = Math.hypot(x, y, z, r) || 1;
  a[i] = x / l; a[i + 1] = y / l; a[i + 2] = z / l; a[i + 3] = r / l;
}
/** Local rotation: first the motion's, then this one on top, in the parent's space. */
function pre(q: Float32Array, i: number, r: Float64Array): void { qmul(h4, 0, r, 0, q, i); q[i] = h4[0]; q[i + 1] = h4[1]; q[i + 2] = h4[2]; q[i + 3] = h4[3]; }
function mulLocal(sk: Skeleton80, j: number): Float64Array { qmul(h4, 0, sk.Q, PARENT[j] * 4, sk.q, j * 4); return h4; }
/** Turns a joint in the person's space part of the way to a rotation. */
function mixTo(sk: Skeleton80, j: number, r: Float64Array, w: number): void { for (let i = 0; i < 4; i++) g4[i] = sk.Q[j * 4 + i]; mixQ(g4, 0, r, 0, w); sk.setQ(j, g4); }
/** Rotation of a hand whose fingers point along `f` and whose back faces `b` (side 1 left, -1 right). */
function frame(out: Float64Array, f: number[], b: number[], side: number): void { vx.set(f[0] * side, f[1] * side, f[2] * side).normalize(); vy.set(b[0], b[1], b[2]).normalize(); vz.crossVectors(vx, vy).normalize(); vy.crossVectors(vz, vx); Q1.setFromRotationMatrix(M5.makeBasis(vx, vy, vz)); out[0] = Q1.x; out[1] = Q1.y; out[2] = Q1.z; out[3] = Q1.w; }
/** Arms that swing more or less: scales the part of the rotation that swings about the shoulder's own sideways axis. */
function scaleAbout(q: Float32Array, i: number, s: number, name: string): void { const h = HANG[name]; if (!h || s === 1) return; const x = -h[0], y = -h[1], z = -h[2], w = h[3]; g4[0] = x; g4[1] = y; g4[2] = z; g4[3] = w; qmul(h4, 0, g4, 0, q, i); if (h4[3] < 0) for (let k = 0; k < 4; k++) h4[k] = -h4[k]; const l = Math.hypot(h4[0], h4[1], h4[2]); if (l < 1e-6) return; const a = 2 * Math.atan2(l, h4[3]) * s; axisAngle(e4, h4[0], h4[1], h4[2], a); g4[0] = h[0]; g4[1] = h[1]; g4[2] = h[2]; g4[3] = h[3]; qmul(h4, 0, g4, 0, e4, 0); q[i] = h4[0]; q[i + 1] = h4[1]; q[i + 2] = h4[2]; q[i + 3] = h4[3]; }
/** Arms hanging at rest, taken from a neutral stand when the clips are loaded. */
const HANG: Record<string, Float32Array> = {};
export function learnHanging(clip: Clip): void { const q = new Float32Array(N * 4); clip.sample(0, 1, q); for (const n of SWING) HANG[n] = q.slice(J[n] * 4, J[n] * 4 + 4); }
export { angle, clamp, ease, smooth };

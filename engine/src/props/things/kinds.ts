import type { Object3D } from 'three/webgpu';
import type { Game, Surface } from '../../contract.ts';
import type { V3 } from '../../place/buildings/mesh.ts';
import type { Craft } from '../craft.ts';

/**
 * How something is held. A fist round a handle: `club`, `torch`, `mic`, `umbrella` (upright), `stick` (hand on top). `pole`: both hands on a long handle. `push`: both on one bar across. `pen`: between thumb and first fingers.
 * `cup`: round something upright. `flat`: lies in the hand. `sheet`: both hands at its sides. `ball`, `carry` (hangs from the fingers), `radio`, `camera`, `box` (in both arms). `worn`: on head, eyes or hand. `none`: stands there.
 */
export type HoldKind = 'club' | 'torch' | 'mic' | 'umbrella' | 'stick' | 'pole' | 'push' | 'pen' | 'cup' | 'flat' | 'sheet' | 'ball' | 'carry' | 'radio' | 'camera' | 'box' | 'worn' | 'none';
/** What a thing says of itself to whoever takes it in his hands: `object.userData.handling`. Metres and kilograms. */
export interface Handling {
  readonly weight: number;
  /** Of the handle, where the main hand is. */ readonly radius?: number;
  /** How far the main hand may go along +Z of `grip` from there, and the other one along +Z of `grip2`. */ readonly slide?: readonly [number, number]; readonly slide2?: readonly [number, number];
  /** Main hand, other hand: 1 if the thumb points to the business end, -1 away from it. */ readonly thumbs?: readonly [1 | -1, 1 | -1];
  /** Is not held with one hand. */ readonly two?: boolean;
  /**
   * How somebody has it who only stands or walks, if not as all of its kind: where his hand is, in the space of his chest [to his left, up, ahead], which way +Z of `grip` points from there (`yaw` to his left, `down`), and `roll`, how far it is turned about
   * that. `floor`: it stands on the ground, the hand so high above. `eyes`: `at` is told from between his eyes. `both`: with both hands.
   */
  readonly carry?: { readonly at: readonly [number, number, number]; readonly yaw: number; readonly down: number; readonly roll?: number; readonly floor?: number; readonly eyes?: boolean; readonly both?: boolean };
  /** Where it is worn. */ readonly worn?: 'head' | 'eyes' | 'left hand' | 'neck';
}
/** Sets something of it in motion, 0..1: what `userData.work(amount, what)` does. */
export type Work = (o: Object3D, amount: number, g: Game) => void;
export interface Thing extends Handling {
  readonly about: string; readonly tags: string; readonly hold: HoldKind; readonly surface: Surface;
  /** Stands there by itself, and nobody walks through it. */ readonly solid?: 'mesh' | 'box';
  /** 0 new .. 1 used for thirty years; half used if not said. */ readonly age?: number;
  /** A model of the library it is built on: `make` adds to it, in the space of the model. */ readonly like?: string;
  /** Degrees about x, y and z by which it is turned where nobody holds it: an umbrella is drawn on its handle and stands on its tip. */ readonly lies?: V3;
  /** Its zero is the ground, and some of it is in there (a tent peg), or it lies on something that slopes: nobody lifts it up to its lowest point. */ readonly sinks?: boolean;
  /** Lamps it brings along, as in the data of a model: `at` and `look` in its own space, the rest as for g.light.lamp. `in`: the part they move with. On after dark, or with `lit: true`; then `object.userData.lamps`. */ readonly lamps?: readonly { readonly at: readonly number[]; readonly look?: readonly number[]; readonly in?: string; readonly [k: string]: unknown }[];
  /** Somebody has painted words on it: `g.props.add(id, { words })`. */ readonly says?: boolean;
  /** Draws it, and says where hands go. It lies or stands on y = 0 as somebody has put it down. */ make(k: Craft): void;
  readonly works?: Readonly<Record<string, Work>>;
  /** What else of the library it calls for: sounds. */ readonly needs?: readonly string[];
  /** Something of it lives by itself in the world: a cord, a bag that swings. `words`: what whoever put it there wants to read on it. */ lives?(o: Object3D, g: Game, words?: string): { step(dt: number): void } | void;
  /** It does so in the player's own hands too, where most things are one stiff piece. */ readonly dangles?: boolean;
}
export type Things = Record<string, Thing>;

/** Metres between the middle of a handle and the place that lies in the hollow of the hand: sockets are made for a handle 24 mm thick (people/body.ts). */
const HOLLOW = 0.012;
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** A place with its directions: where it is, `z`, `y`. */
export type Place = readonly [at: V3, z: V3, y: V3];
const moved = (at: V3, z: V3, y: V3, d: number): Place => { const x = cross(y, z), l = Math.hypot(...x) || 1; return [[at[0] + (x[0] / l) * d, at[1] + (x[1] / l) * d, at[2] + (x[2] / l) * d], z, y]; };
/** A fist round a handle: `at` on its middle, `z` along it to the business end, which comes out at the thumb, `y` where the knuckles point, `r` its radius. */
export const fistAt = (at: V3, z: V3, y: V3, r: number): Place => moved(at, z, y, r - HOLLOW);
/** A hand round something upright or flat in it: `at` its middle there, `z` where the fingers go, `y` the thumb's side, `r` how far its skin is from its middle towards the palm. */
export const palmAt = (at: V3, z: V3, y: V3, r: number): Place => moved(at, z, y, HOLLOW - r);
export const fist = (k: Craft, at: V3, z: V3, y: V3, r: number, name: 'grip' | 'grip2' = 'grip'): void => k.mark(name, ...fistAt(at, z, y, r)); export const palm = (k: Craft, at: V3, z: V3, y: V3, r: number, name: 'grip' | 'grip2' = 'grip'): void => k.mark(name, ...palmAt(at, z, y, r));
export const UP: V3 = [0, 1, 0], DOWN: V3 = [0, -1, 0], FRONT: V3 = [0, 0, 1], BACK: V3 = [0, 0, -1], RIGHT: V3 = [1, 0, 0], LEFT: V3 = [-1, 0, 0];

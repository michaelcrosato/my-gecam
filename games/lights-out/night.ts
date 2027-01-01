import type { Game, THREE } from 'gecam';
import type { Bot } from './bots.ts';
import type { Why } from './lines.ts';

// What all files of this game share: how long the night is, and what there is to know about it.

/** Seconds from the start to midnight: the clock on the tape is the clock of the game. */
export const MIDNIGHT = 300;
/** The third time he puts somebody to bed, that somebody sleeps. */
export const NAPS = 3;

export type House = ReturnType<Game['place']['house']>;
export type Player = Game['players'][number];
export type Person = ReturnType<Game['people']['add']>;
export type Lamp = ReturnType<Game['light']['lamp']>;
export type Part = House['opens'][number]['parts'][number];
export type Vec = THREE.Vector3;

/** A door, a lid or a drawer behind which something can lie: of which piece of furniture, `kind` in KINDS, the middle of its front, and where one stands who opens it. */
export interface Spot { piece: number; kind: number; room: string; at: Vec; stand: Vec; open: boolean; reached: boolean }
/** One of the three: in which spot it lies, who carries it (his number), and whether it is in the generator. */
export interface Thing { k: number; object: THREE.Object3D; spot: number; by: number; found: boolean; done: boolean }
/** What the night has done to one of the players. `bed`: 0 on his feet, 1 being tucked in, 2 may get up, 3 asleep. */
export interface Guest { naps: number; bed: number; at: Vec | null; bedroom: string; why: Why; free: number; warned: boolean; where: string; heard: number }

/** The state of the game: plain things only, for it travels to friends at their own devices. */
export interface Night {
  home: House; spots: Spot[]; things: Thing[]; guests: Guest[]; bots: Bot[];
  /** sleeps, round, comes (he has heard or seen something), busy (telephone, radio), bed */
  mode: string; dark: boolean; won: boolean;
  pym: Person; flame: boolean; kevin: Person | null; closet: House['closets'][number] | null;
  /** What he is after: where, and whether it was a light; `news` counts on with each, so that whatever he does ends at once; `first`: when he began to notice. */
  alert: { at: Vec; light: boolean } | null; heard: Vec | null; news: number; since: number; first: number; call: string; caught: Player | null; over: Player | null; bump: number; rest: boolean; dull: number;
  /** Spots he has named in his sleep. */
  told: number[];
  candles: boolean[]; balloons: THREE.Mesh[]; radio: THREE.Object3D; music: boolean; phone: THREE.Object3D; rings: boolean;
  gen: THREE.Object3D; genAt: Vec; genStand: Vec; ready: number; cranks: number; fails: number; busy: number; runs: boolean;
}

/** Metres between two as he hears them: a floor between them counts three times. */
export const apart = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.z - b.z, (a.y - b.y) * 3);
/** How far they have got, for the scores. */
export const progress = (s: Night) => s.things.filter((t) => t.found).length * 100 + s.ready * 150 + Math.min(3, s.cranks) * 20;
/** Still on his feet, and not in bed. */
export const up = (s: Night, p: Player) => !p.out && !p.gone && !s.guests[p.n - 1].bed;

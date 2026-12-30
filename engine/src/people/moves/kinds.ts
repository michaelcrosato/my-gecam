import type { Arms } from '../stance.ts';

/**
 * What a movement is made of, and what is known about it. Everything about one stands in one record, in the file of its set (going.ts, house.ts, together.ts ...): `./gecam find`, `look` and `help moves`, the
 * packer, the tests, BACKLOT and the engine all read these and nothing else. Pure data: Node reads it without a page.
 */
export type SetName = 'going' | 'standing' | 'talking' | 'house' | 'kitchen' | 'work' | 'cars' | 'together' | 'dance' | 'sport' | 'fear' | 'fight' | 'police' | 'wild' | 'crowd';
export const SETS: Record<SetName, string> = {
  going: 'walking, running, turning, stairs', standing: 'standing about, waiting, leaning', talking: 'talking and gestures', house: 'doors, seats, bed, telephone, reading, dressing', kitchen: 'cooking, eating, drinking, cleaning', work: 'tools, loads, yard and workshop', cars: 'in, out of and around cars',
  together: 'two people: greeting, helping, holding, giving', dance: 'dancing, bar, music', sport: 'training and ball games', fear: 'fear, grief, hiding, sneaking', fight: 'blows, falls, getting up', police: 'police and soldiers', wild: 'camp, wood, creatures, cameras', crowd: 'many people',
};

type Side = 'left' | 'right';
/** How a hand closes, and what of it touches: see touch.ts. */
export type Shape = 'open' | 'flat' | 'rest' | 'fist' | 'point' | 'tips' | 'tube' | 'hook' | 'shake' | 'pinch' | 'thumb' | 'knob' | 'bar' | 'pull' | 'five' | 'two' | 'three' | 'four' | 'quote' | 'okay' | 'call' | 'bit' | 'bunch' | 'beak' | 'jaw' | 'claw';
/**
 * Where a hand goes. On his own body: 'brow' 'eyes' 'crown' 'ear' 'cheek' 'nose' 'lips' 'chin' 'nape' 'throat' 'heart' 'shoulder' (the other one) 'elbow' (the other one) 'wrist' (the other one) 'belly' 'belt' 'hip' 'pocket' 'seam' 'back' 'thigh' 'knee'
 * 'hand' (the other one). On the partner: 'their hand', 'their left shoulder', 'their back' ... (see THEIRS in touch.ts). 'on': what the movement is done at. 'here': where the recording has it, only the fingers close as told. Or a place before him, in arm's lengths from the shoulder of that arm: [outwards, up, ahead].
 */
export type Spot = string | readonly [out: number, up: number, ahead: number];
/** From and to in seconds of the recording: a hand that is on something meanwhile. The recording brings it near, this closes the rest. */
export type Touch = readonly [from: number, to: number, hand: Side, on: Spot, shape?: Shape];

/** When a hand has got where: seconds, the place (null: back to what the arm did), how it closes there; `palm` and `fingers` turn it, in his own directions: [outwards, up, ahead]. */
export type HandKey = readonly [at: number, to: Spot | null, shape?: Shape, turn?: { readonly palm?: readonly [number, number, number]; readonly fingers?: readonly [number, number, number]; readonly off?: readonly [number, number, number]; readonly elbow?: readonly [number, number, number] }];
/**
 * A movement nobody has recorded, set by hand over somebody who lives and breathes: when each hand is where, how trunk and head go with it. What stands between two keys is worked out: hands swing in arcs, start and stop softly, and go a
 * little too far when they are quick. Degrees: `trunk` [second, forward, to the left, turned left], `head` [second, down, turned left, tilted left]. `low` [second, 0 up .. 1 squatting].
 */
export interface Keys {
  readonly seconds: number; readonly right?: readonly HandKey[]; readonly left?: readonly HandKey[];
  readonly trunk?: readonly (readonly [at: number, forward: number, side?: number, turn?: number])[]; readonly head?: readonly (readonly [at: number, down: number, turn?: number, tilt?: number])[]; readonly low?: readonly (readonly [at: number, low: number])[];
  /** While it goes round (`loops`), only this stretch repeats: raising the arm and taking it down again happen once. */ readonly round?: readonly [from: number, to: number];
}

/**
 * Where a ball is from this second on: in a hand (`right`, `left`, `both`), on the floor of the hall just now (`floor`: it bounces), lying before him (`lies`, at `spot`), on its way to somebody or something, or out into the world as his hand threw it (`away`; the
 * number: metres a second, for a club or a foot), or in his hands because somebody threw it to him (`comes`). Between two of these it flies by itself.
 */
export type BallKey = readonly [at: number, where: 'right' | 'left' | 'both' | 'floor' | 'lies' | 'away' | 'comes', speed?: number];

/** The other half of a movement for two. Both were recorded in one room at the same time; hands meet because each knows where the other one stands. */
export interface Duet {
  readonly m: string; readonly f?: string;
  /** Where he stands when it begins, seen from the first: metres to the left and ahead, and how far he faces to the left of the first's own direction, degrees: 180 is face to face. Measured at the touch, on people whose hips are 0.895 m high; recordings of two bring it with them, so it is only written for those put together here. */
  readonly at?: readonly [x: number, z: number, turn: number];
  readonly touches?: readonly Touch[];
  /** What the first holds goes over to him: at this second, into this hand. */
  readonly takes?: readonly [at: number, hand: Side];
  /** He sits when it begins. */ readonly seat?: string;
  /** He goes on in this act when it is over. */ readonly then?: string;
}

/** How a movement is done. `m`/`f`: recordings of men and women; one is enough for both. */
export interface Act {
  m?: string; f?: string;
  /** Other recordings of the same movement. Whoever begins it takes one that nobody near him is in and that he did not take last: six people in conversation do not all lift the same arm. */
  ways?: readonly (readonly [m: string, f?: string])[];
  /** It may as well be done with the other hand: half and half. Not for a salute. */ sides?: boolean;
  /** Somebody who talks in this mood makes such gestures with it (`person.say`). */ says?: 'calm' | 'happy' | 'angry' | 'sad' | 'scared' | 'drunk';
  /** Leaves the legs to walking and standing. */
  upper?: boolean;
  /** With `upper`: whoever only stands does it with all of his body, for that is where such recordings live: weight on the other leg, a step, bent knees. */ whole?: boolean;
  /** He lies on the ground in the end, and on what: so he gets up again as one does from there. */ lies?: 'back' | 'belly' | 'side';
  /** Goes on by itself: looping it looks right. */
  loops?: boolean;
  /** For somebody who stands: it ends as soon as he walks off. */
  stands?: boolean;
  /** A way to stand, see stance.ts: hands somewhere, everything else as he always stands. */
  stance?: Arms;
  /** Leans on what is near while he stands so. */
  leans?: boolean;
  /** Stays in the last pose until something else is asked for. */
  stays?: boolean;
  /** Enter and stay: another recording that loops once the first is over. */
  then?: readonly [m: string, f?: string];
  /** The recording by which he comes out of one that stays or goes round: up from the squat, off the knees. Its speed: `leavesAt`. */
  leaves?: readonly [m: string, f?: string]; leavesAt?: number;
  from?: number; to?: number; speed?: number;
  /** Also: hands in the air, squat depth 0..1. */
  up?: number; low?: number;
  /** Moves the body along the ground as recorded. */
  travels?: boolean;
  mood?: string;
  /** Meant for somebody: turns to whoever he looks at, otherwise to a camera this near. */
  shows?: number;
  /** His eyes stay on what he does, as in the recording, unless he is told to look somewhere. */
  heeds?: boolean;
  /** Is in his hand meanwhile, if that one is empty: he gets it when he begins and it is gone when he is done. An id of the library or of small.ts. */
  thing?: string; hand?: Side;
  touches?: readonly Touch[];
  /** He plays with a ball (`thing`): when it is where. `catches`: the movement by which the other one (`with`) catches it. */ ball?: readonly BallKey[]; catches?: string;
  /** Where, seen from him when it begins, the thing is that it is done at: metres to his left, up, ahead. */ spot?: readonly [left: number, up: number, ahead: number];
  /** What he holds is a long handle, and both hands are on it as in the recording: broom, shovel, axe. `hand` is the one nearer to where it works. */ pole?: boolean;
  /** At this second what it is done at goes into his hand (`hand`, or the right one); or what he holds is laid down there. */
  takes?: number; lays?: number;
  keys?: Keys;
  duet?: Duet;
  /** Goes to a seat, a table, a wall ... first: what `on` may be, and what is looked for near by without it. */
  at?: 'seat' | 'moving' | 'thing' | 'place';
  /** With `at: 'moving'`: how far he opens it, 0 shut .. 1. */ opens?: number;
  /** With `at`: how far before it he stands, metres. */ stand?: number;
  about: string;
}

/** Everything that is known about a movement. */
export interface Move extends Act {
  set: SetName;
  /** Other words people look for it by. What stands in `about` and in the name counts anyway. */
  also?: string;
  /** What has to be there, in single words: seat door wall table partner car thing ... Nothing: just the person. */
  needs?: string;
  /** The line of code, where it is not `joe.act('<name>')`. It is really run: by `./gecam look`, by the tests, and BACKLOT writes it on the slate. Names it may use: STAGE in tools/moves/game.ts. */
  code?: string;
  /** What often comes before and after it: names of movements. */
  before?: string; after?: string;
  /** A way to walk, by this name in `person.gait()`. */
  gait?: string;
  /** Has a call of its own (goTo, follow, ride ...): `code` says which. `act(name)` finds its way there as well. */
  order?: boolean;
  /** For one sex only, or for creatures. */ who?: 'm' | 'f' | 'creature';
  /** The engine plays it by itself: every page takes it along. */ always?: boolean;
  /** Not to be seen in BACKLOT, and why. */
  none?: string;
}
export type Moves = Record<string, Move>;
/** A set of records, each told to which set it belongs. */
export const set = (name: SetName, all: Record<string, Omit<Move, 'set'>>): Moves => { for (const k in all) (all[k] as Move).set = name; return all as Moves; };

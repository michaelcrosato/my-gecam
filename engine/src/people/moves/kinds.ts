import type { Arms } from '../stance.ts';

/**
 * What a movement is made of, and what is known about it. Everything about one stands in one record, in the file of its set (going.ts, house.ts, together.ts ...): `./gecam find`, `look` and `help moves`, the
 * packer, the tests, BACKLOT and the engine all read these and nothing else. Pure data: Node reads it without a page.
 */
export type SetName = 'going' | 'standing' | 'talking' | 'house' | 'kitchen' | 'work' | 'cars' | 'together' | 'dance' | 'sport' | 'fear' | 'fight' | 'police' | 'wild' | 'crowd' | 'music' | 'drama' | 'water';
export const SETS: Record<SetName, string> = {
  going: 'walking, running, turning, stairs', standing: 'standing about, waiting, leaning', talking: 'talking and gestures', house: 'doors, seats, bed, telephone, reading, dressing', kitchen: 'cooking, eating, drinking, cleaning', work: 'tools, loads, yard and workshop', cars: 'in, out of and around cars',
  together: 'two people: greeting, helping, holding, giving', dance: 'dancing, bar, music', sport: 'training and ball games', fear: 'fear, grief, hiding, sneaking', fight: 'blows, falls, getting up', police: 'police and soldiers', wild: 'camp, wood, creatures, cameras', crowd: 'many people', music: 'playing an instrument', drama: 'acted scenes: an interrogation, bad news, somebody who breaks down', water: 'swimming, floating, into the water and out of it',
};
/** What one does in deep water (people/swimming.ts): strokes, what one does on the spot, and the ways in and out. */
export type Water = 'tread' | 'call' | 'drown' | 'rest' | 'dead' | 'breast' | 'crawl' | 'back' | 'jump' | 'dive' | 'out' | 'aboard';

type Side = 'left' | 'right';
/** How a hand closes, and what of it touches: see touch.ts. */
export type Shape = 'tip' | 'open' | 'flat' | 'rest' | 'fist' | 'point' | 'tips' | 'tube' | 'hook' | 'shake' | 'pinch' | 'thumb' | 'knob' | 'bar' | 'pull' | 'along' | 'five' | 'two' | 'three' | 'four' | 'quote' | 'okay' | 'call' | 'bit' | 'bunch' | 'beak' | 'jaw' | 'claw' | 'ell' | 'crossed';
/**
 * Where a hand goes. On his own body: 'brow' 'eyes' 'crown' 'ear' 'cheek' 'nose' 'lips' 'chin' 'nape' 'throat' 'heart' 'shoulder' (the other one) 'elbow' (the other one) 'wrist' (the other one) 'belly' 'belt' 'hip' 'pocket' 'seam' 'back' 'thigh' 'knee'
 * 'hand' (the other one). 'skin': where and how the recording has the hand, only moved in or out until it lies on his own skin or clothes, whoever he is; 'face': the same for head and neck alone (rubbing, scratching, coughing). On the partner: 'their hand', 'their left shoulder', 'their back' ... (see THEIRS in touch.ts). 'on': what the movement is done at; 'on bow': the part or place of it that has this name, wherever it goes. 'here': where the recording has it, only the fingers close as told. Or a place before him, in arm's lengths from the shoulder of that arm: [outwards, up, ahead].
 */
export type Spot = string | readonly [out: number, up: number, ahead: number];
/**
 * How a hand, or what it holds, is turned and shifted: [outwards to the side of that hand, up, ahead], in the directions of the one whose hand it is. `palm` and `fingers` for the hand itself; `way`: where the end that works of what he holds points (blade, bristles, bowl
 * of the spoon), `up`: where its thumb side looks. `off`: so far beside the place, metres on somebody 1.80 m tall. `elbow`: where that one goes.
 */
export interface Turn { readonly palm?: readonly [number, number, number]; readonly fingers?: readonly [number, number, number]; readonly way?: readonly [number, number, number]; readonly up?: readonly [number, number, number]; readonly off?: readonly [number, number, number]; readonly elbow?: readonly [number, number, number]; /** Seconds. With shape 'tip': on the whole it is at the place, and what the hand does more quickly than that stays: teeth are brushed, hair is combed. With 'free' over a table (`top`): so often its lowest point comes back down to it (`off[1]` above it: a board). */ readonly loose?: number }
/**
 * From and to in seconds of the recording: a hand that is on something meanwhile. The recording brings it near, this closes the rest. Shape 'tip': not the hand but the end of what it holds (its `tip`, or its place of that name) goes there:
 * a cup to the 'lips', a receiver to the 'ear', a bottle to the 'other' (what the other hand holds). 'free': nowhere, only `turn` counts: a knife level over the board, a spoon down into the bowl.
 */
/** With shape 'along' and place 'on' (see Act.spot): the hand keeps to the thing exactly as it did in the recording. */
export type Touch = readonly [from: number, to: number, hand: Side, on: Spot, shape?: Shape, turn?: Turn];

/** Where a sound comes from: his mouth, a hand, between both hands, a foot, his trunk, what he does it at, or the end that works of what he holds. */
export type Source = 'mouth' | 'right' | 'left' | 'hands' | 'right foot' | 'left foot' | 'body' | 'on' | 'thing';
/**
 * What one hears: at which second of the recording (of the `keys`, if there is no recording, or one that is over long before them), what (a word of heard.ts, 'laugh', or the id of a sound of the library), how loud against the real thing (1), and from where, if not from where such a thing comes from anyway. `[from, to]`: it goes on that long
 * (to 1e9: until he stops, also in what follows the first recording). Many of one kind: `['clap', 0.9, 1.2, 1.5]`. What goes round is heard every time. Steps, voices, doors and furniture are heard by themselves.
 */
export type Noise = readonly [at: number | readonly [from: number, to: number], what: string, loud?: number, from?: Source] | readonly [what: string, ...at: number[]];
/** One list for all recordings of a movement; or one for each by its name, for a man and a woman do the same at other seconds. */
export type Sounds = readonly Noise[] | { readonly [recording: string]: readonly Noise[] };

/** When a hand has got where: seconds, the place (null: back to what the arm did), how it closes there; `palm` and `fingers` turn it, in his own directions: [outwards, up, ahead]. Whoever sits at a steering wheel has two places more: its 'rim', on top of it at ten or at two, and its 'hub'; null is where he holds it. */
export type HandKey = readonly [at: number, to: Spot | null, shape?: Shape, turn?: Turn];
/**
 * A movement nobody has recorded, set by hand over somebody who lives and breathes: when each hand is where, how trunk and head go with it. What stands between two keys is worked out: hands swing in arcs, start and stop softly, and go a
 * little too far when they are quick. Degrees: `trunk` [second, forward, to the left, turned left], `head` [second, down, turned left, tilted left]. `low` [second, 0 up .. 1 squatting].
 */
export interface Keys {
  readonly seconds: number; readonly right?: readonly HandKey[]; readonly left?: readonly HandKey[];
  readonly trunk?: readonly (readonly [at: number, forward: number, side?: number, turn?: number])[]; readonly head?: readonly (readonly [at: number, down: number, turn?: number, tilt?: number])[]; readonly low?: readonly (readonly [at: number, low: number])[];
  /** A heel that goes up and down without end, four or five times a second, while the ball of the foot stays on the floor, and the knee with it: [second, how much of it the left one does, the right one], 0..1. */ readonly heels?: readonly (readonly [at: number, left: number, right?: number])[];
  /** While it goes round (`loops`), only this stretch repeats: raising the arm and taking it down again happen once. */ readonly round?: readonly [from: number, to: number];
  /** Fingers that drum on what they lie on, one after the other from the little one to the first: from when to when, which hand, how many times a second. */ readonly taps?: readonly (readonly [from: number, to: number, hand: 'left' | 'right', often: number])[];
  /** The thumbs of folded hands go round each other: from when to when, how many times a second. */ readonly twiddles?: readonly (readonly [from: number, to: number, often: number])[];
}

/**
 * Where a ball is from this second on: in a hand (`right`, `left`, `both`), on the floor of the hall just now (`floor`: it bounces), lying before him (`lies`, at `spot`), on its way to somebody or something, or out into the world as his hand threw it (`away`; the
 * number: metres a second, for a club or a foot), or in his hands because somebody threw it to him (`comes`). Between two of these it flies by itself.
 */
export type BallKey = readonly [at: number, where: 'right' | 'left' | 'both' | 'floor' | 'lies' | 'away' | 'comes', speed?: number];

/** The other half of a movement for two. Both were recorded in one room at the same time; hands meet because each knows where the other one stands. */
/** Over something, under it, up on it or down from it: where it was in the recording, and how high. He goes to where that begins before the real one, and the height goes with it. */
export interface Over {
  /** Its middle, seen from where he began: metres to his left and ahead of him. `edge`: the edge he goes down from. */ at: readonly [left: number, ahead: number];
  /** Metres: across his way, high, along his way. `under`: how much room there was below it. */ size: readonly [wide: number, high: number, deep: number];
  /** How high above the floor the ground was that he went by, and when; it goes over softly from one to the next. On a wall he steps on it is as high as the wall, and in the air it is on its way there. */ levels?: readonly (readonly [second: number, metres: number])[];
  /** From how high to how high it looks right. */ high?: readonly [from: number, to: number]; under?: boolean; /** Along it instead of across: a beam. */ along?: boolean; /** Down from where he stands. */ edge?: boolean;
  /** Second at which he leaves the ground, or puts a hand on it: until then he may get into it out of a run. */ takes?: number;
  /** From when to when which hand lies on top of it. */ hands?: readonly (readonly [from: number, to: number, hand: 'left' | 'right'])[];
}
export interface Duet {
  /** Both walk, in step, by the way the engine finds (`to`, or straight ahead): where the other one is, seen from the first, metres to the left and ahead. No recordings: `keys` and `touches` say what the arms do, by seconds since they stand beside each other; `waits` so long before the first step. `step`: 0.5 for left foot with right foot. */
  readonly walks?: { readonly at: readonly [x: number, z: number]; readonly speed?: number; readonly waits?: number; readonly gaits?: readonly [first: string | null, second: string | null]; readonly step?: number };
  /** They turn slowly about each other meanwhile, degrees a second to the left: a slow dance. */ readonly spins?: number;
  /** Both have one thing in their hands: what it is if they are not told (`on`), at which second it leaves the ground and when it stands there again; `bars`: held by its two long bars (stretcher, ladder) instead of its lower edge; `high`: metres over the ground where they hold it while they walk. */
  readonly shares?: { readonly thing?: string; readonly takes: number; readonly lays?: number; readonly bars?: boolean; readonly high?: number };
  readonly m?: string; readonly f?: string;
  /** Where he stands when it begins, seen from the first: metres to the left and ahead, and how far he faces to the left of the first's own direction, degrees: 180 is face to face. Measured at the touch, on people whose hips are 0.895 m high; recordings of two bring it with them, so it is only written for those put together here. */
  readonly at?: readonly [x: number, z: number, turn: number];
  readonly touches?: readonly Touch[];
  /** What the first holds goes over to him: at this second, into this hand. */
  readonly takes?: readonly [at: number, hand: Side];
  /** He sits when it begins, in this act: `sit`, `sit_table`. Whoever stands is sent to the nearest seat first. */ readonly seat?: string;
  /** He goes on in this act when it is over; with `sit` he just stays seated. */ readonly then?: string;
  /** The same for the first of the two. */ readonly own?: { readonly takes?: readonly [at: number, hand: Side]; readonly seat?: string; readonly then?: string; readonly lips?: readonly (readonly [from: number, to: number, on: string, short?: number])[] };
  /** At this second their bodies touch, or are so many metres apart (less than nothing: pressed together). Recordings are of slim people: with this nobody ends up in the other one's coat. */ readonly near?: readonly [at: number, gap: number];
  /** So many metres closer together than recorded, all the time: for arms that would not reach. */ readonly closer?: number;
  /** Seconds in which those who sit already go over into it, for a recording that begins calmly; else a third of one. */ readonly soft?: number;
  /** What it is done at (`{ on: chair }`): at that second the first (a) or the other one (b) sits on it, or it stands between them (mid). */ readonly on?: readonly [who: 'a' | 'b' | 'mid', at: number];
  /** He stays as he stands, for he knows of nothing: the first one goes to where he has to be, behind him or beside him. */ readonly keeps?: boolean;
  /** He sits or lies there and goes on with what he does (he is asleep, he works) until this second; then he leaves off by himself and is awake. He has no recording of his own, only `keys`: what he feels of it, and what he does when he is awake. */ readonly wakes?: number;
  /** The taller of the two takes the part of the first one, whoever was told: to kiss somebody smaller one bends down, and nobody gets taller by leaning. */ readonly tall?: boolean;
  /** From when to when his lips are at a place on the first (`their left cheek`, `their right ear`, `their lips`): he bends down to it, or stretches. `own.lips`: those of the first on him. `short`: so many metres before it they stop. */ readonly lips?: readonly (readonly [from: number, to: number, on: string, short?: number])[];
  /** At this second what is in the glass of the first is in the face of the other. */ readonly wets?: number;
  /** Set by hand over his recording, as `keys` of the act are over that of the first; places on the other one may stand in both. */ readonly keys?: Keys;
  /** How he feels meanwhile; and from when to when his eyes are shut. */ readonly mood?: string; readonly eyesShut?: readonly [from: number, to: number];
  /** What one hears of him. */ readonly sounds?: Sounds;
}

/** How a movement is done. `m`/`f`: recordings of men and women; one is enough for both. */
export interface Act {
  m?: string; f?: string;
  /** Other recordings of the same movement. Whoever begins it takes one that nobody near him is in and that he did not take last: six people in conversation do not all lift the same arm. */
  ways?: readonly (readonly [m: string, f?: string])[];
  /** It may as well be done with the other hand: half and half, or the one that is asked for (`act('wave', { hand: 'left' })`). Not for a salute. */ sides?: boolean;
  /** Somebody who talks in this mood makes such gestures with it (`person.say`). */ says?: 'calm' | 'happy' | 'angry' | 'sad' | 'scared' | 'drunk';
  /** Rolls, flips, stands on his hands: near the ground his body is as the recording has it, and nobody lays him flat. */ rolls?: boolean;
  /** Leaves the legs to walking and standing. */
  upper?: boolean;
  /** With `upper`: whoever only stands does it with all of his body, for that is where such recordings live: weight on the other leg, a step, bent knees. */ whole?: boolean;
  /** He lies on the ground in the end, and on what: so he gets up again as one does from there. */ lies?: 'back' | 'belly' | 'side';
  /** Goes on by itself: looping it looks right. */
  loops?: boolean;
  /** For two, with `loops`: only this stretch repeats. What is before it happens once, and so does what comes after. */
  round?: readonly [from: number, to: number];
  /** For somebody who stands: it ends as soon as he walks off. */
  stands?: boolean;
  /** A way to stand, see stance.ts: hands somewhere, everything else as he always stands. */
  stance?: Arms;
  /** Leans on what is near while he stands so; with `keys` he does that meanwhile. 'back': with his back against it, and one foot as well if he is of that kind. */
  leans?: boolean | 'back';
  /** Stays in the last pose until something else is asked for. */
  stays?: boolean;
  /** Enter and stay: another recording that loops once the first is over. */
  then?: readonly [m: string, f?: string];
  /** The recording by which he comes out of one that stays or goes round: up from the squat, off the knees. Its speed: `leavesAt`. */
  leaves?: readonly [m: string, f?: string]; leavesAt?: number; /** On a seat: how he sits there after that, if not like anybody: at the piano, a foot on the pedal. */ rests?: readonly [m: string, f?: string];
  from?: number; to?: number; speed?: number;
  /** Also: hands in the air, squat depth 0..1. */
  up?: number; low?: number;
  /** Moves the body along the ground as recorded. */
  travels?: boolean;
  /** Goes over, under, up or down something: `act('vault', { on: wall })`. */ over?: Over;
  /** Begins in the middle of a walk or a run: he takes a run-up straight ahead first, unless he runs already. */ runs?: boolean;
  mood?: string;
  /** From when to when his eyes are shut. */
  eyesShut?: readonly [from: number, to: number];
  /** What his face says from this second on, whatever he feels: he forces a smile. Null: what he feels, as before it and after it. */
  looks?: readonly (readonly [at: number, mood: string | null])[];
  /** What one hears of it, to the moment: the knock when the knuckles meet the door. Measured by tools/moves/hear.ts. */
  sounds?: Sounds;
  /** From when to when smoke comes out of his mouth, or breath one sees in the cold. */
  puffs?: readonly (readonly [from: number, to: number])[];
  /** Meant for somebody: turns to whoever he looks at, otherwise to a camera this near. */
  shows?: number;
  /** Thrown against what is behind him, a wall, a car, a counter: the second at which his back meets it. Up to two metres off he gets there, and with his back square to it; with nothing there he goes as it was recorded. */
  backs?: number;
  /** The second at which he loses the ground: from there on he falls by his own weight, over and over as long as it goes down before him, and at the bottom he lies as he has come to lie, on back or belly, alive. The movement is over then. */
  tumbles?: number;
  /** His eyes stay on what he does, as in the recording, unless he is told to look somewhere. */
  heeds?: boolean;
  /** Is in his hand meanwhile, if that one is empty: he gets it when he begins and it is gone when he is done. An id of the library or of small.ts. */
  thing?: string; hand?: Side;
  touches?: readonly Touch[];
  /** He plays with a ball (`thing`): when it is where. `catches`: the movement by which the other one (`with`) catches it. */ ball?: readonly BallKey[]; catches?: string;
  /**
   * Where the thing is that it is done at, seen from him when it begins: metres to his left, up, ahead, on the body all recordings lie on (hips 0.895 m high): a nail, a cut, a chopping board, a wall, the ground, a ball that lies there. With `on` he
   * stands so that the real one is there (its `tip`, if it has one), and both hands (or those with a touch 'along') keep to it as they did in the recording, whatever his size and however high it is. A height of 0 is the ground there. null: that
   * way by his own body; `[null, 0, null]` is a broom, whose head stays on the floor.
   */ spot?: readonly [left: number | null, up: number | null, ahead: number | null];
  /** With `pole`, for what strikes, cuts or digs: which way its working side looks: as far `up` as it goes (the hollow of a shovel), `down` (tines), ahead in a `swing` over the head (an axe), or straight `ahead` (a wheel cross). The hand at its end carries it then, and the other one slides. */ face?: 'up' | 'down' | 'swing' | 'ahead';
  /** With `pole`, where both hands are close together (golf, baseball): the way to its business end in the axes of the hand that holds it; that hand alone leads. */ rod?: readonly [x: number, y: number, z: number];
  /** With `pole`: 1 if the thumb points to the business end, -1 if away, for the hand nearer to it and the one at the end. Otherwise as the thing says. */ thumbs?: readonly [near: 1 | -1, rear: 1 | -1];
  /** What he holds or takes is a box in both arms: it hangs level between his hands as they are, whatever its size, stands where it stands until `takes`, and on what is under it at `lays`. `spot`: where it stands when it begins. */ crate?: boolean;
  /** What he does to the thing he does it at: from this second on its own `userData.work` goes to that amount, at once or within so many seconds: the nail goes in blow by blow, the log falls apart. `part`: which of its works, if it has several: first the ribbon, then the lid. At the wheel of a car: from then on the horn, for so many seconds. */ works?: readonly (readonly [at: number, amount: number, seconds?: number, part?: string])[];
  /** It begins on the ground: whoever lies there goes over into it as he lies, whoever stands goes down first, by this movement. */ lain?: string;
  /** From this second on `thing` is in his hand, out of a holster or a pocket, and stays there when he is done. */ pulls?: number;
  /** At this second of it he is on his knees: whoever kneels already begins there. */ kneeling?: number;
  /** With `bed`: whoever lies in bed already begins at this second of it: the way to bed is behind him. */ abed?: number;
  /** Is in the other hand meanwhile: fork and knife, bottle and glass, pad and pen. */ thing2?: string;
  /** Holds `thing` the other way round: the end that works comes out at the little finger. A spoon in a bowl, a dagger, a ski stick. */ down?: boolean;
  /** So high over the floor was the table, the counter, the bench at which it was recorded, metres, on people whose hips are 0.895 m high. The hands go up or down with the one that is there now. */ top?: number;
  /** So far before him stood the door, the pane, the wall he works at when it was recorded, metres from where he stood when it began, on the same people. The hands go on or back with the one that is there now. */ front?: number;
  /** At a piano: so high over the floor were the white keys, and so far before his hips their front edges, metres, on people whose hips are 0.895 m high; and the seconds between two notes. His fingers play on the one that is there (anything with a mark `keys` and `userData.press`: `piano_console`), and its keys go down. */ keyboard?: readonly [high: number, ahead: number, note: number];
  /** At a drum kit, a stick in each hand: what is struck, sixteenth by sixteenth (people/drums.ts). The tips of the sticks land on the drums that are there (anything with marks `seat`, `snare`, `hihat edge` ... and `userData.hit`: `drum_kit`). */ kit?: { readonly bpm: number; readonly hat: string; readonly back: string; readonly foot: string };
  /** With a guitar (`thing`, or one of his own: `{ thing: guitar }`) that hangs from his chest: where that was in the recording, seen from the joint of his upper chest, metres to his left, up, ahead: its lower end, the head of its neck, and where its face looks. The left hand is on the neck, the right one over the strings. */ strap?: { readonly end: readonly [number, number, number]; readonly head: readonly [number, number, number]; readonly face: readonly [number, number, number] };
  /** What it is done at (`on`) goes along over the ground from this second to that, as far as his hands come: a crate that is pushed, a sack that is dragged, a trolley, a car out of petrol. `spot`: where its near side was; he goes to whichever side of it he gets to first, behind a car, to the bar of a trolley. */ shoves?: readonly [from: number, to: number];
  /** What he holds is a long handle, and both hands are on it as in the recording: broom, shovel, axe. `hand` is the one nearer to where it works. */ pole?: boolean;
  /** With `pole`: its head stays on the floor, and so far from the main hand down to there it was in the recording, metres. Where it is lifted on the way back: [so far, and higher than this it was lifted]. */ floor?: number | readonly [reach: number, low: number];
  /** At this second what it is done at (`on`) goes into his hand (`hand`, or the right one); or what he holds is laid down there. Both: he puts it back where it stood. His hand finds its handle by itself. */
  takes?: number; lays?: number;
  /** At this second he lets go of it, and it stays where it is: a picture on its nail. */ hangs?: number;
  /** At this second it falls out of his hand. */ drops?: number;
  /** At this second what he holds goes into his pocket and is gone; or on his head, and stays there (from his head into the hand, if that one is empty). */ pockets?: number; wears?: number | readonly number[];
  keys?: Keys;
  duet?: Duet;
  /** Goes to a seat, a table, a wall ... first: what `on` may be, and what is looked for near by without it. 'window': of a car, to whoever sits behind it (people/atwindow.ts). */
  at?: 'seat' | 'moving' | 'thing' | 'place' | 'window';
  /** Recorded on a seat, and he is on it still when it is over: whoever stands sits down first. 'table': with his arms on one. */ sat?: true | 'table';
  /** How high the seat was in the recording, metres, if it was no ordinary chair (0.46): a bar stool, a kerb, a sagging sofa. 0: the floor, nothing is looked for. */ seat?: number;
  /** Done in a bed (`on`, 0.46 m high in the recording, its head at his left): he goes to its nearer side, and lies in it until something else is asked of him (`then`, `leaves`). */ bed?: boolean;
  /** Other recordings of the same way to sit down, for somebody who has the chair at his side or before him: the one that fits is taken. */ enters?: readonly (readonly [m: string, f?: string])[];
  /** With `at: 'moving'`: how far he opens it, 0 shut .. 1. If the record has `keys` or `m` as well, that is what he does while it is open, one hand on it. */ opens?: number;
  /** And then he shuts it again. */ shuts?: boolean; /** He throws it shut and lets go half way: it falls shut by itself, with a bang. His `keys` begin with the throw. */ slams?: boolean;
  /** With `at`: how far before it he stands, metres. */ stand?: number;
  /** Only in deep water of `g.place.sea()`: which of its movements it is. There it happens by itself as well, for whoever swims somewhere, falls in or drowns. */ water?: Water;
  about: string;
}

/** Everything that is known about a movement. */
export interface Move extends Act {
  set: SetName;
  /** Other words people look for it by. What stands in `about` and in the name counts anyway. */
  also?: string;
  /** What has to be there, in single words: seat door wall table partner car thing ... Nothing: just the person. */
  needs?: string;
  /** Which vehicle `car` is, for what is about another one than a saloon: 'motorcycle'. */ car?: string;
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

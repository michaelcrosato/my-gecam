/**
 * What the parts of the engine promise each other and every game. `g` is a `Game`; each part's class implements its interface here.
 * Units: metres, seconds, degrees clockwise from north (0 = -Z, 90 = +X), m/s, lumens, kelvin. A place is [x, z] or [x, y, z].
 */
import type { MeshStandardMaterial, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { CameraId, CameraModel } from './camera/models.ts';
import type { HoldId } from './camera/motion.ts';
import type { Shot } from './camera/shot.ts';
import type { About, Interview } from './core/about.ts';
import type { Choice } from './core/choices.ts';
import type { Tuned } from './core/dev.ts';
import type { Random } from './core/random.ts';
import type { Running, Sequence } from './core/script.ts';
import type { Engine, System } from './engine.ts';
import type { ActionDefs } from './input/actions.ts';
import type { Input, VirtualSource } from './input/input.ts';
import type { Keys, Touch } from './people/moves/kinds.ts';
import type { Lamp, LampOptions } from './light/lamps.ts';
import type { Opening, OpensOptions } from './props/opens.ts';
import type { Board } from './ui/board.ts';

/** [x, z]: on the ground there, a tripod 1.5 m above it. [x, y, z] or a Vector3: exactly there; y counts from zero, not from the ground, whose height is g.world.point([x, z]).y. */
/** A place: [x, z] on the ground, [x, y, z], a Vector3, or something that is there: `at: boat.spot([1, 3])`, `g.sound.play('knock', { at: door })`. */
export type Place = [number, number] | [number, number, number] | Vector3 | Object3D;
/** A heading in degrees, or a place to face. */
export type Facing = number | Place;
/** Something with a position that may move: a person, a car, any three.js object. */
export type Target = Object3D | { readonly position: Vector3 };
/** Anything with `done` can be waited for: `yield ranger.say('...')`. */
export interface Done { readonly done: boolean }
/** A line somebody is saying. `stop` cuts it off, with lips, hands and caption. */
export interface Line extends Done { stop(): void }

/** What a surface is made of: decides footsteps, bullet marks, tyre grip, dust and sound. */
export type Surface = 'asphalt' | 'concrete' | 'gravel' | 'dirt' | 'grass' | 'leaves' | 'mud' | 'sand' | 'snow' | 'ice' | 'wood' | 'carpet' | 'tile' | 'metal' | 'water' | 'glass' | 'cloth' | 'flesh';

// ------------------------------------------------------------------------------------------------ world
export interface Hit { point: Vector3; normal: Vector3; distance: number; surface: Surface; object: Object3D | null; person: Person | null; vehicle: Vehicle | null }
export interface Collider {
  /** 'mesh' uses the real triangles, 'box' its bounding box, false lets everything through. */
  solid?: 'mesh' | 'box' | false;
  surface?: Surface;
  /** Set for things a game moves itself (doors, lifts): kept up to date every step. */
  moves?: boolean;
  /** What it weighs, kilograms: a car that hits it sends it flying instead of stopping at it. Cones, boxes, bins, chairs and the like of the library do so by themselves; false: this one stands fast. */
  loose?: number | false;
}
export interface Body extends Done { readonly object: Object3D; push(impulse: Vector3, at?: Vector3): void; remove(): void; readonly speed: number }
export interface WorldPart extends System {
  /** Puts any three.js object into the world: lit, filmed, and solid unless told otherwise. */
  add<T extends Object3D>(object: T, o?: Collider & { at?: Place; facing?: Facing }): T;
  remove(object: Object3D): void;
  /** Ground under a point: height, slope and material. `from` = search downwards from this height (for upper floors). */
  ground(x: number, z: number, from?: number): { x: number; y: number; z: number; normal: Vector3; surface: Surface; /** There is no ground at all here; y is 0. */ none?: true };
  /** Turns a Place into a point, on the ground when no height was given. */
  point(p: Place): Vector3;
  /** Degrees clockwise from north, towards a place, a person, a vehicle or an object. */
  heading(f: Facing | { readonly position: Vector3 }, from: Vector3): number;
  /** First thing in the way. People and vehicles count unless left out. `vehicles: 'block'`: not their bodywork, only the plain boxes round which people walk. */
  ray(from: Vector3, direction: Vector3, max?: number, o?: { ignore?: readonly unknown[]; people?: boolean; vehicles?: boolean | 'block' }): Hit | null;
  /** True when nothing solid is between two points. */
  sees(a: Vector3, b: Vector3, ignore?: readonly unknown[]): boolean;
  /** Moves an upright capsule through the world: walls, slopes, steps, falling. Returns what happened. */
  walk(body: { position: Vector3; velocity: Vector3; radius: number; height: number }, dt: number): { grounded: boolean; surface: Surface; hitWall: Vector3 | null; fell: number };
  /** Way for somebody on foot round obstacles. When the place cannot be reached it ends as near as one can get. */
  path(from: Vector3, to: Vector3): Vector3[];
  /** Lets an object fall, roll and be knocked about. */
  tumble(object: Object3D, o?: { mass?: number; surface?: Surface; velocity?: Vector3; spin?: Vector3; bounce?: number }): Body;
  /** Everything solid within reach (by the box round it), nearest first. */
  near(at: Vector3, radius: number): { object: Object3D; distance: number }[];
}

// ------------------------------------------------------------------------------------------------ sky, weather, light
export type Weather = 'clear' | 'hazy' | 'broken' | 'overcast' | 'rain' | 'storm' | 'snow' | 'fog';
export interface SkyPart extends System {
  /** Clock on the tape, local time: '1994-10-21 23:48'. Moves with the game unless `frozen`. */
  time: string;
  frozen: boolean;
  /** How many game seconds pass on the clock per real second. */
  speed: number;
  weather: Weather;
  /** Changes the weather over some seconds. */
  change(to: Weather, seconds: number): Done;
  readonly night: boolean;
  /** Where the sun stands: `azimuth` in degrees clockwise from north, like every heading, `altitude` in degrees above the horizon. Follows `time` at once: set the time, read the sun. */
  readonly sun: { azimuth: number; altitude: number };
  /** Metres per second and heading it blows towards. */
  wind: { speed: number; heading: number };
  /** Rain or snow falling right now, 0..1; wetness of the ground, 0..1. */
  readonly falling: number;
  readonly wet: number;
  /** Town light on the clouds: 0 wilderness, 0.03 suburb, 0.15 big city. */
  glow: number;
  /** Moonlight is raised so that nights can be played. 1 is the real thing. */
  moonlight: number;
  /** Fog or smoke in the air besides the weather: share of light lost per metre. */
  haze: number;
  /** Colour of what floats in the air: white for fog, '#d8b98a' for dust, '#777' for smoke. */
  hazeTint: string | number;
  /** Hot air over sunlit ground, 0..1: far things swim in a long lens and far roads mirror the sky. By itself from sun, weather and season. */
  heat: number;
  /** A photographed panorama as far background. */
  backdrop(id: string | null, o?: { heading?: number }): void;
}
export interface LightPart {
  /** A lamp in the world. Parent it to anything: `car.object.add(g.light.lamp({ kind: 'spot' }))`. `bare`: only its light, no glowing bulb to be seen. */
  lamp(o?: LampOptions & { at?: Place; look?: Place; bare?: boolean }): Lamp;
}

// ------------------------------------------------------------------------------------------------ things and places
export interface PropsPart {
  /**
   * Furniture that really opens: fridge, drawers, wardrobe, window, letter box, tool chest ... `const fridge = g.props.opens('fridge', { at: [2, -3], facing: 180 })`, then `fridge.open()`, `fridge.part('freezer').open(1.5, 0.4)`, or `joe.act('open_cupboard', { on: fridge })`;
   * the player gets a prompt.
   */
  opens(kind: string, o?: OpensOptions): Opening;
  /** One library model, standing on the ground. */
  add(id: string, o?: Collider & { at?: Place; facing?: Facing; scale?: number; /** Degrees it leans to its side; past 20 it lies on its side or stands on edge, resting on the ground. */ tilt?: number; on?: Object3D; /** Lamps shine after dark by themselves; this decides it. They are in `object.userData.lamps`. */ lit?: boolean; /** What somebody has painted on it by hand: `g.props.add('protest_sign', { words: 'MORE DUCKS' })`. */ words?: string }): Object3D;
  /** Many of them, instanced, spread by a rule. */
  scatter(ids: readonly string[], o: { area: Area; count?: number; every?: number; avoid?: readonly Area[]; scale?: [number, number]; solid?: boolean; seed?: string }): Object3D;
  /** A tiling library material for your own meshes; uv in metres divided by `metres`. */
  material(id: string, o?: { metres?: number; tint?: string | number; rough?: number }): MeshStandardMaterial;
  /** A photographed flat: poster, sign, rug, facade, shop shelf. Glows by itself at night where it should. */
  picture(id: string, o: { at: Place; facing: Facing; width?: number; lit?: boolean; lying?: boolean; /** Cut out a part: x0, y0, x1, y1 from the top left, 0..1. */ part?: [number, number, number, number] }): Object3D;
}
/** Where things go: a circle, a rectangle or a strip along a line. */
export type Area = { round: Place; radius: number } | { from: [number, number]; to: [number, number] } | { along: readonly Place[]; width: number };
/** Every generated place returns one of these, plus what is special about it. */
export interface Built { readonly object: Object3D; /** Good spots by name: doors, beds, a clearing, the pit lane. */ readonly spots: Record<string, Vector3>; /** Is a point inside it? */ contains(p: Vector3): boolean }

// ------------------------------------------------------------------------------------------------ people
export type Mood = 'calm' | 'happy' | 'angry' | 'scared' | 'sad' | 'tired' | 'hurt' | 'drunk';
export interface Person {
  /** Stands in captions and in the log. */
  readonly name: string;
  /** The figure; feet at its origin, its front is +Z. */
  readonly object: Object3D;
  /** The feet. `dale.position.copy(g.world.point([3, -2]))` or `.set(x, y, z)` puts him somewhere else at once; it is always the same vector, so do not assign another one. */
  readonly position: Vector3;
  /** Degrees clockwise from north (-Z); may be set, `face` turns them by themselves. */
  heading: number;
  /** Shows in face, stance, pace, idle and talk. */
  mood: Mood;
  /** 100 at first. Set it, or `hit` them; at 0 they fall and are dead. */
  health: number;
  readonly alive: boolean;
  readonly speed: number;
  readonly talking: boolean;
  /** Has agreed to be shown: the tape leaves his face alone (`faces` in `game()` says how it hides the others). False unless you say so; creatures and masks need no leave. */
  signed: boolean;
  /** Yours: what the game wants to remember about him, `dale.data.role = 'witness'`. The engine never looks at it. */
  data: Record<string, any>;
  /**
   * Walks there round obstacles, up stairs and through doors, which he takes by the handle unless they are locked (`shuts`: and shuts them behind him): 1.3 m/s, with `run` 3.7, or `speed` in m/s; a way to walk (`gait`) brings its own speed. `facing`: with his
   * front towards that place or person all the way, backwards or sideways if it has to be. Done when
   * within `near` (0.3 m of a place, 1.1 m of somebody). Where no way leads they go as near as they can, look for a way again for 5 to 20 s, and are done then,
   * too: compare `position` if it matters. Shut in by accident, on a chair or behind a rail, they get out by themselves.
   */
  goTo(to: Place | Target, o?: { speed?: number; run?: boolean; near?: number; facing?: Place | Target; shuts?: boolean }): Done;
  /** Keeps `distance` (1.6 m) to somebody until the next order. */
  follow(who: Target, o?: { distance?: number; run?: boolean }): Done;
  /** Runs until `until` metres (25) away. */
  flee(from: Target, o?: { until?: number; speed?: number }): Done;
  /** Drops every order and act. A mind (`fight`, `fear`) goes on: `peace()` ends that. */
  stop(): void;
  /** What he does until told otherwise, as in `add`: `joe.doing = 'patrol'`. He begins at once, and gets up for it if he sits. Whatever he is asked for later goes before it; to what goes on, a round, a cigarette, a book, he comes back afterwards, to a posture not. null: he just stands there again. */
  doing: string | null;
  /** Eyes, head and shoulders follow it; what is behind them they turn to by the short way, no further than they must. null lets the eyes wander. */
  lookAt(what: Target | Place | null): void;
  /** Turns there: degrees, a place, or whatever has one (the player, a person, a vehicle, an object). On `g.player.person` it turns the player. */
  face(f: Facing | Target): Done;
  /** Speaks with moving lips, closed captions and a voice, if one was made for the line. While somebody is heard he waits for a pause: `over` talks over them, `must` waits as long as it takes. `act`: a gesture that begins with the voice: say('It was THIS big!', { act: 'explain_big' }). */
  say(text: string, o?: { mood?: Mood; loud?: boolean; radio?: Speech['radio']; over?: boolean; must?: boolean; act?: string; /** Begins so many seconds into the recording: for whoever comes in while he is speaking. */ start?: number }): Line;
  /**
   * Any movement of the catalogue by its name: `./gecam find <what one sees, in your own words> --kind move`, `./gecam look <name>` shows it, `./gecam help moves` lists them all. Done when it is over; those that last (sit, lie, kneel, surrender) are done once they are down
   * and stay so until the next order. `with`: somebody else who takes part or is meant: `june.act('shake_hands', { with: walt })`; they come together by themselves. `on`: the thing or place it is done at, a chair, a door, a wall, a fridge: he goes there first; `part`:
   * which part of it, a drawer. `to`: where to, for ways to walk and to carry. `thing`: what he has in his hand for it instead of the usual; `hand`: in which.
   */
  act(name: string, o?: { loop?: boolean; seconds?: number; speed?: number; with?: Person | PlayerPart; on?: Target | Place | object; to?: Place | Target; hand?: 'left' | 'right'; thing?: string | Object3D; part?: string; /** Nobody hears it: no knock, no laugh. */ silent?: boolean }): Done;
  /**
   * Library id or any object. Models that can be held carry empties: `grip` meets the palm of the main hand, `grip2` the other
   * hand's (none = one-handed); +Z of both is the business end (barrel, beam, lens), +Y the thumb side. `data.hold` in the index
   * says how: 'pistol' | 'long' | 'torch' | 'mic' | 'radio' | 'camera' | 'club' | 'ball' | 'carry'.
   */
  hold(item: string | Object3D | null, hand?: 'right' | 'left'): void;
  /** Points what they hold at it; a microphone they hold out to somebody's mouth. */
  aimAt(what: Target | Place | null): void;
  /**
   * With a microphone in the hand: asks somebody. It is held out to him from the first question on, while he answers and while everybody waits for him, and comes back to her own mouth for
   * every line of hers. They look at each other, unless told to look at something else. null: that was all.
   */
  interview(who: Person | PlayerPart | null): void;
  /** Hurts them where they were hit (`from`: where it came from, `at`: the point on the body); at 0 health they fall. A hit in the leg makes them limp, one in the arm can cost them the weapon. Refused for children. */
  hit(damage: number, from?: Vector3, at?: Vector3): void;
  /** Where a named joint is: 'head', 'chest', 'rightHand', 'leftFoot', ... */
  joint(name: string): Object3D;
  remove(): void;
}
/** A movement a game has made itself, by `keys` (which hand is where at which second: `./gecam help moves`), or out of a recording of the library. */
export interface Taught {
  /** What one sees. */ about?: string; keys?: Keys; /** Recordings, of men and of women, and which seconds of them. */ m?: string; f?: string; from?: number; to?: number; speed?: number;
  /** The legs go on walking or standing; with `keys` alone they do so anyway. */ upper?: boolean; /** Goes round. */ loops?: boolean; /** He stays like this until something else comes. */ stays?: boolean; /** Ends when he walks off. */ stands?: boolean; /** Goes along the ground as recorded. */ travels?: boolean;
  /** Degrees: he turns to whom it is meant for, so far that it is shown to him. */ shows?: number; /** What is in the hand for it, if the hand is empty. */ thing?: string; hand?: 'left' | 'right'; touches?: readonly Touch[]; mood?: string;
}
export interface PeoplePart extends System {
  /**
   * `doing` is what they do until told otherwise ('guard', 'smoke', ...); `seed`: any word, for other clothes and ways; `like: norm`: in his clothes, for somebody who takes his place; `voice` fits the body by itself. `at: [x, z]` means the
   * ground: where a vehicle or a table stands, free ground beside it. `[x, y, z]` puts them up there.
   */
  add(id: string, o: { at: Place; facing?: Facing | Target; name?: string; voice?: string; mood?: Mood; doing?: string; holds?: string; health?: number; seed?: string; signed?: boolean; like?: Person }): Person;
  /** A movement of your own, for everybody: `g.people.teach('tip_hat', { about: 'tips his hat', keys: { seconds: 1.8, right: [[0.5, 'brow', 'pinch'], [1.7, null]] } })`, then `joe.act('tip_hat')`. How: `./gecam help moves`. */
  teach(name: string, act: Taught): void;
  readonly all: readonly Person[];
  /** Background people who walk about, stand and talk; a shot scatters them. `look`: what they all face, for those who watch or cheer. */
  /** `seats`: the middles of the tops of what they sit on, a grandstand's, instead of an area. What comes back has `userData.tell('sit' | 'stand' | 'cheer' | 'clap' | 'stop' | 'go' | 'back', (at, i) => boolean)`: for all of them, or for some. */
  crowd(o: { area?: Area; seats?: readonly Place[]; count: number; ids?: readonly string[]; doing?: 'walk' | 'stand' | 'cheer' | 'sit' | 'dance' | 'mosh'; look?: Place; /** What it can be told to do later on: crowd.userData.tell('dance'), and 'stop' or 'go' again. On seats it can stand, cheer, clap and sit anyway. */ knows?: readonly ('stand' | 'cheer' | 'clap' | 'dance' | 'mosh')[] }): Object3D;
  /** The nearest living person, for example to `g.player.position`. */
  nearest(to: Vector3, o?: { within?: number; except?: readonly Person[] }): Person | null;
}

// ------------------------------------------------------------------------------------------------ vehicles
export interface Controls { steer: number; throttle: number; brake: number; handbrake?: boolean; gear?: number }
export interface Vehicle {
  readonly id: string;
  readonly object: Object3D;
  readonly position: Vector3;
  readonly velocity: Vector3;
  heading: number;
  /** m/s along its own nose; negative backwards. */
  readonly speed: number;
  readonly kmh: number;
  readonly rpm: number;
  readonly gear: number;
  readonly damage: number;
  readonly wrecked: boolean;
  controls: Controls;
  lights: 'off' | 'low' | 'high';
  indicator: 'off' | 'left' | 'right' | 'both';
  siren: boolean;
  horn(seconds?: number): void;
  /** Hands the wheel to a driver; null takes it back. One of our people sits down at the wheel and drives as `controls` say: `car.driver = joe; car.controls.throttle = 0.4`. */
  get driver(): Driver | null;
  set driver(d: Driver | Person | null);
  /** Named places on it: 'driver', 'dash', 'roof', 'bonnet', 'bumper', 'rear', 'wheel_fl', ... */
  mount(name: string): Object3D;
  place(at: Place, facing: Facing, speed?: number): void;
  remove(): void;
}
export interface Driver { step(car: Vehicle, dt: number): void }
export interface VehiclesPart extends System {
  readonly all: readonly Vehicle[];
}
/** The centre line of a road, race track or flight path, sampled by distance. */
export interface Route { readonly length: number; readonly closed: boolean; readonly lanes: number; readonly laneWidth: number; at(distance: number, side?: number): { point: Vector3; heading: number; bank: number; curve: number }; nearest(p: Vector3): { distance: number; side: number } }

// ------------------------------------------------------------------------------------------------ the camera
export interface CamPart extends System {
  /** Which machine records: 'vhs', 'hi8', 'betacam', 'dashcam', 'onboard', 'cctv', 'film16', 'film16color', or your own model. */
  use(model: CameraId | CameraModel): void;
  /** In the player's hand, on the shoulder, chest or head. */
  held(how: HoldId): void;
  /** Lets go of it: it falls, bounces, comes to rest on its side and goes on recording. `held` picks it up again. Happens by itself when a player dies who carries or wears it. */
  drop(o?: { push?: [number, number, number] }): void;
  readonly dropped: boolean;
  /** How the tape hides faces from now on, as `faces` in `game()`: 'blocks', 'soft', 'dot', 'bar' or 'shown'. */
  faces: 'blocks' | 'soft' | 'dot' | 'bar' | 'shown';
  /** Lens cap on: black and noise on the tape, the sound goes on. */
  capped: boolean;
  /** Bolted to something that moves. `at` is a mount name of a vehicle or a point in the object's own space. */
  mount(on: Vehicle | Object3D, at: string | [number, number, number], o?: { look?: [number, number]; fov?: number; stiff?: number }): void;
  /** The views of the camera button (controls 'drive' and 'fly'): mount names, points, or functions. Starts with the first, each press is a hard cut to the next. */
  views(on: Vehicle | Object3D, list: readonly (string | [number, number, number] | (() => void))[]): void;
  /**
   * Somebody nobody sees walks along these places with the camera and looks at something, or where he goes: another tape, an intruder's eyes, an opening shot. `height` of the lens in metres, `stress` 0..1. Wait for it with yield.
   * `hold: 'crane'`: it glides instead, as on a crane, a dolly or a cable: three numbers are where the lens is then, up in the air as well. A list of places for `look`: its view goes along those meanwhile.
   */
  along(way: readonly Place[], look?: Target | Place | readonly Place[] | null, o?: { seconds?: number; hold?: 'hand' | 'shoulder' | 'chest' | 'head' | 'crane'; height?: number; stress?: number }): Done;
  /**
   * Stands there and follows somebody or something, or looks at a place. `[x, z]` is 1.5 m over the ground there, or `height`; three numbers are a point of the world, whatever the ground does.
   * The zoom frames people as one expects: near on the face, then head and shoulders, wide on all of him.
   */
  tripod(at: Place, look: Target | Place, o?: { height?: number }): void;
  /**
   * Fixed high in a corner, `[x, z]` 2.8 m over the floor or at `height`; `pan` swings it slowly from side to side, in degrees. `steer: true`: the player turns it himself, as he looks elsewhere (action `look`), as far as `pan` (60) and `tilt` (20)
   * let him, and it stays where he leaves it, also when another camera is on in between. What comes back says how far it is turned away, in degrees, and may be set, without `steer` as well.
   */
  wall(at: Place, look: Place | Target, o?: { pan?: number; height?: number; steer?: boolean; tilt?: number }): { right: number; up: number };
  /** A person with a camera who follows somebody: runs after them, reframes, zooms, loses them and finds them again. Called again for the same person, he walks to where he can film it that way; inside `cut` he is there at once. Two in brackets, `film([dale, norm])`: both in one picture, from the side, for as long as they stand together. Farther apart he looks past the first at the other: somebody behind his back. */
  film(who: Target | readonly Target[] | null, o?: { style?: 'cops' | 'news' | 'home' | 'documentary' | 'sports' | 'sneak'; distance?: number; side?: 'behind' | 'front' | 'any'; /** false: no wireless microphone on whom a TV crew follows ('cops', 'news', 'documentary' on betacam and film16color). */ mic?: boolean }): void;
  /** "Look at that!": whoever films (a person or a tripod) turns to it, a moment late, stays for some seconds and comes back. He walks to where he sees it. A thing fills about half the picture's height in 'close', a third in 'medium'. */
  attend(what: Target | Place, o?: { seconds?: number; shot?: 'wide' | 'medium' | 'close'; delay?: number }): void;
  /** Cameras along a track that hand over to each other, as on television. */
  trackside(road: Route | { route: Route }, who: Target | readonly Target[] | (() => Target), o?: { every?: number }): void;
  helicopter(who: Target | readonly Target[], o?: { height?: number; distance?: number }): void;
  /** Whoever holds the camera. Put your own there: `{ step(dt, eye) { eye.position...; eye.quaternion... }, hit(strength) {}, shake: 1, handling: 0 }`. */
  holder: any;
  /** Hard cut: do anything to the camera inside, and no blur or old light leaks across. */
  cut(change: () => void): void;
  /** 1 = wide. The lens moves at its motor's speed unless `snap`. */
  zoom(times: number, o?: { snap?: boolean }): void;
  /** How near it is zoomed in now; 1: wide. */ readonly zoomed: number;
  /** Metres, a target, or null for the camera's own autofocus. */
  focus(on: number | Target | null): void;
  /** Stops by which the operator opens (+) or closes (-) the iris against the light meter: +0.8 burns out sky and sand, -1 keeps a night black. */
  exposure: number;
  /** White balance in kelvin, or null for the camera's own: left at 3200 (bulbs) daylight turns blue, at 5600 bulbs turn orange. */
  balance: number | null;
  /** The small lamp on top of the camera; `lampObject.level` dims it, `.flicker` lets it die. */
  lamp: boolean;
  readonly lampObject: Lamp;
  /** Infra-red mode of home camcorders: green, grainy, sees a few metres in total darkness. */
  nightShot: boolean;
  /** A knock: gunshot, landing, crash. 1 is a hard hit. */
  shake(strength: number): void;
  /** Tape trouble for a moment: 0..1. */
  glitch(strength: number, seconds?: number): void;
  /** Date and time burned into the picture, as the machine does it; null for none. */
  stamp(style: 'camcorder' | 'dashcam' | 'cctv' | 'bodycam' | null, o?: { corner?: 'tl' | 'tr' | 'bl' | 'br'; lines?: () => string[] }): void;
  /** Second picture in a corner (tape machines only), by itself where the date does not stand. Returns a handle with its own camera functions. */
  inset(o: { corner?: 'tl' | 'tr' | 'bl' | 'br'; size?: number; border?: boolean }): Inset;
  /** Where the lens is and what it sees. */
  readonly position: Vector3;
  readonly quaternion: Quaternion;
  /** Degrees the lens takes in across a 4:3 picture. A window of another shape shows more or less of it: `sees` is half of what is in the picture across and down, one metre away. */
  readonly fov: number;
  readonly sees: { readonly x: number; readonly y: number };
  /** `true`: every window shows all of the 4:3 picture, and the rest of the window what lies beside it. Left alone a window wider than 1.9 : 1 cuts some off above and below, and a phone held upright a quarter at the sides, so that people stay large. For what stands at the edges and has to be read: a board, a cockpit, a picture that is judged. */
  whole: boolean;
  /** How good the picture of somebody is right now, for games in which filming counts: `score` 0..1, made of `kind` ('close' 'medium' 'wide' 'far'), place, `face`, `steady` and `light`. Ask every step or a few times a second. */
  shot(who: Target): Shot;
  /** Position in the picture, 0..1 from the top left; null when out of frame, behind the lens or (unless `seen: false`) behind something solid. Of a person it is the head, of a thing the middle, `[x, z]` is the ground there. It is always a 4:3 picture that is asked, whatever the player's window is like: so a run is the same on every screen. `size` is the share of its height that one metre fills there. */
  inFrame(p: Place | Target, o?: { seen?: boolean }): { x: number; y: number; size: number } | null;
  /**
   * Could anybody see that place, or any of him, from head to hands and feet, whatever window he has? It asks the widest and the highest picture there is, and the second one of `inset`, with nothing solid in between (`seen: false`
   * leaves that out), and has the same answer in every window. Before somebody comes from nowhere, goes for good or stands somewhere else: `yield () => !g.cam.maySee(dale)`. Ask about the person and not about his `position`: those are his feet.
   */
  maySee(p: Place | Target, o?: { seen?: boolean }): boolean;
  /** The same as `inFrame` in the picture as this player's window shows it, bent by the lens and all: for what is only there for the eye, a mark over a head or a name beside it. No rule may depend on it. */
  onScreen(p: Place | Target, o?: { seen?: boolean }): { x: number; y: number; size: number } | null;
}
export type Inset = Pick<CamPart, 'mount' | 'tripod' | 'wall' | 'film' | 'attend' | 'trackside' | 'helicopter' | 'cut' | 'zoom'> & { on: boolean; /** Left is right, as in a mirror: for a camera that stands in for one. */ mirrored: boolean; readonly texture: GPUTexture };

// ------------------------------------------------------------------------------------------------ the player
export interface PlayerPart extends System {
  // ---- one of several (alone he is the first, called 'Player')
  /** 1 for the first. */
  readonly n: number;
  /** What captions and results call him: 'RED', 'BLUE' at one device, the name he has online; and his colour. */
  readonly name: string;
  readonly color: string;
  /** He sits at this device. False for somebody online, and for one whom the autopilot plays. */
  readonly here: boolean;
  /** `g.out(player)` has been called for him: he watches. */
  readonly out: boolean;
  /** Has left for good, online. */
  readonly gone: boolean;
  /** His buttons, camera, screen and hands: what `g.input`, `g.cam`, `g.ui` and `g.weapons` are in `each`, in `use` and in sequences begun there. On the same screen camera and screen are everybody's. */
  readonly input: Input<any> & InputPart;
  readonly cam: CamPart;
  readonly ui: UiPart;
  readonly weapons: WeaponsPart;
  /**
   * On foot. The body is a library person; the camera is held, worn, or in somebody else's hands. With several players the first one brings along whoever has not been put anywhere yet:
   * they stand beside him, the same in everything, and in the figures of the list if `as` is one: `as: ['police_patrol', 'police_vest']`.
   */
  walk(o?: {
    at?: Place; facing?: Facing; as?: string | readonly string[]; health?: number; speed?: number; run?: number; stamina?: number;
    /** Left out: keys and pads can jump, and a phone has no button for it. `true`: this game needs it, so a phone shows one as well. `false`: he cannot. */
    jump?: boolean;
    /** What captions call the body he is in ('you'), and the voice it speaks with (one that suits it): as in g.people.add. */
    name?: string; voice?: string;
    /** After a bullet has hit, further ones do a fifth of their harm for this many seconds. 0.8 with 'shooter' controls, otherwise 0. */
    mercy?: number;
    /** Seconds without a new wound until health comes back by itself. 6 with 'shooter' controls, otherwise 0: never. */
    heals?: number;
    /** So many bullets and he is down, whatever the gun and wherever they hit: 2 = the second is the last. Nothing heals then, unless `heals` is given too. */
    hits?: number;
    /** What the two forearms in the picture wear when there is no body: 'shirt' 'bare' 'jacket' 'desert' 'woodland' 'olive' 'black' 'denim' or a colour like '#6b5a44'. */
    sleeves?: string;
    gloves?: boolean;
  }): void;
  drive(car: Vehicle, o?: { gears?: 'automatic' | 'manual' }): void;
  /**
   * The player may take this vehicle: beside it he sees "Get in", in it, once it stands, "Get out", with the same button, and steps out beside the driver's door or wherever there is
   * room. Buttons, camera and a phone's controls change over by themselves; a cameraman, or the dashcam if he has a body (`as`), goes on filming. Needs two sets of controls:
   * ['walk', 'drive'] or ['walk', 'fly']. `in`, `out`: other words; `when`: he gets in only while this is true (a key found, for example); `views`: what the camera button steps through
   * inside, as in `g.cam.views`. Read where he is from `g.player.vehicle`. A vehicle with a driver, a wreck, and a car or aircraft that moves cannot be boarded; the wheel of a boat can be taken at any speed. Called again it changes the words.
   */
  boards(vehicle: Vehicle, o?: { in?: string; /** null: nothing offers him the way out; your code lets him out, with g.player.walk(). */ out?: string | null; when?: () => boolean; views?: readonly (string | [number, number, number] | (() => void))[]; gears?: 'automatic' | 'manual' }): { remove(): void };
  fly(plane: Vehicle): void;
  /** Hands off: scripted scenes. */
  frozen: boolean;
  /** How fast he is on foot, as a factor on what `walk` has said: 0.6 under a load, 0 not at all. At any time, also in every step. */
  pace: number;
  /**
   * Holds him in a place, on a line or to a view, for a desk, a window, a seat, a ledge, a cart: until the next `walk`, or `limits(null)`. Every call says all of it anew. Everything else goes on: he uses things,
   * crouches, zooms, shoots.
   */
  limits(o?: {
    /** He stays where he is, and neither stick nor floor nor wall moves him. His eyes are 1.6 m above him: `walk({ at: [2, -0.4, 3] })` before it is somebody who sits. */
    stay?: boolean;
    /** He goes along this line and no further, whatever is in the way: [x, z] lies on the ground there, [x, y, z] at that height. */
    along?: readonly Place[];
    /** Degrees he can turn to either side of `from`: 60, or [-90, 30]; 0 is not at all. */
    turn?: number | readonly [number, number];
    /** Degrees he can look up and down: 20, or [-30, 10]. */
    tilt?: number | readonly [number, number];
    /** The middle of `turn`, a heading or a place; left out, it is where he looks now. */
    from?: Facing;
  } | null): void;
  readonly position: Vector3;
  heading: number;
  /** Degrees he looks up, below 0 down. */
  pitch: number;
  health: number;
  readonly alive: boolean;
  readonly speed: number;
  readonly crouching: boolean;
  /** -1 leaning out to the left .. 1 to the right, as far as walls allow. The action `lean` does it; set it yourself in games without one: it stays until you set it to 0. */
  lean: number;
  /** Where head and chest are now, crouching and leaning included: for whoever looks or aims at the player. */
  readonly head: Vector3;
  readonly chest: Vector3;
  /** 0 calm .. 1 terrified: breathing, trembling, heartbeat. Falls by itself. */
  fear: number;
  readonly person: Person | null;
  readonly vehicle: Vehicle | null;
  /** 0 rested .. 1 out of breath: then running stops for a while. Both may be set. */
  tired: number;
  /** Seconds of running until then; 14 unless `walk` said otherwise. */
  stamina: number;
  /** The light the player has: a torch in the free hand, or, with `at: 'camera'`, the small lamp on the camcorder. `battery` 0..1, `drain` per second; the light button switches it. */
  torch: { on: boolean; battery: number; drain: number; at?: 'hand' | 'camera' };
  /** Something the player can use when near and looking at it; shows the prompt, calls `use`. Only what lies in the picture is offered, up to 35 degrees from its middle, and nothing behind a wall. Of several in reach, what he looks at comes first, people before things; `weak` ones (a house's doors and switches) give way to all others; with `gaze: 0.9` it is only offered to who looks straight at it (cosine; 0.9 = 25 degrees) and has no gun raised: for what one hardly ever wants. `hold`: seconds the button has to be held; the prompt then says "Hold" and fills up. With several players it is there for all of them: `use(who)` and `when(who)` are told whose hand it is, and `g.player` is his meanwhile; `for` keeps it for one. */
  usable(what: Object3D | Person | Place, o: { label: string; use: (who: PlayerPart) => void; reach?: number; hold?: number; when?: (who: PlayerPart) => boolean; weak?: boolean; gaze?: number; for?: PlayerPart }): { remove(): void };
  /** What the player is looking at, within reach. */
  looking(max?: number): Hit | null;
  carry: string[];
  hurt(damage: number, from?: Vector3): void;
  warp(at: Place, facing?: Facing): void;
  /** "Police! Hands up!": the same as g.people.order(words), called by the player. */
  order(words?: string): readonly Person[];
}
export interface WeaponsPart extends System {
  /** Puts it in the player's hands: 'pistol', 'revolver', 'rifle', 'shotgun', 'smg', ... or null. */
  give(id: string | null, o?: { rounds?: number; spare?: number }): void;
  readonly current: { id: string; rounds: number; spare: number } | null;
  /** A shot from anyone: sound, flash, recoil, tracer, impact, damage. */
  fire(id: string, from: Vector3, direction: Vector3, by?: unknown): Hit | null;
  /** An explosion with all it does to people, loose things and the player: 1 = hand grenade, 3 = a car. Vehicles get its marks, but neither blasts nor bullets take anything from `car.damage`. */
  blast(at: Vector3, size?: number, by?: unknown): void;
  /** Who would be hit if the player pulled the trigger now. For autopilots, and for people who notice a gun pointed at them. */
  readonly inSight: Person | null;
  /** Called for every shot that hits something. */
  onHit(fn: (hit: Hit, by: unknown) => void): void;
  /** Whom shots, blows and blasts of `by` go past as if they were not there: comrades, a hostage, the others who play. `g.weapons.spares = (who, by) => team.includes(who)`; null: everybody can be hit. Set it in `build`. */
  spares: ((who: Person | PlayerPart, by: unknown) => boolean) | null;
}
export type Effect = 'smoke' | 'steam' | 'dust' | 'fire' | 'embers' | 'sparks' | 'muzzle' | 'glass' | 'splinters' | 'blood' | 'splash' | 'exhaust' | 'breath' | 'leaves' | 'explosion' | 'tyre';
export interface FxPart extends System {
  /** Something at a place, once or for a while. */
  burst(kind: Effect, at: Place, o?: { size?: number; direction?: Vector3; count?: number; surface?: Surface; /** '#c8401e': smoke, steam, dust, exhaust, tyre and splash take one. */ color?: string }): void;
  /** Keeps going until stopped; follows the object. */
  stream(kind: Effect, on: Object3D | Place, o?: { size?: number; rate?: number; color?: string }): { rate: number; stop(): void };
  /** Marks left on a surface: bullet holes, skid marks, blood, footprints. */
  mark(kind: 'bullet' | 'crack' | 'scorch' | 'blood' | 'footprint' | 'skid' | 'oil', at: Place, normal: Vector3, o?: { size?: number; turn?: number }): void;
  /** Rain on the lens, 0..1: drops that sit, run and dry. 0 = off. */
  lens: number;
}

// ------------------------------------------------------------------------------------------------ sound
export interface Playing extends Done { gain: number; rate: number; stop(fade?: number): void }
/** Who says a line, how, and where it is heard. Without `at`: whoever holds the camera; narrator, announcer_tv and announcer_race are laid over the programme by themselves. */
export interface Speech {
  voice: string; mood?: Mood; loud?: boolean; gain?: number; at?: Target | Place;
  /** It begins so many seconds into the line: for whoever goes on in the middle of it. */ start?: number;
  radio?: boolean | 'police' | 'aircraft' | 'army' | 'phone' | 'megaphone' | 'intercom' | 'tv' | 'far';
  /** Talks over the others instead of waiting for a pause; must be heard, however long that takes; breaks into what the booth is saying. */
  over?: boolean; must?: boolean; interrupt?: boolean;
  /** Written before the line in the captions. */
  name?: string;
}
export interface SoundPart extends System {
  /** Who wears the sound man's wireless microphone now: `g.cam.film` sees to it; set it for somebody else, or null. */
  wears: Person | null;
  /**
   * A library sound in the world, heard by the camera's microphone. Without `at` it is at the camera; at a thing or a person it goes along, at a place it stays. What `./gecam find` says "loops" of goes round until you `stop()` it: `loop: false` plays that once.
   */
  play(id: string, o?: { at?: Place | Target; gain?: number; rate?: number; loop?: boolean; far?: number; /** Which of its takes, from 0. Left out: another one each time. */ take?: number; /** It begins so many seconds into the recording. */ start?: number }): Playing;
  /** Footstep, hit or scrape of one material on another. */
  contact(kind: 'step' | 'hit' | 'scrape' | 'drop', surface: Surface, at: Place | Target, strength?: number): void;
  /** An engine that follows rpm and load. */
  engine(kind: string, on: Target): { rpm: number; load: number; stop(): void };
  /** Background for a place, faded over: 'forest_night', 'city', 'highway', 'house', ... */
  ambience(id: string | null, o?: { gain?: number; seconds?: number }): void;
  /** Loudness at the microphone, 0..1: things that listen can use it. */
  readonly level: number;
  /**
   * One spoken line. Used by Person.say; call it for narrators, radio and commentators. `over`: spoken in a studio or commentary booth and laid over the finished
   * recording, which goes down 8 dB meanwhile. The booth speaks one line after the other; `interrupt` breaks in and drops what was waiting.
   */
  speak(text: string, o: Speech): Playing & { readonly level: number; readonly seconds: number };
  /** Names a line that may be spoken later, with the options of speak(), so that it gets a voice even if the autopilot never comes to it: for lines kept in tables. */
  prepare(text: string, o: Speech): void;
  /** Seconds until the commentary booth has nothing left to say; 0 = silence. */
  readonly booth: number;
  /** Music laid over the programme (titles, credits, scores, jingles), or with `from` out of a loudspeaker in the scene. null fades it out. */
  music(id: string | null, o?: { from?: Target; over?: boolean; gain?: number; start?: number }): Playing;
  /** Everything the player hears, after microphone, tape and volume: one node for the whole life of the page. Null without loudspeakers. */
  readonly output: AudioNode | null;
}

// ------------------------------------------------------------------------------------------------ on the screen
/** An empty text means nothing in all of these, the same as null. */
export interface UiPart extends System {
  /** What to do, in a few words, shown for a while when it changes. */
  goal(text: string | null): void;
  /** A short message that goes away by itself. {actions} become the player's buttons: 'Press {interact} to climb'. One end of an axis or one way of a stick only: 'Hold {throttle+}, then pull {stick.back}'. The same text again while it is up keeps it longer. */
  tell(text: string, o?: { seconds?: number; title?: string }): void;
  /** Name or place caption burned into the picture, in the style of the programme. In the network style '#43 Dale Rainey' puts the number in a box of its own. */
  caption(title: string, sub?: string, o?: { style?: 'news' | 'cops' | 'documentary' | 'race' | 'home' | 'network'; seconds?: number }): Done;
  /** A big short message for a few seconds, at the top of the picture or right below what stands there: 'WRECK AHEAD - GO LOW'. ' - ' starts a new row. A new one replaces the old; null takes it away. */
  banner(text: string | null, o?: { color?: 'red' | 'yellow' | 'green' | 'blue' | 'white'; seconds?: number }): Done;
  /** Closed captions. Person.say does this by itself. `noise: true`: what is heard is no speech, and `who` is where it comes from, 'Upstairs', 'Behind you': written before it every time. */
  subtitle(text: string, o?: { who?: string; seconds?: number; noise?: boolean }): void;
  /**
   * At most three small readings in the camera's own display, in race styles in the hand of the race graphics: battery, tape left, rounds. A function is asked every picture; while it
   * returns '' or null the gauge is gone, label and all. `bar: true` draws 0..1 as a bar. `range` says what its two ends stand for: [0, 200]. With 0 between them ([-180, 180], a gap
   * or a balance) the bar has two sides: 0 is marked, each half has its own shade, a pointer shows the value. A third number marks another middle: [60, 90, 120], a temperature.
   * `flash: 3`: when the value jumps by 3 or more, "+8" stands beside it for two seconds, with the unit of the text (`() => '47%'` gives "+8%"); -3 where less is better.
   */
  gauge(id: string, read: (() => string | number | null) | null, o?: { label?: string; bar?: boolean; range?: readonly [number, number] | readonly [number, number, number]; warn?: (v: number) => boolean; flash?: number; /** Where it stands if there is room: on the left as usual, or on the right, when a mirror or whatever counts is at the left. */ side?: 'left' | 'right' }): void;
  /** Choices in the world or on screen; every device can pick. Waits: `const pick = g.ui.ask(...); yield pick; pick.value`. */
  ask(question: string, options: Record<string, string>, o?: { seconds?: number }): Done & { readonly value: string | null };
  /**
   * A long list to choose from, on a page of its own: `const to = g.ui.list('Where to?', [{ id: 'bar', label: 'The bar', note: 'open', group: 'Indoors' }, ...]); yield to; to.value` (null: put away). `at`: the row it begins at. `hint` of a row stands below while it is in
   * focus. `search(words)` gives back the ids that fit what somebody types, best first: then there is a field to type in. `seconds`: so long he has, as with `ask`; then it is null.
   */
  list(title: string, rows: readonly { id: string; label: string; note?: string; hint?: string; group?: string }[], o?: { at?: string; search?: (words: string) => readonly string[]; hint?: string; seconds?: number }): Done & { readonly value: string | null };
  /**
   * Something found is read: a sheet of paper is held in front of the lens, in the light and noise of the picture. `kind`: a 'diary' page torn out (default), a 'letter', a 'form'
   * (typed; `title` is its heading), a 'postcard' (`title` is the address, ' - ' starts a new row), a 'label' as on a cassette. `by` signs it. `hand: false` types it, `hand: true` fills
   * in a form by hand. Line breaks stay; long texts take several sheets, about 270 letters each. `draw` sketches below the text with the same pen, a map for example: w x h is 366 x 330 on a sheet of its own, about 366 x 200 below 120 letters.
   * The world stands still meanwhile, unless `pause: false`, or in a round or a challenge of 52in1, whose clock waits for nobody; the player's controls rest in every case. Any device turns the sheets and puts the last one away, the autopilot after
   * reading time. Done when it is put away: `yield g.ui.note('It sees the lamp. Turn it off.', { title: 'Sam -', by: 'Nell' })`.
   */
  note(text: string, o?: { kind?: 'diary' | 'letter' | 'form' | 'postcard' | 'label'; title?: string; by?: string; hand?: boolean; pause?: boolean; draw?: (c: OffscreenCanvasRenderingContext2D, w: number, h: number) => void }): Done;
  /**
   * Draw into the picture yourself, before the tape: 720 x 480 narrow samples, so begin with `c.scale(1.125, 1)` and work in 640 x 480. In a wider window they are the middle of the
   * picture; in an upright one, which is narrower, your drawing is moved as one piece to the side it stands on. With `whole: true` you get all of the picture instead, in square units,
   * without that scale: it is `picture.width` x `picture.height` of them, 640 x 480 at 4:3, 853 x 480 at 16:9, 377 x 816 on a phone held upright, and `left`, `right`, `top`, `bottom`
   * are where the camera's own writing ends, clear of notch and thumbs: a clock in the corner is `write(c, '5:10', p.right, p.top + 30, { align: 'right' })`.
   * Called for every picture, which costs 1 to 2 ms each; `every: 0.1` (seconds) draws less often and keeps the last one meanwhile. Lettering: `write` from 'gecam', in which `{interact}` is the player's own button. Everything else
   * that is written goes round it, the camera's date as well, unless you gave that a `corner`. `sharp: true` lies before the picture instead of in it, for a map or an instrument with small letters: with every dot the screen has,
   * no tape in it and none of it on a saved clip; it always gets the whole picture.
   */
  draw(fn: ((c: OffscreenCanvasRenderingContext2D, time: number, picture: { readonly width: number; readonly height: number; readonly left: number; readonly right: number; readonly top: number; readonly bottom: number }) => void) | null, o?: { every?: number; whole?: boolean; sharp?: boolean }): void;
  /** Where in the picture there is room for something this wide and high, in 640 x 480: the upper left corner of the free place nearest to that corner, clear of date, REC, gauges, boards and a second picture; null if there is none. Ask while drawing, it stays the same as long as it is free: `const at = g.ui.room(280, 90, 'bl')`. */
  room(width: number, height: number, near?: 'tl' | 'tr' | 'bl' | 'br'): { x: number; y: number } | null;
  /** Say what a key would do right now ("Open the door"), for one step: call it every step while it is true. Give `held`, 0 to 1, only where a press is not enough: the prompt says "Hold" and fills up with it. */
  offer(action: string, label: string, held?: number): void;
  /** The race board of a television broadcast: laps, flag, place, time, speed, running order. The function is asked ten times a second. `look` follows the game's style: 'race' Japanese and international 1990s, 'network' American 1980s. */
  race(read: (() => Board | null) | null, o?: { look?: 'race' | 'network' }): void;
  /** Phones only: the enemies right now. Thumbs aim at them more easily, and the gun fires by itself while one is in the sights. Without it the trigger stays with the player. Never list bystanders. */
  targets(fn: (() => readonly Person[]) | null): void;
  /** Picks an option of the open question, as a player would. For autopilots. */
  answer(id: string): boolean;
  /**
   * For openings and talks in which the player can only listen: done when the line has been said, or when he has heard enough. Enter or Space, Cross, or a tap ends it, and he goes on with the next:
   * `yield g.ui.listen(dale.say('...'))`. In a round nobody ends a line for the others.
   */
  listen(line: Line): Done;
  /** Loudness of the player's voice, 0 to 1. Stays 0 unless he has allowed games the microphone in his 52in1 settings. */
  readonly voice: number;
}

// ------------------------------------------------------------------------------------------------ the game
export interface Results {
  won: boolean; title?: string; lines?: string[]; score?: number;
  /** As `g.end` was told it. */
  hold?: number;
  /** Of several players, best first: for the results screen. */
  readonly players?: readonly Placed[];
  /** The time of a challenge was up in which one gets as far as one can (`most`): short of its target nobody has lost anything. @internal */
  timed?: boolean;
}
/** How one of several has done. */
export interface Placed { readonly n: number; readonly name: string; readonly color: string; readonly won: boolean; readonly score: number | null; readonly out: boolean }
/** What `g.end` takes. */
export interface Ending {
  /** May be left out where `winner` or `scores` say it, and in a scene that is only watched. */
  won?: boolean;
  title?: string; lines?: string[]; score?: number;
  /** Who has won: one, several, or [] for nobody. Without a title it says "RED WINS". */
  winner?: PlayerPart | readonly PlayerPart[];
  /** What each has: a list in the order of `g.players`, or a Map. Against each other the highest wins, unless `winner` says otherwise. Whoever has left wins nothing. */
  scores?: readonly number[] | ReadonlyMap<PlayerPart, number>;
  /** Seconds until the results lie on the picture, 0 to 20; 2.2 by itself. The world and every `g.run` go on meanwhile, `update` and `each` do not. On 52in1.com its results wait as long, and the time that counts is that of the end. */
  hold?: number;
}
/** How the game is being played: alone, or in one of the ways `together` names. In a round of 52in1 that comes by itself `where` is 'parallel', 'ghost' or 'moments': there everybody plays alone, in a copy of his own. */
export interface Play {
  readonly where: 'alone' | 'same-screen' | 'split-screen' | 'shared-world' | 'parallel' | 'ghost' | 'moments';
  readonly how: 'co-op' | 'versus' | 'other' | null;
  readonly online: boolean;
}
/** `g.round`: a round of 52in1, in which up to four players each play this game, the same world for all from the same start. No titles, no pause, no second run: skip long openings. */
export interface RoundPart {
  readonly mode: 'parallel' | 'ghost' | 'moments' | 'shared-world';
  /** Everybody in it, the player too; `left`: why somebody has gone. Their names are 52in1's: draw them as text. */
  readonly players: readonly { readonly id: number; readonly name: string; readonly color: string; readonly left: string | null }[];
  readonly me: number;
  /** Seconds of play so far, below 0 while the round has not begun, and how many there are at most. */
  readonly seconds: number;
  readonly limit: number;
}
export interface Game {
  readonly engine: Engine;
  readonly time: number;
  /** How fast the world goes: 1 as always, 0.25 slow motion, for people, cars, falling things and `g.time`. The player walks, looks and films at his own speed meanwhile. Rounds with others stay at 1. */
  pace: number;
  readonly rng: Random;
  /** True while the autopilot plays on the title screen (not in `play` and `shot`; `shot --title` shows that run). For a shorter way to something worth seeing. */
  readonly demo: boolean;
  /**
   * `safe`: nothing the engine decides hurts the player. `endless`: ammunition, battery and breath never run out. Both in the scenes of the title, and either where whoever tries the game out has asked for it in
   * the dev mode. What your game itself decides may ask: `if (caught && !g.cheat.safe) g.end(...)`.
   */
  readonly cheat: { readonly safe: boolean; readonly endless: boolean };
  /** True whenever the autopilot plays: title screen, `play`, tests. */
  readonly auto: boolean;
  /** Number of this run's chance, and how many runs this player has played before it since the game was opened (0 in the first). */
  readonly seed: number;
  readonly tries: number;
  /** The numbers of `tune` in game({...}) as they are now, a tester may be moving them: read them where they are needed, do not copy them. */
  readonly tune: Readonly<Record<string, number>>;
  /** The switches of `dev: { toggles }` in game({...}): `if (g.dev.paths) ...`. True only where whoever tries the game out has them on; never in rounds, in challenges and on the title. */
  readonly dev: Readonly<Record<string, boolean>>;
  /** What the player has chosen of `choices` in game({...}): `if (g.choices.suspects === 'hard')`. From `build` on; the same for the whole run, unless the choice is `live`. In rounds of 52in1, challenges and scenes of the title always the usual; what is marked `always` only in the title. */
  readonly choices: Readonly<Record<string, string>>;
  /** Kept between visits: `g.saved.set('tapes', 3)`, `g.saved.get('tapes', 0)`. Plain values. Nothing is kept while the title screen plays; in the tools every run starts empty. The best `score` keeps itself. On 52in1.com it goes with the player to his other devices: ids and numbers, nothing of this screen. */
  readonly saved: { get<T>(name: string, otherwise: T): T; set(name: string, value: unknown): void; clear(): void };
  /** What the command line set: `./gecam shot games/x --at 3 --set scene=house` gives `g.args.scene === 'house'`. For starting in the middle while you build; empty in the finished game. */
  readonly args: Readonly<Record<string, string>>;
  /** From here the player may go on after a loss ("From Moose Bar" on the results screen), and from the title at his next visit, on 52in1.com also on another device. `data` is plain values; the next run finds it in `g.from`: `if (g.from) start at g.from.strip`. */
  checkpoint(name: string, data?: unknown): void;
  /** What the checkpoint kept, when this run starts from one; else null. */
  readonly from: any;
  /** The three.js scene. Add to it freely, or use g.world.add for solid things. */
  readonly scene: Engine['scene'];
  readonly world: WorldPart;
  readonly place: PlacePart;
  readonly props: PropsPart;
  readonly sky: SkyPart;
  readonly light: LightPart;
  readonly people: PeoplePart;
  readonly vehicles: VehiclesPart;
  readonly cam: CamPart;
  /** The player. Of several the first, but in `each`, `use` and in sequences begun there the one whose turn it is; the same for `input`, `cam`, `ui` and `weapons`. */
  readonly player: PlayerPart;
  /** Everybody who plays, here and elsewhere, by number. Alone it is a list of one, so rules written for all of them hold there as well. */
  readonly players: readonly PlayerPart[];
  /** Alone, or how together: `if (g.play.how === 'versus')`. */
  readonly play: Play;
  readonly weapons: WeaponsPart;
  readonly fx: FxPart;
  readonly sound: SoundPart;
  readonly ui: UiPart;
  readonly input: Input<any> & InputPart;
  /**
   * Something that takes long to make and is the same in every run, a painted texture, a shape, a table that is worked out: made once, and kept for as long as the page is open, on the graphics card as well.
   * `const ice = g.once('ice', () => paint(1024))`. What it depends on belongs into its name: `g.once(`sign ${n}`, ...)`. A mesh belongs to one world: keep its shape and its material.
   */
  once<T>(name: string, make: () => T): T;
  /** Runs a sequence: g.run(function* () { yield 2; yield ranger.say('...'); }). */
  run(sequence: Sequence | (() => Sequence)): Running;
  after(seconds: number, fn: () => void): Running;
  every(seconds: number, fn: () => void): Running;
  /** Runs `fn` for one player: `g.player`, `g.input`, `g.cam`, `g.ui` and `g.weapons` are his meanwhile, and so they are for every sequence begun there. `each`, `use` and `when` do it by themselves. */
  as<T>(who: PlayerPart, fn: () => T): T;
  /**
   * Do the rules run on this copy of the game? Always, but in one world for friends at their own devices, where one copy runs them and the others are told; there it is so from the first line of `build` on. The
   * first `update` runs on every copy: what must happen on one alone, such as writing down who has begun, asks this.
   */
  readonly decides: boolean;
  /**
   * What a player had before him when he pressed what `g.input` says now: the moment (compare it with a `g.time` you have kept), or where somebody or a vehicle was then. For whoever plays at this device that is
   * now; for a friend elsewhere it is a quarter of a second ago. For rules that judge by eye: was the light still on, was the man in the picture? Guns and blows do that by themselves.
   */
  saw(who: PlayerPart): number;
  saw(who: PlayerPart, what: Person | Vehicle | PlayerPart): Vector3;
  /** One of several is out and watches the others; `each` is not called for him any more. When nobody is left, `end` is still yours to call. */
  out(who: PlayerPart, why?: string): void;
  /** Ends the run for everybody and shows the results. In a round of 52in1 it reports them instead: with a `score` he ranks by it, a win without one ranks by its time, a loss without one by his `standing`. */
  end(r?: Ending): void;
  readonly over: Results | null;
  /** How the player stands right now, higher is better, and in a word or two what is counted: `g.standing(s.found * 100 + metres, 'points')`. Call it as often as you like, it shows nowhere by itself: 52in1's scoreboard has it in a round, and it counts when time is called. Without it metres from the start or seconds held out count. Of several players it counts for the one in whose name it is said (`each`, `g.as`), and in nobody's name, as in `update`, for all of them. */
  standing(score: number, label?: string): void;
  /** The round of 52in1 that is being played; null in every other run. */
  readonly round: RoundPart | null;
  /** The challenge that is on, by its name in game({ challenges }); else null. */
  readonly challenge: string | null;
  /** Anything worth a line in the test report: g.log('found tape', n). */
  log(...what: unknown[]): void;
  /**
   * A sentence with a number or a name in it, where a template is not enough: plural forms and a line for none. `g.ui.goal(g.line({ zero: 'No reels left', one: '{count} reel left',
   * other: '{count} reels left' }, { count: n }))`. It is plain English and goes wherever a text goes; whoever translates the game gets one line with its forms.
   */
  line(text: string | { zero?: string; one: string; other: string }, values?: Record<string, string | number>): string;
  /** A time of day as text, from minutes since midnight: `g.clock(995)` is '4:35 PM', and on the screen every language shows it its own way. */
  clock(minutes: number): string;
}
/** Generated places. Each part of the world adds its generators here; `gecam help place` lists them all. */
export interface PlacePart {}

/** Bot that plays: the title screen, the tests and `gecam play` all use it. */
/** `g.input`: what a game asks of the player's hands. Menus, rebinding, prompts and the device in use are the engine's business. Names are those of `actions`, ready-made or your own. */
export interface InputPart {
  /** What the player used last: prompts follow it. */
  readonly device: 'pad' | 'kbm' | 'touch';
  /** True once per press, and then nobody else gets it: what update() should use. `within` 0.15 also takes a press that came a little early. */
  consume(action: string, within?: number): boolean;
  /** In the step in which it went down, or up. */
  pressed(action: string): boolean;
  released(action: string): boolean;
  /** While it is down, and for how many seconds. */
  held(action: string): boolean;
  heldSeconds(action: string): number;
  /** An axis -1..1, or how far a trigger is pulled 0..1. */
  value(action: string): number;
  /** A stick: length 0..1, y forward. */
  vector(action: string): { x: number; y: number };
  /** Turning of the view in this step, radians. */
  look(action: string): { yaw: number; pitch: number };
  /** One bump of the motors: `strong` is the deep one. */
  rumble(p: { strong?: number; weak?: number; seconds?: number }): void;
  /** A steady vibration under a name until you change it; `hum('engine', 0, 0)` ends it. */
  hum(id: string, strong: number, weak: number): void;
  /** What a button does from now on: 'Launch', later 'Record'. Prompts, lists and the button on a phone say so until you say it anew; null, or the next run: as `actions` has it. */
  relabel(action: string, label: string | null): void;
  /** For games that change what the buttons do: actions with `mode: 'boat'` only live then. With two sets of controls ('foot', 'car', 'plane') `g.player.walk`, `drive` and `fly` do it by themselves. */
  setMode(mode: string): void;
}
/** What `actions` in game() takes. In a game with two sets of controls a name may have a definition for each `mode`, in a list. */
export type OwnActions = Record<string, ActionDefs>;

export interface Pad extends Pick<VirtualSource, 'set' | 'press' | 'vector' | 'clear'> {
  /** Turns the view like the right stick: -1..1 to the right and up, 1 is 120 degrees per second. Call it every step. (With an action's name first: radians, once.) */
  look(x: number, y: number): void;
  look(action: string, yaw: number, pitch: number): void;
  /** Walks and turns like a person towards a point or thing. True when there. */
  walkTo(to: Place | Target, o?: { run?: boolean; near?: number }): boolean;
  /** Turns the view towards it at a human pace. True when on it. */
  lookAt(what: Place | Target, o?: { speed?: number }): boolean;
  /** Stands, aims and fires at somebody when the sights are steady, steps aside for whoever is in front of or behind them, reloads. False while there is no free line: walk on then. */
  shoot(who: Person): boolean;
  /** Walks to a vehicle that was given to `g.player.boards` and gets in, on a boat over its rail and to the wheel, also out of the water; `null`: stops and gets out. True once it is done. */
  board(vehicle: Vehicle | null): boolean;
  /** Drives the player's car along a route. */
  drive(route: Route, o?: { kmh?: number; skill?: number }): void;
  /** At the wheel of a boat: sails to a place and brings it to a stand there. True once it lies there; `near`: how close, in metres (its own length). Casts off by itself. */
  sailTo(to: Place | Target, o?: { knots?: number; near?: number }): boolean;
  /** Takes off if need be, flies to a strip and lands there. True when it stands. `like: 'beginner'`: as somebody would who has never flown and goes by the needle; it shows whether a stranger can play. */
  land(strip: Route | { readonly route: Route }, o?: { like?: 'beginner' }): boolean;
  /** Flies the player's aircraft towards a point at a height. */
  flyTo(to: Place, o?: { height?: number; kmh?: number }): boolean;
}

/** What a translator who has never seen the game has to be told. Nobody translates it by itself: the game stays in English until its owner has it done. */
export interface Words {
  /** Some sentences: what the game is and its tone, who talks and how, whether the player is a man or a woman, and every joke with what is funny about it. */
  brief: string;
  /** Proper names of people, places and invented things, as they are written. Names made of ordinary words (The Dentist) are translated and stay off the list. */
  names?: string[];
  /** A word more about a text that says too little alone: { Strike: 'a button: he hits with the gun in his hand' }. A text the tools could not find gets into the list this way as well. */
  notes?: Record<string, string>;
  /** true where the play is the words themselves (a quiz, an anagram): such a game cannot be translated. */
  wordPlay?: boolean;
  /** 'stay': what a game paints on things of its world by hand (signs, papers, posters) stays as it is in every language, like letters on a real sign, and is not in the list of words. */
  signs?: 'stay';
}
// ------------------------------------------------------------------------------------------------ with others: 52in1.com
/** What a game says of itself on 52in1.com. Only `about` is asked for; the rest is worked out from the game. */
export interface HubSpec {
  /** One or two plain sentences: what it is and what one does in it. At most 200 letters. */
  about: string;
  /** 'Horror', 'Racing', 'Flight', 'Shooter', 'Adventure', ... By itself from the controls. */
  genre?: string;
  /** Besides those the engine knows by itself (3d, first-person or third-person, gamepad, touch, vehicles, race): 'story', 'exploration', 'stealth', ... */
  tags?: string[];
  /** The game's main colour, '#7a2f1a': its icon and the light round it. */
  color?: string;
  /** The work it is based on, as it was released in English, and the series that belongs to when it has another name. An original game has neither. */
  source?: string; series?: string;
  /** Name and line below it, where they should not be `title` and `subtitle`. */
  name?: string; tagline?: string;
  /** How to win, 60 letters, and the controls, 80: for the card before a round. By themselves the first line of `help` and the game's own buttons. */
  goal?: string; howto?: string;
  /** The controls for its page on the wall, 160 letters with what the engine adds about a second player, what matters most first: 'WASD or left stick to move; H or D-pad down to shout'. By itself the buttons every game of its kind has, then its own as far as they fit. */
  controls?: string;
  /** How long a round takes a good player. By itself from the test run. */
  minutes?: number;
  /** The same for one kind of round, where it is won in another way or takes longer: `cards: { versus: { goal: 'Win the most points in twelve passes', minutes: 2 } }`. What is left out is as above. */
  cards?: { readonly [kind in 'co-op' | 'versus' | 'other' | 'ghost' | 'parallel' | 'moments']?: { readonly goal?: string; readonly howto?: string; readonly minutes?: number } };
  /** 'name': the title of the page is the game's name alone, and its tagline stands beside it for 52in1. By itself the page is called NAME — TAGLINE. */
  page?: 'name';
  /** Library person the others see as this player's ghost. By itself the body he wears, or somebody who is packed anyway. */
  as?: string;
  /** false: nobody sees the others' ghosts in this game. */
  ghost?: boolean;
  /** Against each other online the last one who has not left wins a second later. false: he plays on, and the game ends by its own rules. */
  walkover?: boolean;
  /** What several play at one device (`together`) they also play online, in one world, each at his own. false: not this game; ['co-op']: only that. */
  online?: boolean | ('co-op' | 'versus' | 'other')[];
  /** Up to three pictures for the wall: seconds of the autopilot's run, or names of clips. By itself the title and the two best of many. */
  covers?: (number | string | readonly [clip: string, second: number])[];
  /** Who wrote this build: the model by its maker's name for it ('Claude Opus 5.6'), its effort, the agent tool it ran in. Also `./gecam package --model ... --effort ... --harness ...`. */
  model?: string; effort?: string; harness?: string;
}
/** The score so far, how far the player has got, from 0; with `lost` the challenge is over. */
export type Watched = number | { score: number; lost?: boolean };
/** A stretch of the game with a goal. The page opens in the middle of it: no title, no story, no way there. */
export interface Challenge<S> {
  /** 'moment': up to 15 s, to find out what to do and to do it; a game has five or none. 'short' up to 150 s, 'medium' 300, 'long' 600. */
  kind: 'moment' | 'short' | 'medium' | 'long';
  /** How long it lasts: a moment has to say it, 3 to 15. */
  seconds?: number;
  /** What the player does, one of 52in1's thirty words: 'find', 'escape', 'dodge', 'land', 'reach', ... */
  verb: string;
  /** What clears it, 60 letters at most: 'Find the car before the light dies'. */
  goal: string;
  /** What the score counts, in a word or two: 'metres', 'cars'. */
  label?: string;
  /** The score at which it is reached: what a good first try makes. */
  target?: number;
  /** As much as possible in the time; the target is a good first try, not an end. */
  most?: boolean;
  /** Hold out until the time is over. Seconds are counted. */
  lasts?: boolean;
  /** What `build` finds in `g.args` and `g.from`, to begin further in. */
  args?: Record<string, string>;
  from?: unknown;
  /** Always this world. Without it one of four, the same on every copy, and `./gecam test` tries them all. */
  seed?: number;
  /** Seconds, 2 at most, that go by unseen before it opens: where it begins with a cut or a move, people and cameras need half a one to stand still in the picture that friends see during the countdown. */
  skip?: number;
  /** After `build`: puts everything into the middle of it. */
  set?(g: Game, s: S): void;
  /** The score so far, asked after every `update`. Left out only where one just has to last. */
  watch?(g: Game, s: S): Watched;
  /** Plays it, where the game's own autopilot would not. */
  autopilot?(g: Game, s: S, pad: Pad): void;
}
/** One take for the title screen: the autopilot plays from there. */
export interface ClipSpec {
  /** 3 to 25; 10 to 20 is good. */
  seconds: number;
  /** What `build` finds in `g.from`, as from a checkpoint, and in `g.args`; and which world. */
  from?: unknown; args?: Record<string, string>; seed?: number;
  /** Seconds of the run that go by unseen first, 15 at most. */
  skip?: number;
  /** Shows this challenge being played. */
  challenge?: string;
}

/** What a page of your own is drawn on: the whole window, in the units of `g.ui.draw`, as sharp as the screen is. */
export interface PageView {
  readonly width: number; readonly height: number;
  /** Between these things are read well, clear of notch and edges. */
  readonly left: number; readonly right: number; readonly top: number; readonly bottom: number;
  /** Where the rows of the menu lie on it: at the lower left of a wide window (with style 'film' in the middle), at the foot of an upright phone, at the right of one held sideways. */
  readonly menu: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number };
  /** The largest part of what is read well that none of these rows cover: what stands in there is free in every shape of window. */
  readonly free: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number };
  /** Seconds since it came up. */
  readonly time: number;
  /** Only on the results. */
  readonly end?: PageEnd;
}
/** How the run went, for results of your own: `title` and `lines` as `g.end` was told them, the best score before this one, and whether that is beaten. */
export interface PageEnd { readonly won: boolean; readonly title: string; readonly lines: readonly string[]; readonly score: number | null; readonly best: number | null; readonly record: boolean; readonly players: readonly Placed[] }
/** Draws a page: `(c, p) => { write(c, 'DEAD LINE', p.left, p.top + 70, { size: 72, face: 'film' }); }`. It is asked again when the window or the player's hands are other ones, and for every picture as long as it returns true: then it moves by `p.time`. */
export type PagePainter<S> = (c: OffscreenCanvasRenderingContext2D, p: PageView, g: Game, s: S) => boolean | void;
/** A row of your own in one of the menus. It has one of `read`, `draw` and `go`. */
export interface MenuRow<S> {
  /** Its name, 26 letters at most. A function is asked each time the menu comes up; null: not there now. */
  readonly label: string | ((g: Game, s: S) => string | null);
  /** Opens a page with these lines to read; {actions} are the player's buttons. */
  readonly read?: readonly string[] | ((g: Game, s: S) => readonly string[]);
  /** Opens a page that you draw: a map, a notebook, what has been found. */
  readonly draw?: PagePainter<S>;
  /** Does something. In the pause the game goes on after it. What it returns begins a new run, in which `g.from` is `from`: `go: (g, s) => ({ from: { act: s.act } })`. */
  readonly go?: (g: Game, s: S) => { readonly from: unknown } | void;
  /** Asks once more, for what cannot be undone. */
  readonly sure?: boolean;
}

export type Afoot = 'walk' | 'shooter' | 'camera';
export type Seated = 'drive' | 'fly';
/** 'none': nobody plays. */
export type Genre = Afoot | Seated | 'none';
export interface GameSpec<S> {
  title: string;
  /** One line under the title. */
  subtitle?: string;
  /** The same number gives the same run; default 1. 'each run': every try of a player is a new one (the first always the same), read `g.seed`, `g.tries`. */
  seed?: number | 'each run';
  /** Which machine records it. Default 'vhs'. */
  camera?: CameraId | CameraModel;
  /**
   * How the tape hides the faces of people who have not `signed`, the way television did it: 'blocks' (the usual; home and local stations), 'soft' (the oval of the American networks and
   * police programmes), 'dot', 'bar' over the eyes, or 'shown'. It follows every head by itself, also in insets and saved clips. Change it later with `g.cam.faces`.
   */
  faces?: 'blocks' | 'soft' | 'dot' | 'bar' | 'shown';
  /**
   * What the people of the library wear. By itself anything those years had. 'notSkin': nobody in salmon, tan, wine red, beige, cream, white or grey, which a torch from close by turns into bare skin, whatever chance draws
   * and whatever somebody was photographed in; they wear dark greens and blues then, down to the blouse under the cardigan, and nobody the colour of somebody near him as long as there are others. For games in which one meets people by the light of a torch. Uniforms stay.
   */
  clothes?: 'any' | 'notSkin';
  /** Clock on the tape: '1994-10-21 23:48'. Also decides sun, moon and stars. */
  date?: string;
  /** Latitude and longitude, for the sun. Default Maryland. */
  where?: [number, number];
  weather?: Weather;
  /**
   * Ready-made controls for the genre. For a game in which the player also drives or flies, both, the first one first: ['walk', 'drive']. `g.player.walk()`, `drive()` and `fly()` change over by themselves.
   * 'none' for a scene that is only watched, an interview or a commercial: nobody stands in it whom one could run over, nothing lies on a phone's picture, and it needs no `autopilot`.
   */
  controls: Genre | readonly [Afoot, Seated] | readonly [Seated, Afoot];
  /** More actions, or changes to the ready-made ones. */
  actions?: OwnActions;
  /** Library ids that are not written as plain strings in the source. */
  assets?: string[];
  /**
   * How much of the people made of blobs the finished page carries, 0.5 to 1 (the usual). 0.7 takes 130 kB off the page for each of them: neighbours of one colour that face the same way become one, and in the
   * pictures of a tape camera nobody sees it, not at arm's length either. Compare it on the page itself: on the command line everybody stays as he is in the library.
   */
  peopleDetail?: number;
  /** Look of title, results and captions. By itself it follows the camera and the controls. */
  style?: 'tape' | 'evidence' | 'race' | 'film' | 'station' | 'network';
  /** Channel on a `station` sign ('6', 'KDRZ'), or the letters of the `network` ('CTN' becomes CTN SPORTS). A reporter's microphone wears it on its cube. */
  station?: string;
  /**
   * false: what people say is not written into the picture, for a scene they would lie on somebody's face in. The player still switches them on in Settings, and what he has chosen comes first.
   * Where a line says what to do, leave them on: not everybody hears it.
   */
  captions?: boolean;
  /** Two or three lines on the title screen's "how to play". Buttons in braces: '{interact} opens doors', 'Pull {stick.back} to climb'. */
  help?: string[];
  /** Who made what, besides the library (whose credits are added by themselves). */
  credits?: string[];
  /** Why its page may be larger than 60 MB. Without a reason `./gecam test` objects to that: somebody has to wait for it. */
  large?: string;
  /** For whoever translates the game one day: what the texts alone do not say. The texts themselves are found by the tools. */
  words?: Words;
  /**
   * The four to eight numbers that decide how the game feels, for whoever tries it out: sliders in the dev mode of the pause menu, `--tune patience=0.4` on the command line. Read them as
   * `g.tune.patience` where they are needed: value, least, most, what it is called (26 letters), and the step if it is not to be the usual one.
   */
  tune?: Readonly<Record<string, Tuned>>;
  /**
   * More for whoever tries the game out, in the same dev mode. `places`: where one can go before anybody has got that far, by name, with what `build` finds in `g.from` there. `toggles`: switches of your own, by the word you read
   * them with, `g.dev.paths`, and what they are called (26 letters): what only you want to see, or to have out of the way. `--tune paths=on` on the command line.
   */
  dev?: { readonly places?: Readonly<Record<string, unknown>>; readonly toggles?: Readonly<Record<string, string>> };
  /**
   * What players may choose about this game, for a page of its own in Settings, "This game": how hard it is, what helps them. Its name (26 letters), the answers with what they are called (20),
   * and the usual one; read it as `g.choices.suspects`. A run goes by what was chosen before it; a fourth entry `{ live: true }` lets a change count at once, `{ always: true }` counts in rounds and challenges too, where a round shows it on that page and takes a change at once (only for what gives nobody an edge), `{ hint: '...' }` explains the row.
   */
  choices?: Readonly<Record<string, Choice>>;
  /**
   * How it was made, for the credits: what it is based on, how it looks and sounds, who built it, and what he says about the engine and his task. What is left out is "unknown" there; day and
   * technique the tool knows by itself, and time and cost are written in by whoever publishes it. The builder's interview may stand here as it is: `import interview from './exit-interview.json'`.
   */
  about?: About | Interview;
  /** Only for a page of your own, never for 52in1: the page opens a DualSense itself, over WebHID, when the player switches its extras on and the browser asks him. */
  ownPad?: boolean;
  /**
   * How else it is played than alone, in the words of 52in1: where, how, how many. 'shared-world co-op 1-2, split-screen co-op 2, same-screen versus 2-4'. The title offers what goes on one
   * device, 52in1 what goes online; racing each other online (`parallel`, `ghost`) comes by itself.
   */
  together?: string;
  /** How the game stands on 52in1.com, where its friends play it together: `./gecam help hub`. */
  hub?: HubSpec;
  /** Stretches of the game with a goal of their own, by name; 52in1 opens straight into them. */
  challenges?: Record<string, Challenge<S>>;
  /** Scenes the title screen plays in turn, each one take; also what trailers are filmed from. Without them it plays the beginning and what comes after the first six checkpoints. */
  clips?: Record<string, ClipSpec>;
  /**
   * The rhythm of the title while nobody touches anything, in seconds. `idle`: so long its card stands before the first scene has the picture to itself, 10 by itself. `between`: so long it comes back between two scenes, 10; with 0 only while the next one is made.
   * `pages`: after so many an open page of its menu closes, 60; one that is still being read waits.
   */
  attract?: { readonly idle?: number; readonly between?: number; readonly pages?: number };
  /**
   * Pages of your own, where the ready-made ones will not do. The rows of the menus, the focus, every device and the way back stay the engine's. `title` and `results` draw the card, in place of the ready-made one, `pause` what lies round the rows of the pause, instead of the word and the goal; `behind` is what is seen behind
   * the title at first, a scene like those in `clips` that is none of them: a picture to look at. `rows`: more rows in the menus, two on the title and on the results, three in the pause, each with a page to read, one that you draw, or something that happens.
   */
  screens?: {
    readonly title?: PagePainter<S>; readonly pause?: PagePainter<S>; readonly results?: PagePainter<S>; readonly behind?: Omit<ClipSpec, 'seconds'>;
    readonly rows?: { readonly title?: Readonly<Record<string, MenuRow<S>>>; readonly pause?: Readonly<Record<string, MenuRow<S>>>; readonly results?: Readonly<Record<string, MenuRow<S>>> };
  };
  /** Makes the world; what it returns is your state. Written `*build(g)` it may say `yield` between big things: the page breathes there, and the loading screen of a slow machine goes on. */
  build(g: Game): S | Generator<unknown, S, unknown>;
  update?(g: Game, s: S, dt: number): void;
  /** Rules that hold for every player: called after `update`, once for each who is not out; `g.player`, `g.input`, `g.cam`, `g.ui` and `g.weapons` are his. Alone it is called once. */
  each?(g: Game, s: S, dt: number): void;
  /**
   * What only has to be seen, heard or felt, and follows from the state: a lamp that hangs at the player's camera, tape trouble when the creature is near. Called after `each`, for every player. Nothing in here
   * decides anything: online, where the rules run on one player's machine alone, this runs on everybody's own, and so it is there at once.
   */
  show?(g: Game, s: S, dt: number): void;
  /**
   * What it takes to go on from this very moment, in plain values: `resume: (g, s) => ({ at: s.stop, reels: s.found })`. Asked when the player pauses, puts the page away or closes it, and every twenty seconds. The title
   * goes on from there first, days later and on his other devices, and `build` finds it in `g.from`, like what a checkpoint keeps: one function can serve both. null: not at this moment, in a fall or a cut, and what was kept before stands. Once the run is
   * lost only its last checkpoint is still there. Those who play together at one device have a place of their own. Nothing is kept in rounds, in challenges, against each other and in dev mode.
   */
  resume?(g: Game, s: S): unknown;
  /** Plays the game with the player's own buttons, on the title screen and in every test. Only a scene that is watched (`controls: 'none'`) has none. */
  autopilot?(g: Game, s: S, pad: Pad): void;
}
export type { Running, Sequence };

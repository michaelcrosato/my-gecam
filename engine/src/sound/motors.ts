import { type Object3D, Vector3 } from 'three/webgpu';
import type { Target, Vehicle } from '../contract.ts';
import { ENGINES, type EngineName } from './engines.ts';
import type { EngineSpec } from './engine-core.ts';

/** Plain words for the engines, besides their own names. */
const WORDS: Record<string, EngineName> = {
  car: 'family4', sports_car: 'sport4', race_car: 'race10', truck: 'diesel6', bus: 'diesel6', tank: 'diesel6', motorcycle: 'bike4', golf_cart: 'electric', chopper_bike: 'vtwin', dirt_bike: 'single', moped: 'twostroke', chainsaw: 'twostroke', boat: 'marine6',
  propeller: 'cessna', bush_plane: 'cessna', transport_plane: 'radial9', warbird: 'fighter12', jet: 'airliner', jet_fighter: 'fighterJet', helicopter: 'newsHeli', helicopter_army: 'huey',
};
export const ENGINE_NAMES: Record<string, EngineName> = { ...Object.fromEntries((Object.keys(ENGINES) as EngineName[]).filter((k) => ENGINES[k].kind !== 'road').map((k) => [k, k])), ...WORDS };

/** Where the noise comes out: metres behind the middle and above the ground for the exhaust and for the engine itself. */
const SEATS: Record<string, [exhaust: [number, number], bay: [number, number]]> = { car: [[0.95, 0.3], [-0.62, 0.7]], boat: [[0.95, 0.3], [0.5, 0.7]], prop: [[-0.9, 0.9], [-0.75, 1.1]], electric: [[0.62, 0.25], [0.3, 0.45]], jet: [[0.9, 1.2], [0.2, 1.3]], heli: [[0, 3], [0.1, 2.2]] };
/** What the cabin lets through, 0 open .. 1 shut, for exhaust and engine. */
const SHUT: Record<string, [number, number]> = { car: [0.72, 0.62], boat: [0.72, 0.62], prop: [0.62, 0.6], electric: [0.1, 0.1], jet: [0.85, 0.85], heli: [0.6, 0.55] };

/** One engine in the world. Whoever drives sets `rpm` and `load` whenever they like. */
export class Motor {
  /** Which of several microphones hears it (index.ts). */
  by = 0;
  /** Crank turns per minute; for jets per cent of full speed; for helicopters turns of the rotor. */
  rpm = 0;
  /** Foot on the throttle, 0..1; a jet's afterburner goes up to 2. */
  load = 0;
  readonly kind: EngineName;
  readonly spec: EngineSpec;
  readonly on: Target;
  readonly seats: [[number, number], [number, number]];
  readonly shut: [number, number];
  readonly wheels: boolean;
  /** Its screw turns in the water. */
  readonly afloat: boolean;
  readonly nth: number;
  /** Number in the studio, 0 while it is not heard; computed in full or from loops. */
  id = 0;
  full = false;
  gone = false;
  /** Loudness at the microphone, dB SPL, for choosing which ones are worth computing. */
  near = -99;
  readonly at = new Vector3();
  readonly was = new Vector3();
  started = false;
  away = 0;
  pace = 0;
  speed = 0;
  /** What stands in between: loss, treble, and when to look again. */
  shade = 0;
  hz = 20000;
  look = 0;
  private halfLength: number;
  constructor(kind: EngineName, on: Target, nth: number) {
    this.kind = kind; this.spec = ENGINES[kind]; this.on = on; this.nth = nth;
    const s = this.spec, type = s.kind === 'piston' ? (s.prop ? 'prop' : /^(?:marine6|outboard)$/.test(kind) ? 'boat' : 'car') : s.kind === 'jet' || s.kind === 'electric' ? s.kind : 'heli'; this.seats = SEATS[type] as any; this.shut = SHUT[type]; this.wheels = type === 'car' || type === 'electric'; this.afloat = type === 'boat';
    const h = (on as any).half as number[] | undefined; this.halfLength = h?.[2] ?? (type === 'car' ? 2.2 : type === 'electric' ? 1.2 : 4);
  }
  stop(): void { this.gone = true; }
  /** The synthesiser's own idea of speed. */
  get turns(): number { const s = this.spec; if (!Number.isFinite(this.rpm)) return 0; return s.kind === 'piston' || s.kind === 'electric' ? Math.max(this.rpm, 0) : s.kind === 'heli' ? this.rpm / s.rpm : this.rpm > 3 ? this.rpm / 100 : this.rpm; }
  /** As much of `load` as there can be: many a game writes `throttle - brake`, and with less than nothing an engine just idles. */
  get push(): number { return this.load > 0 ? Math.min(2, this.load) : 0; }
  /** Loudness of the whole engine right now at 1 m. */
  get spl(): number { const s = this.spec; if (s.kind === 'road') return 70; if (this.turns <= 0) return -99; const x = s.kind === 'piston' || s.kind === 'electric' ? this.rpm / s.redline : this.turns; if (s.kind === 'electric') return s.spl + 20 * Math.log10(Math.max(0.01, (0.3 + 0.7 * Math.min(1, this.push) ** 0.7) * x * Math.sqrt(x))); return s.spl + 20 * Math.log10(Math.max(0.05, (0.11 + 0.89 * Math.min(1, this.push) ** 0.8) * (0.3 + 0.7 * x))) + (s.kind === 'piston' && s.prop ? 3 : 0); }
  /** Point of the exhaust (0) or of the engine (1). */
  seat(k: 0 | 1, out: Vector3): Vector3 {
    const [back, up] = this.seats[k], o = (this.on as Vehicle).object ?? (this.on as Object3D);
    if (o?.isObject3D) return out.set(0, up, back * this.halfLength).applyQuaternion(o.quaternion).add(this.at);
    return out.copy(this.at).setY(this.at.y + up);
  }
}

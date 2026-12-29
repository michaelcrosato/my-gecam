import { BufferGeometry, CanvasTexture, Color, CylinderGeometry, Float32BufferAttribute, Group, LinearMipmapLinearFilter, type Material, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, SphereGeometry, SRGBColorSpace } from 'three/webgpu';
import { Kit } from './flight-kit.ts';

type C2 = OffscreenCanvasRenderingContext2D;
const RAD = Math.PI / 180, INK = '#efe9d8', FACE = '#0d0e10', clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

const BY_DAY = new Color('#f4ecd8');
/** Everything the instruments read, once per picture. Speeds in m/s, heights in metres, angles in degrees. */
export interface Readings {
  cas: number; altitude: number; climb: number; pitch: number; bank: number; heading: number; turn: number; ball: number; gee: number; alpha: number; mach: number;
  rpm: number[]; load: number[]; fuel: [number, number]; oilTemp: number; oilPressure: number; carbTemp: number; suction: number; volts: number; outside: number; flaps: number; wheels: number;
  /** Seconds since midnight. */
  clock: number;
  /** Bearing to the radio beacon, degrees from north, or null when none is tuned. */
  beacon: number | null; radar: number;
  stall: boolean; lowFuel: boolean; fire: boolean;
  /** Shaking of the panel by engine and air, 0..1. */
  shake: number;
}
export type Units = 'mph' | 'knots' | 'kmh';
const SPEED: Record<Units, [factor: number, word: string]> = { mph: [2.23694, 'M.P.H.'], knots: [1.94384, 'KNOTS'], kmh: [3.6, 'KM/H'] };

/** Prints dials next to each other on one sheet. */
class Sheet {
  readonly canvas: OffscreenCanvas;
  readonly c: C2;
  readonly cell: number;
  private n = 0;
  private cols: number;
  private rows: number;
  constructor(cols: number, rows: number, cell: number) { this.cols = cols; this.rows = rows; this.cell = cell; this.canvas = new OffscreenCanvas(cols * cell, rows * cell); this.c = this.canvas.getContext('2d')!; this.c.fillStyle = FACE; this.c.fillRect(0, 0, cols * cell, rows * cell); }
  /** Draws in a space of -100..100 with y down; returns the place on the sheet. */
  add(draw: (c: C2) => void): [number, number, number, number] {
    const i = this.n++, x = i % this.cols, y = (i / this.cols) | 0, s = this.cell, c = this.c;
    if (y >= this.rows) throw new Error('panel: the sheet of dials is full');
    c.save(); c.beginPath(); c.rect(x * s, y * s, s, s); c.clip(); c.translate((x + 0.5) * s, (y + 0.5) * s); c.scale(s / 204, s / 204); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineCap = 'butt'; draw(c); c.restore();
    return [x / this.cols, y / this.rows, (x + 1) / this.cols, (y + 1) / this.rows];
  }
  texture(): CanvasTexture { const t = new CanvasTexture(this.canvas as any); t.colorSpace = SRGBColorSpace; t.flipY = false; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; return t; }
}
/** Angles run clockwise from the top. */
const spot = (a: number, r: number): [number, number] => [Math.sin(a * RAD) * r, -Math.cos(a * RAD) * r];
/** One mark on the scale, from radius to radius. */
function bar(c: C2, a: number, from: number, to: number, color: string, wide: number): void { const [x, y] = spot(a, from), [u, v] = spot(a, to); c.strokeStyle = color; c.lineWidth = wide; c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.stroke(); }
function word(c: C2, t: string, x: number, y: number, size: number, o: { color?: string; weight?: number; turn?: number } = {}): void { c.save(); c.translate(x, y); if (o.turn) c.rotate(o.turn * RAD); c.fillStyle = o.color ?? INK; c.font = `${o.weight ?? 700} ${size}px "Helvetica Neue", Arial, "Liberation Sans", sans-serif`; c.fillText(t, 0, 0); c.restore(); }
function band(c: C2, from: number, to: number, color: string, r = 95, w = 7): void { c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.arc(0, 0, r, (from - 90) * RAD, (to - 90) * RAD); c.stroke(); }
const at = (c: C2, t: string, a: number, r: number, size: number, turn = 0) => { const [x, y] = spot(a, r); word(c, t, x, y, size, { turn }); };
/** Decades of sun and fingerprints: never quite black, never evenly so. */
function age(c: C2): void { const g = c.createRadialGradient(-20, -30, 10, 0, 0, 110); g.addColorStop(0, 'rgba(150,140,110,0.07)'); g.addColorStop(1, 'rgba(0,0,0,0.25)'); c.fillStyle = g; c.fillRect(-102, -102, 204, 204); }

/** A pointer that hangs on a spring, as real ones do: it lags, overshoots a little and trembles. */
class Hand {
  readonly node: Object3D;
  private x = NaN;
  private v = 0;
  private map: (v: number) => number;
  private speed: number;
  private damp: number;
  private tremble: number;
  private phase: number;
  constructor(node: Object3D, map: (v: number) => number, speed: number, damp = 0.75, tremble = 0.4) { this.node = node; this.map = map; this.speed = speed; this.damp = damp; this.tremble = tremble; this.phase = (node.id * 1.7) % 6.28; }
  show(value: number, dt: number, shake: number, t: number, round = false): void {
    let to = this.map(value); if (Number.isNaN(this.x)) this.x = to;
    if (round) to += Math.round((this.x - to) / 360) * 360;
    const n = Math.max(1, Math.ceil(this.speed * dt * 2)), h = dt / n; for (let i = 0; i < n; i++) { this.v += (this.speed * this.speed * (to - this.x) - 2 * this.damp * this.speed * this.v) * h; this.x += this.v * h; }
    const w = this.tremble * shake * (Math.sin(t * 83 + this.phase) + 0.6 * Math.sin(t * 131 + this.phase * 3)); this.node.rotation.z = -(this.x + w) * RAD;
  }
}

/** Pointer lying in its dial, pointing up: length, width at the hub, tail. */
function pointer(length: number, wide: number, tail: number, tip = 0.35): BufferGeometry {
  const p = [[-wide / 2, 0], [-wide * 0.5, length * 0.72], [-wide * tip * 0.3, length], [wide * tip * 0.3, length], [wide * 0.5, length * 0.72], [wide / 2, 0], [wide * 0.62, -tail], [-wide * 0.62, -tail]], v: number[] = [], h = 0.0007;
  const tri = (a: number[], b: number[], c: number[]) => v.push(a[0], a[1], h, b[0], b[1], h, c[0], c[1], h);
  tri(p[0], p[5], p[4]); tri(p[0], p[4], p[1]); tri(p[1], p[4], p[3]); tri(p[1], p[3], p[2]); tri(p[7], p[6], p[5]); tri(p[7], p[5], p[0]);
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(v, 3)); g.setAttribute('normal', new Float32BufferAttribute(v.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3)); g.setAttribute('uv', new Float32BufferAttribute(new Array((v.length / 3) * 2).fill(0.5), 2)); return g;
}

/** Needle of the radio compass: a broad head on a short thin tail, for on a phone the whole dial is a fingernail wide and one still has to see which end points. */
export function arrow(r: number): BufferGeometry {
  const h = 0.0007, w = r * 0.05, v = [[-w, -r * 0.56], [w, -r * 0.56], [w, r * 0.3], [-w, -r * 0.56], [w, r * 0.3], [-w, r * 0.3], [-r * 0.3, r * 0.24], [r * 0.3, r * 0.24], [0, r * 0.9]].flatMap(([x, y]) => [x, y, h]);
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(v, 3)); g.setAttribute('normal', new Float32BufferAttribute(v.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3)); g.setAttribute('uv', new Float32BufferAttribute(new Array((v.length / 3) * 2).fill(0.5), 2)); return g;
}
/** Figures on small drums behind a window, for those who do not read hands. */
class Counter {
  readonly mesh: Mesh;
  readonly material: MeshStandardMaterial;
  private c: C2;
  private t: CanvasTexture;
  private shown = NaN;
  constructor(width: number, height: number) {
    const k = new OffscreenCanvas(192, 66); this.c = k.getContext('2d')!; this.t = new CanvasTexture(k as any); this.t.colorSpace = SRGBColorSpace; this.t.anisotropy = 4;
    this.material = new MeshStandardMaterial({ map: this.t, emissiveMap: this.t, roughness: 0.6 }); this.mesh = new Mesh(new PlaneGeometry(width, height), this.material); this.mesh.userData.solid = false;
  }
  show(v: number): void {
    const n = Math.max(0, Math.round(v / 10) * 10); if (n === this.shown) return; this.shown = n; const c = this.c, t = String(n).padStart(4, '0'), w = 192 / t.length;
    c.fillStyle = '#060607'; c.fillRect(0, 0, 192, 66); c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 ${t.length > 4 ? 60 : 70}px "Helvetica Neue", Arial, "Liberation Sans", sans-serif`; [...t].forEach((d, i) => { c.fillText(d, w * (i + 0.5), 36); if (i) { c.fillStyle = '#2a2a2c'; c.fillRect(w * i - 1, 0, 2, 66); c.fillStyle = INK; } }); this.t.needsUpdate = true;
  }
}

export type DialId = 'speed' | 'horizon' | 'altitude' | 'turn' | 'heading' | 'climb' | 'rpm' | 'rpm2' | 'manifold' | 'torque2' | 'oilPressure' | 'oilTemp' | 'fuelLeft' | 'fuelRight' | 'amps' | 'carbTemp' | 'suction' | 'clock' | 'outside' | 'beacon' | 'fuel' | 'flaps' | 'accel' | 'alpha' | 'exhaust' | 'exhaust2' | 'mach';
/** A dial on the panel: which, where its middle is (metres on the panel, right and up), and its diameter. */
export type Slot = [id: DialId, x: number, y: number, size: number];
export interface PanelSpec {
  slots: readonly Slot[];
  units: Units;
  /** Marks on the speed dial, m/s: flap range, stall, cruise limit, never exceed, and a strip of white tape at the approach. */
  marks: { flapsLow: number; flapsHigh: number; stall: number; caution: number; never: number; approach: number };
  /** rpm: red line, green from; and what `load` 0..1 reads on the second dial. */
  redline: number;
  turbine?: boolean;
}

/**
 * A panel full of working instruments. Faces are printed when the game starts, pointers are thin pieces of metal in front of
 * them, everything under its own pane of glass. `update` moves them the way springs, capsules and gyros do.
 */
export class Panel {
  readonly object = new Group();
  private hands = new Map<string, Hand>();
  private face: MeshStandardMaterial;
  private white: MeshStandardMaterial;
  private discs: { ball?: Object3D; horizon?: Object3D } = {};
  /** Compass cards, which turn with the aircraft. */
  private cards: Object3D[] = [];
  private counter: Counter | null = null;
  private flag: Mesh | null = null;
  private low: MeshStandardMaterial | null = null;
  private slow = { alt: NaN, climb: 0, cas: 0, heading: NaN, pitch: 0, bank: 0, ball: 0, wasAlt: NaN };
  private spec: PanelSpec;
  private t = 0;
  /** Round openings behind which the dials sit; the panel plate leaves them free: middle and radius. */
  readonly hollow: [number, number, number][] = [];
  private drift = { p: 0, b: 0 };
  /** How brightly the dials are lit, 0..1. */
  light = 0;
  /** Glow of the markings by day, cd/m2: fresh luminous paint, for cameras that are set for the view outside. */
  lift = 0;
  private lamps: Color;

  constructor(spec: PanelSpec, mats: { metal: Material; dark: Material; glass: Material }, glow = '#ffb070') {
    const bezel = new MeshStandardMaterial({ color: '#2b2c2f', roughness: 0.34 }); this.spec = spec; this.lamps = new Color(glow);
    const kit = new Kit(), sheet = new Sheet(6, 4, 320), f = SPEED[spec.units][0], fast = speeds(spec);
    this.face = new MeshStandardMaterial({ roughness: 0.62 }); this.white = new MeshStandardMaterial({ color: '#efe8d6', roughness: 0.6 });
    const orange = new MeshStandardMaterial({ color: '#e8762a', roughness: 0.55 }), black = new MeshStandardMaterial({ color: '#0b0b0c', roughness: 0.5 });
    for (const m of [this.white, orange]) m.userData.surface = { noShadow: false };
    const discMat = this.face;
    for (const [id, x, y, size] of spec.slots) {
      const r = size / 2, deep = -0.007, small = size < 0.07, uv = sheet.add(FACES[id](spec)), rim = Math.min(r * 0.125, 0.0058);
      // What moves is a thing of its own, and far from the middle of a large country the card rounds the places of two things a millimetre apart: under a compass card there is no face it could sink into, only a rim, and nothing that moves has anything else closer than 1.5 mm.
      const turns = id === 'heading' || id === 'beacon'; if (turns) kit.ring('face', [x, y, deep], [[r * 0.9, 0], [r * 0.97, 0]], 48, uv); else if (id !== 'horizon') kit.disc('face', [x, y, deep], r * 0.97, 40, uv); this.hollow.push([x, y, r]);
      // Case, bezel with its bright worn edge, four screws, pane.
      kit.ring('bezel', [x, y, 0], [[r * 0.965, deep], [r * 0.965, 0.0035], [r, 0.0062], [r + rim * 0.56, 0.0055], [r + rim * 0.96, 0.002], [r + rim, -0.001]], 40, undefined, true);
      kit.ring('metal', [x, y, 0], [[r * 0.985, 0.0052], [r * 1.0, 0.0068], [r * 1.02, 0.0062]], 40, undefined, true);
      if (!small) for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) kit.disc('dark', [x + a * r * 0.93, y + b * r * 0.93, 0.0015], 0.0034, 10);
      kit.disc('glass', [x, y, 0.0045], r * 0.98, 28, undefined, 0.0016);
      const pin = (key: string, geo: BufferGeometry, map: (v: number) => number, speed: number, damp = 0.75, tremble = 0.4, z = 0.0016, mat: Material = this.white, dx = 0, dy = 0) => { const m = new Mesh(geo, mat); m.position.set(x + dx, y + dy, deep + z); m.userData.solid = false; this.object.add(m); this.hands.set(key, new Hand(m, map, speed, damp, tremble)); return m; };
      const hub = (dx = 0, dy = 0, h = 0.0042, rr = 0.052) => kit.disc('dark', [x + dx, y + dy, deep + h], Math.max(0.0028, size * rr), 14);
      const long = r * 0.84, wide = size * 0.07, unit = (r * 0.97) / 102; // one unit of the drawn face
      if (id === 'speed') { pin(id, pointer(long, wide, r * 0.22), (v) => fast.at(v * f), 9, 0.7, 0.5); hub(); const a = fast.at(spec.marks.approach * f) * RAD, w = size * 0.026, p = (q: number, s: number): [number, number, number] => [x + Math.sin(a) * q + Math.cos(a) * s, y + Math.cos(a) * q - Math.sin(a) * s, 0.0078]; if (spec.marks.approach > 0) kit.poly('white', [p(r * 0.86, -w), p(r * 0.86, w), p(r + rim, w), p(r + rim, -w)]); }
      else if (id === 'altitude') { pin(id, pointer(r * 0.86, wide * 0.85, r * 0.2), (v) => (v / 1000) * 360, 9, 0.75, 0.35, 0.0044); hub(0, 0, 0.007); this.counter = new Counter(unit * 89, unit * 31); this.counter.mesh.position.set(x, y + unit * 28, deep + 0.0024); this.object.add(this.counter.mesh); }
      else if (id === 'fuel') { pin(id, pointer(long, wide, r * 0.2), (v) => -118 + 236 * clamp(v, -0.03, 1.03), 2.2, 0.35, 0.6); hub(); this.low = new MeshStandardMaterial({ color: '#3a0a06', roughness: 0.3, emissive: '#ff2010', emissiveIntensity: 0 }); kit.disc('low', [x, y - unit * 36, deep + 0.0014], unit * 9, 14); }
      else if (id === 'climb') { pin(id, pointer(long, wide, r * 0.2), (v) => -90 + 172 * clamp((v * 196.85) / (spec.turbine ? 6000 : 2000), -1, 1) , 5, 0.9, 0.35); hub(); }
      else if (id === 'rpm' || id === 'rpm2') { pin(id, pointer(long, wide, r * 0.2), (v) => (spec.turbine ? -140 + 280 * clamp(v / 110, 0, 1) : -135 + 270 * clamp(v / 3500, 0, 1)), 14, 0.6, 0.8); hub(); }
      else if (id === 'manifold' || id === 'torque2') { pin(id, pointer(long, wide, r * 0.2), (v) => -140 + 280 * clamp(v, 0, 1), 11, 0.7, 0.8); hub(); }
      else if (id === 'turn') {
        pin(id, pointer(r * 0.72, wide * 1.15, r * 0.02), (v) => clamp(v * 7.3, -42, 42), 11, 0.55, 0.5, 0.0016, this.white, 0, -r * 0.08); hub(0, -r * 0.08);
        const b = new Mesh(new SphereGeometry(r * 0.105, 14, 10), black); b.position.set(x, y - r * 0.52, deep + r * 0.03); b.userData.solid = false; b.scale.z = 0.5; this.object.add(b); this.discs.ball = b; b.userData.home = [x, y - r * 0.52, r];
      } else if (id === 'heading' || id === 'beacon') {
        const card = new Object3D(), k2 = new Kit(); k2.disc('face', [0, 0, 0], r * 0.9, 48, sheet.add(rose));
        const m = k2.build({ face: discMat }).children[0]; card.add(m); card.position.set(x, y, deep + 0.0012); this.object.add(card);
        this.cards.push(card); kit.poly('white', [[x, y + r * 0.72, deep + 0.0056], [x + r * 0.11, y + r * 0.97, deep + 0.0056], [x - r * 0.11, y + r * 0.97, deep + 0.0056]]); // the card is read under this mark
        if (id === 'heading') kit.plane('orange', x, y, deep + 0.0036, r, PLANE_FROM_ABOVE);
        else { pin(id, arrow(r), (v) => v, 3, 0.8, 0.3, 0.003, orange); hub(0, 0, 0.006); const k3 = new Kit(); k3.poly('face', [[-r * 0.3, -r * 0.15, 0], [r * 0.3, -r * 0.15, 0], [r * 0.3, r * 0.15, 0], [-r * 0.3, r * 0.15, 0]], ((u) => [[u[0], u[3]], [u[2], u[3]], [u[2], u[1]], [u[0], u[1]]] as [number, number][])(sheet.add((c) => { c.fillStyle = '#c81e14'; c.fillRect(-102, -102, 204, 204); c.scale(1, 2); word(c, 'OFF', 0, 3, 88); }))); this.flag = k3.build({ face: discMat }).children[0] as Mesh; this.flag.position.set(x, y - r * 0.34, deep + 0.0056); this.flag.visible = false; this.object.add(this.flag); }
      } else if (id === 'horizon') {
        // The front of the ball lies just behind the little aeroplane.
        const ball = new Object3D(), g = new SphereGeometry(r * 1.15, 40, 30), m = new Mesh(g, new MeshStandardMaterial({ map: horizonMap(), roughness: 0.7 })); (this.horizonMat = m.material as MeshStandardMaterial); m.userData.solid = false; ball.add(m); ball.position.set(x, y, deep + 0.0005 - r * 1.15); m.rotation.order = 'XYZ'; this.object.add(ball); this.discs.horizon = ball;
        kit.ring('face', [x, y, deep + 0.0012], [[r * 0.8, 0], [r * 0.985, 0.001]], 48, uv); kit.plane('orange', x, y, deep + 0.0042, r, WINGS);
      } else if (id === 'clock') { pin('hour', pointer(r * 0.5, wide * 1.5, r * 0.12), (v) => (v / 43200) * 360, 20, 1, 0); pin('minute', pointer(r * 0.8, wide * 1.1, r * 0.16), (v) => (v / 3600) * 360, 20, 1, 0, 0.0034); pin('second', pointer(r * 0.84, wide * 0.5, r * 0.25), (v) => (Math.floor(v * 5) / 300) * 360, 60, 0.8, 0, 0.0054, orange); hub(0, 0, 0.0078); }
      else { const [lo, hi, a, b] = SMALL[id]!; pin(id, pointer(r * 0.8, size * 0.07, r * 0.2), (v) => a + (b - a) * clamp((v - lo) / (hi - lo), -0.04, 1.04), id.startsWith('fuel') ? 2.2 : 3, id.startsWith('fuel') ? 0.35 : 0.8, 0.6); hub(0, 0, 0.0042, 0.075); }
    }
    const map = sheet.texture(); this.face.map = map; this.face.emissiveMap = map; this.face.emissive.set(glow); this.face.emissiveIntensity = 0; this.white.emissive.set(glow); this.white.emissiveIntensity = 0;
    this.orange = orange; orange.emissive.set('#ff6a20'); orange.emissiveIntensity = 0;
    if (this.horizonMat) { this.horizonMat.emissiveMap = this.horizonMat.map; this.horizonMat.emissive.set(glow); this.horizonMat.emissiveIntensity = 0; }
    this.object.add(kit.build({ face: this.face, bezel, dark: mats.dark, metal: mats.metal, glass: mats.glass, white: this.white, orange, ...(this.low ? { low: this.low } : {}) }));
  }
  private orange!: MeshStandardMaterial;
  private horizonMat: MeshStandardMaterial | null = null;

  update(r: Readings, dt: number): void {
    this.t += dt; const s = this.slow, t = this.t, k = (tau: number) => 1 - Math.exp(-dt / tau), show = (id: string, v: number, round = false) => this.hands.get(id)?.show(v, dt, r.shake, t, round);
    if (Number.isNaN(s.alt)) { s.alt = s.wasAlt = r.altitude; s.cas = r.cas; s.heading = r.heading; }
    // Air has to creep through thin pipes: speed and height come late, the climb dial seconds late.
    s.cas += (r.cas - s.cas) * k(0.25); s.alt += (r.altitude - s.alt) * k(0.35); s.climb += (r.climb - s.climb) * k(this.spec.turbine ? 1.2 : 2.6);
    show('speed', s.cas); const ft = s.alt * 3.28084; show('altitude', ft); this.counter?.show(ft); show('climb', s.climb + (r.gee - 1) * 0.35);
    show('rpm', r.rpm[0]); if (r.rpm.length > 1) show('rpm2', r.rpm[1]); show('manifold', r.load[0]); if (r.load.length > 1) show('torque2', r.load[1]);
    show('turn', r.turn); show('oilPressure', r.oilPressure); show('oilTemp', r.oilTemp); show('amps', r.volts); show('carbTemp', r.carbTemp); show('suction', r.suction); show('outside', r.outside); show('exhaust', r.load[0]); show('exhaust2', r.load[1] ?? 0); show('accel', r.gee); show('alpha', r.alpha); show('mach', r.mach);
    // Fuel sloshes, and the floats with it.
    const wash = r.pitch * 0.002 + (r.gee - 1) * 0.05; show('fuelLeft', r.fuel[0] + r.ball * 0.4 + wash); show('fuelRight', r.fuel[1] - r.ball * 0.4 + wash); show('fuel', (r.fuel[0] + r.fuel[1]) / 2 + wash * 0.6); show('flaps', r.flaps); if (this.low) this.low.emissiveIntensity = r.lowFuel ? 400 + this.lift * 6 : 0;
    show('hour', r.clock); show('minute', r.clock); show('second', r.clock);
    s.ball += (r.ball - s.ball) * k(0.12); if (this.discs.ball) { const [x, y, R] = this.discs.ball.userData.home, u = clamp(-s.ball * 3.4, -1, 1) * -1; this.discs.ball.position.x = x + u * R * 0.42; this.discs.ball.position.y = y + u * u * R * 0.07; }
    let turn = r.heading - s.heading; turn -= 360 * Math.round(turn / 360); s.heading += turn * k(0.08); /* after two rounds to the right it is still a small step */ for (const c of this.cards) c.rotation.z = s.heading * RAD;
    if (this.flag) this.flag.visible = r.beacon === null; show('beacon', r.beacon === null ? 90 : ((((r.beacon - r.heading) % 360) + 360) % 360), true);
    // The gyro leans a degree or two after long turns and comes back.
    this.drift.p += (clamp(-Math.abs(r.turn) * 0.12, -1.6, 0) - this.drift.p) * k(14); this.drift.b += (clamp(r.turn * 0.14, -1.8, 1.8) - this.drift.b) * k(16);
    s.pitch += (r.pitch + this.drift.p - s.pitch) * k(0.09); let db = r.bank + this.drift.b - s.bank; db -= 360 * Math.round(db / 360); s.bank += db * k(0.09);
    if (this.discs.horizon) { this.discs.horizon.rotation.z = s.bank * RAD; (this.discs.horizon.children[0] as Mesh).rotation.set(clamp(s.pitch * 1.15, -78, 78) * RAD, 0, 0); }
        // By day fresh luminous paint, at night the warm lamps in the panel, and every share of both in between.
    const on = this.light, night = (on * 11) / Math.max(1e-6, on * 11 + this.lift); for (const m of [this.face, this.white]) m.emissive.copy(BY_DAY).lerp(this.lamps, night); this.orange.emissive.set('#ff7326'); this.horizonMat?.emissive.set('#ffffff').lerp(this.lamps, night); this.face.emissiveIntensity = on * 11 + this.lift; if (this.counter) { this.counter.material.emissive.copy(this.face.emissive); this.counter.material.emissiveIntensity = this.face.emissiveIntensity; } this.white.emissiveIntensity = on * 12 + this.lift * 1.5; this.orange.emissiveIntensity = on * 5 + this.lift * 0.9; if (this.horizonMat) this.horizonMat.emissiveIntensity = on * 3 + this.lift * 0.55;
  }
}
/** Scale of the speed dial in its own units: both ends, the distance between figures, and the angle of a speed. Few figures, so that they can be large. */
function speeds(s: PanelSpec): { lo: number; hi: number; big: number; at(v: number): number } {
  const f = SPEED[s.units][0], lo = Math.round((s.marks.stall * f * 0.6) / 10) * 10, most = s.marks.never * f * 1.06, big = [20, 40, 50, 80, 100].find((b) => (most - lo) / b < 4.7) ?? 200, hi = Math.ceil(most / (big / 2)) * (big / 2);
  return { lo, hi, big, at: (v) => (v < lo ? (v / lo) * 36 : 36 + ((v - lo) / (hi - lo)) * 288) };
}
/** Small gauges: value at both ends of the scale, and the angles there. */
const SMALL: Partial<Record<DialId, [number, number, number, number]>> = {
  oilPressure: [0, 1.1, -62, 62], oilTemp: [20, 120, -62, 62], fuelLeft: [0, 1, -62, 62], fuelRight: [0, 1, -62, 62], amps: [-1, 1, -62, 62], carbTemp: [-30, 40, -62, 62], suction: [0, 1.4, -130, 130], outside: [-40, 40, -130, 130], flaps: [0, 1, -100, 100], accel: [-3, 9, -150, 150], alpha: [-5, 30, -150, 150], exhaust: [0, 1.1, -140, 140], exhaust2: [0, 1.1, -140, 140], mach: [0.2, 1.5, -140, 150],
};
const GREEN = '#27a244', YELLOW = '#e8b818', RED = '#e0281c';
const small = (title: string, labels: string[], green: [number, number] | null, red: number[] = [], span = 62) => () => (c: C2) => {
  const n = labels.length - 1; if (green) band(c, green[0], green[1], GREEN, 90, 18); for (const q of red) bar(c, q, 101, 66, RED, 9);
  for (let i = 0; i <= n * 2; i++) bar(c, -span + (span * i) / n, 100, i % 2 ? 84 : 74, INK, i % 2 ? 5 : 9); labels.forEach((t, i) => at(c, t, -span + (2 * span * i) / n, 50, 34)); word(c, title, 0, 46, 32); age(c);
};
/** Round scale with even steps: figures at every `every`th mark. */
function scale(c: C2, from: number, to: number, steps: number, every: number, label: (i: number) => string, size: number, r = 54): void { for (let i = 0; i < steps + (to - from < 359 ? 1 : 0); i++) { const a = from + ((to - from) * i) / steps, b = i % every === 0; bar(c, a, 100, b ? 76 : 87, INK, b ? 8 : 4); if (b) at(c, label(i / every), a, r, size); } }
const FACES: Record<DialId, (s: PanelSpec) => (c: C2) => void> = {
  speed: (s) => (c) => {
    const q = speeds(s), f = SPEED[s.units][0], m = s.marks, to = (v: number) => q.at(v * f), step = q.big / 4;
    band(c, to(m.flapsLow), to(m.flapsHigh), '#efe9d8', 78, 6); band(c, to(m.stall), to(m.caution), GREEN, 92, 17); band(c, to(m.caution), to(m.never), YELLOW, 92, 17);
    for (let v = Math.ceil(q.lo / step) * step; v <= q.hi; v += step) { const b = v % q.big === 0; bar(c, q.at(v), 101, b ? 72 : 82, INK, b ? 8 : 4); if (b) at(c, String(v), q.at(v), v >= 100 ? 46 : 49, v >= 100 ? 33 : 42); }
    bar(c, to(m.never), 102, 66, RED, 10); word(c, SPEED[s.units][1], 0, -76, 17); age(c);
  },
  altitude: () => (c) => { scale(c, 0, 360, 50, 5, (i) => String(i), 34, 64); c.fillStyle = '#8f8a78'; c.fillRect(-47, -46, 94, 36); word(c, 'FEET', 0, 32, 20); age(c); },
  fuel: () => (c) => { band(c, -118, -88, RED, 91, 20); for (let i = 0; i <= 8; i++) bar(c, -118 + 29.5 * i, 101, i % 4 ? (i % 2 ? 86 : 78) : 72, INK, i % 4 ? 5 : 10); at(c, 'E', -118, 48, 52); at(c, 'F', 118, 48, 52); word(c, 'FUEL', 0, 70, 30); c.fillStyle = '#8f8a78'; c.beginPath(); c.arc(0, 36, 12, 0, 7); c.fill(); age(c); },
  climb: (s) => (c) => { const L = s.turbine ? [0, 2, 4, 6] : [0, 5, 10, 15, 20], k = L.length - 1; for (const g of [1, -1]) for (let i = 0; i <= k * 4; i++) { const a = -90 + (g * 172 * i) / (k * 4), b = i % 4 === 0; bar(c, a, 100, b ? 76 : 87, INK, b ? 8 : 4); if (b && (i || g > 0) && (g > 0 || i < k * 4)) at(c, String(L[i / 4]), a, 54, 36); } word(c, 'CLIMB', 14, -20, 16); word(c, s.turbine ? 'x 1000' : 'x 100', 14, 22, 15); age(c); },
  horizon: () => (c) => { for (const a of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) bar(c, a, 99, a % 30 === 0 ? 81 : 87, INK, a % 30 === 0 ? 7 : 4); },
  turn: () => (c) => {
    for (const a of [-22, 0, 22]) { const [x, y] = spot(a, 78); c.save(); c.translate(x, y - 2); c.rotate(a * RAD); c.fillStyle = INK; if (a) { c.beginPath(); c.moveTo(-10, -12); c.lineTo(0, -22); c.lineTo(10, -12); c.lineTo(10, 7); c.lineTo(-10, 7); c.fill(); } else c.fillRect(-8, -20, 16, 27); c.restore(); }
    // The curved glass tube for the ball.
    c.strokeStyle = '#cfc9a8'; c.lineWidth = 27; c.lineCap = 'round'; c.beginPath(); c.arc(0, -84, 137, 107 * RAD, 73 * RAD, true); c.stroke(); c.lineCap = 'butt'; c.strokeStyle = '#141414'; c.lineWidth = 4; for (const x of [-15, 15]) { c.beginPath(); c.moveTo(x, 36); c.lineTo(x, 68); c.stroke(); }
    word(c, 'L', -66, -34, 34); word(c, 'R', 66, -34, 34); word(c, '2 MIN TURN', 0, 85, 15); age(c);
  },
  heading: () => () => {}, beacon: () => () => {},
  rpm: (s) => (c) => { if (s.turbine) { band(c, -140 + (280 * 50) / 110, -140 + (280 * 100) / 110, GREEN, 92, 17); scale(c, -140, 140, 22, 4, (i) => String(i * 20), 28, 52); word(c, '% RPM', 0, 74, 21); age(c); return; }
    const to = (v: number) => -135 + (270 * v) / 3500; band(c, to(s.redline * 0.8), to(s.redline), GREEN, 92, 17); scale(c, -135, 135, 35, 10, (i) => String(i * 10), 45, 49); bar(c, to(s.redline), 102, 66, RED, 10); word(c, 'RPM', 0, 44, 26); word(c, 'x 100', 0, 68, 17); age(c); },
  rpm2: (s) => FACES.rpm(s),
  manifold: (s) => (c) => { if (s.turbine) { band(c, -140 + 280 * 0.3, -140 + 280 * 0.9, GREEN, 92, 17); scale(c, -140, 140, 20, 4, (i) => String(i * 20), 28, 52); word(c, 'TORQUE', 0, 76, 17); age(c); return; }
    band(c, -140 + 280 * 0.24, -140 + 280 * 0.6, GREEN, 92, 17); scale(c, -140, 140, 25, 10, (i) => String(10 + i * 10), 45, 49); word(c, 'MANIF.', 0, 68, 22); word(c, 'IN. HG', 0, 88, 15); age(c); },
  torque2: (s) => FACES.manifold(s),
  oilPressure: small('OIL PR', ['0', '100'], [-10, 38], [-34, 52]), oilTemp: small('OIL T', ['75', '225'], [-20, 40], [52]), fuelLeft: small('LEFT', ['E', 'F'], null, [-62]), fuelRight: small('RIGHT', ['E', 'F'], null, [-62]), amps: small('AMPS', ['−', '+'], null), carbTemp: small('CARB', ['-30', '40'], null),
  suction: small('SUCT', ['0', '4', '8'], null, [], 130), outside: small('AIR °C', ['-40', '0', '40'], null, [], 130), flaps: small('FLAPS', ['0', '1', '2', '3'], null, [], 100),
  clock: () => (c) => { for (let i = 0; i < 60; i++) bar(c, i * 6, 100, i % 5 ? 92 : 80, INK, i % 5 ? 3 : 7); for (const h of [3, 6, 9, 12]) at(c, String(h), h * 30, 58, 36); age(c); },
  accel: () => (c) => { scale(c, -150, 150, 24, 4, (i) => String(i * 2 - 3), 32); word(c, 'G', 0, 76, 28); age(c); },
  alpha: () => (c) => { band(c, -150 + (300 * 23) / 35, 150, RED, 92, 14); scale(c, -150, 150, 35, 10, (i) => String(i * 10 - 5), 30); word(c, 'AOA', 0, 78, 22); age(c); },
  exhaust: () => (c) => { band(c, -70, 100, GREEN, 92, 15); scale(c, -140, 140, 20, 8, (i) => String(i * 4), 34); word(c, 'EGT', 0, 74, 26); age(c); }, exhaust2: (s) => FACES.exhaust(s),
  mach: () => (c) => { scale(c, -140, 150, 26, 4, (i) => (0.2 + i * 0.2).toFixed(1).replace('0.', '.'), 28); word(c, 'MACH', 0, 76, 21); age(c); },
};
/** Compass card for the gyro and the radio compass. */
const rose = (c: C2) => {
  c.fillStyle = '#101114'; c.fillRect(-102, -102, 204, 204); for (let a = 0; a < 360; a += 10) bar(c, a, 101, a % 30 ? 90 : a % 90 ? 80 : 86, INK, a % 30 ? 3.5 : 7);
  ['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'].forEach((t, i) => at(c, t, i * 30, i % 3 ? 65 : 60, i % 3 ? 24 : 52, i * 30)); age(c);
};
/** Sky above, earth below, on a ball: seen from the front the picture's middle faces the pilot. */
function horizonMap(): CanvasTexture {
  const c = new OffscreenCanvas(512, 512), g = c.getContext('2d')!; g.fillStyle = '#4c86b4'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#6a4226'; g.fillRect(0, 256, 512, 256); g.fillStyle = INK; g.fillRect(0, 252, 512, 8); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 17px Arial, "Liberation Sans", sans-serif';
  // Longitude 0.25 of a three.js sphere looks towards +z. One degree is 512 / 180 rows.
  for (const u of [128]) for (let p = -60; p <= 60; p += 5) { if (!p) continue; const y = 256 - (p * 512) / 180 * 1.15, w = p % 10 ? 14 : 30; g.fillRect(u - w, y - 1.5, w * 2, 3); if (p % 10 === 0) { g.fillText(String(Math.abs(p)), u - w - 15, y); g.fillText(String(Math.abs(p)), u + w + 15, y); } }
  const t = new CanvasTexture(c as any); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
}
/** Outlines for the small fixed aircraft, in shares of the radius. */
const WINGS: [number, number][][] = [[[-0.62, -0.03], [-0.24, -0.03], [-0.24, 0.035], [-0.62, 0.035]], [[0.24, -0.03], [0.62, -0.03], [0.62, 0.035], [0.24, 0.035]], [[-0.24, -0.03], [-0.17, -0.12], [-0.1, -0.12], [-0.17, 0.035], [-0.24, 0.035]], [[0.17, 0.035], [0.1, -0.12], [0.17, -0.12], [0.24, -0.03], [0.24, 0.035]], [[-0.045, -0.045], [0.045, -0.045], [0.045, 0.045], [-0.045, 0.045]]];
const PLANE_FROM_ABOVE: [number, number][][] = [[[-0.045, -0.36], [0.045, -0.36], [0.06, 0.3], [0, 0.42], [-0.06, 0.3]], [[-0.38, 0.03], [0.38, 0.03], [0.38, 0.12], [-0.38, 0.12]], [[-0.15, -0.36], [0.15, -0.36], [0.15, -0.28], [-0.15, -0.28]]];

/** The magnetic compass under the roof: a card that floats in spirit, swings, and settles late. */
export class SpiritCompass {
  readonly object = new Group();
  private card: Mesh;
  private x = NaN;
  private v = 0;
  private tilt = [0, 0, 0, 0];
  private mat: MeshStandardMaterial; private lamps: Color;
  constructor(mats: { dark: Material; metal: Material; glass: Material }, glow = '#ffb070') {
    this.lamps = new Color(glow);
    const c = new OffscreenCanvas(1024, 64), g = c.getContext('2d')!; g.fillStyle = '#0c0d0f'; g.fillRect(0, 0, 1024, 64); g.fillStyle = INK; g.strokeStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let a = 0; a < 360; a += 5) { const x = (((a + 360) % 360) / 360) * 1024, b = a % 10 === 0; g.lineWidth = b ? 4 : 2; for (const o of [0, 1024]) { g.beginPath(); g.moveTo(x + o, 64); g.lineTo(x + o, b ? 48 : 54); g.stroke(); } }
    ['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'].forEach((t, i) => { g.font = `700 ${/[NESW]/.test(t) ? 50 : 42}px Arial, "Liberation Sans", sans-serif`; for (const o of [0, 1024]) g.fillText(t, (i / 12) * 1024 + o, 25); });
    const map = new CanvasTexture(c as any); map.colorSpace = SRGBColorSpace; map.wrapS = 1000 as any; map.anisotropy = 4; this.mat = new MeshStandardMaterial({ map, emissiveMap: map, emissive: glow, emissiveIntensity: 0, roughness: 0.6 });
    const cyl = new CylinderGeometry(0.0285, 0.0285, 0.029, 40, 1, true), uv = cyl.attributes.uv; // letter for heading h must sit where the back of the card is at heading h
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i));
    this.card = new Mesh(cyl, this.mat); this.card.rotation.order = 'ZXY'; this.object.add(this.card);
    const k = new Kit(); k.ring('dark', [0, 0, 0.012], [[0, -0.049], [0.024, -0.043], [0.0335, -0.022], [0.0275, -0.002]], 24, undefined, true); k.ring('dark', [0, 0, 0.012], [[0.0275, -0.004], [0.0275, 0.021], [0.031, 0.024], [0.037, 0.021], [0.0385, 0.004], [0.037, -0.02], [0.028, -0.043], [0, -0.05]], 32); k.box('dark', 0, 0.047, 0, 0.02, 0.03, 0.02); k.box('dark', 0, 0.064, 0, 0.05, 0.006, 0.034); k.box('dark', 0, -0.0415, 0.006, 0.046, 0.013, 0.024); k.disc('metal', [-0.012, -0.0415, 0.0185], 0.003, 8); k.disc('metal', [0.012, -0.0415, 0.0185], 0.003, 8); k.box('white', 0, 0, 0.0335, 0.0011, 0.05, 0.0008);
    k.disc('glass', [0, 0, 0.034], 0.0275, 24, undefined, 0.004); const white = new MeshStandardMaterial({ color: '#e8e2d0', roughness: 0.6 }); this.object.add(k.build({ ...mats, white }));
  }
  /** By day its figures are cream, in the light of the lamps amber. */
  day = false;
  update(heading: number, light: number, dt: number, sideways: number, surge: number): void {
    if (Number.isNaN(this.x)) this.x = heading; let e = heading - this.x; e -= 360 * Math.round(e / 360);
    this.v += (e * 5 - this.v * 1.5 + sideways * 22) * dt; this.x += this.v * dt; const t = this.tilt; for (const [i, a] of [[0, sideways], [2, surge]] as const) { t[i + 1] += ((clamp(a * 14, -16, 16) - t[i]) * 60 - t[i + 1] * 4) * dt; t[i] += t[i + 1] * dt; }
    this.card.rotation.set(t[2] * RAD, this.x * RAD, t[0] * RAD); this.mat.emissiveIntensity = light * 6; if (this.day) this.mat.emissive.copy(BY_DAY); else this.mat.emissive.copy(this.lamps);
  }
}

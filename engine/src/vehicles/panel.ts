import { BufferGeometry, CanvasTexture, CylinderGeometry, Float32BufferAttribute, Group, LinearMipmapLinearFilter, type Material, Mesh, MeshStandardMaterial, Object3D, SphereGeometry, SRGBColorSpace } from 'three/webgpu';
import { Kit } from './flight-kit.ts';

type C2 = OffscreenCanvasRenderingContext2D;
const RAD = Math.PI / 180, INK = '#efe9d8', FACE = '#0d0e10', clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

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
function ticks(c: C2, from: number, to: number, n: number, every: number, o: { r?: number; long?: number; short?: number; wide?: number; thin?: number; color?: string } = {}): void {
  const r = o.r ?? 92; c.strokeStyle = o.color ?? INK;
  for (let i = 0; i <= n; i++) { const big = i % every === 0, a = from + ((to - from) * i) / n, [x, y] = spot(a, r), [u, v] = spot(a, r - (big ? o.long ?? 16 : o.short ?? 9)); c.lineWidth = big ? o.wide ?? 4 : o.thin ?? 2.2; c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.stroke(); }
}
function word(c: C2, t: string, x: number, y: number, size: number, o: { color?: string; weight?: number; turn?: number } = {}): void { c.save(); c.translate(x, y); if (o.turn) c.rotate(o.turn * RAD); c.fillStyle = o.color ?? INK; c.font = `${o.weight ?? 700} ${size}px "Helvetica Neue", Arial, "Liberation Sans", sans-serif`; c.fillText(t, 0, 0); c.restore(); }
function band(c: C2, from: number, to: number, color: string, r = 95, w = 7): void { c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.arc(0, 0, r, (from - 90) * RAD, (to - 90) * RAD); c.stroke(); }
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

export type DialId = 'speed' | 'horizon' | 'altitude' | 'turn' | 'heading' | 'climb' | 'rpm' | 'rpm2' | 'manifold' | 'torque2' | 'oilPressure' | 'oilTemp' | 'fuelLeft' | 'fuelRight' | 'amps' | 'carbTemp' | 'suction' | 'clock' | 'outside' | 'beacon' | 'accel' | 'alpha' | 'exhaust' | 'exhaust2' | 'mach';
/** A dial on the panel: which, where its middle is (metres on the panel, right and up), and its diameter. */
export type Slot = [id: DialId, x: number, y: number, size: number];
export interface PanelSpec {
  slots: readonly Slot[];
  units: Units;
  /** Marks on the speed dial, m/s: flap range, stall, cruise limit, never exceed. */
  marks: { flapsLow: number; flapsHigh: number; stall: number; caution: number; never: number };
  /** rpm: red line, green from; and what `load` 0..1 reads on the second dial. */
  redline: number;
  turbine?: boolean;
  /** Litres in one full tank. */
  tank: number;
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
  private discs: { heading?: Object3D; ball?: Object3D; horizon?: Object3D; slip?: Object3D } = {};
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
  private glow: string;

  constructor(spec: PanelSpec, mats: { metal: Material; dark: Material; glass: Material }, glow = '#ffb070') {
    this.spec = spec; this.glow = glow;
    const kit = new Kit(), sheet = new Sheet(6, 5, 256), f = SPEED[spec.units][0];
    this.face = new MeshStandardMaterial({ roughness: 0.62 }); this.white = new MeshStandardMaterial({ color: '#efe8d6', roughness: 0.6 });
    const orange = new MeshStandardMaterial({ color: '#e8762a', roughness: 0.55 }), black = new MeshStandardMaterial({ color: '#0b0b0c', roughness: 0.5 });
    for (const m of [this.white, orange]) m.userData.surface = { noShadow: false };
    const discMat = this.face;
    for (const [id, x, y, size] of spec.slots) {
      const r = size / 2, deep = -0.007, small = size < 0.07, uv = sheet.add(FACES[id](spec, f));
      if (id !== 'horizon') kit.disc('face', [x, y, deep], r * 0.97, 40, uv); this.hollow.push([x, y, r]);
      // Case, bezel with its bright worn edge, four screws, pane.
      kit.ring('dark', [x, y, 0], [[r * 0.965, deep], [r * 0.965, 0.0035], [r * 1.0, 0.0062], [r * 1.07, 0.0055], [r * 1.12, 0.002], [r * 1.125, -0.001]], 40);
      kit.ring('metal', [x, y, 0], [[r * 0.985, 0.0052], [r * 1.0, 0.0068], [r * 1.02, 0.0062]], 40);
      if (!small) for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) kit.disc('metal', [x + a * r * 0.93, y + b * r * 0.93, 0.0015], 0.0034, 10);
      kit.disc('glass', [x, y, 0.0045], r * 0.98, 28, undefined, 0.0016);
      const pin = (key: string, geo: BufferGeometry, map: (v: number) => number, speed: number, damp = 0.75, tremble = 0.4, z = 0.0016, mat: Material = this.white, dx = 0, dy = 0) => { const m = new Mesh(geo, mat); m.position.set(x + dx, y + dy, deep + z); m.userData.solid = false; this.object.add(m); this.hands.set(key, new Hand(m, map, speed, damp, tremble)); return m; };
      const hub = (dx = 0, dy = 0, h = 0.0036, rr = 0.052) => kit.disc('dark', [x + dx, y + dy, deep + h], Math.max(0.0028, size * rr), 14);
      const long = r * 0.86, wide = size * 0.045;
      if (id === 'speed') { pin(id, pointer(long, wide, r * 0.22), (v) => speedAngle(v * f, spec.units), 9, 0.7, 0.5); hub(); }
      else if (id === 'altitude') { pin('alt3', pointer(r * 0.92, wide * 0.55, r * 0.1), (v) => (v / 100000) * 360, 6, 1, 0.1, 0.001); pin('alt2', pointer(r * 0.5, wide * 1.7, r * 0.14, 0.7), (v) => (v / 10000) * 360, 7, 0.9, 0.15, 0.002); pin('alt1', pointer(long, wide * 0.95, r * 0.24), (v) => (v / 1000) * 360, 9, 0.75, 0.35, 0.003); hub(0, 0, 0.0046); }
      else if (id === 'climb') { pin(id, pointer(long, wide, r * 0.2), (v) => -90 + 172 * clamp((v * 196.85) / (spec.turbine ? 6000 : 2000), -1, 1) , 5, 0.9, 0.35); hub(); }
      else if (id === 'rpm' || id === 'rpm2') { pin(id, pointer(long, wide, r * 0.2), (v) => (spec.turbine ? -140 + 280 * clamp(v / 110, 0, 1) : -135 + 270 * clamp(v / 3500, 0, 1)), 14, 0.6, 0.8); hub(); }
      else if (id === 'manifold' || id === 'torque2') { pin(id, pointer(long, wide, r * 0.2), (v) => -140 + 280 * clamp(v, 0, 1), 11, 0.7, 0.8); hub(); }
      else if (id === 'turn') {
        pin(id, pointer(r * 0.72, wide * 1.15, r * 0.02), (v) => clamp(v * 7.3, -42, 42), 11, 0.55, 0.5, 0.0016, this.white, 0, -r * 0.08); hub(0, -r * 0.08);
        const b = new Mesh(new SphereGeometry(r * 0.105, 14, 10), black); b.position.set(x, y - r * 0.52, deep + r * 0.03); b.userData.solid = false; b.scale.z = 0.5; this.object.add(b); this.discs.ball = b; b.userData.home = [x, y - r * 0.52, r];
      } else if (id === 'heading' || id === 'beacon') {
        const card = new Object3D(), k2 = new Kit(); k2.disc('face', [0, 0, 0], r * 0.9, 48, sheet.add(rose(id === 'beacon')));
        const m = k2.build({ face: discMat }).children[0]; card.add(m); card.position.set(x, y, deep + 0.0012); this.object.add(card);
        if (id === 'heading') { this.discs.heading = card; kit.plane('orange', x, y, deep + 0.0036, r, PLANE_FROM_ABOVE); } else { pin(id, pointer(r * 0.78, wide * 1.1, r * 0.7, 0.2), (v) => v, 3, 0.8, 0.3, 0.003, orange); hub(0, 0, 0.004); }
      } else if (id === 'horizon') {
        const ball = new Object3D(), g = new SphereGeometry(r * 1.02, 32, 24), m = new Mesh(g, new MeshStandardMaterial({ map: horizonMap(), roughness: 0.7 })); (this.horizonMat = m.material as MeshStandardMaterial); m.userData.solid = false; ball.add(m); ball.position.set(x, y, deep - r * 0.62); m.rotation.order = 'XYZ'; this.object.add(ball); this.discs.horizon = ball;
        kit.ring('face', [x, y, deep + 0.0012], [[r * 0.8, 0], [r * 0.985, 0.001]], 48, uv); kit.plane('orange', x, y, deep + 0.0042, r, WINGS);
      } else if (id === 'clock') { pin('hour', pointer(r * 0.5, wide * 1.5, r * 0.12), (v) => (v / 43200) * 360, 20, 1, 0); pin('minute', pointer(r * 0.8, wide * 1.1, r * 0.16), (v) => (v / 3600) * 360, 20, 1, 0, 0.0024); pin('second', pointer(r * 0.84, wide * 0.5, r * 0.25), (v) => (Math.floor(v * 5) / 300) * 360, 60, 0.8, 0, 0.0032, orange); hub(0, 0, 0.0044); }
      else { const [lo, hi, a, b] = SMALL[id]!; pin(id, pointer(r * 0.8, size * 0.07, r * 0.2), (v) => a + (b - a) * clamp((v - lo) / (hi - lo), -0.04, 1.04), id.startsWith('fuel') ? 2.2 : 3, id.startsWith('fuel') ? 0.35 : 0.8, 0.6); hub(0, 0, 0.0034, 0.075); }
    }
    const map = sheet.texture(); this.face.map = map; this.face.emissiveMap = map; this.face.emissive.set(glow); this.face.emissiveIntensity = 0; this.white.emissive.set(glow); this.white.emissiveIntensity = 0;
    this.orange = orange; orange.emissive.set('#ff6a20'); orange.emissiveIntensity = 0;
    if (this.horizonMat) { this.horizonMat.emissiveMap = this.horizonMat.map; this.horizonMat.emissive.set(glow); this.horizonMat.emissiveIntensity = 0; }
    this.object.add(kit.build({ face: this.face, dark: mats.dark, metal: mats.metal, glass: mats.glass, orange }));
  }
  private bright = false;
  private orange!: MeshStandardMaterial;
  private horizonMat: MeshStandardMaterial | null = null;

  update(r: Readings, dt: number): void {
    this.t += dt; const s = this.slow, t = this.t, k = (tau: number) => 1 - Math.exp(-dt / tau), show = (id: string, v: number, round = false) => this.hands.get(id)?.show(v, dt, r.shake, t, round);
    if (Number.isNaN(s.alt)) { s.alt = s.wasAlt = r.altitude; s.cas = r.cas; s.heading = r.heading; }
    // Air has to creep through thin pipes: speed and height come late, the climb dial seconds late.
    s.cas += (r.cas - s.cas) * k(0.25); s.alt += (r.altitude - s.alt) * k(0.35); s.climb += (r.climb - s.climb) * k(this.spec.turbine ? 1.2 : 2.6);
    show('speed', s.cas); const ft = s.alt * 3.28084; show('alt1', ft); show('alt2', ft); show('alt3', ft); show('climb', s.climb + (r.gee - 1) * 0.35);
    show('rpm', r.rpm[0]); if (r.rpm.length > 1) show('rpm2', r.rpm[1]); show('manifold', r.load[0]); if (r.load.length > 1) show('torque2', r.load[1]);
    show('turn', r.turn); show('oilPressure', r.oilPressure); show('oilTemp', r.oilTemp); show('amps', r.volts); show('carbTemp', r.carbTemp); show('suction', r.suction); show('outside', r.outside); show('exhaust', r.load[0]); show('exhaust2', r.load[1] ?? 0); show('accel', r.gee); show('alpha', r.alpha); show('mach', r.mach);
    // Fuel sloshes, and the floats with it.
    show('fuelLeft', r.fuel[0] / this.spec.tank + (r.ball * 0.4 + r.pitch * 0.002 + (r.gee - 1) * 0.05)); show('fuelRight', r.fuel[1] / this.spec.tank + (-r.ball * 0.4 + r.pitch * 0.002 + (r.gee - 1) * 0.05));
    show('hour', r.clock); show('minute', r.clock); show('second', r.clock);
    s.ball += (r.ball - s.ball) * k(0.12); if (this.discs.ball) { const [x, y, R] = this.discs.ball.userData.home, u = clamp(-s.ball * 3.4, -1, 1) * -1; this.discs.ball.position.x = x + u * R * 0.42; this.discs.ball.position.y = y + u * u * R * 0.07; }
    const turn = ((r.heading - s.heading + 540) % 360) - 180; s.heading += turn * k(0.08); if (this.discs.heading) this.discs.heading.rotation.z = s.heading * RAD;
    show('beacon', r.beacon === null ? 90 + 3 * Math.sin(t * 0.7) : ((((r.beacon - r.heading) % 360) + 360) % 360), true);
    // The gyro leans a degree or two after long turns and comes back.
    this.drift.p += (clamp(-Math.abs(r.turn) * 0.12, -1.6, 0) - this.drift.p) * k(14); this.drift.b += (clamp(r.turn * 0.14, -1.8, 1.8) - this.drift.b) * k(16);
    s.pitch += (r.pitch + this.drift.p - s.pitch) * k(0.09); let db = r.bank + this.drift.b - s.bank; db -= 360 * Math.round(db / 360); s.bank += db * k(0.09);
    if (this.discs.horizon) { this.discs.horizon.rotation.z = s.bank * RAD; (this.discs.horizon.children[0] as Mesh).rotation.set(clamp(s.pitch * 1.15, -78, 78) * RAD, 0, 0); }
    const on = this.light; const day = this.lift > 0 && on < 0.2; if (day !== this.bright) { this.bright = day; for (const m of [this.face, this.white]) m.emissive.set(day ? '#f4ecd8' : this.glow); this.orange.emissive.set(day ? '#ff7a2c' : '#ff6a20'); this.horizonMat?.emissive.set(day ? '#ffffff' : this.glow); } this.face.emissiveIntensity = on * 11 + this.lift; this.white.emissiveIntensity = on * 12 + this.lift * 1.5; this.orange.emissiveIntensity = on * 5 + this.lift * 0.9; if (this.horizonMat) this.horizonMat.emissiveIntensity = on * 3 + this.lift * 0.55;
  }
}
const speedAngle = (v: number, u: Units): number => { const [a, b] = u === 'mph' ? [40, 200] : u === 'knots' ? [40, 180] : [60, 320]; return v < a ? (v / a) * 28 : 28 + ((v - a) / (b - a)) * 300; };
/** Small gauges: value at both ends of the scale, and the angles there. */
const SMALL: Partial<Record<DialId, [number, number, number, number]>> = {
  oilPressure: [0, 1.1, -62, 62], oilTemp: [20, 120, -62, 62], fuelLeft: [0, 1, -62, 62], fuelRight: [0, 1, -62, 62], amps: [-1, 1, -62, 62], carbTemp: [-30, 40, -62, 62], suction: [0, 1.4, -130, 130], outside: [-40, 40, -130, 130], accel: [-3, 9, -150, 150], alpha: [-5, 30, -150, 150], exhaust: [0, 1.1, -140, 140], exhaust2: [0, 1.1, -140, 140], mach: [0.2, 1.5, -140, 150],
};
const small = (title: string, unit: string, labels: string[], green: [number, number] | null, red: number[] = []) => () => (c: C2) => {
  const n = labels.length - 1; if (green) band(c, green[0], green[1], '#2f8a3c', 84, 12); for (const q of red) { const [x, y] = spot(q, 92), [u, v] = spot(q, 66); c.strokeStyle = '#d03020'; c.lineWidth = 7; c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.stroke(); }
  ticks(c, -62, 62, n * 2, 2, { long: 24, short: 14, wide: 7, thin: 4 }); labels.forEach((t, i) => { const [x, y] = spot(-62 + (124 * i) / n, 50); word(c, t, x, y, 27); }); word(c, title, 0, 34, 27); word(c, unit, 0, 62, 19, { weight: 600 }); age(c);
};
const FACES: Record<DialId, (s: PanelSpec, f: number) => (c: C2) => void> = {
  speed: (s, f) => (c) => {
    const u = s.units, [lo, hi, big, step] = u === 'mph' ? [40, 200, 20, 5] : u === 'knots' ? [40, 180, 20, 5] : [60, 320, 40, 10], at = (v: number) => speedAngle(v, u), m = s.marks;
    band(c, at(m.flapsLow * f), at(m.flapsHigh * f), '#e8e4d6', 84, 6); band(c, at(m.stall * f), at(m.caution * f), '#2f9040', 94, 9); band(c, at(m.caution * f), at(m.never * f), '#d8b020', 94, 9); { const a = at(m.never * f), [x, y] = spot(a, 100), [q, v] = spot(a, 72); c.strokeStyle = '#d83020'; c.lineWidth = 6; c.beginPath(); c.moveTo(x, y); c.lineTo(q, v); c.stroke(); }
    for (let v = lo; v <= hi; v += step) { const a = at(v), b = v % big === 0, [x, y] = spot(a, 89), [q, w] = spot(a, b ? 70 : v % (big / 2) === 0 ? 74 : 79); c.strokeStyle = INK; c.lineWidth = b ? 5 : 2.6; c.beginPath(); c.moveTo(x, y); c.lineTo(q, w); c.stroke(); if (b) { const [e, g] = spot(a, 53); word(c, String(v), e, g, v >= 100 ? 22 : 25); } }
    word(c, 'AIRSPEED', 0, -22, 13, { weight: 600 }); word(c, SPEED[u][1], 0, 26, 14, { weight: 600 }); age(c);
  },
  altitude: () => (c) => { ticks(c, 0, 360, 50, 5, { long: 20, short: 11, wide: 5 }); for (let i = 0; i < 10; i++) { const [x, y] = spot(i * 36, 60); word(c, String(i), x, y, 32); } word(c, '100 FT', 0, -30, 12, { weight: 600 }); word(c, 'ALT', -24, 6, 15); c.fillStyle = '#d8d2c0'; c.fillRect(24, -8, 38, 17); word(c, '29.92', 43, 1, 14, { color: '#101010' }); age(c); },
  climb: (s) => (c) => { const n = s.turbine ? 6 : 20, k = s.turbine ? 6 : 4; ticks(c, -90 - 172, -90 + 172, s.turbine ? 24 : 40, s.turbine ? 4 : 5, { long: 18, short: 10, wide: 5 }); const L = s.turbine ? [0, 2, 4, 6] : [0, 5, 10, 15, 20]; for (const v of L) for (const g of v ? [1, -1] : [1]) { const [x, y] = spot(-90 + (g * 172 * v) / n, 58); word(c, String(v), x, y, 26); } void k; word(c, 'UP', -30, -26, 13); word(c, 'DOWN', -28, 28, 13); word(c, s.turbine ? '1000 FT/MIN' : '100 FT/MIN', 22, 0, 11, { weight: 600 }); age(c); },
  horizon: () => (c) => { for (const a of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) { const [x, y] = spot(a, 99), [u, v] = spot(a, a % 30 === 0 ? 82 : 88); c.strokeStyle = INK; c.lineWidth = a % 30 === 0 ? 5 : 3; c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.stroke(); } },
  turn: () => (c) => {
    for (const a of [-22, 0, 22]) { const [x, y] = spot(a, 78); c.save(); c.translate(x, y - 2); c.rotate(a * RAD); c.fillStyle = INK; if (a) { c.beginPath(); c.moveTo(-9, -12); c.lineTo(0, -21); c.lineTo(9, -12); c.lineTo(9, 5); c.lineTo(-9, 5); c.fill(); } else c.fillRect(-7, -18, 14, 23); c.restore(); }
    // The curved glass tube for the ball.
    c.strokeStyle = '#cfc9a8'; c.lineWidth = 27; c.lineCap = 'round'; c.beginPath(); c.arc(0, -84, 137, 107 * RAD, 73 * RAD, true); c.stroke(); c.lineCap = 'butt'; c.strokeStyle = '#141414'; c.lineWidth = 3; for (const x of [-15, 15]) { c.beginPath(); c.moveTo(x, 36); c.lineTo(x, 68); c.stroke(); }
    word(c, 'L', -70, -46, 24); word(c, 'R', 70, -46, 24); word(c, '2 MIN TURN', 0, 84, 13, { weight: 600 }); age(c);
  },
  heading: () => (c) => { for (let a = 0; a < 360; a += 45) { const [x, y] = spot(a, 99), [u, v] = spot(a, 92); c.strokeStyle = '#e8762a'; c.lineWidth = a ? 4 : 8; c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.stroke(); } },
  beacon: () => (c) => { for (let a = 0; a < 360; a += 45) { const [x, y] = spot(a, 99), [u, v] = spot(a, 92); c.strokeStyle = INK; c.lineWidth = a ? 4 : 8; c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.stroke(); } },
  rpm: (s) => (c) => { if (s.turbine) { band(c, -140 + (280 * 50) / 110, -140 + (280 * 100) / 110, '#2f9040', 94, 9); ticks(c, -140, 140, 22, 2, { wide: 5 }); for (let i = 0; i <= 11; i += 1) if (i % 2 === 0) { const [x, y] = spot(-140 + (280 * i) / 11, 56); word(c, String(i * 10), x, y, 24); } word(c, '% RPM', 0, 36, 19); age(c); return; }
    const at = (v: number) => -135 + (270 * v) / 3500; band(c, at(s.redline * 0.8), at(s.redline), '#2f9040', 94, 9); { const [x, y] = spot(at(s.redline), 100), [u, v] = spot(at(s.redline), 72); c.strokeStyle = '#d83020'; c.lineWidth = 6; c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.stroke(); } ticks(c, -135, 135, 35, 5, { long: 19, wide: 5 }); for (let i = 0; i <= 7; i++) { const [x, y] = spot(-135 + (270 * i) / 7, 54); word(c, String(i * 5), x, y, 28); } word(c, 'RPM', 0, 40, 19); word(c, 'x 100', 0, 62, 14, { weight: 600 }); age(c); },
  rpm2: (s, f) => FACES.rpm(s, f),
  manifold: (s) => (c) => { if (s.turbine) { band(c, -140 + 280 * 0.3, -140 + 280 * 0.9, '#2f9040', 94, 9); ticks(c, -140, 140, 20, 2, { wide: 5 }); for (let i = 0; i <= 10; i += 2) { const [x, y] = spot(-140 + 28 * i, 55); word(c, String(i * 10), x, y, 24); } word(c, 'TORQUE', 0, 34, 17); word(c, '%', 0, 56, 17); age(c); return; }
    band(c, -140 + 280 * 0.24, -140 + 280 * 0.6, '#2f9040', 94, 9); ticks(c, -140, 140, 25, 5, { long: 19, wide: 5 }); [10, 15, 20, 25, 30, 35].forEach((v, i) => { const [x, y] = spot(-140 + 56 * i, 55); word(c, String(v), x, y, 26); }); word(c, 'MANIFOLD', 0, 34, 14); word(c, 'IN. HG', 0, 54, 14, { weight: 600 }); age(c); },
  torque2: (s, f) => FACES.manifold(s, f),
  oilPressure: small('OIL', 'PSI', ['0', '50', '100'], [-10, 38], [-34, 52]), oilTemp: small('OIL', '°F', ['75', '150', '225'], [-20, 40], [52]),
  fuelLeft: small('LEFT', 'FUEL', ['E', '½', 'F'], null, [-62]), fuelRight: small('RIGHT', 'FUEL', ['E', '½', 'F'], null, [-62]), amps: small('AMPS', '', ['-60', '0', '60'], null), carbTemp: small('CARB', 'AIR °C', ['-30', '5', '40'], null),
  suction: () => (c) => { ticks(c, -130, 130, 20, 5, { long: 24, wide: 7, thin: 4 }); [0, 2, 4, 6, 8].forEach((v, i) => { const [x, y] = spot(-130 + 65 * i, 48); word(c, String(v), x, y, 28); }); word(c, 'SUCTION', 0, 60, 20); age(c); },
  outside: () => (c) => { ticks(c, -130, 130, 16, 4, { long: 24, wide: 7, thin: 4 }); [-40, -20, 0, 20, 40].forEach((v, i) => { const [x, y] = spot(-130 + 65 * i, 46); word(c, String(v), x, y, 26); }); word(c, 'AIR °C', 0, 62, 20); age(c); },
  clock: () => (c) => { ticks(c, 0, 360, 60, 5, { long: 18, short: 8, wide: 6, thin: 2.5 }); for (let i = 1; i <= 12; i++) { const [x, y] = spot(i * 30, 60); word(c, String(i), x, y, 26); } word(c, '8 DAYS', 0, -26, 11, { weight: 600 }); age(c); },
  accel: () => (c) => { ticks(c, -150, 150, 24, 2, { wide: 6 }); for (let v = -2; v <= 8; v += 2) { const [x, y] = spot(-150 + (300 * (v + 3)) / 12, 54); word(c, String(v), x, y, 28); } word(c, 'G', 0, 40, 26); age(c); },
  alpha: () => (c) => { band(c, -150 + (300 * 23) / 35, 150, '#d83020', 94, 10); ticks(c, -150, 150, 35, 5, { wide: 6 }); for (let v = 0; v <= 30; v += 10) { const [x, y] = spot(-150 + (300 * (v + 5)) / 35, 54); word(c, String(v), x, y, 26); } word(c, 'AOA', 0, 40, 22); age(c); },
  exhaust: () => (c) => { band(c, -70, 100, '#2f9040', 92, 10); ticks(c, -140, 140, 20, 4, { long: 22, wide: 6, thin: 3 }); [0, 2, 4, 6, 8, 10].forEach((v, i) => { const [x, y] = spot(-140 + 56 * i, 50); word(c, String(v), x, y, 26); }); word(c, 'EGT', 0, 44, 24); age(c); }, exhaust2: (s, f) => FACES.exhaust(s, f),
  mach: () => (c) => { ticks(c, -140, 150, 26, 2, { wide: 6 }); for (let v = 2; v <= 14; v += 2) { const [x, y] = spot(-140 + (290 * (v - 2)) / 13, 54); word(c, (v / 10).toFixed(1).replace('0.', '.'), x, y, 24); } word(c, 'MACH', 0, 40, 20); age(c); },
};
/** Compass card for the gyro and the radio compass. */
const rose = (plain: boolean) => (c: C2) => {
  c.fillStyle = plain ? '#101114' : '#121317'; c.fillRect(-102, -102, 204, 204); for (let a = 0; a < 360; a += 5) { const b = a % 10 === 0, [x, y] = spot(a, 101), [u, v] = spot(a, b ? 84 : 92); c.strokeStyle = INK; c.lineWidth = b ? 4 : 2.4; c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.stroke(); }
  ['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'].forEach((t, i) => { const [x, y] = spot(i * 30, 66); word(c, t, x, y, /[NESW]/.test(t) ? 34 : 27, { turn: i * 30 }); }); age(c);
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
  private mat: MeshStandardMaterial;
  constructor(mats: { dark: Material; metal: Material; glass: Material }, glow = '#ffb070') {
    const c = new OffscreenCanvas(1024, 64), g = c.getContext('2d')!; g.fillStyle = '#0c0d0f'; g.fillRect(0, 0, 1024, 64); g.fillStyle = INK; g.strokeStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let a = 0; a < 360; a += 5) { const x = (((a + 360) % 360) / 360) * 1024, b = a % 10 === 0; g.lineWidth = b ? 4 : 2; for (const o of [0, 1024]) { g.beginPath(); g.moveTo(x + o, 64); g.lineTo(x + o, b ? 48 : 54); g.stroke(); } }
    ['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'].forEach((t, i) => { g.font = `700 ${/[NESW]/.test(t) ? 50 : 42}px Arial, "Liberation Sans", sans-serif`; for (const o of [0, 1024]) g.fillText(t, (i / 12) * 1024 + o, 25); });
    const map = new CanvasTexture(c as any); map.colorSpace = SRGBColorSpace; map.wrapS = 1000 as any; map.anisotropy = 4; this.mat = new MeshStandardMaterial({ map, emissiveMap: map, emissive: glow, emissiveIntensity: 0, roughness: 0.6 });
    const cyl = new CylinderGeometry(0.0285, 0.0285, 0.029, 40, 1, true), uv = cyl.attributes.uv; // letter for heading h must sit where the back of the card is at heading h
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i));
    this.card = new Mesh(cyl, this.mat); this.card.rotation.order = 'ZXY'; this.object.add(this.card);
    const k = new Kit(); k.ring('dark', [0, 0, 0.012], [[0.0275, -0.004], [0.0275, 0.021], [0.031, 0.024], [0.037, 0.021], [0.0385, 0.004], [0.037, -0.02], [0.028, -0.043], [0, -0.05]], 32); k.box('dark', 0, 0.047, 0, 0.02, 0.03, 0.02); k.box('dark', 0, 0.064, 0, 0.05, 0.006, 0.034); k.box('dark', 0, -0.0415, 0.006, 0.046, 0.013, 0.024); k.disc('metal', [-0.012, -0.0415, 0.0185], 0.003, 8); k.disc('metal', [0.012, -0.0415, 0.0185], 0.003, 8); k.box('white', 0, 0, 0.0335, 0.0011, 0.05, 0.0008);
    k.disc('glass', [0, 0, 0.034], 0.0275, 24, undefined, 0.004); const white = new MeshStandardMaterial({ color: '#e8e2d0', roughness: 0.6 }); this.object.add(k.build({ ...mats, white }));
  }
  update(heading: number, light: number, dt: number, sideways: number, surge: number): void {
    if (Number.isNaN(this.x)) this.x = heading; let e = heading - this.x; e -= 360 * Math.round(e / 360);
    this.v += (e * 5 - this.v * 1.5 + sideways * 22) * dt; this.x += this.v * dt; const t = this.tilt; for (const [i, a] of [[0, sideways], [2, surge]] as const) { t[i + 1] += ((clamp(a * 14, -16, 16) - t[i]) * 60 - t[i + 1] * 4) * dt; t[i] += t[i + 1] * dt; }
    this.card.rotation.set(t[2] * RAD, this.x * RAD, t[0] * RAD); this.mat.emissiveIntensity = light * 6;
  }
}

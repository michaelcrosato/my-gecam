import { DoubleSide, DynamicDrawUsage, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, MeshBasicNodeMaterial, PlaneGeometry, type Quaternion, type Texture, Vector3, Vector4 } from 'three/webgpu';
import * as TSL from 'three/tsl';

const { Fn, attribute, cameraPosition, cameraWorldMatrix, clamp, cos, cross, float, floor, fract, If, max, min, mix, mod, normalize, sin, smoothstep, texture, uniform, uniformArray, uv, varying, vec2, vec3, vec4 } = TSL as any;

/** A film strip inside the sheet of sprites, in pixels. */
export interface Strip { x: number; y: number; w: number; h: number; cols: number; frames: number; fps: number; loop: boolean }
export const STRIPS = ['wisp', 'curl', 'haze', 'puff', 'flame', 'tongue', 'blast', 'burst', 'ball'] as const;
export type StripName = (typeof STRIPS)[number];

/** What one kind of particle is like. Pairs are [least, most]; every particle takes its own value in between. Metres, seconds, cd/m2. */
export interface Recipe {
  /** Which film strip; none for drops, sparks and dots, which are drawn as short streaks of their own movement. */
  strip?: StripName;
  life: [number, number];
  /** Half height when born and when gone. */
  size: [number, number];
  grow?: [number, number];
  /** How much of what is behind it a puff hides at its thickest, 0..1. */
  cover: [number, number];
  color: [number, number, number];
  /** Share of its life it takes to appear, and from when on it fades. */
  fadeIn?: number;
  fadeOut?: number;
  /** Light of its own, cd/m2, and how fast it cools: 1 evenly, 3 at once. */
  glow?: number;
  cool?: number;
  /** Air resistance per second, upward push m/s2 (negative falls), share of the wind it takes, restlessness m/s2. */
  drag?: number;
  lift?: number;
  wind?: number;
  stir?: number;
  /** Turns per second at most, at random. */
  spin?: number;
  /** Stands on its foot and points up: flames. */
  upright?: boolean;
  /** Bounces off the floor with this share of its speed; without it, it dies there. Undefined: passes through. */
  bounce?: number;
  /** Shifts light and dark at random, 0..1. */
  vary?: number;
  /** Speed of the film strip. */
  play?: number;
}

const MAX = 4096, F = 20; // floats per particle on the card
/** Sine from a table: restlessness needs five for every puff in every step. */
const WAVE = Float32Array.from({ length: 1024 }, (_, i) => Math.sin((i / 1024) * 2 * Math.PI)), wave = (x: number) => WAVE[(x * 162.974662) & 1023];

/** Light of a flash on everything that floats, at once: the lit air itself needs several pictures to notice. */
export interface FlashLight { at: Vector3; candela: Vector3 }

/**
 * Everything soft that floats: one draw, sorted from far to near, lit by the traced light in the air. State lives in flat
 * arrays; a particle is an index that may move when others die.
 */
/** Where an eye was when it was drawn for last: sparks are streaks as they go past it. */
export interface Passing { last: Vector3; seen: boolean }
export class Sprites {
  readonly mesh: Mesh;
  n = 0;
  readonly flash: FlashLight = { at: new Vector3(0, -1e4, 0), candela: new Vector3() };
  private f: Float32Array[] = [];
  private buffer: InstancedInterleavedBuffer;
  private geometry: InstancedBufferGeometry;
  private key = new Uint16Array(MAX);
  private order = new Uint16Array(MAX);
  private bins = new Uint32Array(1025);
  private strips: Strip[];
  /** Width by height of each strip, for the card. */
  private wide: Float32Array;
  private uFlash: any;
  private uCandela: any;
  private uPixel = uniform(0.002);
  private readonly passing: Passing = { last: new Vector3(), seen: false };
  /** Flames are as good as invisible in sunlight, but not on tape, whose highlights are pressed together: this much brighter. */
  daylight = 1;
  /** Nothing that flares up is brighter than this, in cd/m2: for players who want no flashes. */
  most = Infinity;
  /** Drops what no longer fits instead of growing: the oldest puffs of a storm of them are not missed. */
  get full(): boolean { return this.n >= MAX - 8; }

  constructor(sheet: Texture, strips: Record<string, Strip>, size: [number, number]) {
    for (let i = 0; i < 27; i++) this.f.push(new Float32Array(MAX));
    this.strips = STRIPS.map((s) => strips[s]); this.wide = Float32Array.from(this.strips, (s) => s.w / s.h);
    const g = (this.geometry = new InstancedBufferGeometry()), quad = new PlaneGeometry(2, 2);
    g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('uv', quad.attributes.uv);
    this.buffer = new InstancedInterleavedBuffer(new Float32Array(MAX * F), F, 1);
    this.buffer.setUsage(DynamicDrawUsage);
    ['pA', 'pB', 'pC', 'pD', 'pE'].forEach((n, i) => g.setAttribute(n, new InterleavedBufferAttribute(this.buffer as any, 4, i * 4) as any));
    g.instanceCount = 1;
    this.mesh = new Mesh(g, this.material(sheet, size));
    this.mesh.name = 'fx sprites';
    this.mesh.frustumCulled = false; this.mesh.userData.rays = false; this.mesh.userData.solid = false;
    this.mesh.renderOrder = 10;
  }

  private material(sheet: Texture, [W, H]: [number, number]): MeshBasicNodeMaterial {
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, side: DoubleSide }) as any;
    this.uFlash = uniform(new Vector3()); this.uCandela = uniform(new Vector3());
    const cells = uniformArray(this.strips.map((s) => new Vector4(s.x / W, s.y / H, s.w / W, s.h / H)), 'vec4'), film = uniformArray(this.strips.map((s) => new Vector4(s.cols, s.frames, s.loop ? 1 : 0, 0)), 'vec4');
    const A = attribute('pA', 'vec4'), B = attribute('pB', 'vec4'), C = attribute('pC', 'vec4'), D = attribute('pD', 'vec4'), E = attribute('pE', 'vec4');
    // A place, half size | B streak (world) or 0, turn | C colour, cover | D frame, strip (-1 none), glow, half width / half height | E soft depth, upright, height of the ground, -
    const thin = varying(float(1), 'fxThin'), lit = varying(vec3(0), 'fxLit'), above = varying(float(1), 'fxAbove');
    m.positionNode = Fn(() => {
      const quad = attribute('position', 'vec3').xy.toVar(), centre = A.xyz.toVar(), to = cameraPosition.sub(centre).toVar(), dist = to.length().max(0.02).toVar(), p = vec3(0).toVar();
      const right = cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz, up = cameraWorldMatrix.mul(vec4(0, 1, 0, 0)).xyz;
      thin.assign(1);
      If(D.y.lessThan(-0.5), () => {
        // A drop or a spark: the way it went while the shutter was open, never thinner than the picture can hold.
        const long = B.xyz.length().max(1e-5), dir = B.xyz.div(long), side = normalize(cross(dir, to).add(vec3(1e-6, 0, 0))), least = dist.mul(this.uPixel).mul(0.55), w = max(A.w, least);
        thin.assign(A.w.div(w));
        p.assign(centre.sub(B.xyz.mul(0.5)).add(dir.mul(quad.y).mul(long.mul(0.5).add(w))).add(side.mul(quad.x).mul(w)));
      }).Else(() => {
        const c = cos(B.w), s = sin(B.w), q = vec2(quad.x.mul(D.w), quad.y.add(E.y)).mul(A.w), v = normalize(mix(up, vec3(0, 1, 0), E.y.mul(0.9)));
        p.assign(centre.add(right.mul(q.x.mul(c).sub(q.y.mul(s)))).add(v.mul(q.x.mul(s).add(q.y.mul(c)))));
      });
      // Big clouds sink into the ground softly instead of being cut off by it.
      above.assign(p.y.sub(E.z).div(A.w.mul(0.8).add(0.05)));
      // The layer fades everything out within 25 cm of a surface. Small things sit on surfaces: they are drawn a little nearer, at the same place in the picture.
      const pull = clamp(float(0.25).sub(E.x), 0, 0.25).div(dist).min(0.5);
      const f = this.uFlash.sub(centre), d2 = f.dot(f).add(0.1);
      lit.assign(this.uCandela.div(d2).mul(0.0796));
      return cameraPosition.add(p.sub(cameraPosition).mul(float(1).sub(pull)));
    })();
    const strip = D.y.max(0).toInt().toVarying('fxStrip').setInterpolation?.('flat') ?? D.y.max(0).toInt(), vD = varying(D, 'fxD'), vC = varying(C, 'fxC'), near = varying(smoothstep(0.1, 0.45, cameraPosition.sub(A.xyz).length()), 'fxNear');
    const texel = Fn(() => {
      const cell = cells.element(strip), fl = film.element(strip), n = fl.y, at = max(vD.x, 0), i = floor(at), j = mix(min(i.add(1), n.sub(1)), mod(i.add(1), n), fl.z), k = mix(min(i, n.sub(1)), mod(i, n), fl.z);
      const t = vec2(uv().x, float(1).sub(uv().y)).mul(0.985).add(0.0075), where = (f: any) => cell.xy.add(vec2(mod(f, fl.x), floor(f.div(fl.x))).add(t).mul(cell.zw));
      // The empty part of a cell is never quite empty after compression.
      return mix(texture(sheet, where(k)).level(0), texture(sheet, where(j)).level(0), fract(at)).rgb.sub(vec3(0.02, 0, 0.07)).max(0).mul(vec3(1.02, 1, 1.075));
    })().toVar();
    const plain = vD.y.lessThan(-0.5), q = uv().sub(0.5).mul(2), soft = float(1).sub(q.x.mul(q.x)).max(0).mul(smoothstep(1.0, 0.55, q.y.abs())).mul(1.35);
    const heat = texel.b.mul(texel.b), fire = vec3(1, heat.mul(0.42).add(0.36), heat.mul(heat).mul(0.42).add(0.055)).mul(heat.pow(1.25));
    // Inside a dense cloud light is thrown about many times: it looks more than twice as bright as one scattering makes it.
    const cover = plain.select(soft.mul(vC.a).mul(thin), clamp(texel.r.mul(vC.a), 0, 1).mul(smoothstep(0, 1, above))).mul(near), shade = plain.select(float(1), texel.g.mul(1.5).add(0.25).mul(mix(1.05, 2.4, clamp(vC.a.mul(1.8), 0, 1))));
    m.colorNode = vec4(vC.rgb.mul(shade), min(cover, 0.985));
    // A flash makes even the thinnest smoke white. Its rim must not end like cut paper.
    m.emissiveNode = plain.select(vC.rgb, fire).mul(vD.z).add(vC.rgb.mul(shade).mul(lit).mul(plain.select(float(1), smoothstep(0, 0.7, texel.r))));
    return m;
  }

  /**
   * Adds one particle. `x..z` where, `vx..vz` m/s, `scale` sizes everything, `rnd` seeded randomness, `floor` is what it falls
   * on, `dim` thins it, `color` and `wind` (share of what the recipe takes) replace the recipe's, `long` stretches its life.
   */
  add(r: Recipe, x: number, y: number, z: number, vx: number, vy: number, vz: number, scale: number, rnd: () => number, floor = -1e4, dim = 1, color: readonly number[] = r.color, wind = 1, long = 1): number {
    if (this.n >= MAX) return -1;
    const i = this.n++, f = this.f, pick = (p: [number, number]) => p[0] + (p[1] - p[0]) * rnd(), life = pick(r.life) * long, s = pick(r.size) * scale, strip = r.strip ? STRIPS.indexOf(r.strip) : -1, tone = 1 + (r.vary ?? 0) * (rnd() - 0.5);
    f[0][i] = x; f[1][i] = y; f[2][i] = z; f[3][i] = vx; f[4][i] = vy; f[5][i] = vz;
    f[6][i] = 0; f[7][i] = life; f[8][i] = s; f[9][i] = r.grow ? pick(r.grow) * scale : s;
    f[10][i] = r.upright ? 0 : rnd() * 6.283; f[11][i] = (r.spin ?? 0) * (rnd() - 0.5) * 12.566; f[12][i] = pick(r.cover) * dim;
    f[13][i] = color[0] * tone; f[14][i] = color[1] * tone; f[15][i] = color[2] * tone;
    f[16][i] = r.glow ?? 0; f[17][i] = r.cool ?? 1; f[18][i] = r.drag ?? 0; f[19][i] = r.lift ?? 0; f[20][i] = (r.wind ?? 0) * wind; f[21][i] = r.stir ?? 0;
    const st = strip < 0 ? null : this.strips[strip];
    f[22][i] = strip; f[23][i] = st ? (st.loop ? rnd() * st.frames : 0) : 0; f[24][i] = st ? (st.loop ? st.fps * (r.play ?? 1) : st.frames / life) : 0;
    f[25][i] = floor; f[26][i] = (r.bounce === undefined ? -1 : r.bounce) + (r.upright ? 8 : 0);
    // Fades are packed into the turn of drops, which have none.
    this.fade[i * 2] = r.fadeIn ?? 0.12; this.fade[i * 2 + 1] = r.fadeOut ?? 0.4;
    return i;
  }
  private fade = new Float32Array(MAX * 2);

  private drop(i: number): void {
    const j = --this.n;
    if (i !== j) { for (const a of this.f) a[i] = a[j]; this.fade[i * 2] = this.fade[j * 2]; this.fade[i * 2 + 1] = this.fade[j * 2 + 1]; }
  }

  /** Moves everything by one step. `wx, wz`: wind in m/s. */
  step(dt: number, time: number, wx: number, wz: number): void {
    const [px, py, pz, vx, vy, vz, age, life, , , rot, spin, , , , , , , drag, lift, wind, stir, , frame, fps, floor, bounce] = this.f;
    for (let i = this.n - 1; i >= 0; i--) {
      if ((age[i] += dt) >= life[i]) { this.drop(i); continue; }
      const k = Math.min(1, drag[i] * dt), w = wind[i];
      vx[i] += (wx * w - vx[i]) * k; vz[i] += (wz * w - vz[i]) * k; vy[i] += lift[i] * dt - vy[i] * k;
      const st = stir[i];
      if (st > 0) { const a = px[i] * 2.1 + time * 1.3, b = py[i] * 2.3 - time * 1.1, c = pz[i] * 1.9 + time * 0.9; vx[i] += (wave(b) + wave(c * 1.7)) * st * dt; vy[i] += wave(a + c) * st * 0.6 * dt; vz[i] += (wave(a) + wave(b * 1.6)) * st * dt; }
      px[i] += vx[i] * dt; py[i] += vy[i] * dt; pz[i] += vz[i] * dt;
      rot[i] += spin[i] * dt; frame[i] += fps[i] * dt;
      const q = bounce[i] >= 7 ? bounce[i] - 8 : bounce[i];
      if (q >= 0 && py[i] < floor[i] && vy[i] < 0) {
        if (q === 0 || vy[i] > -0.35) { this.drop(i); continue; }
        py[i] = floor[i] + 0.004; vy[i] *= -q; vx[i] *= 0.6; vz[i] *= 0.6; if ((age[i] += life[i] * 0.06) >= life[i]) this.drop(i); // or its glow would be no number
      }
    }
  }

  /** Writes what the card draws, far things first. `eye` looks along its -Z; `shutter` is how long the picture is exposed; `was`: where this eye was a picture ago, if there are several. */
  frame(eye: Vector3, turn: Quaternion, fovY: number, lines: number, shutter: number, dt: number, was: Passing = this.passing): void {
    const n = this.n, f = this.f, data = this.buffer.array as Float32Array, { key, order, bins } = this;
    const mx = (eye.x - was.last.x) / Math.max(dt, 1e-3), my = (eye.y - was.last.y) / Math.max(dt, 1e-3), mz = (eye.z - was.last.z) / Math.max(dt, 1e-3), jump = !was.seen || mx * mx + my * my + mz * mz > 40000, cx = jump ? 0 : mx, cy = jump ? 0 : my, cz = jump ? 0 : mz;
    was.last.copy(eye); was.seen = true;
    const d = look.set(0, 0, -1).applyQuaternion(turn), dx = d.x, dy = d.y, dz = d.z, ex = eye.x, ey = eye.y, ez = eye.z, fade = this.fade, wide = this.wide, daylight = this.daylight, most = this.most;
    const [px, py, pz, vx, vy, vz, age, life, from, to, rot, , cover, red, green, blue, glows, cool, , , , , kind, cell, , floor, bounce] = f;
    bins.fill(0);
    let m = 0;
    for (let i = 0; i < n; i++) {
      const z = (px[i] - ex) * dx + (py[i] - ey) * dy + (pz[i] - ez) * dz, s = to[i] > from[i] ? to[i] : from[i];
      if (z < -s) { key[i] = 65535; continue; }
      const b = z > 255 ? 0 : z <= 0 ? 1023 : 1023 - ((Math.sqrt(z) * 64) | 0);
      key[i] = b; bins[b + 1]++; m++;
    }
    for (let b = 1; b < 1025; b++) bins[b] += bins[b - 1];
    for (let i = 0; i < n; i++) if (key[i] !== 65535) order[bins[key[i]]++] = i;
    for (let k = 0; k < m; k++) {
      // Puffs grow fast at first and hardly at all in the end.
      const i = order[k], o = k * F, t = age[i] / life[i], size = from[i] + (to[i] - from[i]) * t * (2.986 + t * (1.4315 * t - 3.4175)), a = fade[i * 2], b = fade[i * 2 + 1], strip = kind[i], up = bounce[i] >= 7 ? 1 : 0;
      let show = t < a ? t / a : 1; if (t > b) show *= 1 - (t - b) / (1 - b);
      data[o] = px[i]; data[o + 1] = py[i]; data[o + 2] = pz[i]; data[o + 3] = size;
      let glow = glows[i]; if (glow > 0) glow *= (1 - t) ** cool[i] * (up ? daylight : 1);
      if (strip < 0) {
        const x = (vx[i] - cx) * shutter, y = (vy[i] - cy) * shutter, z = (vz[i] - cz) * shutter; data[o + 4] = x; data[o + 5] = y; data[o + 6] = z;
        // A spark is a bright speck, not a bright line: it spends only a moment of the exposure at each point of its way.
        if (glow > 0) glow = Math.min(most, glow * (size * 2) / (size * 2 + Math.sqrt(x * x + y * y + z * z)));
      } else { data[o + 4] = data[o + 5] = data[o + 6] = 0; if (!up && glow > most) glow = most; }
      data[o + 7] = rot[i];
      data[o + 8] = red[i]; data[o + 9] = green[i]; data[o + 10] = blue[i]; data[o + 11] = show > 0 ? cover[i] * show : 0;
      data[o + 12] = cell[i]; data[o + 13] = strip; data[o + 14] = glow; data[o + 15] = strip < 0 ? 1 : wide[strip];
      data[o + 16] = size > 0.357 ? 0.25 : size * 0.7; data[o + 17] = up; data[o + 18] = up ? -1e4 : floor[i];
    }
    // One invisible speck keeps the shader ready.
    if (!m) { data.fill(0, 0, F); data[1] = -1e4; data[13] = -1; }
    this.geometry.instanceCount = Math.max(1, m);
    (this.buffer as any).clearUpdateRanges(); (this.buffer as any).addUpdateRange(0, Math.max(1, m) * F); this.buffer.needsUpdate = true;
    this.uFlash.value.copy(this.flash.at); this.uCandela.value.copy(this.flash.candela);
    this.uPixel.value = (2 * Math.tan(fovY / 2)) / lines;
  }
  /** Where particle `i` is; for effects that follow one of their own sparks. */
  place(i: number, out: Vector3): Vector3 { return out.set(this.f[0][i], this.f[1][i], this.f[2][i]); }
  clear(): void { this.n = 0; }
}
const look = new Vector3();

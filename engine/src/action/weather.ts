import { DataTexture, DoubleSide, FloatType, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, NearestFilter, PlaneGeometry, type Quaternion, RedFormat, RepeatWrapping, Vector2, Vector3 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { FlashLight } from './sprites.ts';

const { Fn, attribute, cameraPosition, cameraWorldMatrix, cross, float, floor, fract, If, instanceIndex, max, mix, mod, normalize, sin, smoothstep, texture, uniform, uv, varying, vec2, vec3, vec4 } = TSL as any;
const N = 68, CELL = 0.6, SPAN = N * CELL; // open-sky map: 68 x 68 columns of 60 cm round the camera, as far as its farthest drop: 19 m ahead. A smaller one repeats, and lets it rain under a roof out there
const NEAR = 20, MOST = 1200; // so many columns each way are asked for at once when it begins or the camera is somewhere else; the others follow, no more than so many in a step
const DROPS = 4000, SPLASHES = 520, FAR = 1e4;
const wrap = (i: number) => ((i % N) + N) % N;

/** What the weather needs to know of the world. */
export interface Outside { top(x: number, z: number): number; /** Another number whenever something solid has been built or taken away. */ built?(): number }

/**
 * Falling rain and snow round the camera, with splashes where it lands. Every drop is worked out on the graphics card from its
 * number and the clock; the processor only keeps a small map of how high the first roof or floor is in each column, so that it
 * stays dry indoors, under trees and under bridges.
 */
export class Falling {
  readonly drops: Mesh;
  readonly splashes: Mesh;
  /** Rain or snow, 0..1, eased. */
  amount = 0;
  /** Edges of roofs above the camera's surroundings from which water runs, for drips. */
  readonly eaves: Vector3[] = [];
  private world: Outside;
  private top = new Float32Array(N * N).fill(FAR);
  private map = new DataTexture(this.top, N, N, RedFormat, FloatType);
  private owner = new Int32Array(N * N * 2).fill(2 ** 30);
  private cursor = 0;
  /** What `built` said last, how many columns are still to be asked again since, and which was the last: it goes round and round, or where somebody builds and builds the same ones would never have their turn. */
  private known = 0; private stale = 0; private again = 0;
  /** The column the camera stands in, and whether all round it are known: then there is nothing to look for until it stands in another one. */
  private readonly mid = new Vector2(1e9, 0); private whole = false;
  private started = false;
  private centre = new Vector2(1e9, 0);
  private u = { off: uniform(new Vector3()), vel: uniform(new Vector3()), cam: uniform(new Vector3()), move: uniform(new Vector3()), ahead: uniform(new Vector3()), amount: uniform(0), snow: uniform(0), pixel: uniform(0.002), shutter: uniform(1 / 60), time: uniform(0), flash: uniform(new Vector3()), candela: uniform(new Vector3()), box: uniform(new Vector3()), axis: uniform(new Vector3(1, 0, 0)), shelter: uniform(0) };
  private off = new Vector3();
  private last = new Vector3();
  private seen = false;

  constructor(world: Outside) {
    this.world = world;
    this.map.magFilter = this.map.minFilter = NearestFilter; this.map.wrapS = this.map.wrapT = RepeatWrapping; this.map.generateMipmaps = false; this.map.needsUpdate = true;
    this.drops = this.make('fx rain', DROPS, this.dropMaterial());
    this.splashes = this.make('fx splashes', SPLASHES, this.splashMaterial());
  }
  private make(name: string, count: number, material: MeshBasicNodeMaterial): Mesh {
    const g = new InstancedBufferGeometry(), quad = new PlaneGeometry(2, 2);
    g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('uv', quad.attributes.uv); g.instanceCount = count;
    const m = new Mesh(g, material);
    m.name = name; m.frustumCulled = false; m.userData.rays = false; m.userData.solid = false; m.renderOrder = 5;
    return m;
  }

  private rand(k: number): any { return fract(sin(float(instanceIndex).add(1).mul(12.9898 + k * 7.13).add(k * 3.7)).mul(43758.5453)); }
  /** Height of the first thing under the sky above a point; the highest of the neighbours, so that nothing falls through walls. */
  private roof(p: any, near = 0.22): any { const at = (x: number, z: number) => texture(this.map, p.xz.add(vec2(x, z)).div(SPAN)).level(0).r; return near ? max(max(at(near, near), at(-near, near)), max(at(near, -near), at(-near, -near))) : at(0, 0); }
  /** Is a point inside the car that carries the camera? */
  private dry(p: any): any { const u = this.u, d = p.sub(u.cam), a = d.dot(u.axis), s = d.xz.dot(vec2(u.axis.z.negate(), u.axis.x)); return u.shelter.greaterThan(0.5).and(a.abs().lessThan(u.box.x)).and(s.abs().lessThan(u.box.z)).and(d.y.lessThan(u.box.y)); }

  private dropMaterial(): MeshBasicNodeMaterial {
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, side: DoubleSide }) as any, u = this.u;
    const show = varying(float(0), 'rainShow'), lit = varying(vec3(0), 'rainLit');
    m.positionNode = Fn(() => {
      const quad = attribute('position', 'vec3').xy, a = this.rand(1), b = this.rand(2), c = this.rand(3), e = this.rand(4), far = float(instanceIndex).greaterThan(DROPS * 0.36);
      // Two boxes that travel with the camera: a dense one close by and a wide one behind it. Places are fixed to the world.
      const box = far.select(vec3(22, 13, 22), vec3(7, 5, 7)).toVar(), pace = floor(e.mul(3)).sub(1).mul(0.16).add(1), mid = u.cam.add(u.ahead.mul(box.x.mul(0.36))).toVar();
      const speed = u.vel.mul(pace), p = mod(vec3(a, b, c).mul(box).add(u.off.mul(vec3(1, pace, 1))).sub(mid).add(box.mul(0.5)), box).sub(box.mul(0.5)).add(mid).toVar();
      const wobble = u.snow.mul(0.16); p.addAssign(vec3(sin(u.time.mul(b.mul(1.5).add(0.9)).add(a.mul(40))), 0, sin(u.time.mul(c.mul(1.4).add(0.8)).add(b.mul(50)))).mul(wobble));
      const to = cameraPosition.sub(p).toVar(), dist = to.length().max(0.05).toVar();
      // As long as it falls while the shutter is open, seen from a camera that moves too.
      const streak = speed.sub(u.move).mul(u.shutter).toVar(), long = streak.length().max(1e-4), dir = streak.div(long), side = normalize(cross(dir, to).add(vec3(1e-6, 0, 0)));
      const wide = mix(e.mul(0.0005).add(0.0006), a.mul(0.0026).add(0.0018), u.snow), w = max(wide, dist.mul(u.pixel).mul(0.5)).toVar();
      const open = p.y.greaterThan(this.roof(p)).and(this.dry(p).not()).and(this.rand(5).lessThan(u.amount));
      const edge = float(1).sub(smoothstep(box.x.mul(0.38), box.x.mul(0.5), p.sub(mid).xz.length()));
      show.assign(open.select(wide.div(w).mul(edge).mul(smoothstep(mix(0.18, 0.6, u.snow), mix(0.7, 2, u.snow), dist)), float(0)));
      const f = u.flash.sub(p); lit.assign(u.candela.div(f.dot(f).add(0.05)).mul(0.32));
      const at = p.sub(streak.mul(0.5)).add(dir.mul(quad.y).mul(long.mul(0.5).add(w))).add(side.mul(quad.x).mul(w));
      return open.select(at, vec3(0, -FAR, 0));
    })();
    const q = uv().sub(0.5).mul(2), soft = float(1).sub(q.x.mul(q.x)).max(0).mul(smoothstep(1, 0.4, q.y.abs()));
    // Water throws light on, towards whoever looks at the lamp: bright near lamps, almost nothing elsewhere. Snow is simply white.
    m.colorNode = vec4(mix(vec3(5.2), vec3(2.7), u.snow), soft.mul(show).mul(mix(0.17, 0.95, u.snow)));
    m.emissiveNode = lit.mul(mix(3, 0.8, u.snow));
    return m;
  }

  private splashMaterial(): MeshBasicNodeMaterial {
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, side: DoubleSide }) as any, u = this.u, show = varying(float(0), 'splashShow'), lit = varying(vec3(0), 'splashLit'), age = varying(float(0), 'splashAge');
    m.positionNode = Fn(() => {
      const quad = attribute('position', 'vec3').xy, k = this.rand(1), clock = u.time.mul(k.mul(2.5).add(4.5)).add(k.mul(71)), n = floor(clock), t = fract(clock).toVar();
      const h = (i: number) => fract(sin(n.mul(78.233 + i).add(float(instanceIndex).mul(12.9898 + i * 3.1))).mul(43758.5453)), span = float(11), mid = u.cam.add(u.ahead.mul(3.6));
      const xz = mod(vec2(h(1), h(2)).mul(span).sub(mid.xz).add(span.mul(0.5)), vec2(span, span)).sub(span.mul(0.5)).add(mid.xz), y = this.roof(vec3(xz.x, 0, xz.y), 0).toVar();
      const p = vec3(xz.x, y, xz.y).toVar(), to = cameraPosition.sub(p), dist = to.length().toVar(), right = cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz, size = mix(0.012, 0.034, t).mul(h(3).mul(0.8).add(0.6)).max(dist.mul(u.pixel).mul(0.8));
      const open = y.greaterThan(-FAR + 1).and(y.lessThan(u.cam.y.add(1.5))).and(this.dry(p).not()).and(this.rand(5).lessThan(u.amount.mul(float(1).sub(u.snow))));
      age.assign(t); show.assign(open.select(float(1).sub(t).mul(smoothstep(11, 5, dist)), float(0)));
      const f = u.flash.sub(p); lit.assign(u.candela.div(f.dot(f).add(0.05)).mul(0.1));
      const at = p.add(right.mul(quad.x).mul(size)).add(vec3(0, 1, 0).mul(quad.y.add(1).mul(size).mul(0.62)));
      const pull = float(0.24).div(dist).min(0.5); // drawn nearer, at the same place in the picture: see sprites.ts
      return open.select(cameraPosition.add(at.sub(cameraPosition).mul(float(1).sub(pull))), vec3(0, -FAR, 0));
    })();
    // A little crown: two arms that open, and a dot.
    const q = uv().sub(0.5).mul(2), y = uv().y, arm = smoothstep(0.3, 0.0, q.x.abs().sub(mix(0.12, 0.62, age).mul(y.mul(0.8).add(0.35))).abs()), dot = smoothstep(0.3, 0, vec2(q.x, y.sub(mix(0.2, 0.8, age))).length());
    m.colorNode = vec4(vec3(2.4), max(arm.mul(float(1).sub(y)), dot).mul(show).mul(0.42));
    m.emissiveNode = lit;
    return m;
  }

  private look(i: number): void { const o = this.owner; this.top[i] = this.world.top((o[i * 2] + 0.5) * CELL, (o[i * 2 + 1] + 0.5) * CELL); }
  /** Keeps the map of roofs round the camera: only columns that come into reach are asked for, some per step. */
  private survey(cam: Vector3, budget: number, anew: boolean): void {
    const cx = Math.floor(cam.x / CELL), cz = Math.floor(cam.z / CELL), h = N >> 1, o = this.owner;
    const built = this.world.built?.() ?? 0; if (built !== this.known) { this.known = built; if (this.started) this.stale = N * N; }
    let left = anew ? 0 : budget, changed = anew; if (anew) { this.stale = 0; this.top.fill(FAR); o.fill(2 ** 30); for (let x = cx - NEAR; x < cx + NEAR; x++) for (let z = cz - NEAR; z < cz + NEAR; z++) { const i = wrap(x) + N * wrap(z); o[i * 2] = x; o[i * 2 + 1] = z; this.look(i); } }
    if (anew || cx !== this.mid.x || cz !== this.mid.y) { this.whole = false; this.mid.set(cx, cz); }
    if (!this.whole) { let k = 0; for (; k < N * N && left > 0; k++) {
      const i = this.cursor; this.cursor = (this.cursor + 1) % (N * N);
      const gx = i % N, gz = (i - gx) / N, wx = cx + (wrap(gx - cx + h) - h), wz = cz + (wrap(gz - cz + h) - h);
      if (o[i * 2] === wx && o[i * 2 + 1] === wz) continue;
      o[i * 2] = wx; o[i * 2 + 1] = wz; this.look(i); left--; changed = true;
    } this.whole = k === N * N; }
    for (let n = Math.min(this.stale, 120, left); n > 0; n--) { this.stale--; this.again = (this.again + 1) % (N * N); this.look(this.again); changed = true; } // a roof has come or gone: whoever stands still is told as well, a few columns in each step
    if (changed) this.map.needsUpdate = true;
  }
  /** Is this point under the open sky? */
  open(x: number, y: number, z: number): boolean { const i = wrap(Math.floor(x / CELL)) + N * wrap(Math.floor(z / CELL)); return this.top[i] < y; }
  private findEaves(cam: Vector3): void {
    this.eaves.length = 0;
    const cx = Math.floor(cam.x / CELL), cz = Math.floor(cam.z / CELL);
    for (let r = 1; r < 16 && this.eaves.length < 40; r++) for (let a = -r; a <= r; a++) for (const [dx, dz] of [[a, -r], [a, r], [-r, a], [r, a]]) {
      const x = cx + dx, z = cz + dz, here = this.top[wrap(x) + N * wrap(z)];
      if (here > FAR - 1 || here < cam.y - 0.5 || here > cam.y + 9) continue;
      for (const [ex, ez] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (this.top[wrap(x + ex) + N * wrap(z + ez)] < here - 1.7) this.eaves.push(new Vector3((x + 0.5 + ex * 0.62) * CELL, here - 0.06, (z + 0.5 + ez * 0.62) * CELL));
    }
  }
  private eaveTimer = 0;

  /** `falling` 0..1 from the sky, `snow`, wind in m/s; `cam` where the camera is. */
  step(dt: number, falling: number, snow: boolean, wx: number, wz: number, cam: Vector3): void {
    this.amount += (falling - this.amount) * Math.min(1, dt * 2);
    if (this.amount < 0.004 && falling === 0) this.amount = 0;
    if (!this.amount) return;
    const far = Math.hypot(cam.x - this.centre.x, cam.z - this.centre.y);
    this.survey(cam, MOST, !this.started || far > NEAR * CELL);
    this.started = true; this.centre.set(cam.x, cam.z);
    if ((this.eaveTimer -= dt) <= 0) { this.eaveTimer = 1; if (!snow) this.findEaves(cam); }
    const u = this.u, v = u.vel.value as Vector3;
    v.set(wx * 0.55, snow ? -1.2 : -8.2, wz * 0.55);
    // Both boxes repeat evenly in a common multiple of their sizes, so the clock can run for hours.
    this.off.addScaledVector(v, dt);
    for (const [k, l] of [['x', 154], ['y', 65 * 25], ['z', 154]] as const) this.off[k] %= l;
    u.off.value.copy(this.off); u.snow.value = snow ? 1 : 0; u.amount.value = Math.min(1, this.amount * 1.15);
  }

  frame(eye: Vector3, turn: Quaternion, fovY: number, lines: number, shutter: number, dt: number, time: number, flash: FlashLight, shelter: { axis: Vector3; half: Vector3 } | null): void {
    const on = this.amount > 0, u = this.u;
    this.drops.visible = on; this.splashes.visible = on && !u.snow.value;
    if (!on) { this.seen = false; return; }
    const move = u.move.value as Vector3; move.subVectors(eye, this.last).divideScalar(Math.max(dt, 1e-3)); if (!this.seen || move.lengthSq() > 40000) move.set(0, 0, 0);
    this.last.copy(eye); this.seen = true;
    u.cam.value.copy(eye); (u.ahead.value as Vector3).set(0, 0, -1).applyQuaternion(turn).setY(0).normalize();
    u.pixel.value = (2 * Math.tan(fovY / 2)) / lines; u.shutter.value = shutter; u.time.value = time % 4096; u.flash.value.copy(flash.at); u.candela.value.copy(flash.candela);
    u.shelter.value = shelter ? 1 : 0; if (shelter) { u.axis.value.copy(shelter.axis); u.box.value.copy(shelter.half); }
  }
}
void If;

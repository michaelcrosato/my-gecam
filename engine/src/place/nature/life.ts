import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardNodeMaterial, type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Game } from '../../contract.ts';
import { camOf, mayBeSeen, nearestEye, playersOf } from '../../core/seats.ts';
import type { Palette } from './palette.ts';
import { LEAVES } from './plants.ts';
import { drops, presence } from './presence.ts';

const { attribute, positionGeometry, positionLocal, texture, uniform, uv, vec3, vec4, sin, int, abs } = TSL as any;
const m4 = new Matrix4(), q = new Quaternion(), s = new Vector3(), p = new Vector3(), axis = new Vector3(), UP = new Vector3(0, 1, 0), WIDE = 9, HIGH = 6;
interface Bird { at: Vector3; v: Vector3; phase: number; wait: number }

/** Small movements that make a wood alive: leaves that come down, birds that go up when somebody runs. */
export class Life {
  readonly object = new Group();
  private g: Game;
  private o: { leaves: Palette; falling: number; kinds: readonly string[]; trees: readonly { position: Vector3; radius: number }[]; /** The place they belong to. */ home: Object3D };
  private drift: InstancedMesh | null = null;
  private leaf: { at: Vector3; spin: Vector3; angle: number; rate: number; size: number; phase: number; /** Which copy of the box it is in, and whether there is a roof over it. */ box: number; roof: boolean }[] = [];
  private turn = 0;
  private flock: InstancedMesh | null = null;
  private birds: Bird[] = [];
  private flap = uniform(0);
  private clock = 0;
  private ran = 0;
  private rest = 25;

  constructor(g: Game, o: Life['o']) { this.g = g; this.o = o; this.object.name = 'life'; o.home.add(this.object); }

  ready(): void {
    const r = this.g.rng.fork('life'), n = Math.round(70 * this.o.falling);
    if (n > 2) {
      const geo = new BufferGeometry(), cells = new Float32Array(n * 2), sheet = this.o.leaves;
      geo.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, 0, -0.5, 0.5, 0.06, -0.5, 0.5, 0, 0.5, -0.5, 0.06, 0.5]), 3)); geo.setAttribute('normal', new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3)); geo.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)); geo.setIndex([0, 2, 1, 0, 3, 2]);
      for (let i = 0; i < n; i++) { const [first, many] = LEAVES[r.pick(this.o.kinds)], c = first + r.int(0, many - 1); cells.set([(c % 8) / 8, Math.floor(c / 8) / 8], i * 2); this.leaf.push({ at: new Vector3(r.range(-9, 9), r.range(-3, 8), r.range(-9, 9)), spin: new Vector3(r.range(-1, 1), r.range(-0.4, 0.4), r.range(-1, 1)).normalize(), angle: r.range(0, 6), rate: r.range(1.5, 5), size: r.range(0.05, 0.1), box: NaN, roof: false, phase: r.range(0, 6.28) }); }
      geo.setAttribute('cell', new InstancedBufferAttribute(cells, 2));
      const m = new MeshStandardNodeMaterial({ side: 2, roughness: 0.7, alphaTest: 0.4 }), c = texture(sheet.color, attribute('cell', 'vec2').add(uv().mul(0.121)).add(0.002)).depth(int(sheet.layer('leaf_atlas')));
      m.colorNode = vec4(c.rgb.mul(0.9), 1); m.opacityNode = c.a; m.userData.surface = { thin: 0.5 };
      this.drift = this.mesh(new InstancedMesh(geo, m, n));
    }
    // A wood pigeon, 78 cm from tip to tip: spindle, tail, wings in two pieces with the white bar that flashes as it goes up.
    const wing = new BufferGeometry(), P: number[] = [], N: number[] = [], T: number[] = [], I: number[] = [], vert = (x: number, y: number, z: number, nx: number, ny: number, nz: number, tone: number) => (P.push(x, y, z), N.push(nx, ny, nz), T.push(tone), P.length / 3 - 1), b = new MeshStandardNodeMaterial({ side: 2, roughness: 0.85 }), ph = attribute('phase', 'float');
    const rings = [[-0.21, 0.004, 0.13], [-0.17, 0.034, 0.10], [-0.05, 0.066, 0.13], [0.08, 0.055, 0.10], [0.2, 0.02, 0.07]]; // z (head first), radius, how pale
    rings.forEach(([z, R, tone], j) => { for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.2832; vert(Math.cos(a) * R, Math.sin(a) * R, z, Math.cos(a), Math.sin(a), 0, tone); if (j) { const k = j * 6 + i, l = j * 6 + ((i + 1) % 6); I.push(k - 6, l - 6, l, k - 6, l, k); } } });
    const flat = (q: number[][]) => { const f = q.map(([x, z, tone]) => vert(x, 0.012, z, 0, 1, 0, tone)); for (let i = 1; i + 1 < f.length; i++) I.push(f[0], f[i], f[i + 1]); };
    flat([[-0.02, 0.17, 0.12], [0.02, 0.17, 0.12], [0.065, 0.33, 0.04], [-0.065, 0.33, 0.04]]);
    for (const e of [-1, 1]) { flat([[0.04 * e, -0.1, 0.09], [0.19 * e, -0.13, 0.09], [0.19 * e, 0.05, 0.07], [0.04 * e, 0.08, 0.08]]); flat([[0.18 * e, -0.13, 0.55], [0.215 * e, -0.12, 0.55], [0.215 * e, 0.0, 0.4], [0.18 * e, 0.0, 0.4]]); flat([[0.22 * e, -0.12, 0.1], [0.39 * e, -0.02, 0.05], [0.37 * e, 0.03, 0.05], [0.22 * e, 0.045, 0.1]]); }
    wing.setAttribute('position', new BufferAttribute(Float32Array.from(P), 3)); wing.setAttribute('normal', new BufferAttribute(Float32Array.from(N), 3)); wing.setAttribute('tone', new BufferAttribute(Float32Array.from(T), 1)); wing.setAttribute('uv', new BufferAttribute(new Float32Array((P.length / 3) * 2), 2)); wing.setIndex(I);
    wing.setAttribute('phase', new InstancedBufferAttribute(Float32Array.from({ length: 24 }, () => r.range(0, 6.28)), 1));
    const beat = (t: any) => vec3(0, sin(t.mul(46).add(ph).sub(abs(positionGeometry.x).mul(3.5))).add(0.15).mul(abs(positionGeometry.x).sub(0.06).max(0)).mul(1.15), 0); // added to where the instance has put it
    b.positionNode = positionLocal.add(beat(this.flap)); // where it was a picture ago comes from the instances; reading it here would give the bare shape
    b.colorNode = vec4(vec3(0.95, 1, 1.06).mul(attribute('tone', 'float')), 1); b.color = new Color(0.17, 0.18, 0.19);
    this.flock = this.mesh(new InstancedMesh(wing, b, 24));
    for (let i = 0; i < 24; i++) this.flock.setMatrixAt(i, m4.makeScale(0, 0, 0)); // always drawn, so its shader is ready when they fly
  }
  private mesh(im: InstancedMesh): InstancedMesh { im.instanceMatrix.setUsage(DynamicDrawUsage); im.frustumCulled = false; im.userData.rays = false; im.userData.solid = false; this.object.add(im); return im; }

  /** They flee from `from`: the nearest lens. */
  scare(at: Vector3, from: Vector3 = nearestEye(this.g, at).eye.position): void {
    if (!this.flock || this.birds.length) return;
    const r = this.g.rng, away = p.copy(at).sub(from).setY(0).normalize().clone(), n = r.int(7, 18), cross = new Vector3(-away.z, 0, away.x).multiplyScalar(r.chance(0.5) ? 1 : -1); // they break out of the undergrowth and cross the picture
    for (let i = 0; i < n; i++) this.birds.push({ at: at.clone().add(new Vector3(r.range(-3, 3), r.range(0.6, 5.5), r.range(-3, 3))), v: away.clone().multiplyScalar(r.range(1.5, 4.5)).addScaledVector(cross, r.range(3.5, 7.5)).add(new Vector3(r.range(-1.2, 1.2), r.range(1.6, 4.2), r.range(-1.2, 1.2))), phase: r.range(0, 6.28), wait: r.next() * 0.7 });
    this.sound('birds_take_off', at) || this.sound('wings', at);
  }
  /** Plays a library sound if there is one of that name; a wood without sound still works. */
  private sound(id: string, at: Vector3): boolean { const items = (this.g as any).assets?.source?.items; if (!items?.[id] || !(this.g as any).assets.has(id)) return false; this.g.sound.play(id, { at: [at.x, at.y + 7, at.z] }); return true; }

  step(dt: number): void {
    this.clock += dt;
    this.rest -= dt;
    const runs = playersOf(this.g).find((p) => p.speed > 3.6); this.ran = runs ? this.ran + dt : 0;
    if (this.ran > 1.4 && this.rest < 0 && this.g.rng.chance(dt * 0.35)) {
      const cam = camOf(this.g, runs), c = cam.position, look = new Vector3(0, 0, -1).applyQuaternion(cam.quaternion), t = this.o.trees.filter((x) => { const dx = x.position.x - c.x, dz = x.position.z - c.z, d = Math.hypot(dx, dz); return d > 9 && d < 24 && (dx * look.x + dz * look.z) / d > 0.55; });
      if (t.length) { this.rest = this.g.rng.range(50, 130); this.scare(this.g.rng.pick(t).position, c); }
    }
    for (const b of this.birds) { if ((b.wait -= dt) > 0) continue; b.at.addScaledVector(b.v, dt); b.v.y += (2.2 - b.v.y) * dt * 0.6; b.v.x += Math.sin(this.clock * 2 + b.phase) * dt * 3; b.v.z += Math.cos(this.clock * 1.7 + b.phase) * dt * 3; }
    // Far off they are gone, but not while somebody may be looking after them.
    if (this.birds.length && this.birds.every((b) => { const { far } = nearestEye(this.g, b.at); return b.wait <= 0 && far > 85 && (far > 240 || !mayBeSeen(this.g, b.at, { seen: false })); })) { this.birds.length = 0; if (this.flock) { for (let i = 0; i < 24; i++) this.flock.setMatrixAt(i, m4.makeScale(0, 0, 0)); this.flock.instanceMatrix.needsUpdate = true; } }
    if (this.drift) {
      const w = this.g.sky.wind, a = (w.heading * Math.PI) / 180, sx = Math.sin(a) * w.speed * 0.22, sz = -Math.cos(a) * w.speed * 0.22;
      for (const l of this.leaf) { l.angle += l.rate * dt; const k = this.clock * 1.6 + l.phase; l.at.x += (sx + Math.sin(k) * 0.55) * dt; l.at.z += (sz + Math.cos(k * 0.8) * 0.55) * dt; l.at.y -= (0.75 + 0.35 * Math.sin(k * 1.3)) * dt; }
    }
  }
  /**
   * The leaves live in a box that travels with the camera, so there are always some in the picture.
   * None falls indoors: each is asked now and then, and whenever it changes to the other side of the box, whether there is a roof above it.
   */
  round(c: Vector3): void {
    if (!this.drift) return; const turns = (v: number, o: number, r: number) => Math.floor((v - o + r) / (2 * r));
    this.leaf.forEach((l, i) => {
      const a = turns(l.at.x, c.x, WIDE), b = turns(l.at.y, c.y + 2, HIGH), d = turns(l.at.z, c.z, WIDE), box = a * 1e6 + b * 1e3 + d; p.set(l.at.x - a * 2 * WIDE, l.at.y - b * 2 * HIGH, l.at.z - d * 2 * WIDE);
      if (box !== l.box || i % 12 === this.turn) { l.box = box; l.roof = !!this.g.world.ray(p, UP, 14, { people: false }); }
      this.drift!.setMatrixAt(i, m4.compose(p, q.setFromAxisAngle(l.spin, l.angle), s.setScalar(l.roof ? 0 : l.size)));
    });
    this.drift.instanceMatrix.needsUpdate = true;
  }
  frame(): void {
    this.flap.value = this.clock;
    if (this.drift) {
      this.turn = (this.turn + 1) % 12; this.round(this.g.cam.position);
    }
    if (this.flock && this.birds.length) {
      for (let i = 0; i < 24; i++) { const b = this.birds[i]; if (!b || b.wait > 0) { this.flock.setMatrixAt(i, m4.makeScale(0, 0, 0)); continue; } q.setFromAxisAngle(axis.set(0, 1, 0), Math.atan2(-b.v.x, -b.v.z)); this.flock.setMatrixAt(i, m4.compose(b.at, q, s.setScalar(1.3))); }
      this.flock.instanceMatrix.needsUpdate = true;
    }
  }
  end(): void { this.drift?.geometry.dispose(); this.flock?.geometry.dispose(); this.drift = this.flock = null; if (presence(this.o.home) === 'gone') drops(this.g, new Group().add(...this.object.children)); /* as with plants (Flora.end) */ this.object.clear(); this.object.removeFromParent(); }
}

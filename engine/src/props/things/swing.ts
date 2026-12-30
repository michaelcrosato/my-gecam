import { type BufferGeometry, Matrix4, Mesh, type MeshStandardMaterial, type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Game } from '../../contract.ts';
import type { V3 } from '../../place/buildings/mesh.ts';
import type { Craft } from '../craft.ts';
import { Cord, placeOf, topOf } from './cord.ts';
import { DOWN, fist, FRONT, type Thing, type Things, UP } from './kinds.ts';

const PIECES = 30, LONG = 2.55, /** Radians the hands are ahead of the rope. */ AHEAD = 1.2, A = new Vector3(), B = new Vector3(), H = new Vector3(), u = new Vector3(), down = new Vector3(), back = new Vector3(), p = new Vector3(), was = new Vector3(), d = new Vector3(), X = new Vector3(1, 0, 0), q = new Quaternion(), wrap = (a: number): number => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
/** A red wooden handle, the rope comes out of it at the thumb. */
const handle = (k: Craft): void => { const y = 0.0125; k.tube(k.paint('#a32a1e', { rough: 0.35 }), [[0, y, -0.062], [0, y, 0.075]], (t) => 0.0105 + 0.0022 * Math.sin(t * 4), { seg: 14, round: true }); k.tube(k.steel, [[0, y, 0.072], [0, y, 0.083]], 0.0052, { seg: 9 }); k.mark('rope end', [0, y, 0.083], FRONT, UP); fist(k, [0, y, 0.004], FRONT, UP, 0.012); k.tip([0, y, 0.083], FRONT, UP); };
const rest: Omit<Thing, 'about' | 'tags' | 'make'> = { hold: 'club', surface: 'cloth', weight: 0.14, radius: 0.012, age: 0.4 };
/** Half as long as the ellipse around it is an arch that spans `a` to both sides and is as deep as this. */
const deep = (a: number): number => { let h = LONG * 0.45; for (let i = 0; i < 6; i++) h = Math.max(0.05, h + (LONG - (Math.PI / 2) * (3 * (a + h) - Math.sqrt((3 * a + h) * (a + 3 * h)))) / 2); return h; };

/** A flag on a stick: cloth that hangs, trails behind the hand and flaps. Strips, each hinged to the one before; their upper and lower edges are two threads that fall and drag through the air. `squares`: chequered. */
const STRIPS = 9, WIDE = 0.62, TALL = 0.46, POLE = 0.86, Y = new Vector3(), Z = new Vector3(), M = new Matrix4(), step_ = new Vector3();
const flag = (color: string, squares: boolean): Omit<Thing, 'about' | 'tags'> => ({
  hold: 'club', surface: 'wood', weight: 0.25, radius: 0.0095, slide: [-0.04, 0.2], age: 0.25,
  make(k) {
    const stick = k.wood('#b58a56', { rough: 0.6 }), y = 0.0095, cloth = k.cloth(color), dark = squares ? k.cloth('#17171a') : cloth; k.tube(stick, [[0, y, -0.1], [0, y, POLE - 0.1]], 0.0095, { seg: 10, round: true }); fist(k, [0, y, 0], FRONT, UP, 0.0095); k.tip([0, y, POLE - 0.1], FRONT, UP); k.mark('cloth end', [0, y, POLE - 0.115], FRONT, UP); k.mark('cloth start', [0, y, POLE - 0.115 - TALL], FRONT, UP);
    k.moving('cloth', [0, 0, 0], () => { for (let s = 0; s < 2; s++) k.moving(s ? 'curl' : 'hose', [0, 0, 0], () => { for (let r = 0; r < 4; r++) k.slab(squares && (r + s) % 2 ? dark : cloth, 0, r / 4 - 0.002, -0.0011, 1, (r + 1) / 4 + 0.002, 0.0011, 0.0004); }); });
  },
  lives(o: Object3D, g: Game) {
    const all = o.getObjectByName('cloth'); if (!all) return; const kinds = ['hose', 'curl'].map((n) => all.getObjectByName(n)!), parts = Array.from({ length: STRIPS }, (_, i) => { const p = kinds[squares ? i % 2 : 0]!.clone(true); p.matrixAutoUpdate = false; p.traverse((x) => { x.userData['solid'] = false; }); return p; }); all.removeFromParent(); const show = (on: boolean): void => { if (!!parts[0]!.parent !== on) for (const x of parts) if (on) g.scene.add(x); else x.removeFromParent(); };
    const span = WIDE / STRIPS, rows = [0, 1].map(() => Array.from({ length: STRIPS + 1 }, () => ({ at: new Vector3(), was: new Vector3() }))); let set = false, time = 0;
    return { step(dt) {
      if (topOf(o) !== g.scene || !placeOf(o, 'cloth start', A) || !placeOf(o, 'cloth end', B)) { set = false; return show(false); } time += dt; const ends = [A, B]; u.subVectors(B, A).normalize();
      if (!set) { set = true; rows.forEach((r, s) => r.forEach((q, i) => { q.at.copy(ends[s]!).add(p.set(i * span * 0.35, -i * span * 0.9, 0)); q.was.copy(q.at); })); }
      for (let n = 0; n < 3; n++) { const h = dt / 3; rows.forEach((r, s) => { for (let i = 1; i <= STRIPS; i++) { const q = r[i]!; step_.subVectors(q.at, q.was).multiplyScalar(Math.exp(-3.4 * h)); q.was.copy(q.at); const flap = 0.9 * Math.sin(time * 9 + i * 1.1 + s * 0.6) * Math.min(1, step_.length() / (h * 1.5)); q.at.add(step_); q.at.y -= 6.2 * h * h; q.at.addScaledVector(d.crossVectors(u, step_).normalize(), flap * h * h * 40); } });
        for (let k = 0; k < 4; k++) { rows.forEach((r, s) => { r[0]!.at.copy(ends[s]!); for (let i = 1; i <= STRIPS; i++) { const a = r[i - 1]!.at, b = r[i]!.at; d.subVectors(b, a); const l = d.length() || 1e-5, f = (l - span) / l; if (i === 1) b.addScaledVector(d, -f); else { a.addScaledVector(d, f / 2); b.addScaledVector(d, -f / 2); } } }); for (let i = 1; i <= STRIPS; i++) { const a = rows[0]![i]!.at, b = rows[1]![i]!.at; d.subVectors(b, a); const l = d.length() || 1e-5, f = (l - TALL) / l / 2; a.addScaledVector(d, f); b.addScaledVector(d, -f); } } }
      const floor = g.world.ground(A.x, A.z, A.y).y + 0.01; for (const r of rows) for (const q of r) if (q.at.y < floor) q.at.y = floor;
      show(true); parts.forEach((part, i) => { const a = rows[0]![i]!.at, b = rows[0]![i + 1]!.at, c = rows[1]![i]!.at, e = rows[1]![i + 1]!.at; d.addVectors(b, e).sub(a).sub(c).multiplyScalar(0.5); Y.addVectors(c, e).sub(a).sub(b).multiplyScalar(0.5); Z.crossVectors(d, Y).normalize(); p.addVectors(a, b).multiplyScalar(0.5).addScaledVector(d, -0.52); part.matrix.copy(M.makeBasis(d.multiplyScalar(1.04), Y, Z).setPosition(p)); part.matrixWorldNeedsUpdate = true; });
    } };
  },
});

export const SWING: Things = {
  flag_green: { ...flag('#1f8a4c', false), about: 'Green flag on a stick, its cloth trails behind the hand and flaps (62 cm): off you go', tags: 'race start racing marshal signal motorsport drag street go wave' },
  flag_chequered: { ...flag('#e9e6dc', true), about: 'Black and white chequered flag on a stick, its cloth trails behind the hand and flaps (62 cm): the finish', tags: 'race finish racing marshal signal motorsport winner checkered wave' },
  /** Petrol comes out of `tip`. The hose hangs from the nozzle to where it comes from: `nozzle.userData.from`, an object or a place; without one it lies on the ground. */
  fuel_nozzle: {
    about: 'Petrol pump nozzle with a black grip and a steel spout, its hose hangs back to the pump (30 cm)', tags: 'gas station petrol pump fuel refuel filling car hose attendant', hold: 'club', surface: 'metal', weight: 1.4, radius: 0.017, age: 0.6,
    make(k) {
      const body = k.metal('#8b8f92', { rough: 0.4 }), black = k.rubber(), y = 0.03; k.tube(black, [[0, y, -0.1], [0, y, 0.05]], (t) => 0.0165 + 0.002 * Math.sin(t * 9), { seg: 14, round: true }); k.tube(body, [[0, y, 0.045], [0, y + 0.004, 0.09], [0, y - 0.006, 0.125]], (t) => 0.022 - 0.004 * t, { seg: 14, round: true }); k.tube(k.steel, [[0, y - 0.004, 0.12], [0, y - 0.02, 0.17], [0, y - 0.052, 0.235], [0, y - 0.075, 0.265]], 0.0105, { seg: 12 }); k.tube(k.metal('#5c6063', { rough: 0.5 }), [[0, y - 0.018, 0.075], [0, y - 0.045, 0.06], [0, y - 0.05, -0.05], [0, y - 0.02, -0.09]], 0.0045, { seg: 8, round: true }); k.tube(k.paint('#a32a1e', { rough: 0.4 }), [[0, y - 0.012, 0.07], [0, y - 0.034, 0.02], [0, y - 0.036, -0.045]], 0.005, { seg: 8, round: true });
      k.moving('hose', [0, 0, 0], () => k.tube(k.rubber(), [[0, 0, 0], [0.5, 0, 0], [1, 0, 0]] as V3[], 0.0125, { seg: 9, ends: false })); k.mark('hose end', [0, y, -0.1], [0, 0, -1], UP); fist(k, [0, y, -0.02], FRONT, DOWN, 0.017); k.tip([0, y - 0.075, 0.265], DOWN, FRONT);
    },
    lives(o: Object3D, g: Game) {
      const hose = o.getObjectByName('hose'), piece = hose?.children[0] as Mesh | undefined; if (!piece) return; hose!.removeFromParent(); const c = new Cord(g, piece.geometry as BufferGeometry, piece.material as MeshStandardMaterial, { pieces: 24, length: 2.9, stiff: 0.45 }), out = new Vector3(0, -0.6, 0.35);
      return { step() { if (topOf(o) !== g.scene || !placeOf(o, 'hose end', A, d)) return c.end(); const from = o.userData['from'] as Object3D | Vector3 | undefined; if (from) { if ((from as Object3D).isObject3D) (from as Object3D).getWorldPosition(B); else B.copy(from as Vector3); } else { B.set(A.x + 0.6, 0, A.z + 0.5); B.y = g.world.ground(B.x, B.z, A.y).y + 0.013; } c.show(true); c.lay(A, B, d, from ? out : undefined); } };
    },
  },
  /**
   * A skipping rope as one has it in both hands: this is the right handle, `skipping_rope_end` the left one, and the rope between them turns about the line from hand to hand. How far round it is it sees from the hands: they go in small circles, a little ahead of it. When
   * they rest it swings out, hangs down and lies on the ground.
   */
  skipping_rope_open: {
    ...rest, about: 'Skipping rope ready to skip: the right handle, and the rope that swings from here to skipping_rope_end in the other hand (2.6 m)', tags: 'jump rope gym boxing training exercise turning swinging double dutch',
    make(k) { handle(k); k.moving('hose', [0, 0, 0], () => k.tube(k.cloth('#cfc4a4'), [[0, 0, 0], [0.5, 0, 0], [1, 0, 0]] as V3[], 0.0042, { seg: 7, ends: false })); },
    lives(o: Object3D, g: Game) {
      const holder = o.getObjectByName('hose'), piece = holder?.children[0] as Mesh | undefined; if (!piece) return; holder!.removeFromParent(); const parts = Array.from({ length: PIECES }, () => { const x = new Mesh(piece.geometry, piece.material); x.name = 'cord'; x.userData['solid'] = false; return x; }), show = (on: boolean): void => { if (!!parts[0]!.parent !== on) for (const x of parts) if (on) g.scene.add(x); else x.removeFromParent(); };
      let turn = 0.4, speed = 0, y0 = NaN, f0 = 0, last = 0;
      return { step(dt) {
        if (topOf(o) !== g.scene || !placeOf(o, 'rope end', A)) return show(false); let node: Object3D | null = o; while (node && !node.userData['person']) node = node.parent; const who = node?.userData['person'] as { heading: number; position: Vector3; joint(n: string): Object3D; holding(side: 'left' | 'right'): Object3D | null } | undefined, end = who ? [who.holding('left'), who.holding('right')].find((x) => x && x !== o && x.getObjectByName('rope end')) : null; if (!end || !placeOf(end, 'rope end', B)) B.copy(A).add(p.set(0.22, 0, 0.05));
        u.subVectors(B, A); const far = u.length() || 1e-3; u.multiplyScalar(1 / far); const h = ((who?.heading ?? 0) * Math.PI) / 180; if (u.lengthSq() < 0.5) u.set(1, 0, 0); down.set(0, -1, 0).addScaledVector(u, u.y).normalize(); back.set(-Math.sin(h), 0, Math.cos(h)); back.addScaledVector(u, -back.dot(u)); back.addScaledVector(down, -back.dot(down)); if (back.lengthSq() < 1e-4) back.crossVectors(u, down); back.normalize();
        // Where both hands are, seen from his hips, against where they have been on the whole: that is how far round they are.
        let led = false; if (who && end) { who.joint('hips').getWorldPosition(p); H.addVectors(A, B).multiplyScalar(0.5).sub(p); const y = H.y, f = H.x * Math.sin(h) - H.z * Math.cos(h); if (Number.isNaN(y0)) { y0 = y; f0 = f; } const k = Math.min(1, dt / 0.7); y0 += (y - y0) * k; f0 += (f - f0) * k; if (Math.hypot(y - y0, f - f0) > 0.018) { led = true; const a = Math.atan2(f0 - f, y0 - y), v = wrap(a - last) / Math.max(dt, 1e-3); last = a; if (Math.abs(v) < 40) speed += (v - speed) * Math.min(1, dt * 5); turn += (speed + wrap(a - AHEAD - turn) * 7) * dt; } }
        if (!led) { speed += (-13 * Math.sin(turn) - speed * 1.4) * dt; turn += speed * dt; }
        const high = deep(far / 2), late = Math.max(-0.4, Math.min(0.4, speed * 0.032)), x = (A.x + B.x) / 2, z = (A.z + B.z) / 2, floor = g.world.ground(x, z, (who?.position.y ?? Math.min(A.y, B.y)) + 0.35).y + 0.006, at = (i: number, out: Vector3): Vector3 => { const a = (Math.PI * i) / PIECES, s = Math.sin(a) ** 0.85, t = turn - late * s; out.lerpVectors(A, B, (1 - Math.cos(a)) / 2).addScaledVector(down, Math.cos(t) * high * s).addScaledVector(back, Math.sin(t) * high * s); if (out.y < floor) out.y = floor; return out; };
        show(true); at(0, was); for (let i = 0; i < PIECES; i++) { at(i + 1, p); const part = parts[i]!; d.subVectors(p, was); const l = d.length() || 1e-4; part.position.copy(was); part.quaternion.copy(q.setFromUnitVectors(X, d.multiplyScalar(1 / l))); part.scale.set(l * 1.03, 1, 1); was.copy(p); }
      } };
    },
  },
  skipping_rope_end: { ...rest, about: 'The left handle of a skipping rope; the rope comes with skipping_rope_open in the other hand', tags: 'jump rope gym boxing training exercise', make: handle },
};

import { type BufferGeometry, CapsuleGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { V3 } from '../../place/buildings/mesh.ts';
import { curve, pose } from '../craft.ts';
import { fist, FRONT, palm, RIGHT, type Things, UP } from './kinds.ts';
import { pours } from './liquid.ts';

/** What people asked for who looked for a movement and did not find it: a kettle for the gas, secateurs, too many plates, rice for a wedding. */
const clamp = (x: number): number => Math.min(1, Math.max(0, x)), PLATES = 25, HIGH = 0.0195, OPEN = 0.3, WATER = pours({ r: 0.006, color: '#dfe9ec', throws: 0.5 });
export const ASKED: Things = {
  secateurs: {
    about: 'Garden secateurs with red handles and a hooked lower blade, worn (20 cm)', tags: 'pruning shears clippers garden rose branch twig cut snip hedge', hold: 'club', surface: 'metal', weight: 0.25, radius: 0.017, age: 0.5,
    make(k) { // lies flat, handles towards -z; the half with the cutting blade turns about the bolt
      const red = k.plastic('#a5281f', { rough: 0.42 }), steel = k.metal('#a7abad', { rough: 0.26 }), Y = 0.012, Z = 0.118, flat = (out: readonly (readonly [number, number])[], y0: number, y1: number): void => k.with(new Matrix4().makeBasis(new Vector3(1, 0, 0), new Vector3(0, 0, 1), new Vector3(0, -1, 0)).setPosition(0, y1, 0), () => k.plate(steel, out, 0, y1 - y0, { bevel: 0.0004 }));
      const grip = (s: number): void => k.tube(red, curve([[s * 0.003, Y, Z - 0.004], [s * 0.016, Y, 0.088], [s * 0.021, Y, 0.05], [s * 0.018, Y, 0.012], [s * 0.021, Y, -0.004]], 5), (t) => 0.0066 + 0.0022 * Math.sin(t * Math.PI), { seg: 10, round: true });
      grip(-1); flat([[-0.004, 0.106], [0.011, 0.112], [0.0125, 0.136], [0.0135, 0.156], [0.0095, 0.176], [0.004, 0.166], [0.0035, 0.14]], Y - 0.003, Y - 0.0004);
      k.moving('blade', [0, Y, Z], () => { grip(1); flat([[0.004, 0.106], [-0.01, 0.111], [-0.0125, 0.136], [-0.007, 0.166], [0.003, 0.188], [0.004, 0.16]], Y, Y + 0.0026); }); k.spin(k.iron, [0, Y - 0.005, Z], UP, [[0.0075, 0], [0.0075, 0.011], [0.004, 0.0125], [0, 0.0125]], 12); k.tube(steel, curve([[-0.01, Y, 0.082], [0, Y, 0.088], [0.01, Y, 0.082]], 4), 0.0022, { seg: 6 });
      fist(k, [0, Y, 0.045], FRONT, RIGHT, 0.017); k.tip([0, Y, 0.17], FRONT, UP);
    },
    works: { /** 0 open .. 1 shut. */ snip(o, a) { const b = o.getObjectByName('blade'); if (b) b.rotation.y = OPEN * (1 - clamp(a)); } },
    lives(o) { const b = o.getObjectByName('blade'); if (b) b.rotation.y = OPEN; },
  },
  plates_pile: {
    about: 'Pile of dinner plates as high as a chin, more of them on the arms: carried in both arms, and it sways (56 x 50 cm)', tags: 'plates dishes crockery stack waiter restaurant kitchen carry balance too many wobble', hold: 'box', surface: 'glass', weight: 8, radius: 0.012, age: 0.15,
    make(k) {
      const white = k.plastic('#e4e2da', { rough: 0.16, age: 0.1 }), blue = k.plastic('#3f5f86', { rough: 0.2 }), one = (x: number, y: number, z: number, q: number): void => { k.lathe(white, x, y, z, [[0, 0.0045], [q * 0.5, 0.0045], [q * 0.56, 0], [q * 0.62, 0.0045], [q * 0.97, 0.0215], [q, 0.0235], [q * 0.985, 0.0255], [q * 0.64, 0.0095], [q * 0.55, 0.0085], [0, 0.0085]], 40); k.lathe(blue, x, y, z, [[q * 0.9, 0.0212], [q * 0.935, 0.0232]], 40); };
      for (let i = 0; i < PLATES; i++) { // nobody has squared them up: from afar an even pile is a drum. On top, what was left over
        const x = k.r.range(-0.013, 0.013), z = k.r.range(-0.013, 0.013), y = i * HIGH, q = i > PLATES - 5 ? 0.1 : [0.133, 0.128, 0.136, 0.118][i % 4]!; k.moving(`plate${i}`, [0, y, 0], () => { one(x, y, z, q); if (i === PLATES - 1) for (const [X, Z] of [[-0.035, 0.02], [0.038, -0.022]] as const) { k.lathe(i % 2 ? blue : white, X, y + 0.009, Z, [[0, 0.002], [0.022, 0], [0.026, 0.006], [0.036, 0.05], [0.038, 0.066], [0.036, 0.067], [0.033, 0.05], [0.022, 0.008], [0, 0.007]], 24); k.tube(blue, curve([[X + 0.034, y + 0.06, Z], [X + 0.056, y + 0.056, Z], [X + 0.054, y + 0.034, Z], [X + 0.031, y + 0.029, Z]], 5), 0.0032, { seg: 7 }); } });
      }
      for (const s of [-1, 1]) for (const [z, y, tilt] of [[-0.1, 0.045, 13], [-0.03, 0.062, 16]] as const) k.with(pose(s * 0.185, y, z, 0, 0, s * tilt), () => one(0, 0, 0, 0.095)); k.tip([0, PLATES * HIGH, 0], UP);
    },
    works: { /** How far the pile leans: 0.5 upright, 0 to his right and towards him, 1 to his left and away from him. */ sway(o, a) { const w = (clamp(a) - 0.5) * 2; for (let i = 0; i < PLATES; i++) { const p = o.getObjectByName(`plate${i}`), h = i / (PLATES - 1); if (p) { p.position.x = w * 0.15 * h ** 1.5; p.position.z = w * 0.07 * h ** 1.5; p.rotation.z = -w * 0.14 * h; } } } },
  },
  rice_handful: {
    about: 'A handful of rice, which flies as a shower of grains when it is thrown', tags: 'rice wedding confetti throw grains church bride petals celebrate seeds sow', hold: 'flat', surface: 'gravel', weight: 0.05, radius: 0.008, age: 0,
    make(k) { const m = k.plastic('#efe9d6', { rough: 0.5, age: 0 }); k.lathe(m, 0, 0, 0, [[0.03, 0], [0.026, 0.007], [0.014, 0.013], [0, 0.015]], 14); for (let i = 0; i < 26; i++) { const a = k.r.range(0, 6.28), q = k.r.range(0.004, 0.028); k.with(pose(Math.cos(a) * q, 0.014 - q * 0.3, Math.sin(a) * q, k.r.range(-30, 30), k.r.range(0, 360), 0), () => k.tube(m, [[0, 0, -0.004], [0, 0, 0.004]], 0.0015, { seg: 5 })); } palm(k, [0, 0.004, 0], FRONT, RIGHT, 0.004); k.tip([0, 0.01, 0.02], FRONT, UP); },
    works: { /** From 1 on it is in the air. */ throw(o, a) { o.userData['thrown'] = a; } },
    lives(o, g) { // the grains fly by themselves, bounce once and lie there for a while
      const N = 260; let all: InstancedMesh | null = null, age = 0; const p = new Float32Array(N * 3), v = new Float32Array(N * 3), at = new Vector3(), way = new Vector3(), m = new Matrix4(), q = new Quaternion(), one = new Vector3(1, 1, 1), axis = new Vector3(), dice = g.rng.fork('rice'), hides = (yes: boolean): void => { o.traverse((x) => { if (x !== o && (x as { isMesh?: boolean }).isMesh) x.visible = !yes; }); }; let floor = 0;
      return { step(dt) {
        const on = ((o.userData['thrown'] as number | undefined) ?? 0) >= 1; if (!on && !all) return; if (!on && all && age > 0.5) { hides(false); g.scene.remove(all); all.geometry.dispose(); all = null; return; }
        if (!all) { const t = o.getObjectByName('tip') ?? o; t.updateWorldMatrix(true, false); at.setFromMatrixPosition(t.matrixWorld); way.set(0, 0, 1).transformDirection(t.matrixWorld).setY(0).normalize(); all = new InstancedMesh(new CapsuleGeometry(0.004, 0.012, 1, 5) as BufferGeometry, new MeshStandardMaterial({ color: '#f2ecd9', roughness: 0.6, emissive: '#f2ecd9', emissiveIntensity: 0.4 }) /* a grain lets light through: against the sun it shines */, N); all.frustumCulled = false; all.userData['solid'] = false; g.scene.add(all); age = 0; const f = g.world.ground(at.x + way.x, at.z + way.z, at.y); floor = f.none ? at.y - 1.5 : f.y; for (let i = 0; i < N; i++) { const s = 2.2 + dice.range(0, 2), a = dice.bell(0.42); p.set([at.x + dice.bell(0.02), at.y + dice.bell(0.02), at.z + dice.bell(0.02)], i * 3); v.set([(way.x * Math.cos(a) - way.z * Math.sin(a)) * s, 2.9 + dice.range(-0.7, 1.5), (way.z * Math.cos(a) + way.x * Math.sin(a)) * s], i * 3); } hides(true); }
        age += dt; if (age > 14) { all.visible = false; return; } const drag = Math.exp(-1.9 * dt); for (let i = 0; i < N; i++) { const k = i * 3; if (p[k + 1]! > floor + 0.003 || v[k + 1]! > 0) { v[k + 1] = v[k + 1]! - 9.8 * dt; for (let e = 0; e < 3; e++) { v[k + e] = v[k + e]! * drag; p[k + e] = p[k + e]! + v[k + e]! * dt; } if (p[k + 1]! <= floor + 0.003) { p[k + 1] = floor + 0.003; const back = v[k + 1]! < -1 ? 0.24 : 0; v[k + 1] = -v[k + 1]! * back; v[k] = v[k]! * 0.4; v[k + 2] = v[k + 2]! * 0.4; } } axis.set(Math.sin(i * 7.1), Math.cos(i * 3.7), Math.sin(i * 1.3)).normalize(); q.setFromAxisAngle(axis, i + (p[k + 1]! > floor + 0.004 ? age * 9 : 0)); m.compose(at.set(p[k]!, p[k + 1]!, p[k + 2]!), q, one); all.setMatrixAt(i, m); } all.instanceMatrix.needsUpdate = true;
      } };
    },
  },
  kettle_blue: {
    about: 'Blue enamel kettle with a wooden handle over its lid and a spout, chipped (24 x 23 cm)', tags: 'tea water boil stove kitchen cook gas hob pour hot camp', hold: 'carry', surface: 'metal', weight: 1.4, radius: 0.0125, age: 0.4,
    make(k) { // spout to +z
      const blue = k.paint('#3c5f8c', { rough: 0.2 }), rim = k.paint('#1b1c1f', { rough: 0.3 }), wood = k.wood('#8a5a30', { rough: 0.45 }), wire = k.metal('#8d9092', { rough: 0.3 }); k.lathe(blue, 0, 0, 0, [[0, 0.001], [0.088, 0.0], [0.096, 0.006], [0.098, 0.03], [0.09, 0.07], [0.068, 0.108], [0.056, 0.118], [0.054, 0.12]], 40); k.lathe(rim, 0, 0, 0, [[0.0535, 0.118], [0.057, 0.12], [0.056, 0.123], [0.053, 0.122]], 40); k.lathe(blue, 0, 0.12, 0, [[0.052, 0.001], [0.049, 0.006], [0.03, 0.014], [0, 0.017]], 32); k.spin(wood, [0, 0.136, 0], UP, [[0.006, 0], [0.006, 0.004], [0.013, 0.01], [0.012, 0.019], [0, 0.022]], 14);
      k.tube(blue, curve([[0, 0.045, 0.08], [0, 0.06, 0.112], [0, 0.092, 0.132], [0, 0.128, 0.152]], 6), (t) => 0.0185 - 0.0095 * t, { seg: 14, round: true }); k.tube(rim, [[0, 0.126, 0.151], [0, 0.131, 0.1535]], 0.0098, { seg: 14 });
      const top: V3[] = curve([[0, 0.105, -0.07], [0, 0.155, -0.082], [0, 0.2, -0.058], [0, 0.212, 0], [0, 0.2, 0.058], [0, 0.155, 0.082], [0, 0.105, 0.07]], 6); k.tube(wire, top, 0.0034, { seg: 8 }); k.tube(wood, [[0, 0.2095, -0.045], [0, 0.2125, 0], [0, 0.2095, 0.045]], (t) => 0.0098 + 0.0026 * Math.sin(t * Math.PI), { seg: 12, round: true });
      k.moving('water', [0, 0.13, 0.153], () => k.tube(k.glass('#e8f2f5', 0.02), [[0, 0.13, 0.153], [0, 0.3, 0.153]], 0.0052, { seg: 8 })); /* into the spout: over the lid is the handle */ const gas = k.paint('#3f7dff', { rough: 0.4, age: 0 }); k.moving('flames', [0, 0, 0], () => { for (let i = 0; i < 22; i++) { const a = (i / 22) * 6.283; k.tube(gas, [[Math.cos(a) * 0.066, -0.016, Math.sin(a) * 0.066], [Math.cos(a) * 0.088, -0.006, Math.sin(a) * 0.088], [Math.cos(a) * 0.099, 0.012, Math.sin(a) * 0.099]], (t) => 0.0042 * (1 - t) + 0.0006, { seg: 6 }); } });
      fist(k, [0, 0.2125, 0], FRONT, UP, 0.0125); k.tip([0, 0.13, 0.1545], FRONT, UP);
    },
    lives(o, g) { for (const n of ['water', 'flames']) { const x = o.getObjectByName(n); if (x) x.visible = false; } return WATER.lives!(o, g); },
    works: { ...WATER.works, /** Water runs into it from a tap over it. */ fill(o, a) { const w = o.getObjectByName('water'); if (w) w.visible = a > 0; }, /** The gas burns under it. */ flame(o, a) { const f = o.getObjectByName('flames'); if (f) { f.visible = a > 0; f.traverse((x) => { const m = (x as unknown as { material?: MeshStandardMaterial }).material; if (m?.isMeshStandardMaterial && !m.userData['burns']) { m.userData['burns'] = true; m.emissive.set('#3a78ff'); m.emissiveIntensity = 60; } }); } } },
  },
};

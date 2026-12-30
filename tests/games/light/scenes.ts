import type { Game } from 'gecam';
import type * as T from 'three/webgpu';
type S = (g: Game, THREE: typeof T) => ((g: Game) => void) | void;
const std = (THREE: typeof T, c: any, o: any = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, ...o });
/** A closed room 10 x 4 x 8 m with one lamp. */
const room = (g: Game, THREE: typeof T, o: any = {}) => {
  const m = o.wall ?? std(THREE, 0xb0aca0), w = (sx: number, sy: number, sz: number, x: number, y: number, z: number, mm = m) => g.world.add(new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mm), { at: [x, y, z] });
  w(10, 0.2, 8, 0, -0.1, 0, o.floor ?? m); w(10, 0.2, 8, 0, 4.1, 0); w(10, 4, 0.2, 0, 2, -4.1); w(10, 4, 0.2, 0, 2, 4.1); w(0.2, 4, 8, -5.1, 2, 0); w(0.2, 4, 8, 5.1, 2, 0);
};
const night = (g: Game) => { g.sky.time = g.args.time ?? '1994-10-05 23:00'; };
export const SCENES: Record<string, S> = {
  // Places at night, the camera drives through on a rail.
  shared(g, THREE) {
    g.world.add(new THREE.Mesh(new THREE.PlaneGeometry(12, 12).rotateX(-Math.PI / 2), std(THREE, 0xb0aca0)));
    if (g.args.sun) { g.sky.weather = 'clear'; g.sky.time = '1991-06-21 13:05'; g.sky.frozen = true; } else g.light.lamp({ kind: 'bulb', lm: 4000, kelvin: 4000, at: [0, 4, 0] });
    const one = new THREE.PlaneGeometry(1.4, 1.4).rotateX(-Math.PI / 2), own = one.clone(), wood = std(THREE, 0x6a4a2a, { side: THREE.DoubleSide });
    const net = std(THREE, 0xf0f0e8, { side: THREE.DoubleSide }); if (g.args.surface === 'cut') net.alphaTest = 0.5; else net.userData.surface = g.args.surface === 'noShadow' ? { noShadow: true } : { thin: 0.5, lets: 0.4 };
    if (g.args.first !== 'board') { const c = new THREE.Mesh(one, net); c.rotation.x = Math.PI / 2; g.world.add(c, { at: [0, 1.4, -3], solid: false }); }
    g.world.add(new THREE.Mesh(own, wood), { at: [-1.4, 1.2, 0], solid: false }); g.world.add(new THREE.Mesh(one, wood), { at: [1.4, 1.2, 0], solid: false });
    if (g.args.first === 'board') { const c = new THREE.Mesh(one, net); c.rotation.x = Math.PI / 2; g.world.add(c, { at: [0, 1.4, -3], solid: false }); }
    g.cam.tripod([0, 2.6, 5.5], [0, 0.4, -0.5]);
  },
  // A horizontal net over a floor: which share of the light arrives below it?
  net(g, THREE) {
    g.world.add(new THREE.Mesh(new THREE.PlaneGeometry(30, 30).rotateX(-Math.PI / 2), std(THREE, 0x202020)));
    if (g.args.light === 'sun') { g.sky.weather = 'clear'; g.sky.time = '1991-06-21 13:00'; g.sky.frozen = true; } else g.light.lamp({ kind: (g.args.light ?? 'bulb') as any, lm: 4000, kelvin: 4000, at: [0, 4, 0], look: [0, 0, 0.001], angle: 90 });
    const m = std(THREE, 0x000000, { side: THREE.DoubleSide }), v = +(g.args.lets ?? 0.4);
    if (g.args.how === 'cut') { m.alphaTest = 0.5; m.userData.cover = 1 - v; } else m.userData.surface = { lets: v };
    if (g.args.net !== 'no') g.world.add(new THREE.Mesh(new THREE.PlaneGeometry(3, 3).rotateX(-Math.PI / 2), m), { at: [0, 1.5, 0], solid: false });
    g.cam.tripod([0, 1.0, 5], [0, 0.4, 0]);
  },
  // A room lit by one library lamp with a shade, or by the bare bulb of the same strength in the same place.
  /** A box and a ball on open ground, under a grey sky. */
  foot(g, THREE) {
    g.world.add(new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), std(THREE, 0x8f8c86))); g.world.add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.7), std(THREE, 0xb98d55)), { at: [-0.6, 0.35, 0] }); g.world.add(new THREE.Mesh(new THREE.SphereGeometry(0.24, 40, 24), std(THREE, 0xc8c4bc)), { at: [0.6, 0.24, 0.2] });
    g.sky.time = '1991-06-21 13:05'; g.cam.tripod([0, 1.6, 3.6], [0, 0.2, 0]);
  },
  field(g, THREE) {
    g.world.add(new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), std(THREE, 0x506040)));
    for (const x of [-3, 0, 3]) g.world.add(new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), std(THREE, 0xa08060)), { at: [x, 1, -4] });
    g.sky.weather = (g.args.weather ?? 'clear') as any; if (g.args.time) g.sky.time = g.args.time; if (g.args.moon !== undefined) g.sky.moonlight = +g.args.moon; if (g.args.glow) g.sky.glow = +g.args.glow; if (g.args.haze) g.sky.haze = +g.args.haze; if (g.args.speed) g.sky.speed = +g.args.speed;
    if (g.args.lamp) g.light.lamp({ kind: 'bulb', lm: 1500, at: [1.5, 2.5, -3] });
    g.cam.tripod([0, 1.7, 4], [0, 1.6, -4]);
  },
  // See-through things in front of a wall at several distances: sticker, blood stain, window tint.
  /** Mist in full sun. A hall of boards 4 cm thick stands in it, unless `how` is 'open'; the camera walks towards the wall that has the sun behind it, `pace` metres a second. */
  mist(g, THREE) {
    const m = std(THREE, 0xa8a498), w = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => g.world.add(new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m), { at: [x, y, z] });
    g.sky.weather = 'clear'; g.sky.time = '1991-06-21 12:30'; g.sky.haze = 0.03; w(200, 0.2, 200, 0, -0.1, 0); if (g.args.how !== 'open') { w(20, 0.04, 20, 0, 5, 0); for (const s of [-10, 10]) { w(20, 5, 0.04, 0, 2.5, s); w(0.04, 5, 20, s, 2.5, 0); } }
    const pace = +(g.args.pace ?? 0), stand = (z: number): void => { g.cam.tripod([0, 1.6, z], [0, 2.2, z + 10]); }; stand(-6); if (pace) return () => stand(-6 + pace * g.time);
  },
  sticker(g, THREE) {
    room(g, THREE); g.light.lamp({ kind: 'bulb', lm: 6000, kelvin: 5000, radius: 0.08, at: [0, 3.4, 1.5] });
    [0.002, 0.01, 0.03, 0.1, 0.25].forEach((d, i) => { const m = new THREE.MeshStandardMaterial({ color: 0xc01010, transparent: true, opacity: 0.95, roughness: 0.8 }); g.world.add(new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), m), { at: [-2 + i * 1, 2.2, -4 + d], solid: false }); });
    // a pool of blood on the floor, the usual way
    g.world.add(new THREE.Mesh(new THREE.CircleGeometry(0.6, 32).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x900808, transparent: true, opacity: 0.9, roughness: 0.2 })), { at: [-1, 0.01, -1], solid: false });
    g.world.add(new THREE.Mesh(new THREE.CircleGeometry(0.6, 32).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x900808, roughness: 0.2 })), { at: [1, 0.01, -1], solid: false });
    g.cam.tripod([0, 2.2, 3.2], [0, 1.3, -3]);
  },
  // The same black-and-white checked room, painted by a texture, by corner colours, or by colour.
  painted(g, THREE) {
    const c = 0.06, how = g.args.how ?? 'color', m = new THREE.MeshStandardMaterial({ roughness: 0.95 });
    if (how === 'color') m.color.setRGB(c, c, c); if (how === 'vertex') m.vertexColors = true;
    if (how === 'texture') { const t = new THREE.DataTexture(new Uint8Array(4 * 16).fill(255).map((v, i) => (i % 4 === 3 ? 255 : Math.round(c * 255))), 4, 4); t.needsUpdate = true; m.map = t; }
    const w = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => { const q = new THREE.BoxGeometry(sx, sy, sz); if (how === 'vertex') q.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(q.attributes.position.count * 3).fill(c), 3)); g.world.add(new THREE.Mesh(q, m), { at: [x, y, z] }); };
    w(5, 0.2, 5, 0, -0.1, 0); w(5, 0.2, 5, 0, 2.6, 0); w(5, 2.5, 0.2, 0, 1.25, -2.6); w(5, 2.5, 0.2, 0, 1.25, 2.6); w(0.2, 2.5, 5, -2.6, 1.25, 0); w(0.2, 2.5, 5, 2.6, 1.25, 0);
    g.world.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1.6, 0.1), std(THREE, 0xd0d0d0)), { at: [0, 0.8, 0.2] });
    g.light.lamp({ kind: 'bulb', lm: 1500, kelvin: 5000, at: [0.6, 2.2, -1.4] });
    g.cam.tripod([-1.5, 1.4, 2.2], [0.3, 0.8, -0.3]);
  },
  // What an agent used to three.js puts into a room, all free in the air, half a metre and more from anything solid.
  tiles(g, THREE) {
    const how = g.args.how ?? 'instance', c = 0.0, m = new THREE.MeshStandardMaterial({ roughness: 0.95 }), geo = new THREE.BoxGeometry(1, 0.1, 1), black = new THREE.Color(c, c, c);
    if (how === 'color') m.color.setRGB(c, c, c);
    const im = new THREE.InstancedMesh(geo, m, 100), x = new THREE.Matrix4(); for (let i = 0; i < 100; i++) { im.setMatrixAt(i, x.makeTranslation((i % 10) - 4.5, -0.05, Math.floor(i / 10) - 4.5)); if (how !== 'color') im.setColorAt(i, black); } g.world.add(im);
    g.world.add(new THREE.Mesh(new THREE.BoxGeometry(2, 2, 0.1), std(THREE, 0xd0d0d0)), { at: [0, 1.6, -0.5] });
    g.light.lamp({ kind: 'spot', lm: 3000, kelvin: 5000, at: [0, 4, 4], look: [0, 0, 1.2], angle: 35 });
    g.cam.tripod([0, 1.4, 5], [0, 1.0, -0.5]);
  },
  // A mirror opposite a wall that is half red and half green, and two black slabs before a white wall, one polished: plain materials, as every game uses them.
  gloss(g, THREE) {
    const wall = (c: number, w: number, h: number, d: number, x: number, y: number, z: number, more = {}) => g.world.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, ...more })), { at: [x, y, z] });
    wall(0x808080, 12, 0.2, 12, 0, -0.1, 0); wall(0xe02010, 6, 4, 0.2, -3, 2, 5.5); wall(0x10c020, 6, 4, 0.2, 3, 2, 5.5); wall(0xe8e8e8, 12, 4, 0.2, 0, 2, -5.5);
    wall(0xffffff, 2, 1.4, 0.05, 0, 1.6, -1.5, { metalness: 1, roughness: 0.02 });
    wall(0x060606, 1.2, 0.1, 1.6, -2.2, 0.4, -2.6, { roughness: 0.1 }); wall(0x060606, 1.2, 0.1, 1.6, 2.2, 0.4, -2.6, { roughness: 0.9 });
    for (const [x, z] of [[-3, 3.5], [3, 3.5], [-3, -4], [3, -4]]) g.world.add(g.light.lamp({ kind: 'bulb', lm: 1500, kelvin: 6000, radius: 0.05 }), { at: [x, 3.4, z], solid: false });
    g.cam.tripod([0, 1.6, 2.6], [0, 1.4, -1.5]);
  },
  // A dying tube: the light of the room and the glowing tube itself.
  tube(g, THREE) {
    room(g, THREE); const l = g.light.lamp({ kind: 'tube', lm: 3000, kelvin: 4300, size: 1.2, at: [0, 2.6, -2] }); l.flicker = +(g.args.flicker ?? 1); (globalThis as any).tube = l;
    g.cam.tripod([0, 1.7, 3.6], [0, 1.6, -2]);
  },
  // Two rooms side by side, a wall between. Left a small lamp, right a big one, and in a third room a lamp that is switched every second.
  rooms3(g, THREE) {
    const m = std(THREE, 0xa8a498), w = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => g.world.add(new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m), { at: [x, y, z] });
    w(16, 0.2, 6, 0, -0.1, 0); w(16, 0.2, 6, 0, 2.9, 0); w(16, 2.8, 0.2, 0, 1.4, -3.1); for (const x of [-8, -2.6, 2.6, 8]) w(0.2, 2.8, 6, x, 1.4, 0);
    const a = g.light.lamp({ kind: 'bulb', lm: 900, at: [-5.4, 2.4, -1] }); // third room, out of the picture: this one is switched
    const small = g.light.lamp({ kind: 'bulb', lm: +(g.args.small ?? 12), kelvin: 1900, at: [-0.9, 1.0, -1.2] });
    const big = g.light.lamp({ kind: 'bulb', lm: +(g.args.big ?? 3000), at: [5.4, 2.4, -1] });
    (globalThis as any).three = [a, small, big]; g.cam.tripod([0, 1.5, 2.8], [0, 1.1, -2]);
    if (g.args.alarm) return () => { a.on = g.time % 0.5 < 0.25; };
  },
  // A lamp behind the camera and a mirror in front of it.
  rope(g, THREE) {
    g.world.add(new THREE.Mesh(new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2), std(THREE, 0xb0aca0))); g.light.lamp({ kind: 'bulb', lm: 6000, kelvin: 4000, at: [0, 3.5, 0] });
    const make = (t: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, 1, 2, 3, 4].map((i) => new THREE.Vector3(-2 + i, 1.2 + 0.4 * Math.sin(t * 3 + i * 1.3), -1))), 64, 0.04, 8), rope = new THREE.Mesh(make(0), std(THREE, 0x806040)); g.world.add(rope, { solid: false });
    g.cam.tripod([0, 2.2, 5], [0, 0.8, -0.5]);
    return () => { if (g.args.still) return; rope.geometry.dispose(); rope.geometry = make(g.time); };
  },
  // Things with broken or empty shapes.
  help(g, THREE) {
    const m = std(THREE, 0xb0aca0), w = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => g.world.add(new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m), { at: [x, y, z] });
    w(40, 0.2, 40, 0, -0.1, 0); w(14, 4, 0.2, 0, 2, -9);
    const n = g.args.n; g.sky.time = '1994-10-05 23:30';
    if (n === 'panel') g.light.lamp({ kind: 'panel', lm: 2000, kelvin: 7500, size: [0.6, 0.45], at: [1, 1, 0] });
    if (n === 'spot') { const torch = g.light.lamp({ kind: 'spot', lm: 120, angle: 40, soft: 0.6 }); g.world.add(torch, { at: [0, 1.5, 0], solid: false }); }
    if (n === 'spotfacing') g.world.add(g.light.lamp({ kind: 'spot', lm: 1200, angle: 40 }), { at: [0, 1.5, -4], facing: 0, solid: false });
    if (n === 'spotlook') g.light.lamp({ kind: 'spot', lm: 1200, angle: 40, at: [0, 1.5, -4], look: [0, 1.5, -9] });
    if (n === 'spotLookAt') { const l = g.light.lamp({ kind: 'spot', lm: 1200, angle: 40, at: [0, 1.5, -4] }); l.lookAt(0, 1.5, -9); }
    if (n === 'headlamp') { const car = g.vehicles.add('sedan_us', { at: [0, 0], facing: 0 }) as any; try { car.lights = 'off'; } catch { /* */ } car.object.add(g.light.lamp({ kind: 'headlamp', lm: 700 })); }
    if (n === 'headlamp2') { const car = g.vehicles.add('sedan_us', { at: [0, 0], facing: 0 }) as any; try { car.lights = 'off'; } catch { /* */ } const l = g.light.lamp({ kind: 'headlamp', lm: 700 }); l.position.set(0, 0.7, -2.5); car.object.add(l); }
    g.cam.tripod([5, 3, 5], [0, 1, -5]);
  },
  // An arm of one's own with five bones, as in the three.js manual.
  posts(g, THREE) {
    g.world.add(new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), std(THREE, 0x8a867a))); g.sky.time = '1994-10-05 23:30';
    const post = new THREE.Group(); post.add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 4, 8).translate(0, 2, 0), std(THREE, 0x303030)));
    const l = g.light.lamp({ kind: 'spot', lm: 5000, angle: 50, color: '#9cc8ff' }); l.position.set(0.6, 4, 0); l.rotation.x = -Math.PI / 2; post.add(l);
    g.world.add(post, { at: [-6, 0, -4], solid: false }); for (let i = 1; i < 4; i++) g.world.add(post.clone(), { at: [-6 + i * 4, 0, -4], solid: false });
    const real = g.props.add('floor_lamp_brass', { at: [-2, 0, 0], lit: true }), twin = real.clone(); g.world.add(twin, { at: [2, 0, 0] }); (globalThis as any).twins = [real, twin];
    g.cam.tripod([0, 2.6, 8], [0, 1.4, -3]);
  },
  // What a three.js habit does to the scene itself.
  lantern(g, THREE) {
    room(g, THREE); const how = g.args.how ?? 'ball';
    if (how !== 'lamp') g.world.add(new THREE.Mesh(new THREE.SphereGeometry(0.15, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffd9a0, emissiveIntensity: 3000 })), { at: [0, 1.8, -1], solid: false });
    if (how !== 'ball') g.light.lamp({ kind: 'bulb', lm: 2600, at: [0, 1.8, -1] });
    g.cam.tripod([0, 1.7, 3.6], [0, 1.2, -3]);
  },
  // A long hall with n lamps in two rows; the camera moves along it.
  deform(g, THREE) {
    g.world.add(new THREE.Mesh(new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2), std(THREE, 0xb0aca0)));
    g.light.lamp({ kind: 'bulb', lm: 6000, kelvin: 4000, at: [0, 3.5, -4] });
    const m = std(THREE, 0xa04030), walls = [-3, 0, 3].map((x) => { const w = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2, 0.1).translate(0, 1, 0), m); return g.world.add(w, { at: [x, 0, -1], solid: false }); });
    g.cam.tripod([0, 3.2, 6.5], [0, 0.4, 0]);
    let done = false;
    return () => { if (g.time < 1.5 || done) return; done = true;
      const p = walls[0].geometry.attributes.position as T.BufferAttribute; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * 0.15); p.needsUpdate = true; walls[0].geometry.computeBoundingSphere();
      walls[1].geometry = new THREE.BoxGeometry(1.6, 0.3, 0.1).translate(0, 0.15, 0); walls[2].scale.y = 0.15; };
  },
  drawn(g, THREE) { // everything that is not a mesh
    room(g, THREE); g.light.lamp({ kind: 'bulb', lm: 6000, kelvin: 5000, radius: 0.08, at: [0, 3.4, 1.5] });
    const tex = new THREE.CanvasTexture((() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!; x.fillStyle = '#e03010'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#ffffff'; x.fillRect(16, 16, 32, 32); return c; })()); tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex })); g.world.add(sprite, { at: [-3.5, 1.2, -2] });
    const sprite2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: false })); g.world.add(sprite2, { at: [-2, 1.2, -2] });
    const pts = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 900 }, (_, i) => ((i * 0.618034) % 1) - 0.5), 3));
    g.world.add(new THREE.Points(pts, new THREE.PointsMaterial({ color: 0xffffff, size: 0.05 })), { at: [-0.5, 1.2, -2] });
    g.world.add(new THREE.Points(pts, new THREE.PointsMaterial({ color: 0xffffff, size: 0.05, transparent: true })), { at: [1, 1.2, -2] });
    g.world.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0xff2020 })), { at: [2.5, 1.2, -2] });
    g.world.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0xff2020, transparent: true })), { at: [4, 1.2, -2] });
    g.world.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), new THREE.MeshStandardMaterial({ color: 0x30a040, wireframe: true })), { at: [0, 2.8, -2], solid: false });
    g.cam.tripod([0, 1.7, 3.8], [0, 1.3, -1.5]);
  },
};

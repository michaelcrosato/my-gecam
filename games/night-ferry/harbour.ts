import { THREE, sign, type Game } from 'gecam';

// Port Alder. Metres, north is -Z. The road comes down from the hill in the north, the barrier stands at z -9, the quay ends at z 20,
// the ferry lies with its stern there, and behind two moles begins the sea.

type Way = [number, number][];
/** The middle line of the road. Cars keep to their lane, 1.5 m to the right of it: at the barrier that is x 0. */
export const ROAD: Way = [[-36, -190], [-34, -160], [-27, -128], [-14, -95], [-3.5, -66], [1, -48], [1.5, -38], [1.5, -33]];
/** Where the middle of a car stands at the barrier, and where the next one waits. */
export const FRONT = -15.5, WAIT = -29.5;
/** Where the four stand on the ferry, and the two who are held in the bay. */
export const DECK: Way = [[-2.5, 52], [2.5, 52], [-2.5, 45], [2.5, 45]], BAY: Way = [[-19, -9.8], [-19, -5]];
/** From the barrier into each place of the bay, well clear of the thin gate post at [-2.9, -9], and from there round the barrier to the ferry, if somebody is let go after all. */
export const TO_BAY: Way[] = [
  [[0, FRONT], [-0.6, -13.6], [-3.4, -10.9], [-8, -9.8], [-19, -9.8]],
  [[0, FRONT], [-0.6, -13.6], [-3.4, -11], [-7.6, -9.4], [-11.5, -7], [-15, -5.3], [-19, -5]],
];
export const OUT_OF_BAY: Way = [[-25, -5], [-30.5, -1.5], [-31, 4], [-26, 8], [-15, 7.2]];
const SEA = -1.6;

/** A box whose pictures keep their size: `per` metres for one repeat. */
function box(w: number, h: number, d: number, m: THREE.Material, per = (m.userData.metres as number | undefined) ?? 2) {
  const geo = new THREE.BoxGeometry(w, h, d), p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const side = Math.abs(n.getX(i)) > 0.5, top = Math.abs(n.getY(i)) > 0.5;
    uv.setXY(i, (side ? p.getZ(i) : p.getX(i)) / per, (top ? p.getZ(i) : p.getY(i)) / per);
  }
  return new THREE.Mesh(geo, m);
}
const paint = (color: string, roughness = 0.55) => new THREE.MeshStandardMaterial({ color, roughness });
/** Something that glows. `keen`: so small and far away that it would be lost, and has to be seen all the same. */
export const glow = (color: string, cd: number, keen = false) => {
  const m = new THREE.MeshStandardMaterial({ color: '#050505', emissive: color, emissiveIntensity: cd });
  if (keen) m.userData.surface = { keen: true };
  return m;
};
/** Letters on a board. */
function lettering(text: string, w: number, h: number, ink: string, ground: string) {
  const c = new OffscreenCanvas(1024, Math.round(1024 * h / w)), x = c.getContext('2d')!;
  sign(() => {
    x.fillStyle = ground; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = ink; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `bold ${c.height * 0.72}px sans-serif`;
    x.fillText(text, c.width / 2, c.height * 0.54, c.width * 0.94);
  });
  const map = new THREE.CanvasTexture(c as unknown as HTMLCanvasElement); map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: 0.6 }));
}

/** Things in the trunks that the library does not have. */
export const OWN: Record<string, (g: Game) => THREE.Object3D> = {
  /** A surveyor's measuring staff, red and white. */
  staff() {
    const c = new OffscreenCanvas(220, 4), x = c.getContext('2d')!; for (let i = 0; i < 11; i++) { x.fillStyle = i % 2 ? '#d8d2c2' : '#a82a1c'; x.fillRect(i * 20, 0, 20, 4); }
    return new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.045, 0.03), new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(c as unknown as HTMLCanvasElement), roughness: 0.6 }));
  },
  /** A doctor's bag of brown leather: wide below, a brass frame above, a lock, a handle. */
  bag() {
    const all = new THREE.Group(), leather = new THREE.MeshStandardMaterial({ color: '#2a1509', roughness: 0.42 }), brass = new THREE.MeshStandardMaterial({ color: '#b08a3c', roughness: 0.3, metalness: 0.9 });
    const side = new THREE.Shape(); side.moveTo(-0.1, 0); side.lineTo(0.1, 0); side.bezierCurveTo(0.125, 0.1, 0.1, 0.17, 0.022, 0.235); side.lineTo(-0.022, 0.235); side.bezierCurveTo(-0.1, 0.17, -0.125, 0.1, -0.1, 0);
    const body = new THREE.ExtrudeGeometry(side, { depth: 0.36, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.02, bevelSegments: 3, curveSegments: 10 }); body.rotateY(Math.PI / 2); body.translate(-0.18, 0.012, 0); all.add(new THREE.Mesh(body, leather));
    const part = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); all.add(mesh); return mesh; };
    part(new THREE.BoxGeometry(0.37, 0.016, 0.05), brass, 0, 0.252, 0); part(new THREE.BoxGeometry(0.05, 0.05, 0.062), brass, 0, 0.235, 0); part(new THREE.TorusGeometry(0.062, 0.011, 8, 20, Math.PI), leather, 0, 0.262, 0);
    all.scale.setScalar(0.86); return all;
  },
  /** A rope that has been in the water. */
  rope(g) {
    const rope = g.props.add('rope_coil', { at: [0, -60] });
    rope.scale.setScalar(0.72); rope.traverse((o) => { if (o instanceof THREE.Mesh) { const m = (o.material as THREE.MeshStandardMaterial).clone(); m.color.multiplyScalar(0.2); m.roughness = 0.22; o.material = m; } });
    return rope;
  },
  /** Her school books: a row that is short enough for the wagon. */
  books(g) { const row = g.props.add('book_row', { at: [0, -60] }); row.scale.setScalar(0.72); return row; },
  /** An armful of firewood: round logs with their bark on, rings at the cut ends. */
  wood() {
    const paint = (w: number, h: number, draw: (x: OffscreenCanvasRenderingContext2D) => void) => { const c = new OffscreenCanvas(w, h); draw(c.getContext('2d')!); return new THREE.CanvasTexture(c as unknown as HTMLCanvasElement); };
    const bark = new THREE.MeshStandardMaterial({ roughness: 0.95, map: paint(64, 32, (x) => { x.fillStyle = '#4a3524'; x.fillRect(0, 0, 64, 32); for (let i = 0; i < 46; i++) { x.fillStyle = i % 3 ? '#2b1d12' : '#6b5138'; x.fillRect((i * 23) % 64, (i * 13) % 32, 2 + (i % 2), 5 + ((i * 7) % 11)); } }) });
    const end = new THREE.MeshStandardMaterial({ roughness: 0.8, map: paint(64, 64, (x) => { x.fillStyle = '#c8a070'; x.fillRect(0, 0, 64, 64); x.strokeStyle = '#8f6a3e'; for (let i = 4; i < 30; i += 5) { x.beginPath(); x.arc(31, 33, i, 0, 7); x.stroke(); } }) });
    const all = new THREE.Group();
    for (const [x, y, turn, r] of [[-0.13, 0.06, 0.05, 0.062], [0, 0.055, -0.06, 0.056], [0.125, 0.06, 0.04, 0.064], [-0.065, 0.162, -0.05, 0.058], [0.065, 0.16, 0.08, 0.06]]) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.93, 0.33, 12), [bark, end, end]); log.rotation.set(Math.PI / 2, 0, turn, 'ZXY'); log.position.set(x, y, turn * 0.3); all.add(log);
    }
    all.scale.setScalar(0.84); return all;
  },
  /** A pair of yellow rubber boots. */
  boots() {
    const all = new THREE.Group(), yellow = new THREE.MeshStandardMaterial({ color: '#c79a12', roughness: 0.32 }), black = new THREE.MeshStandardMaterial({ color: '#0c0c0b', roughness: 0.7 });
    for (const side of [-1, 1]) {
      const boot = new THREE.Group(), part = (geo: THREE.BufferGeometry, m: THREE.Material, y: number, z: number) => { const mesh = new THREE.Mesh(geo, m); mesh.position.set(0, y, z); boot.add(mesh); return mesh; };
      part(new THREE.CylinderGeometry(0.062, 0.05, 0.22, 16), yellow, 0.17, 0.05); part(new THREE.CylinderGeometry(0.055, 0.055, 0.004, 16), black, 0.281, 0.05); part(new THREE.SphereGeometry(1, 16, 10), yellow, 0.055, -0.03).scale.set(0.05, 0.048, 0.125); part(new THREE.BoxGeometry(0.088, 0.02, 0.24), black, 0.012, -0.03);
      boot.position.x = side * 0.072; boot.rotation.y = side * -0.12; all.add(boot);
    }
    return all;
  },
};
/** Hangs wet seaweed over a thing: brown ribbons that lie across its top and hang down on both sides, and the little bladders on them. */
export function weed(on: THREE.Object3D, much = 16) {
  const size = new THREE.Box3().setFromObject(on), mid = on.worldToLocal(size.getCenter(new THREE.Vector3())), r = Math.min(size.max.x - size.min.x, size.max.z - size.min.z) / 2, top = on.worldToLocal(new THREE.Vector3(0, size.max.y, 0)).y, high = size.max.y - size.min.y;
  const wet = new THREE.MeshStandardMaterial({ color: '#2c2a0e', roughness: 0.22, side: THREE.DoubleSide }), at: number[] = [], index: number[] = [], beads: THREE.Vector3[] = [];
  for (let i = 0; i < much; i++) {
    const a = i * 0.83 + 0.3, out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), across = new THREE.Vector3(-out.z, 0, out.x), aside = (((i * 5) % 7) / 3 - 1) * r * 0.7, half = Math.sqrt(r * r - aside * aside) * 1.03, wide = 0.011 + (i % 4) * 0.005;
    const drop = (k: number) => Math.min(high * 0.85, 0.05 + ((i * k) % 5) * 0.035), left = drop(3), right = drop(7), lift = 0.008 + (i % 5) * 0.006;
    const line = new THREE.CatmullRomCurve3([[-1.1, -left], [-1.07, -left * 0.5], [-0.97, 0.002], [-0.5, lift], [0, lift + 0.006], [0.5, lift], [0.97, 0.002], [1.07, -right * 0.5], [1.1, -right]].map(([k, y]) => mid.clone().setY(top + y).addScaledVector(out, k * half).addScaledVector(across, aside + Math.sin(k * 5 + i) * 0.012)));
    const first = at.length / 3, points = line.getPoints(26);
    points.forEach((p, n) => {
      const w = wide * (0.55 + 0.45 * Math.sin((n / 26) * Math.PI)) * (1 + 0.35 * Math.sin(n * 2.3 + i)), roll = Math.sin(n * 0.7 + i * 2) * 0.5;
      for (const side of [-1, 1]) at.push(p.x + across.x * w * side, p.y + roll * w * side * 0.8, p.z + across.z * w * side);
      if (n) { const k = first + n * 2; index.push(k - 2, k - 1, k, k, k - 1, k + 1); }
      if ((n * 3 + i) % 11 === 0) beads.push(p);
    });
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); geo.setIndex(index); geo.computeVertexNormals(); on.add(new THREE.Mesh(geo, wet));
  const bladders = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0085, 7, 5), new THREE.MeshStandardMaterial({ color: '#4a4214', roughness: 0.25 }), beads.length);
  beads.forEach((p, i) => bladders.setMatrixAt(i, new THREE.Matrix4().makeScale(1, 0.8, 1.5).setPosition(p))); on.add(bladders);
}

export function harbour(g: Game) {
  const sea = g.place.sea({ waves: 1.1, level: SEA, color: 'harbour', lee: [{ at: [0, 55], radius: 80, to: 0.1 }] });
  const put = (o: THREE.Object3D, x: number, y: number, z: number, more: object = {}) => g.world.add(o, { at: [x, y, z], ...more });
  land(g, put);

  // ---- the edge of the quay, and what lies about on it
  for (let x = -27; x <= 27; x += 3) g.props.add(x === 15 ? 'quay_stone_ladder' : 'quay_stone', { at: [x, SEA, 20.6], facing: 90 });
  for (const x of [-26, -14, 10, 24]) g.props.add('bollard', { at: [x, 19.4], facing: 180 });
  for (const [id, x, z, f] of [
    ['lobster_pot', -12, 15, 20], ['lobster_pot', -12.7, 16.1, 95], ['lobster_pot', -11.2, 16.3, 10], ['net_heap', -14.5, 15.5, 40], ['rope_coil', 11, 17.5, 0], ['anchor', -8.5, 17.5, 70],
    ['fish_crate', 11.5, 11, 5], ['fish_crate', 12.5, 11.2, 12], ['fish_crate_full', 12, 12.2, 90], ['pallet', 15, 6, 15], ['pallet', -10, 4, 80],
    ['oil_drum_rusty', 12.5, -3.5, 0], ['oil_drum_blue', 13.2, -3.1, 50], ['oil_drum_red', 12.9, -2.4, 120], ['trash_can_metal', 4.9, -2.4, 10],
    ['traffic_cone', -3.4, -19, 20], ['traffic_cone', -3.5, -24, 70], ['traffic_cone', 3.9, -18, 30],
  ] as const) g.props.add(id, { at: [x, z], facing: f });
  for (const [x, y, z] of [[-12, 0.42, 15.1], [-12.4, 0.42, 16.1], [-12.1, 0.84, 15.6]]) g.props.add('lobster_pot', { at: [x, y, z], facing: x * 40 });
  const white = paint('#c9c6b8', 0.7);
  g.props.add('life_ring_board', { at: [17.2, 1.5, 18.6], facing: 0 }); for (const dx of [-0.4, 0.4]) put(box(0.08, 1.6, 0.08, white), 17.2 + dx, 0.8, 18.5);
  g.props.add('sign_board', { at: [4.4, -19.5], facing: 0, words: 'FERRY 9:40 PM\nSTOP HERE' });
  put(box(3.2, 0.01, 0.35, white), 0, 0.012, FRONT + 3.2, { solid: false });                              // the line to stop at

  // ---- the barrier, the booth, the lamps. `at` of the gate is the middle of its free way: the yellow post stands at x 2.9, the thin one at -2.9
  const gate = g.props.opens('boom_gate', { at: [0, -9], facing: 0, width: 5.6, prompt: false });
  const post = new THREE.Object3D(); put(post, 3, 1.1, -9, { solid: false });
  const house = g.props.add('guard_booth', { at: [7.4, -6.6], facing: 270 });
  const bulb = g.light.lamp({ kind: 'bulb', lm: 2200, kelvin: 2700, at: [7.4, 2.35, -6.6] }), pull = new THREE.Object3D(); put(pull, 5.8, 1.3, -6.6, { solid: false });
  const [mine] = [[4.9, -12.6, 270], [-14, -14.5, 180], [15.6, 16.6, 90], [-7, 18.3, 90], [5.5, -44, 270]].map(([x, z, f]) => g.props.add('street_lamp_arm', { at: [x, z], facing: f, lit: true }));
  const work = g.props.add('work_light', { at: [5.2, -14.6], facing: [0, -16.6], lit: true });
  /** All the light at the barrier goes by one switch in the booth. */
  const lights = [bulb, ...mine.userData.lamps, ...work.userData.lamps] as { on: boolean }[], booth = { house, pull, stand: [4.6, -6.6] as [number, number], get on() { return lights[0].on; }, set on(v) { for (const l of lights) l.on = v; } };

  // ---- the bay: a shed of corrugated iron with a lamp over its door, and Lou, who looks after whoever is held
  put(box(15, 5, 8, g.props.material('metal_corrugated')), -19, 2.5, -19.5); put(box(15.6, 0.2, 8.8, paint('#2b2a28')), -19, 5.1, -19.4);
  put(box(3.6, 3.4, 0.1, g.props.material('shutter_rusty')), -17, 1.7, -15.46, { solid: false });
  put(lettering('BAY 2', 2.2, 0.6, '#d8d3c2', '#22303a'), -17, 4.1, -15.44, { facing: 180, solid: false });
  g.light.lamp({ kind: 'bulb', lm: 2600, kelvin: 3000, at: [-20.5, 4.0, -15.1] });
  const lou = g.people.add('guard_woman', { at: [-12.4, -13], facing: 120, name: 'Lou', voice: 'woman_young', doing: 'hands_in_pockets' });

  // ---- the jetty and the rescue boat. By night nothing of hers lights the water: a beam far ahead, a wide one for the waves before the bow
  for (let i = 0; i < 4; i++) g.props.add('jetty', { at: [20.5, -0.95, 22 + 3 * i], facing: 180 });
  const launch = g.vehicles.add('boat_rescue', { at: [22.9, 28], facing: 180, moored: true, parked: true, name: 'Rescue 2', tune: { rudder: 1.6 } });      // she answers the wheel at low speed too: one has to come alongside somebody
  const beams = ([[12000, 24, 0.95, -0.075], [3200, 115, 1.25, -0.42]] as const).map(([lm, angle, y, down]) => {
    const beam = g.light.lamp({ kind: 'spot', lm, angle, soft: 0.6, kelvin: 3500 }); beam.position.set(0, y, -3.35); beam.rotation.x = down; beam.on = false; launch.object.add(beam); return beam;
  });
  g.vehicles.add('boat_fishing', { at: [-20, 24.6], facing: 90, moored: true, parked: true });

  // ---- the moles, a red and a green light on their heads, and the bell outside
  for (const side of [-1, 1]) {
    const head = [side * 24 + 2, 118], foot = [side * 112, 30], dx = foot[0] - head[0], dz = foot[1] - head[1], turn = THREE.MathUtils.radToDeg(Math.atan2(dx, dz));
    put(box(7, 4.2, Math.hypot(dx, dz), g.props.material('wall_stone_dark'), 2), (head[0] + foot[0]) / 2, SEA + 0.1, (head[1] + foot[1]) / 2, { facing: 180 - turn });
    const color = side < 0 ? '#20ff60' : '#ff3018';
    put(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 4.4, 10), white), head[0], 2.6, head[1]);
    put(new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), glow(color, 6000, true)), head[0], 5, head[1], { solid: false });
    g.light.lamp({ kind: 'bulb', lm: 900, color, bare: true, at: [head[0], 5, head[1]] });
  }
  const bell = sea.float(g.props.add('buoy_red', { at: [-14, 198] }), { upright: 0.85 });
  const red = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), glow('#ff2a14', 7000, true)); red.position.y = 1.75; red.userData.rays = false; bell.add(red);
  g.sound.play('bell_buoy', { at: bell });
  g.every(1.1, () => { red.visible = !red.visible; });

  const ferry = ship(g), benny = g.people.add('worker_dungarees', { at: [-4.9, 23.2], facing: 0, name: 'Benny', voice: 'man_young', doing: 'wait' });
  return { sea, gate, post, booth, launch, beams, ferry, lou, benny };
}

/** The apron of the quay, the hill behind it with the road, and a few houses up there. */
function land(g: Game, put: (o: THREE.Object3D, x: number, y: number, z: number, more?: object) => void) {
  const asphalt = g.props.material('asphalt_cracked');
  put(box(84, 1.2, 50.3, asphalt), 0, -0.6, -6.85, { surface: 'asphalt' });
  const roadX = (z: number) => {
    for (let i = 1; i < ROAD.length; i++) if (z <= ROAD[i][1]) { const [a, b] = [ROAD[i - 1], ROAD[i]], t = THREE.MathUtils.clamp((z - a[1]) / (b[1] - a[1]), 0, 1); return a[0] + (b[0] - a[0]) * t; }
    return 1.5;
  };
  const height = (x: number, z: number) => {
    const up = THREE.MathUtils.smoothstep(Math.abs(x - roadX(z)), 9, 62) * THREE.MathUtils.smoothstep(-z, 26, 80) * 17;
    const shore = THREE.MathUtils.smoothstep(z, -22, 14) * THREE.MathUtils.smoothstep(Math.abs(x), 41, 52) * 5;
    return -0.12 + up + Math.sin(x * 0.31 + z * 0.17) * Math.min(0.5, up * 0.12) - shore;
  };
  const geo = new THREE.PlaneGeometry(300, 230, 75, 58); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, -97);
  for (let i = 0, p = geo.attributes.position, uv = geo.attributes.uv; i < p.count; i++) { p.setY(i, height(p.getX(i), p.getZ(i))); uv.setXY(i, p.getX(i) / 2, p.getZ(i) / 2); }
  geo.computeVertexNormals(); put(new THREE.Mesh(geo, g.props.material('lawn_mown')), 0, 0, 0, { surface: 'grass' });

  /** A strip that follows the road, `side` metres beside its middle. */
  const strip = (half: number, side: number, y: number, m: THREE.Material) => {
    const at: number[] = [], uv: number[] = [], index: number[] = [];
    for (let z = -195, n = 0; z <= -31; z += 2, n++) {
      const x = roadX(z) + side; at.push(x - half, y, z, x + half, y, z); uv.push(-half / 2, z / 2, half / 2, z / 2);
      if (n) index.push(n * 2 - 2, n * 2, n * 2 - 1, n * 2 - 1, n * 2, n * 2 + 1);
    }
    const s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); s.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); s.setIndex(index); s.computeVertexNormals();
    return new THREE.Mesh(s, m);
  };
  put(strip(4, 0, 0, asphalt), 0, 0, 0, { surface: 'asphalt' });
  for (const [half, side, color] of [[0.07, 0, '#c29a2c'], [0.06, -3.6, '#c9c6b8'], [0.06, 3.6, '#c9c6b8']] as const) put(strip(half, side, 0.02, paint(color, 0.7)), 0, 0, 0, { solid: false });

  const dark = paint('#26241f', 0.9), lit = glow('#ffb560', 90);
  for (const [x, z, w] of [[-62, -70, 9], [-84, -102, 8], [38, -84, 10], [60, -120, 8], [22, -140, 9], [84, -72, 8], [-48, -46, 8]]) {
    const house = new THREE.Group(), roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.74, 3.4, 4), dark), walls = box(w, 5, 7, dark);
    roof.rotation.y = Math.PI / 4; roof.position.y = 6.3; walls.position.y = 2.1; house.add(walls, roof);
    for (const [wx, wy] of [[-w * 0.27, 1.6], [w * 0.2, 1.6], [w * 0.2, 3.6]]) if (g.rng.chance(0.7)) { const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.1), lit); pane.position.set(wx, wy, 3.52); house.add(pane); }
    put(house, x, height(x, z), z, { facing: 180 });
  }
}

/** The ferry: a car deck at the height of the quay, open at the stern, and over it a saloon with lit windows. Its origin is the middle of the stern, +Z the bow. */
function ship(g: Game) {
  const object = new THREE.Group(), hull = paint('#16241f', 0.5), deck = paint('#2c3330', 0.75), rust = g.props.material('metal_rust');
  const cream = (g.props.material('aircraft_skin') as THREE.MeshStandardMaterial).clone(); cream.color.set('#cfc6a8'); cream.roughness = 0.7;          // riveted plates under many coats of paint
  const add = <T extends THREE.Object3D>(m: T, x: number, y: number, z: number, turn = 0) => { m.position.set(x, y, z); m.rotation.y = turn; object.add(m); return m; };
  const outline = new THREE.Shape(); outline.moveTo(-6, 0); outline.lineTo(6, 0); outline.lineTo(6, 36); outline.quadraticCurveTo(5.4, 46, 0, 51); outline.quadraticCurveTo(-5.4, 46, -6, 36); outline.lineTo(-6, 0);
  const body = new THREE.ExtrudeGeometry(outline, { depth: 3.6, bevelEnabled: false, curveSegments: 8 }); body.rotateX(Math.PI / 2); add(new THREE.Mesh(body, hull), 0, 0, 0);
  add(box(11.4, 0.04, 38, deck), 0, 0.02, 19);
  for (const x of [-5.85, 5.85]) { add(box(0.3, 1.2, 37, cream), x, 0.6, 18.5); add(box(0.34, 0.3, 37, rust), x, -0.35, 18.5); add(box(0.4, 4.6, 27, cream), x, 2.3, 22.5); }   // sides
  add(box(12, 4.6, 0.4, cream), 0, 2.3, 36.2); add(box(12.2, 0.3, 30, cream), 0, 4.75, 21.5);                                            // wall at the bow, upper deck
  add(box(8.6, 2.6, 15, cream), 0, 6.2, 24); add(box(7.2, 2.3, 5, cream), 0, 8.65, 29); add(box(9.4, 0.16, 7, deck), 0, 9.9, 28.6);      // saloon, bridge
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 3.6, 16), paint('#7a2018')), 0, 9.2, 19.5); add(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 7, 8), cream), 0, 13, 27);
  const warm = glow('#ffc070', 220), west = -Math.PI / 2, pane = new THREE.PlaneGeometry(1.3, 0.85), hole = new THREE.CircleGeometry(0.17, 12);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) add(new THREE.Mesh(pane, warm), side * 4.32, 6.4, 18.2 + i * 2.3, -west * side);
    for (let i = 0; i < 9; i++) add(new THREE.Mesh(hole, warm), side * 6.07, 3.1, 11 + i * 2.8, -west * side);
    add(box(0.06, 0.06, 29.4, cream), side * 6, 5.9, 21.3); add(box(0.06, 0.06, 29.4, cream), side * 6, 5.4, 21.3); for (let i = 0; i < 8; i++) add(box(0.06, 1, 0.06, cream), side * 6, 5.4, 6.8 + i * 4.1);
  }
  for (const x of [-2.7, 0, 2.7]) add(new THREE.Mesh(pane, warm), x, 6.4, 16.48, Math.PI);
  for (const z of [6.6, 36]) add(box(12, 0.06, 0.06, cream), 0, 5.9, z);
  add(lettering('GANNET QUEEN', 6.4, 0.72, '#e6dfc6', '#16241f'), 0, 5.15, 6.44, Math.PI);

  // the car deck from inside: ribs, beams, pipes, marks on the floor
  const many = (w: number, h: number, d: number, m: THREE.Material, places: [number, number, number][]) => { const all = new THREE.InstancedMesh(new THREE.BoxGeometry(w, h, d), m, places.length); places.forEach((p, i) => all.setMatrixAt(i, new THREE.Matrix4().setPosition(...p))); object.add(all); };
  const frames = Array.from({ length: 11 }, (_, i) => 10 + i * 2.5), white = paint('#a8a394', 0.8), steel = paint('#8d8468', 0.65);
  many(0.24, 4.5, 0.14, steel, frames.flatMap((z) => [[-5.52, 2.25, z], [5.52, 2.25, z]] as [number, number, number][])); many(11.2, 0.3, 0.14, steel, frames.map((z) => [0, 4.44, z]));
  many(0.1, 0.01, 2.2, white, frames.flatMap((z) => [[-0.5, 0.045, z + 1], [0.5, 0.045, z + 1]] as [number, number, number][])); many(0.5, 0.12, 0.14, paint('#b58a1e', 0.7), [[-1.6, 0.1, 35], [-3.4, 0.1, 35], [1.6, 0.1, 35], [3.4, 0.1, 35]]);
  for (const [x, y, r, color] of [[-4.9, 4.12, 0.09, '#6f6a58'], [4.7, 4.15, 0.07, '#6f6a58'], [-5.25, 3.3, 0.05, '#7a2018'], [5.25, 1.1, 0.04, '#6f6a58']] as const) { const pipe = add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, 27, 8), paint(color, 0.5)), x, y, 22.5); pipe.rotation.x = Math.PI / 2; }
  add(lettering('ENGINES OFF   NO SMOKING', 3.6, 0.34, '#7a1c12', '#c9c2a8'), 0, 3.5, 35.96, Math.PI); add(box(1.1, 2.1, 0.06, rust), -3.9, 1.05, 35.95); add(box(1.1, 0.5, 0.05, rust), 3.2, 0.3, 35.96);

  // light: tubes over the cars, two floods at the stern, the masthead
  for (const [z, lm, flicker] of [[11.2, 5200, 0], [21.2, 3600, 0.3], [31.2, 5200, 0]]) { const tube = g.light.lamp({ kind: 'tube', lm, kelvin: 4600, size: 2.4 }); tube.flicker = flicker; add(tube, 0, 4.08, z);          // below the beams, or they swallow it, and the lit mouth of the ship is what one sees from the quay
     add(box(2.5, 0.06, 0.1, glow('#d8ffe8', lm / 7)), 0, 4.16, z); }
  for (const x of [-4.6, 4.6]) { const flood = add(g.light.lamp({ kind: 'spot', lm: 9000, angle: 75, soft: 0.6, kelvin: 3400 }), x, 4.3, 6.3); flood.rotation.set(-0.75, 0, 0); }
  for (const [r, y, z, cd] of [[0.16, 16.6, 27, 9000], [0.14, 6.3, 6.3, 7000]]) add(new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), glow('#fff4dc', cd, true)), 0, y, z).userData.rays = false;

  g.world.add(object, { at: [0, 0, 21.2], moves: true, surface: 'metal' });
  for (const [id, x, y, z, f] of [['life_ring_board', 5.36, 1.9, 16.2, 270], ['life_ring_board', -5.36, 1.9, 26.2, 90], ['oil_drum_rusty', 5, 0.04, 33.6, 30], ['oil_drum_blue', 4.9, 0.04, 32.7, 200], ['rope_coil', -4.9, 0.04, 18.4, 60], ['pallet', -4.7, 0.04, 33.2, 90],
    ['lobster_pot', -4.7, 0.19, 33, 85], ['lobster_pot', -4.75, 0.6, 33.1, 95], ['fish_crate', 4.9, 0.04, 12.4, 92], ['fish_crate', 4.85, 0.31, 12.5, 84], ['extinguisher', -5.2, 0.04, 12.6, 90], ['net_heap', 4.8, 0.04, 21.6, 80]] as const) g.props.add(id, { on: object, at: [x, y, z], facing: f });
  const ramp = new THREE.Group(), plate = box(7.6, 0.07, 2.6, rust); plate.position.z = -0.9; ramp.add(plate); g.world.add(ramp, { at: [0, 0.02, 21.1], moves: true, surface: 'metal' });
  const engine = g.sound.engine('boat', object); engine.rpm = 620; engine.load = 0.3;
  g.fx.stream('exhaust', add(new THREE.Object3D(), 0, 11.1, 19.5), { size: 1.6 });
  return { object, ramp };
}

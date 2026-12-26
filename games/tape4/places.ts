import { THREE } from 'gecam';

const RAD = Math.PI / 180;
type P3 = [number, number, number];

/**
 * The clearing of the figures: five of them, as tall as people, round a cairn with candles. Whoever comes up the trail sees them black against the light, and their shadows stand in the trees behind.
 * `out(i)` puts out one candle after the other; with the last one the light in the middle is gone as well.
 */
export function clearing(g: any, woods: any, [cx, cz]: readonly [number, number]): { middle: { x: number; z: number }; flames: any[]; bundles: any[]; ring: [number, number][]; out(i: number): void } {
  const around = (heading: number, metres: number): [number, number] => [cx + Math.sin(heading * RAD) * metres, cz - Math.cos(heading * RAD) * metres], ring: [number, number][] = [], flames: any[] = [], bundles: any[] = [];
  /** Peeled sticks: paler than what lies about in a wood, so that a lamp finds them. */
  const peeled = (o: any): any => { o.traverse((m: any) => { if (m.isMesh && m.material.name === 'bark') { const x = m.material.clone(); delete x.userData.gid; x.color.multiplyScalar(1.8); m.material = x; } }); return o; }, lamps: any[] = [];
  g.props.add('stone_cairn', { at: [cx, cz], scale: 1.5 });
  // the trail comes in at 233 degrees and goes on at 331: there nobody stands in the way
  for (const [heading, metres, size] of [[14, 3.7, 3], [62, 4, 3.4], [112, 3.7, 2.8], [164, 4.1, 3.2], [284, 4, 2.9]] as const) {
    const at = around(heading, metres); ring.push(at); peeled(g.props.add('twig_figure', { at, facing: [cx, cz], scale: size })); flames.push(g.props.add('candle_stub', { at: around(heading + 3, metres - 0.75), lit: true, scale: 1.4 }));
    const [x, z] = around(heading + 6, metres - 0.8), l = g.light.lamp({ kind: 'bulb', lm: 60, kelvin: 1850, radius: 0.03, at: [x, woods.height(x, z) + 0.28, z], bare: true }); l.flicker = 0.18; g.scene.add(l); lamps.push(l);
  }
  for (const [heading, metres] of [[40, 0.75], [150, 0.9], [215, 0.7], [320, 0.85]] as const) flames.push(g.props.add('candle_stub', { at: around(heading, metres), lit: true, scale: 1.4 }));
  // a candle has 13 lumens, which this tape hardly sees: before each figure and in the middle they shine for more than they are
  const middle = g.light.lamp({ kind: 'bulb', lm: 140, kelvin: 1850, radius: 0.05, at: [cx + 0.35, woods.height(cx, cz) + 0.5, cz + 0.75], bare: true }); middle.flicker = 0.16; g.scene.add(middle);
  for (const [heading, metres, high, size] of [[250, 3.1, 2.75, 1.5], [205, 2.7, 3.2, 1.8], [320, 3, 2.9, 1.6], [350, 4.6, 3.3, 1.7], [90, 2.6, 3.1, 1.5], [38, 3, 3.5, 2], [140, 5, 3, 1.6], [262, 5.4, 3.2, 1.8]] as const) {
    const [x, z] = around(heading, metres); bundles.push(peeled(g.props.add('twig_bundle', { at: [x, woods.height(x, z) + high, z], facing: heading * 3, scale: size, solid: false })));
  }
  return { middle: { x: cx, z: cz }, flames, bundles, ring, out(i) {
    const f = flames[i]; for (const l of f?.userData.lamps ?? []) l.on = false; f?.traverse((o: any) => { if (o.isMesh && o.material.name === 'flame') o.visible = false; }); if (lamps[i]) lamps[i].on = false; middle.level = Math.max(0, 1 - (i + 1) / flames.length); if (i >= flames.length - 1) middle.on = false;
  } };
}

/**
 * The room upstairs in the old house, with a lantern on a crate behind the window to the front. Whoever comes from below sees the lit ceiling through it, and black against that whoever stands between.
 * `light(0..1)`; `behind`: where one stands in the window; `aside`: where one is out of it; `window`: the middle of the pane; `before`: half a metre outside of it; `exit`: a step inside the door, from where
 * one goes on after a death. The leaf stands wide open there and nothing lies in the way: whoever has the keys must be able to run.
 */
export function upstairs(g: any, house: any): { light(level: number, flicker?: number): void; level: number; window: any; before: any; behind: P3; aside: P3; exit: P3; lantern: any } {
  const w = house.windows.find((q: any) => q.name === 'window5')!, y = house.spots.child.y as number, look = (w.facing as number) * RAD, fx = Math.sin(look), fz = -Math.cos(look);
  // the opening itself is the lamp that lets the sky in
  let near = 1.6; const pos = new THREE.Vector3(), window = new THREE.Vector3(); house.object.updateWorldMatrix(true, true);
  house.object.traverse((o: any) => { if (!o.isLamp || o.kind !== 'window') return; o.getWorldPosition(pos); const d = Math.hypot(pos.x - w.at.x, pos.z - w.at.z); if (pos.y > y && d < near) { near = d; window.copy(pos); } });
  const inside = (metres: number, side = 0, up = 0): P3 => [window.x - fx * metres - fz * side, y + up, window.z - fz * metres + fx * side];
  // the lantern on a crate beside the door, at the foot of the bed; the broken chair that came with the house lay between door and keys
  const door = house.door('landing', 'child'), into = door.sides[door.rooms[0] === 'child' ? 0 : 1].clone().sub(door.position).setY(0).normalize(), hinge = door.object.getWorldPosition(new THREE.Vector3()), off = door.position.clone().sub(hinge).setY(0).normalize();
  door.open(0.05); for (const { object } of g.world.near(door.position, 2.4)) if (object.name === 'chair_broken') g.world.remove(object);
  const { x: lx, z: lz } = door.position.clone().addScaledVector(off, 0.95).addScaledVector(into, 0.4), out = door.position.clone().addScaledVector(into, 1.06), crate = g.props.add('crate_wood', { at: [lx, y, lz], facing: 200 }), top = new THREE.Box3().setFromObject(crate).max.y, lantern = g.props.add('lantern_kerosene', { at: [lx, top, lz], lit: true });
  const glow = g.light.lamp({ kind: 'bulb', lm: 2400, kelvin: 2050, radius: 0.03, at: [lx, top + 0.17, lz], bare: true }); g.scene.add(glow); const all = [glow, ...(lantern.userData.lamps ?? [])] as any[];
  const room = { level: 1, lantern, window, before: window.clone().add(new THREE.Vector3(fx * 0.5, 0, fz * 0.5)), behind: inside(0.75, 0.05), aside: inside(1.5, 1.6), exit: [out.x, y, out.z] as P3, light(level: number, flicker = 0.12) { room.level = level; for (const l of all) { l.on = level > 0.01; l.level = level; l.flicker = flicker; } } };
  room.light(1); return room;
}

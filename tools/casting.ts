import { game, THREE, type Game } from 'gecam';

/** Films one person for `gecam person`, the way a screen test is done: near, talking, by a lamp, walking, from behind, sitting, and close while he speaks. The name is filled in by the tool. */
const WHO = '/* WHO */';
const box = (g: Game, look: string, size: [number, number, number], at: [number, number, number]) => {
  const q = new THREE.BoxGeometry(...size), uv = q.attributes.uv, [w, h, d] = size, S = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * S[i >> 2][0], uv.getY(i) * S[i >> 2][1]);
  return g.world.add(new THREE.Mesh(q, g.props.material(look, { metres: 1 })), { at });
};
export default game({
  title: 'CASTING', camera: 'hi8', faces: 'shown', date: '1994-09-18 13:10', weather: 'overcast', controls: 'walk', assets: [WHO, 'concrete_grey', 'brick_red', 'sedan_us', 'chair_school'],
  build(g) {
    const scene = g.args.scene ?? 'near', night = scene === 'lamp'; if (scene !== 'near') { g.sky.time = night ? '1994-10-21 23:30' : '1994-09-18 15:10'; g.sky.change(night ? 'clear' : 'broken', 0); } if (night) g.cam.lamp = true;
    box(g, 'concrete_grey', [60, 0.4, 60], [0, -0.2, 0]); box(g, 'brick_red', [16, 5, 0.4], [0, 2.5, -5]); g.vehicles.add('sedan_us', { at: [2.6, -3.6], facing: 80 });
    const p = g.people.add(WHO, { at: [0, -1.5], facing: 180 }), tall = p.object.scale.y * 1.8; p.lookAt([0.3, 1.6, 4]);
    const says = (text: string) => { if ((p as any).voice !== 'none') g.after(0.3, () => { p.say(text); }); }; // creatures have no words
    if (scene === 'near') g.cam.tripod([0.25, tall * 0.9, -0.15], [0, tall * 0.875, -1.5]);
    else if (scene === 'speaks') { const high = (p as any).body_.height as number; g.cam.tripod([0.22, high * 0.93, -0.15], [0, high * 0.915, -1.5]); g.cam.zoom(2.3, { snap: true }); says('Oh, far off, by the barn. A dark thing, maybe a bear. Nobody around here has ever caught it, not once.'); } // from the same place with a longer lens: nearer than a metre nobody holds up
    else if (scene === 'talk' || night) { g.cam.tripod([0.5, 1.5, 0.6], [0, 1.28, -1.5]); says('Well, I saw it over there by the trees. Big as a horse, and it looked right at me. I will never forget that.'); } else g.cam.tripod([0.4, 1.5, 2.2], [0, 0.98, -1.5]);
    if (scene === 'walk') { p.position.set(-2.6, 0, -1.5); p.heading = 90; p.goTo([5, -1.5]); } if (scene === 'back') { p.lookAt(null); p.heading = 20; }
    if (scene === 'sit') { const c = g.props.add('chair_school', { at: [0, -1.5], facing: 200 }); p.position.set(-0.2, 0, -1); p.sit(c, 200); }
    const turns: Record<string, number> = { jawOpen: 10.6, viseme_aa: 14.1, viseme_oh: 6.4, viseme_DD: 3.5, viseme_E: 2.3, viseme_ih: 2.4, viseme_PP: -6, viseme_FF: -3 }; // about how far each shape of the lips turns the jaw, degrees (people/grimace.ts)
    /** How far the mouth is open right now; null while he blinks. */
    return { mouth: (): number | null => { const now = (p as any).body.face.now as Record<string, number>; return (now.blinkLeft ?? 0) > 0.15 ? null : Object.entries(turns).reduce((a, [k, by]) => a + (now[k] ?? 0) * by, 0); } };
  },
  autopilot() {},
});

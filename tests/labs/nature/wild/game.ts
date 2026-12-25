import { game, THREE } from 'gecam';

/** Real mountains from a slow aircraft: down the valley, up into the cloud, over a strip. Change `terrain` to see another country. */
export default game({
  title: 'LAB WILDERNESS', camera: 'film16color', date: '1988-08-24 17:10', where: [61, -152], weather: 'broken', controls: 'walk',
  build(g) {
    const land = g.place.wilderness({ terrain: 'alaska_valley', strips: 4 }), craft = new THREE.Object3D(), way = land.strips.map((s) => s.position);
    g.scene.add(craft);
    g.cam.mount(craft, [0, 0, 0], { look: [0, -7], stiff: 0.9 });
    g.log(land.strips.map((s) => `${s.name}: ${s.hint}`).join(' | '));
    return { land, craft, way, at: way[0].clone().setY(way[0].y + 140), heading: 300 * (Math.PI / 180) };
  },
  update(g, s, dt) { // 170 km/h from strip to strip, 140 to 700 m above what lies ahead
    const to = s.way[1 + (Math.floor(g.time / 90) % (s.way.length - 1))], want = Math.atan2(to.x - s.at.x, -(to.z - s.at.z));
    s.heading += Math.atan2(Math.sin(want - s.heading), Math.cos(want - s.heading)) * dt * 0.15;
    const x = Math.sin(s.heading), z = -Math.cos(s.heading);
    let top = -1e9;
    for (const d of [0, 300, 800, 1500]) top = Math.max(top, s.land.height(s.at.x + x * d, s.at.z + z * d));
    s.at.x += x * 47 * dt; s.at.z += z * 47 * dt; s.at.y += (top + 140 + 560 * (0.5 - 0.5 * Math.cos(g.time / 14)) - s.at.y) * dt * 0.25;
    s.craft.position.copy(s.at); s.craft.rotation.y = -s.heading;
  },
  autopilot() {},
});

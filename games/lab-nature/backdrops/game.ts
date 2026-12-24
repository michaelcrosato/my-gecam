import { game, THREE } from 'gecam';

/** Every photographed far view, one after the other, lighting a box and a ball that are really there. */
const VIEWS = ['view_airfield_day', 'view_airfield_overcast', 'view_suburb_garden_day', 'view_suburb_park_night', 'view_park_autumn', 'view_field_sunny', 'view_field_overcast', 'view_field_dusk', 'view_forest_fog', 'view_forest_autumn', 'view_mountain_meadow', 'view_hills_dawn', 'view_city_roofs_dusk', 'view_city_square_night', 'view_desert_noon', 'view_beach_morning', 'view_snow_park', 'view_treeline_night'];
export default game({
  title: 'LAB BACKDROPS', camera: 'betacam', date: '1991-07-14 13:20', controls: 'walk',
  build(g) {
    const mat = (color: number, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    g.world.add(new THREE.Mesh(new THREE.CircleGeometry(7, 48).rotateX(-Math.PI / 2), mat(0x4a4a34, 1)), { surface: 'grass' });
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.7, 0.5), mat(0x8a7a66, 0.8)), ball = new THREE.Mesh(new THREE.SphereGeometry(0.45, 40, 24), mat(0xffffff, 0.04, 1));
    box.position.set(0.9, 0.85, -4); ball.position.set(-0.7, 0.45, -3.4); g.world.add(box); g.world.add(ball);
    g.cam.tripod([0, 1.6, 0], [0, 1.45, -5]); g.sky.backdrop(VIEWS[0]);
    g.run(function* () { for (let i = 1; ; i++) { yield 3; g.cam.cut(() => g.sky.backdrop(VIEWS[i % VIEWS.length], { heading: 90 * (i % 4) })); } });
    return {};
  },
  autopilot() {},
});

import { game, THREE } from 'gecam';
import { blobBody } from 'gecam/people/blobs.ts';
import { type Prototype, softPerson } from 'gecam/people/load.ts';
import { doll } from '../../helpers/doll.ts';
import { asBlobs } from '../../labs/blobs/make.ts';

/** For tests/blobs.test.ts: a library man as a mesh or made of blobs, a doll with long hair, or the patrolman as the library has him, before a grey wall. --set as=blobs,do=stand,time=17:20,torch=yes */
export default game({
  title: 'BLOBS', camera: 'betacam', date: '1994-06-18 12:30', weather: 'clear', controls: 'walk', assets: ['man_checked_shirt', 'man_denim_jacket', 'creature_tall', 'doctor', 'police_patrol', 'sedan_eu'],
  build(g) {
    const A = (g as any).assets, id = 'man_checked_shirt', as = g.args.as ?? 'blobs', mesh = A.get(id, 'person') as Prototype, item = A.source.items[id]; if (as === 'blobs' && !mesh.blobs && !A.has('soft')) { A.source.items.soft = { ...item, id: 'soft' }; A.ready.set('soft', softPerson(item, blobBody(asBlobs(mesh), 'soft'))); }
    for (const [n, o] of [['doll', { hair: true }], ['capped', { hair: true, cap: true }]] as const) if (as === n && !A.has(n)) { A.source.items[n] = { ...item, id: n }; A.ready.set(n, softPerson(item, blobBody(doll(mesh.rest, mesh.hip, o), n))); }
    const grey = new THREE.MeshStandardMaterial({ color: '#808080', roughness: 1 }); g.world.add(new THREE.Mesh(new THREE.BoxGeometry(40, 0.4, 40), grey), { at: [0, -0.2, 0] }); g.world.add(new THREE.Mesh(new THREE.BoxGeometry(14, 6, 0.3), grey), { at: [0, 3, -5] });
    const p = g.people.add(as === 'blobs' ? 'soft' : as === 'doll' || as === 'capped' || as === 'police_patrol' ? as : id, { at: [0, -2], facing: 180, seed: 'twin' }), what = g.args.do ?? 'stand'; p.lookAt([0, 1.6, 4]); const arms = (p as any).body.stance; arms.take(arms.wish = 'hang', true); // folded arms throw a shadow on him that is not the same for both kinds
    if (g.args.time) g.sky.time = `1994-06-18 ${g.args.time}`; if (g.args.torch) g.cam.lamp = true; if (g.args.lamp) g.light.lamp({ kind: 'bulb', lm: 9000, at: [0.6, 4.2, 0] });
    if (what === 'walk') { p.position.set(-2.5, 0, -2); p.heading = 90; p.goTo([4, -2]); }
    if (what === 'crouch') { p.heading = 0; void p.act('crouch', { loop: true }); }
    if (what === 'guard' || what === 'folded') { p.heading = 150; void p.act(what === 'guard' ? 'hands_behind' : 'arms_folded', { seconds: 60 }); }
    if (g.args.sky) g.sky.change(g.args.sky as any, 0); if (g.args.bare) p.object.traverse((o) => { if (o.name === 'rays') o.visible = false; }); // without the body that rays meet nothing of him takes light from him
    if (what === 'behind') g.world.add(new THREE.Mesh(new THREE.BoxGeometry(2, 1, 0.2), grey), { at: [0, 0.5, -1] });
    if (what === 'gone') g.world.add(new THREE.Mesh(new THREE.BoxGeometry(3, 2.6, 0.2), grey), { at: [0, 1.3, -1] });
    if (what === 'two') g.people.add(as === 'blobs' ? 'soft' : id, { at: [0.25, -3.4], facing: 180 });
    const knot = () => new THREE.Mesh(new THREE.TorusKnotGeometry(0.3, 0.1), new THREE.MeshPhysicalMaterial({ color: '#aa3311', vertexColors: false, roughness: 0.3, clearcoat: 1, side: 2 })), pane = () => new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), new THREE.MeshPhysicalMaterial({ color: '#ccddcc', transmission: 1, transparent: true, opacity: 0.3, roughness: 0 }));
    // Behind the lens at first: himself, one who is a model, and a thing of a kind that nothing else here is; a creature that nobody can see until it comes, and a pane of glass. Or a crowd, and a second picture of it.
    const late = what === 'late' ? [p, g.people.add('man_denim_jacket', { at: [1, 6] }), g.world.add(knot(), { at: [-1, 1, 6] }), g.people.add('creature_tall', { at: [2, -2.5], facing: 180 }), g.world.add(pane(), { at: [0, 1.4, 6] })] : []; if (what === 'late') { p.position.set(0, 0, 6); (late[3] as typeof p).object.visible = false; }
    if (what === 'crowd') { p.position.set(30, 0, 30); g.people.crowd({ area: { from: [-2.5, -4.5], to: [2.5, -1.5] }, count: 12, doing: 'stand', ids: [as === 'blobs' ? 'soft' : id] }); g.cam.inset({ size: 0.4 }).tripod([1.2, 1.5, 1.4], [0, 1, -3]); }
    g.cam.tripod(g.args.near ? [0, 1.45, -0.4] : [0, 1.4, 1.6], g.args.near ? [0, 1.3, -2] : [0, 1, -2]);
    if (what === 'wheel') { const car = g.vehicles.add('sedan_eu', { at: [0, 8], facing: 180, parked: true }); g.people.add('doctor', { at: [3, 8] }).ride(car); g.cam.mount(car, 'face'); }      // the lens between his own arms
    return { p, late, kinds: { knot, pane } };
  },
  autopilot() {},
});

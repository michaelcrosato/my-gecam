import { game, THREE } from 'gecam';
import { blobBody } from 'gecam/people/blobs.ts';
import { type Prototype, softPerson } from 'gecam/people/load.ts';
import { asBlobs } from '../../labs/blobs/make.ts';

/** For tests/blobs.test.ts: a library man as a mesh or made of blobs, before a grey wall. --set as=blobs,do=stand,time=17:20,torch=yes */
export default game({
  title: 'BLOBS', camera: 'betacam', date: '1994-06-18 12:30', weather: 'clear', controls: 'walk', assets: ['man_checked_shirt', 'man_denim_jacket'],
  build(g) {
    const A = (g as any).assets, id = 'man_checked_shirt', as = g.args.as ?? 'blobs', mesh = A.get(id, 'person') as Prototype, item = A.source.items[id]; if (as === 'blobs' && !mesh.blobs && !A.has('soft')) { A.source.items.soft = { ...item, id: 'soft' }; A.ready.set('soft', softPerson(item, blobBody(asBlobs(mesh), 'soft'))); }
    const grey = new THREE.MeshStandardMaterial({ color: '#808080', roughness: 1 }); g.world.add(new THREE.Mesh(new THREE.BoxGeometry(40, 0.4, 40), grey), { at: [0, -0.2, 0] }); g.world.add(new THREE.Mesh(new THREE.BoxGeometry(14, 6, 0.3), grey), { at: [0, 3, -5] });
    const p = g.people.add(as === 'blobs' ? 'soft' : id, { at: [0, -2], facing: 180, seed: 'twin' }), what = g.args.do ?? 'stand'; p.lookAt([0, 1.6, 4]); const arms = (p as any).body.stance; arms.take(arms.wish = 'hang', true); // folded arms throw a shadow on him that is not the same for both kinds
    if (g.args.time) g.sky.time = `1994-06-18 ${g.args.time}`; if (g.args.torch) g.cam.lamp = true;
    if (what === 'walk') { p.position.set(-2.5, 0, -2); p.heading = 90; p.goTo([4, -2]); }
    if (what === 'crouch') { p.heading = 0; void p.act('crouch', { loop: true }); }
    if (what === 'behind') g.world.add(new THREE.Mesh(new THREE.BoxGeometry(2, 1, 0.2), grey), { at: [0, 0.5, -1] });
    if (what === 'gone') g.world.add(new THREE.Mesh(new THREE.BoxGeometry(3, 2.6, 0.2), grey), { at: [0, 1.3, -1] });
    if (what === 'two') g.people.add(as === 'blobs' ? 'soft' : id, { at: [0.25, -3.4], facing: 180 });
    g.cam.tripod([0, 1.4, 1.6], [0, 1, -2]); return { p };
  },
  autopilot() {},
});

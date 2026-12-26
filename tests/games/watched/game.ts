import { game, THREE } from 'gecam';

/** A scene that is only watched: two people, a microphone, a tripod. tests/watched-page.test.ts looks at it as a player's page, with keys and with fingers. `?own=yes`: with one button of its own, `?help=yes`: with a line about itself. */
const asks = new URLSearchParams(location.search);
export default game({
  title: 'POST AND ALL', subtitle: 'Channel 6, November 1991', camera: 'betacam', date: '1991-11-08 15:35', controls: 'none', captions: false, style: 'station', station: '6', faces: 'shown',
  ...(asks.get('own') ? { actions: { next: { type: 'button', pad: 'cross', keys: 'Space', label: 'Next channel' } } as const } : {}), ...(asks.get('help') ? { help: ['A farmer tells of his letter box.'] } : {}),
  build(g) {
    g.world.add(new THREE.Mesh(new THREE.BoxGeometry(60, 1, 60), new THREE.MeshStandardMaterial({ color: '#7a7560' })), { at: [0, -0.5, 0], surface: 'grass' });
    const carol = g.people.add('woman_brown_jacket', { at: [-0.42, 1.08], facing: 21, name: 'Carol Dunn', voice: 'woman_reporter', signed: true, holds: 'microphone' }), gene = g.people.add('man_checked_shirt', { at: [0, 0], facing: 200, name: 'Gene Tully', voice: 'man_southern', signed: true });
    carol.interview(gene); g.cam.tripod([1.4, 4], gene); g.cam.zoom(2, { snap: true });
    g.run(function* () { for (;;) { yield 0.6; yield carol.say('When did you first notice?'); yield gene.say('Monday. I come out for the paper, and it is across the road.'); } });
    return { carol, gene };
  },
  update(g) { if (asks.get('own') && g.input.consume('next')) g.log('next channel'); },
});

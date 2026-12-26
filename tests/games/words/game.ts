// Every kind of text a game can show, one scene after the other. In a test language nothing of it may stay English, and nothing may stick out of its box: tests/words-screen.test.ts.
import { DISPLAY, game, romText, THREE, write } from 'gecam';
import type { Game } from 'gecam';

const ask = new URLSearchParams(globalThis.location?.search ?? '');
const NETWORK = { look: 'network' } as const, LETTER = 'The water mill has not turned for years. Last night I heard it turn.\n\nDo not go in there without a light. If the wheel stands still again, somebody is holding it.';

export const SCENES: Record<string, (g: Game) => void> = {
  hints(g) { g.ui.goal('Find the three reels behind the mill'); g.ui.tell('Walk with {move}. Hold {interact} at the door, and press {light} when it comes.', { title: 'The water mill', seconds: 60 }); },
  speech(g) { g.ui.subtitle('Did you hear that? It came from behind the water mill, and it did not sound like the wheel.', { who: 'The Miller', seconds: 60 }); },
  name(g) { g.ui.caption('Colleen Barrett', 'Leads the search party', { seconds: 60 }); },
  warning(g) { g.ui.banner('BRIDGE IS OUT - TURN BACK', { seconds: 60 }); },
  readings(g) { g.ui.gauge('battery', () => 0.6); g.ui.gauge('reels', () => 3, { label: 'REELS' }); g.ui.gauge('stream', () => 'rising', { label: 'STREAM' }); g.ui.gauge('speed', () => 88, { label: 'KM/H' }); },
  camera(g) { g.cam.stamp('cctv'); },
  bay(g) { g.cam.stamp('cctv', { lines: () => ['LOADING BAY'] }); },
  board(g) { g.ui.race(() => ({ lap: [3, 12], position: [2, 24], time: '1:42.7', speed: 188, flag: 'yellow', rows: [{ place: 1, name: 'Moreau', gap: 'LAP 3' }, { place: 2, name: 'Hayashi', gap: '+4.1', you: true }, { place: 3, name: 'Lindqvist', gap: 'PIT' }] })); },
  sunday(g) { g.ui.race(() => ({ lap: [171, 200], position: [2, 22], time: '1:42.7', speed: 300, rows: [{ place: 1, name: 'Moreau', gap: '+2 LAPS' }, { place: 2, name: 'Hayashi', gap: 'OUT', you: true }] }), NETWORK); },
  diary(g) { g.ui.note(LETTER, { title: 'Behind the mill', by: 'The Miller' }); },
  form(g) { g.ui.note('Wheel stands still since spring.\nNobody has been inside.', { kind: 'form', by: 'Colleen Barrett' }); },
  label(g) { g.ui.note('Reel one\nReel two', { kind: 'label' }); },
  postcard(g) { g.ui.note('The mill is lovely. We stay another week.', { kind: 'postcard', title: 'Colleen Barrett - The old mill' }); },
  question(g) { g.ui.ask('Open the door of the mill?', { yes: 'Open it', no: 'Walk away' }); },
  own(g) { g.ui.draw((c) => { c.scale(1.125, 1); write(c, 'WIND FROM THE EAST', 60, 200); write(c, `${40 + Math.round(g.time)} m`, 60, 232); romText(c, { rom: DISPLAY, dx: 1.6, dy: 2 }, 'LOW WATER', 60, 290); c.fillStyle = '#fff'; c.font = '24px sans-serif'; c.fillText('old mill', 60, 260); c.textAlign = 'right'; c.fillText('footbridge', 580, 260); }); },
  end(g) { g.end({ won: true, title: 'ALL REELS FOUND', lines: ['3 of 3 reels', `${Math.round(g.time)} seconds on tape`, 'Nobody has asked about the miller.'], score: 120 }); },
};

export default game({
  title: ask.has('one') ? 'MILLWHEEL' : 'THE WHEEL TURNS', subtitle: 'Found in a mill at the end of the road', camera: 'hi8', date: '1994-10-21 23:10', controls: ['walk', 'drive'], style: (ask.get('style') ?? undefined) as 'tape',
  help: ['Find the three reels.', 'Hold {interact} at the door, and press {light} when it comes.'], credits: ['Written for a test and for nobody else'],
  tune: { stream: [0.4, 0, 1, 'How fast the stream runs'], dark: [3, 0, 9, 'How dark it is', 1] }, clips: { 'the old wheel': { seconds: 22 } },
  about: { source: 'An old story about a mill', genre: 'Horror', perspective: 'first person', model: 'Somebody', effort: 'high', feedback: { testing: ['The first picture was black.'], engine: ['Quick to learn.'] } },
  choices: { water: ['How high the river is', { low: 'Low', real: 'As it was that night', high: 'Over the bridge' }, 'real'], marks: ['The way is marked', { off: 'Off', on: 'On' }, 'off', { live: true, hint: 'Rags in the trees, for whoever loses his way in the dark.' }] },
  actions: { nightShot: { type: 'button', pad: null, keys: null, label: 'Night shot' } }, // this camera has none, so its name stands in no list: neither for players nor for translators
  words: { brief: 'A test: every kind of text a game can show.', names: ['Colleen', 'Barrett', 'Moreau', 'Hayashi', 'Lindqvist'] },
  build(g) {
    g.world.add(new THREE.Mesh(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4a4a44 })), { surface: 'grass' }); g.player.walk({ at: [0, 0] }); g.cam.held('hand'); g.cam.stamp('camcorder');
    (globalThis as unknown as { __scene: (name: string) => void }).__scene = (name) => { for (const id of ['battery', 'reels', 'stream', 'speed']) g.ui.gauge(id, null); g.ui.race(null); g.ui.draw(null); g.ui.banner(null); g.ui.goal(null); g.ui.tell(''); SCENES[name]!(g); };
    void g.tune.dark; return {};
  },
  autopilot() {},
});

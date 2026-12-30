import { FACE, type Game, game, THREE, write } from 'gecam';
import { MOVES } from 'gecam/people/moves/index.ts';
import { searchMoves } from 'gecam/people/moves/search.ts';
import { Director, type Live, words } from './director.ts';
import { NEEDS } from './kit.ts';
import { type Lot, lot, type SetName } from './lot.ts';
import { programmes } from './programme.ts';

/** `--set spot=sofa`: only that spot plays, and the visitor stands before it. `--set move=yawn`: the spot that shows this movement, and nothing but it. `--set only=house+street`: only these sets are built. */
interface State { l: Lot; d: Director; at: string | null; slow: boolean; sheet: boolean; slate: { lines: string[]; code: string; until: number; take: number; title: string } | null; toured: number; said: Set<string>; tour: string[] }
const SLOW = 0.25;

export default game({
  title: 'BACKLOT', subtitle: 'Canvasback Pictures, October 1993', camera: 'hi8', faces: 'shown', date: '1993-10-14 15:50', where: [35.2, -80.8], weather: 'clear', controls: 'walk', assets: NEEDS,
  help: ['A film studio on a working day. Everybody here is rehearsing something.', 'Walk up to them and they play. {again} once more, {next} what comes next, {slow} in slow motion.', '{recast} puts somebody else into the part, {mood} changes how they feel.', '{notes} is the call sheet: say what you want to see, and you are there.'],
  words: { brief: 'The back lot of an invented film studio in 1993. Dry humour. Signs in the world are pictures and stay as they are.', names: ['Canvasback Pictures', 'The Martini', 'Duck One', 'The Bijou'] },
  actions: {
    again: { type: 'button', pad: 'L1', keys: 'R', label: 'Once more' }, next: { type: 'button', pad: 'R1', keys: 'Q', label: 'Next' }, slow: { type: 'button', pad: 'down', keys: 'X', label: 'Slow motion' },
    recast: { type: 'button', pad: 'left', keys: 'T', label: 'Somebody else' }, mood: { type: 'button', pad: 'right', keys: 'G', label: 'Another mood' },
  },
  *build(g): Generator<void, State, void> {
    const l = yield* lot(g, g.args.only ? { only: g.args.only.split('+') as SetName[] } : {}), { all } = programmes(l), d = new Director(g, l, all), first = Object.values(l.sets)[0]!, s: State = { l, d, at: null, slow: false, sheet: false, slate: null, toured: 0, said: new Set(), tour: [] };
    const wish = g.args.move ? d.where(g.args.move) : g.args.spot && all[g.args.spot] ? { spot: g.args.spot, scene: 0 } : null; if (wish) { d.only = wish.spot; s.at = wish.spot; const p = l.spots[wish.spot]!; g.player.walk({ at: p.view, facing: p.look }); if (g.args.move) { const one = all[wish.spot]!.scenes[wish.scene]!; (d.programmes as any)[wish.spot] = { ...all[wish.spot]!, scenes: [one] }; } }
    else g.player.walk({ at: g.args.only ? first.entry : l.start, facing: g.args.only ? first.facing : l.facing });
    g.cam.held('hand'); g.cam.stamp('camcorder'); g.sound.ambience('amb_city_day');
    d.on = (what, live) => { if (what === 'action') slate(g, s, live); };
    g.ui.draw((c, _t, p) => board(g, s, c, p), { whole: true, every: 0.1 });
    if (!wish) g.ui.goal('Walk in. Everybody is rehearsing.'); return s;
  },
  update(g, s) {
    const { d, l } = s; d.step(1 / 60); const near = g.time > 1 ? l.near(g.player.position) : null; if (near && !s.said.has(near) && !d.only) { s.said.add(near); const i = l.sets[near]; if (i) g.ui.caption(i.name, i.about); }
    if (d.current && !s.sheet) { g.ui.offer('again', 'Again'); if (d.current.take.programme.scenes.length > 1) g.ui.offer('next', 'Next'); g.ui.offer('slow', s.slow ? 'Full speed' : 'Slow'); }
    if (g.input.consume('again')) d.again(); if (g.input.consume('next')) d.next(); if (g.input.consume('recast')) d.recast(); if (g.input.consume('mood')) { const m = d.feel(); if (m) g.ui.tell(MOOD[m] ?? m); } if (g.input.consume('slow')) { s.slow = !s.slow; g.pace = s.slow ? SLOW : 1; }
    if (g.input.consume('notes') && !s.sheet) g.run(sheet(g, s));
  },
  autopilot(g, s, pad) { // a tour: from spot to spot, some seconds before each
    const { l, d } = s; if (d.only) return; if (!s.tour.length) s.tour = ['guard_post', 'sunny_pavement', 'dance_corner', 'stoop', 'bar_stools', 'dance_floor', 'front_door', 'sofa', 'kerb_sedan', 'gym_mat', 'ring', 'raid_door'].filter((k) => d.programmes[k]); const k = s.tour[Math.floor(g.time / 14) % Math.max(1, s.tour.length)], p = k ? l.spots[k] : null; if (p && pad.walkTo(p.view, { near: 1 })) pad.lookAt(p.look);
  },
});
const MOOD: Record<string, string> = { calm: 'As always, please.', happy: 'And now happy.', angry: 'And now angry.', sad: 'And now sad.', tired: 'And now tired.', scared: 'And now afraid.', drunk: 'And now after four drinks.' };

/** The slate before a take. */
function slate(g: Game, s: State, live: Live): void { const { take: t } = live; s.slate = { title: t.scene.title, code: t.scene.code ?? '', take: t.n, lines: [], until: g.time + 6 * (g.pace || 1) }; }
/** Black board and chalk: what is being shot, and the line of code that does it. In the picture, so it is on the tape as well. */
function board(g: Game, s: State, c: OffscreenCanvasRenderingContext2D, p: { width: number; left: number; right: number; top: number }): void {
  const b = s.slate; if (!b || !s.d.current || s.d.current.take.scene.title !== b.title) return; const code = b.code.replace(/^yield /, ''), most = Math.min(p.right - p.left - (p.width < 500 ? 0 : 175), 460), t = `Take ${b.take}`; c.font = `22px ${FACE.typewriter}`; const w = Math.min(most, Math.max(230, c.measureText(code).width + 22)), h = code ? 78 : 50, x = p.left, y = p.top;
  c.fillStyle = '#14161ae0'; c.fillRect(x, y, w, h); for (let i = 0; i < 9; i += 2) { c.fillStyle = '#e9e6dc'; c.beginPath(); const u = w / 9, v = x + i * u; c.moveTo(v, y); c.lineTo(v + u, y); c.lineTo(v + u - 7, y + 10); c.lineTo(Math.max(x, v - 7), y + 10); c.fill(); }
  write(c, b.title, x + 10, y + 36, { size: 24, face: 'hand', color: '#f3f0e6', width: w - 96 }); write(c, t, x + w - 10, y + 36, { size: 22, face: 'hand', color: '#f3f0e6', align: 'right' }); if (code) write(c, code, x + 10, y + 65, { size: 22, face: 'typewriter', color: '#e8c55a', width: w - 20 });
}

/** The call sheet: where to go, and everything there is, to be asked for in one's own words. */
function* sheet(g: Game, s: State): Generator<any, void, any> {
  const { d, l } = s; s.sheet = true; const shown = new Map<string, { spot: string; scene: number }>(); for (const name of Object.keys(MOVES)) { const w = d.where(name); if (w) shown.set(name, w); }
  const rows = [...Object.values(l.sets).map((q) => ({ id: `set ${q.key}`, label: q.name, note: `${q.spots.filter((k) => d.programmes[k]).length} spots`, hint: q.about, group: 'Go to' })), ...[...shown.keys()].map((name) => ({ id: `move ${name}`, label: words(name), note: d.filmed.has(name) ? 'on tape' : '', hint: MOVES[name]!.about, group: 'Or see' }))];
  const pick = g.ui.list('Call sheet', rows, { search: (t) => searchMoves(t, 12).map((h) => `move ${h.name}`).filter((id) => shown.has(id.slice(5))), hint: 'What would you like to see?' }); yield pick; s.sheet = false; const v = pick.value; if (!v) return;
  const [kind, name] = v.split(' ') as [string, string]; if (kind === 'set') { const q = l.sets[name]!; go(g, q.entry, q.facing); return; }
  const w = shown.get(name)!, p = l.spots[w.spot]!; go(g, p.view, p.look); d.next(d.live.get(w.spot) ?? d.dress(w.spot), w.scene);
}
/** There, with a cut. */
function go(g: Game, at: THREE.Vector3, facing: number | THREE.Vector3): void { (g.player as any).warp(at, typeof facing === 'number' ? facing : g.world.heading(facing, at)); }

import { FACE, type Game, game, sign, THREE } from 'gecam';
import { MOVES } from 'gecam/people/moves/index.ts';
import type { Meaning } from 'gecam/people/moves/meaning.ts';
import { searchMoves, understand } from 'gecam/people/moves/search.ts';
import { Director, type Live, words } from './director.ts';
import { Cameraman } from './follow.ts';
import { type Hearing, hearing } from './hearing.ts';
import { bound } from './homes.ts';
import { NEEDS } from './kit.ts';
import { type Lot, lot, PLAN, type SetName } from './lot.ts';
import { passers } from './passers.ts';
import { programmes } from './programme.ts';
import { motorpool } from './motorpool.ts';
import { audience } from './scenes/standing.ts';
import { Shots, WISHES } from './shots.ts';
import { prepare } from './voices.ts';

/** `--set at=sofa`: begins before that spot. `--set spot=sofa`: only that spot plays, and the visitor stands before it. `--set move=yawn`: the spot that shows this movement, and nothing but it. `--set only=house+street`: only these sets are built. `--set empty=1`: the lot as its builders leave it in the evening. */
interface State {
  l: Lot; d: Director; shots: Shots; slow: boolean; sheet: boolean; /** He has had the call sheet in his hands. */ read: boolean; slate: { code: string; take: number; title: string; /** When it was clapped. */ at: number } | null; /** Good takes on his tape. */ takes: number; ducks: Set<THREE.Object3D>; /** Sets whose names he has read. */ said: Set<string>; wrapped: boolean; /** A scene plays before him. */ quiet: boolean; /** The cars of the lot, for whoever wants to drive. */ pool: { step(): void } | null; /** Where the autopilot is, and since when. */ tour: { spot: string; since: number } | null; /** Holds the camcorder on whoever does what was asked for. */ man: Cameraman | null;
}
const SLOW = 0.25;

export default game({
  title: 'BACKLOT', subtitle: 'Canvasback Pictures, October 1993', camera: 'hi8', faces: 'shown', date: '1993-10-14 15:50', where: [35.2, -80.8], weather: 'clear', controls: ['walk', 'drive'], assets: NEEDS, large: 'everything people can do is in it, and everything they need for it',
  help: ['A film studio on a working day. Everybody here is rehearsing something: walk up to them and they play.', '{notes} is the call sheet. It takes you to the six pictures wanted today, to every place, and to whatever you want to see, in your own words.', 'Hold the camera on a scene until it is over, and it is on tape.', '{again} once more, {next} what comes next, {slow} in slow motion. {recast} puts somebody else into the part, {mood} changes how they feel.', 'The keys are in every car, and the boat has a wheel.'],
  hub: { about: 'A film studio in 1993, and everybody is rehearsing. Get the six pictures on the list, wherever they happen.', genre: 'Simulation', tags: ['exploration', 'comedy', 'first-person'], color: '#b0452a', goal: 'Get the six wanted pictures on tape', howto: 'Tab or Create opens the call sheet; hold the camera on a scene to its end' },
  words: { brief: 'The back lot of an invented film studio in 1993. Dry, kind humour; the wishes on the list are written by an editor who has seen everything. Signs in the world are pictures and stay as they are.', signs: 'stay', names: ['Canvasback Pictures', 'The Martini', 'Duck One', 'The Bijou'] },
  actions: {
    again: { type: 'button', mode: 'foot', pad: 'L1', keys: 'R', label: 'Once more', phone: { icon: 'reload' } }, next: { type: 'button', mode: 'foot', pad: 'R1', keys: 'Q', label: 'Next', phone: { icon: 'M6 5L15.5 12L6 19ZM18.5 5V19' } }, slow: { type: 'button', mode: 'foot', pad: 'down', keys: 'X', label: 'Slow motion', phone: { icon: 'M12 4A8 8 0 1 0 12 20A8 8 0 1 0 12 4ZM12 8V12L15 14' } },
    recast: { type: 'button', mode: 'foot', pad: 'left', keys: 'T', label: 'Somebody else', phone: { icon: 'M12 4A4 4 0 1 0 12 12A4 4 0 1 0 12 4ZM4.5 21C5 16.5 8 15 12 15C16 15 19 16.5 19.5 21' } }, mood: { type: 'button', mode: 'foot', pad: 'right', keys: 'G', label: 'Another mood', phone: false },
  },
  *build(g): Generator<void, State, void> {
    const l = yield* lot(g, g.args.only ? { only: g.args.only.split('+') as SetName[] } : {}), all = g.args.empty ? {} : programmes(l).all, from = g.args.at ? l.spots[g.args.at] : undefined, d = new Director(g, l, all), first = Object.values(l.sets)[0]!, s: State = { l, d, shots: new Shots(g, d), slow: false, sheet: false, read: false, slate: null, takes: 0, ducks: new Set(), said: new Set(), wrapped: false, quiet: false, pool: null, tour: null, man: null };
    prepare(g); if (l.sets.stand) audience(g, l); // ninety people who are paid to be amazed
    const wish = g.args.move ? d.where(g.args.move) : g.args.spot && all[g.args.spot] ? { spot: g.args.spot, scene: g.args.scene ? titled(all[g.args.spot]!.scenes, g.args.scene.toLowerCase()) : 0 } : null;
    if (wish) { const p = d.seat(wish.spot, wish.scene); d.only = wish.spot; g.player.walk({ at: p.view, facing: p.look }); eyes(g, p.view, p.look); s.man = new Cameraman(wish.spot, g.args.move ?? all[wish.spot]!.scenes[wish.scene]!.moves.split(' ')[0]!, g.player as any); if (g.args.move || g.args.scene) d.narrows(wish.spot, wish.scene); }
    else g.player.walk({ at: from?.view ?? (g.args.only ? first.entry : l.start), facing: from?.look ?? (g.args.only ? first.facing : l.facing) });
    if (l.sets.street && !g.args.empty && !d.only) { passers(g, l); d.most = 9; } // three on foot and one on a bicycle, of the thirteen who may be about at once
    if (!d.only && !g.args.empty) s.pool = motorpool(g, l, d);
    for (const m of g.saved.get('tape', '').split(' ')) if (MOVES[m]) d.filmed.add(m);
    g.cam.held('hand'); g.cam.stamp('camcorder'); const ears = hearing(g, l, () => { const now = d.current; return now?.state === 'action' && now.take.scene.title !== words(now.take.scene.moves); });
    d.on = (what, live, moves) => { bell(ears, d, l, what, live); if (what === 'action') s.slate = { title: live.take.scene.title, code: live.take.scene.code ?? '', take: live.take.n, at: g.time }; if (what === 'taken') taken(g, s, moves); if (what === 'missed') missed(g, s, live, moves); };
    for (const duck of l.ducks) g.player.usable(duck, { label: 'Film the duck', reach: 3.2, when: () => !s.ducks.has(duck), use() { s.ducks.add(duck); g.sound.play('camcorder_beep', { gain: 0.5 }); g.log('duck', s.ducks.size); g.ui.tell(s.ducks.size < l.ducks.length ? `A wooden duck, number ${s.ducks.size} of ${l.ducks.length}.` : 'All the ducks. Nobody has ever done that.'); } });
    g.ui.draw((c, _t, p) => sign(() => board(s, c, p)), { whole: true, every: 0.1 });
    if (!wish && !g.args.only && !g.args.at && !g.args.empty) { g.ui.gauge('shots', () => (held(s) ? '' /* the slate hangs in its place */ : `${s.shots.done} of ${s.shots.all}`), { label: 'On tape' }); wanted(g, s); if (!g.demo) g.run(begins(g, s)); } return s;
  },
  update(g, s) {
    const { d, l } = s; d.step(1 / 60); s.pool?.step(); const near = g.time > 1 && !d.current ? place(g, l) : null; if (near && !s.said.has(near) && !d.only) { s.said.add(near); if (!d.current) g.ui.caption(PLAN[near].name, '', { seconds: 2.6 }); }
    if (s.man) { const v = d.live.get(s.man.spot), m = v && MOVES[v.take.scene.moves.split(' ')[0]!]; if (g.demo || !s.man.step(1 / 60, g.player as any, v, !!m && bound(v.take.spot, m))) s.man = null; } // until he turns or walks himself
    const plays = d.current?.state === 'action'; if (plays !== s.quiet) { s.quiet = plays; wanted(g, s); } // while a scene plays nothing stands in the picture that is not needed
    if (d.current && !s.sheet && !g.demo && !(g.player as any).vehicle /* at the wheel these keys are none */ && g.input.device !== 'touch' /* there they lie under the thumb all the time */ && (!plays || (s.takes < 2 && !!s.slate && g.time - s.slate.at < 5))) { g.ui.offer('again', 'Again'); if (d.current.take.programme.scenes.length > 1) g.ui.offer('next', 'Next'); g.ui.offer('slow', s.slow ? 'Full speed' : 'Slow'); }
    if (g.input.consume('again')) d.again(); if (g.input.consume('next')) d.next(); if (g.input.consume('recast')) d.recast(); if (g.input.consume('mood')) feels(g, d); if (g.input.consume('slow')) { s.slow = !s.slow; g.pace = s.slow ? SLOW : 1; }
    if (g.input.consume('notes') && !s.sheet) g.run(sheet(g, s)); g.standing(s.shots.done * 10 + s.takes, 'points');
  },
  autopilot(g, s, pad) { // from one wanted picture to the next, as somebody does it who reads the call sheet
    const { l, d } = s; if (d.only || s.wrapped) return; const w = s.shots.due, at = w ? s.shots.scene(w) : null, p = at ? l.spots[at.spot] : null; if (!at || !p) return;
    if (s.tour?.spot !== at.spot || g.time - s.tour.since > 45) { s.tour = { spot: at.spot, since: g.time }; const seat = d.show(at.spot, at.scene); go(g, seat.view, seat.look); s.said.add(p.set); }
    const t = d.live.get(at.spot)?.take, all = t?.players.filter((q) => q.alive), here = all?.filter((q) => q.position.distanceTo(p.at) < 4), who = here?.length ? here : all /* whoever has run away into the wood is no picture any more */, mid = who?.length ? who.reduce((v, q) => v.add(q.position), new THREE.Vector3()).divideScalar(who.length) : null; pad.lookAt(mid ? mid.setY(mid.y + 1.15) : p.look); // the camera goes with them
  },
});
const MOOD: Record<string, string> = { calm: 'As always, please.', happy: 'And now happy.', angry: 'And now angry.', sad: 'And now sad.', tired: 'And now tired.', scared: 'And now afraid.', drunk: 'And now after four drinks.' };

/** On a stage a bell rings before a take and after it; out in the open nobody would hear it. */
function bell(ears: Hearing, d: Director, l: Lot, what: string, live: Live): void { const at = live.take.spot; if ((what === 'action' || what === 'cut') && live === d.current && l.sets[at.set]?.inside && live.take.n < 2) ears.bell(what === 'action' ? 'take' : 'cut', at.look); }

/** The letter from the cutting room, and then what nobody guesses: that there is a sheet which takes him to all of it. Whoever has not looked into it after a good minute, and has nothing on tape either, is told once more. */
function* begins(g: Game, s: State): Generator<any, void, any> {
  yield 1.2; if (!g.round) { const [a, b, c, d, e, f] = s.shots.today.map((q) => WISHES[q.n]!.text) /* six of them, each a blank of its own: whoever translates the letter has them all */; yield g.ui.note(`${a}\n${b}\n${c}\n${d}\n${e}\n${f}\nThe rest I leave to you. Mind the paint.`, { kind: 'letter', hand: true, title: 'Still wanted for the reel', by: 'Edith, cutting room' }); yield 0.6; }
  const tells = (): void => g.ui.tell('{notes} is the call sheet. It takes you to all of them, and to everything else.', { seconds: 7 }); if (!s.read) tells(); const t = g.time; yield () => s.read || g.time - t > 70; if (!s.read && !s.shots.done) tells();
}
/** What is still wanted stands where a goal stands. */
function wanted(g: Game, s: State): void { g.ui.goal(null); for (const [i, w] of WISHES.entries()) if (i === s.shots.next && !s.quiet && !s.d.only) g.ui.goal(w.text); }
/** A take is on his tape, from beginning to end. */
function taken(g: Game, s: State, moves: readonly string[]): void {
  s.takes++; const fresh = moves.filter((m) => !s.d.filmed.has(m)).length; if (!g.demo && fresh) g.saved.set('tape', [...new Set([...g.saved.get('tape', '').split(' ').filter(Boolean), ...s.d.filmed, ...moves])].join(' ')); /* what a second window has filmed meanwhile is on it too */ if (s.d.only) return; const n = s.shots.takes(moves); if (n === null) return;
  g.sound.play('camcorder_beep', { gain: 0.6 }); for (const [i, w] of WISHES.entries()) if (i === n) { g.log('on tape', w.text); g.ui.tell(w.text, { title: 'On tape' }); } wanted(g, s); if (s.shots.done === 1 && !g.demo && g.input.device !== 'touch') g.after(7, () => { if (!s.sheet) g.ui.tell('{recast} puts somebody else into the part, {mood} changes how they feel.', { seconds: 6 }); }); if (s.shots.next === null && !s.wrapped) { s.wrapped = true; g.run(wrap(g, s)); }
}
/** One of those that are wanted was played before him, and he has looked away for too long: otherwise nobody would know why it does not count, or that it was one of them. */
function missed(g: Game, s: State, l: Live, moves: readonly string[]): void {
  if (s.d.only || g.demo || g.round || l.take.spot.at.distanceTo(g.player.position) > 12 || !s.shots.today.some((q) => !q.done && WISHES[q.n]!.moves.split(' ').some((m) => moves.includes(m)))) return; g.ui.tell('That was one of them. Hold the camera on it until it is over.', { seconds: 5 });
}
/** The last picture is in the can: everybody who is about comes and claps, and nobody has to go home yet. */
function* wrap(g: Game, s: State): Generator<any, void, any> {
  s.d.quiet = true; yield 1; g.sound.play('alarm_bell', { gain: 0.5 }); g.ui.caption("That's a wrap", 'Thank you all. Supper is at the hatch.'); const all = [...s.d.live.values()].flatMap((l) => l.take.all).filter((p) => p.alive); for (const p of all) { p.stop(); p.lookAt(g.player as any); p.act('applaud', { seconds: 7 }); } g.sound.play('applause_big', { gain: 0.5 }); yield 8; for (const p of all) p.lookAt(null); s.d.quiet = false;
  const lines = [`${s.d.filmed.size} of ${Object.keys(MOVES).length} movements on tape`, `${s.ducks.size} of ${s.l.ducks.length} ducks`], end = (): void => g.end({ won: true, title: "THAT'S A WRAP", lines, score: s.shots.done * 10 + s.takes }); if (g.round || g.demo || !g.player) return end();
  const q = g.ui.ask('All six are on tape. Call it a day?', { end: 'Call it a day', stay: 'Stay a while' }, { seconds: 20 }); yield q; if (q.value !== 'stay') end(); else g.ui.gauge('shots', null);
}

/** So long it is held into the picture, seconds: after that one wants to see faces, and it hung before them. */
const SLATE = 6;
/** Is the slate in the picture now? */
const held = (s: State): boolean => !!s.slate && s.d.g.time - s.slate.at < SLATE + 0.4 && s.d.current?.take.scene.title === s.slate.title;
/** Black board and chalk: what is being shot, and the line of code that does it. In the picture, so it is on the tape as well. */
function board(s: State, c: OffscreenCanvasRenderingContext2D, p: { width: number; left: number; right: number; top: number }): void { // on a phone held upright where there is room for it, below REC and what is wanted
  if (!held(s)) return; const b = s.slate!, off = Math.max(0, (s.d.g.time - b.at - SLATE) / 0.4), code = b.code.replace(/^yield /, ''), most = Math.min(p.right - p.left - (p.width < 500 ? 0 : 175), 460), t = `Take ${b.take}`; c.font = `22px ${FACE.typewriter}`; const w = Math.min(most, Math.max(230, c.measureText(code).width + 22)), h = code ? 78 : 50, at = p.width < 500 ? s.d.g.ui.room(w, h, 'tl') : null, x = at?.x ?? p.left, y = at?.y ?? p.top - 8 /* so that a hint right below it does not touch it */ - off * off * (p.top + h); if (at) c.globalAlpha = 1 - off;
  c.fillStyle = '#14161ae0'; c.fillRect(x, y, w, h); for (let i = 0; i < 9; i += 2) { c.fillStyle = '#e9e6dc'; c.beginPath(); const u = w / 9, v = x + i * u; c.moveTo(v, y); c.lineTo(v + u, y); c.lineTo(v + u - 7, y + 10); c.lineTo(Math.max(x, v - 7), y + 10); c.fill(); }
  const chalk = (t: string, u: number, v: number, font: string, color: string, wide: number, right = false): void => { c.font = font; c.fillStyle = color; c.textAlign = right ? 'right' : 'left'; c.fillText(t, u, v, wide); }; // by hand on a board: it is part of the picture, like every sign here
  chalk(b.title, x + 10, y + 36, `24px ${FACE.hand}`, '#f3f0e6', w - 96); chalk(t, x + w - 10, y + 36, `22px ${FACE.hand}`, '#f3f0e6', 80, true); if (code) chalk(code, x + 10, y + 65, `22px ${FACE.typewriter}`, '#e8c55a', w - 20); c.textAlign = 'left'; c.globalAlpha = 1;
}

/** Another mood for those who play before him, and which. */
function feels(g: Game, d: Director): void { const m = d.feel(); if (m) g.ui.tell(MOOD[m] ?? m); }
/** The call sheet: what is wanted, where to go, and everything there is, to be asked for in one's own words. */
let knows: Meaning | null = null;
function* sheet(g: Game, s: State): Generator<any, void, any> {
  const meanings = (g as unknown as { assets: { get(id: string): Meaning } }).assets.get('word_meanings'); if (knows !== meanings) understand((knows = meanings)); // what words mean is 1.8 MB: asked for here, no title has to wait for it
  const { d, l } = s; if (!s.read) g.ui.tell(''); /* he has found it */ s.sheet = s.read = true; const shown = new Map<string, { spot: string; scene: number }>(); for (const name of Object.keys(MOVES)) { const w = d.where(name); if (w) shown.set(name, w); }
  const rows = [
    ...(g.input.device === 'touch' && d.current ? [{ id: 'mood it', label: 'Another mood', note: '', hint: 'The scene before you once more, and they feel different.', group: 'Here' }] : []), // a phone has no button left for it
    ...(d.only ? [] : s.shots.today.map((q, i) => ({ id: `wish ${i}`, label: WISHES[q.n]!.text, note: q.done ? 'on tape' : '', hint: q.at ? PLAN[q.at as SetName].name : '', group: 'Wanted today' }))),
    ...Object.values(l.sets).map((q) => ({ id: `set ${q.key}`, label: PLAN[q.key].name, note: `${q.spots.filter((k) => d.programmes[k]).length} spots`, hint: PLAN[q.key].about, group: 'Go to' })),
    ...[...shown.keys()].map((name) => ({ id: `move ${name}`, label: words(name), note: d.filmed.has(name) ? 'on tape' : '', hint: MOVES[name]!.about, group: 'Or see' })),
  ];
  const sets = Object.values(l.sets), names = [...sets.map((q) => ({ id: `set ${q.key}`, text: PLAN[q.key].name })), ...(d.only ? [] : s.shots.today.map((q, i) => ({ id: `wish ${i}`, text: WISHES[q.n]!.text }))), ...sets.map((q) => ({ id: `set ${q.key}`, text: `${PLAN[q.key].name} ${PLAN[q.key].called}` }))]; // a place or a wish by its name, a place by what else one calls it, and then all that people do
  const called = (t: string): string[] => { const all = t.toLowerCase().split(/[^a-z0-9]+/).filter((x) => x.length > 2); return all.length ? [...new Set(names.filter((q) => all.every((x) => ` ${q.text.toLowerCase().replace(/[^a-z0-9]+/g, ' ')}`.includes(` ${x}`))).map((q) => q.id))] : []; };
  const pick = g.ui.list('Call sheet', rows, { search: (t) => [...called(t), ...searchMoves(t, 14, true).map((h) => `move ${h.name}`).filter((id) => shown.has(id.slice(5)))], hint: 'What would you like to see?', ...(!d.only && s.shots.due ? { at: `wish ${s.shots.today.indexOf(s.shots.due)}` } : {}) /* it opens at the next one that is missing */ }); yield pick; s.sheet = false; const v = pick.value; if (!v) return;
  const [kind, name] = v.split(' ') as [string, string]; if (kind === 'mood') return feels(g, d);
  const stands = (spot: string, scene: number, move: string): void => { const seat = d.show(spot, scene); s.said.add(l.spots[spot]!.set); go(g, seat.view, seat.look); s.man = new Cameraman(spot, move, g.player as any); };
  if (kind === 'wish') { const q = s.shots.today[+name]!, at = s.shots.scene(q); s.shots.want = q.n; wanted(g, s); if (at) stands(at.spot, at.scene, at.move); return; } // before the very scene: at the door of its set he would look for it among twenty others
  if (kind === 'set') { const q = l.sets[name as SetName]!, spot = PLAN[q.key].first.split(' ').find((k) => d.programmes[k] && !d.closed(k)); if (spot) stands(spot, 0, d.programmes[spot]!.scenes[0]!.moves.split(' ')[0]!); else go(g, q.entry, q.facing); g.ui.caption(PLAN[q.key].name, '', { seconds: 2.6 }); return; } // where something is going on, not at its edge, where nobody is
  const w = shown.get(name)!; stands(w.spot, w.scene, name);
}
/** In which set he is: that of the nearest spot, or else of the ground he stands on. */
function place(g: Game, l: Lot): SetName { const p = g.player.position; let best: SetName | null = null, least = 8; for (const s of Object.values(l.spots)) { const d = Math.hypot(s.at.x - p.x, s.at.z - p.z); if (d < least && Math.abs(s.at.y - p.y) < 3) { least = d; best = s.set; } } return best ?? l.near(p); }
/** The scene of that title, or the first that has it in its title. */
const titled = (all: readonly { title: string }[], t: string): number => { const i = all.findIndex((x) => x.title.toLowerCase() === t); return i >= 0 ? i : Math.max(0, all.findIndex((x) => x.title.toLowerCase().includes(t))); };
/** There, with a cut. */
function go(g: Game, at: THREE.Vector3, facing: number | THREE.Vector3): void { g.cam.cut(() => { (g.player as any).warp(at, typeof facing === 'number' ? facing : g.world.heading(facing, at)); if (typeof facing !== 'number') eyes(g, at, facing); }); }
/** Looks up or down to it as well: whoever lies on the ground is in the picture. */
function eyes(g: Game, at: THREE.Vector3, to: THREE.Vector3): void { (g.player as any).pitch = (Math.atan2(to.y - at.y - 1.62, Math.hypot(to.x - at.x, to.z - at.z)) * 180) / Math.PI; }

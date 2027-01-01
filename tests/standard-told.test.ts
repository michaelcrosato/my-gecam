// Goal, tips and prompts written into the picture (engine/src/ui/told.ts): one at a time, in the letters of the machine that records, round everything else and beside whoever is filmed.
// The places are arithmetic and tried out here in hundreds of rooms; what comes out on the tape and under the player's hands is looked at in a browser.
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { tongue } from '../engine/src/core/tongue.ts';
import { presets } from '../engine/src/input/presets.ts';
import type { Rect } from '../engine/src/ui/room.ts';
import type { Line, Writer } from '../engine/src/ui/told.ts';
import type { Style } from '../engine/src/ui/style.ts';
import { rig } from './helpers/input.ts';
import { pagesOf } from './ui-lab.ts';

/** A pen that leaves no trace and takes every letter to be 0.55 of its size wide. */
const pen = (): any => { const own: Record<string, any> = { font: '10px x', letterSpacing: '0px', getTransform: () => ({ a: 1.125, d: 1, e: 0, f: 0 }), measureText: (t: string) => { const size = parseFloat(/([\d.]+)px/.exec(own['font'])![1]); return { width: [...t].length * (size * 0.55 + parseFloat(own['letterSpacing'])), actualBoundingBoxAscent: size * 0.74, actualBoundingBoxDescent: size * 0.2 }; }, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), createLinearGradient: () => ({ addColorStop() {} }) }; return new Proxy(own, { get: (o, k: string) => (k in o ? o[k] : () => undefined) }); };
(globalThis as any).OffscreenCanvas ??= class { width: number; height: number; private c = pen(); constructor(w: number, h: number) { this.width = w; this.height = h; } getContext() { return this.c; } };
const { Told, readIn } = await import('../engine/src/ui/told.ts'), { Space } = await import('../engine/src/ui/space.ts'), { Room, meets } = await import('../engine/src/ui/room.ts');

const STYLES: readonly Style[] = ['tape', 'evidence', 'station', 'race', 'network', 'film'];
const PICTURES = { '16:9': new Space({ aspect: 16 / 9, samples: 960, lines: 480 }), '4:3': new Space(), '21:9': new Space({ aspect: 64 / 27, samples: 1280, lines: 480 }) };
const writer = (style: Style, him: readonly Rect[] = [], more: Partial<Writer> = {}): Writer => ({ c: pen(), fill: '#efefef', style, large: false, cockpit: false, him, ...more });
const { input } = rig({ actions: presets.walk() });
const GOAL: Line = { kind: 'goal', text: 'Find 3 signs of Bigfoot and show them to the camera' }, TIP: Line = { kind: 'tip', title: 'Between us', text: 'Dark mud takes a wooden foot. {interact} first, or slip behind the shed: caught three times and it is over.' }, OFFER: Line = { kind: 'offer', text: 'Take the notebook', action: 'interact' };
const body = (x: number, high: number, foot: number): Rect => ({ what: 'filmed', x0: x - high * 0.2, x1: x + high * 0.2, y0: foot - high, y1: foot });

describe('places', () => {
  test('nothing lies on anything, nothing leaves the picture, and nobody who is filmed is written over while there is a place beside him', () => {
    let seed = 7; const next = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647; let covered = 0, free = 0, narrow = 0;
    for (const style of STYLES) for (const [name, on] of Object.entries(PICTURES)) for (let n = 0; n < 60; n++) {
      const room = new Room(), told = new Told(), him = Array.from({ length: 1 + Math.floor(next() * 2) }, () => body(on.left + next() * (on.right - on.left), 120 + next() * 420, 260 + next() * 300)), lines = [[GOAL], [TIP], [OFFER], [OFFER, GOAL], [OFFER, TIP]][n % 5];
      for (let i = Math.floor(next() * 4); i > 0; i--) { const w = 90 + next() * 220, h = 26 + next() * 60, x = next() < 0.5 ? on.left : on.right - w, y = next() < 0.5 ? on.top + next() * 60 : on.foot - h - next() * 60; room.take('stamp', x, y, x + w, y + h); }
      const was = [...room.taken]; told.put(writer(style, him), on, room, input, lines); const mine = told.taken, where = `${style} ${name} ${n}`;
      for (const [i, r] of mine.entries()) {
        for (const o of [...was, ...mine.slice(i + 1)]) assert.ok(!meets(r, o), `${where}: ${r.what} lies on ${o.what}`); assert.ok(r.x0 >= on.left - 1 && r.x1 <= on.right + 1 && r.y0 >= on.high && r.y1 <= on.low, `${where}: ${r.what} leaves the picture ${JSON.stringify(r)}`);
        if (!him.some((p) => meets(p, r))) continue; covered++;
        // Is there really nowhere else? Everything that was there when this line looked for its place, and every place on a fine grid, for the narrowest of its shapes.
        const l = lines.find((l) => (l.kind === 'offer') === (r.what === 'offer'))!, long = l.text.length > 62 && !['tape', 'evidence'].includes(style) ? 0.86 : 1, shapes = [...(told as any).cache].find(([k]) => k.includes(`|${l.kind}|`))![1].map((s: { w: number; h: number }) => ({ w: s.w * long, h: s.h * long })) as { w: number; h: number }[], [side, air] = l.kind === 'offer' ? [16, 8] : [6, 15];
        for (const s of shapes) for (let x = on.left; x + s.w <= on.right; x += 5) for (let y = on.high + 24; y + s.h <= on.low - 26; y += 5) { const q = { x0: x - side, y0: y - air, x1: x + s.w + side, y1: y + s.h + air }; if (![...was, ...mine.slice(0, i), ...him].some((o) => meets(q, o))) assert.fail(`${where}: "${l.text.slice(0, 20)}" lies over somebody at ${[r.x0, r.y0].map(Math.round)}, and ${Math.round(x)}, ${Math.round(y)} is free for ${Math.round(s.w)} x ${Math.round(s.h)}`); }
        free++;
      }
      narrow += mine.length;
    }
    assert.ok(narrow > 900, `${narrow} lines were written`); assert.ok(covered < narrow / 5, `${covered} of ${narrow} over somebody`); assert.equal(free, covered);
  });
  test('what is being read stays where it is, whatever comes up beside it, and goes only when its place is taken', () => {
    for (const style of STYLES) {
      const on = PICTURES['16:9'], told = new Told(), at = (what: string) => { const r = told.taken.find((r) => r.what === what); return r && [r.x0, r.y0].map(Math.round); }, put = (lines: Line[], more: (r: InstanceType<typeof Room>) => void = () => {}) => { const room = new Room(); more(room); told.put(writer(style), on, room, input, lines); };
      put([GOAL]); const goal = at('message'); assert.ok(goal, style); put([OFFER, GOAL]); assert.deepEqual(at('message'), goal, `${style}: a prompt has pushed the goal away`); assert.ok(at('offer')); const offer = at('offer');
      put([OFFER, GOAL], (r) => r.take('stamp', on.right - 200, on.top, on.right, on.top + 40)); assert.deepEqual([at('message'), at('offer')], [goal, offer], style); put([OFFER]); assert.deepEqual(at('offer'), offer, `${style}: the prompt has moved because the goal has gone`);
      put([OFFER, GOAL]); put([OFFER, GOAL], (r) => r.take('speech', goal[0] + 20, goal[1] + 6, goal[0] + 300, goal[1] + 60)); assert.notDeepEqual(at('message'), goal, `${style}: somebody speaks right there`);
    }
  });
  test('what is being read gives way once, in the same rows, to what has no other place; then it waits until that is gone, and nobody who walks behind it moves it', () => {
    for (const style of STYLES) {
      const on = PICTURES['16:9'], told = new Told(), put = (more: Rect[] = [], him: Rect[] = [], take = 0): string | undefined => { const room = new Room(); room.taken.push(...more); told.put(writer(style, him, { take }), on, room, input, [TIP]); return told.taken.filter((r) => r.what === 'message').map((r) => `${[r.x0, r.y0].map(Math.round)} ${Math.round(r.x1 - r.x0)} x ${Math.round(r.y1 - r.y0)}`)[0]; };
      const first = put()!, size = (at: string | undefined) => at?.split(' ').slice(1).join(' '), on_ = (what: string, soft = false, reach = 40): Rect => { const [r] = told.taken; return { what, x0: r!.x0 - 20, x1: r!.x0 + 120, y0: r!.y0 - 20, y1: r!.y0 + reach, ...(soft ? { soft } : {}) }; }, rest = (seconds: number) => told.step(seconds);
      assert.equal(put([], [body(told.taken[0]!.x0 + 90, 320, 470)]), first, `${style}: somebody has walked behind it`); assert.equal(put([on_('own', true, 8)]), first, `${style}: a drawing of the game's grazes it`);
      const thing = on_('second'), second = put([thing])!; assert.ok(second && second !== first, `${style}: it stays under a second picture`); assert.equal(size(second), size(first), `${style}: its rows break in another way`); assert.equal(put(), second, `${style}: it goes back when that is gone, and has moved twice`);
      const more = on_('second'); assert.equal(put([more]), undefined, `${style}: it has moved twice`); assert.equal(told.lacks, true); assert.equal(put(), second, `${style}: its place is free again`); assert.equal(put([on_('own', true)]), second, `${style}: a mere drawing makes it wait`);
      put([more]); assert.equal(rest(2.9), false); assert.equal(put([more]), undefined); assert.equal(rest(0.2), true, 'nobody waits for ever'); const third = put([more])!; assert.ok(third && third !== second, `${style}: it never comes back`); assert.equal(put(), third);
    }
  });
  test('it stands on nobody\'s face, unless there is no other place at all; and when a cut has put one under it, it goes from there once', () => {
    for (const style of STYLES) for (const [name, on] of Object.entries(PICTURES)) {
      const near: Rect = { what: 'filmed', x0: 0, x1: on.W, y0: 90, y1: 480 }, face = near.y0 + (near.y1 - near.y0) * 0.34, close = new Told(); close.put(writer(style, [near]), on, new Room(), input, [GOAL]); assert.ok(close.taken[0]!.y0 >= face || close.taken[0]!.y1 <= near.y0, `${style} ${name}: he fills the picture, and it stands on his face, which ends at ${Math.round(face)}: ${JSON.stringify(close.taken[0])}`);
      const told = new Told(), put = (take: number, him: Rect[]): Rect => { told.put(writer(style, him, { take }), on, new Room(), input, [GOAL]); return { ...told.taken[0]! }; }, was = put(1, []), his: Rect = { what: 'filmed', x0: was.x0 + 10, x1: was.x0 + 130, y0: was.y0 - 10, y1: was.y0 + 330 }, eyes = { ...his, y1: his.y0 + 340 * 0.34 };
      assert.deepEqual(put(1, [his]), was, `${style} ${name}: he has walked there`); const now = put(2, [his]); assert.ok(!meets(now, eyes), `${style} ${name}: a cut, and it stands on his face`); const next: Rect = { ...his, x0: now.x0 + 10, x1: now.x0 + 130, y0: now.y0 - 10, y1: now.y0 + 330 }; assert.deepEqual(put(3, [next]), now, `${style} ${name}: once is enough`);
    }
  });
  test('where nothing is in the way each line has the place of its machine: under the counter, in the lower third, over the panel of a cockpit', () => {
    for (const style of STYLES) for (const cockpit of [false, true]) { const on = PICTURES['16:9'], told = new Told(); told.put(writer(style, [], { cockpit }), on, new Room(), input, [OFFER, GOAL]); const [offer, goal] = ['offer', 'message'].map((w) => told.taken.find((r) => r.what === w)!), top = goal.y0 < 160, where = `${style}${cockpit ? ' in a cockpit' : ''}: ${JSON.stringify(told.taken)}`; assert.equal(top, cockpit || style === 'tape' || style === 'evidence', where); assert.ok(Math.abs(offer.x0 + offer.x1 - on.W) < 4, where); assert.ok(cockpit ? offer.y1 < 290 : offer.y0 > 300, where); if (style !== 'film' && !cockpit) assert.equal(goal.x0, on.left, where); }
  });
  test('beside a caption there is no column of single words: it goes above it, or waits', () => {
    const says: Line[] = [{ kind: 'goal', text: 'Flash your lights to start: {interact}' }, { kind: 'tip', text: 'The gap that decides is getting smaller.' }, GOAL, TIP]; let above = 0;
    for (const style of STYLES) for (const l of says) for (const on of [PICTURES['4:3'], new Space({ aspect: 8 / 9, samples: 480, lines: 480 })]) {
      const told = new Told(), room = new Room(), caption = on.left + (on.right - on.left) * 0.6; room.take('caption', on.left, on.foot - 170, caption, on.foot - 70); room.take('stamp', on.left, on.foot - 60, on.left + 200, on.foot); told.put(writer(style, [], { large: true }), on, room, input, [l]);
      for (const laid of [...(told as any).cache.values()][0].slice(1)) { const words = laid.rows.reduce((n: number, r: any) => n + r.bits.length, 0); assert.ok(laid.rows.length * 1.5 <= words, `${style}: ${words} words in ${laid.rows.length} rows`); }
      const at = told.taken[0]; if (at && at.y1 <= on.foot - 170) above++;
    }
    assert.ok(above > 20, `${above} above the caption`);
  });
  test('without any place it waits, says so, and comes as soon as there is one', () => {
    const on = PICTURES['4:3'], told = new Told(), full = new Room(); full.take('board', 0, 0, on.W, on.H); const lost = told.put(writer('tape'), on, full, input, [OFFER, GOAL]); assert.deepEqual([lost, told.taken.length, told.lacks], [42, 0, true]);
    assert.equal(told.put(writer('tape'), on, new Room(), input, [OFFER, GOAL], true), 0, 'only tried'); assert.equal(told.taken.length, 0); told.put(writer('tape'), on, new Room(), input, [OFFER, GOAL]); assert.deepEqual([told.taken.length, told.lacks], [2, false]);
  });
});

describe('words and rows', () => {
  const rowsOf = (style: Style, l: Line, on = PICTURES['16:9']): string[] => { const told = new Told(); told.put(writer(style), on, new Room(), input, [l]); const laid = [...(told as any).cache.values()][0][0], at = laid.rows.map((r: any) => r.bits.map((b: any) => b.bit.word ?? `[${b.bit.label ?? b.bit.control}]`).join(' ')); for (const r of laid.rows) assert.ok(r.w <= laid.w + 0.5 && r.w > 0, `${style}: a row sticks out of its box`); return at; };
  test('rows end where a clause ends, a button keeps its words, no word is left alone', () => {
    assert.deepEqual(rowsOf('race', { kind: 'tip', text: 'Hold {run} to go, let go to brake, {crouch} to steer' }), ['Hold [SHIFT] to go,', 'let go to brake, [C] to steer']);
    for (const style of STYLES) { const rows = rowsOf(style, TIP); assert.equal(rows[0], 'Between us', style); assert.ok(rows.length <= 6, `${style}: ${rows.length} rows`); assert.ok(rows.at(-1)!.includes(' '), `${style}: "${rows.at(-1)}" stands alone`); const with_ = rows.find((r) => r.includes('[E]'))!; assert.match(with_, /\[E\] first,/, style); }
  });
  test('a prompt says Hold where one press is not enough, and names one button', () => { assert.deepEqual(rowsOf('tape', { ...OFFER, held: 0.4 }), ['Hold [E] Take the notebook']); assert.deepEqual(rowsOf('film', OFFER), ['[E] Take the notebook']); assert.deepEqual(rowsOf('tape', { kind: 'hint', text: 'Click to look around', button: { control: 'MouseLeft', style: 'playstation' } }), ['[MouseLeft] Click to look around']); });
  test('Japanese breaks where its words end and not before a full stop, and a word longer than a row is cut', () => {
    for (const style of STYLES) { const jp = rowsOf(style, { kind: 'goal', text: '湾岸線を走って、ライバルの車を追い越してから、次の出口で高速道路を降りてください。それから橋の下でガレージの明かりが消えるまで待ってください。' }); assert.ok(jp.length > 1, style); for (const r of jp) assert.ok(!/^[、。]/.test(r), `${style}: ${r}`); const names = rowsOf(style, { kind: 'goal', text: '湾岸線でSKYLINEを追い越して、次の出口で高速道路を降りる。それから橋の下のガレージでSUPRAを待つ' }); assert.ok(names.length > 1, style); assert.match(names.join('|'), /SKYLINE.*SUPRA/, `${style}: a foreign name stays whole: ${names.join('|')}`); const long = rowsOf(style, { kind: 'goal', text: 'x'.repeat(90) }); assert.ok(long.length > 1, `${style}: ${long.join('|')}`); assert.equal(long.join('').replace(/ /g, '').length, 90); }
  });
  test('Arabic runs from right to left, with buttons and foreign names in their places', () => {
    for (const style of STYLES) { const [row] = rowsOf(style, { kind: 'tip', text: 'اضغط {interact}. ثم ابحث عن Big Foot هنا' }).slice(0, 1), whole = rowsOf(style, { kind: 'tip', text: 'اضغط {interact}. ثم ابحث عن Big Foot هنا' }).join(' '); assert.ok(row.trimEnd().endsWith('اضغط'), `${style}: the first word stands at the right: ${row}`); assert.match(whole, /\. \[E\]/, `${style}: the full stop comes after the button`); assert.match(whole, /Big Foot/, style); }
  });
  test('the yellow stroke of a racing video stands where one begins to read: at the left, and at the right in Arabic', () => {
    const was = tongue.dir, where = (dir: 'ltr' | 'rtl'): { stroke: number; ground: number } => {
      const seen: Record<string, number> = {}, c = pen(); c.moveTo = (x: number) => { seen[c.fillStyle] ??= x; }; tongue.dir = dir;
      new Told().put(writer('race', [], { c }), PICTURES['16:9'], new Room(), input, [{ kind: 'goal', text: 'Open the gap' }]); return { stroke: seen['#f2c81e']!, ground: seen['#0b0b0e']! };
    };
    try { const l = where('ltr'), r = where('rtl'); assert.ok(l.stroke > 0); assert.equal(l.stroke, l.ground, 'at the left end of the first row'); assert.ok(r.stroke > r.ground + 80, `in Arabic the row begins at ${r.ground} and the stroke stands at ${r.stroke}`); } finally { tongue.dir = was; }
  });
  test('what is too long for what is free of a picture comes in pieces: cut where a clause ends if one is near, each a fair share, and no word of it lost or said twice', () => {
    const LONG: Line = { kind: 'tip', title: 'Between us', text: 'Keep the lamp low when it comes. Hold {crouch} until the steps are gone, then run for the fence with {run}, and do not look back at the trees, because it only follows those who look at it for longer than a breath or two.' }, words = (style: Style, piece?: [number, number]) => rowsOf(style, { ...LONG, title: undefined, piece } as Line).join(' ').split(/\s+/);
    for (const style of STYLES) for (const n of [2, 3, 4]) { const all = words(style), parts = Array.from({ length: n }, (_, i) => words(style, [i, n])); assert.deepEqual(parts.flat(), all, `${style} in ${n}`); for (const p of parts) assert.ok(p.length > all.length / n / 2 && p.length < (all.length / n) * 1.6, `${style} in ${n}: a piece of ${p.length} words of ${all.length}`); assert.match(parts[0].at(-1)!, /[.,]$/, `${style} in ${n}: ${parts[0].join(' ')}`); }
    assert.equal(rowsOf('tape', { ...LONG, piece: [1, 2] } as Line)[0], 'Between us', 'who says it stands over each of them'); const jp = [0, 1].map((i) => rowsOf('station', { kind: 'goal', text: '湾岸線を走って、ライバルの車を追い越してから、次の出口で高速道路を降りてください。', piece: [i, 2] } as Line).join('')); assert.match(jp[0]!, /、$/); assert.match(jp[1]!, /。$/); for (const i of [0, 1, 2, 3]) assert.ok(rowsOf('tape', { kind: 'goal', text: 'Run now', piece: [i, 4] } as Line).join('').length > 0, 'two words in four pieces');
  });
  test('a whole letter, handed over as a tip by mistake, does not hold the game up', () => { const text = Array.from({ length: 40 }, (_, i) => `Keep the lamp off while it is near and wait until you hear it go down to the water, number ${i}`).join(', '), t = performance.now(); assert.ok(rowsOf('tape', { kind: 'tip', text }).length > 90); assert.ok(performance.now() - t < 4000, `${text.length} letters took ${Math.round(performance.now() - t)} ms`); });
  test('it stands long enough to be read', () => { assert.ok(readIn('Find the car') > 1.4 && readIn('Find the car') < 2); assert.ok(readIn(TIP.text) > 5 && readIn(TIP.text) < 8); });
});

const open = pagesOf(path.join(import.meta.dirname, 'labs/ui'), { reel: 'no' });
type Hands = Awaited<ReturnType<typeof open>>;
const CAMERAS: Record<Style, Record<string, string>> = { tape: { camera: 'hi8' }, evidence: { camera: 'dashcam' }, race: { camera: 'hi8', controls: 'drive' }, film: { camera: 'film16color' }, station: { camera: 'betacam' }, network: { camera: 'betacam', controls: 'drive', station: 'CTN' } };
/** Two pictures have been written since, however slow the machine is. */
const written = async (h: Hands): Promise<void> => { const n = await S(h, '__written'); await h.soon('no picture is written', async () => (await S(h, '__written')) >= n + 2); };
/** Into the game, past what the lab itself has to say. */
const start = async (h: Hands): Promise<void> => { await h.key('Enter'); await h.until('play'); await h.ahead(2.4); await h.eval(() => { const g = globalThis as any, { ui } = g.__gecamSession.run, frame = ui.frame.bind(ui); g.__written = 0; ui.frame = () => { frame(); g.__written++; }; ui.hud.hush(); ui.goal(null); ui.cues.clear(); }); await written(h); };
/** What is up in the picture, and what is only waiting; how much ink there is where it should be. */
const up = (h: Hands) => h.eval(() => {
  const { ui } = (globalThis as any).__gecamSession.run, { told } = ui.hud, { on } = ui, c = ui.sheet.still.getContext('2d'), ink = (r: any) => { const d = c.getImageData(Math.round(r.x0 * on.dense), Math.round(r.y0), Math.max(1, Math.round((r.x1 - r.x0) * on.dense)), Math.max(1, Math.round(r.y1 - r.y0))).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 128) n++; return n; };
  return { lines: ui.hud.lines.map((l: any) => [l.kind, l.text]), boxes: told.taken.map((r: any) => ({ what: r.what, x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1, ink: ink(r) })), time: ui.g.time };
}) as Promise<{ lines: [string, string][]; boxes: { what: string; x0: number; y0: number; x1: number; y1: number; ink: number }[]; time: number }>;
/** Offers something in every step of the game, as a game does, until it is told to stop. */
const offers = (h: Hands, call: string): Promise<unknown> => S(h, `(() => { const step = ui.step.bind(ui); let on = true; globalThis.__stop = () => { on = false; }; ui.step = (dt) => { if (on) ${call}; step(dt); }; })()`);
const S = (h: Hands, code: string): Promise<any> => h.eval(new Function(`const s = globalThis.__gecamSession, g = s.run, ui = g.ui, hud = ui.hud; return (${code});`) as () => unknown);

describe('in the picture', { timeout: 900000 }, () => {
  test('one thing at a time: the goal, then the tips as they came, each as long as it takes to read', async () => {
    const h = await open(); await start(h); await S(h, "(ui.goal('Find the car'), ui.tell('First tip of two', { seconds: 9 }), ui.tell('Second tip', { seconds: 2 }))"); await written(h);
    const seen: [string, number][] = [], watch = async (to: number) => { const { time } = await up(h); for (let t = time; t < time + to; t += 0.25) { await h.ahead(t); await written(h); const u = await up(h), what = u.lines.map((l) => l[1]).join(' + ') || 'nothing'; assert.ok(u.boxes.filter((b) => b.what === 'message').length <= 1, 'two at once'); if (seen.at(-1)?.[0] !== what) seen.push([what, u.time]); } };
    await watch(9); assert.deepEqual(seen.map((s) => s[0]), ['Find the car', 'First tip of two', 'Second tip', 'nothing']); const long = seen.slice(1).map((s, i) => s[1] - seen[i][1]); assert.ok(long[0] > 1.2 && long[0] < 2.2 && long[1] > 1.4 && long[1] < 2.6 && long[2] > 1.6 && long[2] < 2.6, `they stood ${long.map((v) => v.toFixed(1))} s`);
    // Alone it stands its full time; a tip that comes when it can have been read already does not wait at all.
    seen.length = 0; await S(h, "ui.goal('Find the car once more')"); await watch(4); assert.deepEqual(seen.map((s) => s[0]), ['Find the car once more']); await S(h, "ui.tell('Now!', { seconds: 1.5 })"); await written(h); assert.deepEqual((await up(h)).lines, [['tip', 'Now!']]); await watch(2.5); assert.equal(seen.at(-1)![0], 'nothing');
    // A new goal goes first, and the tip it has pushed aside comes back.
    seen.length = 0; await S(h, "ui.tell('Slowly does it', { seconds: 6 })"); await watch(1); await S(h, "ui.goal('Run')"); await watch(6); assert.deepEqual(seen.map((s) => s[0]).slice(0, 3), ['Slowly does it', 'Run', 'Slowly does it']);
    await h.close();
  });
  test('who has had the goal before his eyes, as in the countdown of a round, gets the tip at once', async () => {
    const h = await open(), LONG = 'The engine has quit. Glide her onto the beach strip', first = async (known: boolean): Promise<string> => { await S(h, `(hud.hush(), ui.goal(null), ui.goal('${LONG}'), hud.known = ${known}, ui.tell('Over to the strip', { seconds: 9 }))`); const { time } = await up(h); await h.ahead(time + 1); await written(h); return (await up(h)).lines[0]?.[1]; };
    await start(h); assert.equal(await first(false), LONG, 'a new goal has its time'); assert.equal(await first(true), 'Over to the strip', 'he reads the goal a second time and waits for what to do'); await h.close();
  });
  test('a tip or a goal that finds no place as a whole is not waited for: it comes in pieces, all of it, and then the next has its turn', async () => {
    const h = await open('tv'); await S(h, "s.settings.set('picture', 'old')"); await start(h); await h.eval(() => { const g = globalThis as any, { told } = g.__gecamSession.run.ui.hud, paint = told.paint.bind(told); g.__read = []; told.paint = (w: any, hand: any, laid: any, l: any) => { const t = laid.rows.flatMap((r: any) => r.bits.map((b: any) => b.bit.word ?? `{${b.bit.label}}`)).join(' '); if (g.__read.at(-1) !== t) g.__read.push(t); return paint(w, hand, laid, l); }; });
    const LONG = 'Keep the lamp off while it is near and wait until you hear it go down to the water again, then walk along the fence to the shed and take the second reel from the shelf behind the door.', read = () => h.eval(() => (globalThis as any).__read) as Promise<string[]>;
    for (const what of ['tip', 'goal'] as const) {
      await S(h, '(__read.length = 0, ui.goal(null), hud.hush())'); await S(h, what === 'tip' ? `(ui.tell('${LONG}'), ui.tell('Second tip'))` : `(ui.goal('${LONG}'), ui.tell('Second tip'))`); const { time } = await up(h); let t = time; for (; t < time + 40 && !(await read()).includes('Second tip'); t += 0.5) { await h.ahead(t); await written(h); }
      const all = await read(), parts = all.slice(0, all.indexOf('Second tip')); if (parts[0] === LONG && parts.length > 1) parts.shift(); /* for a moment, before the camera has written its own signs, all of it may fit */ assert.ok(all.includes('Second tip'), `${what}: what comes after it waits for ever: ${all.join(' | ')}`); assert.ok(parts.length > 1, `${what}: it has a place as a whole, so this shows nothing`); assert.equal(parts.join(' '), LONG, `${what}: all of it was there to be read`); assert.ok(t - time > 9 && t - time < 25, `${what}: ${(t - time).toFixed(1)} s`);
    }
    // Something has taken all of the picture: whoever has waited for it long enough hears no more of it, and the maker of the game reads why.
    await S(h, '(__read.length = 0, ui.goal(null), hud.hush(), hud.told.__find = hud.told.find, hud.told.find = () => null, ui.tell("Nobody will ever read this"), ui.tell("But this"))'); await written(h); const from = (await up(h)).time; for (let t = from; t < from + 9; t += 0.5) { await h.ahead(t); await written(h); } await S(h, '(delete hud.told.find, ui.stale = true, 0)'); await h.ahead(from + 11); await written(h); assert.deepEqual(await read(), ['But this']); assert.equal((await S(h, "[...g.notes].filter((w) => /Nobody will ever read this.*finds no place/.test(w))")).length, 1);
    // Where nothing waits behind it, it goes on waiting itself: whatever fills the picture may be gone in a while.
    await S(h, '(__read.length = 0, hud.hush(), hud.told.find = () => null, ui.tell("Alone"))'); await written(h); const then = (await up(h)).time; for (let t = then; t < then + 16; t += 0.5) { await h.ahead(t); await written(h); } assert.deepEqual(await read(), []); await S(h, '(delete hud.told.find, ui.stale = true, 0)'); await h.ahead(then + 17.5); await written(h); assert.deepEqual(await read(), ['Alone']); await h.close();
  });
  test('all six machines write it on the tape and nothing of it on the page, which keeps the words for those who have them read out', async () => {
    for (const style of STYLES) {
      const h = await open('tv', { ...CAMERAS[style], style }), a = style === 'race' || style === 'network' ? 'handbrake' : 'interact'; await start(h); await offers(h, `ui.offer('${a}', 'Show the trash can')`); await S(h, "ui.goal('Find 3 signs of Bigfoot')"); await written(h);
      const u = await up(h); assert.deepEqual(u.boxes.map((b) => b.what).sort(), ['message', 'offer'], style); for (const b of u.boxes) { const share = b.ink / ((b.x1 - b.x0) * (b.y1 - b.y0)); assert.ok(share > 0.25, `${style}: ${b.what} is ${(share * 100).toFixed(0)} % ink`); }
      assert.deepEqual(await h.eval(() => [...document.querySelectorAll<HTMLElement>('.goal, .offer')].map((e) => { let o = 1; for (let n: HTMLElement | null = e; n; n = n.parentElement) o *= +getComputedStyle(n).opacity; return [o, /Find 3 signs|Show the trash can/.test(e.textContent!)]; })), [[0, true], [0, true]], style);
      await S(h, '__stop()'); await h.key('Escape'); await h.until('pause'); await h.beat(3); const under = await up(h); assert.deepEqual([under.lines, under.boxes], [[], []], `${style}: the still picture under the pause menu, which shows the goal itself`); await h.close();
    }
  });
  test('it names the buttons of what the player holds, at once, and stays where it is', async () => {
    const h = await open('tv', { camera: 'hi8' }), named = () => S(h, "[...hud.told.cache.values()].flatMap((all) => all[0].rows.flatMap((r) => r.bits.filter((b) => b.plate).map((b) => b.bit.style.slice(0, 4) + ' ' + b.bit.control)))"); await start(h); await S(h, "ui.tell('{interact} opens it, {move} walks', { seconds: 1e4 })"); await written(h);
    assert.deepEqual(await named(), ['play KeyE', 'play KeyW', 'play KeyA', 'play KeyS', 'play KeyD']); const [at] = (await up(h)).boxes; await h.plug(); await h.pad(13); await h.becomes(named, ['play square', 'play leftStick']); const [now] = (await up(h)).boxes; assert.deepEqual([now.x0, now.y0], [at.x0, at.y0]); assert.ok(now.x1 < at.x1 - 30, 'the box still has room for four keys');
    await S(h, "s.screens.input.set({ glyphs: 'xbox' })"); await h.becomes(named, ['xbox square', 'xbox leftStick']); await h.close();
  });
  test('whoever is filmed is left alone: it goes beside him, and stays where it is when he walks behind it', async () => {
    for (const style of STYLES) {
      const h = await open('tv', { ...CAMERAS[style], style }); await start(h); const him = (x: number) => S(h, `(ui.bodies = () => [{ what: 'filmed', x0: ${x} - 70, x1: ${x} + 70, y0: 110, y1: 470 }], 0)`), clear = async (x: number) => { const { boxes } = await up(h); return boxes.length === 1 && boxes.every((b) => b.x1 < x - 69 || b.x0 > x + 69 || b.y1 < 111); };
      for (const x of [150, 427, 700]) { await S(h, 'ui.goal(null)'); await him(x); await written(h); await S(h, "ui.goal('Find 3 signs of Bigfoot and show them to the camera')"); await written(h); assert.ok(await clear(x), `${style}, he stands at ${x}: ${JSON.stringify(await up(h))}`); }
      await S(h, 'ui.goal(null)'); await him(-900); await written(h); await S(h, "ui.tell('Come and look at this once more', { seconds: 1e4 })"); await written(h); const { boxes: [b], time } = await up(h); await him((b.x0 + b.x1) / 2); for (let t = 0.5; t <= 4; t += 0.5) { await h.ahead(time + t); await written(h); const { boxes: [now] } = await up(h); assert.deepEqual([now.x0, now.y0, now.x1, now.y1], [b.x0, b.y0, b.x1, b.y1], `${style}: it hops while somebody reads it`); } await h.close();
    }
  });
  test('whoever speaks is written above what is being read at the foot, and words stay on their line until others come: neither of them hops while one reads', async () => {
    for (const style of ['station', 'race', 'network', 'film'] as const) {
      const h = await open('tv', { ...CAMERAS[style], style }); await start(h); await h.ahead(7); /* then nobody in the lab speaks by himself any more */ await S(h, '(hud.hush(), ui.goal(null), ui.cues.clear(), 0)'); const rect = async (what: string): Promise<number[]> => { await written(h); return S(h, `(() => { const r = ui.taken.find((r) => r.what === '${what}'); return r ? [r.x0, r.y0, r.x1, r.y1].map(Math.round) : null; })()`); }, say = (text: string) => S(h, `(ui.cues.clear(), ui.subtitle('${text}', { who: 'Norm', seconds: 1e3 }))`), past = async (seconds: number) => h.ahead((await up(h)).time + seconds);
      await say('Hello.'); const [, , , usual] = await rect('speech'); await S(h, '(ui.cues.clear(), 0)'); await S(h, "ui.tell('They film Norm. Run into his picture and wave', { seconds: 1e4 })"); const hint = await rect('message'); await say('I have seen strange things in this yard.'); assert.deepEqual(await rect('message'), hint, `${style}: speech has pushed it away`); const [, , , line] = await rect('speech'); assert.ok(line! <= hint[1]!, `${style}: the words stand on it, or below it: ${line}, ${hint}`);
      await past(1.5); assert.deepEqual([await rect('message'), (await rect('speech'))[3]], [hint, line], style); await say('Most of them were Dale.'); assert.deepEqual(await rect('message'), hint, `${style}: the next sentence has pushed it away`); const [, , , next] = await rect('speech'); await past(1.5);
      await S(h, 'hud.hush()'); assert.equal((await rect('speech'))[3], next, `${style}: the hint has gone, and the words fall in the middle of a sentence`); await say('He has never bought anything.'); assert.equal((await rect('speech'))[3], usual, `${style}: new words stand where they always do`); if (style === 'station') assert.ok(next! < usual!, 'this shows nothing: they were not above it');
      await S(h, "ui.caption('Norm Pruitt', 'Owns the garden center', { seconds: 1e3 })"); await past(1); const [, , , over] = await rect('speech'); await S(h, '(ui.title = null, ui.stale = true, 0)'); assert.equal((await rect('speech'))[3], over, `${style}: a name has gone, and the words fall`); await h.close();
    }
  });
  test('in a talk one reads nothing of what one had been told before: it waits, and has its time once more when the talk is over; what one is told in it is shown', async () => {
    const h = await open('tv', { camera: 'betacam' }); await start(h); const lines = async (after = 0.2): Promise<string[]> => { await h.ahead((await up(h)).time + after); await written(h); return (await up(h)).lines.map((l) => l[1]); }, held = (on: boolean) => S(h, `(g.player.frozen = ${on}, 0)`);
    // Somebody two steps in front of him, as far as the screen knows.
    await S(h, "(() => { const peek = ui.peek.bind(ui), at = g.player.position.clone(); at.z -= 2; globalThis.him = { position: at, alive: true }; ui.peek = (name) => (name === 'people' ? { all: [globalThis.him] } : peek(name)); })()");
    await S(h, "(ui.goal('Find the car'), ui.tell('Cones mark the signs', { seconds: 3 }))"); assert.deepEqual(await lines(), ['Find the car']); await held(true); assert.deepEqual(await lines(), [], 'it stands between their words'); assert.deepEqual(await lines(8), [], 'it does not wait to the end');
    await S(h, "ui.tell('Next scene', { seconds: 2 })"); assert.deepEqual(await lines(), ['Next scene'], 'this belongs to the talk'); assert.deepEqual(await lines(2.4), []); await held(false); assert.deepEqual(await lines(), ['Find the car']); assert.deepEqual(await lines(1.6), ['Cones mark the signs']); assert.deepEqual(await lines(1.6), ['Cones mark the signs'], 'and it has all its time'); assert.deepEqual(await lines(2), []);
    await S(h, "ui.tell('Cones mark the signs', { seconds: 9 })"); assert.deepEqual(await lines(3), ['Cones mark the signs']); await held(true); assert.deepEqual(await lines(1), []); await held(false); assert.deepEqual(await lines(), [], 'he had read it, and reads it again');
    await S(h, "(ui.tell('Press to go on', { seconds: 2 }), (g.player.frozen = true), 0)"); assert.deepEqual(await lines(), ['Press to go on'], 'told first, and held still in the same breath'); await held(false); await lines(3);
    // The game holds him still in a scene of another kind, with nobody before him, and moves him itself: there he has to read what to do.
    await S(h, '(globalThis.him.position.z += 20, 0)'); await S(h, "ui.goal('Stand in front of him')"); await held(true); assert.deepEqual(await lines(1), ['Stand in front of him']); await h.close();
  });
  test('on a phone the cards told before a talk are put away as long as it lasts, and come back with their time', async () => {
    const h = await open('tall', { camera: 'betacam' }); await h.tap('[data-id=play]'); await h.until('play'); await h.ahead(7); const seen = async (after = 0.2): Promise<string[]> => { await h.ahead((await S(h, 'g.time')) + after); await h.beat(3); return h.eval(() => [...document.querySelectorAll<HTMLElement>('.goal.on, .notice')].filter((e) => e.getClientRects().length).map((e) => e.querySelector('.notice-text')?.textContent ?? e.textContent!)); };
    await S(h, "(() => { hud.hush(); const peek = ui.peek.bind(ui), at = g.player.position.clone(); at.z -= 2; const him = { position: at, alive: true }; ui.peek = (name) => (name === 'people' ? { all: [him] } : peek(name)); ui.goal('Find the car'); ui.tell('Cones mark the signs', { seconds: 3 }); })()"); assert.deepEqual(await seen(), ['Find the car', 'Cones mark the signs']);
    await S(h, '(g.player.frozen = true, 0)'); assert.deepEqual(await seen(), []); await S(h, "ui.tell('Next scene', { seconds: 2 })"); assert.deepEqual(await seen(), ['Next scene']); assert.deepEqual(await seen(6), []); await S(h, '(g.player.frozen = false, 0)'); assert.deepEqual(await seen(), ['Find the car', 'Cones mark the signs']); assert.deepEqual(await seen(9), []);
    await S(h, "ui.tell('Cones mark the signs', { seconds: 9 })"); assert.deepEqual(await seen(4), ['Cones mark the signs']); await S(h, '(g.player.frozen = true, 0)'); assert.deepEqual(await seen(), []); await S(h, '(g.player.frozen = false, 0)'); assert.deepEqual(await seen(), [], 'he had read it, and reads it again'); await h.close();
  });
  test('on a phone a tip is closed by its cross, and no finger beside it says what to do', async () => {
    const h = await open('tall', { camera: 'hi8' }); await h.tap('[data-id=play]'); await h.until('play'); await S(h, "(hud.hush(), ui.tell('Too low: pull up', { seconds: 60 }), 0)"); await h.beat(3); const there = () => h.eval(() => document.querySelectorAll('.notice').length);
    assert.equal(await there(), 1); const r = await h.see('.notice-close'); assert.ok(r.w >= 24, `the cross is ${r.w} wide`); await h.tap('.notice-text'); await h.beat(2); assert.equal(await there(), 1, 'a tap on its text reads on'); await h.tap('.notice-close'); await h.beat(2); assert.equal(await there(), 0); await h.close();
  });
  test('a held button fills up without anything being thought over again', async () => {
    const h = await open('tv', { camera: 'betacam' }); await start(h); await S(h, '(globalThis.__held = 0)'); await offers(h, "ui.offer('interact', 'Press the wooden foot', globalThis.__held)"); await written(h); const bright = () => S(h, "(() => { const r = hud.told.taken[0], { on } = ui, d = ui.sheet.still.getContext('2d').getImageData(Math.round(r.x0 * on.dense), Math.round(r.y1) - 6, Math.round((r.x1 - r.x0) * on.dense), 1).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200) n++; return n / (d.length / 4); })()"), turn = await S(h, 'hud.turn'), empty = await bright();
    assert.ok(empty < 0.05, `${empty}`); for (const [held, lo, hi] of [[0.5, 0.4, 0.6], [1, 0.9, 1.1]]) { await S(h, `(globalThis.__held = ${held})`); await h.soon(`the bar never shows ${held}`, async () => { const b = await bright(); return b > lo && b < hi; }, async () => `it shows ${await bright()}`); } assert.equal(await S(h, 'hud.turn'), turn); await h.close();
  });
  test('large captions make these larger as well, where the machine has more than one size', async () => {
    for (const [camera, more] of [['betacam', true], ['hi8', false]] as const) { const h = await open('tv', { camera }); await start(h); await S(h, "ui.goal('Find the car')"); await written(h); const wide = async () => { const [b] = (await up(h)).boxes; return b.x1 - b.x0; }, before = await wide(); await S(h, "s.settings.set('captions', 'large')"); await written(h); const now = await wide(); assert.ok(more ? now > before * 1.2 : Math.abs(now - before) < 1, `${camera}: ${before} and ${now}`); await h.close(); }
  });
  test('every button has a picture of its own in every hand, light with something dark on it', async () => {
    const h = await open(); const bad = await h.eval(() => {
      const plate = (globalThis as any).__plate, out: string[] = [], pads = ['cross', 'circle', 'square', 'triangle', 'L1', 'R1', 'L2', 'R2', 'L3', 'R3', 'create', 'options', 'up', 'down', 'left', 'right', 'dpad', 'touchpad', 'mic', 'fnLeft', 'paddleLeft', 'paddleRight', 'leftStick', 'rightStick', 'leftStick.x', 'leftStick.y', 'leftStick.up', 'leftStick.down', 'leftStick.left', 'rightStick.right'], mice = ['MouseLeft', 'MouseRight', 'MouseMiddle', 'MouseBack', 'MouseForward', 'WheelUp', 'WheelDown', 'mouse movement', 'mouse movement.left', 'mouse movement.up', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'], keys = [['KeyE', 'E'], ['Space', 'SPACE'], ['ShiftLeft', 'SHIFT'], ['Digit1', '1'], ['Comma', ','], ['KeyZ', 'Y']];
      const prints = { rom: { high: 36, dot: { dx: 1.46, dy: 2 }, font: 'monospace' }, news: { high: 32, font: 'Arial', track: 0.02 }, film: { high: 28, font: 'Arial' } };
      for (const [name, print] of Object.entries(prints)) for (const style of ['playstation', 'xbox']) { const seen = new Map<string, string>(); for (const k of [...pads.map((control) => ({ control, style })), ...mice.map((control) => ({ control, style })), ...keys.map(([control, label]) => ({ control, style, label }))]) {
        const p = plate(k, print), { width, height } = p.sheet, d = p.sheet.getContext('2d').getImageData(0, 0, width, height).data, what = `${name} ${style} ${k.control}`; let light = 0, dark = 0; const key: number[] = []; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { d[i] > 128 ? light++ : dark++; key.push(d[i] > 128 ? 1 : 0); } else key.push(2); const all = width * height;
        if (light < all * 0.3) out.push(`${what}: ${Math.round((light / all) * 100)} % light`); if (dark < all * 0.015) out.push(`${what}: ${Math.round((dark / all) * 100)} % dark`); if (Math.abs(p.h - (print as any).high) > 0.1 || p.w < p.h * 0.6) out.push(`${what}: ${p.w} x ${p.h}`); const same = key.join(''), had = seen.get(same); if (had) out.push(`${what} looks like ${had}`); seen.set(same, k.control);
      } } return out;
    }); assert.deepEqual(bad, []); await h.close();
  });
  test('a comma and a period stand low on their keys and an apostrophe does not, in the letters of every machine', async () => {
    const h = await open(); const at = await h.eval(async () => {
      const plate = (globalThis as any).__plate, prints = { tape: { high: 36, dot: { dx: 1.46, dy: 2 }, font: 'monospace' }, station: { high: 32, font: '"gc-broadcast", Arial', track: 0.02 }, race: { high: 29, font: '"gc-race", "Arial Black", Arial' }, network: { high: 32, font: '"gc-network", Arial', track: 0.02 }, film: { high: 28, font: '"gc-broadcast", Arial', track: 0.014 } }, out: [string, string, number, number][] = [];
      await Promise.all(['broadcast', 'race', 'network'].map((n) => document.fonts.load(`32px "gc-${n}"`))); for (const [name, print] of Object.entries(prints)) for (const label of [',', '.', "'"]) {
        const { sheet } = plate({ control: 'Comma', style: 'playstation', label }, print), { width, height } = sheet, d = sheet.getContext('2d').getImageData(0, 0, width, height).data, rows: number[] = []; for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const i = (y * width + x) * 4; if (d[i + 3] > 128 && d[i] < 90) { rows.push(y); break; } }
        out.push([name, label, rows[0]! / height, (rows.at(-1)! + 1) / height]);
      } return out;
    });
    assert.equal(at.length, 15); for (const [name, label, top, foot] of at) { const middle = (top + foot) / 2, says = `${name} ${label} from ${top.toFixed(2)} to ${foot.toFixed(2)} of its key`; if (label === "'") assert.ok(middle < 0.55, says); else assert.ok(middle > 0.62 && foot < 0.93, says); } await h.close();
  });
  test('phones keep it on the glass, sharp and under the thumb', async () => {
    for (const shape of ['tall', 'flat'] as const) { const h = await open(shape, { camera: 'hi8' }); await h.tap('[data-id=play]'); await h.until('play'); await h.ahead(2.4); await h.beat(4); const u = await up(h); assert.deepEqual(u.boxes, [], shape); assert.ok(!(await h.eval(() => document.querySelector('.over')!.hasAttribute('data-inside')))); const r = await h.see('.goal.on, .notice'); assert.ok(r.l > -1); assert.equal(await h.eval(() => getComputedStyle(document.querySelector('.message')!).opacity), '1'); await h.close(); }
  });
});

describe('in a picture that several share', { timeout: 600000 }, () => {
  const table = pagesOf(path.join(import.meta.dirname, 'labs/seats'), { scene: 'plain', camera: 'betacam', places: '2' });
  test('of two who share a picture one is out, before somebody: that is no talk, for the other plays on; when he is held as well, it is one', async () => {
    const h = await table('tv'); await h.click('.title-menu [data-id=way0]'); await h.click('.menu.page [data-id=way0]'); await h.see('.join'); await h.key('KeyW'); await h.key('ArrowUp'); await h.until('play');
    const lines = async (): Promise<string[]> => { await h.ahead((await S(h, 'g.time')) + 0.2); await h.beat(4); return S(h, 'hud.lines.map((l) => l.text)'); }; await S(h, "(() => { const [a] = g.players, turn = ((a.person ?? a).heading * Math.PI) / 180, at = a.position.clone(); at.x += 2 * Math.sin(turn); at.z -= 2 * Math.cos(turn); const peek = ui.peek.bind(ui); ui.peek = (name) => (name === 'people' ? { all: [{ position: at, alive: true }] } : peek(name)); ui.goal('Find the car'); g.out(a, 'caught'); })()");
    assert.deepEqual(await S(h, '[g.players.length, g.players[0].out, g.players[0].frozen, g.players[1].frozen]'), [2, true, true, false]); assert.deepEqual(await lines(), ['Find the car']);
    await S(h, "(() => { const [, b] = g.players, turn = ((b.person ?? b).heading * Math.PI) / 180; const { position: at } = ui.peek('people').all[0]; at.copy(b.position); at.x += 2 * Math.sin(turn); at.z -= 2 * Math.cos(turn); b.frozen = true; })()"); assert.deepEqual(await lines(), []); await S(h, '(g.players[1].frozen = false, 0)'); assert.deepEqual(await lines(), ['Find the car']); await h.close();
  });
});

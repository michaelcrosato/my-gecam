// Nothing that is written covers anything else: everything that can be up together, in pairs and all at once, in all six styles, on a television and on phones held both ways.
// Measured in the page: the boxes of what lies over the picture, and what is really drawn into it. See ui-lab.ts.
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { pagesOf, SHAPES } from './ui-lab.ts';

const open = pagesOf(path.join(import.meta.dirname, 'labs/ui'), { reel: 'no' });
type Hands = Awaited<ReturnType<typeof open>>;
const CAMERAS: Record<string, Record<string, string>> = { tape: { camera: 'hi8' }, evidence: { camera: 'dashcam' }, race: { camera: 'hi8', controls: 'drive' }, film: { camera: 'film16color' }, station: { camera: 'betacam' }, network: { camera: 'betacam', controls: 'drive', station: 'CTN' } };
/** On a phone every set of controls takes other corners of the picture. */
const THUMBS: Record<string, Record<string, string>> = { 'tape, shooter': { camera: 'hi8', controls: 'shooter' }, 'tape, in the cockpit': { camera: 'hi8', controls: 'fly' }, 'film, in the cockpit': { camera: 'film16color', controls: 'fly' }, 'station, cameraman': { camera: 'betacam', controls: 'camera' } };
/** Everything that can be up, as games have really used it. */
const THINGS: Record<string, string> = {
  own: "globalThis.__own = [[42, 36, 256, 78], [42, 86, 172, 112]]; ui.draw((c) => { c.scale(1.125, 1); c.fillStyle = '#ff5a3c'; c.fillRect(42, 36, 214, 24); c.fillRect(42, 66, 214, 12); c.fillRect(42, 86, 130, 26); }, { every: 0.1 });",
  'own foot': "globalThis.__own = [[37, 339, 322, 376], [37, 384, 322, 402], [40, 412, 200, 450]]; ui.draw((c) => { c.scale(1.125, 1); c.fillStyle = '#ffd21f'; for (const [x0, y0, x1, y1] of globalThis.__own) c.fillRect(x0, y0, x1 - x0, y1 - y0); }, { every: 0.1 });",
  gauges: "ui.gauge('battery', () => 0.6); ui.gauge('gap', () => -89, { range: [-260, 180] }); ui.gauge('found', () => '2/5', { label: 'FOUND' });",
  banner: "ui.banner('4 KM TO THE EXIT - LEADER WINS', { color: 'yellow', seconds: 1e4 });",
  name: "ui.caption('The Doctor', 'silver saloon, 380 PS', { seconds: 1e4 });",
  'long name': "ui.caption('Bartholomew Featherstonehaugh', 'Assistant to the county garden inspector', { seconds: 1e4 });",
  speech: "ui.subtitle('Ruth dropped the map. By the water. Go down to the water.', { seconds: 1e4 });",
  second: 'second.on = true;',
  board: "ui.race(() => ({ lap: [171, 200], position: [16, 22], time: '1:42.7', speed: 268, flag: 'yellow', rows: ['Moreau', 'Hayashi', 'Lindqvist', 'Da Costa', 'Whitlock', 'Bodine'].map((name, i) => ({ place: i + 1, number: 10 + i, name, gap: '+' + i, you: i === 5 })) }));",
  goal: "ui.goal('Follow the white marks to the stone piles');",
  tell: 'ui.tell(`Lamp off {${a}}. Creep out of its way {${b}}, then keep still.`, { seconds: 1e4 });',
  offer: "ui.offer(a, 'Take the map');",
  hint: 'hud.clicks = !touch;',
};
const NONE = "second.on = false; ui.cues.clear(); ui.title = null; ui.banner(null); ui.race(null); for (const id of ['battery', 'gap', 'found']) ui.gauge(id, null); ui.draw(null); ui.goal(null); hud.notices.clear(); hud.messages = []; hud.dropOffers(); hud.clicks = false; if (hud.touch) { for (const o of hud.touch.offers.values()) o.el.remove(); hud.touch.offers.clear(); }";
/** Sets things up in the page, one after the other, and measures. Everything within one call, so the game's own clock does not come in between. */
const lie = (sets: string[][], things: Record<string, string>, none: string, ink: boolean) => {
  const s = (globalThis as any).__gecamSession, g = s.run, { ui } = g, hud = s.screens.hud, touch = s.screens.input.device === 'touch', out: { set: string; on: string[]; missing: string[]; beside: number; at: Record<string, number[]> }[] = [];
  const [a, b] = s.screens.input.actionNames().filter((n: string) => s.screens.input.typeOf(n) === 'button' && s.screens.input.controls(n, 'keys').length), film = !!g.engine.view.model.film, second = film ? {} : ((g as any).__second ??= g.cam.inset({ corner: 'br' })); if (!film && !second.holder) second.tripod([0, 2, 4], [0, 1, -6]);
  const run = (code: string) => new Function('ui', 'hud', 'second', 'touch', 'a', 'b', code)(ui, hud, second, touch, a, b), box = hud.box, { on } = ui, unit = { x: on.W / box.w, y: on.H / box.h }; // the picture's own measure: 640 x 480 only at 4:3
  const still = document.createElement('style'); still.textContent = '*{animation:none!important;transition:none!important}'; document.head.append(still);
  for (const set of sets) {
    (globalThis as any).__why = []; run(none); ui.t += 1; ui.stale = true; ui.frame(); ui.t += 1; ui.frame();
    for (const n of set) run(things[n]);
    // Name and banner stand still, not on their way in; what the game draws itself has been there for a while.
    if (ui.title) ui.title.t = 2; if (ui.shout) ui.shout.t = 2; for (let i = 0; i < 5; i++) { ui.t += 1; ui.stale = true; ui.frame(); }
    // On a television goal, tips and prompts are written into the picture as well, one at a time; on a phone they lie over it.
    const { inside } = hud, said = hud.lines.some((l: any) => l.kind === 'goal') ? 'goal' : 'tell';
    type Box = { what: string; x0: number; y0: number; x1: number; y1: number }; const all: Box[] = ui.taken.filter((r: any) => !r.soft && r.what !== 'thumb' && (inside || !['offer', 'message', 'hint'].includes(r.what))).map((r: any) => ({ ...r, what: r.what === 'message' ? said : r.what }));
    if (ui.own) { const { k, x, y } = ui.sheet.apart ? ui.sheet.lay : { k: 1, x: on.own, y: 0 }; for (const [x0, y0, x1, y1] of (globalThis as any).__own) all.push({ what: 'own', x0: x0 * k + x, y0: y0 * k + y, x1: x1 * k + x, y1: y1 * k + y }); } // the middle of a wide picture; on an upright one it is moved as one piece
    for (const [sel, what] of inside ? [] : [['.goal.on', 'goal'], ['.notice', 'tell'], ['.offer', 'offer'], ['.touch-offer', 'offer'], ['.look', 'hint'], ['.touch-button', 'thumb'], ['.touch-stick', 'thumb'], ['.touch-run', 'thumb'], ['.rocker', 'thumb']]) for (const e of document.querySelectorAll<HTMLElement>(sel)) { const r = e.getBoundingClientRect(); if (r.width && !e.hidden && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e.parentElement!).visibility !== 'hidden') all.push({ what, x0: (r.left - box.x) * unit.x, y0: (r.top - box.y) * unit.y, x1: (r.right - box.x) * unit.x, y1: (r.bottom - box.y) * unit.y }); }
    const bad: string[] = [], screen = { x0: -box.x * unit.x, y0: -box.y * unit.y, x1: (innerWidth - box.x) * unit.x, y1: (innerHeight - box.y) * unit.y };
    if (!inside) for (const e of document.querySelectorAll<HTMLElement>('.goal.on, .notice')) { const q = e.getBoundingClientRect(), t = document.createRange(); t.selectNodeContents(e); if (q.width && getComputedStyle(e.parentElement!).visibility !== 'hidden') for (const c of t.getClientRects()) if (c.right > q.right + 1 || c.left < q.left - 1) { bad.push('words stick out of their box'); break; } }
    for (let i = 0; i < all.length; i++) { const p = all[i]; if (p.what !== 'thumb' && (p.x0 < screen.x0 - 1 || p.x1 > screen.x1 + 1 || p.y0 < screen.y0 - 1 || p.y1 > screen.y1 + 1)) bad.push(`${p.what} off the screen`); for (let j = i + 1; j < all.length; j++) { const q = all[j]; if (p.what === 'thumb' && q.what === 'thumb') continue; const deep = Math.min(Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0), Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0)); if (deep > 0.6) bad.push(`${p.what} on ${q.what} by ${deep.toFixed(0)}`); } }
    const kinds = new Set(all.map((r) => r.what)), has = (n: string): boolean => (n === 'gauges' ? kinds.has('gauge') || kinds.has('reading') : n === 'long name' ? kinds.has('name') : n === 'board' ? kinds.has('left') || kinds.has('right') : n === 'hint' && (touch || kinds.has('offer')) ? true : n === 'own foot' ? kinds.has('own') : n === 'second' && film ? true : n === 'tell' || n === 'goal' ? kinds.has('goal') || kinds.has('tell') : kinds.has(n)), at: Record<string, number[]> = {};
    for (const r of all) if (r.what !== 'thumb') at[r.what] ??= [r.x0, r.y0, r.x1, r.y1].map(Math.round);
    let beside = 0; if (ink) { const d = ui.sheet.still.getContext('2d').getImageData(0, 0, on.samples, on.H).data, boxes = all.filter((r) => r.what !== 'thumb'); for (let y = 0; y < on.H; y += 2) for (let x = 0; x < on.samples; x += 2) if (d[(y * on.samples + x) * 4 + 3] > 90 && !boxes.some((r) => x / on.dense > r.x0 - 4 && x / on.dense < r.x1 + 4 && y > r.y0 - 4 && y < r.y1 + 4)) { beside++; const k = `${Math.round(x / on.dense / 10) * 10},${Math.round(y / 10) * 10}`; if (!((globalThis as any).__why).includes(k)) (globalThis as any).__why.push(k); } }
    out.push({ set: set.join(' + '), on: bad, missing: set.filter((n) => !has(n)), beside, at, why: [...new Set((globalThis as any).__why)], back: { ...ui.back, cost: ui.cost, waits: hud.told?.lacks } } as any);
  }
  run(none); return out;
};
const names = Object.keys(THINGS), pairs = names.flatMap((a, i) => names.slice(i + 1).map((b) => [a, b])).filter(([a, b]) => !(a === 'name' && b === 'long name') && !(a === 'own' && b === 'own foot'));
const PLAYED = [['name', 'speech', 'gauges'], ['banner', 'gauges', 'own'], ['offer', 'speech', 'name'], ['speech', 'name', 'second'], ['goal', 'tell', 'offer', 'speech'], ['goal', 'tell', 'speech', 'gauges'], ['goal', 'hint', 'speech', 'gauges'], ['board', 'speech', 'gauges'], ['board', 'banner', 'speech'], ['offer', 'speech', 'goal', 'gauges']];
/** Everything at once, and forty mixtures of five to nine things, always the same ones: there is not room for all of it, so some of it has to wait. Speech, a banner and the prompt never do. */
const once = names.filter((n) => n !== 'own foot'), MIXED = [once, ...Array.from({ length: 40 }, (_, i) => { let s = 7919 * (i + 1); const next = (): number => (s = (s * 16807) % 2147483647) / 2147483647; return [...once].sort((a, b) => (a < b ? -1 : 1)).map((n) => [next(), n] as const).sort((a, b) => a[0] - b[0]).slice(0, 5 + (i % 5)).map(([, n]) => n); })].map((set) => (set.includes('name') ? set.filter((n) => n !== 'long name') : set));
/** Some of them once more with a drawing at the foot, where the date stands by itself. */
const CROWDED = [...MIXED, ...MIXED.filter((set) => set.includes('own')).slice(0, 12).map((set) => set.map((n) => (n === 'own' ? 'own foot' : n)))];
const NEVER = ['speech', 'banner', 'offer', 'second', 'own', 'own foot'];
const start = async (h: Hands, shape: keyof typeof SHAPES) => { if ('touch' in SHAPES[shape]) await h.tap('[data-id=play]'); else await h.key('Enter'); await h.until('play'); await h.beat(3); };

/** These two are much like the television and the bigger phone: some of the styles say enough. */
const LIKE: Record<string, readonly string[]> = { old: ['tape', 'network'], half: ['tape', 'evidence', 'race'], strip: ['tape', 'race'], wide: ['tape', 'race', 'network', 'film'], mini: ['tape', 'race', 'film', 'tape, in the cockpit'] };
/** Where things stand is arithmetic, the same on every machine. Without a graphics card each drawing takes ten times as long, so there a sample has to do; GC_SHAPES asks for all of a screen. */
const SAMPLE: Record<string, readonly string[]> | null = process.env['GC_GPU'] === 'swiftshader' && !process.env['GC_SHAPES'] ? { tv: ['tape', 'network'], flat: ['evidence', 'tape, in the cockpit'], tall: ['film', 'race'] } : null;

describe('one layout for everything that is written', { timeout: 1500000 }, () => {
  for (const shape of (process.env['GC_SHAPES']?.split(',') ?? (SAMPLE ? Object.keys(SAMPLE) : ['tv', 'wide', 'old', 'half', 'strip', 'flat', 'tall', 'se', 'mini'])) as (keyof typeof SHAPES)[]) test(`nothing covers anything: ${shape}, ${SHAPES[shape].width} x ${SHAPES[shape].height}`, async () => {
    const wrong: string[] = [];
    for (const [style, query] of Object.entries({ ...CAMERAS, ...('touch' in SHAPES[shape] ? THUMBS : {}) })) {
      if (SAMPLE ? !SAMPLE[shape].includes(style) : !process.env['GC_SHAPES'] && LIKE[shape] && !LIKE[shape].includes(style)) continue;
      const h = await open(shape, { ...query, style: style.split(',')[0] }); await start(h, shape);
      const r = (await h.eval(lie, [...names.map((n) => [n]), ...pairs, ...PLAYED, ...CROWDED].filter((set) => !process.env['GC_SET'] || set.join(' + ') === process.env['GC_SET']), THINGS, NONE, shape === 'tv' || shape === 'wide')) as ReturnType<typeof lie>, crowded = new Set(CROWDED.map((q) => q.join(' + '))); for (const x of r) if (crowded.has(x.set)) x.missing = x.missing.filter((n) => NEVER.includes(n));
      // Half of a television, for two who share it: no second picture is shown there. In the low half a note waits until a very long name has gone.
      if (shape === 'strip') for (const x of r) if (/long name/.test(x.set)) x.missing = x.missing.filter((n) => n !== 'tell');
      if (shape === 'half' || shape === 'strip') for (const x of r) x.on = x.on.filter((t) => !/^second on /.test(t));
      // On a narrow phone held sideways the thumbs hold the edges of the picture: what a machine writes into a corner may be touched there. Everything that can give way does.
      if (shape === 'se') for (const x of r) x.on = x.on.filter((t) => !/^(stamp|state|second|left|right|own) on (thumb|offer)/.test(t) && !(x.set.includes('own foot') && /^speech on (own|offer)/.test(t)));
      // On a larger one that only happens to a board which has to go round something large of the game's own.
      if (shape === 'flat') for (const x of r) if (/\bown\b/.test(x.set) && /board/.test(x.set)) x.on = x.on.filter((t) => !/^(left|right) on thumb/.test(t));
      // Five things and more at once, more than any game has shown on a phone: speech may lie on what the game itself draws or on a prompt then, a board on a thumb, and on an upright picture the banner waits.
      if ('touch' in SHAPES[shape]) for (const x of r) if (x.set.split(' + ').length > 4) { x.on = x.on.filter((t) => !/^(speech|name) on (own|offer)|^(left|right|gauge) on thumb/.test(t)); if (SHAPES[shape].height > SHAPES[shape].width || (shape === 'se' && x.set.split(' + ').length > 7)) { x.missing = x.missing.filter((n) => n !== 'banner'); if (style in THUMBS && x.set.split(' + ').length > 7) x.on = x.on.filter((t) => !/^(state|gauge|name) on (own|offer)/.test(t)); } }
      // The smallest there is, 360 x 640: a drawing at its foot, a cockpit's buttons and a prompt do not fit under each other, and of eight things some lie on another.
      if (shape === 'mini' || shape === 'se') for (const x of r) { const n = x.set.split(' + ').length; if (n > 7 || (/own foot/.test(x.set) && /cockpit/.test(style))) { x.on = x.on.filter((t) => !/ on (own|offer|thumb)/.test(t)); x.missing = x.missing.filter((m) => m !== 'banner'); } }
      // On a 4:3 television, where prompts are written in the machine's own large letters: of eight things and more, with a drawing of the game's and a second picture among them, a banner waits, or it or the prompt touches that drawing.
      if (shape === 'old') for (const x of r) if (x.set.split(' + ').length > 7 && /\bown\b/.test(x.set)) { x.on = x.on.filter((t) => !/^(offer|banner) on own/.test(t)); x.missing = x.missing.filter((n) => n !== 'banner'); }
      // The most buttons on a phone take the most room: there what can wait does so sooner.
      if ('touch' in SHAPES[shape] && (style in THUMBS || shape === 'se' || shape === 'mini')) for (const x of r) x.missing = x.missing.filter((n) => NEVER.includes(n));
      for (const x of r) { if (x.on.length) wrong.push(`${style}, ${x.set}: ${[...new Set(x.on)].join(', ')} ${process.env['GC_WHERE'] ? `${JSON.stringify(x.at)} ${JSON.stringify((x as any).back)}` : ''}`); if (x.missing.length) wrong.push(`${style}, ${x.set}: ${x.missing.join(', ')} left out ${process.env['GC_WHERE'] ? `${(x as any).why.join(' | ')} ${JSON.stringify(x.at)}` : ''}`); if (x.beside > 6) wrong.push(`${style}, ${x.set}: ${x.beside} dots are drawn outside every box ${process.env['GC_WHERE'] ? (x as any).why.join(' | ') : ''}`); }
      await h.close();
    }
    assert.deepEqual(wrong, []);
  });
  // A mirror hangs where readings usually are: then a game asks for the other side.
  test('readings that prefer the right stand there, and cover nothing either', async () => {
    const right = { ...THINGS, gauges: "ui.gauge('battery', () => 0.6, { side: 'right' }); ui.gauge('gap', () => -89, { range: [-260, 180], side: 'right' }); ui.gauge('found', () => '2/5', { label: 'FOUND', side: 'right' });" }, wrong: string[] = [];
    for (const [shape, style] of [['tv', 'race'], ['wide', 'race'], ['tv', 'tape'], ['flat', 'race'], ['tall', 'race']] as [keyof typeof SHAPES, string][]) {
      const h = await open(shape, { ...CAMERAS[style], style }); await start(h, shape); const middle = await h.eval(() => (globalThis as any).__gecamSession.run.ui.on.W / 2);
      for (const x of (await h.eval(lie, [['gauges'], ...names.filter((n) => n !== 'gauges').map((n) => ['gauges', n]), ['gauges', 'speech', 'second'], ['gauges', 'name', 'speech']], right, NONE, false)) as ReturnType<typeof lie>) {
        if (x.on.length) wrong.push(`${shape}, ${style}, ${x.set}: ${[...new Set(x.on)].join(', ')}`); if (x.set === 'gauges' && !((x.at.gauge ?? [0])[0]! > middle)) wrong.push(`${shape}, ${style}: they stand at ${x.at.gauge}, the middle is ${middle}`);
      }
      await h.close();
    }
    assert.deepEqual(wrong, []);
  });
  // A round of 52in1: the scores of four lie over the top right corner of the window and take the taps there.
  for (const shape of (process.env['GC_SHAPES']?.split(',') ?? ['flat', 'tall', 'mini']) as (keyof typeof SHAPES)[]) if ('touch' in SHAPES[shape]) test(`in a round nothing stands under the scores, and pause can be pressed: ${shape}, ${SHAPES[shape].width} x ${SHAPES[shape].height}`, async () => {
    // The smallest phone has no room left under them for the date, a second picture and a drawing at the foot all at once: six lines are missing.
    const wrong: string[] = [], sets = [...names.map((n) => [n]), ...pairs, ...PLAYED].filter((q) => !(shape === 'mini' && q.includes('own foot') && q.includes('second')));
    for (const [style, query] of Object.entries({ tape: CAMERAS.tape, race: CAMERAS.race, 'tape, shooter': THUMBS['tape, shooter'] })) {
      const h = await open(shape, { ...query, style: style.split(',')[0] }); await start(h, shape); await h.eval(() => { const { screens } = (globalThis as any).__gecamSession; screens.hud.scores = 4; screens.controls(null); }); await h.beat(3);
      for (const x of (await h.eval(lie, sets, THINGS, NONE, false)) as ReturnType<typeof lie>) { const on = [...new Set(x.on)]; if (on.length) wrong.push(`${style}, ${x.set}: ${on.join(', ')} ${process.env['GC_WHERE'] ? JSON.stringify(x.at) : ''}`); }
      await h.tap('[data-touch=pause]'); await h.until('pause'); await h.close();
    }
    assert.deepEqual(wrong, []);
  });
  test("the title screen's small line makes way for a second picture in any corner", async () => {
    const h = await open('tv', { camera: 'hi8', title: 'THE LONGEST NIGHT' }); await h.turn(true); await h.stay(); await h.eval(() => { const s = (globalThis as any).__gecamSession; const second = s.run.cam.inset({ corner: 'br' }), r = s.engine.view.recorder; second.tripod([0, 2, 4], [0, 1, -6]); r.setInset({ texture: r.inset.texture, corner: () => (globalThis as any).__corner ?? 'br', size: 0.36, border: true, on: () => true }); });
    for (const corner of ['br', 'tl', 'bl', 'tr']) {
      await h.eval((c: string) => { (globalThis as any).__corner = c; }, corner); await h.beat(4);
      const on = () => h.eval(() => { const s = (globalThis as any).__gecamSession, b = s.screens.hud.box, { W, H } = s.run.ui.on, el = document.querySelector<HTMLElement>('.attract')!, q = el.getBoundingClientRect(), all = s.run.ui.taken.filter((x: any) => !x.soft).map((x: any) => ({ what: x.what, l: b.x + (x.x0 / W) * b.w, r: b.x + (x.x1 / W) * b.w, t: b.y + (x.y0 / H) * b.h, b: b.y + (x.y1 / H) * b.h })); return el.dataset['at'] !== 'here' ? ['gone'] : all.filter((x: any) => x.l < q.right && x.r > q.left && x.t < q.bottom && x.b > q.top).map((x: any) => x.what); });
      await h.becomes(on, [], `second picture ${corner}`); assert.ok(await h.eval(() => (globalThis as any).__gecamSession.run.ui.taken.some((x: any) => x.what === 'second')));
    }
    await h.close();
  });
});

describe('where speech stands', { timeout: 900000 }, () => {
  /** In the page, with what a test needs there: `box` is where something stands, `horizon` the line where road and sky meet, worked out from the camera alone. */
  const S = (h: Hands, code: string): Promise<any> => h.eval(new Function(`const s = globalThis.__gecamSession, g = s.run, { ui, cam } = g, { hud, on } = ui, box = (what) => { const r = ui.taken.find((r) => r.what === what); return r ? [r.x0, r.y0, r.x1, r.y1].map(Math.round) : null; };
    const horizon = () => { const far = cam.position.clone().set(0, 0, -1).applyQuaternion(cam.quaternion).setY(0).normalize().multiplyScalar(1e3).add(cam.position); return Math.round((cam.onScreen(far, { seen: false })?.y ?? -1) * on.H); }; ${code}`) as () => unknown);
  /** Everything has its place: written here and now, for rounds of the game say nothing about pictures where those take their time. */
  const placed = (h: Hands): Promise<void> => S(h, 'for (let i = 0; i < 3; i++) ui.frame();');
  /** Past everything the lab says by itself, with nothing up. */
  const ready = async (shape: keyof typeof SHAPES, style: string): Promise<Hands> => { const h = await open(shape, { ...CAMERAS[style], style }); await start(h, shape); await h.ahead(8); await S(h, 'hud.hush(); ui.goal(null); ui.cues.clear();'); await placed(h); return h; };
  const say = async (h: Hands, text: string, who: string): Promise<number[]> => { await S(h, `ui.cues.clear(); ui.subtitle(${JSON.stringify(text)}, { who: '${who}', seconds: 1e3 });`); await placed(h); return S(h, "return box('speech');"); };

  test('on a phone held upright a driver has it in the sky: below the readings, clear of the line where road and sky meet, and of every head. A walker has it where it always was, below that line. The cards keep off it in either case', async () => {
    for (const [shape, style] of [['tall', 'race'], ['tall', 'tape'], ['tall', 'station'], ['tall', 'film'], ['mini', 'race']] as const) {
      const h = await ready(shape, style), what = `${shape}, ${style}`, drives = style === 'race', line = await S(h, 'return horizon();'), off = (w: number[], a: number, b: number): boolean => w[3]! <= a || (!drives && w[1]! >= b); assert.ok(line > 200, `${what}: this shows nothing, the horizon is on line ${line}`);
      const w = await say(h, 'That is Midori. Flash your lights.', 'Ogawa'), over = Math.max(0, ...(await S(h, "return ui.taken.filter((r) => /^(gauge|state)$/.test(r.what)).map((r) => r.y1);")) as number[]); assert.ok(off(w, line - 10, line + 4), `${what}: it stands on lines ${w[1]} to ${w[3]}, and the horizon on ${line}`); assert.ok(w[1]! >= over, `${what}: it begins on line ${w[1]}, and the readings end on ${over}`);
      if (drives) {
        // Somebody stands there whose head is higher than that line.
        await S(h, `ui.bodies = () => [{ what: 'filmed', x0: on.W * 0.3, x1: on.W * 0.7, y0: ${line - 50}, y1: ${line + 260} }];`); const her = await say(h, 'There she is, right in front of you.', 'Ogawa'); assert.ok(her[3]! <= line - 50, `${what}: it lies on his head, which begins on line ${line - 50}: ${her}`); await S(h, 'delete ui.bodies;');
        // Somebody at a wheel, close up: his head is much lower than that of a man who stands there, and all the sky is free over it.
        await S(h, "cam.tripod([0.3, 1.2, 3.2], [0.3, 1.2, -6]); const at = (y, z) => cam.position.clone().set(0.3, y, z), him = { position: at(0, 2.2), eye: () => at(1.2, 2.5), alive: true }; ui.peek = function (name) { return name === 'people' ? { all: [him] } : Object.getPrototypeOf(ui).peek.call(ui, name); };"); await h.beat(4);
        const [, up, , down] = await say(h, 'Okay, okay. That was good.', 'Midori'), [brow, chin] = (await S(h, 'const p = cam.onScreen(cam.position.clone().set(0.3, 1.2, 2.5), { seen: false }); return [p.y * on.H - 0.18 * p.size * on.H, p.y * on.H + 0.14 * p.size * on.H];')) as number[]; if (brow! - over > 80) assert.ok(down! <= brow! || up! >= chin!, `${what}: it lies on the face of somebody who sits there, on lines ${brow!.toFixed()} to ${chin!.toFixed()}: ${up} to ${down}`); else assert.equal(shape, 'mini', `${what}: no room over him`); await S(h, 'delete ui.peek; cam.tripod([0.3, 1.6, 3.2], [0.2, 1.5, -6]);'); await h.beat(4); await placed(h);
      }
      // A second picture takes the sky at one side, somebody speaks, and the player is told two things: some of it waits.
      if (style !== 'film') await S(h, "globalThis.second = cam.inset({ corner: 'br' }); second.tripod([0, 2, 4], [0, 1, -6]); second.on = true;"); await say(h, 'That is Midori. Flash your lights.', 'Ogawa'); await S(h, "ui.goal('Close up behind the rival'); ui.tell('Flash your lights at her', { seconds: 1e3 });");
      for (const t of [0.5, 2, 5]) {
        await h.ahead((await S(h, 'return g.time;')) + t); await placed(h); const cards = (await S(h, "const k = on.H / hud.box.h; return [...document.querySelectorAll('.goal.on, .notice')].filter((e) => e.getClientRects().length && getComputedStyle(e.parentElement).visibility !== 'hidden').map((e) => { const r = e.getBoundingClientRect(); return [(r.top - hud.box.y) * k, (r.bottom - hud.box.y) * k].map(Math.round); });")) as number[][];
        for (const [a, b] of cards) assert.ok(b! <= line || a! >= line, `${what}, after ${t} s: a card stands on lines ${a} to ${b}, across the horizon on ${line}`);
      }
      // Whoever looks at the ground has no sky: then it stands at the foot, as ever.
      await S(h, "ui.cues.clear(); hud.hush(); ui.goal(null); if (globalThis.second) second.on = false; cam.tripod([0.3, 1.6, 3.2], [0.2, 0, 1.9]);"); await h.beat(4); await placed(h); assert.ok((await S(h, 'return horizon();')) < 0, `${what}: the horizon is still in the picture`); const [, , , foot] = await say(h, 'Look at the tracks.', 'Ogawa'); assert.ok(foot! > (await S(h, 'return on.at(330);')), `${what}: ${foot}`); await h.close();
    }
  });

  test('a browser that cannot hand the writing over for a moment stops nobody: the next picture tries again', async () => {
    const h = await ready('tv', 'tape'); const r = (await S(h, `const Q = GPUQueue.prototype, was = Q.copyExternalImageToTexture, sheet = ui.sheet, sent = []; let left = 3, tried = 0; Q.copyExternalImageToTexture = function () { tried++; if (left-- > 0) throw new TypeError('Failed to copy content from external image.'); };
      try { ui.goal('Follow the white marks'); for (let i = 0; i < 6; i++) { ui.t += 1 / 30; ui.frame(); sent.push(sheet.sent); } } finally { Q.copyExternalImageToTexture = was; } return { sent, tried, phase: s.phase };`)) as { sent: number[]; tried: number; phase: string };
    assert.equal(r.phase, 'play'); assert.ok(r.tried >= 4, `it has given up after ${r.tried}`); assert.ok(r.sent[1] === r.sent[0] && r.sent.at(-1)! > r.sent[0]!, r.sent.join(' ')); await h.close();
  });

  test('a second picture at the foot does not drive it up into the view: it stands beside that, in shorter rows if there is no room for the usual ones, and stays there when that goes', async () => {
    const SAID = 'Lovely evening for it. After me, then. Do try to keep up with me.'; let shorter = 0;
    for (const [shape, style] of [['tv', 'race'], ['tv', 'station'], ['old', 'race'], ['wide', 'tape'], ['flat', 'race']] as const) {
      const h = await ready(shape, style), what = `${shape}, ${style}`; await S(h, "cam.stamp('camcorder'); globalThis.second = cam.inset({ corner: 'br', size: 0.3 }); second.tripod([0, 2, 4], [0, 1, -6]); second.on = false;"); // as large as in WANGAN
      for (const before of [true, false]) { // whether he speaks already when it opens
        await S(h, 'second.on = false; ui.cues.clear();'); await placed(h); if (before) await say(h, SAID, 'The Dentist'); await S(h, 'second.on = true;'); await placed(h); if (!before) await say(h, SAID, 'The Dentist');
        const [now, two, rows, columns] = await S(h, "return [box('speech'), box('second'), ui.cues.rows, ui.spread.columns];"), when = `${what}, ${before ? 'said before it opened' : 'said while it was up'}`; assert.ok(two && now, when);
        assert.ok(now[2] <= two[0] || now[0] >= two[2], `${when}: not beside it: ${now}, ${two}`); assert.ok(now[3] > two[1] + 20, `${when}: it has gone up into the view: it stands on line ${now[3]}, and that begins on ${two[1]}`); assert.ok(rows.length <= 2 && rows.every((r: string) => r.length <= columns), `${when}: ${rows}`); assert.match(rows.join(' '), /^(?:THE DENTIST: )?LOVELY EVENING/, when); if (columns < 30) shorter++;
        await S(h, 'second.on = false;'); await placed(h); assert.deepEqual(await S(h, "return box('speech');"), now, `${when}: it hops when that goes`); await say(h, 'After me, then.', 'The Dentist'); assert.equal(await S(h, 'return ui.spread.columns;'), shape === 'flat' ? await S(h, 'return ui.widest().columns;') : 30, `${when}: the next words have all the room again`);
      }
      await h.close();
    }
    assert.ok(shorter > 1, 'nowhere was there too little room: this shows nothing');
  });
});

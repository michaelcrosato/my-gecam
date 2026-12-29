// The fingers that tests put on the glass, on an empty page: what a page hears of them. Whatever is said about several fingers elsewhere rests on this. And what `gecam test` finds out with them, on a page that is none.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import { launch } from '../tools/lib/chrome.mjs';
// @ts-ignore a plain module of the command line
import { byTouch } from '../tools/lib/more.mjs';

const PAGE = `data:text/html,${encodeURIComponent('<meta name="viewport" content="width=device-width"><body style="margin:0;height:100vh;touch-action:none"><script>window.heard=[];for(const t of["down","move","up","cancel"])addEventListener("pointer"+t,e=>heard.push(t+" "+Math.round(e.clientX)+" "+Math.round(e.clientY)))</script>')}`;

test('of several fingers the one that is named no more is lifted, where it was last, and the others stay down', { timeout: 120000 }, async () => {
  const b: any = await launch({ gpu: 'swiftshader', timeout: 60000 });
  try {
    const p = await b.newPage({ width: 400, height: 600, mobile: true, touch: true }); await p.goto(PAGE);
    const left = { id: 1, x: 100, y: 100 }, right = { id: 2, x: 300, y: 400 };
    const hears = async (want: string[], ...points: object[]) => { await p.eval(() => { (globalThis as any).heard.length = 0; }); await p.touch(points); let now: string[] = []; for (const t = Date.now(); Date.now() - t < 5000; await new Promise((r) => setTimeout(r, 20))) if ((now = await p.eval(() => (globalThis as any).heard)).length >= want.length) break; assert.deepEqual(now, want, JSON.stringify(points)); };
    await hears(['down 100 100'], left); await hears(['down 300 400'], left, right); await hears(['up 300 400'], left); await hears(['move 100 150'], { ...left, y: 150 }); await hears(['up 100 150']);
    await hears(['down 100 100', 'down 300 400'], left, right); await hears(['up 100 100', 'move 300 440'], { ...right, y: 440 }); await hears(['up 300 440', 'down 50 500'], { id: 3, x: 50, y: 500 }); await hears(['up 50 500']); await hears([]); // nobody is there to be lifted
    await p.eval(() => { (globalThis as any).heard.length = 0; }); await Promise.all([p.touch([left]), p.touch([])]); assert.deepEqual(await p.eval(() => (globalThis as any).heard), ['down 100 100', 'up 100 100'], 'a tap');
  } finally { await b.close(); }
});

/** A phone on which only what `byTouch` asks for is there. `busy`: its world is never done; `asks`: so many questions before it can be played; `lid`: something lies over all but the buttons; `flat`: a stick that only goes sideways. */
function phone(o: { busy?: boolean; asks?: number; lid?: boolean; flat?: boolean } = {}) {
  const at: Record<string, [number, number]> = { play: [400, 200], stick: [90, 300], pause: [800, 30], resume: [300, 150], answer: [420, 330] }, fingers = new Map<number, { x: number; y: number }>(), went = new Map<number, [number, number]>(), seen = { closed: 0, answered: 0, ways: [] as string[] }; let phase = 'title', asks = 0, down: Record<number, [number, number]> = {};
  const here = (sel: string): string | null => (sel === '[data-id=play]' ? (phase === 'title' ? 'play' : null) : sel === '[data-id=resume]' ? (phase === 'pause' ? 'resume' : null) : phase !== 'play' ? null : /ask/.test(sel) ? (asks ? 'answer' : null) : asks ? null : /pause/.test(sel) ? 'pause' : sel === '.touch-stick' || (o.flat && sel === '.touch-stick.flat') ? 'stick' : null);
  const page = vm.createContext({ __gecamSession: { get phase() { return phase; }, screens: { get busy() { return phase === 'busy'; }, thumbs: { touch: { fingers } } } }, getComputedStyle: () => ({ visibility: 'visible' }), document: { querySelectorAll: (sel: string) => { const k = here(sel), [x, y] = k ? at[k]! : [0, 0]; return k ? [{ getClientRects: () => [1], getBoundingClientRect: () => ({ x: x - 10, y: y - 10, width: 20, height: 20 }) }] : []; } } });
  const on = (k: string, [x, y]: [number, number]): boolean => Math.hypot(at[k]![0] - x, at[k]![1] - y) < 15, tapped = (p: [number, number]): void => { if (phase === 'title' && on('play', p)) { phase = o.busy ? 'busy' : 'play'; asks = o.asks ?? 0; } else if (phase === 'pause' && on('resume', p)) phase = 'play'; else if (phase === 'play' && asks) { if (on('answer', p)) { asks--; seen.answered++; } } else if (phase === 'play' && on('pause', p)) phase = 'pause'; };
  const p = { errors: [], goto: async () => {}, close: async () => { seen.closed++; }, eval: async (f: unknown, ...a: unknown[]) => vm.runInContext(`(${f})`, page)(...a), touch: async (list: { id: number; x: number; y: number }[]) => {
    for (const q of list) { if (!down[q.id]) { down[q.id] = [q.x, q.y]; if (phase === 'play' && !asks && !o.lid) fingers.set(q.id, q); } went.set(q.id, [q.x - down[q.id]![0], q.y - down[q.id]![1]]); }
    for (const id of Object.keys(down).map(Number)) if (!list.some((q) => q.id === id)) { const from = down[id]!, [x, y] = went.get(id)!; delete down[id]; fingers.delete(id); if (x || y) seen.ways.push(`${on('stick', from) ? 'stick' : 'glass'} ${Math.sign(x)} ${Math.sign(y)}`); else tapped(from); }
  } };
  return { browser: { newPage: async () => p }, seen };
}
test('a finished page is tried with fingers: they have to reach the controls, not only its menus; a game may ask something first; and whatever never ends is given up', async () => {
  const clock = { now: performance.now.bind(performance), wait: globalThis.setTimeout }; let t = 0; (globalThis as any).setTimeout = (f: () => void, ms = 0) => { t += ms; return clock.wait(f, 0); }; performance.now = () => t;
  const tried = async (o: Parameters<typeof phone>[0]): Promise<{ ok: boolean; why: string; seconds: number } & ReturnType<typeof phone>['seen']> => { const { browser, seen } = phone(o); let ok = false, why = ''; t = 0; await byTouch(browser, 'x.html', { slow: false, listens: async () => {}, name: 'x', check: (is: boolean, _: string, fix: string) => { ok = is; why = fix; } }); return { ok, why, seconds: t / 1000, ...seen }; };
  try {
    const walks = await tried({}), drives = await tried({ flat: true }), asked = await tried({ asks: 3 }), covered = await tried({ lid: true }), never = await tried({ busy: true });
    assert.deepEqual([walks.ok, walks.ways], [true, ['stick 0 -1', 'glass -1 0']]); assert.deepEqual([drives.ok, drives.ways], [true, ['stick 1 0', 'glass -1 0']], 'who steers goes sideways'); assert.deepEqual([asked.ok, asked.answered], [true, 3]);
    assert.equal(covered.ok, false); assert.match(covered.why, /^fingers do not reach the game/); assert.equal(never.ok, false); assert.match(never.why, /^its world is not there 60 s after a finger on Play/); assert.ok(never.seconds < 90, `${never.seconds} s`); for (const r of [walks, drives, asked, covered, never]) assert.equal(r.closed, 1);
  } finally { globalThis.setTimeout = clock.wait; performance.now = clock.now; }
});

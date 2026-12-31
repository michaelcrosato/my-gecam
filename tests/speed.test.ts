import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
// No browser here: whoever starts one gets what `launches` gives.
registerHooks({ resolve: (what, from, next) => (what === './chrome.mjs' && /tools\/lib\/speed\.mjs/.test(from.parentURL ?? '') ? { url: 'data:text/javascript,export const launch = (o) => globalThis.launches(o);', shortCircuit: true } : next(what, from)) });
// @ts-ignore a plain module of the command line
const { compared, low, share, speedOf, stands, works } = await import('../tools/lib/speed.mjs');

test('how low it falls is told by the slowest hundredth of the pictures, and by the slowest thousandth', () => {
  const ms = Array.from({ length: 1000 }, (_, i) => (i < 990 ? 16 : i < 999 ? 40 : 200)); assert.equal(Math.round(low(ms, 0.01)), Math.round(1000 / ((9 * 40 + 200) / 10))); assert.equal(low(ms, 0.001), 5); assert.equal(low([20], 0.01), 50, 'of a few pictures it is the slowest'); assert.ok(Number.isNaN(low([], 0.01)));
  assert.equal(share([3, 1, 2], 0.5), 2); assert.equal(share([1, 2, 3, 4], 1), 4); assert.ok(Number.isNaN(share([], 0.5)));
});
test('a refresh of the screen without a new picture counts for the one that still stands there', () => {
  assert.deepEqual(stands([[16, 1], [17, 1], [17, 0], [16, 0], [17, 1], [16, 1]]), [17, 50, 16], 'the first one began before anybody looked'); assert.deepEqual(stands([]), []);
});
test('what the page did in a refresh without a new picture counts for the next one: a film camera takes 24 a second, and none of them looks cheaper for it', () => {
  assert.deepEqual(works([[16, 1, 5], [17, 1, 6], [17, 0, 2], [16, 0, 3], [17, 1, 7], [16, 1, 4]]), [5, 6, 12, 4]); assert.deepEqual(works([]), []); assert.deepEqual(works([[16, 0, 5]]), [], 'none was finished');
});
test('of the same page measured twice it says nothing, and of the lows nothing if the screen slept', () => {
  const at = (k: number, more: object = {}): any => ({ load: { title: 2.8 * k, again: 2 * k, play: 1 }, live: { fps: 58.6, low1: 17.5 / k, low01: 7.5 / k ** 3, longest: 133 * k ** 3, page: 7 * k }, weak: { fps: 45.2 * k, low1: 6.8 / k }, costs: { card: 11.5, could: 89 }, ...more }), said = (a: object, b: object): string => (compared(b, a) as string[]).filter((r) => /better|WORSE/.test(r)).join('\n');
  assert.equal(said(at(1), at(1.04)), '', 'taken from two measurements of one page'); assert.match(said(at(1), at(1.5)), /1 % low.*WORSE/); const slept = compared(at(1.5, { asleep: true }), at(1)) as string[]; assert.ok(slept.filter((r) => /low|longest/.test(r)).every((r) => /the screen slept/.test(r)), slept.join('\n')); assert.ok(slept.some((r) => /first visit.*WORSE/.test(r)), 'load times do not hang on it');
});
test('a comparison says what is better and what is worse, and nothing of what hardly differs', () => {
  const at = (n: number): any => ({ load: { title: 3 * n, again: 2, play: 1 }, live: { fps: 60, low1: 40 / n, low01: 20 / n, longest: 50 * n, page: 6 * n }, weak: { fps: 40 / n, low1: 20 / n }, costs: { card: null, could: 100 / n } }), rows: string[] = compared(at(1), at(2));
  assert.ok(rows.some((r) => /^ {2}first visit until the title +6\.0 +3\.0 s +-50 % {2}better$/.test(r)), rows.join('\n')); assert.ok(rows.some((r) => /^ {2}1 % low +20\.0 +40\.0 +\+100 % {2}better$/.test(r))); assert.ok((compared(at(2), at(1)) as string[]).some((r) => /longest picture.*WORSE/.test(r)));
  assert.ok(rows.some((r) => /^ {2}pictures a second .*\+?0 %$/.test(r)), 'the same is neither'); assert.ok(!rows.some((r) => r.includes('card')), 'what one of them does not know is left out');
});
test('whoever comes back is the same visitor at the same address; but each time the game is played for a measurement nothing is left of the time before', async () => {
  const seen: { url: string; home: string; there: boolean; page: string; kept: number; args: string }[] = [], rows = Array.from({ length: 40 }, () => [16, 1, 5, 1, 0]);
  /** What the page keeps, by its address: every visit adds something, as a game does that counts how often it was played. */
  const kept = new Map<string, number>();
  (globalThis as any).launches = async (o: { profile: string; args: string[] }) => { const now = { url: '', home: o.profile, there: fs.existsSync(o.profile), page: '', kept: 0, args: o.args.join(' ') }; seen.push(now); fs.mkdirSync(o.profile, { recursive: true }); return { close: async () => {}, newPage: async () => ({
    errors: [], send: async (what: string, p: { origin: string; storageTypes: string }) => { if (what === 'Storage.clearDataForOrigin') { assert.equal(p.storageTypes, 'local_storage', 'the shaders stay'); kept.delete(p.origin); } }, goto: async (url: string) => { const at = new URL(url).origin; now.url = url; now.kept = kept.get(at) ?? 0; kept.set(at, now.kept + 1); now.page = await (await fetch(url)).text(); },
    eval: async (f: () => unknown) => { const t = String(f); return /at\.title/.test(t) ? (now.page ? 1000 : null) : /run\.over/.test(t) ? true : /__rows/.test(t) ? { rows, rate: 60 } : null; }, evalWith: async (_: object, f: () => unknown) => (/__speed\.open/.test(String(f)) ? { rows: [[5, 8], [6, 9]], passes: { light: 8 } } : 500),
  }) }; };
  const r = await speedOf('<p>the page</p>', { seconds: 1, runs: 1 }); assert.equal(seen.length, 5, 'first visit, second visit, live, weak, card'); assert.equal(new Set(seen.map((x) => x.url)).size, 1, seen.map((x) => x.url).join(' ')); assert.equal(new Set(seen.map((x) => x.home)).size, 1); assert.deepEqual(seen.map((x) => x.there), [false, true, true, true, true]);
  assert.ok(seen.every((x) => x.page === '<p>the page</p>' && !/user-data-dir/.test(x.args))); assert.deepEqual(seen.map((x) => x.kept), [0, 1, 0, 0, 0]); assert.equal(r.load.again, 1); assert.ok(!fs.existsSync(seen[0]!.home), 'nothing of it stays'); await assert.rejects(fetch(seen[0]!.url), 'nor does the server');
});

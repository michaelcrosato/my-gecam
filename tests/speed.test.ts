import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compared, low, share, stands } from '../tools/lib/speed.mjs';

test('how low it falls is told by the slowest hundredth of the pictures, and by the slowest thousandth', () => {
  const ms = Array.from({ length: 1000 }, (_, i) => (i < 990 ? 16 : i < 999 ? 40 : 200)); assert.equal(Math.round(low(ms, 0.01)), Math.round(1000 / ((9 * 40 + 200) / 10))); assert.equal(low(ms, 0.001), 5); assert.equal(low([20], 0.01), 50, 'of a few pictures it is the slowest'); assert.ok(Number.isNaN(low([], 0.01)));
  assert.equal(share([3, 1, 2], 0.5), 2); assert.equal(share([1, 2, 3, 4], 1), 4); assert.ok(Number.isNaN(share([], 0.5)));
});
test('a refresh of the screen without a new picture counts for the one that still stands there', () => {
  assert.deepEqual(stands([[16, 1], [17, 1], [17, 0], [16, 0], [17, 1], [16, 1]]), [17, 50, 16], 'the first one began before anybody looked'); assert.deepEqual(stands([]), []);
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

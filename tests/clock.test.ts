import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Random } from '../engine/src/core/random.ts';
import { clockAhead, sunAt } from '../engine/src/light/astronomy.ts';
import { SkyPart } from '../engine/src/world/sky.ts';

test('clocks on the wall: zones and summer time of the 1980s and 90s', () => {
  const at = (d: string, lat: number, lon: number, h: number, where: string) => assert.equal(clockAhead(d, lat, lon), h, where);
  at('1988-10-14 12:00', 61, -153, -8, 'Alaska in October, still summer time'); at('1988-11-05 12:00', 61, -153, -9, 'Alaska in winter');
  at('1996-12-14 23:41', 39.3, -76.6, -5, 'Baltimore in winter'); at('1991-06-15 15:05', 39, -77, -4, 'Maryland in summer'); at('1991-09-14 15:00', 46.5, -122.3, -7, 'Washington State in September');
  at('1993-08-07 00:43', 35.6, 139.7, 9, 'Tokyo'); at('1991-02-26 16:00', 29, 48, 3, 'Kuwait'); at('1990-07-01 12:00', 51.5, -0.1, 1, 'London in summer'); at('1992-07-01 12:00', 48.1, 11.6, 2, 'Munich in summer'); at('1992-12-01 12:00', 48.1, 11.6, 1, 'Munich in winter');
  at('1994-04-03 01:59', 40.7, -74, -5, 'New York, the last minute of winter time'); at('1994-04-03 03:00', 40.7, -74, -4, 'and an hour later on the clock'); at('1994-10-30 00:30', 40.7, -74, -4, 'New York before it is turned back'); at('1994-03-27 01:59', 48.1, 11.6, 1, 'Munich before two'); at('1994-03-27 03:00', 48.1, 11.6, 2, 'and after');
});
test('the sun rises and sets when the almanac says so', () => {
  const near = (d: string, lat: number, lon: number, want: number, where: string) => { const a = sunAt(d, lat, lon).altitude; assert.ok(Math.abs(a - want) < 1.3, `${where}: ${a.toFixed(1)} degrees instead of ${want}`); };
  near('1988-10-14 18:52', 61.2, -149.9, -0.8, 'sunset in Anchorage'); near('1991-06-15 05:43', 38.9, -77, -0.8, 'sunrise in Washington, D.C.'); near('1993-08-07 18:38', 35.7, 139.7, -0.8, 'sunset in Tokyo'); near('1994-07-04 13:00', 40.7, -74, 72.1, 'one o\'clock in New York');
});

/** The sky of a game without the rest of it, and the number its clouds are made of. */
const skyOf = (spec: object, run = 1) => {
  let shape = NaN; const g: any = { seed: run, rng: new Random(run), fx: null, spec: { title: 'THE HOLLOW', date: '1994-01-01 12:00', where: [39, -77], weather: 'broken', ...spec }, engine: { sky: { drift: [0, 0], set: (s: { seed: number }) => { shape = s.seed; } }, air: {} } }, sky = new SkyPart(g);
  return { sky, shape, g, go: (seconds: number) => { for (let i = 0; i < seconds * 60; i++) sky.step(1 / 60); } };
};
test('who turns the moonlight up in a night without a moon is told so once, with a night near by that has one; otherwise nobody says anything', () => {
  const said = (date: string, light?: number): string[] => { const s = skyOf({ date, where: [41, -93] }), notes = new Set<string>(); s.g.notes = notes; if (light !== undefined) s.sky.moonlight = light; s.go(3); return [...notes]; };
  const [note, more] = said('1989-12-31 23:55', 20); assert.match(note!, /moonlight is 20.*1989-12-31 23:55.*below the horizon.*1990-01-\d\d 23:55/); assert.equal(more, undefined); const [, day] = /On (\d{4}-\d\d-\d\d \d\d:\d\d) it stands/.exec(note!)!;
  assert.deepEqual(said(day!, 20), [], 'the night it names has no moon either'); assert.deepEqual(said('1989-12-31 23:55'), []); assert.deepEqual(said('1989-12-31 12:00', 20), []);
});
test('the clouds of a game go by its title or its number, in one with new runs by the run, and shaders can reckon with it', () => {
  const shape = (seed: unknown, run = 1) => skyOf({ seed }, run).shape, title = shape(1);
  assert.ok(title > 1 && title < 9973, `${title}`); assert.equal(shape(undefined), title); assert.deepEqual([shape(7), shape(1994)], [7, 1994]); assert.equal(shape(19941021), 19941021 % 9973);
  assert.deepEqual([1, 2, 57, 19941021].map((run) => shape('each run', run)), [1, 2, 57, 19941021 % 9973]);
});
test('snow that clears up is snow to the last flake and never rain', () => {
  const { sky, go } = skyOf({ weather: 'snow' }), seen = () => [sky.falling > 0, sky.snowing]; assert.deepEqual(seen(), [true, true]);
  sky.change('clear', 10); for (let i = 0; i < 9; i++) { go(1); assert.deepEqual(seen(), [true, true], `after ${i + 1} s`); } go(2); assert.deepEqual(seen(), [false, true], 'the last of it is in the air'); go(2.5); assert.deepEqual(seen(), [false, false]);
  sky.change('rain', 10); go(1); assert.deepEqual(seen(), [true, false]); sky.change('snow', 10); assert.deepEqual(seen(), [true, true]); sky.change('rain', 0); assert.deepEqual(seen(), [true, false]);
  sky.change('snow', 0); go(1); sky.change('clear', 0); assert.deepEqual(seen(), [false, true]); go(3); assert.deepEqual(seen(), [false, false]);
});
test('whoever has waited for the weather does not wait again when it turns once more', () => {
  const { sky, go } = skyOf({}), at = sky.change('rain', 0), fog = sky.change('fog', 5); assert.deepEqual([at.done, fog.done], [true, false]); go(4); assert.equal(fog.done, false); go(1.1); assert.equal(fog.done, true);
  const last = sky.change('snow', 5); assert.deepEqual([at.done, fog.done, last.done], [true, true, false]); assert.throws(() => sky.change('clear', Infinity), /Infinity/);
});
test('a game that gives a backdrop a radius, which has never done anything, goes on as it was', () => {
  const item = { id: 'hills', kind: 'backdrop' }, g: any = { seed: 1, rng: new Random(1), spec: { title: 'T', date: '1994-01-01 12:00', where: [39, -77], weather: 'clear' }, engine: { sky: { drift: [0, 0], backdrop: null, set() {} }, air: {} }, assets: { source: { items: { hills: item } }, get: () => ({ map: 'hills' }) } }, sky = new SkyPart(g);
  sky.backdrop('hills', { heading: 40, radius: 900 } as { heading: number }); assert.deepEqual(g.engine.sky.backdrop, { map: 'hills', heading: 40 }); assert.throws(() => sky.backdrop('hill'), /did you mean "hills"/);
});

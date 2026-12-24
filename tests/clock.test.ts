import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clockAhead, sunAt } from '../engine/src/light/astronomy.ts';

test('clocks on the wall: zones and summer time of the 1980s and 90s', () => {
  const at = (d: string, lat: number, lon: number, h: number, where: string) => assert.equal(clockAhead(d, lat, lon), h, where);
  at('1988-10-14 12:00', 61, -153, -8, 'Alaska in October, still summer time'); at('1988-11-05 12:00', 61, -153, -9, 'Alaska in winter');
  at('1996-12-14 23:41', 39.3, -76.6, -5, 'Baltimore in winter'); at('1991-06-15 15:05', 39, -77, -4, 'Maryland in summer'); at('1991-09-14 15:00', 46.5, -122.3, -7, 'Washington State in September');
  at('1993-08-07 00:43', 35.6, 139.7, 9, 'Tokyo'); at('1991-02-26 16:00', 29, 48, 3, 'Kuwait'); at('1990-07-01 12:00', 51.5, -0.1, 1, 'London in summer'); at('1992-07-01 12:00', 48.1, 11.6, 2, 'Munich in summer'); at('1992-12-01 12:00', 48.1, 11.6, 1, 'Munich in winter');
});
test('the sun rises and sets when the almanac says so', () => {
  const near = (d: string, lat: number, lon: number, want: number, where: string) => { const a = sunAt(d, lat, lon).altitude; assert.ok(Math.abs(a - want) < 1.3, `${where}: ${a.toFixed(1)} degrees instead of ${want}`); };
  near('1988-10-14 18:52', 61.2, -149.9, -0.8, 'sunset in Anchorage'); near('1991-06-15 05:43', 38.9, -77, -0.8, 'sunrise in Washington, D.C.'); near('1993-08-07 18:38', 35.7, 139.7, -0.8, 'sunset in Tokyo'); near('1994-07-04 13:00', 40.7, -74, 72.1, 'one o\'clock in New York');
});

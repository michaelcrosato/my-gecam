const D = Math.PI / 180;
/** Degrees above the horizon, compass degrees clockwise from north. */
export interface SkyBody { altitude: number; azimuth: number }

/** Standard time where somebody stands, in hours ahead of Greenwich, and whose rules for summer time held there. Rough borders: enough for the right light at the right hour. */
function zone(lat: number, lon: number): [number, 'us' | 'eu' | null] {
  if (lat > 50 && lon >= -170 && lon < -130) return [-9, 'us'];
  if (lat > 18 && lat < 23 && lon > -161 && lon < -154) return [-10, null];
  if (lat > 24.5 && lon >= -130 && lon < -52) return [lon < -114.5 ? -8 : lon < -101 ? -7 : lon < -86.5 ? -6 : lon < -67 ? -5 : -4, lat < 37 && lat > 31 && lon < -109 && lon > -114.7 ? null : 'us'];
  if (lat > 35 && lon > -25 && lon < 40) return [lon < -6.3 || (lat > 49.8 && lon < 1.8) ? 0 : lon < 22 ? 1 : lon > 30.5 && lat > 47 ? 3 : 2, 'eu'];
  if (lat > 24 && lat < 46 && lon > 123.5 && lon < 146) return [9, null];
  if (lat > 12 && lat < 38 && lon >= 36 && lon < 52) return [3, null];
  if (lat > 18 && lat < 54 && lon > 75 && lon <= 123.5) return [8, null];
  if (lat > 6 && lat < 35 && lon > 68 && lon <= 75) return [5.5, null];
  return [Math.round(lon / 15), null];
}
/** Day of the month of the first Sunday from `from` on, or of the last Sunday when `from` is 0. */
const sunday = (y: number, month: number, from: number): number => { const last = new Date(Date.UTC(y, month, 0)).getUTCDate(), d = from || last - 6; return d + ((7 - new Date(Date.UTC(y, month - 1, d)).getUTCDay()) % 7); };
/** Hours the clock on the wall was ahead of Greenwich, summer time of those years included. */
export function clockAhead(local: string, lat: number, lon: number): number {
  const [std, rule] = zone(lat, lon), y = +local.slice(0, 4), at = (+local.slice(5, 7) * 100 + +local.slice(8, 10)) * 100 + +local.slice(11, 13);
  if (!rule || y < 1967) return std;
  const from = rule === 'us' ? (y >= 2007 ? 300 + sunday(y, 3, 8) : y >= 1987 ? 400 + sunday(y, 4, 1) : 400 + sunday(y, 4, 0)) : 300 + sunday(y, 3, 0), to = rule === 'us' ? (y >= 2007 ? 1100 + sunday(y, 11, 1) : 1000 + sunday(y, 10, 0)) : y < 1996 && std ? 900 + sunday(y, 9, 0) : 1000 + sunday(y, 10, 0);
  const hour = rule === 'us' ? 2 : 1 + std; return std + (at >= from * 100 + hour && at < to * 100 + hour + (rule === 'us' ? 0 : 1) ? 1 : 0); // at two in the night there, at one in Greenwich here
}

/** Days since the year 2000 epoch for the time on a local clock. */
function days(local: string, lat: number, lon: number): number {
  const m = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)/.exec(local)!;
  return (Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - clockAhead(local, lat, lon) * 3600000) / 86400000 - 10957.5;
}
function toSky(n: number, ra: number, dec: number, lat: number, lon: number): SkyBody {
  const h = ((18.697374558 + 24.06570982441908 * n) * 15 + lon) * D - ra, p = lat * D;
  const alt = Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(h));
  const az = Math.atan2(-Math.sin(h), Math.tan(dec) * Math.cos(p) - Math.sin(p) * Math.cos(h));
  return { altitude: alt / D, azimuth: (az / D + 360) % 360 };
}
const equator = (lon: number, lat: number, n: number) => {
  const e = (23.439 - 4e-7 * n) * D;
  return { ra: Math.atan2(Math.sin(lon) * Math.cos(e) - Math.tan(lat) * Math.sin(e), Math.cos(lon)), dec: Math.asin(Math.sin(lat) * Math.cos(e) + Math.cos(lat) * Math.sin(e) * Math.sin(lon)) };
};
const sunLon = (n: number) => { const g = (357.528 + 0.9856003 * n) * D; return (280.46 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D; };

export function sunAt(local: string, lat: number, lon: number): SkyBody {
  const n = days(local, lat, lon), q = equator(sunLon(n), 0, n);
  return toSky(n, q.ra, q.dec, lat, lon);
}
/** `lit` is the bright share of the disc: 0 new, 1 full. */
export function moonAt(local: string, lat: number, lon: number): SkyBody & { lit: number } {
  const n = days(local, lat, lon), l = (218.316 + 13.176396 * n) * D, a = (134.963 + 13.064993 * n) * D, f = (93.272 + 13.22935 * n) * D;
  const L = l + 6.289 * D * Math.sin(a), B = 5.128 * D * Math.sin(f), q = equator(L, B, n);
  return { ...toSky(n, q.ra, q.dec, lat, lon), lit: (1 - Math.cos(L - sunLon(n)) * Math.cos(B)) / 2 };
}

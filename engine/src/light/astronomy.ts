const D = Math.PI / 180;
/** Degrees above the horizon, compass degrees clockwise from north. */
export interface SkyBody { altitude: number; azimuth: number }

/** Days since the year 2000 epoch for a local clock time at a longitude (whole-hour time zone). */
function days(local: string, lon: number): number {
  const m = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)/.exec(local)!;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - Math.round(lon / 15), +m[5]) / 86400000 - 10957.5;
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
  const n = days(local, lon), q = equator(sunLon(n), 0, n);
  return toSky(n, q.ra, q.dec, lat, lon);
}
/** `lit` is the bright share of the disc: 0 new, 1 full. */
export function moonAt(local: string, lat: number, lon: number): SkyBody & { lit: number } {
  const n = days(local, lon), l = (218.316 + 13.176396 * n) * D, a = (134.963 + 13.064993 * n) * D, f = (93.272 + 13.22935 * n) * D;
  const L = l + 6.289 * D * Math.sin(a), B = 5.128 * D * Math.sin(f), q = equator(L, B, n);
  return { ...toSky(n, q.ra, q.dec, lat, lon), lit: (1 - Math.cos(L - sunLon(n)) * Math.cos(B)) / 2 };
}

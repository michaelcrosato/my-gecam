// Finds the round of strips each terrain comes with, by letting the engine's own pilot fly every leg (maintainers only, no graphics needed).
//   node library/make/nature/rounds.mjs FOLDER [names]     FOLDER holds <id>.mask as terrains.py leaves it; writes rounds_<id>.json there, which index.mjs picks up
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
globalThis.ImageData ??= class { constructor(data, w, h) { this.data = data; this.width = w; this.height = h; } };
const L = path.resolve(import.meta.dirname, '../..'), E = path.resolve(L, '../engine/src'), [folder, ...names] = process.argv.slice(2), T = '/place/nature/';
const { Land } = await import(E + T + 'land.ts'), S = await import(E + T + 'strips.ts'), { straight } = await import(E + T + 'wilderness.ts'), { Air } = await import(E + '/vehicles/flight-air.ts'), { Flight } = await import(E + '/vehicles/flight.ts'), { AIRFRAMES } = await import(E + '/vehicles/flight-types.ts'), { Pilot } = await import(E + '/vehicles/flight-pilot.ts'); await import(E + '/vehicles/aircraft.ts');
const items = JSON.parse(fs.readFileSync(path.join(L, 'index/nature.json'), 'utf8')), DT = 1 / 60, clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const heights = (f, n, step, base) => { const b = zlib.inflateSync(fs.readFileSync(path.join(L, f))), m = n * n, out = new Float32Array(m), row = new Int32Array(n); for (let j = 0; j < n; j++) for (let i = 0, q = 0; i < n; i++) { const k = j * n + i, z = b[k] | (b[k + m] << 8); row[i] += z & 1 ? -((z + 1) >> 1) : z >> 1; q += row[i]; out[k] = q * step + base; } return out; };
export const country = (id, dir) => { const it = items[id], d = it.data; return { name: id, size: d.size, n: d.n, h: heights(it.files.heights, d.n, d.step, d.base), mask: new Uint8Array(fs.readFileSync(path.join(dir, id + '.mask'))), color: {}, ring: d.ring, farN: d.farN, far: heights(it.files.far, d.farN, d.farStep, d.farBase), farColor: {}, sea: d.min < 1 ? 0.6 : null, strips: d.strips }; };
const grade = (s) => { const a = s.heading * Math.PI / 180; return { x: s.at[0], z: s.at[1], dx: Math.sin(a), dz: -Math.cos(a), long: s.length / 2, wide: s.width / 2, y: s.y, rise: s.rise }; };
/** Seconds each leg takes, from standing to standing; Infinity where the pilot does not arrive. */
export function fly(land, sites, { wind = 4, to = 60, seed = 1, minutes = 8, weather = 'broken' } = {}) {
  land.grades.length = 0; land.grades.push(...sites.map(grade)); land.forget();
  const w = { speed: wind, heading: to }, G = (x, z) => land.y(x, z), air = new Air({ wind: () => w, weather: () => weather, ground: G, temperature: () => 5, sun: () => 0.6 }, seed * 13 + 5); air.roughness = 0.5;
  const floor = (x, z) => { const nx = (G(x - 1, z) - G(x + 1, z)) / 2, nz = (G(x, z - 1) - G(x, z + 1)) / 2, l = Math.hypot(nx, 1, nz); return { y: G(x, z), normal: { x: nx / l, y: 1 / l, z: nz / l }, surface: 'gravel' }; };
  const routes = land.grades.map((g) => straight(land, g)), f = new Flight(AIRFRAMES.bush_plane, air, floor, 5), s0 = routes[0].at(20); f.assist = 'gentle'; f.place(s0.point.x, s0.point.y, s0.point.z, s0.heading); air.floor = s0.point.y;
  const a = { position: f.position, velocity: f.velocity, now: f.now, sticks: f.sticks, get assist() { return f.assist; }, get onGround() { return f.onGround; }, spec: f.spec, tailwheel: f.tailwheel, air, get mass() { return f.mass; }, usual: f.spec.empty + f.spec.fuel * 1.5 + f.spec.load, land: G }, p = new Pilot(a); for (const r of routes) p.knows(r);
  const times = []; let next = 1, t0 = 0, wait = 0;
  for (let i = 0; i - t0 < minutes * 3600 && next < routes.length && !f.wrecked; i++) {
    p.set({ do: 'land', route: routes[next] }); const done = p.step(DT); Object.assign(f.sticks, { ...p.out, throttle: f.sticks.throttle + clamp(p.out.throttle - f.sticks.throttle, -0.01, 0.01) }); air.step(DT); f.step(DT); f.knocks.length = 0;
    if (done && (wait += DT) > 3) { times.push(Math.round((i - t0) / 60)); t0 = i; next++; wait = 0; }
  }
  while (times.length < routes.length - 1) times.push(Infinity); land.grades.length = 0; land.forget(); return times;
}
if (process.argv[1] === import.meta.filename) for (const id of names.length ? names : Object.keys(items).filter((k) => items[k].kind === 'terrain')) {
  const land = new Land(country(id, folder)), edge = land.c.size / 2 - 2700, inside = (x, z) => Math.max(Math.abs(x), Math.abs(z)) < edge, N = 6, worth = (s) => S.HARD[s.kind] * 14 + Math.hypot(...s.at) / 160, t0 = Date.now();
  // Homes: the surveyed ones and good flat places near the middle.
  const homes = [...land.c.strips.filter((s) => S.HARD[s.kind] <= 2 && inside(...s.at)).map((s) => S.fitted(land, s, 60)).filter(Boolean), ...S.places(land, 60, 400).filter((s) => S.HARD[s.kind] <= 2 && s.cost < 9 && Math.hypot(...s.at) < land.c.size * 0.36)].filter((s) => s.clear < 0.0524).sort((a, b) => worth(a) - worth(b)), pick = []; for (const h of homes) if (pick.length < 7 && pick.every((q) => Math.hypot(q.at[0] - h.at[0], q.at[1] - h.at[1]) > 1500)) pick.push(h);
  let rounds = pick.map((h) => ({ way: [h], cost: worth(h), times: [] }));
  for (let leg = 1; leg < N; leg++) {
    const more = [];
    for (const r of rounds) for (const s of S.around(land, { from: r.way[leg - 1], wind: 60 }, r.way, leg === 1 ? [2500, 4000] : [3000, 6000], Math.min(4, 1 + (leg - 1) * 1.1), inside, leg === 1 ? 9 : 8)) {
      if (s.clear > 0.0524) continue; const [t] = fly(land, [r.way[leg - 1], s]); if (t > 420) continue;
      more.push({ way: [...r.way, s], times: [...r.times, t], cost: r.cost + (t + Math.max(0, t - 150) ** 2 / 90) * (leg < 4 ? 1 : 0.5) + Math.abs(S.HARD[s.kind] - Math.min(4, 1 + (leg - 1) * 1.1)) * 7 + r.way.filter((q) => q.kind === s.kind).length * 9 });
    }
    const next = []; for (const m of more.sort((a, b) => a.cost - b.cost)) if (next.length < 6 && next.filter((q) => q.way[0] === m.way[0]).length < 3) next.push(m); if (!next.length) break; rounds = next;
  }
  // The favourites once more, whole, in other winds and with other gusts.
  const tried = rounds.map((r) => { const all = [[4, 60, 1], [5, 60, 2], [2, 60, 3], [5, 20, 4], [5, 110, 5]].map(([wind, to, seed]) => fly(land, r.way, { wind, to, seed })); return { ...r, all, sum: all.reduce((a, t) => a + t.slice(0, 3).reduce((x, y) => x + Math.min(y, 900), 0), 0) / all.length + all.flat().filter((t) => t === Infinity).length * 400 }; }).sort((a, b) => a.sum - b.sum), best = tried[0];
  console.log(`${id}: ${((Date.now() - t0) / 1000).toFixed(0)} s, best of ${tried.length}: ${best.way.map((s, i) => `${s.kind} ${s.at} hdg ${s.heading} y ${s.y.toFixed(0)}${i ? ` ${(Math.hypot(s.at[0] - best.way[i - 1].at[0], s.at[1] - best.way[i - 1].at[1]) / 1000).toFixed(1)} km` : ''}`).join(' | ')}\n   legs in five winds: ${best.all.map((t) => t.join(' ')).join(' / ')}`);
  fs.writeFileSync(path.join(folder, `rounds_${id}.json`), JSON.stringify(best.way.map((s) => ({ kind: s.kind, at: s.at, heading: s.heading, length: s.length, width: s.width }))));
}

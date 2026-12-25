// The plan of a place: `./gecam look cabin --seed maple`, or of all houses in a game: rooms, doors, spots with their coordinates, what stands round it. As text and as a picture.
import fs from 'node:fs'; import path from 'node:path';
import { ROOT } from './library.mjs';

/** Places with a plan: everything in g.place that has walls or streets. */
export const PLACES = ['house', 'rowhouse', 'cabin', 'shop', 'diner', 'office', 'warehouse', 'gardenCentre', 'street', 'town', 'desertTown'];
/** 'cabin', 'place.cabin', 'g.place.gardenCentre', 'garden centre', 'garden_centre': the name of the place, or null. */
export const placeNamed = (word) => { const w = word.replace(/^(g\.)?place[.:]/, '').replace(/[ _-]/g, '').toLowerCase(); return PLACES.find((p) => p.toLowerCase() === w) ?? null; };
/** `state=squalid,garden=false,cars=0` as a game would write it. */
const value = (v) => (v === 'true' ? true : v === 'false' ? false : v !== '' && !Number.isNaN(+v) ? +v : v);
const written = (o) => Object.entries(o).map(([k, v]) => `${k}: ${typeof v === 'string' ? `'${v.replace(/['\\]/g, '\\$&')}'` : Array.isArray(v) ? `[${v.join(', ')}]` : v}`).join(', ');

/** A game that builds nothing but the place. */
export function lonely(name, o) {
  return `import { game } from 'gecam';
export default game({ title: 'PLAN', controls: 'walk', date: '1994-06-18 10:40', build(g) {
  const trees: [number, number][] = [], place = g.place as any, plant = place.trees; place.trees = (q: any) => { for (const t of q.at) if (t.kind !== 'bush' && t.height >= 2.5) trees.push([q.within, t.at] as any); return plant.call(place, q); };
  const p = g.place.${name}({ ${written(o)} } as any) as any; g.player.walk({ at: 'door' in p.spots ? p.spots.door : p.spots.middle }); return { p, trees };
}, autopilot() {} });
`;
}

/** In the page: everything a plan shows, in the coordinates of the game. */
export function survey() {
  const g = gecam.session.run, V = g.player.position.constructor, n2 = (v) => Math.round(v * 100) / 100, down = new V(0, -1, 0), items = g.assets?.source?.items ?? {}; let sys = null; try { sys = g.engine.system('buildings'); } catch { /* no buildings in it */ }
  const called = new Map(), built = g.place.standing.flatMap((b) => [b, ...Object.entries(b.houses ?? {}).map(([k, h]) => { called.set(h, k); return h; })]).filter((b) => b.object), houses = [], up = new V();
  for (const b of built) {
    const q = sys?.all.find((x) => x.root === b.object); if (!q || !b.rooms) continue; sys.learn(q);
    const W = (x, y, z) => { const p = b.object.localToWorld(new V(x, y, z)); return [n2(p.x), n2(p.y), n2(p.z)]; }, name = (i) => (i < 0 ? 'outside' : q.plan.rooms[i].name), ignore = q.doors.map((d) => d.solid);
    const levels = q.plan.levels.map((l, i) => {
      const y = W(0, l.y, 0)[1], rooms = q.plan.rooms.filter((r) => r.level === i).map((r) => { const X = r.rects.flatMap((k) => [k[0], k[2]]), Z = r.rects.flatMap((k) => [k[1], k[3]]); return { name: r.name, type: r.type, inside: r.extra.closet !== undefined && !(r.name in b.rooms) ? q.plan.rooms[r.extra.closet].name : null, size: [n2(Math.max(...X) - Math.min(...X)), n2(Math.max(...Z) - Math.min(...Z))], bent: r.rects.length > 1, rects: r.rects.map(([a, c, d, e]) => [W(a, l.y, c), W(d, l.y, c), W(d, l.y, e), W(a, l.y, e)].map(([x, , z]) => [x, z])) }; });
      const openings = q.portals.filter((p) => p.level === i).map((p) => { const A = p.axis === 'x' ? W(p.from, l.y, p.c) : W(p.c, l.y, p.from), B = p.axis === 'x' ? W(p.to, l.y, p.c) : W(p.c, l.y, p.to), h = p.door ? p.door.reach : null; return { kind: p.window ? 'window' : p.door ? 'door' : 'arch', rooms: [name(p.a), name(p.b)], from: [A[0], A[2]], to: [B[0], B[2]], locked: !!p.door?.locked, never: p.door ? p.door.strength <= 0 : false, leaf: h ? [W(h[0], l.y, h[1]), W(h[2], l.y, h[3])].map(([x, , z]) => [x, z]) : null }; });
      const stairs = q.plan.stairs.filter((s) => s.level === i || s.level + 1 === i).map((s) => ({ up: s.up, from: s.level === i, rect: [W(s.rect[0], l.y, s.rect[1]), W(s.rect[2], l.y, s.rect[1]), W(s.rect[2], l.y, s.rect[3]), W(s.rect[0], l.y, s.rect[3])].map(([x, , z]) => [x, z]) }));
      // Things: what one meets from the ceiling down. Over one's head it counts only if the room knows the square as taken: a rack does, a hanging lamp does not.
      const things = [], cast = (x, z, h) => { b.object.localToWorld(up.set(x, l.y + h, z)); const k = g.world.ray(up, down, h - 0.12, { ignore, people: false }); return k ? h - k.distance : 0; }; q.plan.rooms.forEach((r, n) => { const s = q.spaces?.[n], taken = (x, z) => !!s?.real?.[Math.floor((z - s.z0) / 0.1) * s.nx + Math.floor((x - s.x0) / 0.1)]; if (r.level === i) for (const [a, c, d, e] of r.rects) for (let x = a + 0.075; x < d; x += 0.15) for (let z = c + 0.075; z < e; z += 0.15) { let h = cast(x, z, Math.max(2, l.height - 0.06)); if (h > 1.9) h = cast(x, z, 1.9) || (taken(x, z) ? h : 0); if (h) { b.object.localToWorld(up.set(x, l.y, z)); things.push([n2(up.x), n2(up.z), n2(h)]); } } });
      const walls = q.plan.walls.filter((w) => w.level === i).map((w) => (w.axis === 'x' ? [W(w.a, l.y, w.c), W(w.b, l.y, w.c)] : [W(w.c, l.y, w.a), W(w.c, l.y, w.b)]).map(([x, , z]) => [x, z]));
      return { y, rooms, walls, openings, stairs, things };
    });
    const f = b.door ? (() => { try { return b.door(); } catch { return null; } })() : null, turn = (180 - (b.object.rotation.y * 180) / Math.PI + 360) % 360, across = Math.abs((((turn + 45) % 180) + 180) % 180 - 45 - 90) < 1; if (across) for (const l of levels) for (const r of l.rooms) r.size.reverse(); // it stands turned by a quarter: sizes go with the axes of the game
    houses.push({ name: called.get(b) ?? b.object.name, of: called.has(b) ? 'houses.' : '', at: W(0, 0, 0), facing: Math.round(turn), levels, front: f ? [n2(f.position.x), n2(f.position.z)] : null, closets: b.closets.map((c) => ({ room: c.room, at: c.at.toArray().map(n2), front: c.front.toArray().map(n2) })) });
  }
  // Spots of a street are those of its houses as well: each is named once, by the house if it lies there.
  const spots = [], roomOf = (p) => { for (const b of built) if (b.rooms) { const r = b.roomAt(p); if (r) return r; } return null; };
  built.forEach((b) => { const own = b.rooms ? houses.findIndex((h) => h.name === (called.get(b) ?? b.object.name) && Math.hypot(h.at[0] - b.object.position.x, h.at[2] - b.object.position.z) < 0.02) : -1; for (const [k, p] of Object.entries(b.spots ?? {})) spots.push({ name: k, of: b.object.name, house: own, at: p.toArray().map(n2), room: roomOf(p), view: typeof b.views?.[k] === 'number' ? Math.round(b.views[k]) : null }); });
  // What comes with it: library things in the open air, vehicles, trees.
  const things = [], p = new V(); for (const b of built) b.object.traverse((o) => { if (!items[o.name] || items[o.name].kind !== 'model') return; for (let q = o.parent; q; q = q.parent) { if (items[q.name] || /^room /.test(q.name)) return; if (q === b.object) break; } o.getWorldPosition(p); if (!roomOf(p)) things.push({ id: o.name, at: [n2(p.x), n2(p.z)], size: items[o.name].data?.size ?? null }); });
  const cars = [...(g.made?.get('vehicles')?.all ?? [])].filter((c) => c.position).map((c) => ({ id: c.id ?? c.name, at: [n2(c.position.x), n2(c.position.z)], heading: Math.round(c.heading ?? 0) })), trees = (gecam.session.state?.trees ?? []).filter((t) => Array.isArray(t) && t[0]?.isObject3D).map(([o, at]) => { o.updateWorldMatrix(true, false); o.localToWorld(p.set(...at)); return [n2(p.x), n2(p.z)]; });
  // The ground round it, as seen from above: 25 cm a square.
  const X = [...spots.map((s) => s.at[0]), ...houses.flatMap((h) => h.levels[0].rooms.flatMap((r) => r.rects.flat().map((q) => q[0])))], Z = [...spots.map((s) => s.at[2]), ...houses.flatMap((h) => h.levels[0].rooms.flatMap((r) => r.rects.flat().map((q) => q[1])))];
  if (!X.length) return { houses, spots, things, cars, trees, ground: null };
  const mid = (l) => (Math.min(...l) + Math.max(...l)) / 2, half = (l) => Math.min(130, (Math.max(...l) - Math.min(...l)) / 2 + 9), cx = mid(X), cz = mid(Z), hx = half(X), hz = half(Z), S = Math.max(0.25, Math.max(hx, hz) / 160), nx = Math.ceil((2 * hx) / S), nz = Math.ceil((2 * hz) / S), sort = [], high = new Float32Array(nx * nz), what = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = cx - hx + (i + 0.5) * S, z = cz - hz + (j + 0.5) * S, k = j * nx + i; if (built.some((b) => b.rooms && b.contains(up.set(x, b.object.position.y + 0.6, z)))) { what[k] = 255; high[k] = NaN; continue; } const q = g.world.ray(up.set(x, 40, z), down, 90, { people: false, vehicles: false }); if (!q) { high[k] = NaN; continue; } let s = sort.indexOf(q.surface); if (s < 0) s = sort.push(q.surface) - 1; what[k] = s + 1; high[k] = q.point.y; }
  const row = (a, n, m, at) => { const out = new Float32Array(a.length); for (let u = 0; u < m; u++) for (let v = 0; v < n; v++) { let low = Infinity; for (let d = -6; d <= 6; d++) if (v + d >= 0 && v + d < n) { const h = a[at(u, v + d)]; if (h < low) low = h; } out[at(u, v)] = low; } return out; }, low = row(row(high, nx, nz, (u, v) => u * nx + v), nz, nx, (u, v) => v * nx + u);
  const all = Array.from(high).filter((h) => !Number.isNaN(h)).sort((a, b) => a - b), base = all[all.length >> 1] ?? 0; // blocks of houses are wider than the search for the lowest place round them
  return { houses, spots, things, cars, trees, ground: { x: n2(cx - hx), z: n2(cz - hz), step: S, nx, nz, sort, what: [...what], rise: Array.from(high, (h, k) => (Number.isNaN(h) ? 0 : Math.round(Math.max(0, h - low[k], h - base > 1.8 ? h - base : 0) * 10) / 10)) } };
}

/** In the page: floors side by side where they fit, the ground below. Base64 of a PNG. */
async function paint(d, title) {
  const WIDE = 1200, PAD = 34, c = new OffscreenCanvas(10, 10), panels = [], one = (v) => (Math.round(v * 10) / 10).toString(); let x = c.getContext('2d');
  for (const h of d.houses) {
    const L = h.levels.map((l) => { const X = l.rooms.flatMap((r) => r.rects.flat().map((p) => p[0])), Z = l.rooms.flatMap((r) => r.rects.flat().map((p) => p[1])); return { l, x0: Math.min(...X) - 1, z0: Math.min(...Z) - 1, x1: Math.max(...X) + 1, z1: Math.max(...Z) + 1 }; }), w = (q) => q.x1 - q.x0;
    const most = d.houses.length > 2 ? 30 : d.houses.length > 1 ? 38 : 66; let s = Math.min(most, (WIDE - PAD * L.length) / L.reduce((a, q) => a + w(q), 0)); if (s < 30) s = Math.min(most, ...L.map((q) => (WIDE - PAD) / w(q)));
    L.forEach((q, i) => panels.push({ ...q, h, s, name: `${d.houses.length > 1 ? `${h.name} at ${one(h.at[0])}, ${one(h.at[2])}: ` : ''}${L.length < 2 ? 'inside' : i ? (L.length > 2 ? `floor ${i}` : 'upstairs') : 'ground floor'}, y ${q.l.y}` }));
  }
  if (d.ground) { const g = d.ground, w = g.nx * g.step, h = g.nz * g.step; panels.push({ ground: g, x0: g.x, z0: g.z, x1: g.x + w, z1: g.z + h, s: Math.min((WIDE - PAD) / w, 760 / h, 30), name: 'round it, from above' }); }
  let y = 64, left = 0, tall = 0; x.font = 'bold 15px sans-serif'; for (const p of panels) { const w = (p.x1 - p.x0) * p.s, h = (p.z1 - p.z0) * p.s, room = Math.max(w, x.measureText(p.name).width); if (left && (p.ground || left + PAD + room > WIDE)) { y += tall; left = 0; tall = 0; } p.X = left + PAD; p.Y = y + 44; p.w = w; p.deep = h; left += room + PAD; tall = Math.max(tall, h + 56); }
  c.width = WIDE; c.height = Math.ceil(y + tall + 10); x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.textBaseline = 'alphabetic';
  x.fillStyle = '#111'; x.font = 'bold 19px monospace'; x.fillText(title, 12, 27); x.font = '14px sans-serif'; x.fillStyle = '#555'; x.fillText('x to the right, z down, in metres of the game. Red: spots, the line shows their heading in `views`. Brown: furniture and things.', 12, 48);
  const GROUND = { grass: '#c3d8a2', leaves: '#c9c08c', asphalt: '#c4c4c6', concrete: '#dcd8cd', gravel: '#e3dac6', dirt: '#d2bd98', sand: '#ecdcae', water: '#a9cbe6', snow: '#eef3f6', wood: '#dcc39c', tile: '#e3dfe0', mud: '#b7a07d', carpet: '#e0cfcb', metal: '#c9ced2', glass: '#cfe0e4' };
  for (const p of panels) {
    const px = (a) => p.X + (a - p.x0) * p.s, pz = (b) => p.Y + (b - p.z0) * p.s, taken = [], poly = (q) => { x.beginPath(); q.forEach(([a, b], i) => (i ? x.lineTo(px(a), pz(b)) : x.moveTo(px(a), pz(b)))); x.closePath(); }, line = (a, b) => { x.beginPath(); x.moveTo(px(a[0]), pz(a[1])); x.lineTo(px(b[0]), pz(b[1])); x.stroke(); };
    /** Text beside a point, where nothing is written yet. */
    const write = (t, a, b, o = {}) => { x.font = o.font ?? '12px sans-serif'; const w = x.measureText(t).width, h = o.size ?? 12, X = px(a), Y = pz(b), spots = o.middle ? [[-w / 2, h / 2], [-w / 2, h * 1.7], [-w / 2, -h], [-w / 2, h * 3], [-w / 2, -h * 2.2]] : [[8, 4], [8, -7], [8, 15], [-w - 8, 4], [-w - 8, -7], [-w - 8, 15], [-w / 2, -10], [-w / 2, 20], [8, 27], [-w - 8, 27], [8, -19], [-w - 8, -19]], fits = ([u, v]) => { const k = [X + u - 1, Y + v - h, X + u + w + 1, Y + v + 3]; return k[0] > 2 && k[2] < WIDE - 2 && k[1] > p.Y - 40 && k[3] < p.Y + p.deep + 14 && !taken.some((q) => k[0] < q[2] && k[2] > q[0] && k[1] < q[3] && k[3] > q[1]) ? k : null; }; let at = spots.find(fits); if (!at) { if (o.skip) return false; at = spots[0]; } taken.push([X + at[0] - 1, Y + at[1] - h, X + at[0] + w + 1, Y + at[1] + 3]); x.lineWidth = 3; x.strokeStyle = 'rgba(255,255,255,0.85)'; x.strokeText(t, X + at[0], Y + at[1]); x.fillStyle = o.color ?? '#222'; x.fillText(t, X + at[0], Y + at[1]); return true; };
    const dot = (s, color = '#c8201c') => { const [a, , b] = s.at; if (s.view !== null) { const t = (s.view * Math.PI) / 180; x.strokeStyle = color; x.lineWidth = 1.5; x.beginPath(); x.moveTo(px(a), pz(b)); x.lineTo(px(a) + Math.sin(t) * 13, pz(b) - Math.cos(t) * 13); x.stroke(); } x.fillStyle = color; x.beginPath(); x.arc(px(a), pz(b), 3.6, 0, 7); x.fill(); taken.push([px(a) - 4, pz(b) - 4, px(a) + 4, pz(b) + 4]); };
    x.fillStyle = '#111'; x.font = 'bold 15px sans-serif'; x.fillText(p.name, p.X, p.Y - 26);
    x.save(); x.beginPath(); x.rect(p.X - 1, p.Y - 1, p.w + 2, p.deep + 2); if (p.ground) x.clip();
    if (p.ground) { const g = p.ground, k = g.step * p.s; for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) { const w = g.what[j * g.nx + i], h = g.rise[j * g.nx + i]; x.fillStyle = w === 255 ? '#f4ecdb' : !w ? '#fff' : h > 2.2 ? '#6a5743' : h > 1 ? '#8f7355' : h > 0.3 ? '#b2946c' : GROUND[g.sort[w - 1]] ?? '#ddd'; x.fillRect(p.X + i * k, p.Y + j * k, k + 0.6, k + 0.6); } }
    x.restore(); x.save(); // a line for every metre or five, with its number at the edge
    const step = p.s > 40 ? 1 : p.s > 17 ? 2 : p.s > 8 ? 5 : 10; x.font = '11px sans-serif'; x.lineWidth = 1; for (let a = Math.ceil(p.x0 / step) * step; a <= p.x1; a += step) { x.strokeStyle = a ? 'rgba(0,0,0,0.09)' : 'rgba(0,0,0,0.35)'; line([a, p.z0], [a, p.z1]); x.fillStyle = '#777'; x.fillText(String(a), px(a) - 5, p.Y - 5); } for (let b = Math.ceil(p.z0 / step) * step; b <= p.z1; b += step) { x.strokeStyle = b ? 'rgba(0,0,0,0.09)' : 'rgba(0,0,0,0.35)'; line([p.x0, b], [p.x1, b]); x.fillStyle = '#777'; x.fillText(String(b), p.X - 24, pz(b) + 4); }
    x.restore();
    if (p.ground) {
      x.save(); x.beginPath(); x.rect(p.X, p.Y, p.w, p.deep); x.clip();
      for (const [a, b] of d.trees) if (a > p.x0 && a < p.x1 && b > p.z0 && b < p.z1) { x.fillStyle = 'rgba(58,110,48,0.42)'; x.beginPath(); x.arc(px(a), pz(b), 2 * p.s, 0, 7); x.fill(); x.fillStyle = '#3a5a2c'; x.beginPath(); x.arc(px(a), pz(b), 2, 0, 7); x.fill(); }
      for (const v of d.cars) { x.save(); x.translate(px(v.at[0]), pz(v.at[1])); x.rotate((v.heading * Math.PI) / 180); x.fillStyle = '#4f6d9c'; x.fillRect(-0.9 * p.s, -2.3 * p.s, 1.8 * p.s, 4.6 * p.s); x.restore(); }
      x.restore();
      x.strokeStyle = '#3a322a'; x.lineWidth = 2; for (const h of d.houses) { for (const [a, b] of h.levels[0].walls) line(a, b); const R = h.levels[0].rooms.flatMap((r) => r.rects.flat()), m = (k) => (Math.min(...R.map((q) => q[k])) + Math.max(...R.map((q) => q[k]))) / 2; write(h.name, m(0), m(1), { middle: true, font: 'bold 14px sans-serif', size: 14 }); }
      const out = d.spots.filter((s) => !s.room && s.at[0] > p.x0 && s.at[0] < p.x1 && s.at[2] > p.z0 && s.at[2] < p.z1); const far = p.s < 6, first = out.filter((s) => !far || s.house < 0); first.forEach((s) => dot(s)); for (const s of first) write(far ? s.name : `${s.name} ${one(s.at[0])}, ${one(s.at[2])}`, s.at[0], s.at[2], { color: '#9c1410' }); for (const s of out) if (!first.includes(s) && write(s.name, s.at[0], s.at[2], { color: '#9c1410', skip: true })) dot(s); // the rest is in the text
      if (p.s > 6) for (const v of d.cars) write(v.id, v.at[0], v.at[1], { color: '#2c4468', skip: true }); const named = new Set(); for (const t of d.things) if (p.s > 8 && !named.has(t.id) && Math.max(...(t.size ?? [1])) > 0.45 && t.at[0] > p.x0 && t.at[0] < p.x1 && t.at[1] > p.z0 && t.at[1] < p.z1 && write(t.id, t.at[0], t.at[1], { color: '#5c4a30', font: '10px sans-serif', size: 10, skip: true })) named.add(t.id);
      continue;
    }
    const l = p.l; for (const r of l.rooms) { x.fillStyle = r.inside !== null || r.type === 'closet' ? '#e9dcc2' : r.type === 'hallway' ? '#f4f0e6' : '#fbf7ec'; for (const q of r.rects) { poly(q); x.fill(); } }
    for (const [a, b, h] of l.things) { x.fillStyle = h > 1.15 ? '#b09d80' : '#d6c8ae'; x.fillRect(px(a) - 0.08 * p.s, pz(b) - 0.08 * p.s, 0.16 * p.s, 0.16 * p.s); }
    for (const s of l.stairs) { poly(s.rect); x.fillStyle = '#ece4d4'; x.fill(); x.strokeStyle = '#a5977c'; x.lineWidth = 1; const [A, B, C, D] = s.rect, far = s.up === 'n' || s.up === 's', n = 10, mix = (u, v, t) => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t]; for (let i = 0; i <= n; i++) far ? line(mix(A, D, i / n), mix(B, C, i / n)) : line(mix(A, B, i / n), mix(D, C, i / n)); const m = mix(A, C, 0.5), [f, t] = { n: [mix(D, C, 0.5), mix(A, B, 0.5)], s: [mix(A, B, 0.5), mix(D, C, 0.5)], e: [mix(A, D, 0.5), mix(B, C, 0.5)], w: [mix(B, C, 0.5), mix(A, D, 0.5)] }[s.up]; x.strokeStyle = '#6b5c40'; x.lineWidth = 2; line(mix(f, t, 0.1), mix(f, t, 0.86)); const a = Math.atan2(pz(t[1]) - pz(f[1]), px(t[0]) - px(f[0])), e = mix(f, t, 0.9); x.fillStyle = '#6b5c40'; x.beginPath(); x.moveTo(px(e[0]) + Math.cos(a) * 5, pz(e[1]) + Math.sin(a) * 5); x.lineTo(px(e[0]) + Math.cos(a + 2.5) * 9, pz(e[1]) + Math.sin(a + 2.5) * 9); x.lineTo(px(e[0]) + Math.cos(a - 2.5) * 9, pz(e[1]) + Math.sin(a - 2.5) * 9); x.fill(); write('up', m[0], m[1], { font: 'italic 12px sans-serif', color: '#6b5c40' }); }
    x.strokeStyle = '#3a322a'; x.lineWidth = 5; x.lineCap = 'square'; for (const [a, b] of l.walls) line(a, b); x.lineCap = 'butt';
    for (const o of l.openings) { x.strokeStyle = o.kind === 'window' ? '#fff' : '#fbf7ec'; x.lineWidth = 6; line(o.from, o.to); if (o.kind === 'window') { x.strokeStyle = '#4d86b8'; x.lineWidth = 2.5; line(o.from, o.to); } else if (o.leaf) { x.strokeStyle = o.locked ? '#b3261e' : '#8a5a2b'; x.lineWidth = 2.5; line(...o.leaf); } }
    const here = d.spots.filter((s) => s.house === d.houses.indexOf(p.h) && s.room && Math.abs(s.at[1] - l.y) < 1), closets = p.h.closets.filter((k) => Math.abs(k.at[1] - l.y) < 1); here.forEach((s) => dot(s)); for (const k of closets) { x.strokeStyle = '#7a5cc0'; x.lineWidth = 2; x.beginPath(); x.arc(px(k.front[0]), pz(k.front[2]), 4, 0, 7); x.stroke(); }
    for (const r of l.rooms) if (r.inside === null) { const R = [...r.rects].sort((a, b) => Math.abs((b[0][0] - b[2][0]) * (b[0][1] - b[2][1])) - Math.abs((a[0][0] - a[2][0]) * (a[0][1] - a[2][1])))[0]; write(r.name, (R[0][0] + R[2][0]) / 2, (R[0][1] + R[2][1]) / 2, { middle: true, font: 'bold 14px sans-serif', size: 14 }); write(`${one(r.size[0])} x ${one(r.size[1])}`, (R[0][0] + R[2][0]) / 2, (R[0][1] + R[2][1]) / 2, { middle: true, color: '#666', font: '11px sans-serif', size: 11 }); }
    if (p.h.front) for (const o of l.openings) { const m = [(o.from[0] + o.to[0]) / 2, (o.from[1] + o.to[1]) / 2]; if (o.kind !== 'window' && o.rooms.includes('outside') && Math.hypot(m[0] - p.h.front[0], m[1] - p.h.front[1]) < 0.3) { const t = (p.h.facing * Math.PI) / 180; write('front', m[0] + Math.sin(t) * 0.45, m[1] - Math.cos(t) * 0.45, { middle: true, font: 'bold 12px sans-serif', color: '#8a5a2b' }); } }
    for (const s of here) write(p.s < 46 ? s.name : `${s.name} ${one(s.at[0])}, ${one(s.at[2])}`, s.at[0], s.at[2], { color: '#9c1410' }); // small plans have no room for numbers: they are in the text
    for (const k of closets) write('closet front', k.front[0], k.front[2], { color: '#5b3fa8', skip: true });
  }
  const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()); let t = ''; for (let i = 0; i < b.length; i += 32768) t += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(t);
}

/** The same in words, short enough to read. */
export function words(d) {
  const out = [], f = (v) => String(Math.round(v * 100) / 100), at = (p) => (p.length === 3 ? p : [p[0], p[1]]).map(f).join(', '), pad = (t, n) => t.padEnd(n);
  for (const h of d.houses) {
    const many = d.houses.length > 1, wide = Math.max(8, ...h.levels.flatMap((l) => l.rooms.filter((r) => r.inside === null).map((r) => r.name.length))) + 2; if (many) out.push('', `== ${h.of ?? ''}${h.name} at ${at([h.at[0], h.at[2]])}, its front looks to heading ${h.facing}`);
    h.levels.forEach((l, i) => { out.push(`${h.levels.length < 2 ? 'rooms' : i ? (h.levels.length > 2 ? `floor ${i}` : 'upstairs') : 'ground floor'}, y ${f(l.y)}`); for (const r of l.rooms) { if (r.inside !== null) continue; const X = r.rects.flat().map((p) => p[0]), Z = r.rects.flat().map((p) => p[1]); out.push(`  ${pad(r.name, wide)}${pad(`${f(r.size[0])} x ${f(r.size[1])} m${r.bent ? ', bent' : ''}`, 18)}x ${f(Math.min(...X))} to ${f(Math.max(...X))}, z ${f(Math.min(...Z))} to ${f(Math.max(...Z))}`); } });
    const doors = h.levels.flatMap((l) => l.openings.filter((o) => o.kind !== 'window').map((o) => { const m = [(o.from[0] + o.to[0]) / 2, (o.from[1] + o.to[1]) / 2], front = h.front && Math.hypot(m[0] - h.front[0], m[1] - h.front[1]) < 0.3 && o.rooms.includes('outside'); return `${o.rooms.join('|')} ${at(m)}${o.kind === 'arch' ? ' (no door)' : front ? ` (front${o.locked ? ', locked' : ''})` : o.locked ? (o.never ? " (locked, 'never')" : ' (locked)') : ''}`; })); out.push('doors', ...wrap(doors));
    out.push('spots, as x, y, z'); const own = d.spots.filter((s) => s.house === d.houses.indexOf(h)), by = new Map(); for (const s of own) { const k = s.room ?? 'outside'; by.set(k, [...(by.get(k) ?? []), `${s.name} ${at(s.at)}`]); } for (const [k, list] of by) out.push(...wrap(list, `  ${pad(k, wide)}`));
    if (h.closets.length) out.push('closets', ...h.closets.map((c) => { const r = h.levels.flatMap((l) => l.rooms).find((q) => q.inside === c.room); return `  ${pad(c.room, wide)}at ${at(c.at)}; front ${at(c.front)}${r ? `; ${f(r.size[0])} x ${f(r.size[1])} m` : ''}`; }));
  }
  const rest = d.spots.filter((s) => s.house < 0); if (rest.length) out.push('', 'spots in the open, as x, y, z', ...wrap(rest.map((s) => `${s.name} ${at(s.at)}`)));
  const by = new Map(), near = beside(d); for (const t of [...d.cars.map((c) => ({ id: c.id, at: c.at })), ...d.things]) if (near(t.at, 30)) by.set(t.id, [...(by.get(t.id) ?? []), t.at]);
  if (by.size || d.trees.length) out.push('', 'what comes with it, as x, z', ...wrap([...[...by].map(([id, l]) => `${id} ${l.slice(0, 3).map((p) => p.map((v) => f(Math.round(v * 10) / 10)).join(', ')).join(' / ')}${l.length > 3 ? ` / ${l.length - 3} more` : ''}`), ...(d.trees.length ? [trees(d)] : [])]));
  return out.join('\n').replace(/^\n/, '');
}
/** Is a place so near to the houses, or to the spots of a street? */
const beside = (d) => { const own = d.houses.length ? d.houses.flatMap((h) => h.levels[0].rooms.flatMap((r) => r.rects.flat())) : d.spots.map((s) => [s.at[0], s.at[2]]); return ([a, b], far) => own.some(([p, q]) => Math.hypot(a - p, b - q) < far); };
const trees = (d) => { const near = beside(d); return `trees: ${d.trees.filter((t) => near(t, 30)).length} within 30 m, ${d.trees.length} in all (\`trees: false\` clears its own ground, \`trees: 3\` leaves three)`; };
const wrap = (list, head = '  ', wide = 150) => { const out = []; let l = head; for (const t of list) { if (l.length + t.length > wide && l.trim() && l !== head) { out.push(l.trimEnd().replace(/;$/, '')); l = ' '.repeat(head.length); } l += `${t}; `; } if (l.trim()) out.push(l.trimEnd().replace(/;$/, '')); return out; };

/** `look <place> [--seed maple] [--at 0,0] [--facing 180] [--set state=squalid,cars=0]`, or `look <game>`. */
export async function plan(c, name) {
  const { flags } = c, dir = name ? path.join(ROOT, '.cache/look', `plan-${process.pid}`) : c.gameDir(), o = {};
  if (name) {
    if (flags.seed !== undefined) o.seed = value(flags.seed); if (flags.at !== undefined) { const p = String(flags.at).split(',').map(Number); if (p.length < 2 || p.some((v) => !Number.isFinite(v))) c.oops(`--at is "${flags.at}"`, 'give the place as in your game, x and z: --at -12,-60'); o.at = p; } if (flags.facing !== undefined) o.facing = +flags.facing;
    for (const p of String(flags.set ?? '').split(',').filter(Boolean)) { const i = p.indexOf('='); o[p.slice(0, i < 0 ? p.length : i).trim()] = i < 0 ? true : value(p.slice(i + 1).trim()); }
    fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'game.ts'), lonely(name, o));
  }
  const title = name ? `g.place.${name}({${Object.keys(o).length ? ` ${written(o)} ` : ''}})` : `the houses of ${c.rel(dir)}`; let s;
  try {
    s = await c.stage(dir, name ? { args: {} } : {}); await s.call('begin', false, name ? 1 : flags.seed !== undefined ? +flags.seed : undefined); await s.call('advance', 0.1, 0);
    const d = await s.page.evalWith({ timeout: 120000 }, survey); if (!d.houses.length && !d.spots.length) return console.log('There is no house in this game, and no place with spots.\n  Fix: ./gecam look cabin, or another place: ' + PLACES.join(', '));
    const f = path.resolve(flags.out ?? path.join(ROOT, '.cache/plan.png')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(await s.page.evalWith({ timeout: 120000 }, paint, d, title), 'base64'));
    console.log(`${title}\nx to the right, z down, in metres${name && !o.at ? ', with at [0, 0]' : ''}${d.houses.length === 1 ? `; its front looks to heading ${d.houses[0].facing}` : ''}\n${words(d)}\n\n${c.rel(f)}`);
  } finally { await s?.close(); if (name) fs.rmSync(dir, { recursive: true, force: true }); }
}

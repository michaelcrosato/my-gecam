// Pushing, dragging. CMU 82_06, 81_05, 81_09, 81_10, RoboMoCap (behind a cart, a heavy push): the way made straight, flat hands where he pushes, closed ones where he pulls.
import { Take, soften, floorKnees, straight, heels, fingers, V, handAt, mixM, track, calm, smooth } from './take.mjs';
/** Flat on something upright before him: fingers up and a little outwards, palms ahead. */
const flats = (t, from, to, up = 0.75) => { const w = track([[0, 0], [Math.max(0.01, from - 0.4), 0], [from, 1], [to, 1], [to + 0.35, 0], [99, 0]]); return t.each((i, s) => { const k = w(s); if (k < 0.01) return; const y = t.facing(), F = V(Math.sin(y), 0, Math.cos(y)), X = V(Math.cos(y), 0, -Math.sin(y)); for (const side of ['left', 'right']) { const f = side === 'left' ? 1 : -1, H = t.mat(side + 'Hand'), P = t.palm(side, 'open'), G = handAt(side, P, V(0, up, 0).addScaledVector(F, 0.45).addScaledVector(X, f * 0.12), F.clone().multiplyScalar(0.95).add(V(0, -0.25, 0)), 'open'); t.put(side, mixM(H, G, k)); fingers(t, side, 'palm', k); } }); };
const held = (from, to) => track([[0, 0], [Math.max(0.01, from - 0.4), 0], [from, 1], [to, 1], [to + 0.35, 0], [99, 0]]);
const fists = (t, from, to) => { const w = track([[0, 0], [Math.max(0.01, from - 0.3), 0], [from, 1], [to, 1], [to + 0.3, 0], [99, 0]]); return t.each((i, s) => { const k = w(s); if (k > 0.01) for (const side of ['left', 'right']) fingers(t, side, 'tube', k); }); };
const spot = (t, s) => { t.at(t.frame(s)); const a = t.palm('left', 'open'), b = t.palm('right', 'open'); return a.add(b).multiplyScalar(0.5).toArray().map((x) => +x.toFixed(3)); };
export const LOADS = {
  push_car: () => { const t = straight(Take.open('push_car'), 1.6, 7.2); heels(t, held(1.15, 7.6), 58); t.spot = spot(t, 1.6); return t; },
  push_crate: () => { const t = straight(Take.open('push_low'), 2, 9.2); heels(t, held(1.0, 9.4), 55); t.spot = spot(t, 2); return t; },
  push_wall: () => { const t = Take.open('push_stuck').cut(1.7, 12.95); heels(t, held(0.3, 10.8), 62); t.spot = spot(t, 3); return t; },
  drag: () => { const t = straight(Take.open('drag'), 3.2, 10); fists(t, 1.6, 10.4); soften(t, ['head', 'neck'], 2.6, 3.2, 3); /* there the head turns right round in two pictures */ t.spot = spot(t, 1.9); return t; },
  go_cart: () => { const t = Take.open('new/h1_go_cart'); return t; },
  push_hard: () => { const t = Take.open('new/h1_push_hard'); heels(t, held(1.0, 4.5), 60); t.spot = spot(t, 2); return t; },
};
void calm; void smooth;

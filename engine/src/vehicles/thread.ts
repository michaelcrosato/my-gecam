/** Somebody on the same road, as a driver sees them: metres from bumper to bumper (negative behind), where across the road, where they are going, how fast. */
export interface Other { gap: number; side: number; to: number; v: number; half: number; size: number }
/** Where across the road a driver steers for, how fast that place moves, and the sideways acceleration it has right now. */
export interface Across { side: number; slide: number; push: number }
/** What the driver knows of himself. */
export interface Self extends Across {
  v: number; /** Lane and pedal of his last decision: a new idea must be clearly better. */ lane: number; pedal: number; /** Seconds he has been sitting behind somebody: he gets impatient. */ wait: number; half: number;
  lanes: readonly number[]; /** Metres from the middle where the road ends for him. */ edge: number; /** Speed that bends and wishes allow at a distance from here. */ limit(d: number): number; /** Best he can speed up, and what he may brake with, at a speed. */ gain(v: number): number; brake(v: number): number;
  /** Seconds before he would reach somebody that he must be out of the lane. */ late: number; /** Sideways acceleration (m/s2) of a lane change that begins at a speed and a distance from here, its most m/s, and air to leave beside and behind others. */ swerve(v: number, d: number): number; most(v: number): number; room: number; keep: number;
}
export interface Way { /** Metres from the middle of the road, and which lane that is. */ goal: number; lane: number; /** 0 full throttle, 1 hold, 2 lift, 3 brake hard, 4 brake; speed to have in a moment, and how hard to brake for it (m/s2). */ pedal: number; v: number; slow: number; /** Nothing goes through. */ stuck: boolean }

const DT = 0.3, K = 35, LANES = 6, BINS = 6, NEVER = -1e9, SIZE = (K + 1) * LANES * BINS, LONG = 1.7, SUB = 6, PEDAL = [99, 0, -1.6, -99, -3.4], FEET = [0, 0.5, 1, 4, 2];
const best = new Float64Array(SIZE), sAt = new Float64Array(SIZE), vAt = new Float64Array(SIZE), first = new Int8Array(SIZE), foot = new Int8Array(SIZE), v1At = new Float64Array(SIZE), slowAt = new Float64Array(SIZE), bin = (v: number): number => (v < 30 ? 0 : v < 40 ? 1 : v < 50 ? 2 : v < 58 ? 3 : v < 66 ? 4 : 5);

/** One moment of a change of lanes: the push builds up, fades and never jumps, so the hands do not either. The plan and the car both use this one, or a gap that fits on paper would close half way. */
export function shift(s: Across, goal: number, most: number, swerve0: number, dt: number): void {
  // On its way already, and the bend that begins here allows less: it must come to rest in its lane all the same.
  const e = goal - s.side, x = Math.abs(e), swerve = Math.max(swerve0, s.slide * e > 0 ? Math.min(3, (s.slide * s.slide) / (2 * Math.max(0.15, x))) : Math.min(1.6, Math.abs(s.slide) * 3)), want = Math.sign(e) * Math.min(most, Math.sqrt(1.3 * swerve * x), x * 1.8), a = Math.min(swerve, Math.max(-swerve, (want - s.slide) * 6)), j = swerve * 5 * dt;
  s.push += Math.min(j, Math.max(-j, a - s.push)); s.slide += s.push * dt; s.side += s.slide * dt;
}
const moving: Across = { side: 0, slide: 0, push: 0 }, REST: Across = { side: 0, slide: 0, push: 0 }, begun = new Float64Array(K + 3), known = new Map<number, Float64Array>();
/** Where it is after each step of the plan on the way to a lane; then a number that says after how many it has settled there, and how far it swings out beyond either end. */
function path(from: Across, goal: number, most: number, swerve: number, out: Float64Array): Float64Array {
  moving.side = out[0] = from.side; moving.slide = from.slide; moving.push = from.push; let m = 0, out0 = 0; const lo = Math.min(goal, from.side), hi = Math.max(goal, from.side);
  for (let i = 1; i <= K; i++) { for (let q = 0; q < SUB; q++) shift(moving, goal, most, swerve, DT / SUB); out[i] = moving.side; out0 = Math.max(out0, lo - moving.side, moving.side - hi); if (!m && Math.abs(goal - moving.side) < 0.3 && Math.abs(moving.slide) < 0.45) m = i; }
  out[K + 1] = m || K; out[K + 2] = out0; return out;
}

/** Changes of lanes from rest, by their width: roads have few, and so all who drive there share them. */
const changes = new Map<number, Map<number, Float64Array>>(); let many = 0;
function change(d: number, most: number, a: number): Float64Array {
  if (many > 3000) { changes.clear(); many = 0; } let all = changes.get(d); if (!all) changes.set(d, (all = new Map())); const key = most * 64 + a; let w = all.get(key); if (!w) { all.set(key, (w = path(REST, d, most, a / 5, new Float64Array(K + 3)))); many++; } return w;
}
/**
 * Where a stretch of the plan begins and then ends: metres, m/s; the speed and the braking (m/s2) of its first moment; how much it dares; and 1 for new ideas, less while finishing what he began, so that a hair's breadth does
 * not make him change his mind half way. In a list, because a number that is kept outside of a function is made anew each time it is written, and these are written half a million times a second.
 */
const Q = new Float64Array(6), S = 0, V = 1, EARLY = 2, WORST = 3, RISK = 4, CARE = 5;
const G = new Float64Array(32), Y = new Float64Array(32), U = new Float64Array(32), A = new Float64Array(32), TO = new Float64Array(32), C = new Float64Array(32), /** Whoever catches a slower one queues up behind him: from where, how fast. */ LG = new Float64Array(32), LU = new Float64Array(32); let N = 0;
/** Where each of them is in the middle of each step, and how fast: his own way, or in the queue behind whom he has caught up with. */
const AT = new Float64Array((K + 1) * 32), SP = new Float64Array((K + 1) * 32);
/** Who can be in the way at all of somebody who goes from one lane to another, or stays in it: the first number of a list says how many. One more list holds everybody. `NEAR`: by so much a car may swing past its lane. */
const LISTS = LANES * LANES, WHO = new Uint8Array((LISTS + 1) * 33), NEAR = 0.5;
function sort(lanes: readonly number[], L: number): void {
  for (let k = 1; k <= K; k++) { const tm = k * DT - DT * 0.5; for (let j = 0; j < N; j++) { const own = G[j] + U[j] * tm, held = LG[j] + LU[j] * tm, free = own < held; AT[k * 32 + j] = free ? own : held; SP[k * 32 + j] = free ? U[j] : LU[j]; } }
  for (let a = 0; a < L; a++) for (let b = a; b < L; b++) {
    const lo = Math.min(lanes[a], lanes[b]) - NEAR, hi = Math.max(lanes[a], lanes[b]) + NEAR, o = (a * LANES + b) * 33, q = (b * LANES + a) * 33; let n = 0;
    for (let j = 0; j < N; j++) { const c = C[j]; if ((Y[j] > lo - c && Y[j] < hi + c) || (TO[j] > lo - c && TO[j] < hi + c)) WHO[o + ++n] = j; } WHO[o] = n; if (q !== o) WHO.copyWithin(q, o, o + n + 1);
  }
  const all = LISTS * 33; WHO[all] = N; for (let j = 0; j < N; j++) WHO[all + 1 + j] = j;
}
/** Drives along one stretch of the plan, in a lane or on the `way` from one (`base`) to another: `acc` is what he does with the pedals, and he brakes for whoever is in front. False when that would end in somebody. */
function run(me: Self, k0: number, steps: number, lane: number, way: Float64Array | null, base: number, dir: number, acc: number, list: number): boolean {
  Q[RISK] = 0; let s = Q[S], v = Q[V], y0 = way ? base + dir * way[0] : lane; const care = Q[CARE], late = me.late * care, from = list * 33 + 1, to = from + WHO[from - 1];
  for (let i = 1; i <= steps; i++) {
    const k = k0 + i, o = k * 32, t = k * DT, y = way ? base + dir * way[i] : lane, strong = me.brake(v), lo = Math.min(y, y0), hi = Math.max(y, y0); if (way && Math.abs(y) > me.edge && Math.abs(y) > Math.abs(y0)) return false; y0 = y;
    let top = Math.min(acc > 50 ? v + me.gain(v) * DT : acc < -50 ? v - strong * 0.85 * DT : v + acc * DT, me.limit(s)); const sm = s + v * DT * 0.5;
    for (let w = from; w < to; w++) {
      const j = WHO[w], at = AT[o + j] - sm, long = A[j]; if (at > v * 5 + 60) continue; // bumper to bumper in the middle of this step
      const c = C[j] - (1 - care) * me.room * 0.7, turn = TO[j] !== Y[j];
      if (!((Y[j] > lo - c && Y[j] < hi + c && !(turn && t > 3)) || (turn && TO[j] > lo - c && TO[j] < hi + c))) continue;
      const u = SP[o + j];
      if (at > 0) { if (v > u) { if (at < 1 + 1.5 * care + (v - u) * late) return false; const left = at / (v - u); if (left < 2.6) Q[RISK] += (2.6 - left) * DT * 9; } else if (at < 2) return false; if (at < me.keep + v * 0.12 && u < top) top = u; }
      else if (at > long) { if (k > 1 || way) return false; }
      else if (way) { const behind = long - at; if (behind < 1 + 2 * care + Math.max(0, v - u) * 0.06 * care || (u > v + 4 && behind / (u - v) < 3)) return false; } // coming up fast; one at his own pace will let him in
    }
    const was = v; v = v > top ? Math.max(top, v - strong * DT) : top; s += ((was + v) / 2) * DT; if (k === 1) { Q[EARLY] = v; Q[WORST] = Math.max(0, (was - v) / DT); }
  }
  Q[S] = s; Q[V] = v; return true;
}

/** Looks ten seconds ahead: where everybody will be then, which lane opens when, and which way through gets furthest. Lifting early to arrive with the gap is part of it. */
export function thread(me: Self, all: readonly Other[], n = all.length): Way {
  N = Math.min(32, n); for (let j = 0; j < N; j++) { const o = all[j]; G[j] = o.gap; Y[j] = o.side; TO[j] = Math.abs(o.to - o.side) > 0.5 ? o.to : o.side; U[j] = o.v; A[j] = -2 * o.size; C[j] = me.half + o.half + me.room; LG[j] = 1e9; LU[j] = 0; }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (i !== j && G[i] > G[j] && U[i] < U[j] && Math.abs(TO[i] - TO[j]) < 1.4) { const g = Math.max(G[j], G[i] - all[i].size * 2 - 3 - U[i] * 0.95); if (g < LG[j]) { LG[j] = g; LU[j] = U[i]; } }
  const L = Math.min(LANES, me.lanes.length), lanes = me.lanes; sort(lanes, L); best.fill(NEVER); known.clear(); let here = 0; for (let j = 1; j < L; j++) if (Math.abs(lanes[j] - me.side) < Math.abs(lanes[here] - me.side)) here = j;
  // A change of lanes from rest, for its width and speed: worked out once.
  const move = (d: number, v: number, s: number): Float64Array => { const c = Math.min(11, Math.max(2, Math.round(v / 7))), a = Math.max(1, Math.floor(me.swerve(v, s) * 5)), key = (Math.round(d * 50) * 16 + c) * 64 + a; let w = known.get(key); if (!w) known.set(key, (w = change(d, me.most(c * 7), a))); return w; };
  let end = NEVER, goal = here, v1 = me.v, slow = 0, pedal = 0;
  const keep = (k: number, j: number, cost: number, f: number, p1: number): void => {
    let u = Q[V]; if (k >= K) for (let i = 0; i < N; i++) { const at = G[i] + U[i] * K * DT - Q[S]; if (at > -3 && at < 150 && Math.abs(TO[i] - lanes[j]) < C[i]) u = Math.min(u, U[i] + Math.sqrt(8 * Math.max(0, at - 5))); }
    const value = Q[S] + u * LONG - cost - Q[RISK]; if (k >= K) { if (value > end) { end = value; goal = f; v1 = Q[EARLY]; slow = Q[WORST]; pedal = p1; } return; }
    const c = (k * LANES + j) * BINS + bin(Q[V]); if (value > best[c]) { best[c] = value; sAt[c] = Q[S]; vAt[c] = Q[V]; first[c] = f; foot[c] = p1; v1At[c] = Q[EARLY]; slowAt[c] = Q[WORST]; }
  };
  // Where he can go from where he is now; finishing what he began is worth more than a new idea. Staying is worth nothing extra: he would put off every change for ever, a moment at a time.
  const settled = Math.abs(lanes[here] - me.side) < 0.35 && Math.abs(me.slide) < 0.4, going = settled && me.lane === here ? -1 : me.lane, habit = Math.min(6, 0.6 * me.gain(me.v) * DT * (K * DT + LONG));
  for (let j = 0; j < L; j++) {
    const stay = j === here && settled, d = Math.abs(lanes[j] - me.side), way = stay ? null : path(me, lanes[j], me.most(me.v), me.swerve(me.v, 0), begun), m = way ? way[K + 1] : 1;
    for (let p = 0; p < 5; p++) { Q[S] = 0; Q[V] = me.v; Q[CARE] = j === me.lane && !stay ? 0.25 : 1; if (run(me, 0, m, lanes[j], way, 0, 1, PEDAL[p], stay ? j * LANES + j : LISTS)) keep(m, j, (stay ? (p ? Math.min(24, me.wait * 8) : 0) : 5 + d * 1.6) - (j === going ? 14 : 0) - (p === me.pedal ? habit : 0) + FEET[p], j, p); }
  }
  Q[CARE] = 1; for (let k = 1; k < K; k++) for (let j = 0; j < L; j++) for (let q = 0; q < BINS; q++) {
    const c = (k * LANES + j) * BINS + q; if (best[c] <= NEVER) continue; const s = sAt[c], v = vAt[c], cost = s + v * LONG - best[c], f = first[c], p1 = foot[c], e1 = v1At[c], w1 = slowAt[c];
    for (let p = 0; p < 4; p++) { Q[S] = s; Q[V] = v; if (run(me, k, 1, lanes[j], null, 0, 1, PEDAL[p], j * LANES + j)) { Q[EARLY] = e1; Q[WORST] = w1; keep(k + 1, j, cost + p * 0.5, f, p1); } }
    for (let x = 0; x < L; x++) {
      if (x === j) continue; const d = lanes[x] - lanes[j], way = move(Math.abs(d), v, s), m = Math.min(K - k, way[K + 1]), list = way[K + 2] < NEAR ? j * LANES + x : LISTS; if (m < 2) continue;
      for (let p = 0; p < 4; p += p ? 2 : 1) { Q[S] = s; Q[V] = v; if (run(me, k, m, lanes[x], way, lanes[j], Math.sign(d), PEDAL[p], list)) { Q[EARLY] = e1; Q[WORST] = w1; keep(k + m, x, cost + 5 + Math.abs(d) * 1.6 + p * 0.5, f, p1); } }
    }
  }
  if (end > NEVER) return { goal: lanes[goal], lane: goal, pedal, v: v1, slow, stuck: false };
  // Nothing goes through: the way that works longest, and hard on the brakes.
  let late = -1, f = here; for (let k = K - 1; k > 0 && late < 0; k--) for (let c = k * LANES * BINS; c < (k * LANES + L) * BINS; c++) if (best[c] > NEVER) { late = k; f = first[c]; break; }
  const hard = me.brake(me.v) * 1.3, go = late > 2 ? f : me.lane >= 0 && me.lane < L ? me.lane : here; return { goal: lanes[go], lane: go, pedal: 3, v: Math.max(0, me.v - hard * DT), slow: hard, stuck: true };
}

// Into the boot of a car and out of it. RoboMoCap SM31 (somebody bends over a table twice, both hands at something on it): standing with it in the arms, over the edge, down and in, let go, up again; and the other way round. The thing itself, and how far in it goes, is the engine's (people/loading.ts).
import { Take, track } from './take.mjs';
/** Pictures of the source at [second here, second there]..., evenly in between, corners rounded. */
const clocked = (t, keys) => { const last = keys[keys.length - 1][0], at = track(keys), src = Array.from({ length: Math.round(last * 30) + 1 }, (_, i) => at(i / 30)), soft = src.map((_, i) => { let s = 0, w = 0; for (let k = -6; k <= 6; k++) { const j = Math.max(0, Math.min(src.length - 1, i + k)), g = Math.exp(-(k * k) / 9); s += src[j] * g; w += g; } return s / w; }); return t.clock(soft); };
const deeper = (t, keys) => { const by = track(keys); return t.each((i, s) => t.bend(by(s), 0, 0)); };
/** With it in his arms: bends over the edge, puts it down, pushes it in, lets go and stands up. It lies at 1.35 s, and is where it belongs at 2.1. */
export function boot_in() { const t = Take.open('new/h1_pack_table'), down = clocked(t, [[0, 3.45], [0.35, 3.85], [1.3, 4.5], [2.3, 5.1]]), up = clocked(t, [[0, 0], [0.35, 0.12], [1.2, 0.95], [1.5, 1.2]]); return deeper(down.join(up, 6), [[0, 0], [0.4, 0], [1.2, 7], [2.1, 12], [2.7, 0], [99, 0]]); }
/** Bends down to it, draws it towards him, lifts it over the edge and stands there with it in his arms. He has it at 1.0 s, and it is at the edge at 1.45. */
export function boot_out() { const t = Take.open('new/h1_pack_table'); return deeper(clocked(t, [[0, 1.35], [0.3, 1.6], [0.95, 2.28], [1.45, 2.5], [2.3, 3.2], [2.7, 3.5]]), [[0, 0], [0.3, 0], [0.95, 12], [1.45, 7], [2.0, 0], [99, 0]]); }

import type { Person } from '../person.ts';
import type { Move } from './kinds.ts';

/** Is one of the recordings or gestures of a movement at work on somebody just now? */
export function plays(m: Move, p: Person): boolean {
  const names = new Set([m.m, m.f, ...(m.then ?? []), ...(m.ways ?? []).flat(), ...((m as { enters?: string[][] }).enters ?? []).flat(), m.duet?.m, m.duet?.f].filter(Boolean)), b = p.body as any; for (const la of [...b.base, ...b.uppers]) if (names.has(la.clip.name)) return true;
  if (m.keys && (b.workers ?? []).some((w: any) => w.keys?.seconds === m.keys!.seconds && w.keys?.round === m.keys!.round)) return true; return (!!m.stance && !!b.stance) || (!!m.gait && names.has(b.gait.style?.clip.name) && p.speed > 0.05);
}

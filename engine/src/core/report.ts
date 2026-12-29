import { gamepads } from '../input/controls.ts';
import type { Session } from './session.ts';
import { pageScreen } from './loading.ts';

/** The graphics card has left the page: after sleep, with a new driver, or because its memory was full. */
export class CardGone extends Error {}
/** It is still there, and has no room for something the picture needs. */
export class CardFull extends Error {}
/** Was it for want of room on the card? Whoever is refused a card at all gets the browser's own error. */
export const crowded = (e: unknown): boolean => e instanceof CardFull || /OutOfMemory|OUT_OF_\w*MEMORY/.test(String((e as Error | null)?.message ?? e));

/**
 * What somebody needs to find out why a game did what it did: the error, the build, the run and how to get there again, the machine. For the screen of a game that cannot go on, and
 * for testers. It names nobody and says nothing about where the page came from. `session` is null if things went wrong before there was one.
 */
export function report(session: Session | null, error?: unknown): string {
  /** Where the page lies stands in every line of a stack, and with a file on somebody's disk his name: the place in it is all that counts. A folder may have a bracket in its name; a helper made of an address has its whole text in there. */
  const nowhere = (t: string): string => t.trim().replace(/\bdata:\S*(?=:\d+:\d+\)?(?:\s|$))/g, 'page').replace(/(?:blob:)?\b[a-z][a-z-]+:\/\/(?:\S*?(?=(?::\d+){1,2}(?:[\s),]|$))|\S*[^\s),.;:])/gi, 'page');
  const lines: string[] = [], page = pageScreen(), title = session?.spec.title ?? document.title, run = session?.run as any;
  if (error !== undefined) { const e = error as { message?: string; stack?: string }, stack = String(e?.stack ?? '').split('\n').filter((l) => /^\s*at |@/.test(l)).slice(0, 5).map((l) => `  ${nowhere(l)}`); lines.push(`${title}: ${nowhere(String(e?.message ?? error))}`, ...stack); } else lines.push(title);
  if (page?.build) lines.push(`build ${page.build}`);
  if (session && run) {
    const names: string[] = run.round ? [...run.seats, ...run.round.players].map((p: { name: string }) => p.name).filter(Boolean).sort((a, b) => b.length - a.length) : [], last = (run.journal as [number, string][]).slice(-3).map(([t, w]) => `${t.toFixed(1)} ${names.reduce((all, name) => all.split(name).join('somebody'), w)}`).join(' | '); // of those who play over the net, too
    lines.push(`seed ${run.seed}, ${run.demo ? 'the title' : `try ${session.tries}`}${session.checkpoint ? `, from "${session.checkpoint.name}"` : ''}, ${run.time.toFixed(1)} s into the run`, ...(session.choices.words ? [`chosen: ${session.choices.words}`] : []), ...(session.dev.words ? [`changed by hand: ${session.dev.words}`] : []), ...(last ? [`last: ${last}`] : []));
  }
  const pads = Array.from(gamepads()).flatMap((p) => (p ? [p.id.replace(/\s*\(.*$/, '')] : []));
  lines.push([page?.facts().at(-1) ?? navigator.userAgent, pads.length ? `controller ${pads.join(' and ')}` : 'no controller'].join(', '));
  if (session) {
    const { engine } = session, card = ((engine.device as any).adapterInfo ?? (engine.device as any).info ?? {}) as { vendor?: string; architecture?: string; description?: string }, busy = Object.values(engine.gpu.timings ?? {}).reduce((a: number, b) => a + (typeof b === 'number' ? b : 0), 0);
    lines.push([[card.vendor, card.architecture || card.description].filter(Boolean).join(' ') || 'unknown graphics card', engine.low ? 'low' : 'high', ...(session.cpuMs ? [`processor ${session.cpuMs.toFixed(0)} ms`] : []), ...(busy ? [`card ${busy.toFixed(0)} ms`] : [])].join(', '));
  }
  return lines.join('\n');
}

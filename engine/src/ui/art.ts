import { show, tongue, width } from '../core/tongue.ts';
import { type Face, lacks } from './lettering.ts';
import { letters } from './network.ts';
import type { Placed } from '../contract.ts';
import type { Style } from './style.ts';

/** The hands a title card is written in: its name, and its lines. */
const HANDS: Record<Style, readonly Face[]> = { tape: ['hand'], evidence: ['typewriter'], race: ['race'], film: ['film'], station: ['broadcast'], network: ['network'] };
/** For the style sheet: one letter that this hand lacks, and the device's own font writes the whole card, or a word would be in two kinds of letters. */
export const plain = (style: Style, text: string): string => (HANDS[style].some((f) => lacks(f, text)) ? ' plain' : '');

/** What stands on a title or on the results: title, second line and lines already in the player's language. */
export interface Card { title: string; sub: string; lines: readonly string[]; /** Makes a line ready for the page, with the pictures of the buttons it names. Left out: as it is. */ say?(line: string): string; /** Only on results. */ won?: boolean; /** Nobody has lost: the time was up. */ timed?: boolean; date: string; machine: string; station: string; /** The network's, if the game named one. */ letters: string; /** Only on results of a game that counts. */ score?: Tally; /** Only on results: everybody who has played, best first. What they have reached together stands below, unless each has a score of his own. */ players?: readonly Placed[] }
/** The score of a run, and the best one before it, as they are written. `fresh`: that one is beaten now. */
export interface Tally { now: string; best: string | null; fresh: boolean }
/** A first score has nothing to be compared with, so it is no record yet. */
export const tally = (now: number, best: number | null): Tally => { const text = (n: number): string => String(Math.round(n * 100) / 100); return { now: text(now), best: best === null ? null : text(best), fresh: best !== null && now > best }; };

/** A word of the engine's own on it, in the player's language. */
const own = (t: string): string => escape(show('engine', t));
export const escape = (t: string): string => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const hash = (t: string): number => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.codePointAt(0)!, 16777619); return h >>> 0; };
const when = (d: string): { short: string; clock: string; year: string } => { const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d:\d\d)/.exec(d); return m ? { short: tongue.day(+m[1], +m[2], +m[3]), clock: m[4], year: m[1] } : { short: '', clock: '', year: '' }; };
/** A long title takes two rows, broken where it reads best. */
export function twoRows(t: string, from: number): string[] {
  if (width(t) <= from) return [t];
  const w = tongue.words(t), row = (a: number, b: number): string => w.slice(a, b).map((x, i, l) => x.t + (i < l.length - 1 ? x.gap : '')).join(''); let best = 0, score = Infinity;
  for (let i = 1; i < w.length; i++) { const s = Math.abs(width(row(0, i)) - width(row(i, w.length))) - (/[,:;-]$/.test(w[i - 1].t) ? 6 : 0); if (s < score) { score = s; best = i; } }
  return best ? [row(0, best), row(best, w.length)] : [t];
}
const CASSETTE: Record<string, string> = { hi8: '8 mm video cassette', vhs: 'VHS cassette', dashcam: 'VHS cassette', cctv: 'VHS cassette, time-lapse', onboard: 'VHS cassette', betacam: '1/2 inch video cassette', film16: '16 mm film, 1 reel', film16color: '16 mm film, 1 reel' };

/** Everybody who has played, each in his colour: with his points where they count, else all in one line. */
const whoRows = (all: readonly Placed[]): string => { const counts = all.some((p) => p.score !== null), name = (p: Placed): string => `<b class="name" style="--who:${p.color}">${escape(show('who', p.name))}</b>`; return counts ? all.map((p) => `<li class="player">${name(p)} <span>${p.score === null ? '' : escape(String(Math.round(p.score * 100) / 100))}</span></li>`).join('') : `<li class="player">${all.map(name).join(' ')}</li>`; };

/** The programme's own lettering for a title or an ending. Everything is text, so it stays sharp on any screen. */
export function art(style: Style, c: Card): string {
  const over = c.won !== undefined, d = when(c.date), rows = (from: number): string => twoRows(c.title, from).map((r) => `<span class="row" data-t="${escape(r)}">${escape(r)}</span>`).join(''), t = c.score, count = !t ? '' : `<li class="score"><span>${own('Score')}</span> <b>${escape(tongue.figure(t.now))}</b></li>${t.fresh ? `<li class="new">${style === 'race' ? '<b lang="ja">新記録</b> ' : ''}<span>${own('New best')}</span></li>` : t.best !== null ? `<li class="best"><span>${own('Best')}</span> <b>${escape(tongue.figure(t.best))}</b></li>` : ''}`,
    lines = c.lines.map((l) => `<li>${(c.say ?? escape)(l)}</li>`).join('') + (c.players ? whoRows(c.players) : '') + (c.players?.every((p) => p.score !== null) ? '' : count), list = lines ? `<ul>${lines}</ul>` : '', sub = c.sub ? `<p>${escape(c.sub)}</p>` : '', small = c.machine === 'hi8', look = plain(style, [c.title, c.sub, ...c.lines, own('New best'), ...(c.players ?? []).map((p) => show('who', p.name))].join(' '));
  switch (style) {
    case 'tape': return `<div class="art tape${look}"><div class="paper"><header><b>${small ? 'Hi8' : 'T-120'}</b><span>${small ? 'P6-120 MP' : own('High grade')}</span></header><small>${escape(tongue.say('engine.tape.title') ?? 'Title') /* and not the button that leads to the title screen, which has the same word in English */}</small><h1>${rows(13)}</h1>${over ? list : sub}<footer><span>${own('Date')}</span><i>${d.short}</i><span>${own('Speed')}</span><u></u><b>SP</b><u></u><b>LP</b></footer></div></div>`;
    case 'evidence': return `<div class="art evidence${look}"><div class="paper"><header>${own('Evidence')}</header><dl><div><dt>${own('Case no.')}</dt><dd>${d.year.slice(2)}-${String(hash(c.date) % 90000 + 10000)}</dd></div><div><dt>${own('Date')}</dt><dd>${d.short}</dd></div><div><dt>${own('Time')}</dt><dd>${d.clock}</dd></div></dl><h1>${rows(16)}</h1>${over ? list : sub}<footer><span>${own('Item')}</span><i>${own(CASSETTE[c.machine] ?? 'Video cassette')}</i></footer>${over ? `<em class="${c.won ? 'won' : 'lost'}">${own(c.won ? 'Closed' : 'Unsolved')}</em>` : ''}</div></div>`;
    case 'race': return `<div class="art race${look}"><div class="group"><div class="tag"><b lang="ja">${over ? (c.won ? '勝利' : c.timed ? '終了' : '敗北') : '実録'}</b><span lang="ja">${over ? '結果発表' : '車載カメラ'}</span></div><h1>${rows(12)}</h1>${over ? list : sub}</div></div>`;
    case 'film': return `<div class="art film${look}"><h1>${rows(18)}</h1>${over ? list : sub}</div>`;
    case 'station': return `<div class="art station${look}"><div class="group"><div class="band"><h1>${rows(16)}</h1><canvas class="sign" width="360" height="360" data-channel="${escape(c.station)}"></canvas></div>${over ? list : sub}</div></div>`;
    case 'network': { const [net, more] = c.letters ? letters(c.letters) : over ? [own('SPORTS'), ''] : [own('LIVE'), own('SPORTS')]; return `<div class="art network${look}"><div class="group"><div class="net"><b>${c.letters ? escape(net) : net}</b><i>${over ? own('Final') : more === 'SPORTS' ? own(more) : c.letters ? escape(more) : more}</i></div><div class="band"><h1>${rows(14)}</h1></div>${over ? list : sub}</div></div>`; }
  }
}
/** What an ending is called when the game gives it no name. Where one only gets as far as one can, nobody has lost when the time is up. */
export const endingOf = (style: Style, r: { won: boolean; timed?: boolean }): string => (r.timed && !r.won && style !== 'film' ? 'Time is up' : ENDING[style][r.won ? 0 : 1]);
export const ENDING: Record<Style, [won: string, lost: string]> = { tape: ['Made it', 'The tape ends here'], evidence: ['Case closed', 'End of recording'], race: ['Winner', 'Retired'], film: ['The End', 'The End'], station: ['That was the news', 'We lost the picture'], network: ['Winner', 'Out of the race'] };

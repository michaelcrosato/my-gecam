import { letters } from './network.ts';
import type { Placed } from '../contract.ts';
import type { Style } from './style.ts';

/** What stands on a title or on the results. */
export interface Card { title: string; sub: string; lines: readonly string[]; /** Only on results. */ won?: boolean; date: string; machine: string; station: string; /** The network's, if the game named one. */ letters: string; /** Only on results of a game that counts. */ score?: Tally; /** Only on results: everybody who has played, best first. */ players?: readonly Placed[] }
/** The score of a run, and the best one before it, as they are written. `fresh`: that one is beaten now. */
export interface Tally { now: string; best: string | null; fresh: boolean }
/** A first score has nothing to be compared with, so it is no record yet. */
export const tally = (now: number, best: number | null): Tally => { const text = (n: number): string => String(Math.round(n * 100) / 100); return { now: text(now), best: best === null ? null : text(best), fresh: best !== null && now > best }; };

export const escape = (t: string): string => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const hash = (t: string): number => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.codePointAt(0)!, 16777619); return h >>> 0; };
const when = (d: string): { short: string; clock: string; year: string } => { const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d:\d\d)/.exec(d); return m ? { short: `${m[2]}/${m[3]}/${m[1].slice(2)}`, clock: m[4], year: m[1] } : { short: '', clock: '', year: '' }; };
/** A long title takes two rows, broken where it reads best. */
export function twoRows(t: string, from: number): string[] {
  if (t.length <= from) return [t];
  const w = t.split(' '); let best = 0, score = Infinity;
  for (let i = 1; i < w.length; i++) { const a = w.slice(0, i).join(' ').length, b = w.slice(i).join(' ').length, s = Math.abs(a - b) - (/[,:;-]$/.test(w[i - 1]) ? 6 : 0); if (s < score) { score = s; best = i; } }
  return best ? [w.slice(0, best).join(' '), w.slice(best).join(' ')] : [t];
}
const CASSETTE: Record<string, string> = { hi8: '8 mm video cassette', vhs: 'VHS cassette', dashcam: 'VHS cassette', cctv: 'VHS cassette, time-lapse', onboard: 'VHS cassette', betacam: '1/2 inch video cassette', film16: '16 mm film, 1 reel', film16color: '16 mm film, 1 reel' };

/** Everybody who has played, each in his colour: with his points where they count, else all in one line. */
const whoRows = (all: readonly Placed[]): string => { const counts = all.some((p) => p.score !== null), name = (p: Placed): string => `<b class="name" style="--who:${p.color}">${escape(p.name)}</b>`; return counts ? all.map((p) => `<li class="player">${name(p)} <span>${p.score === null ? '' : escape(String(Math.round(p.score * 100) / 100))}</span></li>`).join('') : `<li class="player">${all.map(name).join(' ')}</li>`; };

/** The programme's own lettering for a title or an ending. Everything is text, so it stays sharp on any screen. */
export function art(style: Style, c: Card): string {
  const over = c.won !== undefined, d = when(c.date), rows = (from: number): string => twoRows(c.title, from).map((r) => `<span class="row" data-t="${escape(r)}">${escape(r)}</span>`).join(''), t = c.score, count = !t ? '' : `<li class="score"><span>Score</span> <b>${escape(t.now)}</b></li>${t.fresh ? `<li class="new">${style === 'race' ? '<b lang="ja">新記録</b> ' : ''}<span>New best</span></li>` : t.best !== null ? `<li class="best"><span>Best</span> <b>${escape(t.best)}</b></li>` : ''}`,
    lines = c.lines.slice(0, c.players ? 2 : 9).map((l) => `<li>${escape(l)}</li>`).join('') + (c.players ? whoRows(c.players) : count), list = lines ? `<ul>${lines}</ul>` : '', sub = c.sub ? `<p>${escape(c.sub)}</p>` : '', small = c.machine === 'hi8';
  switch (style) {
    case 'tape': return `<div class="art tape"><div class="paper"><header><b>${small ? 'Hi8' : 'T-120'}</b><span>${small ? 'P6-120 MP' : 'High grade'}</span></header><small>Title</small><h1>${rows(13)}</h1>${over ? list : sub}<footer><span>Date</span><i>${d.short}</i><span>Speed</span><u></u><b>SP</b><u></u><b>LP</b></footer></div></div>`;
    case 'evidence': return `<div class="art evidence"><div class="paper"><header>Evidence</header><dl><div><dt>Case no.</dt><dd>${d.year.slice(2)}-${String(hash(c.date) % 90000 + 10000)}</dd></div><div><dt>Date</dt><dd>${d.short}</dd></div><div><dt>Time</dt><dd>${d.clock}</dd></div></dl><h1>${rows(16)}</h1>${over ? list : sub}<footer><span>Item</span><i>${escape(CASSETTE[c.machine] ?? 'Video cassette')}</i></footer>${over ? `<em class="${c.won ? 'won' : 'lost'}">${c.won ? 'Closed' : 'Unsolved'}</em>` : ''}</div></div>`;
    case 'race': return `<div class="art race"><div class="group"><div class="tag"><b lang="ja">${over ? (c.won ? '勝利' : '敗北') : '実録'}</b><span lang="ja">${over ? '結果発表' : '車載カメラ'}</span></div><h1>${rows(12)}</h1>${over ? list : sub}</div></div>`;
    case 'film': return `<div class="art film"><h1>${rows(18)}</h1>${over ? list : sub}</div>`;
    case 'station': return `<div class="art station"><div class="group"><div class="band"><h1>${rows(16)}</h1><canvas class="sign" width="360" height="360" data-channel="${escape(c.station)}"></canvas></div>${over ? list : sub}</div></div>`;
    case 'network': { const [net, more] = c.letters ? letters(c.letters) : over ? ['SPORTS', ''] : ['LIVE', 'SPORTS']; return `<div class="art network"><div class="group"><div class="net"><b>${escape(net)}</b><i>${over ? 'Final' : escape(more)}</i></div><div class="band"><h1>${rows(14)}</h1></div>${over ? list : sub}</div></div>`; }
  }
}
/** What an ending is called when the game gives it no name. */
export const ENDING: Record<Style, [won: string, lost: string]> = { tape: ['Made it', 'The tape ends here'], evidence: ['Case closed', 'End of recording'], race: ['Winner', 'Retired'], film: ['The End', 'The End'], station: ['That was the news', 'We lost the picture'], network: ['Winner', 'Out of the race'] };

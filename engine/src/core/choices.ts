import type { GameSpec } from '../contract.ts';
import { fail, nearest } from './errors.ts';
import { bare, isFields, type Kept } from './store.ts';

/** Something a player may choose about this one game: what it is called, the answers by the word the game reads and by what they are called, the usual one, and what else there is to say. */
export type Choice = readonly [name: string, answers: Readonly<Record<string, string>>, usual: string, more?: {
  /** Counts at once, also in the middle of a run. Without it a run keeps to its end what it began with. */ live?: boolean;
  /** Counts in rounds of 52in1 and in challenges as well; in a round the page "This game" shows nothing else, and a change counts at once. Only for what gives nobody an edge: noises in writing, larger marks. */ always?: boolean;
  /** One line that explains it, while its row has the focus. */ hint?: string }];
/** A row of the page "This game". `later`: something else than what the run that is on goes by. */
export interface Row { readonly id: string; readonly label: string; readonly options: readonly { value: string; label: string }[]; readonly value: string; readonly usual: string; readonly live: boolean; readonly always: boolean; readonly hint?: string; readonly later: boolean }

const HOW = "write name: ['What it is', { answer: 'What it is called', ... }, 'the usual answer'], for example choices: { suspects: ['The people inside', { calm: 'Calm', real: 'As they come' }, 'real'] }; a fourth entry may be { live: true, always: true, hint: '...' }.";
/** One page has eight rows, and the last of them is "Back to normal". */
const MOST = 7;
/** Checks `choices` in game({...}). */
export function checkChoices(choices: unknown): void {
  if (choices === undefined) return; if (!isFields(choices)) fail('game', 'choices is no list of names and answers', HOW); const all = Object.entries(choices);
  if (all.length > MOST) fail('game', `there are ${all.length} choices, and a page has room for ${MOST}`, 'leave out what hardly anybody will change; numbers for whoever tries the game out belong into tune.');
  for (const [name, c] of all) {
    const bad = (what: string, how = HOW): never => fail('game', `choices: "${name}" ${what}`, how); if (!/^[a-z]\w*$/i.test(name)) bad('is no name the game could read', 'use letters and digits: g.choices.suspects.');
    if (!Array.isArray(c) || c.length < 3 || c.length > 4) return bad(`has ${Array.isArray(c) ? `${c.length} entries` : 'no list'} instead of three or four`); const [label, answers, usual, more] = c as unknown as Choice;
    if (typeof label !== 'string' || !label.trim() || label.length > 26) bad(`is called ${JSON.stringify(label)}: 1 to 26 letters fit in its row`); if (!isFields(answers)) return bad('has no answers'); const ids = Object.keys(answers);
    if (ids.length < 2 || ids.length > 6) bad(`has ${ids.length} answers: give 2 to 6`); for (const id of ids) if (typeof answers[id] !== 'string' || !answers[id].trim() || answers[id].length > 20) bad(`: its answer "${id}" is called ${JSON.stringify(answers[id])}: 1 to 20 letters fit in its row`);
    if (typeof usual !== 'string' || !ids.includes(usual)) { const [near] = nearest(String(usual), ids, 1); bad(`: the usual answer is ${JSON.stringify(usual)}`, `${near ? `did you mean "${near}"? ` : ''}It has: ${ids.join(', ')}.`); }
    if (more === undefined) continue; if (!isFields(more)) return bad('ends with something that is no { live, always, hint }'); for (const k of Object.keys(more)) if (!['live', 'always', 'hint'].includes(k)) bad(`does not know "${k}"`);
    for (const k of ['live', 'always'] as const) if (more[k] !== undefined && typeof more[k] !== 'boolean') bad(`: ${k} is ${JSON.stringify(more[k])}`); if (more.hint !== undefined && (typeof more.hint !== 'string' || !more.hint.trim() || more.hint.length > 110)) bad(`: its hint is ${JSON.stringify(more.hint)}: 1 to 110 letters in one line`);
  }
}

/**
 * What players choose about a game of its own: how hard it is, what helps them. It is kept from one visit to the next, and for all who play together at one device. A run goes to its end by what was
 * chosen when it began, unless the game takes a change at once (`live`). In rounds of 52in1, in challenges and in the scenes of the title the usual counts: there all have the same game. Only what helps somebody
 * to follow and decides nothing (`always`) is his own there as well. A round knows nothing from another day, for 52in1 gives it an empty store: what he wants he sets in the round itself, and it counts at once.
 */
export class Choices {
  private spec: Pick<GameSpec<any>, 'choices'>; private kept: Pick<Kept, 'read' | 'write'>;
  /** What was chosen, where it is not the usual; and what lies there that this build of the game does not know: it is another one's, and stays. */
  private values = bare<string>(); private odd = bare<unknown>(); private had = '';
  /** What the run that is on goes by, and whether a player's choice counts in it. */
  private fixed = bare<string>(); private open = false; private title = false; private round = false;

  constructor(spec: Pick<GameSpec<any>, 'choices'>, kept: Pick<Kept, 'read' | 'write'>) {
    this.spec = spec; this.kept = kept; this.reads();
  }
  /** From what is kept, for another page of this game may have changed it since. What was given from outside and is kept nowhere (`from`) stays as long as nobody has. */
  private reads(): void {
    const { values } = this.kept.read().value, text = JSON.stringify(values); if (!isFields(values) || text === this.had) return; this.had = text; this.values = bare(); this.odd = bare();
    for (const [id, v] of Object.entries(values)) if (!Object.hasOwn(this.all, id)) this.odd[id] = v; else if (typeof v === 'string' && Object.hasOwn(this.all[id]![1], v) && v !== this.all[id]![2]) this.values[id] = v; // an answer there is no more counts for nothing
  }
  private get all(): Readonly<Record<string, Choice>> { return this.spec.choices ?? {}; }
  private chosen(id: string): string { return this.values[id] ?? this.all[id]![2]; }

  /** Before `build`: this is what the run goes by. */
  begin(run: { demo: boolean; round: unknown; challenge: unknown; choices: Readonly<Record<string, string>> }): void {
    this.reads(); this.open = !run.demo && !run.round && run.challenge === null; this.title = run.demo; this.round = !!run.round; this.fixed = bare(Object.fromEntries(Object.entries(this.all).map(([id, c]) => [id, this.counts(c) ? this.chosen(id) : c[2]]))); run.choices = this.now;
  }
  /** Does it count in this run what a player has chosen there? */
  private counts(c: Choice): boolean { return this.open || (!this.title && !!c[3]?.always); }
  private atOnce(c: Choice): boolean { return !!c[3]?.live || (this.round && !!c[3]?.always); }
  /** `g.choices`: the answers as they count now. Wrong names are told. */
  readonly now: Readonly<Record<string, string>> = new Proxy({} as Record<string, string>, {
    get: (_, name) => {
      const { all } = this; if (typeof name === 'symbol' || (/^(toJSON|then|constructor|nodeType|position|is[A-Z]\w*)$/.test(name) && !Object.hasOwn(all, name))) return undefined; // what JavaScript asks of everything
      if (!Object.hasOwn(all, name)) { const near = nearest(name, Object.keys(all), 2); fail('g.choices', `there is no choice called "${name}"`, near.length ? `did you mean "${near.join('" or "')}"?` : `add it in game({ ... }): choices: { ${name}: ['What it is', { off: 'Off', on: 'On' }, 'off'] }.`); }
      return this.atOnce(all[name]!) && this.counts(all[name]!) ? this.chosen(name) : this.fixed[name] ?? all[name]![2];
    },
    has: (_, name) => typeof name === 'string' && Object.hasOwn(this.all, name), ownKeys: () => Object.keys(this.all), getOwnPropertyDescriptor: (_, name) => (Object.hasOwn(this.all, name) ? { enumerable: true, configurable: true, value: this.now[name as string] } : undefined),
    set: (_, name) => fail('g.choices', `"${String(name)}" cannot be set from the game`, 'it belongs to the player; keep what the game changes itself in your own state.'),
  });
  /** What sets this run apart from the usual game, for the best score: whoever has made it easier has a record of his own there. What counts at once is only a help and says nothing. '' where all is as usual. */
  get mark(): string { return Object.entries(this.all).filter(([id, c]) => !c[3]?.live && (this.fixed[id] ?? c[2]) !== c[2]).map(([id]) => `${id}=${this.fixed[id]}`).join(' '); }

  private get other(): [id: string, answer: string, usual: string][] { return Object.entries(this.all).flatMap(([id, c]) => (this.now[id] === c[2] ? [] : [[id, this.now[id]!, c[2]] as [string, string, string]])); }
  /** What the run goes by that is not the usual, for whoever makes the game: 'suspects hard (real)'. */
  get words(): string { return this.other.map(([id, now, usual]) => `${id} ${now} (${usual})`).join(', '); }
  /** The same as --choose takes it: 'suspects=hard'. */
  get flags(): string { return this.other.map(([id, now]) => `${id}=${now}`).join(','); }

  /** The rows of the page "This game"; in a round only those that count there. */
  get shown(): Row[] { return this.rows.filter((x) => !this.round || x.always); }
  /** All there is to choose. */
  get rows(): Row[] { this.reads(); return Object.entries(this.all).map(([id, [label, answers, usual, more]]) => ({ id, label, options: Object.entries(answers).map(([value, label]) => ({ value, label })), value: this.chosen(id), usual, live: this.atOnce(this.all[id]!), always: !!more?.always, ...(more?.hint ? { hint: more.hint } : {}), later: !this.atOnce(this.all[id]!) && this.counts(this.all[id]!) && this.chosen(id) !== this.fixed[id] })); }
  set(id: string, answer: string): void { this.reads(); if (!Object.hasOwn(this.all, id) || !Object.hasOwn(this.all[id]![1], answer)) this.from({ [id]: answer }); if (answer === this.all[id]![2]) delete this.values[id]; else this.values[id] = answer; this.keep(); }
  /** The usual answers again, wherever he sees one. */
  back(): void { for (const { id } of this.shown) delete this.values[id]; this.keep(); }
  private keep(): void { this.kept.write({ values: { ...this.odd, ...this.values } }); this.had = ''; }
  /** From outside: `--choose suspects=hard`. */
  from(values: Readonly<Record<string, string>>): void {
    const known = Object.keys(this.all); for (const [id, answer] of Object.entries(values)) {
      if (!Object.hasOwn(this.all, id)) { const near = nearest(id, known, 2); fail('--choose', `there is no choice called "${id}"`, near.length ? `did you mean ${near.join(' or ')}?` : known.length ? `there are: ${known.join(', ')}.` : 'this game has none: choices in game({ ... }), ./gecam help game.'); }
      const c = this.all[id]!, all = Object.keys(c[1]); if (!all.includes(answer)) { const [near] = nearest(answer, all, 1); fail('--choose', `${id} is "${answer}"`, `${near ? `did you mean "${near}"? ` : ''}It has: ${all.join(', ')}. For example --choose ${id}=${all.find((a) => a !== c[2])}`); } this.values[id] = answer;
    }
  }
}

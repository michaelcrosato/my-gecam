/**
 * Every word a player reads goes through `show` on its way to the screen. The English text itself is the key: games and engine write plain English, and here the line
 * it belongs to is found in the block `game-lines` of the page (tools/lib/lines.mjs writes it) and said in the player's language. In English every text comes back as
 * it is. Whatever is worked out from a text, such as how long it stays, its voice, its sound or the journal, is worked out from the English one before it gets here:
 * so a run is the same in every language. The rules are those of https://52in1.com/lib/hub/languages.md.
 */

/** Where a text stands. The same word may have a line for each place: "Light" the button, "Light" the reading. */
export type Kind =
  | 'goal' | 'tell' | 'tell_title' | 'banner' | 'caption' | 'caption_sub' | 'say' | 'who' | 'use' | 'ask' | 'answer' | 'note' | 'note_title' | 'gauge' | 'gauge_label' | 'checkpoint'
  | 'end_title' | 'end_line' | 'title' | 'subtitle' | 'help' | 'credits' | 'action' | 'write' | 'draw' | 'stamp' | 'race' | 'count' | 'choice' | 'choice_hint' | 'word' | 'engine' | 'dev';
/** A line: words with {blanks}, or one wording for each plural form, chosen by {count}. */
export type Forms = string | { readonly [form: string]: string };
export type Values = { readonly [blank: string]: string | number };
/** Which line a text is, and what stands in its blanks: figures, names, other lines. Or several lines in a row. Copies of a game send each other this and never a sentence. */
export type Found = (One | { list: readonly Piece[]; /** What stands between them, if it is no comma. */ by?: string }) & { /** All of it is in capitals, and the line is not. */ loud?: true };
type Piece = string | number | Found;
/** `worn`: with a capital in front or a full stop behind that the line itself does not have. */
interface One { id: string; values: { readonly [blank: string]: Piece }; worn?: 'capital' | 'stop' | 'both' }
/** What a text is looked up in: whole lines by their words, lines with blanks in them, names. */
interface Book { plain: Map<string, One[]>; open: { id: string; re: RegExp; names: string[]; fixed: number }[]; names: Map<string, string> }
interface Block { language?: unknown; lines?: { [id: string]: unknown }; max?: { [id: string]: number }; names?: unknown }

/** The plural forms there are, as Intl.PluralRules names them, and `zero` for exactly none. */
export const FORMS = ['zero', 'one', 'two', 'few', 'many', 'other'] as const;
/** Forms that mean one number in the languages games are written in. */
const ONLY: { readonly [form: string]: number } = { zero: 0, one: 1, two: 2 };
/** The test languages, made from the game's own lines when the address asks for one: accents and brackets, Chinese characters without spaces, Arabic letters from right to left. */
export const FAKES: readonly string[] = ['en-XA', 'zh-XC', 'ar-XB'];
const RTL = /^(ar|fa|ur|he|ps|sd|ug|yi|ckb|dv)\b/i, NUMBER = /^[+-]?\d+(?:\.\d+)?$/, /** Written by a game with toLocaleString(): 12,345. */ GROUPED = /^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/, CLOCK = /^(\d{1,2}):(\d\d) ?([AP]M)$/, BLANK = /\{(\w+)\}/g;
const own = (o: unknown, k: string): any => (o && typeof o === 'object' && Object.hasOwn(o, k) ? (o as any)[k] : undefined);
const escaped = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The engine writes {interact} where the list writes {key:interact}. */
const ours = (t: string): string => t.replace(/\{key:/g, '{');
const filled = (v: unknown): v is string => typeof v === 'string' && /\S/.test(v);
const usable = (v: unknown): v is Forms => filled(v) || (!!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length > 0 && Object.values(v).every(filled));
const tags = (t: string): string => t.replace(/\{[^{}]*\}/g, ' ');
/** Is this the code of a language? A browser throws at anything else: es_419, "my language". */
const spoken = (code: unknown): code is string => { try { return typeof code === 'string' && Intl.getCanonicalLocales(code).length === 1; } catch { return false; } };
/**
 * Could this stand in the place of that line? It has to be text and may have no {tag} the original does not have: a button nobody has, {key:ducken}, or a blank nobody fills would stop the
 * game where the original would not. One that was left out does no harm. A line that does not fit is as good as missing.
 */
const fits = (theirs: unknown, line: unknown): theirs is Forms => {
  if (!usable(theirs) || !usable(line)) return false; const all = (l: Forms): string => (typeof l === 'string' ? l : Object.values(l).join(' ')), had = new Set(all(line).match(/\{[^{}]*\}/g)), t = all(theirs);
  return (t.match(/\{[^{}]*\}/g) ?? []).every((x) => had.has(x)) && (!/[{}]/.test(tags(t)) || /[{}]/.test(tags(all(line))));
};
/** Capitals everywhere but in the names of buttons. */
const raised = (t: string, up: (p: string) => string = (p) => p.toUpperCase()): string => t.split(/(\{[^{}]*\})/).map((p, i) => (i % 2 ? p : up(p))).join('');
/**
 * Is there a word in it that somebody reads? What is measured in is one, KM/H as well as the m of 58 m: in other languages they write it otherwise. Not in numbers, clocks and the names of buttons, nor is a
 * letter by itself, an N between the gears.
 */
export const wordy = (t: string): boolean => (tags(t).match(/\p{L}{2,}/gu) ?? []).some((w) => !/^[ap]m$/i.test(w)) || /[\d}]\s?[mgsh](?![\p{L}\p{N}])/iu.test(t);
/** Whole letters, however many parts they are built of. */
export const letters = (t: string): string[] => [...(cutter ??= new Intl.Segmenter('en', { granularity: 'grapheme' })).segment(t)].map((s) => s.segment);
let cutter: Intl.Segmenter | null = null;
const BROAD = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff00-\uffef]/u;
/** How wide a line is, as `max` in the list counts it: whole letters, Chinese, Japanese and Korean ones twice, {tags} nothing. */
export const width = (t: string): number => letters(t.replace(/\{[^{}]*\}/g, '')).reduce((n, g) => n + (BROAD.test(g) ? 2 : 1), 0);
/** What a language is called in itself: Deutsch, 繁體中文. What only concerns its figures and the like, the end of `ar-u-nu-latn`, has no name, and asking for one throws. */
export const languageName = (code: string): string => { if (!spoken(code)) return code; const n = new Intl.DisplayNames([code], { type: 'language' }).of(new Intl.Locale(code).baseName) ?? code; return n.charAt(0).toLocaleUpperCase(code) + n.slice(1); };

export class Tongue {
  /** The language that is shown, and the one the game is written in. */
  lang = 'en';
  own = 'en';
  dir: 'ltr' | 'rtl' = 'ltr';
  /** The languages this page has, its own first. */
  languages: readonly string[] = ['en'];
  /** The address names a language: then the page around the game has the menu for it, and ours stays away. */
  asked = false;
  /** The tools want to know what is shown and stands in no line: `gecam play` and `gecam test` read it from `missing`, with the place in the code it came from. */
  watch = false;
  readonly missing = new Map<string, { kind: Kind; text: string; stack: string }>();
  /** And while they watch, which lines have been shown: `gecam test` names those that no run ever came to. */
  readonly met = new Set<string>();
  private meets(f: Found): void { if ('list' in f) { for (const p of f.list) if (typeof p === 'object') this.meets(p); } else { this.met.add(f.id); for (const p of Object.values(f.values)) if (typeof p === 'object') this.meets(p); } }
  private source: Block = {};
  private table: unknown = {};
  /** Names players have given themselves. */
  private readonly strangers = new Set<string>();
  /** The player reads the game's own language: nothing is looked up. */
  private same = true;
  /** The spelling of names in another alphabet, as the translation gives it. */
  private spelled: unknown = {};
  private book: Book = { plain: new Map(), open: [], names: new Map() };
  /** The same in capitals, made when somebody shouts for the first time. */
  private big: Book | null = null;
  /** Names by their capitals. */
  private called: Map<string, string> | null = null;
  /** Lines by their words with the blanks in them, for sentences made by `line`. */
  private forms = new Map<string, string>();
  private made = new Map<string, One>();
  private kept = new Map<string, string>();

  /** In a page: its own blocks, its address, what the player chose here before and what the browser speaks. */
  begin(): void {
    let saved: string | null = null; try { saved = localStorage.getItem(this.key); } catch { /* private window */ }
    this.start((id) => document.getElementById(id)?.textContent, new URLSearchParams(location.search).get('lang'), saved, navigator.languages ?? []);
    document.documentElement.lang = this.lang;
  }
  private get key(): string { return `lang:${location.pathname}`; }
  /** The player's choice in the title menu: kept, and the game begins again in it. */
  choose(lang: string): void { try { localStorage.setItem(this.key, lang); } catch { /* it cannot be kept */ } location.reload(); }

  /** Reads the two blocks and chooses the language: the address, the player's own choice, the browser's, the game's own. A block that is broken is as good as none. */
  start(read: (id: string) => string | null | undefined, asked: string | null, saved: string | null, browser: readonly string[]): void {
    const block = (id: string): any => { try { return JSON.parse(read(id) ?? 'null'); } catch { return null; } }, all = block('game-translations');
    this.source = block('game-lines') ?? {}; this.own = spoken(this.source.language) ? this.source.language : 'en'; this.asked = asked !== null;
    this.languages = [this.own, ...(all && typeof all === 'object' && !Array.isArray(all) ? Object.keys(all).filter((k) => { const l = own(all[k], 'lines'); return k !== this.own && spoken(k) && !!l && typeof l === 'object' && !Array.isArray(l); }) : [])];
    this.lang = asked && FAKES.includes(asked) ? asked : this.pick([asked, saved, ...browser]); this.dir = RTL.test(this.lang) ? 'rtl' : 'ltr'; this.same = this.lang === this.own; this.table = Object.fromEntries(Object.entries(own(own(all, this.lang), 'lines') ?? {}).filter(([id, l]) => fits(l, own(this.source.lines, id)))); this.spelled = own(own(all, this.lang), 'names');
    const { plain, open } = (this.book = { plain: new Map(), open: [], names: new Map((Array.isArray(this.source.names) ? this.source.names : []).filter((n) => typeof n === 'string').map((n) => [n, n])) } as Book); this.big = this.called = null; this.nameful = undefined; this.forms.clear(); this.made.clear(); this.kept.clear(); this.missing.clear();
    const lines = this.source.lines; if (!lines || typeof lines !== 'object') return;
    for (const [id, line] of Object.entries(lines)) if (usable(line)) for (const [form, t] of typeof line === 'string' ? [['', line]] : Object.entries(line)) {
      const text = ours(t), names = [...t.matchAll(BLANK)].map((m) => m[1]!), told = this.forms.has(t); if (!told) this.forms.set(t, id);
      if (!names.length) { const l = plain.get(text), one: One = { id, values: form in ONLY ? { count: ONLY[form]! } : {} }; if (l) l.push(one); else plain.set(text, [one]); continue; } // "One reel left" has no number in it and still counts
      if (told) continue;
      const parts = t.split(/\{\w+\}/).map(ours), fixed = tags(parts.join(' ')).replace(/\P{L}/gu, '').length, few = fixed < 2; // "{gap} m": before so little only a number can stand, or everything would be such a line
      if (!few || wordy(t)) open.push({ id, names, fixed, re: new RegExp(`^${parts.map((p, i) => escaped(p) + (i < names.length ? (few || names[i] === 'count' ? '([+-]?\\d[\\d.,]*)' : '(.+?)') : '')).join('')}$`, 's') });
    }
    open.sort((a, b) => b.fixed - a.fixed);
  }
  /** A code matches in full, then the same language in the same writing, then the same language: zh-TW takes zh-Hant before zh-Hans, es-MX takes es-419. */
  private pick(wants: readonly (string | null)[]): string {
    const parts = (c: string): (string | undefined)[] => { try { const l = new Intl.Locale(c).maximize(); return [l.language, l.script]; } catch { return []; } }, all = this.languages;
    for (const want of wants) if (want) { const [l, s] = parts(want), hit = all.find((a) => a.toLowerCase() === want.toLowerCase()) ?? all.find((a) => l && parts(a)[0] === l && parts(a)[1] === s) ?? all.find((a) => l && parts(a)[0] === l); if (hit) return hit; }
    return this.own;
  }

  /**
   * A sentence made of a line and what goes into its blanks. Gives it in English, and remembers what it is made of. `count` chooses between the forms. A name in braces
   * without a value is a button: 'Hold {interact} to lift {what}'.
   */
  line(text: Forms, values: Values = {}): string {
    const has = (k: string): boolean => Object.hasOwn(values, k), form = typeof text === 'string' ? text : pickForm(text, Number(values['count'] ?? NaN), this.own), said = form.replace(BLANK, (tag, k: string) => (has(k) ? String(values[k]) : tag));
    if (this.same && !this.watch) return said;
    const id = this.forms.get(form.replace(BLANK, (tag, k: string) => (has(k) ? tag : `{key:${k}}`))); if (!id) return said;
    this.made.delete(said); this.made.set(said, { id, values: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, typeof v === 'string' ? (this.piece(v, k) ?? v) : v])) }); if (this.made.size > 4000) this.made.delete(this.made.keys().next().value!);
    return said;
  }

  /** This text as the player reads it. */
  show(kind: Kind, text: string): string {
    if ((this.same && !this.watch) || this.byName(text, kind)) return text; // English in English: nothing to do, as in nearly every game
    const key = `${kind}|${text}`, had = this.kept.get(key); if (had !== undefined && (had !== text || !this.made.has(text))) return had; // looked for in vain once, and made by `line` since: look again
    let out = text;
    if (CLOCK.test(text)) out = this.value(text, this.lang);
    else if (wordy(text)) { const hit = this.find(kind, text); if (hit) { this.missing.delete(key); if (this.watch) this.meets(hit); if (!this.same) out = this.fill(hit); } else if (this.missing.size < 400) this.missing.set(key, { kind, text, stack: this.watch ? (new Error().stack ?? '') : '' }); } else if (!this.same && this.book.names.has(text.trim())) out = this.fill({ list: [text.trim()] }); // a single letter on a letter box: no word, and still a name of the list
    this.kept.set(key, out); if (this.kept.size > 3000) this.kept.delete(this.kept.keys().next().value!);
    return out;
  }
  /** Which line a finished English text is, and what stands in its blanks; null when it is none. */
  find(kind: Kind, text: string): Found | null {
    const t = text.trim(), hit = this.sentence(kind, t); if (hit || !SHOUTS.test(tags(t)) || t !== raised(t)) return hit;
    // A race board writes MOREAU, a game may shout the name of a place: the line is the one that reads so in small letters.
    const book = this.book, caps = <T>(l: Iterable<[string, T]>): Map<string, T> => { const m = new Map<string, T>(); for (const [k, v] of l) { const c = raised(k); if (!m.has(c) || c === k) m.set(c, v); } return m; };
    this.book = this.big ??= { plain: caps(book.plain), open: book.open.map((o) => ({ ...o, re: new RegExp(o.re.source, 'is') })), names: caps(book.names) }; try { const loud = this.sentence(kind, t); return loud && { ...loud, loud: true }; } finally { this.book = book; }
  }
  private sentence(kind: Kind, t: string): Found | null {
    const hit = this.match(kind, t); if (hit) return hit;
    // A piece that was made a sentence: "the left wing hit a tree" stands there as "The left wing hit a tree."
    const stop = /[^.]\.$/.test(t), low = t.charAt(0).toLowerCase() + t.slice(1), capital = low !== t, as = (inner: string, worn: 'stop' | 'both' | 'capital'): Found | null => { const m = this.match(kind, inner); return m && { ...m, worn }; };
    const worn = (stop && as(t.slice(0, -1), 'stop')) || (stop && capital && as(low.slice(0, -1), 'both')) || (capital && as(low, 'capital')); if (worn) return worn;
    const all = t.split(', '), names = all.map((n) => this.name(n)); if (all.every((n) => this.strangers.has(n))) return { list: all }; return this.row(kind, t) ?? (names.every((n) => n !== null) ? { list: names } : null) ?? this.seams(kind, t);
  }
  /**
   * Pieces with signs or a new row between them, "KITCHEN - HALL", two paragraphs of a letter, "RED 1 - 0 BLUE": each is a line, a name or a figure, and what stands between them stays as it is.
   * As a game puts them together with join(); words between them, "a map and a key", make a sentence that nobody can take apart.
   */
  private seams(kind: Kind, t: string): Found | null {
    const all = t.split(SEAMS); if (all.length < 2) return this.figured(kind, t); if (all.length > 401) return null;
    const list = all.map((p, i) => (i % 2 ? p : this.one(kind, p) ?? this.row(kind, p) ?? this.figured(kind, p))); return list.every((p) => p !== null) ? { list, by: '' } : null;
  }
  /** A line with figures before or behind it, "SIGN OF THE FOX 7"; or names and figures. */
  private figured(kind: Kind, t: string): Found | null {
    const m = /^((?:[^\p{L}\s]+\s+)*)(.*?)((?:\s+[^\p{L}\s]+)*)$/su.exec(t), line = m && (m[1] || m[3]) && !this.strangers.has(m[2]!) ? this.match(kind, m[2]!) : null; return line ? { list: [m![1]!, line, m![3]!].filter((p) => p !== ''), by: '' } : this.score(t);
  }
  /**
   * A name a player has given himself, ready for every text: it is shown as he wrote it. It is no line, though the game may have one for "Light" or "RED", and a brace in it is no button. Whoever
   * hands such names to a game passes them through here first.
   */
  /** Is this one of them? What reads like a line of the game as well, a button "Light" and a player called so, is the player where a name stands. `at`: a kind of text, or a blank. */
  private byName(t: string, at: string): boolean { return this.strangers.has(t) && (/^(?:who|tell_title)$|name|player|winner|other/i.test(at) || !this.book.plain.has(t)); }
  stranger(name: string): string { const safe = name.replace(/\{(?=\s*\w)/g, '{\u2060'); if (!this.strangers.has(safe)) { this.strangers.add(safe); this.kept.clear(); for (const [k, m] of this.missing) if (m.text === safe) this.missing.delete(k); } return safe; }
  /** A name, also in capitals where the list has it in small letters: one of several players is called HARDY in the middle of a sentence. */
  private name(t: string): Piece | null {
    if (this.byName(t, 'name')) return t; const n = this.book.names.get(t); if (n !== undefined || !SHOUTS.test(t) || t !== raised(t)) return n ?? null;
    const loud = (this.called ??= new Map([...this.book.names.keys()].map((k) => [raised(k), k]))).get(t); return loud === undefined ? null : { list: [loud], loud: true };
  }
  /** Names and figures and nothing else, "RED 1 - 0 BLUE": every name for itself, and what stands between them as it is. */
  private score(t: string): Found | null {
    const w = t.split(/(\s+)/), list: Piece[] = []; let some = false;
    for (let i = 0, j: number; i < w.length; i = j) {
      if (!wordy(w[j = i]!)) { list.push(w[j++]!); continue; } let hit: Piece | null = null;
      for (j = w.length; j > i; j -= 2) { const n = w.slice(i, j).join(''); hit = this.name(n) ?? this.book.plain.get(n)?.find((l) => l.id.startsWith('engine.color.')) ?? null; if (hit !== null) break; } // the longest that begins here
      if (hit === null) return null; list.push(hit); some = true;
    }
    return some ? { list, by: '' } : null;
  }
  /** Several lines with commas between them: "5 brought out alive, 2 dead" counts two things, and so it is two lines; "closet, front bedroom, landing" is two of three. As few pieces as there can be, each a line, a name or a figure. */
  private row(kind: Kind, t: string): Found | null {
    const parts = t.split(', '), n = parts.length, best: (Piece[] | null)[] = [[]]; if (n < 2) return null;
    if (n > 12) { const each = parts.map((p) => this.one(kind, p)); return each.every((p) => p !== null) && each.some((p) => typeof p === 'object') ? { list: each } : null; } // a long list: each entry for itself, or it would take too long
    for (let j = 1; j <= n; j++) { best[j] = null; for (let i = 0; i < j; i++) { const had = best[i], now = best[j]; if (!had || (now && now!.length <= had.length + 1)) continue; const p = this.one(kind, parts.slice(i, j).join(', ')); if (p !== null) best[j] = [...had, p]; } }
    const list = best[n]; return list && list.length > 1 && list.some((p) => typeof p === 'object') ? { list } : null;
  }
  private one(kind: Kind, t: string, blank = ''): Piece | null { return this.byName(t, blank) ? t : this.match(kind, t, blank) ?? (wordy(t) ? this.name(t) : t); }
  private match(kind: Kind, t: string, blank = ''): One | null {
    const made = this.made.get(t); if (made) return made; const { plain, open } = this.book, all = plain.get(t); if (all) return all.find((l) => l.id.startsWith(`${kind}.`)) ?? all.find((l) => l.id.startsWith(FITS[blank] ?? '-')) ?? all.find((l) => !l.id.startsWith('dev.')) ?? all[0]!; // "Light" in a blank for what a button does is the lamp, and not the setting between low and heavy; and what only the dev mode says has no translation. "From {place}" wants the words of the checkpoint, in the case that goes with it
    for (const o of open) { const m = o.re.exec(t), values = m?.slice(1).map((v, i) => this.piece(v, /^engine\.hud\.hold/.test(o.id) ? 'use' : o.names[i])); if (values?.every((v) => v !== null)) return { id: o.id, values: Object.fromEntries(o.names.map((n, i) => [n, values[i]!])) }; }
    return null;
  }
  /**
   * What may stand in a blank: a number, a clock; words that are a line of their own, or several of them; a name. Anything else means that the sentence was not made
   * from this line, or that a word is missing in the list: null, and it stays whole, in English, instead of coming out half and scrambled.
   */
  private piece(v: string, blank = ''): Piece | null {
    const names = v.split(', ').map((x) => this.name(x)); return this.one('word', v, blank) ?? this.row('word', v) ?? (names.every((n) => n !== null) ? { list: names } : null);
  }

  /** The words of a line in the player's language. A line that nobody has translated, or that is empty or no text, stays in the game's own. */
  fill(what: Found): string {
    if (what.loud) { const { loud, ...low } = what; return raised(this.fill(low as Found), (p) => this.upper(p)); }
    if ('list' in what) return what.list.map((w) => this.value(w, this.lang)).join(what.by ?? (/^zh\b/.test(this.lang) && what.list.some((w) => typeof w === 'object' && 'values' in w && Object.keys(w.values).length > 0) ? '\uff0c' /* \u3001 stands between things of one kind, and not between two statements */ : /^(?:zh|ja)\b/.test(this.lang) ? '\u3001' : /^(?:ar|fa|ur|ps|sd|ug|ckb)\b/.test(this.lang) ? '\u060c ' : ', ')); // no "and": the English has none
    const { id, values } = what, fake = FAKES.includes(this.lang), theirs = own(this.table, id), done = usable(theirs), lang = done ? this.lang : this.own, line = done ? theirs : own(this.source.lines, id); if (!usable(line)) return id;
    let t = typeof line === 'string' ? line : pickForm(line, Number(typeof values['count'] === 'string' ? values['count'].replace(/,/g, '') : values['count'] ?? 0), lang); if (fake) t = disguise(this.lang, t, own(this.source.max, id));
    const put = (tag: string, k: string, at?: number, from?: string): string => {
      if (!Object.hasOwn(values, k)) return tag; if (k === 'number') return done ? this.digits(String(values[k])) : String(values[k]); /* "No. {number}" counts nothing */ const v = this.value(values[k]!, lang);
      return k === 'what' && done && !/^(?:de|lb)\b/.test(lang) && typeof at === 'number' && /[:\uff1a][\s\u00a0\u202f]*$/.test(from!.slice(0, at)) && !/^\P{Ll}{2}/u.test(v) ? v.charAt(0).toLocaleLowerCase(lang) + v.slice(1) : v; /* "Left thumb: move", and not as on a button of its own */
    };
    t = this.dir === 'rtl' ? t.replace(FIGURES, (run) => { const v = run.replace(BLANK, put); return v === run ? run : `\u2068${v}\u2069`; }) : t.replace(BLANK, put); // set apart, so that a Latin name or a number cannot scramble the sentence round it
    if (what.worn) { if (what.worn !== 'stop') t = t.replace(/\p{L}/u, (c) => this.upper(c)); if (what.worn !== 'capital' && !/\p{Sentence_Terminal}$/u.test(t)) t += BROAD.test(t.at(-1) ?? '') ? '\u3002' : /^(?:hi|bn|mr|ne)\b/.test(this.lang) ? '\u0964' : '.'; }
    if (done) for (const [of, small] of CLINGS) if (of.test(this.lang)) t = t.replace(small, '$1\u00a0');
    return ours(!done && !fake && this.dir === 'rtl' && !RTL.test(this.own) ? `\u2068${t}\u2069` : t); // an English line in the middle of Arabic keeps its order
  }
  /** The text again that `find` was given, in the game's own language. Another copy has sent it as a line and what stands in its blanks; from here it goes on like any other the game says. */
  original(what: Found): string {
    const put = (p: Piece): string => (typeof p === 'object' ? this.original(p) : String(p)); let t: string;
    if ('list' in what) t = what.list.map(put).join(what.by ?? ', ');
    else {
      const { id, values, worn } = what, line = own(this.source.lines, id); if (!usable(line)) return id; t = ours((typeof line === 'string' ? line : pickForm(line, Number(values['count'] ?? 0), this.own)).replace(BLANK, (tag, k: string) => (Object.hasOwn(values, k) ? put(values[k]!) : tag)));
      if (worn && worn !== 'stop') t = t.charAt(0).toUpperCase() + t.slice(1); if (worn && worn !== 'capital') t += '.';
    }
    return what.loud ? raised(t) : t;
  }
  /** Whoever plays from another machine has a name that is in no list: with it in the book a sentence about him is found. */
  meet(names: readonly string[]): void { for (const n of names) if (n && !this.book.names.has(n)) this.book.names.set(n, n); this.big = this.called = null; this.kept.clear(); }
  /** A figure that stands by itself, a score, as this language writes it: Bengali has digits of its own, and two kinds of them on one card look careless. */
  figure(t: string): string { return this.same || !NUMBER.test(t) ? t : this.value(t, this.lang); }
  /** A day in short, as somebody writes it on a label: 02/09/96 where the games come from, 09.02.96 or 96/02/09 elsewhere. */
  day(year: number, month: number, day: number): string { const two = (n: number): string => String(n % 100).padStart(2, '0'); return /^en/.test(this.lang) ? `${two(month)}/${two(day)}/${two(year)}` : new Intl.DateTimeFormat(this.lang, { year: '2-digit', month: '2-digit', day: '2-digit', timeZone: 'UTC', calendar: 'gregory' }).format(Date.UTC(year, month - 1, day)); }
  /** In which order a day is written with figures alone: 'mdy' where the games come from, 'dmy' or 'ymd' elsewhere. */
  get order(): string { return /^en/.test(this.lang) ? 'mdy' : new Intl.DateTimeFormat(this.lang, { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC', calendar: 'gregory' }).formatToParts(0).map((p) => (/^(?:year|month|day)$/.test(p.type) ? p.type[0] : '')).join(''); }
  /** A share of a whole, 0 to 1, as this language writes it: 85%, 85 %. */
  percent(v: number): string { return this.same ? `${Math.round(v * 100)}%` : new Intl.NumberFormat(this.lang, { style: 'percent', maximumFractionDigits: 0 }).format(v); }
  /** A text of figures and signs, "+22%", in the digits of this language. */
  digits(t: string): string { if (this.same) return t; const ten = (this.ten[this.lang] ??= [...new Intl.NumberFormat(this.lang, { useGrouping: false }).format(9876543210)].reverse()); return ten[0] === '0' ? t : t.replace(/\d/g, (d) => ten[+d]!); }
  private readonly ten: Record<string, string[]> = {};
  /** What goes into a blank: another line, a number or a clock as the player writes it, or a name, spelled as the translation spells it. */
  private value(v: Piece, lang: string): string {
    if (typeof v === 'object') return this.fill(v); const t = String(v), clock = CLOCK.exec(t);
    if (NUMBER.test(t) && !/^[+-]?0\d/.test(t)) { const d = t.split('.')[1]?.length ?? 0; return `${t[0] === '+' ? '+' : ''}${new Intl.NumberFormat(lang, { useGrouping: 'min2', minimumFractionDigits: d, maximumFractionDigits: d }).format(Number(t))}`; } // 'min2': 12,345 but 1994
    if (clock) return new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(Date.UTC(2000, 0, 1, (+clock[1]! % 12) + (clock[3] === 'PM' ? 12 : 0), +clock[2]!)).replace(/\u202f/g, ' ');
    if (GROUPED.test(t)) { const d = t.split('.')[1]?.length ?? 0; return new Intl.NumberFormat(lang, { useGrouping: true, minimumFractionDigits: d, maximumFractionDigits: d, signDisplay: t[0] === '+' ? 'always' : 'auto' }).format(Number(t.replace(/,/g, ''))); }
    const name = own(this.spelled, t); return filled(name) && !/[{}]/.test(name) ? name : t;
  }

  /** The time of day as an American tape shows it, "4:35 PM"; on the screen every language shows its own. `minutes` since midnight. */
  clock(minutes: number): string { const m = ((Math.floor(minutes) % 1440) + 1440) % 1440, h = Math.floor(m / 60); return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; }
  /** Month (0 to 11) or day of the week (0 = Sunday) as a camera writes it into the picture: OCT, SUN. Test languages keep it short: a date is no place for brackets. */
  month(n: number, whole = false): string { return this.stamped({ month: whole ? 'long' : 'short' }, Date.UTC(2000, n, 1)); }
  weekday(n: number): string { return this.stamped({ weekday: 'short' }, Date.UTC(2000, 0, 2 + n)); }
  private stamped(o: Intl.DateTimeFormatOptions, at: number): string { const t = new Intl.DateTimeFormat(this.lang, { ...o, calendar: 'gregory', timeZone: 'UTC' }).format(at); return this.upper(this.lang === 'en-XA' ? accents(t) : t).replace(/[.\u0970]$/, ''); }

  /** The words in this part of the page run the player's way. Where the part stands is not for this to say: from left to right nothing is touched. */
  guide<T extends HTMLElement>(el: T): T { if (this.dir === 'rtl') el.dir = 'rtl'; return el; }
  /** Is it 16:35 there, and not 4:35 PM? */
  get day24(): boolean { return !this.same && !new Intl.DateTimeFormat(this.lang, { hour: 'numeric' }).resolvedOptions().hour12; }
  /** What the engine puts together itself, by the id of the line: `{place}.` where English has 1ST. Null when the page does not have it. */
  say(id: string, values: Values = {}): string | null { const line = own(this.source.lines, id); return this.same || !usable(line) ? null : this.fill({ id, values }); }

  /** Capitals of the player's language: in Turkish an i becomes İ. */
  upper(t: string): string { return this.same && this.own === 'en' ? t.toUpperCase() : t.toLocaleUpperCase(this.lang.replace(/-X.$/, '')); }
  /**
   * Where a text may be broken: its words, and what stands between each and the next. Chinese, Japanese, Thai, Lao, Khmer and Burmese put no spaces there; the browser knows
   * where their words end, and signs stay with the word before them. In an English game a few Japanese ones stay together, as whoever made it wrote them; with `cut` they do not.
   */
  words(t: string, cut = false): { t: string; gap: '' | ' ' }[] {
    const out: { t: string; gap: '' | ' ' }[] = [];
    for (const w of t.split(SPACES).filter(Boolean)) {
      if (!UNSPACED.test(w) || (!cut && this.same && this.own === 'en')) { out.push({ t: w, gap: ' ' }); continue; }
      const ja = /^ja/.test(this.lang), zh = /^zh/.test(this.lang), seg: string[] = [], whole = this.named(), by = new Intl.Segmenter(this.lang, { granularity: 'word' });
      // A name of the list is one word, and the polite お of お名前 belongs to what follows it.
      for (const p of whole ? w.split(whole) : [w]) if (p) for (const { segment: s, isWordLike } of whole?.test(p) ? [{ segment: p, isWordLike: true }] : by.segment(p)) if ((isWordLike || !seg.length || OPENING.test(s)) && !(seg.length && (OPENING.test(seg.at(-1)!) || (ja && /^[おご]$/.test(seg.at(-1)!) && /^\p{Script=Han}/u.test(s))))) seg.push(s); else seg[seg.length - 1] += s;
      // The browser cuts off what a Japanese word ends in, and a figure from what it counts: nobody breaks a row there.
      for (let i = 1; i < seg.length; ) { const a = seg[i - 1]!, b = seg[i]!; if (a.length + b.length <= 12 && !/[\p{P}\p{S}]$/u.test(a) && ((ja && ((/^[\u3041-\u309f\u30fc]/.test(b) && !/^[おご]\p{Script=Han}/u.test(b)) || ONE_SIGN.test(`${a}|${b}`) || SHORT.test(`${a}|${b}`))) || (zh && /^(?:[了的着过吗呢吧啊们儿]|\p{Script=Han}[\p{P}\p{S}]+)$/u.test(b)) /* 吗？ 号。 and nothing more */ || /\p{Nd}$/u.test(a))) seg.splice(i - 1, 2, a + b); else i++; }
      seg.forEach((s, i) => out.push({ t: s, gap: i < seg.length - 1 ? '' : ' ' }));
    }
    return out;
  }
  /** The names of the list as this language spells them, where nobody writes spaces; null without any. */
  private named(): RegExp | null {
    if (this.nameful !== undefined) return this.nameful; const all = (Array.isArray(this.source.names) ? this.source.names : []).map((n) => own(this.spelled, String(n))).filter((n): n is string => typeof n === 'string' && n.length > 1 && UNSPACED.test(n)).sort((a, b) => b.length - a.length);
    return (this.nameful = all.length ? new RegExp(`(${all.map(escaped).join('|')})`) : null);
  }
  private nameful: RegExp | null | undefined;
  /** Between whoever speaks and what he says: "Sam: ", in French "Sam : ", in Chinese and Japanese "サム：". */
  get colon(): string { return /^fr/.test(this.lang) ? '\u00a0: ' : /^(?:zh|ja)/.test(this.lang) ? '：' : ': '; }
  /** Rows of a broken text in one again, with a space between them where that writing has one. */
  joined(rows: readonly string[]): string { return rows.reduce((a, b) => (a ? `${a}${UNSPACED.test(a.at(-1) ?? '') && UNSPACED.test(b.charAt(0)) ? '' : ' '}${b}` : b), ''); }
}
/** A blank with the figures and signs that belong to it: "{minutes}:{seconds}", "{n}/5", "{share}%" are one thing, and read from left to right in every language. */
const FIGURES = /(?:[+\u2212-]|\d+[:.,/])*\{\w+\}(?:[:.,/\u00d7-]?(?:\{\w+\}|\d+))*%?/g;
/** What may stand between two texts that are looked up one by one; tools/lib/speakers.mjs (SEAM) takes the lists of a game apart the same way. */
const SEAMS = /(\s*\n\s*|\s+[\p{P}\p{S}]+\s+|[;:]\s+)/u;
/** Of several lines with the same English text a blank of this name wants the one of this group. */
const FITS: Readonly<Record<string, string>> = { what: 'action.', action: 'action.', place: 'checkpoint.', use: 'use.' /* "Hold: open the door" */ };
/** One Chinese character alone on either side of a seam: 免許|証, 滑走|路, that is the last of the word before it, or the first of the next. */
const ONE_SIGN = /(?:^|\P{Script=Han})\p{Script=Han}\|\p{Script=Han}|\p{Script=Han}\|\p{Script=Han}(?!\p{Script=Han})/u;
/** One or two katakana beside more of them, ロブス|ター: a piece of one word; longer ones may part. */
const SHORT = /(?:^|[^\u30a1-\u30fa\u30fc])[\u30a1-\u30fa\u30fc]{1,2}\|[\u30a1-\u30fa\u30fc]|[\u30a1-\u30fa\u30fc]\|[\u30a1-\u30fa\u30fc]{1,2}(?![\u30a1-\u30fa\u30fc])/;
/** Where a row may end. Not at a space that holds: French sets one before ? ! : ; and inside « », and JavaScript's \s takes it for any other. */
export const SPACES = /[^\S\u00a0\u202f]+/g;
/** Small words that belong to the next one: no row ends with the Russian в, к, с, не, на, nor with the Arabic "in", "from", "no". */
const CLINGS: readonly (readonly [RegExp, RegExp])[] = [[/^(?:ru|uk|be|pl|cs|sk)\b/, /(?<![^\s(«„])(\p{L}|[Нн][аеи]|[Пп]о|[Дд]о|[Ии]з|[Оо][тб]|[Зз]а|[СсВвКк]о) (?=\S)/gu], [/^ar\b/, /(?<![^\s(«])((?:و|ف)?(?:في|من|عن|على|إلى|إن|أن|لا|ما|لم|لن|هل|قد|يا|أو|مع|كم|بلا|هذا|هذه|ذلك|تلك|بعد|قبل|عند)) (?=\S)/gu]];
/** Writings in which nobody sets spaces between words. */
export const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const SHOUTS = /\p{Lu}{2}/u, OPENING = /^[([\u300c\u300e\u3010\u300a\uff08\u201c\u2018]+$/;
/** Is some of it in a writing that puts no spaces between its words? */
export const unspaced = (t: string): boolean => UNSPACED.test(t);
const rules = new Map<string, Intl.PluralRules>();
const pickForm = (line: { readonly [form: string]: string }, n: number, lang: string): string => { let r = rules.get(lang); if (!r) rules.set(lang, (r = new Intl.PluralRules(lang))); return (n === 0 && line['zero']) || line[r.select(Number.isFinite(n) ? n : 0)] || line['other'] || Object.values(line)[0]!; };

const HAN = '的一是不了人我在有他这中大来上国个到说们为子和你地出道也时年得就那要下以生会自着去之过家学对', ARABIC = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي';
const ACCENT: { [c: string]: string } = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', n: 'ñ', c: 'ç', A: 'Á', E: 'É', I: 'Í', O: 'Ó', U: 'Ú', N: 'Ñ' };
const accents = (t: string): string => t.replace(/[aeiounc]/gi, (c) => ACCENT[c] ?? c);
/** A line in a test language, made before its blanks are filled, letter for letter as languages.md does it. */
function disguise(lang: string, line: string, max: number | undefined): string {
  const out = line.split(/(\{[^{}]*\})/).map((part, i) => {
    if (i % 2) return part; // a tag stays as it is
    if (lang === 'zh-XC') return part.replace(/[\p{L}\p{M}]+/gu, (w) => Array.from({ length: Math.ceil([...w].length / 2) }, (_, k) => HAN[(w.codePointAt(k)! * 7 + k) % HAN.length]).join('')).replace(/[,.!?:;]/g, (p) => '，。！？：；'[',.!?:;'.indexOf(p)]!).replace(/[ \t]+/g, '');
    return lang === 'ar-XB' ? part.replace(/\p{L}\p{M}*/gu, (c) => ARABIC[c.codePointAt(0)! % ARABIC.length]!) : accents(part);
  }).join('');
  if (lang !== 'en-XA') return out;
  return max ? `[${out}${'·'.repeat(Math.max(0, max - width(out) - 2))}]` : out.split('\n').map((p) => `[${p} ${'·'.repeat(Math.ceil(width(p) * 0.4))}]`).join('\n');
}

/** The one of this page. */
export const tongue = new Tongue();
export const show = (kind: Kind, text: string): string => tongue.show(kind, text);

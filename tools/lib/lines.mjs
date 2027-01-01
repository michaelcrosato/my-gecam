// The words of a game, for whoever translates it one day: every text a player can come to read, each line under an id, with a note, the room it has and its plural forms. They go
// into the page as the block "game-lines" (https://52in1.com/lib/hub/languages.md), and engine/src/core/tongue.ts finds a line there by its English text. Nobody translates
// anything here: what lies beside a game in other languages is put into its page by translate.mjs. Texts are recognised by where they go, not by how they look: every call and option of contract.ts
// that shows something is followed back to where its words come from, with the reader that already finds the spoken lines.
import fs from 'node:fs'; import path from 'node:path';
import { MODELS } from '../../engine/src/camera/models.ts'; import { ACTIONS, actionLine, OWN, slug } from '../../engine/src/core/own-lines.ts'; import { width, wordy } from '../../engine/src/core/tongue.ts'; import { NAMED } from '../../engine/src/input/prompts.ts'; import { presets } from '../../engine/src/input/presets.ts';
import { MADE, NAMES } from '../../engine/src/place/nature/strip-words.ts'; import { CAST } from '../../engine/src/sound/cast.ts'; import { spokenOnly } from '../../engine/src/ui/cues.ts'; import { styleFor } from '../../engine/src/ui/style.ts';
import { entryOf } from './bundle.mjs'; import { shown as rel, sources } from './library.mjs'; import { ask } from './reader.mjs'; import { flat, follow, parse, SEAM, speakers } from './speakers.mjs';

/** What whoever translates a line is told about the place where it stands, and how much room there is. The kinds are those of core/tongue.ts. */
export const KIND = {
  goal: ['What to do next. Stands at the top of the picture for some seconds, and in the pause menu.'], tell: ['A hint for the player, over the picture.'], tell_title: ['Heading over a hint.', 28], banner: ['A big short warning at the top of the picture. " - " begins a new row.', 48],
  caption: ['Large letters in the lower third of the picture, as television writes a name, a place or an event.', 30], caption_sub: ['The smaller line below a large one in the lower third of the picture.', 42], say: ['Said'], who: ['Who speaks, in front of a caption.', 20],
  use: ['What a button does right now, beside its picture: an order.', 36], ask: ['A question; the player chooses an answer.'], answer: ['An answer the player can choose.', 34], note: ['Written by hand on a piece of paper that is found and read.'], note_title: ['Heading of a piece of paper that is found and read.', 30],
  gauge: ['A small reading in the display of the camera.', 14], gauge_label: ['Label of a small reading in the display of the camera.', 10], checkpoint: ['A part of the game one can go on from, on a button: "From ...".', 30], race: ['A reading on the race board.', 14], count: ['What is counted, behind a number on a scoreboard: "3 reels".', 24],
  end_title: ['Title of the results.', 32], end_line: ['A line of the results.'], title: ['Name of the game.', 40], subtitle: ['Below the name of the game on the title screen.'], help: ['How to play.'], credits: ['Who made it.'], action: ['Name of a button, in the list of controls and on a phone.', 20],
  choice: ['A setting of this game, or one of its values.', 24], choice_hint: ['Explains a setting of this game, below the list.'],
  dev: ['For whoever tries the game out, or asks how it was made. Nobody has to translate it.'], write: ['Written into the picture by the game.', 24], draw: ['Drawn into a picture or a map by hand.', 16], stamp: ['Burned into the picture by the camera.', 24], word: ['Goes into the blank of another line.', 30],
};
/** What a game draws itself is as large as it draws it: nobody can tell from the source for how many letters there is room (`./gecam screens` looks). */
const FREE = /^(?:write|draw)$/;
/** Where a call says something under another name than its kind. */
const AS = { name: 'who', car: 'who', by: 'who' };
/** Readings that are a picture and no word (ui/gauges.ts). */
const PICTURES = /^(?:battery|light|torch|lamp|tape)$/;
/** What the engine hands to a game in words of its own, and the group of its lines they are in: `plane.cause`, `strip.hint`. */
const LENT = { cause: 'crash', hint: 'strips' };
/** What is measured in: how a game writes it behind a number, and what the notes call it. Nobody counts these, "1 km/h" and "2 km/h" need no forms. */
const UNITS = { m: 'metres', km: 'kilometres', cm: 'centimetres', mm: 'millimetres', ft: 'feet', mi: 'miles', 'km/h': 'kilometres an hour', kmh: 'kilometres an hour', mph: 'miles an hour', 'm/s': 'metres a second', kt: 'knots', kg: 'kilograms', lb: 'pounds', g: 'grams', s: 'seconds', min: 'minutes', h: 'hours', ps: 'horsepower', hp: 'horsepower', hz: 'hertz', db: 'decibels', '%': 'per cent' };
const unitOf = (t) => UNITS[/^\s?(km\/h|m\/s|\p{L}+|%)(?![\p{L}\p{N}])/iu.exec(t.replace(/^\s+of\s+[\d.,]+/i, ''))?.[1].toLowerCase()];
const INDOORS = /\bplace\s*(?:\.\s*(?:house|rowhouse|cabin|rooms|shop|diner|office|warehouse|street|town|desertTown|gardenCentre)\b|\[)/;
const plain = (t) => t.replace(/\{[^{}]*\}/g, ' '), json = JSON.stringify;

// ------------------------------------------------------------------------------------------------ what the source shows
/** `Math.round(s.top)` is called top, `todo.slice(0, 3).map(...)` todo, `g.clock(m)` clock. */
function nameOf(code) {
  let c = code.replace(/\s+/g, ' ').trim(); const inner = (t) => { const m = /^(?:Math\.(?:round|floor|ceil|abs|max|min)|String|Number)\((.*)\)$/.exec(t); if (!m) return null; let d = 0; for (const x of m[1]) { if (x === '(') d++; else if (x === ')' && --d < 0) return null; } return m; };
  for (let k = 0; k < 6; k++) { const m = inner(c) ?? /^(.*?)\.(?:toFixed|toUpperCase|toLowerCase|padStart|padEnd|toString|slice|trim|replace|join|map|filter)\(.*\)$/.exec(c.replace(/^((?:Math\.\w+|String|Number)\((?:[^()]|\([^()]*\))*\))/, (x) => x)) ?? /^-(.*)$/.exec(c) ?? /^(.*?)\s*[*/%]\s*[\d.]+$/.exec(c) ?? /^[\d.]+\s*[-+*]\s*(.*)$/.exec(c); if (!m) break; c = m[1].trim().replace(/^-?[\d.]+\s*,\s*|\s*,\s*-?[\d.]+$/g, ''); } // Math.max(0, n) is n
  const n = /(\w+)\.length$/.exec(c)?.[1] ?? /([A-Za-z_]\w*)\s*$/.exec(c.replace(/\[[^\]]*\]$/, '').replace(/\([^()]*\)$/, ''))?.[1] ?? /([A-Za-z_]\w*)/.exec(c)?.[1] ?? 'n';
  return slug(n.replace(/\d+$/, '').replace(/([a-z])([A-Z])/g, '$1_$2')).replace(/^\d.*/, '') || 'n';
}
/** Numbers are counted and printed, anything else is a word of its own. `values`: what the source knows of it; nothing at all, and only its name can tell, or what is done to it. */
const TEXTLY = /\.\s*(?:(?:to(?:Locale)?(?:Upper|Lower)Case|trim(?:Start|End)?|replace(?:All)?|charAt)\s*\(|join\s*\(\s*["'`][^"'`]*\s)/; // 3:45 and dice are joined as well, but not with a space
const numeric = (code, values) => (values.some((v) => v.n.t === 'str' || v.n.t === 'mix') ? false : values.some((v) => v.n.t === 'num') || (!values.length && TEXTLY.test(code) ? false : true) && !/(?:^|[.\s])(?:name|label|title|text|id|kind|word|what|who|where|hint|cause)$/i.test(code));

/** Every text of one bundled script: { texts: [{ kind, parts, blanks, at, call }], lost: [what could not be followed], spec: what game() says about itself }. */
function read({ text: code, where }) {
  const tree = parse(code), F = follow(tree, { loose: true }), { vals, prop, elems, entry, filed, owners, contexts, situations, unused, rounds, sounds, people, lookup, is, master, mate } = F, texts = [], lost = [], worn = [], spec = { words: null, actions: [] };
  /** In a game of several files the second `write` is called write2 in the bundle. */
  const imported = new Map([...code.matchAll(/\bimport\s*\{([^}]*)\}\s*from\s*["']gecam["']/g)].flatMap((m) => [...m[1].matchAll(/([\w$]+)\s+as\s+([\w$]+)/g)].map((x) => [x[2], x[1]])));
  const ui = is('ui'), player = is('player'), cam = is('cam'), vehicles = is('vehicles'), places = is('place'), text = (v) => ['str', 'mix', 'sum'].includes(v.n.t);

  // ---- one value, in every wording it can have
  /** `${w[0].toUpperCase()}${w.slice(1)}` is w with a capital, and that is one blank. The same for texts glued with +. */
  const whole = (n) => {
    if (n.whole) return n.whole; let { parts, list, codes } = n;
    if (n.t === 'sum') { const side = (e, c) => (e.t === 'str' || e.t === 'num' ? { parts: [String(e.v)], list: [], codes: [] } : e.t === 'mix' || (e.t === 'sum' && glued(e)) ? whole(e) : { parts: ['', ''], list: [e], codes: [c] }), a = side(n.a, n.codes[0]), b = side(n.b, n.codes[1]); parts = [...a.parts.slice(0, -1), a.parts.at(-1) + b.parts[0], ...b.parts.slice(1)]; list = [...a.list, ...b.list]; codes = [...a.codes, ...b.codes]; }
    const out = { parts: [parts[0]], list: [], codes: [], names: n.names };
    for (let i = 0; i < list.length; i++) { const m = !n.names && /^([\s\S]+?)(?:\[0\]|\.charAt\(0\))\.toUpperCase\(\)$/.exec(codes[i]), o = m && parts[i + 1] === '' && codes[i + 1]?.replace(/\bsubstring\b/, 'slice') === `${m[1]}.slice(1)` ? list[i].f.o.o ?? list[i].f.o.f?.o : null; out.list.push(o ? { t: 'capital', of: o } : list[i]); out.codes.push(o ? m[1] : codes[i]); if (o) i++; out.parts.push(parts[i + 1]); }
    return (n.whole = out);
  };
  /** Is this + between texts, or between numbers? */
  const glued = (n, d = 0) => d < 5 && [n.a, n.b].some((e) => e.t === 'str' || e.t === 'mix' || (e.t === 'sum' && glued(e, d + 1)) || vals(e).some((v) => v.n.t === 'str' || v.n.t === 'mix'));
  /** `const STRIKES = 3`: a number that is never another one is written out. */
  const fixed = (e) => { if (e.t === 'num') return e.v; const l = e.t === 'id' && !tree.moves.has(e.name) ? lookup(e.name, e.scope) : null; return l?.length === 1 && l[0].init?.t === 'num' && !l[0].path ? l[0].init.v : null; };
  const values = (e, env) => (e.t === 'capital' ? vals(e.of, env).map((v) => (v.n.t === 'str' ? { ...v, n: { t: 'str', at: v.n.at, v: v.n.v.charAt(0).toUpperCase() + v.n.v.slice(1) } } : v)) : vals(e, env)).filter((v) => v.n.t !== 'undef');
  const uniq = (l) => [...new Map(l.map((x) => [x.parts.join('\u0001'), x])).values()];
  /**
   * [{ parts, blanks: [{ code, name, count, told }], inside, guess }]. A blank whose words are all known is written out, for each of them; a number, or something unknown, stays a
   * blank. `inside`: words that go into a blank which stays one, "Not cleared: {rooms}"; `guess`: what goes in there may be any text of that name in the whole game. `glue`: pieces
   * that are joined by these words, or by a loop: nobody could tell them apart again. `trail`: what is being put together already; a text that grows out of itself has its own beginning in it once.
   */
  function wordings(v, d = 0, trail = []) {
    const { n, env } = v, none = { blanks: [], inside: [] }; if (n.t === 'str' || n.t === 'num') return [{ ...none, parts: [String(n.v)] }]; if (n.t === 'sum' && !glued(n)) return [{ ...none, parts: ['', ''], blanks: [{ code: 'n', name: 'n', count: true, told: true }] }]; if (d > 4) return [];
    const w = whole(n), on = [...trail, n], before = (q) => !on.includes(q.n) && !(n.grow && q.n.grow && q.n.grow.fn === n.grow.fn && q.n.at > n.at); let all = [{ ...none, parts: [w.parts[0]] }];
    w.list.forEach((e, i) => {
      const code = w.codes[i], next = w.parts[i + 1], is = w.names ? null : fixed(e); if (is !== null) { all = all.map((a) => ({ ...a, parts: [...a.parts.slice(0, -1), a.parts.at(-1) + is + next] })); return; }
      const every = values(e, env), l = every.filter(before), glue = l.find((q) => q.glue !== undefined && wordings(q, d + 1, on).some((x) => wordy(x.parts.join(' '))))?.glue, guess = l.length > 0 && l.every((q) => q.guess), known = l.length > 0 && l.length <= 40 && l.every((q) => q.n.t === 'str' || q.n.t === 'mix' || (q.n.t === 'sum' && glued(q.n))) ? uniq(l.flatMap((q) => wordings(q, d + 1, on))) : null, open = !known || !!w.names || guess || glue !== undefined || /\.join\(/.test(code) || all.length * known.length > 60;
      const one = { code, name: w.names?.[i] ?? nameOf(code), count: (l.length > 0 || !every.some(text)) && numeric(code, l), told: l.length > 0 || (someone(e) && !/(?:room|zone|spot|place)/i.test(code)) }, inside = open ? l.filter(text).flatMap((q) => wordings(q, d + 1, on)) : []; if (glue !== undefined) all = all.map((a) => (a.glue ? a : { ...a, glue, from: code }));
      all = open ? all.map((a) => ({ ...a, parts: [...a.parts, next], blanks: [...a.blanks, one], inside: [...a.inside, ...inside], guess: a.guess || guess })) : all.flatMap((a) => known.map((x) => { const p = [...a.parts.slice(0, -1), a.parts.at(-1) + x.parts[0], ...x.parts.slice(1)]; p[p.length - 1] += next; return { ...(a.glue ? { glue: a.glue, from: a.from } : x.glue ? { glue: x.glue, from: x.from } : {}), parts: p, blanks: [...a.blanks, ...x.blanks], inside: [...a.inside, ...x.inside], guess: a.guess || x.guess }; }));
    });
    return n.grow && all.some((a) => wordy(a.parts.join(' '))) && looped(n.grow) ? all.map((a) => (a.glue ? a : { ...a, glue: 'a loop', from: n.codes.join(' + ') })) : all;
  }
  /** Does this text grow with every turn of a loop: `for (const r of rooms) text += r`? Whoever is declared inside that loop begins anew each time. */
  function looped({ a, loop, fn }) {
    const decl = a.t === 'id' ? lookup(a.name, a.scope)?.[0] : null; for (let l = loop; l; l = l.up) { let inside = false; for (let q = decl?.loop; q; q = q.up) if (q === l) inside = true; if (!inside) return true; }
    for (let f = fn; f && f !== decl?.fn; f = f.outer) if (f.passed?.call.f.t === 'mem' && /^(?:forEach|map|every|some)$/.test(f.passed.call.f.p)) return true; return false;
  }
  /** Is this what somebody or something is called: `who.name`? The page knows the names of players and of everybody the game has named; a name that nobody could know before stays as it is written. */
  const someone = (e, d = 0) => (d > 4 || !e ? false : e.t === 'mem' ? e.p === 'name' : e.t === 'id' ? !!lookup(e.name, e.scope)?.some((x) => (x.init ? someone(x.init, d + 1) : x.path?.at(-1) === 'name')) : e.t === 'call' && e.f.t === 'mem' ? /^(?:toUpperCase|toLowerCase|trim|slice)$/.test(e.f.p) && someone(e.f.o, d + 1) : e.t === 'any' ? e.list.some((x) => someone(x, d + 1)) : false);
  /** Lists and functions stand for what they hold or return. */
  const leaves = (list, d = 0) => (d > 6 ? [] : list.flatMap((v) => (v.n.t === 'arr' || v.n.t === 'bag' ? leaves(elems([v]).map((x) => (v.guess ? { ...x, guess: true } : x)), d + 1) : v.n.t === 'fn' ? leaves(v.n.returns.flatMap((r) => vals(r, v.env)), d + 1) : text(v) ? [v] : [])));
  /** The row of a table in which a sentence stands says who speaks it: { who: 'roy', text: '...' }. */
  const rowOf = (n) => { for (let b = n.box, k = 0; b && k < 3; b = b.node.box, k++) if (b.node.t === 'obj') { const p = b.node.props.find((q) => /^(?:who|by|speaker|says|from|actor|person)$/i.test(q.key ?? '') && q.value.t === 'str'); if (p) return p.value.v; } return null; };
  /** What is certain counts, a guess only where nothing is. `more`: what is known about this call besides. */
  const keep = (kind, c, list, more = {}) => {
    const pieces = (glue, at, from, all) => { const had = lost.find((x) => x.glue && x.file === at.file && x.line === at.line), like = all.map((w) => w.parts); if (had) had.like.push(...like.slice(0, 40)); else lost.push({ kind, ...at, glue, like, code: (from ?? c.args.first ?? '').replace(/\s+/g, ' ').slice(0, 80) }); };
    let l = leaves(list); if (l.some((v) => !v.guess)) l = l.filter((v) => !v.guess); const by = new Map(); for (const v of l) { const had = by.get(v.n); if (had) had.push(v); else by.set(v.n, [v]); }
    for (const [n, vs] of by) { let all = uniq(vs.flatMap((v) => wordings(v))); if (all.some((w) => !w.guess)) all = all.filter((w) => !w.guess); const at = where(n.at ?? c.at); { const glue = vs.find((v) => v.glue !== undefined && all.some((w) => wordy(w.parts.join(' '))))?.glue, one = all.find((w) => w.glue); if (one ?? glue !== undefined) pieces(one?.glue ?? glue, where(c.at), one?.from, all); } for (const w of all) { if (w.parts.join('').trim() || w.blanks.length) texts.push({ kind, parts: w.parts, blanks: w.blanks, ...at, call: c.at, form: n.form, ...(kind === 'say' ? { row: rowOf(n) } : {}), ...(typeof more === 'function' ? more(n) : more) }); for (const x of uniq(w.inside)) texts.push({ kind: 'word', parts: x.parts, blanks: x.blanks, ...at, call: c.at, guess: w.guess }); } }
    return l.length > 0;
  };

  // ---- one call, in every situation it can be reached in
  /** What stands in the blanks of the templates that are handed over: rows of one table have to stay together. Where somebody stands who says it, and how loud he is, changes no word: whoever followed every place a studio has would never come to an end. */
  const ELSEWHERE = /^(?:at|gain|facing|rate|over|loud|seconds|volume)$/;
  const blanks = (n, d = 0) => (!n || d > 6 ? [] : n.t === 'mix' ? n.list.flatMap((e) => [e, ...blanks(e, d + 1)]) : n.t === 'sum' ? [n.a, n.b, ...blanks(n.a, d + 1), ...blanks(n.b, d + 1)] : [...(n.list ?? []), ...(n.props ?? []).filter((q) => !ELSEWHERE.test(q.key ?? '')).map((q) => q.value), ...(n.t === 'call' ? n.args : [])].flatMap((e) => blanks(e, d + 1)));
  const envs = (c) => { const parts = [...c.args, ...c.args.flatMap((x) => blanks(x))], open = parts.some((x) => [...owners(x)].some((o) => o.t === 'fn')); /* or the same words, whoever calls it: most of what is said */ const all = new Set(); for (const e of open ? contexts(c.fn) : [null]) for (const q of situations(c, e, parts)) { all.add(q); if (all.size > 3000) return all; } return all.size ? all : new Set([null]); };
  /** `const tell = g.ui.tell.bind(g.ui)`: whoever calls tell() means that one. */
  const bound = (f) => { const l = f.t === 'id' ? lookup(f.name, f.scope) : null, b = l?.length === 1 && !l[0].path && l[0].init?.t === 'call' && l[0].init.f.p === 'bind' ? l[0].init.f.o : null; return b?.t === 'mem' ? b : f; };
  /** What the entries of these tables are, whatever they are called. */
  const within = (list) => filed(list).flatMap((q) => vals(q.value, q.env));
  /** Everything that shows a text. Nothing else in the source is followed: what a game works out about points and meshes is none of our business, and there is no end to it. */
  const collect = () => {
    texts.length = lost.length = worn.length = 0; for (const k of Object.keys(spec)) delete spec[k]; Object.assign(spec, { words: null, actions: [] });
    for (const c of tree.calls) { let deep = false; try { for (const to of c.f.t === 'mem' || c.f.t === 'id' ? [bound(c.f)] : c.f.t === 'idx' && ui(c.f.o) ? vals(c.f.k).filter((v) => v.n.t === 'str').map((v) => ({ ...c.f, t: 'mem', p: v.n.v })) : []) look(c, to); } catch (e) { if (!(e instanceof RangeError)) throw e; deep = true; } if (F.fresh(deep)) worn.push(where(c.at)); } // so deep that the stack is full: that is one place, too
  };
  /** Is this function handed to `sign`, or does it stand in one that is? */
  const signed = (f) => { for (; f; f = f.outer) { const q = f.passed?.call.f; if (q?.t === 'id' && (imported.get(q.name) ?? q.name) === 'sign') return true; } return false; };
  /** The rows that are written down here, also where the list is made of something that cannot be followed: `[...seen.keys()].map((k) => ({ label: nice(k), group: 'Or see' }))`. */
  const written = (e, d = 0) => (!e || d > 9 ? [] : e.t === 'obj' ? [e] : e.t === 'fn' ? e.returns.flatMap((r) => written(r, d + 1)) : e.t === 'id' ? (lookup(e.name, e.scope) ?? []).flatMap((x) => (x.init && !x.path ? written(x.init, d + 1) : [])) : e.t === 'call' ? [e.f.o, ...e.args].flatMap((x) => written(x, d + 1)) : [e.a, ...(e.list ?? [])].flatMap((x) => written(x, d + 1)));
  /** For what hangs on nothing that is handed over at this call: there is no situation to be looked into. */
  const ALONE = { t: 'str', v: '' };
  /** One call. `to` is what it calls, g.ui['tell'] as well as g.ui.tell. */
  function look(c, to) {
    const mem = to.t === 'mem', p = mem ? to.p : imported.get(to.name) ?? to.name, o = to.o, a = c.args, all = a.findIndex((x) => x.t === 'spread'), arg = (i) => Object.assign((e) => (all >= 0 && i >= all ? entry(a[all].a, vals(a[all].a, e), i - all) : a[i] ? vals(a[i], e) : []), { piece: all >= 0 && i >= all ? null : a[i] }), opt = (i, k) => Object.assign((e) => prop(arg(i)(e), k) ?? [], { piece: a[i]?.t === 'obj' && a[i].props.every((q) => q.key) ? a[i].props.find((q) => q.key === k)?.value : null });
    let every = null; // the situations of this call, worked out once
    /** Those that matter for what is shown: none for words that stand there as they are, the rows of a table for a line out of one, and only for what comes in through a parameter all the ways in which it is called. */
    const ways = (piece) => { if (!piece) return (every ??= [...envs(c)]); const parts = [piece, ...blanks(piece)], own = parts.flatMap((x) => [...owners(x)]); return !own.length ? [null] : own.some((o) => o.t === 'fn') ? (every ??= [...envs(c)]) : [...new Set(situations(c, null, parts))]; };
    /** `must`: something is always shown here, so it is told if nobody can see what. A field that is known only as '' has been given its text in some way that is not understood here. */
    const shows = (kind, get, must = false, more = undefined) => { const at = ways(get.piece); let l = at.flatMap((e) => get(e)).filter((v) => v.n.t !== 'undef'); if (!l.length && at[0] !== null) l = get(null).filter((v) => v.n.t !== 'undef'); const bare = l.every((v) => v.n.t === 'str' && !v.n.v.trim() && !a.includes(v.n)), ok = (keep(kind, c, l, more) && !bare) || l.some((v) => ['num', 'arr', 'bag', 'fn'].includes(v.n.t)); if (!ok && must && !unused(c.fn)) lost.push({ kind, ...where(c.at), code: a.first?.replace(/\s+/g, ' ').slice(0, 80) ?? '' }); };
    if (mem && ui(o)) {
      if (/^(?:goal|tell|banner|note)$/.test(p) && a[0]?.t !== 'none') shows(p, arg(0), true); if (p === 'subtitle') { shows('say', arg(0), true); shows('who', opt(1, 'who')); } if (p === 'tell') shows('tell_title', opt(1, 'title'));
      if (p === 'caption') { shows('caption', arg(0), true); if (a[1] || all === 0) shows('caption_sub', arg(1), all < 0); } if (p === 'note') { shows('note_title', opt(1, 'title')); shows('by', opt(1, 'by')); }
      if (p === 'ask') { shows('ask', arg(0), true); shows('answer', (e) => within(arg(1)(e)), true); } if (p === 'offer') shows('use', arg(1), true);
      // A long list on a page of its own; `about` tells a translator what each of these is. All rows as they stand in their tables: every way that leads to this call, with all that is handed over, has no end in a large game.
      if (p === 'list') {
        const had = elems(arg(1)(null)), all = [...had, ...written(a[1]).filter((n) => !had.some((v) => v.n === n)).map((n) => ({ n, env: null }))], rows = (k) => Object.assign(() => all.flatMap((v) => prop([v], k) ?? []), { piece: ALONE }), field = Object.assign(() => opt(2, 'hint')(null), { piece: ALONE }), is = (about) => ({ about, shares: true });
        shows('ask', arg(0), true, is('Heading of a long list to choose from.')); shows('answer', rows('label'), true, is('A row of a long list, which the player can choose.')); shows('answer', rows('group'), false, is('Heading over some rows of a long list.')); shows('answer', rows('note'), false, is('Stands at the end of a row in a long list: how it is with that one.'));
        shows('choice_hint', rows('hint'), false, is('A sentence about the row he is at, below a long list.')); shows('answer', field, false, is('Stands in the empty field above a long list, in which he types what he looks for.'));
      }
      if (p === 'gauge' && a[1]?.t !== 'none') { const named = opt(2, 'label')(null).some((v) => v.n.t !== 'undef'); shows('gauge_label', named ? opt(2, 'label') : (e) => arg(0)(e).filter((v) => v.n.t === 'str' && !PICTURES.test(v.n.v))); shows('gauge', arg(1)); } // without a label its id is shown
      if (p === 'race') { const board = (e) => arg(0)(e).flatMap((v) => (v.n.t === 'fn' ? v.n.returns.flatMap((r) => vals(r, v.env)) : [])); for (const k of ['lap', 'position', 'time']) shows('race', (e) => prop(board(e), k) ?? []); const rows = (k) => (e) => elems(prop(board(e), 'rows') ?? []).flatMap((v) => prop([v], k) ?? []); shows('car', rows('name')); shows('race', rows('gap')); }
    } else if (mem && p === 'stamp' && cam(o)) shows('stamp', opt(1, 'lines'));
    // Only players have these three, and with several of them it may be any: g.players.forEach((p) => p.usable(...)).
    else if (mem && p === 'usable') shows('use', opt(1, 'label'), true); else if (mem && p === 'boards') { shows('use', opt(1, 'in')); shows('use', opt(1, 'out')); }
    else if (mem && p === 'walk' && a.length < 2) { shows('name', opt(0, 'name')); if (opt(0, 'as')(null).length && !opt(0, 'name')(null).length) spec.nameless = true; } // the world has a walk(body, dt) as well
    else if (mem && p === 'relabel' && a.length > 1) shows('action', arg(1), a[1].t !== 'none'); // null: it is called as before
    else if (mem && p === 'checkpoint') shows('checkpoint', arg(0), true);
    else if (mem && p === 'standing' && a.length > 1) shows('count', arg(1)); else if (mem && p === 'end' && master(o)) { shows('end_title', opt(0, 'title')); shows('end_line', opt(0, 'lines')); }
    else if (mem && a.length && (p === 'say' || ((p === 'speak' || p === 'prepare') && sounds(o)))) {
      const own = p === 'say' && o.t === 'mem' && o.p === 'person' && player(o.o), by = new Map(); // whoever has no body is known by the name in the captions, sentence by sentence
      if (p !== 'say' && a[1]) for (const e of (every = [...envs(c)])) { const l = opt(1, 'name')(e).filter((v) => v.n.t === 'str' && v.n.v.length <= 24 /* no name is a sentence */); if (l.length === 1) for (const v of leaves(arg(0)(e))) by.set(v.n, by.has(v.n) && by.get(v.n) !== l[0].n.v ? null : l[0].n.v); }
      shows('say', arg(0), true, own ? { by: 'the player' } : (n) => (by.get(n) ? { by: by.get(n) } : {})); if (p !== 'say') shows('who', opt(1, 'name'));
    } else if (mem && p === 'order' && (people(o) || player(o) || mate(o))) shows('say', arg(0), false, { by: 'the player, an order to everybody there', how: 'shouting' });
    else if (mem && p === 'add' && people(o)) { shows('name', opt(1, 'name')); if (!arg(0)(null).every((v) => v.n.t === 'str' && /^creature/.test(v.n.v)) && !opt(1, 'name')(null).length) spec.nameless = true; } else if (mem && p === 'add' && vehicles(o)) { shows('car', opt(1, 'name')); shows('name', (e) => prop(opt(1, 'pilot')(e), 'name') ?? []); if (!(prop(opt(1, 'pilot')(null), 'name') ?? []).length) spec.pilotless = true; }
    else if (mem && places(o)) shows('place', (e) => elems(opt(0, 'strips')(e)).flatMap((v) => prop([v], 'name') ?? []));
    else if ((mem ? /^(?:fillText|strokeText)$/ : /^(?:write|fit|shadowText|ringText|thinText|romText)$/).test(p) && signed(c.fn)) return; /* part of the picture: sign(() => ...) */ else if (!mem && p === 'write') shows('write', arg(1), true); else if (!mem && /^(?:fit|shadowText|ringText|thinText)$/.test(p) && a.length > 3) shows('write', arg(1)); else if (!mem && p === 'romText') shows('write', arg(2), true); else if (mem && (p === 'fillText' || p === 'strokeText')) shows('draw', arg(0), true);
    else if (!mem && p === 'game' && a.length === 1) {
      const s = vals(a[0]), str = (l) => (l ?? []).filter(text).map((v) => wordings(v)).filter((w) => w.length === 1 && !w[0].blanks.length).map((w) => w[0].parts[0]), ofObj = (l) => (l ?? []).filter((v) => v.n.t === 'obj'), table = (k) => filed(ofObj(prop(s, k))); if (!prop(s, 'build')) return;
      for (const k of ['title', 'subtitle', 'help', 'credits']) keep(k, c, prop(s, k) ?? []); spec.at = where(c.at);
      // Settings of its own: what they are called, their answers, and the line that explains them.
      for (const q of table('choices')) { const [label, answers, , more] = vals(q.value, q.env).flatMap((x) => (x.n.t === 'arr' ? x.n.list.map((e) => vals(e, x.env)) : [])); keep('choice', c, label ?? [], { room: 26 }); keep('choice', c, within(answers ?? [])); keep('choice_hint', c, prop(more ?? [], 'hint') ?? []); }
      // Rows a game adds to the menus: what they are called, and what their page says.
      for (const q of filed(ofObj(within(ofObj(prop(ofObj(prop(s, 'screens')), 'rows')))))) for (const d of ofObj(vals(q.value, q.env))) { const read = prop([d], 'read') ?? []; keep('use', c, prop([d], 'label') ?? []); keep('help', c, read.flatMap((v) => (v.n.t === 'arr' ? elems([v]) : [v]))); }
      // What only testers and readers of the credits see: the names of sliders and scenes, and how the game was made.
      for (const q of table('tune')) keep('dev', c, elems(vals(q.value, q.env)));
      for (const d of ofObj(prop(s, 'dev'))) { for (const q of filed(ofObj(prop([d], 'toggles')))) keep('dev', c, vals(q.value, q.env)); for (const q of filed(ofObj(prop([d], 'places')))) if (q.key !== null) keep('dev', c, [{ n: { t: 'str', at: q.value.at, v: q.key }, env: null }]); }
      for (const q of table('clips')) if (q.key !== null) keep('dev', c, [{ n: { t: 'str', at: q.value.at, v: q.key }, env: null }]);
      for (const q of table('about')) keep('dev', c, vals(q.value, q.env).flatMap((x) => (x.n.t === 'obj' ? within([x]) : [x])));
      for (const q of table('actions')) for (const d of vals(q.value, q.env).flatMap((x) => (x.n.t === 'arr' ? elems([x]) : [x])).filter((x) => x.n.t === 'obj')) { const off = ['pad', 'keys'].every((k) => d.n.props.some((x) => x.key === k && x.value.t === 'none')) && !d.n.props.some((x) => x.key === 'mouse' && x.value.t !== 'none' && x.value.v !== false), label = prop([d], 'label') ?? []; spec.actions.push({ name: q.key ?? '', label: str(label)[0], off }); if (!off) keep('action', c, label.length || q.key === null ? label : [{ n: { t: 'str', at: q.value.at, v: q.key }, env: null }]); } // an action taken away everywhere has no button
      for (const q of table('challenges')) for (const d of vals(q.value, q.env)) { keep('goal', c, prop([d], 'goal') ?? []); keep('count', c, prop([d], 'label') ?? []); } // what one is to do, and what is counted
      const w = ofObj(prop(s, 'words'))[0]; if (w) spec.words = { at: where(w.n.at), brief: str(prop([w], 'brief'))[0], names: prop([w], 'names') ? str(elems(prop([w], 'names'))) : undefined, wordPlay: (prop([w], 'wordPlay') ?? []).some((v) => v.n.v === true), signs: (prop([w], 'signs') ?? []).some((v) => v.n.v === 'stay'), notes: Object.fromEntries(filed(ofObj(prop([w], 'notes'))).filter((q) => q.key !== null).map((q) => [q.key, str(vals(q.value, q.env))[0] ?? ''])) };
      spec.title = str(prop(s, 'title'))[0]; spec.controls = (prop(s, 'controls') ?? []).flatMap((v) => (v.n.t === 'arr' ? str(elems([v])) : v.n.t === 'str' ? [v.n.v] : [])); spec.styles = str(prop(s, 'style'));
      // Which one it is may depend on something: then it can be any of them.
      spec.cameras = (prop(s, 'camera') ?? []).map(({ n: m }) => m?.t === 'str' ? m.v : m?.t === 'obj' ? { ...(MODELS[/\bMODELS\.(\w+)/.exec(code.slice(m.at, m.at + 400))?.[1]] ?? {}), ...(str(prop([{ n: m, env: null }], 'id'))[0] ? { id: str(prop([{ n: m, env: null }], 'id'))[0] } : {}) } : undefined).filter(Boolean);
    }
  }
  rounds(3, collect, true); // what is assigned to may lead back to itself, and is known only after it has been asked more than once
  return { texts, lost, spec, code, worn };
}

// ------------------------------------------------------------------------------------------------ from texts to lines
/** Three figures that tell two texts with the same first words apart. */
const sum = (t) => { let h = 0x811c9dc5; for (const c of t) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0; return (h % 46656).toString(36).padStart(3, '0'); };
/** The same words always give the same id, and nothing else in the list has a say in it: translations are filed under it. `use.take_the_recorder`; what the words alone do not give back gets a checksum. */
export const idOf = (kind, text) => { const s = slug(text.replace(/\{key:[^}]*\}/g, ' ')), cut = s.length > 40 ? s.slice(0, 40).replace(/_[^_]*$/, '') : s; return `${kind}.${cut || 'line'}${cut !== s || !/^[A-Z][a-z0-9]*(?: [a-z0-9]+)*$/.test(text) ? `_${sum(text)}` : ''}`; };
/** A word for what there can be several of. */
const thing = (word) => wordy(word) && !UNITS[word.toLowerCase()];
/** Which blank counts something: `{found} of 5 things`, and not `DUEL {n}`, `{gap} m`, `{a} of {b}`, `{a} OF 3`, `3:{seconds}`; of `{a} to {b} duels` it is the last. */
const JOINS = /^\s+(?:and|or|to|by|than|against)\s/i;
const counts = (parts, blanks) => blanks.map((b, i) => (b.count && !/\.join\(/.test(b.code) && !JOINS.test(parts[i + 1]) && thing(/^\s+(?:more\s+|of\s+[\d.,]+\s*)?([\p{L}'\u2019]+)/iu.exec(parts[i + 1].replace(/^\s+of\s+[\d.,]+\s*(?:$|[^\p{L}\s].*)/isu, ''))?.[1] ?? '') && !/[:/.]$/.test(parts[i]) && !(i === 0 && /^\s*\p{Lu}[\p{L}]*\s$/u.test(parts[0])) && !/^\s+of\s*$/i.test(parts[i + 1]) ? i : -1)).filter((i) => i >= 0);
/** A text that counts two things is two lines, if a comma stands between them: "5 brought out alive, 2 dead". The page puts them together again. */
function apart(t) {
  if (counts(t.parts, t.blanks).length < 2) return [t]; const out = [{ ...t, parts: [''], blanks: [] }];
  t.parts.forEach((p, i) => { const [first, ...more] = p.split(', '); out.at(-1).parts[out.at(-1).parts.length - 1] += first; for (const m of more) out.push({ ...t, parts: [m], blanks: [] }); if (i < t.blanks.length) { out.at(-1).blanks.push(t.blanks[i]); out.at(-1).parts.push(''); } });
  return out.every((x) => counts(x.parts, x.blanks).length < 2 && (x.blanks.length || x.parts[0])) ? out : [t];
}
/** Words the engine hands to a game. */
const lent = (code) => new RegExp(`\\.(?:${Object.keys(LENT).join('|')})\\b`).test(code);
/** What goes into a blank, in words: whoever translates reads no code, and `Math.round(limit)` tells him nothing. What a number measures stands behind it in the line. `chooses`: the forms of the line go by it. */
function goes(b, parts, i, blanks, chooses) {
  if (chooses) return 'the number that chooses the form'; if (/\bclock\(/.test(b.code)) return 'the time of day';
  if (b.count) { const unit = unitOf(/^\s+(?:and|or|to)\s+$/i.test(parts[i + 1]) ? parts[i + 2] : parts[i + 1]), clock = (/:$/.test(parts[i]) || /^:/.test(parts[i + 1])) && blanks.some((x) => /padStart\(2/.test(x.code)); return clock ? 'part of a time, as in 4:05' : `a number${unit ? `, in ${unit}` : ''}`; }
  return /(?:^|[._])name$/i.test(b.code) ? 'a name' : /\.join\(/.test(b.code) ? 'one or more lines of this list, with commas between them' : b.told || lent(b.code) ? 'another line of this list, or a name' : 'words';
}
const PAIRS = [['', 's'], ['', 'es'], ['', 'S'], ['y', 'ies'], ['is', 'are'], ['was', 'were'], ['has', 'have']];
/** "{count} minute" and "{count} minutes": the same but for an ending. */
const twins = (x, y) => { let i = 0; while (i < x.length && x[i] === y[i]) i++; let j = 0; while (j < Math.min(x.length, y.length) - i && x.at(-1 - j) === y.at(-1 - j)) j++; const a = x.slice(i, x.length - j), b = y.slice(i, y.length - j); return PAIRS.some(([p, q]) => (a === p && b === q) || (a === q && b === p)); };

const sourceOf = (dir) => (typeof dir === 'object' ? dir : entryOf(path.resolve(dir)));
/** The groups of the engine's own lines that this game can show. In doubt a group comes along: a line too many is only read, a line too few stays English for ever. */
function groupsOf(code, spec) {
  const has = (re) => re.test(code), call = (...n) => new RegExp(`\\.(?:${n.join('|')})\\s*\\(`).test(code), sets = spec.controls ?? [], own = spec.actions.filter((a) => !a.off).map((a) => a.name), out = ['boot', 'always', 'dev', 'round'], add = (g, yes) => { if (yes) out.push(g); };
  const look = (camera) => { try { return styleFor({ camera, controls: sets.length > 1 ? sets : sets[0] ?? 'walk' }); } catch { return 'tape'; } }, styles = [...new Set(spec.styles?.length ? spec.styles : spec.cameras?.length ? spec.cameras.map(look) : [look(undefined)])]; for (const style of styles) add(`style:${style}`, !!OWN[`style:${style}`]);
  add('gauge:names', styles.some((style) => /^(?:network|race)$/.test(style)) && has(/\.gauge\(\s*["'`](?:battery|light|torch|lamp|tape)["'`]/)); // everywhere else a picture says it
  add('stamp:camcorder', has(/\.stamp\(\s*(?!["'`](?:dashcam|cctv|bodycam))/)); add('stamp:cctv', has(/\.stamp\(\s*(?!["'`](?:dashcam|camcorder|bodycam))/));
  add('note', call('note')); add('note:form', call('note') && has(/["'`]form["'`]/)); add('note:label', call('note') && has(/["'`]label["'`]/)); add('mic', has(/\bui\.voice\b/));
  add('look', sets.some((s) => ['walk', 'shooter', 'camera', 'drive', 'fly'].includes(s))); add('shooter', sets.includes('shooter') || ['aim', 'fire'].every((n) => own.includes(n))); add('drive', sets.includes('drive')); add('fly', sets.includes('fly')); add('two sets', sets.length > 1);
  const squads = [...code.matchAll(/\.squad\s*\(/g)].length, police = has(/["'`](?:police|guard)_?\w*["'`]/), army = has(/["'`](?:soldier|fighter)_?\w*["'`]/);
  const opens = call('opens') || (has(/\bprops\b/) && has(/["'`](?:fridge|refrigerator|stove|cupboard|wall_cupboard|base_cupboard|kitchen_drawers|nightstand|wardrobe|filing_cabinet|file_cabinet|mailbox|letter_?box|dumpster|trash_can|washer|sash_window|curtains|tool_(?:chest|box)|stage_door|sliding_door|fuse_box|breaker_box)["'`]/)); // furniture that opens says so, and that it is locked
  add('doors', has(INDOORS) || opens); add('furniture', opens); add('arrest', call('arrest')); add('wounded', squads || call('wound', 'help') || has(/\bholdsOut\b/)); add('strangers', (spec.nameless || (sets.includes('fly') && spec.pilotless)) && (squads > 0 || call('say', 'order', 'suspect', 'fight', 'fear')));
  add('orders', squads || call('order', 'suspect', 'fight')); add('answers', squads || call('order', 'suspect', 'fight', 'fear')); add('squad', squads); add('squad:police', squads && police); add('squad:army', squads && (army || !police || squads > 1));
  for (const [group, field] of [['together', 'together'], ['challenge', 'challenges'], ['choices', 'choices']]) add(group, has(new RegExp(`\\b${field}\\s*:|[{,]\\s*${field}\\s*[,}]`))); /* { together, challenges } says it as well */ add('race', call('race')); add('crash', has(/\.cause\b/)); if (has(/\.hint\b/) && has(/\bwilderness\b/)) { const land = /\bterrain:\s*["'`](\w+)["'`]/.exec(code)?.[1], known = land && (OWN[`strips:${land}`] ? [`strips:${land}`] : NAMES[land] ? ['strips:'] : null); out.push('strips', ...(known ?? Object.keys(OWN).filter((g) => /^strips:/.test(g)))); }
  return out;
}

/** What the engine itself can show in this game: { id: { text, note, room } }. */
function ownOf(groups, spec) {
  const mine = {}, off = new Set(spec.actions.map((a) => a.name)), labels = (spec.controls ?? []).flatMap((g) => (presets[g] ? Object.entries(presets[g]()).filter(([n]) => !off.has(n)).map(([, d]) => d.label) : [])); if (spec.controls?.includes('fly')) labels.push('Wheel brakes', 'Brakes', 'Gear', 'Flaps', 'Full power', 'Afterburner'); if ((spec.controls ?? []).length > 1) labels.push('Get out');
  for (const [id, text, note, room] of [...groups.flatMap((g) => OWN[g]), ...[...new Set(labels)].map(actionLine)]) mine[id] ??= { text, note, room }; return mine;
}
const roomFor = (l) => Math.max(l.room, ...[l.text].flatMap((x) => (typeof x === 'string' ? [x] : Object.values(x))).map((x) => width(x) + 2));

/**
 * The list of lines of a game: { block, wrong: [{ file, line, what, fix }], guess: names it seems to have, texts: what was found }. `block` is what goes into the page. Works from
 * the source alone, so it is the same in every tool and in every build. `dir`: the game's folder, or { file, text } for a source that is no file.
 *
 * It never throws, and it works in a process of its own (reader.mjs). A source that this reader cannot cope with is the reader's fault and no reason to stop a build: then the page has the
 * lines of the engine, the game's own texts stay as they are written, and `failed` says why. Whoever asks shows that as a hint (`hintOf`).
 */
export async function wordsOf(dir, limit) {
  try { return await ask('words', [typeof dir === 'object' ? { file: dir.file, text: dir.text } : dir], limit); } catch (e) {
    let code = ''; try { code = typeof dir === 'object' ? String(dir.text) : sources(path.resolve(dir)).map((f) => fs.readFileSync(f, 'utf8')).join('\n'); } catch { /* then what every game has will do */ }
    const spec = { words: null, actions: [], controls: [...(/\bcontrols\s*:\s*(\[[^\]]*\]|["'`]\w+["'`])/.exec(code)?.[1] ?? '').matchAll(/\w+/g)].map((m) => m[0]), nameless: true, pilotless: true }, groups = groupsOf(code, spec), lines = {}, notes = {}, max = {};
    for (const [id, l] of Object.entries(ownOf(groups, spec))) { lines[id] = l.text; notes[id] = l.note; if (l.room) max[id] = roomFor(l); }
    return { block: { version: 1, language: 'en', lines, notes, max, names: [] }, wrong: [], doubts: [], guess: [], own: 0, groups, spec, texts: [], failed: `${String(e?.message ?? e).split('\n')[0].slice(0, 200) || 'no reason given'}` };
  }
}
/**
 * An author has named texts by hand, in words.notes, and there are places that this reader could not follow: whether the one settles the other, only he can tell. For `gecam check`, which does
 * not fail by it; '' if there is nothing of the kind.
 */
export const doubtsOf = (words) => (words.doubts.length ? `words.notes names texts that cannot be found in the source. ${words.doubts.length > 1 ? 'These places may be settled' : 'This place may be settled'} by that; if not, the texts there stay English in every language:\n${words.doubts.slice(0, 12).map((w) => `${rel(w.file)}:${w.line}: ${w.what}.\n  Fix: ${w.fix}`).join('\n')}${words.doubts.length > 12 ? `\n... and ${words.doubts.length - 12} more` : ''}` : '');
/** What to tell an author when his texts could not be read, or not all of them; '' if they could. Nothing is broken: the game is the same without it. */
export const hintOf = (words) => (words.failed ? `The list of words for translators could not be made, so the page has none of the game's own texts in it. The game itself is not touched by that, and there is nothing to mend in it: tools/lib/lines.mjs met something it cannot read (${words.failed}).` : words.tired ? `There are more ways than tools/lib/lines.mjs can follow to what ${words.tired.slice(0, 4).map((w) => `${rel(w.file)}:${w.line}`).join(', ')}${words.tired.length > 4 ? ` and ${words.tired.length - 4} more places` : ''} can show, so texts may be missing in the list of words for translators. The game itself is not touched by that. Fix, if one is missing: name it in game(): words: { notes: { 'The words': 'where they stand' } }.` : '');
/** What wordsOf() has done in the other process. */
export async function readWords(dir) {
  const files = [sourceOf(dir)], lines = {}, notes = {}, max = {}, wrong = [], doubts = [], took = new Map(), all = [], lost = [], tired = []; let spec = { words: null, actions: [] }, code = '';
  for (const one of await flat(files)) { const r = read(one); for (const t of r.texts) all.push(t); for (const l of r.lost) lost.push(l); if (r.spec.at) spec = r.spec; code += r.code; for (const w of r.worn) if (!tired.some((x) => x.file === w.file && x.line === w.line)) tired.push(w); }
  const groups = groupsOf(code, spec), at = (t) => ({ file: t.file, line: t.line }), told = new Set(), bad = (t, what, fix, to = wrong) => { const k = `${t.file}:${t.line} ${what}`; if (!told.has(k)) { told.add(k); to.push({ ...at(t), what, fix }); } };
  // ---- the engine's own first, so that a game that says the same shares its line; they stand behind the game's in the list
  const mine = ownOf(groups, spec), words = new Set(), share = (kind, t) => Object.entries(mine).find(([id, l]) => l.text === t && (id.startsWith(`engine.${kind}.`) || (kind === 'action' && id.startsWith('action.'))))?.[0];

  // ---- the game's own
  const said = await speakers(files, new Set(Object.keys(CAST))).catch(() => ({ lines: [] })), who = new Map(); // without them the notes do not say who speaks
  for (const l of said.lines) if (l.text) { const t = spokenOnly(l.text), w = who.get(t) ?? { by: new Set(), voices: new Set(), how: new Set() }, by = l.people.map((q) => q.called?.[0] ?? (q.player ? 'the player' : null)).filter(Boolean); for (const q of by) w.by.add(q); if (!by.length) for (const v of l.voices) w.voices.add(v.replace(/_/g, ' ')); if (l.moods.length === 1 && l.moods[0] !== 'calm') w.how.add(l.moods[0]); if (l.loud?.length === 1 && l.loud[0]) w.how.add('shouting'); if (l.radio) w.how.add({ phone: 'from a tape or a telephone', intercom: 'over the intercom', megaphone: 'through a megaphone', tv: 'on television' }[l.radio] ?? 'over the radio'); if (/\[whisper\]/.test(l.text)) w.how.add('whispering'); who.set(t, w); }
  const add = (id, text, note, room, t) => { const had = lines[id], long = room ? Math.max(...[text].flatMap((x) => (typeof x === 'string' ? [x] : Object.values(x))).map(width)) : 0; if (long > (t.room ?? (FREE.test(t.kind) ? Infinity : room))) bad(t, `${json(text)} has ${long} letters, and there is room for ${t.room ?? room}`, 'say it shorter: many languages need a third more.'); if (had !== undefined) { if (json(had) === json(text)) return; const forms = (l) => (typeof l === 'string' ? { other: l } : l), [a, b] = [forms(had), forms(text)], [big, small] = Object.keys(b).length > Object.keys(a).length ? [b, a] : [a, b]; if (Object.values(small).every((x) => Object.values(big).includes(x))) { lines[id] = big === b ? text : had; return; } bad(t, `the same sentence stands here with other forms than elsewhere: ${json(had)} and ${json(text)}`, 'write both with the same forms, or change a word in one of them.'); return; } lines[id] = text; notes[id] = note; if (room) max[id] = Math.max(room, ...[text].flatMap((x) => (typeof x === 'string' ? [x] : Object.values(x))).map((x) => width(x) + 2)); took.set(id, t); };
  const seen = new Map(), forms = new Map();
  for (const raw of all) for (const t of apart(raw)) {
    if (t.kind === 'place' || (t.kind === 'draw' && spec.words?.signs)) continue; const kind = AS[t.kind] ?? t.kind; const used = new Map(), names = t.blanks.map((b) => { const k = used.get(b.name) ?? 0; used.set(b.name, k + 1); return k ? `${b.name}_${k + 1}` : b.name; });
    // Braces that stand in the text itself name a button.
    let text = t.parts.map((p) => p.replace(NAMED, (_, n, way = '') => `{key:${n}${way}}`)).reduce((x, p, i) => `${x}{${names[i - 1]}}${p}`); if (kind === 'say') text = spokenOnly(text); text = text.trim(); if (!wordy(text)) continue;
    const q = { t, kind, text, names, blanks: t.blanks, counts: counts(t.parts, t.blanks) };
    if (t.form) { const set = forms.get(t.form.of) ?? { ...q, forms: {} }; set.forms[t.form.name] = text; forms.set(t.form.of, set); continue; } // the author has written the forms himself
    const key = `${kind}|${text}`, had = seen.get(key); if (!had) seen.set(key, q); else { had.t.row ??= t.row; had.t.by ??= t.by; }
  }
  // A list names what is shown elsewhere as well, the places of the game or its tasks: the page finds them by their words, and nobody has to translate them twice. Words for a blank are another matter.
  const elsewhere = new Set([...seen.values()].filter((q) => !q.t.shares && !/^(?:dev|word)$/.test(q.kind)).map((q) => q.text)), single = [...seen.values()].filter((q) => !q.t.shares || !elsewhere.has(q.text)), done = new Set();
  const low = new Set(single.flatMap((q) => plain(q.text).match(/(?<![.!?]\s|^)\b[a-z]{3,}\b/g) ?? [])), called = new Set(all.filter((t) => ['name', 'who', 'by', 'car', 'place'].includes(t.kind) && !t.blanks.length).map((t) => t.parts[0].trim())), proper = (n) => /^\p{Lu}/u.test(n) && !n.split(/[\s,]+/).some((w) => low.has(w.toLowerCase()) || /^(?:the|on|an?|you|radio|tape|voice|man|woman)$/i.test(w));
  /** Whom a translator should hear: the row of the table says it best, then what is known of the call; three or more are nobody. */
  const speaker = (t, w) => { const named = (n) => [...called].find((c) => c.toLowerCase() === n.toLowerCase()) ?? [...called].find((c) => c.toLowerCase().startsWith(`${n.toLowerCase()} `)) ?? n.charAt(0).toUpperCase() + n.slice(1), l = [...(w?.by ?? [])]; return t.row ? [named(t.row)] : l.length && l.length < 3 ? l : t.by ? [t.by] : w?.voices.size === 1 ? [`a voice without a name (${[...w.voices][0]})`] : []; };
  const put = (q, text, counted) => {
    const id = idOf(q.kind, typeof text === 'string' ? text : text.other ?? Object.values(text)[0]), one = typeof text === 'string' ? text : text.other ?? Object.values(text)[0]; if (share(q.kind, one)) return; words.add(one);
    const w = q.kind === 'say' ? who.get(q.text) : null, by = speaker(q.t, w), how = [...new Set([...(w?.how ?? []), ...(q.t.how ? [q.t.how] : [])])], stay = q.names.map((n, i) => `{${n === counted ? 'count' : n}} is ${goes(q.blanks[i], q.t.parts, i, q.blanks, n === counted)}`), alone = q.blanks.length ? null : unitOf(q.text), just = alone && new RegExp(`^\\W*(?:${Object.keys(UNITS).map((u) => u.replace(/\W/g, '\\$&')).join('|')})\\W*$`, 'i').test(q.text); let note = q.kind === 'say' ? `Said${by.length ? ` by ${by.join(' or ')}` : ''}${how.length ? `, ${how.join(', ')}` : ''}.` : q.t.about ?? KIND[q.kind][0];
    if (just) note += ` A unit: ${alone}.`; if (stay.length) note += ` ${stay.join('; ')}.`; add(id, text, note, KIND[q.kind][1], q.t);
  };
  for (const q of forms.values()) put(q, Object.fromEntries(Object.entries(q.forms)), 'count');
  for (const q of single) {
    if (done.has(q)) continue; if (q.counts.length > 1) bad(q.t, `two things are counted in one text, which other languages cannot say: ${json(q.text)}`, 'make two texts of it, or put a comma between them: "5 brought out alive, 2 dead".'); if (q.counts.length !== 1) { put(q, q.text); continue; }
    const n = q.names[q.counts[0]], as = (x) => x.replace(`{${n}}`, '{count}'), twin = single.find((o) => o !== q && !done.has(o) && o.kind === q.kind && o.t.file === q.t.file && o.t.line === q.t.line && twins(q.text, o.text)); let one = as(q.text), other = one; if (twin) { done.add(twin); const o = as(twin.text); [one, other] = o.length > one.length ? [one, o] : [o, one]; }
    put(q, { one, other }, n);
  }

  // ---- names, notes and the brief: what only the author knows
  const lands = /\bwilderness\b/.test(code) && !all.some((t) => t.kind === 'place') ? [...Object.entries(NAMES).filter(([k]) => { const l = /\bterrain:\s*["'`](\w+)["'`]/.exec(code)?.[1]; return !l || k === l; }).flatMap(([, v]) => Object.values(v).flat()), ...MADE] : [], guess = [...called].filter(proper), names = [...new Set([...(spec.words?.names ?? guess), ...lands])];
  /** Texts with a note of the author's own, and whether he has named some that nobody could find. Which of the places that this reader could not follow are settled by that, only he can tell. */
  const noted = new Set(), named = [];
  for (const [key, note] of Object.entries(spec.words?.notes ?? {})) { const at = (t) => Object.keys(lines).find((i) => [lines[i]].flatMap((l) => (typeof l === 'string' ? [l] : Object.values(l))).includes(t)), whole = lines[key] !== undefined || at(key), text = key.replace(NAMED, (tag, n, way = '') => (whole ? tag : `{key:${n}${way}}`)), id = lines[key] !== undefined ? key : at(text); if (id) { noted.add(text); notes[id] = `${note.replace(/([^.!?])$/, '$1.')} ${notes[id]}`; } else { named.push(text); add(idOf('word', text), text, note, null, spec.words.at); } } // a text nobody could find in the source gets into the list by its note
  const own = Object.keys(lines).length;
  for (const [id, l] of Object.entries(mine)) if (lines[id] === undefined) { lines[id] = l.text; notes[id] = l.note; if (l.room) max[id] = roomFor(l); }
  for (const [id, l] of Object.entries(lines)) if (typeof l === 'string' && names.includes(l)) notes[id] += ' A proper name.';

  // ---- what an author should look at
  const known = (c) => lent(c) || (/\.name\b/.test(c) && /\bwilderness\b/.test(code));
  // Has he named what comes out there? Then it is settled. `like`: what stands around the gaps; of a text that grows in a loop only its beginning is certain.
  const settled = (like, loop = false) => like.some((parts) => named.some((t) => (loop ? wordy(parts[0]) && t.startsWith(parts[0].trim()) : wordy(parts.join(' ')) && new RegExp(`^${parts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^]+')}$`, 'i').test(t)))), to = named.length ? doubts : wrong;
  for (const l of lost) if (l.kind === 'draw' && spec.words?.signs) continue; else if (l.like && settled(l.like, l.glue === 'a loop')) continue; else if (l.glue !== undefined) bad(l, `this text is put together from pieces ${l.glue === 'a loop' ? 'in a loop' : `with ${json(l.glue)} between them`}, and nobody could translate it: ${l.code}`, "write every sentence whole, or show a list with commas: `Still to do: ${rooms.join(', ')}`. If it has to be so, name what can come out of it in game(): words: { notes: { 'The whole sentence': 'where it stands' } }.", to); else if (!known(l.code)) bad(l, `what ${{ use: 'this button', say: 'is said', write: 'is written', draw: 'is drawn' }[l.kind] ?? `the ${l.kind.replace('_', ' ')}`} ${/^(?:say|write|draw)$/.test(l.kind) ? 'here' : 'shows'} cannot be told from the source: ${l.code}`, "write the words where they are shown, or in a table that is read there. If that cannot be, name them in game(): words: { notes: { 'The words': 'where they stand' } }.", to);
  for (const q of single) if (!noted.has(q.text) && !settled([q.t.parts])) q.blanks.forEach((b, i) => { if (!b.count && !b.told && !known(b.code)) bad(q.t, `what goes into {${q.names[i]}} of ${json(q.text)} cannot be told from the source: ${b.code}`, "take it from a table in the source, or name its words in game(): words: { notes: { 'The words': 'what they are' } }.", to); });
  const block = { version: 1, language: 'en', lines, notes, max, names, ...(spec.words?.brief ? { brief: spec.words.brief } : {}), ...(spec.words?.wordPlay ? { wordPlay: true } : {}) };
  return { block, wrong, doubts, guess, own, groups, spec, texts: all.map(({ kind, parts, blanks, file, line, guess: g }) => ({ kind, parts, blanks, file, line, ...(g ? { guess: g } : {}) })), ...(tired.length ? { tired } : {}) };
}
/** What is missing before the words of a game could be handed to a translator, for `gecam check` and `gecam test`: [{ file, line, what, fix }]. */
export async function wrongWords(dir, words = null) {
  const r = words ?? (await wordsOf(dir)); if (r.failed) return []; const w = r.spec.words, at = w?.at ?? r.spec.at ?? { file: sourceOf(dir), line: 1 }, out = [...r.wrong], bad = (what, fix) => out.push({ ...at, what, fix }), own = path.resolve(import.meta.dirname, '../templates');
  const names = `names: [${r.guess.map((n) => json(n).replace(/^"(.*)"$/, "'$1'")).join(', ')}]`;
  if (!w?.brief) bad('the brief for whoever translates the game one day is missing', `write it into game(), some sentences: what the game is and its tone, who talks and how, whether the player is a man or a woman, and what is meant as a joke and why. words: { brief: '...', ${names} }. Nothing gets translated by it.`);
  else if (fs.readdirSync(own).some((f) => { const t = fs.readFileSync(path.join(own, f), 'utf8').replace(/\\/g, ''); return t.includes(w.brief) && !t.includes(`title: '${r.spec.title}'`); })) bad('the brief for translators is still the one of the starter', 'say what your own game is: words: { brief: ... }.');
  if (w && !w.names) bad('nobody has said which words are proper names', `list people, places and invented things as they are written, or none: ${names}. Names made of ordinary words (The Dentist) stay off the list and are translated.`);
  return out;
}
/** The block as it stands in the page: JSON in which no line can end the script early. */
export const tagOf = (block) => `<script type="application/json" id="game-lines">${json(block).replace(/</g, '\\u003c')}</script>`;
/** The tag for the head of a game's page. It belongs behind the session client and the catalogue's tags, and before every other script. */
export async function linesBlock(dir) { return tagOf((await wordsOf(dir)).block); }

/**
 * Somebody may have put translations into the page that a build is about to replace, or into the packaged one: "game-translations", right behind our block. We never write one; it is only
 * carried along. `pages`: a file or several, the one that counts most last. That is the packaged page, which is handed in and corrected; every build writes game.html anew with what it found
 * there, so a newer date says nothing. What only another page has is kept, and what it says differently is told. What lies beside the game (translate.mjs) comes before all of it.
 * Lines that are gone from the original go, and so do those whose {tags} no longer fit, and those whose English was another one in that page: one form of a plural may change and the line's name stay. { tag, note } or null.
 */
export function carried(pages, block) {
  const found = [...new Set([pages].flat())].filter((f) => f && fs.existsSync(f)).flatMap((file) => {
    const html = fs.readFileSync(file, 'utf8'), head = html.slice(0, Math.max(0, html.indexOf('<body'))), part = (id) => new RegExp(`<script\\b([^>]*\\bid\\s*=\\s*["']?${id}\\b[^>]*)>([\\s\\S]*?)<\\/script\\s*>`, 'i').exec(head), m = part('game-translations'); if (!m) return [];
    let all, from = {}; try { all = JSON.parse(m[2]); } catch { all = null; } try { from = JSON.parse(part('game-lines')[2]).lines ?? {}; } catch { /* a page that does not say what it was translated from */ } return [{ file, from, attrs: m[1], all: all && typeof all === 'object' && !Array.isArray(all) ? all : null }];
  }), good = found.filter((x) => x.all), names = (l) => l.map((x) => rel(x.file)).join(' and '), lost = found.length > good.length ? `the translations in ${names(found.filter((x) => !x.all))} cannot be read and were left out` : '';
  if (!good.length) return lost ? { tag: '', note: lost } : null; const all = {}, unlike = {}, ever = {}, linesOf = (t) => (t && typeof t === 'object' && t.lines && typeof t.lines === 'object' ? t.lines : null);
  for (const x of good) for (const [lang, t] of Object.entries(x.all)) { const was = linesOf(all[lang]), its = linesOf(t), is = its && Object.fromEntries(Object.entries(its).filter(([id]) => !Object.hasOwn(x.from, id) || json(x.from[id]) === json(block.lines[id]))), n = was && is ? Object.keys(is).filter((id) => Object.hasOwn(was, id) && json(was[id]) !== json(is[id])).length : 0; if (n) unlike[lang] = (unlike[lang] ?? 0) + n; if (its) ever[lang] = new Set([...(ever[lang] ?? []), ...Object.keys(its)]); all[lang] = was && is ? { ...all[lang], ...t, lines: { ...was, ...is } } : is ? { ...t, lines: is } : t; }
  const tags = (l) => new Set([l].flatMap((x) => (typeof x === 'string' ? [x] : Object.values(x ?? {}))).flatMap((t) => String(t).match(/\{[^{}]*\}/g) ?? [])), ids = Object.keys(block.lines).filter((id) => !id.startsWith('dev.')), told = [], out = {};
  for (const [lang, t] of Object.entries(all)) { const had = linesOf(t) && Object.entries(t.lines); if (!had) { out[lang] = t; continue; } const lines = Object.fromEntries(had.filter(([id, l]) => Object.hasOwn(block.lines, id) && [...tags(l)].every((x) => tags(block.lines[id]).has(x)))), n = Object.keys(lines).length; out[lang] = { ...t, lines }; told.push(`${lang} ${n} lines${ever[lang].size > n ? `, ${ever[lang].size - n} gone or said in other words now` : ''}${ids.some((id) => !Object.hasOwn(lines, id)) ? `, ${ids.filter((id) => !Object.hasOwn(lines, id)).length} still English` : ''}`); }
  return { all: out, tag: `<script${good.at(-1).attrs}>${json(out).replace(/</g, '\\u003c')}</script>`, note: `translations taken along from ${names(good)}: ${told.join('; ') || 'an empty block'}${Object.keys(unlike).length ? `; they do not say the same (${Object.entries(unlike).map(([l, n]) => `${l} ${n} lines`).join(', ')}), and ${rel(good.at(-1).file)} counts` : ''}${lost ? `; ${lost}` : ''}` };
}

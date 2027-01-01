// Who says what? Reads a game's source, follows variables, fields, tables and helper functions, and tells for every person.say() and g.sound.speak() which
// sentences it can say and who the speakers are. Knows nothing of voices.mjs; that one asks here.
import fs from 'node:fs'; import path from 'node:path'; import { build } from 'esbuild';

// ------------------------------------------------------------------------------------------------ from source to a tree
/** The game's own files and nothing else: neither the engine nor three.js. */
const OWN = { name: 'own', setup(b) { b.onResolve({ filter: /^[^./]/ }, (a) => (a.kind === 'entry-point' || path.isAbsolute(a.path) ? null : { path: a.path, external: true })); } };
/** All files of a game as one plain script without types, and a function from a place in it back to file and line. */
export async function flat(files) {
  const real = files.filter((f) => typeof f === 'string'), given = files.filter((f) => typeof f !== 'string'), entry = real.filter((f) => /(^|[\\/])game\.(ts|js|mjs)$/.test(f)), out = [];
  const o = { bundle: true, write: false, format: 'esm', platform: 'neutral', target: 'esnext', plugins: [OWN], sourcemap: 'external', outfile: 'all.js', treeShaking: false, charset: 'utf8', legalComments: 'none', logLevel: 'silent', loader: Object.fromEntries(['.png', '.jpg', '.webp', '.avif', '.glb', '.wav', '.opus', '.txt', '.css'].map((e) => [e, 'empty'])) };
  for (const f of [...(entry.length ? entry : real), ...given]) {
    const r = await build({ ...o, ...(typeof f === 'string' ? { entryPoints: [f] } : { stdin: { contents: f.text, sourcefile: f.file, loader: 'ts', resolveDir: process.cwd() } }) }), text = r.outputFiles.find((x) => x.path.endsWith('.js')).text, map = JSON.parse(r.outputFiles.find((x) => x.path.endsWith('.map')).text), dir = path.dirname(r.outputFiles[0].path), starts = [0];
    for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1); const rows = mappings(map.mappings);
    out.push({ text, where(at) { let a = 0, b = starts.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (starts[m] <= at) a = m; else b = m - 1; } let hit = null; for (let l = a; l >= 0 && !hit; l--) for (const s of rows[l] ?? []) if (l < a || s[0] <= at - starts[a]) hit = s; if (!hit) return { file: typeof f === 'string' ? f : f.file, line: 1 }; const src = map.sources[hit[1]]; return { file: typeof f === 'string' ? path.resolve(dir, src) : f.file, line: hit[2] + 1 }; } });
  }
  return out;
}
/** The "mappings" of a source map: for each line of the script a list of [column, file, line]. */
function mappings(text) {
  const B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; let file = 0, line = 0;
  return text.split(';').map((row) => { let col = 0; const out = []; for (const seg of row.split(',')) { if (!seg) continue; const v = []; let x = 0, s = 0; for (const c of seg) { const d = B.indexOf(c); x |= (d & 31) << s; s += 5; if (!(d & 32)) { v.push(x & 1 ? -(x >>> 1) : x >>> 1); x = s = 0; } } col += v[0]; if (v.length > 2) { file += v[1]; line += v[2]; out.push([col, file, line]); } } return out; });
}

const BINARY = { '**': 14, '*': 13, '/': 13, '%': 13, '+': 12, '-': 12, '<<': 11, '>>': 11, '>>>': 11, '<': 10, '>': 10, '<=': 10, '>=': 10, in: 10, instanceof: 10, '==': 9, '!=': 9, '===': 9, '!==': 9, '&': 8, '^': 7, '|': 6, '&&': 5, '||': 4, '??': 4 };
const ESC = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0', '\n': '' }, unescape = (t) => t.replace(/\\(u\{([0-9a-fA-F]+)\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|\r\n|[\s\S])/g, (_, e, a, b, c) => (a || b || c ? String.fromCodePoint(parseInt(a || b || c, 16)) : ESC[e] ?? e));
/**
 * A small parser for plain JavaScript as esbuild prints it. Nodes are { t: kind, at: place, scope, fn } and a few fields each. Declarations are kept in their scope:
 * { init } a value, { of } an element of a list, { param, index } a parameter; `path` leads into it when it was taken apart. A call knows under which conditions it is
 * reached: `guard` is a chain of { test, yes, up }. `x += y` is a node 'grow': a sum where a text is involved. It and every declaration know the innermost loop round them.
 */
export function parse(src) {
  let i = 0, scope = { up: null, vars: new Map() }, fn = null, guard = null, loop = null; const top = scope, calls = [], fields = new Map(), sets = [], fns = [], moves = new Set();
  const WS = /(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*/y, ID = /[\p{ID_Start}$_#][\p{ID_Continue}$\u200c\u200d]*/uy, NUM = /(?:0[xXbBoO][\da-fA-F_]+|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d+)?)n?/y, RE = /\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/[a-z]*/y, OP = /\*\*|>>>|<<|>>|&&|\|\||\?\?|[=!]==?|[<>]=?|[-+*/%&|^]/y, SET = /(?:\*\*|>>>|<<|>>|&&|\|\||\?\?|[-+*/%&|^])?=(?![=>])/y;
  const hit = (re) => { re.lastIndex = i; return re.exec(src)?.[0] ?? null; }, skip = () => { WS.lastIndex = i; WS.exec(src); if (WS.lastIndex > i) i = WS.lastIndex; }, word = () => { skip(); return hit(ID); }, eat = (p) => { skip(); if (!src.startsWith(p, i)) return false; i += p.length; return true; }, take = (w) => { if (word() !== w) return false; i += w.length; return true; };
  const oops = (what) => { throw new SyntaxError(`${what} expected at ${i}: ${src.slice(Math.max(0, i - 40), i)}>>>${src.slice(i, i + 40)}`); }, need = (p) => { if (!eat(p)) oops(p); }, node = (t, at, more) => ({ t, at, scope, fn, ...more }), end = () => { skip(); return i >= src.length; };
  const field = (name, value) => { const l = fields.get(name); if (l) l.push(value); else fields.set(name, [value]); }, named = (v, name) => { if (v && typeof v === 'object') (v.named ??= []).push(name); };
  const declare = (name, d) => { d.loop = loop; d.fn = fn; const l = scope.vars.get(name); if (l) l.push(d); else scope.vars.set(name, [d]); if (d.init && !d.path) named(d.init, name); };
  /** What is read here happens only if `test` is true, or only if it is not. */
  const under = (test, yes, f) => { const was = guard; guard = { test, yes, up: was }; try { return f(); } finally { guard = was; } }, block = (f) => { const was = guard; try { return f(); } finally { guard = was; } };
  const around = (f) => { const was = loop; loop = { up: was }; try { return f(); } finally { loop = was; } };
  const inside = (f) => { const was = scope; scope = { up: was, vars: new Map() }; try { return f(); } finally { scope = was; } };

  // Patterns: names with the way that leads to them.
  function pattern(way = []) {
    skip(); const out = [];
    if (eat('{')) { while (!eat('}')) { if (eat('...')) out.push(...pattern(way)); else { let key; if (eat('[')) { assign(); need(']'); key = '*'; } else key = name(); if (eat(':')) out.push(...pattern([...way, key])); else { const q = { name: key, path: [...way, key] }; out.push(q); if (eat('=')) q.lone = assign(); } } eat(','); } }
    else if (eat('[')) { let k = 0; while (!eat(']')) { if (eat(',')) { k++; continue; } if (eat('...')) out.push(...pattern(k ? [...way, { from: k }] : way)); else out.push(...pattern([...way, k])); k++; eat(','); } }
    else { const w = word(); if (!w) oops('a name'); i += w.length; out.push({ name: w, path: way }); }
    skip(); if (src[i] === '=' && src[i + 1] !== '=' && src[i + 1] !== '>') { i++; const d = assign(); for (const o of out) o.other = d; } return out;
  }
  /** `other`: what the whole pattern is if nothing is handed over; `lone`: what this one name is if the entry is missing, `{ title = 'THE END' }`. */
  const bind = (list, d) => { for (const p of list) declare(p.name, { ...d, path: p.path.length ? p.path : undefined, other: p.other, ...(p.lone ? { lone: p.lone } : {}) }); };
  function name() { skip(); const c = src[i]; if (c === '"' || c === "'") return string(); const n = hit(NUM); if (n) { i += n.length; return String(Number(n)); } const w = word(); if (!w) oops('a name'); i += w.length; return w; }
  function string() { const q = src[i], from = ++i; while (src[i] !== q) { if (i >= src.length) oops(q); i += src[i] === '\\' ? 2 : 1; } return unescape(src.slice(from, i++)); }

  function func(at, more = {}) {
    const f = node('fn', at, { params: [], returns: [], outer: fn, ...more }); fns.push(f); const was = fn;
    inside(() => { fn = f; f.scope = scope; need('('); let k = 0; while (!eat(')')) { const rest = eat('...'), list = pattern(); if (rest) f.rest = k; f.params.push(list); bind(list, { param: f, index: k++, rest }); eat(','); } body(f); fn = was; }); return f;
  }
  function body(f) { need('{'); block(() => { while (!eat('}')) statement(); }); void f; }
  function arrow(at) {
    const f = node('fn', at, { params: [], returns: [], outer: fn, arrow: true }); fns.push(f); const was = fn;
    inside(() => { fn = f; f.scope = scope; if (eat('(')) { let k = 0; while (!eat(')')) { const rest = eat('...'), list = pattern(); if (rest) f.rest = k; f.params.push(list); bind(list, { param: f, index: k++, rest }); eat(','); } } else { const list = pattern(); f.params.push(list); bind(list, { param: f, index: 0 }); } need('=>'); skip(); if (src[i] === '{') body(f); else f.returns.push(assign()); fn = was; }); return f;
  }
  /** Does an arrow function begin here? Looks for `=>` behind the bracket that closes this one. */
  function arrowAhead() {
    skip(); if (src[i] !== '(') { const w = word(); if (!w || /^(?:function|class|new|yield|await|typeof|void|delete|this|super)$/.test(w)) return false; const was = i; i += w.length; skip(); const yes = src.startsWith('=>', i); i = was; return yes; }
    let d = 0, k = i; for (; k < src.length; k++) { const c = src[k]; if (c === '(' || c === '[' || c === '{') d++; else if (c === ')' || c === ']' || c === '}') { if (!--d) break; } else if (c === '"' || c === "'" || c === '`') { for (k++; src[k] !== c && k < src.length; k++) if (src[k] === '\\') k++; } else if (c === '/' && src[k + 1] === '/') { k = src.indexOf('\n', k); if (k < 0) return false; } else if (c === '/' && src[k + 1] === '*') k = src.indexOf('*/', k) + 1; else if (c === '/' && /[=(,:;!&|?{}[+\-*%<>~^]\s*$/.test(src.slice(Math.max(0, k - 6), k))) { RE.lastIndex = k; const m = RE.exec(src); if (m) k += m[0].length - 1; } }
    const was = i; i = k + 1; skip(); const yes = src.startsWith('=>', i); i = was; return yes;
  }

  const expr = () => { const at = i, e = assign(); skip(); if (src[i] !== ',') return e; const list = [e]; while (eat(',')) list.push(assign()); return node('seq', at, { list }); };
  function assign() {
    skip(); const at = i; if (word() === 'async') { const was = i; i += 5; skip(); if (word() !== 'function' && arrowAhead()) return arrow(at); i = was; }
    if (arrowAhead()) return arrow(at);
    if (word() === 'yield') { i += 5; const star = eat('*'); skip(); return node('pass', at, { a: /[)\]},;:]/.test(src[i] ?? ';') ? null : assign(), star }); }
    let a = binary(0); skip(); if (src[i] === '?' && src[i + 1] !== '?' && !(src[i + 1] === '.' && !/\d/.test(src[i + 2]))) { i++; const b = under(a, true, assign); need(':'); return node('any', at, { list: [b, under(a, false, assign)], test: a }); }
    const left = src.slice(at, i).trim(), s = hit(SET); if (!s) return a; i += s.length; const from = i, b = assign(), grow = s === '+=' ? node('grow', at, { a, b, loop, sum: node('sum', at, { a, b, codes: [left, src.slice(from, i).trim()] }) }) : null; if (grow) grow.sum.grow = grow;
    sets.push({ to: a, value: grow ?? b, loop }); moved(a); return node('any', at, { list: grow ? [grow] : s === '=' ? [b] : [a, b] });
  }
  /** Something is assigned to it somewhere: what it is depends on when one asks. */
  const moved = (e) => { if (e?.t === 'mem') moves.add('.' + e.p); else if (e?.t === 'id') moves.add(e.name); };
  let noIn = false;
  function binary(least) {
    skip(); const from = i; let a = unary(); for (;;) {
      skip(); let op = hit(OP); if (!op) { const w = word(); op = w === 'instanceof' || (w === 'in' && !noIn) ? w : null; } if (!op || op === '=' || op === '!' || hit(SET)) return a; const p = BINARY[op]; if (p === undefined || p <= least) return a;
      const at = i, left = a, next = () => binary(op === '**' ? p - 1 : p); i += op.length; const b = op === '&&' ? under(left, true, next) : op === '||' ? under(left, false, next) : next();
      a = op === '||' ? node('any', at, { list: [left, b], or: [left, b] }) : op === '??' ? node('any', at, { list: [left, b], first: true }) : op === '&&' ? node('any', at, { list: [b], and: [left, b] }) : op === '+' ? node('sum', at, { a: left, b, codes: [src.slice(from, at).trim(), src.slice(at + 1, i).trim()] }) : /^[=!]==?$/.test(op) ? node('is', at, { a: left, b, not: op[0] === '!' }) : node('none', at, {});
    }
  }
  function unary() {
    skip(); const at = i, c = src[i]; if (c === '!' || c === '~' || ((c === '+' || c === '-') && src[i + 1] !== '=')) { const twice = src[i + 1] === c && c !== '!' && c !== '~'; i += twice ? 2 : 1; const a = unary(); if (twice) moved(a); return node('none', at, c === '!' ? { a, no: true } : {}); }
    const w = word(); if (w === 'typeof' || w === 'void' || w === 'delete') { i += w.length; unary(); return node('none', at, {}); } if (w === 'await') { i += 5; return node('pass', at, { a: unary() }); }
    const e = chain(primary(), true); if (src.startsWith('++', i) || src.startsWith('--', i)) { i += 2; moved(e); } return e;
  }
  function args() { const list = []; need('('); while (!eat(')')) { skip(); const at = i; list.push(eat('...') ? node('spread', at, { a: assign() }) : assign()); list.first ??= src.slice(at, i); eat(','); } return list; }
  function chain(e, call) {
    for (;;) {
      skip(); const at = i; let maybe = false; if (src.startsWith('?.', i) && !/\d/.test(src[i + 2])) { i += 2; maybe = true; skip(); }
      const c = src[i]; if (c === '[') { i++; const k = keep(expr); need(']'); e = node('idx', at, { o: e, k }); } else if (c === '(' && (call || maybe)) { const a = keep(args); e = node('call', at, { f: e, args: a, guard }); a.forEach((x, k) => { if (x.t === 'fn') x.passed = { call: e, index: k }; }); calls.push(e); } else if (c === '`') { const q = template(); e = node('call', at, { f: e, args: [q], guard }); }
      else if (c === '.' || maybe) { if (!maybe) i++; const p = word(); if (!p) oops('a name'); i += p.length; e = node('mem', at, { o: e, p }); } else return e;
    }
  }
  /** Inside brackets `in` is an operator again, also in the head of a for loop. */
  function keep(f) { const was = noIn; noIn = false; try { return f(); } finally { noIn = was; } }
  function template() { const at = i++, parts = [], list = [], codes = []; let from = i; for (;;) { if (i >= src.length) oops('`'); const c = src[i]; if (c === '\\') { i += 2; continue; } if (c === '`') { parts.push(unescape(src.slice(from, i++))); break; } if (c === '$' && src[i + 1] === '{') { parts.push(unescape(src.slice(from, i))); i += 2; const c0 = i; list.push(keep(expr)); skip(); codes.push(src.slice(c0, i).trim()); need('}'); from = i; continue; } i++; } return list.length ? node('mix', at, { parts, list, codes }) : node('str', at, { v: parts[0] }); }
  const put = (box, child, key) => { child.box ??= { node: box, key }; };
  function primary() {
    skip(); const at = i, c = src[i];
    if (c === '(') { i++; const e = keep(expr); need(')'); return e; } if (c === '"' || c === "'") return node('str', at, { v: string() }); if (c === '`') return template();
    if (c === '[') { i++; const a = node('arr', at, { list: [] }); keep(() => { while (!eat(']')) { if (eat(',')) continue; const p = i, x = eat('...') ? node('spread', p, { a: assign() }) : assign(); put(a, x, a.list.length); (a.codes ??= []).push(src.slice(p, i).trim()); a.list.push(x); eat(','); } }); return a; }
    if (c === '{') { i++; const o = node('obj', at, { props: [] }); keep(() => { while (!eat('}')) { member(o); eat(','); } }); return o; }
    if (c === '/') { const r = hit(RE); if (!r) oops('a pattern'); i += r.length; return node('none', at, { re: r }); } const n = hit(NUM); if (n) { i += n.length; return node('num', at, { v: Number(n.replace(/[n_]/g, '')) }); }
    const w = word(); if (!w) oops('a value');
    if (w === 'function' || (w === 'async' && /^async\s+function\b/.test(src.slice(i, i + 40)))) { if (w === 'async') { i += 5; skip(); } i += 8; eat('*'); skip(); let own = null; if (src[i] !== '(') { own = word(); i += own.length; } return func(at, { name: own }); }
    if (w === 'class') return klass(); i += w.length;
    if (w === 'new') { if (eat('.')) { i += word().length; return node('none', at, {}); } const f = chain(primary(), false); skip(); const e = node('new', at, { f, args: src[i] === '(' ? args() : [], guard }); calls.push(e); return e; }
    if (w === 'import') { if (eat('.')) i += word().length; return node('none', at, {}); } if (w === 'true' || w === 'false') return node('bool', at, { v: w === 'true' }); if (w === 'null') return node('none', at, {}); if (w === 'this' || w === 'super') return node('this', at, {});
    return node('id', at, { name: w });
  }
  /** One entry of an object or a class. */
  function member(o, isClass = false) {
    skip(); const at = i; if (!isClass && eat('...')) { o.props.push({ key: null, value: assign() }); return; } if (isClass && eat(';')) return; let kind = '';
    for (;;) { const w = word(); if (!w || !/^(?:get|set|async|static)$/.test(w)) break; const was = i; i += w.length; skip(); if (/[(,:}=;]/.test(src[i] ?? '')) { i = was; break; } if (w === 'static' && src[i] === '{') { body(); return; } kind = w; }
    eat('*'); let key; skip(); if (eat('[')) { const k = assign(); need(']'); key = k.t === 'str' ? k.v : '*'; } else key = name(); skip(); let value;
    if (src[i] === '(') { value = func(at, { name: key, method: true, klass: isClass }); if (kind === 'get') value = value.returns.length > 1 ? node('any', at, { list: value.returns }) : value.returns[0] ?? node('none', at, {}); else if (kind === 'set') return; } else if (isClass) { value = eat('=') ? assign() : node('none', at, {}); eat(';'); } else if (eat(':')) value = assign(); else { value = node('id', at, { name: key }); if (eat('=')) assign(); }
    put(o, value, key); if (value.t !== 'id') named(value, key); o.props.push({ key, value }); field(key, value);
  }
  function klass() { const at = i; i += 5; let own = null; skip(); if (src[i] !== '{' && word() !== 'extends') { own = word(); i += own.length; } let base = null; if (take('extends')) base = chain(primary(), true); const k = node('class', at, { name: own, base, props: [] }); need('{'); while (!eat('}')) member(k, true); return k; }

  function declarations() { do { const list = pattern(), at = i; void at; const first = list[0], init = first?.other && list.every((p) => p.other === first.other) ? first.other : null; bind(list.map((p) => ({ ...p, other: undefined })), init ? { init } : {}); if (init) init.at ??= at; } while (eat(',')); }
  /** Says whether whatever stands behind it in the block is never reached: `if (p !== ray) return;`. */
  function statement() {
    skip(); const at = i, c = src[i]; if (c === '{') { i++; let left = false; inside(() => block(() => { while (!eat('}')) left = statement() || left; })); return left; } if (c === ';') { i++; return false; } const w = word();
    const head = () => { need('('); const e = keep(expr); need(')'); return e; }, semi = () => { skip(); if (src[i] === ';') i++; }, line = () => { const m = /^[^\S\n]*/.exec(src.slice(i, i + 200))[0].length; return src[i + m] === '\n' || src[i + m] === ';' || src[i + m] === '}' || i + m >= src.length; };
    if (w === 'const' || w === 'let' || w === 'var') { i += w.length; declarations(); semi(); return false; }
    if (w === 'function' || (w === 'async' && /^async\s+function\b/.test(src.slice(i, i + 40)))) { if (w === 'async') { i += 5; skip(); } i += 8; eat('*'); const own = word(); i += own.length; const f = func(at, { name: own }); declare(own, { init: f }); return false; }
    if (w === 'class') { const k = klass(); if (k.name) declare(k.name, { init: k }); return false; }
    if (w === 'if') { i += 2; const t = head(), a = under(t, true, statement), b = take('else') ? under(t, false, statement) : false; if (a !== b) guard = { test: t, yes: b, up: guard }; return a && b; }
    if (w === 'while') { i += 5; around(() => under(head(), true, statement)); return false; } if (w === 'do') { i += 2; around(statement); if (!take('while')) oops('while'); head(); semi(); return false; }
    if (w === 'for') { i += 3; take('await'); inside(() => { need('('); skip(); const k = word(); if (k === 'const' || k === 'let' || k === 'var') { i += k.length; noIn = true; const was = i, list = pattern(); if (take('of')) { noIn = false; bind(list, { of: assign() }); } else if (take('in')) { noIn = false; bind(list, { keys: expr() }); } else { i = was; declarations(); noIn = false; need(';'); rest(); } noIn = false; } else { if (!eat(';')) { noIn = true; const e = expr(); noIn = false; if (take('of')) { sets.push({ to: e, of: assign() }); } else if (!take('in')) { need(';'); rest(); } else expr(); } else rest(); } need(')'); around(() => block(statement)); }); return false; }
    if (w === 'return' || w === 'throw') { i += w.length; if (!line()) { const e = expr(); if (w === 'return') fn?.returns.push(e); } semi(); return true; } if (w === 'break' || w === 'continue') { i += w.length; if (!line()) i += (word() ?? '').length; semi(); return true; }
    if (w === 'switch') {
      i += 6; const on = head(), was = guard; need('{'); let test = null, left = true, any = false; // a case that does not end with break runs into the next one
      const reach = (t) => { test = left ? t : any || !t || !test ? null : node('any', at, { list: [test, t], or: [test, t] }); any = !left && !test; left = false; guard = test ? { test, yes: true, up: was } : was; };
      inside(() => { while (!eat('}')) { if (take('case')) { const b = expr(); need(':'); reach(node('is', at, { a: on, b })); } else if (take('default')) { need(':'); reach(null); } else left = statement(); } }); guard = was; return false;
    }
    if (w === 'try') { i += 3; statement(); if (take('catch')) inside(() => { if (eat('(')) { bind(pattern(), {}); need(')'); } statement(); }); if (take('finally')) statement(); return false; }
    if (w === 'import' && !/^import\s*[(.]/.test(src.slice(i, i + 20))) { i = src.indexOf(';', i) + 1 || src.length; return false; }
    if (w === 'export') { i += 6; if (take('default')) { const e = expr(); semi(); top.main = e; return false; } skip(); if (src[i] === '{' || src[i] === '*') { i = src.indexOf(';', i) + 1 || src.length; return false; } statement(); return false; }
    if (w && !/^(?:case|default)$/.test(w) && /^\s*:/.test(src.slice(i + w.length, i + w.length + 10))) { i += w.length; eat(':'); statement(); return false; }
    expr(); semi(); return false;
  }
  function rest() { if (!eat(';')) { expr(); need(';'); } skip(); if (src[i] !== ')') expr(); }
  while (!end()) statement();
  return { top, calls, fields, sets, fns, moves, field, named, size: src.length };
}

// ------------------------------------------------------------------------------------------------ what a piece of the tree can be
const LISTS = /^(?:filter|slice|sort|reverse|flat|toSorted|toReversed|splice|shuffle|concat)$/, ONE = /^(?:find|findLast|at|pop|shift|pick)$/, EACH = /^(?:forEach|map|flatMap|filter|find|some|every|findIndex|findLast)$/;
/** What may stand between the entries of a list so that each stays a text of its own: signs, or a new row (core/tongue.ts takes them apart the same way). */
export const SEAM = /^(?:[,;:]\s+|\s*\n\s*|\s+[\p{P}\p{S}]+\s+)$/u;
/** What can be done to a text and worked out here as well as in the game. */
const TEXTS = { toString: (t) => t, toLocaleUpperCase: (t) => t.toUpperCase(), toLocaleLowerCase: (t) => t.toLowerCase(), trimStart: (t) => t.trimStart(), trimEnd: (t) => t.trimEnd(), toUpperCase: (t) => t.toUpperCase(), toLowerCase: (t) => t.toLowerCase(), trim: (t) => t.trim(), replace: (t, a, b) => t.replace(a, b), replaceAll: (t, a, b) => t.replaceAll(a, b), slice: (t, a, b) => t.slice(a, b), substring: (t, a, b) => t.substring(a, b), padStart: (t, a, b) => t.padStart(a, b), padEnd: (t, a, b) => t.padEnd(a, b), charAt: (t, a) => t.charAt(a), concat: (t, ...a) => t + a.join('') };
/** Whoever a line is addressed to stands in its row as well: he does not speak. */
const NOT_HIM = /^(?:to|at|target|for|about|whom|listener|near|after|before|until|when|place|title|label|caption|goal)$/i;
/**
 * Follows values through a parsed script without running it: `vals(node, frame)` lists everything the node can be. A frame says with which arguments a function
 * was called; without one, whatever anybody passes counts. Better one value too many than a wrong one. `loose`: conditions rule nothing out, for whoever wants every
 * text there is (lines.mjs) and not to know who says it.
 */
export function follow(tree, { loose = false } = {}) {
  const { fields, calls } = tree, sets = !loose ? tree.sets : tree.sets.flatMap(function each(s) { // `[s.goal, s.hint] = row` and `({ goal, hint } = row)` are two each
    const { to, value: v } = s, one = (a, value) => { if (!a || a.t === 'none' || a.t === 'spread') return []; if (a.t === 'id' || a.t === 'mem') tree.moves.add(a.t === 'id' ? a.name : `.${a.p}`); return each({ ...s, to: a, value }); }; if (!v) return [s];
    if (to.t === 'arr') return to.list.flatMap((a, i) => one(a, v.t === 'arr' && !v.list.some((x) => x.t === 'spread') ? v.list[i] : { t: 'idx', at: v.at, fn: v.fn, o: v, k: { t: 'num', at: v.at, v: i } }));
    return to.t === 'obj' ? to.props.flatMap((p) => (p.key ? one(p.value, { t: 'mem', at: v.at, fn: v.fn, o: v, p: p.key }) : [])) : [s];
  }), PLAYER = { t: 'call', player: 'player', named: ['player'], args: [] }, MATE = { t: 'call', player: 'mate', named: ['mate'], args: [] }, /** A game is a tenth of a megabyte of source, and what takes longer in it goes round in circles. A studio with three hundred scenes is ten times that, and whoever gives up too early there begins anew at every place. */ LARGE = tree.size > 4e5, LIMIT = LARGE ? 6e7 : 2e7, PLACE = LARGE ? 2e7 : 3e5; let work = 0, limit = loose ? PLACE : LIMIT, spent = 0, short = false, since = [], before = new Map(), now = new Map(); const busy = new Set(), later = new Map(), onto = new Map(), MISSING = { n: { t: 'undef', v: undefined }, env: null };
  const lookup = (name, s) => { for (; s; s = s.up) { const l = s.vars.get(name); if (l) return l; } return null; };
  for (const s of sets) { if (s.to.t === 'idx' && s.to.k?.t === 'str') s.to = { ...s.to, t: 'mem', p: s.to.k.v }; const d = s.of ? { of: s.of } : { init: s.value }; if (s.to.t === 'id') { lookup(s.to.name, s.to.scope)?.push(d); if (d.init) tree.named(d.init, s.to.name); } else if (s.to.t === 'mem' && d.init) { onto.set(d.init, s.to.o); tree.field(s.to.p, d.init); const l = later.get(s.to.p); if (l) l.push(d.init); else later.set(s.to.p, [d.init]); if (d.init.t !== 'id') tree.named(d.init, s.to.p); } }
  // `t = `${t}, and more`` grows as well as `t += ', and more'` does.
  const names = (e, name, d = 0) => !!e && d < 6 && (e.t === 'id' ? e.name === name : [e.a, e.b, e.o, e.f, ...(e.list ?? []), ...(e.args ?? [])].some((x) => x && typeof x === 'object' && names(x, name, d + 1)));
  for (const { to, value: v, loop } of sets) if (to.t === 'id' && (v?.t === 'mix' || v?.t === 'sum') && names(v, to.name)) v.grow = { a: to, loop, fn: v.fn, at: v.at };
  /** Is this another one of those who play: `g.players[1]`, or a variable that holds him? He has a name and a voice of his own. */
  const mate = (e, d = 0) => (!e || typeof e !== 'object' || d > 6 ? false : e.t === 'idx' ? e.o.p === 'players' && !(e.k?.t === 'num' && !+e.k.v) : e.t === 'id' ? (lookup(e.name, e.scope) ?? []).some((x) => (x.path ? x.init?.p === 'players' && +x.path[0] > 0 : mate(x.init, d + 1))) : e.t === 'any' || e.t === 'pass' ? [e.a, ...(e.list ?? [])].some((x) => mate(x, d + 1)) : false);
  // `rooms.push({ label: 'closet' })`: one more entry of that list, wherever it is told.
  if (loose) {
    const gets = (o, more) => { if (o.t === 'id') lookup(o.name, o.scope)?.push({ init: more }); else if (o.t === 'mem') { tree.field(o.p, more); const l = later.get(o.p); if (l) l.push(more); else later.set(o.p, [more]); } };
    for (const c of calls) if (c.f.t === 'mem' && c.args.length) { if (/^(?:push|unshift)$/.test(c.f.p)) gets(c.f.o, { t: 'arr', at: c.at, list: [...c.args] }); else if (c.f.p === 'assign' && c.f.o.name === 'Object') for (const x of c.args.slice(1)) gets(c.args[0], x); }
    // `lines[2] = 'Go back'`, `texts[id] = 'Go back'`: which of the two it is, a list or a table, shows only where it is read.
    for (const { to, value: v } of sets) if (to.t === 'idx' && v && !/^(?:num|bool|none)$/.test(v.t)) { gets(to.o, { t: 'arr', at: v.at, list: [v] }); if (to.k?.t !== 'num') gets(to.o, { t: 'obj', at: v.at, props: [{ key: '*', by: to.k, value: v }] }); }
  }
  /** `glue`: it was joined to others with these words between them, which is not the same as if it stood alone. */
let round = 0; const uniq = (l) => { // lists of thousands of values are gone through again and again: whether one has been here is written down at the piece of source itself, in which round and with which `env`
    if (l.length < 2) return l; if (!loose && l.some((v) => v.guess) && !l.every((v) => v.guess)) l = [...l.filter((v) => !v.guess), ...l.filter((v) => v.guess)]; /* what is known comes before the same as a guess */ const now = ++round, out = [];
    for (const v of l) { const n = v.glue === undefined ? v.n : ((v.n.glued ??= {})[v.glue] ??= {}); if (n.seenIn !== now) { n.seenIn = now; n.seenEnv = v.env; n.seenEnvs = null; } else if (n.seenEnv === v.env || n.seenEnvs?.has(v.env)) continue; else (n.seenEnvs ??= new Set()).add(v.env); out.push(v); } return out.length < l.length ? out : l;
  };
  /** Whose parameters does this piece depend on, directly or through variables beside it? */
  const uses = new Map(), NONE = new Set();
  function owners(e) {
    if (!e || typeof e !== 'object') return NONE; const had = uses.get(e); if (had) return had; uses.set(e, NONE); const out = new Set(), add = (x) => { for (const f of owners(x)) out.add(f); };
    if (e.t === 'id') for (const x of lookup(e.name, e.scope) ?? []) { if (x.param) out.add(x.param); else if (x.init ?? x.of) { out.add(x.init ?? x.of); add(x.init ?? x.of); } } else { for (const k of ['a', 'b', 'o', 'k', 'f', 'test']) if (e[k]) add(e[k]); for (const x of e.and ?? e.or ?? e.list ?? []) add(x); for (const x of e.args ?? []) add(x); for (const x of e.props ?? []) add(x.value); if (e.t === 'fn') for (const x of e.returns) add(x); }
    const r = out.size ? out : NONE; uses.set(e, r); return r;
  }
  /** Do these arguments matter for this piece? */
  const matters = (e, env) => { if (!env) return false; const o = owners(e); if (o.size) for (let f = env; f; f = f.up) if (o.has(f.fn)) return true; return false; };
  let count = 0; const idOf = (x) => (x ? (x.id ??= ++count) : 0), frames = new Map();
  /** A function called with these values. The same values make the same frame, however many calls there are. */
  const keys = new WeakMap(), keyOf = (l) => { // the same list comes again and again. In whatever order: three sums over all that is in it tell one list from another
    let k = keys.get(l); if (k !== undefined) return k; if (l.length === 1) k = `${idOf(l[0].n)}.${idOf(l[0].env)}`; else { let a = 0, b = 0, c = 0; for (const v of l) { let x = Math.imul(idOf(v.n), 0x9e3779b1) ^ Math.imul(idOf(v.env) + 0x7f4a7c15, 0x85ebca6b); x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d); x ^= x >>> 12; const y = Math.imul(x ^ idOf(v.n), 0x297a2d39) ^ (x >>> 9), z = Math.imul(y ^ idOf(v.env), 0x1b873593) ^ (y >>> 14); a = (a + x) | 0; b = (b + y) | 0; c = (c + z) | 0; } k = `${l.length}:${a}.${b}.${c}`; } keys.set(l, k); return k;
  };
  function frame(fn, given, up, depth) { const key = `${idOf(fn)}|${given.map(keyOf).join(';')}|${idOf(up)}`; let f = frames.get(key); if (!f) frames.set(key, (f = { fn, given, up, depth })); return f; }
  /** The same for one row of a table: `source` is where a variable gets it from. */
  function rowFrame(source, row, up) { const key = `row|${idOf(source)}|${idOf(row.n)}.${idOf(row.env)}|${idOf(up)}`; let f = frames.get(key); if (!f) frames.set(key, (f = { fn: source, given: [], row, up, depth: up?.depth ?? 0 })); return f; }
  /** What each parameter gets from these arguments. */
  const bound = (fn, args, env) => { const k = args.findIndex((a) => a.t === 'spread'); return fn.params.map((_, i) => (fn.rest === i ? bag(args.slice(i).flatMap((a) => (a.t === 'spread' ? elems(vals(a.a, env)) : vals(a, env)))) : k >= 0 && k <= i ? entry(args[k].a, vals(args[k].a, env), i - k) : usual(fn.params[i][0], args[i] ? vals(args[i], env) : [MISSING]))); };
  /** Counted up or set anew while the game runs: `LEGS[s.next]` with `s.next++` somewhere is every leg. */
  const moving = (e, d = 0) => (!e || d > 5 ? false : e.t === 'mem' ? tree.moves.has('.' + e.p) : e.t === 'id' ? tree.moves.has(e.name) || !!lookup(e.name, e.scope)?.some((x) => x.init && !x.path && moving(x.init, d + 1)) : false);
  /** `mood = 'tired'` counts where nothing, or an entry a row does not have, is handed over. */
  const usual = (p, l) => (p?.other && !p.path.length && l.some((v) => v.n === MISSING.n) ? [...l.filter((v) => v.n !== MISSING.n), ...vals(p.other)] : l);
  /**
   * Not more than anybody can look at. Code that works on lists of points makes new ones out of every pair of the old ones, and what each of them can be grows without end: of one piece of
   * the source two thousand ways are enough (a quiz has as many questions), of numbers some dozen, and each piece keeps one at least. `short`: something that may have been a text was left out.
   */
  const WAYS = 2000, ALL = 8000, NUMBERS = 64, ANY = { n: { t: 'num', v: NaN }, env: null }, number = (v) => v.n.t === 'num';
  function few(l) {
    if (l.length <= NUMBERS) return l; let numbers = 0; for (const v of l) if (number(v)) numbers++; const many = numbers > NUMBERS; if (!many && l.length <= WAYS) return l; const now = ++round, out = [], left = new Map();
    for (const v of l) { if (many && number(v)) continue; const { n } = v; if (n.waysIn !== now) { n.waysIn = now; n.ways = 0; } const k = ++n.ways; if (k === 1 || (k <= WAYS && out.length < ALL)) out.push(v); else left.set(n, v); }
    if (many) out.push(ANY); short ||= [...left.values()].some(wordly); return out;
  }
  /** Could a text come out of this? */
  const wordly = (v) => textual(v) || (v.n.t === 'obj' && v.n.props.some((p) => p.value.t === 'str' || p.value.t === 'mix')) || (v.n.t === 'arr' && v.n.list.some((x) => x.t === 'str' || x.t === 'mix' || vals(x, v.env).some(textual)));
  /** Every question is answered once. One that leads back to itself gets the answer of the round before; see `rounds`. */
  function once(key, env, f) {
    const m = env ? (env.memo ??= new Map()) : now, had = m.get(key); if (had) return had; const on = env ? (env.busy ??= new Set()) : busy; if (on.has(key)) return env ? [] : before.get(key) ?? [];
    on.add(key); let r; try { r = ++work > limit ? [] : few(uniq(f())); } finally { on.delete(key); } work += r.length; m.set(key, r); if (loose) since.push(m, key); return r;
  }
  /** Whatever this gives for each of them, one after the other; from many thousands on it stops. A list is never poured out with push(...list): a long one is more than a call can take. */
  const gather = (list, f, out = []) => { for (const x of list) { for (const v of f(x)) out.push(v); if (out.length > 4e4) { if (!out.slice(-3).some(wordly)) break; const once_ = uniq(out); /* the same ones again and again, by way of every scene there is? */ if (once_.length > 2e4) { short = true; break; } out.length = 0; for (const v of once_) out.push(v); } } return out; };
  /**
   * The next question from outside. A whole game takes some thousand answers, so each place may cost a hundred times as many, but not more: one that leads in circles takes nothing away from the
   * next. Says whether the last one gave up, `over` that somebody else had to. Then what was found out for it is forgotten: half an answer looks like a whole one.
   */
  const fresh = (over = false) => { const worn = over || short || work > limit; if (worn) knownOf = null; if (worn) for (let i = 0; i < since.length; i += 2) since[i].delete(since[i + 1]); since = []; spent += work; work = 0; short = false; limit = spent < LIMIT ? PLACE : PLACE / 15; return worn; };
  /** `anew`: what was found in a situation is asked again as well, because it rests on what was known by then. */
  const rounds = (n, ask, anew = false) => { for (let k = 0; k < n; k++) { before = now; now = new Map(); if (anew) frames.clear(); ask(); } };

  function vals(e, env = null) {
    if (!e) return [];
    switch (e.t) { case 'str': case 'num': case 'bool': return [{ n: e, env: null }]; case 'mix': case 'sum': case 'fn': case 'class': case 'arr': case 'obj': case 'new': case 'bag': return [{ n: e, env: matters(e, env) ? env : null }]; case 'none': case 'is': return []; }
    if (env && !matters(e, env)) env = null;
    return once(e, env, () => {
      switch (e.t) {
        case 'grow': { const [a, b] = [vals(e.a, env), vals(e.b, env)]; return [...a, ...b].some(textual) ? [{ n: e.sum, env: matters(e.sum, env) ? env : null }] : [...a, ...b]; } // `line += ', and you are hurt'`; a number is counted up
        case 'any': { if (e.first && !loose && env && matters(e.list[0], env)) { const l = vals(e.list[0], env); if (l.length && l.every((v) => v.n !== MISSING.n)) return l; } const t = loose ? null : e.test && (truth(e.test, env) ?? settled(e.test, env)); return t === true ? vals(e.list[0], env) : t === false ? vals(e.list[1], env) : gather(e.list, (x) => vals(x, env)); } case 'seq': return vals(e.list.at(-1), env); case 'pass': return vals(e.a, env); case 'id': return gather(lookup(e.name, e.scope) ?? [], (x) => declared(x, env));
        case 'mem': { if (e.p === 'person' && (e.o.p ?? e.o.name) === 'player') return [{ n: PLAYER, env: null }]; if (e.p === 'person' && mate(e.o)) return [{ n: MATE, env: null }]; const from = vals(e.o, env); if (env && lacks(from, e.p) && !tree.moves.has('.' + e.p) && matters(e.o, env)) return [MISSING]; const all = full(from, e.p), l = e.o.t === 'this' ? all.map((v) => (v.guess ? { n: v.n, env: v.env } : v)) : all; return e.p === 'pilot' && !l.some((v) => v.n.t === 'call') ? [{ n: pilotOf(e.o, env), env: null }] : l; } // what `add` was given as `pilot` says who he is, it is not him
        case 'idx': { const keys = (moving(e.k) ? [] : vals(e.k, env)).filter((v) => v.n.t === 'str' || (number(v) && v.n !== ANY.n)).map((v) => v.n.v); return gather(vals(e.o, env), (v) => { const all = () => filed([v]).flatMap((q) => vals(q.value, q.env)), hit = v.n.t === 'obj' && keys.length ? keys.flatMap((k) => prop([v], String(k)) ?? []) : null; return v.n.t === 'obj' ? (!hit || (loose && !hit.length) ? all() : hit) : keys.length === 1 && typeof keys[0] === 'number' ? ((r) => (r.length || !loose ? r : elems([v])))(entry(e.o, [v], keys[0])) : elems([v]); }); } // a table whose entry nobody can name is every entry of it
        case 'call': return called(e, env); default: return [];
      }
    });
  }
  /** A text, or one that is put together. */
  const textual = (v) => v.n.t === 'str' || v.n.t === 'mix' || (v.n.t === 'sum' && (!!v.n.grow || [v.n.a, v.n.b].some((e) => e.t === 'str' || e.t === 'mix')));
  /** The one who sits in an aircraft: every aircraft brings its own. */
  const pilots = new Map(), pilotOf = (o, env) => { const l = vals(o, env).filter((v) => v.n.t === 'call'), k = l.length === 1 ? l[0].n : null; if (!pilots.has(k)) pilots.set(k, { t: 'call', pilot: true, named: ['pilot'], args: [] }); return pilots.get(k); };
  /** What is known about people beyond their options: names and voices given to them later. */
  const traits = new Map();
  /**
   * Is this condition true? Only what an argument, the row of a table or one person of several tells is taken at its word, for variables may change; null: that depends on what happens.
   */
  function truth(t, env, d = 0) {
    if (!t || d > 8) return null; if (t.t === 'bool') return t.v; if (t.no) { const x = truth(t.a, env, d + 1); return x === null ? null : !x; }
    if (t.and) { const [x, y] = t.and.map((q) => truth(q, env, d + 1)); return x === false || y === false ? false : x && y ? true : null; } if (t.or) { const [x, y] = t.or.map((q) => truth(q, env, d + 1)); return x || y ? true : x === false && y === false ? false : null; }
    if (t.t === 'is') { const x = known(t.a, env), y = known(t.b, env); if (!x || !y || (!matters(t.a, env) && !matters(t.b, env))) return null; const same = x.length === 1 && y.length === 1 ? x[0] === y[0] : x.some((v) => y.includes(v)) ? null : false; return same === null ? null : t.not ? !same : same; }
    if (t.t === 'call' && t.f.t === 'mem' && t.f.p === 'includes' && t.args.length === 1 && matters(t.args[0], env)) { const x = known(t.args[0], env), l = elems(vals(t.f.o, env)); if (!x || !l.length || l.some((v) => v.n.t !== 'str')) return null; const has = x.map((v) => l.some((q) => q.n.v === v)); return has.every((h) => h === has[0]) ? has[0] : null; }
    return settled(t, env);
  }
  /** What is no row at all and has no entries: the 13 of `[13, { who: 'nora', text }]`, so many seconds to wait, say nothing. */
  const BARE = { num: 0, str: '', bool: true }, bare = (l, name) => !loose && l.length > 0 && l.every((v) => v.n.t === 'undef' || (Object.hasOwn(BARE, v.n.t) && !(name in Object(BARE[v.n.t]))));
  /** That, or rows that are written out in the source and have no such entry. */
  const lacks = (l, name) => l.length > 0 && l.every((v) => (v.n.t === 'obj' ? !v.n.props.some((q) => q.key === null || q.key === '*' || q.key === name) : bare([v], name)));
  /** All values this can have, as far as they can be compared; null when one of them is unknown. */
  function known(e, env) {
    if (e.t === 'str' || e.t === 'num' || e.t === 'bool') return [e.v]; if (e.t === 'none' && !e.no) return null;
    if (e.t === 'id' && tree.moves.has(e.name)) return null;
    if (e.t === 'mem') { const l = vals(e.o, env); if (!l.every((v) => traits.has(v.n)) && tree.moves.has('.' + e.p)) return null; if (lacks(l, e.p)) return [undefined]; }
    const l = vals(e, env); return l.length && l.every((v) => ['str', 'num', 'bool', 'call', 'undef'].includes(v.n.t) && v.n !== ANY.n) ? [...new Set(l.map((v) => ('v' in v.n ? v.n.v : v.n)))] : null;
  }
  /** `loud ? 'angry' : 'calm'` in a helper that was called with loud = true. Only arguments are taken at their word; variables may change. */
  function settled(t, env) { if (t.no) { const x = settled(t.a, env); return x === null ? null : !x; } if (t.t !== 'id') return null; const l = lookup(t.name, t.scope); if (l?.length !== 1 || !l[0].param || !covers(env, l[0].param)) return null; const v = truths(t, env, vals); return v.length === 1 ? v[0] : null; }
  /** `texts[id] = ...`: may this one be meant by `texts.gate`? Everything that is not known may. */
  const goesBy = (k, name) => { const l = moving(k) ? [] : vals(k); return !l.length || l.some((v) => (v.n.t !== 'str' && !number(v)) || v.n === ANY.n || String(v.n.v) === name); };
  /** A property of these objects; null when none of them is known to have it. What is written later in an object counts, as when it runs. */
  function prop(list, name) {
    const out = []; let known = false;
    for (const { n, env } of list) {
      if (n.t === 'call' && name === 'id' && n.f?.p === 'add' && !traits.has(n) && machines(n.f.o) && n.args[0]) { const l = vals(n.args[0], env).filter((v) => v.n.t === 'str'); if (l.length) { known = true; gather(l, (v) => [v], out); continue; } }
      if (n.t === 'call' && /^(?:name|voice|mood|id)$/.test(name) && traits.has(n)) { const l = traits.get(n)[name]; if (l?.length) { known = true; out.push(...l.map((v) => ({ n: { t: 'str', v }, env: null }))); } continue; }
      const src = n.t === 'obj' || n.t === 'class' ? n.props : n.t === 'new' ? vals(n.f, env).flatMap((v) => (v.n.t === 'class' ? v.n.props : [])) : null; if (!src) continue;
      for (let i = src.length - 1; i >= 0; i--) { const p = src[i]; if (p.key === name) { known = true; gather(vals(p.value, env), (v) => [v], out); break; } if (p.key === '*' && (!p.by || goesBy(p.by, name))) { known = true; gather(vals(p.value, env), (v) => [v], out); } if (p.key === null) { const sub = taken(p.value, env, name); if (sub) { known = true; gather(sub, (v) => [v], out); break; } } }
    }
    return known ? uniq(out) : null;
  }
  /** What an object takes over from another one that is spread into it; null when nobody there has it. One that is spread into itself, `s = { ...s, open: 1 }`, adds nothing. */
  const LOST = { n: { t: 'undef', v: undefined }, env: null }, EMPTY = { n: { t: 'undef', v: undefined }, env: null };
  function taken(e, env, name) { const l = once(`${idOf(e)} ${name}`, env, () => { const r = prop(vals(e, env), name); return !r ? [LOST] : r.length ? r : [EMPTY]; }); return !l.length || l[0] === LOST ? null : l[0] === EMPTY ? [] : l; }
  /** The same with what is assigned to it afterwards: `ruiz: null` and later `s.ruiz = g.people.add(...)`. */
  /** What this is written to has been made with `new`, or is the `this` of a class: `mesh.name = 'the sea'`. No row of a table that stands in the source is ever that one. */
  const made = (o) => { if (o?.t === 'this') { let f = o.fn; while (f?.arrow) f = f.outer; return !!f?.klass; } const l = o ? vals(o) : []; return l.length > 0 && l.every((v) => v.n.t === 'new' && !v.guess); };
  const full = (list, name) => { const l = prop(list, name); if (l && !loose && l.length && list.every((v) => v.guess)) return l.map((v) => ({ ...v, guess: true })); if (l && list.every((v) => traits.has(v.n))) return l; return !l ? field(name) : !later.has(name) ? l : loose && list.every((v) => v.n.t === 'obj') ? [...l, ...once(`=${name} of a table`, null, () => later.get(name).flatMap((v) => { const all = vals(v); return all.some((x) => ['str', 'mix', 'sum'].includes(x.n.t)) && made(onto.get(v)) ? [] : all; }))] : [...l, ...once('=' + name, null, () => later.get(name).flatMap((v) => vals(v)))]; };
  /** Which object it is remains unknown: every property of that name in the whole game. A guess, and marked as one for whoever wants to know. */
  const field = (name) => once('.' + name, null, () => { const l = gather(fields.get(name) ?? [], (v) => vals(v)); return l.map((v) => ({ ...v, guess: true })); });
  /** What is in these lists. One that is opened again inside itself, `news = [...news, text]`, adds nothing. A Map gives its pairs. */
  const elems = (list) => gather(list, ({ n, env }) => (n.t === 'bag' ? n.list : n.t === 'arr' ? once(n, env, () => gather(n.list, (x) => (x.t === 'spread' ? elems(vals(x.a, env)) : vals(x, env)))) : store(n) ? once(n, env, () => [...elems(n.args[0] ? vals(n.args[0], env) : []), ...(n.named ?? []).flatMap((k) => puts.get(`${n.f.name} ${k}`) ?? []).flatMap((x) => vals(x))]) : [])), nth = (list, k) => list.flatMap((v) => (v.n.t === 'arr' && !v.n.list.some((q) => q.t === 'spread') ? vals(v.n.list[k], v.env) : elems([v]))), bag = (list, kept = !loose) => [{ n: { t: 'bag', list: kept ? list : few(uniq(list)), kept }, env: null }];
  /**
   * What a list is called where it is changed in place and where it is read: `#7` the variable, `.todo` the property it is kept in, `[.rows]` a row of that; and what those are called that it was
   * taken over from, `const list = s.todo` or `next(s.todo)`.
   */
  const handles = (e) => {
    if (!e) return []; if (e.t === 'mem') return [`.${e.p}`]; if (e.t === 'idx') return handles(e.o).map((k) => `[${k}]`); if (e.t === 'any') return e.list.flatMap(handles); if (e.t !== 'id') return []; const l = lookup(e.name, e.scope); if (!l?.length) return [];
    const had = handled.get(l[0]); if (had) return had; const me = [`#${idOf(l[0])}`]; handled.set(l[0], me); const all = [...new Set([...me, ...l.flatMap((x) => (x.path ? (x.path.length === 1 && typeof x.path[0] === 'string' ? [`.${x.path[0]}`] : []) : x.init ? handles(x.init) : x.of ? handles(x.of).map((k) => `[${k}]`) : x.param ? (callers.get(x.param) ?? []).flatMap((c) => handles(c.args[x.index])) : []))])].slice(0, 80); handled.set(l[0], all); return all;
  }, handled = new Map(); let shaken = null;
  /** Is another entry the first one by now than the source says: taken away, put in front, sorted, or changed by hand, `[a[0], a[1]] = [a[1], a[0]]`? */
  const disturbed = (e) => { shaken ??= new Set([...calls.filter((c) => c.f.t === 'mem' && /^(?:unshift|shift|splice|sort|reverse|copyWithin)$/.test(c.f.p)).flatMap((c) => handles(c.f.o)), ...sets.filter((s) => s.to.t === 'idx').flatMap((s) => handles(s.to.o))]); return handles(e).some((k) => shaken.has(k)); };
  /** The entry of a list that has this number, or every one of them if they do not stay where they were written. */
  const entry = (e, list, k) => (loose && disturbed(e) ? elems(list) : nth(list, k));
  /** What stands in a table, with everything that is spread into it. `key` is null where nobody can tell the name. */
  const filed = (list, seen = new Set()) => list.flatMap((v) => (v.n.t !== 'obj' ? [] : v.n.props.flatMap((p) => { if (p.key !== null) return [{ key: p.key === '*' ? null : p.key, value: p.value, env: v.env }]; const k = `${idOf(p)} ${idOf(v.env)}`; if (!loose || seen.has(k)) return loose ? [] : [{ key: null, value: p.value, env: v.env }]; seen.add(k); return filed(vals(p.value, v.env), seen); })));
  /** The rest of a list, `const [who, ...lines] = row`; of one in no order, everything. */
  const tail = (v, k) => (v.n.t === 'bag' ? (!v.n.kept ? v : { n: { t: 'bag', list: v.n.list.slice(k), kept: true }, env: null }) : v.n.t === 'arr' && !v.n.list.some((q) => q.t === 'spread') ? { n: ((v.n.tails ??= [])[k] ??= { t: 'arr', at: v.n.at, list: v.n.list.slice(k), codes: v.n.codes?.slice(k), box: v.n.box }), env: v.env } : v);
  /** `new Map(...)` and `new Set(...)`, and what is put into them later: known by the name they have. */
  const store = (n) => n.t === 'new' && (n.f.name === 'Map' || n.f.name === 'Set'), LISTED = (v) => v.n.t === 'arr' || v.n.t === 'bag' || store(v.n), puts = new Map();
  for (const c of calls) { const k = c.f.t === 'mem' ? c.f.o.p ?? c.f.o.name : null, one = k && c.f.p === 'set' && c.args.length === 2 ? { t: 'arr', at: c.at, list: [...c.args] } : k && c.f.p === 'add' && c.args.length === 1 ? c.args[0] : null; if (one) { const key = `${c.f.p === 'set' ? 'Map' : 'Set'} ${k}`, l = puts.get(key); if (l) l.push(one); else puts.set(key, [one]); } }
  /** One side of the pairs in a Map: 0 its keys, 1 what stands behind them; behind `key` alone if that is known. */
  const side = (v, k, key = null) => elems([v]).filter((p) => p.n.t === 'arr' && p.n.list.length === 2).filter((p) => !key || vals(p.n.list[0], p.env).some((x) => (x.n.t !== 'str' && x.n.t !== 'num') || key.includes(x.n.v))).flatMap((p) => vals(p.n.list[k], p.env));
  /** The names in a table, as texts: `Object.keys(ROOMS)`, `for (const room in ROOMS)`. */
  const keysOf = (list) => list.flatMap(({ n, env }) => (n.t === 'obj' ? n.props.flatMap((p) => (p.key === null ? (opened.has(p) ? [] : (opened.add(p), (() => { try { return keysOf(vals(p.value, env)); } finally { opened.delete(p); } })())) : p.key === '*' ? [] : [{ n: (p.said ??= { t: 'str', at: p.value.at, v: p.key }), env: null }])) : [])), opened = new Set();
  const covers = (env, fn) => { for (let f = env; f; f = f.up) if (f.fn === fn) return true; return false; };
  function declared(x, env) {
    const src = x.init ?? x.of; if (env && !(x.param ? covers(env, x.param) : covers(env, src) || matters(src, env))) env = null;
    return once(x, env, () => { let one = null; if (src) for (let f = env; f && !one; f = f.up) if (f.fn === src) one = f.row; let v = one ? [one] : x.init ? vals(x.init, env) : x.of ? elems(vals(x.of, env)) : x.keys ? keysOf(vals(x.keys, env)) : x.param ? argument(x, env) : []; let mixed = loose && x.init && typeof x.path?.[0] !== 'string' && x.path && disturbed(x.init); for (const p of x.path ?? []) { v = p.from ? (mixed ? v : v.map((q) => tail(q, p.from))) : p === '*' ? filed(v).flatMap((q) => vals(q.value, q.env)) : typeof p === 'number' ? (mixed ? elems(v) : nth(v, p)) : (((one || (x.param && env)) && lacks(v, p)) || (env && bare(v, p))) && !tree.moves.has('.' + p) ? [MISSING] : full(v, p); mixed = false; } return x.lone && loose ? [...v, ...vals(x.lone, env)] : v; });
  }
  function argument(x, env) {
    for (let f = env; f; f = f.up) if (f.fn === x.param) return f.given[x.index] ?? [];
    const out = gather(callers.get(x.param) ?? [], (c) => bound(x.param, c.args, null)[x.index] ?? []); const p = x.param.passed, box = x.param.box; if (p && p.call.f.t === 'mem' && EACH.test(p.call.f.p) && x.index < 2) { const all = vals(p.call.f.o, env), maps = all.filter((v) => store(v.n) && v.n.f.name === 'Map'); gather(maps, (v) => side(v, x.index ? 0 : 1), out); if (!x.index) gather(elems(all.filter((v) => !maps.includes(v))), (v) => [v], out); }
    // update(g, state), autopilot(g, state, pad) and so on get what build(g) returned.
    if (box && x.index === 1 && box.node.props) { const b = box.node.props.find((q) => q.key === 'build')?.value; if (b?.t === 'fn' && b !== x.param) gather(b.returns, (r) => vals(r), out); }
    return out;
  }
  /** g.people, this.g.people, or a name for it; the same for g.sound. */
  const is = (what) => { const yes = (o, d = 0) => (o.t === 'mem' ? o.p === what : o.t === 'id' && d < 4 ? o.name === what || !!lookup(o.name, o.scope)?.some((x) => (x.init && !x.path && yes(x.init, d + 1)) || x.path?.at(-1) === what) : false); return yes; }, people = is('people'), sounds = is('sound'), machines = is('vehicles');
  /** Several people out of one call: who is meant where. */
  const folk = new Map(), forget = () => { frames.clear(); before = new Map(); now = new Map(); };
  function called(e, env) {
    const { f, args } = e;
    if (f.t === 'mem') {
      if (Object.hasOwn(TEXTS, f.p) || f.p === 'join') { const l = vals(f.o, env), r = f.p === 'join' ? (l.some(LISTED) ? joined(f.o, l.filter(LISTED), args, env) : null) : l.some((v) => v.n.t === 'str') ? worked(f.p, l, args, env, e) : null; if (r) return r; }
      // The entries of a list with their numbers; a table made out of pairs; a copy is what it was made from.
      if (/^(?:entries|values)$/.test(f.p) && !args.length) { const l = vals(f.o, env).filter((v) => v.n.t === 'arr' || v.n.t === 'bag'); if (l.length) return bag(f.p === 'values' ? elems(l) : elems(l).map((v, i) => ({ n: (v.n.paired ??= { t: 'arr', at: v.n.at, list: [{ t: 'num', at: v.n.at, v: i }, v.n] }), env: v.env }))); }
      if (f.o.t === 'id' && f.o.name === 'Object' && f.p === 'fromEntries' && args[0]) return elems(vals(args[0], env)).filter((v) => v.n.t === 'arr' && v.n.list.length === 2).map((v) => { const k = vals(v.n.list[0], v.env); return { n: (v.n.entry ??= { t: 'obj', at: v.n.at, props: [{ key: k.length === 1 && k[0].n.t === 'str' ? k[0].n.v : '*', value: v.n.list[1] }] }), env: v.env }; });
      if (f.o.t === 'id' && f.o.name === 'JSON' && f.p === 'parse' && args[0]?.t === 'call' && args[0].f.p === 'stringify') return vals(args[0].args[0], env);
      if (f.p === 'split' && args.length === 1) { const by = args[0].re ? [new RegExp(args[0].re.slice(1, args[0].re.lastIndexOf('/')), args[0].re.slice(args[0].re.lastIndexOf('/') + 1))] : vals(args[0], env).map((v) => (v.n.t === 'str' ? v.n.v : null)), l = by.length === 1 && by[0] !== null ? vals(f.o, env).filter((v) => v.n.t === 'str') : []; if (l.length) return bag(l.flatMap(({ n }) => ((n.after ??= {})[`split ${by[0]}`] ??= n.v.split(by[0]).map((v) => ({ t: 'str', at: n.at, v, box: n.box }))).map((n) => ({ n, env: null }))), l.length === 1 || !loose); }
      if (/^(?:get|keys|values|entries)$/.test(f.p)) { const l = vals(f.o, env).filter((v) => store(v.n)); if (l.length) { if (f.p === 'entries') return bag(elems(l)); if (f.p !== 'get') return bag(l.flatMap((v) => (v.n.f.name === 'Set' ? elems([v]) : side(v, f.p === 'keys' ? 0 : 1)))); const k = args[0] && !moving(args[0]) ? vals(args[0], env) : [], known = k.length > 0 && k.every((x) => x.n.t === 'str' || x.n.t === 'num') ? k.map((x) => x.n.v) : null; return l.flatMap((v) => { const hit = side(v, 1, known); return hit.length ? hit : side(v, 1); }); } }
      if (f.p === 'line' && args.length && master(f.o)) return vals(args[0], env).flatMap((v) => sentences(v, args[1], env)); if (f.p === 'clock' && master(f.o)) return [{ n: { t: 'num', v: 0 }, env: null }];
      if (f.p === 'add' && people(f.o)) return folk.get(e)?.(env) ?? [{ n: e, env: null }]; if (f.p === 'add' && machines(f.o)) return [{ n: e, env: null }]; if (f.p === 'squad' && people(f.o)) return [{ n: e, env: matters(e, env) ? env : null }]; if (f.o.t === 'id' && f.o.name === 'Object' && args[0]) { const l = vals(args[0], env); if (f.p === 'values') return bag(filed(l).flatMap((q) => vals(q.value, q.env))); if (f.p === 'keys') return bag(keysOf(l)); if (f.p === 'entries') return bag(filed(l).map((q) => ({ n: { t: 'arr', list: [{ t: 'str', v: q.key ?? '' }, q.value] }, env: q.env }))); if (f.p === 'freeze') return l; if (f.p === 'assign') return args.flatMap((a) => vals(a, env)); }
      if (f.o.t === 'id' && f.o.name === 'Array' && f.p === 'from' && args[0]) { const l = elems(vals(args[0], env)), fs = args[1] ? vals(args[1], env).filter((v) => v.n.t === 'fn') : []; return bag(!fs.length ? l : (l.length ? l : [MISSING]).flatMap((x) => fs.flatMap((v) => { const at = frame(v.n, [[x]], v.env, (env?.depth ?? 0) + 1); return v.n.returns.flatMap((q) => vals(q, at)); }))); }
      if (LISTS.test(f.p)) { const l = vals(f.o, env), more = args.length && (f.p === 'concat' || !l.length) ? vals(args[0], env).filter((v) => LISTED(v) || (f.p === 'concat' && l.some(LISTED))) : [], open = (v) => (v.n.t === 'arr' || v.n.t === 'bag' ? elems([v]) : [v]); if (l.length || more.length) return f.p === 'flat' ? bag(elems(l).flatMap(open)) : f.p === 'concat' ? bag([...l, ...more].flatMap(open)) : loose && !(f.p === 'slice' && (!args.length || args[0].v === 0)) ? inAnyOrder([...l, ...more]) : [...l, ...more]; }
      if (loose && f.p === 'format' && args.length === 1) { const l = vals(args[0], env).filter(LISTED); if (l.length) return elems(l).map((v) => (textual(v) ? { ...v, glue: ' and ' } : v)); } // Intl.ListFormat puts an English "and" between them
      if (ONE.test(f.p)) { const l = f.p === 'pick' ? vals(args[0], env) : vals(f.o, env); if (l.some(LISTED)) return elems(l); }
      if ((f.p === 'map' || f.p === 'flatMap') && args[0]) { const l = elems(vals(f.o, env)), fs = vals(args[0], env).filter((v) => v.n.t === 'fn'); if (l.length && fs.length) { const r = gather(l, (x) => gather(fs, (v) => { const at = frame(v.n, [[x]], v.env, (env?.depth ?? 0) + 1); return gather(v.n.returns, (q) => vals(q, at)); })); return bag(f.p === 'map' ? r : gather(r, (v) => (v.n.t === 'arr' || v.n.t === 'bag' ? elems([v]) : [v]))); } }
    }
    if (f.t === 'id' && (f.name === 'String' || f.name === 'structuredClone') && args.length === 1 && !lookup(f.name, f.scope)) return vals(args[0], env);
    return gather(vals(f, env).filter((v) => v.n.t === 'fn'), (v) => { const deep = (env?.depth ?? 0) + 1, at = deep > 6 || !v.n.returns.some((r) => owners(r).size) ? null : frame(v.n, bound(v.n, args, env), v.env, deep); return gather(v.n.returns, (r) => vals(r, at)); });
  }
  /** Filtered, cut, sorted: the same entries, but nobody knows which of them is the first. */
  const inAnyOrder = (l) => { const lists = l.filter(LISTED); return lists.length ? [...l.filter((v) => !LISTED(v)), ...bag(elems(lists))] : l; };
  /** `g`, whatever it is called in this function: the first thing build, update and autopilot get. */
  const master = (o) => o.t === 'id' && (o.name === 'g' || o.name === 'game');
  /** The same text after `.toUpperCase()`, `.replace('_', ' ')` and the like; what depends on something unknown is unknown. */
  function worked(how, l, args, env, by) {
    const given = args.map((a) => (a.re ? [new RegExp(a.re.slice(1, a.re.lastIndexOf('/')), a.re.slice(a.re.lastIndexOf('/') + 1))] : vals(a, env).map((v) => (v.n.t === 'str' || (number(v) && v.n !== ANY.n) ? v.n.v : null)))); if (given.some((g) => !g.length || g.includes(null))) return null; const all = given.reduce((l, g) => l.flatMap((a) => g.map((x) => [...a, x])), [[]]); if (all.length > 1 && (!loose || all.length * l.length > 200)) return null; // every way there is to fill it in
    return all.flatMap((with_) => { const key = `${how} ${with_.join(' ')}${loose ? ` ${idOf(by)}` : ''}`; return l.map((v) => (v.n.t !== 'str' || (loose && v.n.by?.includes(by)) ? v : { n: ((v.n.after ??= {})[key] ??= { t: 'str', at: v.n.at, v: TEXTS[how](v.n.v, ...with_), box: v.n.box, by: [...(v.n.by ?? []), by] }), env: null })); }); // `t = t.slice(1)` is done once and not again to what came out of it
  }
  /** Names of lists that something is taken out of or put into while the game runs. */
  const stirred = new Set(); for (const c of calls) if (c.f.t === 'mem' && /^(?:push|unshift|pop|shift|splice|sort|reverse|fill|copyWithin)$/.test(c.f.p)) stirred.add(c.f.o.t === 'mem' ? `.${c.f.o.p}` : c.f.o.name);
  /** Is this list exactly the one that is written there: not filtered, not cut, not another one by now? */
  const asked = new Map(), pure = (e, d = 0) => { if (!e || d > 5) return false; let r = asked.get(e); if (r === undefined) { asked.set(e, false); asked.set(e, (r = written(e, d))); } return r; }, written = (e, d) => { if (e.t === 'arr') return true; if (e.t === 'any') return e.list.every((x) => pure(x, d + 1)); if (e.t === 'mem') return !tree.moves.has(`.${e.p}`) && !stirred.has(`.${e.p}`) && (e.o.t === 'id' || pure(e.o, d + 1)); if (e.t !== 'id' || tree.moves.has(e.name) || stirred.has(e.name)) return false; const l = lookup(e.name, e.scope), x = l?.length === 1 && !l[0].path ? l[0] : null; if (!x?.param) return !!x?.init && pure(x.init, d + 1); const cs = callers.get(x.param) ?? []; return cs.length > 0 && cs.every((c) => !c.args.some((a) => a.t === 'spread') && !!c.args[x.index] && pure(c.args[x.index], d + 1)); };
  /**
   * A list with something between its entries. Where that is a comma or another sign, each entry is a text of its own, and the page finds them one by one; the same list may be shown with fewer of
   * them. A list that stands there as it is, with a space between: that is one text, as if it had been written in one. Words between entries nobody can take apart: they are marked with `glue`.
   */
  function joined(o, l, args, env) {
    const sep = args.length ? vals(args[0], env).map((v) => (v.n.t === 'str' ? v.n.v : null)) : [',']; if (sep.length !== 1 || sep[0] === null) return elems(l); const by = sep[0]; if (SEAM.test(by)) return elems(l);
    if (pure(o) && l.every((v) => v.n.t === 'arr' && v.n.list.length && !v.n.list.some((x) => x.t === 'spread'))) return l.map(({ n, env: at }) => {
      const one = ((n.after ??= {})[`join ${by}`] ??= (() => { const each = n.list.map((x) => (x.t === 'str' || x.t === 'num' ? String(x.v) : null)); if (!each.includes(null)) return { t: 'str', at: n.at, v: each.join(by), box: n.box }; const parts = [''], list = [], codes = []; n.list.forEach((x, i) => { if (i) parts[parts.length - 1] += by; if (each[i] !== null) parts[parts.length - 1] += each[i]; else { list.push(x); codes.push(n.codes?.[i] ?? 'n'); parts.push(''); } }); return { t: 'mix', at: n.at, parts, list, codes, box: n.box }; })());
      return { n: one, env: one.t === 'mix' && matters(one, at) ? at : null };
    });
    return elems(l).map((v) => (textual(v) ? { ...v, glue: by } : v));
  }
  /** What g.line(text, values) says: the text with its blanks, `{what}` as `${values.what}` would be; one for each plural form, and each knows the others. */
  function sentences(v, given, env) {
    const made = (n) => { if (n?.t !== 'str') return n; const o = given ? vals(given, env).filter((x) => x.n.t === 'obj') : [], of = (k) => o.flatMap((x) => x.n.props.filter((q) => q.key === k).map((q) => q.value))[0], names = [], list = [], parts = ['']; let from = 0; for (const m of n.v.matchAll(/\{(\w+)\}/g)) { const x = of(m[1]); if (!x) continue; parts[parts.length - 1] += n.v.slice(from, m.index); from = m.index + m[0].length; names.push(m[1]); list.push(x); parts.push(''); } parts[parts.length - 1] += n.v.slice(from); return names.length ? { t: 'mix', at: n.at, parts, list, codes: names, names, box: n.box } : n; };
    if (v.n.t !== 'obj') return [{ n: ((v.n.said ??= new Map()).get(given) ?? v.n.said.set(given, made(v.n)).get(given)), env }];
    const all = {}, set = ((v.n.said ??= new Map()).get(given) ?? v.n.said.set(given, { all }).get(given)); if (!set.list) set.list = v.n.props.filter((q) => q.key).map((q) => { const n = made(vals(q.value, v.env)[0]?.n); if (!n) return null; const one = { ...n, id: undefined, form: { name: q.key, of: set } }; set.all[q.key] = one; return one; }).filter(Boolean); return set.list.map((n) => ({ n, env }));
  }
  /** `g.sound.play(...)` is the engine's: no function of the game that is called play as well, and a studio has three hundred of those, unless the game has a `sound` of its own with something in it. */
  const PARTS = /^(?:sound|ui|cam|world|people|props|fx|light|rng|input|score|save|place|vehicles)$/, engines = (o) => o?.t === 'mem' && PARTS.test(o.p) && !(fields.get(o.p) ?? []).some((v) => !/^(?:str|num|bool|none|mix)$/.test(v.t)), named = new Map();
  /** Which functions a call reaches, by name alone. */
  const reach = (f, d = 0) => { if (d > 5 || !f) return []; if (f.t === 'fn') return [f]; if (f.t === 'class') { const own = f.props.filter((p) => p.key === 'constructor').map((p) => p.value); return own.length || !f.base ? own : reach(f.base, d + 1); } if (f.t === 'any') return f.list.flatMap((x) => reach(x, d + 1)); if (f.t === 'id') return (lookup(f.name, f.scope) ?? []).flatMap((x) => (x.init && !x.path ? reach(x.init, d + 1) : x.path ? (fields.get(x.path.at(-1)) ?? []).flatMap((v) => reach(v, d + 1)) : [])); if (f.t === 'mem') { if (engines(f.o)) return []; const key = `${d} ${f.p}`; let l = named.get(key); if (!l) named.set(key, (l = (fields.get(f.p) ?? []).flatMap((v) => reach(v, d + 1)))); return l; } return f.t === 'idx' && f.o.t === 'id' ? (lookup(f.o.name, f.o.scope) ?? []).flatMap((x) => (x.init?.t === 'obj' ? x.init.props.flatMap((q) => reach(q.value, d + 1)) : x.init?.t === 'arr' ? x.init.list.flatMap((q) => reach(q, d + 1)) : [])) : []; };
  // Two functions may have one name: once(id, text) here, once(who, id, text) there. A call with three arguments means the one that takes as many, if there is one.
  const takes = (f, c) => f.rest !== undefined || f.params.length >= c.args.length || c.args.some((a) => a.t === 'spread');
  const callers = new Map(), handed = new Map(), hand = (c, all) => { const fits = all.some((o) => takes(o, c)); for (const f of new Set(fits ? all.filter((o) => takes(o, c)) : all)) { const l = callers.get(f), had = handed.get(f); if (!l) { callers.set(f, [c]); handed.set(f, new Set([c])); } else if (!had.has(c)) { had.add(c); l.push(c); } } }; for (const c of calls) hand(c, reach(c.f));
  // `each(ROOMS, (t) => g.ui.tell(t))`: what is handed over to each() is called in there.
  if (loose) for (const c of calls) { const x = c.f.t === 'id' ? lookup(c.f.name, c.f.scope)?.find((q) => q.param && !q.path) : null; if (x) for (const by of [...(callers.get(x.param) ?? [])]) hand(c, reach(by.args[x.index])); }
  /** Every way in which a function is called, a few helpers deep. */
  let known_ = new Map(), knownOf = null, cuts = 0; // found once for each function and depth, until something new is known (`now` is another map then); not where a circle was cut short
  const contexts = (fn, d = 0, trail = NONE) => { if (!fn) return [null]; if (knownOf !== now) { known_ = new Map(); knownOf = now; } const key = `${idOf(fn)}|${d}`, had = known_.get(key); if (had) return had; const was = cuts, all = ways(fn, d, trail); if (cuts === was) known_.set(key, all); return all; };
  const ways = (fn, d, trail) => {
    const outer = contexts(fn.outer, d, trail), cs = callers.get(fn) ?? [], p = fn.passed;
    if (!cs.length && p && fn.params.length && p.call.f.t === 'mem' && EACH.test(p.call.f.p)) { const out = new Set(); for (const o of outer) for (const x of elems(vals(p.call.f.o, o))) if (out.size < 2000) out.add(frame(fn, [[x]], o, 1)); if (out.size) return [...out]; }
    if (trail.has(fn)) cuts++; if (!cs.length || d > 2 || !fn.params.length || trail.has(fn)) return outer; const on = new Set(trail).add(fn), out = new Set(); const all = cs.flatMap((c) => contexts(c.fn, d + 1, on).map((e) => [c, e])), pass = (strict) => { for (const [c, e] of all) { if (out.size > 4000) break; for (const q of strict ? situations(c, e) : [e]) { const given = bound(fn, c.args, q); for (const o of outer) out.add(frame(fn, given, o, 1)); } } }; pass(true); if (!out.size) pass(false); return [...out]; };
  /** The variable a piece comes out of, `line` in `line.text`: its declaration, unless it is only another name for one. */
  function root(e) { let x = null; for (let k = 0; e && k < 8; k++) { if (e.t === 'pass') { e = e.a; continue; } if (e.t === 'mem' || e.t === 'idx') { e = e.o; continue; } if (e.t !== 'id') break; const l = lookup(e.name, e.scope); if (l?.length !== 1) break; if (l[0].param || l[0].of || l[0].path || l[0].init?.t !== 'id') { x = l[0]; break; } e = l[0].init; } return x && (x.param || x.init || x.of) ? x : null; }
  const ROW = (v) => v.n.t === 'arr' || v.n.t === 'obj', ANYBODY = (v) => ROW(v) || (v.n.t === 'call' && traits.has(v.n));
  /** One situation for each row of a table, or each person, that this variable can be, so that sentence and speaker stay together: `const [who, text] = line`. */
  function apart(x, env, kind) {
    const src = x.init ?? x.of; if (src) for (let f = env; f; f = f.up) if (f.fn === src) return [env]; // it is one of them already
    const rows = uniq((x.param ? argument({ ...x, path: undefined }, env) : x.of ? elems(vals(x.of, env)) : vals(x.init, env)).filter(kind)); return rows.length < 2 ? [env] : rows.map((v) => fixed(x, v, env));
  }
  /** The same situation, with this variable known. */
  function fixed(x, v, env) { if (!x.param) return rowFrame(x.init ?? x.of, v, env); let at = env; while (at && at.fn !== x.param) at = at.up; const g = at ? [...at.given] : []; g[x.index] = [v]; for (let k = 0; k < g.length; k++) g[k] ??= []; return frame(x.param, g, at === env && at ? at.up : env, at?.depth ?? 1); }
  const tests = (g) => { const out = [], walk = (t) => { if (!t) return; if (t.no) walk(t.a); else if (t.and ?? t.or) (t.and ?? t.or).forEach(walk); else if (t.t === 'is') out.push(t.a, t.b); else if (t.t === 'call' && t.f.p === 'includes') out.push(...t.args); }; for (; g; g = g.up) walk(g.test); return out; };
  /**
   * The situations in which a call is reached: one for each row its arguments come from and for each person or row its conditions ask about, without those the conditions rule out:
   * `if (line.who === 'walt')`, `if (p.name === 'Ray')`. When nothing is left the conditions were misread, and all count.
   */
  function situations(c, env, args = c.args) {
    let out = [env]; const done = new Set(), split = (e, kind) => { const x = root(e), key = x && (x.param ? `${idOf(x.param)}.${x.index}` : x.init ?? x.of); if (!x || done.has(key)) return; done.add(key); const l = out.flatMap((q) => apart(x, q, kind)); if (l.length <= 4000) out = l; };
    for (const e of tests(c.guard)) split(e, ANYBODY); for (const e of args) split(e, ROW); if (!c.guard || loose) return out;
    const left = out.filter((q) => { for (let g = c.guard; g; g = g.up) { const t = truth(g.test, q); if (t !== null && t !== g.yes) return false; } return true; }); return left.length ? left : env ? [] : out;
  }
  /** `g.people.add(FOLK[n], { name: NAMES[n], voice: VOICES[n] })`: one situation for each n, when nobody knows it beforehand. */
  function spread(list, env) {
    const at = list.filter((e) => e?.t === 'idx' && e.k.t === 'id' && !vals(e.k, env).length).map((e) => [root(e.k), Math.max(0, ...vals(e.o, env).map((v) => (v.n.t === 'arr' ? v.n.list.length : 0)))]).filter(([x, n]) => x && !x.path && n > 1 && n <= 60); if (!at.length || at.some(([x]) => x !== at[0][0])) return [env];
    return Array.from({ length: Math.min(...at.map(([, n]) => n)) }, (_, v) => fixed(at[0][0], { n: { t: 'num', v, id: -1 - v }, env: null }, env));
  }
  /** A helper that nobody calls. */
  const unused = (fn) => !!fn && fn.params.length > 0 && !fn.passed && !fn.box && !callers.get(fn)?.length;
  return { vals, prop, elems, nth, owners, contexts, situations, spread, unused, is, master, people, sounds, lookup, mate, rounds, traits, folk, forget, pilots, fresh, filed, entry };
}

/** true, false or both, as far as one can see. */
function truths(e, env, vals) { if (!e) return [false]; if (e.t === 'bool' || e.t === 'num' || e.t === 'str') return [!!e.v]; if (e.no) return truths(e.a, env, vals).map((x) => !x); const l = vals(e, env); if (!l.length) return e.t === 'id' ? [false, true] : [true, false]; return [...new Set(l.map((v) => ('v' in v.n ? !!v.n.v : true)))]; }

/**
 * What a game's source says about its speakers. `files`: paths, or { file, text }. `voices`: names of all voices.
 *   people: [{ names, called, voices, ids, moods }]   everybody added to g.people, pilots and the player, under every name the source gives them; `called`: his own name
 *   lines:  [{ file, line, call, text, people, voices, sure, moods, loud, radio, over, placed }]
 * One entry for each sentence of each say() or speak(). `people` and `voices` are those who can say it; `sure` is false when the source does not tell, or when nobody can see which row it is that is said there: then
 * they are only those who might. `firm` when
 * mood and loudness are the same whatever happens. `text` is
 * null for what is put together while the game runs; `parts` are then the pieces that are known. `tired`: there are more ways through the source than anybody can follow, so something may be missing.
 */
export async function speakers(files, voices) {
  const out = { people: [], lines: [] }; for (const one of await flat(files)) { const { tired, ...r } = read(one, voices); out.people = out.people.concat(r.people); out.lines = out.lines.concat(r.lines); if (tired) out.tired = true; } return out;
}
function read({ text: code, where }, known) {
  const tree = parse(code), { vals, prop, elems, contexts, situations, spread, unused, people: isPeople, sounds, mate, rounds, traits, folk, forget, fresh, pilots } = follow(tree), strs = (l) => [...new Set(l.filter((v) => v.n.t === 'str').map((v) => v.n.v))], isVoice = (v) => known.has(v);
  rounds(3, () => { for (const c of tree.calls) if (c.f.t === 'mem' && /^(?:say|speak|add)$/.test(c.f.p)) { vals(c.f.o); c.args.forEach((a) => vals(a)); } });
  // ---- everybody there is
  const people = new Map(), person = (n) => people.get(n) ?? null, names = (l) => l.filter((x) => typeof x === 'string' && x.trim());
  const options = (c, env) => { const o = vals(c.args[1], env), of = (k) => strs(prop(o, k) ?? []); return { name: of('name'), voice: of('voice').filter(isVoice), id: strs(vals(c.args[0], env)), mood: of('mood') }; };
  const added = tree.calls.filter((c) => c.f.t === 'mem' && c.f.p === 'add' && isPeople(c.f.o)), several = new Map();
  // One call can add a whole cast: `for (const c of CAST) g.people.add(c.id, { name: c.name, voice: c.voice })`. Then everybody is somebody of his own.
  for (const c of added) {
    const own = c.args[1]?.t === 'obj' ? c.args[1].props.filter((p) => p.key === 'name' || p.key === 'voice').map((p) => p.value) : [], all = [c.args[0], ...own], kinds = new Map(), key = (o) => JSON.stringify([o.name, o.voice, o.id]);
    for (const e of contexts(c.fn).flatMap((e) => situations(c, e, all)).flatMap((e) => spread(all, e))) { const o = options(c, e); if (kinds.size < 61) kinds.set(key(o), o); }
    if (kinds.size > 1 && kinds.size < 61 && [...kinds.values()].every((o) => o.name.length === 1)) several.set(c, new Map([...kinds].map(([k, o]) => [k, { n: { t: 'call', f: c.f, args: c.args, at: c.at, one: o }, env: null }])));
  }
  if (several.size) { forget(); for (const [c, l] of several) folk.set(c, (env) => { const one = env && l.get(JSON.stringify(((o) => [o.name, o.voice, o.id])(options(c, env)))); return one ? [one] : [...l.values()]; }); }
  const known_ = (n, o, more = {}) => { traits.set(n, o); people.set(n, { names: new Set(more.names ?? []), called: o.name, voices: o.voice, ids: o.id, moods: o.mood, ...more, ...(more.names ? { names: new Set(more.names) } : {}) }); };
  for (const c of added) if (several.has(c)) for (const { n } of several.get(c).values()) known_(n, n.one, { names: c.named ?? [] }); else known_(c, options(c, null), { names: c.named ?? [] });
  rounds(3, () => { for (const c of tree.calls) if (c.f.t === 'mem' && /^(?:say|speak|assign)$/.test(c.f.p)) { vals(c.f.o); c.args.forEach((a) => vals(a)); } for (const x of tree.sets) if (x.to.t === 'mem' && /^(?:name|voice)$/.test(x.to.p)) vals(x.to.o); });
  for (const [call, n] of pilots) if (!people.has(n)) { const o = call?.args?.[1] ? prop(vals(call.args[1], null), 'pilot') ?? [] : [], of = (k) => strs(prop(o, k) ?? []); known_(n, { name: of('name'), voice: of('voice').filter(isVoice), id: [...strs(o), ...of('id')], mood: [] }, { names: ['pilot'] }); }
  const who_ = (k) => { if (!people.has(k)) people.set(k, { names: new Set([k]), called: [], voices: [], ids: [], moods: [], player: true }); return people.get(k); };
  // Names and voices that come later: `plane.pilot.name = 'Walt'`, `Object.assign(plane.pilot, { name: 'Walt', voice: 'man_gravel' })`, and what the player is called.
  const later = (list, key, value) => { const l = names(strs(value)).filter((v) => key !== 'voice' || isVoice(v)); if (l.length) for (const v of list) { const t = traits.get(v.n); if (t) t[key].push(...l.filter((x) => !t[key].includes(x))); } };
  for (const x of tree.sets) if (x.to.t === 'mem' && /^(?:name|voice)$/.test(x.to.p) && x.value) later(vals(x.to.o), x.to.p, vals(x.value));
  for (const c of tree.calls) { if (c.f.t !== 'mem') continue; if (c.f.p === 'assign' && c.f.o.name === 'Object' && c.args.length > 1) { const who = vals(c.args[0]); for (const k of ['name', 'voice']) later(who, k, c.args.slice(1).flatMap((a) => prop(vals(a), k) ?? [])); } if (c.f.p === 'walk' && c.args[0]) { const o = vals(c.args[0]), of = (k) => names(strs(prop(o, k) ?? [])), voice = of('voice').filter(isVoice), called = of('name'); if (voice.length || called.length) { const p = who_(mate(c.f.o) ? 'mate' : 'player'); p.called.push(...called); p.voices.push(...voice); } } }
  const holder = (v) => v.n.player ?? (v.n.t === 'call' ? v.n : null);
  /** A squad speaks through one of its members. */
  const team = (v) => v.n.t === 'call' && v.n.f?.p === 'squad', each = (v) => (v.n.t === 'arr' || v.n.t === 'bag' ? elems([v]) : [v]);
  for (const [k, list] of tree.fields) for (const v of list) if (v.t === 'id' || v.t === 'mem' || v.t === 'any') { const l = vals(v).map(holder); if (l.length === 1 && l[0]) { if (typeof l[0] === 'string') who_(l[0]); person(l[0])?.names.add(k); } }
  const first = (w) => w.trim().split(/[\s,]+/)[0]; const alias = new Map(); for (const [n, p] of people) { for (const a of [...p.names, ...p.called, ...p.called.map(first), ...p.ids]) { const k = a.toLowerCase(), l = alias.get(k); if (l) l.add(n); else alias.set(k, new Set([n])); } }
  const named = (w) => { const l = typeof w === 'string' && w.trim() ? alias.get(w.toLowerCase()) ?? (w.length < 30 ? alias.get(first(w).toLowerCase()) : null) : null; return l?.size === 1 ? [...l][0] : null; };
  // `VOICE = { ken: 'man', buddy: 'man_southern' }`, `RAY = { voice: 'pilot', over: true }`: names that stand for voices.
  const stands = new Map(); for (const [k, list] of tree.fields) for (const v of list) { if (k === 'voice' || k === 'id') continue; if (v.t === 'str' && isVoice(v.v)) stands.set(k.toLowerCase(), v.v); }
  // Whoever speaks without a body is known by his name in the captions and by the helper that lets him speak: `const radio = (t) => g.sound.speak(t, { voice: 'woman_dispatcher', name: 'Dispatch' })`.
  for (const c of tree.calls) if (c.f.t === 'mem' && c.f.p === 'speak' && sounds(c.f.o) && c.args[1]) { const o = vals(c.args[1]), v = strs(prop(o, 'voice') ?? []).filter(isVoice); if (v.length === 1) for (const w of [...strs(prop(o, 'name') ?? []).flatMap((x) => [x, first(x)]), ...(c.fn?.named ?? [])]) if (w && !stands.has(w.toLowerCase()) && !alias.has(w.toLowerCase())) stands.set(w.toLowerCase(), v[0]); }
  /** The row of a table in which a sentence stands often names its speaker: { who: 'dale', text }, ['ken', text], dale: [text, text], { voice: 'boy', lines: [text] }. */
  const row = (n, env) => {
    const reading = (key, v) => {
      if (key && NOT_HIM.test(key)) return null; if (v?.t === 'str') { if (isVoice(v.v) && (key === 'voice' || key === null)) return { voice: v.v }; const p = named(v.v); if (p) return { person: p }; const s = stands.get(v.v.toLowerCase()); return s ? { voice: s } : null; }
      if (v && (v.t === 'id' || v.t === 'mem')) { const l = vals(v, env), p = l.map(holder).filter((x) => x && people.has(x)); if (p.length === 1 && l.length === 1) return { person: p[0] }; const s = l.length === 1 && l[0].n.t === 'obj' ? strs(prop(l, 'voice') ?? []).filter(isVoice) : l.length === 1 && l[0].n.t === 'str' && isVoice(l[0].n.v) ? [l[0].n.v] : []; return s.length === 1 ? { voice: s[0] } : null; } return null;
    }, same = (a) => a.person ?? a.voice;
    let child = n; for (let b = n.box, k = 0; b && k < 5; child = b.node, b = b.node.box, k++) {
      const beside = b.node.t === 'obj' ? b.node.props.filter((p) => p.value !== child && p.key !== null).map((p) => [p.key, p.value]) : b.node.list.filter((x) => x !== child).map((x) => [null, x]), hits = beside.map(([key, v]) => [key, reading(key, v)]).filter(([, r]) => r), first = hits.filter(([key]) => /^(?:who|by|speaker|voice|says|from|actor|person)$/i.test(key ?? '')), use = first.length ? first : hits;
      const voiced = use.find(([key]) => key === 'voice') ?? null; if (voiced) return voiced[1]; if (new Set(use.map(([, r]) => same(r))).size === 1) return use[0][1]; if (use.length > 1) return null;
      if (typeof b.key === 'string') { const p = named(b.key); if (p) return { person: p }; const s = stands.get(b.key.toLowerCase()); if (s) return { voice: s }; }
    }
    return null;
  };

  // ---- everything that is said
  const lines = new Map(), glue = (a, b) => [...a.slice(0, -1), a.at(-1) + b[0], ...b.slice(1)], parts = (n) => (n?.t === 'mix' ? n.parts : n?.t === 'sum' ? glue(parts(n.a), parts(n.b)) : n?.t === 'str' || n?.t === 'num' ? [String(n.v)] : ['', '']);
  for (const c of tree.calls) {
    const f = c.f; if (f.t !== 'mem' || !c.args.length || !(f.p === 'say' || (f.p === 'speak' && sounds(f.o)))) continue; if (f.p === 'say' && f.o.t === 'this') continue;
    const at = where(f.at), put = (n, env, more) => { const key = `${c.at} ${n ? (n.id ??= ++ids) : 0} ${more.how}`; let l = lines.get(key); if (!l) { lines.set(key, (l = { ...at, call: f.p, text: n?.t === 'str' ? n.v : null, parts: n && n.t !== 'str' ? parts(n) : null, code: c.args.first.replace(/\s+/g, ' ').slice(0, 60), people: new Set(), voices: new Set(), sure: true, moods: more.moods, loud: more.loud, radio: more.radio, over: more.over, placed: more.placed, firm: true })); } l.firm &&= more.firm; return l; };
    const reached = contexts(c.fn), open = (l) => { const all = new Set(); for (const e of reached) for (const q of all.size < 12000 ? l(e) : [e]) all.add(q); return all; }, strict = open((e) => situations(c, e, [c.args[0]]));
    for (const env of strict.size ? strict : open((e) => [e])) {
      const o = c.args[1] ? vals(c.args[1], env) : [], opt = (k) => prop(o, k), moods = strs(opt('mood') ?? []), flag = (k) => { const src = o.flatMap((v) => (v.n.t === 'obj' ? [v] : [])); if (!src.length) return [false]; const all = src.flatMap((v) => { const p = v.n.props.findLast((q) => q.key === k); return p ? truths(p.value, v.env, vals) : v.n.props.some((q) => q.key === null) ? (prop([v], k) ?? [{ n: { v: false } }]).map((x) => !!x.n.v) : [false]; }); return [...new Set(all)]; };
      const loud = flag('loud'), over = flag('over').includes(true), radio = strs(opt('radio') ?? [])[0] ?? (flag('radio').includes(true) ? 'police' : undefined), placed = !!opt('at'), firm = o.length < 2 && moods.length < 2 && loud.length === 1, how = `${moods} ${loud} ${radio} ${over}`;
      let who = [], voice = [], stranger = false;
      if (f.p === 'say') { const all = vals(f.o, env); let l = all.filter((v) => v.n.t !== 'undef'); if (all.length && !l.length) continue; /* nobody is there in this situation */ if (l.some(team)) { const by = opt('by'); l = by?.length ? by.flatMap(each) : l.flatMap((v) => (team(v) ? v.n.args.flatMap((a) => vals(a, v.env)).flatMap(each) : [v])); } who = [...new Set(l.map(holder).filter((x) => x && (people.has(x) || typeof x === 'string')))]; stranger = !who.length && l.length > 0; if (stranger) continue; } // a scoreboard of the game's own that can say() is no speaker
      else { voice = strs(opt('voice') ?? []).filter(isVoice); const l = placed ? opt('at').map(holder).filter((x) => x && people.has(x)) : []; if (l.length === 1 && !voice.length) who = l; }
      const given = vals(c.args[0], env); if (given.length && given.every((v) => /^(?:undef|num|bool)$/.test(v.n.t))) continue; // in this situation there is nothing to say
      const texts = given.flatMap((v) => (v.n.t === 'arr' || v.n.t === 'bag' ? (v.n.list ?? []).flatMap((x) => (x.n ? [x] : vals(x, v.env))).map((x) => (v.guess ? { ...x, guess: true } : x)) : [v])).filter((v) => v.n.t === 'str' || v.n.t === 'mix' || v.n.t === 'sum');
      if (!texts.length && unused(c.fn)) continue; if (!texts.length) { put(null, env, { how, moods, loud, radio, over, placed, firm }); continue; }
      for (const t of texts) {
        if (t.n.t === 'str' && !t.n.v.trim()) continue; const several = who.length + voice.length !== 1 || (who.length === 1 && typeof who[0] !== 'string' && person(who[0]).voices.length > 1), r = several || t.guess ? row(t.n, t.env) : null;
        // A helper of whose line nobody knows where it comes from may say every one there is. The row of a sentence knows better whose it is.
        if (t.guess && r?.person && who.length && !who.includes(r.person)) continue; const l = put(t.n, t.env, { how, moods, loud, radio, over, placed, firm });
        if (r && (!who.length || !r.person || who.includes(r.person))) { if (r.person) l.people.add(r.person); else l.voices.add(r.voice); l.told = true; continue; }
        for (const w of who) l.people.add(w); for (const v of voice) l.voices.add(v); if (!who.length && !voice.length) l.sure = false; else if (!t.guess) l.told = true;
      }
    }
  }
  const list = new Map([...people].map(([k, p]) => [k, { names: [...new Set([...p.names, ...p.called])], called: p.called, voices: p.voices, ids: p.ids, moods: p.moods, player: !!p.player }]));
  // What is only a guess there and is said for sure somewhere else is said there; else it is told that nobody knows.
  const said = [...lines.values()], sure = new Set(said.filter((l) => l.told && l.sure).map((l) => l.text)); return { tired: fresh(), people: [...list.values()], lines: said.filter((l) => l.told || !l.sure || l.text === null || !sure.has(l.text)).map(({ told, ...l }) => ({ ...l, people: [...l.people].map((p) => list.get(p) ?? { names: [p], voices: [], ids: [], moods: [], player: true }), voices: [...l.voices], sure: l.sure && (!!told || l.text === null) && (l.people.size > 0 || l.voices.size > 0) })) };
}
let ids = 0;

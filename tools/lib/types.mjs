// The exact TypeScript of one part, cut out of the contract and of what the part's folder adds to it: `./gecam help <part> --types`.
import fs from 'node:fs'; import path from 'node:path';
import { ROOT } from './library.mjs'; import { nearest } from '../../engine/src/core/errors.ts';

const SRC = path.join(ROOT, 'engine/src');
/** Classes a game gets hold of: their public methods, as declarations. */
const CLASSES = { core: [['core/random.ts', 'Random', 'g.rng'], ['core/saved.ts', 'Saved', 'g.saved', ['get', 'set', 'clear']], ['input/input.ts', 'VirtualSource', 'what a Pad has besides', ['set', 'press', 'vector', 'clear']], ['core/script.ts', 'Running', 'what g.run() gives back', null, ['step']]], engine: [['engine.ts', 'Engine', 'g.engine', ['use', 'system', 'clear', 'release', 'photo', 'fade', 'scene']]],
  'vehicles/flight': [['vehicles/aircraft.ts', 'Aircraft', "What g.vehicles.add('bush_plane', { ... }) gives: everything of a Vehicle, and this", null, ['id', 'object', 'position', 'velocity', 'flight', 'rotary', 'craft', 'air', 'brain', 'onKnock', 'flown', 'gone', 'step', 'frame', 'dispose', 'siren', 'indicator', 'gear', 'horn', 'remove', 'mount', 'moved', 'shelters', 'take', 'give', 'given', 'release', 'credible', 'learn', 'terms', 'obey', 'bumped']]] }; // the last ones keep the copies of a world alike
/** Where the bracket that opens at `i` closes. */
const shut = (l, i) => { let deep = 0; for (let k = i; k < l.length; k++) { const c = l[k]; if (c === "'") { k = l.indexOf("'", k + 1); if (k < 0) return l.length; } else if ('(<[{'.includes(c)) deep++; else if (')]}'.includes(c) || (c === '>' && l[k - 1] !== '=')) { if (!--deep) return k; } } return l.length; };
/** Where the type that begins at `i` ends: a brace after |, & or => belongs to it, one after a whole type opens the body. */
function typeEnd(l, i) {
  let whole = false; for (; i < l.length; i++) {
    const c = l[i]; if (c === ' ') continue; if (c === ';' || (c === '=' && l[i + 1] !== '>') || (c === '{' && whole)) break;
    if ('|&'.includes(c) || (c === '=' && l[i + 1] === '>')) { whole = false; if (c === '=') i++; } else if ('(<[{'.includes(c)) { i = shut(l, i); whole = true; } else { const w = /^(?:[\w$.]+|'[^']*')/.exec(l.slice(i))?.[0]; if (!w) break; i += w.length - 1; whole = !/^(?:keyof|typeof|readonly|is|extends|infer|unique)$/.test(w); }
  }
  return l.slice(0, i).trimEnd().length;
}
/** The type of a value as it is written out, or '' where nobody can read it. */
const kindOf = (v) => (/^(?:true|false)$/.test(v) ? 'boolean' : /^-?[\d.][\d._e]*$/.test(v) ? 'number' : /^'[^']*'$/.test(v) ? 'string' : '');
/** Parameters as a declaration has them: `seconds = 0` is `seconds?: number`, `o: X = {}` is `o?: X`. */
const plainly = (list) => { const out = []; let deep = 0, from = 0; for (let i = 0; i <= list.length; i++) { const c = list[i]; if (c !== undefined && '(<[{'.includes(c)) deep++; else if (c !== undefined && (')]}'.includes(c) || (c === '>' && list[i - 1] !== '='))) deep--; else if (c === undefined || (c === ',' && !deep)) { out.push(list.slice(from, i).trim()); from = i + 1; } } return out.filter(Boolean).map((p) => { const [, name, rest] = /^([\w$.]+)(.*)$/s.exec(p) ?? [, p, '']; if (rest[0] === ':') { const e = typeEnd(rest, 1); return e < rest.trimEnd().length ? `${name}?${rest.slice(0, e)}` : p; } const v = /^\s*=\s*(.*)$/s.exec(rest)?.[1]; return v === undefined ? p : `${name}?${kindOf(v) ? `: ${kindOf(v)}` : ''}`; }).join(', '); };
/** The public members of a class, as an interface: what each of them says of itself before its body or its value. What has no type to be read is left out. */
function publicOf([file, name, as, only, not = []]) {
  const text = fs.readFileSync(path.join(SRC, file), 'utf8'), at = new RegExp(`^export class ${name}\\b[^{]*\\{\\n`, 'm').exec(text); if (!at) return '';
  const out = [], lines = text.slice(at.index + at[0].length).split('\n'); let doc = [];
  for (const row of lines) {
    if (row === '}') break; const beside = /^ {2}(\/\*\*(?:(?!\*\/).)*\*\/)\s*(\S.*)$/.exec(row), l = beside ? `  ${beside[2]}` : row; if (beside) doc = [`  ${beside[1]}`]; else if (/^ {2}(\/\*\*|\s\*)/.test(l)) { doc.push(l); continue; }
    const m = /^ {2}(?!private|constructor|static|protected|set )(readonly |get |async )?([a-z]\w*)(<[^>]*>)?(\?)?\s*([(:=])/.exec(l), d = doc; doc = []; if (!m || (only && !only.includes(m[2])) || not.includes(m[2]) || d.some((x) => /@internal/.test(x))) continue; const [head, how = '', id, many = '', maybe = '', next] = m, i = head.length;
    const say = (t) => out.push(...d, `  ${t};`), arrow = next === '=' && /^\s*(?:async )?\(/.exec(l.slice(i)), open = next === '(' ? i - 1 : arrow ? i + arrow[0].length - 1 : -1;
    if (open >= 0) { const end = shut(l, open), back = /^\s*:\s*/.exec(l.slice(end + 1)); if (!back) continue; const from = end + 1 + back[0].length, type = arrow ? l.slice(from, from + /\s*=> /.exec(l.slice(from))?.index) : l.slice(from, typeEnd(l, from)); if (how === 'get ') say(`${new RegExp(`^ {2}set ${id}\\(`, 'm').test(text) ? '' : 'readonly '}${id}: ${type}`); else say(`${id}${many}(${plainly(l.slice(open + 1, end))}): ${type}`); continue; }
    const type = next === ':' ? l.slice(i, typeEnd(l, i)).trim() : kindOf(/^\s*([^;]*);/.exec(l.slice(i))?.[1] ?? ''); if (type) say(`${how}${id}${maybe}: ${type}`);
  }
  return `/** ${as} */\ninterface ${name} {\n${out.join('\n')}\n}`;
}
/** Which interfaces belong to which help page, and where the part adds calls of its own. */
const PARTS = {
  'place/buildings': [['Built'], 'place/buildings'], 'place/nature': [['Built'], 'place/nature'], 'place/roads': [['Built', 'Route'], 'place/roads'],
  people: [['PeoplePart', 'Person', 'Mood'], 'people'], vehicles: [['VehiclesPart', 'Vehicle', 'Driver', 'Controls', 'Route'], 'vehicles', /aircraft|flight/], 'vehicles/flight': [['Vehicle'], 'vehicles', /^(?!.*(aircraft|flight))/],
  'people/conflict': [[], 'people'], 'core/together': [['PlayerPart', 'Play', 'Ending', 'Placed'], 'core/together'],
  action: [['PlayerPart', 'WeaponsPart', 'FxPart', 'Effect'], 'action'], camera: [['CamPart', 'Inset'], 'camera'], light: [['SkyPart', 'LightPart', 'Weather'], 'light'], sound: [['SoundPart', 'Playing'], 'sound'], ui: [['UiPart'], 'ui'],
  hub: [['HubSpec', 'Challenge', 'Watched', 'ClipSpec', 'RoundPart'], 'hub'], 'hub/shared-world': [['Play', 'RoundPart'], 'hub/shared-world'],
  input: [['InputPart', 'OwnActions', 'Pad'], 'input'], world: [['WorldPart', 'PropsPart', 'Collider', 'Body', 'Hit', 'Surface', 'Area', 'Place', 'Facing', 'Target', 'Done'], 'world'], core: [['Game', 'GameSpec', 'Pad', 'Results'], 'core'], engine: [[], 'core'],
};
/** Options of fights, hunters, squads and police: a page of their own, or `people` would be twice as long. */
const CONFLICT = /^(?:(?:Fight|Fear|Stalk|Appear|Suspect|Escort|Squad|Order|Arrest)Options|Hideout|Formation|Demand)$/;
/** From `from` to the end of the declaration: the matching brace, or the semicolon of a type. */
function block(text, from) {
  let depth = 0, seen = false; const next = (what, at) => { const k = text.indexOf(what, at); return k < 0 ? text.length : k; }; // what is never closed ends with the text
  for (let i = from; i < text.length; i++) {
    if (text.startsWith('//', i)) { i = next('\n', i); continue; } if (text.startsWith('/*', i)) { i = next('*/', i) + 1; continue; }
    const c = text[i]; if (c === "'" || c === '`') { i = next(c, i + 1); continue; }
    if ('{[('.includes(c)) { depth++; seen ||= c === '{'; } else if ('}])'.includes(c)) { if (--depth === 0 && c === '}' && !/^\s*[&|[>]/.test(text.slice(i + 1, i + 40))) return text.slice(from, i + (text[i + 1] === ';' ? 2 : 1)); } else if (c === ';' && depth === 0) return text.slice(from, i + 1);
    if (!seen && c === '\n' && depth === 0 && /^\n(export|\n)/.test(text.slice(i))) return text.slice(from, i);
  }
  return text.slice(from);
}
const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : e.name.endsWith('.ts') ? [path.join(d, e.name)] : []));

/** A declaration of that name with the comment above it, or ''. */
const declared = (text, name) => { const m = new RegExp(`^((?:/\\*\\*(?:(?!\\*/)[\\s\\S])*\\*/\\n)?)(?:export )?(?:interface|type) ${name}\\b`, 'm').exec(text); return m ? m[1] + block(text, m.index + m[1].length) : ''; };
/** Types of the contract up to this size are printed wherever a call mentions them: Place, Target, Done. The larger ones have a page of their own, and so have the parts. */
const SMALL = 300, elsewhere = (name, text) => text.length > SMALL || /Part$/.test(name);
/** Where a file has a type from: { name there, file }, or null. */
const imported = ({ file, text }, name) => { for (const [, list, from] of text.matchAll(/\bimport\s+(?:type\s+)?\{([^}]*)\}\s+from\s+'(\.[^']*)'/g)) for (const x of list.split(',')) { const [a, b] = x.trim().replace(/^type /, '').split(/\s+as\s+/); if ((b ?? a) === name) return { name: a, file: path.resolve(path.dirname(file), from) }; } return null; };

export function typesOf(part) {
  const [names, dir, skip] = PARTS[part] ?? [[], part], contract = fs.readFileSync(path.join(SRC, 'contract.ts'), 'utf8'), out = []; // [text, the file of the part it comes from]
  for (const n of names) { const b = declared(contract, n); if (b) out.push([b]); }
  for (const c of CLASSES[part] ?? []) out.push([publicOf(c)]);
  const own = (fs.existsSync(path.join(SRC, dir)) ? files(path.join(SRC, dir)) : []).filter((f) => !skip?.test(path.relative(SRC, f))).map((f) => ({ file: f, text: fs.readFileSync(f, 'utf8') }));
  for (const f of own) for (const m of f.text.matchAll(/declare module '[^']*contract\.ts' \{/g)) { const b = block(f.text, m.index); out.push([b.slice(m[0].length, -1).replace(/^\s*\n/, '').trimEnd(), f]); }
  // The types of options and results those calls mention. What the contract declares is meant wherever somebody says it, though a part may have something else of that name for itself (the camera's
  // recorder has a Place). Among the part's own files the one counts that mentions it, then the others.
  const done = new Set(names), said = (t) => new Set(t.replace(/\/\*[\s\S]*?\*\/|\/\/.*|'[^']*'/g, '').match(/\b[A-Z][A-Za-z]{3,}\b/g));
  for (let round = 0; round < 3; round++) for (const [n, from] of new Map(out.flatMap(([t, f]) => [...said(t)].map((n) => [n, f])).reverse())) {
    if (done.has(n) || (part === 'people' && CONFLICT.test(n))) continue; done.add(n);
    if (n === 'CameraModel') { out.push(["/** Your own machine: `{ ...MODELS.hi8, id: 'mine', lens: { ...MODELS.hi8.lens, fov: 70 } }`, with `import { MODELS } from 'gecam'`. All numbers of lens, sensor, electronics, tape and film are explained in engine/src/camera/models.ts. */\ntype CameraModel = typeof MODELS.hi8;"]); for (const x of ['LensSpec', 'SensorSpec', 'ElectronicsSpec', 'TapeSpec', 'FilmSpec', 'CopySpec']) done.add(x); continue; }
    const c = declared(contract, n), mine = own.some((f) => declared(f.text, n)); if (c) { if (!elsewhere(n, c) || (mine && !out.some(([t]) => declared(t.replace(/^ +/gm, ''), n)))) out.push([c]); continue; }
    const at = from && imported(from, n), there = at && own.find((f) => f.file === at.file);
    for (const f of [...(there ? [there] : []), ...(from ? [from] : []), ...own]) { const b = declared(f.text, f === there ? at.name : n); if (b) { if (b.length < 2500) out.push([b, f]); break; } }
  }
  if (part === 'people') out.push(['// The options of fight, fear, stalk, appear, suspect, escort, squads, orders and arrests: ./gecam help conflict --types, or one of them: ./gecam help people.fight']);
  return out.map(([t]) => t).join('\n').replace(/^export /gm, '');
}
/** What a type or class of that name looks like, wherever the engine declares it: `./gecam help Aircraft --types`. */
export function typeNamed(name) {
  const is = (n) => n.toLowerCase() === name.toLowerCase(), all = [path.join(SRC, 'contract.ts'), ...files(SRC)], known = Object.values(CLASSES).flat().find((c) => is(c[1])), out = known ? [publicOf(known)] : [], seen = new Set();
  for (const f of all) { const t = fs.readFileSync(f, 'utf8'); for (const m of t.matchAll(/^((?:[ \t]*\/\*\*(?:(?!\*\/)[\s\S])*\*\/\n)?)[ \t]*(?:export )?(interface|type|(?:abstract )?class) (\w+)\b/gm)) if (is(m[3]) && !(known && /class/.test(m[2]))) { const own = /class/.test(m[2]), b = own ? publicOf([path.relative(SRC, f), m[3], path.relative(SRC, f)]) : m[1] + block(t, m.index + m[1].length); if (b && b.length < (own ? 15000 : 6000) && !seen.has(b)) { seen.add(b); out.push(b); } } }
  return out.join('\n').replace(/^(\s*)export /gm, '$1');
}

/** An interface written on one line, as one line for each member with its comment above. */
function explode(line) {
  const m = /^(\s*(?:export )?interface [^{]+\{)(.*)\}\s*$/.exec(line); if (!m) return [line];
  const out = [], t = m[2]; let deep = 0, from = 0;
  for (let i = 0; i < t.length; i++) { if (t.startsWith('/*', i)) { i = t.indexOf('*/', i) + 1; continue; } const c = t[i]; if (c === "'") { i = t.indexOf("'", i + 1); continue; } if ('({['.includes(c)) deep++; else if (')}]'.includes(c)) deep--; if (deep === 0 && (c === ';' || i === t.length - 1)) { out.push(t.slice(from, i + 1).trim()); from = i + 1; } }
  return [m[1], ...out.filter(Boolean).flatMap((o) => { const d = /^((?:\/\*\*(?:(?!\*\/).)*\*\/\s*)*)(.*)$/.exec(o); return [...(d[1] ? [`  ${d[1].trim()}`] : []), `  ${d[2].replace(/;?$/, ';')}`]; }), '}'];
}
/** Large things many calls take or give back, and whose page prints them. */
const COMMON = { Vehicle: 'vehicles', RoadVehicle: 'vehicles', Person: 'people', Route: 'roads', Built: 'buildings', Game: 'game', Driver: 'vehicles', Playing: 'sound' };
/** One call or property of a part, with its comment and the types it mentions: `./gecam help ui.gauge`. */
export function callOf(part, name) {
  const places = /^place/.test(part) || part === 'place' ? ['place/buildings', 'place/nature', 'place/roads'] : [part === 'flight' ? 'vehicles/flight' : part], out = [], names = new Set();
  for (const p of PARTS[places[0]] || places.length > 1 ? places : []) {
    const text = typesOf(p), lines = text.split('\n').flatMap(explode), calls = [], options = [];
    /** The declaration of a type: from the page, or from where the page leaves it out, as the options of a fight or those of g.end: one call is shown with all of them. */
    const meaning = (n) => { const t = new RegExp(`(?:/\\*\\*(?:(?!\\*/)[\\s\\S])*\\*/\\n)?^(?:interface|type) ${n}\\b`, 'm').exec(text); if (t) return block(text, t.index); for (const f of [path.join(SRC, 'contract.ts'), ...files(path.join(SRC, (PARTS[p] ?? [])[1] ?? p))]) { const b = declared(fs.readFileSync(f, 'utf8'), n); if (b) return b.replace(/^export /gm, ''); } return ''; };
    for (let i = 0; i < lines.length; i++) {
      const m = /^\s*(?:\/\*\*(?:(?!\*\/).)*\*\/)?\s+(?:readonly |get |set )?([A-Za-z]\w*)\??\s*[(:<]/.exec(lines[i]); if (!m || /^\s*(\/\/|\*)/.test(lines[i])) continue; names.add(m[1]); if (m[1] !== name) continue;
      let a = i; if (/\*\/\s*$/.test(lines[a - 1] ?? '')) { do a--; while (a > 0 && !/\/\*\*/.test(lines[a])); }
      let e = i, deep = 0; for (; e < lines.length; e++) { for (const c of lines[e].replace(/\/\/.*|\/\*.*?\*\/|'[^']*'/g, '')) if ('({['.includes(c)) deep++; else if (')}]'.includes(c)) deep--; if (deep <= 0 && /[;}]\s*(\/\/.*|\/\*.*\*\/\s*)?$/.test(lines[e])) break; }
      const own = lines.slice(a, e + 1).join('\n'), extra = [], also = new Set(), long = new Set(); let look = own; const had = new Set();
      for (let round = 0; round < 2; round++) for (const n of new Set(look.replace(/\/\*[\s\S]*?\*\/|\/\/.*|'[^']*'/g, '').match(/\b[A-Z][A-Za-z]{2,}\b/g))) { if (had.has(n)) continue; had.add(n); if (COMMON[n] && !new RegExp(`^\\s*(export )?interface ${n}\\b`).test(own)) { also.add(n); continue; } const b = meaning(n); if (b.length > (round ? 1800 : 4500)) long.add(n); else if (b) { extra.push(b); look += '\n' + b; } }
      (new RegExp(`(^|[\\s/])${name}\\??\\s*(<[^>]*>)?\\(`, 'm').test(own.replace(/\/\*[\s\S]*?\*\//g, '')) ? calls : options).push([own, ...extra, ...(also.size + long.size ? [`(${[...[...also].map((n) => [n, COMMON[n]]), ...[...long].map((n) => [n, PAGES[Object.keys(PARTS).find((p) => PARTS[p][0].includes(n))] ?? n])].map(([n, where]) => `${n}: ./gecam help ${where} --types`).join(', ')})`] : [])].join('\n')); i = e;
    }
    // `place.forest` asks for the call, not for an option of some road that is also called forest.
    out.push(...(calls.length ? calls : options));
  }
  const like = [...names].filter((n) => n.toLowerCase().includes(name.toLowerCase())), near = [...new Set([...like, ...nearest(name, [...names])])].slice(0, 3).join(', ');
  return { text: [...new Set(out)].join('\n'), near };
}

/** Name of each part's help page, as one types it. */
const PAGES = { core: 'game', 'core/together': 'together', 'place/buildings': 'buildings', 'place/nature': 'nature', 'place/roads': 'roads', people: 'people', 'people/conflict': 'conflict', vehicles: 'vehicles', 'vehicles/flight': 'flight', action: 'action', camera: 'camera', light: 'light', sound: 'sound', ui: 'ui', input: 'input', world: 'world', hub: 'hub', 'hub/shared-world': 'shared-world' };
/** A word that is no part: what is called that, in whichever part, and the lines of the help pages that use it. */
export function mentions(word) {
  const calls = new Map(), lines = [], name = word.replace(/[^\w.]/g, '');
  for (const [part, page] of Object.entries(PAGES)) { const t = PARTS[part] ? callOf(part, word).text : ''; if (t && !calls.has(t)) calls.set(t, page); }
  const w = calls.size ? new RegExp(`(?<![A-Za-z ])${name}\\b`) : new RegExp(`(?<![A-Za-z])${name}`, 'i'); // the name of a call as code writes it, else the word
  for (const [part, page] of Object.entries(PAGES)) {
    const f = path.join(SRC, part, 'HELP.md'); if (fs.existsSync(f)) for (const l of fs.readFileSync(f, 'utf8').split('\n')) if (w.test(l)) lines.push([page, l.trim()]);
  }
  return { calls: [...calls].map(([text, page]) => ({ text, page })), lines };
}
/** Which part `g.<name>` belongs to. */
const HOME = { sky: 'light', light: 'light', place: 'place', cam: 'camera', player: 'action', weapons: 'action', fx: 'action', props: 'world', world: 'world', people: 'people', vehicles: 'vehicles', sound: 'sound', ui: 'ui', input: 'input', rng: 'core', saved: 'core', engine: 'engine' };
/** The calls and the values of `g.sky` or of `g` itself, by name, as the contract and the parts declare them. */
function membersOf(prop) {
  const home = prop && prop !== 'pad' ? HOME[prop] : 'core', name = prop === 'pad' ? 'Pad' : prop ? prop[0].toUpperCase() + prop.slice(1) + 'Part' : 'Game', calls = new Set(), values = new Set(); if (!home) return { calls: [], values: [] };
  for (const p of home === 'place' ? ['place/buildings', 'place/nature', 'place/roads'] : [home]) for (const own of prop === 'rng' || prop === 'saved' ? [prop === 'rng' ? 'Random' : 'Saved'] : prop === 'pad' ? [name, 'VirtualSource'] : [name]) {
    const text = typesOf(p); for (const m of text.matchAll(new RegExp(`^\\s*(?:export )?interface ${own}\\b[^{]*\\{`, 'gm'))) {
      const body = block(text, m.index).slice(m[0].length, -1).replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, ''); let deep = 0, at = 0;
      for (let i = 0; i <= body.length; i++) { const c = body[i]; if (c && '({[<'.includes(c)) deep++; else if (c && (')}]'.includes(c) || (c === '>' && body[i - 1] !== '='))) deep--; else if (c === undefined || (deep === 0 && (c === ';' || c === '\n'))) { const q = /^\s*(?:readonly |get |set )?([A-Za-z]\w*)\??\s*([(<:])/.exec(body.slice(at, i)); at = i + 1; if (q) (q[2] === ':' ? values : calls).add(q[1]); } }
    }
  }
  return { calls: [...calls], values: [...values].filter((v) => !calls.has(v)) };
}
/** For "g.sky.set is not a function": what that call may have been meant to be. */
export function meant(message) {
  const m = /([\w$.()[\]]*?)\.?(\w+) is not a function/.exec(message); if (!m) return ''; const [, on, name] = m, part = /(?:^|\.)pad$/.test(on) ? 'pad' : /(?:^|\.)g\.(\w+)$/.exec(on)?.[1], self = /(?:^|\.)g$/.test(on);
  if (part === 'pad' || (part && HOME[part]) || self) {
    const { calls, values } = membersOf(part), what = part === 'pad' ? 'pad' : part ? `g.${part}` : 'g', near = nearest(name, calls).slice(0, 2), page = !part || part === 'pad' ? 'game' : { place: 'buildings nature roads', core: 'game' }[HOME[part]] ?? HOME[part];
    if (values.includes(name)) return `${what}.${name} is a value: write it without brackets, or give it a new one with =. ./gecam help ${page}`;
    return `${near.length ? `did you mean ${near.map((n) => `${what}.${n}`).join(' or ')}? ` : ''}${what} has the calls ${calls.join(', ')}${values.length ? `; and the values ${values.slice(0, 24).join(', ')}` : ''}. ./gecam help ${page}`;
  }
  const at = Object.entries(PAGES).filter(([p]) => PARTS[p] && callOf(p, name).text).map(([, page]) => page); return at.length ? `other things have a call of that name: ./gecam help ${at[0]}.${name}` : '';
}

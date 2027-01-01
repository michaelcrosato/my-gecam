// The exact TypeScript of one part, cut out of the contract and of what the part's folder adds to it: `./gecam help <part> --types`.
import fs from 'node:fs'; import path from 'node:path';
import { ROOT } from './library.mjs'; import { nearest } from '../../engine/src/core/errors.ts';

const SRC = path.join(ROOT, 'engine/src');
/** A source, read once: one question to the help looks into some of them a hundred times. */
const read = new Map(), textOf = (f) => { let t = read.get(f); if (t === undefined) read.set(f, (t = fs.readFileSync(f, 'utf8'))); return t; };
/** What keeps the copies of a world alike: nothing for a game. */
const ALIKE = ['take', 'give', 'given', 'release', 'facts', 'credible', 'learn', 'terms', 'obey', 'bumped', 'leave'];
/** Classes a game gets hold of: their public methods, as declarations. [file, name, what it is, only these, all but these, what it extends, words that mean something else to a game] */
const CLASSES = { core: [['core/random.ts', 'Random', 'g.rng'], ['core/saved.ts', 'Saved', 'g.saved', ['get', 'set', 'clear']], ['input/input.ts', 'VirtualSource', 'what a Pad has besides', ['set', 'press', 'vector', 'clear'], [], '', ['Stays until changed.', 'For this step: an autopilot says it again in every step, for as long as it is to hold.']], ['core/script.ts', 'Running', 'what g.run() gives back', null, ['step']]], engine: [['engine.ts', 'Engine', 'g.engine', ['use', 'system', 'clear', 'release', 'photo', 'fade', 'scene']]],
  world: [['props/opens.ts', 'Opening', "What g.props.opens('fridge', { ... }) gives", null, ['gone']], ['props/opens.ts', 'OpenPart', "One of its doors or drawers: fridge.part('freezer')", ['name', 'object', 'seconds', 'inside', 'room', 'locked', 'amount', 'isOpen', 'open', 'close', 'toggle']]],
  'vehicles/boats': [['vehicles/boat.ts', 'Boat', "What g.vehicles.add('boat_fishing', { ... }) gives. For a game's own state: import { game, type Boat } from 'gecam'", null, [...ALIKE, 'id', 'object', 'position', 'velocity', 'hull', 'data', 'dice', 'step', 'enters', 'helm', 'over', 'panes', 'remove', 'place', 'wound', 'gear', 'siren', 'indicator', 'gone'], 'Vehicle']],
  'vehicles/flight': [['vehicles/aircraft.ts', 'Aircraft', "What g.vehicles.add('bush_plane', { ... }) gives. For a game's own state: import { game, type Aircraft } from 'gecam'", null, [...ALIKE, 'dice', 'id', 'object', 'position', 'velocity', 'flight', 'rotary', 'craft', 'air', 'brain', 'onKnock', 'flown', 'gone', 'step', 'frame', 'dispose', 'siren', 'indicator', 'gear', 'horn', 'remove', 'mount', 'moved', 'shelters'], 'Vehicle']] };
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
const kindOf = (v) => (/^(?:true|false)$/.test(v) ? 'boolean' : /^-?[\d.][\d._e]*$/.test(v) ? 'number' : /^'[^']*'$/.test(v) ? 'string' : /^new ([A-Z]\w*(?:<[^()]*>)?)\(/.exec(v)?.[1] ?? '');
/** Parameters as a declaration has them: `seconds = 0` is `seconds?: number`, and so is `seconds = this.seconds` where the class says so (`text`); `o: X = {}` is `o?: X`. */
const plainly = (list, text = '') => { const out = []; let deep = 0, from = 0; for (let i = 0; i <= list.length; i++) { const c = list[i]; if (c !== undefined && '(<[{'.includes(c)) deep++; else if (c !== undefined && (')]}'.includes(c) || (c === '>' && list[i - 1] !== '='))) deep--; else if (c === undefined || (c === ',' && !deep)) { out.push(list.slice(from, i).trim()); from = i + 1; } } return out.filter(Boolean).map((p) => { const [, name, rest] = /^([\w$.]+)(.*)$/s.exec(p) ?? [, p, '']; if (rest[0] === ':') { const e = typeEnd(rest, 1); return e < rest.trimEnd().length ? `${name}?${rest.slice(0, e)}` : p; } const v = /^\s*=\s*(.*)$/s.exec(rest)?.[1]; if (v === undefined) return p; const kind = kindOf(v) || new RegExp(`\\b${/^this\.(\w+)/.exec(v)?.[1]}: (number|string|boolean)\\b`).exec(text)?.[1]; return `${name}?${kind ? `: ${kind}` : ''}`; }).join(', '); };
/** The public members of a class, as an interface: what each of them says of itself before its body or its value. What has no type to be read is left out. */
function publicOf([file, name, as, only, not = [], base = '', [own, here] = ['', '']]) {
  const text = textOf(path.join(SRC, file)), at = new RegExp(`^export class ${name}\\b[^{]*\\{\\n`, 'm').exec(text); if (!at) return '';
  const out = [], rows = text.slice(at.index + at[0].length).split('\n'), lines = only ? rows.flatMap((l) => (/^ {2}[a-z].*;$/.test(l) && !/[({=]/.test(l) ? l.split(/(?<=;) (?=[a-z])/).map((x, i) => (i ? `  ${x}` : x)) : [l])) : rows; let doc = []; // several on one line: only where it is said which of them are meant
  for (const row of lines) {
    if (row === '}') break; const beside = /^ {2}(\/\*\*(?:(?!\*\/).)*\*\/)\s*(\S.*)$/.exec(row), l = beside ? `  ${beside[2]}` : row; if (beside) doc = [`  ${beside[1]}`]; else if (/^ {2}(\/\*\*|\s\*)/.test(l)) { doc.push(l); continue; }
    const m = /^ {2}(?!private|constructor|static|protected|set )(readonly |get |async )?([a-z]\w*)(<[^>]*>)?(\?)?\s*([(:=])/.exec(l), d = doc; doc = []; if (!m || (only && !only.includes(m[2])) || not.includes(m[2]) || d.some((x) => /@internal/.test(x))) continue; const [head, how = '', id, many = '', maybe = '', next] = m, i = head.length;
    const say = (t) => out.push(...d, `  ${t};`), arrow = next === '=' && /^\s*(?:async )?\(/.exec(l.slice(i)), open = next === '(' ? i - 1 : arrow ? i + arrow[0].length - 1 : -1;
    if (open >= 0) { const end = shut(l, open), back = /^\s*:\s*/.exec(l.slice(end + 1)); if (!back) continue; const from = end + 1 + back[0].length, type = arrow ? l.slice(from, from + /\s*=> /.exec(l.slice(from))?.index) : l.slice(from, typeEnd(l, from)); if (how === 'get ') say(`${new RegExp(`^ {2}set ${id}\\(`, 'm').test(text) ? '' : 'readonly '}${id}: ${type}`); else say(`${id}${many}(${plainly(l.slice(open + 1, end), text)}): ${type}`); continue; }
    const type = next === ':' ? l.slice(i, typeEnd(l, i)).trim() : kindOf(/^\s*([^;]*);/.exec(l.slice(i))?.[1] ?? ''); if (type) say(`${how}${id}${maybe}: ${type}`);
  }
  return `/** ${as} */\ninterface ${name}${base && ` extends ${base}`} {\n${own ? out.join('\n').replaceAll(own, here) : out.join('\n')}\n}`;
}
/** Which interfaces belong to which help page, and where the part adds calls of its own. */
const PARTS = {
  'place/buildings': [['Built'], 'place/buildings'], 'place/nature': [['Built'], 'place/nature'], 'place/roads': [['Built', 'Route'], 'place/roads'],
  people: [['PeoplePart', 'Person', 'Mood'], 'people'], vehicles: [['VehiclesPart', 'Vehicle', 'RoadVehicle', 'Driver', 'Controls', 'Route'], 'vehicles', /aircraft|flight|boat/], 'vehicles/flight': [['Vehicle'], 'vehicles', /^(?!.*(aircraft|flight))/], 'vehicles/boats': [['Vehicle'], ['vehicles', 'place/nature/sea.ts'], /^(?!(vehicles.boat|place.nature.sea))/],
  'people/conflict': [[], 'people'], 'core/together': [['PlayerPart', 'Play', 'Ending', 'Placed'], 'core/together'],
  action: [['PlayerPart', 'WeaponsPart', 'FxPart', 'Effect'], 'action'], camera: [['CamPart', 'Inset'], 'camera'], light: [['SkyPart', 'LightPart', 'Weather'], 'light'], sound: [['SoundPart', 'Playing'], 'sound'], ui: [['UiPart'], 'ui'],
  hub: [['HubSpec', 'Challenge', 'Watched', 'ClipSpec', 'RoundPart'], 'hub'], 'hub/shared-world': [['Play', 'RoundPart'], 'hub/shared-world'],
  input: [['InputPart', 'OwnActions', 'Pad'], 'input'], world: [['WorldPart', 'PropsPart', 'Collider', 'Body', 'Hit', 'Surface', 'Area', 'Place', 'Facing', 'Target', 'Done'], ['world', 'props/opens.ts']], core: [['Game', 'GameSpec', 'Pad', 'Results'], 'core'], engine: [[], 'core'],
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

/** The names a table has in the source: { ocean: [...], coast: [...] } gives ocean and coast. */
function keysOf(text, from) {
  const out = []; let deep = 0, fresh = true; for (let i = text.indexOf('{', from); i >= 0 && i < text.length; i++) {
    if (text.startsWith('//', i)) { i = text.indexOf('\n', i); if (i < 0) break; continue; } if (text.startsWith('/*', i)) { i = text.indexOf('*/', i) + 1; continue; } const c = text[i]; if (/\s/.test(c)) continue;
    if (deep === 1 && fresh) { const m = /^(?:([A-Za-z_$][\w$]*)|'([^']+)')\s*[:,}(]/.exec(text.slice(i, i + 80)); if (m) { out.push(m[1] ?? m[2]); i += (m[1] ?? `'${m[2]}'`).length - 1; fresh = false; continue; } fresh = false; }
    if (c === "'" || c === '`' || c === '"') { do i = text.indexOf(c, i + 1); while (i > 0 && text[i - 1] === '\\'); if (i < 0) break; } else if ('{[('.includes(c)) { deep++; fresh = deep === 1; } else if ('}])'.includes(c)) { if (--deep === 0) break; } else if (c === ',' && deep === 1) fresh = true;
  }
  return out;
}
const wordsOr = (l, or) => (l.length && l.length <= 60 ? l.map((k) => `'${k}'`).join(' | ') : or);
/** `keyof typeof COLORS` and `(typeof ROOM_TYPES)[number]` tell nobody what he may write: the names stand there instead. `own`: the source it comes from. */
const spelled = (t, own) => t.replace(/\bkeyof typeof ([A-Z_]+)\b/g, (all, name) => { const m = new RegExp(`^(?:export )?const ${name}\\b[^=\\n]*=(?!>)`, 'm').exec(own ?? ''), keys = m ? keysOf(own, m.index + m[0].length) : []; return wordsOr(keys, all); }).replace(/\(typeof ([A-Z_]+)\)\[number\]/g, (all, name) => wordsOr([...(new RegExp(`^(?:export )?const ${name}\\b[^=\\n]*= \\[([^\\]]*)\\]`, 'm').exec(own ?? '')?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]), all));
/** A declaration of that name with the comment above it, or ''. */
const declared = (text, name) => { const m = new RegExp(`^((?:/\\*\\*(?:(?!\\*/)[\\s\\S])*\\*/\\n)?)(?:export )?(?:interface|type) ${name}\\b`, 'm').exec(text); return m ? m[1] + block(text, m.index + m[1].length) : ''; };
/** Types of the contract up to this size are printed wherever a call mentions them: Place, Target, Done. The larger ones have a page of their own, and so have the parts. */
const SMALL = 300, elsewhere = (name, text) => text.length > SMALL || /Part$/.test(name);
/** Where a file has a type from: { name there, file }, or null. */
const imported = ({ file, text }, name) => { for (const [, list, from] of text.matchAll(/\bimport\s+(?:type\s+)?\{([^}]*)\}\s+from\s+'(\.[^']*)'/g)) for (const x of list.split(',')) { const [a, b] = x.trim().replace(/^type /, '').split(/\s+as\s+/); if ((b ?? a) === name) return { name: a, file: path.resolve(path.dirname(file), from) }; } return null; };

/** `type Boat = Afloat;` beside `interface Boat`: in its own file it has to have another name, and here it has the one a game knows it by. */
const oneName = (t) => { for (const [, a, b] of [...t.matchAll(/^ *(?:export )?type (\w+) = (\w+);$/gm)]) if (new RegExp(`^interface ${a}\\b`, 'm').test(t)) t = t.replace(new RegExp(`(?:^ */\\*\\*[^\\n]*\\*/\\n)?^ *(?:export )?type (?:${a} = ${b}|${b} = ${a});\\n?`, 'gm'), '').replace(new RegExp(`\\b${b}\\b`, 'g'), a); return t; };
/** The sources of a part. */
const sourcesOf = (part) => [(PARTS[part] ?? [])[1] ?? part].flat().map((d) => path.join(SRC, d)).flatMap((d) => (!fs.existsSync(d) ? [] : fs.statSync(d).isDirectory() ? files(d) : [d]));
export function typesOf(part) {
  const [names, , skip] = PARTS[part] ?? [[]], contract = textOf(path.join(SRC, 'contract.ts')), out = []; // [text, the file of the part it comes from]
  const own = sourcesOf(part).filter((f) => !skip?.test(path.relative(SRC, f))).map((f) => ({ file: f, text: textOf(f) }));
  for (const n of names) { const b = declared(contract, n), f = b ? null : own.find((x) => declared(x.text, n)); if (b) out.push([b]); else if (f) out.push([declared(f.text, n), f]); } // however long: what a page is about stands on it
  for (const c of CLASSES[part] ?? []) out.push([publicOf(c)]);
  for (const f of own) for (const m of f.text.matchAll(/declare module '[^']*contract\.ts' \{/g)) { const b = block(f.text, m.index); out.push([b.slice(m[0].length, -1).replace(/^\s*\n/, '').trimEnd(), f]); }
  // The types of options and results those calls mention. What the contract declares is meant wherever somebody says it, though a part may have something else of that name for itself (the camera's
  // recorder has a Place). Among the part's own files the one counts that mentions it, then the others.
  const done = new Set(names), said = (t) => new Set(t.replace(/\/\*[\s\S]*?\*\/|\/\/.*|'[^']*'/g, '').match(/\b[A-Z][A-Za-z]{2,}\b/g));
  for (let round = 0; round < 6; round++) for (const [n, from] of new Map(out.flatMap(([t, f]) => [...said(t)].map((n) => [n, f])).reverse())) {
    if (done.has(n) || (part === 'people' && CONFLICT.test(n))) continue; done.add(n);
    if (n === 'CameraModel') { out.push(["/** Your own machine: `{ ...MODELS.hi8, id: 'mine', lens: { ...MODELS.hi8.lens, fov: 70 } }`, with `import { MODELS } from 'gecam'`. All numbers of lens, sensor, electronics, tape and film are explained in engine/src/camera/models.ts. */\ntype CameraModel = typeof MODELS.hi8;"]); for (const x of ['LensSpec', 'SensorSpec', 'ElectronicsSpec', 'TapeSpec', 'FilmSpec', 'CopySpec']) done.add(x); continue; }
    const c = declared(contract, n), mine = own.some((f) => declared(f.text, n)); if (c) { if (!elsewhere(n, c) || (mine && !out.some(([t]) => declared(t.replace(/^ +/gm, ''), n)))) out.push([c]); continue; }
    const at = from && imported(from, n), there = at && own.find((f) => f.file === at.file);
    for (const f of [...(there ? [there] : []), ...(from ? [from] : []), ...own]) { const b = declared(f.text, f === there ? at.name : n); if (b) { if (b.length < 2500) out.push([b, f]); break; } }
  }
  if (part === 'people') out.push(['// The options of fight, fear, stalk, appear, suspect, escort, squads, orders and arrests: ./gecam help conflict --types, or one of them: ./gecam help people.fight']);
  return oneName(out.map(([t, f]) => spelled(t, f?.text)).join('\n').replace(/^export /gm, ''));
}
/** What a type or class of that name looks like, wherever the engine declares it: `./gecam help Aircraft --types`. */
export function typeNamed(name, whole = false) {
  const is = (n) => n.toLowerCase() === name.toLowerCase(), all = [path.join(SRC, 'contract.ts'), ...files(SRC)], known = Object.values(CLASSES).flat().find((c) => is(c[1])), out = known ? [publicOf(known)] : [], seen = new Set();
  for (const f of all) { const t = textOf(f); for (const m of t.matchAll(/^((?:[ \t]*\/\*\*(?:(?!\*\/)[\s\S])*\*\/\n)?)[ \t]*(?:export )?(interface|type|(?:abstract )?class) (\w+)\b/gm)) if (is(m[3]) && !(known && /class|type/.test(m[2]))) { const own = /class/.test(m[2]), b = own ? publicOf([path.relative(SRC, f), m[3], path.relative(SRC, f)]) : m[1] + block(t, m.index + m[1].length); if (b && (whole || b.length < (own ? 15000 : 6000)) && !seen.has(b)) { seen.add(b); out.push(spelled(b, t)); } } }
  return out.join('\n').replace(/^(\s*)export /gm, '$1');
}

/** What others call it. */
export const SAID = { Game: { script: 'run', routine: 'run', coroutine: 'run', sequence: 'run', start: 'run', camera: 'cam', random: 'rng', rand: 'rng', audio: 'sound', hud: 'ui', timer: 'after', wait: 'run', interval: 'every', weather: 'sky', cars: 'vehicles', npcs: 'people', keys: 'input', win: 'end', lose: 'end', spawn: 'props' }, Person: { walkTo: 'goTo', moveTo: 'goTo', speak: 'say', talk: 'say', pos: 'position', animate: 'act', play: 'act', hp: 'health', rotation: 'heading' } };
/** The names of everything a type of the engine has, with what it takes from others: BuiltHouse has what Built has. Empty for a type that is none of ours. */
export function fieldsOf(name, deep = 0) {
  if (!deep) { const where = [path.join(SRC, 'contract.ts'), ...files(SRC)].filter((f, i, all) => all.indexOf(f) === i && new RegExp(`^(?:export )?(?:interface|type|(?:abstract )?class) ${name}\\b`, 'm').test(textOf(f))); if (where.length > 1 && !where.some((f) => f.endsWith('contract.ts'))) return []; } // two parts have one of that name each, a strip of runway and a strip of film: better none than the wrong one
  const text = typeNamed(name, true).replace(/\/\*[\s\S]*?\*\//g, ''), head = ['interface', 'class'].map((k) => new RegExp(`\\b${k} ${name}\\b(?:<[^{]*?>)?\\s*(?:extends ([^{]+))?\\{`).exec(text)).find(Boolean); if (!head || deep > 4) return [];
  let end = head.index + head[0].length, body = ''; for (let open = 1; end < text.length && open; end++) { const c = text[end]; if (c === '{') open++; else if (c === '}') open--; if (open) body += c; }
  for (let was = ''; was !== body; ) { was = body; body = body.replace(/\{[^{}]*\}|\([^()]*\)|\[[^[\]]*\]/g, ' ~'); } // what stands in brackets belongs to what stands before them
  const own = [...body.matchAll(/(?:^|[;\n])\s*(?:(?:readonly|get|static|async)\s+)*([A-Za-z]\w*)\??\s*(?=[:<~])/g)].map((m) => m[1]).filter((n) => !/^(?:constructor|private|protected|set)$/.test(n));
  const base = (head[1] ?? '').replace(/\bPick<\s*\w+\s*,([^>]*)>/g, (_, names) => { own.push(...[...names.matchAll(/'(\w+)'/g)].map((m) => m[1])); return ''; }); // only these of another type
  return [...new Set([...own, ...base.split(',').map((p) => p.trim().replace(/<.*/, '')).filter(Boolean).flatMap((p) => fieldsOf(p, deep + 1))])];
}
/** Members that stand on one line, each with the comments before it; none where one of them goes on in the next line. */
function inRow(t) {
  const out = []; let deep = 0, from = 0;
  for (let i = 0; i < t.length; i++) { if (t.startsWith('/*', i)) { i = t.indexOf('*/', i) + 1; if (!i) return []; continue; } const c = t[i]; if (c === "'") { i = t.indexOf("'", i + 1); if (i < 0) return []; continue; } if ('({['.includes(c)) deep++; else if (')}]'.includes(c)) deep--; if (deep === 0 && (c === ';' || i === t.length - 1)) { out.push(t.slice(from, i + 1).trim()); from = i + 1; } }
  return deep ? [] : out.filter(Boolean).flatMap((o) => { const d = /^((?:\/\*\*(?:(?!\*\/).)*\*\/\s*)*)(.*)$/.exec(o); return [...(d[1] ? [`  ${d[1].trim()}`] : []), ...(d[2] ? [`  ${d[2].replace(/;?$/, ';')}`] : [])]; });
}
/** One line for each member with its comment above: of an interface that stands on one line, and of several members that do. */
function explode(line) {
  const m = /^(\s*(?:export )?interface [^{]+\{)(.*)\}\s*$/.exec(line); if (m) { const all = inRow(m[2]); return all.length || !m[2].trim() ? [m[1], ...all, '}'] : [line]; }
  const row = /^ +([^\s*/].*;|\/\*\*.*;)\s*$/.exec(line), all = row ? inRow(row[1]) : []; return all.filter((l) => !/^ *\/\*/.test(l)).length > 1 ? all : [line];
}
/** The pages that have been asked for, whole and line by line. */
const pages = new Map();
/** Large things many calls take or give back, and whose page prints them. */
const COMMON = { Vehicle: 'vehicles', RoadVehicle: 'vehicles', Person: 'people', Route: 'roads', Built: 'buildings', Game: 'game', Driver: 'vehicles', Playing: 'sound' };
/** Who is meant by what stands before the dot, where that is not the name of the type itself. */
const GOES_BY = { g: 'Game', rng: 'Random', autopilot: 'Pad', car: 'RoadVehicle', plane: 'Aircraft', ship: 'Boat', camera: 'CamPart', weapon: 'WeaponsPart' };
/** One call or property of a part, with its comment and the types it mentions: `./gecam help ui.gauge`. `on`: what stands before the dot: of `pad.set` and `saved.set` only the one that was asked for; where that has nothing of the name it is said who has. */
export function callOf(part, name, on = '') {
  const found = [], from = new Map(), seen = new Set(), places = /^place/.test(part) || part === 'place' ? ['place/buildings', 'place/nature', 'place/roads'] : [part === 'flight' ? 'vehicles/flight' : part], out = [], names = new Set();
  for (const p of PARTS[places[0]] || places.length > 1 ? places : []) {
    const { text, lines } = pages.get(p) ?? pages.set(p, { text: typesOf(p), lines: typesOf(p).split('\n').flatMap(explode) }).get(p), calls = [], options = []; let of = '';
    /** The declaration of a type: from the page, or from where the page leaves it out, as the options of a fight or those of g.end: one call is shown with all of them. */
    const meaning = (n) => { const t = new RegExp(`(?:/\\*\\*(?:(?!\\*/)[\\s\\S])*\\*/\\n)?^(?:interface|type) ${n}\\b`, 'm').exec(text); if (t) return block(text, t.index); for (const f of [path.join(SRC, 'contract.ts'), ...sourcesOf(p)]) { const b = declared(textOf(f), n); if (b) return spelled(b, textOf(f)).replace(/^export /gm, ''); } return ''; };
    for (let i = 0; i < lines.length; i++) {
      const t = /^\s*(?:export )?(?:interface|type) (\w+)(?:.*? extends ([^{]*))?/.exec(lines[i]); if (t) { seen.add((of = t[1])); if (t[2]) from.set(of, [...t[2].matchAll(/\b[A-Z]\w+/g)].map((x) => x[0])); }
      const m = /^\s*(?:\/\*\*(?:(?!\*\/).)*\*\/)?\s+(?:readonly |get |set )?([A-Za-z]\w*)\??\s*[(:<]/.exec(lines[i]); if (!m || /^\s*(\/\/|\*)/.test(lines[i])) continue; names.add(m[1]); if (m[1] !== name) continue;
      let a = i; if (/\*\/\s*$/.test(lines[a - 1] ?? '')) { do a--; while (a > 0 && !/\/\*\*/.test(lines[a])); }
      let e = i, deep = 0; for (; e < lines.length; e++) { for (const c of lines[e].replace(/\/\/.*|\/\*.*?\*\/|'[^']*'/g, '')) if ('({['.includes(c)) deep++; else if (')}]'.includes(c)) deep--; if (deep <= 0 && /[;}]\s*(\/\/.*|\/\*.*\*\/\s*)?$/.test(lines[e])) break; }
      const own = lines.slice(a, e + 1).join('\n'), extra = [], also = new Set(), long = new Set(); let look = own; const had = new Set();
      for (let round = 0; round < 2; round++) for (const n of new Set(look.replace(/\/\*[\s\S]*?\*\/|\/\/.*|'[^']*'/g, '').match(/\b[A-Z][A-Za-z]{2,}\b/g))) { if (had.has(n)) continue; had.add(n); if (COMMON[n] && !new RegExp(`^\\s*(export )?interface ${n}\\b`).test(own)) { also.add(n); continue; } const b = meaning(n); if (b.length > (round ? 1800 : 4500)) long.add(n); else if (b) { extra.push(b); look += '\n' + b; } }
      (new RegExp(`(^|[\\s/])${name}\\??\\s*(<[^>]*>)?\\(`, 'm').test(own.replace(/\/\*[\s\S]*?\*\//g, '')) ? calls : options).push({ of, text: [own, ...extra, ...(also.size + long.size ? [`(${[...[...also].map((n) => [n, COMMON[n]]), ...[...long].map((n) => [n, PAGES[Object.keys(PARTS).find((p) => PARTS[p][0].includes(n))] ?? n])].map(([n, where]) => `${n}: ./gecam help ${where} --types`).join(', ')})`] : [])].join('\n') }); i = e;
    }
    // `place.forest` asks for the call, not for an option of some road that is also called forest.
    found.push([calls, options]);
  }
  const up = (w) => w && w[0].toUpperCase() + w.slice(1), has = (l, whose) => l.filter((x) => !whose || whose.includes(x.of)); let whose = on ? [GOES_BY[on] ?? up(on), `${up(on)}Part`] : []; const known = whose.some((n) => seen.has(n)); for (let k = 0; whose.length && !found.flat().some((l) => has(l, whose).length); k++) whose = k > 4 ? [] : whose.flatMap((n) => from.get(n) ?? []); // else what it has from another: a boat its mounts from Vehicle
  const all = found.flatMap((l) => { const [calls, options] = l.map((x) => has(x, whose.length ? whose : null)); return calls.length ? calls : options; }), theirs = [...new Set(all.map((x) => (x.of === 'VirtualSource' ? 'Pad' : x.of)))]; if (known && !whose.length && all.length) out.push(`(${on} itself has no "${name}"; ${theirs.join(', ')} ${theirs.length > 1 ? 'have' : 'has'} one:)`); out.push(...all.map((x) => x.text));
  const like = [...names].filter((n) => n.toLowerCase().includes(name.toLowerCase())), near = [...new Set([...like, ...nearest(name, [...names])])].slice(0, 3).join(', ');
  return { text: [...new Set(out)].join('\n'), near };
}

/** Name of each part's help page, as one types it. */
const PAGES = { core: 'game', 'core/together': 'together', 'place/buildings': 'buildings', 'place/nature': 'nature', 'place/roads': 'roads', people: 'people', 'people/conflict': 'conflict', vehicles: 'vehicles', 'vehicles/flight': 'flight', 'vehicles/boats': 'boats', action: 'action', camera: 'camera', light: 'light', sound: 'sound', ui: 'ui', input: 'input', world: 'world', hub: 'hub', 'hub/shared-world': 'shared-world' };
/** A word that is no part: what is called that, in whichever part, and the lines of the help pages that use it. */
export function mentions(word) {
  const calls = new Map(), lines = [], name = word.replace(/[^\w.]/g, '');
  for (const [part, page] of Object.entries(PAGES)) { const t = PARTS[part] ? callOf(part, word).text : ''; if (t && !calls.has(t)) calls.set(t, page); }
  const w = calls.size ? new RegExp(`(?<![A-Za-z ])${name}\\b`) : new RegExp(`(?<![A-Za-z])${name}`, 'i'); // the name of a call as code writes it, else the word
  for (const [part, page] of Object.entries(PAGES)) {
    const f = path.join(SRC, part, 'HELP.md'); if (fs.existsSync(f)) for (const l of textOf(f).split('\n')) if (w.test(l)) lines.push([page, l.trim()]);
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

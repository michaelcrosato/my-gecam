// The exact TypeScript of one part, cut out of the contract and of what the part's folder adds to it: `./gecam help <part> --types`.
import fs from 'node:fs'; import path from 'node:path';
import { ROOT } from './library.mjs'; import { nearest } from '../../engine/src/core/errors.ts';

const SRC = path.join(ROOT, 'engine/src');
/** Classes a game gets hold of: their public methods, as declarations. */
const CLASSES = { core: [['core/random.ts', 'Random', 'g.rng'], ['core/saved.ts', 'Saved', 'g.saved'], ['core/autopilot.ts', 'Bot', 'pad, in autopilot()'], ['core/script.ts', 'Running', 'what g.run() gives back']], engine: [['engine.ts', 'Engine', 'g.engine', ['use', 'system', 'clear', 'release', 'photo', 'fade', 'scene']]],
  'vehicles/flight': [['vehicles/aircraft.ts', 'Aircraft', "What g.vehicles.add('bush_plane', { ... }) gives: everything of a Vehicle, and this", null, ['id', 'object', 'position', 'velocity', 'flight', 'rotary', 'craft', 'air', 'brain', 'onKnock', 'flown', 'gone', 'step', 'frame', 'dispose', 'siren', 'indicator', 'gear', 'horn', 'remove', 'mount']]] };
function publicOf([file, name, as, only, not = []]) {
  const text = fs.readFileSync(path.join(SRC, file), 'utf8'), at = new RegExp(`^export class ${name}\\b[^{]*\\{\\n`, 'm').exec(text); if (!at) return '';
  const out = [], lines = text.slice(at.index + at[0].length).split('\n'); let doc = [];
  for (const l of lines) {
    if (l === '}') break; if (/^ {2}(\/\*\*|\s\*)/.test(l)) { doc.push(l); continue; }
    const m = /^ {2}(?!private|constructor|static|protected)(?:readonly |get |async )?([a-z]\w*)(?:<[^>]*>)?\s*(\(|[:=]|\?:)/.exec(l); const d = doc; doc = []; if (!m || (only && !only.includes(m[1])) || not.includes(m[1])) continue;
    // The head without the body: up to the brace that opens it, or to the value.
    let deep = 0, e = l.length; const typed = /:$/.test(m[2]), up = typed ? '(<[{' : '(<[', down = typed ? ')]}' : ')]'; // a property's type may have braces of its own
    for (let i = m[0].length - 1; i < l.length; i++) { const c = l[i]; if (up.includes(c)) deep++; else if (down.includes(c) || (c === '>' && l[i - 1] !== '=')) deep--; else if (deep === 0 && (c === '{' || (typed && c === ';') || (c === '=' && l[i + 1] !== '>'))) { e = i; break; } }
    let head = l.slice(0, e).trimEnd().replace(/;$/, ''); const arrow = /= \(([^()]*)\): (\w+) =>/.exec(l); /* worked out inside, its type is nowhere to read: */ if (m[2] === '=' && !arrow) continue; if (arrow) head = `  ${m[1]}(${arrow[1]}): ${arrow[2]}`; if (/^ {2}get /.test(head)) head = `  ${new RegExp(`^ {2}set ${m[1]}\\(`, 'm').test(text) ? '' : 'readonly '}${head.slice(6).replace('()', '')}`; out.push(...d, `${head};`);
  }
  return `/** ${as} */\ninterface ${name} {\n${out.join('\n')}\n}`;
}
/** Which interfaces belong to which help page, and where the part adds calls of its own. */
const PARTS = {
  'place/buildings': [['Built'], 'place/buildings'], 'place/nature': [['Built'], 'place/nature'], 'place/roads': [['Built', 'Route'], 'place/roads'],
  people: [['PeoplePart', 'Person', 'Mood'], 'people'], vehicles: [['VehiclesPart', 'Vehicle', 'Driver', 'Controls', 'Route'], 'vehicles', /aircraft|flight/], 'vehicles/flight': [['Vehicle'], 'vehicles', /^(?!.*(aircraft|flight))/],
  'people/conflict': [[], 'people'], 'core/together': [['PlayerPart', 'Play', 'Ending', 'Placed'], 'core/together'],
  action: [['PlayerPart', 'WeaponsPart', 'FxPart', 'Effect'], 'action'], camera: [['CamPart', 'Inset'], 'camera'], light: [['SkyPart', 'LightPart', 'Weather'], 'light'], sound: [['SoundPart', 'Playing'], 'sound'], ui: [['UiPart'], 'ui'],
  hub: [['HubSpec', 'Challenge', 'Watched', 'ClipSpec', 'RoundPart'], 'hub'],
  input: [['InputPart', 'OwnActions', 'Pad'], 'input'], world: [['WorldPart', 'PropsPart', 'Collider', 'Body', 'Hit', 'Surface', 'Area', 'Place', 'Facing', 'Target', 'Done'], 'world'], core: [['Game', 'GameSpec', 'Pad', 'Results'], 'core'], engine: [[], 'core'],
};
/** Options of fights, hunters, squads and police: a page of their own, or `people` would be twice as long. */
const CONFLICT = /^(?:(?:Fight|Fear|Stalk|Appear|Suspect|Escort|Squad|Order|Arrest)Options|Hideout|Formation|Demand)$/;
/** From `from` to the end of the declaration: the matching brace, or the semicolon of a type. */
function block(text, from) {
  let depth = 0, seen = false;
  for (let i = from; i < text.length; i++) {
    if (text.startsWith('//', i)) { i = text.indexOf('\n', i); continue; } if (text.startsWith('/*', i)) { i = text.indexOf('*/', i) + 1; continue; }
    const c = text[i]; if (c === "'" || c === '`') { i = text.indexOf(c, i + 1); continue; }
    if (c === '{') { depth++; seen = true; } else if (c === '}') { if (--depth === 0 && !/^\s*[&|[]/.test(text.slice(i + 1))) return text.slice(from, i + (text[i + 1] === ';' ? 2 : 1)); } else if (c === ';' && depth === 0) return text.slice(from, i + 1);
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
  for (const f of all) { const t = fs.readFileSync(f, 'utf8'); for (const m of t.matchAll(/^((?:[ \t]*\/\*\*(?:(?!\*\/)[\s\S])*\*\/\n)?)[ \t]*(?:export )?(interface|type|(?:abstract )?class) (\w+)\b/gm)) if (is(m[3]) && !(known && /class/.test(m[2]))) { const b = /class/.test(m[2]) ? publicOf([path.relative(SRC, f), m[3], path.relative(SRC, f)]) : m[1] + block(t, m.index + m[1].length); if (b && b.length < 6000 && !seen.has(b)) { seen.add(b); out.push(b); } } }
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
    for (let i = 0; i < lines.length; i++) {
      const m = /^\s*(?:\/\*\*(?:(?!\*\/).)*\*\/)?\s+(?:readonly |get |set )?([A-Za-z]\w*)\??\s*[(:<]/.exec(lines[i]); if (!m || /^\s*(\/\/|\*)/.test(lines[i])) continue; names.add(m[1]); if (m[1] !== name) continue;
      let a = i; if (/\*\/\s*$/.test(lines[a - 1] ?? '')) { do a--; while (a > 0 && !/\/\*\*/.test(lines[a])); }
      let e = i, deep = 0; for (; e < lines.length; e++) { for (const c of lines[e].replace(/\/\/.*|\/\*.*?\*\/|'[^']*'/g, '')) if ('({['.includes(c)) deep++; else if (')}]'.includes(c)) deep--; if (deep <= 0 && /[;}]\s*(\/\/.*|\/\*.*\*\/\s*)?$/.test(lines[e])) break; }
      const own = lines.slice(a, e + 1).join('\n'), extra = [], also = new Set(); let look = own; const had = new Set();
      for (let round = 0; round < 2; round++) for (const n of new Set(look.replace(/\/\*[\s\S]*?\*\/|\/\/.*|'[^']*'/g, '').match(/\b[A-Z][A-Za-z]{3,}\b/g))) { if (had.has(n)) continue; had.add(n); if (COMMON[n] && !new RegExp(`^\\s*(export )?interface ${n}\\b`).test(own)) { also.add(n); continue; } const t = new RegExp(`(?:/\\*\\*(?:(?!\\*/)[\\s\\S])*\\*/\\n)?^(?:interface|type) ${n}\\b`, 'm').exec(text); if (t) { const b = block(text, t.index); if (b.length < 1800) { extra.push(b); look += '\n' + b; } } }
      (new RegExp(`(^|[\\s/])${name}\\??\\s*(<[^>]*>)?\\(`, 'm').test(own.replace(/\/\*[\s\S]*?\*\//g, '')) ? calls : options).push([own, ...extra, ...(also.size ? [`(${[...also].map((n) => `${n}: ./gecam help ${COMMON[n]} --types`).join(', ')})`] : [])].join('\n')); i = e;
    }
    // `place.forest` asks for the call, not for an option of some road that is also called forest.
    out.push(...(calls.length ? calls : options));
  }
  const like = [...names].filter((n) => n.toLowerCase().includes(name.toLowerCase())), near = [...new Set([...like, ...nearest(name, [...names])])].slice(0, 3).join(', ');
  return { text: [...new Set(out)].join('\n'), near };
}

/** Name of each part's help page, as one types it. */
const PAGES = { core: 'game', 'core/together': 'together', 'place/buildings': 'buildings', 'place/nature': 'nature', 'place/roads': 'roads', people: 'people', 'people/conflict': 'conflict', vehicles: 'vehicles', 'vehicles/flight': 'flight', action: 'action', camera: 'camera', light: 'light', sound: 'sound', ui: 'ui', input: 'input', world: 'world', hub: 'hub' };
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
  for (const p of home === 'place' ? ['place/buildings', 'place/nature', 'place/roads'] : [home]) for (const own of prop === 'rng' || prop === 'saved' ? [prop === 'rng' ? 'Random' : 'Saved'] : [name]) {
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

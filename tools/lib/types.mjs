// The exact TypeScript of one part, cut out of the contract and of what the part's folder adds to it: `./gecam help <part> --types`.
import fs from 'node:fs'; import path from 'node:path';
import { ROOT } from './library.mjs';

const SRC = path.join(ROOT, 'engine/src');
/** Which interfaces belong to which help page, and where the part adds calls of its own. */
const PARTS = {
  'place/buildings': [['Built'], 'place/buildings'], 'place/nature': [['Built'], 'place/nature'], 'place/roads': [['Built', 'Route'], 'place/roads'],
  people: [['PeoplePart', 'Person', 'Mood'], 'people'], vehicles: [['VehiclesPart', 'Vehicle', 'Driver', 'Controls', 'Route'], 'vehicles', /aircraft|flight/], 'vehicles/flight': [['Vehicle'], 'vehicles', /^(?!.*(aircraft|flight))/],
  action: [['PlayerPart', 'WeaponsPart', 'FxPart', 'Effect'], 'action'], camera: [['CamPart', 'Inset'], 'camera'], light: [['SkyPart', 'LightPart', 'Weather'], 'light'], sound: [['SoundPart', 'Playing'], 'sound'], ui: [['UiPart'], 'ui'],
  input: [['Pad'], 'input'], world: [['WorldPart', 'PropsPart', 'Collider', 'Body', 'Hit', 'Surface', 'Area', 'Place', 'Facing', 'Target', 'Done'], 'world'], core: [['Game', 'GameSpec', 'Pad', 'Results'], 'core'],
};
/** From `from` to the end of the declaration: the matching brace, or the semicolon of a type. */
function block(text, from) {
  let depth = 0, seen = false;
  for (let i = from; i < text.length; i++) {
    if (text.startsWith('//', i)) { i = text.indexOf('\n', i); continue; } if (text.startsWith('/*', i)) { i = text.indexOf('*/', i) + 1; continue; }
    const c = text[i]; if (c === "'" || c === '`') { i = text.indexOf(c, i + 1); continue; }
    if (c === '{') { depth++; seen = true; } else if (c === '}') { if (--depth === 0 && !/^\s*[&|[]/.test(text.slice(i + 1))) return text.slice(from, i + 1); } else if (c === ';' && depth === 0) return text.slice(from, i + 1);
    if (!seen && c === '\n' && depth === 0 && /^\n(export|\n)/.test(text.slice(i))) return text.slice(from, i);
  }
  return text.slice(from);
}
const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : e.name.endsWith('.ts') ? [path.join(d, e.name)] : []));

export function typesOf(part) {
  const [names, dir, skip] = PARTS[part] ?? [[], part], text = fs.readFileSync(path.join(SRC, 'contract.ts'), 'utf8'), out = [];
  for (const n of names) { const m = new RegExp(`((?:/\\*\\*(?:(?!\\*/)[\\s\\S])*\\*/\\n)?)export (?:interface|type) ${n}\\b`).exec(text); if (m) out.push(m[1] + block(text, m.index + m[1].length)); }
  for (const f of fs.existsSync(path.join(SRC, dir)) ? files(path.join(SRC, dir)) : []) {
    if (skip?.test(path.relative(SRC, f))) continue;
    const t = fs.readFileSync(f, 'utf8'); for (const m of t.matchAll(/declare module '[^']*contract\.ts' \{/g)) { const b = block(t, m.index); out.push(b.slice(m[0].length, -1).replace(/^\s*\n/, '').trimEnd()); }
  }
  // The types of options and results those calls mention, if the part's own files declare them.
  const own = (fs.existsSync(path.join(SRC, dir)) ? files(path.join(SRC, dir)) : []).filter((f) => !skip?.test(path.relative(SRC, f))).map((f) => fs.readFileSync(f, 'utf8')), done = new Set(names);
  for (let round = 0; round < 3; round++) for (const n of new Set(out.join('\n').replace(/\/\*[\s\S]*?\*\/|\/\/.*|'[^']*'/g, '').match(/\b[A-Z][A-Za-z]{3,}\b/g))) {
    if (done.has(n)) continue; done.add(n);
    for (const t of own) { const m = new RegExp(`^((?:/\\*\\*(?:(?!\\*/)[\\s\\S])*\\*/\\n)?)(?:export )?(?:interface|type) ${n}\\b`, 'm').exec(t); if (m) { const b = m[1] + block(t, m.index + m[1].length); if (b.length < 2500) out.push(b); break; } }
  }
  return out.join('\n').replace(/^export /gm, '');
}

// Brings tools/hub up to date: 52in1's session client, its harness and its checker, exactly as the site serves them.
//   node tools/dev/fetch-hub.mjs           downloads them and writes what they are into tools/hub/VERSION.json
//   node tools/dev/fetch-hub.mjs --check   says which of them the site has changed since
// They are never edited here: the hub compares the client in a page with its own, and only an unchanged one is replaced by a newer one.
import { createHash } from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';

const HERE = path.join(path.dirname(fileURLToPath(import.meta.url)), '../hub'), FROM = 'https://52in1.com/lib/hub/';
const FILES = ['session.js', 'harness.html', 'bridge.js', 'round.js', 'smooth.js', 'catalogue-check.mjs'];
const sum = (b) => createHash('sha256').update(b).digest('hex'), list = path.join(HERE, 'VERSION.json'), check = process.argv.includes('--check');
const old = fs.existsSync(list) ? JSON.parse(fs.readFileSync(list, 'utf8')) : { files: {} }, files = {}; let changed = 0;
for (const f of FILES) {
  const r = await fetch(FROM + f); if (!r.ok) throw new Error(`${FROM}${f} answers ${r.status}`);
  const b = Buffer.from(await r.arrayBuffer()), here = path.join(HERE, f); files[f] = sum(b);
  const same = fs.existsSync(here) && sum(fs.readFileSync(here)) === files[f];
  if (!same) { changed++; console.log(`${f}: ${check ? 'the site has another one' : 'new'}`); if (!check) fs.writeFileSync(here, b); }
}
if (!check) fs.writeFileSync(list, JSON.stringify({ from: FROM, client: /VERSION = '([\d.]+)'/.exec(fs.readFileSync(path.join(HERE, 'session.js'), 'utf8'))?.[1], fetched: changed || !old.fetched ? new Date().toISOString().slice(0, 10) : old.fetched, files }, null, 2) + '\n');
console.log(changed ? `${changed} of ${FILES.length} files ${check ? 'differ: node tools/dev/fetch-hub.mjs' : 'brought up to date'}` : 'All as the site has them.');
if (check && changed) process.exitCode = 1;

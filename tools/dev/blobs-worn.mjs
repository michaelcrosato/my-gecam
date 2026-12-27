// Writes into a .blobs file which garment each blob belongs to (tools/person/garments.py says it): 0 none, 1 top, 2 trousers or skirt, 3 shoes. Nothing else in the file changes.
//   node tools/dev/blobs-worn.mjs in.blobs numbers.bin out.blobs        numbers.bin: one byte for each blob, in the order of the file
import fs from 'node:fs'; import path from 'node:path'; import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { readBlobFile } from '../../engine/src/people/blobs-file.ts';

const [from, numbers, to] = process.argv.slice(2); if (!to) { console.error('node tools/dev/blobs-worn.mjs in.blobs numbers.bin out.blobs'); process.exit(2); }
try {
  const bytes = fs.readFileSync(from), long = bytes.readUInt32LE(4), head = JSON.parse(bytes.subarray(8, 8 + long).toString()), n = head.n, raw = inflateRawSync(bytes.subarray(8 + long)), worn = fs.readFileSync(numbers), at = (head.flat ? 18 : 17) * n;
  if (bytes.subarray(0, 4).toString() !== 'GBL2' || worn.length !== n) throw new Error(`${from} has ${n} blobs, and ${numbers} speaks of ${worn.length}`);
  for (let i = 0; i < n; i++) raw[at + i] = (raw[at + i] & 7) | (worn[i] << 3); head.worn = true;
  const h = Buffer.from(JSON.stringify(head)), body = deflateRawSync(raw, { level: 9, memLevel: 9 }), size = Buffer.alloc(4); size.writeUInt32LE(h.length); const out = Buffer.concat([Buffer.from('GBL2'), size, h, body]), back = await readBlobFile(new Uint8Array(out), path.basename(to, '.blobs')), was = await readBlobFile(new Uint8Array(bytes), 'before');
  for (const k of ['place', 'shape', 'alpha', 'color', 'rough', 'normal', 'joint', 'weight', 'part']) if (Buffer.compare(Buffer.from(back.blobs[k].buffer), Buffer.from(was.blobs[k].buffer))) throw new Error(`${k} has changed on the way`);
  if (back.blobs.worn.some((v, i) => v !== worn[i])) throw new Error('the numbers did not arrive'); fs.writeFileSync(to, out); console.log(`${to}: ${bytes.length} bytes before, ${out.length} now; ${[0, 1, 2, 3].map((k) => back.blobs.worn.filter((v) => v === k).length).join(' ')}`);
} catch (e) { console.error(e.message); process.exit(1); }

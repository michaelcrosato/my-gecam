// Turns a .blobs file of the older kind (GBL1: 16-bit columns, easy to write from anywhere) into the small kind that games carry (GBL2), and says what came of it. On the way the directions of single
// blobs that look elsewhere than all around them are evened out (tools/lib/blobs-calm.mjs).
//   node tools/dev/blobs-pack.mjs in.blobs out.blobs
import fs from 'node:fs'; import path from 'node:path'; import { deflateRawSync } from 'node:zlib';
import { readBlobFile, writeBlobs } from '../../engine/src/people/blobs-file.ts'; import { calm } from '../lib/blobs-calm.mjs'; import { onePiece } from '../lib/blobs-worn.mjs';

const [from, to] = process.argv.slice(2); if (!from || !to) { console.error('node tools/dev/blobs-pack.mjs in.blobs out.blobs'); process.exit(2); }
try {
  const bytes = new Uint8Array(fs.readFileSync(from)), f = await readBlobFile(bytes, path.basename(from, '.blobs')), stray = calm(f.blobs), out = await writeBlobs(f, f.blobs, (b) => deflateRawSync(b, { level: 9, memLevel: 9 }));
  await readBlobFile(out, path.basename(to, '.blobs')); fs.writeFileSync(to, out); console.log(`${to}: ${f.blobs.n} blobs, ${Math.round(bytes.length / 1000)} kB before, ${Math.round(out.length / 1000)} kB now, ${(out.length / f.blobs.n).toFixed(1)} bytes each; ${stray} looked elsewhere than their neighbours and were turned`);
  if (f.blobs.worn) { const { split, loose } = onePiece(f.blobs); console.log(split > 1000 || Math.max(...loose) > 0.03 ? `the garments are NOT OF ONE PIECE: ${split} pairs of neighbours of one colour lie half in the top and half in the trousers, ${loose.map((v) => (v * 100).toFixed(1)).join(' and ')} % of the two lie about in crumbs. No game dyes him` : 'top and trousers are each of one piece'); }
} catch (e) { console.error(e.message); process.exit(1); }

// People made of blobs with fewer of them, for a page that has to be small (`peopleDetail` in game()). Works on the file's own columns, so nothing else in the page has to know.
import { createHash } from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path'; import { deflateRawSync } from 'node:zlib';
import { inOrder, readBlobFile, writeBlobs } from '../../engine/src/people/blobs-file.ts'; import { fewer } from '../../engine/src/people/levels.ts'; import { ROOT } from './library.mjs';

/** The file of somebody with `share` of his blobs. Half a second of work for each, so it is kept in .cache. */
export async function thinned(bytes, id, share) {
  const dir = path.join(ROOT, '.cache/blobs'), kept = path.join(dir, `${id}-${share}-${createHash('sha1').update('1').update(bytes).digest('hex').slice(0, 12)}.blobs`); if (fs.existsSync(kept)) return fs.readFileSync(kept);
  const f = await readBlobFile(new Uint8Array(bytes), id), b = fewer(inOrder(f.blobs), Math.round(f.blobs.n * share)), out = Buffer.from(await writeBlobs({ ...f, blobs: b }, b, (x) => deflateRawSync(x, { level: 9, memLevel: 9 })));
  await readBlobFile(new Uint8Array(out), id); fs.mkdirSync(dir, { recursive: true }); const part = `${kept}.${process.pid}`; fs.writeFileSync(part, out); fs.renameSync(part, kept); return out;
}

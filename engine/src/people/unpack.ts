import { breathe } from '../core/aside.ts';
import { type BlobBody, bodyOf } from './blobs.ts';
import { readBlobFile } from './blobs-file.ts';
import { type Plain, plainly } from './shell.ts';

/**
 * Everything about somebody made of blobs that takes long, from his file to the numbers the card reads: about a tenth of a second. Nothing in it is of three.js, so helpers can do it
 * beside the page's thread (core/aside.ts). Between its parts whoever does it takes a breath, so that shorter work can go first there as well.
 */
export async function unpack(bytes: Uint8Array<ArrayBuffer>, id: string): Promise<{ body: BlobBody; inside: Plain }> {
  const file = await readBlobFile(bytes, id), slowly = async <T>(work: Generator<unknown, T, void>): Promise<T> => { for (;;) { await breathe(); const r = work.next(); if (r.done) return r.value; } };
  const body = await slowly(bodyOf(file, id)); return { body, inside: await slowly(plainly(body.cloud, body.at)) };
}

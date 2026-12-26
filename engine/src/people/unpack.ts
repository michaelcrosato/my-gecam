import { type BlobBody, blobBody } from './blobs.ts';
import { readBlobFile } from './blobs-file.ts';
import { type Plain, plain } from './shell.ts';

/**
 * Everything about somebody made of blobs that takes long, from his file to the numbers the card reads: about a tenth of a second. Nothing in it is of three.js, so helpers can do it
 * beside the page's thread (core/aside.ts). `rest` lets the page breathe where there are none.
 */
export async function unpack(bytes: Uint8Array<ArrayBuffer>, id: string, rest: () => Promise<void> = async () => {}): Promise<{ body: BlobBody; inside: Plain }> {
  const file = await readBlobFile(bytes, id); await rest(); const body = blobBody(file, id); await rest(); return { body, inside: plain(body.cloud, body.at) };
}

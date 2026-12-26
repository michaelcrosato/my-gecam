// What whoever unpacks people made of blobs has to know about the way the card reads them (blobs.ts). By itself, for helpers do that, and they need none of the shaders.

/** Numbers of four bytes for one blob, as the card reads it: see `Blob` in the shader. */
export const WORDS = 10;
/** The fastest that a joint's share of the skin can change, per metre, and the steps up to it in ten bits. */
export const PULL = 128, STEPS = 511;
/** What a blob belongs to, as the files say it. */
export const PART = { clothes: 0, face: 1, hair: 2, mouth: 3, lid: 4, hand: 5, skin: 6, shoes: 7 } as const;

/** The blobs of one person of the library, for everybody who wears that body. Three levels, one after the other. */
export interface Cloud {
  readonly id: string;
  /** Blobs in each level, finest first. */
  readonly n: readonly number[];
  /** Corners of the box that all places are counted in, metres. */
  readonly box: readonly number[];
  readonly words: Uint32Array<ArrayBuffer>;
  /** Joints that move them: those of the skeleton, and one more for the tips of long hair. */
  readonly joints: number;
}

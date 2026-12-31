/**
 * What a start goes through, in this order, as the loading screen names it: the page itself is read, things are unpacked, the world is built, shaders are compiled and the first
 * pictures are taken. A restart begins with `place`, unless something is still on its way.
 */
export type Stage = 'tape' | 'things' | 'place' | 'camera' | 'picture';

/**
 * The screen a page shows from its first picture on. The packer writes it as readable HTML (tools/lib/loading.mjs), since it has to stand there before any of this code is unpacked;
 * restarts and failures use the same one. Its words are in `text`.
 */
export interface PageScreen {
  readonly text: Readonly<Record<string, string>>;
  /** Which build of the game this is, and what packed it. */
  readonly build: string;
  /** A stage begins, or is at `n` of `whole`. Without numbers it goes by what it took the last time: wait for the answer before work that holds the page up. `unit` '' shows no numbers. */
  stage(id: Stage, n?: number, whole?: number, unit?: 'of' | 'mb' | ''): Promise<void>;
  /** The title stands. */
  done(): void;
  /** Stages of a restart, in `host`; they show when it takes longer than one likes to wait. `more`: what comes before the usual ones this time, as things that are not unpacked yet. Call what comes back when it is over. */
  again(host: HTMLElement, more?: readonly Stage[]): () => void;
  /** Plain words, a report for whoever can help, "Try again" and "Copy the report"; without `anew` only the second: nobody gets back into a round of 52in1. */
  fail(message: string, report?: string, anew?: boolean): void;
  /** Browser, screen and system, a line each. */
  facts(): string[];
}
/** The page's own screen; null in pages of the command line, which show nothing of all this. */
export const pageScreen = (): PageScreen | null => (globalThis as { gcPack?: { screen?: PageScreen } }).gcPack?.screen ?? null;

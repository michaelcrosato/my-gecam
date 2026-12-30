import type { BufferGeometry, Mesh, Object3D, Texture } from 'three/webgpu';
import { fail, nearest } from './errors.ts';
import { calledOf, named, notices } from './licences.ts';

/** One entry of library/index.json. `files` are paths inside the pack; parts read what their kind needs from `data`. */
export interface LibraryItem {
  id: string;
  /** 'model', 'material', 'picture', 'person', 'clip', 'vehicle', 'backdrop', 'sound', 'voice', 'font', ... */
  kind: string;
  about: string;
  /** In a finished game, which keeps no `about`: its first words, where the maker has to be named. */
  called?: string;
  tags?: string[];
  files: Record<string, string>;
  /** Other ids this one cannot do without. */
  needs?: string[];
  data?: Record<string, any>;
  bytes: number;
  /** In a finished game: which of its colour pictures the card needs for the very first picture, as '101', and which of its shapes bodies meet in the first world, says the packer. */
  first?: string; met?: string;
  /** Likewise: what its cut-outs cover, one after the other. Nobody has to count it in their pictures then. */
  covers?: number[];
  /** Of somebody: the part of the game's build that asks for him first, counted by its `yield`s, or `STEP`, or `NEVER` in the first world. */
  when?: number;
  licence: string;
  author: string;
  source: string;
}
/** Where the bytes come from: the pack inside the HTML file, or the development server. */
export interface AssetSource {
  readonly items: Record<string, LibraryItem>;
  bytes(path: string): Promise<Uint8Array<ArrayBuffer>>;
  /** In a finished game: what lay at hand while it was made but is not in the file, because nothing used it. */
  readonly left?: readonly string[];
  /** In a finished game: which one it is, and which build of it. */
  readonly made?: Made;
  /** The scenes of its title, as the packer has tried them. */
  readonly scenes?: readonly import('../hub/attract.ts').Take[];
}
/**
 * What the packer writes into every file it makes (tools/lib/identity.mjs). `id` is the game's own name for as long as it lives, whatever its title says; `build` is a date, and the engine's
 * commit; `reads` are the actions the game listens to and `extras` what it does with a DualSense, both as the test run found them.
 */
export interface Made { readonly id: string; readonly build: string; readonly tool: string; readonly reads?: readonly string[]; readonly extras?: readonly string[] }
/** Turns an item's files into something ready to use. Registered by the part that owns the kind. */
export type Loader = (item: LibraryItem, get: (file: string) => Promise<Uint8Array<ArrayBuffer>>) => Promise<unknown>;

/** Which call takes which kind, for error messages. */
const CALLS: Record<string, string> = { model: 'g.props.add', picture: 'g.props.picture', material: 'g.props.material', person: 'g.people.add', vehicle: 'g.vehicles.add', aircraft: 'g.vehicles.add', sound: 'g.sound.play', ambience: 'g.sound.ambience', music: 'g.sound.music', voice: "the voice option of g.people.add", backdrop: 'g.sky.backdrop' };

/** The first step of a world, and what its build and its first step do not ask for, in the count of `when`. */
export const STEP = 90, NEVER = 99;
/** A game asks for somebody sooner than it did when it was packed. Its world is begun once more, when he is there. */
export class StillComing extends Error {}

export class Assets {
  readonly source: AssetSource;
  /** Everything a run asked for: the packer packs exactly this. */
  readonly used = new Set<string>();
  /** Kits of places without a seed of their own, as 'place:diner' or 'place:street:suburb': another run may need other things for them, so the packer takes all of it. */
  readonly open = new Set<string>();
  /** Places with a seed that were made, 'house maple': what they need was seen, and the packer takes nothing more for them. */
  readonly seeded = new Set<string>();
  private static loaders = new Map<string, Loader>();
  private ready = new Map<string, unknown>();
  private pending = new Map<string, Promise<unknown>>();
  constructor(source: AssetSource) { this.source = source; }

  static loader(kind: string, fn: Loader): void { Assets.loaders.set(kind, fn); }
  /** What can be begun as soon as all things a game starts with are there, and will be needed soon after. */
  static whenAll(fn: (ready: ReadonlyMap<string, unknown>) => Promise<unknown> | void): void { Assets.after.push(fn); }
  private static after: ((ready: ReadonlyMap<string, unknown>) => Promise<unknown> | void)[] = [];

  /** The library entry, or an error that names the closest ids. */
  item(id: string, kind?: string, where = 'library'): LibraryItem {
    const it = Object.prototype.hasOwnProperty.call(this.source.items, id) ? this.source.items[id] : undefined;
    if (!it) {
      const all = Object.values(this.source.items).filter((x) => !(x as any).hidden), near = nearest(id, all.filter((x) => !kind || x.kind === kind).map((x) => x.id));
      const other = near.length || !kind ? [] : nearest(id, all.map((x) => x.id)); // right name, wrong kind of thing
      if (other.length) fail(where, `there is no ${kind} called "${id}"`, `"${other[0]}" exists, but it is a ${this.source.items[other[0]].kind}${CALLS[this.source.items[other[0]].kind] ? `: use ${CALLS[this.source.items[other[0]].kind]}` : ''}. Or search: ./gecam find --kind ${kind} ${id.replace(/_/g, ' ')}`);
      fail(where, `there is no ${kind ?? 'library item'} called "${id}"`, `${near.length ? `did you mean ${near.map((n) => `"${n}"`).join(' or ')}? ` : ''}Search with: ./gecam find ${kind ? `--kind ${kind} ` : ''}${id.replace(/_/g, ' ')}`);
    }
    if (kind && it.kind !== kind) fail(where, `"${id}" is a ${it.kind}, not a ${kind}`, `${CALLS[it.kind] ? `use ${CALLS[it.kind]}, or ` : ''}pick one from: ./gecam find --kind ${kind}`);
    return it;
  }

  has(id: string): boolean { return this.ready.has(id) || this.late.has(id); }
  /**
   * Was it at hand when the game was made? Whoever lets chance choose from a list asks this, not `has`: a finished game holds only what was chosen, and choosing
   * among less would furnish another house than the one that was tried out. For choices a seed decides; what is chosen anew in every run needs `has`.
   */
  knows(id: string): boolean { return this.ready.has(id) || (this.leftOut ??= new Set(this.source.left)).has(id); }
  private leftOut: Set<string> | null = null;

  /** The decoded thing. It must have been loaded: ids written as plain strings in the game are, by themselves. */
  get<T>(id: string, kind?: string, where = 'library'): T {
    const it = this.item(id, kind, where);
    this.used.add(id); if (!this.asked.has(id)) this.asked.set(id, this.part);
    if (!this.ready.has(id)) {
      if (this.late.has(id)) throw new StillComing(`"${id}" is still being unpacked`);
      const place = `place:${/^place\.(\w+)/.exec(where)?.[1]}`; // called by a name made up at run time: then it needs all of its things, not this one
      if (this.source.items[place]) fail(where, `the things of ${where} are not loaded: its name does not stand in the game's source`, `write g.${where}(...) there, or list it: assets: ['${place}'].`);
      fail(where, `"${id}" (${it.kind}) is not loaded yet`, `write the id as a plain string somewhere in the game's source, or list it: assets: ['${id}'].`);
    }
    return this.ready.get(id) as T;
  }

  /** The colour pictures of a thing, always in the same order. */
  colours(id: string): Texture[] {
    const out = new Set<Texture>(), look = (v: any, deep = 0): void => {
      if (!v || typeof v !== 'object' || deep > 3) return;
      if (v.isTexture) { if (v.colorSpace === 'srgb') out.add(v); } else if (v.isMaterial) for (const k of ['map', 'emissiveMap']) look(v[k], 3); else if (v.isObject3D) v.traverse((o: any) => { for (const m of [o.material].flat()) look(m, 3); });
      else if (Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype) for (const x of Object.values(v)) look(x, deep + 1);
    };
    look(this.ready.get(id)); return [...out];
  }
  /** The shapes of a model, always in the same order. */
  static shapes(scene: Object3D | undefined): BufferGeometry[] { const out = new Set<BufferGeometry>(); scene?.traverse((o) => { if ((o as Mesh).isMesh) out.add((o as Mesh).geometry); }); return [...out]; }
  /** What the packer writes down once the first world stands: for every thing `first` and `met`. `card`: does this picture lie there? `body`: has this shape got one? */
  seen(card: (t: Texture) => boolean, body: (g: BufferGeometry) => boolean): Record<string, Pick<LibraryItem, 'first' | 'met' | 'covers' | 'when'>> {
    const bits = (l: boolean[]): string | undefined => (l.includes(true) ? l.map(Number).join('') : undefined);
    return Object.fromEntries([...this.ready].filter(([id]) => this.packed(id)).map(([id, v]) => [id, { first: bits(this.colours(id).map(card)), met: bits(Assets.shapes((v as { scene?: Object3D } | null)?.scene).map(body)), covers: (v as { covers?: number[] } | null)?.covers, when: this.source.items[id].kind === 'person' ? this.asked.get(id) ?? NEVER : undefined }] as const).filter(([, s]) => s.first ?? s.met ?? s.covers ?? s.when));
  }
  /** Which part of a build is running, and in which each thing was asked for first. */
  part = 0; private asked = new Map<string, number>();
  /**
   * People take longest to unpack. Those whom the first world does not begin with are not waited for: they come while it is being built, and `until` says when all are there whom
   * the parts up to this one need. What the packer has not seen is there from the beginning.
   */
  async until(part: number): Promise<void> {
    const due = [...this.late].filter(([id]) => this.source.items[id].when! <= part); if (!due.length) return; await Promise.all(due.map(([, p]) => p)); for (const [id] of due) this.late.delete(id); await Promise.all(Assets.after.map((fn) => fn(this.ready)));
  }
  get waiting(): boolean { return this.late.size > 0; }
  private late = new Map<string, Promise<unknown>>();
  /** Those colours that the card needs for the very first picture. */
  firstColours(): Texture[] { return Object.entries(this.source.items).flatMap(([id, it]) => (it.first && this.packed(id) ? this.colours(id).filter((_, i) => it.first![i] === '1') : [])); }
  /** Has it a file? What is made in code (props/things) has no pictures of its own to hand over, and before anybody asks for it nobody can make it. */
  private packed(id: string): boolean { return Object.keys(this.source.items[id]?.files ?? {}).length > 0; }

  load(id: string): Promise<unknown> {
    const have = this.pending.get(id);
    if (have) return have;
    const it = this.item(id), fn = Assets.loaders.get(it.kind);
    const get = (file: string) => { const path = it.files[file]; if (!path) throw new Error(`"${id}" has no file "${file}"; it has ${Object.keys(it.files).join(', ')}`); return this.source.bytes(path); };
    const p = Promise.all([...(it.needs ?? []).map((n) => this.load(n)), fn ? fn(it, get) : Promise.resolve(it)]).then((r) => { const v = r[r.length - 1]; this.ready.set(id, v); return v; }, (e) => { throw Assets.failed(id, e); });
    this.pending.set(id, p);
    return p;
  }

  /**
   * While a game starts, a thing may be handed over before its pictures are there: the browser unpacks them beside the page's thread, and the world is built in the meantime.
   * At any other time a thing is only there when all of it is.
   */
  static hurry = false;
  /** What is said of a thing that could not be loaded. */
  static failed(id: string, e: unknown): Error { return new Error(`Loading "${id}" failed: ${(e as Error | null)?.message ?? e}`); }
  private static owed = new Set<Promise<unknown>>();
  /** This still comes, and has to be there before anybody looks. `of`: what it belongs to, for whoever asks `comes`. */
  static owe(p: Promise<unknown>, of?: object): void { Assets.owed.add(p); p.then(() => Assets.owed.delete(p), () => {}); if (of) Assets.coming.set(of, p); }
  private static coming = new WeakMap<object, Promise<unknown>>();
  /** When what belongs to this has come. */
  static comes(of: object): Promise<unknown> { return Assets.coming.get(of) ?? Promise.resolve(); }
  /** When nothing is owed any more. Says so if something could not be unpacked. */
  static async complete(): Promise<void> { try { while (Assets.owed.size) await Promise.all(Assets.owed); } finally { Assets.owed.clear(); } }

  async loadAll(ids: Iterable<string>, progress?: (share: number, of: number) => void): Promise<void> {
    // What has the longest way to go begins first: it passes between here and the helpers several times.
    const rank = (id: string): number => ['terrain', 'person', 'model'].indexOf(this.source.items[id]?.kind) >>> 0, all = [...new Set(ids)].sort((a, b) => rank(a) - rank(b)), list = all.filter((id) => !(this.source.items[id]?.when! > 0 && !this.ready.has(id)));
    for (const id of all) if (!list.includes(id)) { const p = this.load(id); p.catch(() => {}); this.late.set(id, p); } // `until` says what went wrong
    let done = 0;
    await Promise.all(list.map((id) => this.load(id).then(() => progress?.(++done / list.length, list.length)))); if (Assets.hurry) for (const fn of Assets.after) void fn(this.ready);
  }

  /** Licence lines for the credits screen, for everything in the pack that asks to be named. */
  /** Who made the things in this game, and under which terms. */
  credits(): string[] {
    const by = new Map<string, Set<string>>();
    for (const i of Object.values(this.source.items)) if (named(i)) { const k = `${i.author} (${i.licence})`; by.set(k, (by.get(k) ?? new Set()).add(calledOf(i))); }
    return [...by].map(([who, what]) => `${[...what].slice(0, 3).join(', ')}${what.size > 3 ? ' and more' : ''}: ${who}`).concat(notices(Object.values(this.source.items)));
  }
}

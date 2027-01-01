import type { GameSpec } from './contract.ts';
import { aside } from './core/aside.ts';
import type { AssetSource, LibraryItem } from './core/assets.ts';
import { learn, learned } from './core/known.ts';
import { pageScreen } from './core/loading.ts';
import { CardGone, crowded, report } from './core/report.ts';
import { type Scene, Session } from './core/session.ts';
import { show, tongue } from './core/tongue.ts';
import { waysFor } from './core/together.ts';
import { playRound } from './hub/play.ts';
import type { HubClient, RoundInfo } from './hub/round.ts';
import { NoWebGpu } from './render/device.ts';
import { type Clip, type Heard, readEars, writeEars } from './sound/clip.ts';
import { family } from './sound/lines.ts';
import { styleFor } from './ui/style.ts';
import { TriMesh } from './world/trimesh.ts';

/** What the packer has written into the page (tools/lib/pack.mjs), with the screen it shows until `ready` (core/loading.ts). */
declare const gcPack: undefined | { names: string[]; whole?: Promise<void>; bytes(n: string, keep?: boolean): Promise<Uint8Array<ArrayBuffer>>; ready?(): void; inflate?(b: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> };
const far = aside('files', () => ({ inflate: async (b: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) }));

/** The page behind every game: finds its assets, opens the session, and hands the tools a way in. */
export async function boot(spec: GameSpec<any>): Promise<void> {
  const tools = (globalThis as any).__gecamTools as undefined | { library: string; preload: string[]; quality?: 'high' | 'low' | 'phone'; args?: Record<string, string>; tune?: Record<string, string>; choose?: Record<string, string>; together?: string; keys?: boolean; /** What Settings says about captions, for this run. */ captions?: 'off' | 'on' | 'large' | null; /** As a player's window shows it: the picture runs on to its very edge. */ whole?: boolean };
  tongue.begin(); tongue.watch = !!tools; // before anything is shown or measured
  const stage = document.createElement('div'), canvas = document.createElement('canvas');
  stage.id = 'stage'; canvas.id = 'picture'; canvas.width = Math.max(1, innerWidth); canvas.height = Math.max(1, innerHeight); // a frame that is not shown yet has no size
  stage.append(canvas); document.body.append(stage);
  if (!document.title || tongue.lang !== tongue.own) document.title = show('title', spec.title);
  // Opened by 52in1 for a round: the page's head has asked for its welcome already, whatever is still loading (tools/lib/head.mjs).
  const hub = (globalThis as any).AIHub as HubClient | undefined, round = !tools && hub?.active ? ((globalThis as any).gcRound as Promise<RoundInfo | null> | undefined) : undefined; let session: Session | null = null, mates = !!round, gone = false; // others wait for us; the graphics card is gone
  try {
    session = await Session.open(spec, await source(tools), canvas, { quality: tools?.quality, window: tools && { aspect: innerWidth / innerHeight, open: !!tools.whole, high: innerHeight * devicePixelRatio } });
    if (tools) { hook(session); return; }
    (globalThis as any).__gecamSession = session; // for tests and the curious
    if (round) session.assets.plan(); // here nobody sees a title: all of it is needed, and at once
    const s = session, { GameScreens } = await import('./ui/screens.ts'), screens = new GameScreens(s, stage, canvas); s.screens = screens;
    // Sleep, a driver update, a phone that needed the memory, a card so full that no picture is drawn any more: said instead of played on in the dark. In a round the others hear of it at once, whatever was still loading here.
    const over = (e: Error): void => { if (mates) { gone = true; s.stop(); if (s.round) s.round.broke(e); else hub!.fail(e.message); } screens.broken(e); };
    const watch = (): void => { const { engine } = s; engine.onBlind = over; void engine.device.lost.then((why) => { if (why.reason !== 'destroyed') over(new CardGone(why.message || 'device lost')); }); }; watch(); s.onEngine = () => { screens.takes(); watch(); };
    void round?.then((info) => { if (info?.server) s.dark = true; }, () => undefined); // it plays nobody and shows nothing
    await s.load((share, of) => void screens.loading(share, 'things', of));
    const info = await round; mates = !!info; if (info) { await s.everybody(); if (gone) return; await playRound(s, hub!, info, () => gcPack?.ready?.()); return; }
    await session.begin(true);
    gcPack?.ready?.();
    session.loop();
    // The head of the page holds this place from the first moment on (tools/lib/head.mjs); whoever has asked meanwhile is answered now.
    const a = ((globalThis as any).attract ??= {}) as { clips: string[]; play(name: string): Promise<unknown>; asked?: { name: string; done(v: unknown): void; failed(e: unknown): void }[] }, asked = a.asked ?? []; delete a.asked;
    // Of several who have asked while the page was loading the last one counts, as it does later on: the others hear that theirs was stopped.
    a.clips = screens.reel.names; a.play = (name) => screens.play(name); const last = asked.pop(); for (const q of asked) try { q.done({ clip: screens.reel.named(q.name).name, how: 'stopped', seconds: 0 }); } catch (e) { q.failed(e); } if (last) await a.play(last.name).then(last.done, last.failed);
  } catch (e) {
    if (round) hub!.fail(String((e as Error)?.message ?? e).split('\n')[0]!.slice(0, 300)); // the others need not wait for this one
    const screen = pageScreen(); screen?.fail(e instanceof NoWebGpu ? screen.text[isSecureContext ? 'noGpu' : 'insecure']! : `${screen.text['failed']}${crowded(e) ? ` ${screen.text['full']}` : ''}`, report(session, e), !round); if (screen && e instanceof NoWebGpu) return;
    throw e;
  }
}

async function source(tools?: { library: string; preload: string[] }): Promise<AssetSource> {
  if (tools) {
    const items = (await (await fetch(tools.library + 'index.json')).json()) as Record<string, LibraryItem>;
    // A hundred at a time: when thousands of files are asked for at once, a browser refuses some of them (net::ERR_INSUFFICIENT_RESOURCES).
    let free = 100; const waiting: (() => void)[] = [], bytes = async (p: string): Promise<Uint8Array> => {
      if (free > 0) free--; else await new Promise<void>((go) => waiting.push(go));
      try { const r = await fetch(tools.library + p); if (!r.ok) throw new Error(`${p}: ${r.status}`); return new Uint8Array(await r.arrayBuffer()); } finally { const next = waiting.shift(); if (next) next(); else free++; }
    };
    return { items, preload: tools.preload, bytes } as AssetSource;
  }
  if (typeof gcPack === 'undefined') throw new Error('This page has no game data in it. Build it with: ./gecam build');
  const items = JSON.parse(new TextDecoder().decode(await gcPack.bytes('library.json'))) as Record<string, LibraryItem>;
  // Freed once read, unless several things share the file.
  const users = new Map<string, number>(); for (const it of Object.values(items)) for (const f of Object.values(it.files)) users.set(f, (users.get(f) ?? 0) + 1);
  const left = gcPack.names.includes('left.json') ? (JSON.parse(new TextDecoder().decode(await gcPack.bytes('left.json'))) as string[]) : [];
  if (gcPack.names.includes('known.json')) learn(JSON.parse(new TextDecoder().decode(await gcPack.bytes('known.json'))) as Record<string, string>);
  if (gcPack.names.includes('ears.bin')) readEars(await gcPack.bytes('ears.bin'));
  const made = gcPack.names.includes('made.json') ? (JSON.parse(new TextDecoder().decode(await gcPack.bytes('made.json'))) as AssetSource['made']) : undefined;
  const scenes = gcPack.names.includes('scenes.json') ? (JSON.parse(new TextDecoder().decode(await gcPack.bytes('scenes.json'))) as AssetSource['scenes']) : undefined;
  gcPack.inflate = (b) => far('inflate', b.byteLength / 16, () => { const own = b.slice(); return [[own], [own.buffer]]; }).result; // models and lists lie deflated in the file
  return { items, left, made, scenes, whole: gcPack.whole, bytes: (p) => ((users.get(p) ?? 0) > 1 ? gcPack.bytes('lib/' + p, true) : gcPack.bytes('lib/' + p)) };
}

/** For the command line: steps the game without a screen, and answers questions about it. */
export function hook(s: Session): void {
  const png = async (w: number, h: number) => {
    const c = new OffscreenCanvas(w, h);
    c.getContext('2d')!.putImageData(new ImageData(await s.engine.photo(w, h), w, h), 0, 0);
    const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
    let t = '';
    for (let i = 0; i < b.length; i += 0x8000) t += String.fromCharCode(...b.subarray(i, i + 0x8000));
    return btoa(t);
  };
  s.engine.gpu.profile = true;
  const { args = {}, tune = {}, choose = {}, together = null, keys = false, captions = null } = (globalThis as any).__gecamTools ?? {}; if (captions) s.settings.set('captions', captions);
  s.replays = false; s.asPlayer = true; s.args = args; s.dev.from(tune); s.choices.from(choose);
  /** Steps that are left of what comes after the end of a run, null before that; and whether a picture was taken of it. */
  let tail: number | null = null, looked = false; const spent = { step: 0, draw: 0 }, empty = (): void => { s.saved.locked = false; s.saved.clear(); }; // every run of the tools starts with nothing kept, whatever the one before was
  /** Texts that were shown and stand in no line of the page: nobody could translate them. No results are shown here, so theirs are asked for. */
  const unlisted = () => { const o = s.run.over; if (o) { if (o.title) show('end_title', o.title); for (const l of o.lines ?? []) show('end_line', String(l)); for (const p of o.players ?? []) show('who', p.name); } return [...tongue.missing.values()]; };
  /** What the packer tells 52in1: which buttons the game reads, whether somebody else films the player, whether he drives, what it does with a DualSense. */
  const films = (p: any): boolean => { const r = s.run as any, w = r.made?.get('weapons')?.current; return !!p && !p.vehicle && !(w && !/^torch/.test(w.id)) && !!r.cam.holder?.own && r.engine.view.model.id !== 'cctv'; };
  const about = () => { const i = s.input as any, p = (s.run as any).made?.get('player'); return { standing: s.run.stands, asked: [...i.asked, ...(p?.usables?.length ? ['interact'] : [])].filter((a: string) => !/^ui[A-Z]/.test(a)), reads: s.input.reads, filmed: !!p?.filmed, rides: !!p?.vehicle, goes: !!p && p.mode !== 'none', extras: [...(i.extras ?? [])], ground: (s.run as any).world?.grounds?.() ?? null, driven: [...((s.run as any).made?.get('vehicles')?.all ?? [])].some((v: any) => !v.parked || v.driver || v.driving), films: films(p) }; };
  (globalThis as any).gecam = {
    session: s,
    // Several play: the autopilot for each of them, or for all but the first, who has the real keys.
    load: async () => { const { Hud } = await import('./ui/hud.ts'); s.settings.watch((p) => { Hud.of(s.engine.canvas, s.input).captions = p.captions; }); /* else the screens do it, which are not here */ await s.load(); s.sit(together, { plan: keys ? [{ input: s.input }, ...Array.from({ length: 7 }, () => ({ auto: true }))] : [] }); },
    /** The ways to play together in which more people and things are in the world than alone, and one of them for the next runs. */
    ways: () => waysFor(s.spec).filter((w) => w.how !== null).map((w) => w.key),
    sit: (way: string | null) => s.sit(way),
    /** What long searches have found (core/known.ts): goes into the finished page. */
    known: () => learned(),
    /** How long every recording is and how loud from moment to moment, those over a radio as well (sound/clip.ts): goes into the finished page, which need not unpack a sound before it is heard. */
    ears: () => { const all = [...s.assets.all<Clip>('sound'), ...s.assets.all<Clip>('music'), ...s.assets.all<Map<string, Clip>>('lines').flatMap((m) => [...m.values()].flatMap(family))].map((c): [string, Heard] => [c.id, { n: Math.round(c.seconds * c.rate), loud: c.loud as Heard['loud'], top: c.top, mean: c.mean }]).sort(([a], [b]) => (a < b ? -1 : 1)), b = writeEars(all); let t = ''; for (let i = 0; i < b.length; i += 0x8000) t += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(t); },
    /** When each thing was asked for first, of the last world that was begun (`LibraryItem.when`). */
    asked: () => Object.fromEntries(s.assets.asked),
    /** After the first world has been built: what of each thing it needed at once. */
    first: () => { const r = s.engine.renderer as any; return s.assets.seen((t) => r.backend.get(t).texture !== undefined && r._textures.get(t).isDefaultTexture === false, TriMesh.has); },
    /** For the loading screen of the finished page: the game's name, how long each stage of the last start took, and the style that dresses it. */
    start: () => ({ title: s.spec.title, took: s.took, style: s.spec.style ?? styleFor(s.spec) }),
    // No seed arrives as null from outside: it must mean the same run in every tool.
    begin: (demo: boolean, seed?: number | null, title = false, scene: Scene | null = null) => { tail = null; s.asPlayer = !title; empty(); s.scene = scene; return s.begin(demo, seed ?? undefined); },
    /** From one of the checkpoints a run came by, as `status` named them with that run's seed. The run that starts there has a list of its own. */
    resume: (data: unknown, seed: number) => { tail = null; s.scene = null; return s.begin(true, seed, data); },
    /** What the game says it takes to go on from this moment (`resume` in game({...})), for a run that begins there; null if it says nothing, or not now. */
    snapshot: () => s.snapshot(),
    /**
     * Runs so many seconds of game time. Pictures are only taken during the last `warm` seconds, which is long enough for light and exposure to settle. While somebody
     * reads a note the clock stands still: that comes on top, and if it happens right before the end, the note is what one gets to see.
     */
    async advance(seconds: number, warm = 1.2): Promise<object> {
      const view = Math.round(warm * 60), all = Math.round(seconds * 60);
      for (let left = all, still = 0, i = 1; left > 0; i++) {
        if (s.run.over) { // a second of aftermath, or as long as the game wants its end to be seen; then the run is done. Whoever comes for a picture only then gets one of it all the same
          if (tail === null) { tail = Math.max(60, Math.round((s.run.over.hold ?? 0) * 60)); looked = false; } if (tail <= 0) { if (looked || !view) break; tail = view; } left = Math.min(left, tail);
        }
        const was = s.run.time, began = performance.now(); s.step(); spent.step += (performance.now() - began - spent.step) * 0.02; const goes = s.run.time > was, seen = left <= view;
        if (goes) { left--; if (tail !== null) tail--; still = 0; if (left === view - 1 && all > view) for (const p of s.engine.panes) p.view.electronics.reset(); } else if (++still > (seen ? 45 : 10800)) break;
        if (left < view && s.engine.due) { looked = true; const at = performance.now(), drawn = s.engine.draw(); spent.draw += (performance.now() - at - spent.draw) * 0.05; await drawn; await s.engine.idle(); /* what has come while nobody looked is made for the card beside the game: whoever steps by hand has to give it the time */ const e = s.engine as any, debt = e.pictureDebt; for (let k = 0; k < 8 && s.engine.settling; k++) await s.engine.draw(); e.pictureDebt = debt; } else if (s.engine.due) (s.engine as any).pictureDebt -= 1;
        if (i % 240 === 0) await new Promise((r) => setTimeout(r));
      }
      return this.status();
    },
    status: () => ({ where: s.run.over ? [] : s.report(), seed: s.run.seed, time: +s.run.time.toFixed(2), /** When it ended, in seconds; `time` goes on for a moment. */ ended: s.run.over ? s.run.journal.findLast(([, w]) => /^END /.test(w))?.[0] ?? null : null, over: s.run.over, phase: s.phase, journal: s.run.journal, notes: [...s.run.notes], used: [...s.assets.used], /** Recordings somebody has moved by. */ played: [...((s.run as any).made?.get('people')?.played ?? [])], open: [...s.assets.open], seeded: [...s.assets.seeded], points: s.run.points, /** Seconds since the autopilot's man last got a metre further. */ stands: s.stands, moon: (s.run as any).sky?.moonlight, dropped: s.run.dropped, parts: s.run.parts, timings: s.engine.gpu.timings, /** Milliseconds of processor for each sixtieth of a second: the step, and its share of a picture. */ cpu: spent.step + (spent.draw * s.engine.view.model.rate) / 60, rays: s.engine.rays.stats, ...about(), trial: s.trial && { id: s.trial.id, score: s.trial.score, target: s.trial.target, label: s.trial.label, over: s.trial.over }, unlisted: unlisted(), /** Lines that were said and have no recording. */ mute: (s.run as any).sound?.murmured?.size ?? 0 }),
    /** The game's own description, as far as it is words and numbers: for the head of its page. */
    spec: () => JSON.parse(JSON.stringify(s.spec)),
    /** A challenge from its beginning to its end, without pictures: by the autopilot, or by somebody who does nothing (null) or holds one thing down all the time, [action, how far]. */
    trial: async (id: string, seed: number, lazy?: [string, number | [number, number]] | null) => {
      tail = null; s.asPlayer = true; empty(); s.scene = { challenge: id }; await s.begin(lazy === undefined, seed); const bot = s.input.bot, t = s.trial!;
      for (let n = 1; !t.over && !s.run.over && n < 60 * 700; n++) { if (lazy) { const [a, v] = lazy; if (Array.isArray(v)) bot.vector(a, v[0], v[1]); else bot.set(a, v); } s.step(); if (s.engine.due) (s.engine as any).pictureDebt -= 1; if (n % 600 === 0) await new Promise((r) => setTimeout(r)); }
      return { ...(t.over ?? t.end(!!s.run.over?.won)), seconds: s.run.time - t.from, of: t.seconds };
    },
    photo: (w?: number, h?: number) => { const [W, H] = s.engine.size; return png(w ?? W, h ?? H); },
  };
}

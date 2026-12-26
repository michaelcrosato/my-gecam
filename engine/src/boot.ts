import type { GameSpec } from './contract.ts';
import { aside } from './core/aside.ts';
import type { AssetSource, LibraryItem } from './core/assets.ts';
import { Session } from './core/session.ts';
import { learn, learned } from './core/known.ts';
import { pageScreen } from './core/loading.ts';
import { CardGone, report } from './core/report.ts';
import { NoWebGpu } from './render/device.ts';
import { styleFor } from './ui/style.ts';
import { TriMesh } from './world/trimesh.ts';

/** What the packer has written into the page (tools/lib/pack.mjs), with the screen it shows until `ready` (core/loading.ts). */
declare const gcPack: undefined | { names: string[]; bytes(n: string, keep?: boolean): Promise<Uint8Array<ArrayBuffer>>; ready?(): void; inflate?(b: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> };
const far = aside('files', () => ({ inflate: async (b: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) }));

/** The page behind every game: finds its assets, opens the session, and hands the tools a way in. */
export async function boot(spec: GameSpec<any>): Promise<void> {
  const tools = (globalThis as any).__gecamTools as undefined | { library: string; preload: string[]; quality?: 'high' | 'low'; args?: Record<string, string>; /** As a player's window shows it: the picture runs on to its very edge. */ whole?: boolean };
  const stage = document.createElement('div'), canvas = document.createElement('canvas');
  stage.id = 'stage'; canvas.id = 'picture'; canvas.width = innerWidth; canvas.height = innerHeight;
  stage.append(canvas); document.body.append(stage);
  document.title = spec.title; let session: Session | null = null;
  try {
    session = await Session.open(spec, await source(tools), canvas, { quality: tools?.quality, window: tools && { aspect: innerWidth / innerHeight, open: !!tools.whole, high: innerHeight * devicePixelRatio } });
    if (tools) { hook(session); return; }
    (globalThis as any).__gecamSession = session; // for tests and the curious
    const { GameScreens } = await import('./ui/screens.ts'), screens = new GameScreens(session, stage, canvas); session.screens = screens;
    void session.engine.device.lost.then((why) => { if (why.reason !== 'destroyed') screens.broken(new CardGone(why.message || 'The graphics card is gone.')); }); // sleep, a driver update, a phone that needed the memory: said instead of played on in the dark
    await session.load((share, of) => void screens.loading(share, 'things', of));
    await session.begin(true);
    gcPack?.ready?.();
    session.loop();
  } catch (e) {
    const screen = pageScreen(); screen?.fail((e instanceof NoWebGpu ? screen.text[isSecureContext ? 'noGpu' : 'insecure'] : screen.text['failed'])!, report(session, e)); if (screen && e instanceof NoWebGpu) return;
    throw e;
  }
}

async function source(tools?: { library: string; preload: string[] }): Promise<AssetSource> {
  if (tools) {
    const items = (await (await fetch(tools.library + 'index.json')).json()) as Record<string, LibraryItem>;
    return { items, preload: tools.preload, bytes: async (p: string) => { const r = await fetch(tools.library + p); if (!r.ok) throw new Error(`${p}: ${r.status}`); return new Uint8Array(await r.arrayBuffer()); } } as AssetSource;
  }
  if (typeof gcPack === 'undefined') throw new Error('This page has no game data in it. Build it with: ./gecam build');
  const items = JSON.parse(new TextDecoder().decode(await gcPack.bytes('library.json'))) as Record<string, LibraryItem>;
  // Freed once read, unless several things share the file.
  const users = new Map<string, number>(); for (const it of Object.values(items)) for (const f of Object.values(it.files)) users.set(f, (users.get(f) ?? 0) + 1);
  const left = gcPack.names.includes('left.json') ? (JSON.parse(new TextDecoder().decode(await gcPack.bytes('left.json'))) as string[]) : [];
  if (gcPack.names.includes('known.json')) learn(JSON.parse(new TextDecoder().decode(await gcPack.bytes('known.json'))) as Record<string, string>);
  gcPack.inflate = (b) => far('inflate', b.byteLength / 16, () => { const own = b.slice(); return [[own], [own.buffer]]; }).result; // models and lists lie deflated in the file
  return { items, left, bytes: (p) => ((users.get(p) ?? 0) > 1 ? gcPack.bytes('lib/' + p, true) : gcPack.bytes('lib/' + p)) };
}

/** For the command line: steps the game without a screen, and answers questions about it. */
function hook(s: Session): void {
  const png = async (w: number, h: number) => {
    const c = new OffscreenCanvas(w, h);
    c.getContext('2d')!.putImageData(new ImageData(await s.engine.photo(w, h), w, h), 0, 0);
    const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
    let t = '';
    for (let i = 0; i < b.length; i += 0x8000) t += String.fromCharCode(...b.subarray(i, i + 0x8000));
    return btoa(t);
  };
  s.engine.gpu.profile = true;
  s.replays = false; s.asPlayer = true; s.args = (globalThis as any).__gecamTools?.args ?? {};
  let tail = 60; const spent = { step: 0, draw: 0 };
  (globalThis as any).gecam = {
    session: s,
    load: () => s.load(),
    /** What long searches have found (core/known.ts): goes into the finished page. */
    known: () => learned(),
    /** After the first world has been built: what of each thing it needed at once. */
    first: () => { const r = s.engine.renderer as any; return s.assets.seen((t) => r.backend.get(t).texture !== undefined && r._textures.get(t).isDefaultTexture === false, TriMesh.has); },
    /** For the loading screen of the finished page: the game's name, how long each stage of the last start took, and the style that dresses it. */
    start: () => ({ title: s.spec.title, took: s.took, style: s.spec.style ?? styleFor(s.spec) }),
    // No seed arrives as null from outside: it must mean the same run in every tool.
    begin: (demo: boolean, seed?: number | null, title = false) => { tail = 60; s.asPlayer = !title; s.saved.clear(); return s.begin(demo, seed ?? undefined); },
    /** From one of the checkpoints a run came by, as `status` named them with that run's seed. The run that starts there has a list of its own. */
    resume: (data: unknown, seed: number) => { tail = 60; return s.begin(true, seed, data); },
    /**
     * Runs so many seconds of game time. Pictures are only taken during the last `warm` seconds, which is long enough for light and exposure to settle. While somebody
     * reads a note the clock stands still: that comes on top, and if it happens right before the end, the note is what one gets to see.
     */
    async advance(seconds: number, warm = 1.2): Promise<object> {
      const view = Math.round(warm * 60), all = Math.round(seconds * 60);
      for (let left = all, still = 0, i = 1; left > 0; i++) {
        if (s.run.over) { if (tail === 0) break; left = Math.min(left, tail); tail = 0; } // a second of aftermath, then the run is done
        const was = s.run.time, began = performance.now(); s.step(); spent.step += (performance.now() - began - spent.step) * 0.02; const goes = s.run.time > was, seen = left <= view;
        if (goes) { left--; still = 0; if (left === view - 1 && all > view) s.engine.view.electronics.reset(); } else if (++still > (seen ? 45 : 10800)) break;
        if (left < view && s.engine.due) { const at = performance.now(), drawn = s.engine.draw(); spent.draw += (performance.now() - at - spent.draw) * 0.05; await drawn; const e = s.engine as any, debt = e.pictureDebt; for (let k = 0; k < 8 && s.engine.view.settling; k++) await s.engine.draw(); e.pictureDebt = debt; } else if (s.engine.due) (s.engine as any).pictureDebt -= 1;
        if (i % 240 === 0) await new Promise((r) => setTimeout(r));
      }
      return this.status();
    },
    status: () => ({ where: s.run.over ? [] : s.report(), seed: s.run.seed, time: +s.run.time.toFixed(2), over: s.run.over, phase: s.phase, journal: s.run.journal, notes: [...s.run.notes], used: [...s.assets.used], open: [...s.assets.open], points: s.run.points, /** Seconds since the autopilot's man last got a metre further. */ stands: s.stands, moon: (s.run as any).sky?.moonlight, dropped: s.run.dropped, parts: s.run.parts, timings: s.engine.gpu.timings, /** Milliseconds of processor for each sixtieth of a second: the step, and its share of a picture. */ cpu: spent.step + (spent.draw * s.engine.view.model.rate) / 60, rays: s.engine.rays.stats }),
    photo: (w?: number, h?: number) => { const [W, H] = s.engine.size; return png(w ?? W, h ?? H); },
  };
}

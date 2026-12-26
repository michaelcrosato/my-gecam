import type { Object3D, PerspectiveCamera, Vector3 } from 'three/webgpu';
import type { Game } from '../../contract.ts';
import { atOnce } from '../../core/aside.ts';

/** Does it hang in the scene, and can it be seen there: is nothing above it hidden? */
export function presence(o: Object3D | null): 'seen' | 'hidden' | 'gone' {
  let seen = true;
  for (; o; o = o.parent) { if (!o.visible) seen = false; if ((o as any).isScene) return seen ? 'seen' : 'hidden'; }
  return 'gone';
}

/**
 * The work of a place: `begin` once on the first step of the game, in slices where it stops at a `yield`; `step` and `frame` while it can be seen, `end` when it is over; `through` before each camera
 * of a divided screen draws.
 */
export interface Work { begin?(): unknown; step?(dt: number): void; frame?(dt: number): void; through?(view: object, eye: Vector3): void; end(): void }

/** What a place still has to do once its maker has everything it gives back: in slices if the game's build stops for it, else at once (Engine.afterwards). */
export function afterwards(g: Game, work: Generator<unknown, void, void>): void { const { engine } = g as any; if (engine.afterwards) engine.afterwards(work); else atOnce(work); } // stand-ins of tests know nothing of slices

/**
 * A place lives as long as its object does. Hidden (`object.visible = false`) it rests: nothing rustles, falls or holds anybody. Taken
 * away with `g.world.remove(object)` it gives back what it held, once, and is not reckoned any more.
 */
export function abide(g: Game, name: string, root: Object3D, work: Work, order = -1): void {
  let w: Work | null = work, at: Object3D | null = root, begun = false;
  const end = () => { const was = w; w = at = null; was?.end(); }, here = (): boolean => { const p = presence(at); if (p === 'gone') end(); return p === 'seen'; };
  function* once(): Generator<unknown, void, void> { if (begun || !w) return; here(); if (!w) return; begun = true; const r = w.begin?.() as Generator | undefined; if (typeof r?.next === 'function') yield* r; }
  g.engine.use(name, {
    once,
    step(dt: number) { if (!w) return; const seen = here(); if (!begun) atOnce(once()); if (seen) w?.step?.(dt); },
    frame(dt: number) { if (w && here()) w.frame?.(dt); },
    through(view, eye) { if (w?.through && here()) w.through(view, eye.position); },
    end,
  }, order); g.engine.grown?.();
}

type Look = (camera: PerspectiveCamera) => void;
const lists = new WeakMap<object, Set<Look>>();
/** The one function that hangs on a scene. Made here, apart from whoever asks first: it would keep everything of his otherwise, and with it his whole run, for as long as anybody remembers the scene. */
function listOf(scene: any): Set<Look> {
  const had = lists.get(scene); if (had) return had; const all = new Set<Look>(), was = scene.onBeforeRender; lists.set(scene, all);
  scene.onBeforeRender = (...a: any[]) => { was?.apply(scene, a); if (a[2].layers.mask & 1) for (const f of all) f(a[2]); }; return all;
}
/** Calls `look` before each camera draws, for as long as `home` can be seen. Returns how to stop that. */
export function drawn(g: Game, home: Object3D, look: Look): () => void {
  const l = listOf(g.scene), f: Look = (c) => { if (presence(home) === 'seen') look(c); }; l.add(f); return () => { l.delete(f); };
}

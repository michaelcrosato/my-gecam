// Whoever walks right up to furniture that opens has its handles beside his face or down at his belt. What he looks at is the door or the drawer, and that is what the button is for. In Node, with the real models, without a browser.
import assert from 'node:assert/strict';
import test, { before } from 'node:test';
import { Vector3 } from 'three/webgpu';
import { FURNITURE } from '../engine/src/props/opens.ts';
import { LIBRARY, loadThings, propsOn } from '../tools/moves/things.ts';
import { load, play } from './seats-lab.ts';

type Any = any;
const KINDS = Object.keys(FURNITURE), needs = (id: string, all = new Set<string>()): Set<string> => { if (!all.has(id)) { all.add(id); for (const n of LIBRARY[id]?.needs ?? []) needs(n, all); } return all; };
before(async () => { await load(); await loadThings([...new Set(KINDS.flatMap((k) => [...needs(k), ...needs(`opens:${k}`)]))].filter((k) => LIBRARY[k]?.kind === 'model')); });
/** Somebody who walks, and that piece of furniture, its front towards him. */
async function before_(kind: string, at: number[] = [0, 0]): Promise<{ g: Any; x: Any; w: Any; stand(x: number, far: number, pitch: number): void }> {
  let g: Any, x: Any; const w = await play({ controls: ['walk', 'drive'], build(G: Any) { g = G; const own = Object.create(G); for (const n of ['sound', 'assets', 'props', 'light']) Object.defineProperty(own, n, { value: G[n], writable: true, configurable: true }); propsOn(own); for (const n of ['assets', 'props']) Object.defineProperty(G, n, { value: own[n], writable: true, configurable: true }); x = G.props.opens(kind, { at, facing: 180, empty: true }); G.player.walk({ at: [0, 4] }); return {}; }, update() {}, autopilot() {} } as Any);
  w.go(0.3); return { g, x, w, stand(at, far, pitch) { g.player.warp([at, x.plan[3] + far]); g.player.heading = 0; g.player.pitch = pitch; w.go(0.25); } };
}

test('whoever walks right up to any of it is offered it, wherever along its front he comes to stand and however he holds his head', async () => {
  for (const kind of KINDS) {
    if (kind === 'curtains') continue; // one walks through them
    const { g, x, w, stand } = await before_(kind, kind === 'microwave_80s' ? [0, 0.9, 0] : [0, 0]), [a, , b, front] = x.plan as number[], narrow = b! - a! < 0.3; let stood = 0;
    for (const k of narrow ? [0.5] : [0.15, 0.35, 0.5, 0.65, 0.85]) for (const pitch of [0, -25, -50]) {
      const at = a! + (b! - a!) * k; stand(at, 1.3, pitch); w.hold(1, 'move', [0, 1]); w.go(1.3); w.hold(1, 'move', [0, 0]); g.player.pitch = pitch; w.go(0.25); const far = g.player.position.z - front!; if (far < -0.5) continue; /* beside a big door, or past a letter box on its pole */ stood++; assert.ok(far < 0.5, `${kind}: he stands ${far.toFixed(2)} m before it`); assert.ok(g.player.atHand, `${kind}: nothing is offered ${far.toFixed(2)} m before it, at x ${at.toFixed(2)}, looking ${-pitch} degrees down`);
    }
    assert.ok(stood >= 3, `${kind}: he never comes to stand before it`);
  }
});
test('of several drawers it is the one he looks at, the top one when he looks over all of them, and never what is beside him or at his back', async () => {
  for (const [kind, ...rows] of [['file_cabinet_grey', 'drawer', 'drawer2', 'drawer3', 'drawer4'], ['kitchen_drawers', 'drawer', 'drawer2', 'drawer3', 'drawer4'], ['electric_stove', 'door', 'lower']] as const) {
    const { g, x, w, stand } = await before_(kind), name = (): string | undefined => x.parts.find((p: Any) => p.knob === g.player.focus?.what)?.name;
    for (const far of [0.3, 0.9]) { const seen: number[] = []; for (let pitch = -20; pitch >= -80; pitch -= 5) { stand(0, far, pitch); seen.push((rows as readonly string[]).indexOf(name()!)); } assert.ok(seen[0] === 0 && seen.at(-1)! > 0 && seen.every((n, i) => n >= (seen[i - 1] ?? 0)), `${kind} from ${far} m, from the top down: ${seen}`); }
    stand(0, 0.3, 0); assert.equal(name(), rows[0]); stand(0, 0.9, 0); if (kind === 'kitchen_drawers') assert.equal(name(), undefined, 'from a step away he looks over it, at the wall'); for (const h of [90, 180, 270]) { stand(0, 0.3, 0); g.player.heading = h; w.go(0.25); assert.equal(name(), undefined, `${kind}: offered to somebody who has turned ${h} degrees away`); }
  }
});
test('what lies in an open drawer comes before the drawer', async () => {
  for (const kind of ['kitchen_drawers', 'chest_of_drawers', 'file_cabinet_grey']) {
    const { g, x, w } = await before_(kind), p = x.parts[0]; p.amount = 1; w.go(0.2); g.player.usable(p.inside, { label: 'Take the key', reach: 2.4, use() {} }); const at = p.inside.getWorldPosition(new Vector3());
    for (const far of [0.45, 0.8, 1.2]) for (const up of [0, 12, 25]) { g.player.warp([at.x, at.z + far]); g.player.heading = 0; g.player.pitch = (-Math.atan2(1.5 - at.y, far) * 180) / Math.PI + up; w.go(0.25); assert.equal(g.player.atHand, 'Take the key', `${kind} from ${far} m, looking ${up} degrees above it`); }
  }
});

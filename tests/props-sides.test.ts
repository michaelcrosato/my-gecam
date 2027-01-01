// What one goes through, a garage door, a sliding gate, a barrier, can be opened and shut by whoever plays from both sides: nobody is shut in. In Node, without a browser.
import assert from 'node:assert/strict';
import test, { before } from 'node:test';
import { load, play } from './seats-lab.ts';

before(load);
for (const kind of ['garage_door', 'stage_door', 'boom_gate'] as const) test(`${kind}: from its front and from behind, open and shut`, async () => {
  let g: any, door: any; const w = await play({ controls: ['walk', 'drive'], build(G: any) { g = G; door = g.props.opens(kind, { at: [0, 0], facing: 180 }); g.player.walk({ at: [0, 4] }); return {}; }, update() {}, autopilot() {} } as any); w.go(0.5);
  /** Goes along it until it is offered, and uses it. */
  const uses = (side: 1 | -1): string => { for (let x = -4.5; x <= 4.6; x += 0.5) for (const z of [0.7, 1.2]) { g.player.warp([x, side * z]); g.player.heading = side > 0 ? 0 : 180; w.go(0.15); const said = g.player.atHand as string | null; if (said) { w.press(1, 'interact', 0.1); w.go(0.2); g.player.warp([x, side * 3]); w.go(10); return said; } } return ''; };
  for (const side of [1, -1] as const) for (const open of [true, false]) { const said = uses(side), where = side > 0 ? 'before it' : 'behind it'; assert.ok(said, `${where} nobody offers to ${open ? 'open' : 'shut'} it`); assert.equal(door.isOpen, open, `${where}: "${said}", and it is ${door.isOpen ? 'open' : 'shut'}`); }
});

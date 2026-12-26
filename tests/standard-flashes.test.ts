// "Flashes: soft" is for people whom flashes can harm. So the finished picture is measured, as television is: how often a second does a quarter of ten degrees of view flash? Three are allowed.
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { Stage } from '../tools/lib/stage.mjs';
import { type Blocks, blocksOf, flashes } from './helpers/flashes.ts';

const W = 48, H = 36;
describe('soft flashes', { timeout: 900000, skip: process.env.GC_GPU === 'swiftshader' ? 'four seconds of every picture take too long without a graphics card' : false }, () => {
  let s: any;
  before(async () => { s = await Stage.open(path.join(import.meta.dirname, 'labs/flashes'), { width: 960, height: 720 }); });
  after(async () => { await s?.close(); });
  /** Four seconds of the lab's game, picture by picture. */
  const film = async (what: string, soft: boolean): Promise<{ bright: number; red: number; jump: number }> => {
    const choose = (what: string, soft: boolean): void => { const { session } = (globalThis as any).gecam; session.args = { what }; session.settings.set('flashes', soft ? 'soft' : 'full'); };
    await s.page.eval(choose, what, soft); await s.call('begin', true, 1); await s.call('advance', 1, 1);
    const all: string[] = await s.page.evalWith({ timeout: 300000 }, async (W: number, H: number) => { const g = (globalThis as any).gecam.session, e = g.engine, out: string[] = []; while (out.length < 240) { g.step(); if (!e.due) continue; await e.draw(); const p: Uint8ClampedArray = await e.photo(W, H); let t = ''; for (const v of p) t += String.fromCharCode(v); out.push(btoa(t)); } return out; }, W, H);
    return flashes(all.map((t): Blocks => blocksOf(Buffer.from(t, 'base64'), W, H)), 60);
  };
  test('as they are, an automatic weapon in a dark corridor is far too much', async () => { const f = await film('gun', false); assert.ok(f.bright > 6 && f.jump > 0.5, JSON.stringify(f)); });
  for (const [what, name] of [['gun', 'an automatic weapon in his own hands'], ['other', 'one in somebody else\'s'], ['storm', 'lightning every second'], ['blast', 'shells'], ['tube', 'a dying tube'], ['police', 'a police car'], ['own', 'a lamp that the game itself switches on and off']] as const)
    test(`softly: ${name}`, async () => { const f = await film(what, true); assert.ok(f.bright <= 3 && f.red <= 3 && f.jump < 0.15, JSON.stringify(f)); });
});

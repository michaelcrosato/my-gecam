// Nine runs of the autopilot through the five games, and one of each that two can play: whatever comes to the screen has to be in the game's list of lines, or no translator would ever see it.
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { Stage } from '../tools/lib/stage.mjs';

const soft = process.env.GC_GPU === 'swiftshader', RUNS: Record<string, readonly number[]> = { tape4: [1, 2], warrant: [1, 2], 'big-feet': [1, 2], kestrel: [1], wangan: [1, 2] }, TOGETHER: Record<string, string> = { warrant: 'split-screen co-op 2', 'big-feet': 'same-screen co-op 2', wangan: 'split-screen versus 2' };

/** One run to its end; every second what the camera of each player writes, without taking a picture. */
async function run(s: any, seed: number): Promise<void> {
  await s.call('begin', true, seed); let st: any, was = -1;
  do { was = st?.time ?? -1; st = await s.call('advance', 1, 0); await s.page.eval(() => { for (const ui of new Set((globalThis as any).gecam.session.run.seats.map((q: any) => q.g.ui)) as Set<any>) ui.frame(); }); } while (!st.over && st.time > was && st.time < 900);
  assert.ok(st.over, `run ${seed} did not end`); st = await s.call('status');
  assert.deepEqual(st.unlisted.map((u: any) => `${u.kind}: ${u.text}${s.place(u.stack) ? ` (${s.place(u.stack)})` : ''}`), [], `run ${seed}`);
}

describe('every text that a run shows stands in the list for translators', { timeout: 1800000 }, () => {
  for (const [name, seeds] of Object.entries(RUNS)) test(`${name}, ${soft ? 1 : seeds.length} of ${seeds.length} runs`, async () => {
    const s: any = await Stage.open(path.join(import.meta.dirname, '../games', name), { gpu: soft ? 'swiftshader' : undefined });
    try {
      for (const seed of soft ? seeds.slice(0, 1) : seeds) {
        await run(s, seed);
      }
      // And it was really asked: goals, speech and the ending have all been looked up.
      const kinds: Record<string, number> = await s.page.eval(() => { const out: Record<string, number> = {}; for (const k of (globalThis as any).gecam.session.tongue.kept.keys()) { const kind = k.split('|')[0]; out[kind] = (out[kind] ?? 0) + 1; } return out; });
      for (const [kind, least] of [['goal', 1], ['say', 8], ['end_title', 1], ['end_line', 1]] as const) assert.ok((kinds[kind] ?? 0) >= least, `${kind}: only ${kinds[kind] ?? 0} of ${JSON.stringify(kinds)}`);
    } finally { await s.close(); }
  });

  test("the names on TAPE 4's map stay on the sheet in the longest language there is", async () => {
    const s: any = await Stage.open(path.join(import.meta.dirname, '../games/tape4'), { gpu: soft ? 'swiftshader' : undefined, lang: 'en-XA' });
    try {
      await s.call('begin', true, 1); await s.call('advance', 0.2, 0);
      const { names, off }: { names: string[]; off: string[] } = await s.page.eval(async () => {
        const { gecam } = globalThis as any, { session } = gecam, { ui } = session.run, note = ui.note.bind(ui), names: string[] = [], off: string[] = [];
        // The sheet is written as always, and every word the game draws on it is measured as it stands there.
        ui.note = (text: string, o: any) => note(text, { ...o, draw: (c: any, w: number, h: number) => {
          const put = c.fillText; c.fillText = (t: string, x: number, y: number, most = Infinity) => { const wide = Math.min(most, c.measureText(t).width), from = c.textAlign === 'right' ? x - wide : x; names.push(t); if (from < -8 || from + wide > w + 8) off.push(`${t}: from ${from.toFixed()} to ${(from + wide).toFixed()} of ${w}`); put(t, x, y, ...(most < Infinity ? [most] : [])); }; o.draw(c, w, h);
        } });
        Object.assign(session.state, { found: 4, scene: null }); session.input.bot.press('notes'); await gecam.advance(0.1, 0); for (let i = 0; i < 4; i++) ui.frame(); return { names, off };
      });
      assert.ok(['HOUSE', 'creek', 'twigs'].every((n) => names.includes(n)), `nobody has drawn the map: ${names.join()}`); assert.deepEqual(off, []);
    } finally { await s.close(); }
  });

  for (const [name, way] of Object.entries(TOGETHER)) test(`${name}, played by two`, async () => {
    const s: any = await Stage.open(path.join(import.meta.dirname, '../games', name), { gpu: soft ? 'swiftshader' : undefined, together: way });
    try {
      await run(s, 1); const { players, kept }: { players: string[]; kept: string[] } = await s.page.eval(() => { const { run, tongue } = (globalThis as any).gecam.session; return { players: run.seats.map((q: any) => q.name), kept: [...tongue.kept.keys()] }; });
      assert.equal(players.length, 2); for (const p of players) assert.ok(kept.includes(`who|${p}`), `${p} was never named`);
    } finally { await s.close(); }
  });
});

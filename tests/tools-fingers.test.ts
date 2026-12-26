// The fingers that tests put on the glass, on an empty page: what a page hears of them. Whatever is said about several fingers elsewhere rests on this.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launch } from '../tools/lib/chrome.mjs';

const PAGE = `data:text/html,${encodeURIComponent('<meta name="viewport" content="width=device-width"><body style="margin:0;height:100vh;touch-action:none"><script>window.heard=[];for(const t of["down","move","up","cancel"])addEventListener("pointer"+t,e=>heard.push(t+" "+Math.round(e.clientX)+" "+Math.round(e.clientY)))</script>')}`;

test('of several fingers the one that is named no more is lifted, where it was last, and the others stay down', { timeout: 120000 }, async () => {
  const b: any = await launch({ gpu: 'swiftshader', timeout: 60000 });
  try {
    const p = await b.newPage({ width: 400, height: 600, mobile: true, touch: true }); await p.goto(PAGE);
    const left = { id: 1, x: 100, y: 100 }, right = { id: 2, x: 300, y: 400 };
    const hears = async (want: string[], ...points: object[]) => { await p.eval(() => { (globalThis as any).heard.length = 0; }); await p.touch(points); let now: string[] = []; for (const t = Date.now(); Date.now() - t < 5000; await new Promise((r) => setTimeout(r, 20))) if ((now = await p.eval(() => (globalThis as any).heard)).length >= want.length) break; assert.deepEqual(now, want, JSON.stringify(points)); };
    await hears(['down 100 100'], left); await hears(['down 300 400'], left, right); await hears(['up 300 400'], left); await hears(['move 100 150'], { ...left, y: 150 }); await hears(['up 100 150']);
    await hears(['down 100 100', 'down 300 400'], left, right); await hears(['up 100 100', 'move 300 440'], { ...right, y: 440 }); await hears(['up 300 440', 'down 50 500'], { id: 3, x: 50, y: 500 }); await hears(['up 50 500']); await hears([]); // nobody is there to be lifted
    await p.eval(() => { (globalThis as any).heard.length = 0; }); await Promise.all([p.touch([left]), p.touch([])]); assert.deepEqual(await p.eval(() => (globalThis as any).heard), ['down 100 100', 'up 100 100'], 'a tap');
  } finally { await b.close(); }
});

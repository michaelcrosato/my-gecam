// Packs a game as `./gecam build` does and opens its page: for the tests of packed games, which lie in two files because a machine without a graphics card needs three quarters of an hour for all of them.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { namesIn } from '../engine/src/sound/clip.ts';
import { launch } from '../tools/lib/chrome.mjs';
import { unpack } from '../tools/lib/pack.mjs';
import { takeSlot } from '../tools/lib/queue.mjs';

export const ROOT = path.join(import.meta.dirname, '..'), game = (n: string) => path.resolve(import.meta.dirname, 'games', n), soft = process.env.GC_GPU === 'swiftshader', gpu = soft ? 'swiftshader' : undefined;
export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Packs a game as `./gecam build` does, opens the file and plays these runs in it: [seed, where it goes on]. Says how each ended, which of the things are not inside, which kits are, and what its head has for translators. */
export async function packed(name: string, runs: [number, unknown][], things: string[] = []): Promise<{ runs: [number, string][]; missing: string[]; places: string[]; words: { lines: unknown[]; translated: boolean }; made: { reads: string[]; extras: string[] }; told: string[]; error?: string; /** Every thing and when the title's scene asks for it, in the order in which their files lie in the page; and which recordings somebody has listened to. */ notes: { id: string; kind: string; when?: number; play?: number; at: number }[]; ears: string[]; scenes: { name: string; seconds: number; watched?: number }[] }> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-pack-')), file = path.join(dir, 'game.html');
  try {
    await promisify(execFile)('./gecam', ['build', game(name), '--out', file, ...(soft ? ['--soft'] : [])], { cwd: ROOT, maxBuffer: 1e7 });
    const html = fs.readFileSync(file, 'utf8'), list = /<script type="application\/json" id="game-lines">([\s\S]*?)<\/script>/.exec(html.slice(0, html.indexOf('<body')))?.[1] ?? '{"lines":{}}', words = { lines: Object.values(JSON.parse(list).lines), translated: /<script[^>]*\bid\s*=\s*["']?game-translations/i.test(html) };
    const free = await takeSlot(), b = await launch({ gpu, timeout: 240000 });
    try {
      const p = await b.newPage({ width: 640, height: 480 }); await p.goto(file, { timeout: 240000 }); await p.waitFor(() => (globalThis as any).__gecamSession?.phase === 'title', { timeout: 240000 });
      const seen: any = await p.evalWith({ timeout: 600000 }, async (runs: [number, unknown][], things: string[]) => {
        const s = (globalThis as any).__gecamSession, out: any = { runs: [] }; s.stop(); s.replays = false; await new Promise((r) => setTimeout(r, 200));
        for (const [seed, from] of runs) { await s.begin(false, seed, from); for (let n = 1; !s.run.over && s.run.time < 9; n++) { s.step(); if (s.engine.due) s.engine.pictureDebt -= 1; if (n % 60 === 0) await new Promise((r) => setTimeout(r)); } out.runs.push([seed, s.run.over?.title ?? 'open']); }
        out.missing = things.filter((id) => !s.assets.has(id)); out.places = Object.keys(s.assets.source.items).filter((id) => id.startsWith('place:')); out.made = s.assets.source.made; out.told = document.querySelector<HTMLMetaElement>('meta[name="hub:dualsense"]')?.content.split(', '); return out;
      }, runs, things);
      const all = unpack(html), names = [...all.keys()] as string[], notes = Object.entries(JSON.parse(all.get('library.json')!.toString()) as Record<string, any>).map(([id, i]) => ({ id, kind: i.kind, when: i.when, play: i.play, at: Math.max(-1, ...(Object.values(i.files) as string[]).map((f) => names.indexOf('lib/' + f))) })).sort((a, b) => a.at - b.at), ears = all.has('ears.bin') ? [...namesIn(new Uint8Array(all.get('ears.bin')!))] : [];
      return { ...seen, words, error: p.errors[0]?.text, notes, ears, scenes: JSON.parse(all.get('scenes.json')!.toString()) };
    } finally { await b.close(); free(); }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

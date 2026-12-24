import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { launch } from '../tools/lib/chrome.mjs';
import { findChrome } from '../tools/lib/find-chrome.mjs';
import { serve } from '../tools/lib/serve.mjs';
import { opus, prepareVoices } from '../tools/lib/voices.mjs';

process.env.CHROME_PATH ??= findChrome() ?? '';
if (!process.env.CHROME_PATH) delete process.env.CHROME_PATH;

test('lines packed by the browser come back exact in length, level and pitch', async () => {
  const lengths = [24000, 31234, 7001], files = await opus(lengths.map((n) => Float32Array.from({ length: n }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 440 * i) / 24000)))), srv = await serve(process.cwd(), { handler: (_q: any, r: any, u: URL) => { if (u.pathname !== '/') return false; r.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html>'); return true; } }), b = await launch({ gpu: 'swiftshader', timeout: 60000 });
  try {
    const p = await b.newPage({ width: 200, height: 100 }); await p.goto(srv.url, { timeout: 30000 });
    for (const [k, f] of files.entries()) {
      assert.equal(f.toString('latin1', 0, 4), 'OggS'); assert.ok(f.length < lengths[k] / 5, `${f.length} bytes for ${lengths[k]} samples`);
      const r = await p.evalWith({ timeout: 30000 }, async (t: string) => { const u = Uint8Array.from(atob(t), (c) => c.charCodeAt(0)), x = (await new OfflineAudioContext(1, 1, 24000).decodeAudioData(u.buffer)).getChannelData(0); let e = 0, n = 0; for (let i = 2400; i < x.length - 2400; i++) { e += x[i] ** 2; if (x[i] <= 0 && x[i + 1] > 0) n++; } return { length: x.length, rms: Math.sqrt(e / Math.max(1, x.length - 4800)), hz: (n / Math.max(1, x.length - 4800)) * 24000 }; }, f.toString('base64'));
      assert.ok(Math.abs(r.length - lengths[k]) <= 2, `${r.length} samples instead of ${lengths[k]}`); assert.ok(Math.abs(r.rms - 0.212) < 0.02, `level ${r.rms}`); assert.ok(Math.abs(r.hz - 440) < 14, `${r.hz} Hz`);
    }
  } finally { await b.close(); await srv.close(); }
});

test('a machine without the speech model keeps every game going, and says what to do', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-voices-')), told: string[] = [];
  try {
    fs.writeFileSync(path.join(dir, 'game.ts'), "const a = g.people.add('ranger', { voice: 'man_gravel' }); a.say('Did you hear that?'); b.say('Nobody knows me.'); a.say(`${n} left.`);");
    const r = await prepareVoices(dir, { tools: path.join(dir, 'none'), say: (t: string) => told.push(t) }); assert.equal(r.made, 0); assert.equal(r.lines, 1); assert.equal(r.missing, 1); const all = told.join('\n');
    assert.match(all, /\.\/setup/); assert.match(all, /game\.ts:1: nobody knows who says "Nobody knows me\."/); assert.match(all, /put together while the game runs/); assert.ok(!fs.existsSync(path.join(dir, 'voices/index.json')), 'nothing half finished is left behind');
    // What somebody else rendered and committed is used as it is.
    fs.mkdirSync(path.join(dir, 'voices')); const key = (await import('../engine/src/sound/cast.ts')).keyOf({ voice: 'man_gravel', how: 'calm', text: 'Did you hear that?' }); fs.writeFileSync(path.join(dir, 'voices', key + '.opus'), 'x'); fs.writeFileSync(path.join(dir, 'voices/index.json'), JSON.stringify({ lines: { kind: 'lines', files: { [key]: key + '.opus' }, data: { [key]: { voice: 'man_gravel', how: 'calm', text: 'Did you hear that?', seconds: 1 } } } }));
    const again = await prepareVoices(dir, { tools: path.join(dir, 'none'), say: () => {} }); assert.equal(again.missing, 0); assert.ok(JSON.parse(fs.readFileSync(path.join(dir, 'voices/index.json'), 'utf8')).lines.files[key]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

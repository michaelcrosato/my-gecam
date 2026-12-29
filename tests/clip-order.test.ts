// The recorder behind "Save clip", with an encoder that only writes down what it is given. What it makes of real pictures is in tests/clip.test.ts.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Card } from './card-lab.ts';
import { Recorder } from '../engine/src/record/recorder.js';

const { mp4Head } = await import('../engine/src/record/mp4.js' as string);
const G = globalThis as any, P = G.GPUBuffer.prototype, real = P.mapAsync, turn = (): Promise<void> => new Promise((r) => setImmediate(r)), picture = { createView() {} }; let open = 0, broken = false;
G.VideoEncoder = class { static async isConfigSupported() { return { supported: true }; } o: any; constructor(o: any) { this.o = o; } configure() {} async flush() {} close() {} encode(f: any, { keyFrame }: any) { if (broken) throw new Error('it is gone'); this.o.output({ timestamp: f.timestamp, type: keyFrame ? 'key' : 'delta', copyTo() {}, byteLength: 1 }, { decoderConfig: { codec: 'vp09.00.40.08' } }); } };
G.VideoFrame = class { timestamp: number; constructor(_: unknown, o: any) { this.timestamp = o.timestamp; open++; } close() { open--; } };
after(() => { P.mapAsync = real; });
const recorder = (said: string[] = []): Promise<any> => Recorder.create({ device: new Card().device as any, width: 320, height: 240, onError: (e: Error) => { said.push(e.message); } } as any);

test('pictures stand in the file in the order in which they were taken, in whatever order the card gives them back', async () => {
  const r = await recorder(), maps: (() => void)[] = []; P.mapAsync = () => new Promise<void>((ok) => { maps.push(ok); }); for (let i = 0; i < 4; i++) r.frame(picture, i / 60); for (const i of [0, 2, 1, 3]) { maps[i]!(); await turn(); }
  const b = Buffer.from(await r.clip().blob.arrayBuffer()), at = b.indexOf('stts'); assert.deepEqual(Array.from({ length: b.readUInt32BE(at + 8) }, (_, i) => [b.readUInt32BE(at + 12 + i * 8), b.readUInt32BE(at + 16 + i * 8)]), [[4, 1500]]);
});
test('when the first picture cannot be read while others are on their way already, the next one opens the film', async () => {
  const r = await recorder(), maps: { ok(): void; no(e: Error): void }[] = []; P.mapAsync = () => new Promise<void>((ok, no) => { maps.push({ ok, no }); }); for (let i = 0; i < 4; i++) r.frame(picture, i / 60); maps[0]!.no(new Error('no room')); for (const m of maps.slice(1)) m.ok(); await r.flush(); assert.equal(r.stats.encoded, 3); assert.ok(r.clip().blob.size > 0); P.mapAsync = real;
});
test('pictures that cannot be read are left out, and it goes on; an encoder that is gone keeps no picture open', async () => {
  P.mapAsync = real; const said: string[] = [], r = await recorder(said), take = async (from: number, to: number): Promise<void> => { for (let i = from; i < to; i++) { r.frame(picture, i / 60); await turn(); } }; await take(0, 3); assert.equal(r.stats.encoded, 3);
  P.mapAsync = async () => { throw new Error('no room'); }; await take(3, 100); P.mapAsync = real; await take(100, 103); assert.equal(r.stats.encoded, 6); assert.equal(r.stats.droppedBusy, 0); assert.equal(said.length, 97); broken = true; await take(103, 104); broken = false; assert.equal(open, 0); assert.match(r.failed.message, /gone/); assert.equal(r.free.length, r.all.length);
});
test('what an encoder of sound says about itself may be long', () => {
  const { head } = mp4Head({ segments: [{ video: { sizes: [64], times: [0], keys: [true] }, audio: { sizes: [32], times: [0], lag: [[0, 0]] } }], video: { codec: 'avc1.640028', width: 640, height: 480, description: new Uint8Array(10) }, audio: { codec: 'mp4a.40.2', sampleRate: 48000, channels: 2, description: new Uint8Array(100) } } as any), at = Buffer.from(head).toString('latin1').indexOf('esds');
  assert.deepEqual([...head.slice(at + 8, at + 13)], [3, 0x80, 0x80, 0x81, 4]);
});

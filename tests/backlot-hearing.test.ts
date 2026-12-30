// What one hears on the lot of BACKLOT: the air of the set one stands in, music out of one thing at a time, crickets that stay in their hall, and never much at once.
import { built } from './backlot-lab.ts'; // first of all: see there
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hearing } from '../games/backlot/hearing.ts';
import { loadIndex } from '../tools/lib/library.mjs';

test('each set has its own air, one song plays at a time, and what goes on by itself ends where nobody hears it', async () => {
  const { g, l, s } = await built(['bar', 'street', 'wood']), lib = loadIndex(undefined) as Record<string, { kind: string }>, on = new Set<object>(), was: { t: number; what: string; id: string }[] = []; let air = '', song: object | null = null, songs = 0, most = 0;
  const plays = (id: string, o: { loop?: boolean } = {}): object => { assert.equal(lib[id]?.kind, 'sound', `there is no sound ${id}`); was.push({ t: g.time, what: 'sound', id }); const q = { id, done: false, stop: () => { on.delete(q); } }; if (o.loop || /bed_|alarm_bell|phone_ring/.test(id)) { on.add(q); most = Math.max(most, on.size); } return q; };
  g.common.set('sound', new Proxy({ play: plays, ambience(id: string) { assert.ok(lib[`amb_${id}`], id); air = id; }, music(id: string, o: { from: unknown }) { assert.equal(lib[id]?.kind, 'music', id); assert.ok(o.from, 'music comes out of something here'); assert.equal(song, null, 'two songs at once'); songs++; const q = { stop: () => { if (song === q) song = null; } }; song = q; return q; }, speak(text: string) { was.push({ t: g.time, what: 'says', id: text }); return { done: true, seconds: 1, level: 0 }; } } as any, { get: (o, k) => o[k] ?? (k === 'then' ? undefined : () => undefined) }));
  const ears = hearing(g, l), go = (spot: string, seconds: number): void => { g.player.warp(l.spots[spot].view, 0); for (let i = 0; i < seconds * 60; i++) s.step(); }, sounds = (): string[] => [...on].map((q) => (q as { id: string }).id);
  go('dance_corner', 6); assert.equal(air, 'suburb_day'); assert.ok(song, 'the radio of those who dance is silent'); go('jukebox', 14); assert.equal(air, 'house'); assert.ok(song); assert.equal(songs, 2);
  go('campfire', 14); assert.equal(air, 'warehouse_empty'); assert.equal(song, null, 'one hears the bar in the wood'); assert.ok(sounds().includes('bed_crickets')); assert.ok(was.some((q) => q.id === 'bird_owl')); go('stoop', 2); assert.ok(!sounds().includes('bed_crickets'), 'the crickets came along to the street');
  ears.bell('take'); for (let i = 0; i < 150; i++) s.step(); assert.ok(was.some((q) => q.id === 'alarm_bell') && !sounds().includes('alarm_bell'), 'the bell rings on'); assert.ok(most <= 4, `${most} things that go on at once`);
  const small = was.filter((q) => q.what === 'sound' && !/^bed_|alarm_bell|bird_owl/.test(q.id)); assert.ok(small.length < 40, `${small.length} small noises in half a minute`);
});

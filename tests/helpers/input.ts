import assert from 'node:assert/strict';
import { createInput } from '../../engine/src/input/input.ts';
import type { InputOptions } from '../../engine/src/input/input.ts';
import type { ActionDef } from '../../engine/src/input/actions.ts';
import { FakeKeys, FakePad } from '../../engine/src/input/fake.ts';

export class MemoryStorage { data = new Map<string, string>(); getItem(k: string) { return this.data.get(k) ?? null; } setItem(k: string, v: string) { this.data.set(k, v); } }

/** An Input with fake devices and a frame() that advances time at 60 fps. */
export function rig<const A extends Record<string, ActionDef>>(o: InputOptions<A> & { pads?: (FakePad | null)[] }) {
  const window = new EventTarget();
  const pads = o.pads ?? [new FakePad()];
  const storage = new MemoryStorage(); const vibrations: number[][] = [];
  const input = createInput<A>({ ...o, env: { window, document: null, getGamepads: () => pads, storage, coarse: false, vibrate: (p) => { vibrations.push(p); return true; }, ...o.env } });
  const keys = new FakeKeys(window);
  const frame = (n = 1, dt = 1 / 60) => { for (let i = 0; i < n; i++) input.update(dt); };
  const seconds = (s: number) => frame(Math.round(s * 60));
  frame();
  return { input, pad: pads[0]!, pads, keys, frame, seconds, storage, vibrations, window };
}
/** Asserts an InputError that names the problem and carries a fix. */
export function explains(f: () => unknown, problem: RegExp, fix: RegExp): void {
  assert.throws(f, (e: Error & { fix?: string }) => { assert.equal(e.name, 'InputError', `${e.name}: ${e.message}`); assert.match(e.message, problem); assert.match(e.fix ?? '', fix); return true; });
}
export const near = (a: number, b: number, eps = 1e-6, msg?: string) => assert.ok(Math.abs(a - b) <= eps, msg ?? `${a} is not ${b} (+-${eps})`);

/**
 * Long work that must not hold the page up: done in slices, or by helpers beside the page's own thread.
 *
 * A kit is a function that uses nothing from outside and gives back functions. Its text is what the helpers are made of, so they come out of the page itself:
 * also from a file on disk, and inside somebody else's frame. Where a browser or the page's owner allows no helpers the same work is done here, in slices.
 * A kit may also be a module with everything it imports, but for three.js: then the packer writes down what the helpers need of it (`asideModule`).
 */
type Kit = Record<string, (...a: any[]) => any>;

/** Lets the browser draw, hear and answer before the work goes on. */
export const breathe: () => Promise<void> = (() => {
  if ((typeof document === 'undefined' && !('importScripts' in globalThis)) || typeof MessageChannel === 'undefined') return () => new Promise<void>((r) => { setTimeout(r); }); // tests: an open channel would keep Node waiting
  const c = new MessageChannel(), waiting: (() => void)[] = []; c.port1.onmessage = () => waiting.shift()?.(); // timers are made to wait 4 ms each, this is not
  return () => new Promise<void>((r) => { waiting.push(r); c.port2.postMessage(0); });
})();
/** Milliseconds of work after which the page gets a breath: a bar that moves by itself does not mind, and nobody else has to wait long. */
export const SLICE = 40;
/** Says when nobody wants some work any more (`AbortController`). Whoever does it asks after every wait, and goes no further then. */
export type Off = AbortSignal | null | undefined;
/** Waits for what comes by itself, but only as long as somebody wants it: then it throws at once, also if that never comes. */
export async function orOff<T>(p: Promise<T>, off: Off): Promise<T> {
  if (!off) return p; let stop!: () => void; const gone = new Promise<never>((_, no) => { stop = () => no(off.reason); if (off.aborted) stop(); else off.addEventListener('abort', stop, { once: true }); });
  try { const v = await Promise.race([gone, p]); off.throwIfAborted(); return v; } finally { off.removeEventListener('abort', stop); }
}
/** Runs what stops at every `yield`, and lets the page breathe where a slice is over. Where it yields a promise, the work waits for that. Gives back what it returns. */
export async function inSlices<T>(work: Generator<unknown, T, void>, off?: Off): Promise<T> {
  for (let since = performance.now(); ;) { const r = work.next(); if (r.done) return r.value; if (r.value instanceof Promise) await orOff(r.value, off); else if (performance.now() - since > SLICE) await breathe(); else continue; off?.throwIfAborted(); since = performance.now(); }
}
/** The same at once, for whoever cannot wait: not for promises either. */
export function atOnce<T>(work: Generator<unknown, T, void>): T { for (;;) { const r = work.next(); if (r.done) return r.value; } }

/** What a job is made of, asked for once more if no helper can be found for it: arguments, and which of their buffers may be given away. */
type Parts = () => readonly [args: unknown[], move?: Transferable[]];
/** Whose turn it is: 0 somebody waits for it; 1 it takes long, everything short goes first; 2 nobody misses it yet, it comes last. */
type Turn = 0 | 1 | 2;
interface Job { n: number; kit: string; fn: string; parts: Parts; weight: number; turn: Turn; done(v: any): void; failed(e: Error): void; helper: Helper | null }
/** `load`: what it has in hand of each turn. `here`: it has said hello. `quiet`: milliseconds for which it has said nothing, though its hello or a result is waited for. */
interface Helper { worker: Worker; load: [number, number, number]; here: boolean; quiet: number }
/** Work that somebody else may be doing. Whoever does not want to wait for it any more calls it off; whoever said it can wait and needs it after all says `now`. */
export interface Asked<T> { readonly result: Promise<T>; cancel(): void; now(): void }

interface Made { make: (...uses: unknown[]) => Kit; uses: readonly unknown[]; /** What the packer wrote down; empty where nobody packs, as in Node. */ text?: string }
type Asker<K extends Kit> = <F extends keyof K & string>(fn: F, weight: number, parts: () => readonly [args: Parameters<K[F]>, move?: Transferable[]], turn?: Turn) => Asked<Awaited<ReturnType<K[F]>>>;
const kits = new Map<string, Made>(), jobs = new Map<number, Job>(), own: Job[] = [];
/** Why a job that nobody wants any more has failed: one for all of them. Each one of its own would hold on to whoever was asking for it, and with him to the house he was building. */
const OFF = new Error('called off');
let helpers: Helper[] = [], refused = false, count = 0, busy = false, url = '';

/** Names a kit. Do it where the module begins: the helpers get all of them when they are hired. `uses`: classes or functions it is handed when it is made, which use nothing from outside either. */
export function aside<K extends Kit, U extends unknown[] = []>(name: string, make: (...uses: U) => K, ...uses: U): Asker<K> { kits.set(name, { make: make as unknown as Made['make'], uses }); return asker(name); }
/** The same for a whole module x.ts. `text` is the default export of x.text.ts beside it, which stands empty there and is filled by the packer (tools/lib/bundle.mjs); `here`: what does the work on this thread. */
export function asideModule<K extends Kit>(name: string, text: string, here: K): Asker<K> { kits.set(name, { make: () => here, uses: [], text }); return asker(name); }
function asker<K extends Kit>(name: string): Asker<K> {
  return (fn, weight, parts, turn = 0) => {
    let job!: Job; const result = new Promise<any>((done, failed) => { job = { n: ++count, kit: name, fn, parts: parts as Parts, weight, turn, done, failed, helper: null }; }); result.catch(() => {}); // whoever asked hears of it; whoever has called it off need not
    jobs.set(job.n, job); give(job);
    return {
      result, cancel: () => { if (!jobs.delete(job.n)) return; free(job); const i = own.indexOf(job); if (i >= 0) own.splice(i, 1); job.failed(OFF); },
      now: () => { const h = job.helper; if (!job.turn || !jobs.has(job.n)) return; free(job); job.turn = 0; if (h) { job.helper = h; h.load[0] += weight; h.worker.postMessage([job.n]); } },
    };
  };
}
/** Goes to whoever will be free first. */
function give(job: Job): void {
  const until = ({ load }: Helper): number => load.reduce((s, w, turn) => s + w * (turn > job.turn ? 1e-6 : 1), 0), h = helpers.length && kits.get(job.kit)!.text !== '' ? helpers.reduce((a, b) => (until(b) < until(a) ? b : a)) : null;
  if (h) try { const [args, move] = job.parts(); h.worker.postMessage([job.n, job.kit, job.fn, args, job.turn], move ?? []); job.helper = h; h.load[job.turn] += job.weight; return; } catch { /* something that cannot be sent: then here */ }
  own.push(job); void self();
}
const free = (job: Job): void => { if (job.helper) job.helper.load[job.turn] -= job.weight; job.helper = null; };
const kitOf = (name: string): Kit => { const k = kits.get(name)!; return k.make(...k.uses); };
/** What nobody helps with. */
async function self(): Promise<void> {
  if (busy) return; busy = true; const made = new Map<string, Kit>();
  try { for (let since = -Infinity; ;) { if (performance.now() - since > SLICE) { await breathe(); since = performance.now(); } const i = own.reduce((a, q, k) => (q.turn < own[a].turn ? k : a), 0), j = own.splice(i, 1)[0]; if (!j) return; jobs.delete(j.n); let k = made.get(j.kit); if (!k) made.set(j.kit, (k = kitOf(j.kit))); try { j.done(k[j.fn](...j.parts()[0])); } catch (e) { j.failed(e as Error); } } } finally { busy = false; }
}
/** This helper will never answer: its work goes to the others, or is done here. */
function lose(h: Helper): void { if (!helpers.includes(h)) return; helpers = helpers.filter((x) => x !== h); h.worker.terminate(); if (!h.here && !helpers.length) refused = true; for (const j of jobs.values()) if (j.helper === h) { free(j); give(j); } }

/** So many milliseconds somebody waits for a hello, and for a word of one who has work in hand. Here the longest silence is half a second: the rest is for slow phones, and for four games in one page. */
const HELLO = 5000, WORD = 20000;
/**
 * Whoever was refused without a word never says hello, and one who is struck dumb later would be waited for without end: the others do his work then. That costs time and nothing else, so it does no harm if he was
 * only slow. What counts is the time in which this page is awake, at most a second from one look to the next: a phone stops a page that is put away, helpers and all, and when it goes on the timers come first.
 */
async function look(mine: readonly Helper[]): Promise<void> {
  for (let last = performance.now(); mine.some((h) => helpers.includes(h));) {
    await new Promise<void>((r) => { (setTimeout(r, 250) as { unref?(): void }).unref?.(); }); await breathe(); await breathe(); // however busy the page was, a word that lies here already is heard
    const now = performance.now(), gone = Math.min(1000, now - last), at = new Set([...jobs.values()].map((j) => j.helper)); last = now;
    for (const h of mine) if (h.here && !at.has(h)) h.quiet = 0; else if ((h.quiet += gone) > (h.here ? WORD : HELLO)) lose(h);
  }
}

/** What a helper runs. What can wait lies in lists of its own: one long job at a time, and only when there is none left four of the last ones, or everything else would have to get past hundreds of pictures. It hands its results over instead of copying them: lists of numbers and pictures, however deep they lie. `__name` is there because some bundlers call it inside functions. */
const source = (): string => `const __name=(f)=>f,kits={${[...kits].filter(([, k]) => k.text !== '').map(([n, { make, uses, text }]) => `${n}:${text ? `(()=>{${text};return KIT})()` : `(${make})(${uses.map((u) => `(${u})`).join()})`}`).join()}};postMessage(0);
const dig=(v,to)=>{if(ArrayBuffer.isView(v))to.add(v.buffer);else if(typeof ImageBitmap!=='undefined'&&v instanceof ImageBitmap)to.add(v);else if(v&&typeof v==='object'&&typeof v[0]!=='number')for(const x of Object.values(v))dig(x,to);return to};
const work=async([n,kit,fn,args])=>{try{const r=await kits[kit][fn](...args);postMessage([n,r],[...dig(r,new Set())])}catch(e){postMessage([n,null,String(e&&e.stack||e)])}},lists=[[],[],[]],open=[0,0,0],most=[1e9,1,4];
const next=()=>{for(const t of[0,1,2]){if(t===2&&open[1])return;while(lists[t].length&&open[t]<most[t]){open[t]++;work(lists[t].shift()).then(()=>{open[t]--;next()})}}};
onmessage=({data})=>{if(data.length>1)lists[data[4]].push(data);else for(const t of[1,2]){const i=lists[t].findIndex((j)=>j[0]===data[0]);if(i>=0)lists[0].push(...lists[t].splice(i,1))}next()}`;

/** Copies of this page beside it in one page, as 52in1 shows them when several play: they share this very thread. */
function copies(): number { let n = 0; if (typeof parent !== 'undefined') for (let i = 0; i < parent.length; i++) try { if ((parent[i] as unknown as { gcPack?: unknown }).gcPack) n++; } catch { /* somebody else's page */ } return n; }
/** Hires helpers, as many as this computer has room for; those who have stayed are among them. They come while the page goes on; what is asked for meanwhile waits for them. */
export function hire(): void {
  if (refused || typeof Worker === 'undefined' || typeof document === 'undefined') return;
  const many = Math.max(1, Math.min(copies() > 1 ? 3 : 6, (navigator.hardwareConcurrency || 4) >> 1)), had = helpers.length; if (had >= many) return; const text = source(); // four copies with three each are ready a tenth sooner than with six
  const start = (): Worker => { // a page in a frame without an origin of its own may only read a script that stands in the address itself
    try { return new Worker((url ||= URL.createObjectURL(new Blob([text], { type: 'text/javascript' })))); } catch { return new Worker(`data:text/javascript;charset=utf-8,${encodeURIComponent(text)}`); }
  };
  try {
    for (let i = had; i < many; i++) {
      const h: Helper = { worker: start(), load: [0, 0, 0], here: false, quiet: 0 }; helpers.push(h);
      h.worker.onmessage = ({ data }) => { h.here = true; h.quiet = 0; if (!data) return; const j = jobs.get(data[0]); if (!j) return; jobs.delete(j.n); free(j); if (data[1] === null) j.failed(new Error(data[2])); else j.done(data[1]); };
      h.worker.onerror = (e) => { e.preventDefault(); lose(h); };
    }
  } catch { if (!helpers.some((h) => h.here)) { refused = true; dismiss(); } } // whoever was hired before one was refused goes as well, and what he had to do is done here
  void look(helpers.slice(had));
}
/**
 * The world stands. Whoever stays has learned the work: the next world is made in two thirds of the time, and what comes into a running game finds somebody who has time for it. But each of them holds some 25 MB. So all of them stay
 * where there is plenty (`most`: what the engine thinks of this machine), two where nobody knows, and none where several games share a page.
 */
export function rest(most: number): void {
  const plenty = ((navigator as { deviceMemory?: number }).deviceMemory ?? 0) >= 8, stay = copies() > 1 ? 0 : Math.min(most, plenty ? 6 : 2), go = helpers.slice(stay); if (!go.length) return; helpers = helpers.slice(0, stay);
  for (const h of go) h.worker.terminate(); for (const j of jobs.values()) if (j.helper && go.includes(j.helper)) { free(j); give(j); }
}
/** Sends them home, with everything they still hold in their hands. */
export function dismiss(): void { const all = helpers; helpers = []; for (const h of all) h.worker.terminate(); for (const j of jobs.values()) if (j.helper) { free(j); give(j); } }
/** For tests and the curious. */
export const crew = (): { helpers: number; here: number; refused: boolean; jobs: number } => ({ helpers: helpers.length, here: helpers.filter((h) => h.here).length, refused, jobs: jobs.size });

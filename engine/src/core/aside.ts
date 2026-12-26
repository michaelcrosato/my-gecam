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
  if (typeof document === 'undefined' || typeof MessageChannel === 'undefined') return () => new Promise<void>((r) => { setTimeout(r); }); // tests: an open channel would keep Node waiting
  const c = new MessageChannel(), waiting: (() => void)[] = []; c.port1.onmessage = () => waiting.shift()?.(); // timers are made to wait 4 ms each, this is not
  return () => new Promise<void>((r) => { waiting.push(r); c.port2.postMessage(0); });
})();
/** Milliseconds of work after which the page gets a breath: a bar that moves by itself does not mind, and nobody else has to wait long. */
export const SLICE = 40;
/** Runs what stops at every `yield`, and lets the page breathe where a slice is over. Where it yields a promise, the work waits for that. Gives back what it returns. */
export async function inSlices<T>(work: Generator<unknown, T, void>): Promise<T> {
  for (let since = performance.now(); ;) { const r = work.next(); if (r.done) return r.value; if (r.value instanceof Promise) await r.value; else if (performance.now() - since > SLICE) await breathe(); else continue; since = performance.now(); }
}
/** The same at once, for whoever cannot wait: not for promises either. */
export function atOnce<T>(work: Generator<unknown, T, void>): T { for (;;) { const r = work.next(); if (r.done) return r.value; } }

/** What a job is made of, asked for once more if no helper can be found for it: arguments, and which of their buffers may be given away. */
type Parts = () => readonly [args: unknown[], move?: Transferable[]];
interface Job { n: number; kit: string; fn: string; parts: Parts; weight: number; /** Everything else goes first. */ later: boolean; done(v: any): void; failed(e: Error): void; helper: Helper | null }
/** `load`: what it has in hand, and what can wait. */
interface Helper { worker: Worker; load: [number, number]; here: boolean }
/** Work that somebody else may be doing. Whoever does not want to wait for it any more calls it off; whoever said it can wait and needs it now after all says `now`. */
export interface Asked<T> { readonly result: Promise<T>; cancel(): void; now(): void }

interface Made { make: (...uses: unknown[]) => Kit; uses: readonly unknown[]; /** What the packer wrote down; empty where nobody packs, as in Node. */ text?: string }
type Asker<K extends Kit> = <F extends keyof K & string>(fn: F, weight: number, parts: () => readonly [args: Parameters<K[F]>, move?: Transferable[]], later?: boolean) => Asked<Awaited<ReturnType<K[F]>>>;
const kits = new Map<string, Made>(), jobs = new Map<number, Job>(), own: Job[] = [];
let helpers: Helper[] = [], refused = false, count = 0, busy = false, url = '';

/** Names a kit. Do it where the module begins: the helpers get all of them when they are hired. `uses`: classes or functions it is handed when it is made, which use nothing from outside either. */
export function aside<K extends Kit, U extends unknown[] = []>(name: string, make: (...uses: U) => K, ...uses: U): Asker<K> { kits.set(name, { make: make as unknown as Made['make'], uses }); return asker(name); }
/** The same for a whole module x.ts. `text` is the default export of x.text.ts beside it, which stands empty there and is filled by the packer (tools/lib/bundle.mjs); `here`: what does the work on this thread. */
export function asideModule<K extends Kit>(name: string, text: string, here: K): Asker<K> { kits.set(name, { make: () => here, uses: [], text }); return asker(name); }
function asker<K extends Kit>(name: string): Asker<K> {
  return (fn, weight, parts, later = false) => {
    let job!: Job; const result = new Promise<any>((done, failed) => { job = { n: ++count, kit: name, fn, parts: parts as Parts, weight, later, done, failed, helper: null }; }); result.catch(() => {}); // whoever asked hears of it; whoever has called it off need not
    jobs.set(job.n, job); give(job);
    return {
      result, cancel: () => { if (!jobs.delete(job.n)) return; free(job); const i = own.indexOf(job); if (i >= 0) own.splice(i, 1); job.failed(new Error('called off')); },
      now: () => { const h = job.helper; if (!job.later || !jobs.has(job.n)) return; free(job); job.later = false; if (h) { job.helper = h; h.load[0] += weight; h.worker.postMessage([job.n]); } },
    };
  };
}
/** Goes to whoever will be free first. */
function give(job: Job): void {
  const until = ({ load: [soon, late] }: Helper): number => (job.later ? soon + late : soon + late * 1e-6), h = helpers.length && kits.get(job.kit)!.text !== '' ? helpers.reduce((a, b) => (until(b) < until(a) ? b : a)) : null;
  if (h) try { const [args, move] = job.parts(); h.worker.postMessage([job.n, job.kit, job.fn, args, job.later], move ?? []); job.helper = h; h.load[+job.later] += job.weight; return; } catch { /* something that cannot be sent: then here */ }
  own.push(job); void self();
}
const free = (job: Job): void => { if (job.helper) job.helper.load[+job.later] -= job.weight; job.helper = null; };
const kitOf = (name: string): Kit => { const k = kits.get(name)!; return k.make(...k.uses); };
/** What nobody helps with. */
async function self(): Promise<void> {
  if (busy) return; busy = true; const made = new Map<string, Kit>();
  try { for (let since = -Infinity; ;) { if (performance.now() - since > SLICE) { await breathe(); since = performance.now(); } const i = own.findIndex((q) => !q.later), j = own.splice(Math.max(0, i), 1)[0]; if (!j) return; jobs.delete(j.n); let k = made.get(j.kit); if (!k) made.set(j.kit, (k = kitOf(j.kit))); try { j.done(k[j.fn](...j.parts()[0])); } catch (e) { j.failed(e as Error); } } } finally { busy = false; }
}
/** This helper will never answer: its work goes to the others, or is done here. */
function lose(h: Helper): void { if (!helpers.includes(h)) return; helpers = helpers.filter((x) => x !== h); h.worker.terminate(); if (!h.here && !helpers.length) refused = true; for (const j of jobs.values()) if (j.helper === h) { free(j); give(j); } }

/** What a helper runs: one thing after the other. What can wait lies in a list of its own, four of it at a time are done beside the rest: pictures, which the browser unpacks elsewhere yet. It hands its results over instead of copying them: lists of numbers and pictures, however deep they lie. `__name` is there because some bundlers call it inside functions. */
const source = (): string => `const __name=(f)=>f,kits={${[...kits].filter(([, k]) => k.text !== '').map(([n, { make, uses, text }]) => `${n}:${text ? `(()=>{${text};return KIT})()` : `(${make})(${uses.map((u) => `(${u})`).join()})`}`).join()}};postMessage(0);
const dig=(v,to)=>{if(ArrayBuffer.isView(v))to.add(v.buffer);else if(typeof ImageBitmap!=='undefined'&&v instanceof ImageBitmap)to.add(v);else if(v&&typeof v==='object'&&typeof v[0]!=='number')for(const x of Object.values(v))dig(x,to);return to};
const work=async([n,kit,fn,args])=>{try{const r=await kits[kit][fn](...args);postMessage([n,r],[...dig(r,new Set())])}catch(e){postMessage([n,null,String(e&&e.stack||e)])}},soon=[],late=[];let busy=false,open=0;
const next=()=>{if(!busy&&soon.length){busy=true;work(soon.shift()).then(()=>{busy=false;next()})}while(late.length&&open<4){open++;work(late.shift()).then(()=>{open--;next()})}};
onmessage=({data})=>{if(data.length>1)(data[4]?late:soon).push(data);else{const i=late.findIndex((j)=>j[0]===data[0]);if(i>=0)soon.push(...late.splice(i,1))}next()}`;

/** Hires helpers, as many as this computer has room for. They come while the page goes on; what is asked for meanwhile waits for them. */
export function hire(): void {
  if (helpers.length || refused || typeof Worker === 'undefined' || typeof document === 'undefined') return;
  const many = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) >> 1)), text = source(); // other copies of the page may be starting beside this one
  const start = (): Worker => { // a page in a frame without an origin of its own may only read a script that stands in the address itself
    try { return new Worker((url ||= URL.createObjectURL(new Blob([text], { type: 'text/javascript' })))); } catch { return new Worker(`data:text/javascript;charset=utf-8,${encodeURIComponent(text)}`); }
  };
  try {
    for (let i = 0; i < many; i++) {
      const h: Helper = { worker: start(), load: [0, 0], here: false }; helpers.push(h);
      h.worker.onmessage = ({ data }) => { h.here = true; if (!data) return; const j = jobs.get(data[0]); if (!j) return; jobs.delete(j.n); free(j); if (data[1] === null) j.failed(new Error(data[2])); else j.done(data[1]); };
      h.worker.onerror = (e) => { e.preventDefault(); lose(h); };
    }
  } catch { refused = true; helpers = []; }
  // Refused without a word: whoever has not said hello by now does not come any more. The page may have been busy all the while: one more breath, so that a word that lies here already is heard.
  setTimeout(() => void breathe().then(breathe).then(() => { for (const h of [...helpers]) if (!h.here) lose(h); }), 5000);
}
/** Sends them home, with everything they still hold in their hands. */
export function dismiss(): void { const all = helpers; helpers = []; for (const h of all) h.worker.terminate(); for (const j of jobs.values()) if (j.helper) { free(j); give(j); } }
/** For tests and the curious. */
export const crew = (): { helpers: number; here: number; refused: boolean; jobs: number } => ({ helpers: helpers.length, here: helpers.filter((h) => h.here).length, refused, jobs: jobs.size });

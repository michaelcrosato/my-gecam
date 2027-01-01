// Several agents may share one computer and its graphics card: at most SLOTS games run headless at once, and only as many as its memory and that of the card can hold. The rest wait in line.
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
/** As many as memory and processor carry: 5 GB and four threads for each. */
const SLOTS = +(process.env.GECAM_SLOTS ?? Math.max(2, Math.min(6, Math.floor(os.totalmem() / 5e9), Math.floor(os.availableParallelism() / 4))));
/** The line stands in the same place for everybody on this computer: whoever has been given a folder for temporary files of his own (TMPDIR) would else wait in a line of his own, and the card be full of games that know nothing of each other. */
const NAME = 'gecam-slots-', homes = [...new Set([...(process.platform === 'win32' ? [] : ['/tmp']), os.tmpdir()])];
const dir = homes.map((h) => path.join(h, NAME + os.userInfo().uid)).find((d) => { try { fs.mkdirSync(d, { recursive: true }); fs.accessSync(d, fs.constants.W_OK); return true; } catch { return false; } }) ?? path.join(os.tmpdir(), NAME + os.userInfo().uid);
/** Bytes a game with its browser may need, in the computer and on the card, and for so many milliseconds after its start most of them are still to be taken. */
const NEEDS = 2.5e9, CARD = 1.3e9, YOUNG = 20000;
/** What the next one needs of the game that this program plays: a large one takes twice as much as others, and three windows of it at once were more than 15 GB. `learns` is told what one of them holds; until it is over it will be somewhat more. */
let needs = NEEDS; export const learns = (bytes) => { needs = Math.max(needs, bytes * 1.3 || 0); return needs; };
/** Bytes that may still be taken: what is free in this computer, or what is left under the limit that this program has been given, in a container for example, whichever is less. What is only kept of files that were read counts as free. */
export function memoryFree(groups = '/sys/fs/cgroup', own = '/proc/self/cgroup') {
  let left = Infinity; const read = (...f) => fs.readFileSync(path.join(...f), 'utf8');
  try { for (let d = path.join(groups, /^0::(.*)$/m.exec(read(own))[1]); d.startsWith(groups); d = path.dirname(d)) try { const max = parseInt(read(d, 'memory.max')); if (max >= 0) left = Math.min(left, max - read(d, 'memory.current') + [...read(d, 'memory.stat').matchAll(/^(?:in)?active_file (\d+)$/gm)].reduce((n, m) => n + +m[1], 0)); } catch { /* the topmost, or one that does not say */ } } catch { /* there are no such groups here */ }
  return Math.min(os.freemem(), left);
}
/** Is there memory for one more, of so many copies of a game, beside those that run, of which some have only just begun (`ages`: for how long each has run)? Several start in the same moment: each sees the same free memory, and together they would fill it. `card`: what is free on the graphics card, null where nobody knows. */
export const roomFor = (ages, free, card = null, copies = 1, each = NEEDS) => { const young = ages.filter((ms) => ms < YOUNG).length; return !ages.length || (free >= each * (1 + young) && (card === null || card >= CARD * (copies + young))); };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

let last = { at: -1e9, free: null };
/** Bytes that are free on the graphics card; null where nobody can tell: a card that shares the computer's memory, or a driver that does not say. */
export function cardFree() {
  if (Date.now() - last.at < 700) return last.free; let free = null;
  try { free = +execFileSync('nvidia-smi', ['--query-gpu=memory.free', '--format=csv,noheader,nounits'], { encoding: 'utf8', timeout: 4000, stdio: ['ignore', 'pipe', 'ignore'] }).split('\n')[0] * 1048576; } catch { try { const at = fs.readdirSync('/sys/class/drm').map((c) => `/sys/class/drm/${c}/device/mem_info_vram_`).find((f) => fs.existsSync(`${f}total`) && +fs.readFileSync(`${f}total`, 'utf8') > 2e9); if (at) free = fs.readFileSync(`${at}total`, 'utf8') - fs.readFileSync(`${at}used`, 'utf8'); } catch { /* none that says so */ } }
  last = { at: Date.now(), free: Number.isFinite(free) && free !== null ? free : null }; return last.free;
}
/** Bytes that these programs hold on the graphics card, null where nobody can tell. */
export function cardOf(pids) {
  try { const all = [...execFileSync('nvidia-smi', ['-q', '-x'], { encoding: 'utf8', timeout: 5000, maxBuffer: 1e7, stdio: ['ignore', 'pipe', 'ignore'] }).matchAll(/<process_info>[\s\S]*?<pid>(\d+)<\/pid>[\s\S]*?<used_memory>(\d+) MiB<\/used_memory>/g)].filter((m) => pids.includes(+m[1])); return all.length ? all.reduce((n, m) => n + m[2] * 1048576, 0) : null; } catch { return null; }
}

/** The places this program holds: it gives them back when it ends, however it ends. */
const mine = new Set(); let leaves = false;
/** Every place that is taken on this computer, by whomever: { file, pid }. */
export const taken = () => homes.flatMap((h) => { try { return fs.readdirSync(h).filter((n) => n.startsWith(NAME)).map((n) => path.join(h, n)); } catch { return []; } }).flatMap((d) => { try { return fs.readdirSync(d).filter((n) => /^\d+$/.test(n)).map((n) => path.join(d, n)); } catch { return []; } }).flatMap((file) => { try { const pid = +fs.readFileSync(file, 'utf8'); return alive(pid) ? [{ file, pid }] : []; } catch { return []; } });
/** Who runs there: what the others see while they wait. */
const whose = (all) => all.map(({ file }) => { try { const [at, where, what] = fs.readFileSync(`${file}.who`, 'utf8').split('\n'), s = Math.round((Date.now() - at) / 1000); return `${what}${where === process.cwd() ? '' : ` in ${where}`}, for ${s < 90 ? `${s} s` : `${Math.round(s / 60)} min`}`; } catch { return null; } }).filter(Boolean);
/** Games that run on this computer now, one's own included. */
export const running = () => taken().length;
/** Waits for a place, so many milliseconds at most. With `patience` 0 it only takes one that is free right now, and else gives null: whoever has one already must not wait for another, or all would wait for each other. `copies`: so many of a game run in this one place. */
export async function takeSlot(patience = 900000, copies = 1) {
  const t0 = Date.now(); let told = false;
  for (;;) {
    // Short of memory while others run: wait for one of them, or the system starts to kill programs, and a full card takes no game at all. The first always gets its place.
    const all = taken(), ages = all.map(({ file }) => { try { return Date.now() - fs.statSync(file).mtimeMs; } catch { return 0; } }), full = all.length >= SLOTS, card = full || !ages.length ? null : cardFree(), tight = !full && !roomFor(ages, memoryFree(), card, copies, needs);
    for (let i = 0; i < SLOTS && !tight && !full; i++) {
      const f = path.join(dir, String(i));
      try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); try { fs.writeFileSync(`${f}.who`, `${Date.now()}\n${process.cwd()}\n${process.argv.slice(1).map((a) => path.basename(a)).join(' ').slice(0, 70)}`); } catch { /* only for show */ } const free = () => { mine.delete(free); try { if (fs.readFileSync(f, 'utf8') === String(process.pid)) fs.unlinkSync(f); } catch { /* gone already */ } }; if (!mine.size && !leaves) { leaves = true; process.once('exit', () => { for (const x of [...mine]) x(); }); } mine.add(free); return free; } catch { /* taken */ }
      try { if (!alive(+fs.readFileSync(f, 'utf8'))) fs.unlinkSync(f); } catch { /* just released */ }
    }
    if (!patience) return null;
    if (!told && Date.now() - t0 > 4000) { const who = whose(all); console.log(`${tight ? `(waiting: other games run on this computer, and ${card !== null && roomFor(ages, memoryFree(), null, 1, needs) ? `the memory of its graphics card is nearly full, ${(card / 1e9).toFixed(1)} GB are free` : 'its memory is nearly full'}` : `(waiting for a place on the graphics card: ${SLOTS} games run on this computer already`}${who.length ? `:\n${who.map((w) => `  ${w}`).join('\n')}\n` : '. '}It goes on by itself when one of them ends: give this command time, or run fewer at once.)`); told = true; }
    if (Date.now() - t0 > patience) throw new Error('The graphics card was busy for 15 minutes.\n  Fix: see who uses it with nvidia-smi, or run with --soft.');
    await new Promise((r) => setTimeout(r, 300 + Math.random() * 400));
  }
}

// Several agents may share one graphics card: at most SLOTS games run headless at once, the rest wait in line.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
/** As many as memory and processor carry: 5 GB and four threads for each. */
const SLOTS = +(process.env.GECAM_SLOTS ?? Math.max(2, Math.min(6, Math.floor(os.totalmem() / 5e9), Math.floor(os.availableParallelism() / 4)))), dir = path.join(os.tmpdir(), `gecam-slots-${os.userInfo().uid}`);
/** Bytes a game with its browser may need, and for so many milliseconds after its start most of them are still to be taken. */
const NEEDS = 2.5e9, YOUNG = 20000;
/** Is there memory for one more beside those that run, of which some have only just begun (`ages`: for how long each has run)? Several start in the same moment: each sees the same free memory, and together they would fill it. */
export const roomFor = (ages, free) => !ages.length || free >= NEEDS * (1 + ages.filter((ms) => ms < YOUNG).length);
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
/** The places this program holds: it gives them back when it ends, however it ends. */
const mine = new Set(); let leaves = false;
/** Who runs there: what the others see while they wait. */
const whose = () => [...Array(SLOTS).keys()].map((i) => { try { if (!alive(+fs.readFileSync(path.join(dir, String(i)), 'utf8'))) return null; const [at, where, what] = fs.readFileSync(path.join(dir, `${i}.who`), 'utf8').split('\n'), s = Math.round((Date.now() - at) / 1000); return `${what}${where === process.cwd() ? '' : ` in ${where}`}, for ${s < 90 ? `${s} s` : `${Math.round(s / 60)} min`}`; } catch { return null; } }).filter(Boolean);
/** Games that run on this machine now, one's own included. */
export function running() { let n = 0; for (let i = 0; i < SLOTS; i++) try { if (alive(+fs.readFileSync(path.join(dir, String(i)), 'utf8'))) n++; } catch { /* free */ } return n; }
/** Waits for a place, so many milliseconds at most. With `patience` 0 it only takes one that is free right now, and else gives null: whoever has one already must not wait for another, or all would wait for each other. */
export async function takeSlot(patience = 900000) {
  fs.mkdirSync(dir, { recursive: true });
  const t0 = Date.now(); let told = false;
  for (;;) {
    // Short of memory while others run: wait for one of them, or the system starts to kill programs. The first always gets its place.
    const ages = [...Array(SLOTS).keys()].flatMap((i) => { try { if (!alive(+fs.readFileSync(path.join(dir, String(i)), 'utf8'))) return []; } catch { return []; } try { return [Date.now() - fs.statSync(path.join(dir, String(i))).mtimeMs]; } catch { return [0]; } }), tight = !roomFor(ages, os.freemem());
    for (let i = 0; i < SLOTS && !tight; i++) {
      const f = path.join(dir, String(i));
      try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); try { fs.writeFileSync(`${f}.who`, `${Date.now()}\n${process.cwd()}\n${process.argv.slice(1).map((a) => path.basename(a)).join(' ').slice(0, 70)}`); } catch { /* only for show */ } const free = () => { mine.delete(free); try { if (fs.readFileSync(f, 'utf8') === String(process.pid)) fs.unlinkSync(f); } catch { /* gone already */ } }; if (!mine.size && !leaves) { leaves = true; process.once('exit', () => { for (const x of [...mine]) x(); }); } mine.add(free); return free; } catch { /* taken */ }
      try { if (!alive(+fs.readFileSync(f, 'utf8'))) fs.unlinkSync(f); } catch { /* just released */ }
    }
    if (!patience) return null;
    if (!told && Date.now() - t0 > 4000) { const who = whose(); console.log(`${tight ? '(waiting: other games run on this machine, and its memory is nearly full' : `(waiting for a place on the graphics card: ${SLOTS} games run on this machine already`}${who.length ? `:\n${who.map((w) => `  ${w}`).join('\n')}\n` : '. '}It goes on by itself when one of them ends: give this command time, or run fewer at once.)`); told = true; }
    if (Date.now() - t0 > patience) throw new Error('The graphics card was busy for 15 minutes.\n  Fix: see who uses it with nvidia-smi, or run with --soft.');
    await new Promise((r) => setTimeout(r, 300 + Math.random() * 400));
  }
}

// Several agents may share one graphics card: at most SLOTS games run headless at once, the rest wait in line.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const SLOTS = +(process.env.GECAM_SLOTS ?? 4), dir = path.join(os.tmpdir(), `gecam-slots-${os.userInfo().uid}`);
/** Bytes a game with its browser may need. */
const NEEDS = 2.5e9;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
/** Games that run on this machine now, one's own included. */
export function running() { let n = 0; for (let i = 0; i < SLOTS; i++) try { if (alive(+fs.readFileSync(path.join(dir, String(i)), 'utf8'))) n++; } catch { /* free */ } return n; }
export async function takeSlot(patience = 900000) {
  fs.mkdirSync(dir, { recursive: true });
  const t0 = Date.now(); let told = false;
  for (;;) {
    // Short of memory while others run: wait for one of them, or the system starts to kill programs. The first always gets its place.
    const others = [...Array(SLOTS).keys()].some((i) => { try { return alive(+fs.readFileSync(path.join(dir, String(i)), 'utf8')); } catch { return false; } }), tight = others && os.freemem() < NEEDS;
    for (let i = 0; i < SLOTS && !tight; i++) {
      const f = path.join(dir, String(i));
      try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); const free = () => { try { if (fs.readFileSync(f, 'utf8') === String(process.pid)) fs.unlinkSync(f); } catch { /* gone already */ } }; process.once('exit', free); return free; } catch { /* taken */ }
      try { if (!alive(+fs.readFileSync(f, 'utf8'))) fs.unlinkSync(f); } catch { /* just released */ }
    }
    if (!told && Date.now() - t0 > 4000) { console.log(tight ? '(waiting: other games run on this machine, and its memory is nearly full)' : '(waiting for a place on the graphics card: four games already run on this machine)'); told = true; }
    if (Date.now() - t0 > patience) throw new Error('The graphics card was busy for 15 minutes.\n  Fix: see who uses it with nvidia-smi, or run with --soft.');
    await new Promise((r) => setTimeout(r, 300 + Math.random() * 400));
  }
}

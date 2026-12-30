// Whoever wants to know what a game's source says asks here. The readers (lines.mjs for every text, speakers.mjs for who says what) follow values through code they have never seen, and some code
// leads them in circles. So they work in a process of their own with a limit on its memory and its time: a source may end that one, but never the command that only wanted to open a game.
// A thread would not do: when its memory runs out in the wrong moment, it takes the whole process with it (tried: 2 times in 9).
import { fork } from 'node:child_process'; import { fileURLToPath } from 'node:url';

/** Megabytes and seconds. A game takes some tenths of a second and a tenth of the memory, the worst source there is so far three seconds; on a machine with much to do everything takes longer. */
const LIMIT = { memory: 900, time: 60 };
/** A command asks once, at its beginning, and then runs for minutes: after so many seconds without a question the process goes, and with it the 90 MB it holds. */
const REST = 2;
let child = null, turn = Promise.resolve(), rest = null;
/** Is one there right now? */
export const waits = () => !!child?.connected;

/**
 * Has one of the functions in reader-child.mjs answer: ask('words', [dir]), ask('speakers', [files, voices]). One question after the other, so that nobody else pays for a source that ends the
 * process; the next one begins with a new one. Throws what the reader threw, or says why there is no answer.
 */
export function ask(what, args, limit = LIMIT) { const now = turn.then(() => once(what, args, limit)); turn = now.catch(() => {}); return now; }

/** The process that reads: the one there is, or a new one if that has ended or has another limit. */
function reader(memory) {
  if (child?.connected && child.memory === memory) return child; child?.kill('SIGKILL');
  child = fork(fileURLToPath(new URL('./reader-child.mjs', import.meta.url)), [], { serialization: 'advanced', stdio: ['ignore', 'ignore', 'ignore', 'ipc'], execArgv: ['--disable-warning=ExperimentalWarning', `--max-old-space-size=${memory}`, ...(process.platform === 'win32' ? [] : ['--stack-size=3900'])] });
  child.memory = memory; child.on('error', () => {}); return child; // an error nobody listens to would end this process, too
}

function once(what, args, { memory, time }) {
  clearTimeout(rest); const c = reader(memory), wait = (yes) => { for (const x of [c, c.channel]) x?.[yes ? 'ref' : 'unref'](); }; wait(true); // while somebody waits, this process stays; afterwards nobody has to end the other one
  return new Promise((done, fail) => {
    const on = {
      message: (m) => (m.error === undefined ? end(done, m.answer) : end(fail, new Error(m.error))), error: (e) => dies(e.message),
      exit: (code, signal) => dies(code === 134 || signal === 'SIGABRT' ? `it needed more than ${memory} MB of memory` : `its process ended (${signal ?? code})`), // out of memory is an abort in Node
    };
    const end = (f, x) => { clearTimeout(late); for (const k of Object.keys(on)) c.off(k, on[k]); wait(false); if (child === c) { rest = setTimeout(() => { if (child === c) child = null; if (c.connected) c.disconnect(); }, REST * 1000); rest.unref(); } f(x); };
    const dies = (why) => { if (child === c) child = null; end(fail, new Error(why)); c.kill('SIGKILL'); };
    const late = setTimeout(() => dies(`it had not come to an end after ${time} seconds`), time * 1000);
    for (const k of Object.keys(on)) c.on(k, on[k]); try { c.send({ what, args }, (e) => { if (e) dies(e.message); }); } catch (e) { dies(e.message); }
  });
}

// Whoever wants to know what a game's source says asks here. The readers (lines.mjs for every text, speakers.mjs for who says what) follow values through code they have never seen, and some code
// leads them in circles. So they work in a process of their own with a limit on its memory and its time: a source may end that one, but never the command that only wanted to open a game.
// A thread would not do: when its memory runs out in the wrong moment, it takes the whole process with it (tried: 2 times in 9).
import { fork } from 'node:child_process'; import { createHash } from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import v8 from 'node:v8';
import { ROOT, sources } from './library.mjs';

/** Megabytes and seconds. A game takes some tenths of a second and a tenth of the memory, the worst source there is so far three seconds; on a machine with much to do everything takes longer. */
const LIMIT = { memory: 900, time: 60 };
/** A command asks once, at its beginning, and then runs for minutes: after so many seconds without a question the process goes, and with it the 90 MB it holds. */
const REST = 2;
let child = null, turn = Promise.resolve(), rest = null;
/** Is one there right now? */
export const waits = () => !!child?.connected;

/** Answers that were given before, the newest of them: a build asks three times and a test again and again, always about the same source, and a large game takes seconds to read. */
const KEPT = path.join(ROOT, '.cache/readers'), MANY = 60; let own = null;
const hash = (files, first = '') => { const h = createHash('sha1').update(first); for (const f of files) h.update(`\0${f}\0`).update(fs.readFileSync(f)); return h.digest('hex'); };
/** What the readers themselves are made of: with another one every answer is a new one. */
const readers = () => (own ??= hash([...['lines', 'speakers', 'reader-child', 'library', 'bundle'].map((n) => path.join(import.meta.dirname, n + '.mjs')), ...fs.readdirSync(path.join(ROOT, 'engine/src'), { recursive: true }).filter((f) => /\.ts$/.test(f)).map((f) => path.join(ROOT, 'engine/src', f)).sort()], process.version));
/** What a source takes in by its place: `from './it.ts'`, `import '../all.ts'`, `import('./later.ts')`. */
const TAKES = /\b(?:from|import|require)\s*\(?\s*(["'`])(\.{0,2}\/[^"'`\n]+)\1/g;
/** Is all that these sources take in among them, or a part of the engine, which `readers` looks at? Else the answer hangs on something that nobody here looks at: a file outside of the game's folder, a table of texts. */
const ENGINE = path.join(ROOT, 'engine/src') + path.sep, whole = (all) => { const known = new Set(all); return all.every((f) => [...fs.readFileSync(f, 'utf8').matchAll(TAKES)].every(([, , p]) => { const to = path.resolve(path.dirname(f), p); return (to.startsWith(ENGINE) && /\.ts$/.test(to)) || ['', '.ts', '.js', '/index.ts', '/index.js'].some((e) => known.has(to + e)) || known.has(to.replace(/\.js$/, '.ts')); })); };
/** The file in which the answer to this question stands, by all that it depends on: the readers, the question, and every source of the game it is about. Null for a source that is no file, and where one takes in what is none of them. */
function placeOf(what, args) {
  try {
    const at = what === 'words' ? args[0] : args[0].find((f) => /(^|[\\/])game\.(ts|js|mjs)$/.test(f)); if (typeof at !== 'string') return null; const dir = what === 'words' && fs.statSync(at).isDirectory() ? path.resolve(at) : path.dirname(path.resolve(at)), all = sources(dir); if (!all.length || !whole(all)) return null;
    return path.join(KEPT, `${what}-${hash(all, `${readers()}\0${JSON.stringify(args)}`)}.bin`);
  } catch { return null; }
}
/** Is the answer to this question kept? For tests: without it everything is as it was, only slower. */
export const keeps = (what, args) => placeOf(what, args) !== null;
/** An answer from before, or a new one, which is kept. */
async function kept(what, args, make) {
  const file = placeOf(what, args); if (!file) return make(); try { const r = v8.deserialize(fs.readFileSync(file)); const now = new Date(); fs.utimesSync(file, now, now); return r; } catch { /* then it is read now */ }
  const r = await make(); if (placeOf(what, args) !== file) return r; /* somebody has saved one of them meanwhile: nobody knows which of the two was read */ try { fs.mkdirSync(KEPT, { recursive: true }); const t = `${file}.${process.pid}`; fs.writeFileSync(t, v8.serialize(r)); fs.renameSync(t, file); const all = fs.readdirSync(KEPT).map((n) => path.join(KEPT, n)); if (all.length > MANY) for (const [f] of all.map((f) => [f, fs.statSync(f).mtimeMs]).sort((a, b) => b[1] - a[1]).slice(MANY)) fs.rmSync(f, { force: true }); } catch { /* it is only quicker with it */ } return r;
}

/**
 * Has one of the functions in reader-child.mjs answer: ask('words', [dir]), ask('speakers', [files, voices]). One question after the other, so that nobody else pays for a source that ends the
 * process; the next one begins with a new one. Throws what the reader threw, or says why there is no answer.
 */
export function ask(what, args, limit = LIMIT) { const now = turn.then(() => (limit === LIMIT ? kept(what, args, () => once(what, args, limit)) : once(what, args, limit))); turn = now.catch(() => {}); return now; }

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

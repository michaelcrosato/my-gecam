// The process in which the readers of a game's source work: see reader.mjs. Nothing but plain data goes in and out.
import { readWords } from './lines.mjs'; import { speakers } from './speakers.mjs';

const DO = { words: readWords, speakers: (files, voices) => speakers(files, new Set(voices)) };
process.on('message', async ({ what, args }) => { let m; try { m = { answer: await DO[what](...args) }; } catch (e) { m = { error: String(e?.message ?? e).split('\n')[0] || 'no reason given' }; } process.send(m, () => {}); });
process.on('disconnect', () => process.exit()); // whoever asked is gone

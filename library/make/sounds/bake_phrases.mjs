// Speaks the ready-made short lines of phrases.mjs and puts them into the library. Three steps, the first two in turn until nothing is left over:
//   node bake_phrases.mjs speak dir [take]     speaks every line that has no good take yet, into dir/<line>.<take>.wav
//   python3 check_phrases.py dir               listens to them and writes dir/good.json
//   node bake_phrases.mjs pack dir             library/voices/phrases.bin and .json from the good ones; then pack.py adds them to the index
import fs from 'node:fs'; import path from 'node:path';
import { keyOf, plan, secondsOf } from '../../../engine/src/sound/cast.ts'; import { clean, opus, Speaker, wav, whisper } from '../../../tools/lib/voices.mjs'; import { PHRASES } from './phrases.mjs';
const [what, dir, take = '1'] = process.argv.slice(2), VOICES = path.join(import.meta.dirname, '../../voices'), read = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return d; } }, good = read('good.json', {});
const all = new Map(); for (const [voices, o, lines] of PHRASES) for (const v of voices) for (const t of lines) { const p = plan(t, v, o.mood, o.loud); all.set(keyOf(p), { voice: v, how: p.how, text: p.text }); }
if (what === 'speak') {
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'list.json'), JSON.stringify(Object.fromEntries(all), null, 1)); const todo = [...all].filter(([k]) => !good[k] && !fs.existsSync(path.join(dir, `${k}.${take}.wav`))); console.log(all.size, 'phrases,', todo.length, 'to speak');
  const s = await Speaker.open(undefined, 6), t0 = Date.now(); let at = 0, sec = 0;
  const work = async () => { while (at < todo.length) { const [k, l] = todo[at++], raw = await s.say(l.text, l.voice, l.how, +take * 131 + k.length, { most: Math.round(secondsOf(l.text) * 75 + 40) }), x = l.how === 'air' ? clean(whisper(clean(raw))) : clean(raw); sec += x.length / 24000; fs.writeFileSync(path.join(dir, `${k}.${take}.wav`), wav(Int16Array.from(x, (v) => Math.max(-1, Math.min(1, v)) * 32767), 24000, 1)); } };
  await Promise.all([work(), work(), work()]); console.log(`${todo.length} spoken, ${sec.toFixed(0)} s of speech in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
} else if (what === 'pack') {
  const keys = [...all.keys()].filter((k) => good[k]).sort(), pcm = keys.map((k) => { const b = fs.readFileSync(path.join(dir, `${k}.${good[k]}.wav`)), v = new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + b.length)); return Float32Array.from(v, (x) => x / 32768); }), packed = await opus(pcm, 24); let from = 0;
  const list = keys.map((k, i) => { const e = [from, packed[i].length, +(pcm[i].length / 24000).toFixed(2), all.get(k).text]; from += packed[i].length; return ` ${JSON.stringify(k)}: ${JSON.stringify(e)}`; });
  fs.writeFileSync(path.join(VOICES, 'phrases.bin'), Buffer.concat(packed)); fs.writeFileSync(path.join(VOICES, 'phrases.json'), `{\n${list.join(',\n')}\n}\n`); console.log(`${keys.length} of ${all.size} phrases, ${(from / 1e6).toFixed(2)} MB`);
} else console.log('speak or pack?');

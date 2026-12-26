// Speaks the lines with my-gecam's own voices (Chatterbox Turbo, MIT):  ENGINE=../my-gecam node tools/voices/say.mjs FOLDER [line ...]
// FOLDER holds a copy of lines.json and gets one id.f32 for each line; then  python3 tools/voices/pack.py FOLDER  puts them into data/
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
const engine = path.resolve(process.env.ENGINE || '../my-gecam'),
  [folder, ...only] = process.argv.slice(2),
  { Speaker } = await import(pathToFileURL(path.join(engine, 'tools/lib/voices.mjs')).href),
  lines = JSON.parse(fs.readFileSync(path.join(folder, 'lines.json'))),
  speaker = await Speaker.open(path.join(engine, '.tools'))
for (const [id, l] of Object.entries(lines)) {
  const file = path.join(folder, id + '.f32')
  if (only.length ? !only.includes(id) : fs.existsSync(file)) continue
  const x = await speaker.say(l.text, l.voice, l.mood || 'calm', l.seed || 7)
  fs.writeFileSync(file, Buffer.from(x.buffer, x.byteOffset, x.byteLength))
  console.log(id, (x.length / 24000).toFixed(1), 's')
}
process.exit(0)

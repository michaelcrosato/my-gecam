// npm run build -> interview-tape.html, everything in one file
import { build } from 'esbuild'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const { outputFiles } = await build({ entryPoints: ['src/app.js'], bundle: true, minify: true, format: 'iife', write: false, target: 'chrome121', logLevel: 'error', legalComments: 'eof' })
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8')),
  safe = (o) => JSON.stringify(o).replace(/</g, '\\u003c'),
  text = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'),
  meta = (name, content) => `<meta name="${name}" content="${text(content)}">`,
  card = read('src/hub.json'),
  icon = 'data:image/svg+xml;base64,' + Buffer.from(fs.readFileSync('src/icon.svg', 'utf8').replace(/\s*\n\s*/g, '')).toString('base64'),
  head = [
    `<title>${text(card.name)} — ${text(card.tagline)}</title>`,
    meta('description', card.description),
    meta('theme-color', card.theme),
    `<link rel="icon" href="${icon}">`,
    ...Object.entries(card.tags).map(([k, v]) => meta(k, v)),
  ].join('\n'),
  dir = 'src/translations',
  translations = Object.fromEntries((fs.existsSync(dir) ? fs.readdirSync(dir) : []).filter((f) => f.endsWith('.json')).sort().map((f) => [f.slice(0, -5), read(`${dir}/${f}`)])),
  words =
    `<script type="application/json" id="game-lines">${safe(read('src/lines.json'))}</script>` +
    (Object.keys(translations).length ? `\n<script type="application/json" id="game-translations">${safe(translations)}</script>` : '')
const metas = {}
let data = ''
for (const k of ['yard', 'man', 'woman']) {
  metas[k] = read(`data/${k}.json`)
  data += `<script type="application/octet-stream" id="data-${k}">${fs.readFileSync(`data/${k}.bin`).toString('base64')}</script>\n`
}
data += `<script type="application/octet-stream" id="data-voice">${fs.readFileSync('data/voice.mp3').toString('base64')}</script>`
let page = fs.readFileSync('src/page.html', 'utf8')
for (const [a, b] of [
  ['<!--HEAD-->', head],
  ['<!--WORDS-->', words],
  ['<!--DATA-->', data],
  ['/*META*/', safe(metas)],
  ['/*BOOK*/', safe(read('data/voice.json'))],
  ['/*APP*/', outputFiles[0].text.replace(/<\/script/g, '<\\/script')],
])
  page = page.replace(a, () => b)
fs.writeFileSync('interview-tape.html', page)
console.log('interview-tape.html', (fs.statSync('interview-tape.html').size / 1e6).toFixed(1), 'MB')

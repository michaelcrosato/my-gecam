// node build.mjs -> ../interview.html, everything in one file
import { build } from 'esbuild'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const { outputFiles } = await build({ entryPoints: ['src/app.js'], bundle: true, minify: true, format: 'iife', write: false, target: 'chrome121', logLevel: 'error', legalComments: 'none' })
const meta = {}
let takes = ''
for (const k of ['yard', 'man']) {
  meta[k] = JSON.parse(fs.readFileSync(`data/${k}.json`))
  takes += `<script type="application/octet-stream" id="take-${k}">${fs.readFileSync(`data/${k}.bin`).toString('base64')}</script>\n`
}
takes += `<script type="application/octet-stream" id="voice">${fs.readFileSync('data/voice.mp3').toString('base64')}</script>\n`
let page = fs.readFileSync('src/page.html', 'utf8')
for (const [a, b] of [['<!--TAKES-->', takes], ['/*META*/', JSON.stringify(meta)], ['/*APP*/', outputFiles[0].text.replace(/<\/script/g, '<\\/script')]]) page = page.replace(a, () => b)
fs.writeFileSync('../interview.html', page)
console.log('interview.html', (fs.statSync('../interview.html').size / 1e6).toFixed(1), 'MB')

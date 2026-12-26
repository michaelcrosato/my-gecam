// The words. Every line players read is in the page itself, in two blocks: `game-lines`, written in English (lines.json), and
// `game-translations` (translations/). This is the way 52in1's languages.md asks for it, and most of this file is its example.
const block = (id) => {
  try {
    return JSON.parse(document.getElementById(id).textContent)
  } catch {
    return null
  }
}
const own = (o, k) => (o && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined)
const SOURCE = block('game-lines') || { language: 'en', lines: {} },
  TRANSLATIONS = block('game-translations') || {},
  FAKE = ['en-XA', 'zh-XC', 'ar-XB'], // test languages, chosen only by ?lang=
  RTL = /^(ar|fa|ur|he|ps|sd|ug|yi|ckb|dv)\b/i,
  PLACE = 'lang:' + (globalThis.location?.pathname ?? '')
const asked = new URLSearchParams(globalThis.location?.search || '').get('lang')

// all the languages this page brings, and whether the player may choose: not when the address says which
export const languages = [SOURCE.language, ...Object.keys(TRANSLATIONS)],
  free = !asked

// the hub's ?lang=, then the player's own choice, the browser's languages, and the game's own
const pick = () => {
  if (FAKE.includes(asked)) return asked
  let saved = null
  try {
    saved = localStorage.getItem(PLACE)
  } catch {
    /* nothing is kept here */
  }
  const parts = (code) => {
    try {
      const l = new Intl.Locale(code).maximize()
      return [l.language, l.script]
    } catch {
      return []
    }
  }
  for (const want of [asked, saved, ...(globalThis.navigator?.languages || [])].filter(Boolean)) {
    const [language, script] = parts(want),
      hit =
        languages.find((a) => a.toLowerCase() === want.toLowerCase()) ||
        languages.find((a) => parts(a)[0] === language && parts(a)[1] === script) ||
        languages.find((a) => parts(a)[0] === language)
    if (hit) return hit
  }
  return SOURCE.language
}
export let lang, dir
let table
const use = (code) => {
  lang = code
  dir = RTL.test(code) ? 'rtl' : 'ltr'
  table = own(own(TRANSLATIONS, code), 'lines') || {}
  if (globalThis.document?.documentElement) document.documentElement.lang = code
}
use(pick())
// chosen on the radio's knob. Nothing has to start again for it.
export const speak = (code) => {
  try {
    localStorage.setItem(PLACE, code)
  } catch {
    /* then only for tonight */
  }
  use(code)
}
export const nameOf = (code) => {
  try {
    const name = new Intl.DisplayNames([code], { type: 'language' }).of(code) || code
    return name.charAt(0).toLocaleUpperCase(code) + name.slice(1)
  } catch {
    return code
  }
}

// what a {key:...} in a line turns into: the button on whatever is in your hands. input.js knows.
let label = (action) => action
export const labels = (f) => (label = f)

// A line in the player's language, with its blanks filled. If a translation is missing or broken, the English line shows.
export function t(id, values = {}) {
  const usable = (v) =>
      (typeof v === 'string' && v !== '') ||
      (!!v && typeof v === 'object' && Object.values(v).length > 0 && Object.values(v).every((s) => typeof s === 'string')),
    translated = usable(own(table, id)),
    spoken = translated ? lang : SOURCE.language
  let line = translated ? own(table, id) : own(SOURCE.lines, id)
  if (!usable(line)) return id
  if (typeof line === 'object') {
    // the form that goes with {count}; "zero" is the line for exactly none
    const n = values.count ?? 0
    line = (n === 0 && line.zero) || line[new Intl.PluralRules(spoken).select(n)] || line.other || Object.values(line)[0]
  }
  if (FAKE.includes(lang)) line = fake(line, own(SOURCE.max, id))
  line = line
    .replace(/\{key:(\w+)\}/g, (tag, action) => label(action))
    .replace(/\{(\w+)\}/g, (tag, name) => {
      if (!Object.prototype.hasOwnProperty.call(values, name)) return tag
      const v = values[name],
        text = typeof v === 'number' ? new Intl.NumberFormat(spoken, { maximumFractionDigits: 1 }).format(v) : String(v)
      return dir === 'rtl' ? '\u2068' + text + '\u2069' : text // set apart, so that a number can't scramble the line
    })
  if (!translated && !FAKE.includes(lang) && RTL.test(SOURCE.language) !== (dir === 'rtl')) line = '\u2068' + line + '\u2069'
  return line
}
export const has = (id) => own(SOURCE.lines, id) !== undefined

// HTML that is written in the page gets its lines
export const fillPage = () => {
  for (const el of document.querySelectorAll('[data-line]')) {
    el.textContent = t(el.dataset.line)
    el.dir = dir
  }
}

// a line's width for `max`: whole letters, and a Chinese, Japanese or Korean one counts for two
const width = (line) => {
  const text = line.replace(/\{[^{}]*\}/g, ''),
    letters =
      typeof Intl.Segmenter === 'function'
        ? [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(text)].map((s) => s.segment)
        : Array.from(text)
  return letters.reduce(
    (n, g) => n + (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff00-\uffef]/u.test(g) ? 2 : 1),
    0,
  )
}
// a test language, made from a line: accented and longer (en-XA), Chinese (zh-XC), from right to left (ar-XB)
function fake(line, max) {
  const HAN = '的一是不了人我在有他这中大来上国个到说们为子和你地出道也时年得就那要下以生会自着去之过家学对',
    ARABIC = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي',
    ACCENT = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', n: 'ñ', c: 'ç', A: 'Á', E: 'É', I: 'Í', O: 'Ó', U: 'Ú', N: 'Ñ' }
  const out = line
    .split(/(\{[^{}]*\})/)
    .map((part, i) => {
      if (i % 2) return part // a tag stays as it is
      if (lang === 'zh-XC')
        return part
          .replace(/[\p{L}\p{M}]+/gu, (w) =>
            Array.from({ length: Math.ceil([...w].length / 2) }, (_, k) => HAN[(w.codePointAt(k) * 7 + k) % HAN.length]).join(''),
          )
          .replace(/[,.!?:;]/g, (p) => '，。！？：；'[',.!?:;'.indexOf(p)])
          .replace(/[ \t]+/g, '')
      if (lang === 'ar-XB') return part.replace(/\p{L}\p{M}*/gu, (c) => ARABIC[c.codePointAt(0) % ARABIC.length])
      return part.replace(/[aeiounc]/gi, (c) => ACCENT[c] || c)
    })
    .join('')
  if (lang !== 'en-XA') return out
  if (max) return '[' + out + '·'.repeat(Math.max(0, max - width(out) - 2)) + ']'
  return out
    .split('\n')
    .map((p) => '[' + p + ' ' + '·'.repeat(Math.ceil(width(p) * 0.4)) + ']')
    .join('\n')
}

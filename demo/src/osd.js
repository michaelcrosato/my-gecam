// The two machines that write on the picture, as in Night Tape. The camcorder burns its date into the recording, so that goes on to the
// tape with everything else. Its menu, what the buttons do and what is being said are laid over the finished picture and stay sharp.
// Both use the same blocky letters, five dots wide and seven high; what those can't write goes to the device's own font.
const F = {
  A: '0e11111f111111',
  B: '1e11111e11111e',
  C: '0e11101010110e',
  D: '1c12111111121c',
  E: '1f10101e10101f',
  F: '1f10101e101010',
  G: '0e11101711110f',
  H: '1111111f111111',
  I: '0e04040404040e',
  J: '0702020202120c',
  K: '11121418141211',
  L: '1010101010101f',
  M: '111b1515111111',
  N: '11191513111111',
  O: '0e11111111110e',
  P: '1e11111e101010',
  Q: '0e11111115120d',
  R: '1e11111e141211',
  S: '0f10100e01011e',
  T: '1f040404040404',
  U: '1111111111110e',
  V: '11111111110a04',
  W: '1111111515150a',
  X: '11110a040a1111',
  Y: '11110a04040404',
  Z: '1f01020408101f',
  0: '0e11131519110e',
  1: '040c040404040e',
  2: '0e11010204081f',
  3: '1f02040201110e',
  4: '02060a121f0202',
  5: '1f101e0101110e',
  6: '0608101e11110e',
  7: '1f010204080808',
  8: '0e11110e11110e',
  9: '0e11110f01020c',
  Б: '1f10101e11111e',
  Г: '1f101010101010',
  Д: '060a0a0a0a1f11',
  Ж: '15150e040e1515',
  З: '0e11010601110e',
  И: '11111315191111',
  Л: '07090909090911',
  П: '1f111111111111',
  У: '1111110f01110e',
  Ф: '040e1515150e04',
  Ц: '121212121f0101',
  Ч: '1111110f010101',
  Ш: '1515151515151f',
  Щ: '15151515151f01',
  Ъ: '18080e0909090e',
  Ы: '1111191515151a',
  Ь: '1010101e11111e',
  Э: '0e11010701110e',
  Ю: '1215151d151512',
  Я: '0f11110f050911',
  '.': '000000000c0c',
  ',': '000000000c0408',
  ':': '00040400040400',
  ';': '000c0c000c0408',
  '!': '04040404040004',
  '?': '0e110102040004',
  '¿': '0400040810110e',
  '¡': '04000404040404',
  "'": '0404080000',
  '’': '0404080000',
  '"': '0a0a0a0000',
  '“': '050a0a0000',
  '”': '0a0a140000',
  '„': '000000000a0a14',
  '-': '0000001f0000',
  '–': '0000001f0000',
  '—': '0000001f0000',
  '+': '0004041f0404',
  '=': '00001f001f00',
  '/': '01010204081010',
  '%': '18190204081303',
  '&': '0c12140815120d',
  '(': '02040808080402',
  ')': '08040202020408',
  '·': '00000004',
  '«': '000509120905',
  '»': '001209050912',
  '◀': '01070f1f0f0701',
  '▶': '10181e1f1e1810',
  '▲': '0004040e0e1f1f',
  '▼': '001f1f0e0e0404',
  '▮': '1f1f1f1f1f1f1f',
  '▯': '1f11111111111f',
  '❚': '1b1b1b1b1b1b1b',
  '●': '000e1f1f1f0e00',
  '✕': '11110a040a1111',
  '○': '0e11111111110e',
  '□': '1f11111111111f',
  '△': '04040a0a11111f',
  ' ': '00',
}
// letters that look the same in both alphabets
for (const [a, b] of ['АA', 'ВB', 'ЕE', 'КK', 'МM', 'НH', 'ОO', 'РP', 'СC', 'ТT', 'ХX']) F[a] = F[b]
// what goes above or below a letter, in rows counted up from its top; the cedilla hangs under it
const MARKS = {
  '\u0300': [
    [3, '08'],
    [2, '04'],
  ],
  '\u0301': [
    [3, '02'],
    [2, '04'],
  ],
  '\u0302': [
    [3, '04'],
    [2, '0a'],
  ],
  '\u0303': [
    [3, '0d'],
    [2, '12'],
  ],
  '\u0308': [[2, '0a']],
  '\u0306': [
    [3, '0a'],
    [2, '04'],
  ],
  '\u030a': [
    [3, '04'],
    [2, '0a'],
  ],
  '\u0327': [
    [-7, '04'],
    [-8, '08'],
  ],
}
// what is on a button is set in a box: it comes between these two marks
export const BOX = ['\u0001', '\u0002'],
  plain = (s) => s.replace(/[\u0001\u0002]/g, '')
const cut = (s) => [
  ...plain(s)
    .replace(/\u00a0/g, ' ')
    .normalize('NFD'),
]
// can these letters write all of it?
export const blocky = (s) => cut(s).every((c) => F[c] || MARKS[c])

// how wide it is, in dots
export const dots = (s) => cut(s).filter((c) => !MARKS[c]).length * 6.25 - 1.25

// Writes blocky letters. x and y are the top left corner, w and h the size of one dot. Drawn twice: dark and a little fatter, then white.
export function block_letters(g, s, x0, y0, w, h, ink = '#fff', edge = 'rgba(6,6,6,0.92)') {
  const letters = cut(s)
  for (const under of [true, false]) {
    if (under && !edge) continue
    g.fillStyle = under ? edge : ink
    const row = (bits, x, r) => {
      const v = parseInt(bits, 16)
      for (let k = 0; k < 5; k++)
        if (v & (16 >> k))
          g.fillRect(x + k * w - (under ? w / 2 : 0), y0 + r * h - (under ? h / 2 : 0), w + (under ? w : 0), h + (under ? h : 0))
    }
    let x = x0 - 6.25 * w
    for (const c of letters) {
      if (MARKS[c]) {
        for (const [up, bits] of MARKS[c]) row(bits, Math.round(x), -up)
        continue
      }
      x += 6.25 * w
      const b = F[c] || '00'
      for (let r = 0; r * 2 < b.length; r++) row(b.slice(r * 2, r * 2 + 2), Math.round(x), r)
    }
  }
}

const SANS =
  '"Helvetica Neue", Helvetica, "Noto Sans", "Noto Sans SC", "Noto Sans Devanagari", "Noto Sans Bengali", "Noto Sans Arabic", Arial, sans-serif'
const DARK = 'rgba(6,6,6,0.92)'

// Everything that is written over the picture. draw() takes
//   lines    [{ text, size, dim, id }], in the upper left corner
//   menu     { rows: [{ id, label, value, dim }], at, foot }, instead of the lines
//   caption  { text, aside }, what is being said; aside: by somebody who is not in the picture
//   pads     [{ id, text, place }], buttons for fingers: 'top' the upper right corner, 'low' from the lower right one upwards
// and keeps in `hits` what a pointer can press, from 0 to 1 across and down.
export class Deck {
  constructor(canvas) {
    this.c = canvas
    this.key = ''
    this.hits = []
  }
  // words and buttons with their widths. A line the blocky letters can't write is handed to the device's own font, all of it.
  cut(text, size, lang) {
    const g = this.g,
      up = text.toLocaleUpperCase(lang),
      ours = blocky(up),
      u = this.u,
      w = Math.max(1, Math.round(2.9 * u * size)),
      h = Math.max(1, Math.round(3.1 * u * size)),
      px = 24 * u * size
    if (!ours) g.font = `700 ${px}px ${SANS}`
    const parts = []
    for (const p of (ours ? up : text).split(/(\u0001[^\u0002]*\u0002)/)) {
      if (!p) continue
      if (p[0] === BOX[0]) {
        const s = plain(p).toLocaleUpperCase(lang),
          b = blocky(s)
        parts.push({ box: true, s, b, wide: (b ? dots(s) * w : g.measureText(s).width) + w * 3.2, gap: w * 3 })
      } else if (ours) for (const s of p.split(' ').filter(Boolean)) parts.push({ s, b: true, wide: dots(s) * w, gap: 5 * w })
      else {
        const seg = typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter(lang, { granularity: 'word' }).segment(p)].map((x) => x.segment) : p.split(/(?<= )/)
        for (const s of seg) {
          // spaces and full stops stay with the word before them
          const last = parts.at(-1)
          if (last && !last.box && !/[\p{L}\p{N}]/u.test(s)) last.s += s
          else parts.push({ s, b: false, gap: 0 })
        }
      }
    }
    for (const p of parts) if (!p.box && !p.b) p.wide = g.measureText(p.s).width
    return { parts, w, h, px, ours, high: ours ? 31 * u * size : px * 1.42 }
  }
  rows(cut, room) {
    const rows = [[]]
    let at = 0
    for (const p of cut.parts) {
      if (at + p.wide > room && rows.at(-1).length) {
        rows.push([])
        at = 0
      }
      rows.at(-1).push(p)
      at += p.wide + p.gap
    }
    return rows
  }
  wide(row) {
    return row.reduce((n, p, i) => n + p.wide + (i < row.length - 1 ? p.gap : 0), 0)
  }
  // one row. x is where it begins: its left end, or its right end where people read from right to left
  put(row, x, y, cut, { ink = '#fff', edge = DARK, rtl = false } = {}) {
    const { g } = this,
      { w, h, px } = cut
    x = Math.round(x)
    y = Math.round(y)
    for (const p of row) {
      const at = rtl ? x - p.wide : x
      if (p.box) {
        if (edge) {
          g.fillStyle = edge
          g.fillRect(at - w * 0.5, y - h * 2.5, p.wide + w, h * 12)
        }
        g.fillStyle = ink
        g.fillRect(at, y - h * 2, p.wide, h * 11)
        const paper = ink === '#fff' || ink[0] === 'r' ? '#0a0a0a' : '#fff'
        if (p.b) block_letters(g, p.s, Math.round(at + w * 1.6), y, w, h, paper, null)
        else this.font(p.s, at + p.wide / 2, y + px * 0.86, px, paper, null, 'center')
      } else if (p.b) block_letters(g, p.s, Math.round(at), y, w, h, ink, edge)
      else this.font(p.s, at, y + px * 0.86, px, ink, edge, 'left')
      x += (rtl ? -1 : 1) * (p.wide + p.gap)
    }
  }
  font(s, x, y, px, ink, edge, align, style = '700') {
    const { g } = this
    g.font = `${style} ${px}px ${SANS}`
    g.textBaseline = 'alphabetic'
    g.textAlign = align
    g.direction = this.dir
    g.lineJoin = 'round'
    if (edge) {
      g.strokeStyle = edge
      g.lineWidth = px * 0.2
      g.strokeText(s, x, y)
    }
    g.fillStyle = ink
    g.fillText(s, x, y)
  }
  hit(id, x0, y0, x1, y1) {
    const { width: W, height: H } = this.c
    this.hits.push({ id, x0: x0 / W, y0: y0 / H, x1: x1 / W, y1: y1 / H })
  }
  at(x, y) {
    return this.hits.findLast((h) => x >= h.x0 && x <= h.x1 && y >= h.y0 && y <= h.y1)?.id
  }

  // safe: how much of the picture a phone's edge or notch covers; thumb: how many dots 44 of the window's own points are
  draw(what, { lang = 'en', dir = 'ltr', safe = [0, 0, 0, 0], thumb = 60 } = {}) {
    const { width: W, height: H } = this.c,
      key = JSON.stringify([what, lang, dir, safe, W, H, thumb])
    if (key === this.key) return false
    this.key = key
    this.hits = []
    this.dir = dir
    const g = (this.g = this.c.getContext('2d'))
    g.clearRect(0, 0, W, H)
    const u = (this.u = Math.min(H / 480, W / 520)), // one line of the picture
      left = 30 * u + safe[3] * W,
      right = W - 30 * u - safe[1] * W,
      top = 30 * u + safe[0] * H,
      low = H - 24 * u - safe[2] * H,
      rtl = dir === 'rtl'
    const { lines = [], menu, caption, pads = [] } = what
    // the buttons for fingers come first, so that words keep out of their way
    const over = { top: 0, low: 0 }
    let y1 = low
    for (const p of pads) {
      const c = this.cut(p.text, 0.82, lang),
        row = c.parts,
        wide = Math.max(this.wide(row) + 26 * u, thumb * 1.35),
        high = Math.max(thumb * 1.04, 40 * u),
        x = rtl ? left - 8 * u : right + 8 * u - wide,
        y = p.place === 'top' ? top - 8 * u : y1 - high
      g.fillStyle = p.on ? 'rgba(255,255,255,0.88)' : 'rgba(6,6,6,0.46)'
      g.fillRect(x, y, wide, high)
      g.strokeStyle = 'rgba(255,255,255,0.86)'
      g.lineWidth = Math.max(2, 2 * u)
      g.strokeRect(x, y, wide, high)
      const tall = c.ours ? 7 * c.h : c.px * 0.9
      this.put(row, rtl ? x + wide / 2 + this.wide(row) / 2 : x + wide / 2 - this.wide(row) / 2, y + (high - tall) / 2, c, p.on ? { ink: '#0a0a0a', edge: null, rtl } : { rtl })
      this.hit(p.id, x, y, x + wide, y + high)
      if (p.place === 'top') over.top = Math.max(over.top, wide + 8 * u)
      else {
        y1 = y - 10 * u
        over.low = Math.max(over.low, wide + 8 * u)
      }
    }
    if (menu) this.menu(menu, { left, right, top, low, rtl, lang, thumb })
    else {
      let y = top
      for (const { text, size = 1, dim, id } of lines) {
        if (!text) {
          y += 10 * u
          continue
        }
        const c = this.cut(text, size, lang),
          room = right - left - (y < top + 60 * u ? over.top : 0),
          y0 = y
        let most = 0
        for (const row of this.rows(c, room)) {
          this.put(row, rtl ? right : left, y, c, { ink: dim ? 'rgba(255,255,255,0.74)' : '#fff', rtl })
          most = Math.max(most, this.wide(row))
          y += c.high
        }
        y += 5 * u
        if (id) this.hit(id, rtl ? right - most - 14 * u : left - 14 * u, y0 - 12 * u, rtl ? right + 14 * u : left + most + 14 * u, Math.max(y, y0 + thumb * 0.8))
      }
    }
    if (caption && !menu) {
      // what somebody says, the way television puts it under a voice that is hard to understand: above the date, in the middle
      const px = Math.max(21 * u, thumb * 0.36),
        style = caption.aside ? 'italic 600' : '600',
        room = Math.min(W * 0.88, 31 * px)
      g.font = `${style} ${px}px ${SANS}`
      const seg = typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter(lang, { granularity: 'word' }).segment(caption.text)].map((x) => x.segment) : caption.text.split(/(?<= )/),
        rows = ['']
      for (const s of seg) {
        if (g.measureText(rows.at(-1) + s).width > room && rows.at(-1).trim() && /[\p{L}\p{N}]/u.test(s)) rows.push('')
        rows[rows.length - 1] += s
      }
      // two rows of about the same length read better than a long one and a word
      const end = Math.min(H * 0.752 - safe[2] * H, W < H ? y1 - 60 * u : 1e9)
      rows.forEach((r, i) => this.font(r.trim(), W / 2, end - (rows.length - 1 - i) * px * 1.28, px, '#fff', 'rgba(0,0,0,0.9)', 'center', style))
    }
    return true
  }
  menu({ rows, at, foot, title }, { left, right, top, low, rtl, lang, thumb }) {
    const { g, u } = this,
      wide = Math.min(right - left, 452 * u),
      x0 = rtl ? right - wide : left,
      x1 = x0 + wide,
      feet = foot ? this.cut(foot, 0.7, lang) : null,
      footRows = feet ? this.rows(feet, wide - 20 * u) : [],
      space = low - top - footRows.length * (feet?.high ?? 0) - 26 * u - (title ? 34 * u : 0)
    // as many rows as there are have to fit, and a finger has to fit on each if there is room for it
    const high = Math.min(space / rows.length, Math.max(31 * u, Math.min(thumb * 0.95, 46 * u))),
      size = Math.min(0.9, (high / (31 * u)) * 0.98)
    let y = top
    const tallest = (title ? 34 * u : 0) + rows.length * high + footRows.length * (feet?.high ?? 0) + (feet ? 34 : 18) * u
    g.fillStyle = 'rgba(4,4,6,0.74)'
    g.fillRect(x0 - 16 * u, top - 16 * u, wide + 32 * u, tallest)
    this.hit('panel', x0 - 16 * u, top - 16 * u, x1 + 16 * u, top - 16 * u + tallest)
    if (title) {
      const c = this.cut(title, 0.9, lang)
      this.put(c.parts, rtl ? x1 : x0, y, c, { rtl })
      y += 34 * u
    }
    rows.forEach((r, i) => {
      const on = i === at,
        value = r.value === undefined ? '' : on && r.turns ? (rtl ? `▶ ${r.value} ◀` : `◀ ${r.value} ▶`) : r.value
      let a = this.cut(r.label, size, lang),
        b = this.cut(value || ' ', size, lang)
      const need = this.wide(a.parts) + this.wide(b.parts) + 16 * u
      if (need > wide) {
        a = this.cut(r.label, (size * wide) / need, lang)
        b = this.cut(value || ' ', (size * wide) / need, lang)
      }
      if (on) {
        g.fillStyle = '#fff'
        g.fillRect(x0 - 9 * u, y, wide + 18 * u, high - 2 * u)
      }
      const o = on ? { ink: '#0a0a0a', edge: null, rtl } : { ink: r.dim ? 'rgba(255,255,255,0.45)' : '#fff', rtl },
        tall = (c) => (c.ours ? 7 * c.h : c.px * 0.9),
        ya = y + (high - 2 * u - tall(a)) / 2,
        yb = y + (high - 2 * u - tall(b)) / 2
      this.put(a.parts, rtl ? x1 : x0, ya, a, o)
      if (value) this.put(b.parts, rtl ? x0 + this.wide(b.parts) : x1 - this.wide(b.parts), yb, b, o)
      this.hit(r.id, x0 - 9 * u, y, x1 + 9 * u, y + high)
      y += high
    })
    y += 14 * u
    for (const row of footRows) {
      this.put(row, rtl ? x1 : x0, y, feet, { ink: 'rgba(255,255,255,0.86)', rtl })
      y += feet.high
    }
  }
}

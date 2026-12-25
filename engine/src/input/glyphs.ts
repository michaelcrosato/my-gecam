// Button pictures as inline SVG, drawn for a TV seen from the sofa: big shapes, thick strokes, dark plate with a light rim so
// they stand out on a bright sky and in a dark tunnel alike. Letters are strokes, not a font, so every machine shows the same.
import { InputError, list } from './errors.ts';

export type PadStyle = 'playstation' | 'xbox';
const INK = '#f6f4ee'; // light
const PLATE = '#16171b'; // dark
const DIM = '#6d6f78';
const HOT = '#ffb938'; // the part to press, where a shape has several

/** Letters in a box 14 units high: [width, path]. */
const FONT: Record<string, [number, string]> = {
  A: [10, 'M0 14L5 0L10 14M1.8 9.4H8.2'], B: [9, 'M0 0V14H5.2A3.7 3.7 0 0 0 5.2 6.6H0M0 0H4.6A3.3 3.3 0 0 1 4.6 6.6'], C: [9.6, 'M9.6 2.6A5.4 7 0 1 0 9.6 11.4'],
  D: [10, 'M0 0V14H3.5A6.5 7 0 0 0 3.5 0Z'], E: [8, 'M8 0H0V14H8M0 6.8H6.6'], F: [8, 'M8 0H0V14M0 6.8H6.6'], G: [10.7, 'M9.6 2.6A5.4 7 0 1 0 10.7 8.2H6.2'], H: [9, 'M0 0V14M9 0V14M0 7H9'],
  I: [5, 'M0 0H5M2.5 0V14M0 14H5'], J: [7, 'M7 0V9.8A3.5 4.2 0 0 1 0 9.8'], K: [9, 'M0 0V14M9 0L0 8.4M3.6 5.2L9 14'], L: [7.5, 'M0 0V14H7.5'], M: [11, 'M0 14V0L5.5 8.5L11 0V14'],
  N: [9.5, 'M0 14V0L9.5 14V0'], O: [10.8, 'M5.4 0A5.4 7 0 1 0 5.4 14A5.4 7 0 1 0 5.4 0Z'], P: [8.8, 'M0 14V0H4.8A4 4 0 0 1 4.8 8H0'], Q: [11, 'M5.4 0A5.4 7 0 1 0 5.4 14A5.4 7 0 1 0 5.4 0ZM6.6 10L11 14.4'],
  R: [9, 'M0 14V0H4.8A3.9 3.9 0 0 1 4.8 7.8H0M4.6 7.8L9 14'], S: [8.6, 'M8.2 2.4C7 .4 5.4 0 4.3 0C1.8 0 .4 1.5 .4 3.5C.4 8 8.6 5.6 8.6 10.4C8.6 12.6 6.8 14 4.3 14C2.4 14 .9 13.2 0 11.6'],
  T: [9, 'M0 0H9M4.5 0V14'], U: [9.4, 'M0 0V9.3A4.7 4.7 0 0 0 9.4 9.3V0'], V: [10, 'M0 0L5 14L10 0'], W: [14, 'M0 0L3.5 14L7 3.5L10.5 14L14 0'], X: [9.6, 'M0 0L9.6 14M9.6 0L0 14'],
  Y: [9.6, 'M0 0L4.8 7.2L9.6 0M4.8 7.2V14'], Z: [9, 'M0 0H9L0 14H9'],
  0: [9.2, 'M4.6 0A4.6 7 0 1 0 4.6 14A4.6 7 0 1 0 4.6 0Z'], 1: [3.8, 'M0 3L3.8 0V14'], 2: [8.6, 'M.3 3.6C.6 1.2 2.4 0 4.4 0C6.8 0 8.4 1.6 8.4 3.8C8.4 7 3.6 9.4 0 14H8.6'],
  3: [8.6, 'M.4 2.2C1.2 .8 2.6 0 4.2 0C6.5 0 8 1.4 8 3.4C8 5.4 6.4 6.6 3.6 6.6C6.8 6.6 8.6 8 8.6 10.2C8.6 12.5 6.8 14 4.2 14C2.4 14 .9 13.2 0 11.6'], 4: [9, 'M6.6 14V0L0 10H9'],
  5: [8.6, 'M7.8 0H1.2L.6 6.2C1.6 5.4 2.8 5 4.2 5C6.9 5 8.6 6.8 8.6 9.4C8.6 12.2 6.8 14 4.2 14C2.4 14 .9 13.2 0 11.8'], 6: [8.8, 'M7.4 0C3.4 1.6 0 5 0 9.4C0 12.3 1.9 14 4.4 14C7 14 8.8 12.2 8.8 9.6C8.8 7.2 7.2 5.6 4.8 5.6C2.6 5.6 .8 6.8 0 8.6'],
  7: [8.4, 'M0 0H8.4L2.8 14'], 8: [8.8, 'M4.4 6.6C2.2 6.6 .8 5.2 .8 3.3C.8 1.4 2.2 0 4.4 0C6.6 0 8 1.4 8 3.3C8 5.2 6.6 6.6 4.4 6.6C1.8 6.6 0 8.2 0 10.3C0 12.4 1.8 14 4.4 14C7 14 8.8 12.4 8.8 10.3C8.8 8.2 7 6.6 4.4 6.6Z'],
  9: [8.8, 'M1.4 14C5.4 12.4 8.8 9 8.8 4.6C8.8 1.7 6.9 0 4.4 0C1.8 0 0 1.8 0 4.4C0 6.8 1.6 8.4 4 8.4C6.2 8.4 8 7.2 8.8 5.4'],
  '+': [9, 'M0 7H9M4.5 2.5V11.5'], '-': [8, 'M0 7H8'], '=': [9, 'M0 4.6H9M0 9.4H9'], '[': [4, 'M4 -1H0V15H4'], ']': [4, 'M0 -1H4V15H0'], ';': [2, 'M1 4.6V4.7M1 11.6V12.4L0 15'], "'": [1, 'M.5 0V4'], ',': [2, 'M1.4 12.4V13L0 16'],
  '.': [1, 'M.5 13.4V13.5'], '/': [7, 'M7 -1L0 15'], '\\': [7, 'M0 -1L7 15'], '`': [3, 'M0 0L3 3.4'], '*': [8, 'M4 1V10M0 3.2L8 7.8M8 3.2L0 7.8'], ' ': [2.5, ''],
};
const n = (v: number): string => String(Math.round(v * 100) / 100);
function widthOf(s: string, gap: number): number { return [...s].reduce((w, c) => w + (FONT[c]?.[0] ?? 9) + gap, -gap); }
/** Centred text. `h` is the letter height, `t` the stroke, both in glyph units. */
function text(s: string, cx: number, cy: number, h: number, t: number, colour: string): string {
  const k = h / 14; const gap = t / k + 1.9;
  let x = 0; let out = '';
  for (const c of s) { const g = FONT[c] ?? FONT['*']!; if (g[1]) out += `<path${x ? ` transform="translate(${n(x)})"` : ''} d="${g[1]}"/>`; x += g[0] + gap; }
  return `<g fill="none" stroke="${colour}" stroke-width="${n(t / k)}" stroke-linecap="round" stroke-linejoin="round" transform="translate(${n(cx - (widthOf(s, gap) * k) / 2)} ${n(cy - h / 2)}) scale(${n(k)})">${out}</g>`;
}
const svg = (w: number, name: string, inside: string): string => `<svg xmlns="http://www.w3.org/2000/svg" class="glyph" viewBox="0 0 ${n(w)} 64" style="aspect-ratio:${n(w)}/64" role="img" aria-label="${name}">${inside}</svg>`;
const line = (d: string, colour: string, t: number, fill = 'none'): string => `<path d="${d}" fill="${fill}" stroke="${colour}" stroke-width="${t}" stroke-linecap="round" stroke-linejoin="round"/>`;
const disc = (rim = INK): string => `<circle cx="32" cy="32" r="29.5" fill="${PLATE}" stroke="${rim}" stroke-width="3"/>`;
const head = (x: number, y: number, dir: 'up' | 'down' | 'left' | 'right', s: number, colour: string): string => {
  const [a, b] = { up: [`-${s} ${s * 0.6}`, `${s} ${s * 0.6}`], down: [`-${s} -${s * 0.6}`, `${s} -${s * 0.6}`], left: [`${s * 0.6} -${s}`, `${s * 0.6} ${s}`], right: [`-${s * 0.6} -${s}`, `-${s * 0.6} ${s}`] }[dir] as [string, string];
  const tip = { up: `0 -${s * 0.6}`, down: `0 ${s * 0.6}`, left: `-${s * 0.6} 0`, right: `${s * 0.6} 0` }[dir];
  return `<path transform="translate(${n(x)} ${n(y)})" d="M${a}L${tip}L${b}Z" fill="${colour}" stroke="${colour}" stroke-width="3" stroke-linejoin="round"/>`;
};

// ---- controllers ---------------------------------------------------------------------------------------------------
const PS_FACE: Record<string, [string, string]> = {
  cross: ['#8fbcff', 'M20.5 20.5L43.5 43.5M43.5 20.5L20.5 43.5'], circle: ['#ff7d72', 'M32 18.5A13.5 13.5 0 1 0 32 45.5A13.5 13.5 0 1 0 32 18.5Z'],
  square: ['#ff9fe0', 'M20 20H44V44H20Z'], triangle: ['#58e6b4', 'M32 17L46 41.5H18Z'],
};
const XB_FACE: Record<string, [string, string]> = { cross: ['A', '#83e36c'], circle: ['B', '#ff7d72'], square: ['X', '#74b7ff'], triangle: ['Y', '#ffd34f'] };
const shoulder = (left: boolean): string => line(left ? 'M4 50V30Q4 14 22 14H52Q60 14 60 22V50Z' : 'M60 50V30Q60 14 42 14H12Q4 14 4 22V50Z', INK, 3, PLATE);
const trigger = (left: boolean): string => line(left ? 'M10 60Q3 44 6 24Q8 4 28 4H50Q58 4 58 12V46Q58 60 44 60Z' : 'M54 60Q61 44 58 24Q56 4 36 4H14Q6 4 6 12V46Q6 60 20 60Z', INK, 3, PLATE);
const DPAD = 'M23 5H41Q43 5 43 7V21H57Q59 21 59 23V41Q59 43 57 43H43V57Q43 59 41 59H23Q21 59 21 57V43H7Q5 43 5 41V23Q5 21 7 21H21V7Q21 5 23 5Z';
const ARM: Record<string, string> = { up: 'M24.5 8.5H39.5V21L32 28L24.5 21Z', down: 'M24.5 55.5H39.5V43L32 36L24.5 43Z', left: 'M8.5 24.5V39.5H21L28 32L21 24.5Z', right: 'M55.5 24.5V39.5H43L36 32L43 24.5Z' };
const stick = (letter: string, x = 32, y = 32): string => `<circle cx="${x}" cy="${y}" r="18" fill="${PLATE}" stroke="${INK}" stroke-width="3"/>${text(letter, x, y, 18, 4.2, INK)}`;
type Way = 'up' | 'down' | 'left' | 'right';
const STEP: Record<Way, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

function pad(control: string, style: PadStyle): string {
  const xb = style === 'xbox';
  if (control in PS_FACE) {
    if (xb) { const [l, c] = XB_FACE[control]!; return svg(64, l, disc() + text(l, 32, 32, 29, 6.4, c)); }
    const [c, d] = PS_FACE[control]!; return svg(64, control, disc() + line(d, c, 6.2));
  }
  const one = /^(left|right)Stick\.(up|down|left|right)$/.exec(control);
  if (one) { const l = one[1] === 'left' ? 'L' : 'R', way = one[2] as Way, [x, y] = STEP[way]; return svg(64, `${l} stick ${way}`, disc(DIM).replace('stroke-width="3"', 'stroke-width="2"') + stick(l, 32 - x * 8, 32 - y * 8) + head(32 + x * 20, 32 + y * 20, way, 10, HOT)); }
  switch (control) {
    case 'L1': case 'R1': { const t = xb ? (control === 'L1' ? 'LB' : 'RB') : control; return svg(64, t, shoulder(control === 'L1') + text(t, 32, 33, 23, 5, INK)); }
    case 'L2': case 'R2': { const t = xb ? (control === 'L2' ? 'LT' : 'RT') : control; return svg(64, t, trigger(control === 'L2') + text(t, 32, 31, 23, 5, INK)); }
    case 'L3': case 'R3': { const t = xb ? (control === 'L3' ? 'LS' : 'RS') : control; return svg(64, `press ${t}`, disc(HOT) + text(t, 32, 27, 21, 4.8, INK) + head(32, 49, 'down', 7, HOT)); }
    case 'up': case 'down': case 'left': case 'right': return svg(64, `d-pad ${control}`, line(DPAD, INK, 3, PLATE) + `<path d="${ARM[control]}" fill="${HOT}"/>`);
    case 'dpad': return svg(64, 'd-pad', line(DPAD, INK, 3, PLATE) + Object.values(ARM).map((d) => `<path d="${d}" fill="${INK}"/>`).join(''));
    case 'leftStick': case 'rightStick': { const l = control === 'leftStick' ? 'L' : 'R'; return svg(64, `${l} stick`, disc(DIM).replace('stroke-width="3"', 'stroke-width="2"') + stick(l) + head(32, 6.5, 'up', 6.5, INK) + head(32, 57.5, 'down', 6.5, INK) + head(6.5, 32, 'left', 6.5, INK) + head(57.5, 32, 'right', 6.5, INK)); }
    case 'leftStick.x': case 'rightStick.x': { const l = control[0] === 'l' ? 'L' : 'R'; return svg(84, `${l} stick left and right`, `<rect x="2" y="9" width="80" height="46" rx="23" fill="${PLATE}" stroke="${INK}" stroke-width="3"/><circle cx="42" cy="32" r="16" fill="none" stroke="${INK}" stroke-width="3"/>${text(l, 42, 32, 16, 4, INK)}${head(13, 32, 'left', 7, HOT)}${head(71, 32, 'right', 7, HOT)}`); }
    case 'leftStick.y': case 'rightStick.y': { const l = control[0] === 'l' ? 'L' : 'R'; return svg(48, `${l} stick up and down`, `<rect x="3" y="2" width="42" height="60" rx="21" fill="${PLATE}" stroke="${INK}" stroke-width="3"/>${text(l, 24, 32, 17, 4, INK)}${head(24, 13, 'up', 6, HOT)}${head(24, 51, 'down', 6, HOT)}`); }
    case 'options': return svg(64, xb ? 'menu' : 'options', disc() + line('M19 22H45M19 32H45M19 42H45', INK, 5));
    case 'create': return svg(64, xb ? 'view' : 'create', disc() + (xb ? line('M26 37H17V18H40V24', INK, 4.4) + line('M26 27H47V46H26Z', INK, 4.4) : line('M32 17V31M17 23L25 35M47 23L39 35', INK, 5) + line('M20 45H44', INK, 5)));
    case 'touchpad': return svg(84, 'touchpad', line('M6 9H78Q82 9 81 14L74 50Q73 55 68 55H16Q11 55 10 50L3 14Q2 9 6 9Z', INK, 3, PLATE) + `<circle cx="42" cy="31" r="7" fill="${HOT}"/><circle cx="42" cy="31" r="14" fill="none" stroke="${HOT}" stroke-width="3.5"/>`);
    case 'ps': return svg(64, xb ? 'guide' : 'PS', disc() + (xb ? line('M17 34L32 19L47 34M22 32V46H42V32', INK, 4.6) : text('PS', 32, 32, 21, 4.8, INK)));
    case 'mic': return svg(64, 'mute', disc() + line('M32 16V31', INK, 11) + line('M21 30A11 11 0 0 0 43 30M32 42V48', INK, 4.4) + line('M17 17L47 47', HOT, 5));
    case 'fnLeft': case 'fnRight': return svg(64, 'Fn', disc() + text('FN', 32, 32, 20, 4.6, INK));
    case 'paddleLeft': case 'paddleRight': { const t = control === 'paddleLeft' ? 'LP' : 'RP'; return svg(64, `back paddle ${t[0]}`, line('M9 5H55Q60 5 59 10L50 54Q49 60 43 60H21Q15 60 14 54L5 10Q4 5 9 5Z', INK, 3, PLATE) + text(t, 32, 27, 20, 4.6, INK)); }
    default: throw new InputError(`No glyph for pad control '${control}'.`, 'Use the names from PAD_BUTTONS, or let input.glyph(action) choose.');
  }
}

// ---- keyboard and mouse ----------------------------------------------------------------------------------------------
/** Light keycaps, so nobody mistakes the E key for a controller button. */
function keycap(label: string): string {
  const arrow = ({ ARROWUP: 'up', ARROWDOWN: 'down', ARROWLEFT: 'left', ARROWRIGHT: 'right' } as const)[label as 'ARROWUP'];
  const h = label.length === 1 ? 29 : label.length === 2 ? 25 : 21; const t = label.length === 1 ? 6 : 4.8;
  const w = arrow ? 60 : Math.max(60, widthOf(label, (t * 14) / h + 1.9) * (h / 14) + t + 24);
  const cap = `<rect x="2" y="2" width="${n(w - 4)}" height="60" rx="10" fill="#8f8a7e" stroke="${PLATE}" stroke-width="3"/><rect x="6" y="4" width="${n(w - 12)}" height="50" rx="7" fill="#fbf8f0"/>`;
  return svg(w, `${label} key`, cap + (arrow ? head(30, 29, arrow, 11, PLATE) : text(label, w / 2, 29, h, t, PLATE)));
}
function mouse(control: string): string {
  const body = line('M14 24Q14 4 32 4Q50 4 50 24V40Q50 60 32 60Q14 60 14 40Z', INK, 3, PLATE);
  const part: Record<string, string> = {
    MouseLeft: `<path d="M30 6.5V27H16.5V24Q16.5 7.5 30 6.5Z" fill="${HOT}"/>`, MouseRight: `<path d="M34 6.5V27H47.5V24Q47.5 7.5 34 6.5Z" fill="${HOT}"/>`,
    MouseMiddle: line('M32 13V23', HOT, 9),
    MouseBack: line('M11 36V44', HOT, 7), MouseForward: line('M11 22V30', HOT, 7),
  };
  const split = line('M32 6V29M16 29H48', INK, 2.6);
  const one = /^mouse movement\.(up|down|left|right)$/.exec(control);
  if (one) { const way = one[1] as Way, left = way === 'left'; return svg(84, `move the mouse ${way}`, `<g transform="translate(${left ? 20 : 0})">${body}${split}</g>` + head(left ? 12 : 70, 32, way, 12, HOT)); }
  if (control === 'mouse movement') return svg(84, 'move the mouse', `<g transform="translate(10)">${body}${split}</g>` + head(8, 32, 'left', 7, HOT) + head(76, 32, 'right', 7, HOT));
  if (control === 'WheelUp' || control === 'WheelDown') {
    const up = control === 'WheelUp'; // a big arrow beside the mouse: inside the wheel it was unreadable from the sofa
    return svg(86, `mouse wheel ${up ? 'up' : 'down'}`, `<g transform="translate(-10)">${body}${line('M32 12V22', INK, 7)}</g>` + line(up ? 'M66 22V54' : 'M66 10V42', HOT, 7) + head(66, up ? 16 : 48, up ? 'up' : 'down', 13, HOT));
  }
  if (!part[control]) throw new InputError(`No glyph for mouse control '${control}'.`, `Use one of: ${list([...Object.keys(part), 'WheelUp', 'WheelDown', 'mouse movement'])}.`);
  return svg(64, control.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase(), body + (control === 'MouseMiddle' ? line('M16 33H48', INK, 2.6) : split) + part[control]);
}

// ---- touch ---------------------------------------------------------------------------------------------------------------
const finger = (x: number, y: number): string => `<path transform="translate(${x} ${y})" d="M-6 0A6 6 0 0 1 6 0V11L15 14Q20 16 19 21L16 33H-5L-14 21Q-17 16 -12 14L-6 18Z" fill="${INK}" stroke="${PLATE}" stroke-width="3" stroke-linejoin="round"/>`;
function touch(control: string): string {
  const ring = `<circle cx="28" cy="20" r="14" fill="none" stroke="${HOT}" stroke-width="4"/>`;
  switch (control) {
    case 'tap': return svg(64, 'tap', disc(DIM) + ring + finger(28, 24));
    case 'touchHold': return svg(64, 'touch and hold', disc(DIM) + `<circle cx="28" cy="20" r="14" fill="${HOT}"/>` + finger(28, 24));
    case 'drag': return svg(64, 'drag', disc(DIM) + head(11, 20, 'left', 5, HOT) + head(47, 20, 'right', 5, HOT) + finger(29, 22));
    case 'swipeUp': case 'swipeDown': case 'swipeLeft': case 'swipeRight': {
      const d = control.slice(5).toLowerCase() as 'up' | 'down' | 'left' | 'right'; const at = { up: [14, 16], down: [14, 44], left: [12, 18], right: [50, 18] }[d] as [number, number];
      const tail = { up: 'M14 22V44', down: 'M14 16V38', left: 'M18 18H40', right: 'M22 18H44' }[d];
      return svg(64, `swipe ${d}`, disc(DIM) + line(tail, HOT, 4.5) + head(at[0], at[1], d, 6, HOT) + finger(d === 'left' || d === 'right' ? 31 : 34, 27));
    }
    case 'rocker+': case 'rocker-': case 'rockerT': case 'rockerW': { // the two-way control under the right thumb, with the end lit that is meant
      const up = control === 'rocker+' || control === 'rockerT', zoom = control === 'rockerT' || control === 'rockerW', y = up ? 18 : 46;
      return svg(44, up ? 'rocker up' : 'rocker down', `<rect x="3" y="2" width="38" height="60" rx="19" fill="${PLATE}" stroke="${INK}" stroke-width="3"/><circle cx="22" cy="${y}" r="13" fill="${HOT}"/>` + text(zoom ? 'T' : '+', 22, 18, 15, 4, up ? PLATE : DIM) + text(zoom ? 'W' : '-', 22, 46, 15, 4, up ? DIM : PLATE));
    }
    default: throw new InputError(`No glyph for touch gesture '${control}'.`, `Use one of: ${list(TOUCH)}.`);
  }
}
const TOUCH = ['tap', 'touchHold', 'drag', 'swipeUp', 'swipeDown', 'swipeLeft', 'swipeRight', 'rocker+', 'rocker-', 'rockerT', 'rockerW'];

/**
 * One control as an SVG string. Names are those of pad controls, KeyboardEvent.code, mouse controls or touch gestures.
 * `label` replaces what a key says (keyboard layouts).
 */
export function glyph(control: string, style: PadStyle = 'playstation', label?: string): string {
  if (typeof control !== 'string' || !control) throw new InputError(`glyph(${JSON.stringify(control)}) needs a control name.`, `For an action, use promptHTML(input, 'fire') or input.controls('fire').`);
  if (TOUCH.includes(control)) return touch(control);
  if (/^(Mouse|Wheel)|^mouse movement/.test(control)) return mouse(control);
  if (label !== undefined || /^(Key|Digit|Numpad|Arrow|F\d)/.test(control)) return keycap((/^Arrow/.test(control) ? control : (label ?? control.replace(/^(Key|Digit)/, ''))).toUpperCase());
  return pad(control, style);
}
/** For canvases and textures: const img = new Image(); img.src = glyphURL('cross'). */
export const glyphURL = (control: string, style?: PadStyle, label?: string): string => `data:image/svg+xml,${encodeURIComponent(glyph(control, style, label))}`;

// What a page shows from its first picture to the title, below STBY when a restart takes long, and when a game cannot go on: one screen, the blue one of a video deck.
// The packer writes it into every page as readable HTML, before anything is unpacked. The game's code finds it as `gcPack.screen` (engine/src/ui/screens.ts, boot.ts).
//
// The page's own thread is busy for most of a start. So the bar is moved by an animation that the browser's compositor runs: it goes on while script holds everything up.
import { romSVG } from '../../engine/src/ui/rom.ts';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Every word of it, in one list. The small readable script in the page takes them from here: when the first are needed, the game's code is not unpacked yet. */
export const TEXT = {
  loading: 'Loading', error: 'Tape error',
  tape: 'Reading the tape', things: 'Unpacking', place: 'Building the place', camera: 'Preparing the camera', picture: 'First picture',
  of: '{n} of {all}', mb: '{n} of {all} MB', long: 'The first start takes longest.',
  noGpu: 'This game needs WebGPU. Please open it in a current version of Chrome on a computer with a graphics card, or on a recent phone.',
  insecure: 'WebGPU works only on https pages or in a file on your computer. Please open the https address of this game.',
  damaged: 'This copy of the game is damaged. Please download it again.', failed: 'The game could not start.', broke: 'The game cannot go on from here.',
  lost: 'The graphics card is gone: that happens after sleep, with a new driver, or when its memory is full. Close other games and tabs if it happens again.',
  full: 'Other programs or browser tabs fill the memory of the graphics card. Close some of them and try again.',
  again: 'Try again', copy: 'Copy the report', copied: 'Copied',
};
/** What a start goes through, in this order, and milliseconds for each: a guess for a game that was never measured. The packer puts in what its test run took, the page what the last visit took. */
export const STAGES = { tape: 400, things: 700, place: 1300, camera: 400, picture: 600 };
export const stagesOf = (took = {}) => Object.entries(STAGES).map(([id, ms]) => [id, Math.max(80, Math.round(took[id] ?? ms))]);

/** The style of a game's titles (engine/src/ui/style.ts) dresses this screen as well: background, letters, bar. */
const DRESS = { tape: ['#1a27a6', '#f1eee4', '#f1eee4'], film: ['#0c0b0a', '#f1eee4', '#f1eee4'], evidence: ['#12171d', '#e9e5d6', '#ffb938'], race: ['#0b0b0d', '#f4f2ec', '#e2222e'], station: ['#13305f', '#f3f1ea', '#f5c84a'], network: ['#0d2145', '#f3f1ea', '#e8453c'] };

const CSS = `
.gc-screen{--u:max(min(1vh,.75vw),4.1px);--ink:#f1eee4;--bar:#f1eee4;position:fixed;inset:0;z-index:99;box-sizing:border-box;background:#1a27a6;color:var(--ink);font:400 max(calc(var(--u)*4.2),17px)/1.3 "Helvetica Neue",Arial,sans-serif;text-align:start;
 padding:max(calc(var(--u)*9),env(safe-area-inset-top)) max(calc(var(--u)*9),env(safe-area-inset-right)) max(calc(var(--u)*10),env(safe-area-inset-bottom)) max(calc(var(--u)*9),env(safe-area-inset-left));display:flex;flex-direction:column}
${Object.entries(DRESS).map(([k, [back, ink, bar]]) => `.gc-screen[data-dress=${k}]{background:${back};--ink:${ink};--bar:${bar}}`).join('')}
.gc-screen.gone{opacity:0;pointer-events:none;transition:opacity .3s}
.gc-word{flex:none;height:max(calc(var(--u)*7.6),30px);font-size:max(calc(var(--u)*7.6),30px);line-height:1;letter-spacing:.06em}.gc-word svg{height:100%;width:auto;display:block}
.gc-screen p,.gc-line p{margin:0}
.gc-name{margin-top:auto!important;opacity:.78}
.gc-line .gc-stage{display:flex;gap:.7em;margin:.35em 0 .7em;font-size:1.18em}
.gc-done,.gc-next{list-style:none;margin:0;padding:0;line-height:1.5}.gc-next{margin:-.35em 0 .8em;opacity:.55}.gc-done{margin-top:.5em;opacity:.78}.gc-done li,.gc-next li{padding-inline-start:1.5em;position:relative}
.gc-done li::before{content:"";position:absolute;inset-inline-start:.3em;top:.32em;width:.26em;height:.56em;border:solid;border-width:0 .15em .15em 0;transform:rotate(42deg)}.gc-next li::before{content:"";position:absolute;inset-inline-start:.28em;top:.62em;width:.3em;height:.3em;background:currentColor}
@media (max-height:330px){.gc-done,.gc-next{display:none}}
.gc-stage i{font-style:normal;margin-inline-start:auto;opacity:.78;font-variant-numeric:tabular-nums}
.gc-bar{height:max(calc(var(--u)*4),16px);background:#ffffff40;--s:max(calc(var(--u)*2.4),10px);--g:max(calc(var(--u)*.8),3px);-webkit-mask:repeating-linear-gradient(90deg,#000 0 var(--s),#0000 0 calc(var(--s) + var(--g)));mask:repeating-linear-gradient(90deg,#000 0 var(--s),#0000 0 calc(var(--s) + var(--g)))}
.gc-bar b{display:block;height:100%;background:var(--bar,#f1eee4);transform:scaleX(0);transform-origin:0 0;will-change:transform}
.gc-line .gc-long{min-height:1.3em;margin-top:.8em;opacity:0;animation:gc-late .4s 8s forwards}@keyframes gc-late{to{opacity:.78}}
.gc-line.late{opacity:0;animation:gc-soon .4s 1.5s forwards}@keyframes gc-soon{to{opacity:1}}
.gc-screen .gc-why{max-width:34em;margin-top:1.1em}.gc-screen pre{margin:1em 0 0;font:.72em/1.45 ui-monospace,monospace;white-space:pre-wrap;overflow-wrap:anywhere;opacity:.78;overflow:auto;min-height:0;flex:0 1 auto;user-select:text;-webkit-user-select:text}
.gc-do{display:flex;flex:none;flex-wrap:wrap;gap:.6em;margin-top:auto;padding-top:1em}.gc-do button{all:unset;cursor:pointer;box-sizing:border-box;min-height:max(1.9em,48px);display:flex;align-items:center;padding:0 1.1em;background:#0004;box-shadow:inset 0 0 0 1px #eceae355}
.gc-do button[hidden]{display:none}.gc-do button:is(:focus,:hover){background:var(--ink);color:#08090b}`;

/** The style sheet, the screen as it stands at the very first picture, and what the script below needs besides. */
export function loadingScreen({ title, style = 'tape', text, stages, id, build = '' }) {
  const word = (t) => romSVG(t.toUpperCase(), { edge: '#000' });
  return {
    css: CSS,
    html: `<div id="gc-load" class="gc-screen" data-dress="${DRESS[style] ? style : 'tape'}" role="status"><div class="gc-word">${word(TEXT.loading)}</div><p class="gc-name"><bdi>${esc(title)}</bdi></p><div class="gc-line"><ul class="gc-done" aria-hidden="true"></ul><p class="gc-stage"><span>1/${stages.length} ${esc(text.tape)}</span><i aria-hidden="true"></i></p><ul class="gc-next" aria-hidden="true">${stages.slice(1).map(([k]) => `<li>${esc(text[k])}</li>`).join('')}</ul><div class="gc-bar"><b></b></div><p class="gc-long">${esc(text.long)}</p></div></div>`,
    config: { stages, id, build, title, drawn: [TEXT.loading, TEXT.error, word(TEXT.error)] },
  };
}

/** All of it for a page that was not packed, as the tests open them: to be put behind the script that makes its `gcPack`. */
export function loadingParts(title) {
  const show = loadingScreen({ title, text: TEXT, stages: stagesOf(), id: title });
  return `<style>${show.css}</style>${show.html}<script>gcPack.screen=(${screen})(${JSON.stringify({ ...show.config, text: TEXT }).replace(/</g, '\\u003c')});gcPack.ready=()=>gcPack.screen.done()</script>`;
}

/** Runs in the browser, so it uses nothing from this file. `text`: the list above, by now in the language of whoever plays, and `dir` which way that is written. */
export function screen({ stages, id, build, title, drawn: [loading, error, errorWord], text, dir = 'ltr' }) {
  const box = document.getElementById('gc-load'), key = `gecam:${id}:load`, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), fill = (line, v) => line.replace(/\{(\w+)\}/g, (_, k) => v[k]);
  box.dir = dir; box.querySelector('.gc-name bdi').textContent = title; if (text.loading !== loading) box.querySelector('.gc-word').textContent = text.loading.toUpperCase(); box.querySelector('.gc-long').textContent = text.long; // the deck's own letters are drawn for its own two words only
  // A page that nobody looks at gets no pictures, and must not wait for one.
  const frames = () => (document.hidden ? Promise.resolve() : Promise.race([new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), new Promise((r) => setTimeout(r, 150))]));
  let kept = null, store = null; try { store = localStorage; const v = JSON.parse(store.getItem(key)); if (v && typeof v === 'object') kept = v; } catch { /* a page that may keep nothing */ }
  const known = (from) => stages.map(([k, ms]) => [k, clamp(+from?.[k] || ms, 60, 120000)]);

  /** Words and a bar in `host`, for stages that take about so many milliseconds each. `sure`: these are times of this very machine. Where it has lists for them, what is behind and what is still to come stand round the line that says what happens now. */
  const track = (host, list, sure) => {
    const lists = ['.gc-done', '.gc-next'].map((q) => host.querySelector(q)), round = (n) => { for (const [i, el] of lists.entries()) el?.replaceChildren(...list.slice(i ? n : 0, i ? undefined : n - 1).map(([k]) => Object.assign(document.createElement('li'), { textContent: text[k] }))); }; round(1);
    const bar = host.querySelector('.gc-bar b'), say = host.querySelector('.gc-stage span'), count = host.querySelector('.gc-stage i'), all = list.reduce((s, [, ms]) => s + ms, 0), took = {}, plan = {};
    if (getComputedStyle(host).direction === 'rtl') bar.style.transformOrigin = '100% 0'; // it fills the way one reads, here as well as below the veil of a restart
    let at = 0; list.forEach(([k, ms], n) => { plan[k] = { n: n + 1, from: at / all, to: (at + ms) / all, ms }; at += ms; });
    let now = null, since = performance.now(), run = null, legs = [[0, 0]], pace = 1, last = 0, reading = false, held = null;
    // Where the bar is, by the clock: while the page was busy its own idea of the animation stood still, but what one saw did not. From there it goes on, and never back.
    const here = () => { const t = performance.now(), n = legs.findIndex(([s]) => s > t); if (n < 0) return legs.at(-1)[1]; if (!n) return legs[0][1]; const [a, x] = legs[n - 1], [b, y] = legs[n]; return x + ((y - x) * (t - a)) / (b - a); };
    const move = (points, ms) => { const x = here(), t = performance.now(), to = points.map(([y, o]) => [Math.max(x, y), o]); legs = [[t, x], ...to.map(([y, o]) => [t + o * ms, y])]; run?.cancel(); run = bar.animate([{ transform: `scaleX(${x})` }, ...to.map(([y, offset]) => ({ transform: `scaleX(${y})`, offset }))], { duration: ms, fill: 'forwards' }); };
    const part = (p, share) => p.from + (p.to - p.from) * share;
    /**
     * Says what happens now. With `n` of `whole` the bar shows exactly that. Without, nobody knows: it runs to where this stage should be by now, ever slower, and never claims to be through.
     * Wait for the answer before long work: by then the words stand on the screen, and the bar moves without us.
     */
    const stage = async (k, n, whole, unit = 'of') => {
      if (k === 'tape') { reading = n < whole; if (!reading && held) { const h = held; held = null; await stage(k, n, whole, unit); return stage(...h); } } else if (reading) { held = [k, n, whole, unit]; return; } // on a slow line things are unpacked while the page is still coming in: that is what one waits for
      const p = plan[k]; if (!p || (now && plan[now].n > p.n)) return; const t = performance.now();
      if (now !== k) {
        if (now) took[now] = Math.round(t - since); if (!sure && took.things && now === 'things') pace = clamp(took.things / plan.things.ms, 0.5, 12); // a slower machine than the one that packed the game
        now = k; since = t; say.textContent = `${p.n}/${list.length} ${text[k]}`; count.textContent = ''; round(p.n); last = 0; if (n === undefined) move([[part(p, 0.85), 1 / 12], [part(p, 0.97), 3 / 12], [part(p, 0.995), 1]], p.ms * pace * 12);
      }
      if (n === undefined) return frames();
      if (n < whole && t - last < 60) return; last = t; // things come by the dozen
      // On a slow line the reading takes most of the time: it gets the share of the bar that it turns out to need.
      if (k === 'tape' && n > 0.2 && t - since > p.ms * 2) { const ms = ((t - since) * whole) / n, sum = all - p.ms + ms; let from = 0; for (const [id, own] of list) { plan[id].from = from / sum; from += id === k ? ms : own; plan[id].to = from / sum; } }
      if (unit) count.textContent = fill(text[unit], { n: unit === 'mb' && n < 9.95 ? n.toFixed(1) : Math.floor(n), all: Math.round(whole) }); move([[part(p, Math.min(1, n / whole)), 1]], unit === 'mb' ? 350 : 160);
    };
    return { stage, end: () => { if (now) took[now] = Math.round(performance.now() - since); now = null; move([[1, 1]], 200); return took; } }; // full at last, while the screen goes
  };

  let start = track(box, known(kept), !!kept), again = null, times = null, dead = false, arrives = null; // how much of the page has come, while it still does
  // While a page loads, Escape is the browser's own Stop, and this screen would stand for ever. Beside other games it leads back to them (`gecam:home`, engine/src/ui/screens.ts).
  addEventListener('keydown', (e) => {
    if (!start || dead || e.code !== 'Escape') return; e.preventDefault(); const home = document.querySelector('meta[name="gecam:home"]')?.content, bare = (a) => a.split(/[?#]/)[0]; if (!home) return;
    if (bare(document.referrer) === bare(new URL(home, location.href).href) && history.length > 1) history.go(-1 - (history.state?.deep ?? 0)); else location.href = home;
  }, true);
  /** Everything about this machine that says something about a failure, and nothing about its owner. */
  const facts = () => { const u = navigator.userAgent, b = navigator.userAgentData?.brands?.find((x) => !/not.a.brand|chromium/i.test(x.brand)) ?? null, browser = b ? `${b.brand} ${b.version}` : /(Firefox|Edg|OPR|Chrome|Version)\/(\d+)/.exec(u)?.slice(1, 3).join(' ').replace('Version', 'Safari') ?? 'unknown browser', os = navigator.userAgentData?.platform || /Android|iPhone|iPad|Windows|Mac OS X|CrOS|Linux/.exec(u)?.[0] || 'unknown system'; return [...(build ? [`build ${build}`] : []), `${browser}, ${os}, ${innerWidth} x ${innerHeight} at ${devicePixelRatio}, touch ${navigator.maxTouchPoints ? 'yes' : 'no'}${isSecureContext ? '' : ', not secure'}`]; };
  /** The end of it: plain words, a report for whoever can help, and two buttons, or without `anew` one. For keys, controller, mouse and finger. */
  const fail = (message, report = '', anew = true) => {
    if (dead) return; dead = true; start?.end(); again?.end(); const all = report || [`${title}: ${message}`, ...facts()].join('\n');
    box.classList.remove('gone'); box.setAttribute('role', 'alert'); if (!box.isConnected) document.body.append(box); box.innerHTML = '<div class="gc-word"></div><p class="gc-why"></p><pre></pre><div class="gc-do"><button></button><button></button></div>'; box.querySelector('pre').dir = 'ltr';
    if (text.error === error) box.firstChild.innerHTML = errorWord; else box.firstChild.textContent = text.error.toUpperCase(); box.querySelector('.gc-why').textContent = message; box.querySelector('pre').textContent = all.startsWith(`${title}: ${message}`) ? all.slice(title.length + message.length + 3).trim() : all;
    const [retry, copy] = box.querySelectorAll('button'), back = () => { if (anew) location.reload(); }, take = () => { const show = () => getSelection().selectAllChildren(box.querySelector('pre')); (navigator.clipboard ? navigator.clipboard.writeText(all) : Promise.reject()).then(() => { copy.textContent = text.copied; }, show); };
    retry.textContent = text.again; copy.textContent = text.copy; retry.onclick = back; copy.onclick = take; retry.hidden = !anew;
    const from = performance.now(), before = []; // a button still held from the game answers nothing
    const press = () => (document.activeElement === copy || !anew ? take : back)();
    addEventListener('keydown', (e) => { e.stopImmediatePropagation(); if (/^Arrow|^Tab$/.test(e.code)) { (document.activeElement === retry ? copy : retry).focus(); e.preventDefault(); } else if (/^(Enter|NumpadEnter|Space)$/.test(e.code)) { e.preventDefault(); if (!e.repeat && performance.now() - from > 600) press(); } }, true);
    const pads = () => { let list = []; try { list = navigator.getGamepads?.() ?? []; } catch { return; } /* a frame that may not look at controllers never may */ for (const p of list) if (p) { const d = [0, 2, 12, 13, 14, 15].map((b) => !!p.buttons[b]?.pressed), o = before[p.index] ?? d; before[p.index] = d; if (performance.now() - from > 600) { if (d[0] && !o[0]) press(); if (d[1] && !o[1]) take(); if ((d[2] && !o[2]) || (d[4] && !o[4])) retry.focus(); if ((d[3] && !o[3]) || (d[5] && !o[5])) copy.focus(); } } requestAnimationFrame(pads); }; pads(); setTimeout(() => (anew ? retry : copy).focus({ focusVisible: false }));
  };
  return {
    text, facts, fail, build,
    /** Where a start is, or a restart: see `stage` above. */
    stage: (...a) => { if (a[0] === 'tape') arrives = a[1] < a[2] ? a : null; return (dead ? Promise.resolve() : (again ?? start)?.stage(...a) ?? Promise.resolve()); },
    /** The title stands. What this start took is what the next one goes by. */
    done() { if (dead || !start) return; times = start.end(); start = null; try { store.setItem(key, JSON.stringify({ v: 2, ...times })); } catch { /* then the packer's times will do again */ } box.classList.add('gone'); setTimeout(() => { if (!dead) box.remove(); }, 350); },
    /** A restart: words and bar appear below whatever `host` shows, once it has taken longer than one likes to wait. `more`: stages it has beyond the usual ones, for whoever is quick may press Play before everything is unpacked, or before all of the page is here. */
    again(host, more = []) {
      again?.end(); const line = document.createElement('div'); line.className = 'gc-line late'; line.innerHTML = '<p class="gc-stage"><span></span><i aria-hidden="true"></i></p><div class="gc-bar"><b></b></div>'; host.append(line);
      again = track(line, known({ ...times }).filter(([k]) => (k === 'tape' ? !!arrives : k !== 'things' || more.includes(k))), true); if (arrives) void again.stage(...arrives); return () => { times = { ...times, ...again?.end() }; again = null; };
    },
    get dead() { return dead; },
  };
}

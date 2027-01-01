// The menu and the picture beside it: whatever is chosen on the left is what plays on the right.
const root = document.documentElement, tv = document.getElementById('tv'), foot = document.getElementById('do'), go = foot.firstElementChild, more = foot.lastElementChild;
const rows = [...document.querySelectorAll('.row')], tapes = rows.filter((r) => r.closest('section') === rows[0].closest('section')), tall = matchMedia('(max-aspect-ratio:1/1)');
// ---- the language: what 52in1 asks for in the address, what was chosen here, what the browser speaks. It goes along into every game that is opened from here.
const block = (id) => { try { return JSON.parse(document.getElementById(id).textContent) ?? {}; } catch { return {}; } }, OWN = block('game-lines').lines ?? {}, THEIRS = block('game-translations'), KEPT = `lang:${location.pathname}`;
const asked = new URLSearchParams(location.search).get('lang'); let chosen = null; try { chosen = localStorage.getItem(KEPT); } catch { /* a page that may keep nothing */ }
const tongue = (() => {
  const all = ['en', ...Object.keys(THEIRS)], of = (c) => { try { return new Intl.Locale(c).maximize(); } catch { return null; } };
  for (const c of [asked, chosen, ...(navigator.languages ?? [])]) { const w = c && of(c); if (!w) continue; const k = all.find((x) => x.toLowerCase() === c.toLowerCase()) ?? all.find((x) => of(x).language === w.language && of(x).script === w.script) ?? all.find((x) => of(x).language === w.language); if (k) return k; }
  return 'en';
})();
const say = (id, values = {}) => { const t = THEIRS[tongue]?.lines?.[id]; return (typeof t === 'string' && t.trim() ? t : OWN[id] ?? '').replace(/\{(\w+)\}/g, (x, k) => values[k] ?? x); };
/** Every text of the page in that language. The titles have a hand of their own, and its letters are only those of western Europe: others come from the device. */
function speak() {
  const back = /^(ar|fa|he|ur)\b/.test(tongue), heads = block('lab-heads')[tongue] ?? {}; root.lang = tongue; if (!/^(en|fr|es|pt|id|de|it|nl|sv)\b/.test(tongue)) root.dataset.face = 'device'; if (back) document.getElementById('menu').dir = 'rtl';
  for (const e of document.querySelectorAll('[data-l]')) { const id = e.dataset.l, t = say(id); if (!/^H\d$/.test(e.tagName)) e.textContent = t; else if (heads[id]) e.innerHTML = heads[id]; else e.replaceChildren(...t.split('\n').map((r) => Object.assign(document.createElement('b'), { textContent: r }))); }
  for (const e of document.querySelectorAll('[data-name]')) { const id = `name.${e.dataset.name.replace(/-/g, '_')}`, t = say(id); if (t && t !== OWN[id]) { e.textContent = t; e.dataset.t = t; } }
  root.style.setProperty('--evidence', JSON.stringify(say('word.evidence').toLocaleUpperCase(tongue))); more.setAttribute('aria-label', say('word.more')); document.title = `gecam \u2014 ${say('page.title')}`;
}
/** What is longer than its tape gets smaller letters, down to half of them. */
const fits = () => {
  const lit = document.querySelector('.tape.on'); lit?.classList.remove('on'); // on its label a title stands a little lower, in the same letters
  for (const e of document.querySelectorAll('.tape .name, .tape .about')) { e.style.fontSize = ''; const { whiteSpace, fontSize } = getComputedStyle(e), k = Math.min(1, e.clientWidth / e.scrollWidth, whiteSpace === 'nowrap' ? 1 : (e.clientHeight + 2) / e.scrollHeight /* in two rows */); if (k < 1) e.style.fontSize = `${Math.max(0.5, k * 0.98) * parseFloat(fontSize)}px`; }
  lit?.classList.add('on');
};
if (tongue !== 'en') speak(); fits(); void document.fonts.ready.then(fits); addEventListener('resize', fits);
if (asked || chosen) for (const r of rows) if (r.id) r.href = `${r.getAttribute('href')}?lang=${encodeURIComponent(asked || tongue)}`;
{ // a menu of its own only where no page stands around it that has one
  const label = document.querySelector('.tongue'), menu = label.querySelector('select'), names = (c) => { const n = new Intl.DisplayNames([c], { type: 'language' }).of(c) ?? c; return n.charAt(0).toLocaleUpperCase(c) + n.slice(1); };
  if ((asked && parent !== window) || !Object.keys(THEIRS).length) label.remove(); else { menu.append(...['en', ...Object.keys(THEIRS)].map((c) => new Option(names(c), c, false, c === tongue))); menu.addEventListener('change', () => { let kept = !asked; try { localStorage.setItem(KEPT, menu.value); } catch { kept = false; } if (kept) location.reload(); else location.search = `?lang=${menu.value}`; }); } // what the address says goes before what is kept
}
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches || navigator.connection?.saveData;
const GLYPHS = {{glyphs}};
let on = null, reel = true, since = 0, last = null, leaving = false;
/** No WebGPU in this browser: the footage plays, the games do not, and the page says so. */
const blind = () => root.classList.contains('nogpu');

// ---- the picture
const films = new Map([['report', tv.querySelector('video')]]);
let shown = films.get('report'), wanted = shown, turn = 0;
/** A film comes whole, not in parts: 52in1's server sends no parts of a file, and without them Safari plays nothing. */
async function bring(v, name) {
  const file = `film/${name}.mp4`, stop = (v.stop = new AbortController());
  try { const r = await fetch(file, { signal: stop.signal }); if (!r.ok) throw new Error(r.status); v.src = URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'video/mp4' })); }
  catch { v.here = undefined; if (!stop.signal.aborted) v.src = file; } // the next time it is asked for again
}
/** On a slow line the film one looks at comes first: whatever else is still on its way is called back, and asked for again when somebody wants it. */
const alone = (v) => { for (const o of films.values()) if (o !== v && !o.src && o.here) { o.stop.abort(); o.here = undefined; } };
function film(name) {
  let v = films.get(name);
  if (!v) { v = document.createElement('video'); Object.assign(v, { muted: true, playsInline: true, poster: `pics/${name}.webp` }); v.dataset.of = name; tv.append(v); }
  films.delete(name); films.set(name, v); // the one looked at last stands last
  for (const [n, old] of films) if (films.size > 8 && old !== v && old !== shown && old !== wanted) { films.delete(n); old.remove(); URL.revokeObjectURL(old.src); }
  if (!calm) v.here ??= bring(v, name);
  v.onended = () => { if (reel) goOn(); else { v.currentTime = 0; void v.play().catch(() => {}); } };
  return v;
}
/** Nobody has touched anything yet: the next tape. */
const goOn = () => { if (reel) select(tapes[(tapes.indexOf(on) + 1) % tapes.length], 'reel'); };
/** From `at` seconds on. Where it may not play by itself, its first picture stands for it, and the next one's comes after a while. */
async function run(v, at, mine) {
  try { await v.here; if (mine !== turn) return; if (Math.abs(v.currentTime - at) > 0.05) v.currentTime = at; if (calm) throw 0; await v.play(); } catch { if (mine === turn && reel && !calm) setTimeout(() => { if (mine === turn) goOn(); }, 6000); }
  if (mine !== turn && v !== wanted) v.pause();
}
/** Another tape: the deck shows its blue for a moment, and then the picture. The same scene through another camera goes on where it was. */
async function show(name, same) {
  const v = film(name), was = shown, mine = ++turn, keeps = same && was !== v && was.readyState > 1 && !tv.classList.contains('blue'), late = new Promise((r) => setTimeout(r, 420)); wanted = v; alone(v); if (v === was && !v.paused) return tv.classList.remove('blue');
  if (keeps) { await Promise.race([v.here, late]); if (mine !== turn) return; const goes = run(v, was.currentTime, mine); if (v.src) await goes; if (mine === turn && v.readyState && Math.abs(v.currentTime - was.currentTime) > 0.12) v.currentTime = was.currentTime; }
  else { tv.classList.add('blue'); was.pause(); const cut = new Promise((r) => setTimeout(r, 160)), starts = run(v, 0, mine); await Promise.race([starts, late]); await cut; } // on a slow line its first picture stands until it runs
  if (mine !== turn) { if (v !== wanted) v.pause(); return; }
  for (const o of films.values()) o.classList.toggle('up', o === v);
  if (was !== v) was.pause(); shown = v; tv.classList.remove('blue');
  // The next one is fetched while this one plays.
  const ahead = rows[rows.findIndex((r) => r.dataset.film === name) + 1]?.dataset.film; if (ahead && !calm) void Promise.resolve(v.here).then(() => { if (mine === turn) film(ahead); });
}

// ---- what is chosen
function select(row, by) {
  if (by !== 'reel' && reel) { reel = false; dress(); }
  if (row !== on) { on?.classList.remove('on'); last = on; on = row; since = performance.now(); row.classList.add('on'); const { film: name, same } = row.dataset; void show(name, !!same && last?.dataset.same === same); dress(); }
  if (by !== 'keys') return; pushed = -1e4; // from here on it is the page that scrolls, not a finger or a wheel
  row.focus({ preventScroll: true });
  // Into the free room between the picture and the foot: the first of a chapter with its heading, as far as both fit.
  const { top, bottom } = row.getBoundingClientRect(), from = tall.matches ? tv.getBoundingClientRect().bottom : 0, low = innerHeight - foot.offsetHeight - 8, first = row.closest('li') === row.closest('ul').firstElementChild;
  let far = 0; if (first) { const head = row === rows[0] ? -scrollY : row.closest('section').getBoundingClientRect().top - from - 24; if (head < -16 || bottom > low) far = head; far += Math.max(0, bottom - far - low); } else if (top < from + 8) far = top - from - 40; else if (bottom > low) far = bottom - from - (low - from) * 0.68;
  scrollBy({ top: far, behavior: calm ? 'auto' : 'smooth' }); // also by nothing: that stops the one still under way
}
const step = (n) => select(rows[Math.max(0, Math.min(rows.length - 1, on ? rows.indexOf(on) + n : 0))], 'keys');
function chapter(n) { const all = [...document.querySelectorAll('section')], i = all.indexOf(on?.closest('section') ?? all[0]); select(all[Math.max(0, Math.min(all.length - 1, i + n))].querySelector('.row'), 'keys'); }

/** The reel has just gone on by itself: whoever presses now meant the one before. */
const meant = () => (performance.now() - since < 350 && reel && last ? last : on);
/** Where nobody goes after all, or somebody comes back out of the browser's cache. */
const stays = () => { leaving = reel = false; root.classList.remove('gone'); document.getElementById('gc-load')?.remove(); void show(on?.dataset.film ?? 'report'); dress(); };
/** The first screen of a game, in the language it will go on in. */
function loading(load, row) {
  const c = load.content.cloneNode(true), put = (sel, id) => { const e = c.querySelector(sel), t = THEIRS[tongue]?.lines?.[id]; if (e && t) e.textContent = t; }; if (tongue === 'en') return c; const steps = [...c.querySelectorAll('.gc-next li')], first = c.querySelector('.gc-stage span');
  put('.gc-name bdi', `name.${row.id.replace(/-/g, '_')}`); put('.gc-long', 'load.long'); for (const [i, k] of ['things', 'place', 'camera', 'picture'].entries()) { const t = say(`load.${k}`); if (steps[i] && t) steps[i].textContent = t; } const tape = say('load.tape'), word = say('load.loading'); if (first && tape) first.textContent = `1/5 ${tape}`; if (word) c.querySelector('.gc-word').textContent = word.toLocaleUpperCase(tongue);
  if (/^(ar|fa|he|ur)\b/.test(tongue)) c.querySelector('#gc-load').dir = 'rtl'; return c;
}
/** Enter, Cross, a click or a tap. */
function act(row, e) {
  const load = row.id && document.getElementById(`load-${row.id}`); if (leaving) return e?.preventDefault();
  if (load && blind()) { // it would only say the same over there
    e?.preventDefault(); const note = document.querySelector('.need'); scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' }); note.focus({ preventScroll: true }); note.animate([{ background: '#f1eee4', color: '#0b0f3c' }, { background: '#111a78', color: '#f1eee4' }], 900);
  } else if (load) { e?.preventDefault(); leaving = true; turn++; shown.pause(); alone(null); root.classList.add('gone'); document.body.append(loading(load, row)); history.replaceState(null, '', `#/${row.id}`); setTimeout(() => { location.href = row.href; }, 50); }
  else if (row.href) { if (!e) row.click(); } // a page elsewhere
  else if (row === on && (shown.paused || !shown.src)) { shown.here ??= bring(shown, shown.dataset.of); void shown.here.then(() => shown.play()).catch(() => {}); }
}
/** A hand on the mouse, and not one that only lies where the last page was left: that chooses nothing. */
let rests = null; const stirs = (e) => { rests ??= [e.clientX, e.clientY]; return rests === true || (Math.hypot(e.clientX - rests[0], e.clientY - rests[1]) > 5 && (rests = true)); };
for (const row of rows) {
  row.addEventListener('click', (e) => { const by = root.dataset.by; if (row !== on && !row.href) return select(row, by === 'keys' || by === 'pad' ? 'keys' : 'hand'); if (e.ctrlKey || e.metaKey || e.shiftKey) return; act(row, e); });
  row.addEventListener('focus', () => { if (row !== on && root.dataset.by === 'keys') select(row, 'keys'); });
  row.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY) && stirs(e)) select(row, 'hand'); });
}
// The picture is the tape that is on. A finger drawn across it winds on to the next one; a tap, and no finger that only stops the menu or rests there, starts it.
let from = null, wound = -1e4;
tv.addEventListener('pointerdown', (e) => { from = e.isPrimary && !e.button ? { x: e.clientX, y: e.clientY } : null; });
tv.addEventListener('pointercancel', () => { from = null; });
tv.addEventListener('pointerup', (e) => {
  if (!from) return; const x = e.clientX - from.x, y = e.clientY - from.y; from = null; if (Math.abs(x) < 40 || Math.abs(x) < Math.abs(y) * 1.4) return;
  wound = performance.now(); reel = false; const row = rows[Math.max(0, Math.min(rows.length - 1, (on ? rows.indexOf(on) : -1) + (x < 0 ? 1 : -1)))]; select(row, 'keys'); row.blur();
});
// Inside 52in1 a touch at the upper edge is for its own bar, which comes down there.
tv.addEventListener('click', (e) => { if (on?.id && performance.now() - wound > 400 && !(parent !== window && root.dataset.by === 'touch' && e.clientY < 90)) act(meant()); });

// ---- the last thing touched decides what the prompts say
/** What the foot of the menu says. A mouse clicks what it sees, and needs no prompt. */
function dress() {
  const by = root.dataset.by, plays = !!on?.id; tv.classList.toggle('plays', plays); go.classList.toggle('off', !plays || by === 'mouse' || blind() || (reel && by === 'touch')); if (!plays) return; // on a phone it would lie on the label it means, until somebody has moved the menu
  const how = on.dataset.verb ? 'watch' : 'play', verb = say(`word.${how}`) || (on.dataset.verb ?? 'Play'); go.href = on.href;
  if (by === 'touch') go.textContent = say(`do.${how}`, { name: on.querySelector('.name').innerText.replace(/\s+/g, ' ') }); else { go.innerHTML = by === 'pad' ? GLYPHS[pads.some((p) => /xbox|xinput|045e/i.test(p.id)) ? 'a' : 'cross'] : GLYPHS.enter; go.append(verb); } // the plate of a phone lies under a thumb, far from the tape it means
}
let pads = [];
/** What is in the hands goes along into a game and back (engine/src/ui/screens.ts, HAND). */
const HAND = 'gecam:hand', NAMES = { pad: 'pad', touch: 'touch', keys: 'kbm', mouse: 'kbm' };
const hand = () => { let was = null; try { was = sessionStorage.getItem(HAND); } catch { /* a page that may keep nothing */ } root.dataset.by = { pad: 'pad', touch: 'touch', kbm: 'keys' }[was] ?? (matchMedia('(pointer:coarse)').matches ? 'touch' : 'keys'); dress(); };
const holds = (by) => { if (by !== 'mouse') rests = null; if (root.dataset.by === by) return; root.dataset.by = by; try { sessionStorage.setItem(HAND, NAMES[by]); } catch { /* then the next page begins as it always does */ } dress(); };
go.addEventListener('click', (e) => { e.preventDefault(); if (on) act(meant()); });
addEventListener('pointerdown', (e) => holds(e.pointerType === 'mouse' ? 'mouse' : 'touch'), true);
addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && stirs(e) && (e.movementX || e.movementY)) holds('mouse'); }, true);
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return; const k = e.code; if (e.target.matches?.('select') && k !== 'Tab') return; /* that one has keys of its own */ if (leaving) { if (k === 'Escape') { e.preventDefault(); stop(); stays(); } return; } if (k === 'Tab') return holds('keys');
  const way = { ArrowDown: 1, KeyS: 1, End: 99, ArrowUp: -1, KeyW: -1, Home: -99 }[k], leaf = { PageDown: 1, ArrowRight: 1, KeyE: 1, PageUp: -1, ArrowLeft: -1, KeyQ: -1 }[k];
  if (way) { e.preventDefault(); holds('keys'); step(way); } else if (leaf) { e.preventDefault(); holds('keys'); if (!e.repeat) chapter(leaf); }
  else if (/^(Enter|NumpadEnter|Space)$/.test(k)) { if (document.activeElement?.matches('.small a, select')) return; e.preventDefault(); holds('keys'); if (!e.repeat) on ? act(meant()) : step(1); }
});

// A finger or a wheel moves the menu, and what passes the middle of it is on: at the top the first line, at the end the last one.
let pushed = -1e4;
addEventListener('wheel', () => { pushed = performance.now(); }, { passive: true });
addEventListener('touchmove', (e) => { const t = e.touches?.[0]; if (from && t && Math.abs(t.clientX - from.x) > Math.abs(t.clientY - from.y)) return; pushed = performance.now(); }, { passive: true }); // drawn across the picture it winds the tape, and moves no menu
const passes = () => {
  if (performance.now() - pushed > 1600) return; pushed = performance.now();
  const from = tall.matches ? tv.getBoundingClientRect().bottom : 0, most = root.scrollHeight - innerHeight, k = Math.max(0, Math.min(1, scrollY / most)), mid = (r) => { const b = r.getBoundingClientRect(); return (b.top + b.bottom) / 2; };
  const line = from + (innerHeight - foot.offsetHeight - from) * (0.3 + 0.36 * k), row = scrollY < 12 ? rows[0] : rows.reduce((a, b) => (Math.abs(mid(b) - line) < Math.abs(mid(a) - line) ? b : a));
  select((root.dataset.by === 'mouse' && document.querySelector('.row:hover')) || (k > 0.995 ? rows.at(-1) : row), 'hand');
};
const under = () => more.classList.toggle('off', scrollY + innerHeight > root.scrollHeight - 12);
addEventListener('scroll', () => { under(); passes(); }, { passive: true }); addEventListener('scrollend', passes, { passive: true });
more.addEventListener('click', () => { chapter(1); on.blur(); });
let wide = innerWidth; addEventListener('resize', () => { under(); if (innerWidth === wide && root.dataset.by === 'touch') return; wide = innerWidth; on?.scrollIntoView({ block: 'nearest' }); }); // a phone's own bars come and go while a finger scrolls

// ---- controllers
let old = null, again = 0;
const look = () => {
  // All of them are one, since some browsers name the same one twice; and only such as have their buttons in the standard places: a racing wheel rests with an axis at its end.
  pads = [...(navigator.getGamepads?.() ?? [])].filter((p) => p?.connected && p.mapping === 'standard');
  const b = (i) => pads.some((p) => p.buttons[i]?.pressed), y = pads.map((p) => p.axes[1] ?? 0).find((v) => Math.abs(v) > 0.6) ?? 0, t = performance.now();
  const now = { down: b(13) || y > 0, up: b(12) || y < 0, right: b(15) || b(5), left: b(14) || b(4), go: b(0) };
  if (!old || t < 900 || !document.hasFocus()) { old = now; return requestAnimationFrame(look); } // held since the page before; or 52in1's own bar has the controller
  if (Object.keys(now).some((k) => now[k] && !old[k])) holds('pad');
  for (const [k, n] of [['down', 1], ['up', -1]]) if (now[k] && (!old[k] || t > again)) { again = t + (old[k] ? 130 : 380); step(n); }
  if (now.right && !old.right) chapter(1); if (now.left && !old.left) chapter(-1);
  if (now.go && !old.go) on ? act(meant()) : step(1);
  old = now; requestAnimationFrame(look);
};
requestAnimationFrame(look);

// ---- the beginning
hand();
const back = rows.find((r) => r.id && `#/${r.id}` === location.hash); // from a game back to where it was chosen
if (back) { select(back, 'keys'); void document.fonts.ready.then(() => { if (on === back && pushed < 0) select(back, 'keys'); }); } /* the letters move it a little when they come */ else void run(film('report'), 0, turn); under();
addEventListener('pageshow', (e) => { if (e.persisted) { hand(); stays(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden) shown.pause(); else if (!calm && !leaving) void shown.play().catch(() => {}); });
/** A browser that has only just been started says no at first. */
const card = async () => { for (let i = 0; navigator.gpu && i < 12; i++) { const a = await navigator.gpu.requestAdapter().catch(() => null); if (a) return a; await new Promise((r) => setTimeout(r, 150)); } return null; };
void card().then((a) => { root.classList.toggle('nogpu', !a); dress(); if (a) return; const u = navigator.userAgent; // tried on Linux with an NVIDIA card: neither of the two is enough alone
  document.querySelector('.need').append(/iPhone|iPad/.test(u) ? ` ${say('need.ios')}` : /Linux/.test(u) && !/Android/.test(u) ? ` ${say('need.linux', { command: '\u2066google-chrome --enable-features=Vulkan --use-angle=vulkan\u2069' })}` : ''); });

// Plays a game by hand: real keys and the mouse, one step after the other. The game stands still in between, so whoever plays can look at the picture and think.
import fs from 'node:fs'; import path from 'node:path';

const NAMED = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', space: 'Space', enter: 'Enter', return: 'Enter', esc: 'Escape', escape: 'Escape', shift: 'ShiftLeft', ctrl: 'ControlLeft', control: 'ControlLeft', alt: 'AltLeft', tab: 'Tab', backspace: 'Backspace' };
const codeOf = (k) => (/^[a-z]$/i.test(k) ? 'Key' + k.toUpperCase() : /^\d$/.test(k) ? 'Digit' + k : NAMED[k.toLowerCase()] ?? (/^(Key|Digit|Arrow|Numpad|F\d)/.test(k) ? k : null));
const MOUSE = { click: 'left', rclick: 'right', mclick: 'middle' };

/** What one can press here, for the first look and for mistakes. */
const table = (s) => s.page.eval(() => {
  const i = gecam.session.input, out = []; for (const n of i.actionNames()) { let k = []; try { k = i.controls(n, 'keys').map((c) => (c.includes(' ') ? c : i.label(c))); } catch { /* nothing on the keyboard */ } if (k.length) out.push([n, k, i.has(n), i.controls(n, 'keys')]); } return out;
});
const say = (rows) => rows.filter(([, , here]) => here).map(([n, k]) => `${k.join(' ')} ${n}`).join(', ');

/** "W 2" / "W+Shift 1.5" / "look 40 -5" / "click" / "wait 3" / the name of an action: what to hold down, and for how long. */
function parse(text, rows, oops) {
  return text.split(/[,\n]/).map((x) => x.trim()).filter(Boolean).map((step) => {
    const [what, ...n] = step.split(/\s+/), num = n.map(Number); if (num.some((x) => !Number.isFinite(x))) oops(`"${step}" was not understood`, 'one step is a key and seconds, with commas between the steps: "W 2, look 40, F, click 0.5, wait 1"');
    if (what === 'look') { if (!num.length) oops(`"${step}" does not say how far`, 'degrees to the right, then up: look 40, look -90, look 0 -20'); return { step, look: [num[0], num[1] ?? 0], seconds: num[2] ?? Math.max(0.2, Math.hypot(num[0], num[1] ?? 0) / 150) }; }
    if (what === 'wait') return { step, seconds: num[0] ?? 1 };
    if (MOUSE[what.toLowerCase()]) return { step, button: MOUSE[what.toLowerCase()], seconds: num[0] ?? 0.1 };
    const keys = [], seconds = num[0] ?? 0.1;
    for (const k of what.split('+')) {
      const row = k.length > 1 ? rows.find(([a]) => a.toLowerCase() === k.toLowerCase()) : null, code = row ? row[3].find((c) => !/ |^Mouse|^Wheel/.test(c)) : codeOf(k);
      if (row && !code) { const m = row[3].find((c) => /^Mouse/.test(c)); if (m) return { step, button: /Right/.test(m) ? 'right' : /Middle/.test(m) ? 'middle' : 'left', seconds }; }
      if (!code) oops(`"${k}" in "${step}" is no key and no action of this game`, `keys by their names (W, 1, Space, Shift, Up, Enter), look, click, rclick, wait, or an action. Here: ${say(rows)}`);
      keys.push(code);
    }
    return { step, keys, seconds };
  });
}

export async function keys(c) {
  const dir = c.gameDir(), text = c.rest.slice(1).join(' '), file = path.join(c.outDir(dir), 'keys.json'), on = !!c.flags.on, was = on && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  if (on && !was) c.oops('there is nothing to go on from yet', 'start without --on: ./gecam keys games/<name> "W 2, wait 1"');
  const seed = was?.seed ?? c.num('seed', 1), after = was?.after ?? c.num('after', 0), set = was?.set ?? c.flags.set; if (was?.set) c.flags.set = was.set;
  const s = await c.stage(dir);
  try {
    // The autopilot plays the beginning, if somebody wants to try a later scene; then it takes its hands off.
    await s.call('begin', after > 0, seed); const rows = await table(s);
    if (!text) { console.log(`Keys here: ${say(rows)}\nPlay: ./gecam keys ${c.rel(dir)} "W 2, look 40, F, click, wait 1"   (key or action and seconds; look: degrees right, then up). It prints what happened and shows a picture for each step.\n--on goes on from where the last call stopped, --after 40 lets the autopilot play the first 40 seconds.`); return; }
    const old = was ? parse(was.steps, rows, c.oops) : [], now = parse(text, rows, c.oops), all = [...old, ...now], list = [], lines = []; if (all.length > 400) c.oops(`${all.length} steps are too many for one run`, 'begin again without --on, from later: --after <seconds>');
    if (after) { await s.call('advance', after, now.length && !old.length ? 1.2 : 0); await s.page.eval(() => { const x = gecam.session; x.bot = null; x.input.bot.clear(); }); }
    const use = rows.find(([n]) => n === 'interact')?.[1][0], hand = use ? `${use}: ` : 'at hand: ';
    let seen = (await s.call('status')).journal.length, st = await s.call('status');
    for (const [i, a] of all.entries()) {
      const fresh = i >= old.length, warm = fresh ? Math.min(a.seconds + 0.02, 1.5) : i === old.length - 1 ? 1.2 : 0; if (st.over) { if (fresh) lines.push(`${String(i - old.length + 1).padStart(3)}  ${a.step.padEnd(16)} not done: the run was over`); continue; }
      for (const k of a.keys ?? []) await s.page.keyDown(k); if (a.button) await s.page.mouseDown(a.button);
      if (a.look) st = await s.page.evalWith({ timeout: 600000 }, async ([yaw, pitch], seconds, warm) => { const n = Math.max(1, Math.round(seconds * 60)), b = gecam.session.input.bot, r = Math.PI / 180 / n; let st; for (let k = 0; k < n; k++) { b.look('look', -yaw * r, pitch * r); st = await gecam.advance(1 / 60, warm > 0 ? 1 : 0); } return st; }, a.look, a.seconds, warm);
      else st = await s.call('advance', a.seconds, warm);
      for (const k of a.keys ?? []) await s.page.keyUp(k); if (a.button) await s.page.mouseUp(a.button);
      const bad = s.problem(); if (bad) throw bad;
      if (!fresh) { seen = st.journal.length; continue; }
      const h = await s.page.eval(() => { const g = gecam.session.run, m = g.made, p = m?.get('player'), v = p?.vehicle, hud = m?.get('ui')?.hud, f = (x) => +x.toFixed(1); return p && { at: [p.position.x, p.position.z].map(f), up: f(p.position.y), h: Math.round(v?.heading ?? p.heading), kmh: v ? Math.round(v.kmh ?? 0) : null, offer: p.atHand ?? null, goal: hud?.aim ?? null, health: p.health < 100 ? Math.round(p.health) : null }; });
      const idle = (a.keys ?? []).filter((k) => !rows.some((r) => r[3].includes(k)));
      lines.push(`${String(i - old.length + 1).padStart(3)}  ${a.step.padEnd(16)} ${st.time.toFixed(1).padStart(6)} s${h ? `  at [${h.at.join(', ')}]${Math.abs(h.up) > 0.3 ? ` ${Math.abs(h.up)} m ${h.up > 0 ? 'up' : 'down'}` : ''} facing ${h.h}${h.kmh !== null ? `, ${h.kmh} km/h` : ''}${h.health !== null ? `, health ${h.health}` : ''}${h.offer ? `  | ${hand}${h.offer}` : ''}` : ''}${idle.length ? `  (${idle.join(', ')} does nothing in this game)` : ''}`);
      for (const [t, w] of st.journal.slice(seen)) lines.push(`       ${typeof t === 'number' ? `${t.toFixed(1).padStart(6)} s` : String(t).padStart(8)}  ${w}`); seen = st.journal.length;
      list.push({ png: await s.photo(), label: String(i - old.length + 1), goal: h?.goal });
    }
    fs.writeFileSync(file, JSON.stringify({ seed, after, set, steps: all.map((a) => a.step).join(', ') }));
    const goal = list.at(-1)?.goal, shown = list.slice(-24), f = path.resolve(c.flags.out ?? path.join(c.outDir(dir), 'keys.png')), { sheet } = await import('./sheet.mjs'); if (shown.length) fs.writeFileSync(f, shown.length === 1 ? shown[0].png : sheet(shown, shown.length > 4 ? 3 : 2, shown.length > 9 ? 480 : 640));
    console.log(lines.join('\n')); if (st.over) console.log(`The run is over: ${st.over.won ? 'won' : 'lost'}${st.over.title ? `, "${st.over.title}"` : ''}${st.over.lines?.length ? ` (${st.over.lines.join(' | ')})` : ''}`); else console.log(`${goal ? `Goal: ${goal}. ` : ''}Go on from here: ./gecam keys ${c.rel(dir)} --on "..."`);
    console.log(`Pictures: ${c.rel(f)}${list.length > 24 ? `   (of the last 24 of ${list.length} steps)` : ''}`);
  } finally { await s.close(); }
}

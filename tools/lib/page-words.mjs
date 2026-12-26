// The words a page shows before its game runs (loading, no WebGPU, a damaged file), in the player's language.
//
//   `<script>(${loader})(${config}, ${pageWords})</script>`     and in the loader:     const { say, lang, dir } = words();     el.textContent = say('Loading');

/**
 * Runs in the page, before every other script but behind the block "game-lines", and uses nothing from this file. `say` gives an English line of the block in the language of
 * the player; whatever is missing or broken stays English. Chooses by the same rules as engine/src/core/tongue.ts, which takes over once the game runs:
 * tests/words-page.test.ts holds the two against each other.
 */
export function pageWords() {
  const own = (o, k) => (o && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined), block = (id) => { try { return JSON.parse(document.getElementById(id).textContent); } catch { return null; } };
  const source = block('game-lines'), all = block('game-translations'), home = own(source, 'language'), code = (k) => { try { return typeof k === 'string' && Intl.getCanonicalLocales(k).length === 1; } catch { return false; } }, has = [code(home) ? home : 'en']; let lang = has[0], saved = null;
  if (all && typeof all === 'object' && !Array.isArray(all)) for (const k of Object.keys(all)) { const l = own(all[k], 'lines'); if (k !== lang && code(k) && l && typeof l === 'object' && !Array.isArray(l)) has.push(k); }
  const asked = new URLSearchParams(location.search).get('lang'), parts = (c) => { try { const l = new Intl.Locale(c).maximize(); return [l.language, l.script]; } catch { return []; } }; try { saved = localStorage.getItem('lang:' + location.pathname); } catch { /* private window */ }
  for (const want of [asked, saved, ...(navigator.languages ?? [])]) { if (!want) continue; const [l, s] = parts(want), hit = has.find((a) => a.toLowerCase() === want.toLowerCase()) ?? has.find((a) => l && parts(a)[0] === l && parts(a)[1] === s) ?? has.find((a) => l && parts(a)[0] === l); if (hit) { lang = hit; break; } }
  if (/^(?:en-XA|zh-XC|ar-XB)$/.test(asked)) lang = asked;
  const table = own(own(all, lang), 'lines'), lines = own(source, 'lines'), ids = lines && typeof lines === 'object' ? Object.keys(lines).filter((id) => typeof lines[id] === 'string') : [], dir = /^(ar|fa|ur|he|ps|sd|ug|yi|ckb|dv)\b/i.test(lang) ? 'rtl' : 'ltr'; document.documentElement.lang = lang;
  /** The test languages, as tongue.ts makes them. */
  const HAN = '的一是不了人我在有他这中大来上国个到说们为子和你地出道也时年得就那要下以生会自着去之过家学对', ARABIC = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي', inside = (t) => {
    if (lang === 'zh-XC') return t.replace(/[\p{L}\p{M}]+/gu, (w) => Array.from({ length: Math.ceil([...w].length / 2) }, (_, k) => HAN[(w.codePointAt(k) * 7 + k) % HAN.length]).join('')).replace(/[,.!?:;]/g, (p) => '，。！？：；'[',.!?:;'.indexOf(p)]).replace(/[ \t]+/g, '');
    if (lang === 'ar-XB') return t.replace(/\p{L}\p{M}*/gu, (c) => ARABIC[c.codePointAt(0) % ARABIC.length]);
    return t.replace(/[aeiou]/gi, (c) => (c + '\u0301').normalize()).replace(/n/gi, (c) => (c + '\u0303').normalize()).replace(/c/g, 'ç');
  }, fake = (t, max) => { // {blanks} stay as they are
    const x = t.split(/(\{[^{}]*\})/).map((p, i) => (i % 2 ? p : inside(p))).join(''), n = [...x.replace(/\{[^{}]*\}/g, '')].length; return lang !== 'en-XA' ? x : max ? `[${x}${'·'.repeat(Math.max(0, max - n - 2))}]` : `[${x} ${'·'.repeat(Math.ceil(n * 0.4))}]`;
  };
  const say = (t) => { const id = ids.find((i) => lines[i] === t), theirs = id === undefined ? undefined : own(table, id); const tags = (x) => x.match(/\{[^{}]*\}/g) ?? []; return typeof theirs === 'string' && theirs && tags(theirs).every((x) => tags(t).includes(x)) ? theirs : id !== undefined && lang === asked && /-X.$/.test(lang) ? fake(t, own(own(source, 'max'), id)) : t; };
  return { say, lang, dir };
}

#!/usr/bin/env node
// The engine's command line. Everything an agent needs to make a game without a human: ./gecam help
import fs from 'node:fs'; import path from 'node:path';
import { nearest as nearestName } from '../engine/src/core/errors.ts'; import { ROOT, kindsOf, loadIndex, search, shown as rel } from './lib/library.mjs'; import { findChrome } from './lib/find-chrome.mjs';
process.env.CHROME_PATH ??= findChrome() ?? '';
if (!process.env.CHROME_PATH) delete process.env.CHROME_PATH;

const argv = process.argv.slice(2), cmd = (argv.shift() ?? 'help').replace(/^(?:-h|--help)$/, 'help'), flags = {}, rest = [];
for (let i = 0; i < argv.length; i++) { const m = /^--([\w-]+)(?:=(.*))?$/.exec(argv[i]); if (!m) { rest.push(argv[i]); continue; } const v = m[2] !== undefined ? m[2] : argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') && !['soft', 'phone', 'fresh', 'types', 'log', 'title', 'on', 'blind', 'offline', 'look', 'failed', 'all'].includes(m[1]) ? argv[++i] : true; flags[m[1]] = ['set', 'tune', 'choose'].includes(m[1]) && flags[m[1]] ? `${flags[m[1]]},${v}` : v; }
class Oops extends Error {}
const oops = (what, fix) => { throw new Oops(`${what}\n  Fix: ${fix}`); };
const num = (n, d) => { if (flags[n] === undefined) return d; const v = +flags[n]; if (!Number.isFinite(v)) oops(`--${n} is "${flags[n]}"`, `give a number: --${n} ${d ?? 5}`); return v; };
const isGame = (p) => fs.existsSync(path.join(p, 'game.ts')) || fs.existsSync(path.join(p, 'game.js')), gameNamed = (n) => [n, path.join('games', n), path.join(ROOT, 'games', n)].map((p) => path.resolve(p)).find(isGame);
const gameDir = () => {
  const n = rest[0]; if (!n) oops(`gecam ${cmd} needs a game`, `./gecam ${cmd} games/<name>`);
  const d = gameNamed(n);
  if (!d) { const have = [path.resolve('games'), path.join(ROOT, 'games')].filter(fs.existsSync).flatMap((g) => fs.readdirSync(g).filter((x) => isGame(path.join(g, x)))); oops(`there is no game in "${n}"`, have.length ? `games here: ${[...new Set(have)].join(', ')}` : 'make one: ./gecam new <name>'); }
  return d;
};
/** "--at 2 4 6" or "--set a=1 b=2": words nobody reads must not pass in silence. */
const oneGame = () => { if (rest.length > 1 && !['help', 'find', 'look', 'keys', 'person'].includes(cmd) && !(cmd === 'translate' && flags.add !== undefined)) oops(`"${rest.slice(1).join(' ')}" was not understood`, Object.keys(flags).length ? 'several values need commas and no spaces: --at 2,4,6   --set scene=house,foes=0' : `one game at a time: ./gecam ${cmd} ${rest[0]}`); };
const outDir = (dir) => { const o = path.join(dir, 'out'); fs.mkdirSync(o, { recursive: true }); return o; };
/** What each command understands: a flag that does nothing must not pass in silence. */
const FLAGS = { help: 'types', find: 'kind max look out', look: 'out seed at facing set kind who from to n code', person: 'id body note again out', check: '', new: 'like', shot: 'at demo title phone size seed set tune choose together out log challenge clip lang captions', film: 'from to every demo title phone size seed set tune choose together out log challenge clip lang captions', play: 'seconds seed log runs pictures set tune choose together out phone size challenge clip lang captions', keys: 'on after seed set tune choose together out size challenge lang', sound: 'from to seed set out', screens: 'phone size set out lang all', translate: 'to add', voices: 'fresh set', build: 'out seconds set model effort harness', speed: 'seconds than out', test: 'set part seconds only failed', hub: 'mode how players scenario kind blind play seed limit out size failed', package: 'model effort harness offline set seconds checker' };
/** What TypeScript finds in the files of a game, each with what it says to explain it. Mistakes in the engine's own files are none of his. When it has not run there is no answer, and that is no "all right". */
async function types(dir, cfg) {
  const { spawnSync } = await import('node:child_process'), r = spawnSync(process.execPath, [path.join(ROOT, 'node_modules/typescript/bin/tsc'), '-p', cfg, '--pretty', 'false'], { encoding: 'utf8', maxBuffer: 1e8 }), out = [], engine = path.join(ROOT, 'engine/src') + path.sep; let mine = false, any = false;
  for (const l of String(r.stdout ?? '').split(/\r?\n/)) {
    const m = /^(.+?)\((\d+,\d+)\): (error TS\d+: .*)$/.exec(l), file = m && path.resolve(m[1]); if (m || /^error TS/.test(l)) { any = true; mine = !file?.startsWith(engine); if (mine) out.push([m ? `${rel(file)}(${m[2]}): ${m[3]}${/TS18046: 's' is of type 'unknown'/.test(m[3]) ? '\n  Fix: s is what build() returns, and TypeScript reads game({ ... }) from top to bottom: write resume, screens, update, show and autopilot below build.' : ''}` : l]); } else if (mine && /^\s+\S/.test(l)) out.at(-1).push(l);
  }
  if (r.status !== 0 && !any) out.push([`TypeScript has not looked at ${rel(dir)}: ${r.error?.message ?? (String(r.stderr ?? '').trim().split('\n').at(-1) || `it ended with ${r.signal ?? r.status}`)}\n  Fix: ./setup, then the same again.`]);
  return out.map(([first, ...more]) => [first, ...more.slice(-2)].join('\n')); // of what explains it the innermost says most
}
/** The same mistake in twenty places is one: the first two of a kind are told whole, of the others only where they are. "file:12: what.\n  Fix: how" */
function alike(bad) {
  const kinds = new Map(); for (const b of bad) { const [first, ...fix] = b.split('\n'), m = /^(\S+?:\d+|\S+\(\d+,\d+\)): (.*)$/.exec(first), k = m ? `${m[2].replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, '""').replace(/[\d.]+/g, '#').replace(/(cannot be told from the source): .*/, '$1')}\n${fix.join('\n').replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, '""').replace(/[\d.]+/g, '#')}` : b; const l = kinds.get(k); if (l) l.push({ b, at: m?.[1] }); else kinds.set(k, [{ b, at: m?.[1] }]); }
  return [...kinds.values()].flatMap((l) => (l.length < 4 ? l.map((x) => x.b) : [l[0].b.split('\n')[0], l[1].b, `  The same ${l.length - 2} more times: ${l.slice(2, 14).map((x, i, all) => { const [f, n] = x.at.split(/[:(]/), last = i ? all[i - 1].at.split(/[:(]/)[0] : ''; return f === last ? parseInt(n, 10) : `${path.basename(f)}:${parseInt(n, 10)}`; }).join(', ')}${l.length > 14 ? ' ...' : ''}`]));
}
/** A slip of the finger, or a thing with the same words in its name: `drawer_open` is no `door_metal_open`. */
function like(items, id, kinds, nearest) {
  if (kinds[0] === 'ambience') { const word = id.replace(/^amb_/, ''), all = Object.values(items).filter((x) => x.kind === 'ambience').map((x) => x.id.replace(/^amb_/, '')).sort(), some = [...new Set([...nearest(word, all).filter((n) => n.startsWith(word.slice(0, 3))), ...word.split('_').flatMap((w) => search(items, w, { kind: 'ambience', max: 3 }).filter((h) => h.whole).map((h) => h.id.replace(/^amb_/, '')))])]; return some.length ? some : all; } // their names all begin the same, and there are few enough to tell them all
  const far = (a, b) => { let row = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; } return row[b.length]; };
  const ids = Object.values(items).filter((x) => !x.hidden && kinds.includes(x.kind)).map((x) => x.id), slips = nearest(id, ids).filter((n) => far(id, n) <= Math.max(1, Math.floor(id.length / 6))), [what] = id.split('_').sort((a, b) => b.length - a.length);
  return [...new Set([...slips, ...kinds.flatMap((kind) => search(items, id.replace(/_/g, ' '), { kind, max: 3 }).filter((h) => h.whole)), ...kinds.flatMap((kind) => search(items, id.split('_')[0], { kind, max: 2 }).filter((h) => h.whole)), ...kinds.flatMap((kind) => search(items, what, { kind, max: 2 }).filter((h) => h.whole))].map((h) => h.id ?? h))];
}
/** --set scene=house,foes=0; numbers with commas belong together: eye=0.1,0.2,0. The same for --tune patience=0.4 and --choose suspects=hard */
const settings = (flag = 'set') => Object.fromEntries(String(flags[flag] ?? '').split(',').filter(Boolean).reduce((all, p) => (all.length && !p.includes('=') && /^\s*[-+.\d]/.test(p) ? all[all.length - 1] += `,${p}` : all.push(p), all), []).map((p) => { const i = p.indexOf('='); return i < 0 ? [p.trim(), 'true'] : [p.slice(0, i).trim(), p.slice(i + 1).trim()]; }));
/** --together 'split-screen versus': the game is played by several, each of them by the autopilot. */
const together = () => { const t = flags.together; if (t === true || (t !== undefined && !String(t).trim())) oops('--together does not say how', "name one of the ways of the game's own `together`: --together 'split-screen versus', or with a number of players: --together 'same-screen co-op 3'"); return t === undefined ? null : String(t); };
/** --size 2100x900: the picture as a player's window of that size shows it. Without it 960 x 720, the 4:3 picture all others can be compared with. */
const size = (said = flags.size) => { if (said === undefined) return {}; const [, w, h] = /^\s*(\d+)x(\d+)\s*$/i.exec(String(said)) ?? []; if (!(w >= 200 && h >= 200 && w <= 4096 && h <= 4096)) oops(`--size is "${said}"`, 'width x height of the window in pixels, 200 to 4096: --size 1600x900, --size 2100x900, --size 390x844 for a phone held upright'); return { width: +w, height: +h, whole: true }; };
/** The test languages are made of a game's own lines and show whether it is ready for others; those it has been translated into lie beside it (lib/translate.mjs). */
const testLanguage = async () => {
  const said = flags.lang; if (said === undefined || ['en-XA', 'zh-XC', 'ar-XB'].includes(said)) return said ?? null;
  // As the page itself takes it from a player's browser: pt is pt-BR where there is no other.
  const d = path.join(gameDir(), 'words'), has = fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort() : [], { Tongue } = await import('../engine/src/core/tongue.ts'), T = new Tongue(); T.start((id) => (id === 'game-translations' ? JSON.stringify(Object.fromEntries(has.map((c) => [c, { lines: {} }]))) : null), String(said), null, []);
  if (!has.includes(T.lang)) oops(`--lang is "${said}"`, `the game has not been translated into that${has.length ? `, but into ${has.join(', ')}` : ', nor into any other language'}: ./gecam translate <game>. Three test languages show whether it is ready to be: --lang en-XA (accents and brackets: a word without them is missing in the list for translators, a bracket that is missing is cut off), zh-XC (Chinese characters without spaces), ar-XB (from right to left).`);
  if (T.lang !== said) console.log(`(--lang ${said}: ${T.lang})`); return (flags.lang = T.lang); // said once, however many windows there are
};
/** --captions off: what is said is not written into the picture, as if the player had switched that off in Settings. */
const captions = () => { if (flags.captions === undefined) return null; if (!['off', 'on', 'large'].includes(flags.captions)) oops(`--captions is "${flags.captions}"`, 'one of the three in Settings: --captions off, on or large'); return flags.captions; };
const stage = async (dir, o = {}) => { const lang = await testLanguage(), { Stage } = await import('./lib/stage.mjs'); const s = await Stage.open(dir, { gpu: flags.soft ? 'swiftshader' : undefined, quality: flags.phone ? 'phone' : undefined, args: settings(), tune: settings('tune'), choose: settings('choose'), together: together(), lang, captions: captions(), ...(o.width ? {} : size()), ...o }); if (s && !s.browser.gpu.hardware) console.log(`(${s.browser.gpu.summary})`); return s; };
/** --challenge battery, --clip "the stairs": where the run begins instead of at the game's own start. A clip is played as the title does it: g.demo is true, and nothing happens to the player. */
const scene = async (s) => {
  const { challenge, clip } = flags; if (challenge === undefined && clip === undefined) return null; const spec = await s.call('spec'), all = Object.keys((challenge !== undefined ? spec.challenges : spec.clips) ?? {}), name = String(challenge ?? clip), what = challenge !== undefined ? 'challenge' : 'clip';
  if (!all.includes(name)) { const { nearest } = await import('../engine/src/core/errors.ts'), [n] = nearest(name, all, 1); oops(`there is no ${what} "${name}" in this game`, all.length ? `${n ? `did you mean "${n}"? ` : ''}It has: ${all.join(', ')}` : `write one first: ./gecam help hub`); }
  if (flags.choose !== undefined) oops(`--choose does nothing in a ${what === 'clip' ? 'scene of the title' : what}`, 'there everybody has the usual game: leave --choose out, or play the game itself');
  if (challenge !== undefined) return { challenge: name }; const { seconds, ...t } = spec.clips[name]; return t;
};
/** How far the clock of a run that has just begun stands already: a clip or a challenge lets some seconds go by unseen (`skip`), and second 2 of it is the one after those. */
const unseen = ({ time }) => (time > 0.05 ? time - 1 / 60 : 0);
/** What the engine says went wrong: of a long journal the middle is left out, but not these. */
const TROUBLE = /no way leads|does not (?:get|do|lie|sit|fit)|\bcannot\b|no room|stays shut|behind the end of|under the floor|^not said|has nothing to/;
const journal = (list, max = 40) => { if (flags.log) max = 1e9; const mid = list.length > max ? list.slice(max >> 1, -(max >> 1)) : [], told = mid.filter(([, w]) => TROUBLE.test(w)).slice(0, 12), l = mid.length ? [...list.slice(0, max >> 1), ['...', `${mid.length - told.length} more: --log shows all of it${told.length ? '; what went wrong among them:' : ''}`], ...told, ...(told.length ? [['...', '']] : []), ...list.slice(-(max >> 1))] : list; return l.map(([t, w]) => `  ${typeof t === 'number' ? t.toFixed(1).padStart(6) + ' s' : t.padStart(8)}  ${w}`).join('\n'); };

/** What the engine noticed about what the game draws itself, and once, that nobody can tell yet how long what is said will take. */
const notes = async (st) => {
  for (const n of st.notes ?? []) console.log(`Note: ${n}`); if (!st.mute) return; const { speaks } = await import('./lib/voices.mjs'), one = st.mute === 1;
  console.log(`(${one ? 'One line that is said here has' : `${st.mute} lines that are said here have`} no voice yet: a murmur stands in, and how long ${one ? 'it takes' : 'they take'} is guessed. ${speaks() ? '' : 'The speech model is missing on this machine: ./setup fetches it once, 570 MB. Then '}./gecam voices ${rest[0]} records ${one ? 'it' : 'them'}.)`);
};
/** How many lines a journal has had, those included that were thrown away, and which have come since it had so many. A long one keeps its first thousand and its last: what went came from between them (`GameRun.log`). */
const told = (st) => st.journal.length + (st.dropped ?? 0), since = (st, had) => st.journal.slice(had < 1000 ? had : Math.max(1000, had - (st.dropped ?? 0)));

const usage = () => `gecam - make games that look like real 1980s and 90s footage

  new <name> [--like walk|shooter|drive|fly|camera]   a new game in games/<name>, ready to run
  find <words>[, <words> ...] [--kind person]         search the library and everything people can do, for several things at once; without words: every id there is
                                                      Kinds: model person vehicle aircraft boat picture material sound ambience music voice backdrop, as plain words say them too (prop, car, plane)
  find somebody greets a friend --kind move           only movements: what one sees, what it needs, and the line of code
  look <id> [<id> ...]                                a picture of library things
  look shake_hands [<movement> ...]                   film strips of movements from two sides, with seconds, what they need, what comes before and after, and the code;
       [--who woman_cardigan,mechanic]                played by these people
  person "<one sentence>" --id trucker_joe            a new person from photographs, for every game: about eleven minutes, more if others are being made. Needs Codex or another image
                                                      generator. Adults only. What makes a good sentence, whose outline he gets, what to do about mistakes: help person
       [--body ranger] [--note "jacket open"] [--again head]   whose build to start from, what else to ask of the pictures, which of them to take anew
  person look <id> [<id> ...]                         somebody of the library before the camera: near, talking, walking, by lamp, from behind, sitting, and close as he speaks
  person back <id>                                    who he was before he was made anew, with --again or another sentence; the same again: the new one
  person dyes <id>                                    which of his clothes a game's dyes take, worked out again after you have corrected it: help person
  look <place> [--seed maple] [--set state=squalid]   the plan of a house, shop or street, as text and picture: rooms, doors, spots, closets, what comes with it
       [--at -12,-60 --facing 20]                     with the coordinates of your game; look <game>: the plans of all its houses
  help <topic> [<topic> ...] [--types]                exact calls of the parts: game together buildings nature roads people vehicles flight boats action camera light sound ui input world hub
                                                      shared-world
  help ui.gauge people.fight                          single calls with all their options
  check <game>                                        types and common mistakes, and what translators would miss, in seconds
  shot <game> --at 2,10,30 [--demo no] [--phone]      pictures at those seconds, as one sheet (--seed 3: the run with that seed; --demo no: nobody plays; --title: the run behind the title screen, g.demo is true;
                                                      --phone: the light of phones, and 30 pictures a second; --out <file> with shot, film and play, when several run at once)
  film <game> --from 5 --to 8 [--every 0.25]          a strip of frames, to judge motion: up to 96, on a sheet for every 24
  ... --size 1600x900                                 with shot, film, play, keys, screens: in a window of that size, filled to its edges. Players have
                                                      all shapes: look at 2100x900 and at 390x844, a phone held upright, as well (without it: 960x720). shot takes several at once: --size 2100x900,390x844
  play <game> [--seconds 900] [--seed 3] [--log]      the autopilot plays; what happened, pictures, problems, speed
  play <game> --runs 10 [--seed 11]                   ten runs without pictures: who wins, how long, and where those stand that do not end
  keys <game> "W 2, look 40, F, click, wait 1"        play it yourself with real keys: what happened and a picture for each step; the game waits in between
       [--on] [--after 40]                            --on goes on from there; --after: the autopilot plays that far first. Without steps: the game's keys
  ... --set scene=house,foes=0                        with shot, film, play, keys, sound, screens, look: g.args.scene, to start in the middle
  ... --tune patience=0.4,pace=2.1                    with shot, film, play, keys: moves the sliders of the dev mode: the game's own (tune in game()), and pace run stamina
                                                      health harm battery moonlight car
  ... --choose suspects=hard                          with shot, film, play, keys: what a player can choose in Settings, This game (choices in game())
  ... --together 'split-screen versus'                with shot, film, play: several play, each by the autopilot; with keys: you are the first of them
      --lang en-XA                                    with shot, film, play, keys, screens: one it has been translated into, or a test language that shows whether it is ready for that: en-XA accents, zh-XC Chinese signs, ar-XB right to left
  ... --captions off                                  with shot, film, play: without the writing of what is said, as a player can switch it off in Settings (or on, or large). For good: captions: false in game()
  ... --challenge last-battery, --clip "the stairs"   with shot, film, play (the first also with keys): begins with this challenge, or with this scene of the title screen
  sound <game> --from 5 --to 20                       what the microphone hears, in words and as a picture, and what was played and nobody hears
  screens <game> --all [--size 1920x1080,390x844]     every page of the menus, every kind of thing a run shows, pause, results, several players: on a television and on a phone held either way, or in these windows.
       [--out screens]                                Few sheets to look at, each picture by itself in a folder, and a list of what is cut off, lies on something else, runs out of its box or cannot be pressed
  screens <game> [--phone] [--lang en-XA]             only title, play, pause and results, on a television and on a phone held upright (--phone: held both ways)
  voices <game>                                       records the spoken lines (build and test do it too)
  translate <game|engine> [--to ja,fr]                a file for each language with the lines that are still English, the rules and the brief, for whoever translates them;
       --add <file> [<file> ...]                      checks what comes back and puts it beside the game, from where every build takes it. The engine's own lines: once for all games
  build <game>                                        one self-contained HTML file
  speed <game> [--than earlier.json]                  how fast the finished file is: seconds to load, pictures a second and how low they fall, what each costs; and how that was before. Takes five minutes,
                                                      and wants the machine for itself
  package <game> --model "Claude Opus 5.6"            PACKAGE/ as 52in1.com takes it: the page and three pictures, read by its own checker (--offline: without comparing it with the games there)
       --effort max --harness "Claude Code"           --checker <file>: read by a newer catalogue-check.mjs than the one that is here
  hub <game> [--failed] [--mode ghost] [--blind]      the finished page in 52in1's harness: every round 52in1 tries before it lets friends play it together, several at once. --failed: only what failed
       [--players 3] [--scenario host-leave]          or could not be judged the last time; --blind: without pictures, for machines without a graphics card; --size 900x700: a smaller page, for a card that is busy
       [--kind moment]
  test <game> [--failed] [--only touch,battery]       builds it and tries it as a player does; each check is told as soon as it is known. --failed: only what was not right the last time; --only: a challenge
                                                      by its name, or page runs touch words challenges head. --seconds 5400 for a game longer than a quarter of an hour
  test                                                the engine itself (--part 2/6: a sixth of its tests; --soft: without a graphics card)

Start with GUIDE.md.`;

const commands = {
  async help() {
    // Several topics at once: what one page has printed, the next one leaves out.
    const said = new Set(), unsaid = (text) => { const own = text.split(/\n(?=(?:\/\*\*[^\n]*\n)?(?:interface|type) )/).filter((b) => !said.has(b)); for (const b of own) said.add(b); return own.join('\n'); };
    const topics = [...rest]; while (topics.length) {
      const topic = topics.shift().replace(/^g\.(?=.)/, '');
const dirs = { challenge: 'hub', challenges: 'hub', clip: 'hub', clips: 'hub', ghosts: 'hub', rounds: 'hub', '52in1': 'hub', online: 'hub', together: 'core/together', players: 'core/together', seats: 'core/together', 'co-op': 'core/together', coop: 'core/together', versus: 'core/together', 'split-screen': 'core/together', 'same-screen': 'core/together', 'shared-world': 'hub/shared-world', shared: 'hub/shared-world', conflict: 'people/conflict', police: 'people/conflict', arrest: 'people/conflict', squad: 'people/conflict', squads: 'people/conflict', fight: 'people/conflict', fighting: 'people/conflict', stalk: 'people/conflict', hunter: 'people/conflict', cam: 'camera', cars: 'vehicles', driving: 'vehicles', traffic: 'vehicles', flight: 'vehicles/flight', aircraft: 'vehicles/flight', flying: 'vehicles/flight', planes: 'vehicles/flight', boats: 'vehicles/boats', boat: 'vehicles/boats', ships: 'vehicles/boats', ship: 'vehicles/boats', sea: 'vehicles/boats', ocean: 'vehicles/boats', waves: 'vehicles/boats', harbour: 'vehicles/boats', harbor: 'vehicles/boats', sailing: 'vehicles/boats', player: 'action', weapons: 'action', fx: 'action', effects: 'action', voices: 'sound', music: 'sound', controls: 'input', dualsense: 'input', props: 'world', sky: 'light', weather: 'light', lamps: 'light', buildings: 'place/buildings', rooms: 'place/buildings', house: 'place/buildings', street: 'place/buildings', nature: 'place/nature', forest: 'place/nature', wilderness: 'place/nature', backdrop: 'place/nature', roads: 'place/roads', track: 'place/roads', airfield: 'place/roads' };
      if (!flags.types && Object.keys(FLAGS).includes(topic) && !['help', 'sound', 'hub'].includes(topic) || (['sound', 'hub'].includes(topic) && rest.length === 1 && flags.command)) { let mine = false; const t = usage().split('\n').filter((l) => { if (/^\S/.test(l)) mine = false; else if (/^ {2}\S/.test(l)) mine = new RegExp(`^ {2}${topic}\\b`).test(l) || (/^ {2}\.\.\. --set/.test(l) && ['shot', 'film', 'play', 'sound', 'keys', 'screens', 'look'].includes(topic)) || (/^ {2}\.\.\. --(?:tune|choose)/.test(l) && ['shot', 'film', 'play', 'keys'].includes(topic)) || (/^ {2}\.\.\. --challenge/.test(l) && ['shot', 'film', 'play', 'keys'].includes(topic)) || (/^ {2}\.\.\. --size/.test(l) && ['shot', 'film', 'play', 'keys', 'screens'].includes(topic)) || (/^ {2}\.\.\. --together/.test(l) && ['shot', 'film', 'play', 'keys'].includes(topic)) || (/^ {2}\.\.\. --captions/.test(l) && ['shot', 'film', 'play'].includes(topic)); return mine && l.trim(); }); console.log(`./gecam\n${t.join('\n')}`); if (topic === 'person') console.log(`\n${fs.readFileSync(path.join(ROOT, 'tools/person/HELP.md'), 'utf8').trim()}`); continue; }
      if (/^(moves?|movements?|motions?|acts?|animations?|anims?|clips? of people|gestures?|poses?)$/.test(topic)) { const { card, MOVES, page, SETS } = await import('./lib/moves.mjs'), sets = []; if (topics[0] === 'missing') { const { MISSING, WHY } = await import('./moves/missing.mjs'); console.log(`What people ask for and nobody here can do yet (${MISSING.length}), by the reason:\n`); for (const [k, why] of Object.entries(WHY)) { const l = MISSING.filter((m) => m.why === k); if (l.length) console.log(`${why[0].toUpperCase()}${why.slice(1)}\n${l.map((m) => `  ${m.what}\n`).join('')}`); } return; } while (topics.length && Object.hasOwn(SETS, topics[0])) sets.push(topics.shift()); /* `help moves house kitchen`: those sets, line by line */ if (sets.length) { console.log(`${page(sets).text.trim()}\n`); continue; } if (topics.length && MOVES[topics[0]]) { while (topics.length && MOVES[topics[0]]) console.log(`${card(topics.shift())}\n`); continue; } const { n, text } = page(); console.log(`${fs.readFileSync(path.join(ROOT, 'engine/src/people/moves/HELP.md'), 'utf8').trim().replace('{n}', n)}\n${text}`); continue; }
      if (/^places?$/.test(topic)) { console.log('g.place has three help pages: ./gecam help buildings (houses, rooms, streets, shops), help nature (forest, wilderness, countryside, shore), help roads (expressway, track, mountain road, airfield). The sea has one with the boats on it: ./gecam help boats.'); continue; }
      if (topic.includes('.')) { const { callOf } = await import('./lib/types.mjs'), [a, b] = topic.split('.'), t = callOf((/^people\/c/.test(dirs[a] ?? '') ? 'people' : dirs[a]) ?? dirs[a + 's'] ?? { game: 'core', g: 'core', pad: 'core', autopilot: 'core', rng: 'core', saved: 'core', engine: 'engine', person: 'people', crowd: 'people', hunt: 'people', vehicle: 'vehicles', car: 'vehicles', plane: 'vehicles/flight', route: 'place/roads', track: 'place/roads', camera: 'camera', weapon: 'action' }[a] ?? a, b, a); if (!t.text) oops(`there is no call "${b}" in ${a}`, t.near ? `did you mean ${t.near}? All of them: ./gecam help ${a}` : `see ./gecam help ${a}`); console.log(t.text + '\n'); continue; }
      const part = dirs[topic] ?? dirs[topic + 's'] ?? (/^(vehicle|sound|camera|light|building|road)$/.test(topic) ? dirs[topic + 's'] ?? { vehicle: 'vehicles' }[topic] : null) ?? { person: 'people', game: 'core', autopilot: 'core' }[topic] ?? topic, f = path.join(ROOT, 'engine/src', part, 'HELP.md');
      if (flags.types) { const { typesOf, typeNamed } = await import('./lib/types.mjs'), all = typesOf(part) || typeNamed(topic), t = unsaid(all); if (!all) oops(`there are no types for "${topic}"`, 'parts: game together buildings nature roads people vehicles flight boats action camera light sound ui input world hub'); if (t) console.log(t); continue; }
      if (!fs.existsSync(f)) { // no part, but perhaps something in one: `help torch`, `help g.end`
        const { mentions } = await import('./lib/types.mjs'), { calls, lines } = mentions(topic), pages = [...new Set([...calls.map((c) => c.page), ...lines.map((l) => l[0])])];
        if (pages.length) { console.log([...calls.slice(0, 3).map((c) => `(${c.page})\n${c.text}`), ...(lines.length ? [`In the help pages:\n${lines.slice(0, 10).map(([p, l]) => `${p}: ${l.length > 260 ? l.slice(0, 258) + '...' : l}`).join('\n')}${lines.length > 10 ? `\n(${lines.length - 10} more lines)` : ''}`] : []), `Whole pages: ${pages.map((p) => `./gecam help ${p}`).join(', ')}`].join('\n\n') + '\n'); continue; }
      }
      if (!fs.existsSync(f)) oops(`there is no help on "${topic}"`, 'parts: game (sequences, autopilot), together (several players), buildings, nature, roads, people, conflict (fights, squads, police work, a hunter), vehicles, flight, boats (and the sea), action (player, weapons, fx), camera, light (sky, weather), sound, ui, input, world (props), hub (with others on 52in1, challenges, scenes of the title), shared-world (several online in one world)');
      console.log(`${fs.readFileSync(f, 'utf8').trim()}\n\n(One call with all its options: ./gecam help ${{ 'place/buildings': 'place.house', 'place/nature': 'place.forest', 'place/roads': 'place.expressway', people: 'people.add', 'people/conflict': 'people.fight', vehicles: 'vehicles.traffic', 'vehicles/flight': 'flight.fail', 'vehicles/boats': 'place.sea', action: 'player.usable', camera: 'cam.film', light: 'sky.change', sound: 'sound.play', ui: 'ui.gauge', input: 'input.rumble', world: 'world.ray', core: 'game.run', 'core/together': 'game.end', hub: 'hub.watch', 'hub/shared-world': 'game.show' }[part] ?? 'ui.gauge'}. Every signature: ./gecam help ${topic} --types. There is no need to read engine/src.)`);
    }
    if (rest.length) return;
    console.log(usage());
  },

  async find() {
    /** --look and --out make film strips of movements. Whoever asks for pictures of things gets none here, and hears where. */
    const pictures = (things, moves = []) => { if (flags.look === undefined && flags.out === undefined) return; const ids = [...moves, ...things.filter((h) => !/^(sound|ambience|music|lines)$/.test(h.it.kind)).map((h) => h.id)].slice(0, 6); console.log(`\nNo picture was made: here --look and --out are for movements (--kind move).${ids.length ? `\n  Fix: ./gecam look ${ids.join(' ')}${typeof flags.out === 'string' ? ` --out ${flags.out}` : ''}` : ''}`); process.exitCode = 1; };
    const { MOVES, row, searchMoves } = await import('./lib/moves.mjs'), kinds = kindsOf(flags.kind), only = kinds.length === 1 && kinds[0] === 'move'; if (only && flags.out !== undefined) flags.look = true;
    const items = loadIndex(), asked = rest.join(' ').split(',').map((q) => q.trim()).filter(Boolean);
    { const known = [...new Set(Object.values(items).filter((i) => !i.hidden).map((i) => i.kind))].sort(), odd = kinds.find((k) => k !== 'move' && !known.includes(k)); if (odd) oops(`there is no kind "${odd}"`, `one or several of these: ${known.join(', ')}, move. For example: ./gecam find bar --kind model,picture`); }
    if (only) { // people only: each with its line of code
      const shows = [], { missing, sorry } = await import('./moves/missing.mjs');
      if (!asked.length) return console.log(`${Object.keys(MOVES).length} movements. All their names: ./gecam help moves; one set with what one sees: ./gecam help moves kitchen. In your own words: ./gecam find somebody opens a door --kind move`);
      for (const q of asked) { const hits = searchMoves(q, num('max', asked.length > 1 ? 4 : 8)); if (asked.length > 1) console.log(`${q}:${hits.length ? '' : '  nothing'}`); if (!hits.length && asked.length < 2) oops(`no movement matches "${q}"`, 'say what one sees, in simple words: ./gecam find drinks from a cup --kind move. All of them: ./gecam help moves. One of your own: g.people.teach, see ./gecam help moves'); const no = missing(q); if (no) console.log(`${sorry(no)}${hits.length ? ' The nearest:' : ''}`); else if (hits.length && hits[0].s < 13) console.log('Nothing is exactly that. The nearest:'); for (const h of hits) console.log(row(h.name)); if (flags.look) shows.push(...hits.slice(0, asked.length > 1 ? 1 : 4).map((h) => h.name)); } if (shows.length) { console.log(''); const { film } = await import('./lib/more.mjs'); await film(shows, { rel, out: flags.out }); }
      return flags.look ? undefined : console.log('\nHow they look: the same with --look (film strips of the best four), or ./gecam look <name> [<name> ...]');
    }
    if (!asked.length && !flags.kind) {
      const by = {}; for (const [id, it] of Object.entries(items)) if (!it.hidden) (by[it.kind] ??= []).push(id);
      for (const [k, l] of Object.entries(by)) console.log(`${k} (${l.length}): ${l.sort().join(' ')}\n`);
      console.log(`move (${Object.keys(MOVES).length}), what people can do: ${Object.keys(MOVES).sort().join(' ')}\n`); return console.log('What one of them is: ./gecam find <words>. How it looks: ./gecam look <id> <id> ...');
    }
    if (asked.length > 1) {
      const all = []; for (const q of asked) { const hits = search(items, q, { kind: flags.kind, max: num('max', 6) }), best = hits.filter((h) => h.whole), acts = flags.kind && !kinds.includes('move') ? [] : searchMoves(q, 2).filter((h) => h.s > 17.5); console.log(`${q}:${hits.length || acts.length ? '' : '  nothing'}`); for (const { name, m } of acts) console.log(`  ${name.padEnd(24)} ${'move'.padEnd(8)} ${m.about.length > 160 ? m.about.slice(0, 158) + '...' : m.about}`); for (const { id, it } of best.length ? best : hits.slice(0, 3)) console.log(`  ${id.padEnd(24)} ${it.kind.padEnd(8)} ${it.about.length > 160 ? it.about.slice(0, 158) + '...' : it.about}`); all.push(...hits.slice(0, 1)); }
      return pictures(all);
    }
    const hits = search(items, asked[0] ?? '', { kind: flags.kind, max: num('max', asked.length ? 24 : 400) }), acts = (flags.kind && !kinds.includes('move')) || !asked.length ? [] : searchMoves(asked[0], 5).filter((h, i, l) => h.s > 17.5 && h.s > l[0].s * 0.7);
    if (acts.length) console.log(`What people can do (pictures: ./gecam look ${acts[0].name}):\n${acts.map((h) => row(h.name, { wide: 26 })).join('\n')}\n${hits.length ? '\nIn the library:' : ''}`); if (acts.length && !hits.length) return pictures([], acts.map((h) => h.name));
    if (!hits.length) oops(`nothing in the library matches "${rest.join(' ')}"${flags.kind ? ` among the kind ${flags.kind}` : ''}`, `${flags.kind && search(items, rest.join(' ')).length ? `of other kinds there is ${search(items, rest.join(' '), { max: 5 }).map((h) => `${h.id} (${h.it.kind})`).join(', ')}. Or ` : ''}${rest.length > 2 ? 'several things at once need commas: ./gecam find tent, radio, truck. Or ' : ''}try fewer or simpler words${flags.kind ? ', or leave out --kind' : ''}. Kinds: ${[...new Set(Object.values(items).filter((i) => !i.hidden).map((i) => i.kind))].join(', ')}`);
    for (const { id, it } of hits) console.log(`${id.padEnd(26)} ${it.kind.padEnd(9)} ${it.about}`);
    const near = hits.filter(({ it }) => it.kind === 'person' && it.files.blobs).map((h) => h.id); if (near.length) console.log(`Made from photographs, so ${near.length > 1 ? 'their faces hold' : 'the face holds'} up near, where the tape is to show ${near.length > 1 ? 'them' : 'it'} (./gecam help camera): ${near.join(' ')}`); pictures(hits);
  },

  async check() {
    const dir = gameDir(), { bundle, entryOf } = await import('./lib/bundle.mjs');
    entryOf(dir); await bundle(dir);
    const cfg = path.join(outDir(dir), 'tsconfig.json');
    fs.writeFileSync(cfg, JSON.stringify({ extends: path.join(ROOT, 'tsconfig.json'), compilerOptions: { paths: { gecam: [path.join(ROOT, 'engine/src/index.ts')], 'gecam/*': [path.join(ROOT, 'engine/src/*')] }, typeRoots: [path.join(ROOT, 'node_modules/@types'), path.join(ROOT, 'node_modules')] }, include: [path.join(dir, '**/*.ts')], exclude: [path.join(dir, 'out')] }));
    const bad = /\.ts$/.test(entryOf(dir)) ? await types(dir, cfg) : [];
    const blind = bad.filter((l) => /TS(18046|2339).*(is of type 'unknown'|on type 'unknown')/.test(l)), dares = /\bchallenges\s*:/.test(fs.readFileSync(entryOf(dir), 'utf8')), more = bad.length > blind.length; if (blind.length && (dares || more)) { for (const l of blind) bad.splice(bad.indexOf(l), 1); bad[more ? 'push' : 'unshift'](`${blind[0].split('(')[0]}: TypeScript does not know what s is in ${blind.length} place${blind.length > 1 ? 's' : ''}, the first: ${blind[0].split('): ')[0].split('(')[1]?.split(',')[0]}.\n  Fix: ${more ? 'mend the other mistakes first: one in the description of the game is enough for that. If it stays, ' : ''}write ${dares ? 'challenges: { ... }' : 'resume, screens, update, show and autopilot'} below build() in game({ ... }): it learns what s is from what build returns.`); }
    // What a thing of the engine has instead of what was asked for: that saves looking it up.
    { const { fieldsOf, SAID } = await import('./lib/types.mjs'), told = new Set(); for (const [i, l] of bad.entries()) { const [, name, type] = /TS(?:2339|2551).*Property '(\w+)' does not exist on type '(?:Readonly<)?(\w+)>?'/.exec(l) ?? [], has = type && !told.has(type) ? fieldsOf(type) : []; if (!has.length) continue; told.add(type); const same = SAID[type]?.[name], near = same && has.includes(same) ? [same] : nearestName(name, has); bad[i] = `${l}\n  Fix: ${near.length ? `did you mean ${near.join(' or ')}? ` : ''}${type} has ${has.slice(0, 40).join(' ')}${has.length > 40 ? ' ...' : ''}. More: ./gecam help ${type} --types`; } }
    const { sources } = await import('./lib/library.mjs'), { nearest } = await import('../engine/src/core/errors.ts'), items = loadIndex(dir);
    const { wrongCalls, wrongCheats, wrongSpec } = await import('./lib/spec.mjs'), tell = (w) => `${rel(w.file)}:${w.line}: ${w.what}.${w.fix ? `\n  Fix: ${w.fix}` : ''}`;
    // Library ids, before any browser starts: a typo here is the most common mistake.
    bad.push(...(await wrongCalls(sources(dir), items, (id, kinds) => like(items, id, kinds, nearest))).map(tell));
    const { doubtsOf, hintOf, wordsOf, wrongWords } = await import('./lib/lines.mjs'), words = await wordsOf(dir), wrong = await wrongSpec(dir, 30, words.texts.filter((t) => /^(?:goal|tell)$/.test(t.kind) && t.parts.some((p) => p.includes('{'))).map((t) => { const text = t.parts.join('...'); return [`${rel(t.file)}:${t.line}: "${text}"`, text.replace(/\{[^{}]*\.\.\.[^{}]*\}/g, '') /* what is put together in braces nobody knows before it runs */]; })); if (wrong) bad.push(...wrong.split(/\n(?=\S)/)); bad.push(...words.texts.filter((t) => t.kind === 'banner' && t.parts.some((p) => /\{\s*[\w.+@-]+\s*\}/.test(p))).map((t) => `${rel(t.file)}:${t.line}: "${t.parts.join('...')}": a banner draws letters, no buttons\n  Fix: g.ui.tell('Hold {crouch} to hide') or g.ui.goal(...) draw the button of whatever the player has in his hands.`), ...(await wrongCheats(sources(dir))).map(tell));
    let hint = ''; if (!bad.length) { hint = [hintOf(words), doubtsOf(words)].filter(Boolean).join('\n'); bad.push(...(await wrongWords(dir, words)).map(tell)); } // the words last: they are the least of it while something else is broken
    const told = alike(bad); if (bad.length) { console.log(`${told.slice(0, 20).join('\n')}${told.length > 20 ? `\n... and ${told.length - 20} more` : ''}${bad.length > 5 ? `\n${bad.length} mistakes.` : ''}`); process.exitCode = 1; } else console.log('No mistakes found.'); if (hint) console.log(`(${hint})`);
  },

  async shot() {
    const dir = gameDir(), at = String(flags.at ?? '3').split(',').map(Number).sort((a, b) => a - b);
    if (at.some((t) => !(t > 0))) oops(`--at is "${flags.at}"`, 'give seconds of game time: --at 2,10,30');
    /** Each of these moments, as far as the run goes: what comes behind the end is part of it, as long as it lasts. */
    const take = async (s, label) => { await s.call('begin', flags.demo !== 'no', flags.seed ? num('seed') : undefined, !!(flags.title || flags.clip), await scene(s)); const list = [], skip = unseen(await s.call('status')); let st, now = 0; for (const t of at) { if (st && now >= t) { list.push(list.at(-1)); continue; } st = await s.call('advance', t - now); now = st.time - skip; list.push({ png: await s.photo(), label: label(+now.toFixed(1)) }); if (st.over && now < t - 0.05) break; } return { list, st, skip }; };
    const tells = async ({ list, st, skip }, f, more = '') => {
      if (list.length < at.length) console.log(`The run ended after ${((st.ended ?? st.time) - skip).toFixed(1)} s (${st.over.won ? 'won' : 'lost'}${st.over.title ? `: "${st.over.title}"` : ''}): no pictures for ${at.slice(list.length).join(', ')} s. --demo no keeps the autopilot out, --seed <n> takes another run.`);
      console.log(`${rel(f)}${more}`); if (st.journal.length) console.log(`${skip ? `(${skip.toFixed(1)} s go by unseen before it begins, and the journal counts them:)\n` : ''}${journal(st.journal, 16)}`); await notes(st);
    };
    const { sheet } = await import('./lib/sheet.mjs'), f = path.resolve(flags.out ?? path.join(outDir(dir), 'shot.png'));
    // --size 2100x900,960x720,390x844: the same moments in several windows, side by side on one sheet.
    if (String(flags.size ?? '').includes(',')) {
      let before = Promise.resolve(); // one window after the other is opened, for only then is it known how much room one of this game takes; they play side by side
      const sizes = String(flags.size).split(',').map((one) => size(one)), rows = await Promise.all(sizes.map(async (o) => { const s = await (before = before.then(() => stage(dir, { seed: num('seed', null), ...o }))); try { return await take(s, (t) => `${o.width} ${o.height} ${t}s`); } finally { await s.close(); } }));
      fs.writeFileSync(f, sheet(at.flatMap((_, i) => rows.map((r) => r.list[i]).filter(Boolean)), sizes.length, 640, null)); return tells(rows.reduce((a, b) => (b.list.length < a.list.length ? b : a)), f, `   (${sizes.map((o) => `${o.width} x ${o.height}`).join(', ')}; what is cut off or overlaps in them: ./gecam screens ${rest[0]} --all --size ${flags.size})`); // it is one run, told once
    }
    const s = await stage(dir, { seed: num('seed', null) });
    try { const r = await take(s, (t) => `${t}s`), { list } = r; fs.writeFileSync(f, list.length === 1 ? list[0].png : sheet(list, list.length > 4 ? 3 : 2, 640, s.size)); await tells(r, f); } finally { await s.close(); }
  },

  async film() {
    const dir = gameDir(), from = num('from', 2), to = num('to', from + 2); if (!(to > from)) oops(`--to ${to} is not after --from ${from}`, 'for example --from 5 --to 8'); if (flags.every !== undefined && !(num('every') >= 1 / 60)) oops(`--every is "${flags.every}"`, 'seconds from one picture to the next, 0.0167 at least: --every 0.25');
    const every = num('every', Math.max(1 / 30, (to - from) / 11)), { STRIP, strips } = await import('./lib/sheet.mjs'), many = Math.floor((to - from) / every + 1e-6) + 1, most = Math.min(many, STRIP * 4);
    const s = await stage(dir);
    try {
      await s.call('begin', flags.demo !== 'no', flags.seed ? num('seed') : undefined, !!(flags.title || flags.clip), await scene(s)); const skip = unseen(await s.call('status')); await s.call('advance', from);
      // Each at its own moment, to the step: rounded one by one, a hundred of them would end a second late.
      const list = [{ png: await s.photo(), label: `${from}s` }], step = (i) => Math.round((from + i * every) * 60) / 60; let st = await s.call('status');
      let over = !!st.over && st.time - skip < from - 0.05; // what comes behind the end is part of it, as long as it lasts
      for (let i = 1; list.length < most && !over; i++) { const t = step(i) - step(i - 1); st = await s.call('advance', t, t); over = !!st.over && st.time - skip < step(i) - 0.05; if (!over) list.push({ png: await s.photo(), label: (st.time - skip).toFixed(2) }); }
      if (over) console.log(`The run ended after ${((st.ended ?? st.time) - skip).toFixed(1)} s (${st.over.won ? 'won' : 'lost'}${st.over.title ? `: "${st.over.title}"` : ''}): nothing to film after that. --demo no keeps the autopilot out, --seed <n> takes another run.`);
      else if (most < many) { const next = +(from + most * every).toFixed(3); console.log(`These are the first ${most} of ${many} pictures: more at once nobody can look at. The others: --from ${next} --to ${to} --every ${+every.toFixed(4)}, or fewer of them with a larger --every.`); }
      // More than one sheet can show at a size at which one still sees something: several, one after the other.
      const { sheet } = await import('./lib/sheet.mjs'), f = path.resolve(flags.out ?? path.join(outDir(dir), 'film.png')), name = (i) => (i ? f.replace(/(\.\w+)?$/, (e) => `-${i + 1}${e}`) : f); let had = 0;
      strips(list.length).forEach((n, i) => { const own = list.slice(had, (had += n)); fs.writeFileSync(name(i), sheet(own, 4, 480, s.size)); console.log(`${rel(name(i))}${list.length > n ? `   (${own[0].label.replace(/s?$/, ' s')} to ${own.at(-1).label.replace(/s?$/, ' s')})` : ''}`); });
      if (!flags.out) for (let i = strips(list.length).length; i < 9; i++) fs.rmSync(name(i), { force: true }); // what is left of a longer film would only confuse
      await notes(st);
    } finally { await s.close(); }
  },

  async play() {
    const dir = gameDir(), max = num('seconds', 900), n = num('pictures', 9), runs = flags.runs === true ? 6 : num('runs', 0), first = num('seed', 1); if (!Number.isInteger(n) || n < 1) oops(`--pictures is "${flags.pictures}"`, 'how many at most, one or more: --pictures 9');
    const s = await stage(dir), t0 = Date.now(), { patience } = await import('./lib/trials.mjs');
    if (flags.runs) {
      // The same game many times, without pictures: for balancing, and to find the run that gets stuck.
      try {
        const rows = [];
        for (let k = 0; k < runs; k++) {
          const i = first + k; await s.call('begin', true, i, !!flags.clip, await scene(s)); let st = await s.call('status'), was, why = null; const stuck = patience(), end = max + unseen(st); do { was = st.time; st = await s.call('advance', Math.min(15, end - was), 0); why = stuck(st); } while (st.time < end - 0.01 && !st.over && st.time > was && !why);
          rows.push({ over: st.over, time: st.ended ?? st.time, why }); console.log(`seed ${String(i).padStart(3)}  ${st.over ? (st.over.won ? 'WON ' : 'LOST') : 'on  '}  ${st.time.toFixed(0).padStart(5)} s  ${st.over?.title ?? ''}${st.over?.score !== undefined ? `  score ${st.over.score}` : ''}  ${(st.over?.lines ?? []).join(' | ')}`); if (!st.over) console.log([...(why ? [`given up: ${why}`] : []), ...st.where].map((l) => `          ${l}`).join('\n')); else if (!st.over.won && !flags.log) console.log(st.journal.filter(([t, w]) => typeof t === 'number' && !/^(sound|says|not said|END) /.test(w)).slice(-4).map(([t, w]) => `          ${t.toFixed(1)} s  ${w}`).join('\n')); if (flags.log) console.log(journal(st.journal));
        }
        const won = rows.filter((r) => r.over?.won), times = rows.filter((r) => r.over).map((r) => r.time).sort((a, b) => a - b);
        const on = rows.filter((r) => !r.over && !r.why).length, held = rows.filter((r) => r.why).length, more = ['challenge', 'clip', 'set', 'choose', 'together', 'tune'].filter((k) => typeof flags[k] === 'string').map((k) => ` --${k} '${flags[k]}'`).join('');
        return console.log(`${won.length} of ${runs} won${on ? `, ${on} still going after ${max} s (more time: --seconds ${max * 2})` : ''}${held ? `, ${held} got nowhere any more` : ''}${times.length ? `, half of them ended within ${times[times.length >> 1].toFixed(0)} s` : ''}   (${((Date.now() - t0) / 1000).toFixed(0)} s to run)\nOne of them in pictures: ./gecam play ${rest[0]}${more} --seed <n>`);
      } finally { await s.close(); }
    }
    try {
      await s.call('begin', true, flags.seed ? num('seed') : undefined, !!flags.clip, await scene(s));
      const list = []; let st = await s.call('status'); const end = max + unseen(st), step = () => Math.max(2, Math.min(st.time < 60 ? 5 : st.time < 240 ? 10 : 15, max / 12));
      const small = () => { const [w, h] = s.size, k = Math.min(1, Math.sqrt((640 * 480) / (w * h))); return s.photo(undefined, Math.round(w * k), Math.round(h * k)); }; if (st.over) list.push({ png: await small(), label: '0s' });
      // A picture is worth most right after something has happened. Talk and noises do not count, they happen all the time.
      let seen = told(st), last = st.time, idle = null; const stuck = patience(), tells = () => since(st, seen).some(([t, w]) => typeof t === 'number' && !/^(sound|says|sees|not said) /.test(w));
      for (let was = -1; st.time < end - 0.01 && !st.over && st.time > was;) {
        // No further than was asked for, and the last picture shows that moment.
        was = st.time; const due = last + step(), blind = Math.min(Math.max(0.5, Math.min(2, due - st.time)), end - st.time - 0.75); if (blind > 0) st = await s.call('advance', blind, 0); const event = tells() && st.time - last > step() / 2; if ((idle = stuck(st))) { st = await s.call('advance', 0.75, 0.7); list.push({ png: await small(), label: `${Math.round(st.time)}s`, t: st.time }); break; } seen = told(st); if (!event && st.time < due - 0.01 && !st.over && st.time > was) continue;
        st = await s.call('advance', Math.min(0.75, end - st.time), 0.7); last = st.time; list.push({ png: await small(), label: `${Math.round(st.time)}s`, t: st.time, event });
      }
      // Evenly over the run, and in each part of it rather one where something happened. The end is always there.
      if (list.length > n) { const end = list.at(-1), keep = new Set([...Array(n)].map((_, i) => { const from = (st.time * i) / n, to = (st.time * (i + 1)) / n, here = list.filter((p) => p.t > from && p.t <= to + 0.01); return i === n - 1 ? end : here.filter((p) => p.event).at(-1) ?? here.at(-1) ?? list.reduce((a, b) => (Math.abs(b.t - to) < Math.abs(a.t - to) ? b : a)); })); list.splice(0, list.length, ...keep); }
      const { sheet } = await import('./lib/sheet.mjs'), f = path.resolve(flags.out ?? path.join(outDir(dir), 'play.png')); fs.writeFileSync(f, sheet(list, 3, 480, s.size));
      // Nobody reads from a log that there is nothing to be seen: the brightest twentieth of the picture's middle tells.
      const { decodePng } = await import('./lib/png.mjs'), black = list.filter((p) => { const q = decodePng(p.png), n = q.data.length / (q.width * q.height), v = []; for (let y = Math.round(q.height * 0.35); y < q.height * 0.8; y += 3) for (let x = Math.round(q.width * 0.06); x < q.width * 0.94; x += 3) { const i = (y * q.width + x) * n; v.push(q.data[i] * 0.3 + q.data[i + 1] * 0.59 + q.data[i + 2] * 0.11); } v.sort((a, b) => a - b); return v[Math.floor(v.length * 0.95)] < 30; });
      const gpu = Object.values(st.timings).reduce((a, b) => a + b, 0), slow = Math.max(gpu, st.cpu) > 12.5, others = (await import('./lib/queue.mjs')).running() - 1;
      if (st.trial) console.log(`Challenge "${st.trial.id}": ${!st.trial.over ? 'still on' : st.trial.over.won === undefined ? 'over' : st.trial.over.won ? 'done' : 'missed'}, ${st.trial.over?.score ?? st.trial.score} of ${st.trial.target} ${st.trial.label}.`);
      console.log(st.over ? `The autopilot ${st.over.won ? 'WON' : 'LOST'} after ${(st.ended ?? st.time).toFixed(0)} s${st.over.title ? ` ("${st.over.title}")` : ''}.${st.time < 0.5 ? ' What ends the run is true from the very start: a list that is still empty, a sequence that never waits?' : ''}` : `${idle ? `Stopped after ${st.time.toFixed(0)} s: ${idle}.` : `Still going after ${st.time.toFixed(0)} s of play: the autopilot neither won nor lost.`}\n${st.where.map((l) => `  ${l}`).join('\n')}`);
      const missing = st.used.filter((id) => s.items[id] && !s.items[id].hidden && !s.packed.has(id)), own = missing.length ? (await import('./lib/library.mjs')).engineOwn() : null, left = missing.filter((id) => !own.has(id)); if (left.length) console.log(`Not packed into game.html: ${left.join(', ')}\n  Fix: write these names as plain strings somewhere in the source, or list them: game({ assets: ['${left[0]}'], ... }).`);
      const { hintOf } = await import('./lib/lines.mjs'); if (hintOf(s.words)) console.log(`(${hintOf(s.words)})`); if (st.unlisted?.length && !s.words.failed) console.log(`Shown, but in no line of the list for translators: ${st.unlisted.slice(0, 8).map((u) => `${JSON.stringify(u.text)}${s.place(u.stack) ? ` (${s.place(u.stack)})` : ''}`).join(', ')}${st.unlisted.length > 8 ? ` and ${st.unlisted.length - 8} more` : ''}\n  Fix: write the words where they are shown, or in a table that is read there; what goes into a blank has to stand in the source as well. ./gecam check ${rest[0]} says what else is missing.`);
      if (black.length > 1 && black.length > list.length * 0.2) console.log(`Black: in ${black.length} of ${list.length} pictures (${black.slice(0, 8).map((p) => p.label).join(', ')}) there is nothing to be seen.\n  Fix: dark is fine, blind is not. Leave something: trunks against the sky (g.sky.moonlight, ${st.moon} now, 20 shows them), a far lamp, a window. Or keep such moments to a few seconds.`);
      if (st.journal.length) console.log(journal(st.journal)); if (st.dropped) console.log(`(${st.dropped} more lines from the middle were thrown away: more than 2000 are too many to keep)`); await notes(st); console.log(`Pictures: ${rel(f)}   (${((Date.now() - t0) / 1000).toFixed(0)} s to run${gpu ? `; one picture takes ${gpu.toFixed(1)} ms of graphics card and ${st.cpu.toFixed(1)} ms of processor${slow ? ', and 16.7 ms are all there is' : ''}${others ? `, while ${others} other game${others > 1 ? 's' : ''} ran on this machine: alone it is less` : ''}` : ''})`);
    } finally { await s.close(); }
  },
};

const run = commands[cmd] ?? (await import('./lib/more.mjs')).commands[cmd];
try {
  if (!run) { const { nearest } = await import('../engine/src/core/errors.ts'); const n = nearest(cmd, Object.keys(FLAGS))[0]; oops(`there is no command "${cmd}"`, n ? `did you mean "${n}"? See: ./gecam help` : 'see: ./gecam help'); }
  const known = [...(FLAGS[cmd] ?? '').split(' ').filter(Boolean), 'soft'], odd = FLAGS[cmd] === undefined || flags.help ? undefined : Object.keys(flags).find((f) => !known.includes(f)); if (odd) oops(`gecam ${cmd} does not know --${odd}`, `it knows ${known.map((f) => '--' + f).join(' ')}. See ./gecam help`);
  if (flags.help) { rest.splice(0, rest.length, cmd); flags.command = true; await commands.help(); process.exit(0); }
  // `hub` and every window of `screens` leave many things in a folder, everybody else one file. Folders on the way there are made: a picture is not lost for want of one.
  if (typeof flags.out === 'string') flags.out = flags.out.replace(/\.(png|jpe?g|webp|gif|bmp)$/i, '.png'); // what is written is a PNG, and its name says so: whoever opens it goes by that
  if (flags.out !== undefined) { const many = cmd === 'hub' || (cmd === 'screens' && (!!flags.all || /,/.test(String(flags.size ?? '')))), name = { build: 'game.html', speed: 'speed.json' }[cmd] ?? `${cmd}.png`, at = flags.out === true ? null : fs.statSync(flags.out, { throwIfNoEntry: false }); if (flags.out === true || (at && at.isDirectory() !== many)) oops(flags.out === true ? '--out does not say where' : `--out ${flags.out} is a ${many ? 'file' : 'folder'}`, many ? `name a folder: --out ${cmd === 'hub' ? 'rounds' : 'pictures'}` : `name the file: --out ${path.join(flags.out === true ? 'pictures' : flags.out, name)}`); fs.mkdirSync(many ? path.resolve(flags.out) : path.dirname(path.resolve(flags.out)), { recursive: true }); }
  oneGame(); await run({ rest, flags, num, gameDir, gameNamed, outDir, stage, size, oops, rel, told, since });
} catch (e) { console.error(e instanceof Oops || !process.env.DEBUG ? e.message : e); process.exitCode = 1; }

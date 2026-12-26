













export const TIMINGS = Object.freeze({
  helloMs: 10_000,
  readyMs: 45_000,

  loadGraceMs: 20_000,
  countdownMs: 3_000,
  graceMs: 5_000,
  hiddenMs: 20_000,
  maxRoundMs: 15 * 60_000,

  againMinMs: 20_000,

  againLastMs: 30_000,

  momentGraceMs: 2_000,

  momentFlashMs: 1_200,
});







const ISSUES = Object.freeze({ perCopy: 20, total: 100, chars: 300 });


export const SLOT_COLORS = Object.freeze(['#e8443a', '#3b82f6', '#22c55e', '#f5b700']);

export const MODES = Object.freeze(['parallel', 'ghost', 'shared-world', 'moments']);


const MODE_ALIASES = Object.freeze({ race: 'ghost', 'co-op': 'shared-world', versus: 'shared-world' });


export function modeOf(word) {
  const w = String(word ?? '').trim().toLowerCase();
  return MODES.includes(w) ? w : (MODE_ALIASES[w] ?? null);
}


export const SELF_REPORTED = Object.freeze(['parallel', 'ghost', 'moments']);








export const seedsRandom = (tag) => ['parallel', 'ghost', 'moments'].includes(String(tag ?? '').trim().toLowerCase());








export const VERBS = Object.freeze([
  'aim', 'balance', 'block', 'build', 'catch', 'climb', 'collect', 'defeat', 'defend', 'destroy',
  'dodge', 'drift', 'escape', 'find', 'fly', 'hide', 'hit', 'jump', 'land', 'park',
  'race', 'reach', 'score', 'shoot', 'sneak', 'solve', 'steer', 'stop', 'survive', 'throw',
]);






export const MOMENTS = Object.freeze({
  least: 5, perRound: 3, shortest: 3, longest: 15, read: 60, id: 24, goal: 60,
  grandfatheredThrough: Date.parse('2026-11-20T20:01:12Z'),
});





export const CHALLENGES = Object.freeze({ short: 150_000, medium: 300_000, long: 600_000 });
export const CHALLENGE_KINDS = Object.freeze(Object.keys(CHALLENGES));

export const KINDS = Object.freeze(['moment', ...CHALLENGE_KINDS]);

const MOMENT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;








export function parseMoments(list) {
  const moments = [];
  const problems = [];
  for (const raw of Array.isArray(list) ? list : list == null ? [] : [list]) {
    const text = String(raw ?? '').trim().replace(/\s+/g, ' ');
    if (!text) continue;
    const [id, verb = '', secondsText = '', ...rest] = text.split(' ');
    const goal = rest.join(' ');
    const wrong = (why) => problems.push(`"${text}": ${why}`);
    if (!MOMENT_ID.test(id) || id.length > MOMENTS.id) {
      wrong(`ID, then VERB, SECONDS and GOAL: the id is lowercase letters, digits and hyphens, at most ${MOMENTS.id} characters`);
      continue;
    }
    if (!VERBS.includes(verb.toLowerCase())) {
      wrong(`${verb ? `"${verb}" is not` : 'the verb is'} one of ${VERBS.join(', ')}`);
      continue;
    }
    const seconds = Number(secondsText);
    if (!/^\d+$/.test(secondsText) || seconds < MOMENTS.shortest || seconds > MOMENTS.read) {
      wrong(`lasts a whole number of seconds, ${MOMENTS.shortest} to ${MOMENTS.longest} (one up to ${MOMENTS.read} is played as a short challenge)`);
      continue;
    }
    if (!goal) {
      wrong('ends with its goal: what clears it');
      continue;
    }
    if (goal.length > MOMENTS.goal) {
      wrong(`its goal is ${goal.length} characters: at most ${MOMENTS.goal}`);
      continue;
    }
    if (moments.some((m) => m.id === id)) {
      wrong(`the id ${id} is given twice`);
      continue;
    }
    moments.push({ id, verb: verb.toLowerCase(), seconds, goal });
  }
  return { moments, problems };
}


export const momentsOf = (game) => parseMoments(game?.moments).moments.filter((m) => m.seconds <= MOMENTS.longest);





export function parseChallenges(list) {
  const challenges = [];
  const problems = [];
  for (const raw of Array.isArray(list) ? list : list == null ? [] : [list]) {
    const text = String(raw ?? '').trim().replace(/\s+/g, ' ');
    if (!text) continue;
    const [id, verb = '', ...rest] = text.split(' ');
    const goal = rest.join(' ');
    const wrong = (why) => problems.push(`"${text}": ${why}`);
    if (!MOMENT_ID.test(id) || id.length > MOMENTS.id) wrong(`ID, then VERB and GOAL: the id is lowercase letters, digits and hyphens, at most ${MOMENTS.id} characters`);
    else if (!VERBS.includes(verb.toLowerCase())) wrong(`${verb ? `"${verb}" is not` : 'the verb is'} one of ${VERBS.join(', ')}`);
    else if (!goal) wrong('ends with its goal: what clears it');
    else if (goal.length > MOMENTS.goal) wrong(`its goal is ${goal.length} characters: at most ${MOMENTS.goal}`);
    else if (challenges.some((c) => c.id === id)) wrong(`the id ${id} is given twice`);
    else challenges.push({ id, verb: verb.toLowerCase(), goal });
  }
  return { challenges, problems };
}






export function challengesOf(game, kind) {
  const own = parseChallenges(game?.[kind]).challenges.map((c) => ({ ...c, seconds: CHALLENGES[kind] / 1000 }));
  if (kind !== 'short') return own;
  const ids = new Set(own.map((c) => c.id));
  return [...own, ...parseMoments(game?.moments).moments.filter((m) => m.seconds > MOMENTS.longest && !ids.has(m.id))];
}




export function hasMoments(game) {
  const build = game?.builds?.[0];
  const added = build?.added ?? game?.added, made = build?.sourceDate ?? game?.sourceDate;
  const by = (date) => Date.parse(date) <= MOMENTS.grandfatheredThrough;
  const minimum = !added || by(added) || by(made) ? MOMENTS.perRound : MOMENTS.least;
  return momentsOf(game).length >= minimum;
}


export const kindsOf = (game) => KINDS.filter((kind) => (kind === 'moment' ? hasMoments(game) : challengesOf(game, kind).length > 0));


export const hasChallenges = (game) => kindsOf(game).length > 0;






export const everyChallenge = (game) => KINDS.flatMap((kind) => (kind === 'moment' ? momentsOf(game) : challengesOf(game, kind)).map((c) => ({ ...c, kind })));


function generator(a) {
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}


export function momentSeed(seed, index) {
  let h = ((seed >>> 0) ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}


export function pickMoments(moments, seed, count = MOMENTS.perRound) {
  const random = generator(seed >>> 0);
  const deck = [...moments];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck.slice(0, count);
}


const QUICK = ['moment', 'short'];







export function pickChallenges(game, seed, kinds = null) {
  const has = kindsOf(game);
  const asked = kinds?.length ? has.filter((kind) => kinds.includes(kind)) : has.filter((kind) => QUICK.includes(kind));
  const from = asked.length || kinds?.length ? asked : has;
  if (!from.length) return [];
  const kind = from[(seed >>> 0) % from.length];
  return kind === 'moment' ? pickMoments(momentsOf(game), seed) : pickMoments(challengesOf(game, kind), seed, 1);
}








export const ONLINE = MODES;
const LOCAL = Object.freeze(['same-screen', 'split-screen', 'hot-seat']);





const ONE_SCREEN = 'couch';

const PLAYS = Object.freeze(['co-op', 'versus', 'other']);

const LOCAL_MOST = 8;
const ONLINE_MOST = 4;


export const isOnline = (mode) => ONLINE.includes(mode?.where);


export const modeWord = (mode) => (mode?.where === 'shared-world' && mode.play ? mode.play : mode?.where ?? null);


export const modeKey = (mode) => (mode?.play ? `${mode.where} ${mode.play}` : mode?.where ?? '');

function makeMode(where, play, seats, extra = {}) {
  const mode = { where, play: play ?? null, seats, ...extra };
  return { ...mode, key: modeKey(mode) };
}








export function parseMultiplayer(text) {
  const modes = [];
  const problems = [];
  for (const raw of String(text ?? '').split(',')) {
    const entry = raw.trim().replace(/\s+/g, ' ');
    if (!entry) continue;
    const words = entry.toLowerCase().split(' ');
    const where = words[0];
    const play = words.length === 3 ? words[1] : null;
    const seats = /^(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(words.at(-1) ?? '');
    const wrong = (why) => problems.push(`"${entry}": ${why}`);
    if (words.length < 2 || words.length > 3) {
      wrong('WHERE, then HOW (not for parallel, ghost or moments), then MIN-MAX players');
      continue;
    }
    if (!ONLINE.includes(where) && !LOCAL.includes(where)) {
      wrong(`${where} is not one of ${[...ONLINE, ...LOCAL].join(', ')}`);
      continue;
    }
    const race = where === 'parallel' || where === 'ghost' || where === 'moments';
    if (race && play !== null) {
      wrong(`${where} is always a race: leave out ${play}`);
      continue;
    }
    if (!race && !PLAYS.includes(play)) {
      wrong(`${where} needs how they play: ${PLAYS.join(', ')}`);
      continue;
    }
    if (!seats) {
      wrong('ends with the players, MIN-MAX');
      continue;
    }
    const low = Number(seats[1]);
    const high = Number(seats[2] ?? seats[1]);
    const most = ONLINE.includes(where) ? ONLINE_MOST : LOCAL_MOST;
    if (low < 1 || high < low || high > most) {
      wrong(`players from 1 to ${most}, MIN-MAX`);
      continue;
    }
    if (LOCAL.includes(where) && high < 2) {
      wrong('on one device it seats 2 or more');
      continue;
    }
    const mode = makeMode(where, play, [low, high], ONLINE.includes(where) ? { seeded: race } : {});
    if (modes.some((m) => m.key === mode.key)) {
      wrong(`${mode.key} is given twice`);
      continue;
    }
    modes.push(mode);
  }
  return { modes, problems };
}


const rangeOf = (text) => {
  const [low, high = low] = (String(text ?? '').match(/\d+/g) || []).map(Number);
  return low ? [low, Math.max(low, high)] : null;
};














export function modesOf(game) {

  const declared = (game?.multiplayer ? parseMultiplayer(game.multiplayer).modes : []).filter((m) => m.where !== 'moments' || hasChallenges(game));
  const online = declared.filter(isOnline);
  const local = declared.filter((m) => !isOnline(m));
  const tags = Array.isArray(game?.tags) ? game.tags : [];
  const tag = String(game?.sessionMode ?? '').trim().toLowerCase();
  const sessionMode = modeOf(tag);

  const onlyMoments = declared.length > 0 && declared.every((m) => m.where === 'moments');
  if ((!online.length || (onlyMoments && sessionMode !== 'moments')) && sessionMode && Number(game?.session) >= 1 && (sessionMode !== 'moments' || hasChallenges(game))) {
    let play = null;
    if (sessionMode === 'shared-world') {
      const coop = tags.includes('co-op');
      const versus = tags.includes('versus');
      play = tag === 'co-op' || tag === 'versus' ? tag : coop !== versus ? (coop ? 'co-op' : 'versus') : null;
    }

    online.unshift(makeMode(sessionMode, play, rangeOf(game.sessionPlayers) ?? [2, 4], { seeded: seedsRandom(tag) }));
  }
  if (!declared.length || onlyMoments) {

    const players = rangeOf(game?.players);
    if (players && players[1] >= 2 && (!sessionMode || sessionMode === 'parallel')) {
      const plays = ['co-op', 'versus'].filter((p) => tags.includes(p));
      for (const play of plays.length ? plays : [null]) local.push(makeMode(ONE_SCREEN, play, players));
    }
  }
  return [...online, ...local];
}


const REAL_CLOCK = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle),
};


export function limitFor(minutes, { maxRoundMs = TIMINGS.maxRoundMs } = {}) {
  const typical = Number(minutes);
  if (!(typical > 0)) return maxRoundMs;
  return Math.min(maxRoundMs, Math.round(typical * 1.5 * 60_000));
}






export function rankResults(results, ids) {
  const timed = [];
  const scored = [];
  const silent = [];
  for (const id of ids) {
    const r = results.get(id);
    if (r && Number.isFinite(r.time)) timed.push([id, r.time]);
    else if (r && Number.isFinite(r.score)) scored.push([id, r.score]);
    else silent.push(id);
  }
  return [...grouped(timed, 1), ...grouped(scored, -1), ...(silent.length ? [silent] : [])];
}


function grouped(list, order) {
  list.sort((a, b) => order * (a[1] - b[1]) || a[0] - b[0]);
  const out = [];
  for (const [id, value] of list) {
    const last = out[out.length - 1];
    if (last && last.value === value) last.ids.push(id);
    else out.push({ value, ids: [id] });
  }
  return out.map((g) => g.ids);
}







export function rankMoment(results, ids) {
  const cleared = [];
  const scored = [];
  const failed = [];
  const silent = [];
  for (const id of ids) {
    const r = results.get(id);
    if (r && r.won === true && Number.isFinite(r.time)) cleared.push([id, r.time]);
    else if (r && Number.isFinite(r.score) && Number.isFinite(r.time)) scored.push([id, r.score, r.time]);
    else if (r && r.won === false && Number.isFinite(r.time)) failed.push([id, r.time]);
    else silent.push(id);
  }

  scored.sort((a, b) => b[1] - a[1] || b[2] - a[2] || a[0] - b[0]);
  const byScore = [];
  for (const [id, score, time] of scored) {
    const last = byScore.at(-1);
    if (last && last.score === score && last.time === time) last.ids.push(id);
    else byScore.push({ score, time, ids: [id] });
  }
  return [...grouped(cleared, 1), ...byScore.map((g) => g.ids), ...grouped(failed, -1), ...(silent.length ? [silent] : [])];
}


function beatenIn(standings) {
  const beaten = new Map();
  let below = standings.reduce((n, group) => n + group.length, 0);
  for (const group of standings) {
    below -= group.length;
    for (const id of group) beaten.set(id, below);
  }
  return beaten;
}







export function rankMoments(played, ids, gone = []) {
  const away = new Set(gone);
  const tally = new Map(ids.map((id) => [id, { cleared: 0, beaten: 0, of: played.length }]));
  for (const moment of played) {
    for (const [id, n] of beatenIn(moment.standings ?? [])) if (tally.has(id)) tally.get(id).beaten += n;
    for (const id of ids) if (moment.results?.[id]?.won === true) tally.get(id).cleared += 1;
  }
  const order = [...ids].sort((a, b) => {
    const x = tally.get(a);
    const y = tally.get(b);
    return y.cleared - x.cleared || y.beaten - x.beaten || Number(away.has(a)) - Number(away.has(b)) || a - b;
  });
  const standings = [];
  let previous = null;
  for (const id of order) {
    const key = `${tally.get(id).cleared}:${tally.get(id).beaten}:${away.has(id)}`;
    if (key === previous) standings.at(-1).push(id);
    else standings.push([id]);
    previous = key;
  }
  return { standings, tally: Object.fromEntries(tally) };
}


export function betterResult(a, b) {
  if (!b) return Boolean(a);
  if (!a) return false;
  const at = Number.isFinite(a.time);
  if (at !== Number.isFinite(b.time)) return at;
  return at ? a.time < b.time : a.score > b.score;
}


const asNumber = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? Number(v) : NaN);


const LABEL = 24;
const oneLine = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u2028\u2029\s]+/g, ' ').trim() : '');
const labelOf = (v) => oneLine(v).slice(0, LABEL).trim();






const challengeResult = (r) => ({
  won: r.won,
  time: r.time,
  ...(Number.isFinite(r.score) ? { score: r.score } : {}),
  ...(Number.isFinite(r.score) && Number.isFinite(r.target) && r.target > 0 ? { target: r.target } : {}),
  ...(typeof r.label === 'string' && r.label ? { label: r.label } : {}),
  ...(r.most === true && r.won === false ? { most: true } : {}),
});








export function resultProblems(result, { early = false } = {}) {
  const [score, target, time] = [result?.score, result?.target, result?.time].map(asNumber);
  const won = typeof result?.won === 'boolean' ? result.won : null;
  if (!Number.isFinite(score)) return ['no score'];
  const problems = [];
  if (score < 0) problems.push(`a score of ${score}: it starts at 0`);
  if (!(target > 0)) problems.push(Number.isFinite(target) ? `a target of ${target}: it is more than 0` : 'no target');
  else {
    const level = Math.abs(score - target) <= target * 1e-6;
    const heldOut = early && score < target && Math.abs(score - time / 1000) <= 1;
    if (won === true && !level && !heldOut) problems.push(`won with ${score} of ${target}: a goal is reached at its target`);
    if (won === false && (level || score > target)) problems.push(`not won with ${score} of ${target}`);
  }
  const { length } = oneLine(result?.label);
  if (!length) problems.push('no label');
  else if (length > LABEL) problems.push(`a label of ${length} characters: at most ${LABEL}`);
  return problems;
}


const reported = (r) =>
  r && typeof r.won === 'boolean' && Number.isFinite(r.time)
    ? challengeResult(r)
    : r && Number.isFinite(r.time) ? { time: r.time } : r && Number.isFinite(r.score) ? { score: r.score } : null;


export const HIGHLIGHTS = Object.freeze({ stats: 6, statName: 16, statText: 16, awards: 3, title: 24, detail: 40 });


export function cleanStats(stats) {
  if (!stats || typeof stats !== 'object' || Array.isArray(stats)) return null;
  const out = {};
  for (const [name, value] of Object.entries(stats).slice(0, HIGHLIGHTS.stats)) {
    const label = String(name).trim().slice(0, HIGHLIGHTS.statName);
    if (!label) continue;
    if (typeof value === 'number' && Number.isFinite(value)) out[label] = value;
    else if (typeof value === 'string' && value.trim()) out[label] = value.trim().slice(0, HIGHLIGHTS.statText);
  }
  return Object.keys(out).length ? out : null;
}





export function cleanAwards(awards, ids, self = null) {
  if (!Array.isArray(awards)) return [];
  const given = new Map();
  const out = [];
  for (const a of awards) {
    const id = self ?? a?.id;
    const title = String(a?.title ?? '').trim().slice(0, HIGHLIGHTS.title);
    if (!title || !ids.includes(id) || (given.get(id) || 0) >= HIGHLIGHTS.awards) continue;
    given.set(id, (given.get(id) || 0) + 1);
    const detail = String(a.detail ?? '').trim().slice(0, HIGHLIGHTS.detail);
    out.push(detail ? { id, title, detail } : { id, title });
  }
  return out;
}






export function checkStandings(standings, presentIds, allIds) {
  if (!Array.isArray(standings)) return { ok: false, problem: 'standings is not an array' };
  const all = new Set(allIds);
  const seen = new Set();
  const groups = [];
  for (const group of standings) {
    const ids = Array.isArray(group) ? group : [group];
    const kept = [];
    for (const id of ids) {
      if (!Number.isInteger(id) || !all.has(id)) return { ok: false, problem: `unknown player id ${JSON.stringify(id)}` };
      if (seen.has(id)) return { ok: false, problem: `player ${id} is placed twice` };
      seen.add(id);
      kept.push(id);
    }
    if (kept.length) groups.push(kept);
  }
  const missing = presentIds.filter((id) => !seen.has(id));
  if (missing.length) return { ok: false, problem: `standings leave out player${missing.length > 1 ? 's' : ''} ${missing.join(', ')}` };
  const absent = allIds.filter((id) => !seen.has(id));
  if (absent.length) groups.push(absent);
  return { ok: true, standings: groups };
}



























export function createRound({
  round,
  players,
  hostKey,
  mode = null,
  seed,
  limitMs,
  clock = REAL_CLOCK,
  deliver,
  onStatus = () => {},
  onEnd = () => {},
  timings = TIMINGS,
  gate = false,
  serverKey = null,
  play = null,
  resume = null,
  moment = null,
  hiddenCallMs = null,
}) {
  mode = modeOf(mode);
  play = PLAYS.includes(play) ? play : null;
  const t = { ...TIMINGS, ...timings };
  const seats = [...players]
    .sort((a, b) => a.slot - b.slot)
    .map((p, id) => ({
      id,
      key: p.key,
      slot: p.slot,
      name: p.name,
      color: SLOT_COLORS[p.slot % SLOT_COLORS.length],
      hello: false,
      ready: false,
      out: null,
      result: null,

      progress: null,
      stats: null,
      awards: [],
      caps: null,
      hidden: null,

      unwatched: false,
      unwatchedTimer: null,

      attempts: 1,
      retrying: false,

      runs: 1,
      best: 1,

      late: 0,
      retryTimer: null,
    }));
  const server = serverKey
    ? { id: seats.length, key: serverKey, slot: null, name: 'Server', color: null, hello: false, ready: false, out: null, result: null, progress: null, stats: null, awards: [], caps: null, hidden: null }
    : null;

  const copies = server ? [...seats, server] : seats;
  const byKey = new Map(copies.map((s) => [s.key, s]));
  const ids = seats.map((s) => s.id);
  const host = server ?? byKey.get(hostKey) ?? seats[0];
  const timers = new Set();
  const issues = [];
  let phase = 'loading';
  let goAt = null;
  let record = null;
  let released = !gate;

  let lastCall = null;
  let lastCallAt = null;

  const later = (ms, fn) => {
    const handle = clock.setTimeout(() => {
      timers.delete(handle);
      fn();
    }, Math.max(0, ms));
    timers.add(handle);
    return handle;
  };
  const cancel = (handle) => {
    if (handle == null) return;
    clock.clearTimeout(handle);
    timers.delete(handle);
  };


  const present = () => seats.filter((s) => !s.out);

  const presentCopies = () => copies.filter((s) => !s.out);
  const selfReported = () => SELF_REPORTED.includes(mode);
  const needsHost = () => !selfReported();
  const send = (seat, msg) => deliver(seat.key, { round, ...msg });




  const meant = (seat) => (seat.inst ? { inst: seat.inst } : {});
  const start = (seat) => send(seat, { type: 'start', at: goAt + (seat.late ?? 0), ...meant(seat) });
  const toPresent = (msg, except = null) => {
    for (const s of presentCopies()) if (s !== except && s.hello) send(s, msg);
  };
  const issue = (seat, problem) => {
    const key = seat?.key ?? null;
    const theirs = issues.filter((i) => i.key === key).length;
    if (theirs > ISSUES.perCopy || issues.length >= ISSUES.total) return;
    issues.push({ key, id: seat?.id ?? null, problem: theirs === ISSUES.perCopy ? 'more problems, not kept' : String(problem).slice(0, ISSUES.chars) });
    status();
  };

  function status() {
    onStatus({
      round,
      phase,
      mode,
      play,
      host: host.id,

      unseen: needsHost() && Boolean(host.unseen),
      goAt,
      gate,
      released,
      lastCallAt,
      players: seats.map((s) => ({
        id: s.id,
        key: s.key,
        slot: s.slot,
        name: s.name,
        color: s.color,
        hello: s.hello,
        ready: s.ready,
        out: s.out,
        result: s.result,
        client: s.caps?.client ?? null,
        attempts: s.attempts,
        runs: s.runs,
        best: s.best,
        retrying: s.retrying,
        late: s.late,

        stats: s.stats,
        awards: s.awards,
        inst: s.inst ?? null,
      })),
      server: server && { id: server.id, key: server.key, hello: server.hello, ready: server.ready, out: server.out, client: server.caps?.client ?? null },
      issues: issues.slice(),
    });
  }





  const leaving = (seat) => ({ type: 'leave', id: seat.id, reason: seat.out === 'cannot-run' ? 'disconnected' : seat.out });

  function welcome(seat) {

    const again = seat.retrying && goAt !== null;
    send(seat, {
      type: 'welcome',
      me: seat.id,
      host: host.id,
      players: seats.map((s) => ({ id: s.id, name: s.name, color: s.color })),
      keys: copies.map((s) => s.key),
      mode,
      play,
      seed: seed >>> 0,
      limitMs: again ? Math.max(0, goAt + limitMs - clock.now() - t.countdownMs) : limitMs,
      ...(again ? { attempt: seat.attempts } : {}),
      ...(mode === 'moments' && moment ? { moment } : {}),
      ...(gate && !again ? { splash: true } : {}),
      ...(seat === server ? { server: true } : {}),
      ...meant(seat),
    });
    for (const s of seats) if (s.out) send(seat, leaving(s));
  }

  function markOut(seat, reason) {
    if (seat.out || phase === 'ended') return;
    seat.out = reason;
    cancel(seat.hidden);
    seat.hidden = null;

    seat.retrying = false;
    cancel(seat.retryTimer);
    toPresent(leaving(seat));

    if (reason === 'not-ready' && seat.hello) send(seat, { type: 'end', reason: 'sat-out' });
  }

  function settle() {
    if (phase === 'ended') return;
    const left = present();

    if (!left.length) return finishVoid(seats.every((s) => s.out === 'left' || s.out === 'kicked') ? 'all-left' : 'no-players');
    if (needsHost() && host.out) {
      return finishVoid(host.out === 'not-ready' ? 'host-not-ready' : 'host-left', phase === 'loading' ? 'void' : 'host-left');
    }
    if (phase === 'loading') {
      if (released && presentCopies().every((s) => s.ready)) begin();
      return;
    }
    if (selfReported() && left.every((s) => s.result && !s.retrying)) return finishResults();
    if (phase !== 'playing' || !left.some((s) => s.result)) return;

    const waited = left.filter((s) => (!s.result || s.retrying) && !s.unwatched);
    if (!waited.length) return timeUp();

    if (lastCall === null && waited.every((s) => s.result)) {
      lastCall = later(t.againLastMs, timeUp);
      lastCallAt = clock.now() + t.againLastMs;
      status();
    }
  }






  function mayAgain(seat) {
    if (mode !== 'parallel' || phase !== 'playing' || lastCall !== null || goAt === null) return false;
    if (!seat || seat.out || !seat.result || seat.retrying) return false;
    if (goAt + limitMs - clock.now() < t.againMinMs) return false;
    return present().some((s) => s !== seat && (!s.result || s.retrying));
  }





  function watchHost() {
    if (needsHost() && host.unseen && phase !== 'loading') host.hidden ??= later(t.hiddenMs, () => finishVoid('host-hidden'));
    else {
      cancel(host.hidden);
      host.hidden = null;
    }
  }


  function look(seat, hidden) {

    if (hidden === Boolean(seat.unseen)) return;
    seat.unseen = hidden;
    if (seat === host) {
      watchHost();
      if (needsHost()) status();
    }
    cancel(seat.unwatchedTimer);
    seat.unwatched = false;
    if (!hidden || hiddenCallMs === null || !selfReported()) return;
    seat.unwatchedTimer = later(hiddenCallMs, () => {
      seat.unwatched = true;
      settle();
    });
  }

  function begin() {
    phase = 'countdown';
    goAt = clock.now() + t.countdownMs;
    watchHost();
    for (const s of presentCopies()) start(s);
    later(t.countdownMs, () => {
      if (phase === 'countdown') {
        phase = 'playing';
        status();
      }
    });
    later(t.countdownMs + limitMs, timeUp);
    status();
  }


  let cut = null;
  function timeUp() {
    if (phase === 'ended' || phase === 'grace') return;
    phase = 'grace';
    toPresent({ type: 'time-up', graceMs: t.graceMs });
    later(t.graceMs, () => {
      if (phase === 'ended') return;
      if (selfReported()) finishResults();
      else finishVoid('no-result');
    });
    status();
  }

  function finishResults() {
    if (mode === 'moments') return finishMoment();

    const results = new Map(
      seats.filter((s) => s.result || (!s.out && Number.isFinite(s.progress))).map((s) => [s.id, s.result ?? { score: s.progress, fallback: true }])
    );

    if (!results.size) return finishVoid('no-result');

    const ranked = rankResults(results, seats.filter((s) => !s.out || s.result).map((s) => s.id));
    const gone = seats.filter((s) => s.out && !s.result).map((s) => s.id);
    const scores = {};
    for (const [id, r] of results) scores[id] = Number.isFinite(r.time) ? r.time : r.score;
    const stats = Object.fromEntries(seats.filter((s) => s.stats).map((s) => [s.id, s.stats]));
    const awards = seats.flatMap((s) => s.awards);
    finishPlayed(gone.length ? [...ranked, gone] : ranked, { scores, results: Object.fromEntries(results), stats, awards });
  }


  function finishMoment() {
    const results = new Map(seats.filter((s) => s.result).map((s) => [s.id, s.result]));
    if (!results.size) return finishVoid('no-result');
    const ranked = rankMoment(results, seats.filter((s) => !s.out || s.result).map((s) => s.id));
    const gone = seats.filter((s) => s.out && !s.result).map((s) => s.id);
    const stats = Object.fromEntries(seats.filter((s) => s.stats).map((s) => [s.id, s.stats]));
    const awards = seats.flatMap((s) => s.awards);
    finishPlayed(gone.length ? [...ranked, gone] : ranked, { results: Object.fromEntries(results), stats, awards });
  }

  function finishPlayed(standings, extra = {}) {
    end({ status: 'played', reason: 'finished', endReason: 'finished', standings, ...extra });
  }

  function finishVoid(reason, endReason = 'void') {
    end({ status: 'void', reason, endReason, standings: null });
  }

  function end(outcome) {
    if (phase === 'ended') return;
    phase = 'ended';
    for (const handle of timers) clock.clearTimeout(handle);
    timers.clear();
    const msg = { type: 'end', reason: outcome.endReason };
    if (outcome.standings) msg.standings = outcome.standings;
    toPresent(msg);
    record = {
      round,
      mode,
      play,
      hostId: host.id,
      ...outcome,
      players: seats.map((s) => ({ id: s.id, key: s.key, slot: s.slot, name: s.name, color: s.color, out: s.out, ...(s.runs > 1 ? { attempts: s.runs, best: s.best } : {}) })),
      issues: issues.slice(),
    };
    status();
    onEnd(record);
  }

  function takeBack(key) {
    const seat = byKey.get(key);
    if (!seat || seat === server || seat.out || phase === 'ended' || phase === 'grace') return false;
    if (!seat.hello) return true;
    if (goAt === null) {
      seat.hello = false;
      seat.ready = false;
      status();
      return true;
    }
    if (!selfReported()) return false;



    if (seat.result && !seat.retrying && !mayAgain(seat)) return false;

    if (seat.result && !seat.retrying) seat.runs += 1;
    seat.attempts += 1;
    seat.retrying = true;
    seat.hello = false;
    seat.ready = false;
    cancel(seat.retryTimer);
    seat.retryTimer = later(t.readyMs, () => giveUpAttempt(seat));
    status();
    return true;
  }

  function receive(key, msg) {
    const seat = byKey.get(key);
    if (!seat || !msg || typeof msg.type !== 'string' || phase === 'ended' || seat.out) return;
    switch (msg.type) {
      case 'hello': {
        if (seat.hello) {



          if (!msg.inst || !seat.inst || msg.inst === seat.inst) {
            seat.inst ??= typeof msg.inst === 'string' ? msg.inst.slice(0, 20) : null;
            return;
          }
          if (!takeBack(key)) {


            if (needsHost() && goAt !== null) leave(key, 'left');
            return;
          }
        }
        seat.hello = true;
        seat.inst = typeof msg.inst === 'string' ? msg.inst.slice(0, 20) : null;

        look(seat, false);
        seat.caps = { v: msg.v, client: msg.client == null ? null : String(msg.client).slice(0, 40), mode: msg.mode ?? null, seats: msg.seats ?? null, card: msg.card === true };
        if (msg.v !== 1) issue(seat, `hello speaks protocol ${JSON.stringify(msg.v)}, not 1`);

        const named = (Array.isArray(msg.mode) ? msg.mode : [msg.mode]).filter((m) => m != null && m !== '');
        const said = named.map(modeOf);
        if (!mode && said[0]) mode = said[0];
        else if (named.length && !said.includes(mode)) issue(seat, `hello says mode ${named.join(', ')}, the round is ${mode}`);
        welcome(seat);
        status();
        return;
      }
      case 'ready':
        if (!seat.hello || seat.ready) return;
        if (seat.retrying) {


          seat.ready = true;
          cancel(seat.retryTimer);
          seat.retryTimer = null;
          seat.late = phase === 'playing' ? clock.now() + t.countdownMs - goAt : 0;
          if (phase === 'playing' || phase === 'countdown') start(seat);
          status();
          return;
        }
        if (phase !== 'loading') return;
        seat.ready = true;
        status();
        return settle();
      case 'again': {

        if (!mayAgain(seat)) return;
        seat.attempts += 1;
        seat.runs += 1;
        seat.retrying = true;
        seat.hello = false;
        seat.ready = false;
        cancel(seat.retryTimer);
        seat.retryTimer = later(t.readyMs, () => giveUpAttempt(seat));
        status();
        return;
      }
      case 'result': {
        if (!selfReported()) return issue(seat, `result is for parallel and ghost; this round is ${mode}`);
        if (phase === 'loading') return issue(seat, 'result before start');
        if (seat.result && !seat.retrying) return;
        if (mode === 'moments') return momentResult(seat, msg);
        const time = asNumber(msg.time);
        const score = asNumber(msg.score);


        const timed = Number.isFinite(time) && time > 0;


        const result = timed ? { time: time + (mode === 'ghost' ? seat.late : 0) } : Number.isFinite(score) ? { score } : null;
        if (Number.isFinite(time) && !timed) issue(seat, `result time must be more than 0, not ${time}`);
        else if (!result) issue(seat, 'result needs a finite time or score');
        if (!result) return;
        if (seat.retrying) {
          seat.retrying = false;
          cancel(seat.retryTimer);
          seat.retryTimer = null;
        }

        if (betterResult(result, seat.result)) {
          seat.result = result;
          seat.best = seat.runs;
          seat.stats = cleanStats(msg.stats);
          seat.awards = cleanAwards(msg.awards, ids, seat.id);
        }
        status();
        return settle();
      }
      case 'finish': {
        if (selfReported()) return issue(seat, `finish is for a shared world; ${mode} games report result`);
        if (seat !== host) return issue(seat, 'finish from a player who is not the host');

        if (phase === 'loading' || phase === 'countdown') return issue(seat, 'finish before start');
        const checked = checkStandings(msg.standings, present().map((s) => s.id), ids);
        if (!checked.ok) return issue(seat, `finish ignored: ${checked.problem}`);
        const scores = msg.scores && typeof msg.scores === 'object' ? msg.scores : undefined;
        const given = msg.stats && typeof msg.stats === 'object' ? msg.stats : {};
        const stats = Object.fromEntries(ids.map((id) => [id, cleanStats(given[id])]).filter(([, v]) => v));
        const awards = cleanAwards(msg.awards, ids);

        const won = typeof msg.won === 'boolean' ? msg.won : seat.caps?.mode === 'co-op' ? false : undefined;
        return finishPlayed(checked.standings, { scores, won, stats, awards });
      }
      case 'error':
        issue(seat, `game error: ${String(msg.message || '').slice(0, 200)}`);
        if (msg.fatal) {
          if (needsHost() && seat === host) return finishVoid('host-error');
          markOut(seat, 'cannot-run');
          status();
          settle();
        }
        return;
      case 'vis':
        return look(seat, msg.hidden === true);
      default:
        return issue(seat, `unknown message type ${JSON.stringify(msg.type)}`);
    }
  }











  function momentResult(seat, msg) {
    if (seat.result) return;

    const won = typeof msg.won === 'boolean' ? msg.won && seat.late < (cut ?? limitMs) : null;
    const score = asNumber(msg.score);
    if (won === null && !Number.isFinite(score)) issue(seat, 'a challenge\'s result says won: true or false, or gives a score');
    const given = asNumber(msg.time);
    const time = (Number.isFinite(given) ? given : goAt === null ? 0 : clock.now() - goAt - seat.late) + (won ? seat.late : 0);


    const held = cut !== null && won === true && time >= cut - 100;
    seat.result = challengeResult({
      won: won === true && !held,
      time: Math.round(Math.min(Math.max(0, held ? cut : time), limitMs)),
      score: held ? Math.min(score + seat.late / 1000, cut / 1000) : score,
      target: asNumber(msg.target),
      label: labelOf(msg.label),
      most: won === null && Number.isFinite(score),
    });
    seat.retrying = false;
    cancel(seat.retryTimer);
    seat.retryTimer = null;
    seat.stats = cleanStats(msg.stats);
    seat.awards = cleanAwards(msg.awards, ids, seat.id);
    status();
    return settle();
  }


  function giveUpAttempt(seat) {
    seat.retryTimer = null;
    if (!seat.retrying || seat.ready) return;
    seat.retrying = false;
    if (!seat.result) markOut(seat, 'not-ready');
    status();
    settle();
  }

  function leave(key, reason = 'left') {
    const seat = byKey.get(key);
    if (!seat || seat.out || phase === 'ended') return;
    markOut(seat, reason);
    status();
    settle();
  }

  const sitOut = (test) => () => {
    if (phase !== 'loading') return;
    for (const s of copies) if (test(s) && !s.out) markOut(s, 'not-ready');
    status();
    settle();
  };

  function startRound() {


    if (!gate) {
      later(t.helloMs, sitOut((s) => !s.hello));
      later(t.readyMs, sitOut((s) => !s.ready));
    }
    status();
  }


  function release() {
    if (released || phase !== 'loading') return;
    released = true;
    later(t.loadGraceMs, sitOut((s) => !s.ready));
    status();
    settle();
  }












  function resumeRound(r) {
    for (const row of Array.isArray(r.players) ? r.players : []) {
      const seat = byKey.get(row?.key);
      if (!seat || seat === server) continue;
      seat.hello = row.hello === true;
      seat.inst = typeof row.inst === 'string' ? row.inst.slice(0, 20) : null;
      seat.ready = row.ready === true;
      seat.out = typeof row.out === 'string' ? row.out : null;
      seat.result = reported(row.result);
      seat.progress = Number.isFinite(row.progress) ? row.progress : null;
      seat.stats = cleanStats(row.stats);
      seat.awards = cleanAwards(row.awards, ids, seat.id);
      seat.attempts = Number.isInteger(row.attempts) && row.attempts > 1 ? row.attempts : 1;

      seat.runs = Number.isInteger(row.runs) && row.runs >= 1 && row.runs <= seat.attempts ? row.runs : seat.attempts;
      seat.best = Number.isInteger(row.best) && row.best >= 1 && row.best <= seat.runs ? row.best : 1;
      seat.late = Number.isFinite(row.late) && row.late > 0 ? row.late : 0;
      seat.retrying = row.retrying === true && !seat.out;
    }
    const now = clock.now();
    phase = ['countdown', 'playing', 'grace'].includes(r.phase) && Number.isFinite(r.goAt) ? r.phase : 'loading';
    goAt = phase === 'loading' ? null : r.goAt;
    released = phase !== 'loading' || r.released === true || !gate;
    if (phase === 'countdown' && goAt <= now) phase = 'playing';


    for (const k of Array.isArray(r.gone) ? r.gone : []) {
      const seat = byKey.get(k);
      if (seat && !seat.out) {
        seat.out = 'left';
        seat.retrying = false;
      }
    }
    for (const seat of copies) if (seat.hello && !seat.out) welcome(seat);
    if (phase === 'countdown' || phase === 'playing') {
      for (const seat of present()) if (seat.hello && seat.ready) start(seat);
      if (phase === 'countdown') {
        later(goAt - now, () => {
          if (phase === 'countdown') {
            phase = 'playing';
            status();
          }
        });
      }
      later(goAt + limitMs - now, timeUp);
      if (Number.isFinite(r.lastCallAt)) {
        lastCallAt = r.lastCallAt;
        lastCall = later(lastCallAt - now, timeUp);
      }
    } else if (phase === 'grace') {
      later(t.graceMs, () => {
        if (phase === 'ended') return;
        if (selfReported()) finishResults();
        else finishVoid('no-result');
      });
    } else if (released) {
      later(t.loadGraceMs, sitOut((s) => !s.ready));
    }
    for (const seat of seats) if (seat.retrying && !seat.ready) seat.retryTimer = later(t.readyMs, () => giveUpAttempt(seat));
    status();
    settle();
  }

  if (resume) resumeRound(resume);
  else startRound();

  return {
    receive,
    leave,
    release,

    timeUp() {
      if (phase === 'countdown' && clock.now() < goAt) return finishVoid('skipped');
      if (phase !== 'countdown' && phase !== 'playing') return;
      cut = clock.now() - goAt;
      timeUp();
    },











    rejoin(key) {
      return takeBack(key);
    },

    progress(id, score) {
      const seat = seats[id];
      if (seat && !seat.out && !seat.result && Number.isFinite(score) && phase !== 'ended') seat.progress = score;
    },

    abort(reason = 'skipped') {
      finishVoid(reason, reason === 'session-ended' ? 'session-ended' : 'void');
    },

    stop() {
      if (phase === 'ended') return;
      phase = 'ended';
      for (const handle of timers) clock.clearTimeout(handle);
      timers.clear();
      for (const s of copies) s.retryTimer = null;
    },
    get phase() {
      return phase;
    },
    get released() {
      return released;
    },
    get record() {
      return record;
    },
    get mode() {
      return mode;
    },
    get play() {
      return play;
    },
    seats: () => seats.map((s) => ({ ...s, hidden: undefined, retryTimer: undefined, unwatchedTimer: undefined })),

    mayAgain: (key) => mayAgain(byKey.get(key)),
  };
}




function cleanMomentResults(results, ids) {
  const out = {};
  for (const id of ids) {
    const r = results?.[id];
    if (r && typeof r.won === 'boolean' && Number.isFinite(r.time)) out[id] = challengeResult({ ...r, score: asNumber(r.score), target: asNumber(r.target), label: labelOf(r.label) });
  }
  return out;
}


function cleanGroups(standings, ids) {
  if (!Array.isArray(standings)) return null;
  const seen = new Set();
  const out = [];
  for (const group of standings) {
    if (!Array.isArray(group)) return null;
    const kept = group.filter((id) => ids.includes(id) && !seen.has(id));
    for (const id of kept) seen.add(id);
    if (kept.length) out.push(kept);
  }
  return out;
}
























export function createMoments({
  round,
  players,
  hostKey,
  seed,
  moments,
  clock = REAL_CLOCK,
  deliver,
  onStatus = () => {},
  onEnd = () => {},
  timings = TIMINGS,
  gate = true,
  resume = null,
}) {
  const t = { ...TIMINGS, ...timings };
  const stepTimings = { ...t, graceMs: t.momentGraceMs };
  const order = [...players].sort((a, b) => a.slot - b.slot);
  const ids = order.map((_, id) => id);
  const hostId = Math.max(0, order.findIndex((p) => p.key === hostKey));
  const list = moments.map(({ id, verb, seconds, goal }) => ({ id, verb, seconds, goal }));

  const gone = new Map();

  const done = [];

  const pastIssues = [];
  let step = 0;
  let current = null;
  let currentStatus = null;
  let ended = false;
  let record = null;
  let releaseAt = null;
  let releaseTimer = null;

  let last = false;

  let aborted = null;

  function clearRelease() {
    if (releaseTimer != null) clock.clearTimeout(releaseTimer);
    releaseTimer = null;
  }

  function status() {
    const s = currentStatus;
    if (!s) return;
    onStatus({
      ...s,
      mode: 'moments',
      phase: ended ? 'ended' : s.phase,
      host: hostId,
      step,
      steps: list.length,
      moments: list,

      played: done.map(({ id, status: st, reason, standings, results, awards }) => ({ id, status: st, reason, standings, results, awards })),
      releaseAt: step > 0 ? releaseAt : null,
      last,
      issues: ended ? pastIssues.slice() : [...pastIssues, ...s.issues],
    });
  }

  function start(index, from = null) {
    step = index;
    currentStatus = null;
    clearRelease();
    releaseAt = index > 0 ? (from && Number.isFinite(from.releaseAt) ? from.releaseAt : clock.now() + t.momentFlashMs) : null;
    const m = list[index];
    const handle = createRound({
      round,
      players: order,
      hostKey,
      mode: 'moments',
      moment: m.id,
      seed: momentSeed(seed, index),
      limitMs: m.seconds * 1000,
      clock,
      timings: stepTimings,
      gate: true,
      resume: from,
      deliver: (key, msg) => deliver(key, { ...msg, step: index }),
      onStatus: (s) => {
        if (index !== step || ended) return;
        currentStatus = s;
        status();
      },
      onEnd: (r) => {
        if (index === step && !ended) momentEnded(r);
      },
    });

    if (index !== step || ended) return;
    current = handle;
    if (!from) for (const [key, reason] of gone) if (index === step && !ended) handle.leave(key, reason);
    if (index !== step || ended) return;
    if (index > 0 || !gate) {
      releaseTimer = clock.setTimeout(() => {
        releaseTimer = null;
        if (current === handle && !ended) handle.release();
      }, Math.max(0, (releaseAt ?? clock.now()) - clock.now()));
    }
    status();
  }

  function momentEnded(r) {
    const m = list[step];
    for (const p of r.players ?? []) if (p.out && p.out !== 'not-ready' && !gone.has(p.key)) gone.set(p.key, p.out);
    done.push({ ...m, status: r.status, reason: r.reason, standings: r.standings ?? null, results: r.results ?? {}, awards: r.awards ?? [] });
    pastIssues.push(...(r.issues ?? []).map((i) => ({ ...i, step })));
    if (aborted) return finish();
    const here = order.some((p) => !gone.has(p.key));
    if (last || !here || step + 1 >= list.length) return finish();
    start(step + 1);
  }

  function finish() {
    if (ended) return;
    ended = true;
    clearRelease();
    const played = done.filter((d) => d.status === 'played' && d.standings);
    const goneIds = order.flatMap((p, id) => (gone.has(p.key) ? [id] : []));
    let outcome;
    if (aborted || !played.length) {
      outcome = { status: 'void', reason: aborted ?? done.at(-1)?.reason ?? 'no-result', endReason: aborted === 'session-ended' ? 'session-ended' : 'void', standings: null };
    } else {
      const { standings, tally } = rankMoments(played, ids, goneIds);

      const awards = [];
      const given = new Map();
      for (const a of played.flatMap((d) => d.awards ?? [])) {
        if ((given.get(a.id) || 0) >= HIGHLIGHTS.awards) continue;
        given.set(a.id, (given.get(a.id) || 0) + 1);
        awards.push(a);
      }
      outcome = {
        status: 'played',
        reason: 'finished',
        endReason: 'finished',
        standings,
        results: tally,
        scores: Object.fromEntries(ids.map((id) => [id, tally[id].cleared])),
        awards,
      };
    }
    record = {
      round,
      mode: 'moments',
      play: null,
      hostId,
      ...outcome,
      moments: done.map(({ id, verb, seconds, goal, status: st, results }) => ({ id, verb, seconds, goal, status: st, results })),
      players: order.map((p, id) => ({ id, key: p.key, slot: p.slot, name: p.name, color: SLOT_COLORS[p.slot % SLOT_COLORS.length], out: gone.get(p.key) ?? null })),
      issues: pastIssues.slice(),
    };
    status();
    onEnd(record);
  }


  function dropLoading() {
    pastIssues.push(...(currentStatus?.issues ?? []).map((i) => ({ ...i, step })));
    current?.stop();
  }


  function resumeMoments(r) {
    for (const p of Array.isArray(r.players) ? r.players : []) if (typeof p?.out === 'string' && p.out !== 'not-ready') gone.set(p.key, p.out);
    for (const k of Array.isArray(r.gone) ? r.gone : []) gone.set(k, 'left');
    for (const d of Array.isArray(r.played) ? r.played : []) {
      const m = list.find((x) => x.id === d?.id);
      if (!m || done.length >= list.length) continue;
      const standings = cleanGroups(d.standings, ids);
      done.push({ ...m, status: d.status === 'played' && standings ? 'played' : 'void', reason: String(d.reason ?? ''), standings, results: cleanMomentResults(d.results, ids), awards: cleanAwards(d.awards, ids) });
    }
    last = r.last === true;
    const at = Number.isInteger(r.step) && r.step >= done.length && r.step < list.length ? r.step : done.length;
    if (at >= list.length) return finish();
    start(at, { ...r, gone: Array.isArray(r.gone) ? r.gone : [] });
  }

  if (!list.length) {
    aborted = 'no-moments';
    finish();
  } else if (resume) resumeMoments(resume);
  else start(0);

  return {
    receive(key, msg) {
      if (ended || !current) return;

      if (msg && msg.step !== undefined && msg.step !== step) return;
      current.receive(key, msg);
    },
    leave(key, reason = 'left') {
      if (ended) return;
      if (reason !== 'not-ready') gone.set(key, reason);
      current?.leave(key, reason);
    },

    release() {
      if (!ended && step === 0) current?.release();
    },

    timeUpMoment() {
      if (!ended && current && (current.phase === 'countdown' || current.phase === 'playing')) current.timeUp();
    },

    timeUp() {
      if (ended || !current) return;
      const p = current.phase;
      if (p === 'countdown' || p === 'playing') {
        last = true;
        status();
        current.timeUp();
      } else if (p === 'grace') {

        last = true;
        status();
      } else if (p === 'loading' && step > 0) {
        dropLoading();
        finish();
      }
    },
    rejoin(key) {
      return !ended && current ? current.rejoin(key) : false;
    },
    progress(id, score) {
      if (!ended) current?.progress(id, score);
    },
    abort(reason = 'skipped') {
      if (ended) return;
      aborted = reason;

      if (current && current.phase !== 'ended') current.abort(reason);
      if (!ended) finish();
    },
    stop() {
      if (ended) return;
      ended = true;
      clearRelease();
      current?.stop();
    },
    get phase() {
      return ended ? 'ended' : (current?.phase ?? 'loading');
    },
    get released() {
      return step > 0 || Boolean(current?.released);
    },
    get record() {
      return record;
    },
    get mode() {
      return 'moments';
    },
    get play() {
      return null;
    },

    get step() {
      return step;
    },
    seats: () => current?.seats() ?? [],
    mayAgain: () => false,
  };
}

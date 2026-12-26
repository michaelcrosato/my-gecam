





























export const SMOOTH = Object.freeze({
  still: 0.15,
  jumps: 1,

  behindMs: 250,
  apartMs: 500,

  fps: 20,

  movedMs: 1_000,
  frames: 30,
});


const GAP_MS = 250;

const KEEP_MS = 20_000;

const LAGS = Object.freeze({ from: -1_000, to: 1_500, coarse: 50, fine: 5 });

const between = (ax, ay, az, bx, by, bz) => Math.hypot(ax - bx, ay - by, az - bz);

function quantile(list, q) {
  if (!list.length) return 0;
  const sorted = [...list].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}


function follow(track) {
  let i = 0;
  return (t, out) => {
    const last = track.length - 1;
    if (last < 1 || t < track[0][0] || t > track[last][0]) return false;
    i = Math.min(i, last - 1);
    while (i > 0 && track[i][0] > t) i--;
    while (i < last - 1 && track[i + 1][0] < t) i++;
    const [a, b] = [track[i], track[i + 1]];
    const span = b[0] - a[0];
    if (span > GAP_MS) return false;
    const k = span > 0 ? (t - a[0]) / span : 0;
    for (let n = 0; n < 3; n++) out[n] = a[n + 1] + (b[n + 1] - a[n + 1]) * k;
    return true;
  };
}


function paceOf(own) {
  const at = follow(own);
  const [a, b] = [[0, 0, 0], [0, 0, 0]];
  const speeds = [];
  for (let t = (own[0]?.[0] ?? 0) + 100; t <= (own.at(-1)?.[0] ?? -1); t += 50) {
    if (at(t - 100, a) && at(t, b)) speeds.push(between(...a, ...b) / 100);
  }
  const top = quantile(speeds.filter((s) => s > 0), 0.9);
  return { top, movedMs: top > 0 ? speeds.filter((s) => s >= top * 0.2).length * 50 : 0 };
}


function lagOf(own, shown, top) {
  const at = follow(own);
  const p = [0, 0, 0];

  const most = top * 1_000;
  let best = { lag: null, cost: Infinity };
  const look = (from, to, step) => {
    for (let lag = from; lag <= to; lag += step) {
      let sum = 0;
      let n = 0;
      for (const s of shown) {
        if (!at(s[0] - lag, p)) continue;
        sum += Math.min(most, between(s[1], s[2], s[3], ...p));
        n++;
      }

      const cost = n >= shown.length * 0.6 ? (sum / n) * (1 + Math.abs(lag) / 5_000) : Infinity;
      if (cost < best.cost) best = { lag, cost };
    }
  };
  look(LAGS.from, LAGS.to, LAGS.coarse);
  if (best.lag !== null) look(best.lag - LAGS.coarse, best.lag + LAGS.coarse, LAGS.fine);
  return best.lag;
}


export function compare(own, shown) {
  const { top, movedMs } = paceOf(own);
  const seen = shown.length;
  if (movedMs < SMOOTH.movedMs || seen < SMOOTH.frames) return { judged: false, movedMs, seen };
  const lag = lagOf(own, shown, top);
  if (lag === null) return { judged: false, movedMs, seen };
  const at = follow(own);
  const [p, q] = [[0, 0, 0], [0, 0, 0]];


  const off = [[], [], []];
  for (const s of shown) if (at(s[0] - lag, p)) for (let n = 0; n < 3; n++) off[n].push(s[n + 1] - p[n]);
  const steady = off.map((list) => quantile(list, 0.5));
  const apart = quantile(off[0].map((_, i) => between(off[0][i], off[1][i], off[2][i], ...steady)), 0.5) / top;


  const steps = [];
  for (let k = 1; k < own.length; k++) {
    const dt = own[k][0] - own[k - 1][0];
    if (dt > 0 && dt <= GAP_MS) steps.push({ at: own[k][0] - dt / 2, speed: between(own[k][1], own[k][2], own[k][3], own[k - 1][1], own[k - 1][2], own[k - 1][3]) / dt });
  }
  let from = 0;
  let near = 0;
  let frames = 0;
  let still = 0;
  let ownStill = 0;
  let jumps = 0;
  let judgedMs = 0;
  for (let k = 1; k < shown.length; k++) {
    const dt = shown[k][0] - shown[k - 1][0];
    if (!(dt > 0) || dt > GAP_MS) continue;
    const went = between(shown[k][1], shown[k][2], shown[k][3], shown[k - 1][1], shown[k - 1][2], shown[k - 1][3]);
    const mid = shown[k][0] - dt / 2 - lag;



    let path = 0;
    let least = Infinity;
    for (const t of [mid - 100, mid - 50, mid, mid + 50]) {
      const part = at(t, p) && at(t + 50, q) ? between(...p, ...q) : 0;
      path += part;
      least = Math.min(least, part);
    }
    const pace = path / 200;
    while (near < steps.length - 1 && Math.abs(steps[near + 1].at - mid) <= Math.abs(steps[near].at - mid)) near++;
    if (pace >= top * 0.2 && least >= path / 16) {
      frames++;
      if (went < pace * dt * 0.1) still++;
      if (steps[near] && steps[near].speed < pace * 0.1) ownStill++;
    }


    while (from < steps.length && steps[from].at < mid - 300) from++;
    let fastest = -1;
    for (let i = from; i < steps.length && steps[i].at <= mid + 300; i++) fastest = Math.max(fastest, steps[i].speed);
    if (fastest < 0) continue;
    judgedMs += dt;
    if (went > Math.max(3 * fastest * dt, top * 50)) jumps++;
  }
  if (frames < SMOOTH.frames) return { judged: false, movedMs, seen };
  return { judged: true, movedMs, seen, still: Math.max(0, (still - ownStill) / frames), jumps: jumps / (judgedMs / 1_000), lag, apart };
}





export function createSmooth() {
  let n = 0;
  let now = 0;
  const copies = new Map();
  const links = new Map();
  const trim = (list) => {
    if (list[0].at < now - KEEP_MS * 2) list.splice(0, list.findIndex((s) => s.at >= now - KEEP_MS));
  };


  function track(key, id, since) {
    const copy = copies.get(key);
    const spots = copy?.players.get(String(id)) ?? [];
    const out = [];
    let i = 0;
    for (const f of copy?.frames ?? []) {
      while (i < spots.length - 1 && spots[i + 1].n <= f.n) i++;
      const s = spots[i];
      if (!s || f.at < since || s.n > f.n) continue;
      if (s.n === f.n || (spots[i + 1] && spots[i + 1].at - s.at <= GAP_MS)) out.push([f.at, s.x, s.y, s.z]);
    }
    return out;
  }


  function delay(from, to, since) {
    const list = (links.get(`${from}>${to}`) ?? []).filter((d) => d.at >= since);
    return list.reduce((sum, d) => sum + d.ms, 0) / list.length;
  }

  return {
    frame(at) {
      n++;
      now = at;
    },

    drawn(key, id, x, y, z = 0) {
      let copy = copies.get(key);
      if (!copy) copies.set(key, (copy = { frames: [], players: new Map(), wrong: 0 }));
      if (![x, y, z].every(Number.isFinite)) {
        copy.wrong++;
        return;
      }
      if (copy.frames.at(-1)?.n !== n) {
        copy.frames.push({ n, at: now });
        trim(copy.frames);
      }
      const player = String(id);
      if (!copy.players.has(player)) copy.players.set(player, []);
      const spots = copy.players.get(player);
      if (spots.at(-1)?.n === n) spots.pop();
      spots.push({ n, at: now, x, y, z });
      trim(spots);
    },
    delivered(from, to, ms) {
      const key = `${from}>${to}`;
      if (!links.has(key)) links.set(key, []);
      links.get(key).push({ at: now, ms });
      trim(links.get(key));
    },

    get called() {
      return copies.size > 0;
    },

    says: (key, id) => copies.get(key)?.players.has(String(id)) ?? false,

    wrong: (key) => copies.get(key)?.wrong ?? 0,

    clear() {
      copies.clear();
      links.clear();
    },





    pictures({ players, host = null, since = 0, only = null }) {
      const out = [];
      for (const viewer of players) {
        for (const owner of players) {
          if (viewer.key === owner.key || (only && viewer.key !== only)) continue;
          const shown = track(viewer.key, owner.id, since);

          const own = track(owner.key, owner.id, since - LAGS.to);
          const hops = host === null || viewer.key === host || owner.key === host ? [[owner.key, viewer.key]] : [[owner.key, host], [host, viewer.key]];
          const network = hops.reduce((sum, [from, to]) => sum + delay(from, to, since), 0);
          out.push({ viewer: viewer.key, owner: owner.key, hops: hops.length, network, back: delay(viewer.key, owner.key, since), ...compare(own, shown) });
        }
      }
      return out;
    },
  };
}

const percent = (share) => `${Math.round(share * 100)}%`;





export function smoothChecks({ pictures, host = null, mode, name = (key) => key }) {
  const judged = pictures.filter((p) => p.judged);
  const out = [];
  const add = (what, bad, say) => out.push({ name: `${mode}: ${what}`, pass: !bad.length, detail: bad.map(say).join('; ') });
  if (!judged.length) return out;
  const on = (p) => `on ${p.viewer}, ${name(p.owner)}${p.hops > 1 ? ' (through the host)' : ''}`;
  add('every copy draws the other players where their own copies do', judged.filter((p) => p.apart > SMOOTH.apartMs),
    (p) => `${on(p)} is off their own copy's path by what they run in ${(p.apart / 1_000).toFixed(1)} s: drawn() takes places in the game's world, the same on every copy`);
  const placed = judged.filter((p) => p.apart <= SMOOTH.apartMs);
  if (!placed.length) return out;
  add('the other players keep moving while their own copies move them', placed.filter((p) => p.still > SMOOTH.still),
    (p) => `${on(p)} stood still in ${percent(p.still)} of those frames (${percent(SMOOTH.still)} at most)`);
  add('the other players do not jump', placed.filter((p) => p.jumps > SMOOTH.jumps),
    (p) => `${on(p)} jumped ${p.jumps.toFixed(1)} times a second (${SMOOTH.jumps} at most), further in a frame than three of their own`);
  add('the other players are shown close behind their own copies', placed.filter((p) => p.lag > p.network + p.hops * SMOOTH.behindMs),
    (p) => `${on(p)} is ${Math.round(p.lag)} ms behind, ${Math.round(p.lag - p.network)} more than the network took (${p.hops * SMOOTH.behindMs} at most)`);


  const guests = placed.filter((p) => p.viewer === host && p.back > 0);
  if (guests.length) {
    add("a guest's own player moves before the host's word", guests.filter((p) => p.lag < -p.back / 2),
      (p) => `${name(p.owner)} moved on ${p.owner} ${Math.round(-p.lag)} ms after the host's copy showed it: a player's own controls answer at once`);
  }
  return out;
}

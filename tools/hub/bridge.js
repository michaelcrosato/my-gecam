




































export const LIMITS = Object.freeze({
  maxBytes: 16_384,
  ratePerS: 60,
  burst: 120,
  bytesPerS: 327_680,
  byteBurst: 655_360,
  leastPerS: 30,







  packetBytes: 1_100,
  steadyBytesPerS: 66_000,
  queueMessages: 64,
  queueBytes: 262_144,





  progressMs: 250,
  label: 24,
});







export const GHOST = Object.freeze({ ratePerS: 30, burst: 60 });


export const rateFor = (mode) => (mode === 'ghost' ? GHOST : LIMITS);








export const SLACK = 1.1;







export const INBOUND = Object.freeze({
  ratePerS: LIMITS.ratePerS * 2,
  burst: LIMITS.burst + LIMITS.ratePerS * 10,


  bytesPerS: LIMITS.bytesPerS * 2,
  byteBurst: LIMITS.byteBurst + LIMITS.bytesPerS * 10,
});


export const GHOST_INBOUND = Object.freeze({
  ratePerS: GHOST.ratePerS * 2,
  burst: GHOST.burst + GHOST.ratePerS * 10,
  bytesPerS: INBOUND.bytesPerS,
  byteBurst: INBOUND.byteBurst,
});


export const inboundFor = (mode) => (mode === 'ghost' ? GHOST_INBOUND : INBOUND);





const SENT_WITHIN_MS = 60_000;


function jsonLength(data) {
  try {
    return (JSON.stringify(data ?? null) ?? '').length;
  } catch {
    return Infinity;
  }
}

const FROM_GAME = new Set(['hello', 'ready', 'send', 'result', 'finish', 'error', 'progress', 'fullscreen', 'answer']);


const ERRORS = 21;





const HELLOS = 20;
const HELLO_MS = 9_500;


export function cleanProgress(p) {
  if (!p || typeof p !== 'object') return null;

  const score = typeof p.score === 'number' || (typeof p.score === 'string' && p.score.trim() !== '') ? Number(p.score) : NaN;
  if (!Number.isFinite(score)) return null;
  const label = typeof p.label === 'string' ? p.label.trim().slice(0, LIMITS.label) : '';
  return label ? { score, label } : { score };
}

















export function createBridge({ key, round, coordinator, post, net, clock = Date, onIssue = () => {}, onProgress = () => {}, onFullscreen = () => {}, onAnswer = () => {}, step = null }) {
  let welcomed = false;
  let ended = false;
  let started = false;

  let goAt = null;
  let helloSent = false;

  let hellos = 0;
  let helloAt = 0;
  let ownsCard = false;
  let readySent = false;

  let cardShown = false;
  let me = null;
  let keys = [];
  const gone = new Set();

  let lastHello = null;
  let lastResult = null;
  let lastFinish = null;

  let unseen = false;

  const stray = [];


  const waiting = [];

  const inst = Math.random().toString(36).slice(2, 10).padEnd(6, '0');
  const queue = [];
  let queuedBytes = 0;

  let rate = LIMITS;
  let allowance = INBOUND;
  let tokens = LIMITS.burst;
  let byteTokens = LIMITS.byteBurst;
  let refilled = clock.now();
  let progressAt = -Infinity;

  let errors = 0;
  let failed = false;
  const issues = [];
  const stats = { sent: 0, received: 0, bytesSent: 0, dropped: 0 };

  const inbound = new Map();

  const toGame = (msg) => post({ aihub: 1, ...msg });

  const gaveUp = () => helloSent && !welcomed && (hellos >= HELLOS || (/^1\.[0-4]\./.test(lastHello.client) && performance.now() - helloAt > HELLO_MS));
  const moment = Number.isInteger(step) ? step : null;
  const toHub = (m) => net.send(coordinator, { k: 'c', r: round, m: moment === null ? m : { ...m, step: moment } }, { reliable: true });
  const issue = (problem) => {
    const entry = { key, problem };
    issues.push(entry);
    onIssue(entry);
  };

  function fromGame(msg) {
    if (!msg || msg.aihub !== 1) return;
    if (!FROM_GAME.has(msg.type)) return issue(`unknown message type ${JSON.stringify(msg.type)}`);
    if (msg.type === 'fullscreen') return onFullscreen(msg.on === true);
    if (ended && msg.type !== 'error') return;
    switch (msg.type) {
      case 'hello':
        hellos++;
        if (helloSent) return;
        helloSent = true;
        helloAt = performance.now();
        ownsCard = msg.card === true;
        lastHello = { type: 'hello', v: msg.v, client: String(msg.client || ''), mode: msg.mode ?? null, seats: msg.seats ?? null, card: ownsCard, inst };
        toHub(lastHello);
        if (unseen) toHub({ type: 'vis', hidden: true });
        for (const [from, env] of waiting.splice(0)) fromNet(from, env);
        return;
      case 'ready':
        if (!welcomed) return issue('ready before welcome');
        readySent = true;
        return toHub({ type: 'ready' });
      case 'answer':
        if (!ownsCard) return issue('answer without its own card: connect({ card: true })');

        if (!welcomed || started || !cardShown) return;
        if (msg.answer !== 'ready' && msg.answer !== 'more') return issue(`answer ${JSON.stringify(msg.answer)} is not ready or more`);
        return onAnswer(msg.answer);
      case 'result':
        if (!welcomed) return issue('result before welcome');


        lastResult = {
          type: 'result',
          time: msg.time,
          score: msg.score,
          target: msg.target,
          stats: msg.stats,
          awards: msg.awards,
          ...(typeof msg.won === 'boolean' ? { won: msg.won } : {}),
          ...(typeof msg.label === 'string' ? { label: msg.label } : {}),
        };
        return toHub(lastResult);
      case 'finish': {
        if (!welcomed) return issue('finish before welcome');
        const finish = { type: 'finish', standings: msg.standings, scores: msg.scores, won: msg.won, stats: msg.stats, awards: msg.awards };

        if (goAt !== null && clock.now() >= goAt) lastFinish = finish;
        return toHub(finish);
      }
      case 'error': {


        const fatal = msg.fatal === true;
        if (failed || (!fatal && errors >= ERRORS)) return;
        errors++;
        failed = fatal;
        return toHub({ type: 'error', message: String(msg.message || '').slice(0, 500), fatal });
      }
      case 'send':
        return sendGame(msg);
      case 'progress':
        return sendProgress(msg);
    }
  }


  function sendProgress(msg) {
    if (!welcomed) return issue('progress before welcome');
    const p = cleanProgress(msg);
    if (!p) return issue('progress needs a finite score');
    const now = clock.now();
    if (now - progressAt < LIMITS.progressMs) {
      stats.dropped++;
      return;
    }
    progressAt = now;
    onProgress(me, p);
    const envelope = { k: 'p', r: round, f: me, d: p };
    for (const target of keys.filter((k, id) => id !== me && !gone.has(id))) net.send(target, envelope, { reliable: false });
  }

  function sendGame(msg) {
    if (!welcomed) return issue('send before welcome');
    let text;
    try {
      text = JSON.stringify(msg.data);
    } catch {
      return issue('send: data is not JSON');
    }
    if (text === undefined) return issue('send: no data');
    if (text.length > LIMITS.maxBytes) {
      stats.dropped++;
      return issue(`send: ${text.length} bytes is over the ${LIMITS.maxBytes}-byte limit`);
    }
    const now = clock.now();
    const elapsed = Math.max(0, now - refilled) / 1000;
    tokens = Math.min(rate.burst * SLACK, tokens + elapsed * rate.ratePerS * SLACK);
    byteTokens = Math.min(LIMITS.byteBurst, byteTokens + elapsed * LIMITS.bytesPerS);
    refilled = now;
    if (tokens < 1) {
      stats.dropped++;
      return issue(`send: over ${rate.ratePerS} messages a second`);
    }
    if (byteTokens < text.length) {
      stats.dropped++;
      return issue(`send: over ${LIMITS.bytesPerS} bytes a second`);
    }
    tokens -= 1;
    byteTokens -= text.length;
    let targets;
    if (msg.to === undefined || msg.to === null) {
      targets = keys.filter((k, id) => id !== me && !gone.has(id));
    } else {
      if (!Number.isInteger(msg.to) || msg.to < 0 || msg.to >= keys.length || msg.to === me) {
        return issue(`send: no player ${JSON.stringify(msg.to)} to send to`);
      }
      if (gone.has(msg.to)) return;
      targets = [keys[msg.to]];
    }
    const reliable = msg.reliable !== false;
    const envelope = { k: 'g', r: round, f: me, d: JSON.parse(text), ...(goAt !== null && Number.isFinite(msg.sent) ? { s: Math.round(goAt + msg.sent) } : {}) };
    for (const target of targets) net.send(target, envelope, { reliable });
    stats.sent++;
    stats.bytesSent += text.length;
  }


  function takes(id, size) {
    const now = clock.now();
    const b = inbound.get(id) ?? { tokens: allowance.burst, bytes: allowance.byteBurst, at: now };
    const elapsed = Math.max(0, now - b.at) / 1000;
    b.tokens = Math.min(allowance.burst, b.tokens + elapsed * allowance.ratePerS);
    b.bytes = Math.min(allowance.byteBurst, b.bytes + elapsed * allowance.bytesPerS);
    b.at = now;
    inbound.set(id, b);
    if (b.tokens < 1 || b.bytes < size) return false;
    b.tokens -= 1;
    b.bytes -= size;
    return true;
  }

  function deliverGame(fromKey, env) {
    if (ended || gone.has(env.f)) return;
    if (keys[env.f] !== fromKey) return issue(`traffic from ${fromKey} claims to be player ${env.f}`);

    const size = jsonLength(env.d);
    if (size > LIMITS.maxBytes || !takes(env.f, size)) {
      stats.dropped++;
      return;
    }
    stats.received++;

    const timed = goAt !== null && Number.isFinite(env.s) && Math.abs(clock.now() - env.s) < SENT_WITHIN_MS;
    toGame({ type: 'message', from: env.f, data: env.d, ...(timed ? { sent: Math.round(env.s - goAt) } : {}) });
  }

  function fromNet(fromKey, env) {
    if (!env || env.r !== round) return;
    if (env.k === 'p') {
      const p = cleanProgress(env.d);
      if (welcomed && !ended && p && keys[env.f] === fromKey && !gone.has(env.f)) onProgress(env.f, p);
      return;
    }
    if (env.k === 'g') {
      if (welcomed) return deliverGame(fromKey, env);
      const size = jsonLength(env.d);
      if (size > LIMITS.maxBytes || queue.length >= LIMITS.queueMessages || queuedBytes + size > LIMITS.queueBytes) {
        stats.dropped++;
        return;
      }
      queue.push([fromKey, env]);
      queuedBytes += size;
      return;
    }
    if (env.k !== 'h' || !env.m) return;

    if (moment !== null && env.m.step !== moment) return;
    if (fromKey !== coordinator) {
      if (stray.length < 32) stray.push([fromKey, env]);
      return;
    }
    const m = env.m;


    if (m.inst && m.inst !== inst) return;
    if (!helloSent) {
      if (waiting.length < 32) waiting.push([fromKey, env]);
      return;
    }
    switch (m.type) {
      case 'welcome': {
        if (welcomed || gaveUp()) return;
        welcomed = true;
        me = m.me;
        keys = Array.isArray(m.keys) ? m.keys : [];

        rate = rateFor(m.mode);
        allowance = inboundFor(m.mode);
        tokens = rate.burst * SLACK;
        const { keys: _keys, round: _round, step: _step, inst: _inst, ...rest } = m;

        toGame({ ...rest, round, limits: { maxBytes: LIMITS.maxBytes, ratePerS: rate.ratePerS, burst: rate.burst, bytesPerS: LIMITS.bytesPerS, byteBurst: LIMITS.byteBurst } });
        for (const [k, e] of queue.splice(0)) deliverGame(k, e);
        queuedBytes = 0;
        return;
      }
      case 'start':

        if (started) return;
        started = true;
        goAt = m.at;

        return toGame({ type: 'start', in: Math.round(m.at - clock.now()), posted: Date.now() });
      case 'leave':
        if (gone.has(m.id)) return;
        gone.add(m.id);
        return toGame({ type: 'leave', id: m.id, reason: m.reason });
      case 'time-up':
        return toGame({ type: 'time-up', graceMs: m.graceMs });
      case 'end':
        ended = true;
        return toGame({ type: 'end', reason: m.reason, ...(m.standings ? { standings: m.standings } : {}) });
    }
  }

  function resend() {
    if (ended) return;
    if (lastHello) toHub(lastHello);
    if (readySent && !started) toHub({ type: 'ready' });
    if (lastResult) toHub(lastResult);
    if (lastFinish) toHub(lastFinish);
    if (unseen) toHub({ type: 'vis', hidden: true });
  }

  return {
    key,
    round,
    step: moment,
    fromGame,
    fromNet,

    card(state) {
      if (!ownsCard || !welcomed || started || ended) return;
      cardShown = true;
      toGame({ type: 'card', ...state });
    },







    follow(next) {
      if (!next || next === coordinator) return;
      coordinator = next;
      for (const [from, env] of stray.splice(0)) if (from === next) fromNet(from, env);
      resend();
    },





    resend,

    get inst() {
      return inst;
    },
    get saidHello() {
      return helloSent;
    },

    get gaveUp() {
      return gaveUp();
    },

    get welcomed() {
      return welcomed;
    },
    get saidReady() {
      return readySent;
    },

    get started() {
      return started;
    },
    get saidResult() {
      return Boolean(lastResult);
    },

    get saidFinish() {
      return Boolean(lastFinish);
    },
    get coordinator() {
      return coordinator;
    },

    visibility(hidden) {
      unseen = !!hidden;
      if (helloSent && !ended) toHub({ type: 'vis', hidden: unseen });
    },
    issues,
    stats,
    get me() {
      return me;
    },
    get ended() {
      return ended;
    },

    get showsCard() {
      return ownsCard && readySent && !ended;
    },
  };
}





export function attachFrame(frame, onMessage) {
  const listener = (event) => {
    if (event.source !== frame.contentWindow) return;

    if (frame.dataset?.origin && event.origin !== frame.dataset.origin) return;
    if (!event.data || event.data.aihub !== 1) return;
    onMessage(event.data);
  };
  addEventListener('message', listener);
  return () => removeEventListener('message', listener);
}


export const postTo = (frame) => (msg) => frame.contentWindow?.postMessage(msg, frame.dataset?.origin || '*');





const PACKET = 1_163;

export const STALE_MS = 200;












export function createLocalNetwork({ latency = 0, jitter = 0, loss = 0, upload = 0, random = Math.random, clock = globalThis, onDeliver = null } = {}) {
  const endpoints = new Map();
  const pairs = new Map();
  const now = () => (clock.performance?.now ? clock.performance.now() : Date.now());
  const settings = { latency, jitter, loss, upload };

  const deliver = (from, to, target, copy, sent) => {
    if (endpoints.get(to) !== target) return;
    for (const fn of target.listeners) fn(from, copy);
    onDeliver?.(from, to, now() - sent);
  };


  function drain(pair) {
    const q = pairs.get(pair);
    q.timer = null;
    while (q.items.length && q.items[0].at <= now() + 0.5) {
      const { from, to, target, copy, sent } = q.items.shift();
      deliver(from, to, target, copy, sent);
    }
    if (q.items.length) q.timer = clock.setTimeout(() => drain(pair), Math.max(1, Math.ceil(q.items[0].at - now())));
  }

  function endpoint(key) {
    const listeners = new Set();

    let clear = 0;
    const self = {
      key,
      send(to, env, { reliable = true } = {}) {
        const target = endpoints.get(to);
        if (!target || !endpoints.has(key)) return;
        const text = JSON.stringify(env);
        if (!reliable && random() < 1 - (1 - settings.loss) ** Math.ceil(text.length / PACKET)) return;
        const copy = JSON.parse(text);
        const sent = now();
        let wait = 0;
        if (settings.upload > 0 && to !== key) {
          wait = Math.max(0, clear - sent);
          if (!reliable && wait > STALE_MS) return;
          wait += (text.length / settings.upload) * 1000;
          clear = sent + wait;
        }
        const delay = to === key ? 0 : wait + Math.max(0, settings.latency + (random() * 2 - 1) * settings.jitter);
        if (!reliable) {
          clock.setTimeout(() => deliver(key, to, target, copy, sent), delay);
          return;
        }
        const pair = `${key}\u0000${to}`;
        if (!pairs.has(pair)) pairs.set(pair, { items: [], timer: null });
        const q = pairs.get(pair);
        const last = q.items.at(-1)?.at ?? 0;
        q.items.push({ at: Math.max(sent + delay, last), from: key, to, target, copy, sent });
        if (!q.timer) q.timer = clock.setTimeout(() => drain(pair), Math.ceil(delay));
      },
      onMessage(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
      close() {
        endpoints.delete(key);
      },
      listeners,
    };
    endpoints.set(key, self);
    return self;
  }

  return { endpoint, settings };
}

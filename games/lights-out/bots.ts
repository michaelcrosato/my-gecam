import { THREE, type Game } from 'gecam';
import { apart, type Night, type Vec } from './night.ts';

// Two who play by themselves. `practised` knows the house and the rules: title screen, clips, tests. `newcomer` has never been here: he looks for the way, overlooks drawers, sees the old man late and does
// the wrong thing at first. How often he wins says how hard the game is for somebody who plays it for the first time: ./gecam play games/lights-out --runs 30 --set bot=new

type Pad = Parameters<NonNullable<Parameters<typeof import('gecam').game>[0]['autopilot']>>[2];

export interface Bot {
  press: number; at: number; slow: number; bad: number[]; last: number; calm: number; until: number; look: Vec | null;
  hide: number;
  seen: string[]; room: string; alarm: number; does: string; met: number; runs: boolean; nap: number; turn: number; tips: number; ready: number; nerve: number; from: Vec | null; fromAt: number; wriggle: number;
}
export const bot = (): Bot => ({ press: 0, at: -1, slow: 0, bad: [], last: 99, calm: 0, until: 0, look: null, hide: 0, seen: [], room: '', alarm: 0, does: '', met: 0, runs: false, nap: 2.5, turn: 1, tips: 0, ready: 0, nerve: 5, from: null, fromAt: 0, wriggle: 0 });

const V = new THREE.Vector3(), dice = new WeakMap<object, ReturnType<Game['rng']['fork']>>();
/** Chance of his own: what he does must not change what happens in the house. */
const luck = (g: Game) => { let d = dice.get(g); if (!d) dice.set(g, d = g.rng.fork('bots')); return d; };

/** A tap, and not the next one before half a second has gone by. */
const tap = (g: Game, pad: Pad, b: Bot, every = 0.45) => { if (g.time > b.press) { b.press = g.time + every; pad.press('interact'); } };
/** Torch and night shot as he wants them, one press at a time. */
const light = (g: Game, pad: Pad, b: Bot, torch: boolean, green: boolean) => {
  if (g.time < b.press || (g.player.torch.on === torch && g.cam.nightShot === green)) return;
  b.press = g.time + 0.25; pad.press(g.player.torch.on !== torch ? 'light' : 'nightShot');
};

/** Walks there. Close beside a chair `walkTo` knows no way, though one can walk off: then a step anywhere, as people do. */
function go(g: Game, pad: Pad, b: Bot, to: Vec, o: { near: number; run?: boolean }): boolean {
  const at = g.player.position; if (g.time < b.wriggle) { pad.vector('move', Math.sin(b.wriggle * 9), Math.cos(b.wriggle * 7)); return false; }
  if (!b.from || at.distanceTo(b.from) > 0.4) { b.from = at.clone(); b.fromAt = g.time; } else if (g.time > b.fromAt + 2.5 && to.distanceTo(at) > o.near + 0.4) { b.wriggle = g.time + 0.9; b.fromAt = g.time + 1; }
  return pad.walkTo(to, o);
}

/** Goes to a door or a drawer, opens it, and takes what lies there. */
function open(g: Game, s: Night, pad: Pad, b: Bot, k: number, o: { run: boolean; wait: number }): void {
  const p = g.player, q = s.spots[k], thing = s.things.find((t) => t.spot === k && !t.found);
  if (q.open && !thing) { b.at = -1; b.slow = 0; return; }
  b.slow = p.speed < 0.9 && apart(q.stand, p.position) > 0.7 ? b.slow + 1 / 60 : p.speed > 0.9 ? 0 : b.slow + 1 / 240;
  if (b.slow > 3) { b.bad.push(k); b.at = -1; b.slow = 0; return; }              // he does not get there, or cannot open it
  const near = (b.slow > 0.4 && p.position.distanceTo(q.stand) < 1) || go(g, pad, b, q.stand, { near: 0.35, run: o.run });      // a chair in the way: his arm is long enough
  const there = near && pad.lookAt(q.open ? thing!.object : q.at);
  if (!there) { b.ready = g.time + o.wait; return; } if (g.time > b.ready) tap(g, pad, b, 0.7);
}

/** With everything in hand: into the garage. */
function start(g: Game, s: Night, pad: Pad, b: Bot, run: boolean): void {
  const mine = s.things.some((t) => t.by === g.player.n);
  if (!go(g, pad, b, s.genStand, { near: 0.45, run }) || !pad.lookAt([s.genAt.x, s.genAt.y + 0.7, s.genAt.z])) return;
  if (mine) pad.set('interact', g.time % 1.7 < 1.45); else if (s.ready === 3 && g.time > s.busy) tap(g, pad, b);
}

/** Goes to a friend who sleeps, and shakes him. True while there is one to wake. */
function wake(g: Game, s: Night, pad: Pad, b: Bot): boolean {
  const k = s.guests.findIndex((q, n) => q.bed === 3 && !g.players[n].gone), at = k < 0 ? null : s.guests[k].at; if (!at) return false;
  const first = g.players.find((o) => !o.out && !o.gone && !s.guests[o.n - 1].bed); if (first !== g.player) return false;
  const room = s.home.roomAt(at); if (room && go(g, pad, b, s.home.rooms[room].at, { near: 0.5 }) && pad.lookAt([at.x, at.y + 0.5, at.z])) pad.set('interact', g.time % 3.2 < 2.9);
  return true;
}

export function practised(g: Game, s: Night, pad: Pad): void {
  const p = g.player, b = s.bots[p.n - 1], q = s.guests[p.n - 1], pym = s.pym, d = s.mode === 'sleeps' ? 99 : apart(p.position, pym.position);
  if (q.bed) { b.hide = 0; if (q.bed === 2 && (b.calm += 1 / 60) > (d > 4.5 ? 1.5 : 9)) { b.calm = 0; pad.press('interact'); } return; }
  if (!s.dark) { pad.look(Math.cos(g.time * 0.9) * 0.05, 0); return; }
  const goes = d > b.last + 0.002; b.last = d; if (d < (s.mode === 'comes' ? 5.5 : goes ? 3 : 4)) b.hide = g.time + 2.2;
  const hide = g.time < b.hide; b.calm = hide ? b.calm + 1 / 60 : 0; if (g.time > 1.5) light(g, pad, b, !hide, hide);
  const all = s.things.every((t) => t.found);
  if (hide) {                                                                  // light out, a step aside, low, still; and if he stays, off in the dark to where he is not
    b.at = -1; pad.set('crouch', true); const near = s.heard && p.position.distanceTo(s.heard) < 1.7 && d > 1.9 && s.mode === 'comes', room = s.home.roomAt(p.position);
    const side = near && room ? s.home.rooms[room].free(8).filter((f) => f.distanceTo(s.heard!) > 1.7 && f.distanceTo(pym.position) > d * 0.7).sort((x, y) => x.distanceTo(p.position) - y.distanceTo(p.position))[0] : undefined;
    const to = side ?? (b.calm > 8 && d > 1.3 && s.mode !== 'comes' ? all ? s.genStand : s.spots.filter((o) => !o.open && o.reached && apart(o.stand, pym.position) > 4).sort((x, y) => apart(x.stand, p.position) - apart(y.stand, p.position))[0]?.stand : undefined);
    if (to) go(g, pad, b, to, { near: 0.35 }); else if (d > 1.2) pad.lookAt(pym); return;
  }
  if (wake(g, s, pad, b)) return;
  const far = d > 13, mine = s.things.some((t) => t.by === p.n); if (s.ready === 3 || (mine && (all || g.players.length > 1))) { start(g, s, pad, b, far); return; }
  const lies = s.things.find((t) => !t.found && s.spots[t.spot].open); if (lies) b.at = lies.spot;
  if (b.at < 0) {
    const cost = (k: number) => apart(s.spots[k].stand, p.position) - (s.told.includes(k) ? 12 : 0) + (apart(s.spots[k].stand, pym.position) < 5 ? 9 : 0) + (s.bots.some((o) => o !== b && o.at >= 0 && s.spots[o.at].room === s.spots[k].room) ? 30 : 0);
    b.at = s.spots.map((_, k) => k).filter((k) => !s.spots[k].open && s.spots[k].reached && !b.bad.includes(k)).sort((x, y) => cost(x) - cost(y))[0] ?? -1; if (b.at < 0) return;
  }
  open(g, s, pad, b, b.at, { run: far, wait: 0.05 });
}

export function newcomer(g: Game, s: Night, pad: Pad): void {
  const p = g.player, b = s.bots[p.n - 1], q = s.guests[p.n - 1], pym = s.pym, r = luck(g), d = s.mode === 'sleeps' ? 99 : apart(p.position, pym.position);
  if (q.bed) { b.does = ''; b.alarm = 0; if (q.bed === 2 && (b.calm += 1 / 60) > b.nap) { b.calm = 0; b.nap = r.range(2, 6); pad.press('interact'); } return; }
  if (!s.dark) { pad.look(Math.sin(g.time * 0.7) * 0.12, 0); return; }
  if (g.time < 9.5) { pad.look(Math.sin(g.time * 2) * 0.2, 0); if (g.time > 8.5) light(g, pad, b, true, false); return; }      // reads what stands there, finds the torch

  // ---- the old man: seen in the picture, or heard near by; and then, after a fright, the right thing or a wrong one
  const notices = (d < 11 && !!g.cam.inFrame(pym) && (s.flame || p.torch.on || g.cam.nightShot)) || d < 4.2;
  if (notices && !b.does && g.time > b.calm) {
    if (!b.alarm) b.alarm = g.time + r.range(0.4, 1.1);
    if (g.time > b.alarm) { b.alarm = 0; b.met++; b.nerve = r.chance(0.2) ? 3.2 : r.range(4.5, 6.5); b.does = r.chance([0.4, 0.65, 0.8, 0.9][Math.min(3, b.met - 1)]) ? 'hides' : r.pick(['stares', 'runs', 'goes on']); b.until = g.time + (b.does === 'hides' ? r.range(3.5, 6) : r.range(1.2, 2.6)); }
  } else if (!notices) b.alarm = 0;
  const goes = d > b.last + 0.002; b.last = d;                                 // the candle goes away from him, or is gone: people look before they get up, and some have no patience
  const safe = !notices ? d > b.nerve - 1 : d > b.nerve && goes;
  if (b.does && g.time > b.until && (b.does !== 'hides' || safe)) {
    if (b.does === 'stares' && d < 6) { b.does = r.pick(['hides', 'runs']); b.until = g.time + r.range(2.5, 5); } else { b.does = ''; b.calm = g.time + r.range(1, 2.5); }
  }
  const dark = b.does === 'hides'; light(g, pad, b, !dark, dark && b.met > 2);
  if (dark) { pad.set('crouch', true); if (d > 1.2 && g.cam.inFrame(pym)) pad.lookAt(pym); return; }
  if (b.does === 'stares') { pad.lookAt(pym); return; }
  if (b.does === 'runs') { const away = b.seen.map((n) => s.home.rooms[n].at).sort((x, y) => apart(y, pym.position) - apart(x, pym.position))[0] ?? s.home.spots.hallway; b.at = -1; go(g, pad, b, away, { run: true, near: 1 }); return; }

  if (wake(g, s, pad, b)) return;
  const all = s.things.every((t) => t.found), mine = s.things.some((t) => t.by === p.n); if (s.ready === 3 || (mine && all)) { start(g, s, pad, b, b.runs); return; }
  // ---- what he has understood of the old man's muttering
  if (s.told.length > b.tips) { b.tips = s.told.length; const k = s.told[s.told.length - 1]; if (d < 10 && r.chance(0.5) && !s.spots[k].open) { b.seen = b.seen.filter((n) => n !== s.spots[k].room); b.room = s.spots[k].room; b.look = null; b.at = -1; } }
  const lies = s.things.find((t) => !t.found && s.spots[t.spot].open && apart(s.spots[t.spot].stand, p.position) < 3); if (lies) b.at = lies.spot;
  if (b.at >= 0) { open(g, s, pad, b, b.at, { run: false, wait: r.range(0.1, 0.5) }); return; }

  // ---- from room to room: goes in, looks about, tries what he has noticed
  const here = s.home.roomAt(p.position);
  if (!b.room) {
    const rooms = Object.keys(s.home.rooms); if (rooms.every((n) => b.seen.includes(n))) { b.seen = []; b.bad = []; }              // once more, and now every drawer
    const cost = (n: string) => apart(s.home.rooms[n].at, p.position) * r.range(0.6, 1.6);
    b.room = rooms.filter((n) => !b.seen.includes(n)).map((n) => ({ n, c: cost(n) })).sort((x, y) => x.c - y.c)[0].n; b.look = null; b.runs = r.chance(0.18); b.slow = 0;
  }
  const room = s.home.rooms[b.room];
  if (!b.look) {
    b.slow = p.speed < 0.6 ? b.slow + 1 / 60 : 0; const there = go(g, pad, b, room.at, { near: here === b.room ? 1.6 : 0.5, run: b.runs });
    if (there || b.slow > 4) { b.look = V.clone(); b.until = g.time + r.range(0.8, 1.8); b.turn = r.pick([-1, 1]); b.slow = 0; } return;
  }
  if (g.time < b.until) { pad.look(b.turn * 0.55, -0.05); return; }
  const noticed = s.spots.map((_, k) => k).filter((k) => { const o = s.spots[k]; if (o.room !== b.room || o.open || !o.reached || b.bad.includes(k)) return false; if (b.seen.length < 13 && r.chance(0.16)) { b.bad.push(k); return false; } return true; });
  b.at = noticed.sort((x, y) => s.spots[x].stand.distanceTo(p.position) - s.spots[y].stand.distanceTo(p.position))[0] ?? -1;
  if (b.at < 0) { b.seen.push(b.room); b.room = ''; b.look = null; }
}

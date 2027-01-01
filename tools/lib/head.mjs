// The head of a finished page: what 52in1 reads there of a game (https://52in1.com/lib/hub/catalogue.md), its session client, and two things that cannot wait until the
// game has been unpacked: the round is asked for at once, and whoever looks for the scenes of the title finds them. What it says is worked out in engine/src/hub/offer.ts.
import fs from 'node:fs'; import path from 'node:path';
import { keyOf, PROGRESS } from '../../engine/src/core/store.ts'; import { offerOf } from '../../engine/src/hub/offer.ts'; import { watched } from '../../engine/src/input/sets.ts';
import { emblem } from './icon.mjs'; import { HEAD } from './identity.mjs'; import { ROOT } from './library.mjs';

export { offerOf };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
export const CLIENT = path.join(ROOT, 'tools/hub/session.js'), HOME = 'https://github.com/michaelcrosato/my-gecam';
/** 52in1 splits a title there; a name that has one of these in it has to be given apart. */
const SPLIT = /\s*[—–]\s*|\s+[·•|]\s+|\s*:\s+|\s+[-‒]\s+|\s+\/\s+/;

/**
 * The keys in a player's browser that hold what he would be sorry to lose: best scores, what the game has opened for him and what he has chosen about it, and the place he can go on from. 52in1 takes them along
 * from device to device (https://52in1.com/lib/hub/saves.md); his settings stay where they are. `text`: the source of the game, for what it never speaks of it never keeps.
 */
export function savesOf(text, spec, id) {
  const has = { saved: /\bsaved\b|\bscores?\b/.test(text) || Object.keys(spec.choices ?? {}).length > 0, place: /\b(checkpoint|resume)\b/.test(text) }; return watched(spec.controls) ? [] : PROGRESS.filter((k) => has[k]).map((k) => keyOf(id, k));
}

/** Everything `packHtml` puts into the head. `by`: --model, --effort and --harness of the command line, which come before what the game says. */
export function headOf(offer, by = {}) {
  const o = { ...offer, ...Object.fromEntries(Object.entries(by).filter(([, v]) => v)) }, tag = (name, content) => (content === '' || content === null || content === undefined ? '' : `<meta name="${name}" content="${esc(content)}">\n`), odd = SPLIT.test(o.name) || SPLIT.test(o.tagline) || (o.bare && !!o.tagline), rounds = o.ways.length > 0; // a scene that is only watched has none: no session client in it, and nobody to ask for one
  const tags = [
    tag('description', o.about), tag('theme-color', o.color), `<link rel="icon" href="data:image/png;base64,${emblem(o.style, o.color).toString('base64')}">\n`,
    tag('hub:catalogue', 1), tag('hub:type', 'Game'), tag('hub:genre', o.genre), tag('hub:tags', o.tags.join(', ')), tag('hub:controls', o.controls), tag('hub:model', o.model), tag('hub:effort', o.effort), tag('hub:harness', o.harness), tag('hub:session', rounds ? 1 : 0), tag('hub:source', o.source), tag('hub:series', o.series),
    tag('hub:players', o.players), tag('hub:multiplayer', o.ways.join(', ')), tag('hub:saves', o.saves?.join(', ')), tag('hub:webgpu', 'required'), tag('hub:play-start', 1), tag('hub:dualsense', o.extras.join(', ')), odd ? tag('hub:name', o.name) + (tag('hub:tagline', o.tagline) || '<meta name="hub:tagline" content="">\n') : '', // without a line of its own it says so, or 52in1 takes the second half of the name for one
    tag('hub:session-players', o.seats.join('-')), tag('hub:session-mode', o.main), tag('hub:session-goal', o.goal), tag('hub:session-howto', o.howto), tag('hub:session-minutes', o.minutes), ...(o.cards ?? []).map(([k, text]) => tag(`hub:session-${k}`, text)),
    ...o.challenges.map((c) => tag(`hub:${c.kind}`, c.kind === 'moment' ? `${c.id} ${c.verb} ${c.seconds} ${c.goal}` : `${c.id} ${c.verb} ${c.goal}`)), `${HEAD}\n`,
  ].join('');
  // A game that takes long to unpack would miss the hub's roll call, and whoever films it does not wait to be asked twice.
  const script = `<script>
window.gcRound = ${rounds ? `AIHub.active ? AIHub.connect({ mode: ${json(o.modes)}, seats: ${json(o.seats)} }) : null` : 'null'};
${o.saves?.length ? `window.gcSaves = ${json(o.saves)};\n` : ''}window.attract = { clips: ${json(o.clips)}, asked: [], play: (name) => new Promise((done, failed) => attract.asked.push({ name, done, failed })) };
</script>
`;
  return {
    title: o.tagline && !o.bare ? `${o.name} — ${o.tagline}` : o.name, tags, script, client: rounds ? fs.readFileSync(CLIENT, 'utf8') : '',
    notice: `<!-- Made with gecam (${HOME}), Apache License 2.0. Its text and the notices of everything else in here are in this file as licences.txt: gcPack.text('licences.txt'). The game itself belongs to its author. -->\n`,
  };
}
/** The full texts that travel with every game. */
export function licences() {
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').trim(), bar = `\n\n${'='.repeat(78)}\n\n`;
  return [`This game runs on gecam (${HOME}), Copyright 2026 the gecam authors, under the Apache License 2.0 below.\nThe game itself, its story and its rules, belong to whoever made it. Models, people, sounds and pictures of the library: their authors and licences stand on the game's credits page.`, read('LICENSE'), `three.js\n\n${read('node_modules/three/LICENSE')}`, `52in1's session client (the first script of this page)\n\n${read('tools/hub/LICENSE')}`, `The clock and the tracks of rounds on 52in1 (engine/src/hub/) are after my-3D2dge's module HUB, https://github.com/michaelcrosato/my-3d2dge\n\n${/\/\*!([\s\S]*?)\*\//.exec(read('engine/src/hub/track.ts'))[1].replace(/^ \* ?/gm, '').trim()}`].join(bar) + '\n';
}

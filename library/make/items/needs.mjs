#!/usr/bin/env node
// Which other library things each held item and effect brings along: the hands, and the sounds that exist (maintainers only).
// Run it after library/index/sounds.json or items.json changed:  node library/make/items/needs.mjs
import fs from 'node:fs'; import path from 'node:path';
import { GUNS, TOOLS } from '../../../engine/src/action/guns.ts';
const dir = path.resolve(import.meta.dirname, '../../index'), read = (n) => (fs.existsSync(path.join(dir, n)) ? JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')) : {}), items = read('items.json'), fx = read('fx.json'), sounds = read('sounds.json'), there = (l) => [...new Set(l)].filter((s) => sounds[s]);
const SHOT = ['gun_dry', 'gun_casing', 'bullet_impact', 'bullet_ricochet', 'bullet_whizz', 'impact_metal', 'impact_wood', 'impact_thud', 'glass_break', 'punch', 'cloth_move'], HIT = ['punch', 'impact_wood', 'impact_metal', 'impact_thud', 'glass_break', 'cloth_move'];
const TOOL = { torch: ['torch_switch'], torch_old: ['torch_switch'], radio: ['radio_signals'], camcorder: ['camcorder_beep'], crowbar: HIT, bat: HIT, grenade: ['grenade_pin', 'explosion_close', 'explosion_far', 'explosion_debris', 'impact_thud'], extinguisher: [] };
for (const [id, g] of Object.entries(GUNS)) if (items[id]) items[id].needs = ['arm_plain', ...there([g.sound, g.mid, ...(g.energy > 2 || g.pellets > 1 ? ['shot_rifle_far'] : []), ...(g.action === 'pump' ? ['reload_shotgun'] : []), ...(g.feed === 'magazine' || g.feed === 'belt' ? [items[id].data.hold === 'pistol' ? 'reload_pistol' : 'reload_rifle'] : g.feed === 'cylinder' ? ['reload_pistol'] : []), ...SHOT])];
for (const id of Object.keys(TOOLS)) if (items[id]) items[id].needs = ['arm_plain', ...there(TOOL[id] ?? [])];
if (items.torch) items.torch.always = true; // g.player.torch.on = true is all a game writes
// Effects by name: the tools add 'fx:<name>' when a game calls g.fx.burst or g.fx.stream with it.
const FX = { fire: ['fire_camp', 'fire_big'], explosion: ['explosion_close', 'explosion_far', 'explosion_debris'], glass: ['glass_break', 'step_glass'], sparks: ['electric_arc'] };
for (const k of Object.keys(fx)) if (k.startsWith('fx:')) delete fx[k];
for (const [k, l] of Object.entries(FX)) if (there(l).length) fx['fx:' + k] = { kind: 'kit', hidden: true, about: `Sounds of the effect "${k}"`, files: {}, needs: there(l), bytes: 0, licence: 'CC0-1.0', author: 'this project', source: 'library/make/items/needs.mjs' };
fs.writeFileSync(path.join(dir, 'items.json'), JSON.stringify(items, null, 1)); fs.writeFileSync(path.join(dir, 'fx.json'), JSON.stringify(fx, null, 1));
console.log(Object.keys(items).length, 'items,', Object.keys(sounds).length, 'sounds in the library');

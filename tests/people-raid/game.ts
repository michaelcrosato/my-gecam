import { game, type Person, THREE } from 'gecam';

/**
 * A police team takes a furnished house with two armed men and a frightened woman in it, while the player follows them in.
 * Which building: globalThis.raid = 'cabin', set before the game begins (default: the row house, its door locked).
 */
export default game({
  title: 'RAID', controls: 'walk', date: '1996-03-18 15:40', weather: 'overcast', assets: ['pistol'],
  build(g) {
    const make = { rowhouse: () => g.place.rowhouse({ locked: true, cars: 0 }), cabin: () => g.place.cabin(), house: () => g.place.house({ cars: 0 }), town: () => g.place.desertTown({ length: 80, houses: 2 }).houses.house1 as any } as Record<string, () => ReturnType<typeof g.place.rowhouse>>;
    const home = make[((globalThis as any).raid as string) ?? 'rowhouse'](), door = home.door(), out = door.sides[home.roomAt(door.sides[0]) ? 1 : 0], n = out.clone().sub(door.position).setY(0).normalize(), at = (far: number, side: number) => new THREE.Vector3(out.x + n.x * far - n.z * side, out.y + 0.5, out.z + n.z * far + n.x * side), rooms = Object.keys(home.rooms);
    const put = (p: THREE.Vector3) => p.setY(g.world.ground(p.x, p.z, p.y).y), free = [7, 6, 5, 4].flatMap((far) => [0.4, -1.6, 2.4].map((side) => put(at(far, side)))).find((p) => g.world.path(p, out).length) ?? out, team = ['police_vest', 'police_patrol', 'police_vest', 'police_patrol'].map((id, i) => g.people.add(id, { at: put(at(3 + i * 0.9, (i % 2) * 1.4 - 0.7)), name: ['Reyes', 'Cobb', 'Dunn', 'Pike'][i], facing: door.position }));
    g.player.walk({ at: free, facing: door.position }); const squad = g.people.squad(team, { weapon: 'pistol', skill: 0.8 }), inside = (i: number) => home.rooms[rooms[Math.min(rooms.length - 1, i)]].at;
    const foes = [g.people.add('man_hoodie', { at: inside(2), name: 'Ray' }), g.people.add('man_dark_shirt', { at: inside(rooms.length - 2), name: 'Lou' })], woman = g.people.add('woman_cardigan', { at: inside(0), name: 'Ann' }); foes.forEach((p) => p.fight({ against: squad, weapon: 'pistol', skill: 0.2, courage: 0.4 })); woman.fear({ of: team });
    const s = { home, rooms, squad, team, foes, woman, been: new Set<string>(), wrong: [] as string[], clear: 0 }; squad.on('clear', () => { s.clear++; });
    let fell: Person | null = null; squad.on('down', (p: Person) => { fell = p; }); // a round may still go through a man who is falling
    g.weapons.onHit((hit, by) => { if (team.includes(by as Person) && hit.person && hit.person !== fell && !foes.includes(hit.person)) s.wrong.push(`${(by as Person).name} hit ${hit.person.name}`); });
    g.run(function* () {
      yield 1; const t = squad.enter(home); yield () => t.done || g.time > 100; const missed = rooms.filter((r) => !s.been.has(r)), clear = s.clear; /* somebody who slipped by may bring another one later */ g.log(`${rooms.length} rooms, not seen: ${missed.join(' ') || 'none'}; wrong shots: ${s.wrong.join(', ') || 'none'}; clear ${clear}; standing ${squad.standing.length}`);
      squad.follow(); yield 14; const lost = squad.standing.filter((p) => p.position.distanceTo(g.player.position) > 14); g.end({ won: t.done && !missed.length && !s.wrong.length && clear === 1 && !lost.length, title: 'RAID', lines: lost.map((p) => `${p.name} stayed behind`) });
    });
    return s;
  },
  update(_g, s) { for (const p of s.squad.standing) { const r = s.home.roomAt(p.position); if (r) s.been.add(r); } },
  autopilot(g, s, pad) { if (g.time > 14) pad.walkTo(s.home.rooms[s.rooms[0]].at, { near: 1.2 }); },
});

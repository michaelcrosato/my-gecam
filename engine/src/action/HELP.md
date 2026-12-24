# g.player, g.weapons, g.fx - the one who plays, what the hands hold, and what flies, burns and breaks

```ts
import { game } from 'gecam';
export default game({
  title: 'UNIT 12', camera: 'hi8', date: '1993-11-12 23:20', weather: 'rain', controls: 'shooter',
  build(g) {
    g.place.forest({ size: 80 });
    g.player.walk({ at: [0, 12], facing: 0, as: 'police_vest' });   // `as`: a body of his own, filmed from the chest, both hands on the gun
    g.player.torch.on = true;  g.weapons.give('pistol');
    g.fx.stream('fire', [2, -6], { size: 1.3 });                    // burns, crackles and lights the wood
    const man = g.people.add('man_hoodie', { at: [-1, -9], facing: 0 });
    man.fight({ against: [g.player], weapon: 'revolver', skill: 0.3 });
    return { man };
  },
  update(g, s) { if (!g.player.alive) g.end({ won: false, title: 'OFFICER DOWN' }); else if (!s.man.alive) g.end({ won: true, title: 'SUSPECT DOWN' }); },
  autopilot(g, s, pad) { pad.set('aim', true); if (pad.lookAt(s.man) && g.time % 0.8 < 0.02) pad.press('fire'); },   // press, let go, press
});
```
**Player**
```ts
g.player.walk({ at: [0, 4], facing: 0 });   // more: as, health 100, speed 1.75, run 4.6 (m/s), jump true, stamina 14 (seconds of running)
g.player.drive(car);  g.player.drive(car, { gears: 'manual' });  g.player.fly(plane);
g.cam.cut(() => { g.player.walk({ at: [2, 0] }); g.cam.held('hand'); });   // gets out
g.player.usable(door, { label: 'Open', use: () => open() });      // prompt when near and facing it; more: reach 2.1, hold 0 (seconds), when: () => boolean
g.player.torch = { on: true, battery: 1, drain: 1 / 300 };        // 350 lm: 10 m clear, 20 m shapes; weak and yellow below 15 %. The light button switches it, also when it starts off
g.player.hurt(30, from);  g.player.warp([2, -8], 90);  g.player.frozen = true;  g.player.fear = 0.8;   // fear: trembling hands and view, fades
g.player.position  .heading  .pitch  .speed  .health  .alive  .crouching  .looking(3)?.object  .person  .vehicle  .carry   // carry: a list of strings, yours
```
**Weapons**: hands, recoil, light, smoke, cartridges, magazines, holes, ricochets and sounds come by themselves. Needs `controls: 'shooter'`.
```ts
g.weapons.give('shotgun');  g.weapons.give('pistol', { rounds: 3, spare: 0 });   // given twice = more ammunition; several: next weapon changes over
g.weapons.give(null);                                            // empty hands
g.weapons.current                                                // { id, rounds, spare } or null; for a gauge: () => g.weapons.current?.rounds ?? 0
g.weapons.onHit((hit, by) => {});                                // every bullet, blow or blast that hits: hit.person .object .surface .point; by === g.player
g.weapons.fire('rifle', from, to.clone().sub(from), guard);      // a shot from anywhere; people with fight() do this themselves
g.weapons.blast(point, 1);                                       // explosion that hurts: 1 hand grenade, 3 a car
```
Guns (rounds): pistol 15, revolver 6, shotgun 7, shotgun_hunting 5, smg 30, rifle 30, rifle_ak 30, rifle_bolt 5 (telescope), machine_gun 100; smg, rifles
and machine_gun fire while held, rifle_bolt does not. Also: grenade, torch, torch_old, radio, microphone, camcorder, crowbar, bat, extinguisher
(fire button: throw, switch, squelch, raise, swing, spray for 14 s; it puts `fire` streams out and sets their rate to 0).
A person has 100 health: pistol 42 to the chest, three times that to the head, half to arms and legs, less with distance. The player suffers 45 % of it.
Bullets go through glass, cloth, leaves and thin wood. Small props fall over, bottles and glasses break. Standing still, crouching and aiming make
shots good; running, fear and rapid fire spoil them. The gun sinks when running and is pushed back by walls.
Without a body one sees two forearms: grey-blue sleeves; `assets: ['arm_gloved']` gives a field jacket and gloves, `['arm_bare']` bare
forearms and a digital watch.

**Effects**: all are lit by the lamps, fire and sky of the scene.
```ts
g.fx.burst('dust', point, { size: 2, surface: 'concrete' });     // once; more: direction (default up), count
const s = g.fx.stream('smoke', [4, -9], { size: 1.5, rate: 1 }); // on and on; s.rate = 0.3 thins it, s.stop() ends it
g.fx.stream('exhaust', car.mount('exhaust'));                    // on an object it follows and blows along the object's +Z
g.fx.mark('blood', hit.point, hit.normal, { size: 0.4 });        // sizes in metres; turn in degrees
g.fx.lens = 0.7;                                                 // rain on the camera's glass, 0..1; it dries when set to 0
```
Kinds: smoke steam dust fire embers sparks muzzle glass splinters blood splash exhaust breath leaves explosion tyre. Size 1 = a camp fire, a
kicked-up cloud of a metre, a broken pane, a hand grenade (looks and noise only: `weapons.blast` also hurts).
Marks (usual size): bullet 0.085 (fits what it hits), crack 0.42, scorch 1.6, blood 0.38, footprint 0.3, skid 0.24 wide (one every half metre), oil 0.7.
Rain, snow, splashes, dripping roofs, breath in the cold: from the weather (`help sky`), only under open sky. Cars smoke, spark and leave tracks alone.

Mistakes people make
- `burst` in every `update` step where a `stream` belongs. There is room for about 4,000 particles; what is too much is left out.
- A target passed as a direction: write `to.clone().sub(from)`.
- Ids only in variables: `give(list[i])` finds nothing to load. Write every id once as a plain string, or list it: `assets: ['rifle', 'smg']`.
- `controls: 'walk'` with a gun: there is no fire button. Weapon games take 'shooter', and `g.cam.held('head')` when there is no body.
- A pane that should fall out of its frame must be one mesh of its own with `material.userData.glass = true` and `surface: 'glass'`.

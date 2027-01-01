# g.light and g.sky - light, clock, weather

Light is traced: every lamp casts soft shadows, bounces off walls and shows in glass and puddles. There is nothing to bake or tune.

```ts
g.light.lamp({ kind: 'bulb', lm: 800, kelvin: 2700, at: [2, 2.3, -4] });          // shines everywhere; shows as a glowing ball
g.light.lamp({ kind: 'tube', lm: 3000, kelvin: 4300, size: 1.2, at: [0, 2.6, 0] }); // fluorescent tube along X
g.light.lamp({ kind: 'panel', lm: 2000, kelvin: 7500, size: [0.6, 0.45], at: [1, 1, 0] }); // glowing screen, shines towards its -Z
const torch = g.light.lamp({ kind: 'spot', lm: 120, angle: 40, soft: 0.6 });       // beam along -Z
car.object.add(g.light.lamp({ kind: 'headlamp', lm: 700 }));                       // low beam with a sharp cut-off, along -Z
g.light.lamp({ kind: 'window', size: [1.8, 1.2], at: [-2.6, 1.5, 0], look: [0, 1.5, 0] });  // an opening, not a lamp: see below
```
**Rooms by day**: put a `window` into every window opening of rooms you build yourself, looking into the room. It hands the real sky in,
clean and at the right strength, for any hour and weather; sunbeams come through by themselves. (Generated houses have theirs.)
Library lamps (`./gecam find lamp`) bring their light with them and shine after dark: `g.props.add('floor_lamp_brass', { at, lit: true })`,
then `lamp.userData.lamps[0].on = false`. A television (`tv_crt_90s`) is one as well: its picture lights the room; let `tv.userData.lamps[0].level` jump between 0.4 and 1 with every cut of the programme.

`lamp.on`, `lamp.level` (0..1), `lamp.flicker` (0 steady .. 1 dying) can change every step. Players who cannot bear flashes set them to soft: then every lamp takes half a second to follow, so tell nothing by blinking alone. A lamp is a three.js object: parent it, move it.
`color: '#ff2010'` instead of kelvin for neon and signals. `bare: true` leaves out the visible bulb. `lm` of a `spot` is the light inside its beam. A faint ring spills beside it and comes on top:
a quarter as much at 40 degrees, twice as much at 15.

| lumens | | kelvin | |
|---|---|---|---|
| candle | 12 | candle, fire | 1850 |
| television | 150 | sodium street lamp (orange) | 2050 |
| torch, camera lamp | 60-150 | bulb | 2700 |
| bulb 40 / 60 / 100 W | 450 / 800 / 1500 | halogen, headlamp | 3200 |
| fluorescent tube | 3000 | office tube (greenish) | 4300 |
| street lamp | 6000-20000 | daylight, sky | 5500-7500 |
| floodlight | 100000 | television, blue flash | 7500-9000 |

Glowing things of your own: `new THREE.MeshStandardMaterial({ emissive: 0xffffff, emissiveIntensity: 300 })`; intensity is cd/m2 (window at
night 100, neon 1000, bulb 50000). Glow is seen, but lights next to nothing: put a `panel` or `bulb` lamp in it, lm = 3 x cd/m2 x its square metres.
Aim a spot with `look: [x, z]` or `lamp.lookAt(g.world.point([x, z]))`; `lamp.clone()` is another lamp like it.

**Sky and weather**: `date`, `where` and `weather` in game() set the start.
```ts
g.sky.time = '1994-10-21 18:05'; g.sky.speed = 60;      // or '18:05' on the same day; the clock runs 60x; g.sky.frozen = true stops it
g.sky.sun.azimuth; g.sky.sun.altitude;                   // where it stands: heading and degrees above the horizon, at once after setting the time
g.sky.change('storm', 20);                              // clear hazy broken overcast rain storm snow fog, over 20 s; can be waited for
g.sky.glow = 0.15;                                      // town light on the clouds: 0 wilderness, 0.03 suburb, 0.15 big city
g.sky.haze = 0.02;                                      // smoke or mist besides the weather: beams become visible. 0.1 is thick
g.sky.hazeTint = '#d8b98a';                              // dust in the air instead of mist
g.sky.heat = 0.8;                                       // hot air over the ground, 0..1: far things swim, far roads mirror the sky. By itself from sun and season
g.sky.moonlight = 20;                                   // nights are lifted (9) so they can be played, 1 is the real, black thing. Whoever hides with the lamp out needs 20: trunks, a cabin, something that moves
if (g.sky.night) ...    g.sky.wind.speed    g.sky.wet    g.sky.falling
```
Materials can answer light in special ways: `material.userData.surface = { retro: 1 }` road signs and number plates (they burn out white in a lamp; a marker that must keep its colour: `retro: 0.09`, roughness 0.15 and a dark colour), `{ thin: 0.6 }` leaves lit from behind,
`{ thin: 0.5, lets: 0.4 }` lampshades and net curtains (lets = share of light that passes), `{ skin: true }`, `{ sheen: 0.5 }` cloth, `{ keen: true }` a lamp so small or far away that it covers less than a dot and has to be seen all the same (tail lamps have it; a ball 20 cm in radius with `emissiveIntensity: 6000` is found at night from 300 m, in rain as well); `material.userData.glass = true` a window pane (roughness = dirt). Changed later, `surface` counts once you say `material.needsUpdate = true`. What one sees through (glass, smoke) and what is solid cannot share one mesh.

**What your own meshes cost** Each is a draw of its own and one more thing for the rays: a thousand boxes that stand take 1.7 ms of every picture, a thousand that move 5, and a picture has 16.
Many of the same: one `THREE.InstancedMesh` (a thousand take nothing one can measure) or `g.props.scatter`. What never moves by itself: one geometry. What looks alike: one material for all.
Grass, cables, crumbs: `mesh.userData.rays = false`: drawn and lit as ever, but it throws no shadow and no mirror shows it. `'only'` is the other way round: never drawn, but it shades and shows in mirrors, a plain stand-in for something fine.
`material.userData.surface = { noShadow: true }`: shows in mirrors and stops no light, as the glass round a lamp.
Water, cloth, a rope: move the corners of the one geometry you have and mark them (`position.needsUpdate = true`, `geometry.computeVertexNormals()`): light follows by itself, 20,000 triangles in 2 ms. A new geometry in every step, or other triangles, costs ten times that; a trail that grows by `setDrawRange` on the ground does without rays (`rays = false`).

**What does not come in triangles**, a tornado, an aurora, a wall of rain far off: a pass of your own over the lit picture, `g.scene.userData.passes = [{ run(enc, p) { ... return true; } }]`. The folder tests/labs/funnel has a whole one to copy, a
tornado in forty lines: its shader has the camera, the sky and how far one sees in every dot.

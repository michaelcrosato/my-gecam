# g.ui - what is written on the screen

Two layers. **In the picture** (stamps, captions, speech, readings) goes through the tape and is in saved clips. **Over the picture**
(goal, messages, prompts, questions, all screens) stays sharp and is not. Title, how to play, pause, settings, results, credits and
the phone layout are there already: do not build your own.

```ts
g.ui.goal('Find the three reels');                    // under 60 letters; shown a while when it changes and again in the pause menu
g.ui.tell('Hold {crouch} to hide', { title: 'Tip' }); // {action} becomes the player's own button, key or touch picture
g.ui.caption('Sgt. Ray Moss', 'Patrol, 3rd district'); // name or place, in the style of the programme; can be waited for
g.ui.subtitle('Did you hear that?', { who: 'Owen' }); // closed captions; person.say() does this by itself
g.ui.gauge('battery', () => g.player.torch.battery, { warn: (v) => v < 0.2 });
g.ui.gauge('rounds', () => g.weapons.current?.rounds ?? 0, { label: 'RDS', warn: (v) => v < 4 });
g.run(function* () {
  const pick = g.ui.ask('Open the door?', { open: 'Open it', leave: 'Leave' }, { seconds: 8 });
  yield pick;                                         // pick.value: 'open', 'leave', or null when the time ran out
});
```

| call | options and defaults |
|---|---|
| `tell(text, o)` | `seconds` (by length), `title` |
| `caption(title, sub, o)` | `style` news, cops, documentary, race, home (follows the camera), `seconds` (about 4) |
| `subtitle(text, o)` | `who` (named only when viewers cannot see who speaks), `seconds` = length of the voice |
| `gauge(id, read, o)` | three at most; `null` removes. `battery`, `light`, `tape` have a picture. 0..1 with `bar: true` draws a bar; `label`; `warn` blinks |
| `ask(question, answers, o)` | 1 to 6 answers `{ id: 'text' }`; `seconds`. The player's own controls rest meanwhile |
| `draw((c, time) => ...)` | your own drawing before the tape, every picture, 720 x 480. Pixels are narrow: `c.scale(1.125, 1)` first makes it 640 x 480 with round circles. Strokes under 3 units do not survive the tape |
| `race(() => ({ ... }))` | motorsport graphics, below |

**Date stamps** belong to the camera: `g.cam.stamp('camcorder')` REC, counter and date; `'dashcam'` big clock with M and L; `'cctv'`
camera name and date, `lines: () => ['CAM 03 LOBBY']`; `'bodycam'` one line, `lines: () => ['UNIT 2217']`. `corner: 'tl' | 'tr' | 'bl' | 'br'`.
Captions, speech and readings keep clear of them.

**Racing**, asked ten times a second; leave out what you do not need. Your row stays visible in a long list. Japanese text is fine:
```ts
g.ui.race(() => ({ lap: [3, 12], position: [2, 8], time: '1:42.7', speed: car.kmh,
  rows: order.map((c, i) => ({ place: i + 1, name: c.name, gap: c.gap, you: c === car })) }));
g.ui.caption('湾岸線 最終対決', '午前0時43分', { style: 'race' });
```

**Title, results and captions share one look**, picked from the camera and the controls. Choose with `style` in game():

| style | looks like | picked for |
|---|---|---|
| `tape` | cassette label, handwritten | hi8, vhs |
| `evidence` | police label, typed | dashcam, cctv, shooter |
| `race` | Japanese street-race video | onboard, drive |
| `film` | documentary title card | film16, film16color |
| `station` | local television, channel on the sign (`station: '6'`) | betacam |

Results come from `g.end({ won: true, title: 'You got out', lines: ['4 of 5 found', 'Seen twice'] })`: four lines at most.

**Phones**: thumb controls follow from `controls` and from what your game reads; your own button actions get a button. Things to use pop
up next to the thumb. Cars accelerate by themselves. For shooting, say who the enemies are, or thumbs have to pull the trigger:
`g.ui.targets(() => suspects.filter((p) => p.alive && !p.surrendered))`. Never put bystanders in that list.

**Listening player**: `g.ui.voice` is how loud the player is at the microphone, 0..1. Reading it adds the switch to Settings; it stays 0
until the player turns it on, so the game must work without.

**Autopilot**: on the title screen questions answer themselves with the first answer after a moment; `g.ui.answer('leave')` picks another.

Mistakes people make: long goals (nobody reads while running), a `tell` for what a prompt already says, `gauge(id, value)` instead of a
function, calling `caption` for speech, reading `pick.value` before `yield pick`.

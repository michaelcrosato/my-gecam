# Building a part of the engine

Read `docs/DESIGN.md` first. This page is how work on a part is done and when it counts as finished.

## Who owns what

You own the folders named in your task and nothing else. Other people are editing the rest of this tree at the same time.

- Need a change in a folder you do not own? Work round it, and list the change you want in your final report.
- `engine/src/index.ts`, `engine/src/engine.ts`, `package.json`, `GUIDE.md` belong to the lead. Your part exports one class or
  factory from `engine/src/<part>/index.ts`; the lead wires it in.
- Type errors in other folders are not yours. `npx tsc -p . | grep engine/src/<part>` must be empty for yours.
- Do not commit, push, install packages or touch files outside the repository, except your own scratch files under `.work/<part>/`.
- Stop every browser and server you start. Only ever stop processes you started.

## What a part delivers

1. **Code** in `engine/src/<part>/`, following the conventions in `DESIGN.md`. Every public call checks its input with
   `options()` / `choose()` and explains mistakes. No dead options, no stubs, no "TODO".
2. **`engine/src/<part>/HELP.md`**, printed by `gecam help <part>`: at most 70 lines, for an agent who will never read your
   source. Exact calls with real arguments, the ids or kinds it accepts, defaults, one short complete example, the mistakes people make.
   TypeScript reads every example and every call named in the text (`tests/tools.test.ts`): `dale`, `car`, `place`, `home`, `lamp`, `race` are there what they seem to be, other unknown names are anything.
3. **A lab scene** `tests/labs/<part>/game.ts` that shows the part at its best and its hardest. It is how you look at your work.
4. **Tests** `tests/<part>.test.ts` (Node's own test runner, no browser unless truly needed): behaviour, limits, error messages.

## The loop

```
node tools/gecam.mjs shot tests/labs/<part> --at 1,3,6        # pictures at those seconds, as one contact sheet
node tools/gecam.mjs film tests/labs/<part> --from 2 --to 6   # a strip of frames, to judge motion
node tools/gecam.mjs play tests/labs/<part> --seconds 60      # the autopilot plays; errors, timings and events
```

All tests: `./gecam test` (with a graphics card), `./gecam test --soft` (without). `--part 2/8` runs an eighth of them, as GitHub does; the parts are cut by
`tests/times.json`, seconds per file without a card, which `GC_TIMES=$PWD/tests/times.json ./gecam test --soft` writes anew. A change to the light or the
camera shows in games that were made before it: play a few of them again (`gecam play`) and look, before and after.

What tests without a card do not have in common with a machine that has one: a picture takes about half a second, so wait for what should happen (`until` in `tests/window.test.ts`), never for so many
milliseconds; light, clips and much else are those of a weak machine (`engine.low`); and a floor of 300 m in one piece is drawn a pixel and a half too low now and then, and is black in that picture.
Pieces of 75 m are exact: `new THREE.BoxGeometry(300, 1, 300, 8, 1, 8)`. What is about sizes, order and what stays on the card needs no picture at all: `tests/card-lab.ts` runs the real engine in Node.

Whatever lies in the picture or over it is looked at in more than one window: `--size 2100x900` and `--size 390x844`, a phone held upright. Look at every picture you make at full size. Then say what gives it away as computer-made, fix the worst thing, and look again.
Do this until you run out of things a stranger would notice, not until it works. The real stills to compare with are in
`reference/` (private: never copy, commit or publish them). Judge motion from strips, not single frames.

## A new movement

How one is put together stands in "How people move" of `DESIGN.md`. The way to one more:

1. **Is it there?** `./gecam find ... --kind move --look`. What people ask for and nobody can do yet is listed with its reason in `tools/moves/missing.mjs` (`./gecam help moves missing`): a good place to begin, and whoever makes one takes its row out. Often two that exist, one after the other, are what you want: try the lines with `./gecam look --code "yield joe.act('knock', { on: door }); yield joe.goTo([0, -4])"`, a second each, no game needed.
2. **By hand or recorded.** What hands and head do (a salute, tying a shoelace) is quickly set by hand: `keys`, and it fits everybody. What the whole body does wants a recording: `library/make/people/more.mjs` says how one is cut from the free sources, its job stands
   in `library/make/people/moves/<set>.json`. A recording that no record names wants a line in `tools/moves/spare.mjs` (where one sees it, or what is better), and so does a call for people that shows nothing: `tests/moves-whole.test.ts` finds both. Where no single recording shows it (a fist that meets a chin, a fall and getting up again), `cutting.mjs` beside it joins, mirrors, bends and places two people; `moves/fight.mjs` is made with it. Free licences only, named in `library/people/LICENSES.txt`. Nobody is recorded from videos.
3. **The record**, in `engine/src/people/moves/<set>.ts`; the words are explained in `kinds.ts`. `about` says what one sees, in plain words. `code` is a line that runs on the bare stage of the tests as it stands. Hands that touch something say so (`touches`, `spot`, `duet`): a recording
   alone is always a few centimetres beside it, and on somebody else's body a hand's breadth.
4. **What one hears of it**: `sounds: [['knock', 0.95, 1.21], [[0.4, 1e9], 'snore']]`: the seconds, and a word of `moves/heard.ts` (a man's or a woman's voice, by the ground, by what he holds) or the id of a sound. `node tools/moves/hear.ts <name>` says when hands meet, a fist stops, a tool strikes,
   somebody lands. Better none than a wrong one, and none for what a thing plays itself (a camera, a telephone, a piano). A sound we do not have: a line in `library/make/sounds/moves.py`, then `pack.py --add`; its licence is read at its source, and where it could not be, it is not taken. `tests/moves-sounds.test.ts` listens.
5. **How people ask for it**: ten phrases in `moves/asked.ts`, with words that are not in the record: slang, the situation, what a grandmother would say. `npx tsc`, then `./gecam find` with a phrase of your own.
6. **Where one sees it**: a spot on the lot, `games/backlot/homes.ts`, or better in a scene of `games/backlot/scenes/`. `node tools/moves/lines.mjs` writes the lines for the lot anew. `node tools/moves/places.mjs lawn,sofa` photographs places from where the visitor stands: no wall, no beam before them? All 180 of them take two minutes.
   Whoever asks for a movement in the game is taken to where it has a scene of its own, or else to its line of code, in the place that `BEST` names if there are several; `stage.ts` turns whoever needs nothing of the place towards him and lets those who go far cross his picture, and `follow.ts` holds the
   camcorder on them until he turns himself. `node tools/moves/places.mjs --moves <name>,<name>` photographs exactly that. Do it: too dark, too far, from behind, hidden by a sign, no test says so.
7. **Watch it**, on a man, a woman and somebody big: `./gecam look <name> --who man_heavy_coat`. Then `node --test tests/moves.test.ts tests/backlot.test.ts`: they fail as long as one of these steps is missing, and when something leaps, slides or stays short of what it should touch.

## The bar

- **At a glance, real.** Next to the reference stills, a stranger should have to look twice. Correct sizes and proportions, real
  light levels, nothing perfectly clean, straight, new, evenly spaced or repeated where one can see it.
- **One line is enough.** The shortest call gives the good version. Agents pay for every line they write and every line they read.
- **Same seed, same result.** Use `g.rng` or a fork of it. Never `Math.random`, `Date` or `performance.now` in game logic.
- **Fast.** The whole frame has 16.6 ms on an RTX 4070 and phones exist. Say what your part costs, in ms on the processor and on the card.
  Allocate nothing per step in code that runs every step. What makes a picture dear or late, and what was found not to help: "What a picture costs" in `DESIGN.md`. Measure before and after: `./gecam speed games/<name>` writes
  `out/speed.json`, and `--than` compares with it. The lows count more than the mean.
- **Small.** Everything a game uses is packed into one HTML file. Reuse library assets, share textures, instance repeated things.
- **Playable.** This is a game engine: things must respond at once, be fair, and never trap the player.

## Words

Everything is written in English. Translations come after a text is final, by the rules of https://52in1.com/lib/hub/languages.md, and lie beside what they translate: `library/words/<code>.json` for the engine's own lines, once for all games, and
`games/<name>/words/<code>.json`. `./gecam translate engine` (or a game) hands out what is missing in each language with rules, brief and notes, `--add` checks what comes back, every build puts what fits into its page, and
`tests/translate.test.ts` says what is missing since an English line has changed. Nowhere else is there a word of another language. For every text:

1. Write plain English in the code. It gets to the screen through `show(kind, text)` (`core/tongue.ts`), as late as possible but before anything is measured. How long a text
   stays, its voice, its sound and the journal are worked out from the English one, so that a run is the same in every language.
2. Every word the engine itself shows is a line of `core/own-lines.ts`: id, the text letter by letter, a note, the room it has. Texts of the dev mode and of the page that says how a game was made
   get ids that begin with `dev.`: 52in1 has nobody translate those. `tests/words-engine.test.ts` names the ones that were forgotten.
3. Whole sentences with blanks in them, never glued from pieces; in each at most one number that counts, with the forms `one` and `other`; a button is `{interact}`. Names that players have
   given themselves go through `tongue.stranger(name)` before anybody else gets them: nobody translates those, and a brace in one is no button.
4. A text goes into the page as text (`textContent`, or `escape` before `innerHTML`). Capitals with `tongue.upper`, rows broken with `tongue.words`, widths measured (`fit`, `romWide`) and
   never counted in letters. Fonts through `fit` or `fontOf`: they know what each lacks. Whoever sets single words says in which line they stand (`line`), or half of it gets other letters. `tongue.guide(el)` turns a part of the page that holds words; what changes sides with them stands in `OTHERS`
   of `ui/css.ts`. The world, the thumbs' controls and race boards stay where they are.
5. Look at it with `--lang en-XA` (every word has accents and every `[` its `]`), `zh-XC` (no `?`, no empty box, nothing sticks out) and `ar-XB` (text and menus run from right to left).
   `tests/words-screen.test.ts` looks as well: at every page and every kind of text (`tests/games/words`; a new kind gets a scene there), and `tests/words-runs.test.ts` at nine runs of
   five of the games and at one of each that two can play.

## Reporting back

Say what works, what it costs, what you looked at and what still gives it away, plainly. If something failed or is untested, say so.
List changes you need in other parts as exact requests: file, what, why.

## Wanted later

- **Guns and blasts damage cars.** Today they leave their marks on a car and take nothing from `car.damage`; only crashes do. Wanted by the owner, as a feature of its own, because it changes how games play. What is there to build on: `damage`, `broken`, `wrecked` and what they
  do to engine, lamps and glass (`vehicles/`), the hit that `weapons.onHit` reports with its `vehicle`, and `weapons.blast`. To decide: how much each gun does, whether tyres can be shot out, and whether games that exist keep cars that hold. Then the sentence on `blast` in `contract.ts` goes.

## The page in the Lab of 52in1

`lab/` is gecam's own page at [52in1.com/lab](https://52in1.com/lab#/play/gecam): a menu beside footage of the games, and the finished games behind it. A new build of it: `./gecam package` for BACKLOT and
each of the seven games (BACKLOT's page is 95 MB, and node wants room for it: `NODE_OPTIONS=--max-old-space-size=7000`; GitHub, where that site lies, takes no file of more than 100 MiB), `./gecam build games/interview`, `node lab/film.mjs <name>` for footage that has changed (without names: all of it, a quarter of an hour), `node lab/make.mjs`. What stands in `lab/PACKAGE/` afterwards takes the place of
`games/gecam/` over there, whole. Films are fetched and handed to the page as blobs, because that server sends no parts of a file and Safari plays nothing without them. The page speaks the languages of the games and hands the one it was asked for on to them
(`?lang=`): `node lab/words.mjs` says which of its lines are missing in which, and takes them; titles come from the games' own lists.

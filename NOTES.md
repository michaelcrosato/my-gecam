# Photoreal people on camera: a working start

Two people who do not exist, each made from one generated picture, stand in a scanned rail yard and answer questions. They talk, blink, look at whoever holds the camera, gesture and walk, by
day and at night by the camera's own lamp. They move with **my-gecam's own recorded movements** and speak with its voices. Seen through the camcorder they pass for real footage. This folder
is everything needed to see that, take it apart, make more people and build them into the engine. It is a study, not a part: reuse what helps.

**Newer than the first version of this folder** (25 December, evening): the mouths open and shut properly, the eyes stay on the lens, faces are lit cleanly at night, and both people now hang
on the engine's own skeleton (Rocketbox, MIT) instead of SMPL-X, so they are in here, finished. The page is live in 52in1's Lab: https://52in1.com/lab#/g/interview-tape

**Look first** at `pictures/`: `next-to-the-engine.jpg` is the reason for all this, `talking.jpg` and `mouths.jpg` show how far a mouth gets, `the-engine-starts-at-night.jpg` is one take under
two lamps, `day-and-night.jpg` the same man in both lights, `both-from-all-sides.jpg` both people as they come out of the scripts (last column: saying something, eyes shut).

| | |
|---|---|
| `make-person/` | Photo in, person out. `setup.py` once (9 GB), then as below. `clips.mjs` reads the engine's movements, `skin.mjs` one of its bodies |
| `demo/` | The page: three.js 0.188, WebGPU only. `npm install && npm run build` writes `interview-tape.html`, `npm test` tries every control. `tools/film.mjs` takes pictures with no browser |

Another person takes 2.5 minutes without a graphics card (`ENGINE` is the my-gecam folder; it is found by itself when this lies inside it):

```
node --experimental-strip-types make-person/clips.mjs moves.json m_gestic_talk_neutral_01 m_gestic_talk_neutral_02 m_gestic_talk_relaxed_01 m_gestic_talk_nervous_01 m_idle_neutral_01 m_idle_look_around_01 m_gestic_shrug_01 m_walk_slow_01
node --experimental-strip-types make-person/skin.mjs man_checked_shirt rig.json          # needs three.js beside it: npm install three
make-person/.venv/bin/python make-person/person.py all make-person/example/man.jpg man
make-person/.venv/bin/python make-person/person.py look man rig.json                     # look at make-person/out/man/look.png
make-person/.venv/bin/python make-person/person.py pack man moves.json rig.json          # make-person/out/man/man.bin and man.json go to demo/data/
```

## The recipe

1. **A picture** of a whole person, from any image generator. This decides most of how real it looks (below).
2. **Cut out** (`person.py cut`), then **LHM** (one photo -> 40,000 soft blobs, "Gaussian splats", hung on the 55 joints of the SMPL-X skeleton).
   The whole chain takes 2.5 minutes on two processor cores with 8 GB of memory and no graphics card.
3. **Give him the engine's bones** (`other_bones()` in `person.py`): one of the engine's own bodies is pulled over the blobs, joint by joint, until the two fit, and every blob takes its joints and
   weights from the skin nearest to it. Elbows, wrists, knees and ankles land about 2 cm from where SMPL-X had them, and in the film no difference shows.
4. **Move him** with ordinary bone skinning. The engine's canonical skeleton has the same rest pose as SMPL-X (T-pose, Y up, faces +Z, left is +X,
   no turns), so its rotations go straight in. `MAP` in `clips.mjs` is the joint order. Only change: upper arms 0.1 rad further out, he is wider.
5. **Draw** the blobs back to front, once per exposure, as linear light, **before** lens, exposure, sensor and tape. The camera simulation must get him the
   same way it gets the place. Laid over the finished picture he looks pasted on.
6. **Ground him**: soft contact shade under feet and legs. Without it he floats.

### The picture

- What worked: *"amateur snapshot photo, full body, an ordinary heavyset 50 year old man, [clothes in detail], standing facing the camera, whole body from head
  to shoes in frame, arms hanging loosely at his sides with a small gap to the body, feet apart, plain pale wall behind, flat overcast daylight, muted colors,
  1991, disposable camera photo"*. The first try, a clean studio portrait, gave a clean studio person who looked computer-made.
- Flat light matters twice: the photo's light stays in his colours, so a shaded cheek stays shaded under every lamp.
- Ask for hands visible and off the body, feet apart, nothing cropped. It forgives a lot, though: `example/woman.jpg` ignored all of that
  (hands in her pockets, legs crossed). Arms, legs and long hair came out right. Only her fingertips had taken the blue of the jacket, and `person.py` repairs that now.
- LHM invents the back. It is plausible, never detailed.

## In numbers

| | |
|---|---|
| One person | 38,780 blobs, **0.89 MB** in the file (the engine's mesh people: 0.28 to 0.75 MB) |
| Data per blob | place 3x16 bit, shape 6x16 (Cholesky factor), opacity 8, colour 3x8, 4 bones + 4 weights, surface direction 3x8 |
| Exposures | up to 16 per picture. Each blob's movement between two exposures and the lens's blur are folded into its 2D shape, so a few already look smooth (the page starts with 8) |
| Order | sorted once per picture on a worker thread, for the middle exposure |
| Frame rate | **never measured on a graphics card.** All tests here ran in software. Measure first |

## How the code does it (`demo/src`)

- `splats.js`: `unpack` (the file format), `projection` (WGSL: blob -> ellipse on the picture), `YARD` in it: skinning, contact shade, the lamp and his shadow.
- `body.js`: movements at 30 a second, cross-fades, walking at the speed of the recorded step, head turned to the lens, bones into a 165x3 texture (last picture, this one).
- `camera.js`: the camera. `fnHide` puts the mosaic over the face **on the light, before the tape**, so the tape smears the mosaic too, as in real broadcasts.
- Blending happens in display space (that is how blobs are trained) and is turned back into light afterwards. Blending in linear light makes dark fringes.
- **Light at night**: every blob knows which way its surface looks, so a lamp lights it like any surface: `colour^2.2 * N.L * falloff`. `facing()` in `person.py`: the body mesh
  underneath, plus the blob's thin side for folds in clothes. On the face take it from the face's own depth, seen from straight ahead and blurred by 5 mm: every wrong direction there shows as a
  bruise. His shadow on the place: 14 capsules. A second lamp (the cab of the locomotive) works the same way.
- **Eyes**: worked out from where the head really is after the movement, not added to it (`pose()` in `body.js`). Somebody who looks past the lens looks dead.
- `talk.js` is the interview: a list of lines and things that happen. `sim.js` has a camera operator who films by himself.

## What still gives him away, or was not tried

- **Mouth and eyes** (`alive()` in `person.py`). LHM's faces are masks: opening the jaw joint only stretches the skin. What works: find the line between the lips in the picture (the darkest way
  from corner to corner), change the bone weights hard along it, but let both lips hang on the corners, so that the mouth opens like a lens. Behind it a thin dark sheet, folded up at rest and
  stretched between the lips as they part, and the edge of the upper teeth. Dark blobs anywhere else shine through the lips. The eyes are found too, and turn into lids for a blink. The last
  column of the file, `part`, says which blobs those are: 2 is only there while the mouth is open, 3 takes the colour `lid` in a blink. Turn joint 22 by 0.005 to about 0.12 rad with the
  loudness between 250 and 1,100 Hz. There are no shapes for single sounds yet, no cheeks and no brows: that is what is missing most.
- **Hands** are soft and fingers merge up close. **Faces** hold to about head and shoulders at camcorder sharpness, not closer.
- **Direct sun** was not tried, only open shade and a lamp. Real scene light, shadows of other things on him, fog between him and the lens: not built.
- **Being hidden** by things in front: not built, everything here is blobs. In the engine they must be tested against its depth.
- **Long coats and skirts** follow the nearest bones: not tried. Neither was **more than one person** at once, sitting, lying or holding things.

## Thoughts for the engine (not orders)

- `standIn()` in `engine/src/people/load.ts` already gives the ray tracer a simple body. Keep it for shadows and reflections of blob people, and hide it from the lens.
- Light: either sample the scene's light at a few places on the body and light the blobs with their directions, or draw them into the G-buffer (colour, direction, depth, motion)
  so the engine's own light, fog and lens treat them like everything else. The second is more work and would settle hiding, shadows and fog in one go.
- Near the lens blobs, further off the mesh people, far away the crowd. Same clothes and build in all of them, so that nobody changes when they step closer.
- One picture is one person. Other colours of the same clothes are cheap; a new face costs 0.9 MB in every game that uses it.
- Newer than LHM and worth a look on a machine with a graphics card: **LHM++** (github.com/aigc3d/LHM-plusplus, open since March 2026): several photos of the same person,
  160,000 blobs. It touches up its pictures with a small neural network, which a game can't easily run, so check how the plain blobs look.
- Scanned places work the same way (the yard: 263,326 blobs, 6.6 MB, with a height map of the ground for his feet in `yard.json`). They only hold up near where the scan was taken.

## Never commit

- `make-person/weights/`, `make-person/out/` and `.venv/` (git ignores `reference/`, where this folder belongs). They hold parts of the **SMPL-X** body model, whose licence is for non-commercial
  research and forbids passing it on. A packed person made **with** a `rig.json` holds none of it, only the engine's own joints and weights; one packed without still does.
- LHM itself still thinks in SMPL-X while it works. Whether people made that way may be used to sell something is a question for the owner. **MHR** (github.com/facebookresearch/MHR, Apache 2.0) has
  conversion tools for it and may be the clean way out; it was not tried.

Sources: rail yard: "Train" from Tanks and Temples (Knapitsch, Park, Zhou, Koltun 2017, CC BY 4.0) as trained with 3D Gaussian Splatting (Kerbl and others 2023), changed here.
Movements and skeletons: Microsoft Rocketbox (MIT). Voices: Chatterbox Turbo (MIT), his lowered. Picture: RealVisXL V5.0 Lightning. LHM code: Apache 2.0.

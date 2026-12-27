# gecam person - somebody new, from one sentence

The library comes first: `./gecam find farmer, woman coat --kind person`, then `./gecam person look ranger`. Somebody new is for a part that nobody there fits. He costs four pictures of Codex and
about eleven minutes, and can do all that the others can. Only grown-ups, and only invented ones. (The very first time 2.5 GB of tools come into `.cache/person/`.)

**A good sentence** names everything there is to see. What it leaves out is made up, and never the same way twice:
- man or woman, the age in figures, height, build: "a tall, lean man of 62, a farmer" ("a farmer of 62" may get the body of a woman)
- face and hair: "a long weathered face, a thick grey moustache, short grey hair"
- every garment from head to foot, with cloth, colour, wear, and how it is worn: "a tan canvas work coat with a brown corduroy collar, buttoned to the chest, over a red plaid flannel shirt,
  worn blue jeans, scuffed brown leather boots"
- what is NOT there, or the picture adds it: "a faded green cap with nothing written on it", "bareheaded", "clean-shaven", "open collar", "no glasses"

Old and worn is easier to believe than new. Uniforms get blank patches and a plain wreath on the cap, whatever you write: they must not be real ones. `--note "..."` adds something for the pictures
alone, mostly where the body shows something else: `--note "The hat covers all of his hair: its ear flaps lie where the guide shows curls."`

**The body decides the outline**, not the words. He is photographed over somebody of the library and keeps the size, the build, the hair, the hat with its brim, the hood, the skirt, the length of the
coat; words only change what lies on that. The closest body is taken and named in the first line, with others that would do. Look at it before you spend four pictures (`./gecam look man_denim_cap`),
and take another one with `--body`:

| for | a body that has it |
|---|---|
| cap with a peak | `man_denim_cap police_blue_shirt soldier_cap_woodland police_patrol` |
| knitted cap | `man_heavy_coat man_checked_shirt` |
| fur hat with ear flaps | `paramedic man_track_jacket`: their hair has the shape |
| hood down on the back | `man_hoodie woman_leather_jacket` |
| thick jacket | `paramedic firefighter farmer` |
| long coat, robe | `man_heavy_coat doctor woman_blue_blouse woman_skirt_suit` |
| skirt, dress | `woman_skirt_suit woman_blue_blouse woman_party_curls` |
| hard hat, apron, shorts | `worker_tool_belt`, `cook`, `runner` |
| fair hair | `woman_pink_blouse woman_short_blond`: on another body it comes out dark |

Nobody there has a hat with a wide brim: a cowboy's comes out as a cap.

**How long**: five minutes for Codex and six on eight threads of the processor, up to 5 GB of memory, no graphics card. One person at a time has the processor. If others are being made on this
machine yours waits for its turn and says so: behind three of them it has taken 33 minutes. Let it run in the background and write on, with somebody of the library in his place. What has been
photographed stays: if it stops, the same command goes on from there. Without Codex it names the request and the pictures for any other image generator.

**Look at him** at full size, at all the pictures the command names in the end. `./gecam person look trucker_joe` films him again: near, talking, walking, by lamp, from behind, sitting, and close
while he speaks. In `body.png` a skirt or a long coat tears between the legs in a long step; the engine closes it, so judge that in the film. What to do about a mistake:

| what is wrong | what helps |
|---|---|
| an extra pocket, another pattern from the side | `--again sides` (all four pictures anew) or `--again corners` (three of them) |
| another face or ear from the side | `--again head` |
| fingers | `--again hand` |
| the outline: brim, hem, hair | another `--body` |
| a garment | say it in the sentence, with the same `--id` |
| `garments.png`: a belt is green with the shirt, a coat blue from the hip down | `garments.json`, below |

Neither of them costs you the one you had: he stays beside the new one. `./gecam person back trucker_joe` brings him back, photographs and sentence too; once more, and the new one is there again.

**What a dye takes.** Games give people other clothes by dyeing them: the top, trousers or skirt, shoes. The maker finds out by itself which is which, and in `garments.png` you see it: green, blue, red,
and everything else in its own colour. Whoever comes out in rags is never dyed (`wear: "none"` in his entry), and it says so. If you see better, write it down in `.cache/person/work/trucker_joe/garments.json`
and call `./gecam person dyes trucker_joe` (10 seconds, nothing else about him changes). Each line: what it is, from which height to which, in metres above the ground.
```
[["top", 0.62, 1.55],                                          a long coat, down to its hem
 ["trousers", 0.1, 0.62],
 ["none", 0.94, 0.99, {"light": [0, 30], "last": true}]]       a belt: only what is dark (0 black, 100 white) in this strip
```
More words for the braces, such as `tilt` for a belt or `turn` for what is only in front, stand at the top of `tools/person/garments.py`, with the people of the library as examples.

**Where he is**
```
library/people/trucker_joe.blobs         he himself, 0.45 MB, with his entry in library/index/people.json: both belong into the repository
.cache/person/work/trucker_joe/sides     the photographs: photo.png, guide.png (what it was made over), ask.txt (what was asked); also corners, head, hand. Something odd? Look here first
.cache/person/out/trucker_joe/           body.png and close.png, him in flat light; garments.png, what a dye takes; before/ is the one before him
```
In a game: `g.people.add('trucker_joe', { at: [0, -3] })`. The tape hides his face until you say `signed: true`, or `faces: 'shown'` in game() for everybody: `./gecam help camera`.

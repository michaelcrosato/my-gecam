# Which licence applies to what

Copyright 2026 the gecam authors.

| what | licence | what it asks of you |
|---|---|---|
| everything not named below: `engine/`, `tools/`, `tests/`, `docs/`, `bench/`, `games/`, the guides | [Apache License 2.0](LICENSE) | Use it for anything, change it, sell what you make, open or closed. Pass the licence on with it: the packer puts it into every `game.html` by itself |
| `tools/templates/`: the starters that `./gecam new` copies | [0BSD](https://opensource.org/license/0bsd), no conditions | nothing: your game is yours from its first line |
| `tools/hub/`: 52in1's session client, its harness and its checker, unchanged | MIT, the 52in1 authors (`tools/hub/LICENSE`) | keep the notice; the packer does |
| `library/`: models, people, sounds, pictures, movements, fonts | each item its own: CC0, CC BY, MIT, OFL and a few others, written beside it in `library/index/*.json` | name those who must be named. The credits screen of every game does it by itself: leave it in |
| `library/clips/`: how our people move, recorded from real ones | fifteen sources: CMU (free for research and commercial projects, not to be resold as data), Microsoft Rocketbox and Harmony4D (MIT), 100STYLE, RoboMoCap, SAM, DeepDance, the fourMs Lab and RITMO in Oslo, the cyclists of P. Kyriakou and others, the VR-Together scenes (all CC BY 4.0), ACCAD (CC BY 3.0), hhtools Parkour (Apache 2.0), Quaternius (CC0) | `library/people/LICENSES.txt` says who recorded which clip, in the words they ask for. A game's credits screen names those whose clips are in it |
| three.js, esbuild, TypeScript and the other packages | MIT, Apache 2.0, BSD: see their folders in `node_modules/` | the notices of what ends up in a game are on its credits screen |

**A game made with gecam is its author's.** It may be closed and it may be sold.

What others send in for this repository comes under the same Apache License 2.0 (its section 5), so nobody has to be asked before the project goes on under other terms.

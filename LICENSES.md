# Which licence applies to what

Copyright 2026 the gecam authors.

| what | licence | what it asks of you |
|---|---|---|
| everything not named below: `engine/`, `tools/`, `tests/`, `docs/`, `bench/`, `games/`, the guides | [Mozilla Public License 2.0](LICENSE) | You may use it for anything and sell what you make. If you change one of these files and give the result to others, also as part of a game, they must be able to get your version of that file |
| `tools/templates/`: the starters that `./gecam new` copies | [0BSD](https://opensource.org/license/0bsd), no conditions | nothing: your game is yours from its first line |
| `tools/hub/`: 52in1's session client, its harness and its checker, unchanged | MIT, the 52in1 authors (`tools/hub/LICENSE`) | keep the notice; the packer does |
| `library/`: models, people, sounds, pictures, movements, fonts | each item its own: CC0, CC BY, MIT, OFL and a few others, written beside it in `library/index/*.json` | name those who must be named. The credits screen of every game does it by itself: leave it in |
| three.js, esbuild, TypeScript and the other packages | MIT, Apache 2.0, BSD: see their folders in `node_modules/` | the notices of what ends up in a game are on its credits screen |

**A game made with gecam is its author's.** It may be closed and it may be sold. The engine inside it stays under the MPL, and players are told where its source is:
the credits screen and the first lines of `game.html` say so. That is all the MPL asks as long as you have not changed the engine.

This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at
https://mozilla.org/MPL/2.0/.

# gecam

A first-person 3D game engine for AI agents. Every game it makes looks like real camera footage from the 1980s and 90s, because
the camera is simulated, not imitated: traced light, a lens, a sensor, electronics that adjust late, tape or film, a microphone,
and the body or mount that shakes them all.

![Ten moments from five games: a stairway on a camcorder, a police raid, Tokyo at night, a cockpit in Alaska, a man who looks for Bigfoot](docs/img/five-games.jpg)

These five games were made by fresh agents who had nothing but this engine and one page of guide. The same briefs, given to agents without it, cost two and
a half times as many new tokens, and the games were poorer ([how it was measured](bench/README.md)). To play them: `./gecam build games/tape4`, or `warrant`,
`wangan`, `kestrel`, `big-feet`, and open the `game.html` it makes.

Somebody who films, half a second late, and finds whoever is talking:

![Twelve moments of an interview](docs/img/interview.jpg)

A whip pan, frame by frame. Nothing in these pictures is a filter:

![A whip pan from a window to a sofa](docs/img/whip-pan.jpg)

## Start

```
./setup                                  # Node, Chrome, packages, voices: one command on a clean machine
./gecam new night-walk --like walk       # or shooter, drive, fly, camera
./gecam play games/night-walk            # the autopilot plays it and shows what happened
./gecam test games/night-walk            # one self-contained HTML file, tried like a player would
```

Agents who make games read [GUIDE.md](GUIDE.md), one page. How the engine is built: [docs/DESIGN.md](docs/DESIGN.md).

Games need a browser with WebGPU: Chrome on a computer with a graphics card, or on a recent phone.

## Licence

The engine is under the [Mozilla Public License 2.0](LICENSE): use it for anything, sell what you make with it, and share your changes to the engine's own
files. Your game stays yours, open or closed. Library items keep their own licences; every game's credits screen names those who must be named. What applies
to which folder: [LICENSES.md](LICENSES.md).

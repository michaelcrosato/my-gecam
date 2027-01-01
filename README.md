# gecam

A first-person 3D game engine for AI agents. Every game it makes looks like real camera footage from the 1980s and 90s, because
the camera is simulated, not imitated: traced light, a lens, a sensor, electronics that adjust late, tape or film, a microphone,
and the body or mount that shakes them all.

![Ten moments from five games: a wood on a camcorder, a police raid, Tokyo at night, the last mail in Alaska, a man who looks for Bigfoot](docs/img/five-games.jpg)

These five games were begun by fresh agents who had nothing but this engine and one page of guide, and have grown with it since. The same briefs, given to agents without it, cost two and
a half times as many new tokens, and the games were poorer ([how it was measured](bench/README.md)). They can be played in the browser, on a computer or a phone, in
[the Lab of 52in1](https://52in1.com/lab#/play/gecam), or made here: `./gecam build games/tape4`, or `warrant`, `wangan`, `kestrel`, `big-feet`, `night-ferry`, `lights-out`, and open the `game.html` it makes.

People are made of tens of thousands of soft points, lit, shadowed and filmed like everything else. The photographs behind them came from an image
generator: the library's cast of about seventy adults is invented, and one sentence with one command makes another. As on television, the tape hides
their faces unless you say otherwise.

They know 1226 movements, from knocking on a door to carrying something long up a staircase between two. An agent finds them in its own words, sees them, and uses them with a line of code:

```
./gecam find somebody comforts a crying friend --kind move --look      # the best matches, each with its line of code, and film strips of them
./gecam look --code "yield joe.act('knock', { on: door }); yield june.act('hug', { with: joe })"      # lines of your own, played on an empty stage in seconds
```

All of them can be seen in BACKLOT (`games/backlot`), the back lot of a film studio in 1993, where everybody is rehearsing: 190 places, some three hundred short stories, played again, slower, by somebody else or in
another mood, as you wish. Walk up to them, or drive.

![Moments from the back lot of a film studio](docs/img/backlot.jpg)

There is an open sea, and boats on it that float because the water lifts them. One walks about on a deck that heels, takes the wheel, falls in, swims, and climbs back over the rail; everybody else on board does so too.

![Six moments at sea: on deck, from a helicopter, after sunset, in the wheelhouse, a storm in a studio tank, somebody who steps off the jetty](docs/img/sea.jpg)

Two more agents who had never seen the engine built a game each on the last evening of 2026, and kept a diary of every stumble; the engine has learned from both. In one you check four cars for the last
ferry and then look for a man in the water (`games/night-ferry`), in the other an old schoolmaster walks through the dark house in his sleep and puts you to bed (`games/lights-out`, for one to four):

![Eight moments from two games: a barrier in the rain, a driver at his window, a trunk, a man in the water; a party, a drawer by torchlight, an old man with a candle who comes right past you](docs/img/two-more-games.jpg)

What every game has without a line of its own: a title that plays itself, settings, a pause with sliders for whoever is still tuning, saves, clips, a
controller held ten feet from a television, keyboard and mouse, and a phone held either way. With one line more, two to four play at one screen, and on
[52in1.com](https://52in1.com) friends play side by side, against each other's ghosts, for a short challenge, or together in one world.

The games here can be played in eleven languages: English, Chinese, Hindi, Spanish, Arabic, French, Bengali, Portuguese, Russian, Indonesian and Japanese. People go on speaking English, and everything one reads is translated, from the menus
to the captions and the letters somebody has written by hand. A game gets there without a line of code: `./gecam translate games/<name>` hands a translator what they need, and checks what comes back.

![Ten moments from ten games, each in another language: Japanese in a street race, Arabic at a barrier in the rain, Hindi, Chinese, French, Russian, Bengali, Portuguese, Indonesian, Spanish](docs/img/eleven-languages.jpg)

A fresh agent with nothing but the guide made this man from one sentence, and a television report about his letter box, which stands a little farther down
the road every morning (`games/interview`):

![Eight moments of a television report from 1991: a letter box, a farmer, a reporter with a microphone](docs/img/interview.jpg)

Another one, who had never seen the engine, was asked for a bar shortly before closing time in 1991. It searched for two dozen movements in its own words, found nearly all of them at the first try, and had this evening for seven people after half an hour
(`games/last-round`, the plainest example of a whole situation there is):

![Six moments of a bar in 1991: a quarrel, somebody who is comforted, a bag that is given back, the last one is woken and taken home](docs/img/last-round.jpg)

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

The engine is under the [Apache License 2.0](LICENSE): use it for anything, change it, sell what you make with it, open or closed. Library items keep their
own licences; every game's credits screen names those who must be named. What applies to which folder: [LICENSES.md](LICENSES.md).

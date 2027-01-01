# Games

Seven games, each begun by a fresh agent with this engine and its guide and nothing else, the first five from a brief of ten lines (`../bench/briefs`), and finished with what the
engine has learned since: several players, short challenges, rounds with friends. To play, and to see how others have done it.

| folder | what it is | camera |
|---|---|---|
| `tape4` | found-footage horror: follow the reflectors, find five things, and do not trust the radio | Hi8 camcorder in your hand |
| `warrant` | a police raid: shout, read their hands, cuff them; somebody in the house has called you | VHS from a camera on your chest |
| `wangan` | three duels on Tokyo's expressway before dawn | Hi8 beside the driver's head |
| `kestrel` | the last mail flight in Alaska: four rough strips, ice, snow and a letter | 16 mm film behind the pilot |
| `big-feet` | Dale has promised television to prove that Bigfoot exists | Betacam on a cameraman's shoulder |
| `night-ferry` | a harbour in 1988: four cars for the last boat, one driver with somebody else's papers, and then the sea | VHS from the harbour office |
| `lights-out` | New Year's Eve 1989, a power cut, and an old schoolmaster who walks in his sleep and puts everybody to bed; for one to four | Hi8 camcorder at a party |

`backlot` is a playground: the back lot of a film studio in 1993, where everybody is rehearsing. All that people in this engine can do is to be seen there, once more, slower, by somebody else, in another mood, and the slate in the
picture says the line of code that does it. `./gecam shot games/backlot --set move=yawn --at 6` shows one of them; its scenes (`backlot/scenes/`) are examples of how to put many of them together.

`last-round` is no game either: a bar in 1991, twenty minutes before it closes, seven people and two dozen movements in 200 plain lines. An agent who had never seen the engine made it in half an hour. Read this one first if you want people to do something together.

`interview` is no game: a television report of fifty seconds, only to be watched, by an agent who had the guide and one sentence about a farmer.

```
./gecam build games/tape4      # packs it into games/tape4/game.html: open that in Chrome
./gecam play games/tape4       # the autopilot plays it and shows what happened
./gecam new my-game            # a game of your own, in games/my-game
```

The guide is `../GUIDE.md`; scenes that only test the engine are in `../tests/labs`.

# Games

Five games, each begun by a fresh agent from a brief of ten lines (`../bench/briefs`), with this engine and its guide and nothing else, and finished with what the
engine has learned since: several players, short challenges, rounds with friends. To play, and to see how others have done it.

| folder | what it is | camera |
|---|---|---|
| `tape4` | found-footage horror: follow the reflectors, find five things, and do not trust the radio | Hi8 camcorder in your hand |
| `warrant` | a police raid: shout, read their hands, cuff them; somebody in the house has called you | VHS from a camera on your chest |
| `wangan` | three duels on Tokyo's expressway before dawn | Hi8 beside the driver's head |
| `kestrel` | the last mail flight in Alaska: four rough strips, ice, snow and a letter | 16 mm film behind the pilot |
| `big-feet` | Dale has promised television to prove that Bigfoot exists | Betacam on a cameraman's shoulder |

`interview` is no game: a television report of fifty seconds, only to be watched, by an agent who had the guide and one sentence about a farmer.

```
./gecam build games/tape4      # packs it into games/tape4/game.html: open that in Chrome
./gecam play games/tape4       # the autopilot plays it and shows what happened
./gecam new my-game            # a game of your own, in games/my-game
```

The guide is `../GUIDE.md`; scenes that only test the engine are in `../tests/labs`.

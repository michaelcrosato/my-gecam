# Is the engine worth it?

A fresh agent gets a brief and a folder, nothing else. One arm finds this repository in the folder, the other builds everything itself. Both run the
same model with the same tools and nobody answers questions.

```
node bench/run.mjs engine 1 --round r5       # brief 1 (found-footage horror) with the engine, in ~/gecam-bench/r5
node bench/run.mjs baseline 1 --round r5     # the same without it
```

`briefs/1` to `5` are the measure: horror with a camcorder, a police raid from the chest, street racing beside the driver, bush flying on 16 mm film, a
TV crew that films the player. `p1` and `p2` are for trying things out. `_every-game.md` is what every game must be, and is added to each. A run leaves
`result.json` (tokens, cost, minutes), the whole transcript and the finished `work/game.html`.

## Results

Claude Opus 5.6, December 2026. *New tokens* are what the model read for the first time or wrote; *all tokens* count everything it was sent again.
The games without the engine were built once, the ones with it in the fourth round, each game in one try; the sources of those are in `../games`.

| game | new tokens without | with | share | all tokens without | with | cost without | with | minutes without | with | file with |
|---|---|---|---|---|---|---|---|---|---|---|
| Tape 4, found-footage horror | 700k | 322k | 46 % | 23.9M | 6.6M | $12.96 | $4.47 | 69 | 47 | 14 MB |
| Warrant, police raid | 933k | 348k | 37 % | 29.2M | 12.0M | $16.57 | $5.82 | 85 | 73 | 17 MB |
| Wangan 0:43, street racing | 669k | 243k | 36 % | 19.4M | 4.2M | $12.09 | $3.32 | 77 | 61 | 7 MB |
| Last Mail to Kestrel, bush flying | 980k | 277k | 28 % | 38.4M | 7.7M | $19.72 | $4.36 | 86 | 57 | 17 MB |
| Big Feet, Small Town, mockumentary | 739k | 337k | 46 % | 22.8M | 5.9M | $13.66 | $4.63 | 73 | 52 | 17 MB |
| together | 4,021k | 1,528k | 38 % | 133.7M | 36.3M | $75.00 | $22.61 |  |  |  |

## How to judge

By playing, not by a model that looks at pictures. What has proved useful:

- Play both finished files with real keys, the same steps in both, and put the pictures side by side at the size of a TV.
- `./gecam play` on the source with `--pictures 24`: the whole run on one sheet. `--runs 10`: is it fair, does it end?
- Hold clean frames against real footage of the same kind, at the same size: sharpness, grain, black, burnt-out lights, colours of dusk.
- Ask the agent afterwards what cost it time and what misled it. Every round's answers have led to the next round's engine.

What each round taught is in the history of this repository; the costs of the engine arm went from 391k, 487k, 353k and 453k new tokens in the first
round to the table above, while the games grew.

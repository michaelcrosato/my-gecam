# gecam

A first-person 3D engine whose games look like real 1980s and 90s camera footage. You are its user: it is made for AI agents.

- **Making a game?** Run `./setup` once, then read `GUIDE.md` (one page). It replaces reading the source. Exact calls of each part: `./gecam help <part>`.
- **Changing the engine?** Read `docs/DESIGN.md`, then `docs/BUILDING.md`. Check with `npx tsc -p .` and `./gecam test`.

Games live in `games/<name>/game.ts`. Never commit `reference/` or anything that shows real people from other people's videos.

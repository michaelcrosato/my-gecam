# Suggestion: people who pass for real footage

From the owner, 25 December 2026. A suggestion to weigh, not an order: you are doing your own research, and this may help. Once you have taken what you need, delete this file and the
branch `suggestion-photoreal-people`.

The reference material is on that branch, so that it never weighs on main. This puts it into `reference/`, which git ignores:

```
git fetch origin suggestion-photoreal-people
git worktree add --detach reference/photoreal-people-start FETCH_HEAD     # and away again: git worktree remove --force reference/photoreal-people-start
```

`NOTES.md` there is the recipe: one generated picture becomes a 3D person made of soft blobs (Gaussian splats) who moves with this engine's own recorded movements, with a mouth that opens
and eyes that blink. Scripts, source of a demo page and comparison pictures are beside it. Everybody in it was generated; no real people.

## The prompt

Make the people in this engine look as real on camera as the man in those files. Look at pictures/, read NOTES.md, make him with the scripts and see him in the demo page, then film the engine's own people in the same shots and compare. That gap is what I want closed.

The files are a working start, not a spec. They turn one generated picture into a 3D person made of soft blobs (Gaussian splats), who moves with this engine's own recorded movements. Reuse what helps, replace what you can do better, and use any tools, models and image generators you like, Codex on this machine included.

Key points:
- Near the camera, people pass for real footage at a glance: standing, talking, gesturing, walking, running, by day, by flashlight, in headlights and under street lights.
- They belong to the scene: lit by its lights, in its shadows, casting their own, hidden by whatever is in front of them, and filmed by the same camera as everything else.
- Further away, use whatever is cheapest, with no visible switch.
- Lips, hands and faces up close are the weak spots. Solve what you can. Hide the rest the way real footage does: distance, blur, a turned head, bad light.
- Games get the new people without changing a line: same names, same g.people calls, same orders.
- An agent can make a new person from one sentence with one command, and see for itself whether it worked. Fill the library with a varied cast of adults that covers the ones we have now.
- Hold what they wear, carry and stand next to to the same standard.
- Games stay one HTML file, WebGPU only, at 60 fps on a mid-range card. Nobody has measured these people on a real graphics card yet, so do that first. Watch the file size per person.
- Never commit reference/, model weights or body-model files.

Everything else is your call. Commit and push as you go.

Look at every picture at full size, say what gives it away, fix the worst thing and look again, until a stranger would have to look twice.

Done when your final message shows evidence that:
- Side by side, the new people clearly beat the old ones by day, at night and by flashlight, still and moving.
- The games already here were played again with the new people, look better for it, and still hold 60 fps.
- A fresh Opus 5.6 agent, given only the guide, made a new person and a short interview scene that could pass for real footage.
- All tests pass, and the guide and help pages match.

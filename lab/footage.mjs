// What the start page shows: which scenes, from which second to which. Times are those of `./gecam film <game> --clip "<scene>"`.

/** One moment or two of each game, three of BACKLOT, one of the report, and the open sea. `bare`: nothing over the picture but what the camera itself writes. */
export const FOOTAGE = {
  report: { game: 'games/interview', takes: [{ from: 9.6, to: 16.6 }] },
  backlot: { game: 'games/backlot', takes: [{ args: { spot: 'wardrobe_rail', scene: 'He had not expected that' }, from: 9, to: 12.6, bare: true }, { args: { spot: 'dance_floor', scene: 'Since 1946' }, from: 12.8, to: 16.6, bare: true }, { args: { spot: 'directors_chairs', scene: 'And who holds you?' }, from: 6.4, to: 10.4, bare: true }] },
  'big-feet': { game: 'games/big-feet', takes: [{ clip: 'right behind you', from: 0.2, to: 11.2 }] },
  wangan: { game: 'games/wangan', takes: [{ clip: 'flash your lights', from: 9.4, to: 14.2, bare: true }, { clip: 'the dentist, in the rain', from: 10.6, to: 14, bare: true }] },
  kestrel: { game: 'games/kestrel', takes: [{ clip: 'over the lake', from: 0.4, to: 5.4 }, { clip: 'low over the river', from: 2, to: 6 }] },
  warrant: { game: 'games/warrant', takes: [{ clip: 'through the door', from: 0.1, to: 7.6 }] },
  tape4: { game: 'games/tape4', takes: [{ clip: 'a light upstairs', from: 0.6, to: 6.2 }, { clip: 'on the road', from: 6.4, to: 10.2 }] },
  'night-ferry': { game: 'games/night-ferry', takes: [{ seed: 1, from: 25.6, to: 30.4 }, { args: { scene: 'out' }, seed: 1, from: 28.2, to: 34.4 }] },
  'lights-out': { game: 'games/lights-out', takes: [{ from: 2.4, to: 6 }, { args: { scene: 'hide' }, seed: 3, from: 10.9, to: 15.2, bare: true }] },
  'sea-deck': { game: 'lab/scenes/sea', args: { shot: 'deck' }, takes: [{ from: 2.4, to: 12.4 }] },
  'sea-air': { game: 'lab/scenes/sea', args: { shot: 'heli' }, takes: [{ from: 4, to: 14 }] },
  'sea-dusk': { game: 'lab/scenes/sea', args: { shot: 'dark' }, takes: [{ from: 3, to: 13 }] },
  cast: { game: 'lab/scenes/cast', takes: [{ from: 0.8, to: 12.4 }] },
  hidden: { game: 'lab/scenes/cast', args: { faces: 'hidden' }, takes: [{ from: 0.8, to: 12.4 }] },
};

/** The same six seconds of the report through every camera of the engine, each with what it writes into its picture. */
export const SAME = { from: 34.9, to: 40.9, bare: true };
export const CAMERAS = {
  vhs: { stamp: 'camcorder' }, hi8: { stamp: 'camcorder' }, betacam: {}, dashcam: { stamp: 'dashcam' }, onboard: {}, cctv: { stamp: 'cctv' }, film16: { rate: 24 }, film16color: { rate: 24 },
};

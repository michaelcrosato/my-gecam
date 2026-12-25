// What each held item is made from, how it is turned, which pieces move, and who made it. Coordinates are those of the finished
// item: metres from the middle of the gripping fist, +Z where the business end points, +Y up, so the right-hand side is -X.
const by = (author, uid, title) => ({ licence: 'CC-BY-4.0', author, source: `https://sketchfab.com/3d-models/${uid} ("${title}", changed: turned, scaled, split into parts, simplified)` });
const poly = (author, id) => ({ licence: 'CC0-1.0', author, source: `https://polyhaven.com/a/${id}` });
const back = [['y', 180]], here = [0, 0, 0];
const within = (c, lo, hi) => c.lo.every((v, i) => v >= lo[i]) && c.hi.every((v, i) => v <= hi[i]);

const up = (a) => [['x', a]];

export const ITEMS = {
  pistol: {
    file: 'pistol_9mm', turn: back, gripAt: here, tris: 7000, hold: 'pistol', ...by('Hung Do', '94b88255551048d7990252946b5195be', 'Beretta M9A1'),
    part: (c) => (c.n === 748 ? 'hammer' : c.n === 416 ? 'trigger' : c.lo[1] > 0.044 && c.lo[2] > 0.045 && c.hi[2] > 0.177 && c.hi[1] < 0.0715 ? 'body' : c.lo[1] > 0.033 && c.hi[1] > 0.056 ? 'slide' : within(c, [-0.0135, -0.07, -0.0227], [0.0135, 0.0575, 0.0386]) ? 'mag' : 'body'),
    pivot: { hammer: [0, 0.04, -0.006], trigger: [0, 0.033, 0.056] }, at: { muzzle: [0, 0.0575, 0.181], eject: [-0.013, 0.067, 0.045], sight: [0, 0.0785, 0.002], grip2: [0.008, -0.016, 0.01] },
    about: 'Black 9 mm service pistol, 15 rounds, as police and armies carried from 1985 on (22 cm)', tags: ['gun', 'weapon', 'police', 'army', 'handgun', '9mm'],
  },
  revolver: {
    file: 'revolver_357', turn: back, gripAt: here, tris: 4800, hold: 'pistol', ...by('Artem Goyko', '360c6276282e48109fcca66f31004d81', 'Revolver .357 Magnum'),
    part: (c) => (c.lo[1] > 0.1 ? 'drop' : c.n === 1434 || c.n === 120 || c.n === 177 ? 'cylinder' : c.n === 254 ? 'hammer' : c.n === 164 ? 'trigger' : 'body'),
    pivot: { cylinder: [0, 0.041, 0.083], hammer: [0, 0.037, 0.043], trigger: [0, 0.014, 0.066] }, at: { muzzle: [0, 0.0605, 0.201], sight: [0, 0.0685, 0.05], eject: [0.03, 0.041, 0.08], grip2: [0.008, -0.026, 0.004] },
    about: 'Six-shot .357 revolver with wooden grip, 1970s to 90s police and detectives (23 cm)', tags: ['gun', 'weapon', 'police', 'detective', 'handgun'],
  },
  shotgun: {
    file: 'shotgun_pump', axis: 414, grip: [0, 0.015, -0.225], tris: 7000, hold: 'long', ...by('Urpo', '05a6a02909ee4fcfa5cde3d76cb067f0', 'Remington 870 Shotgun'),
    part: (c) => (c.n === 364 ? 'pump' : c.n === 320 ? 'trigger' : 'body'),
    pivot: { trigger: [0, 0.01, 0.087] }, at: { muzzle: [0, 0.063, 0.727], eject: [-0.018, 0.06, 0.185], sight: [0, 0.083, 0.05], grip2: [0, 0.03, 0.47] },
    about: 'Black pump-action police shotgun with plastic stock, 1980s and 90s (99 cm)', tags: ['gun', 'weapon', 'police', 'swat', 'pump'],
  },
  shotgun_hunting: {
    file: 'r870w', axis: 560, length: 1.17, grip: [-0.007, 0.012, -0.318], tris: 7000, hold: 'long', ...by('Urpo', '05dbb757fcfb4159a0980c1ab0bc6971', 'Remington 870'),
    part: (c) => (c.n === 816 ? 'pump' : c.n === 360 ? 'trigger' : 'body'),
    pivot: { trigger: [0, 0.01, 0.075] }, at: { muzzle: [0, 0.061, 0.903], eject: [-0.018, 0.058, 0.193], sight: [0, 0.079, 0.07], grip2: [0, 0.03, 0.403] },
    about: 'Hunting pump-action shotgun with walnut stock and fore-end (1.17 m)', tags: ['gun', 'weapon', 'hunting', 'farm', 'pump'],
  },
  smg: {
    file: 'mp5', keep: /Object_9/, align: true, turn: up(-7.3), length: 0.63, grip: [0, -0.03, -0.093], tris: 3300, hold: 'long', ...by('Michael Karel', '2a9ce66fe96643fc8f20927401e5054c', 'MP5 submachinegun'),
    part: (c) => (c.n === 220 && c.lo[1] < -0.08 ? 'mag' : 'body'),
    at: { muzzle: [0, 0.097, 0.408], eject: [-0.022, 0.112, 0.12], sight: [0, 0.16, 0.018], grip2: [0, 0.1, 0.262] },
    about: 'Compact 9 mm submachine gun of 1980s and 90s police tactical teams, 30 rounds (63 cm)', tags: ['gun', 'weapon', 'police', 'swat', 'automatic', '9mm'],
  },
  rifle: {
    file: 'rifle_m16a1', turn: back, gripAt: [0.002, -0.012, -0.045], tris: 9000, hold: 'long', ...by('DavidFalke', '3579009c6e444cf5bd8d2646954e45d7', 'M16A1 - Gameasset'),
    part: (c) => (c.lo[1] < -0.02 && c.lo[2] > 0.1 && c.hi[2] < 0.18 ? 'mag' : c.n === 336 ? 'trigger' : 'body'),
    pivot: { trigger: [0, 0.048, 0.07] }, at: { muzzle: [0, 0.0965, 0.714], eject: [-0.02, 0.1, 0.13], sight: [0.005, 0.163, 0.045], grip2: [0, 0.092, 0.33] },
    about: 'American army assault rifle, black, 30 rounds, 1970s to 90s (99 cm)', tags: ['gun', 'weapon', 'army', 'soldier', 'war', 'automatic'],
  },
  rifle_ak: {
    file: 'rifle_ak', turn: back, scale: 1.19, gripAt: [-0.0048, 0.0095, -0.093], tris: 9000, hold: 'long', ...by('quick_loop', '46a36e92379341d495fdcd7750a7ebc3', 'AK-47 (Assault rifle)'), look: () => ({ rough: 0.45, sat: 0.6 }),
    // Off with the silencer, the rail and the optical sight: they are of another time.
    part: (c) => (c.lo[2] > 0.607 || (c.lo[1] > 0.1285 && c.hi[2] < 0.212) || (c.lo[0] > 0.011 && c.hi[0] < 0.017 && c.lo[1] > 0.083) ? 'drop' : (c.lo[1] < -0.0595 && c.lo[2] > 0.107) || (c.hi[1] < 0.054 && c.lo[2] > 0.115 && c.hi[2] < 0.31) ? 'mag' : 'body'),
    at: { muzzle: [0, 0.095, 0.612], eject: [-0.019, 0.11, 0.18], sight: [0, 0.152, 0.256], grip2: [0, 0.086, 0.327] },
    about: 'Eastern assault rifle with wooden stock and curved magazine (87 cm)', tags: ['gun', 'weapon', 'army', 'soldier', 'war', 'rebel', 'automatic'],
  },
  rifle_bolt: {
    file: 'rifle_bolt', turn: back, gripAt: [0, 0.034, -0.1], tris: 9000, hold: 'long', maps: [768, 512, 256], ...poly('Mateusz Sadek', 'bolt_action_rifle_7_62'), nodes: { bolt: 'bolt', trigger: 'trigger' },
    at: { muzzle: [0, 0.034, 0.938], eject: [-0.016, 0.044, 0.13], sight: [0.007, 0.068, 0.06], grip2: [0, 0.024, 0.42] },
    about: 'Old bolt-action rifle with a small telescope and cloth-wrapped stock (1.23 m)', tags: ['gun', 'weapon', 'hunting', 'sniper', 'army', 'war'],
  },
  machine_gun: {
    file: 'm249', length: 1.04, grip: [0, -0.058, -0.213], tris: 9000, hold: 'long', ...by('Kendrick Russell', 'bf0105376a2d4c37926f3ce95316460d', 'M249 Machine Gun'),
    part: (c) => (c.n === 664 || c.n === 290 || c.n === 180 || c.n === 56 ? 'drop' : c.n === 190 ? 'bipod' : c.n === 220 || c.n === 140 ? 'mag' : 'body'),
    pivot: { bipod: [0, 0.058, 0.551] }, pose: { bipod: up(82) }, rest: [['z', 90], ['x', -7]], bits: [[-0.05, -0.03, 0.535], [0.05, 0.01, 0.565]], // lies on the stock and one leg; two pins of the unfolded legs would hang in the air
    at: { muzzle: [0, 0.151, 0.734], eject: [-0.035, 0.1, 0.17], sight: [0, 0.228, -0.06], grip2: [0, 0.088, 0.36] },
    about: 'Belt-fed light machine gun with box magazine, 1984 on (1.04 m)', tags: ['gun', 'weapon', 'army', 'soldier', 'war', 'automatic'],
  },
  grenade: {
    file: 'm67', height: 0.096, grip: [0, -0.016, 0.003], tris: 2600, hold: 'ball', maps: [512, 512, 256], rest: [['x', 78]], ...by('Zahar Kobyakov', 'aed63c3b9ab34404877f99b6e14f4b68', 'Grenade M67'),
    about: 'Round olive hand grenade with pin and lever (10 cm)', tags: ['weapon', 'army', 'war', 'explosive', 'bomb'],
  },
  torch: {
    file: 'torch_long', turn: back, gripAt: here, hold: 'torch', maps: [512, 512, 256], rest: [], ...by('DJMaesen', '12d6911e84154d2ab485d983361df76f', 'Flashlight'), at: { beam: [0, 0, 0.224] }, look: (n) => (n === 'lamp_head' ? { plain: true, color: [0.85, 0.85, 0.8], rough: 0.2 } : {}),
    data: { lamps: [{ at: [0, 0.027, 0.23], look: [0, 0.027, 2], kind: 'spot', lm: 110, kelvin: 2950, angle: 26, soft: 0.9, radius: 0.02 }] },
    about: 'Long black aluminium police torch (35 cm); shines after dark', tags: ['flashlight', 'lamp', 'light', 'police', 'night'],
  },
  torch_old: {
    file: 'torch_plastic', turn: back, gripAt: here, tris: 3600, hold: 'torch', maps: [512, 512, 256], rest: [], ...poly('Abiyyu Panggalih', 'small_plastic_torch'), part: (c) => (c.hi[0] > 0.0285 && c.lo[2] > -0.08 ? 'drop' : 'body'), at: { beam: [0, 0, 0.134] },
    data: { lamps: [{ at: [0, 0.028, 0.14], look: [0, 0.028, 2], kind: 'spot', lm: 55, kelvin: 2700, angle: 34, soft: 1, radius: 0.022 }] },
    about: 'Yellow plastic household torch (23 cm); shines after dark', tags: ['flashlight', 'lamp', 'light', 'home', 'camping', 'night'],
  },
  radio: {
    file: 'radio_handheld', gripAt: [0, 0, 0.008], tris: 5000, hold: 'radio', maps: [512, 512, 256], rest: [], ...by('abdillaamy', 'fb603b46093d4f22a9b5cc6692cd3707', 'High Detailed Walkie Talkie'), surface: 'tile',
    about: 'Black two-way hand radio with short aerial, police, guards and crews of the 90s (27 cm)', tags: ['walkie', 'talkie', 'police', 'security', 'crew'],
  },
  // The reporter's microphone and the camera are held like the rest: their business end is up, or forward.
  microphone: {
    file: 'microphone_tv', turn: back, gripAt: [0, -0.012, 0], hold: 'mic', maps: [512, 512, 256], rest: [['x', 90]], ...by('anathlyst', 'cf9580db045e4bd6818306d50f2fa2ce', 'Microphone'), at: { mic: [0, 0.125, 0, [['x', -90]]] }, surface: 'tile',
    about: 'Reporter microphone with a blank station cube (18 cm)', tags: ['reporter', 'news', 'tv', 'interview'],
  },
  camcorder: {
    file: 'camcorder_home', turn: back, gripAt: here, tris: 6000, hold: 'camera', maps: [768, 512, 256], rest: [], ...by('Arthur Vanneste', '64bc8b9060f24d72848307ef9be1b9bd', 'Panasonic VHS-C MOVIE CAMERA NV-A3'), at: { lens: [-0.01, 0.045, 0.114] }, surface: 'tile',
    about: 'Black palm-size home camcorder, about 1992 (24 cm)', tags: ['camera', 'video', 'home', 'film'],
  },
  crowbar: {
    file: 'crowbar', align: true, length: 0.66, grip: [0, 0.054, -0.2], hold: 'club', maps: [512, 512, 256], ...by('MaX3Dd', 'e8d518d575b04fb39d2581a757d932fb', 'Crowbar'), turn: up(11), at: { grip2: [0, 0, 0.13], tip: [0, 0, 0.5] },
    about: 'Red painted crowbar, chipped (66 cm)', tags: ['tool', 'weapon', 'burglar', 'club', 'iron'],
  },
  bat: {
    file: 'bat', turn: [['y', 90]], length: 0.84, grip: [0, 0, -0.33], hold: 'club', maps: [512, 512, 256], ...by('DVLT', '2669cf86386747449611396c0409db47', 'Baseball bat'), look: () => ({ metal: 0 }), at: { grip2: [0, 0, 0.1], tip: [0, 0, 0.66] }, surface: 'wood',
    about: 'Wooden baseball bat with taped handle (84 cm)', tags: ['baseball', 'sport', 'weapon', 'club'],
  },
  extinguisher: {
    file: 'ext', height: 0.52, turn: [['y', 90]], grip: [0, 0.207, -0.1], tris: 3800, hold: 'carry', rest: [], at: { nozzle: [0, -0.445, 0.235, [['x', 90]]], grip2: [0, -0.4, 0.235] }, ...by('Artem Goyko', 'de1f1f8e6f774b47b8d3e3dc7c1a1af3', 'Extinguisher'),
    about: 'Red fire extinguisher with hose, worn (52 cm)', tags: ['fire', 'safety', 'office', 'school', 'garage'],
  },
};

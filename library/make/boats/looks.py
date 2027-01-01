# What the surfaces of boats look like: painted planks that peel, bare deck, rusty iron, varnish gone grey, rope, rubber, canvas. Each look_<name> gets the Ctx of a chart (paint.py) and gives colour (as
# light, 0..1), height in metres, roughness, metal. Colours are those of old photographs: no paint is as strong as on the day it was bought, and nothing is the same all over.
from paint import *
MARKS = {} # kind ('rust', 'dirt', 'soot', 'wet') -> rows x, y, z, half width, length, strength: where something runs down, set by the maker of the boat
hsh = lambda i, k=0.: np.mod(np.sin(np.asarray(i, np.float64) * 12.9898 + k * 78.233) * 43758.5453, 1).astype(f32)
_mean = {}
def lum(name, px, metres=2., kind='diff'):
    a = photo(name, kind, px, metres); a = a.mean(2) if a.ndim == 3 else a; return a / a.mean()
def wood(c, along, across, pid=0., tone='#8a8078', seed=0, hue=.16):
    """bare weathered timber: colour, height. pid: number of the plank, so that no two are alike"""
    a = sample(lum('rough_wood', c.px), across + 1.7 * hsh(pid, 1 + seed), along + 7.3 * hsh(pid, 2 + seed)); k = (.72 + .56 * hsh(pid, 3 + seed)); t = rgb(tone); warm = np.stack([1 + hue * (hsh(pid, 4 + seed) - .5), np.ones_like(k), 1 - hue * (hsh(pid, 4 + seed) - .5)], -1); return t * (np.clip(a, .25, 2.2) * k)[..., None] * warm, .0009 * (np.clip(a, .3, 1.8) - 1)
def coat(c, wcol, wh, d, top, under='#b9b3a4', thick=.0010, ring=.010, old=None):
    """paint over it: d in metres, positive where it has come off. Beside the bare places the coat below shows"""
    top = rgb(top) if isinstance(top, str) else top; j = d + .003 * c.fbm(.012, 2, 31); bare = smooth(-.0016, .0016, j); r = smooth(-ring, -ring * .35, j) * (1 - bare); col = mix(np.broadcast_to(top, (*c.u.shape, 3)), rgb(under), r * .85)
    if old: r2 = smooth(-ring * .5, -ring * .1, j) * (1 - bare); col = mix(col, rgb(old), r2 * .8)
    return mix(col, wcol, bare), (1 - bare) * thick * (1 - .4 * r) + wh * (.3 + .7 * bare) + .0005 * np.exp(-((j + .004) / .003) ** 2), bare
def grime(c, col, amount=.5, tint='#2b2620'):
    """dirt where nobody gets at it with a broom, and what light never reaches"""
    a = np.clip((1 - c.ao) * 1.5 + .25 * c.fbm(.09, 3, 77), 0, 1) * amount; col = mix(col, rgb(tint), np.clip(a, 0, .85)); return col * (.88 + .12 * c.occ)[..., None] # the engine traces its light: only what no lamp ever reaches is darker here
def marks(c, kind, seed=0, wobble=.8): return c.runs(MARKS.get(kind, []), seed, wobble)
def rusted(c, col, m, deep='#3c1c10', light='#9a4d1c'):
    """a rust stain of strength m over something"""
    m = np.clip(m, 0, 1.4); t = mix(np.broadcast_to(rgb(light), (*c.u.shape, 3)), rgb(deep), smooth(.35, 1.1, m)); return mix(col, t, np.clip(m * .92, 0, .93))
def runs(c, col, seed=0, rust=1., dirt=1.):
    r = marks(c, 'rust', seed); d = marks(c, 'dirt', seed + 3); col = mix(col, rgb('#2f2b25'), np.clip(d * .55 * dirt, 0, .7)); return rusted(c, col, r * rust), r
def ironrust(c, seed=0, u=None, v=None):
    """rusty iron: colour, height"""
    a = photo('rusty_metal_05', 'diff', c.px); q = sample(a, (c.u if u is None else u) + hsh(seed) * 2, (c.v if v is None else v) + hsh(seed, 1) * 2); b = sample(photo('rust_coarse_01', 'diff', c.px), c.u * 1.3 + 1, c.v * 1.3); m = smooth(-.3, .5, c.fbm(.12, 3, seed + 2)); col = mix(b * 1.1, q * .9, m); l = col.mean(2); return col, .0010 * (l / .06 - 1).clip(-1, 1)

# ---------------------------------------------------------------- planks of the hull
def planked(c, A0, z, wide=None):
    """number of the plank, metres to its seams, to its butt ends, to its nails, which nail"""
    pid = np.floor(A0); f = A0 - pid; g = np.abs(np.gradient(A0, axis=0)) / c.px + np.abs(np.gradient(A0, axis=1)) / c.px * .0; w = np.clip(1 / np.maximum(cv2.GaussianBlur(g.astype(f32), (0, 0), 3), 1e-3), .05, .5) if wide is None else np.full(c.u.shape, wide, f32); seam = np.minimum(f, 1 - f) * w; L = 5.1; zb = np.mod(z + hsh(pid, 5) * L + 2.6 * np.mod(pid, 2), L); butt = np.minimum(zb, L - zb); k = np.round(z / .43); dz = z - k * .43 - .018 * (hsh(k * 7 + pid, 6) - .5); lo = f < .5; dv = (f - np.where(lo, .24, .76)) * w; r = np.hypot(dz, dv); return pid, seam, butt, r, pid * 131 + k * 7 + lo * 3.7, w
def nail_runs(c, r, who, share, length=(.05, .30), half=.006, seed=0):
    """rust from some of the nails"""
    on = (r < c.px * 1.2) & (hsh(who, 8 + seed) < share); _, i = np.unique(np.where(on, who, -1e9), return_index=True); i = i[on.ravel()[i]]; s = [(*c.P.reshape(-1, 3)[k], half * (.6 + .9 * hsh(who.ravel()[k], 9)), length[0] + (length[1] - length[0]) * hsh(who.ravel()[k], 10) ** 2, .35 + .65 * hsh(who.ravel()[k], 11)) for k in i]; return c.runs(s, 40 + seed) if s else np.zeros(c.u.shape, f32)
BLUE, WHITE = '#2f5f7e', '#bdb8a8'
@look
def look_topsides(c, side=1):
    A0, z, y = c.A[..., 0], c.A[..., 1], c.P[..., 1]; pid, seam, butt, r, who, w = planked(c, A0, z); wc, wh = wood(c, z, c.v, pid, '#83786c'); big = c.fbm(1.3, 4, 3); mid = c.fbm(.35, 4, 4); fine = c.fbm(.05, 3, 5)
    dk = DECKLINE(z); above = smooth(-.004, .004, y - dk) # the bulwark is white, the hull blue
    # paint chalks: paler in streaks that the rain has drawn
    rain = c.fbm(.05, 4, 6, stretch=(1, 14, 1)); blue = rgb(BLUE) * (1 + .20 * big + .10 * mid + .07 * hsh(pid, 12)[...] - .03)[..., None]; blue = mix(blue, rgb('#7d9aa6'), np.clip(.20 + .22 * rain + .16 * big + .10 * smooth(.2, 1.1, y), 0, .6)); white = rgb(WHITE) * (1 + .08 * big + .05 * mid)[..., None]; white = mix(white, rgb('#8d8672'), np.clip(.16 + .22 * rain + .1 * mid, 0, .5)); top = mix(blue, white, above)
    # a plank that was mended and got another blue
    new = ((np.mod(pid, 15) == 11) & (z > 1.7) & (z < 4.3) & (side > 0)) | ((np.mod(pid, 15) == 9) & (z > -3.4) & (z < -.9) & (side < 0)); top = mix(top, rgb('#26567c') * (1 + .06 * fine)[..., None], new * .8)
    # where it comes off: at seams and butts, where tyres rub, at the bow where the chain knocks, above the water
    peel = sample(f_peel(c.px), z * .9 + 3 * hsh(pid, 13), c.v * .9 + 5 * hsh(pid, 14)); flake = sample(f_flake(c.px), z + 2.2 * hsh(pid, 15), c.v + 3.3 * hsh(pid, 16)); rub = np.exp(-((y - dk + .02) / .16) ** 2) * smooth(-.2, .7, c.fbm(.5, 3, 8, stretch=(1, 1, 1.5))); bow = smooth(-4.2, -5.8, z) * smooth(.2, 1.4, y) * .8; wl = np.exp(-((y - .22) / .16) ** 2)
    bias = -.034 + .020 * big + .012 * mid + .020 * rub + .012 * bow + .012 * wl + .010 * np.exp(-seam / .012) + .012 * np.exp(-butt / .03) + .004 * above - .02 * new; d = np.maximum(peel + bias, flake * .8 + bias * 1.0 - .002); d = np.minimum(d, .02)
    scr = smooth(.70, .82, c.fbm(.030, 3, 9, stretch=(1, .35, 16))) * smooth(-.1, .5, mid + rub); d = np.maximum(d, scr * .012 - .010); col, h, bare = coat(c, wc, wh, d, top, '#a9a594', old=None); col = mix(col, rgb('#6d3a2a'), smooth(-.010, -.004, d) * (1 - bare) * (hsh(pid, 17) > .55) * .5)
    for words, name, zc, yc, high, ink in LETTERS: # painted by hand once, touched up once
        letters = stamp(c, words, name, (z - zc) * (1 if side < 0 else -1), y - yc - SHEERTILT(zc) * (z - zc), high); col = mix(col, rgb(ink) * (1 + .2 * mid)[..., None], letters * (1 - bare) * (.86 - .25 * smooth(.2, .8, fine + rain)))
    # seams: a dark line, the putty a little proud beside it
    s = np.exp(-(seam / .0035) ** 2); b = np.exp(-(butt / .0035) ** 2); line = np.clip(s * (.5 + .5 * smooth(-.4, .5, c.fbm(.3, 3, 10, stretch=(1, 1, 1)))) + b * .8, 0, 1); col = mix(col, rgb('#1f1c19'), line * .72); h = h - .0022 * line + .0008 * np.exp(-((seam - .010) / .006) ** 2) + .0012 * (hsh(pid, 18) - .5) * 1.0; head = np.exp(-(r / .006) ** 2); h = h - .0006 * head; col = mix(col, rgb('#4a3626'), head * .5 * (hsh(who, 19) > .4))
    nr = nail_runs(c, r, who, .20); col = rusted(c, col, nr * .75); col, rr = runs(c, col, 1)
    # the waterline: red bottom paint, a worn boot line, weed and slime that climbs
    wob = .012 * c.fbm(.6, 3, 21) + .005 * fine; low = smooth(.085, .078, y + wob * .4); red = rgb('#5a2a20') * (1 + .25 * mid + .2 * fine)[..., None]; col = mix(col, red, low * (1 - .55 * bare)); ln = smooth(.074, .080, y + wob * .4) * smooth(.150, .143, y + wob * .4); col = mix(col, rgb('#c4bda9') * .9, ln * .75 * smooth(.35, -.35, fine + .4 * mid)); weed = np.clip(smooth(.34, -.02, y + .16 * c.fbm(.12, 4, 22, stretch=(1, 2.6, 1)) + .05 * big), 0, 1); col = mix(col, rgb('#3c4326') * (1 + .4 * fine)[..., None], weed * .72); slime = smooth(.06, -.04, y + .05 * c.fbm(.07, 3, 23)); col = mix(col, rgb('#1f2413'), slime * .6)
    c1, c2, _ = c.cells(.016, 24); barn = smooth(.46, .30, c1) * smooth(.15, .55, c.fbm(.22, 3, 25)) * smooth(.02, -.10, y); col = mix(col, rgb('#77745f'), barn * .6); h = h + barn * .004 + weed * .0008 * fine
    col = grime(c, col, .45); rough = np.clip(.60 + .10 * fine + .2 * bare - .12 * slime - .06 * new + .15 * nr, .2, 1); return dict(col=col, h=h, rough=rough)
LETTERS = []; DECKLINE = lambda z: np.full(np.shape(z), 9., f32); SHEERTILT = lambda z: 0.
def stamp(c, words, name, x, y, high):
    """letters at places given in metres, x to the right as one reads"""
    k = max(8, int(high / c.px * 3)); f = font(name, int(k * 1.38)); b = f.getbbox(words); im = Image.new('L', (b[2] - b[0] + 8, b[3] - b[1] + 8), 0); ImageDraw.Draw(im).text((4 - b[0], 4 - b[1]), words, font=f, fill=255); a = np.asarray(im, f32) / 255; g = high / (b[3] - b[1]); w = max(1, int(c.px / g)); a = cv2.blur(a, (w, w)); return cv2.remap(a, (x / g + a.shape[1] / 2).astype(f32), (-y / g + a.shape[0] / 2).astype(f32), cv2.INTER_LINEAR, borderValue=0)
@look
def look_transom(c):
    y, x = c.P[..., 1], c.P[..., 0]; c.A = np.stack([y / .19 + 3, x], -1); return _side(c, x)
def _side(c, along):
    A0, y = c.A[..., 0], c.P[..., 1]; pid, seam, butt, r, who, w = planked(c, A0, along + 1.3, .19); wc, wh = wood(c, along, c.v, pid, '#83786c'); big, mid, fine = c.fbm(1.1, 4, 3), c.fbm(.3, 4, 4), c.fbm(.05, 3, 5); above = smooth(-.004, .004, y - .74); rain = c.fbm(.05, 4, 6, stretch=(1, 14, 1)); blue = rgb(BLUE) * (1 + .2 * big + .1 * mid)[..., None]; blue = mix(blue, rgb('#7d9aa6'), np.clip(.16 + .2 * rain + .1 * big, 0, .5)); white = mix(rgb(WHITE) * (1 + .08 * big)[..., None], rgb('#8d8672'), np.clip(.2 + .22 * rain, 0, .5)); top = mix(blue, white, above)
    peel = sample(f_peel(c.px), along * .9 + 3 * hsh(pid, 13), c.v * .9 + 5 * hsh(pid, 14)); flake = sample(f_flake(c.px), along + 2 * hsh(pid, 15), c.v + 3 * hsh(pid, 16)); bias = -.034 + .018 * big + .014 * mid + .010 * np.exp(-seam / .012) + .010 * np.exp(-((y - .2) / .15) ** 2); d = np.maximum(peel + bias, flake * .8 + bias); col, h, bare = coat(c, wc, wh, np.minimum(d, .02), top, '#a9a594')
    for words, name, xc, yc, high in STERNLETTERS: l = stamp(c, words, name, along - xc, y - yc, high); col = mix(col, rgb('#1c2126') if yc > .74 else rgb('#c9c4b2'), l * (1 - bare) * (.85 - .25 * smooth(.2, .8, fine + rain)))
    s = np.exp(-(seam / .0035) ** 2); col = mix(col, rgb('#1f1c19'), s * .6); h = h - .002 * s; col = rusted(c, col, nail_runs(c, r, who, .2) * .7); col, _ = runs(c, col, 2); soot = marks(c, 'soot', 7); col = mix(col, rgb('#14120f'), np.clip(soot * .7, 0, .8)); low = smooth(.085, .078, y + .01 * mid); col = mix(col, rgb('#5a2a20') * (1 + .25 * mid)[..., None], low); weed = smooth(.36, 0, y + .16 * c.fbm(.12, 4, 22, stretch=(1, 2.6, 1))); col = mix(col, rgb('#3c4326'), weed * .75); return dict(col=grime(c, col, .5), h=h, rough=np.clip(.62 + .1 * fine + .2 * bare, .3, 1))
STERNLETTERS = []
@look
def look_bottom(c):
    y = c.P[..., 1]; big, mid, fine = c.fbm(.9, 4, 3), c.fbm(.2, 4, 4), c.fbm(.05, 3, 5); col = rgb('#4e251d') * (1 + .3 * mid + .2 * fine)[..., None]; col = mix(col, rgb('#2c3320') * (1 + .4 * fine)[..., None], smooth(-.5, .2, y + .5 * big + .3 * mid) * .75); c1, _, _ = c.cells(.022, 24); b = smooth(.40, .28, c1) * smooth(.1, .5, c.fbm(.3, 3, 25)); return dict(col=grime(c, mix(col, rgb('#9a9686'), b * .75), .4), h=.004 * b + .002 * mid, rough=.62 + .15 * fine)
@look
def look_stem(c, iron=0):
    y = c.P[..., 1]; along = c.u if c.w > c.h else c.v; across = c.v if c.w > c.h else c.u; mid, fine = c.fbm(.3, 4, 4), c.fbm(.05, 3, 5); above = 0.; wc, wh = wood(c, along, across, 3, '#7d7266'); top = mix(rgb(BLUE) * (1 + .2 * mid)[..., None], rgb('#7d9aa6'), np.clip(.2 + .2 * mid, 0, .5)); d = sample(f_peel(c.px), along * .8 + 1.1, across + .7) - .012 + .022 * mid + .01 * smooth(.6, 2, y); col, h, bare = coat(c, wc, wh, np.minimum(d, .02), top); low = smooth(.09, .08, y); col = mix(col, rgb('#5a2a20') * (1 + .25 * mid)[..., None], low * (1 - .5 * bare)); weed = smooth(.34, 0, y + .1 * mid); col = mix(col, rgb('#3c4326'), weed * .7)
    if iron: ic, ih = ironrust(c, 3); band = smooth(.052, .048, np.abs(across - c.h / 2 if c.w > c.h else across - c.w / 2)); col, h = mix(col, ic * .9, band), h + .006 * band + ih * band # an iron band down its edge
    return dict(col=grime(c, runs(c, col, 3)[0], .4), h=h, rough=.7 + .1 * fine)
@look
def look_strake(c):
    """rubbing strake: black paint once, rubbed to the wood by every quay"""
    mid, fine = c.fbm(.4, 4, 4, stretch=(.6, .6, 1.6)), c.fbm(.04, 3, 5); wc, wh = wood(c, c.u, c.v, np.floor(c.u / 3.1), '#7a6a58'); d = sample(f_peel(c.px), c.u * .7 + 2, c.v * .8 + 1) + .004 + .026 * mid + .010 * np.cos((c.v / c.h - .5) * 5); col, h, bare = coat(c, wc, wh, np.minimum(d, .02), rgb('#2b2a29') * (1 + .4 * fine)[..., None], '#5d5a52'); r = marks(c, 'rust', 11); return dict(col=grime(c, rusted(c, col, r), .3), h=h * 1.4, rough=.75)
@look
def look_caprail(c):
    """the cap rail: varnish and brown paint gone, grey wood, polished by ropes and hands"""
    big, mid, fine = c.fbm(.9, 3, 3), c.fbm(.25, 4, 4), c.fbm(.03, 3, 5); along, across = (c.u, c.v) if c.w > c.h else (c.v, c.u); pid = np.floor((c.P[..., 2] + 20) / 2.7); wc, wh = wood(c, along, across, pid + 40, '#8f8372'); d = sample(f_peel(c.px), along * .8, across * .8 + .3) + .012 + .030 * mid + .012 * big; col, h, bare = coat(c, wc, wh, np.minimum(d, .02), rgb('#6e4426') * (1 + .3 * fine)[..., None], '#8a6d4c'); j = np.abs(np.mod(c.P[..., 2] + 20, 2.7) - 1.35); jt = np.exp(-((1.35 - j) / .004) ** 2); col = mix(col, rgb('#1d1a16'), jt * .8); h = h * 1.3 - .003 * jt; crack = smooth(.80, .9, c.fbm(.022, 3, 14, stretch=(1, 1, 22), ridge=True)) * bare; col = mix(col, rgb('#2a231c'), crack * .7); h = h - .002 * crack; r = marks(c, 'rust', 12); return dict(col=grime(c, rusted(c, col, r), .4), h=h, rough=np.clip(.72 - .12 * smooth(.3, .9, mid) + .1 * fine, .35, 1))

# ---------------------------------------------------------------- inside the bulwark, on deck
GREEN = '#8b9a8c'
def oldpaint(c, along, across, pid, tone, amount=0., seed=0, under='#b4ab98', old='#5f6f76', woodtone='#7c7165', grain=1.):
    """painted wood as it is everywhere on such a boat: amount -1 almost sound, 0 worn, 1 mostly bare"""
    big, mid, fine = c.fbm(.8, 3, seed + 3), c.fbm(.22, 4, seed + 4), c.fbm(.035, 3, seed + 5); wc, wh = wood(c, along, across, pid, woodtone, seed); a = sample(f_peel(c.px), along * grain + 3 * hsh(pid, 21 + seed), across * grain + 2 * hsh(pid, 22 + seed)); b = sample(f_flake(c.px), along + 2 * hsh(pid, 23 + seed), across + 3 * hsh(pid, 24 + seed)); e = np.exp(-c.edge / .010) * .022; d = np.maximum(a, b * .8) - .024 + .024 * amount + .016 * big + .014 * mid + e; t = (rgb(tone) if isinstance(tone, str) else tone) * (1 + .12 * big + .08 * mid + .05 * fine)[..., None]; col, h, bare = coat(c, wc, wh, np.minimum(d, .02), t, under, old=old); return col, h, bare, big, mid, fine
@look
def look_bulwark(c):
    A0, z, y = c.A[..., 0], c.A[..., 1], c.P[..., 1]; pid = np.floor(A0); f = A0 - pid; seam = np.minimum(f, 1 - f) * .19; dk = DECKLINE(z) if abs(c.N[..., 0]).mean() > .5 else np.full(y.shape, .74, f32); low = smooth(.32, .0, y - dk); col, h, bare, big, mid, fine = oldpaint(c, z, c.v, pid + 60, GREEN, .1 + .7 * low - .1); s = np.exp(-(seam / .004) ** 2); col = mix(col, rgb('#1d1a17'), s * .7); h = h - .002 * s; col, r = runs(c, col, 5); wet = smooth(.12, .0, y - dk + .05 * mid); col = mix(col, rgb('#2e3322'), wet * .55); return dict(col=grime(c, col, .6), h=h, rough=np.clip(.66 + .1 * fine + .15 * bare - .2 * wet, .3, 1))
@look
def look_stanchion(c):
    y = c.P[..., 1]; col, h, bare, big, mid, fine = oldpaint(c, c.u if c.w > c.h else c.v, c.v if c.w > c.h else c.u, c.seed, GREEN, .35); low = smooth(1.0, .5, (c.u / c.w if c.w > c.h else c.v / c.h) * 2 + .3 * mid) ; n = nailspots(c, .30); col = rusted(c, col, n * .8); return dict(col=grime(c, mix(col, rgb('#2e3322'), low * .35), .6), h=h, rough=.7 + .1 * fine)
def nailspots(c, step, half=.007):
    """bolts along the middle of a small piece, each with its halo of rust"""
    a, b = (c.u, c.v) if c.w > c.h else (c.v, c.u); L = max(c.w, c.h); k = np.round((a - step / 2) / step); r = np.hypot(a - step / 2 - k * step, b - min(c.w, c.h) / 2); return np.exp(-(r / half) ** 2) * 1.2 + .7 * np.exp(-(r / (half * 3)) ** 2) * (.5 + .5 * c.fbm(.02, 3, 6))
@look
def look_deckplanks(c):
    """bare deck: 11 cm planks, pitch in the seams, silver where the sun gets at it, dark where nets drip and oil was spilt"""
    x, z = c.P[..., 0], c.P[..., 2]; W = .112; q = x / W + 40; pid = np.floor(q); f = q - pid; seam = np.minimum(f, 1 - f) * W; L = 4.3; zb = np.mod(z + 30 + hsh(pid, 5) * L, L); butt = np.minimum(zb, L - zb); run = np.floor((z + 30 + hsh(pid, 5) * L) / L); who = pid * 3.1 + run * 17; big, mid, fine = c.fbm(1.2, 4, 3), c.fbm(.3, 4, 4), c.fbm(.04, 3, 5)
    col, h = wood(c, z, x, who, '#8b8071', hue=.12); even = rgb('#8b8071') * (.70 + .60 * hsh(who, 3))[..., None] * (1 + .10 * c.fbm(.03, 3, 40, stretch=(1, 1, 14)))[..., None]; col = mix(col, even, np.full(x.shape, .66, f32)); b2 = sample(lum('wood_planks_grey', c.px), x * 1.0 + hsh(who, 30), z + hsh(who, 31) * 3); col = col * (.80 + .20 * np.clip(b2, .4, 1.8))[..., None]; half = np.maximum(HALFDECK(z), .3); way = 1 - np.clip(np.abs(x) / half, 0, 1); damp = np.clip(.25 + .5 * smooth(.45, .0, way) + .35 * big + .25 * mid, 0, 1); col = mix(col, col * rgb('#8d7a5f') * 3.0 * .55, damp * .8)
    pale = smooth(.1, .9, mid + .2 * fine) * smooth(.15, .6, way) * .35; col = mix(col, rgb('#b5ab98') * (1 + .15 * fine)[..., None], pale * .6)
    paint = smooth(.012, -.004, sample(f_peel(c.px), z + 1.1 * hsh(who, 32), x + hsh(who, 33)) + .030 + .03 * big) * smooth(.4, .05, way); col = mix(col, rgb('#6d3527') * (1 + .2 * fine)[..., None], paint * .8) # red lead of long ago, only where no boot goes
    for sx, sz, rad, k in STAINS: d = np.hypot((x - sx), (z - sz) * .8) / rad + .35 * mid + .15 * fine; col = mix(col, rgb('#1c1712'), smooth(1.05, .3, d) * k)
    s = smooth(.0068, .0042, seam + .0012 * c.fbm(.05, 2, 8)); b = np.exp(-(butt / .003) ** 2); smear = smooth(.012, .004, seam) * smooth(.2, .7, c.fbm(.12, 3, 9)); col = mix(col, rgb('#17140f'), np.clip(s + b * .8 + smear * .5, 0, 1) * .92); h = h + .0012 * np.cos((f - .5) * np.pi) - .0024 * s - .0015 * b + .0015 * (hsh(who, 34) - .5)
    k = np.round(z / .43); r = np.hypot(z - k * .43 - .02 * (hsh(k + who, 6) - .5), (np.abs(f - .5) - .22) * W); plug = smooth(.009, .007, r); col = mix(col, col * .55, plug * .8); h = h - .0006 * smooth(.010, .008, r) * (1 - smooth(.007, .005, r)); crack = smooth(.82, .92, c.fbm(.018, 3, 14, stretch=(1, 1, 26), ridge=True)); col = mix(col, rgb('#1d1813'), crack * .6); h = h - .0015 * crack
    alg = smooth(.12, -.02, half - np.abs(x) - .02 + .05 * mid); col = mix(col, rgb('#2f351f'), alg * .6); col = rusted(c, col, FLOORRUST(c) * .8); col = grime(c, col, .55); wet = smooth(.3, .9, damp + .3 * mid - .1); return dict(col=col, h=h, rough=np.clip(.80 - .34 * wet * smooth(-.2, .5, big) + .08 * fine - .2 * s, .25, 1))
STAINS = []; HALFDECK = lambda z: np.full(np.shape(z), 2., f32); FLOORS = []
def FLOORRUST(c):
    """rust in rings and tongues round what stands on the deck: rows x, z, half x, half z, strength"""
    r = np.zeros(c.u.shape, f32); n = .020 * c.fbm(.06, 4, 60) + .03 * c.fbm(.2, 3, 61)
    for x, z, a, b, k in FLOORS: d = np.maximum(np.abs(c.P[..., 0] - x) - a, np.abs(c.P[..., 2] - z) - b) + n; r = np.maximum(r, k * smooth(.055, -.01, d))
    return r
def boarded(c, along, across, wide, seed=0, groove=.004):
    q = across / wide; pid = np.floor(q); f = q - pid; s = np.minimum(f, 1 - f) * wide; return pid, s, np.exp(-(s / groove) ** 2)
@look
def look_boards(c, wall=0):
    """outside of the wheelhouse: upright matchboard, white paint in many coats, cracked along the joints, yellow and green in the corners"""
    y = c.P[..., 1]; pid, s, g = boarded(c, c.v, c.u, .098); pid = pid + wall * 40; low = smooth(1.35, .55, y); col, h, bare, big, mid, fine = oldpaint(c, c.v, c.u, pid, '#c6c1b1', -.30 + .55 * low + .5 * smooth(.02, .0, s) * .6, seed=wall, under='#8f8d82', old='#6d8790'); rain = c.fbm(.045, 4, 6, stretch=(1, 16, 1)); col = mix(col, rgb('#8c8468'), np.clip(.10 + .26 * rain + .12 * mid, 0, .45) * (1 - bare)); col = mix(col, rgb('#231f1a'), g * (.35 + .4 * smooth(-.3, .5, mid))); h = h - .0030 * g
    col, r = runs(c, col, 20 + wall); foot = smooth(.36, .02, y - .55 + .10 * c.fbm(.15, 3, 8)); col = mix(col, rgb('#4b4a35'), foot * .55); soot = marks(c, 'soot', 9); col = mix(col, rgb('#191714'), np.clip(soot * .6, 0, .7)); return dict(col=grime(c, col, .55), h=h, rough=np.clip(.55 + .12 * fine + .25 * bare + .1 * foot, .25, 1))
@look
def look_trim(c):
    """brown paint and varnish on frames and corner posts"""
    along, across = (c.u, c.v) if c.w > c.h else (c.v, c.u); col, h, bare, big, mid, fine = oldpaint(c, along, across, c.seed, '#5f3a22', .12, seed=2, under='#8d6a45', old='#8f7f63', woodtone='#8a7c6a', grain=1.2); return dict(col=grime(c, runs(c, col, 31)[0], .5), h=h, rough=np.clip(.42 + .15 * fine + .4 * bare, .2, 1))
@look
def look_trimin(c): along, across = (c.u, c.v) if c.w > c.h else (c.v, c.u); wc, wh = wood(c, along, across, c.seed, '#6f4527', hue=.05); mid, fine = c.fbm(.15, 3, 4), c.fbm(.03, 3, 5); return dict(col=grime(c, wc * (1 + .2 * mid)[..., None], .5), h=wh * .4, rough=np.clip(.34 + .2 * fine + .15 * mid, .15, .9))
@look
def look_varnish(c, fine=0, top=0):
    """varnished wood that hands have touched for twenty years"""
    along, across = (c.u, c.v) if c.w > c.h else (c.v, c.u); wc, wh = wood(c, along, across + (0 if not top else 0), c.seed + (np.floor(across / .14) if top else 0), '#7a4a28', hue=.06); mid, fi = c.fbm(.12, 3, 4), c.fbm(.025, 3, 5); d = sample(f_peel(c.px), along * 1.4, across * 1.4) - .030 + .02 * mid + np.exp(-c.edge / .008) * .03; bare = smooth(-.004, .004, d); gc, gh = wood(c, along, across, 9, '#8d8070'); col = mix(wc * (1 + .15 * mid)[..., None], gc, bare * (.35 if fine else .8)); return dict(col=grime(c, col, .5), h=wh * .4 - .0004 * bare, rough=np.clip(.36 + .15 * fi + .4 * bare, .15, 1))
@look
def look_inboards(c, wall=0):
    """inside of the wheelhouse: the same boards in cream gloss, brown with tobacco towards the ceiling"""
    y = c.P[..., 1]; pid, s, g = boarded(c, c.v, c.u, .098); mid, fine, big = c.fbm(.2, 4, 4), c.fbm(.03, 3, 5), c.fbm(.7, 3, 3); col = rgb('#b9b08f') * (1 + .06 * big + .05 * mid + .06 * (hsh(pid, 3) - .5))[..., None]; col = mix(col, rgb('#8a7140'), np.clip(smooth(1.4, 3.2, y) * .45 + .15 * mid, 0, .6)); hand = smooth(1.0, 1.5, y) * smooth(2.4, 1.8, y); col = mix(col, rgb('#6a5f49'), np.clip(hand * smooth(-.1, .6, mid) * .35, 0, .5)); d = sample(f_flake(c.px), c.v + hsh(pid, 7), c.u) - .020 + .014 * mid + .012 * smooth(1.35, 1.0, y); bare = smooth(-.001, .002, d); col = mix(col, rgb('#7c6a4e'), bare * .8); col = mix(col, rgb('#2a231a'), g * .6); drip = c.runs(MARKS.get('inside', []), 50); col = mix(col, rgb('#5a4021'), np.clip(drip * .7, 0, .75)); return dict(col=grime(c, col, .65), h=-.0028 * g - .0006 * bare, rough=np.clip(.34 + .15 * mid + .1 * fine + .35 * bare, .15, .95))
@look
def look_ceiling(c): pid, s, g = boarded(c, c.u, c.v, .098); mid, fine = c.fbm(.25, 4, 4), c.fbm(.04, 3, 5); col = mix(rgb('#b5aa86') * (1 + .06 * mid)[..., None], rgb('#7f6a3c'), np.clip(.30 + .3 * mid, 0, .7)); c1 = np.hypot(c.P[..., 0] - .02, c.P[..., 2] - 2.3); col = mix(col, rgb('#4d3d22'), smooth(.30, .05, c1 + .05 * mid) * .4); return dict(col=grime(c, mix(col, rgb('#2a231a'), g * .55), .6), h=-.0025 * g, rough=.45 + .1 * fine)
@look
def look_floor(c):
    """floor of the wheelhouse: lino worn through to the boards before the wheel"""
    x, z = c.P[..., 0], c.P[..., 2]; mid, fine = c.fbm(.25, 4, 4), c.fbm(.03, 3, 5); pid = np.floor(x / .13 + 50); s = np.abs(np.mod(x / .13, 1) - .5); g = np.exp(-((.5 - s) * .13 / .003) ** 2); wc, wh = wood(c, z, x, pid, '#6d5a45'); lino = rgb('#5d4634') * (1 + .10 * mid + .12 * (c.cells(.006, 7)[2] - .5))[..., None]; worn = smooth(.9, .35, np.hypot(x * 1.2, z - 2.1) + .35 * mid) * .9 + smooth(.6, .2, np.hypot(x - .5, z - 3.5) + .3 * mid); d = smooth(.45, .55, worn + .15 * fine); col = mix(lino, wc * .8, d); col = mix(col, rgb('#17130f'), g * d * .8); mud = smooth(.1, .8, mid + .5 * fine) * .35; return dict(col=grime(c, mix(col, rgb('#4d4335'), mud), .6), h=wh * d - .0015 * d - .001 * g * d, rough=np.clip(.45 + .3 * d + .15 * mid, .2, 1))
@look
def look_roofcanvas(c):
    """canvas on the roof, painted grey many times, gull droppings, moss where water stands"""
    big, mid, fine = c.fbm(.9, 4, 3), c.fbm(.2, 4, 4), c.fbm(.03, 3, 5); col = rgb('#74756d') * (1 + .10 * big + .08 * mid + .05 * fine)[..., None]; w = np.sin(c.u / .0035) * np.sin(c.v / .0035); lap = np.exp(-((np.mod(c.v, .92) - .46) / .004) ** 2); col = mix(col, rgb('#3a3a35'), lap * .6); crack = smooth(.80, .90, c.fbm(.10, 4, 14, ridge=True)); col = mix(col, rgb('#3e3b33'), crack * .5); moss = smooth(.25, .8, big + .5 * mid) * .5; col = mix(col, rgb('#4a4d31'), moss); c1, _, w1 = c.cells(.16, 12); drop = smooth(.10, .06, c1 + .04 * fine) * (w1 > .55); col = mix(col, rgb('#c9c6b8'), drop * .85); col = rusted(c, col, FLOORRUST2(c)); return dict(col=grime(c, col, .5), h=.0004 * w * .3 + .0015 * lap - .0008 * crack + .001 * moss * fine, rough=np.clip(.82 + .08 * fine, 0, 1))
ROOFS = []
def FLOORRUST2(c): r = np.zeros(c.u.shape, f32); n = .02 * c.fbm(.05, 4, 60) + .03 * c.fbm(.2, 3, 61); [np.maximum(r, k * smooth(a + .06, a - .01, np.hypot(c.P[..., 0] - x, c.P[..., 2] - z) + n), out=r) for x, z, a, k in ROOFS]; return r
@look
def look_soffit(c): mid = c.fbm(.2, 4, 4); return dict(col=grime(c, rgb('#a9a491') * (1 + .1 * mid)[..., None], .7), rough=.7)
@look
def look_sill(c): along, across = (c.u, c.v) if c.w > c.h else (c.v, c.u); wc, wh = wood(c, along, across, 5, '#7d6a52'); mid = c.fbm(.08, 3, 4); bright = smooth(.0, .7, mid); return dict(col=grime(c, mix(wc, rgb('#a28f72'), bright * .4), .6), h=wh * 1.5, rough=.6)
@look
def look_crateboards(c): along, across = (c.u, c.v) if c.w > c.h else (c.v, c.u); pid, s, g = boarded(c, along, across, .115); col, h = wood(c, along, across, pid + c.seed, '#7f7262'); return dict(col=grime(c, mix(rusted(c, col, nailspots(c, .30, .005) * .8), rgb('#15120e'), g * .85), .6), h=h * 1.5 - .003 * g, rough=.82)
def woodbox(c, tone, amount, wide=.16, seed=0, nails=.3):
    along, across = (c.u, c.v) if c.w > c.h else (c.v, c.u); pid, s, g = boarded(c, along, across, wide); col, h, bare, big, mid, fine = oldpaint(c, along, across, pid + c.seed, tone, amount, seed); col = mix(col, rgb('#1b1814'), g * .7); h = h - .002 * g; col = rusted(c, col, nailspots(c, nails, .005) * .7); return col, h, bare, mid, fine
@look
def look_coaming(c): col, h, bare, mid, fine = woodbox(c, '#6f7f86', .15, .20, 1); col, _ = runs(c, col, 33); return dict(col=grime(c, col, .6), h=h, rough=.68 + .1 * fine)
@look
def look_hatchboard(c): col, h, bare, mid, fine = woodbox(c, '#8b8f86', .55, .165, 2, .6); return dict(col=grime(c, col, .5), h=h, rough=.75)
@look
def look_scuttle(c): col, h, bare, mid, fine = woodbox(c, '#c1bcab', .10, .14, 3); col, _ = runs(c, col, 34); return dict(col=grime(c, col, .55), h=h, rough=.62)
@look
def look_locker(c, lid=0): col, h, bare, mid, fine = woodbox(c, '#6f7f86' if not lid else '#8b9a8c', .5 if lid else .1, .15, 4); return dict(col=grime(c, col, .55), h=h, rough=.7)
@look
def look_cupboard(c): col, h, bare, mid, fine = woodbox(c, '#a49a7c', -.55, .30, 5, 9.); return dict(col=grime(c, col, .65), h=h, rough=.45)
@look
def look_post(c): along, across = (c.u, c.v) if c.w > c.h else (c.v, c.u); wc, wh = wood(c, along, across, c.seed, '#7b6c5a'); mid, fine = c.fbm(.12, 4, 4), c.fbm(.03, 3, 5); rub = np.exp(-((c.P[..., 1] - 1.45) / .10) ** 2); col = mix(wc, rgb('#a08a6b'), rub * .4); return dict(col=grime(c, rusted(c, col, nailspots(c, .35) * .7), .5), h=wh * 1.6, rough=.72 - .2 * rub)

# ---------------------------------------------------------------- iron and other things
def painted_iron(c, tone, chips=.4, seed=0, along=None):
    """painted iron: rust breaks out in pocks and at the edges, stains run from it; small things have small pocks"""
    big, mid, fine = c.fbm(.5, 3, seed + 3), c.fbm(.12, 4, seed + 4), c.fbm(.02, 3, seed + 5); ic, ih = ironrust(c, seed + c.seed); k = 1 if max(c.w, c.h) > .55 else 2.3; a = sample(f_scab(c.px * k), c.u * k + hsh(c.seed, 1) * 2, c.v * k + hsh(c.seed, 2) * 2) / k; b = sample(f_pock(c.px * k), c.u * k + hsh(c.seed, 3) * 2, c.v * k + hsh(c.seed, 4) * 2) / k; e = np.exp(-c.edge / .007); d = np.maximum(a - .014, b - .003) - .022 + .034 * chips + .014 * big + .010 * mid + .026 * e; bare = smooth(-.0012, .0012, d + .002 * fine); halo = smooth(-.014, -.001, d) * (1 - bare); t = (rgb(tone) if isinstance(tone, str) else tone) * (1 + .12 * big + .09 * mid + .06 * fine)[..., None]; col = mix(t, rgb('#7d4522'), halo * .65); col = mix(col, ic, bare); return col, (1 - bare) * .0009 + ih * bare * .8, np.clip(.46 + .12 * fine + .1 * mid + .4 * bare + .2 * halo, .2, 1), bare, mid, fine
@look
def look_winch(c): col, h, r, bare, mid, fine = painted_iron(c, '#3f5a48', .50, 1); oil = smooth(.1, .8, c.fbm(.15, 4, 9)) * .5; return dict(col=grime(c, mix(col, rgb('#17140f'), oil), .7), h=h, rough=np.clip(r - .22 * oil, .2, 1))
@look
def look_steel(c): col, h, r, bare, mid, fine = painted_iron(c, '#5b615c', .85, 2); return dict(col=grime(c, col, .6), h=h, rough=r)
@look
def look_enamel(c, color='#888888', chips=.4): col, h, r, bare, mid, fine = painted_iron(c, color, chips, 3); return dict(col=grime(c, col, .5), h=h, rough=np.clip(r - .08, .2, 1))
@look
def look_rusty(c): ic, ih = ironrust(c, c.seed); return dict(col=grime(c, ic * .85, .5), h=ih, rough=.86)
@look
def look_galv(c):
    c1, c2, w = c.cells(.012, 3); mid, fine = c.fbm(.10, 4, 4), c.fbm(.02, 3, 5); col = rgb('#85888a') * (1 + .16 * (w - .5) + .12 * mid + .06 * fine)[..., None]; col = mix(col, rgb('#a9aba8'), smooth(.2, .8, mid) * .35); d = sample(f_pock(c.px), c.u * 1.2, c.v * 1.2) - .024 + .016 * mid + np.exp(-c.edge / .005) * .01; b = smooth(-.003, .004, d); return dict(col=grime(c, rusted(c, col, b * .8), .4), h=.0003 * fine, rough=np.clip(.48 + .12 * mid + .35 * b, .25, 1), metal=np.clip(.75 * (1 - b), 0, 1))
@look
def look_brass(c): mid, fine = c.fbm(.05, 4, 4), c.fbm(.012, 3, 5); t = smooth(-.3, .5, mid); col = mix(rgb('#8f6d33') * (1 + .15 * fine)[..., None], rgb('#4d4227'), t * .75); g = smooth(.35, .8, mid + .3 * fine); col = mix(col, rgb('#4f7264'), g * .5); return dict(col=grime(c, col, .5), h=.0002 * fine, rough=np.clip(.34 + .3 * t + .1 * fine, .15, 1), metal=np.clip(.9 - .6 * g - .25 * t, 0, 1))
@look
def look_head(c): # of a winch, bright from ropes
    mid, fine = c.fbm(.12, 4, 4), c.fbm(.015, 3, 5); ic, ih = ironrust(c, 7); ring = c.fbm(.004, 2, 6, at=np.stack([c.v, c.v * 0, c.v * 0], -1)); w = smooth(.35, -.25, mid) * smooth(0, .03, c.edge); col = mix(ic * .8, rgb('#8b8883') * (1 + .15 * ring)[..., None], w * .85); return dict(col=grime(c, col, .6), h=.0002 * ring * w + ih * (1 - w), rough=np.clip(.32 + .5 * (1 - w) + .08 * ring, .2, 1), metal=np.clip(w * .95, 0, 1))
@look
def look_wound(c):
    """wire wound on a drum"""
    p = .0135; q = c.v / p + c.u / max(c.w, .01); k = np.floor(q); f = q - k; r = np.sin(np.pi * f); st = np.sin((c.u / .010 + f * 2.2) * 2 * np.pi); mid = c.fbm(.12, 4, 4); col = rgb('#5b5650') * (.35 + .75 * r + .10 * st)[..., None] * (1 + .3 * (hsh(k) - .5))[..., None]; col = rusted(c, col, smooth(.0, .8, mid + .3 * hsh(k, 2)) * .7); return dict(col=grime(c, mix(col, rgb('#12100d'), smooth(.35, .0, r) * .8), .6), h=.0045 * r + .0006 * st, rough=.55 + .2 * mid, metal=.35)
@look
def look_wire(c): f = c.v / c.h; st = np.sin((c.u / .028 + f * 1.) * 2 * np.pi * 1.0 * 6 / 6 * 2); mid = c.fbm(.08, 3, 4); col = rgb('#6d6b67') * (.8 + .3 * st)[..., None]; return dict(col=rusted(c, col, smooth(-.2, .8, mid) * .5), h=.0010 * st, rough=.55, metal=.3)
@look
def look_rope(c, color='#b9ae93'):
    """three strands, dirty, some fibres standing off"""
    f = c.v / c.h; a = c.u / .075 + f; s = np.abs(np.sin(a * 3 * np.pi)); y = np.sin((c.u / .006 - f * 9) * 2 * np.pi); mid, fine = c.fbm(.12, 4, 4), c.fbm(.012, 3, 5); col = rgb(color) * (.42 + .62 * s ** .7 + .07 * y)[..., None] * (1 + .14 * mid + .12 * fine)[..., None]; col = mix(col, rgb('#3f3a2e'), np.clip(.18 + .3 * mid, 0, .5)); return dict(col=col, h=.0030 * s ** .6 + .0003 * y, rough=.92)
@look
def look_rubber(c): mid, fine = c.fbm(.08, 4, 4), c.fbm(.012, 3, 5); return dict(col=grime(c, rgb('#26251f') * (1 + .25 * mid + .15 * fine)[..., None], .3), h=.0003 * fine, rough=np.clip(.72 + .1 * mid, 0, 1))
@look
def look_tyre(c):
    """an old car tyre: worn tread, ribs on its side, grey with salt, green below"""
    y = c.v; mid, fine = c.fbm(.15, 4, 4), c.fbm(.02, 3, 5); a = c.u / c.w * 2 * np.pi; col = rgb('#2a2926') * (1 + .2 * mid + .12 * fine)[..., None]; tread = np.exp(-((y - .185) / .045) ** 8 * 1.) ; h = np.zeros(c.u.shape, f32)
    zig = np.minimum(np.abs(np.mod(y + .006 * np.sign(np.sin(a * 44)), .024) - .012), .012); gr = smooth(.004, .002, zig) * tread; lug = smooth(.4, .8, np.sin(a * 60)) * smooth(.050, .056, np.abs(y - .185)) * smooth(.072, .066, np.abs(y - .185)); h = h - .005 * gr + .003 * lug; ribs = np.sin((np.abs(y - .185)) / .0075 * np.pi) * smooth(.085, .095, np.abs(y - .185)) * smooth(.135, .125, np.abs(y - .185)); h = h + .0008 * ribs; col = mix(col, rgb('#0d0d0c'), gr * .8); col = mix(col, rgb('#6a685f'), np.clip(smooth(-.1, .7, mid) * .35 + .10 * lug, 0, .5)); alg = smooth(.1, .8, c.fbm(.12, 4, 8)) * .45; return dict(col=grime(c, mix(col, rgb('#383c26'), alg), .3), h=h, rough=np.clip(.80 + .1 * fine, 0, 1))
@look
def look_plastic(c, color='#c4511f'): mid, fine = c.fbm(.12, 4, 4), c.fbm(.015, 3, 5); t = rgb(color) * (1 + .10 * mid + .06 * fine)[..., None]; t = mix(t, t * .7 + .09, np.clip(.25 + .25 * mid, 0, .6)); return dict(col=grime(c, mix(t, rgb('#4c4532'), smooth(.2, .9, c.fbm(.07, 4, 8)) * .4), .6), h=.0002 * fine, rough=.58 + .1 * mid)
@look
def look_crate(c, inside=0):
    """a fish box of orange plastic, bleached, scratched, ribs and slots, letters burnt in"""
    mid, fine = c.fbm(.15, 4, 4), c.fbm(.015, 3, 5); col = rgb('#a8552c') * (1 + .12 * mid + .08 * fine)[..., None]; col = mix(col, rgb('#b98a6a'), np.clip(.20 + .25 * mid, 0, .5)); h = np.zeros(c.u.shape, f32)
    if c.w > .3 and c.h > .15: rib = np.abs(np.mod(c.u, .10) - .05); r = smooth(.008, .005, rib); top = smooth(c.h - .035, c.h - .030, c.v); h = .004 * np.maximum(r, top); sl = smooth(.055, .050, np.abs(c.u - c.w / 2)) * smooth(.014, .011, np.abs(c.v - c.h + .065)); col = mix(col, rgb('#0e0c0a'), sl * .9); h = h - .008 * sl
    scr = smooth(.72, .84, c.fbm(.02, 3, 9, stretch=(12, 1, 1), at=c.uv())); col = mix(col, rgb('#c9a184'), scr * .4); col = mix(col, rgb('#3e3626'), smooth(-.1, .9, c.fbm(.12, 4, 8)) * (.45 if inside else .3)); return dict(col=grime(c, col, .75), h=h, rough=.62)
@look
def look_tarp(c):
    """green canvas, folded for years"""
    mid, fine, big = c.fbm(.10, 4, 4), c.fbm(.012, 3, 5), c.fbm(.5, 3, 3); w = np.sin(c.u / .0032) * np.sin(c.v / .0032); col = rgb('#4c5440') * (1 + .12 * big + .10 * mid + .05 * w)[..., None]; cr = (np.exp(-((np.mod(c.u + .03 * mid + .05 * big, .37) - .155) / .005) ** 2) + np.exp(-((np.mod(c.v + .03 * mid - .04 * big, .46) - .21) / .005) ** 2)) * smooth(-.5, .4, c.fbm(.2, 3, 12)); col = mix(col, rgb('#7d7e66'), np.clip(cr, 0, 1) * .35); wr = smooth(.55, .85, c.fbm(.16, 4, 15, ridge=True)); col = mix(col, rgb('#2f3323'), wr * .35); rs = smooth(.35, .8, c.fbm(.30, 4, 18)); col = mix(col, rgb('#5b4a30'), rs * .4); return dict(col=grime(c, mix(col, rgb('#2c2a1e'), smooth(.1, .8, mid) * .4), .6), h=.0030 * mid + .0008 * cr - .003 * wr, rough=.88)
@look
def look_net(c):
    """netting in a heap: strands over darkness, more of them deeper down"""
    h = np.zeros(c.u.shape, f32); col = np.broadcast_to(rgb('#10120d'), (*c.u.shape, 3)).copy(); g = c.fbm(.12, 3, 4), c.fbm(.12, 3, 7)
    for k, (tone, s, a, wd) in enumerate((('#1f3a30', .040, 20, .0028), ('#2c5a48', .046, 65, .0030), ('#3f7a60', .052, 110, .0032), ('#57937a', .058, 38, .0034))):
        q = math.radians(a); x, y = c.u + .030 * g[0] * (k + 1) * .5, c.v + .030 * g[1] * (k + 1) * .5; X, Y = x * math.cos(q) + y * math.sin(q), -x * math.sin(q) + y * math.cos(q); d = np.minimum(np.abs(np.mod(X + Y, s) - s / 2), np.abs(np.mod(X - Y, s) - s / 2)) / 1.414; m = smooth(wd, wd * .55, d) * smooth(-.6, .1, c.fbm(.10, 2, 11 + k)); kn = smooth(.0065, .0045, np.hypot(np.mod(X + Y, s) - s / 2, np.mod(X - Y, s) - s / 2) / 1.414); m = np.maximum(m, kn); col = mix(col, rgb(tone) * (1 + .3 * c.fbm(.05, 2, 20 + k))[..., None], m); h = np.where(m > .5, .002 * (k + 1), h)
    return dict(col=grime(c, col, .5), h=h, rough=.85)
@look
def look_lifering(c):
    """a cork ring under canvas, white with four red bands"""
    a = c.u / c.w * 4; f = np.abs(np.mod(a, 1) - .5); mid, fine = c.fbm(.10, 4, 4), c.fbm(.012, 3, 5); red = smooth(.17, .162, f + .003 * mid); col = mix(rgb('#c4bda8') * (1 + .06 * mid)[..., None], rgb('#99391f') * (1 + .15 * mid)[..., None], red); d = sample(f_flake(c.px), c.u * 1.5, c.v * 1.5) - .014 + .010 * mid; col = mix(col, rgb('#a79c80'), smooth(-.002, .003, d) * .8); seam = np.exp(-((np.abs(f - .165)) / .008) ** 2); return dict(col=grime(c, mix(col, rgb('#4a4336'), smooth(.0, .9, mid) * .35), .6), h=.0004 * np.sin(c.u / .003) * np.sin(c.v / .003) + .002 * seam, rough=.72)
@look
def look_raft(c): y = c.v; mid, fine = c.fbm(.2, 4, 4), c.fbm(.02, 3, 5); col = rgb('#c9c5b6') * (1 + .05 * mid)[..., None]; col = mix(col, rgb('#8c8468'), smooth(-.2, .9, mid) * .35); return dict(col=grime(c, col, .6), h=.0002 * fine, rough=.5 + .1 * mid)
@look
def look_mastbuff(c): return _mast(c, '#a87a3a')
@look
def look_mastwhite(c): return _mast(c, '#bfb9a8')
def _mast(c, tone):
    along, across = (c.u, c.v) if c.w > c.h else (c.v, c.u); col, h, bare, big, mid, fine = oldpaint(c, along, across, 71 + c.seed % 5, tone, -.15, seed=6, under='#8a6a3c' if tone == '#a87a3a' else '#a39a86', old='#8a6236', grain=.8); check = smooth(.80, .90, c.fbm(.025, 3, 14, stretch=(30, 1, 1), at=np.stack([along, across, across * 0], -1), ridge=True)); col = mix(col, rgb('#2a2018'), check * .6); col, _ = runs(c, col, 41); return dict(col=grime(c, col, .4), h=h - .002 * check, rough=np.clip(.5 + .1 * fine + .3 * bare, .25, 1))
@look
def look_sooty(c): col, h, r, bare, mid, fine = painted_iron(c, '#4d4d49', .7, 4); t = smooth(3.7, 4.05, c.P[..., 1]); return dict(col=grime(c, mix(col, rgb('#0f0e0c'), np.clip(.25 + .75 * t, 0, .92)), .4), h=h, rough=.9)
# ---------------------------------------------------------------- in the wheelhouse
@look
def look_panel(c): mid, fine = c.fbm(.05, 3, 4), c.fbm(.004, 2, 5); col = rgb('#24272a') * (1 + .15 * fine + .1 * mid)[..., None]; e = np.exp(-c.edge / .004); col = mix(col, rgb('#8b8a84'), e * smooth(-.1, .4, mid) * .7); return dict(col=grime(c, col, .5), h=.0003 * fine, rough=.6)
@look
def look_dial(c, face=0):
    """faces of the instruments, drawn"""
    n = 512; im = Image.new('RGB', (n, n), (16, 17, 18)); d = ImageDraw.Draw(im); C = n / 2; pt = lambda a, r: (C + math.sin(math.radians(a)) * r * n / 2, C - math.cos(math.radians(a)) * r * n / 2)
    if face < 5:
        name, lo, hi, val = [('OIL', 0, 6, 3.4), ('WATER', 40, 120, 74), ('AMPS', -30, 30, 6), ('RPM x100', 0, 25, 9), ('FUEL', 0, 4, 1.4)][face]; k = [6, 8, 6, 5, 4][face]; ink = (222, 216, 196)
        for i in range(k * 5 + 1): a = -125 + 250 * i / (k * 5); d.line([pt(a, .88), pt(a, .72 if i % 5 == 0 else .80)], fill=ink, width=10 if i % 5 == 0 else 5)
        for i in range(k + 1): a = -125 + 250 * i / k; v = lo + (hi - lo) * i / k; t = {4: ['E', '', '1/2', '', 'F']}.get(face, [f'{v:.0f}'] * (k + 1))[i]; p = pt(a, .54); f = font(FONT_DIAL, 60); b = f.getbbox(t); d.text((p[0] - (b[0] + b[2]) / 2, p[1] - (b[1] + b[3]) / 2), t, font=f, fill=ink)
        f = font(FONT_DIAL, 44); b = f.getbbox(name); d.text((C - (b[0] + b[2]) / 2, C + 96), name, font=f, fill=ink)
        if face in (0, 1): d.arc([22, 22, n - 22, n - 22], -90 + 80, -90 + 125, fill=(170, 40, 26), width=14)
        a = -125 + 250 * (val - lo) / (hi - lo); d.line([pt(a + 180, .16), pt(a, .76)], fill=(206, 86, 40), width=13); d.ellipse([C - 26, C - 26, C + 26, C + 26], fill=(40, 40, 40))
    elif face == 9:
        d.ellipse([4, 4, n - 4, n - 4], fill=(26, 28, 30))
        for a in range(0, 360, 5): d.line([pt(a, .93), pt(a, .80 if a % 15 == 0 else .87)], fill=(226, 222, 204), width=6 if a % 15 == 0 else 3)
        for a, t in ((0, 'N'), (45, 'NE'), (90, 'E'), (135, 'SE'), (180, 'S'), (225, 'SW'), (270, 'W'), (315, 'NW')): p = pt(a, .62); f = font(FONT_DIAL, 82 if len(t) < 2 else 46); b = f.getbbox(t); d.text((p[0] - (b[0] + b[2]) / 2, p[1] - (b[1] + b[3]) / 2), t, font=f, fill=(226, 222, 204) if t != 'N' else (206, 70, 40))
        d.polygon([pt(0, .40), pt(150, .10), pt(210, .10)], fill=(206, 70, 40))
    else:
        d.ellipse([4, 4, n - 4, n - 4], fill=(10, 22, 14)); g = np.random.default_rng(3)
        for r in (.3, .6, .9): d.ellipse([C - r * C, C - r * C, C + r * C, C + r * C], outline=(40, 96, 52), width=3)
        for i in range(500): a = g.uniform(20, 160) if i % 5 else g.uniform(0, 360); r = .55 + .16 * math.sin(a / 17) + g.normal(0, .03) if i % 5 else g.random() * .25; p = pt(a, r); s = g.uniform(1, 5); d.ellipse([p[0] - s, p[1] - s, p[0] + s, p[1] + s], fill=(70, 170, 84))
        d.line([(C, C), pt(-38, .95)], fill=(60, 150, 76), width=4)
    a = lin(np.asarray(im, f32) / 255); s = cv2.GaussianBlur(a, (0, 0), max(.5, n * c.px / c.w * .5)); q = cv2.remap(s, (c.u / c.w * n).astype(f32), ((1 - c.v / c.h) * n).astype(f32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE); dust = c.fbm(.02, 3, 4); return dict(col=mix(q, rgb('#8a816b'), np.clip(.06 + .06 * dust, 0, .2)), rough=.25)
FONT_DIAL = 'network'
def _print(c, draw, w=1024):
    n, m = w, max(16, int(w * c.h / c.w)); im = Image.new('RGB', (n, m)); draw(im, ImageDraw.Draw(im), n, m); a = lin(np.asarray(im, f32) / 255); a = cv2.GaussianBlur(a, (0, 0), max(.4, n * c.px / c.w * .45)); return cv2.remap(a, (c.u / c.w * n - .5).astype(f32), ((1 - c.v / c.h) * m - .5).astype(f32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
@look
def look_chart(c):
    """a sea chart that belongs to no coast: land buff, shoals blue, soundings, a rose, pencil lines, rings of mugs"""
    g = np.random.default_rng(8)
    def draw(im, d, n, m):
        X, Y = np.meshgrid(np.linspace(0, n / m * 1.0, n), np.linspace(0, 1, m)); z = np.zeros((m, n)); 
        for k, a in ((1.4, 1.), (3.1, .5), (6.5, .25), (13, .12)): z += a * nd.zoom(np.random.default_rng(int(k * 10)).normal(size=(int(k * 2) + 4, int(k * 3) + 4)), (m / (int(k * 2) + 4), n / (int(k * 3) + 4)), order=3)[:m, :n]
        z = (z - z.min()) / np.ptp(z) + (X / X.max() - .5) * .55; a = np.empty((m, n, 3)); a[:] = (226, 222, 206); a[z > .40] = (232, 234, 228); a[(z > .52)] = (176, 204, 214); a[z > .60] = (206, 186, 130); e = (z > .60) ^ nd.binary_erosion(z > .60, iterations=2); a[e] = (60, 54, 44)
        for l in (.30, .40, .52): e = (z > l) ^ nd.binary_erosion(z > l); a[e] = (110, 130, 140)
        im.paste(Image.fromarray(a.astype(np.uint8))); f = font(FONT_DIAL, 17)
        for _ in range(420): x, y = g.integers(10, n - 20), g.integers(10, m - 20); d.text((x, y), str(int(max(1, (0.6 - z[y, x]) * 90))), font=f, fill=(70, 70, 74)) if z[y, x] < .58 else None
        cx, cy = n * .27, m * .62
        for r in (92, 70): d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(150, 70, 110), width=2)
        for q in range(0, 360, 10): d.line([(cx + math.sin(math.radians(q)) * 70, cy + math.cos(math.radians(q)) * 70), (cx + math.sin(math.radians(q)) * 92, cy + math.cos(math.radians(q)) * 92)], fill=(150, 70, 110), width=2)
        for x in range(0, n, n // 5): d.line([(x, 0), (x, m)], fill=(120, 120, 120), width=1)
        for y in range(0, m, m // 4): d.line([(0, y), (n, y)], fill=(120, 120, 120), width=1)
        d.line([(n * .12, m * .9), (n * .44, m * .44), (n * .50, m * .18)], fill=(60, 60, 66), width=3); d.rectangle([3, 3, n - 4, m - 4], outline=(60, 60, 60), width=5)
        for x, y, r in ((n * .72, m * .24, 44), (n * .60, m * .80, 42)): d.ellipse([x - r, y - r, x + r, y + r], outline=(150, 118, 78), width=5)
    q = _print(c, draw); mid = c.fbm(.12, 4, 4); fold = np.exp(-((c.u - c.w / 2) / .002) ** 2) + np.exp(-((c.v - c.h / 2) / .002) ** 2); q = mix(q, rgb('#a08a5e'), np.clip(.16 + .2 * mid + .3 * fold, 0, .6)); return dict(col=grime(c, q, .4), h=.0008 * fold, rough=.8)
@look
def look_sounder(c):
    """an echo sounder: grey tin box, window with a strip of paper on which the bottom is burnt"""
    col, h, r, bare, mid, fine = painted_iron(c, '#80857f', .12, 5)
    if c.w > .3 and c.h > .25:
        x0, x1, y0, y1 = .05, .29, .10, .25; ins = smooth(-.002, .002, np.minimum(np.minimum(c.u - x0, x1 - c.u), np.minimum(c.v - y0, y1 - c.v))); fr = smooth(-.010, -.007, np.minimum(np.minimum(c.u - x0, x1 - c.u), np.minimum(c.v - y0, y1 - c.v))) - ins; dp = y0 + .05 + .03 * np.sin(c.u * 19) + .012 * np.sin(c.u * 53 + 1); t = c.fbm(.004, 3, 6, stretch=(1, 3, 1), at=c.uv()); pap = rgb('#b9b096') * (1 + .05 * mid)[..., None]; burn = smooth(.012, -.004, c.v - dp + .006 * t) * smooth(-.10, .0, c.v - dp + .1) + .6 * smooth(.45, .8, t) * smooth(y1 - .02, y1 - .005, c.v) + .5 * smooth(.5, .75, c.fbm(.012, 3, 9, at=c.uv())) * (c.v > dp) * .5; pap = mix(pap, rgb('#2b231b'), np.clip(burn, 0, 1) * .85); ln = np.exp(-((np.mod(c.v - y0, .025) - .0125) / .0006) ** 2); pap = mix(pap, rgb('#7a7464'), ln * .4); col = mix(mix(col, rgb('#1a1a19'), fr), pap, ins); h = h * (1 - ins) + .003 * fr; r = r * (1 - ins) + .22 * ins
        for x, y, rr in ((.07, .045, .016), (.13, .045, .016), (.27, .05, .022)): q = np.hypot(c.u - x, c.v - y); kn = smooth(rr, rr - .002, q); col = mix(col, rgb('#151515') * (1 + smooth(.002, .001, np.abs(c.u - x)) * 6 * (c.v > y))[..., None], kn); h = h + .006 * kn
        l = stamp(c, 'DEPTH  FATHOMS', FONT_DIAL, c.u - .20, c.v - .045, .009); col = mix(col, rgb('#dedac8'), l * .8)
    return dict(col=grime(c, col, .55), h=h, rough=r)
@look
def look_radar(c):
    col, h, r, bare, mid, fine = painted_iron(c, '#5f6b6d', .15, 6)
    if c.w > .3 and c.h > .3:
        for i, (x, y, rr) in enumerate(((.035, .05, .012), (.035, .10, .012), (.305, .05, .014), (.305, .10, .012), (.305, .15, .010))): q = np.hypot(c.u - x, c.v - y); kn = smooth(rr, rr - .002, q); col = mix(col, rgb('#131313'), kn); h = h + .006 * kn
        for t, x, y in (('GAIN', .305, .072), ('RANGE', .035, .072), ('SEA', .305, .122)): col = mix(col, rgb('#d6d2c0'), stamp(c, t, FONT_DIAL, c.u - x, c.v - y, .006) * .8)
    return dict(col=grime(c, col, .55), h=h, rough=r)
@look
def look_wireless(c):
    col, h, r, bare, mid, fine = painted_iron(c, '#3a3d3c', .10, 7)
    if c.w > .25 and .05 < c.h < .15:
        sp = smooth(.045, .043, np.hypot(c.u - .06, c.v - .05)); ho = smooth(.0028, .0018, np.hypot(np.mod(c.u, .008) - .004, np.mod(c.v, .008) - .004)); col = mix(col, rgb('#0c0c0c'), sp * ho); win = smooth(-.001, .001, np.minimum(np.minimum(c.u - .115, .195 - c.u), np.minimum(c.v - .055, .083 - c.v))); col = mix(col, rgb('#c9a24a') * .8, win); col = mix(col, rgb('#241a0c'), win * stamp(c, 'CH 16', FONT_DIAL, c.u - .155, c.v - .069, .014)); r = r * (1 - win) + .25 * win
        for x in (.125, .16, .195, .25): kn = smooth(.0105, .009, np.hypot(c.u - x, c.v - .028)); col = mix(col, rgb('#a5a29a'), kn); h = h + .006 * kn
    return dict(col=grime(c, col, .5), h=h, rough=r)
@look
def look_cushion(c):
    mid, fine = c.fbm(.12, 4, 4), c.fbm(.008, 3, 5); col = rgb('#5b3a2c') * (1 + .12 * mid + .08 * fine)[..., None]; cr = smooth(1.0, 1.14, c.fbm(.045, 3, 14, ridge=True)); col = mix(col, rgb('#2a1a14'), cr * .6); e = np.exp(-c.edge / .012); col = mix(col, rgb('#8a7464'), e * smooth(-.2, .5, mid) * .5); return dict(col=grime(c, col, .6), h=.0012 * mid - .0008 * cr, rough=np.clip(.48 + .2 * cr + .1 * mid, .2, 1))
@look
def look_blanket(c): w = np.sin(c.u / .0045 * np.pi) * np.sin(c.v / .0045 * np.pi); mid = c.fbm(.08, 4, 4); s = smooth(.034, .030, np.abs(c.v - .08)) + smooth(.012, .009, np.abs(c.v - .15)); col = mix(rgb('#4a4c4a') * (1 + .15 * mid + .08 * w)[..., None], rgb('#7c3a2c'), np.clip(s, 0, 1) * .85); return dict(col=grime(c, col, .6), h=.0010 * w + .003 * mid, rough=.95)
@look
def look_mat(c): k = np.maximum(np.sin(c.u / .016 * np.pi), np.sin(c.v / .016 * np.pi)); mid = c.fbm(.12, 4, 4); col = rgb('#24231f') * (1 + .2 * mid)[..., None]; hole = smooth(.0, -.5, k); col = mix(col, rgb('#070605'), hole * .7); return dict(col=mix(col, rgb('#5a5142'), smooth(-.1, .9, mid) * .35), h=-.003 * hole, rough=.8)
@look
def look_oilskin(c, color='#c99a22'): mid, fine = c.fbm(.12, 4, 4), c.fbm(.02, 3, 5); col = rgb(color) * (1 + .12 * mid + .06 * fine)[..., None]; cr = smooth(.70, .88, c.fbm(.06, 4, 14, ridge=True)); col = mix(col, rgb('#4d3a12'), cr * .45); return dict(col=grime(c, mix(col, rgb('#3c3320'), smooth(.2, 1., c.fbm(.2, 4, 8)) * .4), .65), h=.002 * mid - .0008 * cr, rough=np.clip(.40 + .15 * mid, .2, 1))
@look
def look_doorside(c, out=1):
    """the door: two panels, brown outside, cream inside"""
    y = c.v; wide = .10; along, across = c.v, c.u; edge = np.minimum(np.minimum(c.u - .10, c.w - .10 - c.u), np.minimum(y - .12, .98 - y)); pan = smooth(.0, .012, edge); gr = np.exp(-(edge / .006) ** 2); col, h, bare, big, mid, fine = oldpaint(c, along, across, 5 + out, '#5f3a22' if out else '#b0a684', (.10 if out else -.5) + .4 * smooth(.35, .0, y), seed=8, under='#8d6a45', old='#8f7f63'); hand = np.exp(-(np.hypot(c.u - (.06 if out else c.w - .06), y - .98) / .12) ** 2); col = mix(col, rgb('#241c14'), np.clip(gr * .5 + hand * .35 * (1 + mid), 0, .8)); return dict(col=grime(c, col, .5), h=h - .004 * pan - .002 * gr, rough=np.clip(.45 + .1 * fine + .3 * bare, .2, 1))
@look
def look_paper(c, kind=0):
    """what is pinned to the walls: a calendar, a table of tides, a photograph, a note"""
    g = np.random.default_rng(kind + 3); F = FONT_DIAL
    def draw(im, d, n, m):
        d.rectangle([0, 0, n, m], fill=[(226, 220, 200), (222, 216, 190), (232, 228, 214), (226, 206, 120)][kind])
        if kind == 0:
            X, Y = np.meshgrid(np.linspace(0, 1, n), np.linspace(0, 1, m // 2)); a = np.stack([150 - 60 * Y, 170 - 40 * Y, 196 - 40 * Y], 2); z = .55 + .10 * np.sin(X * 5 + 1) + .05 * np.sin(X * 17); a[Y > z] = (74, 88, 70); a[Y > .80] = (96, 116, 124); im.paste(Image.fromarray(a.astype(np.uint8)), (0, 0)); d.text((n * .30, m * .52), 'OCTOBER', font=font(F, n // 9), fill=(150, 40, 30))
            for i in range(31): x, y = n * (.06 + .13 * ((i + 5) % 7)), m * (.61 + .075 * ((i + 5) // 7)); d.text((x, y), str(i + 1), font=font(F, n // 15), fill=(40, 40, 44)); (d.line([(x, y + n // 16), (x + n // 14, y)], fill=(60, 60, 130), width=5) if i < 17 else None)
        elif kind == 1:
            d.text((n * .16, m * .03), 'TIDE TABLE', font=font('typewriter', n // 9), fill=(40, 40, 44))
            for i in range(26): d.text((n * .06, m * (.12 + .033 * i)), f'{i + 1:2d}  {(3 + i * 49 // 60) % 12:02d}{(12 + i * 49) % 60:02d} {3 + g.random() * 1.6:.1f}  {(9 + i * 49 // 60) % 12:02d}{(24 + i * 49) % 60:02d} {g.random():.1f}', font=font('typewriter', n // 15), fill=(50, 50, 56))
        elif kind == 2:
            X, Y = np.meshgrid(np.linspace(0, 1, n - 60), np.linspace(0, 1, m - 60)); a = np.stack([176 - 30 * Y, 178 - 30 * Y, 170 - 26 * Y], 2); a[Y > .62] = (86, 98, 100); b = (np.abs(X - .5) < .26 * (1.2 - Y)) & (Y > .52) & (Y < .74); a[b] = (120, 52, 40); a[(np.abs(X - .42) < .07) & (Y > .34) & (Y < .54)] = (196, 190, 176); a[(np.abs(X - .56) < .006) & (Y > .12) & (Y < .54)] = (60, 50, 44); im.paste(Image.fromarray(np.clip(a * [1.08, 1., .86], 0, 255).astype(np.uint8)), (30, 30))
        else:
            for i, t in enumerate(('ice 40 kg', 'diesel!!', 'net floats', 'ring Ellen', 'bilge pump')): d.text((n * .10, m * (.08 + .17 * i)), t, font=font('hand', n // 6), fill=(36, 40, 80))
    q = _print(c, draw, 640); mid = c.fbm(.05, 4, 4); e = np.exp(-np.minimum(np.minimum(c.u, c.w - c.u), np.minimum(c.v, c.h - c.v)) / .008); q = mix(q, rgb('#8a7040'), np.clip(.16 + .2 * mid + .3 * e, 0, .7)); pin = smooth(.0042, .0032, np.hypot(c.u - c.w / 2, c.v - c.h + .010)); return dict(col=mix(q, rgb('#8e2a20'), pin), h=.003 * pin, rough=.8)

# ---------------------------------------------------------------- inflatables, glass fibre, outboards
def worn(c, seed=0): return c.fbm(.5, 4, seed + 3), c.fbm(.12, 4, seed + 4), c.fbm(.015, 3, seed + 5)
def big_(c): return c.fbm(.5, 4, 68)
def scuffs(c, along, across, seed=0, much=.5):
    """scratches and black marks along `along`"""
    q = np.stack([along, across, across * 0], -1); a = smooth(.74 - .1 * much, .86, c.fbm(.016, 3, seed + 9, stretch=(14, 1, 1), at=q)); b = smooth(.70 - .1 * much, .84, c.fbm(.05, 3, seed + 19, stretch=(7, 1, 1), at=q)); return a * smooth(-.4, .4, c.fbm(.4, 3, seed + 21)), b * smooth(-.2, .6, c.fbm(.5, 3, seed + 23))
TUBEWORDS = [] # words, metres from the stern, degrees up from outside, height
@look
def look_hypalon(c, side=1):
    """rubber cloth of the tubes: orange once as a lamp, bleached on top, black from quays at the side, glued seams, patches"""
    l, a = c.A[..., 0], np.mod(c.A[..., 1] + 180, 360) - 180; big, mid, fine = worn(c); up_ = np.cos(np.radians(a - 80)); col = rgb('#c2481a') * (1 + .10 * big + .07 * mid + .04 * fine)[..., None]; col = mix(col, rgb('#cf7a48'), np.clip(.10 + .34 * smooth(.2, 1, up_) + .16 * mid, 0, .6)); q = np.mod(l + .35, 1.36); seam = np.abs(q - .68); band = smooth(.040, .036, seam); line = np.exp(-((seam - .038) / .0022) ** 2); col = mix(col, rgb('#a83d17') * (1 + .1 * mid)[..., None], band * .45); col = mix(col, rgb('#4b2a18'), line * .55 * (.6 + .4 * mid)); h = .0012 * band
    under = smooth(-20, -70, np.where(a > 90, 180 - a, a)); s1, s2 = scuffs(c, l, a * .0044, 0, .5); near = np.exp(-((a + 6) / 26) ** 2); col = mix(col, rgb('#241c18'), np.clip(s2 * near * 1.1 + s2 * .15, 0, .8)); col = mix(col, rgb('#dcab8a'), s1 * .4)
    for t, x, d, high in TUBEWORDS: w = stamp(c, t, FONT_DIAL, (l - x) * side, np.radians(a - d) * .25, high); wear = smooth(.012, -.004, sample(f_flake(c.px), l * 1.3, a * .0044 * 1.3) - .012 + .012 * mid); col = mix(col, rgb('#191a1c') * (1 + .2 * mid)[..., None], w * wear * .93); h = h + .0003 * w
    salt = smooth(.15, .8, c.fbm(.16, 4, 41, stretch=(1, 1.6, 1))) * smooth(60, -30, np.abs(a) - 20); col = mix(col, rgb('#d8c4ae'), salt * .22); col = mix(col, rgb('#4a3a26'), np.clip(under * .5 + smooth(.3, .9, mid) * .15, 0, .6))
    drag = smooth(.62, .92, c.fbm(.030, 3, 61, stretch=(1, 1, 16)) + .55 * c.fbm(.5, 3, 62)) * np.exp(-((a + 2) / 30) ** 2); col = mix(col, rgb('#1f1b18'), np.clip(drag * .75, 0, .75)); dirty = smooth(.05, .75, c.fbm(.42, 5, 63) + .35 * fine) * smooth(-.6, .5, up_); col = mix(col, rgb('#6b5a48'), dirty * .30)
    for pl, pa, pw, ph, tone in ((1.02 if side > 0 else 4.22, 34, .17, .11, '#b8582c'), (4.36 if side > 0 else 2.12, 2, .10, .13, '#8f3a1c')): e = np.maximum(np.abs(l - pl) / pw, np.abs(np.radians(a - pa) * .25) / ph); e = e + .10 * np.maximum(0, np.abs(l - pl) / pw + np.abs(np.radians(a - pa) * .25) / ph - 1.45); inn = smooth(.505, .49, e); col = mix(col, rgb(tone) * (1 + .08 * mid + .05 * fine)[..., None], inn * .85); col = mix(col, rgb('#3a2418'), np.exp(-((e - .52) / .022) ** 2) * (.45 + .3 * mid)); h = h + .0010 * inn
    wr = c.fbm(.05, 3, 44, stretch=(1, 1, .4)); return dict(col=grime(c, col, .55), h=h + .0009 * wr * smooth(.55, .0, np.abs(seam - .1)) , rough=np.clip(.56 + .10 * mid + .12 * salt - .1 * band, .3, 1))
@look
def look_strakerubber(c): big, mid, fine = worn(c, 5); s1, s2 = scuffs(c, c.u, c.v, 3, .9); col = rgb('#33342f') * (1 + .15 * mid + .1 * fine)[..., None]; return dict(col=grime(c, mix(col, rgb('#8b8a80'), np.clip(s1 * .5 + smooth(.1, .9, mid) * .25, 0, .6)), .4), h=.0004 * fine - .0006 * s1, rough=.78)
@look
def look_patch(c): big, mid, fine = worn(c, 6); e = np.exp(-c.edge / .005); col = rgb('#ab4019') * (1 + .12 * mid + .06 * fine)[..., None]; return dict(col=grime(c, mix(col, rgb('#5a3420'), e * .5), .6), h=.0003 * fine, rough=.62)
def gel(c, tone, seed=0, yellow=.3):
    """gelcoat: chalky, yellowed, scratched, hair cracks round knocks"""
    big, mid, fine = worn(c, seed); col = rgb(tone) * (1 + .06 * big + .05 * mid + .03 * fine)[..., None]; col = mix(col, rgb(tone) * rgb('#d8c48e') * 1.5, np.clip(yellow * (.5 + .6 * mid), 0, .7)); s1, s2 = scuffs(c, c.u + .3 * c.v, c.v - .3 * c.u, seed, .35); col = mix(col, rgb('#35322c'), s2 * .45); col = mix(col, rgb('#5a564c'), s1 * .35); f1, f2, w = c.cells(.055, seed + 7); star = smooth(.004, .001, np.abs(f2 - f1)) * (w > .80) * smooth(.5, .2, f1); col = mix(col, rgb('#4d4739'), star * .55); e = np.exp(-c.edge / .006) * smooth(-.1, .5, mid); col = mix(col, rgb('#6d675a'), e * .6); return col, -.0004 * s1 - .0004 * star, np.clip(.36 + .12 * mid + .2 * s1, .15, 1), mid, fine
@look
def look_hullgrp(c):
    y = c.P[..., 1]; col, h, r, mid, fine = gel(c, '#3b4852', 1, .05); s1, s2 = scuffs(c, c.P[..., 2], c.P[..., 1], 5, .9); col = mix(col, rgb('#9aa0a0'), np.clip(s1 * .7 + s2 * .3, 0, .8)); sl = smooth(.12, -.08, y + .05 * mid + .05 * c.fbm(.10, 4, 12, stretch=(1, 2.4, 1))); col = mix(col, rgb('#4a4c2f') * (1 + .3 * fine)[..., None], sl * .55); return dict(col=grime(c, col, .45), h=h, rough=np.clip(r + .15 * sl, .2, 1))
@look
def look_transomgrp(c, inside=0): col, h, r, mid, fine = gel(c, '#b7b5a9' if inside else '#3b4852', 2, .25 if inside else .05); y = c.P[..., 1]; oil = smooth(.55, .0, np.abs(c.P[..., 0]) + .15 * mid) * smooth(-.1, .5, y); col = mix(col, rgb('#1f1c17'), oil * (.5 if not inside else .25)); sl = smooth(.12, -.08, y + .06 * mid); return dict(col=grime(c, mix(col, rgb('#4a4c2f'), sl * .5 * (1 - inside)), .5), h=h, rough=r)
@look
def look_pad(c): along, across = (c.u, c.v) if c.w > c.h else (c.v, c.u); wc, wh = wood(c, along, across, 4, '#77695a'); mid = c.fbm(.1, 3, 4); return dict(col=grime(c, mix(wc, rgb('#2a2620'), smooth(.1, .8, mid) * .5), .6), h=wh, rough=.75)
@look
def look_deckgrp(c):
    """non-slip deck: a pattern of little lozenges, grey, black where boots stand"""
    x, z = c.P[..., 0], c.P[..., 2]; big, mid, fine = worn(c, 3); p = .022; k = np.abs(np.mod(x / p + z / p, 1) - .5) + np.abs(np.mod(x / p - z / p, 1) - .5); loz = smooth(.44, .60, k); m_ = smooth(.03, .045, np.minimum(np.abs(np.mod(x + .5, 1.0) - .5), np.abs(np.mod(z + .2, 1.15) - .575))); col = rgb('#767b78') * (1 + .06 * big + .08 * mid)[..., None]; col = mix(col, rgb('#4b4c48'), (1 - loz) * m_ * .55); foot = np.exp(-(np.hypot(x * 1.1, z - 1.0) / .45) ** 2) + np.exp(-(np.hypot(x * .8, z + .6) / .7) ** 2) * .5; col = mix(col, rgb('#2b2a26'), np.clip(foot * (.45 + .4 * mid) + .20 * smooth(.2, .8, mid), 0, .75)); sand = smooth(.3, .9, c.fbm(.3, 4, 31)) * smooth(.35, .75, np.abs(x)); col = mix(col, rgb('#9c8b6c'), sand * .35); oil = np.exp(-(np.hypot(x * .9, z - 2.35) / .42) ** 2) * (.6 + .5 * mid); col = mix(col, rgb('#1d1b17'), np.clip(oil, 0, .75)); s1, s2 = scuffs(c, z, x, 9, .8); col = mix(col, rgb('#9da09a'), np.clip(s1 * .55, 0, .6)); col = mix(col, rgb('#23221f'), np.clip(s2 * .5, 0, .6)); st = smooth(.25, .8, c.fbm(.22, 5, 34) + .3 * fine); col = mix(col, rgb('#4c4a3e'), st * .38); wet = smooth(.35, .8, c.fbm(.6, 3, 33)); return dict(col=grime(c, col, .6), h=.0012 * loz * m_, rough=np.clip(.70 - .42 * wet + .1 * fine, .15, 1))
@look
def look_grp(c, console=0, lid=0):
    col, h, r, mid, fine = gel(c, '#c3c1b5', 4); s = nailspots(c, .28, .004) * .6; col = rusted(c, col, s * .8); drip = smooth(.72, .85, c.fbm(.035, 3, 15, stretch=(1, 9, 1))); col = mix(col, rgb('#80704c'), drip * .25)
    low = smooth(.62, .22, c.P[..., 1]) * smooth(.6, .2, np.abs(c.N[..., 1])); kick = smooth(.30, .75, c.fbm(.10, 4, 64, stretch=(1, .45, 1)) + .5 * fine); col = mix(col, rgb('#3b3831'), np.clip(low * (.18 + .62 * kick), 0, .75)); s1, s2 = scuffs(c, c.P[..., 0] + c.P[..., 2], c.P[..., 1], 65, 1.1); col = mix(col, rgb('#24221f'), np.clip(s2 * (.25 + low) * .8, 0, .8)); tide = smooth(.25, .85, c.fbm(.30, 5, 66)) ; col = mix(col, rgb('#8d8263'), tide * .30); hair = smooth(1.16, 1.26, c.fbm(.09, 3, 67, ridge=True)) * smooth(.0, .6, big_(c)); col = mix(col, rgb('#4a4436'), hair * .55); h = h - .0003 * hair
    if lid: f = np.abs(np.minimum(np.minimum(c.u, c.w - c.u), np.minimum(c.v, c.h - c.v)) - .03); col = mix(col, rgb('#22211d'), np.exp(-(f / .0022) ** 2) * .85); h = h - .002 * np.exp(-(f / .0022) ** 2)
    if console and c.w > .5 and c.h > .5: # a notice screwed on, the screws bleed
        x, y = c.u - c.w * .5, c.v - .42; pl = smooth(-.001, .001, .075 - np.abs(x)) * smooth(-.001, .001, .045 - np.abs(y)); col = mix(col, rgb('#a59a3c'), pl); col = mix(col, rgb('#1d1c18'), pl * np.maximum(stamp(c, 'MAX 6 PERSONS', FONT_DIAL, x, y - .018, .014), stamp(c, 'WEAR YOUR KILL CORD', FONT_DIAL, x, y + .012, .010)))
    return dict(col=grime(c, col, .6), h=h, rough=r)
@look
def look_saddle(c):
    """black vinyl over foam: cracks, a seam round it, silver tape where it tore"""
    big, mid, fine = worn(c, 7); col = rgb('#232427') * (1 + .18 * mid + .10 * fine)[..., None]; cr = smooth(1.10, 1.24, c.fbm(.030, 3, 14, ridge=True)) * smooth(-.1, .5, big); col = mix(col, rgb('#4f4a41'), cr * .35); e = np.exp(-((c.edge - .022) / .0016) ** 2); st = e * (np.mod((c.u + c.v) / .009, 1) > .35); col = mix(col, rgb('#8d8b80'), st * .45); col = mix(col, rgb('#6e6a60'), np.clip(smooth(.0, .9, mid) * .28, 0, .4)); h = .0010 * mid - .0008 * cr - .0012 * e
    if c.w > .3 and c.h > .3: t = smooth(-.001, .001, .026 - np.abs((c.u - c.w * .62) * .94 + (c.v - c.h * .4) * .34)) * smooth(-.001, .002, .085 - np.abs((c.v - c.h * .4) * .94 - (c.u - c.w * .62) * .34)); col = mix(col, rgb('#8f918f') * (1 + .15 * mid)[..., None], t * .9); h = h + .0006 * t
    return dict(col=grime(c, col, .55), h=h, rough=np.clip(.46 + .16 * mid + .2 * cr, .2, 1))
@look
def look_airbag(c): big, mid, fine = worn(c, 8); w = np.sin(c.u / .0036) * np.sin(c.v / .0036); f = c.fbm(.08, 3, 14, stretch=(1, 5, 1), ridge=True); col = rgb('#5d6163') * (1 + .10 * mid + .04 * w)[..., None]; col = mix(col, rgb('#8c8a80'), smooth(.0, .9, big) * .3); return dict(col=grime(c, mix(col, rgb('#2c2b28'), smooth(.5, .9, f) * .3), .6), h=.0030 * f + .0002 * w, rough=.82)
@look
def look_firstaid(c): big, mid, fine = worn(c, 9); col = rgb('#b9b7aa') * (1 + .05 * mid)[..., None]; x, y = np.abs(c.u - c.w / 2), np.abs(c.v - c.h / 2); k = min(c.w, c.h) * .30; b = smooth(-.001, .001, k * 1.25 - np.maximum(x, y)); cr = np.maximum((x < k * .30) & (y < k), (y < k * .30) & (x < k)); col = mix(col, rgb('#2f6b45') * (1 + .1 * mid)[..., None], b); col = mix(col, rgb('#c9c7ba'), cr * b); s1, s2 = scuffs(c, c.u, c.v, 9, .6); return dict(col=grime(c, mix(col, rgb('#3a372f'), s2 * .5 + s1 * .3), .6), h=-.0003 * s1, rough=.5)
@look
def look_fueltank(c): big, mid, fine = worn(c, 10); col = rgb('#9c2a1c') * (1 + .10 * mid)[..., None]; rib = smooth(.004, .002, np.abs(np.mod(c.v, .075) - .037)); col = mix(col, rgb('#b86a55'), smooth(.0, .9, mid) * .25); t = np.maximum(stamp(c, 'PETROL', FONT_DIAL, c.u - c.w / 2, c.v - c.h * .55, .045), stamp(c, '25 L', FONT_DIAL, c.u - c.w / 2, c.v - c.h * .33, .030)) if c.w > .2 and c.h > .2 else 0; col = mix(col, rgb('#cfc8b4'), np.asarray(t * np.ones_like(mid)) * smooth(.7, .3, mid) * .8); return dict(col=grime(c, col, .65), h=.0010 * rib, rough=.5)
@look
def look_throwbag(c): big, mid, fine = worn(c, 11); w = np.sin(c.u / .003) * np.sin(c.v / .003); col = rgb('#c2a126') * (1 + .10 * mid + .05 * w)[..., None]; b = smooth(.018, .015, np.abs(c.v - c.h * .5)); return dict(col=grime(c, mix(col, rgb('#8f8d84'), b * .8), .6), h=.0015 * mid, rough=.85)
@look
def look_steelpipe(c): big, mid, fine = worn(c, 12); col = rgb('#a3a6a6') * (1 + .08 * mid + .04 * fine)[..., None]; t = smooth(.35, .85, mid + .3 * fine); col = rusted(c, col, t * .5, '#5a3218', '#a0622c'); return dict(col=grime(c, col, .4), h=.0001 * fine, rough=np.clip(.30 + .12 * mid + .35 * t, .15, 1), metal=np.clip(.85 - .6 * t, 0, 1))
def alloy(c, tone, seed, amount=0.):
    """painted light metal: where paint is gone it is grey and has a white bloom"""
    big, mid, fine = worn(c, seed); a = sample(f_pock(c.px * 2.6), c.u * 2.6 + hsh(c.seed), c.v * 2.6) / 2.6; d = a - .014 + .006 * mid + .005 * big + amount * .012 + np.exp(-c.edge / .006) * .016; bare = smooth(-.001, .001, d); halo = smooth(-.008, 0, d) * (1 - bare); col = rgb(tone) * (1 + .10 * big + .08 * mid + .05 * fine)[..., None]; col = mix(col, rgb('#a9aaa2'), halo * .5); col = mix(col, rgb('#85877f') * (1 + .2 * fine)[..., None], bare); return col, .0006 * (1 - bare), np.clip(.40 + .1 * mid + .25 * bare, .2, 1), .5 * bare, mid, fine
@look
def look_greyleg(c): col, h, r, me, mid, fine = alloy(c, '#3a3f43', 13); y = c.P[..., 1]; sl = smooth(.0, -.35, y + .15 * mid); col = mix(col, rgb('#54573d') * (1 + .3 * fine)[..., None], sl * .45); return dict(col=grime(c, col, .5), h=h, rough=np.clip(r + .2 * sl, .2, 1), metal=me * (1 - sl))
@look
def look_pan(c): big, mid, fine = worn(c, 14); s1, s2 = scuffs(c, c.u, c.v, 14, .6); col = rgb('#26282a') * (1 + .12 * mid)[..., None]; return dict(col=grime(c, mix(col, rgb('#7c7b74'), s1 * .4 + smooth(.1, .9, mid) * .18), .5), h=.0002 * fine, rough=.55)
@look
def look_cowl(c, color='#2b2d2f', stripe='#b8b4a6', name='90'):
    """engine cover: gloss gone dull, two stripes, a number, no maker"""
    col, h, r, me, mid, fine = alloy(c, color, 15, -.5); s1, s2 = scuffs(c, c.u, c.v, 15, .5); f = c.v / c.h; v = c.v; hi = c.h * .30
    for y, w in ((hi, .020), (hi + .034, .008)): col = mix(col, rgb(stripe) * (1 + .1 * mid)[..., None], smooth(w / 2 + .001, w / 2 - .001, np.abs(v - y)) * smooth(.95, .5, mid) * (np.abs(np.mod(c.u / c.w + .25, .5) - .25) < .19))
    for q in (.25, .75): col = mix(col, rgb('#c9c6ba'), stamp(c, name, FONT_DIAL, -(c.u - c.w * q), v - hi - .088, .052) * smooth(.9, .4, mid) * .9)
    up_ = smooth(.15, .9, c.N[..., 1]); drip = smooth(.42, .80, c.fbm(.022, 3, 16, stretch=(1, 11, 1))) * (1 - .8 * up_); oily = smooth(.05, .75, c.fbm(.17, 4, 17) + .25 * fine - .25 * up_); pale = float(rgb(color).mean()) > .3; col = mix(col, rgb('#a99263' if pale else '#77776f') * (1 + .1 * mid)[..., None], np.clip(up_ * (.30 + .25 * mid), 0, .5)); col = mix(col, rgb('#4d4536' if pale else '#161512'), np.clip(drip * .34 + oily * .30, 0, .6)); chip = smooth(.62, .70, c.fbm(.05, 5, 18) + .12 * fine); rim = smooth(.60, .72, c.fbm(.03, 4, 19) + .5 * np.exp(-c.edge / .012)); k = np.clip(chip + rim, 0, 1); col = mix(col, rgb('#54585a'), k * .85); col = mix(col, rgb('#2c2a26'), s2 * .5); h = h - .0005 * k
    salt = smooth(.2, .9, c.fbm(.07, 4, 41, stretch=(1, 2, 1))); col = mix(col, rgb('#9a978c'), salt * .22); return dict(col=grime(c, mix(col, rgb('#8c8a82'), s1 * .6), .4), h=h - .0002 * s1, rough=np.clip(r - .06 + .2 * salt, .2, 1), metal=me)

# ---------------------------------------------------------------- the tin boat
RIBLINES, BOWWORDS = [], []
def dented(c): return .006 * c.fbm(.30, 3, 51) + .0025 * c.fbm(.09, 3, 52)
def riveted(c, along, across, step=.045):
    """rows of rivets on the ribs (planes across the boat) and along keel and gunwale: height, and a mask of their heads"""
    r = np.full(c.u.shape, 9., f32); k = np.round(across / step) * step
    for z in RIBLINES:
        for d in (-.014, .014): r = np.minimum(r, np.hypot(along - z - d, across - k))
    return r
def bare_tin(c, seed=0):
    """aluminium out in the weather: dull, blotched, scratched bright, white where salt or lime has dried"""
    big, mid, fine = worn(c, seed); s1, s2 = scuffs(c, c.P[..., 2] if not c.tile else c.u, c.P[..., 0] + c.P[..., 1] if not c.tile else c.v, seed, .9); col = rgb('#8b8e8b') * (1 + .10 * big + .10 * mid + .05 * fine)[..., None]; col = mix(col, rgb('#6c6e69'), smooth(.0, .8, mid) * .5); col = mix(col, rgb('#b9bbb7'), s1 * .6); w = smooth(.35, .9, c.fbm(.09, 4, seed + 31)); col = mix(col, rgb('#b5b4aa'), w * .35); return col, -.0003 * s1, np.clip(.50 + .12 * mid - .18 * s1 + .2 * w, .25, 1), np.clip(.72 - .45 * w - .15 * smooth(0, .8, mid), 0, 1), mid, fine
@look
def look_tinout(c, side=1, transom=0):
    z, y = c.P[..., 2], c.P[..., 1]; g = c.A[..., 1]; bc, bh, br, bm, mid, fine = bare_tin(c, 1); big = c.fbm(.9, 3, 3); top = rgb('#4c5b45') * (1 + .12 * big + .10 * mid + .05 * fine)[..., None]; top = mix(top, rgb('#8a937c'), np.clip(.18 + .22 * c.fbm(.05, 4, 6, stretch=(1, 7, 1)) + .15 * big, 0, .55)); s1, s2 = scuffs(c, z if not transom else c.P[..., 0], y, 2, 1.2); a = sample(f_pock(c.px * 2), c.u * 2, c.v * 2) / 2; low = smooth(.10, -.10, y); d = a - .018 + .010 * mid + .018 * low + .010 * np.exp(-((y - .43) / .03) ** 2); d = np.maximum(d, s1 * .02 - .010 + .006 * low); bare = smooth(-.0008, .0008, d); col = mix(top, bc, bare); h = .0004 * (1 - bare) + bh + dented(c)
    if not transom: r = riveted(c, z, g); r = np.minimum(r, np.hypot(np.mod(z, .06) - .03, y - DECKTIN(z) + .035)); hd = smooth(.0062, .0040, r); h = h + .0014 * hd; col = mix(col, bc, hd * smooth(-.2, .5, mid) * .7); col = mix(col, rgb('#26271f'), np.exp(-((r - .007) / .002) ** 2) * .35)
    for words, zc, yc, high in BOWWORDS:
        if not transom: w = stamp(c, words, FONT_DIAL, (z - zc) * (1 if side < 0 else -1), y - yc - .22 * -(z - zc), high); col = mix(col, rgb('#c2bda8') * (1 + .1 * mid)[..., None], w * (1 - bare) * .9)
    sl = smooth(.09, -.06, y + .10 * c.fbm(.08, 4, 22, stretch=(1, 2.4, 1))); col = mix(col, rgb('#4d4a30') * (1 + .35 * fine)[..., None], sl * .62); mud = smooth(.2, .8, c.fbm(.12, 4, 23, stretch=(1, 2, 1))) * smooth(.30, .0, y); col = mix(col, rgb('#6d5f45'), mud * .35); return dict(col=grime(c, col, .45), h=h, rough=np.clip(.55 * (1 - bare) + br * bare + .2 * sl, .2, 1), metal=bm * bare * (1 - sl))
DECKTIN = lambda z: np.full(np.shape(z), .43, f32)
@look
def look_tinin(c, transom=0):
    """inside: bare metal, mud and leaves in the bilge, wet in the deepest part"""
    z, y, x = c.P[..., 2], c.P[..., 1], c.P[..., 0]; col, h, r, me, mid, fine = bare_tin(c, 4); h = h - .5 * dented(c); deep = smooth(-.04, -.12, y + .03 * mid); col = mix(col, rgb('#4b4331') * (1 + .3 * fine)[..., None], np.clip(deep * (.75 + .3 * mid), 0, .9)); wet = smooth(.36, .15, np.abs(x) + .10 * mid) * smooth(-.6, 1.8, z) * deep; col = mix(col, rgb('#1d1c14'), wet * .7); c1, c2, w = c.cells(.055, 31); leaf = smooth(.30, .22, c1 * (1 + .4 * fine)) * (w > .80) * deep; col = mix(col, rgb('#6b4a26') * (.7 + .8 * w)[..., None], leaf * .9)
    if not transom: rv = riveted(c, z, c.A[..., 1]); hd = smooth(.0062, .0040, rv); h = h + .0012 * hd; col = mix(col, rgb('#33322a'), np.exp(-((rv - .007) / .002) ** 2) * .4)
    run = smooth(.5, .9, c.fbm(.04, 4, 33, stretch=(1, 8, 1))) * (1 - deep); col = mix(col, rgb('#5f5b4d'), run * .35); return dict(col=grime(c, col, .6), h=h, rough=np.clip(r + .15 * deep - .55 * wet, .08, 1), metal=np.clip(me * (1 - deep), 0, 1))
@look
def look_tinpart(c): col, h, r, me, mid, fine = bare_tin(c, 6); k = smooth(.004, .003, np.hypot(np.mod(c.u, .06) - .03, np.mod(c.v, .1) - .05)); return dict(col=grime(c, mix(col, rgb('#5a5544'), smooth(-.1, .8, mid) * .4), .5), h=h + .001 * k, rough=r, metal=me * .8)
@look
def look_tinplate(c): col, h, r, me, mid, fine = bare_tin(c, 7); p = np.abs(np.mod((c.u + c.v) / .024, 1) - .5) + np.abs(np.mod((c.u - c.v) / .024, 1) - .5); return dict(col=grime(c, col, .5), h=.0010 * smooth(.35, .6, p), rough=r, metal=me)
@look
def look_gunwale(c): col, h, r, me, mid, fine = bare_tin(c, 8); s1, s2 = scuffs(c, c.u, c.v, 9, 1.4); col = mix(col, rgb('#c3c5c1'), s1 * .4); return dict(col=grime(c, mix(col, rgb('#3a382f'), s2 * .4), .4), h=h - .0006 * s2, rough=np.clip(r - .1, .2, 1), metal=me)
@look
def look_bench(c, front=0):
    big, mid, fine = worn(c, 9); bc, bh, br, bm, _, _ = bare_tin(c, 10); top = rgb('#5f6f5a') * (1 + .10 * big + .08 * mid + .04 * fine)[..., None]; top = mix(top, rgb('#97a08a'), np.clip(.15 + .2 * mid, 0, .5)); s1, s2 = scuffs(c, c.P[..., 0], c.P[..., 2] + c.P[..., 1], 12, 1.); sit = np.exp(-(np.hypot(np.abs(c.P[..., 0]) - .27, np.mod(c.P[..., 2], 1.2) - .35) / .22) ** 2) * (1 - front); a = sample(f_pock(c.px * 2.2), c.u * 2.2 + 1, c.v * 2.2) / 2.2; d = np.maximum(a - .015 + .008 * mid + .010 * sit + .006 * front * smooth(0., -.1, c.P[..., 1]), s1 * .02 - .012); bare = smooth(-.0008, .0008, d); col = mix(top, bc, bare); col = mix(col, rgb('#5a4e38'), np.clip(smooth(.1, .9, mid) * .35 + front * smooth(.08, -.10, c.P[..., 1]) * .6, 0, .8)); return dict(col=grime(c, col, .55), h=.0004 * (1 - bare) + .4 * dented(c), rough=np.clip(.55 * (1 - bare) + br * bare, .2, 1), metal=bm * bare)
@look
def look_slat(c): along, across = (c.u, c.v) if c.w > c.h else (c.v, c.u); col, h = wood(c, along, across, c.seed, '#7d7160'); mid = c.fbm(.12, 4, 4); col = mix(col, rgb('#4d4330'), smooth(-.1, .7, mid) * .55); n = nailspots(c, .40, .005); return dict(col=grime(c, rusted(c, col, n * .7), .5), h=h * 1.6, rough=.8)
@look
def look_oar(c, blade=0):
    """ash, varnished once, grey where hands and water have been, leather in the middle, tip and grip painted"""
    along, across = (c.u, c.v) if c.w > c.h else (c.v, c.u); z = c.u if not blade else c.u; wc, wh = wood(c, along, across, 3, '#a08258', hue=.05); mid, fine = c.fbm(.10, 4, 4), c.fbm(.015, 3, 5); d = sample(f_peel(c.px * 1.6), along * 1.6, across * 1.6) / 1.6 - .010 + .012 * mid; gc, gh = wood(c, along, across, 5, '#8d8372'); col = mix(wc, gc, smooth(-.003, .003, d) * .85); h = wh * .6
    if not blade: le = smooth(.015, .010, np.abs(c.u - c.w * .42) - .10); col = mix(col, rgb('#4a2f1e') * (1 + .2 * mid)[..., None], le); h = h + .0012 * le
    else: tip = smooth(.300, .306, c.u + .006 * mid); chip = smooth(.004, -.002, sample(f_flake(c.px * 2), c.u * 2, c.v * 2) / 2 - .006 + .008 * mid + .012 * np.exp(-(c.w - c.u) / .02)); col = mix(col, rgb('#9c3526') * (1 + .12 * mid)[..., None], tip * chip * .92)
    return dict(col=grime(c, col, .4), h=h, rough=np.clip(.45 + .15 * mid + .2 * smooth(-.003, .003, d), .2, 1))
@look
def look_boatcushion(c): big, mid, fine = worn(c, 16); w = np.sin(c.u / .003) * np.sin(c.v / .003); col = rgb('#b1501f') * (1 + .10 * mid + .05 * w)[..., None]; col = mix(col, rgb('#c08a62'), np.clip(.2 + .3 * big, 0, .5)); b = smooth(.020, .017, np.abs(c.u - c.w / 2)) if c.w > .3 and c.h > .3 else np.zeros(c.u.shape, f32); col = mix(col, rgb('#b9b3a0'), b * .7); e = np.exp(-((c.edge - .012) / .002) ** 2); return dict(col=grime(c, mix(col, rgb('#3c3425'), smooth(.1, .9, mid) * .35), .6), h=.002 * mid + .001 * b - .001 * e, rough=.88)
@look
def look_tacklebox(c): col, h, r, bare, mid, fine = painted_iron(c, '#46543f', .30, 8); f = smooth(.0025, .001, np.abs(c.v - c.h * .72)) if c.h < .2 and c.w > .1 else 0; return dict(col=grime(c, mix(col, rgb('#15150f'), np.asarray(f * np.ones_like(mid)) * .8), .55), h=h, rough=r)

# ---------------------------------------------------------------- things of the water and the harbour (things.py)
def tide(c, col, h, r, top=.10, slime=.45, deep=0.):
    """what the water does to whatever stands or floats in it: slime above the line, weed at it, barnacles and mussels below"""
    y = c.P[..., 1]; mid, fine = c.fbm(.14, 4, 61), c.fbm(.03, 3, 62); s = smooth(top + slime, top, y + .12 * mid + .06 * c.fbm(.06, 3, 63, stretch=(1, 3, 1))); col = mix(col, rgb('#3f4527') * (1 + .4 * fine)[..., None], s * .62); w = smooth(top + .05, top - .10, y + .06 * mid); col = mix(col, rgb('#23281a') * (1 + .4 * fine)[..., None], w * .75); c1, c2, k = c.cells(.022, 64); b = smooth(.44, .30, c1) * smooth(top + .02, top - .10, y + .05 * mid) * smooth(.0, .45, c.fbm(.12, 3, 65)); col = mix(col, rgb('#8f8b7a') * (.7 + .5 * k)[..., None], b * .85); q1, q2, q = c.cells(.045, 66); mu = smooth(.40, .30, q1) * smooth(top - .15, top - .45, y + .1 * mid); col = mix(col, rgb('#14161c') * (.7 + .8 * q)[..., None], mu * .9)
    return col, h + .004 * b * (1 - c1) + .010 * mu * (.5 - q1) + .0015 * w * fine, np.clip(r * (1 - .45 * w) + .1 * b, .15, 1)
def gulls(c, col, much=.5):
    """what gulls leave behind: white, run down"""
    a = smooth(.62 - .25 * much, .80, c.fbm(.07, 4, 71, stretch=(1, 4.5, 1))) * smooth(-.3, .5, c.fbm(.35, 3, 72)); return mix(col, rgb('#c9c6b6'), a * .8)
@look
def look_buoysteel(c, color='#8e2a1e', word=None):
    col, h, r, bare, mid, fine = painted_iron(c, color, .30, 20); pale = smooth(.2, 1.1, c.P[..., 1]); col = mix(col, col * .75 + .035, (1 - bare) * np.clip(.15 + .3 * pale + .2 * mid, 0, .6))
    if word:
        for q in (.0, .5, 1.): col = mix(col, rgb('#c9c4b2'), stamp(c, word, FONT_DIAL, (c.u - c.w * (q + .25 if q < 1 else 9)), c.v - c.h * (.52 if c.h < .45 else .34), .21 if c.h < .45 else .17) * (1 - bare) * .9)
    rn = smooth(.66, .82, c.fbm(.03, 3, 73, stretch=(1, 12, 1))) * smooth(-.2, .4, mid); col = rusted(c, col, rn * .7); col = gulls(c, col, .6 if c.P[..., 1].mean() > .45 else .1); col, h, r = tide(c, col, h, r, .06, .30); return dict(col=grime(c, col, .5), h=h, rough=r)
@look
def look_lensglass(c, tint='#8e1f14'): mid = c.fbm(.03, 3, 4); rib = np.sin(c.v / .009 * 2 * np.pi); col = rgb(tint) * (.75 + .30 * rib + .15 * mid)[..., None]; return dict(col=mix(col, rgb('#8c8874'), np.clip(.10 + .15 * mid, 0, .4)), h=.0006 * rib, rough=.18)
@look
def look_floatball(c, color='#c4561f'):
    big, mid, fine = worn(c, 21); y = c.P[..., 1]; col = rgb(color) * (1 + .08 * big + .06 * mid)[..., None]; col = mix(col, rgb('#d09a72'), np.clip(smooth(.05, .34, y) * .45 + .15 * mid, 0, .65)); s1, s2 = scuffs(c, c.u, c.v, 21, .8); col = mix(col, rgb('#2a221c'), s2 * .4); col = mix(col, rgb('#e0b494'), s1 * .4); seam = np.exp(-((y - .06) / .004) ** 2); h = .0015 * seam; col = gulls(c, col, .5); col, h, r = tide(c, col, h, .5 + .1 * mid, -.02, .16); return dict(col=grime(c, col, .4), h=h, rough=r)
@look
def look_postboard(c): along, across = (c.u, c.v) if c.w > c.h else (c.v, c.u); col, h, bare, big, mid, fine = oldpaint(c, along, across, c.seed, '#bfbaab', .05, seed=9, old='#7a3a2c'); n = nailspots(c, .36, .004); return dict(col=grime(c, rusted(c, col, n * .8), .6), h=h, rough=np.clip(.62 + .2 * bare, 0, 1))
@look
def look_sign(c, words='LIFE RING'): col, h, bare, big, mid, fine = oldpaint(c, c.u, c.v, 3, '#bfbaab', -.35, seed=9); col = mix(col, rgb('#93291c') * (1 + .15 * mid)[..., None], stamp(c, words, FONT_DIAL, c.u - c.w / 2, c.v - c.h / 2, c.h * .62) * (1 - bare) * .92); return dict(col=grime(c, col, .5), h=h, rough=.62)
@look
def look_fenderskin(c): big, mid, fine = worn(c, 22); s1, s2 = scuffs(c, c.v, c.u, 22, 1.2); f = c.v / c.h; col = rgb('#b5b3a6') * (1 + .06 * mid)[..., None]; e = smooth(.16, .13, np.minimum(f, 1 - f)); col = mix(col, rgb('#2f4a72'), e * .9); col = mix(col, rgb('#2a2723'), s2 * .55 + smooth(.1, .9, mid) * .12); rib = np.sin(c.u / c.w * 2 * np.pi * 12) * smooth(.14, .18, np.minimum(f, 1 - f)); return dict(col=grime(c, mix(col, rgb('#5a5638'), smooth(.2, .9, c.fbm(.15, 4, 23)) * .35), .5), h=.0008 * rib, rough=.5)
@look
def look_stoneblock(c, wall=0, coping=0):
    """a block of granite, hewn: grain, chisel marks along its rim, iron stains; in the wall also what the tide leaves"""
    big, mid, fine = worn(c, 23); g1 = c.fbm(.006, 2, 24); g2 = c.cells(.007, 25)[2]; t = hsh(c.seed, 1); warm = hsh(c.seed, 2) - .4; col = rgb('#837e73') * (.60 + .62 * t + .12 * big + .16 * mid + .12 * g1)[..., None] * np.array([1 + .22 * warm, 1, 1 - .34 * warm], f32); col = mix(col, rgb('#4b4943'), smooth(.80, .95, g2) * .35); col = mix(col, rgb('#b0aa9c'), smooth(.10, .02, g2) * .25); ch = np.sin((c.u + c.v) / .012 * 2 * np.pi + 2 * mid) * np.exp(-c.edge / .03); h = .007 * c.fbm(.09, 4, 26) + .0016 * g1 + .0016 * ch; st = smooth(.4, .9, c.fbm(.2, 4, 27, stretch=(1, 2, 1))); col = mix(col, rgb('#7a5a38'), st * .3); li = c.cells(.05, 28); col = mix(col, rgb('#a7a58a') * (.8 + .4 * li[2])[..., None], smooth(.36, .28, li[0] + .10 * fine) * (li[2] > .7) * (.55 if coping else .25)); r = np.full(c.u.shape, .86, f32) + .06 * fine
    e = np.exp(-c.edge / .012); col = mix(col, rgb('#4a4a36'), e * smooth(-.2, .5, mid) * .5)
    if coping: w = smooth(.0, .8, c.fbm(.5, 3, 29)); col = mix(col, rgb('#5d5a50'), w * .3); r = r - .15 * w
    if wall: col = mix(col, col * .62, smooth(1.0, .55, c.P[..., 1] + .15 * mid)); rn = smooth(.66, .84, c.fbm(.04, 3, 30, stretch=(1, 11, 1))); col = mix(col, rgb('#3a3930'), rn * .45); col, h, r = tide(c, col, h, r, .12, .75)
    return dict(col=grime(c, col, .6), h=h, rough=np.clip(r, .2, 1))
@look
def look_ashlar(c):
    """a wall of blocks painted on one face: for the ends and the back of a quay"""
    y, u = c.P[..., 1], c.u; r = np.floor((y + 2.4) / .3575); q = u / .82 + .5 * np.mod(r, 2) + .13 * hsh(r); k = np.floor(q); d = np.minimum(np.minimum(np.mod(y + 2.4, .3575), .3575 - np.mod(y + 2.4, .3575)), np.minimum(q - k, 1 - q + k) * .82) + .004 * c.fbm(.03, 3, 5); s = smooth(.004, .013, d); t = hsh(r * 17 + k); mid, fine = c.fbm(.12, 4, 4), c.fbm(.012, 3, 6); col = rgb('#837e73') * (.60 + .62 * t + .16 * mid + .10 * fine)[..., None] * np.stack([1 + .22 * (hsh(r * 17 + k, 2) - .4), np.ones_like(t), 1 - .34 * (hsh(r * 17 + k, 2) - .4)], -1); col = mix(np.broadcast_to(rgb('#37352e'), (*u.shape, 3)), col, s); col, h, ro = tide(c, col, .012 * s + .004 * mid, np.full(u.shape, .88, f32), .12, .75); return dict(col=grime(c, col, .5), h=h, rough=ro)
@look
def look_mortar(c, flipx=0): mid = c.fbm(.08, 4, 4); col, h, r = tide(c, rgb('#37352e') * (1 + .3 * mid)[..., None], .004 * mid, np.full(c.u.shape, .95, f32), .12, .75); return dict(col=col * .7, h=h, rough=r)
@look
def look_setts(c):
    """stone setts behind the coping, moss and dirt between them, worn to a shine"""
    x, z = c.u, c.v; row = np.floor(x / .115); q = z / .165 + .5 * np.mod(row, 2) + .2 * hsh(row); k = np.floor(q); fx, fz = (x / .115 - row - .5) * .115, (q - k - .5) * .165; id_ = row * 57 + k; jx, jz = .0575 - np.abs(fx), .0825 - np.abs(fz); d = np.minimum(jx, jz) + .003 * c.fbm(.02, 3, 4); s = smooth(.004, .012, d); dome = 1 - np.clip((fx / .0575) ** 4 + (fz / .0825) ** 4, 0, 1); mid, fine, big = c.fbm(.3, 4, 5), c.fbm(.01, 3, 6), c.fbm(1.1, 3, 7); t = hsh(id_, 3); col = rgb('#74716a') * (.70 + .55 * t + .10 * fine)[..., None] * np.stack([1 + .08 * (hsh(id_, 4) - .5), np.ones_like(t), 1 - .08 * (hsh(id_, 4) - .5)], -1); moss = smooth(.0, .7, mid); ground = mix(np.broadcast_to(rgb('#3b352a'), (*x.shape, 3)), rgb('#4c5530'), moss * .8); col = mix(ground, col, s); col = mix(col, rgb('#4d483c'), smooth(.1, .9, big) * .25); return dict(col=grime(c, col, .5), h=s * (.006 + .006 * dome) + .0015 * (t - .5) + .0006 * fine, rough=np.clip(.80 - .22 * s * dome * smooth(-.2, .6, big), .3, 1))
@look
def look_jettyplank(c, new=0):
    along, across = (c.u, c.v) if c.w > c.h else (c.v, c.u); x = c.P[..., 0]; wc, wh = wood(c, along, across, c.seed, '#948b7d' if not new else '#9b8662'); mid, fine = c.fbm(.2, 4, 4), c.fbm(.03, 3, 5); even = rgb('#948b7d' if not new else '#9b8662') * (.75 + .5 * hsh(c.seed, 3)); col = mix(wc, np.broadcast_to(even, wc.shape), np.full(x.shape, .64, f32)) * (1 + .13 * c.fbm(.012, 3, 41, stretch=(1, 1, 1), at=np.stack([along * .06, across, across * 0], -1)))[..., None]; edge = smooth(.014, .002, np.minimum(across, min(c.w, c.h) - across) + .006 * mid); col = mix(col, rgb('#4a4336'), edge * .55); col = mix(col, rgb('#5b5443'), np.clip(smooth(.0, .8, mid) * .45, 0, .6)); r = np.full(x.shape, 9., f32)
    for b in (-.66, 0, .66): r = np.minimum(r, np.hypot(x - b, np.abs(across - min(c.w, c.h) / 2) - .035))
    hd = np.exp(-(r / .005) ** 2); col = rusted(c, col, hd * 1.1 + .5 * np.exp(-(r / .016) ** 2) * (.5 + mid)); crack = smooth(.86, .95, c.fbm(.02, 3, 14, stretch=(24, 1, 1), at=np.stack([along, across, across * 0], -1), ridge=True)); col = mix(col, rgb('#231d16'), crack * .7); col = gulls(c, col, .15); moss = smooth(.35, .8, c.fbm(.35, 4, 31)); col = mix(col, rgb('#4d5636'), moss * .35 * (1 - new)); return dict(col=grime(c, col, .55), h=wh * 1.2 - .0018 * crack - .001 * hd, rough=np.clip(.82 + .05 * fine, 0, 1))
@look
def look_bearer(c): along, across = (c.u, c.v) if c.w > c.h else (c.v, c.u); col, h = wood(c, along, across, c.seed, '#5d5142'); mid = c.fbm(.2, 4, 4); col = mix(col, rgb('#2c261d'), smooth(-.3, .7, mid) * .5); n = nailspots(c, .72, .012); col = rusted(c, col, n * .8); col, h, r = tide(c, col, h * 1.4, np.full(c.u.shape, .85, f32), .14, .42); return dict(col=grime(c, col, .6), h=h, rough=r)
@look
def look_pile(c):
    if c.par.get('edges'): q = np.hypot(c.u - c.w / 2, c.v - c.h / 2); mid = c.fbm(.05, 4, 4); ring = np.sin((q + .004 * mid) / .0052 * 2 * np.pi); a = np.arctan2(c.v - c.h / 2, c.u - c.w / 2); ck = smooth(.04, .0, np.abs(np.mod(a + .3 * mid, 2.1) - 1.0) * q * 6) * smooth(.01, .04, q); col = rgb('#857a68') * (1 + .16 * ring + .15 * mid)[..., None]; col = gulls(c, mix(col, rgb('#1f1a14'), ck * .8), .7); return dict(col=grime(c, col, .4), h=.0008 * ring - .004 * ck, rough=.85)
    wc, wh = wood(c, c.u, c.v, c.seed, '#7a6e5e'); mid = c.fbm(.2, 4, 4); ck = smooth(.80, .92, c.fbm(.03, 3, 14, stretch=(1, 30, 1), ridge=True)); col = mix(wc, rgb('#221c15'), ck * .75); col = mix(col, rgb('#4b4436'), smooth(-.1, .8, mid) * .4); col, h, r = tide(c, col, wh * 1.6 - .004 * ck, np.full(c.u.shape, .86, f32), .16, .55); return dict(col=grime(c, col, .5), h=h, rough=r)
@look
def look_step(c): along, across = (c.u, c.v) if c.w > c.h else (c.v, c.u); wc, wh = wood(c, along, across, c.seed, '#94805f'); mid = c.fbm(.08, 4, 4); return dict(col=grime(c, mix(wc, rgb('#4d4433'), smooth(.0, .8, mid) * .45), .55), h=wh * 1.2 + .0006 * np.sin(across / .012 * 2 * np.pi) * (min(c.w, c.h) > .06), rough=.75)
@look
def look_rustflat(c): ic, ih = ironrust(c, c.seed); mid = c.fbm(.15, 4, 4); col, h, r = tide(c, ic * .8, ih * 2 + .003 * mid, np.full(c.u.shape, .88, f32), .12, .6); return dict(col=grime(c, col, .5), h=h, rough=r)
@look
def look_castiron(c): col, h, r, bare, mid, fine = painted_iron(c, '#2b2c2b', .75, 24); pol = smooth(.10, .02, np.abs(c.P[..., 1] - 1.78)) * smooth(-.2, .5, mid); col = mix(col, rgb('#5b554c'), pol * .5); return dict(col=grime(c, gulls(c, col, .2), .5), h=h * 1.6 + .002 * mid, rough=np.clip(r - .25 * pol, .3, 1), metal=.4 * pol)
@look
def look_ice(c): c1, c2, k = c.cells(.022, 3); mid, fine = c.fbm(.05, 3, 4), c.fbm(.008, 3, 5); col = rgb('#b9c3c6') * (.62 + .45 * k + .10 * fine)[..., None]; pink = smooth(.3, .8, c.fbm(.12, 3, 6)); return dict(col=grime(c, mix(col, rgb('#a5625a'), pink * .30), .6), h=.008 * (.6 - c1) + .001 * fine, rough=.28)
@look
def look_fish(c, fin=0):
    if fin: mid = c.fbm(.02, 3, 4); return dict(col=rgb('#4d4838') * (1 + .2 * mid + .2 * np.sin(c.u / .004 * 3))[..., None], h=.0005 * np.sin(c.u / .003), rough=.35)
    z, a = c.A[..., 0], c.A[..., 1]; s = np.abs(a); mid, fine = c.fbm(.012, 3, 4), c.fbm(.004, 3, 5); back, belly = rgb('#6a624a'), rgb('#c2beb2'); col = mix(np.broadcast_to(back, (*c.u.shape, 3)), belly, smooth(.30, .72, s + .10 * mid)); sp = c.cells(.010, 6); col = mix(col, rgb('#3b3626'), smooth(.42, .30, sp[0]) * smooth(.62, .35, s) * .6); ll = np.exp(-((s - .44 + .10 * np.exp(-((z + .06) / .06) ** 2)) / .020) ** 2) * (z > -.12); col = mix(col, rgb('#b5b09c'), ll * .7); e = np.hypot((z + .150), (s - .36) * .055); col = mix(col, rgb('#b8a878'), smooth(.0088, .0076, e)); col = mix(col, rgb('#0b0b0a'), smooth(.0058, .0048, e)); g = np.exp(-((z + .098 - .02 * np.cos((s - .55) * 3)) / .0022) ** 2) * (s > .30) * (s < .92); col = mix(col, rgb('#4a2a22'), g * .7); f = np.exp(-(np.hypot((z + .06) * .8, (s - .66) * .05) / .010) ** 2); col = mix(col, rgb('#4d4735'), f * .6); d = smooth(.10, .05, s) * (np.mod((z + .12) / .085, 1) < .82) * (z > -.10); col = mix(col, rgb('#4a4431'), d * .6); return dict(col=grime(c, col, .35), h=.0004 * fine - .001 * g, rough=np.clip(.24 + .08 * mid, .1, 1))

# ---------------------------------------------------------------- the cabin cruiser
SHEER, HULLWORDS, STERNWORDS = (lambda z: np.full(np.shape(z), 9., f32)), [], []
def scum(c, col, r, y, top=.10):
    """the yellow-brown moustache that water leaves on white plastic, weed at the line, dark paint below"""
    mid, fine = c.fbm(.14, 4, 61), c.fbm(.03, 3, 62); s = smooth(top + .30, top - .02, y + .10 * mid + .05 * c.fbm(.05, 3, 63, stretch=(1, 4, 1))); col = mix(col, rgb('#9a854c'), s * .50); w = smooth(top - .03, top - .10, y + .04 * mid); col = mix(col, rgb('#4a4f2e') * (1 + .4 * fine)[..., None], w * .8); return col, np.clip(r + .2 * s, .1, 1)
@look
def look_topgrp(c, side=1):
    z, f, y = c.A[..., 0], c.A[..., 1], c.P[..., 1]; col, h, r, mid, fine = gel(c, '#c9c6b8', 31, .22); big = c.fbm(1.2, 3, 32); bl = rgb('#2c4f78') * (1 + .10 * big + .06 * mid)[..., None]; bl = mix(bl, rgb('#8197a8'), np.clip(.22 + .30 * c.fbm(.05, 4, 6, stretch=(1, 10, 1)) + .2 * big, 0, .6)); sh = SHEER(z); d = sh - y; st = smooth(.115, .120, d) * smooth(.290, .285, d); th = smooth(.320, .324, d) * smooth(.348, .344, d); chip = smooth(.92, .80, c.fbm(.03, 3, 33) + .35 * c.fbm(.3, 3, 34)); col = mix(col, bl, st * chip); col = mix(col, rgb('#a86a34') * (1 + .1 * mid)[..., None], th * chip); s1, s2 = scuffs(c, z, y, 35, .9); col = mix(col, rgb('#2f2d29'), s2 * smooth(.1, .5, y) * .5); col = mix(col, rgb('#8b887c'), s1 * .4)
    rn = smooth(.70, .86, c.fbm(.03, 3, 36, stretch=(1, 14, 1))) * smooth(.65, .1, d); col = mix(col, rgb('#6d5b3a'), rn * .45)
    for words, zc, yc, high in HULLWORDS: col = mix(col, rgb('#1f2226'), stamp(c, words, FONT_DIAL, (z - zc) * (1 if side < 0 else -1), y - yc - (SHEER(np.array(zc - .2)) - SHEER(np.array(zc + .2))) / .4 * -(z - zc), high) * .88)
    col, r = scum(c, col, r, y); return dict(col=grime(c, col, .4), h=h, rough=np.clip(r - .06, .12, 1))
@look
def look_bottomgrp(c): y = c.P[..., 1]; mid, fine = c.fbm(.2, 4, 4), c.fbm(.04, 3, 5); col = rgb('#1f3346') * (1 + .25 * mid + .2 * fine)[..., None]; col = mix(col, rgb('#3f4a2a') * (1 + .4 * fine)[..., None], smooth(-.35, .05, y + .2 * mid) * .7); return dict(col=grime(c, col, .4), h=.001 * mid, rough=.6)
@look
def look_sterngrp(c):
    x, y = c.P[..., 0], c.P[..., 1]; col, h, r, mid, fine = gel(c, '#c9c6b8', 37, .28); sh = float(SHEER(np.array(3.9))); d = sh - y; bl = mix(rgb('#2c4f78') * (1 + .06 * mid)[..., None], rgb('#8197a8'), np.clip(.25 + .2 * mid, 0, .5)); col = mix(col, bl, smooth(.115, .120, d) * smooth(.175, .170, d))
    for words, xc, yc, high in STERNWORDS: col = mix(col, rgb('#24405f') * (1 + .1 * mid)[..., None], stamp(c, words, 'film', x - xc, y - yc, high) * smooth(.8, .3, mid) * .9)
    so = np.exp(-(((x - .45) / .20) ** 2 + ((y - .10) / .22) ** 2)) + .4 * np.exp(-((x / .5) ** 2 + ((y + .05) / .2) ** 2)); col = mix(col, rgb('#1d1b18'), np.clip(so * (.8 + .4 * mid), 0, .85)); col, r = scum(c, col, r, y); return dict(col=grime(c, col, .4), h=h, rough=r)
@look
def look_deckwhite(c, roof=0):
    """white deck with panels of non-slip between smooth margins, green in the corners, brown under every screw"""
    x, z = c.P[..., 0], c.P[..., 2]; col, h, r, mid, fine = gel(c, '#c9c6b8', 38, .20); p = .013; k = np.sin(x / p * np.pi) * np.sin(z / p * np.pi); m_ = smooth(.015, .03, np.minimum(np.abs(np.mod(x + .25, .5) - .25) - .005, np.abs(np.mod(z, .62) - .31))) * (c.N[..., 1] > .85); col = mix(col, rgb('#a8a491') * (1 + .10 * k + .08 * mid)[..., None], m_ * .8); dirt = smooth(.0, .8, c.fbm(.35, 4, 39)); col = mix(col, rgb('#6f6a52'), dirt * m_ * .35); alg = np.clip((1 - c.ao) * 1.6 + .3 * mid - .15, 0, 1); col = mix(col, rgb('#5a6038'), alg * .5); s = smooth(.72, .86, c.fbm(.04, 3, 40, stretch=(1, 1, 5))); col = mix(col, rgb('#7c6a44'), s * .25); return dict(col=grime(c, gulls(c, col, .05), .5), h=h + .0006 * k * m_, rough=np.clip(r + .30 * m_ + .1 * dirt, .15, 1))
@look
def look_cockpitfloor(c): x, z = c.P[..., 0], c.P[..., 2]; col, h, r, mid, fine = gel(c, '#b9b5a4', 41, .25); p = .018; k = np.maximum(np.abs(np.sin((x + z) / p * np.pi)), np.abs(np.sin((x - z) / p * np.pi))); foot = np.exp(-(np.hypot((x - .55), z - .75) / .45) ** 2) + np.exp(-(np.hypot(x * .9, z - 1.9) / .7) ** 2) * .7; col = mix(col, rgb('#5d574a'), np.clip(smooth(.7, .3, k) * .5 + foot * (.4 + .35 * mid) + .15 * smooth(0, .8, mid), 0, .75)); wet = smooth(.45, .9, c.fbm(.5, 3, 42)); return dict(col=grime(c, col, .6), h=.0009 * k, rough=np.clip(.62 - .4 * wet + .1 * fine, .12, 1))
@look
def look_linergrp(c): col, h, r, mid, fine = gel(c, '#c1bba4', 43, .35); alg = np.clip((1 - c.ao) * 1.5 + .3 * mid - .2, 0, 1); return dict(col=grime(c, mix(col, rgb('#6a6844'), alg * .4), .5), h=h, rough=r)
@look
def look_cabwindow(c):
    """tinted panes with the curtains drawn behind them, white lime in the rubber"""
    f = np.abs(np.sin(c.u / .048 * np.pi + .8 * np.sin(c.u / .21 * np.pi))) ; mid = c.fbm(.10, 4, 4); cur = rgb('#5a4a34') * (.35 + .75 * f + .1 * mid)[..., None]; col = mix(rgb('#0d0f10') * np.ones((*c.u.shape, 1), f32), cur, np.full(c.u.shape, .42, f32) * smooth(.0, .02, np.minimum(np.minimum(c.u, c.w - c.u), np.minimum(c.v, c.h - c.v)) - .012)); rim = smooth(.016, .012, np.minimum(np.minimum(c.u, c.w - c.u), np.minimum(c.v, c.h - c.v)) if c.w > .3 and c.w > c.h * 1.05 else c.w / 2 - np.hypot(c.u - c.w / 2, c.v - c.h / 2)); col = mix(col, rgb('#1b1b1a'), rim); dust = np.clip(.05 + .10 * mid + .25 * smooth(.2, .8, c.fbm(.04, 4, 5, stretch=(1, 4, 1))) * smooth(.5, .0, c.v / c.h), 0, .4); return dict(col=mix(col, rgb('#a29c8a'), dust), h=.0015 * rim, rough=np.clip(.07 + .5 * rim + .8 * dust, .05, 1))
@look
def look_marinevinyl(c):
    """white vinyl with a blue welt, yellowed, black with mildew in the seams, split where one gets in"""
    big, mid, fine = worn(c, 44); col = rgb('#bdb7a3') * (1 + .06 * mid + .03 * fine)[..., None]; col = mix(col, rgb('#a08a56'), np.clip(.12 + .22 * big, 0, .45)); w = np.exp(-((c.edge - .030) / .005) ** 2); col = mix(col, rgb('#2f4f78'), w * .85); ple = np.abs(np.mod(c.u, .125) - .0625); s = np.exp(-((.0625 - ple) / .003) ** 2) * (c.edge > .035) * (min(c.w, c.h) > .3); col = mix(col, rgb('#6a6450'), s * .6); q = c.cells(.012, 45); mi = smooth(.45, .25, q[0]) * smooth(.35, .9, c.fbm(.12, 4, 46) + .8 * np.exp(-c.edge / .03)); col = mix(col, rgb('#25271f'), mi * .55); cr = smooth(1.12, 1.24, c.fbm(.05, 3, 47, ridge=True)) * smooth(.1, .6, big); col = mix(col, rgb('#57503e'), cr * .5); return dict(col=grime(c, col, .55), h=-.003 * s + .0014 * w - .0008 * cr, rough=np.clip(.42 + .12 * mid + .2 * cr, .2, 1))
@look
def look_louvre(c):
    """a door of slats, teak that wanted oil years ago"""
    wc, wh = wood(c, c.u, c.v, np.floor(c.v / .042), '#7c5a3a', hue=.08); mid = c.fbm(.12, 4, 4); fr = smooth(.002, -.002, np.minimum(np.minimum(c.u, c.w - c.u) - .065, np.minimum(c.v, c.h - c.v) - .08)); p = np.mod(c.v, .042) / .042; col = wc * (.45 + .75 * p)[..., None]; gc, gh = wood(c, c.v, c.u, 77, '#84694a', hue=.05); col = mix(col, gc, fr); col = mix(col, rgb('#8d8474'), smooth(.0, .9, mid) * .45); return dict(col=grime(c, col, .5), h=(1 - fr) * .008 * p + .010 * fr + wh, rough=.62)
@look
def look_woodpanel(c): mid = c.fbm(.05, 4, 4, stretch=(3, 1, 1)); g = np.sin(c.v / .011 + 5 * mid + .8 * np.sin(c.u / .09)); col = rgb('#5a3520') * (1 + .25 * g + .2 * mid)[..., None]; e = np.exp(-c.edge / .004); return dict(col=grime(c, mix(col, rgb('#8a8a84'), e * .6), .5), rough=.28, h=0.)
@look
def look_teak(c): along, across = (c.u, c.v) if c.w > c.h else (c.v, c.u); wc, wh = wood(c, along, across, c.seed, '#84705a', hue=.06); mid = c.fbm(.12, 4, 4); return dict(col=grime(c, mix(wc, rgb('#5c4a36'), smooth(-.1, .8, mid) * .4), .5), h=wh, rough=.7)
@look
def look_coolbox(c, lid=0): big, mid, fine = worn(c, 48); s1, s2 = scuffs(c, c.u, c.v, 48, 1.); col = rgb('#b9b6a8' if lid else '#2a5a86') * (1 + .08 * mid)[..., None]; col = mix(col, rgb('#9aa6ab'), np.clip(.15 + .2 * mid, 0, .4) * (1 - lid)); return dict(col=grime(c, mix(col, rgb('#3a372f'), s2 * .4), .55), h=0., rough=.5)
@look
def look_canvasroll(c): big, mid, fine = worn(c, 49); f = c.fbm(.05, 3, 14, stretch=(6, 1, 1), at=np.stack([c.v, c.u, c.u * 0], -1), ridge=True); st = smooth(.018, .014, np.abs(np.mod(c.v, .42) - .21)); col = rgb('#24395a') * (1 + .12 * mid)[..., None]; col = mix(col, rgb('#6d7f92'), np.clip(.15 + .3 * big, 0, .5)); return dict(col=grime(c, mix(col, rgb('#b5b1a2'), st * .7), .6), h=.004 * f, rough=.88)

# ---------------------------------------------------------------- the wreck
def eaten(c, seed=0):
    """steel that thirty years of salt have eaten: scales, blisters, pits, orange where it is fresh, nearly black where it is old"""
    big, mid, fine = c.fbm(1.6, 4, seed + 3), c.fbm(.35, 4, seed + 4), c.fbm(.05, 4, seed + 5); a = sample(photo('rusty_metal_05', 'diff', c.px, 2.6), c.u + seed, c.v, 2.6); b = sample(photo('rust_coarse_01', 'diff', c.px, 3.1), c.u * 1. + 2, c.v + seed, 3.1); d = sample(photo('rusty_metal_04', 'diff', c.px, 2.2), c.v + 1, c.u + seed, 2.2); col = mix(b * 1.05, a * .85, smooth(-.4, .5, big + .5 * mid)); col = mix(col, rgb('#2a1710') * (1 + .4 * fine)[..., None], smooth(.05, .7, mid - .4 * big) * .65); col = mix(col, rgb('#a4562a') * (1 + .3 * fine)[..., None], smooth(.35, .9, c.fbm(.22, 4, seed + 6)) * .45); q = c.cells(.09, seed + 7, stretch=(1, .7, 1.4)); sc = smooth(.10, .02, q[1] - q[0]); col = mix(col, rgb('#1c100b'), sc * smooth(-.2, .5, big) * .45); grit, crust = c.fbm(.020, 2, seed + 8), c.cells(.032, seed + 9); rim = smooth(.18, .03, crust[1] - crust[0]) * smooth(.0, .6, mid + .5 * fine); pit = smooth(.30, .16, crust[0]) * (crust[2] > .62) * smooth(-.3, .4, big + .4 * fine)
    col = col * (1 + .30 * grit)[..., None]; col = mix(col, rgb('#1a0f0a'), np.clip(rim * .55 + pit * .75, 0, .85)); col = mix(col, rgb('#b8683a') * (1 + .2 * grit)[..., None], smooth(.45, .9, c.fbm(.045, 3, seed + 10) + .3 * grit) * smooth(-.5, .4, mid) * .55); return col, .010 * mid + .006 * fine * smooth(-.2, .5, mid) - .006 * sc * smooth(-.2, .5, big) + .003 * grit - .004 * rim - .005 * pit, big, mid, fine
def ground(c, col):
    """near the sand: weed and limpets, sand that the wind has thrown at it"""
    y = c.P[..., 1]; mid = c.fbm(.4, 4, 81); g = smooth(1.5, .1, y + .5 * mid); col = mix(col, rgb('#3a4226') * (1 + .4 * c.fbm(.06, 3, 82))[..., None], g * .45 * smooth(-.4, .5, c.fbm(.3, 4, 83))); q = c.cells(.05, 84); col = mix(col, rgb('#8f8a78') * (.7 + .5 * q[2])[..., None], smooth(.36, .24, q[0]) * smooth(.9, .3, y + .3 * mid) * smooth(.1, .5, c.fbm(.25, 3, 85)) * .8); up_ = smooth(.35, .8, c.N[..., 1]); col = mix(col, rgb('#a8946c'), up_ * smooth(.0, .7, mid) * .55 + smooth(.35, .0, y + .1 * mid) * .6); return col
@look
def look_wreckplate(c, inside=0):
    a, g = c.A[..., 0], c.A[..., 1]; col, h, big, mid, fine = eaten(c, 1 + inside); sx, sy = np.abs(np.mod(a, 2.3) - 1.15), np.abs(np.mod(g + .3, 1.08) - .54); ln = np.maximum(smooth(.016, .006, sx), smooth(.016, .006, sy)); riv = smooth(.018, .011, np.hypot(np.minimum(np.abs(sx - .05), 9), np.mod(g, .10) - .05)) + smooth(.018, .011, np.hypot(np.abs(sy - .05), np.mod(a, .10) - .05)); h = h + .006 * ln + .006 * np.clip(riv, 0, 1)
    if not inside: # blue once, a white band, red below: some of it still holds
        f = sample(f_scab(c.px * .5), c.u * .5 + 1, c.v * .5) * 2; keep = smooth(.004, -.006, f + .030 + .035 * big + .02 * mid); under = g < 2.6; tone = np.where((g > 4.05)[..., None], rgb('#a9a797'), np.where(under[..., None], rgb('#63302a'), rgb('#3f6274'))); pale = mix(tone * (1 + .15 * mid)[..., None], rgb('#8b8b80'), np.clip(.25 + .3 * c.fbm(.07, 4, 6, stretch=(1, 9, 1)), 0, .6)); col = mix(col, pale, keep * .92); h = h + .003 * keep
    r = smooth(.55, .8, c.fbm(.05, 3, 73, stretch=(1, 12, 1))); col = mix(col, rgb('#7a3d1c'), r * .55); col = ground(c, col); col = gulls(c, col, .12 if not inside else 0.); return dict(col=grime(c, col, .5) * (.8 if inside else 1.), h=h, rough=np.clip(.86 + .06 * fine, 0, 1))
@look
def look_wreckdeck(c): col, h, big, mid, fine = eaten(c, 4); x, z = c.A[..., 1], c.A[..., 0]; k = np.minimum(np.abs(np.mod(x / .16, 1) - .5), 1); col = mix(col, rgb('#5b5445') * (1 + .25 * fine)[..., None], smooth(.0, .6, c.fbm(.6, 4, 9)) * .55); col = mix(col, rgb('#17100b'), smooth(.46, .495, k) * smooth(.0, .6, c.fbm(.6, 4, 9)) * .7); return dict(col=grime(c, gulls(c, ground(c, col), .15), .55), h=h, rough=.9)
@look
def look_wreckwall(c): col, h, big, mid, fine = eaten(c, 6); f = sample(f_scab(c.px * .8), c.u * .8 + 2, c.v * .8) / .8; keep = smooth(.004, -.004, f + .018 + .03 * big + .016 * mid); col = mix(col, mix(rgb('#a8a593') * (1 + .10 * mid)[..., None], rgb('#7d7760'), np.clip(.3 + .3 * mid, 0, .7)), keep * .92); r = smooth(.50, .78, c.fbm(.045, 3, 73, stretch=(1, 11, 1))); col = mix(col, rgb('#7a3d1c'), r * .6); return dict(col=grime(c, gulls(c, ground(c, col), .15), .5), h=h * .7 + .002 * keep, rough=.85)
@look
def look_wreckiron(c): col, h, big, mid, fine = eaten(c, 8); return dict(col=grime(c, col, .4), h=h * .6, rough=.9)

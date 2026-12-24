# Pictures for the props made by props.mjs: papers, labels, cloth, net, wood ends, a footprint; and missing_poster, which goes straight into the library.
#   python textures.py <out folder> <library> [portrait.png]        fonts and photographs come from the library itself (all CC0 or OFL)
import io, json, math, pathlib, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps
from scipy import ndimage as nd
from fontTools.ttLib import TTFont
OUT, LIB = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]); OUT.mkdir(parents=True, exist_ok=True); g = np.random.default_rng(5)
fonts = {}
def font(name, px):
    if name not in fonts: f = TTFont(LIB / f'fonts/{name}.woff2'); f.flavor = None; b = io.BytesIO(); f.save(b); fonts[name] = b.getvalue()
    return ImageFont.truetype(io.BytesIO(fonts[name]), px)
def cloud(h, w, period, n=1): a = nd.gaussian_filter(g.standard_normal((h, w)), period, mode='wrap'); return (a - a.mean()) / a.std()
def paper(w, h, rgb, dirt=.06, fibre=.02): c = np.ones((h, w, 3)) * np.array(rgb) / 255; d = cloud(h, w, w / 12) * dirt * .5 + cloud(h, w, 1) * fibre; return np.clip(c * (1 + d[..., None]) * (1 - np.clip(cloud(h, w, w / 9), 0, 9)[..., None] * np.array([.02, .035, .07]) * dirt * 12), 0, 1)
def im(a): return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))
def arr(i): return np.asarray(i.convert('RGB'), float) / 255
def save(i, name): i.save(OUT / f'{name}.png'); return i
def crease(a, xs=(), ys=(), depth=.16):
    h, w = a.shape[:2]; X, Y = np.arange(w), np.arange(h); s = np.ones((h, w))
    for x in xs: s *= 1 - depth * np.exp(-((X - x) / 1.3) ** 2)[None] * (.6 + .4 * np.clip(cloud(h, 1, 9), -1, 1)); s *= 1 + .05 * np.sign(X - x)[None] * np.exp(-np.abs(X - x) / (w * .05))[None]
    for y in ys: s *= 1 - depth * np.exp(-((Y - y) / 1.3) ** 2)[:, None]; s *= 1 + .05 * np.sign(Y - y)[:, None] * np.exp(-np.abs(Y - y) / (h * .05))[:, None]
    return np.clip(a * s[..., None], 0, 1)

# --- a topographic map of woods that do not exist
W, H = 1024, 704; z = cloud(H, W, 74) * 1.0 + cloud(H, W, 30) * .33 + cloud(H, W, 12) * .06; z = (z - z.min()) / (z.max() - z.min()); m = paper(W, H, (236, 231, 208), .05); wood = np.clip(cloud(H, W, 34) * 3 + 1.6, 0, 1); m = m * (1 - wood[..., None] * (1 - np.array([.78, .89, .70])))
water = z < .17; m = np.where(water[..., None], np.array([.66, .80, .88]), m); shore = nd.binary_dilation(water, iterations=1) ^ water; m[shore] = (.30, .48, .66)
for i, l in enumerate(np.arange(.2, 1, .028)): e = (z > l) ^ nd.binary_erosion(z > l); e = nd.binary_dilation(e) if i % 5 == 0 else e; m[e] = m[e] * .35 + np.array([.62, .40, .22]) * .65
i = im(m); d = ImageDraw.Draw(i)
def line(pts, fill, width, dash=0):
    p = [np.array(q, float) for q in pts]; o = [p[0]]
    for a, b in zip(p, p[1:]):
        n = int(np.hypot(*(b - a)) / 7)
        for k in range(1, n + 1): o.append(a + (b - a) * k / n + g.normal(0, 1.1, 2))
    for k in range(len(o) - 1):
        if not dash or k % dash < dash - 1: d.line([tuple(o[k]), tuple(o[k + 1])], fill=fill, width=width)
line([(0, 610), (210, 560), (430, 590), (640, 505), (1024, 540)], (150, 40, 30), 5); line([(0, 610), (210, 560), (430, 590), (640, 505), (1024, 540)], (240, 215, 170), 2); line([(430, 590), (470, 430), (420, 300), (560, 190), (610, 60)], (40, 36, 34), 3, 3); line([(640, 505), (760, 380), (900, 330), (960, 120)], (40, 36, 34), 2, 3)
for x in range(0, W, 128): d.line([(x, 0), (x, H)], fill=(120, 150, 170), width=1)
for y in range(0, H, 128): d.line([(0, y), (W, y)], fill=(120, 150, 170), width=1)
for t, x, y, s in [('ELK HOLLOW STATE FOREST', 330, 120, 30), ('Mirror Pond', 150, 250, 20), ('Harrow Ridge', 690, 250, 22), ('Old Mill Rd', 700, 470, 18), ('Fire Tower', 575, 80, 17), ('Sutter Creek', 300, 470, 18), ('Ranger Sta.', 60, 625, 17), ('Quarry (aband.)', 800, 610, 17)]: d.text((x, y), t, font=font('network', s), fill=(38, 40, 44))
for r in (15, 16, 17): d.ellipse([455 - r - g.integers(3), 285 - r, 455 + r, 285 + r + g.integers(3)], outline=(170, 24, 20))
d.text((478, 262), 'camp?', font=font('hand', 34), fill=(170, 24, 20)); d.line([(552, 196), (566, 210)], fill=(170, 24, 20), width=4); d.line([(566, 196), (552, 210)], fill=(170, 24, 20), width=4)
a = crease(arr(i), [W * k / 6 for k in range(1, 6)], [H / 2], .28); worn = np.clip(cloud(H, W, 5) - 1.6, 0, 1); a = a + (np.array([.93, .91, .84]) - a) * worn[..., None] * .7; save(im(a), 'map')
c = im(paper(256, 512, (206, 222, 196), .08)); d = ImageDraw.Draw(c); d.rectangle([0, 0, 256, 118], fill=(38, 78, 52)); d.text((18, 16), 'ELK HOLLOW', font=font('network', 34), fill=(238, 234, 214)); d.text((18, 58), 'STATE FOREST', font=font('network', 26), fill=(238, 234, 214)); d.text((18, 92), '1 : 24 000   TRAILS  CAMPS', font=font('network', 13), fill=(214, 220, 190)); c.paste(i.crop((330, 170, 550, 400)).resize((220, 230)), (18, 138)); d.text((18, 384), 'Revised 1986', font=font('typewriter', 17), fill=(50, 50, 46)); d.text((18, 446), '$1.75', font=font('network', 24), fill=(60, 60, 56)); save(im(crease(arr(c), [128], [], .1)), 'map_cover')

# --- letters, photographs, cassette, labels
i = im(paper(512, 256, (232, 222, 196), .10)); d = ImageDraw.Draw(i)
for k, t in enumerate(['Miss Ellen Marsh', '14 Harrow Ridge Road', 'Elk Hollow, Maine']): d.text((168 + k * 4, 112 + k * 38), t, font=font('hand', 35), fill=(34, 40, 86))
d.text((16, 14), 'D. Marsh', font=font('hand', 24), fill=(34, 40, 86)); d.rectangle([428, 16, 492, 94], fill=(240, 236, 222)); d.rectangle([433, 21, 487, 89], fill=(72, 112, 128)); d.polygon([(433, 89), (455, 42), (468, 66), (476, 54), (487, 89)], fill=(226, 222, 206)); d.text((438, 24), '25c', font=font('network', 17), fill=(244, 240, 226))
for r in (30, 34): d.ellipse([376 - r, 52 - r, 376 + r, 52 + r], outline=(60, 56, 56))
d.text((354, 42), 'OCT 3', font=font('network', 16), fill=(60, 56, 56))
for y in range(24, 84, 11): d.line([(406 + k * 6, y + 3 * math.sin(k * .7)) for k in range(15)], fill=(60, 56, 56), width=1)
save(i, 'envelope'); b = im(paper(512, 256, (230, 219, 192), .10)); d = ImageDraw.Draw(b); d.line([(0, 4), (256, 150), (512, 4)], fill=(176, 162, 132), width=3); d.line([(0, 256), (200, 118)], fill=(196, 184, 154), width=2); d.line([(512, 256), (312, 118)], fill=(196, 184, 154), width=2); save(b, 'envelope_back')
f = Image.open(LIB / 'nature/backdrops/view_forest_autumn.avif').convert('RGB'); w, h = f.size; p = f.crop((int(w * .30), int(h * .30), int(w * .30 + h * .34), int(h * .64))).resize((256, 256), Image.LANCZOS); s = Image.new('L', (256, 256), 0); d = ImageDraw.Draw(s); d.polygon([(150, 96), (160, 92), (168, 100), (170, 122), (176, 150), (172, 186), (166, 214), (160, 186), (152, 214), (147, 184), (146, 148), (143, 124)], fill=255); d.ellipse([151, 80, 167, 100], fill=255); s = np.asarray(s.filter(ImageFilter.GaussianBlur(2.6)), float)[..., None] / 255
q = arr(p.filter(ImageFilter.GaussianBlur(1.1))); q = q * (1 - s * .86); q = (q - .5) * .82 + .47; q = q * np.array([1.05, 1.0, .82]) + np.array([.05, .03, .02]); X, Y = np.meshgrid(np.linspace(-1, 1, 256), np.linspace(-1, 1, 256)); q *= (1 - .38 * (X ** 2 + Y ** 2) ** 1.2)[..., None]
o = paper(310, 376, (238, 235, 224), .05); o[24:280, 27:283] = np.clip(q, 0, 1); i = im(o); ImageDraw.Draw(i).text((58, 306), "who is that?  10/92", font=font('hand', 32), fill=(30, 32, 40)); save(i, 'polaroid')
i = Image.new('RGB', (512, 330), (34, 34, 36)); d = ImageDraw.Draw(i); d.rounded_rectangle([34, 24, 478, 232], 12, fill=(226, 218, 194)); d.rectangle([34, 118, 478, 200], fill=(186, 84, 40)); d.rectangle([34, 200, 478, 208], fill=(214, 160, 60))
for k in (0, 1): d.line([(96, 62 + k * 30), (452, 62 + k * 30)], fill=(150, 150, 150), width=1)
d.text((100, 26), 'camp, last night', font=font('hand', 38), fill=(28, 34, 90)); d.text((46, 34), 'A', font=font('network', 42), fill=(40, 38, 36)); d.text((402, 206), '60 min', font=font('network', 20), fill=(60, 56, 50)); d.rounded_rectangle([128, 126, 384, 194], 26, fill=(40, 38, 38)); d.rectangle([206, 134, 306, 186], fill=(78, 50, 36)); d.pieslice([170, 104, 270, 216], -70, 70, fill=(30, 22, 18))
for x in (168, 344):
    d.ellipse([x - 25, 135, x + 25, 185], fill=(222, 218, 206)); d.ellipse([x - 15, 145, x + 15, 175], fill=(24, 24, 24))
    for a in range(6): d.line([(x + 15 * math.cos(a * 1.047), 160 + 15 * math.sin(a * 1.047)), (x + 9 * math.cos(a * 1.047), 160 + 9 * math.sin(a * 1.047))], fill=(222, 218, 206), width=4)
d.polygon([(96, 330), (112, 256), (400, 256), (416, 330)], fill=(46, 46, 48)); [d.ellipse([x - 7, 292 - 7, x + 7, 292 + 7], fill=(12, 12, 12)) for x in (170, 230, 282, 342)]; [d.ellipse([x - 6, y - 6, x + 6, y + 6], fill=(90, 90, 92)) for x, y in ((18, 16), (494, 16), (18, 312), (494, 312))]; save(im(arr(i) * (1 + .05 * cloud(330, 512, 20)[..., None])), 'cassette')
i = im(paper(384, 512, (238, 236, 226), .05)); d = ImageDraw.Draw(i); d.text((30, 26), 'DELIVERY LIST', font=font('typewriter', 28), fill=(30, 30, 32)); d.text((30, 66), 'Route 9   Elk Hollow', font=font('typewriter', 18), fill=(40, 40, 42))
for k in range(13): y = 108 + k * 29; d.line([(24, y + 22), (360, y + 22)], fill=(150, 160, 176), width=1); d.rectangle([28, y + 4, 42, y + 18], outline=(70, 70, 74)); d.text((52, y - 1), ['Marsh, box 14', 'Sutter Farm', 'Ranger Sta.', 'Holloway', 'Old Mill (no answer)', 'Pruett', 'Quarry office'][k] if k < 7 else '', font=font('hand', 23), fill=(36, 44, 96))
for k in range(4): d.line([(30, 122 + k * 29), (35, 127 + k * 29), (46, 110 + k * 29)], fill=(170, 30, 26), width=3)
save(i, 'list'); i = im(paper(256, 160, (240, 234, 214), .08)); d = ImageDraw.Draw(i); d.rectangle([4, 4, 251, 155], outline=(150, 40, 30), width=3); d.text((14, 12), 'TO', font=font('network', 18), fill=(150, 40, 30)); [d.text((46, 22 + k * 32), t, font=font('hand', 30), fill=(30, 34, 70)) for k, t in enumerate(['Mr. R. Pruett', 'Box 9, Route 9', 'Elk Hollow, Maine'])]; d.text((168, 126), 'FRAGILE', font=font('network', 18), fill=(150, 40, 30)); save(i, 'label')

# --- cloth, net, wood
def weave(n, rgb, thread, dirt): X, Y = np.meshgrid(np.arange(n), np.arange(n)); t = .5 + .5 * np.sin(X * 2 * np.pi / thread) * np.sin(Y * 2 * np.pi / thread); a = np.ones((n, n, 3)) * np.array(rgb) / 255 * (.86 + .2 * t[..., None]); return np.clip(a * (1 + dirt * cloud(n, n, 22)[..., None] * np.array([.7, .85, 1.1])), 0, 1)
save(im(weave(256, (58, 104, 168), 4, .035)), 'tarp'); save(im(weave(256, (204, 98, 34), 2.6, .03)), 'nylon_orange'); save(im(weave(256, (52, 84, 118), 2.6, .03)), 'nylon_blue'); save(im(weave(256, (118, 116, 78), 3, .07)), 'nylon_old')
a = weave(512, (178, 164, 128), 4, .05); i = im(a); d = ImageDraw.Draw(i); t = Image.new('L', (512, 512), 0); dt = ImageDraw.Draw(t); dt.text((150, 176), 'MAIL', font=font('network', 96), fill=255); dt.text((156, 280), 'ELK HOLLOW  04217', font=font('network', 25), fill=255); k = (np.asarray(t, float) / 255 * np.clip(.82 + .5 * cloud(512, 512, 2.2), 0, 1))[..., None]; save(im(a * (1 - k) + np.array([.12, .14, .20]) * k), 'canvas')
n = 256; i = Image.new('RGBA', (n, n), (0, 0, 0, 0)); d = ImageDraw.Draw(i); c = 4
for k in range(-c, 2 * c):
    for s in (1, -1):
        p = [(x, (k * n / c + s * x + 2.4 * math.sin(x * 2 * math.pi / (n / c)) * 2) ) for x in range(0, n + 1, 4)]
        for dy in (-n, 0, n): d.line([(x, y + dy) for x, y in p], fill=(92, 112, 96, 255), width=9)
for a0 in range(c * 2):
    for b0 in range(c * 2 + 1):
        if (a0 + b0) % 2 == 0: x, y = a0 * n / c / 2, b0 * n / c / 2; d.ellipse([x - 9, y - 9, x + 9, y + 9], fill=(76, 94, 82, 255))
save(i, 'net')
n = 256; X, Y = np.meshgrid(np.linspace(-1, 1, n), np.linspace(-1, 1, n)); r = np.hypot(X + .08, Y - .05) * (1 + .05 * cloud(n, n, 26)); ring = .5 + .5 * np.sin(r * 74 + cloud(n, n, 18) * .5); a = np.array([.66, .52, .35]) * (.74 + .24 * ring[..., None]) * (1 - .25 * np.clip(r, 0, 1)[..., None]); ang = np.arctan2(Y - .05, X + .08); crack = np.zeros((n, n))
for t, r0, r1 in ((0.5, .05, .97), (2.1, .3, .8), (2.75, .55, .97), (-1.5, .12, .62), (-2.5, .6, .97), (-.7, .7, .97)): crack += np.exp(-((np.angle(np.exp(1j * (ang - t - .12 * np.sin(r * 9 + t)))) * r) / (.004 + .012 * r)) ** 2) * (r > r0) * (r < r1)
a = a * (1 - .7 * np.clip(crack, 0, 1)[..., None]) * (1 + .1 * cloud(n, n, 3)[..., None]) * np.array([.86, .88, .9]); a[np.hypot(X, Y) > .93] *= .42; save(im(a), 'log_end')
i = im(np.ones((256, 512, 3)) * .15 * (1 + .1 * cloud(256, 512, 3)[..., None])); d = ImageDraw.Draw(i); d.rectangle([20, 24, 300, 232], fill=(52, 54, 58), outline=(18, 18, 20), width=4); d.rectangle([330, 24, 492, 84], fill=(70, 84, 72)); d.text((342, 36), '01:14:22:07', font=font('network', 23), fill=(20, 26, 20)); [d.rounded_rectangle([332 + k * 42, 104, 332 + k * 42 + 32, 124], 4, fill=c) for k, c in enumerate([(150, 40, 34), (190, 190, 186), (190, 190, 186), (190, 190, 186)])]; [d.ellipse([336 + k * 52, 146, 336 + k * 52 + 34, 180], fill=(22, 22, 24), outline=(110, 110, 112), width=2) for k in range(3)]; d.text((40, 40), 'BC-35', font=font('network', 30), fill=(188, 188, 184)); d.text((40, 196), 'STATION 7', font=font('network', 22), fill=(188, 188, 184)); [d.text((336 + k * 52, 184), t, font=font('network', 12), fill=(180, 180, 178)) for k, t in enumerate(['AUDIO 1', 'AUDIO 2', 'GAIN'])]; save(i, 'camera_side')

# --- a very large bare foot
def foot(n):  # height 0..1 of the sole over a field n wide, 2n long; toes up
    X, Y = np.meshgrid(np.linspace(-.5, .5, n), np.linspace(1, -1, 2 * n)); f = np.zeros_like(X); e = lambda x, y, a, b, t=0., p=2.4: np.clip(1 - (np.abs(((X - x) * np.cos(t) + (Y - y) * np.sin(t)) / a) ** p + np.abs((-(X - x) * np.sin(t) + (Y - y) * np.cos(t)) / b) ** p), 0, 1) ** .45
    for q in (e(.02, -.62, .20, .27), e(-.05, .28, .31, .28, .12), e(.09, -.18, .17, .46, -.05) * .84): f = np.maximum(f, q)
    for x, y, a, b in ((-.255, .70, .105, .135), (-.075, .745, .075, .10), (.06, .70, .067, .092), (.175, .625, .06, .085), (.272, .525, .055, .076)): f = np.maximum(f, e(x, y, a, b, 0, 2) * .94)
    return nd.gaussian_filter(f, n / 90)
np.save(OUT / 'foot.npy', foot(64).astype(np.float32)); (OUT / 'foot.json').write_text('[' + ','.join(f'{v:.3f}' for v in foot(48).reshape(-1)) + ']')
n = 256; f = np.pad(foot(n), ((40, 40), (52, 52))); h, w = f.shape; inside = np.clip(f * 1.7, 0, 1); rim = np.clip(nd.gaussian_filter((f > .12).astype(float), 13) * 2.1, 0, 1) * (1 - inside); lit = np.clip(nd.sobel(nd.gaussian_filter(f, 4), 0) * 2.2, -1, 1); grain = cloud(h, w, 1.4)
rgb = np.array([.118, .088, .058]) * (1 + .22 * cloud(h, w, 7)[..., None]) * (.72 + .5 * np.clip(-lit, 0, 1)[..., None] - .42 * np.clip(lit, 0, 1)[..., None]) * (.8 + .5 * rim[..., None]); alpha = np.clip(inside * 1.25 + rim * .38 + (grain * .17) * (rim > .02), 0, 1); alpha = np.where(alpha > .52 + .1 * cloud(h, w, 2.4), 1, 0); alpha = nd.gaussian_filter(alpha.astype(float), .6)
Image.fromarray((np.dstack([np.clip(rgb, 0, 1) ** (1 / 1.35), alpha]) * 255).astype(np.uint8), 'RGBA').save(OUT / 'footprint_big.png')

# --- rope: once round and one lay along, three strands of many yarns
X, Y = np.meshgrid((np.arange(128) + .5) / 128, (np.arange(128) + .5) / 128); f = (X * 3 + Y * 3) % 1; strand = np.sqrt(np.clip(1 - (2 * f - 1) ** 2, 0, 1)); yarn = .5 + .5 * np.sin(2 * np.pi * (Y * 21 - X * 6)); tone = np.floor((X * 3 + Y * 3) % 3) / 3
save(im(np.clip(np.array([.74, .60, .40]) * (.28 + .72 * strand ** .8)[..., None] * (.84 + .2 * yarn * strand + .07 * tone + .05 * cloud(128, 128, 9))[..., None], 0, 1)), 'rope')

# --- three boards of a home-made sign, one above the other: cream paint worn down to grey wood along the grain
h, w = 384, 1024; low = cloud(h, w // 16, 5); low = np.asarray(Image.fromarray(low.astype(np.float32)).resize((w, h), Image.BICUBIC)); fine = np.asarray(Image.fromarray(g.standard_normal((h, 48)).astype(np.float32)).resize((w, h), Image.BICUBIC)); worn = np.clip((low * .7 + fine * .35 + cloud(h, w, 40) * .8 - .75) * 3, 0, 1)[..., None]
wood = np.array([.40, .36, .30]) * (1 + .16 * fine + .1 * low)[..., None]; coat = np.array([.76, .72, .60]) * (1 + .035 * fine + .05 * cloud(h, w, 60))[..., None]; a = coat * (1 - worn) + wood * worn; Y = np.arange(h) % 128; a *= (1 - .3 * np.exp(-np.minimum(Y, 128 - Y) / 3.))[:, None, None]; save(im(np.clip(a, 0, 1)), 'board')

# --- the poster
if len(sys.argv) > 3:
    p = Image.open(sys.argv[3]).convert('L'); w, h = p.size; s = int(h * .56); p = p.crop(((w - s) // 2, int(h * .20), (w + s) // 2, int(h * .20) + s)).resize((330, 330), Image.LANCZOS); p = ImageOps.autocontrast(p, 2); q = np.asarray(p, float) / 255; X, Y = np.meshgrid(np.arange(330), np.arange(330)); dot = .5 + .5 * np.sin((X + Y) * 1.15) * np.sin((X - Y) * 1.15); q = np.clip((q - dot * .5 - .25) * 5 + .5, 0, 1) * .55 + q * .45  # copied on an office machine
    a = paper(612, 792, (232, 226, 206), .13); i = im(a); d = ImageDraw.Draw(i); T = lambda t, y, f, s, c=(24, 22, 22): d.text(((612 - d.textlength(t, font=font(f, s))) / 2, y), t, font=font(f, s), fill=c); T('MISSING', 26, 'network', 118); i.paste(Image.fromarray((q * 215 + 18).astype(np.uint8)).convert('RGB'), (141, 176)); d.rectangle([139, 174, 473, 508], outline=(24, 22, 22), width=3)
    T('DANA R. HOLLOWAY', 524, 'network', 44); T('Age 24.  5 ft 6.  Brown hair.', 580, 'typewriter', 22); T('Last seen October 3, 1992, near Mirror Pond,', 612, 'typewriter', 20); T('Elk Hollow. Was carrying a video camera.', 638, 'typewriter', 20); T('IF YOU HAVE SEEN HER, CALL', 682, 'network', 26); T('555-0142', 712, 'network', 54)
    a = crease(arr(i), [306], [396], .22); rain = np.clip(cloud(792, 612, 40) - .9, 0, 1)[..., None]; a = a * (1 - rain * np.array([.10, .16, .28])); a = a + (np.array([.9, .87, .8]) - a) * .10; i = save(im(a), 'missing_poster')
    f = LIB / 'materials/missing_poster.avif'; i.save(f, quality=56, speed=4); p = LIB / 'index/materials.json'; index = json.loads(p.read_text())
    index['missing_poster'] = dict(kind='picture', about='Photocopied poster of a missing young woman, October 1992, rained on (letter size; name, place and number are invented)', tags='missing poster notice person search lost police clue paper flyer horror woods'.split(), files={'color': 'materials/missing_poster.avif'}, data=dict(size=[.216, .279], nits=0), bytes=f.stat().st_size, licence='CC0-1.0', author='gecam', source='library/make/models/own/textures.py')
    p.write_text(json.dumps(index, indent=1) + '\n'); print('missing_poster', f.stat().st_size, 'bytes')

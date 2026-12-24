"""Draws road signs, painted road marks and track boards (maintainers only). Everything is lettering and simple shapes: no photographs, no brands.
Each sign is (id, width in metres, height in metres, pixels per metre, painter). Painters get a canvas four times too big, for smooth edges."""
import math
from PIL import Image, ImageDraw, ImageFont

JP = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'      # OFL-1.1, Adobe and Google
US = None                                                        # Overpass, OFL-1.1, set by make.py
SS = 3
GREEN, BLUE, WHITE, RED, YELLOW, BLACK, ORANGE = (0, 96, 58), (18, 62, 150), (240, 243, 238), (196, 24, 30), (240, 190, 20), (18, 18, 18), (232, 110, 20)
USG, USB, BROWN = (0, 88, 60), (0, 62, 140), (92, 58, 30)

def font(path, size, weight=None):
    path = US if path == 'US' else path
    f = ImageFont.truetype(path, max(4, int(size)))
    if weight and 'Overpass' in path: f.set_variation_by_axes([weight])
    return f

class Pen:
    """Canvas in metres, origin at the top left."""
    def __init__(s, w, h, ppm):
        s.k = ppm * SS; s.w, s.h = w, h
        s.im = Image.new('RGBA', (round(w * s.k), round(h * s.k)), (0, 0, 0, 0)); s.d = ImageDraw.Draw(s.im)
    def box(s, x0, y0, x1, y1, fill, r=0, line=None, lw=0):
        k = s.k; s.d.rounded_rectangle([x0 * k, y0 * k, x1 * k - 1, y1 * k - 1], r * k, fill=fill, outline=line, width=max(0, round(lw * k)))
    def plate(s, fill, border, r=.06, lw=.03, inset=.03):
        s.box(0, 0, s.w, s.h, fill, r); s.box(inset, inset, s.w - inset, s.h - inset, None, max(0, r - inset), border, lw)
    def text(s, t, x, y, size, fill=WHITE, f=None, anchor='mm', weight=700, squeeze=1.0, max_w=None):
        f = f or JP; ft = font(f, size * s.k, weight); l, t0, r, b = s.d.textbbox((0, 0), t, font=ft, anchor='ls'); w, h = r - l, b - t0
        if max_w: squeeze = min(squeeze, max_w * s.k / max(1, w))
        pad = 8; g = Image.new('L', (w + 2 * pad, h + 2 * pad), 0); ImageDraw.Draw(g).text((pad - l, pad - t0), t, font=ft, fill=255, anchor='ls')
        if squeeze != 1: g = g.resize((max(1, round(g.width * squeeze)), g.height), Image.LANCZOS)
        px, py = x * s.k, y * s.k; ox = {'l': 0, 'm': g.width / 2, 'r': g.width}[anchor[0]]; oy = {'t': 0, 'm': g.height / 2, 'b': g.height}[anchor[1]]
        s.im.paste(Image.new('RGBA', g.size, fill + (255,)), (round(px - ox), round(py - oy)), g)
    def poly(s, pts, fill): s.d.polygon([(x * s.k, y * s.k) for x, y in pts], fill=fill)
    def disc(s, x, y, r, fill, line=None, lw=0): k = s.k; s.d.ellipse([(x - r) * k, (y - r) * k, (x + r) * k, (y + r) * k], fill=fill, outline=line, width=max(0, round(lw * k)))
    def stroke(s, pts, w, fill):
        k = s.k; q = [(x * k, y * k) for x, y in pts]; s.d.line(q, fill=fill, width=round(w * k), joint='curve')
        for x, y in (q[0], q[-1]): r = w * k / 2; s.d.ellipse([x - r, y - r, x + r, y + r], fill=fill)
    def arrow(s, x, y, l, w, deg, fill=WHITE, head=2.6):
        """Shaft from (x, y) for `l` metres; 0 is up, clockwise."""
        a = math.radians(deg); f = (math.sin(a), -math.cos(a)); r = (math.cos(a), math.sin(a)); hl = w * head * .95
        P = lambda u, v: (x + r[0] * u + f[0] * v, y + r[1] * u + f[1] * v)
        s.poly([P(-w / 2, 0), P(w / 2, 0), P(w / 2, l - hl), P(w * head / 2, l - hl), P(0, l), P(-w * head / 2, l - hl), P(-w / 2, l - hl)], fill)
    def done(s, w, h): return s.im.resize((w, h), Image.LANCZOS)

def dots(s, text, x, y, size, color=(255, 150, 30)):
    """Amber lamp matrix of 1990: letters made of round lamps."""
    n = 24; ft = ImageFont.truetype(JP, n); b = ft.getbbox(text); g = Image.new('L', (b[2] - b[0] + 2, n + 6), 0); ImageDraw.Draw(g).text((1 - b[0], 3 - b[1] + (n - (b[3] - b[1])) // 2), text, font=ft, fill=255)
    p = size / n; x -= g.width * p / 2; y -= g.height * p / 2
    for j in range(g.height):
        for i in range(g.width):
            if g.getpixel((i, j)) > 105: s.disc(x + (i + .5) * p, y + (j + .5) * p, p * .46, color)

def runner(s, x, y, h, fill):
    """The running figure of emergency exit signs (ISO 7010 E001 idea, drawn from strokes)."""
    k = h; P = lambda u, v: (x + u * k, y + v * k)
    s.disc(*P(.13, -.4), .085 * k, fill); s.stroke([P(.05, -.25), P(-.05, .05)], .15 * k, fill)
    s.stroke([P(.05, -.24), P(.24, -.13), P(.33, -.24)], .07 * k, fill); s.stroke([P(.03, -.25), P(-.17, -.19), P(-.25, -.02)], .07 * k, fill)
    s.stroke([P(-.05, .05), P(.14, .16), P(.1, .42)], .09 * k, fill); s.stroke([P(-.05, .05), P(-.12, .26), P(-.36, .3)], .09 * k, fill)

def phone(s, x, y, h, fill):
    s.stroke([(x - .3 * h, y - .12 * h), (x - .22 * h, y - .24 * h), (x + .22 * h, y - .24 * h), (x + .3 * h, y - .12 * h)], .13 * h, fill)
    s.poly([(x - .26 * h, y + .32 * h), (x - .15 * h, y - .08 * h), (x + .15 * h, y - .08 * h), (x + .26 * h, y + .32 * h)], fill); s.disc(x, y + .12 * h, .085 * h, GREEN)

def route(s, x, y, t, r=.32):
    s.d.regular_polygon((x * s.k, y * s.k, r * s.k * 1.12), 5, rotation=180, fill=WHITE); s.text(t, x, y - .02, r * 1.05, GREEN, max_w=r * 1.2)

def big(lines, arrow=None, tag=None, sub=None, fill=GREEN):
    def f(s):
        k = min(1, s.h / 2.4); s.plate(fill, WHITE, .1 * k, .035, .05); left = .2 if arrow is None else 1.3 * k
        if arrow is not None:
            a = math.radians(arrow); l = 1.5 * k; s.arrow(.74 * k - math.sin(a) * l / 2, s.h / 2 + math.cos(a) * l / 2, l, .22 * k, arrow)
        cx = (left + s.w - .1) / 2; n = len(lines) + (1 if sub else 0); step = (s.h - .3 * k) / n
        for i, t in enumerate(lines):
            y = .15 * k + step * (i + .5); size = min(.66, step * .92)
            if tag and i == 0: route(s, left + .42, y + .02, tag, .36); s.text(t, (left + .85 + s.w - .15) / 2, y, .62, max_w=s.w - left - 1.1)
            else: s.text(t, cx, y, size, max_w=s.w - left - .3)
        if sub: s.text(sub, cx, .1 * k + step * (n - .5), .36 * k, f=US, weight=600, max_w=s.w - left - .3)
    return f
def round_limit(t):
    def f(s): s.disc(.4, .4, .4, WHITE); s.disc(.4, .4, .385, RED); s.disc(.4, .4, .29, WHITE); s.text(t, .4, .4, .36, BLUE, f=US, weight=900, max_w=.5)
    return f
def diamond(paint):
    def f(s): c = s.w / 2; s.poly([(c, 0), (s.w, c), (c, s.w), (0, c)], BLACK); i = .025; s.poly([(c, i), (s.w - i, c), (c, s.w - i), (i, c)], YELLOW); paint(s, c)
    return f
def curve_arrow(turn, sharp):
    def f(s, c): e = .18 * turn; s.stroke([(c - e * .7, c + .24), (c - e * .7, c + .02)] + ([(c + e * .5, c - .1)] if sharp else [(c - e * .35, c - .08), (c + e * .25, c - .16)]), .07, BLACK); s.arrow(c + e * .3, c - (.08 if sharp else .13), .24, .07, 90 * turn if sharp else 35 * turn, BLACK, 2.8)
    return f
def chevrons(back, front, n, turn):
    def f(s):
        s.box(0, 0, s.w, s.h, back, .02); p = s.w / n
        for i in range(n):
            x = p * (i + .5); a = .24 * p * turn; t = .3 * p
            s.poly([(x - a - t / 2, .06), (x - a + t / 2, .06), (x + a + t / 2, s.h / 2), (x - a + t / 2, s.h - .06), (x - a - t / 2, s.h - .06), (x + a - t / 2, s.h / 2)], front)
    return f
def plain(t, fill, ink, size, f=None, border=None, weight=800, vertical=False):
    def g(s):
        s.plate(fill, border or ink, .05, .02, .025)
        if vertical:
            for i, c in enumerate(t): s.text(c, s.w / 2, s.h * (i + .5) / len(t), size, ink, f)
        else:
            L = t.split('\n')
            for i, c in enumerate(L): s.text(c, s.w / 2, s.h * (i + .5) / len(L) if len(L) > 1 else s.h / 2, size, ink, f, weight=weight, max_w=s.w - .14)
    return g
def exit_box(s):
    s.box(0, 0, s.w, s.h, (0, 128, 74), .02); runner(s, s.w / 2, .3, .46, WHITE)
    for i, c in enumerate('非常口'): s.text(c, s.w / 2, .78 + i * .37, .33, WHITE)
def phone_box(s): s.plate(GREEN, WHITE, .04, .02, .02); phone(s, s.w / 2, .32, .46, WHITE); s.text('非常電話', s.w / 2, .72, .17, WHITE, max_w=s.w - .1); s.text('SOS', s.w / 2, .9, .15, WHITE, f=US, weight=800)
def vms(*rows):
    def f(s):
        s.box(0, 0, s.w, s.h, (22, 22, 22), .03); s.box(.08, .08, s.w - .08, s.h - .08, (8, 8, 8))
        for i, t in enumerate(rows): dots(s, t, s.w / 2, .08 + (s.h - .16) * (i + .5) / len(rows), .62)
    return f
def us_guide(lines, tab=None, size=.46):
    def f(s):
        top = .55 if tab else 0
        if tab: s.box(s.w - 1.9, 0, s.w, .6, USG, .08); s.box(s.w - 1.86, .04, s.w - .04, .6, None, .06, WHITE, .03); s.text(tab, s.w - .95, .3, .3, f=US, weight=700, max_w=1.6)
        s.box(0, top, s.w, s.h, USG, .14); s.box(.05, top + .05, s.w - .05, s.h - .05, None, .11, WHITE, .035); st = (s.h - top - .2) / len(lines)
        for i, t in enumerate(lines): s.text(t, s.w / 2, top + .1 + st * (i + .5), size, f=US, weight=700, max_w=s.w - .5)
    return f
def us_speed(n):
    def f(s): s.plate(WHITE, BLACK, .04, .015, .02); s.text('SPEED', .305, .15, .13, BLACK, US); s.text('LIMIT', .305, .3, .13, BLACK, US); s.text(n, .305, .55, .32, BLACK, US, weight=800)
    return f
def shield(n):
    def f(s): s.box(0, 0, s.w, s.h, BLACK, .04); s.poly([(.06, .12), (.16, .05), (.3, .1), (.44, .05), (.54, .12), (.52, .22), (.56, .36), (.48, .5), (.3, .57), (.12, .5), (.04, .36), (.08, .22)], WHITE); s.text(n, .3, .32, .27, BLACK, US, weight=800, max_w=.42)
    return f
def board(n, fill=WHITE, ink=BLACK):
    def f(s): s.box(0, 0, s.w, s.h, fill); s.text(n, s.w / 2, s.h / 2, s.h * .62, ink, US, weight=900, max_w=s.w * .86)
    return f
def taxi(t, fill, ink):
    def f(s): s.box(0, 0, s.w, s.h, BLACK); s.box(.03, .03, s.w - .03, s.h - .03, fill); s.text(t, s.w / 2, s.h / 2, s.h * .62, ink, US, weight=900, max_w=s.w * .86)
    return f
def rocks(s, c): s.poly([(c - .3, c + .14), (c - .3, c - .1), (c - .16, c - .2), (c - .02, c + .14)], BLACK); [s.disc(c + x, c + y, r, BLACK) for x, y, r in ((.06, -.08, .035), (.14, .02, .045), (.05, .1, .04), (.2, .12, .035))]
def merge(s, c): s.stroke([(c - .04, c + .26), (c - .04, c - .1)], .07, BLACK); s.arrow(c - .04, c - .05, .22, .07, 0, BLACK, 2.7); s.stroke([(c + .17, c + .2), (c + .13, c + .08), (c - .02, c - .04)], .06, BLACK)
def slippery(s, c): s.box(c - .12, c - .2, c + .12, c - .02, BLACK, .04); [s.stroke([(c + x, c + .02), (c + x + .06, c + .08), (c + x - .02, c + .15), (c + x + .05, c + .23)], .035, BLACK) for x in (-.1, .06)]
def stop_jp(s): s.poly([(0, 0), (.8, 0), (.4, .7)], WHITE); s.poly([(.035, .02), (.765, .02), (.4, .66)], RED); s.text('止まれ', .4, .2, .17, WHITE, max_w=.5)
def stop_us(s): a = [(.375 + .375 * math.cos(math.radians(22.5 + 45 * i)) / math.cos(math.radians(22.5)), .375 + .375 * math.sin(math.radians(22.5 + 45 * i)) / math.cos(math.radians(22.5))) for i in range(8)]; s.poly(a, WHITE); s.poly([(.375 + (x - .375) * .95, .375 + (y - .375) * .95) for x, y in a], RED); s.text('STOP', .375, .375, .24, WHITE, US, weight=800)
def service(s): s.plate(USB, WHITE, .1, .03, .04); s.text('GAS  FOOD', s.w / 2, .45, .4, f=US); s.text('LODGING', s.w / 2, .95, .4, f=US); s.text('NEXT RIGHT', s.w / 2, 1.45, .32, f=US)
def temple(s): s.plate(BROWN, WHITE, .05, .02, .025); s.text('山神社', s.w * .5, .27, .3, WHITE); s.text('Shrine', s.w * .5, .55, .16, WHITE, US)
def marshal(n):
    def f(s): s.box(0, 0, s.w, s.h, ORANGE); s.text(n, s.w / 2, s.h / 2, .5, WHITE, US, weight=900)
    return f

SIGNS_JP = [
    ('gantry_c1', 5.2, 2.5, 76, big(['環状線', '銀座  箱崎'], 0, 'C1', 'Ginza  Hakozaki')),
    ('gantry_wangan', 5.2, 2.5, 76, big(['湾岸線', '有明  羽田'], -40, 'B', 'Ariake  Haneda')),
    ('gantry_far', 5.2, 2.5, 76, big(['横浜  羽田', '空港'], 0, None, 'Yokohama  Airport')),
    ('exit_shiba', 4.4, 2.1, 76, big(['出口', '芝公園'], -45, None, 'Shibakoen')),
    ('exit_500', 4.4, 2.1, 76, big(['芝浦', '出口 500m'], None, None, 'Shibaura')),
    ('exit_shibuya', 4.4, 2.1, 76, big(['渋谷  新宿', '分岐 1km'], None, None, 'Shibuya  Shinjuku')),
    ('toll', 4.4, 1.5, 70, big(['料金所  Toll Gate'], None)),
    ('vms_jam', 4.6, 1.7, 84, vms('環状線 渋滞', '銀座 ー 3km')), ('vms_time', 4.6, 1.7, 84, vms('箱崎まで 12分', '湾岸線 順調')), ('vms_wind', 4.6, 1.7, 84, vms('強風 注意', '速度落せ')),
    ('exit_lit', .5, 1.85, 130, exit_box), ('phone', .62, 1.0, 170, phone_box),
    ('limit_60', .8, .8, 150, round_limit('60')), ('limit_80', .8, .8, 150, round_limit('80')), ('limit_40', .8, .8, 150, round_limit('40')),
    ('tunnel_name', 2.6, .9, 100, plain('芝浦トンネル\n延長 1240m', BLUE, WHITE, .3)), ('tunnel_lamp', 1.8, .9, 100, plain('トンネル\n前照灯 点灯', WHITE, BLACK, .3)),
    ('slow', .7, 2.1, 110, plain('速度落せ', RED, WHITE, .42, vertical=True)), ('merge_text', .7, 2.1, 110, plain('合流注意', YELLOW, BLACK, .42, vertical=True)),
    ('height', 3.4, .55, 90, plain('高さ制限  4.1m', YELLOW, BLACK, .36)),
    ('chevron_left', 1.6, .5, 120, chevrons(BLACK, YELLOW, 3, -1)), ('chevron_right', 1.6, .5, 120, chevrons(BLACK, YELLOW, 3, 1)),
    ('red_left', .6, .6, 130, chevrons(WHITE, RED, 1, -1)), ('red_right', .6, .6, 130, chevrons(WHITE, RED, 1, 1)),
    ('warn_left', .9, .9, 130, diamond(curve_arrow(-1, False))), ('warn_right', .9, .9, 130, diamond(curve_arrow(1, False))), ('warn_hair_left', .9, .9, 130, diamond(curve_arrow(-1, True))), ('warn_hair_right', .9, .9, 130, diamond(curve_arrow(1, True))),
    ('warn_rocks', .9, .9, 130, diamond(rocks)), ('warn_merge', .9, .9, 130, diamond(merge)), ('warn_slip', .9, .9, 130, diamond(slippery)),
    ('stop', .8, .7, 140, stop_jp), ('pass', 2.4, 1.5, 100, big(['箱根峠', '熱海 14km'], -30, None, 'Hakone Pass', BLUE)), ('shrine', .9, .7, 130, temple),
    ('km_1', .45, .3, 170, plain('12.4', GREEN, WHITE, .18, 'US')), ('km_2', .45, .3, 170, plain('18.0', GREEN, WHITE, .18, 'US')), ('snow', 1.1, .7, 110, plain('凍結注意\nスリップ', WHITE, RED, .24)),
    ('shop', 2.2, .6, 100, plain('峠の茶屋', (214, 206, 180), (120, 30, 20), .42)), ('parking', .8, .8, 130, plain('P', BLUE, WHITE, .6, 'US')),
]
SIGNS_US = [
    ('exit_1', 4.6, 2.9, 70, us_guide(['Red Mesa', 'Cutter Road', '1 MILE'], 'EXIT 214')), ('exit_2', 4.6, 2.9, 70, us_guide(['Dry Lake', 'Junction', '1/2 MILE'], 'EXIT 218')), ('exit_go', 2.0, 1.9, 90, lambda s: (s.plate(USG, WHITE, .12, .035, .05), s.text('EXIT', 1, .55, .46, f=US), s.text('214', .75, 1.25, .5, f=US), s.arrow(1.35, 1.6, .75, .15, 45))),
    ('far', 4.8, 2.1, 70, us_guide(['Barlow          38', 'Las Palmas  127', 'Needle Rock 164'], None, .42)), ('service', 3.6, 1.9, 74, service), ('last', 3.6, 1.2, 74, plain('NO SERVICES\nNEXT 48 MILES', USB, WHITE, .38, 'US')),
    ('speed_55', .61, .76, 170, us_speed('55')), ('speed_65', .61, .76, 170, us_speed('65')), ('speed_35', .61, .76, 170, us_speed('35')), ('shield', .6, .6, 170, shield('40')), ('stop', .75, .75, 160, stop_us),
    ('curve_left', .85, .85, 130, diamond(curve_arrow(-1, False))), ('curve_right', .85, .85, 130, diamond(curve_arrow(1, False))), ('chevron_left', .6, .75, 140, chevrons(YELLOW, BLACK, 1, -1)), ('chevron_right', .6, .75, 140, chevrons(YELLOW, BLACK, 1, 1)),
    ('no_pass', 1.0, .5, 130, plain('DO NOT PASS', WHITE, BLACK, .2, 'US')), ('mile', .25, .6, 170, lambda s: (s.box(0, 0, .25, .6, USG), s.text('2', .125, .2, .2, f=US), s.text('7', .125, .42, .2, f=US))),
    ('town', 2.4, .8, 100, plain('CUTTER\nPOP. 312   ELEV. 2840', USG, WHITE, .3, 'US')), ('farm', 1.6, .8, 110, plain('FRESH EGGS\nHAY  SWEET CORN', (236, 230, 208), (140, 24, 20), .26, 'US')),
    ('eu_place', 1.6, .75, 110, plain('Oberfeld', YELLOW, BLACK, .34, 'US')), ('eu_way', 1.9, .55, 110, plain('Altenau 6', YELLOW, BLACK, .3, 'US')), ('eu_70', .8, .8, 150, round_limit('70')),
    ('board_50', .8, 1.0, 90, board('50')), ('board_100', .8, 1.0, 90, board('100')), ('board_150', .8, 1.0, 90, board('150')), ('board_200', .8, 1.0, 90, board('200')), ('marshal_4', .8, .8, 90, marshal('4')), ('marshal_7', .8, .8, 90, marshal('7')), ('marshal_12', .8, .8, 90, marshal('12')),
    ('pit', 2.4, .9, 70, board('PIT  60', (20, 40, 110), WHITE)), ('paddock', 2.4, .7, 70, board('PADDOCK', (150, 20, 24), WHITE)), ('timing', 5.4, 1.1, 60, vms('LAP 07  1:24.318')),
    ('taxi_a', .9, .6, 110, taxi('A', (240, 190, 20), BLACK)), ('taxi_b', 1.4, .6, 110, taxi('B→', (240, 190, 20), BLACK)), ('hold', 1.7, .7, 110, taxi('09-27', RED, WHITE)), ('office', 2.8, .7, 80, plain('AIRFIELD OFFICE', (230, 226, 210), (30, 50, 110), .3, 'US')), ('avgas', 1.6, .8, 100, plain('AVGAS\n100LL', (30, 60, 140), WHITE, .3, 'US')), ('no_smoking', 1.2, .6, 100, plain('NO SMOKING\nWITHIN 50 FT', WHITE, RED, .2, 'US')),
]

def mark(t, f='US', w=None):
    def g(s): s.text(t, s.w / 2, s.h / 2, s.h * .98, WHITE, f, weight=800, max_w=(w or s.w) * .96)
    return g
def lane_arrow(kind):
    def g(s):
        c, h = s.w / 2, s.h
        if 's' in kind: s.arrow(c if kind == 's' else c - .22, h, h, .15, 0, WHITE, 3.0)
        if 'l' in kind: s.stroke([(c + .1, h - .1), (c + .1, h * .52)], .15, WHITE); s.arrow(c + .16, h * .5, .62, .15, -90, WHITE, 3.0)
        if 'r' in kind: s.stroke([(c - .1, h - .1), (c - .1, h * .52)], .15, WHITE); s.arrow(c - .16, h * .5, .62, .15, 90, WHITE, 3.0)
    return g
def column(t):
    def g(s):
        for i, c in enumerate(reversed(t)): s.text(c, s.w / 2, s.h * (len(t) - 1 - i + .5) / len(t), s.h / len(t) * .95, WHITE, JP, max_w=s.w * .96)
    return g
# Painted on the road: white on clear. Sizes are before stretching along the road.
MARKS = [*[(f'd{n}', .7, 1.0, 110, mark(n)) for n in '0123456789'], ('dL', .7, 1.0, 110, mark('L')), ('dR', .7, 1.0, 110, mark('R')), ('dC', .7, 1.0, 110, mark('C')),
    ('n40', 1.5, 1.0, 110, mark('40')), ('n60', 1.5, 1.0, 110, mark('60')), ('n80', 1.5, 1.0, 110, mark('80')), ('tomare', 1.0, 3.0, 70, column('止まれ')), ('slow_jp', 1.0, 4.0, 60, column('速度落せ')), ('exit_jp', 1.0, 2.0, 70, column('出口')),
    ('slow', 2.6, 1.0, 90, mark('SLOW')), ('stop', 2.6, 1.0, 90, mark('STOP')), ('straight', 1.0, 2.0, 100, lane_arrow('s')), ('left', 1.0, 2.0, 100, lane_arrow('l')), ('right', 1.0, 2.0, 100, lane_arrow('r')), ('pit', 1.9, 1.0, 90, mark('PIT'))]

def atlas(signs, width):
    """Packs the signs in rows. Returns the picture and { id: [u0, v0, u1, v1, width, height] }."""
    cells = []
    for id, w, h, ppm, paint in signs:
        p = Pen(w, h, ppm); 
        paint(p); cells.append((id, w, h, p.done(round(w * ppm), round(h * ppm))))
    cells.sort(key=lambda c: -c[3].height); pad = 4; x = y = row = 0; at = {}
    for id, w, h, im in cells:
        if x + im.width + pad > width: x = 0; y += row + pad; row = 0
        at[id] = (x, y, im, w, h); x += im.width + pad; row = max(row, im.height)
    H = math.ceil((y + row) / 64) * 64; out = Image.new('RGBA', (width, H), (0, 0, 0, 0)); table = {}
    for id, (x, y, im, w, h) in at.items():
        # The colour runs on under the clear parts, or smaller copies would get dark rims.
        out.paste(im, (x, y)); table[id] = [round(v, 5) for v in (x / width, y / H, (x + im.width) / width, (y + im.height) / H)] + [w, h]
    return out, table

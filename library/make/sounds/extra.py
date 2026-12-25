#!/usr/bin/env python3
"""extra.py out_dir: sounds added after the big collection, cut from clips of the FSD50K set (freesound.org) and from the USC / Sunset Editorial film library (archive.org).
Writes out_dir/manifest.json for pack.py. Add a line, run it, run pack.py. Needs numpy scipy soundfile soxr requests and ffmpeg."""
import json, os, sys, urllib.parse, numpy as np, requests, soxr
sys.dont_write_bytecode = True; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import master as M
OUT = sys.argv[1]; os.makedirs(OUT + "/raw", exist_ok=True)
FSD = "https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main/clips/"; FILM = "https://archive.org/download/"
# Whole clips, the events are found by themselves. id: (clip, kind, seconds, loudness at 1 m in dB, description, tags)
X = {
 "birds_take_off": ("dev/138029", "seq", 4, 74, "A flock of birds takes off in fright", "wings flapping pigeons startled flock"),
 "step_sand": ("dev/335181", "set", 7, 48, "Walking on dry sand, single steps", "footsteps beach desert dune walk"),
 "wing_flaps": ("dev/330963", "set", 3, 62, "Quick wing beats of one bird", "bird flapping wings"),
}
COLT, REVOLVER, LEATHER, BEER, BED, CAN = "SSE_Library_GUNS/MECHANISM/GUNMech_38 colt; pistol pulling back hammer; open_CS_USC.wav", "SSE_Library_GUNS/MECHANISM/GUNMech_Pistol revolvers spins and fires without_CS_USC.wav", "Red_Library_Foley_Props_1/R12-62-Bridle and Leather Foley.wav", "SSE_Library_METAL/MOVEMENT/METLMvmt_Mtetal objects spilling out of car; beer_CS_USC.wav", "Red_Library_Machines_1/R10-13-Bouncing on Squeaky Bed.wav", "dev/126481"
# Cut by hand. id: (loudness at 1 m in dB, description, tags, takes). A take is (clip, from, to) in seconds, or a list of layers (when, clip, from, to, dB, speed).
CUT = {
 "drawer_open": (62, "Wooden drawer pulled open", "search furniture desk kitchen house", [("dev/413284", 1.05, 2.68), ("dev/413284", 6.92, 8.86), ("dev/347788", 5.12, 6.42), ("dev/414467", .33, 2.5)]),
 "drawer_close": (68, "Wooden drawer pushed shut", "furniture desk kitchen house shut", [("dev/413284", 4.28, 6.02), ("dev/347788", 3.42, 5.12), ("dev/347788", 6.42, 7.95), ("dev/427301", .72, 2.4)]),
 "cupboard_open": (58, "Door of a kitchen cupboard or cabinet opened", "search cabinet wardrobe closet kitchen furniture house", [("dev/72619", .04, .6), ("dev/72619", 3.56, 4.1), ("dev/72619", 7.4, 7.95), ("dev/386445", .2, 1.02)]),
 "cupboard_close": (68, "Door of a kitchen cupboard or cabinet falls shut", "cabinet wardrobe closet kitchen furniture house shut", [("dev/72619", 1.7, 2.3), ("dev/72619", 5.45, 5.98), ("dev/79386", 1.2, 1.78), ("dev/386445", 3.09, 4.05)]),
 "fridge_open": (60, "Fridge opened, the seal lets go, bottles rattle", "refrigerator search kitchen food house", [("dev/427089", 1.08, 2.75), ("eval/212956", .98, 1.95)]),
 "fridge_close": (66, "Fridge falls shut", "refrigerator kitchen food house shut", [("dev/427089", 4.36, 5.25), ("eval/212956", 5.04, 5.85), ("eval/209533", 3.66, 4.6)]),
 "rummage": (58, "Hands search a drawer or a bag full of things", "search searching drawer bag pockets looking house", [("eval/190462", 2.44, 4.02), ("eval/190462", 3.98, 5.52), ("dev/416286", .36, 2.45)]),
 "plastic_bag": (60, "Plastic carrier bag crinkles", "search shopping rubbish crinkling rustle", [("dev/137247", 5.15, 6.75), ("dev/137247", 7.55, 8.95), ("dev/344555", .12, 1.6)]),
 "coins": (58, "Coins put down, poured from hand to hand", "money change search pocket", [("dev/419469", .15, 1.2), ("dev/419469", 1.42, 2.3), ("dev/235268", 0, .8)]),
 "dishes": (70, "Plates and dishes clatter", "kitchen plates crockery sink house", [("dev/394911", 1.15, 1.95), ("dev/394911", 2.0, 2.75), ("dev/394911", 3.05, 4.05), ("dev/322407", 1.95, 3.3)]),
 "chair_scrape": (70, "Wooden chair dragged over a hard floor", "furniture kitchen drag pushed house", [("dev/120178", .12, 1.62), ("dev/120178", 1.82, 3.12), ("dev/120180", .02, 2.0)]),
 "bed_creak": (54, "Old bed, its springs squeak", "mattress springs squeaking bedroom furniture house", [(BED, 42.75, 43.4), (BED, 39.0, 39.62), (BED, 8.5, 9.12)]),
 "curtain": (58, "Curtain pulled along its rod, the rings slide", "window drapes open close house", [("eval/345102", .4, 1.82), ("eval/345102", .4, 1.82, 0, .86)]),
 "blinds": (60, "Window blinds pulled up or let down", "window venetian slats open close house", [("eval/125394", 3.3, 5.75)]),
 "window_open": (66, "Window unlatched and slid open", "sash frame house", [[(0, "dev/154675", 1.02, 1.95), (.8, "dev/154675", 2.5, 3.95)], ("dev/154675", 9.95, 11.5)]),
 "window_close": (70, "Window slid shut", "sash frame house shut", [("dev/154675", 5.45, 7.62), ("dev/154675", 12.9, 14.6)]),
 "gun_handling": (54, "Pistol drawn or put away, leather and metal", "holster weapon pistol revolver draw drawing leather handle", [
  [(0, LEATHER, 2.42, 2.92), (.33, REVOLVER, 4.4, 4.74, 2), (.5, REVOLVER, 4.74, 5.0, 4)], [(0, LEATHER, 24.66, 25.06), (.27, REVOLVER, 4.04, 4.34, 4)],
  [(0, REVOLVER, 6.1, 6.42, 3), (.13, LEATHER, 31.25, 31.62), (.42, LEATHER, 3.14, 3.42, -2)], [(0, LEATHER, 30.26, 30.72), (.3, COLT, 59.8, 60.1, -8)]]),
 "can_kick": (76, "Empty drinks can kicked, it clatters away", "tin soda beer street litter alley", [[(0, CAN, 0, .3, 0, .95), (.17, BEER, 21.55, 22.4, -5)], [(0, CAN, 0, .3, 0, 1.06), (.18, BEER, 20.62, 21.5, -5)], [(0, CAN, 0, .3), (.16, BEER, 6.72, 7.6, -5)]]),
 "pills_rattle": (60, "Pills rattle in their bottle", "medicine tablets bathroom search shake", [("dev/398407", .12, 1.62), ("eval/236294", .82, 2.7), ("eval/181610", 3.65, 4.55)]),
}
WHO = {"dev/138029": "AMTR", "dev/335181": "jorgepotter", "dev/330963": "Adam_N", "dev/413284": "Timmeh515", "dev/347788": "ZoraGr", "dev/414467": "giddster", "dev/386445": "giddster", "dev/427301": "tmrobin1", "dev/72619": "j1987", "dev/79386": "j1987", "dev/427089": "dr19", "eval/212956": "monotraum", "eval/209533": "jackjames_tomknevitt",
 "eval/190462": "sangtao", "dev/416286": "Fugeni", "dev/137247": "xenognosis", "dev/344555": "dster777", "dev/419469": "14G_Panska_Vagnerova_Adela", "dev/235268": "Godowan", "dev/394911": "nikviolinist97", "dev/322407": "Glitchedtones", "dev/120178": "MaxDemianAGL", "dev/120180": "MaxDemianAGL",
 "eval/345102": "metrostock99", "eval/125394": "thegoose09", "dev/154675": "crcavol", "dev/126481": "Ayavaron", "dev/398407": "Caitlin_100", "eval/236294": "mffm", "eval/181610": "CapsLok"}
BY = {"dev/120178": "CC-BY-3.0", "dev/120180": "CC-BY-3.0"} # clips that are not CC0
NOISY = {"dev/413284", "dev/72619", "dev/79386", "dev/386445", "dev/414467", "dev/427301", "dev/427089", "eval/212956", "eval/209533", "dev/416286", "dev/394911", BED, LEATHER, COLT, "eval/345102", "eval/125394", "dev/154675", "eval/236294"} # the noise of the room goes: these have quiet moments to take its print from
film = lambda c: not c.startswith(("dev/", "eval/")); had = {}
def clip(c):
    if c in had: return had[c]
    raw = f"{OUT}/raw/{c.replace('/', '_').replace(' ', '_')}{'' if film(c) else '.wav'}"
    if not os.path.exists(raw): r = requests.get(FILM + urllib.parse.quote(c) if film(c) else FSD + c + ".wav", headers={"User-Agent": "sound-library-fetch"}, timeout=120); r.raise_for_status(); open(raw, "wb").write(r.content)
    x = M.hp(M.load(raw), 35); had[c] = M.clean(x) if c in NOISY else x; return had[c]
def cut(c, a, b, up=0, speed=1):
    y = M.fades(clip(c)[int(a * M.SR):int(b * M.SR)], .004, min(.12, (b - a) * .3)) * 10 ** (up / 20); return soxr.resample(y, M.SR * speed, M.SR) if speed != 1 else y
def take(t):
    if isinstance(t, tuple): return cut(*t)
    l = [(int(at * M.SR), cut(*r)) for at, *r in t]; y = np.zeros(max(a + len(v) for a, v in l))
    for a, v in l: y[a:a + len(v)] += v
    return y
S = []
def keep(i, y, kind, spl, about, tags, clips, **ex):
    loop = kind == "loop"; lv = M.rmsA(y) if loop else M.fast(y); y = y * 10 ** ((-23 if loop else -16) / 20) / lv; pk = np.abs(y).max(); y = M.limit(y, 10 ** (-1.5 / 20)) if pk > .84 else y; f = f"{OUT}/{i}.opus"; M.encode(y, f, 64); z = M.decode(f); lv = M.rmsA(z) if loop else M.fast(z)
    clips = list(dict.fromkeys(clips)); films = any(film(c) for c in clips); who = [*dict.fromkeys(WHO[c] for c in clips if not film(c)), *(["USC Cinema / Sunset Editorial collection, digitised by Craig Smith"] if films else [])]
    S.append(dict(id=i, file=f"{i}.opus", description=about, tags=tags.split(), kind=kind, loop=loop, seconds=round(len(y) / M.SR, 2), spl=spl, pa=float(f"{2e-5 * 10 ** (spl / 20) / lv:.4g}"), licence=next((BY[c] for c in clips if c in BY), "CC0-1.0"), author=", ".join(who),
     source=" ".join(dict.fromkeys(f"https://archive.org/details/{c.split('/')[0]}" if film(c) else f"https://freesound.org/s/{c.split('/')[1]}/" for c in clips)), **ex)); print(f"{i:16s} {S[-1]['seconds']:5.2f} s  {len(ex.get('slices', []))} takes")
for i, (c, kind, sec, spl, about, tags) in X.items():
    x = clip(c); ex = {}
    if kind == "set": y, sl = M.make_set(x, sec); ex["slices"] = sl
    elif kind == "loop": y, L, _ = M.make_loop(x, sec); ex.update(loopStart=M.ROLL, loopEnd=round(M.ROLL + L, 5))
    else: y = M.make_seq(x, sec)
    keep(i, y, kind, spl, about, tags, [c], **ex)
for i, (spl, about, tags, takes) in CUT.items():
    clips = [c for t in takes for c in ([t[0]] if isinstance(t, tuple) else [l[1] for l in t])]
    if len({BY.get(c) for c in clips}) > 1: raise SystemExit(f"{i}: one licence for one sound, please")
    ys = [take(t) for t in takes]; lv = np.array([M.fast(y) for y in ys]); out, sl, pos = [], [], 0
    for y, q in zip(ys, lv): y = y * (np.median(lv) / q) ** .8; out += [y, np.zeros(int(.06 * M.SR))]; sl.append([round(pos / M.SR, 3), round(len(y) / M.SR, 3)]); pos += len(y) + len(out[-1])
    keep(i, np.concatenate(out), "set", spl, about, tags, clips, slices=sl)
json.dump(dict(sounds=S), open(OUT + "/manifest.json", "w"), indent=1)

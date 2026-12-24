#!/usr/bin/env python3
"""extra.py out_dir: sounds added after the big collection, each cut from one CC0 clip of the FSD50K set (freesound.org). Writes out_dir/manifest.json for pack.py.
Add a line, run it, run pack.py. Needs numpy scipy soundfile soxr requests and ffmpeg."""
import json, math, os, sys, numpy as np, requests
sys.dont_write_bytecode = True; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import master as M
OUT = sys.argv[1]; os.makedirs(OUT + "/raw", exist_ok=True)
BASE = "https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main/clips/"
# id: (clip, kind, seconds, loudness at 1 m in dB, description, tags, author)
X = {
 "birds_take_off": ("dev/138029", "seq", 4, 74, "A flock of birds takes off in fright", "wings flapping pigeons startled flock", "AMTR"),
 "step_sand": ("dev/335181", "set", 7, 48, "Walking on dry sand, single steps", "footsteps beach desert dune walk", "jorgepotter"),
 "wing_flaps": ("dev/330963", "set", 3, 62, "Quick wing beats of one bird", "bird flapping wings", "Adam_N"),
}
S = []
for i, (clip, kind, sec, spl, about, tags, who) in X.items():
    raw = f"{OUT}/raw/{clip.replace('/', '_')}.wav"
    if not os.path.exists(raw): r = requests.get(BASE + clip + ".wav", headers={"User-Agent": "sound-library-fetch"}, timeout=120); r.raise_for_status(); open(raw, "wb").write(r.content)
    x = M.hp(M.load(raw), 35); ex = {}
    if kind == "set": y, sl = M.make_set(x, sec); ex["slices"] = sl
    elif kind == "loop": y, L, _ = M.make_loop(x, sec); ex.update(loopStart=M.ROLL, loopEnd=round(M.ROLL + L, 5))
    else: y = M.make_seq(x, sec)
    lv = M.rmsA(y) if kind == "loop" else M.fast(y); y = y * 10 ** ((-23 if kind == "loop" else -16) / 20) / lv; pk = np.abs(y).max(); y = M.limit(y, 10 ** (-1.5 / 20)) if pk > .84 else y; f = f"{OUT}/{i}.opus"; M.encode(y, f, 64); z = M.decode(f); lv = M.rmsA(z) if kind == "loop" else M.fast(z)
    S.append(dict(id=i, file=f"{i}.opus", description=about, tags=tags.split(), kind=kind, loop=kind == "loop", seconds=round(len(y) / M.SR, 2), spl=spl, pa=float(f"{2e-5 * 10 ** (spl / 20) / lv:.4g}"), licence="CC0-1.0", author=who, source=f"https://freesound.org/s/{clip.split('/')[1]}/", **ex)); print(i, S[-1]["seconds"], "s", len(ex.get("slices", [])), "takes")
json.dump(dict(sounds=S), open(OUT + "/manifest.json", "w"), indent=1)

#!/usr/bin/env python3
"""pack.py masters_dir [music_dir [extra_dir ...]]: turns mastered recordings into library/sounds and library/index/sounds.json.
pack.py --add extra_dir ...: puts only what is in these folders into the library, or renews it, and leaves everything else as it is.
masters_dir holds manifest.json (cut, looped, levelled sounds with licence, author and source) and the files it names; how they were cut: master.py; extra.py and moves.py add more.
Everything a game hears is recorded over again by a simulated microphone and tape, so 26 to 40 kbit/s are plenty. Needs ffmpeg."""
import json, os, subprocess, sys
sys.dont_write_bytecode = True
from concurrent.futures import ThreadPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__)); LIB = os.path.dirname(os.path.dirname(HERE)); sys.path.insert(0, HERE)
from voices import V
from ambience import AMBIENCE
ADD = "--add" in sys.argv; DIRS = [a for a in sys.argv[1:] if a != "--add"]; MUSIC = DIRS[1] if len(DIRS) > 1 and not ADD else None
man = {s["id"]: dict(s, file=f"{d}/{s['file']}") for d in (DIRS if ADD else [DIRS[0], *DIRS[2:]]) for s in json.load(open(f"{d}/manifest.json"))["sounds"]}

# plain names; shots are called shot_<weapon id>, raw surroundings bed_<place> (games use the ambiences amb_<place> made of them)
NAME = {"gun_pistol": "shot_pistol", "gun_pistol_9mm": "shot_pistol_light", "gun_pistol_mid": "shot_pistol_away", "gun_revolver": "shot_revolver", "gun_rifle": "shot_rifle_bolt", "gun_rifle_ar": "shot_rifle", "gun_rifle_ak": "shot_rifle_ak",
 "gun_rifle_mid": "shot_rifle_away", "gun_rifle_far": "shot_rifle_far", "gun_shotgun": "shot_shotgun", "gun_smg": "shot_smg", "gun_auto_short": "burst_rifle", "gun_auto_long": "burst_rifle_long", "gun_auto_mid": "burst_rifle_away", "gun_battle_far": "battle_far", "gun_mg_far": "machine_gun_far",
 "gun_reload": "reload_pistol", "gun_reload_rifle": "reload_rifle", "gun_shotgun_pump": "reload_shotgun", "cam_tape_in": "tape_insert", "cam_tape_out": "tape_eject", "cam_motor": "camcorder_running", "cam_motor_dv": "camcorder_running_quiet", "cam_still": "photo_camera", "cam_polaroid": "photo_instant",
 "cam_flash_charge": "photo_flash_charge", "cam_beep": "camcorder_beep", "cam_button": "small_button", "cam_zoom": "camcorder_zoom", "toilet": "toilet_flush", "typewriter": "typewriter_typing", "flashlight": "torch_switch", "eng_bike_rev": "motorcycle_revving", "eng_car_idle": "car_idling", "eng_car_rev": "car_revving",
 "eng_diesel_idle": "lorry_idling", "eng_inside_drive": "car_inside_drive", "pool_amb": "bed_pool", "war_barrage": "bed_shelling", "storm": "bed_storm", "bus_inside": "bed_bus", "subway_inside": "bed_subway", "heli_inside": "bed_helicopter", "jet_cabin": "bed_airliner", "plane_prop_inside": "bed_small_plane", "tv_on": "tv_switch"}
# loudness as heard far away, turned into loudness at 1 m: metres at which the recording was made
FROM = {"gun_rifle_far": 400, "explosion_far": 300, "artillery_far": 1000}
BEYOND = {"shot_pistol": [[80, "shot_pistol_away"], [450, "shot_rifle_far"]], "shot_pistol_light": [[80, "shot_pistol_away"], [450, "shot_rifle_far"]], "shot_revolver": [[80, "shot_pistol_away"], [450, "shot_rifle_far"]], "shot_shotgun": [[90, "shot_rifle_away"], [450, "shot_rifle_far"]], "shot_smg": [[90, "shot_pistol_away"], [450, "shot_rifle_far"]],
 "shot_rifle": [[90, "shot_rifle_away"], [450, "shot_rifle_far"]], "shot_rifle_ak": [[90, "shot_rifle_away"], [450, "shot_rifle_far"]], "shot_rifle_bolt": [[90, "shot_rifle_away"], [450, "shot_rifle_far"]], "burst_rifle": [[90, "burst_rifle_away"]], "burst_rifle_long": [[90, "burst_rifle_away"]], "explosion_close": [[220, "explosion_far"]], "artillery": [[400, "artillery_far"]]}
# the same recording under another name, a little faster or slower
ALSO = {"shot_shotgun_police": ("gun_shotgun", 1.03, "Police shotgun, single shots, close"), "shot_shotgun_pump": ("gun_shotgun", 0.97, "Pump-action shotgun, single shots, close"), "shot_machine_gun": ("gun_rifle_ar", 0.88, "Light machine gun, single rounds, close: play one for each round"), "branch_snap": ("twig_snap", 0.72, "A thick branch snaps in the dark"),
 "creature_growl": ("dog_growl", 0.58, "Deep growl of something large that is no dog; for things seen only for a moment"), "creature_scream": ("fox_scream", 0.68, "Hoarse half-human scream from the woods"), "creature_breath": ("breath_mask", 0.66, "Slow heavy breathing of something large, close by"), "creature_howl": ("wolf_howl", 0.74, "Long low howl far off in the hills")}
SIZE = {"explosion": 2, "artillery": 3, "fire_big": 2, "fire_camp": .4, "heli_": 3, "crowd": 8, "river": 4, "waves": 10, "water_lap": 5, "rigging": 6, "boat_creak": 3, "fog_horn": 3, "ship_horn": 2, "bed_": 4, "applause": 3, "train_": 3, "building": 4, "thunder": 40, "jet_": 4, "plane": 3, "truck": 1.5, "car_": .6, "fireworks": 2, "church": 1.5, "siren_airraid": 2, "tank": 2, "space_launch": 20, "stream": 1.5}
BEAM = {"siren_": 8, "car_horn": 10, "truck_horn": 10, "ship_horn": 5, "scream": 6, "shout": 6, "laugh": 5, "cough": 5, "grunt": 4, "gasp": 4, "dog_": 4, "duck_horn": 4, "phone_ring": 2, "tv_": 4, "radio_": 4,
 "sneeze": 5, "yawn": 4, "sigh_": 3, "sniff": 3, "sob_": 4, "chuckle": 4, "snore": 3, "hiccup": 3, "burp": 4, "cheer_man": 6, "cheer_woman": 6, "whistle_fingers": 6, "shh": 5, "effort": 4, "blow": 4, "retch": 4, "roar_man": 5, "howl_man": 5, "ape_man": 5, "whisper_one": 4, "kiai": 6}
HIDDEN = ("bed_", "room_")
place = lambda i: i != "bed_creak" # a piece of furniture, not surroundings
kbps = lambda s: 26 if s["kind"] == "loop" else 34 if s["kind"] == "seq" else 42
pick = lambda table, k, d=None: next((v for p, v in table.items() if k.startswith(p)), d)

def sound(path):
    """What is inside an Ogg file without its container, which carries a random number."""
    b = open(path, "rb").read(); o = 0; out = []
    while b[o:o + 4] == b"OggS": n = b[o + 26]; size = sum(b[o + 27:o + 27 + n]); out.append(b[o + 27 + n:o + 27 + n + size]); o += 27 + n + size
    return b"".join(x for x in out if x[:8] != b"OpusTags") # nor the name of the program that wrote it
def encode(src, final, rate):
    dst = final + ".new.opus"; r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-ac", "1", "-c:a", "libopus", "-b:a", f"{rate}k", "-vbr", "on", "-application", "audio", "-frame_duration", "20", "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact", dst], capture_output=True)
    if r.returncode: raise SystemExit(r.stderr.decode()[:300])
    if os.path.exists(final) and sound(final) == sound(dst): os.remove(dst) # nothing new: leave the file alone, for the sake of the repository
    else: os.replace(dst, final)

out, jobs = {}, []
os.makedirs(f"{LIB}/sounds", exist_ok=True)
for old, s in man.items():
    i = NAME.get(old, "bed_" + old[4:] if old.startswith("amb_") else old); f = f"sounds/{i}.opus"; jobs.append((s["file"], f"{LIB}/{f}", kbps(s)))
    far = FROM.get(old, 1); spl = s["spl"]; 
    if far > 1:
        import math; spl = round(spl + 20 * math.log10(far))
    d = {"spl": spl, "pa": float(f"{s['pa'] * far:.4g}")}
    if s["loop"]: d["loop"] = [s["loopStart"], s["loopEnd"]]
    if s.get("slices"): d["takes"] = s["slices"]
    if s.get("names"): d["names"] = s["names"]
    if pick(SIZE, i) and place(i): d["size"] = pick(SIZE, i)
    if pick(BEAM, i): d["beam"] = pick(BEAM, i)
    if i in BEYOND: d["beyond"] = BEYOND[i]
    n = len(s.get("slices") or []); how = "loops" if s["loop"] else f"{n} takes" if n > 1 else f"{s['seconds']:.0f} s" if s["seconds"] >= 1.5 else "short"
    about = f"{s['description']}; {how}, {spl:.0f} dB"
    it = {"kind": "sound", "about": about, "tags": [t for t in s["tags"] if t not in i.split("_") and t != "loop"][:8], "files": {"audio": f}, "data": d, "bytes": 0, "licence": s["licence"], "author": s["author"], "source": s["source"] if s["source"].startswith("http") else "library/make/sounds/synth_sounds.py"}
    if i in BEYOND: it["needs"] = [x for _, x in BEYOND[i]]
    if i.startswith(HIDDEN) and place(i): it["hidden"] = True
    out[i] = it
for i, (old, rate, about) in ({} if ADD else ALSO).items():
    a = NAME.get(old, old); it = json.loads(json.dumps(out[a])); d = it["data"]; it["about"] = f"{about}; {'loops' if d.get('loop') else str(len(d['takes'])) + ' takes' if len(d.get('takes') or []) > 1 else 'once'}, {d['spl']:.0f} dB"; it["tags"] = []; it["data"]["rate"] = rate; out[i] = it
HERE_ALREADY = json.load(open(f"{LIB}/index/sounds.json")) if ADD else {}
for i, a in AMBIENCE.items(): # they are only lines, so --add takes them along
    ids = {l[0] for l in a["layers"]} | {x for e in a.get("events", []) for x in e["ids"]}; missing = [x for x in ids if x not in out and x not in HERE_ALREADY]
    if missing: raise SystemExit(f"{i}: unknown sounds {missing}")
    out["amb_" + i] = {"kind": "ambience", "about": a["about"], "tags": a["tags"], "files": {}, "needs": sorted(ids), "data": {k: a[k] for k in ("where", "layers", "events") if k in a}, "bytes": 0, "licence": "CC0-1.0", "author": "made for this library", "source": "library/make/sounds/ambience.py"}
WHO = json.load(open(f"{HERE}/voices.json")) if os.path.exists(f"{HERE}/voices.json") else {}
for i, (sex, age, how) in ({} if ADD else V).items():
    say = {"calm": "talks", "loud": "shouts", "scared": "panics", "sad": "sad"}; about = how["calm"][0].split(" Natural, unpolished")[0].split(" Clear Japanese")[0].split(" Heavy Russian")[0].split(" Strong Mexican")[0].split(" Radio talk")[0].split(" A real child")[0].split(" Live from")[0].strip().rstrip(".")
    out[i] = {"kind": "voice", "about": f"{about}. Can: {', '.join(say[m] for m in how)}, whisper", "tags": ["voice", "man" if sex == "m" else "woman", "speech"], "files": {}, "data": {"sex": sex, "age": age, "manners": list(how)}, "bytes": 0, "licence": "CC0-1.0", "author": "designed for this library, nobody's real voice", "source": "library/make/sounds/voices.py"}
if not ADD and os.path.isdir(f"{LIB}/voices") and any(f.endswith(".bin") for f in os.listdir(f"{LIB}/voices")):
    out["voice:models"] = {"kind": "voicedata", "hidden": True, "about": "what the speech model needs to know about each voice; only the voice tool reads it", "files": {f[:-4]: f"voices/{f}" for f in sorted(os.listdir(f"{LIB}/voices")) if f.endswith(".bin") and f != "phrases.bin"}, "data": {}, "bytes": 0, "licence": "CC0-1.0", "author": "designed for this library", "source": "library/make/sounds/voices.py"}
if not ADD and os.path.exists(f"{LIB}/voices/phrases.bin"):
    out["voice:phrases"] = {"kind": "voicedata", "hidden": True, "about": "short lines the voices have ready: radio, commentators, police, soldiers, fear; the voice tool copies them into games that use them", "files": {"list": "voices/phrases.json", "sound": "voices/phrases.bin"}, "data": {}, "bytes": 0, "licence": "CC0-1.0", "author": "designed for this library", "source": "library/make/sounds/phrases.mjs"}
if MUSIC:
    for m in json.load(open(f"{MUSIC}/music.json")):
        f = f"sounds/{m['id']}.opus"; jobs.append((f"{MUSIC}/{m['file']}", f"{LIB}/{f}", 48)); d = {"spl": 72, "pa": m["pa"]}
        if m.get("loop"): d["loop"] = m["loop"]
        out[m["id"]] = {"kind": "music", "about": m["about"], "tags": m["tags"], "files": {"audio": f}, "data": d, "bytes": 0, "licence": m["licence"], "author": m["author"], "source": m["source"]}
with ThreadPoolExecutor(6) as ex: list(ex.map(lambda j: encode(*j), jobs))
for f in set() if ADD else set(os.listdir(f"{LIB}/sounds")) - {os.path.basename(j[1]) for j in jobs}: os.remove(f"{LIB}/sounds/{f}")
for it in out.values(): it["bytes"] = sum(os.path.getsize(f"{LIB}/{p}") for p in it["files"].values())
if ADD: out = {**json.load(open(f"{LIB}/index/sounds.json")), **out}
# ids are shared with every other part of the library
for f in sorted(os.listdir(f"{LIB}/index")):
    if f.endswith(".json") and f != "sounds.json":
        both = set(json.load(open(f"{LIB}/index/{f}"))) & set(out)
        if both: raise SystemExit(f"these ids exist already in {f}: {sorted(both)}")
with open(f"{LIB}/index/sounds.json", "w") as f: f.write("{\n" + ",\n".join(f" {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}" for k, v in sorted(out.items())) + "\n}\n")
from collections import Counter
size = lambda d: sum(os.path.getsize(f"{LIB}/{d}/{x}") for x in os.listdir(f"{LIB}/{d}")) / 1e6
print(Counter(v["kind"] for v in out.values()), f"sounds {size('sounds'):.2f} MB, voices {size('voices'):.2f} MB, index {os.path.getsize(f'{LIB}/index/sounds.json') / 1e3:.0f} kB")

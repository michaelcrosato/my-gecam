"""pick_voices.py takes_dir judge_dir: chooses one take for every voice and manner, without ears, and writes takes_dir/picks.json and scores.json.
Measures: words understood by a speech recogniser (openai/whisper-small), likeness to the calm voice of the same person (speaker vectors from
pack_voices.mjs vectors), pitch and effort, and how well CLAP finds the manner. judge_dir holds judge.py with the CLAP helper of the sound library."""
import json, os, re, sys, warnings, numpy as np, torch, librosa; warnings.filterwarnings("ignore")
TAKES, JUDGE = sys.argv[1:3]; sys.dont_write_bytecode = True; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), JUDGE]
import judge as J
from voices import V
from transformers import WhisperForConditionalGeneration, WhisperProcessor
torch.set_num_threads(6); dev = "cuda" if torch.cuda.is_available() and torch.cuda.mem_get_info()[0] > 2.8e9 else "cpu"; J.DEV = dev; print("on", dev, flush=True)
wp = WhisperProcessor.from_pretrained("openai/whisper-small"); wm = WhisperForConditionalGeneration.from_pretrained("openai/whisper-small").to(dev).eval()
LIKE = {"calm": "a person talking casually in a home video", "loud": "a person shouting and yelling angrily", "scared": "a terrified person panicking, out of breath", "sad": "a sad person talking quietly, close to tears"}; FAKE = "a robotic text to speech computer voice"
T = J.text_emb(list(LIKE.values()) + [FAKE]).numpy(); K = list(LIKE)
words = lambda t: re.sub(r"[^a-z0-9' ]", " ", t.lower().replace("-", " ")).split()
def wer(a, b):
    a, b = words(a), words(b); d = np.arange(len(b) + 1)
    for i, x in enumerate(a, 1):
        p = d.copy(); d[0] = i
        for j, y in enumerate(b, 1): d[j] = min(p[j] + 1, d[j - 1] + 1, p[j - 1] + (x != y))
    return d[-1] / max(1, len(a))
who = {k: np.array(v) / np.linalg.norm(v) for k, v in json.load(open(f"{TAKES}/vectors.json")).items()}
def measure(name, line):
    x, _ = librosa.load(f"{TAKES}/{name}.wav", sr=16000)
    with torch.no_grad(): ids = wm.generate(wp(x[:16000 * 29], sampling_rate=16000, return_tensors="pt").input_features.to(dev), language="en", task="transcribe", max_new_tokens=120)
    text = wp.batch_decode(ids, skip_special_tokens=True)[0].strip(); e = librosa.feature.rms(y=x, frame_length=640, hop_length=160)[0]; act = e > e.max() * .06
    f0, v, _ = librosa.pyin(x, fmin=60, fmax=650, sr=16000, frame_length=1024, hop_length=160); m = min(len(v), len(act)); f = f0[:m][v[:m] & act[:m]]; S = np.abs(librosa.stft(x, n_fft=1024)) ** 2; fr = librosa.fft_frequencies(sr=16000, n_fft=1024)
    c = T @ np.array(J.audio_emb([J.load(f"{TAKES}/{name}.wav")])[0]); return dict(secs=round(len(x) / 16000, 1), wer=round(float(wer(line, text)), 2), f0=round(float(np.median(f))) if len(f) else 0, tilt=round(float(10 * np.log10(S[(fr > 1000) & (fr < 5000)].sum() / S[(fr > 80) & (fr < 1000)].sum())), 1), clap=[round(float(q), 3) for q in c], text=text)
old = json.load(open(f"{TAKES}/scores.json")) if os.path.exists(f"{TAKES}/scores.json") else {}; picks = {}
for voice, (sex, age, hows) in V.items():
    base = None; picks[voice] = {}
    for how, (_, line) in hows.items():
        best = None
        for t in (1, 2, 3):
            n = f"{voice}.{how}.{t}"
            if not os.path.exists(f"{TAKES}/{n}.wav") or n not in who: continue
            q = old.get(n) or measure(n, line); old[n] = q; c = q["clap"]; like = 1.0 if base is None else float(who[n] @ who[base]); q["like"] = round(like, 2); b = old.get(base) if base else None
            s = -1.6 * min(q["wer"], 1) + 1.2 * (c[K.index(how)] - max(c[i] for i in range(4) if i != K.index(how)) * .5) - .8 * c[4] - (.6 if q["secs"] > 14 or q["secs"] < 2.2 else 0)
            if b: # the same person, and really in that state: higher and sharper when shouting or afraid, lower and duller when sad
                up = np.log2(max(q["f0"], 1) / max(b["f0"], 1)) if q["f0"] else 0; sharp = (q["tilt"] - b["tilt"]) / 6
                s += 1.3 * like + (.35 * np.clip(up, -1, 1.2) + .35 * np.clip(sharp, -1, 1) if how != "sad" else -.3 * np.clip(up, -.6, 1) - .25 * np.clip(sharp, -1, 1))
            q["score"] = round(float(s), 2)
            if best is None or s > best[0]: best = (s, n)
        if best is None: print("no take for", voice, how); continue
        if base is None: base = best[1]
        picks[voice][how] = best[1] + ".wav"; q = old[best[1]]; print(f"{voice:17s} {how:7s} {best[1][-1]}  wer {q['wer']:.2f}  f0 {q['f0']:3d}  tilt {q['tilt']:5.1f}  like {q['like']:.2f}  {q['secs']:4.1f} s{'  | ' + q['text'][:80] if q['wer'] > .15 else ''}", flush=True)
    json.dump(old, open(f"{TAKES}/scores.json", "w")); json.dump(picks, open(f"{TAKES}/picks.json", "w"), indent=1)

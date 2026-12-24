#!/usr/bin/env python3
"""check_phrases.py dir: listens to what bake_phrases.mjs has spoken and writes dir/good.json {line: take}, the best take of every line that can be understood.
A take is good when the recogniser writes down the very words, or finds the wanted words nearly as likely as its own. Needs torch, transformers, soundfile, librosa."""
import json, os, re, sys, warnings; warnings.filterwarnings("ignore")
import librosa, numpy as np, soundfile as sf, torch
from transformers import WhisperForConditionalGeneration, WhisperProcessor
D = sys.argv[1]; L = json.load(open(f"{D}/list.json")); old = json.load(open(f"{D}/scores.json")) if os.path.exists(f"{D}/scores.json") else {}
dev = "cuda" if torch.cuda.is_available() and torch.cuda.mem_get_info()[0] > 4e9 else "cpu"; kind = torch.float16 if dev == "cuda" else torch.float32; torch.set_num_threads(4)
P = WhisperProcessor.from_pretrained("openai/whisper-small"); M = WhisperForConditionalGeneration.from_pretrained("openai/whisper-small", torch_dtype=kind).to(dev).eval()
SAME = [(r"\b10[- ]?4\b", "ten four"), (r"\b11\b", "eleven"), (r"\b1\b", "one"), (r"\b2\b", "two"), (r"\b3\b", "three"), (r"\b(\w+)'re\b", r"\1 are"), (r"\b(it|that|he|she|there|let|what)'s\b", r"\1 s"), (r"\b(it|that|he|she|there|what) is\b", r"\1 s"), (r"\bi'm\b", "i am"), (r"n't\b", " not"), (r"\bmay day\b", "mayday"), (r"\bmed[ie][ck]+\b", "medic"), (r"\bokay\b", "ok"), (r"\balright\b", "all right"), (r"\btake ?off\b", "takeoff"), (r"\bback[- ]?up\b", "backup")]
def norm(t):
    t = t.lower().replace("’", "'")
    for a, b in SAME: t = re.sub(a, b, t)
    return " ".join(re.sub(r"[^a-z0-9 ]", " ", t).split())
def score(x, text):
    """What it hears, and how likely the wanted words are to it, as the average logarithm per piece of a word."""
    f = P(x, sampling_rate=16000, return_tensors="pt").input_features.to(dev, kind)
    with torch.no_grad():
        e = M.model.encoder(f); g = M.generate(encoder_outputs=e, language="en", task="transcribe", max_new_tokens=40); heard = P.batch_decode(g, skip_special_tokens=True)[0].strip()
        head = P.tokenizer.convert_tokens_to_ids(["<|startoftranscript|>", "<|en|>", "<|transcribe|>", "<|notimestamps|>"]); best = -9.0
        for t in {text, text.rstrip(".!?") + ".", text.rstrip(".!?") + "!", heard if norm(heard) == norm(text) else text}:
            w = P.tokenizer(" " + t, add_special_tokens=False).input_ids; ids = torch.tensor([head + w], device=dev); p = M(encoder_outputs=e, decoder_input_ids=ids).logits[0].float().log_softmax(-1); best = max(best, float(np.mean([p[len(head) - 1 + i, k].item() for i, k in enumerate(w)])))
    return heard, best
for f in sorted(os.listdir(D)):
    if not f.endswith(".wav") or f in old: continue
    key, take = f[:-4].rsplit(".", 1)
    if key not in L: continue
    x, sr = sf.read(f"{D}/{f}", dtype="float32"); y = librosa.resample(x, orig_sr=sr, target_sr=16000); heard, s = score(y, L[key]["text"]); old[f] = {"heard": heard, "score": round(s, 3), "same": norm(heard) == norm(L[key]["text"]), "seconds": round(len(x) / sr, 2)}
json.dump(old, open(f"{D}/scores.json", "w"), indent=1); good, bad = {}, []
for key, l in L.items():
    t = [(v["score"] + (1 if v["same"] else 0), f[:-4].rsplit(".", 1)[1], v) for f, v in old.items() if f.startswith(key + ".")]
    if not t: continue
    s, take, v = max(t, key=lambda q: q[0])
    if v["same"] and v["score"] > -0.9 or v["score"] > -0.3: good[key] = take
    else: bad.append(f'{l["voice"]}.{l["how"]:7s} "{l["text"]}" heard as "{v["heard"]}" ({v["score"]})')
json.dump(good, open(f"{D}/good.json", "w"), indent=1); print(f"{len(good)} good, {len(bad)} not yet, {len(L) - len(good) - len(bad)} not spoken"); print("\n".join(bad))

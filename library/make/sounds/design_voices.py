"""design_voices.py out_dir [names]: speech for every voice and manner in voices.py, several takes each, with Qwen3-TTS VoiceDesign (Apache-2.0).
Needs a graphics card with 5.5 GB free and: pip install qwen-tts soundfile. pick_voices.py chooses among the takes afterwards."""
import os, sys, time, json, torch, soundfile as sf
sys.dont_write_bytecode = True; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from voices import V
out = sys.argv[1]; names = sys.argv[2:] or list(V); os.makedirs(out, exist_ok=True); BATCH = int(os.environ.get("BATCH", "6"))
jobs = [(f"{n}.{m}.{t}", how, line) for t in range(1, 4) for n in names for m, (how, line) in V[n][2].items() if not (m == "calm" and t == 3)]
jobs = [j for j in jobs if not os.path.exists(f"{out}/{j[0]}.wav")]; print(len(jobs), "takes to make", flush=True)
while jobs and torch.cuda.mem_get_info()[0] < 5.2e9: print("waiting for the graphics card", flush=True); time.sleep(20)
from huggingface_hub import snapshot_download
from qwen_tts import Qwen3TTSModel
m = Qwen3TTSModel.from_pretrained(snapshot_download("Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign"), device_map="cuda:0", dtype=torch.bfloat16)
while jobs:
    b = jobs[:BATCH]; t0 = time.time(); torch.manual_seed(int(b[0][0][-1]) * 101 + len(b[0][0]))
    try: w, sr = m.generate_voice_design(text=[x[2] for x in b], language=["English"] * len(b), instruct=[x[1] for x in b], max_new_tokens=260)
    except RuntimeError as e: # somebody else needs the card
        torch.cuda.empty_cache(); BATCH = max(1, BATCH // 2); print("card is full, batch now", BATCH, str(e)[:80], flush=True); time.sleep(8); continue
    for (n, _, _), x in zip(b, w): sf.write(f"{out}/{n}.wav", x, sr)
    jobs = jobs[len(b):]; s = sum(len(x) for x in w) / sr; print(f"{len(jobs)} left, {s:.0f} s of speech in {time.time() - t0:.0f} s", flush=True)

"""make_music.py out_dir: period music for the library, composed by ACE-Step 1.5 (MIT; trained on licensed, royalty-free and synthetic music) from the
descriptions below. Four takes each; CLAP (judge.py in judge_dir) picks the one that fits its description best and sounds least like something else.
Loops are cut on the beat where the music repeats itself most exactly. Needs: pip install diffusers transformers torch librosa soundfile."""
import json, os, sys, time, numpy as np, torch, soundfile as sf, librosa
OUT, JUDGE = sys.argv[1:3]; sys.path.insert(0, JUDGE); os.makedirs(OUT, exist_ok=True)
# id: (seconds, loop, prompt, what CLAP should hear, about, tags)
M = {
 "music_tension": (50, True, "dark ambient tension underscore, very low sustained strings, detuned analog synth drone, slow distant pulse, no melody, no drums, uneasy, horror documentary 1994, instrumental", "dark ambient horror tension music with low drones", "Tension bed: low strings and a drone that never resolves; horror, stakeouts, waiting", "horror suspense drone dark investigation"),
 "music_newsroom": (20, False, "An urgent orchestral opening theme for the evening news with a bold brass fanfare, trumpets, trombones, timpani and racing strings", "a dramatic brass fanfare, television news theme", "Opening of the evening news: urgent strings, horns and an organ-like synthesiser", "news television intro broadcast sting 80s"),
 "music_race_video": (50, True, "An energetic 1980s hard rock instrumental with a soaring distorted electric guitar solo, heavy power chords, big gated drums and driving bass", "hard rock with distorted electric guitar and drums", "Race video of 1989: instrumental rock with electric guitar and drums", "racing rock guitar action sport 80s highlights"),
 "music_small_town": (50, True, "twangy baritone electric guitar, tremolo guitar, slow, dreamy synth strings, brushed drums, melancholic, 1990 television drama soundtrack, reverb, instrumental", "slow twangy electric guitar with reverb, dreamy", "Small-town theme around 1990: slow guitar with much echo over warm strings, sweet and not quite right", "drama mystery television town melancholic 90s"),
 "music_war_report": (45, True, "military snare drum march, trombones, french horns, low strings, solemn, slow, war documentary soundtrack, 1991, instrumental", "military snare drum and brass, solemn march", "Wartime report: muffled snare drum, low brass, grave strings", "war military documentary march solemn"),
 "music_training_video": (40, True, "1988 corporate training video background music, bright FM synthesizer, electric piano, drum machine, slap bass, cheerful optimistic, 112 bpm, instrumental", "cheerful 1980s corporate synth pop instrumental", "Training video of 1988: cheerful FM synthesiser and drum machine; shops, offices, how-to tapes", "corporate vhs synth cheerful 80s instruction mall"),
 "music_nature_film": (45, True, "1984 nature documentary score, soft analog synth pads, gentle flute, harp, slow, wide, wondering, instrumental", "gentle documentary music with flute and synth pads", "Nature film of the 1980s: soft synthesiser, flute, harp, wide open country", "documentary nature calm landscape wildlife 80s"),
 "music_night_drive": (50, True, "1993 Japanese night expressway, instrumental city synth funk, electric piano chords, slap bass, drum machine, saxophone synth lead, neon, 118 bpm", "instrumental synth funk with slap bass and electric piano", "Night drive through Tokyo, 1993: electric piano, slap bass, drum machine", "city pop driving neon tokyo synth 90s"),
}
# some descriptions are harder to hit than others
TAKES = {"music_newsroom": 16, "music_race_video": 16, "music_small_town": 14, "music_war_report": 14}
def make():
    todo = [(k, t) for k in M for t in range(TAKES.get(k, 4)) if not os.path.exists(f"{OUT}/{k}.{t}.wav")]
    if not todo: return
    while torch.cuda.mem_get_info()[0] < 7.2e9: print("waiting for the graphics card", flush=True); time.sleep(15)
    from diffusers import AceStepPipeline
    p = AceStepPipeline.from_pretrained("Runware/acestep-v15-turbo-diffusers", torch_dtype=torch.bfloat16); p.enable_model_cpu_offload(); p.vae.enable_tiling()
    for k, t in todo:
        s, _, prompt, *_ = M[k]; a = time.time(); r = p(prompt=prompt, lyrics="[Instrumental]", audio_duration=float(s), generator=torch.Generator("cpu").manual_seed(100 + t)); sf.write(f"{OUT}/{k}.{t}.wav", r.audios[0].T.cpu().float().numpy(), 48000); print(k, t, f"{time.time() - a:.1f} s", flush=True)
    del p; torch.cuda.empty_cache()
def loop(x, sr):
    """Two moments at least 24 s apart after which the music goes on most alike, lined up to the sample: cut there with a short cross-fade."""
    H = 1024; C = librosa.feature.chroma_cqt(y=x, sr=sr, hop_length=H); E = np.log10(librosa.feature.melspectrogram(y=x, sr=sr, hop_length=H, n_mels=48) + 1e-6); E = (E - E.mean()) / E.std(); D = np.maximum(0, np.diff(E, axis=1, prepend=E[:, :1])); n = min(C.shape[1], E.shape[1]); F = np.vstack([C[:, :n] / (np.linalg.norm(C[:, :n], axis=0) + 1e-6), E[:, :n] * .3, D[:, :n] * .5]); W = int(2.2 * sr / H); best = (1e9, 0, 0)
    for u in range(int(.4 * sr / H), int(n * .4), 6):
        a = F[:, u:u + W]
        for v in range(u + int(24 * sr / H), n - W - 4):
            d = float(np.sqrt(((a - F[:, v:v + W]) ** 2).mean())) - (v - u) * H / sr * .0015
            if d < best[0]: best = (d, u, v)
    d, u, v = best; i, j = u * H, v * H; L = int(.6 * sr); a = x[i:i + L]; M = int(.035 * sr); c = [float((a * x[j + k:j + k + L]).sum()) for k in range(-M, M, 4)]; j += -M + 4 * int(np.argmax(c)); c = [float((a * x[j + k:j + k + L]).sum()) for k in range(-6, 7)]; j += int(np.argmax(c)) - 6
    like = float((a * x[j:j + L]).sum() / np.sqrt((a * a).sum() * (x[j:j + L] ** 2).sum() + 1e-9)); X = int((.06 if like > .5 else .35) * sr); R = int(.1 * sr); f = np.linspace(0, 1, X); y = x[i:j].copy(); y[:X] = y[:X] * np.sin(f * np.pi / 2) + x[j:j + X] * np.cos(f * np.pi / 2) if like < .5 else y[:X] * f + x[j:j + X] * (1 - f)
    return np.concatenate([y[-R:], y, y[:R]]), R / sr, (j - i) / sr, like
def pick():
    import judge as J; J.DEV = "cuda" if torch.cuda.mem_get_info()[0] > 2.5e9 else "cpu"; bad = ["a person singing", "a noisy broken recording", "modern electronic dance music", "a video game chiptune"]; out = []
    for k, (s, looped, _, like, about, tags) in M.items():
        T = J.text_emb([like] + bad).numpy(); best = None
        for t in range(TAKES.get(k, 4)):
            x = J.load(f"{OUT}/{k}.{t}.wav"); c = T @ np.array(J.audio_emb(J.windows(x))).mean(0); v = float(c[0] - .6 * max(c[1:])); print(f"{k} {t} fits {c[0]:.2f} other {max(c[1:]):.2f}", flush=True)
            if best is None or v > best[0]: best = (v, t, x)
        _, t, x = best; x = np.trim_zeros(x); sr = 48000
        if looped: y, a, L, d = loop(x, sr); lp = [round(a, 5), round(a + L, 5)]; print(f"   take {t}, loop of {L:.1f} s, waves alike {d:.2f}")
        else:
            e = np.abs(x); n = int(12.5 * sr); y = x[:n].copy(); y[-int(1.8 * sr):] *= np.linspace(1, 0, int(1.8 * sr)) ** 1.5; lp = None; print(f"   take {t}, {len(y) / sr:.1f} s")
        p = J.ast(J.windows(y.astype(np.float32))).numpy().reshape(-1, 527).max(0); lab = J.models()["a"].config.id2label; top = np.argsort(-p)[:4]; sung = max(p[q] for q in lab if lab[q] in ("Singing", "Vocal music", "Speech", "Rapping")); print("   heard as", ", ".join(f"{lab[q]} {p[q]:.2f}" for q in top), f"| voices {sung:.2f}", flush=True)
        rms = float(np.sqrt((y ** 2).mean())); y = y * .12 / rms; pk = np.abs(y).max(); y = np.tanh(y / .9) * .9 if pk > .9 else y; rms = float(np.sqrt((y ** 2).mean())); sf.write(f"{OUT}/{k}.wav", y, sr)
        out.append(dict(id=k, file=f"{k}.wav", pa=float(f"{2e-5 * 10 ** (72 / 20) / rms:.4g}"), loop=lp, about=f"{about}; {'loops after ' + str(round(L)) + ' s' if looped else str(round(len(y) / sr)) + ' s'}", tags=tags.split(), licence="CC0-1.0", author="composed for this library with ACE-Step 1.5", source="library/make/sounds/make_music.py"))
    json.dump(out, open(f"{OUT}/music.json", "w"), indent=1)
make(); pick()

"""The spoken lines, one after the other in one file, and what the page has to know about each.
   python3 tools/voices/pack.py FOLDER     FOLDER: lines.json and what say.mjs made of it, id.f32 (24 kHz, one channel)  ->  data/voice.mp3, data/voice.json { id: [start, seconds, mouth] }
   mouth: how far the mouth is open, thirty times a second, one digit each: loudness where vowels are (250 to 1,100 Hz)."""
import json, subprocess, sys
from pathlib import Path
import numpy as np
from scipy.signal import butter, sosfiltfilt
SRC, OUT, RATE, LOW = Path(sys.argv[1]), Path(__file__).resolve().parents[2] / 'data', 24000, 0.85
def ff(x, chain):
    return np.frombuffer(subprocess.run(['ffmpeg', '-loglevel', 'error', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-af', chain, '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-'], input=x.astype('<f4').tobytes(), capture_output=True, check=True).stdout, '<f4')
at, parts, book = 0.0, [], {}
for name in json.loads((SRC / 'lines.json').read_text()):
    x = np.fromfile(SRC / f'{name}.f32', '<f4')
    if name.startswith('a_'):  # he asked not to be recognised, so television has lowered his voice
        x = ff(x, f'asetrate={int(RATE * LOW)},aresample={RATE},atempo={1 / LOW:.4f}')
    e = np.sqrt(np.convolve(x * x, np.ones(480) / 480, 'same'))
    loud = np.where(e > 0.02 * e.max() + 0.0008)[0]
    x = x[max(0, loud[0] - 1200):loud[-1] + 3000].copy()
    x[:240] *= np.linspace(0, 1, 240); x[-1200:] *= np.linspace(1, 0, 1200)
    talk = np.sqrt(np.convolve(x * x, np.ones(480) / 480, 'same')); talk = talk[talk > 0.1 * talk.max()]
    x *= min(0.115 / np.sqrt((talk ** 2).mean()), 0.89 / np.abs(x).max())
    k = LOW if name.startswith('a_') else 1
    v = sosfiltfilt(butter(2, [250 * k, 1100 * k], 'band', fs=RATE, output='sos'), x)
    m = np.sqrt(np.convolve(v * v, np.hanning(1100) / np.hanning(1100).sum(), 'same'))[::RATE // 30]
    m = np.clip((m / np.percentile(m, 96) - 0.10) / 0.90, 0, 1) ** 0.8
    book[name] = [round(at, 3), round(len(x) / RATE, 3), ''.join(str(int(round(d * 9))) for d in m)]
    parts += [x, np.zeros(int(RATE * 0.12), 'f4')]; at += len(x) / RATE + int(RATE * 0.12) / RATE
pcm = np.concatenate(parts).astype('<f4')
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '56k', str(OUT / 'voice.mp3')], input=pcm.tobytes(), check=True)
(OUT / 'voice.json').write_text(json.dumps(book))
print(f'{len(book)} lines, {at:.1f} s, {(OUT / "voice.mp3").stat().st_size / 1e3:.0f} KB')

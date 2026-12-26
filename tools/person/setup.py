"""Gets everything the person maker needs, once:   python tools/person/setup.py
About 1.4 GB of networks and 1 GB of Python packages, into .cache/person/ (or the folder in GECAM_PERSON), which git ignores. Safe to run again: it only
fetches what is missing and goes on where it stopped. No account, no graphics card. Games never need any of it.

What is used, and under which licence (each checked at its source, December 2026):
  the bodies          Microsoft Rocketbox, from this library                                    MIT
  normals, mattes     DAViD multi-task network, Microsoft; trained on Microsoft's own           MIT
                      computer-made people (SynthHuman)
  places of a face    MediaPipe face landmarker, Google                                         Apache 2.0
  Python packages     numpy, scipy, numba, torch (BSD), pillow (MIT-CMU), OpenCV, LiteRT        see each
                      (Apache 2.0), onnxruntime (MIT)
The photographs come from the image model of Codex, or from any other image generator."""
import hashlib
import http.client
import os
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HOME = Path(os.environ.get('GECAM_PERSON', ROOT / '.cache' / 'person'))
PYTHON = '3.12'
PACKAGES = ['numpy==2.2.6', 'scipy==1.15.3', 'pillow==12.0.0', 'opencv-python-headless==4.12.0.88', 'numba==0.62.1', 'onnxruntime==1.23.2', 'ai-edge-litert==2.1.0']
TORCH = ['torch==2.7.1', '--index-url', 'https://download.pytorch.org/whl/cpu']
FILES = {
    'weights/multi.onnx': ('https://facesyntheticspubwedata.z6.web.core.windows.net/iccv-2025/models/multi-task-model-vitl16_384.onnx',
                           'cf993e33ac7d6acac642c59b1512bdf97cd576975e93fe5c9697f3425023b6c1'),
    'weights/face/face_landmarker.task': ('https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
                                          '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff'),
}
WAITS = (3, 10, 30, 90)  # seconds before the next try, as long as nothing more arrives


def python():
    return HOME / '.venv' / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')


def mark(file):
    h = hashlib.sha256()
    with open(file, 'rb') as f:
        for b in iter(lambda: f.read(1 << 22), b''):
            h.update(b)
    return h.hexdigest()


def fetch(url, to, want, waits=WAITS):
    """one file, in as many pieces as the connection breaks it into"""
    to.parent.mkdir(parents=True, exist_ok=True)
    part = to.with_name(to.name + '.part')
    size = lambda: part.stat().st_size if part.exists() else 0
    for whole in (False, True):  # if pieces do not fit together: once more from the beginning
        fails, best = 0, size()
        pieced = best > 0
        while True:
            have, why, done = size(), 'the connection broke off', False
            ask = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0', **({'Range': f'bytes={have}-'} if have else {})})
            try:
                with urllib.request.urlopen(ask, timeout=60) as r, open(part, 'ab' if have and r.status == 206 else 'wb') as f:
                    if r.status != 206:
                        have = 0
                    long = r.headers.get('Content-Length')
                    shutil.copyfileobj(r, f, 1 << 22)
                done = long is None or size() - have >= int(long)  # a connection that ends early ends without a word
            except urllib.error.HTTPError as e:
                why, done = e, e.code == 416 and have > 0  # there is nothing behind what we have: it was all there
            except (OSError, http.client.HTTPException) as e:
                why = e
            if done:
                break
            fails, best, pieced = 0 if size() > best else fails + 1, max(best, size()), True
            if fails > len(waits):
                raise SystemExit(f'{url}\n  could not be fetched: {why}\n  Fix: check the connection and run this again; it goes on where it stopped ({size() / 1e6:.0f} MB are there).')
            time.sleep(waits[max(fails, 1) - 1])
        got = mark(part)
        if not want or got == want:
            part.replace(to)
            return
        part.unlink()
        if not pieced:
            break
        print('  the pieces do not fit together; once more from the beginning', flush=True)
    raise SystemExit(f'{url}\n  is not the file it was when this was written (sha256 {got}).\n  Fix: look at what has changed there before you trust it.')


def missing():
    """what is not there yet, as plain sentences"""
    out = []
    if not python().exists():
        out.append('the Python packages')
    out += [f'the network {n}' for n in FILES if not (HOME / n).exists()]
    return out


def make_python(uv):
    """a Python of its own that can be given packages; one that a former try left half made is put aside"""
    if python().exists() and (uv or subprocess.run([str(python()), '-m', 'pip', '--version'], capture_output=True).returncode == 0):
        return
    folder = HOME / '.venv'
    if uv:
        make = [uv, 'venv', '-q', '--python', PYTHON, str(folder)]
    elif (3, 10) <= sys.version_info[:2] <= (3, 13):
        make = [sys.executable, '-m', 'venv', str(folder)]
    else:
        raise SystemExit(f'This needs Python 3.10 to 3.13, and this one is {sys.version.split()[0]}.\n  Fix: install uv (https://docs.astral.sh/uv/), it brings the right one along.')
    if folder.exists():
        folder.rename(next(f for f in (HOME / f'.venv-old{k}' for k in range(1, 1000)) if not f.exists()))
    if subprocess.run(make).returncode:
        raise SystemExit('A Python for the maker could not be made (see above).\n  Fix: install what is missing (Debian and Ubuntu: sudo apt install python3-venv), or uv (https://docs.astral.sh/uv/), and run this again.')


def main():
    HOME.mkdir(parents=True, exist_ok=True)
    uv = shutil.which('uv')
    print('Python packages (about 1 GB, once) ...', flush=True)
    make_python(uv)
    pip = [uv, 'pip', 'install', '-q', '--python', str(python())] if uv else [str(python()), '-m', 'pip', 'install', '-q']
    for these in (TORCH, PACKAGES):
        if subprocess.run([*pip, *these]).returncode:
            raise SystemExit(f'{", ".join(p for p in these if "==" in p)} could not be installed (see above).\n  Fix: check the connection and run this again.')
    for name, (url, want) in FILES.items():
        if not (HOME / name).exists():
            print(f'{name} ...', flush=True)
            fetch(url, HOME / name, want)
    print('Everything is there.')
    if not shutil.which('node'):
        print('Node is missing: it unpacks the library (./setup in the folder of the engine brings it).')
    if not shutil.which('codex'):
        print('Codex is not installed. It takes the photographs; without it `person.py` says which pictures to make with another image generator.')
    print('Now, for example:  python tools/person/person.py "a stout man of 55, a trucker, in a quilted waistcoat" --id trucker_joe')


if __name__ == '__main__':
    main()

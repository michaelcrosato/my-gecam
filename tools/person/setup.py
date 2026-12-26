"""Gets everything the person maker needs, once:   python tools/person/setup.py
About 1.4 GB of networks and 1 GB of Python packages, into .cache/person/ (or the folder in GECAM_PERSON), which git ignores. Safe to run again: it only
fetches what is missing. No account, no graphics card. Games never need any of it.

What is used, and under which licence (each checked at its source, December 2026):
  the bodies          Microsoft Rocketbox, from this library                                    MIT
  normals, mattes     DAViD multi-task network, Microsoft; trained on Microsoft's own           MIT
                      computer-made people (SynthHuman)
  places of a face    MediaPipe face landmarker, Google                                         Apache 2.0
  Python packages     numpy, scipy, numba, torch (BSD), pillow (MIT-CMU), OpenCV, LiteRT        see each
                      (Apache 2.0), onnxruntime (MIT)
The photographs come from the image model of Codex, or from any other image generator."""
import hashlib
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


def python():
    return HOME / '.venv' / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')


def fetch(url, to, want):
    to.parent.mkdir(parents=True, exist_ok=True)
    part = to.with_name(to.name + '.part')
    for wait in (3, 10, 30, 90, 0):
        have = part.stat().st_size if part.exists() else 0
        ask = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0', **({'Range': f'bytes={have}-'} if have else {})})
        try:
            with urllib.request.urlopen(ask, timeout=60) as r, open(part, 'ab' if have and r.status == 206 else 'wb') as f:
                shutil.copyfileobj(r, f, 1 << 22)
            break
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            if not wait:
                raise SystemExit(f'{url}\n  could not be fetched: {e}\n  Fix: check the connection and run this again; it goes on where it stopped.')
            time.sleep(wait)
    h = hashlib.sha256()
    with open(part, 'rb') as f:
        for b in iter(lambda: f.read(1 << 22), b''):
            h.update(b)
    if want and h.hexdigest() != want:
        part.unlink()
        raise SystemExit(f'{url}\n  is not the file it was when this was written (sha256 {h.hexdigest()}).\n  Fix: look at what has changed there before you trust it.')
    part.rename(to)


def missing():
    """what is not there yet, as plain sentences"""
    out = []
    if not python().exists():
        out.append('the Python packages')
    out += [f'the network {n}' for n in FILES if not (HOME / n).exists()]
    return out


def main():
    HOME.mkdir(parents=True, exist_ok=True)
    uv = shutil.which('uv')
    if not python().exists():
        print('Python packages (about 1 GB) ...', flush=True)
        if uv:
            subprocess.check_call([uv, 'venv', '-q', '--python', PYTHON, str(HOME / '.venv')])
        elif (3, 10) <= sys.version_info[:2] <= (3, 13):
            subprocess.check_call([sys.executable, '-m', 'venv', str(HOME / '.venv')])
        else:
            raise SystemExit(f'This needs Python 3.10 to 3.13, and this one is {sys.version.split()[0]}.\n  Fix: install uv (https://docs.astral.sh/uv/), it brings the right one along.')
    pip = [uv, 'pip', 'install', '-q', '--python', str(python())] if uv else [str(python()), '-m', 'pip', 'install', '-q']
    subprocess.check_call([*pip, *TORCH])
    subprocess.check_call([*pip, *PACKAGES])
    for name, (url, want) in FILES.items():
        if not (HOME / name).exists():
            print(f'{name} ...', flush=True)
            fetch(url, HOME / name, want)
    print('Everything is there.')
    if not shutil.which('node'):
        print('Node is missing: it unpacks the library (./setup in the folder of the engine brings it).')
    if not shutil.which('codex'):
        print('Codex is not installed. It takes the photographs; without it `person.py` says which pictures to make with another image generator.')
    print('Now, for example:  python tools/person/person.py "a stout trucker of 55 in a quilted waistcoat" --id trucker_joe')


if __name__ == '__main__':
    main()

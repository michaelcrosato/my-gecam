"""Installs what person.py needs, once:   python setup.py
Makes .venv/ and weights/ beside this file (about 9 GB to download, 11 GB on disk). Safe to run again: it only fetches what is missing.
To keep the weights somewhere else, set PEOPLE_WEIGHTS to that folder, for this script and for person.py.

Never commit weights/ or .venv/: the weights hold parts of the SMPL-X body model, which may not be passed on."""
import os, shutil, subprocess, sys, time, urllib.error, urllib.request, venv
from pathlib import Path

HERE = Path(__file__).resolve().parent
WEIGHTS = Path(os.environ.get('PEOPLE_WEIGHTS', HERE / 'weights'))
HF = 'https://huggingface.co'
LHM_CODE, LHM_COMMIT = 'https://github.com/aigc3d/LHM', '4f88aaeb3629249fbbddb4d0784a06962d9e1338'
FILES = {
    'lhm/config.json': HF + '/3DAIGC/LHM-500M-HF/resolve/main/config.json',
    'lhm/model.safetensors': HF + '/3DAIGC/LHM-500M-HF/resolve/main/model.safetensors',  # 3.9 GB
    'sapiens_1b.pt2': HF + '/facebook/sapiens-pretrain-1b-torchscript/resolve/main/sapiens_1b_epoch_173_torchscript.pt2',  # 4.7 GB
}
# the 40,000 starting points are half a megabyte inside an 18.8 GB archive, so only they are read out of it
ARCHIVE, POINTS = HF + '/3DAIGC/LHM/resolve/main/LHM_prior_model.tar', 'dense_sample_points/1_40000.ply'


def ask(url, span=None):
    for wait in (5, 20, 60, 180, 0):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers={'Range': 'bytes=' + span} if span else {}), timeout=60)
        except urllib.error.HTTPError as e:
            if e.code not in (429, 503) or not wait:
                raise
            print(f'the server asks to slow down, waiting {wait} s', flush=True)
            time.sleep(wait)


def fetch(url, to):
    part = to.with_name(to.name + '.part')
    have = part.stat().st_size if part.exists() else 0
    with ask(url, f'{have}-' if have else None) as r, open(part, 'ab' if have and r.status == 206 else 'wb') as f:
        shutil.copyfileobj(r, f, 1 << 22)
    part.rename(to)


def from_archive(url, name):
    with ask(url, '0-0') as r:
        url = r.geturl()  # ask Hugging Face once, then only its storage

    def piece(start, size):
        with ask(url, f'{start}-{start + size - 1}') as f:
            return f.read()

    at = 0
    while True:
        head = piece(at, 512)
        if not head.strip(b'\0'):
            raise SystemExit(f'{name} is not in {url} any more')
        size = int(head[124:136].strip(b'\0 ') or b'0', 8)
        if head[:100].rstrip(b'\0').decode().endswith(name):
            return piece(at + 512, size)
        at += 512 + (size + 511) // 512 * 512


def main():
    python = HERE / '.venv' / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')
    if not python.exists():
        venv.create(HERE / '.venv', with_pip=True)
    # torch 2.7.1 on purpose: newer ones (2.16 for sure) can no longer open the Sapiens file
    wheels = 'https://download.pytorch.org/whl/' + ('cu128' if shutil.which('nvidia-smi') else 'cpu')
    pip = [python, '-m', 'pip', 'install', '-q']
    subprocess.check_call([*pip, 'torch==2.7.1', 'torchvision==0.22.1', '--index-url', wheels])
    subprocess.check_call([*pip, 'numpy', 'scipy', 'pillow', 'opencv-python-headless', 'safetensors', 'diffusers', 'transformers', 'accelerate'])
    (WEIGHTS / 'lhm').mkdir(parents=True, exist_ok=True)
    if not (WEIGHTS / 'LHM-code').exists():
        subprocess.check_call(['git', 'clone', '-q', LHM_CODE, WEIGHTS / 'LHM-code'])
        subprocess.check_call(['git', '-C', WEIGHTS / 'LHM-code', 'checkout', '-q', LHM_COMMIT])
    for name, url in FILES.items():
        if not (WEIGHTS / name).exists():
            print('downloading', name, flush=True)
            fetch(url, WEIGHTS / name)
    if not (WEIGHTS / 'points.ply').exists():
        (WEIGHTS / 'points.ply').write_bytes(from_archive(ARCHIVE, POINTS))
    print(f'ready:  {python.relative_to(Path.cwd()) if python.is_relative_to(Path.cwd()) else python} person.py all example/man.jpg man')


if __name__ == '__main__':
    sys.exit(main())

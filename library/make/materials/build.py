"""Builds library/materials and library/index/materials.json (maintainers only; needs numpy, Pillow 11.3+ and scipy).
   python3 build.py <folder of the texture survey: NAME_c.avif, NAME_n.avif, materials.json> <folder of raw sheets from sheets.mjs>
Survey files hold colour, and normal x, normal y, roughness in one picture; the engine wants a plain normal map and a roughness map."""
import json, sys, pathlib, numpy as np
from PIL import Image
HERE = pathlib.Path(__file__).parent; LIB = pathlib.Path(sys.argv[3]) if len(sys.argv) > 3 else HERE.parent.parent; OUT = LIB / 'materials'; OUT.mkdir(exist_ok=True)
SURVEY = pathlib.Path(sys.argv[1]); RAW = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else None
CREDIT = {m['slug']: m for m in json.loads((SURVEY.parent / 'materials.json').read_text())}
index = {}
def save(im, name, q, sub='4:2:0'): im.save(OUT / name, quality=q, speed=5, subsampling=sub); return name
def entry(id, about, tags, files, data, licence='CC0-1.0', author='made for this library with an image model', source='library/make/materials/sheets.json', kind='material'):
    files = {k: 'materials/' + v for k, v in files.items()}
    index[id] = dict(kind=kind, about=about, tags=tags, files=files, data=data, bytes=sum((LIB / f).stat().st_size for f in files.values()), licence=licence, author=author, source=source)
def normal_files(id, nx, ny, rough, qn=40):
    x, y = nx * 2 - 1, ny * 2 - 1; z = np.sqrt(np.clip(1 - x * x - y * y, 0, 1)); n = np.stack([nx, ny, z * .5 + .5], 2)
    save(Image.fromarray((n * 255 + .5).astype(np.uint8)), id + '.n.avif', qn, '4:4:4')
    r = Image.fromarray((np.clip(rough, 0, 1) * 255 + .5).astype(np.uint8)); r = r.resize((r.width // 2, r.height // 2), Image.BOX); save(Image.merge('RGB', [r, r, r]), id + '.r.avif', 40)
    return {'normal': id + '.n.avif', 'orm': id + '.r.avif'}
for line in (HERE / 'materials.txt').read_text().splitlines():
    if not line.strip() or line.startswith('#'): continue
    id, src, metres, surface, tags, about = [s.strip() for s in line.split(' | ')]; m = CREDIT[src]
    done = {'normal': f'{id}.n.avif', 'orm': f'{id}.r.avif'}
    if not all((OUT / f).exists() for f in [f'{id}.c.avif', *done.values()]): (OUT / f'{id}.c.avif').write_bytes((SURVEY / f'{src}_c.avif').read_bytes()); n = np.asarray(Image.open(SURVEY / f'{src}_n.avif').convert('RGB'), np.float32) / 255; normal_files(id, n[..., 0], n[..., 1], n[..., 2])
    entry(id, f'{about} (one repeat is {float(metres):g} m)', tags.split(), {'color': f'{id}.c.avif', **done}, dict(metres=float(metres), surface=surface), m['license'], m['author'], m['source'])
own = HERE / 'own.py'
if RAW and own.exists(): exec(compile(own.read_text(), str(own), 'exec'))
for f in (LIB / 'index').glob('*.json'):
    if f.name == 'materials.json': continue
    for k in json.loads(f.read_text()):
        if k in index: print(f'left out "{k}": {f.name} has it already'); del index[k]
old = LIB / 'index' / 'materials.json'  # pictures drawn by other scripts (library/make/models/own/textures.py) stay
if old.exists(): index.update({k: v for k, v in json.loads(old.read_text()).items() if k not in index and 'make/models/' in v['source']})
old.write_text(json.dumps(index, indent=1) + '\n')
import subprocess; subprocess.run([sys.executable, str(pathlib.Path(__file__).parent / 'lawn.py'), str(LIB), str(LIB / 'nature/plants/leaf_atlas.avif')], check=True)
print(len(index), 'materials', round(sum(i['bytes'] for i in index.values()) / 1e6, 2), 'MB')

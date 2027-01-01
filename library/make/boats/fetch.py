# Fetches the photographed surfaces from which the boats are painted: Poly Haven, all CC0 (https://polyhaven.com/license). Python's standard library only.
#   python fetch.py <folder>      -> <folder>/<name>.diff.jpg, .rough.jpg, .disp.png (2k), about 200 MB
import json, os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
NAMES = 'weathered_planks wood_planks_grey worn_planks wood_floor_deck weathered_peeling_timber wood_peeling_paint_weathered distressed_painted_planks blue_painted_planks green_rough_planks raw_plank_wall rough_wood wood_table_worn rusty_metal rusty_metal_02 rusty_metal_03 rusty_metal_04 rusty_metal_05 rust_coarse_01 rusty_painted_metal green_metal_rust rusty_metal_sheet rough_linen hessian_230 peeling_painted_wall concrete_floor_worn_001 castle_wall_slates'.split()
H = {'User-Agent': 'asset-fetch/1.0'}; get = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers=H), timeout=300).read()
def one(n):
    try: f = json.loads(get(f'https://api.polyhaven.com/files/{n}'))
    except Exception as e: return f'{n}: {e}'
    for kind, name, ext in (('Diffuse', 'diff', 'jpg'), ('Rough', 'rough', 'jpg'), ('Displacement', 'disp', 'png')):
        out = os.path.join(sys.argv[1], f'{n}.{name}.{ext}')
        if os.path.exists(out) or kind not in f: continue
        open(out, 'wb').write(get(f[kind]['2k'][ext]['url']))
    return n
if __name__ == '__main__':
    os.makedirs(sys.argv[1], exist_ok=True)
    with ThreadPoolExecutor(6) as ex: print('\n'.join(ex.map(one, NAMES)))

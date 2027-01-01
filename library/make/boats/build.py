# Makes a boat from nothing: shape, layout of its pictures, shadows (Blender), paint, files for the library.
#   BOAT_PHOTOS=<folder of fetch.py> python build.py fishing <work folder> [--size 2048] [--only look,look] [--no-shade] [--no-paint] [--ss 2]
# leaves raw.glb (with places on the pictures), a.color.png, a.normal.png, a.orm.png (b.* for the second sheet) in the work folder; pack.mjs turns them into library/boats and the index.
import importlib, json, os, pickle, subprocess, sys, time
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); a = sys.argv[1:]; opt = lambda n, d: a[a.index('--' + n) + 1] if '--' + n in a else d; name, work = a[0], a[1]; os.makedirs(work, exist_ok=True); size = int(opt('size', 2048)); t0 = time.time(); say = lambda *x: print(f'{time.time() - t0:6.1f} s', *x, flush=True)
import kit
M = importlib.import_module(name); M.build(); m = M.m; say(m.tris(), 'triangles,', len(m.charts), 'charts', {n: m.tris(n) for n in dict.fromkeys(c.node for c in m.charts)})
Ls = kit.pack(m, size, sheets=[s for s in ('a', 'b', 'c') if any(c.sheet == s for c in m.charts)], pad=getattr(M, 'PAD', 3)); say('laid out:', {s: f'{L.scale:.0f} points a metre, {len(L.items)} pieces' for s, L in Ls.items()})
kit.glb(m, f'{work}/raw.glb', Ls); kit.glb(m, f'{work}/bake.glb', Ls, bake=True); json.dump(M.data(), open(f'{work}/data.json', 'w'), indent=1)
if '--no-shade' not in a: r = subprocess.run(['blender', '-b', '--factory-startup', '--python', f'{HERE}/shade.py', '--', f'{work}/bake.glb', work, str(size // 2 if '--fast' in a else size), opt('rays', '48')], capture_output=True, text=True); say(*[l for l in r.stdout.splitlines() if 'SHADED' in l or 'rror' in l]); print(r.stderr[-600:] if r.returncode else '', end='')
if '--no-paint' not in a:
    import paint, looks
    paint.SS = int(opt('ss', paint.SS)); M.setup(looks); only = opt('only', None)
    for s, L in Ls.items():
        oc = tuple(np.load(f'{work}/{s}.{k}.npy').astype(np.float32) for k in ('ao', 'occ')) if os.path.exists(f'{work}/{s}.ao.npy') else None; paint.save(work, s, *paint.sheet(L, oc, only=only and only.split(','))); say('painted', s)

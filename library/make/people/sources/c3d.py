"""A small C3D reader: labels, rate and points in metres (frames, markers, 3), NaN where a marker was lost."""
import struct, numpy as np
def read(path):
    b = open(path, 'rb').read(); pb = (b[0] - 1) * 512; proc = b[pb + 3]; en = '<' if proc in (84, 0) or proc not in (85, 86) else ('<' if proc == 85 else '>'); dec = proc == 85
    def f32(x, n=1):
        a = np.frombuffer(x, dtype=en + 'f4', count=n)
        if dec: r = np.frombuffer(x, dtype='<u2', count=2 * n).reshape(-1, 2)[:, ::-1].copy(); a = np.frombuffer(r.tobytes(), '<f4') / 4
        return a
    h = struct.unpack(en + '6H', b[:12]); npts, nana, f0, f1 = h[1], h[2], h[3], h[4]; scale = float(f32(b[12:16])[0]); start = struct.unpack(en + 'H', b[16:18])[0]; asf = struct.unpack(en + 'H', b[18:20])[0]; rate = float(f32(b[20:24])[0]); groups, par = {}, {}; p = pb + 4
    while p < len(b):
        n, g = struct.unpack('bb', b[p:p + 2]); 
        if n == 0: break
        n = abs(n); name = b[p + 2:p + 2 + n].decode('latin1'); o = p + 2 + n; nx = struct.unpack(en + 'h', b[o:o + 2])[0]
        if g < 0: groups[-g] = name
        else:
            t = struct.unpack('b', b[o + 2:o + 3])[0]; nd = b[o + 3]; dim = list(b[o + 4:o + 4 + nd]); d = o + 4 + nd; m = int(np.prod(dim)) if nd else 1
            if t == -1: s = b[d:d + m].decode('latin1'); v = [s[i:i + dim[0]].strip() for i in range(0, m, dim[0])] if nd > 1 else s.strip()
            elif t == 1: v = np.frombuffer(b[d:d + m], 'u1')
            elif t == 2: v = np.frombuffer(b[d:d + 2 * m], en + 'i2')
            else: v = f32(b[d:d + 4 * m], m)
            par[(g, name)] = v
        if nx <= 0: break
        p = o + nx
    P = {f'{groups.get(g, g)}:{k}'.upper(): v for (g, k), v in par.items()}; lab = list(P.get('POINT:LABELS', []));
    for i in range(2, 9): lab += list(P.get(f'POINT:LABELS{i}', []))
    nf = f1 - f0 + 1; fl = scale < 0; w = 4 if fl else 2; rec = (npts * 4 + nana) * w; o = (start - 1) * 512; nf = min(nf if nf > 0 else 10**9, (len(b) - o) // rec) if rec else 0
    if 'POINT:FRAMES' in P and int(np.uint16(P['POINT:FRAMES'][0] if np.ndim(P['POINT:FRAMES']) else P['POINT:FRAMES'])) > nf: nf = min((len(b) - o) // rec, int(np.uint16(np.ravel(P['POINT:FRAMES'])[0])))
    if fl: raw = f32(b[o:o + nf * rec], nf * rec // 4).reshape(nf, -1)[:, :npts * 4].reshape(nf, npts, 4); X = raw[..., :3].astype(float); bad = raw[..., 3] < 0
    else: raw = np.frombuffer(b[o:o + nf * rec], en + 'i2').reshape(nf, -1)[:, :npts * 4].reshape(nf, npts, 4); X = raw[..., :3] * scale; bad = raw[..., 3] < 0
    u = P.get('POINT:UNITS', ['mm']); u = (u[0] if isinstance(u, list) else str(u)).lower(); X = X * (0.001 if u.startswith('mm') else 0.01 if u.startswith('cm') else 0.0254 if u.startswith('in') else 1); X[bad | (np.abs(X).sum(-1) < 1e-9)] = np.nan
    return lab[:npts], rate, X, P
if __name__ == '__main__':
    import sys
    for f in sys.argv[1:]:
        l, r, X, P = read(f); ok = np.isfinite(X[..., 0]); print(f.split('/')[-1], len(l), 'markers', X.shape, r, 'Hz', round(len(X) / r, 1), 's  seen', round(ok.mean(), 3)); print('  ', l); print('   range', np.nanmin(X, (0, 1)).round(2), np.nanmax(X, (0, 1)).round(2))

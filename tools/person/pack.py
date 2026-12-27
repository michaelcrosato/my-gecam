"""The file the engine reads: 'GBL1', the length of the head, the head as JSON, and all columns deflated (docs in engine/src/people)."""
import json
import struct
import zlib
from pathlib import Path

import numpy as np

COLUMNS = (('pos', 3, 2, 1), ('chol', 6, 2, 0), ('alpha', 1, 1, 0), ('color', 3, 1, 0), ('normal', 3, 1, 0), ('rough', 1, 1, 0), ('joint', 4, 1, 0), ('weight', 4, 1, 0), ('part', 1, 1, 0))


def curve(x, lo, hi):
    """neighbours in space get neighbouring numbers"""
    q, code = ((x - lo) / (hi - lo) * 1023).clip(0, 1023).astype(np.int64), np.zeros(len(x), np.int64)
    for b in range(10):
        for j in range(3):
            code |= ((q[:, j] >> b) & 1) << (3 * b + j)
    return code


def shares(W):
    """The three strongest joints of each row and their weights as bytes that sum to 255, in the thirtieths that the engine's file keeps. The way back to the
    T-pose is worked out with exactly these, so that rounding moves nothing where the person stood for the photographs."""
    top = np.argsort(-W, 1, kind='stable')[:, :3]
    w = np.take_along_axis(W, top, 1)
    w = np.round(w[:, 1:] / w.sum(1, keepdims=True) * 30)
    b = np.zeros((len(W), 4), int)
    b[:, 1:3] = np.round(w * 8.5)
    b[:, 0] = 255 - b.sum(1)
    top = np.c_[top, np.zeros(len(W), int)]
    return np.where(b > 0, top, 0).astype(np.uint8), b.astype(np.uint8)


def pack(path, about, levels):
    """levels: dicts of x (T-pose), S (3x3), alpha, color, normal, rough, joint, weight, part, and worn: the garment, 0 to 3, if it is known.  ->  bytes written"""
    lo = np.min([l['x'].min(0) for l in levels], 0) - 0.002
    hi = np.max([l['x'].max(0) for l in levels], 0) + 0.002
    # nobody sees a tenth of a millimetre: the low bits of the finer axes stay empty, which packs better
    step = [2 ** int(np.clip(np.floor(np.log2(0.00015 / ((h - l) / 65535))), 0, 8)) for l, h in zip(lo, hi)]
    all_ = {k: [] for k, *_ in COLUMNS}
    for l in levels:
        o = np.lexsort((curve(l['x'], lo, hi), l['part'] == 3, l['part'] == 4))
        l = {k: v[o] for k, v in l.items()}
        all_['pos'].append(np.stack([(np.round((l['x'][:, k] - lo[k]) / (hi[k] - lo[k]) * 65535 / step[k]) * step[k]).clip(0, 65535) for k in range(3)], 1).astype(np.uint16))
        L = np.linalg.cholesky(l['S'] + np.eye(3) * 1e-10)
        L = np.stack([L[:, 0, 0], L[:, 1, 0], L[:, 1, 1], L[:, 2, 0], L[:, 2, 1], L[:, 2, 2]], 1)
        unit_ = 2.0 ** np.floor(np.log2(np.abs(L).max(1, keepdims=True))) / 32
        q = np.round(L / unit_) * unit_
        q[:, [0, 2, 5]] = np.maximum(q[:, [0, 2, 5]], unit_)
        all_['chol'].append(q.astype(np.float16).view(np.uint16))
        all_['alpha'].append(np.round(l['alpha'] * 255 / 3).clip(1, 85).astype(int)[:, None].astype(np.uint8) * 3)
        all_['color'].append(np.round(l['color'] * 255).clip(0, 255).astype(np.uint8))
        all_['normal'].append((np.round(l['normal'] * 127 / 4) * 4).clip(-127, 127).astype(np.int8).view(np.uint8))
        all_['rough'].append((np.round(l['rough'] * 255 / 8) * 8).clip(0, 255).astype(np.uint8)[:, None])
        all_['joint'].append(l['joint']), all_['weight'].append(l['weight'])
        all_['part'].append((l['part'].astype(np.uint8) | (l['worn'].astype(np.uint8) << 3 if 'worn' in l else 0))[:, None])
    raw, sizes = b'', {}
    for name, n, b, delta in COLUMNS:
        a, piece = np.concatenate(all_[name]), b''
        for v in a.T:
            if b == 2:
                v = np.diff(v, prepend=np.uint16(0)).astype(np.uint16) if delta else v
                piece += (v & 255).astype(np.uint8).tobytes() + (v >> 8).astype(np.uint8).tobytes()
            else:
                piece += np.ascontiguousarray(v).tobytes()
        sizes[name] = len(zlib.compress(piece, 9))
        raw += piece
    z = zlib.compressobj(9, zlib.DEFLATED, -15, 9)
    body = z.compress(raw) + z.flush()
    head = json.dumps({'n': [len(l['x']) for l in levels], 'box': [round(float(v), 6) for v in [*lo, *hi]], **about, **({'worn': True} if 'worn' in levels[0] else {}), 'layout': [list(c) for c in COLUMNS]}, separators=(',', ':')).encode()
    # the reader takes the box from the head as it stands: places were counted in the exact one, so the rounding must not matter
    data = b'GBL1' + struct.pack('<I', len(head)) + head + body
    Path(path).write_bytes(data)
    return len(data), sizes


def unpack(path):
    """the file back as numbers  ->  head, list of levels"""
    d = Path(path).read_bytes()
    if d[:4] != b'GBL1':
        raise SystemExit(f'{path} is no .blobs file')
    n = struct.unpack('<I', d[4:8])[0]
    h, raw = json.loads(d[8:8 + n]), zlib.decompress(d[8 + n:], -15)
    many, at, col = sum(h['n']), 0, {}
    for name, k, b, delta in h['layout']:
        a = np.zeros((many, k), np.uint16 if b == 2 else np.uint8)
        for c in range(k):
            v = np.frombuffer(raw, np.uint8, many, at)
            at += many
            if b == 2:
                v = v.astype(np.uint16) | (np.frombuffer(raw, np.uint8, many, at).astype(np.uint16) << 8)
                at += many
                v = np.cumsum(v, dtype=np.uint64).astype(np.uint16) if delta else v
            a[:, c] = v
        col[name] = a
    lo, hi = np.array(h['box'][:3]), np.array(h['box'][3:])
    L = np.zeros((many, 3, 3))
    L[:, [0, 1, 1, 2, 2, 2], [0, 0, 1, 0, 1, 2]] = col['chol'].view(np.float16)
    out, i = [], 0
    for m in h['n']:
        s = slice(i, i + m)
        i += m
        out.append(dict(x=lo + col['pos'][s] / 65535 * (hi - lo), S=L[s] @ L[s].transpose(0, 2, 1), alpha=col['alpha'][s, 0] / 255, color=col['color'][s] / 255, normal=col['normal'][s].view(np.int8) / 127,
                        rough=col['rough'][s, 0] / 255, joint=col['joint'][s], weight=col['weight'][s] / 255, part=col['part'][s, 0] & 7, **({'worn': col['part'][s, 0] >> 3} if h.get('worn') else {})))
    return h, out

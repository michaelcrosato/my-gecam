"""One person of the library, or one sentence -> somebody made of soft blobs who looks like real footage. How: python person.py help"""
import hashlib
import json
import os
import pickle
import subprocess
import sys
import time
from pathlib import Path

THREADS = int(os.environ.get('GECAM_THREADS', min(10, os.cpu_count() or 4)))  # the machine belongs to others, too
for k in ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'MKL_NUM_THREADS', 'NUMBA_NUM_THREADS'):
    os.environ[k] = str(THREADS)

import cv2
import numpy as np
from PIL import Image
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
HOME = Path(os.environ.get('GECAM_PERSON', ROOT / '.cache' / 'person'))
NET, FACE = HOME / 'weights' / 'multi.onnx', HOME / 'weights' / 'face' / 'face_landmarker.task'
sys.path.insert(0, str(HERE))

import adults
import ask
import face
import photos
import see
from adults import Missing
from body import Body, Camera, Surface, drawn, stand, unit
from paint import begin, light, strange, unveiled
from shape import View, carry, cavity, fit, hold, steady


def say(*a):
    print(*a, flush=True)


def save(path, im):
    im = im if im.dtype == np.uint8 else (np.clip(im, 0, 1) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(im).save(path)


def remembered(file, pictures, work):
    """what `work()` makes of these pictures; once"""
    mark = hashlib.sha256(b''.join(f.tobytes() for f in pictures)).hexdigest()
    was = pickle.loads(file.read_bytes()) if file.exists() else None
    if isinstance(was, tuple) and was[0] == mark:
        return was[1]
    out = work()
    file.write_bytes(pickle.dumps((mark, out)))
    return out


def views_of(s, sheet, picture, folder, share=1.0):
    """the fields of a finished sheet as photographs with all that the network sees in them"""
    if sheet.columns == len(sheet.cameras):  # figures in a row: where are they?
        H, W = picture.shape[:2]
        n = max(H, W)
        big = np.full((n, n, 3), np.median(picture[:20], (0, 1)).astype(np.uint8))
        big[:H] = picture
        person = remembered(folder / 'figures.pkl', [big], lambda: see.read(NET, [big], None)[0][1])[:H].astype(np.float32)
        boxes = [(q[:, 0].min(), q[:, 1].min(), q[:, 0].max(), q[:, 1].max()) for q in (c(s.X) for c in sheet.cameras)]
        fields = sheet.cut(picture, boxes, person)
    else:
        fields = sheet.cut(picture)
    looked = remembered(folder / 'seen.pkl', fields, lambda: see.read(NET, fields, 0.5 if sheet.cameras[0].h > 600 else None))
    return [View(name, c, im, m.astype(np.float32), see.to_world(n.astype(np.float32), c), share, sheet.only) for c, name, im, (n, m) in zip(sheet.cameras, sheet.names, fields, looked)]


def memory():
    """how much of it is in use, for the log"""
    try:
        return f', {int(next(l for l in open("/proc/self/status") if l.startswith("VmRSS")).split()[1]) / 1e6:.1f} GB'
    except (OSError, StopIteration):
        return ''


def shoot(work, sheet, text, draw, others=()):
    """the photograph of a sheet, made over what `draw(camera)` shows from there"""
    def guide():
        g = sheet.join([draw(c) for c in sheet.cameras])
        return g if g.dtype == np.uint8 else (np.clip(g, 0, 1) * 255 + 0.5).astype(np.uint8)
    return photos.photograph(work / sheet.name, text, guide, others, log=say)


def bare(s, p):
    """how much of the left wrist has the colour of the hand"""
    hand = hold(s)
    t = np.unique(s.place[s.I[photos.hand_only(s, 'left')]])
    return float(np.mean(strange(p.color[t[hand[t] < 0.3]], np.median(p.color[t[hand[t] > 0.7]], 0)) < 0.3))


def paint_all(s, work, who, texture=True):
    """photographs from all sides, one sheet after the other, each made over what the ones before have shown"""
    t0 = time.time()
    clock = lambda: f'[{time.time() - t0:.0f} s{memory()}]'
    first = s.first = s.X.copy()
    s.reshod = not texture
    say('1. four sides')
    A = photos.body_sheet(s, 'sides', (0, 90, 180, 270), ('front', 'left', 'back', 'right'))
    raw = shoot(work, A, ask.sides(who, texture, s.body.data.get('wear', 'civil')), lambda c: drawn(s, c)[0])
    va = views_of(s, A, raw, work / 'sides')
    own = (lambda v: drawn(s, v.c, fine=1, only=v.only)[0].astype(np.float32) / 255) if texture else (lambda v: None)
    say('   ' + clock(), 'size and place: ' + ', '.join('{} {:.1%} {:+.0f} {:+.0f} mm'.format(v.name, *steady(s, v, own(v))) for v in va))
    marks = face.Marks(FACE, s, say)
    marks.add(va[0])
    fit(s, va, 3, say, picture=own, first=first, marks=marks)
    p = begin(s, va, texture)
    p.lay(1)
    fit(s, va, 1, say, picture=lambda v: p.picture(v.c)[0], first=first, marks=marks)
    p.lay(2)
    say('2. four corners', clock())
    B = photos.body_sheet(s, 'corners', (45, 135, 225, 315), ('front left', 'back left', 'back right', 'front right'))
    raw = shoot(work, B, ask.corners(who), lambda c: p.picture(c, 2)[0], [work / 'sides' / 'photo.png'])
    vb = views_of(s, B, raw, work / 'corners')
    say('   ' + clock(), 'size and place: ' + ', '.join('{} {:.1%} {:+.0f} {:+.0f} mm'.format(v.name, *steady(s, v, p.picture(v.c)[0])) for v in vb))
    say('   other light: ' + ', '.join(f'{v.name} {p.match(v)[0]:.1%}' for v in vb))
    p.views += vb
    p.finish()
    marks.add(vb[0]), marks.add(vb[3])
    for _ in range(2):
        fit(s, p.views, 1, say, picture=lambda v: p.picture(v.c)[0], first=first, marks=marks)
        p.lay(1)
    p.lay(1)
    say('3. head', clock())
    H = photos.head_sheet(s, photos.lifted(work / 'head'))
    raw = shoot(work, H, ask.head(who), lambda c: p.picture(c, 2)[0], [work / 'sides' / 'photo.png'])
    vh = views_of(s, H, raw, work / 'head', share=H.cameras[0].f / A.cameras[0].f)
    say('4. hands', clock())
    G = photos.hand_sheet(s)
    raw = shoot(work, G, ask.hand(who), lambda c: p.picture(c, 2, only=G.only)[0], [work / 'sides' / 'photo.png'])
    vg = views_of(s, G, raw, work / 'hand', share=G.cameras[0].f / A.cameras[0].f)
    say('   ' + clock(), 'size and place: ' + ', '.join('{} {:.1%} {:+.0f} {:+.0f} mm'.format(v.name, *steady(s, v, p.picture(v.c, only=v.only)[0])) for v in vh + vg))
    for v in vh + vg:
        v.sure(s)
    # the back of the hand tells how much lighter or redder these pictures are; the palm was hardly seen before
    tone = np.median([p.match(v)[1] for v in vg[:3]], 0)
    # the right hand is the left one in a mirror
    other = photos.hand_only(s, 'right')
    if bare(s, p) > 0.4:  # but not the watch on a bare wrist: who wears two?
        other &= hold(s)[s.place[s.I]].min(1) > 0.5
    vg += [v.mirrored(other) for v in vg]
    say('   other light: ' + ', '.join(f'{v.name} {p.match(v)[0]:.1%}' for v in vh) + f', hands {p.match(vg[0], tone=tone)[0]:.1%}')
    for v in vg:
        p.match(v, tone=tone)
    p.views += vh + vg
    p.finish()
    marks.rows = []  # the close-ups know better
    if not any([marks.add(vh[k]) for k in (0, 1, 3)]):
        marks.add(va[0]), marks.add(vb[0]), marks.add(vb[3])
    for _ in range(3):
        fit(s, p.views, 1, say, picture=lambda v: p.picture(v.c, only=v.only)[0], first=first, marks=marks)
        p.lay(1)
    p.lay(1)
    say('   painted', clock())
    return p


def unpack(id, work):
    """the library's body as plain files: always that of a grown-up"""
    to = work / 'body'
    if not (to / 'body.json').exists():
        r = subprocess.run(['node', str(HERE / 'body.mjs'), id, str(to)], cwd=ROOT, stderr=subprocess.PIPE, text=True)
        if r.returncode:
            raise Missing(f'the body of {id} could not be unpacked:\n{r.stderr.strip()[-600:]}')
    b = Body(to)
    adults.body(b.id, b.data)
    return b


def put_aside(work, folders):
    """what is to be made anew keeps lying beside it: sides-old1"""
    for k in folders:
        if (work / k).exists():
            n = 1
            while (work / f'{k}-old{n}').exists():
                n += 1
            (work / k).rename(work / f'{k}-old{n}')


# ---------------------------------------------------------------- blobs

MANY = 40000


def on_surface(s, atlas, f, w):
    """what blobs inherit from the bit of surface they were born on: weights of all joints, part, roughness"""
    t = s.place[s.I[f]]
    near = t[np.arange(len(t)), w.argmax(1)]
    return (atlas.W[t] * w[..., None]).sum(1), atlas.part[near], (atlas.rough[t] * w).sum(1)


def soften(s, p, steps=1450, many=MANY):
    """the finest level: blobs on the surface, sharpened against every photograph  ->  numbers of each blob, standing as photographed"""
    import torch
    torch.set_num_threads(THREADS)
    from blobs import HAIR, MOUTH, Atlas, Blobs, Target, in_motion, scatter, sharpen
    a = Atlas(s, p)
    hard = helmeted(s, a)
    say('   parts: ' + ', '.join(f'{n} {(a.part == k).mean():.0%}' for k, n in enumerate(('clothes', 'face', 'hair', 'mouth', 'lid', 'hand', 'skin', 'shoes')) if (a.part == k).any()))
    tri = s.place[s.I]
    inside = (a.part[tri] == MOUTH).sum(1) >= 2
    f, w, gap = scatter(s, a.wish, many - 1000, only=~inside)
    t = tri[f]
    x = (s.X[t] * w[..., None]).sum(1)
    color, _ = p.at(t, w, face=f)
    look, _ = p.at(t, w, what='nrm')
    N = unit((s.normals()[t] * w[..., None]).sum(1))
    dense, tear = (a.dense[t] * w).sum(1), (a.tear[t] * w).sum(1)
    size = gap * np.sqrt(dense) * 0.62
    most = np.log(np.maximum((a.largest[t] * w).sum(1), 1.05 * gap * 0.62) / size)  # never so small that the skin has holes
    targets = []
    for v, W in zip(p.views, p.W):
        hit = v.face >= 0
        weight = np.zeros(v.face.shape, np.float32)
        weight[hit] = (W[tri[v.face[hit]]] * v.bary[hit]).sum(1)
        targets.append(Target(v.c, v.on, weight * (1 - v.lost), np.maximum(v.cover, v.lost), own=None if v.only is None else torch.from_numpy(v.only[f].astype(np.float32))))
    poses = in_motion(s, a, p, f, w)
    say(f'   {len(f)} blobs, {np.percentile(gap, 5) * 1000:.1f} to {np.percentile(gap, 95) * 1000:.1f} mm apart, against {len(targets)} photographs and {len(poses)} pictures in motion')
    B = Blobs(x, N, size, color, low=np.minimum(-1.6 + 1.3 * np.clip((tear - 1.15) / 0.5, 0, 1), most - 0.3), high=np.minimum(most, 1.0))
    B.both[:] = torch.from_numpy(a.part[t[np.arange(len(t)), w.argmax(1)]] == HAIR)
    sharpen(B, targets + poses, steps, say)
    with torch.no_grad():
        x, S, alpha, color = (v.numpy().astype(np.float64) for v in B())
    born = B.born.numpy()
    W, part, rough = on_surface(s, a, f[born], w[born])
    look = unit(look[born])
    N = N[born]
    look = unit(np.where((look * N).sum(1, keepdims=True) < 0.1, N, look))
    out = dict(x=x, S=S, alpha=alpha, color=color, normal=look, rough=rough, W=W, part=part)
    more = [out] if hard else [out, *mouth(s, p, a, inside), *lids(s, p, a)]
    return {k: np.concatenate([m[k] for m in more]) for k in out}, a


def discs(x, n, size, color, W, part, rough, alpha=0.95):
    """flat round blobs, made by hand"""
    size = np.broadcast_to(size, len(x))[:, None, None]
    S = size ** 2 * (np.eye(3) - n[:, :, None] * n[:, None]) + (0.2 * size) ** 2 * n[:, :, None] * n[:, None]
    return dict(x=x, S=S, alpha=np.broadcast_to(alpha, len(x)).astype(float), color=np.clip(color, 0, 1), normal=n, rough=np.broadcast_to(rough, len(x)).astype(float), W=W, part=np.broadcast_to(part, len(x)).astype(int))


def helmeted(s, a):
    """whether something hard lies before the mouth: the chin of a closed helmet. Then nothing of the face moves, or the jaw would come out below it when he speaks"""
    J = s.body.J
    c = Camera(0, 180, 130, 2000, middle=(s.joints[J['lipTop']] + s.joints[J['lipBottom']]) / 2)
    y, x = np.mgrid[0:c.h, 0:c.w]
    here = s.seen(c)[0][np.hypot((x - c.w / 2) / 2, y - c.h / 2) < 13]
    if not (here >= 0).any() or np.mean(a.name[s.place[s.I[here[here >= 0], 0]]] == 'gear') < 0.5:
        return False
    face = [k for n, k in J.items() if n == 'jaw' or k >= J['lipBottom']]
    a.W[:, J['head']] += a.W[:, face].sum(1)
    a.W[:, face] = 0
    return True


def mouth(s, p, a, inside, flesh=460, teeth=80):
    """What one sees when it opens: a dark hole behind the lips and two pale rows in it. No photo looked in there, so the bending may have left it crooked: it is the
    mouth of the library's head as it was made, carried along with the lips."""
    from blobs import FACE, MOUTH, ROUGH, SKIN, SPEAKING, moved, scatter
    if inside.sum() < 20:
        return []
    J, I, X, third = s.body.J, s.place[s.I], s.first, np.full((1, 3), 1 / 3)
    lip = (s.joints[J['lipTop']] + s.joints[J['lipBottom']]) / 2
    ring = (a.name == 'head') & (np.linalg.norm(X - lip, axis=1) < 0.025) & (a.exposed > 0.1)
    if not ring.any():  # nobody can see it
        return []
    step = (s.X - X)[ring].mean(0)
    front = Camera(0, 360, 260, 4000, middle=lip + step)
    depth = s.seen(front)[2]
    depth = cv2.medianBlur(cv2.medianBlur(np.where(np.isfinite(depth), depth, front.far).astype(np.float32), 5), 5)  # without the slit between the lips
    skin = lambda x: front.eye[2] - depth[tuple(np.clip(front(x)[:, k].astype(int), 0, m - 1) for k, m in ((1, front.h), (0, front.w)))]
    # how far the upper lip comes down when the mouth is open
    wide = s.body.moves(SPEAKING)[0]
    upright = s.toT[J['head']] @ np.linalg.inv(wide[J['head']])
    open_ = moved(s, SPEAKING, a.W)[0] @ upright[:3, :3].T + upright[:3, 3]
    face = s.seen(front, open_)[0]
    lips_ = s.seen(front, open_, only=~inside)[2]
    near = np.isfinite(lips_) & (lips_ < front.eye[2] - lip[2] - step[2] + 0.05)  # through the open mouth one sees the collar behind the head
    lips_ = cv2.erode(np.where(near, lips_, 99).astype(np.float32), np.ones((9, 9), np.uint8))

    def behind(x, W, slope=0.7):
        """whether it lies behind the skin with the mouth open as well, and can be seen through it at all: the deeper, the farther aside. Whatever else lay there would shine through the skin"""
        deep = lip[2] + step[2] - x[:, 2]
        A, B = (np.einsum('nj,jab->nab', W, M[:, :3]) for M in (s.toT, wide))
        x = np.einsum('nab,nb->na', np.linalg.inv(A[:, :, :3]), x - A[:, :, 3])
        x = (np.einsum('nab,nb->na', B[:, :, :3], x) + B[:, :, 3]) @ upright[:3, :3].T + upright[:3, 3]
        at = tuple(np.clip(front(x)[:, k].astype(int), 0, m - 1) for k, m in ((1, front.h), (0, front.w)))
        return ((lips_[at] > 90) | (front.eye[2] - x[:, 2] > lips_[at] + 0.0015)) & (away[at] < 0.0012 + slope * np.maximum(deep - 0.004, 0))
    hole = (face >= 0) & inside[face]
    away = cv2.distanceTransform((~hole).astype(np.uint8), cv2.DIST_L2, 5) / 4000 if hole.any() else np.full(hole.shape, 9.0)  # metres from the open mouth
    hole = hole[:, front.w // 2 - 32:front.w // 2 + 33]
    hole = hole[:, hole.any(0)]
    edge = front.eye[1] + (front.h / 2 - np.median(hole.argmax(0))) / 4000 if hole.shape[1] > 20 else None
    ids = np.nonzero(inside)[0]
    hard = np.zeros(len(I), bool)
    white = s.texture(ids, np.repeat(third, len(ids), 0))[:, :3]
    hard[ids] = (white.min(1) > 0.42) & (white.min(1) > 0.7 * white.max(1))
    turned_to = unit(np.cross(X[I[:, 1]] - X[I[:, 0]], X[I[:, 2]] - X[I[:, 0]]))
    hangs = (np.isin(s.V['J'], [J['jaw']]) * s.V['W']).sum(1)[s.I].mean(1)
    # The upper teeth show two millimetres below the lip, wherever the photo has it; gums and palate go with them.
    row = np.nonzero(hard & (hangs <= 0.1) & (turned_to[:, 2] > 0.15) & (np.abs(X[I].mean(1)[:, 0] - lip[0]) < 0.009))[0]
    lift = -0.0025 if edge is None or len(row) < 4 else np.clip(edge - 0.0022 - np.percentile(X[I[row]][..., 1], 4) - step[1], -0.012, 0.012)
    # the flesh
    f, w, gap = scatter(s, np.ones(len(s.X)), flesh, only=inside & ~hard)
    x, n = (X[I[f]] * w[..., None]).sum(1) + step + [0, 0, -0.0015], unit((s.normals(X)[I[f]] * w[..., None]).sum(1))
    x[:, 1] += max(lift, 0) * np.clip(1 - hangs[f] / 0.3, 0, 1) * np.clip(1 - (lip[2] + step[2] - x[:, 2] - 0.012) / 0.025, 0, 1)
    red = (a.name == 'head') & (np.linalg.norm(X - s.joints[J['lipBottom']], axis=1) < 0.012) & (a.exposed > 0.1)
    lips = np.median(p.color[red], 0) if red.any() else np.array([0.55, 0.35, 0.33])
    deep = np.clip((lip[2] + step[2] - x[:, 2] - 0.004) / 0.03, 0, 1)[:, None] ** 0.6
    color = lips * [0.55, 0.42, 0.42] * (1 - deep) + np.array([0.09, 0.035, 0.032]) * deep
    size = np.where(deep[:, 0] > 0.4, 0.65 * gap, np.minimum(0.6 * gap, 0.0024))
    d, _ = cKDTree(s.X[(a.name == 'head') & (a.exposed > 0.1)]).query(x)
    W = on_surface(s, a, f, w)[0]
    size, ok = np.minimum(size, 0.6 * d), (d > 0.0025) & (x[:, 2] < skin(x) - 0.002) & behind(x, W)  # nothing may stick out through the skin
    # MOUTH shows only while the mouth is open. What lies deeper is always there: seen from half aside there is a slit between shut lips now and then, and it must not show the wall behind.
    kind = np.where(skin(x) - x[:, 2] > 0.008, SKIN, MOUTH)
    out = [discs(x[ok], n[ok], size[ok], color[ok], W[ok], kind[ok], ROUGH[MOUTH])]
    # A second skin behind the first, which goes where the lips go: a face is a little thin here and there, and the dark hole shone through it like a beard.
    at = s.X - lip - step
    round_ = (a.part == FACE) & (np.linalg.norm(at / [1.4, 1, 1.5], axis=1) < 0.034) & (a.exposed > 0.1) & ((np.abs(at[:, 1]) > 0.0035) | (np.abs(at[:, 0]) > 0.026))
    if round_[I].all(1).sum() > 20:
        f, w, gap = scatter(s, np.ones(len(s.X)), 280, only=round_[I].all(1))
        n = unit((s.normals()[I[f]] * w[..., None]).sum(1))
        x = (s.X[I[f]] * w[..., None]).sum(1) - 0.003 * n
        out.append(discs(x, n, np.minimum(0.8 * gap, 0.0038), 0.94 * p.at(I[f], w, face=f)[0], on_surface(s, a, f, w)[0], FACE, ROUGH[FACE]))
    # and darkness behind it all, or one looks through at the back of the head from inside
    bone = np.eye(len(J))
    x = lip + step + np.stack(np.meshgrid(np.linspace(-0.022, 0.022, 10), np.linspace(-0.022, 0.012, 8), [-0.034]), -1).reshape(-1, 3)
    d, _ = cKDTree(s.X[(a.name == 'head') & (a.exposed > 0.1)]).query(x)
    W = np.repeat(0.5 * (bone[J['head']] + bone[J['jaw']])[None], len(x), 0).astype(np.float32)
    ok = (d > 0.006) & (x[:, 2] < skin(x) - 0.012) & behind(x, W)
    out.append(discs(x[ok], np.repeat([[0, 0, 1.0]], ok.sum(), 0), 0.0042, np.repeat([[0.075, 0.03, 0.028]], ok.sum(), 0), W[ok], SKIN, ROUGH[MOUTH]))
    # the teeth, spread evenly over what faces the lips; the library lets the lower ones hang half on the skull: here each row is one piece
    rng = np.random.default_rng(5)
    for row, W, up in ((hangs <= 0.1, bone[J['head']], lift), (hangs > 0.1, 0.25 * bone[J['head']] + 0.75 * bone[J['jaw']], 0)):
        t = np.nonzero(hard & row & (turned_to[:, 2] > 0.15))[0]
        if len(t) < 6:
            continue
        size = np.linalg.norm(np.cross(X[I[t, 1]] - X[I[t, 0]], X[I[t, 2]] - X[I[t, 0]]), axis=1)
        t = rng.choice(t, 4000, p=size / size.sum())
        w = rng.dirichlet(np.ones(3), 4000)
        q = (X[I[t]] * w[..., None]).sum(1)
        high = [np.ptp(np.percentile(q[b, 1], (5, 95))) if b.sum() > 30 else 0 for b in (np.abs(q[:, 0] - lip[0] - m) < 0.0015 for m in np.linspace(-0.0075, 0.0075, 6))]
        if min(high) < (0.002 if W[J['head']] == 1 else max(0.002, 0.55 * max(high))):  # a few single teeth would be fangs, above all below
            continue
        pick, far = [int(q[:, 2].argmax())], np.full(len(q), 9.0)
        while len(pick) < teeth:  # always the place that is farthest from all chosen ones
            far = np.minimum(far, np.linalg.norm(q - q[pick[-1]], axis=1))
            pick.append(int(far.argmax()))
        x = q[pick] + step + [0, up, 0.0005]
        x[:, 2] = np.minimum(x[:, 2], skin(x) - 0.003)  # whatever lips the photo gave him, they lie before the teeth
        back = np.clip((lip[2] + step[2] - x[:, 2] - 0.006) / 0.03, 0, 1)[:, None]
        size, W = 0.62 * far.max() * 1.25, np.repeat(W[None], teeth, 0).astype(np.float32)
        ok = behind(x + [0, -0.6 * size if up is lift else 0, 0], W, 0)  # what the lip covers would only shine through it
        out.append(discs(x[ok], unit(turned_to[t[pick]] + [0, 0, 0.5])[ok], size, (np.array([0.65, 0.58, 0.49]) * (1 - 0.7 * back))[ok], W[ok], MOUTH, ROUGH[MOUTH]))
    return out


def lids(s, p, a, many=26, skin=150):
    """The lids are skin like the rest of the face and come down with their joint. What is added is there only as far as the eye is shut: the lashes along their
    edge, which close the last gap, and skin over a lid that lies in the shadow of the brow. Drawn down as it is, it would be a black curtain."""
    from blobs import LID, ROUGH
    J, out = s.body.J, []
    if 'eyes' not in s.names:
        return out
    front = Camera(0, 900, 400, 5000, middle=(s.joints[J['leftEye']] + s.joints[J['rightEye']]) / 2 + [0, 0, 0.03])
    bare_ = np.isin(np.array(s.names)[s.V['part'][s.I[:, 0]]], ('head', 'eyes'))  # as if no strand of hair and no glasses hung before the eyes
    face, bary, _ = s.seen(front, only=bare_)
    name = np.array([*s.names, ''])[np.where(face >= 0, s.V['part'][s.I[face, 0]], -1)]
    look, up = p.picture(front, only=bare_)[0], s.normals()
    for side in ('left', 'right'):
        ball = (name == 'eyes') & (a.W[s.place[s.I[face, 0]], J[side + 'Eye']] > 0.5)
        cols = np.nonzero(ball.sum(0) > 6)[0]
        if len(cols) < 40:
            continue
        top = ball.argmax(0)[cols] - 1  # the last bit of lid above the ball
        cols, top = cols[top > 0], top[top > 0]
        cols, top = cols[name[top, cols] == 'head'], top[name[top, cols] == 'head']
        if len(cols) < 40:
            continue
        pick = np.linspace(0, len(cols) - 1, many).round().astype(int)
        t, w = s.place[s.I[face[top[pick], cols[pick]]]], bary[top[pick], cols[pick]]
        x, W, n = ((v[t] * w[..., None]).sum(1) for v in (s.X, a.W, up))
        x = np.stack([np.convolve(np.pad(x[:, k], 2, 'edge'), np.ones(5) / 5, 'valid') for k in range(3)], 1)
        dark = np.percentile(np.concatenate([look[np.clip(top + d, 0, front.h - 1), cols] for d in range(-4, 6)]), 12, 0) * 0.8
        out += shaded(s, p, a, side, skin)
        for down, size in ((0.0004, 0.0010), (0.0016, 0.0009)):
            out.append(discs(x + [0, -down, 0.0007], unit(n + [0, 0, 1.0]), size, np.repeat(dark[None], many, 0), W, LID, ROUGH[LID], 0.9))
    return out


def shaded(s, p, a, side, many):
    """skin for the upper lid of one eye, where the photographs show nothing but shadow"""
    from blobs import BLINK, LID, ROUGH
    J, t, X = s.body.J, s.place[s.I], s.X
    down, eye = a.W[:, J[side + 'LidTop']], s.joints[J[side + 'Eye']]
    head = a.name == 'head'
    strip = np.nonzero((down[t].max(1) > 0.3) & head[t].all(1) & (np.abs(X[t[:, 0]] - eye).max(1) < 0.03))[0]
    away = np.linalg.norm((X - eye)[:, :2], axis=1)
    beside = head & (down < 0.02) & (away > 0.013) & (away < 0.028) & (X[:, 1] < eye[1] + 0.003) & (np.abs(X[:, 2] - eye[2]) < 0.05) & (a.exposed > 0.2)
    if len(strip) < 4 or beside.sum() < 6:
        return []
    c = p.color[beside]
    tone = np.median(c[c.mean(1) >= np.median(c.mean(1))], 0)  # the brighter half of the skin around it
    shut = X + down[:, None] * BLINK['slide'][side + 'LidTop']
    rng = np.random.default_rng(7)
    size = np.linalg.norm(np.cross(shut[t[strip, 1]] - shut[t[strip, 0]], shut[t[strip, 2]] - shut[t[strip, 0]]), axis=1)
    f, w = strip[rng.choice(len(strip), 5000, p=size / size.sum())], rng.dirichlet(np.ones(3), 5000)
    at = lambda v: (v[t[f]] * w[..., None]).sum(1)
    q = at(shut)
    pick, far = [0], np.full(len(q), 9.0)
    while len(pick) < many:  # always the place that is farthest from all chosen ones
        far = np.minimum(far, np.linalg.norm(q - q[pick[-1]], axis=1))
        pick.append(int(far.argmax()))
    near = cKDTree(q).query_ball_point(q[pick], 0.002)
    own = np.array([at(p.color)[i].mean(0) for i in near])
    f, w = f[pick], w[pick]
    v, n = at(down[:, None])[:, 0], unit(at(s.normals()))
    alpha = 0.93 * np.clip((0.86 - own.mean(1) / tone.mean()) / 0.2, 0, 1) * np.clip(v / 0.25, 0, 1) * np.clip((1 - v) / 0.06, 0, 1)
    ok = alpha > 0.05
    if not ok.any():
        return []
    color = tone * [1.02, 0.98, 0.95] * (0.78 + 0.16 * v[:, None]) * rng.normal(1, 0.025, (many, 1))
    return [discs((at(X) + n * 0.0006)[ok], unit(n + [0, 0, 0.6])[ok], 0.62 * far.max() * 1.3, color[ok], at(a.W)[ok].astype(np.float32), LID, ROUGH[LID], alpha[ok])]


def t_pose(moves, l):
    """from the way the person stood for the photographs (moves: a 4x4 for each joint) to arms held out, exactly undoing what the engine does with four joints"""
    from pack import shares
    joint, weight = shares(l['W'])
    A = np.einsum('nk,nkab->nab', weight / 255, moves[joint][:, :, :3])
    back = np.linalg.inv(A[:, :, :3])
    return dict(x=np.einsum('nab,nb->na', back, l['x'] - A[:, :, 3]), S=back @ l['S'] @ back.transpose(0, 2, 1), alpha=l['alpha'], color=l['color'], normal=unit(np.einsum('nab,nb->na', back, l['normal'])),
                rough=l['rough'], joint=joint, weight=weight, part=l['part'].astype(np.uint8), worn=l['worn'])


def about(s, a, fine, extra=None):
    """the head of the file"""
    from blobs import HAND, lab, skinlike
    b = s.body
    hand = fine['part'] == HAND
    skin = np.average(fine['color'][hand], 0, fine['alpha'][hand] * np.sqrt(np.linalg.det(fine['S'][hand] * 1e4))) if hand.sum() > 200 else a.tone
    if not skinlike(lab(skin[None]))[0]:  # gloves
        skin = a.tone
    rest = b.rest.copy()
    for side, d in getattr(s, 'eye', {}).items():  # the eyes turn where the photo has them
        rest[b.J[side + 'Eye']] += d
    return dict(rest=[round(float(v), 5) for v in rest.ravel()], hip=b.info['hip'], height=b.info['height'], sex=b.info['sex'], skin=[round(float(v), 3) for v in skin], face=[round(float(v), 3) for v in a.tone], **(extra or {}))


# ---------------------------------------------------------------- the whole way

HELP = """One person of the library, or one sentence -> somebody who looks like real footage, made of about 40,000 soft blobs on the engine's own skeleton.

  python tools/person/setup.py                                       once: networks and packages (2.5 GB, no account, no graphics card)
  python tools/person/person.py man_checked_shirt                    somebody of the library, as photographs of a real person in those clothes
  python tools/person/person.py "a stout man of 55, a trucker, quilted waistcoat, cap" --id trucker_joe      somebody new
  python tools/person/person.py look trucker_joe                     the check pictures again          (pack: the file; blobs: the blobs, from the photographs that are there; dyes: which garment each belongs to)

  --id name      what the new person is called          --body id      which body of the library to start from (else the closest in sex, age, build and outline)
  --note "..."   something more to ask of the photographs, for example "his jacket is open"
  --again step   photographs anew: sides (and all that follow from them), corners (the same), head or hand (the old ones are kept beside it)
The same name with another sentence, body or note makes that person anew; a name of the library is never taken. Only grown-ups are made: say the age.

About ten minutes, four pictures of Codex. LOOK at what it names in the end: body.png, close.png and tape.png. If a photograph went wrong, take it again.
Everything lies in .cache/person/: work/<id> the photographs, out/<id> the finished file <id>.blobs, the same in full precision (full.npz), and the check pictures."""


def faithful(s, p):
    """An image model likes light skin, and it shifts a colour now and then. But a game that asks for the man in the dark red shirt wants dark red, and the library's people are
    balanced for the light of the games. So what has strayed from the library in the large goes part of the way back: bare skin in its brightness, each garment in its colour.
    ->  factors for the light of each place, n x 3, or None if the clothes are not the library's"""
    from blobs import lab, skinlike
    if not p.texture:
        return None
    J, t = s.body.J, s.place[s.I]
    part, code, k = np.full(len(s.X), '', object), np.zeros(len(s.X)), np.ones((len(s.X), 3))
    part[s.place] = np.array(s.names, object)[s.V['part']]
    code[t] = np.round(s.texture(np.arange(len(t)), np.full((len(t), 3), 1 / 3), 'orm')[:, :1] * 3)  # so the library marks tops, trousers and shoes
    new, old = light(unveiled(p.color)), light(p.lib)
    near = (part == 'head') & (np.min([np.linalg.norm(s.X - s.joints[J[q]], axis=1) for q in ('nose', 'leftCheek', 'rightCheek', 'browMiddle')], 0) < 0.022) & (p.known > 0.5)
    near &= skinlike(lab(p.color)) & skinlike(lab(p.lib))
    if near.sum() > 60:  # no mask, no visor
        bright = lambda c: np.median(np.log(c[near] @ [0.2126, 0.7152, 0.0722]))
        far = bright(old) - bright(new)
        if far < -0.15:  # never lighter than in the photograph: that would burn out in the sun
            k[(part == 'head') | ((part == 'skin') & (code == 0))] = np.exp(max(0.65 * far, -0.5))
    kit = (part == 'gear') & (code == 0)  # helmet, belt, bags
    _, piece = connected_components(p.near, directed=False)
    low = np.full(piece.max() + 1, 9.0)
    np.minimum.at(low, piece, s.X[:, 1])
    hat = (part == 'head') & (low[piece] > s.joints[J['browMiddle']][1] - 0.06)  # a cap is a piece of its own on the head
    cloth = part == 'cloth'
    lost, sure = np.nonzero(cloth & (code == 0))[0], np.nonzero(cloth & (code > 0))[0]
    if len(lost) and len(sure):  # what lies beside marked cloth of the same colour is the same cloth; a tie is not
        beside = sure[cKDTree(s.X[sure]).query(s.X[lost])[1]]
        same = np.abs(p.lib[lost] - p.lib[beside]).max(1) < 0.15
        code[lost[same]] = code[beside[same]]
    plain = cloth & (code == 0) if not len(sure) else np.zeros(len(s.X), bool)  # some bodies have their clothes without any mark
    for on in (kit, hat, plain, *(np.isin(part, ('cloth', 'gear', 'skin')) & (code == c) for c in (1, 2, 3))):
        seen = on & (p.known > 0.5)
        if seen.sum() > 300:
            a, b = old[seen].mean(0), new[seen].mean(0)
            f = np.clip(((a + 0.006) / (b + 0.006)) ** 0.7, 0.66, 1.3)
            dim = (f * b @ [0.2126, 0.7152, 0.0722]) / (b @ [0.2126, 0.7152, 0.0722])
            pale = lambda c: 1 - c.min(-1) / np.maximum(c.max(-1), 1e-3)
            hue, some = np.where(on, np.clip(pale(new + 0.01) / max(pale(b + 0.01), 0.05), 0, 1), 0), on.astype(float)  # white stripes on a red jacket stay white
            for _ in range(5):  # softly, or the cloth gets stains
                hue, some = p.beside @ hue, p.beside @ some
            k[on] = min(dim, 1) * (f / dim) ** (hue / np.maximum(some, 1e-6))[on][:, None]
    # Fair and grey hair comes out darker as a rule, and then the blonde is none. Brown and black may differ: nobody sees it.
    bun, top, face = part == 'hair', s.joints[J['browMiddle']], np.median(p.lib[near], 0) if near.sum() > 60 else np.array([0.75, 0.6, 0.52])
    crown = (part == 'head') & ~hat & ((s.X[:, 1] > top[1] + 0.02) | (s.X[:, 2] < top[2] - 0.09)) & (s.X[:, 1] > top[1] - 0.12)
    sure = bun if bun.sum() > 200 else crown & (s.X[:, 1] > top[1] + 0.07)
    own = np.median(p.lib[sure], 0) if sure.any() else face
    to_face, to_hair = (np.linalg.norm(p.lib - c, axis=1) for c in (face, own))
    w = np.where(bun, 1, np.where(crown, np.clip(0.5 + 1.5 * (to_face - to_hair) / np.maximum(to_face + to_hair, 0.02), 0, 1), 0))
    for _ in range(3):
        w = np.where(bun | crown, p.beside @ w, 0)
    seen = (w > 0.7) & (p.known > 0.5)
    if np.linalg.norm(own - face) > 0.07 and light(own) @ [0.2126, 0.7152, 0.0722] > 0.08 and seen.sum() > 200:
        a, b = np.median(old[seen], 0), np.median(new[seen], 0)
        k = k ** (1 - w[:, None]) * np.clip(((a + 0.006) / (b + 0.006)) ** 0.7, 0.7, 1.9) ** w[:, None]  # in place of what the face got
    say('   light times: ' + ', '.join(f'{n} {np.round(np.median(k[m], 0), 2)}' for n, m in (('hair', w > 0.7), ('face', part == 'head'), ('kit', kit), ('hat', hat), ('cloth', plain), ('top', code == 1), ('trousers', code == 2), ('shoes', code == 3)) if m.any() and (np.median(k[m], 0) != 1).any()))
    return k


def finish(id, s, p, extra):
    """from the painted body to the file and its check pictures"""
    out = HOME / 'out' / id
    out.mkdir(parents=True, exist_ok=True)
    t = time.time()
    say('5. blobs')
    fine, a = soften(s, p.unveil(faithful(s, p)))
    head = about(s, a, fine, extra)
    fine['worn'] = dressed(id, s, p, fine)
    np.savez_compressed(out / 'full.npz', head=json.dumps(head), joint_moves=s.toT, **{k: (v.astype(np.float32) if v.dtype == np.float64 else v) for k, v in fine.items()})
    size, whole = write(id)
    say(f'   {len(fine["x"])} blobs [{time.time() - t:.0f} s]')
    look(id)
    return size, whole


def dressed(id, s, p, b):
    """which garment each blob belongs to, for games dye them. What the eye knows better stands in work/<id>/garments.json"""
    from garments import of, written
    f = HOME / 'work' / id / 'garments.json'
    try:
        rules = written(f.read_text()) if f.exists() else None
    except ValueError as e:
        raise Missing(f'{f}: {e}\n  Fix: ./gecam help person, "What a dye takes"')
    return of(id, s, p.texture, b, rules)


def dyes(id):
    """The garments of somebody who is finished, worked out again: 20 seconds, no photograph, nothing else about him changes"""
    import paint
    f, g = HOME / 'work' / id / 'painted.pkl', HOME / 'out' / id / 'full.npz'
    if not f.exists() or not g.exists():
        raise Missing(f'"{id}" has not been made on this machine: what he wears is in his file for good.\n  Fix: ./gecam find --kind person')
    whole, paint.Paint.__setstate__ = paint.Paint.__setstate__, lambda self, d: self.__dict__.update(d)  # the body is wanted, not the painting
    try:
        s, p = pickle.loads(f.read_bytes())
    finally:
        paint.Paint.__setstate__ = whole
    adults.body(s.body.id, s.body.data)
    with np.load(g) as z:
        b = {k: z[k] for k in z.files}
    np.savez_compressed(g, **{**b, 'worn': dressed(id, s, p, b)})


def dyes_again(id):
    dyes(id)
    size, whole = write(id)
    f = HOME / 'out' / id / 'entry.json'
    e = json.loads(f.read_text())
    e[id]['bytes'] = size
    if e[id]['data'].get('wear') in ('civil', 'none'):
        e[id]['data']['wear'] = 'civil' if whole else 'none'
    f.write_text(json.dumps(e, indent=1))
    look(id, all_=False)


def again_blobs(id):
    """the blobs again from the painted body, without photographs"""
    f = HOME / 'work' / id / 'painted.pkl'
    if not f.exists():
        raise Missing(f'"{id}" has not been painted yet.\n  Fix: python tools/person/person.py {id}')
    photos.take(say)
    s, p = pickle.loads(f.read_bytes())
    adults.body(s.body.id, s.body.data)
    if not hasattr(s, 'first'):
        s.first = Surface(s.body, stand()).X
    inner = cavity(s, s.first)
    if not hasattr(s, 'inner') or not np.array_equal(inner[0], s.inner[0]):  # what belongs to the inside of the mouth is found better now than when this one was painted
        s.inner = inner
        carry(s, s.first)
        p.__setstate__({'s': s, 'views': p.views, 'texture': p.texture})
    finish(id, s, p, {'id': id})


def finished(id):
    """head and blobs of a finished person with arms held out, in full precision"""
    f = HOME / 'out' / id / 'full.npz'
    if not f.exists():
        raise Missing(f'nobody called "{id}" has been made. There are: {", ".join(sorted(q.parent.name for q in (HOME / "out").glob("*/full.npz"))) or "none yet"}')
    if 'worn' not in np.load(f).files:  # made before the maker knew of garments
        dyes(id)
    z = np.load(f)
    return json.loads(str(z['head'])), t_pose(z['joint_moves'], {k: z[k] for k in ('x', 'S', 'alpha', 'color', 'normal', 'rough', 'W', 'part', 'worn')})


def write(id):
    """The file for the engine. Its own packer makes it small; until it is there the plain kind is written, which the engine reads as well.  ->  bytes, whether each garment is of one piece"""
    from pack import pack
    head, level = finished(id)
    out, plain = HOME / 'out' / id / f'{id}.blobs', HOME / 'out' / id / 'plain.blobs'
    one = {k: v[:1] for k, v in level.items()}  # coarser levels are made when a game loads
    pack(plain, head, [level, one, one])
    packer = Path(os.environ.get('GECAM_PACKER', ROOT / 'tools' / 'dev' / 'blobs-pack.mjs'))
    if packer.exists():
        r = subprocess.run(['node', '--no-warnings', str(packer), str(plain), str(out)], capture_output=True, text=True)
        if r.returncode:
            raise SystemExit(f'the packer refused {plain}:\n{r.stderr or r.stdout}')
        say('   ' + r.stdout.strip().replace('\n', '\n   '))
        whole = 'NOT OF ONE PIECE' not in r.stdout
    else:
        whole = True
        out.write_bytes(plain.read_bytes())
        say(f'   {out}: {out.stat().st_size / 1e6:.2f} MB')
    return out.stat().st_size, whole


def look(id, all_=True):
    from look import Someone, check, garments
    head, level = finished(id)
    b = json.loads((HOME / 'work' / id / 'body' / 'body.json').read_text())
    level['weight'] = level['weight'] / 255
    who = Someone(head, level, b['joints'], b['parent'])
    save(HOME / 'out' / id / 'garments.png', garments(who))
    if not all_:
        return
    for name, im in zip(('body', 'close', 'tape'), check(who)):
        save(HOME / 'out' / id / f'{name}.png', im)
    if 'GECAM_CALLED' not in os.environ:  # ./gecam person names them itself, with those of the engine's camera
        say('Look at them, all four, at full size:\n  ' + '\n  '.join(str(HOME / 'out' / id / f'{n}.png') for n in ('body', 'close', 'tape', 'garments')))


def make(what, **flags):
    import setup
    from choose import plan
    w = plan(what, **flags)  # first of all: nothing has been made yet, and what may not be made never is
    gone = setup.missing()
    if gone:
        raise Missing(f'{", ".join(gone)} not there yet.\n  Fix: python tools/person/setup.py')
    import blobs, look, pack  # now, so that nobody can change them half way
    for line in w['said']:
        say(line)
    id, who, own = w['id'], w['who'], w['dressed']
    work = HOME / 'work' / id
    work.mkdir(parents=True, exist_ok=True)
    put_aside(work, w['aside'] + ['body'] * w['other_body'])
    (work / 'who.json').write_text(json.dumps({'what': w['what'], 'body': w['base'], 'note': w['note']}))
    s = Surface(unpack(w['base'], work), stand())
    p = paint_all(s, work, adults.said(who, w['age'], w['note']), own)
    (work / 'painted.pkl').write_bytes(pickle.dumps((s, p), protocol=5))
    s, p = pickle.loads((work / 'painted.pkl').read_bytes())  # on from what was kept, so that `blobs` later on starts from the very same
    size, whole = finish(id, s, p, {'id': id})
    d = {**s.body.data, 'age': w['age'], **({} if own else {'wear': 'civil' if whole else 'none'})}  # none: no game ever dyes him
    (HOME / 'out' / id / 'entry.json').write_text(json.dumps({id: {'kind': 'person', 'about': w['about'], 'tags': w['tags'], 'files': {'blobs': f'people/{id}.blobs'}, 'bytes': size, 'data': d, 'licence': 'MIT', 'author': 'gecam; body: Microsoft Rocketbox',
                                                              'source': 'tools/person; body: https://github.com/microsoft/Microsoft-Rocketbox'}}, indent=1))
    return id


def main(argv):
    flags, rest = {}, []
    it = iter(argv)
    for a in it:
        if a.startswith('--'):
            k, _, v = a[2:].partition('=')
            if k not in ('id', 'body', 'note', 'again'):
                raise Missing(f'--{k} was not understood.\n\n{HELP}')
            flags[k] = v or next(it, '')
        else:
            rest.append(a)
    if not rest or rest[0] in ('help', '-h'):
        return print(HELP)
    if rest[0] in ('look', 'pack', 'blobs', 'dyes'):
        if not rest[1:]:
            raise Missing(f'{rest[0]} whom?\n  Fix: python tools/person/person.py {rest[0]} trucker_joe')
        for id in rest[1:]:
            {'look': look, 'pack': write, 'blobs': again_blobs, 'dyes': dyes_again}[rest[0]](id)
        return
    make(' '.join(rest), **flags)


if __name__ == '__main__':
    try:
        main(sys.argv[1:])
    except Missing as e:
        raise SystemExit(f'gecam person: {e}')
    except photos.Spoilt as e:
        raise SystemExit(f'gecam person: a photograph went wrong: {e}.\n  Fix: look at it in {HOME / "work"}, and take it again: the same command with --again sides, corners, head or hand')

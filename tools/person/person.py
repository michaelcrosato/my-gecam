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

import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
HOME = Path(os.environ.get('GECAM_PERSON', ROOT / '.cache' / 'person'))
NET, FACE = HOME / 'weights' / 'multi.onnx', HOME / 'weights' / 'face' / 'face_landmarker.task'
sys.path.insert(0, str(HERE))

import face
import photos
import see
from body import Body, Camera, Surface, drawn, stand, unit
from paint import begin, strange
from photos import Missing
from shape import View, fit, hold, steady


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


def shoot(work, sheet, text, guide, others=()):
    guide = sheet.join(guide)
    guide = guide if guide.dtype == np.uint8 else (np.clip(guide, 0, 1) * 255 + 0.5).astype(np.uint8)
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
    raw = shoot(work, A, photos.ask_sides(who, texture, s.body.data.get('wear', 'civil')), [drawn(s, c)[0] for c in A.cameras])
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
    raw = shoot(work, B, photos.ask_corners(who), [p.picture(c, 2)[0] for c in B.cameras], [work / 'sides' / 'photo.png'])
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
    raw = shoot(work, H, photos.ask_head(who), [p.picture(c, 2)[0] for c in H.cameras], [work / 'sides' / 'photo.png'])
    vh = views_of(s, H, raw, work / 'head', share=H.cameras[0].f / A.cameras[0].f)
    say('4. hands', clock())
    G = photos.hand_sheet(s)
    raw = shoot(work, G, photos.ask_hand(who), [p.picture(c, 2, only=G.only)[0] for c in G.cameras], [work / 'sides' / 'photo.png'])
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
    """the library's body as plain files"""
    to = work / 'body'
    if not (to / 'body.json').exists():
        subprocess.run(['node', str(HERE / 'body.mjs'), id, str(to)], check=True, cwd=ROOT)
    return Body(to)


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
    say('   parts: ' + ', '.join(f'{n} {(a.part == k).mean():.0%}' for k, n in enumerate(('clothes', 'face', 'hair', 'mouth', 'lid', 'hand', 'skin', 'shoes')) if (a.part == k).any()))
    tri = s.place[s.I]
    inside = (a.part[tri] == MOUTH).sum(1) >= 2
    f, w, gap = scatter(s, a.wish, many - 750, only=~inside)
    t = tri[f]
    x = (s.X[t] * w[..., None]).sum(1)
    color, _ = p.at(t, w, face=f)
    look, _ = p.at(t, w, what='nrm')
    N = unit((s.normals()[t] * w[..., None]).sum(1))
    dense, tear = (a.dense[t] * w).sum(1), (a.tear[t] * w).sum(1)
    size = gap * np.sqrt(dense) * 0.62
    most = np.log(np.maximum((a.largest[t] * w).sum(1), 1.05 * gap * 0.62) / size)  # never so small that the skin has holes
    B = Blobs(x, N, size, color, low=np.minimum(-1.6 + 1.3 * np.clip((tear - 1.15) / 0.5, 0, 1), most - 0.3), high=np.minimum(most, 1.0))
    targets = []
    for v, W in zip(p.views, p.W):
        hit = v.face >= 0
        weight = np.zeros(v.face.shape, np.float32)
        weight[hit] = (W[tri[v.face[hit]]] * v.bary[hit]).sum(1)
        targets.append(Target(v.c, v.on, weight, v.cover, own=None if v.only is None else torch.from_numpy(v.only[f].astype(np.float32))))
    B.both[:] = torch.from_numpy(a.part[t[np.arange(len(t)), w.argmax(1)]] == HAIR)
    poses = in_motion(s, a, p, f, w)
    say(f'   {len(f)} blobs, {np.percentile(gap, 5) * 1000:.1f} to {np.percentile(gap, 95) * 1000:.1f} mm apart, against {len(targets)} photographs and {len(poses)} pictures in motion')
    sharpen(B, targets + poses, steps, say)
    with torch.no_grad():
        x, S, alpha, color = (v.numpy().astype(np.float64) for v in B())
    born = B.born.numpy()
    W, part, rough = on_surface(s, a, f[born], w[born])
    look = unit(look[born])
    N = N[born]
    look = unit(np.where((look * N).sum(1, keepdims=True) < 0.1, N, look))
    out = dict(x=x, S=S, alpha=alpha, color=color, normal=look, rough=rough, W=W, part=part)
    more = [out, *mouth(s, p, a, inside), *lids(s, p, a)]
    return {k: np.concatenate([m[k] for m in more]) for k in out}, a


def discs(x, n, size, color, W, part, rough, alpha=0.95):
    """flat round blobs, made by hand"""
    size = np.broadcast_to(size, len(x))[:, None, None]
    S = size ** 2 * (np.eye(3) - n[:, :, None] * n[:, None]) + (0.2 * size) ** 2 * n[:, :, None] * n[:, None]
    return dict(x=x, S=S, alpha=np.full(len(x), alpha), color=np.clip(color, 0, 1), normal=n, rough=np.broadcast_to(rough, len(x)).astype(float), W=W, part=np.broadcast_to(part, len(x)).astype(int))


def mouth(s, p, a, inside, flesh=460, teeth=80):
    """What one sees when it opens: a dark hole behind the lips and two pale rows in it. No photo looked in there, so the bending may have left it crooked: it is the
    mouth of the library's head as it was made, carried along with the lips."""
    from blobs import MOUTH, ROUGH, scatter
    if inside.sum() < 20:
        return []
    J, I, X, third = s.body.J, s.place[s.I], s.first, np.full((1, 3), 1 / 3)
    lip = (s.joints[J['lipTop']] + s.joints[J['lipBottom']]) / 2
    ring = (a.name == 'head') & (np.linalg.norm(X - lip, axis=1) < 0.025) & (a.exposed > 0.1)
    if not ring.any():  # nobody can see it
        return []
    step = (s.X - X)[ring].mean(0)
    ids = np.nonzero(inside)[0]
    hard = np.zeros(len(I), bool)
    hard[ids] = s.texture(ids, np.repeat(third, len(ids), 0))[:, :3].min(1) > 0.42
    turned_to = unit(np.cross(X[I[:, 1]] - X[I[:, 0]], X[I[:, 2]] - X[I[:, 0]]))
    hangs = (np.isin(s.V['J'], [J['jaw']]) * s.V['W']).sum(1)[s.I].mean(1)
    # the flesh
    f, w, gap = scatter(s, np.ones(len(s.X)), flesh, only=inside & ~hard)
    x, n = (X[I[f]] * w[..., None]).sum(1) + step + [0, 0, -0.0015], unit((s.normals(X)[I[f]] * w[..., None]).sum(1))
    red = (a.name == 'head') & (np.linalg.norm(X - s.joints[J['lipBottom']], axis=1) < 0.012) & (a.exposed > 0.1)
    lips = np.median(p.color[red], 0) if red.any() else np.array([0.55, 0.35, 0.33])
    deep = np.clip((lip[2] + step[2] - x[:, 2] - 0.004) / 0.03, 0, 1)[:, None] ** 0.6
    color = lips * [0.55, 0.42, 0.42] * (1 - deep) + np.array([0.09, 0.035, 0.032]) * deep
    size = np.where(deep[:, 0] > 0.4, 0.65 * gap, np.minimum(0.6 * gap, 0.0024))
    d, _ = cKDTree(s.X[(a.name == 'head') & (a.exposed > 0.1)]).query(x)
    size, ok = np.minimum(size, 0.6 * d), d > 0.0025  # nothing may stick out through the skin
    out = [discs(x[ok], n[ok], size[ok], color[ok], on_surface(s, a, f, w)[0][ok], MOUTH, ROUGH[MOUTH])]
    # The teeth, spread evenly over what faces the lips. The library lets the lower ones hang half on the skull: here each row is one piece. The upper ones may show below the lip.
    rng, bone = np.random.default_rng(5), np.eye(len(J))
    for row, W, down in ((hangs <= 0.1, bone[J['head']], 0.0025), (hangs > 0.1, 0.25 * bone[J['head']] + 0.75 * bone[J['jaw']], 0)):
        t = np.nonzero(hard & row & (turned_to[:, 2] > 0.15))[0]
        if len(t) < 6:
            continue
        size = np.linalg.norm(np.cross(X[I[t, 1]] - X[I[t, 0]], X[I[t, 2]] - X[I[t, 0]]), axis=1)
        t = rng.choice(t, 4000, p=size / size.sum())
        w = rng.dirichlet(np.ones(3), 4000)
        q = (X[I[t]] * w[..., None]).sum(1)
        pick, far = [int(q[:, 2].argmax())], np.full(len(q), 9.0)
        while len(pick) < teeth:  # always the place that is farthest from all chosen ones
            far = np.minimum(far, np.linalg.norm(q - q[pick[-1]], axis=1))
            pick.append(int(far.argmax()))
        x = q[pick] + step + [0, -down, 0.0005]
        back = np.clip((lip[2] + step[2] - x[:, 2] - 0.006) / 0.03, 0, 1)[:, None]
        out.append(discs(x, unit(turned_to[t[pick]] + [0, 0, 0.5]), 0.62 * far.max() * 1.25, np.array([0.60, 0.55, 0.48]) * (1 - 0.7 * back), np.repeat(W[None], teeth, 0).astype(np.float32), MOUTH, ROUGH[MOUTH]))
    return out


def lids(s, p, a, many=26):
    """The lids are skin like the rest of the face and come down with their joint. What is added are the lashes along their edge, which close the last gap: there
    only as far as the eye is shut."""
    from blobs import LID, ROUGH
    J, out = s.body.J, []
    if 'eyes' not in s.names:
        return out
    front = Camera(0, 900, 400, 5000, middle=(s.joints[J['leftEye']] + s.joints[J['rightEye']]) / 2 + [0, 0, 0.03])
    face, bary, _ = s.seen(front)
    name = np.array([*s.names, ''])[np.where(face >= 0, s.V['part'][s.I[face, 0]], -1)]
    look, up = p.picture(front)[0], s.normals()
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
        for down, size in ((0.0004, 0.0010), (0.0016, 0.0009)):
            out.append(discs(x + [0, -down, 0.0007], unit(n + [0, 0, 1.0]), size, np.repeat(dark[None], many, 0), W, LID, ROUGH[LID], 0.9))
    return out


def t_pose(moves, l):
    """from the way the person stood for the photographs (moves: a 4x4 for each joint) to arms held out, exactly undoing what the engine does with four joints"""
    from pack import shares
    joint, weight = shares(l['W'])
    A = np.einsum('nk,nkab->nab', weight / 255, moves[joint][:, :, :3])
    back = np.linalg.inv(A[:, :, :3])
    return dict(x=np.einsum('nab,nb->na', back, l['x'] - A[:, :, 3]), S=back @ l['S'] @ back.transpose(0, 2, 1), alpha=l['alpha'], color=l['color'], normal=unit(np.einsum('nab,nb->na', back, l['normal'])),
                rough=l['rough'], joint=joint, weight=weight, part=l['part'].astype(np.uint8))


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
  python tools/person/person.py "a stout trucker of 55, quilted waistcoat, cap" --id trucker_joe      somebody new
  python tools/person/person.py look trucker_joe                     the check pictures again          (pack: the file; blobs: the blobs, from the photographs that are there)

  --id name      what the new person is called          --body id      which body of the library to start from (else the closest in sex, age, build and outline)
  --note "..."   something more to ask of the photographs, for example "his jacket is open"
  --again step   photographs anew: sides (and all that follow from them), corners (the same), head or hand (the old ones are kept beside it)

About ten minutes, four pictures of Codex. LOOK at what it names in the end: body.png, close.png and tape.png. If a photograph went wrong, take it again.
Everything lies in .cache/person/: work/<id> the photographs, out/<id> the finished file <id>.blobs, the same in full precision (full.npz), and the check pictures."""


def finish(id, s, p, extra):
    """from the painted body to the file and its check pictures"""
    out = HOME / 'out' / id
    out.mkdir(parents=True, exist_ok=True)
    t = time.time()
    say('5. blobs')
    fine, a = soften(s, p)
    head = about(s, a, fine, extra)
    np.savez_compressed(out / 'full.npz', head=json.dumps(head), joint_moves=s.toT, **{k: (v.astype(np.float32) if v.dtype == np.float64 else v) for k, v in fine.items()})
    size = write(id)
    say(f'   {len(fine["x"])} blobs [{time.time() - t:.0f} s]')
    look(id)
    return size, len(fine['x'])


def again_blobs(id):
    """the blobs again from the painted body, without photographs"""
    f = HOME / 'work' / id / 'painted.pkl'
    if not f.exists():
        raise Missing(f'"{id}" has not been painted yet.\n  Fix: python tools/person/person.py {id}')
    photos.take(say)
    s, p = pickle.loads(f.read_bytes())
    if not hasattr(s, 'first'):
        s.first = Surface(s.body, stand()).X
    finish(id, s, p, {'id': id})


def finished(id):
    """head and blobs of a finished person with arms held out, in full precision"""
    f = HOME / 'out' / id / 'full.npz'
    if not f.exists():
        raise Missing(f'nobody called "{id}" has been made. There are: {", ".join(sorted(q.parent.name for q in (HOME / "out").glob("*/full.npz"))) or "none yet"}')
    z = np.load(f)
    return json.loads(str(z['head'])), t_pose(z['joint_moves'], {k: z[k] for k in ('x', 'S', 'alpha', 'color', 'normal', 'rough', 'W', 'part')})


def write(id):
    """The file for the engine. Its own packer makes it small; until it is there the plain kind is written, which the engine reads as well."""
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
        say('   ' + r.stdout.strip())
    else:
        out.write_bytes(plain.read_bytes())
        say(f'   {out}: {out.stat().st_size / 1e6:.2f} MB')
    return out.stat().st_size


def look(id):
    from look import Someone, check
    head, level = finished(id)
    b = json.loads((HOME / 'work' / id / 'body' / 'body.json').read_text())
    level['weight'] = level['weight'] / 255
    for name, im in zip(('body', 'close', 'tape'), check(Someone(head, level, b['joints'], b['parent']))):
        save(HOME / 'out' / id / f'{name}.png', im)
    say('Look at them, all three, at full size:\n  ' + '\n  '.join(str(HOME / 'out' / id / f'{n}.png') for n in ('body', 'close', 'tape')))


def make(what, id=None, body=None, note='', again=None):
    import setup
    from choose import closest, library
    gone = setup.missing()
    if gone:
        raise Missing(f'{", ".join(gone)} not there yet.\n  Fix: python tools/person/setup.py')
    import blobs, look, pack  # now, so that nobody can change them half way
    people = library()
    index = json.loads((ROOT / 'library/index/people.json').read_text())
    was = HOME / 'work' / what / 'who.json'
    if what not in people and was.exists():  # made from a sentence before: the same once more
        old = json.loads(was.read_text())
        id, what, body, note = what, old['what'], body or old['body'], note or old['note']
    if what in index:
        if what not in people:
            raise Missing(f'"{what}" stays as it is: children, teenagers and creatures are not made this way, and who was made from a sentence needs that sentence again.')
        id, base, dressed = id or what, body or what, body is None
        who = people[what]['about'].split('. ')[0].rstrip('.') + '.'  # what comes after are roles
    else:
        if ' ' not in what.strip():
            raise Missing(f'the library has no person "{what}".\n  Fix: ./gecam find --kind person, or describe somebody in a sentence: "a woman of 60 in a raincoat"')
        base, want, others = closest(what)
        if want['age'] is not None and want['age'] < 18:
            raise Missing('only adults are made this way. Children and teenagers of the library stay as they are.')
        if not id:
            id = '_'.join(w for w in ''.join(c if c.isalnum() else ' ' for c in what.lower()).split() if w not in ('a', 'an', 'the', 'in', 'of', 'with', 'and', 'about'))[:28].strip('_')
        base, who, dressed = body or base, what, False
        say(f'"{what}": starting from the body of {base} (others that would do: {", ".join(o for o in others if o != base)}; --body takes another one)')
    if not id.replace('_', '').isalnum() or id != id.lower():
        raise Missing(f'"{id}" is no good name.\n  Fix: --id with small letters, digits and _: --id trucker_ann')
    work = HOME / 'work' / id
    work.mkdir(parents=True, exist_ok=True)
    if not dressed:
        (work / 'who.json').write_text(json.dumps(dict(what=what, body=base, note=note)))
    if again:
        steps = ('sides', 'corners', 'head', 'hand')
        if again not in steps:
            raise Missing(f'--again {again} is none of the steps: {", ".join(steps)}')
        for k in steps[steps.index(again):] if again in steps[:2] else (again,):  # head and hand show nothing of each other
            if (work / k).exists():
                n = 1
                while (work / f'{k}-old{n}').exists():
                    n += 1
                (work / k).rename(work / f'{k}-old{n}')
    s = Surface(unpack(base, work), stand())
    p = paint_all(s, work, f'{who}{"" if who.rstrip().endswith(".") else "."} {note}'.strip(), dressed)
    (work / 'painted.pkl').write_bytes(pickle.dumps((s, p), protocol=5))
    d = dict(s.body.data)
    if not dressed:
        d.update({k: v for k, v in (('age', want['age']), ('wear', 'civil')) if v})
    size, n = finish(id, s, p, {'id': id})
    (HOME / 'out' / id / 'entry.json').write_text(json.dumps({id: {'kind': 'person', 'about': who, 'files': {'blobs': f'people/{id}.blobs'}, 'bytes': size, 'data': d, 'body': base, 'licence': 'MIT', 'author': 'gecam; body: Microsoft Rocketbox',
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
    if rest[0] in ('look', 'pack', 'blobs') and len(rest) == 2:
        return {'look': look, 'pack': write, 'blobs': again_blobs}[rest[0]](rest[1])
    make(' '.join(rest), **flags)


if __name__ == '__main__':
    try:
        main(sys.argv[1:])
    except Missing as e:
        raise SystemExit(f'gecam person: {e}')
    except photos.Spoilt as e:
        raise SystemExit(f'gecam person: a photograph went wrong: {e}.\n  Fix: look at it in {HOME / "work"}, and take it again: the same command with --again sides, corners, head or hand')

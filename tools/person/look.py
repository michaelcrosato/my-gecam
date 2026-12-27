"""Pictures of a finished person, so that whoever made it can judge it: from all sides, in movements of the engine, head and hands close up."""
import copy
import json
import subprocess
import tempfile
from pathlib import Path

import cv2
import numpy as np

from blobs import HAIR, LID, MOUTH, shot
from body import Camera, turned, unit

HERE = Path(__file__).resolve().parent


class Someone:
    """a person from a .blobs file, that can be bent"""

    def __init__(self, head, level, joints, parent):
        self.h, self.l, self.J, self.parent = head, level, {n: i for i, n in enumerate(joints)}, parent
        self.rest = np.array(head['rest']).reshape(-1, 3)
        self.at = np.zeros_like(self.rest)
        for i, up in enumerate(parent):
            self.at[i] = self.rest[i] + (self.at[up] if up >= 0 else 0)

    def bend(self, q=None, turns=None, hips=None, slide=None):
        """q: a turn (x, y, z, w) per joint, or turns: {joint: axis-angle}; slide: {joint: offset} for the face  ->  places, shapes, directions, joints"""
        n = len(self.rest)
        R = np.repeat(np.eye(3)[None], n, 0)
        if q is not None:
            x, y, z, w = np.array(q).reshape(-1, 4).T
            s = np.sqrt(x * x + y * y + z * z + w * w)
            x, y, z, w = x / s, y / s, z / s, w / s
            R = np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], -1).reshape(-1, 3, 3)
        for k, v in (turns or {}).items():
            R[self.J[k]] = turned(np.array([v]))[0] @ R[self.J[k]]
        t = self.rest.copy()
        if hips is not None:
            t[0] = hips
        for k, v in (slide or {}).items():
            t[self.J[k]] += v
        G = np.zeros((n, 4, 4))
        for i, up in enumerate(self.parent):
            T = np.eye(4)
            T[:3, :3], T[:3, 3] = R[i], t[i]
            G[i] = G[up] @ T if up >= 0 else T
        P = G[:, :3, 3].copy()
        G[:, :3, 3] -= np.einsum('nab,nb->na', G[:, :3, :3], self.at)
        l = self.l
        A = np.einsum('nk,nkab->nab', l['weight'], G[l['joint']][:, :, :3])
        return np.einsum('nab,nb->na', A[:, :, :3], l['x']) + A[:, :, 3], A[:, :, :3] @ l['S'] @ A[:, :, :3].transpose(0, 2, 1), unit(np.einsum('nab,nb->na', A[:, :, :3], l['normal'])), P

    def picture(self, camera, pose=None, mouth=0.0, lids=0.0, back=0.74, light=None, **bent):
        """as the engine draws it: what looks away from the lens is left out. light: a direction it comes from, or None for flat light"""
        x, S, n, _ = pose if pose is not None else self.bend(**bent)
        a = self.l['alpha'] * np.where(self.l['part'] == MOUTH, mouth, np.where(self.l['part'] == LID, lids, 1))
        away = ((n * camera.rays(x)).sum(1) < -0.3) & (self.l['part'] != HAIR)
        a = np.where(away, 0, a)
        c = self.l['color']
        if light is not None:
            k = np.clip((n @ unit(np.array(light, float)) + 0.15) / 1.15, 0, 1)
            c = np.clip((c ** 2.2 * (0.12 + 1.6 * k[:, None])), 0, 1) ** (1 / 2.2)
        return shot((x, S, a, c), camera, back)[0]


def moments(names):
    """moments of the engine's movements, by name and second"""
    with tempfile.TemporaryDirectory() as d:
        f = Path(d) / 'poses.json'
        subprocess.run(['node', str(HERE / 'poses.mjs'), str(f), *names], check=True)
        return json.loads(f.read_text())


def tape(im, noise=0.012, seed=0):
    """roughly what a camcorder of the time leaves of a picture (only for a quick look: the engine's own camera is the real one)"""
    h, w = im.shape[:2]
    lin = np.clip(im, 0, 1) ** 2.2
    s = h / 480
    y = lin @ np.array([0.3, 0.59, 0.11])
    cb, cr = lin[..., 2] - y, lin[..., 0] - y
    y = cv2.GaussianBlur(y, (0, 0), sigmaX=1.3 * s, sigmaY=0.6 * s)
    y = y + 0.6 * (y - cv2.GaussianBlur(y, (0, 0), sigmaX=2.2 * s, sigmaY=0.01))
    cb, cr = (cv2.GaussianBlur(c, (0, 0), sigmaX=5 * s, sigmaY=1.2 * s) for c in (cb, cr))
    r, b = y + cr, y + cb
    g = (y - 0.3 * r - 0.11 * b) / 0.59
    out = np.clip(np.stack([r, g, b], 2), 0, 1) ** (1 / 2.2)
    rng = np.random.default_rng(seed)
    return np.clip(out + cv2.GaussianBlur(rng.normal(0, 1, (h, w)), (0, 0), sigmaX=1.2, sigmaY=0.5)[..., None] * noise * 1.8, 0, 1)


def relaxed(arm=76):
    a = np.radians(arm)
    return {'leftUpperArm': (0, 0, -a), 'rightUpperArm': (0, 0, a), 'leftLowerArm': (0, -0.25, 0), 'rightLowerArm': (0, 0.25, 0), 'leftHand': (0.15, 0, 0), 'rightHand': (0.15, 0, 0)}


OPEN = dict(turns={'jaw': (0.16, 0, 0)}, slide={'leftLidTop': (0, -0.011, 0), 'rightLidTop': (0, -0.011, 0)})
MOMENTS = {'m': ('m_gestic_talk_neutral_01@2.4', 'm_gestic_talk_excited_01@5.0', 'm_walk_neutral@0.3', 'm_run_neutral@0.2', 'idle_arms_folded@0.5', 'm_sit_chair_idle_neutral_01@1', 'm_wave_01@1.2', 'm_crouch_idle@1'),
           'f': ('f_gestic_talk_neutral_01@2.4', 'f_gestic_talk_angry_01@5.0', 'f_walk_neutral@0.3', 'f_run_neutral@0.2', 'idle_arms_folded@0.5', 'f_sit_chair_idle_neutral_01@1', 'f_wave_01@1.2', 'f_crouch_idle@1')}


def garments(someone, h=900):
    """what a game's dyes take, for games give people other clothes: the top in green, trousers or skirt in blue, shoes in red. All else keeps its colour"""
    s = copy.copy(someone)
    c, worn = s.l['color'], s.l['worn']
    dye = np.array([(0, 0, 0), (0.16, 0.92, 0.24), (0.2, 0.36, 1), (1, 0.18, 0.18)])[worn] * (0.35 + 0.9 * (c @ [0.3, 0.59, 0.11])[:, None])
    s.l = {**s.l, 'color': np.where(worn[:, None] > 0, np.clip(dye, 0, 1), c)}
    tall, w, pose = s.h['height'], int(h * 0.56), s.bend(turns=relaxed())
    return np.hstack([title(s.picture(Camera(t, w, h, h / (tall * 1.1), middle=(0, tall * 0.51, 0)), pose), n) for t, n in ((0, 'green: top, blue: trousers or skirt, red: shoes'), (90, 'left'), (180, 'back'), (270, 'right'))])


def title(im, text):
    im = (np.clip(im, 0, 1) * 255 + 0.5).astype(np.uint8)
    im = np.ascontiguousarray(im)
    cv2.putText(im, text, (8, im.shape[0] - 10), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (30, 30, 30), 1, cv2.LINE_AA)
    return im


def check(someone, h=620):
    """three sheets: the figure from all sides and in movement; head and hands close up; the same on tape"""
    s, tall = someone, someone.h['height']
    w, k = int(h * 0.56), h / (tall * 1.1)
    mid = (0, tall * 0.51, 0)
    pose = s.bend(turns=relaxed())
    row1 = [title(s.picture(Camera(t, w, h, k, middle=mid), pose), n) for t, n in ((0, 'front'), (45, 'half left'), (90, 'left'), (180, 'back'), (270, 'right'), (315, 'half right'))]
    lamp = [title(s.picture(Camera(20, w, h, k, middle=mid), pose, back=0.05, light=l), n) for l, n in (((0.9, 0.5, 0.6), 'lamp from the side'), ((0, 0.2, 1), 'lamp at the lens'))]
    m, names = moments(MOMENTS[s.h['sex']]), MOMENTS[s.h['sex']]
    row2 = []
    for i, n in enumerate(names):
        q = m[n]
        hips = np.array(q['hips']) * s.h['hip']
        p = s.bend(q=q['q'], hips=hips)
        c = p[3][s.J['hips']] * [1, 0, 1] + [0, (p[0][:, 1].max() + p[0][:, 1].min()) / 2, 0]
        row2.append(title(s.picture(Camera((0, 30, 60, 40, 15, 50, 0, 40)[i], w, h, k, middle=c), p), n.split('@')[0]))
    # what gives cloth away: arms as high as they go, from the front, the side, behind and below; a deep crouch
    up = lambda d: {**{side + k: tuple(np.radians(v) * (1, f, f)) for side, f in (('left', 1), ('right', -1)) for k, v in d.items()}}
    high = s.bend(turns=up({'Shoulder': (0, 0, 12), 'UpperArm': (0, 0, 50), 'LowerArm': (0, -15, 0)}))
    low = s.bend(turns={**up({'UpperArm': (0, -50, -45), 'LowerArm': (0, -60, 0), 'UpperLeg': (-110, 0, 12), 'LowerLeg': (130, 0, 0), 'Foot': (-20, 0, 0)}), 'spine': (0.25, 0, 0)})
    top = high[3][s.J['upperChest']] * [1, 0, 1] + [0, tall * 0.66, 0]
    row3 = [title(s.picture(Camera(t, w, h, h / (tall * 0.95), middle=top, lift=l), high), n) for t, l, n in ((0, 0, 'arms up'), (50, 0, 'half left'), (90, -15, 'left, from below'), (180, 0, 'back'), (20, -45, 'from below'))]
    c = low[3][s.J['hips']] * [1, 0, 1] + [0, (low[0][:, 1].max() + low[0][:, 1].min()) / 2, 0.15]
    row3 += [title(s.picture(Camera(t, w, h, h / (tall * 0.75), middle=c, lift=l), low), n) for t, l, n in ((25, 0, 'crouching'), (90, 0, 'left'), (0, 30, 'from above'))]
    body = np.vstack([np.hstack([*row1, *lamp]), np.hstack(row2), np.hstack(row3)])
    n = h
    at = pose[3][s.J['head']] + [0, 0.07, 0.02]
    span = 0.42
    heads = [title(s.picture(Camera(t, n, n, n / span, middle=at, lift=l), pose), q) for t, l, q in ((0, 0, 'head'), (40, 5, 'half left'), (90, 0, 'left'), (180, 0, 'back'))]
    p = s.bend(turns={**relaxed(), **OPEN['turns']}, slide=OPEN['slide'])
    heads.append(title(s.picture(Camera(10, n, n, n / 0.3, middle=at + [0, -0.01, 0]), p, mouth=1, lids=1), 'mouth open, eyes shut'))
    hands = []
    for side, turns in (('left', (90, 0, 270)), ('right', (270, 0))):
        c = pose[3][s.J[side + 'MiddleProximal']]
        hands += [title(s.picture(Camera(t, n, n, n / 0.3, middle=c), pose), side + ' hand') for t in turns]
    close = np.vstack([np.hstack(heads), np.hstack(hands)])
    # on tape: 480 lines, a man at three metres
    tapes = [s.picture(Camera(t, 640, 480, 480 / 1.15, middle=mid + np.array([0, tall * 0.2, 0]), far=3), pose, back=0.45, light=l) for t, l in ((12, None), (12, (0.8, 0.6, 0.6)), (12, (0.05, 0.1, 1)), (200, None))]
    p = s.bend(q=m[names[0]]['q'], hips=np.array(m[names[0]]['hips']) * s.h['hip'])
    tapes.append(s.picture(Camera(-20, 640, 480, 480 / 1.15, middle=mid + np.array([0, tall * 0.2, 0]), far=3), p, back=0.45))
    return body, close, np.hstack([(tape(t, seed=i) * 255).astype(np.uint8) for i, t in enumerate(tapes)])

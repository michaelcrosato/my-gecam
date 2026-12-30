"""Harmony4D (MIT, huggingface.co/datasets/Jyun-Ting/Harmony4D): the body poses of two people, frame by frame -> takes that convert.mjs reads. prep_harmony.py [folder ...]   Run in the work folder.
   Their world has z up; 20 pictures a second. Only joints and rotations are kept."""
import os, sys, glob, json
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from safenpy import load_npy
SRC, OUT = 'dl/harmony4d', 'dl/harmony4d/take'; os.makedirs(OUT, exist_ok=True)
J = ['pelvis', 'left_hip', 'right_hip', 'spine1', 'left_knee', 'right_knee', 'spine2', 'left_ankle', 'right_ankle', 'spine3', 'left_foot', 'right_foot', 'neck', 'left_collar', 'right_collar', 'head', 'left_shoulder', 'right_shoulder', 'left_elbow', 'right_elbow', 'left_wrist', 'right_wrist', 'left_hand', 'right_hand']; PAR = [-1, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 9, 9, 12, 13, 14, 16, 17, 18, 19, 20, 21]
def quat(v): a = np.linalg.norm(v, axis=-1, keepdims=True); s = np.where(a < 1e-8, .5, np.sin(a / 2) / np.maximum(a, 1e-8)); return np.concatenate([v * s, np.cos(a / 2)], -1)
def mul(a, b): return np.concatenate([a[..., 3:4] * b[..., :3] + b[..., 3:4] * a[..., :3] + np.cross(a[..., :3], b[..., :3]), a[..., 3:4] * b[..., 3:4] - (a[..., :3] * b[..., :3]).sum(-1, keepdims=True)], -1)
def rot(q, v): t = 2 * np.cross(q[..., :3], v); return v + q[..., 3:4] * t + np.cross(q[..., :3], t)
for d in sorted(sys.argv[1:] or glob.glob(f'{SRC}/*/*/processed_data/smpl')):
    fs = sorted(glob.glob(d + '/*.npy')); name = d.split('/')[-3]; pose, trans, ids = {}, {}, []
    t = np.array([int(os.path.basename(f)[:-4]) for f in fs]); full = np.arange(t.min(), t.max() + 1)
    for f in fs:
        x = load_npy(f)
        for k in x: pose.setdefault(k, {})[int(os.path.basename(f)[:-4])] = (np.concatenate([x[k]['global_orient'], x[k]['body_pose']]), x[k]['joints'][:24], x[k]['betas'])
    for q, k in enumerate(sorted(pose)):
        got = sorted(pose[k]); A = np.array([pose[k][i][0] for i in got], float).reshape(len(got), 24, 3); P = np.array([pose[k][i][1] for i in got], float); L = quat(A)
        W = np.zeros((len(got), 24, 4)); W[:, 0] = L[:, 0]
        for j in range(1, 24): W[:, j] = mul(W[:, PAR[j]], L[:, j])
        off = np.zeros((24, 3))
        for j in range(1, 24): off[j] = np.median(rot(W[:, PAR[j]] * np.array([-1, -1, -1, 1]), P[:, j] - P[:, PAR[j]]), 0)
        C = np.array([-np.sqrt(.5), 0, 0, np.sqrt(.5)]); W = mul(np.broadcast_to(C, W.shape), W); P = np.stack([P[..., 0], P[..., 2], -P[..., 1]], -1); rest = np.zeros((24, 3))
        for j in range(1, 24): rest[j] = rest[PAR[j]] + off[j]
        if len(got) < len(full): # pictures nobody solved
            ix = np.searchsorted(got, full).clip(1, len(got) - 1); a, b = np.array(got)[ix - 1], np.array(got)[ix]; u = ((full - a) / np.maximum(1, b - a)).clip(0, 1)[:, None, None]; B = np.where((W[ix - 1] * W[ix]).sum(-1, keepdims=True) < 0, -W[ix], W[ix]); W = W[ix - 1] * (1 - u) + B * u; W /= np.linalg.norm(W, axis=-1, keepdims=True); P = P[ix - 1] * (1 - u) + P[ix] * u
        n = len(W); out = f'{OUT}/{name}_{"abcd"[q]}'; json.dump({'fps': 20, 'n': n, 'J': J, 'par': PAR, 'ref': {'W': [[0, 0, 0, 1]] * 24, 'P': rest.tolist()}, 'was': name + ' ' + k}, open(out + '.json', 'w')); open(out + '.bin', 'wb').write(W.astype(np.float32).tobytes() + P.astype(np.float32).tobytes())
        jerk = np.linalg.norm(np.diff(P, 3, axis=0), axis=-1).mean() * 8000; print(name, k, n, 'frames', f'{n / 20:.1f} s', 'legs', round(np.linalg.norm(off[4]) + np.linalg.norm(off[7]), 3), 'jerk', round(jerk), 'missing', len(full) - len(got))

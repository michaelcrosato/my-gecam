"""hhtools Parkour Mocap (Apache-2.0, huggingface.co/datasets/YaojieShen/hhtools_parkour_mocap): .pkl -> takes that convert.mjs reads, with the ground they were done on. Run in the work folder.
   The rig has one stiff trunk and no toes: its bend is shared out over spine, chest and neck. What the files say of limbs is only where they point, not how they are turned (they were laid along by the shortest way in the room, so that a
   man who runs along x has his kneecaps at his sides); head, hands and feet do not move at all. Knees and elbows are hinges: a bent one tells the turn, and where it is straight the trunk does. The head keeps looking ahead when the trunk bends."""
import os, re, sys, glob, json
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from safenpy import load_pkl
SRC, OUT = 'dl/parkour', 'dl/parkour/take'; os.makedirs(OUT, exist_ok=True)
N = ['pelvis', 'torso', 'head', 'right_upper_arm', 'right_lower_arm', 'right_hand', 'left_upper_arm', 'left_lower_arm', 'left_hand', 'right_thigh', 'right_shin', 'right_foot', 'left_thigh', 'left_shin', 'left_foot']; PAR = [-1, 0, 1, 1, 3, 4, 1, 6, 7, 0, 9, 10, 0, 12, 13]
OFF = np.array([[0, 0, 0], [0, 0, .236151], [0, 0, .223894], [-.02405, -.18311, .2435], [0, -.274788, 0], [0, -.258947, 0], [-.02405, .18311, .2435], [0, .274788, 0], [0, .258947, 0], [0, -.084887, 0], [0, 0, -.421546], [0, 0, -.40987], [0, .084887, 0], [0, 0, -.421546], [0, 0, -.40987]])
def mul(a, b): return np.concatenate([a[..., 3:4] * b[..., :3] + b[..., 3:4] * a[..., :3] + np.cross(a[..., :3], b[..., :3]), a[..., 3:4] * b[..., 3:4] - (a[..., :3] * b[..., :3]).sum(-1, keepdims=True)], -1)
def rot(q, v): t = 2 * np.cross(q[..., :3], v); return v + q[..., 3:4] * t + np.cross(q[..., :3], t)
def lerp(a, b, u): b = np.where((a * b).sum(-1, keepdims=True) < 0, -b, b); r = a * (1 - u) + b * u; return r / np.linalg.norm(r, axis=-1, keepdims=True)
def unit(v): return v / np.maximum(1e-9, np.linalg.norm(v, axis=-1, keepdims=True))
def dot(a, b): return (a * b).sum(-1, keepdims=True)
def arc(a, b): c = np.concatenate([np.cross(a, b), 1 + dot(a, b)], -1); return c / np.maximum(1e-9, np.linalg.norm(c, axis=-1, keepdims=True))
def soft(x, s): k = np.exp(-.5 * (np.arange(-3 * s, 3 * s + 1) / s) ** 2); k /= k.sum(); p = np.pad(x, ((3 * s, 3 * s), (0, 0)), 'edge'); return np.stack([np.convolve(p[:, i], k, 'valid') for i in range(x.shape[1])], 1)
def turned(axis, front, rest): # the turn that brings `rest` onto axis, and "ahead" (x) as near to front as that allows
    a = unit(axis); b = unit(front - a * dot(front, a)); r = np.asarray(rest, float); x = np.array([1., 0, 0]); m = np.stack([a, b, np.cross(a, b)], -1) @ np.stack([r, x, np.cross(r, x)], -1).T; t = np.trace(m, axis1=1, axis2=2); c = np.argmax(np.stack([t, m[:, 0, 0], m[:, 1, 1], m[:, 2, 2]], 1), 1); q = np.zeros((len(m), 4))
    for i in range(4):
        w = c == i; k = m[w]
        if not w.any(): continue
        if i == 0: v = np.stack([k[:, 2, 1] - k[:, 1, 2], k[:, 0, 2] - k[:, 2, 0], k[:, 1, 0] - k[:, 0, 1], 1 + t[w]], 1)
        else: e, g, h = i - 1, i % 3, (i + 1) % 3; v = np.zeros((len(k), 4)); v[:, e] = 1 + k[:, e, e] - k[:, g, g] - k[:, h, h]; v[:, g] = k[:, g, e] + k[:, e, g]; v[:, h] = k[:, e, h] + k[:, h, e]; v[:, 3] = k[:, h, g] - k[:, g, h]
        q[w] = v / np.linalg.norm(v, axis=1, keepdims=True)
    q[1:] *= np.cumprod(np.where((q[1:] * q[:-1]).sum(1) < 0, -1, 1))[:, None]; return q
def limb(Wp, a, b, c, rest, knee): # both bones of a leg or an arm, from three places and the trunk
    d1, d2 = unit(b - a), unit(c - b); r = np.broadcast_to(np.asarray(rest, float), d1.shape); f0 = rot(mul(Wp, arc(r, rot(Wp * np.array([-1, -1, -1, 1]), d1))), np.broadcast_to([1., 0, 0], d1.shape)); off = d2 - d1 * dot(d1, d2); u = np.clip((np.linalg.norm(off, axis=1, keepdims=True) - .15) / .35, 0, 1); u = u * u * (3 - 2 * u)
    f = soft(f0 * (1 - u) + unit(off) * (-1 if knee else 1) * u, 5); f = unit(f - d1 * dot(f, d1)); h = np.cross(d1, f); h = unit(h - d2 * dot(h, d2)); return turned(d1, f, rest), turned(d2, np.cross(h, d2), rest)
KIND = {'PKO001': 'box_low', 'PKO002': 'box_mid', 'PKO003': 'box_high', 'PKO014': 'box_wide', 'PKO004': 'ramp_lowest', 'PKO005': 'ramp_low', 'PKO006': 'ramp_mid', 'PKO007': 'ramp_high', 'PKO012': 'ramp_high2', 'PKO008': 'slope', 'PKO009': 'slope_high', 'PKO010': 'incline', 'PKO011': 'incline_flip', 'PKO013': 'beam', 'PKO015': 'run'}
FLIP = {'侧空翻': 'side_flip', '毽子': 'kipup_back_flip', '后空翻': 'back_flip', '前空翻': 'front_flip', '踢月': 'tornado_kick'}
J = ['pelvis', 'spine1', 'spine2', 'spine3', 'neck', 'head', 'left_collar', 'right_collar', 'left_shoulder', 'right_shoulder', 'left_elbow', 'right_elbow', 'left_wrist', 'right_wrist', 'left_hip', 'right_hip', 'left_knee', 'right_knee', 'left_ankle', 'right_ankle']; names = []
for f in sorted(glob.glob(f'{SRC}/D0429*/*.pkl')):
    d = load_pkl(open(f, 'rb').read()); m = load_pkl(d['motion_data']); land = load_pkl(d['terrain_data']) if d.get('terrain_data') else None; base = os.path.basename(f)[:-4]; code = re.search(r'PKO\d+', base); idx = base.split('_')[-1]
    kind = KIND[code.group(0)] if code else next((v for k, v in FLIP.items() if k in base), 'flat'); name = f'{kind}_{idx}'
    n = len(m['root_pos']); W = [None] * 15; P = [None] * 15; W[0] = m['root_rot'].astype(float); P[0] = m['root_pos'].astype(float); W[0] /= np.linalg.norm(W[0], axis=-1, keepdims=True)
    for j in range(1, 15): p = PAR[j]; q = m['joint_rot'][:, j - 1].astype(float); q /= np.maximum(1e-6, np.linalg.norm(q, axis=-1, keepdims=True)); W[j] = mul(W[p], q); P[j] = P[p] + rot(W[p], np.tile(OFF[j], (n, 1)))
    w = dict(zip(N, W)); p = dict(zip(N, P)); T = w['torso']
    for s, g in (('left', 1.), ('right', -1.)): w[s + '_thigh'], w[s + '_shin'] = limb(w['pelvis'], p[s + '_thigh'], p[s + '_shin'], p[s + '_foot'], [0, 0, -1.], True); w[s + '_foot'] = w[s + '_shin']; w[s + '_upper_arm'], w[s + '_lower_arm'] = limb(T, p[s + '_upper_arm'], p[s + '_lower_arm'], p[s + '_hand'], [0, g, 0], False); w[s + '_hand'] = w[s + '_lower_arm']
    ahead, up = rot(T, np.tile([1., 0, 0], (n, 1))), rot(T, np.tile([0, 0, 1.], (n, 1))); lift = soft((np.clip(np.arcsin(np.clip(-ahead[:, 2], -1, 1)) - .1, 0, .9) * .75 * np.clip(up[:, 2] / .5, 0, 1))[:, None], 8)[:, 0]; H = mul(T, np.stack([0 * lift, -np.sin(lift / 2), 0 * lift, np.cos(lift / 2)], -1)); Wj = [w['pelvis'], lerp(w['pelvis'], T, .35), lerp(w['pelvis'], T, .7), T, lerp(T, H, .5), H]
    for s in ('left', 'right'): # shoulders follow a raised arm a little
        a = rot(w[s + '_upper_arm'], np.tile([0, 1. if s == 'left' else -1., 0], (n, 1))); loc = rot(T * np.array([-1, -1, -1, 1]), a); up = np.clip(loc[:, 2], -.3, 1) * .32; fwd = np.clip(loc[:, 0], -.6, 1) * .2; sg = 1 if s == 'left' else -1; q = np.stack([up * sg, 0 * up, -fwd * sg, 0 * up + 2], -1); q /= np.linalg.norm(q, axis=-1, keepdims=True); Wj.append(mul(T, q))
    for a, b in (('_upper_arm', '_lower_arm'),): Wj += [w['left' + a], w['right' + a], w['left' + b], w['right' + b], w['left_hand'], w['right_hand']]
    Wj += [w['left_thigh'], w['right_thigh'], w['left_shin'], w['right_shin'], w['left_foot'], w['right_foot']]
    z = np.zeros((n, 3)); Pj = [p['pelvis'], z, z, p['torso'], z, p['head'], z, z, p['left_upper_arm'], p['right_upper_arm'], p['left_lower_arm'], p['right_lower_arm'], p['left_hand'], p['right_hand'], p['left_thigh'], p['right_thigh'], p['left_shin'], p['right_shin'], p['left_foot'], p['right_foot']]
    W4 = np.stack(Wj, 1)[..., [1, 2, 0, 3]]; P3 = np.stack(Pj, 1)[..., [1, 2, 0]] # theirs: x ahead, y left, z up. Ours: x left, y up, z ahead
    good = np.linalg.norm(m['root_pos'][:, :2], axis=1) > 1e-6; s0 = int(np.argmax(good)); W4, P3 = W4[s0:], P3[s0:]; rest = {'pelvis': 0, 'left_hip': 12, 'right_hip': 9, 'left_knee': 13, 'right_knee': 10, 'left_ankle': 14, 'right_ankle': 11, 'left_shoulder': 6, 'right_shoulder': 3, 'left_elbow': 7, 'right_elbow': 4, 'left_wrist': 8, 'right_wrist': 5, 'head': 2}; R0 = np.zeros((15, 3))
    for j in range(1, 15): R0[j] = R0[PAR[j]] + OFF[j]
    ref = [R0[rest[x]][[1, 2, 0]].tolist() if x in rest else [0, .3, 0] for x in J]; h = {'fps': int(m['fps']), 'n': len(W4), 'J': J, 'par': [-1] * len(J), 'ref': {'W': [[0, 0, 0, 1]] * len(J), 'P': ref}, 'was': base}
    if land is not None:
        hf = np.asarray(land['hf'], float); h['land'] = {'nx': hf.shape[0], 'ny': hf.shape[1], 'dx': float(land['dx']), 'min': [float(v) for v in land['min_point']], 'hf': [round(float(v), 3) for v in hf.ravel()]}
        on = np.argwhere(hf > .08); 
        if len(on): a, b = on.min(0), on.max(0); h['box'] = {'z': [round(float(land['min_point'][0] + (a[0] - .5) * land['dx']), 2), round(float(land['min_point'][0] + (b[0] + .5) * land['dx']), 2)], 'x': [round(float(land['min_point'][1] + (a[1] - .5) * land['dx']), 2), round(float(land['min_point'][1] + (b[1] + .5) * land['dx']), 2)], 'high': round(float(np.percentile(hf[hf > .08], 95)), 2)}
    json.dump(h, open(f'{OUT}/{name}.json', 'w')); open(f'{OUT}/{name}.bin', 'wb').write(W4.astype(np.float32).tobytes() + P3.astype(np.float32).tobytes()); names.append(name); print(name.ljust(22), h['n'], round(h['n'] / h['fps'], 1), 's', h.get('box', ''), base[6:40])

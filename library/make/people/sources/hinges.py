"""Takes that were solved from markers (accad, deepdance) or from pictures (harmony4d): the turn of arms and legs about their own length is not seen by few markers, and frame by frame it may fall on either side. Knees and elbows are hinges: a bent one tells how the bone above
   it is turned; where it is straight, the trunk tells. Where joints are and how trunk and feet are turned stays as it was. hinges.py <take dir> [name ...]   Writes the takes anew, once."""
import os, sys, json, glob
import numpy as np
def mul(a, b): return np.concatenate([a[..., 3:4] * b[..., :3] + b[..., 3:4] * a[..., :3] + np.cross(a[..., :3], b[..., :3]), a[..., 3:4] * b[..., 3:4] - (a[..., :3] * b[..., :3]).sum(-1, keepdims=True)], -1)
def rot(q, v): t = 2 * np.cross(q[..., :3], v); return v + q[..., 3:4] * t + np.cross(q[..., :3], t)
def inv(q): return q * np.array([-1, -1, -1, 1.])
def unit(v): return v / np.maximum(1e-9, np.linalg.norm(v, axis=-1, keepdims=True))
def dot(a, b): return (a * b).sum(-1, keepdims=True)
def arc(a, b): return unit(np.concatenate([np.cross(a, b), 1 + dot(a, b)], -1))
def soft(x, s): k = np.exp(-.5 * (np.arange(-3 * s, 3 * s + 1) / s) ** 2); k /= k.sum(); p = np.pad(x, ((3 * s, 3 * s), (0, 0)), 'edge'); return np.stack([np.convolve(p[:, i], k, 'valid') for i in range(x.shape[1])], 1)
def of(m): # turns of whole frames: columns x, y, z
    t = np.trace(m, axis1=1, axis2=2); c = np.argmax(np.stack([t, m[:, 0, 0], m[:, 1, 1], m[:, 2, 2]], 1), 1); q = np.zeros((len(m), 4))
    for i in range(4):
        w = c == i; k = m[w]
        if not w.any(): continue
        if i == 0: v = np.stack([k[:, 2, 1] - k[:, 1, 2], k[:, 0, 2] - k[:, 2, 0], k[:, 1, 0] - k[:, 0, 1], 1 + t[w]], 1)
        else: e, g, h = i - 1, i % 3, (i + 1) % 3; v = np.zeros((len(k), 4)); v[:, e] = 1 + k[:, e, e] - k[:, g, g] - k[:, h, h]; v[:, g] = k[:, g, e] + k[:, e, g]; v[:, h] = k[:, e, h] + k[:, h, e]; v[:, 3] = k[:, h, g] - k[:, g, h]
        q[w] = unit(v)
    q[1:] *= np.cumprod(np.where((q[1:] * q[:-1]).sum(1) < 0, -1, 1))[:, None]; return q
def share(q, u): q = q * np.sign(q[:, 3:4] + 1e-12); l = np.linalg.norm(q[:, :3], axis=1, keepdims=True); a = np.arctan2(l, q[:, 3:4]) * u; return np.concatenate([q[:, :3] * np.sin(a) / np.maximum(1e-9, l), np.cos(a)], 1) # a part of a turn, the short way
F = np.array([0, 0, 1.]) # ahead
def turned(axis, front, rest): a = unit(axis); b = unit(front - a * dot(front, a)); g = unit(F - rest * (F @ rest)); return of(np.stack([a, b, np.cross(a, b)], -1) @ np.stack([rest, g, np.cross(rest, g)], -1).T)
def limb(Wp, a, b, c, rest, rest2, knee, s): # rest, rest2: which way both bones lie when nothing is turned
    d1, d2 = unit(b - a), unit(c - b); r = np.broadcast_to(rest, d1.shape); f0 = rot(mul(Wp, arc(r, rot(inv(Wp), d1))), np.broadcast_to(F, d1.shape)); off = d2 - d1 * dot(d1, d2); u = np.clip((np.linalg.norm(off, axis=1, keepdims=True) - .15) / .35, 0, 1); u = u * u * (3 - 2 * u)
    f = soft(f0 * (1 - u) + unit(off) * (-1 if knee else 1) * u, s); f = unit(f - d1 * dot(f, d1)); h = np.cross(d1, f); h = unit(h - d2 * dot(h, d2)); return turned(d1, f, rest), turned(d2, np.cross(h, d2), rest2)
def steady(W, s): # trunk and head: single frames that lie elsewhere are replaced by what is around them
    W = W.copy(); W[1:] *= np.cumprod(np.where((W[1:] * W[:-1]).sum(1) < 0, -1, 1))[:, None]; n = len(W); bad = np.zeros(n, bool)
    for i in range(n): a, b = max(0, i - s), min(n, i + s + 1); m = np.median(W[a:b] * np.sign((W[a:b] * W[i]).sum(1, keepdims=True) + 1e-12), 0); m /= max(1e-9, np.linalg.norm(m)); bad[i] = 2 * np.degrees(np.arccos(min(1, abs(float((m * W[i]).sum()))))) > 28
    if bad.any() and not bad.all(): bad = np.convolve(bad, np.ones(5), 'same') > 0; t = np.arange(n); W[bad] = np.stack([np.interp(t[bad], t[~bad], W[~bad, k]) for k in range(4)], 1); W = unit(W)
    return W, int(bad.sum())
def fix(f, look=False):
    h = json.load(open(f + '.json')); J = h['J']; I = {n: i for i, n in enumerate(J)}; n, k = h['n'], len(J); b = np.fromfile(f + '.bin', np.float32).astype(float); W = b[:n * k * 4].reshape(n, k, 4); P = b[n * k * 4:].reshape(n, k, 3); s = max(1, int(round(h['fps'] * .045))); said = []; R = np.array(h['ref']['P'], float); lie = lambda a, b: unit(R[I[b]] - R[I[a]])
    for j in ('pelvis', 'spine1', 'spine2', 'spine3', 'neck', 'head', 'left_collar', 'right_collar', 'left_ankle', 'right_ankle', 'left_foot', 'right_foot'):
        W[:, I[j]], c = steady(W[:, I[j]], int(h['fps'] * .12)); 
        if c: said.append(f'{j} {c}')
    if not h['was'].endswith(('aria01', 'aria02')): # the back bends evenly: three equal parts may have gone round the other way
        # what the solver took for "looks straight ahead" was where he happened to look when he stood still: over a whole dance people look a little down on average, not at the ceiling
        el = np.degrees(np.arcsin(np.clip(rot(W[:, I['head']], np.broadcast_to(F, (n, 3)))[:, 1], -1, 1))); stands = rot(W[:, I['spine3']], np.broadcast_to([0, 1., 0], (n, 3)))[:, 1] > .95; tip = float(np.clip((-4 - np.median(el[stands])) * .8, -16, 10)) if stands.sum() > 60 else 0.; W[:, I['head']] = mul(W[:, I['head']], np.broadcast_to([np.sin(-np.radians(tip) / 2), 0, 0, np.cos(np.radians(tip) / 2)], (n, 4))); said.append(f'face {tip:+.0f}')
        a, c = W[:, 0], W[:, I['spine3']]; r = mul(inv(a), c); W[:, I['spine1']], W[:, I['spine2']] = mul(a, share(r, 1 / 3)), mul(a, share(r, 2 / 3)); W[:, I['neck']] = mul(c, share(mul(inv(c), W[:, I['head']]), .5))
    for o, g in (('left', 1.), ('right', -1.)):
        hand = W[:, I[o + '_wrist']].copy(); up, lo = limb(W[:, I['spine3']], P[:, I[o + '_shoulder']], P[:, I[o + '_elbow']], P[:, I[o + '_wrist']], lie(o + '_shoulder', o + '_elbow'), lie(o + '_elbow', o + '_wrist'), False, s); W[:, I[o + '_hip']], W[:, I[o + '_knee']] = limb(W[:, 0], P[:, I[o + '_hip']], P[:, I[o + '_knee']], P[:, I[o + '_ankle']], lie(o + '_hip', o + '_knee'), lie(o + '_knee', o + '_ankle'), True, s)
        # the hand against the forearm: turned about its length (palm in, palm down) and bent
        r = mul(inv(lo), hand); r *= np.sign(r[:, 3:4] + 1e-12); tw = 2 * np.degrees(np.arctan2(r[:, 0] * g, r[:, 3])); tw = (tw + 180) % 360 - 180; t = unit(np.stack([r[:, 0], 0 * tw, 0 * tw, r[:, 3]], 1)); sw = mul(r, inv(t)); sw *= np.sign(sw[:, 3:4] + 1e-12)
        if look: said.append(f'{o} turn of the hand {np.round(np.percentile(tw, [2, 25, 50, 75, 98]))}'); continue
        w = max(3, int(h['fps'] * .1)); med = lambda x: np.stack([np.median(np.lib.stride_tricks.sliding_window_view(np.pad(x[:, i], w, 'edge'), 2 * w + 1), axis=1) for i in range(x.shape[1])], 1); tw = np.radians(np.clip(soft(med(np.clip(tw, -130, 130)[:, None]), s + 1)[:, 0], -110, 110)) * g
        for i in range(1, n): tw[i] = tw[i - 1] + np.clip(tw[i] - tw[i - 1], -.2, .2) # a wrist does not flick round in a sixtieth
        v = soft(med(sw[:, :3] / np.maximum(.5, sw[:, 3:4])), s); big = np.linalg.norm(v, axis=1, keepdims=True); v = v * np.minimum(1, .77 / np.maximum(1e-9, big)) # at most 75 degrees of bend
        rx = lambda a: np.stack([np.sin(a / 2), 0 * a, 0 * a, np.cos(a / 2)], 1); W[:, I[o + '_shoulder']] = up; W[:, I[o + '_elbow']] = mul(lo, rx(tw / 2)); W[:, I[o + '_wrist']] = mul(mul(lo, unit(np.concatenate([v, np.ones((n, 1))], 1))), rx(tw)) # half of the turn is done by the forearm
    if h.get('hinged') and not look: print(os.path.basename(f), 'is done already'); return
    if look: print(os.path.basename(f).ljust(14), '; '.join(said)); return
    h['hinged'] = True; json.dump(h, open(f + '.json', 'w')); open(f + '.bin', 'wb').write(np.concatenate([W.reshape(-1), P.reshape(-1)]).astype(np.float32).tobytes()); print(os.path.basename(f).ljust(14), '; '.join(said))
if __name__ == '__main__':
    d, *names = [a for a in sys.argv[1:] if a != '--look']
    for f in sorted(glob.glob(d + '/*.json')):
        if not names or any(os.path.basename(f).startswith(x) for x in names): fix(f[:-5], '--look' in sys.argv)

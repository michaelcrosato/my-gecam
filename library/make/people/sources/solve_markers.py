"""Marker recordings (names known, no skeleton) -> takes that convert.mjs reads: a jointed doll with the performer's own measures is laid into the markers, all frames at once (Gauss-Newton).
   solve_markers.py <deepdance|accad> <out dir> file ...    Runs in the work folder; needs numpy only."""
import os, sys, json, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import c3d
J = ['pelvis', 'spine1', 'spine2', 'spine3', 'neck', 'head', 'left_collar', 'left_shoulder', 'left_elbow', 'left_wrist', 'right_collar', 'right_shoulder', 'right_elbow', 'right_wrist', 'left_hip', 'left_knee', 'left_ankle', 'left_foot', 'right_hip', 'right_knee', 'right_ankle', 'right_foot']
PAR = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 3, 10, 11, 12, 0, 14, 15, 16, 0, 18, 19, 20]; I = {n: i for i, n in enumerate(J)}
# joints that bend together share one set of angles: the back, and neck with head
DOF = [['pelvis'], ['spine1', 'spine2', 'spine3'], ['neck', 'head']] + [[s + p] for s in ('left', 'right') for p in ('_collar', '_shoulder', '_elbow', '_wrist', '_hip', '_knee', '_ankle')]
def both(d): return {(s + k if not k.startswith('=') else k[1:].replace('S', s)): v.replace('S', {'L': 'left', 'R': 'right'}[s]) for k, v in d.items() for s in 'LR'}
SETS = {
 'accad': {'seg': {**{m: 'head' for m in ('LFHD', 'RFHD', 'LBHD', 'RBHD')}, **{m: 'spine3' for m in ('C7', 'CLAV', 'STRN')}, 'T10': 'spine3', 'RBAC': 'spine3', **{m: 'pelvis' for m in ('LFWT', 'RFWT', 'LBWT', 'RBWT')}, **both({'SHO': 'S_collar', 'UPA': 'S_shoulder', 'ELB': 'S_shoulder', 'FRM': 'S_elbow', 'WRA': 'S_wrist', 'WRB': 'S_wrist', 'FIN': 'S_wrist', 'THI': 'S_hip', 'KNE': 'S_hip', 'SHN': 'S_knee', 'ANK': 'S_ankle', 'HEE': 'S_ankle', 'TOE': 'S_ankle', 'MT5': 'S_ankle'})},
           'soft': ('UPA', 'FRM', 'THI', 'SHN', 'RBAC'), 'at': dict(asis='{}FWT', psis='{}BWT', knee='{}KNE', ankle='{}ANK', heel='{}HEE', toe='{}TOE', mt5='{}MT5', sho='{}SHO', elb='{}ELB', wa='{}WRA', wb='{}WRB', fin='{}FIN', c7='C7', head=('LFHD', 'RFHD', 'LBHD', 'RBHD'))},
 'deepdance': {'seg': {**{m: 'head' for m in ('HeadFront', 'HeadTop', 'HeadR', 'HeadL')}, **{m: 'spine3' for m in ('Chest', 'SpineTop', 'RShoulderBack', 'LShoulderBack')}, 'BackR': 'spine2', 'BackL': 'spine2', **{m: 'pelvis' for m in ('WaistLFront', 'WaistRFront', 'WaistRBack', 'WaistLBack')}, **both({'ShoulderTop': 'S_collar', 'Arm': 'S_shoulder', 'ElbowOut': 'S_shoulder', 'WristIn': 'S_wrist', 'WristOut': 'S_wrist', 'HandOut': 'S_wrist', 'Thigh': 'S_hip', 'KneeOut': 'S_hip', 'shin': 'S_knee', 'AnkleOut': 'S_ankle', 'ForefootOut': 'S_ankle', 'ForefootIn': 'S_ankle', 'HeelBack': 'S_ankle', 'ToeTip': 'S_ankle'})},
           'soft': ('Arm', 'Thigh', 'shin', 'BackR', 'BackL'), 'at': dict(asis='Waist{}Front', psis='Waist{}Back', knee='{}KneeOut', ankle='{}AnkleOut', heel='{}HeelBack', toe='{}ForefootIn', mt5='{}ForefootOut', sho='{}ShoulderTop', elb='{}ElbowOut', wa='{}WristIn', wb='{}WristOut', fin='{}HandOut', c7='SpineTop', head=('HeadL', 'HeadR'))}}
def tsv(f):
    L = open(f).read().split('\n'); h = {l.split('\t')[0]: l.split('\t')[1:] for l in L[:10]}; n = [x.strip().replace('DD_', '') for x in h['MARKER_NAMES'] if x.strip()]; r = float(h['FREQUENCY'][0]); rows = [l for l in L[10:] if l[:1] in '-0123456789' and l.count('\t') > 60]; A = np.array([l.split('\t')[:len(n) * 3] for l in rows], float).reshape(-1, len(n), 3) / 1000; A[np.abs(A).sum(-1) < 1e-9] = np.nan; return n, r, A
def mul(a, b): return np.concatenate([a[..., 3:4] * b[..., :3] + b[..., 3:4] * a[..., :3] + np.cross(a[..., :3], b[..., :3]), a[..., 3:4] * b[..., 3:4] - (a[..., :3] * b[..., :3]).sum(-1, keepdims=True)], -1)
def rot(q, v): t = 2 * np.cross(q[..., :3], v); return v + q[..., 3:4] * t + np.cross(q[..., :3], t)
def inv(q): return q * np.array([-1, -1, -1, 1.])
def exp(v): a = np.linalg.norm(v, axis=-1, keepdims=True); s = np.where(a < 1e-8, .5, np.sin(a / 2) / np.maximum(a, 1e-8)); return np.concatenate([v * s, np.cos(a / 2)], -1)
def log(q): q = np.where(q[..., 3:4] < 0, -q, q); s = np.linalg.norm(q[..., :3], axis=-1, keepdims=True); return q[..., :3] * np.where(s < 1e-8, 2, 2 * np.arctan2(s, q[..., 3:4]) / np.maximum(s, 1e-8))
def unit(v): return v / np.maximum(1e-9, np.linalg.norm(v, axis=-1, keepdims=True))
def swing(a, b): a, b = unit(a), unit(b); q = np.concatenate([np.cross(a, b), 1 + (a * b).sum(-1, keepdims=True)], -1); return unit(q)
def smooth(X, s): # over time, holes stay holes unless short
    k = int(3 * s + 1); g = np.exp(-np.arange(-k, k + 1) ** 2 / (2 * s * s)); ok = np.isfinite(X[..., :1]).astype(float); Y = np.where(np.isfinite(X), X, 0); P = lambda a: np.apply_along_axis(lambda c: np.convolve(np.pad(c, k, mode='edge'), g, 'valid'), 0, a); w = P(np.broadcast_to(ok, X.shape).copy()); r = P(Y) / np.maximum(w, 1e-9); r[w < .12 * g.sum()] = np.nan; return r
def fill(X, m): # holes of up to m frames are bridged
    F = len(X); t = np.arange(F)
    for i in range(X.shape[1]):
        ok = np.isfinite(X[:, i, 0]); 
        if ok.all() or not ok.any(): continue
        Y = np.stack([np.interp(t, t[ok], X[ok, i, a]) for a in range(3)], -1); e = np.diff(np.concatenate([[1], ok.astype(int), [1]])); a, b = np.where(e == -1)[0], np.where(e == 1)[0]
        for u, v in zip(a, b):
            if v - u <= m and u > 0 and v < F: X[u:v, i] = Y[u:v]
    return X
def solve(kind, f, out, name):
    S = SETS[kind]; nm, rate, X = tsv(f) if f.endswith('.tsv') else c3d.read(f)[:3]; nm = [x.split(':')[-1] for x in nm]; keep = [i for i, x in enumerate(nm) if x in S['seg']]; nm = [nm[i] for i in keep]; X = X[:, keep]; X = np.stack([X[..., 0], X[..., 2], -X[..., 1]], -1) # z up -> y up
    step = max(1, int(round(rate / 60))); X = smooth(fill(X, int(rate * .25)), rate * .006)[::step]; fps = rate / step; F, M = X.shape[:2]; ix = {x: i for i, x in enumerate(nm)}; A = S['at']; g = lambda k, s=None: X[:, ix[(A[k] if s is None else A[k].format(s))]]
    # the moment he stands most quietly and upright tells how he is built
    top = np.nanmean([X[:, ix[h], 1] for h in A['head']], 0); pel = np.nanmean([g('asis', 'L'), g('asis', 'R'), g('psis', 'L'), g('psis', 'R')], 0); hands = np.nanmax([g('wa', 'L')[:, 1], g('wa', 'R')[:, 1]], 0) - pel[:, 1]; an = np.abs(g('ankle', 'L')[:, 1] - g('ankle', 'R')[:, 1]); apart = np.linalg.norm((g('ankle', 'L') - g('ankle', 'R'))[:, [0, 2]], axis=1); lean = np.linalg.norm((np.nanmean([X[:, ix[h]] for h in A['head']], 0) - pel)[:, [0, 2]], axis=1); vel = np.nanmean(np.linalg.norm(np.gradient(X, axis=0), axis=-1), 1) * fps; whole = np.isfinite(X[..., 0]).mean(1)
    cost = (np.nanpercentile(top, 98) - top) * 4 + np.maximum(0, hands + .02) * 5 + an * 5 + np.abs(apart - .22) * 1.5 + lean * 4 + vel * .8 + (1 - whole) * 8; cost = np.where(np.isfinite(cost), cost, 99); w = np.argsort(cost)[:max(4, int(.12 * fps))]; C = {n: np.nanmean(X[w, i], 0) for n, i in ix.items()}; c = lambda k, s=None: C[A[k] if s is None else A[k].format(s)]
    lat = c('asis', 'L') - c('asis', 'R') + c('psis', 'L') - c('psis', 'R'); lat[1] = 0; l = unit(lat); u = np.array([0, 1., 0]); fw = np.cross(l, u); Y = np.stack([l, u, fw], 1) # columns: his left, up, ahead
    q0 = np.array([0, np.sin(np.arctan2(fw[0], fw[2]) / 2), 0, np.cos(np.arctan2(fw[0], fw[2]) / 2)]); ID = np.linalg.norm(c('asis', 'L') - c('asis', 'R')); P0 = {}; mid = (c('asis', 'L') + c('asis', 'R')) / 2
    for s, sg, o in (('L', 1, 'left'), ('R', -1, 'right')):
        P0[o + '_hip'] = mid + l * sg * .36 * ID - fw * .19 * ID - u * .30 * ID; P0[o + '_knee'] = c('knee', s) - l * sg * .052; P0[o + '_ankle'] = c('ankle', s) - l * sg * .042; ball = (c('toe', s) + c('mt5', s)) / 2; P0[o + '_foot'] = np.array([ball[0], max(.012, ball[1] - .02), ball[2]])
        P0[o + '_shoulder'] = c('sho', s) - u * .055 - l * sg * .012; P0[o + '_elbow'] = c('elb', s) - l * sg * .038; P0[o + '_wrist'] = (c('wa', s) + c('wb', s)) / 2
    P0['pelvis'] = (P0['left_hip'] + P0['right_hip']) / 2; P0['neck'] = c('c7') + fw * .055 + u * .015; P0['head'] = P0['neck'] + u * .075 + fw * .015
    for k, v in (('spine1', .2), ('spine2', .44), ('spine3', .68)): P0[k] = P0['pelvis'] + (P0['neck'] - P0['pelvis']) * v
    sh = (P0['left_shoulder'] + P0['right_shoulder']) / 2
    for o, sg in (('left', 1), ('right', -1)): P0[o + '_collar'] = sh + l * sg * .07 + u * .02
    N0 = {n: q0 for n in J}; yaw_inv = inv(q0)
    for o, sg in (('left', 1.), ('right', -1.)):
        d = lambda a, b: rot(yaw_inv, P0[b] - P0[a]); up = swing(np.array([sg, 0, 0]), d(o + '_shoulder', o + '_elbow')); lo = mul(up, swing(np.array([sg, 0, 0]), rot(inv(up), d(o + '_elbow', o + '_wrist')))); N0[o + '_shoulder'] = mul(q0, up); N0[o + '_elbow'] = N0[o + '_wrist'] = mul(q0, lo)
        th = swing(np.array([0, -1., 0]), d(o + '_hip', o + '_knee')); sk = mul(th, swing(np.array([0, -1., 0]), rot(inv(th), d(o + '_knee', o + '_ankle')))); N0[o + '_hip'] = mul(q0, th); N0[o + '_knee'] = mul(q0, sk); t = d(o + '_ankle', o + '_foot'); a = np.arctan2(t[0], t[2]) / 2; N0[o + '_ankle'] = N0[o + '_foot'] = mul(q0, np.array([0, np.sin(a), 0, np.cos(a)]))
    off = np.zeros((len(J), 3)); 
    for j, n in enumerate(J):
        if PAR[j] >= 0: off[j] = rot(inv(N0[J[PAR[j]]]), P0[n] - P0[J[PAR[j]]])
    seg = np.array([I[S['seg'][n]] for n in nm]); mo = np.stack([rot(inv(N0[J[s]]), C[n] - P0[J[s]]) if np.isfinite(C[n]).all() else np.full(3, np.nan) for n, s in zip(nm, seg)]); wt = np.array([.35 if any(n.endswith(x) for x in S['soft']) else 1. for n in nm]); wt[~np.isfinite(mo[:, 0])] = 0; mo = np.nan_to_num(mo)
    L = np.zeros((F, len(J), 4)); L[..., 3] = 1; root = pel + rot(np.broadcast_to(q0, (F, 4)), np.zeros((F, 3))); N0l = {n: (N0[n] if PAR[j] < 0 else mul(inv(N0[J[PAR[j]]]), N0[n])) for j, n in enumerate(J)}
    for j, n in enumerate(J): L[:, j] = N0l[n]
    # first guess: hips and chest from their own markers, limbs from the calibration pose
    def frame(a, b, c_, d): x = unit(a - b); z = unit(np.cross(x, unit(c_ - d))); y = np.cross(z, x); return np.stack([x, y, z], -1)
    def q_of(R): # rotation matrices -> quaternions
        w4 = np.sqrt(np.maximum(0, 1 + R[..., 0, 0] + R[..., 1, 1] + R[..., 2, 2])) / 2; x = np.sqrt(np.maximum(0, 1 + R[..., 0, 0] - R[..., 1, 1] - R[..., 2, 2])) / 2; y = np.sqrt(np.maximum(0, 1 - R[..., 0, 0] + R[..., 1, 1] - R[..., 2, 2])) / 2; z = np.sqrt(np.maximum(0, 1 - R[..., 0, 0] - R[..., 1, 1] + R[..., 2, 2])) / 2
        return unit(np.stack([np.copysign(x, R[..., 2, 1] - R[..., 1, 2]), np.copysign(y, R[..., 0, 2] - R[..., 2, 0]), np.copysign(z, R[..., 1, 0] - R[..., 0, 1]), w4], -1))
    def lay(names): # best turn of a group of markers against the calibration pose (Kabsch)
        ids = [ix[n] for n in names]; A0 = np.stack([C[n] for n in names]); a = A0 - A0.mean(0); B = X[:, ids]; ok = np.isfinite(B[..., 0]).all(1); B = np.where(np.isfinite(B), B, 0); b = B - B.mean(1, keepdims=True); H = np.einsum('ij,fik->fjk', a, b); U, _, Vt = np.linalg.svd(H); d = np.sign(np.linalg.det(np.einsum('fij,fjk->fik', U, Vt))); Vt[:, 2] *= d[:, None]; R = np.einsum('fij,fjk->fik', U, Vt).transpose(0, 2, 1); q = q_of(R); q[~ok] = np.nan; return q
    def bridge(q): 
        ok = np.isfinite(q[:, 0]); t = np.arange(F); q = q.copy(); last = None
        for i in range(F):
            if not ok[i]: continue
            if last is not None and (q[i] * q[last]).sum() < 0: q[i] *= -1
            last = i
        return unit(np.stack([np.interp(t, t[ok], q[ok, a]) for a in range(4)], -1))
    ptop = [A['asis'].format('L'), A['asis'].format('R'), A['psis'].format('L'), A['psis'].format('R')]; tq = bridge(lay(ptop)); chest = [n for n in nm if S['seg'][n] == 'spine3' and np.isfinite(C[n]).all()]; cq = bridge(lay(chest)); hq = bridge(lay([n for n in nm if S['seg'][n] == 'head']))
    L[:, 0] = mul(tq, np.broadcast_to(q0, (F, 4))); rel = mul(inv(L[:, 0]), mul(cq, np.broadcast_to(q0, (F, 4)))); third = exp(log(rel) / 3)
    for k in ('spine1', 'spine2', 'spine3'): L[:, I[k]] = third
    rel = mul(inv(mul(cq, np.broadcast_to(q0, (F, 4)))), mul(hq, np.broadcast_to(q0, (F, 4)))); half = exp(log(rel) / 2); L[:, I['neck']] = L[:, I['head']] = half
    Xf = np.where(np.isfinite(X), X, 0); see = np.isfinite(X[..., 0]) * wt; pm = np.nan_to_num(np.nanmean([X[:, ix[n]] for n in ptop], 0)); root = pm + rot(L[:, 0], np.broadcast_to(rot(inv(q0), P0['pelvis'] - np.mean([C[n] for n in ptop], 0)), (F, 3)))
    good = np.isfinite(np.nanmean([X[:, ix[n]] for n in ptop], 0)[:, 0]); t = np.arange(F); root = np.stack([np.interp(t, t[good], root[good, a]) for a in range(3)], -1); blocks = [[I[x] for x in b] for b in DOF]; nd = 3 + 3 * len(blocks); anc = []
    for j in range(len(J)):
        a, p = set(), j
        while p >= 0: a.add(p); p = PAR[p]
        anc.append(a)
    def fk(L, root):
        W, P = [None] * len(J), [None] * len(J)
        for j in range(len(J)):
            if PAR[j] < 0: W[j], P[j] = L[:, j], root
            else: W[j] = mul(W[PAR[j]], L[:, j]); P[j] = P[PAR[j]] + rot(W[PAR[j]], np.broadcast_to(off[j], (F, 3)))
        return W, P
    E = np.eye(3); prior = np.zeros(nd); prior[3:] = 2e-3; 
    for b, bl in enumerate(DOF): prior[3 + 3 * b:6 + 3 * b] = .03 if 'collar' in bl[0] else .004 if 'wrist' in bl[0] else .02 if bl[0] == 'neck' else 2e-3
    # knees and elbows are hinges: what goes beside costs
    hinge = {b: ((0, 1, 1) if 'knee' in bl[0] else (0, 0, 1)) for b, bl in enumerate(DOF) if 'knee' in bl[0] or 'elbow' in bl[0]}
    for it in range(26):
        W, P = fk(L, root); JtJ = np.zeros((F, nd, nd)); Jtr = np.zeros((F, nd)); tot = np.zeros(F); n_ = np.zeros(F)
        for m in range(M):
            s = seg[m]; p = P[s] + rot(W[s], np.broadcast_to(mo[m], (F, 3))); r = (Xf[:, m] - p); d = np.linalg.norm(r, axis=-1); rob = see[:, m] / (1 + (d / .06) ** 2); cols = [np.broadcast_to(E, (F, 3, 3))]; idx = [0, 1, 2]
            for b, bl in enumerate(blocks):
                js = [j for j in bl if j in anc[s]]
                if not js: continue
                G = 0
                for j in js: ax = np.stack([rot(W[j], np.broadcast_to(E[k], (F, 3))) for k in range(3)], 1); G = G + np.cross(ax, (p - P[j])[:, None]).transpose(0, 2, 1)
                cols.append(G); idx += [3 + 3 * b, 4 + 3 * b, 5 + 3 * b]
            D = np.concatenate(cols, -1); ii = np.array(idx); JtJ[np.ix_(np.arange(F), ii, ii)] += np.einsum('fki,fkj,f->fij', D, D, rob); Jtr[:, ii] += np.einsum('fki,fk,f->fi', D, r, rob); tot += d * (see[:, m] > .9); n_ += see[:, m] > .9
        for b, bl in enumerate(DOF): # towards how he stood, a little
            j = I[bl[0]]; e = log(mul(inv(L[:, j]), np.broadcast_to(N0l[bl[0]] if b else L[:, j].mean(0), (F, 4)))) if b else np.zeros((F, 3)); w_ = prior[3 + 3 * b] * .25; JtJ[:, range(3 + 3 * b, 6 + 3 * b), range(3 + 3 * b, 6 + 3 * b)] += prior[3 + 3 * b]; Jtr[:, 3 + 3 * b:6 + 3 * b] += w_ * e
            if b in hinge: v = log(L[:, j]); h = np.array(hinge[b]) * .05; JtJ[:, range(3 + 3 * b, 6 + 3 * b), range(3 + 3 * b, 6 + 3 * b)] += h; Jtr[:, 3 + 3 * b:6 + 3 * b] -= h * v
        JtJ[:, range(nd), range(nd)] += 1e-6; dx = np.linalg.solve(JtJ, Jtr[..., None])[..., 0]; dx = np.clip(dx, -.6, .6); root = root + dx[:, :3]
        for b, bl in enumerate(blocks):
            for j in bl: L[:, j] = unit(mul(L[:, j], exp(dx[:, 3 + 3 * b:6 + 3 * b])))
        if it in (9, 15): # skin moves: where each marker sits on average, limbs keep their length
            W, P = fk(L, root)
            for m in range(M):
                s = seg[m]; o = rot(inv(W[s]), Xf[:, m] - P[s]); ok = see[:, m] > 0
                if ok.sum() > 30: mo[m] = mo[m] * .35 + np.median(o[ok], 0) * .65
        if it > 10 and np.abs(dx).max() < 2e-3: break
    W, P = fk(L, root); err = tot / np.maximum(1, n_); W, P = np.stack(W, 1), np.stack(P, 1); rest = np.zeros((len(J), 3))
    for j in range(len(J)): rest[j] = (rest[PAR[j]] if PAR[j] >= 0 else 0) + off[j]
    lost = 1 - np.isfinite(X[..., 0]).mean(1); os.makedirs(out, exist_ok=True); json.dump({'fps': fps, 'n': F, 'J': J, 'par': PAR, 'ref': {'W': [[0, 0, 0, 1]] * len(J), 'P': rest.tolist()}, 'was': name, 'mm': [round(float(v) * 1000, 1) for v in np.percentile(err, [50, 95, 100])]}, open(f'{out}/{name}.json', 'w')); open(f'{out}/{name}.bin', 'wb').write(W.astype(np.float32).tobytes() + P.astype(np.float32).tobytes())
    print(name.ljust(26), F, 'frames', f'{F / fps:.1f} s', 'tall', round(float(np.nanpercentile(top, 98)), 2), 'from', round(float(w.mean() / fps), 1), 's  markers off by', [round(float(v) * 1000, 1) for v in np.percentile(err, [50, 95, 100])], 'mm  lost', round(float(lost.mean()), 3), 'iterations', it + 1, flush=True)
if __name__ == '__main__':
    kind, out = sys.argv[1:3]
    for a in sys.argv[3:]:
        f, _, n = a.partition('='); n = n or os.path.splitext(os.path.basename(f))[0].replace(' ', '')
        try: solve(kind, f, out, n)
        except Exception as e: print(n, 'NO', type(e).__name__, str(e)[:120])

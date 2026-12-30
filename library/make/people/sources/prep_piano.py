"""A pianist at the piano, recorded by cameras (fourMs Lab, University of Oslo): 23 or 24 markers on head, trunk, arms, hands and shoes -> a take that convert.mjs reads.
   prep_piano.py <skeleton.json> <out dir> <file.tsv> ...    Runs in the work folder; needs numpy only. skeleton.json: our own man, { bone: { parent, off } }.
   He sits on our stool, in our size, and his hands are where the pianist's were: on the keys, all the time. How he leans, turns, nods, lifts his hands and pedals is the pianist's.
   Nobody stood upright for a calibration, so where markers sit on somebody who stands comes from the men of ACCAD, who wore the same ones. Knees, heels and fingers had no markers: heels stay on the ground, knees follow, fingers press where the knuckles above them dip."""
import os, sys, json, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from solve_markers import mul, rot, inv, exp, log, unit, swing, smooth, fill
OURS = dict(pelvis='hips', spine1='spine', spine2='chest', spine3='upperChest', neck='neck', head='head'); FING = ['index', 'middle', 'ring', 'pinky']
for s in ('left', 'right'): OURS.update({f'{s}_{a}': s + b for a, b in (('collar', 'Shoulder'), ('shoulder', 'UpperArm'), ('elbow', 'LowerArm'), ('wrist', 'Hand'), ('hip', 'UpperLeg'), ('knee', 'LowerLeg'), ('ankle', 'Foot'), ('foot', 'Toes'))}); OURS.update({f'{s}_{f}{k + 1}': s + ('Little' if f == 'pinky' else f.capitalize()) + p for f in FING for k, p in enumerate(('Proximal', 'Intermediate', 'Distal'))})
J = list(OURS); I = {n: i for i, n in enumerate(J)}; BACK = {v: k for k, v in OURS.items()}; V = lambda *a: np.array(a, float); UP, AHEAD = V(0, 1, 0), V(0, 0, 1)
def ax(v, a): a = np.asarray(a, float)[..., None] / 2; return np.concatenate([np.sin(a) * np.asarray(v, float), np.cos(a)], -1) # turned by a about v
def frame(x, y, z): # axes -> turn
    M = np.stack([x, y, z], -1); t = M[..., 0, 0] + M[..., 1, 1] + M[..., 2, 2]; w = np.sqrt(np.maximum(0, 1 + t)) / 2; a = [np.sqrt(np.maximum(0, 1 + 2 * M[..., i, i] - t)) / 2 for i in range(3)]
    return unit(np.stack([np.copysign(a[0], M[..., 2, 1] - M[..., 1, 2]), np.copysign(a[1], M[..., 0, 2] - M[..., 2, 0]), np.copysign(a[2], M[..., 1, 0] - M[..., 0, 1]), w], -1))
def lay(A0, B): # best turn of a group of markers against its pattern
    a = A0 - A0.mean(0); b = B - B.mean(1, keepdims=True); U, _, Vt = np.linalg.svd(np.einsum('ij,fik->fjk', a, b)); d = np.sign(np.linalg.det(np.einsum('fij,fjk->fik', U, Vt))); Vt[:, 2] *= d[:, None]; R = np.einsum('fij,fjk->fik', U, Vt); return frame(R[:, 0], R[:, 1], R[:, 2])
def steady(q): s = np.sign((q[1:] * q[:-1]).sum(-1)); s[s == 0] = 1; return q * np.concatenate([[1], np.cumprod(s)])[:, None] # the same turn, never on the other side of the ball
def read(f):
    L = open(f).read().split('\n'); h = {l.split('\t')[0]: l.split('\t')[1:] for l in L[:10]}; n = [x.strip() for x in h['MARKER_NAMES'] if x.strip()]; A = np.array([l.split('\t')[:len(n) * 3] for l in L[10:] if l[:1] in '-0123456789' and l.count('\t') > 60], float).reshape(-1, len(n), 3) / 1000; A[np.abs(A).sum(-1) < 1e-9] = np.nan
    return {k: i for i, k in enumerate(n)}, float(h['FREQUENCY'][0]), np.stack([A[..., 0], A[..., 2], -A[..., 1]], -1) # z up, he looks along -y -> ours
def across(p, q, l1, l2, side): # where two bones meet between p and q, on this side
    v = q - p; d = np.linalg.norm(v, axis=1, keepdims=True); u = v / d; d = np.minimum(d, (l1 + l2) * .985); c = np.clip((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1); n = unit(side - u * (side * u).sum(-1, keepdims=True)); return p + u * l1 * c + n * l1 * np.sqrt(1 - c * c), p + u * d
def pianist(f, S, out, name):
    ix, rate, X = read(f); holes = [(k, round(float(u) / rate, 1), round(float(v - u) / rate, 1)) for k, i in ix.items() for e in [np.diff(np.concatenate([[1], np.isfinite(X[:, i, 0]).astype(int), [1]]))] for u, v in zip(np.where(e == -1)[0], np.where(e == 1)[0]) if v - u > rate * .3]; X = smooth(fill(X, int(rate * 9)), rate * .012)[::2]; fps = rate / 2; F = len(X); all_ = lambda v: np.broadcast_to(np.asarray(v, float), (F, len(v))); g = lambda k: X[:, ix[k]].copy(); med = lambda v: np.median(v, 0); floor = np.median(g('LTOE')[:, 1]) - .05; soft = lambda v, s: smooth(v if v.ndim > 1 else v[:, None], s * fps).reshape(v.shape); d = lambda a, b: float(np.median(np.linalg.norm(g(a) - g(b), axis=1)))
    off = {n: V(*S[OURS[n]]['off']) for n in J}; par = [I[BACK[S[OURS[n]]['parent']]] if S[OURS[n]]['parent'] else -1 for n in J]; W, P = {}, {}; at = lambda n: P[J[par[I[n]]]] + rot(W[J[par[I[n]]]], all_(off[n]))
    # the chest: four markers against their places on somebody who stands; T10 sat lower on him, along the same line
    t10 = V(0, -.983, -.183) * d('C7', 'T10'); clav = unit(V(0, -.07, .2)) * d('C7', 'CLAV'); strn = clav + unit(V(0, -.963, .27)) * d('CLAV', 'STRN'); chest = steady(lay(np.stack([V(0, 0, 0), t10, clav, strn]), np.stack([g('C7'), g('T10'), g('CLAV'), g('STRN')], 1)))
    # the hips: two markers at the back give turn and tilt to the side; they roll with the trunk, by more than half of how far that leans, from 12 degrees back, where seated people have them
    psi = (g('LPSI') + g('RPSI')) / 2; l = unit(soft(g('LPSI') - g('RPSI'), .05)); yaw = np.arctan2(-l[:, 2], l[:, 0]); t = g('C7') - psi; lean = soft(np.arctan2(t[:, 2] * np.cos(yaw) + t[:, 0] * np.sin(yaw), t[:, 1]), .08); roll = np.clip(np.radians(-12) + .6 * (lean - np.median(lean)), -.6, .3); hips = steady(mul(mul(ax(UP, yaw), ax(V(1, 0, 0), roll)), ax(AHEAD, np.arcsin(np.clip(l[:, 1], -1, 1)))))
    # looks straight ahead when the band on his head stands 16 degrees higher in front, as on the others
    hx = unit(g('LFHD') - g('RFHD') + g('LBHD') - g('RBHD')); hz = unit(g('LFHD') + g('RFHD') - g('LBHD') - g('RBHD')); hy = unit(np.cross(hz, hx)); head = steady(mul(frame(hx, hy, np.cross(hx, hy)), ax(V(1, 0, 0), np.full(F, np.radians(16.)))))
    rel = log(mul(inv(hips), chest)); W['pelvis'] = hips; [W.__setitem__(n, mul(hips, exp(rel * k / 3))) for n, k in (('spine1', 1), ('spine2', 2), ('spine3', 3))]; W['neck'] = mul(chest, exp(log(mul(inv(chest), head)) / 2)); W['head'] = head
    # a stool of 48 cm; he rocks on it, his seat stays
    sway = soft(psi - med(psi), .1); P['pelvis'] = np.stack([sway[:, 0] * .6, np.full(F, .605), np.sin(roll - np.median(roll)) * .1], -1); [P.__setitem__(n, at(n)) for n in ('spine1', 'spine2', 'spine3', 'neck', 'head')]
    own = {}
    for s, sg, m in (('left', 1., 'L'), ('right', -1., 'R')): # shoulders: what they do beyond the chest
        v = rot(inv(chest), g(m + 'SHO') + rot(chest, all_(V(-sg * .012, -.055, 0))) - g('C7')); v = v - med(v); P[s + '_collar'] = at(s + '_collar'); W[s + '_collar'] = mul(chest, swing(all_(off[s + '_shoulder']), off[s + '_shoulder'] + v)); P[s + '_shoulder'] = at(s + '_shoulder'); own[s] = g(m + 'SHO') + rot(chest, all_(V(-sg * .012, -.055, 0)))
    shift = V(-np.median(psi[:, 0]), -floor, .265 - np.median((g('LHAI') + g('RHAI'))[:, 2]) / 2); side = {} # the keys are at one place in all takes, so that he can go from one into the other; heights stay true. Our man is longer in the trunk and sits higher: 26 cm before the hips his elbows bend like the pianist's
    def wrist(m, sg):
        o_, i_, elb = (g(m + k) + shift for k in ('HAO', 'HAI', 'ELB')); a = unit(i_ - o_)
        # the outer side of the wrist: a marker on the right; on the left it sat in the middle of the forearm or was missing, so the wrist is where it would be with a right hand's measures, straight on from there
        if m == 'R': ow = g('RWRI') + shift
        else:
            w = d('LHAO', 'LHAI'); k = (.068 ** 2 - .118 ** 2 + w * w) / (2 * w); c = o_ + a * k; to = elb + unit(g('LWRI') + shift - elb) * .232 if 'LWRI' in ix else elb + unit((o_ + i_) / 2 + UP * .02 - elb) * .232; t = to - c; t = t - a * (t * a).sum(-1, keepdims=True); ow = c + unit(t) * np.sqrt(.068 ** 2 - k * k)
        return o_, i_, elb, a, soft(ow + a * .028, .02)
    for s, sg, m in (('left', 1., 'L'), ('right', -1., 'R')):
        o_, i_, elb, a, wr = wrist(m, sg); e, wr2 = across(P[s + '_shoulder'], wr, .2858, .2709, elb - (own[s] + shift + wr) / 2 + V(sg * .02, -.02, 0)); P[s + '_elbow'], P[s + '_wrist'] = e, wr2; b, fo = unit(e - P[s + '_shoulder']), unit(wr2 - e)
        out_ = unit(np.cross(b, fo)) * -sg; X1 = b * sg; W[s + '_shoulder'] = steady(frame(X1, out_, np.cross(X1, out_))); X2 = fo * sg; lo = frame(X2, out_, np.cross(X2, out_)) # with the arms stretched out to both sides the outside of the elbow is what looks up
        X3 = unit((o_ + i_) / 2 - wr) * sg; Z3 = unit(a - X3 * (a * X3).sum(-1, keepdims=True)); hand = steady(frame(X3, np.cross(Z3, X3), Z3)); q = steady(mul(inv(lo), hand)); tw = np.unwrap(2 * np.arctan2(q[:, 0], q[:, 3])); tw -= 2 * np.pi * np.round(np.median(tw) / (2 * np.pi)); W[s + '_elbow'] = steady(mul(lo, ax(V(1, 0, 0), tw * .7))); W[s + '_wrist'] = hand; side[s] = (np.degrees(np.median(tw)), np.linalg.norm(wr - wr2, axis=1).max(), np.degrees(np.median(np.arccos(np.clip((b * fo).sum(-1), -1, 1)))), np.median(i_, 0))
        dip = lambda v: np.clip((soft(v[:, 1], .16) - v[:, 1]) * 1100, -9, 26); di, do = dip(i_), dip(o_); tt = np.arange(F) / fps
        for n, f_ in enumerate(FING):
            press = di * (1 - n / 3) + do * n / 3 + 3.5 * np.sin(tt * (5.1 + 1.7 * n) + 2.1 * n + (0 if m == 'L' else 1)); rest = [(16, 30, 18), (20, 36, 20), (22, 37, 21), (17, 31, 18)][n]; q = hand
            for k in (1, 2, 3): q = mul(q, ax(AHEAD, np.radians(-sg * (rest[k - 1] + press * (1, .35, .2)[k - 1])))); W[f'{s}_{f_}{k}'] = q; P[f'{s}_{f_}{k}'] = at(f'{s}_{f_}{k}')
        toe = g(m + 'TOE') + shift; P[s + '_hip'] = at(s + '_hip'); hold = med(toe); az = sg * .14; fd = V(np.sin(az), 0, np.cos(az)); heel = V(hold[0], 0, hold[2]) - fd * .2; rise = np.arcsin(np.clip((toe[:, 1] - .05) / .2, -.05, .6)); foot = mul(ax(UP, np.full(F, az)), ax(V(1, 0, 0), -rise)); an = heel + rot(foot, all_(V(0, .102, .055))) # legs: heels stay, toes pedal
        knee, an = across(P[s + '_hip'], an, .399, .3967, all_(V(sg * .3, 1, .4))); W[s + '_ankle'] = W[s + '_foot'] = steady(foot); P[s + '_knee'], P[s + '_ankle'] = knee, an; P[s + '_foot'] = at(s + '_foot'); kx = unit(np.cross(P[s + '_hip'] - knee, an - knee)); kx *= np.sign(kx[:, :1])
        for n, p0, p1 in (('_hip', P[s + '_hip'], knee), ('_knee', knee, an)): up = unit(p0 - p1); W[s + n] = steady(frame(kx, up, np.cross(kx, up)))
    rest = {}; [rest.__setitem__(n, off[n] + (rest[J[par[i]]] if par[i] >= 0 else 0)) for i, n in enumerate(J)]; os.makedirs(out, exist_ok=True); keys = [round(float(v), 3) for v in (0, np.median([side['left'][3][1], side['right'][3][1]]) - .06, np.median([side['left'][3][2], side['right'][3][2]]))]
    json.dump({'fps': fps, 'n': F, 'J': J, 'par': par, 'ref': {'W': [[0, 0, 0, 1]] * len(J), 'P': [rest[n].tolist() for n in J]}, 'was': name, 'keys': keys}, open(f'{out}/{name}.json', 'w')); open(f'{out}/{name}.bin', 'wb').write(np.stack([W[n] for n in J], 1).astype(np.float32).tobytes() + np.stack([P[n] for n in J], 1).astype(np.float32).tobytes())
    dg = lambda v: np.degrees(np.percentile(v, [2, 50, 98])).round().astype(int).tolist(); lk = rot(head, all_(AHEAD)); cu = rot(chest, all_(UP)); print(name.ljust(24), f'{F / fps:.1f} s', 'keys at', keys, 'chest leans', dg(np.arctan2(cu[:, 2], cu[:, 1])), 'hips', dg(roll), 'looks down', dg(-np.arcsin(lk[:, 1])), 'to the left', dg(np.arctan2(lk[:, 0], lk[:, 2])), 'arms (turn of the hand, out of reach, bend)', {s: [round(float(v), 3) for v in side[s][:3]] for s in side}, 'holes', holes, flush=True)
if __name__ == '__main__':
    S = json.load(open(sys.argv[1]))
    for f in sys.argv[3:]: pianist(f, S, sys.argv[2], os.path.splitext(os.path.basename(f))[0])

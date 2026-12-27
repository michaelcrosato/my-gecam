"""Which garment each blob belongs to, for games give people other clothes by dyeing them: 0 what keeps its colour, 1 the top, 2 trousers or skirt, 3 shoes and boots.

The library's roughness picture marks tops, trousers and shoes (red, in thirds), but roughly: a long shirt changes in the middle, the shaft of a boot counts as trousers, a pink blazer as
skin. And whoever was made from a sentence wears other clothes than his body did. So the surface is divided first into pieces of one cloth, which end at a change of colour or at a hem,
and then each piece as a whole gets one number: what the marks in it say for the most part, and where it lies."""
import json

import numpy as np
from numba import njit
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

CLOTHES, HAIR, HAND, SKIN, SHOES = 0, 2, 5, 6, 7  # parts, as in blobs.py
KEEPS, TOP, LEGS, FEET = range(4)

# What only eyes can tell, person by person: all cloth between two heights (metres, soles at 0) is this garment. tilt: the band runs so much lower in front and higher behind, as belts do.
# wide: only so far from the middle, or between these two distances (0.33 if not said, so that sleeves are left alone). x: from here to there across. turn: only so many degrees from the
# front. faces: only what looks forward (above 0) or backward. light, red, warm: only what has this lightness (L), this much red against green (a), this much yellow against blue (b). skin: what counts as skin as well. piece: whole pieces that
# have their middle there. last: after all smoothing, for letters, belts and buttons. hair: cloth that lies on
# the hair of the body he was made over, a collar below a fur hat.
BACK, FRONT, LAST = dict(turn=(90, 180), last=True), dict(turn=(0, 90), last=True), dict(last=True)
KNOWN = {
    'cook': [(TOP, 0.335, 1.0, dict(faces=(0.3, 2))), (LEGS, 0.1, 0.98, dict(light=(0, 38), faces=(-2, 0.3))), (LEGS, 0.1, 0.325, {}), (TOP, 0.3, 1.0, dict(light=(55, 101))), (FEET, 0, 0.1, {}),
             (TOP, 0.335, 1.0, dict(light=(42, 101), turn=(0, 60), last=True))],
    'doctor': [(LEGS, 0.11, 0.6, {}), (FEET, 0, 0.1, {})],
    'farmer': [(TOP, 0.911, 1.2, {}), (LEGS, 0.33, 0.911, {}), (FEET, 0, 0.36, dict(warm=(20, 99))), (FEET, 0, 0.3, {})],
    'fighter_afghan': [(TOP, 0.565, 1.55, {}), (FEET, 0, 0.1, dict(light=(0, 33), skin=True)), (TOP, 0.6, 0.75, LAST)],
    'firefighter': [(KEEPS, 0.8, 0.95, dict(light=(62, 101), **FRONT)), (KEEPS, 0.8, 0.95, dict(warm=(33, 99), light=(48, 101), **FRONT)), (FEET, 0, 0.1, LAST), (LEGS, 0.105, 0.155, LAST), (KEEPS, 0.155, 0.209, LAST)],
    'grandfather': [(FEET, 0, 0.1, {})],
    'guard_old': [(LEGS, 0.105, 0.5, {}), (FEET, 0, 0.09, {}), (LEGS, 0.075, 0.4, LAST), (KEEPS, 0.953, 1.003, dict(light=(0, 30), **LAST)), (KEEPS, 1.375, 1.415, dict(x=(0.06, 0.155), light=(50, 101), **FRONT))],
    'guard_red_beret': [(LEGS, 0.2, 0.935, {}), (FEET, 0, 0.165, {}), (KEEPS, 0.932, 0.988, LAST)],
    'guard_woman': [(KEEPS, 0.69, 0.88, dict(x=(-0.3, -0.185), **LAST)), (TOP, 0.876, 1.2, {}), (LEGS, 0.1, 0.876, {}), (KEEPS, 1.262, 1.342, dict(wide=0.14, **BACK)), (KEEPS, 1.293, 1.34, dict(x=(-0.155, -0.05), light=(38, 101), **FRONT))],
    'lumberjack': [(LEGS, 0.1, 0.92, {}), (KEEPS, 0.925, 0.985, dict(wide=0.1, **FRONT))],
    'man_bald_tie': [(LEGS, 0.1, 0.965, dict(tilt=0.028)), (KEEPS, 1.0, 1.56, dict(wide=0.07, light=(0, 64), turn=(0, 90))), (FEET, 0, 0.085, {}), (KEEPS, 0.965, 1.005, dict(tilt=0.028, light=(0, 27), **LAST))],
    'man_balding': [(LEGS, 0.1, 0.955, dict(tilt=0.018)), (TOP, 1.012, 1.5, dict(tilt=0.018)), (FEET, 0, 0.09, {}), (KEEPS, 0.955, 1.01, dict(tilt=0.018, light=(0, 26), **LAST))],
    'man_black_suit': [(TOP, 0.793, 1.2, dict(tilt=0.013, light=(0, 45))), (LEGS, 0.1, 0.793, dict(tilt=0.013))],
    'man_blue_shirt': [(FEET, 0, 0.1, {}), (TOP, 0.9, 1.0, LAST)],
    'man_checked_shirt': [(TOP, 1.047, 1.2, LAST), (FEET, 0, 0.17, {})],
    'man_club_suit': [(TOP, 0.802, 1.15, dict(tilt=0.017, light=(0, 45))), (LEGS, 0.1, 0.802, dict(tilt=0.017)), (FEET, 0, 0.09, {})],
    'man_denim_cap': [(LEGS, 0.972, 1.01, dict(tilt=0.022, warm=(-99, 0), **LAST))],
    'man_denim_jacket': [(LEGS, 0.55, 0.7, LAST), (KEEPS, 0.942, 0.978, dict(wide=0.075, light=(0, 27), **FRONT))],
    'man_diamond_sweater': [(TOP, 0.93, 1.5, {})],
    'man_down_jacket': [(TOP, 1.45, 1.6, dict(red=(9, 99), wide=0.2, skin=True, **BACK)), (TOP, 1.5, 1.61, dict(red=(12, 99), hair=True)), (KEEPS, 1.5, 1.75, dict(red=(-99, 11), light=(12, 101), wide=0.3, last=True)), (FEET, 0, 0.098, LAST)],
    'man_grey_jacket': [(TOP, 0.85, 1.0, dict(light=(0, 40), warm=(-4, 4), red=(-99, 3)))],
    'man_heavy_coat': [(TOP, 0.64, 1.62, dict(wide=9, tilt=0.012)), (LEGS, 0.1, 0.64, dict(tilt=0.012)), (FEET, 0, 0.1, {}), (TOP, 0.655, 0.8, LAST)],
    'man_miner': [(LEGS, 0.352, 0.6, {}), (FEET, 0, 0.352, {})],
    'man_waistcoat': [(TOP, 0.945, 1.55, {}), (LEGS, 0.1, 0.905, {}), (TOP, 0.94, 1.1, BACK), (LEGS, 0.1, 0.94, BACK), (FEET, 0, 0.09, {}), (LEGS, 0.86, 0.955, dict(wide=0.015, **FRONT))],
    'man_white_shirt': [(KEEPS, 0.972, 1.012, dict(tilt=0.02, light=(0, 45), **LAST)), (KEEPS, 0.95, 0.99, dict(x=(-0.035, 0.005), **FRONT))],
    'mechanic': [(TOP, 0.901, 1.2, dict(tilt=-0.004)), (LEGS, 0.12, 0.901, dict(tilt=-0.004))],
    'nurse': [(TOP, 0.8, 1.5, {}), (LEGS, 0.1, 0.78, {}), (FEET, 0, 0.09, {}), (TOP, 0.8, 1.4, LAST)],
    'paramedic': [(TOP, 0.815, 1.6, {}), (FEET, 0, 0.11, {}), (TOP, 0.825, 0.87, LAST), (FEET, 0, 0.1, LAST), (KEEPS, 0.1, 1.3, dict(wide=0.7, light=(52, 101), warm=(-8, 99), **LAST)), (KEEPS, 1.36, 1.476, dict(wide=0.19, warm=(-7, 99), **BACK)),
                  (KEEPS, 1.33, 1.415, dict(x=(0.09, 0.18), warm=(-7, 99), **FRONT))],
    'pilot_airline': [(TOP, 0.828, 0.9, LAST), (TOP, 0.823, 1.2, dict(light=(0, 45))), (LEGS, 0.1, 0.8, {}), (KEEPS, 0.75, 1.5, dict(wide=0.7, warm=(11, 99), light=(24, 101), **LAST))],
    'pilot_white_shirt': [(KEEPS, 0.98, 1.02, dict(tilt=0.015, light=(0, 45), **LAST)), (KEEPS, 0.955, 1.0, dict(x=(-0.035, 0.02), **FRONT)), (KEEPS, 1.33, 1.39, dict(x=(0.04, 0.09), light=(0, 60), **FRONT)),
                          (KEEPS, 1.45, 1.56, dict(wide=(0.1, 0.3), light=(0, 45), **LAST)), (KEEPS, 1.45, 1.56, dict(wide=(0.1, 0.3), warm=(14, 99), **LAST))],
    'police_blue_shirt': [(TOP, 0.995, 1.1, dict(tilt=0.01)), (LEGS, 0.3, 0.945, dict(tilt=0.01)), (KEEPS, 0.945, 0.995, dict(tilt=0.01, light=(0, 29), **LAST))],
    'police_detective': [(LEGS, 0.075, 0.4, LAST), (LEGS, 0.1, 0.99, dict(light=(0, 50))), (FEET, 0, 0.1, {}), (KEEPS, 0.965, 0.998, dict(tilt=0.01, light=(0, 40), **LAST)), (KEEPS, 0.945, 0.99, dict(x=(-0.035, 0.02), **FRONT)),
                         (KEEPS, 1.335, 1.392, dict(x=(0.035, 0.14), light=(44, 101), **FRONT)), (KEEPS, 1.32, 1.405, dict(wide=0.11, light=(44, 101), **BACK))],
    'police_patrol': [(TOP, 0.998, 1.2, dict(tilt=0.02)), (LEGS, 0.1, 0.962, dict(tilt=0.02)), (FEET, 0, 0.09, {}), (KEEPS, 0.962, 0.998, dict(tilt=0.02, **LAST)), (KEEPS, 1.292, 1.412, dict(wide=0.14, **BACK)), (KEEPS, 1.297, 1.345, dict(x=(0.1, 0.2), light=(36, 101), **FRONT))],
    'police_swat': [(TOP, 0.99, 1.2, dict(tilt=0.008)), (LEGS, 0.2, 0.945, dict(tilt=0.008)), (FEET, 0, 0.23, {}), (KEEPS, 0.945, 0.99, dict(tilt=0.008, **LAST)), (KEEPS, 1.375, 1.445, dict(x=(-0.19, -0.03), warm=(9, 99), light=(28, 101), **FRONT)), (KEEPS, 1.415, 1.52, dict(wide=0.14, warm=(9, 99), light=(28, 101), **BACK)),
                    (KEEPS, 1.32, 1.48, dict(x=(0.09, 0.18), light=(26, 101), **FRONT))],
    'police_vest': [(LEGS, 0.1, 0.95, dict(tilt=0.022, light=(0, 45))), (FEET, 0, 0.09, {}), (KEEPS, 0.95, 1.003, dict(tilt=0.022, light=(0, 38), warm=(1, 99), **LAST)), (KEEPS, 1.32, 1.395, dict(wide=0.105, light=(45, 101), **FRONT)),
                    (KEEPS, 1.42, 1.5, dict(wide=0.1, light=(45, 101), **BACK))],
    'racing_driver': [(TOP, 0.92, 0.965, {}), (LEGS, 0.12, 0.92, {})],
    'ranger': [(TOP, 0.875, 1.0, dict(turn=(90, 180), last=True))],
    'runner': [(FEET, 0, 0.19, {})],
    'soldier_cap_woodland': [(TOP, 0.829, 1.5, dict(turn=(0, 90))), (LEGS, 0.2, 0.829, dict(turn=(0, 90))), (TOP, 0.89, 1.5, {}), (FEET, 0, 0.195, {})],
    'soldier_desert': [(TOP, 0.845, 1.5, dict(turn=(0, 90))), (TOP, 0.862, 1.5, dict(turn=(90, 180))), (TOP, 0.838, 1.5, dict(wide=(0.1, 0.33), turn=(90, 180))), (FEET, 0, 0.21, {}), (TOP, 0.845, 1.0, dict(wide=0.2, **FRONT))],
    'soldier_olive': [(TOP, 0.832, 1.5, {}), (LEGS, 0.2, 0.832, {}), (FEET, 0, 0.112, LAST)],
    'soldier_woodland': [(TOP, 0.838, 1.6, dict(wide=0.42)), (LEGS, 0.2, 0.838, {}), (LEGS, 0.2, 0.853, dict(turn=(90, 180))), (FEET, 0, 0.172, {})],
    'woman_blue_blouse': [(TOP, 0.915, 1.45, {}), (LEGS, 0.41, 0.895, dict(light=(0, 30), skin=True)), (FEET, 0, 0.385, {})],
    'woman_cardigan': [(FEET, 0, 0.26, dict(warm=(1.5, 99))), (FEET, 0, 0.1, {})],
    'woman_leather_jacket': [(KEEPS, 0.9, 1.06, dict(light=(0, 12), wide=0.22)), (FEET, 0, 0.35, {})],
    'woman_long_cardigan': [(TOP, 0.73, 1.02, {}), (LEGS, 0.1, 0.98, dict(light=(0, 20), wide=0.055, turn=(0, 90))), (KEEPS, 0.85, 1.52, dict(light=(60, 101), wide=0.12, turn=(0, 90))),
                            (KEEPS, 1.36, 1.54, dict(wide=0.13, light=(55, 101), **LAST)), (KEEPS, 0.03, 0.12, dict(light=(42, 101), red=(4, 99), **LAST))],
    'woman_navy_suit': [(TOP, 0.836, 1.1, dict(light=(0, 45))), (LEGS, 0.1, 0.836, {}), (KEEPS, 0, 0.1, dict(light=(42, 101), red=(5, 99), **LAST))],
    'woman_parka': [(FEET, 0, 0.3, dict(warm=(1.5, 99))), (FEET, 0, 0.18, {}), (LEGS, 0.262, 0.45, LAST), (LEGS, 0.248, 0.45, BACK)],
    'woman_party_blond': [(FEET, 0, 0.45, {})],
    'woman_party_curls': [(LEGS, 0.5, 0.86, dict(piece=True)), (FEET, 0, 0.12, dict(light=(0, 30), skin=True))],
    'woman_pink_blazer': [(TOP, 0.97, 1.2, dict(wide=0.27, red=(4, 99), skin=True)), (KEEPS, 0.945, 0.985, dict(tilt=0.025, light=(0, 26), turn=(0, 110), last=True)), (KEEPS, 0.955, 1.06, dict(wide=0.035, red=(-99, 3), **FRONT)),
                          (KEEPS, 0.03, 0.13, dict(light=(42, 101), red=(5, 99), **LAST)), (LEGS, 0.105, 0.3, LAST)],
    'woman_red_blazer': [(TOP, 0.875, 1.3, {}), (LEGS, 0.1, 0.86, {}), (FEET, 0, 0.066, LAST)],
    'woman_short_blond': [(TOP, 0.93, 1.1, dict(tilt=0.025)), (LEGS, 0.1, 0.925, dict(tilt=0.025)), (FEET, 0, 0.09, {}), (KEEPS, 0.93, 0.96, dict(tilt=0.025, turn=(0, 110), last=True)), (KEEPS, 0.885, 0.93, dict(x=(-0.03, 0.035), light=(42, 101), **FRONT))],
    'woman_skirt_suit': [(TOP, 0.916, 1.5, {}), (LEGS, 0.408, 0.916, dict(light=(0, 45), skin=True)), (FEET, 0, 0.07, dict(light=(0, 45), red=(-99, 6), skin=True, **LAST))],
    'woman_wool_coat': [(TOP, 0.383, 1.3, {}), (KEEPS, 1.15, 1.6, dict(red=(3, 99))), (LEGS, 0.27, 0.383, {}), (FEET, 0, 0.27, {}), (LEGS, 0.275, 0.378, LAST), (TOP, 1.15, 1.42, dict(light=(0, 19), red=(-99, 2.5), hair=True))],
    'worker_dungarees': [(LEGS, 1.0, 1.55, dict(warm=(-99, -7)))],
    'worker_tool_belt': [(KEEPS, 0.955, 1.035, dict(wide=0.1, **FRONT))],
}
GLOVES = {'man_miner': -0.075}  # how far past the wrist they begin
WORDS = {'none': KEEPS, 'top': TOP, 'trousers': LEGS, 'shoes': FEET}


def lab(c):
    c = np.clip(np.asarray(c, float), 0, 1)
    c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92) @ np.array([[0.4124, 0.2126, 0.0193], [0.3576, 0.7152, 0.1192], [0.1805, 0.0722, 0.9505]]) / [0.9505, 1, 1.089]
    f = np.where(c > 0.008856, np.cbrt(c), 7.787 * c + 16 / 116)
    return np.stack([(116 * f[:, 1] - 16) / 2.2, 500 * (f[:, 0] - f[:, 1]), 200 * (f[:, 1] - f[:, 2])], 1)  # folds change the light more than the colour


def neighbours(x, normal, k=10, reach=0.014):
    """pairs that lie side by side on the same side of the cloth, and how far one lies before the other"""
    d, q = cKDTree(np.c_[x, normal * 0.006]).query(np.c_[x, normal * 0.006], k + 1, distance_upper_bound=reach)
    i, j, d = np.repeat(np.arange(len(x)), k), q[:, 1:].ravel(), d[:, 1:].ravel()
    ok = np.isfinite(d) & (j < len(x))
    i, j = np.unique(np.sort(np.c_[i[ok], j[ok]], 1), axis=0).T
    ok = (normal[i] * normal[j]).sum(1) > 0
    i, j = i[ok], j[ok]
    return i, j, np.abs(((x[i] - x[j]) * (normal[i] + normal[j]) / 2).sum(1))


@njit(cache=True)
def _crumbs(order, i, j, cost, n, scale):
    """small pieces of nearly one colour (Felzenszwalb and Huttenlocher 2004)"""
    root, size, inside = np.arange(n), np.ones(n), np.zeros(n)
    for e in order:
        a, b = i[e], j[e]
        while root[a] != a:
            root[a] = root[root[a]]
            a = root[a]
        while root[b] != b:
            root[b] = root[root[b]]
            b = root[b]
        if a != b and cost[e] <= min(inside[a] + scale / size[a], inside[b] + scale / size[b]) and size[a] + size[b] < 700:
            root[b] = a
            size[a] += size[b]
            inside[a] = cost[e]
    for a in range(n):
        b = a
        while root[b] != b:
            b = root[b]
        root[a] = b
    return root


def pieces(x, normal, color, most=7.5):
    """divides the surface: number of its piece for each blob, and the pairs of neighbours. Small pieces grow together as long as the border between them is no edge on the whole"""
    i, j, step = neighbours(x, normal)
    n, L = len(x), lab(color)
    both, other = np.r_[i, j], np.r_[j, i]
    for _ in range(4):  # smooth within a colour, never across an edge
        w = np.exp(-(((L[both] - L[other]) ** 2).sum(1)) / 60)
        L = (L + np.stack([np.bincount(both, w * L[other, k], n) for k in range(3)], 1)) / (1 + np.bincount(both, w, n))[:, None]
    cost = np.sqrt(((L[i] - L[j]) ** 2).sum(1)) + 9 * np.clip((step - 0.003) / 0.004, 0, 1.4) ** 2  # a hem stands off what it lies on; folds do so a little
    root = _crumbs(np.argsort(cost, kind='stable'), i, j, cost, n, 60.0)
    _, own = np.unique(root, return_inverse=True)
    m = own.max() + 1
    size = np.bincount(own, minlength=m).astype(float)
    mean = np.stack([np.bincount(own, L[:, k], m) for k in range(3)], 1) / size[:, None]
    a, b = own[i], own[j]
    far = a != b
    links = [dict() for _ in range(m)]
    for p, q, c in zip(a[far], b[far], cost[far]):
        for u, v in ((p, q), (q, p)):
            s = links[u].get(v)
            links[u][v] = (s[0] + 1, s[1] + c) if s else (1, c)
    import heapq
    into = np.arange(m)

    def edge(u, v):
        count, sum_ = links[u][v]
        thin = count / np.sqrt(min(size[u], size[v]))  # two that touch at a few blobs only are not one piece
        return 0.6 * sum_ / count + 0.4 * np.sqrt(((mean[u] - mean[v]) ** 2).sum()) + (6 if thin < 0.35 else 0) - (2.5 if min(size[u], size[v]) < 25 else 0)
    heap = [(edge(u, v), u, v, size[u] + size[v]) for u in range(m) for v in links[u] if u < v]
    heapq.heapify(heap)
    while heap:
        c, u, v, was = heapq.heappop(heap)
        if c > most:
            break
        if into[u] != u or into[v] != v or size[u] + size[v] != was:
            continue
        if len(links[u]) < len(links[v]):
            u, v = v, u
        mean[u] = (mean[u] * size[u] + mean[v] * size[v]) / (size[u] + size[v])
        size[u] += size[v]
        into[v] = u
        for q, s in links[v].items():
            links[q].pop(v)
            if q != u:
                o = links[u].get(q)
                links[u][q] = links[q][u] = (o[0] + s[0], o[1] + s[1]) if o else s
        links[v] = {}
        for q in links[u]:
            heapq.heappush(heap, (edge(u, q), u, q, size[u] + size[q]))
    while (into[into] != into).any():
        into = into[into]
    _, own = np.unique(into[own], return_inverse=True)
    return own, i, j, cost, L


def garments(x, normal, color, part, code, name, joints, own, id='', told=None, rules=None):
    """x, normal, color, part: the blobs as they stand for the photographs. code, name: the library's mark and what the nearest place of its mesh is called. joints: places of the joints by
    name. own: whether these are the library's clothes. rules: what the eye says, in place of KNOWN.  ->  0..3 for each blob"""
    out, y = np.zeros(len(x), int), x[:, 1]
    at = np.nonzero(np.isin(part, (CLOTHES, SHOES, SKIN, HAND)) & np.isin(name, ('cloth', 'gear', 'skin')))[0]
    if len(at) < 500:
        return out
    part_, y_, z_, tone_ = part, y, x[:, 2], color
    x, y, part, code, name = x[at], y[at], part[at], code[at], name[at]
    piece, i, j, cost, L = pieces(x, normal[at], color[at])
    hip, knee, ankle, neck = (np.mean([joints[k][1] for k in q]) for q in (('leftUpperLeg', 'rightUpperLeg'), ('leftLowerLeg', 'rightLowerLeg'), ('leftFoot', 'rightFoot'), ('neck',)))
    wrist = {s: joints[s + 'Hand'] for s in ('left', 'right')}
    beyond = np.max([((x - wrist[s]) * (joints[s + 'Hand'] - joints[s + 'LowerArm'])).sum(1) / np.linalg.norm(joints[s + 'Hand'] - joints[s + 'LowerArm']) for s in wrist], 0)  # metres past the wrist
    beyond = np.where(np.abs(x[:, 0]) > 0.3, beyond, -1)
    mark = code.copy()
    if not own:  # the body only says what lies where
        mark = np.where(y < ankle * 0.9, FEET, np.where((y < hip) & (np.abs(x[:, 0]) < 0.35), LEGS, TOP))
    mark = np.where((name == 'gear') | (np.isin(part, (SKIN, HAND))), KEEPS, mark)
    tone = lambda m: np.median(L[m], 0) if m.sum() > 30 else np.array([1e3, 0, 0])
    thigh, shoe = tone((mark == LEGS) & (y > knee + 0.05)), tone((mark == FEET) & (y < ankle * 0.8))
    worn = np.zeros(len(at), int)
    for p in range(piece.max() + 1):
        m = piece == p
        n, has = m.sum(), np.bincount(mark[m], minlength=4)
        if (name[m] == 'gear').mean() > 0.5 or (beyond[m] > 0.01).mean() > 0.6:  # helmets, belts, bags, gloves
            continue
        marks = has[1:].sum()
        if marks < 0.25 * n or (own and (m & (code == 0) & (name == 'cloth')).sum() > marks):  # skin, a shirt under the jacket, a tie, letters
            continue
        low, high = np.percentile(y[m], (3, 97))
        first = 1 + int(has[1:].argmax())
        value = np.full(n, first)
        if has[first] < 0.93 * marks:
            shaft = m & (mark == LEGS)
            if has[FEET] > 0.05 * marks and high < knee + 0.06 and shaft.any() and np.linalg.norm(tone(shaft) - shoe) < 0.7 * np.linalg.norm(tone(shaft) - thigh):  # a boot has the colour of a shoe up to its rim
                value[:] = FEET
            elif has[FEET] < 0.05 * marks and hangs(x[m], low) and high > neck - 0.3:  # a long shirt or a coat, below which something else shows
                value[:] = TOP
            elif has[FEET] < 0.05 * marks and high < neck - 0.3:
                value[:] = LEGS if has[LEGS] > has[TOP] else TOP
            else:  # jacket and trousers, trousers and shoes of one colour: the library's border stays
                value = np.where(code[m] > 0, code[m], first)
        worn[m] = np.where((mark[m] == FEET) & (y[m] < ankle * 1.35) & (value == LEGS), FEET, value)  # black shoes under black trousers
    never = np.isin(part, (SKIN, HAND)) | (name == 'gear')
    for p in np.unique(piece[(y < ankle * 0.7) & (worn == LEGS)]):  # a shoe that the library did not mark
        m = piece == p
        if np.percentile(y[m], 90) < ankle * 1.3:
            worn[m] = FEET
    settle(worn, piece, i, j, cost, never)
    under_hem(worn, piece, i, j, cost, x, hip)
    for _ in range(3):  # single blobs go with what lies around them in their colour
        w = np.exp(-cost ** 2 / 60)
        votes = np.zeros((len(at), 4))
        np.add.at(votes, (i, worn[j]), w)
        np.add.at(votes, (j, worn[i]), w)
        best = votes.argmax(1)
        go = (votes[np.arange(len(at)), best] > 0.66 * votes.sum(1)) & (votes.sum(1) > 1) & ~never & (best != worn)
        worn[go] = best[go]
    for _ in range(3):  # specks: whatever their colour, nobody dyes single stitches otherwise than the rest
        votes = np.zeros((len(at), 4))
        np.add.at(votes, (i, worn[j]), 1)
        np.add.at(votes, (j, worn[i]), 1)
        best = votes.argmax(1)
        go = (votes[np.arange(len(at)), best] > 0.68 * votes.sum(1)) & (votes.sum(1) > 4) & ~never & (best != worn) & (worn > 0) & (best > 0)
        worn[go] = best[go]
    if own:
        alone(worn, i, j, x)
    worn[np.isin(part, (SKIN, HAND)) & (worn == FEET)] = KEEPS
    cloth = (~never | (worn > 0)) & (beyond < 0.05)
    waist = (np.abs(x[:, 0]) < 0.27) & (np.abs(y - hip) < 0.1)
    turn = np.degrees(np.arctan2(x[:, 0], x[:, 2] - (np.median(x[waist, 2]) if waist.any() else 0)))

    def by_eye(rules):
        for label, low, high, how in rules:
            h, side = y + how.get('tilt', 0) * np.cos(np.radians(turn)), how.get('wide', 0.33)
            m = ((name != 'gear') if how.get('skin') else cloth) & (h > low) & (h < high) & (np.abs(x[:, 0]) < np.max(side)) & (np.abs(x[:, 0]) >= (side[0] if isinstance(side, (tuple, list)) else 0))
            for v, key in ((L[:, 0] * 2.2, 'light'), (L[:, 1], 'red'), (L[:, 2], 'warm'), (x[:, 0], 'x'), (np.abs(turn), 'turn'), (normal[at][:, 2], 'faces')):
                if key in how:
                    m &= (v > how[key][0]) & (v < how[key][1])
            if how.get('piece'):
                middle = np.bincount(piece, y) / np.bincount(piece)
                m = cloth & (worn > 0) & ((middle > low) & (middle < high))[piece]
            worn[m] = label
    rules = KNOWN.get(id, ()) if rules is None else rules
    by_eye([r for r in rules if not r[3].get('last') and not r[3].get('hair')])
    rims(worn, x, L, i, j)
    for _ in range(6 if rules else 0):  # a rule by colour leaves specks
        votes = np.zeros((len(at), 4))
        np.add.at(votes, (i, worn[j]), 1)
        np.add.at(votes, (j, worn[i]), 1)
        best = votes.argmax(1)
        go = (votes[np.arange(len(at)), best] > 0.6 * votes.sum(1)) & (votes.sum(1) > 4) & cloth & (best != worn)
        worn[go] = best[go]
    islands(worn, i, j)
    by_eye([r for r in rules if r[3].get('last')])
    worn[(name == 'gear') | (beyond > GLOVES.get(id, 0.05))] = KEEPS
    out[at] = worn
    for label, low, high, how in rules:
        if how.get('hair'):
            m = (part_ == HAIR) & (y_ > low) & (y_ < high) & (z_ < joints['head'][2] + 0.02)  # a beard is hair as well
            for v, key in zip(lab(tone_).T * [[2.2], [1], [1]], ('light', 'red', 'warm')):
                if key in how:
                    m &= (v > how[key][0]) & (v < how[key][1])
            out[m] = label
    if told is not None:
        told.update(piece=piece, at=at)
    return out


def of(id, s, own, b, rules=None):
    """The same for somebody in the making. s: the surface of the body he is made over, standing as photographed; own: whether he wears the library's clothes; b: his blobs"""
    t, name, code = s.place[s.I], np.full(len(s.X), '', object), np.zeros(len(s.X), int)
    name[s.place] = np.array(s.names, object)[s.V['part']]
    code[t] = np.round(s.texture(np.arange(len(t)), np.full((len(t), 3), 1 / 3), 'orm')[:, :1] * 3).astype(int)  # so the library marks tops, trousers and shoes
    code[~np.isin(name, ('cloth', 'gear', 'skin'))] = 0
    use = np.nonzero(np.isin(name, ('cloth', 'gear', 'skin', 'head', 'hair', 'glasses')))[0]
    near = use[cKDTree(s.X[use]).query(b['x'])[1]]
    return garments(*(b[k].astype(float) for k in ('x', 'normal', 'color')), b['part'], code[near], name[near], {k: s.joints[i] for k, i in s.body.J.items()}, own, id, rules=rules).astype(np.uint8)


def written(text):
    """what the eye says of somebody new, as it stands in garments.json: [["top", 0.6, 1.5], ["none", 0.94, 0.98, {"light": [0, 30], "last": true}]]"""
    rules = []
    for r in json.loads(text):
        if not isinstance(r, list) or len(r) not in (3, 4) or r[0] not in WORDS or not all(isinstance(v, (int, float)) for v in r[1:3]) or not isinstance(r[3] if len(r) > 3 else {}, dict):
            raise ValueError(f'{json.dumps(r)} says nothing. One line is ["top", 0.6, 1.5]: {", ".join(WORDS)}, from this height to that, in metres')
        how = r[3] if len(r) > 3 else {}
        odd = set(how) - {'tilt', 'wide', 'x', 'turn', 'faces', 'light', 'red', 'warm', 'skin', 'piece', 'last', 'hair'}
        if odd:
            raise ValueError(f'nobody knows "{odd.pop()}". There are tilt, wide, x, turn, faces, light, red, warm, skin, piece, last, hair (tools/person/garments.py says what they mean)')
        rules.append((WORDS[r[0]], r[1], r[2], how))
    return rules


def hangs(x, low):
    """whether a piece goes on between the legs down to its lower end, as skirts and coats do and trousers do not"""
    middle = np.abs(x[:, 0]) < 0.035
    return middle.sum() > 20 and np.percentile(x[middle, 1], 3) < low + 0.07


def settle(worn, piece, i, j, cost, never, small=420):
    """small pieces inside a garment belong to it, unless they are a thing of its own colour that the library leaves alone: a badge, letters, buttons"""
    n = piece.max() + 1
    size = np.bincount(piece, minlength=n)
    for _ in range(6):
        a, b = np.r_[i, j], np.r_[j, i]
        out_ = piece[a] != piece[b]
        a, b, c = a[out_], b[out_], np.r_[cost, cost][out_]
        count = np.zeros((n, 4))
        np.add.at(count, (piece[a], worn[b]), 1)
        edge = np.bincount(piece[a], c, n) / np.maximum(np.bincount(piece[a], minlength=n), 1)
        now = np.zeros(n, int)
        now[piece] = worn
        fixed = np.bincount(piece, never, n) > 0.5 * size
        best = count[:, 1:].argmax(1) + 1
        inside = count[np.arange(n), best] > 0.62 * np.maximum(count.sum(1), 1)
        go = (size < small) & inside & (best != now) & ~fixed & (count.sum(1) > 0) & ((now > 0) | (edge < 5.5) | (size < 10))
        if not go.any():
            break
        worn[go[piece]] = best[piece][go[piece]]


def rims(worn, x, L, i, j):
    """Where a trouser leg ends and the shoe begins: the colour says it, or, if both have the same, the height. The library marks the last centimetres of the legs as shoes, and dyed jeans had a
    rim in their old colour"""
    for side in (-1, 1):
        mine = (x[:, 0] * side > 0) & (x[:, 1] < 0.2) & ((worn == LEGS) | (worn == FEET))
        leg = (x[:, 0] * side > 0) & (worn == LEGS) & (x[:, 1] > 0.13) & (x[:, 1] < 0.4)
        if leg.sum() < 200 or (worn[mine & (x[:, 1] > 0.12)] == FEET).mean() > 0.4:  # bare legs, boots
            continue
        shoe = mine & (x[:, 1] < 0.06) & (x[:, 2] > np.median(x[leg, 2]) + 0.05)
        if shoe.sum() < 60:
            continue
        near = lambda m: cKDTree(L[m]).query(L[mine], 8)[0].mean(1)
        score = np.zeros(len(x))
        score[mine] = np.clip(near(leg) - near(shoe), -12, 12) + 60 * (0.05 - x[mine, 1])
        a, b = np.r_[i, j], np.r_[j, i]
        ok = mine[a] & mine[b]
        a, b = a[ok], b[ok]
        many = 1 + np.bincount(a, minlength=len(x))
        for _ in range(4):
            score = (score + np.bincount(a, score[b], len(x))) / many
        worn[mine] = np.where(score[mine] > 0, FEET, LEGS)


def under_hem(worn, piece, i, j, cost, x, hip):
    """what lies above the hem of a long coat and goes on from it is coat, however rough the cloth"""
    top = (worn == TOP) & (np.abs(x[:, 0]) < 0.12)
    if top.sum() < 200:
        return
    hem = np.percentile(x[top, 1], 1.5)
    if hem > hip - 0.12:
        return
    n = piece.max() + 1
    size, low = np.bincount(piece, minlength=n), np.full(n, 9.0)
    np.minimum.at(low, piece, x[:, 1])
    for _ in range(4):
        a, b, c = np.r_[i, j], np.r_[j, i], np.r_[cost, cost]
        ok = (piece[a] != piece[b]) & (worn[b] == TOP) & (worn[a] == LEGS)
        touch, edge = np.bincount(piece[a[ok]], minlength=n), np.bincount(piece[a[ok]], c[ok], n)
        go = (touch > 0.6 * np.sqrt(size)) & (edge < 14 * np.maximum(touch, 1)) & (low > hem - 0.03)
        if not go.any():
            return
        worn[go[piece] & (worn == LEGS)] = TOP


def alone(worn, i, j, x, small=450):
    """a small piece of a top that lies away from all others is a watch or a wristband"""
    ok = (worn[i] == TOP) & (worn[j] == TOP)
    _, group = connected_components(coo_matrix((np.ones(ok.sum()), (i[ok], j[ok])), (len(worn),) * 2), directed=False)
    many = np.bincount(group)
    main, few = np.nonzero((worn == TOP) & (many[group] >= small))[0], np.nonzero((worn == TOP) & (many[group] < small))[0]
    if len(main) and len(few):
        near = np.full(len(many), 9.0)
        np.minimum.at(near, group[few], cKDTree(x[main]).query(x[few])[0])
        worn[few[near[group[few]] > 0.02]] = KEEPS


def islands(worn, i, j, small=90):
    """a few blobs of one garment in the middle of another belong to that one"""
    for _ in range(3):
        same = (worn[i] == worn[j]) & (worn[i] > 0)
        _, group = connected_components(coo_matrix((np.ones(same.sum()), (i[same], j[same])), (len(worn),) * 2), directed=False)
        many = np.bincount(group)
        a, b = np.r_[i, j], np.r_[j, i]
        out = (worn[a] > 0) & (many[group[a]] < small) & (group[a] != group[b])
        votes = np.zeros((len(many), 4))
        np.add.at(votes, (group[a[out]], worn[b[out]]), 1)
        best = votes[:, 1:].argmax(1) + 1
        go = votes[np.arange(len(many)), best] > 0.7 * np.maximum(votes.sum(1), 1)
        m = go[group] & (worn > 0) & (many[group] < small) & (best[group] != worn)
        if not m.any():
            return
        worn[m] = best[group][m]

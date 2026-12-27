"""Which garment each blob belongs to, for games give people other clothes by dyeing them: 0 what keeps its colour, 1 the top, 2 trousers or skirt, 3 shoes and boots.

The library's roughness picture marks tops, trousers and shoes (red, in thirds), but roughly: a long shirt changes in the middle, the shaft of a boot counts as trousers, a pink blazer as
skin. And whoever was made from a sentence wears other clothes than his body did. So the surface is divided first into pieces of one cloth, which end at a change of colour or at a hem,
and then each piece as a whole gets one number: what the marks in it say for the most part, and where it lies."""
import numpy as np
from numba import njit
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

CLOTHES, SKIN, HAND, SHOES = 0, 6, 5, 7  # parts, as in blobs.py
KEEPS, TOP, LEGS, FEET = range(4)

# What only eyes can tell, person by person: all cloth between two heights (metres, soles at 0) is this garment. wide: only so far from the middle (0.33 if
# not said, so that sleeves and cuffs are left alone). skin: what counts as skin as well. light, red, warm: only what has this
# lightness (L), this much red against green (a), this much yellow against blue (b). front: not on the back. piece: whole pieces that have their middle there.
KNOWN = {
    'cook': [(TOP, 0.3, 1.0, dict(light=(55, 101))), (LEGS, 0.1, 0.98, dict(light=(0, 38))), (FEET, 0, 0.1, {})],
    'doctor': [(LEGS, 0.11, 0.6, {}), (FEET, 0, 0.1, {})],
    'farmer': [(TOP, 0.92, 1.2, {}), (LEGS, 0.33, 0.905, {}), (FEET, 0, 0.36, dict(warm=(20, 99))), (FEET, 0, 0.3, {})],
    'fighter_afghan': [(TOP, 0.565, 1.55, {}), (FEET, 0, 0.1, dict(light=(0, 33), skin=True))],
    'firefighter': [(FEET, 0, 0.1, {})],
    'grandfather': [(FEET, 0, 0.1, {})],
    'guard_red_beret': [(LEGS, 0.2, 0.8, {}), (FEET, 0, 0.165, {})],
    'lumberjack': [(LEGS, 0.1, 0.92, {})],
    'man_bald_tie': [(KEEPS, 1.0, 1.56, dict(wide=0.07, light=(0, 64))), (KEEPS, 0.94, 0.99, dict(light=(0, 20))), (FEET, 0, 0.085, {})],
    'man_balding': [(KEEPS, 0.94, 1.0, dict(light=(0, 30)))],
    'man_black_suit': [(TOP, 0.8, 1.2, dict(light=(0, 45))), (LEGS, 0.1, 0.77, {})],
    'man_blue_shirt': [(FEET, 0, 0.1, {})],
    'man_diamond_sweater': [(TOP, 0.93, 1.5, {})],
    'man_down_jacket': [(FEET, 0, 0.095, {})],
    'man_grey_jacket': [(TOP, 0.85, 1.0, dict(light=(0, 40), warm=(-4, 4)))],
    'man_heavy_coat': [(TOP, 0.635, 1.62, dict(wide=9)), (LEGS, 0.1, 0.635, {}), (FEET, 0, 0.1, {})],
    'man_miner': [(FEET, 0, 0.42, {})],
    'man_waistcoat': [(TOP, 0.945, 1.55, {}), (LEGS, 0.1, 0.905, {})],
    'mechanic': [(TOP, 0.905, 1.2, {}), (LEGS, 0.12, 0.89, {})],
    'nurse': [(TOP, 0.8, 1.5, {}), (LEGS, 0.1, 0.78, {}), (FEET, 0, 0.09, {})],
    'paramedic': [(TOP, 0.815, 1.6, {}), (FEET, 0, 0.11, {})],
    'police_detective': [(LEGS, 0.1, 0.99, dict(light=(0, 50))), (FEET, 0, 0.1, {})],
    'police_patrol': [(LEGS, 0.1, 0.8, {}), (FEET, 0, 0.09, {})],
    'police_swat': [(FEET, 0, 0.23, {})],
    'police_vest': [(KEEPS, 0.955, 0.985, dict(light=(0, 24)))],
    'racing_driver': [(LEGS, 0.12, 0.895, {})],
    'runner': [(FEET, 0, 0.19, {})],
    'soldier_cap_woodland': [(FEET, 0, 0.195, {})],
    'soldier_desert': [(FEET, 0, 0.21, {})],
    'soldier_olive': [(FEET, 0, 0.115, {})],
    'soldier_woodland': [(TOP, 0.85, 1.6, dict(wide=0.42)), (FEET, 0, 0.16, {})],
    'woman_blue_blouse': [(TOP, 0.915, 1.45, {}), (LEGS, 0.41, 0.895, dict(light=(0, 30), skin=True)), (FEET, 0, 0.385, {})],
    'woman_cardigan': [(FEET, 0, 0.26, dict(warm=(1.5, 99))), (FEET, 0, 0.1, {})],
    'woman_leather_jacket': [(KEEPS, 0.9, 1.06, dict(light=(0, 12))), (FEET, 0, 0.35, {})],
    'woman_long_cardigan': [(TOP, 0.73, 1.02, {}), (LEGS, 0.1, 0.98, dict(light=(0, 20), wide=0.055, front=True)), (KEEPS, 0.85, 1.52, dict(light=(60, 101), wide=0.12, front=True))],
    'woman_navy_suit': [(TOP, 0.86, 1.1, dict(light=(0, 45))), (LEGS, 0.1, 0.83, {})],
    'woman_parka': [(FEET, 0, 0.3, dict(warm=(1.5, 99))), (FEET, 0, 0.18, {})],
    'woman_party_blond': [(FEET, 0, 0.45, {})],
    'woman_party_curls': [(LEGS, 0.5, 0.86, dict(piece=True)), (FEET, 0, 0.12, dict(light=(0, 30), skin=True))],
    'woman_red_blazer': [(TOP, 0.875, 1.3, {}), (LEGS, 0.1, 0.86, {}), (FEET, 0, 0.09, {})],
    'woman_short_blond': [(TOP, 0.925, 1.1, {})],
    'woman_skirt_suit': [(TOP, 0.93, 1.5, {}), (LEGS, 0.39, 0.9, dict(light=(0, 45), skin=True))],
    'woman_wool_coat': [(TOP, 0.383, 1.3, {}), (KEEPS, 1.15, 1.6, dict(red=(3, 99))), (LEGS, 0.27, 0.383, {}), (FEET, 0, 0.27, {})],
    'worker_dungarees': [(LEGS, 1.0, 1.55, dict(warm=(-99, -7)))],
}
GLOVES = {'man_miner': -0.075}  # how far past the wrist they begin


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


def garments(x, normal, color, part, code, name, joints, own, id='', told=None):
    """x, normal, color, part: the blobs as they stand for the photographs. code, name: the library's mark and what the nearest place of its mesh is called. joints: places of the joints by
    name. own: whether these are the library's clothes.  ->  0..3 for each blob"""
    out, y = np.zeros(len(x), int), x[:, 1]
    at = np.nonzero(np.isin(part, (CLOTHES, SHOES, SKIN, HAND)) & np.isin(name, ('cloth', 'gear', 'skin')))[0]
    if len(at) < 500:
        return out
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
    for label, low, high, how in KNOWN.get(id, ()):
        m = ((name != 'gear') if how.get('skin') else cloth) & (y > low) & (y < high) & (np.abs(x[:, 0]) < how.get('wide', 0.33))
        for k, times, key in ((0, 2.2, 'light'), (1, 1, 'red'), (2, 1, 'warm')):
            if key in how:
                m &= (L[:, k] * times > how[key][0]) & (L[:, k] * times < how[key][1])
        if how.get('front'):
            m &= x[:, 2] > 0.02
        if how.get('piece'):
            n = np.bincount(piece)
            middle = np.bincount(piece, y) / n
            m = cloth & (worn > 0) & ((middle > low) & (middle < high))[piece]
        worn[m] = label
    for _ in range(6 if id in KNOWN else 0):  # a rule by colour leaves specks
        votes = np.zeros((len(at), 4))
        np.add.at(votes, (i, worn[j]), 1)
        np.add.at(votes, (j, worn[i]), 1)
        best = votes.argmax(1)
        go = (votes[np.arange(len(at)), best] > 0.6 * votes.sum(1)) & (votes.sum(1) > 4) & cloth & (best != worn)
        worn[go] = best[go]
    islands(worn, i, j)
    worn[(name == 'gear') | (beyond > GLOVES.get(id, 0.05))] = KEEPS
    out[at] = worn
    if told is not None:
        told.update(piece=piece, at=at)
    return out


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

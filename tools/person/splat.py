"""Draws soft blobs (Gaussian splats) on the processor, and says how the picture would change with each of them.

No graphics card, no licence but this repository's: the picture is cut into tiles, every tile is drawn front to back by one thread.
`draw` is an ordinary PyTorch function: a loss on its picture can be led back to the blobs."""
import numba as nb
import numpy as np
import torch

TILE = 32
REACH = 9.5  # squared distance, in widths, at which a blob ends


@nb.njit(cache=True, fastmath=True)
def _boxes(mu, cov, w, h, lo, hi):
    n = 0
    for i in range(len(mu)):
        rx, ry = np.sqrt(cov[i, 0] * REACH), np.sqrt(cov[i, 2] * REACH)
        x0, x1 = int(np.floor(mu[i, 0] - rx)), int(np.ceil(mu[i, 0] + rx))
        y0, y1 = int(np.floor(mu[i, 1] - ry)), int(np.ceil(mu[i, 1] + ry))
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, w), min(y1, h)
        lo[i, 0], lo[i, 1], hi[i, 0], hi[i, 1] = x0, y0, x1, y1
        if x0 < x1 and y0 < y1:
            n += ((x1 - 1) // TILE - x0 // TILE + 1) * ((y1 - 1) // TILE - y0 // TILE + 1)
    return n


@nb.njit(cache=True)
def _bin(order, lo, hi, tx, ty, start, item):
    """which blobs touch which tile, nearest first"""
    for i in order:
        if lo[i, 0] < hi[i, 0] and lo[i, 1] < hi[i, 1]:
            for y in range(lo[i, 1] // TILE, (hi[i, 1] - 1) // TILE + 1):
                for x in range(lo[i, 0] // TILE, (hi[i, 0] - 1) // TILE + 1):
                    start[y * tx + x + 1] += 1
    for t in range(tx * ty):
        start[t + 1] += start[t]
    at = start[:-1].copy()
    for i in order:
        if lo[i, 0] < hi[i, 0] and lo[i, 1] < hi[i, 1]:
            for y in range(lo[i, 1] // TILE, (hi[i, 1] - 1) // TILE + 1):
                for x in range(lo[i, 0] // TILE, (hi[i, 0] - 1) // TILE + 1):
                    item[at[y * tx + x]] = i
                    at[y * tx + x] += 1


@nb.njit(cache=True, fastmath=True, inline='always')
def _row(out, x0, n, dx, dy, a, b, c, alpha):
    """one row of one blob: alpha * exp(-q / 2), written so that the compiler can do eight pixels at once"""
    k = c * dy * dy
    for x in range(n):
        d = dx + x
        q = a * d * d + 2 * b * d * dy + k
        e = max(0.0, 1.0 - q * np.float32(1 / 512))
        e *= e
        e *= e
        e *= e
        e *= e
        e *= e
        e *= e
        e *= e
        e *= e
        out[x] = alpha * e


@nb.njit(cache=True, fastmath=True, parallel=True)
def _forward(mu, inv, alpha, color, lo, hi, start, item, tx, ty, w, h, image, left):
    C = color.shape[1]
    for t in nb.prange(tx * ty):
        X0, Y0 = (t % tx) * TILE, (t // tx) * TILE
        X1, Y1 = min(X0 + TILE, w), min(Y0 + TILE, h)
        T = np.ones((TILE, TILE), np.float32)
        S = np.zeros((TILE, C, TILE), np.float32)
        e = np.empty(TILE, np.float32)
        for k in range(start[t], start[t + 1]):
            i = item[k]
            x0, x1, y0, y1 = max(lo[i, 0], X0), min(hi[i, 0], X1), max(lo[i, 1], Y0), min(hi[i, 1], Y1)
            n = x1 - x0
            for y in range(y0, y1):
                _row(e, x0, n, x0 + np.float32(0.5) - mu[i, 0], y + np.float32(0.5) - mu[i, 1], inv[i, 0], inv[i, 1], inv[i, 2], alpha[i])
                Tr = T[y - Y0]
                for x in range(n):
                    e[x] *= Tr[x0 - X0 + x]
                for c in range(C):
                    v, s = color[i, c], S[y - Y0, c]
                    for x in range(n):
                        s[x0 - X0 + x] += e[x] * v
                for x in range(n):
                    Tr[x0 - X0 + x] -= e[x]
            if (k - start[t]) % 24 == 23 and T[:Y1 - Y0, :X1 - X0].max() < 0.002:
                break
        for y in range(Y0, Y1):
            for x in range(X0, X1):
                left[y, x] = T[y - Y0, x - X0]
                for c in range(C):
                    image[y, x, c] = S[y - Y0, c, x - X0]


@nb.njit(cache=True, fastmath=True, parallel=True)
def _backward(mu, inv, alpha, color, lo, hi, start, item, tx, ty, w, h, gi, gl, out):
    """out, one row per pair of blob and tile: change with alpha, with x, y, with the moments xx, xy, yy, and with each colour"""
    C = color.shape[1]
    for t in nb.prange(tx * ty):
        X0, Y0 = (t % tx) * TILE, (t // tx) * TILE
        X1, Y1 = min(X0 + TILE, w), min(Y0 + TILE, h)
        size = 0
        for k in range(start[t], start[t + 1]):
            i = item[k]
            size += (min(hi[i, 0], X1) - max(lo[i, 0], X0)) * (min(hi[i, 1], Y1) - max(lo[i, 1], Y0))
        if size == 0:
            continue
        E, F = np.empty(size, np.float32), np.empty(size, np.float32)  # what each blob covers, and how much light still gets to it
        T = np.ones((TILE, TILE), np.float32)
        at, stop = 0, start[t + 1]
        for k in range(start[t], start[t + 1]):
            i = item[k]
            x0, x1, y0, y1 = max(lo[i, 0], X0), min(hi[i, 0], X1), max(lo[i, 1], Y0), min(hi[i, 1], Y1)
            n = x1 - x0
            for y in range(y0, y1):
                e, f, Tr = E[at:at + n], F[at:at + n], T[y - Y0]
                _row(e, x0, n, x0 + np.float32(0.5) - mu[i, 0], y + np.float32(0.5) - mu[i, 1], inv[i, 0], inv[i, 1], inv[i, 2], alpha[i])
                for x in range(n):
                    f[x] = Tr[x0 - X0 + x]
                    Tr[x0 - X0 + x] *= 1 - e[x]
                at += n
            if (k - start[t]) % 24 == 23 and T[:Y1 - Y0, :X1 - X0].max() < 0.002:
                stop = k + 1
                break
        G = np.zeros((TILE, C, TILE), np.float32)
        B = np.zeros((TILE, TILE), np.float32)  # what the light that passes is worth
        for y in range(Y0, Y1):
            for x in range(X0, X1):
                B[y - Y0, x - X0] = gl[y, x]
                for c in range(C):
                    G[y - Y0, c, x - X0] = gi[y, x, c]
        p = np.empty(TILE, np.float32)
        for k in range(stop - 1, start[t] - 1, -1):
            i = item[k]
            x0, x1, y0, y1 = max(lo[i, 0], X0), min(hi[i, 0], X1), max(lo[i, 1], Y0), min(hi[i, 1], Y1)
            n = x1 - x0
            at -= n * (y1 - y0)
            m = at
            s0 = s1 = s2 = s3 = s4 = s5 = np.float32(0)
            for y in range(y0, y1):
                e, f, b = E[m:m + n], F[m:m + n], B[y - Y0]
                m += n
                for x in range(n):
                    p[x] = 0
                for c in range(C):
                    v, g, s = color[i, c], G[y - Y0, c], np.float32(0)
                    for x in range(n):
                        p[x] += v * g[x0 - X0 + x]
                        s += f[x] * e[x] * g[x0 - X0 + x]
                    out[k, 6 + c] += s
                dx, dy = x0 + np.float32(0.5) - mu[i, 0], y + np.float32(0.5) - mu[i, 1]
                t0 = t1 = t2 = np.float32(0)
                for x in range(n):
                    was = b[x0 - X0 + x]
                    z = f[x] * (p[x] - was) * e[x]
                    b[x0 - X0 + x] = was + e[x] * (p[x] - was)
                    d = dx + x
                    t0 += z
                    t1 += z * d
                    t2 += z * d * d
                s0 += t0
                s1 += t1
                s2 += t0 * dy
                s3 += t2
                s4 += t1 * dy
                s5 += t0 * dy * dy
            out[k, 0], out[k, 1], out[k, 2], out[k, 3], out[k, 4], out[k, 5] = s0, s1, s2, s3, s4, s5


@nb.njit(cache=True)
def _gather(item, out, n):
    r = np.zeros((n, out.shape[1]), np.float32)
    for k in range(len(item)):
        i = item[k]
        for c in range(out.shape[1]):
            r[i, c] += out[k, c]
    return r


class _Draw(torch.autograd.Function):
    @staticmethod
    def forward(ctx, mu, cov, alpha, color, depth, w, h):
        m, s, a, c = (t.detach().contiguous().numpy().astype(np.float32, copy=False) for t in (mu, cov, alpha, color))
        det = s[:, 0] * s[:, 2] - s[:, 1] ** 2
        inv = np.stack([s[:, 2] / det, -s[:, 1] / det, s[:, 0] / det], 1).astype(np.float32)
        order = np.argsort(depth.detach().numpy(), kind='stable')
        order = order[(a[order] > 1e-4) & np.isfinite(inv[order]).all(1)]
        lo, hi = np.zeros((len(m), 2), np.int64), np.zeros((len(m), 2), np.int64)
        n = _boxes(m, s, w, h, lo, hi)
        used = np.zeros(len(m), bool)
        used[order] = True
        hi[~used] = lo[~used]
        tx, ty = (w + TILE - 1) // TILE, (h + TILE - 1) // TILE
        start, item = np.zeros(tx * ty + 1, np.int64), np.zeros(n, np.int64)
        _bin(order, lo, hi, tx, ty, start, item)
        item = item[:start[-1]]
        image, left = np.zeros((h, w, c.shape[1]), np.float32), np.ones((h, w), np.float32)
        _forward(m, inv, a, c, lo, hi, start, item, tx, ty, w, h, image, left)
        ctx.kept = (m, inv, a, c, lo, hi, start, item, tx, ty, w, h)
        return torch.from_numpy(image), torch.from_numpy(left)

    @staticmethod
    def backward(ctx, gi, gl):
        m, inv, a, c, lo, hi, start, item, tx, ty, w, h = ctx.kept
        out = np.zeros((len(item), 6 + c.shape[1]), np.float32)
        _backward(m, inv, a, c, lo, hi, start, item, tx, ty, w, h, gi.contiguous().numpy(), gl.contiguous().numpy(), out)
        r = _gather(item, out, len(m))
        A, B, C = inv.T
        gmu = np.stack([A * r[:, 1] + B * r[:, 2], B * r[:, 1] + C * r[:, 2]], 1)
        # half of u u^T with u = inverse * d
        xx, xy, yy = r[:, 3], r[:, 4], r[:, 5]
        gcov = np.stack([0.5 * (A * A * xx + 2 * A * B * xy + B * B * yy), A * B * xx + (A * C + B * B) * xy + B * C * yy, 0.5 * (B * B * xx + 2 * B * C * xy + C * C * yy)], 1)
        ga = r[:, 0] / np.maximum(a, 1e-6)
        return torch.from_numpy(gmu), torch.from_numpy(gcov), torch.from_numpy(ga), torch.from_numpy(r[:, 6:]), None, None, None


def draw(mu, cov, alpha, color, depth, w, h):
    """mu: n x 2 pixels, cov: n x 3 (xx, xy, yy), alpha: n below 1, color: n x c, depth: n.  ->  picture h x w x c on black, and what of the background is left, h x w"""
    return _Draw.apply(mu, cov, alpha, color, depth, w, h)


def flat(c, x, S, soft=0.2):
    """blobs in space (places n x 3, covariances n x 3 x 3) as a camera sees them: places, covariances and distances on the picture.
    `soft`: the pixel's own width, squared"""
    R, t = torch.as_tensor(c.R, dtype=torch.float32), torch.as_tensor(c.t, dtype=torch.float32)
    v = x @ R.T + t
    z = v[:, 2].clamp(min=0.05)
    px, py = v[:, 0] / z, v[:, 1] / z
    mu = torch.stack([c.f * px + c.cx, c.f * py + c.cy], 1)
    k = (c.f / z)[:, None]
    a, b = k * (R[0] - px[:, None] * R[2]), k * (R[1] - py[:, None] * R[2])  # how the picture changes with a step in space
    Sa, Sb = (S @ a[..., None])[..., 0], (S @ b[..., None])[..., 0]
    return mu, torch.stack([(a * Sa).sum(1) + soft, (a * Sb).sum(1), (b * Sb).sum(1) + soft], 1), v[:, 2]

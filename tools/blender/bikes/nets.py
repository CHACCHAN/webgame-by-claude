"""
Surface nets (numpy only): the skin of a signed distance as a mesh of near-square quads, for shapes that no chart unrolls
well (a closed hand, a boot). `mesh(f, lo, hi, step)` → (P, N, T): points on f = 0, the gradient's normals, triangles with
their front outwards.
"""
import numpy as np


def _gradient(f, P, h):
    e = np.eye(3) * h
    g = np.stack([f(P + e[k]) - f(P - e[k]) for k in range(3)], -1) / (2 * h)
    return g


def _some(f, X, chunk=200000):
    return np.concatenate([f(X[i:i + chunk]) for i in range(0, len(X), chunk)]) if len(X) else np.zeros(0)


def field(f, lo, step, n, coarse=4):
    """f on the grid, worked out only near its skin (f a distance or less than one); elsewhere the coarse grid's value"""
    m = -(-(n - 1) // coarse) + 1
    at = lambda I, h: lo + h * I
    I = np.stack(np.meshgrid(*[np.arange(k) for k in m], indexing='ij'), -1).reshape(-1, 3)
    C = _some(f, at(I, step * coarse)).reshape(m)
    near = np.abs(C) < step * coarse * 1.9
    F = C
    for a in range(3):
        F = np.repeat(F, coarse, a)
        near = np.repeat(near, coarse, a)
        F, near = (np.roll(A, coarse // 2, a) for A in (F, near))              # each fine point takes the nearest coarse one
        first = [slice(None)] * 3
        first[a], src = slice(0, coarse // 2), [slice(None)] * 3
        src[a] = slice(coarse // 2, coarse // 2 + 1)
        F[tuple(first)], near[tuple(first)] = F[tuple(src)], near[tuple(src)]
    cut = tuple(slice(0, k) for k in n)
    F, near = F[cut].copy(), near[cut]
    F[near] = _some(f, at(np.stack(np.nonzero(near), -1), step))
    return F


def mesh(f, lo, hi, step, settle=3):
    lo, hi = np.asarray(lo, float), np.asarray(hi, float)
    n = np.maximum(np.ceil((hi - lo) / step).astype(int), 2) + 1
    F = field(f, lo, step, n)
    S = F < 0
    c = n - 1                                                                  # cells
    # the crossings of every cell's twelve edges, averaged
    total, count = np.zeros((*c, 3)), np.zeros(c)
    for a in range(3):
        b, d = (a + 1) % 3, (a + 2) % 3
        s0 = [slice(None)] * 3
        s1 = [slice(None)] * 3
        s0[a], s1[a] = slice(0, -1), slice(1, None)
        f0, f1 = F[tuple(s0)], F[tuple(s1)]
        cross = S[tuple(s0)] != S[tuple(s1)]
        t = np.where(cross, f0 / np.where(np.abs(f0 - f1) < 1e-15, 1e-15, f0 - f1), 0.0)
        for i in (0, 1):
            for j in (0, 1):
                sl = [slice(None)] * 3
                sl[b] = slice(i, i - 1 if i == 0 else None)
                sl[d] = slice(j, j - 1 if j == 0 else None)
                cr, tt = cross[tuple(sl)], t[tuple(sl)]
                total[..., a] += tt
                total[..., b] += i * cr
                total[..., d] += j * cr
                count += cr
    on = count > 0
    where = np.full(c, -1)
    where[on] = np.arange(on.sum())
    cell = np.stack(np.nonzero(on), -1)
    P = lo + step * (cell + total[on] / count[on][:, None])
    # a quad round every crossed edge
    quads = []
    for a in range(3):
        b, d = (a + 1) % 3, (a + 2) % 3
        s0 = [slice(1, -1)] * 3
        s1 = [slice(1, -1)] * 3
        s0[a], s1[a] = slice(0, -1), slice(1, None)
        cross = S[tuple(s0)] != S[tuple(s1)]
        out = S[tuple(s0)]
        i = np.stack(np.nonzero(cross), -1)
        i[:, b] += 1
        i[:, d] += 1
        eb, ed = np.eye(3, dtype=int)[b], np.eye(3, dtype=int)[d]
        q = np.stack([where[tuple((i - x).T)] for x in (eb + ed, ed, 0 * eb, eb)], 1)
        flip = ~out[tuple(np.stack(np.nonzero(cross), -1).T)]
        q[flip] = q[flip][:, ::-1]
        quads.append(q)
    Q = np.concatenate(quads)
    Q = Q[(Q >= 0).all(1)]
    for _ in range(settle):
        g = _gradient(f, P, step * 0.2)
        P = P - np.clip(f(P), -step, step)[:, None] * g / np.maximum((g * g).sum(-1, keepdims=True), 0.05)
    N = _gradient(f, P, step * 0.25)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    # the shorter diagonal
    a = np.linalg.norm(P[Q[:, 0]] - P[Q[:, 2]], axis=1) <= np.linalg.norm(P[Q[:, 1]] - P[Q[:, 3]], axis=1)
    T = np.concatenate([np.where(a[:, None], Q[:, [0, 1, 2]], Q[:, [0, 1, 3]]), np.where(a[:, None], Q[:, [0, 2, 3]], Q[:, [1, 2, 3]])])
    return P, N, T

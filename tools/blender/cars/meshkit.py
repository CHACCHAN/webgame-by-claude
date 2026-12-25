"""
A body told as a fair sheet of triangles instead of a formula (Blender side): what panelkit asks of a body and of a chart, for
cars whose skin was solved as one sheet through the lines traced in their photographs.

  * `Skin`: the sheet of the car's left half (x ≥ 0): places, triangles, the flat map it was solved in. As a body it gives the
    distance to the sheet (its triangles bulge after their corners' normals, so that a sheet of 2 cm triangles is round), as a
    chart its flat map: any part of it can be cut into panels, undercuts and lips included.
  * `folds`: small shapes laid on the large one: functions of the place (x ≥ 0, y, z) that say how far the skin stands out along
    its normal there (a step in a bonnet, the hollow of a door). The sheet carries what the lines could solve, the folds what is
    finer than its triangles; both together have one normal.
  * `ring`: a closed outline out of lines that were traced one by one: turned to follow each other, run on a little where they
    end short, cut where they cross.

Frame: the game's car frame (x = the car's left, y up, z forward).
"""
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import surfkit as sk
from panelkit import dot, unit

UP = 0.030                                    # how far over the sheet the chart's rays start


def load(path, *names):
    """a sheet as it is stored: V (float32), T (uint16 / uint32), uv (float32), by name"""
    d = np.load(path)
    return [Skin(d[n + '_V'].astype(float), d[n + '_T'].astype(int), d[n + '_uv'].astype(float)) for n in names]


def vertex_normals(V, T):
    n = np.zeros_like(V)
    A = V[T]
    f = unit(np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0]))
    for k in range(3):
        a, b = unit(A[:, (k + 1) % 3] - A[:, k]), unit(A[:, (k + 2) % 3] - A[:, k])
        np.add.at(n, T[:, k], f * np.arccos(np.clip(dot(a, b), -1, 1))[:, None])
    return unit(n)


def bary(A, P):
    """the coordinates of points in the planes of their triangles A (n × 3 × 3, or n × 3 × 2 flat)"""
    e1, e2, w = A[:, 1] - A[:, 0], A[:, 2] - A[:, 0], P - A[:, 0]
    a, b, c, p, q = dot(e1, e1), dot(e1, e2), dot(e2, e2), dot(w, e1), dot(w, e2)
    den = np.maximum(a * c - b * b, 1e-20)
    v, u = (c * p - b * q) / den, (a * q - b * p) / den
    return np.stack([1 - u - v, v, u], 1)


class Skin:
    """a sheet of triangles (left half, wound to look outwards) as body and chart; `folds`: what lies on it"""

    reach = 0.110

    def __init__(self, V, T, uv, folds=(), N=None, bvh=None, deep=0.0):
        self.V, self.T, self.Q, self.folds, self.deep = V, T, uv, tuple(folds), deep
        if N is None:
            N = vertex_normals(V, T)
            N[np.abs(V[:, 0]) < 1e-6, 0] = 0.0
            N = unit(N)
        self.N = N
        self.bvh = bvh or (BVHTree.FromPolygons(V.tolist(), T.tolist(), all_triangles=True), BVHTree.FromPolygons(np.c_[uv, np.zeros(len(uv))].tolist(), T.tolist(), all_triangles=True))
        e = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1)
        u, inv, count = np.unique(e, axis=0, return_inverse=True, return_counts=True)
        self.rim = (count[inv.ravel()] == 1).reshape(3, -1).any(0)

    def with_folds(self, *folds):
        """the same sheet with other small shapes on it"""
        return Skin(self.V, self.T, self.Q, folds, self.N, self.bvh, self.deep)

    def sunk(self, d):
        """the same sheet `d` metres further in (fitkit.sunk asks for it)"""
        return Skin(self.V, self.T, self.Q, self.folds, self.N, self.bvh, self.deep + d)

    # ------------------------------------------------------------------------------------------------ the body

    def _near(self, P):
        """→ (the nearest triangle, the place's coordinates in it) of points with x ≥ 0"""
        find = self.bvh[0].find_nearest
        got = [find(p) for p in P.tolist()]
        k = np.array([g[2] for g in got], int)
        X = np.array([g[0][:] for g in got], float).reshape(-1, 3)
        return k, np.clip(bary(self.V[self.T[k]], X), 0, 1)

    def _at(self, k, b):
        """→ (the place on the flat triangle, the normal, how far the skin bulges over it)"""
        t = self.T[k]
        A, M = self.V[t], self.N[t]
        X = np.einsum('ij,ijk->ik', b, A)
        n = unit(np.einsum('ij,ijk->ik', b, M))
        h = 0.75 * (b * np.einsum('ijk,ijk->ij', A - X[:, None], M) * np.einsum('ijk,ik->ij', M, n)).sum(1)
        return X, n, h

    def rise(self, P):
        """the folds' share, metres along the normal"""
        d = np.zeros(len(P))
        for f in self.folds:
            d = d + f(P[:, 0], P[:, 1], P[:, 2])
        return d

    def _flat(self, P):
        P = np.asarray(P, float)
        q = P.reshape(-1, 3).copy()
        s = np.where(q[:, 0] < 0, -1.0, 1.0)
        q[:, 0] = np.abs(q[:, 0])
        bad = np.isnan(q).any(1)
        if bad.any():
            q[bad] = self.V[0]
        return q, s, bad

    def __call__(self, P):
        q, _, bad = self._flat(P)
        X, n, h = self._at(*self._near(q))
        f = dot(q - X, n) - h - self.rise(q) + self.deep
        f[bad] = np.nan
        return f.reshape(np.shape(P)[:-1])

    def normal(self, P, h=4e-4):
        q, s, bad = self._flat(P)
        _, n, _ = self._at(*self._near(q))
        if self.folds:
            g = np.stack([(self.rise(q + e) - self.rise(q - e)) / (2 * h) for e in np.eye(3) * h], 1)
            n = unit(n - g + n * dot(g, n)[:, None])
        n = n * np.stack([s, np.ones(len(s)), np.ones(len(s))], 1)
        n[bad] = np.nan
        return n.reshape(np.shape(P))

    def shoot(self, O, D, t0=0.0, t1=3.0, steps=48, iters=22, last=False):
        """the skin along the rays O + t·D (rays that start on the car's right are taken over to its left)"""
        O, D = np.broadcast_arrays(np.asarray(O, float), np.asarray(D, float))
        shape = O.shape
        O, D = O.reshape(-1, 3).copy(), D.reshape(-1, 3).copy()
        s = np.where(O[:, 0] < 0, -1.0, 1.0)
        O[:, 0] *= s
        D[:, 0] *= s
        cast = self.bvh[0].ray_cast
        t = np.full(len(O), np.nan)
        for i, (o, d) in enumerate(zip(O.tolist(), D.tolist())):
            if o[0] == o[0]:
                g = cast(Vector(o), Vector(d), t1 + 0.05)
                if g[0] is not None:
                    t[i] = g[3]
        if t1 < 0.25:                                                       # (a chart's own ray: it starts close over the sheet)
            t = np.where(np.isnan(t), UP, t)
        ok = np.flatnonzero(~np.isnan(t) & ~np.isnan(O).any(1))
        for _ in range(12):
            if not len(ok):
                break
            P = O[ok] + D[ok] * t[ok, None]
            f = self(P)
            g = (self(P + D[ok] * 1e-4) - f) / 1e-4
            step = np.clip(f / np.where(np.abs(g) > 0.08, g, np.where(g < 0, -0.08, 0.08)), -0.02, 0.02)
            t[ok] -= step
            ok = ok[np.abs(f) > 1e-7]
        P = O + D * t[:, None]
        good = ~np.isnan(t)
        if good.any():
            f = np.abs(self(P[good]))
            t[np.flatnonzero(good)[f > 3e-4]] = np.nan
        P = O + D * t[:, None]
        P[:, 0] *= s
        return P.reshape(shape)

    seen = sk.Body.seen

    # ------------------------------------------------------------------------------------------------ the chart

    def uv(self, P):
        q, _, _ = self._flat(P)
        k, b = self._near(q)
        r = self.rim[k]
        if r.any():
            b[r] = bary(self.V[self.T[k[r]]], q[r])                         # beyond the sheet's rim its last triangle goes on
        return np.einsum('ij,ijk->ik', b, self.Q[self.T[k]]).reshape(np.shape(P)[:-1] + (2,))

    def rays(self, Q):
        q = np.asarray(Q, float).reshape(-1, 2)
        find = self.bvh[1].find_nearest
        k = np.array([find((a, b, 0.0))[2] for a, b in q.tolist()], int)
        t = self.T[k]
        b = bary(self.Q[t], q)
        X = np.einsum('ij,ijk->ik', b, self.V[t])
        n = unit(np.einsum('ij,ijk->ik', np.clip(b, 0, 1), self.N[t]))
        return (X + n * UP).reshape(np.shape(Q)[:-1] + (3,)), (-n).reshape(np.shape(Q)[:-1] + (3,))


# ---------------------------------------------------------------------------------------------------- small sheets out of lines

def even(P, n):
    """n points at even steps along a line, its ends kept"""
    P = np.asarray(P, float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    q = np.linspace(0, s[-1], n)
    return np.stack([np.interp(q, s, P[:, k]) for k in range(P.shape[1])], 1)


def patch(top, bottom, left, right, n=40, m=24):
    """a grid (m × n × 3) between four lines (Coons): top and bottom run left → right, left and right run top → bottom; the corners are taken as they meet"""
    a, b, c, d = even(top, n), even(bottom, n), even(left, m), even(right, m)
    u, v = np.linspace(0, 1, n)[None, :, None], np.linspace(0, 1, m)[:, None, None]
    flat = (1 - v) * ((1 - u) * a[0] + u * a[-1]) + v * ((1 - u) * b[0] + u * b[-1])
    return (1 - v) * a[None] + v * b[None] + (1 - u) * c[:, None] + u * d[:, None] - flat


def woven(X, out):
    """a grid of places (m × n × 3) as a sheet that looks towards `out`; its flat map has the grid's own mean lengths"""
    X = np.asarray(X, float)
    m, n = X.shape[:2]
    u = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(X, axis=1), axis=2).mean(0))])
    v = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(X, axis=0), axis=2).mean(1))])
    i = np.arange(m * n).reshape(m, n)
    a, b, c, d = i[:-1, :-1].ravel(), i[:-1, 1:].ravel(), i[1:, 1:].ravel(), i[1:, :-1].ravel()
    T = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])
    V = X.reshape(-1, 3)
    if (np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]) @ np.asarray(out, float)).sum() < 0:
        T = T[:, ::-1]
    return Skin(V, T, np.stack(np.broadcast_arrays(u[None], v[:, None]), -1).reshape(-1, 2))


# ---------------------------------------------------------------------------------------------------- outlines out of lines

def run_on(P, a=0.0, b=0.0, span=0.03):
    """a line carried on straight by a metres before its first point and b after its last (the direction taken over `span`)"""
    P = np.asarray(P, float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    i, j = max(1, int(np.searchsorted(s, min(span, s[-1])))), min(len(P) - 2, int(np.searchsorted(s, max(s[-1] - span, 0.0), 'right')) - 1)
    out = [P]
    if a > 0:
        out.insert(0, P[:1] + unit(P[0] - P[i]) * a)
    if b > 0:
        out.append(P[-1:] + unit(P[-1] - P[max(j, 0)]) * b)
    return np.vstack(out)


def ring(*lines, reach=0.045, near=0.012):
    """
    [(points, Edge | CUT), …] in the order they follow each other, each in either direction → a closed loop for `panel`:
    every line turned so that the next one goes on where it ends, carried on by up to `reach` and cut where the two cross;
    where they do not cross, a straight piece with the first one's edge joins them.
    """
    L = [(np.asarray(P, float), e) for P, e in lines]
    n = len(L)
    ends = [(P[0], P[-1]) for P, _ in L]
    best = None
    for first in (0, 1):                                                    # the cheapest way round: which end each line starts with
        cost, path = {first: 0.0}, {first: (first,)}
        for i in range(1, n):
            c2, p2 = {}, {}
            for now in (0, 1):
                o = [(cost[k] + np.linalg.norm(ends[i - 1][1 - k] - ends[i][now]), path[k]) for k in cost]
                c2[now], q = min(o, key=lambda v: v[0])
                p2[now] = q + (now,)
            cost, path = c2, p2
        for k in cost:
            c = cost[k] + np.linalg.norm(ends[-1][1 - k] - ends[0][first])
            if best is None or c < best[0]:
                best = (c, path[k])
    L = [[P if k == 0 else P[::-1], e] for (P, e), k in zip(L, best[1])]
    out = [list(v) for v in L]
    for i in range(n):
        j = (i + 1) % n
        A, B = out[i][0], out[j][0]
        gap = np.linalg.norm(A[-1] - B[0])
        r = min(reach, gap * 1.6 + 0.004)
        A2, B2 = sk.meet(run_on(A, 0, r), run_on(B, r, 0), near)
        if len(A2) > 1 and len(B2) > 1 and np.linalg.norm(A2[-1] - B2[0]) < 1e-9:
            out[i][0], out[j][0] = A2, B2
    loop = []
    for i in range(n):                                                      # ends less than 2 mm apart become one point (a side of that length has no room for its gap)
        P, Q = out[i][0], out[(i + 1) % n][0]
        if 0 < np.linalg.norm(P[-1] - Q[0]) < 0.0020:
            out[i][0] = np.vstack([P[:-1], Q[:1]])
    for i, (P, e) in enumerate(out):
        loop.append((P, e))
        q = out[(i + 1) % n][0][0]
        if np.linalg.norm(P[-1] - q) > 1e-6:
            loop.append((np.stack([P[-1], q]), e))
    return loop


def middle(a, b, body=None, side=None, n=60):
    """the plane of symmetry between two places on it (body, side: laid on the body as seen from above, 'y', or ahead, 'z')"""
    q = np.stack([np.zeros(n), np.linspace(a[1], b[1], n), np.linspace(a[2], b[2], n)], 1)
    if body is None:
        return q
    p = body.seen(q[:, 0], q[:, 2], 'y', 1) if side == 'y' else body.seen(q[:, 0], q[:, 1], 'z', side)
    p[:, 0] = 0.0
    return p


def between(P, Q, k):
    """a line a share k of the way from one line to another (both resampled evenly)"""
    n = 120
    a, b = (sk.resample(v, sk.poly_length(v) / (n - 1))[:n] for v in (np.asarray(P, float), np.asarray(Q, float)))
    m = min(len(a), len(b))
    return a[:m] + (b[:m] - a[:m]) * k


def fair(P, w=0.05, step=0.006, ends=True, closed=False):
    """a traced line drawn fair: even steps, bends shorter than about 3 w smoothed away (a stiff spline through the points); ends: its two ends stay"""
    P = np.asarray(P, float)
    if closed:
        P = np.vstack([P, P[:1]])
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    keep = np.concatenate([[True], np.diff(s) > 1e-6])
    P, s = P[keep], s[keep]
    n = max(4, int(round(s[-1] / step)) + 1)
    h = s[-1] / (n - 1)
    m = max(n, 200)                                                         # the points spread evenly, so that a cluster does not pull more
    q = np.linspace(0, s[-1], m)
    X = np.stack([np.interp(q, s, P[:, k]) for k in range(P.shape[1])], 1)
    A = np.zeros((n, n))
    b = np.zeros((n, P.shape[1]))
    i = np.minimum((q / h).astype(int), n - 2)
    t = q / h - i
    for a, ka in ((0, 1 - t), (1, t)):
        np.add.at(b, i + a, ka[:, None] * X)
        for c, kc in ((0, 1 - t), (1, t)):
            np.add.at(A, (i + a, i + c), ka * kc)
    D = np.zeros((n, n))
    r = np.arange(n) if closed else np.arange(1, n - 1)
    for j, v in ((-1, 1.0), (0, -2.0), (1, 1.0)):
        D[r, (r + j) % n if not closed else (r + j) % n] += v
    A += (w / h) ** 4 * (m / n) * D.T @ D + 1e-9 * np.eye(n)
    if closed:                                                              # first and last point are the same place
        C = np.zeros((1, n))
        C[0, 0], C[0, -1] = 1, -1
        A += 1e6 * C.T @ C
    elif ends:
        for j, p in ((0, P[0]), (n - 1, P[-1])):
            A[j, j] += 1e6
            b[j] += 1e6 * p
    Y = np.linalg.solve(A, b)
    return Y[:-1] if closed else Y

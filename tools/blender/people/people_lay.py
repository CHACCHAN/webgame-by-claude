"""
From settled cloth to what the game draws. The cloth is already a net of rows and columns (people_cut.py, people_legs.py);
the game's grid is some of its rows and columns, level by level, and what lies between them goes into the picture: the
slope of the fine cloth against the grid's, and how much of the sky each place of it sees (rays, `shade`). Nothing is
laid over anything, so what the solver found is what one sees.

What is sewn on afterwards (collar, lapels, the shirt in a jacket's opening, bands) is built here from the settled cloth's
own edges: grids of their own, a cloth's thickness off what they lie on.
"""
import math

import numpy as np

import people_kit as K
from people_fit import INSIDE, LEVELS, TUBES, unit


def normals(v, q):
    a, b, c, d = (v[q[:, i]] for i in range(4))
    n = np.cross(c - a, d - b)
    out = np.zeros_like(v)
    for i in range(4):
        np.add.at(out, q[:, i], n)
    return unit(out)


def shade(p, n, meshes, reach=.055, rays=40, lift=.0012):
    """how open each place is (0 … 1): rays over its half of the sky, what is near counts most"""
    import trimesh
    from trimesh.ray.ray_pyembree import RayMeshIntersector
    V, F, o = [], [], 0
    for v, q in meshes:
        F.append(np.vstack([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]) + o if q.shape[1] == 4 else q + o)
        V.append(v)
        o += len(v)
    r = RayMeshIntersector(trimesh.Trimesh(np.vstack(V), np.vstack(F), process=False))
    P, N = p.reshape(-1, 3), n.reshape(-1, 3)
    h = np.where(np.abs(N[:, [1]]) < .9, [[0, 1.0, 0]], [[1.0, 0, 0]])
    a = unit(np.cross(h, N))
    b = np.cross(N, a)
    out, o = np.zeros(len(P)), P + N * lift
    for k in range(rays):
        u, f = (k + .5) / rays, k * 2.399963
        s = math.sqrt(u)
        d = a * (s * math.cos(f)) + b * (s * math.sin(f)) + N * math.sqrt(1 - u)
        far = _first(r, o, d)
        out += np.clip(far / reach, 0, 1) ** .6
    return (out / rays).reshape(p.shape[:-1])


def _first(r, o, d):
    """how far a ray goes until it meets something (9: nothing)"""
    t = r.intersects_first(o, d)
    v, f = r.mesh.vertices, r.mesh.faces
    out = np.full(len(o), 9.0)
    k = t >= 0
    a, b, c = (v[f[t[k], i]] for i in range(3))
    n = np.cross(b - a, c - a)
    w = np.sum(d[k] * n, -1)
    out[k] = np.sum((a - o[k]) * n, -1) / np.where(np.abs(w) < 1e-14, 1e-14, w)
    return np.where(out < 0, 0, out)


def between(a, rows, cols, closed=False):
    """a grid's values at rows and columns between its own (cubic, through the points)"""
    def along(a, at, axis, closed):
        n = a.shape[axis]
        i = np.floor(at).astype(int)
        f = at - i
        w = [-.5 * f + f ** 2 - .5 * f ** 3, 1 - 2.5 * f ** 2 + 1.5 * f ** 3, .5 * f + 2 * f ** 2 - 1.5 * f ** 3, -.5 * f ** 2 + .5 * f ** 3]
        out = 0
        for k, g in zip(range(-1, 3), w):
            j = (i + k) % (n - 1) if closed else np.clip(i + k, 0, n - 1)
            x = np.take(a, j, axis)
            out = out + x * g.reshape((-1,) + (1,) * (x.ndim - 1) if axis == 0 else (1, -1) + (1,) * (x.ndim - 2))
        return out
    return along(along(a, rows, 0, False), cols, 1, closed)


def soft(a, rows, cols, wide_r, wide_c, closed=False):
    """a grid's values at some of its rows and columns, each the soft mean of what lies round it (never over an edge)"""
    def along(a, at, wide, axis, closed):
        n, out = a.shape[axis], []
        for c, w in zip(at, wide):
            m = int(math.ceil(2.2 * w)) if closed else min(int(math.ceil(2.2 * w)), c, n - 1 - c)
            i = np.arange(-m, m + 1)
            g = np.exp(-.5 * (i / max(w, 1e-3)) ** 2)
            j = (c + i) % (n - 1) if closed else c + i
            out.append(np.tensordot(g / g.sum(), np.take(a, j, axis), (0, axis)))
        return np.stack(out, axis)
    return along(along(a, rows, wide_r, 0, False), cols, wide_c, 1, closed)


def gaps(at):
    at = np.asarray(at, float)
    d = np.diff(at)
    return np.minimum(np.r_[d[:1], d], np.r_[d, d[-1:]])


class Sheet:
    """
    One tube of the game's laid on a net: P, N (rows × columns × 3, settled), Q (the same places in the pattern, for what is
    sewn and printed on it), ao. `rows`, `cols`: per level the rows and columns that stay. `raw`: the edges that are shared with
    another tube (first / last row `a` / `z`, first / last column `l` / `r`): nothing is smoothed there. `A`: a number per
    point that its weights ask for.
    """

    def __init__(self, tube, P, N, Q, ao, size, *, rows, cols, marks=None, weigh=None, closed=False, hems=(None, None), smooth=.33, raw='', A=None):
        self.name, self.closed, self.marks, self.weigh, self.size, self.hems = tube, closed, marks or {}, weigh, size, hems
        self.P, self.N, self.Q, self.shade, self.raw, self.A = P, N, Q, ao, raw, A
        self.levels = [self.level(l, np.asarray(rows[l]), np.asarray(cols[l]), smooth) for l in range(LEVELS)]
        self.rows, self.cols = np.asarray(rows[0], float), np.asarray(cols[0], float)
        self.bake()

    def level(self, l, rows, cols, smooth):
        n, m, h = self.P.shape[0], self.P.shape[1], self.size[1]
        s = smooth if l else smooth * .6
        wr, wc = gaps(rows) * s, gaps(cols) * s
        P = soft(self.P, rows, cols, wr, wc, self.closed)
        N = unit(soft(self.N, rows, cols, wr * 1.2, wc * 1.2, self.closed))
        for e in self.raw:
            if e in 'az':
                k, i = (0, 0) if e == 'a' else (-1, n - 1)
                P[k], N[k] = self.P[i, cols], self.N[i, cols]
            else:
                k, i = (0, 0) if e == 'l' else (-1, m - 1)
                P[:, k], N[:, k] = self.P[rows, i], self.N[rows, i]
        A = None if self.A is None else self.A[np.ix_(rows, cols)]
        u = np.asarray(cols, float) / (m - 1)
        v = (INSIDE + np.asarray(rows, float) / (n - 1) * (h - 2 * INSIDE)) / h
        if self.closed and l > 1:
            # (a ring of few corners is smaller than the round it stands for)
            mid = P[:, :-1].mean(1, keepdims=True)
            big = mid + (P - mid) * (2 / (1 + math.cos(math.pi / (len(cols) - 1)))) ** .5
            P = np.where(np.arange(len(rows))[:, None, None] == 0, P, big) if 'a' in self.raw else big
        for end, k in ((0, 0), (1, -1)):
            deep = self.hems[end]
            if deep is None:
                continue
            nb = 1 if end == 0 else -2
            along = unit(P[nb] - P[k])
            p, q = P[k] - N[k] * deep + along * .022, -N[k]
            P, N = (np.concatenate([p[None], P]), np.concatenate([q[None], N])) if end == 0 else (np.concatenate([P, p[None]]), np.concatenate([N, q[None]]))
            v = np.r_[1.2 / h, v] if end == 0 else np.r_[v, 1 - 1.2 / h]
            if A is not None:
                A = np.concatenate([A[:1], A]) if end == 0 else np.concatenate([A, A[-1:]])
        r, c = P.shape[:2]
        uv = np.stack([np.broadcast_to(u[None], (r, c)), np.broadcast_to(v[:, None], (r, c))], -1)
        return dict(P=P, N=N, uv=uv, a=A)

    def texels(self):
        """the row and the column of the net each texel shows"""
        w, h = self.size
        n, m = self.P.shape[:2]
        return np.clip((np.arange(h) + .5 - INSIDE) / (h - 2 * INSIDE), 0, 1) * (n - 1), (np.arange(w) + .5) / w * (m - 1)

    def bake(self):
        (w, h), m = self.size, self.marks
        r, c = self.texels()
        first = 1 if self.hems[0] is not None else 0
        L = self.levels[0]
        Lp, Ln = L['P'][first:first + len(self.rows)], L['N'][first:first + len(self.rows)]
        i, k = np.clip(np.searchsorted(self.rows, r, 'right') - 1, 0, len(self.rows) - 2), np.clip(np.searchsorted(self.cols, c, 'right') - 1, 0, len(self.cols) - 2)
        f, g = ((r - self.rows[i]) / (self.rows[i + 1] - self.rows[i]))[:, None, None], ((c - self.cols[k]) / (self.cols[k + 1] - self.cols[k]))[None, :, None]
        mix = lambda a: (a[i][:, k] * (1 - g) + a[i][:, k + 1] * g) * (1 - f) + (a[i + 1][:, k] * (1 - g) + a[i + 1][:, k + 1] * g) * f
        Nl = unit(mix(Ln))
        du = Lp[:, 1:] - Lp[:, :-1]
        du = du[i][:, k] * (1 - f) + du[i + 1][:, k] * f
        dv = Lp[i + 1] - Lp[i]
        dv = dv[:, k] * (1 - g) + dv[:, k + 1] * g
        Tu = du - Nl * np.sum(du * Nl, -1)[..., None]
        weak = np.linalg.norm(Tu, axis=-1) < 1e-7
        Tu[weak] = np.cross(Nl[weak], dv[weak])
        Tu = unit(Tu)
        side = np.sign(np.sum(np.cross(Nl, Tu) * dv, -1))[..., None]
        side[side == 0] = 1
        Tv = np.cross(Nl, Tu) * side
        N = unit(between(self.N, r, c, self.closed))
        P = between(self.P, r, c, self.closed)
        self.gap = float(np.abs(np.sum((mix(Lp) - P) * Nl, -1)).mean())
        if 'h' in m:
            H = np.broadcast_to(m['h'], (h, w))
            px, py = np.maximum(np.linalg.norm(np.gradient(P, axis=1), axis=-1), 4e-4), np.maximum(np.linalg.norm(np.gradient(P, axis=0), axis=-1), 4e-4)
            hu = ((np.roll(H, -1, 1) - np.roll(H, 1, 1)) / 2 if self.closed else np.gradient(H, axis=1)) / px
            hv = np.gradient(H, axis=0) / py
            N = unit(N - Tu * np.clip(hu, -1.2, 1.2)[..., None] - Tv * np.clip(hv, -1.2, 1.2)[..., None])
        x, y, z = np.sum(N * Tu, -1), np.sum(N * Tv, -1), np.sum(N * Nl, -1)
        long = np.maximum(np.sqrt(x * x + y * y), 1e-9)
        to = np.where(z > .25, np.minimum(long, .95), .95) / long
        self.normal = np.stack([x * to, y * to], -1)
        ao = np.clip(between(self.shade[..., None], r, c, self.closed)[..., 0], .15, 1) * m.get('ao', 1.0)
        ao = np.array(np.broadcast_to(ao, (h, w)), float)
        if self.hems[0] is not None:
            ao[:INSIDE] = .22
        if self.hems[1] is not None:
            ao[h - INSIDE:] = .22
        self.ao = ao
        full = lambda key, d, top: np.broadcast_to(np.clip(np.asarray(m.get(key, d), float), 0, top), (h, w))
        self.b, self.c, self.bright = full('b', 0.0, 1), full('c', 0.0, 1), full('bright', 1.0, 2)


# ---------------------------------------------------------------- strips of their own

def strip(P, thick=0.0, turn=1):
    """the normals of a grid that has none yet"""
    du, dv = np.gradient(P, axis=1), np.gradient(P, axis=0)
    return unit(np.cross(du, dv)) * turn


def refine(P, r, c):
    """a grid with more rows and columns, through the same points"""
    return between(P, np.linspace(0, P.shape[0] - 1, r), np.linspace(0, P.shape[1] - 1, c))

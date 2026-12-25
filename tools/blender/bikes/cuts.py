"""
Bodywork as skins of triangles that are cut along lines (the NSR's cowl): a surface comes as a grid of sections, is cut into panels along
real shut lines and holes, divided into fields of colour along crisp borders, and gets what a cage's net gets: a rolled rim, its back,
the seam's shade (cage.panel). `g(P)` below is a signed distance (negative inside): `inside(polygon)` makes one from an outline in the
side view (z, y), `front(polygon)` one in the front view (|x|, y).
"""
import numpy as np

import cage as K
import cast as c
import panelkit as pk


class Pchip:
    """a monotone cubic through (t, v), held at its ends"""

    def __init__(self, pts):
        p = np.array(sorted(pts), float)
        t, v = p[:, 0], p[:, 1]
        h, d = np.diff(t), np.diff(v) / np.diff(t)
        m = np.empty(len(t))
        m[0], m[-1] = d[0], d[-1]
        w1, w2 = 2 * h[1:] + h[:-1], h[1:] + 2 * h[:-1]
        same = d[:-1] * d[1:] > 0
        with np.errstate(divide='ignore', invalid='ignore'):
            m[1:-1] = np.where(same, (w1 + w2) / (w1 / np.where(same, d[:-1], 1) + w2 / np.where(same, d[1:], 1)), 0)
        self.t, self.v, self.m, self.h = t, v, m, h

    def __call__(self, x):
        x = np.clip(np.asarray(x, float), self.t[0], self.t[-1])
        i = np.clip(np.searchsorted(self.t, x, 'right') - 1, 0, len(self.h) - 1)
        h = self.h[i]
        s = (x - self.t[i]) / h
        return (1 + 2 * s) * (1 - s) ** 2 * self.v[i] + s * (1 - s) ** 2 * h * self.m[i] + s * s * (3 - 2 * s) * self.v[i + 1] + s * s * (s - 1) * h * self.m[i + 1]


def inside(poly, grow=0.0):
    """a closed outline in the side view, points (z, y)"""
    p = np.array(poly, float)
    return lambda P: c.flat2(P[:, 2], P[:, 1], p) - grow


def front(poly, z0=0.55, grow=0.0):
    """a closed outline in the front view, points (|x|, y), for what lies ahead of z0"""
    p = np.array(poly, float)
    return lambda P: np.maximum(c.flat2(np.abs(P[:, 0]), P[:, 1], p) - grow, z0 - P[:, 2])


def beside(line, side=1):
    """an open line in the side view, points (z, y): negative on its left (side 1) as one goes along it; its ends run on"""
    p = np.array(line, float)
    d0, d1 = p[0] - p[1], p[-1] - p[-2]
    p = np.concatenate([[p[0] + d0 / np.linalg.norm(d0) * 3], p, [p[-1] + d1 / np.linalg.norm(d1) * 3]])

    def g(P):
        q = P[:, [2, 1]]
        best, s = np.full(len(q), np.inf), np.ones(len(q))
        for a, b in zip(p[:-1], p[1:]):
            e = b - a
            t = np.clip(((q - a) @ e) / (e @ e), 0, 1)
            r = q - a - t[:, None] * e
            d = np.hypot(r[:, 0], r[:, 1])
            k = d < best - 1e-9
            best[k], s[k] = d[k], np.sign(e[0] * (q[:, 1] - a[1]) - e[1] * (q[:, 0] - a[0]))[k]
        return -best * s * side
    return g


class Skin(K.Net):
    """a skin of triangles: P (n, 3), T (m, 3), own = the field of colour of each triangle"""

    def __init__(self, P, T, own=None):
        self.P, self.T = np.asarray(P, float), np.asarray(T, int)
        self.own = np.zeros(len(self.T), int) if own is None else np.asarray(own, int)
        self.S = {}

    def triangles(self, keep=None):
        return self.T if keep is None else self.T[keep]

    @property
    def Q(self):
        return self.T

    def rims(self):
        E = np.concatenate([self.T[:, [0, 1]], self.T[:, [1, 2]], self.T[:, [2, 0]]])
        have = {(a, b) for a, b in E.tolist()}
        after = {}
        for a, b in E.tolist():
            if (b, a) not in have:
                after.setdefault(a, []).append(b)
        loops = []
        while after:
            a = next(iter(after))
            way = [a]
            while way[-1] in after:
                nxt = after[way[-1]]
                b = nxt.pop()
                if not nxt:
                    del after[way[-1]]
                if b == way[0]:
                    break
                way.append(b)
            if len(way) > 3:
                loops.append(np.array(way))
        return loops

    def moved(self, by):
        return Skin(self.P + self.normals() * by, self.T, self.own)

    def mirrored(self):
        return Skin(self.P * (-1, 1, 1), self.T[:, ::-1], self.own)

    def cut(self, g):
        """→ (the part where g < 0, the rest)"""
        a, b = c.split((self.P, self.normals(), self.T), g)
        return welded(a[0], a[2]), welded(b[0], b[2])

    def fields(self, *looks):
        """
        ((name, g), …): the skin with its fields of colour marked (each g takes from what the ones before it left) → (skin, {field: name});
        its net runs through under the borders: one panel, one rim
        """
        p, out, names = (self.P, self.normals(), self.T), [], {}
        for k, (name, g) in enumerate(looks):
            a, p = c.split(p, g)
            if len(a[2]):
                out.append((k + 1, a))
                names[k + 1] = name
        out.append((0, p))
        P, T, own, n = [], [], [], 0
        for k, a in out:
            P.append(a[0]); T.append(a[2] + n); own.append(np.full(len(a[2]), k)); n += len(a[0])
        s = welded(np.concatenate(P), np.concatenate(T), np.concatenate(own))
        return s, names


def welded(P, T, own=None, tol=0.00012):
    """points at one place become one, empty triangles go"""
    if len(T) == 0:
        return Skin(np.zeros((0, 3)), np.zeros((0, 3), int))
    _, first, inv = np.unique(np.round(P / tol).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    T = inv.reshape(-1)[T]
    k = (T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])
    T, own = T[k], None if own is None else np.asarray(own)[k]
    P = P[first]
    used = np.unique(T)
    back = np.full(len(P), -1)
    back[used] = np.arange(len(used))
    return Skin(P[used], back[T], own)


def grid(R, closed=False):
    """a skin through rows of points (r, k, 3); closed: each row is a ring"""
    r, k = R.shape[:2]
    m = k if closed else k - 1
    i, j = np.meshgrid(np.arange(r - 1), np.arange(m), indexing='ij')
    a, b = (i * k + j).ravel(), (i * k + (j + 1) % k).ravel()
    P = R.reshape(-1, 3)
    d, e = a + k, b + k
    short = np.linalg.norm(P[a] - P[e], axis=1) <= np.linalg.norm(P[b] - P[d], axis=1)
    one = np.where(short[:, None], np.stack([a, b, e], 1), np.stack([a, b, d], 1))
    two = np.where(short[:, None], np.stack([a, e, d], 1), np.stack([b, e, d], 1))
    return welded(P, np.concatenate([one, two]))


def outward(s, d=None):
    """the skin turned so that its faces look away from the bike's middle line (or along d)"""
    if d is None:
        f = np.cross(s.P[s.T[:, 1]] - s.P[s.T[:, 0]], s.P[s.T[:, 2]] - s.P[s.T[:, 0]])
        m = s.P[s.T].mean(1)
        v = (f[:, 0] * np.sign(m[:, 0]) * (np.abs(m[:, 0]) > 0.03)).sum()
    else:
        f = np.cross(s.P[s.T[:, 1]] - s.P[s.T[:, 0]], s.P[s.T[:, 2]] - s.P[s.T[:, 0]])
        v = (f @ np.asarray(d, float)).sum()
    return s if v > 0 else Skin(s.P, s.T[:, ::-1], s.own)

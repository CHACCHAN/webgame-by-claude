"""
Bodywork as height functions fitted to points measured on photographs (numpy only: runs in Blender and outside of it).

A `Skin` is a height w(s, t) over a plane of two coordinates: cubic B-splines on an even grid whose bending is as small as
the measured points allow. So a surface is smooth where nothing is known, runs through the lines read off the photographs
where something is, and its highlights flow: no cage, no hand-set control points. `Crease`s loosen the bending along a
line, for the folds a stylist drew.

The coordinate systems turn the height into a body for the cars' kit (surfkit.Body: a function, negative inside):

  * `Nose`   half width x over (height, √(distance behind the nose's own line)): a round nose that runs on into flat flanks;
  * `Side`   half width x over (y, z): flanks, covers;
  * `Top`    height y over (x, z): seats;
  * `Round`  distance from an axis along z over (angle, z): tank, tail, seat;
  * `Torus`  the same round a wheel's circle: mudguards.

The fit itself (points with their errors, sights that only touch the surface) is in fitdata/tools.
"""
import json
import math

import numpy as np


def _basis(x, d=0):
    """the four cubic B-splines at the fraction x of a cell (d = 1, 2: derivatives per cell)"""
    if d == 0:
        return np.stack([(1 - x) ** 3, 3 * x ** 3 - 6 * x ** 2 + 4, -3 * x ** 3 + 3 * x ** 2 + 3 * x + 1, x ** 3], -1) / 6
    if d == 1:
        return np.stack([-(1 - x) ** 2, 3 * x ** 2 - 4 * x, -3 * x ** 2 + 2 * x + 1, x ** 2], -1) / 2
    return np.stack([1 - x, 3 * x - 2, 1 - 3 * x, x], -1)


class Skin:
    """w(s, t) on n[0] × n[1] cells over [s0, s1] × [t0, t1]; straight on beyond the range"""

    def __init__(self, s, t, n, c=None):
        self.s, self.t, self.n = tuple(map(float, s)), tuple(map(float, t)), tuple(map(int, n))
        self.h = ((self.s[1] - self.s[0]) / self.n[0], (self.t[1] - self.t[0]) / self.n[1])
        self.c = np.zeros((self.n[0] + 3, self.n[1] + 3)) if c is None else np.asarray(c, float)

    def _cell(self, v, a):
        lo, hi = (self.s, self.t)[a]
        x = (np.clip(v, lo, hi) - lo) / self.h[a]
        i = np.minimum(x.astype(int), self.n[a] - 1)
        return i, x - i

    def _sum(self, i, bi, j, bj):
        out = 0.0
        for a in range(4):
            for b in range(4):
                out = out + self.c[i + a, j + b] * bi[..., a] * bj[..., b]
        return out

    def __call__(self, s, t):
        s, t = np.broadcast_arrays(np.asarray(s, float), np.asarray(t, float))
        i, x = self._cell(s, 0)
        j, y = self._cell(t, 1)
        bi, bj = _basis(x), _basis(y)
        w = self._sum(i, bi, j, bj)
        ds, dt = s - np.clip(s, *self.s), t - np.clip(t, *self.t)
        if np.any(ds):
            w = w + ds * self._sum(i, _basis(x, 1), j, bj) / self.h[0]
        if np.any(dt):
            w = w + dt * self._sum(i, bi, j, _basis(y, 1)) / self.h[1]
        return w

    def slope(self, s, t):
        s, t = np.broadcast_arrays(np.asarray(s, float), np.asarray(t, float))
        i, x = self._cell(s, 0)
        j, y = self._cell(t, 1)
        return self._sum(i, _basis(x, 1), j, _basis(y)) / self.h[0], self._sum(i, _basis(x), j, _basis(y, 1)) / self.h[1]

    def rows(self, s, t, ds=0, dt=0):
        """the coefficients' weights of points: a dense matrix (points × coefficients)"""
        i, x = self._cell(np.asarray(s, float), 0)
        j, y = self._cell(np.asarray(t, float), 1)
        bi, bj = _basis(x, ds) / self.h[0] ** ds, _basis(y, dt) / self.h[1] ** dt
        m = self.n[1] + 3
        A = np.zeros((len(i), self.c.size))
        r = np.arange(len(i))
        for a in range(4):
            for b in range(4):
                A[r, (i + a) * m + j + b] += bi[:, a] * bj[:, b]
        return A

    def solve(self, s, t, v, w=1.0, stiff=1e-6, scale=(1.0, 1.0), loose=None, extra=(), start=None):
        """
        Least squares: Σ w² (w(s, t) − v)² + stiff · ∬ bending². `scale`: metres per unit of s and t (so that bending means
        the same both ways); loose(s, t): the share of the stiffness left at a place; extra: more rows (matrix, values);
        start: coefficients of a first shape: only what departs from it is held stiff.
        """
        w = np.broadcast_to(np.asarray(w, float), np.shape(v))
        A = self.rows(s, t) * w[:, None]
        M = A.T @ A
        c0 = np.zeros(self.c.size) if start is None else np.asarray(start, float).ravel()
        b = A.T @ (np.asarray(v, float) * w - A @ c0)
        g = np.array([0.1127, 0.5, 0.8873])
        gw = np.array([5, 8, 5]) / 18
        si = self.s[0] + (np.arange(self.n[0])[:, None] + g).ravel() * self.h[0]
        tj = self.t[0] + (np.arange(self.n[1])[:, None] + g).ravel() * self.h[1]
        Sg, Tg = (a.ravel() for a in np.meshgrid(si, tj, indexing='ij'))
        W = (np.tile(gw, self.n[0])[:, None] * np.tile(gw, self.n[1])[None]).ravel() * self.h[0] * self.h[1] * scale[0] * scale[1]
        if loose is not None:
            W = W * loose(Sg, Tg)
        for (a, c), k in (((2, 0), 1.0), ((1, 1), 2.0), ((0, 2), 1.0)):
            R = self.rows(Sg, Tg, a, c) / (scale[0] ** a * scale[1] ** c)
            M += stiff * k * (R.T * W) @ R
        for R, q in extra:
            M += R.T @ R
            b += R.T @ (np.broadcast_to(q, (len(R),)) - R @ c0)
        M[np.diag_indices(len(M))] += 1e-12 * np.trace(M) / len(M) + 1e-14
        self.c = (c0 + np.linalg.solve(M, b)).reshape(self.c.shape)
        return self

    def like(self, f):
        """set to a given function of (s, t); returns the coefficients (for `start`)"""
        S, T = (a.ravel() for a in np.meshgrid(np.linspace(*self.s, 3 * self.n[0] + 1), np.linspace(*self.t, 3 * self.n[1] + 1), indexing='ij'))
        A = self.rows(S, T)
        self.c = np.linalg.lstsq(A.T @ A + 1e-9 * np.eye(A.shape[1]), A.T @ f(S, T), rcond=None)[0].reshape(self.c.shape)
        return self.c.copy()

    def data(self):
        return dict(s=self.s, t=self.t, n=self.n, c=[[round(float(x), 5) for x in r] for r in self.c])

    @classmethod
    def read(cls, d):
        return cls(d['s'], d['t'], d['n'], d['c'])


# ---------------------------------------------------------------------------------------------- from a height to a body

class Nose:
    """x = w(y, √(front(y) − z)); `front`: a curve z(y), the nose's own line on the middle plane"""
    kind = 'nose'

    def __init__(self, skin, front):
        self.skin, self.front = skin, front

    def at(self, P):
        """(s, t, value) of points"""
        P = np.asarray(P, float)
        return P[..., 1], np.sqrt(np.maximum(self.front(P[..., 1]) - P[..., 2], 0.0)), np.abs(P[..., 0])

    def __call__(self, x, y, z):
        d = self.front(y) - z
        u = np.sqrt(np.maximum(d, 0.0))
        w = self.skin(y, u)
        c = self.skin.slope(y, np.zeros_like(u))[1]
        q = np.where(d >= 0, w * np.abs(w), c * c * d)                       # the half width's square, straight on ahead of the nose
        return (x * x - q) / np.sqrt(4 * x * x + 0.045 + 0.8 * np.maximum(q, 0))

    def point(self, s, t):
        return np.stack([self.skin(s, t), np.broadcast_to(s, np.shape(t)), self.front(s) - np.asarray(t) ** 2], -1)


class Side:
    """x = w(y, z)"""
    kind = 'side'

    def __init__(self, skin):
        self.skin = skin

    def at(self, P):
        P = np.asarray(P, float)
        return P[..., 1], P[..., 2], np.abs(P[..., 0])

    def __call__(self, x, y, z):
        return x - self.skin(y, z)

    def point(self, s, t):
        return np.stack([self.skin(s, t), np.broadcast_to(s, np.shape(t)), np.broadcast_to(t, np.shape(s))], -1)


class Top:
    """y = w(x, z)"""
    kind = 'top'

    def __init__(self, skin):
        self.skin = skin

    def at(self, P):
        P = np.asarray(P, float)
        return np.abs(P[..., 0]), P[..., 2], P[..., 1]

    def __call__(self, x, y, z):
        return y - self.skin(x, z)

    def point(self, s, t):
        return np.stack([np.broadcast_to(s, np.shape(t)), self.skin(s, t), np.broadcast_to(t, np.shape(s))], -1)


class Round:
    """the distance from an axis parallel to z through (0, y0 + tilt·z), over (angle from the bike's left up, z)"""
    kind = 'round'

    def __init__(self, skin, y0, tilt=0.0):
        self.skin, self.y0, self.tilt = skin, y0, tilt

    def at(self, P):
        P = np.asarray(P, float)
        h = P[..., 1] - self.y0 - self.tilt * P[..., 2]
        return np.arctan2(h, np.abs(P[..., 0])), P[..., 2], np.hypot(P[..., 0], h)

    def __call__(self, x, y, z):
        h = y - self.y0 - self.tilt * z
        return np.hypot(x, h) - self.skin(np.clip(np.arctan2(h, x), *self.skin.s), z)                 # (round on beyond the range: no holes at the axis)

    def point(self, s, t):
        r = self.skin(s, t)
        return np.stack([r * np.cos(s), self.y0 + self.tilt * np.asarray(t) + r * np.sin(s), np.broadcast_to(t, np.shape(s))], -1)


class Torus:
    """
    For what lies round a wheel: the distance from a circle of radius `core` round the axle (y, z), over (angle about that
    circle: 0 = sideways, up = outwards, bearing round the axle: 0 = ahead, 90° = above).
    """
    kind = 'torus'

    def __init__(self, skin, axle, core):
        self.skin, self.axle, self.core = skin, tuple(axle), core

    def at(self, P):
        P = np.asarray(P, float)
        h, l = P[..., 1] - self.axle[0], P[..., 2] - self.axle[1]
        q = np.hypot(h, l) - self.core
        return np.arctan2(q, np.abs(P[..., 0])), np.arctan2(h, l), np.hypot(P[..., 0], q)

    def __call__(self, x, y, z):
        h, l = y - self.axle[0], z - self.axle[1]
        q = np.hypot(h, l) - self.core
        return np.hypot(x, q) - self.skin(np.clip(np.arctan2(q, x), *self.skin.s), np.clip(np.arctan2(h, l), *self.skin.t))

    def point(self, s, t):
        r = self.skin(s, t)
        R = self.core + r * np.sin(s)
        return np.stack([r * np.cos(s), self.axle[0] + R * np.sin(t), self.axle[1] + R * np.cos(t)], -1)


def value(form, P):
    """how far a point lies outside of the surface along the height"""
    s, t, v = form.at(P)
    return v - form.skin(s, t)


def loosened(lines, width=0.02, share=0.02, scale=(1.0, 1.0)):
    """for `solve`: the bending costs only `share` within `width` metres of lines given as (s, t) points"""
    L = [np.asarray(l, float) * scale for l in lines]

    def f(s, t):
        q = np.stack([np.asarray(s) * scale[0], np.asarray(t) * scale[1]], -1)
        d = np.full(q.shape[0], 1e9)
        for l in L:
            a, b = l[:-1], l[1:]
            e = b - a
            u = np.clip(((q[:, None] - a) * e).sum(-1) / np.maximum((e * e).sum(-1), 1e-12), 0, 1)
            d = np.minimum(d, np.linalg.norm(q[:, None] - a - u[..., None] * e, axis=-1).min(1))
        return share + (1 - share) * (1 - np.exp(-(d / width) ** 2))
    return f


def save(path, forms):
    out = {}
    for k, f in forms.items():
        d = dict(kind=f.kind, **f.skin.data())
        if f.kind == 'nose':
            d['front'] = [[round(float(a), 5) for a in p] for p in zip(f.front.t, f.front.v)]
        if f.kind == 'round':
            d['axis'] = [f.y0, f.tilt]
        if f.kind == 'torus':
            d['axle'], d['core'] = list(f.axle), f.core
        out[k] = d
    with open(path, 'w') as o:
        o.write('{\n' + ',\n'.join('%s: %s' % (json.dumps(k), json.dumps(v)) for k, v in out.items()) + '\n}\n')


def load(path, curve):
    """{name: form}; curve: surfkit.Curve"""
    with open(path) as i:
        d = json.load(i)
    out = {}
    for k, v in d.items():
        s = Skin.read(v)
        out[k] = {'nose': lambda: Nose(s, curve(v['front'])), 'side': lambda: Side(s), 'top': lambda: Top(s),
                  'round': lambda: Round(s, *v['axis']), 'torus': lambda: Torus(s, v['axle'], v['core'])}[v['kind']]()
    return out

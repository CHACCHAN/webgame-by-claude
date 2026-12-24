"""
From a sculpted shape to what the game draws. Everybody is made of the same tubes (head, hair, trunk, sleeves, hands,
seat, legs, skirt, shoes, bag …): a grid of rings and columns whose vertices lie on whatever shape is worn there, so
that one list of triangles draws every figure and a shape is only a list of places (`Tube`, `TUBES`). What the grid is
too coarse for (folds, collars, a face) goes into a square of the atlas: the slope of the real surface against the
grid's, the light that gets into its hollows, and two shares that say where the second and third colour are.

A shape is given as rays (`Rays`): for every texel of its square a place on the limb's axis and a way outwards; the
surface is met from outside.
"""
import numpy as np
from mathutils import Vector

import people_kit as K

#: rows of texels at each end of a square that belong to the inside of the hem (dark)
INSIDE = 3


class Tube:
    """rings: per level the places along (0 … 1; below 0 and above 1 = turned in, inside the hem); columns per level"""

    def __init__(self, slot, rings, columns, mirrored=False, power=0.0):
        self.slot, self.rings, self.columns, self.mirrored, self.power = slot, rings, columns, mirrored, power

    def around(self, u):
        """the angle of a column (0 ahead, + to the left); `power`: how much more of the square the front gets"""
        a = u * 2 * np.pi - np.pi
        return a - self.power * np.sin(a)


def even(n, lo=0.0, hi=1.0):
    return list(np.linspace(lo, hi, n))


def trunk_rings(a, b, c):
    """a trunk's: along the body, over the shoulders, up the collar; both ends turned in"""
    return [-.05] + even(a, 0, .60) + even(b + 1, .60, .92)[1:] + ([.96, 1.0] if c else [1.0]) + [1.05]


SLOTS = ['head', 'hair', 'top', 'hands', 'bottom', 'skirt', 'shoes', 'bag', 'face', 'thing']
TUBES = {
    'head': Tube('head', [even(5, 0, .16) + even(21, .16, 1)[1:], even(3, 0, .16) + even(10, .16, 1)[1:], [0, .16, .35, .55, .8, 1], [0, .2, .5, .8, 1]], [26, 14, 8, 6], power=.45),
    'hair': Tube('hair', [[-.05] + even(17), [-.05] + even(9), even(5), even(4)], [26, 14, 8, 6]),
    'trunk': Tube('top', [trunk_rings(11, 7, True), trunk_rings(6, 4, True), [0, .2, .4, .6, .76, .92, 1], [0, .3, .62, 1]], [30, 16, 10, 6]),
    'sleeve': Tube('top', [even(14) + [1.05], even(8) + [1.05], [0, .16, .38, .56, .78, 1], [0, .2, .55, 1]], [12, 8, 5, 4], mirrored=True),
    'palm': Tube('hands', [even(9), even(5), [0, .5, 1], [0, 1]], [10, 6, 4, 3], mirrored=True),
    'thumb': Tube('hands', [even(5), even(3), [0, 1], [0, 1]], [6, 4, 3, 3], mirrored=True),
    'seat': Tube('bottom', [even(7) + [1.05], even(4), even(3), [0, 1]], [28, 16, 10, 6]),
    'leg': Tube('bottom', [even(17) + [1.05], even(9) + [1.05], [0, .25, .5, .75, 1], [0, .5, 1]], [14, 8, 6, 4], mirrored=True),
    'skirt': Tube('skirt', [[-.05] + even(12), [-.05] + even(6), even(4), even(3)], [36, 18, 10, 6]),
    'shoe': Tube('shoes', [even(12), even(7), even(4), [0, .5, 1]], [14, 8, 5, 4], mirrored=True),
    'case': Tube('bag', [even(9), even(6), even(4), [0, .5, 1]], [16, 12, 6, 4]),
    'strap': Tube('bag', [even(15), even(9), even(5), [0, 1]], [5, 4, 3, 3]),
    'face': Tube('face', [even(5), even(3), [0, 1], [0, 1]], [18, 10, 4, 3]),
    'thing': Tube('thing', [even(4), even(3), [0, 1], [0, 1]], [6, 4, 3, 3]),
}


class Rays:
    """
    For every texel (rows along, columns around): where the ray starts on the axis (O), which way it looks (D), how far
    out the surface may lie at most. Rows 0 … INSIDE and the last ones repeat the ends.
    """

    def __init__(self, tube, size, axis, lift=None, far=.5, limit=None):
        """axis(v) → origin, left, ahead, along (each rows × 3); lift(v, th) → the ray's rise towards `along` (rad)"""
        self.tube, (self.w, self.h) = TUBES[tube], size
        self.name = tube
        rows = np.arange(self.h) + .5
        self.v = np.clip((rows - INSIDE) / (self.h - 2 * INSIDE), 0, 1)
        self.u = (np.arange(self.w) + .5) / self.w
        self.O, self.D = self.at(axis, lift, self.v[:, None], self.u[None, :])
        self.axis, self.lift, self.far, self.limit = axis, lift, far, limit

    def at(self, axis, lift, v, u):
        th = self.tube.around(u)
        O, X, Z, A = (np.asarray(m) for m in axis(v[:, 0]))
        X, Z, A, O = X[:, None], Z[:, None], A[:, None], O[:, None]
        s, c = np.sin(th)[..., None], np.cos(th)[..., None]
        D = X * s + Z * c
        if lift is not None:
            e = np.asarray(lift(v, th))[..., None]
            D = D * np.cos(e) + A * np.sin(e)
        return np.broadcast_to(O, D.shape), D

    def meet(self, mesh):
        """casts them; returns the places and normals of the surface (rows × columns × 3)"""
        v, q = mesh
        t = np.vstack([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]) if q.shape[1] == 4 else q
        n = K.normals(v, q)
        tree = K.tree(v, t)
        r = np.full(self.O.shape[:2], np.nan)
        hit = np.full(self.O.shape[:2], -1)
        far = np.broadcast_to(np.asarray(self.far, float), r.shape) if np.ndim(self.far) else np.full(r.shape, float(self.far))
        if self.limit is not None:
            far = np.minimum(far, self.limit(self.O, self.D))
        cast = tree.ray_cast
        for i in range(self.h):
            for k in range(self.w):
                o, d, f = self.O[i, k], self.D[i, k], far[i, k]
                p, _, face, dist = cast(Vector(o + d * f), Vector(-d), float(f))
                if p is not None:
                    r[i, k], hit[i, k] = f - dist, face
        self.missed = float(np.isnan(r).mean())
        r = fill(r)
        P = self.O + self.D * r[..., None]
        N = np.zeros_like(P)
        ok = hit >= 0
        f = t[hit[ok]]
        a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
        p = P[ok]
        area = lambda x, y, z: np.linalg.norm(np.cross(y - x, z - x), axis=1)
        w = np.stack([area(p, b, c), area(p, a, c), area(p, a, b)], -1)
        w /= np.maximum(w.sum(1), 1e-12)[:, None]
        N[ok] = n[f[:, 0]] * w[:, :1] + n[f[:, 1]] * w[:, 1:2] + n[f[:, 2]] * w[:, 2:]
        # (what looks away from the ray is the sheet's other side)
        flip = np.sum(N * self.D, -1) < 0
        N[flip] *= -1
        N[~ok] = self.D[~ok]
        self.r, self.P, self.N = r, P, N / np.maximum(np.linalg.norm(N, axis=-1), 1e-9)[..., None]
        return self


def fill(r):
    """what no ray met takes the value of what lies round it"""
    r = r.copy()
    if np.isnan(r).all():
        return np.zeros_like(r)
    for _ in range(4 * max(r.shape)):
        bad = np.isnan(r)
        if not bad.any():
            break
        p = np.stack([np.roll(r, 1, 1), np.roll(r, -1, 1), np.vstack([r[:1], r[:-1]]), np.vstack([r[1:], r[-1:]])])
        with np.errstate(all='ignore'):
            m = np.nanmean(p, 0)
        r[bad] = m[bad]
    return r


def blur(a, down, across):
    """a soft mean over the square (gaussian; it goes round across, and stops at the ends)"""
    a = np.asarray(a, float)
    flat = a.ndim == 2
    if flat:
        a = a[..., None]
    for axis, s in ((0, down), (1, across)):
        if s < .3:
            continue
        n = int(np.ceil(2.5 * s))
        k = np.exp(-.5 * (np.arange(-n, n + 1) / s) ** 2)
        k /= k.sum()
        out = np.zeros_like(a)
        for i, w in zip(range(-n, n + 1), k):
            if axis:
                out += w * np.roll(a, i, 1)
            else:
                out += w * a[np.clip(np.arange(a.shape[0]) - i, 0, a.shape[0] - 1)]
        a = out
    return a[..., 0] if flat else a


def bilinear(a, row, col):
    """a (rows × columns × c) between its texels; round across"""
    h, w = a.shape[:2]
    row = np.clip(row, 0, h - 1)
    i, k = np.minimum(np.floor(row).astype(int), h - 2), np.floor(col).astype(int)
    f, g = (row - i)[..., None], (col - k)[..., None]
    k0, k1 = k % w, (k + 1) % w
    return (a[i, k0] * (1 - f) * (1 - g) + a[i + 1, k0] * f * (1 - g) + a[i, k1] * (1 - f) * g + a[i + 1, k1] * f * g)


class Skin:
    """a tube laid over a shape: its vertices at every level, and its square of the atlas"""

    def __init__(self, rays, marks=None, turn_in=.012, closed=(False, False), flat=0.0):
        self.rays, self.tube, self.turn_in, self.closed, self.flat = rays, rays.tube, turn_in, closed, flat
        self.marks = marks(rays.P, rays.v, rays.u, rays) if marks else {}
        self.levels = [self.level(l) for l in range(4)]
        self.bake()

    def row(self, v):
        return INSIDE + np.clip(v, 0, 1) * (self.rays.h - 2 * INSIDE) - .5

    def level(self, l):
        """vertices (rings × (columns + 1)): place, normal, u, v"""
        R, r = np.array(self.tube.rings[l], float), self.rays
        n = self.tube.columns[l]
        u = np.arange(n + 1) / n
        gap = np.gradient(np.clip(R, 0, 1)).mean() * r.h
        rs = blur(r.r, min(gap * .30, 9), r.w / n * .30)
        ns = blur(r.N, min(gap * .35, 9), r.w / n * .35)
        v = np.clip(R, 0, 1)
        O, D = r.at(r.axis, r.lift, v[:, None], u[None, :])
        at = np.broadcast_to(self.row(v)[:, None], (len(R), n + 1)), np.broadcast_to((u * r.w - .5)[None], (len(R), n + 1))
        rad = bilinear(rs[..., None], *at)[..., 0]
        # (a ring of few corners is smaller than the round it stands for)
        rad = rad * (2 / (1 + np.cos(np.pi / n))) ** (.9 if n < 9 else .5)
        P = O + D * rad[..., None]
        N = bilinear(ns, *at)
        for end, k in ((0, 0), (1, -1)):
            if self.closed[end]:
                P[k], N[k] = P[k].mean(0), N[k].mean(0)
        inside = (R < 0) | (R > 1)
        for i in np.nonzero(inside)[0]:
            k = i + 1 if R[i] < 0 else i - 1
            nb = k + 1 if R[i] < 0 else k - 1
            along = K_unit(P[nb].mean(0) - P[k].mean(0))
            P[i] = P[k] - D[k] * self.turn_in + along * .030
            N[i] = -D[k]
        N = N / np.maximum(np.linalg.norm(N, axis=-1), 1e-9)[..., None]
        uv = np.stack([np.broadcast_to(u[None], (len(R), n + 1)), np.broadcast_to(np.where(R < 0, 1.2 / r.h, np.where(R > 1, 1 - 1.2 / r.h, (self.row(v) + .5) / r.h))[:, None], (len(R), n + 1))], -1)
        return dict(P=P, N=N, uv=uv)

    def bake(self):
        """slope of the real surface against the finest grid, in the grid's own axes; shares of the colours; hollows"""
        r, L, m = self.rays, self.levels[0], self.marks
        R = np.array(self.tube.rings[0], float)
        keep = (R >= 0) & (R <= 1)
        rows, P, N, n = self.row(R[keep]), L['P'][keep], L['N'][keep], self.tube.columns[0]
        i = np.clip(np.searchsorted(rows, np.arange(r.h), 'right') - 1, 0, len(rows) - 2)
        f = np.clip((np.arange(r.h) - rows[i]) / (rows[i + 1] - rows[i]), 0, 1)[:, None, None]
        c = np.clip(r.u * n, 0, n - 1e-6)
        k = np.floor(c).astype(int)
        g = (c - k)[None, :, None]
        mix = lambda a: (a[i][:, k] * (1 - g) + a[i][:, k + 1] * g) * (1 - f) + (a[i + 1][:, k] * (1 - g) + a[i + 1][:, k + 1] * g) * f
        Pl, Nl = mix(P), K_unit(mix(N))
        self.gap = float(np.abs(np.sum((Pl - r.P) * Nl, -1)).mean())
        du = (np.roll(Pl, -1, 1) - np.roll(Pl, 1, 1)) / 2
        du[:, 0], du[:, -1] = Pl[:, 1] - Pl[:, 0], Pl[:, -1] - Pl[:, -2]
        dv = np.gradient(Pl, axis=0)
        Tu = K_unit(du - Nl * np.sum(du * Nl, -1)[..., None])
        side = np.sign(np.sum(np.cross(Nl, Tu) * dv, -1))[..., None]
        side[side == 0] = 1
        Tv = np.cross(Nl, Tu) * side
        N = r.N
        if 'h' in m:
            h = m['h']
            su, sv = np.maximum(np.linalg.norm(du, axis=-1), 2e-4), np.maximum(np.linalg.norm(dv, axis=-1), 2e-4)
            hu = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2 / su
            hv = np.gradient(h, axis=0) / sv
            hu, hv = np.clip(hu, -1.2, 1.2), np.clip(hv, -1.2, 1.2)
            N = K_unit(N - Tu * hu[..., None] - Tv * hv[..., None])
        x, y, z = np.sum(N * Tu, -1), np.sum(N * Tv, -1), np.sum(N * Nl, -1)
        long = np.maximum(np.sqrt(x * x + y * y), 1e-9)
        most = np.where(z > .25, 1, .95 / long)
        x, y = x * np.minimum(most, .95 / long).clip(0, 1), y * np.minimum(most, .95 / long).clip(0, 1)
        soft = 1 - self.flat
        # hollows: how far the surface lies under its own mean, and what `marks` says
        h = (r.r - blur(r.r, 7, 7)) + 1.5 * (m['h'] - blur(m['h'], 5, 5) if 'h' in m else 0)
        hollow = np.clip(1 + np.minimum(h, 0) / .010 * .55 + np.maximum(h, 0) / .010 * .10, .35, 1.08)
        ao = hollow * m.get('ao', 1.0)
        for end, rows_ in ((0, slice(0, INSIDE)), (1, slice(r.h - INSIDE, r.h))):
            ao = np.array(np.broadcast_to(ao, x.shape), float)
            if (R < 0).any() and end == 0 or (R > 1).any() and end == 1:
                ao[rows_] = .22
        self.ao = ao
        self.normal = np.stack([x * soft, y * soft], -1)
        self.b = np.broadcast_to(np.clip(m.get('b', 0.0), 0, 1), x.shape)
        self.c = np.broadcast_to(np.clip(m.get('c', 0.0), 0, 1), x.shape)
        self.bright = np.broadcast_to(np.clip(m.get('bright', 1.0), 0, 2), x.shape)


def K_unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1), 1e-9)[..., None]


def faces(level):
    """the triangles of all tubes at a level (one list for everybody), and per tube the first vertex and its shape"""
    out, first, at = [], {}, 0
    order = [(name, side) for name, t in TUBES.items() for side in ((1, -1) if t.mirrored else (1,))]
    for name, side in order:
        t = TUBES[name]
        r, c = len(t.rings[level]), t.columns[level] + 1
        first[name, side] = (at, r, c)
        i, k = np.meshgrid(np.arange(r - 1), np.arange(c - 1), indexing='ij')
        a, b = at + i * c + k, at + i * c + k + 1
        d, e = a + c, b + c
        # columns go round to the left, rings along the limb
        up = {'sleeve': -1, 'leg': -1, 'palm': -1, 'thumb': -1}.get(name, 1)
        tri = np.stack([a, b, e, a, e, d], -1).reshape(-1, 3)
        if up * side < 0:
            tri = tri[:, ::-1]
        out.append(tri)
        at += r * c
    return np.vstack(out), first, at

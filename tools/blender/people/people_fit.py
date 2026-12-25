"""
From a sculpted shape to what the game draws. Everybody is made of the same tubes (head, hair, trunk, sleeves, hands,
seat, legs, skirt, shoes, bag …): a grid of rings and columns whose vertices lie on whatever is worn there, so that one
list of triangles draws every figure and a shape is only a list of places (`Tube`, `TUBES`). What the grid is too coarse
for (folds, collars, a face) goes into a square of the atlas: the slope of the real surface against the grid's, the light
that gets into its hollows, and two shares that say where the second and third colour are.

A shape is met by rays (`Cover`): every texel of its square has a place inside the limb and a way outwards.
"""
import numpy as np
from mathutils import Vector

import people_kit as K

#: rows of texels at each end of a square that belong to the inside of the hem (dark)
INSIDE = 3
LEVELS = 4


class Tube:
    """
    rings: per level the places along (0 … 1; below 0 and above 1 = turned in, inside the hem); columns per level;
    mirrored: made once for the left and drawn on both sides; sheet: not closed round (its two edges are apart).
    """

    def __init__(self, slot, rings, columns, mirrored=False, power=0.0, sheet=False):
        self.slot, self.rings, self.columns, self.mirrored, self.power, self.sheet = slot, rings, columns, mirrored, power, sheet

    def around(self, u):
        """the angle of a column (0 ahead, + to the left); `power`: how much more of the square the front gets"""
        a = np.asarray(u, float) * 2 * np.pi - np.pi
        return a - self.power * np.sin(a)


def even(n, lo=0.0, hi=1.0):
    return list(np.linspace(lo, hi, n))


def trunk_rings(a, b, c):
    """a trunk's: along the body, over the shoulders, up the collar; both ends turned in"""
    return [-.05] + even(a, 0, .60) + even(b + 1, .60, .92)[1:] + ([.96, 1.0] if c else [1.0]) + [1.05]


#: a head's rings from under the chin to the crown: close together where the mouth, the nose and the eyes are
FACE = [.16 + .84 * (e + 56) / 146 for e in (-56, -48, -41, -35, -30, -26, -22, -17, -12, -7, -2, 3, 8, 13, 19, 26, 34, 43, 53, 64, 77, 90)]

#: how far along the hair's rings the opening of the face ends
SPLIT = .615

#: a pair of glasses' line: 34 corners (ear, hinge and twelve round a glass, the unseen way over to the nose, the bridge, and back), and which of a half are left from ten metres on
WIRE, WIRED = even(34), (0, 1, 3, 5, 7, 9, 11, 13, 14, 15, 16)

SLOTS = ['head', 'hair', 'top', 'hand_l', 'hand_r', 'bottom', 'skirt', 'shoes', 'bag', 'face', 'thing']
TUBES = {
    'head': Tube('head', [even(4, 0, .16) + FACE[1:], even(3, 0, .16) + FACE[2::2], [0, .16, .35, .55, .8, 1], [0, .2, .5, .8, 1]], [32, 16, 8, 6], power=.58),
    'ear': Tube('head', [[0, .22, .42, .68, 1], [0, .36, 1], [0, 1], [0, 1]], [9, 6, 3, 3], mirrored=True),
    # (the opening of the face closes at `SPLIT`: a ring right over that and one just under it, else its top is a notch)
    'hair': Tube('hair', [[-.05, 0, .08, .16, .24, .32, .40, .47, .53, SPLIT - .025, SPLIT + .010, .67, .72, .78, .84, .89, .95, 1], [-.05, 0, .16, .32, .47, SPLIT - .025, SPLIT + .010, .74, .87, 1], [0, .32, SPLIT - .025, SPLIT + .04, 1], [0, .45, SPLIT + .04, 1]], [26, 14, 8, 6], sheet=True),
    'tail': Tube('hair', [even(9), even(5), even(3), [0, 1]], [8, 6, 4, 3]),
    'trunk': Tube('top', [trunk_rings(11, 7, True), trunk_rings(6, 4, True), [0, .2, .4, .6, .76, .92, 1], [0, .3, .62, 1]], [30, 16, 10, 6]),
    # (dense over the shoulder; between the 6th and the 7th thirteenth a short sleeve ends)
    'sleeve': Tube('top', [[0, .03, .06, .09, .125, .165, .22, .29, .375, 6 / 13, 7 / 13, .65, .77, .89, 1, 1.05], [0, .045, .09, .16, .30, 6 / 13, 7 / 13, .75, 1, 1.05], [0, .08, .24, 6 / 13, 7 / 13, 1], [0, .2, .5, 1]], [12, 8, 5, 4], mirrored=True),
    'palm': Tube('hand', [even(9), even(5), [0, .5, 1], [0, 1]], [10, 6, 4, 3], mirrored=True),
    'thumb': Tube('hand', [even(5), even(3), [0, 1], [0, 1]], [6, 4, 3, 3], mirrored=True),
    'seat': Tube('bottom', [even(7), even(4), even(3), [0, 1]], [28, 16, 10, 6]),
    'leg': Tube('bottom', [even(17) + [1.05], even(9) + [1.05], [0, .25, .5, .75, 1], [0, .5, 1]], [14, 8, 6, 4], mirrored=True),
    'skirt': Tube('skirt', [[-.05] + even(12), [-.05] + even(6), even(4), even(3)], [36, 18, 10, 6]),
    'shoe': Tube('shoes', [even(12), even(7), even(4), [0, .5, 1]], [14, 8, 5, 4], mirrored=True),
    'case': Tube('bag', [even(9), even(6), even(4), [0, .5, 1]], [16, 12, 6, 4]),
    'strap': Tube('bag', [even(25), even(13), even(5), [0, 1]], [4, 4, 3, 3]),
    'mask': Tube('face', [even(6), even(3), [0, 1], [0, 1]], [14, 8, 4, 3], sheet=True),
    'wire': Tube('face', [WIRE, [WIRE[k] for k in (*WIRED, *(33 - k for k in WIRED[::-1]))], [0, 1], [0, 1]], [4, 3, 3, 3]),
    'thing': Tube('thing', [even(5), even(3), [0, 1], [0, 1]], [8, 4, 4, 4]),
}


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1), 1e-9)[..., None]


class Cover:
    """
    The rays of a square of texels (rows along, columns around): `way(v, u)` gives where a ray starts and which way it
    looks (arrays that broadcast). `meet` finds a surface with them, `lay` takes the distances as given.
    """

    def __init__(self, tube, size, way, far=.5, limit=None, gaps=0.0):
        self.name, self.tube, (self.w, self.h) = tube, TUBES[tube], size
        rows = np.arange(self.h) + .5
        self.v = np.clip((rows - INSIDE) / (self.h - 2 * INSIDE), 0, 1)
        self.u = (np.arange(self.w) + .5) / self.w
        self.way, self.far, self.limit, self.gaps = way, far, limit, gaps
        self.O, self.D = self.rays(self.v[:, None], self.u[None, :])

    def rays(self, v, u):
        v, u = np.broadcast_arrays(np.asarray(v, float), np.asarray(u, float))
        O, D = self.way(v, u)
        return np.broadcast_to(O, v.shape + (3,)).copy(), unit(np.broadcast_to(D, v.shape + (3,)))

    def meet(self, *pieces, outside=False):
        """pieces: a mesh (v, q), or (first row's v, last row's v, mesh) where several are worn along the limb"""
        r = np.full(self.O.shape[:2], np.nan)
        N = np.array(self.D)
        far = np.full(r.shape, float(self.far)) if np.ndim(self.far) == 0 else np.broadcast_to(self.far, r.shape).copy()
        if self.limit is not None:
            far = np.minimum(far, self.limit(self.O, self.D))
        for piece in pieces:
            a, b, (vs, q) = (0, 1, piece) if len(piece) == 2 else piece
            t = np.vstack([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]) if q.shape[1] == 4 else q
            n = K.normals(vs, q)
            cast = K.tree(vs, t).ray_cast
            hit = np.full(r.shape, -1)
            for i in np.nonzero((self.v >= a) & (self.v <= b))[0]:
                for k in range(self.w):
                    o, d, f = self.O[i, k], self.D[i, k], far[i, k]
                    if f <= 0:
                        continue
                    if outside:
                        p, _, face, dist = cast(Vector(o + d * f), Vector(-d), float(f))
                        dist = None if p is None else f - dist
                    else:
                        p, _, face, dist = cast(Vector(o), Vector(d), float(f))
                    if p is not None:
                        r[i, k], hit[i, k] = dist, face
            ok = hit >= 0
            f = t[hit[ok]]
            p = self.O[ok] + self.D[ok] * r[ok][:, None]
            x, y, z = vs[f[:, 0]], vs[f[:, 1]], vs[f[:, 2]]
            area = lambda l, m, o: np.linalg.norm(np.cross(m - l, o - l), axis=1)
            w = np.stack([area(p, y, z), area(p, x, z), area(p, x, y)], -1)
            w /= np.maximum(w.sum(1), 1e-12)[:, None]
            N[ok] = n[f[:, 0]] * w[:, :1] + n[f[:, 1]] * w[:, 1:2] + n[f[:, 2]] * w[:, 2:]
        # (a sheet's normal may look to its other side)
        flip = np.sum(N * self.D, -1) < 0
        N[flip] *= -1
        self.hit = ~np.isnan(r)
        self.missed = float(1 - self.hit.mean())
        if self.gaps:
            # (above this row: where only the limit stopped a ray, the limit is the surface)
            r = np.where(~self.hit & (far < self.far * .98) & (self.v[:, None] < self.gaps), far, r)
        r = fill(r, not self.tube.sheet)
        self.r, self.N = r, unit(N)
        self.P = self.O + self.D * r[..., None]
        return self

    def lay(self, r, soft=1.0):
        """the surface by its distances: an array or a function of (v, u); normals from the places"""
        r = r(self.v[:, None], self.u[None, :]) if callable(r) else r
        self.r = np.broadcast_to(np.asarray(r, float), self.O.shape[:2]).copy()
        self.missed = 0.0
        self.P = self.O + self.D * self.r[..., None]
        self.slopes(soft)
        return self

    def slopes(self, soft=1.0):
        """normals from the places themselves"""
        P = self.P
        if self.tube.sheet:
            du = np.gradient(P, axis=1)
        else:
            du = (np.roll(P, -1, 1) - np.roll(P, 1, 1)) / 2
        dv = np.gradient(P, axis=0)
        # (the repeated rows of a hem have no slope of their own)
        first = np.linalg.norm(dv, axis=-1) < 1e-9
        for i in range(1, self.h):
            dv[i][first[i]] = dv[i - 1][first[i]]
        for i in range(self.h - 2, -1, -1):
            k = np.linalg.norm(dv[i], axis=-1) < 1e-9
            dv[i][k] = dv[i + 1][k]
        N = np.cross(du, dv)
        N[np.sum(N * self.D, -1) < 0] *= -1
        bad = np.linalg.norm(N, axis=-1) < 1e-12
        N[bad] = self.D[bad]
        self.N = unit(N)


def fill(r, closed=True):
    """what no ray met takes the value of what lies round it"""
    r = r.copy()
    if np.isnan(r).all():
        return np.zeros_like(r)
    for _ in range(4 * max(r.shape)):
        bad = np.isnan(r)
        if not bad.any():
            break
        left, right = (np.roll(r, 1, 1), np.roll(r, -1, 1)) if closed else (np.hstack([r[:, :1], r[:, :-1]]), np.hstack([r[:, 1:], r[:, -1:]]))
        p = np.stack([left, right, np.vstack([r[:1], r[:-1]]), np.vstack([r[1:], r[-1:]])])
        some = ~np.isnan(p)
        m = np.where(some, p, 0).sum(0) / np.maximum(some.sum(0), 1)
        k = bad & some.any(0)
        r[k] = m[k]
    return r


def blur(a, down, across, closed=True):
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
            if axis and closed:
                out += w * np.roll(a, i, 1)
            else:
                at = np.clip(np.arange(a.shape[axis]) - i, 0, a.shape[axis] - 1)
                out += w * (a[:, at] if axis else a[at])
        a = out
    return a[..., 0] if flat else a


def gather(a, rows, soft, cols, across, closed=True, odd=True):
    """
    Soft samples of a square (rows × columns × c) at rows and columns between its texels: gaussian means, `soft` rows wide
    (one width a row) and `across` columns. Over its ends it goes on mirrored (`odd`: turned about the end, as places do).
    """
    h, w = a.shape[:2]

    def on(x, i, size):
        """what stands at the index i, also outside"""
        k = np.clip(np.where(i < 0, -i, np.where(i > size - 1, 2 * (size - 1) - i, i)), 0, size - 1)
        out = (i < 0) | (i > size - 1)
        e = np.where(i < 0, 0, size - 1)
        return np.where(out.reshape(out.shape + (1,) * (x.ndim - 1)), 2 * x[e] - x[k] if odd else x[k], x[k])
    first = []
    for at, s in zip(rows, soft):
        n = int(np.ceil(3 * s)) + 1
        i = np.arange(int(np.floor(at)) - n + 1, int(np.floor(at)) + n + 1)
        g = np.exp(-.5 * ((i - at) / s) ** 2)
        first.append(np.tensordot(g / g.sum(), on(a, i, h), (0, 0)))
    b, across, out = np.stack(first, 1), max(across, .5), []
    for at in cols:
        n = int(np.ceil(3 * across)) + 1
        i = np.arange(int(np.floor(at)) - n + 1, int(np.floor(at)) + n + 1)
        g = np.exp(-.5 * ((i - at) / across) ** 2)
        out.append(np.tensordot(g / g.sum(), b[i % w] if closed else on(b, i, w), (0, 0)))
    return np.stack(out, 1)


class Skin:
    """a tube laid over a shape: its vertices at every level, and its square of the atlas"""

    def __init__(self, cover, marks=None, turn_in=.012, closed=(False, False), soft=1.0, tight=.30, weigh=None, hollow=1.0):
        self.hollow = hollow
        self.cover, self.tube, self.turn_in, self.closed, self.soft, self.tight, self.weigh = cover, cover.tube, turn_in, closed, soft, tight, weigh
        self.marks = marks or {}
        self.levels = [self.level(l) for l in range(LEVELS)]
        self.bake()

    def row(self, v):
        return INSIDE + np.clip(v, 0, 1) * (self.cover.h - 2 * INSIDE) - .5

    def level(self, l):
        """vertices (rings × (columns + 1)): place, normal, u, v"""
        R, r, round_ = np.array(self.tube.rings[l], float), self.cover, not self.tube.sheet
        n = self.tube.columns[l]
        u, v = np.arange(n + 1) / n, np.clip(R, 0, 1)
        at, col = self.row(v), u * r.w - .5
        gap = np.abs(np.gradient(at)) if len(at) > 2 else np.full(len(at), r.h)
        wide = np.clip(gap * self.tight, .5, 9)
        if self.cover.name == 'hair':
            # (over the opening's end the two edges jump together: nothing is smoothed across that)
            wide = np.minimum(wide, np.maximum(np.abs(at - self.row(SPLIT)) / 2.4, .35))
        # (the places themselves are smoothed, not the rays' lengths: two rows' rays may start at different points)
        P = gather(r.P, at, wide, col, r.w / n * self.tight, round_, True)
        N = gather(r.N, at, np.clip(gap * .35, .5, 9), col, r.w / n * .35, round_, False)
        if round_:
            # (a ring of few corners is smaller than the round it stands for, and so is a smoothed one)
            mid = P[:, :-1].mean(1, keepdims=True)
            P = mid + (P - mid) * (2 / (1 + np.cos(np.pi / n))) ** (.9 if n < 9 else .5) * np.exp(.5 * (2 * np.pi / n * self.tight) ** 2)
        for end, k in ((0, 0), (1, -1)):
            if self.closed[end]:
                P[k], N[k] = P[k].mean(0), N[k].mean(0)
        for i in np.nonzero((R < 0) | (R > 1))[0]:
            k = i + 1 if R[i] < 0 else i - 1
            nb = k + 1 if R[i] < 0 else k - 1
            along = unit(P[nb] - P[k])
            P[i] = P[k] - N[k] * self.turn_in + along * .030
            N[i] = -N[k]
        uv = np.stack([np.broadcast_to(u[None], (len(R), n + 1)), np.broadcast_to(np.where(R < 0, 1.2 / r.h, np.where(R > 1, 1 - 1.2 / r.h, (at + .5) / r.h))[:, None], (len(R), n + 1))], -1)
        return dict(P=P, N=unit(N), uv=uv, v=np.broadcast_to(v[:, None], (len(R), n + 1)), u=np.broadcast_to(u[None], (len(R), n + 1)))

    def bake(self):
        """slope of the real surface against the finest grid, in the grid's own axes; shares of the colours; hollows"""
        r, L, m, round_ = self.cover, self.levels[0], self.marks, not self.tube.sheet
        R = np.array(self.tube.rings[0], float)
        keep = (R >= 0) & (R <= 1)
        rows, P, N, n = self.row(R[keep]), L['P'][keep], L['N'][keep], self.tube.columns[0]
        i = np.clip(np.searchsorted(rows, np.arange(r.h), 'right') - 1, 0, len(rows) - 2)
        f = np.clip((np.arange(r.h) - rows[i]) / (rows[i + 1] - rows[i]), 0, 1)[:, None, None]
        c = np.clip(r.u * n, 0, n - 1e-6)
        k = np.floor(c).astype(int)
        g = (c - k)[None, :, None]
        mix = lambda a: (a[i][:, k] * (1 - g) + a[i][:, k + 1] * g) * (1 - f) + (a[i + 1][:, k] * (1 - g) + a[i + 1][:, k + 1] * g) * f
        slope = lambda a: a[i + 1] - a[i]
        Pl, Nl = mix(P), unit(mix(N))
        self.gap = float(np.abs(np.sum((Pl - r.P) * Nl, -1)).mean())
        # the grid's own axes: along a ring, along the limb (as the shader finds them from the picture)
        du = (P[:, 1:] - P[:, :-1])
        du = du[i][:, k] * (1 - f) + du[i + 1][:, k] * f
        dv = slope(P)
        dv = dv[:, k] * (1 - g) + dv[:, k + 1] * g
        Tu = du - Nl * np.sum(du * Nl, -1)[..., None]
        weak = np.linalg.norm(Tu, axis=-1) < 1e-7
        Tu[weak] = np.cross(Nl[weak], dv[weak])
        Tu = unit(Tu)
        side = np.sign(np.sum(np.cross(Nl, Tu) * dv, -1))[..., None]
        side[side == 0] = 1
        Tv = np.cross(Nl, Tu) * side
        N = r.N
        if 'h' in m:
            h = np.broadcast_to(m['h'], r.r.shape)
            px, py = np.maximum(np.linalg.norm(np.gradient(r.P, axis=1), axis=-1), 4e-4), np.maximum(np.linalg.norm(np.gradient(r.P, axis=0), axis=-1), 4e-4)
            hu = ((np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2 if round_ else np.gradient(h, axis=1)) / px
            hv = np.gradient(h, axis=0) / py
            hu, hv = np.clip(hu, -1.2, 1.2), np.clip(hv, -1.2, 1.2)
            N = unit(N - Tu * hu[..., None] - Tv * hv[..., None])
        x, y, z = np.sum(N * Tu, -1), np.sum(N * Tv, -1), np.sum(N * Nl, -1)
        long = np.maximum(np.sqrt(x * x + y * y), 1e-9)
        # (what looks away from the grid's own side lies flat on it)
        to = np.where(z > .25, np.minimum(long, .95), .95) / long
        x, y = x * to, y * to
        # hollows: how far the surface lies under its own mean, and what the marks say
        mean = blur(r.P, 7, 7, round_)
        if round_:
            mid = mean.mean(1, keepdims=True)
            mean = mid + (mean - mid) * np.exp(.5 * (2 * np.pi / r.w * 7) ** 2)
        h = np.sum((r.P - mean) * r.N, -1)
        if 'h' in m:
            q = np.broadcast_to(m['h'], r.r.shape)
            h = h + 1.5 * (q - blur(q, 5, 5, round_))
        ao = np.clip(1 + (np.minimum(h, 0) / .010 * .55 + np.maximum(h, 0) / .010 * .10) * self.hollow, .35, 1.08) * m.get('ao', 1.0)
        ao = np.array(np.broadcast_to(ao, x.shape), float)
        if (R < 0).any():
            ao[:INSIDE] = .22
        if (R > 1).any():
            ao[r.h - INSIDE:] = .22
        self.ao = ao
        self.normal = np.stack([x * self.soft, y * self.soft], -1)
        full = lambda key, d, top: np.broadcast_to(np.clip(np.asarray(m.get(key, d), float), 0, top), x.shape)
        self.b, self.c, self.bright = full('b', 0.0, 1), full('c', 0.0, 1), full('bright', 1.0, 2)


def order():
    """the tubes as they are drawn: (name, side)"""
    return [(name, side) for name, t in TUBES.items() for side in ((1, -1) if t.mirrored else (1,))]


def grid(tube, level):
    """a tube's own triangles at a level, over its rings × (columns + 1) vertices"""
    r, c = len(TUBES[tube].rings[level]), TUBES[tube].columns[level] + 1
    i, k = np.meshgrid(np.arange(r - 1), np.arange(c - 1), indexing='ij')
    a, b = i * c + k, i * c + k + 1
    d, e = a + c, b + c
    return np.stack([a, b, e, a, e, d], -1).reshape(-1, 3)


def outwards(level, tri):
    """+1 when the triangles' faces look the way the vertices' normals do"""
    P, N = level['P'].reshape(-1, 3), level['N'].reshape(-1, 3)
    a, b, c = P[tri[:, 0]], P[tri[:, 1]], P[tri[:, 2]]
    return 1 if np.sum(np.cross(b - a, c - a) * (N[tri[:, 0]] + N[tri[:, 1]] + N[tri[:, 2]])) >= 0 else -1

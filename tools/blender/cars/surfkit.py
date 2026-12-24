"""
Car bodies as formulas (numpy only: runs in Blender and outside of it, so that lines can be laid over photographs
without starting Blender).

A spline cage gives a soft balloon: every highlight wobbles with the cage and a pressed line cannot be put where it
is. Here a body is the zero set of a function F(p) (negative inside), put together from surfaces that are each easy to
read off a drawing or a photograph:

  * `Rows`: a surface f(s, t) given by lines that run along s (the belt, a pressed crease, the sill ...), each with its
    height t(s), its value f(s) and, for a pressed line, how sharp it is there. Across the lines it is one C2 cubic; a
    crease adds a kink of its own with a rounding radius, so highlights flow over the panel and break only there.
  * `Profile` / `Poly`: a step, a chamfer or a recess along an outline (lamp recess, number plate, intake surround).
  * `smax` / `smin`: the edge between two of them with a radius that may change along the car.

`Body.shoot` finds the surface along rays, `Body.normal` is the function's own gradient: the shading does not depend
on the mesh. panelkit.py cuts panels out of such a body.

Frame: the game's car frame (x = the car's left, y up, z forward, metres).
"""
import math

import numpy as np


# ---------------------------------------------------------------------------------------------------- curves

class Curve:
    """a C2 cubic through (t, v) stations, straight beyond its ends; one station = a constant"""

    def __init__(self, *pts):
        if len(pts) == 1 and not np.isscalar(pts[0]) and np.ndim(pts[0]) == 2:
            pts = pts[0]
        if len(pts) == 1 and np.isscalar(pts[0]):
            pts = [(0.0, pts[0])]
        P = np.array(sorted((float(t), float(v)) for t, v in pts))
        self.t, self.v = P[:, 0], P[:, 1]
        n = len(P)
        self.m = np.zeros(n)                       # second derivatives (natural ends)
        if n > 2:
            h = np.diff(self.t)
            A = np.zeros((n, n))
            b = np.zeros(n)
            A[0, 0] = A[-1, -1] = 1
            for i in range(1, n - 1):
                A[i, i - 1], A[i, i], A[i, i + 1] = h[i - 1], 2 * (h[i - 1] + h[i]), h[i]
                b[i] = 6 * ((self.v[i + 1] - self.v[i]) / h[i] - (self.v[i] - self.v[i - 1]) / h[i - 1])
            self.m = np.linalg.solve(A, b)

    def __call__(self, s):
        s = np.asarray(s, float)
        if len(self.t) == 1:
            return np.full(s.shape, self.v[0])
        i = np.clip(np.searchsorted(self.t, s) - 1, 0, len(self.t) - 2)
        t0, t1 = self.t[i], self.t[i + 1]
        h = t1 - t0
        q = np.clip(s, self.t[0], self.t[-1])
        a, b = (t1 - q) / h, (q - t0) / h
        out = a * self.v[i] + b * self.v[i + 1] + ((a ** 3 - a) * self.m[i] + (b ** 3 - b) * self.m[i + 1]) * h * h / 6
        # straight on beyond the ends
        d0 = (self.v[1] - self.v[0]) / (self.t[1] - self.t[0]) - (2 * self.m[0] + self.m[1]) * (self.t[1] - self.t[0]) / 6
        d1 = (self.v[-1] - self.v[-2]) / (self.t[-1] - self.t[-2]) + (self.m[-2] + 2 * self.m[-1]) * (self.t[-1] - self.t[-2]) / 6
        return out + np.minimum(s - self.t[0], 0) * d0 + np.maximum(s - self.t[-1], 0) * d1


def curve(c):
    """a Curve from a number, a list of stations or a Curve / function"""
    if callable(c):
        return c
    return Curve(c) if np.isscalar(c) else Curve(*c)


def ramp(a, b, x):
    """0 before a, 1 after b, C2 between (a > b runs the other way)"""
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0.0, 1.0)
    return t * t * t * (t * (6 * t - 15) + 10)


def bump(a, b, c, d, x):
    """0 → 1 over a … b, back to 0 over c … d"""
    return ramp(a, b, x) * (1 - ramp(c, d, x))


def through(pts, n=None, step=None, closed=False):
    """points along a C2 curve through `pts` (N × 2 or 3), n of them or one every `step`; chord-length parameter"""
    P = np.array(pts, float)
    if closed:
        P = np.vstack([P, P[:1]])
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    if closed:                                      # three rounds, the middle one is used: periodic to rounding
        k = L[-1]
        P3 = np.vstack([P[:-1], P[:-1], P])
        L3 = np.concatenate([L[:-1] - k, L[:-1], L + k])
        cs = [Curve(*zip(L3, P3[:, j])) for j in range(P.shape[1])]
    else:
        cs = [Curve(*zip(L, P[:, j])) for j in range(P.shape[1])]
    if n is None:
        n = max(2, int(math.ceil(L[-1] / step)) + (0 if closed else 1))
    u = np.linspace(0, L[-1], n, endpoint=not closed)
    return np.stack([c(u) for c in cs], -1)


def poly_length(P, closed=False):
    P = np.asarray(P, float)
    Q = np.vstack([P, P[:1]]) if closed else P
    return np.linalg.norm(np.diff(Q, axis=0), axis=1).sum()


def resample(P, step, closed=False):
    """the polyline at even steps"""
    P = np.asarray(P, float)
    Q = np.vstack([P, P[:1]]) if closed else P
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))])
    n = max(1, int(round(L[-1] / step)))
    u = np.linspace(0, L[-1], n + 1)
    if closed:
        u = u[:-1]
    return np.stack([np.interp(u, L, Q[:, j]) for j in range(P.shape[1])], -1)


def rounded(pts, r, seg=6, same=False):
    """a closed polygon with its corners rounded: r one radius or one per corner; tangent arcs. same: seg + 1 points at every
    corner whatever its angle, so that the outlines of a loft's rows have the same number of points"""
    P = np.array(pts, float)
    n = len(P)
    rs = [r] * n if np.isscalar(r) else list(r)
    out = []
    for i in range(n):
        a, p, b = P[i - 1], P[i], P[(i + 1) % n]
        u, v = a - p, b - p
        lu, lv = np.linalg.norm(u), np.linalg.norm(v)
        u, v = u / lu, v / lv
        cosw = float(np.clip(u @ v, -1, 1))
        half = math.acos(cosw) / 2
        if rs[i] <= 1e-6 or half > math.pi / 2 - 0.02:
            out += [p] * (seg + 1) if same else [p]
            continue
        cut = min(rs[i] / math.tan(half), lu * 0.49, lv * 0.49)
        rr = cut * math.tan(half)
        w = u + v
        c = p + w / np.linalg.norm(w) * rr / math.sin(half)
        a0 = p + u * cut - c
        a1 = p + v * cut - c
        ang = math.acos(float(np.clip(a0 @ a1 / (rr * rr), -1, 1)))
        k = seg + 1 if same else max(2, int(math.ceil(seg * ang / (math.pi / 2))) + 1)
        for q in np.linspace(0, 1, k):
            s = math.sin(ang)
            out.append(c + (math.sin((1 - q) * ang) * a0 + math.sin(q * ang) * a1) / s)
    return np.array(out)


def meet(A, B, near=0.02):
    """
    Two lines (N × 3) one of which goes on where the other ends: both cut where they come closest, so that a loop of
    such lines is closed. Lines that stay farther apart than `near` are left alone.
    """
    A, B = np.asarray(A, float), np.asarray(B, float)
    a0, a1, b0, b1 = A[:-1], A[1:], B[:-1], B[1:]
    u, v = (a1 - a0)[:, None], (b1 - b0)[None]
    w = a0[:, None] - b0[None]
    uu, vv, uv = (u * u).sum(-1), (v * v).sum(-1), (u * v).sum(-1)
    uw, vw = (u * w).sum(-1), (v * w).sum(-1)
    den = np.maximum(uu * vv - uv * uv, 1e-18)
    s = np.clip((uv * vw - vv * uw) / den, 0, 1)
    t = np.clip((uv * s + vw) / np.maximum(vv, 1e-18), 0, 1)
    s = np.clip((uv * t - uw) / np.maximum(uu, 1e-18), 0, 1)
    d = np.linalg.norm(w + u * s[..., None] - v * t[..., None], axis=-1)
    if d.min() > near:
        return A, B
    # of all places that are as good as the closest one the last on A
    i, j = np.unravel_index(np.argmin(d + 1e-4 * (np.arange(len(a0))[::-1, None] / len(a0) + np.arange(len(b0))[None] / len(b0))), d.shape)
    p = 0.5 * (a0[i] + (a1[i] - a0[i]) * s[i, j] + b0[j] + (b1[j] - b0[j]) * t[i, j])
    cut = lambda L: L[np.concatenate([[True], np.linalg.norm(np.diff(L, axis=0), axis=1) > 1e-5])]
    return cut(np.vstack([A[:i + 1], p])), cut(np.vstack([p, B[j + 1:]]))


def chain(*lines, near=0.02):
    """
    A closed loop of lines, each cut where it meets the next: [(points, tag), …] → the same with shared corners; where
    two lines do not meet a straight piece with the first one's tag joins them.
    """
    L = [[np.asarray(P, float), e] for P, e in lines]
    out = []
    for i in range(len(L)):
        j = (i + 1) % len(L)
        L[i][0], L[j][0] = meet(L[i][0], L[j][0], near)
    for i, (P, e) in enumerate(L):
        out.append((P, e))
        q = L[(i + 1) % len(L)][0][0]
        if np.linalg.norm(P[-1] - q) > 1e-6:
            out.append((np.stack([P[-1], q]), e))
    return out


# ---------------------------------------------------------------------------------------------------- blends

def smax(a, b, k):
    """the larger of two distances with the edge between them rounded (a hyperbola: no end of the fillet to see)"""
    return 0.5 * (a + b + np.sqrt((a - b) ** 2 + k * k))


def smin(a, b, k):
    return 0.5 * (a + b - np.sqrt((a - b) ** 2 + k * k))


def capped(f, g, k, w):
    """f cut off by g with the edge rounded, coming in with w (0 … 1, a ramp). The hyperbola of smax reaches far
    (k² / 4d at a distance d: 1 mm at 20 cm for k = 0.03), so a cap switched on with np.where leaves a step across
    the whole flank that no wire shows and every reflection does; faded in, there is none"""
    return f + (smax(f, g, k) - f) * w


# ---------------------------------------------------------------------------------------------------- row surfaces

class Row:
    """one line of a `Rows` surface: t(s), f(s); crease 0 … 1 along s, r = the kink's rounding length"""

    def __init__(self, t, f, crease=0.0, r=0.006):
        self.t, self.f, self.crease, self.r = curve(t), curve(f), curve(crease), curve(r)
        self.kinked = not (np.isscalar(crease) and crease == 0)


class Rows:
    """
    f(s, t) from rows. Between them the natural C2 cubic in t through what is left after the creases' own kinks
    (slope jump × ½·√(t² + r²)) are taken off, so a crease keeps its radius whatever the spacing of the rows.
    The slope jump follows from the rows on either side (or `jump`), times the crease's strength at s.
    All of it is worked out once at stations along s (`step` apart over `span`) and read from there with cubics.
    """

    def __init__(self, rows, span=(-2.6, 2.6), step=0.005):
        self.rows, self.span, self.step = rows, span, step
        self.tab = None

    def lines(self, s):
        """(t, f) of every row at the stations s: arrays (rows, len(s))"""
        s = np.asarray(s, float)
        return np.stack([r.t(s) for r in self.rows]), np.stack([r.f(s) for r in self.rows])

    def _solve(self, s):
        T, V = self.lines(s)
        n = len(self.rows)
        h = np.diff(T, axis=0)
        if h.min() <= 0:
            j, i = np.unravel_index(h.argmin(), h.shape)
            raise ValueError(f'rows {j} and {j + 1} cross at s = {s[i]:.3f}')
        d = np.diff(V, axis=0) / h
        kinks = []
        for j, row in enumerate(self.rows):
            if not row.kinked or j in (0, n - 1):
                continue
            c = np.clip(row.crease(s), 0, 1)
            # slopes run on from either side (straight between two creases)
            lo = d[j - 1] if j < 2 or self.rows[j - 1].kinked else d[j - 1] + (d[j - 1] - d[j - 2]) * h[j - 1] / (h[j - 1] + h[j - 2])
            hi = d[j] if j > n - 3 or self.rows[j + 1].kinked else d[j] - (d[j + 1] - d[j]) * h[j] / (h[j] + h[j + 1])
            kinks.append((j, c * (hi - lo) * 0.5, row.r(s)))
        W = V.copy()
        for j, a, r in kinks:
            W -= a * np.sqrt((T - T[j]) ** 2 + r * r)
        M = np.zeros_like(W)                                  # natural cubics through (T, W), all stations at once
        if n > 2:
            b = 6 * np.diff(np.diff(W, axis=0) / h, axis=0)
            diag = 2 * (h[:-1] + h[1:])
            cp = np.zeros((n - 2, len(s)))
            dp = np.zeros((n - 2, len(s)))
            cp[0] = h[1] / diag[0]
            dp[0] = b[0] / diag[0]
            for i in range(1, n - 2):
                den = diag[i] - h[i] * cp[i - 1]
                cp[i] = h[i + 1] / den
                dp[i] = (b[i] - h[i] * dp[i - 1]) / den
            M[n - 2] = dp[n - 3]
            for i in range(n - 4, -1, -1):
                M[i + 1] = dp[i] - cp[i] * M[i + 2]
        return T, W, M, kinks

    def __call__(self, s, t):
        s, t = np.broadcast_arrays(np.asarray(s, float), np.asarray(t, float))
        shape = s.shape
        s, t = s.ravel(), t.ravel()
        lo, hi = self.span
        if self.tab is None:
            m = int(round((hi - lo) / self.step)) + 1
            self.tab = self._solve(lo + np.arange(-1, m + 2) * self.step)
        T_, W_, M_, K_ = self.tab
        n, m = T_.shape
        x = np.clip((s - lo) / self.step + 1, 1, m - 2.000001)
        i = x.astype(int)
        f = x - i
        w = (((-0.5 * f + 1) * f - 0.5) * f, (1.5 * f - 2.5) * f * f + 1, ((-1.5 * f + 2) * f + 0.5) * f, (0.5 * f - 0.5) * f * f)
        at = lambda A: A[i - 1] * w[0] + A[i] * w[1] + A[i + 1] * w[2] + A[i + 2] * w[3]
        T = np.stack([at(T_[j]) for j in range(n)])
        k = np.clip((t[None] >= T).sum(0) - 1, 0, n - 2)
        q = np.arange(len(s))
        F = np.arange(n) * m                                   # flat access: only the two rows on either side
        fl = lambda A, kk: (lambda B, o: B[o + i - 1] * w[0] + B[o + i] * w[1] + B[o + i + 1] * w[2] + B[o + i + 2] * w[3])(A.ravel(), F[kk])
        t0, t1 = T[k, q], T[k + 1, q]
        hh = t1 - t0
        w0, w1, m0, m1 = fl(W_, k), fl(W_, k + 1), fl(M_, k), fl(M_, k + 1)
        tc = np.minimum(np.maximum(t, T[0]), T[-1])
        a, b_ = (t1 - tc) / hh, (tc - t0) / hh
        out = a * w0 + b_ * w1 + ((a * a - 1) * a * m0 + (b_ * b_ - 1) * b_ * m1) * hh * hh / 6
        slope = (w1 - w0) / hh
        under, over = t < T[0], t > T[-1]
        if under.any():
            out = out + np.where(under, (t - T[0]) * (slope - (2 * m0 + m1) * hh / 6), 0)
        if over.any():
            out = out + np.where(over, (t - T[-1]) * (slope + (m0 + 2 * m1) * hh / 6), 0)
        for j, a_, r in K_:
            aj, rj = at(a_), at(r)
            out = out + aj * np.sqrt((t - T[j]) ** 2 + rj * rj)
        return out.reshape(shape)


def Sheet(stations, table, span=None, step=0.005):
    """a surface f(s, t) as one table: {t: (the values at the stations s)}, natural cubics both ways (a `Rows` without creases)"""
    s = [float(v) for v in stations]
    lo, hi = span or (s[0] - 0.05, s[-1] + 0.05)
    return Rows([Row(t, Curve(*zip(s, v))) for t, v in sorted(table.items())], span=(lo, hi), step=step)


class Ring:
    """
    a body's outline in plan: a closed curve, symmetric about x = 0, given from the front's middle (0, z) round one side
    to the rear's middle. d(x, z): the signed distance from it (outside +); s(x, z): the length along it from the front's
    middle. A section told as offsets from it over (s, height) runs round the car's corners as evenly as along its sides.
    Worked out once on a grid, read from there with cubics.
    """

    def __init__(self, pts, h=0.010, reach=0.40):
        P = np.asarray(pts, float)
        P = np.vstack([P[3:0:-1] * [-1, 1], P, P[-2:-5:-1] * [-1, 1]])
        t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
        q = np.linspace(0, t[-1], int(t[-1] / 0.004) + 1)
        C = np.stack([Curve(*zip(t, P[:, 0]))(q), Curve(*zip(t, P[:, 1]))(q)], 1)
        L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]
        self.length = L[-1]
        a, b = np.interp((t[3], t[-4]), q, L)
        self.curve, self.at, self.length = C, L - a, b - a
        self.h, self.x0, self.z0 = h, -0.16, C[:, 1].min() - reach
        nx, nz = int((C[:, 0].max() + 0.20 - self.x0) / h) + 1, int((C[:, 1].max() + reach - self.z0) / h) + 1
        X, Z = np.meshgrid(self.x0 + np.arange(nx) * h, self.z0 + np.arange(nz) * h, indexing='ij')
        G = np.stack([X.ravel(), Z.ravel()], 1)
        E = np.diff(C, axis=0)
        ee = (E * E).sum(1)
        coarse = C[::8]
        near = np.concatenate([((g[:, None] - coarse[None]) ** 2).sum(-1).argmin(1) for g in np.array_split(G, len(G) // 8000 + 1)]) * 8
        i = np.clip(near[:, None] + np.arange(-10, 10), 0, len(E) - 1)                    # the segments round the nearest of every eighth point
        W = G[:, None] - C[i]
        u = np.clip((W * E[i]).sum(-1) / ee[i], 0, 1)
        R = W - E[i] * u[..., None]
        k = (np.arange(len(G)), (R * R).sum(-1).argmin(1))
        i, u, R = i[k], u[k], R[k]
        D = np.hypot(R[:, 0], R[:, 1]) * np.sign(E[i, 0] * R[:, 1] - E[i, 1] * R[:, 0])
        S = self.at[i] + u * np.sqrt(ee[i])
        self.D, self.S = D.reshape(nx, nz), S.reshape(nx, nz)

    def _read(self, x, z):
        x, z = np.broadcast_arrays(np.asarray(x, float), np.asarray(z, float))
        nx, nz = self.D.shape
        u, v = (x.ravel() - self.x0) / self.h, (z.ravel() - self.z0) / self.h
        cu, cv = np.clip(u, 1, nx - 2.000001), np.clip(v, 1, nz - 2.000001)
        i, j = cu.astype(int), cv.astype(int)
        w = lambda f: (((-0.5 * f + 1) * f - 0.5) * f, (1.5 * f - 2.5) * f * f + 1, ((-1.5 * f + 2) * f + 0.5) * f, (0.5 * f - 0.5) * f * f)
        a, b = w(cu - i), w(cv - j)
        out = []
        for T in (self.D, self.S):
            F = T.ravel()
            o = 0
            for m in range(4):
                k = (i + m - 1) * nz + j
                o = o + a[m] * (F[k - 1] * b[0] + F[k] * b[1] + F[k + 1] * b[2] + F[k + 2] * b[3])
            out.append(o)
        out[0] = out[0] + self.h * np.hypot(u - cu, v - cv)                        # beyond the grid: on by the distance from it
        return [o.reshape(x.shape) for o in out]

    def ds(self, x, z):
        return self._read(x, z)

    def point(self, s, d=0.0):
        """the point (x, z) at the length s, d outside the curve"""
        s = np.asarray(s, float)
        T = np.gradient(self.curve, self.at, axis=0)
        g = lambda k: np.interp(s, self.at, self.curve[:, k])
        n = np.stack([np.interp(s, self.at, -T[:, 1]), np.interp(s, self.at, T[:, 0])], -1)
        n /= np.linalg.norm(n, axis=-1, keepdims=True)
        return np.stack([g(0), g(1)], -1) + n * np.asarray(d, float)[..., None]


class Profile:
    """height over distance as straight runs with rounded corners: [(d, h), …], r one radius (length) or one a corner"""

    def __init__(self, pts, r=0.003):
        P = np.array(pts, float)
        self.d, self.h = P[:, 0], P[:, 1]
        k = np.concatenate([[0.0], np.diff(self.h) / np.diff(self.d), [0.0]])
        self.j = np.diff(k) * 0.5
        self.r = np.full(len(P), r) if np.isscalar(r) else np.array(r, float)

    def __call__(self, d):
        d = np.asarray(d, float)
        out = np.full(d.shape, 0.5 * (self.h[0] + self.h[-1]))
        for x, j, r in zip(self.d, self.j, self.r):
            out = out + j * np.sqrt((d - x) ** 2 + r * r)
        return out


# ---------------------------------------------------------------------------------------------------- outlines

class Poly:
    """a closed outline in a plane: signed distance (negative inside)"""

    def __init__(self, pts):
        self.p = np.array(pts, float)
        self.q = np.roll(self.p, -1, 0)
        self.lo, self.hi = self.p.min(0), self.p.max(0)

    def sd(self, u, v, far=0.25):
        """distances beyond `far` are only bounded below (the box's): enough for a step's profile"""
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        shape = u.shape
        P = np.stack([u.ravel(), v.ravel()], -1)
        out = np.hypot(np.maximum(np.maximum(self.lo[0] - P[:, 0], P[:, 0] - self.hi[0]), 0),
                       np.maximum(np.maximum(self.lo[1] - P[:, 1], P[:, 1] - self.hi[1]), 0))
        near = np.nonzero(out < far)[0]
        for c in np.array_split(near, max(1, len(near) // 20000 + 1)):
            if not len(c):
                continue
            X = P[c][:, None, :]
            e = (self.q - self.p)[None]
            w = X - self.p[None]
            t = np.clip((w * e).sum(-1) / np.maximum((e * e).sum(-1), 1e-18), 0, 1)
            d = np.sqrt(((w - e * t[..., None]) ** 2).sum(-1)).min(1)
            y0, y1 = self.p[None, :, 1], self.q[None, :, 1]
            cross = (y0 > X[..., 1]) != (y1 > X[..., 1])
            with np.errstate(divide='ignore', invalid='ignore'):
                xi = self.p[None, :, 0] + (X[..., 1] - y0) / (y1 - y0) * (self.q - self.p)[None, :, 0]
            inside = (cross & (X[..., 0] < xi)).sum(1) % 2 == 1
            out[c] = np.where(inside, -d, d)
        return out.reshape(shape)


def inside(poly, P):
    """which of the points P (N × 2) lie inside the closed polygon"""
    poly = np.asarray(poly, float)
    a, b = poly, np.roll(poly, -1, 0)
    out = np.zeros(len(P), bool)
    for c in np.array_split(np.arange(len(P)), max(1, len(P) // 20000 + 1)):
        X = P[c][:, None, :]
        cross = (a[None, :, 1] > X[..., 1]) != (b[None, :, 1] > X[..., 1])
        with np.errstate(divide='ignore', invalid='ignore'):
            xi = a[None, :, 0] + (X[..., 1] - a[None, :, 1]) / (b - a)[None, :, 1] * (b - a)[None, :, 0]
        out[c] = (cross & (X[..., 0] < xi)).sum(1) % 2 == 1
    return out


def to_segments(P, A, B, chunk=20000):
    """distance of the points P (N × d) to the nearest of the segments A[i]–B[i]"""
    out = np.full(len(P), np.inf)
    if not len(A):
        return out
    E = B - A
    ee = np.maximum((E * E).sum(-1), 1e-18)
    n = max(1, int(len(P) * len(A) / (chunk * 100)) + 1)
    for c in np.array_split(np.arange(len(P)), n):
        W = P[c][:, None, :] - A[None]
        t = np.clip((W * E[None]).sum(-1) / ee[None], 0, 1)
        out[c] = np.sqrt(((W - E[None] * t[..., None]) ** 2).sum(-1)).min(1)
    return out


# ---------------------------------------------------------------------------------------------------- the body

AXES = {'x': 0, 'y': 1, 'z': 2}


class Body:
    """the zero set of F(x, y, z) (negative inside; symmetric: it is asked with |x|)"""

    def __init__(self, f):
        self.f = f

    def __call__(self, P):
        P = np.asarray(P, float)
        return self.f(np.abs(P[..., 0]), P[..., 1], P[..., 2])

    def normal(self, P, h=2e-4):
        P = np.asarray(P, float)
        G = np.empty_like(P)
        for k in range(3):
            e = np.zeros(3)
            e[k] = h
            G[..., k] = self(P + e) - self(P - e)
        return G / np.maximum(np.linalg.norm(G, axis=-1, keepdims=True), 1e-15)

    def shoot(self, O, D, t0=0.0, t1=3.0, steps=48, iters=22, last=False):
        """
        The surface along the rays O + t·D: the first crossing met from t0 (or the last before t1). Returns points,
        NaN where there is none. Bracketing by even steps, then the Illinois method.
        """
        O, D = np.broadcast_arrays(np.asarray(O, float), np.asarray(D, float))
        shape = O.shape
        O, D = O.reshape(-1, 3), D.reshape(-1, 3)
        n = len(O)
        ts = np.linspace(t0, t1, steps + 1)
        lo, hi = np.full(n, np.nan), np.full(n, np.nan)
        flo, fhi = np.zeros(n), np.zeros(n)
        prev = self(O + D * ts[0])
        open_ = np.ones(n, bool)
        for a, b in zip(ts[:-1], ts[1:]):
            cur = np.full(n, np.nan)
            idx = np.nonzero(open_)[0]
            if not len(idx):
                break
            cur[idx] = self(O[idx] + D[idx] * b)
            hit = open_ & ((prev < 0) != (cur < 0))
            lo[hit], hi[hit], flo[hit], fhi[hit] = a, b, prev[hit], cur[hit]
            if not last:
                open_ &= ~hit
            prev = cur
        ok = np.nonzero(~np.isnan(lo))[0]
        a, b, fa, fb = lo[ok], hi[ok], flo[ok].copy(), fhi[ok].copy()
        side = np.zeros(len(ok))
        for _ in range(iters):
            den = fb - fa
            c = np.where(np.abs(den) > 1e-15, (a * fb - b * fa) / np.where(np.abs(den) > 1e-15, den, 1), (a + b) / 2)
            fc = self(O[ok] + D[ok] * c[:, None])
            left = (fc < 0) == (fa < 0)
            # keep the bracket, halve the stale end's value
            fb = np.where(left, np.where(side == 1, fb / 2, fb), fc)
            fa = np.where(left, fc, np.where(side == -1, fa / 2, fa))
            b = np.where(left, b, c)
            a = np.where(left, c, a)
            side = np.where(left, 1, -1)
        t = np.full(n, np.nan)
        t[ok] = np.where(np.abs(fa) < np.abs(fb), a, b)
        return (O + D * t[:, None]).reshape(shape)

    def seen(self, u, v, axis, side=1, far=2.6, near=0.0, steps=60):
        """
        The surface seen along an axis from outside: axis 'x' takes (z, y), 'y' takes (x, z), 'z' takes (x, y);
        side 1 looks from the axis' positive end. The search ends at the coordinate `near`.
        """
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        k = AXES[axis]
        P = np.zeros(u.shape + (3,))
        if axis == 'x':
            P[..., 2], P[..., 1] = u, v
        elif axis == 'y':
            P[..., 0], P[..., 2] = u, v
        else:
            P[..., 0], P[..., 1] = u, v
        P[..., k] = far * side
        D = np.zeros(3)
        D[k] = -side
        return self.shoot(P, D, 0.0, abs(far * side - near), steps)


def level(body, y, centre, a0, a1, n=120, reach=1.6):
    """
    The line at a height on the body, going round a corner: rays in the level plane from `centre` (x, z), the bearing
    (degrees, 0 = +z, 90 = +x, the car's left) from a0 to a1; y a number or a function of the share of the way 0 … 1
    """
    u = np.linspace(0, 1, n)
    a = np.radians(a0 + (a1 - a0) * u)
    h = y(u) if callable(y) else np.full(n, float(y))
    O = np.stack([np.full(n, centre[0]), h, np.full(n, centre[1])], 1)
    return body.shoot(O, np.stack([np.sin(a), np.zeros(n), np.cos(a)], 1), 0.0, reach, 64)


# ---------------------------------------------------------------------------------------------------- charts

class Around:
    """
    A chart round an axis parallel to z through (x0, y0): (z, angle · scale) ↔ the ray across the car. The angle runs
    from the car's left (0) upwards.
    """

    def __init__(self, x0, y0, scale=0.8, reach=1.6):
        self.c, self.k, self.reach = np.array([x0, y0]), scale, reach

    def uv(self, P):
        P = np.asarray(P, float)
        return np.stack([P[..., 2], np.arctan2(P[..., 1] - self.c[1], P[..., 0] - self.c[0]) * self.k], -1)

    def rays(self, Q):
        a = Q[..., 1] / self.k
        O = np.stack([np.full(a.shape, self.c[0]), np.full(a.shape, self.c[1]), Q[..., 0]], -1)
        return O, np.stack([np.cos(a), np.sin(a), np.zeros(a.shape)], -1)


class Across:
    """a chart round an axis parallel to x through (y0, z0): (x, angle · scale); the angle runs from +z upwards"""

    def __init__(self, y0, z0, scale=0.6, reach=1.6):
        self.c, self.k, self.reach = np.array([y0, z0]), scale, reach

    def uv(self, P):
        P = np.asarray(P, float)
        return np.stack([P[..., 0], np.arctan2(P[..., 1] - self.c[0], P[..., 2] - self.c[1]) * self.k], -1)

    def rays(self, Q):
        a = Q[..., 1] / self.k
        O = np.stack([Q[..., 0], np.full(a.shape, self.c[0]), np.full(a.shape, self.c[1])], -1)
        return O, np.stack([np.zeros(a.shape), np.sin(a), np.cos(a)], -1)


class Globe:
    """a chart round a point: (bearing from `face` · scale, elevation · scale). face 1 = +z, −1 = −z"""

    def __init__(self, c, face=1, scale=0.8, reach=2.0):
        self.c, self.face, self.k, self.reach = np.array(c, float), face, scale, reach

    def uv(self, P):
        d = np.asarray(P, float) - self.c
        return np.stack([np.arctan2(d[..., 0], d[..., 2] * self.face) * self.k,
                         np.arctan2(d[..., 1], np.hypot(d[..., 0], d[..., 2])) * self.k], -1)

    def rays(self, Q):
        a, e = Q[..., 0] / self.k, Q[..., 1] / self.k
        D = np.stack([np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e) * self.face], -1)
        return np.broadcast_to(self.c, D.shape), D


class Flat:
    """a chart along an axis: 'x' takes (z, y), 'y' (x, z), 'z' (x, y); seen from `side`, starting at `far`"""

    def __init__(self, axis, side=1, far=2.8, reach=2.8):
        self.axis, self.side, self.far, self.reach = axis, side, far, reach

    def uv(self, P):
        P = np.asarray(P, float)
        return np.stack({'x': (P[..., 2], P[..., 1]), 'y': (P[..., 0], P[..., 2]), 'z': (P[..., 0], P[..., 1])}[self.axis], -1)

    def rays(self, Q):
        O = np.zeros(Q.shape[:-1] + (3,))
        D = np.zeros(3)
        D[AXES[self.axis]] = -self.side
        i, j = {'x': (2, 1), 'y': (0, 2), 'z': (0, 1)}[self.axis]
        O[..., i], O[..., j] = Q[..., 0], Q[..., 1]
        O[..., AXES[self.axis]] = self.far * self.side
        return O, np.broadcast_to(D, O.shape)


class Squeezed:
    """a chart whose coordinates are pressed together: triangles laid out in it come out longer along the pressed one"""

    def __init__(self, chart, a=1.0, b=1.0):
        self.chart, self.k, self.reach = chart, np.array([a, b], float), chart.reach

    def uv(self, P):
        return self.chart.uv(P) * self.k

    def rays(self, Q):
        return self.chart.rays(np.asarray(Q, float) / self.k)


def mirrored(P):
    """the points of the car's other side"""
    Q = np.array(P, float)
    Q[..., 0] *= -1
    return Q

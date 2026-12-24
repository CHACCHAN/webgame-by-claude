"""
The shape of an ordinary vehicle, from numbers (numpy only: Blender builds the mesh from it, the painter its textures).

Frame: the game's (metres, +x left, +y up, +z ahead, the ground at y = 0, the middle of the length at z = 0).

A body is what two surfaces leave between them: the *outline* seen from the side (a rounded polyline from under the
front bumper over the bonnet, the windscreen and the roof down to the rear bumper, which bows inwards towards the
sides), and the *side* (half the width by place and height). Where they meet the edge is rounded. So every point of the
body belongs to one of two charts, and lamps, windows and joints are drawn in them as on a dimension drawing:
  over: (x, s), s = m along the outline from the front to the back;
  side: (z, y).
The line between the two (`seam`, 45 degrees round the edge) runs along the bonnet's edges, the windscreen pillars, the
roof rails and down the rear corners.
"""
import numpy as np


def _smooth(a, n, ends=True):
    """two passes of a running mean over n samples; the ends stay"""
    if n < 2:
        return a
    n = int(n) | 1
    k = np.ones(n) / n
    for _ in range(2):
        pad = np.concatenate([2 * a[:1] - a[1:n // 2 + 1][::-1], a, 2 * a[-1:] - a[-n // 2:-1][::-1]]) if ends else np.pad(a, [(n // 2, n // 2)] + [(0, 0)] * (a.ndim - 1), 'edge')
        a = np.stack([np.convolve(pad[:, i], k, 'valid') for i in range(a.shape[1])], 1) if a.ndim > 1 else np.convolve(pad, k, 'valid')
    return a


class Curve:
    """
    A polyline [(a, b, radius)] with rounded corners, walked by its length s. A radius too large for its corner takes
    what the two sides have (99 = a smooth curve through the middles of the sides).
    """

    def __init__(self, pts, soft=0.02, step=0.004):
        P = np.array([p[:2] for p in pts], float)
        R = np.array([p[2] if len(p) > 2 else 0.0 for p in pts], float)
        n = len(P)
        out, tags = [P[:1]], [np.zeros(1)]
        for i in range(1, n - 1):
            a, b = P[i - 1] - P[i], P[i + 1] - P[i]
            la, lb = np.hypot(*a), np.hypot(*b)
            a, b = a / la, b / lb
            half = 0.5 * (np.pi - np.arccos(np.clip(a @ b, -1, 1)))      # half the angle it turns by
            t = min(R[i] * np.tan(half), (0.5 if i > 1 else 0.98) * la, (0.5 if i < n - 2 else 0.98) * lb)
            if t < 1e-5 or half < 1e-4:
                out.append(P[i:i + 1]), tags.append(np.array([float(i)]))
                continue
            p0, p1, w = P[i] + a * t, P[i] + b * t, np.cos(half)
            u = np.linspace(0, 1, 33)[:, None]
            q = ((1 - u) ** 2 * p0 + 2 * u * (1 - u) * w * P[i] + u ** 2 * p1) / ((1 - u) ** 2 + 2 * u * (1 - u) * w + u ** 2)
            out.append(q), tags.append(np.linspace(i - 0.4, i + 0.4, 33))
        out.append(P[-1:]), tags.append(np.array([n - 1.0]))
        q, tag = np.concatenate(out), np.concatenate(tags)
        s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))])
        m = max(8, int(round(s[-1] / step)))
        g = np.linspace(0, s[-1], m + 1)
        p = _smooth(np.stack([np.interp(g, s, q[:, k]) for k in (0, 1)], 1), round(soft / step))
        self.p, self.s = p, np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
        # where along it each corner lies
        self.mark = np.interp(np.interp(np.arange(n), tag, s), g, self.s)
        self.length = self.s[-1]
        t = np.gradient(p, self.s, axis=0)
        self.t = t / np.hypot(*t.T)[:, None]

    def at(self, s):
        s = np.asarray(s, float)
        return np.interp(s, self.s, self.p[:, 0]), np.interp(s, self.s, self.p[:, 1])

    def out(self, s):
        """the direction out of the body there (a, b)"""
        s = np.asarray(s, float)
        ta, tb = np.interp(s, self.s, self.t[:, 0]), np.interp(s, self.s, self.t[:, 1])
        m = np.hypot(ta, tb)
        return tb / m, -ta / m


class Profile:
    """a value by a place, given as a rounded polyline [(place, value, radius)] whose places grow"""

    def __init__(self, pts, soft=0.02):
        if len(pts) == 1:
            pts = [(-9, pts[0][1]), (9, pts[0][1])]
        c = Curve(pts, soft)
        self.a, self.b = np.maximum.accumulate(c.p[:, 0]), c.p[:, 1]

    def __call__(self, a):
        return np.interp(a, self.a, self.b)


def smax(a, b, r):
    """the larger of two distances, rounded with the radius r where both are near"""
    u, v = np.maximum(a + r, 0), np.maximum(b + r, 0)
    return np.where((u > 0) & (v > 0), np.hypot(u, v) - r, np.maximum(a, b))


class Body:
    """
    outline: [(z, y, radius, bow, edge)]: the corners seen from the side; bow = m the outline draws in towards the
    side there, edge = the radius of the rounded edge between it and the side.
    plan: Profile(z) → half the width at its widest; sect: Profile(y) → how much narrower it is at a height;
    rise: Profile(z) → how much higher the section lies there (a waist line that climbs).
    flares: [(z, y, r, by, wide)]: a wheel arch that stands out by `by` round its edge, over `wide` m.
    """

    def __init__(self, outline, plan, sect, rise=None, flares=()):
        self.c = Curve(outline)
        marks = self.c.mark
        g = np.linspace(0, self.c.length, 400)
        self._g = g
        self._bow = _smooth(np.interp(g, marks, [p[3] for p in outline]), 9, False)
        self._edge = _smooth(np.interp(g, marks, [p[4] for p in outline]), 9, False)
        self.plan, self.sect, self.rise, self.flares = plan, sect, rise or (lambda z: 0.0 * np.asarray(z, float)), flares
        self.length = self.c.length

    def bow(self, s):
        return np.interp(s, self._g, self._bow)

    def edge(self, s):
        return np.interp(s, self._g, self._edge)

    def half(self, z, y):
        """half the width at a place and height"""
        w = self.plan(z) - self.sect(y - self.rise(z))
        for (cz, cy, r, by, wide) in self.flares:
            d = np.hypot(z - cz, np.maximum(y - cy, -9)) - r
            k = np.clip(1 - np.maximum(d, 0) / wide, 0, 1)
            w = w + by * k * k * (3 - 2 * k)
        return w

    def over(self, x, s):
        """(x, s) → the points (…, 3)"""
        x, s = np.broadcast_arrays(np.abs(np.asarray(x, float)), np.asarray(s, float))
        pz, py = self.c.at(s)
        nz, ny = self.c.out(s)
        bow, r = self.bow(s), self.edge(s)
        lo, hi = np.zeros_like(x) - 0.002, np.zeros_like(x) + 0.7
        for _ in range(34):
            t = 0.5 * (lo + hi)
            h = self.half(pz - nz * t, py - ny * t)
            f = smax(x - h, bow * (x / h) ** 2 - t, r)
            lo, hi = np.where(f > 0, t, lo), np.where(f > 0, hi, t)
        t = 0.5 * (lo + hi)
        return np.stack([x, py - ny * t, pz - nz * t], -1)

    def near(self, z, y):
        """the outline's nearest place to (z, y), and how deep inside it that lies"""
        z, y = np.atleast_1d(np.asarray(z, float)), np.atleast_1d(np.asarray(y, float))
        q, S, best, deep = self.c.p, self.c.s, np.empty(z.size), np.empty(z.size)
        d, l2 = np.diff(q, axis=0), np.sum(np.diff(q, axis=0) ** 2, 1)
        for i in range(0, z.size, 2000):
            p = np.stack([z.ravel()[i:i + 2000], y.ravel()[i:i + 2000]], 1)
            k = np.argmin((q[None, :, 0] - p[:, :1]) ** 2 + (q[None, :, 1] - p[:, 1:]) ** 2, 1)
            # (between the points of the curve too, or the surface would have steps)
            t0 = [np.clip(np.sum((p - q[j]) * d[j], 1) / l2[j], 0, 1) for j in (np.maximum(k - 1, 0), np.minimum(k, len(d) - 1))]
            f0 = [q[j] + d[j] * t[:, None] for j, t in zip((np.maximum(k - 1, 0), np.minimum(k, len(d) - 1)), t0)]
            one = np.sum((p - f0[0]) ** 2, 1) < np.sum((p - f0[1]) ** 2, 1)
            j, t = np.where(one, np.maximum(k - 1, 0), np.minimum(k, len(d) - 1)), np.where(one, t0[0], t0[1])
            s = S[j] + (S[j + 1] - S[j]) * t
            nz, ny = self.c.out(s)
            f = q[j] + d[j] * t[:, None]
            best[i:i + 2000], deep[i:i + 2000] = s, (f[:, 0] - p[:, 0]) * nz + (f[:, 1] - p[:, 1]) * ny
        return best.reshape(z.shape), deep.reshape(z.shape)

    def side(self, z, y):
        """(z, y) → the points (…, 3) on the left side"""
        z, y = np.broadcast_arrays(np.asarray(z, float), np.asarray(y, float))
        s, t = self.near(z, y)
        h, bow, r = self.half(z, y), self.bow(s), self.edge(s)
        lo, hi = np.zeros_like(h), h + 0.01
        for _ in range(30):
            x = 0.5 * (lo + hi)
            f = smax(x - h, bow * (x / h) ** 2 - t, r)
            lo, hi = np.where(f > 0, lo, x), np.where(f > 0, x, hi)
        return np.stack([0.5 * (lo + hi), y, z], -1)

    def seam(self, s, turn=45.0):
        """the edge between the two charts: `turn` degrees round it (0 = where the side begins, 90 = where the outline's own surface does)"""
        s = np.asarray(s, float)
        pz, py = self.c.at(s)
        nz, ny = self.c.out(s)
        bow, r, a = self.bow(s), self.edge(s), np.radians(turn)
        t = bow.copy()
        for _ in range(12):
            h = self.half(pz - nz * t, py - ny * t)
            x = h - r + r * np.cos(a)
            t = bow * (x / h) ** 2 + r - r * np.sin(a)
        return np.stack([x, py - ny * t, pz - nz * t], -1)

    def normal(self, chart, a, b, e=0.0015):
        """the direction out of the surface at places of a chart (its left half)"""
        a, b = np.asarray(a, float), np.asarray(b, float)
        if chart == 'over':
            lo, hi = np.maximum(b - e, 0), np.minimum(b + e, self.length)
            u, v = self.over(np.abs(a) + e, b) - self.over(np.maximum(np.abs(a) - e, 0), b), self.over(a, hi) - self.over(a, lo)
            n = np.cross(u, v)
        else:
            u, v = self.side(a + e, b) - self.side(a - e, b), self.side(a, b + e) - self.side(a, b - e)
            n = np.cross(v, u)
        n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-12)
        return n

    # ---- from a drawing's places to a chart's
    def s_at(self, x, y, end):
        """the s of the outline's chart at which the body has the height y at x (`end`: 'front' = below the roof's middle on the front side, 'rear')"""
        top = self.s_top
        lo, hi = (0.0, top) if end == 'front' else (top, self.length)
        x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float))
        a, b = np.full(x.shape, lo), np.full(x.shape, hi)
        for _ in range(26):
            m = 0.5 * (a + b)
            up = self.over(x, m)[..., 1] < y
            up = up if end == 'front' else ~up
            a, b = np.where(up, m, a), np.where(up, b, m)
        return 0.5 * (a + b)

    def seam_at(self, y, end):
        """the same on the edge"""
        lo, hi = (0.0, self.s_top) if end == 'front' else (self.s_top, self.length)
        for _ in range(26):
            m = 0.5 * (lo + hi)
            up = self.seam(np.array([m]))[0, 1] < y
            up = up if end == 'front' else not up
            lo, hi = (m, hi) if up else (lo, m)
        return 0.5 * (lo + hi)

    @property
    def s_top(self):
        return self.c.s[int(np.argmax(self.c.p[:, 1]))]

    def stations(self, turn=9.0, most=0.32, extra=()):
        """places along the outline: where it bends every `turn` degrees, else every `most` m; and `extra` ones"""
        ang = np.unwrap(np.arctan2(self.c.t[:, 1], self.c.t[:, 0]))
        cost = np.concatenate([[0], np.cumsum(np.maximum(np.abs(np.diff(ang)) / np.radians(turn), np.diff(self.c.s) / most))])
        n = int(np.ceil(cost[-1]))
        s = np.interp(np.linspace(0, cost[-1], n + 1), cost, self.c.s)
        extra = np.array(sorted(extra), float)
        if len(extra):
            s = np.array([v for v in s if np.min(np.abs(extra - v)) > 0.018 or v in (s[0], s[-1])])
        return np.unique(np.round(np.concatenate([s, extra]), 6))


# ---------------------------------------------------------------------------------------------------- flat figures

def round_poly(pts, n=5):
    """a closed polygon [(a, b, radius)] with rounded corners"""
    P = np.array([p[:2] for p in pts], float)
    out, m = [], len(P)
    for i in range(m):
        r = pts[i][2] if len(pts[i]) > 2 else 0.0
        a, b = P[i - 1] - P[i], P[(i + 1) % m] - P[i]
        la, lb = np.hypot(*a), np.hypot(*b)
        a, b = a / la, b / lb
        half = 0.5 * (np.pi - np.arccos(np.clip(a @ b, -1, 1)))
        t = min(r * np.tan(half), 0.49 * la, 0.49 * lb)
        if t < 1e-5 or half < 0.02:
            out.append(P[i])
            continue
        w = np.cos(half)
        k = max(2, int(np.ceil(n * half / (np.pi / 4))))
        for u in np.linspace(0, 1, k + 1):
            out.append(((1 - u) ** 2 * (P[i] + a * t) + 2 * u * (1 - u) * w * P[i] + u * u * (P[i] + b * t)) / ((1 - u) ** 2 + 2 * u * (1 - u) * w + u * u))
    return np.array(out)


def inside(poly, pts):
    """which of the points lie in a polygon"""
    poly, pts = np.asarray(poly, float), np.asarray(pts, float)
    a, b = poly, np.roll(poly, -1, 0)
    x, y = pts[:, 0][:, None], pts[:, 1][:, None]
    cut = ((a[None, :, 1] > y) != (b[None, :, 1] > y)) & (x < (b[None, :, 0] - a[None, :, 0]) * (y - a[None, :, 1]) / np.where(b[None, :, 1] == a[None, :, 1], 1e-12, b[None, :, 1] - a[None, :, 1]) + a[None, :, 0])
    return np.count_nonzero(cut, 1) % 2 == 1


def untangle(p):
    """an open polyline without the loops an inward offset makes round tight corners"""
    p = [np.asarray(q, float) for q in p]
    i = 0
    while i < len(p) - 3:
        for j in range(min(len(p) - 2, i + 40), i + 1, -1):
            a, b, c, d = p[i], p[i + 1], p[j], p[j + 1]
            r, q = b - a, d - c
            den = r[0] * q[1] - r[1] * q[0]
            if abs(den) < 1e-14:
                continue
            t, u = ((c - a)[0] * q[1] - (c - a)[1] * q[0]) / den, ((c - a)[0] * r[1] - (c - a)[1] * r[0]) / den
            if 0 <= t <= 1 and 0 <= u <= 1:
                p[i + 1:j + 1] = [a + r * t]
                break
        i += 1
    return np.array(p)


def dense(poly, step, closed=True):
    """the polygon with points at least every `step` along its sides"""
    poly = np.asarray(poly, float)
    out = []
    for i in range(len(poly) if closed else len(poly) - 1):
        a, b = poly[i], poly[(i + 1) % len(poly)]
        n = max(1, int(np.ceil(np.hypot(*(b - a)) / step - 1e-6)))
        out += [a + (b - a) * k / n for k in range(n)]
    return np.array(out if closed else out + [poly[-1]])


def clip(poly, axis, at, keep):
    """what of a polygon lies on one side of a line across an axis (keep: +1 above, -1 below)"""
    out = []
    for i in range(len(poly)):
        a, b = np.asarray(poly[i], float), np.asarray(poly[(i + 1) % len(poly)], float)
        ia, ib = (a[axis] - at) * keep >= 0, (b[axis] - at) * keep >= 0
        if ia:
            out.append(a)
        if ia != ib:
            out.append(a + (b - a) * (at - a[axis]) / (b[axis] - a[axis]))
    return np.array(out)


# ---------------------------------------------------------------------------------------- regions, sheets, a design

class Sheet:
    """
    A rectangle of the vehicle's texture (px) with the metres that lie in it: a from its left to its right edge, b from
    its bottom to its top. Each a pair of ends, or knots [(metres, share of the rectangle)] where some places get more
    texels than others. turned: a chart's second number runs from left to right, its first upwards (the long 'over').
    """

    def __init__(self, x, y, w, h, a, b, turned=False):
        self.x, self.y, self.w, self.h, self.turned = x, y, w, h, turned
        self.a, self.b = [np.array(k if np.ndim(k) == 2 else [(k[0], 0), (k[1], 1)], float) for k in (a, b)]

    @staticmethod
    def _to(k, v):
        # (knots may run downwards)
        k = k if k[0, 0] < k[-1, 0] else k[::-1]
        v = np.asarray(v, float)
        lo, hi = (k[1, 1] - k[0, 1]) / (k[1, 0] - k[0, 0]), (k[-1, 1] - k[-2, 1]) / (k[-1, 0] - k[-2, 0])
        return np.interp(v, k[:, 0], k[:, 1]) + np.minimum(v - k[0, 0], 0) * lo + np.maximum(v - k[-1, 0], 0) * hi

    def px(self, a, b):
        """metres → px from the texture's upper left corner"""
        a, b = (b, a) if self.turned else (a, b)
        return self.x + self.w * self._to(self.a, a), self.y + self.h * (1 - self._to(self.b, b))

    def at(self, px, py):
        """… and back"""
        u, v = (np.asarray(px, float) - self.x) / self.w, 1 - (np.asarray(py, float) - self.y) / self.h
        a, b = np.interp(u, self.a[:, 1], self.a[:, 0]), np.interp(v, self.b[:, 1], self.b[:, 0])
        return (b, a) if self.turned else (a, b)


class Region:
    """
    A part of a chart with a finish of its own ('paint', 'gloss', 'matte', 'lamp'), and how it shines (`SHINE`). own: (sheet,
    f(a, b, side) → its a, b): it takes its picture from another sheet, as lettering does, which must not be mirrored on the
    right (side -1) and may differ from one vehicle to the next.
    """

    def __init__(self, name, chart, poly, finish, shine=None, own=None):
        self.name, self.chart, self.poly, self.finish, self.shine, self.own = name, chart, np.asarray(poly, float), finish, shine, own


# What a corner's colour says (the vehicles' textures hold the colours): paint, gloss, matte: 1, then how much the glowing
# part of the texture there (1 - its alpha) shines by night and always; lamps: how much of it burns with the position
# lamp, with the brake only, with the indicator. FOLD: paint inside a wheel arch's edge, where little light gets (the game's
# street lamps throw no shadow in there).
PLAIN, NIGHT, ALWAYS, FOLD = (1, 0, 0), (1, 1, 0), (1, 0, 1), (0.25, 0, 0)
STEADY, BRAKE, BLINK, UNLIT = (1, 0, 0), (0, 1, 0), (0, 0, 1), (0, 0, 0)


class Design:
    """a vehicle in numbers, for the mesh and for the painter alike"""

    def __init__(self, ident, body, size, sheets, sill=0.2, arches=(), split=False):
        """arches: [(z, y, r)] cut out of the side; split: left and right have sheets of their own ('left', 'right')"""
        self.id, self.body, self.size, self.sheets, self.sill, self.arches, self.split = ident, body, size, sheets, sill, arches, split
        self.regions = []

    def add(self, name, chart, poly, finish, shine=None, own=None):
        self.regions.append(Region(name, chart, poly, finish, shine, own))

    def letter(self, sheet, box, chart='side', finish='paint', name=None):
        """a rectangle (a0, b0, a1, b1) of the side that shows all of a sheet, to be read on both sides"""
        a0, b0, a1, b1 = box
        am, bm, s = (a0 + a1) / 2, (b0 + b1) / 2, self.sheets[sheet]
        ka, kb = abs(s.a[-1, 0] - s.a[0, 0]) / (a1 - a0), abs(s.b[-1, 0] - s.b[0, 0]) / (b1 - b0)
        self.add(name or sheet, chart, rect(a0, b0, a1, b1), finish, None, (sheet, lambda a, b, side: ((am - a) * side * ka, (b - bm) * kb)))

    # ---- polygons on the charts, given as on a drawing: corners (a, b, radius)
    def face(self, pts, end, n=4):
        """seen from the front ('front': x, y) or the back ('rear'); it may reach over the edge to the side"""
        p, B = dense(round_poly(pts, n), 0.04), self.body
        at = np.array([B.seam_at(y, end) for y in p[:, 1]])
        edge = B.seam(at)[:, 0]
        return np.stack([p[:, 0], np.where(np.abs(p[:, 0]) >= edge - 1e-4, at, B.s_at(np.minimum(np.abs(p[:, 0]), edge), p[:, 1], end))], 1)

    def corner(self, pts, end, n=4):
        """
        What runs round a corner of the body (its left one), in (along, y): along < 0 = m inwards from the edge as seen from
        the front (the back), > 0 = m along the side. → the polygon on 'over', the one on the side. Both reach over the edge
        between them at the heights they cross it.
        """
        p, B = dense(round_poly(pts, n), 0.03), self.body
        out, sign = [], 1 if end == 'front' else -1
        for keep in (-1, 1):
            q = clip(p, 0, 0.0, keep)
            if len(q) < 3:
                out.append(None)
                continue
            on = np.where(np.abs(q[:, 0]) < 1e-9)[0]
            if len(on) == 2:
                i, j = on if on[1] == on[0] + 1 else on[::-1]
                q = np.insert(q, i + 1, [[-keep * 0.05, q[i, 1]], [-keep * 0.05, q[j, 1]]], 0)
            s = np.array([B.seam_at(y, end) for y in q[:, 1]])
            seam = B.seam(s)
            if keep < 0:
                x = seam[:, 0] + q[:, 0]
                out.append(np.stack([x, np.where(q[:, 0] > -1e-6, s, B.s_at(np.minimum(x, seam[:, 0]), q[:, 1], end))], 1))
            else:
                out.append(np.stack([seam[:, 2] - q[:, 0] * sign, q[:, 1]], 1))
        return out

    def add_corner(self, name, pts, end, finish, shine=None, chart='side'):
        """the same as regions, left and right"""
        o, s = self.corner(pts, end)
        if o is not None:
            self.add(name, 'over', o, finish, shine), self.add(name, 'over', o * [-1, 1], finish, shine)
        if s is not None:
            self.add(name, chart, s, finish, shine)
        return o, s

    def outline_of(self, name, chart=None):
        return [r.poly for r in self.regions if r.name == name and (chart in (None, r.chart) or (r.chart == 'side' and chart in ('left', 'right')))]


def disc(x, y, r, n=24, ry=None):
    t = np.linspace(0, 2 * np.pi, n + 1)[:-1]
    return np.stack([x + r * np.cos(t), y + (ry or r) * np.sin(t)], 1)


def rect(x0, y0, x1, y1, r=0.0, n=3):
    return round_poly([(x0, y0, r), (x1, y0, r), (x1, y1, r), (x0, y1, r)], n)


def bend(pts, r=99.0, step=0.03):
    """an open line through soft corners"""
    c = Curve([(*p[:2], p[2] if len(p) > 2 else r) for p in pts], soft=0.0)
    n = max(2, int(np.ceil(c.length / step)))
    return np.stack(c.at(np.linspace(0, c.length, n + 1)), 1)


def shares(knots):
    """[(metres, texels a metre up to the next one), …, (metres, None)] → a sheet's knots"""
    at = np.concatenate([[0], np.cumsum([(b[0] - a[0]) * a[1] for a, b in zip(knots[:-1], knots[1:])])])
    return [(k[0], v / at[-1]) for k, v in zip(knots, at)]


def cabin_frame(side, half, floor, roof, z0, z1, **_):
    """what a picture of a cabin's inside shows (`traffic_scenes.Cabin`): (left edge, lower edge, right edge, upper edge)"""
    h, z, l, w = roof - floor + 0.10, (z0 + z1) / 2, (z1 - z0) / 2 + 0.1, half + 0.08
    y0, y1 = (floor + roof - h) / 2, (floor + roof + h) / 2
    return {'left': (z + l, y0, z - l, y1), 'right': (z - l, y0, z + l, y1), 'front': (-w, y0, w, y1), 'rear': (w, y0, -w, y1)}[side]

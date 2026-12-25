"""
Building blocks for the small loose things of Shinjuku's streets (`things.py` puts them together).

Everything is made of plain triangles that carry what the game's one shader needs (`frontend/src/game/city/things/`):
a place, a normal, a spot in the shared picture (`atlas.json`, painted by `frontend/tools/city/things-atlas.cjs`), how
much of the sky reaches it, and flags (below). No modifiers, no textures of a thing's own: a part is a function that
draws itself at a level of detail (0 near, 1 from a few metres on, 2 afar) out of tubes, turned shapes, boxes, sheets.

Frame: the game's: metres, +x to the thing's left, +y up, +z ahead (whoever looks ahead has +x on the left hand);
written to Blender as (x, -z, y), so that the glTF exporter with export_yup gives the game's axes back.
"""
import json
import math
import os

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
FRONTEND = os.path.normpath(os.path.join(HERE, '..', '..', '..', 'frontend'))
SIZE = 2048
with open(os.path.join(FRONTEND, 'src', 'game', 'city', 'things', 'atlas.json')) as f:
    CELLS = json.load(f)

# what a triangle is told apart by (the page's `shapes.ts` reads the same numbers)
TINT = 1      # takes on the thing's own colour, by the weight in the picture's alpha
CUT = 2       # the picture's alpha says what is there
SHIFT = 4     # its picture is another cell of the same size, by the thing's look
LIT = 8       # shines by itself when the lamps are on
CLOTH = 16    # moves in the wind, by its `loose` weight
LEAF = 32     # lit through
RETRO = 64    # throws headlights back
BOLT = 128    # stays where it is when the rest is bent over

UP = np.array([0.0, 1.0, 0.0])


def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def smooth(a, b, v):
    t = np.clip((np.asarray(v, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def turn(ax=0.0, ay=0.0, az=0.0):
    """a rotation: about x, then about y, then about z"""
    cx, sx, cy, sy, cz, sz = math.cos(ax), math.sin(ax), math.cos(ay), math.sin(ay), math.cos(az), math.sin(az)
    X = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Z @ Y @ X


def bezier(*ctrl, n=12):
    """a curve through nothing but its ends, n + 1 places"""
    c = np.asarray(ctrl, float)
    t = np.linspace(0, 1, n + 1)[:, None]
    d = len(c) - 1
    return sum(math.comb(d, k) * (1 - t) ** (d - k) * t ** k * c[k] for k in range(d + 1))


def spline(pts, n):
    """a smooth line through all the places given (Catmull-Rom), n + 1 of them, evenly spaced"""
    p = np.asarray(pts, float)
    q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    fine = []
    for i in range(1, len(q) - 2):
        a, b, c, d = q[i - 1], q[i], q[i + 1], q[i + 2]
        for t in np.linspace(0, 1, 24, endpoint=False):
            fine.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    fine = np.array(fine + [p[-1]])
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(fine, axis=0), axis=1))])
    at = np.linspace(0, s[-1], n + 1)
    return np.stack([np.interp(at, s, fine[:, k]) for k in range(3)], axis=1)


def arc(centre, r, a0, a1, n, x=0.0):
    """places on a circle about `centre` in the plane of y and z: 0° = ahead, 90° = up"""
    a = np.radians(np.linspace(a0, a1, n + 1))
    return np.stack([np.full(n + 1, centre[0] + x), centre[1] + r * np.sin(a), centre[2] + r * np.cos(a)], axis=1)


class Geo:
    """triangles: per corner a place, a normal, a spot in the picture, how loose, how open; per triangle its flags"""

    def __init__(self):
        self.P, self.N, self.U, self.W, self.A, self.F = [], [], [], [], [], []
        self.stack = [(np.eye(3), np.zeros(3))]
        #: how open the next shapes are, on top of what the rays find (a plant's leaves shade each other)
        self.open = 1.0

    # ---- where the next shapes go
    def at(self, pos=(0, 0, 0), rot=None, size=1.0):
        """`with g.at((x, y, z), turn(…)):` what is drawn inside is moved there"""
        return _Place(self, pos, rot, size)

    def tris(self, P, N, U, flags=0, loose=None, open_=None, two=False):
        """P, N: (n, 3, 3), U: (n, 3, 2) in the picture (0 … 1, v downwards). `two`: seen from both sides"""
        P, N, U = np.asarray(P, float).reshape(-1, 3, 3), np.asarray(N, float).reshape(-1, 3, 3), np.asarray(U, float).reshape(-1, 3, 2)
        n = len(P)
        if not n:
            return
        each = lambda v, plain: np.broadcast_to(np.asarray(plain if v is None else v, float), (n, 3))
        W, A = each(loose, 0.0), each(open_, 1.0) * self.open
        M, t = self.stack[-1]
        keep = np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1) > 1e-10
        P, N, U, W, A = P[keep], N[keep], U[keep], W[keep], A[keep]
        Q, R = P @ M.T + t, unit(N @ np.linalg.inv(M))
        mirrored = np.linalg.det(M) < 0
        for flip in ([False, True] if two else [False]):
            o = [0, 2, 1] if flip != mirrored else [0, 1, 2]
            self.P.append(Q[:, o])
            self.N.append(R[:, o] * (1 if (not flip or flags & LEAF) else -1))
            self.U.append(U[:, o]), self.W.append(W[:, o]), self.A.append(A[:, o])
            self.F.append(np.full(len(Q), flags))

    def arrays(self):
        c = lambda a, *s: np.concatenate(a) if a else np.zeros((0, *s))
        return c(self.P, 3, 3), c(self.N, 3, 3), c(self.U, 3, 2), c(self.W, 3), c(self.A, 3), c(self.F).astype(int)

    def count(self):
        return sum(len(p) for p in self.P)

    # ---- shapes
    def grid(self, P, cell, flags=0, rect=(0, 0, 1, 1), N=None, two=False, loose=None, open_=None, uv=None):
        """a sheet of places P[j][i]: i runs with u, j down with v; seen from where i goes right and j goes down"""
        P = np.asarray(P, float)
        ny, nx = P.shape[:2]
        if N is None:
            N = sheet_normals(P)
        if uv is None:
            s, t = np.meshgrid(np.linspace(rect[0], rect[2], nx), np.linspace(rect[1], rect[3], ny))
            uv = spot(cell, s, t)
        W = np.zeros((ny, nx)) if loose is None else np.asarray(loose, float)
        O = np.ones((ny, nx)) if open_ is None else np.asarray(open_, float)
        j, i = [a.ravel() for a in np.mgrid[0:ny - 1, 0:nx - 1]]
        # (the shorter of a square's two diagonals: no folds across a bulge)
        d0, d1 = np.linalg.norm(P[j, i] - P[j + 1, i + 1], axis=1), np.linalg.norm(P[j, i + 1] - P[j + 1, i], axis=1)
        a, b, c, d = (j, i), (j + 1, i), (j + 1, i + 1), (j, i + 1)
        for corners, use in (((a, b, c), d0 <= d1), ((a, c, d), d0 <= d1), ((a, b, d), d0 > d1), ((b, c, d), d0 > d1)):
            get = lambda X: np.stack([X[q[0][use], q[1][use]] for q in corners], axis=1)
            self.tris(get(P), get(N), get(uv), flags, get(W), get(O), two)

    def quad(self, a, b, c, d, cell, flags=0, rect=(0, 0, 1, 1), two=False, N=None, loose=None, open_=None, n=(1, 1)):
        """upper left, lower left, lower right, upper right as one sees it"""
        a, b, c, d = (np.asarray(v, float) for v in (a, b, c, d))
        s, t = np.meshgrid(np.linspace(0, 1, n[0] + 1), np.linspace(0, 1, n[1] + 1))
        s, t = s[..., None], t[..., None]
        P = (a * (1 - s) + d * s) * (1 - t) + (b * (1 - s) + c * s) * t
        flat = unit(np.cross(b - a, d - a)) if N is None else unit(N)
        self.grid(P, cell, flags, rect, np.broadcast_to(flat, P.shape), two, None if loose is None else np.broadcast_to(loose, P.shape[:2]), None if open_ is None else np.broadcast_to(open_, P.shape[:2]))

    def tube(self, pts, r, sides, cell, flags=0, caps=(True, True), flat=1.0, along=(0, 1), round_=(0, 1), up=None, open_=None):
        """a tube along a line; `r` a number or one a place, `flat`: its height against its width (`up`: which way is height)"""
        pts = np.asarray(pts, float)
        n = len(pts)
        r = np.broadcast_to(np.asarray(r, float), (n,))
        T = unit(np.gradient(pts, axis=0))
        B = np.zeros((n, 3))
        first = UP if up is None else np.asarray(up, float)
        if abs(np.dot(first, T[0])) > 0.95 and up is None:
            first = np.array([0.0, 0.0, 1.0])
        B[0] = unit(first - T[0] * np.dot(first, T[0]))
        for i in range(1, n):
            b = B[i - 1] - T[i] * np.dot(B[i - 1], T[i])
            B[i] = unit(b)
        S = np.cross(B, T)
        a = (np.arange(sides + 1) + 0.5) / sides * 2 * math.pi
        ca, sa = np.cos(a)[None, :, None], np.sin(a)[None, :, None]
        rr = r[:, None, None]
        P = pts[:, None] + rr * (ca * S[:, None] + flat * sa * B[:, None])
        N = unit(ca * S[:, None] + sa * B[:, None] / flat)
        s = np.broadcast_to(np.linspace(*along, n)[:, None], (n, sides + 1))
        t = np.broadcast_to(np.linspace(*round_, sides + 1)[None], (n, sides + 1))
        # (rows go along the tube: seen from outside with j downwards)
        self.grid(P[:, ::-1], cell, flags, N=N[:, ::-1], uv=spot(cell, s, t)[:, ::-1], open_=None if open_ is None else np.broadcast_to(np.asarray(open_, float)[:, None], (n, sides + 1)))
        for end, on in ((0, caps[0]), (n - 1, caps[1])):
            if not on or r[end] < 1e-5:
                continue
            way = -T[0] if end == 0 else T[-1]
            ring = P[end, :sides]
            self.fan(ring if end else ring[::-1], way, cell, flags)

    def fan(self, ring, normal, cell, flags=0, rect=(0.2, 0.2, 0.8, 0.8), open_=None):
        """a flat (convex) face from its outline, counter-clockwise as one sees it"""
        ring = np.asarray(ring, float)
        c = ring.mean(axis=0)
        n = unit(normal)
        s = unit(np.cross(UP if abs(n[1]) < 0.9 else np.array([0, 0, 1.0]), n))
        t = np.cross(n, s)
        q = np.stack([(ring - c) @ s, (ring - c) @ t], axis=1)
        m = np.abs(q).max() + 1e-9
        uv = spot(cell, rect[0] + (0.5 + 0.5 * q[:, 0] / m) * (rect[2] - rect[0]), rect[1] + (0.5 - 0.5 * q[:, 1] / m) * (rect[3] - rect[1]))
        k = len(ring)
        i = np.arange(1, k - 1)
        self.tris(np.stack([np.repeat(ring[:1], k - 2, 0), ring[i], ring[i + 1]], 1), np.broadcast_to(n, (k - 2, 3, 3)), np.stack([np.repeat(uv[:1], k - 2, 0), uv[i], uv[i + 1]], 1), flags, open_=open_)

    def ring(self, centre, R, r, seg, sides, cell, flags=0, a0=0.0, a1=360.0, repeat=1, flat=1.0, profile=None):
        """a tyre: a tube round the x axis (`repeat`: how often its picture goes round)"""
        a = np.radians(np.linspace(a0, a1, seg + 1))
        b = np.linspace(0, 2 * math.pi, sides + 1) + math.pi / sides if profile is None else np.asarray(profile)
        out = np.stack([np.zeros(seg + 1), np.sin(a), np.cos(a)], 1)
        n = out[:, None] * np.cos(b)[None, :, None] + np.array([1.0, 0, 0]) * np.sin(b)[None, :, None]
        P = np.asarray(centre, float) + out[:, None] * (R + r * np.cos(b))[None, :, None] + np.array([1.0, 0, 0]) * (r * flat * np.sin(b))[None, :, None]
        step = max(1, seg // repeat)
        for k in range(0, seg, step):
            m = min(step, seg - k)
            s = np.broadcast_to(np.linspace(0, m / step, m + 1)[:, None], (m + 1, len(b)))
            t = np.broadcast_to(((b - b[0]) / (2 * math.pi) + 0.5) % 1.0001, (m + 1, len(b)))
            self.grid(P[k:k + m + 1, ::-1], cell, flags, N=n[k:k + m + 1, ::-1], uv=spot(cell, s, t)[:, ::-1])

    def lathe(self, prof, seg, cell, flags=0, sharp=38, centre=(0, 0, 0), around=(0, 1), down=(0, 1), arc_=(0.0, 360.0), squash=1.0, open_=None, repeat=1):
        """a turned shape about the y axis from its outline [(r, y) …], from its foot up on the outside"""
        q = np.asarray(prof, float)
        d = np.diff(q, axis=0)
        L = np.linalg.norm(d, axis=1)
        nn = np.stack([d[:, 1], -d[:, 0]], 1) / np.maximum(L[:, None], 1e-9)
        at = np.concatenate([[0], np.cumsum(L)]) / max(L.sum(), 1e-9)
        a = np.radians(np.linspace(*arc_, seg + 1))
        C = np.asarray(centre, float)
        turnwise = lambda r, y: np.stack([r * np.sin(a) * squash, np.full(seg + 1, y), r * np.cos(a)], 1)
        soft = math.cos(math.radians(sharp))
        for k in range(len(d)):
            if L[k] < 1e-7:
                continue
            n0 = unit(nn[k - 1] * L[k - 1] + nn[k] * L[k]) if k and L[k - 1] > 1e-7 and nn[k - 1] @ nn[k] > soft else nn[k]
            n1 = unit(nn[k + 1] * L[k + 1] + nn[k] * L[k]) if k + 1 < len(d) and L[k + 1] > 1e-7 and nn[k + 1] @ nn[k] > soft else nn[k]
            P = np.stack([turnwise(*q[k + 1]), turnwise(*q[k])]) + C
            N = np.stack([np.stack([n1[0] * np.sin(a), np.full(seg + 1, n1[1]), n1[0] * np.cos(a)], 1), np.stack([n0[0] * np.sin(a), np.full(seg + 1, n0[1]), n0[0] * np.cos(a)], 1)])
            g = max(1, seg // repeat)
            s = around[0] + (around[1] - around[0]) * ((np.arange(seg + 1) % g) / g if repeat > 1 else np.arange(seg + 1) / seg)
            v = [down[1] + (down[0] - down[1]) * at[k + 1], down[1] + (down[0] - down[1]) * at[k]]
            for e in range(0, seg, g):
                w = slice(e, min(seg, e + g) + 1)
                su = s[w].copy()
                if repeat > 1 and len(su) > 1:
                    su[-1] = around[0] + (around[1] - around[0]) * ((len(su) - 1) / g)
                self.grid(P[:, w], cell, flags, N=N[:, w], uv=spot(cell, np.stack([su, su]), np.stack([np.full(len(su), v[0]), np.full(len(su), v[1])])),
                          open_=None if open_ is None else np.stack([np.full(len(su), open_[k + 1]), np.full(len(su), open_[k])]))

    def box(self, centre, size, cell, flags=0, bevel=0.0, rot=None, faces=None, rect=(0, 0, 1, 1), skip=()):
        """
        A box, its edges broken by `bevel` with the light running round them. `faces`: {'front': (cell, flags[, rect]) …}
        for sides of their own (front +z, back -z, left +x, right -x, top, bottom), `skip`: sides nobody sees.
        """
        h = np.asarray(size, float) / 2
        b = min(bevel, *(h * 0.95)) if bevel else 0.0
        names = {'left': (0, 1), 'right': (0, -1), 'top': (1, 1), 'bottom': (1, -1), 'front': (2, 1), 'back': (2, -1)}
        # (what is right and down on a side, as one looks at it)
        right = {'left': (0, 0, -1), 'right': (0, 0, 1), 'top': (1, 0, 0), 'bottom': (1, 0, 0), 'front': (1, 0, 0), 'back': (-1, 0, 0)}
        with self.at(centre, rot):
            for name, (ax, sg) in names.items():
                if name in skip:
                    continue
                n = np.zeros(3)
                n[ax] = sg
                r = np.array(right[name], float)
                dn = np.cross(r, n)
                own = (faces or {}).get(name)
                c, f, q = (own + (rect,))[:3] if own else (cell, flags, rect)
                hr, hd, hn = np.abs(h @ np.abs(r)) - b, np.abs(h @ np.abs(dn)) - b, h[ax]
                o = n * hn
                self.quad(o - r * hr - dn * hd, o - r * hr + dn * hd, o + r * hr + dn * hd, o + r * hr - dn * hd, c, f, q, N=n)
            if not b:
                return
            for ax in range(3):
                u, v = (ax + 1) % 3, (ax + 2) % 3
                for su in (1, -1):
                    for sv in (1, -1):
                        e = np.zeros(3)
                        e[ax] = h[ax] - b
                        nu, nv, pu, pv = np.zeros(3), np.zeros(3), np.zeros(3), np.zeros(3)
                        nu[u], nv[v] = su, sv
                        pu[u], pu[v] = su * h[u], sv * (h[v] - b)
                        pv[u], pv[v] = su * (h[u] - b), sv * h[v]
                        P = [pu - e, pu + e, pv + e, pv - e]
                        N = [nu, nu, nv, nv]
                        if su * sv > 0:
                            P, N = P[::-1], N[::-1]
                        uv = spot(cell, np.array([rect[0], rect[2], rect[2], rect[0]]), np.array([rect[1] + 0.02, rect[1] + 0.02, rect[1] + 0.06, rect[1] + 0.06]))
                        self.tris([[P[0], P[1], P[2]], [P[0], P[2], P[3]]], [[N[0], N[1], N[2]], [N[0], N[2], N[3]]], [[uv[0], uv[1], uv[2]], [uv[0], uv[2], uv[3]]], flags)
            for sx in (1, -1):
                for sy in (1, -1):
                    for sz in (1, -1):
                        s = np.array([sx, sy, sz], float)
                        P = [np.where(np.arange(3) == k, s * h, s * (h - b)) for k in range(3)]
                        N = [np.where(np.arange(3) == k, s, 0) for k in range(3)]
                        if sx * sy * sz < 0:
                            P, N = P[::-1], N[::-1]
                        uv = spot(cell, np.array([0.1, 0.12, 0.14]), np.array([0.1, 0.12, 0.1]))
                        self.tris([P], [N], [uv], flags)

    def plate(self, outline, x0, x1, cell, flags=0, bevel=0.0, rect=(0, 0, 1, 1)):
        """a flat convex piece in the plane of y and z, from x0 to x1: outline [(z, y) …] counter-clockwise seen from +x's far side"""
        o = np.asarray(outline, float)
        k = len(o)
        d = np.roll(o, -1, 0) - o
        n2 = unit(np.stack([d[:, 1], -d[:, 0]], 1))
        if np.sum(o[:, 0] * np.roll(o[:, 1], -1) - np.roll(o[:, 0], -1) * o[:, 1]) < 0:
            o, n2 = o[::-1], None
            d = np.roll(o, -1, 0) - o
            n2 = unit(np.stack([d[:, 1], -d[:, 0]], 1))
        corner = unit(n2 + np.roll(n2, 1, 0))
        inner = o - corner * bevel
        lo, hi = o.min(0), o.max(0)
        uv = lambda p: spot(cell, rect[0] + (p[:, 0] - lo[0]) / (hi[0] - lo[0]) * (rect[2] - rect[0]), rect[3] - (p[:, 1] - lo[1]) / (hi[1] - lo[1]) * (rect[3] - rect[1]))
        at = lambda p, x: np.stack([np.full(k, x), p[:, 1], p[:, 0]], 1)
        xa, xb = min(x0, x1), max(x0, x1)
        for x, way in ((xb, 1), (xa, -1)):
            P, U = at(inner if bevel else o, x), uv(inner if bevel else o)
            i = np.arange(1, k - 1)
            T = np.stack([np.repeat(P[:1], k - 2, 0), P[i], P[i + 1]], 1)
            V = np.stack([np.repeat(U[:1], k - 2, 0), U[i], U[i + 1]], 1)
            # (z, y) counter-clockwise is clockwise from +x (z × y = -x)
            if way > 0:
                T, V = T[:, ::-1], V[:, ::-1]
            self.tris(T, np.broadcast_to([way, 0, 0], T.shape), V, flags)
        rows = [(o, xa + bevel), (o, xb - bevel)]
        N = np.stack([np.zeros(k), corner[:, 1], corner[:, 0]], 1)
        self._strip(at(*rows[0]), at(*rows[1]), N, N, uv(o), flags)
        if bevel:
            self._strip(at(o, xb - bevel), at(inner, xb), N, np.broadcast_to([1.0, 0, 0], N.shape), uv(o), flags)
            self._strip(at(inner, xa), at(o, xa + bevel), np.broadcast_to([-1.0, 0, 0], N.shape), N, uv(o), flags)

    def _strip(self, A, B, NA, NB, uv, flags):
        """the band between two closed outlines (B the one farther along +x)"""
        k = len(A)
        i, j = np.arange(k), (np.arange(k) + 1) % k
        P = np.concatenate([np.stack([A[i], B[i], B[j]], 1), np.stack([A[i], B[j], A[j]], 1)])
        N = np.concatenate([np.stack([NA[i], NB[i], NB[j]], 1), np.stack([NA[i], NB[j], NA[j]], 1)])
        U = np.concatenate([np.stack([uv[i], uv[i], uv[j]], 1), np.stack([uv[i], uv[j], uv[j]], 1)])
        self.tris(P, N, U, flags)


class _Place:
    def __init__(self, g, pos, rot, size):
        self.g, self.pos, self.rot, self.size = g, np.asarray(pos, float), np.eye(3) if rot is None else rot, size

    def __enter__(self):
        M, t = self.g.stack[-1]
        S = np.diag(np.broadcast_to(np.asarray(self.size, float), (3,)))
        self.g.stack.append((M @ self.rot @ S, M @ self.pos + t))
        return self.g

    def __exit__(self, *_):
        self.g.stack.pop()


#: px kept from a cell's edges: a neighbour's colour comes in with the smaller copies of the picture
EDGE = 3.0


def spot(cell, s, t):
    """a place in a cell (s to the right, t down, 0 … 1) in the whole picture"""
    x, y, w, h = CELLS[cell]
    s, t = np.asarray(s, float), np.asarray(t, float)
    return np.stack([(x + EDGE + s * (w - 2 * EDGE)) / SIZE, (y + EDGE + t * (h - 2 * EDGE)) / SIZE], axis=-1)


def sheet_normals(P):
    """normals of a sheet P[j][i], towards whoever sees i to the right and j downwards (closed ones wrap round)"""
    wrap = np.allclose(P[:, 0], P[:, -1], atol=1e-6) and P.shape[1] > 3
    if wrap:
        Q = np.concatenate([P[:, -2:-1], P, P[:, 1:2]], 1)
        di = Q[:, 2:] - Q[:, :-2]
    else:
        di = np.gradient(P, axis=1)
    dj = np.gradient(P, axis=0) if P.shape[0] > 1 else np.zeros_like(P)
    n = np.cross(dj, di)
    # (a row drawn together into one place takes the way of the next)
    bad = np.linalg.norm(n, axis=-1) < 1e-10
    for j in range(P.shape[0]):
        if bad[j].any():
            k = j + 1 if j + 1 < P.shape[0] and not bad[j + 1].all() else j - 1
            m = n[k].mean(axis=0)
            n[j][bad[j]] = m if np.linalg.norm(m) > 1e-12 else UP
    return unit(n)


# ------------------------------------------------------------------------------------------------ light and shade

def _directions(n):
    """even over the half sphere about +z, more of them where the sky counts more"""
    k = np.arange(n) + 0.5
    r = np.sqrt(k / n)
    a = k * math.pi * (3 - math.sqrt(5))
    return np.stack([r * np.cos(a), r * np.sin(a), np.sqrt(1 - r * r)], 1)


def openness(P, N, around, reach=0.55, rays=40, ground=True):
    """
    How open each corner is to the sky and the street (0 … 1): rays against `around` (triangles, n × 3 × 3) and the ground
    the thing stands on (y = 0), what is nearer counting more.
    """
    tree = None
    if len(around):
        V = around.reshape(-1, 3)
        tree = BVHTree.FromPolygons([Vector(v) for v in V], [(3 * i, 3 * i + 1, 3 * i + 2) for i in range(len(around))], all_triangles=True)
    D = _directions(rays)
    flat_P, flat_N = P.reshape(-1, 3), N.reshape(-1, 3)
    key = np.round(np.concatenate([flat_P * 2000, flat_N * 20], 1)).astype(np.int64)
    _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
    out = np.ones(len(first))
    for q, i in enumerate(first):
        n = flat_N[i]
        s = unit(np.cross(n, UP if abs(n[1]) < 0.9 else np.array([1.0, 0, 0])))
        t = np.cross(n, s)
        o = flat_P[i] + n * 0.004
        shut = 0.0
        for d in D:
            w = d[0] * s + d[1] * t + d[2] * n
            hit = reach
            if ground and w[1] < -1e-4:
                hit = min(hit, max(0.0, o[1]) / -w[1])
            if tree:
                at = tree.ray_cast(Vector(o), Vector(w), hit)
                if at[3] is not None:
                    hit = min(hit, at[3])
            shut += (1 - hit / reach) ** 1.5
        out[q] = 1 - shut / rays
    return out[back].reshape(P.shape[:2])


# ------------------------------------------------------------------------------------------------ Blender side

def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def to_object(name, g, shade, material):
    """a mesh object; colour = (openness, flags / 255, looseness, 1)"""
    P, N, U, W, A, F = g.arrays()
    O = np.clip(shade * A, 0, 1)
    C = np.stack([O, np.repeat(F[:, None] / 255.0, 3, 1), W, np.ones_like(W)], -1)
    P, N, U, C = P.reshape(-1, 3), N.reshape(-1, 3), U.reshape(-1, 2), C.reshape(-1, 4)
    key = np.round(np.concatenate([P * 20000, N * 200, U * 65536, C * 255], 1)).astype(np.int64)
    _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
    # (in the order they were drawn in, whatever the sort makes of them: the same file every time)
    order = np.argsort(first)
    rank = np.empty_like(order)
    rank[order] = np.arange(len(order))
    first, back = first[order], rank[back.reshape(-1)]
    P, N, U, C, T = P[first], N[first], U[first], C[first], back.reshape(-1, 3)
    me = bpy.data.meshes.new(name)
    me.from_pydata(np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1).tolist(), [], T.tolist())
    me.update()
    loops = np.zeros(len(me.loops), dtype=np.int32)
    me.loops.foreach_get('vertex_index', loops)
    uv = me.uv_layers.new(name='UVMap')
    uv.data.foreach_set('uv', np.stack([U[loops, 0], 1 - U[loops, 1]], 1).astype(np.float32).ravel())
    col = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    col.data.foreach_set('color', C.astype(np.float32).ravel())
    me.color_attributes.active_color = col
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), dtype=bool))
    me.normals_split_custom_set_from_vertices(np.stack([N[:, 0], -N[:, 2], N[:, 1]], 1).tolist())
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    me.materials.append(material)
    return ob


def export_glb(path, objects):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=False, export_materials='EXPORT', export_extras=False,
                              export_cameras=False, export_lights=False, export_normals=True, export_texcoords=True, export_tangents=False, export_vertex_color='ACTIVE',
                              export_active_vertex_color_when_no_material=True)

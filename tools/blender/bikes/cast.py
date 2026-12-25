"""
Cast, forged and moulded parts told as signed distances (numpy only): primitives with rounded edges, blends that leave the
fillet a casting has, and `cast()`, which meshes such a body (nets.py) into a panelkit Soup. The mesh is even and finer than
the shape needs; the build (frontend/tools/blender-models.cjs, `simplify`) takes away what lies flat.

Every primitive takes points (n, 3) and gives metres, negative inside. Frame: the game's.
"""
import math

import numpy as np

import nets


def v3(*a):
    return np.array(a, float)


def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def lerp(a, b, t):
    return a + (b - a) * t


def smin(a, b, k):
    """the union of two bodies with a fillet of about k"""
    if k <= 0:
        return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0.0) / k
    return np.minimum(a, b) - h * h * h * k / 6.0


def smax(a, b, k):
    return -smin(-a, -b, k)


def cut(a, b, k=0.0):
    """a without b"""
    return smax(a, -b, k)


def union(*fs, k=0.0):
    out = fs[0]
    for f in fs[1:]:
        out = smin(out, f, k)
    return out


def basis(axis, up=(0, 1, 0)):
    """rows (side, up, axis), square to one another"""
    a = unit(axis)
    u = np.asarray(up, float)
    if abs(a @ unit(u)) > 0.97:
        u = v3(0, 0, 1) if abs(a[2]) < 0.9 else v3(1, 0, 0)
    s = unit(np.cross(u, a))
    return np.stack([s, np.cross(a, s), a])


def turned(axis, deg):
    """the rows of a frame turned round an axis"""
    x, y, z = unit(np.asarray(axis, float))
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    C = 1 - c
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
                     [z * x * C - y * s, z * y * C + x * s, c + z * z * C]]).T


# ---------------------------------------------------------------------------------------------------- primitives

def ball(P, c, r):
    return np.linalg.norm(P - np.asarray(c, float), axis=-1) - r


def egg(P, c, s, R=None):
    """an ellipsoid (half axes s along R's rows); a distance near the skin"""
    Q = P - np.asarray(c, float)
    if R is not None:
        Q = Q @ np.asarray(R).T
    s = np.asarray(s, float)
    a = np.sqrt(((Q / s) ** 2).sum(-1) + 1e-12)
    b = np.sqrt(((Q / (s * s)) ** 2).sum(-1) + 1e-12)
    return a * (a - 1.0) / b


def cone(P, a, b, ra, rb=None):
    """a round-ended bar from a to b"""
    a, b = np.asarray(a, float), np.asarray(b, float)
    rb = ra if rb is None else rb
    d = b - a
    L = max(float(np.linalg.norm(d)), 1e-9)
    u = d / L
    Q = P - a
    t = Q @ u
    r = np.sqrt(np.maximum((Q * Q).sum(-1) - t * t, 0.0))
    s = np.clip((ra - rb) / L, -0.95, 0.95)
    c = math.sqrt(1 - s * s)
    q = np.clip((t + r * s / c) / L, 0, 1)
    return np.sqrt(r * r + (t - q * L) ** 2) - (ra + (rb - ra) * q)


def pin(P, a, b, r, e=0.0008, rb=None):
    """a cylinder (rb: a cone's frustum) with flat ends from a to b, its edges rounded by e"""
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = b - a
    L = max(float(np.linalg.norm(d)), 1e-9)
    u = d / L
    Q = P - a
    t = Q @ u
    q = np.sqrt(np.maximum((Q * Q).sum(-1) - t * t, 0.0))
    w = r if rb is None else r + (rb - r) * np.clip(t / L, 0, 1)
    x, y = q - w + e, np.abs(t - L / 2) - L / 2 + e
    return np.minimum(np.maximum(x, y), 0) + np.hypot(np.maximum(x, 0), np.maximum(y, 0)) - e


def tube(P, a, b, r, wall, e=0.0006):
    """a pipe: open at both ends"""
    return np.maximum(pin(P, a, b, r, e), -pin(P, np.asarray(a) - (np.asarray(b) - np.asarray(a)), np.asarray(b) + (np.asarray(b) - np.asarray(a)), r - wall, 0.0))


def block(P, c, size, r=0.002, R=None):
    """a box with round edges; R: rows = its own axes"""
    Q = P - np.asarray(c, float)
    if R is not None:
        Q = Q @ np.asarray(R).T
    q = np.abs(Q) - np.asarray(size, float) / 2 + r
    return np.minimum(q.max(-1), 0) + np.linalg.norm(np.maximum(q, 0), axis=-1) - r


def ring(P, c, axis, R, r):
    """a torus"""
    Q = P - np.asarray(c, float)
    a = unit(axis)
    t = Q @ a
    q = np.sqrt(np.maximum((Q * Q).sum(-1) - t * t, 0.0))
    return np.hypot(q - R, t) - r


def flat2(u, v, poly):
    """the signed distance of (u, v) from a closed outline (n, 2)"""
    A = np.asarray(poly, float)
    B = np.roll(A, -1, 0)
    best = np.full(u.shape, np.inf)
    inside = np.zeros(u.shape, bool)
    for (ax, ay), (bx, by) in zip(A, B):
        dx, dy = bx - ax, by - ay
        L = dx * dx + dy * dy
        if L < 1e-16:
            continue
        t = np.clip(((u - ax) * dx + (v - ay) * dy) / L, 0, 1)
        best = np.minimum(best, (u - ax - t * dx) ** 2 + (v - ay - t * dy) ** 2)
        c = (ay > v) != (by > v)
        inside ^= c & (u < (bx - ax) * (v - ay) / (by - ay if abs(by - ay) > 1e-15 else 1e-15) + ax)
    return np.where(inside, -1.0, 1.0) * np.sqrt(best)


def slab(d, t, lo, hi, e=0.002):
    """a plate: d = the distance in its plane, t = the coordinate across it, from lo to hi, edges rounded by e"""
    x, y = d + e, np.abs(t - (lo + hi) / 2) - (hi - lo) / 2 + e
    return np.minimum(np.maximum(x, y), 0) + np.hypot(np.maximum(x, 0), np.maximum(y, 0)) - e


class Path:
    """a smooth way in space with a frame that turns with it: points, `up` (one vector or one per point)"""

    def __init__(self, pts, up=(0, 1, 0), n=80):
        pts = np.asarray(pts, float)
        self.q = np.concatenate([[0], np.cumsum(np.sqrt(np.linalg.norm(np.diff(pts, axis=0), axis=1)))])
        d = _catmull(pts, n * 6)
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(d, axis=0), axis=1))])
        self.L, self.n = s[-1], n
        at = np.linspace(0, s[-1], n)
        self.C = np.stack([np.interp(at, s, d[:, k]) for k in range(3)], 1)
        self.T = unit(np.gradient(self.C, axis=0))
        up = np.asarray(up, float)
        U = np.broadcast_to(up, self.C.shape) if up.ndim == 1 else np.stack([np.interp(at / s[-1], np.linspace(0, 1, len(up)), up[:, k]) for k in range(3)], 1)
        self.S = unit(np.cross(U, self.T))
        self.U = np.cross(self.T, self.S)
        self.knots = np.array([s[np.argmin(np.linalg.norm(d - p, axis=1))] for p in pts]) / s[-1]

    def at(self, P):
        """→ share along (0…1), sideways, up, metres beyond the ends"""
        P = np.asarray(P, float)
        i = np.empty(len(P), int)
        for a in range(0, len(P), 100000):
            Q = P[a:a + 100000]
            i[a:a + 100000] = ((Q * Q).sum(1)[:, None] - 2 * Q @ self.C.T + (self.C * self.C).sum(1)[None]).argmin(1)
        h = self.L / (self.n - 1)
        x = np.clip(i + np.einsum('ij,ij->i', P - self.C[i], self.T[i]) / h, 0, self.n - 1.0)
        for _ in range(2):
            k = np.minimum(x.astype(int), self.n - 2)
            f = (x - k)[:, None]
            c = self.C[k] * (1 - f) + self.C[k + 1] * f
            t = self.T[k] * (1 - f) + self.T[k + 1] * f
            x = np.clip(x + np.einsum('ij,ij->i', P - c, t) / h, 0, self.n - 1.0)
        k = np.minimum(x.astype(int), self.n - 2)
        f = (x - k)[:, None]
        mix = lambda A: A[k] * (1 - f) + A[k + 1] * f
        d = P - mix(self.C)
        T = mix(self.T)
        along = np.einsum('ij,ij->i', d, T)
        over = np.where(x <= 0, -along, np.where(x >= self.n - 1.0, along, 0.0))
        return x / (self.n - 1), np.einsum('ij,ij->i', d, mix(self.S)), np.einsum('ij,ij->i', d, mix(self.U)), np.maximum(over, 0)

    def spread(self, values):
        """a value per point of the way → a function of the share along"""
        if np.isscalar(values):
            return lambda t: values
        w = np.asarray(values, float)
        return lambda t: np.interp(t, self.knots, w)


def _catmull(P, n):
    """a centripetal Catmull-Rom curve through the points"""
    if len(P) == 2:
        t = np.linspace(0, 1, n)[:, None]
        return P[0] * (1 - t) + P[1] * t
    Q = np.concatenate([[2 * P[0] - P[1]], P, [2 * P[-1] - P[-2]]])
    out = []
    m = max(4, n // (len(P) - 1))
    for i in range(1, len(Q) - 2):
        p = Q[i - 1:i + 3]
        t = np.concatenate([[0], np.cumsum(np.maximum(np.linalg.norm(np.diff(p, axis=0), axis=1), 1e-6) ** 0.5)])
        x = np.linspace(t[1], t[2], m, endpoint=False)[:, None]
        mix = lambda a, b, ta, tb: (tb - x) / (tb - ta) * a + (x - ta) / (tb - ta) * b
        a1, a2, a3 = (mix(p[k], p[k + 1], t[k], t[k + 1]) for k in range(3))
        b1, b2 = mix(a1, a2, t[0], t[2]), mix(a2, a3, t[1], t[3])
        out.append(mix(b1, b2, t[1], t[2]))
    out.append(P[-1:])
    return np.concatenate(out)


def beam(P, path, w, h, r=0.004, at=None):
    """a bar with a rounded box section along a `Path`; w (sideways), h (up): one value or one per point of the way"""
    t, x, y, over = path.at(P) if at is None else at
    w, h = path.spread(w)(t), path.spread(h)(t)
    r = np.minimum(r, np.minimum(w, h) * 0.499)
    a, b, c = np.abs(x) - w / 2 + r, np.abs(y) - h / 2 + r, over - 0 * r
    return np.minimum(np.maximum(a, b), 0) * (over <= 0) + np.sqrt(np.maximum(a, 0) ** 2 + np.maximum(b, 0) ** 2 + np.maximum(c, 0) ** 2) - r


def hose(P, path, r):
    """a round bar along a `Path`"""
    t, x, y, over = path.at(P)
    return np.sqrt(x * x + y * y + over * over) - path.spread(r)(t)


# ---------------------------------------------------------------------------------------------------- into the soup

def skin(f, lo, hi, step, keep=None):
    """the mesh of f = 0 in a box → (P, N, T); keep: a test for the triangles' middles"""
    P, N, T = nets.mesh(f, np.asarray(lo, float), np.asarray(hi, float), step)
    if keep is not None:
        T = T[keep(P[T].mean(1))]
        u = np.unique(T)
        no = np.full(len(P), -1)
        no[u] = np.arange(len(u))
        P, N, T = P[u], N[u], no[T]
    return P, N, T


def split(p, g, snap=0.22, rounds=5):
    """a skin (P, N, T) cut along the line g(P) = 0 → (the part where g < 0, the rest): the border between two colours or
    of an opening is a clean line and not the mesh's zigzag. Corners close to the line move onto it (no slivers)."""
    P, N, T = (a.copy() for a in p)
    v = np.asarray(g(P), float)
    for _ in range(2):
        E = np.unique(np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), axis=1), axis=0)
        a, b = E[:, 0], E[:, 1]
        k = v[a] * v[b] < 0
        a, b = a[k], b[k]
        t = v[a] / (v[a] - v[b])
        for i, j, s in ((a, b, t), (b, a, 1 - t)):
            n = s < snap
            o = np.argsort(-s[n])
            i_, j_, s_ = i[n][o], j[n][o], s[n][o][:, None]
            q, m = P[i_] + (P[j_] - P[i_]) * s_, N[i_] + (N[j_] - N[i_]) * s_
            P[i_], N[i_], v[i_] = q, unit(m), 0.0
    v[np.abs(v) < 1e-9] = 0.0
    S = np.sign(v[T]).astype(int)
    lo, hi = (S <= 0).all(1) & (S < 0).any(1), (S >= 0).all(1)
    mix = ~(lo | hi)
    A, B, new, key = [T[lo]], [T[hi]], [], {}
    PP, NN, n0 = [P], [N], len(P)
    if mix.any():
        E = np.sort(np.concatenate([T[mix][:, [0, 1]], T[mix][:, [1, 2]], T[mix][:, [2, 0]]]), axis=1)
        E = np.unique(E[v[E[:, 0]] * v[E[:, 1]] < 0], axis=0)
        a, b = P[E[:, 0]].copy(), P[E[:, 1]].copy()
        va, vb = v[E[:, 0]].copy(), v[E[:, 1]].copy()
        q = a + (b - a) * (va / (va - vb))[:, None]
        for _ in range(rounds):
            w = np.asarray(g(q), float)
            same = w * va > 0
            a, va = np.where(same[:, None], q, a), np.where(same, w, va)
            b, vb = np.where(same[:, None], b, q), np.where(same, vb, w)
            d = va - vb
            q = a + (b - a) * np.where(np.abs(d) > 1e-12, va / np.where(np.abs(d) > 1e-12, d, 1), 0.5)[:, None]
        L = np.linalg.norm(P[E[:, 1]] - P[E[:, 0]], axis=1)
        t = (np.linalg.norm(q - P[E[:, 0]], axis=1) / np.maximum(L, 1e-12))[:, None]
        PP.append(q)
        NN.append(unit(N[E[:, 0]] * (1 - t) + N[E[:, 1]] * t))
        key = {(int(i), int(j)): n0 + k for k, (i, j) in enumerate(E)}
        for tri in T[mix]:
            s = [int(np.sign(v[c])) for c in tri]
            low, high = [], []
            for i in range(3):
                j = (i + 1) % 3
                if s[i] <= 0:
                    low.append(int(tri[i]))
                if s[i] >= 0:
                    high.append(int(tri[i]))
                if s[i] * s[j] < 0:
                    m = key[tuple(sorted((int(tri[i]), int(tri[j]))))]
                    low.append(m)
                    high.append(m)
            for poly, to in ((low, A), (high, B)):
                for i in range(1, len(poly) - 1):
                    to.append(np.array([[poly[0], poly[i], poly[i + 1]]]))
    P, N = np.concatenate(PP), np.concatenate(NN)
    out = []
    for X_ in (A, B):
        X_ = np.concatenate(X_)
        u, inv = np.unique(X_, return_inverse=True)
        out.append((P[u], N[u], inv.reshape(-1, 3)))
    return out


def coarse(parts, tris):
    """skins that meet, as one net of about so many triangles (Blender's collapse; outside of Blender they stay as they are)"""
    n = np.cumsum([0] + [len(p[0]) for p in parts])
    P, T = np.concatenate([p[0] for p in parts]), np.concatenate([p[2] + k for p, k in zip(parts, n)])
    _, first, inv = np.unique(np.round(P / 0.0004).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    P, T = P[first], inv.reshape(-1)[T]
    T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
    try:
        import rider_next
        P, T = rider_next.thinned(P, T, tris / len(T))
    except (ImportError, AttributeError, TypeError):
        pass
    f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    N = np.zeros_like(P)
    for k in range(3):
        np.add.at(N, T[:, k], f)
    return P, unit(N), T


def apart(p, deg=9.0):
    """a skin's faces and its folds: where a corner's normal stands more than `deg` off the triangle's own → ((P, N, T), corners kept) twice"""
    P, N, T = p
    f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    f = f / np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-20)
    turned = ((N[T] * f[:, None]).sum(-1) < np.cos(np.radians(deg))).any(1)
    out = []
    for t in (T[~turned], T[turned]):
        u, inv = np.unique(t, return_inverse=True)
        out.append(((P[u], N[u], inv.reshape(-1, 3)), u))
    return out


def parted(p, *looks):
    """one skin in several looks: (key, g), …, (key, None) → [(key, part)]; each g takes from what the ones before it left"""
    out = []
    for k, g in looks:
        if not len(p[2]):
            break
        if g is None:
            out.append((k, p))
            break
        a, p = split(p, g)
        if len(a[2]):
            out.append((k, a))
    return out


def cast(soup, mat, f, lo, hi, step=0.004, node='body', group='', both=False, mirror=False, keep=None, uv=None, name=''):
    p = skin(f, lo, hi, step, keep)
    soup.add(mat, p, None if uv is None else uv(*p), node=node, group=group, both=both, mirror=mirror)
    if name:
        print(f'CAST {name} {len(p[2])}')
    return p

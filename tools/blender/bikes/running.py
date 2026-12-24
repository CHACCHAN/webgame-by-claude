"""
The running gear of the remodelled bikes (numpy and the kits only): tyres, cast wheels, brake discs with their carriers,
calipers, forks, yokes, handlebars with levers and switches, sprockets and the chain.

What turns with a wheel is told in the wheel's own frame (x sideways, + = the bike's left, y up, z ahead, the origin in its
centre); the front end in the bike's frame, straight ahead (bikenext.py turns it into the node `steer`'s).
"""
import math

import numpy as np

import cast as c
import fitkit as fk
import panelkit as pk
import surfkit as sk

AX = (1.0, 0.0, 0.0)
BEAD = 0.2318                                 # the flange of a 17 inch rim
TILES = 3                                     # how often the tyre's picture goes round it


# ---------------------------------------------------------------------------------------------------- tyres

class Tyre:
    """a size: R (rolling radius), half (half its width), drop (how far the tread's edge lies under the crown), rim (half the rim's width), v (its band of the picture)"""

    def __init__(self, R, half, drop, rim, v=(0.0, 1.0)):
        self.R, self.half, self.drop, self.rim, self.v = R, half, drop, rim, v
        self.rc = (half * half + drop * drop) / (2 * drop)
        self.edge = math.asin(min(half / self.rc, 1.0))
        a = np.linspace(0, self.edge, 6)
        tread = np.stack([self.R - self.rc * (1 - np.cos(a)), self.rc * np.sin(a)], 1)
        e, b = tread[-1] + (-0.0016, 0.0004), np.array([BEAD + 0.0012, rim + 0.0040])
        k = np.array([b[0] + (e[0] - b[0]) * 0.52, half + 0.0005])
        t = np.linspace(0, 1, 5)[:, None]
        side = e * (1 - t) ** 2 + 2 * k * t * (1 - t) + b * t * t
        half_ = np.concatenate([tread, side, [[BEAD - 0.004, rim - 0.001]]])
        self.profile = np.concatenate([(half_ * (1, -1))[::-1], half_[1:]])
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(self.profile, axis=0), axis=1))])
        self.width = s[-1]
        self.share = s / s[-1]
        self.tread = self.rc * self.edge                                     # metres from the middle to the tread's edge

    def make(self, soup, node, n=72, mat='tire'):
        P, N, T, uv = fk.turn(self.profile, (0, 0, 0), AX, n, deg=40, us=TILES, vs=self.v[0] + self.share * (self.v[1] - self.v[0]))
        soup.add(mat, (P, N, T), uv, node=node, group='tyre')
        return self


def noise(h, w, cu, cv, seed):
    """a smooth noise, 0 … 1, that repeats along u"""
    r = np.random.default_rng(seed)
    g = r.random((cv + 3, cu))
    y, x = (np.arange(h) + 0.5) / h * cv + 1, (np.arange(w) + 0.5) / w * cu
    f = lambda t: t * t * (3 - 2 * t)
    i, j = y.astype(int), x.astype(int)
    a, b = f(y - i)[:, None], f(x - j)[None]
    at = lambda p, q: g[p][:, q % cu]
    return (at(i, j) * (1 - b) + at(i, j + 1) * b) * (1 - a) + (at(i + 1, j) * (1 - b) + at(i + 1, j + 1) * b) * a


def tyre_maps(sizes, text_mask, w=1024, h=512):
    """
    The tyres' picture: one band per size (row 0 = the bike's right side), `w` px for a third of the way round.
    sizes = [(Tyre, front?, lettering)] → colour, normal, occlusion / roughness / metalness.
    Swept grooves with their leading ends in the middle (a front tyre's point the other way), the middle scrubbed grey by the
    road, a strip along the edge the road never touched, raised lettering on the walls (an invented maker).
    """
    out = []
    for t, front, words in sizes:
        L = 2 * math.pi * t.R / TILES
        S, V = (np.arange(w) + 0.5) / w * L, ((np.arange(h) + 0.5) / h - 0.5) * t.width
        S, V = np.meshgrid(S, V)
        A = np.abs(V)
        H = np.zeros((h, w))
        deep = np.zeros((h, w))
        pitch = L / 4
        for side in (-1, 1):
            on = np.sign(V) == side
            shift = 0.0 if side > 0 else pitch / 2
            for a0, a1, sweep, wide, at in ((0.10, 0.88, 0.135, 0.0062, 0.0), (0.46, 1.04, 0.060, 0.0050, 0.52)):
                k = (A / t.tread - a0) / (a1 - a0)
                way = sweep * np.sign(k) * np.abs(k) ** 1.30
                line = S - shift - at * pitch + (way if not front else -way)
                d = np.abs((line / pitch + 0.5) % 1.0 - 0.5) * pitch
                slope = sweep * 1.30 * np.abs(k) ** 0.30 / ((a1 - a0) * t.tread)
                d = d / np.sqrt(1 + slope * slope)
                end = np.clip(np.minimum(k, 1 - k) * (a1 - a0) * t.tread / 0.010, 0, 1) ** 0.5
                g = sk.ramp(0.0009, -0.0009, d - wide / 2 * end) * (k > 0) * (k < 1) * on
                deep = np.maximum(deep, g)
        tread = sk.ramp(t.tread + 0.0006, t.tread - 0.0006, A)
        H -= deep * 0.0036
        fine = noise(h, w, 260, 150, 5)
        soft = noise(h, w, 14, 12, 7)
        worn = sk.ramp(0.86, 0.66, A / t.tread + 0.05 * (soft - 0.5)) * tread
        H += (fine - 0.5) * 0.00030 * worn
        # the edge strip: moulded lines, still smooth
        fresh = tread * (1 - worn)
        H += fresh * 0.00010 * np.sign(np.sin(A * 2 * math.pi / 0.0032))
        wall = 1 - tread
        far = (A - t.tread) / (t.width / 2 - t.tread)                        # 0 at the tread's edge … 1 at the bead
        for q, wd, hi in ((0.10, 0.030, 0.0007), (0.74, 0.020, 0.0006), (0.86, 0.016, 0.0005)):
            H += wall * hi * sk.ramp(wd, wd * 0.5, np.abs(far - q))
        letters = np.zeros((h, w))
        size = (t.width / 2 - t.tread) * 0.46
        rows = int(size / t.width * h)
        for side in (-1, 1):
            mid = side * (t.tread + (t.width / 2 - t.tread) * 0.42)
            r0 = int((mid / t.width + 0.5) * h - rows / 2)
            for word, x0, x1 in words:
                m = text_mask(word, int((x1 - x0) * w) * 2, rows * 2).reshape(rows, 2, -1, 2).mean((1, 3))
                if side > 0:                                                     # read from outside: the wheel's top away from the axle
                    m = m[:, ::-1]
                m = m[::1] if side > 0 else m[::-1]
                q = int(x0 * w)
                letters[r0:r0 + rows, q:q + m.shape[1]] = np.maximum(letters[r0:r0 + rows, q:q + m.shape[1]], m)
        H += letters * 0.0006
        col = np.full((h, w), 0.0125) * (0.9 + 0.2 * soft)
        col = col + worn * (0.016 + 0.010 * (fine - 0.4)) + fresh * 0.001 + wall * 0.003 * soft + letters * 0.006
        col = col * (1 - 0.62 * deep) + 0.004 * deep
        dust = np.stack([col * 1.03, col, col * 0.96], -1)
        rough = 0.86 * worn + 0.62 * fresh + (0.70 + 0.10 * soft) * wall
        rough = np.where(deep > 0.5, 0.92, rough)
        nrm = _bump(H, L / w, t.width / h)
        orm = np.stack([1 - 0.7 * deep, rough, np.zeros((h, w))], -1)
        out.append((pk.to_srgb(np.clip(dust, 0, 1)), nrm, orm))
    return tuple(np.concatenate([o[k] for o in out]).astype(np.float32) for k in range(3))


def _bump(H, du, dv):
    """a tangent-space normal map from heights (metres), even along u"""
    gu = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) / (2 * du)
    gv = np.gradient(H, axis=0) / dv
    n = np.stack([-gu, -gv, np.ones_like(H)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True) * 0.5 + 0.5


# ---------------------------------------------------------------------------------------------------- wheels

def rim_profile(half):
    """the seen side of a cast rim from the left flange over the barrel to the right one: (radius, x)"""
    one = [(BEAD - 0.0030, half - 0.0005), (BEAD + 0.0002, half + 0.0008), (BEAD + 0.0006, half + 0.0026), (BEAD - 0.0004, half + 0.0040), (BEAD - 0.0065, half + 0.0042),
           (BEAD - 0.0150, half + 0.0015), (BEAD - 0.0225, half - 0.0045), (BEAD - 0.0290, half - 0.0135), (BEAD - 0.0345, half * 0.52), (BEAD - 0.0365, half * 0.26)]
    a = np.array(one)
    return np.concatenate([a, [(BEAD - 0.0368, 0.0)], (a * (1, -1))[::-1]])


def barrel(half):
    p = rim_profile(half)[5:-5]
    return lambda x: np.interp(-np.asarray(x), -p[:, 1], p[:, 0])


def wheel(soup, node, half, star, hub, mat='wheel', lip='wheel_lip', n=72, step=0.0045, k=0.022, valve=0.4):
    """a cast wheel: the turned rim (its flange in `lip`), star(P) = the spokes' distance, hub(P) = the hub's; they grow into the rim"""
    pr = rim_profile(half)
    for a, b, m in ((0, 6, lip), (5, len(pr) - 5, mat), (len(pr) - 6, len(pr), lip)):
        P, N, T, uv = fk.turn(pr[a:b], (0, 0, 0), AX, n, deg=40)
        soup.add(m, (P, N, T), None, node=node, group='wheel')
    rb = barrel(half)

    def f(P):
        r = np.hypot(P[:, 1], P[:, 2])
        d = c.smin(star(P), hub(P), 0.024)
        return c.smin(d, (rb(P[:, 0]) - r) * 0.96, k)

    R = BEAD - 0.012
    w = half + 0.030
    keep = lambda M: (np.hypot(M[:, 1], M[:, 2]) < rb(M[:, 0]) - 0.0009) & (np.abs(M[:, 0]) < half - 0.004) | (np.hypot(M[:, 1], M[:, 2]) < 0.16)
    c.cast(soup, mat, f, (-w, -R, -R), (w, R, R), step, node=node, group='wheel', keep=keep, name=f'{node} star')
    # the valve
    a = valve
    at = np.array([0.0, math.cos(a), math.sin(a)])
    soup.add('rubber', pk.lathe([(0.0055, -0.002), (0.0042, 0.012), (0.0030, 0.026), (0.0034, 0.027), (0.0034, 0.034), (0.0, 0.0345)], at * (BEAD - 0.0368), -at, 10), node=node, group='wheel')


def spokes(n, wide, thick, r0, r1, phase=0.0, pocket=0.0065, brim=0.011, e=0.006, twist=0.0):
    """
    n straight spokes: wide / thick = curves of the half width and the half thickness over the radius, with a pocket on both faces
    """
    def f(P):
        r = np.hypot(P[:, 1], P[:, 2])
        a = np.arctan2(P[:, 2], P[:, 1]) - phase
        s = 2 * math.pi / n
        a = (a + s / 2) % s - s / 2
        u, w = r * np.cos(a), r * np.sin(a) - twist * r
        hw, ht = np.interp(u, *wide), np.interp(u, *thick)
        d2 = np.maximum(np.abs(w) - hw, r0 - u)
        x = np.abs(P[:, 0])
        p, q = d2 + e, x - ht + e
        d = np.minimum(np.maximum(p, q), 0) + np.hypot(np.maximum(p, 0), np.maximum(q, 0)) - e
        if pocket:
            g = c.smax(np.maximum(d2 + brim, u - r1), (r0 + 0.034 - u), 0.010)
            p, q = g + 0.004, ht - pocket + 0.004 - x
            hole = np.minimum(np.maximum(p, q), 0) + np.hypot(np.maximum(p, 0), np.maximum(q, 0)) - 0.004
            d = c.smax(d, -hole, 0.003)
        return d
    return f


def hub_of(length, r, flange=(), bore=0.0125):
    """a hub: a barrel with flanges [(x, half width, radius)], bored"""
    def f(P):
        d = c.pin(P, (-length / 2, 0, 0), (length / 2, 0, 0), r, 0.004)
        for x, w, q in flange:
            d = c.smin(d, c.pin(P, (x - w, 0, 0), (x + w, 0, 0), q, 0.004), 0.010)
        return np.maximum(d, bore - np.hypot(P[:, 1], P[:, 2]))
    return f


# ---------------------------------------------------------------------------------------------------- brakes

def disc_picture(r0, r1, rows=4, holes=3, size=0.0056, seed=3, w=256, h=128):
    """an eighth of a drilled brake disc unrolled (row 0 = its inner edge): ground steel, slanted rows of holes → what `Atlas.region` takes"""
    U, V = fk.grid_uv(w, h)
    L = math.pi / 4 * (r0 + r1) / 2
    x, y = U * L, V * (r1 - r0)
    d = np.full(x.shape, 9.0)
    for i in range(rows):
        for j in range(holes):
            cx = L * (i + 0.5) / rows + (j - (holes - 1) / 2) * 0.0056 + (0.003 if i % 2 else -0.003)
            cy = (r1 - r0) * (0.20 + 0.60 * (j + (0.25 if i % 2 else -0.05)) / max(holes - 1, 1))
            for o in (-L, 0, L):
                d = np.minimum(d, np.hypot(x - cx - o, y - cy) - size / 2)
    hole = sk.ramp(0.0004, -0.0004, d)
    r = np.random.default_rng(seed)
    band = np.interp(np.arange(h), np.arange(0, h + 8, 3), r.random(len(np.arange(0, h + 8, 3))))[:, None]
    fine = r.random((h, 1)) * 0.6 + 0.4 * band
    swept = sk.ramp(0.0, 0.10, V) * sk.ramp(1.0, 0.95, V)                    # the pads leave a dull edge
    grey = (0.52 + 0.10 * (fine - 0.5)) * (0.80 + 0.20 * swept) * (1 - 0.94 * hole)
    heat = np.stack([grey * 1.01, grey * 0.99, grey * 0.965], -1)
    rough = np.clip(0.30 + 0.10 * fine + 0.18 * (1 - swept) + 0.5 * hole, 0, 1)
    orm = np.stack([1 - 0.8 * hole, rough, np.full_like(U, 0.92) * (1 - hole)], -1)
    return heat.astype(np.float32), 0.34, 0.92, orm.astype(np.float32), _bump(-0.0010 * hole, L / w, (r1 - r0) / h).astype(np.float32)


def friction_ring(soup, node, x, r0, r1, thick=0.005, look='disc', eighths=8, m=6):
    """the ring of a brake disc: both faces and both edges; every eighth has the whole picture"""
    for k in range(eighths):
        a = (k + np.linspace(0, 1, m + 1)) / eighths * 2 * math.pi
        ring = np.stack([0 * a, np.cos(a), np.sin(a)], 1)
        for s in (-1, 1):
            P = np.concatenate([ring * r0, ring * r1]) + np.array([x + s * thick / 2, 0, 0])
            uv = np.concatenate([np.stack([np.linspace(0, 1, m + 1), np.full(m + 1, v)], 1) for v in (0.0, 1.0)])
            i = np.arange(m)
            T = np.concatenate([np.stack([i, i + 1, i + m + 2], 1), np.stack([i, i + m + 2, i + m + 1], 1)])
            n = np.cross(P[T[0, 1]] - P[T[0, 0]], P[T[0, 2]] - P[T[0, 0]])
            soup.add(look, (P, np.broadcast_to([s, 0, 0], P.shape), T if n[0] * s > 0 else T[:, ::-1]), uv, node=node, group='discs')
    for r, s in ((r1, 1), (r0, -1)):
        pr = [(r, x - s * thick / 2), (r, x + s * thick / 2)]
        P, N, T, uv = fk.turn(pr, (0, 0, 0), AX, eighths * m)
        soup.add('disc_edge', (P, N, T), None, node=node, group='discs')


def zipped(outer, inner, middle):
    """the flat ring between two closed lines (points in the plane, both counterclockwise, both seen whole from `middle`)
    as triangles; the outer line's points come first"""
    n, m = len(outer), len(inner)
    turn = lambda p: np.unwrap(np.arctan2(*((np.vstack([p, p[:1]]) - middle).T[::-1])))
    a, b = turn(outer), turn(inner)
    k = int(np.argmin(np.abs(np.angle(np.exp(1j * (b[:-1] - a[0]))))))
    b = np.concatenate([b[k:-1], b[:k + 1] + 2 * math.pi])
    b = b + 2 * math.pi * round((a[0] - b[0]) / (2 * math.pi))
    T, i, j = [], 0, 0
    while i < n or j < m:
        if j >= m or (i < n and a[i + 1] <= b[j + 1]):
            T.append((i % n, (i + 1) % n, n + (j + k) % m))
            i += 1
        else:
            T.append((i % n, n + (j + 1 + k) % m, n + (j + k) % m))
            j += 1
    return np.array(T)


def carrier(soup, node, x, r0, r_bob, n=8, thick=0.005, arm=0.013, window=(0.060, 0.103), mat='carrier', out=1, phase=0.0, bobbins=True, bolts=(5, 0.046), bevel=0.0009, soft=0.006):
    """the middle of a floating disc: a plate with a window between every two arms, a bobbin at every arm's end. Cut as lines in
    its plane (y, z): the face, a bevel, the wall, the back"""
    s = 2 * math.pi / n
    polar = lambda r, a: np.stack([r * np.cos(a), r * np.sin(a)], 1)
    # one arm's share of the outer line, from the middle of a window to the middle of the next: the edge swells round the bobbin
    b = np.concatenate([[-0.5], -np.array([0.30, 0.165, 0.115, 0.075, 0.035]), [0], np.array([0.035, 0.075, 0.115, 0.165, 0.30])]) * s
    ro = r_bob - 0.004
    swell = r_bob * np.cos(b) + np.sqrt(np.maximum(0.0095 ** 2 - (r_bob * np.sin(b)) ** 2, 0))
    r = np.where(np.abs(r_bob * np.sin(b)) < 0.0095, np.maximum(ro, swell), ro)
    # the window between arm 0 and arm 1: two arcs and the arms' sides, its corners rounded
    h = arm / 2
    side = lambda q: math.asin(min(h / q, 1))
    arc = lambda q, a, z: polar(np.full(3, q), np.linspace(a, z, 3))
    w = np.concatenate([arc(window[1], side(window[1]), s - side(window[1])), arc(window[0], s - side(window[0]), side(window[0]))])
    w = np.asarray(sk.rounded(w, [soft, 0, soft, soft, 0, soft], 3))
    turned = lambda p, a: p @ np.array([[math.cos(a), math.sin(a)], [-math.sin(a), math.cos(a)]])

    def inset(p, e, closed=True):
        """the closed line moved to its left by e (counterclockwise: inwards)"""
        d = np.roll(p, -1, 0) - np.roll(p, 1, 0)
        d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-12)
        return p + np.stack([-d[:, 1], d[:, 0]], 1) * e

    outer = np.concatenate([turned(polar(r, b), k * s) for k in range(n)])
    hole = polar(np.full(4 * n, r0), (np.arange(4 * n) - 2) / (4 * n) * 2 * math.pi)
    windows = [turned(w, k * s) for k in range(n)]
    put = lambda p, at: np.stack([np.full(len(p), at), *turned(p, phase).T], 1)
    front, back = x + out * thick / 2, x - out * thick / 2

    def face(at, e, normal):
        o, i, ws = inset(outer, e), inset(hole, -e), [inset(q, -e) for q in windows]
        P, T, count = [], [], 0
        m = len(b)
        for k in range(n):
            # the sector round window k: along the outer line from arm k to arm k + 1, in along that arm, back along the hole
            run = np.take(o, np.arange(k * m + 6, k * m + 6 + m + 1), 0, mode='wrap')
            near = np.take(i, np.arange(k * 4 + 2, k * 4 + 7), 0, mode='wrap')[::-1]
            ring = np.concatenate([run, near])
            t = zipped(ring, ws[k], ws[k].mean(0))
            P += [ring, ws[k]]
            T.append(t + count)
            count += len(ring) + len(ws[k])
        P, T = put(np.concatenate(P), at), np.concatenate(T)
        a, b_, c_ = (P[T[:, q]] for q in range(3))
        if (np.cross(b_ - a, c_ - a)[:, 0].sum()) * normal < 0:
            T = T[:, ::-1]
        return P, np.broadcast_to([normal, 0.0, 0.0], P.shape).copy(), T

    def wall(p, q, at, to, nx):
        """a strip between two closed lines, its light from the lines' own normals leaning by nx"""
        d = np.roll(p, -1, 0) - np.roll(p, 1, 0)
        d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-12)
        n2 = np.stack([d[:, 1], -d[:, 0]], 1)
        N = np.concatenate([np.full((len(p), 1), nx), turned(n2, phase) * math.sqrt(1 - nx * nx)], 1)
        i = np.arange(len(p))
        j = (i + 1) % len(p)
        P = np.concatenate([put(p, at), put(q, to)])
        T = np.concatenate([np.stack([i, j, j + len(p)], 1), np.stack([i, j + len(p), i + len(p)], 1)])
        g = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
        N = np.concatenate([N, N])
        if (g * N[T[:, 0]]).sum() < 0:
            T = T[:, ::-1]
        return P, N, T

    soup.add(mat, face(front, bevel, out), node=node, group='discs')
    soup.add(mat, face(back, 0.0, -out), node=node, group='discs')
    for p in [outer] + [q[::-1] for q in [hole] + windows]:
        soup.add(mat, wall(inset(p, bevel), p, front, front - out * bevel, out * 0.70), node=node, group='discs')
        soup.add(mat, wall(p, p, front - out * bevel, back, 0.0), node=node, group='discs')
    for k in range(n if bobbins else 0):
        a = phase + k * s
        at = np.array([x, math.cos(a) * r_bob, math.sin(a) * r_bob])
        soup.add('bobbin', pk.lathe([(0.0082, 0.0), (0.0082, 0.0046), (0.0074, 0.0052), (0.0048, 0.0052), (0.0040, 0.0036), (0.0, 0.0036)], at, (out, 0, 0), 14), node=node, group='discs')
    m, rb = bolts
    for k in range(m):
        a = phase + (k + 0.5) / m * 2 * math.pi
        at = np.array([x + out * thick / 2, math.cos(a) * rb, math.sin(a) * rb])
        soup.add('bolt', button(at, (out, 0, 0), 0.0062, 0.0050), node=node, group='discs')


def button(at, axis, r=0.0062, h=0.0045, n=12, socket=True):
    """a round-headed screw with its socket"""
    p = [(r, -0.002), (r, h * 0.35), (r * 0.80, h * 0.86), (r * 0.52, h)] + ([(r * 0.46, h), (r * 0.40, h * 0.42), (0.0, h * 0.42)] if socket else [(0.0, h * 1.02)])
    return pk.lathe(p, at, axis, n)


def hexagon(at, axis, r=0.007, h=0.005, washer=0.0, up=(0, 1, 0)):
    """a hexagon head (r: half its width over the corners), on a washer if told"""
    e1, e2, a = pk.basis(axis, up)
    t = np.arange(6) * math.pi / 3
    q = np.stack([np.cos(t), np.sin(t)], 1)
    at = np.asarray(at, float)
    place = lambda u, v, w: at + u[:, None] * e1 + v[:, None] * e2 + w[:, None] * a
    parts = [fk.prism(q * r, washer * 0.3 - 0.0005, h + washer * 0.3, place, r=0.0007, flat=False)]
    if washer:
        parts.append(pk.lathe([(r * 1.42, 0.0), (r * 1.42, washer * 0.3), (0.0, washer * 0.3)], at, a, 16))
    return pk.join(parts)


def caliper(soup, node, at, along, out, thick, pistons, length=0.150, width=0.052, mat='caliper', disc_x=0.0, step=0.0032, mirror=False, lugs=((-0.052, 0.034), (0.050, 0.036)), both=False, half=0.040):
    """
    A fixed brake caliper astride a disc: at = its middle on the disc, along = the way the disc runs through it, out = the
    bike's outside there (±x), pistons = [(place along, radius)]; thick = how far its outer half stands off the disc's face
    """
    a, o = c.unit(along), c.unit(out)
    n = c.unit(np.cross(a, o))                                                 # towards the disc's rim or its hub …
    if n @ np.array([0, at[1], at[2]]) < 0 and False:
        n = -n
    at = np.asarray(at, float)
    inv = np.stack([a, n, o])

    def f(P):
        q = (P - at) @ inv.T
        u, v, w = q[:, 0], q[:, 1], q[:, 2]
        # the body: a bar with a bulge for every piston, narrower between them
        body = 1e9 * np.ones(len(q))
        for s, r in pistons:
            body = np.minimum(body, np.hypot(u - s, v - 0.002) - (r + 0.0045))
        core = c.flat2(u, v, [(-length / 2, -width * 0.30), (-length / 2 + 0.012, -width * 0.44), (length / 2 - 0.012, -width * 0.44), (length / 2, -width * 0.30),
                              (length / 2, width * 0.34), (length / 2 - 0.014, width * 0.46), (-length / 2 + 0.014, width * 0.46), (-length / 2, width * 0.34)])
        outline = c.smin(core, body, 0.010)
        d = c.slab(outline, w, 0.0055, thick - 0.007, 0.005)
        for s, r in pistons:
            d = c.smin(d, c.pin(q, (s, 0.002, 0.004), (s, 0.002, thick), r, 0.0045), 0.007)
        inner = c.slab(outline + 0.004, w, -half, -0.0055, 0.006)
        bridge = c.slab(c.flat2(u, v, [(-length / 2, width * 0.18), (length / 2, width * 0.18), (length / 2 - 0.006, width * 0.52), (-length / 2 + 0.006, width * 0.52)]), w, -half + 0.004, thick - 0.012, 0.005)
        window = c.block(q, (0, width * 0.42, 0.0), (length * 0.46, width * 0.6, 0.020), 0.004)
        d = c.smin(c.smin(d, inner, 0.004), c.cut(bridge, window, 0.003), 0.006)
        for s, v1 in lugs:
            d = c.smin(d, c.cone(q, (s, 0.010, 0.012), (s, v1, 0.012), 0.0115), 0.010)
            d = c.smin(d, c.pin(q, (s, v1, 0.002), (s, v1, 0.024), 0.0115, 0.0015), 0.004)
        return d

    r = 0.12
    B = np.abs(inv.T) @ np.array([length / 2 + 0.02, width / 2 + 0.035, max(thick, half) + 0.012])
    c.cast(soup, mat, f, at - B, at + B, step, node=node, group='brakes', both=both, mirror=mirror, name=f'{node} caliper')
    put = lambda m, p: soup.add(m, p, node=node, group='brakes', both=both, mirror=mirror)
    W = lambda u, v, w: at + u * a + v * n + w * o
    for s, v1 in lugs:
        put('bolt', hexagon(W(s, v1, 0.0238), o, 0.0085, 0.0070, 0.004))
    for s in (-length / 2 + 0.010, length / 2 - 0.010):
        put('bolt', button(W(s, 0.0, thick - 0.0085), o, 0.0060, 0.0040))
    put('steel', pk.lathe([(0.0032, 0.0), (0.0032, 0.012), (0.0022, 0.013), (0.0022, 0.018), (0.0, 0.018)], W(length / 2 - 0.004, width * 0.30, thick - 0.018), c.unit(a + 0.3 * o), 8))
    for s in (-0.020, 0.020):
        put('steel', pk.tube([W(s, width * 0.34, -0.020), W(s, width * 0.34, 0.018)], 0.0024, 8))
    return W


# ---------------------------------------------------------------------------------------------------- the front end

class Front:
    """the steering's geometry: wheelbase, the front wheel's radius, rake (degrees), the legs' x, offset (axis to legs, metres ahead)"""

    def __init__(self, base, R, rake, trail, leg_x):
        a = math.radians(rake)
        self.axis = np.array([0.0, math.cos(a), -math.sin(a)])
        self.ahead = np.array([0.0, math.sin(a), math.cos(a)])
        self.axle = np.array([0.0, R, base / 2])
        self.offset = (R * math.tan(a) - trail) * math.cos(a)                  # from the steering axis to the axle, square to it
        self.x = leg_x

    def leg(self, s, side=1, ahead=0.0, x=0.0):
        """a point s metres up a fork leg from the axle"""
        return self.axle + self.axis * s + self.ahead * ahead + np.array([side * (self.x + x), 0, 0])

    def at_y(self, y):
        return (y - self.axle[1]) / self.axis[1]

    def stem(self, s):
        return self.axle - self.ahead * self.offset + self.axis * s

    def local(self, P):
        """the node `steer`'s own frame: its origin on the steering axis, +Y along it"""
        return (np.asarray(P, float) - self.head) @ np.stack([np.array([1.0, 0, 0]), self.axis, self.ahead], 1)

    def turned(self, N):
        return np.asarray(N, float) @ np.stack([np.array([1.0, 0, 0]), self.axis, self.ahead], 1)


def fork(soup, F, tube, sleeve, seal, top, r_in=0.0215, r_out=0.0270, looks=('fork_in', 'fork_out', 'fork_cap'), collar=0.0305):
    """upside-down fork legs: the slider from s = tube, the outer tubes from `seal` to `top` (metres up the leg from the axle), sleeve = where the outer tube steps"""
    for side in (1,):
        o = F.leg(0.0, side)
        add = lambda m, p, n=28: soup.add(m, pk.lathe(p, o, F.axis, n), node='steer', group='fork', both=True)
        add(looks[0], [(r_in, tube), (r_in, seal + 0.004)])
        add('rubber', [(r_in, seal - 0.0045), (r_in + 0.0035, seal - 0.004), (r_in + 0.0050, seal)])
        add(looks[1], [(r_in + 0.002, seal), (collar - 0.0012, seal), (collar, seal + 0.0014), (collar, seal + 0.030), (collar - 0.0012, seal + 0.0315), (r_out + 0.0002, seal + 0.034), (r_out, seal + 0.040), (r_out, sleeve), (r_out + 0.0012, sleeve + 0.012), (r_out + 0.0012, top)])
        add(looks[2], [(r_out + 0.0012, top), (r_out + 0.0012, top + 0.002), (r_out - 0.0010, top + 0.0045), (0.0190, top + 0.0045), (0.0180, top + 0.0062), (0.0120, top + 0.0062), (0.0115, top + 0.0052), (0.0052, top + 0.0052), (0.0052, top + 0.0100), (0.0, top + 0.0100)])
        soup.add('fork_ring', pk.lathe([(0.0185, 0.0), (0.0185, 0.0016), (0.0125, 0.0016)], o + F.axis * (top + 0.0050), F.axis, 6), node='steer', group='fork', both=True)


def yoke(soup, F, s, thick, leg_r, mat='yoke', stem_r=0.026, web=0.030, step=0.004, pocket=True, front=0.0, stem=True, group='yokes', behind=0.0):
    """a fork yoke, s = its middle up the legs: a ring round each leg, one round the stem, webs between them"""
    L, S = F.leg(s), F.stem(s)
    legs = [L, L * (-1, 1, 1)]
    A = np.stack([np.array([1.0, 0, 0]), F.axis, F.ahead])
    C = S * 1.0
    toward = (L - C) @ A.T

    def f(P):
        q = (P - C) @ A.T
        u, h, v = np.abs(q[:, 0]), q[:, 1], q[:, 2]
        lx, lz = toward[0], toward[2]
        ring = np.hypot(u - lx, v - lz) - (leg_r + 0.0075)
        hub = np.hypot(u, v) - stem_r
        d = np.array([lx, lz])
        t = np.clip((u * lx + v * lz) / (d @ d), 0, 1)
        bar = np.hypot(u - t * lx, v - t * lz + 0.006 * np.sin(math.pi * t)) - web / 2
        two = c.smin(c.smin(ring, bar, 0.020), hub, 0.022)
        out = c.slab(two, h, -thick / 2, thick / 2, 0.0030)
        if pocket:
            hole = c.smax(np.abs(np.hypot(u - t * lx, v - t * lz) - 0) - web / 2 + 0.0075, 0.30 - t, 0.004) if False else np.maximum(bar + 0.0085, np.maximum(0.030 - u, u - lx + leg_r + 0.014))
            out = c.smax(out, -c.slab(hole, h, thick / 2 - 0.006, thick, 0.002), 0.002)
        # the split of the clamp and its ears
        ear = c.block(np.stack([u, h, v], 1), (lx + 0.004, 0, lz - leg_r - 0.0125 + 2 * behind * (leg_r + 0.0125)), (0.026, thick * 0.86, 0.018), 0.004)
        out = c.smin(out, ear, 0.006)
        out = np.maximum(out, leg_r - np.hypot(u - lx, v - lz))
        return np.maximum(out, 0.0011 - np.abs(u - lx - 0.004) if False else out)

    B = np.array([F.x + leg_r + 0.02, 0.075 + thick, 0.075 + thick])
    m = (L * (0, 1, 1) + S) / 2
    c.cast(soup, mat, f, m - B, m + B, step, node='steer', group=group, name=f'yoke {s:.2f}')
    for side in (1, -1):
        e = F.leg(s, side, -leg_r - 0.0125, 0.017)
        soup.add('bolt', button(e, (side, 0, 0), 0.0060, 0.0050), node='steer', group=group)
    if stem:
        soup.add('steel', pk.lathe([(0.0155, 0.0), (0.0155, 0.0045), (0.0140, 0.0060), (0.0100, 0.0060), (0.0095, 0.0030), (0.0, 0.0030)], S + F.axis * thick / 2, F.axis, 6), node='steer', group=group)


def grip(soup, a, b, r=0.0165, mat='grip', end='bar_end', weight=(0.0165, 0.030), node='steer', both=True, flange=True, mirror=False):
    """a handlebar rubber from a (inside) to b with its flange, and the bar's weight beyond it: ribs that go round slantwise are in the picture `grip`"""
    a, b = np.asarray(a, float), np.asarray(b, float)
    u = c.unit(b - a)
    L = float(np.linalg.norm(b - a))
    pr = ([(r * 0.9, 0.0), (r + 0.0062, 0.0002), (r + 0.0066, 0.0020), (r + 0.0050, 0.0036)] if flange else [(r * 0.9, 0.0)]) + [(r - 0.0004, 0.0052), (r, 0.012), (r - 0.0004, L * 0.35), (r, L * 0.62), (r + 0.0004, L - 0.004), (r - 0.001, L)]
    pr = np.array(pr)
    P, N, T, uv = fk.turn(pr, a, u, 24, vs=np.clip(pr[:, 1] / L, 0, 1))
    soup.add(mat, (P, N, T), uv, node=node, group='bars', both=both, mirror=mirror)
    w, l = weight
    soup.add(end, pk.lathe([(0.0125, -0.001), (0.0125, 0.0025), (w - 0.0015, 0.0030), (w, 0.0045), (w, l - 0.0035), (w - 0.003, l), (0.0062, l), (0.0056, l - 0.0035), (0.0, l - 0.0035)], b, u, 24), node=node, group='bars', both=both, mirror=mirror)
    return u


def lever(soup, pivot, way, mat='lever', node='steer', mirror=False, both=False, wide=0.0165, thick=0.0085, up=(0, 1, 0), ball=0.0078, step=0.0030):
    """a hand lever: a flat forged blade from its pivot along the points `way` to a ball"""
    p = c.Path(np.concatenate([[pivot], way]), up=up)
    n = len(way) + 1
    W = np.interp(np.linspace(0, 1, n), [0, 0.12, 0.35, 0.9, 1], [0.022, 0.020, wide, wide * 0.72, wide * 0.62])
    H = np.interp(np.linspace(0, 1, n), [0, 0.15, 0.4, 1], [0.0120, 0.0105, thick, thick * 0.85])
    way = np.asarray(way, float)

    def f(P):
        d = c.beam(P, p, W, H, 0.0036)
        d = c.smin(d, c.ball(P, way[-1], ball), 0.006)
        return c.smin(d, c.pin(P, np.asarray(pivot) - 0.0075 * np.asarray(up), np.asarray(pivot) + 0.0075 * np.asarray(up), 0.0115, 0.002), 0.004)

    q = np.concatenate([[pivot], way])
    c.cast(soup, mat, f, q.min(0) - 0.02, q.max(0) + 0.02, step, node=node, group='bars', mirror=mirror, both=both, name='lever')
    soup.add('bolt', button(np.asarray(pivot) + 0.0075 * np.asarray(up), up, 0.0060, 0.0030), node=node, group='bars', mirror=mirror, both=both)
    return p


def pipe(soup, mat, pts, r, n=12, node='body', group='pipes', mirror=False, both=False, per=0.010, caps=False):
    """a hose or a pipe through points"""
    p = c._catmull(np.asarray(pts, float), max(8, int(sum(np.linalg.norm(np.diff(np.asarray(pts, float), axis=0), axis=1)) / per)))
    if np.ndim(r):
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
        k = np.array([s[np.argmin(np.linalg.norm(p - q, axis=1))] for q in np.asarray(pts, float)])
        r = np.interp(s, k, r)
    soup.add(mat, pk.tube(p, r, n, caps=caps), node=node, group=group, mirror=mirror, both=both)
    return p


# ---------------------------------------------------------------------------------------------------- the drive

PITCH = 0.015875


def sprocket(soup, node, x, teeth, thick=0.0066, mat='sprocket', window=(5, 0.040, 0.078, 0.020), bore=0.034, out=1, bolts=True, step=0.0032):
    """a chain wheel: its toothed rim and the plate with windows (n, inner radius, outer radius, arm)"""
    r = PITCH / (2 * math.sin(math.pi / teeth))
    k = 8
    a = np.arange(teeth * k) / (teeth * k) * 2 * math.pi
    q = np.abs(((np.arange(teeth * k) / k) % 1.0) - 0.5) * 2                 # 1 in a gap, 0 on a tooth's tip
    ro = r + 0.0066 - 0.0112 * sk.ramp(0.18, 0.86, q)
    ri = r - 0.0135
    ring = np.stack([0 * a, np.cos(a), np.sin(a)], 1)
    m = len(a)
    i = np.arange(m)
    j = (i + 1) % m
    for s in (-1, 1):
        P = np.concatenate([ring * ri, ring * ro[:, None]]) + np.array([x + s * thick / 2, 0, 0]) + np.concatenate([np.zeros((m, 3)), np.array([-s * 0.0012, 0, 0]) * np.ones((m, 1))])
        T = np.concatenate([np.stack([i, j, j + m], 1), np.stack([i, j + m, i + m], 1)])
        n = np.cross(P[T[0, 1]] - P[T[0, 0]], P[T[0, 2]] - P[T[0, 0]])
        soup.add(mat, (P, np.broadcast_to([float(s), 0, 0], P.shape), T if n[0] * s > 0 else T[:, ::-1]), node=node, group='drive')
    E = np.concatenate([ring * ro[:, None] + np.array([x - thick / 2 + 0.0012, 0, 0]), ring * ro[:, None] + np.array([x + thick / 2 - 0.0012, 0, 0])])
    T = np.concatenate([np.stack([i, i + m, j + m], 1), np.stack([i, j + m, j], 1)])
    n = np.cross(E[T[0, 1]] - E[T[0, 0]], E[T[0, 2]] - E[T[0, 0]])
    soup.add(mat, (E, np.concatenate([ring, ring]), T if n @ ring[0] > 0 else T[:, ::-1]), node=node, group='drive')
    w, w0, w1, arm = window
    s = 2 * math.pi / w

    def f(P):
        rr, aa = np.hypot(P[:, 1], P[:, 2]), np.arctan2(P[:, 2], P[:, 1])
        b = (aa + s / 2) % s - s / 2
        d = np.maximum(rr - ri - 0.002, bore - rr)
        hole = c.smax(c.smax(arm / 2 - np.sin(np.abs(b)) * rr, rr - w1, 0.010), w0 - rr, 0.008)
        return c.slab(np.maximum(d, -hole), P[:, 0], x - thick / 2 + 0.0004, x + thick / 2 - 0.0004, 0.001)

    R = ri + 0.006
    c.cast(soup, mat, f, (x - thick, -R, -R), (x + thick, R, R), step, node=node, group='drive', name=f'{node} sprocket')
    for k in range(w if bolts else 0):
        a = k * s
        soup.add('bolt', hexagon((x + out * thick / 2, math.cos(a) * 0.052, math.sin(a) * 0.052), (out, 0, 0), 0.0085, 0.0070, 0.005), node=node, group='drive')
    return r


def chain(soup, x, front, r1, rear, r2, mat='chain', pins='chain_pin', node='body', sag=0.006, out=1):
    """
    A roller chain round two wheels (centres (y, z), pitch radii): links of two plates, inner and outer in turn. The plates'
    narrow sides take their faces' normals: thinner than a pixel at the distance bikes are seen from.
    """
    f, b = np.asarray(front, float)[::-1], np.asarray(rear, float)[::-1]       # as (z, y)
    d = f - b
    L = np.linalg.norm(d)
    u = d / L
    v = np.array([-u[1], u[0]])                                               # square to it, upwards for a chain that runs ahead
    if v[1] < 0:
        v = -v
    k = (r2 - r1) / L
    up, dn = v * math.sqrt(1 - k * k) + u * k, -v * math.sqrt(1 - k * k) + u * k
    way = []
    arc = lambda c_, r, a, b_, n: [c_ + r * (w / np.linalg.norm(w)) for w in (a * (1 - t) + b_ * t for t in np.linspace(0, 1, n))]
    run = lambda p, q, s: [p * (1 - t) + q * t + np.array([0, -s * 4 * t * (1 - t)]) for t in np.linspace(0, 1, 40)[1:-1]]
    way += run(b + up * r2, f + up * r1, 0.002)
    way += arc(f, r1, up, u, 14)[:-1] + arc(f, r1, u, dn, 14)
    way += run(f + dn * r1, b + dn * r2, sag)
    way += arc(b, r2, dn, -u, 24)[:-1] + arc(b, r2, -u, up, 24)
    way = np.array(way)
    way = np.concatenate([way, way[:1]])
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(way, axis=0), axis=1))])
    n = int(round(s[-1] / PITCH / 2)) * 2
    q = np.arange(n + 1) / n * s[-1]
    J = np.stack([np.interp(q, s, way[:, 0]), np.interp(q, s, way[:, 1])], 1)[:-1]
    K = np.roll(J, -1, 0)
    t = (K - J) / np.linalg.norm(K - J, axis=1)[:, None]
    m = np.stack([-t[:, 1], t[:, 0]], 1)
    r, waist = 0.0074, 0.0056
    m_ = 4
    a = np.linspace(math.pi / 2, 3 * math.pi / 2, m_)
    left = np.stack([np.cos(a), np.sin(a)], 1) * r                            # round the first pin
    shape = np.concatenate([[(0.5, waist)], left, [(0.5, -waist)], -left])     # (along: the first number × pitch where it is 0.5)
    base = np.concatenate([[1], np.zeros(m_), [1], np.full(m_, 2)]).astype(int)
    W = np.linalg.norm(K - J, axis=1)
    o = np.where(base == 2, 1.0, 0.0)[None] * W[:, None] + np.where(base == 1, 0.5 * W[:, None], shape[None, :, 0])
    y = shape[None, :, 1]
    Q = J[:, None] + t[:, None] * o[..., None] + m[:, None] * y[..., None]     # links × outline × (z, y)
    h = len(shape)
    outer = np.arange(n) % 2 == 0
    P, N, T, base_i = [], [], [], 0
    fan = np.array([(0, i, i + 1) for i in range(1, h - 1)])
    for side in (-1, 1):
        for thick_out, mask in ((0.0098, outer), (0.0074, ~outer)):
            xo = x + side * thick_out
            xi = x + side * (thick_out - 0.0022)
            k_ = np.nonzero(mask)[0]
            A = np.concatenate([np.full((len(k_), h, 1), xo), Q[k_][..., ::-1]], -1)
            B = np.concatenate([np.full((len(k_), h, 1), xi), Q[k_][..., ::-1]], -1)
            V = np.concatenate([A, B], 1).reshape(-1, 3)
            i = np.arange(h)
            j = (i + 1) % h
            tt = np.concatenate([fan, np.stack([i, i + h, j + h], 1), np.stack([i, j + h, j], 1)])
            e = np.cross(V[fan[0, 1]] - V[fan[0, 0]], V[fan[0, 2]] - V[fan[0, 0]])
            if e[0] * side < 0:
                tt = np.concatenate([tt[:h - 2][:, ::-1], tt[h - 2:]])
            n1 = np.cross(V[tt[h, 1]] - V[tt[h, 0]], V[tt[h, 2]] - V[tt[h, 0]])
            mid = V[:h].mean(0)
            if n1 @ (V[tt[h]].mean(0) - mid) < 0:
                tt = np.concatenate([tt[:h - 2], tt[h - 2:][:, ::-1]])
            if side != out:                                                    # the plates' thickness only where the chain is seen from
                tt = tt[:h - 2]
            T.append((tt[None] + (np.arange(len(k_)) * 2 * h)[:, None, None]).reshape(-1, 3) + base_i)
            P.append(V)
            N.append(np.broadcast_to([float(side), 0, 0], V.shape))
            base_i += len(V)
    soup.add(mat, (np.concatenate(P), np.concatenate(N), np.concatenate(T)), node=node, group='chain')
    # rollers: dark, seen from above and below between the plates
    g = 6
    a = np.arange(g) / g * 2 * math.pi
    R = np.stack([np.cos(a), np.sin(a)], 1) * 0.0050
    V = (J[:, None] + R[None])[..., ::-1]
    A = np.concatenate([np.concatenate([np.full((n, g, 1), x + s_ * 0.0055), V], -1) for s_ in (-1, 1)], 1).reshape(-1, 3)
    i = np.arange(g)
    j = (i + 1) % g
    tt = np.concatenate([np.stack([i, i + g, j + g], 1), np.stack([i, j + g, j], 1)])
    e = np.cross(A[tt[0, 1]] - A[tt[0, 0]], A[tt[0, 2]] - A[tt[0, 0]])
    nr = np.concatenate([np.zeros((g, 1)), R[:, ::-1] / 0.0050], 1)
    if e @ nr[0] < 0:
        tt = tt[:, ::-1]
    soup.add('roller', (A, np.tile(np.concatenate([nr, nr]), (n, 1)), (tt[None] + (np.arange(n) * 2 * g)[:, None, None]).reshape(-1, 3)), node=node, group='chain')
    # the pins' ends on the seen side
    a = np.arange(6) / 6 * 2 * math.pi
    R = np.stack([np.cos(a), np.sin(a)], 1) * 0.0029
    V = np.concatenate([np.full((n, 6, 1), x + out * 0.0106), (J[:, None] + R[None])[..., ::-1]], -1).reshape(-1, 3)
    tt = np.array([(0, i, i + 1) for i in range(1, 5)])
    e = np.cross(V[tt[0, 1]] - V[tt[0, 0]], V[tt[0, 2]] - V[tt[0, 0]])
    tt = tt if e[0] * out > 0 else tt[:, ::-1]
    soup.add(pins, (V, np.broadcast_to([float(out), 0, 0], V.shape), (tt[None] + (np.arange(n) * 6)[:, None, None]).reshape(-1, 3)), node=node, group='chain')
    return n

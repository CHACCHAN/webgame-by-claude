"""
What kitchens, households and builders put out: beer crates, barrels, tubs, refuse bags and the net over them, boxes, the
bin beside a drinks machine, cones and their bars, the rubber poles on a traffic island. Sizes: `kinds.ts`.
"""
import math

import numpy as np

from thing_kit import BOLT, CUT, RETRO, SHIFT, TINT, Geo, spline, spot, smooth, turn, unit


#: the window in each side of a crate: left, top, right, foot as shares of the side (the painter of the picture has the
#: same numbers: from a few metres on the bottles behind it are only painted), and how much its corners are cut (m)
WINDOW, CUT_OFF = (0.20, 0.14, 0.80, 0.47), 0.018
CRATE = (0.448, 0.314, 0.365)


def _wall(g, w, h, cell, flags, t):
    """a crate's side about its foot's middle, seen from +z: a panel with a window in it, `t` thick, its inner face too"""
    l, up, r, lo = WINDOW
    xs = [-w / 2, w * (l - 0.5), w * (r - 0.5), w / 2]
    ys = [h, h * (1 - up), h * (1 - lo), 0.0]
    c = CUT_OFF
    uv = lambda x, y: (0.5 + x / w, 1 - y / h)
    # outside and inside: over, under, beside the window, and its four corners
    for side in (1, -1):
        z = 0.0 if side > 0 else -t
        f = flags if side > 0 else TINT
        def face(P):
            P = P if side > 0 else P[::-1]
            Q = np.array([(x, y, z) for x, y in P])
            U = spot(cell if side > 0 else 'crateend', *np.array([uv(x, y) if side > 0 else (0.05, 0.02 + 0.03 * y / h) for x, y in P]).T)
            k = np.arange(1, len(P) - 1)
            fan = lambda A: np.stack([np.repeat(A[:1], len(k), 0), A[k], A[k + 1]], 1)
            g.tris(fan(Q), np.broadcast_to([0, 0, float(side)], (len(k), 3, 3)), fan(U), f)
        face([(xs[0], ys[0]), (xs[0], ys[1]), (xs[3], ys[1]), (xs[3], ys[0])])
        face([(xs[0], ys[2]), (xs[0], ys[3]), (xs[3], ys[3]), (xs[3], ys[2])])
        face([(xs[0], ys[1]), (xs[0], ys[2]), (xs[1], ys[2]), (xs[1], ys[1])])
        face([(xs[2], ys[1]), (xs[2], ys[2]), (xs[3], ys[2]), (xs[3], ys[1])])
        face([(xs[1], ys[1]), (xs[1], ys[1] - c), (xs[1] + c, ys[1])])
        face([(xs[2], ys[1]), (xs[2] - c, ys[1]), (xs[2], ys[1] - c)])
        face([(xs[1], ys[2]), (xs[1] + c, ys[2]), (xs[1], ys[2] + c)])
        face([(xs[2], ys[2]), (xs[2], ys[2] + c), (xs[2] - c, ys[2])])
    # the window's own edges
    ring = [(xs[1] + c, ys[1]), (xs[1], ys[1] - c), (xs[1], ys[2] + c), (xs[1] + c, ys[2]), (xs[2] - c, ys[2]), (xs[2], ys[2] + c), (xs[2], ys[1] - c), (xs[2] - c, ys[1])]
    for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1]):
        g.quad((x1, y1, 0), (x1, y1, -t), (x0, y0, -t), (x0, y0, 0), 'crateend', TINT, rect=(0.1, 0.02, 0.9, 0.05))


def crate(g, L):
    """for 20 large bottles, 448 × 314 × 365 mm: posts at its corners, a rim, in each side a window over the maker's name"""
    w, h, d = CRATE
    lip = 0.007 if L == 0 else 0.0
    F = TINT | SHIFT
    x, z = w / 2 - lip, d / 2 - lip
    t = 0.011
    if L == 0:
        for turned, wide, off, cell, f in ((0, 2 * x, z, 'crate0', F), (2, 2 * x, z, 'crate0', F), (1, 2 * z, x, 'crateend', TINT), (3, 2 * z, x, 'crateend', TINT)):
            R = turn(0, turned * math.pi / 2)
            with g.at(R @ np.array([0, 0, off]), R):
                _wall(g, wide, h, cell, f, t)
        plain = (0.05, 0.02, 0.95, 0.06)
        # what stands proud of the walls: a rim at its head and foot, a belt under the windows, the four corner posts
        for y, high in ((h - 0.013, 0.026), (0.013, 0.022), (h * (1 - 0.505), 0.009)):
            for s in (1, -1):
                g.box((0, y, s * (d / 2 - 0.0045)), (w, high, 0.009), 'crateend', TINT, bevel=0.0025, rect=plain)
                g.box((s * (w / 2 - 0.0045), y, 0), (0.009, high, d - 0.018), 'crateend', TINT, bevel=0.0025, rect=plain)
        for sx in (1, -1):
            for sz in (1, -1):
                g.box((sx * (w / 2 - 0.015), h / 2, sz * (d / 2 - 0.004)), (0.024, h - 0.05, 0.008), 'crateend', TINT, bevel=0.002, rect=plain, skip=('top', 'bottom'))
                g.box((sx * (w / 2 - 0.004), h / 2, sz * (d / 2 - 0.015)), (0.008, h - 0.05, 0.024), 'crateend', TINT, bevel=0.002, rect=plain, skip=('top', 'bottom'))
        # its floor, and the walls between the bottles
        g.quad((-x, 0.012, -z), (-x, 0.012, z), (x, 0.012, z), (x, 0.012, -z), 'crateend', TINT, rect=(0.1, 0.6, 0.9, 0.85), N=(0, 1, 0))
        for k in range(1, 5):
            a = -0.205 + 0.082 * k
            g.quad((a, 0.15, z), (a, 0.012, z), (a, 0.012, -z), (a, 0.15, -z), 'crateend', TINT, rect=(0.1, 0.6, 0.9, 0.85), two=True)
        for k in range(1, 4):
            a = -0.164 + 0.082 * k
            g.quad((-x, 0.15, a), (-x, 0.012, a), (x, 0.012, a), (x, 0.15, a), 'crateend', TINT, rect=(0.1, 0.6, 0.9, 0.85), two=True)
    else:
        sides = {'front': ('crate0', F), 'back': ('crate0', F), 'left': ('crateend', TINT), 'right': ('crateend', TINT)}
        g.box((0, h / 2, 0), (w, h, d), 'crateend', TINT, faces=sides, skip=('top', 'bottom'))
    # the rim from above, and from a few metres on the walls inside down to the bottles
    o = [(-w / 2, d / 2), (w / 2, d / 2), (w / 2, -d / 2), (-w / 2, -d / 2)]
    e = lip + t
    i = [(-w / 2 + e, d / 2 - e), (w / 2 - e, d / 2 - e), (w / 2 - e, -d / 2 + e), (-w / 2 + e, -d / 2 + e)]
    deep = 0.14 if L < 2 else 0.004
    for k in range(4):
        m = (k + 1) % 4
        a, c, q, f = (o[k][0], h, o[k][1]), (o[m][0], h, o[m][1]), (i[m][0], h, i[m][1]), (i[k][0], h, i[k][1])
        g.quad(f, a, c, q, 'crateend', TINT, rect=(0.1, 0.02, 0.9, 0.05), N=(0, 1, 0))
        if L == 1:
            p, r = (i[k][0], h - deep, i[k][1]), (i[m][0], h - deep, i[m][1])
            g.quad(q, r, p, f, 'crateend', TINT, rect=(0.1, 0.02, 0.9, 0.06), open_=np.array([[0.9, 0.9], [0.3, 0.3]]))
    if L:
        y = h - deep
        g.quad((i[3][0], y, i[3][1]), (i[0][0], y, i[0][1]), (i[1][0], y, i[1][1]), (i[2][0], y, i[2][1]), 'cratetop', rect=(0, 0, 1, 1), N=(0, 1, 0), open_=0.75 if L == 2 else 0.35)


def bottles(g, L):
    """the empties in a crate: 633 ml, 287 mm high, ⌀ 75 mm; two are missing"""
    if L == 2:
        return
    w, h, d = CRATE
    if L == 1:
        y, e = h - 0.034, 0.018
        g.quad((-w / 2 + e, y, -d / 2 + e), (-w / 2 + e, y, d / 2 - e), (w / 2 - e, y, d / 2 - e), (w / 2 - e, y, -d / 2 + e), 'cratetop', N=(0, 1, 0), open_=0.8)
        return
    for i in range(5):
        for j in range(4):
            if (i * 7 + j * 3) % 11 == 4:
                continue
            outer = i in (0, 4) or j in (0, 3)
            c = (-0.164 + 0.082 * i, 0.012, -0.123 + 0.082 * j)
            prof = [(0.0365, 0.125), (0.0365, 0.170), (0.0300, 0.200), (0.0175, 0.236), (0.0145, 0.262), (0.0150, 0.287)] if outer else [(0.0240, 0.218), (0.0150, 0.250), (0.0150, 0.287)]
            g.lathe(prof, 7 if outer else 6, 'bottle', sharp=70, centre=c)
            a = np.linspace(0, 2 * math.pi, 6, endpoint=False)
            g.fan(np.stack([c[0] + 0.0150 * np.sin(a), np.full(6, c[1] + 0.287), c[2] + 0.0150 * np.cos(a)], 1), (0, 1, 0), 'black', open_=0.4)


def keg(g, L):
    """a steel barrel for beer, ⌀ 235 × 470 mm: two hoops to roll on, a collar with grips, the valve in its head"""
    seg = (28, 12, 6)[L]
    r = 0.112
    if L == 0:
        q = [(0.094, 0.002), (0.106, 0.0), (0.109, 0.006), (0.108, 0.030), (0.100, 0.042), (0.104, 0.052), (r, 0.066), (r, 0.142), (0.1175, 0.149), (0.1175, 0.163), (r, 0.170), (r, 0.290), (0.1175, 0.297), (0.1175, 0.311), (r, 0.318), (r, 0.386), (0.103, 0.402), (0.100, 0.410), (0.107, 0.420), (0.109, 0.462), (0.106, 0.470), (0.101, 0.468), (0.100, 0.424), (0.085, 0.416), (0.0, 0.424)]
    elif L == 1:
        q = [(0.106, 0.0), (0.108, 0.03), (r, 0.06), (r, 0.145), (0.117, 0.156), (r, 0.168), (r, 0.292), (0.117, 0.304), (r, 0.316), (r, 0.39), (0.104, 0.41), (0.108, 0.465), (0.100, 0.468), (0.098, 0.424), (0.0, 0.424)]
    else:
        q = [(0.108, 0.0), (0.114, 0.06), (0.114, 0.39), (0.108, 0.468), (0.095, 0.44), (0.0, 0.43)]
    g.lathe(q, seg, 'steel', sharp=34, repeat=1)
    if L < 2:
        g.lathe([(0.031, 0.418), (0.031, 0.436), (0.026, 0.441), (0.0, 0.441)], (14, 7)[L], 'black', sharp=30)
        # the grips cut through the collar
        for k in (0, math.pi):
            with g.at((0, 0, 0), turn(0, k + 0.4)):
                a = np.linspace(-0.42, 0.42, (7, 3)[L])
                P = np.stack([np.stack([0.1098 * np.sin(a), np.full(len(a), y), 0.1098 * np.cos(a)], 1) for y in (0.453, 0.430)])
                g.grid(P, 'black', open_=np.full(P.shape[:2], 0.3))


def bucket(g, L):
    """a lidded tub for kitchen waste, 75 l: ⌀ 0.5 × 0.64 m, two grips, a lid that locks under them"""
    seg = (28, 14, 7)[L]
    body = [(0.0, 0.0), (0.186, 0.0), (0.192, 0.008), (0.199, 0.10), (0.202, 0.104), (0.208, 0.20), (0.220, 0.40), (0.224, 0.404), (0.232, 0.515), (0.244, 0.520), (0.246, 0.545)] if L == 0 else [(0.188, 0.0), (0.208, 0.20), (0.232, 0.52), (0.246, 0.545)] if L == 1 else [(0.188, 0.0), (0.24, 0.54)]
    g.lathe(body, seg, 'lid', TINT_FLAT, sharp=30)
    top = [(0.232, 0.532), (0.258, 0.532), (0.260, 0.556), (0.252, 0.566), (0.236, 0.570), (0.222, 0.592), (0.160, 0.612), (0.075, 0.618), (0.0, 0.618)] if L == 0 else [(0.258, 0.532), (0.260, 0.558), (0.222, 0.592), (0.10, 0.617), (0.0, 0.618)] if L == 1 else [(0.258, 0.535), (0.22, 0.592), (0.0, 0.62)]
    g.lathe(top, seg, 'lid', TINT_FLAT, sharp=34)
    if L < 2:
        # the lid's grip
        g.tube(spline([(-0.062, 0.612, 0), (-0.052, 0.636, 0), (0, 0.642, 0), (0.052, 0.636, 0), (0.062, 0.612, 0)], (10, 4)[L]), 0.0085, (7, 4)[L], 'lid', TINT_FLAT)
        for s in (1, -1):
            g.tube(spline([(s * 0.232, 0.47, 0.062), (s * 0.268, 0.478, 0.05), (s * 0.272, 0.48, 0), (s * 0.268, 0.478, -0.05), (s * 0.232, 0.47, -0.062)], (10, 4)[L]), 0.0075, (7, 4)[L], 'lid', TINT_FLAT)
            g.box((s * 0.262, 0.545, 0), (0.014, 0.075, 0.055), 'lid', TINT_FLAT, bevel=0.004 if L == 0 else 0)


#: (a plastic whose picture has no weight of its own in it takes the thing's colour whole: the page multiplies)
TINT_FLAT = TINT


def bin_(g, L):
    """the box for empty bottles and tins beside a drinks machine: 0.38 × 0.38 × 1.05 m, two round holes in its slanted head"""
    w, d = 0.372, 0.372
    b = (0.016, 0.010, 0)[L]
    g.box((0, 0.42, 0), (w, 0.80, d), 'grey', TINT_FLAT, bevel=b, faces={'front': ('bin', SHIFT)}, skip=('top',))
    g.box((0, 0.012, 0), (w - 0.03, 0.024, d - 0.03), 'black', skip=('top',))
    # its head: higher behind than in front
    y0, yf, yb = 0.815, 0.945, 1.05
    x, z = w / 2, d / 2
    s = np.linspace(-1, 1, 2)
    corners = lambda k, e=0.0: [(-x - e, k, z + e), (x + e, k, z + e)]
    F, B = [(-x, y0, z), (x, y0, z), (x, yf, z), (-x, yf, z)], [(-x, y0, -z), (x, y0, -z), (x, yb, -z), (-x, yb, -z)]
    g.quad(F[3], F[0], F[1], F[2], 'grey', TINT_FLAT)
    g.quad(B[2], B[1], B[0], B[3], 'grey', TINT_FLAT)
    g.quad(F[2], F[1], B[1], B[2], 'grey', TINT_FLAT)
    g.quad(B[3], B[0], F[0], F[3], 'grey', TINT_FLAT)
    up = unit(np.cross(np.subtract(F[3], B[3]), np.subtract(B[2], B[3])))
    g.quad(B[3], F[3], F[2], B[2], 'grey', TINT_FLAT)
    if L < 2:
        g.box((0, y0 + 0.004, 0), (w + 0.012, 0.018, d + 0.012), 'black', bevel=0.004 if L == 0 else 0)
        a = math.atan2(yb - yf, d)
        for k in (1, -1):
            with g.at((k * 0.088, (yf + yb) / 2 + 0.002, 0.012), turn(a)):
                n = (18, 8)[L]
                g.lathe([(0.066, 0.0), (0.064, 0.007), (0.054, 0.007), (0.052, -0.004)], n, 'black', sharp=30)
                c = [(0.053 * math.sin(q), 0.0005, 0.053 * math.cos(q)) for q in np.linspace(0, 2 * math.pi, n, endpoint=False)]
                g.fan(c, (0, 1, 0), 'black', open_=0.12)


# ---- refuse
def _noise(a, y, seed):
    """a bag's bulges: slow ones round it, creases down from its knot"""
    r = np.random.default_rng(seed)
    out = np.zeros(np.broadcast(a, y).shape)
    for k, amp in ((2, 0.10), (3, 0.075), (5, 0.045), (7, 0.028), (11, 0.018)):
        p, q, s = r.uniform(0, 6.28), r.uniform(0, 6.28), r.uniform(2.0, 9.0)
        out += amp * np.sin(k * a + p + 1.3 * np.sin(y * s + q)) * (0.6 + 0.4 * np.sin(y * s * 1.7 + q))
    return out


def bag_shape(seed, slump):
    """r(angle, t) and y(t) of a bag: t = 0 its foot's middle … 1 the end of its ears"""
    prof = np.array([(0.0, 0.0), (0.12, 0.0), (0.195, 0.012), (0.236, 0.055), (0.250, 0.115), (0.244, 0.175), (0.215, 0.238), (0.160, 0.285), (0.090, 0.318), (0.034, 0.345), (0.030, 0.362), (0.052, 0.392), (0.066, 0.418)])
    prof = prof * [1 + 0.10 * slump, 1 - 0.16 * slump]
    return prof


def sack(g, L, seed=3, slump=0.0, size=1.0):
    n = (26, 11, 6)[L]
    prof = bag_shape(seed, slump)
    if L == 0:
        t = np.linspace(0, 1, 23)
    else:
        t = np.linspace(0, 1, 9) if L == 1 else np.array([0, 0.2, 0.45, 0.72, 1.0])
    s = np.linspace(0, 1, len(prof))
    r, y = np.interp(t, s, prof[:, 0]), np.interp(t, s, prof[:, 1])
    a = np.linspace(0, 2 * math.pi, n + 1)
    A, Y = np.meshgrid(a, y)
    R = np.repeat(r[:, None], n + 1, 1)
    up = Y / prof[:, 1].max()
    bulge = _noise(A, Y, seed) * smooth(0.0, 0.10, Y) * smooth(0.90, 0.72, up)
    ears = 0.55 * np.sin(2 * A + 0.7) * smooth(0.86, 1.0, up)
    pleats = 0.10 * np.sin(9 * A + 1.0) * smooth(0.62, 0.86, up) if L == 0 else 0
    # (what is in it pushes corners out of the film, and between them it falls in: no two points of it lie as a ball's would)
    dent = np.random.default_rng(seed + 40).uniform(-1, 1, R.shape) * smooth(0.02, 0.12, Y) * smooth(0.95, 0.7, up) * (0.075, 0.05, 0)[L]
    dent[:, -1] = dent[:, 0]
    R = R * (1 + bulge * 1.5 + dent + ears + pleats)
    lean = 0.05 * smooth(0.3, 1.0, up)
    P = np.stack([R * np.sin(A) * 1.02 + lean, Y * (1 + 0.5 * bulge) , R * np.cos(A) * 0.90 - 0.4 * lean], -1) * size
    # (v = 0 at the knot's ears, as it is painted)
    P = P[::-1]
    v = 1 - (np.concatenate([[0], np.cumsum(np.hypot(np.diff(r), np.diff(y)))]) / np.hypot(np.diff(r), np.diff(y)).sum())[::-1]
    U = spot('bag0', np.broadcast_to(np.linspace(0, 1, n + 1), (len(t), n + 1)), np.broadcast_to(1 - (1 - v)[:, None], (len(t), n + 1)))
    g.grid(P, 'bag0', SHIFT, uv=U)


#: the two bags: seed, how far slumped, size
BAGS = ((3, 0.0, 1.0), (8, 0.9, 0.92))
#: the bags under a net (`HEAP` in strew.ts, the same numbers): m to its left, ahead, size
HEAP = ((-0.68, 0.16, 1), (-0.22, 0.2, 1.08), (0.26, 0.17, 0.98), (0.7, 0.14, 1.04), (-0.45, -0.22, 0.94), (0.03, -0.24, 1), (0.5, -0.22, 0.96))


def _over(x, z):
    """how high the bags reach over these places: either shape, for the game lays now the one, now the other"""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    top = np.zeros(x.shape)
    for bag in BAGS:
        q = Geo()
        sack(q, 0, *bag)
        V = q.arrays()[0].reshape(-1, 3)
        for k, (bx, bz, s) in enumerate(HEAP):
            # (a little stouter than it is: its sides bulge out under what is seen of it from above)
            W = (V * [1.15 * s, 1.02 * s, 1.15 * s]) @ turn(0, k * 1.7).T + [bx, 0, bz]
            tree = BVHTree.FromPolygons([Vector(v) for v in W], [(3 * i, 3 * i + 1, 3 * i + 2) for i in range(len(W) // 3)], all_triangles=True)
            lo, hi = W.min(0), W.max(0)
            for j, i in np.argwhere((x > lo[0]) & (x < hi[0]) & (z > lo[2]) & (z < hi[2])):
                at = tree.ray_cast(Vector((x[j, i], 2, z[j, i])), Vector((0, -1, 0)))[0]
                if at:
                    top[j, i] = max(top[j, i], at[1])
    return top


def _drape(nx, nz, fine=4):
    """how high the net lies: over the bags, tight between them, down to the ground at its hem"""
    x, z = np.meshgrid(np.linspace(-1.05, 1.05, nx * fine + 1), np.linspace(-0.525, 0.525, nz * fine + 1))
    top = np.pad(_over(x, z), fine)
    # (the highest thing round each of its places: a knot's ears are thinner than its mesh here)
    floor = np.array([[top[j * fine:(j + 2) * fine + 1, i * fine:(i + 2) * fine + 1].max() for i in range(nx + 1)] for j in range(nz + 1)])
    x, z = x[::fine, ::fine], z[::fine, ::fine]
    floor = np.maximum(floor + 0.006, 0.012)
    y = floor.copy()
    hem = (np.abs(x) > 1.0) | (np.abs(z) > 0.50)
    for _ in range(420):
        m = y.copy()
        m[1:-1, 1:-1] = 0.25 * (y[2:, 1:-1] + y[:-2, 1:-1] + y[1:-1, 2:] + y[1:-1, :-2]) - 0.0035
        m[0, 1:-1], m[-1, 1:-1] = 0.5 * (y[0, 2:] + y[0, :-2]), 0.5 * (y[-1, 2:] + y[-1, :-2])
        y = np.maximum(m, floor)
        y[hem] = 0.012
    return x, y, z


_FINE = []


def net(g, L):
    """the ward's net against the crows over seven bags"""
    nx, nz = ((42, 21), (20, 10), (8, 4))[L]
    if not _FINE:
        _FINE.append(np.stack(_drape(42, 21), -1))
    fine = _FINE[0]
    ti, tj = np.linspace(0, 42, nx + 1), np.linspace(0, 21, nz + 1)
    P = _sample(fine, ti, tj)
    # (a coarser one still lies over the bags: its corners are lifted by what it cuts off beside them)
    u, v = np.linspace(0, nx, 43), np.linspace(0, nz, 22)
    for _ in range(4 if L else 0):
        cut = np.maximum(0, fine[..., 1] - _sample(P, u, v)[..., 1])
        for j in range(1, nz):
            for i in range(1, nx):
                by = np.ix_(np.abs(v - j) < 1, np.abs(u - i) < 1)
                P[j, i, 1] = min(P[j, i, 1] + 0.5 * cut[by].max(), max(P[j, i, 1], fine[..., 1][by].max() + 0.02))
    # (its hem is no ruler's line)
    P[..., 2] += 0.03 * np.sin(P[..., 0] * 5.1) * np.abs(P[..., 2]) / 0.525
    P[..., 0] += 0.03 * np.sin(P[..., 2] * 7.0 + 1.0) * np.abs(P[..., 0]) / 1.05
    _meshed(g, P, nx, nz)


def _meshed(g, P, nx, nz):
    """the net's picture eight times along it, four times across"""
    for j0 in range(4):
        for i0 in range(8):
            i, j = np.linspace(i0 * nx / 8, (i0 + 1) * nx / 8, max(1, round(nx / 8)) + 1), np.linspace(j0 * nz / 4, (j0 + 1) * nz / 4, max(1, round(nz / 4)) + 1)
            Q = _sample(P, i, j)
            N = _sample(_normals(P), i, j)
            s, t = np.meshgrid(np.linspace(0, 1, len(i)), np.linspace(0, 1, len(j)))
            g.grid(Q, 'net', TINT_NET, N=unit(N), uv=spot('net', s, t), two=True)


def _heap(nx, nz):
    """the net as it lies once a vehicle has been through it: drawn together, in low folds"""
    u, v = np.meshgrid(np.linspace(-1, 1, nx + 1), np.linspace(-1, 1, nz + 1))
    x = 0.74 * u + 0.10 * np.sin(4.1 * v + 2.0 * u) + 0.05 * np.sin(9.0 * u + 3.0 * v)
    z = 0.36 * v + 0.08 * np.sin(3.7 * u + 1.0) + 0.05 * np.sin(8.3 * u - 2.2 * v)
    folds = 0.03 + 0.07 * np.abs(np.sin(5.2 * u + 2.4 * v + 0.8 * np.sin(3.0 * v))) + 0.05 * np.abs(np.sin(8.8 * v - 3.1 * u))
    return np.stack([x, 0.012 + smooth(0.0, 0.3, 1 - np.maximum(np.abs(u), np.abs(v))) * folds, z], -1)


def fallen(g, L):
    nx, nz = ((40, 20), (16, 8), (8, 4))[L]
    _meshed(g, _heap(nx, nz), nx, nz)


def fallen_hem(g, L):
    if L == 2:
        return
    P = _heap(40, 20)[::1 if L == 0 else 2, ::1 if L == 0 else 2]
    rim = np.concatenate([P[0], P[1:, -1], P[-1, -2::-1], P[-2::-1, 0]])
    g.tube(rim, 0.0085, (5, 3)[L], 'rope')


TINT_NET = TINT


def _normals(P):
    from thing_kit import sheet_normals
    return sheet_normals(P)


def _sample(P, i, j):
    """a grid's places between its own"""
    i0, j0 = np.clip(np.floor(i).astype(int), 0, P.shape[1] - 2), np.clip(np.floor(j).astype(int), 0, P.shape[0] - 2)
    u, v = (i - i0)[None, :, None], (j - j0)[:, None, None]
    get = lambda a, b: P[np.ix_(j0 + a, i0 + b)]
    return (get(0, 0) * (1 - u) + get(0, 1) * u) * (1 - v) + (get(1, 0) * (1 - u) + get(1, 1) * u) * v


def net_hem(g, L):
    """the weighted cord along its edge"""
    if L == 2:
        return
    q = np.array([(-1.05, -0.525), (0, -0.525), (1.05, -0.525), (1.05, 0), (1.05, 0.525), (0, 0.525), (-1.05, 0.525), (-1.05, 0), (-1.05, -0.525)])
    n = (48, 20)[L]
    s = np.linspace(0, len(q) - 1, n + 1)
    x, z = np.interp(s, np.arange(len(q)), q[:, 0]), np.interp(s, np.arange(len(q)), q[:, 1])
    z2 = z + 0.03 * np.sin(x * 5.1) * np.abs(z) / 0.525
    x2 = x + 0.03 * np.sin(z * 7.0 + 1.0) * np.abs(x) / 1.05
    g.tube(np.stack([x2, np.full(n + 1, 0.011), z2], 1), 0.0085, (5, 3)[L], 'rope')


def foam(g, L):
    """a fishmonger's box of foamed polystyrene, 560 × 360 × 200 mm"""
    w, h, d = 0.56, 0.20, 0.36
    b = (0.012, 0, 0)[L]
    sides = {'front': ('fish', 0), 'back': ('fish', 0)}
    g.box((0, 0.072, 0), (w - 0.012, 0.144, d - 0.012), 'foam', bevel=b, faces=sides if L < 2 else None)
    g.box((0, 0.172, 0), (w, 0.056, d), 'foam', bevel=b)
    if L == 0:
        g.box((0, 0.2005, 0), (w - 0.09, 0.005, d - 0.09), 'foam', bevel=0.002)
        # its tape
        g.box((0, 0.1005, 0), (0.05, 0.202, d + 0.002), 'cartontop', rect=(0.1, 0.45, 0.2, 0.55), bevel=0.011, skip=('left', 'right'))


def _tight(at, far):
    """a string down a pile's side: from edge to edge of the sheets that stick out furthest (heights, how far each reaches)"""
    out = [len(at) - 1]
    while out[-1] > 0:
        i = out[-1]
        # (the next edge below it touches is the one the string turns least inwards to)
        out.append(max(range(i), key=lambda k: (far[k] - far[i]) / (at[i] - at[k])))
    return [(at[i], far[i]) for i in out]


def carton(g, L):
    """cardboard laid flat and tied up: a pile of 20 cm"""
    r = np.random.default_rng(5)
    n = (7, 4, 1)[L]
    t = 0.2 / n
    sheets = []
    for k in range(n):
        w, d = 0.62 - r.uniform(0, 0.05) * (n > 1), 0.46 - r.uniform(0, 0.05) * (n > 1)
        x, z, a = (r.uniform(-0.012, 0.012), r.uniform(-0.012, 0.012), r.uniform(-0.03, 0.03)) if n > 1 else (0, 0, 0)
        g.box((x, t * (k + 0.5), z), (w, t - (0.004 if L == 0 else 0), d), 'cartontop', rot=turn(0, a), rect=(0.02, 0.02, 0.98, 0.98),
              faces={s: ('carton', 0, (0.0, 0.86, 1.0, 0.98)) for s in ('front', 'back', 'left', 'right')}, skip=() if k in (0, n - 1) else ('bottom',))
        sheets.append((x, z, w / 2, d / 2, a))
    if L < 2:
        q = 0.0026
        at = [0.0] + [t * (k + 0.98) for k in range(n)]
        def loop(reach, place):
            # over the pile and down both sides
            sides = []
            for sign in (1, -1):
                far = [reach(s, sign) + 0.6 * q for s in sheets]
                sides.append(_tight(at, [far[0]] + far))
            over = [place(f, y) for y, f in reversed(sides[0])] + [place(-f, y) for y, f in sides[1]]
            top = over.index(place(sides[0][0][1], sides[0][0][0]))
            over[top] = tuple(np.add(over[top], (0, 0.0026, 0)))
            over[top + 1] = tuple(np.add(over[top + 1], (0, 0.0026, 0)))
            g.tube(over, q, (4, 3)[L], 'foam')
        for x0 in (-0.14, 0.14):
            loop(lambda s, sign: sign * s[1] + s[3] - sign * (x0 - s[0]) * math.sin(s[4]), lambda f, y: (x0, y, f))
        loop(lambda s, sign: sign * s[0] + s[2] + sign * (0 - s[1]) * math.sin(s[4]), lambda f, y: (f, y, 0.0))


# ---- road works
SKIN = 0.94


def cone(g, L):
    """a traffic cone, 700 mm on a foot of 380 mm, and the rubber ring that weighs it down"""
    seg = (24, 12, 6)[L]
    b = (0.010, 0, 0)[L]
    F, plain = TINT | SHIFT, (0.1, 0.955, 0.9, 0.99)
    g.box((0, 0.015, 0), (0.38, 0.030, 0.38), 'cone', F, bevel=b, rect=plain if not b else (0.1, 0.95, 0.9, 0.975))
    prof = [(0.150, 0.030), (0.140, 0.038), (0.1335, 0.050), (0.030, 0.688), (0.024, 0.698), (0.0, 0.700)] if L == 0 else [(0.142, 0.03), (0.030, 0.69), (0.0, 0.70)]
    # (the white bands throw headlights back: they are strips of their own)
    bands = ((0.42, 0.60), (0.74, 0.86))
    hs = sorted({0.0, 1.0, *[v for q in bands for v in q]})
    y0, y1 = 0.05, 0.688
    at = lambda f: (np.interp(y0 + (y1 - y0) * f, [0.05, 0.688], [0.1335, 0.030]), y0 + (y1 - y0) * f)
    for a, c in zip(hs[:-1], hs[1:]):
        white = any(abs(a - q[0]) < 1e-6 for q in bands)
        # (`SKIN` of the cell is the cone's skin, below that the plain plastic)
        g.lathe([at(a), at(c)], seg, 'cone', F | (RETRO if white else 0), down=(SKIN * (1 - c), SKIN * (1 - a)))
    if L < 2:
        g.lathe([(0.152, 0.029), (0.140, 0.036), (0.1335, 0.050)], seg, 'cone', F, sharp=60, down=(0.955, 0.99))
        g.lathe([(0.030, 0.688), (0.024, 0.698), (0.0, 0.700)], seg, 'cone', F, sharp=60, down=(0.955, 0.99))
        # 2 kg of rubber over it
        g.lathe([(0.182, 0.031), (0.187, 0.040), (0.182, 0.062), (0.168, 0.070), (0.142, 0.070), (0.130, 0.062)], seg, 'tyre', sharp=50, repeat=4 if L == 0 else 1)
    else:
        g.lathe([(0.185, 0.031), (0.180, 0.068), (0.13, 0.068)], seg, 'tyre')


def bar(g, L):
    """the bar between two cones, 2 m of ⌀ 34 mm, a ring at each end that hangs over a cone's tip"""
    n = (10, 6, 3)[L]
    x = 0.93
    for k in range(3 if L < 2 else 1):
        m = 3 if L < 2 else 1
        a, b = -x + 2 * x * k / m, -x + 2 * x * (k + 1) / m
        g.tube([(a, 0.0375, 0), (b, 0.0375, 0)], 0.017, n, 'bar', SHIFT * 0, caps=(k == 0, k == m - 1))
    if L < 2:
        for s in (1, -1):
            a = np.linspace(0, 2 * math.pi, (14, 8)[L])
            g.tube(np.stack([s * (x + 0.036) + 0.034 * np.cos(a), np.full(len(a), 0.0375), 0.034 * np.sin(a)], 1), 0.0062, (6, 3)[L], 'black', caps=(False, False))


def post(g, L):
    """車線分離標: a rubber pole of ⌀ 80 mm, 800 mm high, on a foot bolted to the road"""
    seg = (18, 10, 5)[L]
    g.lathe([(0.098, 0.0), (0.100, 0.010), (0.092, 0.026), (0.058, 0.040), (0.048, 0.060)] if L == 0 else [(0.10, 0.0), (0.092, 0.026), (0.045, 0.06)], seg, 'orange', BOLT, sharp=50)
    bands = ((0.30, 0.42), (0.54, 0.66), (0.78, 0.90))
    hs = sorted({0.0, 1.0, *[v for q in bands for v in q]})
    at = lambda f: (0.044 - 0.007 * f, 0.05 + 0.735 * f)
    for a, c in zip(hs[:-1], hs[1:]):
        white = any(abs(a - q[0]) < 1e-6 for q in bands)
        g.lathe([at(a), at(c)], seg, 'post', RETRO if white else 0, down=(1 - c, 1 - a))
    g.lathe([(0.037, 0.785), (0.030, 0.797), (0.0, 0.80)] if L < 2 else [(0.037, 0.785), (0.0, 0.80)], seg, 'orange', sharp=60)
    if L == 0:
        for k in range(3):
            q = k * 2.094 + 0.5
            g.lathe([(0.011, 0.0), (0.011, 0.034), (0.0, 0.036)], 6, 'galva', BOLT, centre=(0.078 * math.sin(q), 0, 0.078 * math.cos(q)), sharp=30)

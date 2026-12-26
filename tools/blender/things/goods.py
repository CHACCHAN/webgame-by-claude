"""
What is delivered, sold before a shop, sat on, cleaned with and thrown away: boxes of cardboard, folding crates, a hand
trolley, a cage on castors with its load, tables of goods, a rail of clothes, towers of capsule machines, a lit menu, stools and a
table before a bar, a gas bottle, mop and broom, a hose, a pail, an ashtray, a barricade, litter. Sizes: `kinds.ts`.
"""
import math

import numpy as np

from thing_kit import LIT, RETRO, SHIFT, TINT, spline, turn


def castor(g, x, z, r, L, cell='black'):
    """a small wheel in its fork, its middle `r` over the ground"""
    n = (12, 7, 4)[L]
    g.tube([(x - 0.014, r, z), (x + 0.014, r, z)], r, n, cell)
    if L == 0:
        g.box((x, r + 0.026, z - 0.01), (0.044, r * 0.9, 0.03), 'galva', bevel=0.003, skip=('bottom',))


def case(g, L):
    """a box of cardboard as a kitchen gets them, 0.40 × 0.32 × 0.30 m; its flaps taped, not quite flat"""
    w, h, d = 0.40, 0.30, 0.32
    F = {'front': ('case0', SHIFT), 'back': ('case0', SHIFT), 'left': ('case0', SHIFT, (0.0, 0.0, 0.62, 1)), 'right': ('case0', SHIFT, (0.38, 0.0, 1.0, 1))}
    g.box((0, h / 2, 0), (w, h, d), 'cartontop', bevel=(0.004, 0, 0)[L], faces=F, skip=('top', 'bottom') if L == 0 else ('bottom',))
    if L == 0:
        # the flaps meet over its middle, a little sunk there; the tape runs over them and down
        for s in (1, -1):
            a, b, c, e = (-w / 2, h, 0.001 * s), (-w / 2, h - 0.001, s * d / 2), (w / 2, h - 0.001, s * d / 2), (w / 2, h - 0.004, 0.001 * s)
            g.quad(*((a, b, c, e) if s > 0 else (b, a, e, c)), 'cartontop', rect=(0.02, 0.02, 0.46, 0.98), N=(0, 1, 0.02 * s))
        g.box((0, h + 0.0005, 0), (w + 0.002, 0.003, 0.05), 'case1', rect=(0.45, 0.02, 0.55, 0.1))
        for s in (1, -1):
            g.box((s * (w / 2 + 0.0005), h - 0.03, 0), (0.002, 0.06, 0.05), 'case1', rect=(0.45, 0.02, 0.55, 0.1))


def tray(g, L):
    """a folding crate of plastic, 0.53 × 0.366 × 0.32 m: lattice sides, open above"""
    w, h, d, t = 0.53, 0.32, 0.366, 0.012
    F = TINT
    sides = {'front': ('tray', F), 'back': ('tray', F), 'left': ('tray', F, (0.0, 0.0, 0.7, 1.0)), 'right': ('tray', F, (0.3, 0.0, 1.0, 1.0))}
    g.box((0, h / 2, 0), (w, h, d), 'tray', F, faces=sides, skip=('top',), rect=(0.03, 0.02, 0.4, 0.08))
    o = [(-w / 2, d / 2), (w / 2, d / 2), (w / 2, -d / 2), (-w / 2, -d / 2)]
    i = [(x * (1 - 2 * t / w), z * (1 - 2 * t / d)) for x, z in o]
    for k in range(4):
        m = (k + 1) % 4
        g.quad((i[k][0], h, i[k][1]), (o[k][0], h, o[k][1]), (o[m][0], h, o[m][1]), (i[m][0], h, i[m][1]), 'tray', F, rect=(0.05, 0.01, 0.95, 0.07), N=(0, 1, 0))
        if L < 2:
            y = 0.02
            g.quad((i[m][0], h, i[m][1]), (i[m][0], y, i[m][1]), (i[k][0], y, i[k][1]), (i[k][0], h, i[k][1]), 'tray', F, open_=np.array([[0.9, 0.9], [0.35, 0.35]]))
    y = 0.02 if L < 2 else h - 0.02
    g.quad((i[3][0], y, i[3][1]), (i[0][0], y, i[0][1]), (i[1][0], y, i[1][1]), (i[2][0], y, i[2][1]), 'black', N=(0, 1, 0), open_=0.5)
    if L == 0:
        # a rim, the hinges in its long sides
        for s in (1, -1):
            g.box((0, h - 0.012, s * (d / 2 + 0.003)), (w + 0.012, 0.022, 0.008), 'tray', F, bevel=0.003, rect=(0.03, 0.01, 0.97, 0.07))
            g.box((s * (w / 2 + 0.003), h - 0.012, 0), (0.008, 0.022, d + 0.004), 'tray', F, bevel=0.003, rect=(0.03, 0.01, 0.97, 0.07))
            for x in (-0.17, 0.17):
                g.box((x, 0.012, s * (d / 2 + 0.002)), (0.05, 0.02, 0.008), 'tray', F, bevel=0.002, rect=(0.03, 0.01, 0.2, 0.07))


def greens(g, L):
    """what lies in a folding crate: green stuff and roots, just under its rim"""
    n = (6, 3, 1)[L]
    w, d, y = 0.49, 0.33, 0.27
    s, t = np.meshgrid(np.linspace(-1, 1, 2 * n + 1), np.linspace(-1, 1, n + 1))
    r = np.random.default_rng(4)
    H = y + (0.035 * r.random(s.shape) if L < 2 else 0.01) * (1 - np.maximum(np.abs(s), np.abs(t)) ** 4)
    g.grid(np.stack([s * w / 2, H, t * d / 2], -1), 'goods2', rect=(0.05, 0.05, 0.95, 0.95))


def dolly(g, L):
    """a hand trolley with a folding handle: a plate of 0.74 × 0.48 m on four castors, its handle 0.86 m high behind"""
    b = (0.008, 0, 0)[L]
    g.box((0, 0.155, 0.02), (0.48, 0.032, 0.74), 'lid', TINT, bevel=b)
    if L == 0:
        g.box((0, 0.1725, 0.02), (0.43, 0.003, 0.69), 'tyre', rect=(0.1, 0.1, 0.5, 0.9))
    for x in (-0.185, 0.185):
        for z in (-0.27, 0.30):
            castor(g, x, z, 0.052, L)
    n = (8, 5, 3)[L]
    pts = [(-0.215, 0.165, -0.335), (-0.215, 0.60, -0.36), (-0.21, 0.82, -0.372), (-0.17, 0.86, -0.374), (0.17, 0.86, -0.374), (0.21, 0.82, -0.372), (0.215, 0.60, -0.36), (0.215, 0.165, -0.335)]
    g.tube(spline(pts, (26, 12, 7)[L]) if L < 2 else pts[::1], 0.0135, n, 'chrome', caps=(False, False))
    if L < 2:
        g.tube([(-0.215, 0.42, -0.35), (0.215, 0.42, -0.35)], 0.009, n, 'chrome', caps=(False, False))
        for s in (1, -1):
            g.box((s * 0.215, 0.195, -0.34), (0.034, 0.06, 0.036), 'black', bevel=b / 2)


# ---- a cage on castors
CAGE = (0.80, 1.70, 1.10)


def cage(g, L):
    w, h, d = CAGE
    n = (7, 4, 3)[L]
    x, z = w / 2 - 0.016, d / 2 - 0.016
    g.box((0, 0.19, 0), (w - 0.03, 0.03, d - 0.03), 'galva', bevel=(0.004, 0, 0)[L])
    for sx in (1, -1):
        for sz in (1, -1):
            castor(g, sx * (x - 0.06), sz * (z - 0.08), 0.075, L)
        # a side: a bow with two rails across
        bow = [(sx * x, 0.18, z), (sx * x, h - 0.09, z), (sx * x, h - 0.012, z - 0.08), (sx * x, h - 0.012, -z + 0.08), (sx * x, h - 0.09, -z), (sx * x, 0.18, -z)]
        g.tube(spline(bow, 22) if L == 0 else bow, 0.0135, n, 'galva', caps=(False, False))
        for y in ((0.62, 1.12) if L < 2 else (0.9,)):
            g.tube([(sx * x, y, z), (sx * x, y, -z)], 0.008, n, 'galva', caps=(False, False))
        if L < 2:
            for k in range(1, 8):
                q = -z + 2 * z * k / 8
                g.tube([(sx * x, 0.19, q), (sx * x, h - 0.02, q)], 0.0042, (4, 3)[L], 'galva', caps=(False, False))
    # behind
    for y in ((0.62, 1.12, h - 0.10) if L < 2 else (0.9,)):
        g.tube([(-x, y, -z), (x, y, -z)], 0.009, n, 'galva', caps=(False, False))
    if L < 2:
        for k in range(1, 7):
            q = -x + 2 * x * k / 7
            g.tube([(q, 0.19, -z), (q, h - 0.10, -z)], 0.0042, (4, 3)[L], 'galva', caps=(False, False))
        # the bar before it that holds the load
        g.tube(spline([(-x, 1.0, z), (-0.2, 0.985, z + 0.01), (0.2, 0.985, z + 0.01), (x, 1.0, z)], 6), 0.007, n, 'orange', caps=(False, False))
        g.box((0, 0.62, -z - 0.008), (0.30, 0.13, 0.006), 'white', bevel=0)


def load(g, L):
    """what is in it: boxes and crates in layers, none of them quite in line"""
    r = np.random.default_rng(11)
    y = 0.206
    rows = [(0.30, ((-0.19, 0.26, 0.36, 0.44, 0), (0.19, 0.26, 0.36, 0.44, 2), (-0.19, -0.24, 0.36, 0.44, 1), (0.19, -0.24, 0.36, 0.44, 0))), (0.27, ((-0.01, 0.25, 0.70, 0.40, 3), (-0.19, -0.24, 0.36, 0.44, 3), (0.19, -0.24, 0.36, 0.42, 2))), (0.30, ((-0.18, 0.24, 0.36, 0.40, 1), (0.19, 0.20, 0.34, 0.40, 1), (0.02, -0.25, 0.66, 0.40, 0))), (0.24, ((-0.17, -0.22, 0.36, 0.44, 2), (0.20, 0.16, 0.32, 0.36, 3)))]
    for k, (h, boxes) in enumerate(rows):
        for x, z, w, d, c in boxes:
            f = (f'case{c}', 0)
            g.box((x, y + h / 2, z), (w, h - 0.004, d), 'cartontop', faces={s: f for s in ('front', 'back', 'left', 'right')}, rot=turn(0, r.uniform(-0.05, 0.05)) if L < 2 else None, skip=('bottom',), bevel=(0.004, 0, 0)[L])
        y += h


# ---- before a shop
def wagon(g, L):
    """a table of goods, 0.9 × 0.6 m, tipped towards whoever passes: rows of packets, a skirt round it, cards with prices"""
    w, d, y0, y1 = 0.90, 0.60, 0.70, 0.86
    n = (6, 4, 3)[L]
    z = d / 2
    up = (0, d, y1 - y0)
    # the tray
    g.quad((-w / 2, y1, -z), (-w / 2, y0, z), (w / 2, y0, z), (w / 2, y1, -z), 'goods0', SHIFT, N=up)
    lip = 0.055
    F = TINT
    g.quad((-w / 2, y0 + lip, z + 0.006), (-w / 2, y0 - 0.16, z + 0.006), (w / 2, y0 - 0.16, z + 0.006), (w / 2, y0 + lip, z + 0.006), 'cloth', F, rect=(0, 0, 1, 0.4))
    g.quad((w / 2, y1 + lip, -z), (w / 2, y1 - 0.20, -z), (-w / 2, y1 - 0.20, -z), (-w / 2, y1 + lip, -z), 'cloth', F, rect=(0, 0, 1, 0.4))
    for s in (1, -1):
        x = s * (w / 2 + 0.006)
        a, b = (x, y0 + lip, z), (x, y1 + lip, -z)
        c, e = (x, y1 - 0.20, -z), (x, y0 - 0.16, z)
        g.quad(*((a, e, c, b) if s > 0 else (b, c, e, a)), 'cloth', F, rect=(0, 0, 0.7, 0.4), N=(s, 0, 0))
        if L < 2:
            # (its inside, over the goods)
            g.quad((-w / 2, y0 + lip, z) if s > 0 else (w / 2, y1 + lip, -z), (-w / 2, y0, z) if s > 0 else (w / 2, y1, -z), (w / 2, y0, z) if s > 0 else (-w / 2, y1, -z), (w / 2, y0 + lip, z) if s > 0 else (-w / 2, y1 + lip, -z), 'cloth', F, rect=(0, 0, 1, 0.1), two=True)
    for sx in (1, -1):
        for sz in (1, -1):
            x, q = sx * (w / 2 - 0.02), sz * (d / 2 - 0.02)
            g.tube([(x, 0.05, q), (x, (y0 if sz > 0 else y1) - 0.01, q)], 0.011, n, 'chrome', caps=(False, False))
            castor(g, x, q, 0.026, L)
        if L < 2:
            g.tube([(sx * (w / 2 - 0.02), 0.16, -z + 0.02), (sx * (w / 2 - 0.02), 0.16, z - 0.02)], 0.007, n, 'chrome', caps=(False, False))
    if L < 2:
        for sz in (1, -1):
            g.tube([(-w / 2 + 0.02, 0.16, sz * (z - 0.02)), (w / 2 - 0.02, 0.16, sz * (z - 0.02))], 0.007, n, 'chrome', caps=(False, False))
    if L == 0:
        # packets that stand up out of the rows (each shows the piece of the picture it stands on)
        r = np.random.default_rng(7)
        nx, nz = 8, 4
        a = math.atan2(y1 - y0, d)
        for i in range(nx):
            for j in range(nz):
                u, v = (i + 0.5) / nx, (j + 0.5) / nz
                h = r.uniform(0.02, 0.055)
                c = np.array([(u - 0.5) * w, y1 + (y0 - y1) * v, (v - 0.5) * d]) + np.array([0, math.cos(a), math.sin(a)]) * h / 2
                g.box(c, (w / nx * 0.88, h, d / nz * 0.84), 'goods0', SHIFT, rot=turn(a, r.uniform(-0.08, 0.08)), rect=(i / nx + 0.01, j / nz + 0.02, (i + 1) / nx - 0.01, (j + 1) / nz - 0.02), skip=('bottom',))
    if L < 2:
        for x, zz, t in ((-0.24, 0.10, 0.12), (0.17, -0.02, -0.1)):
            y = y1 + (y0 - y1) * (zz / d + 0.5) + 0.12
            with g.at((x, y, zz), turn(-0.2, t)):
                g.quad((-0.075, 0.05, 0), (-0.075, -0.05, 0), (0.075, -0.05, 0), (0.075, 0.05, 0), 'price', two=True)
                g.tube([(0, -0.05, -0.002), (0, -0.13, -0.002)], 0.002, 3, 'steel', caps=(False, False))


def rail(g, L):
    """clothes on a rail, 1.2 m long, 1.45 m high: some fourteen pieces, each its own length"""
    w, h = 1.2, 1.42
    n = (7, 4, 3)[L]
    x = w / 2 - 0.02
    for s in (1, -1):
        g.tube([(s * x, 0.07, 0), (s * x, h, 0)], 0.0125, n, 'chrome')
        g.tube([(s * x, 0.075, -0.22), (s * x, 0.075, 0.22)], 0.0115, n, 'chrome')
        for z in (-0.2, 0.2):
            castor(g, s * x, z, 0.032, L)
    g.tube([(-w / 2, h, 0), (w / 2, h, 0)], 0.0125, n, 'chrome')
    r = np.random.default_rng(23)
    k = 0
    m = (15, 15, 7)[L]
    for i in range(m):
        q = -x + 0.09 + (2 * x - 0.18) * i / (m - 1)
        if L < 2 and i in (5, 11):
            continue
        k = int(r.integers(0, 8))
        low, wide, thick = r.uniform(0.50, 0.78), r.uniform(0.19, 0.235), r.uniform(0.030, 0.052) * (1 if L < 2 else 2.0)
        top = h - 0.075
        o = [(0.03, top), (-0.03, top), (-wide, top - 0.085), (-wide * 1.06, low), (wide * 1.06, low), (wide, top - 0.085)]
        with g.at((q, 0, 0), turn(0, r.uniform(-0.16, 0.16))):
            g.plate(o[::-1], -thick / 2, thick / 2, 'wear', bevel=0.009 if L == 0 else 0, rect=(k / 8 + 0.02, 0.02, (k + 1) / 8 - 0.02, 0.98))
            if L == 0:
                g.tube([(0, top, 0), (0, top + 0.05, 0), (0, h + 0.016, 0)], 0.002, 3, 'chrome', caps=(False, False))
    if L < 2:
        with g.at((0.0, h + 0.10, 0)):
            g.box((0, 0, 0), (0.24, 0.16, 0.004), 'price', faces={'front': ('price', 0), 'back': ('price', 0)})
            g.tube([(0, -0.08, 0), (0, -0.1, 0)], 0.004, 4, 'steel')


def gacha(g, L):
    """capsule machines, two on each other: 0.30 × 0.36 × 1.14 m on a foot"""
    w, d = 0.30, 0.34
    b = (0.010, 0.0, 0)[L]
    g.box((0, 0.04, 0), (w - 0.02, 0.08, d - 0.02), 'black', skip=('top',))
    for y0, a, c in ((0.62, 0.0, 0.5), (0.08, 0.5, 1.0)):
        side = ('gacha0', SHIFT, (0.01, 0.94, 0.06, 0.99))
        g.box((0, y0 + 0.265, 0), (w, 0.53, d), 'gacha0', SHIFT, bevel=b, rect=(0.01, 0.94, 0.06, 0.99), faces={'front': ('gacha0', SHIFT, (0.02, a + 0.015, 0.98, c - 0.015)), 'back': side, 'left': side, 'right': side})
        if L == 0:
            # crank and tray stand out of the front
            with g.at((-0.052, y0 + 0.092, d / 2), turn(math.pi / 2)):
                g.lathe([(0.032, 0.0), (0.031, 0.010), (0.0, 0.012)], 14, 'chrome', sharp=30)
                g.box((0, 0.020, 0), (0.052, 0.018, 0.014), 'chrome', bevel=0.003, rot=turn(0, 0.6))
            g.box((0.075, y0 + 0.045, d / 2 + 0.018), (0.095, 0.014, 0.04), 'black', bevel=0.004)


def menu(g, L):
    """a menu under glass on a foot, lit from behind: 0.45 × 1.35 m"""
    b = (0.006, 0, 0)[L]
    lean = turn(-0.12)
    with g.at((0, 1.03, 0.0), lean):
        g.box((0, 0, -0.022), (0.45, 0.64, 0.05), 'black', bevel=b, faces={'front': ('menu0', SHIFT | LIT, (0.0, 0.0, 1.0, 1.0))} if L == 2 else None)
        if L < 2:
            g.quad((-0.20, 0.295, 0.0045), (-0.20, -0.295, 0.0045), (0.20, -0.295, 0.0045), (0.20, 0.295, 0.0045), 'menu0', SHIFT | LIT)
    n = (10, 6, 3)[L]
    g.tube([(0, 0.03, -0.05), (0, 0.76, -0.05)], 0.018, n, 'black', caps=(False, False))
    g.lathe([(0.195, 0.0), (0.197, 0.010), (0.185, 0.020), (0.03, 0.032), (0.0, 0.034)], (24, 12, 6)[L], 'black', centre=(0, 0, -0.05), sharp=40)


# ---- before a bar
def stool(g, L):
    """a round stool: ⌀ 0.30 m, 0.46 m high, on four legs of tube"""
    n = (6, 4, 3)[L]
    s = (20, 10, 6)[L]
    g.lathe([(0.0, 0.418), (0.138, 0.418), (0.150, 0.424), (0.153, 0.442), (0.145, 0.456), (0.10, 0.463), (0.0, 0.464)] if L == 0 else [(0.14, 0.418), (0.152, 0.44), (0.10, 0.463), (0.0, 0.464)] if L == 1 else [(0.15, 0.418), (0.13, 0.464), (0.0, 0.464)], s, 'lid', TINT, sharp=50)
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        g.tube([(0.115 * math.sin(a), 0.42, 0.115 * math.cos(a)), (0.158 * math.sin(a), 0.0, 0.158 * math.cos(a))], 0.0095, n, 'chrome')
    if L < 2:
        a = np.linspace(0, 2 * math.pi, (21, 9)[L])
        g.tube(np.stack([0.136 * np.sin(a), np.full(len(a), 0.20), 0.136 * np.cos(a)], 1), 0.006, (5, 3)[L], 'chrome', caps=(False, False))


def table(g, L):
    """a small table to stand at or sit by: a top of 0.55 m on one leg; an ashtray and an empty glass on it"""
    s = (24, 12, 7)[L]
    n = (10, 6, 3)[L]
    g.lathe([(0.255, 0.672), (0.275, 0.678), (0.277, 0.694), (0.270, 0.700), (0.0, 0.700)] if L == 0 else [(0.27, 0.672), (0.277, 0.695), (0.0, 0.700)], s, 'glaze', TINT, sharp=40)
    g.tube([(0, 0.02, 0), (0, 0.675, 0)], 0.024, n, 'black', caps=(False, False))
    g.lathe([(0.195, 0.0), (0.197, 0.010), (0.185, 0.020), (0.03, 0.034), (0.0, 0.034)], s, 'black', sharp=40)
    if L < 2:
        g.lathe([(0.040, 0.700), (0.052, 0.722), (0.046, 0.722), (0.036, 0.706), (0.0, 0.706)], (14, 7)[L], 'steel', centre=(0.12, 0, 0.05), sharp=40)
        g.lathe([(0.030, 0.700), (0.037, 0.830), (0.034, 0.830), (0.028, 0.706), (0.0, 0.706)], (12, 6)[L], 'lens', centre=(-0.09, 0, -0.07), sharp=50)
        g.lathe([(0.0365, 0.700), (0.0365, 0.870), (0.0300, 0.900), (0.0175, 0.936), (0.0145, 0.962), (0.0150, 0.985), (0.0, 0.985)], (10, 6)[L], 'bottle', centre=(0.02, 0, -0.14), sharp=60)
    else:
        g.lathe([(0.036, 0.700), (0.036, 0.880), (0.015, 0.985), (0.0, 0.985)], 4, 'bottle', centre=(0.02, 0, -0.14), sharp=60)


def ash(g, L):
    """where one smokes: a steel post of ⌀ 0.24 × 0.68 m, its head a sieve with stubs in it"""
    s = (20, 10, 6)[L]
    g.lathe([(0.118, 0.0), (0.120, 0.012), (0.112, 0.020), (0.112, 0.600), (0.120, 0.606), (0.120, 0.676), (0.114, 0.680), (0.106, 0.664), (0.0, 0.662)] if L == 0 else [(0.118, 0.0), (0.112, 0.02), (0.112, 0.60), (0.120, 0.61), (0.118, 0.68), (0.106, 0.664), (0.0, 0.662)] if L == 1 else [(0.115, 0.0), (0.12, 0.68), (0.0, 0.67)], s, 'steel', sharp=40)
    if L == 0:
        r = np.random.default_rng(3)
        for _ in range(9):
            a, q = r.uniform(0, 6.28), r.uniform(0.01, 0.085)
            p = np.array([q * math.sin(a), 0.668, q * math.cos(a)])
            v = np.array([math.sin(3 * a), 0.12, math.cos(3 * a)]) * 0.016
            g.tube([p, p + v], 0.004, 4, 'white')
        g.box((0, 0.40, 0.1125), (0.10, 0.12, 0.002), 'white')


# ---- behind the scenes
def gas(g, L):
    """a bottle of gas, 50 kg: ⌀ 0.366 × 1.27 m, chained to a wall in pairs"""
    s = (24, 12, 6)[L]
    F = TINT
    g.lathe([(0.158, 0.0), (0.160, 0.004), (0.160, 0.055)], s, 'galva', sharp=40)
    shell = [(0.150, 0.045), (0.176, 0.075), (0.183, 0.120), (0.183, 1.02), (0.172, 1.085), (0.130, 1.140), (0.07, 1.165)] if L < 2 else [(0.16, 0.03), (0.183, 0.12), (0.183, 1.02), (0.13, 1.14), (0.07, 1.165)]
    g.lathe(shell, s, 'glaze', F, sharp=60)
    # what it holds, on two sides
    for k in (0, 180) if L < 2 else (0,):
        g.lathe([(0.1845, 0.62), (0.1845, 0.90)], (6, 3, 2)[L], 'gas', F, arc_=(k - 29, k + 29))
    # the collar round its valve, open before it
    g.lathe([(0.112, 1.14), (0.112, 1.265), (0.106, 1.265), (0.106, 1.14)], (14, 8, 5)[L], 'glaze', F, sharp=30, arc_=(40, 320), down=(0.0, 0.08), around=(0.1, 0.9))
    if L < 2:
        g.tube([(0, 1.16, 0), (0, 1.235, 0)], 0.017, (8, 5)[L], 'cap')
        g.tube([(0, 1.205, 0), (0, 1.205, 0.05)], 0.011, (7, 4)[L], 'cap')
        g.lathe([(0.030, 1.235), (0.032, 1.243), (0.028, 1.252), (0.0, 1.252)], (12, 6)[L], 'lid', TINT, sharp=40)


def mop(g, L):
    """a mop, a broom and a dustpan leaning on a wall (behind them, -z)"""
    with g.at((-0.12, 0, -0.045)):
        n = (7, 4, 3)[L]
        top = -0.15
        # the mop: a stick, a clamp, strings
        a, b = np.array([-0.13, 0.13, 0.12]), np.array([-0.10, 1.24, top])
        g.tube([a, b], 0.0115, n, 'pine')
        g.box((-0.13, 0.125, 0.122), (0.16, 0.03, 0.036), 'galva', bevel=(0.004, 0, 0)[L], rot=turn(0.24))
        k = (17, 7, 3)[L]
        r = np.random.default_rng(2)
        for i in range(k):
            x = -0.205 + 0.15 * i / max(1, k - 1)
            e = (x + r.uniform(-0.035, 0.035), r.uniform(0.006, 0.02), 0.15 + r.uniform(-0.05, 0.10))
            g.tube([(x, 0.118, 0.122), ((x + e[0]) / 2, 0.055, 0.135), e], (0.0075, 0.011, 0.024)[L], (4, 3, 3)[L], 'rope', caps=(False, False))
        # the broom
        a, b = np.array([0.10, 0.26, 0.09]), np.array([0.08, 1.16, top])
        g.tube([a, b], 0.0105, n, 'pine')
        d = (b - a) / np.linalg.norm(b - a)
        with g.at(a - d * 0.02, turn(-0.26)):
            g.box((0, 0, 0), (0.24, 0.045, 0.045), 'lid', TINT, bevel=(0.006, 0, 0)[L])
            w = np.linspace(-1, 1, (9, 5, 2)[L])
            for s in (1, -1):
                P = np.stack([np.stack([0.118 * w, np.full(len(w), -0.02), np.full(len(w), 0.018 * s)], 1), np.stack([0.145 * w, np.full(len(w), -0.215) + 0.012 * np.cos(9 * w), np.full(len(w), 0.012 * s)], 1)])
                g.grid(P if s > 0 else P[:, ::-1], 'cap', rect=(0, 0, 1, 1))
        # the dustpan: a tin with a long handle
        a, b = np.array([0.33, 0.04, 0.06]), np.array([0.31, 0.80, top + 0.01])
        g.tube([a, b], 0.008, n, 'galva')
        g.box((0.33, 0.055, 0.115), (0.24, 0.012, 0.20), 'lid', TINT, rot=turn(0.10))
        g.box((0.33, 0.10, 0.025), (0.24, 0.10, 0.012), 'lid', TINT)
        if L < 2:
            for s in (1, -1):
                g.box((0.33 + s * 0.118, 0.085, 0.10), (0.008, 0.06, 0.17), 'lid', TINT, rot=turn(0.10))


def pail(g, L):
    """a bucket of 10 litres: ⌀ 0.29 × 0.27 m"""
    s = (22, 11, 6)[L]
    g.lathe([(0.0, 0.004), (0.098, 0.0), (0.104, 0.006), (0.134, 0.236), (0.144, 0.240), (0.145, 0.256), (0.136, 0.260), (0.130, 0.252)] if L == 0 else [(0.10, 0.0), (0.134, 0.236), (0.145, 0.256), (0.13, 0.256)], s, 'lid', TINT, sharp=38)
    g.lathe([(0.130, 0.252), (0.103, 0.075), (0.0, 0.075)], s, 'lid', TINT, sharp=30, open_=(0.8, 0.35, 0.35)) if L < 2 else g.lathe([(0.13, 0.25), (0.0, 0.20)], s, 'black')
    if L < 2:
        a = np.radians(np.linspace(0, 180, (15, 7)[L]))
        g.tube(np.stack([0.143 * np.cos(a), 0.246 - 0.05 * np.sin(a), 0.146 * np.sin(a)], 1), 0.0028, (4, 3)[L], 'galva', caps=(False, False))


def hose(g, L):
    """a garden hose thrown down in five turns, its nozzle off to one side"""
    with g.at((-0.1, 0, 0.0)):
        n = (150, 60, 24)[L]
        t = np.linspace(0, 1, n + 1)
        a = t * 2 * math.pi * 5.2
        r = 0.20 + 0.035 * np.sin(1.7 * a + 1) + 0.02 * np.sin(3.1 * a) - 0.05 * t
        y = 0.011 + 0.052 * t + 0.012 * (0.5 + 0.5 * np.sin(2.3 * a))
        P = np.stack([r * np.sin(a) + 0.03 * np.sin(0.7 * a), y, r * np.cos(a) * 0.9], 1)
        end = spline([P[-1], P[-1] + (0.06, 0.0, 0.10), (0.26, 0.012, 0.18), (0.36, 0.012, 0.10)], (14, 6, 3)[L])
        g.tube(np.concatenate([P, end[1:]]), 0.0105, (6, 4, 3)[L], 'lid', TINT)
        if L < 2:
            g.tube([(0.36, 0.014, 0.10), (0.40, 0.016, 0.065), (0.455, 0.020, 0.02)], (0.013, 0.016, 0.011), (8, 5)[L], 'orange')


def horse(g, L):
    """a barricade: two legs like an A, two boards with stripes across them, 1.2 × 0.8 m"""
    n = (7, 4, 3)[L]
    for s in (1, -1):
        for q in (1, -1):
            g.tube([(s * 0.52, 0.80, q * 0.015), (s * 0.545, 0.0, q * 0.235)], 0.0125, n, 'orange')
        if L < 2:
            g.tube([(s * 0.535, 0.30, 0.155), (s * 0.535, 0.30, -0.155)], 0.008, n, 'orange')
    for y, z in ((0.68, 0.052), (0.42, 0.124)):
        with g.at((0, y, z), turn(-0.27)):
            for k in range(2 if L < 2 else 1):
                m = 2 if L < 2 else 1
                a, b = -0.6 + 1.2 * k / m, -0.6 + 1.2 * (k + 1) / m
                g.box(((a + b) / 2, 0, 0), (b - a, 0.14, 0.014), 'bar', RETRO, skip=('left' if k < m - 1 else 'none', 'right' if k else 'none'))
    g.box((0, 0.80, 0), (1.06, 0.022, 0.03), 'orange')


def litter(g, L, which=0):
    """what lies at a kerb in the morning: a tin, a paper cup, a crushed bottle, receipts, a leaflet, stubs"""
    r = np.random.default_rng(31 + which)
    s = (12, 7, 4)[L]
    def lying(prof, x, z, a, rad, cell, flags=0, seg=s):
        with g.at((x, rad, z), turn(0, a) @ turn(math.pi / 2)):
            g.lathe(prof, seg, cell, flags, sharp=40)
    if which == 0:
        lying([(0.0, 0.0), (0.026, 0.002), (0.033, 0.010), (0.033, 0.112), (0.026, 0.121), (0.0, 0.119)], -0.24, 0.05, 0.5, 0.033, 'goods0', seg=s)
        lying([(0.0, 0.0), (0.027, 0.0), (0.040, 0.095), (0.036, 0.095), (0.024, 0.006), (0.0, 0.006)], 0.16, -0.10, 2.2, 0.037, 'white')
    else:
        lying([(0.0, 0.0), (0.030, 0.003), (0.031, 0.05), (0.024, 0.09), (0.030, 0.14), (0.028, 0.17), (0.012, 0.20), (0.012, 0.215), (0.0, 0.216)], 0.10, 0.02, 1.1, 0.031, 'lens')
        with g.at((-0.22, 0, -0.04), turn(0, 0.8), 0.5):
            n = (8, 4, 2)[L]
            u, v = np.meshgrid(np.linspace(-1, 1, n + 1), np.linspace(-1, 1, n + 1))
            H = 0.01 + 0.10 * np.abs(np.sin(3 * u + 1.3 * v)) * (1 - u * u) * (1 - v * v) + 0.03 * np.sin(5 * v - 2 * u) ** 2 * (1 - np.maximum(np.abs(u), np.abs(v)))
            g.grid(np.stack([0.26 * u + 0.05 * np.sin(4 * v), H, 0.20 * v + 0.04 * np.sin(3 * u)], -1), 'white')
    papers = [('price', 0.10, 0.07), ('white', 0.055, 0.12), ('menu1', 0.09, 0.13), ('white', 0.05, 0.09)]
    for k, (cell, w, d) in enumerate(papers[: (4, 3, 2)[L]]):
        x, z, a = r.uniform(-0.32, 0.32), r.uniform(-0.2, 0.2), r.uniform(0, 6.28)
        with g.at((x, 0, z), turn(0, a)):
            m = (4, 2, 1)[L]
            u, v = np.meshgrid(np.linspace(-1, 1, m + 1), np.linspace(-1, 1, 2))
            H = 0.004 + 0.016 * np.abs(u + 0.2 * v) ** 2
            g.grid(np.stack([w / 2 * u, H, d / 2 * v], -1), cell, two=True)
    if L == 0:
        for _ in range(7):
            x, z, a = r.uniform(-0.33, 0.33), r.uniform(-0.22, 0.22), r.uniform(0, 6.28)
            g.tube([(x, 0.0045, z), (x + 0.026 * math.sin(a), 0.0045, z + 0.026 * math.cos(a))], 0.004, 4, 'cap' if _ % 3 else 'white')

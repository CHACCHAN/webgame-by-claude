"""
What a shop puts before its door: a folding blackboard, a stand for a poster, a lit sign on a foot, a banner, and when
it rains a stand for umbrellas. Sizes: `kinds.ts` says where they come from. Fronts look along +z.
"""
import math

import numpy as np

from thing_kit import CLOTH, CUT, LIT, SHIFT, TINT, spline, spot, turn, unit


def leaning(g, top, foot, f):
    """draws the front half of an A, then the same turned round"""
    for k in (0, math.pi):
        with g.at((0, 0, 0), turn(0, k)):
            # the panel's own frame: its foot at the origin, y along it, z out of it
            a = math.atan2(foot[1] - top[1], top[0] - foot[0])
            with g.at((0, foot[0], foot[1]), turn(-a)):
                f(math.hypot(foot[1] - top[1], top[0] - foot[0]), k == 0)


def board(g, L):
    """a blackboard of 45 × 90 cm on two frames of dark wood, hinged at the top"""
    w, sheet_ = 0.45, 0.588
    b = (0.003, 0, 0)[L]
    def half(high, front):
        lo = high - 0.036 - sheet_
        if L < 2:
            for s in (1, -1):
                g.box((s * (w / 2 - 0.0165), high / 2, 0), (0.033, high, 0.022), 'wood', bevel=b, rect=(0, 0, 0.25, 1))
            g.box((0, high - 0.018, 0), (w - 0.066, 0.036, 0.022), 'wood', bevel=b, rect=(0, 0, 1, 0.25), skip=('left', 'right'))
            g.box((0, lo - 0.0165, 0), (w - 0.066, 0.033, 0.022), 'wood', bevel=b, rect=(0, 0.3, 1, 0.5), skip=('left', 'right'))
        else:
            g.box((0, (high + lo) / 2 - 0.01, 0), (w, high - lo + 0.03, 0.022), 'wood', skip=('back',))
            for s in (1, -1):
                g.box((s * (w / 2 - 0.0165), lo / 2, 0), (0.033, lo, 0.022), 'wood', skip=('top', 'bottom'))
        x, y0, y1, z = w / 2 - (0.033 if L < 2 else 0.028), lo, high - 0.036, 0.004 if L < 2 else 0.012
        g.quad((-x, y1, z), (-x, y0, z), (x, y0, z), (x, y1, z), 'board0', SHIFT)
        if L < 2:
            g.quad((x, y1, -0.004), (x, y0, -0.004), (-x, y0, -0.004), (-x, y1, -0.004), 'wood')
        if L == 0:
            # a ledge with two ends of chalk
            g.box((0, lo + 0.004, 0.018), (w - 0.10, 0.007, 0.026), 'chalkledge', bevel=0.002)
            if front:
                g.tube([(-0.10, lo + 0.012, 0.020), (-0.055, lo + 0.012, 0.024)], 0.0045, 6, 'foam')
                g.tube([(0.06, lo + 0.012, 0.022), (0.092, lo + 0.012, 0.018)], 0.0045, 6, 'glaze')
    leaning(g, (0.892, 0.012), (0.0, 0.238), half)
    if L == 0:
        for s in (1, -1):
            g.box((s * 0.14, 0.893, 0), (0.05, 0.006, 0.034), 'chrome', bevel=0.002)
        # the chain that holds its feet together
        for s in (1, -1):
            g.tube(spline([(s * 0.208, 0.34, 0.150), (s * 0.208, 0.30, 0.05), (s * 0.208, 0.30, -0.05), (s * 0.208, 0.34, -0.150)], 8), 0.003, 4, 'galva', caps=(False, False))


def poster(g, L):
    """a stand for an A1 sheet (594 × 841 mm) in a snap frame of aluminium, both sides"""
    W, sheet_ = 0.64, 0.841
    def half(high, front):
        y1 = high - 0.026
        lo = y1 - sheet_
        r, b = 0.013, (0.004, 0, 0)[L]
        if L < 2:
            for s in (1, -1):
                g.box((s * (W / 2 - 0.0125), high / 2, 0), (0.025, high, 0.018), 'alu', bevel=b, rect=(0, 0, 0.3, 1))
            for y in (high - r, lo - r):
                g.box((0, y, 0.001), (W - 0.05, 0.026, 0.018), 'alu', bevel=b, rect=(0, 0, 1, 0.3), skip=('left', 'right'))
            g.box((0, 0.10, -0.002), (W - 0.05, 0.02, 0.012), 'alu', bevel=b, skip=('left', 'right'))
        else:
            g.box((0, (high + lo) / 2, 0), (W, high - lo + 0.026, 0.018), 'alu', skip=('back',))
            for s in (1, -1):
                g.box((s * (W / 2 - 0.0125), lo / 2, 0), (0.025, lo, 0.018), 'alu', skip=('top', 'bottom'))
        x, z = W / 2 - (0.025 if L < 2 else 0.022), 0.005 if L < 2 else 0.0095
        g.quad((-x, y1, z), (-x, lo, z), (x, lo, z), (x, y1, z), 'board0', SHIFT)
        if L < 2:
            g.quad((x, y1, -0.004), (x, lo, -0.004), (-x, lo, -0.004), (-x, y1, -0.004), 'grey')
        if L == 0:
            for s in (1, -1):
                g.box((s * (W / 2 - 0.0125), 0.012, 0), (0.030, 0.028, 0.026), 'black', bevel=0.004)
    leaning(g, (1.155, 0.012), (0.0, 0.268), half)
    if L == 0:
        for s in (1, -1):
            g.tube([(s * 0.300, 0.42, 0.165), (s * 0.300, 0.42, -0.165)], 0.004, 5, 'steel', caps=(False, False))
            g.box((s * 0.24, 1.155, 0), (0.07, 0.012, 0.03), 'alu', bevel=0.003)


def lit(g, L):
    """a lit box on a foot: two faces of acrylic in a frame of aluminium, 0.44 × 1.38 m"""
    w, d, y0, y1 = 0.43, 0.155, 0.155, 1.38
    b = (0.010, 0.006, 0)[L]
    # its frame: bowed sides, top and bottom
    t = 0.022
    for s in (1, -1):
        g.box((s * (w / 2 - t / 2), (y0 + y1) / 2, 0), (t, y1 - y0, d), 'alu', bevel=b, rect=(0, 0, 0.4, 1))
    for y, sk in ((y1 - t / 2, 'bottom'), (y0 + t / 2, 'top')):
        g.box((0, y, 0), (w - 2 * t, t, d), 'alu', bevel=b if L == 0 else 0, rect=(0, 0, 1, 0.4), skip=('left', 'right', sk))
    # the faces: a little bowed
    x, n = w / 2 - t, (6, 2, 1)[L]
    for k in (0, math.pi):
        with g.at((0, 0, 0), turn(0, k)):
            q = np.linspace(-1, 1, n + 1)
            z = d / 2 - 0.010 + 0.012 * (1 - q * q)
            P = np.stack([np.stack([x * q, np.full(n + 1, y), z], 1) for y in (y1 - t, y0 + t)])
            N = np.broadcast_to(unit(np.stack([0.10 * q, np.zeros(n + 1), np.ones(n + 1)], 1)), P.shape)
            g.grid(P, 'lit0', LIT | SHIFT, N=N)
    # the foot: two legs of steel, a bar between them, castors
    if L < 2:
        for s in (1, -1):
            g.box((s * 0.155, 0.105, 0), (0.028, 0.115, 0.028), 'black', bevel=0.004 if L == 0 else 0)
            g.box((s * 0.155, 0.052, 0), (0.030, 0.026, 0.30), 'black', bevel=0.005 if L == 0 else 0)
            if L == 0:
                for z in (0.125, -0.125):
                    g.tube([(s * 0.155 - 0.010, 0.020, z), (s * 0.155 + 0.010, 0.020, z)], 0.020, 12, 'tyre')
                    g.box((s * 0.155, 0.036, z), (0.026, 0.016, 0.030), 'steel', bevel=0.002)
            else:
                for z in (0.125, -0.125):
                    g.box((s * 0.155, 0.020, z), (0.020, 0.040, 0.036), 'tyre', skip=('top',))
        g.box((0, 0.052, 0), (0.29, 0.022, 0.028), 'black', bevel=0.004 if L == 0 else 0, skip=('left', 'right'))
        # its cable, coiled up and hung over the frame's foot
        if L == 0:
            a = np.linspace(0, 2 * math.pi * 2.6, 40)
            g.tube(np.stack([0.02 + 0.055 * np.cos(a), 0.075 + 0.038 * np.sin(a), -0.055 - 0.004 * a / 3], 1), 0.0042, 5, 'black')
    else:
        g.box((0, 0.10, 0), (0.33, 0.11, 0.03), 'black', skip=('top', 'bottom'))
        g.box((0, 0.03, 0), (0.33, 0.05, 0.29), 'black')


# ---- the banner
POLE, ARM, CLOTH_W, CLOTH_H = 2.40, 2.345, 0.60, 1.80


def flag(g, L):
    """a のぼり: a telescopic pole in a foot of water, an arm at its head"""
    n = (8, 5, 3)[L]
    g.tube([(0, 0.12, 0), (0, 1.35, 0)], 0.0125, n, 'white', caps=(False, L < 2))
    g.tube([(0, 1.35, 0), (0, POLE, 0)], 0.0102, n, 'white')
    if L < 2:
        g.tube([(0, 1.335, 0), (0, 1.375, 0)], 0.0165, n, 'black')
        g.tube([(0, POLE - 0.015, 0), (0, POLE + 0.018, 0)], 0.0145, n, 'black')
    g.tube([(-0.02, ARM + 0.018, 0), (CLOTH_W + 0.03, ARM + 0.018, 0)], 0.0058, n if L else 6, 'white')
    # the foot: a tank for 16 l of water, blow-moulded, a neck for the pole
    q = [(0.0, 0.0), (0.150, 0.0), (0.186, 0.014), (0.192, 0.045), (0.186, 0.088), (0.160, 0.116), (0.085, 0.135), (0.048, 0.155), (0.042, 0.27), (0.034, 0.285), (0.0, 0.285)] if L == 0 else [(0.186, 0.0), (0.192, 0.05), (0.160, 0.116), (0.050, 0.15), (0.040, 0.28), (0.0, 0.285)] if L == 1 else [(0.19, 0.0), (0.17, 0.11), (0.04, 0.16), (0.03, 0.28)]
    seg = (20, 10, 5)[L]
    g.lathe(q, seg, 'white', sharp=60)
    if L == 0:
        g.lathe([(0.0225, 0.0), (0.0225, 0.018), (0, 0.018)], 10, 'black', centre=(0.105, 0.128, 0.045))
        g.tube([(0.030, 0.235, 0), (0.062, 0.235, 0)], 0.0085, 6, 'black')


def flag_cloth(g, L):
    """its cloth: to the left of the pole (+x: to the right of whoever stands before it), loops at its side and its head"""
    nx, ny = (6, 4, 2)[L], (18, 9, 4)[L]
    s, t = np.meshgrid(np.linspace(0, 1, nx + 1), np.linspace(0, 1, ny + 1))
    x = 0.022 + CLOTH_W * s
    y = ARM - CLOTH_H * t - 0.012 * s * t
    # it hangs from its loops in soft folds
    z = 0.016 * np.sin(t * 9 + s * 3.2) * s * (0.3 + t) + 0.012 * np.sin(s * 7 + t * 2.0) * (0.25 + t)
    P = np.stack([x, y, z], -1)
    loose = np.clip(s * (0.25 + 0.75 * t) + 0.12 * t, 0, 1)
    g.grid(P, 'flag0', SHIFT | CLOTH, two=True, loose=loose)
    if L == 0:
        for k in range(5):
            y0 = ARM - 0.06 - k * (CLOTH_H - 0.12) / 4
            g.quad((-0.013, y0 + 0.016, 0.012), (-0.013, y0 - 0.016, 0.012), (0.028, y0 - 0.016, 0.004), (0.028, y0 + 0.016, 0.004), 'foam', two=True)
        for k in range(3):
            x0 = 0.08 + k * 0.22
            g.quad((x0 - 0.016, ARM + 0.026, 0.006), (x0 - 0.016, ARM - 0.006, 0.006), (x0 + 0.016, ARM - 0.006, 0.006), (x0 + 0.016, ARM + 0.026, 0.006), 'foam', two=True)


# ---- umbrellas
def rack(g, L):
    """a stand for 24 umbrellas: 523 × 366 × 500 mm, tube and wire, a tray for the drops"""
    w, h, d = 0.255, 0.50, 0.175
    n = (7, 4, 3)[L]
    for sx in (1, -1):
        for sz in (1, -1):
            g.tube([(sx * w, 0.0, sz * d), (sx * w, h, sz * d)], 0.0085, n, 'grey')
    for y in ((h - 0.008, 0.20) if L < 2 else (h - 0.008,)):
        for a, b in (((-w, y, d), (w, y, d)), ((-w, y, -d), (w, y, -d)), ((w, y, -d), (w, y, d)), ((-w, y, -d), (-w, y, d))):
            g.tube([a, b], 0.0075, n, 'grey', caps=(False, False))
    if L < 2:
        for i in range(1, 6 if L == 0 else 3):
            x = -w + 2 * w * i / (6 if L == 0 else 3)
            g.tube([(x, h - 0.008, -d), (x, h - 0.008, d)], 0.0038, (5, 3)[L], 'grey', caps=(False, False))
        for i in range(1, 4 if L == 0 else 2):
            z = -d + 2 * d * i / (4 if L == 0 else 2)
            g.tube([(-w, h - 0.008, z), (w, h - 0.008, z)], 0.0038, (5, 3)[L], 'grey', caps=(False, False))
    g.box((0, 0.028, 0), (2 * w - 0.02, 0.036, 2 * d - 0.02), 'steel', bevel=0.006 if L == 0 else 0)


#: where they stand in it (x, z), how they lean, whose they are: 0 = clear film, 1 = black, 2 = dark cloth in the thing's colour
HELD = ((-0.205, 0.115, 0.05, -0.04, 0), (-0.13, -0.09, -0.06, 0.05, 0), (-0.04, 0.10, 0.03, 0.06, 1), (0.04, -0.12, -0.05, -0.05, 0), (0.12, 0.05, 0.05, 0.04, 2), (0.205, -0.06, 0.04, -0.06, 0), (0.20, 0.12, -0.03, 0.05, 1))


def closed(g, L, k, film):
    """a closed umbrella, its tip down: the film wound round the stick, eight ribs, the crook above"""
    n = (10, 6, 4)[L]
    if film:
        prof = [(0.007, 0.075), (0.020, 0.16), (0.030, 0.30), (0.036, 0.46), (0.030, 0.565), (0.012, 0.60)]
        prof = prof if L < 2 else [prof[0], prof[3], prof[5]]
        a = np.linspace(0, 2 * math.pi, n * 2 + 1)
        q = np.array(prof)
        fold = np.where(np.arange(n * 2 + 1) % 2 == 0, 1.0, 0.72)
        P = np.stack([np.stack([r * fold * np.sin(a + 5 * y), np.full(len(a), y), r * fold * np.cos(a + 5 * y)], 1) for r, y in q[::-1]])
        g.grid(P, 'vinyl' if k == 0 else 'cloth', (0 if k == 0 else TINT), two=k == 0)
        return
    g.tube([(0, 0.03, 0), (0, 0.72, 0)], 0.0042 if k == 0 else 0.0048, (6, 4, 3)[L], 'chrome')
    # the crook
    t = np.radians(np.linspace(180, -25, (9, 5, 3)[L]))
    hook = [(0, 0.655, 0), (0, 0.80, 0)] + [(0.030 + 0.030 * math.cos(q), 0.80 + 0.030 * math.sin(q), 0) for q in t]
    g.tube(hook, 0.0088, (7, 4, 3)[L], 'white' if k == 0 else 'black')
    if k == 0 and L == 0:
        for j in range(8):
            q = j * math.pi / 4
            g.tube([(0.010 * math.sin(q), 0.61, 0.010 * math.cos(q)), (0.031 * math.sin(q + 0.6), 0.45, 0.031 * math.cos(q + 0.6)), (0.006 * math.sin(q + 1.5), 0.09, 0.006 * math.cos(q + 1.5))], 0.0011, 3, 'chrome', caps=(False, False))


def umbrellas(g, L, film=False):
    for i, (x, z, ax, az, k) in enumerate(HELD):
        if film != (k == 0) and film:
            continue
        with g.at((x, 0.035, z), turn(ax, i * 1.3, az)):
            if film:
                closed(g, L, 0, True)
            else:
                closed(g, L, k, False)
                if k:
                    closed(g, L, k, True)

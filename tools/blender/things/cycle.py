"""
The bicycles: a city bicycle of 26 inches as it stands about everywhere (シティサイクル, "ママチャリ"), and the parts of the
one with a child's seat and a battery.

Sizes: tyre 26 × 1 3/8 (590 mm rim, 37 mm wide: ⌀ 664 mm), wheels 1.10 m apart, 1.8 m from mudguard to mudguard, bars
0.56 m wide and 1.05 m high, saddle at 0.86 m (a shop's sheet: 1870 mm long, saddle from 765 mm); the head tube at 69°, the
seat tube at 70°, chain stays of 465 mm as such frames have. The chain runs on the right hand (-x).
"""
import math

import numpy as np

from thing_kit import SHIFT, TINT, bezier, spline, spot, turn, unit

WHEEL, TYRE = 0.332, 0.0178
REAR, FRONT = np.array([0, WHEEL, -0.55]), np.array([0, WHEEL, 0.55])
BB = np.array([0, 0.285, -0.085])


def seat(s):
    """a place on the seat tube, s m above the bottom bracket"""
    a = math.radians(70)
    return BB + s * np.array([0, math.sin(a), -math.cos(a)])


def steer(s):
    """a place on the steering axis"""
    return np.array([0, 0.312, 0.4986]) + s * np.array([0, 0.934, -0.358])


def both(f):
    for s in (1, -1):
        f(s)


def side(p, s):
    return np.asarray(p, float) * np.array([s, 1, 1])


def wheel(g, at, L):
    seg, n = (40, 20, 12)[L], (8, 5, 3)[L]
    with g.at(at):
        g.ring((0, 0, 0), WHEEL - TYRE, TYRE, seg, n, 'tyre', repeat=(5, 4, 1)[L], flat=0.95)
        if L < 2:
            # the rim: its inner side
            g.ring((0, 0, 0), WHEEL - 0.0395, 0.0115, seg, (5, 4)[L], 'chrome', flat=1.05, profile=(math.radians(60), math.radians(105), math.pi, math.radians(255), math.radians(300)) if L == 0 else (math.radians(65), math.pi, math.radians(295)))


def spokes(g, at, L):
    """18 of them to each side of the hub, the other side's between them"""
    R = WHEEL - 0.045
    with g.at(at):
        for s in ((1, -1) if L == 0 else (1,)):
            n = (12, 1, 1)[L]
            if n == 1:
                g.quad((0, R, R), (0, -R, R), (0, -R, -R), (0, R, -R), 'spokes', two=True, rect=(0.0, 0.0, 1, 1))
                continue
            a = np.linspace(0, 2 * math.pi, n + 1) + (0 if s > 0 else math.radians(10))
            uv = np.linspace(0, 2 * math.pi, n + 1)
            r = np.array([0.03, R / math.cos(math.pi / n)])
            P = np.stack([np.stack([np.full(n + 1, s * x), rr * np.sin(a), rr * np.cos(a)], 1) for rr, x in ((r[1], 0.003), (r[0], 0.031))])
            U = np.stack([spot('spokes', 0.5 - 0.5 * rr / R * np.cos(uv), 0.5 - 0.5 * rr / R * np.sin(uv)) for rr in (min(r[1], R), r[0])])
            g.grid(P if s > 0 else P[:, ::-1], 'spokes', uv=U if s > 0 else U[:, ::-1], two=True)


def mudguard(g, at, R, a0, a1, wide, L, cell='steel', flags=SHIFT):
    """a strip of sheet round a wheel, its section a flat arch: outside and inside"""
    n, m = (22, 10, 5)[L], (4, 2, 1)[L]
    a = np.radians(np.linspace(a0, a1, n + 1))
    q = np.linspace(-1, 1, m + 1)
    drop = 0.013 * q * q if m > 1 else np.zeros(m + 1)
    P = np.stack([np.stack([wide / 2 * q, (R - drop) * math.sin(b), (R - drop) * math.cos(b)], 1) for b in a]) + at
    # (rows go round the wheel from the front: seen from outside +x is on the right only when they run down)
    g.grid(P[:, ::-1] if a1 > a0 else P, cell, flags, two=True)


def frame(g, L):
    n = (9, 5, 3)[L]
    k = (14, 7, 4)[L]
    # ---- two tubes low enough to step through
    top = spline([steer(0.50), (0, 0.645, 0.262), (0, 0.52, 0.155), (0, 0.455, 0.045), (0, 0.437, -0.06), seat(0.158)], k)
    low = spline([steer(0.478), (0, 0.565, 0.247), (0, 0.415, 0.13), (0, 0.32, 0.02), BB + (0, 0.004, 0.02)], k)
    g.tube(top, 0.0145, n, 'paint', TINT, caps=(False, False))
    g.tube(low, 0.0158, n, 'paint', TINT, caps=(False, False))
    g.tube([steer(0.47), steer(0.605)], 0.0185, (12, 6, 4)[L], 'paint', TINT)
    g.tube([BB, seat(0.43)], 0.0145, n, 'paint', TINT)
    if L < 2:
        for s, h in ((0.466, 0.012), (0.602, 0.014)):
            g.tube([steer(s), steer(s + h)], 0.0215, (12, 6)[L], 'chrome')
        g.tube([BB + (-0.036, 0, 0), BB + (0.036, 0, 0)], 0.022, (12, 6)[L], 'paint', TINT)
        g.tube([seat(0.415), seat(0.44)], 0.0185, (12, 6)[L], 'chrome')
        # a brace between the two tubes
        g.tube([top[k // 2], low[k // 2 + 1]], 0.008, (6, 4)[L], 'paint', TINT, caps=(False, False))

    def rear(s):
        a, b = side(seat(0.40) + (0.014, 0, 0), s), side(REAR + (0.062, 0.006, 0.008), s)
        g.tube(bezier(a, a + (s * 0.03, -0.09, -0.07), b + (0, 0.12, 0.10), b, n=(6, 3, 1)[L]), 0.0072, (7, 4, 3)[L], 'paint', TINT, caps=(False, False))
        c = side(BB + (0.03, 0.0, -0.02), s)
        g.tube(bezier(c, c + (s * 0.012, 0, -0.14), b + (0, -0.006, 0.14), b, n=(5, 3, 1)[L]), 0.0088, (7, 4, 3)[L], 'paint', TINT, caps=(False, False))
        if L == 0:
            g.box(REAR + (s * 0.062, 0, 0), (0.006, 0.038, 0.034), 'paint', TINT, bevel=0.002)
        # the fork
        d, e = side(steer(0.437) + (0.036, 0, 0), s), side(FRONT + (0.048, 0, 0), s)
        g.tube(bezier(d, side(steer(0.30) + (0.040, 0, 0), s), side(steer(0.12) + (0.045, 0.012, 0), s), e, n=(9, 5, 2)[L]), np.linspace(0.0118, 0.0072, (9, 5, 2)[L] + 1), (8, 5, 3)[L], 'paint', TINT, caps=(False, True))
    both(rear)
    if L < 2:
        g.box(steer(0.446), (0.095, 0.022, 0.03), 'paint', TINT, bevel=0.007, rot=turn(math.radians(-21)))


def drive(g, L):
    """the case round the chain, cranks and pedals; hubs, the brake on the rear one"""
    m = (13, 7, 4)[L]
    a0 = np.radians(np.linspace(-96, 88, m))
    a1 = np.radians(np.linspace(88, 264, m))
    case = lambda r0, r1: np.concatenate([np.stack([BB[2] + r0 * np.cos(a0), BB[1] + r0 * np.sin(a0)], 1), np.stack([REAR[2] + r1 * np.cos(a1), REAR[1] + r1 * np.sin(a1)], 1)])
    g.plate(case(0.096, 0.05), -0.044, -0.072, 'steel', SHIFT, bevel=0.007 if L < 2 else 0)
    if L == 0:
        g.plate(case(0.07, 0.028), -0.070, -0.076, 'steel', SHIFT, bevel=0.003)
    if L < 2:
        g.tube([REAR + (-0.044, 0, 0), REAR + (0.03, 0, 0)], (0.020), (12, 6)[L], 'alu')
        g.tube([REAR + (0.03, 0, 0), REAR + (0.056, 0, 0)], 0.043, (16, 8)[L], 'black')
        g.tube([REAR + (-0.082, 0, 0), REAR + (0.082, 0, 0)], 0.0075, (6, 4)[L], 'chrome')
        g.tube([FRONT + (-0.036, 0, 0), FRONT + (0.036, 0, 0)], (0.017), (12, 6)[L], 'alu')
        g.tube([FRONT + (-0.062, 0, 0), FRONT + (0.062, 0, 0)], 0.0075, (6, 4)[L], 'chrome')
    # cranks: the right one ahead and a little down
    way = np.array([0, math.sin(math.radians(-22)), math.cos(math.radians(-22))])
    for s, d in ((-1, way), (1, -way)):
        x = 0.083 if s < 0 else 0.066
        a, b = BB + (s * x, 0, 0), BB + (s * (x + 0.008), 0, 0) + 0.165 * d
        if L < 2:
            g.tube([a, b], (0.0115, 0.0085), (8, 4)[L], 'alu', flat=0.6, up=np.cross(d, [1, 0, 0]))
            g.tube([BB + (s * 0.03, 0, 0), a + (s * 0.007, 0, 0)], 0.012, (8, 4)[L], 'chrome')
        c = b + (s * 0.056, 0, 0)
        g.box(c, (0.088, 0.022, 0.058), 'black', bevel=0.004 if L == 0 else 0, faces={'front': ('orange', 0), 'back': ('orange', 0)} if L == 0 else None)


def metal(g, L):
    """what is silver on most, black on some: mudguards, the carrier, the stand, the bars"""
    # (as an old one's do, the mudguards end where the road begins)
    mudguard(g, REAR, WHEEL + 0.021, 22, 203, 0.056, L)
    mudguard(g, FRONT, WHEEL + 0.021, 34, 184, 0.052, L)
    if L == 0:
        for s in (1, -1):
            for a, x in ((96, 0.02), (150, 0.022)):
                e = REAR + (WHEEL + 0.012) * np.array([0, math.sin(math.radians(a)), math.cos(math.radians(a))])
                if a > 100:
                    g.tube([side(REAR + (0.068, 0.0, 0), s), side(e + (x, 0, 0), s)], 0.0022, 4, 'steel', SHIFT, caps=(False, False))
            e = FRONT + (WHEEL + 0.012) * np.array([0, math.sin(math.radians(150)), math.cos(math.radians(150))])
            g.tube([side(FRONT + (0.054, 0.0, 0), s), side(e + (0.02, 0, 0), s)], 0.0022, 4, 'steel', SHIFT, caps=(False, False))
    # ---- the carrier over the rear wheel
    y = 0.716
    r, n = 0.0052, (6, 4, 3)[L]
    rail = [(0.026, 0.665, -0.236), (0.05, y - 0.006, -0.30), (0.058, y, -0.36), (0.06, y, -0.62), (0.052, y, -0.70), (0.03, y, -0.722), (0, y, -0.727)]
    both(lambda s: g.tube(spline([side(p, s) for p in rail], (14, 8, 3)[L]), r, n, 'steel', SHIFT, caps=(False, False)))
    if L < 2:
        for z in ((-0.36, -0.46, -0.56, -0.66) if L == 0 else (-0.40, -0.62)):
            g.tube([(-0.059, y, z), (0.059, y, z)], 0.0042, n, 'steel', SHIFT, caps=(False, False))
        both(lambda s: g.tube([side((0.069, 0.335, -0.55), s), side((0.0635, y - 0.004, -0.605), s)], 0.0052, n, 'steel', SHIFT, caps=(False, False)))
    if L == 0:
        # its sprung clip
        g.tube(spline([(0.022, y + 0.008, -0.37), (0.024, y + 0.016, -0.52), (0.016, y + 0.018, -0.63), (0, y + 0.018, -0.645), (-0.016, y + 0.018, -0.63), (-0.024, y + 0.016, -0.52), (-0.022, y + 0.008, -0.37)], 16), 0.0033, 5, 'steel', SHIFT)
    # ---- the stand: two legs, a bow behind the tyre
    leg = [(0.074, 0.318, -0.545), (0.082, 0.24, -0.562), (0.118, 0.06, -0.60), (0.128, 0.018, -0.622), (0.118, 0.010, -0.675), (0.07, 0.010, -0.712), (0, 0.010, -0.72)]
    both(lambda s: g.tube(spline([side(p, s) for p in leg], (14, 7, 3)[L]), 0.0088, (7, 4, 3)[L], 'steel', SHIFT, caps=(False, False)))
    if L == 0:
        both(lambda s: g.box((s * 0.078, 0.327, -0.546), (0.007, 0.07, 0.03), 'steel', SHIFT, bevel=0.002, rot=turn(0.12)))


BAR = [(0, 0.995, 0.237), (0.045, 0.998, 0.243), (0.108, 1.032, 0.256), (0.176, 1.048, 0.224), (0.234, 1.037, 0.138), (0.262, 1.024, 0.04), (0.268, 1.018, -0.035)]


def bars(g, L):
    """stem, bars, grips, levers; saddle and its post; lock, lamp and reflector"""
    g.tube([steer(0.60), steer(0.725)], 0.0112, (10, 5, 3)[L], 'chrome')
    if L < 2:
        g.tube([(-0.024, 0.995, 0.237), (0.024, 0.995, 0.237)], 0.0165, (10, 5)[L], 'chrome')
    line = spline(BAR, 40)
    cut = 27
    def half(s):
        bar = [side(p, s) for p in line[:cut + 1:(3, 5, 9)[L]]] + ([side(line[cut], s)] if L else [])
        g.tube(bar, 0.0111, (9, 5, 3)[L], 'chrome', caps=(False, False))
        grip = [side(p, s) for p in line[cut::(3, 6, 13)[L]]]
        r = np.full(len(grip), 0.0165)
        if L == 0:
            r[-1], r[0] = 0.0178, 0.0172
        g.tube(grip, r, (10, 6, 4)[L], 'black')
        if L == 2:
            return
        # the lever before the grip, its clamp
        pivot = side((0.205, 1.043, 0.186), s)
        g.box(pivot, (0.024, 0.024, 0.03), 'black' if L == 0 else 'alu', bevel=0.005 if L == 0 else 0)
        g.tube(spline([side(p, s) for p in ((0.21, 1.032, 0.198), (0.254, 1.02, 0.176), (0.279, 1.008, 0.10), (0.283, 1.004, 0.02))], (8, 3)[L]), 0.0062, (6, 3)[L], 'alu', flat=0.55)
    both(half)
    if L == 0:
        # the cables: the front brake's, the rear one's, the bell
        for pts in (((0.205, 1.04, 0.205), (0.15, 1.055, 0.30), (0.055, 0.97, 0.345), (0.03, 0.85, 0.345), (0.03, 0.735, 0.362)), ((-0.205, 1.04, 0.205), (-0.14, 1.04, 0.31), (-0.05, 0.95, 0.335), (-0.028, 0.82, 0.318), (-0.02, 0.70, 0.29), (-0.018, 0.545, 0.17), (-0.018, 0.47, 0.03))):
            g.tube(spline(pts, 12), 0.0026, 5, 'black', caps=(False, False))
        with g.at((0.15, 1.056, 0.236), turn(0.2, 0, 0.1)):
            g.lathe([(0.0, 0.004), (0.021, 0.004), (0.0225, 0.010), (0.0205, 0.019), (0.014, 0.0255), (0, 0.028)], 12, 'chrome')
        # the front brake over the mudguard
        g.box((0, 0.705, 0.373), (0.07, 0.034, 0.018), 'alu', bevel=0.005, rot=turn(math.radians(-21)))
    # ---- the saddle
    g.tube([seat(0.43), seat(0.545)], 0.0128, (9, 5, 3)[L], 'chrome')
    rows = [(-0.150, 0.010, 0.836, 0.012), (-0.158, 0.021, 0.846, 0.028), (-0.19, 0.029, 0.853, 0.042), (-0.24, 0.037, 0.854, 0.050), (-0.29, 0.056, 0.855, 0.056), (-0.335, 0.083, 0.859, 0.062), (-0.375, 0.102, 0.867, 0.068), (-0.405, 0.100, 0.869, 0.062), (-0.424, 0.078, 0.862, 0.046), (-0.430, 0.045, 0.853, 0.026)]
    rows = rows if L == 0 else rows[::2] + rows[-1:] if L == 1 else [rows[1], rows[4], rows[7], rows[9]]
    m = (14, 8, 5)[L]
    b = np.linspace(0, 2 * math.pi, m + 1)
    P = []
    for z, w, y, h in rows:
        c, s = np.cos(b), np.sin(b)
        # flat on top, its flanks drawn in
        px = w * np.sign(c) * np.abs(c) ** 0.72 * np.where(s < 0, 0.86, 1)
        py = np.where(s > 0, y - 0.022 + 0.022 * np.abs(s) ** 0.8, y - 0.022 - (h - 0.022) * np.abs(s) ** 0.6)
        P.append(np.stack([px, py, np.full(m + 1, z)], 1))
    P = np.array(P)
    g.grid(P, 'saddle')
    g.fan(P[0, :m], (0, 0, 1), 'saddle')
    g.fan(P[-1, :m][::-1], (0, 0, -1), 'saddle')
    if L == 0:
        # two springs under it, its rails
        for s in (1, -1):
            t = np.linspace(0, 1, 29)
            a = t * 2 * math.pi * 3.5
            g.tube(np.stack([s * 0.055 + 0.0155 * np.cos(a), 0.762 + 0.048 * t, -0.385 + 0.0155 * np.sin(a)], 1), 0.0032, 4, 'chrome')
            g.tube([(s * 0.055, 0.764, -0.385), (s * 0.02, 0.768, -0.30), (s * 0.012, 0.80, -0.19)], 0.004, 4, 'chrome')
    if L < 2:
        g.box(seat(0.545) + (0, 0.004, 0), (0.04, 0.026, 0.036), 'steel', bevel=0.005 if L == 0 else 0)
        # the ring lock over the tyre, on the stays
        with g.at((0, 0.578, -0.318), turn(math.radians(-32))):
            q = np.radians(np.linspace(-215, 35, (14, 6)[L]))
            g.tube(np.stack([0.049 * np.cos(q), np.zeros(len(q)), -0.049 * np.sin(q)], 1), 0.0095, (6, 4)[L], 'grey', flat=1.25)
            g.box((0.045, 0, -0.035), (0.03, 0.026, 0.05), 'black', bevel=0.005 if L == 0 else 0)
        # the lamp on the fork, the reflector behind
        with g.at((0.082, 0.585, 0.425)):
            g.tube([(0, 0, -0.03), (0, 0, 0.0), (0, 0, 0.034)], (0.018, 0.027, 0.029), (12, 6)[L], 'black', caps=(True, False))
            g.fan([(0.028 * math.sin(a), 0.028 * math.cos(a), 0.033) for a in np.linspace(2 * math.pi, 0, (12, 6)[L], endpoint=False)], (0, 0, 1), 'lens')
            g.tube([(-0.03, -0.01, 0), (0, -0.01, 0)], 0.006, 4, 'steel')
    a = math.radians(163)
    with g.at(REAR + (WHEEL + 0.028) * np.array([0, math.sin(a), math.cos(a)]), turn(math.radians(-4))):
        n = (10, 6, 4)[L]
        g.fan([(0.026 * math.sin(q), 0.026 * math.cos(q), -0.008) for q in np.linspace(0, 2 * math.pi, n, endpoint=False)], (0, 0, -1), 'red')
        if L == 0:
            g.tube([(0, 0, -0.008), (0, 0, 0.01)], 0.027, n, 'black', caps=(False, True))


# ---- the basket: top, bottom (half width, z from, z to), and their heights
TOP, FOOT, HIGH, DEEP = (0.176, 0.312, 0.602), (0.138, 0.338, 0.536), 0.985, 0.738


def _corner(row, sx, end):
    return np.array([sx * row[0], HIGH if row is TOP else DEEP, row[1 + end]])


def basket(g, L):
    """the rims and stays of the wire basket (its wires are thin: `basket_wires`)"""
    n = (6, 4, 3)[L]
    def loop(row, r):
        w, a, b = row
        y = HIGH if row is TOP else DEEP
        c = 0.03
        pts = [(w - c, y, a), (w, y, a + c), (w, y, b - c), (w - c, y, b), (-w + c, y, b), (-w, y, b - c), (-w, y, a + c), (-w + c, y, a), (w - c, y, a)]
        if L == 0:
            g.tube(spline(pts, 28), r, n, 'steel', SHIFT, caps=(False, False))
        else:
            for p, q in zip(pts[:-1], pts[1:]):
                if L == 1 or np.linalg.norm(np.subtract(p, q)) > 0.05:
                    g.tube([p, q], r, n, 'steel', SHIFT, caps=(False, False))
    loop(TOP, 0.0048)
    if L < 2:
        loop(FOOT, 0.0036)
        both(lambda s: g.tube(spline([side((0.052, 0.335, 0.556), s), side((0.09, 0.55, 0.60), s), side((0.105, 0.735, 0.505), s)], (8, 3)[L]), 0.0042, n, 'steel', SHIFT, caps=(False, False)))
        g.box((0, 0.885, 0.302), (0.075, 0.07, 0.022), 'black', bevel=0.004 if L == 0 else 0)


def basket_wires(g, L):
    """its five sides as wire mesh"""
    c = lambda row, sx, end: _corner(row, sx, end)
    # front, back, the two flanks, the bottom; seen from outside, and from inside
    g.quad(c(TOP, -1, 1), c(FOOT, -1, 1), c(FOOT, 1, 1), c(TOP, 1, 1), 'mesh', two=True)
    g.quad(c(TOP, 1, 0), c(FOOT, 1, 0), c(FOOT, -1, 0), c(TOP, -1, 0), 'mesh', two=True)
    g.quad(c(TOP, 1, 1), c(FOOT, 1, 1), c(FOOT, 1, 0), c(TOP, 1, 0), 'mesh', rect=(0, 0, 0.8, 1), two=True)
    g.quad(c(TOP, -1, 0), c(FOOT, -1, 0), c(FOOT, -1, 1), c(TOP, -1, 1), 'mesh', rect=(0, 0, 0.8, 1), two=True)
    g.quad(c(FOOT, -1, 0), c(FOOT, -1, 1), c(FOOT, 1, 1), c(FOOT, 1, 0), 'mesh', rect=(0, 0, 0.75, 0.6), two=True)


def tub(g, L):
    """the other kind of basket: black plastic, its sides nearly shut"""
    m = (5, 3, 1)[L]
    c = 0.035
    def loop(w, a, b, y):
        pts = []
        for sx, sz, q0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
            for q in np.radians(np.linspace(q0, q0 + 90, m + 1)):
                pts.append((sx * (w - c) + c * math.cos(q), y, (b - c if sz > 0 else a + c) + c * math.sin(q)))
        return np.array(pts + pts[:1])
    rows = [(0.178, 0.306, 0.606, 0.985), (0.186, 0.300, 0.614, 0.981), (0.186, 0.300, 0.614, 0.955), (0.172, 0.312, 0.592, 0.948), (0.140, 0.334, 0.540, 0.742), (0.128, 0.342, 0.528, 0.734)]
    if L:
        rows = [rows[0], rows[1], rows[4]]
    P = np.array([loop(*r) for r in rows])
    g.grid(P[:, ::-1], 'black')
    # inside: down to its floor
    inner = np.array([loop(0.178, 0.306, 0.606, 0.985), loop(0.134, 0.340, 0.534, 0.748)])
    g.grid(inner, 'black', open_=np.stack([np.full(P.shape[1], 0.9), np.full(P.shape[1], 0.45)]))
    g.fan(inner[1][:-1][::-1], (0, 1, 0), 'black', open_=0.5)
    g.fan(P[-1][:-1], (0, -1, 0), 'black')
    if L < 2:
        both(lambda s: g.tube(spline([side((0.052, 0.335, 0.556), s), side((0.09, 0.55, 0.60), s), side((0.105, 0.735, 0.505), s)], (8, 3)[L]), 0.0042, (6, 4)[L], 'steel', SHIFT, caps=(False, False)))


def battery(g, L):
    """behind the seat tube; the motor under the cranks"""
    d = unit(seat(1) - BB)
    a = math.atan2(-d[2], d[1])
    with g.at(seat(0.235) + (0, 0.018, -0.062), turn(-a)):
        g.box((0, 0, 0), (0.088, 0.33, 0.078), 'black', bevel=(0.014, 0.008, 0)[L])
        if L == 0:
            g.box((0, 0.176, 0), (0.05, 0.02, 0.05), 'grey', bevel=0.006)
            g.box((0.045, 0.06, 0), (0.002, 0.14, 0.03), 'white')
    if L < 2:
        g.tube([BB + (-0.044, -0.012, 0.03), BB + (0.05, -0.012, 0.03)], 0.075, (18, 8)[L], 'grey')


def child_seat(g, L):
    """a seat with a high back over the rear wheel, wells for the feet at its sides"""
    # its shell in plan: from the left front round the back to the right front
    plan = [(0.165, -0.40), (0.178, -0.50), (0.17, -0.61), (0.125, -0.685), (0.0, -0.71), (-0.125, -0.685), (-0.17, -0.61), (-0.178, -0.50), (-0.165, -0.40)]
    line = spline([(x, 0, z) for x, z in plan], (16, 8, 4)[L])
    n = len(line)
    q = np.linspace(-1, 1, n)
    head = 0.90 + 0.27 * smoothstep(0.62, 0.30, np.abs(q))
    m = (7, 3, 1)[L]
    def shell(out):
        rows = []
        for k in range(m + 1):
            t = 1 - k / m
            y = 0.745 + (head - 0.745) * t
            lean = 0.055 * np.clip((y - 0.86) / 0.3, 0, 1) * smoothstep(0.8, 0.3, np.abs(q))
            nrm = unit(np.stack([line[:, 0], np.zeros(n), (line[:, 2] + 0.55) * 1.2], 1))
            rows.append(line * (1, 0, 1) + np.stack([np.zeros(n), y, -lean], 1) + nrm * (0.012 if out else 0) - nrm * 0.018 * (1 - t))
        return np.array(rows)
    A, B = shell(True), shell(False)
    # (the line runs from +x round the back to -x: from behind, that is left to right)
    g.grid(A, 'black')
    g.grid(B[:, ::-1], 'black')
    g.grid(np.stack([B[0], A[0]]), 'black')
    for e in (0, -1):
        s = np.stack([A[:, e], B[:, e]], 1)
        g.grid(s[:, ::-1] if e == 0 else s, 'black')
    r = (0.02, 0.01, 0)[L]
    g.box((0, 0.775, -0.545), (0.30, 0.06, 0.29), 'black', bevel=r)
    g.box((0, 0.822, -0.53), (0.25, 0.045, 0.25), 'grey', bevel=r)
    g.box((0, 0.97, -0.682), (0.22, 0.22, 0.035), 'grey', bevel=r, rot=turn(0.13))
    if L < 2:
        g.box((0, 1.115, -0.71), (0.19, 0.10, 0.045), 'grey', bevel=r, rot=turn(0.16))
    for s in (1, -1):
        g.box((s * 0.196, 0.565, -0.435), (0.026, 0.40, 0.17), 'black', bevel=(0.010, 0.006, 0)[L], rot=turn(0.10))
        if L < 2:
            g.box((s * 0.158, 0.385, -0.405), (0.085, 0.022, 0.17), 'black', bevel=(0.006, 0)[L])
    if L == 0:
        for s in (1, -1):
            g.tube(spline([(s * 0.05, 1.06, -0.668), (s * 0.06, 0.95, -0.640), (s * 0.045, 0.86, -0.55), (0, 0.852, -0.47)], 8), 0.013, 4, 'red', flat=0.18)
        # a bar to hold on to
        g.tube(spline([(0.165, 0.90, -0.42), (0.13, 0.955, -0.36), (0, 0.965, -0.345), (-0.13, 0.955, -0.36), (-0.165, 0.90, -0.42)], 14), 0.012, 8, 'black')


def smoothstep(a, b, v):
    t = np.clip((np.asarray(v, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def dress_guard(g, L):
    """plates beside the rear wheel that keep a coat out of it"""
    a = np.radians(np.linspace(28, 152, (10, 6, 3)[L]))
    o = [(REAR[2] + 0.332 * math.cos(q), REAR[1] + 0.332 * math.sin(q)) for q in a] + [(REAR[2] - 0.20, REAR[1] + 0.10), (REAR[2] - 0.06, REAR[1] + 0.035), (REAR[2] + 0.07, REAR[1] + 0.035), (REAR[2] + 0.20, REAR[1] + 0.09)]
    for s in (1, -1):
        g.plate(o, s * 0.040, s * 0.045, 'black')

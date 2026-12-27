"""
The scooter of those who deliver and those who go to work on it: 1.90 m long, small wheels, a leg shield, a box behind the seat, its rider in jacket and
helmet. Own design. (Its two wheels stand twice in the list of four: every vehicle has four.)
"""
import math
from types import SimpleNamespace

import numpy as np

import fleet_kit as F
import fleet_parts as X
import fleet_people as P_
import panelkit as pk
from fleet_looks import PICKS

FRONT, REAR, WHEEL = 0.660, -0.620, 0.235


def skin(v, mat, rows, deg=45, **k):
    """a shell over level rings: [(y, middle z, half width, half length, squareness)]"""
    n = X.n_(28, 12)
    t = np.arange(n) * 2 * math.pi / n
    e = lambda a, q: np.sign(a) * np.abs(a) ** q
    G = np.array([np.column_stack([e(np.cos(t), q) * w, np.full(n, y), z + e(np.sin(t), q) * d]) for y, z, w, d, q in rows])
    c = G.reshape(-1, 3).mean(0)
    v.add(mat, X.facing_out(pk.loft(G, True, (True, True), deg), c), **k)


def along(v, mat, rows, deg=45, **k):
    """a shell over upright rings: [(z, middle y, half width, half height, squareness)]"""
    n = X.n_(24, 12)
    t = np.arange(n) * 2 * math.pi / n
    e = lambda a, q: np.sign(a) * np.abs(a) ** q
    G = np.array([np.column_stack([e(np.cos(t), q) * w, y + e(np.sin(t), q) * h, np.full(n, z)]) for z, y, w, h, q in rows])
    v.add(mat, X.facing_out(pk.loft(G, True, (True, True), deg), G.reshape(-1, 3).mean(0)), **k)


def build():
    v = F.Vehicle('scooter', SimpleNamespace(body=None))
    v.rim, v.spokes, v.twin = 0.60, 6, False
    v.wheel = dict(R=WHEEL, w=0.095, at=[(0.0, WHEEL, FRONT)] * 2 + [(0.0, WHEEL, REAR)] * 2)
    for node, z in (('wheel0', FRONT), ('wheel2', REAR)):
        for out in (1, -1):
            c = np.array([0.0, WHEEL, z])
            if out > 0:
                X.tyre(v, node, c, WHEEL, 0.095, WHEEL * v.rim, 1)
            rim = WHEEL * v.rim
            v.add('alloy_dark', pk.lathe([(rim, 0.040), (rim - 0.012, 0.036), (rim - 0.020, 0.010)], c, (out, 0, 0), X.n_(28, 12), deg=40), node=node)
            for i in range(6):
                b = i * math.pi / 3
                e1, e2 = np.array([0, math.sin(b), math.cos(b)]), np.array([0, math.cos(b), -math.sin(b)])
                q = [c + e1 * r + e2 * s * w + np.array([out * 0.022, 0, 0]) for r, w in ((0.025, 0.016), (rim - 0.008, 0.010)) for s in (-1, 1)]
                v.add('alloy_dark', X.facing(pk.facet(np.array(q), [(0, 1, 3), (0, 3, 2)], 60), (out, 0, 0)), node=node)
            v.add('steel', pk.lathe([(0.095, 0.034), (0.050, 0.034)], c, (out, 0, 0), X.n_(24, 10)), node=node)
            v.add('alloy_dark', pk.lathe([(0.045, 0.02), (0.040, 0.045), (0.0, 0.048)], c, (out, 0, 0), X.n_(14, 8)), node=node)
    # ---- the fork and its guard, the leg shield, the floor, the body under the seat
    v.add('steel', pk.tube(np.array([[0.062, WHEEL, FRONT], [0.062, 0.62, 0.515]]), 0.020, X.n_(8, 5)), both=True)
    a = np.linspace(-0.15, math.pi * 0.80, X.n_(14, 7))
    rows = np.array([[[x, WHEEL + (WHEEL + d) * math.sin(t), FRONT + (WHEEL + d) * math.cos(t)] for t in a] for x, d in ((-0.066, 0.010), (-0.058, 0.032), (0.0, 0.040), (0.058, 0.032), (0.066, 0.010))])
    G = pk.facet(rows.reshape(-1, 3), pk.grid_tris(5, len(a)), 50)
    G = X.facing(G, (0, 1, 0))
    v.add('paint', G), v.add('trim', (G[0] - G[1] * 0.004, -G[1], G[2][:, ::-1]))
    skin(v, 'paint', [(0.300, 0.385, 0.165, 0.045, 0.7), (0.42, 0.405, 0.195, 0.055, 0.7), (0.60, 0.405, 0.200, 0.065, 0.7), (0.76, 0.385, 0.170, 0.075, 0.75), (0.86, 0.365, 0.110, 0.070, 0.85)])
    skin(v, 'trim', [(0.300, 0.352, 0.155, 0.040, 0.7), (0.60, 0.360, 0.180, 0.050, 0.7), (0.80, 0.340, 0.130, 0.050, 0.8)])
    skin(v, 'trim', [(0.215, 0.09, 0.115, 0.330, 0.45), (0.262, 0.09, 0.165, 0.340, 0.45), (0.292, 0.09, 0.168, 0.340, 0.45), (0.300, 0.09, 0.155, 0.330, 0.45)])
    along(v, 'paint', [(-0.140, 0.530, 0.120, 0.200, 0.75), (-0.20, 0.545, 0.150, 0.205, 0.7), (-0.42, 0.590, 0.160, 0.155, 0.7), (-0.66, 0.640, 0.135, 0.100, 0.7), (-0.86, 0.685, 0.090, 0.055, 0.75), (-0.90, 0.690, 0.060, 0.035, 0.8)])
    along(v, 'under', [(-0.16, 0.34, 0.09, 0.09, 0.7), (-0.40, 0.33, 0.10, 0.10, 0.7), (-0.62, 0.27, 0.07, 0.075, 0.8)])
    along(v, 'seat', [(-0.090, 0.745, 0.085, 0.030, 0.7), (-0.18, 0.765, 0.130, 0.045, 0.6), (-0.42, 0.785, 0.150, 0.045, 0.6), (-0.66, 0.810, 0.130, 0.040, 0.6), (-0.72, 0.810, 0.110, 0.028, 0.7)])
    # exhaust, stand, the guard and plate behind
    v.add('trim', pk.lathe([(0, 0.19), (0.040, 0.19), (0.052, 0.17), (0.052, -0.17), (0.042, -0.19), (0, -0.19)], (-0.150, 0.300, -0.66), pk.unit((0, 0.18, -1)), X.n_(16, 8)))
    X.box(v, 'trim', (0, 0.49, -0.90), (0.15, 0.20, 0.012), 0.004, turn=pk.rot((1, 0, 0), 14))
    X.picture(v, 'plate', 'plate_white', (0, 0.505, -0.918), (-1, 0, 0), (0, 1, -0.20), 0.200, 0.110)
    for k in range(4):
        X.picture(v, 'plate', 'digit_white', (0.060 - 0.040 * k, 0.490, -0.9185), (-1, 0, 0), (0, 1, -0.20), 0.032, 0.060, pick=PICKS[f'd{k + 1}'])
    X.box(v, 'red_on', (0, 0.690, -0.905), (0.125, 0.052, 0.024), 0.008)
    v.add('amber', X.ball((0.118, 0.645, -0.845), 0.028, X.n_(10, 6), (1.1, 0.8, 1.2)), both=True)
    # ---- the head: cowl, lamp, bars, mirrors, a screen
    along(v, 'paint', [(0.480, 0.955, 0.060, 0.040, 0.85), (0.450, 0.955, 0.105, 0.070, 0.8), (0.360, 0.965, 0.120, 0.075, 0.75), (0.270, 0.975, 0.090, 0.050, 0.8)])
    X.bowl(v, (0, 0.950, 0.487), (0, -0.05, 1), 0.056, deep=0.5, sx=1.35)
    v.add('glass_lamp', pk.lathe([(0.0, 0.010), (0.040, 0.007), (0.060, 0.0)], (0, 0.950, 0.490), (0, -0.05, 1), X.n_(20, 10), sx=1.35, deg=80))
    v.add('amber', X.ball((0.135, 0.900, 0.405), 0.030, X.n_(10, 6), (1.3, 0.8, 1.0)), both=True)
    v.add('trim', pk.tube(np.array([[0.05, 0.985, 0.335], [0.20, 1.005, 0.300], [0.335, 0.995, 0.245]]), [0.013, 0.013, 0.017], X.n_(8, 5)), both=True)
    v.add('trim', pk.tube(np.array([[0.215, 1.005, 0.295], [0.245, 1.10, 0.285], [0.290, 1.185, 0.275]]), 0.007, X.n_(6, 4)), both=True)
    v.add('trim', X.ball((0.315, 1.215, 0.275), 0.062, X.n_(14, 8), (1.15, 0.78, 0.35)), both=True)
    v.add('chrome', pk.lathe([(0.048, 0.0), (0.0, 0.0)], (0.315, 1.215, 0.2525), (0, 0, -1), X.n_(14, 8), sx=1.15, sy=0.78), both=True)
    # ---- the box
    X.box(v, 'trim', (0, 0.865, -0.760), (0.36, 0.035, 0.34), 0.01)
    v.add('paint', pk.bevel_box((0, 1.070, -0.790), (0.42, 0.375, 0.42), 0.035, X.n_(3, 1)))
    X.box(v, 'trim', (0, 1.165, -0.790), (0.428, 0.018, 0.428), 0.006)
    X.box(v, 'reflex', (0, 0.95, -1.002), (0.20, 0.04, 0.008), 0.003)
    # ---- who rides it
    hip = np.array([0.0, 0.868, -0.300])
    v.add('cloth1', X.ball((0, 0.868, -0.285), 0.165, X.n_(16, 9), (1.08, 0.62, 1.05)))
    c, up, ahead = P_.trunk(v, hip, 'cloth0', -4, wide=0.42, pick=PICKS['dress'])
    c = c - up * 0.030
    P_.head(v, c, 0, 0)
    for s in (1, -1):
        sh = hip + up * 0.455 + [s * 0.185, 0, 0]
        hand = np.array([s * 0.300, 1.015, 0.262])
        P_.limb(v, 'cloth0', [sh, 0.5 * (sh + hand) + [s * 0.075, -0.085, -0.02], hand + [0, 0.01, -0.05]], [0.066, 0.055, 0.040], pick=PICKS['dress'])
        v.add('trim', X.ball(hand, 0.046, X.n_(10, 6), (1.0, 0.8, 1.15)))
        P_.limb(v, 'cloth1', [hip + [s * 0.09, -0.02, 0.04], [s * 0.165, 0.830, 0.175], [s * 0.115, 0.375, 0.170]], [0.086, 0.072, 0.050])
        X.box(v, 'trim', (s * 0.115, 0.335, 0.215), (0.090, 0.080, 0.260), 0.025)
    # the helmet: a shell down to the ears, its visor
    n, m = X.n_(26, 12), X.n_(12, 7)
    a, b = np.linspace(0.02, 1.95, m), np.arange(n) * 2 * math.pi / n
    A, B = np.meshgrid(a, b, indexing='ij')
    low = np.where(np.cos(B) > 0.35, 1.32, 1.98)                             # before, up to the brow
    A = A * low / 1.95
    P = np.stack([np.sin(A) * np.sin(B) * 0.122, np.cos(A) * 0.142 + 0.012, np.sin(A) * np.cos(B) * 0.146 - 0.006], -1) + c
    v.add('helmet', X.facing_out(pk.facet(P.reshape(-1, 3), pk.grid_tris(m, n, False, True), 60), c))
    q = np.linspace(-1.15, 1.15, X.n_(12, 6))
    rows = np.array([[c + [math.sin(t) * 0.126, y, math.cos(t) * 0.152 - 0.004 + d] for t in q] for y, d in ((0.052, 0.0), (0.0, 0.008), (-0.075, 0.0))])
    v.add('visor', X.facing_out(pk.facet(rows.reshape(-1, 3), pk.grid_tris(3, len(q)), 60), c))
    return v


PAINT = (0.62, 0.62, 0.60)

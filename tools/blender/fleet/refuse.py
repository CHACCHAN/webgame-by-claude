"""
The dust cart that is about in the mornings and stands at every corner: the two-ton lorry's cab and frame, a closed body with ribs, and the tail with
its hopper that lifts. 5.60 × 1.88 × 2.35 m. The firm is invented.
"""
import numpy as np

import fleet_parts as X
import panelkit as pk
import truck as T


def slab(v, mat, outline, x0, x1, deg=30, r=0.02):
    """an outline in the side view [(z, y)] between two x, its edges rolled"""
    q = np.asarray(X.sk.rounded(outline, 0.05, 3), float)
    if pk.area2(q) < 0:
        q = q[::-1]
    inn = X.F.inset2(X.sk.resample(q, 0.06 if X.fine() else 0.16, closed=True), 0.0)
    rows = []
    for x, d in ((x0, r), (x0 + r * 0.3, r * 0.3), (x0 + r, 0.0), (x1 - r, 0.0), (x1 - r * 0.3, r * 0.3), (x1, r)):
        p = X.F.inset2(inn, d)
        rows.append(np.column_stack([np.full(len(p), x), p[:, 1], p[:, 0]]))
    c = np.array([(x0 + x1) / 2, q[:, 1].mean(), q[:, 0].mean()])
    v.add(mat, X.facing_out(pk.loft(np.array(rows), True, (True, True), deg), c))


def build():
    v = T.cab('refuse')
    T.frame_(v, -2.55, wide=0.92)
    W = 0.90
    slab(v, 'refuse', [(1.38, 0.93), (1.38, 2.08), (1.22, 2.26), (-1.52, 2.26), (-1.62, 0.93)], -W, W, r=0.05)
    # ribs round the body
    for z in (1.02, 0.42, -0.18, -0.78, -1.34):
        X.box(v, 'refuse', (W + 0.006, 1.58, z), (0.030, 1.18, 0.060), 0.010, both=True)
        X.box(v, 'refuse', (0, 2.262, z), (2 * W - 0.10, 0.030, 0.060), 0.010)
    X.box(v, 'refuse', (W + 0.004, 0.985, -0.12), (0.030, 0.080, 2.95), 0.010, both=True)
    # the tail that lifts: two cheeks, the hopper between them, its roof
    cheek = [(-1.60, 0.88), (-1.60, 2.30), (-1.92, 2.36), (-2.42, 1.92), (-2.62, 1.36), (-2.60, 0.98), (-2.30, 0.70), (-1.85, 0.70)]
    for a, b in ((W - 0.10, W + 0.02), (-W - 0.02, -W + 0.10)):
        slab(v, 'refuse', cheek, a, b, r=0.018)
    slab(v, 'refuse', [(-1.60, 1.70), (-1.60, 2.29), (-1.91, 2.345), (-2.40, 1.90), (-2.44, 1.72)], -W + 0.09, W - 0.09, r=0.010)
    slab(v, 'under', [(-1.70, 0.74), (-1.70, 1.72), (-1.95, 1.72), (-2.05, 1.10), (-2.40, 0.95), (-2.30, 0.74)], -W + 0.09, W - 0.09, r=0.010)
    slab(v, 'refuse', [(-2.36, 0.76), (-2.36, 1.02), (-2.60, 1.10), (-2.60, 0.98), (-2.42, 0.76)], -W + 0.09, W - 0.09, r=0.010)
    # its edge in yellow and black, the bar the crew hold, the step, two lamps above
    for k in range(9):
        X.box(v, 'warn' if k % 2 == 0 else 'trim', (-0.70 + 0.175 * k, 1.075, -2.607), (0.175, 0.075, 0.018), 0.003)
    x = W - 0.04
    v.add('pole', pk.tube(np.array([[x, 1.62, -2.55], [x, 1.60, -2.66], [x, 1.20, -2.72], [x, 1.18, -2.63]]), 0.015, X.n_(8, 5)), both=True)
    X.box(v, 'red_on', (x - 0.02, 2.06, -2.285), (0.09, 0.06, 0.03), 0.006, both=True)
    v.add('galva', pk.tube(np.array([[W - 0.16, 1.98, -2.05], [W - 0.16, 1.15, -2.42]]), 0.035, X.n_(10, 6)), both=True)
    X.box(v, 'galva', (0, 0.62, -2.52), (1.60, 0.03, 0.16), 0.008)
    # bags in the hopper
    if X.fine():
        for x, y, z, r in ((-0.42, 1.10, -2.18, 0.17), (-0.10, 1.06, -2.22, 0.15), (0.22, 1.12, -2.16, 0.18), (0.52, 1.06, -2.22, 0.15)):
            v.add('cover_white' if x < 0.3 else 'trim', X.ball((x, y, z), r, 10, (1.05, 0.8, 0.9)))
    return v


PAINT = (0.66, 0.68, 0.68)

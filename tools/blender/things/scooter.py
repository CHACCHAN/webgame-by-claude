"""
The scooter of 50 cm³ that stands before every pizza shop and in half the entrances (原付): 1.70 m long, wheels ⌀ 0.42 m and 1.19 m
apart, 1.03 m high at its bars, the seat at 0.72 m; and the box a delivery firm puts on its carrier.
"""
import math

import numpy as np

from thing_kit import SHIFT, TINT, spline, turn, unit

R, T = 0.212, 0.046
REAR, FRONT = np.array([0, R, -0.585]), np.array([0, R, 0.605])


def loft(g, rows, m, cell, flags=0, sharp=0.62, caps=True, rect=(0, 0, 1, 1)):
    """a body from sections across it, from its front to its rear: (z, half width, foot, top[, half width of its foot])"""
    b = np.linspace(0, 2 * math.pi, m + 1)
    c, s = np.cos(b), np.sin(b)
    P = []
    for z, w, lo, hi, *n in rows:
        wide = np.where(s > 0, w, w + ((n[0] if n else w) - w) * np.abs(s) ** 0.8)
        P.append(np.stack([wide * np.sign(c) * np.abs(c) ** sharp, (lo + hi) / 2 + (hi - lo) / 2 * np.sign(s) * np.abs(s) ** sharp, np.full(m + 1, z)], 1))
    P = np.array(P)
    g.grid(P, cell, flags, rect)
    if caps:
        g.fan(P[0, :m], (0, 0, 1), cell, flags)
        g.fan(P[-1, :m][::-1], (0, 0, -1), cell, flags)


def scooter(g, L):
    m = (18, 10, 6)[L]
    n = (8, 5, 3)[L]
    seg = (26, 14, 8)[L]
    F = TINT
    for at in (REAR, FRONT):
        with g.at(at):
            g.ring((0, 0, 0), R - T, T, seg, (9, 6, 4)[L], 'tyre', repeat=(4, 2, 1)[L], flat=0.98)
            if L < 2:
                with g.at((0, 0, 0), turn(0, 0, -math.pi / 2)):
                    g.lathe([(0.0, -0.040), (0.045, -0.040), (0.050, -0.022), (0.135, -0.016), (0.160, -0.030), (0.160, 0.030), (0.135, 0.016), (0.050, 0.022), (0.045, 0.040), (0.0, 0.040)] if L == 0 else [(0.0, -0.03), (0.155, -0.028), (0.155, 0.028), (0.0, 0.03)], (20, 9)[L], 'alu', sharp=30)
            else:
                g.tube([(-0.03, 0, 0), (0.03, 0, 0)], 0.15, 7, 'alu')
    # ---- the engine with its wheel in one arm, the exhaust on the right
    g.box((0.085, 0.265, -0.42), (0.10, 0.14, 0.42), 'black', bevel=(0.02, 0, 0)[L])
    if L < 2:
        g.tube([(-0.11, 0.19, -0.20), (-0.145, 0.20, -0.34), (-0.150, 0.225, -0.44), (-0.150, 0.265, -0.78)], (0.014, 0.03, 0.052, 0.050), (12, 7)[L], 'black')
        g.box((-0.196, 0.262, -0.60), (0.012, 0.075, 0.24), 'alu', bevel=(0.004, 0)[L], rot=turn(0.12))
    # ---- its body behind the feet, the seat on it
    body = [(-0.075, 0.115, 0.27, 0.60, 0.13), (-0.12, 0.135, 0.27, 0.655, 0.14), (-0.25, 0.150, 0.33, 0.675, 0.15), (-0.45, 0.158, 0.42, 0.68, 0.145), (-0.65, 0.140, 0.50, 0.69, 0.12), (-0.80, 0.100, 0.56, 0.685, 0.08), (-0.865, 0.05, 0.60, 0.66, 0.04)]
    loft(g, body if L == 0 else body[::2], m, 'paint', F, 0.7)
    seat = [(-0.055, 0.09, 0.625, 0.675), (-0.10, 0.125, 0.635, 0.712), (-0.30, 0.140, 0.655, 0.722), (-0.46, 0.142, 0.66, 0.735), (-0.52, 0.145, 0.665, 0.765), (-0.70, 0.128, 0.67, 0.768), (-0.76, 0.09, 0.68, 0.745)]
    loft(g, seat if L == 0 else seat[1::2] + seat[-1:], m, 'saddle', 0, 0.75)
    # ---- where the feet stand
    g.box((0, 0.265, 0.13), (0.34, 0.045, 0.46), 'black', bevel=(0.01, 0, 0)[L])
    for s in (1, -1):
        g.box((s * 0.172, 0.262, 0.12), (0.022, 0.062, 0.48), 'paint', F, bevel=(0.008, 0, 0)[L])
    # ---- the shield before the legs: bent round them, narrower at its foot
    k, q = (9, 5, 3)[L], (9, 5, 3)[L]
    y = np.linspace(0, 1, q)[:, None]
    s = np.linspace(-1, 1, k)[None]
    half = 0.215 - 0.035 * np.abs(2 * y - 0.9) ** 2 - 0.045 * y ** 3
    Y = 0.90 - 0.61 * y
    Z = 0.315 + 0.10 * y + 0.05 * y ** 2 - (0.10 - 0.02 * y) * np.abs(s) ** 2.2
    P = np.stack([half * s, np.broadcast_to(Y, (q, k)), Z], -1)
    g.grid(P, 'paint', F)
    B = P - (0, 0, 0.022)
    g.grid(B[:, ::-1], 'black')
    if L < 2:
        for e in (0, -1):
            a = np.stack([P[:, e], B[:, e]], 1)
            g.grid(a if e else a[:, ::-1], 'paint', F)
        g.grid(np.stack([B[0], P[0]]), 'paint', F)
        # a box for gloves behind it, the lock
        g.box((0, 0.66, 0.275), (0.30, 0.19, 0.07), 'black', bevel=(0.02, 0)[L], rot=turn(0.12))
        # the beak between shield and wheel
        loft(g, [(0.46, 0.05, 0.42, 0.62), (0.40, 0.085, 0.36, 0.74), (0.34, 0.10, 0.34, 0.80)], m, 'paint', F, 0.8)
    # ---- the front wheel's mudguard, the fork
    a = np.radians(np.linspace(18, 178, (12, 7, 4)[L]))
    c = np.linspace(-1, 1, (5, 3, 2)[L])
    G = np.stack([np.stack([0.062 * c, FRONT[1] + (R + 0.028 - 0.03 * c * c) * math.sin(b), FRONT[2] + (R + 0.028 - 0.03 * c * c) * math.cos(b)], 1) for b in a])
    g.grid(G[:, ::-1], 'paint', F, two=True)
    for s in (1, -1):
        g.tube([(s * 0.072, 0.212, 0.605), (s * 0.072, 0.40, 0.545), (s * 0.05, 0.52, 0.49)], 0.019, n, 'alu')
    # ---- head: lamp, instruments, bars, levers, mirrors
    head = [(0.455, 0.075, 0.90, 0.985), (0.43, 0.115, 0.875, 1.01), (0.36, 0.15, 0.865, 1.025), (0.27, 0.115, 0.88, 1.01), (0.235, 0.06, 0.91, 0.98)]
    loft(g, head if L == 0 else head[::2], m, 'paint', F, 0.8)
    with g.at((0, 0.940, 0.448), turn(-0.25)):
        w = np.linspace(0, 2 * math.pi, (16, 8, 6)[L], endpoint=False)
        g.fan(np.stack([0.088 * np.cos(w), 0.046 * np.sin(w), np.full(len(w), 0.012)], 1), (0, 0, 1), 'lens')
    for s in (1, -1):
        g.tube([(s * 0.12, 0.955, 0.31), (s * 0.21, 0.965, 0.285)], 0.0115, n, 'black', caps=(False, False))
        g.tube([(s * 0.21, 0.965, 0.285), (s * 0.325, 0.968, 0.255)], 0.0168, n, 'black')
        if L < 2:
            g.box((s * 0.125, 0.905, 0.44), (0.05, 0.026, 0.03), 'orange', bevel=(0.006, 0)[L])
            g.tube([(s * 0.20, 0.962, 0.315), (s * 0.32, 0.955, 0.30)], 0.006, (5, 3)[L], 'alu')
            top = np.array([s * 0.265, 1.115, 0.30])
            g.tube(spline([(s * 0.17, 0.98, 0.30), (s * 0.20, 1.04, 0.315), top - (0, 0.05, 0)], (6, 2)[L]), 0.0048, (5, 3)[L], 'black')
        else:
            top = np.array([s * 0.265, 1.115, 0.30])
        w = np.linspace(0, 2 * math.pi, (14, 7, 4)[L], endpoint=False)
        ring = np.stack([top[0] + 0.058 * np.cos(w), top[1] + 0.043 * np.sin(w), np.full(len(w), top[2])], 1)
        g.fan(ring, (0, 0, 1), 'black')
        g.fan((ring - (0, 0, 0.012))[::-1], (0, 0, -1), 'chrome')
    # ---- its tail: carrier, lamp, plate, mudguard
    g.box((0, 0.635, -0.862), (0.17, 0.055, 0.035), 'red', bevel=(0.01, 0, 0)[L], rot=turn(0.25))
    g.box((0, 0.47, -0.80), (0.14, 0.26, 0.012), 'black', rot=turn(0.30))
    with g.at((0, 0.515, -0.835), turn(0.22)):
        g.quad((0.095, 0.06, 0), (0.095, -0.06, 0), (-0.095, -0.06, 0), (-0.095, 0.06, 0), 'plate')
        if L < 2:
            g.quad((-0.095, 0.06, 0.002), (-0.095, -0.06, 0.002), (0.095, -0.06, 0.002), (0.095, 0.06, 0.002), 'alu')
    if L < 2:
        for s in (1, -1):
            g.box((s * 0.105, 0.625, -0.845), (0.045, 0.034, 0.03), 'orange', bevel=(0.008, 0)[L])
            g.tube([(s * 0.05, 0.735, -0.66), (s * 0.055, 0.765, -0.80), (s * 0.05, 0.765, -0.90)], 0.008, n, 'black', caps=(False, True))
        for z in (-0.78, -0.88):
            g.tube([(-0.055, 0.765, z), (0.055, 0.765, z)], 0.007, n, 'black', caps=(False, False))
    # ---- it stands on its stand: both wheels nearly on the ground
    for s in (1, -1):
        g.tube([(s * 0.07, 0.235, -0.19), (s * 0.125, 0.012, -0.265)], 0.011, n, 'black')
    if L < 2:
        g.tube([(-0.09, 0.15, -0.215), (0.09, 0.15, -0.215)], 0.008, n, 'black', caps=(False, False))


def chest(g, L):
    """the box for deliveries on the carrier: 0.42 × 0.40 × 0.38 m"""
    b = (0.02, 0.012, 0)[L]
    y, z = 0.785, -0.745
    s = ('box0', SHIFT, (0.0, 0.0, 1.0, 1.0))
    side = {'back': s, 'left': s, 'right': s, 'front': ('box0', SHIFT, (0.02, 0.02, 0.1, 0.1))}
    g.box((0, y + 0.165, z), (0.42, 0.33, 0.38), 'box0', SHIFT, bevel=b, faces=side, rect=(0.02, 0.02, 0.1, 0.08))
    g.box((0, y + 0.355, z), (0.435, 0.055, 0.395), 'box0', SHIFT, bevel=b, rect=(0.02, 0.02, 0.1, 0.08))
    if L == 0:
        g.box((0, y + 0.325, z - 0.196), (0.06, 0.05, 0.012), 'black', bevel=0.004)

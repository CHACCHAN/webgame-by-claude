"""
The F-15's airframe as numbers: stations are metres aft of the nose tip (`d`), heights metres above the ground with the
gear down (`y`), widths metres from the centre line (`x`, + = the aircraft's left). Measured for this model on photos
with solved cameras (fitdata/f15c: a side view scaled by the published length and height, a front view, a planform
seen from below rectified by the published span and length) and checked against the published figures: length 19.43 m,
span 13.05 m, height 5.63 m, wheelbase 5.42 m, track 2.75 m, tailplane span 8.61 m, wing leading edge 45°, fin 36.6°.

Faces carry the name of their paint zone as material (`f15_paint` turns the zones into one atlas); `glass`, `beacon`
and `taxilight` stay materials of their own. Every shell is closed and may reach into its neighbours: the outer
mould line is their union.
"""
import math

import bmesh
import numpy as np

import jet_kit as K
from jet_kit import Part, Pchip

ZN = 9.33                      # the nose tip ahead of the origin (the nose wheel is 6.62 m aft of it)
WB, TRACK = 5.42, 2.75
R_MAIN, R_NOSE = 0.438, 0.279  # tyres 34.5x9.75-18 and 22x6.6-10
W_MAIN, W_NOSE = 0.248, 0.168
FIN_X = 1.72
ENG_X, ENG_Y = 0.68, 2.05
NOZ_D0, NOZ_D1 = 16.95, 17.97
STAB_PIVOT = (17.55, 2.12)     # (d, y)
LENGTH = 19.43


def at(x, y, d):
    return (x, y, ZN - d)


def spow(v, p):
    return math.copysign(abs(v) ** p, v)


def finish(part, flip=False, weld=1e-5):
    """weld, turn every shell's faces outwards (or inwards: a duct, a well)"""
    bmesh.ops.remove_doubles(part.bm, verts=part.bm.verts, dist=weld)
    bmesh.ops.recalc_face_normals(part.bm, faces=part.bm.faces)
    if flip:
        bmesh.ops.reverse_faces(part.bm, faces=part.bm.faces)
    return part


# ---------------------------------------------------------------- the forward fuselage and the spine

R_NOSE_OGIVE = Pchip([(0, 0), (0.03, 0.036), (0.1, 0.082), (0.25, 0.142), (0.5, 0.215), (0.8, 0.29), (1.16, 0.365), (1.6, 0.45), (2.09, 0.52),
                      (2.6, 0.585)])
YC_NOSE = Pchip([(0, 1.96), (0.5, 2.03), (1.16, 2.105), (2.09, 2.185), (2.6, 2.245)])
F_YB = Pchip([(2.6, 1.66), (3.0, 1.645), (3.56, 1.64), (6.6, 1.64), (7.2, 1.60), (7.9, 1.50), (8.5, 1.46), (10, 1.45), (12, 1.50), (13.2, 1.75),
              (14.2, 2.02)])
F_YT = Pchip([(2.6, 2.83), (3.0, 2.97), (3.56, 3.11), (4.56, 3.30), (5.6, 3.38), (6.8, 3.42), (7.52, 3.43), (8.2, 3.34), (9.3, 3.13),
              (10.8, 3.01), (12.0, 2.86), (13.2, 2.72), (14.2, 2.60)])
F_W = Pchip([(2.6, 0.585), (3.0, 0.62), (3.56, 0.66), (4.56, 0.70), (5.6, 0.72), (9.0, 0.72), (10, 0.80), (13.2, 0.85), (14.2, 0.6)])
F_YM = Pchip([(2.6, 2.245), (3.56, 2.24), (4.56, 2.20), (7.5, 2.15), (9, 2.12), (14.2, 2.20)])
F_EB = Pchip([(2.6, 2.0), (4.5, 2.3), (7, 2.6), (8.5, 4.0), (14.2, 4.0)])
F_ET = Pchip([(2.6, 2.0), (7.5, 2.0), (9, 2.6), (11, 3.0), (14.2, 3.0)])
FUS_END = 14.2
RADOME = 2.6
WSB, BOW, CAN_GLASS_END, CAN_END = 3.56, 4.56, 7.05, 7.52


def egg(d):
    """the section at a station: (height of the widest point, half width, depth below it, height above it, exponents)"""
    if d <= RADOME:
        r = R_NOSE_OGIVE(d)
        return YC_NOSE(d), r, r, r, 2.0, 2.0
    ym = F_YM(d)
    return ym, F_W(d), ym - F_YB(d), F_YT(d) - ym, F_EB(d), F_ET(d)


def egg_point(d, th):
    """a point of the section's right half outline: th = -90° (bottom) … +90° (top)"""
    ym, w, hb, ht, eb, et = egg(d)
    c, s = math.cos(th), math.sin(th)
    e = et if s >= 0 else eb
    return w * abs(c) ** (2 / e), ym + (ht if s >= 0 else hb) * spow(s, 2 / e)


def canopy_half_width(d, seats=1):
    """the canopy's footprint on the fuselage (half width at a station)"""
    if d <= WSB or d >= CAN_END:
        return 0.0
    if d < BOW:
        return 0.44 * math.sqrt((d - WSB) / (BOW - WSB))
    a = Pchip([(BOW, 0.44), (5.6, 0.46), (6.3, 0.455), (6.9, 0.42)])(d)
    if d > 6.9:
        a = 0.42 * math.sqrt(max(0.0, (CAN_END - d) / (CAN_END - 6.9)))
    return a


def canopy_top(d, seats=1):
    if seats == 2:
        # the two-seater's canopy keeps its height over the rear seat and comes down later
        return Pchip([(WSB, 3.11), (BOW, 3.61), (5.0, 3.70), (5.57, 3.745), (6.1, 3.77), (6.6, 3.755), (7.0, 3.69), (7.3, 3.57), (CAN_END, 3.43)])(d)
    return Pchip([(WSB, 3.11), (BOW, 3.61), (5.0, 3.70), (5.57, 3.74), (6.0, 3.73), (6.5, 3.68), (7.0, 3.58), (CAN_END, 3.43)])(d)


def canopy_foot(d, seats=1):
    """where the canopy stands on the fuselage: (half width, height, angle on the section)"""
    ym, w, hb, ht, eb, et = egg(d)
    a = canopy_half_width(d, seats)
    if a <= 1e-6:
        return 0.0, ym + ht, math.pi / 2
    th = math.acos(min(1.0, (a / w) ** (et / 2)))
    return a, ym + ht * math.sin(th) ** (2 / et), th


def tub_range(seats):
    return (4.62, 6.42) if seats == 1 else (4.62, 7.02)


TUB_FLOOR = 2.47
NL, NC = 19, 13


def fuselage(seats=1):
    """nose to the spine's end, with the cockpit's well; the canopy (glass and its solid rear) on top"""
    p = Part('fuselage')
    g = Part('canopy')
    t0, t1 = tub_range(seats)
    ds = [0.012, 0.03, 0.06, 0.1, 0.16, 0.25, 0.36, 0.5, 0.65, 0.8, 1.0, 1.2, 1.45, 1.7, 2.0, 2.3, RADOME, 2.8, 3.0, 3.2, 3.4, WSB]
    ds += [3.6, 3.66, 3.75, 3.86, t0 - 0.012, t0, 4.12, 4.26, 4.4, BOW, 4.75, 5.0, 5.3, 5.6, 5.9, 6.2, t1 if seats == 1 else 6.42, (t1 + 0.012) if seats == 1 else 6.6]
    ds += [6.75, 6.9] if seats == 1 else [6.8, t1, t1 + 0.012]
    ds += [CAN_GLASS_END, 7.15, 7.25, 7.34, 7.42, 7.48, CAN_END, 7.7, 7.9, 8.2, 8.6, 9.0, 9.4, 9.8, 10.3, 10.8, 11.4, 12.0, 12.6, 13.2, 13.7, FUS_END]
    ds = sorted(set(round(d, 4) for d in ds))
    rings, arcs = [], []
    for d in ds:
        a, yf, thf = canopy_foot(d, seats)
        half = [egg_point(d, -math.pi / 2 + (thf + math.pi / 2) * k / (NL - 1)) for k in range(NL)]
        half[0] = (0.0, half[0][1])
        half[-1] = (a, yf)
        tub = t0 <= d <= t1
        rim = min(0.035, a * 0.5)
        floor = TUB_FLOOR if tub else yf
        well = [(a - rim, yf), (a - rim, floor), (0.0, floor)]
        if a <= 1e-6:
            well = [(0.0, yf)] * 3
        right = half + well                                  # bottom centre … rim … well floor centre
        ring = [at(x, y, d) for x, y in right] + [at(-x, y, d) for x, y in right[-2:0:-1]]
        rings.append(ring)
        if WSB <= d <= CAN_END:
            yt = canopy_top(d, seats)
            arc = []
            for k in range(NC):
                t = math.pi / 2 * k / (NC - 1)
                arc.append((a * math.cos(t) ** (2 / 2.5), yf + (yt - yf) * math.sin(t) ** (2 / 2.5)))
            arcs.append((d, [at(x, y, d) for x, y in arc] + [at(-x, y, d) for x, y in arc[-2::-1]]))
    nring = len(rings[0])

    def zone(i, j):
        k = min(i, nring - 1 - i)                             # 0 = bottom centre … NL - 1 = the canopy's foot, then the well
        if k >= NL - 1:
            d = (ds[j] + ds[j + 1]) / 2
            return 'tub' if t0 - 0.02 <= d <= t1 + 0.02 else 'coaming'
        return 'radome' if ds[j + 1] <= RADOME + 1e-6 else 'fus'

    p.loft(rings, 'fus', closed=True, cap1=True, mats=zone)
    # the nose tip
    tip = at(0, YC_NOSE(0), 0)
    first = rings[0]
    for i in range(nring):
        p.face([first[i], first[(i + 1) % nring], tip], 'radome')
    finish(p)
    # the canopy: glass from the windscreen's base to the rear arch, the solid fairing behind it
    cd = [a[0] for a in arcs]
    g.loft([a[1] for a in arcs], 'glass', closed=False, mats=lambda i, j: 'glass' if cd[j + 1] <= CAN_GLASS_END + 1e-6 else 'fus')
    finish(g)
    # a closed shell's outside is found by its far end: an open one (the canopy) is checked by hand
    g.bm.normal_update()
    up = sum(f.normal.z * f.calc_area() for f in g.bm.faces)
    if up < 0:
        bmesh.ops.reverse_faces(g.bm, faces=g.bm.faces)
    return p, g


def canopy_frames(seats=1):
    """the windscreen's bow, the canopy's hoops and sill rails: bands a finger proud of the glass"""
    p = Part('frames')

    def arch(d, r, n=3 * (NC - 1)):  # (the pilot looks at them from two hands away)
        a, yf, _ = canopy_foot(d, seats)
        yt = canopy_top(d, seats)
        pts = []
        for k in range(2 * n + 1):
            t = math.pi * k / (2 * n)
            x = a * spow(math.cos(t), 2 / 2.5)
            y = yf + (yt - yf) * abs(math.sin(t)) ** (2 / 2.5)
            pts.append(at(x, y + 0.004, d))
        p.tube(pts, r * 0.4, 'frame', seg=8, cap0=True, cap1=True, ry=r, twist_ref=(0, 0, 1))

    arch(BOW, 0.034)
    arch(BOW + 0.07, 0.022)
    hoops = [6.32] if seats == 1 else [5.86, 6.02]
    for d in hoops:
        arch(d, 0.016)
    arch(CAN_GLASS_END - 0.02, 0.03)
    # three small rear-view mirrors mounted inside the windscreen bow
    a_b, yf_b, _ = canopy_foot(BOW + 0.02, seats)
    yt_b = canopy_top(BOW + 0.02, seats)
    for mx, my in ((0.0, yt_b - 0.06), (a_b * 0.62, yf_b + (yt_b - yf_b) * 0.68), (-a_b * 0.62, yf_b + (yt_b - yf_b) * 0.68)):
        p.box('frame', mx - 0.032, mx + 0.032, my - 0.014, my + 0.014, ZN - (BOW + 0.055), ZN - (BOW + 0.025), bevel=0.007, seg=3)
        # the glass, towards the pilot
        p.box('chrome', mx - 0.027, mx + 0.027, my - 0.0095, my + 0.0095, ZN - (BOW + 0.0565), ZN - (BOW + 0.05))  # (no bevel: its corners fell together on the file's grid)
        # The stems meet the second bow, just inside the glass.
        d = BOW + 0.07
        a, yf, _ = canopy_foot(d, seats)
        y = yf + (canopy_top(d, seats) - yf) * (1 - (abs(mx) / a) ** 2.5) ** 0.4
        p.cylinder('frame', at(mx, my, BOW + 0.04), at(mx, y, d), 0.006, seg=6)
    for s in (1, -1):
        pts = []
        for d in [WSB + 0.04, WSB + 0.10, WSB + 0.19] + stations(WSB + 0.3, CAN_GLASS_END, 0.135):
            a, yf, _ = canopy_foot(d, seats)
            pts.append(at(s * (a + 0.002), yf + 0.028, d))
        p.tube(pts, 0.011, 'frame', seg=8, ry=0.03, twist_ref=(0, 1, 0))
    return finish(p)


# ---------------------------------------------------------------- lofts of superellipse sections

def section(xc, yc, a, b, e, d, n=28, et=None):
    """a ring of a superellipse section at a station (exponent e below the middle, et above)"""
    ring = []
    for k in range(n):
        t = 2 * math.pi * k / n
        c, s = math.cos(t), math.sin(t)
        ee = (et if et is not None and s > 0 else e)
        ring.append(at(xc + a * spow(c, 2 / ee), yc + b * spow(s, 2 / ee), d))
    return ring


def tables(rows):
    """columns of a table of stations as curves: rows [(d, v1, v2, …)] -> (stations, [Pchip])"""
    return [r[0] for r in rows], [Pchip([(r[0], r[k]) for r in rows]) for k in range(1, len(rows[0]))]


def stations(d0, d1, step, extra=()):
    n = max(1, round((d1 - d0) / step))
    return sorted(set([round(d0 + (d1 - d0) * k / n, 4) for k in range(n + 1)] + [round(e, 4) for e in extra if d0 < e < d1]))


NAC = [  # d, inner edge, outer edge, bottom, top, exponent
    (7.93, 0.734, 1.496, 1.424, 2.772, 14),
    (8.3, 0.73, 1.62, 1.42, 2.76, 9),
    (9.0, 0.72, 1.92, 1.425, 2.755, 6),
    (10.0, 0.64, 1.96, 1.43, 2.73, 5.5),
    (11.5, 0.50, 1.92, 1.43, 2.70, 4.5),
    (13.0, 0.30, 1.76, 1.43, 2.67, 3.2),
    (14.2, 0.16, 1.52, 1.435, 2.665, 2.6),
    (15.0, 0.11, 1.36, 1.44, 2.66, 2.3),
    (16.4, 0.08, 1.28, 1.45, 2.65, 2.0),
    (NOZ_D0, 0.095, 1.265, 1.465, 2.635, 2.0),
]


def nacelles():
    """the lower body of one side from the intake's end to the nozzle: a box that becomes the engine's round bay"""
    p = Part('nacelles')
    _, (xi, xo, yb, yt, e) = tables(NAC)
    rings = []
    for d in stations(8.04, NOZ_D0, 0.4, [r[0] for r in NAC]):
        rings.append(section((xi(d) + xo(d)) / 2, (yb(d) + yt(d)) / 2, (xo(d) - xi(d)) / 2, (yt(d) - yb(d)) / 2, e(d), d, n=32))
    # Bridge the four corners of the cowl to the rounder section. A bulkhead
    # here used to cut the diffuser short, hiding its recessed face.
    corners = [at(x, y, IN_TOP[0]) for x, y in ((IN_XO, IN_TOP[1]), (IN_XI, IN_TOP[1]), (IN_XI, IN_BOT), (IN_XO, IN_BOT))]
    for j, corner in enumerate(corners):
        for k in range(8 * j, 8 * j + 8):
            p.face([corner, rings[0][k], rings[0][(k + 1) % 32]], 'nac')
        p.face([corner, corners[(j + 1) % 4], rings[0][(8 * j + 8) % 32]], 'nac')
    # A short recess accepts the liner instead of a cap across the open pipe.
    for d in (NOZ_D0, NOZ_D0 - 0.62):
        rings.append(section(ENG_X, ENG_Y, 0.53, 0.53, 2, d, n=32))
    p.loft(rings, 'nac', closed=True, cap1=True)
    p.mirror_x()
    return finish(p)


SLAB = [  # d, half width, bottom, top
    (7.75, 1.47, 2.25, 2.742), (8.4, 1.47, 2.25, 2.752), (8.85, 1.75, 2.25, 2.745), (9.5, 1.95, 2.25, 2.735), (11.0, 2.0, 2.10, 2.70),
    (13.0, 2.02, 2.0, 2.66), (14.6, 2.03, 2.0, 2.59), (15.5, 2.02, 2.0, 2.53), (16.1, 2.0, 2.0, 2.50), (17.0, 1.975, 2.0, 2.485), (17.35, 1.96, 2.02, 2.47),
]


def slab():
    """the shoulders, the deck between the fins and the shelves that carry fins and tailplanes"""
    p = Part('slab')
    _, (w, yb, yt) = tables(SLAB)
    rings = []
    # Behind the bulkhead only the shelves and the centre fairing extend
    # aft. A full-width deck here bisected both exhausts.
    ds = stations(SLAB[0][0], NOZ_D0 - 0.67, 0.45, [r[0] for r in SLAB])
    for d in ds:
        rings.append(section(0, (yb(d) + yt(d)) / 2, w(d), (yt(d) - yb(d)) / 2, 9, d, n=40))
    p.loft(rings, 'deck', closed=True, cap0=True, cap1=True)
    # the shelves' ends beside the nozzles
    for s in (1, -1):
        b = []
        for d, a, h in ((16.16, 0.37, 0.245), (16.9, 0.345, 0.24), (17.35, 0.34, 0.235), (17.6, 0.32, 0.22), (17.8, 0.27, 0.19), (17.9, 0.17, 0.12)):
            b.append(section(s * 1.62, 2.245, a, h, 5, d, n=20))
        p.loft(b, 'metal', closed=True, cap0=True, cap1=True)
        d, y = STAB_PIVOT
        p.cylinder('metal', at(s * 1.89, y, d), at(s * 2.08, y, d), 0.046, seg=12)
    # the pointed fairing on each shoulder that runs into the wing's leading edge
    for s in (1, -1):
        b = []
        for d, x, y, a, h in ((7.08, 1.50, 2.575, 0.004, 0.004), (7.2, 1.515, 2.572, 0.05, 0.045), (7.45, 1.54, 2.565, 0.115, 0.095), (7.9, 1.60, 2.54, 0.215, 0.155),
                              (8.4, 1.63, 2.49, 0.335, 0.185), (8.85, 1.61, 2.43, 0.42, 0.19), (9.7, 1.58, 2.41, 0.44, 0.19)):
            b.append(section(s * x, y, a, h, 2.3, d, n=18))
        p.loft(b, 'deck', closed=True, cap0=True, cap1=True)
    return finish(p)


# ---------------------------------------------------------------- the intakes

IN_XO, IN_XI = 1.50, 0.73
IN_TIP = (5.28, 2.36)          # the upper lip (the cowl hangs 11° down on the ground)
IN_TOP = (7.95, 2.776)
IN_LIP = (7.70, 1.66)          # the lower lip's upper edge
IN_BOT = 1.42
IN_BACK = 8.9


def intakes():
    """each cowl as a box with a raked mouth, and the duct inside it (returns the outside and the duct)"""
    out, duct = Part('cowls'), Part('ducts')
    th = 0.034

    def put(part, pts, mat, want):
        """a flat face that looks towards `want` (game frame)"""
        f = part.face(pts, mat, smooth=False)
        if f is None:
            return
        f.normal_update()
        if np.array(K.G(f.normal)) @ np.array(want, float) < 0:
            f.normal_flip()

    A, B = IN_TIP, IN_TOP
    C, D, E, F = (IN_TOP[0], IN_BOT), (7.80, IN_BOT), (7.70, 1.50), IN_LIP
    side = [A, B, C, D, E, F]
    # the duct's outline in (d, y): the ramp under the cowl's roof, the throat, the floor behind the lip
    A2, R1, R2, BT, BB, F2 = (5.33, 2.342), (6.9, 2.15), (8.3, 2.09), (IN_BACK, 2.07), (IN_BACK, 1.66), (7.76, 1.655)
    inner = [A2, R1, R2, BT, BB, F2]
    up, down, fwd = (0, 1, 0), (0, -1, 0), (0, 0, 1)
    for s in (1, -1):
        xo, xi = s * IN_XO, s * IN_XI
        xo2, xi2 = xo - s * th, xi + s * th
        # outside: the two walls, roof, underside and chin. The back joins the nacelle.
        put(out, [at(xo, y, d) for d, y in side], 'cowl', (s, 0, 0))
        put(out, [at(xi, y, d) for d, y in side], 'cowl', (-s, 0, 0))
        for (d0, y0), (d1, y1), want in ((A, B, up), (C, D, down), (D, E, (0, -1, 0.6)), (E, F, fwd)):
            put(out, [at(xi, y0, d0), at(xo, y0, d0), at(xo, y1, d1), at(xi, y1, d1)], 'cowl', want)
        # the mouth's edges: roof lip, side lips, the lower lip's top
        put(out, [at(xi, A[1], A[0]), at(xo, A[1], A[0]), at(xo2, A2[1], A2[0]), at(xi2, A2[1], A2[0])], 'lip', (0, -0.3, 1))
        put(out, [at(xi, F[1], F[0]), at(xo, F[1], F[0]), at(xo2, F2[1], F2[0]), at(xi2, F2[1], F2[0])], 'lip', up)
        for x, x2 in ((xo, xo2), (xi, xi2)):
            put(out, [at(x, A[1], A[0]), at(x2, A2[1], A2[0]), at(x2, F2[1], F2[0]), at(x, F[1], F[0])], 'lip', (0, -1, 0.3))
        # the duct: walls, ramp, floor, the dark end
        put(duct, [at(xo2, y, d) for d, y in inner], 'duct', (-s, 0, 0))
        put(duct, [at(xi2, y, d) for d, y in inner], 'duct', (s, 0, 0))
        for (d0, y0), (d1, y1), want, mat in ((A2, R1, down, 'duct'), (R1, R2, down, 'duct'), (R2, BT, down, 'duct'), (BT, BB, fwd, 'ductend'), (BB, F2, up, 'duct')):
            put(duct, [at(xi2, y0, d0), at(xo2, y0, d0), at(xo2, y1, d1), at(xi2, y1, d1)], mat, want)
        # internal variable-geometry diffuser ramp hinge lip & splitter diverter plate between cowl and fuselage
        out.box('lip', min(xi2, xo2), max(xi2, xo2), R1[1] - 0.014, R1[1] + 0.012, ZN - (R1[0] + 0.03), ZN - (R1[0] - 0.03))
        sp_x = s * (IN_XI - 0.022)
        out.box('lip', sp_x - 0.008, sp_x + 0.008, 1.66, 2.34, ZN - 7.72, ZN - 5.42, bevel=0.003)
        for dy in (1.84, 2.16):
            out.cylinder('steel', at(s * (IN_XI - 0.06), dy, 6.4), at(s * (IN_XI + 0.01), dy, 6.4), 0.014, seg=8)
            out.cylinder('steel', at(s * (IN_XI - 0.06), dy, 7.25), at(s * (IN_XI + 0.01), dy, 7.25), 0.014, seg=8)
    for part in (out, duct):
        bmesh.ops.remove_doubles(part.bm, verts=part.bm.verts, dist=1e-5)
    return out, duct


# ---------------------------------------------------------------- wings, tailplanes, fins

def foil(part, mat, sts, frame, n=10, p=0.38, mats=None):
    """
    A lifting surface through stations (u, le, te, thickness[, rise[, droop of the leading edge]]): u along the span,
    le / te as stations d, a symmetric section thickest at `p` of the chord, sharp at the trailing edge.
    `frame(u, v, d)` gives the point at span u, height v over the surface's plane, station d.
    """
    rings = []
    for st in sts:
        u, le, te, t = st[:4]
        v = st[4] if len(st) > 4 else 0.0
        droop = st[5] if len(st) > 5 else 0.0
        ch = te - le
        up, lo = [], []
        for k in range(n + 1):
            c = (1 - math.cos(math.pi * k / n)) / 2
            f = math.sqrt(max(0.0, 1 - ((p - c) / p) ** 2)) if c <= p else 1 - ((c - p) / (1 - p)) ** 1.6
            # Keep the last pair of skin samples distinct at the packed
            # body's ~1.1 mm position step. The edge itself still comes to a point.
            if 0 < k < n:
                f = max(f, 0.0025 / t)
            cam = -droop * max(0.0, 1 - c / 0.3) ** 2
            up.append(frame(u, v + cam + t / 2 * f, le + ch * c))
            lo.append(frame(u, v + cam - t / 2 * f, le + ch * c))
        rings.append(up + lo[-2:0:-1])
    part.loft(rings, mat, closed=True, mats=mats)
    # Close across the thickness. A fan from the centroid folds back on
    # itself where the outboard section's nose curves below the chord.
    for ring in (rings[0], rings[-1]):
        for k in range(n):
            ids = [k, k + 1, -k - 1, -k]
            if k == 0:
                ids.pop()
            if k == n - 1:
                ids.pop(2)
            part.face([ring[i] for i in ids], mat, smooth=False)


WING_Y0, WING_DROP = 2.40, 0.03          # the wing's plane at the root, its fall per metre of span (1°, and the tanks' weight)


def wing_stations():
    le = lambda u: 6.85 + u
    te_in = 14.62
    out = []
    for u in (1.55, 2.0, 2.6, 3.3, 4.0, 4.7, 5.3, 5.9):
        te = te_in if u <= 4.0 else te_in + (u - 4.0) * (15.12 - te_in) / 1.9
        ch = te - le(u)
        tc = 0.066 - (0.066 - 0.035) * (u - 2.0) / 3.9
        out.append((u, le(u), te, ch * tc, -(u - 2.0) * WING_DROP, 0.012 * max(0.0, u - 2.0)))
    # the raked tip: from the trailing edge's corner the tip edge runs forward and out to the leading edge's corner
    for u, te in ((6.15, 14.60), (6.35, 14.19), (6.48, 13.90), (6.525, 13.74)):
        l = min(le(u), 13.42 + (u - 6.525) * 0.2) if u > 6.5 else le(u)
        out.append((u, l, te, max(0.02, (te - l) * 0.035), -(u - 2.0) * WING_DROP, 0.012 * (u - 2.0)))
    return out


def wings():
    p = Part('wings')
    for s in (1, -1):
        foil(p, 'wing', wing_stations(), lambda u, v, d: at(s * u, WING_Y0 + v, d), n=14)
    return finish(p)


STAB_Y = 2.12


def stab_stations():
    te = lambda u: 18.92 + (u - 1.88) * 0.255
    out = [
        # Clear the shelf end, including at the 0.30 rad rotation command.
        (1.50, 17.93, 17.96, 0.02), (1.70, 17.94, 18.46, 0.06), (1.96, 17.89, te(1.96), 0.09),
        # the root at the shelf's side, the inboard leading edge back to the dog-tooth
        (2.02, 16.07, te(1.98), 0.13), (2.36, 16.50, te(2.36), 0.12), (2.735, 16.915, te(2.735), 0.11),
        (2.745, 16.60, te(2.745), 0.11), (3.3, 17.20, te(3.3), 0.09), (3.88, 17.82, 19.43, 0.07),
        (4.1, 18.06, 19.04, 0.05), (4.27, 18.24, 18.74, 0.035), (4.34, 18.34, 18.56, 0.02),
    ]
    # the photo's tailplane span came out 8.68 m: the published one is 8.61
    k = (8.61 / 2 - 1.98) / (4.34 - 1.98)
    return [((1.98 + (u - 1.98) * k) if u > 1.98 else u, le, te, t) for u, le, te, t in out]


def stabs():
    """both tailplanes (they turn together about one axis)"""
    p = Part('stab')
    for s in (1, -1):
        foil(p, 'stab', stab_stations(), lambda u, v, d: at(s * u, STAB_Y + v, d), n=12)
    return finish(p)


FIN_BASE, FIN_TOP = 2.44, 5.48


def fin_le(y):
    return 15.25 + (y - 2.48) * (17.45 - 15.25) / 3.0


def fin_te(y):
    return 18.05 + (y - 2.42) * (18.28 - 18.05) / 3.05


def fins(asym=True):
    """the two fins and what sits on their tips: `asym` = the F-15C's (the left one carries the thick pod)"""
    p = Part('fins')
    for s in (1, -1):
        sts = []
        for y in (2.30, FIN_BASE, 3.2, 4.0, 4.8, FIN_TOP):
            ch = fin_te(y) - fin_le(y)
            sts.append((y, fin_le(y), fin_te(y), ch * (0.05 - 0.012 * (y - 2.3) / 3.2)))
        # The aft lower corner sits above the moving stabilator.
        foil(p, 'fin', sts, lambda u, v, d: at(s * FIN_X + v, max(u, 2.30 + 0.14 * K.smoothstep(17.6, 18.05, d)), d), n=12)
        # tip: the thick pod (left, C) or the slim rod with its spike; two small fairings on the trailing edge under it
        y = FIN_TOP + 0.045
        if s > 0 and asym:
            prof = [(0.0, -0.30), (0.035, -0.22), (0.075, -0.05), (0.08, 0.3), (0.08, 0.95), (0.065, 1.08), (0.0, 1.13)]
            p.revolve('fin', prof, at(s * FIN_X, y + 0.02, 17.38), axis=(0, 0, -1), seg=18)
        else:
            # The slim pod sits higher than the large one. Carry the fin's
            # chord up to the pod instead of leaving daylight underneath it.
            fairing = [(FIN_TOP - 0.025, 17.465, 18.28, 0.032), (y + 0.045, 17.49, 18.26, 0.039)]
            foil(p, 'fin', fairing, lambda u, v, d: at(s * FIN_X + v, u, d), n=6)
            prof = [(0.0, -0.42), (0.012, -0.36), (0.018, -0.05), (0.045, 0.02), (0.05, 0.8), (0.035, 0.95), (0.0, 1.0)]
            p.revolve('fin', prof, at(s * FIN_X, y + 0.055, 17.42), axis=(0, 0, -1), seg=14)
        for k, yy in enumerate((FIN_TOP - 0.16, FIN_TOP - 0.36)):
            prof = [(0.0, -0.12), (0.045, -0.02), (0.05, 0.12), (0.035, 0.2), (0.0, 0.24)]
            p.revolve('fin', prof, at(s * FIN_X, yy, fin_te(yy) - 0.02), axis=(0, 0, -1), seg=14)
    return finish(p)


# ---------------------------------------------------------------- nozzles

def nozzles():
    """
    Both nozzles, open as at idle and in afterburner: the ring of divergent flaps and their links (the outer flaps,
    the "turkey feathers", are off on these aircraft), dark inside down to the flame holder.
    """
    p = Part('nozzles')
    L = NOZ_D1 - NOZ_D0
    M = 60  # exact multiple of 15 petals (4 segments per petal)
    # Return down the inside on the same 60-point lip. The liner has a
    # closed back and a short sleeve let into the nacelle.
    outer_prof = [(0.495, -0.54), (0.495, -0.03), (0.57, -0.03), (0.585, 0.0), (0.588, 0.10),
                  (0.576, 0.20), (0.570, 0.34), (0.556, 0.62), (0.536, 0.90), (0.528, L)]
    for s in (1, -1):
        c = at(s * ENG_X, ENG_Y, NOZ_D0)
        # scalloped 15-petal outer shell (valleys recessed inward so outer bounds & exit radius stay exact)
        rings = []
        for r, z in outer_prof:
            amp = 0.005 * K.smoothstep(0.14, 0.35, z)
            ring = []
            for i in range(M):
                a = 2 * math.pi * i / M
                # 0 on petal crown, 1 at seam between petals
                phase = (i % 4) / 4.0
                valley = 1.0 if phase == 0.0 else (0.18 if phase in (0.25, 0.75) else 0.0)
                rr = r - amp * valley
                ring.append(at(s * ENG_X + rr * math.cos(a), ENG_Y + rr * math.sin(a), NOZ_D0 + z))
            rings.append(ring)
        for r, z in ((0.506, L), (0.50, 0.6), (0.47, 0.1), (0.45, -0.5)):
            rings.append(section(s * ENG_X, ENG_Y, r, r, 2, NOZ_D0 + z, n=M))
        p.loft(rings, 'nozzle', cap0=True, cap1='nozzle_in',
               mats=lambda i, j: 'nozzle' if j < len(outer_prof) else 'nozzle_in')
        # concentric afterburner flameholder rings & radial spraybars inside the dark jet pipe
        for rf in (0.34, 0.21):
            p.revolve('nozzle_in', [(rf, -0.44), (rf + 0.015, -0.40), (rf - 0.015, -0.40), (rf, -0.44)],
                      c, axis=(0, 0, -1), seg=24, smooth=False)
        for k in range(6):
            a = math.pi * k / 6
            dx, dy = math.cos(a) * 0.464, math.sin(a) * 0.464
            p.cylinder('nozzle_in', at(s * ENG_X - dx, ENG_Y - dy, NOZ_D0 - 0.42),
                       at(s * ENG_X + dx, ENG_Y + dy, NOZ_D0 - 0.42), 0.012, seg=6)
        # Each actuating link runs from its forward clevis to the aft
        # lug as one piece. Sink both feet into the petal far enough to
        # survive simplification of the parked aircraft (20 mm tolerance).
        # Outside and inside (radius, distance aft), then half the width.
        link = [((0.555, 0.092), (0.555, 0.128), 0.018),
                ((0.614, 0.092), (0.589, 0.128), 0.018),
                ((0.613, 0.420), (0.587, 0.420), 0.013),
                ((0.575, 0.883), (0.553, 0.847), 0.013),
                ((0.515, 0.883), (0.515, 0.847), 0.013)]
        for k in range(15):
            a = 2 * math.pi * (k + 0.5) / 15
            dx, dy = math.cos(a), math.sin(a)
            rings = []
            for outer, inner, w in link:
                rings.append([at(s * ENG_X + dx * r - dy * u, ENG_Y + dy * r + dx * u, NOZ_D0 + z)
                              for (r, z), u in ((outer, -w), (outer, w), (inner, w), (inner, -w))])
            p.loft(rings, 'nozzle', cap0=True, cap1=True, smooth=False, cap_centre=False)
    return finish(p)


# ---------------------------------------------------------------- small things on the body

def details(variant):
    p = Part('details')
    j = variant['id'] == 'f15j'
    # pitot heads on the nose's sides, the angle-of-attack probes and vanes behind them
    for s in (1, -1):
        x, y = egg_point(2.95, math.radians(-12))
        # pitot base fairing + stepped L-probe
        p.cylinder('steel', at(s * (x - 0.015), y, 2.95), at(s * (x + 0.015), y, 2.95), 0.024, seg=10)
        p.tube([at(s * (x - 0.01), y, 2.95), at(s * (x + 0.07), y - 0.005, 2.93), at(s * (x + 0.085), y - 0.005, 2.75), at(s * (x + 0.085), y - 0.005, 2.52)],
               [0.012, 0.012, 0.011, 0.005], 'steel', seg=10)
        # AoA cone probe + small swept aerodynamic vane blade
        x, y = egg_point(3.42, math.radians(8))
        p.cylinder('steel', at(s * (x - 0.015), y, 3.42), at(s * (x + 0.012), y, 3.42), 0.022, seg=10)
        p.cylinder('steel', at(s * (x - 0.01), y, 3.42), at(s * (x + 0.082), y + 0.01, 3.42), 0.011, seg=10, r2=0.005)
        p.box('steel', min(s * (x + 0.02), s * (x + 0.075)), max(s * (x + 0.02), s * (x + 0.075)),
              y - 0.002, y + 0.012, ZN - 3.48, ZN - 3.41, bevel=0.002)
    # blade antennas: two under the nose, one on the spine
    def blade(d, y, h, chord, up):
        sg = 1 if up else -1
        sts = [(0.0, d, d + chord, 0.022), (h, d + chord * 0.45, d + chord * 0.95, 0.008)]
        foil(p, 'fus', sts, lambda u, v, dd: at(v, y + sg * u, dd), n=6)

    blade(3.9, egg_point(3.9, -math.pi / 2)[1] + 0.02, 0.26, 0.26, False)
    blade(5.35, egg_point(5.35, -math.pi / 2)[1] + 0.02, 0.24, 0.24, False)
    blade(8.75, F_YT(8.75) - 0.02, 0.24, 0.24, True)
    if j:
        blade(10.2, F_YT(10.2) - 0.02, 0.16, 0.2, True)
        # the F-15J's own warning and jamming aerials: a blister under each intake, one on each shelf's end
        for s in (1, -1):
            b = []
            for d, a, h in ((8.25, 0.01, 0.01), (8.4, 0.06, 0.05), (8.7, 0.075, 0.065), (8.95, 0.05, 0.04), (9.1, 0.01, 0.01)):
                b.append(section(s * 1.12, 1.425, a, h, 2.0, d, n=14))
            p.loft(b, 'radome', closed=True, cap0=True, cap1=True)
            b = []
            for d, a, h in ((17.3, 0.07, 0.07), (17.75, 0.075, 0.075), (17.95, 0.05, 0.05), (18.05, 0.01, 0.01)):
                b.append(section(s * 1.62, 2.50, a, h, 2.0, d, n=14))
            p.loft(b, 'radome', closed=True, cap0=True, cap1=True)
    # A keel and pivot carry the hook between the engines. The centre of
    # the belly is much higher than the bottoms of the nacelles.
    keel = [(14.85, 2.04, 0.18), (15.25, 1.44, 0.115), (15.62, 1.47, 0.12), (16.26, 1.93, 0.16)]
    p.loft([section(0, (yb + 2.15) / 2, w, (2.15 - yb) / 2, 3, d, n=12) for d, yb, w in keel],
           'metal', cap0=True, cap1=True)
    p.cylinder('steel', at(-0.105, 1.45, 15.32), at(0.105, 1.45, 15.32), 0.053, seg=12)
    # the arresting hook under the tail, between the engines
    p.tube([at(0, 1.43, 15.3), at(0, 1.405, 16.4), at(0, 1.40, 17.2)], [0.045, 0.04, 0.035], 'steel', seg=12)
    p.box('steel', -0.05, 0.05, 1.35, 1.43, ZN - 17.4, ZN - 17.18, bevel=0.012)
    # the tail's point between the nozzles
    b = []
    for d, a, h in ((16.18, 0.16, 0.23), (16.6, 0.16, 0.2), (17.0, 0.17, 0.2), (17.3, 0.1, 0.14), (17.45, 0.03, 0.05)):
        b.append(section(0, 2.33, a, h, 2.5, d, n=16))
    p.loft(b, 'metal', closed=True, cap0=True, cap1=True)
    # the gun's fairing at the right wing root (its muzzle is painted)
    b = []
    for d, a, h in ((8.2, 0.02, 0.02), (8.5, 0.09, 0.07), (9.2, 0.12, 0.09), (9.9, 0.05, 0.04)):
        b.append(section(-1.95, 2.62, a, h, 2.2, d, n=16))
    p.loft(b, 'deck', closed=True, cap0=True, cap1=True)
    # the inboard wing pylons (empty: no stores, no launch rails)
    for s in (1, -1):
        sts = [(0.0, 10.7, 13.6, 0.15), (0.2, 10.95, 13.55, 0.15), (0.43, 11.25, 13.45, 0.13)]
        foil(p, 'deck', sts, lambda u, v, dd: at(s * 2.95 + v, 2.32 - u, dd), n=8, p=0.3)
    return finish(p)


def sphere(segments, rings, radius):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=radius)
    # Blender returns the same sphere faces in different orders. The order
    # reaches Smart UV Project and changes the layout of the whole atlas.
    for i, face in enumerate(sorted(bm.faces, key=lambda f: tuple(f.calc_center_median()))):
        face.index = i
    bm.faces.sort()
    return bm


def lamps():
    """the anti-collision beacons (red, flashing): at each wing root's leading edge and behind the right fin's tip"""
    p = Part('beacons')
    for s in (1, -1):
        c = at(s * 2.32, WING_Y0 + 0.012, 6.85 + 2.32 - 0.012)
        bm = sphere(16, 10, 0.055)
        for v in bm.verts:
            v.co = K.B(c[0] + v.co.x, c[1] + v.co.z * 0.7, c[2] - v.co.y * 1.5)
        p.merge(bm, 'beacon', smooth=True)
    c = at(-FIN_X, FIN_TOP + 0.1, 18.43)
    bm = sphere(16, 10, 0.046)
    for v in bm.verts:
        v.co = K.B(c[0] + v.co.x, c[1] + v.co.z, c[2] - v.co.y)
    p.merge(bm, 'beacon', smooth=True)
    return p


# ---------------------------------------------------------------- the cockpit

def seat(p, d, y):
    """an ACES II ejection seat: pan, back, headbox with canopy breakers & pitot sensors, side rails, firing handles"""
    rec = math.radians(13)

    def back(u, v, w):                                         # u across, v up the back, w forward of it
        return at(u, y + v * math.cos(rec) + w * math.sin(rec), d + v * math.sin(rec) - w * math.cos(rec))

    def slab_(mat, u0, u1, v0, v1, w0, w1):
        c = [back(u, v, w) for w in (w0, w1) for v in (v0, v1) for u in (u0, u1)]
        for q in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)):
            p.face([c[i] for i in q], mat, smooth=False)

    slab_('seat', -0.23, 0.23, 0.0, 0.78, 0.0, 0.09)          # the back
    slab_('seat', -0.175, 0.175, 0.74, 1.01, -0.02, 0.14)     # the ACES II head box
    slab_('cushion', -0.2, 0.2, 0.06, 0.7, 0.09, 0.13)
    slab_('cushion', -0.13, 0.13, 0.80, 0.99, 0.127, 0.17)
    for s in (1, -1):
        slab_('seat', s * 0.23, s * 0.27, -0.1, 0.9, -0.06, 0.02)   # ejection guide rails
        slab_('seat', s * 0.17, s * 0.23, 0.74, 0.98, 0.02, 0.14)   # headbox side cheek guards
        # ACES II canopy-breaker horns atop the headbox + side pitot sensor probes
        p.cylinder('steel', back(s * 0.13, 1.00, 0.08), back(s * 0.13, 1.03, 0.09), 0.014, seg=8, r2=0.006)
        p.cylinder('steel', back(s * 0.18, 0.88, 0.04), back(s * 0.22, 0.88, 0.15), 0.009, seg=8, r2=0.005)
        # thigh bolsters & yellow-black firing handles beside the knees
        slab_('seat', s * 0.21, s * 0.26, -0.02, 0.16, 0.10, 0.42)
        slab_('handle', s * 0.2, s * 0.26, 0.02, 0.07, 0.36, 0.52)
    # the pan
    c0 = at(0, y - 0.02, d - 0.26)
    p.box('seat', -0.23, 0.23, y - 0.1, y + 0.0, c0[2] - 0.24, c0[2] + 0.26)
    p.box('cushion', -0.2, 0.2, y + 0.0, y + 0.05, c0[2] - 0.22, c0[2] + 0.24)


def pilot(p, d, y):
    """a pilot from the waist up: flight suit, harness, HGU-55 helmet with visor shroud, MBU-20 mask and hose"""

    def ball(mat, c, r, seg=16, rings=10):
        bm = sphere(seg, rings, 1.0)
        for v in bm.verts:
            v.co = K.B(c[0] + v.co.x * r[0], c[1] + v.co.z * r[1], c[2] - v.co.y * r[2])
        p.merge(bm, mat, smooth=True)

    z = ZN - d
    ball('suit', (0, y + 0.36, z + 0.17), (0.2, 0.3, 0.13), 16, 10)          # chest
    ball('suit', (0, y + 0.12, z + 0.2), (0.19, 0.16, 0.15), 14, 9)          # belly
    for s in (1, -1):
        ball('suit', (s * 0.21, y + 0.52, z + 0.16), (0.085, 0.08, 0.09), 12, 8)   # shoulders
        p.tube([(s * 0.23, y + 0.5, z + 0.17), (s * 0.27, y + 0.3, z + 0.24), (s * 0.2, y + 0.2, z + 0.46)], [0.062, 0.055, 0.045], 'suit', seg=10)
        ball('glove', (s * 0.19, y + 0.19, z + 0.5), (0.05, 0.045, 0.06), 10, 8)
        p.tube([(s * 0.1, y + 0.58, z + 0.2), (s * 0.09, y + 0.3, z + 0.31), (s * 0.1, y + 0.08, z + 0.33)], 0.022, 'harness', seg=6)
        # harness chest quick-release buckle
        p.box('steel', s * 0.085 - 0.018, s * 0.085 + 0.018, y + 0.38, y + 0.42, z + 0.295, z + 0.32, bevel=0.003)
    p.cylinder('suit', (0, y + 0.56, z + 0.17), (0, y + 0.68, z + 0.19), 0.06, seg=12)
    ball('helmet', (0, y + 0.8, z + 0.2), (0.125, 0.135, 0.14), 20, 14)
    # brow visor housing cover ridge atop the helmet
    ball('helmet', (0, y + 0.855, z + 0.245), (0.112, 0.048, 0.082), 16, 8)
    ball('visor', (0, y + 0.8, z + 0.264), (0.109, 0.072, 0.094), 18, 12)
    ball('mask', (0, y + 0.725, z + 0.302), (0.056, 0.06, 0.062), 12, 8)
    # oxygen mask side bayonet clips
    for s in (1, -1):
        p.cylinder('steel', (s * 0.05, y + 0.74, z + 0.30), (s * 0.108, y + 0.755, z + 0.25), 0.008, seg=6)
    p.tube([(0.0, y + 0.69, z + 0.332), (0.05, y + 0.55, z + 0.34), (0.09, y + 0.38, z + 0.3)], 0.02, 'mask', seg=8)


def cockpit(seats=1, crew=True):
    """what shows through the canopy: seats and crew, the instrument panel under its hood, the head-up display"""
    p = Part('cockpit')
    t0, _ = tub_range(seats)
    places = [(5.52, TUB_FLOOR + 0.22)] + ([(6.55, TUB_FLOOR + 0.22)] if seats == 2 else [])
    for d, y in places:
        seat(p, d, y)
        if crew:
            pilot(p, d, y + 0.05)
    # the front panel and its hood, side consoles, throttle, stick
    a, yf, _ = canopy_foot(t0 + 0.05, seats)
    p.box('panel', -0.37, 0.37, TUB_FLOOR + 0.02, yf - 0.02, ZN - (t0 + 0.09), ZN - (t0 - 0.02))
    p.box('coaming', -0.385, 0.385, yf - 0.03, yf + 0.035, ZN - (t0 + 0.24), ZN - (t0 - 0.12), bevel=0.02)
    for s in (1, -1):
        p.box('panel', s * 0.27 - 0.13, s * 0.27 + 0.13, TUB_FLOOR, TUB_FLOOR + 0.3, ZN - 6.2, ZN - (t0 + 0.05))
    # twin throttle levers on port console
    p.box('coaming', 0.23, 0.32, TUB_FLOOR + 0.30, TUB_FLOOR + 0.37, ZN - 5.18, ZN - 5.02, bevel=0.01)
    p.cylinder('panel', at(0, TUB_FLOOR + 0.02, 5.0), at(0, TUB_FLOOR + 0.42, 5.04), 0.018, seg=10)
    p.cylinder('handle', at(0, TUB_FLOOR + 0.42, 5.04), at(0, TUB_FLOOR + 0.54, 5.06), 0.026, seg=10)
    # the head-up display: housing, projector lens, twin support posts, and angled combiner glass pane
    h0 = t0 - 0.2
    p.box('panel', -0.095, 0.095, yf + 0.02, yf + 0.105, ZN - (h0 + 0.21), ZN - (h0 - 0.04), bevel=0.012)
    p.cylinder('hud', at(0.0, yf + 0.09, h0 + 0.08), at(0.0, yf + 0.12, h0 + 0.08), 0.046, seg=16)
    for s in (1, -1):
        p.cylinder('panel', at(s * 0.086, yf + 0.09, h0 + 0.1), at(s * 0.086, yf + 0.30, h0 + 0.2), 0.0085, seg=8)
    p.cylinder('panel', at(-0.09, yf + 0.30, h0 + 0.2), at(0.09, yf + 0.30, h0 + 0.2), 0.0075, seg=8)
    # (the combining glass itself is clear: from the seat one sees its edges and the frame, nothing else. A green slab stood
    # there before the pilot's eye)
    for s in (1, -1):
        p.cylinder('chrome', at(s * 0.081, yf + 0.10, h0 + 0.105), at(s * 0.081, yf + 0.295, h0 + 0.198), 0.0016, seg=6)
    # what stands on the hood and before it: the camera, two rows of screws along its edge
    p.box('panel', -0.022, 0.022, yf + 0.105, yf + 0.14, ZN - (h0 + 0.0), ZN - (h0 - 0.05), bevel=0.006)
    for s in (1, -1):
        for k in range(5):
            x = s * (0.13 + 0.05 * k)
            p.cylinder('steel', at(x, yf + 0.034, t0 + 0.215), at(x, yf + 0.0365, t0 + 0.215), 0.0042, seg=10)
    if seats == 2:
        d2 = 5.95
        a2, yf2, _ = canopy_foot(d2, seats)
        p.box('panel', -0.3, 0.3, TUB_FLOOR + 0.25, yf2 - 0.04, ZN - d2 - 0.06, ZN - d2 + 0.02)
        p.box('coaming', -0.33, 0.33, yf2 - 0.05, yf2 + 0.0, ZN - d2 - 0.12, ZN - d2 + 0.2, bevel=0.02)
    return finish(p)


# ---------------------------------------------------------------- landing gear

# The hinges are inside the belly. The visible fittings end at the skin.
# With the earlier low axes the rear of the doors and the side braces
# were still in view when the rig hid the folded legs.
NOSE_HINGE = (0.0, 1.82, WB / 2 + 0.02)
MAIN_HINGE = (0.95, 1.75, -WB / 2)
MAIN_AXLE_X = 1.22             # the strut's foot; the wheel is on its outside
STEER_Y = 0.95


def wheel(p, c, r, w, r_rim, side=0):
    """a grooved tyre and its dished wheel hub with lug bolts about the X axis through c"""
    hw = w / 2
    g = 0.007  # tread groove depth (outer radius stays exact r for y = 0 ground contact)
    tyre = [(r_rim, -hw * 0.78), (r_rim + (r - r_rim) * 0.45, -hw), (r - 0.032, -hw * 0.92),
            (r, -hw * 0.62), (r, -hw * 0.34), (r - g, -hw * 0.26), (r, -hw * 0.18),
            (r, hw * 0.18), (r - g, hw * 0.26), (r, hw * 0.34),
            (r, hw * 0.62), (r - 0.032, hw * 0.92), (r_rim + (r - r_rim) * 0.45, hw), (r_rim, hw * 0.78)]
    # Share every point of the bead with the rim. Mismatched segment
    # counts left gaps and inward-facing hub dishes.
    p.revolve("tyre", tyre, c, axis=(1, 0, 0), seg=48)
    for sg in (1, -1):
        hub = [(r_rim, sg * hw * 0.78), (r_rim * 0.9, sg * hw * 0.57),
               (r_rim * 0.5, sg * hw * 0.48), (r_rim * 0.28, sg * hw * 0.72), (0.0, sg * hw * 0.75)]
        p.revolve("hub", hub, c, axis=(1, 0, 0), seg=48)
        if side and sg != side:
            continue  # fixed brake on the inside of each main wheel
        # centre axle nut cap + 8 hub tie-bolts
        p.cylinder('steel', (c[0] + sg * hw * 0.38, c[1], c[2]), (c[0] + sg * (hw * 0.72 + 0.018), c[1], c[2]),
                   r_rim * 0.18, seg=12)
        for k in range(8):
            a = 2 * math.pi * k / 8
            br = r_rim * 0.74
            p.cylinder('steel', (c[0] + sg * hw * 0.50, c[1] + br * math.cos(a), c[2] + br * math.sin(a)),
                       (c[0] + sg * (hw * 0.50 + 0.016), c[1] + br * math.cos(a), c[2] + br * math.sin(a)),
                       max(0.008, r_rim * 0.055), seg=6)


def finish_wheel(part):
    # Orient the tyre and both dishes as one closed wheel. Then give
    # rubber and metal separate UV islands on the exact same bead.
    finish(part)
    hub = part.slots.index('hub')
    bead = [e for e in part.bm.edges if sum(f.material_index == hub for f in e.link_faces) == 1]
    bmesh.ops.split_edges(part.bm, edges=bead)


def nose_gear():
    """three parts: what hangs from the hinge and keeps its heading, what steers (with the wheel), the lamps' lenses"""
    fixed, steer, lens = Part('gear_nose'), Part('steer_nose'), Part('taxilight')
    z = WB / 2
    hy = 1.70
    fixed.cylinder('strut', (0, NOSE_HINGE[1] + 0.02, z), (0, STEER_Y, z), 0.062, seg=18)
    fixed.cylinder('strut', (0, STEER_Y + 0.07, z), (0, STEER_Y, z), 0.075, seg=18)
    # oleo gland nut & steering actuator collar
    fixed.cylinder('steel', (0, STEER_Y + 0.008, z), (0, STEER_Y - 0.025, z), 0.056, seg=18)
    fixed.cylinder('strut', (-0.075, 1.12, z - 0.05), (0.075, 1.12, z - 0.05), 0.026, seg=12)
    # Pass the drag brace above the lamp housings.
    fixed.tube([(0, 1.46, z + 0.02), (0, 1.64, z + 0.24), (0, hy + 0.04, z + 0.62)], 0.028, 'strut', seg=12)
    for s in (1, -1):
        fixed.tube([(s * 0.06, 1.3, z + 0.02), (s * 0.2, hy + 0.05, z - 0.1)], 0.018, 'strut', seg=10)
    # hydraulic conduit down the aft side of the nose strut
    fixed.tube([(0.052, hy, z - 0.04), (0.056, 1.32, z - 0.055), (0.052, STEER_Y + 0.04, z - 0.05)], 0.009, 'steel', seg=8)
    # The door carries both lamps. Keep the lens positions used by the
    # game and set the door behind their rims.
    fixed.box('door', -0.2, 0.2, 0.99, 1.49, z + 0.078, z + 0.096, bevel=0.004, seg=1)
    # The side doors travel forward with the leg. Leave room for the
    # rotating fork and keep their trailing corners inside at full fold.
    for s in (1, -1):
        fixed.box('door', s * 0.2475 - 0.0075, s * 0.2475 + 0.0075, 1.28, hy, z - 0.06, z + 0.59, bevel=0.003, seg=1)
    # landing and taxi lamps, one over the other
    for y, r in ((1.36, 0.062), (1.19, 0.052)):
        fixed.cylinder('strut', (0, y, z + 0.03), (0, y, z + 0.115), r + 0.008, seg=18, cap=False)
        fixed.revolve('strut', [(r + 0.008, 0.03), (0.02, 0.0)], (0, y, z), axis=(0, 0, 1), seg=18)
        fixed.revolve('steel', [(r + 0.007, 0.091), (r + 0.016, 0.091), (r + 0.016, 0.106), (r + 0.007, 0.114),
                                (r + 0.007, 0.091)], (0, y, z), axis=(0, 0, 1), seg=18)
        lens.revolve('taxilight', [(r + 0.008, 0.115), (r * 0.6, 0.128), (0.0, 0.132)], (0, y, z), axis=(0, 0, 1), seg=18)
    # the steering part: the piston, the scissors behind it, the cranked axle arm, the wheel
    # Crank outboard above the crown, not through the tyre. The scissors
    # attach to the piston and the elbow of the fork.
    steer.cylinder('chrome', (0, STEER_Y, z), (0, 0.62, z), 0.04, seg=16)
    steer.tube([(0, 0.635, z), (0.07, 0.624, z - 0.01), (0.124, 0.569, z - 0.023),
                (0.13, 0.48, z - 0.024), (0.12, R_NOSE, z)], [0.045, 0.042, 0.036, 0.034, 0.036], 'strut', seg=12)
    steer.cylinder('strut', (0.12, R_NOSE, z), (-0.03, R_NOSE, z), 0.028, seg=12)
    steer.tube([(0, 0.895, z - 0.027), (0, 0.76, z - 0.166), (0, 0.638, z - 0.024)], 0.018, 'strut', seg=10)
    steer.cylinder('steel', (-0.032, 0.76, z - 0.166), (0.032, 0.76, z - 0.166), 0.022, seg=10)
    wheel(steer, (0, R_NOSE, z), R_NOSE, W_NOSE, 0.14)
    finish(fixed)
    finish_wheel(steer)
    finish(lens)
    return fixed, steer, lens


def main_gear(s):
    """a main leg (s = +1 left): strut, braces and the strut's door on the hinge node; the wheel apart"""
    leg, wh = Part('gear_' + ('l' if s > 0 else 'r')), Part('spin_' + ('l' if s > 0 else 'r'))
    z = -WB / 2
    hx, hy = MAIN_HINGE[0], 1.46
    foot = (s * MAIN_AXLE_X, 0.46, z)
    mid = (s * (hx + (MAIN_AXLE_X - hx) * 0.55), hy + (0.46 - hy) * 0.55, z)
    leg.tube([(s * hx, MAIN_HINGE[1] + 0.02, z), (s * hx, hy + 0.05, z), mid], 0.075, 'strut', seg=18)
    # oleo gland seal collar at the piston transition
    collar0 = tuple(np.array(mid) + (np.array((s * hx, hy + 0.05, z)) - np.array(mid)) * 0.08)
    collar1 = tuple(np.array(mid) - (np.array((s * hx, hy + 0.05, z)) - np.array(mid)) * 0.04)
    leg.cylinder('steel', collar0, collar1, 0.084, seg=18)
    leg.tube([mid, foot], 0.05, 'chrome', seg=16)
    leg.cylinder('strut', (s * (MAIN_AXLE_X - 0.06), R_MAIN, z), (s * (TRACK / 2 - 0.02), R_MAIN, z), 0.05, seg=16)
    leg.tube([(s * (MAIN_AXLE_X - 0.02), 0.56, z), (s * (MAIN_AXLE_X - 0.03), R_MAIN, z)], 0.055, 'strut', seg=12)
    # side brace up to the body's keel, the drag brace forward, the scissors, hydraulic brake line
    leg.tube([(s * 1.1, 0.95, z), (s * 0.7, hy + 0.02, z - 0.02)], 0.03, 'strut', seg=12)
    leg.tube([(s * 1.08, 1.0, z + 0.04), (s * 1.0, hy + 0.02, z + 0.7)], 0.028, 'strut', seg=12)
    leg.tube([(s * 1.12, 0.86, z - 0.035), (s * 1.19, 0.7, z - 0.2), (s * 1.20, 0.55, z - 0.03)], 0.016, 'strut', seg=10)
    leg.cylinder('steel', (s * 1.16, 0.7, z - 0.2), (s * 1.22, 0.7, z - 0.2), 0.021, seg=10)
    leg.tube([(s * (hx + 0.06), hy - 0.05, z + 0.06), (s * 1.12, 0.92, z + 0.065), (s * 1.22, 0.55, z + 0.055)], 0.009, 'steel', seg=8)
    # The door sits outboard on a short bracket at the collar.
    mount = s * (1.04 + (hy - mid[1]) * math.tan(0.28))
    leg.box('strut', min(mid[0], mount), max(mid[0], mount), mid[1] - 0.028, mid[1] + 0.028, z - 0.05, z + 0.05)
    leg.box('door', min(s * 1.03, s * 1.05), max(s * 1.03, s * 1.05), 0.8, hy - 0.02, z - 0.34, z + 0.34, bevel=0.004, seg=1,
            matrix=_lean(s * 1.04, hy, z, s * 0.28))
    wheel(wh, (s * TRACK / 2, R_MAIN, z), R_MAIN, W_MAIN, 0.235, side=s)
    # the brake's housing on the inside of the wheel
    wh_c = (s * (TRACK / 2 - 0.102), R_MAIN, z)
    leg.cylinder('brake', wh_c, (s * (TRACK / 2 - 0.13), R_MAIN, z), 0.17, seg=22)
    finish(leg)
    finish_wheel(wh)
    return leg, wh


def _lean(x, y, z, a):
    """a matrix that tips a box about the fore-aft line through (x, y) by `a` (the strut door follows the strut's cant)"""
    c, s = math.cos(a), math.sin(a)
    M = np.eye(4)
    M[:3, :3] = [[c, -s, 0], [s, c, 0], [0, 0, 1]]
    M[:3, 3] = np.array([x, y, z]) - M[:3, :3] @ np.array([x, y, z])
    return M


# gear retraction as the game plays it (JetInfo.gearFold): every leg swings forward about its hinge; the main legs'
# hinge lines are skewed so that the wheel ends lying flat, as the aircraft stows it
GEAR_FOLD = {
    'nose': {'axis': (1.0, 0.0, 0.0), 'angle': -math.radians(96)},
    'left': {'axis': (1.0, 1.0, -1.0), 'angle': -math.radians(120)},
    'right': {'axis': (1.0, -1.0, 1.0), 'angle': -math.radians(120)},
}

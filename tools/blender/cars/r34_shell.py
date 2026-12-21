"""
Body shell of the Nissan Skyline GT-R (BNR34): one closed surface, a uniform bicubic B-spline over a control cage
(rows along the car, 18 columns per half from the bottom centre line round the side and over the top to the top
centre line), evaluated on a parameter grid. Rows are the "stations" of the car; columns are its long lines:

  c0..c3   floor, rocker corner          c10      shoulder crease (the R34's hard line under the windows)
  c4..c9   side (sill .. shoulder)       c11      ledge above the crease
  c12      belt (glass bottom)           c13      side glass middle
  c14      roof edge / A- and C-pillar   c15..c17 roof rail, roof, centre line (hood, glass, trunk across the top)

The window edges, the cowl, the roof edges and the quarter window's slanted rear edge lie on cage rows / columns, so
the glass is a set of faces (cut out and laid back as its own mesh, see r34.py) with clean outlines. Each end of the
car closes in nested rows (contours on the nose / tail) down to a pole at the bumper centre, which the front intake
and the rear plate recess cut away.

Frame: the game's (x = car's left, y up, z forward, metres, origin on the ground between the axles).
Figures: length 4,600, width 1,785, height 1,360, wheelbase 2,665 (Nissan, BNR34 V-spec). Measured on photos
(Commons; list in the scratch dir): the side elevation (Moscow 2026 Nür 01), the tail (1999 V-Spec 1), the nose
(P&S museum 22091110195 / 274). Our estimates: the sections between the measured lines.
"""
import math

import numpy as np

NCOL = 18

# ---------------------------------------------------------------- 1-D helpers


def pchip(xs, ys):
    """monotone cubic interpolation (Fritsch-Carlson); returns f(x) for arrays, clamped at the ends"""
    xs = np.asarray(xs, float)
    ys = np.asarray(ys, float)
    h = np.diff(xs)
    d = np.diff(ys) / h
    m = np.zeros_like(ys)
    for i in range(1, len(xs) - 1):
        if d[i - 1] * d[i] <= 0:
            m[i] = 0.0
        else:
            w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
    m[0] = d[0]
    m[-1] = d[-1]

    def f(x):
        x = np.clip(np.asarray(x, float), xs[0], xs[-1])
        i = np.clip(np.searchsorted(xs, x) - 1, 0, len(xs) - 2)
        t = (x - xs[i]) / h[i]
        t2, t3 = t * t, t * t * t
        return ((2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h[i] * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1]
                + (t3 - t2) * h[i] * m[i + 1])
    return f


def bump(z, z0, z1, edge):
    """1 on [z0, z1], easing to 0 over `edge` outside"""
    a = np.clip((z - (z0 - edge)) / edge, 0, 1)
    b = np.clip(((z1 + edge) - z) / edge, 0, 1)
    s = lambda t: t * t * (3 - 2 * t)
    return s(a) * s(b)


# ---------------------------------------------------------------- the long lines (mid body, z = -2.0 .. 2.0)

# the top centre line (c17): trunk, backlight, roof, windscreen, hood
YC = pchip([-2.00, -1.80, -1.60, -1.50, -1.30, -1.05, -0.88, -0.80, -0.60, -0.30, 0.00, 0.12, 0.30, 0.50, 0.72, 0.82,
            0.90, 1.00, 1.30, 1.60, 1.80, 2.00],
           [1.008, 1.016, 1.022, 1.034, 1.128, 1.255, 1.328, 1.344, 1.358, 1.364, 1.359, 1.343, 1.262, 1.150, 1.030,
            0.984, 0.975, 0.963, 0.920, 0.872, 0.836, 0.796])

Z_COWL = 0.82          # windscreen base (centre)
Z_ROOF_F = 0.12        # windscreen top
Z_ROOF_R = -0.86       # backlight top
Z_BACK = -1.48         # backlight base
Z_AFOOT = 0.72         # A-pillar foot
Z_QUARTER = -1.05      # quarter window's rear corner at the belt
B_PILLAR = (-0.585, -0.45)   # B-pillar at the belt (rear, front edge); leans forward at the top
WHEEL_Z = 1.3325
ARCH_F = (WHEEL_Z, 0.345, 0.372)
# the rear arch is tighter and sits a little ahead of the wheel (side photo: lip 2 cm over the tyre, front edge
# 4.5 cm clear of it, the rear edge overlapping it)
ARCH_R = (-1.300, 0.335, 0.348)

# side column heights as fractions between the sill (c4) and the crease (c10)
SIDE_F = {5: 0.13, 6: 0.42, 7: 0.65, 8: 0.85, 9: 0.95}
SIDE_X = {3: 0.832, 4: 0.852, 5: 0.860, 6: 0.862, 7: 0.861, 8: 0.857, 9: 0.852, 10: 0.846}
FLARE_W = {4: 0.55, 5: 0.9, 6: 1.0, 7: 1.0, 8: 1.0, 9: 0.92, 10: 0.45}

# crease (c10) height along the car
# (forward of the cowl it is the wing's top edge: it stays high up to the headlamp's outer corner)
Y_CREASE = pchip([-2.0, -1.6, -1.2, -0.6, 0.0, 0.6, 0.9, 1.3, 1.7, 2.0],
                 [0.872, 0.878, 0.884, 0.886, 0.884, 0.880, 0.874, 0.850, 0.812, 0.778])
Y_SILL = pchip([-2.0, -1.0, 1.0, 2.0], [0.235, 0.215, 0.215, 0.235])
Y_FLOOR = pchip([-2.0, -1.4, 1.4, 2.0], [0.175, 0.155, 0.150, 0.155])


# c13 between the belt (0) and the roof edge (1): rides the quarter window's slanted rear edge from the belt at
# Z_QUARTER up to the roof edge at -0.70, along the roof edge to the B-pillar, back to mid-glass in front of it
S13 = ([-1.53, -1.30, -1.05, -0.70, -0.585, -0.45, 0.80], [0.5, 0.06, 0.0, 1.0, 1.0, 0.5, 0.5])
TRUNK_X = [0.828, 0.785, 0.722, 0.655, 0.592, 0.300, 0.0]
TRUNK_DROP = [0.075, 0.042, 0.026, 0.017, 0.011, 0.003, 0.0]
HOOD_X0 = [0.826, 0.785, 0.765, 0.740, 0.705, 0.340, 0.0]     # at the cowl: matches the windscreen's corners
HOOD_X1 = [0.832, 0.792, 0.735, 0.650, 0.350, 0.285, 0.0]     # further forward: c15 comes in beside c16 = the crease
HOOD_DROP = [0.062, 0.044, 0.034, 0.026, 0.018, 0.005, 0.0]   # at the cowl: one soft crown
# further forward the bonnet's middle stands up as a flat table between two creases that run from the grille's upper
# corners back towards the windscreen (head-on r29, front 3/4 r07): c16 stays level with the centre line, c15 right
# beside it lies 2.8 cm lower, and the wings' tops rise again from there
HOOD_DROP1 = [0.062, 0.044, 0.037, 0.032, 0.028, 0.0, 0.0]
HOOD_FLAT = [0.55, 0.55, 0.55, 0.45, 0.20, 0.0, 0.0]         # how much of the drop the nose takes away again


def _lerp(a, b, t):
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)


def _top_at(zz):
    yc = float(YC(zz))
    belt_y = 0.938 + 0.018 * float(np.clip((0.6 - zz) / 1.6, 0, 1))
    s13 = float(np.interp(zz, *S13))
    glass_bulge = lambda s: 0.010 * 4 * s * (1 - s)
    z_trunk = Z_BACK - 0.05
    if zz <= z_trunk:
        return [(TRUNK_X[i], yc - TRUNK_DROP[i]) for i in range(7)]
    if zz < Z_ROOF_R:                                   # backlight + C-pillar
        t = float(np.clip((zz - z_trunk) / (Z_ROOF_R - z_trunk), 0, 1))
        y_tr = float(YC(z_trunk))
        trunk = [(TRUNK_X[i], y_tr - TRUNK_DROP[i]) for i in range(7)]
        roof_edge = (0.588, yc - 0.044)
        c11 = _lerp(trunk[0], (0.822, belt_y - 0.042), min(1.0, t / 0.35))
        c12 = _lerp(trunk[1], (0.753, belt_y), min(1.0, t / 0.35))
        e = t ** 0.85
        c14 = (trunk[3][0] + (0.588 - trunk[3][0]) * t, trunk[3][1] + (roof_edge[1] - trunk[3][1]) * e)
        c15 = (0.592 - 0.042 * t, yc - 0.030 + 0.008 * t)
        c14 = (c14[0], max(c14[1], c15[1] - 0.05))
        c13 = _lerp(c12, c14, s13)
        c13 = (c13[0] + glass_bulge(s13), c13[1])
        c16 = (0.300 - 0.020 * t, yc - 0.008 + 0.002 * t)
        return [c11, c12, c13, c14, c15, c16, (0.0, yc)]
    if zz <= Z_ROOF_F:                                  # roof and side glass
        c12 = (0.753, belt_y)
        c14 = (0.588, yc - 0.044)
        c13 = _lerp(c12, c14, s13)
        c13 = (c13[0] + glass_bulge(s13), c13[1])
        return [(0.822, belt_y - 0.042), c12, c13, c14, (0.550, yc - 0.022), (0.280, yc - 0.006), (0.0, yc)]
    z_hood = Z_COWL + 0.08
    if zz < z_hood:                                     # windscreen, A-pillar, side glass narrowing to the foot
        wt = float(np.clip((zz - Z_ROOF_F) / (Z_COWL - Z_ROOF_F), 0, 1))
        c15 = (0.550 + (0.705 - 0.550) * wt, yc - 0.022 - 0.008 * wt)
        c16 = (0.280 + 0.060 * wt, yc - 0.006 - 0.004 * wt)
        hood = [(HOOD_X0[i], float(YC(z_hood)) - HOOD_DROP[i]) for i in range(7)]
        if zz <= Z_AFOOT:
            t = float(np.clip((zz - Z_ROOF_F) / (Z_AFOOT - Z_ROOF_F), 0, 1))
            c12 = (0.753 + 0.004 * t, belt_y)
            c14 = (0.588 + (0.740 - 0.588) * t, (float(YC(Z_ROOF_F)) - 0.044) * (1 - t) + 0.946 * t)
            c13 = _lerp(c12, c14, 0.5)
            c13 = (c13[0] + glass_bulge(0.5) * (1 - t), c13[1])
            c11 = (0.822, belt_y - 0.042)
        else:
            s = float(np.clip((zz - Z_AFOOT) / (z_hood - Z_AFOOT), 0, 1))
            c11 = _lerp((0.822, belt_y - 0.042), hood[0], s)
            c12 = _lerp((0.757, belt_y), hood[1], s)
            c13 = _lerp((0.7485, 0.942), hood[2], s)
            c14 = _lerp((0.740, 0.946), hood[3], s)
        if zz > Z_COWL:
            s2 = float(np.clip((zz - Z_COWL) / 0.08, 0, 1))
            c15 = _lerp(c15, hood[4], s2)
            c16 = _lerp(c16, hood[5], s2)
        return [c11, c12, c13, c14, c15, c16, (0.0, yc)]
    k = float(np.clip((zz - 0.95) / 0.5, 0, 1))
    k = k * k * (3 - 2 * k)
    fl = float(np.clip((zz - 1.2) / 0.8, 0, 1))                      # the bonnet flattens towards the nose
    pts = [(HOOD_X0[i] + (HOOD_X1[i] - HOOD_X0[i]) * k,
            yc - (HOOD_DROP[i] + (HOOD_DROP1[i] - HOOD_DROP[i]) * k) * (1.0 - HOOD_FLAT[i] * fl)) for i in range(7)]
    lift = 0.022 - 0.010 * float(np.clip((zz - 1.2) / 0.8, 0, 1))
    pts[0] = (pts[0][0], max(pts[0][1], float(Y_CREASE(zz)) + lift))
    return pts


def top_columns(z):
    """(x, y) of c11..c17 at stations z (array) for the mid body: trunk / backlight + C-pillar / roof + side glass /
    windscreen + A-pillar / hood"""
    return np.array([_top_at(float(zz)) for zz in np.atleast_1d(z)])


def flare_at(zz):
    """the GT-R's blistered wings, out by ~3.5 cm front and rear. The front wing steps out at the door's leading
    edge (the vent's step, r07); the rear one swells out of the door over a forearm's length (r11: no step there)"""
    ramp = lambda t: float(np.clip(t, 0.0, 1.0)) ** 2 * (3 - 2 * float(np.clip(t, 0.0, 1.0)))
    front = 0.030 * ramp((zz - 0.745) / 0.05) * (1 - 0.35 * ramp((zz - 1.75) / 0.25))
    # (0.030 + the arch lip's 4 mm = the 0.034 the sheet alone had: the catalogue's width is over the lips)
    rear = 0.030 * ramp((-0.56 - zz) / 0.42) * (1 - 0.45 * ramp((-1.70 - zz) / 0.30))
    return front + rear


def mid_row(z, shear=None):
    """one cage row at station z (18 × (x, y, z)); shear: {column: dz} moves single columns along the car"""
    zc = np.full(NCOL, float(z))
    if shear:
        for c, dz in shear.items():
            zc[c] += dz
    row = np.zeros((NCOL, 3))
    for c in range(NCOL):
        zz = zc[c]
        floor, sill, crease = float(Y_FLOOR(zz)), float(Y_SILL(zz)), float(Y_CREASE(zz))
        flare = flare_at(zz)
        taper = 0.012 * float(np.clip((abs(zz) - 1.8) / 0.2, 0, 1))
        # behind the rear arch the bumper (its own piece) covers the lower sides: the shell steps in under it
        inset = 0.014 * float(np.clip((-1.62 - zz) / 0.08, 0, 1)) * {4: 1.0, 5: 1.0, 6: 1.0, 7: 0.45}.get(c, 0.0)
        if c == 0:
            p = (0.0, floor)
        elif c == 1:
            p = (0.42, floor)
        elif c == 2:
            p = (0.71, floor + 0.004)
        elif c == 3:
            p = (SIDE_X[3] - taper - 0.014 * float(np.clip((-1.62 - zz) / 0.08, 0, 1)), float(Y_SILL(zz)) - 0.022)
        elif c <= 10:
            if c == 4:
                y = sill
            elif c == 10:
                y = crease
            else:
                y = sill + SIDE_F[c] * (crease - sill)
            x = SIDE_X[c] - taper + flare * FLARE_W.get(c, 0.0) - inset
            p = (x, y)
        else:
            tc = top_columns([zz])[0]
            p = tuple(tc[c - 11])
        row[c] = (p[0], p[1], zz)
    return row


# ---------------------------------------------------------------- the ends


def _transform(base, top=None, hi=None, lo=None, bot=None, plan=None):
    """
    An end row made from a mid row: each group of columns gets its own height range, width scale and station.
      top  (c11..c17): dict(y=centre height, z=, sx=, crown=k)  heights keep the crown scaled by k
                       (or yx=f: heights f(x))
      hi   (c8..c10):  dict(sx=, y0=, y1=, z=)
      lo   (c4..c7):   dict(sx=, y0=, y1=, z=)
      bot  (c0..c3):   dict(y=, z=, sx=)
      plan: (depth, half width[, power = 2]): the face recedes by depth·(x/hw)^power towards the corners
    """
    row = base.copy()
    if top:
        yc0 = base[17, 1]
        for c in range(11, 18):
            row[c, 0] = base[c, 0] * top.get('sx', 1.0)
            if 'yx' in top:
                row[c, 1] = top['yx'](row[c, 0])
            else:
                row[c, 1] = top['y'] + (base[c, 1] - yc0) * top.get('crown', 1.0)
            row[c, 2] = top['z']
    for grp, cols in ((hi, (8, 9, 10)), (lo, (4, 5, 6, 7))):
        if not grp:
            continue
        ys = base[list(cols), 1]
        y0, y1 = ys.min(), ys.max()
        for c in cols:
            f = (base[c, 1] - y0) / max(1e-6, (y1 - y0))
            row[c, 0] = base[c, 0] * grp.get('sx', 1.0)
            if 'y0' in grp:
                row[c, 1] = grp['y0'] + f * (grp['y1'] - grp['y0'])
            row[c, 2] = grp['z']
    if bot:
        for c in range(0, 4):
            row[c, 0] = base[c, 0] * bot.get('sx', 1.0)
            row[c, 1] = bot['y'] + (base[c, 1] - base[0, 1])
            row[c, 2] = bot['z']
    if plan:
        depth, hw = plan[:2]
        power = plan[2] if len(plan) > 2 else 2
        sign = 1.0 if row[17, 2] > 0 else -1.0
        for c in range(NCOL):
            row[c, 2] -= sign * depth * (abs(row[c, 0]) / hw) ** power
    return row


def face_ring(W, yb, yt, rb, rt, zf, centre=None, k=1.0, top=None):
    """
    A closed half ring (18 points) round a rounded rectangle x <= W, yb <= y <= yt (corner radii rb at the bottom, rt
    at the top), laid on the height field z = zf(x, y); scaled by k towards `centre` (x = 0, y) for the inner rings.
    top: the top edge's height by x (default: level at yt).
    Columns keep their roles: c0..c3 bottom (c3 in the lower corner), c4..c9 side, c10 upper corner, c11..c17 top.
    """
    pts = []
    for f in (0.0, 0.5, 0.86):
        pts.append(((W - rb) * f, yb))
    a = math.radians(45)
    pts.append((W - rb + rb * math.sin(a), yb + rb - rb * math.cos(a)))
    for f in (0.0, 0.14, 0.36, 0.58, 0.80, 0.95):
        pts.append((W, yb + rb + (yt - rt - yb - rb) * f))
    pts.append((W - rt + rt * math.cos(a), yt - rt + rt * math.sin(a)))
    # (the top columns line up with the bonnet's columns behind: no skew across the dipping edge)
    for f in (0.0, 0.05, 0.123, 0.225, 0.381, 0.675, 1.0):
        x = (W - rt) * (1 - f)
        pts.append((x, yt if top is None else float(top(x))))
    pts = np.array(pts)
    if centre is not None:
        pts[:, 1] = centre + (pts[:, 1] - centre) * k
        pts[:, 0] *= k
    z = np.array([zf(x, y) for x, y in pts])
    return np.column_stack([pts, z])


# the nose seen from the side (x = 0): face position z by height; the face recedes towards the corners in plan
# tall and blunt: the bumper face is nearly vertical up to its crease at y 0.60, the lamp / grille band above it
# leans back a little up to the bonnet's crisp leading edge at y 0.78
# the bumper's upper band (y 0.47 .. 0.58) is a brow standing ~2 cm proud of the intake band below it
_NOSE = pchip([0.13, 0.155, 0.18, 0.25, 0.32, 0.40, 0.47, 0.53, 0.575, 0.61, 0.68, 0.73, 0.762],
              [2.262, 2.276, 2.284, 2.284, 2.282, 2.288, 2.302, 2.302, 2.290, 2.248, 2.222, 2.200, 2.186])


# the bonnet's leading edge seen head-on (x -> y): low and level over the grille, rising along the head lamps' top
# edges to the wings' corners: the R34's sharp "brow" (head-on photo r29 and front 3/4 r07, outlines carried back onto
# the body with fitdata/r34/tools/lampback.py)
BONNET_EDGE = pchip([0.0, 0.40, 0.445, 0.50, 0.60, 0.70, 0.80, 0.90],
                    [0.700, 0.703, 0.719, 0.733, 0.748, 0.760, 0.768, 0.772])


def _sstep(t):
    t = float(np.clip(t, 0.0, 1.0))
    return t * t * (3 - 2 * t)


def nose_z(x, y):
    t = min(abs(x) / 0.85, 1.0)
    return float(_NOSE(y)) - 0.028 * t ** 2 - 0.066 * t ** 6


# TAIL_Z -2.185 (2026-11-18, the precision gate's tools/gate/r34tail.py: the panel moved along the car against the
# lenses traced on r11, r38, r37 and the outline of the side view r36): at -2.235 the rear 3/4 r11 had its lamps a
# lens' third too far back (IoU 0.47 -> 0.26) and the side view a tail too full; at the old -2.122 the tail-on and
# r38 were the poorer. The sum over the three photos is best 4.5-6 cm ahead of -2.235.
TAIL_Z, TAIL_SWEEP, TAIL_HW, TAIL_POW = -2.185, 0.10, 0.79, 2.6


def lamp_face_z(x, y):
    """the tail-lamp panel: vertical, a hand's width ahead of the bumper's back all the way across (the bumper's top
    is a narrow ledge under the lamps on the rear 3/4 photo r11, not a shelf), turning forward round the corners:
    11° at the inner lamps, 15° at the outer ones (TAIL_YAW in r34_fit)"""
    return TAIL_Z + TAIL_SWEEP * (abs(x) / TAIL_HW) ** TAIL_POW


def front_rows():
    b = mid_row(2.0)
    rows = []
    # the bonnet dips between the lamps down to its leading edge over the grille (BONNET_EDGE)
    # (the bonnet's raised middle runs out into the leading edge)
    rows.append(_transform(b, top=dict(z=2.10, yx=lambda x: 0.752 + 0.024 * _sstep((abs(x) - 0.30) / 0.50)
                                       + 0.008 * (1 - _sstep((abs(x) - 0.26) / 0.12))),
                           hi=dict(sx=0.997, z=2.09), lo=dict(sx=0.997, z=2.10), bot=dict(y=0.152, z=2.10),
                           plan=(0.015, 0.86)))
    rows.append(_transform(b, top=dict(z=2.165, sx=0.99, yx=lambda x: 0.716 + 0.055 * _sstep((abs(x) - 0.36) / 0.46)),
                           hi=dict(sx=0.99, y0=0.58, y1=0.768, z=2.16), lo=dict(sx=0.993, z=2.19),
                           bot=dict(y=0.150, z=2.19), plan=(0.035, 0.86)))
    centre = 0.40
    for k in (1.0, 0.95, 0.75, 0.50, 0.25):
        # the outer rings follow the bonnet's edge; the inner ones stay level (no crease across the bumper)
        # the outer rings follow the bonnet's edge, the inner ones less and less (no crease across the bumper)
        damp = {1.0: 1.0, 0.95: 1.0, 0.75: 0.55, 0.50: 0.2, 0.25: 0.0}[k]
        rows.append(face_ring(0.85, 0.155, 0.70 + 0.071 * damp, 0.035, 0.018, nose_z, centre=centre, k=k,
                              top=lambda x, d=damp: 0.70 + (float(BONNET_EDGE(x)) - 0.70) * d))
    rows.append(np.tile(np.array([0.0, centre, nose_z(0.0, centre)]), (NCOL, 1)))
    return rows


def rear_rows():
    b = mid_row(-2.0)
    rows = []
    # two rows carry the deck and the sides back to the panel's edge, in the panel's own plan
    rows.append(_transform(b, top=dict(y=1.004, z=TAIL_Z + 0.115), hi=dict(sx=0.993, z=TAIL_Z + 0.130),
                           lo=dict(sx=0.996, z=TAIL_Z + 0.130), bot=dict(y=0.176, z=TAIL_Z + 0.125),
                           plan=(0.055, TAIL_HW, TAIL_POW)))
    rows.append(_transform(b, top=dict(y=0.999, z=TAIL_Z + 0.012, sx=0.99),
                           hi=dict(sx=0.985, y0=0.70, y1=0.90, z=TAIL_Z + 0.022),
                           lo=dict(sx=0.98, y0=0.30, y1=0.62, z=TAIL_Z + 0.030), bot=dict(y=0.20, z=TAIL_Z + 0.020),
                           plan=(TAIL_SWEEP, TAIL_HW, TAIL_POW)))
    centre = 0.46
    for k in (1.0, 0.95, 0.72, 0.46, 0.22):
        rows.append(face_ring(0.81, 0.30, 0.978, 0.05, 0.014, lamp_face_z, centre=centre, k=k))
    rows.append(np.tile(np.array([0.0, centre, lamp_face_z(0.0, centre)]), (NCOL, 1)))
    return rows[::-1]


def _cabin_shear(z):
    """the B-pillar leans forward at the top: its rows move the upper side-glass columns forward"""
    lean = {-0.585: 0.06, -0.45: 0.03}.get(round(z, 3), 0.0)
    return {13: lean * 0.5, 14: lean, 15: lean * 0.6}


MID_Z = [-2.0, -1.90, -1.80, -1.70, -1.60, -1.53, -1.48, -1.40, -1.30, -1.18, -1.05, -0.95, -0.86, -0.80, -0.70,
         -0.64, -0.585, -0.45, -0.30, -0.12, 0.04, 0.12, 0.22, 0.34, 0.46, 0.58, 0.66, 0.72, 0.76, 0.79, 0.82, 0.90, 1.00, 1.12, 1.24,
         1.36, 1.48, 1.60, 1.72, 1.84, 1.93, 2.0]


def cage():
    """the control grid (R × 18 × 3) and the indices of the named rows"""
    rows = rear_rows()
    named = {}
    for z in MID_Z:
        if -1.32 < z < -0.40:
            r = mid_row(z, _cabin_shear(z))
        else:
            r = mid_row(z)
        named[round(z, 3)] = len(rows)
        rows.append(r)
    rows += front_rows()
    return np.array(rows), named


# ---------------------------------------------------------------- B-spline surface


def _basis(t):
    t2, t3 = t * t, t * t * t
    return np.stack([(1 - t) ** 3, 3 * t3 - 6 * t2 + 4, -3 * t3 + 3 * t2 + 3 * t + 1, t3], axis=-1) / 6.0


def _extend(P):
    """phantom rows (reflected: the surface ends on the end rows) and mirrored columns (x → -x at both centre lines)"""
    R = P.shape[0]
    top = 2 * P[:1] - P[1:2]
    bot = 2 * P[-1:] - P[-2:-1]
    P = np.concatenate([top, P, bot], axis=0)
    m0 = P[:, 1:2].copy()
    m0[..., 0] *= -1
    m1 = P[:, -2:-1].copy()
    m1[..., 0] *= -1
    return np.concatenate([m0, P, m1], axis=1)


def evaluate(P, us, vs):
    """surface points at parameters us (rows, 0..R-1) × vs (columns, 0..17)"""
    E = _extend(P)
    R, N = P.shape[:2]
    us = np.asarray(us, float)
    vs = np.asarray(vs, float)
    iu = np.clip(np.floor(us).astype(int), 0, R - 2)
    tu = us - iu
    iv = np.clip(np.floor(vs).astype(int), 0, N - 2)
    tv = vs - iv
    bu = _basis(tu)       # (nu, 4)
    bv = _basis(tv)       # (nv, 4)
    out = np.zeros((len(us), len(vs), 3))
    for a in range(4):
        for b in range(4):
            # E index: row iu + a (phantom offset 1 → iu - 1 + a + 1), column iv + b
            out += bu[:, a, None, None] * bv[None, :, b, None] * E[iu + a][:, iv + b]
    return out


def params(P, named, row_density=0.045, col_subdiv=None):
    """sample parameters: each row interval split by its length; each column interval by col_subdiv[c]"""
    R = P.shape[0]
    us = []
    for i in range(R - 1):
        d = np.linalg.norm(P[i + 1] - P[i], axis=1).max()
        n = int(max(1, min(6, round(d / row_density))))
        for k in range(n):
            us.append(i + k / n)
    us.append(R - 1)
    if col_subdiv is None:
        col_subdiv = [2, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3, 2, 2, 3, 2]
    vs = []
    for c in range(NCOL - 1):
        n = col_subdiv[c]
        for k in range(n):
            vs.append(c + k / n)
    vs.append(NCOL - 1)
    return np.array(us), np.array(vs)


# ---------------------------------------------------------------- the rear bumper (its own closed piece)

def rear_bumper_rows(width, n_side=10, n_corner=26):
    """Left half of the bumper, from inside the rear wheel opening to the centre of the tail.
    width(z, y) samples the uncut quarter panel in the same frame."""
    a, z0, b, ne = 0.852, -1.95, 0.36, 3.4
    rim = 0.592  # top of the side face, just below the 8 mm return
    turn = 0.15
    pts = []
    for z in np.linspace(-1.50, z0, n_side + 1):
        # Stand just proud of the quarter. Fade the step into the rolled arch lip.
        gap = 0.0013 + 0.0017 * _sstep((-z - 1.60) / 0.10)
        pts.append((width(z, rim) + gap, z))
    for k in range(1, n_corner + 1):
        th = (math.pi / 2) * k / n_corner
        c, s = max(math.cos(th), 0.0), max(math.sin(th), 0.0)
        pts.append((a * c ** (2 / ne), z0 - b * s ** (2 / ne)))
    # Fair the start of the superellipse into the taper of the side.
    pts = np.array(pts)
    blend = (pts[:, 1] < z0) & (pts[:, 1] > z0 - turn)
    knots = pts[~blend]
    pts[blend, 0] = pchip(-knots[:, 1], knots[:, 0])(-pts[blend, 1])

    rows = []
    for i, (x, z) in enumerate(pts):
        t = pts[min(len(pts) - 1, i + 1)] - pts[max(0, i - 1)]
        dx, dz = t / np.linalg.norm(t)
        f = np.clip((i - n_side + 1) / (n_corner - 1), 0.0, 1.0)
        prof = rear_bumper_profile(f, x)
        # Follow the quarter down to the rolled edge. Lose its camber before the fins.
        if z > z0 - turn:
            weight = _sstep(1 + (z - z0) / turn)
            station = max(z, z0)
            top = width(station, rim)
            # Leave the inside wall vertical.
            prof[1:-1] = [(p + weight * (width(station, y) - top), y) for p, y in prof[1:-1]]
        rows.append([(x - dz * p, y, z + dx * p) for p, y in prof])
    return np.array(rows)


def rear_bumper_profile(f, x=0.0):
    """
    closed profile (n outward, y) at f = 0 (side, by the arch) .. 1 (back centre), x the row's station across.
    As on the tail-on photo (r37): between the corners the face ends in a crisp edge at y 0.365 (0.30 under the
    plate) and the bumper sweeps forward underneath (dark in its own shade) to the diffuser; the back corners hang
    down to y ~0.15 as body-coloured fins; by the arches the bottom stays rounded at 0.285.
    """
    yt = 0.600 + 0.022 * f
    ax = abs(x)
    plate = 1.0 - _sstep((ax - 0.20) / 0.05)
    c = (1.0 - _sstep((ax - 0.60) / 0.06)) * _sstep((f - 0.30) / 0.15)
    fin = _sstep((ax - 0.62) / 0.06) * (1.0 - _sstep((ax - 0.81) / 0.04)) * _sstep((f - 0.12) / 0.15)
    yb = 0.285 - 0.02 * f - 0.13 * fin
    ye = 0.365 - 0.065 * plate
    bulge = 0.004 * f
    old = [(-0.20, yb + 0.02), (-0.05, yb - 0.004), (-0.012, yb - 0.003), (-0.002, yb + 0.004), (0.0, yb + 0.02)]
    rec = [(-0.20, 0.262), (-0.115, 0.248), (-0.095, 0.252), (-0.012, ye - 0.02), (0.0, ye)]
    bottom = [(o[0] + (r[0] - o[0]) * c, o[1] + (r[1] - o[1]) * c) for o, r in zip(old, rec)]
    fb = bottom[-1][1]
    return bottom + [(bulge * 0.7, fb + 0.30 * (yt - fb)), (bulge, fb + 0.55 * (yt - fb)), (bulge * 0.6, yt - 0.05),
                     (0.0, yt - 0.008), (-0.004, yt - 0.001), (-0.018, yt), (-0.20, yt + 0.002)]

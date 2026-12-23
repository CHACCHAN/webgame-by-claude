"""
What sits in and on the R34 GT-R's skin (r34_panels): lamps, openings, glass, handles, mirrors, wipers, wing, plates.
Places are read off the photographs through their solved cameras (docs/ASSETS.md; r07, r12 and r29 for the nose, r36
for the side, r11, r37, r38 and r39 for the tail). Frame: that of r34_surface.

Every function takes (soup, L): the parts so far and the lines of r34_panels.lines().
"""
import math

import numpy as np

import fitkit as fk
import panelkit as pk
import r34_panels as P
import r34_surface as R
import surfkit as sk
from panelkit import CUT, Edge, unit

SH, HO, NO, ST, BO, LI = R.SHELL, R.HOUSE, R.NOSE, R.STERN, R.HOOD, R.LIP
ramp = sk.ramp

PANE = Edge(gap=0.0, r=0.0012, depth=0.0, lip=0.0, seg=1, seam=False)
HOLE = Edge(gap=0.0, r=0.0012, depth=0.0, lip=0.0, seg=1, seam=False)
LAMP_HOLE = Edge(gap=0.0, r=0.0022, depth=0.008, lip=0.0, seg=2, seam=False)
SOFT = dict(h=0.05, tol=0.0003, bend=2.2, turn=24.0)


def box(soup, mat, c, size, r=0.002, turn=None, **k):
    soup.add(mat, pk.bevel_box(c, size, r, 2, turn), **k)


# ---------------------------------------------------------------------------------------------------- letters of the badge (mm, by hand)

GTR = [('badge', [(-2, 23), (-22, 23), (-28, 19), (-29, 11), (-25, 6), (-2, 6), (-1, 16), (-15, 16), (-16, 12), (-8, 12), (-8, 10), (-20, 10), (-22, 12), (-21, 17), (-18, 19), (-3, 19)], 0.0034),
       ('badge', [(1, 23), (30, 23), (29, 18), (18, 18), (17, 6), (10, 6), (11, 18), (0, 18)], 0.0034),
       ('badge', [(-25, 4), (13, 4), (20, 1), (22, -5), (20, -10), (14, -13), (26, -24), (10, -24), (-1, -14), (-7, -14), (-8, -24), (-20, -24), (-18, -1), (-25, -1)], 0.0034),
       ('badge_red', [(-21, 2), (13, 2), (18, 0), (20, -5), (18, -9), (10, -12), (21, -22), (11, -22), (0, -12), (-9, -12), (-10, -22), (-18, -22), (-16, 0), (-21, 0)], 0.0040),
       ('badge', [(-8, -2), (7, -2), (10, -4), (9, -7), (6, -8), (-9, -8)], 0.0045)]


def gtr(soup, place, k=1.0):
    for mat, o, h in GTR:
        soup.add(mat, fk.prism(np.array(o, float) * 0.001 * k, -0.002, h, place, r=0.0006, seg=1), group='badge')


# ---------------------------------------------------------------------------------------------------- the front bumper and its openings

def front_bumper(soup, L):
    b = P.front_bumper(L)
    soup.add('paint', b, both=True, group='front_bumper')
    ring = b.rings[0]
    # the grille: a painted box with the mesh at its end, two small fins on its floor, the badge
    zg = lambda x: 2.185 - 0.10 * x * x
    w, _ = pk.walls(ring, P.GRILLE_RIM, lambda Q: np.stack([Q[:, 0] * 0.975, 0.5560 + (Q[:, 1] - 0.5405) * 0.802, zg(Q[:, 0])], 1), rows=3)
    soup.add('paint', w, both=True, group='front_bumper')
    soup.add('mesh', *split(fk.tiled(-0.335, 0.335, 0.545, 0.655, (0.088, 0.080), lambda u, v: np.stack([u, v, zg(u) + 0.0015], 1), (0, 0, 1))), group='front')
    for s in (1, -1):
        x = 0.163 * s
        F, T = np.array([x, 0.5432, 2.240]), np.array([x, 0.5880, zg(x) + 0.001])
        rows = []
        for t in np.linspace(0, 1, 6):
            c = F + (T - F) * t
            base = 0.5432 + (0.5550 - 0.5432) * t
            top = base + 0.0205 * t ** 1.15
            hw = 0.0015 + 0.0150 * t
            rows.append([(x - hw, base - 0.002, c[2]), (x - 0.0022 - 0.2 * hw, base + (top - base) * 0.72, c[2]), (x - 0.0016, top, c[2]), (x + 0.0016, top, c[2]),
                         (x + 0.0022 + 0.2 * hw, base + (top - base) * 0.72, c[2]), (x + hw, base - 0.002, c[2])])
        f = pk.loft(np.array(rows), closed=False, deg=50)
        soup.add('paint', fk.facing(f, (0, 1, 0.3)), group='front_bumper')
    gtr(soup, lambda u, v, h: np.stack([u, 0.598 + v, np.full(np.shape(u), zg(0) + 0.007) + h], -1), 1.0)
    box(soup, 'satin_black', (0, 0.598, zg(0) + 0.003), (0.030, 0.030, 0.006), 0.001, group='front')
    # the main intake
    zi = lambda x: 2.165 - 0.05 * (x / 0.34) ** 2
    w, _ = pk.walls(ring, P.INTAKE_RIM, lambda Q: np.stack([Q[:, 0] * 0.97, 0.2800 + (Q[:, 1] - 0.2575) * 0.849, zi(Q[:, 0])], 1), rows=4)
    soup.add('paint', w, both=True, group='front_bumper')
    soup.add('mesh', *split(fk.tiled(-0.345, 0.345, 0.270, 0.455, (0.088, 0.080), lambda u, v: np.stack([u, v, zi(u) + 0.0015], 1), (0, 0, 1))), group='front')
    indicator(soup, b.rings[1])
    # the scoop ahead of the brake: a painted ramp up to a perforated plate
    s_ = lambda x: np.clip((x - 0.390) / 0.3185, 0, 1)
    zs = lambda x: 2.100 - 0.070 * np.clip((x - 0.475) / 0.222, 0, 1)

    def deep(Q):
        x = 0.462 + 0.236 * s_(Q[:, 0])
        lo = np.interp(Q[:, 0], (0.390, 0.405, 0.7085), (0.2830, 0.2745, 0.2835))
        t = np.clip((Q[:, 1] - lo) / (0.361 - lo), 0, 1)
        return np.stack([x, 0.2955 + 0.0650 * t, zs(x)], 1)
    w, far = pk.walls(b.rings[2], P.RIM_SCOOP, deep, rows=4, deg=40)
    soup.add('paint', w, both=True, group='front_bumper')
    soup.add('mesh_round', *split(fk.tiled(0.455, 0.702, 0.288, 0.366, (0.056, 0.0485), lambda u, v: np.stack([u, v, zs(u) + 0.0010], 1), (0, 0, 1))), both=True, group='front')


def split(part):
    """(P, N, T, uv) → the arguments of Soup.add"""
    return part[:3], part[3]


def indicator(soup, ring):
    """the clear indicator in the bumper: a painted recess, a rubber rim, a ribbed lens"""
    za, zb = (float(NO.seen(np.array([x]), np.array([0.451]), 'z', 1, far=2.7)[0, 2]) - d for x, d in ((0.570, 0.0215), (0.683, 0.0065)))
    O = np.array([0.6265, 0.45125, 0.5 * (za + zb)])
    e1 = unit(np.array([0.113, 0.0, zb - za]))
    n = unit(np.cross(e1, (0.0, 1.0, 0.0)))
    k = 1 / e1[0]
    hw, hh = 0.0565 * k, 0.03625
    place = lambda u, v, h: O + np.asarray(u)[..., None] * e1 + np.asarray(v)[..., None] * np.array([0, 1.0, 0]) + np.asarray(h)[..., None] * n

    def inner(Q):
        u, v = (Q[:, 0] - 0.62125) / 0.0703, (Q[:, 1] - 0.44825) / 0.0443
        return place(np.clip(u, -1, 1) * (hw + 0.0045), np.clip(v, -1, 1) * (hh + 0.0045), np.full(len(Q), -0.003))
    w, _ = pk.walls(ring, P.RIM_BLINKER, inner, rows=2, deg=40)
    soup.add('paint', w, both=True, group='front_bumper')
    rim = np.array(sk.rounded([(-hw - 0.0055, -hh - 0.0055), (hw + 0.0055, -hh - 0.0055), (hw + 0.0055, hh + 0.0055), (-hw - 0.0055, hh + 0.0055)], 0.016, 5)[:-1])
    soup.add('rubber_seal', fk.prism(rim, -0.006, 0.0005, place, r=0.0012, seg=2), both=True, group='front')
    o = np.array(sk.rounded([(-hw, -hh), (hw, -hh), (hw, hh), (-hw, hh)], 0.012, 5)[:-1])
    lens(soup, 'lens_front', o, place, 0.0045, 0.0030, both=True)


def lens(soup, mat, o, place, top, r, both=False, bulge=0.0, group='lamps', node='body'):
    """a lens block over a flat outline: rolled rim, slightly domed face, its picture over the outline's box"""
    p, n, t = fk.prism(o, -0.004, top, place, r=r, seg=3)
    lo, hi = o.min(0), o.max(0)
    a = place(np.zeros(1), np.zeros(1), np.zeros(1))[0]
    e1 = unit(place(np.full(1, 1e-3), np.zeros(1), np.zeros(1))[0] - a)
    e2 = unit(place(np.zeros(1), np.full(1, 1e-3), np.zeros(1))[0] - a)
    uv = np.stack([((p - a) @ e1 - lo[0]) / (hi - lo)[0], ((p - a) @ e2 - lo[1]) / (hi - lo)[1]], 1)
    soup.add(mat, (p, n, t), uv=np.clip(uv, 0, 1), both=both, group=group, node=node)


def front_lip(soup, L):
    """the painted lip with a slot either side, the carbon blade under it"""
    b = P.front_lip(L)
    soup.add('paint', b, both=True, group='front_bumper')
    zl = lambda x: LI.seen(np.asarray(x, float), np.full(np.shape(x), 0.195), 'z', 1, far=2.7)[..., 2]
    xs = np.linspace(0.38, 0.72, 60)
    zz = zl(xs)

    def deep(Q):
        x = 0.462 + (Q[:, 0] - 0.395) * 0.755
        return np.stack([x, 0.1795 + (Q[:, 1] - 0.172) * 0.70, np.interp(x, xs, zz) - 0.060], 1)
    w, far = pk.walls(b.rings[1], P.RIM_SLOT, deep, rows=3, deg=40)
    soup.add('paint', w, both=True, group='front_bumper')
    soup.add('satin_black', fk.tiled(0.455, 0.690, 0.176, 0.212, (0.06, 0.05), lambda u, v: np.stack([u, v, np.interp(u, xs, zz) - 0.058], 1), (0, 0, 1))[:3], both=True, group='front')
    z = float(np.interp(0.556, xs, zz))
    box(soup, 'paint', (0.556, 0.1925, z - 0.034), (0.007, 0.044, 0.052), 0.002, both=True, group='front_bumper')
    # the blade: along the lip's lower edge round to the arch, its ends rising
    low = L['lip_low']
    C = fk.full(np.vstack([low, low[-1:]]))[:-1] if False else np.vstack([sk.mirrored(low[1:])[::-1], low])
    C = sk.resample(C, 0.03)
    t = unit(np.gradient(C[:, [0, 2]], axis=0))
    out = np.stack([t[:, 1], -t[:, 0]], 1)
    out *= np.sign((out * C[:, [0, 2]]).sum(1))[:, None]
    ax = np.abs(C[:, 0])
    reach = 0.028 - 0.014 * ramp(0.70, 0.85, ax)
    y = 0.1330 + 0.018 * ramp(0.775, 0.85, ax)
    S = []
    for q in ((-0.060, 0.0050), (0.0, 0.0050), (0.0, 0.0085), (0.012, 0.0085), (None, 0.0045), (None, -0.0010), (0.0, -0.0050), (-0.060, -0.0050)):
        d = reach if q[0] is None else np.where(q[0] > 0, q[0] / 0.028 * reach, q[0])
        S.append(np.stack([C[:, 0] + out[:, 0] * d, y + q[1], C[:, 2] + out[:, 1] * d], 1))
    S = np.stack(S, 1)
    soup.add('carbon_cloth', fk.facing(pk.loft(S, closed=True, caps=(True, True), deg=30), (0, 0, 1)), group='front')
    g = lambda x0: next(i for i in range(len(C)) if C[i, 0] >= x0)
    for x0 in (-0.60, -0.36, -0.12, 0.12, 0.36, 0.60):
        i = g(x0)
        c = np.array([C[i, 0] + out[i, 0] * 0.009, y[i] + 0.0085, C[i, 2] + out[i, 1] * 0.009])
        soup.add('bolt', fk.turn([(0.0085, 0.0), (0.0075, 0.0022), (0.0045, 0.0036), (0.0, 0.0040)], c, (0, 1, 0), 16, up=(0, 0, 1), sx=1.9)[:3], group='front')


# ---------------------------------------------------------------------------------------------------- headlamps

COVER = Edge(gap=0.0024, r=0.0016, depth=0.0, lip=0.0, seg=2, seam=False)
LAMP_CHART = sk.Globe((0.30, 0.56, 1.50), 1, 0.8)
# (x, y, z of the rim's plane, radius of the bowl, outer radius of its frosted ring)
BOWL_1, BOWL_2 = (0.4790, 0.6290, 2.0700, 0.0480, 0.0605), (0.6310, 0.6400, 1.9680, 0.0490, 0.0615)
CLEARANCE = (0.7130, 0.6330, 1.9150, 0.0265)


def headlamp(soup, L):
    add = lambda mat, part, uv=None, **k: soup.add(mat, part[:3] if isinstance(part, tuple) else part, uv=part[3] if uv is None and isinstance(part, tuple) and len(part) > 3 else uv,
                                                   both=True, group=k.get('group', 'lamps'))
    loop = sk.chain((L['lamp_top'], COVER), (L['lamp_in'], COVER), (L['lamp_low'], COVER), (L['lamp_side'], COVER))
    cover = pk.panel(SH, LAMP_CHART, loop, h=0.05, tol=0.0002, bend=1.6, turn=20)
    add('lamp_cover', fk.lifted(cover, SH, -0.0010), group='lamp_cover')
    C = fk.closed(loop)
    outer = fk.inset(SH, C, 0.0030)
    wide = lambda Q: 0.0095 + 0.0100 * ramp(0.745, 0.790, Q[:, 0]) + 0.0025 * ramp(0.655, 0.690, Q[:, 1])
    inner = fk.inset(SH, C, wide)
    add('lamp_frit', fk.band(SH, LAMP_CHART, outer, inner, -0.0036))
    # the housing: black, some 33 mm behind the cover, rising to its rim
    poly = sk.Poly(sk.resample(np.vstack([C, C[:1]]), 0.007)[:-1, :2])
    HB = sk.Body(lambda x, y, z: SH.f(x, y, z) + 0.0036 + 0.0300 * ramp(0.008, 0.026, -poly.sd(x, y, 0.06)))
    top = lambda x: np.interp(x, [p[0] for p in R.LAMP_TOP[::-1]], [p[1] for p in R.LAMP_TOP[::-1]]) - 0.0150
    low = lambda x: np.interp(x, [p[0] for p in R.LAMP_LOWER], [p[1] for p in R.LAMP_LOWER]) + 0.0135

    def eye(c, r):
        a = np.arange(72) * 2 * math.pi / 72
        x, y = c[0] + r * np.cos(a), c[1] + r * np.sin(a)
        y = np.clip(y, low(x), top(x))
        Q = np.stack([x, y], 1)
        keep = np.linalg.norm(Q - np.roll(Q, 1, 0), axis=1) > 5e-4
        Q = Q[keep]
        return HB.seen(Q[:, 0], Q[:, 1], 'z', 1, far=2.4)
    e = [Edge(gap=0.0, r=0.0012, depth=0.0, lip=0.0, seg=1, seam=False) for _ in range(3)]
    holes = [fk.loop_of(eye(BOWL_1, BOWL_1[3] + 0.0010), e[0]), fk.loop_of(eye(BOWL_2, BOWL_2[3] + 0.0010), e[1]), fk.loop_of(eye(CLEARANCE, CLEARANCE[3] + 0.0016), e[2])]
    hs = pk.panel(HB, LAMP_CHART, fk.loop_of(fk.inset(SH, C, lambda Q: wide(Q) - 0.0012), HOLE), holes, h=0.05, tol=0.0005, bend=4.0, turn=26)
    add('lamp_black', hs)
    for ring, edge, z in zip(hs.rings[1:], e, (BOWL_1[2], BOWL_2[2], CLEARANCE[2] - 0.006)):
        w, _ = pk.walls(ring, edge, lambda Q: np.stack([Q[:, 0], Q[:, 1], np.minimum(Q[:, 2], z)], 1), rows=1)
        add('lamp_black', w)
    X = (0.0, 0.0, 1.0)
    for i, (x, y, z, r, Ro) in enumerate((BOWL_1, BOWL_2)):
        c = (x, y, z)
        q = fk.turn([(Ro, -0.050), (Ro, -0.0012), (Ro - 0.0012, 0.0), (r + 0.0012, 0.0), (r, -0.0012), (r, -0.0040)], c, X, 72, deg=40)
        q[0][:, 1] = np.clip(q[0][:, 1], low(q[0][:, 0]) - 0.0060, top(q[0][:, 0]) + 0.0060)
        add('lamp_silver', q)
        rr = np.array([1.0, 0.86, 0.68, 0.48, 0.26, 0.12])
        prof = [(r * q, -0.0040 - 0.046 * (1 - q * q)) for q in rr]
        n = (14, 18)[i]
        add('lamp_chrome', fk.facets(prof[:3], c, X, n, phase=0.2))
        add('headlight', fk.facets(prof[2:], c, X, n, phase=0.2))
        add('lamp_chrome', fk.turn([(r * 0.13, -0.0500), (0.0062, -0.0420), (0.0058, -0.0300), (0.0092, -0.0285), (0.0092, -0.0205), (0.0066, -0.0165), (0.0, -0.0150)], c, X, 20, deg=35))
        if i == 0:
            # the upright fin between the bowl's small and large mirror
            q = math.sqrt(max(r * r - 0.011 ** 2, 0)) * 0.96
            f = [(x - 0.011, y - q, z - 0.006), (x - 0.011, y + q, z - 0.006), (x - 0.011, y + 0.018, z - 0.040), (x - 0.011, y - 0.018, z - 0.040)]
            add('lamp_silver', pk.slab(f, (-0.0016, 0.0, 0.0), 0.0))
        else:
            # the flat shelf under the xenon bowl
            h = 0.0345
            q = math.sqrt(r * r - h * h)
            a = np.linspace(-math.pi / 2 - math.asin(q / r), -math.pi / 2 + math.asin(q / r), 14)
            seg = np.stack([x + r * np.cos(a), y + r * np.sin(a), np.full(14, z - 0.0035)], 1)
            add('lamp_silver', pk.polygon(seg, X))
            add('lamp_silver', fk.facing(pk.polygon(np.array([(x - q, y - h, z - 0.0035), (x + q, y - h, z - 0.0035), (x + q * 0.8, y - h, z - 0.032), (x - q * 0.8, y - h, z - 0.032)])), (0, 1, 0)))
    under = np.vstack([L['lamp_in'], L['lamp_low'][1:]])
    a = SH.normal(under)
    nb = NO.normal(pk.snap(NO, under))
    s1 = fk.inward(SH, C)
    up = np.array([s1[int(np.argmin(np.linalg.norm(C - u, axis=1)))] for u in under])
    strip = np.array([under + up * 0.0060 - a * 0.0040, under + up * 0.0015 - a * 0.0060, pk.snap(NO, under) - up * 0.0045 - nb * 0.0105, pk.snap(NO, under) - up * 0.0100 - nb * 0.0125])
    add('rubber_seal', fk.facing(pk.loft(strip, False, deg=60), a.mean(0)))
    # the clearance lamp: a stippled dome in a cup, the frosted crescent outside it
    c, ax = np.array(CLEARANCE[:3]), unit(np.array([0.30, 0.0, 1.0]))
    p, n, t, uv = fk.polar_plate(c, ax, CLEARANCE[3], bulge=0.0115, rings=5, n=36)
    add('lens_stipple', (p, n, t, uv))
    a2 = unit(np.array([0.46, 0.0, 0.90]))
    add('lamp_silver', fk.turn([(0.0530, -0.022), (0.0530, -0.0012), (0.0518, 0.0), (0.0432, 0.0), (0.0420, -0.0012), (0.0420, -0.022)], c + np.array([-0.0070, 0.0, 0.0080]), a2, 26, arc=(math.radians(-64), math.radians(66)), deg=40))


# ---------------------------------------------------------------------------------------------------- the tail

LAMP_OUT, LAMP_IN = (0.648, 0.834, 0.0950), (0.456, 0.813, 0.0755)


def tail_lamps(soup, L):
    """the lamp panel with its two round lamps a side"""
    fr = [fk.disc(SH, SH.seen(np.array([x]), np.array([y]), 'z', -1, far=2.7)[0], r + 0.0010, 84) for x, y, r in (LAMP_OUT, LAMP_IN)]
    panel = P.lamp_panel(L, [fk.loop_of(f[0], LAMP_HOLE) for f in fr])
    soup.add('paint', panel, both=True, group='lamp_panel')
    for k, (x, y, r) in enumerate((LAMP_OUT, LAMP_IN)):
        f = fr[k]
        n = 56 if k == 0 else 48
        put = lambda mat, part, group='lamps': soup.add(mat, part[:3], uv=part[3] if len(part) > 3 else None, both=True, group=group)
        put('rubber_seal', fk.draped(SH, f, [(r + 0.0012, -0.0060), (r + 0.0006, 0.0004), (r - 0.0012, 0.0014), (r - 0.0034, 0.0008), (r - 0.0040, -0.0030)], n, 60))
        put('lamp_cover', fk.draped(SH, f, [(r - 0.0036, -0.0010), (r - 0.0042, 0.0012), (r - 0.0062, 0.0024), (r * 0.80, 0.0042), (r * 0.55, 0.0056), (r * 0.28, 0.0063), (0.0, 0.0065)], n, 60), 'lamp_cover')
        # the ring: a shallow dish of prisms (drawn), a bright lip, the well in the middle
        q = 0.490 if k == 0 else 0.530
        a, b = r - 0.0044, r * (q + 0.040)
        g = np.array([a, a - 0.12 * (a - b), a - 0.45 * (a - b), a - 0.8 * (a - b), b])
        put('taillight', fk.draped(SH, f, [(v, -0.0042 - 0.0050 * ((a - v) / (a - b)) ** 0.8) for v in g], n, 40, vs=0.02 + 0.45 * (a - g) / (a - b)))
        put('taillight', fk.draped(SH, f, [(b, -0.0092), (b - 0.0010, -0.0078), (r * q + 0.0006, -0.0078), (r * q - 0.0006, -0.0092), (r * q - 0.0026, -0.0240)], n, 40, vs=[0.50, 0.53, 0.53, 0.50, 0.30]))
        c = r * q - 0.0026
        dome = [(c * math.cos(t), -0.0240 + 0.0120 * math.sin(t)) for t in np.linspace(0, math.pi / 2, 7)]
        put('taillight' if k == 0 else 'lens_turn', fk.draped(SH, f, dome, n // 2, 80, vs=np.linspace(0.57, 0.97, 7) if k == 0 else np.linspace(0.02, 0.98, 7)))


def rear_bumper(soup, L):
    """the bumper with the plate's recess, the two lamps in it and the back panel behind its lower opening"""
    b = P.rear_bumper(L)
    soup.add('paint', b, both=True, group='rear_bumper')
    zb = lambda x: R.RB_PLAN(np.abs(x)) + 0.0470

    def deep(Q):
        x = Q[:, 0]
        return np.stack([x * (1 - 0.020 * ramp(0.40, 0.60, x)), Q[:, 1] - 0.004 * ramp(0.56, 0.578, Q[:, 1]), zb(x)], 1)
    w, _ = pk.walls(b.rings[0], P.STERN_RIM, deep, rows=3, deg=45)
    soup.add('paint', w, both=True, group='rear_bumper')
    # the panel behind: hemmed along its foot, cut out round the tail pipe
    BP = sk.Body(lambda x, y, z: zb(x) - z)
    foot = [(-0.628, 0.590), (-0.628, 0.3250), (0.262, 0.3250), (0.2760, 0.3800), (0.300, 0.4080), (0.330, 0.4180), (0.460, 0.4180), (0.492, 0.4080), (0.512, 0.3800), (0.524, 0.3250),
            (0.628, 0.3250), (0.628, 0.590)]
    o = np.array(sk.rounded(foot, [0, 0, 0.004, 0.012, 0.03, 0.03, 0.03, 0.03, 0.012, 0.004, 0, 0], 4)[:-1])
    o = sk.resample(np.vstack([o, o[:1]]), 0.006)[:-1]
    hem = Edge(gap=0.0, r=0.0030, depth=0.014, lip=0.0, seg=2, seam=False, to=(0, 0, 1))
    soup.add('paint', fk.arrays(pk.panel(BP, sk.Flat('z', -1), fk.loop_of(np.stack([o[:, 0], o[:, 1], zb(o[:, 0])], 1), hem), h=0.12, tol=0.0006, bend=3.0, turn=25)), group='rear_bumper')
    for s in (1, -1):
        x = 0.2425 * s
        z0, z1 = float(zb(0.2425)) + 0.002, float(R.RB_Z(np.array(0.2425), np.array(0.330))) + 0.002
        o = np.array([(z0, 0.4320), (z0, 0.3220), (z1 + 0.006, 0.3220), (z1, 0.3300), (z1 + 0.004, 0.3560), (z1 + 0.024, 0.4000)])
        soup.add('paint', fk.prism(o, -0.0085, 0.0085, lambda u, v, h: np.stack([x + h, v, u], -1), r=0.0025, seg=2), group='rear_bumper')
        soup.add('paint', fk.prism(o, 0.0085, -0.0085, lambda u, v, h: np.stack([x + h, v, u], -1), r=0.0025, seg=2), group='rear_bumper')
    # reversing lamp on the left, fog lamp on the right, each a block of glass in a black frame
    for s, mat in ((1, 'lens_clear'), (-1, 'lens_red')):
        xs = np.array([0.205, 0.325])
        z = R.RB_Z(xs, np.full(2, 0.540)) + np.array([0.0100, 0.0070])
        O = np.array([0.265 * s, 0.5400, z.mean()])
        e1 = unit(np.array([-s * (xs[1] - xs[0]), 0.0, -(z[1] - z[0])])) * (1 if s > 0 else -1)
        e1 = unit(np.array([(xs[1] - xs[0]) * s, 0.0, z[1] - z[0]]))
        n = np.array([-e1[2] * s, 0.0, -abs(e1[0])]); n = unit(n - e1 * (n @ e1))
        place = lambda u, v, h, O=O, e1=e1, n=n: O + np.asarray(u)[..., None] * e1 + np.asarray(v)[..., None] * np.array([0, 1.0, 0]) + np.asarray(h)[..., None] * n
        o = lambda a, c, rr: np.array(sk.rounded([(-a, -c), (a, -c), (a, c), (-a, c)], rr, 4)[:-1])
        soup.add('rubber_seal', fk.prism(o(0.0660, 0.0385, 0.011), -0.020, 0.0010, place, r=0.0015, seg=2), group='rear')
        lens(soup, mat, o(0.0600, 0.0330, 0.008), place, 0.0052, 0.0030)


def boot(soup, L):
    b = P.boot(L)
    soup.add('paint', b, both=True, group='boot')
    # the high stop lamp: a dark red block in a black frame, flush with the lid
    c = SH.seen(np.array([0.0]), np.array([0.951]), 'z', -1, far=2.7)[0]
    n = SH.normal(c[None])[0]
    up = unit(np.cross(n, (-1.0, 0, 0)))
    up = up if up[1] > 0 else -up
    place = lambda u, v, h: c + np.asarray(u)[..., None] * np.array([1.0, 0, 0]) + np.asarray(v)[..., None] * up + np.asarray(h)[..., None] * n
    o = lambda a, d, rr: np.array(sk.rounded([(-a, -d), (a, -d), (a, d), (-a, d)], rr, 4)[:-1])
    soup.add('rubber_seal', fk.prism(o(0.0862, 0.0134, 0.0072), -0.012, -0.0022, place, r=0.001, seg=1), group='rear')
    lens(soup, 'lens_red', o(0.0815, 0.0100, 0.0048), place, 0.0002, 0.0018)
    # badge and lock on the car's right
    on = lambda x0, y0: (lambda u, v, h: (lambda q: q + SH.normal(q) * np.asarray(h)[..., None])(SH.seen(x0 - np.asarray(u, float), y0 + np.asarray(v, float), 'z', -1, far=2.7)))
    gtr(soup, on(-0.2755, 0.7640), 1.18)
    c = SH.seen(np.array([-0.2555]), np.array([0.8368]), 'z', -1, far=2.7)[0]
    n = SH.normal(c[None])[0]
    soup.add('chrome', fk.turn([(0.0170, -0.001), (0.0168, 0.0022), (0.0150, 0.0034), (0.0118, 0.0030), (0.0108, 0.0012)], c, n, 28, deg=35)[:3], group='rear')
    soup.add('c_metal', fk.turn([(0.0108, 0.0012), (0.0100, 0.0022), (0.0, 0.0024)], c, n, 24, deg=35)[:3], group='rear')
    box(soup, 'satin_black', c + n * 0.0024, (0.0018, 0.0095, 0.0010), 0.0002, group='rear')


# ---------------------------------------------------------------------------------------------------- glass

def pane(soup, body, chart, line, frit, rim=0.004, name='glass', low=0.0016, moulding=0.0085, thick=0.0045, **k):
    """
    A fixed pane in the closed line of its opening: the glass `low` under the body's surface, its black border (`frit`:
    a width or a function of the points) on the inner side, the rubber moulding between glass and body.
    """
    out = fk.inset(body, line, rim)
    p = pk.panel(body, chart, fk.loop_of(out, PANE), **{**dict(h=0.11, tol=0.0004, bend=2.0, turn=22), **k})
    soup.add('glass', fk.lifted(p, body, -low), group=name)
    a = fk.inset(body, line, rim + 0.001)
    b = fk.inset(body, line, (lambda Q: frit(Q) + rim) if callable(frit) else frit + rim)
    soup.add('frit', fk.band(body, chart, a, b, -low - thick), group='seals')
    if moulding:
        m = fk.inset(body, line, moulding / 2 - 0.0005)
        soup.add('rubber_seal', fk.bead(body, m, moulding, 0.0012, sink=0.004), group='seals')


def screens(soup, L):
    """windscreen and rear window"""
    foot = P.front_line([(0.7120, 0.9150), (0.6900, 0.8990), (0.6400, 0.8930), (0.30, 0.8900), (0.0, 0.8900)], HO)
    H = np.vstack([L['screen'][:-1], foot])
    H[0, 0] = H[-1, 0] = 0.0
    side = lambda Q: 0.026 + 0.022 * ramp(1.215, 1.250, Q[:, 1]) + 0.080 * ramp(0.960, 0.925, Q[:, 1])
    pane(soup, HO, sk.Flat('y'), fk.full(H), side, name='glass')
    H = L['rear_glass'].copy()
    H[0, 0] = H[-1, 0] = 0.0
    pane(soup, SH, sk.Flat('y'), fk.full(H), lambda Q: 0.030 + 0.030 * ramp(1.075, 1.035, Q[:, 1]), name='glass')
    # the cowl between bonnet and windscreen: black, with a grille either side
    xs = np.linspace(-0.700, 0.700, 41)
    br = L['bonnet_rear']
    zf = np.interp(np.abs(xs), br[:, 0], br[:, 2]) + 0.030
    yf = np.interp(np.abs(xs), br[:, 0], br[:, 1]) - 0.0165
    back = HO.seen(xs, yf - 0.002, 'z', 1, far=1.4)
    rows = [np.stack([xs, yf - 0.004, zf], 1), np.stack([xs, yf - 0.0005, zf - 0.030], 1), np.stack([xs, yf - 0.012, zf - 0.042], 1),
            np.stack([xs, yf - 0.011, back[:, 2] + 0.016], 1), np.stack([xs, yf + 0.003, back[:, 2] + 0.0075], 1), np.stack([xs, yf + 0.004, back[:, 2] - 0.004], 1)]
    soup.add('trim_plastic', fk.facing(pk.loft(np.array(rows), closed=False, deg=30), (0, 1, 0)), group='seals')


# the side windows (z, y): what the seals leave free (r36)
DOOR_GLASS = [(-0.5050, 0.9000), (-0.4960, 0.9700), (-0.4650, 1.1000), (-0.4250, 1.2300), (-0.4060, 1.2400), (-0.3000, 1.2420), (-0.1000, 1.2360), (0.0000, 1.2220), (0.1000, 1.1910),
              (0.2000, 1.1480), (0.3000, 1.0950), (0.4000, 1.0330), (0.5000, 0.9640), (0.5700, 0.9100), (0.5760, 0.8800)]
QUARTER_GLASS = [(-0.5830, 0.9410), (-0.5700, 0.9880), (-0.5250, 1.1450), (-0.4960, 1.2350), (-0.5100, 1.2420), (-0.6000, 1.2360), (-0.6800, 1.2210), (-0.7550, 1.1880), (-0.8400, 1.1300),
                 (-0.9200, 1.0700), (-0.9800, 1.0180), (-1.0150, 0.9820), (-1.0200, 0.9690), (-1.0080, 0.9620), (-0.8000, 0.9510)]
PILLAR = [(-0.5900, 0.9250), (-0.5060, 0.9250), (-0.4660, 1.0900), (-0.4240, 1.2440), (-0.4930, 1.2470), (-0.5260, 1.1500)]


def side_glass(soup, L):
    """door glass and quarter window in one black surround, the pillar's cover between them"""
    inn = fk.sunk(HO, 0.0055)
    line = lambda pts, body, r=None: body.seen(*np.array(sk.resample(np.vstack([pts, pts[:1]]) if r is None else np.array(sk.rounded(pts, r, 5)), 0.004)[:-1]).T, 'x', 1, far=1.3)
    put = lambda mat, part, group='seals': soup.add(mat, fk.arrays(part), both=True, group=group)
    X = sk.Flat('x')
    dg = line([(-0.5050, 0.9000)] + [p for p in DOOR_GLASS[1:]], inn)
    qg = line(QUARTER_GLASS, inn)
    for g in (dg, qg):
        put('glass', pk.panel(inn, X, fk.loop_of(g, PANE), h=0.12, tol=0.0004, bend=2.0, turn=22), 'glass')
    # the surround: from the body's opening in to the glass, a rounded rubber
    W = fk.closed([(L['window'], None)]) if False else L['window']
    zz = np.linspace(-1.045, 0.615, 160)
    belt = P.side_line(np.stack([zz, np.where(zz > -0.560, R.BELT_Y(zz) - 0.012, R.BELT_Y(zz) + 0.0045)], 1), SH, smooth=False)
    outline = np.vstack([W, belt[1:-1]])
    outline = pk.snap(HO, outline)
    w = 0.0235
    Edge_ = Edge(gap=0.0, r=0.0030, depth=0.006, lip=0.0, seg=2, seam=False)
    grow = lambda g, d: pk.snap(HO, fk.inset(inn, g, d) if d > 0 else g)
    p = pk.panel(HO, X, fk.loop_of(outline, HOLE), [fk.loop_of(pk.snap(HO, dg_), Edge_) for dg_ in (dg_in(dg, inn), dg_in(qg, inn))], h=0.09, tol=0.0004, bend=4.0, turn=26)
    put('satin_black', fk.lifted(p, HO, -0.0014))
    # a raised bead along the drip rail and the pillar's cover
    top = W[(W[:, 1] > 0.985)]
    put('rubber_seal', fk.bead(HO, pk.snap(HO, fk_shift(top, HO, 0.0050)), 0.0085, 0.0022, closed=False, sink=0.002))
    pil = line(PILLAR, HO, 0.006)
    put('lamp_black', fk.plaque(HO, X, pil, 0.0016, 0.0014, h=0.10, bend=4.0))
    # the belt moulding along the door's upper edge
    zz = np.linspace(-0.578, 0.600, 60)
    m = P.side_line(np.stack([zz, R.BELT_Y(zz) + 0.0100], 1), HO, smooth=False)
    put('rubber_seal', fk.bead(HO, m, 0.0230, 0.0052, closed=False, sink=0.006, deg=60))


def dg_in(g, body):
    """the opening a pane shows through: its outline drawn in by 5 mm"""
    return fk.inset(body, g, 0.005)


def fk_shift(line, body, w):
    """an open line on a body moved down (to the inside of a window) by w in the surface"""
    t = unit(np.gradient(line, axis=0))
    s = unit(np.cross(body.normal(line), t))
    s = np.where((s @ np.array([0, -1.0, 0]) >= 0)[:, None], s, -s)
    return line + s * w


# ---------------------------------------------------------------------------------------------------- the sides' small parts

def door(soup, L):
    """the door with its handle: a pocket pressed into the skin, over it the raised plate with lock and flap (r36)"""
    on_ = lambda z, y, h: (lambda q: q + SH.normal(q) * np.asarray(h)[..., None])(SH.seen(np.asarray(z, float), np.asarray(y, float), 'x', 1, far=1.3))
    X = sk.Flat('x')
    a = np.linspace(math.pi, 2 * math.pi, 26)
    o = np.stack([-0.4110 + 0.0760 * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** 0.75, 0.7965 + 0.0445 * np.sin(a) ** 1], 1)
    o = np.vstack([o, [(-0.340, 0.8060), (-0.482, 0.8060)]])
    ln = on_(o[:, 0], o[:, 1], np.zeros(len(o)))
    e = Edge(gap=0.0, r=0.0045, depth=0.0, lip=0.0, seg=3, seam=False)
    d = P.door(L, [fk.loop_of(ln, e)])
    soup.add('paint', d, both=True, group='door')
    mid = np.array([-0.4110, 0.7930])

    def dish(k, h):
        def f(Q):
            z, y = mid[0] + (Q[:, 2] - mid[0]) * k, mid[1] + (Q[:, 1] - mid[1]) * k
            return on_(z, y, np.full(len(Q), -h))
        return f
    r = d.rings[1]
    q0 = r['P']
    rows = [q0] + [dish(k, h)(q0) for k, h in ((0.93, 0.0095), (0.82, 0.0140), (0.62, 0.0175), (0.30, 0.0195))]
    soup.add('paint', fk.facing(pk.loft(np.array(rows), True, deg=60), (1, 0, 0)), both=True, group='door')
    soup.add('paint', fk.facing(pk.polygon(rows[-1]), (1, 0, 0)), both=True, group='door')
    # the plate, its black foot, the flap's joints, the lock
    plate = [(-0.5315, 0.7930), (-0.5290, 0.7905), (-0.2990, 0.7905), (-0.2950, 0.7960), (-0.2950, 0.8080), (-0.2990, 0.8160), (-0.3600, 0.8290), (-0.4300, 0.8365), (-0.5200, 0.8395), (-0.5315, 0.8330)]
    pl = SH.seen(*np.array(sk.resample(np.array(sk.rounded(plate, [0.004, 0.004, 0.004, 0.004, 0.004, 0.006, 0.05, 0.05, 0.010, 0.010], 4)), 0.003)[:-1]).T, 'x', 1, far=1.3)
    soup.add('satin_black', fk.plaque(SH, X, fk.inset(SH, pl, -0.0020), 0.0024, 0.0008, bend=4.0), both=True, group='seals')
    soup.add('paint', fk.plaque(SH, X, pl, 0.0135, 0.0040, depth=0.0100, seg=3, bend=2.5), both=True, group='door')
    zz, yy = np.linspace(-0.4740, -0.3580, 14), 0.7895
    soup.add('satin_black', fk.facing(pk.loft(np.array([on_(zz, np.full(14, yy + v), np.full(14, h)) for v, h in ((0.0004, 0.0100), (-0.0006, 0.0040), (0.0020, -0.0030), (0.0120, -0.0060))]), False, deg=60), (0.4, -1, 0)), both=True, group='seals')
    for z in (-0.4760, -0.3560):
        y = np.linspace(0.7915, 0.8340 if z < -0.4 else 0.8270, 6)
        q = on_(np.full(6, z), y, np.full(6, 0.0134))
        soup.add('satin_black', fk.bead(SH, q, 0.0020, 0.0004, closed=False, sink=0.0004, seg=1, thin_=False), both=True, group='seals')
    q = on_(np.linspace(-0.476, -0.356, 9), np.interp(np.linspace(-0.476, -0.356, 9), (-0.476, -0.356), (0.8330, 0.8262)), np.full(9, 0.0128))
    soup.add('satin_black', fk.bead(SH, q, 0.0020, 0.0006, closed=False, sink=0.0004, seg=1, thin_=False), both=True, group='seals')
    c = on_(np.array([-0.5070]), np.array([0.8155]), np.array([0.0135]))[0]
    n = SH.normal(c[None])[0]
    soup.add('satin_black', fk.turn([(0.0140, -0.0005), (0.0138, 0.0006), (0.0124, 0.0006)], c, n, 24, deg=35)[:3], both=True, group='seals')
    soup.add('chrome', fk.turn([(0.0125, -0.002), (0.0123, 0.0012), (0.0105, 0.0020), (0.0085, 0.0010), (0.0, 0.0012)], c, n, 24, deg=35)[:3], both=True, group='door')
    box(soup, 'satin_black', c + n * 0.0013, (0.0008, 0.0085, 0.0014), 0.0002, both=True, group='seals')


def fuel_door(soup, L):
    """on the car's right only: the side panel there has the lid cut out"""
    o = np.array(sk.rounded([(-1.7350, 0.7120), (-1.5450, 0.7120), (-1.5450, 0.8720), (-1.7350, 0.8720)], 0.025, 7)[:-1])
    line = P.side_line(np.vstack([o, o[:1]]), SH, smooth=False)
    soup.add('paint', P.side_panel(L), group='side_panel')
    soup.add('paint', P.side_panel(L, [[(line, P.GAP)]]), mirror=True, group='side_panel')
    lid = pk.panel(SH, P.SIDE_CHART, [(line, P.GAP)])
    soup.add('paint', lid, mirror=True, group='side_panel')


def repeater(soup, L):
    c = SH.seen(np.array([0.8390]), np.array([0.6850]), 'x', 1, far=1.3)[0]
    a = np.arange(40) * 2 * math.pi / 40
    q = 3.2
    o = np.stack([0.8390 + 0.0320 * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** (2 / q), 0.6850 + 0.0155 * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** (2 / q)], 1)
    ln = SH.seen(o[:, 0], o[:, 1], 'x', 1, far=1.3)
    soup.add('rubber_seal', fk.plaque(SH, sk.Flat('x'), fk.inset(SH, ln, -0.0016), 0.0012, 0.0008, bend=5), both=True, group='seals')
    p = fk.plaque(SH, sk.Flat('x'), ln, 0.0075, 0.0048, seg=4, bend=4)
    uv = np.stack([(p[0][:, 2] - 0.807) / 0.064, (p[0][:, 1] - 0.6695) / 0.031], 1)
    soup.add('lens_side', p, uv=np.clip(uv, 0, 1), both=True, group='lamps')


# ---------------------------------------------------------------------------------------------------- bonnet: duct, nozzles

DUCT = [(0.3510, 1.5510), (0.3300, 1.4800), (0.3130, 1.4280), (0.2990, 1.3900), (0.3020, 1.3840), (0.3990, 1.3840), (0.4020, 1.3900), (0.3880, 1.4280), (0.3710, 1.4800)]


def bonnet(soup, L):
    o = np.array(sk.rounded(DUCT, [0.004, 0.05, 0.03, 0.003, 0.003, 0.003, 0.003, 0.03, 0.05], 5)[:-1])
    ln = P.top_line(np.vstack([o, o[:1]]), BO, smooth=False)[:-1]
    e = Edge(gap=0.0, r=0.0020, depth=0.0, lip=0.0, seg=2, seam=False)
    b = P.bonnet(L, [fk.loop_of(ln, e)])
    soup.add('paint', b, group='bonnet')
    soup.add('paint', P.bonnet(L), mirror=True, group='bonnet')
    down = lambda Q: np.stack([Q[:, 0], Q[:, 1] - 0.0015 - 0.0340 * ramp(1.545, 1.384, Q[:, 2]) ** 1.2, np.minimum(Q[:, 2], 1.5495)], 1)
    w, far = pk.walls(b.rings[1], e, down, rows=2, deg=40)
    soup.add('satin_black', w, group='front')
    soup.add('satin_black', fk.facing(pk.polygon(far), (0, 1, 0)), group='front')
    soup.add('satin_black', fk.band(BO, sk.Flat('y'), fk.inset(BO, ln, -0.0100), fk.inset(BO, ln, 0.0005), 0.0010), group='front')
    for s in (1, -1):
        c = BO.seen(np.array([0.2760]), np.array([1.0650]), 'y', 1, far=1.6)[0]
        n = BO.normal(c[None])[0]
        c[0] *= s; n[0] *= s
        soup.add('paint', fk.turn([(0.0100, -0.001), (0.0098, 0.0028), (0.0080, 0.0058), (0.0040, 0.0074), (0.0, 0.0078)], c, n, 24, up=(0, 0, 1), deg=70, sx=1.0, sy=1.45)[:3], group='bonnet')
        box(soup, 'satin_black', c + np.array([0, 0.0050, -0.0110]), (0.0060, 0.0024, 0.0030), 0.0006, group='front')


# ---------------------------------------------------------------------------------------------------- mirrors

def _mirror_body():
    """the housing: deep at its foot, blunt at its outer end, its crown falling to the foot, flat behind (r12 from the front, r36 from the side)"""
    top = sk.Curve((0.700, 0.9550), (0.760, 0.9850), (0.800, 1.0080), (0.840, 1.0250), (0.880, 1.0330), (0.920, 1.0340), (0.960, 1.0270), (1.010, 1.0120))
    bot = sk.Curve((0.700, 0.9180), (0.760, 0.9110), (0.800, 0.9070), (0.840, 0.9040), (0.880, 0.9030), (0.920, 0.9040), (0.960, 0.9080), (1.010, 0.9160))
    deep = sk.Curve((0.700, 0.128), (0.760, 0.134), (0.800, 0.136), (0.840, 0.134), (0.880, 0.126), (0.920, 0.113), (0.960, 0.095), (1.010, 0.070))
    zr = lambda x: 0.3720 + 0.10 * (x - 0.86)                              # the glass looks a little outwards

    def f(x, y, z):
        c, b = 0.5 * (top(x) + bot(x)), 0.5 * (top(x) - bot(x))
        u = (x - 0.8820) / 0.1120
        v = (y - c) / np.maximum(b, 0.01)
        w = np.maximum(z - zr(x), 0) / deep(x)
        # the crown slopes to the front, the underside stays level
        v = v + 0.34 * w * w * sk.ramp(-0.6, 1.0, v)
        q = (np.abs(u) ** 4.6 + np.abs(v) ** 3.6 + w ** 2.6 + 1e-9) ** (1 / 3.4)
        # a fold along the lower third
        g = (y - (bot(x) + 0.36 * (top(x) - bot(x)))) / 0.012
        q = q + 0.030 * (0.5 - 0.5 * np.tanh(g)) * sk.ramp(0.10, 0.45, w) * sk.ramp(1.0, 0.75, np.abs(u))
        return sk.smax((q - 1) * 0.060, zr(x) - z, 0.008)
    return sk.Body(f), zr


MIRROR, MIRROR_Z = _mirror_body()


def mirrors(soup, L):
    c = np.array([0.8820, 0.9660, 0.4000])
    # rays from inside: the rim round the glass, a little behind the widest line
    a = np.arange(96) * 2 * math.pi / 96
    D = np.stack([np.cos(a), np.sin(a), np.zeros(96)], 1)
    O = np.stack([np.full(96, c[0]), np.full(96, c[1]), np.full(96, 0.0)], 1)
    line = []
    for d, o in zip(D, O):
        lo, hi = 0.02, 0.16
        for _ in range(34):
            m = (lo + hi) / 2
            p = np.array([o[0] + d[0] * m, o[1] + d[1] * m, 0.0]); p[2] = MIRROR_Z(p[0]) + 0.010
            lo, hi = (m, hi) if MIRROR(p[None])[0] < 0 else (lo, m)
        p = np.array([o[0] + d[0] * lo, o[1] + d[1] * lo, 0.0]); p[2] = MIRROR_Z(p[0]) + 0.010
        line.append(p)
    line = np.array(line)
    G = sk.Globe((0.8820, 0.9660, 0.3920), 1, 0.13)
    front = Edge(gap=0.0, r=0.0008, depth=0.0, lip=0.0, seg=1, seam=False)
    soup.add('paint', fk.arrays(pk.panel(MIRROR, G, fk.loop_of(line, CUT_AS(front)), h=0.035, tol=0.00025, bend=2.4, turn=22, lmin=0.004)), both=True, group='mirror')
    # behind the rim: a narrow painted band, the black frame, the glass
    k = lambda s, dz: np.stack([c[0] + (line[:, 0] - c[0]) * s, c[1] + (line[:, 1] - c[1]) * s, MIRROR_Z(line[:, 0]) + dz], 1)
    rows = np.array([line, k(0.990, 0.0030), k(0.965, 0.0000), k(0.935, 0.0004), k(0.925, 0.0060)])
    soup.add('paint', fk.facing(pk.loft(rows[:4], True, deg=60), (0, 0, -1)), both=True, group='mirror')
    soup.add('satin_black', fk.facing(pk.loft(np.array([k(0.935, 0.0004), k(0.925, 0.0130), k(0.900, 0.0135)]), True, deg=40), (0, 0, -1)), both=True, group='mirror')
    soup.add('mirror_chrome', fk.facing(pk.polygon(k(0.905, 0.0125)), (0, 0, -1)), both=True, group='mirror')
    # the foot: a short neck to the sail in the window's front corner
    S = []
    for t in np.linspace(0, 1, 7):
        x = 0.748 + 0.062 * t
        yc, zc = 0.9180 + 0.004 * t, 0.4700 - 0.030 * t
        hy, hz = 0.0170 + 0.006 * abs(1 - 2 * t) ** 2, 0.0640 - 0.016 * t
        w = np.arange(20) * 2 * math.pi / 20
        S.append(np.stack([np.full(20, x), yc + hy * np.sign(np.sin(w)) * np.abs(np.sin(w)) ** 0.8, zc + hz * np.sign(np.cos(w)) * np.abs(np.cos(w)) ** 0.8], 1))
    S = np.array(S)
    soup.add('paint', out_of(pk.loft(S, True, deg=60)), both=True, group='mirror')
    ring = S[-2] + np.array([0.004, 0, 0])
    soup.add('satin_black', pk.tube(np.vstack([ring, ring[:1]])[:-1] + (ring.mean(0) - ring) * 0.0, 0.0012, 6, closed=True), both=True, group='seals')
    sail = [(0.6150, 0.9070), (0.4060, 1.0240), (0.3960, 1.0180), (0.3890, 0.9040)]
    o = np.array(sk.rounded(sail, [0.004, 0.006, 0.006, 0.006], 4)[:-1])
    ln = HO.seen(o[:, 0], o[:, 1], 'x', 1, far=1.3)
    soup.add('paint', fk.plaque(HO, sk.Flat('x'), ln, 0.0035, 0.0025, bend=3), both=True, group='mirror')


def CUT_AS(e):
    return e


def out_of(part):
    """turned so that it looks away from its middle"""
    P_, N, T = part[:3]
    c = 0.5 * (P_.min(0) + P_.max(0))
    fn = np.cross(P_[T[:, 1]] - P_[T[:, 0]], P_[T[:, 2]] - P_[T[:, 0]])
    return part if pk.dot(fn, P_[T].mean(1) - c).sum() >= 0 else (P_, -N, T[:, ::-1], *part[3:])


# ---------------------------------------------------------------------------------------------------- wipers

def wiper(soup, body, axis, side, a, b, pivot, lift=0.0075, far=2.0, blade=0.0065, group='wipers'):
    """a blade from a to b on a pane (points of the view `axis`), its arm from the pivot (a point in space) to the blade's middle"""
    q = np.linspace(0, 1, 14)
    L_ = np.array(a, float) + (np.array(b, float) - np.array(a, float)) * q[:, None]
    B = body.seen(L_[:, 0], L_[:, 1], axis, side, far=far)
    N = body.normal(B)
    # rubber, spine and the claws' bridge
    soup.add('rubber_seal', pk.sweep(B, N, [(-0.0014, -0.0010), (0.0014, -0.0010), (0.0022, 0.0075), (-0.0022, 0.0075)], deg=40), group=group)
    h = 0.0075 + 0.0075 * np.sin(math.pi * q) ** 0.6
    soup.add('satin_black', pk.sweep(B + N * h[:, None], N, [(-0.0036, -0.0006), (0.0036, -0.0006), (0.0030, 0.0034), (-0.0030, 0.0034)], deg=40), group=group)
    m = B[7] + N[7] * 0.0175
    pv = np.array(pivot, float)
    P_ = np.stack([pv, pv + (m - pv) * 0.16 + N[7] * 0.006, pv + (m - pv) * 0.55 + N[7] * 0.010, m + N[7] * 0.002])
    P_ = sk.through(P_, n=14)
    s = np.interp(np.linspace(0, 1, 14), (0, 0.18, 0.30, 1.0), (1.9, 1.7, 1.0, 0.75))
    soup.add('satin_black', pk.sweep(P_, N[7], [(-0.0055, -0.0024), (0.0055, -0.0024), (0.0046, 0.0026), (-0.0046, 0.0026)], scale=s, deg=40), group=group)
    soup.add('satin_black', fk.turn([(0.0135, -0.012), (0.0130, 0.0060), (0.0095, 0.0095), (0.0, 0.0105)], pv, N[7], 18, deg=40)[:3], group=group)


def wipers(soup, L):
    br = L['bonnet_rear']
    y = lambda x: float(np.interp(abs(x), br[:, 0], br[:, 1])) + 0.0040
    for a, b, p in ((-0.575, 0.025, -0.620), (0.070, 0.640, 0.010)):
        z = float(np.interp(abs(p), br[:, 0], br[:, 2])) - 0.030
        wiper(soup, HO, 'z', 1, (a, y(a) + 0.002), (b, y(b) + 0.006), (p, y(p) - 0.0070, z), far=1.5)
    c = SH.seen(np.array([-0.0900]), np.array([-1.6300]), 'y', 1, far=1.6)[0]
    wiper(soup, SH, 'y', 1, (-0.1350, -1.5950), (-0.4350, -1.5450), c + SH.normal(c[None])[0] * 0.008, far=1.6)


# ---------------------------------------------------------------------------------------------------- rear wing

BLADE_X = 0.6500


def rear_wing(soup, L):
    """two feet on the boot, a blade with a lip under it between pods (r36 from the side, r38 from behind, r11 for the feet)"""
    # pods: the side view's outline as a pillow 30 mm thick
    pod = [(-2.1760, 1.1690), (-2.1660, 1.1755), (-2.1200, 1.1700), (-2.0400, 1.1480), (-1.9600, 1.1290), (-1.9120, 1.1190), (-1.9040, 1.1100), (-1.9100, 1.0960), (-1.9360, 1.0850),
           (-2.0000, 1.0735), (-2.0700, 1.0705), (-2.1200, 1.0800), (-2.1580, 1.1080), (-2.1730, 1.1400)]
    o = np.array(sk.through(pod + pod[:1], step=0.004, closed=False))[:-1]
    poly = sk.Poly(o)
    t = 0.0165

    def f(x, y, z):
        d = poly.sd(z, y, 0.08)
        e = np.clip(-d / 0.026, 0, 1)
        half = t * np.sqrt(np.clip(1 - (1 - e) ** 2.2, 0, 1)) + 0.0002
        return np.where(d < 0, np.abs(x - 0.6720) - half, np.abs(x - 0.6720) + d)
    POD = sk.Body(f)
    S = []
    for k in (0.0, 0.10, 0.25, 0.45, 0.70, 1.0):
        q = fk_inset2(o, 0.026 * k)
        e = np.full(len(q), k)
        half = t * np.sqrt(np.clip(1 - (1 - e) ** 2.2, 0, 1)) + 0.0001
        S.append((q, half))
    for s in (1, -1):
        rows = np.array([np.stack([0.6720 + s * h, q[:, 1], q[:, 0]], 1) for q, h in S])
        soup.add('paint', fk.facing(pk.loft(rows, True, deg=60), (s, 0, 0)), both=True, group='wing')
        soup.add('paint', fk.facing(pk.polygon(rows[-1]), (s, 0, 0)), both=True, group='wing')
    # the oval cover with its bolt on the pod's outside
    a = np.arange(40) * 2 * math.pi / 40
    cz, cy, rot_ = -2.1310, 1.1270, math.radians(-38)
    u, v = 0.0390 * np.cos(a), 0.0225 * np.sin(a) * (1 + 0.25 * np.cos(a))
    ov = np.stack([np.full(40, 0.6720 + t + 0.0004), cy + u * math.sin(rot_) + v * math.cos(rot_), cz + u * math.cos(rot_) - v * math.sin(rot_)], 1)
    soup.add('satin_black', pk.tube(ov, 0.0009, 5, closed=True), both=True, group='seals')
    soup.add('satin_black', fk.turn([(0.0070, 0.0), (0.0068, 0.0010), (0.0050, 0.0012), (0.0044, -0.0010), (0.0, -0.0010)], (0.6720 + t, 1.1120, -2.1180), (1, 0, 0), 20, deg=40)[:3], both=True, group='seals')
    # the blade: a thin wing section, upper side painted, a gap, the lip under its rear edge
    xs = np.linspace(-BLADE_X, BLADE_X, 27)
    chord = [(-2.1650, 1.1610), (-2.1660, 1.1650), (-2.1500, 1.1655), (-2.1100, 1.1590), (-2.0500, 1.1440), (-1.9900, 1.1280), (-1.9450, 1.1160), (-1.9270, 1.1090), (-1.9240, 1.1030), (-1.9330, 1.0990),
             (-1.9800, 1.1080), (-2.0500, 1.1250), (-2.1100, 1.1430)]
    c = np.array(sk.through(chord + chord[:1], step=0.006, closed=False))[:-1]
    c = c[np.arange(0, len(c), 1)]
    rows = np.array([np.stack([np.full(len(c), x), c[:, 1], c[:, 0]], 1) for x in xs])
    soup.add('paint', out_of(pk.loft(rows, True, deg=40)), group='wing')
    lip = np.array(sk.rounded([(-2.1500, 1.1180), (-2.1540, 1.1290), (-2.1480, 1.1300), (-2.0700, 1.1060), (-2.0000, 1.0890), (-1.9960, 1.0830), (-2.0080, 1.0820), (-2.0800, 1.0960)], 0.003, 3)[:-1])
    rows = np.array([np.stack([np.full(len(lip), x), lip[:, 1], lip[:, 0]], 1) for x in xs])
    soup.add('paint', out_of(pk.loft(rows, True, deg=40)), group='wing')
    for x in (-0.33, 0.0, 0.33):
        box(soup, 'satin_black', (x, 1.1240, -2.0850), (0.0050, 0.034, 0.044), 0.0015, group='seals')
    # the feet: a blade-like upright whose lower end flares into the boot
    U = sk.Curve((0.0, 0.0), (0.15, 0.10), (1.0, 1.0))
    rows = []
    for t_ in np.concatenate([np.linspace(0, 0.30, 7), np.linspace(0.42, 1.0, 7)]):
        y = 0.9800 + 0.1130 * t_
        fl = (1 - min(t_ / 0.30, 1)) ** 2.4
        zr = np.interp(t_, (0, 0.10, 1.0), (-2.0560, -2.0590, -2.0640)) - 0.0320 * fl
        zf = np.interp(t_, (0, 0.18, 0.45, 1.0), (-1.8750, -1.8820, -1.9030, -1.9380)) + 0.0300 * fl
        hw = 0.0115 + 0.0230 * fl
        w = np.arange(28) * 2 * math.pi / 28
        cz, hz = 0.5 * (zr + zf), 0.5 * (zf - zr)
        zz = cz + hz * np.cos(w)
        xx = 0.4800 + 0.028 * (1 - t_) * 0.0 + hw * np.sign(np.sin(w)) * np.abs(np.sin(w)) ** 0.85
        rows.append(np.stack([xx, np.full(28, y), zz], 1))
    rows = np.array(rows)
    # its lowest rows lie on the boot
    for k in range(3):
        q = rows[k].copy()
        g = SH.seen(q[:, 0], q[:, 2], 'y', 1, far=1.12, near=0.7)
        rows[k][:, 1] = g[:, 1] + (-0.002, 0.0022, 0.0060)[k]
    soup.add('paint', out_of(pk.loft(rows, True, deg=60)), both=True, group='wing')
    foot = np.array([rows[1][i] for i in range(28)])


def fk_inset2(o, w):
    """a closed outline in a plane moved in by w (points kept one to one)"""
    if w <= 0:
        return o.copy()
    t = unit(np.roll(o, -1, 0) - np.roll(o, 1, 0))
    n = np.stack([-t[:, 1], t[:, 0]], 1)
    if pk.area2(o) < 0:
        n = -n
    poly = sk.Poly(o)
    q = o.copy()
    # walk in small steps, each against the distance to the outline, so that the points gather on the middle line
    c = o.mean(0)
    k = np.full(len(o), w)
    for _ in range(18):
        q = o + n * k[:, None]
        d = -poly.sd(q[:, 0], q[:, 1])
        k = np.where(d < k * 0.97, k * 0.90, k)
    return o + n * k[:, None]


# ---------------------------------------------------------------------------------------------------- plates

def plates(soup, L):
    for z, y, side, tilt in ((2.3060, 0.4720, 1, -5.0), (-2.2920, 0.4720, -1, 4.0)):
        w, h = 0.330, 0.165
        a = math.radians(tilt)
        up = np.array([0.0, math.cos(a), math.sin(a)])
        ex = np.array([1.0 * side, 0.0, 0.0])
        n = np.cross(ex, up)
        c = np.array([0.0, y, z])
        place = lambda u, v, t: c + np.asarray(u)[..., None] * ex + np.asarray(v)[..., None] * up + np.asarray(t)[..., None] * n
        o = lambda a_, b_, r: np.array(sk.rounded([(-a_, -b_), (a_, -b_), (a_, b_), (-a_, b_)], r, 4)[:-1])
        soup.add('satin_black', fk.prism(o(w / 2 + 0.006, h / 2 + 0.006, 0.010), -0.010, -0.0005, place, r=0.0015, seg=1), group='plates')
        p, nn, t = fk.prism(o(w / 2, h / 2, 0.009), -0.0010, 0.0016, place, r=0.0008, seg=1)
        uv = np.stack([0.5 + (p - c) @ ex / w, 0.5 + (p - c) @ up / h], 1)
        soup.add('plate', (p, nn, t), uv=np.clip(uv, 0, 1), group='plate')
        for u in (-0.105, 0.105):
            b = place(np.array([u]), np.array([h / 2 - 0.018]), np.array([0.0016]))[0]
            soup.add('bolt', fk.turn([(0.0060, 0.0), (0.0060, 0.0024), (0.0048, 0.0034), (0.0, 0.0034)], b, n, 6, deg=30)[:3], group='plates')
        # its bracket
        box(soup, 'satin_black', c - n * 0.028, (0.22, 0.10, 0.045), 0.004, group='plates')


PARTS = {f.__name__: f for f in (front_bumper, front_lip, headlamp, tail_lamps, rear_bumper, boot, screens, side_glass, door, fuel_door, repeater, bonnet, mirrors, wipers, rear_wing, plates)}

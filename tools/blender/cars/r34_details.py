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
import skinkit as K
import surfkit as sk
from panelkit import CUT, raw, unit

SH, HO, NO, ST, BO, LI = R.SHELL, R.HOUSE, R.NOSE, R.STERN, R.HOOD, R.LIP
ramp = sk.ramp

PANE, HOLE, LAMP_HOLE = raw(), raw(), pk.Edge(gap=0.0)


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
    # the brow over the grille from behind: the driver's eye looks over the bonnet at its crest, and past a skin of one side only he saw
    # the road, with the crest as a thin line hovering before the bonnet. (He sees its rolled top edge: lit from the sky like the bonnet's own,
    # not from inside the grille.)
    T = b.T[((b.P[b.T][:, :, 1] > 0.650) & (b.P[b.T][:, :, 0] < 0.60)).all(1)]
    ids, T = np.unique(T, return_inverse=True)
    soup.add('paint', (b.P[ids] - b.N[ids] * 0.0025, np.tile((0.0, 0.94, -0.34), (len(ids), 1)), T.reshape(-1, 3)[:, ::-1]), both=True, group='front_bumper')
    ring = b.rings[0]
    # the grille: a painted box with the mesh at its end, two small fins on its floor, the badge
    zg = lambda x: 2.185 - 0.10 * x * x
    w, _ = pk.walls(ring, P.GRILLE_RIM, lambda Q: np.stack([Q[:, 0] * 0.975, 0.5560 + (Q[:, 1] - 0.5405) * 0.802, zg(Q[:, 0])], 1), rows=3)
    soup.add('paint', w, both=True, group='front_bumper')
    soup.add('mesh', *split(fk.tiled(-0.335, 0.335, 0.545, 0.655, (0.088, 0.080), lambda u, v: np.stack([u, v, zg(u) + 0.0015], 1), (0, 0, 1))), group='front')
    # two low ridges on its floor, each growing out of the shelf towards the mesh
    bell = ((-1.0, 0.0), (-0.72, 0.06), (-0.46, 0.34), (-0.24, 0.76), (0.0, 1.0), (0.24, 0.76), (0.46, 0.34), (0.72, 0.06), (1.0, 0.0))
    for s in (1, -1):
        x = 0.163 * s
        z0, z1 = 2.238, float(zg(x)) + 0.0012
        rows = []
        for t in np.linspace(0, 1, 7):
            base = 0.5422 + 0.0128 * t
            rows.append([(x + u * (0.0060 + 0.0130 * t), base + (0.0010 + 0.0095 * t ** 0.9) * v - 0.0010, z0 + (z1 - z0) * t) for u, v in bell])
        soup.add('paint', fk.facing(pk.loft(np.array(rows), closed=False, deg=80), (0, 1, 0.3)), group='front_bumper')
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
    rim = np.array(sk.rounded([(-hw - 0.0055, -hh - 0.0055), (hw + 0.0055, -hh - 0.0055), (hw + 0.0055, hh + 0.0055), (-hw - 0.0055, hh + 0.0055)], 0.016, 5))
    soup.add('rubber_seal', fk.prism(rim, -0.006, 0.0005, place, r=0.0012, seg=2), both=True, group='front')
    o = np.array(sk.rounded([(-hw, -hh), (hw, -hh), (hw, hh), (-hw, hh)], 0.012, 5))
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
    low = P.cut(L['lip_low'], lo=1.7010, axis=2)                              # (it ends with the lip at the wheel's opening)
    C = np.vstack([sk.mirrored(low[1:])[::-1], low])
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
        soup.add('satin_black', fk.turn([(0.0085, 0.0), (0.0075, 0.0022), (0.0, 0.0030)], c, (0, 1, 0), 16, up=(0, 0, 1), sx=1.9, deg=80)[:3], group='front')


# ---------------------------------------------------------------------------------------------------- headlamps

COVER = raw(gap=0.0030)
LAMP_CHART = sk.Globe((0.30, 0.56, 1.50), 1, 0.8)
# (x, y, z of the rim's middle, radius of the bowl, outer radius of its frosted ring); the rims look 16.5 degrees outwards
# (solved from r07, r12 and r29 together)
BOWL_1, BOWL_2 = (0.4730, 0.6260, 2.0700, 0.0452, 0.0495), (0.6330, 0.6270, 1.9930, 0.0548, 0.0592)
LAMP_AXIS = unit(np.array([math.sin(math.radians(16.5)), 0.0, math.cos(math.radians(16.5))]))
CLEARANCE = (0.7080, 0.6310, 1.9150, 0.0265)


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

    A = LAMP_AXIS
    E1 = np.array([A[2], 0.0, -A[0]])

    def eye(c, r, ax=A, e1=E1):
        a = np.arange(64) * 2 * math.pi / 64
        Q = np.array(c[:3]) + r * np.cos(a)[:, None] * e1 + r * np.sin(a)[:, None] * np.array([0, 1.0, 0])
        Q[:, 1] = np.clip(Q[:, 1], low(Q[:, 0]), top(Q[:, 0]))
        Q = Q[np.linalg.norm(Q - np.roll(Q, 1, 0), axis=1) > 5e-4]
        P_ = HB.shoot(Q + ax * 0.08, np.broadcast_to(-ax, Q.shape), 0.0, 0.25, 80)
        return P_[~np.isnan(P_).any(1)]
    e = [raw() for _ in range(3)]
    Z = np.array([0.0, 0.0, 1.0])
    holes = [fk.loop_of(eye(BOWL_1, BOWL_1[4] + 0.0010), e[0]), fk.loop_of(eye(BOWL_2, BOWL_2[4] + 0.0010), e[1]), fk.loop_of(eye(CLEARANCE, CLEARANCE[3] + 0.0016, Z, np.array([1.0, 0, 0])), e[2])]
    hs = pk.panel(HB, LAMP_CHART, fk.loop_of(fk.inset(SH, C, lambda Q: wide(Q) - 0.0012), HOLE), holes, h=0.05, tol=0.0005, bend=5.0, turn=28)
    add('lamp_black', hs)
    for ring, edge, ax, t in zip(hs.rings[1:], e, (A, A, Z), (0.030, 0.030, 0.014)):
        w, _ = pk.walls(ring, edge, lambda Q: Q - ax * t, rows=1)
        add('lamp_black', w)
    for i, (x, y, z, r, Ro) in enumerate((BOWL_1, BOWL_2)):
        c = np.array([x, y, z])
        put = lambda u, v, h: c + np.asarray(u, float)[..., None] * E1 + np.asarray(v, float)[..., None] * np.array([0, 1.0, 0]) + np.asarray(h, float)[..., None] * A

        def held(q, g=0.0045):
            """nothing of a ring stands over the lamp's upper or lower edge or through its cover"""
            p = q[0].copy()
            p[:, 1] = np.clip(p[:, 1], low(p[:, 0]) - g, top(p[:, 0]) + g)
            f = SH.seen(p[:, 0], p[:, 1], 'z', 1, far=2.4)[:, 2]
            p[:, 2] = np.where(np.isnan(f), p[:, 2], np.minimum(p[:, 2], f - 0.0075))
            return (p, *q[1:])
        # the frosted ring: a narrow face, its outside silver as far as the light reaches, then black
        add('lamp_silver', held(fk.turn([(Ro, -0.024), (Ro, -0.0012), (Ro - 0.0012, 0.0), (r + 0.0010, 0.0), (r, -0.0012), (r, -0.0040)], c, A, 64, deg=40)))
        add('lamp_black', held(fk.turn([(Ro - 0.0004, -0.055), (Ro - 0.0004, -0.0235)], c, A, 40)))
        n = (16, 20)[i]
        prof = [(r * q, -0.0040 - (0.052, 0.058)[i] * (1 - q * q)) for q in (1.0, 0.88, 0.72, 0.54, 0.34, 0.14)]
        add('lamp_chrome', held(fk.facets(prof[:3], c, A, n, phase=0.2)))
        add('headlight', held(fk.facets(prof[2:], c, A, n, phase=0.2)))
        d = prof[-1][1]
        add('lamp_chrome', fk.turn([(r * 0.15, d), (0.0066, d + 0.006), (0.0060, d + 0.020), (0.0088, d + 0.0215), (0.0094, d + 0.0265), (0.0080, d + 0.0320), (0.0045, d + 0.0350), (0.0, d + 0.0355)], c, A, 20, deg=50))
        if i == 0:
            # the upright fin between the bowl's small and its large mirror
            u = -0.0110
            v = math.sqrt(r * r - u * u) * 0.95
            f = put(np.full(4, u), np.array([-v, v, 0.018, -0.018]), np.array([-0.006, -0.006, -0.040, -0.040]))
            add('lamp_silver', pk.slab(f, -E1 * 0.0016, 0.0))
        else:
            # the shelf under the xenon bowl: a sloping ledge in front of the mirrors
            h = 0.0400
            q = math.sqrt(r * r - h * h)
            a = np.linspace(-math.pi / 2 - math.asin(q / r), -math.pi / 2 + math.asin(q / r), 14)
            add('lamp_silver', held(tuple(pk.polygon(put(r * np.cos(a), r * np.sin(a), np.full(14, -0.0036)), A))))
            add('lamp_chrome', fk.facing(pk.polygon(put(np.array([-q, q, q * 0.90, -q * 0.90]), np.array([-h, -h, -h + 0.0100, -h + 0.0100]), np.array([-0.0036, -0.0036, -0.034, -0.034]))), (0, 1, 0)))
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
        n = 48 if k == 0 else 42
        put = lambda mat, part, group='lamps': soup.add(mat, part[:3], uv=part[3] if len(part) > 3 else None, both=True, group=group)
        ring = fk.draped(SH, f, [(r + 0.0030, -0.0050), (r + 0.0008, 0.0002), (r - 0.0034, 0.0006), (r - 0.0040, -0.0030)], n, 60)
        put('rubber_seal', (ring[0], SH.normal(ring[0]), ring[2]))
        put('lamp_cover', fk.draped(SH, f, [(r - 0.0036, -0.0010), (r - 0.0042, 0.0012), (r - 0.0062, 0.0024), (r * 0.80, 0.0042), (r * 0.55, 0.0056), (r * 0.28, 0.0063), (0.0, 0.0065)], n, 60), 'lamp_cover')
        # R34 V Spec II rear (r34 fit photographs). Keep the measured
        # apertures. Depths below the common curved cover are estimates.
        # The red rim steps down to a reflector, then back up to a fine
        # raised bead around the central lens. The six UV intervals still
        # meet lens_glow.r34 at the same boundaries.
        q = .412 if k == 0 else .456
        a, b = r - .0044, r * (q + .045)
        t = np.array([0, .045, .088, .14, .45, .78, 1])
        heights = [-.0034, -.0039, -.0074, -.0079, -.0126, -.0152, -.0159]
        dish = fk.draped(SH, f, list(zip(a + t * (b - a), heights)), 2*n, 38, vs=.02 + .45*t)
        # Alternate the depth of the radial facets inside the rolled rim.
        pts, _, faces, uv = dish
        w = np.sin(np.pi * (uv[:, 1] - .02) / .45) ** 2
        phase = 2 * math.pi * n * uv[:, 0]
        pts = pts + (.00065 * w * np.cos(phase))[:, None] * f[-1]
        # Rebuild the normals on the fluted shape so highlights rotate
        # with the facets as the viewpoint changes.
        put('taillight', pk.facet(pts, faces, 36, uv=uv[faces]))
        lip = [(b, -.0159), (b - .0010, -.0133), (r*q + .0006, -.0133),
               (r*q - .0006, -.0149), (r*q - .0022, -.0210)]
        put('taillight', fk.draped(SH, f, lip, n, 38, vs=[.50, .53, .53, .50, .50]))
        radius = r*q - .0022
        dome = [(radius * math.cos(theta), -.021 + .014 * math.sin(theta))
                for theta in np.linspace(0, math.pi / 2, 7)]
        put('taillight' if k == 0 else 'lens_turn',
            fk.draped(SH, f, dome, n, 80, vs=np.linspace(.57, .97, 7) if k == 0 else np.linspace(.02, .98, 7)))


def rear_bumper(soup, L):
    """the bumper with the plate's recess, the two lamps in it and the back panel behind its lower opening"""
    b = P.rear_bumper(L)
    soup.add('paint', b, both=True, group='rear_bumper')
    # (from low behind one looks under the back panel at the far side's inner face)
    behind(soup, SH, b, lambda c: (c[..., 1] < 0.42) & (c[..., 2] > -2.14) & (c[..., 0] > 0.60), 0.012)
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
    o = np.array(sk.rounded(foot, [0, 0, 0.004, 0.012, 0.03, 0.03, 0.03, 0.03, 0.012, 0.004, 0, 0], 4))
    o = sk.resample(np.vstack([o, o[:1]]), 0.006)[:-1]
    hem = raw(0.0030, 0.014, to=(0, 0, 1))
    soup.add('paint', fk.arrays(pk.panel(BP, sk.Flat('z', -1), fk.loop_of(np.stack([o[:, 0], o[:, 1], zb(o[:, 0])], 1), hem), h=0.12, tol=0.0006, bend=3.0, turn=25)), group='rear_bumper')
    q = np.array([(0.2360, 0.2600), (0.6150, 0.2600), (0.6150, 0.4300), (0.2360, 0.4300)])
    rows = [np.stack([q[:, 0], q[:, 1], np.interp(q[:, 0], (0.2, 0.65), (float(zb(0.2)), float(zb(0.65)))) + 0.004], 1), np.stack([q[:, 0], q[:, 1], np.full(4, -1.9900)], 1)]
    soup.add('u_seal', fk.facing(pk.polygon(rows[1]), (0, 0, -1)), group='under')
    p, n, t = pk.loft(np.array(rows), True, deg=30)
    c = p.mean(0)
    fn = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
    soup.add('u_seal', (p, n, t) if pk.dot(fn, c - p[t].mean(1)).sum() > 0 else (p, -n, t[:, ::-1]), group='under')
    for s in (1, -1):
        x = 0.2425 * s
        z0, z1 = float(zb(0.2425)) + 0.002, float(R.RB_Z(np.array(0.2425), np.array(0.330))) + 0.002
        o = np.array([(z0, 0.4320), (z0, 0.3220), (z1 + 0.006, 0.3220), (z1, 0.3300), (z1 + 0.004, 0.3560), (z1 + 0.024, 0.4000)])
        soup.add('paint', fk.prism(o, -0.0085, 0.0085, lambda u, v, h: np.stack([x + h, v, u], -1), r=0.0025, seg=2), group='rear_bumper')
        soup.add('paint', fk.prism(o, 0.0085, -0.0085, lambda u, v, h: np.stack([x + h, v, u], -1), r=0.0025, seg=2), group='rear_bumper')
    # reversing lamp on the left, fog lamp on the right, each a block of glass in a black frame
    for s, mat in ((1, 'lens_clear'), (-1, 'lens_reflex')):
        xs = np.array([0.205, 0.325])
        z = R.RB_Z(xs, np.full(2, 0.540)) + np.array([0.0100, 0.0070])
        O = np.array([0.265 * s, 0.5400, z.mean()])
        e1 = unit(np.array([(xs[1] - xs[0]) * s, 0.0, z[1] - z[0]]))
        n = np.array([-e1[2] * s, 0.0, -abs(e1[0])]); n = unit(n - e1 * (n @ e1))
        place = lambda u, v, h, O=O, e1=e1, n=n: O + np.asarray(u)[..., None] * e1 + np.asarray(v)[..., None] * np.array([0, 1.0, 0]) + np.asarray(h)[..., None] * n
        o = lambda a, c, rr: np.array(sk.rounded([(-a, -c), (a, -c), (a, c), (-a, c)], rr, 4))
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
    o = lambda a, d, rr: np.array(sk.rounded([(-a, -d), (a, -d), (a, d), (-a, d)], rr, 4))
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

def pane(soup, body, chart, line, frit, rim=0.004, name='glass', low=0.0016, moulding=0.0085, thick=0.0045, top=9.0, **k):
    """
    A fixed pane in the closed line of its opening: the glass `low` under the body's surface, its black border (`frit`:
    a width or a function of the points) on the inner side, the rubber moulding between glass and body. Above the height
    `top` the moulding shines like the glass: seen from a driver's height it is flatter than a pixel there, and a dull one
    broke into dashes between two surfaces that mirror the sky.
    """
    out = fk.inset(body, line, rim)
    p = pk.panel(body, chart, fk.loop_of(out, PANE), **{**dict(h=0.07, tol=0.0002, bend=0.8, turn=22, lmax=0.07), **k})
    soup.add('glass', K.settled(fk.lifted(p, body, -low)), group=name)
    a = fk.inset(body, line, rim + 0.001)
    b = fk.inset(body, line, (lambda Q: frit(Q) + rim) if callable(frit) else frit + rim)
    soup.add('frit', fk.band(body, chart, a, b, -low - thick), group='seals')
    if moulding:
        m = fk.inset(body, line, moulding / 2 - 0.0005)
        for high, i in fk.runs(m[:, 1] > top):
            soup.add('frit' if high else 'rubber_seal', fk.bead(body, m[i], moulding, 0.0012, sink=0.004, closed=len(i) == len(m)), group='seals')


def screens(soup, L):
    """windscreen and rear window"""
    foot = P.front_line([(0.7120, 0.9150), (0.6900, 0.8990), (0.6400, 0.8930), (0.30, 0.8900), (0.0, 0.8900)], HO)
    H = np.vstack([L['screen'][:-1], foot])
    H[0, 0] = H[-1, 0] = 0.0
    side = lambda Q: 0.026 + 0.022 * ramp(1.215, 1.250, Q[:, 1]) + 0.080 * ramp(0.960, 0.925, Q[:, 1])
    pane(soup, HO, sk.Flat('y'), fk.full(H), side, name='glass', top=1.225)
    H = L['rear_glass'].copy()
    H[0, 0] = H[-1, 0] = 0.0
    pane(soup, SH, sk.Flat('y'), fk.full(H), lambda Q: 0.030 + 0.030 * ramp(1.075, 1.035, Q[:, 1]), name='glass', top=1.215)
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
PILLAR = [(-0.5900, 0.9250), (-0.5005, 0.9250), (-0.4915, 0.9700), (-0.4605, 1.1000), (-0.4190, 1.2360), (-0.4170, 1.2460), (-0.4930, 1.2470), (-0.5260, 1.1500)]


def side_glass(soup, L):
    """door glass and quarter window in one black surround, the pillar's cover between them"""
    inn = fk.sunk(HO, 0.0055)
    line = lambda pts, body, r=None: body.seen(*fk.dense(pts if r is None else sk.rounded(pts, r, 5), 0.004).T, 'x', 1, far=1.3)
    put = lambda mat, part, group='seals': soup.add(mat, K.settled(fk.arrays(part)) if mat == 'glass' else fk.arrays(part), both=True, group=group)
    X = sk.Flat('x')
    dg = line(DOOR_GLASS, inn)
    qg = line(QUARTER_GLASS, inn)
    for g in (dg, qg):
        put('glass', pk.panel(inn, X, fk.loop_of(g, PANE), h=0.12, tol=0.0004, bend=2.0, turn=22, lmax=0.07), 'glass')
    # the surround: from the body's opening in to the glass, a rounded rubber
    W = L['window']
    zz = np.linspace(-1.045, 0.615, 160)
    belt = P.side_line(np.stack([zz, np.where(zz > -0.560, R.BELT_Y(zz) - 0.012, R.BELT_Y(zz) + 0.0045)], 1), SH, smooth=False)
    outline = np.vstack([W, belt[1:-1]])
    outline = pk.snap(HO, outline)
    rim = raw(0.0030, 0.006, flat=True)
    p = pk.panel(HO, X, fk.loop_of(outline, HOLE), [fk.loop_of(pk.snap(HO, dg_), rim) for dg_ in (dg_in(dg, inn), dg_in(qg, inn))], h=0.09, tol=0.0004, bend=4.0, turn=26)
    put('frame_black', fk.lifted(p, HO, -0.0014))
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
    mz, my = -0.4060, 0.7930
    a = np.linspace(math.pi, 2 * math.pi, 26)
    o = np.stack([mz + 0.0760 * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** 0.75, 0.7965 + 0.0445 * np.sin(a)], 1)
    o = np.vstack([o, [(mz + 0.071, 0.8060), (mz - 0.071, 0.8060)]])
    ln = on_(o[:, 0], o[:, 1], np.zeros(len(o)))
    e = raw(0.0045)
    d = P.door(L, [fk.loop_of(ln, e)])
    soup.add('paint', d, both=True, group='door')

    def dish(k, h):
        return lambda Q: on_(mz + (Q[:, 2] - mz) * k, my + (Q[:, 1] - my) * k, np.full(len(Q), -h))
    q0 = d.rings[1]['P']
    rows = [q0] + [dish(k, h)(q0) for k, h in ((0.93, 0.0095), (0.82, 0.0140), (0.62, 0.0175), (0.30, 0.0195))]
    soup.add('paint', fk.facing(pk.loft(np.array(rows), True, deg=60), (1, 0, 0)), both=True, group='door')
    soup.add('paint', fk.facing(pk.polygon(rows[-1]), (1, 0, 0)), both=True, group='door')
    # the plate and the flap in it (two panels with a fine joint), their black foot, the lock
    plate = [(-0.5185, 0.7930), (-0.5160, 0.7905), (-0.2900, 0.7905), (-0.2860, 0.7960), (-0.2860, 0.8075), (-0.2900, 0.8150), (-0.3500, 0.8290), (-0.4200, 0.8362), (-0.5080, 0.8385), (-0.5185, 0.8320)]
    q = fk.dense(sk.rounded(plate, [0.004, 0.004, 0.004, 0.004, 0.004, 0.006, 0.05, 0.05, 0.010, 0.010], 4), 0.003)
    pl = SH.seen(q[:, 0], q[:, 1], 'x', 1, far=1.3)
    soup.add('paint', *fk.shade_ring(SH, pl), both=True, group='door')
    z0, z1, foot = -0.4655, -0.3460, 0.7905
    lay = lambda pts: SH.seen(*sk.resample(np.asarray(pts, float), 0.003).T, 'x', 1, far=1.3)
    joint = lay(sk.rounded([(z0, foot), (z0, 0.8318), (z1, 0.8246), (z1, foot)], [0, 0.005, 0.005, 0], 3))
    i, j = (int(np.argmin(np.hypot(q[:, 0] - z, q[:, 1] - foot))) for z in (z1, z0))
    q = np.roll(q, -i, 0)
    round_ = lay(np.vstack([[(z1, foot)], q[1:(j - i) % len(q)], [(z0, foot)]]))
    shell, fine = raw(0.0040, 0.0100), pk.Edge(gap=0.0009)
    for loop in (sk.chain((round_, shell), (joint, fine)), sk.chain((lay([(z0, foot), (z1, foot)]), shell), (joint[::-1], fine))):
        p = pk.panel(SH, X, loop, h=0.05, tol=0.0003, bend=3.0, lmax=0.06)
        p.P = p.P + SH.normal(p.P) * 0.0135
        soup.add('paint', p, both=True, group='door')
    zz, yy = np.linspace(z0 + 0.002, z1 - 0.002, 12), 0.7895
    soup.add('satin_black', fk.facing(pk.loft(np.array([on_(zz, np.full(12, yy + v), np.full(12, h)) for v, h in ((0.0040, 0.0080), (0.0020, 0.0030), (0.0030, -0.0030), (0.0120, -0.0060))]), False, deg=60), (0.4, -1, 0)), both=True, group='seals')
    c = on_(np.array([-0.4940]), np.array([0.8150]), np.array([0.0135]))[0]
    n = SH.normal(c[None])[0]
    # the lock: a satin disc in the plate
    a = np.arange(32) * 2 * math.pi / 32
    e1, e2, _ = pk.basis(n)
    round_ = lambda r, h: c + n * h + r * (np.cos(a)[:, None] * e1 + np.sin(a)[:, None] * e2)
    soup.add('paint', *fk.seam_strip(round_(0.0128, 0.0003), np.broadcast_to(n, (32, 3)), 0.0050, gap=0.0008, closed=True), both=True, group='door')
    soup.add('c_metal', pk.polygon(round_(0.0112, 0.0006), n), both=True, group='door')
    box(soup, 'satin_black', c + n * 0.0008, (0.0010, 0.0090, 0.0022), 0.0002, both=True, group='seals')


def fuel_door(soup, L):
    """on the car's right only: the side panel there has the lid cut out"""
    o = np.array(sk.rounded([(-1.7350, 0.7120), (-1.5450, 0.7120), (-1.5450, 0.8720), (-1.7350, 0.8720)], 0.025, 7))
    line = P.side_line(np.vstack([o, o[:1]]), SH, smooth=False)
    p = P.side_panel(L)
    soup.add('paint', p, group='side_panel')
    # nobody looks past the shelf into the boot, nor under the panel's corner at the arch
    z, y = lambda c: c[..., 2], lambda c: c[..., 1]
    behind(soup, SH, p, lambda c: (z(c) > -2.10) & (z(c) < -1.36) & (y(c) > 0.80) & (y(c) < 1.08))
    behind(soup, SH, p, lambda c: (z(c) > -1.80) & (z(c) < -1.45) & (y(c) > 0.55) & (y(c) < 0.67), 0.012)
    soup.add('paint', P.side_panel(L, [[(line, P.GAP)]]), mirror=True, group='side_panel')
    lid = pk.panel(SH, P.SIDE_CHART, [(line, P.GAP)])
    soup.add('paint', lid, mirror=True, group='side_panel')


def repeater(soup, L):
    c = SH.seen(np.array([0.8390]), np.array([0.6850]), 'x', 1, far=1.3)[0]
    a = np.arange(40) * 2 * math.pi / 40
    q = 3.2
    o = np.stack([0.8390 + 0.0320 * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** (2 / q), 0.6850 + 0.0155 * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** (2 / q)], 1)
    ln = SH.seen(o[:, 0], o[:, 1], 'x', 1, far=1.3)
    soup.add('paint', *fk.shade_ring(SH, ln, step=0.003), both=True, group='wing')
    p = fk.plaque(SH, sk.Flat('x'), ln, 0.0075, 0.0048, seg=4, bend=4)
    uv = np.stack([(p[0][:, 2] - 0.807) / 0.064, (p[0][:, 1] - 0.6695) / 0.031], 1)
    soup.add('lens_side', p, uv=np.clip(uv, 0, 1), both=True, group='lamps')


# ---------------------------------------------------------------------------------------------------- bonnet: duct, nozzles

DUCT = [(0.3510, 1.5510), (0.3300, 1.4800), (0.3130, 1.4280), (0.2990, 1.3900), (0.3020, 1.3840), (0.3990, 1.3840), (0.4020, 1.3900), (0.3880, 1.4280), (0.3710, 1.4800)]


def bonnet(soup, L):
    o = np.array(sk.rounded(DUCT, [0.004, 0.05, 0.03, 0.003, 0.003, 0.003, 0.003, 0.03, 0.05], 5))
    ln = P.top_line(np.vstack([o, o[:1]]), BO, smooth=False)[:-1]
    e = raw(0.0042)
    b = P.bonnet(L, [fk.loop_of(ln, e)])
    soup.add('paint', b, group='bonnet')
    soup.add('paint', P.bonnet(L), mirror=True, group='bonnet')
    # the duct is pressed into the bonnet and painted with it: a rounded lip, a ramp falling to the back, the dark throat under its rear lip
    down = lambda Q: np.stack([Q[:, 0], Q[:, 1] - 0.0016 - 0.0320 * ramp(1.535, 1.384, Q[:, 2]) ** 1.2, np.minimum(Q[:, 2], 1.5465)], 1)
    w, far = pk.walls(b.rings[1], e, down, rows=3, deg=40)
    back = w[0][w[2]][..., 2].mean(1) < 1.3915
    for mat, keep, group in (('paint', ~back, 'bonnet'), ('u_seal', back, 'front')):
        u, t = np.unique(w[2][keep], return_inverse=True)
        soup.add(mat, (w[0][u], w[1][u], t.reshape(-1, 3)), group=group)
    soup.add('paint', fk.facing(pk.polygon(far), (0, 1, 0)), group='bonnet')
    for s in (1, -1):
        c = BO.seen(np.array([0.2760]), np.array([1.0650]), 'y', 1, far=1.6)[0]
        n = BO.normal(c[None])[0]
        c[0] *= s; n[0] *= s
        soup.add('u_seal', fk.turn([(0.0112, -0.001), (0.0111, 0.0007), (0.0095, 0.0010)], c, n, 24, up=(0, 0, 1), deg=70, sx=1.0, sy=1.45)[:3], group='front')
        soup.add('paint', fk.turn([(0.0100, -0.001), (0.0098, 0.0028), (0.0080, 0.0058), (0.0040, 0.0074), (0.0, 0.0078)], c, n, 24, up=(0, 0, 1), deg=70, sx=1.0, sy=1.45)[:3], group='bonnet')
        box(soup, 'satin_black', c + np.array([0, 0.0050, -0.0110]), (0.0060, 0.0024, 0.0030), 0.0006, group='front')


# ---------------------------------------------------------------------------------------------------- mirrors

def _housing():
    """fitted to its outline in r12 and r07 from the front, r36 from the side and r39 from behind (all four within 5 mm)"""
    B = np.array([(-0.112, 0.930), (-0.106, 0.945), (-0.098, 0.968), (-0.086, 0.992), (-0.066, 1.008), (-0.035, 1.0165), (0.005, 1.0205), (0.045, 1.0200), (0.075, 1.0130), (0.094, 0.9970),
                  (0.103, 0.972), (0.105, 0.945), (0.100, 0.922), (0.086, 0.908), (0.055, 0.9020), (0.010, 0.8985), (-0.040, 0.8960), (-0.090, 0.9000), (-0.108, 0.912)])
    w, y = B[:, 0], B[:, 1] - 0.96
    w = np.where(w < 0, w * 1.2100, w * 0.8699) + 0.014 * y
    o = sk.through(np.stack([w, 0.96 + y * np.where(y > 0, 1.1505, 0.8590)], 1), step=0.005, closed=True)
    deep = lambda w, y: (0.0676 - 0.348 * w + 0.61 * w * w) * (1 - 2.21 * (y - 0.96))
    fold = lambda w: 0.9350 + 0.055 * w                                     # rising outwards (r12)
    slope = lambda w: 0.987 * ramp(0.100, 0.030, w)
    return fk.Housing(o, deep, 0.3564, (0.8737, 0.3974), (-0.010, 0.955), fold, slope, low=0.7368)


MIRROR = _housing()


def mirrors(soup, L):
    fk.add_housing(soup, MIRROR)
    # the foot: from the sail, which it leaves in a fillet, into the housing's inner end, falling to the front (r12, r36)
    S = []
    for x, z0, z1, yb, yt in ((0.7280, 0.4180, 0.5950, 0.9000, 0.9540), (0.7345, 0.4230, 0.5650, 0.9010, 0.9450), (0.7410, 0.4265, 0.5460, 0.9020, 0.9390), (0.7500, 0.4290, 0.5310, 0.9030, 0.9350),
                              (0.7650, 0.4300, 0.5180, 0.9040, 0.9325), (0.7850, 0.4280, 0.5080, 0.9065, 0.9320), (0.8100, 0.4250, 0.4920, 0.9110, 0.9310)):
        zk = z1 - 0.62 * (z1 - z0)
        q = sk.rounded([(z0, yb), (z1, yb), (z1, yb + 0.0110), (zk, yt), (z0, yt)], [0.010, 0.006, 0.010, 0.030, 0.010], 4)
        S.append(np.stack([np.full(len(q), x), q[:, 1], q[:, 0]], 1))
    soup.add('paint', out_of(pk.loft(np.array(S), True, deg=60)), both=True, group='mirror')
    soup.add('paint', fk.facing(pk.polygon(S[-1]), (1, 0, 0)), both=True, group='mirror')
    sail = [(0.6150, 0.9070), (0.4130, 1.0240), (0.4040, 1.0210), (0.4230, 0.9830), (0.4430, 0.9460), (0.4470, 0.9040)]
    o = fk.dense(sk.rounded(sail, [0.004, 0.004, 0.004, 0.0, 0.0, 0.004], 4), 0.004)
    ln = HO.seen(o[:, 0], o[:, 1], 'x', 1, far=1.3)
    soup.add('paint', fk.plaque(HO, sk.Flat('x'), ln, 0.0035, 0.0025, bend=4, lmax=0.06), both=True, group='mirror')
    # what shows of it from inside the car
    soup.add('c_plastic', fk.turned_in(fk.plaque(HO, sk.Flat('x'), fk.inset(HO, ln, -0.004), -0.0120, 0.0010, bend=5, lmax=0.06)), both=True, group='cabin')


def behind(soup, body, part, where, depth=0.0200, group='under'):
    """a panel's own shape in black `depth` further in, where(points): what stands behind it is not seen through an opening"""
    c = part.P[part.T]
    ok = (where(c) & (np.abs(body(c.reshape(-1, 3)).reshape(-1, 3)) < 3e-4)).all(1)
    u, t = np.unique(part.T[ok], return_inverse=True)
    n = body.normal(part.P[u])
    soup.add('u_seal', (part.P[u] - n * depth, -n, t.reshape(-1, 3)[:, ::-1]), both=True, group=group)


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

def rear_wing(soup, L):
    """two feet on the boot, a blade with a lip under it between pods (r36 from the side, r38 from behind, r11 for the feet)"""
    # pods: the side view's outline as a pillow 33 mm thick
    pod = [(-2.2000, 1.1460), (-2.1965, 1.1640), (-2.1860, 1.1722), (-2.1640, 1.1734), (-2.1400, 1.1690), (-2.1000, 1.1610), (-2.0600, 1.1530), (-2.0200, 1.1454), (-1.9800, 1.1380), (-1.9480, 1.1326), (-1.9310, 1.1272),
           (-1.9232, 1.1180), (-1.9250, 1.1085), (-1.9340, 1.0992), (-1.9520, 1.0908), (-1.9800, 1.0830), (-2.0200, 1.0758), (-2.0600, 1.0717), (-2.0880, 1.0706), (-2.1160, 1.0725), (-2.1400, 1.0790), (-2.1600, 1.0895),
           (-2.1755, 1.1045), (-2.1880, 1.1245)]
    q = np.array(sk.through(pod * 3, step=0.0030, closed=False))
    i, j = (int(np.argmin(np.linalg.norm(q - p, axis=1) + 9.0 * (np.abs(np.arange(len(q)) / len(q) - w) > 0.17))) for p, w in ((pod[0], 0.33), (pod[0], 0.67)))
    o = sk.resample(q[i:j], 0.0095, closed=True)
    t = 0.0165
    S = []
    for k in (0.0, 0.12, 0.32, 0.62, 1.0):
        half = t * math.sqrt(max(1 - (1 - k) ** 2.2, 0)) + 0.0001
        S.append((fk_inset2(o, 0.026 * k), half))
    for s in (1, -1):
        rows = np.array([np.stack([np.full(len(q), 0.6720 + s * h), q[:, 1], q[:, 0]], 1) for q, h in S])
        soup.add('paint', fk.facing(pk.loft(rows, True, deg=60), (s, 0, 0)), both=True, group='wing')
        soup.add('paint', fk.facing(pk.polygon(rows[-1]), (s, 0, 0)), both=True, group='wing')
    # the oval cover with its bolt on the pod's outside
    lid = [(-2.1840, 1.1552), (-2.1800, 1.1620), (-2.1680, 1.1640), (-2.1520, 1.1600), (-2.1380, 1.1500), (-2.1260, 1.1340), (-2.1140, 1.1180), (-2.1088, 1.1080), (-2.1112, 1.1008), (-2.1220, 1.0992), (-2.1360, 1.1020),
           (-2.1520, 1.1100), (-2.1660, 1.1220), (-2.1780, 1.1360), (-2.1840, 1.1480)]
    ov = sk.through(lid, step=0.005, closed=True)
    rim, reach = sk.Poly(o), 0.026 * np.array([0.0, 0.12, 0.32, 0.62, 1.0])
    bulge = lambda z, y: 0.6720 + np.interp(-rim.sd(z, y), reach, [h for _, h in S])

    def lay(V, d=0.0004, e=5e-4):
        z, y = V[:, 2], V[:, 1]
        n = np.stack([np.ones(len(V)), (bulge(z, y - e) - bulge(z, y + e)) / (2 * e), (bulge(z - e, y) - bulge(z + e, y)) / (2 * e)], 1)
        n = unit(n)
        return np.stack([bulge(z, y), y, z], 1) + n * d, n
    ov = np.stack([np.zeros(len(ov)), ov[:, 1], ov[:, 0]], 1)
    soup.add('paint', *fk.seam_strip(ov, np.broadcast_to([1.0, 0, 0], ov.shape), 0.0070, gap=0.0008, closed=True, lay=lay), both=True, group='wing')
    a = np.arange(18) * math.pi / 9
    bolt, _ = lay(np.stack([np.zeros(18), 1.1132 + 0.0070 * np.sin(a), -2.1308 + 0.0070 * np.cos(a)], 1), 0.0007)
    soup.add('satin_black', pk.polygon(bolt, (1, 0, 0)), both=True, group='seals')
    # the blade: a thin wing section, a narrow slot, the lip under its rear edge; both end inside the pods
    xs = np.linspace(-0.668, 0.668, 9)
    dz, dy = -0.0270, 0.0010
    chord = [(-2.1650, 1.1610), (-2.1660, 1.1650), (-2.1500, 1.1655), (-2.1100, 1.1590), (-2.0500, 1.1440), (-1.9900, 1.1280), (-1.9450, 1.1160), (-1.9270, 1.1090), (-1.9240, 1.1030), (-1.9330, 1.0990),
             (-1.9800, 1.1080), (-2.0500, 1.1250), (-2.1100, 1.1430)]
    c = np.array(sk.through(chord + chord[:1], step=0.004, closed=False))
    c3 = np.pad(c, ((0, 0), (1, 0)))
    nn = np.cross(unit(np.gradient(c3, axis=0)), (1.0, 0, 0))
    c = c[pk.thin(c3, nn, tol=0.0002, lmax=0.05, turn=16, nturn=14)][:-1]
    rows = np.array([np.stack([np.full(len(c), x), c[:, 1] + dy, c[:, 0] + dz], 1) for x in xs])
    soup.add('paint', out_of(pk.loft(rows, True, deg=40)), group='wing')
    lip = np.array(sk.rounded([(-2.1500, 1.1290), (-2.1540, 1.1380), (-2.1480, 1.1390), (-2.0700, 1.1140), (-2.0000, 1.0950), (-1.9960, 1.0890), (-2.0080, 1.0880), (-2.0800, 1.1050)], 0.003, 3))
    rows = np.array([np.stack([np.full(len(lip), x), lip[:, 1] + dy, lip[:, 0] + dz], 1) for x in xs])
    soup.add('paint', out_of(pk.loft(rows, True, deg=40)), group='wing')
    for x in (-0.33, 0.0, 0.33):
        box(soup, 'satin_black', (x, 1.1300, -2.1120), (0.0080, 0.022, 0.022), 0.0010, group='seals')
    # the feet: an upright 34 mm thick, its rear edge plumb, its front edge leaning back; it stands on a foot plate that runs out
    # mostly to the inside, with a hollow between them (r36, r38, r39, r11)
    front = lambda y: np.interp(y, (0.990, 0.999, 1.009, 1.023, 1.037, 1.057, 1.078, 1.098, 1.120), (-1.8945, -1.9000, -1.9120, -1.9240, -1.9340, -1.9480, -1.9610, -1.9750, -1.9900))
    a = np.arange(40) * 2 * math.pi / 40

    def ring(x0, x1, z0, z1, r):
        """a rectangle with round corners, 40 points by bearing (the same bearing on every ring)"""
        q = sk.resample(np.array(sk.rounded([(x0, z0), (x1, z0), (x1, z1), (x0, z1)], r, 6)), 0.001, closed=True)
        c = np.array([0.4355, 0.5 * (z0 + z1)])
        d = (q - c) / np.array([1.0, 3.2])                                 # (a long section: bearings by its own shape)
        b = np.arctan2(d[:, 1], d[:, 0])
        o = np.argsort(b)
        b, q = b[o], q[o]
        b3 = np.concatenate([b - 2 * math.pi, b, b + 2 * math.pi])
        w = (a + math.pi) % (2 * math.pi) - math.pi
        return np.stack([np.interp(w, b3, np.tile(q[:, k], 3)) for k in (0, 1)], 1)
    base = ring(0.3530, 0.4600, -2.1350, -1.8930, 0.012)
    ground = SH.seen(base[:, 0], base[:, 1], 'y', 1, far=1.12, near=0.7)
    rows = []
    for h, k in ((-0.003, 1.0), (0.0030, 1.0), (0.0055, 0.985), (0.0075, 0.86), (0.0110, 0.66), (0.0160, 0.46), (0.0230, 0.29), (0.0330, 0.155), (0.0470, 0.065), (0.0660, 0.015), (0.0880, 0.0), (0.1100, 0.0)):
        y = 0.9905 + h
        col = ring(0.4185, 0.4525, -2.1100, float(front(y)), 0.0095)
        q = col + (base - col) * k
        g = ground[:, 1] + h if h < 0.02 else (ground[:, 1] + h) * (1 - ramp(0.02, 0.05, h)) + y * ramp(0.02, 0.05, h)
        g = np.minimum(g, np.interp(q[:, 1], (-2.140, -2.107, -2.035, -2.022, -1.990, -1.950), (1.1230, 1.1120, 1.0940, 1.1120, 1.1080, 1.1050)))
        rows.append(np.stack([q[:, 0], g, q[:, 1]], 1))
    q = rows[-1]
    rows.append(np.stack([q[:, 0], np.interp(q[:, 2], (-2.140, -2.107, -2.035, -2.022, -1.990, -1.950), (1.1230, 1.1120, 1.0940, 1.1120, 1.1080, 1.1050)) + 1e-4, q[:, 2]], 1))
    soup.add('paint', out_of(pk.loft(np.array(rows), True, deg=75)), both=True, group='wing')
    soup.add('paint', *fk.shade_ring(SH, ground), both=True, group='boot')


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


# ---------------------------------------------------------------------------------------------------- what is seen down a gap

def gap_backs(soup, L):
    """
    A strip under the floors of the shut lines, so that nobody looks through where three gaps meet: the paint's own material
    with the seam texture's coordinate on across the gap, as the floors have it (panelkit).
    """
    lines = [(SH, L[k]) for k in ('door_front', 'door_rear', 'wing_gap', 'lamp_side', 'foot', 'bonnet_side', 'boot_side', 'boot_tail', 'boot_low', 'tail_seam', 'stern_corner', 'quarter_gap', 'skirt_f', 'lamp_floor')]
    lines += [(BO, L['bonnet_front']), (BO, L['bonnet_lamp']), (NO, L['nose_low']), (HO, L['roof_joint']), (SH, L['bonnet_rear'])]
    K.gap_backs(soup, lines, arches=(L['arch_f'], L['arch_r']))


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
        o = lambda a_, b_, r: np.array(sk.rounded([(-a_, -b_), (a_, -b_), (a_, b_), (-a_, b_)], r, 4))
        soup.add('satin_black', fk.prism(o(w / 2 + 0.006, h / 2 + 0.006, 0.010), -0.010, -0.0005, place, r=0.0015, seg=1, flat=True), group='plates')
        p, nn, t = fk.prism(o(w / 2, h / 2, 0.009), -0.0010, 0.0016, place, r=0.0008, seg=1)
        uv = np.stack([0.5 + (p - c) @ ex / w, 0.5 + (p - c) @ up / h], 1)
        soup.add('plate', (p, nn, t), uv=np.clip(uv, 0, 1), group='plate')
        for u in (-0.105, 0.105):
            b = place(np.array([u]), np.array([h / 2 - 0.018]), np.array([0.0016]))[0]
            soup.add('bolt', fk.turn([(0.0060, 0.0), (0.0060, 0.0024), (0.0048, 0.0034), (0.0, 0.0034)], b, n, 6, deg=30)[:3], group='plates')
        # its bracket
        box(soup, 'satin_black', c - n * 0.028, (0.22, 0.10, 0.045), 0.004, group='plates')


PARTS = {f.__name__: f for f in (front_bumper, front_lip, headlamp, tail_lamps, rear_bumper, boot, screens, side_glass, door, fuel_door, repeater, bonnet, mirrors, wipers, rear_wing, plates, gap_backs)}

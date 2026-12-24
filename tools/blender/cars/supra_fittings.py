"""
What sits in and on the JZA80 Supra RZ's skin (supra_panels): openings, lamps, glass, rear wing, handles, mirrors, wipers,
badges, plates. Places are read off the photographs through their solved cameras (docs/ASSETS.md; n07, n14 and r11 for the
nose, n01 and r12 for the side, n06, n05 and n15 for the tail). Frame: that of supra_surface.

Every function takes (soup, L): the parts so far and the lines of supra_panels.lines().
"""
import math

import numpy as np

import fitkit as fk
import panelkit as pk
import skinkit as K
import supra_panels as P
import supra_surface as S
import surfkit as sk
from panelkit import raw, unit
from skinkit import GAP, HOLE, PANE, box, boxed, put, under

SH, LO, HO = S.SHELL, S.LOWER, S.HOUSE
ramp = sk.ramp
X, Y, BACK = sk.Flat('x'), sk.Flat('y'), sk.Flat('z', -1)


def spline(pts, t):
    """smooth curves through points told by their number: two lines whose points belong together stay together"""
    Q = np.array(pts, float)
    return np.stack([sk.Curve(*zip(range(len(Q)), Q[:, k]))(t) for k in range(Q.shape[1])], 1)


# ---------------------------------------------------------------------------------------------------- the front bumper and its openings

INDICATOR = ((0.5525, 0.4165), (0.7080, 0.4780))
MARKER = ((1.6000, 0.4630), (1.7350, 0.5030))                              # on the bumper's flank (z, y)


def rounded_box(lo, hi, r, step=0.0035, seg=6):
    (a, b), (c, d) = lo, hi
    return fk.dense(sk.rounded([(a, b), (c, b), (c, d), (a, d)], r, seg), step)


def front_bumper(soup, L):
    b = K.skinned(soup, P.front_bumper(L), 'front_bumper')
    # the mouth: its round edge turns in, painted walls draw together towards the radiator; a blade across it, a strut in the middle
    w, far = pk.walls(b.rings[0], P.MOUTH_RIM, lambda Q: np.stack([Q[:, 0] * 0.930, 0.3680 + (Q[:, 1] - 0.3680) * 0.82, Q[:, 2] - 0.078], 1), rows=3)
    put(soup, 'paint', w, 'front_bumper')
    zc = 2.0100
    back = np.stack([far[:, 0], 0.3680 + (far[:, 1] - 0.3680) * 1.05, np.full(len(far), zc)], 1)
    put(soup, 'trim_plastic', K.into(pk.loft(np.array([far, back]), False, deg=40), (0.0, 0.3680, 2.08)), 'front')
    put(soup, 'core', fk.tiled(-0.43, 0.43, 0.285, 0.445, (0.080, 0.080), lambda u, v: np.stack([u, v, np.full(np.shape(u), zc + 0.001)], 1), (0, 0, 1)), 'front', both=False)
    xs = np.linspace(-0.4400, 0.4400, 37)
    path = np.stack([xs, np.full(37, 0.3700), LO.seen(np.abs(xs), np.full(37, 0.3700), 'z', 1, far=2.7)[:, 2] - 0.0340], 1)
    put(soup, 'paint', pk.sweep(path, (0, 1, 0), [(-0.0160, -0.0030), (0.0120, -0.0050), (0.0150, -0.0030), (0.0150, 0.0030), (0.0120, 0.0050), (-0.0160, 0.0030)], deg=50), 'front_bumper', both=False)
    box(soup, 'paint', (0.0, 0.3670, 2.1760), (0.0080, 0.1400, 0.0240), 0.0030, group='front_bumper')
    # the duct in the corner
    Q, N = P.funnel()
    m = Q.shape[1]
    put(soup, 'paint', K.wound(Q, N, pk.grid_tris(len(Q), m, False, True)), 'front_bumper')
    c = Q[-1].mean(0)
    far = c + (Q[-1] - c) * 0.94 + [-0.012, 0.0, -0.075]
    put(soup, 'satin_black', K.into(pk.loft(np.array([Q[-1], far]), True, deg=40), c - [0, 0, 0.03]), 'front')
    put(soup, 'u_seal', fk.facing(pk.polygon(far), (0, 0, 1)), 'front')
    # the indicator in the duct's upper part: a ribbed lens on a black rim
    o = rounded_box(*INDICATOR, 0.0300, seg=12)
    ln = LO.seen(o[:, 0], o[:, 1], 'z', 1, far=2.7)
    p = fk.plaque(LO, P.NOSE_CHART, ln, -0.0030, 0.0040, depth=0.0360, seg=3, bend=3.0)
    put(soup, 'lens_indicator', p[:3], uv=boxed(p[0], *INDICATOR))
    put(soup, 'rubber_seal', fk.plaque(LO, P.NOSE_CHART, fk.inset(LO, ln, -0.0050), -0.0080, 0.0015, depth=0.0320, bend=4.0), 'front')
    # the side marker
    o = rounded_box(*MARKER, 0.0130)
    ln = SH.seen(o[:, 0], o[:, 1], 'x', 1, far=1.3)
    part, uv = fk.shade_ring(SH, ln, step=0.003)
    put(soup, 'paint', part, 'front_bumper', uv=uv)
    p = fk.plaque(SH, X, ln, 0.0042, 0.0032, seg=2, bend=4.0)
    put(soup, 'lens_side', p[:3], uv=boxed(p[0], *MARKER, 2, 1))
    under(soup, LO, L['bonnet_front'] + [0, 0, 0.0040], 0.0130, 0.0155)
    # the emblem over the plate: an oval ring round an upright one, nothing written on it
    emblem(soup, SH.seen(np.array([0.0]), np.array([0.6280]), 'z', 1, far=2.7)[0], 0.0400)


def emblem(soup, c, r):
    n = SH.normal(c[None])[0]
    ring = lambda a, w, h: [(a, -0.001), (a, h), (a - 0.0008, h + 0.0007), (a - w + 0.0008, h + 0.0007), (a - w, h), (a - w, -0.001)]
    put(soup, 'badge', fk.turn(ring(r, 0.0062, 0.0024), c, n, 44, deg=35, sy=0.62, like={1: 2, 3: 2})[:3], 'badge', both=False)
    put(soup, 'badge', fk.turn(ring(0.40 * r, 0.0050, 0.0022), c, n, 30, deg=35, sy=1.18, like={1: 2, 3: 2})[:3], 'badge', both=False)


def chin(soup, L):
    """the black lip under the bumper: a few millimetres proud of its joint, less towards the arch where it ends, turned under"""
    q = sk.resample(sk.meet(L['lip_top'], L['nose_arch'])[0], 0.022)
    q = q[~np.isnan(q).any(1)]
    n = SH.normal(q) * [1, 0, 1]
    n = unit(n)
    n[0] = (0, 0, 1)
    y0 = q[:, 1] - 0.0016
    k = (0.35 + 0.65 * ramp(1.68, 1.95, q[:, 2]))[:, None]
    rows = []
    for out, t, dy in ((-0.0260, 0.0, 0.0030), (-0.0010, 0.0, 0.0010), (0.0018, 0.0, 0.0), (0.0032, 0.0, -0.0022), (0.0036, 0.0, -0.0060), (0.0052, 0.40, 0), (0.0064, 0.72, 0), (0.0052, 0.88, 0), (0.0012, 0.97, 0), (-0.0080, 1.0, 0), (-0.0600, 1.0, 0.0030)):
        r = q + n * (out * k if out > 0 else out)
        r[:, 1] = y0 + (0.2050 - y0) * t + dy
        rows.append(r)
    part = pk.loft(np.array(rows), False, deg=32)
    put(soup, 'satin_black', fk.facing(part, (0.2, 0, 1)), 'front')
    put(soup, 'satin_black', K.out_of(pk.polygon(np.array([r[-1] for r in rows]), (0.3, 0, -1))), 'front')


# ---------------------------------------------------------------------------------------------------- headlamps

LAMP_CHART = sk.Globe((0.30, 0.45, 1.56), 1, 0.8)
AHEAD, SIDE_AXIS = unit(np.array([0.10, 0.0, 1.0])), unit(np.array([0.30, 0.0, 1.0]))
BOWL = (np.array([0.4434, 0.6217, 1.9800]), 0.0500)                        # the inner reflector: its rim's middle and radius
RING, EYE = (np.array([0.5580, 0.6168, 1.9530]), 0.0395), 0.0285           # the projector: its ring's middle and radius, the lens' radius
SMALL = (np.array([0.6652, 0.6094, 1.8860]), 0.0275)                       # the outer lamp in its dark dish
SEAL = 0.0090                                                              # the black rubber round the lamp
WALL = sk.Curve((0.320, 1.9850), (0.4434, 1.9660), (0.5580, 1.9400), (0.6200, 1.9050), (0.6652, 1.8760), (0.7300, 1.8270))     # the housing's upright back: its z over x


def lamp_line(L):
    return sk.chain((L['lamp_top'], GAP), (L['lamp_side'], GAP), (L['lamp_low'], GAP), (L['lamp_in'], GAP))


def headlamp(soup, L):
    """
    A clear cover in a black rubber rim; behind it a silver box: its back stands upright and steps back outwards, under the
    cover's upper part it follows the cover. Three round lamps stand in it, the cover's flutes run along its top.
    """
    C = fk.closed(lamp_line(L))
    put(soup, 'rubber_seal', fk.bead(SH, fk.inset(SH, C, 0.0012 + SEAL / 2), SEAL, 0.0012, sink=0.0050), 'seals')
    cover = pk.panel(SH, LAMP_CHART, fk.loop_of(fk.inset(SH, C, SEAL + 0.0008), PANE), h=0.05, tol=0.0002, bend=1.6, turn=20)
    put(soup, 'lamp_cover', fk.lifted(cover, SH, -0.0006), 'lamp_cover')
    put(soup, 'lamp_frit', fk.band(SH, LAMP_CHART, fk.inset(SH, C, 0.0040), fk.inset(SH, C, SEAL + 0.0036), -0.0036))
    HB = sk.Body(lambda x, y, z: sk.smax(SH.f(x, y, z) + 0.0085, (z - WALL(np.clip(x, 0.32, 0.73))) * 0.94, 0.012))
    # its rim and its sides
    R0 = fk.inset(SH, C, SEAL + 0.0026)
    R0 = R0[::2]
    m = np.array([0.530, 0.620])
    seen = lambda q: HB.seen(q[:, 0], q[:, 1], 'z', 1, far=2.4)
    R1 = R0 - SH.normal(R0) * 0.0036
    Q = seen(m + (R1[:, :2] - m) * 0.985)
    put(soup, 'lamp_silver', K.into(pk.loft(np.array([R1, R1 + (Q - R1) * 0.06, R1 + (Q - R1) * 0.5, Q]), True, deg=50), (0.530, 0.620, 2.020)))
    edge = sk.Poly(Q[:, :2])

    def eye(c, r, ax):
        """a round hole in the box' back, seen along ax, 3 mm off its sides"""
        a = np.arange(56) * 2 * math.pi / 56
        e1 = unit(np.cross((0.0, 1.0, 0.0), ax))
        q = c + r * np.cos(a)[:, None] * e1 + r * np.sin(a)[:, None] * np.array([0, 1.0, 0])
        for _ in range(12):
            d = edge.sd(q[:, 0], q[:, 1], 0.3)
            q = np.where((d > -0.0030)[:, None], q + (c - q) * 0.03, q)
        p = HB.shoot(q + ax * 0.09, np.broadcast_to(-ax, q.shape), 0.0, 0.25, 80)
        return p[~np.isnan(p).any(1)]

    def onto(c, ax, r, h):
        """a funnel's far end: every point goes to the circle r round the axis"""
        def at(q):
            d = q - c
            d = d - (d @ ax)[:, None] * ax
            return c + unit(d) * r + ax * h
        return at
    e = [raw(0.0020) for _ in range(3)]
    (cb, rb), (cr, rr), (cs, rs) = BOWL, RING, SMALL
    holes = [fk.loop_of(eye(cb, rb + 0.0018, AHEAD), e[0]), fk.loop_of(eye(cr, rr + 0.0006, AHEAD), e[1]), fk.loop_of(eye(cs, 0.0350, SIDE_AXIS), e[2])]
    hs = pk.panel(HB, sk.Flat('z', 1, 2.4), fk.loop_of(Q, HOLE), holes, h=0.05, tol=0.0004, bend=3.0, turn=24)
    put(soup, 'lamp_silver', hs)
    # the inner lamp: a bowl of facets behind the cover's upright flutes, the capped bulb in its middle, a narrow bright rim
    put(soup, 'lamp_chrome', fk.turn([(rb + 0.0026, -0.0260), (rb + 0.0026, -0.0010), (rb + 0.0016, 0.0), (rb - 0.0002, 0.0), (rb - 0.0010, -0.0012)], cb, AHEAD, 52, deg=40)[:3])
    q = fk.turn([(rb - 0.0010, -0.0012), (0.0460, -0.0130), (0.0410, -0.0240), (0.0335, -0.0340), (0.0240, -0.0420), (0.0120, -0.0470), (0.0, -0.0480)], cb, AHEAD, 44, deg=60)
    e1, e2, _ = pk.basis(AHEAD)
    d = q[0] - cb
    put(soup, 'headlight', q[:3], uv=np.stack([0.5 + d @ e1 / (2 * rb), 0.25 + d @ e2 / (4 * rb)], 1))
    put(soup, 'lamp_chrome', fk.turn([(0.0095, -0.002), (0.0066, 0.004), (0.0060, 0.014), (0.0086, 0.0155), (0.0090, 0.0205), (0.0076, 0.0255), (0.0042, 0.0280), (0.0, 0.0285)], cb - AHEAD * 0.0475, AHEAD, 20, deg=50)[:3])
    # the projector: a tube, its broad bright ring, the dark ball of its lens
    put(soup, 'lamp_silver', fk.turn([(rr + 0.0030, -0.0300), (rr + 0.0008, -0.0060), (rr, 0.0006)], cr, AHEAD, 52, deg=40)[:3])
    put(soup, 'lamp_chrome', fk.turn([(rr, 0.0006), (rr - 0.0016, 0.0022), (rr - 0.0040, 0.0022), (EYE + 0.0034, -0.0034), (EYE + 0.0016, -0.0040)], cr, AHEAD, 52, deg=40)[:3])
    put(soup, 'lamp_dark', fk.turn([(EYE + 0.0016, -0.0040), (EYE + 0.0004, -0.0180), (EYE - 0.0004, -0.0200)], cr, AHEAD, 44, deg=40)[:3])
    p, n, t, uv = fk.polar_plate(cr - AHEAD * 0.0200, AHEAD, EYE, bulge=0.0160, rings=6, n=40)
    put(soup, 'headlight', (p, n, t), uv=fk.in_cell(uv, 0.0, 0.5, 1.0, 1.0))
    # the outer lamp: a dark dish, a bright ring and a small ball
    w, _ = pk.walls(hs.rings[3], e[2], onto(cs, SIDE_AXIS, 0.0320, -0.0260), rows=1)
    put(soup, 'lamp_dark', w)
    put(soup, 'lamp_dark', fk.turn([(0.0322, -0.0258), (rs - 0.0010, -0.0270)], cs, SIDE_AXIS, 44, deg=40)[:3])
    put(soup, 'lamp_chrome', fk.turn([(rs, -0.0280), (rs, 0.0002), (rs - 0.0014, 0.0016), (rs - 0.0030, 0.0016), (0.0206, -0.0040), (0.0194, -0.0044)], cs, SIDE_AXIS, 44, deg=40)[:3])
    put(soup, 'lens_ball', fk.polar_plate(cs - SIDE_AXIS * 0.0060, SIDE_AXIS, 0.0196, bulge=0.0090, rings=5, n=32))
    # the flutes on the cover's inside along its upper edge (their picture repeats every 12 cm: the strip is cut there)
    q = K.cut(L['lamp_top'], 0.372, 0.668)
    s = np.interp(q[:, 0], (0.372, 0.420, 0.560, 0.640, 0.668), (0.003, 0.020, 0.018, 0.013, 0.003))
    inn = fk.inward(SH, C)
    inn = np.array([inn[int(np.argmin(np.linalg.norm(C - v, axis=1)))] for v in q])
    band = [pk.snap(SH, q + inn * (SEAL + 0.0010 + s * k)[:, None]) for k in (0.0, 0.5, 1.0)]
    band = np.array([v - SH.normal(v) * d for v, d in zip(band, (0.0040, 0.0044, 0.0054))])
    at = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]) / 0.120
    for k in range(int(math.ceil(at[-1]))):
        j = np.flatnonzero((at >= k - 1e-9) & (at <= k + 1 + 0.12))
        if len(j) > 1:
            put(soup, 'lamp_flutes', K.wound(band[:, j], SH.normal(band[:, j]), pk.grid_tris(3, len(j))), uv=np.stack([np.tile(np.clip(at[j] - k, 0, 1), 3), np.repeat([1.0, 0.5, 0.0], len(j))], 1))


# ---------------------------------------------------------------------------------------------------- the tail

TAIL_CHART = sk.Globe((0.30, 0.66, -1.55), -1, 0.8)
ROUND = [(0.2620, 0.0470, 'lens_clear'), (0.3690, 0.0515, 'taillight'), (0.4790, 0.0530, 'taillight'), (0.5850, 0.0475, 'lens_amber')]       # the four round lenses: x, radius
ROUND_Y = 0.7890


def tail_lamps(soup, L):
    """a clear cover over a dark plate with four round lenses"""
    loop = sk.chain((L['tail_top'], GAP), (L['tail_out'], GAP), (L['tail_low'], GAP))
    C = fk.closed(loop)
    put(soup, 'rubber_seal', fk.bead(SH, fk.inset(SH, C, 0.0045), 0.0070, 0.0010, sink=0.0050), 'seals')
    cover = pk.panel(SH, TAIL_CHART, fk.loop_of(fk.inset(SH, C, 0.0078), PANE), h=0.05, tol=0.0002, bend=1.6, turn=20)
    put(soup, 'lamp_cover', fk.lifted(cover, SH, -0.0006), 'lamp_cover')
    low = fk.sunk(SH, 0.0065)
    e, holes, at = [], [], []
    for x, r, mat in ROUND:
        c = low.seen(np.array([x]), np.array([ROUND_Y]), 'z', -1, far=2.7)[0]
        ax = low.normal(c[None])[0]
        e1, e2, _ = pk.basis(ax)
        a = np.arange(56) * 2 * math.pi / 56
        q = c + r * (np.cos(a)[:, None] * e1 + np.sin(a)[:, None] * e2)
        q = low.shoot(q + ax * 0.05, np.broadcast_to(-ax, q.shape), 0.0, 0.12, 60)
        e.append(raw(0.0016))
        holes.append(fk.loop_of(q, e[-1]))
        at.append((c, ax, r, mat))
    plate = pk.panel(low, TAIL_CHART, fk.loop_of(pk.snap(low, fk.inset(SH, C, 0.0050)), HOLE), holes, h=0.018, tol=0.0004, bend=3.0, turn=26, lmax=0.018)
    put(soup, 'lamp_base', plate)
    for k, (c, ax, r, mat) in enumerate(at):
        def back(Q):
            d = Q - c
            d = d - (d @ ax)[:, None] * ax
            return c + unit(d) * (r - 0.0014) - ax * 0.0040
        w, _ = pk.walls(plate.rings[k + 1], e[k], back, rows=1)
        put(soup, 'lamp_base', w)
        put(soup, mat, fk.polar_plate(c - ax * 0.0040, ax, r - 0.0012, bulge=0.0045, rings=6, n=48))
    # the lock in the right lamp's inner corner
    c = SH.seen(np.array([-0.1930]), np.array([0.7580]), 'z', -1, far=2.7)[0]
    n = SH.normal(c[None])[0]
    put(soup, 'chrome', fk.turn([(0.0125, -0.002), (0.0122, 0.0016), (0.0108, 0.0026), (0.0088, 0.0020), (0.0082, 0.0006)], c, n, 28, deg=35)[:3], 'rear', both=False)
    put(soup, 'c_metal', fk.turn([(0.0082, 0.0006), (0.0074, 0.0014), (0.0, 0.0015)], c, n, 22, deg=35)[:3], 'rear', both=False)
    box(soup, 'satin_black', c + n * 0.0015, (0.0016, 0.0080, 0.0008), 0.0002, group='rear')


NOTCH = [(0.4000, 0.2850), (0.4300, 0.3000), (0.4520, 0.3350), (0.4750, 0.3560), (0.5100, 0.3640), (0.5500, 0.3570), (0.5850, 0.3340), (0.6050, 0.3000), (0.6250, 0.2740)]


def rear_bumper(soup, L):
    """the bumper with the plate's recess; on the car's left its lower edge is cut out over the exhaust"""
    n = sk.through(np.array(NOTCH), step=0.006)
    left = K.skinned(soup, P.rear_bumper(L, n), 'rear_bumper', both=False)
    right = P.rear_bumper(L)
    soup.add('paint', right, mirror=True, group='rear_bumper')
    c = left.P[left.T]
    near = lambda p: (p[..., 0] > 0.36) & (p[..., 0] < 0.66) & (p[..., 1] < 0.42)
    K.behind(soup, SH, left, near, 0.0150, both=False)
    for x in (0.0700, -0.0700):
        box(soup, 'satin_black', (x, 0.6690, -2.2890), (0.0440, 0.0080, 0.0180), 0.0010, group='rear')
        box(soup, 'lamp_window', (x, 0.6645, -2.2890), (0.0360, 0.0030, 0.0120), 0.0010, group='rear')


# "Supra", in our own strokes: millimetres right of the car's middle and over its base line, as seen from behind
SCRIPT = [[(402, 25), (398, 30), (388, 31), (377, 28), (373, 22), (380, 16), (391, 12), (394, 5), (386, 0), (372, 1), (362, 5)], [(403, 17), (399, 5), (404, 0), (413, 3), (421, 12)], [(424, 17), (420, 4), (424, 0), (430, 3)],
          [(439, 17), (433, 0), (429, -14)], [(436, 9), (445, 17), (453, 15), (454, 7), (447, 0), (436, 1)], [(466, 17), (461, 0)], [(463, 9), (471, 16), (480, 17)], [(505, 13), (496, 17), (487, 12), (485, 4), (491, 0), (500, 4), (507, 15)],
          [(508, 17), (504, 4), (509, 0), (522, 2), (538, 5)]]
STOP = ((-0.1550, 0.9180), (0.1550, 0.9450))


def hatch(soup, L):
    K.skinned(soup, P.hatch(L), 'hatch')
    # the high stop lamp in its black rim
    o = rounded_box(*STOP, 0.0130)
    ln = SH.seen(o[:, 0], o[:, 1], 'z', -1, far=2.7)
    put(soup, 'satin_black', fk.plaque(SH, BACK, fk.inset(SH, ln, -0.0040), 0.0008, 0.0010, bend=4.0), 'seals', both=False)
    p = fk.plaque(SH, BACK, ln, 0.0024, 0.0020, bend=4.0)
    put(soup, 'lens_red', p[:3], both=False, uv=boxed(p[0], *STOP))
    for q in SCRIPT:
        q = np.array(q, float) * 0.001
        K.stroke(soup, 'badge', SH, SH.seen(-q[:, 0], 0.8720 + q[:, 1], 'z', -1, far=2.7), 0.0046, 0.0014, step=0.0032)
    emblem(soup, SH.seen(np.array([0.0]), np.array([0.8550]), 'z', -1, far=2.7)[0], 0.0400)


# the rear wing, one closed body: its front and its rear edge from the foot (a point under the skin first) up the strut and
# across to the car's middle, points of one place together; how thick it is and how blunt its rear edge
WING_FRONT = [(0.6430, 0.8700, -1.6500), (0.6400, 0.9150, -1.6800), (0.6350, 0.9350, -1.7200), (0.6280, 0.9720, -1.8000), (0.6120, 1.0040, -1.8470), (0.5650, 1.0500, -1.9000), (0.5100, 1.0870, -1.9450), (0.4500, 1.1240, -1.9900),
              (0.4000, 1.1400, -2.0150), (0.3300, 1.1550, -2.0300), (0.2200, 1.1650, -2.0380), (0.1000, 1.1700, -2.0400), (0.0, 1.1710, -2.0400), (-0.1000, 1.1700, -2.0400)]
WING_REAR = [(0.5830, 0.8600, -2.0400), (0.5780, 0.9050, -2.0420), (0.5720, 0.9300, -2.0430), (0.5640, 0.9650, -2.0450), (0.5530, 1.0030, -2.0530), (0.5330, 1.0480, -2.0840), (0.5030, 1.0870, -2.1120), (0.4660, 1.1240, -2.1560),
             (0.4150, 1.1540, -2.2010), (0.3400, 1.1735, -2.2270), (0.2300, 1.1855, -2.2445), (0.1100, 1.1905, -2.2525), (0.0, 1.1915, -2.2550), (-0.1100, 1.1905, -2.2525)]
WING_THICK = [0.0600, 0.0540, 0.0490, 0.0450, 0.0420, 0.0400, 0.0370, 0.0340, 0.0300, 0.0270, 0.0250, 0.0250, 0.0250, 0.0250]
WING_BLUNT = [0.0360, 0.0320, 0.0290, 0.0260, 0.0250, 0.0240, 0.0220, 0.0190, 0.0160, 0.0140, 0.0135, 0.0130, 0.0130, 0.0130]


def spoiler(soup, L):
    t = np.concatenate([np.linspace(0, 1, 5), np.linspace(1, 9, 33)[1:], np.linspace(9, 12, 9)[1:]])
    A, B = spline(WING_FRONT, t), spline(WING_REAR, t)
    th, te = (sk.Curve(*zip(range(14), q))(t) for q in (WING_THICK, WING_BLUNT))
    along, chord = unit(np.gradient(0.5 * (A + B), axis=0)), B - A
    along[-1] = (-1, 0, 0)
    m = unit(np.cross(along, unit(chord)))
    m = m * np.where((m * (np.array([0.0, 0.98, -2.05]) - 0.5 * (A + B))).sum(1).sum() < 0, -1, 1)
    rows = []
    for a, d, inn, h, k in zip(A, chord, m, th, te):
        c = np.linalg.norm(d)
        o = sk.rounded([(0.0, 0.0), (c, 0.0), (c, k), (0.36 * c, h), (0.0, 0.72 * h)], [0.40 * h, 0.0040, 0.0040, 0.16, 0.30 * h], 6, same=True)
        s = o[:, 0] / c
        v = o[:, 1] - 0.0140 * s * (1 - s) * (1 - np.clip(o[:, 1] / h, 0, 1))                            # the outer face is a little convex
        rows.append(a + (o[:, 0] / c)[:, None] * d + v[:, None] * inn)
    V = np.array(rows)
    p = K.out_of(pk.loft(V, True, deg=40))
    # (what lies in the hatch is not needed)
    keep = (SH(p[0]) > -0.012)[p[2]].any(1)
    put(soup, 'paint', (p[0], p[1], p[2][keep]), 'spoiler')
    foot = K.meets(SH, V)
    part, uv = fk.shade_ring(SH, foot, w=0.0100, step=0.005)
    put(soup, 'paint', part, 'hatch', uv=uv)


# ---------------------------------------------------------------------------------------------------- glass

COWL = sk.Curve((0.0, 0.9010), (0.20, 0.9000), (0.40, 0.8965), (0.55, 0.8895), (0.65, 0.8815), (0.72, 0.8740), (0.76, 0.8690))      # where the cowl's rear edge lies on the windscreen


def screens(soup, L):
    """windscreen and rear window, the cowl between bonnet and windscreen"""
    xs = np.linspace(0.7300, 0.0, 50)
    foot = K.front_line(np.stack([xs, COWL(xs) - 0.0100], 1), HO, smooth=False)
    side = K.cut(L['screen'], lo=float(COWL(0.744)) - 0.0100, axis=1)
    H = np.vstack([side, foot[foot[:, 0] < side[-1, 0] - 0.004]])
    H[0, 0] = H[-1, 0] = 0.0

    def clear(b):
        """the clear part of the windscreen: its lower corners round, its lower edge just over the cowl"""
        half = b[b[:, 0] >= 0]
        half = half[np.argsort(-half[:, 1])]
        side = half[(half[:, 1] < 1.150) & (half[:, 1] > 0.945) & (half[:, 0] > 0.35)][::6, :2]
        up = b[(b[:, 1] >= 1.150)]
        up = up[np.argsort(-up[:, 0])][:, :2]
        k = np.polyfit(side[-6:, 1], side[-6:, 0], 1)
        low = [(x, float(COWL(x)) + 0.0130) for x in (0.60, 0.40, 0.20, 0.0)]
        yc = float(COWL(0.68)) + 0.0160
        o = np.vstack([up, (side * [-1, 1]), [(-np.polyval(k, yc), yc)], [(-x, y) for x, y in low], low[::-1][1:], [(np.polyval(k, yc), yc)], side[::-1]])
        r = [0.0] * (len(up) + len(side)) + [0.070] + [0.0] * 7 + [0.070] + [0.0] * len(side)
        o = np.array(sk.rounded(o, r, 8))
        q = HO.seen(o[:, 0], o[:, 1], 'z', 1, far=1.6)
        return sk.resample(np.vstack([q, q[:1]]), 0.012)[:-1]
    K.pane(soup, HO, Y, fk.full(H), lambda Q: 0.036 + 0.010 * ramp(1.170, 1.200, Q[:, 1]), top=1.180, within=clear)
    H = L['rear_glass'].copy()
    H[0, 0] = H[-1, 0] = 0.0
    K.pane(soup, SH, Y, fk.full(H), lambda Q: 0.026 + 0.022 * ramp(-1.600, -1.780, Q[:, 2]), top=1.150)
    # the cowl: a black tray that rises to the glass
    xs = np.unique(np.concatenate([np.linspace(-0.720, 0.720, 41), [-0.744, -0.734, 0.734, 0.744]]))
    ax = np.abs(xs)
    br = L['bonnet_rear']
    zf, yf = np.interp(ax, br[:, 0], br[:, 2]), np.interp(ax, br[:, 0], br[:, 1])
    y1 = COWL(ax)
    z1 = HO.seen(ax, y1, 'z', 1, far=1.4)[:, 2]
    row = lambda y, z: np.stack([xs, y, z], 1)
    yb = np.minimum(yf - 0.0240, y1 - 0.0100)
    rows = [row(yb, zf + 0.030), row(yb - 0.0010, zf + 0.004), row(yb + 0.30 * (y1 - yb), zf + 0.45 * (z1 - zf)), row(y1 - 0.0030, z1 + 0.0180), row(y1 + 0.0006, z1 + 0.0050), row(y1 + 0.0010, z1 - 0.0030)]
    put(soup, 'trim_plastic', fk.facing(pk.loft(np.array(rows), closed=False, deg=40), (0, 1, 0)), 'seals', both=False)
    # the seal under the bonnet's rear edge, black under the wing's rear tip and the pillar's foot
    q = sk.resample(br, 0.03)
    q = np.vstack([q[::-1] * [-1, 1, 1], q[1:]]) if q[0, 0] < q[-1, 0] else np.vstack([q * [-1, 1, 1], q[::-1][1:]])
    put(soup, 'rubber_seal', fk.facing(pk.loft(np.array([q + [0, -0.0035, 0.0040], q + [0, -0.0200, 0.0060], q + [0, -0.0420, 0.0160]]), False, deg=60), (0, 0, -1)), 'seals', both=False)
    put(soup, 'trim_plastic', fk.facing(pk.polygon(np.array([(0.560, 0.8380, 0.800), (0.7500, 0.8400, 0.700), (0.7850, 0.8360, 0.540), (0.7700, 0.8380, 0.480), (0.560, 0.8380, 0.480)])), (0, 1, 0)), 'seals')
    box(soup, 'rubber_seal', CORNER, (0.0120, 0.0100, 0.0200), 0.0030, group='seals', both=True)


CORNER = (0.7530, 0.8590, 0.5480)                                          # where the windscreen's rubber ends on the cowl


PILLAR = sk.Curve((0.860, -0.6555), (1.000, -0.6580), (1.100, -0.6600), (1.200, -0.6640))        # where the door's glass meets the quarter's, over the height


def side_glass(soup, L):
    """the door's glass and the quarter window, each in its own black surround"""
    inn, inq = fk.sunk(HO, 0.0055), fk.sunk(SH, 0.0045)
    side = lambda q, body: body.seen(q[:, 0], q[:, 1], 'x', 1, far=1.3)
    W0 = sk.through(np.array(S.WINDOW), step=0.004)
    top = W0[W0[:, 0] > -0.70]
    k = int(np.argmin(np.abs(top[:, 0] - PILLAR(top[:, 1]))))
    top = top[:k + 1]
    y1 = float(top[-1, 1])
    # the door's: the opening ahead of the pillar's line, drawn in by its weatherstrip
    yy = np.linspace(y1, float(S.BELT(-0.655)) + 0.004, 40)
    zz = np.linspace(-0.6500, 0.4180, 90)
    o = np.vstack([top, np.stack([PILLAR(yy) + 0.0040, yy], 1)[1:], np.stack([zz, S.BELT(zz) + 0.0040], 1)])
    o = fk.dense(o, 0.004)
    by = lambda Q: 0.0265 * ramp(0.004, 0.020, Q[:, 2] - PILLAR(Q[:, 1])) * ramp(0.010, 0.022, Q[:, 1] - S.BELT(Q[:, 2]))
    ring = side(o, HO)
    dg = fk.inset(HO, ring, by)
    dg = dg[(dg[:, 1] - S.BELT(dg[:, 2]) > 0.0030)]
    # the quarter's: the opening behind it, drawn in by 14 mm all round
    b = K.nearest(L['belt_q'], (None, None, -0.6560))
    rear = W0[W0[:, 0] < top[-1, 0]]
    low = sk.through(np.array(S.BELT_Q), step=0.004)
    low = low[low[:, 0] < PILLAR(low[:, 1])]
    yy = np.linspace(float(low[-1, 1]), y1, 40)
    o = fk.dense(np.vstack([rear, low[1:], np.stack([PILLAR(yy), yy], 1)[1:-1]]), 0.004)
    qg = fk.inset(SH, side(o, SH), lambda Q: 0.0140 + 0.0050 * (1 - ramp(0.0, -0.03, Q[:, 2] - PILLAR(Q[:, 1]))))
    glass = dict(h=0.12, tol=0.0004, bend=2.0, turn=22, lmax=0.07)
    put(soup, 'glass', pk.panel(inn, X, fk.loop_of(pk.snap(inn, dg), PANE), **glass), 'glass')
    put(soup, 'glass', pk.panel(inq, X, fk.loop_of(pk.snap(inq, qg), PANE), **glass), 'glass')
    put(soup, 'frit', fk.lifted(fk.band(inq, X, pk.snap(inq, fk.inset(SH, qg, 0.0010)), pk.snap(inq, fk.inset(SH, qg, 0.0230))), inq, -0.0045), 'seals')
    # the surrounds: from the opening in to the glass
    W = L['window']
    k = K.nearest(W, (None, None, float(PILLAR(y1))))
    rim = raw(0.0030, 0.006, flat=True)
    yy = np.linspace(W[k, 1], 0.8780, 30)
    joint = lambda body, d: side(np.stack([PILLAR(yy) + d, yy], 1), body)
    zz = np.linspace(-0.6500, 0.4700, 90)
    belt = K.side_line(np.stack([zz, S.BELT(zz) - 0.0110], 1), HO, smooth=False)
    o = np.vstack([W[:k], joint(HO, 0.0014), belt])
    p = pk.panel(HO, X, fk.loop_of(o, HOLE), [fk.loop_of(fk.inset(HO, pk.snap(HO, dg), 0.0045), rim)], h=0.09, tol=0.0004, bend=4.0, turn=26)
    put(soup, 'satin_black', fk.lifted(p, HO, -0.0014), 'seals')
    bq = L['belt_q']
    o = np.vstack([W[k:], bq[(bq[:, 2] < -0.6660)][1:], joint(SH, -0.0014)[::-1]])
    p = pk.panel(SH, X, fk.loop_of(o, HOLE), [fk.loop_of(fk.inset(SH, pk.snap(SH, qg), 0.0045), rim)], h=0.09, tol=0.0004, bend=4.0, turn=26)
    put(soup, 'satin_black', fk.lifted(p, SH, -0.0010), 'seals')
    yy = np.linspace(W[k, 1] + 0.012, 0.8720, 30)
    under(soup, HO, joint(HO, 0.0), 0.0120, 0.0062, 'satin_black', 'seals')
    # the weatherstrip on the rail, the moulding along the door's upper edge
    rail = W[(W[:, 1] > 0.915) & (W[:, 2] > -0.975)]
    put(soup, 'rubber_seal', fk.bead(HO, K.shifted(rail[rail[:, 2] > -0.640], HO, 0.0085), 0.0150, 0.0030, closed=False, sink=0.002), 'seals')
    b = L['belt'][(L['belt'][:, 2] < 0.436) & (L['belt'][:, 2] > -0.650)]
    b = sk.resample(b, 0.02)
    zz = b[:, 2]
    rise = 0.0055 - 0.0035 * ramp(0.400, 0.436, zz)
    a = K.side_line(np.stack([zz, S.BELT(zz) + rise], 1), HO, smooth=False)
    a = a[np.clip(np.searchsorted(-a[:, 2], -zz), 0, len(a) - 1)] + [0, 0.0, 0]
    n = HO.normal(a)
    put(soup, 'rubber_seal', fk.facing(pk.loft(np.array([b - [0.0012, 0.0060, 0], b - [0.0014, 0.0022, 0], 0.5 * (a + b) + [0, 0.0004, 0], a + n * 0.0006, a - n * 0.0040]), False, deg=70), (0.6, 0.8, 0)), 'seals')
    # its foot between the pillar and the door's upper edge
    zz = np.array([0.4660, 0.4570, 0.4480, 0.4390, 0.4290, 0.4190])
    foot = [np.stack([zz, y], 1) for y in (np.full(6, 0.8652), 0.5 * (0.8652 + np.array([0.8662, 0.8692, 0.8716, 0.8728, 0.8732, 0.8732])), np.array([0.8662, 0.8692, 0.8716, 0.8728, 0.8732, 0.8732]))]
    foot = np.array([side(q, SH) + [0.0022, 0, 0] for q in foot])
    put(soup, 'rubber_seal', fk.facing(pk.loft(foot, False, deg=70), (1.0, 0.3, 0)), 'seals')
    zz = np.linspace(-0.6440, 0.3950, 60)
    m = K.side_line(np.stack([zz, S.BELT(zz) + 0.0080], 1), HO, smooth=False)
    put(soup, 'rubber_seal', fk.calm(fk.bead(HO, m, 0.0190, 0.0050, closed=False, sink=0.006, deg=60), HO), 'seals')


# ---------------------------------------------------------------------------------------------------- the sides' small parts

HANDLE = [(-0.4060, 0.7410), (-0.4110, 0.7500), (-0.4270, 0.7580), (-0.4560, 0.7640), (-0.5000, 0.7690), (-0.5600, 0.7705), (-0.6200, 0.7692), (-0.6480, 0.7652), (-0.6625, 0.7570), (-0.6680, 0.7460), (-0.6645, 0.7345), (-0.6520, 0.7255),
          (-0.6200, 0.7160), (-0.5600, 0.7133), (-0.5000, 0.7135), (-0.4540, 0.7170), (-0.4250, 0.7245), (-0.4100, 0.7325)]
GRIP = [(-0.4185, 0.7410), (-0.4240, 0.7480), (-0.4400, 0.7533), (-0.4700, 0.7573), (-0.5100, 0.7595), (-0.5600, 0.7598), (-0.5810, 0.7592), (-0.5885, 0.7545), (-0.5905, 0.7440), (-0.5890, 0.7310), (-0.5810, 0.7220), (-0.5600, 0.7190), (-0.5100, 0.7188),
        (-0.4700, 0.7210), (-0.4400, 0.7270), (-0.4245, 0.7345)]            # the opening behind the lever


def door(soup, L):
    """the door with its handle: an oval plate 6 mm proud, the lever over its opening, the lock behind it"""
    seen = lambda body, q: body.seen(q[:, 0], q[:, 1], 'x', 1, far=1.3)
    B4 = fk.sunk(SH, -0.0062)
    o, h = (fk.dense(sk.through(q, step=0.003, closed=True), 0.0036) for q in (HANDLE, GRIP))
    K.skinned(soup, P.door(L, [fk.loop_of(fk.inset(SH, seen(SH, h), -0.0022), HOLE)]), 'door')
    e = raw(0.0024, 0.0070), raw(0.0018, 0.0090)
    d = pk.panel(B4, X, fk.loop_of(seen(B4, o), e[0]), [fk.loop_of(seen(B4, h), e[1])], h=0.03, tol=0.0003, bend=1.6, turn=16, lmax=0.03, lmin=0.004)
    put(soup, 'paint', d, 'door')
    part, uv = fk.shade_ring(SH, seen(SH, o), w=0.0095, step=0.004, k=1.0)
    put(soup, 'paint', part, 'door', uv=uv)
    c = np.array([-0.5080, 0.7410])

    def dish(k, t):
        def at(Q):
            q = c + (Q[:, [2, 1]] - c) * k
            r = seen(SH, q)
            return r - SH.normal(r) * t
        return at
    q0 = d.rings[1]['P']
    rows = [q0] + [dish(k, t)(q0) for k, t in ((0.985, 0.0060), (0.93, 0.0140), (0.76, 0.0190), (0.40, 0.0200))]
    put(soup, 'paint', fk.facing(pk.loft(np.array(rows), True, deg=60), (1, 0, 0)), 'door')
    put(soup, 'paint', fk.facing(pk.polygon(rows[-1]), (1, 0, 0)), 'door')
    # the bar
    zz = np.linspace(-0.5880, -0.4220, 22)
    at = (-0.588, -0.550, -0.500, -0.450, -0.422)
    yc = np.interp(zz, at, (0.7455, 0.7455, 0.7453, 0.7432, 0.7412))
    a = np.interp(zz, at, (0.0122, 0.0122, 0.0116, 0.0092, 0.0056))
    out = sk.Curve((-0.588, 0.0066), (-0.575, 0.0090), (-0.550, 0.0104), (-0.500, 0.0110), (-0.460, 0.0096), (-0.436, 0.0062), (-0.422, 0.0020))(zz)
    q = SH.seen(zz, yc, 'x', 1, far=1.3)
    n = SH.normal(q)
    v = unit(np.array([0, 1.0, 0]) - n * n[:, 1:2])
    rows = [p + v_ * o_[:, :1] + n_ * o_[:, 1:] for p, v_, n_, o_ in ((q[i], v[i], n[i], sk.rounded([(-a[i], out[i] - 0.0100), (a[i], out[i] - 0.0100), (a[i], out[i]), (-a[i], out[i])], [0.0030, 0.0030, 0.0042, 0.0042], 4, same=True)) for i in range(len(zz)))]
    put(soup, 'paint', K.out_of(pk.loft(np.array(rows), True, caps=(True, True), deg=50)), 'door')
    # the lock
    p = B4.seen(np.array([-0.6190]), np.array([0.7455]), 'x', 1, far=1.3)[0]
    n = SH.normal(p[None])[0]
    put(soup, 'paint', fk.turn([(0.0118, -0.0008), (0.0112, 0.0010), (0.0098, 0.0012), (0.0090, 0.0002)], p, n, 26, deg=60, up=(0, 1, 0))[:3], 'door')
    put(soup, 'c_metal', fk.turn([(0.0090, 0.0002), (0.0080, -0.0010), (0.0, -0.0008)], p, n, 26, deg=40, up=(0, 1, 0))[:3], 'door')
    box(soup, 'satin_black', p + n * 0.0002, (0.0010, 0.0080, 0.0022), 0.0002, both=True, group='seals')


def cover(soup, L):
    """the cover behind the door, the dish that runs on into the intake, the black hole"""
    K.skinned(soup, P.cover(L), 'cover')
    Q, N = P.scoop()
    put(soup, 'paint', K.wound(Q, N, pk.grid_tris(len(Q), Q.shape[1], False, True)), 'cover')
    c = Q[-1].mean(0)
    far = c + (Q[-1] - c) * 0.96 + [-0.0550, 0.0, -0.0220]
    put(soup, 'satin_black', K.into(pk.loft(np.array([Q[-1], far]), True, deg=40), c - [0.02, 0, 0]), 'front')
    put(soup, 'u_seal', fk.facing(pk.polygon(far), (1, 0, 0)), 'front')


REFLECTOR = ((-1.9600, 0.5050), (-1.8100, 0.5430))


def quarter(soup, L):
    """rear wing, pillar and roof; on the right with the fuel lid and the aerial, a red marker on both sides"""
    K.skinned(soup, P.quarter(L), 'quarter', both=False)
    o = np.array(S.FUEL)
    line = K.side_line(np.vstack([o, o[:1]]), SH)
    soup.add('paint', P.quarter(L, [[(line, GAP)]]), mirror=True, group='quarter')
    soup.add('paint', pk.panel(SH, P.SIDE_CHART, [(line, GAP)]), mirror=True, group='quarter')
    K.gap_backs(soup, [(SH, np.vstack([line, line[1:3]]))])
    o = rounded_box(*REFLECTOR, 0.0120)
    ln = SH.seen(o[:, 0], o[:, 1], 'x', 1, far=1.3)
    part, uv = fk.shade_ring(SH, ln, step=0.003)
    put(soup, 'paint', part, 'quarter', uv=uv)
    p = fk.plaque(SH, X, ln, 0.0042, 0.0032, seg=2, bend=4.0)
    put(soup, 'lens_reflex', p[:3], uv=boxed(p[0], *REFLECTOR, 2, 1))
    # the aerial (its mast is down): a black foot with a stub
    c = SH.seen(np.array([-1.9000]), np.array([0.8350]), 'x', 1, far=1.3)[0] * [-1, 1, 1]
    n = SH.normal(c[None])[0]
    put(soup, 'satin_black', fk.turn([(0.0150, -0.002), (0.0148, 0.0030), (0.0120, 0.0085), (0.0070, 0.0120), (0.0, 0.0125)], c, n, 26, up=(0, 0, 1), deg=60, sx=0.80, sy=1.45)[:3], 'rear', both=False)
    u = unit(np.array([-0.05, 1.0, -0.02]))
    put(soup, 'satin_black', fk.turn([(0.0052, 0.0040), (0.0050, 0.0200), (0.0036, 0.0230), (0.0, 0.0232)], c, u, 14, deg=50)[:3], 'rear', both=False)


# ---------------------------------------------------------------------------------------------------- bonnet, mirrors

def bonnet(soup, L):
    K.skinned(soup, P.bonnet(L), 'bonnet')
    for x, z in ((-0.2370, 0.8290), (0.3310, 0.8020)):                      # the washers' nozzles
        c = LO.seen(np.array([x]), np.array([z]), 'y', 1, far=1.6)[0]
        n = LO.normal(c[None])[0]
        put(soup, 'satin_black', fk.turn([(0.0088, -0.001), (0.0086, 0.0028), (0.0070, 0.0056), (0.0036, 0.0070), (0.0, 0.0073)], c, n, 22, up=(0, 0, 1), deg=70, sx=1.25, sy=0.95)[:3], 'front', both=False)
        a = np.arange(24) * math.pi / 12
        part, uv = fk.shade_ring(LO, c + np.stack([0.0118 * np.cos(a), 0 * a, 0.0092 * np.sin(a)], 1), w=0.0070, step=0.003, k=0.7)
        put(soup, 'paint', part, 'bonnet', uv=uv, both=False)


# fitted to its outlines in six photos (n14, r11, n07 from the front, r12, n01 from the side, n06 the opening from behind)
MIRROR_RIM = [(-0.0770, 0.9041), (-0.0722, 0.8855), (-0.0593, 0.8714), (-0.0412, 0.8651), (-0.0218, 0.8654), (-0.0024, 0.8660), (0.0169, 0.8668), (0.0363, 0.8684), (0.0556, 0.8702), (0.0748, 0.8729), (0.0940, 0.8755), (0.1128, 0.8799),
              (0.1286, 0.8909), (0.1392, 0.9069), (0.1430, 0.9258), (0.1430, 0.9452), (0.1371, 0.9633), (0.1212, 0.9737), (0.1019, 0.9752), (0.0826, 0.9759), (0.0632, 0.9766), (0.0438, 0.9771), (0.0244, 0.9770), (0.0051, 0.9763),
              (-0.0143, 0.9753), (-0.0337, 0.9743), (-0.0527, 0.9714), (-0.0682, 0.9601), (-0.0763, 0.9428), (-0.0770, 0.9235)]
# the arm the housing runs out to at its inner end: its middle and half widths (across, along the car) over the height
ARM_X = sk.Curve((0.868, 0.8328), (0.885, 0.8427), (0.905, 0.8475), (0.935, 0.8520), (0.965, 0.8548))
ARM_Z = sk.Curve((0.868, 0.3249), (0.885, 0.3192), (0.905, 0.3108), (0.935, 0.3001), (0.965, 0.2897))
ARM_A = sk.Curve((0.868, 0.0233), (0.885, 0.0313), (0.905, 0.0310), (0.935, 0.0283), (0.965, 0.0241))
ARM_C = sk.Curve((0.868, 0.0338), (0.885, 0.0325), (0.905, 0.0309), (0.935, 0.0284), (0.965, 0.0295))
JOINT = lambda x, z: 0.8709 - 0.34 * (x - 0.8343) + 0.33 * (z - 0.3265)     # the joint between housing and foot (its height)
# the foot's outline on the door: from its front inner corner along the outer side to the tip, back along the shoulder's top
FOOT = [(0.8120, 0.8606, 0.3880), (0.8275, 0.8450, 0.3935), (0.8345, 0.8290, 0.3760), (0.8393, 0.8156, 0.3425), (0.8411, 0.8120, 0.3250), (0.8408, 0.8118, 0.3110), (0.8388, 0.8145, 0.2910), (0.8364, 0.8180, 0.2740), (0.8320, 0.8256, 0.2570),
        (0.8260, 0.8380, 0.2500), (0.8060, 0.8635, 0.2750), (0.7970, 0.8660, 0.3100), (0.8000, 0.8655, 0.3500)]


def _housing():
    deep = sk.Curve((-0.100, 0.0869), (-0.060, 0.0940), (0.000, 0.0999), (0.040, 0.0989), (0.070, 0.0776), (0.095, 0.0349), (0.140, 0.0349))
    h = fk.Housing(sk.through(np.array(MIRROR_RIM), step=0.005, closed=True), lambda w, y: deep(np.clip(w, -0.110, 0.135)), math.radians(24.9), (0.9001, 0.2247), (0.0, 0.9209), full=1.55)
    dome = h.body.f

    def arm(x, y, z):
        y_ = np.clip(y, 0.850, 0.975)
        a, c = ARM_A(y_), ARM_C(y_)
        q = np.sqrt(((x - ARM_X(y_)) / a) ** 2 + ((z - ARM_Z(y_)) / c) ** 2 + 1e-9)
        return sk.smax((q - 1) * np.minimum(a, c), y - 0.9620, 0.020)
    h.body = sk.Body(lambda x, y, z: sk.smin(dome(x, y, z), sk.smax(arm(x, y, z), 0.8440 - y, 0.004), 0.030))
    return h


MIRROR = _housing()


def mirrors(soup, L):
    """the housing swoops down at its inner end to a joint; the foot under it is a collar that spreads onto the door's shoulder, drawn out rearwards"""
    a = np.arange(40) * 2 * math.pi / 40
    body = MIRROR.body

    def march(o, d, far):
        """the first place where the rays from o (inside) along d leave the housing"""
        s = np.linspace(0, far, 80)
        f = np.stack([body(o + d * v) for v in s])
        k = np.argmax(f > 0, 0)
        ok = (f > 0).any(0)
        lo, hi = s[np.maximum(k - 1, 0)], s[k]
        for _ in range(24):
            m = 0.5 * (lo + hi)
            up = body(o + d * m[:, None]) > 0
            lo, hi = np.where(up, lo, m), np.where(up, m, hi)
        return np.where(ok[:, None], o + d * hi[:, None], np.nan)

    def ring(out):
        y = np.full(40, 0.8709)
        for _ in range(6):
            q = np.stack([ARM_X(y) + (ARM_A(y) + out) * np.cos(a), y, ARM_Z(y) + (ARM_C(y) + out) * np.sin(a)], 1)
            y = np.clip(JOINT(q[:, 0], q[:, 2]), 0.852, 0.890)
        return q
    c = ring(0.0).mean(0)
    # the neck: from 4 mm under the joint up to where the housing's skin begins, as one patch
    low = ring(-0.0020) - [0, 0.0040, 0]
    o = np.array([float(ARM_X(0.8890)), 0.8890, float(ARM_Z(0.8890))])
    d = unit(ring(0.0) - c)
    top = march(np.broadcast_to(o, d.shape), d, 0.052)
    under_ = march(o + d * 0.050, np.broadcast_to([0, -1.0, 0], d.shape), 0.045)
    top = np.where(np.isnan(top), under_, top)
    for _ in range(2):
        top = pk.snap(body, 0.25 * np.roll(top, 1, 0) + 0.5 * top + 0.25 * np.roll(top, -1, 0))
    V = np.array([low] + [pk.snap(body, ring(0.0) + (top - ring(0.0)) * k) for k in (0.0, 0.25, 0.5, 0.75, 1.0)])
    put(soup, 'paint', K.wound(V, body.normal(V.reshape(-1, 3)).reshape(V.shape), pk.grid_tris(len(V), 40, False, True)), 'mirror')
    fk.add_housing(soup, MIRROR, chart=sk.Globe((0.934, 0.9230, 0.2440), 1, 0.13), holes=[fk.loop_of(top, pk.CUT)], tol=0.0005, turn=26.0, bend=2.8)
    # its rim lies round the arm; under it the collar runs down to its outline on the door, a little hollow on the way
    J = ring(0.0010) - [0, 0.0010, 0]
    B = sk.through(np.array(FOOT), step=0.002, closed=True)
    b0, j0 = np.array([0.8190, 0.3220]), J.mean(0)[[0, 2]]
    b = np.arctan2((B[:, 2] - b0[1]) / 0.0715, (B[:, 0] - b0[0]) / 0.0220)
    j = np.arctan2((J[:, 2] - j0[1]) / 0.0335, (J[:, 0] - j0[0]) / 0.0243)
    k = np.argsort(b)
    b, B = b[k], B[k]
    B = np.stack([np.interp(j, np.concatenate([b - 2 * math.pi, b, b + 2 * math.pi]), np.tile(B[:, i], 3)) for i in range(3)], 1)
    B = pk.snap(SH, B)
    n = SH.normal(B)
    rows = [ring(-0.0020), ring(0.0004), J]
    for t in (0.10, 0.26, 0.44, 0.62, 0.80, 0.93, 1.0):
        rows.append(np.stack([J[:, 0] + (B[:, 0] - J[:, 0]) * t ** 1.6, J[:, 1] + (B[:, 1] - J[:, 1]) * t, J[:, 2] + (B[:, 2] - J[:, 2]) * t ** 1.6], 1))
    rows.append(B - n * 0.0050)
    V = np.array(rows)
    p = K.out_of(pk.loft(V, True, deg=60))
    v = np.interp(JOINT(p[0][:, 0], p[0][:, 2]) - p[0][:, 1], (0.0006, 0.0100), pk.seam_v([pk.HALF + 0.0002, pk.SEAM]))
    put(soup, 'paint', p, 'mirror', uv=np.stack([np.ones(len(v)), v], 1))
    part, uv = fk.shade_ring(SH, B, w=0.0085, step=0.004)
    put(soup, 'paint', part, 'door', uv=uv)


# ---------------------------------------------------------------------------------------------------- wipers, plates, gaps

def wipers(soup, L):
    K.wiper(soup, HO, 'z', 1, (-0.4050, 0.9030), (0.0600, 0.9150), (-0.4610, 0.8860, 0.6640), far=1.8)
    K.wiper(soup, HO, 'z', 1, (0.2700, 0.9130), (0.7000, 0.9020), (0.1020, 0.9040, 0.7380), far=1.8)
    c = SH.seen(np.array([-0.2550]), np.array([-1.8480]), 'y', 1, far=1.6)[0]
    n = SH.normal(c[None])[0]
    K.wiper(soup, SH, 'y', 1, (-0.2350, -1.7400), (-0.5150, -1.5700), c + n * 0.0110, far=1.6)
    put(soup, 'satin_black', fk.turn([(0.0220, -0.002), (0.0215, 0.0100), (0.0180, 0.0165), (0.0090, 0.0190), (0.0, 0.0195)], c, n, 24, deg=50)[:3], 'wipers', both=False)


def plates(soup, L):
    K.plate(soup, (0.0, 0.4450, 2.2385), 1, -6.0, bracket=0.018)
    K.plate(soup, (0.0, 0.5720, -2.2905), -1, 0.0, bracket=0.010)


def gap_backs(soup, L):
    ring = lambda *names: (lambda q: np.vstack([q, q[1:4]]))(np.vstack([L[k][:-1] for k in names]))
    lamp, tail = ring('lamp_top', 'lamp_side', 'lamp_low', 'lamp_in'), ring('tail_top', 'tail_out', 'tail_low')
    lines = [(SH, L[k]) for k in ('foot', 'hatch_front', 'hatch_side', 'quarter_joint', 'bonnet_side')] + [(LO, L['bonnet_rear'])]
    lines += [(SH, K.cut(L[k], lo=S.SILL_LOW + 0.010, axis=1)) for k in ('joint', 'sill_end')]
    lines += [(SH, L['door'], (0.009, 0.009), 0.012), (SH, L['stern_joint'], (0.0, 0.009), 0.012), (SH, K.cut(L['hatch_low'], lo=0.0)), (SH, L['wing_gap'], (-0.012, 0.0))]
    lines += [(SH, lamp, (0.0, 0.0), 0.010), (SH, tail, (0.0, 0.0), 0.010)]
    K.gap_backs(soup, lines, stops=(lamp, tail))


PARTS = {f.__name__: f for f in (front_bumper, chin, headlamp, tail_lamps, rear_bumper, hatch, spoiler, screens, side_glass, door, cover, quarter, bonnet, mirrors, wipers, plates, gap_backs)}

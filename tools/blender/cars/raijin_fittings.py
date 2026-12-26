"""
What sits in and on the Impreza WRX STI's skin (raijin_panels): the grille and its frame, the openings, lamps, the bonnet's
scoop, the rear wing, glass, handles, mirrors, wipers, plates. Places are read off the photographs through their solved
cameras (docs/ASSETS.md; raijin_surface says how). Frame: that of raijin_surface.

Every function takes (soup, L): the parts so far and the lines of raijin_panels.lines().
"""
import math

import numpy as np

import fitkit as fk
import panelkit as pk
import raijin_panels as P
import raijin_surface as S
import skinkit as K
import surfkit as sk
from panelkit import raw, unit
from skinkit import GAP, HOLE, PANE, box, boxed, put, under

SH, LO, HO = S.SHELL, S.LOWER, S.HOUSE
ramp = sk.ramp
X, Y, BACK = sk.Flat('x'), sk.Flat('y'), sk.Flat('z', -1)
arr = lambda *v: np.array(v, float)


def spline(pts, t):
    """smooth curves through points told by their number: two lines whose points belong together stay together"""
    Q = np.array(pts, float)
    return np.stack([sk.Curve(*zip(range(len(Q)), Q[:, k]))(t) for k in range(Q.shape[1])], 1)


def ahead(q, body=LO):
    q = np.asarray(q, float)
    return body.seen(q[:, 0], q[:, 1], 'z', 1, far=2.7)


def behind(q, body=SH):
    q = np.asarray(q, float)
    return body.seen(q[:, 0], q[:, 1], 'z', -1, far=2.7)


def aside(q, body=SH):
    q = np.asarray(q, float)
    return body.seen(q[:, 0], q[:, 1], 'x', 1, far=1.3)


def patch(V, look=None):
    """rows × columns of points as a smooth patch with their own normals; look: a point it looks away from"""
    V = np.asarray(V, float)
    N = unit(np.cross(np.gradient(V, axis=0), np.gradient(V, axis=1)))
    if look is not None and (N * (V - np.asarray(look, float))).sum() < 0:
        N = -N
    return K.wound(V, N, pk.grid_tris(*V.shape[:2]))


def from_middle(q):
    """a line across the car's middle, begun exactly in it"""
    q = np.asarray(q, float)
    k = int(np.argmax(q[:, 0] > 1e-6))
    if k == 0:
        return np.vstack([q[0] * [0, 1, 1], q])
    a, b = q[k - 1], q[k]
    m = a + (b - a) * (-a[0] / (b[0] - a[0]))
    m[0] = 0.0
    return np.vstack([m, q[k:]])


def around_(o, c, s, n=72):
    """a closed outline (2 columns) told by its angle round c, measured in shares of s: outlines of equal counts whose points belong together"""
    d = (np.asarray(o, float) - c) / s
    a, r = np.arctan2(d[:, 1], d[:, 0]), np.hypot(d[:, 0], d[:, 1])
    i = np.argsort(a)
    a, r = a[i], r[i]
    t = np.arange(n) * 2 * math.pi / n - math.pi
    q = np.interp(t, np.concatenate([a - 2 * math.pi, a, a + 2 * math.pi]), np.tile(r, 3))
    return np.asarray(c, float) + np.stack([np.cos(t), np.sin(t)], 1) * q[:, None] * s


def drawn(soup, body, line, gap=0.0021, w=0.010, group='', both=True):
    """a joint drawn on the paint along an open line on a body"""
    q = sk.resample(line, 0.012)
    n = body.normal(q)
    part, uv = fk.seam_strip(q + n * 0.0010, n, w, gap)
    put(soup, 'paint', part, group, both, uv=uv)


# ---------------------------------------------------------------------------------------------------- the front bumper, the grille

# the painted frame round the grille: points of its outer fold and of its hole that belong together (x, y), how much deeper the hole lies
FRAME = [((0.3140, 0.6530), (0.3000, 0.6460), 0.0200), ((0.3250, 0.6420), (0.3130, 0.6370), 0.0200), ((0.3430, 0.6250), (0.3220, 0.6220), 0.0200), ((0.3580, 0.6000), (0.3300, 0.6000), 0.0200), ((0.3710, 0.5720), (0.3330, 0.5750), 0.0190),
         ((0.3755, 0.5570), (0.3320, 0.5610), 0.0170), ((0.3690, 0.5470), (0.3230, 0.5525), 0.0150), ((0.3450, 0.5430), (0.2950, 0.5490), 0.0130), ((0.2500, 0.5425), (0.2200, 0.5490), 0.0120), ((0.0, 0.5425), (0.0, 0.5490), 0.0120),
         ((-0.05, 0.5425), (-0.05, 0.5490), 0.0120)]
MESH_Z = sk.Curve((0.0, 2.0700), (0.10, 2.0665), (0.20, 2.0560), (0.27, 2.0440), (0.34, 2.0280))      # where the mesh stands


def front_bumper(soup, L):
    b = K.skinned(soup, P.front_bumper(L), 'front_bumper')
    r = b.rings
    # the frame: a broad face that leans back into the grille's hole
    t = np.linspace(0, len(FRAME) - 1, 400)
    E, H = spline([a for a, _, _ in FRAME], t), spline([(*h, d) for _, h, d in FRAME], t)

    def hole(Q):
        k = np.argmin(np.linalg.norm(Q[:, None, :2] - E[None], axis=2), 1)
        p = ahead(np.stack([np.maximum(H[k, 0], 0), H[k, 1]], 1))
        return p - np.stack([0 * k, 0 * k, H[k, 2]], 1)
    w, far = pk.walls(r[0], P.GRILLE_RIM, hole, rows=2)
    put(soup, 'paint', w, 'front_bumper')
    far = np.asarray(far)
    back = np.stack([far[:, 0] * 0.99, far[:, 1] + 0.002 * np.sign(0.60 - far[:, 1]), MESH_Z(far[:, 0]) - 0.0040], 1)
    put(soup, 'satin_black', K.into(pk.loft(np.array([far, far + (back - far) * 0.2, back]), False, deg=40), (0.0, 0.600, 2.30)), 'front')
    q = sk.resample(from_middle(L['grille_top']), 0.03)                      # under the bonnet's edge
    q[0, 0] = 0.0
    put(soup, 'satin_black', fk.facing(pk.loft(np.array([q + [0, -0.0030, -0.0060], np.stack([q[:, 0], q[:, 1] - 0.0010, MESH_Z(q[:, 0]) - 0.004], 1)]), False), (0, -1, 0)), 'front')
    put(soup, 'mesh', fk.tiled(-0.340, 0.340, 0.540, 0.664, (0.088, 0.088), lambda u, v: np.stack([u, v, MESH_Z(np.abs(u))], -1), (0, 0, 1)), 'front', both=False)
    # its emblem: an oval ring round a smaller one on a dark field, nothing written; a small red plate at the left end
    c, n = arr(0.0, 0.6080, 2.0830), unit(arr(0.0, 0.10, 1.0))
    ring = lambda a, w_, h: [(a, -0.012), (a, h), (a - 0.0008, h + 0.0007), (a - w_ + 0.0008, h + 0.0007), (a - w_, h), (a - w_, 0.0)]
    put(soup, 'badge', fk.turn(ring(0.0530, 0.0042, 0.0024), c, n, 48, deg=35, sy=0.51, like={1: 2, 3: 2})[:3], 'badge', both=False)
    put(soup, 'badge_blue', fk.turn([(0.0492, 0.0010), (0.0300, 0.0022), (0.0, 0.0026)], c, n, 40, deg=60, sy=0.47)[:3], 'badge', both=False)
    put(soup, 'badge', fk.turn(ring(0.0230, 0.0036, 0.0036), c, n, 32, deg=35, sy=0.46, like={1: 2, 3: 2})[:3], 'badge', both=False)
    place = lambda u, v, h: np.stack([0.2650 + u + 0.32 * v, 0.6080 + v, MESH_Z(0.265 + u) + 0.0100 + h], -1)
    for o, mat, h in (([(-0.030, -0.0120), (0.030, -0.0120), (0.030, 0.0120), (-0.030, 0.0120)], 'badge', 0.0020), ([(-0.027, -0.0092), (0.027, -0.0092), (0.027, 0.0092), (-0.027, 0.0092)], 'badge_red', 0.0030)):
        put(soup, mat, fk.prism(np.array(sk.rounded(o, 0.0030, 3)), -0.0100, h, place, r=0.0008, seg=1), 'badge', both=False)
    # the mouth: painted sides, then black; a blade across it before the coolers
    w, far = pk.walls(r[0], P.MOUTH_RIM, lambda Q: np.stack([Q[:, 0] * 0.975, 0.3725 + (Q[:, 1] - 0.3725) * 0.945, Q[:, 2] - 0.030], 1), rows=2)
    put(soup, 'paint', w, 'front_bumper')
    zc = 2.0200
    back = np.stack([far[:, 0] * 0.97, 0.3725 + (far[:, 1] - 0.3725) * 0.96, np.full(len(far), zc)], 1)
    put(soup, 'trim_plastic', K.into(pk.loft(np.array([far, far + (back - far) * 0.15, back]), False, deg=40), (0.0, 0.3725, 2.10)), 'front')
    put(soup, 'core', fk.tiled(-0.365, 0.365, 0.290, 0.455, (0.080, 0.080), lambda u, v: np.stack([u, v, np.full(np.shape(u), zc + 0.001)], -1), (0, 0, 1)), 'front', both=False)
    xs = np.linspace(-0.3600, 0.3600, 31)
    for y, h, d in ((0.3700, 0.0100, 0.040), (0.3150, 0.0045, 0.050), (0.4180, 0.0045, 0.050)):
        path = np.stack([xs, np.full(31, y), ahead(np.stack([np.abs(xs), np.full(31, y)], 1), SH)[:, 2] - d], 1)
        put(soup, 'trim_plastic', pk.sweep(path, (0, 1, 0), [(-0.0150, -h * 0.5), (0.0120, -h), (0.0150, -h * 0.7), (0.0150, h * 0.7), (0.0120, h), (-0.0150, h * 0.5)], deg=50), 'front', both=False)
    # the duct under the cover
    w, far = pk.walls(r[2], P.DUCT_RIM, lambda Q: Q + [0, 0.0030, -0.0300], rows=1)
    put(soup, 'satin_black', w, 'front')
    put(soup, 'u_seal', fk.facing(pk.polygon(far), (0, 0, 1)), 'front')
    # the joints on it: from the cover to the arch, and the fold round the cover's outer side
    q = np.vstack([ahead([(0.7700, 0.4540), (0.7900, 0.4550)], SH)[:1], aside([(1.8600, 0.4555), (1.7500, 0.4560), (1.6170, 0.4560)])])
    drawn(soup, SH, K.space_line(q, SH), group='front_bumper')
    q = [(0.8000, 0.4500), (0.7850, 0.4000), (0.7650, 0.3500), (0.7350, 0.2950), (0.7000, 0.2550), (0.6550, 0.2350), (0.5950, 0.2310)]
    drawn(soup, SH, K.front_line(q, SH), group='front_bumper')
    under(soup, LO, K.cut(L['grille_top'], 0.0) + [0, 0, -0.0100], 0.0130, 0.0155)


# (gone at both ends of the slot: beyond them its deep side would stand open)
COVER_DENT = lambda x, y: 0.0125 * ramp(0.4550, 0.5330, x) * (x < 0.5400) * ramp(0.2975, 0.3125, y) * ramp(0.4345, 0.4195, y)
COVER = sk.Body(lambda x, y, z: SH.f(x, y, z) + COVER_DENT(x, y))


def fog_cover(soup, L):
    """the cover in the place of a fog lamp: its inner third runs back to an upright slot"""
    (x0, y0), (x1, y1) = S.COVER_SLOT
    o = fk.dense(sk.rounded([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], 0.0030, 3), 0.0035)
    slot = np.stack([o[:, 0], o[:, 1], ahead(o, COVER)[:, 2]], 1)
    xs, ys = np.array([0.4560, 0.4750, 0.4950, 0.5150, 0.5270]), np.linspace(0.3155, 0.4165, 20)
    rows = [ahead(np.stack([np.full(20, x), ys], 1), COVER) for x in xs]
    ledge = lambda h: [ahead(np.stack([np.linspace(0.4600, 0.5290, 14), np.full(14, y)], 1), COVER) for y in h]
    p = pk.panel(COVER, P.NOSE_CHART, fk.loop_of(L['cover'], GAP), [fk.loop_of(slot, P.SLOT_RIM)], creases=[rows, ledge((0.2985, 0.3020, 0.3050, 0.3080, 0.3115)), ledge((0.4205, 0.4240, 0.4270, 0.4300, 0.4335))], lmin=0.003)
    K.skinned(soup, p, 'fog_cover')
    w, far = pk.walls(p.rings[1], P.SLOT_RIM, lambda Q: Q * [1, 1, 0] + [0, 0, ahead([(0.540, 0.366)], SH)[0, 2] - 0.0340], rows=1)
    put(soup, 'satin_black', w, 'front')
    put(soup, 'u_seal', fk.facing(pk.polygon(far), (0, 0, 1)), 'front')


# ---------------------------------------------------------------------------------------------------- headlamps

LAMP_CHART = sk.Globe((0.36, 0.45, 1.60), 1, 0.8)
AXIS_I, AXIS_O, AXIS_P = unit(arr(0.05, 0.0, 1.0)), unit(arr(0.16, 0.0, 1.0)), unit(arr(0.45, 0.06, 1.0))
INNER = (arr(0.4980, 0.6170, 2.0080), 0.0610)                              # the high beam's bowl: its rim's middle and radius
BOWL = [(0.5760, 0.5725), (0.5780, 0.5950), (0.5800, 0.6160), (0.5890, 0.6530), (0.6105, 0.6800), (0.6350, 0.6890), (0.6620, 0.6840), (0.6860, 0.6620), (0.6990, 0.6350), (0.7050, 0.6050), (0.7055, 0.5725)]      # the dipped beam's opening (x, y): its foot flat on the lamp's floor
BULB = arr(0.6440, 0.6180, 1.8400)                                         # the bottom of its bowl
POSITION = (arr(0.6900, 0.7070, 1.8420), 0.0255)
SEAL = 0.0062
WALL = sk.Curve((0.430, 2.0180), (0.5060, 2.0040), (0.5600, 1.9900), (0.6000, 1.9560), (0.6480, 1.9240), (0.7000, 1.8720), (0.7550, 1.8000))      # the housing's upright back: its z over x
AMBER = [(0.4990, 0.6930), (0.5300, 0.7040), (0.5650, 0.7140), (0.6150, 0.7250), (0.6480, 0.7315), (0.6620, 0.7325), (0.6350, 0.7075), (0.6146, 0.6890), (0.5955, 0.6665), (0.5815, 0.6460), (0.5735, 0.6500), (0.5640, 0.6630), (0.5455, 0.6790), (0.5206, 0.6890)]


def lamp_line(L):
    return sk.chain((L['lamp_top'], GAP), (L['lamp_out'], GAP), (L['lamp_low'], GAP), near=0.03)


def headlamp(soup, L):
    """
    A clear cover in a thin black rim; behind it a silver housing whose back stands upright and steps back outwards. A round bowl
    with a small lens deep in it, a large fluted bowl with a flat foot, the amber field over and between them, a small round lamp in
    the upper corner.
    """
    C = fk.closed(lamp_line(L))
    put(soup, 'rubber_seal', fk.bead(SH, fk.inset(SH, C, 0.0012 + SEAL / 2), SEAL, 0.0010, sink=0.0050), 'seals')
    cover = pk.panel(SH, LAMP_CHART, fk.loop_of(fk.inset(SH, C, SEAL + 0.0008), PANE), h=0.05, tol=0.0002, bend=1.6, turn=20)
    put(soup, 'lamp_cover', fk.lifted(cover, SH, -0.0006), 'lamp_cover')
    put(soup, 'lamp_frit', fk.band(SH, LAMP_CHART, fk.inset(SH, C, 0.0030), fk.inset(SH, C, SEAL + 0.0034), -0.0036))
    HB = sk.Body(lambda x, y, z: sk.smax(SH.f(x, y, z) + 0.0120, (z - WALL(np.clip(x, 0.43, 0.755))) * 0.90, 0.010))
    R0 = fk.inset(SH, C, SEAL + 0.0026)[::2]
    m = arr(0.6000, 0.6400)
    seen = lambda q: HB.seen(q[:, 0], q[:, 1], 'z', 1, far=2.4)
    R1 = R0 - SH.normal(R0) * 0.0036
    Q = seen(m + (R1[:, :2] - m) * 0.985)
    ok = ~np.isnan(Q).any(1)
    R1, Q = R1[ok], Q[ok]
    put(soup, 'lamp_silver', K.into(pk.loft(np.array([R1, R1 + (Q - R1) * 0.06, R1 + (Q - R1) * 0.5, Q]), True, deg=50), (0.600, 0.640, 2.020)))
    edge = sk.Poly(Q[:, :2])

    def kept(q, c):
        """an outline on the housing's back, 3 mm off its sides"""
        for _ in range(16):
            d = edge.sd(q[:, 0], q[:, 1], 0.3)
            q = np.where((d > -0.0030)[:, None], q + (c - q) * 0.03, q)
        return q

    def eye(c, r, ax):
        """a round hole in it, seen along ax"""
        a = np.arange(64) * 2 * math.pi / 64
        e1 = unit(np.cross((0.0, 1.0, 0.0), ax))
        q = kept(c + r * np.cos(a)[:, None] * e1 + r * np.sin(a)[:, None] * arr(0, 1.0, 0), c)
        p = HB.shoot(q + ax * 0.09, np.broadcast_to(-ax, q.shape), 0.0, 0.30, 90)
        return p[~np.isnan(p).any(1)]

    def onto(c, ax, r, h):
        """a funnel's far end: every point goes to the circle r round the axis"""
        def at(q):
            d = q - c
            d = d - (d @ ax)[:, None] * ax
            return c + unit(d) * r + ax * h
        return at
    e = [raw(0.0018) for _ in range(3)]
    (ci, ri), (cp, rp) = INNER, POSITION
    o = fk.dense(sk.rounded(BOWL, [0.012] + [0.0] * 9 + [0.012], 4), 0.004)
    o = kept(np.hstack([o, np.zeros((len(o), 1))]), arr(0.640, 0.630, 0.0))
    hi, ho, hp = eye(ci, ri + 0.0020, AXIS_I), seen(o), eye(cp, rp + 0.0030, AXIS_P)
    hs = pk.panel(HB, sk.Flat('z', 1, 2.4), fk.loop_of(Q, HOLE), [fk.loop_of(hi, e[0]), fk.loop_of(ho, e[1]), fk.loop_of(hp, e[2])], h=0.05, tol=0.0004, bend=3.0, turn=24)
    put(soup, 'lamp_silver', hs)
    # the inner lamp: a broad bright ring, a smooth bowl, the lens deep in it in a dark sleeve
    put(soup, 'lamp_chrome', fk.turn([(ri + 0.0030, -0.0300), (ri + 0.0030, -0.0010), (ri + 0.0018, 0.0002), (ri - 0.0026, 0.0002), (ri - 0.0052, -0.0030)], ci, AXIS_I, 56, deg=40)[:3])
    put(soup, 'lamp_chrome', fk.turn([(ri - 0.0052, -0.0030), (0.0520, -0.0130), (0.0465, -0.0260), (0.0420, -0.0390), (0.0395, -0.0480)], ci, AXIS_I, 52, deg=60)[:3])
    put(soup, 'lamp_dark', fk.turn([(0.0395, -0.0480), (0.0372, -0.0470), (0.0360, -0.0520)], ci, AXIS_I, 44, deg=40)[:3])
    p, n, t, uv = fk.polar_plate(ci - AXIS_I * 0.0520, AXIS_I, 0.0362, bulge=0.0200, rings=7, n=44)
    put(soup, 'headlight', (p, n, t), uv=fk.in_cell(uv, 0.0, 0.5, 1.0, 1.0))
    # the outer one: a deep fluted bowl round a capped bulb
    q0 = np.asarray(hs.rings[2]['P'] if isinstance(hs.rings[2], dict) else hs.rings[2])
    w, far = pk.walls(hs.rings[2], e[1], lambda Q: BULB + (Q - BULB) * [0.985, 0.985, 0.95], rows=1)
    put(soup, 'lamp_chrome', w)
    far = np.asarray(far)
    rows = [BULB + np.stack([(far[:, 0] - BULB[0]) * a, (far[:, 1] - BULB[1]) * a, (far[:, 2] - BULB[2]) * b], 1) for a, b in ((1.0, 1.0), (0.965, 0.80), (0.90, 0.60), (0.80, 0.41), (0.66, 0.24), (0.48, 0.115), (0.28, 0.035), (0.10, 0.0))]
    p, n, t = K.into(pk.loft(np.array(rows), True, deg=60), BULB + [0.0, 0.0, 0.06])
    (x0, y0), (x1, y1) = np.min(BOWL, 0), np.max(BOWL, 0)
    put(soup, 'headlight', (p, n, t), uv=np.stack([(p[:, 0] - x0) / (x1 - x0), 0.5 * (p[:, 1] - y0) / (y1 - y0)], 1))
    ax = AXIS_O
    put(soup, 'lamp_chrome', fk.turn([(0.0150, -0.0010), (0.0120, 0.0030), (0.0070, 0.0050), (0.0064, 0.0180), (0.0098, 0.0195), (0.0104, 0.0270), (0.0088, 0.0340), (0.0046, 0.0375), (0.0, 0.0380)], BULB, ax, 22, deg=50)[:3])
    # the position lamp
    w, _ = pk.walls(hs.rings[3], e[2], onto(cp, AXIS_P, rp, -0.0040), rows=1)
    put(soup, 'lamp_silver', w)
    put(soup, 'lamp_chrome', fk.turn([(rp, -0.0040), (0.0215, -0.0110), (0.0155, -0.0180), (0.0080, -0.0215), (0.0, -0.0220)], cp, AXIS_P, 32, deg=60)[:3])
    put(soup, 'lens_ball_clear', fk.polar_plate(cp - AXIS_P * 0.0205, AXIS_P, 0.0066, bulge=0.0110, rings=4, n=20)[:3])
    # the indicator's field: amber mirrors close under the cover
    in_ = fk.sunk(SH, 0.0100)
    o = ahead(fk.dense(sk.rounded(AMBER, [0.004, 0, 0, 0, 0.004, 0.0015, 0, 0, 0, 0.004, 0.003, 0, 0, 0], 3), 0.0040), in_)
    a = pk.panel(in_, LAMP_CHART, fk.loop_of(o, raw(0.0012, 0.0100)), h=0.03, tol=0.0003, bend=2.0, turn=20)
    lo, hi_ = np.min(AMBER, 0) - 0.002, np.max(AMBER, 0) + 0.002
    put(soup, 'lens_amber', a, uv=boxed(a.P, lo, hi_))


# ---------------------------------------------------------------------------------------------------- the tail

TAIL_CHART = sk.Globe((0.36, 0.70, -1.62), -1, 0.8)
WHITE = [(0.7230, 0.8660), (0.7180, 0.8835), (0.7107, 0.8955), (0.7000, 0.8985), (0.6650, 0.8935), (0.6230, 0.8810), (0.5665, 0.8670), (0.5170, 0.8535), (0.5030, 0.8385), (0.4900, 0.8180), (0.4815, 0.8035), (0.5200, 0.8060), (0.5760, 0.8092), (0.6340, 0.8142),
         (0.6790, 0.8208), (0.7090, 0.8255), (0.7220, 0.8272), (0.7270, 0.8400)]      # the clear chamber: seen from behind
BRAKE = ((0.4905, 0.7350), 0.0600)                                         # the round lens
BULBS = (((0.5840, 0.8355), 'lens_ball_clear'), ((0.6630, 0.8500), 'lens_ball_amber'))
_z = np.linspace(-1.80, -2.13, 200)
_o = SH.seen(_z, np.full(200, 0.790), 'x', 1, far=1.3)                       # the lamp's section at half height: the picture is told along it
_o = np.vstack([behind([(x, 0.790) for x in np.linspace(0.38, 0.52, 40)]), _o[::-1][(_o[::-1][:, 0] > 0.5205)]])
_l = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(_o, axis=0), axis=1))])
ALONG0 = float(np.interp(0.5840, _o[:, 0], _l)) + 0.0125


def lens_uv(q):
    """
    The picture's coordinates: metres along the lamp from its reversing bulbs, metres up, in the box of the lens
    of the model before: the game finds the two white bulbs by these coordinates (rearOptics.ts `combined`)
    """
    q = np.asarray(q, float)
    k = np.argmin((q[:, None, 0] - _o[None, :, 0]) ** 2 + (q[:, None, 2] - _o[None, :, 2]) ** 2, 1)
    # Interpolate on the two segments meeting the nearest sample to keep
    # the narrow circular flutes round. The reference line, scale, origin
    # and UVs for the reversing chamber are unchanged.
    pos = _l[k]
    best = np.sum((q - _o[k])**2, axis=1)
    for j in (np.maximum(0, k-1), np.minimum(len(_o)-1, k+1)):
        v = _o[j] - _o[k]
        t = np.clip(np.sum((q-_o[k])*v, axis=1) / np.maximum(1.e-12, np.sum(v*v, axis=1)), 0., 1.)
        d = np.sum((q - (_o[k] + t[:, None]*v))**2, axis=1)
        pos = np.where((d < best) & (q[:, 1] < .801), _l[k] + t*(_l[j]-_l[k]), pos)
        best = np.minimum(best, d)
    return np.stack([(pos - ALONG0 + 0.225) / 0.545, 1 - (0.150 - (q[:, 1] - 0.7720)) / 0.265], 1)


def tail_lamps(soup, L):
    """a red cover; its upper chamber is clear, with the bulbs before their bowls; a round lens stands a little proud"""
    loop = sk.chain((L['tail_top'], GAP), (L['tail_out'], GAP), (L['tail_low'], GAP), near=0.03)
    C = fk.closed(loop)
    put(soup, 'rubber_seal', fk.bead(SH, fk.inset(SH, C, 0.0034), 0.0052, 0.0010, sink=0.0050), 'seals')
    cover = pk.panel(SH, TAIL_CHART, fk.loop_of(fk.inset(SH, C, 0.0058), PANE), h=0.05, tol=0.0002, bend=1.6, turn=20)
    put(soup, 'lamp_cover', fk.lifted(cover, SH, -0.0006), 'lamp_cover')
    low, deep = fk.sunk(SH, 0.0046), fk.sunk(SH, 0.0300)
    e = raw(0.0014)
    w0 = behind(fk.dense(sk.rounded(WHITE, [0, 0, 0.008, 0.008, 0, 0, 0, 0.006, 0, 0, 0.0025, 0, 0, 0, 0, 0.006, 0.008, 0], 4), 0.0035), low)
    c = behind([BRAKE[0]], low)[0]
    ax = unit(low.normal(c[None])[0] * [1, 0.6, 1])
    e1, e2, _ = pk.basis(ax)
    a = np.arange(64) * 2 * math.pi / 64
    r = BRAKE[1]
    q = c + r * (np.cos(a)[:, None] * e1 + np.sin(a)[:, None] * e2)
    q = low.shoot(q + ax * 0.05, np.broadcast_to(-ax, q.shape), 0.0, 0.12, 60)
    red = pk.panel(low, TAIL_CHART, fk.loop_of(pk.snap(low, fk.inset(SH, C, 0.0045)), HOLE), [fk.loop_of(w0, e), fk.loop_of(q, HOLE)], h=0.018, tol=0.0004, bend=3.0, turn=26, lmax=0.018)
    put(soup, 'taillight', red, uv=lens_uv(red.P))
    # A flat disc left a slit on this curved shell, and its outer corner
    # broke through the clear cover. Loft the actual aperture inward, with
    # a 2.6 mm crown under the 4 mm gap. Keep the UV continuous at the rim.
    rim = red.rings[2]['P']
    rows = [rim]
    for scale, rise in ((.962, -.0008), (.91, .0003), (.67, .0016), (.36, .0023), (0., .0026)):
        base = c + scale * (rim - c)
        rows.append(pk.snap(low, base, np.broadcast_to(ax, base.shape)) + rise * ax)
    p = fk.facing(pk.loft(rows, deg=52), ax)
    put(soup, 'taillight', p, uv=lens_uv(p[0]))
    w, far = pk.walls(red.rings[1], e, lambda Q: deep.seen(0.62 + (Q[:, 0] - 0.62) * 0.965, 0.850 + (Q[:, 1] - 0.850) * 0.90, 'z', -1, far=2.7), rows=1)
    put(soup, 'lamp_silver', w)
    f = pk.panel(deep, TAIL_CHART, fk.loop_of(np.asarray(far)[:], HOLE), h=0.018, tol=0.0006, bend=4.0, turn=26, lmax=0.020)
    put(soup, 'taillight', f, uv=lens_uv(f.P))
    for (x, y), mat in BULBS:
        c = behind([(x, y)], deep)[0]
        # A rolled lip surrounding a recessed socket, below the clear cover.
        # Estimate from GDB rear. The bulbs retain their axes and lens_uv.
        axis = unit(deep.normal(c[None])[0] * [.6, .4, 1])
        profile = [(.023, -.002), (.024, .010), (.022, .012), (.019, .011), (.011, .002)]
        put(soup, 'lamp_silver', fk.turn(profile, c, axis, 18, deg=35)[:3])
        put(soup, mat, fk.turn([(.011, -.002), (.011, .006), (.0085, .0125), (.004, .016), (0., .0165)],
                               c, axis, 16, deg=60)[:3])


def rear_bumper(soup, L):
    """the bumper with the plate's recess; on the car's left its lower edge is cut out over the exhaust"""
    left = K.skinned(soup, P.rear_bumper(L, S.NOTCH), 'rear_bumper', both=False)
    right = P.rear_bumper(L)
    soup.add('paint', right, mirror=True, group='rear_bumper')
    for p, both, mirror in ((left, False, False), (right, False, True)):
        w, far = pk.walls(p.rings[0], P.RECESS_RIM, lambda Q: np.stack([Q[:, 0] * 0.985, 0.4620 + (Q[:, 1] - 0.4620) * 0.97, -2.2000 + 0.0100 * ramp(0.54, 0.38, Q[:, 1])], 1), rows=2)
        put(soup, 'paint', w, 'rear_bumper', both, mirror=mirror)
        far = np.asarray(far)
        put(soup, 'paint', fk.facing(pk.polygon(np.vstack([far, [(0.0, float(far[-1, 1]), float(far[-1, 2])), (0.0, float(far[0, 1]), float(far[0, 2]))]])), (0, 0, -1)), 'rear_bumper', both, mirror=mirror)
    near = lambda p: (p[..., 0] > 0.12) & (p[..., 0] < 0.66) & (p[..., 1] < 0.43)
    K.behind(soup, SH, left, near, 0.0150, both=False)
    box(soup, 'satin_black', (0.0, 0.5430, -2.2220), (0.3400, 0.0150, 0.0340), 0.0030, group='rear')
    for x in (0.0800, -0.0800):
        box(soup, 'lamp_window', (x, 0.5352, -2.2240), (0.0360, 0.0030, 0.0140), 0.0010, group='rear')
    xs = np.linspace(-0.2700, 0.2700, 40)
    q = behind(np.stack([np.abs(xs), np.full(40, 0.5780)], 1)) * np.stack([np.sign(xs + 1e-9), 1 + 0 * xs, 1 + 0 * xs], 1)
    n = SH.normal(q) * np.stack([np.where(xs < 0, 1, 1), 1 + 0 * xs, 1 + 0 * xs], 1)
    part, uv = fk.seam_strip(q + n * 0.0010, n, 0.010, 0.0021)
    put(soup, 'paint', part, 'rear_bumper', both=False, uv=uv)




def boot(soup, L):
    K.skinned(soup, P.boot(L), 'boot')
    c = behind([(0.2620, 0.7120)])[0] * [-1, 1, 1]                           # the lock, on the right
    n = SH.normal(c[None])[0]
    put(soup, 'chrome', fk.turn([(0.0155, -0.002), (0.0152, 0.0016), (0.0136, 0.0028), (0.0112, 0.0022), (0.0104, 0.0006)], c, n, 30, deg=35)[:3], 'rear', both=False)
    put(soup, 'c_metal', fk.turn([(0.0104, 0.0006), (0.0094, 0.0014), (0.0, 0.0015)], c, n, 24, deg=35)[:3], 'rear', both=False)
    box(soup, 'satin_black', c + n * 0.0015, (0.0018, 0.0096, 0.0010), 0.0002, group='rear')
    cap = 0.0262                                                           # (fitkit.letters: capitals come out 0.355 of `height`, hung from its upper edge)

    def place(u, v, h):
        q = behind(np.stack([0.3380 - u, 0.7192 + v + 0.5 * cap * (1 / 0.355 - 1)], 1))
        return q + SH.normal(q) * np.asarray(h)[..., None]
    put(soup, 'badge', fk.letters('WRX', cap / 0.355, place, -0.0010, 0.0018, spacing=1.06, shear=0.24, wide=1.20), 'badge', both=False)
    o = np.array([(0.2830, 0.6890), (0.3930, 0.6890), (0.3930, 0.7025), (0.2830, 0.7025)])
    put(soup, 'badge', fk.plaque(SH, BACK, behind(fk.dense(sk.rounded(o, 0.0020, 3), 0.004)), 0.0014, 0.0008, bend=4.0)[:3], 'badge', both=False)
    o = np.array([(0.2860, 0.6915), (0.3900, 0.6915), (0.3900, 0.7000), (0.2860, 0.7000)])
    put(soup, 'c_metal', fk.plaque(SH, BACK, behind(fk.dense(sk.rounded(o, 0.0010, 3), 0.004)), 0.0017, 0.0002, bend=4.0)[:3], 'badge', both=False)


# the rear wing: one closed loop of a body, from the middle of its foot on the lid outwards, up round the fold into the plate, over the shoulder into the blade
# and back to the car's middle. Stations: its rear edge as seen from behind, outer and inner corner (x, y); z of the rear edge, z of the front edge; how much lower the
# front is; how far the inner side bellies out; what of the thickness is left at the front
WING = [(-0.100, 0.9860, -0.100, 1.0610, -2.0560, -1.9000, 0.0, 0.0, 0.05), (0.000, 0.9860, 0.000, 1.0610, -2.0600, -1.9000, 0.0, 0.0, 0.05), (0.150, 0.9860, 0.150, 1.0605, -2.0530, -1.8930, 0.0, 0.0, 0.05), (0.300, 0.9860, 0.300, 1.0590, -2.0350, -1.8700, 0.0, 0.0, 0.05),
        (0.450, 0.9860, 0.440, 1.0570, -2.0130, -1.8280, 0.0, 0.0, 0.05), (0.560, 0.9870, 0.535, 1.0560, -1.9970, -1.7680, 0.0, 0.0, 0.08), (0.602, 0.9930, 0.572, 1.0570, -1.9900, -1.7400, 0.0, 0.0, 0.20), (0.616, 1.0080, 0.593, 1.0590, -1.9900, -1.7270, 0.0, 0.0, 0.45),
        (0.628, 1.0250, 0.610, 1.0620, -1.9960, -1.7250, 0.0, 0.001, 0.70), (0.647, 1.0370, 0.627, 1.0670, -2.0080, -1.7300, 0.0, 0.002, 0.80), (0.668, 1.0520, 0.642, 1.0740, -2.0260, -1.7360, 0.0, 0.003, 0.85), (0.6805, 1.0760, 0.6520, 1.0860, -2.0390, -1.7450, 0.0, 0.003, 0.85),
        (0.6835, 1.1050, 0.6565, 1.1070, -2.0420, -1.7570, 0.0, 0.003, 0.80), (0.6710, 1.1520, 0.6445, 1.1470, -2.0410, -1.7760, 0.0, 0.003, 0.75), (0.6570, 1.2050, 0.6315, 1.1990, -2.0400, -1.8000, 0.0, 0.003, 0.72), (0.6450, 1.2500, 0.6205, 1.2370, -2.0380, -1.8210, 0.0, 0.004, 0.72),
        (0.6340, 1.2780, 0.6075, 1.2560, -2.0360, -1.8350, 0.002, 0.006, 0.72), (0.6170, 1.2900, 0.5930, 1.2640, -2.0350, -1.8420, 0.005, 0.009, 0.72), (0.5930, 1.2895, 0.5750, 1.2670, -2.0340, -1.8500, 0.009, 0.011, 0.72), (0.5600, 1.2850, 0.5480, 1.2680, -2.0335, -1.8570, 0.0110, 0.013, 0.72),
        (0.5000, 1.2830, 0.4950, 1.2685, -2.0330, -1.8620, 0.0115, 0.014, 0.72), (0.3000, 1.2830, 0.3000, 1.2685, -2.0335, -1.8650, 0.0115, 0.0145, 0.72), (0.1000, 1.2830, 0.1000, 1.2685, -2.0340, -1.8660, 0.0115, 0.0145, 0.72), (0.0, 1.2830, 0.0, 1.2685, -2.0340, -1.8660, 0.0115, 0.0145, 0.72),
        (-0.1000, 1.2830, -0.1000, 1.2685, -2.0340, -1.8660, 0.0115, 0.0145, 0.72)]
STOP = ((-0.1370, 1.0110), (0.1370, 1.0250))


def rear_wing(soup, L):
    n = len(WING)
    t = np.concatenate([np.linspace(1, 5, 13), np.linspace(5, 20, 91)[1:], np.linspace(20, n - 2, 9)[1:]])
    W = spline(WING, t)
    lid = SH.seen(np.clip(W[:, 0], 0, 0.600), W[:, 5], 'y', 1, far=1.6)[:, 1]
    foot = 1 - ramp(5.0, 7.5, t)                                             # 1 where the body lies on the lid
    rows = []
    for (xo, yo, xi, yi, zr, zf, drop, belly, keep), y0, f in zip(W, lid, foot):
        o, i = arr(xo, yo), arr(xi, yi)
        d = i - o
        h = np.linalg.norm(d)
        e = d / h
        # front: on the lid for the foot, else the same place, thinner by `keep`
        fo = (o - [0, drop]) * (1 - f) + arr(xo, y0 - 0.0150) * f
        fi = fo + e * h * keep * (1 - f) + arr(0, 0.0165) * f
        mid = 0.5 * (i + fi) + e * belly
        c = zr - zf
        # its section (share of the way back, across): front outer, rear outer, rear inner, the inner side's belly, front inner
        P2 = [(0.0, 0.0), (1.0, 0.0), (1.0, h), (0.50, float((mid - (0.5 * (o + fo))) @ e)), (0.0, float((fi - fo) @ e))]
        k = P2[-1][1]
        q = sk.rounded([(a * abs(c), b) for a, b in P2], [min(0.46 * k, 0.012), 0.0060, 0.0060 + 0.003 * f, 0.14, min(0.46 * k, 0.012)], 6, same=True)
        a = np.clip(q[:, 0] / abs(c), 0, 1)
        base = fo + (o - fo) * a[:, None]
        rows.append(np.stack([base[:, 0] + q[:, 1] * e[0], base[:, 1] + q[:, 1] * e[1], zf + c * a], 1))
    V = np.array(rows)
    V[0, :, 0] = V[-1, :, 0] = 0.0
    p = pk.loft(V, True, deg=40)
    # (it looks away from the loop's own middle line)
    m = V.mean(1)
    k = np.repeat(np.arange(len(V)), V.shape[1])
    if len(p[0]) and (p[1] * (p[0] - m[np.argmin(np.linalg.norm(p[0][:, None] - m[None], axis=2), 1)])).sum() < 0:
        p = (p[0], -p[1], p[2][:, ::-1])
    keep = (SH(p[0]) > -0.012)[p[2]].any(1)
    put(soup, 'paint', (p[0], p[1], p[2][keep]), 'rear_wing')
    # the high stop lamp in its foot's rear face
    (x0, y0), (x1, y1) = STOP
    zz = sk.Curve(*[(w[0], w[4]) for w in WING[1:6]])
    face = lambda u, v: zz(np.abs(u)) + 0.0
    o = fk.dense(np.array(sk.rounded([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], 0.0030, 3)), 0.012)
    for w, mat, h in ((0.0045, 'satin_black', 0.0010), (0.0, 'lamp_clear', 0.0022)):
        q = o + np.stack([np.sign(o[:, 0]) * w * 2.2, np.sign(o[:, 1] - 0.5 * (y0 + y1)) * w], 1)
        p = fk.prism(q, -0.0080, h, lambda u, v, t: np.stack([u, v, face(u, v) - t], -1), r=0.0010, seg=1)
        put(soup, mat, p, 'lamps', both=False, uv=boxed(p[0], *STOP))


# ---------------------------------------------------------------------------------------------------- the bonnet and its scoop

# rows of points (x, y, z) from the car's middle over the scoop's top and shoulder down its skirt to the bonnet: the front edge over the mouth, three
# sections, the rear edge. Points of one number belong together.
SCOOP = [
    [(0.0, 0.9500, 1.5460), (0.1000, 0.9505, 1.5410), (0.1650, 0.9510, 1.5330), (0.1980, 0.9490, 1.5270), (0.2120, 0.9400, 1.5210), (0.2210, 0.9230, 1.5080), (0.2350, 0.9050, 1.4920), (0.2540, 0.8890, 1.4790), (0.2780, 0.8740, 1.4740)],
    [(0.0, 0.9640, 1.4650), (0.1000, 0.9640, 1.4620), (0.1700, 0.9630, 1.4560), (0.2070, 0.9590, 1.4510), (0.2230, 0.9480, 1.4470), (0.2330, 0.9310, 1.4390), (0.2460, 0.9130, 1.4300), (0.2640, 0.8970, 1.4220), (0.2850, 0.8830, 1.4180)],
    [(0.0, 0.9740, 1.3650), (0.1050, 0.9735, 1.3630), (0.1800, 0.9710, 1.3600), (0.2200, 0.9660, 1.3570), (0.2380, 0.9550, 1.3550), (0.2490, 0.9400, 1.3520), (0.2610, 0.9230, 1.3480), (0.2770, 0.9080, 1.3440), (0.2950, 0.8960, 1.3420)],
    [(0.0, 0.9690, 1.2600), (0.1100, 0.9680, 1.2620), (0.1920, 0.9640, 1.2650), (0.2340, 0.9580, 1.2670), (0.2530, 0.9490, 1.2680), (0.2650, 0.9370, 1.2690), (0.2770, 0.9250, 1.2690), (0.2910, 0.9150, 1.2690), (0.3060, 0.9060, 1.2690)],
    [(0.0, 0.9580, 1.1880), (0.1150, 0.9570, 1.1930), (0.2000, 0.9530, 1.2040), (0.2440, 0.9480, 1.2130), (0.2640, 0.9420, 1.2190), (0.2770, 0.9340, 1.2240), (0.2890, 0.9260, 1.2290), (0.3010, 0.9190, 1.2330), (0.3130, 0.9130, 1.2370)],
]
MOUTH = [(0.0, 0.9440), (0.1000, 0.9445), (0.1600, 0.9450), (0.1890, 0.9430), (0.2030, 0.9340), (0.2110, 0.9190), (0.2230, 0.9030), (0.2360, 0.8925), (0.2430, 0.8880)]      # the opening's edge under the front row's points (x, y)


def scoop_grid(m=33, n=41):
    """rows (front → rear) × columns (middle → foot) of the scoop's skin; its foot lies on the bonnet"""
    u, v = np.linspace(0, 8, m), np.linspace(0, 4, n)
    G = np.stack([spline(r, u) for r in SCOOP], 0)                          # 5 × m × 3
    V = np.stack([np.stack([sk.Curve(*zip(range(5), G[:, j, k]))(v) for j in range(m)], 1) for k in range(3)], -1)
    f = V[:, -1]
    y = LO.seen(f[:, 0], f[:, 2], 'y', 1, far=1.6)[:, 1] - 0.0008
    w = (np.linspace(0, 1, m) ** 3)[None, :]
    V[..., 1] += w * (y - f[:, 1])[:, None]
    return V


def scoop(soup, L):
    V = scoop_grid()
    n, m, _ = V.shape
    put(soup, 'paint', patch(V, (0.0, 0.80, 1.35)), 'scoop')
    # its rear edge rolls down to the bonnet
    e = V[-1]
    y = LO.seen(e[:, 0], e[:, 2] - 0.0100, 'y', 1, far=1.6)[:, 1]
    rows = [e] + [e + np.stack([0 * y, (y - 0.002 - e[:, 1]) * b, np.full(m, -0.0100 * a)], 1) for a, b in ((0.35, 0.03), (0.66, 0.14), (0.88, 0.34), (0.98, 0.62), (1.0, 1.0))]
    put(soup, 'paint', patch(np.array(rows), (0.0, 0.80, 1.35)), 'scoop')
    # the mouth's rim: a roll from the front edge to the opening's edge, then black walls
    a = V[0]
    u = np.linspace(0, 8, m)
    o = spline(MOUTH, u)
    q = np.stack([o[:, 0], o[:, 1], a[:, 2] - 0.0050], 1)
    rows = [a, a + (q - a) * [0.10, 0.10, 0] + [0, 0, 0.0026], a + (q - a) * [0.38, 0.38, 0] + [0, 0, 0.0040], a + (q - a) * [0.72, 0.72, 0] + [0, 0, 0.0026], q]
    put(soup, 'paint', patch(np.array(rows), (0.0, 0.86, 1.30)), 'scoop')
    far = np.stack([q[:, 0] * 0.94, 0.9200 + (q[:, 1] - 0.9200) * 0.80, q[:, 2] - 0.1500], 1)
    put(soup, 'grille_black', K.into(pk.loft(np.array([q, q + (far - q) * 0.08, far]), False, deg=50), (0.0, 0.9150, 1.52)), 'front')
    x, z = np.meshgrid(np.linspace(-0.2360, 0.2360, 17), np.linspace(1.3800, 1.4880, 7))
    g = LO.seen(np.abs(x.ravel()), z.ravel(), 'y', 1, far=1.6)
    g[:, 0] = x.ravel()
    put(soup, 'grille_black', fk.facing((g + [0, 0.0030, 0], np.broadcast_to([0.0, 1.0, 0.0], g.shape), pk.grid_tris(7, 17, False, False)), (0, 1, 0)), 'front', both=False)
    # the lower lip: a roll, a groove, a second fold on the bonnet
    xs = np.concatenate([np.linspace(0.0, 0.2200, 12), np.linspace(0.2320, 0.2780, 7)])
    zl = np.interp(xs, (0.0, 0.10, 0.20, 0.2430, 0.2780), (1.4960, 1.4930, 1.4830, 1.4720, 1.4660))
    y1 = np.interp(xs, (0.0, 0.2430, 0.2780), (0.8895, 0.8880, 0.8800))
    rows = []
    for x, z, y in zip(xs, zl, y1):
        g = float(LO.seen(np.array([x]), np.array([z + 0.012]), 'y', 1, far=1.6)[0, 1])
        h = y - g
        o = [(-0.0600, -0.0120), (-0.0050, -0.0010), (0.0, 0.0), (0.0040, -0.0010), (0.0062, -0.0036), (0.0062, -0.0068), (0.0040, -0.0092), (0.0036, -0.0106), (0.0066, -0.0124), (0.0100, -0.0140), (0.0116, -h + 0.0010), (0.0116, -h - 0.0030)]
        rows.append([(x, y + b, z + c) for c, b in o])
    V2 = np.array(rows)
    put(soup, 'paint', fk.facing(pk.loft(V2, False, deg=45), (0, 0.5, 1)), 'scoop')
    # the back of the duct, four upright fins in it
    put(soup, 'grille_black', fk.facing(pk.polygon(arr((-0.215, 0.875, 1.385), (0.215, 0.875, 1.385), (0.215, 0.9560, 1.385), (-0.215, 0.9560, 1.385))), (0, 0, 1)), 'front', both=False)
    for x in (0.0600, 0.1650):
        ys = np.linspace(0.8860, 0.9440, 8)
        z0 = 1.4980 + 0.030 * ((ys - 0.886) / 0.058) ** 0.7 - 0.10 * x * x
        path = np.stack([x + 0.010 * np.sin(math.pi * (ys - 0.886) / 0.058), ys, z0], 1)
        put(soup, 'satin_black', pk.sweep(path + [0, 0, -0.0220], (0, 0, 1), [(-0.0012, -0.0400), (0.0012, -0.0400), (0.0012, 0.0), (-0.0012, 0.0)], deg=40), 'front')
    part, uv = foot_shade(V[:, -1])
    put(soup, 'paint', part, 'bonnet', uv=uv)


def foot_shade(q):
    """the soft shade on the bonnet along the scoop's foot (an open line)"""
    q = pk.snap(LO, sk.resample(q, 0.006))
    n = LO.normal(q)
    s = unit(np.cross(n, unit(np.gradient(q, axis=0))))
    s = np.where((s[:, :1] >= 0), s, -s)
    Q = pk.snap(LO, q + s * 0.0090)
    P_ = np.concatenate([q + n * 0.0008, Q + LO.normal(Q) * 0.0008])
    N = np.concatenate([n, LO.normal(Q)])
    T = pk.grid_tris(2, len(q))
    fn = np.cross(P_[T[:, 1]] - P_[T[:, 0]], P_[T[:, 2]] - P_[T[:, 0]])
    T = T[:, ::-1] if (fn * N[T[:, 0]]).sum() < 0 else T
    v = np.repeat(pk.seam_v([pk.HALF + 0.0002, pk.SEAM]), len(q))
    return (P_, N, T), np.stack([np.ones(len(v)), v], 1)


def bonnet(soup, L):
    K.skinned(soup, P.bonnet(L), 'bonnet')
    for x in (-0.2800, 0.2800):                                             # the washers' nozzles
        c = LO.seen(np.array([abs(x)]), np.array([1.1560]), 'y', 1, far=1.6)[0] * [np.sign(x), 1, 1]
        n = LO.normal(c[None])[0]
        put(soup, 'satin_black', fk.turn([(0.0080, -0.001), (0.0078, 0.0028), (0.0064, 0.0056), (0.0034, 0.0070), (0.0, 0.0073)], c, n, 22, up=(0, 0, 1), deg=70, sx=1.25, sy=0.95)[:3], 'front', both=False)


# ---------------------------------------------------------------------------------------------------- glass

COWL = sk.Curve((0.0, 0.9060), (0.15, 0.9025), (0.30, 0.8920), (0.45, 0.8740), (0.58, 0.8560), (0.6600, 0.8500), (0.7000, 0.8570), (0.7270, 0.8800))      # where the black cowl ends on the windscreen: its z over x
YB = sk.Curve(*S.BELT_LINE[2:])                                             # the doors' upper edge: y over z
RAIL = 0.0240                                                              # how much of the windows' opening the black rubber along the roof takes
B_FRONT, B_REAR = [(1.3500, -0.3180), (1.3300, -0.3130), (1.2000, -0.2860), (1.0700, -0.2570), (0.9550, -0.2300), (0.9200, -0.2220)], [(1.3500, -0.3480), (1.3300, -0.3450), (1.2000, -0.3270), (1.0700, -0.3100), (0.9550, -0.2950), (0.9200, -0.2905)]      # the black pillar between the doors: (y, z)
BAR = [(1.3300, -0.8300), (1.2800, -0.8900), (1.2150, -0.9560), (1.1480, -1.0000), (1.0700, -1.0190), (0.9960, -1.0300), (0.9400, -1.0360)]      # the bar before the rear door's small window: (y, z)
SAIL = 0.5150                                                              # the mirror's black sail ends here (z)


def screens(soup, L):
    """windscreen and rear window, the cowl between bonnet and windscreen, the black strips along the roof"""
    xs = np.linspace(0.7270, 0.0, 60)
    foot = HO.seen(xs, COWL(xs) + 0.0100, 'y', 1, far=1.6)
    side = from_middle(L['screen'])
    H = np.vstack([side, foot])
    H[0, 0] = H[-1, 0] = 0.0
    K.pane(soup, HO, Y, fk.full(pk.snap(HO, H)), lambda Q: 0.036 + 0.010 * ramp(0.70, 0.80, Q[:, 2]), top=1.270)
    H = from_middle(L['rear_glass'])
    H = H[:-1] if H[-1, 0] < 0 else H
    H = np.vstack([H[H[:, 0] >= 0], [H[-1]]]) if H[-1, 0] > 0 else H
    H[0, 0] = H[-1, 0] = 0.0
    K.pane(soup, SH, Y, fk.full(H), lambda Q: 0.024 + 0.014 * ramp(-1.500, -1.640, Q[:, 2]), top=1.270)
    # the gutter between it and the lid
    low = from_middle(L['rear_glass'])
    low = low[K.nearest(low, (0.637, None, -1.500)):][::-1]
    b = L['boot_front'][:K.nearest(L['boot_front'], (0.6170, None, -1.6470))]
    xs = np.linspace(-0.6150, 0.6150, 43)
    p, q = (np.stack([xs, *(np.interp(np.abs(xs), e[:, 0], e[:, k]) for k in (1, 2))], 1) for e in (low, b))
    put(soup, 'rubber_seal', fk.facing(pk.loft(np.array([p + [0, -0.0070, 0.0140], p + [0, -0.0160, -0.0010], q + [0, -0.0180, 0.0010], q + [0, -0.0070, -0.0140]]), False, deg=30), (0, 1, 0)), 'seals', both=False)
    # the cowl: a black tray that rises to the glass
    xs = np.unique(np.concatenate([np.linspace(-0.700, 0.700, 41), [-0.7270, -0.7150, 0.7150, 0.7270]]))
    ax = np.abs(xs)
    br = L['bonnet_rear']
    zf, yf = np.interp(ax, br[:, 0], br[:, 2]), np.interp(ax, br[:, 0], br[:, 1])
    z1 = COWL(ax)
    y1 = HO.seen(ax, z1, 'y', 1, far=1.6)[:, 1]
    row = lambda y, z: np.stack([xs, y, z], 1)
    yb = np.minimum(yf - 0.0240, y1 - 0.0060)
    rows = [row(yb - 0.0100, zf + 0.030), row(yb - 0.0030, zf + 0.004), row(yb + 0.25 * (y1 - yb), zf + 0.45 * (z1 - zf)), row(y1 - 0.0040, z1 + 0.0180), row(y1 + 0.0006, z1 + 0.0050), row(y1 + 0.0010, z1 - 0.0030)]
    put(soup, 'trim_plastic', fk.facing(pk.loft(np.array(rows), closed=False, deg=40), (0, 1, 0)), 'seals', both=False)
    def on_tray(x, k):
        """a point of the tray's broad face: k 0 at its front, 1 where it meets the glass"""
        i = lambda r: np.stack([np.interp(x, xs, rows[r][:, c]) for c in (0, 1, 2)], -1)
        return i(2) * (1 - np.asarray(k)[..., None]) + i(3) * np.asarray(k)[..., None]
    for x0, x1 in ((-0.600, -0.330), (-0.270, -0.030), (0.030, 0.270), (0.330, 0.600)):      # the air inlet: fields of slots
        put(soup, 'mesh', fk.tiled(x0, x1, 0.0, 0.0880, (0.088, 0.088), lambda u, v: on_tray(u, 0.14 + 0.66 * v / 0.0880) + [0, 0.0016, 0], (0, 1, 0)), 'seals', both=False)
    q = sk.resample(from_middle(br), 0.03)
    q = np.vstack([q[::-1] * [-1, 1, 1], q[1:]])
    put(soup, 'rubber_seal', fk.facing(pk.loft(np.array([q + [0, -0.0035, 0.0040], q + [0, -0.0200, 0.0060], q + [0, -0.0420, 0.0160]]), False, deg=60), (0, 0, -1)), 'seals', both=False)
    y = float(yb[-1]) - 0.0060
    put(soup, 'trim_plastic', fk.facing(pk.polygon(arr((0.600, y, 1.040), (0.7500, y, 0.960), (0.7600, y, 0.840), (0.7450, y, 0.780), (0.600, y, 0.820))), (0, 1, 0)), 'seals')
    # the strips that cover the joint of roof and sides
    q = np.vstack([L['strip'], SH.seen(np.array([0.5480, 0.5600, 0.5720]), np.array([-1.0200, -1.0500, -1.0750]), 'y', 1, far=1.6)])
    put(soup, 'rubber_seal', fk.bead(SH, sk.resample(q, 0.02), 0.0250, 0.0022, closed=False, sink=0.0040), 'seals')


def crossing(rail, line, off=0.0):
    """where the rail (z, y), front to rear, meets a line across it (y → z): the index of the last point ahead of it, the point"""
    z = np.interp(rail[:, 1], *np.array(sorted(line), float).T) + off
    d = rail[:, 0] - z
    k = int(np.flatnonzero((d[:-1] > 0) & (d[1:] <= 0))[0])
    a = d[k] / (d[k] - d[k + 1])
    return k, rail[k] + (rail[k + 1] - rail[k]) * a


def panes():
    """the three windows of a side, closed lines (z, y) between the black round them: front door, rear door, the small one behind the bar"""
    side = lambda q: HO.seen(q[:, 0], q[:, 1], 'x', 1, far=1.3)
    W0 = sk.through(np.array(S.WINDOW), step=0.004)
    o = side(np.vstack([W0, np.stack([np.linspace(-1.1500, 0.7400, 120), YB(np.linspace(-1.1500, 0.7400, 120)) - 0.0400], 1)]))
    r = fk.inset(HO, o[~np.isnan(o).any(1)], RAIL)[:, [2, 1]]
    r = r[np.argsort(-r[:, 0])]
    r = r[(r[:, 1] > YB(r[:, 0]) + 0.0300)]
    top = sk.through(r[::4], step=0.004)
    low = lambda z: np.stack([z, YB(z) + 0.0290], 1)
    up = lambda line, y0, y1, off: (lambda y: np.stack([np.interp(y, *np.array(sorted(line), float).T) + off, y], 1))(np.linspace(y0, y1, 24))
    out = []
    ka, a = crossing(top, [(0.8, SAIL), (1.4, SAIL)])
    kb, b = crossing(top, B_FRONT)
    kc, c = crossing(top, B_REAR)
    kd, d = crossing(top, BAR, 0.0110)
    ke, e = crossing(top, BAR, -0.0110)
    foot = lambda line, off=0.0: (lambda z: float(YB(z)) + 0.0290)(np.interp(0.985, *np.array(sorted(line), float).T) + off)
    y = float(YB(SAIL)) + 0.0290
    out.append(np.vstack([[(SAIL, y)], [a], top[ka + 1:kb + 1], [b], up(B_FRONT, b[1], foot(B_FRONT), 0.0)[1:], low(np.linspace(np.interp(foot(B_FRONT), *np.array(sorted(B_FRONT)).T), SAIL, 60))[1:-1]]))
    out.append(np.vstack([up(B_REAR, foot(B_REAR), c[1], 0.0), top[kc + 1:kd + 1], up(BAR, d[1], foot(BAR, 0.011), 0.0110), low(np.linspace(np.interp(foot(BAR, 0.011), *np.array(sorted(BAR)).T) + 0.011, np.interp(foot(B_REAR), *np.array(sorted(B_REAR)).T), 50))[1:-1]]))
    z1 = float(top[-1, 0])
    out.append(np.vstack([up(BAR, foot(BAR, -0.011), e[1], -0.0110), top[ke + 1:], low(np.linspace(z1, np.interp(foot(BAR, -0.011), *np.array(sorted(BAR)).T) - 0.011, 24))[:-1]]))
    return [side(fk.dense(q, 0.004)) for q in out]


def side_glass(soup, L):
    """frameless doors: glass in the black rubber of the roof, the black pillar between the doors, the bar of the rear one"""
    inn = fk.sunk(HO, 0.0052)
    glass = dict(h=0.12, tol=0.0004, bend=2.0, turn=22, lmax=0.07)
    rings = panes()
    for q in rings:
        put(soup, 'glass', pk.panel(inn, X, fk.loop_of(pk.snap(inn, fk.inset(HO, q, -0.0050)), PANE), **glass), 'glass')
    W = L['window']
    zz = np.linspace(-1.1600, 0.7480, 160)
    belt = HO.seen(zz, YB(zz) - 0.0110, 'x', 1, far=1.3)
    o = np.vstack([W[(W[:, 1] > 0.905)], belt[(belt[:, 2] < 0.745) & (belt[:, 2] > -1.158)]])
    rim = raw(0.0030, 0.006, flat=True)
    p = pk.panel(HO, X, fk.loop_of(pk.snap(HO, o), HOLE), [fk.loop_of(q, rim) for q in rings], h=0.09, tol=0.0004, bend=4.0, turn=26)
    put(soup, 'frame_black', fk.lifted(p, HO, -0.0014), 'seals')
    # the weatherstrip's lip under the roof, the two rubbers between the doors' glasses
    rail = W[(W[:, 1] > 0.985)]
    put(soup, 'rubber_seal', fk.bead(HO, K.shifted(pk.snap(HO, rail), HO, 0.0085), 0.0150, 0.0030, closed=False, sink=0.002), 'seals')
    yy = np.linspace(1.3200, 0.9600, 30)
    mid = 0.5 * (np.interp(yy, *np.array(sorted(B_FRONT)).T) + np.interp(yy, *np.array(sorted(B_REAR)).T))
    q = HO.seen(mid, yy, 'x', 1, far=1.3)
    put(soup, 'rubber_seal', fk.bead(HO, q, 0.0100, 0.0030, closed=False, sink=0.002), 'seals')
    # the black strip along the doors' upper edge
    b = sk.resample(L['belt'][(L['belt'][:, 2] < 0.7400)], 0.02)
    zz = b[:, 2]
    tall = 0.0300 * ramp(0.7400, 0.7000, zz) + 0.0010
    a = HO.seen(zz, YB(zz) + tall, 'x', 1, far=1.3)
    c = HO.seen(zz, YB(zz) + 0.45 * tall, 'x', 1, far=1.3)
    na, nc = HO.normal(a), HO.normal(c)
    rows = [b - [0.0012, 0.0070, 0], b - [0.0014, 0.0020, 0], 0.35 * b + 0.65 * (c + nc * 0.0070) + [0, 0.0010, 0], c + nc * 0.0068, a + na * 0.0052, a + na * 0.0020 + [0, 0.0030, 0], a - na * 0.0060 + [0, 0.0030, 0]]
    put(soup, 'rubber_seal', fk.facing(pk.loft(np.array(rows), False, deg=50), (0.9, 0.5, 0)), 'seals')


# ---------------------------------------------------------------------------------------------------- the sides' small parts

PLATE = [(0.1140, -0.0060), (0.1120, 0.0130), (0.1000, 0.0320), (0.0760, 0.0418), (0.0300, 0.0440), (-0.0400, 0.0440), (-0.0860, 0.0420), (-0.1050, 0.0310), (-0.1130, 0.0100), (-0.1140, -0.0120), (-0.1100, -0.0300), (-0.0930, -0.0412), (-0.0500, -0.0440),
         (0.0500, -0.0440), (0.0920, -0.0412), (0.1090, -0.0290)]            # the handle's dished plate round its middle (z, y)
HOLLOW = [(0.0580, 0.0120), (0.0530, 0.0240), (0.0420, 0.0330), (0.0200, 0.0358), (-0.0150, 0.0358), (-0.0330, 0.0325), (-0.0430, 0.0225), (-0.0470, 0.0100), (-0.0490, -0.0080), (-0.0450, -0.0240), (-0.0330, -0.0340), (-0.0100, -0.0372), (0.0200, -0.0372),
          (0.0420, -0.0340), (0.0550, -0.0230), (0.0600, -0.0060)]           # what the hand reaches into
HANDLES = {'door_f': (-0.0430, 0.8365), 'door_r': (-0.9780, 0.8676)}


def handle(soup, L, panel, group, lock):
    """a dished plate in the door with a hollow behind a straight bar"""
    zc, yc = HANDLES[group]
    seen = lambda q, d: (lambda r: r - SH.normal(r) * d)(SH.seen(zc + q[:, 0], yc + q[:, 1], 'x', 1, far=1.3))
    s = arr(0.115, 0.044)
    P0 = around_(fk.dense(sk.through(np.array(PLATE), step=0.002, closed=True), 0.002), arr(0.0, 0.0), s, 88)
    H0 = around_(fk.dense(sk.through(np.array(HOLLOW), step=0.002, closed=True), 0.002), arr(0.0, 0.0), s, 88)
    K.skinned(soup, panel(L, [fk.loop_of(sk.resample(np.vstack([seen(P0, 0), seen(P0, 0)[:1]]), 0.0035)[:-1], raw(0.0020, 0.0060))]), group)
    ring = lambda k, d: seen(P0 + (H0 - P0) * k, d)
    rows = [ring(-0.02, 0.0040), ring(0.03, 0.0030), ring(0.10, 0.0032), ring(0.35, 0.0056), ring(0.68, 0.0088), ring(0.90, 0.0112), ring(0.97, 0.0130), ring(1.0, 0.0160), seen(H0 * 0.985, 0.0300), seen(H0 * 0.93, 0.0420)]
    put(soup, 'paint', fk.facing(pk.loft(np.array(rows), True, deg=60), (1, 0, 0)), group)
    put(soup, 'satin_black', fk.facing(pk.polygon(rows[-1]), (1, 0, 0)), 'front')
    # the bar
    zz = np.linspace(-0.0800, 0.0800, 25)
    end = np.clip((0.0800 - np.abs(zz)) / 0.010, 0, 1) ** 0.5
    a = 0.0104 * (0.62 + 0.38 * end)
    out = 0.0030 - 0.0090 * (np.abs(zz) / 0.080) ** 3 - 0.0040 * (1 - end)
    q = SH.seen(zc + zz, np.full(25, yc - 0.0014), 'x', 1, far=1.3)
    n = SH.normal(q)
    v = unit(arr(0, 1.0, 0) - n * n[:, 1:2])
    rows = []
    for i in range(25):
        o = sk.rounded([(-a[i], out[i] - 0.0130), (a[i], out[i] - 0.0130), (a[i], out[i]), (-a[i], out[i])], [0.0030, 0.0030, 0.0046, 0.0046], 4, same=True)
        rows.append(q[i] + v[i] * o[:, :1] + n[i] * o[:, 1:])
    put(soup, 'paint', K.out_of(pk.loft(np.array(rows), True, caps=(True, True), deg=50)), group)
    if lock:
        p = seen(arr((-0.0790, -0.0215)), 0.0085)[0]
        n = SH.normal(p[None])[0]
        put(soup, 'chrome', fk.turn([(0.0098, -0.0030), (0.0096, 0.0018), (0.0086, 0.0026), (0.0074, 0.0018)], p, n, 26, up=(0, 1, 0), deg=40)[:3], 'rear')
        put(soup, 'c_metal', fk.turn([(0.0074, 0.0018), (0.0, 0.0020)], p, n, 22, up=(0, 1, 0), deg=40)[:3], 'rear')
        box(soup, 'satin_black', p + n * 0.0020, (0.0010, 0.0080, 0.0018), 0.0002, both=True, group='seals')


def door_f(soup, L):
    handle(soup, L, P.door_f, 'door_f', True)


def door_r(soup, L):
    handle(soup, L, P.door_r, 'door_r', False)


def wing(soup, L):
    """the front wing with its oval side lamp"""
    K.skinned(soup, P.wing(L), 'wing')
    (z, y), w, h = S.SIDE_LAMP
    a = np.arange(48) * 2 * math.pi / 48
    o = np.stack([z + w / 2 * np.cos(a), y + h / 2 * np.sin(a)], 1)
    ln = SH.seen(o[:, 0], o[:, 1], 'x', 1, far=1.3)
    part, uv = fk.shade_ring(SH, ln, step=0.003)
    put(soup, 'paint', part, 'wing', uv=uv)
    p = fk.plaque(SH, X, ln, 0.0056, 0.0050, seg=3, bend=3.0)
    put(soup, 'lens_side', p[:3], uv=boxed(p[0], (z - w / 2, y - h / 2), (z + w / 2, y + h / 2), 2, 1))


def quarter(soup, L):
    """rear wing, rear pillar, the roof's side and the windscreen pillar; on the right with the fuel lid"""
    K.skinned(soup, P.quarter(L), 'quarter', both=False)
    (z0, y0), (z1, y1) = S.FUEL
    o = np.array(sk.rounded([(z0, y0), (z1, y0), (z1, y1), (z0, y1)], 0.0260, 6))
    line = K.side_line(np.vstack([o, o[:1]]), SH)
    soup.add('paint', P.quarter(L, [[(line, GAP)]]), mirror=True, group='quarter')
    soup.add('paint', pk.panel(SH, P.SIDE_CHART, [(line, GAP)]), mirror=True, group='quarter')
    K.gap_backs(soup, [(SH, np.vstack([line, line[1:3]]))])


# ---------------------------------------------------------------------------------------------------- mirrors

# the door mirror's housing: a dome with full corners over the outline of its opening, whose way forwards leans inwards. Fitted to its outlines in eight pictures of five cars
MIRROR = dict(x=0.9133, z=0.5041, beta=0.0884, y=0.9790, ai=0.0858, ao=0.0802, bu=0.0627, bd=0.0658, no=3.2519, sk=0.0539, di=0.1477, dm=0.1485, do=0.1331, full=2.7682, tilt=0.0268, lean=-0.4694)
MIRROR_GLASS = dict(ai=0.0744, ao=0.0583, bu=0.0512, bd=0.0471, no=4.1537, sk=0.0539)


def _oval(ai, ao, bu, bd, no, sk_, n=96):
    a = np.arange(n) * 2 * math.pi / n
    c, s = np.cos(a), np.sin(a)
    r = (np.abs(c) ** no + np.abs(s) ** no) ** (-1 / no)
    u, v = r * c, r * s
    y = np.where(v > 0, v * bu, v * bd)
    return np.stack([np.where(u > 0, u * ao, u * ai) + sk_ * y, y], 1)


class Leaning(fk.Housing):
    """a housing whose depth runs forwards and inwards (`lean`) from an opening that is tipped back by `tilt`"""

    def local(self, Q):
        q = super().local(Q)
        d = q[..., 2]
        return np.stack([q[..., 0] - MIRROR['lean'] * d, q[..., 1], d - MIRROR['tilt'] * (q[..., 1] - MIRROR['y'])], -1)

    def world(self, w, y, d):
        w, y, d = np.broadcast_arrays(*(np.asarray(v, float) for v in (w, y, d)))
        d = d + MIRROR['tilt'] * (y - MIRROR['y'])
        return super().world(w + MIRROR['lean'] * d, y, d)


def housing():
    m = MIRROR
    o = _oval(*(m[k] for k in ('ai', 'ao', 'bu', 'bd', 'no', 'sk'))) + [0.0, m['y']]
    deep = lambda w, y: np.where(w > 0, m['dm'] + (m['do'] - m['dm']) * np.minimum(w / m['ao'], 1.2) ** 2, m['dm'] + (m['di'] - m['dm']) * np.minimum(-w / m['ai'], 1.2) ** 2)
    return Leaning(o, deep, m['beta'], (m['x'], m['z']), (0.0, m['y']), big=1.0, full=m['full'])


def mirrors(soup, L):
    """a painted shell over the housing's front; its rear edge, its lower lip, its inner end and the foot on the black sail are plastic"""
    h = housing()
    G = sk.Globe(h.world(0.0, h.mid[1], 0.050), 1, 0.13)
    # the shell's edge: how far it is from being cut by the planes that bound it, looked for from the nose outwards
    low = lambda w: h.mid[1] - 0.0430 - 0.10 * (w + 0.02)
    g = lambda q: sk.smin(sk.smin(q[..., 2] - 0.0120, (q[..., 1] - low(q[..., 0])) * 0.95, 0.010), (q[..., 0] + h_in(q)) * 1.0, 0.012)
    h_in = lambda q: MIRROR['ai'] - 0.0150
    a = np.arange(120) * 2 * math.pi / 120
    el = np.radians(np.linspace(88, -40, 129))
    c0 = h.world(0.0, h.mid[1], 0.050)
    ex, ey, ez = (h.world(*(arr(0.0, h.mid[1], 0.050) + v)) - c0 for v in (arr(1, 0, 0), arr(0, 1, 0), arr(0, 0, 1)))
    dirs = np.cos(el)[:, None, None] * (np.cos(a)[None, :, None] * ex + np.sin(a)[None, :, None] * ey) + np.sin(el)[:, None, None] * ez
    F = dirs.reshape(-1, 3)
    F = F / np.linalg.norm(F, axis=1, keepdims=True)
    hit = h.body.shoot(c0 + F * 0.30, -F, 0.0, 0.30, 120).reshape(len(el), len(a), 3)
    G_ = np.where(np.isnan(hit).any(-1), -1.0, g(h.local(np.nan_to_num(hit))))
    split = []
    for j in range(len(a)):
        k = int(np.argmax(G_[:, j] < 0))
        t = G_[k - 1, j] / (G_[k - 1, j] - G_[k, j])
        split.append(hit[k - 1, j] + (hit[k, j] - hit[k - 1, j]) * t)
    split = pk.snap(h.body, sk.resample(np.vstack([split, split[:1]]), 0.004)[:-1])
    line = pk.snap(h.body, sk.resample(h.outline, 0.004, closed=True))
    fine = dict(h=0.040, tol=0.0003, bend=2.2, turn=20.0, lmin=0.004)
    put(soup, 'paint', pk.panel(h.body, G, fk.loop_of(split, raw(0.0012, 0.0030)), **fine), 'mirror')
    b = pk.panel(h.body, G, fk.loop_of(line, raw(0.0020, 0.0040)), [fk.loop_of(split, raw())], **fine)
    put(soup, 'trim_plastic', fk.lifted(b, h.body, -0.0012), 'mirror')
    # the frame round the glass
    q = h.local(line)[:, :2]
    s = arr(0.080, 0.060)
    c = arr(0.0, h.mid[1])
    O = around_(q, c, s, 88)
    I = around_(_oval(*(MIRROR_GLASS[k] for k in ('ai', 'ao', 'bu', 'bd', 'no', 'sk'))) + c, c, s, 88)
    row = lambda k, d: (lambda e: h.world(e[:, 0], e[:, 1], np.full(88, d)))(O + (I - O) * k)
    back = h.world(0.0, 0.0, -1.0) - h.world(0.0, 0.0, 0.0)
    put(soup, 'trim_plastic', fk.facing(pk.loft(np.array([row(0.10, 0.0030), row(0.16, -0.0010), row(0.30, -0.0022), row(0.80, 0.0010), row(0.94, 0.0030), row(1.0, 0.0090), row(1.02, 0.0110)]), True, deg=60), back), 'mirror')
    put(soup, 'mirror_chrome', fk.facing(pk.polygon(row(1.01, 0.0105)), back), 'mirror')
    # the foot: from the sail out under the housing's inner end
    rows = []
    for x, z0, z1, y0, y1 in ((0.7050, 0.4850, 0.7000, 0.8950, 0.9560), (0.7250, 0.4920, 0.6900, 0.8960, 0.9520), (0.7450, 0.5000, 0.6780, 0.8980, 0.9450), (0.7700, 0.5080, 0.6620, 0.9010, 0.9390), (0.8000, 0.5150, 0.6440, 0.9060, 0.9370), (0.8300, 0.5220, 0.6260, 0.9110, 0.9390),
                              (0.8600, 0.5300, 0.6060, 0.9160, 0.9440), (0.8850, 0.5380, 0.5900, 0.9210, 0.9500)):
        k = 0.45 * (y1 - y0)
        o = sk.rounded([(z0, y0 + 0.35 * (y1 - y0)), (0.5 * (z0 + z1), y0), (z1, y0 + 0.30 * (y1 - y0)), (z1 - 0.012, y1 - 0.25 * (y1 - y0)), (0.5 * (z0 + z1), y1), (z0 + 0.006, y1 - 0.15 * (y1 - y0))], [0.6 * k, 0.05, 0.5 * k, 0.6 * k, 0.05, 0.5 * k], 4, same=True)
        rows.append(np.stack([np.full(len(o), x), o[:, 1], o[:, 0]], 1))
    put(soup, 'trim_plastic', K.out_of(pk.loft(np.array(rows), True, deg=60)), 'mirror')
    # the sail in the window's front corner
    W0 = sk.through(np.array(S.WINDOW), step=0.004)
    top = W0[(W0[:, 0] < 0.7500) & (W0[:, 0] > 0.5480) & (W0[:, 1] > 0.9000)] - [0.0030, 0.0060]
    o = np.vstack([top, [(0.5360, 1.0640), (0.5290, 1.0480), (0.5200, 0.9900), (0.5120, 0.9350), (0.5120, float(YB(0.512)) + 0.0020)], np.stack([np.linspace(0.5300, 0.7440, 24), YB(np.linspace(0.5300, 0.7440, 24)) + 0.0020], 1)])
    ln = HO.seen(o[:, 0], o[:, 1], 'x', 1, far=1.3)
    put(soup, 'trim_plastic', fk.plaque(HO, X, sk.resample(np.vstack([ln, ln[:1]]), 0.004)[:-1], 0.0070, 0.0035, depth=0.012, bend=4, lmax=0.06), 'mirror')


# ---------------------------------------------------------------------------------------------------- wipers, plates, gaps

def wipers(soup, L):
    y = lambda x, z: float(HO.seen(np.array([x]), np.array([z]), 'y', 1, far=1.6)[0, 1])
    K.wiper(soup, HO, 'y', 1, (-0.6000, 0.8180), (-0.0600, 0.8680), (-0.6500, y(0.65, 0.845) - 0.004, 0.8850), far=1.6)
    K.wiper(soup, HO, 'y', 1, (0.0300, 0.8700), (0.5400, 0.8160), (-0.0300, y(0.03, 0.90) - 0.004, 0.9350), far=1.6)


def plates(soup, L):
    K.plate(soup, (0.0, 0.4330, 2.1960), 1, 0.0, bracket=0.018)
    K.plate(soup, (0.0, 0.4580, -2.2130), -1, -2.0, bracket=0.0)


def gap_backs(soup, L):
    ring = lambda *names: (lambda q: np.vstack([q, q[1:4]]))(np.vstack([L[k][:-1] for k in names]))
    lamp, tail = ring('lamp_top', 'lamp_out', 'lamp_low'), ring('tail_top', 'tail_out', 'tail_low')
    lines = [(SH, L[k]) for k in ('foot', 'boot_front', 'wing_joint', 'tail_joint', 'wing_tip')] + [(LO, L['bonnet_rear'])]
    lines += [(SH, L[k], (0.0, 0.009)) for k in ('gap_f', 'gap_m')] + [(SH, L['gap_r'], (0.0, 0.0))]
    lines += [(SH, K.cut(L['boot_low'], lo=0.0)), (SH, L['boot_gap']), (SH, np.vstack([L['cover'], L['cover'][1:4]]))]
    lines += [(SH, L['nose_joint'], (-0.0040, 0.009)), (SH, L['bonnet_side'], (-0.0040, 0.009))]
    K.gap_backs(soup, lines, stops=(lamp, tail), arches=(L['arch_f'], L['arch_r']))
    K.gap_backs(soup, [(SH, lamp, (0.0, 0.0), 0.010), (SH, tail, (0.0, 0.0), 0.010)], width=0.0080)
    for c in (L['tail_low'][-1], L['lamp_top'][0]):
        put(soup, 'u_seal', fk.turn([(0.0220, -0.0085), (0.0, -0.0085)], c, SH.normal(c[None])[0], 16)[:3], 'gaps')
    for k, z in (('skirt_f', 1), ('skirt_r', -1)):                           # the skirt's ends
        q = L[k][L[k][:, 1] > 0.1920] - [0.0015, 0, -0.0006 * z]           # (before the rim's own wall: that is painted)
        put(soup, 'satin_black', fk.facing(pk.polygon(np.vstack([q, [(0.730, q[-1, 1], q[-1, 2]), (0.730, q[0, 1], q[0, 2])]])), (0, 0, z)), 'gaps')
    under(soup, SH, K.cut(L['sill'], -0.88, 0.80, 2), 0.0140, 0.0120)


PARTS = {f.__name__: f for f in (front_bumper, fog_cover, headlamp, tail_lamps, rear_bumper, boot, rear_wing, bonnet, scoop, screens, side_glass, door_f, door_r, wing, quarter, mirrors, wipers, plates, gap_backs)}

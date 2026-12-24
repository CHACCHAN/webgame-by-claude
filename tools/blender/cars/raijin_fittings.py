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
    q = sk.resample(K.cut(L['grille_top'], 0.0), 0.03)                       # under the bonnet's edge
    put(soup, 'satin_black', K.facing_down(pk.loft(np.array([q + [0, -0.0030, -0.0060], np.stack([q[:, 0], q[:, 1] - 0.0010, MESH_Z(q[:, 0]) - 0.004], 1)]), False)) if hasattr(K, 'facing_down') else
        fk.facing(pk.loft(np.array([q + [0, -0.0030, -0.0060], np.stack([q[:, 0], q[:, 1] - 0.0010, MESH_Z(q[:, 0]) - 0.004], 1)]), False), (0, -1, 0)), 'front')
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


COVER_DENT = lambda x, y: 0.0125 * ramp(0.4550, 0.5330, x) * (x < 0.5400) * ramp(0.2880, 0.3020, y) * ramp(0.4440, 0.4300, y)
COVER = sk.Body(lambda x, y, z: SH.f(x, y, z) + COVER_DENT(x, y))


def fog_cover(soup, L):
    """the cover in the place of a fog lamp: its inner third runs back to an upright slot"""
    (x0, y0), (x1, y1) = S.COVER_SLOT
    o = fk.dense(sk.rounded([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], 0.0030, 3), 0.0035)
    slot = np.stack([o[:, 0], o[:, 1], ahead(o, COVER)[:, 2]], 1)
    xs, ys = np.array([0.4560, 0.4750, 0.4950, 0.5150, 0.5270]), np.linspace(0.3060, 0.4270, 24)
    rows = [ahead(np.stack([np.full(24, x), ys], 1), COVER) for x in xs]
    p = pk.panel(COVER, P.NOSE_CHART, fk.loop_of(L['cover'], GAP), [fk.loop_of(slot, P.SLOT_RIM)], creases=[rows], lmin=0.004)
    K.skinned(soup, p, 'fog_cover')
    w, far = pk.walls(p.rings[1], P.SLOT_RIM, lambda Q: Q * [1, 1, 0] + [0, 0, ahead([(0.540, 0.366)], SH)[0, 2] - 0.0340], rows=1)
    put(soup, 'satin_black', w, 'front')
    put(soup, 'u_seal', fk.facing(pk.polygon(far), (0, 0, 1)), 'front')


# ---------------------------------------------------------------------------------------------------- headlamps

LAMP_CHART = sk.Globe((0.36, 0.45, 1.60), 1, 0.8)
AXIS_I, AXIS_O, AXIS_P = unit(arr(0.05, 0.0, 1.0)), unit(arr(0.22, 0.0, 1.0)), unit(arr(0.45, 0.06, 1.0))
INNER = (arr(0.5060, 0.6090, 2.0020), 0.0560)                              # the high beam's bowl: its rim's middle and radius
OUTER = (arr(0.6480, 0.6290, 1.9220), 0.0620)                              # the dipped beam's
POSITION = (arr(0.6990, 0.7040, 1.8660), 0.0215)
SEAL = 0.0062
WALL = sk.Curve((0.430, 2.0180), (0.5060, 2.0010), (0.5600, 1.9860), (0.6000, 1.9480), (0.6480, 1.9210), (0.7000, 1.8720), (0.7550, 1.8000))      # the housing's upright back: its z over x
AMBER = [(0.4660, 0.6780), (0.5000, 0.6950), (0.5400, 0.7090), (0.5850, 0.7205), (0.6320, 0.7300), (0.6560, 0.7330), (0.6300, 0.7020), (0.6060, 0.6710), (0.5870, 0.6430), (0.5780, 0.6320), (0.5700, 0.6450), (0.5560, 0.6620), (0.5300, 0.6765), (0.5000, 0.6830)]


def lamp_line(L):
    return sk.chain((L['lamp_top'], GAP), (L['lamp_out'], GAP), (L['lamp_low'], GAP), near=0.03)


def headlamp(soup, L):
    """
    A clear cover in a thin black rim; behind it a silver housing whose back stands upright and steps back outwards. A round bowl
    with a small lens, a large ribbed bowl, the amber field between and over them, a small round lamp in the upper corner.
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

    def eye(c, r, ax):
        """a round hole in the housing's back, seen along ax, 3 mm off its sides"""
        a = np.arange(64) * 2 * math.pi / 64
        e1 = unit(np.cross((0.0, 1.0, 0.0), ax))
        q = c + r * np.cos(a)[:, None] * e1 + r * np.sin(a)[:, None] * arr(0, 1.0, 0)
        for _ in range(16):
            d = edge.sd(q[:, 0], q[:, 1], 0.3)
            q = np.where((d > -0.0030)[:, None], q + (c - q) * 0.03, q)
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
    (ci, ri), (co, ro), (cp, rp) = INNER, OUTER, POSITION
    hi, ho, hp = eye(ci, ri + 0.0020, AXIS_I), eye(co, ro + 0.0010, AXIS_O), eye(cp, rp + 0.0030, AXIS_P)
    hs = pk.panel(HB, sk.Flat('z', 1, 2.4), fk.loop_of(Q, HOLE), [fk.loop_of(hi, e[0]), fk.loop_of(ho, e[1]), fk.loop_of(hp, e[2])], h=0.05, tol=0.0004, bend=3.0, turn=24)
    put(soup, 'lamp_silver', hs)
    # the inner lamp: a broad bright ring, a smooth bowl, the ball of its lens
    put(soup, 'lamp_chrome', fk.turn([(ri + 0.0030, -0.0300), (ri + 0.0030, -0.0010), (ri + 0.0018, 0.0002), (ri - 0.0020, 0.0002), (ri - 0.0042, -0.0030)], ci, AXIS_I, 56, deg=40)[:3])
    put(soup, 'lamp_chrome', fk.turn([(ri - 0.0042, -0.0030), (0.0480, -0.0100), (0.0400, -0.0200), (0.0320, -0.0270), (0.0262, -0.0300)], ci, AXIS_I, 48, deg=60)[:3])
    put(soup, 'lamp_dark', fk.turn([(0.0262, -0.0300), (0.0250, -0.0225), (0.0236, -0.0225), (0.0230, -0.0300)], ci, AXIS_I, 40, deg=40)[:3])
    p, n, t, uv = fk.polar_plate(ci - AXIS_I * 0.0300, AXIS_I, 0.0232, bulge=0.0150, rings=6, n=40)
    put(soup, 'headlight', (p, n, t), uv=fk.in_cell(uv, 0.0, 0.5, 1.0, 1.0))
    # the outer one: a deep ribbed bowl round a capped bulb
    w, _ = pk.walls(hs.rings[2], e[1], onto(co, AXIS_O, ro - 0.0030, -0.0100), rows=1)
    put(soup, 'lamp_chrome', w)
    q = fk.turn([(ro - 0.0030, -0.0100), (0.0560, -0.0210), (0.0500, -0.0310), (0.0410, -0.0410), (0.0300, -0.0490), (0.0170, -0.0540), (0.0, -0.0555)], co, AXIS_O, 52, deg=60)
    e1, e2, _ = pk.basis(AXIS_O)
    d = q[0] - co
    put(soup, 'headlight', q[:3], uv=np.stack([0.5 + d @ e1 / (2 * ro), 0.25 + d @ e2 / (4 * ro)], 1))
    put(soup, 'lamp_chrome', fk.turn([(0.0100, -0.002), (0.0066, 0.004), (0.0060, 0.016), (0.0092, 0.0175), (0.0096, 0.0240), (0.0080, 0.0300), (0.0042, 0.0330), (0.0, 0.0335)], co - AXIS_O * 0.0550, AXIS_O, 20, deg=50)[:3])
    # the position lamp
    w, _ = pk.walls(hs.rings[3], e[2], onto(cp, AXIS_P, rp, -0.0040), rows=1)
    put(soup, 'lamp_silver', w)
    put(soup, 'lamp_chrome', fk.turn([(rp, -0.0040), (0.0180, -0.0100), (0.0130, -0.0160), (0.0070, -0.0190), (0.0, -0.0195)], cp, AXIS_P, 32, deg=60)[:3])
    put(soup, 'lens_ball_clear', fk.polar_plate(cp - AXIS_P * 0.0185, AXIS_P, 0.0062, bulge=0.0100, rings=4, n=20)[:3])
    # the indicator's field: amber mirrors close under the cover
    in_ = fk.sunk(SH, 0.0100)
    o = ahead(fk.dense(sk.through(np.vstack([AMBER, AMBER[:1]])[:-1], step=0.002, closed=True), 0.0040), in_)
    a = pk.panel(in_, LAMP_CHART, fk.loop_of(o, raw(0.0012, 0.0100)), h=0.03, tol=0.0003, bend=2.0, turn=20)
    lo, hi_ = np.min(AMBER, 0) - 0.002, np.max(AMBER, 0) + 0.002
    put(soup, 'lens_amber', a, uv=boxed(a.P, lo, hi_))


# ---------------------------------------------------------------------------------------------------- the tail

TAIL_CHART = sk.Globe((0.36, 0.70, -1.62), -1, 0.8)
WHITE = [(0.7350, 0.8950), (0.6200, 0.8850), (0.5500, 0.8700), (0.5150, 0.8580), (0.4970, 0.8380), (0.4860, 0.8080), (0.5900, 0.8180), (0.7350, 0.8250)]      # the clear chamber: seen from behind
BRAKE = ((0.5020, 0.7350), 0.0570)                                         # the round lens
_z = np.linspace(-1.80, -2.13, 200)
_o = SH.seen(_z, np.full(200, 0.790), 'x', 1, far=1.3)                       # the lamp's section at half height: the picture is told along it
_o = np.vstack([behind([(x, 0.790) for x in np.linspace(0.38, 0.52, 40)]), _o[::-1][(_o[::-1][:, 0] > 0.5205)]])
_l = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(_o, axis=0), axis=1))])
ALONG0 = float(np.interp(0.5755, _o[:, 0], _l))


def lens_uv(q):
    """
    The picture's coordinates: metres along the lamp from its reversing bulbs, metres up, in the box of the present model's lens
    (raijin_data.TAIL_BOX): the game lights the two white bulbs at the same place of both (rearOptics.ts `combined`)
    """
    q = np.asarray(q, float)
    k = np.argmin((q[:, None, 0] - _o[None, :, 0]) ** 2 + (q[:, None, 2] - _o[None, :, 2]) ** 2, 1)
    return np.stack([(_l[k] - ALONG0 + 0.225) / 0.545, 1 - (0.150 - (q[:, 1] - 0.7735)) / 0.265], 1)


def tail_lamps(soup, L):
    """a red cover; its upper chamber is clear, with the bulbs before their bowls; a round lens stands a little proud"""
    loop = sk.chain((L['tail_top'], GAP), (L['tail_out'], GAP), (L['tail_low'], GAP), near=0.03)
    C = fk.closed(loop)
    put(soup, 'rubber_seal', fk.bead(SH, fk.inset(SH, C, 0.0034), 0.0052, 0.0010, sink=0.0050), 'seals')
    cover = pk.panel(SH, TAIL_CHART, fk.loop_of(fk.inset(SH, C, 0.0058), PANE), h=0.05, tol=0.0002, bend=1.6, turn=20)
    put(soup, 'lamp_cover', fk.lifted(cover, SH, -0.0006), 'lamp_cover')
    low, deep = fk.sunk(SH, 0.0046), fk.sunk(SH, 0.0300)
    e = raw(0.0014)
    w0 = behind(K.eased(WHITE, 0.0070, 0.0035), low)
    c = behind([BRAKE[0]], low)[0]
    ax = unit(low.normal(c[None])[0] * [1, 0.6, 1])
    e1, e2, _ = pk.basis(ax)
    a = np.arange(64) * 2 * math.pi / 64
    r = BRAKE[1]
    q = c + r * (np.cos(a)[:, None] * e1 + np.sin(a)[:, None] * e2)
    q = low.shoot(q + ax * 0.05, np.broadcast_to(-ax, q.shape), 0.0, 0.12, 60)
    red = pk.panel(low, TAIL_CHART, fk.loop_of(pk.snap(low, fk.inset(SH, C, 0.0045)), HOLE), [fk.loop_of(w0, e), fk.loop_of(q, HOLE)], h=0.018, tol=0.0004, bend=3.0, turn=26, lmax=0.018)
    put(soup, 'taillight', red, uv=lens_uv(red.P))
    p = fk.polar_plate(c - ax * 0.0006, ax, r, bulge=0.0050, rings=7, n=64)
    put(soup, 'taillight', p[:3], uv=lens_uv(p[0]))
    w, far = pk.walls(red.rings[1], e, lambda Q: deep.seen(0.62 + (Q[:, 0] - 0.62) * 0.96, 0.855 + (Q[:, 1] - 0.855) * 0.90, 'z', -1, far=2.7), rows=1)
    put(soup, 'lamp_silver', w)
    f = pk.panel(deep, TAIL_CHART, fk.loop_of(np.asarray(far)[:], HOLE), h=0.018, tol=0.0006, bend=4.0, turn=26, lmax=0.020)
    put(soup, 'taillight', f, uv=lens_uv(f.P))
    for (x, y), mat in (((0.5630, 0.8370), 'lens_ball_clear'), ((0.6500, 0.8520), 'lens_ball_amber')):
        c = behind([(x, y)], deep)[0]
        put(soup, mat, fk.turn([(0.0110, -0.002), (0.0110, 0.0060), (0.0085, 0.0125), (0.0040, 0.0160), (0.0, 0.0165)], c, unit(deep.normal(c[None])[0] * [0.6, 0.4, 1]), 22, deg=60)[:3])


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


# the letters on the lid, in our own strokes: millimetres right of the car's middle and over their base line, as seen from behind
SCRIPT = [[(-395, 24), (-389, 0), (-377, 18), (-370, 0), (-353, 24)], [(-353, 0), (-346, 24), (-326, 24), (-321, 19), (-325, 13), (-349, 12)], [(-336, 12), (-325, 0)], [(-311, 24), (-292, 0)], [(-281, 24), (-321, 0)]]


def boot(soup, L):
    K.skinned(soup, P.boot(L), 'boot')
    c = behind([(0.2620, 0.7120)])[0] * [-1, 1, 1]                           # the lock, on the right
    n = SH.normal(c[None])[0]
    put(soup, 'chrome', fk.turn([(0.0155, -0.002), (0.0152, 0.0016), (0.0136, 0.0028), (0.0112, 0.0022), (0.0104, 0.0006)], c, n, 30, deg=35)[:3], 'rear', both=False)
    put(soup, 'c_metal', fk.turn([(0.0104, 0.0006), (0.0094, 0.0014), (0.0, 0.0015)], c, n, 24, deg=35)[:3], 'rear', both=False)
    box(soup, 'satin_black', c + n * 0.0015, (0.0018, 0.0096, 0.0010), 0.0002, group='rear')
    for q in SCRIPT:
        q = np.array(q, float) * 0.001
        K.stroke(soup, 'badge', SH, behind(np.stack([-q[:, 0], 0.7100 + q[:, 1]], 1)), 0.0048, 0.0014, step=0.0032)
    o = np.array([(0.2790, 0.6920), (0.3960, 0.6920), (0.3960, 0.7030), (0.2790, 0.7030)])
    put(soup, 'badge', fk.plaque(SH, BACK, behind(fk.dense(sk.rounded(o, 0.0020, 3), 0.004)), 0.0014, 0.0008, bend=4.0)[:3], 'badge', both=False)


# the rear wing: one closed body. Its front and its rear edge on the outer side, from under the lid up round the fold into the plate, over its shoulder into
# the blade and across to the car's middle, points of one place together; how thick it is, how blunt its rear edge
WING_FRONT = [(0.5700, 0.9800, -1.7300), (0.6120, 1.0030, -1.7250), (0.6400, 1.0250, -1.7270), (0.6640, 1.0480, -1.7330), (0.6800, 1.0780, -1.7440), (0.6830, 1.1050, -1.7560), (0.6700, 1.1520, -1.7760), (0.6560, 1.2050, -1.8000), (0.6410, 1.2500, -1.8210),
              (0.6270, 1.2740, -1.8370), (0.6030, 1.2800, -1.8480), (0.5700, 1.2740, -1.8560), (0.5000, 1.2690, -1.8620), (0.3000, 1.2690, -1.8650), (0.1000, 1.2690, -1.8660), (0.0, 1.2690, -1.8660), (-0.1000, 1.2690, -1.8660)]
WING_REAR = [(0.5700, 0.9800, -1.9500), (0.6120, 1.0050, -1.9560), (0.6400, 1.0270, -1.9760), (0.6640, 1.0480, -2.0100), (0.6810, 1.0780, -2.0360), (0.6840, 1.1050, -2.0420), (0.6710, 1.1520, -2.0410), (0.6570, 1.2050, -2.0400), (0.6430, 1.2560, -2.0380),
             (0.6290, 1.2850, -2.0350), (0.6050, 1.2920, -2.0330), (0.5700, 1.2860, -2.0320), (0.5000, 1.2830, -2.0320), (0.3000, 1.2830, -2.0330), (0.1000, 1.2830, -2.0340), (0.0, 1.2830, -2.0340), (-0.1000, 1.2830, -2.0340)]
WING_THICK = [0.0300, 0.0320, 0.0340, 0.0330, 0.0300, 0.0290, 0.0280, 0.0275, 0.0270, 0.0275, 0.0290, 0.0290, 0.0280, 0.0275, 0.0275, 0.0275, 0.0275]
WING_BLUNT = [0.0200, 0.0200, 0.0220, 0.0230, 0.0230, 0.0230, 0.0210, 0.0190, 0.0180, 0.0170, 0.0165, 0.0160, 0.0150, 0.0145, 0.0145, 0.0145, 0.0145]
STOP = ((-0.1370, 1.0110), (0.1370, 1.0250))


def rear_edge(x):
    """where the lid ends under the wing's foot: z over x"""
    return SH.seen(np.asarray(x, float), np.full(np.shape(x), 0.9900), 'z', -1, far=2.7)[..., 2]


def rear_wing(soup, L):
    t = np.concatenate([np.linspace(0, 1, 4), np.linspace(1, 11, 51)[1:], np.linspace(11, 15, 11)[1:]])
    A, B = spline(WING_FRONT, t), spline(WING_REAR, t)
    th, te = (sk.Curve(*zip(range(17), q))(t) for q in (WING_THICK, WING_BLUNT))
    along, chord = unit(np.gradient(0.5 * (A + B), axis=0)), B - A
    along[-1] = (-1, 0, 0)
    m = unit(np.cross(along, unit(chord)))
    m = m * (-1 if (m * (arr(0.0, 1.15, -1.95) - 0.5 * (A + B))).sum() < 0 else 1)
    rows = []
    for a, d, inn, h, k in zip(A, chord, m, th, te):
        c = np.linalg.norm(d)
        o = sk.rounded([(0.0, 0.0), (c, 0.0), (c, k), (0.40 * c, h), (0.0, 0.80 * h)], [0.46 * h, 0.0050, 0.0050, 0.10, 0.42 * h], 6, same=True)
        rows.append(a + (o[:, 0] / c)[:, None] * d + o[:, 1][:, None] * inn)
    V = np.array(rows)
    p = K.out_of(pk.loft(V, True, deg=40))
    keep = (SH(p[0]) > -0.012)[p[2]].any(1)
    put(soup, 'paint', (p[0], p[1], p[2][keep]), 'rear_wing')
    # its foot: a bar along the lid's rear edge, its rear face upright with the high stop lamp in it, its top running down to the lid ahead
    xs = np.linspace(0.0, 0.6480, 30)
    zr = rear_edge(np.minimum(xs, 0.6000)) - 0.0050 + 0.55 * np.maximum(xs - 0.600, 0)
    zf = np.interp(xs, (0.0, 0.20, 0.40, 0.55, 0.6480), (-1.9000, -1.8850, -1.8400, -1.7700, -1.7300))
    top = np.interp(xs, (0.0, 0.20, 0.40, 0.55, 0.60, 0.6480), (1.0610, 1.0600, 1.0570, 1.0540, 1.0560, 1.0600))
    low = np.interp(xs, (0.0, 0.30, 0.42, 0.60, 0.6480), (0.9900, 0.9870, 0.9850, 0.9900, 1.0100))
    rows = []
    for x, a, b, y1, y0 in zip(xs, zf, zr, top, low):
        yf = float(SH.seen(np.array([min(x, 0.60)]), np.array([a]), 'y', 1, far=1.6)[0, 1])
        o = sk.rounded([(b + 0.030, y0 - 0.012), (b, y0), (b + 0.0060, y1), (b + 0.045, y1 - 0.004), (a, yf - 0.004), (a + 0.0, yf - 0.030)], [0, 0.0060, 0.0090, 0.060, 0.0, 0.0], 6, same=True)
        rows.append(np.stack([np.full(len(o), x), o[:, 1], o[:, 0]], 1))
    V = np.array(rows)
    put(soup, 'paint', K.out_of(pk.loft(V, True, caps=(False, True), deg=32)), 'rear_wing')
    n = V.shape[1]
    foot = np.array([v[int(np.argmin(np.abs(v[:, 2] - a) + 9 * (v[:, 1] < v[:, 1].max() - 0.2)))] for v, a in zip(V, zf)])
    # the stop lamp in the rear face
    (x0, y0), (x1, y1) = STOP
    face = lambda u: rear_edge(np.abs(u)) - 0.0050 + 0.0035
    o = np.array(sk.rounded([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], 0.0030, 3))
    o = fk.dense(o, 0.012)
    for w, mat, h in ((0.0045, 'satin_black', 0.0010), (0.0, 'lamp_clear', 0.0022)):
        q = o + np.stack([np.sign(o[:, 0]) * w * 2.2, np.sign(o[:, 1] - 0.5 * (y0 + y1)) * w], 1)
        place = lambda u, v, t: np.stack([u, v, face(u) - t], -1)
        p = fk.prism(q, -0.0080, h, place, r=0.0010, seg=1)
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
    put(soup, 'satin_black', K.into(pk.loft(np.array([q, q + (far - q) * 0.08, far]), False, deg=50), (0.0, 0.9150, 1.52)), 'front')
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
    put(soup, 'u_seal', fk.facing(pk.polygon(arr((-0.26, 0.86, 1.385), (0.26, 0.86, 1.385), (0.26, 0.97, 1.385), (-0.26, 0.97, 1.385))), (0, 0, 1)), 'front', both=False)
    for x in (0.0600, 0.1650):
        ys = np.linspace(0.8860, 0.9440, 8)
        z0 = 1.4980 + 0.030 * ((ys - 0.886) / 0.058) ** 0.7 - 0.10 * x * x
        path = np.stack([x + 0.010 * np.sin(math.pi * (ys - 0.886) / 0.058), ys, z0], 1)
        put(soup, 'satin_black', pk.sweep(path, (0, 0, 1), [(-0.0016, -0.0500), (0.0016, -0.0500), (0.0016, 0.0), (-0.0016, 0.0)], deg=40), 'front')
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


PARTS = {f.__name__: f for f in (front_bumper, fog_cover, headlamp, tail_lamps, rear_bumper, boot, rear_wing, bonnet, scoop)}

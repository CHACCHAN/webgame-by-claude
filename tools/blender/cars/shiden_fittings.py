"""
What sits in and on the RX-7's skin (shiden_panels): the openings of the nose with their lamps, the lip under it, the pop-up
lamps, the duct behind the front wheel, glass, mirrors, the smoked band of the tail with its round lamps, the rear wing on its
two pods, wipers, plates. Places are read off the photographs through their solved cameras (docs/ASSETS.md; shiden_surface says
how). Frame: that of shiden_surface.

Every function takes (soup, L): the parts so far and the lines of shiden_panels.lines().
"""
import math

import numpy as np

import fitkit as fk
import panelkit as pk
import shiden_panels as P
import shiden_surface as S
import skinkit as K
import surfkit as sk
from panelkit import raw, unit
from skinkit import GAP, HOLE, PANE, box, boxed, put, under

SH, LO, HO, NO = S.SHELL, S.LOWER, S.HOUSE, S.NOSE
ramp = sk.ramp
X, Y, BACK = sk.Flat('x'), sk.Flat('y'), sk.Flat('z', -1)
arr = lambda *v: np.array(v, float)


def ahead(q, body=SH):
    q = np.asarray(q, float)
    return body.seen(q[:, 0], q[:, 1], 'z', 1, far=2.7)


def behind(q, body=SH):
    q = np.asarray(q, float)
    return body.seen(q[:, 0], q[:, 1], 'z', -1, far=2.7)


def aside(q, body=SH):
    q = np.asarray(q, float)
    return body.seen(q[:, 0], q[:, 1], 'x', 1, far=1.3)


def above(q, body=SH):
    q = np.asarray(q, float)
    return body.seen(q[:, 0], q[:, 1], 'y', 1, far=1.6)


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


def drawn(soup, body, line, gap=0.0021, w=0.010, group='', both=True, closed=False):
    """a joint drawn on the paint along a line on a body"""
    q = sk.resample(line, 0.010, closed=closed)
    n = body.normal(q)
    part, uv = fk.seam_strip(q + n * 0.0010, n, w, gap, closed=closed)
    put(soup, 'paint', part, group, both, uv=uv)


def circle(c, ax, r, n=48):
    e1, e2, _ = pk.basis(unit(ax))
    a = np.arange(n) * 2 * math.pi / n
    return np.asarray(c, float) + r * (np.cos(a)[:, None] * e1 + np.sin(a)[:, None] * e2)


class Dome:
    """a chart round a point: how far a direction lies from an axis, and to which side: no pole and no seam up to 170° from it"""

    def __init__(self, c, axis, scale=0.10, up=(0, 1, 0), reach=0.6):
        self.c, self.a = np.asarray(c, float), unit(np.asarray(axis, float))
        self.e1 = unit(np.cross(np.asarray(up, float), self.a))
        self.e2, self.k, self.reach = np.cross(self.a, self.e1), scale, reach

    def uv(self, P_):
        d = unit(np.asarray(P_, float) - self.c)
        t, x, y = np.arccos(np.clip(d @ self.a, -1, 1)), d @ self.e1, d @ self.e2
        r = np.maximum(np.hypot(x, y), 1e-9)
        return np.stack([t * x / r, t * y / r], -1) * self.k

    def rays(self, Q):
        q = np.asarray(Q, float) / self.k
        t = np.linalg.norm(q, axis=-1)
        s = np.where(t > 1e-9, np.sin(t) / np.maximum(t, 1e-9), 1.0)
        D = np.cos(t)[..., None] * self.a + (s * q[..., 0])[..., None] * self.e1 + (s * q[..., 1])[..., None] * self.e2
        return np.broadcast_to(self.c, D.shape), D


def cast(body, O, D, reach=0.5):
    """where rays that begin inside a body leave it, one row of points per row of rays"""
    O, D = np.broadcast_arrays(np.asarray(O, float), np.asarray(D, float))
    p = body.shoot(O.reshape(-1, 3), unit(D.reshape(-1, 3)), 0.0, reach, 120)
    return p.reshape(D.shape)


def grid(V, body, closed=True):
    """rows of points on a body as one smooth skin with the body's own normals, wound outwards"""
    n, m = V.shape[:2]
    Q = V.reshape(-1, 3)
    return K.wound(Q, body.normal(Q), pk.grid_tris(n, m, False, closed))


# ---------------------------------------------------------------------------------------------------- the nose

FOG_AT, FOG_R = arr(0.5060, 0.3230, 1.8960), 0.0385


def front_bumper(soup, L):
    b = K.skinned(soup, P.front_bumper(L), 'front_bumper')
    r = b.rings
    # the intake: painted sides that roll in, then a black shaft to the coolers
    w, far = pk.walls(r[0], P.MOUTH_RIM, lambda Q: np.stack([Q[:, 0] * 0.985, 0.3180 + (Q[:, 1] - 0.3180) * 0.960, Q[:, 2] - 0.0240], 1), rows=2)
    put(soup, 'paint', w, 'front_bumper')
    far, zc = np.asarray(far), 1.8950
    back = np.stack([far[:, 0] * 0.93, 0.3160 + (far[:, 1] - 0.3160) * 0.95, np.full(len(far), zc)], 1)
    put(soup, 'trim_plastic', K.into(pk.loft(np.array([far, far + (back - far) * 0.15, back]), False, deg=40), (0.0, 0.3180, 2.0000)), 'front')
    put(soup, 'core', fk.tiled(-0.330, 0.330, 0.232, 0.402, (0.080, 0.080), lambda u, v: np.stack([u, v, np.full(np.shape(u), zc + 0.001)], -1), (0, 0, 1)), 'front', both=False)
    xs = np.linspace(-0.3000, 0.3000, 25)
    for y, h, d in ((0.3420, 0.0050, 0.060), (0.2880, 0.0050, 0.064)):
        path = np.stack([xs, np.full(25, y), 2.0350 - d - 0.36 * xs * xs], 1)
        put(soup, 'trim_plastic', pk.sweep(path, (0, 1, 0), [(-0.0160, -h * 0.5), (0.0120, -h), (0.0150, -h * 0.7), (0.0150, h * 0.7), (0.0120, h), (-0.0160, h * 0.5)], deg=50), 'front', both=False)
    for x in (-0.1700, 0.1700):
        box(soup, 'trim_plastic', (x, 0.3150, 1.9550), (0.0080, 0.1500, 0.0500), 0.0015, group='front')
    # the ducts: painted at their mouths, deepest beside the intake, black inside
    m = arr(0.5700, 0.3260, 0.0)
    w, far = pk.walls(r[1], P.DUCT_RIM, lambda Q: Q + np.stack([(m[0] - Q[:, 0]) * 0.03, (m[1] - Q[:, 1]) * 0.05, -0.0140 - 0.0340 * ramp(0.5600, 0.4500, Q[:, 0])], 1), rows=2)
    put(soup, 'paint', w, 'front_bumper')
    far = np.asarray(far)
    back = np.stack([m[0] + (far[:, 0] - m[0]) * 0.90, m[1] + (far[:, 1] - m[1]) * 0.86, far[:, 2] - 0.1150], 1)
    put(soup, 'trim_plastic', K.into(pk.loft(np.array([far, far + (back - far) * 0.15, back]), True, deg=40), (0.5700, 0.3260, 1.8900)), 'front')
    put(soup, 'grille_black', fk.facing(pk.polygon(back), (0, 0, 1)), 'front')
    for y in (0.2950, 0.3260, 0.3570):                                      # the slats beside the lamp
        o = [(0.5650, y, 1.8750), (0.6500, y, 1.8250), (0.6880, y, 1.7920)]
        put(soup, 'trim_plastic', pk.sweep(sk.through(np.array(o), n=9), (0, 1, 0), [(-0.0120, -0.0020), (0.0100, -0.0022), (0.0100, 0.0022), (-0.0120, 0.0020)], deg=50), 'front')
    fog_lamp(soup)
    nose_lip(soup, L)
    # the emblem: a plain oval ring on a dark field with a rounded triangle, nothing written
    c = ahead([S.EMBLEM_F])[0]
    emblem(soup, c, SH.normal(c[None])[0], 0.0520)
    under(soup, LO, K.cut(L['bonnet_front'], 0.0), 0.0130, 0.0120)


def emblem(soup, c, n, a, group='badge'):
    """an oval ring a wide on a dark field, in it the rounded triangle of a rotor"""
    ring = lambda q, w_, h: [(q, -0.010), (q, h), (q - 0.0008, h + 0.0006), (q - w_ + 0.0008, h + 0.0006), (q - w_, h), (q - w_, 0.0)]
    put(soup, 'badge', fk.turn(ring(a, 0.0050, 0.0026), c, n, 44, deg=35, sy=0.76, like={1: 2, 3: 2})[:3], group, both=False)
    put(soup, 'lamp_frit', fk.turn([(a - 0.0045, 0.0010), (0.0, 0.0022)], c, n, 32, deg=60, sy=0.74)[:3], group, both=False)
    e1, e2, _ = pk.basis(n)
    t = np.arange(36) * 2 * math.pi / 36
    q = 0.0215 * (a / 0.0520) * (1 + 0.115 * np.cos(3 * (t - math.pi / 2)))
    o = np.stack([q * np.cos(t), q * np.sin(t)], 1)
    place = lambda u, v, h: c + np.asarray(u)[..., None] * e1 + np.asarray(v)[..., None] * e2 + np.asarray(h)[..., None] * n
    put(soup, 'badge', fk.prism(o, 0.0, 0.0040, place, r=0.0012, seg=2), group, both=False)


def fog_lamp(soup):
    c, ax, r = FOG_AT, unit(arr(0.04, -0.02, 1.0)), FOG_R
    put(soup, 'lamp_black', fk.turn([(r + 0.0050, -0.0700), (r + 0.0062, -0.0100), (r + 0.0062, -0.0010), (r + 0.0050, 0.0010), (r + 0.0028, 0.0010), (r + 0.0018, -0.0030)], c, ax, 44, deg=40)[:3])
    put(soup, 'lamp_chrome', fk.turn([(r + 0.0020, -0.0040), (r + 0.0016, 0.0002), (r - 0.0004, 0.0008), (r - 0.0014, -0.0010)], c, ax, 44, deg=50)[:3])
    p, n, t, uv = fk.polar_plate(c - ax * 0.0010, ax, r, bulge=0.0070, rings=6, n=44)
    put(soup, 'lens_fog', (p, n, t), uv=uv)


def nose_lip(soup, L):
    """the black lip under the nose, from arch to arch"""
    q = sk.resample(from_middle(L['nose_low']), 0.025)
    q = q[q[:, 2] > 1.6080]
    q[0, 0] = 0.0
    t = np.gradient(q, axis=0) * [1, 0, 1]
    t[0] = (1, 0, 0)
    t[q[:, 2] < 1.6750] = t[np.flatnonzero(q[:, 2] >= 1.6750)[-1]]         # (at the wheel the line turns up into the arch: the lip does not)
    t = unit(t)
    out = np.stack([-t[:, 2], 0 * t[:, 0], t[:, 0]], 1)
    prof = [(-0.0300, 0.0080), (0.0010, 0.0020), (0.0180, -0.0030), (0.0290, -0.0100), (0.0345, -0.0190), (0.0350, -0.0380), (0.0325, -0.0465), (0.0260, -0.0500), (-0.0350, -0.0490)]
    far = 0.75 + 0.45 * ramp(0.15, 0.62, q[:, 0])
    tall = 1.0 - 0.18 * ramp(1.72, 1.62, q[:, 2])
    V = np.stack([q + out * (o * np.where(o > 0, far, 1.0))[:, None] + arr(0, 1, 0) * (h * tall)[:, None] for o, h in ((np.full(len(q), a), np.full(len(q), b)) for a, b in prof)], 1)
    put(soup, 'satin_black', fk.facing(pk.loft(V, False, deg=45), (0.3, -0.1, 1)), 'front')
    put(soup, 'satin_black', fk.facing(pk.polygon(V[-1]), (0, 0, -1)), 'front')


SEAL = 0.0046                                                              # the black rubber round the nose's lamps
LAMP_CHART = sk.Globe((0.34, 0.40, 1.52), 1, 0.8)
CLEAR, AMBER = (arr(0.5340, 0.4950, 1.8800), 0.0350, unit(arr(0.10, 0.06, 1.0))), (arr(0.6220, 0.5000, 1.8400), 0.0385, unit(arr(0.36, 0.10, 0.93)))


def bowl(soup, c, r, ax, mat, bulge, body=0.050):
    """a round lamp in its case: a black sleeve, a bright ring, a dished lens, the bulb's cap in its middle"""
    put(soup, 'lamp_black', fk.turn([(r + 0.0030, -body), (r + 0.0030, -0.0012), (r + 0.0022, 0.0), (r + 0.0008, 0.0)], c, ax, 44, deg=40)[:3])
    put(soup, 'lamp_chrome', fk.turn([(r + 0.0008, 0.0), (r + 0.0002, 0.0008), (r - 0.0018, 0.0006), (r - 0.0040, -0.0030), (r - 0.0052, -0.0075)], c, ax, 44, deg=60)[:3])
    p, n, t, uv = fk.polar_plate(c - ax * 0.0070, ax, r - 0.0048, bulge=bulge, rings=8, n=44)
    put(soup, mat, (p, n, t), uv=uv)


def nose_lamps(soup, L):
    """the almond lamps: a clear cover in a black rubber, a black case, the round clear lamp inboard, the round amber one outboard"""
    C = P.nose_lamp(L)
    put(soup, 'rubber_seal', fk.bead(SH, fk.inset(SH, C, 0.0012 + SEAL / 2), SEAL, 0.0010, sink=0.0050), 'seals')
    cover = pk.panel(SH, LAMP_CHART, fk.loop_of(fk.inset(SH, C, SEAL + 0.0008), PANE), h=0.05, tol=0.0002, bend=1.6, turn=20)
    put(soup, 'lamp_cover', fk.lifted(cover, SH, -0.0006), 'lamp_cover')
    put(soup, 'lamp_frit', fk.band(SH, LAMP_CHART, fk.inset(SH, C, 0.0030), fk.inset(SH, C, SEAL + 0.0036), -0.0034))
    R = fk.inset(SH, C, SEAL + 0.0026)[::2]
    n = SH.normal(R)
    m = R.mean(0)
    rows = [R - n * 0.0034] + [m + (R - m) * k - n * 0.0034 - arr(0.18, 0.05, 0.98) * d for k, d in ((0.985, 0.012), (0.965, 0.034), (0.930, 0.062))]
    put(soup, 'lamp_black', K.into(pk.loft(np.array(rows), True, deg=50), m + arr(0.10, 0.10, 0.20)))
    put(soup, 'lamp_black', fk.facing(pk.polygon(rows[-1]), (0.2, 0.1, 1)))
    c, r, ax = CLEAR
    bowl(soup, c, r, ax, 'headlight', -0.0150)
    put(soup, 'lamp_chrome', fk.turn([(0.0090, -0.0200), (0.0088, -0.0060), (0.0070, -0.0035), (0.0, -0.0028)], c, ax, 20, deg=50)[:3])
    c, r, ax = AMBER
    bowl(soup, c, r, ax, 'lens_amber', -0.0130)
    put(soup, 'lens_ball_amber', fk.turn([(0.0105, -0.0200), (0.0105, -0.0080), (0.0085, -0.0030), (0.0045, -0.0004), (0.0, 0.0)], c, ax, 20, deg=60)[:3])


# ---------------------------------------------------------------------------------------------------- the pop-up lamps

HINGE, CLOSED = arr(0.5850, 0.7170, 1.5600), 0.68                           # the pods' axis and how far (radians) they turn down to lie closed
POD = (0.5720, 0.6900, 1.7640)                                             # the middle of a raised lamp's face


def rounded_rect(w, h, r, seg=6):
    """a rectangle with round corners as 4 × (seg + 1) points: several of them make a loft"""
    a = np.linspace(0, math.pi / 2, seg + 1)
    return np.vstack([np.stack([sx * (w / 2 - r) + r * np.cos(a + i * math.pi / 2), sy * (h / 2 - r) + r * np.sin(a + i * math.pi / 2)], 1) for i, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1)))])


def turned(A):
    c, s = math.cos(CLOSED), math.sin(CLOSED)
    A = np.asarray(A, float)
    return np.stack([A[:, 0], A[:, 1] * c + A[:, 2] * s, A[:, 2] * c - A[:, 1] * s], 1)


def pods(soup, L):
    """
    The pop-up lamps, raised (nodes popup_l, popup_r on their axis): the lid as it lies in the closed car, turned up about the axis,
    under it the black case with the lamp in its front. The well they sink into belongs to the body.
    """
    def pod(mat, part, uv=None, closed=False):
        if isinstance(part, pk.Panel):                                     # (a raised lid stands in the light: its edge is not the inside of a gap)
            part, uv = (part.P, part.N, part.T), np.stack([np.ones(len(part.P)), pk.seam_v(np.maximum(part.d, 0.0080))], 1)
        p, n, t = part[:3]
        p, n = (turned(p - HINGE), turned(n)) if closed else (p - HINGE, n)
        for node in ('popup_l', 'popup_r'):
            soup.add(mat, (p, n, t), uv=uv, node=node, group='pods', mirror=node == 'popup_r')
    lid = P.lid(L)
    pod('paint', lid, closed=True)
    e = np.asarray(lid.rings[0]['end'] if isinstance(lid.rings[0], dict) else lid.rings[0])
    e = e[np.r_[True, np.linalg.norm(np.diff(e, axis=0), axis=1) > 1e-5]]
    m = e.mean(0)
    low = m + (e - m) * 0.975 - arr(0, 0.0090, 0)
    pod('lamp_black', K.out_of(pk.loft(np.array([e, low]), True, deg=40)), closed=True)
    pod('lamp_black', fk.facing(pk.polygon(low[::3]), (0, -1, 0)), closed=True)
    # the case: a box under the lid, its frame, the bright ring, the lens
    x, y, z = POD
    at = lambda w, h, r, dz, dy=0.0: np.column_stack([rounded_rect(w, h, r) + [x, y + dy], np.full(28, z + dz)])
    pod('lamp_black', K.out_of(pk.loft(np.array([at(0.1960, 0.0840, 0.0140, -0.1500, -0.020), at(0.2060, 0.1380, 0.0140, -0.0080, -0.002), at(0.2060, 0.1380, 0.0140, -0.0020, -0.002), at(0.2040, 0.1360, 0.0130, 0.0, -0.002)]), True, deg=48)))
    pod('lamp_black', fk.facing(pk.loft(np.array([at(0.2040, 0.1360, 0.0130, 0.0, -0.002), at(0.1960, 0.1230, 0.0220, -0.0012, -0.001), at(0.1930, 0.1200, 0.0210, -0.0090, -0.001)]), True, deg=30), (0, 0, 1)))
    pod('lamp_chrome', fk.facing(pk.loft(np.array([at(0.1932, 0.1202, 0.0210, -0.0085, -0.001), at(0.1920, 0.1190, 0.0205, -0.0050, -0.001), at(0.1890, 0.1160, 0.0195, -0.0046, -0.001), at(0.1866, 0.1136, 0.0185, -0.0070, -0.001)]), True, deg=50), (0, 0, 1)))
    k = arr(1.0, 0.985, 0.95, 0.86, 0.70, 0.48, 0.24)
    p, n, t = fk.facing(pk.loft(np.array([at(0.1870 * v, 0.1140 * v, 0.0185 * v, -0.0070 + 0.0095 * (1 - v ** 2.4), -0.001) for v in k]), True, caps=(False, True), deg=80)[:3], (0, 0, 1))
    pod('popup_lens', (p, n, t), uv=np.stack([(p[:, 0] - x) / 0.1870 + 0.5, (p[:, 1] - y + 0.001) / 0.1140 + 0.5], 1))
    for sx in (-1, 1):                                                     # its arms down to the axis
        pod('satin_black', fk.prism(arr((-0.012, -0.050), (0.050, -0.078), (0.080, -0.076), (0.060, -0.030), (-0.010, -0.016)), -0.0025, 0.0025, lambda u, v, h: HINGE + np.stack([h + sx * 0.0960, v, u], -1), r=0.0, seg=1))
    # the well
    q = np.vstack([L['lid_in'][:-1], L['lid_out'][:-1]])
    q = pk.snap(LO, sk.resample(np.vstack([q, q[:1]]), 0.030)[:-1])
    q = q - LO.normal(q) * 0.0040
    m = q.mean(0)
    low = np.stack([m[0] + (q[:, 0] - m[0]) * 0.92, np.full(len(q), 0.5000), m[2] + (q[:, 2] - m[2]) * 0.94], 1)
    put(soup, 'u_black', K.into(pk.loft(np.array([q, 0.5 * (q + low), low]), True, deg=50), m - arr(0, 0.09, 0)), 'under')
    put(soup, 'u_black', fk.facing(pk.polygon(low), (0, 1, 0)), 'under')


# ---------------------------------------------------------------------------------------------------- the flank

OPENING = [(0.7600, 0.4530), (0.7520, 0.4720), (0.7330, 0.4820), (0.6960, 0.4840), (0.6700, 0.4780), (0.6590, 0.4540), (0.6530, 0.4110), (0.6430, 0.3680), (0.6370, 0.3330), (0.6580, 0.3140), (0.6910, 0.3080), (0.7190, 0.3210), (0.7410, 0.3520), (0.7550, 0.3940)]      # what is cut into the duct's insert (z, y)
DEEP = lambda y, z: 0.0560 * ramp(0.6480, 0.7450, z + 0.10 * (y - 0.42)) ** 1.15
DISH = sk.Body(lambda x, y, z: S.shell(x, y, z) + DEEP(y, z))


def wing(soup, L):
    """the front wing; in it the duct behind the wheel: an insert whose floor falls away forwards under a rounded lip"""
    w = K.skinned(soup, P.wing(L), 'wing')
    rim = raw(0.0065)
    o = aside(sk.through(np.array(OPENING), step=0.003, closed=True))
    i = pk.panel(SH, X, fk.loop_of(L['insert'], P.GAP), [fk.loop_of(o, rim)], h=0.03, tol=0.0002, bend=2.0, turn=20, lmin=0.003)
    K.skinned(soup, i, 'wing')
    c = arr(0.6950, 0.4000)

    def floor(Q):
        """the lip's foot: it goes in as deep as the floor lies there"""
        q = np.stack([c[0] + (Q[:, 2] - c[0]) * 0.985, c[1] + (Q[:, 1] - c[1]) * 0.985], 1)
        return aside(q, DISH) - arr(0.0010, 0, 0)
    e, far = pk.walls(i.rings[1], rim, floor, rows=3)
    put(soup, 'paint', e, 'wing')
    f = pk.panel(DISH, X, fk.loop_of(pk.snap(DISH, np.asarray(far)), HOLE), h=0.03, tol=0.0003, bend=2.5, turn=22)
    put(soup, 'paint', f, 'wing')
    # the shaft into the wheel house: black, in the floor's deep end
    o = arr((0.7480, 0.4360), (0.7440, 0.4620), (0.7300, 0.4720), (0.7050, 0.4720), (0.6960, 0.4400), (0.6900, 0.3900), (0.6830, 0.3500), (0.6930, 0.3240), (0.7130, 0.3300), (0.7330, 0.3580), (0.7450, 0.3980))
    q = aside(sk.through(o, step=0.004, closed=True), DISH)
    put(soup, 'grille_black', fk.plaque(DISH, X, q, 0.0014, 0.0010, depth=0.003, bend=2.0, lmax=0.010), 'wing')
    # the amber lamp
    (z, y), a, b = S.MARKER
    t = np.arange(40) * 2 * math.pi / 40
    ln = aside(np.stack([z + a * np.sign(np.cos(t)) * np.abs(np.cos(t)) ** 0.86, y + b * np.sin(t)], 1))
    put(soup, 'satin_black', fk.plaque(SH, X, fk.inset(SH, ln, -0.0022), 0.0008, 0.0010, bend=4.0), 'lamps')
    p = fk.plaque(SH, X, ln, 0.0046, 0.0036, depth=0.0070, seg=3)
    put(soup, 'lens_side', p[:3], uv=boxed(p[0], (z - a, y - b), (z + a, y + b), 2, 1))


def quarter(soup, L):
    K.skinned(soup, P.quarter(L), 'quarter')
    (z, y), r = S.FUEL
    t = np.arange(72) * 2 * math.pi / 72
    drawn(soup, SH, aside(np.stack([z + r * np.cos(t), y + r * np.sin(t)], 1)), group='quarter', both=False, closed=True)
    # the red reflectors before the rear corners
    ln = aside(sk.through(np.array(S.REFLEX), step=0.004, closed=True))
    put(soup, 'satin_black', fk.plaque(SH, sk.Around(0.0, 0.62, 0.80), fk.inset(SH, ln, -0.0024), 0.0008, 0.0010, bend=4.0), 'lamps')
    p = fk.plaque(SH, sk.Around(0.0, 0.62, 0.80), ln, 0.0030, 0.0026, depth=0.0060, seg=3)
    q = np.array(S.REFLEX)
    put(soup, 'lens_reflex', p[:3], uv=boxed(p[0], q.min(0), q.max(0), 2, 1))


# ---------------------------------------------------------------------------------------------------- glass

COWL = sk.Curve((0.0, 0.7350), (0.20, 0.7130), (0.40, 0.6550), (0.55, 0.5850), (0.6400, 0.5350), (0.6800, 0.5180), (0.7010, 0.5130))      # where the black cowl ends on the windscreen: its z over x
RAIL = 0.0150                                                              # the black rubber along the roof over the side windows
PILLAR = [(1.0950, -0.6980), (1.0700, -0.6900), (1.0000, -0.6620), (0.9400, -0.6440), (0.8850, -0.6320)]     # the front edge of the black trim in the windows' rear corner (y, z)
SAIL = [(0.8400, 0.0950), (0.8480, 0.0960), (0.9580, 0.1080), (0.9640, 0.1240), (1.0300, 0.1500)]     # the rear edge of the black corner before the windows (y, z)


def screens(soup, L):
    """windscreen and rear window, the cowl between bonnet and windscreen"""
    xs = np.linspace(0.6900, 0.0, 60)
    foot = HO.seen(xs, COWL(xs) + 0.0100, 'y', 1, far=1.6)
    side = from_middle(L['screen'])
    side = side[:K.nearest(side, (0.6960, None, 0.5130))]
    H = np.vstack([side, foot])
    H[0, 0] = H[-1, 0] = 0.0
    K.pane(soup, HO, Y, fk.full(pk.snap(HO, H)), lambda Q: 0.030 + 0.016 * ramp(0.40, 0.56, Q[:, 2]), top=1.160)
    H = from_middle(L['glass'])
    H = np.vstack([H[H[:, 0] >= 0], [H[-1] * [0, 1, 1]]])
    H = H[np.r_[True, np.linalg.norm(np.diff(H, axis=0), axis=1) > 1e-5]]
    K.pane(soup, SH, Y, fk.full(H), lambda Q: 0.026 + 0.030 * ramp(-1.480, -1.640, Q[:, 2]), top=1.140, moulding=0.0060)
    # the cowl: a black tray that rises to the glass
    xs = np.unique(np.concatenate([np.linspace(-0.660, 0.660, 41), [-0.6860, -0.6740, 0.6740, 0.6860]]))
    ax = np.abs(xs)
    br = L['screen_low']
    zf, yf = np.interp(ax, br[:, 0], br[:, 2]), np.interp(ax, br[:, 0], br[:, 1])
    z1 = np.minimum(COWL(ax), zf - 0.0060)
    y1 = HO.seen(ax, z1, 'y', 1, far=1.6)[:, 1]
    row = lambda y, z: np.stack([xs, y, z], 1)
    yb = np.minimum(yf - 0.0200, y1 - 0.0060)
    rows = [row(yb - 0.0100, zf + 0.030), row(yb - 0.0030, zf + 0.004), row(yb + 0.25 * (y1 - yb), zf + 0.45 * (z1 - zf)), row(y1 - 0.0040, z1 + 0.20 * (zf - z1)), row(y1 + 0.0006, z1 + 0.06 * (zf - z1)), row(y1 + 0.0010, z1 - 0.0030)]
    put(soup, 'trim_plastic', fk.facing(pk.loft(np.array(rows), closed=False, deg=40), (0, 1, 0)), 'seals', both=False)
    q = sk.resample(from_middle(br), 0.03)
    q = np.vstack([q[::-1] * [-1, 1, 1], q[1:]])
    put(soup, 'rubber_seal', fk.facing(pk.loft(np.array([q + [0, -0.0035, 0.0040], q + [0, -0.0200, 0.0060], q + [0, -0.0420, 0.0160]]), False, deg=60), (0, 0, -1)), 'seals', both=False)
    # the washers' nozzles on the bonnet
    for x in (-0.2400, 0.2400):
        c = LO.seen(np.array([abs(x)]), np.array([0.8600]), 'y', 1, far=1.6)[0] * [np.sign(x), 1, 1]
        n = LO.normal(c[None])[0]
        put(soup, 'satin_black', fk.turn([(0.0080, -0.001), (0.0078, 0.0028), (0.0064, 0.0056), (0.0034, 0.0070), (0.0, 0.0073)], c, n, 20, up=(0, 0, 1), deg=70, sx=1.25, sy=0.95)[:3], 'front', both=False)


def window(L):
    """the closed outline of the side window on the cabin's surface: over the top from the rear corner, back along the belt"""
    w, b = L['window'], L['belt'][::-1]
    q = np.vstack([w, b[1:-1]])
    q = q[np.r_[True, np.linalg.norm(np.diff(q, axis=0), axis=1) > 0.0015]]
    return pk.snap(HO, sk.resample(np.vstack([q, q[:1]]), 0.004)[:-1])


def beyond(o, edge, side):
    """the part of a closed outline behind (side −1) or ahead (1) of a line told as (y, z)"""
    z = np.interp(o[:, 1], *np.array(sorted(edge), float).T)
    m = (o[:, 2] - z) * side > 0
    part = o[max((k for v, k in fk.runs(m) if v), key=len)]
    e = np.array(edge, float)
    y = np.linspace(part[-1, 1], part[0, 1], 24)
    return pk.snap(HO, np.vstack([part, HO.seen(np.interp(y, *np.array(sorted(edge), float).T), y, 'x', 1, far=1.3)[1:-1]]))


OPENER = [(0.9590, -0.6780), (0.9560, -0.7280), (0.9400, -0.7480), (0.9180, -0.7500), (0.9040, -0.7300), (0.8990, -0.6920), (0.9050, -0.6660), (0.9200, -0.6620), (0.9420, -0.6680)]      # the opener's recess (y, z)
LOCK = (0.9930, -0.7060)


def side_glass(soup, L):
    """one pane in black rubber without a frame; in its rear corner the black trim with the door's opener and its lock"""
    inn = fk.sunk(HO, 0.0048)
    o = window(L)
    put(soup, 'glass', pk.panel(inn, X, fk.loop_of(pk.snap(inn, fk.inset(HO, o, 0.0040)), PANE), h=0.12, tol=0.0004, bend=2.0, turn=22, lmax=0.07), 'glass')
    rail = o[o[:, 1] > 0.885]
    put(soup, 'rubber_seal', fk.bead(HO, fk.inset(HO, o, RAIL / 2), RAIL, 0.0022, sink=0.0060), 'seals')
    # the trim behind the pane, a dull black
    q = beyond(fk.inset(HO, o, 0.0100), PILLAR, -1)
    e = raw(0.0022, 0.0220, dim=False)
    r = fk.dense(sk.through(np.array(OPENER), step=0.004, closed=True), 0.004)
    r = HO.seen(r[:, 1], r[:, 0], 'x', 1, far=1.3)
    t = pk.panel(HO, X, fk.loop_of(q, raw(0.0010, 0.0050)), [fk.loop_of(r, e)], h=0.05, tol=0.0003, bend=3.0, turn=24)
    put(soup, 'gloss_black', fk.lifted(t, HO, -0.0014), 'seals')
    back = fk.sunk(HO, 0.0230)
    b = pk.panel(back, X, fk.loop_of(pk.snap(back, fk.inset(HO, r, -0.0010)), HOLE), h=0.05, tol=0.0005, bend=4.0, turn=26)
    put(soup, 'grille_black', b, 'seals')
    f = fk.inset(HO, r, 0.0045)
    c = f.mean(0)
    flap = np.where((f[:, 1] < 0.9200)[:, None], f + arr(0, 1, 0) * (0.9200 - f[:, 1:2]) * 0.9, f)     # the flap one lifts: it leaves the lower third open
    flap = sk.resample(np.vstack([flap, flap[:1]]), 0.004)[:-1]
    g = fk.sunk(HO, 0.0060)
    put(soup, 'satin_black', fk.plaque(g, X, pk.snap(g, flap), 0.0, 0.0030, depth=0.0080, bend=3.0), 'seals')
    c = HO.seen(np.array([LOCK[1]]), np.array([LOCK[0]]), 'x', 1, far=1.3)[0]
    n = HO.normal(c[None])[0]
    put(soup, 'chrome', fk.turn([(0.0110, -0.0030), (0.0108, 0.0008), (0.0094, 0.0018), (0.0070, 0.0012), (0.0, 0.0010)], c, n, 24, deg=35)[:3], 'seals')
    # the corner before it
    q = beyond(fk.inset(HO, o, 0.0100), SAIL, 1)
    put(soup, 'satin_black', fk.plaque(HO, X, q, 0.0016, 0.0022, depth=0.0070, bend=3.0), 'seals')
    # the strip along the door's upper edge
    b = sk.resample(L['belt'], 0.02)
    n = HO.normal(b)
    up = arr(0, 1, 0)
    rows = [b - n * 0.0040 - up * 0.0060, b + n * 0.0008 - up * 0.0010, b + n * 0.0044 + up * 0.0030, b + n * 0.0040 + up * 0.0085, b + n * 0.0010 + up * 0.0120, b - n * 0.0070 + up * 0.0125]
    put(soup, 'rubber_seal', fk.facing(pk.loft(np.array(rows), False, deg=50), (0.9, 0.5, 0)), 'seals')


# ---------------------------------------------------------------------------------------------------- the mirrors

M_REAR, M_NOSE = 0.0880, 0.2560                                            # the glass's plane, the housing's nose (z)
M_AT, M_HALF = arr(0.8500, 0.9000), arr(0.0985, 0.0600)
STALK = [(0.7680, 0.7900, 0.3260, 0.0290), (0.7760, 0.8160, 0.3140, 0.0265), (0.7890, 0.8400, 0.2940, 0.0245), (0.8040, 0.8640, 0.2640, 0.0255), (0.8200, 0.8840, 0.2300, 0.0280), (0.8380, 0.8980, 0.1950, 0.0300)]
_st = np.array(STALK)
_sp = sk.through(_st[:, :3], n=70)
_sr = sk.Curve(*zip(np.r_[0, np.cumsum(np.linalg.norm(np.diff(_st[:, :3], axis=0), axis=1))], _st[:, 3]))(np.r_[0, np.cumsum(np.linalg.norm(np.diff(_sp, axis=0), axis=1))])


def mirror_shell(x, y, z):
    """the housing: an oval that closes over its nose, higher ahead than behind; its stalk runs into it"""
    t = np.maximum(z - 0.1050, 0.0) / (M_NOSE - 0.1050)
    u = (x - M_AT[0] + 0.0100 * t ** 2 - 0.06 * (y - M_AT[1])) / M_HALF[0]
    v = (y - M_AT[1] - 0.0180 * ramp(0.0, 1.0, np.minimum(t, 1.0))) / (M_HALF[1] - 0.0050 * ramp(0.05, 0.0, t))
    r = (np.abs(u) ** 2.7 + np.abs(v) ** 2.7) ** (1 / 2.7)
    f = ((r ** 2.3 + t ** 2.3) ** (1 / 2.3) - 1) * 0.0620
    s = np.full(np.shape(f), 9.0)
    for c, q in zip(_sp, _sr):
        s = np.minimum(s, np.sqrt((x - c[0]) ** 2 + (y - c[1]) ** 2 + ((z - c[2]) * 0.78) ** 2) - q)
    return sk.smin(f, s, 0.030)


MIRROR = sk.Body(mirror_shell)


def mirrors(soup, L):
    a = np.arange(96) * 2 * math.pi / 96
    c = arr(*M_AT, M_REAR)
    ring = lambda q, z: cast(MIRROR, q + [0, 0, z - M_REAR], np.stack([np.cos(a), np.sin(a) * 0.62, 0 * a], 1), 0.3)
    rim = sk.resample(np.vstack([ring(c, M_REAR), ring(c, M_REAR)[:1]]), 0.004)[:-1]
    # where the stalk leaves the housing
    k = 30
    d = unit(_sp[k - 2] - _sp[k + 2])
    e1 = unit(np.cross(d, (0, 0, 1.0)))
    e2 = np.cross(d, e1)
    n = 40
    b = np.arange(n) * 2 * math.pi / n
    rays = np.cos(b)[:, None] * e1 + np.sin(b)[:, None] * e2
    root = cast(MIRROR, _sp[k], rays, 0.2)
    edge = raw(0.0040, 0.0100)
    skin = pk.panel(MIRROR, Dome(arr(*M_AT, 0.1500), (-0.06, 0.0, 1.0)), fk.loop_of(rim, edge), [fk.loop_of(root, raw())], h=0.030, tol=0.0003, bend=2.2, turn=20.0, lmin=0.004)
    put(soup, 'paint', skin, 'mirror')
    rows = [root]
    for j in (24, 18, 12, 6, 0):
        t = unit(_sp[max(j - 2, 0)] - _sp[j + 2])
        f1 = unit(e1 - (e1 @ t) * t)
        f2 = np.cross(t, f1)
        rows.append(cast(MIRROR, _sp[j], np.cos(b)[:, None] * f1 + np.sin(b)[:, None] * f2, 0.2))
    V = np.array(rows)
    put(soup, 'paint', grid(V, MIRROR), 'mirror')
    # the rubber under its foot
    foot = []
    for i in range(n):
        q = V[:, i]
        g = SH(q)
        k = int(np.argmax(g < 0)) if (g < 0).any() else len(q) - 1
        s = g[k - 1] / (g[k - 1] - g[k]) if k else 0.0
        foot.append(q[k - 1] + (q[k] - q[k - 1]) * s)
    foot = pk.snap(SH, sk.resample(np.vstack([foot, foot[:1]]), 0.004)[:-1])
    put(soup, 'rubber_seal', fk.bead(SH, fk.inset(SH, foot, -0.0014), 0.0060, 0.0024, sink=0.002), 'mirror')
    # its frame and glass, looking back
    o = np.asarray(skin.rings[0]['end'] if isinstance(skin.rings[0], dict) else skin.rings[0])
    o = o[np.r_[True, np.linalg.norm(np.diff(o, axis=0), axis=1) > 1e-6]]
    m = arr(M_AT[0], M_AT[1], M_REAR)
    row = lambda q, z: np.stack([m[0] + (o[:, 0] - m[0]) * q, m[1] + (o[:, 1] - m[1]) * q, np.full(len(o), z)], 1)
    put(soup, 'satin_black', fk.facing(pk.loft(np.array([o, row(0.985, M_REAR + 0.0100), row(0.955, M_REAR + 0.0104), row(0.945, M_REAR + 0.0140)]), True, deg=50), (0, 0, -1)), 'mirror')
    put(soup, 'mirror_chrome', fk.facing(pk.polygon(row(0.950, M_REAR + 0.0128)), (0, 0, -1)), 'mirror')


# ---------------------------------------------------------------------------------------------------- the tail

TAIL_CHART = sk.Globe((0.0, 0.62, -1.45), -1, 0.8)
EDGE = 0.0034                                                              # the dark hairline round the band


def band_line(L):
    """the closed outline of the smoked band across the tail: along its top, down the corner, under the lamps back to the middle"""
    t, o, b = from_middle(L['band_top']), L['band_out'][::-1], from_middle(L['band_low'])[::-1]
    foot = pk.snap(SH, sk.resample(np.stack([o[-1], b[0]]), 0.008))
    h = sk.resample(np.vstack([t[:-1], o[:-1], foot[:-1], b]), 0.004)
    h[0, 0] = h[-1, 0] = 0.0
    return fk.full(h)


def tail_lamps(soup, L):
    """
    One smoked cover from corner to corner over a black plate. In each end of the plate a window with three round lenses deep in it;
    in the middle the narrow high stop lamp. A fine slanting joint where the lamp units end.
    """
    C = band_line(L)
    put(soup, 'rubber_seal', fk.bead(SH, fk.inset(SH, C, EDGE * 0.6), EDGE, 0.0006, sink=0.0050), 'seals', both=False)
    cover = pk.panel(SH, TAIL_CHART, fk.loop_of(fk.inset(SH, C, EDGE + 0.0004), PANE), h=0.05, tol=0.0002, bend=1.6, turn=20)
    put(soup, 'lamp_cover', fk.lifted(cover, SH, -0.0006), 'lamp_cover', both=False)
    low, deep = fk.sunk(SH, 0.0052), fk.sunk(SH, 0.0400)
    e = [raw(0.0014), raw(0.0014)]
    w = behind(fk.dense(sk.rounded(S.LAMP_WINDOW, 0.022, 5), 0.004), low)
    plate = pk.panel(low, TAIL_CHART, fk.loop_of(pk.snap(low, fk.inset(SH, C, 0.0028)), HOLE), [fk.loop_of(w, e[0]), fk.loop_of(w[::-1] * [-1, 1, 1], e[1])], h=0.03, tol=0.0004, bend=3.0, turn=26)
    put(soup, 'tail_black', plate, both=False)
    side = 0 if np.asarray(plate.rings[1]['P'] if isinstance(plate.rings[1], dict) else plate.rings[1])[:, 0].mean() > 0 else 1
    m = np.mean(np.array(S.LAMP_WINDOW), 0)
    r, far = pk.walls(plate.rings[1 + side], e[side], lambda Q: deep.seen(m[0] + (np.abs(Q[:, 0]) - m[0]) * 0.975, m[1] + (Q[:, 1] - m[1]) * 0.95, 'z', -1, far=2.7), rows=2)
    put(soup, 'lamp_dark', r)
    far = np.asarray(far)
    far = far[np.r_[True, np.linalg.norm(np.diff(far, axis=0), axis=1) > 1e-6]]
    put(soup, 'lamp_dark', pk.panel(deep, TAIL_CHART, fk.loop_of(pk.snap(deep, far), HOLE), h=0.03, tol=0.0006, bend=4.0, turn=26))
    for k, ((x, y), q) in enumerate(S.LENSES):
        d = (0.0190, 0.0260, 0.0280)[k]
        body = fk.sunk(SH, d)
        c = behind([(x, y)], body)[0]
        ax = unit(body.normal(c[None])[0] * [0.75, 0.5, 1.0])
        put(soup, 'lamp_black', fk.turn([(q + 0.0016, -0.0300), (q + 0.0016, 0.0006), (q + 0.0006, 0.0014), (q - 0.0004, 0.0004)], c, ax, 48, deg=40)[:3])
        p, n, t, uv = fk.polar_plate(c, ax, q, bulge=0.0085, rings=7, n=48)
        if k:
            put(soup, 'taillight', (p, n, t), uv=fk.in_cell(uv, 0.5 * (k - 1), 0.0, 0.5 * k, 1.0))
        else:                                                              # (the turn signal: it does not burn with the others)
            put(soup, 'lens_indicator', (p, n, t), uv=uv)
    # the high stop lamp
    x, y0, y1 = S.STOP
    o = behind(fk.dense(sk.rounded([(-x, y0), (x, y0), (x, y1), (-x, y1)], 0.003, 3), 0.006) * [1, 1], low)
    # (3 mm proud of the plate, which is a coarse net: 1 mm over it the plate came through and cut the lamp up)
    p = fk.plaque(low, BACK, o, 0.0030, 0.0010, depth=0.0055, h=0.012, tol=0.0001, bend=1.0)
    put(soup, 'rear_red', p[:3], both=False, uv=boxed(p[0], (-x, y0), (x, y1)))
    # the units' joint: from the band's upper edge down to the panel
    j = SH.seen(*np.array(sk.through(np.array(S.BAND_JOINT), n=20)).T, 'z', -1, far=2.7)
    put(soup, 'rubber_seal', fk.bead(SH, j, 0.0020, 0.0003, closed=False, sink=0.0030), 'seals')


def rear_bumper(soup, L):
    b = K.skinned(soup, P.rear_bumper(L), 'rear_bumper')
    zr = -2.1250
    w, far = pk.walls(b.rings[0], P.RECESS_RIM, lambda Q: np.stack([Q[:, 0] * 0.985, 0.4235 + (Q[:, 1] - 0.4235) * 0.965, np.maximum(Q[:, 2] + 0.0160, zr)], 1), rows=2)
    put(soup, 'paint', w, 'rear_bumper')
    far = np.asarray(far)
    h = far[np.r_[True, np.linalg.norm(np.diff(far, axis=0), axis=1) > 1e-6]]
    m = np.linspace(0, 1, 7)
    rows = np.stack([h * [1 - k, 1, 1] for k in m])
    put(soup, 'paint', fk.facing((rows.reshape(-1, 3), np.broadcast_to([0.0, 0.0, -1.0], (rows.size // 3, 3)), pk.grid_tris(7, len(h), False, False)), (0, 0, -1)), 'rear_bumper')
    z = float(h[:, 2].min())
    box(soup, 'satin_black', (0.0, 0.5170, z + 0.0020), (0.3100, 0.0150, 0.0200), 0.0020, group='rear')
    for x in (0.0800, -0.0800):
        box(soup, 'lamp_window', (x, 0.5090, z + 0.0010), (0.0400, 0.0030, 0.0130), 0.0008, group='rear')
    # the lamps low in the bumper: red, in each a clear one for reversing
    o = behind(fk.dense(sk.through(np.array(S.LOW_LAMP), step=0.004, closed=True), 0.004))
    chart = sk.Globe((0.30, 0.50, -1.60), -1, 0.8)
    put(soup, 'satin_black', fk.plaque(SH, chart, fk.inset(SH, o, -0.0024), 0.0008, 0.0010, bend=4.0), 'lamps')
    p = fk.plaque(SH, chart, o, 0.0034, 0.0030, depth=0.0070, seg=3)
    q = np.array(S.LOW_LAMP)
    put(soup, 'lens_reflex', p[:3], uv=boxed(p[0], q.min(0), q.max(0)))
    o = behind(fk.dense(sk.rounded([(0.4320, 0.4980), (0.5070, 0.4980), (0.5070, 0.5260), (0.4320, 0.5260)], 0.0110, 5), 0.004))
    p = fk.plaque(SH, chart, o, 0.0046, 0.0024, depth=0.0060, seg=3)
    put(soup, 'reverse', p[:3], uv=boxed(p[0], (0.4320, 0.4980), (0.5070, 0.5260)))
    # emblem, lock, the car's name in our own strokes
    c = behind([S.EMBLEM_R])[0]
    emblem(soup, c, SH.normal(c[None])[0], 0.0400)
    c = behind([(0.0, 0.6910)])[0]
    put(soup, 'chrome', fk.turn([(0.0135, -0.002), (0.0132, 0.0016), (0.0116, 0.0026), (0.0094, 0.0018), (0.0, 0.0014)], c, SH.normal(c[None])[0], 26, deg=35)[:3], 'badge', both=False)

    def place(u, v, t):
        s = behind(np.stack([np.asarray(u) + 0.2180 + 0.10 * np.asarray(v), 0.7470 + np.asarray(v)], -1).reshape(-1, 2) * [1, 1])
        return (s + SH.normal(s) * np.asarray(t).reshape(-1, 1)).reshape(*np.shape(u), 3)
    letters(soup)


# "RX-7" in our own strokes: millimetres from the car's middle to its left, millimetres over the base line, as seen from behind (left first)
NAME = [[(0, 0), (4.5, 24), (21, 24), (27, 21), (26, 14), (19, 11.5), (4, 11.5)], [(13, 11.5), (25, 0)], [(33, 0), (62, 24)], [(38, 24), (57, 0)], [(66, 11.5), (79, 11.5)], [(84, 24), (111, 24), (93, 0)]]


def letters(soup):
    for q in NAME:
        q = np.array(q, float) * 0.001
        p = sk.resample(np.stack([0.3290 - q[:, 0], 0.7350 + q[:, 1]], 1), 0.004)
        K.stroke(soup, 'badge', SH, behind(p), 0.0056, 0.0018, step=0.0032)


def hatch(soup, L):
    K.skinned(soup, P.hatch(L), 'hatch')


# ---------------------------------------------------------------------------------------------------- the rear wing

SIDE = [(-1.7000, 0.8400), (-1.7080, 0.8750), (-1.7400, 0.9100), (-1.8000, 0.9500), (-1.8600, 0.9880), (-1.9000, 1.0110), (-1.9350, 1.0205), (-2.0000, 1.0235), (-2.0850, 1.0240), (-2.1230, 1.0220), (-2.1230, 1.0060), (-2.1060, 0.9740), (-2.0850, 0.9400), (-2.0680, 0.9100),
        (-2.0590, 0.8800), (-2.0560, 0.8400)]                               # a pod seen from the side (z, y)
OUT = sk.Curve((-2.1400, 0.6120), (-2.1000, 0.6400), (-2.0400, 0.6690), (-1.9600, 0.6840), (-1.8800, 0.6810), (-1.8000, 0.6680), (-1.7400, 0.6470), (-1.7000, 0.6300))      # its outer face from above: x over z
FOOT_H = sk.Curve((0.2800, 0.0030), (0.3300, 0.0085), (0.4000, 0.0140), (0.4800, 0.0200), (0.5400, 0.0300), (0.5900, 0.0450), (0.6400, 0.0500))      # how high its foot stands on the hatch
FOOT_F = sk.Curve((0.2700, -1.9850), (0.3100, -1.9450), (0.3700, -1.8680), (0.4600, -1.7980), (0.5400, -1.7500), (0.6000, -1.7180), (0.6500, -1.7050))      # its front edge: z over x
FOOT_R = sk.Curve((0.2700, -2.0420), (0.4000, -2.0500), (0.6000, -2.0580), (0.6600, -2.0580))
_gx, _gz = np.arange(0.26, 0.6201, 0.04), np.arange(-2.06, -1.6601, 0.04)
_G = np.array([SH.seen(np.full(len(_gz), x), np.maximum(_gz, -2.0500), 'y', 1, far=1.6)[:, 1] for x in _gx])
_G = np.vstack([_G, _G[-1] + (_G[-1] - _G[-2]) * 1.0, _G[-1] + (_G[-1] - _G[-2]) * 2.0])     # (beyond the hatch's edge the body falls away)
DECK = sk.Sheet(tuple(_gz), {float(x): tuple(v) for x, v in zip(np.r_[_gx, _gx[-1] + 0.04, _gx[-1] + 0.08], _G)})
_SIDE = sk.Poly(np.array(sk.rounded(SIDE, [0, .03, .05, .1, .1, .05, .05, .1, .05, .014, .02, .05, .05, .05, .03, 0], 5)))


def deck(x, z):
    """the height of the hatch under the wing's feet"""
    x, z = np.broadcast_arrays(np.nan_to_num(np.asarray(x, float)), np.nan_to_num(np.asarray(z, float)))
    return DECK(np.clip(z, -2.0600, -1.6600), np.clip(x, 0.26, 0.70))


def pod_shell(x, y, z):
    x, y, z = (np.asarray(v, float) for v in np.broadcast_arrays(x, y, z))
    s = _SIDE.sd(z.ravel(), y.ravel(), 0.6).reshape(z.shape)
    tuck = 0.0200 * ramp(0.900, 0.845, y) + 0.0100 * ramp(0.965, 1.020, y)       # (its face leans in at the top and rolls under at the bottom)
    o = OUT(z) - tuck
    upright = sk.smax(sk.smax((x - o) * 0.95, (o - 0.0540 + 0.018 * ramp(0.96, 0.88, y) * 0 - x) * 0.95, 0.010), s, 0.020)
    d = deck(x, z)
    foot = sk.smax(sk.smax(y - d - FOOT_H(x), sk.smax((z - FOOT_F(x)) * 0.75, (FOOT_R(x) - z) * 0.95, 0.012), 0.014), sk.smax(0.2850 - x, x - 0.6500, 0.01), 0.012)
    return sk.smax(sk.smin(upright, foot, 0.036), np.maximum(d - 0.0120, 0.8440) - y, 0.004)


POD_BODY = sk.Body(pod_shell)
BLADE = (-1.8830, -2.0990)                                                 # its front and rear edge (z)
COVER = [(-1.8980, 0.9430), (-1.9120, 0.9640), (-1.9530, 0.9930), (-1.9950, 1.0010), (-2.0700, 1.0030), (-2.0860, 0.9960), (-2.0790, 0.9740), (-2.0530, 0.9460), (-2.0380, 0.9410), (-1.9300, 0.9370)]     # the lid on a pod's outer face (z, y)


def tail_wing(soup, L):
    """a blade between two pods; each stands on the hatch with a foot that runs inwards and thins out"""
    n = 64
    a = np.arange(n) * 2 * math.pi / n
    co, si = np.cos(a), np.sin(a)
    ez = arr(0, 0, 1)
    rows = []

    def ring(at, normal, zf, zr, up=None, tilt=0.0):
        """round a flat section: rays from the points of its long middle line; at(z) → where that line runs (x, y)"""
        zm, h = 0.5 * (zf + zr), 0.5 * (zf - zr)
        z = zm + co * h * 0.88
        xo, yo = at(z)
        O = np.stack([np.broadcast_to(xo, z.shape), np.broadcast_to(yo, z.shape), z], 1)
        D = co[:, None] * np.abs(co)[:, None] ** 3 * ez * 1.3 + si[:, None] * np.asarray(normal, float)
        if up is not None:
            D = unit(D) * math.cos(tilt) + np.asarray(up, float) * math.sin(tilt)
        return cast(POD_BODY, O, D, 0.3)
    front = lambda y: float(np.interp(y, [q[1] for q in SIDE[:9]], [q[0] for q in SIDE[:9]]))
    rear = lambda y: float(np.interp(y, [q[1] for q in SIDE[9:]][::-1], [q[0] for q in SIDE[9:]][::-1]))
    tuck = lambda y: 0.0270 + 0.0200 * float(ramp(0.900, 0.845, y)) + 0.0100 * float(ramp(0.965, 1.020, y))
    wall = lambda y: (lambda z: (OUT(z) - tuck(y), y))
    for t in (90, 74, 58, 43, 28, 14):
        rows.append(ring(wall(1.0), (1, 0, 0), front(1.0), rear(1.0), (0, 1, 0), math.radians(t)))
    for y in (1.0, 0.988, 0.976, 0.963, 0.950):
        rows.append(ring(wall(y), (1, 0, 0), front(y), rear(y)))
    lying = lambda x: (lambda z: (x, deck(np.full(np.shape(z), x), z) + 0.45 * float(FOOT_H(x)) - 0.0020))
    for t in range(0, 88, 8):                                   # the elbow: the sections fan round the middle of the fillet inside it
        r = math.radians(t)
        c, d = math.cos(r), math.sin(r)

        def bent(z):
            x = OUT(z) - tuck(0.92) - 0.0450 + 0.0720 * (c - 1) + 0.0450
            return x, 0.9380 - (0.9380 - deck(x, z) - 0.45 * FOOT_H(x) + 0.0020) * d
        rows.append(ring(bent, (c, -d, 0), (1 - d) * front(0.938) + d * float(FOOT_F(0.560)), (1 - d) * rear(0.938) + d * float(FOOT_R(0.560))))
    for x in (0.540, 0.520, 0.500, 0.480, 0.460, 0.440, 0.420, 0.400, 0.380, 0.362, 0.346, 0.332, 0.320):
        rows.append(ring(lying(x), (0, -1, 0), float(FOOT_F(x)), float(FOOT_R(x))))
    rows = [r for r in rows if np.isfinite(r).all()]
    e = rows[-1]
    rows.append(np.stack([e[:, 0] - 0.0300, deck(e[:, 0] - 0.0300, e[:, 2]) - 0.0030, e[:, 2]], 1))
    V = np.array(rows)
    print('PART tail_wing rows', len(rows))
    p, m, t = grid(V[:-1], POD_BODY)
    put(soup, 'paint', (p, m, t), 'spoiler')
    put(soup, 'paint', fk.facing(pk.loft(V[-2:], True, deg=60), (-0.3, 1, 0)), 'spoiler')
    drawn(soup, POD_BODY, POD_BODY.seen(*np.array(sk.through(np.array(COVER), step=0.006, closed=True)).T, 'x', 1, far=1.3), gap=0.0016, w=0.008, group='spoiler', closed=True)
    c = POD_BODY.seen(np.array([-1.9280]), np.array([0.9540]), 'x', 1, far=1.3)[0]
    put(soup, 'satin_black', fk.turn([(0.0056, 0.0004), (0.0030, 0.0004), (0.0, -0.0010)], c, POD_BODY.normal(c[None])[0], 16, deg=40)[:3], 'spoiler')
    # the blade
    u = arr(0.0, 0.015, 0.06, 0.16, 0.34, 0.58, 0.82, 1.0)
    top, low = arr(0.0, 0.0044, 0.0080, 0.0100, 0.0098, 0.0076, 0.0046, 0.0024), arr(0.0, -0.0050, -0.0092, -0.0128, -0.0136, -0.0098, -0.0040, -0.0020)
    xs = np.linspace(-0.6000, 0.6000, 25)
    rows = []
    for x in xs:
        z = BLADE[0] + (BLADE[1] - BLADE[0]) * u
        y = 0.9800 + 0.0120 * u + 0.0080 * (x / 0.55) ** 2
        rows.append(np.vstack([np.stack([np.full(8, x), y + top, z], 1), np.stack([np.full(8, x), y + low, z], 1)[:0:-1]]))
    put(soup, 'paint', K.out_of(pk.loft(np.array(rows), True, deg=50)), 'spoiler', both=False)


# ---------------------------------------------------------------------------------------------------- wipers, plates, gaps

def wipers(soup, L):
    y = lambda x, z: float(HO.seen(np.array([x]), np.array([z]), 'y', 1, far=1.6)[0, 1])
    K.wiper(soup, HO, 'y', 1, (-0.5650, 0.5750), (-0.0500, 0.7080), (-0.6000, y(0.60, 0.570) - 0.006, 0.6000), far=1.6)
    K.wiper(soup, HO, 'y', 1, (-0.0100, 0.7100), (0.4700, 0.6220), (-0.0600, y(0.06, 0.73) - 0.006, 0.7560), far=1.6)
    c = SH.seen(np.array([0.3570]), np.array([-1.7350]), 'y', 1, far=1.6)[0]
    K.wiper(soup, SH, 'y', 1, (0.3650, -1.4100), (0.2550, -0.9600), c + SH.normal(c[None])[0] * 0.0100, far=1.6)
    put(soup, 'rubber_seal', fk.turn([(0.0210, -0.002), (0.0200, 0.0030), (0.0160, 0.0060), (0.0145, 0.0100)], c, SH.normal(c[None])[0], 24, deg=50)[:3], 'wipers', both=False)


def plates(soup, L):
    K.plate(soup, (0.0, 0.4210, 2.0585), 1, 0.0, bracket=0.0)
    z = float(behind([(0.0, 0.4235)])[0, 2])
    K.plate(soup, (0.0, 0.4150, z - 0.0010), -1, -2.0, bracket=0.0)


def gap_backs(soup, L):
    C = band_line(L)
    lamp = P.nose_lamp(L)
    lamp = np.vstack([lamp, lamp[1:4]])
    half = C[C[:, 0] > -0.02]
    short = lambda q, a, b: q[slice(*np.searchsorted(np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))], (a, sk.poly_length(q) - b)))]
    lines = [(SH, L[k]) for k in ('hatch', 'tail_joint', 'wing_foot')] + [(LO, K.cut(L['screen_low'], 0.0)), (LO, short(K.cut(L['bonnet_front'], 0.0), 0.0, 0.016)), (SH, short(L['wing_joint'], 0.016, 0.0))]                                                                      # (the lids' joints show the wells)
    lines += [(SH, L['hatch_front'])]
    lines += [(SH, L['gap_f'], (0.0, 0.009)), (SH, L['gap_r'], (0.0, 0.0)), (SH, short(L['bonnet_side'], 0.0, 0.016), (-0.0040, 0.009))]
    K.gap_backs(soup, lines, stops=(lamp,), arches=(L['arch_f'], L['arch_r']))
    K.gap_backs(soup, [(SH, lamp, (0.0, 0.0), 0.010), (SH, np.vstack([L['insert'], L['insert'][1:4]]), (0.0, 0.0), 0.010)], width=0.0080)
    under(soup, SH, K.cut(L['sill'], -0.84, 0.78, 2), 0.0140, 0.0120)


PARTS = {f.__name__: f for f in (front_bumper, nose_lamps, pods, wing, quarter, screens, side_glass, mirrors, tail_lamps, rear_bumper, hatch, tail_wing, wipers, plates, gap_backs)}

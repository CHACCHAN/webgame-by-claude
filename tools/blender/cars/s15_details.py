"""
What sits in and on the S15 Silvia spec-R's skin (s15_panels): lamps, openings, glass, handles, mirrors, wipers, badges,
plates. Places are read off the photographs through their solved cameras (docs/ASSETS.md; r10 and r43 for the nose, r14
for the side, r48, r30 and r33 for the tail). Frame: that of s15_surface.

Every function takes (soup, L): the parts so far and the lines of s15_panels.lines().
"""
import math

import numpy as np

import fitkit as fk
import panelkit as pk
import s15_panels as P
import s15_surface as S
import skinkit as K
import surfkit as sk
from panelkit import raw, unit
from skinkit import GAP, HOLE, PANE, box, split

SH, LO, HO, BO, NO, ST = S.SHELL, S.LOWER, S.HOUSE, S.HOOD, S.NOSE, S.STERN
ramp = sk.ramp
X, Y = sk.Flat('x'), sk.Flat('y')
COVER = raw(gap=0.0030)


def put(soup, mat, part, group='lamps', both=True, **k):
    """a part with or without its own texture coordinates"""
    part = fk.arrays(part) if isinstance(part, pk.Panel) else part
    soup.add(mat, part[:3], uv=k.pop('uv', part[3] if len(part) > 3 else None), both=both, group=group, **k)


def under(soup, body, q, wide, deep, mat='u_seal', group='under'):
    """a dark strip well under a wide gap"""
    q = sk.resample(np.asarray(q, float), 0.03)
    n = body.normal(q)
    s = unit(np.cross(n, unit(np.gradient(q, axis=0))))
    part = (np.concatenate([q + s * wide - n * deep, q - s * wide - n * deep]), np.concatenate([n, n]), pk.grid_tris(2, len(q)))
    put(soup, mat, fk.facing(part, n.mean(0)), group)


def boxed(p, lo, hi, a=0, b=1):
    """texture coordinates 0 … 1 over a box of two of the frame's axes"""
    return np.clip(np.stack([(p[:, a] - lo[0]) / (hi[0] - lo[0]), (p[:, b] - lo[1]) / (hi[1] - lo[1])], 1), 0, 1)


# ---------------------------------------------------------------------------------------------------- the front bumper and its openings

def front_bumper(soup, L):
    b = K.skinned(soup, P.front_bumper(L), 'front_bumper')
    # the mouth: its edge turns in, then black plastic back to the condenser
    w, far = pk.walls(b.rings[0], P.MOUTH_RIM, lambda Q: np.stack([Q[:, 0] * 0.992, 0.3615 + (Q[:, 1] - 0.3615) * 0.975, Q[:, 2] - 0.026], 1), rows=2)
    put(soup, 'paint', w, 'front_bumper')
    zc = 2.030
    back = np.stack([far[:, 0] * 1.02, 0.3615 + (far[:, 1] - 0.3615) * 1.04, np.full(len(far), zc)], 1)
    put(soup, 'trim_plastic', K.into(pk.loft(np.array([far, 0.5 * (far + back), back]), False, deg=40), (0.0, 0.3615, 2.08)), 'front')
    put(soup, 'core', fk.tiled(-0.40, 0.40, 0.262, 0.462, (0.080, 0.080), lambda u, v: np.stack([u, v, np.full(np.shape(u), zc + 0.001)], 1), (0, 0, 1)), 'front', both=False)
    # the fog lamp's pod: the dish in regular rings, its edge rolled in, a black insert whose floor follows the bumper's slope
    c = np.array([0.6355, 0.3740])
    rings = P.pod_rings()
    n = [NO.normal(q) for q in rings]
    m = len(rings[0])
    # the bumper's surface folds right on the rim: its normal there is that of the dish beside it
    a, b = rings[1] - rings[0], np.roll(rings[0], -1, 0) - np.roll(rings[0], 1, 0)
    n[0] = unit(np.cross(a, b))
    n[0] = n[0] * np.where((n[0] * n[2]).sum(1) < 0, -1.0, 1.0)[:, None]
    n[0] = unit(np.roll(n[0], 1, 0) + 2 * n[0] + np.roll(n[0], -1, 0))
    rings[-1] = rings[-1] - n[-1] * 0.0004
    T = pk.grid_tris(len(rings), m, False, True)
    dish = fk.facing((np.concatenate(rings), np.concatenate(n), T), (0, 0, 1))
    put(soup, 'paint', dish, 'front_bumper')
    rim, nr = rings[0], n[0]
    t = unit(np.roll(rim, -1, 0) - np.roll(rim, 1, 0))
    inn = unit(np.cross(nr, t))
    inn = inn if (inn[:, :2] * (c - rim[:, :2])).sum() > 0 else -inn
    r = 0.0050
    roll = [rim + inn * r * math.sin(x) - nr * r * (1 - math.cos(x)) for x in np.radians((0, 30, 60, 90))] + [rim + inn * (r + 0.0006) - nr * 0.013]
    put(soup, 'paint', K.into(pk.loft(np.array(roll), True, deg=80), (c[0], c[1], 2.12)), 'front_bumper')
    floor = lambda x: 2.0060 - 0.60 * (x - 0.573)
    far = np.stack([c[0] + (rim[:, 0] - c[0]) * 0.935, c[1] + (rim[:, 1] - c[1]) * 0.880, floor(rim[:, 0])], 1)
    put(soup, 'trim_plastic', K.into(pk.loft(np.array([roll[-1], 0.5 * (roll[-1] + far), far]), True, deg=40), (c[0], c[1], 2.12)), 'front')
    put(soup, 'trim_plastic', fk.facing(pk.polygon(far), (0, 0, 1)), 'front')
    o, A = np.array([0.5730, 0.3690, 2.0380]), np.array([0.0, 0, 1])
    put(soup, 'satin_black', fk.turn([(0.0490, -0.060), (0.0490, -0.0020), (0.0472, 0.0), (0.0425, 0.0), (0.0412, -0.0016), (0.0405, -0.0060)], o, A, 40, deg=40, like={1: 2, 3: 2})[:3], 'front')
    put(soup, 'lens_fog', fk.polar_plate(o - A * 0.0060, A, 0.0406, bulge=0.0085, rings=4, n=36))
    q = np.array([0.6380, 0.3460, floor(0.638)])
    put(soup, 'bolt', fk.turn([(0.0058, 0.0), (0.0058, 0.0040), (0.0046, 0.0052), (0.0, 0.0052)], q, A, 12, deg=35)[:3], 'front')
    under(soup, BO, L['bonnet_front'], 0.0130, 0.0155)


# ---------------------------------------------------------------------------------------------------- headlamps

LAMP_CHART = sk.Globe((0.30, 0.56, 1.50), 1, 0.8)
HIGH = [(0.3690, 0.5745), (0.5210, 0.5790), (0.5200, 0.6290), (0.4700, 0.6250), (0.3670, 0.6120)]                 # the high beam's box, from the front
RING, EYE = (0.5980, 0.6090, 1.9520, 0.0385), 0.0290                      # the projector: its ring's middle and radius, the lens' radius
TURN = (0.6990, 0.6170, 1.8800, 0.0325)
AHEAD, TURN_AXIS = unit(np.array([0.10, 0.0, 1.0])), unit(np.array([0.34, 0.0, 1.0]))


def headlamp(soup, L):
    loop = sk.chain((L['lamp_top'], COVER), (L['lamp_side'], COVER), (L['lamp_low'], COVER), (L['lamp_in'], COVER))
    cover = pk.panel(SH, LAMP_CHART, loop, h=0.05, tol=0.0002, bend=1.6, turn=20)
    put(soup, 'lamp_cover', fk.lifted(cover, SH, -0.0010), 'lamp_cover')
    C = fk.closed(loop)
    wide = lambda Q: 0.0105 + 0.0085 * ramp(0.725, 0.772, Q[:, 0]) + 0.0060 * ramp(0.352, 0.330, Q[:, 0])
    put(soup, 'lamp_frit', fk.band(SH, LAMP_CHART, fk.inset(SH, C, 0.0030), fk.inset(SH, C, wide), -0.0036))
    # the bezel: dark satin, some 26 mm behind the cover; its rim rises within 14 mm of the border (measured in the chart, which
    # looks at the lamp from inside the wing: the same distance under the cover as on it)
    poly = sk.Poly(LAMP_CHART.uv(sk.resample(np.vstack([C, C[:1]]), 0.005)[:-1]))
    mid = np.array([0.30, 0.56, 1.50])

    def off(x, y, z):
        q = np.stack(np.broadcast_arrays(x, y, z), -1)
        u = LAMP_CHART.uv(q.reshape(-1, 3))
        return (-poly.sd(u[:, 0], u[:, 1], 0.2)).reshape(q.shape[:-1]) * np.linalg.norm(q - mid, axis=-1) / 0.80
    HB = sk.Body(lambda x, y, z: SH.f(x, y, z) + 0.0036 + 0.0240 * ramp(0.0075, 0.0215, off(x, y, z)))
    tip = int(np.argmax(C[:, 0]))
    up, lo = (np.array(sorted(map(tuple, q[:, :2]))) for q in (C[:tip], C[tip:]))
    top, low = (lambda x: np.interp(x, up[:, 0], up[:, 1]) - 0.0135), (lambda x: np.interp(x, lo[:, 0], lo[:, 1]) + 0.0120)

    def eye(c, r, ax):
        """a round hole in the bezel, seen along ax, kept off the lamp's upper and lower edge"""
        a = np.arange(56) * 2 * math.pi / 56
        e1 = unit(np.cross((0.0, 1.0, 0.0), ax))
        Q = np.array(c[:3]) + r * np.cos(a)[:, None] * e1 + r * np.sin(a)[:, None] * np.array([0, 1.0, 0])
        Q[:, 1] = np.clip(Q[:, 1], low(Q[:, 0]), top(Q[:, 0]))
        Q = Q[np.linalg.norm(Q - np.roll(Q, 1, 0), axis=1) > 5e-4]
        P_ = HB.shoot(Q + ax * 0.08, np.broadcast_to(-ax, Q.shape), 0.0, 0.25, 80)
        return P_[~np.isnan(P_).any(1)]

    def held(q, g=0.0040):
        """nothing of a ring stands over the lamp's upper or lower edge or through its cover"""
        p = q[0].copy()
        p[:, 1] = np.clip(p[:, 1], low(p[:, 0]) - g, top(p[:, 0]) + g)
        f = SH.seen(p[:, 0], p[:, 1], 'z', 1, far=2.4)[:, 2]
        p[:, 2] = np.where(np.isnan(f), p[:, 2], np.minimum(p[:, 2], f - 0.0090))
        return (p, *q[1:])
    def rows(*w):
        """the mesh follows the rim: lines round it, each in two halves"""
        out = []
        for d in w:
            q = pk.snap(HB, fk.inset(SH, C, d))
            k = len(q) // 2
            out += [(q[:k - 1], (0.0,)), (q[k:-1], (0.0,))]
        return out

    def onto(c, ax, r, h):
        """a funnel's far end: every point goes to the circle r round the axis"""
        def at(Q):
            d = Q - c
            d = d - (d @ ax)[:, None] * ax
            return c + unit(d) * r + ax * h
        return at
    e = [raw(0.0024) for _ in range(3)]
    boxed_ = fk.dense(sk.rounded(HIGH, 0.012, 5), 0.004)
    high = HB.seen(boxed_[:, 0], boxed_[:, 1], 'z', 1, far=2.4)
    holes = [fk.loop_of(high, e[0]), fk.loop_of(eye(RING, RING[3] + 0.0040, AHEAD), e[1]), fk.loop_of(eye(TURN, TURN[3] + 0.0035, TURN_AXIS), e[2])]
    hs = pk.panel(HB, LAMP_CHART, fk.loop_of(fk.inset(SH, C, lambda Q: wide(Q) - 0.0012), HOLE), holes, creases=rows(0.0135, 0.0170, 0.0205, 0.0245), h=0.05, tol=0.0003, bend=3.0, turn=24)
    put(soup, 'lamp_dark', hs)
    # the high beam: chrome walls to a trough of flat mirrors, the bulb in its middle
    m = np.array([0.4445, 0.6020])
    zb = lambda x: 2.0050 - 0.16 * (x - m[0])
    w, far = pk.walls(hs.rings[1], e[0], lambda Q: np.stack([m[0] + (Q[:, 0] - m[0]) * 0.97, m[1] + (Q[:, 1] - m[1]) * 0.95, zb(Q[:, 0]) - 0.010], 1), rows=1)
    put(soup, 'lamp_chrome', w)
    nu, nv = 10, 5
    u, v = np.meshgrid(np.linspace(-1, 1, nu), np.linspace(-1, 1, nv))
    lo_, hi_ = (np.interp(m[0] + u * 0.076, [q[0] for q in h], [q[1] for q in h]) for h in (HIGH[:2], [HIGH[4], HIGH[3], HIGH[2]]))
    G = np.stack([m[0] + u * 0.078, lo_ - 0.001 + (hi_ - lo_ + 0.002) * (v + 1) / 2, zb(m[0] + u * 0.078) - 0.046 + 0.026 * u * u + 0.014 * v * v], -1).reshape(-1, 3)
    T = pk.grid_tris(nv, nu)
    UV = np.stack([(u.ravel() + 1) / 2, (v.ravel() + 1) / 4], 1)
    put(soup, 'headlight', fk.facing(pk.facet(G, T, 2.0, uv=UV[T]), (0, 0, 1)))
    d = np.array([m[0] + 0.004, m[1], float(zb(m[0])) - 0.046])
    put(soup, 'lamp_chrome', fk.turn([(0.0100, -0.002), (0.0066, 0.004), (0.0060, 0.016), (0.0086, 0.0175), (0.0090, 0.0225), (0.0076, 0.0275), (0.0042, 0.0300), (0.0, 0.0305)], d, (0, 0, 1), 18, deg=50)[:3])
    # the projector: a tube, its bright ring, the lens
    w, _ = pk.walls(hs.rings[2], e[1], onto(np.array(RING[:3]), AHEAD, RING[3] - 0.0004, -0.0060), rows=1)
    put(soup, 'lamp_dark', held(w))
    c, r, Ro = np.array(RING[:3]), RING[3] - 0.0050, RING[3]
    put(soup, 'lamp_chrome', held(fk.turn([(Ro, -0.022), (Ro, -0.0014), (Ro - 0.0014, 0.0), (r + 0.0012, 0.0), (r, -0.0014), (EYE + 0.0014, -0.0200), (EYE, -0.0215)], c, AHEAD, 56, deg=40)[:3]))
    p, n, t, uv = fk.polar_plate(c - AHEAD * 0.0225, AHEAD, EYE, bulge=0.0150, rings=6, n=40)
    put(soup, 'headlight', (p, n, t), uv=fk.in_cell(uv, 0.0, 0.5, 1.0, 1.0))
    # the turn signal: a clear dome of prisms in a bright ring, the amber bulb behind it
    w, _ = pk.walls(hs.rings[3], e[2], onto(np.array(TURN[:3]), TURN_AXIS, TURN[3] - 0.0004, -0.0060), rows=1)
    put(soup, 'lamp_dark', held(w))
    c, Ro = np.array(TURN[:3]), TURN[3]
    put(soup, 'lamp_chrome', held(fk.turn([(Ro, -0.018), (Ro, -0.0014), (Ro - 0.0014, 0.0), (Ro - 0.0034, 0.0), (Ro - 0.0046, -0.0014), (Ro - 0.0050, -0.0070)], c, TURN_AXIS, 44, deg=40)[:3]))
    put(soup, 'lens_blink', fk.polar_plate(c - TURN_AXIS * 0.0060, TURN_AXIS, Ro - 0.0049, bulge=0.0110, rings=5, n=36))
    # the rubber under the lamp, down behind the bumper's edge
    line = np.vstack([L['lamp_low'], L['lamp_in'][1:]])
    a, nb = SH.normal(line), NO.normal(pk.snap(NO, line))
    s1 = fk.inward(SH, C)
    inn = np.array([s1[int(np.argmin(np.linalg.norm(C - q, axis=1)))] for q in line])
    strip = np.array([line + inn * 0.0060 - a * 0.0040, line + inn * 0.0015 - a * 0.0060, pk.snap(NO, line) - inn * 0.0045 - nb * 0.0105, pk.snap(NO, line) - inn * 0.0100 - nb * 0.0125])
    put(soup, 'rubber_seal', fk.facing(pk.loft(strip, False, deg=60), a.mean(0)))


# ---------------------------------------------------------------------------------------------------- the tail

TAIL_CHART = sk.Globe((0.30, 0.66, -1.50), -1, 0.8)
AMBER = [(0.4750, 0.8200), (0.5000, 0.8430), (0.5350, 0.8585), (0.5890, 0.8675), (0.6500, 0.8660), (0.7050, 0.8580), (0.7430, 0.8465), (0.7510, 0.8300), (0.7440, 0.8085), (0.7180, 0.8035), (0.5600, 0.8030), (0.4990, 0.8075)]
RED = [(0.3305, 0.7260), (0.3810, 0.7590), (0.4310, 0.7810), (0.5270, 0.7890), (0.7500, 0.7880), (0.7560, 0.7550), (0.7505, 0.7285), (0.7370, 0.7180), (0.3550, 0.7180)]
CLEAR = [(0.3590, 0.7290), (0.4180, 0.7710), (0.4560, 0.7770), (0.4650, 0.7560), (0.4600, 0.7300)]
RED_BOX = ((0.3270, 0.7150), (0.7590, 0.7920))


def tail_lamps(soup, L):
    """one smooth cover over a black plate with the amber and the red field, the reversing lamp in the red one's inner end"""
    loop = sk.chain((L['tail_in'], COVER), (L['tail_out'], COVER), (L['tail_low'], COVER))
    cover = pk.panel(SH, TAIL_CHART, loop, h=0.05, tol=0.0002, bend=1.6, turn=20)
    put(soup, 'lamp_cover', fk.lifted(cover, SH, -0.0008), 'lamp_cover')
    C = fk.closed(loop)
    seen = [K.ring(K.eased(q, 0.0065, 0.003), SH, 'z', -1, step=0.003) for q in (AMBER, RED, CLEAR)]
    plate = pk.panel(SH, TAIL_CHART, fk.loop_of(fk.inset(SH, C, 0.0025), HOLE), [fk.loop_of(q, HOLE) for q in seen[:2]], h=0.06, tol=0.0004, bend=4.0, turn=26)
    put(soup, 'lamp_frit', fk.lifted(plate, SH, -0.0030))
    # In r14 the dark divider spans about five pixels at x = 266 to 304.
    # With f = 3594.6 px and depth about 9.8 m this is ~14 mm. Retain the
    # divider and curve both reflectors below it. The depths are estimates.
    for q, o, mat, d in ((AMBER, seen[0], 'lens_amber', .010), (RED, seen[1], 'taillight', .011), (CLEAR, seen[2], 'lens_clear', .0036)):
        p = pk.panel(SH, TAIL_CHART, fk.loop_of(fk.inset(SH, o, -0.0015) if mat != 'lens_clear' else o, PANE), h=.02, tol=.0003, bend=2.5, turn=22, lmax=.016)
        q = np.array(q)
        lo, hi = RED_BOX if mat == 'taillight' else (q.min(0) - 0.002, q.max(0) + 0.002)
        uv = boxed(p.P, lo, hi)
        if mat == 'lens_clear':
            put(soup, mat, fk.lifted(p, SH, -d), uv=uv)
            continue
        # A shallow bowl. Keep the bulb and the black divider in registration
        # with their UVs and close the reveal between the surround and the lens.
        w = np.sin(np.pi * np.clip(uv[:, 1], 0, 1))
        depth = .006 + (d - .006) * w
        n = SH.normal(p.P)
        tilt = (d - .006) * math.pi * np.cos(np.pi * uv[:, 1]) / (hi[1] - lo[1])
        put(soup, mat, (p.P - depth[:, None] * n, unit(p.N + tilt[:, None]*[0, 1, 0]), p.T), uv=uv)
        wall = pk.loft([o - SH.normal(o)*r for r in (.0030, d + .001)])
        outer = fk.inward(SH, o)
        pts, norms, faces = wall
        nearest = np.argmin(((pts[:, None] - o)**2).sum(2), axis=1)
        if np.sum(outer[nearest] * norms) < 0:
            wall = fk.turned_in(wall)
        put(soup, 'lamp_frit', wall)


def rear_bumper(soup, L):
    """the bumper with the plate's recess, the black valance cut out over the pipes"""
    b = K.skinned(soup, P.rear_bumper(L), 'rear_bumper')
    w, far = pk.walls(b.rings[0], P.RECESS_RIM, lambda Q: np.stack([Q[:, 0] * 0.985, 0.4880 + (Q[:, 1] - 0.4880) * 0.97, np.full(len(Q), -2.2070)], 1), rows=2)
    put(soup, 'paint', w, 'rear_bumper')
    put(soup, 'paint', fk.facing(pk.polygon(far), (0, 0, -1)), 'rear_bumper')
    for x in (0.062, -0.062):
        box(soup, 'satin_black', (x, 0.5695, -2.2190), (0.040, 0.007, 0.016), 0.001, group='rear')
        box(soup, 'lamp_window', (x, 0.5655, -2.2190), (0.032, 0.003, 0.011), 0.001, group='rear')
    K.behind(soup, ST, b, lambda c: (c[..., 1] < 0.42) & (c[..., 0] > 0.50), 0.012)
    zv = lambda x: S.RB_PLAN(np.abs(x)) + 0.0300
    VB = sk.Body(lambda x, y, z: zv(x) - z)
    o = [(-0.560, 0.3950), (-0.560, 0.3420), (-0.515, 0.3180), (-0.470, 0.3000), (0.2850, 0.3000), (0.3035, 0.3205), (0.3170, 0.3360), (0.3380, 0.3480), (0.3910, 0.3516), (0.4980, 0.3480), (0.5190, 0.3400), (0.5300, 0.3235),
         (0.5420, 0.3170), (0.5650, 0.3420), (0.5650, 0.3950)]
    o = np.array(sk.rounded(o, [0, 0.01, 0.02, 0.012, 0.010, 0.012, 0.012, 0.015, 0.02, 0.012, 0.010, 0.006, 0.006, 0.01, 0], 3))
    o = sk.resample(np.vstack([o, o[:1]]), 0.007)[:-1]
    p = pk.panel(VB, sk.Flat('z', -1), fk.loop_of(np.stack([o[:, 0], o[:, 1], zv(o[:, 0])], 1), raw(0.0030, 0.016, to=(0, 0, 1))), h=0.12, tol=0.0006, bend=3.0, turn=25)
    put(soup, 'trim_plastic', p, 'rear', both=False)


# the script on the lid, in our own strokes: millimetres right of the middle and over its base line, as seen from behind
SCRIPT = [[(-50, 18), (-54, 22), (-65, 24), (-78, 22), (-82, 17.5), (-72, 13.5), (-60, 9.5), (-59, 4), (-70, 0.5), (-92, -1.0), (-119, -4.8)], [(-119, -4.8), (-60, -5.4), (0, -5.4), (60, -5.0), (112, -4.0)],
          [(-34, 13), (-41, 1.0), (-34, 0)], [(-7, 24), (-22, 1.5), (-14, 0)], [(-3, 13), (-1, 0.5), (22, 13)], [(34, 13), (27, 1.0), (34, 0)],
          [(71, 10.5), (60, 13), (47, 8.0), (44, 1.5), (54, 1.0), (71, 12.5), (64, 1.0), (72, 0), (84, 3.0)]]
DOTS = [(-29.5, 19.0), (38.5, 19.0)]
BOLT = np.array([(0.010, 0.024), (-0.011, 0.003), (0.003, 0.003), (-0.010, -0.024), (0.011, -0.003), (-0.003, -0.003)])


def boot(soup, L):
    K.skinned(soup, P.boot(L), 'boot')
    seen = lambda u, v: SH.seen(-np.asarray(u, float) * 0.001, 0.7430 + np.asarray(v, float) * 0.001, 'z', -1, far=2.7)
    for q in SCRIPT:
        q = np.array(q, float)
        K.stroke(soup, 'badge', SH, seen(q[:, 0], q[:, 1]), 0.0044, 0.0014, step=0.0030)
    c = SH.seen(np.array([0.0]), np.array([0.8120]), 'z', -1, far=2.7)[0]
    place = K.frame_at(SH, c)
    a = np.arange(10) * 2 * math.pi / 10
    for u, v in DOTS:
        d = K.frame_at(SH, seen(np.array([u]), np.array([v]))[0])
        put(soup, 'badge', fk.prism(np.stack([0.0028 * np.cos(a), 0.0026 * np.sin(a)], 1), -0.001, 0.0012, d), 'badge', both=False)
    # the emblem: a ring and a bar, nothing written on it
    n = SH.normal(c[None])[0]
    put(soup, 'badge', fk.turn([(0.0245, -0.001), (0.0245, 0.0022), (0.0236, 0.0030), (0.0194, 0.0030), (0.0186, 0.0022), (0.0186, -0.001)], c, n, 40, deg=35, like={1: 2, 3: 2})[:3], 'badge', both=False)
    put(soup, 'badge', fk.prism(np.array(sk.rounded([(-0.0360, -0.0072), (0.0360, -0.0072), (0.0360, 0.0072), (-0.0360, 0.0072)], 0.0012, 2)), -0.001, 0.0040, place, r=0.0007, seg=1), 'badge', both=False)
    # the lock on the car's right
    c = SH.seen(np.array([-0.2270]), np.array([0.7900]), 'z', -1, far=2.7)[0]
    n = SH.normal(c[None])[0]
    put(soup, 'chrome', fk.turn([(0.0200, -0.001), (0.0197, 0.0024), (0.0178, 0.0040), (0.0136, 0.0034), (0.0124, 0.0014)], c, n, 32, deg=35)[:3], 'rear', both=False)
    put(soup, 'c_metal', fk.turn([(0.0124, 0.0014), (0.0114, 0.0026), (0.0, 0.0028)], c, n, 26, deg=35)[:3], 'rear', both=False)
    box(soup, 'satin_black', c + n * 0.0028, (0.0020, 0.0105, 0.0010), 0.0002, group='rear')


# ---------------------------------------------------------------------------------------------------- glass

def screens(soup, L):
    """windscreen and rear window, the cowl, the black joint between rear window and lid"""
    foot = K.front_line([(0.7150, 0.8520), (0.6900, 0.8545), (0.6300, 0.8590), (0.30, 0.8600), (0.0, 0.8600)], HO)
    H = np.vstack([K.cut(L['screen'], lo=0.8520, axis=1), foot])
    H[0, 0] = H[-1, 0] = 0.0

    def clear(b):
        """the clear part of the windscreen: straight along the wipers' rest, its lower corners round"""
        half = b[b[:, 0] >= 0]
        half = half[np.argsort(-half[:, 1])]
        side = half[(half[:, 1] < 1.17) & (half[:, 1] > 0.93) & (half[:, 0] > 0.35)][::6, :2]
        up = b[(b[:, 1] >= 1.17)]
        up = up[np.argsort(-up[:, 0])][:, :2]
        k = np.polyfit(side[-6:, 1], side[-6:, 0], 1)
        low = 0.9060
        o = np.vstack([up, (side * [-1, 1]), [(-np.polyval(k, low), low), (np.polyval(k, low), low)], side[::-1]])
        o = np.array(sk.rounded(o, [0.0] * (len(up) + len(side)) + [0.045, 0.045] + [0.0] * len(side), 7))
        q = HO.seen(o[:, 0], o[:, 1], 'z', 1, far=1.6)
        return sk.resample(np.vstack([q, q[:1]]), 0.012)[:-1]
    K.pane(soup, HO, Y, fk.full(H), lambda Q: 0.043 + 0.004 * ramp(1.195, 1.225, Q[:, 1]), top=1.205, within=clear)
    H = L['rear_glass'].copy()
    H[0, 0] = H[-1, 0] = 0.0
    K.pane(soup, SH, Y, fk.full(H), lambda Q: 0.026 + 0.026 * ramp(0.990, 0.955, Q[:, 1]), top=1.195)
    # between the glass' lower edge and the lid
    g = L['rear_glass'][K.nearest(L['rear_glass'], (0.600, None, -1.548)):]
    bf = L['boot_front']
    x = np.linspace(0.0, 0.612, 26)
    a = np.interp(x, g[::-1, 0], g[::-1, 2]) + 0.0060
    b = np.interp(x, bf[:, 0], bf[:, 2]) - 0.0060
    rows = [SH.seen(x, z, 'y', 1, far=1.6) for z in (a, 0.5 * (a + b), b)]
    rows = [q - SH.normal(q) * 0.0030 for q in rows]
    p = pk.loft(np.array(rows), False, deg=60)
    put(soup, 'frit', fk.facing((p[0], SH.normal(p[0]), p[2]), (0, 1, 0)), 'seals')
    # the cowl between bonnet and windscreen: black plastic
    xs = np.unique(np.concatenate([np.linspace(-0.700, 0.700, 41), [-0.716, -0.709, 0.709, 0.716]]))
    br = L['bonnet_rear']
    zf, yf = np.interp(np.abs(xs), br[:, 0], br[:, 2]) + 0.030, np.interp(np.abs(xs), br[:, 0], br[:, 1]) - 0.0165
    back = HO.seen(xs, yf - 0.002, 'z', 1, far=1.4)
    rows = [np.stack([xs, yf - 0.004, zf], 1), np.stack([xs, yf - 0.0005, zf - 0.030], 1), np.stack([xs, yf - 0.012, zf - 0.042], 1),
            np.stack([xs, yf - 0.011, back[:, 2] + 0.016], 1), np.stack([xs, yf + 0.003, back[:, 2] + 0.0075], 1), np.stack([xs, yf + 0.004, back[:, 2] - 0.004], 1)]
    rows = [np.where(np.isnan(r), np.stack([xs, r[:, 1], np.interp(np.abs(xs), (0.70, 0.72), (0.715, 0.690))], 1), r) for r in rows]
    put(soup, 'trim_plastic', fk.facing(pk.loft(np.array(rows), closed=False, deg=30), (0, 1, 0)), 'seals', both=False)
    # the seal under the bonnet's rear edge: nobody looks under the bonnet
    q = sk.resample(br, 0.03)
    q = np.vstack([q * [-1, 1, 1], q[1:]][::1]) if q[0, 0] > q[-1, 0] else np.vstack([q[::-1] * [-1, 1, 1], q[1:]])
    put(soup, 'rubber_seal', fk.facing(pk.loft(np.array([q + [0, -0.0035, 0.0040], q + [0, -0.0200, 0.0060], q + [0, -0.0380, 0.0160]]), False, deg=60), (0, 0, -1)), 'seals', both=False)
    # its ends: black under the wing's rear tip and the pillar's foot
    q = sk.resample(K.cut(L['foot'], 0.600, 0.764, 2), 0.02)
    rows = [q + [dx, dy, 0] for dx, dy in ((0.006, -0.0080), (-0.004, -0.0100), (-0.070, -0.0180))]
    put(soup, 'trim_plastic', fk.facing(pk.loft(np.array(rows), False, deg=60), (0, 1, 0)), 'seals')
    put(soup, 'trim_plastic', fk.facing(pk.polygon(np.array([(0.560, 0.8440, 0.800), (0.7360, 0.8460, 0.780), (0.7480, 0.8420, 0.565), (0.560, 0.8440, 0.540)])), (0, 1, 0)), 'seals')


PILLAR_Y, PILLAR_Z = (0.860, 0.911, 0.980, 1.046, 1.109, 1.170, 1.230), (-0.5745, -0.5790, -0.5840, -0.5920, -0.6010, -0.6120, -0.6250)       # the door glass' rear edge
pillar = lambda y: np.interp(y, PILLAR_Y, PILLAR_Z)


def shrunk(q, w):
    """an open line in the side view moved inwards (down) by w"""
    q = sk.through(q, step=0.006)
    t = unit(np.pad(np.gradient(q, axis=0), ((0, 0), (0, 1))))[:, :2]
    n = np.stack([-t[:, 1], t[:, 0]], 1)
    n = np.where((n[:, 1] > 0)[:, None], -n, n)
    return q + n * w


def side_glass(soup, L):
    """the door's glass and the quarter window, each in its own black surround; the two meet at the pillar"""
    inn, inq = fk.sunk(HO, 0.0055), fk.sunk(SH, 0.0045)
    side = lambda q, body: body.seen(q[:, 0], q[:, 1], 'x', 1, far=1.3)
    # the door's: 26 mm of weatherstrip under the roof's edge, behind it the pillar
    W0 = np.array(S.WINDOW)
    T = shrunk(W0[(W0[:, 0] > -0.65) & (W0[:, 1] > 0.905)], 0.0265)
    T = T[T[:, 0] > pillar(T[:, 1]) + 0.004]
    y1 = float(T[-1, 1]) + 0.002
    yy = np.linspace(y1 - 0.004, 0.905, 12)
    rear = np.stack([pillar(yy) + 0.004, yy], 1)
    zz = np.linspace(-0.560, 0.492, 40)
    low = np.stack([zz, S.BELT_Y(zz) + 0.004], 1)
    dg = fk.dense(sk.rounded(np.vstack([T, [(float(pillar(y1)) + 0.004, y1)], rear, low, [(0.4990, float(S.BELT_Y(0.499)) + 0.016)]]), 0.004, 3), 0.004)
    # the quarter's: the opening drawn in by 15 mm, 20 mm behind the door's glass
    U = shrunk(W0[W0[:, 0] < -0.52], 0.0150)
    V = np.vstack([S.WINDOW[-3:], S.QUARTER_LOW[1:]])
    c = np.array([-0.80, 1.02])
    U = U[(U[:, 0] < pillar(U[:, 1]) - 0.018) & (U[:, 0] > -1.030)]
    lowq = sk.through(S.QUARTER_LOW, step=0.006)
    t = unit(np.pad(np.gradient(lowq, axis=0), ((0, 0), (0, 1))))[:, :2]
    n = np.stack([-t[:, 1], t[:, 0]], 1)
    n = np.where((n[:, 1] < 0)[:, None], -n, n)
    lowq = lowq + n * 0.0150
    lowq = lowq[(lowq[:, 0] > -1.035) & (lowq[:, 0] < pillar(lowq[:, 1]) - 0.018)]
    ya, yb = float(lowq[-1, 1]), float(U[0, 1])
    yy = np.linspace(ya + 0.004, yb - 0.004, 10)
    qg = fk.dense(sk.rounded(np.vstack([U, [(-1.0600, 0.9960), (-1.0560, 0.9760)], lowq, [(float(pillar(ya)) - 0.018, ya)], np.stack([pillar(yy) - 0.018, yy], 1), [(float(pillar(yb)) - 0.018, yb)]]), 0.005, 3), 0.004)
    glass = dict(h=0.12, tol=0.0004, bend=2.0, turn=22, lmax=0.07)
    put(soup, 'glass', pk.panel(inn, X, fk.loop_of(side(dg, inn), PANE), **glass), 'glass')
    put(soup, 'glass', pk.panel(inq, X, fk.loop_of(side(qg, inq), PANE), **glass), 'glass')
    # the surrounds: from the opening in to the glass
    W = L['window']
    y0 = 1.196
    k = K.nearest(W, (None, None, float(pillar(y0))))
    rim = raw(0.0030, 0.006, flat=True)
    yy = np.linspace(W[k, 1], 0.892, 30)
    joint = lambda body, d: side(np.stack([pillar(yy) + d, yy], 1), body)
    zz = np.linspace(-0.574, 0.600, 90)
    belt = K.side_line(np.stack([zz, S.BELT_Y(zz) - 0.012], 1), HO, smooth=False)
    o = np.vstack([W[:k], joint(HO, -0.0075), belt])
    p = pk.panel(HO, X, fk.loop_of(o, HOLE), [fk.loop_of(fk.inset(HO, side(dg, HO), 0.005), rim)], h=0.09, tol=0.0004, bend=4.0, turn=26)
    put(soup, 'frame_black', fk.lifted(p, HO, -0.0014), 'seals')
    bq = L['belt_q']
    o = np.vstack([W[k:], bq[(bq[:, 2] > -1.076) & (bq[:, 2] < -0.588)], joint(SH, -0.0070)[::-1]])
    p = pk.panel(SH, X, fk.loop_of(o, HOLE), [fk.loop_of(fk.inset(SH, side(qg, SH), 0.005), rim)], h=0.09, tol=0.0004, bend=4.0, turn=26)
    put(soup, 'frame_black', fk.lifted(p, SH, -0.0010), 'seals')
    # the weatherstrip on the rail, the moulding along the door's upper edge
    top = W[(W[:, 1] > 0.930)]
    put(soup, 'rubber_seal', fk.bead(HO, K.shifted(top, HO, 0.0085), 0.0150, 0.0030, closed=False, sink=0.002), 'seals')
    zz = np.linspace(-0.572, 0.408, 52)                                    # (it ends behind the mirror's foot)
    m = K.side_line(np.stack([zz, S.BELT_Y(zz) + 0.0085], 1), HO, smooth=False)
    put(soup, 'rubber_seal', fk.calm(fk.bead(HO, m, 0.0200, 0.0052, closed=False, sink=0.006, deg=60), HO), 'seals')


# ---------------------------------------------------------------------------------------------------- the sides' small parts

HANDLE = [(-0.5457, 0.7768), (-0.5385, 0.7944), (-0.5226, 0.8015), (-0.4734, 0.8021), (-0.4155, 0.7978), (-0.3792, 0.7871), (-0.3597, 0.7693), (-0.3529, 0.7494), (-0.3631, 0.7338), (-0.3938, 0.7283), (-0.4721, 0.7301),
          (-0.5247, 0.7360), (-0.5418, 0.7487)]
POCKET = [(-0.4978, 0.7873), (-0.4764, 0.7929), (-0.4278, 0.7907), (-0.3953, 0.7836), (-0.3746, 0.7694), (-0.3643, 0.7516), (-0.3717, 0.7409), (-0.3922, 0.7375), (-0.4897, 0.7414), (-0.4968, 0.7626)]
FLAP = [(-0.4957, 0.7672), (-0.4966, 0.7862), (-0.4762, 0.7916), (-0.4278, 0.7894), (-0.3960, 0.7824), (-0.3782, 0.7700), (-0.3796, 0.7672)]


def door(soup, L):
    """the door with its handle: a flush plate let into it, the pocket pressed in under the flap, the lock"""
    seen = lambda z, y: SH.seen(np.asarray(z, float), np.asarray(y, float), 'x', 1, far=1.3)
    h = np.array(sk.through(HANDLE, step=0.004, closed=True))
    line = K.side_line(np.vstack([h, h[:1]]), SH, smooth=False)
    K.skinned(soup, P.door(L, [[(line, K.FINE)]]), 'door')
    o = fk.dense(sk.through(POCKET, step=0.003, closed=True), 0.0035)
    e, lock = raw(0.0030), raw(0.0006, 0.0030, flat=True)
    c = np.array([-0.440, 0.7600])
    a = np.arange(32) * 2 * math.pi / 32
    cy = np.array([-0.5168, 0.7606])
    oval = seen(cy[0] + 0.0096 * np.cos(a), cy[1] + 0.0096 * np.sin(a))
    d = K.skinned(soup, pk.panel(SH, X, [(line, K.FINE)], [fk.loop_of(seen(o[:, 0], o[:, 1]), e), fk.loop_of(oval, lock)], h=0.03, tol=0.0003, bend=1.5, turn=16, lmax=0.03, lmin=0.004), 'door')

    def dish(k, h):
        """a ring of the pocket: drawn in by k, h deep under the flap, running out towards the front"""
        def at(Q):
            q = c + (Q[:, [2, 1]] - c) * k
            f = 1 - 0.80 * ramp(-0.445, -0.372, q[:, 0])
            r = seen(q[:, 0], q[:, 1])
            return r - SH.normal(r) * (0.002 + h * f)[:, None]
        return at
    q0 = d.rings[1]['P']
    rows = [q0] + [dish(k, h)(q0) for k, h in ((0.96, 0.0080), (0.90, 0.0150), (0.72, 0.0190), (0.40, 0.0205))]
    put(soup, 'paint', fk.facing(pk.loft(np.array(rows), True, deg=60), (1, 0, 0)), 'door')
    put(soup, 'paint', fk.facing(pk.polygon(rows[-1]), (1, 0, 0)), 'door')
    o = fk.dense(sk.rounded(FLAP, [0.002, 0.006, 0.03, 0.05, 0.03, 0.003, 0.002], 4), 0.003)
    put(soup, 'paint', fk.plaque(SH, X, seen(o[:, 0], o[:, 1]), -0.0008, 0.0016, depth=0.0100, bend=3.0, lmax=0.05), 'door')
    # the lock at the bottom of its hole
    p = seen([cy[0]], [cy[1]])[0]
    n = SH.normal(p[None])[0]
    put(soup, 'c_metal', fk.turn([(0.0098, -0.0022), (0.0078, -0.0012), (0.0, -0.0010)], p, n, 28, deg=30, up=(0, 1, 0))[:3], 'door')
    box(soup, 'satin_black', p - n * 0.0008, (0.0010, 0.0080, 0.0020), 0.0002, both=True, group='seals')


FUEL = [(-1.6664, 0.8088), (-1.4808, 0.8025), (-1.4977, 0.6605), (-1.6802, 0.6665)]


def side_panel(soup, L):
    """the car's left as it is; on the right the fuel lid is cut out of it"""
    K.skinned(soup, P.side_panel(L), 'side_panel', both=False)
    o = np.array(sk.rounded(FUEL, 0.022, 7))
    line = K.side_line(np.vstack([o, o[:1]]), SH, smooth=False)
    soup.add('paint', P.side_panel(L, [[(line, GAP)]]), mirror=True, group='side_panel')
    soup.add('paint', pk.panel(SH, P.SIDE_CHART, [(line, GAP)]), mirror=True, group='side_panel')
    K.gap_backs(soup, [(SH, np.vstack([line, line[1:3]]))])


def repeater(soup, L):
    """the side marker on the front wing: an amber block in a clear rim"""
    a = np.arange(44) * 2 * math.pi / 44
    q = 3.6
    oval = lambda w, h: np.stack([0.7980 + w * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** (2 / q), 0.5305 + h * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** (2 / q)], 1)
    o = oval(0.0415, 0.0220)
    ln = SH.seen(o[:, 0], o[:, 1], 'x', 1, far=1.3)
    part, uv = fk.shade_ring(SH, ln, step=0.003)
    put(soup, 'paint', part, 'wing', uv=uv)
    p = fk.plaque(SH, X, ln, 0.0068, 0.0046, seg=3, bend=4)
    put(soup, 'lens_side', p[:3], uv=np.clip(np.stack([(p[0][:, 2] - 0.7565) / 0.083, (p[0][:, 1] - 0.5085) / 0.044], 1), 0, 1))


def badges(soup, L):
    """
    "spec R" ahead of both rear arches: reads from the rear on the right side, from the front on the left. Its strokes are 3 mm:
    drawn on the paint (`LETTERING`), as raised letters they were a row of dots from three metres on
    """
    for s in (1, -1):
        def place(u, v):
            q = SH.seen(-0.7060 - s * u, 0.4855 + v, 'x', 1, far=1.3)
            return q * [s, 1, 1], SH.normal(q) * [s, 1, 1]
        soup.add('paint', *fk.decal(place, 0.176, 0.032, box=(0.0, 0.0, 1.0, 0.25)), group='badge', both=False)


# the share of the decal's box: 176 × 32 mm; the red R stands in a pale rim on the car, here in a dark one
LETTERING = [
    ('spec', (0.08, 0.030, 0.66, 0.205), (0.16, 0.16, 0.18), dict(height=0.98, spacing=1.08, shear=0.32, wide=1.75)),
    ('R', (0.665, 0.040, 0.910, 0.212), (0.16, 0.16, 0.18), dict(height=0.98, shear=0.32, wide=1.95)),
    ('R', (0.690, 0.062, 0.885, 0.190), (0.62, 0.05, 0.04), dict(height=0.96, shear=0.32, wide=1.90)),
]


# ---------------------------------------------------------------------------------------------------- bonnet: nozzles, the mark

def bonnet(soup, L):
    K.skinned(soup, P.bonnet(L), 'bonnet')
    c = BO.seen(np.array([0.2970]), np.array([1.1270]), 'y', 1, far=1.6)[0]
    n = BO.normal(c[None])[0]
    put(soup, 'satin_black', fk.turn([(0.0088, -0.001), (0.0086, 0.0026), (0.0070, 0.0050), (0.0036, 0.0062), (0.0, 0.0065)], c, n, 22, up=(0, 0, 1), deg=70, sx=1.0, sy=1.35)[:3], 'front')
    part, uv = fk.shade_ring(BO, c + np.stack([0.0095 * np.cos(np.arange(24) * math.pi / 12), 0 * np.arange(24), 0.0125 * np.sin(np.arange(24) * math.pi / 12)], 1), w=0.0070, step=0.003, k=0.7)
    put(soup, 'paint', part, 'bonnet', uv=uv)
    c = BO.seen(np.array([0.0]), np.array([2.0250]), 'y', 1, far=1.6)[0]
    put(soup, 'badge', fk.prism(BOLT, -0.002, 0.0030, K.frame_at(BO, c), r=0.0006, seg=1), 'badge', both=False)


# ---------------------------------------------------------------------------------------------------- mirrors

MIRROR_Y = 0.9215
OPENING = [(-0.0750, 0.0), (-0.0700, -0.0190), (-0.0630, -0.0360), (-0.0510, -0.0500), (-0.0310, -0.0535), (0.0, -0.0520), (0.0290, -0.0505), (0.0480, -0.0475), (0.0670, -0.0385), (0.0790, -0.0210), (0.0820, 0.0), (0.0770, 0.0210),
           (0.0640, 0.0370), (0.0470, 0.0470), (0.0300, 0.0515), (0.0, 0.0530), (-0.0310, 0.0530), (-0.0520, 0.0500), (-0.0700, 0.0400), (-0.0760, 0.0210)]          # the glass' opening (w, y), solved from r14, r30, r48, r09, r23
JOIN = [(-0.1240, 0.9010), (-0.1180, 0.8905), (-0.1000, 0.8815), (-0.0680, 0.8725), (-0.0440, 0.8655), (-0.0400, 0.8610)]                                         # where the housing turns on its foot


def _housing():
    """place, turn and outline out of eight photos: the plane that brings the glass' opening together in five of them, the outline from the front (r43, r10, r22)"""
    o = [(-0.1250, -0.0130), (-0.1160, -0.0060), (-0.1070, 0.0120), (-0.0940, 0.0380), (-0.0830, 0.0505), (-0.0690, 0.0575), (-0.0400, 0.0615), (0.0, 0.0625), (0.0300, 0.0605), (0.0560, 0.0560), (0.0780, 0.0465), (0.0920, 0.0290), (0.0980, 0.0040),
         (0.0960, -0.0180), (0.0880, -0.0370), (0.0740, -0.0495), (0.0500, -0.0560), (0.0100, -0.0580), (-0.0350, -0.0580), (-0.0700, -0.0510), (-0.1000, -0.0410), (-0.1180, -0.0315), (-0.1260, -0.0220)]
    o = np.array(o) + [0.0, MIRROR_Y]
    deep = sk.Curve((-0.130, 0.024), (-0.105, 0.042), (-0.060, 0.066), (0.0, 0.074), (0.050, 0.063), (0.080, 0.046), (0.100, 0.034))
    return fk.Housing(sk.through(o, step=0.005, closed=True), lambda w, y: deep(w), math.radians(15.8), (0.8712, 0.3518), (0.0, MIRROR_Y), back=lambda w: 0.028 * ramp(-0.078, -0.128, w))


MIRROR = _housing()


def mirrors(soup, L):
    fk.add_housing(soup, MIRROR, opening=np.array(OPENING) + [0.0, MIRROR_Y + 0.0010])
    # the foot: out of the sail in a fillet, then on under the housing's inner end (r22, r43, r10)
    rows = []
    for x, z0, z1, yb, yt in ((0.7200, 0.4080, 0.5200, 0.8600, 0.9560), (0.7300, 0.4090, 0.5080, 0.8600, 0.9370), (0.7390, 0.4070, 0.4950, 0.8595, 0.9230), (0.7490, 0.4020, 0.4830, 0.8590, 0.9135), (0.7600, 0.3950, 0.4730, 0.8588, 0.9070),
                              (0.7690, 0.3900, 0.4640, 0.8586, 0.8990), (0.7800, 0.3850, 0.4540, 0.8586, 0.8890), (0.8000, 0.3780, 0.4400, 0.8590, 0.8800), (0.8200, 0.3720, 0.4260, 0.8600, 0.8735), (0.8330, 0.3700, 0.4150, 0.8620, 0.8690)):
        # (its front edge stays behind the sail's, which slopes back with the pillar)
        h, front = yt - yb, lambda y: 0.5260 - 1.27 * (y - 0.8480)
        zb, zm, zk = min(z1, front(yb + 0.12 * h)), min(z1 - 0.004, front(yb + 0.45 * h)), min(z1 - 0.45 * (z1 - z0), front(yt))
        z0 = min(z0, zk - 0.012)
        q = sk.rounded([(z0, yb), (zb, yb + 0.12 * h), (zm, yb + 0.45 * h), (zk, yt), (z0, yt)], [min(0.008, 0.3 * h), min(0.008, 0.3 * h), min(0.012, 0.3 * h), min(0.024, 0.3 * h), min(0.010, 0.3 * h)], 4, same=True)
        rows.append(np.stack([np.full(len(q), x), q[:, 1], q[:, 0]], 1))
    put(soup, 'paint', K.out_of(pk.loft(np.array(rows), True, deg=60)), 'mirror')
    put(soup, 'paint', fk.facing(pk.polygon(rows[-1]), (1, 0, 0)), 'mirror')
    j = sk.through(np.array(JOIN), n=26)
    line = MIRROR.body.shoot(MIRROR.world(j[:, 0], j[:, 1], np.full(len(j), 0.14)), np.broadcast_to(-unit(MIRROR.world(0, 0, 1.0) - MIRROR.world(0, 0, 0.0)), (len(j), 3)), 0.0, 0.16, 60)
    line = line[~np.isnan(line).any(1)]
    if len(line) > 4:
        put(soup, 'satin_black', pk.tube(line, 0.0011, 6), 'mirror', both=False)
    # the sail in the window's front corner, black behind it
    sail = [(0.5300, 0.8480), (0.4990, 0.8700), (0.4640, 0.9000), (0.4215, 0.9330), (0.3800, 0.9660), (0.3600, 0.9710), (0.3560, 0.9640), (0.3690, 0.9200), (0.4080, 0.8700), (0.4260, 0.8480)]
    o = fk.dense(sk.rounded(sail, [0.004, 0.03, 0.03, 0.03, 0.01, 0.006, 0.006, 0.03, 0.03, 0.004], 4), 0.004)
    ln = HO.seen(o[:, 0], o[:, 1], 'x', 1, far=1.3)
    put(soup, 'paint', fk.plaque(HO, X, ln, 0.0030, 0.0022, bend=4, lmax=0.06), 'mirror')
    put(soup, 'c_plastic', fk.turned_in(fk.plaque(HO, X, fk.inset(HO, ln, -0.004), -0.0120, 0.0010, bend=5, lmax=0.06)), 'cabin')


# ---------------------------------------------------------------------------------------------------- wipers, plates, gaps

def wipers(soup, L):
    K.wiper(soup, HO, 'z', 1, (-0.3700, 0.8930), (0.1300, 0.8960), (-0.4870, 0.8660, 0.7570), far=1.5)
    K.wiper(soup, HO, 'z', 1, (0.2000, 0.8890), (0.6900, 0.8770), (0.0280, 0.8760, 0.8040), far=1.5)
    c = SH.seen(np.array([0.1050]), np.array([-1.5850]), 'y', 1, far=1.6)[0]
    n = SH.normal(c[None])[0]
    K.wiper(soup, SH, 'y', 1, (0.1800, -1.5480), (0.5750, -1.4400), c + n * 0.0100, far=1.6)
    put(soup, 'satin_black', fk.turn([(0.0210, -0.002), (0.0205, 0.0100), (0.0170, 0.0165), (0.0090, 0.0190), (0.0, 0.0195)], c, n, 24, deg=50)[:3], 'wipers', both=False)


def plates(soup, L):
    K.plate(soup, (0.0, 0.4100, 2.2130), 1, -2.0)
    K.plate(soup, (0.0, 0.4725, -2.2345), -1, -1.5, bracket=0.018)


def gap_backs(soup, L):
    ring = lambda *names: (lambda q: np.vstack([q, q[1:4]]))(np.vstack([L[k][:-1] for k in names]))
    step, joint = sk.meet(L['step'], L['stern_joint'])                      # they end where they meet
    lines = [(SH, L[k]) for k in ('foot', 'boot_side', 'boot_low')] + [(SH, L['door'], (0.009, 0.009), 0.012), (SH, joint, (0.0, 0.009), 0.012), (SH, K.cut(step, hi=-1.632, axis=2), (0.009, 0.0), 0.012)]
    lines += [(SH, L['bonnet_side']), (SH, L['wing_gap'], (-0.012, 0.0)), (SH, K.cut(L['joint'], lo=0.224, axis=1), (0.004, 0.0)), (LO, L['bonnet_rear'])]
    lines += [(SH, ring('lamp_top', 'lamp_side', 'lamp_low', 'lamp_in'), (0.0, 0.0), 0.010), (SH, ring('tail_in', 'tail_out', 'tail_low'), (0.0, 0.0), 0.010)]
    K.gap_backs(soup, lines, stops=(ring('lamp_top', 'lamp_side', 'lamp_low', 'lamp_in'), ring('tail_in', 'tail_out', 'tail_low')), arches=(L['arch_f'], L['arch_r']))


PARTS = {f.__name__: f for f in (front_bumper, headlamp, tail_lamps, rear_bumper, boot, screens, side_glass, door, side_panel, repeater, badges, bonnet, mirrors, wipers, plates, gap_backs)}

"""
What sits in and on the Xiaomi SU7 Max's skin (su7_panels) from its nose to its rear window: headlamps, mouth with its painted
frames, corner intakes, the vent behind the front wheel, glass, roof, mirrors, wipers, sills. Places are read off the
photographs through their solved cameras (docs/ASSETS.md). Frame: that of su7_surface. The tail: su7_tail.

Every function takes (soup, L): the parts so far and the lines of su7_panels.lines().
"""
import math

import numpy as np

import fitkit as fk
import meshkit as mk
import panelkit as pk
import skinkit as K
import surfkit as sk
import su7_panels as P
import su7_surface as S
from panelkit import CUT, raw, unit
from skinkit import DOOR, GAP, HEM, HOLE, PANE, REST, box, put

B = S.BASE
A, G, Q = S.AT, S.LINE, S.PLACE
X, Y = sk.Flat('x'), sk.Flat('y')
ramp = sk.ramp
UP = np.array([0.0, 1.0, 0.0])


def ahead(xy, body=B):
    """places of the front view on the skin"""
    q = np.asarray(xy, float).reshape(-1, 2)
    return body.seen(q[:, 0], q[:, 1], 'z', 1, far=2.9)


def behind(xy, body=B):
    """places of the rear view on the skin"""
    q = np.asarray(xy, float).reshape(-1, 2)
    return body.seen(q[:, 0], q[:, 1], 'z', -1, far=2.9)


def aside(zy, body=B):
    """places of the side view on the skin"""
    q = np.asarray(zy, float).reshape(-1, 2)
    return body.seen(q[:, 0], q[:, 1], 'x', 1, far=1.4)


def flat_uv(n, at):
    return np.tile(at, (n, 1))


def patch_of(body, chart, line, depth, e=None, **k):
    """a small face on a sheet `depth` under the skin, in the closed line `line` of the skin"""
    deep = fk.sunk(body, depth)
    return pk.panel(deep, chart, fk.loop_of(pk.snap(deep, line), e or raw(0.0008, 0.0060)), **{**dict(h=0.05, tol=0.0005, bend=3.0, turn=26), **k})


# ---------------------------------------------------------------------------------------------------- headlamps

# what is seen through the cover, in the front view (x, y): read off one close photograph, laid onto the traced outline
INNER = [(0.8830, 0.6690), (0.8850, 0.6440), (0.8820, 0.6180), (0.8700, 0.5980), (0.8500, 0.5880), (0.8000, 0.5840), (0.7670, 0.5800), (0.7140, 0.5800), (0.6834, 0.5868), (0.6392, 0.6030), (0.5990, 0.6180), (0.5454, 0.6140),
         (0.5631, 0.6262), (0.6316, 0.6544), (0.6541, 0.6734), (0.6810, 0.6943), (0.7177, 0.7203), (0.7444, 0.7345), (0.7756, 0.7459), (0.8174, 0.7538), (0.8509, 0.7566), (0.8617, 0.7552), (0.8688, 0.7491), (0.8729, 0.7391), (0.8757, 0.7211), (0.8793, 0.6982)]
RIM_UP = [(0.8793, 0.6982), (0.8757, 0.7211), (0.8729, 0.7391), (0.8680, 0.7495), (0.8600, 0.7550), (0.8509, 0.7564), (0.8174, 0.7536), (0.7756, 0.7452), (0.7444, 0.7330), (0.7177, 0.7180), (0.6960, 0.6990)]
RIM_LOW = [(0.8845, 0.6640), (0.8855, 0.6440), (0.8820, 0.6180), (0.8700, 0.5985), (0.8500, 0.5885), (0.8000, 0.5840), (0.7670, 0.5802), (0.7140, 0.5808), (0.6834, 0.5868), (0.6392, 0.6030)]
BAR = [(0.8690, 0.6806), (0.8196, 0.6705), (0.7600, 0.6595), (0.6945, 0.6452), (0.6229, 0.6330), (0.5631, 0.6259), (0.5454, 0.6171), (0.5459, 0.6151), (0.5805, 0.6178), (0.6255, 0.6236), (0.6975, 0.6330), (0.7652, 0.6452), (0.8261, 0.6560), (0.8711, 0.6668)]
WEDGE_UP = [(0.7300, 0.7285), (0.7177, 0.7203), (0.6982, 0.7068), (0.6810, 0.6943), (0.6541, 0.6734), (0.6316, 0.6544), (0.6604, 0.6628), (0.6873, 0.6708), (0.7036, 0.6912), (0.7180, 0.7090)]
WEDGE_LOW = [(0.6999, 0.6107), (0.6614, 0.6073), (0.6383, 0.6030), (0.6663, 0.5925), (0.7008, 0.5840), (0.7174, 0.5822), (0.7437, 0.5815), (0.7668, 0.5820), (0.7413, 0.5880), (0.7256, 0.5955)]
SHELF = [(0.8860, 0.6950), (0.8660, 0.6920), (0.8450, 0.6780), (0.8690, 0.6806), (0.8711, 0.6668), (0.8560, 0.6630), (0.8855, 0.6640)]
EYES = [(0.7900, 0.7040), (0.8560, 0.7140), (0.7910, 0.6190), (0.8550, 0.6320)]
WHITE, SOFT, EYE = (0.25, 0.25), (0.75, 0.25), ((0.02, 0.52), (0.98, 0.98))   # where the headlight's picture is plain white, where half as bright; the projectors' part of it


def headlamp(soup, L):
    """
    A clear cover flush with the skin with a black rim; under it a satin surround, a bright line round a deep black field, in it
    two rows of two square projectors, between them a pale light guide that runs out into the inner tip, a pale wedge over it and one under it.
    """
    C = L['lamp']
    cover = pk.panel(B, B, fk.loop_of(fk.inset(B, C, 0.0024), PANE), h=0.05, tol=0.0003, bend=1.6, turn=20)
    put(soup, 'lamp_cover', fk.lifted(cover, B, -0.0022), 'lamp_cover')
    put(soup, 'lamp_frit', fk.band(B, B, fk.inset(B, C, 0.0005), fk.inset(B, C, 0.0125), -0.0052))
    line = lambda xy, step=0.006: ahead(sk.through(np.array(xy), step=step))
    ring = ahead(fk.dense(sk.rounded(INNER, 0.004, 3), 0.004))
    ring = ring[~np.isnan(ring).any(1)]
    # the surround, with the walls of the black field that go down from its inner edge
    tray = fk.sunk(B, 0.0120)
    e = raw(0.0010)
    p = pk.panel(tray, B, fk.loop_of(pk.snap(tray, fk.inset(B, C, 0.0060)), HOLE), [fk.loop_of(pk.snap(tray, ring), e)], h=0.05, tol=0.0005, bend=3.0, turn=26)
    put(soup, 'lamp_bronze', p)
    n = unit(B.normal(ahead([(0.72, 0.66)]))[0])
    w, far = pk.walls(p.rings[1], e, lambda q: q - n * 0.0480, rows=1)
    put(soup, 'lamp_black', w)
    put(soup, 'lamp_black', fk.facing(pk.polygon(far), n))
    a = fk.inset(B, C, 0.0060)
    wall = lambda q, d: q - B.normal(q) * d
    put(soup, 'lamp_black', K.into(pk.loft(np.array([wall(a, 0.0060), wall(a, 0.0130)]), True, deg=60), np.array([0.74, 0.66, 2.20])))
    for q in (RIM_UP, RIM_LOW):
        put(soup, 'lamp_chrome', fk.calm(fk.bead(tray, pk.snap(tray, line(q)), 0.0034, 0.0016, closed=False, sink=0.003), tray))
    # the light guide and the wedges: solid pieces that stand on the field's floor
    for q, depth, at in ((BAR, 0.0130, WHITE), (WEDGE_UP, 0.0150, SOFT), (WEDGE_LOW, 0.0150, SOFT)):
        q = ahead(fk.dense(sk.rounded(q, 0.0015, 2), 0.005))
        q = q[~np.isnan(q).any(1)]
        g = patch_of(B, B, q, depth, raw(0.0010, 0.0220))
        put(soup, 'headlight', g, uv=flat_uv(len(g.P), at))
    q = ahead(fk.dense(sk.rounded(SHELF, 0.0015, 2), 0.005))
    put(soup, 'lamp_black', patch_of(B, B, q[~np.isnan(q).any(1)], 0.0135, raw(0.0010, 0.0200)))
    # the projectors: square lenses in bright frames, standing towards the road
    t = unit(np.array([0.10, -0.02, 1.0]))
    for x, y in EYES:
        c = ahead([(x, y)])[0] - n * 0.0300
        e1 = unit(np.array([1.0, 0.10, 0]) - t * (t @ np.array([1.0, 0.10, 0])))
        e2 = np.cross(t, e1)
        place = lambda u, v, h: c + np.asarray(u, float)[..., None] * e1 + np.asarray(v, float)[..., None] * e2 + np.asarray(h, float)[..., None] * t
        o = lambda k, r: sk.rounded([(-k, -k), (k, -k), (k, k), (-k, k)], r, 3)
        put(soup, 'lamp_chrome', fk.prism(o(0.0135, 0.0040), -0.0220, 0.0050, place, 0.0012))
        m = fk.prism(o(0.0115, 0.0036), -0.004, 0.0115, place, 0.0030)
        d = m[0] - c
        (u0, v0), (u1, v1) = EYE
        put(soup, 'headlight', m, uv=np.stack([u0 + (u1 - u0) * np.clip(0.5 + d @ e1 / 0.0230, 0, 1), v0 + (v1 - v0) * np.clip(0.5 + d @ e2 / 0.0230, 0, 1)], 1))


# ---------------------------------------------------------------------------------------------------- mouth, painted frames, splitter

# the painted frame, a C open towards the middle: outer edge from its upper end outwards and down, the raised corner, then its inner edge back up (x, y)
FRAME = [(0.3530, 0.4160), (0.3620, 0.4240), (0.3800, 0.4300), (0.4170, 0.4340), (0.4570, 0.4320), (0.4940, 0.4180), (0.5230, 0.3930), (0.5580, 0.3510), (0.5860, 0.3020), (0.6000, 0.2780), (0.5920, 0.2660), (0.5630, 0.2620),
         (0.4750, 0.2610), (0.3700, 0.2620), (0.3170, 0.2640), (0.3080, 0.2740), (0.3130, 0.3180), (0.3230, 0.3290), (0.3450, 0.3290), (0.3680, 0.3180), (0.3860, 0.3000), (0.4000, 0.2890), (0.4790, 0.2840), (0.5660, 0.2840),
         (0.5790, 0.2960), (0.5620, 0.3240), (0.5300, 0.3660), (0.5020, 0.3920), (0.4710, 0.4080), (0.4380, 0.4140), (0.4040, 0.4120), (0.3850, 0.4070), (0.3640, 0.4040)]
HOLLOW = FRAME[19:] + [(0.3300, 0.4040), (0.3180, 0.3300), (0.3450, 0.3290)]      # what the frame and its open side enclose
OPEN = [(0.0, 0.4070), (0.2900, 0.4060), (0.3270, 0.4020), (0.3300, 0.3900), (0.3060, 0.2700), (0.2960, 0.2620), (0.2500, 0.2600), (0.0, 0.2580)]      # the middle opening's right half: upper edge out, side, lower edge back


def mouth(soup, L):
    """the glossy black band in the nose: the painted frames on it, the middle opening with its slats, tray and sensors"""
    flush = fk.sunk(S.NOSE, 0.0045)
    lay = lambda xy, step=0.008: flush.seen(*np.array(sk.resample(np.asarray(xy, float), step)).T, 'z', 1, far=2.9)
    up = pk.snap(flush, mk.fair(np.vstack([L['mouth'] + [0, 0.0020, 0]]), 0.03))
    up[0, 0] = 0.0
    top = lay(OPEN[:3])
    side_ = lay(OPEN[2:7])
    low = lay([(0.2500, 0.2480), (0.3200, 0.2470), (0.4800, 0.2450), (0.6000, 0.2440), (0.6700, 0.2500), (0.7150, 0.2660), (0.7100, 0.2760), (0.6820, 0.3000)])
    top[0, 0] = 0.0
    e = raw(0.0025, 0.0220)
    q = np.array(FRAME)
    hollow = lay(np.vstack([HOLLOW, HOLLOW[:1]]), 0.006)[:-1]
    edge = raw(0.0)
    loop = mk.ring((mk.middle(up[0], top[0], flush, 1), CUT), (up, edge), (low, edge), (side_, e), (top, e), near=0.004)
    put(soup, 'gloss_black', pk.panel(flush, S.NOSE, loop, [fk.loop_of(hollow, e)]), 'front')
    # the painted frame, a little proud of the band
    proud = fk.sunk(S.NOSE, -0.0015)
    o = proud.seen(*fk.dense(sk.rounded(q, 0.0040, 3), 0.006).T, 'z', 1, far=2.9)
    p = pk.panel(proud, S.NOSE, fk.loop_of(o, raw(0.0040, 0.0160)), h=0.05)
    K.skinned(soup, p, 'frames')
    # in the frame: a dark plate over a slot
    n = np.array([0.10, 0.0, 1.0])
    back = lambda d: (lambda q: q - n * d)
    h = pk.snap(flush, hollow) - n * 0.010
    c = h.mean(0)
    deep = c + (h - c) * 0.96 - n * 0.075
    put(soup, 'satin_black', K.into(pk.loft(np.array([h, deep]), True, deg=50), c), 'front')
    put(soup, 'u_seal', fk.facing(pk.polygon(deep), n), 'front')
    plate = np.array([(0.3240, 0.3420), (0.3330, 0.4060), (0.4040, 0.4130), (0.4710, 0.4080), (0.5020, 0.3920), (0.5380, 0.3560), (0.5480, 0.3420), (0.4500, 0.3360)])
    o = flush.seen(*fk.dense(sk.rounded(plate, 0.003, 2), 0.01).T, 'z', 1, far=2.9) - n * 0.0160
    put(soup, 'c_plastic', fk.facing(pk.slab(o, -n * 0.0120, 0.0020), n), 'front')
    # the middle opening
    r = lay(OPEN, 0.012)
    r[0, 0] = r[-1, 0] = 0.0
    r = r - [0, 0, 0.0180]
    mid = np.array([0.0, 0.33, 2.44])
    f = r * [0.98, 1, 1] - [0, 0, 0.1300]
    put(soup, 'satin_black', K.into(pk.loft(np.array([r, f]), False, deg=50), mid), 'front')
    put(soup, 'u_seal', fk.facing(pk.polygon(np.vstack([f, [[0, 0.33, f[0, 2]]]])), (0, 0, 1)), 'front')
    edge = lambda y: float(np.interp(y, [0.262, 0.270, 0.390, 0.402], [0.296, 0.306, 0.329, 0.327]))
    for k, y in enumerate((0.3760, 0.3420, 0.3080)):
        x = np.linspace(0, edge(y) - 0.002, 12)
        g = flush.seen(x, np.full(12, y), 'z', 1, far=2.9) - [0, 0, 0.0220]
        g[0, 0] = 0.0
        rows = np.array([[p + [0, -0.0030, -0.0600], p + [0, 0.0010, -0.0040], p + [0, 0.0000, 0.0], p + [0, -0.0070, 0.0010], p + [0, -0.0105, -0.0030], p + [0, -0.0140, -0.0600]] for p in g])
        put(soup, 'satin_black', K.out_of(pk.loft(rows, False, deg=40)), 'front')
    for x in (0.0750, 0.1500, 0.2250, 0.2950):
        box(soup, 'satin_black', (x, 0.3400, float(flush.seen(np.array([x]), np.array([0.34]), 'z', 1, far=2.9)[0, 2]) - 0.0560), (0.0050, 0.1300, 0.0500), 0.0015, group='front', both=True)
    # the grey tray that slopes down to the splitter
    x = np.linspace(0, 0.3050, 12)
    a = flush.seen(x, np.full(12, 0.2600), 'z', 1, far=2.9)
    a[0, 0] = 0.0
    put(soup, 'c_plastic', fk.facing(pk.loft(np.array([a + [0, 0.0400, -0.1100], a + [0, 0.0060, -0.0100], a + [0, -0.0010, 0.0030], a + [0, -0.0120, 0.0040]]), False, deg=50), (0, 1, 0.6)), 'front')
    # the camera in the middle of the upper bar, the sensors beside it
    for x, y, r in ((0.0, 0.4270, 0.0085), (0.3080, 0.4260, 0.0100), (0.6550, 0.3980, None)):
        if r is None:
            continue
        c = flush.seen(np.array([x]), np.array([y]), 'z', 1, far=2.9)[0]
        t = unit(flush.normal(c[None])[0])
        put(soup, 'satin_black', fk.turn([(r * 1.35, -0.003), (r * 1.35, 0.0010), (r * 1.1, 0.0024), (r, 0.0024), (r * 0.9, 0.0012), (0, 0.0012)], c, t, 26, deg=40)[:3], 'front', both=x > 0)
    c = B.seen(np.array([0.0]), np.array([0.5150]), 'z', 1, far=2.9)[0]
    K.plate(soup, (0.0, 0.5150, c[2] + 0.0200), 1, -10.0, bracket=0.012)


def nose_marks(soup, L):
    """the parking sensors in the nose, the towing eye's cover, the badge"""
    for x, y in ((0.7450, 0.4460),):
        q, *_ = fk.disc(B, ahead([(x, y)])[0], 0.0090, 26)
        part, uv = fk.shade_ring(B, q, w=0.0050, lift=0.0007, step=0.004, k=0.8)
        put(soup, 'paint', part, 'nose', uv=uv)
    c = B.seen(np.array([0.0]), np.array([0.6420]), 'z', 1, far=2.9)[0]
    place = K.frame_at(B, c)
    s = lambda k: sk.rounded([(-0.0290 * k, -0.0185 * k), (0.0290 * k, -0.0185 * k), (0.0290 * k, 0.0185 * k), (-0.0290 * k, 0.0185 * k)], 0.0140 * k, 6)
    put(soup, 'badge', fk.prism(s(1.0), -0.004, 0.0024, place, 0.0010), 'badge', both=False)
    for q in MARK:
        band = np.array(q) * 0.001
        t = unit(np.gradient(sk.resample(band, 0.002), axis=0))
        b = sk.resample(band, 0.002)
        m = np.stack([-t[:, 1], t[:, 0]], 1) * 0.0016
        put(soup, 'satin_black', fk.prism(np.vstack([b + m, (b - m)[::-1]]), 0.0020, 0.0030, place, 0.0), 'badge', both=False)


MARK = [[(-14, -7), (-14, 7)], [(-7, -7), (-7, 7), (4, 7), (7, 4), (7, -7)], [(0, -7), (0, 1)], [(14, -7), (14, 7)]]        # (mm on the badge)


def outwards(path):
    """level, square to a line that runs from the car's middle round its corner; at the middle straight along the car"""
    t = unit(np.gradient(path, axis=0) * [1, 0, 1])
    n = np.stack([-t[:, 2], 0 * t[:, 0], t[:, 0]], 1) * np.sign(path[0, 2])
    n[0] = [0, 0, np.sign(path[0, 2])]
    return n


def splitter(soup, L):
    """the glossy lip under the band, round the corner to the wheel"""
    q = L['chin'][K.nearest(L['chin'], (0.7200, None, None)):]
    x = np.linspace(0, 0.6600, 24)
    a = S.NOSE.seen(x, np.interp(x, (0, 0.45, 0.66), (0.2520, 0.2500, 0.2640)), 'z', 1, far=2.9)
    a[0, 0] = 0.0
    path = mk.fair(np.vstack([a, q - [0, 0.0030, 0]]), 0.08, step=0.020)
    path[0, 0] = 0.0
    n = outwards(path)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    low = np.interp(s, (0, 0.55, 0.80, s[-1]), (0.2170, 0.2130, 0.2050, 0.1980))
    out = np.interp(s, (0, 0.60, 0.80, s[-1]), (0.0140, 0.0120, 0.0040, 0.0010))
    rows = []
    for p, m, y, d in zip(path, n, low, out):
        h = p[1] - y
        f = lambda e, v: p + m * e + UP * v
        rows.append([f(-0.0300, 0.004), f(-0.0040, 0.0010), f(d * 0.7, -0.0004), f(d, -0.0040), f(d + 0.0010, -0.35 * h), f(d - 0.0010, -h + 0.0080), f(d - 0.0060, -h), f(-0.0600, -h - 0.0020), f(-0.1500, -h + 0.0040)])
    put(soup, 'gloss_black', K.out_of(pk.loft(np.array(rows), False, deg=42)), 'front')


def intake(soup, L):
    """the upright openings beside the lamps: a glossy funnel, a grained plate across it that leaves a slot on the inner side"""
    o = sk.resample(np.vstack([L['intake'], L['intake'][:1]]), 0.010)[:-1]
    o = o - B.normal(o) * 0.0200
    c = o.mean(0)
    far = c + (o - c) * 0.84 + [-0.020, 0.0, -0.090]
    put(soup, 'gloss_black', K.into(pk.loft(np.array([o, far]), True, deg=50), c), 'front')
    put(soup, 'u_seal', fk.facing(pk.polygon(far), (0.3, 0, 1)), 'front')
    # the plate: from the outer edge, where it is flush, inwards and back
    y = np.linspace(0.3350, 0.5050, 12)
    e = L['intake']
    edge = lambda v, k: np.array([(lambda r: r[np.argmax(r[:, 0]) if k > 0 else np.argmin(r[:, 0])])(e[np.abs(e[:, 1] - u) < 0.012]) for u in v])
    a, b = edge(y, 1), edge(y, -1)
    b = a + (b - a) * 0.62
    rows = np.array([a - [0.004, 0, 0.012], a + (b - a) * 0.5 - [0.004, 0, 0.022], b - [0.0, 0, 0.040], b - [0.004, 0, 0.090]])
    put(soup, 'satin_black', fk.facing(pk.loft(rows, False, deg=50), (0.5, 0, 1)), 'front')


def vent(soup, L):
    """the outlet behind the front wheel: dark, a glossy blade along it that points forward"""
    o = sk.resample(np.vstack([L['vent'], L['vent'][:1]]), 0.008)[:-1]
    o = o - B.normal(o) * 0.0200
    c = o.mean(0)
    far = c + (o - c) * 0.92 + [-0.035, 0.0, 0.010]
    put(soup, 'gloss_black', K.into(pk.loft(np.array([o, far]), True, deg=50), c), 'front')
    put(soup, 'u_seal', fk.facing(pk.polygon(far), (1, 0, 0)), 'front')
    for y0, y1 in ((0.7120, 0.7160), (0.6780, 0.6840)):
        q = aside([(1.1450, y0), (1.1000, y0 + 0.001), (1.0200, y0), (0.9300, y1 - 0.002), (0.8970, y1 - 0.003)]) - [0.0060, 0, 0]
        q = sk.through(q, n=16)
        w = np.interp(np.linspace(0, 1, 16), (0, 0.2, 0.8, 1), (0.0040, 0.0100, 0.0120, 0.0100))[:, None]
        rows = np.array([q + UP * 0.0 - [0.0300, 0, 0], q + UP * w * 0.5 + [-0.004, 0, 0], q + UP * w * 0.30, q - UP * w * 0.30, q - UP * w * 0.5 + [-0.004, 0, 0], q - UP * w * 0.2 - [0.0300, 0, 0]])
        put(soup, 'satin_black', K.out_of(pk.loft(rows, True, deg=50)), 'front')


# ---------------------------------------------------------------------------------------------------- glass, roof

def glass_edge(L):
    """the windscreen's lower edge: 4.5 cm behind the bonnet's, middle → corner"""
    q = L['cowl'][L['cowl'][:, 0] < 0.7300]
    z = q[:, 2] - np.interp(q[:, 0], (0, 0.55, 0.73), (0.0450, 0.0470, 0.0420))
    p = B.seen(q[:, 0], z, 'y', 1, far=1.6)
    p[0, 0] = 0.0
    return mk.fair(p, 0.05)


def along(L, z0, z1):
    """the rail's inner edge between two places along the car, front → rear"""
    r = L['rail']
    return r[(r[:, 2] < z0) & (r[:, 2] > z1)]


def screens(soup, L):
    """windscreen, roof and rear window between the rails, the lidar's housing, the cowl, the camera under the rear window's upper edge"""
    top, end, low = L['screen_top'], L['roof_end'], L['glass_low']
    foot = glass_edge(L)
    H = fk.closed(mk.ring((mk.middle(top[0], foot[0], B, 'y'), None), (foot, REST), (along(L, 0.960, top[-1, 2]), REST), (top, REST)))
    half = lambda ring_: ring_[ring_[:, 0] > 1e-5]

    def whole(*lines):
        """the closed line of a pane that reaches over the middle"""
        q = fk.closed(mk.ring(*lines))
        i = np.flatnonzero(q[:, 0] < 1e-4)
        k = i[np.argmax(np.diff(np.r_[i, i[0] + len(q)]))]                  # the first place after the middle's run
        q = np.roll(q, -k, 0)
        q = q[:np.flatnonzero(q[1:, 0] < 1e-4)[0] + 2]
        q[0, 0] = q[-1, 0] = 0.0
        return fk.full(q)
    border = lambda Q: 0.0220 + 0.0260 * ramp(1.24, 1.32, Q[:, 1]) + 0.0500 * ramp(0.150, 0.110, np.abs(Q[:, 0])) * ramp(1.20, 1.30, Q[:, 1]) + 0.0420 * ramp(1.020, 0.985, Q[:, 1])
    K.pane(soup, B, Y, whole((mk.middle(top[0], foot[0], B, 'y'), None), (foot, REST), (along(L, 0.960, top[-1, 2]), REST), (top, REST)), border, top=1.150, moulding=0.0080)
    border = lambda Q: 0.0300 + 0.0200 * ramp(1.24, 1.30, Q[:, 1]) + 0.0250 * ramp(1.130, 1.090, Q[:, 1])
    K.pane(soup, B, Y, whole((mk.middle(end[0], low[0], B, 'y'), None), (low, REST), (along(L, end[-1, 2], -2.2)[::-1], REST), (end, REST)), border, top=1.080, moulding=0.0080)
    # the roof: one dark pane; it goes on at both ends without a step
    g = pk.Edge(0.0008, 0.0060, 0.0040) if False else GAP
    loop = mk.ring((mk.middle(end[0], top[0], B, 'y'), CUT), (top, g), (along(L, top[-1, 2], end[-1, 2]), REST), (end, g))
    put(soup, 'gloss_black', fk.lifted(pk.panel(B, Y, loop, h=0.10, tol=0.0005, bend=2.0, turn=24), B, -0.0012), 'roof')
    # the strip of rubber that runs along the rail beside the roof
    r = along(L, top[-1, 2] + 0.02, end[-1, 2] - 0.02)
    put(soup, 'rubber_seal', fk.calm(fk.bead(B, sk.resample(r, 0.03) - [0.0030, 0.0010, 0], 0.0070, 0.0010, closed=False, sink=0.004), B), 'seals')
    # the lidar over the windscreen: a flat glossy housing with a dark window ahead, running out rearwards
    z = np.array([0.3900, 0.3860, 0.3760, 0.3600, 0.3300, 0.2700, 0.2000, 0.1300, 0.0700, 0.0300])
    w = np.interp(z, (0.03, 0.10, 0.25, 0.34, 0.375, 0.39), (0.0650, 0.0980, 0.1420, 0.1550, 0.1500, 0.1400))
    h = np.interp(z, (0.03, 0.07, 0.13, 0.20, 0.27, 0.33, 0.36, 0.376, 0.386, 0.39), (0.0, 0.0080, 0.0230, 0.0360, 0.0430, 0.0450, 0.0420, 0.0330, 0.0150, 0.0))
    a = np.linspace(0, math.pi / 2, 12)
    rows = []
    for zz, ww, hh in zip(z, w, h):
        u, v = np.sin(a) ** 0.62, np.cos(a) ** 0.42                         # nearly flat on top, steep at the sides
        x = ww * u
        base = B.seen(x, np.full(12, zz), 'y', 1, far=1.8)[:, 1]
        rows.append(np.stack([x, base - 0.0020 + hh * v, np.full(12, zz) + 0.0 * u], 1))
    put(soup, 'gloss_black', K.out_of(pk.loft(np.array(rows), False, deg=50)), 'roof')
    x = np.linspace(0, 0.1080, 7)
    y0 = B.seen(x, np.full(7, 0.3800), 'y', 1, far=1.8)[:, 1]
    put(soup, 'c_screen', fk.facing(pk.loft(np.array([np.stack([x, y0 + 0.0310, 0 * x + 0.3795], 1), np.stack([x, y0 + 0.0100, 0 * x + 0.3895], 1)]), False, deg=50), (0, 0.3, 1)), 'roof')
    # the rear camera on the glass' upper edge
    c = B.seen(np.array([0.0]), np.array([-1.4300]), 'y', 1, far=1.8)[0]
    n = unit(B.normal(c[None])[0])
    put(soup, 'satin_black', fk.turn([(0.0240, -0.002), (0.0230, 0.0070), (0.0170, 0.0130), (0.0110, 0.0140), (0.0, 0.0125)], c, unit(n + [0, 0, -0.5]), 26, deg=45)[:3], 'roof', both=False)
    # the box of the cameras behind the windscreen
    box(soup, 'satin_black', (0.0, 1.2960, 0.3550), (0.180, 0.030, 0.120), 0.010, group='cabin')
    # the cowl: dull black from under the bonnet's edge to the glass
    a = sk.resample(L['cowl'][L['cowl'][:, 0] < 0.735], 0.02)
    b = B.seen(a[:, 0], a[:, 2] - 0.0450, 'y', 1, far=1.6)
    a[0, 0] = b[0, 0] = 0.0
    rows = [a + [0, -0.0350, 0.0080], a + [0, -0.0110, 0.0030], a + (b - a) * 0.45 + [0, -0.0105, 0], b + [0, -0.0050, 0.0040], b + [0, -0.0080, -0.0080]]
    put(soup, 'satin_black', fk.facing(pk.loft(np.array(rows), False, deg=50), (0, 1, 0.3)), 'seals')


POSTS = {k: np.array(Q[k], float) for k in ('pane_f', 'pane_r', 'pane_q')}


def side_glass(soup, L):
    """the doors' windows and the fixed pane behind them in one black surround, a glossy cover over the pillar between the doors"""
    C = fk.closed([(L['belt'], None), (L['win_top'], None)])
    inn = fk.sunk(B, 0.0060)
    at = lambda k, y: np.interp(y, POSTS[k][::-1, 1], POSTS[k][::-1, 2])
    y = lambda q: q[:, 1]
    c = fk.inset(B, C, lambda q: 0.0125 + 0.0350 * ramp(-1.330, -1.440, q[:, 2]))
    piece = lambda q, mat, group: put(soup, mat, pk.panel(inn, X, fk.loop_of(pk.snap(inn, order(q)), PANE), h=0.12, tol=0.0004, bend=2.0, turn=22, lmax=0.07), group)
    piece(c[(c[:, 2] > at('pane_f', y(c)) - 0.018) & (c[:, 2] < 0.6500 + 0.3 * (1.06 - y(c)))], 'glass', 'glass')
    piece(c[(c[:, 2] < at('pane_r', y(c)) + 0.018) & (c[:, 2] > at('pane_q', y(c)))], 'glass', 'glass')
    piece(c[c[:, 2] < at('pane_q', y(c))], 'glass', 'glass')
    # the black surround; its front corner is closed
    put(soup, 'frame_black', fk.band(B, X, fk.inset(B, C, 0.0004), fk.inset(B, C, lambda q: 0.0150 + 0.0350 * ramp(-1.330, -1.440, q[:, 2])), -0.0015), 'seals')
    d = fk.inset(B, C, 0.0110)
    q = d[d[:, 2] > 0.6350 + 0.3 * (1.06 - y(d))]
    near = fk.sunk(B, 0.0035)
    put(soup, 'gloss_black', pk.panel(near, X, fk.loop_of(pk.snap(near, order(q)), PANE), h=0.12, tol=0.0005, bend=3.0, turn=26), 'seals')
    # the pillar's cover
    q = d[(d[:, 2] < at('pane_f', y(d))) & (d[:, 2] > at('pane_r', y(d)))]
    put(soup, 'gloss_black', pk.panel(near, X, fk.loop_of(pk.snap(near, order(q)), PANE), h=0.12, tol=0.0005, bend=3.0, turn=26), 'seals')
    # the post before the fixed pane
    v = np.linspace(1.0350, 1.2560, 14)
    q = np.stack([np.interp(v, POSTS['pane_q'][::-1, 1], POSTS['pane_q'][::-1, 0]), v, at('pane_q', v)], 1)
    q = pk.snap(B, q, n=6)
    put(soup, 'frame_black', fk.calm(fk.bead(B, q, 0.0240, 0.0004, closed=False, sink=0.008), B), 'seals')


def order(q):
    """the points of a cut outline in their own order round their middle (the window's pieces are nearly convex)"""
    c = q[:, 1:].mean(0)
    a = np.arctan2(q[:, 1] - c[0], q[:, 2] - c[1])
    q = q[np.argsort(a)]
    return sk.resample(np.vstack([q, q[:1]]), 0.006)[:-1]


# ---------------------------------------------------------------------------------------------------- mirrors, wipers, sills

HEAD, LONG, DEEP = np.array([0.9660, 1.0400, 0.5650]), unit(np.array([0.970, 0.0, -0.235])), unit(np.array([0.235, 0.0, 0.970]))      # the mirror's middle, its axis outwards, its axis forward


def head_ring(v, n=44):
    """a level cut through the mirror's housing at v (−1 below … 1 above): flat behind, round ahead"""
    k = (1 - abs(v) ** 2.7) ** (1 / 2.4)
    a = np.arange(n) * 2 * math.pi / n
    c, s = np.cos(a), np.sin(a)
    u = np.sign(c) * np.abs(c) ** 0.80 * 0.1060 * k * (1.0 - 0.10 * v * (v > 0))
    f = np.where(s > 0, np.abs(s) ** 0.90 * 0.0760 * k, -np.abs(s) ** 0.60 * 0.0600 * (0.30 + 0.70 * k))
    return HEAD + np.outer(u + 0.004 * v, LONG) + np.outer(f, DEEP) + np.outer(0.0680 * v + 0.006 * (c > 0) * c, UP)


def mirrors(soup, L):
    """a body-colour head cut by a glossy black line, its glass set into the flat rear side, on a black foot that stands on the door"""
    cut = (-0.4300, -0.3000)                                               # the black line, in the head's own height
    v = lambda a, b, n: a + (b - a) * np.linspace(0, 1, n)
    top = np.sin(v(math.asin(cut[1]), math.pi / 2, 14))
    low = np.sin(v(-math.pi / 2, math.asin(cut[0]), 9))
    skin = lambda h, close: np.array([head_ring(np.clip(t, -0.9995, 0.9995)) for t in h])
    mid = HEAD
    for h, mat in ((top, 'paint'), (low, 'paint'), (np.linspace(*cut, 4), 'gloss_black')):
        r = skin(h, False)
        if mat != 'paint':
            r[1:-1] = mid + (r[1:-1] - mid) * [0.985, 1, 0.985]
        put(soup, mat, facing_out(pk.loft(r, True, deg=50), mid), 'mirror')
    for t in (0.9995, -0.9995):
        r = head_ring(t)
        put(soup, 'paint', facing_out(pk.polygon(r), mid), 'mirror')
    # the rim and the glass on the flat side behind
    a = np.arange(40) * 2 * math.pi / 40
    sq = lambda q, p: np.sign(q) * np.abs(q) ** p
    o = lambda w, h, d: HEAD + np.outer(sq(np.cos(a), 0.62) * w, LONG) + np.outer(sq(np.sin(a), 0.70) * h, UP) - DEEP * d
    put(soup, 'gloss_black', fk.facing(pk.loft(np.array([o(0.0960, 0.0580, 0.0480), o(0.0950, 0.0570, 0.0630), o(0.0890, 0.0520, 0.0640), o(0.0870, 0.0500, 0.0600)]), True, deg=50), -DEEP), 'mirror')
    put(soup, 'mirror_chrome', fk.facing(pk.polygon(o(0.0880, 0.0510, 0.0610)), -DEEP), 'mirror')
    # the foot: from under the head down to the door's skin
    f = [(0.9560, 0.9900, 0.5620, 0.0490, 0.0170), (0.9480, 0.9580, 0.5660, 0.0470, 0.0160), (0.9330, 0.9270, 0.5710, 0.0470, 0.0170), (0.9130, 0.9000, 0.5760, 0.0490, 0.0200), (0.8850, 0.8800, 0.5800, 0.0520, 0.0240)]
    p = np.array(f)
    t = np.linspace(0, 1, 14)
    at = np.stack([sk.Curve(*zip(np.linspace(0, 1, 5), p[:, k]))(t) for k in range(5)], 1)
    T = unit(np.gradient(at[:, :3], axis=0))
    e = unit(np.array([0, 0, 1.0]) - T * T[:, 2:])
    u = np.cross(T, e)
    b = np.arange(20) * 2 * math.pi / 20
    rows = np.array([q[:3] + np.outer(sq(np.cos(b), 0.7) * q[3], i) + np.outer(sq(np.sin(b), 0.7) * q[4], j) for q, i, j in zip(at, e, u)])
    put(soup, 'gloss_black', K.out_of(pk.loft(rows, True, deg=50)), 'mirror')
    # the camera in the foot
    put(soup, 'c_screen', fk.turn([(0.0125, -0.004), (0.0120, 0.0040), (0.0080, 0.0068), (0, 0.0076)], np.array([0.9480, 0.9260, 0.5640]), unit(np.array([0.82, -0.50, -0.20])), 22, deg=50)[:3], 'mirror')


def facing_out(part, c):
    """a part whose triangles and normals look away from the place c"""
    P_, N, T = part[:3]
    fn = np.cross(P_[T[:, 1]] - P_[T[:, 0]], P_[T[:, 2]] - P_[T[:, 0]])
    return (P_, -N, T[:, ::-1]) if (fn * (P_[T].mean(1) - c)).sum() < 0 else (P_, N, T)


def wipers(soup, L):
    """two in tandem along the glass' lower edge, the arms' roots under the bonnet's edge"""
    foot = glass_edge(L)
    low = lambda x: float(np.interp(abs(x), foot[:, 0], foot[:, 1]))
    for px, xa, xb in ((0.5600, 0.6200, -0.0300), (-0.0600, -0.1000, -0.6100)):
        z = float(np.interp(abs(px), foot[:, 0], foot[:, 2]))
        K.wiper(soup, B, 'z', 1, (xa, low(xa) + 0.0200), (xb, low(xb) + 0.0300), (px, low(px) - 0.0040, z + 0.0200), far=2.0)


def sills(soup, L):
    """the black sill: a recess under the paint's edge, a glossy blade below it that rises towards the rear wheel"""
    q = sk.resample(L['sill'], 0.040)
    z = q[:, 2]
    k = ramp(-0.55, -1.02, z)[:, None]                                      # the blade's rise before the rear wheel
    at = lambda x, y: q * [1, 0, 1] + np.concatenate([np.full_like(k, 0) + x, np.full_like(k, 0) + y, 0 * k], 1)
    base = q[:, 1:2]
    rows = [at(-0.0060, base + 0.0040), at(-0.0140, base - 0.0060), at(-0.0300, base - 0.0220 + 0.010 * k), at(-0.0280, 0.2180 + 0.030 * k)]
    put(soup, 'satin_black', fk.facing(pk.loft(np.array(rows), False, deg=50), (1, 0, 0)), 'flank')
    rows = [at(-0.0300, 0.2180 + 0.030 * k), at(-0.0060, 0.2130 + 0.030 * k), at(-0.0010, 0.2090 + 0.030 * k), at(-0.0020, 0.1960 + 0.018 * k), at(-0.0120, 0.1720), at(-0.0300, 0.1500)]
    put(soup, 'gloss_black', fk.facing(pk.loft(np.array(rows), False, deg=35), (1, 0, 0)), 'flank')
    rows = [at(-0.0300, 0.1500), at(-0.1500, 0.1420)]
    put(soup, 'satin_black', fk.facing(pk.loft(np.array(rows), False, deg=35), (0, -1, 0)), 'flank')


def gap_backs(soup, L):
    """a floor in every shut line of the paint"""
    lamp = np.vstack([L['lamp'], L['lamp'][:1]])
    tail = np.vstack([L['lamp_up'], L['lamp_low'][::-1]])
    fine = (0.0, 0.0)
    lines = [(B, L[k]) for k in ('hood', 'bridge', 'cheek', 'foot', 'door_f', 'door_m', 'haunch', 'boot_low')] + [(B, L[k], fine, 0.012) for k in ('door_r', 'flap', 'boot_side')]
    K.gap_backs(soup, lines, stops=(lamp, tail), arches=(L['arch_f'], L['arch_r']))


PARTS = {f.__name__: f for f in (nose_marks, headlamp, mouth, splitter, intake, vent, screens, side_glass, mirrors, wipers, sills, gap_backs)}

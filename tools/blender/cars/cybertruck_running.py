"""
The remodelled Cybertruck's wheels (a flat black casting: seven lobes round the hub, each split into a fork), the all-terrain tyres
with their shoulder blocks and the angular pattern on the sidewall, brakes, the angular wheel houses, the flat battery floor.
Read off the photographs (docs/ASSETS.md).
"""
import math

import numpy as np

import car_common as CC
import cybertruck_panels as P
import cybertruck_surface as S
import fitkit as fk
import hayate_kit as HK
import panelkit as pk
import skinkit as K
import surfkit as sk
from panelkit import unit

R_OUT, WHEEL_Y = S.R_TYRE, 0.4234
TYRE = (0.2663, 0.2850, 0.2286)                                            # bead, width, rim: LT285/65 R20 on 9 inches
WHEELS = {'fl': (0.8773, 1.8175), 'fr': (-0.8773, 1.8175), 'rl': (0.8773, -1.8175), 'rr': (-0.8773, -1.8175)}
FACE = sk.Curve((0.0, 0.0860), (0.0800, 0.0860), (0.1300, 0.0880), (0.1900, 0.0950), (0.2500, 0.1030))        # how far out the casting's face lies
LOBES, AXIS = 7, 0.0
STEP = 360 / LOBES


def looks(rim, mats):
    rim.swatch('rim', '#191a1c', 0.42, 0.35)
    rim.swatch('rim_deep', '#0a0a0b', 0.60, 0.20)
    rim.swatch('rim_nut', '#8f9194', 0.32, 0.85)
    rim.swatch('hub_end', '#8a6a3e', 0.40, 0.75)
    rim.swatch('cal_dark', '#2b2d30', 0.50, 0.40)
    m = HK.Mesh('t')
    info = CC.tyre(m, R_OUT, *TYRE, grooves=4, seg=8)
    m.bm.free()
    mats['tire'] = CC.tyre_material(info, 'NOCTURNE', 'LT285/65R20 123H')


def spot(r, a, d=0.0):
    t = math.radians(a)
    return np.array([float(FACE(r)) - d, r * math.cos(t), r * math.sin(t)])


def bar(p, q, front, back, deep, n=4):
    """one prong of a fork from p to q (each (r, angle)): a flat face with a broad bevel on both sides, open behind"""
    A, B = spot(*p), spot(*q)
    rows = []
    for t in np.linspace(0, 1, n):
        m = A + (B - A) * t
        m[0] = float(FACE(math.hypot(m[1], m[2])))
        d = unit((B - A) * [0, 1, 1])
        s = np.array([0.0, -d[2], d[1]])
        f, b, h = (v[0] + (v[1] - v[0]) * t for v in (front, back, deep))
        rows.append([m - s * b - [h, 0, 0], m - s * (b - 0.0010) - [0.0090, 0, 0], m - s * f, m + s * f, m + s * (b - 0.0010) - [0.0090, 0, 0], m + s * b - [h, 0, 0]])
    return fk.facing(pk.loft(np.array(rows), False, deg=20), (1, 0, 0))


def rim_part():
    X, parts = (1, 0, 0), []
    add = lambda mat, part: parts.append((mat, part[:3], None))
    # the plate round the hub: a broad trunk on every lobe, up to where it splits, a notch between two lobes
    plan, bevel, foot = [], [], []
    for k in range(LOBES):
        a = AXIS + STEP * k
        for r, da in ((0.0960, -0.5 * STEP), (0.1180, -13.0), (0.1650, -7.2), (0.1650, 7.2), (0.1180, 13.0)):
            plan.append(spot(r - 0.0060, a + da * 0.97, 0.0004))
            bevel.append(spot(r, a + da, 0.0080))
            foot.append(spot(r + 0.0010, a + da, 0.0400))
    hole = [spot(0.0400, 360 * i / 35 + AXIS - 0.5 * STEP, 0.0004) for i in range(35)]
    close = lambda q: np.array([*q, q[0]])
    add('rim', fk.facing(pk.loft(np.array([close(hole), close(plan)]), False, deg=15), X))
    add('rim', fk.facing(pk.loft(np.array([close(plan), close(bevel)]), False, deg=15), X))
    add('rim', K.out_of(pk.loft(np.array([close(bevel), close(foot)]), False, deg=15)))
    f0 = float(FACE(0))
    add('rim_deep', K.into(fk.turn([(0.0400, f0), (0.0385, f0 - 0.0030), (0.0380, f0 - 0.0450)], (0, 0, 0), X, 28, deg=30), (f0, 0, 0)))
    add('hub_end', fk.turn([(0.0375, f0 - 0.0420), (0.0290, f0 - 0.0400), (0.0285, f0 - 0.0260), (0.0265, f0 - 0.0235), (0.0190, f0 - 0.0235), (0.0180, f0 - 0.0300), (0.0, f0 - 0.0300)], (0, 0, 0), X, 24, deg=30))
    for k in range(LOBES):
        a = AXIS + STEP * k
        for s in (-1, 1):
            add('rim', bar((0.1150, a + 6.1 * s), (0.2520, a + 12.6 * s), (0.0140, 0.0135), (0.0205, 0.0195), (0.040, 0.046)))
        # the pocket's floor between the prongs, set back
        q = np.array([spot(0.1620, a - 7, 0.0080), spot(0.1620, a + 7, 0.0080), spot(0.2000, a + 6, 0.0280), spot(0.2000, a - 6, 0.0280)])
        add('rim', fk.facing(pk.polygon(q), X))
    for k in range(6):                                                      # six nuts in their wells
        c = spot(0.0698, 60 * k + 30)
        add('rim_deep', fk.turn([(0.0165, 0.0004), (0.0150, 0.0006), (0.0145, -0.0060)], c, X, 20, deg=60))
        add('rim_nut', fk.turn([(0.0112, -0.004), (0.0112, 0.0100), (0.0095, 0.0150), (0.0050, 0.0172), (0.0001, 0.0175)], c, X, 6, deg=40))
    # the flange and the well
    lip = [(0.2440, 0.1000), (0.2500, 0.1045), (0.2600, 0.1050), (0.2660, 0.1070), (0.2700, 0.1120), (0.2735, 0.1130), (0.2738, 0.1080), (0.2720, 0.1040)]
    add('rim', fk.turn(lip[::-1], (0, 0, 0), X, 84, deg=34))
    well = [(0.2440, 0.1000), (0.2425, 0.0900), (0.2400, 0.0600), (0.2320, 0.0300), (0.2240, 0.0120), (0.2220, -0.0500), (0.2340, -0.0800), (0.2420, -0.0950), (0.2720, -0.1100), (0.2730, -0.0950)]
    add('rim_deep', K.into(fk.turn(well, (0, 0, 0), X, 60, deg=36), (0, 0, 0)))
    v0 = np.array([0.0800, 0.2360 * math.cos(math.radians(26)), 0.2360 * math.sin(math.radians(26))])
    d = unit(np.array([0.9, -0.35 * v0[1] / 0.236, -0.35 * v0[2] / 0.236]))
    add('rim_nut', pk.tube([v0 - d * 0.006, v0 + d * 0.022], [0.0042, 0.0042], 8))
    return parts + rubber()


# ---------------------------------------------------------------------------------------------------- what the tyre has beyond a road tyre

def wall():
    """the outer sidewall: how far out it lies over the radius (from car_common.tyre)"""
    m = HK.Mesh('t')
    CC.tyre(m, R_OUT, *TYRE, grooves=4, seg=8)
    p = np.concatenate([part[0] for _, part, _ in fk.from_mesh(m, 48, ('tire',))])
    r = np.hypot(p[:, 1], p[:, 2])
    k = (p[:, 0] > 0.105)
    o = np.argsort(r[k])
    r, x = r[k][o], p[k, 0][o]
    keep = np.r_[True, np.diff(r) > 1e-4]
    return r[keep], x[keep]


def rubber():
    """a raised band round the sidewall whose inner edge steps in seven teeth, and the blocks that reach from the tread over the shoulder"""
    r_, x_ = wall()
    out = lambda r, h: np.interp(r, r_, x_) + h
    deg = lambda a: np.radians(a)
    at = lambda r, a, h: np.array([out(r, h), r * math.cos(deg(a)), r * math.sin(deg(a))])
    parts = []
    # the uv: the sidewall of the tyre's picture, off its lettering (v .80 … .83 is plain ribbed rubber)
    uv = lambda p, v: np.stack([np.arctan2(p[:, 2], p[:, 1]) / (2 * np.pi) * 4, np.full(len(p), v)], 1)
    rows = [[], [], [], [], []]
    for k in range(LOBES):
        for da, r in ((-0.5 * STEP, 0.3500), (-12.8, 0.3500), (-10.6, 0.3280), (0.0, 0.3260), (10.6, 0.3280), (12.8, 0.3500)):
            a = STEP * k + da
            rows[0].append(at(r, a, -0.0004)); rows[1].append(at(r + 0.0030, a, 0.0026)); rows[2].append(at(0.3700, a, 0.0026)); rows[3].append(at(0.3860, a, 0.0026)); rows[4].append(at(0.3900, a, -0.0004))
    rows = np.array([[*r, r[0]] for r in rows])
    p = fk.facing(pk.loft(rows, False, deg=28), (1, 0, 0))
    parts.append(('tire', p[:3], uv(p[0], 0.812)))
    n = 42                                                                  # blocks over the shoulder, a long one and a short one in turn
    T = TYRE[1] / 2 - 0.014
    for i in range(n):
        a, long = 360 * i / n, i % 2 == 0
        w = math.degrees(0.0185 / R_OUT)
        low = 0.3930 if long else 0.4060
        sect = []
        for da in (-w, w):
            c, s = math.cos(deg(a + da)), math.sin(deg(a + da))
            q = lambda x, r: (x, r * c, r * s)
            sect.append([q(T - 0.0200, R_OUT - 0.0060), q(T - 0.0190, R_OUT - 0.0006), q(T + 0.0010, R_OUT - 0.0030), q(out(0.4180, 0.0060), 0.4180), q(out(low + 0.004, 0.0050), low + 0.004), q(out(low, -0.0010), low)])
        sect = np.array(sect)
        parts.append(('tire', *_block(sect, uv)))
    return parts


def _block(sect, uv):
    """a shoulder block between its two sections: the broad faces and both flanks"""
    p = K.out_of(pk.loft(np.array([sect[0], sect[1]]), False, deg=30))
    c = sect.reshape(-1, 3).mean(0)
    mid = unit(np.array([[0.0, c[1], c[2]]]))[0]
    p = fk.facing(p, mid + [0.8, 0, 0])
    P_, N_, T_ = [p[0]], [p[1]], [p[2]]
    n = len(p[0])
    foot = np.array([[s[0] * [1, 0.985, 0.985] - [0.010, 0, 0]] for s in sect])[:, 0]
    d = unit((sect[1].mean(0) - sect[0].mean(0))[None])[0]
    for j, s in ((0, -1), (1, 1)):
        q = np.vstack([sect[j], foot[j][None]])
        g = fk.facing(pk.polygon(q), d * s)
        P_.append(g[0]); N_.append(g[1]); T_.append(g[2] + n)
        n += len(g[0])
    part = (np.vstack(P_), np.vstack(N_), np.vstack(T_))
    return part, uv(part[0], 0.812)


def wheels(soup, L):
    front = dict(r=0.1830, x=0.0150, th=0.0340, r_hat=0.0980, mid=8.0, half=40.0, r_in=0.1180, mat='cal_dark')
    rear = dict(r=0.1780, x=0.0180, th=0.0260, r_hat=0.0980, mid=172.0, half=32.0, r_in=0.1200, mat='cal_dark')
    K.wheels(soup, rim_part(), TYRE, R_OUT, front, rear, {'fl': 9.0, 'fr': -21.0, 'rl': 33.0, 'rr': 4.0}, text='')


# ---------------------------------------------------------------------------------------------------- wheel houses, the underside

def houses(soup, L):
    """black, angular like the flares: a wall that runs in from the flare, a flat back"""
    for arch, back in ((P.ARCH_F, 0.4900), (P.ARCH_R, 0.5600)):
        line = [tuple(p) for p in arch]
        for j, k in ((0, 1), (-1, -2)):                                     # both legs down to the floor's height
            (z0, y0), (z1, y1) = line[j], line[k]
            if y0 > 0.34:
                line[j] = (z0 + (z1 - z0) * (0.3300 - y0) / (y1 - y0), 0.3300)
        a, b = P.inside(line, 0.0735), P.inside(line, 0.0600)
        row = lambda q, x: np.stack([np.full(len(q), x), q[:, 1], q[:, 0]], 1)
        c = (0.7, 0.45, 1.8175 if arch is P.ARCH_F else -1.8175)
        soup.add('c_liner', K.into(pk.loft(np.array([row(a, S.SW - 0.120), row(b, S.SW - 0.140), row(b, back + 0.05), row(P.inside(line, 0.0900), back)]), False, deg=20), c), both=True, group='under')
        soup.add('c_liner', fk.facing(pk.polygon(row(P.inside(line, 0.0900), back)), (1, 0, 0)), both=True, group='under')


def floor(soup, L):
    """the battery's flat floor between the axles, the skid plates before and behind it"""
    K.floor_piece(soup, [(0, 1.120), (0.9100, 1.120), (0.9300, 0.0), (0.9300, -1.080), (0, -1.080)], 0.3180, 'satin_black')
    K.floor_piece(soup, [(0, 2.500), (0.600, 2.500), (0.760, 2.420), (0.760, 2.290), (0.500, 2.200), (0.500, 1.120), (0, 1.120)], [0.3080, 0.3080, 0.3080, 0.3100, 0.3150, 0.3180, 0.3180], 'satin_black')
    K.floor_piece(soup, [(0, -1.080), (0.560, -1.080), (0.560, -2.480), (0, -2.480)], [0.3180, 0.3180, 0.3600, 0.3600], 'satin_black')


def core(soup, L):
    """dark walls inside the body where a gap would show the road behind"""
    def o(x0, x1, y0, y1, z0, z1):
        top = np.array([(x0, y1, z0), (x0, y1, z1), (x1, y1, z1), (x1, y1, z0)])
        soup.add('u_seal', pk.slab(top, np.array([0, y0 - y1, 0]), back=True), group='under')
    o(-0.480, 0.480, 0.310, 0.490, 1.150, 1.400)                            # (the cabin's floor lies at 0.500 up to 1.380)
    o(-0.480, 0.480, 0.310, 0.640, 1.400, 2.560)
    o(-0.550, 0.550, 0.330, 0.640, -2.900, -1.080)
    for s in (1, -1):
        side = lambda x0, x1, *r: o(*sorted((s * x0, s * x1)), *r)
        side(0.480, 0.960, 0.310, 0.600, 2.330, 2.420)
        side(0.480, 0.930, 0.322, 0.490, 1.060, 1.130)
        side(0.550, 0.930, 0.322, 0.490, -1.080, -1.010)


PARTS = {f.__name__: f for f in (wheels, houses, floor, core)}

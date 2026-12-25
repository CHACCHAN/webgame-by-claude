"""
The Cybertruck's wheels (a flat black casting: seven lobes round the hub, each split into a fork), the all-terrain tyres
with their shoulder blocks and the angular pattern on the sidewall, brakes, the angular wheel houses, the flat battery floor.
Read off the photographs (docs/ASSETS.md).
"""
import math

import numpy as np

import car_common as CC
import cybertruck_fittings as F
import cybertruck_panels as P
import cybertruck_surface as S
import fitkit as fk
import hayate_kit as HK
import panelkit as pk
import skinkit as K
import surfkit as sk
import wheelhouse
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
    rim.swatch('rim_nut', '#b2b4b6', 0.32, 0.85)
    rim.swatch('hub_end', '#8f826c', 0.42, 0.75)
    rim.swatch('cal_dark', '#7d8083', 0.48, 0.50)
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
    # the star: solid up to the tips of the seven windows, a trunk on every lobe up to where it splits; a flat heptagon sunk round the nuts
    f0 = float(FACE(0))
    corner = [(m * STEP + da, r) for m in range(LOBES) for r, da in ((0.1470, -0.5 * STEP), (0.1840, -14.0), (0.1760, -7.0), (0.1760, 7.0), (0.1840, 14.0))]
    flat = np.array([[0.0, r * math.cos(math.radians(a)), r * math.sin(math.radians(a))] for a, r in corner])
    lie = lambda q, d: np.stack([FACE(np.hypot(q[:, 1], q[:, 2])) - d, q[:, 1], q[:, 2]], 1)
    n = np.array([1.0, 0, 0])
    plan = lie(F.inset(flat, 0.0065, n), 0.0004)
    round_ = lambda r, d: np.array([spot(r if np.isscalar(r) else r(a), a, d) for a, _ in corner])
    hept = lambda r: (lambda a: r / math.cos(math.radians((a + 0.5 * STEP) % STEP - 0.5 * STEP)))
    close = lambda q: np.vstack([q, q[:1]])
    for a, b in ((round_(0.0400, 0.0070), round_(hept(0.0800), 0.0070)), (round_(hept(0.0800), 0.0070), round_(hept(0.0840), 0.0004)), (round_(hept(0.0840), 0.0004), plan), (plan, lie(flat, 0.0090))):
        add('rim', fk.facing(pk.loft(np.array([close(a), close(b)]), False, deg=15), X))
    add('rim', K.out_of(pk.loft(np.array([close(lie(flat, 0.0090)), close(lie(flat, 0.0420))]), False, deg=15)))
    add('rim_deep', K.into(fk.turn([(0.0400, f0 - 0.0070), (0.0385, f0 - 0.0100), (0.0380, f0 - 0.0450)], (0, 0, 0), X, 28, deg=30), (f0, 0, 0)))
    add('hub_end', fk.turn([(0.0375, f0 - 0.0420), (0.0320, f0 - 0.0400), (0.0315, f0 - 0.0180), (0.0290, f0 - 0.0155), (0.0240, f0 - 0.0155), (0.0232, f0 - 0.0200)], (0, 0, 0), X, 24, deg=30))
    add('rim_nut', fk.turn([(0.0232, f0 - 0.0200), (0.0180, f0 - 0.0185), (0.0172, f0 - 0.0120), (0.0, f0 - 0.0110)], (0, 0, 0), X, 24, deg=30))
    for k in range(LOBES):
        a = AXIS + STEP * k
        for s in (-1, 1):
            add('rim', bar((0.1680, a + 10.7 * s), (0.2570, a + 8.7 * s), (0.0112, 0.0108), (0.0180, 0.0170), (0.040, 0.046)))
    for k in range(6):                                                      # six bright nuts, each in its well
        c = spot(0.0660, 60 * k + 30, 0.0070)
        add('rim_deep', fk.turn([(0.0165, 0.0004), (0.0150, 0.0006), (0.0145, -0.0060)], c, X, 20, deg=60))
        add('rim_nut', fk.turn([(0.0118, -0.004), (0.0118, 0.0100), (0.0100, 0.0150), (0.0052, 0.0172), (0.0001, 0.0175)], c, X, 6, deg=40))
    # the flange and the well
    lip = [(0.2520, 0.0970), (0.2560, 0.1020), (0.2600, 0.1050), (0.2660, 0.1070), (0.2700, 0.1120), (0.2735, 0.1130), (0.2738, 0.1080), (0.2720, 0.1040)]
    add('rim', fk.turn(lip[::-1], (0, 0, 0), X, 84, deg=34))
    well = [(0.2520, 0.0970), (0.2505, 0.0880), (0.2470, 0.0600), (0.2390, 0.0300), (0.2300, 0.0120), (0.2280, -0.0500), (0.2400, -0.0800), (0.2480, -0.0950), (0.2720, -0.1100), (0.2730, -0.0950)]
    add('rim_deep', K.into(fk.turn(well, (0, 0, 0), X, 60, deg=36), (0, 0, 0)))
    v0 = np.array([0.0800, 0.2420 * math.cos(math.radians(26)), 0.2420 * math.sin(math.radians(26))])
    d = unit(np.array([0.9, -0.35 * v0[1] / 0.242, -0.35 * v0[2] / 0.242]))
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
    rows = [[], [], [], []]
    for k in range(LOBES):
        for da, r in ((-0.5 * STEP, 0.3280), (-12.8, 0.3280), (-10.6, 0.3080), (0.0, 0.3060), (10.6, 0.3080), (12.8, 0.3280)):
            a = STEP * k + da
            rows[0].append(at(r, a, -0.0004)); rows[1].append(at(r + 0.0030, a, 0.0024)); rows[2].append(at(0.3480, a, 0.0024)); rows[3].append(at(0.3505, a, -0.0004))
    rows = np.array([[*r, r[0]] for r in rows])
    p = fk.facing(pk.loft(rows, False, deg=28), (1, 0, 0))
    parts.append(('tire', p[:3], uv(p[0], 0.812)))

    def pad(r0, r1, a0, a1, h, n, skew=0.0):
        """a raised field of the sidewall with a bevel all round"""
        e = math.degrees(0.0026 / r1)
        R, A = [r0, r0 + 0.0026, 0.5 * (r0 + r1), r1 - 0.0026, r1], [a0, *np.linspace(a0 + e, a1 - e, n), a1]
        g = np.array([[at(r, a + skew * (r - r0) / (r1 - r0), -0.0004 if i in (0, 4) or j in (0, len(A) - 1) else h) for j, a in enumerate(A)] for i, r in enumerate(R)])
        q = fk.facing(pk.loft(g, False, deg=28), (1, 0, 0))
        parts.append(('tire', q[:3], uv(q[0], 0.812)))
    for k in range(LOBES):                                                  # in turn a long field and five short blocks
        a = STEP * k
        pad(0.3540, 0.4060, a - 27.0, a + 0.5, 0.0030, 5, skew=-3.0)
        for i in range(5):
            pad(0.3880 + 0.0012 * i, 0.4150, a + 3.4 + 4.15 * i, a + 6.4 + 4.15 * i, 0.0034, 2, skew=0.6)
    n = 42                                                                  # blocks over the shoulder, a long one and a short one in turn
    T = TYRE[1] / 2 - 0.014
    for i in range(n):
        a, long = 360 * i / n, i % 2 == 0
        w = math.degrees(0.0185 / R_OUT)
        low = 0.4160 if long else 0.4200
        sect = []
        for da in (-w, w):
            c, s = math.cos(deg(a + da)), math.sin(deg(a + da))
            q = lambda x, r: (x, r * c, r * s)
            sect.append([q(T - 0.0200, R_OUT - 0.0060), q(T - 0.0190, R_OUT - 0.0006), q(T + 0.0010, R_OUT - 0.0030), q(out(low + 0.005, 0.0055), low + 0.005), q(out(low + 0.002, 0.0045), low + 0.002), q(out(low, -0.0010), low)])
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
    n = len(soup.items)
    K.wheels(soup, rim_part(), TYRE, R_OUT, front, rear, {'fl': 9.0, 'fr': -21.0, 'rl': 33.0, 'rr': 4.0}, text='')
    for it in soup.items[n:]:                                               # the tyre's flank stands level with the flare, not beyond it
        it['P'] = it['P'] - np.array([0.0080 if it['node'].endswith('l') else -0.0080, 0, 0])
        if it['mat'] == 'tire':                                             # one mesh of rubber a wheel: the game joins the wheels by it (wheelDraw.ts)
            it['group'] = 'tyre'


# ---------------------------------------------------------------------------------------------------- wheel houses, the underside

def houses(soup, L):
    """black, angular like the flares: a wall that runs in from the flare, a flat back"""
    for arch, back in ((P.ARCH_F, 0.4900), (P.ARCH_R, 0.5600)):
        first, line = len(soup.items), [tuple(p) for p in arch]
        for j, k in ((0, 1), (-1, -2)):                                     # both legs down to the floor's height
            (z0, y0), (z1, y1) = line[j], line[k]
            if y0 > 0.28:
                line[j] = (z0 + (z1 - z0) * (0.2700 - y0) / (y1 - y0), 0.2700)
        a, b = P.inside(line, 0.0735), P.inside(line, 0.0600)
        row = lambda q, x: np.stack([np.full(len(q), x), q[:, 1], q[:, 0]], 1)
        c = (0.7, 0.45, 1.8175 if arch is P.ARCH_F else -1.8175)
        soup.add('c_liner', K.into(pk.loft(np.array([row(a, S.SW - 0.120), row(b, S.SW - 0.140), row(b, back + 0.05), row(P.inside(line, 0.0900), back)]), False, deg=20), c), both=True, group='under')
        soup.add('c_liner', fk.facing(pk.polygon(row(P.inside(line, 0.0900), back)), (1, 0, 0)), both=True, group='under')
        wheelhouse.mark(soup, first, c)


def floor(soup, L):
    """the battery's flat floor between the axles, the skid plates before and behind it"""
    K.floor_piece(soup, [(0, 1.120), (0.9100, 1.120), (0.9300, 0.0), (0.9300, -1.080), (0, -1.080)], 0.2620, 'satin_black')
    K.floor_piece(soup, [(0, 2.500), (0.600, 2.500), (0.760, 2.420), (0.760, 2.290), (0.500, 2.200), (0.500, 1.120), (0, 1.120)], [0.3000, 0.3000, 0.3000, 0.2950, 0.2800, 0.2620, 0.2620], 'satin_black')
    K.floor_piece(soup, [(0, -1.080), (0.560, -1.080), (0.560, -2.480), (0, -2.480)], [0.2620, 0.2620, 0.3300, 0.3300], 'satin_black')


def core(soup, L):
    """dark walls inside the body where a gap would show the road behind"""
    def o(x0, x1, y0, y1, z0, z1):
        top = np.array([(x0, y1, z0), (x0, y1, z1), (x1, y1, z1), (x1, y1, z0)])
        soup.add('u_seal', pk.slab(top, np.array([0, y0 - y1, 0]), back=True), group='under')
    o(-0.480, 0.480, 0.270, 0.490, 1.150, 1.400)                            # (the cabin's floor lies at 0.500 up to 1.380)
    o(-0.480, 0.480, 0.310, 0.640, 1.400, 2.560)
    o(-0.550, 0.550, 0.275, 0.640, -1.600, -1.080)
    o(-0.550, 0.550, 0.332, 0.640, -2.900, -1.600)
    for s in (1, -1):
        side = lambda x0, x1, *r: o(*sorted((s * x0, s * x1)), *r)
        side(0.480, 0.985, 0.275, 0.600, 2.325, 2.400)                      # ahead of the front wheel, down to the deflector's edge
        side(0.480, 0.930, 0.268, 0.490, 1.060, 1.130)
        side(0.550, 0.930, 0.268, 0.490, -1.080, -1.010)
        side(0.560, 0.930, 0.300, 0.620, -2.470, -2.400)


PARTS = {f.__name__: f for f in (wheels, houses, floor, core)}

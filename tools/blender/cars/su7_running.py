"""
The remodelled Xiaomi SU7 Max's wheels (five Y spokes, each with two thin ribs in its fork), tyres and brakes, wheel arches,
the flat underside, dark blocks behind the openings. Read off the side photographs (docs/ASSETS.md).
"""
import math

import numpy as np

import car_common as CC
import fitkit as fk
import hayate_kit as HK
import panelkit as pk
import skinkit as K
import surfkit as sk
import su7_surface as S
from panelkit import unit

B = S.BASE
R_OUT, WHEEL_Y = 0.3520, 0.3520
TYRE_F, TYRE_R = (0.2790, 0.2450, 0.2286), (0.2790, 0.2650, 0.2413)        # bead, width, rim
WHEELS = {'fl': (0.8465, 1.500), 'fr': (-0.8465, 1.500), 'rl': (0.8495, -1.500), 'rr': (-0.8495, -1.500)}
FACE = sk.Curve((0.0, 0.0800), (0.0500, 0.0810), (0.0900, 0.0850), (0.1300, 0.0900), (0.2000, 0.0990), (0.2500, 0.1055), (0.2800, 0.1090))      # how far out the spokes' faces lie
AXIS = -13.0                                                               # the first Y's axis (degrees from upright)


def looks(rim, mats):
    rim.swatch('rim', '#1b1e23', 0.30, 0.55)
    rim.swatch('rim_deep', '#0a0b0d', 0.50, 0.20)
    rim.swatch('rim_cap', '#c8cacb', 0.30, 0.90)
    rim.swatch('rim_nut', '#101114', 0.34, 0.40)
    rim.swatch('cal_yellow', '#e2a20a', 0.28, 0.02)
    m = HK.Mesh('t')
    info = CC.tyre(m, R_OUT, *TYRE_F, grooves=4, seg=8)
    m.bm.free()
    mats['tire'] = CC.tyre_material(info, 'NOCTURNE', '245/35R21 96Y')


def spot(r, a, d=0.0):
    """a place on the spokes' face: r out, turned by a (degrees from upright, towards the car's front), d behind the face"""
    t = math.radians(a)
    return np.array([float(FACE(r)) - d, r * math.cos(t), r * math.sin(t)])


def bar(p, q, front, back, deep, n=5, crown=0.0):
    """a spoke from p to q (each (r, angle)): its face `front` wide at both ends, its foot `back`, `deep` behind; seen from outside"""
    P, Q = spot(*p), spot(*q)
    rows = []
    for t in np.linspace(0, 1, n):
        m = P + (Q - P) * t
        r = math.hypot(m[1], m[2])
        m[0] = float(FACE(r)) + crown * math.sin(math.pi * t)
        d = unit((Q - P) * [0, 1, 1])
        s = np.array([0.0, -d[2], d[1]])
        f, b, h = (v[0] + (v[1] - v[0]) * t for v in (front, back, deep))
        e = min(0.0030, 0.35 * f)
        rows.append([m - s * b - [h, 0, 0], m - s * f - [0.0035, 0, 0], m - s * (f - e), m + s * (f - e), m + s * f - [0.0035, 0, 0], m + s * b - [h, 0, 0]])
    return fk.facing(pk.loft(np.array(rows), False, deg=34), (1, 0, 0))


def rim_part(out=0.0):
    X, parts = (1, 0, 0), []
    add = lambda mat, part: parts.append((mat, part[:3], None))
    polar = lambda v: (math.hypot(v[1], v[2]), math.degrees(math.atan2(v[2], v[1])))
    for k in range(5):
        a = AXIS + 72 * k
        fork = (0.1160, a)
        add('rim', bar((0.0360, a), (0.1240, a), (0.0215, 0.0165), (0.0290, 0.0250), (0.034, 0.036), 4, 0.0015))
        for s in (-1, 1):
            end = (0.2730, a + 22.6 * s)
            add('rim', bar((0.1090, a + 1.5 * s), end, (0.0118, 0.0070), (0.0190, 0.0130), (0.036, 0.044), 6, 0.0010))
            # the web between the stem and the arms, set back
            f, e = spot(*fork), spot(*end)
            # the thin rib: from the arm's middle outwards, along the spoke's own axis
            m = f + (e - f) * 0.50
            ax = np.array([0.0, math.cos(math.radians(a)), math.sin(math.radians(a))])
            side = np.array([0.0, -ax[2], ax[1]])
            u, v = m @ ax, m @ side
            far = math.sqrt(0.2735 ** 2 - (v * 1.02) ** 2)
            add('rim', bar(polar(ax * (u - 0.010) + side * v), polar(ax * far + side * v * 1.02), (0.0036, 0.0036), (0.0072, 0.0072), (0.030, 0.034), 4))
        # a nut between two spokes, in its well
        c = spot(0.0570, a + 36, 0.0210)
        add('rim_deep', fk.turn([(0.0170, 0.0), (0.0165, 0.0100), (0.0140, 0.0104), (0.0130, 0.0)], c, X, 20, deg=30))
        add('rim_nut', fk.turn([(0.0098, -0.004), (0.0098, 0.0080), (0.0080, 0.0125), (0.0040, 0.0145), (0.0001, 0.0148)], c, X, 6, deg=40))
    f = lambda r: float(FACE(r))
    # the hub: a dish between the spokes, the cap's ring, a rounded square cap
    add('rim', fk.turn([(0.0860, f(0.06) - 0.0420), (0.0800, f(0.06) - 0.0250), (0.0560, f(0.05) - 0.0215), (0.0380, f(0.04) - 0.0060), (0.0350, f(0.035) + 0.0020), (0.0315, f(0.035) + 0.0030), (0.0300, f(0.035) + 0.0005), (0.0, f(0.035) + 0.0005)], (0, 0, 0), X, 40, deg=32))
    q = sk.rounded([(-0.0205, -0.0205), (0.0205, -0.0205), (0.0205, 0.0205), (-0.0205, 0.0205)], 0.0085, 5)
    t = math.radians(AXIS)
    place = lambda u, v, h: np.stack(np.broadcast_arrays(f(0.02) + 0.0005 + np.asarray(h, float), np.asarray(v, float) * math.cos(t) - np.asarray(u, float) * math.sin(t), np.asarray(v, float) * math.sin(t) + np.asarray(u, float) * math.cos(t)), -1)
    add('rim_cap', fk.prism(q, -0.004, 0.0046, place, 0.0016))
    # the flange and the well of the rim
    o = out * 0.5
    lip = [(0.2775, 0.0960 + o), (0.2850, 0.1010 + o), (0.2862, 0.1110 + o), (0.2856, 0.1143 + o), (0.2840, 0.1150 + o), (0.2762, 0.1144 + o), (0.2735, 0.1100 + o), (0.2700, 0.0990 + o), (0.2660, 0.0800), (0.2600, 0.0500), (0.2500, 0.0240), (0.2380, 0.0120), (0.2360, -0.0500), (0.2480, -0.0800), (0.2560, -0.0950),
           (0.2840, -0.1100 - o), (0.2856, -0.1090 - o), (0.2856, -0.0950 - o)]
    add('rim', fk.turn(lip[:9], (0, 0, 0), X, 80, deg=40))
    add('rim_deep', fk.turn(lip[8:], (0, 0, 0), X, 60, deg=36))
    v0 = np.array([0.0820, 0.2500 * math.cos(math.radians(AXIS + 33)), 0.2500 * math.sin(math.radians(AXIS + 33))])              # the valve
    d = unit(np.array([0.9, -0.35 * v0[1] / 0.25, -0.35 * v0[2] / 0.25]))
    add('rim_nut', pk.tube([v0 - d * 0.006, v0 + d * 0.022], [0.0042, 0.0042], 8))
    return parts


def wheels(soup, L):
    front = dict(r=0.2000, x=0.0180, th=0.0360, r_hat=0.0960, mid=6.0, half=44.0, r_in=0.1220, mat='cal_yellow')
    rear = dict(r=0.1950, x=0.0240, th=0.0280, r_hat=0.1020, mid=181.0, half=31.0, r_in=0.1280, mat='cal_yellow')
    K.wheels(soup, rim_part(), TYRE_F, R_OUT, front, rear, {'fl': 11.0, 'fr': -16.0, 'rl': 30.0, 'rr': 4.0}, text='', tyre_rear=TYRE_R, rim_rear=rim_part(0.010))


# ---------------------------------------------------------------------------------------------------- under the body

def arch(P):
    return [(p[2], p[1]) for p in P[::6]]


def liners(soup, L):
    K.liner(soup, B, arch(L['arch_f']), 1.492, yc=0.365, floor=0.215, top=0.770, out=0.0230, deep=(0.79, 0.65, 0.585, 0.565))
    K.liner(soup, B, arch(L['arch_r']), -1.505, yc=0.370, floor=0.225, top=0.785, out=0.0240, deep=(0.79, 0.62, 0.545, 0.525))


def floor(soup, L):
    """one flat black pan from bumper to bumper"""
    sill = L['sill_low']
    zz = np.linspace(1.080, -1.060, 16)
    o = np.argsort(sill[:, 2])
    x = np.interp(zz, sill[o, 2], sill[o, 0]) - 0.012
    K.floor_piece(soup, [(0, zz[0]), *zip(x, zz), (0, zz[-1])], 0.1420, 'satin_black')
    # ahead of the front wheels and behind the rear ones it lies level with the lips' lower edges, so that nobody looks over them onto it
    K.floor_piece(soup, [(0, 2.410), (0.20, 2.352), (0.40, 2.250), (0.60, 2.165), (0.70, 2.062), (0.80, 1.950), (0.88, 1.920), (0.62, 1.920), (0, 1.920)],
                  [0.2165, 0.2145, 0.2125, 0.2075, 0.2035, 0.1995, 0.1985, 0.1990, 0.1990], 'satin_black')
    K.floor_piece(soup, [(0, 1.920), (0.62, 1.920), (0.62, 1.080), (0, 1.080)], [0.1990, 0.1990, 0.1420, 0.1420], 'satin_black')
    K.floor_piece(soup, [(0, -1.060), (0.62, -1.060), (0.62, -1.960), (0, -1.960)], [0.1420, 0.1420, 0.2000, 0.2000], 'satin_black')
    K.floor_piece(soup, [(0, -1.960), (0.62, -1.960), (0.87, -1.960), (0.82, -2.010), (0.70, -2.135), (0.60, -2.195), (0.40, -2.250), (0.20, -2.300), (0, -2.340)],
                  [0.2000, 0.2000, 0.2000, 0.2005, 0.2025, 0.2035, 0.2055, 0.2065, 0.2085], 'satin_black')


def core(soup, L):
    """dark blocks inside the body: what is seen through its intakes and wheel openings"""
    def o(x0, x1, y0, y1, z0, z1):
        top = np.array([(x0, y1, z0), (x0, y1, z1), (x1, y1, z1), (x1, y1, z0)])
        soup.add('u_seal', pk.slab(top, np.array([0, y0 - y1, 0]), back=True), group='under')
    o(-0.560, 0.560, 0.216, 0.560, 1.120, 2.180)
    o(-0.560, 0.560, 0.210, 0.560, -2.260, -1.080)
    for s in (1, -1):
        side = lambda x0, x1, *r: o(*sorted((s * x0, s * x1)), *r)
        side(0.555, 0.850, 0.202, 0.540, 1.930, 1.990)                      # ahead of the front wheel
        side(0.555, 0.870, 0.150, 0.640, 0.860, 1.030)                      # behind it
        side(0.500, 0.870, 0.155, 0.600, -1.030, -0.900)                    # ahead of the rear wheel
        side(0.500, 0.850, 0.204, 0.600, -2.060, -1.990)                    # behind it


PARTS = {f.__name__: f for f in (wheels, liners, floor, core)}

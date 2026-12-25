"""
The Yangwang U9's wheels, tyres, brakes, arch liners and the flat floor. The forged wheel is measured on the photographs through
their solved cameras (docs/ASSETS.md): a black wheel whose five double spokes and rim carry one machined line, 1 cm wide, that
runs round each of the five big windows; two thin ribs stand behind every window. Drilled discs, red calipers: ahead of the
front axle, behind the rear one (with a small second one for the parking brake). Tyres 275/35 R 21 ahead, 325/30 R 21 behind.
Wheel parts are made for a LEFT wheel round its centre (outer side +x) and turned, not mirrored, for the right side.
"""
import math

import numpy as np

import car_common as CC
import fitkit as fk
import hayate_kit as HK
import panelkit as pk
import skinkit as K
import surfkit as sk
import u9_surface as S
from panelkit import unit

B = S.BASE
R_OUT, WHEEL_Y = 0.3630, 0.3580
TYRE_F, TYRE_R = (0.2790, 0.2750, 0.2440), (0.2790, 0.3250, 0.2940)        # bead (its wall comes out behind the rim's flange), width, rim
OUT_R = 0.0250                                                             # how much further out the rear rims stand
WHEELS = {'fl': (0.865, 1.450), 'fr': (-0.865, 1.450), 'rl': (0.850, -1.450), 'rr': (-0.850, -1.450)}
FACE = sk.Curve((0.0, 0.1060), (0.0450, 0.1062), (0.0750, 0.1078), (0.1200, 0.1120), (0.2000, 0.1190), (0.2320, 0.1214), (0.2700, 0.1246), (0.2860, 0.1250), (0.2950, 0.1250))      # how far out the machined lines lie over the radius
STEP = math.pi / 5
RIM_IN, RIM_OUT, CORNER = 0.2765, 0.2850, math.radians(12.2)               # the line along the rim; where it ends beside a spoke's axis
JOINT = (0.2310, 0.0278)                                                   # where a bar meets its branch (along the spoke, beside its axis), the window's side
BAR = [(0.2000, 0.0282), (0.1500, 0.0285), (0.1130, 0.0290)]
BEND, HUB = 0.0250, 0.0745                                                 # the line's round bend at the hub, its window side's distance from the centre


def looks(rim, mats):
    rim.swatch('rim', '#ced1d5', 0.27, 0.90)
    rim.swatch('rim_black', '#0b0c0d', 0.22, 0.10)
    rim.swatch('rim_deep', '#08090a', 0.45, 0.10)
    rim.swatch('rim_badge', '#c9c9c6', 0.24, 1.0)
    rim.swatch('cal_red', '#b00f14', 0.24, 0.05)
    m = HK.Mesh('t')
    info = CC.tyre(m, R_OUT, *TYRE_F, grooves=4, seg=8)
    m.bm.free()
    mats['tire'] = CC.tyre_material(info, 'NOCTURNE', '275/35R21 103Y')


def window():
    """half a window's outline (its inner side), rim → hub, in its own frame (p out along its axis, q beside it), and the line's width there"""
    c, s = math.cos(STEP), math.sin(STEP)
    own = lambda u, v: (u * c + v * s, u * s - v * c)
    a = np.linspace(0.0, STEP - CORNER, 9)
    pts = [(RIM_IN * math.cos(t), RIM_IN * math.sin(t)) for t in a] + [own(*JOINT)] + [own(*b) for b in BAR]
    wide = [RIM_OUT - RIM_IN] * 9 + [0.0098] + [0.0100] * 3
    p0 = HUB + BEND
    t = np.linspace(math.pi / 2 + STEP, math.pi, 9)                         # round from the bar's direction to the window's axis
    pts += [(p0 + BEND * math.cos(v), BEND * math.sin(v)) for v in t]
    wide += list(np.linspace(0.0102, 0.0125, 9))
    return np.array(pts), np.array(wide)


def moved_out(P, w):
    """a line's points moved to its outer side by w, its corners kept sharp"""
    Q = np.vstack([P[:1] * [1, -1] + [0, -1e-3], P, P[-1:] * [1, -1] + [0, -1e-3]])
    d = unit(np.diff(Q, axis=0))
    d[0], d[-1] = (0, 1), (0, -1)
    n = np.stack([d[:, 1], -d[:, 0]], 1)
    m = unit(n[:-1] + n[1:])
    return P + m * (w / np.maximum((m * n[1:]).sum(1), 0.5))[:, None]


def rounded(P, i, r, k=4):
    """the corner i of a line drawn round over the length r on both sides"""
    a, b, c = P[i - 1], P[i], P[i + 1]
    p, q = b + unit(a - b) * min(r, 0.45 * np.linalg.norm(a - b)), b + unit(c - b) * min(r, 0.45 * np.linalg.norm(c - b))
    t = np.linspace(0, 1, k + 1)[:, None]
    return (1 - t) ** 2 * p + 2 * t * (1 - t) * b + t * t * q


def outlines():
    """the line's two edges and the flank's foot in the window, half a window each: equal counts, row by row"""
    P, w = window()
    rows = []
    for k, d in enumerate((-0.0060, 0.0, 1.0)):
        q = moved_out(P, w * d if k == 2 else np.full(len(P), d))
        q[0, 1] = q[-1, 1] = 0.0
        r = (0.0060, 0.0060, 0.0030)[k]
        rows.append(np.vstack([q[:8], rounded(q, 8, r), rounded(q, 9, (0.010, 0.010, 0.014)[k]), q[10:]]))
    return rows


def full(q):
    """the other half added: a closed line round the window"""
    return np.vstack([q, (q * [1, -1])[-2:0:-1]])


def rim_part(out=0.0):
    X = (1, 0, 0)
    foot, inner, outer = outlines()
    x = lambda q: np.asarray(FACE(np.hypot(q[..., 0], q[..., 1])))

    def at(q, d, t):
        """(p, q) of a window whose axis stands at the angle t, `d` behind the face"""
        c, s = math.cos(t), math.sin(t)
        return np.stack([x(q) - d, q[:, 0] * c - q[:, 1] * s, q[:, 0] * s + q[:, 1] * c], 1)
    parts = []
    fi, ii, oo = full(foot), full(inner), full(outer)
    slot = full(moved_out(outer, np.full(len(outer), 0.0012)))
    for k in range(5):
        t = (2 * k + 1) * STEP
        axis = np.array([0.0, math.cos(t), math.sin(t)])
        parts.append(('rim', fk.facing(pk.loft(np.array([at(ii, 0.0, t), at(oo, 0.0, t)]), True, deg=60), X), None))
        c = axis * 0.17
        parts.append(('rim_black', K.into(pk.loft(np.array([at(ii, 0.0, t), at(ii, 0.0070, t), at(fi, 0.0400, t)]), True, deg=60), c), None))
        w = pk.loft(np.array([at(oo, 0.0, t), at(slot, 0.0085, t)]), True, deg=60)
        d = w[0] - c - [0.11, 0, 0]
        if (w[1] * d).sum() < 0:
            w = (w[0], -w[1], w[2][:, ::-1])
        parts.append(('rim_black', w, None))
        # two ribs behind the window
        side = np.array([0.0, -math.sin(t), math.cos(t)])
        for s in (-1, 1):
            r = np.array([0.0600, 0.1100, 0.1700, 0.2300, 0.2680])
            v = np.array([x(np.array([[q, 0.0]]))[0] for q in r])
            rows = []
            for q, h in zip(r, v):
                m = axis * q + side * s * 0.0155
                rows.append([m + side * a + [h - 0.0235 - d_, 0, 0] for a, d_ in ((-0.0062, 0.030), (-0.0050, 0.0016), (-0.0038, 0.0), (0.0038, 0.0), (0.0050, 0.0016), (0.0062, 0.030))])
            parts.append(('rim_black', fk.facing(pk.loft(np.array(rows), False, deg=30), X), None))
    # the spokes' faces between the bars, from the hub out to the branches, the bright bridge where the bars end
    half = moved_out(outer, np.full(len(outer), 0.0012))
    turned = lambda q, t: np.stack([q[:, 0] * math.cos(t) - q[:, 1] * math.sin(t), q[:, 0] * math.sin(t) + q[:, 1] * math.cos(t)], 1)
    for k in range(5):
        t = 2 * k * STEP
        a, b = turned(half, t - STEP)[7:], turned(half * [1, -1], t + STEP)[7:]
        rows = [np.concatenate([(np.asarray(FACE(np.hypot(*((1 - m) * a + m * b).T))) - 0.0085)[:, None], (1 - m) * a + m * b], 1) for m in (0.0, 0.5, 1.0)]
        parts.append(('rim_black', fk.facing(pk.loft(np.array(rows), False, deg=60), X), None))
        c, s = math.cos(t), math.sin(t)
        spot = lambda u, v, d: np.array([float(FACE(math.hypot(u, v))) - d, u * c - v * s, u * s + v * c])
        o = [(0.2205, -0.0186), (0.2205, 0.0186), (0.2300, 0.0200), (0.2320, 0.0150), (0.2320, -0.0150), (0.2300, -0.0200)]
        parts.append(('rim', fk.facing(pk.polygon(np.array([spot(u, v, 0.0002) for u, v in o])), X), None))
        for (u0, w0), (u1, w1) in ((o[0], o[1]), (o[3], o[4])):
            q = np.array([[spot(u0, w0, 0.0002), spot(u1, w1, 0.0002)], [spot(u0, w0, 0.0090), spot(u1, w1, 0.0090)]])
            look = np.array([0.0, c, s]) * (1 if u0 > 0.23 else -1)
            parts.append(('rim_black', fk.facing(pk.loft(q, False, deg=60), look), None))
    # the hub: a black dish, the ring, the cap with its mark
    f = lambda r: float(FACE(r))
    parts.append(('rim_black', fk.turn([(0.0720, f(0.072) - 0.0088), (0.0560, f(0.05) - 0.0040), (0.0475, f(0.047) - 0.0040), (0.0470, f(0.047) + 0.0030), (0.0455, f(0.047) + 0.0042)], (0, 0, 0), X, 40, deg=30)[:3], None))
    parts.append(('rim', fk.turn([(0.0455, f(0.047) + 0.0042), (0.0410, f(0.047) + 0.0046)], (0, 0, 0), X, 40, deg=30)[:3], None))
    parts.append(('rim_black', fk.turn([(0.0410, f(0.047) + 0.0046), (0.0405, f(0.047) + 0.0036), (0.0220, f(0.047) + 0.0066), (0.0, f(0.047) + 0.0076)], (0, 0, 0), X, 40, deg=30)[:3], None))
    for q in MARK:
        q = sk.through(np.array(q, float) * 0.001, step=0.004)
        d = unit(np.gradient(q, axis=0))
        n = np.stack([-d[:, 1], d[:, 0]], 1) * 0.0024
        v = np.vstack([q + n, (q - n)[::-1]])
        h = f(0.047) + 0.0086 - 0.0022 * (np.hypot(*v.T) / 0.0300) ** 2
        parts.append(('rim_badge', fk.facing(pk.loft(np.array([np.concatenate([h[:len(q), None], q + n], 1), np.concatenate([h[len(q):][::-1, None], q - n], 1)]), False, deg=60), X), None))
    # the flange and the well of the rim
    lip = [(0.2862, 0.1020), (0.2862, 0.1222), (0.2856, 0.1236), (0.2842, 0.1240), (0.2766, 0.1236), (0.2740, 0.1190), (0.2690, 0.1080), (0.2620, 0.0940), (0.2590, 0.0760), (0.2540, 0.0300), (0.2360, 0.0160), (0.2360, -0.0300), (0.2560, -0.0480), (0.2660, -0.0900),
           (0.2840, -0.1180 - out), (0.2856, -0.1170 - out), (0.2856, -0.1020 - out)]
    parts.append(('rim_black', fk.turn(lip[:8], (0, 0, 0), X, 84, deg=40)[:3], None))
    parts.append(('rim_deep', fk.turn(lip[7:], (0, 0, 0), X, 60, deg=36)[:3], None))
    v0 = np.array([0.0980, 0.2560 * math.cos(STEP * 1.32), 0.2560 * math.sin(STEP * 1.32)])                      # the valve
    d = unit(np.array([0.9, -0.35 * math.cos(STEP * 1.32), -0.35 * math.sin(STEP * 1.32)]))
    parts.append(('rim', pk.tube([v0 - d * 0.006, v0 + d * 0.022], [0.0042, 0.0042], 8), None))
    if out:
        parts = [(m, (np.asarray(p[0]) + [out, 0, 0], *p[1:]), uv) for m, p, uv in parts]
    return parts


MARK = [[(21, -11), (14, -10), (12, -2), (5, 2), (0, -1), (-5, -5), (-11, -2), (-14, 6)], [(18, 7), (12, 4), (11, -1)], [(-21, -9), (-14, -7), (-11, -2)]]       # the cap's mark (y, z in mm), a sign of our own


def wheels(soup, L):
    front = dict(r=0.2000, x=0.0220, th=0.0360, r_hat=0.0960, mid=4.0, half=46.0, r_in=0.1180, mat='cal_red')
    rear = dict(r=0.2000, x=0.0420, th=0.0320, r_hat=0.1020, mid=196.0, half=38.0, r_in=0.1240, mat='cal_red')
    n = len(soup.items)
    K.wheels(soup, rim_part(), TYRE_F, R_OUT, front, rear, {'fl': 18.0, 'fr': -9.0, 'rl': 0.0, 'rr': 26.0}, text='', tyre_rear=TYRE_R, rim_rear=rim_part(OUT_R))
    # the parking brake's own small caliper ahead of the rear axle
    for w in ('rl', 'rr'):
        s = pk.Soup()
        right = w[1] == 'r'
        fk.caliper(s, 'x', 0.2000, 0.0420, 0.0320, 180 - 16.0 if right else 16.0, 13.0, 0.1450, material='cal_red', seg=10)
        for i in s.items:
            soup.add(i['mat'], fk.moved((i['P'], i['N'], i['T']), fk.HALF if right else None), node=f'wheel_{w}', group='rim')


# ---------------------------------------------------------------------------------------------------- under the body

def arch(P):
    return [(p[2], p[1]) for p in P[::6]]


def liners(soup, L):
    K.liner(soup, B, arch(L['arch_f']), 1.441, yc=0.373, floor=0.225, top=0.775, out=0.0230, deep=(0.80, 0.66, 0.585, 0.565))
    K.liner(soup, B, arch(L['arch_r']), -1.455, yc=0.384, floor=0.265, top=0.800, out=0.0240, deep=(0.79, 0.62, 0.545, 0.525))


def floor(soup, L):
    """one flat black pan from the splitter to the diffuser's mouth, a battery's housing in its middle"""
    sill = L['sill_low']
    zz = np.linspace(1.060, -0.545, 14)
    x = np.interp(zz, sill[:, 2], sill[:, 0]) - 0.010
    K.floor_piece(soup, [(0, zz[0]), *zip(x, zz), (0, zz[-1])], 0.1500, 'satin_black')
    K.floor_piece(soup, [(0, 2.330), (0.40, 2.330), (0.56, 2.200), (0.56, 1.060), (0, 1.060)], 0.1500, 'satin_black')
    K.floor_piece(soup, [(0, -0.545), (float(x[-1]), -0.545), (0.985, -0.900), (0.985, -1.020), (0.52, -1.020), (0.52, -1.930), (0, -1.930)], 0.1520, 'satin_black')
    K.floor_piece(soup, [(0.56, 1.99), (0.93, 1.96), (0.93, 1.88), (0.56, 1.88)], 0.1500, 'satin_black')


def core(soup, L):
    """dark blocks inside the body: what is seen through its intakes, slots and wheel openings"""
    def o(x0, x1, y0, y1, z0, z1):
        top = np.array([(x0, y1, z0), (x0, y1, z1), (x1, y1, z1), (x1, y1, z0)])
        soup.add('u_seal', pk.slab(top, np.array([0, y0 - y1, 0]), back=True), group='under')

    o(-0.560, 0.560, 0.155, 0.520, 1.160, 2.200)
    o(-0.520, 0.520, 0.155, 0.700, -2.130, -0.620)
    for s in (1, -1):
        side = lambda x0, x1, *r: o(*sorted((s * x0, s * x1)), *r)
        side(0.555, 0.850, 0.155, 0.620, 0.760, 0.985)                      # behind it
        side(0.500, 0.800, 0.160, 0.660, -0.980, -0.560)                    # ahead of the rear wheel
        side(0.500, 0.790, 0.215, 0.640, -2.080, -1.900)                    # behind it
    # ahead of the front wheel: a wall out to a centimetre inside the skin
    y = np.linspace(0.240, 0.470, 9)
    x = np.min([B.seen(0 * y + z, np.maximum(y, 0.300), 'x', 1)[:, 0] for z in (1.900, 1.930, 1.965)], 0) - 0.012
    v = np.stack([np.concatenate([[0.5550], x, [0.5550]]), np.concatenate([[y[0]], y, [y[-1]]]), 0 * np.arange(11) + 1.965], 1)
    soup.add('u_seal', fk.facing(pk.slab(v, np.array([0, 0, -0.060]), 0.0, back=True), (0, 0, 1)), group='under', both=True)
    # behind the rear wheel: a curtain down from inside the bumper's lower edge
    q = L['stern_low'][:-20]
    n = unit(B.normal(q) * [1, 0, 1])
    soup.add('u_seal', fk.facing(pk.loft(np.array([q - n * 0.014 + [0, 0.030, 0], q - n * 0.012 - [0, 0.010, 0], q - n * 0.022 - [0, 0.160, 0]]), False, deg=60), (1, 0, -0.5)), group='under', both=True)


PARTS = {f.__name__: f for f in (wheels, liners, floor, core)}

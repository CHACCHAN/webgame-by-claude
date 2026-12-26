"""
The route bus of the city: a low floor, two doors on the kerb's side (in at the front, out in the middle), 10.50 × 2.49 × 3.0 m on a wheelbase of
5.30 m, two tyres a side behind. Passengers in it, its lamps on by night. Its operator, its colours and the numbers of its lines are invented.
"""
import math

import numpy as np

import fleet_kit as F
import fleet_parts as X
import fleet_people as P_
import panelkit as pk
from fleet_kit import fine, poly, sk
from fleet_looks import L as LOOKS, PICKS

FRONT, REAR, WHEEL, HEM = 2.80, -2.50, 0.478, 0.31
PLAN = [(0, 5.245), (0.50, 5.235), (0.85, 5.205), (1.02, 5.150), (1.13, 5.060), (1.195, 4.920), (1.228, 4.700), (1.2445, 4.30), (1.2445, -4.70), (1.235, -4.95), (1.205, -5.10), (1.13, -5.200),
        (0.95, -5.235), (0.50, -5.243), (0, -5.245)]
ROWS = [
    (0.270, (0.090, 0.045, 0.060)),
    (0.400, (0.012, 0.008, 0.008)),
    (0.600, (0.000, 0.000, 0.000)),
    (1.050, (0.000, 0.000, 0.000)),
    (1.300, (0.012, 0.004, 0.003)),
    (1.700, (0.045, 0.018, 0.010)),
    (2.460, (0.160, 0.052, 0.030)),
    (2.860, (0.290, 0.085, 0.085)),
    (3.060, (0.480, 0.140, 0.200)),
]
SHAPE = F.Shape(PLAN, ROWS,
                roof=[(5.10, 2.830), (4.60, 2.935), (4.00, 2.960), (3.20, 2.966), (2.40, 2.967), (1.20, 2.967), (0, 2.967), (-1.50, 2.967), (-3.00, 2.967), (-4.00, 2.966), (-4.70, 2.955), (-5.20, 2.905)],
                screen=[(1.00, 5.300), (1.60, 5.212), (2.10, 5.150), (2.50, 5.083), (2.90, 4.960)],
                arches=((FRONT, WHEEL, 0.555), (REAR, WHEEL, 0.555)), crown=0.045, bow=0.05, edge=0.130, cowl=0.012, corner=(0.88, 0.88))
LOW, HIGH, BAND = 1.330, 2.440, 0.985
LEFT, RIGHT = (3.440, 1.990, 0.540, -1.010, -2.200, -3.390, -4.580), (3.440, 1.990, 0.540, -0.910, -2.130, -3.355, -4.580)
DOORS = ((4.600, 3.630), (0.380, -0.860))


def windows(v, name, bays, chart, mirror):
    """a band of windows between two joints: posts, fixed panes and the ones over them that slide"""
    a, b = bays[0], bays[-1]
    dlo = poly([(a, LOW), (b, LOW), (b, HIGH), (a, HIGH)], 0.06, 0.02)
    panes, tints = [], []
    for z1, z0 in zip(bays[:-1], bays[1:]):
        z1, z0 = z1 - (0.022 if z1 == a else 0.050), z0 + (0.022 if z0 == b else 0.050)
        panes += [poly([(z1, LOW + 0.022), (z0, LOW + 0.022), (z0, 2.040), (z1, 2.040)], 0.030, 0.02), poly([(z1, 2.078), (z0, 2.078), (z0, HIGH - 0.026), (z1, HIGH - 0.026)], 0.030, 0.02)]
        tints += ['glass', 'glass']
    return v.window(name, dlo, panes, chart, tints, sash='rubber', both=False, mirror=mirror)


def build():
    f, r, s = (lambda *p: [('f', a, b) for a, b in p]), (lambda *p: [('r', a, b) for a, b in p]), (lambda *p: [('s', a, b) for a, b in p])
    S = SHAPE
    ln = S.line
    L = F.frame(S, [(0, 1.150), (0.50, 1.150), (0.90, 1.155), (1.095, 1.170)], [(1.105, 1.45), (1.090, 1.90), (1.060, 2.40), (1.020, 2.700)], rise=0.03,
                cant=[(1.085, 4.70), (1.098, 4.00), (1.100, 0), (1.098, -4.20), (1.080, -4.90), (1.03, -5.060)], tail_top=[(0.70, -5.110), (0.35, -5.122), (0, -5.126)])
    v = F.Car('bus', S, L, joints=(4.800, -4.880), hem=HEM)
    side = sk.Squeezed(sk.Around(0.0, 1.45, 1.05), 0.22)
    tone = ('green', BAND)
    line = lambda z1, z0, y: ln(s((z1, y), ((z1 + z0) / 2, y), (z0, y)), smooth=False)
    post = lambda z, y0, y1: ln(s((z, y0), (z, (y0 + y1) / 2), (z, y1)), smooth=False)

    def door(name, a, b):
        dlo = poly([(a, 0.375), (b, 0.375), (b, HIGH + 0.03), (a, HIGH + 0.03)], 0.05, 0.02)
        m = (a + b) / 2
        leaf = [poly([(p, 0.470), (q, 0.470), (q, HIGH - 0.050), (p, HIGH - 0.050)], 0.04, 0.02) for p, q in ((a - 0.045, m + 0.030), (m - 0.030, b + 0.045))]
        return v.window(name, dlo, leaf, side, ['glass', 'glass'], sash='trim', both=False, seams=[post(m, 0.38, HIGH + 0.02)])

    left = [door('door0', *DOORS[0]), door('door1', *DOORS[1]), windows(v, 'band0', LEFT[:3], side, False), windows(v, 'band1', LEFT[3:], side, False),
            v.window('quarter', q := poly([(4.985, 1.190), (4.700, 1.190), (4.700, 2.420), (4.860, 2.400)], 0.05, 0.02), [F.inset2(q, 0.022)], side, ['glass'], sash='rubber', both=False)]
    own = poly([(4.970, 1.120), (3.95, 1.120), (3.560, 1.190), (3.560, HIGH), (4.700, 2.420), (4.850, 2.370)], [0.05, 0.3, 0.05, 0.05, 0.08, 0.08], 0.02)
    right = [windows(v, 'band', RIGHT, side, True), v.window('own', own, [F.inset2(own, 0.022)], side, ['glass'], sash='rubber', both=False, mirror=True, seams=[post(4.15, 1.14, 2.42)])]
    flaps = [post(z, 0.33, BAND - 0.02) for z in (1.95, 1.05, -1.00, -1.60, -3.40, -4.30)]
    low = [line(4.62, 3.40, BAND), line(3.55, 0.45, BAND), line(-0.93, -4.88, BAND)]
    v.side(holes=left, seams=[*low, *flaps[:2], *flaps[2:]], tone=tone, both=False)
    v.side(holes=right, seams=[line(4.80, 0.0, BAND), line(0.0, -4.88, BAND), *flaps], tone=tone, both=False, mirror=True)
    # the line of gold over the green
    for z1, z0, m in ((4.80, 4.66, False), (3.57, 0.44, False), (-0.92, -4.87, False), (4.80, -4.87, True)):
        zz = np.linspace(z1, z0, max(3, int((z1 - z0) / X.n_(0.4, 1.2)) + 2))
        rows = [S.at_side(zz, np.full(len(zz), y)) + [0.0018, 0, 0] for y in (BAND + 0.012, BAND + 0.048)]
        v.add('gold', X.facing(pk.facet(np.array(rows).reshape(-1, 3), pk.grid_tris(2, len(zz)), 50), (1, 0, 0)), mirror=m)

    # ---- the front: bumper, two lamps a side, the big pane with the board behind its upper part
    lamp = ln(f((0.560, 0.915), (0.98, 0.920)) + s((4.990, 0.905), (4.900, 0.800)) + f((1.140, 0.690), (0.985, 0.655), (0.560, 0.650)), closed=True, r=0.05)
    mouth = ln(f((0, 0.590), (0.46, 0.590), (0.50, 0.555), (0.47, 0.420), (0, 0.410)), r=0.03)
    M_, LAMP = F.raw(0.003, 0.010), F.raw(0.0025, 0.010)
    round_ = lambda y: ln(f((0, y), (0.5, y), (0.95, y)) + s((5.05, y), (4.800, y)))
    p = v.front(holes=[[(lamp, LAMP)]], gaps=[(mouth, M_)], seams=[round_(BAND), ln(f((0, 0.640), (0.30, 0.640), (0.52, 0.640)), smooth=False)], tone=tone, stops=(BAND, 0.640))
    v.recess(p, LAMP, 0.09, 'lamp_grey', 'lamp_grey', to=(0.15, 0, -1), shrink=0.97)
    X.cover(v, X.CAP_F(v), lamp)
    for x, mat, bulb, q in ((0.685, 'mirror', 'bulb', 0.092), (0.880, 'mirror', 'bulb', 0.092), (1.045, 'amber', None, 0.062)):
        z = float(S.at_front(min(x + q, 1.12), 0.785)[2]) - 0.022
        X.bowl(v, (x, 0.785, z), (0.35 if bulb is None else 0.0, 0, 1), q, mat=mat, bulb=bulb)
    X.mouth(v, p, M_, mouth, 'slats')
    v.roof()
    v.windscreen(low=0.05)
    c = S.at_front(0.0, 2.560)
    X.box(v, 'trim', (0, 2.565, float(c[2]) - 0.075), (1.98, 0.32, 0.05), 0.01)
    X.picture(v, 'print_always', 'dest', (0, 2.560, float(c[2]) - 0.046), (1, 0, 0), (0, 1, 0), 1.60, 0.275, pick=PICKS['line'])
    # (the firm's name lies on the skin: a flat board of a metre sank into the sides' curve with its first letter)
    A, B = np.meshgrid(np.linspace(0, 1, 7), np.linspace(0, 1, 2), indexing='ij')
    P = S.at_front((A.ravel() - 0.5) * 0.62, 1.065 + (B.ravel() - 0.5) * 0.088)
    n = S.body.normal(P)
    v.add('letter', X.facing((P + n * 0.0018, n, pk.grid_tris(7, 2)), (0, 0, 1)), uv=X.on('busfirm', A.ravel(), B.ravel()))
    X.decal(v, 'busfirm', -2.9, 1.170, 1.10, 0.157)

    # ---- the tail: window, board, engine's louvre, the lamps one over the other
    glass = ln(r((0, 2.330), (0.86, 2.330), (0.930, 2.26), (0.960, 1.62), (0.90, 1.560), (0, 1.560)), r=0.06)
    hood = ln(r((0, 2.700), (0.560, 2.700), (0.560, 2.415), (0, 2.415)), r=0.03)
    vent = ln(r((0, 1.180), (0.72, 1.180), (0.72, 0.900), (0, 0.900)), r=0.03)
    lamp = ln(r((0.985, 1.345), (1.150, 1.345), (1.165, 0.800), (0.985, 0.800)), closed=True, r=0.025)
    R_, H_, V_, T_ = F.raw(0.003, 0.012), F.raw(0.003, 0.012), F.raw(0.003, 0.012), F.raw(0.0025, 0.010)
    lid = ln(r((0, 1.420), (0.86, 1.420), (0.90, 1.38), (0.90, 0.66), (0.86, 0.62), (0, 0.62)), r=0.04)
    p = v.tail(holes=[[(lamp, T_)]], gaps=[(vent, V_), (glass, R_), (hood, H_)], seams=[lid, ln(r((0, BAND), (0.5, BAND), (0.95, BAND)) + s((-5.05, BAND), (-4.880, BAND)))], tone=tone, stops=(BAND,))
    X.tail_window(v, glass, tint='glass', wiper=False)
    X.tail_window(v, hood, tint='glass', wiper=False, low=0.02, wide=0.02)
    X.picture(v, 'print_always', 'behind', S.at_tail(0.0, 2.557) + [0, 0, 0.040], (-1, 0, 0), (0, 1, 0), 0.94, 0.235, pick=PICKS['line2'])
    X.mouth(v, p, V_, vent, 'slats', to=1)
    X.tail_lamp(v, p, T_, lamp, parts=(('red_on', 0.0, 0.42, 'prisms'), ('amber', 0.44, 0.68, 'ribs'), ('clear', 0.70, 1.0, 'ribs')))
    for x, y, w, h, mat in ((0.970, 2.575, 0.14, 0.05, 'red_stop'), (1.050, 0.590, 0.11, 0.055, 'reflex')):
        q = S.at_tail(x, y)
        X.box(v, mat, q, (w, h, 0.016), 0.005, both=True)
    X.plates(v, front=(0.0, 0.500), rear=(0.0, 0.790), kind='green')

    # ---- wheels, the dark below, mirrors, wipers
    X.wheels(v, (FRONT, REAR), 1.075, WHEEL, 0.275, kind='steel', rim=0.62, rear=1.080)
    X.houses(v, None, WHEEL, inner=0.80)
    X.floor(v, HEM)
    for x, turn in ((0.98, -10),):
        q = S.at_front(x, 2.62)
        for k in (1, -1):
            c = q * [k, 1, 1] + [k * 0.20, -0.36, 0.24]
            v.add('trim', pk.tube(np.array([q * [k, 1, 1], q * [k, 1, 1] + [k * 0.13, 0.05, 0.16], c + [0, 0.17, 0]]), 0.018, X.n_(8, 5)))
            i0 = len(v.soup.items)
            X.shell(v, c * [k, 1, 1], (0.20, 0.36, 0.10), 'trim', turn=turn)
            keep = v.soup.items[i0:]
            del v.soup.items[i0:]
            v.soup.items += keep[(0 if k > 0 else 1)::2]
    X.wipers(v, reach=0.80, x=(0.95, 0.05), lift=0.03)
    X.CROWD[0] = True
    inside(v)
    X.CROWD[0] = False
    return v


def inside(v):
    """floor, walls, ceiling with its lamps, seats, poles and straps, those who ride and the driver; all of it lit by night"""
    i0 = len(v.soup.items)
    S, box = v.s, lambda mat, x0, x1, y0, y1, z0, z1, r=0.01, **k: X.box(v, mat, ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (x1 - x0, y1 - y0, z1 - z0), r, **k)
    # (the wheels stand in houses of their own: the walls begin over those)
    over = lambda c: (np.abs(c - FRONT) < 0.60) | (np.abs(c - REAR) < 0.60)
    zz = np.unique(np.concatenate([np.linspace(-5.0, 4.98, X.n_(16, 8)), [w + d for w in (FRONT, REAR) for d in (-0.60, 0.60)]]))
    half = lambda y: S.at_side(np.clip(zz, -4.8, 4.75), np.full(len(zz), y))[:, 0]
    # the walls up to the windows; none before the doors
    for k in (1, -1):
        rows = np.array([np.column_stack([k * (half(max(y, 0.45)) - inn), np.full(len(zz), y), zz]) for y, inn in ((0.36, 0.07), (1.06, 0.06), (LOW - 0.01, 0.045))])
        T = pk.grid_tris(3, len(zz))
        T = T[~(over(zz[T % len(zz)].mean(1)) & (T < 2 * len(zz)).all(1) & (T < len(zz)).any(1))]
        if k > 0:
            c = zz[T % len(zz)].mean(1)
            T = T[~(((c > 3.6) & (c < 4.6)) | ((c > -0.9) & (c < 0.4)))]
        v.add('lining', X.facing(pk.facet(rows.reshape(-1, 3), T, 50), (-k, 0, 0)))
    for z0, z1, y in ((FRONT + 0.6, 5.0, 0.36), (-1.05, FRONT - 0.6, 0.36), (REAR + 0.6, -1.05, 0.66), (-4.95, REAR - 0.6, 0.66)):
        box('floor_grey', -1.17, 1.17, 0.30, y, z0, z1)
    for z, y in ((FRONT, 0.36), (REAR, 0.66)):
        box('floor_grey', -0.79, 0.79, 0.30, y, z - 0.6, z + 0.6)
        box('cabin_grey', 0.60, 0.79, 0.36, 1.06, z - 0.6, z + 0.6, both=True), box('cabin_grey', 0.60, 1.17, 1.045, 1.075, z - 0.6, z + 0.6, both=True)
    xs = np.linspace(-1.08, 1.08, 7)
    G = np.array([[[x, 2.50 - 0.05 * (x / 1.08) ** 4, z] for x in xs] for z in (4.80, -4.95)])
    v.add('lining', X.facing(pk.facet(G.reshape(-1, 3), pk.grid_tris(2, 7), 60), (0, -1, 0)))
    for x in (0.62,):
        box('tube', x - 0.05, x + 0.05, 2.455, 2.485, -4.6, 3.4, both=True)
    # windowsills up to the ceiling between the posts, seen from outside as the far side's frames
    # (those over the rear wheels sit on their houses: lower, one saw blue cushions over the tyre from the street)
    high = lambda z: 1.17 if abs(z - REAR) < 0.65 else 1.02 if z < -1 else 0.82
    seats = [(x, z, high(z)) for z in (-1.45, -2.25, -3.05, -3.85) for x in (-0.93, -0.48, 0.48, 0.93)] + [(x, -4.55, 1.05) for x in (-0.92, -0.46, 0.0, 0.46, 0.92)] + [(-0.90, z, 0.82) for z in (1.75, 0.95, 0.15, -0.65)] + [(0.90, 1.25, 0.82)]
    a = math.radians(-12)
    for x, z, y in seats:
        X.cushion(v, 'seat_blue', (x, y - 0.06, z + 0.10), (0.43, 0.10, 0.42), -4)
        X.cushion(v, 'seat_blue', (x, y + 0.27, z - 0.17), (0.43, 0.56, 0.09), -12)
        X.box(v, 'cabin', (x, y - 0.30, z + 0.05), (0.10, 0.44, 0.24), 0.01)
        X.box(v, 'pole', (x, y + 0.57, z - 0.235), (0.40, 0.03, 0.03), 0.012)
    n = X.n_(8, 5)
    for x, z in ((0.62, 2.1), (0.62, 0.55), (0.62, -0.98), (0.30, -1.5), (0.30, -3.1)):
        v.add('pole', pk.tube(np.array([[x, 0.4, z], [x, 2.46, z]]), 0.016, n), both=True)
    v.add('pole', pk.tube(np.array([[0.62, 2.05, 3.3], [0.62, 2.05, -1.4]]), 0.014, n), both=True)
    if fine():
        for k in range(16):
            X.box(v, 'satin', (0.62, 1.95, 3.1 - 0.28 * k), (0.012, 0.18, 0.02), 0.003, both=True)
            v.add('cover_white', pk.lathe([(0.052, 0.006), (0.040, 0.010), (0.034, 0.0), (0.040, -0.010), (0.052, -0.006)], (0.62, 1.825, 3.1 - 0.28 * k), (0, 0, 1), 12), both=True)
    who = ((-0.93, -1.45, 25), (0.93, -1.45, -20), (0.48, -2.25, 0), (-0.93, -3.05, 60), (-0.48, -3.05, -8), (0.93, -3.85, 0), (-0.46, -4.55, 10), (0.92, -4.55, -35), (-0.90, 1.75, 40), (-0.90, 0.15, 5), (0.90, 1.25, -50))
    for k, (x, z, yaw) in enumerate(who):
        P_.passenger(v, (x, high(z) + 0.02, z + 0.06), pick=('dress', 'dress2', 'dress3')[k % 3], mat=f'cloth{k % 6}', yaw=yaw, hair='hair_grey' if k in (0, 6) else 'hair', long=k % 3 == 1, nod=22 if k % 4 == 2 else 5, mask=k % 5 == 3)
    for k, (x, z, yaw) in enumerate(((0.38, 1.55, 80), (-0.34, 0.42, -95), (0.30, -0.55, 100))):
        P_.standing(v, (x, 0.36, z), yaw, f'cloth{(k * 2 + 1) % 6}', long=k == 1, strap=(0.62 if x > 0 else -0.62, 1.80, z + 0.1))
    # the driver's place
    X.seat(v, -0.72, 3.72, 0.66, 'cabin', w=0.48, high=0.66)
    P_.driver(v, (-0.72, 1.02, 3.76), wheel=(-0.72, 1.18, 4.32), mat='uniform', pick=None, gloves=True)
    box('cabin_grey', -1.15, -0.30, 0.40, 1.95, 3.40, 3.44)
    X.steering(v, (-0.72, 1.18, 4.32), 0.225, 30)
    rows = np.array([[[x, y, z] for x in np.linspace(-1.15, 0.0, 6)] for y, z in ((1.14, 4.98), (1.16, 4.72), (1.08, 4.56), (0.84, 4.54), (0.36, 4.70))])
    v.add('cabin', X.facing(pk.facet(rows.reshape(-1, 3), pk.grid_tris(5, 6), 40), (0, 0.6, -1)))
    box('cabin_grey', 0.02, 0.24, 0.40, 1.25, 4.20, 4.50, 0.02)
    q = S.at_side(2.83, 2.22)
    X.picture(v, 'print_always', 'aside', q - [0.045, 0, 0], (0, 0, -1), (0, 1, 0), 0.95, 0.30, pick=PICKS['line2'])
    for it in v.soup.items[i0:]:
        if it['mat'] + '_lit' in LOOKS:
            it['mat'] += '_lit'


PAINT = (0.72, 0.70, 0.60)

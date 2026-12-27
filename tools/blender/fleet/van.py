"""
The big van: 4.70 × 1.70 × 1.98 m, wheelbase 2.57 m; the driver over the front wheels, an upright nose, long flat sides, a sliding door on the kerb
side: craftsmen, film crews, hotels. Own design.
"""
import numpy as np

import fleet_kit as F
import fleet_parts as X
from fleet_kit import poly, sk
from fleet_looks import PICKS

AXLES, WHEEL, TRACK, HEM = (1.3175, -1.2525), 0.330, 0.735, 0.24
PLAN = [(0, 2.3475), (0.30, 2.338), (0.52, 2.31), (0.66, 2.255), (0.755, 2.16), (0.805, 2.03), (0.830, 1.82), (0.843, 1.40), (0.8475, 0.80), (0.8475, -1.60), (0.843, -2.00), (0.826, -2.20), (0.785, -2.295),
        (0.70, -2.332), (0.50, -2.343), (0.25, -2.347), (0, -2.3475)]
ROWS = [
    (0.210, (0.070, 0.065, 0.060)),
    (0.300, (0.025, 0.028, 0.020)),
    (0.420, (0.004, 0.008, 0.004)),
    ((0.660, 0.700, 0.700), (0.002, 0.002, 0.002)),
    ((0.860, 0.900, 0.900), (0.020, 0.003, 0.003), (0, 0.5, 0), 0.012),
    ((1.000, 1.050, 1.050), (0.060, 0.012, 0.010)),
    ((1.120, 1.160, 1.160), (0.122, 0.026, 0.020)),
    (1.450, (0.360, 0.062, 0.040)),
    (1.780, (0.600, 0.108, 0.075)),
    (1.980, (0.750, 0.160, 0.125)),
]
SHAPE = F.Shape(PLAN, ROWS,
                roof=[(1.70, 1.800), (1.30, 1.905), (0.80, 1.955), (0, 1.975), (-1.20, 1.975), (-2.35, 1.945)],
                screen=[(1.00, 2.312), (1.12, 2.222), (1.50, 1.935), (1.75, 1.740), (1.90, 1.615), (2.00, 1.520)],
                arches=((AXLES[0], WHEEL, 0.372), (AXLES[1], WHEEL, 0.372)), crown=0.050, bow=0.12, edge=0.060, cowl=0.012)
BUMPER = 0.610


def build():
    f, r, s = (lambda *p: [('f', a, b) for a, b in p]), (lambda *p: [('r', a, b) for a, b in p]), (lambda *p: [('s', a, b) for a, b in p])
    S = SHAPE
    ln = S.line
    L = F.frame(S, [(0, 1.128), (0.30, 1.128), (0.55, 1.128), (0.735, 1.130)], [(0.722, 1.30), (0.692, 1.55), (0.650, 1.775)], cant=[(0.660, 1.35), (0.670, 0.60), (0.670, -1.40), (0.658, -2.05), (0.645, -2.170)],
                tail_top=[(0.45, -2.188), (0.20, -2.196), (0, -2.198)])
    v = F.Car('van', S, L, joints=(2.020, -2.030), hem=HEM)
    side = sk.Squeezed(sk.Around(0.0, 1.05, 0.80), 0.50)
    a = poly([(1.950, 1.165), (1.020, 1.150), (1.020, 1.725), (1.420, 1.735), (1.560, 1.690)], [0.05, 0.03, 0.03, 0.08, 0.10])
    pa = poly([(1.895, 1.182), (1.036, 1.166), (1.036, 1.709), (1.415, 1.718), (1.545, 1.677)], [0.04, 0.02, 0.02, 0.07, 0.09])
    b = poly([(0.820, 1.165), (-0.460, 1.165), (-0.460, 1.690), (0.820, 1.700)], 0.05)
    c = poly([(-0.640, 1.165), (-1.950, 1.170), (-1.930, 1.670), (-0.640, 1.690)], [0.05, 0.06, 0.06, 0.05])
    inn = lambda q: F.inset2(q, 0.016)
    holes = [v.window('front', a, [pa], side, ['glass'], sash='rubber'), v.window('slide', b, [inn(b)], side, ['glass_dark'], sash='rubber'), v.window('quarter', c, [inn(c)], side, ['glass_dark'], sash='rubber')]
    d1 = ln(s((1.960, 1.140), (1.955, 0.90), (1.890, 0.740), (1.700, 0.712), (0.930, 0.700), (0.930, 1.720), (0.980, 1.790), (1.40, 1.800)), r=0.05)
    d2 = ln(s((0.930, 0.700), (0.900, 0.345), (0.830, 0.300), (-0.46, 0.300), (-0.550, 0.350), (-0.550, 1.720), (-0.500, 1.765), (0.880, 1.775)), r=0.05)
    rail = ln(s((-0.56, 1.075), (-2.020, 1.075)), smooth=False)
    flap = ln(s((0.780, 0.780), (0.780, 0.930), (0.630, 0.930), (0.630, 0.780)), r=0.025, closed=True)
    v.side(holes=holes, seams=[d1, d2, rail, np.vstack([flap, flap[:1]]), v.to_arch(0, BUMPER), v.to_arch(1, 0.535)], tone=('trim_grey', lambda C: (C[:, 1] < np.where(C[:, 2] > 0, BUMPER, 0.535)) & ((C[:, 2] > AXLES[0]) | (C[:, 2] < AXLES[1]))))

    lamp = ln(f((0.480, 1.000), (0.640, 1.000), (0.735, 0.975), (0.745, 0.830), (0.640, 0.775), (0.485, 0.770)), closed=True, r=0.030)
    grille = ln(f((0, 0.985), (0.430, 0.985), (0.458, 0.880), (0.430, 0.780), (0, 0.776)), r=0.02)
    mouth = ln(f((0, 0.500), (0.46, 0.500), (0.500, 0.465), (0.470, 0.385), (0, 0.375)), r=0.03)
    G, M_, LAMP = F.raw(0.003, 0.010), F.raw(0.003, 0.010), F.raw(0.0025, 0.010)
    low = ln(f((0, BUMPER), (0.35, BUMPER), (0.62, BUMPER)) + s((2.12, BUMPER), (2.020, BUMPER)))
    p = v.front(holes=[[(lamp, LAMP)]], gaps=[(grille, G), (mouth, M_)], seams=[low], tone=('trim_grey', BUMPER), stops=(BUMPER,))
    X.head_lamp(v, p, LAMP, lamp, kind='bowl', deep=0.065)
    X.grille(v, p, G, grille, bars=3, mat='satin')
    X.mouth(v, p, M_, mouth, 'slats')
    v.roof()
    v.windscreen(low=0.06)

    glass = ln(r((0, 1.720), (0.50, 1.715), (0.610, 1.675), (0.640, 1.230), (0.600, 1.175), (0, 1.168)), r=0.05)
    lamp = ln(r((0.700, 1.130), (0.768, 1.125), (0.782, 0.760), (0.705, 0.745)), closed=True, r=0.020)
    gate = ln(r((0, 1.850), (0.56, 1.835), (0.650, 1.780), (0.682, 1.200), (0.682, 0.620), (0.640, 0.570), (0, 0.565)), r=0.04)
    R_, T_ = F.raw(0.003, 0.012), F.raw(0.0025, 0.010)
    low = ln(r((0, 0.535), (0.40, 0.535), (0.70, 0.535)) + s((-2.25, 0.535), (-2.030, 0.535)))
    p = v.tail(holes=[[(lamp, T_)]], gaps=[(glass, R_)], seams=[gate, low], tone=('trim_grey', 0.535), stops=(0.535,))
    X.tail_window(v, glass)
    X.tail_lamp(v, p, T_, lamp)

    X.wheels(v, AXLES, TRACK, WHEEL, 0.195, kind='steel', rim=0.60)
    X.houses(v, AXLES, WHEEL)
    X.floor(v, HEM)
    X.handle(v, 1.060, 0.985, mat='trim')
    X.handle(v, 0.780, 0.985, mat='trim')
    X.plates(v, front=(0.0, 0.660), rear=(0.0, 0.830))
    X.behind(v, reflex=(0.680, 0.450), stop=(1.786, 0.20), pipe=(-0.52, 0.235))
    X.tail_dress(v, bar=(0.955, 0.24, 0.034, 'paint'), badge=1.085, name=(0.50, 0.720, 'name6', 0.18), eco=(-0.50, 1.250))
    X.door_mirror(v, 1.830, 1.230, size=(0.19, 0.26, 0.09), mat='trim', out=0.12, indicator=False)
    X.decal(v, 'trade', 0.10, 0.900, 0.62, 0.186, PICKS['trade'])
    X.wipers(v, reach=0.60, x=(0.60, -0.06))
    v.belt = 1.14
    X.cabin(v, floor=0.62, front=1.20, rear=0.10, wheel=(0.36, 1.10, 1.54), dash=(1.12, 1.68), seat_mat='seat_grey', back=-2.05)
    return v


PAINT = (0.66, 0.67, 0.66)

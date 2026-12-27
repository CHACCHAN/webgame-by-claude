"""
The kei van: 3.40 × 1.48 × 1.89 m, wheelbase 2.43 m; the box of every baker, plumber and parcel firm: a stub of a nose, bumpers and mirrors of
unpainted plastic, steel wheels, windows with a bar before them. Own design.
"""
import numpy as np

import fleet_kit as F
import fleet_parts as X
from fleet_kit import poly, sk
from fleet_looks import PICKS

AXLES, WHEEL, TRACK, HEM = (1.1375, -1.2925), 0.268, 0.648, 0.205
PLAN = [(0, 1.6975), (0.25, 1.692), (0.44, 1.672), (0.57, 1.625), (0.655, 1.54), (0.700, 1.42), (0.722, 1.24), (0.733, 0.95), (0.7375, 0.50), (0.7375, -1.10), (0.734, -1.42), (0.718, -1.57), (0.680, -1.645),
        (0.61, -1.680), (0.42, -1.693), (0.20, -1.697), (0, -1.6975)]
ROWS = [
    (0.170, (0.060, 0.055, 0.050)),
    (0.250, (0.020, 0.022, 0.016)),
    (0.360, (0.002, 0.006, 0.002)),
    ((0.580, 0.620, 0.620), (0.002, 0.002, 0.002)),
    ((0.740, 0.800, 0.800), (0.012, 0.004, 0.004), (0, 0.7, 0), 0.010),
    ((0.900, 0.930, 0.930), (0.045, 0.012, 0.012)),
    ((1.020, 1.020, 1.020), (0.100, 0.024, 0.022)),
    (1.350, (0.220, 0.060, 0.045)),
    (1.700, (0.330, 0.100, 0.080)),
    (1.900, (0.420, 0.140, 0.115)),
]
SHAPE = F.Shape(PLAN, ROWS,
                roof=[(0.90, 1.740), (0.60, 1.800), (0.10, 1.865), (-0.50, 1.885), (-1.20, 1.875), (-1.70, 1.845)],
                screen=[(0.95, 1.385), (1.05, 1.315), (1.30, 1.120), (1.55, 0.910), (1.72, 0.755), (1.90, 0.570)],
                bonnet=[(1.75, 0.945), (1.60, 0.990), (1.45, 1.025), (1.30, 1.050), (1.10, 1.070)],
                arches=((AXLES[0], WHEEL, 0.302), (AXLES[1], WHEEL, 0.302)), crown=0.055, bow=0.15, edge=0.055, cowl=0.012)
BUMPER = 0.560


def build():
    f, r, s = (lambda *p: [('f', a, b) for a, b in p]), (lambda *p: [('r', a, b) for a, b in p]), (lambda *p: [('s', a, b) for a, b in p])
    S = SHAPE
    ln = S.line
    L = F.frame(S, 0.642, [(0.634, 1.20), (0.610, 1.45), (0.574, 1.695)], cant=[(0.585, 0.45), (0.592, 0), (0.592, -0.90), (0.576, -1.42), (0.558, -1.530)], tail_top=[(0.40, -1.550), (0.20, -1.558), (0, -1.560)],
                bonnet_side=[(0.655, 1.40), (0.640, 1.49), (0.606, 1.545)], bonnet_front=[(0, 1.640), (0.25, 1.632), (0.46, 1.604)])
    v = F.Car('keivan', S, L, joints=(1.456, -1.606), hem=HEM)
    side = sk.Squeezed(sk.Around(0.0, 0.98, 0.80), 0.55)
    # three windows by themselves in painted frames, black rubber round each
    a = poly([(1.110, 1.060), (0.165, 1.045), (0.165, 1.680), (0.500, 1.680), (0.655, 1.625)], [0.04, 0.03, 0.03, 0.08, 0.10])
    pa = poly([(1.060, 1.076), (0.181, 1.061), (0.181, 1.664), (0.495, 1.664), (0.640, 1.612)], [0.03, 0.02, 0.02, 0.07, 0.09])
    b = poly([(0.030, 1.050), (-0.760, 1.055), (-0.760, 1.680), (0.030, 1.680)], 0.05)
    c = poly([(-0.890, 1.060), (-1.450, 1.075), (-1.440, 1.640), (-1.380, 1.672), (-0.890, 1.680)], [0.05, 0.06, 0.06, 0.06, 0.05])
    inn = lambda q: F.inset2(q, 0.016)
    holes = [v.window('front', a, [pa], side, ['glass'], sash='rubber'), v.window('slide', b, [inn(b)], side, ['glass_dark'], sash='rubber'), v.window('quarter', c, [inn(c)], side, ['glass_dark'], sash='rubber')]
    d1 = ln(s((1.000, 1.035), (1.000, 0.80), (0.945, 0.55), (0.815, 0.355), (0.76, 0.295), (0.18, 0.292), (0.098, 0.330), (0.098, 1.690), (0.140, 1.735), (0.50, 1.735)), r=0.05)
    d2 = ln(s((0.098, 0.330), (0.050, 0.292), (-0.74, 0.292), (-0.850, 0.370), (-0.825, 0.70), (-0.825, 1.700), (-0.775, 1.742), (0.140, 1.742)), r=0.06)
    rail = ln(s((-0.84, 0.965), (-1.56, 0.970)), smooth=False)
    flap = ln(s((-1.13, 0.720), (-1.13, 0.850), (-1.27, 0.850), (-1.27, 0.720)), r=0.025, closed=True)
    end = ln(s((-1.560, BUMPER), (-1.606, BUMPER)), smooth=False)
    v.side(holes=holes, seams=[d1, d2, rail, np.vstack([flap, flap[:1]])])

    lamp = ln(f((0.415, 0.878), (0.560, 0.882)) + s((1.545, 0.868), (1.505, 0.850), (1.525, 0.720)) + f((0.590, 0.690), (0.425, 0.685)), closed=True, r=0.030)
    grille = ln(f((0, 0.800), (0.345, 0.803), (0.372, 0.770), (0.345, 0.730), (0, 0.726)), r=0.02)
    mouth = ln(f((0, 0.440), (0.40, 0.440), (0.440, 0.405), (0.410, 0.340), (0, 0.330)), r=0.03)
    G, M_, LAMP = F.raw(0.003, 0.010), F.raw(0.003, 0.010), F.raw(0.0025, 0.010)
    low = ln(f((0, BUMPER), (0.35, BUMPER), (0.55, BUMPER)) + s((1.52, BUMPER), (1.456, BUMPER)))
    p = v.front(holes=[[(lamp, LAMP)]], gaps=[(grille, G), (mouth, M_)], seams=[low], tone=('trim_grey', BUMPER), stops=(BUMPER,))
    X.head_lamp(v, p, LAMP, lamp, kind='bowl', deep=0.060)
    X.grille(v, p, G, grille, bars=1, mat='trim')
    X.mouth(v, p, M_, mouth, 'slats')
    v.bonnet()
    v.roof()
    v.windscreen()

    glass = ln(r((0, 1.650), (0.44, 1.645), (0.535, 1.610), (0.560, 1.170), (0.520, 1.115), (0, 1.108)), r=0.05)
    lamp = ln(r((0.606, 1.000), (0.678, 0.995), (0.688, 0.655), (0.610, 0.640)), closed=True, r=0.018)
    gate = ln(r((0, 1.770), (0.48, 1.755), (0.565, 1.705), (0.590, 1.150), (0.590, 0.610), (0.560, 0.575), (0, 0.572)), r=0.04)
    R_, T_ = F.raw(0.003, 0.012), F.raw(0.0025, 0.010)
    low = ln(r((0, 0.545), (0.40, 0.545), (0.62, 0.545)) + s((-1.640, 0.545), (-1.606, 0.545)))
    p = v.tail(holes=[[(lamp, T_)]], gaps=[(glass, R_)], seams=[gate, low], tone=('trim_grey', 0.545), stops=(0.545,))
    X.tail_window(v, glass, tint='glass')
    X.tail_lamp(v, p, T_, lamp, parts=(('red_on', 0.0, 0.40, 'prisms'), ('amber', 0.42, 0.70, 'ribs'), ('clear', 0.72, 1.0, 'ribs')))

    X.wheels(v, AXLES, TRACK, WHEEL, 0.145, kind='steel', rim=0.62)
    X.houses(v, AXLES, WHEEL, inner=0.42)
    X.floor(v, HEM)
    for z in (0.22, -0.02):
        X.handle(v, z, 0.900, long=0.15, mat='trim')
    X.plates(v, front=(0.0, 0.590), rear=(0.0, 0.800), kind='yellow')
    X.behind(v, reflex=(0.580, 0.470), stop=(1.710, 0.18))
    X.tail_dress(v, bar=(0.922, 0.22, 0.030, 'paint'), badge=1.030, name=(0.42, 0.700, 'name7', 0.15))
    X.door_mirror(v, 0.960, 1.120, size=(0.16, 0.19, 0.08), mat='trim', indicator=False)
    X.decal(v, 'trade', 0.52, 0.700, 0.44, 0.132, PICKS['trade'])
    X.wipers(v, reach=0.48, x=(0.46, -0.10))
    v.belt = 1.04
    X.cabin(v, floor=0.40, front=0.40, rear=-0.52, wheel=(0.31, 0.93, 0.76), dash=(1.02, 1.00), seat_mat='seat_grey', bench=False, back=-1.50)
    # what it carries: boxes, a crate
    for x, y, z, w, h, d, m in ((-0.30, 0.62, -0.75, 0.55, 0.42, 0.60, 'carton'), (0.28, 0.58, -0.62, 0.45, 0.34, 0.45, 'carton'), (0.25, 0.90, -0.70, 0.42, 0.28, 0.40, 'carton'), (-0.25, 0.60, -1.22, 0.60, 0.36, 0.38, 'crate')):
        X.box(v, m, (x, y - 0.02, z), (w, h, d), 0.008)
    return v


PAINT = (0.66, 0.67, 0.66)

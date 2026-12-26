"""
The saloon: 4.72 × 1.80 × 1.46 m, wheelbase 2.78 m; bonnet, cabin, boot. Own design; proportions as such cars have. As `cab.py` it is the
older kind of taxi.
"""
import numpy as np

import fleet_kit as F
import fleet_parts as X
from fleet_kit import poly, sk
from fleet_looks import PICKS

AXLES, WHEEL, TRACK, HEM = (1.420, -1.355), 0.325, 0.775, 0.18
BUMPER = 0.500
PLAN = [(0, 2.360), (0.25, 2.350), (0.46, 2.312), (0.63, 2.235), (0.755, 2.11), (0.835, 1.92), (0.875, 1.66), (0.893, 1.25), (0.900, 0.60), (0.900, -0.70), (0.890, -1.35), (0.865, -1.80), (0.815, -2.08),
        (0.725, -2.235), (0.60, -2.310), (0.40, -2.345), (0.20, -2.357), (0, -2.360)]
ROWS = [
    (0.150, (0.110, 0.085, 0.090)),
    (0.225, (0.045, 0.038, 0.035)),
    (0.360, (0.006, 0.012, 0.008)),
    ((0.540, 0.570, 0.570), (0.004, 0.005, 0.002)),
    ((0.680, [(1.9, 0.75), (0, 0.80), (-1.9, 0.86)], 0.800), (0.022, 0.003, 0.012), (0, 0.85, 0.3), 0.010),
    ((0.780, 0.875, 0.920), (0.055, 0.022, 0.035)),
    ((0.900, 0.955, 1.000), (0.130, 0.045, 0.080)),
    (1.150, (0.280, 0.135, 0.180)),
    (1.350, (0.400, 0.225, 0.290)),
    (1.480, (0.500, 0.300, 0.370)),
]
SHAPE = F.Shape(PLAN, ROWS,
                roof=[(0.60, 1.360), (0.20, 1.432), (-0.25, 1.462), (-0.75, 1.450), (-1.15, 1.405), (-1.50, 1.330)],
                screen=[(0.85, 1.360), (0.95, 1.185), (1.10, 0.930), (1.25, 0.675), (1.38, 0.445), (1.50, 0.210)],
                bonnet=[(2.40, 0.710), (2.20, 0.775), (1.90, 0.835), (1.60, 0.878), (1.30, 0.915), (1.00, 0.940)],
                back=[(0.90, -1.870), (1.00, -1.700), (1.15, -1.455), (1.30, -1.200), (1.40, -1.020), (1.50, -0.840)],
                boot=[(-2.40, 0.920), (-2.20, 0.962), (-2.00, 0.987), (-1.80, 1.007), (-1.50, 1.030)],
                arches=((AXLES[0], WHEEL, 0.362), (AXLES[1], WHEEL, 0.362)), crown=0.055, bow=0.16, edge=0.065, cowl=0.012)


def build(id='saloon', taxi=False):
    f, r, s = (lambda *p: [('f', a, b) for a, b in p]), (lambda *p: [('r', a, b) for a, b in p]), (lambda *p: [('s', a, b) for a, b in p])
    S = SHAPE
    ln = S.line
    L = F.frame(S, 0.735, [(0.712, 1.04), (0.665, 1.18), (0.605, 1.325)], cant=[(0.610, 0.20), (0.614, -0.30), (0.604, -0.80), (0.578, -1.055)], tail_top=[(0.46, -2.232), (0.25, -2.270), (0, -2.283)],
                bonnet_side=[(0.758, 1.35), (0.755, 1.65), (0.735, 1.93), (0.690, 2.085)], bonnet_front=[(0, 2.285), (0.25, 2.272), (0.48, 2.222)],
                rear=dict(top=0.018, pillar=[(0.625, 1.24), (0.672, 1.12), (0.700, 1.02)], side=[(0.712, -1.80), (0.700, -1.98), (0.645, -2.140)]))
    v = F.Car(id, S, L, joints=(1.798, -1.735), hem=HEM)
    side = sk.Squeezed(sk.Around(0.0, 0.80, 0.80), 0.55)
    dlo = poly([(0.985, 0.960), (0.20, 0.948), (-0.90, 0.965), (-1.30, 0.985), (-1.36, 1.030), (-1.12, 1.215), (-0.85, 1.315), (-0.30, 1.348), (0.22, 1.335), (0.42, 1.285)], [0.03, 0.3, 0.3, 0.05, 0.05, 0.2, 0.2, 0.4, 0.12, 0.12])
    front = poly([(0.930, 0.975), (-0.022, 0.964), (-0.022, 1.328), (0.210, 1.319), (0.400, 1.272)], [0.02, 0.02, 0.02, 0.08, 0.10])
    rear = poly([(-0.112, 0.966), (-0.900, 0.980), (-0.900, 1.278), (-0.620, 1.316), (-0.112, 1.331)], [0.02, 0.02, 0.02, 0.3, 0.02])
    quarter = poly([(-0.955, 0.983), (-1.275, 0.998), (-1.318, 1.030), (-1.105, 1.195), (-0.955, 1.258)], [0.02, 0.03, 0.03, 0.15, 0.02])
    cut_ = lambda z: ln(s((z, 0.93), (z, 1.10), (z, 1.38)), smooth=False)
    hole = v.window('side', dlo, [front, rear, quarter], side, ['glass', 'glass', 'glass'] if taxi else ['glass', 'glass_dark', 'glass_dark'], seams=[cut_(-0.067)])
    d1 = ln(s((1.015, 0.935), (1.030, 0.78), (1.005, 0.52), (0.935, 0.32), (0.87, 0.262), (0.02, 0.262), (-0.065, 0.300), (-0.065, 0.945)), r=0.07)
    d2 = ln(s((-0.065, 0.300), (-0.120, 0.262), (-0.80, 0.262), (-0.905, 0.340), (-1.00, 0.55), (-1.09, 0.80), (-1.110, 0.965)), r=0.09)
    flap = ln(s((-1.47, 0.745), (-1.47, 0.885), (-1.62, 0.890), (-1.62, 0.750)), r=0.03, closed=True)
    # (the older taxi's bumpers are plain grey plastic up to here)
    grey = lambda C: (C[:, 1] < BUMPER) & ((C[:, 2] > AXLES[0]) | (C[:, 2] < AXLES[1]))
    v.side(holes=[hole], seams=[d1, d2, np.vstack([flap, flap[:1]]), *v.bumper(0.600, 0.610), *([v.to_arch(0, BUMPER), v.to_arch(1, BUMPER)] if taxi else [])], **(dict(tone=('trim_grey', grey)) if taxi else {}))
    X.bright(v, hole, whole=True)

    lamp = ln(f((0.465, 0.722), (0.660, 0.740)) + s((1.950, 0.770), (1.830, 0.782), (1.850, 0.722)) + f((0.725, 0.645), (0.490, 0.640)), closed=True, r=0.025)
    grille = ln(f((0, 0.708), (0.400, 0.712), (0.430, 0.600), (0.385, 0.545), (0, 0.535)), r=0.02)
    mouth = ln(f((0, 0.395), (0.54, 0.395), (0.620, 0.350), (0.560, 0.290), (0, 0.275)), r=0.03)
    G, M_, LAMP = F.raw(0.003, 0.010), F.raw(0.003, 0.010), F.raw(0.0025, 0.010)
    seam = ln(s((1.930, 0.650), (1.860, 0.622), (1.798, 0.600)))
    low = ln(f((0, BUMPER), (0.35, BUMPER), (0.62, BUMPER)) + s((1.95, BUMPER), (1.798, BUMPER)))
    p = v.front(holes=[[(lamp, LAMP)]], gaps=[(grille, G), (mouth, M_)], seams=[seam, low] if taxi else [seam], **(dict(tone=('trim_grey', BUMPER), stops=(BUMPER,)) if taxi else {}))
    X.head_lamp(v, p, LAMP, lamp, kind='bowl' if taxi else 'eyes')
    X.grille(v, p, G, grille, bars=5, chrome=True)
    X.rim_of(v, grille, r=0.006)
    X.mouth(v, p, M_, mouth, 'slats')
    if not taxi:
        X.rim_of(v, mouth, mat='chrome', r=0.0045)
    v.bonnet()
    v.roof()
    v.windscreen()
    v.rear_window(tint='glass' if taxi else 'glass_dark')
    v.boot()

    lamp = ln(r((0.470, 0.915), (0.640, 0.915)) + s((-2.050, 0.905), (-2.000, 0.880), (-2.020, 0.795)) + r((0.725, 0.768), (0.470, 0.772)), closed=True, r=0.022)
    lid = ln(r((0.455, 0.955), (0.455, 0.690), (0.420, 0.655), (0, 0.650)), r=0.04)
    T_ = F.raw(0.0025, 0.010)
    seam = ln(r((0.500, 0.640), (0.700, 0.655)) + s((-2.02, 0.640), (-1.735, 0.610)), smooth=False)
    low = ln(r((0, BUMPER), (0.40, BUMPER), (0.70, BUMPER)) + s((-1.95, BUMPER), (-1.735, BUMPER)))
    p = v.tail(holes=[[(lamp, T_)]], seams=[lid, seam, low] if taxi else [lid, seam], **(dict(tone=('trim_grey', BUMPER), stops=(BUMPER,)) if taxi else {}))
    X.tail_lamp(v, p, T_, lamp, parts=(('red_on', 0.0, 0.62, 'prisms'), ('amber', 0.66, 1.0, 'ribs')))

    X.wheels(v, AXLES, TRACK, WHEEL, 0.205, kind='cap' if taxi else 'alloy', spokes=5, twin=True)
    X.houses(v, AXLES, WHEEL)
    X.floor(v, HEM)
    for z in (0.10, -0.86):
        X.handle(v, z, 0.870)
    X.plates(v, front=(0.0, 0.465), rear=(0.0, 0.800), kind='green' if taxi else 'white')
    X.behind(v, reflex=(0.640, 0.420), pipe=(-0.50, 0.195))
    X.tail_dress(v, bar=(0.904, 0.43, 0.026, 'chrome'), name=(0.345, 0.715, 'name0', 0.17), valance=(0.205, 0.315, 0.60, 0.50), eco=None if taxi else (-0.40, 1.035), sensors=None if taxi else (0.520, 0.26, 0.60), fin=None if taxi else -0.90)
    if taxi:
        X.wing_mirror(v, (0.700, 1.66))
        X.roof_lamp(v, z=-0.20)
        X.decal(v, 'firm', 0.42, 0.655, 0.46, 0.089, PICKS['firm'])
        X.decal(v, 'taxi_word', 0.66, 0.400, 0.19, 0.052)
        X.decal(v, 'radio', 0.34, 0.400, 0.115, 0.051)
        for k in range(4):
            X.decal(v, 'digit_gold', 0.255 - 0.034 * k, 0.400, 0.034, 0.055, PICKS[f'd{k + 1}'], both=False)
            X.decal_right(v, 'digit_gold', 0.425 + 0.034 * k, 0.400, 0.034, 0.055, PICKS[f'd{k + 1}'])
        X.picture(v, 'print_always', 'fare', S.at_front(0.30, 1.03) + [0.0, 0, -0.12], (1, 0, 0), (0, 1, 0), 0.20, 0.080, pick=PICKS['fare'])
    else:
        X.door_mirror(v, 0.830, 0.990)
    X.wipers(v)
    v.belt = 0.945
    X.cabin(v, floor=0.27, sit=0.25, front=0.20, rear=-0.80, wheel=(0.36, 0.76, 0.57), dash=(0.86, 0.82), covers=taxi, back=-1.45)
    return v


PAINT = (0.016, 0.017, 0.018)

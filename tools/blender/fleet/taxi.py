"""
The tall taxi: 4.40 × 1.70 × 1.75 m, wheelbase 2.75 m; a high upright nose with a bright grille, an upright cabin under a high roof, a sliding
door on the kerb side, mirrors on the wings, its firm and number in gold on the doors. Own design; proportions as such cabs have.
"""
import numpy as np

import fleet_kit as F
import fleet_parts as X
from fleet_kit import poly, sk
from fleet_looks import PICKS

AXLES, WHEEL, TRACK, HEM = (1.395, -1.355), 0.300, 0.735, 0.215
PLAN = [(0, 2.200), (0.25, 2.194), (0.45, 2.168), (0.60, 2.115), (0.71, 2.03), (0.782, 1.89), (0.818, 1.70), (0.838, 1.35), (0.8475, 0.70), (0.8475, -0.60), (0.843, -1.35), (0.825, -1.72),
        (0.785, -1.93), (0.71, -2.06), (0.60, -2.130), (0.45, -2.172), (0.24, -2.195), (0, -2.200)]
ROWS = [
    (0.185, (0.095, 0.075, 0.075)),
    (0.265, (0.036, 0.030, 0.026)),
    (0.400, (0.004, 0.010, 0.004)),
    ((0.600, 0.620, 0.620), (0.003, 0.004, 0.003)),
    ((0.800, [(1.7, 0.845), (0, 0.865), (-1.8, 0.885)], 0.880), (0.016, 0.003, 0.014), (0, 0.75, 0), 0.012),
    ((0.930, 0.945, 0.950), (0.036, 0.019, 0.034)),
    ((1.030, 1.020, 1.020), (0.080, 0.036, 0.052)),
    (1.300, (0.210, 0.092, 0.108)),
    (1.560, (0.36, 0.150, 0.165)),
    (1.760, (0.48, 0.215, 0.240)),
]
SHAPE = F.Shape(PLAN, ROWS,
                roof=[(0.75, 1.648), (0.35, 1.700), (-0.30, 1.722), (-1.00, 1.718), (-1.60, 1.700), (-2.1, 1.672)],
                screen=[(0.90, 1.40), (1.05, 1.215), (1.25, 0.960), (1.45, 0.700), (1.60, 0.485), (1.72, 0.295)],
                bonnet=[(2.25, 0.968), (2.05, 1.010), (1.80, 1.045), (1.50, 1.075), (1.20, 1.098), (0.9, 1.115)],
                arches=((AXLES[0], WHEEL, 0.340), (AXLES[1], WHEEL, 0.340)), crown=0.062, bow=0.20, edge=0.070, cowl=0.012)


def build():
    f, r, s = (lambda *p: [('f', a, b) for a, b in p]), (lambda *p: [('r', a, b) for a, b in p]), (lambda *p: [('s', a, b) for a, b in p])
    S = SHAPE
    ln = S.line
    L = F.frame(S, 0.690, [(0.674, 1.20), (0.640, 1.38), (0.594, 1.560)], cant=[(0.608, 0.20), (0.616, -0.40), (0.614, -1.10), (0.598, -1.70), (0.585, -1.905)], tail_top=[(0.42, -1.945), (0.2, -1.960), (0, -1.964)],
                bonnet_side=[(0.712, 1.35), (0.708, 1.65), (0.690, 1.86), (0.655, 1.970)], bonnet_front=[(0, 2.120), (0.25, 2.112), (0.47, 2.075)])
    v = F.Car('taxi', S, L, joints=(1.742, -1.702), hem=HEM)

    side = sk.Squeezed(sk.Around(0.0, 0.92, 0.80), 0.55)
    front = poly([(0.700, 1.052), (-0.010, 1.046), (-0.010, 1.556), (0.330, 1.560), (0.545, 1.350)], [0.02, 0.03, 0.035, 0.08, 0.10])
    sliding = poly([(-0.110, 1.046), (-1.010, 1.056), (-1.010, 1.548), (-0.110, 1.556)], 0.040)
    quarter = poly([(-1.105, 1.060), (-1.640, 1.085), (-1.700, 1.220), (-1.660, 1.470), (-1.560, 1.530), (-1.105, 1.545)], [0.03, 0.06, 0.12, 0.09, 0.08, 0.035])
    tri = poly([(0.960, 1.062), (0.770, 1.054), (0.690, 1.300)], [0.03, 0.02, 0.03])
    dlo = poly([(1.035, 1.044), (0.300, 1.026), (-0.900, 1.034), (-1.690, 1.060), (-1.765, 1.220), (-1.705, 1.520), (-1.585, 1.580), (-0.9, 1.594), (0.345, 1.600), (0.600, 1.390)],
               [0.03, 0.3, 0.3, 0.06, 0.14, 0.09, 0.08, 0.3, 0.09, 0.3])
    cut_ = lambda z: ln(s((z, 1.01), (z, 1.30), (z, 1.62)), smooth=False)
    hole = v.window('side', dlo, [front, sliding, quarter, tri], side, ['glass', 'glass_dark', 'glass_dark', 'glass'], seams=[cut_(-0.060), cut_(-1.058)])
    d1 = ln(s((0.985, 1.03), (0.990, 0.85), (0.975, 0.55), (0.93, 0.36), (0.80, 0.305), (0.40, 0.300), (-0.005, 0.300), (-0.060, 0.345), (-0.060, 1.02)), r=0.07)
    d2 = ln(s((-0.060, 0.330), (-0.120, 0.300), (-0.80, 0.300), (-0.93, 0.40), (-1.02, 0.62), (-1.058, 0.80), (-1.058, 1.04)), r=0.09)
    rail = ln(s((-1.075, 0.995), (-1.70, 1.015)), smooth=False)
    flap = ln(s((-1.40, 0.790), (-1.40, 0.935), (-1.565, 0.940), (-1.565, 0.795)), r=0.025, closed=True)
    v.side(holes=[hole], seams=[d1, d2, rail, np.vstack([flap, flap[:1]]), *v.bumper(0.640, 0.620)])

    # ---- the front: a high grille in a bright frame, lamps as high as it, the lower opening
    lamp = ln(f((0.500, 0.948), (0.625, 0.952)) + s((1.880, 0.958), (1.768, 0.960), (1.776, 0.880), (1.880, 0.818)) + f((0.655, 0.802), (0.505, 0.800)), closed=True, r=0.030)
    grille = ln(f((0, 0.938), (0.445, 0.945), (0.480, 0.800), (0.455, 0.715), (0, 0.705)), r=0.025)
    mouth = ln(f((0, 0.455), (0.42, 0.455), (0.470, 0.415), (0.440, 0.335), (0, 0.322)), r=0.03)
    fog = ln(f((0.590, 0.500), (0.700, 0.505), (0.710, 0.405), (0.600, 0.385)), closed=True, r=0.035)
    G, M_, LAMP, FOG = F.raw(0.003, 0.010), F.raw(0.003, 0.010), F.raw(0.0025, 0.010), F.raw(0.003, 0.010)
    p = v.front(holes=[[(lamp, LAMP)], [(fog, FOG)]], gaps=[(grille, G), (mouth, M_)], seams=[ln(s((1.930, 0.700), (1.850, 0.660), (1.742, 0.640)))])
    X.head_lamp(v, p, LAMP, lamp, kind='bowl')
    X.grille(v, p, G, grille, bars=6, mat='satin')
    X.rim_of(v, grille)
    X.mouth(v, p, M_, mouth)
    X.fog(v, p, FOG, fog)
    v.bonnet()
    v.roof()
    v.windscreen()

    # ---- the tail: one tall gate, lamps beside it, the bumper
    glass = ln(r((0, 1.520), (0.44, 1.512), (0.540, 1.470), (0.585, 1.12), (0.545, 1.065), (0, 1.050)), r=0.05)
    lamp = ln(r((0.630, 1.235), (0.680, 1.240)) + s((-1.950, 1.200), (-1.935, 1.080), (-1.940, 0.900), (-1.965, 0.775)) + r((0.730, 0.735), (0.655, 0.735)), closed=True, r=0.03)
    gate = ln(r((0, 1.640), (0.50, 1.620), (0.600, 1.560), (0.618, 1.24), (0.640, 0.95), (0.640, 0.70), (0.60, 0.600), (0, 0.592)), r=0.05)
    R_, T_ = F.raw(0.003, 0.012), F.raw(0.0025, 0.010)
    seam = ln(r((0.640, 0.640), (0.745, 0.640)) + s((-1.90, 0.632), (-1.702, 0.620)), smooth=False)
    p = v.tail(holes=[[(lamp, T_)]], gaps=[(glass, R_)], seams=[gate, seam])
    X.tail_window(v, glass)
    X.tail_lamp(v, p, T_, lamp, parts=(('red_on', 0.0, 0.58, 'prisms'), ('amber', 0.60, 0.79, 'ribs'), ('clear', 0.81, 1.0, 'ribs')))
    v.add('chrome', X.pk.bevel_box(S.at_tail(0.0, 0.985) + [0, 0, -0.006], (0.70, 0.024, 0.016), 0.004, 1))

    # ---- what hangs on it and stands under it
    X.wheels(v, AXLES, TRACK, WHEEL, 0.185, kind='alloy', spokes=12, rim=0.68)
    X.houses(v, AXLES, WHEEL)
    X.floor(v, HEM)
    for z in (0.16, -0.94):
        X.handle(v, z, 0.925, mat='chrome')
    X.plates(v, front=(0.0, 0.590), rear=(0.0, 0.840), kind='green')
    X.behind(v, reflex=(0.650, 0.470), stop=(1.580, 0.22), pipe=(-0.46, 0.205))
    X.tail_dress(v, bar=(0.975, 0.36, 0.034, 'piano'), name=(0.44, 0.735, 'name5', 0.17), valance=(0.235, 0.340, 0.60, 0.48), eco=(-0.46, 1.140))
    X.wing_mirror(v, (0.730, 1.50), mat='chrome')
    X.wipers(v)
    X.decal(v, 'firm', 0.46, 0.690, 0.46, 0.089, PICKS['firm'])
    X.decal(v, 'taxi_word', 0.70, 0.415, 0.20, 0.055)
    X.decal(v, 'radio', 0.36, 0.415, 0.115, 0.051)
    for k in range(4):
        X.decal(v, 'digit_gold', 0.275 - 0.034 * k, 0.415, 0.034, 0.055, PICKS[f'd{k + 1}'], both=False)
        X.decal_right(v, 'digit_gold', 0.445 + 0.034 * k, 0.415, 0.034, 0.055, PICKS[f'd{k + 1}'])
    X.decal(v, 'board', -0.52, 0.575, 0.56, 0.41, PICKS['board'])
    X.cabin(v, floor=0.34, sit=0.33, front=0.36, rear=-0.62, bench=True, wheel=(0.36, 0.88, 0.74), dash=(1.03, 0.98), covers=True)
    X.picture(v, 'print_always', 'fare', S.at_front(0.30, 1.165) + [0.0, 0, -0.10], (1, 0, 0), (0, 1, 0), 0.20, 0.080, pick=PICKS['fare'])
    X.sill_strip(v, mat='satin', h=0.014, y=0.275)
    X.roof_lamp(v)
    return v


PAINT = (0.012, 0.016, 0.050)

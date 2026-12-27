"""
The two-ton lorry: a cab over the engine, a frame, a white box with two doors behind; 6.20 × 1.90 × 2.95 m on a wheelbase of 3.36 m, two tyres a
side behind. `refuse.py` stands on the same cab and frame. The hauliers are invented.
"""
import math

import numpy as np

import fleet_kit as F
import fleet_parts as X
import panelkit as pk
from fleet_kit import fine, poly, sk
from fleet_looks import PICKS

FRONT, REAR, WHEEL, HEM = 2.02, -1.34, 0.370, 0.350
NOSE, AXLE = 3.10, -0.33                                                     # where the cab's front is, its axle in the cab's own frame
PLAN = [(0, 0.750), (0.35, 0.743), (0.58, 0.718), (0.70, 0.665), (0.785, 0.565), (0.828, 0.42), (0.845, 0.20), (0.8475, -0.20), (0.8475, -0.58), (0.838, -0.67), (0.80, -0.715), (0.68, -0.732), (0.40, -0.736), (0, -0.738)]
ROWS = [
    (0.310, (0.050, 0.045, 0.030)),
    (0.420, (0.006, 0.012, 0.008)),
    (0.580, (0.000, 0.004, 0.002)),
    (0.720, (0.010, 0.003, 0.002)),
    ((1.120, 1.150, 1.150), (0.022, 0.002, 0.002), (0, 0.5, 0), 0.010),
    (1.250, (0.040, 0.010, 0.006)),
    (1.650, (0.170, 0.040, 0.022)),
    (2.050, (0.300, 0.085, 0.045)),
    (2.220, (0.380, 0.125, 0.070)),
]
SHAPE = F.Shape(PLAN, ROWS,
                roof=[(0.60, 1.990), (0.35, 2.100), (0.0, 2.165), (-0.40, 2.180), (-0.74, 2.170)],
                screen=[(1.10, 0.760), (1.20, 0.722), (1.25, 0.703), (1.65, 0.560), (2.00, 0.430), (2.20, 0.350)],
                arches=((AXLE, WHEEL, 0.440),), crown=0.050, bow=0.10, edge=0.060, cowl=0.012)


def cab(id, inside=True):
    """the cab; inside False: in a frame of its own still, without what is in it and without its number (`lorry.py`)"""
    f, r, s = (lambda *p: [('f', a, b) for a, b in p]), (lambda *p: [('r', a, b) for a, b in p]), (lambda *p: [('s', a, b) for a, b in p])
    S = SHAPE
    ln = S.line
    L = F.frame(S, [(0, 1.232), (0.30, 1.232), (0.55, 1.232), (0.735, 1.236)], [(0.728, 1.42), (0.706, 1.70), (0.674, 1.950)], cant=[(0.695, 0.10), (0.700, -0.20), (0.700, -0.50), (0.690, -0.640)],
                tail_top=[(0.45, -0.672), (0.20, -0.677), (0, -0.678)])
    v = F.Cab(id, S, L, joints=(0.500, -0.610), hem=HEM)
    side = sk.Squeezed(sk.Around(0.0, 1.15, 0.80), 0.7)
    a = poly([(0.560, 1.262), (-0.410, 1.245), (-0.410, 1.880), (0.215, 1.890), (0.330, 1.830)], [0.04, 0.05, 0.06, 0.08, 0.08])
    pane = poly([(0.525, 1.278), (0.330, 1.274), (0.330, 1.800), (0.350, 1.780)], [0.02, 0.01, 0.01, 0.02])
    main = poly([(0.300, 1.274), (-0.394, 1.262), (-0.394, 1.864), (0.208, 1.874), (0.300, 1.830)], [0.02, 0.04, 0.05, 0.07, 0.05])
    hole = v.window('door', a, [pane, main], side, ['glass', 'glass'], sash='rubber')
    door = ln(s((0.590, 1.230), (0.605, 0.95), (0.590, 0.772), (0.110, 0.757), (-0.060, 0.822), (-0.240, 0.862), (-0.500, 0.868), (-0.505, 1.40), (-0.500, 1.930), (-0.440, 1.985), (0.200, 1.990)), r=0.05)
    step = ln(s((0.500, 0.722), (0.220, 0.716), (-0.052, 0.712)), smooth=False)
    v.side(holes=[hole], seams=[door, step])

    lamp = ln(f((0.470, 0.972), (0.640, 0.974)) + s((0.505, 0.960), (0.490, 0.815)) + f((0.655, 0.780), (0.478, 0.778)), closed=True, r=0.030)
    grille = ln(f((0, 0.945), (0.425, 0.945), (0.440, 0.885), (0.425, 0.815), (0, 0.812)), r=0.02)
    mouth = ln(f((0, 0.640), (0.42, 0.640), (0.455, 0.590), (0.430, 0.495), (0, 0.485)), r=0.03)
    fog = ln(f((0.545, 0.605), (0.665, 0.605), (0.665, 0.505), (0.545, 0.505)), closed=True, r=0.030)
    G, M_, LAMP, FOG = F.raw(0.003, 0.010), F.raw(0.003, 0.010), F.raw(0.0025, 0.010), F.raw(0.003, 0.010)
    low = ln(f((0, 0.735), (0.35, 0.735), (0.62, 0.733)) + s((0.56, 0.728), (0.500, 0.722)))
    lid = ln(f((0, 1.085), (0.40, 1.085), (0.630, 1.082), (0.660, 1.02), (0.668, 0.985)), r=0.03)
    p = v.front(holes=[[(lamp, LAMP)], [(fog, FOG)]], gaps=[(grille, G), (mouth, M_)], seams=[low, lid], stops=(0.735, 1.085))
    X.head_lamp(v, p, LAMP, lamp, kind='bowl', deep=0.055)
    X.grille(v, p, G, grille, bars=2, mat='satin')
    X.mouth(v, p, M_, mouth, 'slats')
    X.fog(v, p, FOG, fog)
    v.roof()
    v.windscreen(low=0.05)
    v.tail()
    X.houses(v, None, WHEEL)
    X.handle(v, -0.33, 1.040, long=0.16, mat='trim')
    # the mirrors on their arms, one that looks down before the bumper
    for x, y, z, size in ((0.985, 1.52, 0.640, (0.19, 0.33, 0.085)), (0.975, 1.235, 0.640, (0.17, 0.15, 0.080))):
        X.shell(v, (x, y, z), size, 'trim', turn=-8)
    P = S.at_side(np.array([0.500, 0.520]), np.array([1.93, 1.20]))
    v.add('trim', pk.tube(np.array([P[0], P[0] + [0.12, 0.01, 0.10], [0.965, 1.72, 0.655], [0.965, 1.20, 0.655], P[1] + [0.10, 0, 0.09], P[1]]), 0.012, X.n_(7, 4)), both=True)
    c = S.at_front(0.52, 1.93) + [-0.02, 0.10, 0.20]
    v.add('trim', pk.tube(np.array([S.at_front(0.55, 1.90), c]), 0.010, X.n_(6, 4)), mirror=True)
    v.add('trim', X.ball(c, 0.085, X.n_(14, 8), (1.1, 0.75, 0.6)), mirror=True)
    X.wipers(v, reach=0.58, x=(0.60, -0.02))
    v.belt = 1.215
    if not inside:
        return v
    X.cabin(v, floor=0.80, sit=0.28, front=-0.12, rear=-0.62, wheel=(0.34, 1.27, 0.235), dash=(1.225, 0.350), seat_mat='seat_grey', back=-0.62, bench=False)
    X.box(v, 'cabin_grey', (0, 1.45, -0.625), (1.36, 1.25, 0.02), 0.004)
    # the row of small lamps on its brow, and its number
    if fine():
        for x in (0.0, 0.33, 0.55):
            q = S.at_front(x, 2.045)
            v.add('amber', X.ball(q + [0, 0.004, 0.0], 0.020, 8, (1.6, 0.7, 1.0)), both=x > 0)
    c = S.at_front(0.0, 0.565)
    X.number(v, (0, 0.555, float(c[2]) + 0.018), (0, 1, 0), (1, 0, 0), 'white')
    v.shift(NOSE - 0.75)
    return v


def frame_(v, z1, wide=0.94, tank=True):
    """the frame, what hangs on it, the wheels, guards and the tail with its lamps; z1: the end"""
    v.wheel = None
    X.wheels(v, (FRONT, REAR), 0.705, WHEEL, 0.195, kind='steel', rim=0.58, rear=0.735)
    for i in (2, 3):
        x, y, z = v.wheel['at'][i]
        s = 1 if x > 0 else -1
        X.tyre(v, f'wheel{i}', (x - s * 0.235, y, z), WHEEL, 0.195, WHEEL * 0.58, s)
    X.box(v, 'under', (0.39, 0.70, (1.70 + z1) / 2), (0.07, 0.20, 1.70 - z1 - 0.05), 0.004, both=True)
    for z in np.arange(1.2, z1 + 0.2, -0.75):
        X.box(v, 'under', (0, 0.70, z), (0.74, 0.12, 0.06), 0.004)
    v.add('under', pk.tube(np.array([[0, 0.42, 1.6], [0, 0.40, 0.3], [0, 0.39, REAR]]), 0.045, X.n_(8, 5)))
    v.add('under', pk.tube(np.array([[-0.60, WHEEL, REAR], [0.60, WHEEL, REAR]]), 0.065, X.n_(10, 6)))
    v.add('under', X.ball((0, WHEEL, REAR), 0.17, X.n_(12, 8)))
    if tank:
        v.add('galva', pk.lathe([(0.0, 0.31), (0.150, 0.31), (0.165, 0.295), (0.165, -0.295), (0.150, -0.31), (0.0, -0.31)], (0.625, 0.590, 0.72), (0, 0, 1), X.n_(24, 10)))
        for q in (0.17, -0.17):
            v.add('trim', pk.lathe([(0.170, 0.02), (0.170, -0.02)], (0.625, 0.590, 0.72 + q), (0, 0, 1), X.n_(24, 10)))
    X.box(v, 'trim', (-0.62, 0.595, 0.80), (0.34, 0.28, 0.42), 0.012)
    X.box(v, 'galva', (-0.62, 0.600, 0.25), (0.30, 0.26, 0.46), 0.010)
    # guards between the wheels
    for y in (0.60, 0.43):
        X.box(v, 'galva', (wide - 0.035, y, (0.42 + REAR + 0.55) / 2), (0.025, 0.075, 0.42 - REAR - 0.55), 0.006, both=True)
    for z in (0.25, -0.30, -0.68):
        X.box(v, 'galva', (wide - 0.055, 0.62, z), (0.02, 0.50, 0.035), 0.003, both=True)
    # over the wheels behind: a bent sheet; the flaps
    a = np.linspace(0.12, math.pi - 0.12, X.n_(18, 8))
    rows = np.array([[[x, WHEEL + 0.455 * math.sin(t), REAR + 0.455 * math.cos(t)] for t in a] for x in (wide - 0.02, 0.50)])
    q = X.facing(pk.facet(rows.reshape(-1, 3), pk.grid_tris(2, len(a)), 60), (0, 1, 0))
    v.add('trim', q, both=True)
    v.add('trim', (q[0] - q[1] * 0.012, -q[1], q[2][:, ::-1]), both=True)
    X.box(v, 'rubber', (0.70, 0.40, REAR - 0.50), (0.44, 0.42, 0.012), 0.003, both=True)
    # the bumper bar and the lamps in a row over it
    X.box(v, 'galva', (0, 0.475, z1 + 0.07), (1.70, 0.11, 0.06), 0.012)
    X.box(v, 'under', (0.55, 0.60, z1 + 0.12), (0.05, 0.24, 0.05), 0.004, both=True)
    X.box(v, 'trim', (0.66, 0.735, z1 + 0.035), (0.48, 0.135, 0.075), 0.010, both=True)
    for x, mat, cell in ((0.815, 'red_on', 'prisms'), (0.665, 'amber', 'ribs'), (0.515, 'clear', 'ribs')):
        X.picture(v, mat, cell, (x, 0.735, z1 - 0.0045), (-1, 0, 0), (0, 1, 0), 0.138, 0.112, both=True)
    X.box(v, 'reflex', (0.80, 0.475, z1 + 0.038), (0.16, 0.05, 0.012), 0.003, both=True)
    X.number(v, (-0.02, 0.735, z1 - 0.004), (0, 1, 0), (-1, 0, 0), 'white')
    X.box(v, 'trim', (0, 0.70, z1 + 0.05), (0.30, 0.10, 0.08), 0.01)


def cargo(v, x, y0, y1, z0, z1, writing=('haul', 2.10, 0.72)):
    """a box of smooth white panels in a frame of aluminium; writing: what stands on its sides, how wide and high"""
    m = 0.045
    # sides, front, roof, floor: panels a little inside their frame; the joints between the sheets
    def sheet(c, right, up, w, h, joints=(), mat='panel', part=None, uv=None, pick=0):
        """part: the piece of it a picture is stuck on, (middle to the right, up; wide, high)"""
        c, right, up = np.array(c, float), np.array(right, float), np.array(up, float)
        # (a row of corners seven centimetres in: those at the edge lie under the frame, where no light comes, and a panel shaded from its edges only is black)
        cuts = sorted({-w / 2, 0.07 - w / 2, w / 2 - 0.07, w / 2, *[q for j in joints for q in (j - 0.018, j, j + 0.018)]})
        ups = (-h / 2, 0.07 - h / 2, 0.0, h / 2 - 0.07, h / 2)
        if part:
            a, b, pw, ph = part
            cuts, ups = [a - pw / 2, *[q for q in cuts if abs(q - a) < pw / 2 - 1e-3], a + pw / 2], [b - ph / 2, b + ph / 2]
        P = np.array([c + right * a + up * b for a in cuts for b in ups])
        n = np.cross(right, up)
        d = np.array([min([abs(a - j) for j in joints] + [0.02]) for a in cuts for _ in ups])
        # (each sheet bulges between its rivets by a millimetre or two: what it mirrors ends at the joint and begins anew behind it)
        ends = [-w / 2, *joints, w / 2]
        lean = lambda a: next(((a - (p + q) / 2) / (q - p) * 2 for p, q in zip(ends, ends[1:]) if p < a < q), 0.0)
        tilt = np.array([right * lean(a) * 0.008 + up * (b / h) * 0.012 for a in cuts for b in ups])
        if part:
            A = np.array([((q - part[0]) / pw + 0.5, (b - part[1]) / ph + 0.5) for q in cuts for b in ups])
            uv = X.on(uv, A[:, 0], A[:, 1])
        v.add(mat, X.facing((P, pk.unit(n + tilt), pk.grid_tris(len(cuts), len(ups))), n), d=d, uv=uv, pick=pick)
    zc, yc, L, H = (z0 + z1) / 2, (y0 + y1) / 2, z1 - z0, y1 - y0
    joints = [-L / 2 + L * k / 4 for k in (1, 2, 3)]
    sheet((x - 0.006, yc, zc), (0, 0, -1), (0, 1, 0), L - 0.06, H - 0.06, joints)
    sheet((-x + 0.006, yc, zc), (0, 0, 1), (0, 1, 0), L - 0.06, H - 0.06, joints)
    sheet((0, yc, z1 - 0.006), (1, 0, 0), (0, 1, 0), 2 * x - 0.06, H - 0.06, (0.0,))
    sheet((0, y1 - 0.004, zc), (1, 0, 0), (0, 0, -1), 2 * x - 0.05, L - 0.05)
    # the frame: posts at the corners, rails above and below
    for z in (z0 + m / 2, z1 - m / 2):
        X.box(v, 'galva', (x - m / 2 + 0.002, yc, z), (m, H, m), 0.012, both=True)
    for y, h in ((y0 + 0.035, 0.075), (y1 - 0.025, 0.05)):
        X.box(v, 'galva', (x - m / 2 + 0.003, y, zc), (m, h, L - 0.02), 0.010, both=True)
        X.box(v, 'galva', (0, y, z1 - m / 2 + 0.002), (2 * x - 0.03, h, m), 0.010)
        X.box(v, 'galva', (0, y, z0 + m / 2 - 0.002), (2 * x - 0.03, h, m), 0.010)
    v.add('under', pk.polygon(np.array([[-x + 0.02, y0 + 0.004, z0 + 0.02], [x - 0.02, y0 + 0.004, z0 + 0.02], [x - 0.02, y0 + 0.004, z1 - 0.02], [-x + 0.02, y0 + 0.004, z1 - 0.02]]), (0, -1, 0)))
    # the two doors: their joint, four bars with their handles, hinges
    sheet((0, yc, z0 + 0.012), (-1, 0, 0), (0, 1, 0), 2 * x - 2 * m, H - 0.10, (0.0,))
    for q in (0.17, 0.56):
        v.add('galva', pk.tube(np.array([[q, y0 + 0.05, z0 - 0.012], [q, y1 - 0.04, z0 - 0.012]]), 0.013, X.n_(8, 5)), both=True)
        for y in (y0 + 0.10, yc - 0.15, y1 - 0.12):
            X.box(v, 'galva', (q, y, z0 - 0.004), (0.07, 0.05, 0.022), 0.004, both=True)
        X.box(v, 'galva', (q + 0.085, yc - 0.30, z0 - 0.018), (0.19, 0.026, 0.012), 0.004, both=True)
    for y in (y0 + 0.22, yc, y1 - 0.22):
        X.box(v, 'galva', (x - 0.02, y, z0 - 0.002), (0.10, 0.075, 0.02), 0.005, both=True)
    X.box(v, 'reflex', (x - 0.10, y1 - 0.025, z0 - 0.004), (0.07, 0.024, 0.012), 0.004, both=True)
    for z in (z1 - 0.30, zc, z0 + 0.35):
        X.box(v, 'reflex', (x + 0.004, y0 + 0.035, z), (0.010, 0.030, 0.075), 0.003, both=True)
    name, w, h = writing
    stuck = lambda a, b, w, h: dict(mat='panel_letter', part=(a, b, w, h), uv=name, pick=PICKS[name])
    for k in (1, -1):
        sheet((k * (x - 0.0045), yc, zc), (0, 0, -k), (0, 1, 0), L - 0.06, H - 0.06, joints, **stuck(-k * 0.05 * L, 0.10 * H, w, h))
    sheet((0, yc, z0 + 0.0105), (-1, 0, 0), (0, 1, 0), 2 * x - 2 * m, H - 0.10, (0.0,), **stuck(0.0, 0.25 * H, 1.16 * x, 1.16 * x * h / w))

def build():
    v = cab('truck')
    frame_(v, -3.06)
    cargo(v, 0.940, 0.930, 2.950, -3.060, 1.330)
    return v


PAINT = (0.70, 0.71, 0.70)

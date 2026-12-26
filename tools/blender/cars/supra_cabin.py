"""
The JZA80's cabin as far as it is seen through the glass: lining with the windows cut out, door cards, the dash whose hood
runs from the dials on into the middle panel, seats, small rear bench, wheel, levers, the hold under the long rear window
(car_common's furniture, skinkit's panels). The driver sits on the car's right.
"""
import numpy as np

import car_common as CC
import driver
import fitkit as fk
import hayate_kit as HK
import panelkit as pk
import skinkit as K
import supra_fittings as F
import supra_panels as P
import supra_surface as S
import surfkit as sk
from surfkit import ramp

SH, HO = S.SHELL, S.HOUSE
CORNER = (0.597, None, -1.570)                                             # the rear window's lower corner
FOOT = [(0.560, 0.8450), (0.30, 0.8480), (-0.30, 0.8580), (-0.66, 0.8720), (-0.95, 0.8850), (-1.30, 0.9050), (-1.585, 0.9330)]      # where the lining ends under the windows (z, y)
_Z = np.array([-0.976, -0.956, -0.925, -0.880, -0.800, -0.700, -0.654])
_Y = np.array([0.9280, 0.9150, 0.9050, 0.8975, 0.8920, 0.8885, 0.8870])


def belt(z):
    z = np.asarray(z, float)
    return np.where(z < -0.654, np.interp(z, _Z, _Y), S.BELT(np.maximum(z, -0.654)))


def rear_corner(L):
    return K.nearest(L['rear_glass'], CORNER)


def lining(soup, L):
    n = len(soup.items)
    K.lining(soup, SH, HO, P.SIDE_CHART, L, belt, ((1.1860, -0.958), (1.2470, -0.40), (1.1880, 0.022)), FOOT, rear_corner(L) + 1)
    # what lies under the windows is black trim, not headlining
    for i in soup.items[n:]:
        q = i['P'][i['T']]
        low = (q[..., 1] < belt(q[..., 2]) + 0.038).all(1)
        if low.any() and not low.all():
            soup.items.append({**i, 'T': i['T'][low], 'mat': 'c_plastic'})
            i['T'] = i['T'][~low]


def cards(soup, L):
    K.cards(soup, SH, HO, belt, (0.500, -0.654, 0.215), [(-0.654, -1.300, 0.560)], [(0.34, 0.620), (-0.47, 0.620), (-0.47, 0.755), (0.27, 0.755)])


def dash(soup, L):
    """one moulding from door to door: a flat top, the driver's hood that runs on over the middle panel"""
    xs = np.unique(np.concatenate([np.linspace(-0.815, 0.815, 43), [-0.625, -0.600, -0.185, 0.060, 0.085, 0.110, 0.135]]))

    def edge(x):
        """its far end lies under the windscreen, below the black border's edge"""
        ax = np.array([min(abs(x), 0.690)])
        q = HO.seen(ax, F.COWL(ax) + 0.0050, 'z', 1, far=1.4)
        return (q - HO.normal(q) * 0.0110)[0]
    rows = []
    for x in xs:
        hood = float(sk.bump(-0.650, -0.570, -0.225, -0.150, x))
        pod = float(sk.bump(-0.230, -0.150, 0.070, 0.130, x))
        side = min(abs(x), 0.765) / 0.765
        z0 = 0.394 + 0.050 * side ** 2 - 0.036 * hood - 0.020 * pod                      # the edge nearest the driver
        top = 0.8300 - 0.010 * side ** 2
        rise = 0.0520 * hood + 0.0300 * pod
        far = edge(x)
        k = float(np.clip((far[2] - 0.030 - z0) / 0.250, 0.25, 1.0))
        w = max(-0.735, min(0.735, x))                                                      # (the pillars' feet close in over the belt)
        rows.append([(x, 0.460, z0 + 0.115 * k), (x, 0.550, z0 + 0.075 * k), (x, 0.650, z0 + 0.030 * k), (x, 0.735, z0 + 0.012 * k), (x, top + rise - 0.030, z0 + 0.004), (w, top + rise - 0.008, z0 + 0.008 * k),
                     (w, top + rise, z0 + 0.030 * k), (w, top + rise * 0.97, z0 + 0.085 * k), (w, top + rise * 0.55 + 0.003, z0 + 0.145 * k), (w, top + rise * 0.10 + 0.006, z0 + 0.190 * k),
                     (w, 0.8440, z0 + 0.190 * k + 0.62 * (far[2] - z0 - 0.190 * k)), (w, 0.8540, far[2] - 0.026), (min(max(x, -0.690), 0.690), far[1], far[2])])
    soup.add('c_dash', fk.facing(pk.loft(np.array(rows), closed=False, deg=50), (0, 1, -0.3)), group='cabin')
    # three dials under the hood, the panel in the middle: vents, screen, switches; vents at the ends
    face = lambda *a, **k: K.facet_plate(soup, *a, **k)
    face(-0.560, -0.215, 0.752, 0.864, 0.3510, 'c_leather')
    K.dials(soup, [(-0.372, 0.811, 0.3605, 0.054), (-0.484, 0.804, 0.3605, 0.039), (-0.262, 0.804, 0.3605, 0.036)])
    face(-0.120, 0.090, 0.640, 0.842, 0.3710, 'c_leather', r=0.012)
    for x in (-0.066, 0.036):
        face(x - 0.044, x + 0.044, 0.786, 0.834, 0.3680 + 0.0292, 'grille_black', r=0.010)
    face(-0.105, 0.075, 0.700, 0.774, 0.3800, 'c_screen', r=0.005)
    for x in (-0.070, -0.015, 0.040):
        soup.add('c_plastic', fk.turn([(0.0170, 0.0), (0.0160, 0.0120), (0.0, 0.0130)], np.array([x, 0.668, 0.3745]), pk.unit(np.array([0, 0.2, -1.0])), 18, deg=40)[:3], group='cabin')
    for x0, x1 in ((-0.735, -0.640), (0.640, 0.735)):
        face(x0, x1, 0.745, 0.802, 0.4270, 'grille_black', r=0.010)
    K.box(soup, 'c_plastic', (0.0, 0.330, -0.040), (0.210, 0.190, 0.880), 0.018, group='cabin')
    K.box(soup, 'c_leather', (0.0, 0.420, -0.340), (0.160, 0.060, 0.260), 0.020, group='cabin')
    K.box(soup, 'c_plastic', (-0.010, 0.530, 0.432), (0.215, 0.250, 0.110), 0.012, group='cabin')


def tub(soup, L):
    """floor, bulkheads, the boxes over the rear wheels"""
    q = lambda pts, mat, look: K.cabin_face(soup, pts, mat, look)
    q([(-0.790, 0.232, 0.700), (0.790, 0.232, 0.700), (0.790, 0.232, -0.90), (-0.790, 0.232, -0.90)], 'c_carpet', (0, 1, 0))
    q([(-0.780, 0.225, 0.690), (0.780, 0.225, 0.690), (0.800, 0.640, 0.650), (0.690, 0.835, 0.560), (-0.690, 0.835, 0.560), (-0.800, 0.640, 0.650)], 'c_plastic', (0, 0, -1))
    q([(-0.53, 0.222, -0.90), (0.53, 0.222, -0.90), (0.53, 0.222, -1.31), (-0.53, 0.222, -1.31)], 'c_carpet', (0, 1, 0))
    q([(-0.53, 0.222, -1.300), (0.53, 0.222, -1.300), (0.800, 0.560, -1.300), (0.780, 0.790, -1.300), (-0.780, 0.790, -1.300), (-0.800, 0.560, -1.300)], 'c_plastic', (0, 0, 1))
    for s in (1, -1):
        q([(0.786 * s, 0.225, 0.480), (0.786 * s, 0.225, 0.700), (0.800 * s, 0.640, 0.660), (0.790 * s, 0.800, 0.560), (0.800 * s, 0.800, 0.480)], 'c_plastic', (-s, 0, 0))
        yy = np.linspace(0.240, 0.845, 12)                                                 # (the door's front end: nothing of its skin's inside is seen)
        far = SH.seen(np.full(12, 0.506), yy, 'x', 1, far=1.3)[:, 0] - 0.016
        q([*zip(s * far, yy, np.full(12, 0.506)), (0.745 * s, 0.845, 0.506), (0.780 * s, 0.700, 0.506), (0.780 * s, 0.240, 0.506)], 'c_plastic', (0, 0, -1))
        q([(0.53 * s, 0.222, -0.90), (0.53 * s, 0.560, -0.90), (0.53 * s, 0.560, -1.31), (0.53 * s, 0.222, -1.31)], 'c_plastic', (-s, 0, 0))
        q([(0.53 * s, 0.560, -0.90), (0.82 * s, 0.560, -0.90), (0.82 * s, 0.560, -1.31), (0.53 * s, 0.560, -1.31)], 'c_plastic', (0, 1, 0))
        q([(0.53 * s, 0.222, -0.90), (0.800 * s, 0.225, -0.90), (0.82 * s, 0.560, -0.90), (0.53 * s, 0.560, -0.90)], 'c_plastic', (0, 0, 1))


def hold(soup, L):
    """the hold under the long rear window: a carpeted floor, its sides up to the lining, its end up to the window's lower edge"""
    y0 = 0.7850
    foot = np.array(FOOT)[::-1]
    zz = np.array([-1.285, -1.36, -1.44, -1.52, -1.585])
    yf = np.interp(zz, foot[:, 0], foot[:, 1]) + 0.004
    x = SH.seen(zz, yf, 'x', 1, far=1.3)[:, 0] - 0.0240
    side = [np.stack([x, yf, zz], 1), np.stack([x - 0.006, yf - 0.030, zz], 1), np.stack([x - 0.020, np.full(5, y0 + 0.020), zz], 1), np.stack([x - 0.045, np.full(5, y0), zz], 1)]
    g = L['rear_glass'][rear_corner(L):]
    g = sk.resample(g[np.argsort(-g[:, 0])], 0.06)
    end = [g + [0, -0.0100, 0.0080], np.stack([g[:, 0] * 0.985, g[:, 1] - 0.040, g[:, 2] + 0.020], 1), np.stack([g[:, 0] * 0.965, np.full(len(g), y0 + 0.020), g[:, 2] + 0.045], 1), np.stack([g[:, 0] * 0.93, np.full(len(g), y0), g[:, 2] + 0.070], 1)]
    rows = [np.vstack([a, b]) for a, b in zip(side, end)]
    p = pk.loft(np.array(rows), False, deg=50)
    soup.add('c_carpet', K.into(p, (0.0, 1.00, -1.40)), both=True, group='cabin')
    o = rows[-1]
    soup.add('c_carpet', fk.facing(pk.polygon(np.vstack([o, [(0.0, y0, zz[0])]])), (0, 1, 0)), both=True, group='cabin')


def furniture(soup, L):
    m = HK.Mesh('furniture')
    for x in (-0.37, 0.37):
        CC.seat(m, x, 0.225, -0.475, width=0.51, length=0.50, h=0.15, back=0.58, recline=20.0, headrest='bucket', bolster=1.15)
    CC.bench(m, -0.50, 0.50, 0.225, -1.030, length=0.36, h=0.19, back=0.50, recline=24.0, places=2)
    CC.steering_wheel(m, (-0.37, 0.780, 0.262), tilt=22.0, R=0.182)
    CC.gear_lever(m, 0.0, 0.430, 0.110)
    CC.hand_brake(m, 0.055, 0.430, -0.320)
    K.inside_mirror(soup, m, S.HOUSE, 1.092, 0.120, foot=1.1465, field=(0.060, 0.046))       # glued to the glass (n14, r11)
    for s in (1, -1):
        CC.arm_rest(m, s * 0.775, 0.585, -0.32, 0.24, s)
    fk.add_mesh(soup, m, group='cabin', deg=45)
    K.belts(soup, [(0.565, 1.085, -0.690), (0.560, 1.030, -0.665), (0.525, 0.905, -0.585), (0.545, 0.620, -0.455), (0.585, 0.330, -0.415)])
    driver.sit(soup, (-0.37, 0.225, -0.475, 0.15, 20.0), ((-0.37, 0.780, 0.262), 22.0, 0.182), HO)


PARTS = {f.__name__: f for f in (lining, cards, dash, tub, hold, furniture)}

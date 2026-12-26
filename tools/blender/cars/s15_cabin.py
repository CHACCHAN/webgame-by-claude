"""
The S15's cabin as far as it is seen through the glass: lining with the windows cut out, door cards, dash with the hood over
the three dials and the middle panel turned to the driver, seats, bench, wheel, levers (car_common's furniture, skinkit's
panels). The driver sits on the car's right.
"""
import numpy as np

import car_common as CC
import driver
import fitkit as fk
import hayate_kit as HK
import panelkit as pk
import s15_panels as P
import s15_surface as S
import skinkit as K
import surfkit as sk
from surfkit import ramp

SH, HO = S.SHELL, S.HOUSE
CORNER = (0.605, None, -1.540)                                             # the rear window's lower corner


def rear_corner(L):
    return K.nearest(L['rear_glass'], CORNER)


def lining(soup, L):
    top = ((1.2180, -0.838), (1.2610, -0.35), (1.2200, 0.140))
    foot = [(0.660, 0.8480), (0.30, 0.8480), (-0.30, 0.8760), (-0.90, 0.9000), (-1.30, 0.9040), (-1.545, 0.8850)]
    K.lining(soup, SH, HO, P.SIDE_CHART, L, S.BELT_Y, top, foot, rear_corner(L) + 1)


def cards(soup, L):
    K.cards(soup, SH, HO, S.BELT_Y, (0.660, -0.640, 0.215), [(-0.640, -1.300, 0.560)], [(0.40, 0.620), (-0.44, 0.620), (-0.44, 0.765), (0.32, 0.765)])


def dash(soup, L):
    """one moulding from door to door: a flat top, a hood before the driver, the middle a little proud"""
    xs = np.unique(np.concatenate([np.linspace(-0.735, 0.735, 41), [-0.60, -0.575, -0.185, -0.16, -0.135, -0.11, 0.11, 0.135]]))
    # its far end lies under the windscreen, below the black border's edge

    def edge(x):
        ax = min(abs(x), 0.690)
        q = HO.seen(np.array([ax]), np.array([0.8840 + 0.006 * float(ramp(0.60, 0.69, ax))]), 'z', 1, far=1.6)
        q = (q - HO.normal(q) * 0.0110)[0]
        return x, q[1], q[2]
    rows = []
    for x in xs:
        hood = float(sk.bump(-0.620, -0.540, -0.215, -0.140, x))
        pod = float(sk.bump(-0.150, -0.105, 0.105, 0.150, x))
        side = abs(x) / 0.735
        z0 = 0.440 + 0.055 * side ** 2 - 0.034 * hood - 0.014 * pod                      # the edge nearest the driver
        top = 0.8180 - 0.008 * side ** 2
        rise = 0.0560 * hood + 0.0260 * pod
        zs = 0.800 - 0.27 * x * x - 0.05 * x ** 4                                         # where the windscreen stands
        zs = min(zs, edge(x)[2])
        x = max(-0.735, min(0.735, x))
        w = max(-0.700, min(0.700, x))                                                      # (the pillars' feet close in over the belt)
        rows.append([(x, 0.460, z0 + 0.115), (x, 0.550, z0 + 0.075), (x, 0.650, z0 + 0.030), (x, 0.725, z0 + 0.012), (x, top + rise - 0.030, z0 + 0.004), (w, top + rise - 0.008, z0 + 0.008),
                     (w, top + rise, z0 + 0.030), (w, top + rise * 0.97, z0 + 0.085), (w, top + rise * 0.55 + 0.003, z0 + 0.145), (w, top + rise * 0.10 + 0.006, z0 + 0.190),
                     (w, 0.8320, z0 + 0.190 + 0.62 * (zs - z0 - 0.190)), (w, 0.8420, zs - 0.026), (min(max(x, -0.690), 0.690), *edge(x)[1:])])
    soup.add('c_dash', fk.facing(pk.loft(np.array(rows), closed=False, deg=50), (0, 1, -0.3)), group='cabin')
    # three dials under the hood, the panel in the middle: vents, screen, switches; vents at the ends
    face = lambda *a, **k: K.facet_plate(soup, *a, **k)
    face(-0.530, -0.215, 0.742, 0.856, 0.3995, 'c_leather')
    K.dials(soup, [(-0.372, 0.802, 0.4090, 0.052), (-0.472, 0.796, 0.4090, 0.038), (-0.272, 0.796, 0.4090, 0.038)])
    face(-0.108, 0.108, 0.640, 0.830, 0.4240, 'c_leather', r=0.012)
    for x in (-0.056, 0.056):
        face(x - 0.043, x + 0.043, 0.772, 0.822, 0.4210 + 0.0264, 'grille_black', r=0.010)
    face(-0.092, 0.092, 0.690, 0.762, 0.4320, 'c_screen', r=0.005)
    for x in (-0.055, 0.0, 0.055):
        pk_ = np.array([x, 0.664, 0.4270])
        soup.add('c_plastic', fk.turn([(0.0170, 0.0), (0.0160, 0.0120), (0.0, 0.0130)], pk_, pk.unit(np.array([0, 0.2, -1.0])), 18, deg=40)[:3], group='cabin')
    for x0, x1 in ((-0.708, -0.612), (0.612, 0.708)):
        face(x0, x1, 0.735, 0.792, 0.4790, 'grille_black', r=0.010)
    K.box(soup, 'c_plastic', (0.0, 0.330, 0.000), (0.200, 0.190, 0.880), 0.018, group='cabin')
    K.box(soup, 'c_leather', (0.0, 0.420, -0.300), (0.150, 0.060, 0.260), 0.020, group='cabin')
    K.box(soup, 'c_plastic', (0.0, 0.530, 0.480), (0.215, 0.250, 0.110), 0.012, group='cabin')


def tub(soup, L):
    """floor, bulkheads, the shelf behind the bench with the high stop lamp's housing"""
    q = lambda pts, mat, look: K.cabin_face(soup, pts, mat, look)
    q([(-0.735, 0.232, 0.78), (0.735, 0.232, 0.78), (0.735, 0.232, -0.90), (-0.735, 0.232, -0.90)], 'c_carpet', (0, 1, 0))
    q([(-0.735, 0.225, 0.770), (0.735, 0.225, 0.770), (0.77, 0.640, 0.760), (0.64, 0.835, 0.700), (-0.64, 0.835, 0.700), (-0.77, 0.640, 0.760)], 'c_plastic', (0, 0, -1))
    q([(-0.50, 0.222, -0.90), (0.50, 0.222, -0.90), (0.50, 0.222, -1.31), (-0.50, 0.222, -1.31)], 'c_carpet', (0, 1, 0))
    q([(-0.50, 0.222, -1.300), (0.50, 0.222, -1.300), (0.765, 0.560, -1.300), (0.765, 0.780, -1.300), (0.700, 0.900, -1.300), (-0.700, 0.900, -1.300), (-0.765, 0.780, -1.300), (-0.765, 0.560, -1.300)], 'c_plastic', (0, 0, 1))
    g = L['rear_glass']
    foot = g[rear_corner(L):][np.argsort(g[rear_corner(L):][:, 0])]
    u = np.linspace(-1, 1, 13)
    rows = []
    for z, y in ((-1.210, 0.8950), (-1.300, 0.9030), (-1.400, 0.9110), (-1.490, 0.9170), (-1.555, 0.9210)):
        w = float(np.nan_to_num(SH.seen(np.array([z]), np.array([y + 0.01]), 'x', 1, far=1.3)[0, 0], nan=0.68)) - 0.024
        rows.append(np.stack([u * min(w, 0.76), np.full(13, y), np.full(13, z)], 1))
    x = u * foot[:, 0].max()
    at = lambda k: np.interp(np.abs(x), foot[:, 0], foot[:, k])
    rows.append(np.stack([x, at(1) - 0.0100, at(2) + 0.0080], 1))
    soup.add('c_lining', fk.facing(pk.loft(np.array(rows), False, deg=45), (0, 1, 0)), group='cabin')
    K.box(soup, 'c_plastic', (0.0, 0.9330, -1.480), (0.260, 0.034, 0.060), 0.006, group='cabin')
    K.box(soup, 'c_stop', (0.0, 0.9345, -1.5110), (0.236, 0.022, 0.004), 0.001, group='cabin')
    for s in (1, -1):
        q([(0.50 * s, 0.222, -0.90), (0.50 * s, 0.560, -0.90), (0.50 * s, 0.560, -1.31), (0.50 * s, 0.222, -1.31)], 'c_plastic', (-s, 0, 0))
        q([(0.50 * s, 0.560, -0.90), (0.77 * s, 0.560, -0.90), (0.77 * s, 0.560, -1.31), (0.50 * s, 0.560, -1.31)], 'c_plastic', (0, 1, 0))
        q([(0.50 * s, 0.222, -0.90), (0.735 * s, 0.225, -0.90), (0.77 * s, 0.560, -0.90), (0.50 * s, 0.560, -0.90)], 'c_plastic', (0, 0, 1))


def furniture(soup, L):
    m = HK.Mesh('furniture')
    for x in (-0.37, 0.37):
        CC.seat(m, x, 0.225, -0.440, width=0.50, length=0.50, h=0.16, back=0.58, recline=18.0, headrest='bucket', bolster=1.10)
    CC.bench(m, -0.49, 0.49, 0.225, -1.030, length=0.38, h=0.20, back=0.52, recline=24.0, places=2)
    CC.steering_wheel(m, (-0.37, 0.775, 0.310), tilt=21.0, R=0.180)
    CC.gear_lever(m, 0.0, 0.430, 0.160)
    CC.hand_brake(m, 0.055, 0.430, -0.300)
    K.inside_mirror(soup, m, S.HOUSE, 1.120, 0.225)
    for s in (1, -1):
        CC.arm_rest(m, s * 0.735, 0.585, -0.30, 0.22, s)
    CC.shelf_speakers(m, 0.912, -1.400)
    fk.add_mesh(soup, m, group='cabin', deg=45)
    K.belts(soup, [(0.560, 1.085, -0.640), (0.555, 1.030, -0.620), (0.520, 0.905, -0.545), (0.545, 0.620, -0.420), (0.585, 0.330, -0.380)])
    driver.sit(soup, (-0.37, 0.225, -0.440, 0.16, 18.0), ((-0.37, 0.775, 0.310), 21.0, 0.180), HO)


PARTS = {f.__name__: f for f in (lining, cards, dash, tub, furniture)}

"""
The RX-7's (FD3S) cabin as far as it is seen through the glass: lining with the side windows cut out, door cards, dash with
the hood over five round dials and the middle panel turned to the driver, two seats, the high middle console, the small rear
bench, the carpeted floor under the rear window. Places read off the side photos s08 and s12 and one interior
(docs/ASSETS.md). The driver sits on the car's right.
"""
import math

import numpy as np

import car_common as CC
import driver
import fitkit as fk
import hayate_kit as HK
import panelkit as pk
import shiden_fittings as F
import shiden_panels as P
import shiden_surface as S
import skinkit as K
import surfkit as sk
from panelkit import unit

SH, HO = S.SHELL, S.HOUSE
CORNER = (0.440, None, -1.667)                                             # the rear window's lower corner
HOLD = 0.716                                                               # the luggage floor's height


def lining(soup, L):
    zz = np.array([-0.650, -0.550, -0.400, -0.250, -0.100, 0.020, 0.095])
    roof = HO.seen(np.zeros(len(zz)), zz, 'y', 1, far=1.6)[:, 1] - 0.0220
    foot = [(0.520, 0.8000), (0.10, 0.8080), (-0.50, 0.8250), (-0.90, 0.8450), (-1.20, 0.8480), (-1.50, 0.8480), (-1.660, 0.8560)]
    g = dict(L, rear_glass=L['glass'])
    K.lining(soup, SH, HO, P.SIDE_CHART, g, S.BELT, list(zip(roof, zz)), foot, K.nearest(L['glass'], CORNER) + 1)


def cards(soup, L):
    K.cards(soup, SH, HO, S.BELT, (0.390, -0.730, 0.215), [(-0.730, -1.020, 0.300)], [(0.12, 0.600), (-0.56, 0.580), (-0.64, 0.750), (0.10, 0.760)])
    # beside the luggage floor: from the floor up to the lining's foot
    zz, inn = np.linspace(-1.000, -1.655, 14), fk.sunk(SH, 0.0400)
    rows = [np.nan_to_num(inn.seen(zz, np.full(14, y), 'x', 1, far=1.3), nan=0.60) for y in (0.712, 0.760, 0.815, 0.866)]
    for q, y in zip(rows, (0.712, 0.760, 0.815, 0.866)):
        q[:, 1:] = np.stack([np.full(14, y), zz], 1)
    soup.add('c_lining', fk.facing(pk.loft(np.array(rows), False, deg=60), (-1, 0, 0)), both=True, group='cabin')


def dash(soup, L):
    """one moulding from door to door: low before the passenger, a deep hood over the dials, between them the panel that leans to the driver"""
    xs = np.unique(np.concatenate([np.linspace(-0.705, 0.705, 41), [-0.625, -0.600, -0.135, -0.110, -0.095, 0.105, 0.125]]))

    def edge(x):
        """its far end lies under the windscreen, below the black border's edge"""
        ax = np.array([min(abs(x), 0.690)])
        q = HO.seen(ax, F.COWL(ax) + 0.0040, 'y', 1, far=1.6)
        return (q - HO.normal(q) * 0.0120)[0]
    rows = []
    for x in xs:
        hood = float(sk.bump(-0.640, -0.570, -0.190, -0.105, x))
        pod = float(sk.bump(-0.150, -0.105, 0.100, 0.150, x))
        side = abs(x) / 0.705
        z0 = 0.170 + 0.050 * side ** 2 - 0.030 * hood - 0.010 * pod
        top = 0.8080 - 0.010 * side ** 2
        rise = 0.0740 * hood + 0.0240 * pod
        far = edge(x)
        w = max(-0.668, min(0.668, x))                                     # (the pillars' feet close in over the belt)
        rows.append([(x, 0.410, z0 + 0.140), (x, 0.500, z0 + 0.095), (x, 0.600, z0 + 0.045), (x, 0.700, z0 + 0.014), (x, top + rise - 0.030, z0 + 0.004), (w, top + rise - 0.008, z0 + 0.008),
                     (w, top + rise, z0 + 0.030), (w, top + rise * 0.97, z0 + 0.090), (w, top + rise * 0.55 + 0.003, z0 + 0.160), (w, top + rise * 0.10 + 0.004, z0 + 0.210),
                     (w, top + 0.0040, z0 + 0.210 + 0.50 * (far[2] - z0 - 0.210)), (w, min(far[1], 0.860) + 0.0020, far[2] - 0.030), (min(max(x, -0.690), 0.690), far[1], far[2])])
    soup.add('c_dash', fk.facing(pk.loft(np.array(rows), closed=False, deg=50), (0, 1, -0.3)), group='cabin')
    face = lambda *a, **k: K.facet_plate(soup, *a, **k)
    look = unit(np.array([0, 0.2, -1.0]))
    # five dials, the revolutions in the middle; the middle panel: two vents, the radio, three knobs; a vent at each end
    face(-0.590, -0.150, 0.722, 0.862, 0.1360, 'c_leather')
    K.dials(soup, [(-0.370, 0.798, 0.1520, 0.058), (-0.482, 0.786, 0.1500, 0.044), (-0.258, 0.786, 0.1500, 0.044), (-0.558, 0.768, 0.1460, 0.024), (-0.186, 0.768, 0.1460, 0.024)])
    face(-0.096, 0.098, 0.520, 0.800, 0.1540, 'c_plastic', r=0.016)
    for x in (-0.046, 0.046):
        face(x - 0.038, x + 0.038, 0.732, 0.790, 0.1530 + 0.0424, 'grille_black', r=0.012)
    face(-0.086, 0.088, 0.640, 0.715, 0.1530 + 0.0240, 'c_screen', r=0.005)
    for x in (-0.056, 0.001, 0.058):
        soup.add('c_leather', fk.turn([(0.0200, 0.0), (0.0185, 0.0120), (0.0, 0.0130)], np.array([x, 0.590, 0.1670]), look, 20, deg=40)[:3], group='cabin')
    for x in (-0.640, 0.620):
        face(x - 0.040, x + 0.040, 0.712, 0.772, 0.2040 - (0.018 if x < 0 else 0.0), 'grille_black', r=0.014)
    K.box(soup, 'c_plastic', (0.0, 0.330, -0.330), (0.230, 0.200, 1.000), 0.020, group='cabin')            # the tunnel
    K.box(soup, 'c_leather', (0.0, 0.450, -0.560), (0.170, 0.070, 0.300), 0.022, group='cabin')            # its lid
    K.box(soup, 'c_plastic', (0.0, 0.500, 0.190), (0.200, 0.260, 0.120), 0.012, group='cabin')
    K.box(soup, 'c_panel', (0.0, 0.434, -0.100), (0.150, 0.010, 0.240), 0.004, group='cabin')              # the lever's surround


def tub(soup, L):
    """floor, the bulkhead ahead, the step behind the seats, the carpeted floor under the rear window and the wall behind it"""
    q = lambda pts, mat, look: K.cabin_face(soup, pts, mat, look)
    q([(-0.770, 0.226, 0.62), (0.770, 0.226, 0.62), (0.770, 0.226, -0.86), (-0.770, 0.226, -0.86)], 'c_carpet', (0, 1, 0))
    q([(-0.770, 0.220, 0.610), (0.770, 0.220, 0.610), (0.780, 0.600, 0.580), (0.690, 0.800, 0.500), (-0.690, 0.800, 0.500), (-0.780, 0.600, 0.580)], 'c_plastic', (0, 0, -1))
    q([(-0.770, 0.220, -0.850), (0.770, 0.220, -0.850), (0.775, 0.480, -0.900), (-0.775, 0.480, -0.900)], 'c_carpet', (0, 0, 1))
    u = np.linspace(-1, 1, 15)
    wide = lambda y, z, m: min(float(np.nan_to_num(SH.seen(np.array([z]), np.array([y]), 'x', 1, far=1.3)[0, 0], nan=0.74)) - 0.050, m)
    rows = [np.stack([u * wide(y, z, 0.775), np.full(15, y), np.full(15, z)], 1) for y, z in ((0.480, -0.898), (0.500, -1.060), (0.660, -1.120), (HOLD - 0.008, -1.145), (HOLD, -1.170), (HOLD, -1.350), (HOLD, -1.500), (HOLD, -1.625))]
    g = L['glass']
    k = K.nearest(g, CORNER)
    low = g[k:][np.argsort(g[k:][:, 0])]
    x = u * low[:, 0].max()
    at = lambda i: np.interp(np.abs(x), low[:, 0], low[:, i])
    rows += [np.stack([u * wide(0.72, -1.64, 0.700), np.full(15, HOLD + 0.012), np.full(15, -1.640)], 1), np.stack([0.5 * x + 0.5 * u * 0.640, np.full(15, 0.850), np.full(15, -1.655)], 1), np.stack([x, at(1) - 0.0110, at(2) + 0.0060], 1)]
    soup.add('c_carpet', fk.facing(pk.loft(np.array(rows), False, deg=40), (0, 1, 0.3)), group='cabin')
    for s in (1, -1):                                                      # (what the door's front end leaves open is closed towards the engine)
        yy = np.linspace(0.230, 0.810, 12)
        far = SH.seen(np.full(12, 0.560), yy, 'x', 1, far=1.3)[:, 0] - 0.016
        q([*zip(s * far, yy, np.full(12, 0.560)), (0.670 * s, 0.810, 0.560), (0.740 * s, 0.600, 0.560), (0.740 * s, 0.230, 0.560)], 'c_plastic', (0, 0, -1))


def furniture(soup, L):
    m = HK.Mesh('furniture')
    for x, z in ((-0.370, -0.720), (0.370, -0.760)):
        CC.seat(m, x, 0.230, z, width=0.50, length=0.52, h=0.165, back=0.560, recline=20.0, headrest='bucket', bolster=1.25)
    CC.bench(m, -0.600, 0.600, 0.300, -1.080, length=0.26, h=0.190, back=0.240, recline=24.0, places=2)
    CC.steering_wheel(m, (-0.370, 0.765, 0.000), tilt=25.0, R=0.186)
    CC.gear_lever(m, 0.0, 0.440, -0.110)
    CC.hand_brake(m, -0.055, 0.445, -0.420)
    K.inside_mirror(soup, m, HO, 1.0950, 0.180)
    for s in (1, -1):
        CC.arm_rest(m, s * 0.745, 0.575, -0.60, -0.08, s)
    fk.add_mesh(soup, m, group='cabin', deg=45)
    K.belts(soup, [(0.600, 1.020, -0.735), (0.600, 0.930, -0.735), (0.545, 0.830, -0.745), (0.430, 0.780, -0.750)])
    driver.sit(soup, (-0.370, 0.230, -0.720, 0.165, 20.0), ((-0.370, 0.765, 0.000), 25.0, 0.186), HO)


PARTS = {f.__name__: f for f in (lining, cards, dash, tub, furniture)}

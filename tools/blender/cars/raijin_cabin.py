"""
The Impreza WRX STI's (GDB) cabin as far as it is seen through the glass: lining with the four side windows cut out, the inner
pillars between the doors, door cards with their blue cloth, dash with the hood over three dials and the silver middle panel,
seats and bench (dark with blue middles), wheel, levers, the shelf under the rear window. Places read off the side photos n043
and o130 and the interiors o002, o008, n312, n313, n367, n368 (docs/ASSETS.md). The driver sits on the car's right.
"""
import math

import numpy as np

import car_common as CC
import driver
import fitkit as fk
import hayate_kit as HK
import panelkit as pk
import raijin_fittings as F
import raijin_panels as P
import raijin_surface as S
import skinkit as K
import surfkit as sk
from panelkit import unit

SH, HO = S.SHELL, S.HOUSE
CORNER = (0.637, None, -1.500)                                             # the rear window's lower corner


def rear_corner(L):
    return K.nearest(L['rear_glass'], CORNER)


def lining(soup, L):
    top = ((1.3460, -1.078), (1.4035, -0.400), (1.3330, 0.250))
    foot = [(0.840, 0.8900), (0.50, 0.8950), (0.00, 0.9200), (-0.50, 0.9360), (-1.00, 0.9550), (-1.30, 0.9700), (-1.505, 0.9900)]
    K.lining(soup, SH, HO, P.SIDE_CHART, L, S.BELT, top, foot, rear_corner(L) + 1)
    # the trim on the pillar between the doors
    yy = np.linspace(1.345, 0.925, 8)
    zf, zr = (np.interp(yy, [p[0] for p in q][::-1], [p[1] for p in q][::-1]) for q in (F.B_FRONT, F.B_REAR))
    rows = []
    for y, a, b in zip(yy, zf + 0.034, zr - 0.034):
        o = np.array(sk.rounded([(a, 0.012), (a, 0.036), (b, 0.036), (b, 0.012)], [0, 0.014, 0.014, 0], 4))
        x = HO.seen(o[:, 0], np.full(len(o), y), 'x', 1, far=1.3)[:, 0] - o[:, 1]
        rows.append(np.stack([x, np.full(len(o), y), o[:, 0]], 1))
    soup.add('c_lining', fk.facing(pk.loft(np.array(rows), False, deg=50), (-1, 0, 0)), both=True, group='cabin')


def cards(soup, L):
    K.cards(soup, SH, HO, S.BELT, (0.720, -0.215, 0.215), [(-0.215, -1.100, 0.300)], [(0.42, 0.620), (-0.12, 0.620), (-0.12, 0.800), (0.34, 0.800)])
    soup.items[-1]['mat'] = 'c_cloth2'                                     # (blue, as the seats' middles)
    c = np.array(sk.rounded([(-0.32, 0.640), (-0.86, 0.640), (-0.96, 0.820), (-0.32, 0.820)], 0.03, 4))
    IN = fk.sunk(SH, 0.0565)
    q = IN.seen(c[:, 0], c[:, 1], 'x', 1, far=1.3)
    soup.add('c_cloth2', fk.turned_in(pk.panel(IN, sk.Flat('x'), fk.loop_of(q, K.HOLE), **K.COARSE)), both=True, group='cabin')


def dash(soup, L):
    """one moulding from door to door: a flat top, a hood before the driver, the middle a little proud"""
    xs = np.unique(np.concatenate([np.linspace(-0.735, 0.735, 41), [-0.60, -0.575, -0.165, -0.14, -0.125, -0.105, 0.105, 0.125]]))

    def edge(x):
        """its far end lies under the windscreen, below the black border's edge"""
        ax = np.array([min(abs(x), 0.700)])
        q = HO.seen(ax, F.COWL(ax) + 0.0040, 'y', 1, far=1.6)
        return (q - HO.normal(q) * 0.0120)[0]
    rows = []
    for x in xs:
        hood = float(sk.bump(-0.610, -0.530, -0.190, -0.130, x))
        pod = float(sk.bump(-0.150, -0.105, 0.105, 0.150, x))
        side = abs(x) / 0.735
        z0 = 0.500 + 0.060 * side ** 2 - 0.040 * hood - 0.016 * pod                      # the edge nearest the driver
        top = 0.9340 - 0.012 * side ** 2
        rise = 0.0640 * hood + 0.0180 * pod
        far = edge(x)
        x = max(-0.735, min(0.735, x))
        w = max(-0.700, min(0.700, x))                                                      # (the pillars' feet close in over the belt)
        rows.append([(x, 0.480, z0 + 0.115), (x, 0.590, z0 + 0.075), (x, 0.700, z0 + 0.030), (x, 0.815, z0 + 0.012), (x, top + rise - 0.030, z0 + 0.004), (w, top + rise - 0.008, z0 + 0.008),
                     (w, top + rise, z0 + 0.030), (w, top + rise * 0.97, z0 + 0.085), (w, top + rise * 0.55 + 0.003, z0 + 0.145), (w, top + rise * 0.10 + 0.004, z0 + 0.190),
                     (w, top + 0.0040, z0 + 0.190 + 0.60 * (far[2] - z0 - 0.190)), (w, far[1] + 0.0040, far[2] - 0.030), (min(max(x, -0.700), 0.700), far[1], far[2])])
    soup.add('c_dash', fk.facing(pk.loft(np.array(rows), closed=False, deg=50), (0, 1, -0.3)), group='cabin')
    face = lambda *a, **k: K.facet_plate(soup, *a, **k)
    look = unit(np.array([0, 0.2, -1.0]))
    # three dials with silver rings under the hood; the silver middle panel: two vents, the radio, three knobs; round vents at the ends
    face(-0.540, -0.200, 0.830, 0.972, 0.4560, 'c_leather')
    K.dials(soup, [(-0.368, 0.902, 0.4690, 0.056), (-0.476, 0.888, 0.4690, 0.044), (-0.260, 0.888, 0.4690, 0.044)])
    face(-0.108, 0.108, 0.665, 0.925, 0.4790, 'c_panel', r=0.016)
    for x in (-0.052, 0.052):
        face(x - 0.044, x + 0.044, 0.852, 0.908, 0.4760 + 0.0374, 'grille_black', r=0.008)
    face(-0.094, 0.094, 0.750, 0.835, 0.4770 + 0.0170, 'c_screen', r=0.005)
    for x in (-0.062, 0.0, 0.062):
        soup.add('c_leather', fk.turn([(0.0215, 0.0), (0.0200, 0.0120), (0.0, 0.0130)], np.array([x, 0.704, 0.4850]), look, 20, deg=40)[:3], group='cabin')
    for x in (-0.655, 0.655):
        c = np.array([x, 0.842, 0.5480])
        soup.add('c_panel', fk.turn([(0.0520, 0.0), (0.0510, 0.0070), (0.0440, 0.0060), (0.0430, 0.0)], c, look, 28, deg=40)[:3], group='cabin')
        soup.add('grille_black', fk.turn([(0.0430, 0.0015), (0.0, 0.0015)], c, look, 28, deg=40)[:3], group='cabin')
    K.box(soup, 'c_plastic', (0.0, 0.345, 0.120), (0.200, 0.210, 0.900), 0.018, group='cabin')
    K.box(soup, 'c_leather', (0.0, 0.470, -0.200), (0.150, 0.080, 0.260), 0.020, group='cabin')
    K.box(soup, 'c_plastic', (0.0, 0.560, 0.530), (0.215, 0.270, 0.110), 0.012, group='cabin')
    K.box(soup, 'c_panel', (0.0, 0.452, 0.270), (0.130, 0.008, 0.190), 0.003, group='cabin')          # the lever's surround


def tub(soup, L):
    """floor, bulkheads, the shelf under the rear window"""
    q = lambda pts, mat, look: K.cabin_face(soup, pts, mat, look)
    q([(-0.760, 0.236, 0.90), (0.760, 0.236, 0.90), (0.760, 0.236, -0.80), (-0.760, 0.236, -0.80)], 'c_carpet', (0, 1, 0))
    q([(-0.760, 0.230, 0.890), (0.760, 0.230, 0.890), (0.77, 0.640, 0.860), (0.70, 0.900, 0.790), (-0.70, 0.900, 0.790), (-0.77, 0.640, 0.860)], 'c_plastic', (0, 0, -1))
    q([(-0.760, 0.230, -0.795), (0.760, 0.230, -0.795), (0.775, 0.560, -1.000), (0.735, 0.975, -1.160), (-0.735, 0.975, -1.160), (-0.775, 0.560, -1.000)], 'c_plastic', (0, 0, 1))
    g = L['rear_glass']
    foot = g[rear_corner(L):][np.argsort(g[rear_corner(L):][:, 0])]
    u = np.linspace(-1, 1, 15)
    rows = []
    for z, y in ((-1.030, 0.9780), (-1.150, 0.9840), (-1.300, 0.9900), (-1.430, 0.9950), (-1.530, 0.9990)):
        w = float(np.nan_to_num(SH.seen(np.array([z]), np.array([y + 0.01]), 'x', 1, far=1.3)[0, 0], nan=0.68)) - 0.026
        rows.append(np.stack([u * min(w, 0.72), np.full(15, y), np.full(15, z)], 1))
    x = u * foot[:, 0].max()
    at = lambda k: np.interp(np.abs(x), foot[:, 0], foot[:, k])
    rows.append(np.stack([x, at(1) - 0.0110, at(2) + 0.0080], 1))
    soup.add('c_plastic', fk.facing(pk.loft(np.array(rows), False, deg=45), (0, 1, 0)), group='cabin')
    for s in (1, -1):                                                      # (what the door's front end leaves open is closed towards the engine)
        yy = np.linspace(0.240, 0.880, 12)
        far = SH.seen(np.full(12, 0.735), yy, 'x', 1, far=1.3)[:, 0] - 0.016
        q([*zip(s * far, yy, np.full(12, 0.735)), (0.700 * s, 0.880, 0.735), (0.740 * s, 0.700, 0.735), (0.740 * s, 0.240, 0.735)], 'c_plastic', (0, 0, -1))


def furniture(soup, L):
    m = HK.Mesh('furniture')
    for x, z in ((-0.355, -0.090), (0.355, -0.140)):
        CC.seat(m, x, 0.236, z, width=0.52, length=0.50, h=0.205, back=0.640, recline=20.0, headrest='bucket', bolster=1.15)
    CC.bench(m, -0.600, 0.600, 0.236, -0.700, length=0.46, h=0.230, back=0.640, recline=25.0, places=2)
    CC.steering_wheel(m, (-0.355, 0.900, 0.352), tilt=23.0, R=0.188)
    CC.gear_lever(m, 0.0, 0.450, 0.270)
    CC.hand_brake(m, 0.050, 0.455, -0.060)
    K.inside_mirror(soup, m, HO, 1.2550, 0.300)
    for s in (1, -1):
        CC.arm_rest(m, s * 0.755, 0.600, 0.02, 0.36, s)
        CC.arm_rest(m, s * 0.765, 0.620, -0.80, -0.48, s)
    CC.shelf_speakers(m, 0.992, -1.340)
    fk.add_mesh(soup, m, group='cabin', deg=45)
    # the belts' webbing, flat against the pillars' trim
    x = HO.seen(np.full(3, -0.332), np.array([1.190, 1.120, 0.930]), 'x', 1, far=1.3)[:, 0] - 0.0450
    for s in (1, -1):
        q = sk.through(np.array([(x[0], 1.190, -0.335), (x[1], 1.120, -0.330), (x[2], 0.930, -0.318), (0.700, 0.620, -0.300), (0.715, 0.330, -0.290)]) * [s, 1, 1], n=14)
        soup.add('c_leather', pk.sweep(q, (s, 0, 0.2), [(-0.022, -0.001), (0.022, -0.001), (0.022, 0.001), (-0.022, 0.001)], deg=40), group='cabin')
    driver.sit(soup, (-0.355, 0.236, -0.090, 0.205, 20.0), ((-0.355, 0.900, 0.352), 23.0, 0.188), HO)


PARTS = {f.__name__: f for f in (lining, cards, dash, tub, furniture)}

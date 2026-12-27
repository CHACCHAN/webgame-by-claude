"""
The R34 GT-R's cabin as far as it is seen through the glass: lining with the windows cut out, door cards, dash with the
instruments' hood and the display's pod in the middle, buckets, bench, wheel, levers (car_common's furniture).
Frame: that of r34_surface; the driver sits on the car's right.
"""
import math

import numpy as np

import car_common as CC
import driver
import fitkit as fk
import hayate_kit as HK
import panelkit as pk
import r34_details as D
import r34_panels as P
import r34_surface as R
import skinkit as K
import surfkit as sk
from panelkit import CUT

SH, HO = R.SHELL, R.HOUSE
RAW = pk.raw()
COARSE = dict(h=0.16, tol=0.0016, bend=12.0, turn=40.0, lmax=0.12)


def lining(soup, L):
    """headliner, pillars and quarters in one skin 22 mm inside the body, seen from within"""
    IN = fk.sunk(SH, 0.0220)
    screen = L['screen'][:-1]
    rear = L['rear_glass']
    m = lambda a, b, n: np.stack([np.zeros(n), np.linspace(a[1], b[1], n), np.linspace(a[2], b[2], n)], 1)
    foot = P.side_line([(0.700, 0.9000), (0.30, 0.8850), (-0.30, 0.8950), (-0.90, 0.9000), (-1.30, 0.8950), (-1.560, 0.8900)], SH, smooth=False)
    k = int(np.argmin(np.abs(rear[:, 2] + 1.52) + np.abs(rear[:, 0] - 0.645)))
    top = rear[:k + 1]
    # over the plane of symmetry, down the screen's edge, back along the belt, up the rear window's edge
    loop = [(np.array([(0, 1.300, -0.925), (0, 1.310, -0.40), (0, 1.262, 0.188)]), CUT), (screen, RAW), (foot, RAW), (top[::-1], RAW)]
    loop = sk.chain(*loop, near=0.09)
    inn = fk.sunk(HO, 0.0055)
    W = L['window']
    zz = np.linspace(-1.045, 0.560, 90)
    belt = P.side_line(np.stack([zz, R.BELT_Y(zz) + 0.012], 1), HO, smooth=False)
    o = np.vstack([W[W[:, 2] < 0.560], belt[1:-1]])
    hole = [fk.loop_of(fk.inset(HO, o, 0.020), RAW)]
    p = pk.panel(IN, P.SIDE_CHART, loop, hole, **COARSE)
    soup.add('c_lining', fk.turned_in(p), both=True, group='cabin')
    # from the lining's edge to the panes' black border, round windscreen and rear window
    for line in (L['screen'], L['rear_glass'][:k + 12]):
        q = sk.resample(line, 0.03)
        n = HO.normal(q)
        s = pk.unit(np.cross(n, pk.unit(np.gradient(q, axis=0))))
        c = np.array([0.0, 0.0, q[:, 2].mean() + (0.5 if line is L['screen'] else -0.4)])
        s = np.where((pk.dot(s, c - q) >= 0)[:, None], s, -s)
        a = pk.snap(IN, q - s * 0.004)
        b = pk.snap(HO, q + s * 0.014) - n * 0.0085
        r = pk.loft(np.array([a, b]), False, deg=60)
        soup.add('c_lining', fk.facing(r, (np.array([0.2, 0.9, -0.4]) - q).sum(0)), both=True, group='cabin')


def cards(soup, L):
    """door cards and the rear quarters' trim, 55 mm inside the flank"""
    IN = fk.sunk(SH, 0.0550)
    for z0, z1, y0, y1, n in ((0.690, -0.945, 0.205, None, 20), (-0.945, -1.330, 0.600, None, 8), (0.790, 0.690, 0.205, 0.720, 3)):
        zz = np.linspace(z0, z1, n)
        rows = []
        for t in np.linspace(0, 1, 11):
            y = y0 + ((R.BELT_Y(zz) - 0.004 if y1 is None else np.full(n, y1)) - y0) * t
            q = IN.seen(zz, y, 'x', 1, far=1.3)
            q[:, 0] = np.where(np.isnan(q[:, 0]), 0.70, q[:, 0])
            q[:, 1:] = np.stack([y, zz], 1)
            rows.append(q)
        soup.add('c_plastic', fk.facing(pk.loft(np.array(rows), False, deg=60), (-1, 0, 0)), both=True, group='cabin')
    # the ledge between card and glass, a cloth panel, the arm rest
    zz = np.linspace(0.62, -1.05, 24)
    a = P.side_line(np.stack([zz, R.BELT_Y(zz) - 0.004], 1), IN, smooth=False)
    b = P.side_line(np.stack([zz, R.BELT_Y(zz) + 0.006], 1), HO, smooth=False)
    soup.add('c_dash', fk.facing(pk.loft(np.array([a[:len(b)], b[:len(a)]]), False, deg=30), (0, 1, 0)), both=True, group='cabin')
    c = np.array(sk.rounded([(0.44, 0.66), (-0.46, 0.66), (-0.46, 0.80), (0.36, 0.80)], 0.03, 4))
    IN2 = fk.sunk(SH, 0.0565)
    q = IN2.seen(c[:, 0], c[:, 1], 'x', 1, far=1.3)
    soup.add('c_cloth', fk.turned_in(pk.panel(IN2, sk.Flat('x'), fk.loop_of(q, RAW), **COARSE)), both=True, group='cabin')


def dash(soup, L):
    """one moulding from door to door; its section over the car's width: a flat top, a hood before the driver, a pod in the middle"""
    xs = np.unique(np.concatenate([np.linspace(-0.765, 0.765, 41), [-0.60, -0.575, -0.185, -0.16, -0.135, -0.11, 0.11, 0.135]]))
    # its far end lies under the windscreen's foot
    def edge(x):
        ax = min(abs(x), 0.690)
        q = HO.seen(np.array([ax]), np.array([0.9030 + 0.010 * float(sk.ramp(0.60, 0.69, ax))]), 'z', 1, far=1.6)
        q = (q - HO.normal(q) * 0.0110)[0]
        return x, q[1], q[2]
    rows = []
    for x in xs:
        hood = float(sk.bump(-0.615, -0.545, -0.215, -0.150, x))
        pod = float(sk.bump(-0.150, -0.105, 0.105, 0.150, x))
        side = abs(x) / 0.765
        z0 = 0.455 + 0.050 * side ** 2 - 0.030 * hood - 0.012 * pod                      # the edge nearest the driver
        top = 0.8420 - 0.010 * side ** 2
        rise = 0.0500 * hood + 0.0400 * pod
        zs = 0.780 - 0.16 * x * x - 0.10 * x ** 4                                         # where the windscreen stands
        rows.append([(x, 0.470, z0 + 0.115), (x, 0.560, z0 + 0.075), (x, 0.660, z0 + 0.030), (x, 0.740, z0 + 0.012), (x, top + rise - 0.030, z0 + 0.004), (x, top + rise - 0.008, z0 + 0.008),
                     (x, top + rise, z0 + 0.030), (x, top + rise * 0.97, z0 + 0.085), (x, top + rise * 0.55 + 0.004, z0 + 0.150), (x, top + rise * 0.10 + 0.008, z0 + 0.215), (x, 0.8540, zs - 0.03), (x, 0.8620, zs + 0.03),
                     tuple(edge(x))])
    p = pk.loft(np.array(rows), closed=False, deg=50)
    soup.add('c_dash', fk.facing(p, (0, 1, -0.3)), group='cabin')
    # the instruments in their hood, the display and the gauges under it, vents, the stack
    def face(x0, x1, y0, y1, z, mat, lean=0.20, r=0.010, uv=False):
        o = np.array(sk.rounded([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], r, 4))
        q = np.stack([o[:, 0], o[:, 1], z + (o[:, 1] - y0) * lean], 1)
        soup.add(mat, fk.facing(pk.polygon(q), (0, 0.2, -1)), group='cabin')
    face(-0.535, -0.225, 0.755, 0.868, 0.4175, 'c_leather')
    m = HK.Mesh('dials')
    for x, r in ((-0.445, 0.047), (-0.330, 0.047), (-0.250, 0.024), (-0.512, 0.022)):
        c = np.array([x, 0.813, 0.4275])
        for a, b, mat, h in ((r, r * 0.95, 'c_metal', 0.004), (r * 0.95, r * 0.70, 'c_dial', 0.0025), (r * 0.70, 0.0, 'c_leather', 0.0025)):
            soup.add(mat, fk.turn([(a, h), (b, h)] if b else [(a, h), (0.0, h)], c, pk.unit(np.array([0, 0.2, -1.0])), 28, deg=40)[:3], group='cabin')
    face(-0.090, 0.090, 0.795, 0.862, 0.4375, 'c_screen', r=0.006)
    face(-0.100, 0.100, 0.650, 0.780, 0.4640, 'c_leather', r=0.008)
    face(-0.088, 0.088, 0.705, 0.770, 0.4625, 'satin_black', r=0.004)
    for x0, x1 in ((-0.735, -0.625), (0.625, 0.735), (0.170, 0.300)):
        face(x0, x1, 0.745, 0.800, 0.4760 if abs(x0) < 0.5 else 0.4940, 'grille_black', r=0.008)
    # console
    D.box(soup, 'c_plastic', (0.0, 0.350, 0.010), (0.200, 0.200, 0.900), 0.018, group='cabin')
    D.box(soup, 'c_leather', (0.0, 0.452, -0.300), (0.150, 0.050, 0.260), 0.020, group='cabin')
    D.box(soup, 'c_plastic', (0.0, 0.560, 0.500), (0.220, 0.260, 0.110), 0.012, group='cabin')


def tub(soup, L):
    """floor, bulkheads, the shelf behind the bench"""
    q = lambda pts, mat, look: soup.add(mat, fk.facing(pk.polygon(np.array(pts, float)), look), group='cabin')
    q([(-0.83, 0.222, 0.80), (0.83, 0.222, 0.80), (0.83, 0.222, -0.95), (-0.83, 0.222, -0.95)], 'c_carpet', (0, 1, 0))
    q([(-0.83, 0.205, 0.78), (0.83, 0.205, 0.78), (0.80, 0.660, 0.79), (0.66, 0.870, 0.80), (-0.66, 0.870, 0.80), (-0.80, 0.660, 0.79)], 'c_plastic', (0, 0, -1))
    q([(-0.52, 0.222, -0.95), (0.52, 0.222, -0.95), (0.52, 0.222, -1.36), (-0.52, 0.222, -1.36)], 'c_carpet', (0, 1, 0))
    q([(-0.80, 0.222, -1.350), (0.80, 0.222, -1.350), (0.80, 0.780, -1.350), (0.735, 0.925, -1.350), (-0.735, 0.925, -1.350), (-0.80, 0.780, -1.350)], 'c_plastic', (0, 0, 1))
    # the shelf behind the bench up to the rear window's foot, as wide as the body leaves it
    g = L['rear_glass']
    k = int(np.argmin(np.abs(g[:, 2] + 1.52) + np.abs(g[:, 0] - 0.645)))
    foot = g[k:][np.argsort(g[k:][:, 0])]
    u = np.linspace(-1, 1, 13)
    rows = []
    for z, y in ((-1.250, 0.9200), (-1.350, 0.9300), (-1.450, 0.9380), (-1.540, 0.9420), (-1.620, 0.9450)):
        w = float(np.nan_to_num(HO.seen(np.array([z]), np.array([y + 0.02]), 'x', 1, far=1.3)[0, 0], nan=0.70)) - 0.012
        rows.append(np.stack([u * min(w, 0.79), np.full(13, y), np.full(13, z)], 1))
    x = u * foot[:, 0].max()
    n = SH.normal(np.stack([np.abs(x), np.interp(np.abs(x), foot[:, 0], foot[:, 1]), np.interp(np.abs(x), foot[:, 0], foot[:, 2])], 1))
    rows.append(np.stack([x, np.interp(np.abs(x), foot[:, 0], foot[:, 1]) - 0.0100, np.interp(np.abs(x), foot[:, 0], foot[:, 2]) + 0.0080], 1))
    soup.add('c_lining', fk.facing(pk.loft(np.array(rows), False, deg=45), (0, 1, 0)), group='cabin')
    for s in (1, -1):
        q([(0.52 * s, 0.222, -0.95), (0.52 * s, 0.600, -0.95), (0.52 * s, 0.600, -1.36), (0.52 * s, 0.222, -1.36)], 'c_plastic', (-s, 0, 0))
        q([(0.52 * s, 0.600, -0.95), (0.80 * s, 0.600, -0.95), (0.80 * s, 0.600, -1.36), (0.52 * s, 0.600, -1.36)], 'c_plastic', (0, 1, 0))
        q([(0.52 * s, 0.222, -0.95), (0.80 * s, 0.222, -0.95), (0.80 * s, 0.600, -0.95), (0.52 * s, 0.600, -0.95)], 'c_plastic', (0, 0, 1))


def furniture(soup, L):
    dy = -R.LIFT
    m = HK.Mesh('furniture')
    for x in (-0.37, 0.37):
        CC.seat(m, x, 0.25 + dy, -0.34, width=0.50, length=0.50, h=0.15, back=0.60, recline=16.0, headrest='bucket', bolster=1.25)
    CC.bench(m, -0.51, 0.51, 0.25 + dy, -1.02, length=0.42, h=0.15, back=0.62, recline=22.0)
    CC.steering_wheel(m, (-0.37, 0.80 + dy, 0.345), tilt=22.0, R=0.180)
    CC.gear_lever(m, 0.0, 0.46 + dy, 0.14)
    CC.hand_brake(m, 0.055, 0.46 + dy, -0.38)
    K.inside_mirror(soup, m, R.HOUSE, 1.205 + dy, 0.165)
    for s in (1, -1):
        CC.arm_rest(m, s * 0.775, 0.60 + dy, -0.30, 0.22, s)
    CC.shelf_speakers(m, 0.938, -1.42)
    fk.add_mesh(soup, m, group='cabin', deg=45)
    # belts from the pillars to the seats' shoulders
    for s in (1, -1):
        a = np.array([(0.585, 1.125, -0.560), (0.580, 1.060, -0.535), (0.535, 0.930, -0.450), (0.560, 0.640, -0.330), (0.600, 0.330, -0.300)]) * [s, 1, 1]
        q = sk.through(a, n=14)
        soup.add('c_leather', pk.sweep(q, (0, 0.2, 1.0), [(-0.022, -0.001), (0.022, -0.001), (0.022, 0.001), (-0.022, 0.001)], deg=40), group='cabin')
    driver.sit(soup, (-0.37, 0.25 + dy, -0.34, 0.15, 16.0), ((-0.37, 0.80 + dy, 0.345), 22.0, 0.180), HO)


PARTS = {f.__name__: f for f in (lining, cards, dash, tub, furniture)}

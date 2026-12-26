"""
The AE86's cabin as far as it is seen through the glass: lining with the doors' and the quarters' windows cut out, door cards,
the flat dash with the square hood over its dials, seats, bench, wheel, levers, the hold under the hatch (car_common's
furniture, skinkit's panels). The driver sits on the car's right. Frame: that of hayate_surface.
"""
import numpy as np

import car_common as CC
import driver
import fitkit as fk
import hayate_fittings as F
import hayate_kit as HK
import hayate_panels as P
import hayate_surface as S
import panelkit as pk
import skinkit as K
import surfkit as sk
from skinkit import CUT, HOLE

SH, HO = S.SHELL, S.HOUSE
CORNER = (0.5450, None, -1.7200)                                           # the rear window's lower corner
FOOT = [(0.6050, 0.8640), (0.5300, 0.8180), (0.3000, 0.8130), (0.0, 0.8140), (-0.5500, 0.8230), (-0.9500, 0.8300), (-1.3000, 0.8420), (-1.6000, 0.8760), (-1.7450, 0.9020)]      # where the lining ends under the windows (z, y)
belt = lambda z: S.BELT(np.asarray(z, float)) + 0.0180                      # the glass' lower edge


def lining(soup, L):
    """headliner, pillars and quarters in one skin inside the body, both side windows cut out; the strips to the panes' borders"""
    IN, inn = fk.sunk(SH, 0.0220), fk.sunk(HO, 0.0055)
    n = K.nearest(L['glass'], CORNER) + 1
    up = L['glass'][:n]
    screen = np.vstack([L['screen_top'][:-1], L['screen_side']])
    foot = K.side_line(FOOT, SH, smooth=False)
    back = K.top_line([(0.7080, -1.7450), (0.6500, -1.7400), (0.5900, -1.7280), (float(up[-1, 0]) + 0.004, float(up[-1, 2]))], SH, smooth=False)
    mid = np.array([(0, 1.2360, -1.0930), (0, 1.2700, -0.930), (0, 1.3000, -0.50), (0, 1.2960, -0.05), (0, 1.2700, 0.131)])
    loop = sk.chain((mid, CUT), (screen, HOLE), (foot, HOLE), (back, HOLE), (up[::-1], HOLE), near=0.12)
    holes = [fk.loop_of(fk.inset(b, L[w][:-1], lambda Q, d=d: d), HOLE) for b, w, d in ((HO, 'window', 0.0200), (SH, 'quarter', 0.0180))]
    p = pk.panel(IN, P.SIDE_CHART, loop, holes, **K.COARSE)
    m = len(soup.items)
    soup.add('c_lining', fk.turned_in(p), both=True, group='cabin')
    for i in soup.items[m:]:                                                # what lies under the windows is black trim, not headlining
        q = i['P'][i['T']]
        low = (q[..., 1] < belt(q[..., 2]) + 0.045).all(1) | ((q[..., 2] < -1.60) & (q[..., 1] < 1.02)).all(1)
        soup.items.append({**i, 'T': i['T'][low], 'mat': 'c_plastic'})
        i['T'] = i['T'][~low]
    for line, far in ((screen, 0.5), (L['glass'][:n + 6], -0.4)):
        q = sk.resample(line, 0.03)
        nn = HO.normal(q)
        s = pk.unit(np.cross(nn, pk.unit(np.gradient(q, axis=0))))
        c = np.array([0.0, 0.0, q[:, 2].mean() + far])
        s = np.where((pk.dot(s, c - q) >= 0)[:, None], s, -s)
        r = pk.loft(np.array([pk.snap(IN, q - s * 0.004), pk.snap(HO, q + s * 0.014) - nn * 0.0085]), False, deg=60)
        soup.add('c_lining', fk.facing(r, (np.array([0.2, 0.9, -0.4]) - q).sum(0)), both=True, group='cabin')


def cards(soup, L):
    K.cards(soup, SH, HO, belt, (0.500, -0.600, 0.215), [(-0.600, -1.100, 0.560)], [(0.36, 0.560), (-0.44, 0.560), (-0.44, 0.730), (0.30, 0.730)])


def dash(soup, L):
    """a flat top from door to door, the driver's square hood standing on it, the upright middle panel under it"""
    xs = np.unique(np.concatenate([np.linspace(-0.780, 0.780, 41), [-0.605, -0.590, -0.575, -0.160, -0.145, -0.130]]))

    def edge(x):
        """its far end lies under the windscreen, below the rubber's edge"""
        ax = np.array([min(abs(x), 0.660)])
        q = HO.seen(ax, F.COWL(ax) + 0.0050, 'z', 1, far=1.4)
        return (q - HO.normal(q) * 0.0110)[0]
    rows = []
    for x in xs:
        hood = float(sk.bump(-0.612, -0.578, -0.157, -0.123, x))
        side = min(abs(x), 0.745) / 0.745
        z0 = 0.420 + 0.030 * side ** 2 - 0.045 * hood                         # the edge nearest the driver
        top, rise = 0.8350, 0.0560 * hood
        far = edge(x)
        k = float(np.clip((far[2] - 0.030 - z0) / 0.250, 0.25, 1.0))
        w = max(-0.700, min(0.700, x))                                       # (the pillars' feet close in over the belt)
        rows.append([(x, 0.440, z0 + 0.120 * k), (x, 0.540, z0 + 0.085 * k), (x, 0.640, z0 + 0.045 * k), (x, 0.725, z0 + 0.022 * k), (x, top + rise - 0.024, z0 + 0.004), (w, top + rise - 0.005, z0 + 0.008 * k),
                     (w, top + rise, z0 + 0.024 * k), (w, top + rise * 0.98 + 0.002, z0 + 0.110 * k), (w, top + rise * 0.50 + 0.006, z0 + 0.160 * k), (w, top + 0.010, z0 + 0.175 * k),
                     (w, 0.8600, z0 + 0.175 * k + 0.50 * (far[2] - z0 - 0.175 * k)), (w, 0.8900, far[2] - 0.050), (min(max(x, -0.660), 0.660), far[1], far[2])])
    soup.add('c_dash', fk.facing(pk.loft(np.array(rows), closed=False, deg=50), (0, 1, -0.3)), group='cabin')
    face = lambda *a, **k: K.facet_plate(soup, *a, **k)
    face(-0.570, -0.165, 0.738, 0.872, 0.3820, 'c_leather', r=0.008)        # the instruments
    K.dials(soup, [(-0.300, 0.806, 0.3915, 0.050), (-0.430, 0.806, 0.3915, 0.050), (-0.520, 0.812, 0.3915, 0.028), (-0.208, 0.812, 0.3915, 0.026)])
    face(-0.105, 0.105, 0.590, 0.822, 0.4060, 'c_plastic', r=0.008)          # the middle panel: vents, the heater's levers, radio
    for x in (-0.052, 0.052):
        face(x - 0.044, x + 0.044, 0.768, 0.812, 0.4030 + 0.0350, 'grille_black', r=0.005)
    face(-0.092, 0.092, 0.700, 0.756, 0.4030 + 0.0215, 'c_leather', r=0.004)
    face(-0.090, 0.090, 0.632, 0.684, 0.4030 + 0.0080, 'c_screen', r=0.004)
    for x0, x1 in ((-0.735, -0.640), (0.640, 0.735), (0.330, 0.480)):
        face(x0, x1, 0.752, 0.800, 0.4340 if abs(x0) > 0.5 else 0.4180, 'grille_black', r=0.005)
    K.box(soup, 'c_plastic', (0.0, 0.330, -0.060), (0.190, 0.190, 0.880), 0.018, group='cabin')
    K.box(soup, 'c_plastic', (0.0, 0.490, 0.455), (0.205, 0.240, 0.110), 0.010, group='cabin')


def tub(soup, L):
    """floor, bulkheads, the boxes over the rear wheels"""
    q = lambda pts, mat, look: K.cabin_face(soup, pts, mat, look)
    q([(-0.755, 0.232, 0.700), (0.755, 0.232, 0.700), (0.755, 0.232, -0.80), (-0.755, 0.232, -0.80)], 'c_carpet', (0, 1, 0))
    q([(-0.750, 0.225, 0.690), (0.750, 0.225, 0.690), (0.765, 0.640, 0.650), (0.665, 0.830, 0.580), (-0.665, 0.830, 0.580), (-0.765, 0.640, 0.650)], 'c_plastic', (0, 0, -1))
    q([(-0.50, 0.222, -0.80), (0.50, 0.222, -0.80), (0.50, 0.222, -1.11), (-0.50, 0.222, -1.11)], 'c_carpet', (0, 1, 0))
    q([(-0.50, 0.222, -1.100), (0.50, 0.222, -1.100), (0.755, 0.560, -1.100), (0.740, 0.720, -1.100), (-0.740, 0.720, -1.100), (-0.755, 0.560, -1.100)], 'c_plastic', (0, 0, 1))
    for s in (1, -1):
        q([(0.752 * s, 0.225, 0.480), (0.752 * s, 0.225, 0.700), (0.765 * s, 0.640, 0.660), (0.735 * s, 0.790, 0.580), (0.750 * s, 0.800, 0.480)], 'c_plastic', (-s, 0, 0))
        yy = np.linspace(0.240, 0.835, 12)                                     # (the door's front end: nothing of its skin's inside is seen)
        far = SH.seen(np.full(12, 0.506), yy, 'x', 1, far=1.3)[:, 0] - 0.016
        q([*zip(s * far, yy, np.full(12, 0.506)), (0.700 * s, 0.835, 0.506), (0.735 * s, 0.700, 0.506), (0.745 * s, 0.240, 0.506)], 'c_plastic', (0, 0, -1))
        q([(0.50 * s, 0.222, -0.80), (0.50 * s, 0.700, -0.80), (0.50 * s, 0.700, -1.11), (0.50 * s, 0.222, -1.11)], 'c_plastic', (-s, 0, 0))
        q([(0.50 * s, 0.700, -0.80), (0.765 * s, 0.700, -0.80), (0.765 * s, 0.700, -1.11), (0.50 * s, 0.700, -1.11)], 'c_plastic', (0, 1, 0))
        q([(0.50 * s, 0.222, -0.80), (0.755 * s, 0.225, -0.80), (0.765 * s, 0.700, -0.80), (0.50 * s, 0.700, -0.80)], 'c_plastic', (0, 0, 1))


def hold(soup, L):
    """the hold: a high carpeted floor, its sides up to the lining, its end up to the rear window's lower edge"""
    y0 = 0.7000
    foot = np.array(FOOT)[::-1]
    zz = np.array([-1.090, -1.21, -1.33, -1.45, -1.56, -1.65, -1.715])
    yf = np.interp(zz, foot[:, 0], foot[:, 1]) + 0.004
    k = len(zz)
    x = SH.seen(zz, yf, 'x', 1, far=1.3)[:, 0] - 0.0240
    side = [np.stack([x, yf, zz], 1), np.stack([x - 0.006, yf - 0.030, zz], 1), np.stack([x - 0.030, np.full(k, y0 + 0.025), zz], 1), np.stack([x - 0.060, np.full(k, y0), zz], 1)]
    g = L['glass'][K.nearest(L['glass'], CORNER):]
    g = sk.resample(g[np.argsort(-g[:, 0])], 0.06)
    g[:, 0] = np.maximum(g[:, 0], 0)
    n = len(g)
    end = [g + [0, -0.0100, 0.0080], np.stack([g[:, 0] * 1.02, g[:, 1] - 0.040, g[:, 2] + 0.014], 1), np.stack([g[:, 0] * 1.00, np.full(n, y0 + 0.025), g[:, 2] + 0.035], 1), np.stack([g[:, 0] * 0.96, np.full(n, y0), g[:, 2] + 0.060], 1)]
    rows = [np.vstack([a, b]) for a, b in zip(side, end)]
    soup.add('c_carpet', K.into(pk.loft(np.array(rows), False, deg=50), (0.0, 1.00, -1.40)), both=True, group='cabin')
    soup.add('c_carpet', fk.facing(pk.polygon(np.vstack([rows[-1], [(0.0, y0, zz[0])]])), (0, 1, 0)), both=True, group='cabin')


def furniture(soup, L):
    m = HK.Mesh('furniture')
    for x in (-0.355, 0.355):
        CC.seat(m, x, 0.225, -0.480, width=0.49, length=0.50, h=0.17, back=0.56, recline=20.0, headrest='posts', bolster=1.1)
    CC.bench(m, -0.48, 0.48, 0.225, -1.010, length=0.40, h=0.20, back=0.46, recline=22.0, places=2)
    CC.steering_wheel(m, (-0.355, 0.770, 0.250), tilt=24.0, R=0.182)
    CC.gear_lever(m, 0.0, 0.420, 0.140)
    CC.hand_brake(m, 0.050, 0.420, -0.300)
    K.inside_mirror(soup, m, HO, 1.1480, 0.1450, foot=1.2300)
    for s in (1, -1):
        CC.arm_rest(m, s * 0.735, 0.560, -0.30, 0.24, s)
    fk.add_mesh(soup, m, group='cabin', deg=45)
    K.belts(soup, [(0.560, 1.060, -0.645), (0.555, 1.005, -0.625), (0.515, 0.880, -0.580), (0.530, 0.600, -0.460), (0.565, 0.330, -0.420)])
    driver.sit(soup, (-0.355, 0.225, -0.480, 0.17, 20.0), ((-0.355, 0.770, 0.250), 24.0, 0.182), HO)


PARTS = {f.__name__: f for f in (lining, cards, dash, tub, hold, furniture)}

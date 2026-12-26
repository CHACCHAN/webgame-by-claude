"""
The Yangwang U9's cabin as far as it is seen through the glass: the black headliner with the pillars, a wide pale dashboard under
the long windscreen with a hood over the driver's dials, the upright screen in the middle, door trims, two bucket seats with
red belts, the bulkhead behind them (car_common's furniture, skinkit's panels). The driver sits on the car's left.
"""
import math

import numpy as np

import car_common as CC
import driver
import fitkit as fk
import hayate_kit as HK
import meshkit as mk
import panelkit as pk
import skinkit as K
import surfkit as sk
import u9_fittings as F
import u9_surface as S
from skinkit import CUT, HOLE
from surfkit import ramp

HO, B, G = S.HOUSE, S.BASE, S.LINE
BULK = -0.5300                                                             # the bulkhead behind the seats


def inside(d):
    return fk.sunk(HO, d)


def lining(soup, L):
    """roof and pillars from within, in one skin; the frame round the side window; the panel behind it"""
    IN = inside(0.0200)
    r = F.screen_line(L)
    top, side = r[1][0], r[2][0]
    wnt = mk.fair(G['WNT'], 0.08)
    rail = mk.fair(np.vstack([wnt[-1:], [[0.5830, 1.1960, -0.3800], [0.5750, 1.1980, -0.5300], [0.5650, 1.1970, -0.6600]]]), 0.05)
    x = np.linspace(0.5650, 0.0, 14)
    end = np.stack([x, 0 * x, 0 * x - 0.6600], 1)
    end = HO.seen(end[:, 0], end[:, 2], 'y', 1, far=1.6)
    end[-1, 0] = 0.0
    top_, side_, wnt_, rail_, end_ = (pk.snap(IN, pk.snap(HO, q, n=6), n=8) for q in (top, side, wnt, rail, end))
    for q in (top_, end_):
        q[np.argmin(np.abs(q[:, 0])), 0] = 0.0
    mid = IN.seen(np.zeros(40), np.linspace(end_[-1, 2], top_[0, 2], 40), 'y', 1, far=1.6)
    mid[:, 0] = 0.0
    mid[0], mid[-1] = end_[-1], top_[0]
    loop = mk.ring((mid, CUT), (top_, HOLE), (side_, HOLE), (np.stack([side_[-1], wnt_[0]]), HOLE), (np.vstack([wnt_, rail_[1:]]), HOLE), (end_, HOLE))
    p = pk.panel(IN, sk.Flat('y'), loop, h=0.14, tol=0.0015, bend=3.0, turn=30)
    soup.add('c_liner', fk.turned_in(p), both=True, group='cabin')
    # the edges of that skin out to the glass: along the windscreen and along the side window
    for a, b, look in ((top_, top, (0, 0.3, 1)), (side_, side, (-0.4, 0.3, 0.6)), (np.vstack([wnt_, rail_[1:]]), np.vstack([wnt, rail[1:]]), (0.6, -0.6, 0))):
        m = 40
        a, b = mk.even(a, m), mk.even(b, m) - HO.normal(mk.even(b, m)) * 0.0070
        soup.add('c_liner', fk.facing(pk.loft(np.array([a, b]), False, deg=60), look), both=True, group='cabin')


def cards(soup, L):
    """the door's trim: a ledge under the glass, a pale panel under it, black below; behind the door the side of the bulkhead"""
    z = np.linspace(1.0500, BULK - 0.02, 34)
    b = mk.fair(G['BLT'], 0.09)
    b = b[np.argsort(b[:, 2])]
    x, y = np.interp(z, b[:, 2], b[:, 0]), np.interp(z, b[:, 2], b[:, 1])
    x = np.minimum(x, np.interp(z, (0.60, 0.80, 1.05), (0.80, 0.80, 0.78)))
    f = lambda dx, yy: np.stack([x - dx, yy, z], 1)
    rows = [f(0.002, y - 0.006), f(0.050, y - 0.012), f(0.062, y - 0.030), f(0.070, y * 0.55 + 0.32), f(0.045, 0 * y + 0.640), f(0.060, 0 * y + 0.560), f(0.090, 0 * y + 0.320), f(0.110, 0 * y + 0.210)]
    for a, c, mat, look in ((0, 3, 'c_dash_pale', (-0.4, 1, 0)), (2, 5, 'c_plastic', (-1, 0, 0)), (4, 8, 'c_plastic', (-1, 0.1, 0))):
        soup.add(mat, fk.facing(pk.loft(np.array(rows[a:c + 1 if c < 8 else 8]), False, deg=40), look), both=True, group='cabin')
    # behind the window's rear bar: the panel's inside
    a, c = np.array([(0.5700, 1.1700, -0.4000), (0.6500, 1.0800, -0.3750), (0.7050, 0.9700, -0.3300)]), np.array([(0.5550, 1.1750, -0.6600), (0.6200, 1.0900, -0.6600), (0.6800, 0.9900, -0.6600)])
    soup.add('c_liner', fk.facing(pk.loft(np.array([mk.even(a, 10), mk.even(c, 10)]), False, deg=60), (-1, 0, 0.3)), both=True, group='cabin')


def dash(soup, L):
    """one pale moulding from door to door under the windscreen, a hood over the driver's dials, the upright screen in the middle"""
    foot = F.FOOT(HO)[::-1]                                                 # middle → corner
    xs = np.unique(np.concatenate([np.linspace(-0.78, 0.78, 41), [-0.10, 0.10, 0.16, 0.20, 0.54, 0.58]]))
    rows = []
    for x in xs:
        ax = min(abs(x), 0.720)
        far = np.array([np.interp(ax, foot[:, 0], foot[:, i]) for i in range(3)])
        far = far - [0, 0.0140, 0.0100]
        hood = float(sk.bump(0.150, 0.215, 0.525, 0.590, x))
        s = (abs(x) / 0.78) ** 2
        z0 = 0.8600 - 0.050 * hood + 0.030 * s
        y0 = 0.8060 + 0.006 * s
        w = max(-0.720, min(0.720, x))
        rows.append([(x, 0.4400, z0 + 0.170), (x, 0.5600, z0 + 0.120), (x, 0.6700, z0 + 0.055), (x, 0.7300, z0 + 0.020), (x, y0 - 0.030 + 0.030 * hood, z0 + 0.004), (x, y0 - 0.006 + 0.0420 * hood, z0 + 0.008),
                     (w, y0 + 0.0480 * hood, z0 + 0.030), (w, y0 + 0.004 + 0.0440 * hood, z0 + 0.110), (w, y0 + 0.008 + 0.018 * hood, z0 + 0.190), (w, y0 + 0.014, z0 + 0.270), (w, 0.5 * (y0 + 0.014 + far[1]) + 0.004, 0.5 * (z0 + 0.27 + far[2])), (w, far[1], far[2])])
    rows = np.array(rows)
    soup.add('c_dash_pale', fk.facing(pk.loft(rows[:, 5:], False, deg=50), (0, 1, 0)), group='cabin')
    soup.add('c_plastic', fk.facing(pk.loft(rows[:, :6], False, deg=50), (0, 0, -1)), group='cabin')
    face = lambda *a, **k: K.facet_plate(soup, *a, **k)
    face(0.225, 0.500, 0.745, 0.835, 0.8300, 'c_screen', r=0.008)                       # the driver's dials
    face(-0.125, 0.105, 0.500, 0.800, 0.8160, 'c_screen', lean=0.28, r=0.012)            # the upright screen
    face(-0.135, 0.115, 0.490, 0.810, 0.8200, 'c_plastic', lean=0.28, r=0.014)
    face(-0.560, -0.260, 0.745, 0.785, 0.8560, 'c_screen', r=0.008)                      # the passenger's
    # the loudspeaker's dark field on the top
    o = np.array([(-0.1400, 1.2300), (0.1400, 1.2300), (0.1050, 1.3900), (-0.1050, 1.3900)])
    y = lambda z: np.interp(z, rows[20][:, 2][6:], rows[20][:, 1][6:])
    q = np.array(sk.rounded(o, 0.02, 4))
    soup.add('c_dash', fk.facing(pk.polygon(np.stack([q[:, 0], y(q[:, 1]) + 0.0060, q[:, 1]], 1)), (0, 1, 0)), group='cabin')
    K.box(soup, 'c_plastic', (0.0, 0.3300, 0.330), (0.230, 0.260, 1.060), 0.020, group='cabin')
    K.box(soup, 'c_dash_pale', (0.0, 0.4760, 0.140), (0.190, 0.050, 0.420), 0.022, group='cabin')


def tub(soup, L):
    """floor, the footwell's end, the bulkhead behind the seats"""
    q = lambda pts, mat, look: K.cabin_face(soup, pts, mat, look)
    q([(-0.780, 0.205, 1.150), (0.780, 0.205, 1.150), (0.780, 0.205, BULK), (-0.780, 0.205, BULK)], 'c_carpet', (0, 1, 0))
    q([(-0.740, 0.200, 1.140), (0.740, 0.200, 1.140), (0.780, 0.780, 1.050), (-0.780, 0.780, 1.050)], 'c_carpet', (0, 0, -1))
    x = np.linspace(-0.585, 0.585, 15)
    t = inside(0.0200).seen(np.abs(x), 0 * x + BULK, 'y', 1, far=1.6)[:, 1]
    y = np.where(np.isnan(t), 1.18, t) + 0.004
    q([(-0.770, 0.200, BULK), (0.770, 0.200, BULK), (0.770, 0.860, BULK), (0.690, 0.990, BULK), *zip(x[::-1], y[::-1], 0 * x + BULK), (-0.690, 0.990, BULK), (-0.770, 0.860, BULK)], 'c_carpet', (0, 0, 1))
    # the shelf between the bulkhead and the headliner's end
    K.box(soup, 'c_plastic', (0.0, 0.9450, BULK + 0.030), (1.300, 0.050, 0.060), 0.015, group='cabin')


def furniture(soup, L):
    m = HK.Mesh('furniture')
    for x in (-0.365, 0.365):
        CC.seat(m, x, 0.200, -0.060, width=0.510, length=0.500, h=0.150, back=0.600, recline=25.0, headrest='bucket', bolster=1.35, cloth='c_seat', insert='c_seat2')
    CC.steering_wheel(m, (0.365, 0.7450, 0.6700), tilt=20.0, R=0.178)
    K.inside_mirror(soup, m, HO, 1.1180, 0.3300, foot=1.1900)
    for s in (1, -1):
        CC.arm_rest(m, s * 0.735, 0.600, 0.020, 0.560, s)
    fk.add_mesh(soup, m, group='cabin', deg=45)
    for s in (1, -1):
        v = sk.through(np.array([(0.5800, 1.0900, -0.5050), (0.5600, 1.0300, -0.4550), (0.5200, 0.9000, -0.3400), (0.5000, 0.6400, -0.1500), (0.5500, 0.3400, 0.0200)]) * [s, 1, 1], n=14)
        soup.add('c_belt', pk.sweep(v, (0, 0.2, 1.0), [(-0.0230, -0.001), (0.0230, -0.001), (0.0230, 0.0012), (-0.0230, 0.0012)], deg=40), group='cabin')
    driver.sit(soup, (0.365, 0.200, -0.060, 0.150, 25.0), ((0.365, 0.7450, 0.6700), 20.0, 0.178), HO)


PARTS = {f.__name__: f for f in (lining, cards, dash, tub, furniture)}

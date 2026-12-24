"""
The S15 spec-R's wheels, tyres, brakes, arch liners, underside and tail pipes. The 16 inch five-spoke wheel is measured on
both wheels of photo r14, turned square on through its solved camera (docs/ASSETS.md): broad spokes that run out into the rim,
a hollow between two ridges from their middle outwards, the hub a centimetre behind the lip with five deep wells. Wheel parts
are made for a LEFT wheel round its centre (outer side +x) and turned, not mirrored, for the right side.
"""
import math

import numpy as np

import car_common as CC
import fitkit as fk
import hayate_kit as HK
import panelkit as pk
import s15_panels as P
import s15_surface as S
import skinkit as K
import surfkit as sk
from panelkit import raw, unit
from surfkit import ramp

SH = S.SHELL
R_OUT = 0.3100
TYRE = (0.2085, 0.2050, 0.1651)                                            # (its bead lies under the rim's lip: 5 mm further out than the seat)
WHEEL_Y = 0.3100
# how far out the face lies over the radius, and the half angle of a spoke from a window's inner end out to its outer one
FACE = sk.Curve((0.030, 0.0770), (0.060, 0.0772), (0.080, 0.0779), (0.100, 0.0797), (0.130, 0.0830), (0.160, 0.0860), (0.190, 0.0884), (0.2078, 0.0893), (0.2142, 0.0896), (0.2154, 0.0899), (0.2168, 0.0912), (0.2182, 0.0924), (0.2194, 0.0925), (0.2204, 0.0921))
SIDES = [(0.0830, 36.0), (0.0840, 33.0), (0.0870, 29.5), (0.0920, 26.5), (0.1000, 23.6), (0.1200, 19.6), (0.1400, 16.7), (0.1600, 14.9), (0.1800, 14.0), (0.1930, 14.2), (0.2010, 15.6), (0.2050, 18.0), (0.2068, 21.0), (0.2076, 25.0),
         (0.2080, 30.0), (0.2081, 36.0)]
PITCH, WELL, CAP = 0.05715, (0.0605, 0.0235, 0.0200), 0.0330               # the nuts' circle; a well's middle, half length and half width; the cap's radius
PIPES = ((0.3660, 0.2930, -2.1400), (0.4505, 0.2930, -2.1400))              # the mouths of the two tail pipes


def looks(rim, mats):
    rim.swatch('rim', '#c6c8ca', 0.36, 0.70)
    rim.swatch('rim_barrel', '#a4a6a8', 0.42, 0.70)
    rim.swatch('rim_metal', '#b9babb', 0.22, 1.0)
    rim.swatch('rim_black', '#0b0b0c', 0.45, 0.0)
    rim.swatch('cal_grey', '#6d7072', 0.42, 0.70)
    m = HK.Mesh('t')
    info = CC.tyre(m, R_OUT, *TYRE, grooves=4, seg=8)
    m.bm.free()
    mats['tire'] = CC.tyre_material(info, 'NOCTURNE', '205/55R16 89V')


def ridges(r, s):
    """two ridges along a spoke, a hollow between them that opens from its middle out to the rim (s: metres beside the spoke's middle)"""
    on = ramp(0.105, 0.165, r) * (1 - ramp(0.196, 0.2135, r))
    w = 0.0225 + 0.0060 * ramp(0.15, 0.21, r)
    return on * (0.0010 * sk.bump(0.80 * w, 1.10 * w, 1.25 * w, 1.60 * w, s) - 0.0050 * (1 - ramp(0.20 * w, 1.0 * w, s)))


def rim_part():
    X = (1, 0, 0)
    a = np.arange(30) * 2 * math.pi / 30
    five = [k * 2 * math.pi / 5 for k in range(5)]

    def oval(t):
        u, v = WELL[0] + WELL[1] * np.cos(a), WELL[2] * np.sin(a)
        return np.stack([u * math.cos(t) - v * math.sin(t), u * math.sin(t) + v * math.cos(t)], 1)
    sunk = raw(0.0022, 0.0030, to=(-1, 0, 0))
    face, _ = fk.wheel_face(FACE, SIDES, 0.2202, 5, relief=ridges, rings=(0.2150, 0.2161, 0.2173, 0.2185), wells=[oval(t) for t in five], well=sunk)
    out = [('rim', fk.arrays(face), None)]
    # the wells' walls and floors, the nuts in them
    f0 = float(FACE(PITCH))
    for k, t in enumerate(five):
        c = np.array([0.0, PITCH * math.cos(t), PITCH * math.sin(t)])
        m = np.array([0.0, WELL[0] * math.cos(t), WELL[0] * math.sin(t)])
        w, far = pk.walls(face.rings[6 + k], sunk, lambda Q: np.concatenate([np.full((len(Q), 1), f0 - 0.0210), (m + (Q - m) * 0.86)[:, 1:]], 1), rows=1)
        out.append(('rim', w, None))
        out.append(('rim', fk.facing(pk.polygon(far), X), None))
        out.append(('rim_metal', fk.turn([(0.0112, -0.0210), (0.0112, -0.0085), (0.0086, -0.0050), (0.0, -0.0042)], c + [f0, 0, 0], X, 6, deg=20)[:3], None))
    # the plain cap: a ring round a field a little lower
    out.append(('rim', fk.turn([(CAP + 0.0006, -0.0010), (CAP - 0.0004, 0.0024), (CAP - 0.0024, 0.0042), (0.0262, 0.0046), (0.0246, 0.0036), (0.0120, 0.0040), (0.0, 0.0042)], (float(FACE(CAP)), 0, 0), X, 40, deg=38)[:3], None))
    # the lip and the well of the rim
    out.append(('rim', fk.turn([(0.2207, 0.0820), (0.2207, 0.0914), (0.2200, 0.0922)], (0, 0, 0), X, 60, deg=60)[:3], None))
    barrel = [(0.2084, 0.0815), (0.2010, 0.0640), (0.1975, 0.0520), (0.1960, 0.0100), (0.1850, -0.0050), (0.1850, -0.0420), (0.1990, -0.0560), (0.2060, -0.0730), (0.2194, -0.0915), (0.2207, -0.0905), (0.2207, -0.0800)]
    out.append(('rim_barrel', fk.turn(barrel, (0, 0, 0), X, 60, deg=36)[:3], None))
    # the valve between two spokes
    t = math.radians(36)
    d = unit(np.array([0.70, 0.0, 0.0]) + np.array([0, -math.cos(t), math.sin(t)]) * 0.70)
    v0 = np.array([0.0640, 0.2000 * math.cos(t), -0.2000 * math.sin(t)])
    out.append(('rim_black', pk.tube([v0 - d * 0.006, v0 + d * 0.010, v0 + d * 0.0225], [0.0058, 0.0044, 0.0034], 8), None))
    out.append(('rim_metal', pk.tube([v0 + d * 0.0225, v0 + d * 0.0300], [0.0042, 0.0042], 8), None))
    return out


def wheels(soup, L):
    front = dict(r=0.1400, x=0.0120, th=0.0300, r_hat=0.0800, mid=145.0, half=33.0, r_in=0.0850, mat='cal_grey')      # behind the axle, as r14 shows it through the spokes
    rear = dict(r=0.1290, x=0.0120, th=0.0100, r_hat=0.0800, solid=True, mid=38.0, half=21.0, r_in=0.0840, mat='cal_iron')
    K.wheels(soup, rim_part(), TYRE, R_OUT, front, rear, {'fl': 11.7, 'fr': -23.0, 'rl': 18.5, 'rr': 34.0}, text='')


# ---------------------------------------------------------------------------------------------------- under the body

def liners(soup, L):
    K.liner(soup, SH, S.ARCH_F, S.ARCH_Z[0], yc=0.300, top=0.650)
    K.liner(soup, SH, S.ARCH_R, S.ARCH_Z[1], yc=0.300, top=0.640)


def floor(soup, L):
    """the pan between the sills, a tray under the nose, the tail's underside rising to the valance"""
    sill = L['sill_low']
    zz = np.linspace(0.86, -0.87, 12)
    x = np.interp(zz, sill[::-1, 2], sill[::-1, 0]) - 0.006
    K.floor_piece(soup, [(0, zz[0]), *zip(x, zz), (0, zz[-1])], 0.2030)
    K.floor_piece(soup, [(0, 1.66), (0.50, 1.66), (0.50, 0.86), (0, 0.86)], 0.2030)
    K.floor_piece(soup, [(0, -0.87), (0.50, -0.87), (0.50, -1.66), (0, -1.66)], 0.2100)
    low = L['nose_low']
    xs = np.linspace(0.0, float(low[:, 0].max()) - 0.012, 15)
    o = np.argsort(low[:, 0])
    zs = np.interp(xs, low[o, 0], low[o, 2]) - 0.007
    K.floor_piece(soup, [*zip(xs, zs), (float(xs[-1]), 1.62), (0.0, 1.62)], 0.2045, 'satin_black')
    rows = [np.stack([np.linspace(-0.56, 0.56, 9), np.full(9, y), np.full(9, z)], 1) for z, y in ((-1.660, 0.2550), (-1.830, 0.3020), (-2.020, 0.3420), (-2.175, 0.3560))]
    soup.add('satin_black', fk.facing(pk.loft(np.array(rows), False, deg=30), (0, -1, 0)), group='under')
    ub = HK.Mesh('underbody')
    tip = ((PIPES[0][0] + PIPES[1][0]) / 2, PIPES[0][1], PIPES[0][2] + 0.30)
    CC.underbody(ub, 0.2030, S.AXLE, -S.AXLE, S.TRACK_F, S.TRACK_R, WHEEL_Y, tip=tip, layout='FR', axle='irs', twin=True, twin_gap=(PIPES[1][0] - PIPES[0][0]) / 2, silencer='across', clearance=0.115)
    fk.add_mesh(soup, ub, group='under', deg=40)


def tailpipes(soup, L):
    for c in PIPES:
        K.tailpipe(soup, c, (0.0, -0.010, -1.0), 0.0360, length=0.33, wall=0.0034)


PARTS = {f.__name__: f for f in (wheels, liners, floor, tailpipes)}

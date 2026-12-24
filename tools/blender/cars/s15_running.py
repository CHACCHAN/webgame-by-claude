"""
The S15 spec-R's wheels, tyres, brakes, arch liners, underside and tail pipes. The 16 inch five-spoke wheel is measured on
photos r14 and r33 (docs/ASSETS.md): broad spokes with a hollow between two ridges from their middle out to the rim. Wheel
parts are made for a LEFT wheel round its centre (outer side +x) and turned, not mirrored, for the right side.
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
TYRE = (0.2032, 0.2050, 0.1651)
WHEEL_Y = 0.3100
# how far out a spoke's middle stands over the radius, and the angle of its edges
FACE = sk.Curve((0.030, 0.0822), (0.060, 0.0825), (0.080, 0.0829), (0.100, 0.0838), (0.140, 0.0860), (0.180, 0.0880), (0.213, 0.0888), (0.230, 0.0890))
SIDES = [(0.0830, 36.0), (0.0840, 31.5), (0.0865, 28.0), (0.0905, 25.0), (0.1000, 21.0), (0.1200, 15.8), (0.1400, 13.0), (0.1600, 11.3), (0.1800, 10.4), (0.1950, 10.8), (0.2030, 12.6), (0.2080, 15.5), (0.2110, 19.5), (0.2125, 24.0), (0.2130, 28.0)]
HUB, WELL, PITCH, CAP = 0.0740, 0.0135, 0.0572, 0.0340
PIPES = ((0.3660, 0.2930, -2.1400), (0.4505, 0.2930, -2.1400))              # the mouths of the two tail pipes


def looks(rim, mats):
    rim.swatch('rim', '#a7a9ab', 0.34, 0.85)
    rim.swatch('rim_barrel', '#8d8f91', 0.42, 0.80)
    rim.swatch('rim_metal', '#b9babb', 0.22, 1.0)
    rim.swatch('rim_black', '#0b0b0c', 0.45, 0.0)
    rim.swatch('cal_grey', '#6d7072', 0.42, 0.70)
    m = HK.Mesh('t')
    info = CC.tyre(m, R_OUT, *TYRE, grooves=4, seg=8)
    m.bm.free()
    mats['tire'] = CC.tyre_material(info, 'NOCTURNE', '205/55R16 89V')


def ridges(r, q):
    """two ridges along a spoke, a hollow between them that opens from its middle out to the rim"""
    on = ramp(0.105, 0.160, r)
    return -0.0042 * on * (1 - ramp(0.12, 0.50, q)) + 0.0012 * on * sk.bump(0.36, 0.56, 0.62, 0.86, q)


def rim_part():
    X = (1, 0, 0)
    crown = lambda r: 0.0052 * ramp(0.078, 0.110, r) * np.clip((0.236 - r) / 0.05, 0.35, 1.0)
    star, _ = fk.wheel_star(FACE, SIDES, HUB, 0.2130, 5, thick=0.0260, roll=0.0050, seam=False, crown=crown, relief=ridges, tol=0.00035, bend=6.0, turn=32.0, h=0.034, lmax=0.055)
    out = [('rim', star, None)]
    # the hub's plate with the five wells on the spokes' axes, the nuts at their bottom
    body = sk.Body(lambda x, y, z: x - FACE(np.hypot(y, z)))
    a = np.arange(100) * 2 * math.pi / 100
    ring = lambda r, c=(0.0, 0.0), n=100: (lambda t: np.stack([np.zeros(n), c[0] + r * np.cos(t), c[1] + r * np.sin(t)], 1))(np.arange(n) * 2 * math.pi / n)
    lay = lambda Q: np.stack([FACE(np.hypot(Q[:, 1], Q[:, 2])), Q[:, 1], Q[:, 2]], 1)
    at = [(PITCH * math.cos(k * 2 * math.pi / 5), PITCH * math.sin(k * 2 * math.pi / 5)) for k in range(5)]
    flat = pk.raw(0.0, 0.004, gap=0.0004, flat=True)
    hub = pk.panel(body, sk.Flat('x', 1, 0.3, 0.5), fk.loop_of(lay(ring(HUB)), flat), [fk.loop_of(lay(ring(WELL, c, 30)), raw(0.0016, 0.0035, to=(-1, 0, 0))) for c in at], h=0.03, tol=0.0003, bend=5.0, turn=30.0, lmax=0.05)
    out.append(('rim', fk.arrays(hub), None))
    for c in at:
        o = np.array([float(FACE(PITCH)), *c])
        out.append(('rim', fk.turn([(WELL - 0.0015, -0.0020), (WELL - 0.0024, -0.0145), (0.0070, -0.0150)], o, X, 18, deg=40)[:3], None))
        out.append(('rim_metal', fk.turn([(0.0088, -0.0150), (0.0088, -0.0065), (0.0070, -0.0040), (0.0, -0.0032)], o, X, 6, deg=20)[:3], None))
    # the plain cap, a shallow groove round it
    f0 = float(FACE(CAP))
    out.append(('rim', fk.turn([(CAP + 0.0008, f0 - 0.0010), (CAP - 0.0002, f0 + 0.0030), (CAP - 0.0024, f0 + 0.0052), (0.0230, f0 + 0.0062), (0.0, f0 + 0.0066)], (0, 0, 0), X, 40, deg=38)[:3], None))
    # the lip and the well of the rim
    shell = [(0.2207, 0.0820), (0.2207, 0.0911), (0.2194, 0.0925), (0.2183, 0.0925), (0.2169, 0.0911), (0.2163, 0.0894), (0.2130, 0.0887), (0.2118, 0.0876), (0.2098, 0.0835), (0.2084, 0.0815)]
    out.append(('rim', fk.turn(shell, (0, 0, 0), X, 60, deg=32, like={1: 2, 3: 2, 6: 5, 8: 7})[:3], None))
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
    rows = [np.stack([np.linspace(-0.60, 0.60, 9), np.full(9, y), np.full(9, z)], 1) for z, y in ((-1.660, 0.2100), (-1.830, 0.2160), (-2.020, 0.2580), (-2.175, 0.3040))]
    soup.add('satin_black', fk.facing(pk.loft(np.array(rows), False, deg=30), (0, -1, 0)), group='under')
    ub = HK.Mesh('underbody')
    tip = ((PIPES[0][0] + PIPES[1][0]) / 2, PIPES[0][1], PIPES[0][2] + 0.30)
    CC.underbody(ub, 0.2030, S.AXLE, -S.AXLE, S.TRACK_F, S.TRACK_R, WHEEL_Y, tip=tip, layout='FR', axle='irs', twin=True, twin_gap=(PIPES[1][0] - PIPES[0][0]) / 2, silencer='across', clearance=0.115)
    fk.add_mesh(soup, ub, group='under', deg=40)


def tailpipes(soup, L):
    for c in PIPES:
        K.tailpipe(soup, c, (0.0, -0.010, -1.0), 0.0360, length=0.33, wall=0.0034)


PARTS = {f.__name__: f for f in (wheels, liners, floor, tailpipes)}

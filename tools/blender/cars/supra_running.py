"""
The JZA80 Supra RZ's wheels, tyres, brakes, arch liners, underside and tail pipe. The five-spoke wheel is measured on photos
n06 and n07 turned square on through their solved cameras (docs/ASSETS.md): a large flat cap with five round wells inside a
thin dark ring, broad spokes that fall away round into leaf-shaped windows, a plain band and a narrow lip. The photographed
wheels are the 16 inch ones; the game's tyre is the 17 inch one's, so all radii are 1.045 of the measured ones. Wheel parts are
made for a LEFT wheel round its centre (outer side +x) and turned, not mirrored, for the right side.
"""
import math

import numpy as np

import car_common as CC
import fitkit as fk
import hayate_kit as HK
import panelkit as pk
import skinkit as K
import supra_panels as P
import supra_surface as S
import surfkit as sk
from panelkit import raw, unit
from surfkit import ramp

SH = S.SHELL
R_OUT = 0.3300
WHEEL_Y = 0.3300
TYRE_F, TYRE_R = (0.2212, 0.2350, 0.2032), (0.2212, 0.2550, 0.2270)       # bead, width, rim (235/45 ahead, 255/40 behind)
OUT_R = 0.0120                                                             # how much further out the rear rims stand
# how far out the face lies over the radius, and the half angle of a spoke from a window's inner end out to its outer one
FACE = sk.Curve((0.0310, 0.1052), (0.0700, 0.1052), (0.0880, 0.1048), (0.1100, 0.1038), (0.1250, 0.1030), (0.1670, 0.1012), (0.1980, 0.1000), (0.2090, 0.0996), (0.2190, 0.0998), (0.2236, 0.1008), (0.2262, 0.1034), (0.2282, 0.1066), (0.2302, 0.1080), (0.2326, 0.1076))
SIDES = [(0.1087, 36.0), (0.1097, 33.0), (0.1129, 29.5), (0.1181, 26.0), (0.1254, 23.0), (0.1359, 20.3), (0.1515, 17.7), (0.1672, 15.8), (0.1829, 14.6), (0.1933, 14.2), (0.1996, 15.2), (0.2038, 17.5), (0.2064, 21.0), (0.2076, 26.0), (0.2082, 31.0), (0.2083, 36.0)]
CAP, PITCH, WELL = 0.0846, 0.0560, 0.0190                                  # the cap's radius, the nuts' circle, a well's radius
PIPE = ((0.5160, 0.2700, -2.2430), 0.0465)                                 # the tail pipe's mouth and outer radius


def looks(rim, mats):
    rim.swatch('rim', '#c3c5c8', 0.34, 0.70)
    rim.swatch('rim_ring', '#7b7d80', 0.45, 0.60)
    rim.swatch('rim_barrel', '#9fa1a4', 0.42, 0.70)
    rim.swatch('rim_metal', '#aeb0b2', 0.24, 1.0)
    rim.swatch('rim_black', '#0b0b0c', 0.45, 0.0)
    rim.swatch('cal_grey', '#6d7072', 0.42, 0.70)
    m = HK.Mesh('t')
    info = CC.tyre(m, R_OUT, *TYRE_F, grooves=4, seg=8)
    m.bm.free()
    mats['tire'] = CC.tyre_material(info, 'NOCTURNE', '235/45R17 94W')


def rounds(r, s):
    """a spoke falls away towards the windows over the outer third of its half width (s: metres beside its middle)"""
    w = r * np.sin(np.radians(np.interp(r, *zip(*SIDES))))
    k = ramp(0.0960, 0.1200, r) * (1 - ramp(0.1960, 0.2100, r))
    return -0.0075 * k * ramp(0.50, 1.05, s / np.maximum(w, 1e-3)) ** 1.6


def rim_part(out=0.0):
    X = (1, 0, 0)
    five = [k * 2 * math.pi / 5 for k in range(5)]
    a = np.arange(30) * 2 * math.pi / 30
    sunk = raw(0.0022, 0.0030, to=(-1, 0, 0))
    wells = [np.stack([PITCH * math.cos(t) + WELL * np.cos(a), PITCH * math.sin(t) + WELL * np.sin(a)], 1) for t in five]
    face, _ = fk.wheel_face(FACE, SIDES, 0.2325, 5, roll=0.0110, thick=0.0200, relief=rounds, rings=(0.2236, 0.2262, 0.2282, 0.2302), wells=wells, well=sunk, bend=3.0, tol=0.00025)
    parts = [('rim', fk.arrays(face), None)]
    f0 = float(FACE(PITCH))
    for k, t in enumerate(five):                                             # the wells' walls and floors, the nuts in them
        c = np.array([0.0, PITCH * math.cos(t), PITCH * math.sin(t)])
        w, far = pk.walls(face.rings[6 + k], sunk, lambda Q: np.concatenate([np.full((len(Q), 1), f0 - 0.0240), (c + (Q - c) * 0.80)[:, 1:]], 1), rows=1)
        parts.append(('rim', w, None))
        parts.append(('rim_barrel', fk.facing(pk.polygon(far), X), None))
        parts.append(('rim_metal', fk.turn([(0.0118, -0.0240), (0.0118, -0.0125), (0.0088, -0.0085), (0.0, -0.0078)], c + [f0, 0, 0], X, 6, deg=20)[:3], None))
    # the joint round the cap; the emblem's ring with an upright oval in it (nothing written)
    f1 = float(FACE(CAP))
    parts.append(('rim_ring', fk.turn([(CAP + 0.0013, 0.0004), (CAP - 0.0013, 0.0004)], (f1, 0, 0), X, 60, deg=60)[:3], None))
    parts.append(('rim', fk.turn([(0.0232, -0.0004), (0.0226, 0.0012), (0.0206, 0.0014), (0.0192, 0.0004), (0.0, 0.0004)], (float(FACE(0.02)), 0, 0), X, 36, deg=38)[:3], None))
    parts.append(('rim_metal', fk.turn([(0.0120, 0.0002), (0.0114, 0.0016), (0.0086, 0.0016), (0.0080, 0.0002)], (float(FACE(0.02)), 0, 0), X, 28, deg=38, sx=1.0, sy=0.66)[:3], None))
    # the lip and the well of the rim
    parts.append(('rim', fk.turn([(0.2336, 0.0930), (0.2336, 0.1062), (0.2314, 0.1074)], (0, 0, 0), X, 90, deg=60)[:3], None))
    barrel = [(0.2085, 0.0915), (0.2062, 0.0800), (0.2040, 0.0600), (0.2020, 0.0150), (0.1910, 0.0000), (0.1910, -0.0420), (0.2060, -0.0600), (0.2150, -0.0820), (0.2320, -0.1040 - out), (0.2334, -0.1030 - out), (0.2334, -0.0900 - out)]
    parts.append(('rim_barrel', fk.turn(barrel, (0, 0, 0), X, 64, deg=36)[:3], None))
    # the valve between two spokes
    t = math.radians(36)
    d = unit(np.array([0.70, 0.0, 0.0]) + np.array([0, -math.cos(t), math.sin(t)]) * 0.70)
    v0 = np.array([0.0760, 0.2040 * math.cos(t), -0.2040 * math.sin(t)])
    parts.append(('rim_black', pk.tube([v0 - d * 0.006, v0 + d * 0.010, v0 + d * 0.0225], [0.0058, 0.0044, 0.0034], 8), None))
    parts.append(('rim_metal', pk.tube([v0 + d * 0.0225, v0 + d * 0.0300], [0.0042, 0.0042], 8), None))
    if out:
        parts = [(m, (np.asarray(p[0]) + [out, 0, 0], *p[1:]), uv) for m, p, uv in parts]
    return parts


def wheels(soup, L):
    front = dict(r=0.1615, x=0.0160, th=0.0300, r_hat=0.0840, mid=160.0, half=36.0, r_in=0.0960, mat='cal_grey')      # behind the axle, as n07 shows it through the spokes
    rear = dict(r=0.1620, x=0.0260, th=0.0160, r_hat=0.0900, mid=38.0, half=27.0, r_in=0.1060, mat='cal_grey')
    K.wheels(soup, rim_part(), TYRE_F, R_OUT, front, rear, {'fl': 9.0, 'fr': -21.0, 'rl': 27.0, 'rr': 40.5}, text='', tyre_rear=TYRE_R, rim_rear=rim_part(OUT_R))


# ---------------------------------------------------------------------------------------------------- under the body

def liners(soup, L):
    K.liner(soup, SH, S.ARCH_F, S.AXLE, yc=0.320, top=0.673)
    K.liner(soup, SH, S.ARCH_R, -S.AXLE, yc=0.320, top=0.648)


def floor(soup, L):
    """the pan between the sills, a tray under the nose, the tail's underside rising to the bumper"""
    sill = L['sill_low']
    zz = np.linspace(0.830, -0.895, 12)
    x = np.interp(zz, sill[::-1, 2], sill[::-1, 0]) - 0.006
    K.floor_piece(soup, [(0, zz[0]), *zip(x, zz), (0, zz[-1])], 0.2030)
    K.floor_piece(soup, [(0, 1.70), (0.50, 1.70), (0.50, 0.83), (0, 0.83)], 0.2030)
    K.floor_piece(soup, [(0, -0.895), (0.50, -0.895), (0.50, -1.66), (0, -1.66)], 0.2100)
    lip = sk.meet(L['lip_top'], L['nose_arch'])[0]
    lip = lip[~np.isnan(lip).any(1)]
    xs = np.linspace(0.0, float(lip[:, 0].max()) - 0.055, 17)
    zs = np.interp(xs, lip[:, 0], lip[:, 2]) - 0.030
    K.floor_piece(soup, [*zip(xs, np.maximum(zs, 1.67)), (float(xs[-1]), 1.66), (0.0, 1.66)], 0.2060, 'satin_black')
    low = L['stern_low']
    u = np.linspace(-1, 1, 21)
    rows = []
    for k, z0, y0, w in ((0.0, -1.660, 0.2500, 0.62), (0.35, -1.850, 0.2620, 0.66), (0.75, None, None, None), (1.0, None, None, None)):
        if z0 is not None:
            rows.append(np.stack([u * w, np.full(21, y0), np.full(21, z0)], 1))
            continue
        ax = np.abs(u) * float(low[:, 0].max())
        q = np.stack([np.interp(ax, low[:, 0], low[:, j]) for j in range(3)], 1)
        q[:, 0] = np.sign(u) * ax * 0.985
        q[:, 1] += 0.012 if k == 1.0 else 0.004
        q[:, 2] += 0.010 if k == 1.0 else 0.110
        rows.append(q)
    soup.add('satin_black', fk.facing(pk.loft(np.array(rows), False, deg=30), (0, -1, 0)), group='under')
    ub = HK.Mesh('underbody')
    c = PIPE[0]
    CC.underbody(ub, 0.2030, S.AXLE, -S.AXLE, S.TRACK_F, S.TRACK_R, WHEEL_Y, tip=(c[0], c[1], c[2] + 0.30), layout='FR', axle='irs', twin=False, silencer='across', clearance=0.115)
    fk.add_mesh(soup, ub, group='under', deg=40)


def tailpipes(soup, L):
    c, r = PIPE
    K.tailpipe(soup, c, (0.0, -0.02, -1.0), r, length=0.30, wall=0.0060)


PARTS = {f.__name__: f for f in (wheels, liners, floor, tailpipes)}

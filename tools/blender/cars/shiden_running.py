"""
What the RX-7 stands on: the maker's 17-inch wheel of the last model years (five broad spokes that swell into the hub, their
outer ends deep inside a stepped rim; read off three photos of the unmodified car), tyres, discs and calipers, the liners of
the arches, the pan under the floor, the twin tail pipes. Frame: a wheel round its own centre, outer side +x.
"""
import math

import numpy as np

import car_common as CC
import fitkit as fk
import hayate_kit as HK
import panelkit as pk
import shiden_surface as S
import skinkit as K
import surfkit as sk
from panelkit import raw, unit

SH = S.SHELL
R_OUT = 0.3190
WHEEL_Y = 0.3100                                                            # the hub of a loaded wheel: the tyre stands 9 mm flat on the road
TYRE = (0.2262, 0.2420, 0.2060)                                            # bead, width, rim: 235/45 (front) and 255/40 R 17 (rear), one shape for both
SPOKES = 5
# how far out the face lies over the radius: the cap's field, the hub, the spokes that fall away towards the rim
FACE = sk.Curve((0.0280, 0.0838), (0.0450, 0.0836), (0.0600, 0.0834), (0.0800, 0.0828), (0.1000, 0.0814), (0.1200, 0.0792), (0.1400, 0.0764), (0.1600, 0.0731), (0.1750, 0.0708), (0.1815, 0.0704), (0.1860, 0.0712), (0.1900, 0.0728))
BAND = 0.1885                                                             # so far out the face is one panel; the rim beyond is turned
SIDES = [(0.0905, 36.0), (0.0908, 32.0), (0.0921, 28.0), (0.0946, 24.4), (0.0990, 20.9), (0.1060, 17.5), (0.1150, 14.8), (0.1270, 12.5), (0.1400, 10.9), (0.1530, 9.9), (0.1640, 9.5), (0.1725, 9.8), (0.1780, 10.9), (0.1815, 13.2),
         (0.1834, 17.0), (0.1845, 23.0), (0.1850, 30.0), (0.1851, 36.0)]
HOLE = [(0.1800, 0.0), (0.1797, 0.0240), (0.1786, 0.0480), (0.1760, 0.0650), (0.1700, 0.0730), (0.1610, 0.0710), (0.1500, 0.0625), (0.1370, 0.0505), (0.1240, 0.0375), (0.1130, 0.0250), (0.1060, 0.0140), (0.1035, 0.0060), (0.1030, 0.0)]
CAP, PITCH, WELL = 0.0300, 0.0572, 0.0160                                  # the cap's radius, the nuts' circle, a pocket's radius
PIPES = (((-0.4685, 0.3230, -2.1700), 0.0335), ((-0.5385, 0.3350, -2.1560), 0.0335))      # the tail pipes' mouths and outer radius, on the car's right


def looks(rim, mats):
    rim.swatch('rim', '#c6c8cb', 0.34, 0.70)
    rim.swatch('rim_groove', '#6f7175', 0.50, 0.50)
    rim.swatch('rim_barrel', '#8e9094', 0.45, 0.60)
    rim.swatch('rim_metal', '#c3c4c6', 0.20, 1.0)
    rim.swatch('rim_black', '#0b0b0c', 0.45, 0.0)
    rim.swatch('cal_grey', '#77797c', 0.48, 0.60)
    m = HK.Mesh('t')
    info = CC.tyre(m, R_OUT, *TYRE, grooves=4, seg=8)
    m.bm.free()
    mats['tire'] = CC.tyre_material(info, 'NOCTURNE', '235/45R17 93W')


def rounds(r, s):
    """a spoke's face falls away towards its edges (s: metres beside its middle)"""
    w = 0.0275 + 0.030 * sk.ramp(0.125, 0.085, r)
    k = sk.ramp(0.086, 0.112, r) * (1 - 0.6 * sk.ramp(0.170, 0.186, r))
    q = np.minimum(np.abs(s) / w, 1.3)
    return -0.0062 * k * q ** 4 / (1 + 0.40 * q ** 4)


def rim_part():
    X = (1, 0, 0)
    five = [(k + 0.5) * 2 * math.pi / 5 for k in range(5)]
    a = np.arange(26) * 2 * math.pi / 26
    sunk = raw(0.0030, 0.0040, to=(-1, 0, 0))
    wells = [np.stack([PITCH * math.cos(t) + WELL * np.cos(a), PITCH * math.sin(t) + WELL * np.sin(a)], 1) for t in five]
    face, body = fk.wheel_face(FACE, SIDES, BAND, SPOKES, relief=rounds, wells=wells, well=sunk, cut=True, bend=4.5, tol=0.0004, lmin=0.007, lmax=0.040)
    parts = [('rim', fk.arrays(face), None)]
    parts += [('rim', p, None) for p in fk.window_flanks(body, SIDES, HOLE, SPOKES, 0.1500, lambda a: 0.0400 + 0 * a, soft=0.22, rows=4, m=44, back=0.0015)]
    f0 = float(FACE(PITCH))
    for k, t in enumerate(five):                                             # the pockets' walls and floors, the nuts in them
        c = np.array([0.0, PITCH * math.cos(t), PITCH * math.sin(t)])
        w, far = pk.walls(face.rings[1 + SPOKES + k], sunk, lambda Q: np.concatenate([np.full((len(Q), 1), f0 - 0.0260), (c + (Q - c) * 0.80)[:, 1:]], 1), rows=1)
        parts.append(('rim', w, None))
        parts.append(('rim_barrel', fk.facing(pk.polygon(far), X), None))
        parts.append(('rim_metal', fk.turn([(0.0105, -0.0260), (0.0105, -0.0075), (0.0080, -0.0035), (0.0, -0.0028)], c + [f0, 0, 0], X, 6, deg=20)[:3], None))
    # the plain cap: a joint round it, a low field inside its raised edge
    f1 = float(FACE(CAP))
    parts.append(('rim_groove', fk.turn([(CAP + 0.0013, 0.0004), (CAP - 0.0013, 0.0004)], (f1, 0, 0), X, 44, deg=60)[:3], None))
    parts.append(('rim', fk.turn([(CAP - 0.0013, -0.0004), (CAP - 0.0019, 0.0018), (CAP - 0.0036, 0.0025), (0.0240, 0.0025), (0.0226, 0.0014), (0.0, 0.0018)], (f1, 0, 0), X, 40, deg=38)[:3], None))
    # the rim: a wide slope from the spokes' ends out to a stepped lip
    b0 = float(FACE(BAND))
    lip = [(0.2345, 0.0900), (0.2345, 0.1026), (0.2338, 0.1040), (0.2322, 0.1048), (0.2290, 0.1049), (0.2262, 0.1043), (0.2248, 0.1026), (0.2240, 0.0990), (0.2222, 0.0966), (0.2182, 0.0950), (0.2160, 0.0930), (0.2146, 0.0890), (0.2115, 0.0862), (0.2040, 0.0818),
           (0.1960, 0.0765), (0.1910, 0.0736), (BAND, b0 + 0.0001), (BAND - 0.0014, b0 - 0.0008)]
    parts.append(('rim', fk.turn(lip, (0, 0, 0), X, 84, deg=60)[:3], None))
    barrel = [(0.1840, 0.0640), (0.1870, 0.0420), (0.1900, 0.0200), (0.1920, -0.0100), (0.1930, -0.0420), (0.2060, -0.0600), (0.2140, -0.0800), (0.2320, -0.1035), (0.2334, -0.1020), (0.2334, -0.0880)]
    parts.append(('rim_barrel', fk.turn(barrel, (0, 0, 0), X, 60, deg=36)[:3], None))
    # the valve in the slope between two spokes
    t = math.radians(36)
    d = unit(np.array([0.80, 0.0, 0.0]) + np.array([0, -math.cos(t), math.sin(t)]) * 0.60)
    v0 = np.array([0.0790, 0.2010 * math.cos(t), -0.2010 * math.sin(t)])
    parts.append(('rim_black', pk.tube([v0 - d * 0.010, v0 + d * 0.008, v0 + d * 0.0185], [0.0058, 0.0044, 0.0034], 8), None))
    parts.append(('rim_metal', pk.tube([v0 + d * 0.0185, v0 + d * 0.0260], [0.0042, 0.0042], 8), None))
    return parts


def wheels(soup, L):
    front = dict(r=0.1570, x=0.0040, th=0.0320, r_hat=0.0820, mid=177.0, half=34.0, r_in=0.0960, mat='cal_grey')      # behind the axle, both (r18, r15)
    rear = dict(r=0.1570, x=0.0080, th=0.0200, r_hat=0.0860, mid=182.0, half=25.0, r_in=0.1020, mat='cal_grey')
    K.wheels(soup, rim_part(), TYRE, R_OUT, front, rear, {'fl': 5.0, 'fr': -12.0, 'rl': 15.0, 'rr': 40.5}, text='')


# ---------------------------------------------------------------------------------------------------- under the body

def liners(soup, L):
    flat = lambda n: [(z, y) for _, y, z in S.LINES[n]]
    # (both bumpers draw in under the hubs, to .76 and .73: the tunnel's second section stays inside that)
    K.liner(soup, SH, flat('ARF'), S.AXLE, yc=0.320, top=0.660, deep=(0.730, 0.600, 0.535, 0.515))
    K.liner(soup, SH, flat('ARR'), -S.AXLE, yc=0.318, top=0.660, deep=(0.700, 0.600, 0.535, 0.515))


def tray(soup, low, zs, ys, xm, side, up):
    """a dark tray that closes a bumper from below: rows across the car from the floor's end out to the bumper's lower edge"""
    u = np.linspace(-1, 1, 21)
    ax = np.abs(u) * xm
    e = np.stack([np.interp(ax, low[:, 0], low[:, j]) for j in range(3)], 1)
    e[:, 0] = np.sign(u) * ax
    rows = [np.stack([u * w, np.full(21, y), np.full(21, z)], 1) for z, y, w in zip(zs, ys, (0.62, 0.66))]
    rows += [e * [0.985, 1, 1] + [0, up, -side * 0.090], e * [0.990, 1, 1] + [0, up + 0.004, -side * 0.010]]
    soup.add('satin_black', fk.facing(pk.loft(np.array(rows), False, deg=30), (0, -1, 0)), group='under')


def floor(soup, L):
    """the pan between the sills, trays under nose and tail, what hangs under them"""
    sill = L['sill']
    zz = np.linspace(0.780, -0.840, 12)
    x = np.interp(zz, sill[::-1, 2], sill[::-1, 0]) - 0.012
    y0 = 0.2000
    K.floor_piece(soup, [(0, zz[0]), *zip(x, zz), (0, zz[-1])], y0)
    K.floor_piece(soup, [(0, 1.62), (0.50, 1.62), (0.50, 0.78), (0, 0.78)], y0)
    K.floor_piece(soup, [(0, -0.84), (0.50, -0.84), (0.50, -1.64), (0, -1.64)], y0 + 0.006)
    order = lambda q: q[np.argsort(q[:, 0])]
    n = L['nose_low']
    tray(soup, order(n[n[:, 2] > 1.72]), (1.620, 1.700), (y0, 0.2020), 0.690, 1, 0.004)
    s = L['stern_low']
    tray(soup, order(s), (-1.640, -1.800), (0.2300, 0.2650), 0.690, -1, 0.006)
    ub = HK.Mesh('underbody')
    c = PIPES[0][0]
    CC.underbody(ub, y0, S.AXLE, -S.AXLE, S.TRACK_F, S.TRACK_R, WHEEL_Y, tip=(c[0] - 0.04, c[1], c[2] + 0.30), layout='FR', axle='irs', twin=False, silencer='across', clearance=0.120)
    fk.add_mesh(soup, ub, group='under', deg=40)


def tailpipes(soup, L):
    for c, r in PIPES:
        K.tailpipe(soup, c, (0.0, -0.02, -1.0), r, length=0.26, wall=0.0050)


PARTS = {f.__name__: f for f in (wheels, liners, floor, tailpipes)}

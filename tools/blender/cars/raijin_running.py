"""
The Impreza WRX STI's (GDB, 2002-11) wheels, tyres, brakes, arch liners, underside and tail pipe. The gold 17 inch wheel is
measured on photo n350 through its solved camera (docs/ASSETS.md): ten straight, slender spokes as wide at the hub as at the
rim, each with a groove along its middle between two ridges, deep slanting flanks, open right out to the gold barrel; a round
hub a step higher with five deep pockets on the 100 mm circle and a plain cap. Wheel parts are made for a LEFT wheel round its
centre (outer side +x) and turned, not mirrored, for the right side.
"""
import math

import numpy as np

import car_common as CC
import fitkit as fk
import hayate_kit as HK
import panelkit as pk
import raijin_panels as P
import raijin_surface as S
import skinkit as K
import surfkit as sk
from panelkit import raw, unit

SH = S.SHELL
R_OUT = 0.3200
WHEEL_Y = 0.3200
TYRE = (0.2262, 0.2250, 0.1905)                                            # bead (its wall comes out behind the rim's flange), width, rim: 225/45 R 17 on 7.5 J
SPOKES = 10
HALF = 0.0130                                                              # half a spoke's width at its face
# how far out the face lies over the radius: the hub's disc, its step, the spokes, the rim's lip
FACE = sk.Curve((0.0300, 0.0925), (0.0600, 0.0925), (0.0660, 0.0921), (0.0705, 0.0900), (0.0745, 0.0880), (0.0800, 0.0872), (0.1000, 0.0880), (0.1300, 0.0902), (0.1600, 0.0927), (0.1900, 0.0950), (0.2120, 0.0964), (0.2170, 0.0968),
                (0.2200, 0.0976), (0.2222, 0.0996), (0.2245, 0.1012), (0.2275, 0.1018), (0.2300, 0.1022))
BAND = 0.2215                                                             # so far out the face is one panel; the lip beyond is turned
WAIST = lambda r: math.degrees(HALF / r)
# a window: (radius, the spoke's half angle there) from its inner end out to its outer one; the smaller hole at the spokes' back
SIDES = [(0.0815, 18.0), (0.0818, 15.6), (0.0830, 13.2), (0.0855, 11.0), (0.0900, 9.30), (0.0970, 8.05), (0.1070, WAIST(0.1070)), (0.1250, WAIST(0.1250)), (0.1450, WAIST(0.1450)), (0.1650, WAIST(0.1650)), (0.1850, WAIST(0.1850)),
         (0.2000, WAIST(0.2000)), (0.2070, 4.05), (0.2110, 5.00), (0.2132, 6.60), (0.2143, 9.00), (0.2148, 12.5), (0.2150, 18.0)]
HOLE = [(0.2080, 0.0), (0.2076, 0.0180), (0.2058, 0.0345), (0.2020, 0.0425), (0.1940, 0.0440), (0.1780, 0.0395), (0.1580, 0.0333), (0.1380, 0.0270), (0.1190, 0.0208), (0.1060, 0.0158), (0.0975, 0.0106), (0.0935, 0.0052), (0.0925, 0.0)]
CAP, PITCH, WELL = 0.0270, 0.0500, 0.0182                                  # the cap's radius, the nuts' circle, a pocket's radius
PIPE = ((0.4565, 0.2960, -2.2920), 0.0500)                                 # the tail pipe's mouth and outer radius


def looks(rim, mats):
    rim.swatch('rim', '#b39a55', 0.36, 0.62)
    rim.swatch('rim_groove', '#6b5a2c', 0.50, 0.50)
    rim.swatch('rim_barrel', '#7d6b3a', 0.50, 0.50)
    rim.swatch('rim_metal', '#c3c4c6', 0.20, 1.0)
    rim.swatch('rim_black', '#0b0b0c', 0.45, 0.0)
    rim.swatch('cal_gold', '#a8862f', 0.36, 0.55)
    m = HK.Mesh('t')
    info = CC.tyre(m, R_OUT, *TYRE, grooves=4, seg=8)
    m.bm.free()
    mats['tire'] = CC.tyre_material(info, 'NOCTURNE', '225/45R17 91W')


def rounds(r, s):
    """a spoke's edges are a little round (s: metres beside its middle)"""
    k = sk.ramp(0.092, 0.110, r) * (1 - sk.ramp(0.198, 0.213, r))
    return -0.0022 * k * (s / HALF) ** 4 / (1 + 0.40 * (s / HALF) ** 4)


def rim_part():
    X = (1, 0, 0)
    ten, five = [k * 2 * math.pi / SPOKES for k in range(SPOKES)], [(k + 0.5) * 2 * math.pi / 5 for k in range(5)]
    a = np.arange(26) * 2 * math.pi / 26
    sunk = raw(0.0022, 0.0030, to=(-1, 0, 0))
    wells = [np.stack([PITCH * math.cos(t) + WELL * np.cos(a), PITCH * math.sin(t) + WELL * np.sin(a)], 1) for t in five]
    face, body = fk.wheel_face(FACE, SIDES, BAND, SPOKES, relief=rounds, wells=wells, well=sunk, cut=True, bend=4.5, tol=0.0004, lmin=0.007, lmax=0.040)
    parts = [('rim', fk.arrays(face), None)]
    deep = lambda a: 0.0400 - 0.0060 * sk.ramp(2.0, 2.7, a)
    parts += [('rim', p, None) for p in fk.window_flanks(body, SIDES, HOLE, SPOKES, 0.1500, deep, soft=0.16, rows=4, m=34, back=0.0015)]
    # the groove along each spoke's middle: 5 mm wide, so drawn, with the face's own normals
    rr = np.linspace(0.0790, 0.2135, 9)
    for t in ten:
        rows = []
        for r in rr:
            w = 0.0026 * min(1.0, (r - 0.0770) / 0.004)
            q = np.array([[r * math.cos(t) - e * w * math.sin(t), r * math.sin(t) + e * w * math.cos(t)] for e in (-1, 1)])
            O = np.concatenate([np.full((2, 1), 0.3), q], 1)
            rows.append(body.shoot(O, np.broadcast_to([-1.0, 0, 0], O.shape), 0.0, 0.4, 40))
        V = np.array(rows)
        N = body.normal(V.reshape(-1, 3)).reshape(V.shape)
        parts.append(('rim_groove', fk.facing(((V + N * 0.0004).reshape(-1, 3), N.reshape(-1, 3), pk.grid_tris(len(rr), 2, False, False)), X), None))
    f0 = float(FACE(PITCH))
    for k, t in enumerate(five):                                             # the pockets' walls and floors, the nuts in them
        c = np.array([0.0, PITCH * math.cos(t), PITCH * math.sin(t)])
        w, far = pk.walls(face.rings[1 + SPOKES + k], sunk, lambda Q: np.concatenate([np.full((len(Q), 1), f0 - 0.0230), (c + (Q - c) * 0.72)[:, 1:]], 1), rows=1)
        parts.append(('rim', w, None))
        parts.append(('rim', fk.facing(pk.polygon(far), X), None))
        parts.append(('rim_metal', fk.turn([(0.0108, -0.0230), (0.0108, -0.0075), (0.0082, -0.0040), (0.0, -0.0034)], c + [f0, 0, 0], X, 6, deg=20)[:3], None))
    # the plain cap: a joint round it, a low field inside its raised edge
    f1 = float(FACE(CAP))
    parts.append(('rim_groove', fk.turn([(CAP + 0.0012, 0.0004), (CAP - 0.0012, 0.0004)], (f1, 0, 0), X, 44, deg=60)[:3], None))
    parts.append(('rim', fk.turn([(CAP - 0.0012, -0.0004), (CAP - 0.0018, 0.0016), (CAP - 0.0034, 0.0022), (0.0215, 0.0022), (0.0200, 0.0012), (0.0, 0.0014)], (f1, 0, 0), X, 40, deg=38)[:3], None))
    # the lip and the well of the rim
    lip = [(0.2345, 0.0890), (0.2345, 0.0998), (0.2339, 0.1010), (0.2326, 0.1018), (0.2308, 0.1021), (0.2275, 0.1019), (0.2247, 0.1012), (0.2230, 0.1002), (BAND, float(FACE(BAND)) + 0.0001), (BAND - 0.0014, float(FACE(BAND)) - 0.0008)]
    parts.append(('rim', fk.turn(lip, (0, 0, 0), X, 84, deg=60)[:3], None))
    barrel = [(0.2140, 0.0860), (0.2100, 0.0600), (0.2070, 0.0400), (0.2040, 0.0100), (0.1930, -0.0050), (0.1930, -0.0420), (0.2060, -0.0560), (0.2140, -0.0760), (0.2320, -0.0985), (0.2334, -0.0975), (0.2334, -0.0860)]
    parts.append(('rim_barrel', fk.turn(barrel, (0, 0, 0), X, 60, deg=36)[:3], None))
    # the valve between two spokes
    t = math.radians(18)
    d = unit(np.array([0.70, 0.0, 0.0]) + np.array([0, -math.cos(t), math.sin(t)]) * 0.70)
    v0 = np.array([0.0700, 0.2040 * math.cos(t), -0.2040 * math.sin(t)])
    parts.append(('rim_black', pk.tube([v0 - d * 0.010, v0 + d * 0.008, v0 + d * 0.0185], [0.0058, 0.0044, 0.0034], 8), None))
    parts.append(('rim_metal', pk.tube([v0 + d * 0.0185, v0 + d * 0.0260], [0.0042, 0.0042], 8), None))
    return parts


def wheels(soup, L):
    front = dict(r=0.1630, x=0.0140, th=0.0300, r_hat=0.0840, mid=145.0, half=36.0, r_in=0.0970, mat='cal_gold')      # four pistons, behind the axle (n350, o003)
    rear = dict(r=0.1580, x=0.0200, th=0.0200, r_hat=0.0880, mid=35.0, half=27.0, r_in=0.1020, mat='cal_gold')        # two pistons, ahead of it
    K.wheels(soup, rim_part(), TYRE, R_OUT, front, rear, {'fl': 5.0, 'fr': -12.0, 'rl': 15.0, 'rr': 24.5}, text='')


# ---------------------------------------------------------------------------------------------------- under the body

def liners(soup, L):
    K.liner(soup, SH, S.ARCH_LINE_F, S.AXLE, yc=0.320, top=0.672)
    door = [(z, y) for z, y in S.GAP_R[::-1] if y < 0.440]                                      # in front the arch ends at the rear door's edge, down to the skirt
    K.liner(soup, SH, [(door[0][0], 0.2060)] + door + [p for p in S.ARCH_LINE_R if p[1] > 0.455 or p[0] < -S.AXLE], -S.AXLE, yc=0.310, top=0.656)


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
    """the pan between the skirts, trays under nose and tail, what hangs under them"""
    sill = L['skirt_low']
    zz = np.linspace(0.880, -0.890, 12)
    x = np.interp(zz, sill[::-1, 2], sill[::-1, 0]) - 0.010
    y0 = 0.2060
    K.floor_piece(soup, [(0, zz[0]), *zip(x, zz), (0, zz[-1])], y0)
    K.floor_piece(soup, [(0, 1.70), (0.50, 1.70), (0.50, 0.88), (0, 0.88)], y0)
    K.floor_piece(soup, [(0, -0.89), (0.50, -0.89), (0.50, -1.66), (0, -1.66)], y0 + 0.006)
    order = lambda q: q[np.argsort(q[:, 0])]
    n = L['nose_low']
    tray(soup, order(n[n[:, 2] > 1.95]), (1.700, 1.830), (y0, 0.2080), 0.700, 1, 0.004)
    s = L['stern_low']
    tray(soup, order(s[s[:, 2] < -1.95]), (-1.660, -1.860), (0.2400, 0.2880), 0.700, -1, 0.006)
    ub = HK.Mesh('underbody')
    c = PIPE[0]
    CC.underbody(ub, y0, S.AXLE, -S.AXLE, S.TRACK_F, S.TRACK_R, WHEEL_Y, tip=(c[0], c[1], c[2] + 0.30), layout='AWD', axle='irs', twin=False, silencer='across', clearance=0.125)
    fk.add_mesh(soup, ub, group='under', deg=40)


def tailpipes(soup, L):
    c, r = PIPE
    K.tailpipe(soup, c, (0.0, -0.02, -1.0), r, length=0.30, wall=0.0055)


PARTS = {f.__name__: f for f in (wheels, liners, floor, tailpipes)}

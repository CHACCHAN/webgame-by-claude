"""
The AE86 GT-APEX's wheels, tyres, brakes, arch liners, underside and tail pipe. The 14 inch wheel is read off the museum's
stock car (docs/ASSETS.md, h03) unrolled round its hub: seven flat spokes of even width, between them windows whose floors
slope back to a hole by the rim, a polished lip, a dark cap into which the wells of the four nuts cut. The game's tyre is 11 mm larger
than a 185/60 R 14; the rim keeps its own size. Wheel parts are made for a LEFT wheel round its centre (outer side +x) and
turned, not mirrored, for the right side.
"""
import math

import numpy as np

import car_common as CC
import fitkit as fk
import hayate_kit as HK
import hayate_surface as S
import panelkit as pk
import skinkit as K
import surfkit as sk
from panelkit import raw

SH = S.SHELL
AXLE, TRACK_F, TRACK_R = 1.2000, 1.356, 1.346
R_OUT = 0.3000
WHEEL_Y = R_OUT - S.LIFT                                                   # the hubs in the frame of the body's surfaces
TYRE = (0.1885, 0.1850, 0.1500)                                            # bead (its wall comes out behind the rim's flange), width, rim
N = 7
FACE = sk.Curve((0.0300, 0.0505), (0.0780, 0.0500), (0.1000, 0.0487), (0.1300, 0.0462), (0.1600, 0.0440), (0.1745, 0.0434), (0.1800, 0.0434))      # how far out the face lies over the radius
WINDOW = [(0.1698, 0.0), (0.1692, 0.0180), (0.1676, 0.0330), (0.1652, 0.0412), (0.1605, 0.0450), (0.1500, 0.0417), (0.1400, 0.0374), (0.1300, 0.0331), (0.1200, 0.0287), (0.1120, 0.0250), (0.1062, 0.0213), (0.1012, 0.0164), (0.0976, 0.0106),
          (0.0958, 0.0048), (0.0954, 0.0)]                                  # a window at the face: how far out, half width
HOLE = [(0.1690, 0.0), (0.1684, 0.0120), (0.1664, 0.0200), (0.1628, 0.0228), (0.1585, 0.0216), (0.1545, 0.0170), (0.1520, 0.0090), (0.1512, 0.0)]      # the hole at its back
SIDES = [(math.hypot(a, b), 180.0 / N - math.degrees(math.atan2(b, a))) for a, b in WINDOW[::-1]]
BAND = 0.1745                                                             # so far out the face is one panel; the lip beyond is turned
CAP, NUTS, WELL = 0.0655, 0.0572, 0.0225                                   # the cap's radius, the nuts' circle (114.3 mm), a well's radius
PIPE = ((0.4203, 0.3037 - S.LIFT, -2.2021), 0.0230)                        # the tail pipe's mouth and outer radius


def looks(rim, mats):
    rim.swatch('rim', '#bcbdba', 0.40, 0.62)
    rim.swatch('rim_lip', '#cfd0d1', 0.34, 1.0)                               # (turned, not chromed: at 0.20 a street lamp in it was a white ball over the wheel)
    rim.swatch('rim_cap', '#3b3b3c', 0.36, 0.60)
    rim.swatch('rim_barrel', '#3c3d3e', 0.60, 0.40)
    rim.swatch('rim_black', '#0b0b0c', 0.22, 0.10)
    rim.swatch('cal_grey', '#5d5f61', 0.50, 0.60)
    m = HK.Mesh('t')
    info = CC.tyre(m, R_OUT, *TYRE, grooves=4, seg=8)
    m.bm.free()
    mats['tire'] = CC.tyre_material(info, 'NOCTURNE', '185/60R14 82H')


def rim_part():
    X = (1, 0, 0)
    t = np.linspace(0, 2 * math.pi, 180, endpoint=False)
    d = (t + math.pi / 4) % (math.pi / 2) - math.pi / 4                     # bearing from the nearest nut
    q = WELL ** 2 - (NUTS * np.sin(d)) ** 2
    near, far = (NUTS * np.cos(d) + s * np.sqrt(np.maximum(q, 0)) for s in (-1, 1))
    turned = lambda r: np.stack([r * np.cos(t), r * np.sin(t)], 1)
    hub = turned(np.where(q > 0, np.maximum(CAP + 0.0010, far), CAP + 0.0010))      # the opening for cap and wells
    cap = turned(np.where((q > 0) & (near < CAP), near, CAP))
    sunk = raw(0.0016, 0.0060, to=(-1, 0, 0))
    face, body = fk.wheel_face(FACE, SIDES, BAND, N, wells=[hub], well=sunk, cut=True, bend=3.2, tol=0.0003, lmin=0.005)
    parts = [('rim', fk.arrays(face), None)]
    parts += [('rim', p, None) for p in fk.window_flanks(body, SIDES, HOLE, N, 0.1600, lambda a: 0.0380 + 0 * a, soft=0.12, rows=6, m=60, back=0.0020)]
    f0 = float(FACE(0.03))
    parts.append(('rim_cap', fk.prism(cap, f0 - 0.0100, f0 + 0.0012, lambda u, v, h: np.stack([h, u, v], -1), r=0.0014, seg=2, deg=30, flat=False)[:3], None))
    parts.append(('rim', fk.turn([(0.0250, 0.0008), (0.0246, 0.0020), (0.0236, 0.0021), (0.0230, 0.0012)], (f0, 0, 0), X, 40, deg=40)[:3], None))
    for k in range(4):
        c = np.array([f0, NUTS * math.cos(k * math.pi / 2), NUTS * math.sin(k * math.pi / 2)])
        parts.append(('rim_barrel', fk.turn([(WELL + 0.0003, -0.0020), (WELL + 0.0001, -0.0260), (0.0, -0.0260)], c, X, 24, deg=40)[:3], None))
        parts.append(('rim_black', fk.turn([(0.0118, -0.0260), (0.0116, -0.0110), (0.0100, -0.0062), (0.0064, -0.0036), (0.0, -0.0028)], c, X, 12, deg=50)[:3], None))
    lip = [(0.1945, 0.0690), (0.1945, 0.0778), (0.1938, 0.0795), (0.1922, 0.0803), (0.1905, 0.0798), (0.1888, 0.0776), (0.1874, 0.0734), (0.1862, 0.0664), (0.1846, 0.0596), (0.1818, 0.0536), (0.1782, 0.0486), (0.1753, 0.0446), (0.1744, 0.0434), (0.1734, 0.0410)]
    parts.append(('rim_lip', fk.turn(lip, (0, 0, 0), X, 84, deg=60)[:3], None))
    barrel = [(0.1700, 0.0400), (0.1696, 0.0250), (0.1690, 0.0000), (0.1640, -0.0150), (0.1640, -0.0400), (0.1740, -0.0580), (0.1800, -0.0660), (0.1936, -0.0760), (0.1945, -0.0740), (0.1945, -0.0660)]
    parts.append(('rim_barrel', fk.turn(barrel, (0, 0, 0), X, 48, deg=36)[:3], None))
    return parts


def wheels(soup, L):
    front = dict(r=0.1180, x=-0.0060, th=0.0180, r_hat=0.0700, hat=0.0300, mid=160.0, half=30.0, r_in=0.0720, mat='cal_grey')
    rear = dict(r=0.1180, x=-0.0040, th=0.0100, r_hat=0.0800, hat=0.0280, mid=38.0, half=26.0, r_in=0.0740, mat='cal_grey', solid=True)
    K.wheels(soup, rim_part(), TYRE, R_OUT, front, rear, {'fl': 6.0, 'fr': -17.0, 'rl': 24.0, 'rr': 38.0}, text='')


# ---------------------------------------------------------------------------------------------------- under the body

def liners(soup, L):
    K.liner(soup, SH, S.ARCH_F, AXLE, yc=0.290, top=0.692, deep=(0.735, 0.60, 0.535, 0.515))
    K.liner(soup, SH, S.ARCH_R, -AXLE, yc=0.290, top=0.676, deep=(0.760, 0.60, 0.535, 0.515))


def floor(soup, L):
    """the pan between the skirts, a tray under the nose, the tail's underside rising to the bumper"""
    y = S.FLOOR + 0.0030
    K.floor_piece(soup, [(0, 0.850), (0.735, 0.850), (0.735, -0.880), (0, -0.880)], y)
    K.floor_piece(soup, [(0, 1.640), (0.50, 1.640), (0.50, 0.850), (0, 0.850)], y)
    K.floor_piece(soup, [(0, -0.880), (0.50, -0.880), (0.50, -1.640), (0, -1.640)], y + 0.010)
    u = np.linspace(-1, 1, 21)
    row = lambda w, yy, z: np.stack([u * w, np.full(21, yy), z(np.abs(u) * w) if callable(z) else np.full(21, z)], 1)
    import hayate_fittings as F
    front = lambda x: np.interp(x, F.FRONT.c[:, 0], F.FRONT.c[:, 1])
    stern = lambda x: np.interp(x, F.STERN.c[:, 0], F.STERN.c[:, 1])
    soup.add('u_black', fk.facing(pk.loft(np.array([row(0.66, 0.2530, lambda x: front(x) - 0.0850), row(0.68, 0.2480, 1.800), row(0.66, y, 1.640)]), False, deg=30), (0, -1, 0)), group='under')
    soup.add('u_black', fk.facing(pk.loft(np.array([row(0.64, y + 0.012, -1.640), row(0.68, 0.2700, -1.850), row(0.70, 0.3150, lambda x: stern(x) + 0.0800)]), False, deg=30), (0, -1, 0)), group='under')
    ub = HK.Mesh('underbody')
    c = PIPE[0]
    CC.underbody(ub, S.FLOOR, AXLE, -AXLE, TRACK_F, TRACK_R, WHEEL_Y, tip=(c[0], c[1], c[2] + 0.30), layout='FR', axle='live', clearance=0.115)
    fk.add_mesh(soup, ub, group='under', deg=40)


def tailpipes(soup, L):
    c, r = PIPE
    K.tailpipe(soup, c, (0.0, -0.05, -1.0), r, length=0.30, wall=0.0046)


PARTS = {f.__name__: f for f in (wheels, liners, floor, tailpipes)}

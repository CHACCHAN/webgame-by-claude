"""
The R34 GT-R's wheels, tyres, brakes, arch liners, underside and tail pipe. The six-spoke wheel is measured on photo
r36 unrolled round its centre (docs/ASSETS.md). Wheel parts are made for a LEFT wheel round its centre (outer side +x)
and turned, not mirrored, for the right side.
"""
import math

import numpy as np

import car_common as CC
import fitkit as fk
import hayate_kit as HK
import panelkit as pk
import r34_details as D
import r34_panels as P
import r34_surface as R
import surfkit as sk
import wheelhouse
from panelkit import unit

SH = R.SHELL
R_OUT, R_FLANGE, X_FLANGE = 0.3300, 0.2467, 0.1236
STEP = 60.0
# how far out a spoke's middle stands, and its half width, over the radius
FACE = sk.Curve((0.060, 0.0965), (0.0745, 0.0968), (0.100, 0.0988), (0.140, 0.1055), (0.180, 0.1133), (0.220, 0.1200), (0.2467, 0.1232))
HALF_WIDTH = ((0.100, 0.0200), (0.120, 0.0155), (0.140, 0.0143), (0.160, 0.0132), (0.180, 0.0132), (0.200, 0.0140), (0.220, 0.0153), (0.234, 0.0168))
WHEEL_Y = 0.330 - R.LIFT                       # the wheels' centres in the frame of the body's surfaces
TIP = (0.4000, 0.3150, -2.3020)                # the tail pipe's mouth in that frame


def looks(rim, mats):
    rim.swatch('rim', '#96989a', 0.42, 0.60)  # (grey metallic paint, as photographs have it: no bare metal, which was as dark as the road it mirrors)
    rim.swatch('rim_barrel', '#5a5a59', 0.46, 0.85)
    rim.swatch('rim_metal', '#b9babb', 0.22, 1.0)
    rim.swatch('rim_black', '#0b0b0c', 0.30, 0.0)
    rim.swatch('cal_gold', '#a07b2c', 0.34, 0.45)
    rim.swatch('cal_text', '#1a1512', 0.45, 0.0)
    rim.swatch('badge', '#d4d7da', 0.16, 1.0)
    rim.swatch('badge_red', '#a30d18', 0.22, 0.1)
    m = HK.Mesh('t')
    info = CC.tyre(m, R_OUT, 0.2286, 0.2520, 0.2286, grooves=4, seg=8)
    m.bm.free()
    mats['tire'] = CC.tyre_material(info, 'NOCTURNE', '245/40R18 93W')


def rim_part():
    sides = [(0.0800, 30.0), (0.0815, 24.5), (0.0860, 18.2), (0.0920, 14.0)] + [(r, math.degrees(math.asin(w / r))) for r, w in HALF_WIDTH] + [(0.2395, 4.55), (0.2425, 5.4), (0.2440, 6.6)]
    star, _ = fk.wheel_star(FACE, sides, 0.0745, 0.2443, 6, thick=0.0290, roll=0.0046, seam=False, crown=lambda r: 0.0040 * sk.ramp(0.076, 0.105, r) * np.clip((0.26 - r) / 0.06, 0.45, 1.0),
                            tol=0.0003, bend=5.0, turn=30.0, h=0.034, lmax=0.05)
    out = [('rim', star, None)]
    X = (1, 0, 0)
    shell = [(0.2467, 0.1130), (0.2467, 0.1222), (0.2453, 0.1236), (0.2442, 0.1236), (0.2428, 0.1222), (0.2422, 0.1186), (0.2268, 0.1172), (0.2256, 0.1160), (0.2240, 0.1112), (0.2226, 0.1098)]
    out.append(('rim', fk.turn(shell, (0, 0, 0), X, 60, deg=32, like={1: 2, 3: 2, 6: 5, 8: 7})[:3], None))
    barrel = [(0.2226, 0.1098), (0.2040, 0.0850), (0.2006, 0.0780), (0.2000, 0.0), (0.2030, -0.0640), (0.2150, -0.0960), (0.2330, -0.1040), (0.2448, -0.1190), (0.2467, -0.1180), (0.2467, -0.1100)]
    out.append(('rim_barrel', fk.turn(barrel, (0, 0, 0), X, 60, deg=32)[:3], None))
    # the hub: a shallow cone, the hexagonal collar, the cap
    f0 = float(FACE(0.0750))
    out.append(('rim', fk.turn([(0.0752, f0 - 0.0002), (0.0700, f0 + 0.0002), (0.0540, 0.0982), (0.0450, 0.0986)], (0, 0, 0), X, 40, deg=60)[:3], None))
    a = np.arange(6) * math.pi / 3 + math.pi / 6
    hexa = np.stack([0.0435 * np.cos(a), 0.0435 * np.sin(a)], 1)
    place = lambda u, v, h: np.stack([np.asarray(h, float) + 0 * np.asarray(u, float), np.asarray(v, float), -np.asarray(u, float)], -1)
    hexa = np.array(sk.rounded(hexa, 0.004, 3))
    ring = [np.stack([np.full(len(hexa), x), hexa[:, 1] * k, -hexa[:, 0] * k], 1) for x, k in ((0.0970, 1.0), (0.1095, 1.0), (0.1112, 0.975), (0.1116, 0.93))]
    m = len(hexa)
    ang = np.arctan2(hexa[:, 1], hexa[:, 0])
    circ = lambda x, r: np.stack([np.full(m, x), r * np.sin(ang), -r * np.cos(ang)], 1)
    ring += [circ(0.1116, 0.0325), circ(0.1104, 0.0312), circ(0.1080, 0.0308)]
    out.append(('rim_metal', D.out_of(pk.loft(np.array(ring[:2]), True, deg=28)), None))
    out.append(('rim_metal', D.out_of(pk.loft(np.array(ring[-2:]), True, deg=28)), None))
    P_, _, T_ = D.out_of(pk.loft(np.array(ring[1:-1]), True, deg=28))
    out.append(('rim_metal', (P_, np.broadcast_to(np.array([1.0, 0, 0]), P_.shape).copy(), T_), None))         # its chamfers are thinner than a pixel
    out.append(('rim_black', fk.turn([(0.0312, 0.1080), (0.0300, 0.1094), (0.0200, 0.1103), (0.0, 0.1106)], (0, 0, 0), X, 36, deg=40)[:3], None))
    # the slots of the cap's seam
    for a in (90, 270):
        p = pk.bevel_box((0.0974, 0, 0.0735), (0.0016, 0.0120, 0.0034), 0.0006, 1)
        out.append(('rim_black', fk.moved(p, pk.rot(X, a)), None))
    # letters on the cap
    s = pk.Soup()
    D.gtr(s, lambda u, v, h: np.stack([0.1100 + np.asarray(h, float) * 0.55, np.asarray(v, float), -np.asarray(u, float)], -1), 0.70)
    out += [(i['mat'], (i['P'], i['N'], i['T']), None) for i in s.items]
    # the valve, between two spokes
    d = unit(np.array([0.78, 0.0, 0.0]) + np.array([0, -math.cos(math.radians(30)), math.sin(math.radians(30))]) * 0.62)
    v0 = np.array([0.0960, 0.2085 * math.cos(math.radians(30)), -0.2085 * math.sin(math.radians(30))])
    out.append(('rim_black', pk.tube([v0 - d * 0.010, v0 + d * 0.010, v0 + d * 0.0225], [0.0058, 0.0044, 0.0034], 8), None))
    out.append(('rim_metal', pk.tube([v0 + d * 0.0225, v0 + d * 0.0300], [0.0042, 0.0042], 8), None))
    return out


def wheels(soup, L):
    rim = rim_part()
    t = HK.Mesh('tyre')
    CC.tyre(t, R_OUT, 0.2286, 0.2520, 0.2286, grooves=4, seg=60)
    tyre = fk.from_mesh(t, 48, ('tire',))
    for w in ('fl', 'fr', 'rl', 'rr'):
        right, rear = w[1] == 'r', w[0] == 'r'
        turn = fk.HALF if right else None
        # the photo's front wheel stood 48 degrees round, the rear one 41.5 (each turned further: no two alike)
        spin = pk.rot((1, 0, 0), {'fl': 11.7, 'fr': -23.0, 'rl': 18.5, 'rr': 34.0}[w])
        M = spin if turn is None else turn @ spin
        for mat, part, uv in rim:
            soup.add(mat, fk.moved(part, M), uv=uv, node=f'spin_{w}', group='rim')
        for mat, part, uv in tyre:
            soup.add(mat, fk.moved(part, M), uv=uv, node=f'spin_{w}', group='tyre')
        r, th = (0.1610, 0.022) if rear else (0.1620, 0.030)
        d = HK.Mesh('disc')
        CC.brake_disc(d, r, 0.0120, thick=th, r_hat=0.088, hat=0.030, seg=48)
        for mat, part, uv in fk.from_mesh(d, 35, ('disc',)):
            soup.add(mat, fk.moved(part, M), uv=uv, node=f'spin_{w}', group='rim')
        s = pk.Soup()
        mid, half = (8.0, 27.0) if rear else (8.5, 36.0)
        fk.caliper(s, 'x', r, 0.0120, th, 180 - mid if right else mid, half, 0.098 if rear else 0.095, text='NOCTURNE', side=-1 if right else 1, cap=None)
        for i in s.items:
            soup.add(i['mat'], fk.moved((i['P'], i['N'], i['T']), turn), node=f'wheel_{w}', group='rim')


# ---------------------------------------------------------------------------------------------------- under the body

def liners(soup, L):
    """the wheel houses: a tunnel from the arch's flange to an inner wall"""
    for line, zc in ((R.ARCH_F, R.AXLE), (R.ARCH_R, -R.AXLE)):
        first = len(soup.items)
        q = np.array(sk.through([p for p in line if p[1] > 0.20], step=0.03))
        c = np.array([zc, 0.3150])
        d = q - c
        q = c + d * (1 + 0.006 / np.linalg.norm(d, axis=1))[:, None]
        x0 = SH.seen(q[:, 0], np.minimum(q[:, 1], 0.655), 'x', 1, far=1.3)[:, 0]
        x0 = np.where(np.isnan(x0), 0.85, x0) - 0.0215
        n = len(q)
        rows = [np.stack([x0, q[:, 1], q[:, 0]], 1), np.stack([np.full(n, 0.78), q[:, 1] + 0.012, zc + (q[:, 0] - zc) * 1.02], 1), np.stack([np.full(n, 0.60), q[:, 1] + 0.010, zc + (q[:, 0] - zc) * 1.02], 1),
                np.stack([np.full(n, 0.535), q[:, 1] - 0.030 * ramp_(q[:, 1]), zc + (q[:, 0] - zc) * 0.95], 1), np.stack([np.full(n, 0.515), 0.20 + (q[:, 1] - 0.20) * 0.80, zc + (q[:, 0] - zc) * 0.80], 1)]
        part = pk.loft(np.array(rows), closed=False, deg=40)
        c3 = np.array([0.70, 0.30, zc])
        p, m, t = part
        fn = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
        if pk.dot(fn, c3 - p[t].mean(1)).sum() < 0:
            part = (p, -m, t[:, ::-1])
        soup.add('u_black', part, both=True, group='under')
        wall = np.vstack([rows[-1], [(0.515, 0.20, rows[-1][-1][2]), (0.515, 0.20, rows[-1][0][2])]])
        soup.add('u_black', fk.facing(pk.polygon(wall), (1, 0, 0)), both=True, group='under')
        wheelhouse.mark(soup, first, c3)


def ramp_(y):
    return sk.ramp(0.45, 0.67, y)


def floor(soup, L):
    """the pan: flat between the wheels, a tray under the nose, the tail's underside rising to the bumper"""
    def flat(o, y, mat='u_seal'):
        o = np.array(o, float)
        P_ = np.stack([o[:, 0], np.full(len(o), y) if np.isscalar(y) else np.array(y, float), o[:, 1]], 1)
        soup.add(mat, fk.facing(pk.polygon(P_), (0, -1, 0)), both=True, group='under')
    flat([(0, 0.95), (0.815, 0.95), (0.825, 0.40), (0.825, -0.95), (0, -0.95)], 0.2000)
    flat([(0, 1.71), (0.52, 1.71), (0.52, 0.95), (0, 0.95)], 0.2000)
    flat([(0, -0.95), (0.52, -0.95), (0.52, -1.70), (0, -1.70)], 0.2080)
    lip = L['lip_low']
    xs = np.linspace(0.0, 0.82, 14)
    zs = np.interp(xs, lip[:, 0], lip[:, 2]) - 0.006
    o = [(x, z) for x, z in zip(xs, zs)] + [(0.82, 1.70), (0.0, 1.70)]
    flat(o, 0.1640, 'satin_black')
    # the tail: from behind the axle up to the back panel's foot, four strakes under it
    rows = []
    for z, y in ((-1.700, 0.2080), (-1.850, 0.2100), (-2.050, 0.2550), (-2.225, 0.3120)):
        rows.append(np.stack([np.linspace(-0.66, 0.66, 9), np.full(9, y), np.full(9, z)], 1))
    soup.add('satin_black', fk.facing(pk.loft(np.array(rows), False, deg=30), (0, -1, 0)), group='under')
    for x in (-0.54, -0.20, 0.17, 0.56):
        o = np.array([(-1.860, 0.2080), (-2.060, 0.2540), (-2.215, 0.3050), (-2.215, 0.2850), (-2.060, 0.2050), (-1.900, 0.1800)])
        for s in (1, -1):
            soup.add('satin_black', fk.prism(o, -0.004 * s, 0.004 * s, lambda u, v, h: np.stack([x + np.asarray(h, float) + 0 * np.asarray(u, float), v, u], -1), r=0.0015, seg=1), group='under')
    ub = HK.Mesh('underbody')
    CC.underbody(ub, 0.2000, R.AXLE, -R.AXLE, R.TRACK_F, R.TRACK_R, WHEEL_Y, tip=(TIP[0], TIP[1], TIP[2] + 0.30), layout='AWD', axle='irs', silencer='across', clearance=0.105)
    fk.add_mesh(soup, ub, group='under', deg=40)


def tailpipe(soup, L):
    c, a = np.array(TIP), unit(np.array([0.0, 0.020, -1.0]))
    r = 0.0475
    prof = [(0.0300, -0.330), (0.0380, -0.300), (r - 0.004, -0.190), (r, -0.165), (r, -0.0016), (r - 0.0010, 0.0), (r - 0.0040, 0.0)]
    soup.add('u_exhaust_tip', fk.turn(prof[:4], c, a, 48, deg=40)[:3], group='pipe')
    # the rolled end is one bright ring that looks back; the wall behind it goes from metal to soot
    soup.add('chrome_tip', fk.turn(prof[3:], c, a, 48, deg=40, like={1: 2})[:3], group='pipe')
    soup.add('u_exhaust_tip', fk.turn([(r - 0.0040, 0.0), (r - 0.0044, -0.022)], c, a, 40, deg=40)[:3], group='pipe')
    soup.add('u_exhaust', fk.turn([(r - 0.0044, -0.022), (r - 0.0050, -0.150), (0.0300, -0.200)], c, a, 40, deg=40)[:3], group='pipe')
    soup.add('u_seal', fk.turn([(0.0300, -0.200), (0.0, -0.200)], c, a, 24, deg=40)[:3], group='pipe')


PARTS = {f.__name__: f for f in (wheels, liners, floor, tailpipe)}

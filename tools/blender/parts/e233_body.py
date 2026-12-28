"""
Body shell of the JR East E233 series (JR東日本 E233系: 0番台 中央線快速 / 1000番台 京浜東北線 /
5000番台 京葉線 / 7000番台 埼京線).

See ../fitdata/e233/README.md for the measured T37 side stations, the cameras
of twelve three-quarter and frontal views and the limitations of combining sets.
The roof profile above 3.42 m is formed in e231_roof after building the body.
Material prefix `e3_`.
"""
import math
import os

import bpy
import numpy as np
from mathutils import Vector

import body_n1000 as BD
import tobu30000_body as T30
import e235_body as E235
import e233_side as SD

UVPart = BD.UVPart
Canvas = T30.Canvas
_rr = T30._rr

HW = 1.475              # 2,950 mm wide-body JR East E233 stainless commuter car
BOTTOM = 0.99
TUMBLE_Y = 1.68
TUMBLE_IN = 0.078
EAVE = 3.28
SHOULDER = 0.34
ROOF = 3.665
SILL = 1.13
DOOR_TOP = 2.99
DOOR_W = 1.30
DOOR_DEPTH = 0.022
DOORS_MID = (-7.41, -2.47, 2.47, 7.41)
DOORS_CAB = (-7.41, -2.47, 2.47, 6.09)
WIN = (1.93, 2.86)
WIN_DEPTH = 0.022
BAYS_MID = (-4.94, 0.0, 4.94)
BAYS_CAB = (-4.94, 0.0, 4.30)
BAY_W = 2.08
END_WIN = (8.85, 9.585)
SMALL_W = 0.735
TOP_BAND = (3.05, 3.24)
WAIST_BAND = (1.42, 1.80)
GUTTER = 0.012
END = 9.75
END_R = 0.05
CAB_JOIN = 9.30
RIB_END = 9.24  # retain the previous roof sheet and equipment stations
CREW_DOOR = (7.79, 8.42, 1.11, 2.977)
CAB_SIDE_WIN = (8.56, 9.275, 2.40, 2.973)
SIDE_SIGN = (0.0, 3.14, 0.76, 0.15)
SIDE_LAMP = (-3.60, 3.14, 0.032)

# Photo-matched colours (sRGB floats)
STEEL = (0.72, 0.735, 0.745)
DOOR_STEEL = (0.79, 0.80, 0.81)
WHITE_FRP = (0.91, 0.92, 0.925)
BUMPER_SILVER = (0.76, 0.78, 0.80)
ROOF_BROW = (0.045, 0.048, 0.055)
BLACK = (0.024, 0.026, 0.032)
SIDE_GLASS = (0.078, 0.094, 0.104)
RUBBER = (0.038, 0.040, 0.044)
DARK_FRAME = (0.12, 0.13, 0.14)

CHUO_ORANGE = (0.95, 0.36, 0.03)        # 中央線快速 オレンジバーミリオン (#f25c08)
KEIHIN_BLUE = (0.00, 0.67, 0.89)        # 京浜東北線 スカイブルー (#00abe3)
KEIYO_RED = (0.84, 0.11, 0.25)          # 京葉線 ワインレッド (#d61c40)
SAIKYO_GREEN = (0.00, 0.59, 0.27)       # 埼京線 エメラルドグリーン (#009645)

LIVERIES = {
    # 0番台 中央線快速: WHITE center panel + ORANGE ONLY on outer FRP cheeks (verified directly from e233_0/01.jpg!)
    'chuo':   dict(band=CHUO_ORANGE, front_center=(0.93, 0.94, 0.95), front_cheeks=CHUO_ORANGE, setcard='T35'),
    # 1000番台 京浜東北線 / 5000番台 京葉線 / 7000番台 埼京線: SOLID line colour across front center, WHITE outer FRP cheeks!
    'keihin': dict(band=KEIHIN_BLUE, front_center=KEIHIN_BLUE, front_cheeks=WHITE_FRP, setcard='113'),
    'keiyo':  dict(band=KEIYO_RED,   front_center=KEIYO_RED,   front_cheeks=WHITE_FRP, setcard='F54'),
    'saikyo': dict(band=SAIKYO_GREEN, front_center=SAIKYO_GREEN, front_cheeks=WHITE_FRP, setcard='119'),
}

SIGNS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'textures', 'e233')

SIDE_ATLAS = {}
JR_DECAL = {}


def side_x(y):
    """JR East E233 wide-body curved lower belly tumblehome (matching e231_body.py)."""
    if y >= TUMBLE_Y:
        return HW
    t = max(0.0, (TUMBLE_Y - y) / (TUMBLE_Y - BOTTOM))
    return HW - TUMBLE_IN * (t ** 1.65)


def _paint_jr_mark(cv, X, Y, x0, y0, h, col, aa, rough=0.30, metal=0.05):
    gx = (X - x0) / h
    gy = (Y - y0) / h
    near = (gx > -0.2) & (gx < 1.85) & (gy > -0.2) & (gy < 1.2)
    sd = np.where(near, E235.jr_mark_sd(np.where(near, gx, 0.0), np.where(near, gy, 0.0)) * h, 1.0)
    cv.paint(cv.cover(sd, aa), col, rough, metal)


def _roof_geometry():
    r = SHOULDER
    a = HW - r
    b = EAVE - ROOF
    rr = (r * r - a * a - b * b) / (2 * b + 2 * r)
    theta = math.atan2(EAVE - (ROOF - rr), a)
    return rr, theta


def half_profile(amp=1.0):
    pts = []
    # Include the actual sill and both edges of every opening. Otherwise
    # a step runs through a whole row of the body sheet instead of a hole.
    for y in (BOTTOM, CREW_DOOR[2], SILL, 1.25, WAIST_BAND[0], 1.54, TUMBLE_Y):
        pts.append((side_x(y), y, 1.0, 0.0))
    # The sheet above the waist is straight. Its UVs are affine.
    ys = {DOOR_TOP, *WIN, EAVE, CREW_DOOR[3], *CAB_SIDE_WIN[2:]}
    for y in sorted(ys):
        if y > TUMBLE_Y + 0.005:
            pts.append((HW, y, 1.0, 0.0))
    g = GUTTER * amp
    for dx, dy in ((g, 0.004), (g, 0.020), (0.3 * g, 0.026)):
        pts.append((HW + dx, EAVE + dy, 1.0, 0.0))
    r = SHOULDER
    rr, theta = _roof_geometry()
    ns = 8
    y0 = EAVE + 0.026
    for k in range(1, ns + 1):
        t = theta * k / ns
        y = EAVE + r * math.sin(t)
        if y <= y0 + 0.005:
            y = y0 + 0.005 + 0.001 * k
        pts.append((HW - r + r * math.cos(t), y, math.cos(t), math.sin(t)))
    nr = 9
    for k in range(1, nr + 1):
        a = theta + (math.pi / 2 - theta) * k / nr
        x = rr * math.cos(a)
        pts.append((0.0 if k == nr else x, ROOF - rr + rr * math.sin(a), math.cos(a), math.sin(a)))
    return pts


def ring(amp=1.0):
    half = half_profile(amp)
    right = [(-x, y, -nx, ny) for x, y, nx, ny in half]
    return right + list(reversed(half[:-1]))


def roof_half():
    return [(x, y) for x, y, _nx, _ny in half_profile(1.0)]


def _out(p, cz):
    return Vector(p) - Vector((0.0, 2.0, max(-9.0, min(9.0, cz))))


def windows(cab):
    for k, z in enumerate(BAYS_CAB if cab else BAYS_MID):
        width = SMALL_W if cab and k == 2 else BAY_W
        yield z - width / 2, z + width / 2
    yield -END_WIN[1], -END_WIN[0]
    if not cab:
        yield END_WIN


class Body:
    SIDE_UV = (-9.90, 9.90, 0.95, 3.35)
    FACE_UV = (-1.75, 1.75, .89, 3.70)

    def __init__(self, kind):
        self.kind = kind
        self.cab = kind == 'cab'
        self.n = len(ring(1.0))
        self.half = (self.n + 1) // 2
        self.side_mat = 'e3_side'
        self.doors = DOORS_CAB if self.cab else DOORS_MID

    def openings(self):
        out = []
        for zd in self.doors:
            out.append((zd - DOOR_W / 2, zd + DOOR_W / 2, SILL, DOOR_TOP, DOOR_DEPTH, 'door'))
        out.extend((a, b, *WIN, WIN_DEPTH, 'win') for a, b in windows(self.cab))
        if self.cab:
            out.extend([(*CREW_DOOR, .019, 'crew'), (*CAB_SIDE_WIN, .016, 'cab')])
        return out

    def side_uv(self, z, y):
        u0, u1, v0, v1 = self.SIDE_UV
        off, sc = SIDE_ATLAS[self.kind]
        return ((z - u0) / (u1 - u0), off + sc * (y - v0) / (v1 - v0))

    @staticmethod
    def zone(x, y):
        return 'e3_roof' if y > EAVE + 0.03 else 'e3_steel'

    def textured(self, x, y):
        return abs(x) > side_x(min(y, TUMBLE_Y)) - 0.04 and y < EAVE + 0.0005

    def z_end(self):
        return CAB_JOIN if self.cab else END - END_R

    def stations(self):
        z0, z1 = -(END - END_R), self.z_end()
        zs = {z0, z1, z0 + 0.05, z1 - 0.05}
        for a, b, *_ in self.openings():
            zs.add(a)
            zs.add(b)
        return sorted(zs)

    def amp(self, z):
        z0, z1 = -(END - END_R), self.z_end()
        return 0.0 if (abs(z - z0) < 1e-6 or abs(z - z1) < 1e-6) else 1.0

    def in_opening(self, za, zb, ya, yb):
        for z0, z1, y0, y1, *_ in self.openings():
            if za >= z0 - 1e-6 and zb <= z1 + 1e-6 and ya >= y0 - 1e-6 and yb <= y1 + 1e-6:
                return True
        return False

    def build(self, part):
        zs = self.stations()
        rings = {z: ring(self.amp(z)) for z in zs}
        # Stop each longitudinal strip only where the actual profile or
        # its UVs change. The straight roof between the gutters is one sweep.
        for i in range(self.n - 1):
            (_, h0, *_), (_, h1, *_) = rings[zs[0]][i:i+2]
            if min(h0, h1) >= EAVE:
                lines = [zs[0], zs[1], zs[-2], zs[-1]]
            else:
                lines = sorted({zs[0], zs[-1],
                                *(z for a, b, low, high, *_ in self.openings()
                                  if low <= min(h0, h1)+1e-6 and high >= max(h0, h1)-1e-6
                                  for z in (a, b))})
            for za, zb in zip(lines, lines[1:]):
                ra, rb = rings[za], rings[zb]
                (xa, ya, _, _), (xb, yb, _, _) = ra[i], ra[i + 1]
                (xc, yc, _, _), (xd, yd, _, _) = rb[i + 1], rb[i]
                if abs(xa) > side_x(ya) - 0.015 and abs(xb) > side_x(yb) - 0.015 and self.in_opening(za, zb, min(ya, yb), max(ya, yb)):
                    continue
                pts = [(xa, ya, za), (xb, yb, za), (xc, yc, zb), (xd, yd, zb)]
                cx, cy = 0.5 * (xa + xb), 0.5 * (ya + yb)
                out = _out((cx, cy, 0.5 * (za + zb)), 0.5 * (za + zb))
                if self.textured(cx, cy):
                    part.face_uv(pts, self.side_mat, [self.side_uv(p[2], p[1]) for p in pts], out=out, smooth=True)
                else:
                    part.face_uv(pts, self.zone(cx, cy), [(0, 0)] * 4, out=out, smooth=True)
        xb = side_x(BOTTOM)
        part.face_uv([(-xb, BOTTOM, zs[0]), (xb, BOTTOM, zs[0]), (xb, BOTTOM, zs[-1]), (-xb, BOTTOM, zs[-1])],
                     'e3_under', [(0, 0)] * 4, smooth=False, out=(0, -1, 0))
        self.gangway_end(part, -END, -1)
        if not self.cab:
            self.gangway_end(part, END, 1)
        for z0, z1, y0, y1, depth, kind in self.openings():
            for s in (1, -1):
                self.opening(part, z0, z1, y0, y1, depth, kind, s)

    def gangway_end(self, part, z_end, sign):
        steps = 3
        rg = ring(0.0)
        cols = []
        for x, y, nx, ny in rg:
            col = []
            for k in range(steps + 1):
                phi = (math.pi / 2) * k / steps
                d = END_R * (1 - math.cos(phi))
                col.append((x - nx * d, y - ny * d, z_end - sign * END_R * (1 - math.sin(phi))))
            cols.append(col)
        for i in range(self.n - 1):
            for k in range(steps):
                pts = [cols[i][k], cols[i + 1][k], cols[i + 1][k + 1], cols[i][k + 1]]
                cx, cy = sum(p[0] for p in pts) / 4, sum(p[1] for p in pts) / 4
                c = Vector([sum(p[j] for p in pts) / 4 for j in range(3)])
                out = c - Vector((0.0, 2.0, z_end - sign * 1.0))
                if self.textured(cx, cy) and k == 0:
                    part.face_uv(pts, self.side_mat, [self.side_uv(p[2], p[1]) for p in pts], out=out)
                else:
                    part.face_uv(pts, self.zone(cx, cy), [(0, 0)] * 4, out=out)
        for i in range(self.half - 1):
            a, b = cols[i][-1], cols[self.n - 1 - i][-1]
            c, d = cols[i + 1][-1], cols[self.n - 2 - i][-1]
            pts = [a, b, d, c] if c != d else [a, b, c]
            part.face_uv(pts, 'e3_steel', [(0, 0)] * len(pts), smooth=False, out=(0, 0, sign))
        b0, b1 = cols[0], cols[self.n - 1]
        for k in range(steps):
            part.face_uv([b0[k], b1[k], b1[k + 1], b0[k + 1]], 'e3_under', [(0, 0)] * 4, smooth=False, out=(0, -1, 0))
        BD.bellows(part, z_end, sign, half_gap=.25, w=1.10, y0=1.15, y1=3.02, folds=5)
        SD.end_fittings(part, z_end, sign)

    def opening(self, part, z0, z1, y0, y1, depth, kind, side):
        sweep = [y for x, y, _, _ in ring(1.0)[self.half - 1:] if abs(x - side_x(y)) < 0.01 and y0 - 1e-6 <= y <= y1 + 1e-6]
        ys = sorted({y0, y1, *(y for y in sweep if y <= TUMBLE_Y)})
        jamb = 'e3_jamb'
        for zj, facing in ((z0, 1), (z1, -1)):
            for ya, yb in zip(ys[:-1], ys[1:]):
                xa0, xb0 = side * side_x(ya), side * side_x(yb)
                xa1, xb1 = side * (side_x(ya) - depth), side * (side_x(yb) - depth)
                part.face_uv([(xa0, ya, zj), (xb0, yb, zj), (xb1, yb, zj), (xa1, ya, zj)], jamb, [(0, 0)] * 4, smooth=False, out=(0, 0, facing))
        xt0, xt1 = side * side_x(y1), side * (side_x(y1) - depth)
        xb0, xb1 = side * side_x(y0), side * (side_x(y0) - depth)
        part.face_uv([(xt0, y1, z0), (xt0, y1, z1), (xt1, y1, z1), (xt1, y1, z0)], jamb, [(0, 0)] * 4, smooth=False, out=(0, -1, 0))
        part.face_uv([(xb0, y0, z0), (xb0, y0, z1), (xb1, y0, z1), (xb1, y0, z0)], 'e3_sill' if kind == 'door' else jamb, [(0, 0)] * 4,
                     smooth=False, out=(0, 1, 0))
        # The lower door leaf follows the folded belly, including its sill.
        yl = ys
        zl = [z0, (z0 + z1) / 2, z1] if kind == 'door' else [z0, z1]
        for ya, yb in zip(yl[:-1], yl[1:]):
            xa1, xb1 = side * (side_x(ya) - depth), side * (side_x(yb) - depth)
            for za, zb in zip(zl[:-1], zl[1:]):
                pts = [(xa1, ya, za), (xb1, yb, za), (xb1, yb, zb), (xa1, ya, zb)]
                part.face_uv(pts, self.side_mat, [self.side_uv(p[2], p[1]) for p in pts], smooth=True, out=(side, 0, 0))


def paint_side(kind, variant='chuo', w=4096, h=512):
    liv = LIVERIES[variant]
    cv = Canvas(Body.SIDE_UV, w, h, metal=0.88)
    U, V = cv.U, cv.V
    cab = kind == 'cab'
    doors = DOORS_CAB if cab else DOORS_MID
    cv.fill(STEEL, 0.30)
    cv.paint(((V > WIN[1]) & (V < EAVE)).astype(np.float32) * 0.40, (0.78, 0.79, 0.80), 0.26)
    grain = 0.5 + 0.5 * np.sin(V * 400.0) * np.sin(V * 150.0 + 0.9)
    cv.rough = cv.rough + 0.035 * (grain - 0.5)
    z_end = CAB_JOIN + 0.01 if cab else 9.90
    # Upper cantrail line band
    cv.paint(cv.cover(np.maximum(np.maximum(TOP_BAND[0] - V, V - TOP_BAND[1]), U - z_end)), liv['band'], 0.28, 0.04)
    # Brushed stainless doors (continuous waist colour band runs across passenger doors on E233-0/1000/5000/7000!)
    for zd in doors:
        z0, z1 = zd - DOOR_W / 2, zd + DOOR_W / 2
        outer = np.maximum(np.maximum(z0 - 0.028 - U, U - z1 - 0.028), np.maximum(SILL - 0.02 - V, V - DOOR_TOP - 0.028))
        cv.paint(cv.cover(outer), DOOR_STEEL, 0.22, 0.90)
    # Waist line band continuous across body and passenger doors
    cv.paint(cv.cover(np.maximum(np.maximum(WAIST_BAND[0] - V, V - WAIST_BAND[1]), U - z_end)), liv['band'], 0.28, 0.04)
    # Door windows and dark rubber door seams (cut crisply through the continuous waist band!)
    for zd in doors:
        z0, z1 = zd - DOOR_W / 2, zd + DOOR_W / 2
        for s in (-1, 1):
            zc = zd + s * DOOR_W / 4
            sd = _rr(U, V, zc - 0.19, zc + 0.19, 1.98, 2.86, 0.048)
            cv.paint(cv.cover(sd), RUBBER, 0.45, 0.0)
            T30._window_glass(cv, sd + 0.015, U, V, SIDE_GLASS)
        inside = np.maximum(np.maximum(z0 - U, U - z1), np.maximum(SILL - V, V - DOOR_TOP))
        for zl, wl in ((zd, 0.014), (z0 + 0.006, 0.010), (z1 - 0.006, 0.010)):
            cv.paint(cv.cover(np.maximum(np.abs(U - zl) - wl / 2, inside)), RUBBER, 0.55, 0.0)
    # The offset sliding bars are physical parts and change handedness.
    for z0, z1 in windows(cab):
        sd = _rr(U, V, z0, z1, *WIN, .108)
        cv.paint(cv.cover(sd), DARK_FRAME, .34, .25)
        T30._window_glass(cv, sd + .023, U, V, SIDE_GLASS)
    if cab:
        cz0, cz1, cy0, cy1 = CREW_DOOR
        sd = _rr(U, V, cz0, cz1, cy0, cy1, .014)
        cv.paint(cv.cover(sd), (0.125, 0.135, 0.145), .42, .30)
        cv.paint(cv.cover(sd + .023), (0.685, 0.695, 0.70), .28, .86)
        pane = _rr(U, V, cz0+.108, cz1-.108, 2.055, 2.89, .04)
        cv.paint(cv.cover(pane), RUBBER, .48, .0)
        T30._window_glass(cv, pane + .013, U, V, SIDE_GLASS)
        stop = np.maximum(sd+.023, np.maximum(WAIST_BAND[0] - V, V - WAIST_BAND[1]))
        cv.paint(cv.cover(stop), liv['band'], .30, .04)
        win = _rr(U, V, *CAB_SIDE_WIN, .095)
        cv.paint(cv.cover(win), RUBBER, .45, .0)
        T30._window_glass(cv, win + .014, U, V, SIDE_GLASS)
    cv.paint((np.clip((1.08 - V) / 0.10, 0, 1) ** 2 * 0.26).astype(np.float32), (0.36, 0.36, 0.38), 0.6)
    return cv


def _jr_decal_block(cv, zc):
    """Extract waist-band side patch and paint crisp white JR mark on it (reading left-to-right on BOTH sides!)."""
    hgt = 0.18
    wid = 1.62 * hgt
    z0 = zc - wid / 2
    y0 = 0.5 * (WAIST_BAND[0] + WAIST_BAND[1]) - hgt / 2
    pad = 0.03
    us, vs = cv.U[0], cv.V[:, 0]
    cols = np.where((us >= z0 - pad) & (us <= z0 + wid + pad))[0]
    rows = np.where((vs >= y0 - pad) & (vs <= y0 + hgt + pad))[0]
    sl = (slice(rows[0], rows[-1] + 1), slice(cols[0], cols[-1] + 1))
    sub = Canvas((us[cols[0]], us[cols[-1]], vs[rows[0]], vs[rows[-1]]), len(cols), len(rows))
    sub.U, sub.V = cv.U[sl], cv.V[sl]
    sub.rgb = cv.rgb[sl].copy()
    sub.rough = cv.rough[sl].copy()
    sub.metal = cv.metal[sl].copy()
    _paint_jr_mark(sub, sub.U, sub.V, z0, y0, hgt, (0.94, 0.95, 0.96), cv.px, rough=0.30, metal=0.04)
    du, dv = us[1] - us[0], vs[1] - vs[0]
    extent = (us[cols[0]] - du / 2, us[cols[-1]] + du / 2, vs[rows[0]] - dv / 2, vs[rows[-1]] + dv / 2)
    return sub.rgb, sub.rough, sub.metal, extent


def paint_face(variant='chuo', w=2048, h=1440):
    """Projection on the shaped metal and the FRP, below the actual glass.
    The window, wiper drives and lamp assemblies have their own geometry.
    """
    from e233_cab import span
    liv = LIVERIES[variant]
    cv = Canvas(Body.FACE_UV, w, h, metal=.12)
    X, V, aa = cv.U, cv.V, cv.px
    cv.fill(WHITE_FRP, .22)
    cv.paint(cv.cover(V-1.42, aa), BUMPER_SILVER, .26, .55)
    edge = np.abs(X) - span(1.42) - (span(2.42)-span(1.42))*np.maximum(0., V-1.42)
    band = np.maximum(1.42-V, V-1.80)
    cv.paint(cv.cover(np.maximum(band, -edge), aa), liv['front_cheeks'], .24, .04)
    cv.paint(cv.cover(np.maximum(band, edge), aa), liv['front_center'], .24, .04)
    cv.paint(cv.cover(np.maximum(edge, 1.80-V), aa), BLACK, .086, .05)
    cv.paint(cv.cover(np.maximum(edge, 3.52-V), aa), ROOF_BROW, .16, .12)
    # Centre of the top sun strip sampled by the internal visor.
    cv.paint(cv.cover(np.maximum(np.abs(X)-.45, np.abs(V-3.09)-.13), aa),
             (.070, .156, .293), .36, .0)
    _paint_jr_mark(cv, X, V, .956, 1.833, .111, (.95, .96, .97), aa)
    cp = os.path.join(SIGNS, 'front_company.png')
    if os.path.exists(cp):
        cim = bpy.data.images.load(cp)
        cw, ch = cim.size[0], cim.size[1]
        arr = np.array(cim.pixels[:], dtype=np.float32).reshape(ch, cw, 4)
        bpy.data.images.remove(cim)
        # The source canvas is 1024 px wide, only 708 px of it are ink.
        # Scale the ink to the 0.76 m read from the photographs.
        rows, cols = np.where(arr[:, :, 3] > 0.)
        arr = arr[rows.min():rows.max()+1, cols.min():cols.max()+1]
        ch, cw = arr.shape[:2]
        bx0, bx1, by0, by1 = .146, .908, 1.833, 1.871
        m_in = (X >= bx0) & (X <= bx1) & (V >= by0) & (V <= by1)
        if np.any(m_in):
            ix = np.clip(((X[m_in] - bx0) / (bx1 - bx0) * (cw - 1)).astype(np.int32), 0, cw - 1)
            iy = np.clip(((V[m_in] - by0) / (by1 - by0) * (ch - 1)).astype(np.int32), 0, ch - 1)
            rgba = arr[iy, ix]
            al = rgba[:, 3:4]
            cv.rgb[m_in] = cv.rgb[m_in] * (1.0 - al) + rgba[:, :3] * al
            cv.rough[m_in] = cv.rough[m_in] * (1.0 - al[:, 0]) + 0.22 * al[:, 0]

    return cv


def _load(name):
    path = os.path.join(SIGNS, name)
    return bpy.data.images.load(path) if os.path.exists(path) else None


def add_materials(m, tex_dir, variant='chuo'):
    os.makedirs(tex_dir, exist_ok=True)
    m.add('e3_steel', '#b8bec4', metallic=0.88, roughness=0.30)
    m.add('e3_jamb', '#a8aeb4', metallic=0.86, roughness=0.30)
    m.add('e3_roof', '#848688', metallic=0.45, roughness=0.62)
    m.add('e3_under', '#222428', roughness=0.85)
    m.add('e3_sill', '#aeb2b6', metallic=0.90, roughness=0.36)
    m.add('e3_chrome', '#dcdee0', metallic=1.0, roughness=0.14)
    m.add('e3_black', '#0c0d0f', roughness=0.42)
    m.add('e3_rubber', '#161618', roughness=0.80)
    m.add('e3_bellows', '#2c2c2e', roughness=0.80)
    m.add('e3_head', '#f4f9ff', metallic=0.30, roughness=0.08)      # crisp high-mounted HID/LED white headlamps
    m.add('e3_tail', '#62080e', roughness=0.18)                     # high-mounted red LED taillamps
    m.add('e3_sidelamp', '#961e1a', roughness=0.25)
    m.add('e3_skirt_white', '#e6e8ea', metallic=0.12, roughness=0.38)
    m.add('e3_skirt_dark', '#1e2024', metallic=0.25, roughness=0.55)
    m.mats['kb_frame'] = m.add('e3_frame', '#3a3a3c', metallic=0.3, roughness=0.5)
    m.mats['kb_bellows'] = m.mats['e3_bellows']

    # Build side atlas with dedicated JR decal strip so side 'JR' reads left-to-right on BOTH sides!
    sides = {k: paint_side(k, variant) for k in ('cab', 'middle')}
    W, hs = sides['cab'].w, sides['cab'].h
    blocks = {
        'cab': _jr_decal_block(sides['cab'], -4.94),
        'middle': _jr_decal_block(sides['middle'], -4.94),
    }
    sh = max(64, max(b[0].shape[0] for b in blocks.values()) + 8)
    H = 2 * hs + sh
    strip_rgb = np.zeros((sh, W, 3), np.float32)
    strip_rough = np.full((sh, W), 0.30, np.float32)
    strip_metal = np.full((sh, W), 0.88, np.float32)
    JR_DECAL.clear()
    c0 = 16
    for kind in ('cab', 'middle'):
        rgb, rough, metal, ext = blocks[kind]
        rh, rw = rgb.shape[:2]
        strip_rgb[:rh, c0:c0 + rw] = rgb
        strip_rough[:rh, c0:c0 + rw] = rough
        strip_metal[:rh, c0:c0 + rw] = metal
        JR_DECAL[kind] = ((c0 / W, (c0 + rw) / W, 2 * hs / H, (2 * hs + rh) / H), ext)
        c0 += rw + 32
    SIDE_ATLAS['cab'] = (0.0, hs / H)
    SIDE_ATLAS['middle'] = (hs / H, hs / H)

    cv = Canvas(Body.SIDE_UV, W, H)
    cv.rgb = np.concatenate([sides['cab'].rgb, sides['middle'].rgb, strip_rgb], axis=0)
    cv.rough = np.concatenate([sides['cab'].rough, sides['middle'].rough, strip_rough], axis=0)
    cv.metal = np.concatenate([sides['cab'].metal, sides['middle'].metal, strip_metal], axis=0)
    img, mr = cv.image('e3_side', os.path.join(tex_dir, 'side.png'))
    m.mats['e3_side'] = BD.textured_material('e3_side', img, mr)

    cv = paint_face(variant)
    img, mr = cv.image('e3_face', os.path.join(tex_dir, 'face.png'))
    m.mats['e3_face'] = BD.textured_material('e3_face', img, mr)

    boxes = {}
    suf = '' if variant == 'chuo' else '_' + variant
    pieces = [(k, _load(k + suf + '.png')) for k in ('led_run', 'led_front', 'led_side')]
    if all(im is not None for _, im in pieces):
        im, b = BD._atlas('e3_led', pieces, os.path.join(tex_dir, 'led.png'))
        T30._emissive(m, 'e3_led', im)
        boxes.update(b)
    return boxes


def build(part, kind):
    Body(kind).build(part)


def side_fittings(part, boxes, kind):
    cab = kind == 'cab'
    doors = DOORS_CAB if cab else DOORS_MID
    # Properly oriented per-side white JR decals on the waist band (reads left-to-right on BOTH sides!)
    if kind in JR_DECAL:
        (u0, u1, v0, v1), (z0, z1, y0, y1) = JR_DECAL[kind]
        for side in (-1, 1):
            xa, xb = side * (side_x(y0) + 0.003), side * (side_x(y1) + 0.003)
            pts = [(xa, y0, z0), (xa, y0, z1), (xb, y1, z1), (xb, y1, z0)]
            ua, ub = (u0, u1) if side < 0 else (u1, u0)
            uvs = [(ua, v0), (ub, v0), (ub, v1), (ua, v1)]
            part.face_uv(pts, 'e3_side', uvs, smooth=False, out=(side, 0, 0))
    for side in (-1, 1):
        x = side * HW
        zc, yc, w, h = SIDE_SIGN
        if 'led_side' in boxes:
            u0, v0, u1, v1 = boxes['led_side']
            part.box('e3_black', *sorted((x - side * 0.004, x + side * 0.010)), yc - h / 2 - 0.018, yc + h / 2 + 0.018,
                     zc - w / 2 - 0.022, zc + w / 2 + 0.022, bevel=0.005, segments=1)
            xs = x + side * 0.0115
            for i in range(4):
                za, zb = zc - w / 2 + w * i / 4, zc - w / 2 + w * (i + 1) / 4
                pts = [(xs, yc - h / 2, za), (xs, yc - h / 2, zb), (xs, yc + h / 2, zb), (xs, yc + h / 2, za)]
                uvs = [(u0 + (u1 - u0) * ((1 - (p[2] - (zc - w / 2)) / w) if side > 0 else ((p[2] - (zc - w / 2)) / w)),
                        v0 + (v1 - v0) * (p[1] - (yc - h / 2)) / h) for p in pts]
                part.face_uv(pts, 'e3_led', uvs, out=(side, 0, 0))
        lz, ly, lr = SIDE_LAMP
        lz *= -side
        part.box('e3_steel', *sorted((x, x + side * 0.012)), ly - lr - 0.010, ly + lr + 0.010, lz - lr - 0.010, lz + lr + 0.010, bevel=0.005, segments=1)
        part.cylinder('e3_sidelamp', (x + side * 0.017, ly, lz), lr, 0.012, axis='x', segments=14)
        SD.apertures(part, side, doors, list(windows(cab)), side_x, SILL, DOOR_W, DOOR_DEPTH,
                     DOOR_TOP, WIN, WIN_DEPTH, CREW_DOOR if cab else None, CAB_SIDE_WIN)

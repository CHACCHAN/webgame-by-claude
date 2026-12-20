"""
Body shell of the JR East E233 series (JR東日本 E233系: 0番台 中央線快速 / 1000番台 京浜東北線 /
5000番台 京葉線 / 7000番台 埼京線).

Forensically photo-matched against real Wikimedia Commons photographs of E233-0 (T35), E233-1000 (113),
E233-5000 (F54), E233-7000 (Hae119), and E231/E233 side comparison:
- Wide 2,950 mm (HW = 1.475) curved-belly stainless body matching JR East E231/E233 wide cross-section.
- Pure white FRP outer cab pillars tapering gently inward toward bottom, framing the iconic GLOSSY BLACK /
  DARK-CHARCOAL CURVED ROOF BROW & panoramic V-tapered black windscreen!
- HIGH-MOUNTED HID/LED white headlamps (outer ±0.94, y=3.32) & red LED taillamps (inner ±0.74, y=3.32) flanking
  the centered full-colour destination LED (ZERO lower bumper lamps!).
- Glossy black lower windscreen strip with seamless 'EAST JAPAN RAILWAY COMPANY' + official white JR emblem,
  twin parallel wipers, blue upper sun visor, and left run-number LED inside the glass.
- Authentic per-sub-series lower front colour band (y = 1.40..1.80) over satin metallic silver lower bumper:
  * 0番台 中央線快速 (chuo): PURE WHITE across center, Orange-Vermilion ONLY on left & right FRP cheeks!
  * 1000番台 京浜東北線 (keihin) / 5000番台 京葉線 (keiyo) / 7000番台 埼京線 (saikyo): solid line colour across center!
- Signature E233 WHITE-BLACK-WHITE sculpted strengthened V-skirt (left/right bright silver-white trapezoidal
  cheek plates flanking dark-charcoal center cross-bar below the Shibata tight-lock coupler).
- Properly oriented side JR mark decals (reading left-to-right on BOTH sides of every car!).
Material prefix `e3_`.
"""
import math
import os

import bmesh  # noqa: F401
import bpy
import numpy as np
from mathutils import Vector

import train_kit as K
import body_n1000 as BD
import tobu30000_body as T30
import e235_body as E235

UVPart = BD.UVPart
Canvas = T30.Canvas
_rr = T30._rr
_rr_outline = T30._rr_outline

HW = 1.475              # 2,950 mm wide-body JR East E233 stainless commuter car
BOTTOM = 0.99
TUMBLE_Y = 1.56         # wide-body curved lower belly tumblehome (matching e231_body.py)
TUMBLE_IN = 0.048
EAVE = 3.28
SHOULDER = 0.34
ROOF = 3.665
SILL = 1.14
DOOR_TOP = 2.98
DOOR_W = 1.30
DOOR_DEPTH = 0.028
DOORS_MID = (-7.41, -2.47, 2.47, 7.41)
DOORS_CAB = (-7.41, -2.47, 2.47, 6.96)
WIN = (1.93, 2.86)
WIN_DEPTH = 0.022
BAYS_MID = (-4.94, 0.0, 4.94)
BAYS_CAB = (-4.94, 0.0, 4.715)
BAY_W = 2.08
END_WIN = (8.62, 9.20)
TOP_BAND = (3.05, 3.24)
WAIST_BAND = (1.42, 1.80)
GUTTER = 0.012
END = 9.75
END_R = 0.05
FACE_Z = 9.88
CAB_JOIN = 9.24
CAB_BULGE = 0.055
R_SIDE, R_TOP = 0.16, 0.26
CREW_DOOR = (8.18, 8.76, 1.08, 2.92)
CAB_SIDE_WIN = (8.82, 9.18, 2.04, 2.74)
SIDE_SIGN = (0.0, 3.14, 0.76, 0.15)
SIDE_LAMP = (-3.60, 3.14, 0.032)

# Photo-matched colours (sRGB floats)
STEEL = (0.72, 0.735, 0.745)
DOOR_STEEL = (0.79, 0.80, 0.81)
WHITE_FRP = (0.91, 0.92, 0.925)
BUMPER_SILVER = (0.76, 0.78, 0.80)
ROOF_BROW = (0.045, 0.048, 0.055)       # E233 iconic glossy dark charcoal-black curved roof brow!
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
    # Curved lower belly tumblehome from BOTTOM up to TUMBLE_Y
    for k in range(6):
        y = BOTTOM + (TUMBLE_Y - BOTTOM) * k / 5
        x = side_x(y)
        pts.append((x, y, 1.0, 0.0))
    ys = {SILL, DOOR_TOP, WIN[0], WIN[1], WAIST_BAND[0], WAIST_BAND[1], TOP_BAND[0], TOP_BAND[1], EAVE}
    for y in np.arange(TUMBLE_Y + 0.08, EAVE - 0.02, 0.12):
        if all(abs(y - k) > 0.03 for k in ys):
            ys.add(float(y))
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


def face_z(x, y):
    """Photo-matched E233 sleek curved aerodynamic front nose (e233_0/1000/5000/7000 + e233_side/02.jpg):
    gentle backward rake on windscreen + subtle metallic bumper lip projection at y=1.35 + rounded roof brow."""
    nx = abs(x) / HW
    bulge = 0.085 * (nx ** 1.9)
    rake = 0.14 * max(0.0, y - 1.50) / 2.15
    bumper_tuck = 0.05 * max(0.0, (1.36 - y) / 0.37)
    return FACE_Z - bulge - rake - bumper_tuck


def corner_radius(y):
    return R_SIDE + (R_TOP - R_SIDE) * K.smoothstep(3.05, 3.50, y)


class Nose:
    def __init__(self, steps=8, across=32):
        self.ring = ring(0.0)
        n = len(self.ring)
        self.half = (n + 1) // 2
        self.steps = steps
        self.cols = []
        for x, y, nx, ny in self.ring:
            r = corner_radius(y)
            col = []
            for k in range(steps + 1):
                phi = (math.pi / 2) * k / steps
                d = r * (1 - math.cos(phi))
                px, py = x - nx * d, y - ny * d
                col.append((px, py, face_z(px, py) - r * (1 - math.sin(phi))))
            self.cols.append(col)
        self.rows = []
        for i in range(self.half):
            a, b = self.cols[i][-1], self.cols[n - 1 - i][-1]
            if abs(a[0] - b[0]) < 1e-6:
                self.rows.append([a])
                continue
            row = []
            for k in range(across + 1):
                t = k / across
                x = a[0] + (b[0] - a[0]) * t
                y = a[1] + (b[1] - a[1]) * t
                row.append((x, y, face_z(x, y)))
            self.rows.append(row)

    def full_row(self, i):
        n = len(self.ring)
        xr, yr, _, _ = self.ring[i]
        xl, yl, _, _ = self.ring[n - 1 - i]
        right = [(xr, yr, CAB_JOIN)] + list(self.cols[i])
        left = list(reversed(self.cols[n - 1 - i])) + [(xl, yl, CAB_JOIN)]
        mid = self.rows[i][1:-1] if len(self.rows[i]) > 1 else []
        return right + mid + left

    @staticmethod
    def row_u(pts):
        p = np.array(pts)
        seg = np.linalg.norm(np.diff(p, axis=0), axis=1)
        s = np.concatenate([[0.0], np.cumsum(seg)])
        return s - np.interp(0.0, p[:, 0], s)


def _out(p, cz):
    return Vector(p) - Vector((0.0, 2.0, max(-9.0, min(9.0, cz))))


class Body:
    SIDE_UV = (-9.90, 9.90, 0.95, 3.35)
    FACE_UV = (-2.35, 2.35, 0.95, 3.72)

    def __init__(self, kind):
        self.kind = kind
        self.cab = kind == 'cab'
        self.n = len(ring(1.0))
        self.half = (self.n + 1) // 2
        self.nose = Nose() if self.cab else None
        self.side_mat = 'e3_side'
        self.doors = DOORS_CAB if self.cab else DOORS_MID
        self.bays = BAYS_CAB if self.cab else BAYS_MID

    def openings(self):
        out = []
        for zd in self.doors:
            out.append((zd - DOOR_W / 2, zd + DOOR_W / 2, SILL, DOOR_TOP, DOOR_DEPTH, 'door'))
        for k, zb in enumerate(self.bays):
            bw = 1.94 if (self.cab and k == 2) else BAY_W
            out.append((zb - bw / 2, zb + bw / 2, WIN[0], WIN[1], WIN_DEPTH, 'win'))
        out.append((-END_WIN[1], -END_WIN[0], WIN[0], WIN[1], WIN_DEPTH, 'win'))
        if not self.cab:
            out.append((END_WIN[0], END_WIN[1], WIN[0], WIN[1], WIN_DEPTH, 'win'))
        return out

    def side_uv(self, z, y):
        u0, u1, v0, v1 = self.SIDE_UV
        off, sc = SIDE_ATLAS[self.kind]
        return ((z - u0) / (u1 - u0), off + sc * (y - v0) / (v1 - v0))

    def face_uv(self, u, y):
        u0, u1, v0, v1 = self.FACE_UV
        return ((u - u0) / (u1 - u0), (y - v0) / (v1 - v0))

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
        if self.cab:
            zs.update((CREW_DOOR[0], CREW_DOOR[1]))
        out = sorted(zs)
        fine = []
        for a, b in zip(out[:-1], out[1:]):
            k = max(1, int(math.ceil((b - a) / 1.2)))
            fine += [a + (b - a) * i / k for i in range(k)]
        return fine + [out[-1]]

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
        for za, zb in zip(zs[:-1], zs[1:]):
            ra, rb = rings[za], rings[zb]
            for i in range(self.n - 1):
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
        if self.cab:
            self.cab_end(part)
        else:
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
        BD.bellows(part, z_end, sign, half_gap=0.25, w=1.10, y0=1.15, y1=3.02)

    def cab_end(self, part):
        nose = self.nose
        n = self.n
        rg = nose.ring
        k1 = nose.steps + 2
        u_col, u_row = [None] * n, [None] * self.half
        for i in range(self.half):
            pts = nose.full_row(i)
            u = nose.row_u(pts)
            u_col[i] = list(u[:k1])
            if i != n - 1 - i:
                u_col[n - 1 - i] = list(reversed(u[len(u) - k1:]))
            u_row[i] = ([u[k1 - 1]] + list(u[k1:len(u) - k1]) + [u[len(u) - k1]]) if len(nose.rows[i]) > 1 else [0.0]

        def wall(i):
            x, y, _, _ = rg[i]
            return [(x, y, CAB_JOIN)] + list(nose.cols[i])

        out_c = Vector((0.0, 2.0, FACE_Z - 2.0))
        for i in range(n - 1):
            ca, cb = wall(i), wall(i + 1)
            for k in range(len(ca) - 1):
                pts = [ca[k], cb[k], cb[k + 1], ca[k + 1]]
                cy = sum(p[1] for p in pts) / 4
                c = Vector([sum(p[j] for p in pts) / 4 for j in range(3)])
                if k == 0 and cy > EAVE + 0.14:
                    part.face_uv(pts, 'e3_roof', [(0, 0)] * 4, out=c - out_c)
                    continue
                uvs = [(u_col[i][k], pts[0][1]), (u_col[i + 1][k], pts[1][1]), (u_col[i + 1][k + 1], pts[2][1]), (u_col[i][k + 1], pts[3][1])]
                part.face_uv(pts, 'e3_face', [self.face_uv(u, v) for u, v in uvs], out=c - out_c)
        for i in range(self.half - 1):
            ra, rb = nose.rows[i], nose.rows[i + 1]
            ua, ub = u_row[i], u_row[i + 1]
            for k in range(len(ra) - 1):
                if len(rb) > 1:
                    pts = [ra[k], ra[k + 1], rb[k + 1], rb[k]]
                    uvs = [(ua[k], ra[k][1]), (ua[k + 1], ra[k + 1][1]), (ub[k + 1], rb[k + 1][1]), (ub[k], rb[k][1])]
                else:
                    pts = [ra[k], ra[k + 1], rb[0]]
                    uvs = [(ua[k], ra[k][1]), (ua[k + 1], ra[k + 1][1]), (0.0, rb[0][1])]
                part.face_uv(pts, 'e3_face', [self.face_uv(u, v) for u, v in uvs], out=(0, 0.25, 1))
        bottom = nose.full_row(0)
        c = (0.0, BOTTOM, CAB_JOIN)
        prev = bottom[0]
        for p in bottom[1:]:
            q = (p[0], BOTTOM, p[2])
            if (Vector(q) - Vector(prev)).length > 1e-7:
                part.face_uv([c, prev, q], 'e3_under', [(0, 0)] * 3, smooth=False, out=(0, -1, 0))
            prev = q

    def opening(self, part, z0, z1, y0, y1, depth, kind, side):
        sweep = [y for x, y, _, _ in ring(1.0)[self.half - 1:] if abs(x - side_x(y)) < 0.01 and y0 - 1e-6 <= y <= y1 + 1e-6]
        ys = sorted(set([y0, y1] + sweep))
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
        yl = sorted(set([y0, y1] + [y for y in (TUMBLE_Y, WAIST_BAND[0], WAIST_BAND[1], 2.0, 2.84) if y0 < y < y1]))
        zl = [z0, (z0 + z1) / 2, z1] if kind == 'door' else [z0, z1]
        for ya, yb in zip(yl[:-1], yl[1:]):
            xa1, xb1 = side * (side_x(ya) - depth), side * (side_x(yb) - depth)
            for za, zb in zip(zl[:-1], zl[1:]):
                pts = [(xa1, ya, za), (xb1, yb, za), (xb1, yb, zb), (xa1, ya, zb)]
                part.face_uv(pts, self.side_mat, [self.side_uv(p[2], p[1]) for p in pts], smooth=False, out=(side, 0, 0))


def paint_side(kind, variant='chuo', w=4096, h=512):
    liv = LIVERIES[variant]
    cv = Canvas(Body.SIDE_UV, w, h, metal=0.88)
    U, V = cv.U, cv.V
    cab = kind == 'cab'
    doors = DOORS_CAB if cab else DOORS_MID
    bays = BAYS_CAB if cab else BAYS_MID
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
    wins = [(zb - (1.94 if (cab and k == 2) else BAY_W) / 2, zb + (1.94 if (cab and k == 2) else BAY_W) / 2, 2) for k, zb in enumerate(bays)]
    wins.append((-END_WIN[1], -END_WIN[0], 1))
    if not cab:
        wins.append((END_WIN[0], END_WIN[1], 1))
    for z0, z1, panes in wins:
        y0, y1 = WIN
        sd_open = _rr(U, V, z0, z1, y0, y1, 0.048)
        cv.paint(cv.cover(sd_open), DARK_FRAME, 0.34, 0.25)
        pane = [(z0 + 0.016, (z0 + z1) / 2 - 0.020), ((z0 + z1) / 2 + 0.020, z1 - 0.016)] if panes == 2 else [(z0 + 0.016, z1 - 0.016)]
        for a, b in pane:
            sd = _rr(U, V, a, b, y0 + 0.016, y1 - 0.016, 0.038)
            T30._window_glass(cv, sd + 0.018, U, V, SIDE_GLASS)
            cv.paint(cv.cover(np.abs(sd + 0.018) - 0.003), RUBBER, 0.52, 0.0)
            bar = np.maximum(np.abs(V - 2.60) - 0.011, sd + 0.018)
            cv.paint(cv.cover(bar), DARK_FRAME, 0.34, 0.28)
    if cab:
        # Crew door + cab side window (matching e233_side/02.jpg!)
        cz0, cz1, cy0, cy1 = CREW_DOOR
        sd = _rr(U, V, cz0, cz1, cy0, cy1, 0.028)
        cv.paint(cv.cover(np.abs(sd) - 0.005), (0.14, 0.14, 0.15), 0.52, 0.2)
        sdw = _rr(U, V, cz0 + 0.09, cz1 - 0.09, 1.98, 2.74, 0.038)
        cv.paint(cv.cover(sdw), RUBBER, 0.45, 0.0)
        T30._window_glass(cv, sdw + 0.014, U, V, SIDE_GLASS)
        wz0, wz1, wy0, wy1 = CAB_SIDE_WIN
        sd_cw = _rr(U, V, wz0, wz1, wy0, wy1, 0.045)
        cv.paint(cv.cover(sd_cw), RUBBER, 0.45, 0.0)
        T30._window_glass(cv, sd_cw + 0.015, U, V, SIDE_GLASS)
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


def paint_face(body, variant='chuo', w=2048, h=1440):
    """Photo-matched E233 cab face (e233_0/01.jpg, e233_1000/01.jpg, e233_5000/01.jpg, e233_7000/01.jpg):
    - Pure white FRP vertical outer side pillars tapering inward toward bottom
    - Glossy dark charcoal-black curved roof brow (y > 3.24)
    - V-tapered glossy black panoramic windscreen + top high-mounted lamp visor + blue sun visor
    - Glossy black lower windscreen strip with seamless 'EAST JAPAN RAILWAY COMPANY' + official white JR emblem
    - Variant-accurate lower front colour band (white center + orange cheeks on Chuo 0番台; solid line colour on 1000/5000/7000)
    - Satin metallic silver lower bumper across y = 0.99..1.40."""
    liv = LIVERIES[variant]
    nose = body.nose
    cv = Canvas(Body.FACE_UV, w, h, metal=0.12)
    U, V = cv.U, cv.V
    rows_y, rows_u, rows_x, rows_z = [], [], [], []
    for i in range(body.half):
        if len(nose.rows[i]) < 2:
            continue
        pts = nose.full_row(i)
        rows_y.append(nose.rows[i][0][1])
        rows_u.append(nose.row_u(pts))
        rows_x.append(np.array([p[0] for p in pts]))
        rows_z.append(np.array([p[2] for p in pts]))
    rows_y = np.array(rows_y)
    X, Z = np.zeros_like(U), np.zeros_like(U)
    for j in range(h):
        y = V[j, 0]
        i = int(np.clip(np.searchsorted(rows_y, y) - 1, 0, len(rows_y) - 2))
        t = float(np.clip((y - rows_y[i]) / max(rows_y[i + 1] - rows_y[i], 1e-6), 0, 1))
        X[j] = np.interp(U[j], rows_u[i], rows_x[i]) * (1 - t) + np.interp(U[j], rows_u[i + 1], rows_x[i + 1]) * t
        Z[j] = np.interp(U[j], rows_u[i], rows_z[i]) * (1 - t) + np.interp(U[j], rows_u[i + 1], rows_z[i + 1]) * t
    dxdu = np.abs(np.gradient(X, axis=1)) / cv.px
    aa = np.maximum(cv.px * dxdu, 1e-4)

    # 1. Pure white FRP outer cab pillars & side cheeks
    cv.fill(WHITE_FRP, 0.22)
    # Brushed stainless cab side behind white FRP cowl (z < 9.38)
    on_side = np.abs(X) > HW - 0.04
    cv.paint(((Z < 9.36) & on_side).astype(np.float32), STEEL, 0.30, 0.88)

    # 2. Satin metallic silver lower bumper band (y = 0.99..1.40, wrapping smoothly around lower corners!)
    cv.paint(cv.cover(V - 1.40, aa), BUMPER_SILVER, 0.26, 0.62)
    # Horizontal bumper step shadow groove at y = 1.24
    cv.paint(cv.cover(np.maximum(np.abs(V - 1.24) - 0.008, np.abs(X) - 1.36), aa), (0.34, 0.36, 0.38), 0.45, 0.3)
    # Dark central coupler recess notch at bottom of bumper
    cv.paint(cv.cover(np.maximum(np.abs(X) - 0.38, V - 1.12), aa), (0.04, 0.045, 0.052), 0.70, 0.1)

    # 3. E233 V-tapered inner face width: wider at top (1.24 at y=3.30), tapering cleanly to 1.12 at y=1.40!
    w_in = 1.12 + 0.12 * np.clip((V - 1.40) / 1.90, 0.0, 1.0)
    front_only = 9.48 - Z

    # 4. Glossy dark charcoal-black curved roof brow across top above y = 3.38 (iconic E233 top cap!)
    sd_brow = np.maximum(np.abs(X) - 1.26, 3.34 - V)
    cv.paint(cv.cover(sd_brow, aa), ROOF_BROW, 0.16, 0.12)

    # 5. Lower front colour band (y = 1.40..1.80):
    #   - On Chuo 0番台: WHITE across center (|x| <= w_in), ORANGE-VERMILION on outer cheeks (|x| > w_in)!!
    #   - On Keihin 1000 / Keiyo 5000 / Saikyo 7000: SOLID LINE COLOUR across center (|x| <= w_in), WHITE cheeks!
    sd_band_y = np.maximum(1.40 - V, V - 1.80)
    # Outer cheeks (only where cheek colour != white, e.g. Chuo orange wrapping around the front cheek corners!)
    if liv['front_cheeks'] != WHITE_FRP:
        sd_cheeks = np.maximum(sd_band_y, w_in - np.abs(X))
        cv.paint(cv.cover(sd_cheeks, aa), liv['front_cheeks'], 0.24, 0.04)
    # Inner center band (|x| <= w_in)
    sd_center_band = np.maximum(np.maximum(sd_band_y, np.abs(X) - w_in), front_only)
    cv.paint(cv.cover(sd_center_band, aa), liv['front_center'], 0.24, 0.04)

    # 6. Glossy BLACK upper front mask (y = 1.80..3.46, tapering with w_in!)
    sd_mask = np.maximum(np.maximum(np.abs(X) - w_in, 1.80 - V), V - 3.46)
    cv.paint(cv.cover(sd_mask, aa), BLACK, 0.08, 0.05)

    # Panoramic tinted windscreen (y = 2.04..3.14)
    w_win = w_in - 0.07
    sd_win = np.maximum(np.maximum(np.abs(X) - w_win, 2.04 - V), V - 3.14)
    a_win = cv.cover(sd_win, aa)
    cv.paint(a_win, (0, 0, 0), 0.03, 0.0)
    cv.rgb = cv.rgb + T30._cab_interior(V) * a_win[..., None]

    # Blue-tinted sun-visor strip across upper right/center of windscreen (super iconic on E233-0/1000!)
    visor = np.maximum(np.maximum(2.86 - V, V - 3.06), np.maximum(-0.46 - X, X - 1.08))
    cv.paint(cv.cover(visor, aa) * 0.45, (0.12, 0.34, 0.72), 0.06, 0.0)

    # High-mounted lamp pocket bezels flanking top centered LED (y = 3.24..3.40)
    for s in (-1, 1):
        lx0, lx1 = sorted((s * 0.64, s * 1.06))
        sd_lp = _rr(X, V, lx0, lx1, 3.24, 3.40, 0.024)
        cv.paint(cv.cover(sd_lp, aa), (0.04, 0.045, 0.055), 0.20, 0.25)
        cv.paint(cv.cover(np.abs(sd_lp) - 0.005, aa), (0.30, 0.32, 0.36), 0.28, 0.55)

    # Official white JR mark on right side of black lower strip (y = 1.83..1.96, x = +0.86..+1.09)
    _paint_jr_mark(cv, X, V, 0.86, 1.835, 0.125, (0.95, 0.96, 0.97), aa)

    # Seamlessly composite crisp 'EAST JAPAN RAILWAY COMPANY' beside the JR mark on the black strip!
    cp = os.path.join(SIGNS, 'front_company.png')
    if os.path.exists(cp):
        cim = bpy.data.images.load(cp)
        cw, ch = cim.size[0], cim.size[1]
        arr = np.array(cim.pixels[:], dtype=np.float32).reshape(ch, cw, 4)
        bpy.data.images.remove(cim)
        bx0, bx1, by0, by1 = 0.08, 0.82, 1.835, 1.905
        m_in = (X >= bx0) & (X <= bx1) & (V >= by0) & (V <= by1)
        if np.any(m_in):
            ix = np.clip(((X[m_in] - bx0) / (bx1 - bx0) * (cw - 1)).astype(np.int32), 0, cw - 1)
            iy = np.clip(((V[m_in] - by0) / (by1 - by0) * (ch - 1)).astype(np.int32), 0, ch - 1)
            rgba = arr[iy, ix]
            al = rgba[:, 3:4]
            cv.rgb[m_in] = cv.rgb[m_in] * (1.0 - al) + rgba[:, :3] * al
            cv.rough[m_in] = cv.rough[m_in] * (1.0 - al[:, 0]) + 0.22 * al[:, 0]

    # Subtle crisp silver-grey lower horizontal trim seam between black strip and colour band (y = 1.80)
    cv.paint(cv.cover(np.maximum(np.abs(V - 1.802) - 0.004, np.abs(X) - w_in), aa), (0.35, 0.37, 0.40), 0.35, 0.4)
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

    cv = paint_face(Body('cab'), variant)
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


def _on_face(x, y, lift):
    return (x, y, face_z(x, y) + lift)


def _quad_on_face(part, mat, x0, x1, y0, y1, uv, lift, nx=4, ny=2):
    u0, v0, u1, v1 = uv
    for j in range(ny):
        for i in range(nx):
            xa, xb = x0 + (x1 - x0) * i / nx, x0 + (x1 - x0) * (i + 1) / nx
            ya, yb = y0 + (y1 - y0) * j / ny, y0 + (y1 - y0) * (j + 1) / ny
            pts = [_on_face(xa, ya, lift), _on_face(xb, ya, lift), _on_face(xb, yb, lift), _on_face(xa, yb, lift)]
            uvs = [(u0 + (u1 - u0) * (p[0] - x0) / (x1 - x0), v0 + (v1 - v0) * (p[1] - y0) / (y1 - y0)) for p in pts]
            part.face_uv(pts, mat, uvs, out=(0, 0.2, 1))


def _fan_on_face(part, mat, outline, lift):
    cx = sum(p[0] for p in outline) / len(outline)
    cy = sum(p[1] for p in outline) / len(outline)
    c = _on_face(cx, cy, lift)
    n = len(outline)
    for k in range(n):
        a, b = outline[k], outline[(k + 1) % n]
        part.face_uv([c, _on_face(*a, lift), _on_face(*b, lift)], mat, [(0, 0)] * 3, smooth=False, out=(0, 0.1, 1))


def cab_fittings(part, boxes, variant='chuo'):
    # Centered top full-colour destination LED ('快速 中央線' / '各駅停車 京浜東北線' / etc.)
    if 'led_front' in boxes:
        _quad_on_face(part, 'e3_led', -0.58, 0.58, 3.21, 3.40, boxes['led_front'], 0.006)
    # Lower-left inside-glass run-number LED ('822T' / '600B' / '1135Y' / '1645K', matching E233 photos!)
    if 'led_run' in boxes:
        _quad_on_face(part, 'e3_led', -1.04, -0.68, 2.12, 2.26, boxes['led_run'], 0.005)
    # HIGH-MOUNTED HID/LED headlamps (outer ±0.86..1.02) & red LED taillamps (inner ±0.67..0.82) — ZERO lower lamps!
    for s in (-1, 1):
        hx0, hx1 = sorted((s * 0.86, s * 1.02))
        tx0, tx1 = sorted((s * 0.67, s * 0.82))
        _fan_on_face(part, 'e3_head', _rr_outline(hx0, hx1, 3.27, 3.37, 0.025), 0.012)
        _fan_on_face(part, 'e3_tail', _rr_outline(tx0, tx1, 3.27, 3.37, 0.018), 0.012)
    # Twin parallel wipers resting at bottom of windscreen (matching all 4 E233 photos!)
    for px, tx in ((0.16, -0.56), (0.86, 0.12)):
        py, ty = 2.02, 2.20
        z0 = face_z(px, py)
        part.cylinder('e3_black', (px, py, z0 + 0.016), 0.018, 0.032, axis='z', segments=10)
        part.beam('e3_black', (px, py, z0 + 0.032), (tx, ty, face_z(tx, ty) + 0.028), 0.013, 0.012)

    # ICONIC E233 WHITE-BLACK-WHITE SCULPTED STRENGTHENED V-SKIRT (e233_0/1000/5000/7000 photos!):
    # Left & right bright silver-white trapezoidal cheek plates (|x|=0.56..1.38) flanking a dark-charcoal center cross-bar!
    xs = [-1.38, -1.16, -0.86, -0.56, 0.0, 0.56, 0.86, 1.16, 1.38]

    def z_sk(x):
        ax = abs(x)
        if ax <= 1.16:
            return 9.80 - 0.10 * (ax / 1.16)
        return 9.70 - 0.28 * ((ax - 1.16) / 0.22)

    def y_top(x):
        ax = abs(x)
        if ax <= 0.56:
            return 0.36
        if ax <= 0.86:
            return 0.36 + 0.32 * (ax - 0.56) / 0.30
        return 0.68

    def y_bot(x):
        ax = abs(x)
        if ax <= 0.96:
            return 0.19
        return 0.19 + 0.12 * (ax - 0.96) / 0.42

    thick = 0.024
    for xa, xb in zip(xs[:-1], xs[1:]):
        xm = 0.5 * (xa + xb)
        mat = 'e3_skirt_dark' if abs(xm) < 0.56 else 'e3_skirt_white'
        za, zb = z_sk(xa), z_sk(xb)
        ta, tb = y_top(xa), y_top(xb)
        ba, bb = y_bot(xa), y_bot(xb)
        part.face_uv([(xa, ba, za), (xb, bb, zb), (xb, tb, zb), (xa, ta, za)], mat, [(0, 0)] * 4, smooth=False, out=(0, 0, 1))
        part.face_uv([(xb, bb, zb - thick), (xa, ba, za - thick), (xa, ta, za - thick), (xb, tb, zb - thick)], mat, [(0, 0)] * 4, smooth=False, out=(0, 0, -1))
        part.face_uv([(xa, ta, za), (xb, tb, zb), (xb, tb, zb - thick), (xa, ta, za - thick)], mat, [(0, 0)] * 4, smooth=False, out=(0, 1, 0))
        part.face_uv([(xb, bb, zb), (xa, ba, za), (xa, ba, za - thick), (xb, bb, zb - thick)], mat, [(0, 0)] * 4, smooth=False, out=(0, -1, 0))
    for s in (-1, 1):
        part.box('e3_skirt_white', *sorted((s * 1.35, s * 1.39)), 0.31, 0.68, 9.18, z_sk(1.38))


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
        xsill = side * side_x(SILL)
        for zd in doors:
            part.box('e3_sill', *sorted((xsill - side * 0.025, xsill + side * 0.010)), BOTTOM - 0.02, SILL + 0.003, zd - DOOR_W / 2 - 0.025, zd + DOOR_W / 2 + 0.025)
    if cab:
        cz0, cz1, cy0, cy1 = CREW_DOOR
        for side in (-1, 1):
            x = side * HW
            part.cylinder('e3_chrome', (x + side * 0.042, 1.90, cz0 - 0.06), 0.011, 1.25, axis='y', segments=10)
            part.cylinder('e3_chrome', (x + side * 0.042, 1.90, cz1 + 0.05), 0.011, 1.25, axis='y', segments=10)
            part.box('e3_sill', *sorted((side * side_x(0.72) - side * 0.09, side * side_x(0.72) + side * 0.025)), 0.70, 0.74, cz0 + 0.06, cz1 - 0.06, bevel=0.005, segments=1)

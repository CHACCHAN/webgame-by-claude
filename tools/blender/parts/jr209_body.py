"""
Body shell of the JR East 209 series (JR東日本 209系: 2100番台 房総色 / 2200番台 南武線).

Photo-matched against real Wikimedia Commons photographs of 209-2100 (C602 / Kisarazu C439) and
209-2200 (Naha52 Shitte):
- Straight 2,800 mm brushed stainless body, crisp white FRP outer perimeter frame enclosing ONE continuous
  glossy black front mask (y 1.23..3.35) with header displays, tinted windscreen + sun visor + set card,
  line-colour bands + official-proportion white JR mark (using e235_body.jr_mark_sd), warm halogen inboard
  headlamps & dark-red outboard taillamps, parallel wipers, and sculpted strengthened V-skirt (white on
  2100番台 Boso, dark grey on 2200番台 Nambu).
- Side JR mark is placed via properly-oriented per-side decal quads (following e231_body.py's SIDE_ATLAS /
  DECAL_UV pattern) so 'JR' reads left-to-right on BOTH left (+x) and right (-x) sides of every car!
Material prefix `j9_`.
"""
import math
import os

import bmesh  # noqa: F401
import bpy
import numpy as np
from mathutils import Vector

import train_kit as K
import jr_cab_side as side_trim
import body_n1000 as BD
import tobu30000_body as T30
import e235_body as E235

UVPart = BD.UVPart
Canvas = T30.Canvas
_rr = T30._rr
_rr_outline = T30._rr_outline

HW = 1.400              # 2,800 mm straight lightweight stainless body
BOTTOM = 1.00
EAVE = 3.26
SHOULDER = 0.34
ROOF = 3.655
SILL = 1.14
DOOR_TOP = 2.98
DOOR_W = 1.30
DOOR_DEPTH = 0.028
DOORS = (-7.41, -2.47, 2.47, 7.41)
WIN = (1.92, 2.86)
WIN_DEPTH = 0.022
BAYS = (-4.94, 0.0, 4.94)
BAY_W = 2.10
END_WIN = (8.83, 9.60)
TOP_BAND = (3.04, 3.20)
WAIST_BAND = (1.48, 1.80)
GUTTER = 0.012
END = 9.75
END_R = 0.05
FACE_Z = 9.82
CAB_JOIN = 9.47
CAB_BULGE = 0.035
R_SIDE, R_TOP = 0.14, 0.24
CREW_DOOR = (8.87, 9.45, 1.14, 2.98)
SIDE_SIGN = (0., 3.12, 0.64, 0.14)
SIDE_LAMP = (-.70, 3.12, 0.032)

# Photo-matched colours (sRGB floats)
STEEL = (0.68, 0.695, 0.705)            # clean realistic brushed stainless steel
DOOR_STEEL = (0.76, 0.77, 0.78)         # brighter satin stainless door leaves
WHITE_FRP = (0.93, 0.94, 0.94)          # clean bright white FRP cab surround
BLACK = (0.025, 0.027, 0.032)           # deep glossy black front mask
SIDE_GLASS = (0.075, 0.092, 0.100)
RUBBER = (0.038, 0.040, 0.044)
DARK_FRAME = (0.12, 0.13, 0.14)

YELLOW = (0.98, 0.815, 0.02)            # 房総黄 / 南武黄
BOSO_BLUE = (0.14, 0.365, 0.745)        # 房総色 マリンブルー
NAMBU_ORANGE = (0.95, 0.40, 0.12)       # 南武線 オレンジ
NAMBU_BROWN = (0.44, 0.21, 0.11)        # 南武線 ぶどう色2号

LIVERIES = {
    'boso': dict(
        top=((3.12, 3.21, BOSO_BLUE), (3.04, 3.12, YELLOW)),
        waist=((1.62, 1.82, YELLOW), (1.48, 1.62, BOSO_BLUE)),
        front=((1.70, 1.84, YELLOW), (1.56, 1.70, BOSO_BLUE)),
        skirt_mat='j9_skirt_white',
    ),
    'nambu': dict(
        top=((3.04, 3.20, YELLOW),),
        waist=((1.63, 1.81, YELLOW), (1.55, 1.63, NAMBU_ORANGE), (1.48, 1.55, NAMBU_BROWN)),
        front=((1.70, 1.84, YELLOW), (1.62, 1.70, NAMBU_ORANGE), (1.56, 1.62, NAMBU_BROWN)),
        skirt_mat='j9_skirt_dark',
    ),
}

SIGNS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'textures', 'jr209')

SIDE_ATLAS = {}   # kind -> (v_off, v_scale) in side.png
JR_DECAL = {}     # kind -> ((u0, u1, v0, v1), (z0, z1, y0, y1))


def _paint_jr_mark(cv, X, Y, x0, y0, h, col, aa, rough=0.30, metal=0.05):
    """Draw official-proportion JR mark using Claude's e235_body.jr_mark_sd (pure math SDF, no photo pixels)."""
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
    for x, y in ((HW - 0.022, BOTTOM), (HW - 0.008, 1.02), (HW, 1.06)):
        pts.append((x, y, 1.0, 0.0))
    ys = {SILL, DOOR_TOP, WIN[0], WIN[1], WAIST_BAND[0], WAIST_BAND[1], TOP_BAND[0], TOP_BAND[1], EAVE}
    for y in np.arange(1.12, EAVE - 0.02, 0.12):
        if all(abs(y - k) > 0.03 for k in ys):
            ys.add(float(y))
    for y in sorted(ys):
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
    rake = 0.045 * max(0.0, y - 1.95) / 1.70
    return FACE_Z - CAB_BULGE * (x / HW) ** 2 - rake


def corner_radius(y):
    return R_SIDE + (R_TOP - R_SIDE) * K.smoothstep(3.05, 3.48, y)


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


def divider(left, right):
    """Fixed third and movable two thirds. The sash is split horizontally."""
    return left+(right-left)*(2/3 if left > 2 else 1/3) if right-left > 1.6 else None


class Body:
    SIDE_UV = (-9.90, 9.90, 0.95, 3.35)
    FACE_UV = (-2.15, 2.15, 0.95, 3.72)

    def __init__(self, kind):
        self.kind = kind
        self.cab = kind == 'cab'
        self.n = len(ring(1.0))
        self.half = (self.n + 1) // 2
        self.nose = Nose() if self.cab else None
        self.side_mat = 'j9_side'

    def openings(self):
        out = []
        for zd in DOORS:
            out.append((zd - DOOR_W / 2, zd + DOOR_W / 2, SILL, DOOR_TOP, DOOR_DEPTH, 'door'))
        for zb in BAYS:
            out.append((zb - BAY_W / 2, zb + BAY_W / 2, WIN[0], WIN[1], WIN_DEPTH, 'win'))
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
        return 'j9_roof' if y > EAVE + 0.03 else 'j9_steel'

    def textured(self, x, y):
        return abs(x) > HW - 0.035 and y < EAVE + 0.0005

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
                if abs(xa) > HW - 0.01 and abs(xb) > HW - 0.01 and self.in_opening(za, zb, min(ya, yb), max(ya, yb)):
                    continue
                pts = [(xa, ya, za), (xb, yb, za), (xc, yc, zb), (xd, yd, zb)]
                cx, cy = 0.5 * (xa + xb), 0.5 * (ya + yb)
                out = _out((cx, cy, 0.5 * (za + zb)), 0.5 * (za + zb))
                if self.textured(cx, cy):
                    part.face_uv(pts, self.side_mat, [self.side_uv(p[2], p[1]) for p in pts], out=out, smooth=True)
                else:
                    part.face_uv(pts, self.zone(cx, cy), [(0, 0)] * 4, out=out, smooth=True)
        part.face_uv([(-HW + 0.03, BOTTOM, zs[0]), (HW - 0.03, BOTTOM, zs[0]), (HW - 0.03, BOTTOM, zs[-1]), (-HW + 0.03, BOTTOM, zs[-1])],
                     'j9_under', [(0, 0)] * 4, smooth=False, out=(0, -1, 0))
        self.gangway_end(part, -END, -1)
        if self.cab:
            self.cab_end(part)
        else:
            self.gangway_end(part, END, 1)
        for z0, z1, y0, y1, depth, kind in self.openings():
            for s in (1, -1):
                self.opening(part, z0, z1, y0, y1, depth, kind, s)
        windows = [(a, b, divider(a, b))
                   for a, b, _, _, _, k in self.openings() if k == 'win']
        side_trim.openings(part, self, 'j9_', lambda y: HW, DOORS, windows, WIN, (1.98, 2.84),
                           WIN_DEPTH, SILL, DOOR_W, DOOR_TOP, DOOR_DEPTH, CREW_DOOR if self.cab else None)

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
            part.face_uv(pts, 'j9_steel', [(0, 0)] * len(pts), smooth=False, out=(0, 0, sign))
        b0, b1 = cols[0], cols[self.n - 1]
        for k in range(steps):
            part.face_uv([b0[k], b1[k], b1[k + 1], b0[k + 1]], 'j9_under', [(0, 0)] * 4, smooth=False, out=(0, -1, 0))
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
                if k == 0 and cy > EAVE + 0.03:
                    part.face_uv(pts, 'j9_roof', [(0, 0)] * 4, out=c - out_c)
                    continue
                uvs = [(u_col[i][k], pts[0][1]), (u_col[i + 1][k], pts[1][1]), (u_col[i + 1][k + 1], pts[2][1]), (u_col[i][k + 1], pts[3][1])]
                part.face_uv(pts, 'j9_face', [self.face_uv(u, v) for u, v in uvs], out=c - out_c)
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
                part.face_uv(pts, 'j9_face', [self.face_uv(u, v) for u, v in uvs], out=(0, 0.25, 1))
        bottom = nose.full_row(0)
        c = (0.0, BOTTOM, CAB_JOIN)
        prev = bottom[0]
        for p in bottom[1:]:
            q = (p[0], BOTTOM, p[2])
            if (Vector(q) - Vector(prev)).length > 1e-7:
                part.face_uv([c, prev, q], 'j9_under', [(0, 0)] * 3, smooth=False, out=(0, -1, 0))
            prev = q

    def opening(self, part, z0, z1, y0, y1, depth, kind, side):
        x0 = side * HW
        x1 = side * (HW - depth)
        sweep = [y for x, y, _, _ in ring(1.0)[self.half - 1:] if abs(x - HW) < 0.005 and y0 - 1e-6 <= y <= y1 + 1e-6]
        ys = sorted(set([y0, y1] + sweep))
        jamb = 'j9_jamb'
        for zj, facing in ((z0, 1), (z1, -1)):
            for ya, yb in zip(ys[:-1], ys[1:]):
                part.face_uv([(x0, ya, zj), (x0, yb, zj), (x1, yb, zj), (x1, ya, zj)], jamb, [(0, 0)] * 4, smooth=False, out=(0, 0, facing))
        part.face_uv([(x0, y1, z0), (x0, y1, z1), (x1, y1, z1), (x1, y1, z0)], jamb, [(0, 0)] * 4, smooth=False, out=(0, -1, 0))
        part.face_uv([(x0, y0, z0), (x0, y0, z1), (x1, y0, z1), (x1, y0, z0)], 'j9_sill' if kind == 'door' else jamb, [(0, 0)] * 4,
                     smooth=False, out=(0, 1, 0))
        yl = sorted(set([y0, y1] + [y for y in (WAIST_BAND[0], WAIST_BAND[1], 2.0, 2.84) if y0 < y < y1]))
        zl = [z0, (z0 + z1) / 2, z1] if kind == 'door' else [z0, z1]
        for ya, yb in zip(yl[:-1], yl[1:]):
            for za, zb in zip(zl[:-1], zl[1:]):
                pts = [(x1, ya, za), (x1, yb, za), (x1, yb, zb), (x1, ya, zb)]
                part.face_uv(pts, self.side_mat, [self.side_uv(p[2], p[1]) for p in pts], smooth=False, out=(side, 0, 0))


def paint_side(kind, variant='boso', w=4096, h=512):
    """Side texture WITHOUT directional text (the JR mark is applied via per-side oriented decal quads so it
    reads left-to-right on both sides of cab cars.)."""
    liv = LIVERIES[variant]
    cv = Canvas(Body.SIDE_UV, w, h, metal=0.90)
    U, V = cv.U, cv.V
    cab = kind == 'cab'
    cv.fill(STEEL, 0.32)
    cv.paint(((V > WIN[1]) & (V < EAVE)).astype(np.float32) * 0.45, (0.74, 0.755, 0.765), 0.26)
    grain = 0.5 + 0.5 * np.sin(V * 420.0) * np.sin(V * 157.0 + 1.1)
    cv.rough = cv.rough + 0.04 * (grain - 0.5)
    z_end = CAB_JOIN + 0.01 if cab else 9.90
    for y0, y1, col in liv['top']:
        cv.paint(cv.cover(np.maximum(np.maximum(y0 - V, V - y1), U - z_end)), col, 0.30, 0.04)
    for y0, y1, col in liv['waist']:
        cv.paint(cv.cover(np.maximum(np.maximum(y0 - V, V - y1), U - z_end)), col, 0.30, 0.04)
    # Passenger doors (bare satin stainless leaves; bands stop at doors!)
    for zd in DOORS:
        z0, z1 = zd - DOOR_W / 2, zd + DOOR_W / 2
        outer = np.maximum(np.maximum(z0 - 0.030 - U, U - z1 - 0.030), np.maximum(SILL - 0.02 - V, V - DOOR_TOP - 0.030))
        cv.paint(cv.cover(outer), DOOR_STEEL, 0.22, 0.92)
        for s in (-1, 1):
            zc = zd + s * DOOR_W / 4
            sd = _rr(U, V, zc - 0.19, zc + 0.19, 1.98, 2.84, 0.065)
            cv.paint(cv.cover(sd), RUBBER, 0.48, 0.0)
            T30._window_glass(cv, sd + 0.015, U, V, SIDE_GLASS)
        inside = np.maximum(np.maximum(z0 - U, U - z1), np.maximum(SILL - V, V - DOOR_TOP))
        for zl, wl in ((zd, 0.014), (z0 + 0.006, 0.010), (z1 - 0.006, 0.010)):
            cv.paint(cv.cover(np.maximum(np.abs(U - zl) - wl / 2, inside)), RUBBER, 0.55, 0.0)
    wins = [(zb - BAY_W / 2, zb + BAY_W / 2, 2) for zb in BAYS] + [(-END_WIN[1], -END_WIN[0], 1)]
    if not cab:
        wins.append((END_WIN[0], END_WIN[1], 1))
    for z0, z1, panes in wins:
        y0, y1 = WIN
        sd_open = _rr(U, V, z0, z1, y0, y1, 0.045)
        cv.paint(cv.cover(sd_open), DARK_FRAME, 0.36, 0.25)
        c = divider(z0, z1)
        pane = [(z0+.018, c-.024), (c+.024, z1-.018)] if panes == 2 else [(z0+.018, z1-.018)]
        for a, b in pane:
            sd = _rr(U, V, a, b, y0 + 0.018, y1 - 0.018, 0.036)
            T30._window_glass(cv, sd + 0.018, U, V, SIDE_GLASS)
            cv.paint(cv.cover(np.abs(sd + 0.018) - 0.004), RUBBER, 0.52, 0.0)
            if b-a > 1:
                bar = np.maximum(np.abs(V - 2.38) - 0.023, sd+.018)
                cv.paint(cv.cover(bar), DARK_FRAME, .35, .3)
    if cab:
        cz0, cz1, cy0, cy1 = CREW_DOOR
        sd = _rr(U, V, cz0, cz1, cy0, cy1, 0.030)
        cv.paint(cv.cover(sd-.050), DOOR_STEEL, .28, .84)
        cv.paint(cv.cover(np.abs(sd) - 0.005), (0.14, 0.14, 0.15), 0.55, 0.2)
        sdw = _rr(U, V, cz0 + 0.09, cz1 - 0.09, 1.96, 2.74, 0.038)
        cv.paint(cv.cover(sdw), RUBBER, 0.45, 0.0)
        T30._window_glass(cv, sdw + 0.014, U, V, SIDE_GLASS)
    cv.paint((np.clip((1.08 - V) / 0.10, 0, 1) ** 2 * 0.28).astype(np.float32), (0.36, 0.34, 0.32), 0.6)
    return cv


def _jr_decal_block(cv, zc, y0, hgt):
    """Extract the underlying stainless side patch and paint official-proportion JR mark on it (e231_body pattern)."""
    wid = 1.62 * hgt
    z0 = zc - wid / 2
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
    _paint_jr_mark(sub, sub.U, sub.V, z0, y0, hgt, (0.20, 0.21, 0.23), cv.px, rough=0.40, metal=0.10)
    du, dv = us[1] - us[0], vs[1] - vs[0]
    extent = (us[cols[0]] - du / 2, us[cols[-1]] + du / 2, vs[rows[0]] - dv / 2, vs[rows[-1]] + dv / 2)
    return sub.rgb, sub.rough, sub.metal, extent


def paint_face(body, variant='boso', w=2048, h=1440):
    liv = LIVERIES[variant]
    nose = body.nose
    cv = Canvas(Body.FACE_UV, w, h, metal=0.06)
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

    cv.fill(WHITE_FRP, 0.24)
    z_col = face_z(HW, 2.0) - R_SIDE
    on_side = np.abs(X) > HW - 0.005
    steel = (Z < z_col - 0.02) & on_side
    cv.paint(steel.astype(np.float32), STEEL, 0.32, 0.90)

    # ONE SINGLE CONTINUOUS GLOSSY BLACK MASK inside crisp white FRP outer perimeter!
    sd_mask = _rr(X, V, -1.16, 1.16, 1.23, 3.35, 0.14)
    cv.paint(cv.cover(sd_mask, aa), BLACK, 0.12, 0.05)
    cv.paint(cv.cover(np.abs(sd_mask) - 0.007, aa), (0.14, 0.15, 0.16), 0.38, 0.1)

    sd_win = _rr(X, V, -1.09, 1.09, 2.02, 3.00, 0.06)
    a_win = cv.cover(sd_win, aa)
    cv.paint(a_win, (0, 0, 0), 0.04, 0.0)
    cv.rgb = cv.rgb + T30._cab_interior(V) * a_win[..., None]
    visor = np.maximum(np.maximum(2.84 - V, V - 2.98), np.abs(X) - 1.07)
    cv.paint(cv.cover(visor, aa) * 0.42, (0.14, 0.22, 0.30), 0.06, 0.0)
    card = _rr(X, V, -1.02, -0.82, 2.78, 2.92, 0.010)
    cv.paint(cv.cover(card, aa), (0.86, 0.90, 0.94), 0.35, 0.0)
    for dx in (-0.97, -0.92, -0.87):
        mark = np.maximum(np.abs(X - dx) - 0.012, np.abs(V - 2.85) - 0.030)
        cv.paint(cv.cover(mark, aa), (0.12, 0.14, 0.18), 0.45, 0.0)

    # Line colour band INSIDE the black mask (y = 1.56..1.84, |x| <= 1.12)
    in_band = np.abs(X) - 1.12
    for y0, y1, col in liv['front']:
        cv.paint(cv.cover(np.maximum(np.maximum(y0 - V, V - y1), in_band), aa), col, 0.28, 0.04)
    # Official-proportion white JR mark on right side of the colour band
    _paint_jr_mark(cv, X, V, 0.78, 1.63, 0.140, (0.95, 0.96, 0.97), aa)

    # Recessed metallic-rimmed lamp pockets (x = ±(0.55..1.03), y = 1.27..1.47)
    for s in (-1, 1):
        ax0, ax1 = sorted((s * 0.55, s * 1.03))
        sd_pod = _rr(X, V, ax0, ax1, 1.27, 1.47, 0.025)
        cv.paint(cv.cover(sd_pod, aa), (0.04, 0.045, 0.055), 0.28, 0.25)
        cv.paint(cv.cover(np.abs(sd_pod) - 0.008, aa), (0.28, 0.30, 0.32), 0.32, 0.50)
    return cv


def _load(name):
    path = os.path.join(SIGNS, name)
    return bpy.data.images.load(path) if os.path.exists(path) else None


def add_materials(m, tex_dir, variant='boso'):
    os.makedirs(tex_dir, exist_ok=True)
    m.add('j9_steel', '#adb3b8', metallic=0.90, roughness=0.32)
    m.add('j9_jamb', '#a0a6ac', metallic=0.88, roughness=0.30)
    m.add('j9_roof', '#848682', metallic=0.45, roughness=0.64)
    m.add('j9_under', '#242426', roughness=0.85)
    m.add('j9_sill', '#a8acb0', metallic=0.9, roughness=0.38)
    m.add('j9_chrome', '#dcdee0', metallic=1.0, roughness=0.14)
    m.add('j9_black', '#0c0d0f', roughness=0.42)
    m.add('j9_rubber', '#161618', roughness=0.80)
    m.add('j9_bellows', '#2c2c2e', roughness=0.80)
    m.add('j9_head', '#ffdea0', metallic=0.35, roughness=0.14)
    m.add('j9_tail', '#46060a', roughness=0.18)
    m.add('j9_sidelamp', '#8f1f1b', roughness=0.25)
    m.add('j9_skirt_dark', '#464a50', metallic=0.35, roughness=0.52)
    m.add('j9_skirt_white', '#e4e6e4', metallic=0.05, roughness=0.42)
    m.mats['kb_frame'] = m.add('j9_frame', '#3a3a3c', metallic=0.3, roughness=0.5)
    m.mats['kb_bellows'] = m.mats['j9_bellows']

    # Build side atlas: [cab (512), middle (512), decal strip (128)] so side JR decals read left-to-right on BOTH sides!
    sides = {k: paint_side(k, variant) for k in ('cab', 'middle')}
    W, hs = sides['cab'].w, sides['cab'].h
    blocks = {
        'cab': _jr_decal_block(sides['cab'], 6.36, 2.38, .30),
    }
    sh = max(96, max(b[0].shape[0] for b in blocks.values()) + 8)
    H = 2 * hs + sh
    strip_rgb = np.zeros((sh, W, 3), np.float32)
    strip_rough = np.full((sh, W), 0.34, np.float32)
    strip_metal = np.full((sh, W), 0.90, np.float32)
    JR_DECAL.clear()
    c0 = 16
    for kind, (rgb, rough, metal, ext) in blocks.items():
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
    img, mr = cv.image('j9_side', os.path.join(tex_dir, 'side.png'))
    m.mats['j9_side'] = BD.textured_material('j9_side', img, mr)

    cv = paint_face(Body('cab'), variant)
    img, mr = cv.image('j9_face', os.path.join(tex_dir, 'face.png'))
    m.mats['j9_face'] = BD.textured_material('j9_face', img, mr)

    boxes = {}
    suf = '' if variant == 'boso' else '_' + variant
    pieces = [(k, _load(k + suf + '.png')) for k in ('led_type', 'led_dest', 'led_side')]
    if all(im is not None for _, im in pieces):
        im, b = BD._atlas('j9_led', pieces, os.path.join(tex_dir, 'led.png'))
        T30._emissive(m, 'j9_led', im)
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


def cab_fittings(part, boxes, variant='boso'):
    liv = LIVERIES[variant]
    if 'led_type' in boxes:
        _quad_on_face(part, 'j9_led', -1.00, -0.64, 3.08, 3.24, boxes['led_type'], 0.005)
    if 'led_dest' in boxes:
        _quad_on_face(part, 'j9_led', -0.42, 0.44, 3.06, 3.27, boxes['led_dest'], 0.005)
    for s in (-1, 1):
        hx0, hx1 = sorted((s * 0.60, s * 0.79))
        tx0, tx1 = sorted((s * 0.83, s * 0.99))
        _fan_on_face(part, 'j9_head', _rr_outline(hx0, hx1, 1.31, 1.43, 0.014), 0.010)
        _fan_on_face(part, 'j9_tail', _rr_outline(tx0, tx1, 1.31, 1.43, 0.014), 0.010)
    for px, tx in ((0.18, -0.52), (0.84, 0.14)):
        py, ty = 1.98, 2.16
        z0 = face_z(px, py)
        part.cylinder('j9_black', (px, py, z0 + 0.016), 0.018, 0.032, axis='z', segments=10)
        part.beam('j9_black', (px, py, z0 + 0.032), (tx, ty, face_z(tx, ty) + 0.028), 0.013, 0.012)

    # Sculpted strengthened V-skirt with trapezoid center coupler notch & angled outer bottom bevels
    sk_mat = liv['skirt_mat']
    xs = [-1.32, -1.08, -0.84, -0.66, -0.44, 0.0, 0.44, 0.66, 0.84, 1.08, 1.32]

    def z_sk(x):
        ax = abs(x)
        if ax <= 1.08:
            return 9.76 - 0.11 * (ax / 1.08)
        return 9.65 - 0.27 * ((ax - 1.08) / 0.24)

    def y_top(x):
        ax = abs(x)
        if ax <= 0.44:
            return 0.40
        if ax <= 0.66:
            return 0.40 + 0.32 * (ax - 0.44) / 0.22
        return 0.72

    def y_bot(x):
        ax = abs(x)
        if ax <= 0.84:
            return 0.20
        return 0.20 + 0.14 * (ax - 0.84) / 0.48

    thick = 0.022
    for xa, xb in zip(xs[:-1], xs[1:]):
        za, zb = z_sk(xa), z_sk(xb)
        ta, tb = y_top(xa), y_top(xb)
        ba, bb = y_bot(xa), y_bot(xb)
        part.face_uv([(xa, ba, za), (xb, bb, zb), (xb, tb, zb), (xa, ta, za)], sk_mat, [(0, 0)] * 4, smooth=False, out=(0, 0, 1))
        part.face_uv([(xb, bb, zb - thick), (xa, ba, za - thick), (xa, ta, za - thick), (xb, tb, zb - thick)], sk_mat, [(0, 0)] * 4, smooth=False, out=(0, 0, -1))
        part.face_uv([(xa, ta, za), (xb, tb, zb), (xb, tb, zb - thick), (xa, ta, za - thick)], sk_mat, [(0, 0)] * 4, smooth=False, out=(0, 1, 0))
        part.face_uv([(xb, bb, zb), (xa, ba, za), (xa, ba, za - thick), (xb, bb, zb - thick)], sk_mat, [(0, 0)] * 4, smooth=False, out=(0, -1, 0))
    for s in (-1, 1):
        part.box(sk_mat, *sorted((s * 1.30, s * 1.34)), 0.34, 0.72, 9.18, z_sk(1.32))


def side_fittings(part, boxes, kind):
    cab = kind == 'cab'
    # Properly oriented per-side JR decal quads (3 mm off body; on +x side u runs reversed so 'JR' reads left-to-right on BOTH sides!)
    if kind in JR_DECAL:
        (u0, u1, v0, v1), (z0, z1, y0, y1) = JR_DECAL[kind]
        for side in (-1, 1):
            x = side * (HW + 0.003)
            pts = [(x, y0, z0), (x, y0, z1), (x, y1, z1), (x, y1, z0)]
            ua, ub = (u0, u1) if side < 0 else (u1, u0)
            uvs = [(ua, v0), (ub, v0), (ub, v1), (ua, v1)]
            part.face_uv(pts, 'j9_side', uvs, smooth=False, out=(side, 0, 0))
    for side in (-1, 1):
        x = side * HW
        zc, yc, w, h = SIDE_SIGN
        if 'led_side' in boxes:
            u0, v0, u1, v1 = boxes['led_side']
            part.box('j9_black', *sorted((x - side * 0.004, x + side * 0.010)), yc - h / 2 - 0.018, yc + h / 2 + 0.018,
                     zc - w / 2 - 0.022, zc + w / 2 + 0.022, bevel=0.005, segments=1)
            xs = x + side * 0.0115
            for i in range(4):
                za, zb = zc - w / 2 + w * i / 4, zc - w / 2 + w * (i + 1) / 4
                pts = [(xs, yc - h / 2, za), (xs, yc - h / 2, zb), (xs, yc + h / 2, zb), (xs, yc + h / 2, za)]
                uvs = [(u0 + (u1 - u0) * ((1 - (p[2] - (zc - w / 2)) / w) if side > 0 else ((p[2] - (zc - w / 2)) / w)),
                        v0 + (v1 - v0) * (p[1] - (yc - h / 2)) / h) for p in pts]
                part.face_uv(pts, 'j9_led', uvs, out=(side, 0, 0))
        lz, ly, lr = SIDE_LAMP
        lz *= -side
        part.box('j9_steel', *sorted((x, x + side * 0.012)), ly - lr - 0.010, ly + lr + 0.010, lz - lr - 0.010, lz + lr + 0.010, bevel=0.005, segments=1)
        part.cylinder('j9_sidelamp', (x + side * 0.017, ly, lz), lr, 0.012, axis='x', segments=14)
    if cab:
        cz0, cz1, cy0, cy1 = CREW_DOOR
        for side in (-1, 1):
            x = side * HW
            for z in (cz0-.058, cz1+.046):
                part.cylinder('j9_chrome', (x+side*.039, 1.91, z), .011, 1.25, axis='y', segments=10)
                for y in (1.285, 2.535):
                    part.box('j9_sill', *sorted((x, x+side*.051)), y-.02, y+.02, z-.016, z+.016)
            part.cylinder('j9_chrome', (x+side*.04, 1.825, cz0+.077), .022, .060, axis='x', segments=10)
            part.cylinder('j9_chrome', (x+side*.07, 1.825, cz0+.13), .012, .14, axis='z', segments=10)
            part.box('j9_sill', *sorted((x - side * 0.09, x + side * 0.025)), 0.70, 0.74, cz0 + 0.06, cz1 - 0.06, bevel=0.005, segments=1)

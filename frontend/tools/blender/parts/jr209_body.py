"""
Body shell of the JR East 209 series (JR東日本 209系: 0番台 京浜東北線 / 500番台 中央・総武緩行線 / 2100番台 房総色).

Photo-matched against real Wikimedia Commons photographs of 209-0 (Akihabara / URA52 / Keihin-Tohoku),
209-500 (Mitsu501), and 209-2100 (C602 / C407 Oami):
- 209-0 & 209-2100: straight 2,800 mm brushed stainless body, crisp white FRP outer U/O-frame enclosing ONE
  continuous glossy black front mask (y 1.24..3.42) containing the header LEDs, tinted windscreen with set card,
  line-colour band with white JR emblem on right, and twin recessed rounded lamp pods (warm halogen headlamp
  inboard, red taillamp outboard); parallel diagonal wipers; dark charcoal recessed window frames; dark bar skirt
  on 209-0 and white strengthened V-skirt on 209-2100.
- 209-500 (sobu): white FRP front with separate recessed upper windscreen mask, full-width canary yellow band
  across the white FRP with white JR emblem, recessed lower black lamp bar, and white strengthened V-skirt.
Material prefix `j9_`.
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

UVPart = BD.UVPart
Canvas = T30.Canvas
_rr = T30._rr
_rr_outline = T30._rr_outline
_wall_out = T30._wall_out

HW = 1.400              # 2,800 mm straight lightweight stainless body
BOTTOM = 1.00
EAVE = 3.26
SHOULDER = 0.34
ROOF = 3.655
SILL = 1.14
DOOR_TOP = 2.98
DOOR_W = 1.30
DOOR_DEPTH = 0.028
DOORS = (-7.20, -2.40, 2.40, 7.20)
WIN = (1.92, 2.86)
WIN_DEPTH = 0.022
BAYS = (-4.80, 0.0, 4.80)
BAY_W = 2.08
END_WIN = (8.52, 9.12)
TOP_BAND = (3.04, 3.20)
WAIST_BAND = (1.48, 1.80)
GUTTER = 0.012
END = 9.75
END_R = 0.05
FACE_Z = 9.82
CAB_JOIN = 9.34
CAB_BULGE = 0.035
R_SIDE, R_TOP = 0.14, 0.24
CREW_DOOR = (8.58, 9.18, 1.08, 2.94)
SIDE_SIGN = (0.25, 3.12, 0.64, 0.14)
SIDE_LAMP = (-3.60, 3.12, 0.032)

# Photo-matched colours (sRGB floats)
STEEL = (0.62, 0.635, 0.645)             # realistic brushed stainless steel (darker metallic than chalky grey)
DOOR_STEEL = (0.72, 0.73, 0.74)          # brighter satin stainless door leaves
WHITE_FRP = (0.93, 0.94, 0.94)           # clean bright white FRP cab surround
BLACK = (0.025, 0.027, 0.032)            # deep glossy black front mask
SIDE_GLASS = (0.075, 0.092, 0.100)       # dark tinted side glass
RUBBER = (0.038, 0.040, 0.044)
DARK_FRAME = (0.12, 0.13, 0.14)          # dark charcoal window frames (matching 209 photos)

SKY_BLUE = (0.00, 0.655, 0.875)          # 京浜東北線 スカイブルー (青24号)
YELLOW = (0.98, 0.815, 0.02)             # 中央・総武緩行線 / 房総黄 (黄1号)
BOSO_BLUE = (0.14, 0.365, 0.745)         # 房総色 マリンブルー

LIVERIES = {
    'keihin': dict(top=SKY_BLUE, waist1=SKY_BLUE, waist2=None, front=SKY_BLUE, front2=None, mask='onepiece', skirt='bar', setcard='22'),
    'sobu':   dict(top=YELLOW,   waist1=YELLOW,   waist2=None, front=YELLOW,   front2=None, mask='500',      skirt='white_v', setcard='501'),
    'boso':   dict(top=YELLOW,   waist1=YELLOW,   waist2=BOSO_BLUE, front=YELLOW, front2=BOSO_BLUE, mask='onepiece', skirt='white_v', setcard='C602'),
}

SIGNS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'textures', 'jr209')


def _draw_jr_logo(cv, X, Y, x0, y0, h, col, aa):
    """Draw a clean vector JR East monogram inside [x0..x0+1.55*h, y0..y0+h] using pure math SDFs (no photo pixels)."""
    w = h * 0.16
    # J: vertical right stem + bottom rounded hook + top serif
    jx = x0 + h * 0.56
    # J vertical stem
    d_j1 = np.maximum(np.abs(X - jx) - w * 0.52, np.maximum(y0 + h * 0.28 - Y, Y - (y0 + h)))
    # J lower hook curve (semi-circle bottom from x0+0.08h to jx)
    cx, cy, r_mid = x0 + h * 0.30, y0 + h * 0.30, h * 0.26
    ang = np.arctan2(Y - cy, X - cx)
    d_arc = np.abs(np.hypot(X - cx, Y - cy) - r_mid) - w * 0.52
    d_j2 = np.where(Y <= cy + 0.01 * h, d_arc, 1.0)
    # J hook left tip vertical nub
    d_j3 = np.maximum(np.abs(X - (x0 + h * 0.04)) - w * 0.52, np.maximum(y0 + h * 0.28 - Y, Y - (y0 + h * 0.42)))
    d_j = np.minimum(d_j1, np.minimum(d_j2, d_j3))
    # R: left vertical stem + upper loop + diagonal leg
    rx = x0 + h * 0.84
    d_r1 = np.maximum(np.abs(X - rx) - w * 0.52, np.maximum(y0 - Y, Y - (y0 + h)))
    d_rtop = np.maximum(np.abs(Y - (y0 + h - w * 0.52)) - w * 0.52, np.maximum(rx - X, X - (rx + h * 0.44)))
    d_rmid = np.maximum(np.abs(Y - (y0 + h * 0.48)) - w * 0.50, np.maximum(rx - X, X - (rx + h * 0.44)))
    # R right bowl arc
    rcx, rcy, rr = rx + h * 0.42, y0 + h * 0.74, h * 0.22
    d_rbowl = np.where(X >= rcx - 0.02 * h, np.abs(np.hypot(X - rcx, Y - rcy) - rr) - w * 0.52, 1.0)
    # R diagonal leg from (rx + 0.26h, y0 + 0.48h) to (rx + 0.64h, y0)
    px0, py0, px1, py1 = rx + h * 0.28, y0 + h * 0.48, rx + h * 0.64, y0
    vx, vy = px1 - px0, py1 - py0
    t = np.clip(((X - px0) * vx + (Y - py0) * vy) / (vx * vx + vy * vy), 0.0, 1.0)
    d_rleg = np.hypot(X - (px0 + t * vx), Y - (py0 + t * vy)) - w * 0.55
    d_r = np.minimum(np.minimum(d_r1, d_rtop), np.minimum(d_rmid, np.minimum(d_rbowl, d_rleg)))
    cv.paint(cv.cover(np.minimum(d_j, d_r), aa), col, 0.28, 0.05)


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
    # Crisp upright 209-series FRP front mask (very slight aerodynamic crown + top rake)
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
        return ((z - u0) / (u1 - u0), ((y - v0) / (v1 - v0) + (0.0 if self.cab else 1.0)) / 2)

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


def paint_side(kind, variant='keihin', w=4096, h=512):
    liv = LIVERIES[variant]
    cv = Canvas(Body.SIDE_UV, w, h, metal=1.0)
    U, V = cv.U, cv.V
    cab = kind == 'cab'
    cv.fill(STEEL, 0.34)
    # Two-tone brushed stainless finish: slightly brighter upper window belt & subtle horizontal brushing
    cv.paint(((V > WIN[1]) & (V < EAVE)).astype(np.float32) * 0.45, (0.68, 0.70, 0.71), 0.28)
    grain = 0.5 + 0.5 * np.sin(V * 420.0) * np.sin(V * 157.0 + 1.1)
    cv.rough = cv.rough + 0.04 * (grain - 0.5)
    z_end = CAB_JOIN + 0.01 if cab else 9.90
    # Upper band (blue+yellow split for Boso 2100, single solid band for Keihin/Sobu)
    if liv['waist2'] is not None:
        cv.paint(cv.cover(np.maximum(np.maximum(3.12 - V, V - 3.21), U - z_end)), liv['waist2'], 0.34, 0.05)
        cv.paint(cv.cover(np.maximum(np.maximum(3.04 - V, V - 3.12), U - z_end)), liv['waist1'], 0.34, 0.05)
    else:
        cv.paint(cv.cover(np.maximum(np.maximum(TOP_BAND[0] - V, V - TOP_BAND[1]), U - z_end)), liv['top'], 0.34, 0.05)
    # Waist band (yellow over marine blue on Boso 2100 matching 07.jpg; single band on Keihin/Sobu)
    if liv['waist2'] is not None:
        cv.paint(cv.cover(np.maximum(np.maximum(1.62 - V, V - 1.82), U - z_end)), liv['waist1'], 0.34, 0.05)
        cv.paint(cv.cover(np.maximum(np.maximum(1.48 - V, V - 1.62), U - z_end)), liv['waist2'], 0.34, 0.05)
    else:
        cv.paint(cv.cover(np.maximum(np.maximum(WAIST_BAND[0] - V, V - WAIST_BAND[1]), U - z_end)), liv['waist1'], 0.34, 0.05)
    # Side dark JR mark near leading door (matching 07.jpg)
    _draw_jr_logo(cv, U, V, 5.95 if cab else -6.30, 2.15, 0.32, (0.14, 0.14, 0.16), cv.px)
    # Passenger doors (bare satin stainless leaves; bands stop at doors!)
    for zd in DOORS:
        z0, z1 = zd - DOOR_W / 2, zd + DOOR_W / 2
        outer = np.maximum(np.maximum(z0 - 0.030 - U, U - z1 - 0.030), np.maximum(SILL - 0.02 - V, V - DOOR_TOP - 0.030))
        cv.paint(cv.cover(outer), DOOR_STEEL, 0.22, 1.0)
        for s in (-1, 1):
            zc = zd + s * DOOR_W / 4
            sd = _rr(U, V, zc - 0.19, zc + 0.19, 1.98, 2.84, 0.042)
            cv.paint(cv.cover(sd), RUBBER, 0.48, 0.0)
            T30._window_glass(cv, sd + 0.015, U, V, SIDE_GLASS)
        inside = np.maximum(np.maximum(z0 - U, U - z1), np.maximum(SILL - V, V - DOOR_TOP))
        for zl, wl in ((zd, 0.014), (z0 + 0.006, 0.010), (z1 - 0.006, 0.010)):
            cv.paint(cv.cover(np.maximum(np.abs(U - zl) - wl / 2, inside)), RUBBER, 0.55, 0.0)
    # Passenger windows: dark charcoal frames (matching 04.jpg, 07.jpg, 08.jpg)
    wins = [(zb - BAY_W / 2, zb + BAY_W / 2, 2) for zb in BAYS] + [(-END_WIN[1], -END_WIN[0], 1)]
    if not cab:
        wins.append((END_WIN[0], END_WIN[1], 1))
    for z0, z1, panes in wins:
        y0, y1 = WIN
        sd_open = _rr(U, V, z0, z1, y0, y1, 0.045)
        cv.paint(cv.cover(sd_open), DARK_FRAME, 0.36, 0.25)
        pane = [(z0 + 0.018, (z0 + z1) / 2 - 0.024), ((z0 + z1) / 2 + 0.024, z1 - 0.018)] if panes == 2 else [(z0 + 0.018, z1 - 0.018)]
        for a, b in pane:
            sd = _rr(U, V, a, b, y0 + 0.018, y1 - 0.018, 0.036)
            T30._window_glass(cv, sd + 0.018, U, V, SIDE_GLASS)
            cv.paint(cv.cover(np.abs(sd + 0.018) - 0.004), RUBBER, 0.52, 0.0)
            # Subtle horizontal drop-window rail bar on 209-500 / 2100
            if variant in ('sobu', 'boso'):
                bar = np.maximum(np.abs(V - 2.58) - 0.012, sd + 0.018)
                cv.paint(cv.cover(bar), DARK_FRAME, 0.35, 0.3)
    if cab:
        cz0, cz1, cy0, cy1 = CREW_DOOR
        sd = _rr(U, V, cz0, cz1, cy0, cy1, 0.030)
        cv.paint(cv.cover(np.abs(sd) - 0.005), (0.14, 0.14, 0.15), 0.55, 0.2)
        sdw = _rr(U, V, cz0 + 0.09, cz1 - 0.09, 1.96, 2.74, 0.038)
        cv.paint(cv.cover(sdw), RUBBER, 0.45, 0.0)
        T30._window_glass(cv, sdw + 0.014, U, V, SIDE_GLASS)
    cv.paint((np.clip((1.08 - V) / 0.10, 0, 1) ** 2 * 0.32).astype(np.float32), (0.36, 0.34, 0.32), 0.6)
    return cv


def paint_face(body, variant='keihin', w=2048, h=1440):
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

    # Pure clean white FRP outer cab surround (matches 01.jpg, 03.jpg, 04.jpg, 06.jpg, 07.jpg)
    cv.fill(WHITE_FRP, 0.24)
    # Brushed stainless side behind the FRP mask seam
    z_col = face_z(HW, 2.0) - R_SIDE
    on_side = np.abs(X) > HW - 0.005
    steel = (Z < z_col - 0.02) & on_side
    cv.paint(steel.astype(np.float32), STEEL, 0.34, 1.0)

    if liv['mask'] == 'onepiece':
        # Iconic 209-0 & 209-2100: ONE SINGLE CONTINUOUS GLOSSY BLACK MASK from y=1.23 to y=3.35!
        # Keep top safely inside the rounded roof shoulder (|x|<=1.15, y<=3.35) so the white FRP brow wraps cleanly!
        sd_mask = _rr(X, V, -1.16, 1.16, 1.23, 3.35, 0.14)
        cv.paint(cv.cover(sd_mask, aa), BLACK, 0.12, 0.05)
        # Subtle inner recessed bezel edge
        cv.paint(cv.cover(np.abs(sd_mask) - 0.007, aa), (0.14, 0.15, 0.16), 0.38, 0.1)
        # Panoramic windscreen inside upper black mask
        sd_win = _rr(X, V, -1.09, 1.09, 2.02, 3.00, 0.06)
        a_win = cv.cover(sd_win, aa)
        cv.paint(a_win, (0, 0, 0), 0.04, 0.0)
        cv.rgb = cv.rgb + T30._cab_interior(V) * a_win[..., None]
        # Horizontal sun-visor tinted band across top of windscreen (very visible in 01.jpg, 03.jpg, 07.jpg!)
        visor = np.maximum(np.maximum(2.84 - V, V - 2.98), np.abs(X) - 1.07)
        cv.paint(cv.cover(visor, aa) * 0.42, (0.14, 0.22, 0.30), 0.06, 0.0)
        # Set-number card inside top-left glass corner with subtle dark set markings (matching 01.jpg '22' & 07.jpg 'C602')
        card = _rr(X, V, -1.02, -0.82, 2.78, 2.92, 0.010)
        cv.paint(cv.cover(card, aa), (0.86, 0.90, 0.94), 0.35, 0.0)
        # Crisp dark band inside set card representing printed formation digits
        for dx in (-0.97, -0.92, -0.87):
            mark = np.maximum(np.abs(X - dx) - 0.012, np.abs(V - 2.85) - 0.030)
            cv.paint(cv.cover(mark, aa), (0.12, 0.14, 0.18), 0.45, 0.0)
        # Colour band INSIDE the black mask (y = 1.56..1.84, |x| <= 1.12)
        in_band = np.abs(X) - 1.12
        if liv['front2'] is not None:
            cv.paint(cv.cover(np.maximum(np.maximum(1.70 - V, V - 1.84), in_band), aa), liv['front'], 0.28, 0.05)
            cv.paint(cv.cover(np.maximum(np.maximum(1.56 - V, V - 1.70), in_band), aa), liv['front2'], 0.28, 0.05)
        else:
            cv.paint(cv.cover(np.maximum(np.maximum(1.56 - V, V - 1.84), in_band), aa), liv['front'], 0.28, 0.05)
        _draw_jr_logo(cv, X, V, 0.76, 1.63, 0.142, (0.95, 0.96, 0.97), aa)
    else:
        # 209-500 (Chuo-Sobu, 06.jpg): upper black mask + full-width canary yellow band across white FRP + separate lower lamp bar
        sd_mask = _rr(X, V, -1.16, 1.16, 1.98, 3.35, 0.14)
        cv.paint(cv.cover(sd_mask, aa), BLACK, 0.12, 0.05)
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
        # Full-width yellow band right across the white FRP (wraps to side corners!)
        cv.paint(cv.cover(np.maximum(1.58 - V, V - 1.84), aa), liv['front'], 0.28, 0.05)
        _draw_jr_logo(cv, X, V, 0.78, 1.64, 0.142, (0.97, 0.97, 0.98), aa)
        # Separate recessed lower black lamp bar (y = 1.25..1.49)
        sd_lbar = _rr(X, V, -1.14, 1.14, 1.25, 1.49, 0.05)
        cv.paint(cv.cover(sd_lbar, aa), BLACK, 0.18, 0.05)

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


def add_materials(m, tex_dir, variant='keihin'):
    os.makedirs(tex_dir, exist_ok=True)
    m.add('j9_steel', '#9ea4aa', metallic=1.0, roughness=0.34)
    m.add('j9_jamb', '#949aa0', metallic=1.0, roughness=0.30)
    m.add('j9_roof', '#848682', metallic=0.45, roughness=0.64)
    m.add('j9_under', '#242426', roughness=0.85)
    m.add('j9_sill', '#a4a8ac', metallic=0.9, roughness=0.38)
    m.add('j9_chrome', '#dcdee0', metallic=1.0, roughness=0.14)
    m.add('j9_black', '#0c0d0f', roughness=0.42)
    m.add('j9_rubber', '#161618', roughness=0.80)
    m.add('j9_bellows', '#2c2c2e', roughness=0.80)
    m.add('j9_head', '#ffdea0', metallic=0.35, roughness=0.14)      # warm halogen 209 headlamps (01.jpg / 07.jpg)
    m.add('j9_tail', '#46060a', roughness=0.18)
    m.add('j9_sidelamp', '#8f1f1b', roughness=0.25)
    m.add('j9_skirt_dark', '#3a3d42', metallic=0.35, roughness=0.58)
    m.add('j9_skirt_white', '#e4e6e4', metallic=0.05, roughness=0.42)
    m.mats['kb_frame'] = m.add('j9_frame', '#3a3a3c', metallic=0.3, roughness=0.5)
    m.mats['kb_bellows'] = m.mats['j9_bellows']
    halves = [paint_side(kind, variant) for kind in ('cab', 'middle')]
    cv = Canvas(Body.SIDE_UV, halves[0].w, 2 * halves[0].h)
    cv.rgb = np.concatenate([c.rgb for c in halves], axis=0)
    cv.rough = np.concatenate([c.rough for c in halves], axis=0)
    cv.metal = np.concatenate([c.metal for c in halves], axis=0)
    img, mr = cv.image('j9_side', os.path.join(tex_dir, 'side.png'))
    m.mats['j9_side'] = BD.textured_material('j9_side', img, mr)
    cv = paint_face(Body('cab'), variant)
    img, mr = cv.image('j9_face', os.path.join(tex_dir, 'face.png'))
    m.mats['j9_face'] = BD.textured_material('j9_face', img, mr)
    boxes = {}
    suf = '' if variant == 'keihin' else '_' + variant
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


def cab_fittings(part, boxes, variant='keihin'):
    liv = LIVERIES[variant]
    # Header displays: run number on left (-1.00..-0.64), destination/line in center (-0.42..+0.44)
    if 'led_type' in boxes:
        _quad_on_face(part, 'j9_led', -1.00, -0.64, 3.08, 3.24, boxes['led_type'], 0.005)
    if 'led_dest' in boxes:
        _quad_on_face(part, 'j9_led', -0.42, 0.44, 3.06, 3.27, boxes['led_dest'], 0.005)
    # Twin lamp units: warm halogen HEADLAMP INBOARD (0.60..0.79), dark-red TAILLAMP OUTBOARD (0.83..0.99)
    for s in (-1, 1):
        hx0, hx1 = sorted((s * 0.60, s * 0.79))
        tx0, tx1 = sorted((s * 0.83, s * 0.99))
        _fan_on_face(part, 'j9_head', _rr_outline(hx0, hx1, 1.31, 1.43, 0.014), 0.010)
        _fan_on_face(part, 'j9_tail', _rr_outline(tx0, tx1, 1.31, 1.43, 0.014), 0.010)
    # Parallel horizontal-parked twin wipers (matching 01.jpg, 06.jpg, 07.jpg!)
    for px, tx in ((0.18, -0.52), (0.84, 0.14)):
        py, ty = 1.98, 2.16
        z0 = face_z(px, py)
        part.cylinder('j9_black', (px, py, z0 + 0.016), 0.018, 0.032, axis='z', segments=10)
        part.beam('j9_black', (px, py, z0 + 0.032), (tx, ty, face_z(tx, ty) + 0.028), 0.013, 0.012)
    # Authentic skirt per sub-series!
    if liv['skirt'] == 'bar':
        # 209-0 Keihin-Tohoku: slim dark-grey lower bar skirt tucked cleanly under FRP on 4 struts (01.jpg / 08.jpg)
        part.box('j9_skirt_dark', -1.20, 1.20, 0.24, 0.34, 9.58, 9.67, bevel=0.008, segments=1)
        for sx in (-1.16, -0.54, 0.54, 1.16):
            part.box('j9_skirt_dark', sx - 0.030, sx + 0.030, 0.32, 0.98, 9.57, 9.64)
        for s in (-1, 1):
            part.box('j9_skirt_dark', *sorted((s * 1.18, s * 1.26)), 0.24, 0.34, 9.20, 9.64)
    else:
        # 209-500 Sobu & 209-2100 Boso: sculpted WHITE strengthened V-skirt with trapezoid center coupler notch
        # AND angled bottom-outer bevels (matching 06.jpg & 07.jpg directly!)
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
            # Front, back, top, bottom faces of thick sculpted skirt plate
            part.face_uv([(xa, ba, za), (xb, bb, zb), (xb, tb, zb), (xa, ta, za)],
                         'j9_skirt_white', [(0, 0)] * 4, smooth=False, out=(0, 0, 1))
            part.face_uv([(xb, bb, zb - thick), (xa, ba, za - thick), (xa, ta, za - thick), (xb, tb, zb - thick)],
                         'j9_skirt_white', [(0, 0)] * 4, smooth=False, out=(0, 0, -1))
            part.face_uv([(xa, ta, za), (xb, tb, zb), (xb, tb, zb - thick), (xa, ta, za - thick)],
                         'j9_skirt_white', [(0, 0)] * 4, smooth=False, out=(0, 1, 0))
            part.face_uv([(xb, bb, zb), (xa, ba, za), (xa, ba, za - thick), (xb, bb, zb - thick)],
                         'j9_skirt_white', [(0, 0)] * 4, smooth=False, out=(0, -1, 0))
        # Side end caps at x = ±1.32
        for s in (-1, 1):
            ze = z_sk(1.32)
            part.box('j9_skirt_white', *sorted((s * 1.30, s * 1.34)), 0.34, 0.72, 9.18, ze)


def side_fittings(part, boxes, kind):
    cab = kind == 'cab'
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
        for zd in DOORS:
            part.box('j9_sill', *sorted((x - side * 0.025, x + side * 0.010)), BOTTOM - 0.02, SILL + 0.003, zd - DOOR_W / 2 - 0.025, zd + DOOR_W / 2 + 0.025)
    if cab:
        cz0, cz1, cy0, cy1 = CREW_DOOR
        for side in (-1, 1):
            x = side * HW
            part.cylinder('j9_chrome', (x + side * 0.042, 1.90, cz0 - 0.07), 0.011, 1.25, axis='y', segments=10)
            part.box('j9_sill', *sorted((x - side * 0.09, x + side * 0.025)), 0.70, 0.74, cz0 + 0.06, cz1 - 0.06, bevel=0.005, segments=1)

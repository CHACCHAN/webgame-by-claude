"""
Body shell of the JR East 209 series (JR東日本 209系: 0番台 京浜東北線 / 500番台 総武線 / 2100番台 房総色):
Classic JR East lightweight stainless-steel commuter body (20 m, straight 2,800 mm sides — distinct from the wide
tapered E231), iconic white FRP cab front with recessed rectangular black windscreen surround, horizontal black
lamp/band strip across the nose, twin rectangular head+tail lamp pods, and classic 3-colour LEDs. Prefix `j9_`.
"""
import json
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

HW = 1.400              # 2,800 mm straight lightweight stainless body (classic 209-0)
BOTTOM = 1.00
EAVE = 3.26
SHOULDER = 0.34
ROOF = 3.655
SILL = 1.15
DOOR_TOP = 3.00
DOOR_W = 1.30
DOOR_DEPTH = 0.030
DOORS = (-7.20, -2.40, 2.40, 7.20)
WIN = (1.92, 2.86)
WIN_DEPTH = 0.022
BAYS = (-4.80, 0.0, 4.80)
BAY_W = 2.08
END_WIN = (8.52, 9.12)
TOP_BAND = (3.04, 3.22)
WAIST_BAND = (1.50, 1.82)
GUTTER = 0.012
END = 9.75
END_R = 0.05
FACE_Z = 9.81
CAB_JOIN = 9.34
CAB_BULGE = 0.045
R_SIDE, R_TOP = 0.16, 0.28
CREW_DOOR = (8.58, 9.18, 1.08, 2.94)
SIDE_SIGN = (0.25, 3.13, 0.62, 0.14)
SIDE_LAMP = (-3.60, 3.13, 0.035)

# Colours (sRGB floats)
STEEL = (0.72, 0.725, 0.73)
WHITE_FRP = (0.91, 0.915, 0.90)          # Iconic 209-series white FRP cab face!
BLACK = (0.032, 0.033, 0.038)
SIDE_GLASS = (0.10, 0.118, 0.124)
RUBBER = (0.048, 0.048, 0.052)
SASH = (0.64, 0.65, 0.66)

SKY_BLUE = (0.00, 0.698, 0.898)          # 京浜東北線 スカイブルー #00b2e5
YELLOW = (1.00, 0.831, 0.00)             # 中央・総武緩行線 黄1号 #ffd400
BOSO_BLUE = (0.00, 0.404, 0.753)         # 房総色 マリンブルー #0067c0

LIVERIES = {
    'keihin': dict(top=SKY_BLUE, waist1=SKY_BLUE, waist2=None, front=SKY_BLUE, front2=None),
    'sobu':   dict(top=YELLOW,   waist1=YELLOW,   waist2=None, front=YELLOW,   front2=None),
    'boso':   dict(top=YELLOW,   waist1=YELLOW,   waist2=BOSO_BLUE, front=YELLOW, front2=BOSO_BLUE),
}

SIGNS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'textures', 'jr209')


def _roof_geometry():
    r = SHOULDER
    a = HW - r
    b = EAVE - ROOF
    rr = (r * r - a * a - b * b) / (2 * b + 2 * r)
    theta = math.atan2(EAVE - (ROOF - rr), a)
    return rr, theta


def half_profile(amp=1.0):
    pts = []
    for x, y in ((HW - 0.025, BOTTOM), (HW - 0.010, 1.02), (HW, 1.07)):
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
    # Classic 209-series crisp upright FRP mask with slight upper rake
    rake = 0.055 * max(0.0, y - 1.90) / 1.75
    return FACE_Z - CAB_BULGE * (x / HW) ** 2 - rake


def corner_radius(y):
    return R_SIDE + (R_TOP - R_SIDE) * K.smoothstep(3.00, 3.45, y)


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
    FACE_UV = (-2.05, 2.05, 0.95, 3.72)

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
    cv.fill(STEEL, 0.32)
    # Matte stainless panels + brushed roll grain
    cv.paint(((V > WIN[1]) & (V < EAVE)).astype(np.float32) * 0.45, (0.76, 0.77, 0.78), 0.28)
    grain = 0.5 + 0.5 * np.sin(V * 390.0) * np.sin(V * 143.0 + 1.1)
    cv.rough = cv.rough + 0.04 * (grain - 0.5)
    z_end = CAB_JOIN + 0.01 if cab else 9.90
    # Upper band under gutter
    cv.paint(cv.cover(np.maximum(np.maximum(TOP_BAND[0] - V, V - TOP_BAND[1]), U - z_end)), liv['top'], 0.36, 0.05)
    # Waist band (single colour for Keihin-Tohoku / Sobu; two-tone yellow + blue for Boso 2100!)
    if liv['waist2'] is not None:
        cv.paint(cv.cover(np.maximum(np.maximum(1.66 - V, V - 1.84), U - z_end)), liv['waist1'], 0.36, 0.05)
        cv.paint(cv.cover(np.maximum(np.maximum(1.48 - V, V - 1.66), U - z_end)), liv['waist2'], 0.36, 0.05)
    else:
        cv.paint(cv.cover(np.maximum(np.maximum(WAIST_BAND[0] - V, V - WAIST_BAND[1]), U - z_end)), liv['waist1'], 0.36, 0.05)
    # Doors (bare stainless leaves — bands stop at passenger doors on 209 series!)
    for zd in DOORS:
        z0, z1 = zd - DOOR_W / 2, zd + DOOR_W / 2
        outer = np.maximum(np.maximum(z0 - 0.035 - U, U - z1 - 0.035), np.maximum(SILL - 0.02 - V, V - DOOR_TOP - 0.035))
        cv.paint(cv.cover(outer), (0.80, 0.81, 0.82), 0.20, 1.0)
        for s in (-1, 1):
            zc = zd + s * DOOR_W / 4
            sd = _rr(U, V, zc - 0.19, zc + 0.19, 1.98, 2.84, 0.045)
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
        sd_open = _rr(U, V, z0, z1, y0, y1, 0.05)
        cv.paint(cv.cover(sd_open), SASH, 0.32, 0.9)
        pane = [(z0 + 0.014, (z0 + z1) / 2 - 0.020), ((z0 + z1) / 2 + 0.020, z1 - 0.014)] if panes == 2 else [(z0 + 0.014, z1 - 0.014)]
        for a, b in pane:
            sd = _rr(U, V, a, b, y0 + 0.014, y1 - 0.014, 0.040)
            T30._window_glass(cv, sd + 0.024, U, V, SIDE_GLASS)
            cv.paint(cv.cover(np.abs(sd + 0.024) - 0.003), RUBBER, 0.55, 0.0)
    if cab:
        cz0, cz1, cy0, cy1 = CREW_DOOR
        sd = _rr(U, V, cz0, cz1, cy0, cy1, 0.035)
        cv.paint(cv.cover(np.abs(sd) - 0.004), (0.16, 0.16, 0.17), 0.55, 0.2)
        sdw = _rr(U, V, cz0 + 0.08, cz1 - 0.08, 1.96, 2.74, 0.04)
        cv.paint(cv.cover(sdw), RUBBER, 0.45, 0.0)
        T30._window_glass(cv, sdw + 0.014, U, V, SIDE_GLASS)
    cv.paint((np.clip((1.08 - V) / 0.10, 0, 1) ** 2 * 0.30).astype(np.float32), (0.42, 0.40, 0.38), 0.6)
    return cv


def paint_face(body, variant='keihin', w=2048, h=1440):
    liv = LIVERIES[variant]
    nose = body.nose
    cv = Canvas(Body.FACE_UV, w, h, metal=0.08)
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
    # Iconic 209-series white FRP cab face!
    cv.fill(WHITE_FRP, 0.28)
    # Stainless side behind cab-mask seam
    z_col = face_z(HW, 2.0) - R_SIDE
    on_side = np.abs(X) > HW - 0.005
    steel = (Z < z_col - 0.02) & on_side
    cv.paint(steel.astype(np.float32), STEEL, 0.32, 1.0)
    # Classic 209-series recessed black window & LED display mask
    sd_mask = _rr(X, V, -1.26, 1.26, 1.92, 3.38, 0.14)
    cv.paint(cv.cover(sd_mask, aa), BLACK, 0.16, 0.05)
    # Windscreen glass inside the mask (below LED header)
    sd_win = _rr(X, V, -1.16, 1.16, 2.00, 3.04, 0.08)
    a_win = cv.cover(sd_win, aa)
    cv.paint(a_win, (0, 0, 0), 0.04, 0.0)
    cv.rgb = cv.rgb + T30._cab_interior(V) * a_win[..., None]
    # Iconic 209-series horizontal black lamp band across nose (y 1.24..1.52)
    sd_lbar = _rr(X, V, -1.30, 1.30, 1.24, 1.52, 0.04)
    cv.paint(cv.cover(sd_lbar, aa), BLACK, 0.22, 0.05)
    # Line-colour nose stripe right above the black lamp band (y 1.56..1.86)
    if liv['front2'] is not None:
        cv.paint(cv.cover(np.maximum(np.maximum(1.70 - V, V - 1.86), np.abs(X) - 1.32), aa), liv['front'], 0.32, 0.05)
        cv.paint(cv.cover(np.maximum(np.maximum(1.56 - V, V - 1.70), np.abs(X) - 1.32), aa), liv['front2'], 0.32, 0.05)
    else:
        cv.paint(cv.cover(np.maximum(np.maximum(1.56 - V, V - 1.86), np.abs(X) - 1.32), aa), liv['front'], 0.32, 0.05)
    return cv


def _load(name):
    path = os.path.join(SIGNS, name)
    return bpy.data.images.load(path) if os.path.exists(path) else None


def add_materials(m, tex_dir, variant='keihin'):
    os.makedirs(tex_dir, exist_ok=True)
    m.add('j9_steel', '#b8bcc0', metallic=1.0, roughness=0.32)
    m.add('j9_jamb', '#b0b4b8', metallic=1.0, roughness=0.28)
    m.add('j9_roof', '#8c8e8a', metallic=0.50, roughness=0.62)
    m.add('j9_under', '#282828', roughness=0.85)
    m.add('j9_sill', '#b4b6b8', metallic=0.9, roughness=0.38)
    m.add('j9_chrome', '#dcdee0', metallic=1.0, roughness=0.14)
    m.add('j9_black', '#0e0e10', roughness=0.48)
    m.add('j9_rubber', '#18181a', roughness=0.80)
    m.add('j9_bellows', '#2c2c2e', roughness=0.80)
    m.add('j9_head', '#e8e4d4', metallic=0.5, roughness=0.14)
    m.add('j9_tail', '#680c10', roughness=0.22)
    m.add('j9_sidelamp', '#8f1f1b', roughness=0.25)
    m.add('j9_letter', '#181a1e', roughness=0.40)
    m.add('j9_skirt', '#b4b6b4', metallic=0.35, roughness=0.52)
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
    p = os.path.join(SIGNS, 'numbers.json')
    if os.path.exists(p):
        with open(p) as f:
            boxes['_numbers'] = json.load(f)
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


def cab_fittings(part, boxes, number):
    # Classic 209-series run-number + line-name LEDs inside top black header
    if 'led_type' in boxes:
        _quad_on_face(part, 'j9_led', -1.04, -0.60, 3.12, 3.29, boxes['led_type'], 0.005)
    if 'led_dest' in boxes:
        _quad_on_face(part, 'j9_led', -0.40, 0.40, 3.11, 3.30, boxes['led_dest'], 0.005)
    # Iconic 209-series twin head+tail lamp lenses inside the horizontal black nose strip
    for s in (-1, 1):
        hx0, hx1 = sorted((s * 0.68, s * 0.90))
        tx0, tx1 = sorted((s * 0.94, s * 1.14))
        _fan_on_face(part, 'j9_head', _rr_outline(hx0, hx1, 1.30, 1.45, 0.016), 0.010)
        _fan_on_face(part, 'j9_tail', _rr_outline(tx0, tx1, 1.30, 1.45, 0.016), 0.010)
        px, py = s * 0.80, 1.92
        z0 = face_z(px, py)
        part.cylinder('j9_black', (px, py, z0 + 0.018), 0.020, 0.036, axis='z', segments=10)
        tip = (s * 0.42, 2.50)
        part.beam('j9_black', (px, py, z0 + 0.036), (tip[0], tip[1], face_z(*tip) + 0.030), 0.014, 0.012)
    # Classic strengthened V-shaped skirt under the 209 cab
    for s in (-1, 1):
        x0, x1 = sorted((s * 0.34, s * 1.34))
        part.box('j9_skirt', x0, x1, 0.22, 0.68, 9.64, 9.76, bevel=0.012, segments=1)
    part.box('j9_skirt', -0.36, 0.36, 0.22, 0.50, 9.66, 9.78, bevel=0.010, segments=1)
    # Front car number on lower white FRP apron
    tris, size = T30.number_tris(boxes, number)
    if tris:
        sx = 0.34 / size[0]
        for t in tris:
            part.face_uv([_on_face(-0.98 + x * sx, 1.08 + y * 0.68, 0.004) for x, y in t], 'j9_letter', [(0, 0)] * 3,
                         smooth=False, out=(0, 0.15, 1))


def side_fittings(part, boxes, kind, number):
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

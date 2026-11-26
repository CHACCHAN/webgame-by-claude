"""
Body shell of the Tobu 80000 series (東武80000系, 2025 Tobu Urban Park Line / Noda Line):
Kinki Sharyo smooth aluminum body (20 m, 2,770 mm wide), Future Blue (#0072bc) & Bright Green (#6cc24a)
dynamic livery, sharp futuristic 3D sculpted aerodynamic nose with angled black mask, slim LED eyebrow
headlamps, and full-colour LEDs. Follows tobu30000_body.py & body_n1000.py architecture. Material prefix `t8_`.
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
import tobu50000_body as T50

UVPart = BD.UVPart
Canvas = T30.Canvas
_rr = T30._rr
_rr_outline = T30._rr_outline
_wall_out = T30._wall_out

HW = 1.385
BOTTOM = 0.98
EAVE = 3.34
SHOULDER = 0.30
ROOF = 3.68
SILL = 1.13
DOOR_TOP = 2.98
DOOR_W = 1.30
DOOR_DEPTH = 0.026
DOORS = (-7.23, -2.41, 2.41, 7.23)
WIN = (1.92, 2.94)
WIN_DEPTH = 0.020
BAYS = (-4.82, 0.0, 4.82)
BAY_W = 2.12
END_WIN = (8.55, 9.15)
END = 9.75
END_R = 0.06
FACE_Z = 9.94           # 80000 series deeper sculpted futuristic nose!
CAB_JOIN = 9.25
R_SIDE, R_TOP = 0.22, 0.34
CREW_DOOR = (8.60, 9.20, 1.09, 2.89)
SIDE_SIGN = (0.0, 3.16, 0.96, 0.16)
SIDE_LAMP = (-3.60, 3.16, 0.035)

# Tobu Urban Park Line 80000 colours (sRGB floats)
ALUM = (0.85, 0.865, 0.885)
FBLUE = (0.00, 0.447, 0.737)             # Future Blue #0072bc
BGREEN = (0.424, 0.761, 0.290)           # Bright Green #6cc24a
NAVY = (0.055, 0.115, 0.24)
BLACK = (0.032, 0.035, 0.042)
SIDE_GLASS = (0.092, 0.110, 0.128)
RUBBER = (0.042, 0.044, 0.050)
SASH = (0.16, 0.18, 0.20)

SIGNS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'textures', 'tobu80000')


def half_profile(amp=1.0):
    return T50.half_profile(amp)


def ring(amp=1.0):
    half = half_profile(amp)
    right = [(-x, y, -nx, ny) for x, y, nx, ny in half]
    return right + list(reversed(half[:-1]))


def roof_half():
    return [(x, y) for x, y, _nx, _ny in half_profile(1.0)]


def face_z(x, y):
    """2025 Tobu 80000 sharp 3D sculpted streamlined nose: pronounced center ridge + raked windscreen + faceted chin"""
    nx = abs(x) / HW
    bulge = 0.22 * (nx ** 1.65)
    # sleek raked upper windscreen & subtle lower apron tuck
    rake = 0.16 * max(0.0, y - 1.85) / 1.85 + 0.07 * max(0.0, 1.55 - y) / 0.57
    return FACE_Z - bulge - rake


def corner_radius(y):
    return R_SIDE + (R_TOP - R_SIDE) * K.smoothstep(3.05, 3.52, y)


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


class Body(T50.Body):
    FACE_UV = (-2.35, 2.35, 0.95, 3.72)

    def __init__(self, kind):
        self.kind = kind
        self.cab = kind == 'cab'
        self.n = len(ring(1.0))
        self.half = (self.n + 1) // 2
        self.nose = Nose() if self.cab else None
        self.side_mat = 't8_side'

    @staticmethod
    def zone(x, y):
        return 't8_roof' if y > EAVE + 0.03 else 't8_alum'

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
                     't8_under', [(0, 0)] * 4, smooth=False, out=(0, -1, 0))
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
            part.face_uv(pts, 't8_alum', [(0, 0)] * len(pts), smooth=False, out=(0, 0, sign))
        b0, b1 = cols[0], cols[self.n - 1]
        for k in range(steps):
            part.face_uv([b0[k], b1[k], b1[k + 1], b0[k + 1]], 't8_under', [(0, 0)] * 4, smooth=False, out=(0, -1, 0))
        BD.bellows(part, z_end, sign, half_gap=0.25, w=1.10, y0=1.13, y1=3.05)
        for s in (-1, 1):
            part.box('t8_plate', *sorted((s * 0.98, s * 1.30)), 1.12, 2.32, *sorted((z_end, z_end + sign * 0.235)), bevel=0.01, segments=1)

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
                    part.face_uv(pts, 't8_roof', [(0, 0)] * 4, out=c - out_c)
                    continue
                uvs = [(u_col[i][k], pts[0][1]), (u_col[i + 1][k], pts[1][1]), (u_col[i + 1][k + 1], pts[2][1]), (u_col[i][k + 1], pts[3][1])]
                part.face_uv(pts, 't8_face', [self.face_uv(u, v) for u, v in uvs], out=c - out_c)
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
                part.face_uv(pts, 't8_face', [self.face_uv(u, v) for u, v in uvs], out=(0, 0.25, 1))
        bottom = nose.full_row(0)
        c = (0.0, BOTTOM, CAB_JOIN)
        prev = bottom[0]
        for p in bottom[1:]:
            q = (p[0], BOTTOM, p[2])
            if (Vector(q) - Vector(prev)).length > 1e-7:
                part.face_uv([c, prev, q], 't8_under', [(0, 0)] * 3, smooth=False, out=(0, -1, 0))
            prev = q

    def opening(self, part, z0, z1, y0, y1, depth, kind, side):
        x0 = side * HW
        x1 = side * (HW - depth)
        sweep = [y for x, y, _, _ in ring(1.0)[self.half - 1:] if abs(x - HW) < 0.005 and y0 - 1e-6 <= y <= y1 + 1e-6]
        ys = sorted(set([y0, y1] + sweep))
        jamb = 't8_jamb'
        for zj, facing in ((z0, 1), (z1, -1)):
            for ya, yb in zip(ys[:-1], ys[1:]):
                part.face_uv([(x0, ya, zj), (x0, yb, zj), (x1, yb, zj), (x1, ya, zj)], jamb, [(0, 0)] * 4, smooth=False, out=(0, 0, facing))
        part.face_uv([(x0, y1, z0), (x0, y1, z1), (x1, y1, z1), (x1, y1, z0)], jamb, [(0, 0)] * 4, smooth=False, out=(0, -1, 0))
        part.face_uv([(x0, y0, z0), (x0, y0, z1), (x1, y0, z1), (x1, y0, z0)], 't8_sill' if kind == 'door' else jamb, [(0, 0)] * 4,
                     smooth=False, out=(0, 1, 0))
        yl = sorted(set([y0, y1] + [y for y in (1.60, 1.85, 2.0, 2.88) if y0 < y < y1]))
        zl = [z0, (z0 + z1) / 2, z1] if kind == 'door' else [z0, z1]
        for ya, yb in zip(yl[:-1], yl[1:]):
            for za, zb in zip(zl[:-1], zl[1:]):
                pts = [(x1, ya, za), (x1, yb, za), (x1, yb, zb), (x1, ya, zb)]
                part.face_uv(pts, self.side_mat, [self.side_uv(p[2], p[1]) for p in pts], smooth=False, out=(side, 0, 0))


def paint_side(kind, w=4096, h=512):
    cv = Canvas(Body.SIDE_UV, w, h, metal=0.82)
    U, V = cv.U, cv.V
    cab = kind == 'cab'
    cv.fill(ALUM, 0.25)
    z_end = CAB_JOIN + 0.01 if cab else 9.90
    # Urban Park Line Future Blue roof cantrail + dynamic Bright Green lower accent line
    cv.paint(cv.cover(np.maximum(np.maximum(3.04 - V, V - 3.30), U - z_end)), FBLUE, 0.26, 0.12)
    cv.paint(cv.cover(np.maximum(np.maximum(2.96 - V, V - 3.04), U - z_end)), BGREEN, 0.28, 0.08)
    # Waist bands: crisp Future Blue + Bright Green twin stripe (2025 80000 style)
    cv.paint(cv.cover(np.maximum(np.maximum(1.66 - V, V - 1.82), U - z_end)), FBLUE, 0.26, 0.12)
    cv.paint(cv.cover(np.maximum(np.maximum(1.56 - V, V - 1.66), U - z_end)), BGREEN, 0.28, 0.08)
    # Sleek Future Blue cab side slash rising toward the nose
    if cab:
        slope = 1.66 + np.clip((U - 7.8) / 1.45, 0.0, 1.0) * 1.45
        sd_slash = np.maximum(np.maximum(8.35 - U, U - z_end), np.maximum(1.02 - V, V - slope))
        cv.paint(cv.cover(sd_slash), FBLUE, 0.26, 0.12)
    for zd in DOORS:
        z0, z1 = zd - DOOR_W / 2, zd + DOOR_W / 2
        # Bright Green & Future Blue vertical door-side accent bars (Urban Park Line hallmark)
        for sx, col in ((-1, FBLUE), (1, BGREEN)):
            bz = zd + sx * (DOOR_W / 2 + 0.06)
            cv.paint(cv.cover(np.maximum(np.abs(U - bz) - 0.042, np.maximum(1.16 - V, V - 2.96))), col, 0.28, 0.10)
        outer = np.maximum(np.maximum(z0 - 0.028 - U, U - z1 - 0.028), np.maximum(SILL - 0.02 - V, V - DOOR_TOP - 0.028))
        cv.paint(cv.cover(outer), (0.88, 0.89, 0.90), 0.18, 0.92)
        for s in (-1, 1):
            zc = zd + s * DOOR_W / 4
            sd = _rr(U, V, zc - 0.19, zc + 0.19, 1.98, 2.86, 0.05)
            cv.paint(cv.cover(sd), RUBBER, 0.45, 0.0)
            T30._window_glass(cv, sd + 0.015, U, V, SIDE_GLASS)
        inside = np.maximum(np.maximum(z0 - U, U - z1), np.maximum(SILL - V, V - DOOR_TOP))
        for zl, wl in ((zd, 0.014), (z0 + 0.006, 0.010), (z1 - 0.006, 0.010)):
            cv.paint(cv.cover(np.maximum(np.abs(U - zl) - wl / 2, inside)), RUBBER, 0.55, 0.0)
    wins = [(zb - BAY_W / 2, zb + BAY_W / 2, 2) for zb in BAYS] + [(-END_WIN[1], -END_WIN[0], 1)]
    if not cab:
        wins.append((END_WIN[0], END_WIN[1], 1))
    for z0, z1, panes in wins:
        y0, y1 = WIN
        sd_open = _rr(U, V, z0, z1, y0, y1, 0.055)
        cv.paint(cv.cover(sd_open), SASH, 0.34, 0.30)
        pane = [(z0 + 0.015, (z0 + z1) / 2 - 0.018), ((z0 + z1) / 2 + 0.018, z1 - 0.015)] if panes == 2 else [(z0 + 0.015, z1 - 0.015)]
        for a, b in pane:
            sd = _rr(U, V, a, b, y0 + 0.015, y1 - 0.015, 0.042)
            T30._window_glass(cv, sd + 0.022, U, V, SIDE_GLASS)
            cv.paint(cv.cover(np.abs(sd + 0.022) - 0.003), RUBBER, 0.55, 0.0)
    if cab:
        cz0, cz1, cy0, cy1 = CREW_DOOR
        sd = _rr(U, V, cz0, cz1, cy0, cy1, 0.035)
        cv.paint(cv.cover(np.abs(sd) - 0.004), (0.14, 0.14, 0.15), 0.55, 0.2)
        sdw = _rr(U, V, cz0 + 0.08, cz1 - 0.08, 1.96, 2.74, 0.045)
        cv.paint(cv.cover(sdw), RUBBER, 0.45, 0.0)
        T30._window_glass(cv, sdw + 0.014, U, V, SIDE_GLASS)
    cv.paint((np.clip((1.08 - V) / 0.10, 0, 1) ** 2 * 0.25).astype(np.float32), (0.40, 0.40, 0.42), 0.6)
    return cv


def paint_face(body, w=2048, h=1440):
    nose = body.nose
    cv = Canvas(Body.FACE_UV, w, h, metal=0.14)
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
    # 2025 Tobu 80000: crisp Future Blue sculpted shell with Bright Green V-accent & deep black mask
    cv.fill(FBLUE, 0.24)
    # Bright Green chevron stripe wrapping beneath the black glass mask
    v_y = 1.56 + 0.18 * np.abs(X) / HW
    sd_green = np.abs(V - v_y) - 0.055
    cv.paint(cv.cover(sd_green, aa), BGREEN, 0.26, 0.08)
    # Sleek tapered black mask
    sd_mask = _rr(X, V, -1.20, 1.20, 1.72, 3.44, 0.16)
    cv.paint(cv.cover(sd_mask, aa), BLACK, 0.10, 0.05)
    # Wide raked panoramic windscreen
    sd_win = _rr(X, V, -1.12, 1.12, 1.98, 3.10, 0.11)
    a_win = cv.cover(sd_win, aa)
    cv.paint(a_win, (0, 0, 0), 0.03, 0.0)
    cv.rgb = cv.rgb + T30._cab_interior(V) * a_win[..., None]
    # Dark navy lower chin grille/apron
    sd_chin = _rr(X, V, -1.18, 1.18, 1.04, 1.44, 0.06)
    cv.paint(cv.cover(sd_chin, aa), NAVY, 0.26, 0.15)
    return cv


def _load(name):
    path = os.path.join(SIGNS, name)
    return bpy.data.images.load(path) if os.path.exists(path) else None


def add_materials(m, tex_dir):
    os.makedirs(tex_dir, exist_ok=True)
    m.add('t8_alum', '#dadfe4', metallic=0.88, roughness=0.26)
    m.add('t8_jamb', '#c4c9ce', metallic=0.85, roughness=0.28)
    m.add('t8_roof', '#8c9094', metallic=0.45, roughness=0.60)
    m.add('t8_under', '#24262a', roughness=0.85)
    m.add('t8_sill', '#b4b8bc', metallic=0.9, roughness=0.36)
    m.add('t8_chrome', '#e0e4e8', metallic=1.0, roughness=0.12)
    m.add('t8_black', '#0c0d10', roughness=0.42)
    m.add('t8_rubber', '#18191c', roughness=0.78)
    m.add('t8_plate', '#a9aba9', metallic=0.2, roughness=0.6)
    m.add('t8_bellows', '#2c2c2e', roughness=0.8)
    m.add('t8_head', '#f0f6ff', metallic=0.4, roughness=0.10)
    m.add('t8_tail', '#700a10', roughness=0.20)
    m.add('t8_sidelamp', '#8f1f1b', roughness=0.25)
    m.add('t8_letter', '#f2f6ff', roughness=0.35)
    m.mats['kb_frame'] = m.add('t8_frame', '#3a3a3c', metallic=0.3, roughness=0.5)
    m.mats['kb_bellows'] = m.mats['t8_bellows']
    halves = [paint_side(kind) for kind in ('cab', 'middle')]
    cv = Canvas(Body.SIDE_UV, halves[0].w, 2 * halves[0].h)
    cv.rgb = np.concatenate([c.rgb for c in halves], axis=0)
    cv.rough = np.concatenate([c.rough for c in halves], axis=0)
    cv.metal = np.concatenate([c.metal for c in halves], axis=0)
    img, mr = cv.image('t8_side', os.path.join(tex_dir, 'side.png'))
    m.mats['t8_side'] = BD.textured_material('t8_side', img, mr)
    cv = paint_face(Body('cab'))
    img, mr = cv.image('t8_face', os.path.join(tex_dir, 'face.png'))
    m.mats['t8_face'] = BD.textured_material('t8_face', img, mr)
    boxes = {}
    pieces = [(k, _load(k + '.png')) for k in ('led_type', 'led_dest', 'led_side')]
    if all(im is not None for _, im in pieces):
        im, b = BD._atlas('t8_led', pieces, os.path.join(tex_dir, 'led.png'))
        T30._emissive(m, 't8_led', im)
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
    if 'led_type' in boxes:
        _quad_on_face(part, 't8_led', -0.98, -0.44, 3.16, 3.33, boxes['led_type'], 0.005)
    if 'led_dest' in boxes:
        _quad_on_face(part, 't8_led', -0.36, 0.40, 3.15, 3.34, boxes['led_dest'], 0.005)
    # Slim futuristic LED eyebrow headlamps & lower corner tail lamps (mirror-symmetric)
    for s in (-1, 1):
        ax0, ax1 = sorted((s * 0.61, s * 1.13))
        _fan_on_face(part, 't8_black', _rr_outline(ax0, ax1, 1.32, 1.50, 0.02), 0.006)
        hx0, hx1 = sorted((s * 0.64, s * 0.90))
        tx0, tx1 = sorted((s * 0.93, s * 1.10))
        _fan_on_face(part, 't8_head', _rr_outline(hx0, hx1, 1.35, 1.46, 0.015), 0.012)
        _fan_on_face(part, 't8_tail', _rr_outline(tx0, tx1, 1.35, 1.46, 0.012), 0.012)
        px, py = s * 0.78, 1.88
        z0 = face_z(px, py)
        part.cylinder('t8_black', (px, py, z0 + 0.018), 0.020, 0.036, axis='z', segments=10)
        tip = (s * 0.40, 2.48)
        part.beam('t8_black', (px, py, z0 + 0.036), (tip[0], tip[1], face_z(*tip) + 0.030), 0.014, 0.012)
    tris, size = T30.number_tris(boxes, number)
    if tris:
        sx = 0.34 / size[0]
        for t in tris:
            part.face_uv([_on_face(-0.96 + x * sx, 1.76 + y * 0.72, 0.006) for x, y in t], 't8_letter', [(0, 0)] * 3,
                         smooth=False, out=(0, 0.15, 1))


def side_fittings(part, boxes, kind, number):
    cab = kind == 'cab'
    for side in (-1, 1):
        x = side * HW
        zc, yc, w, h = SIDE_SIGN
        if 'led_side' in boxes:
            u0, v0, u1, v1 = boxes['led_side']
            part.box('t8_black', *sorted((x - side * 0.004, x + side * 0.010)), yc - h / 2 - 0.02, yc + h / 2 + 0.02,
                     zc - w / 2 - 0.025, zc + w / 2 + 0.025, bevel=0.005, segments=1)
            xs = x + side * 0.0115
            for i in range(4):
                za, zb = zc - w / 2 + w * i / 4, zc - w / 2 + w * (i + 1) / 4
                pts = [(xs, yc - h / 2, za), (xs, yc - h / 2, zb), (xs, yc + h / 2, zb), (xs, yc + h / 2, za)]
                uvs = [(u0 + (u1 - u0) * ((1 - (p[2] - (zc - w / 2)) / w) if side > 0 else ((p[2] - (zc - w / 2)) / w)),
                        v0 + (v1 - v0) * (p[1] - (yc - h / 2)) / h) for p in pts]
                part.face_uv(pts, 't8_led', uvs, out=(side, 0, 0))
        lz, ly, lr = SIDE_LAMP
        lz *= -side
        part.box('t8_alum', *sorted((x, x + side * 0.012)), ly - lr - 0.010, ly + lr + 0.010, lz - lr - 0.010, lz + lr + 0.010, bevel=0.005, segments=1)
        part.cylinder('t8_sidelamp', (x + side * 0.017, ly, lz), lr, 0.012, axis='x', segments=14)
        for zd in DOORS:
            part.box('t8_sill', *sorted((x - side * 0.025, x + side * 0.010)), BOTTOM - 0.02, SILL + 0.003, zd - DOOR_W / 2 - 0.025, zd + DOOR_W / 2 + 0.025)
    if cab:
        cz0, cz1, cy0, cy1 = CREW_DOOR
        for side in (-1, 1):
            x = side * HW
            part.cylinder('t8_chrome', (x + side * 0.042, 1.90, cz0 - 0.07), 0.011, 1.25, axis='y', segments=10)
            part.box('t8_sill', *sorted((x - side * 0.09, x + side * 0.025)), 0.70, 0.74, cz0 + 0.06, cz1 - 0.06, bevel=0.005, segments=1)

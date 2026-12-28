"""
Body shell of the Tobu 90000 series (東武90000系, 2026 東上線「わたし舟」/ Takasebune riverboat).

Photo-matched against Wikimedia Commons photographs (90001.jpg, 91003.jpg close-up & sunlit 3/4):
- Thick sculpted PEARL-WHITE (#eaedf0) outer C-frame shell with subtle reverse-slant (逆スラント) boat-hull
  curve sweeping ~20 cm backward toward the bottom, wrapping cleanly back along the cab front cheek.
- Glossy BLACK 3-pane upper half (left narrow glass, center-left emergency exit door with full-height vertical
  seams, right wide driver windscreen with right-offset full-colour LED + single diagonal wiper) topped by the
  signature 4-CLUSTER MULTI-DOT LED BROW LIGHTBAR (white inner headlamps + red outer taillamps — ZERO lower lamps!).
- SOLID DEEP ROYAL BLUE (#0c1a78) lower half with razor-thin silver sill trim & white '91003' on upper-left —
  ZERO extra waves or stripes! Matte grey horizontal bumper strip below.
- 100% CLEAN BARE SATIN SILVER ALUMINUM SIDES (ZERO horizontal side stripes!) with EXTRA-TALL FULL-LENGTH
  PASSENGER DOOR WINDOWS (y=1.46..2.88) accented by crisp deep Royal Blue inner door-glass borders!
Material prefix `t9_`.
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

HW = 1.385
BOTTOM = 0.98
EAVE = 3.34
SHOULDER = 0.30
ROOF = 3.635
CAB_ROOF = 3.6542
SILL = 1.13
DOOR_TOP = 2.98
DOOR_W = 1.30
DOOR_DEPTH = 0.026
DOORS = (-7.23, -2.41, 2.41, 7.23)
WIN = (1.94, 2.90)
WIN_DEPTH = 0.020
BAYS = (-4.82, 0.0, 4.82)
BAY_W = 2.08
END_WIN = (8.55, 9.15)
END = 9.75
END_R = 0.06
FACE_Z = 9.94           # projecting upper brow of the reverse-slant Takasebune prow!
CAB_JOIN = 9.16
R_SIDE, R_TOP = 0.16, 0.24
CREW_DOOR = (8.54, 9.12, 1.09, 2.89)
SIDE_SIGN = (0.0, 3.12, 0.84, 0.15)
SIDE_LAMP = (-3.60, 3.12, 0.032)

# Photo-matched 90000 "Watashibune" colours (sRGB floats, sampled from 90001.jpg & 91003.jpg)
ALUM = (0.76, 0.78, 0.80)               # ultra-clean satin light silver aluminum body
DOOR_ALUM = (0.82, 0.84, 0.86)          # clean satin door leaves
PEARL_WHITE = (0.91, 0.92, 0.935)       # thick pearl-white outer nose cowl & boat-prow skirt fins
ROYAL_BLUE = (0.045, 0.095, 0.48)       # deep solid Tobu 90000 Royal/Indigo Blue (#0c187a)
DOOR_BLUE = (0.075, 0.145, 0.56)        # crisp royal-blue inner border inside extra-tall passenger door windows
BUMPER_GREY = (0.44, 0.46, 0.49)        # matte medium-grey horizontal bumper strip beneath royal blue
BLACK = (0.022, 0.025, 0.030)
SIDE_GLASS = (0.078, 0.092, 0.106)
RUBBER = (0.038, 0.040, 0.046)
SASH = (0.14, 0.15, 0.17)

SIGNS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'textures', 'tobu90000')


def half_profile(amp=1.0):
    return T50.Body80000And90000.half_profile(amp)


def ring(amp=1.0):
    half = half_profile(amp)
    right = [(-x, y, -nx, ny) for x, y, nx, ny in half]
    return right + list(reversed(half[:-1]))


def crossfall(x, y):
    """91003, the line hiding the aerial bases. See tangent90000.cjs.
    The independent fits give .053 and .057. Leave the crown, rain
    gutter and all the light seats stationary. y is after form_roof.
    """
    return y - .055 * (x / 1.215) ** 2 * K.smoothstep(3.42, ROOF, y)


def roof_half():
    return [(x, crossfall(x, T50.skin_height(y, ROOF))) for x, y, _nx, _ny in half_profile(1.0)]


def face_z(x, y):
    """Photo-matched Tobu 90000 REVERSE-SLANT (逆スラント) Takasebune prow (91003.jpg):
    subtle, graceful ~20 cm reverse slant projecting forward near y = 3.05..3.35 and sweeping
    cleanly backward down to y = 0.98 like a wooden riverboat hull — crisp and realistic, never exaggerated!"""
    nx = abs(x) / HW
    bulge = 0.085 * (nx ** 1.9)
    t_low = max(0.0, (3.10 - y) / 2.12)
    boat_sweep = 0.21 * (t_low ** 1.35)
    top_tuck = 0.045 * max(0.0, (y - 3.36) / 0.34) ** 1.5
    return FACE_Z - bulge - boat_sweep - top_tuck


def corner_radius(y):
    return R_SIDE + (R_TOP - R_SIDE) * K.smoothstep(3.05, 3.52, y)


class Nose:
    def __init__(self, steps=9, across=32):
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


class Body(T50.Body80000And90000):
    FACE_UV = (-2.45, 2.45, 0.95, 3.72)

    def __init__(self, kind):
        self.kind = kind
        self.cab = kind == 'cab'
        self.n = len(ring(1.0))
        self.half = (self.n + 1) // 2
        self.nose = Nose() if self.cab else None
        self.side_mat = 't9_side'

    @staticmethod
    def zone(x, y):
        return 't9_roof' if y > EAVE + 0.03 else 't9_alum'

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
                     't9_under', [(0, 0)] * 4, smooth=False, out=(0, -1, 0))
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
            part.face_uv(pts, 't9_alum', [(0, 0)] * len(pts), smooth=False, out=(0, 0, sign))
        b0, b1 = cols[0], cols[self.n - 1]
        for k in range(steps):
            part.face_uv([b0[k], b1[k], b1[k + 1], b0[k + 1]], 't9_under', [(0, 0)] * 4, smooth=False, out=(0, -1, 0))
        BD.bellows(part, z_end, sign, half_gap=0.25, w=1.10, y0=1.13, y1=3.05)
        for s in (-1, 1):
            part.box('t9_plate', *sorted((s * 0.98, s * 1.30)), 1.12, 2.32, *sorted((z_end, z_end + sign * 0.235)), bevel=0.01, segments=1)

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
                    part.face_uv(pts, 't9_roof', [(0, 0)] * 4, out=c - out_c)
                    continue
                uvs = [(u_col[i][k], pts[0][1]), (u_col[i + 1][k], pts[1][1]), (u_col[i + 1][k + 1], pts[2][1]), (u_col[i][k + 1], pts[3][1])]
                part.face_uv(pts, 't9_face', [self.face_uv(u, v) for u, v in uvs], out=c - out_c)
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
                part.face_uv(pts, 't9_face', [self.face_uv(u, v) for u, v in uvs], out=(0, -0.05, 1))
        bottom = nose.full_row(0)
        c = (0.0, BOTTOM, CAB_JOIN)
        prev = bottom[0]
        for p in bottom[1:]:
            q = (p[0], BOTTOM, p[2])
            if (Vector(q) - Vector(prev)).length > 1e-7:
                part.face_uv([c, prev, q], 't9_under', [(0, 0)] * 3, smooth=False, out=(0, -1, 0))
            prev = q

    def opening(self, part, z0, z1, y0, y1, depth, kind, side):
        x0 = side * HW
        x1 = side * (HW - depth)
        sweep = [y for x, y, _, _ in ring(1.0)[self.half - 1:] if abs(x - HW) < 0.005 and y0 - 1e-6 <= y <= y1 + 1e-6]
        ys = sorted(set([y0, y1] + sweep))
        jamb = 't9_jamb'
        for zj, facing in ((z0, 1), (z1, -1)):
            for ya, yb in zip(ys[:-1], ys[1:]):
                part.face_uv([(x0, ya, zj), (x0, yb, zj), (x1, yb, zj), (x1, ya, zj)], jamb, [(0, 0)] * 4, smooth=False, out=(0, 0, facing))
        part.face_uv([(x0, y1, z0), (x0, y1, z1), (x1, y1, z1), (x1, y1, z0)], jamb, [(0, 0)] * 4, smooth=False, out=(0, -1, 0))
        part.face_uv([(x0, y0, z0), (x0, y0, z1), (x1, y0, z1), (x1, y0, z0)], 't9_sill' if kind == 'door' else jamb, [(0, 0)] * 4,
                     smooth=False, out=(0, 1, 0))
        yl = sorted(set([y0, y1] + [y for y in (1.46, 1.85, 2.0, 2.88) if y0 < y < y1]))
        zl = [z0, (z0 + z1) / 2, z1] if kind == 'door' else [z0, z1]
        for ya, yb in zip(yl[:-1], yl[1:]):
            for za, zb in zip(zl[:-1], zl[1:]):
                pts = [(x1, ya, za), (x1, yb, za), (x1, yb, zb), (x1, ya, zb)]
                part.face_uv(pts, self.side_mat, [self.side_uv(p[2], p[1]) for p in pts], smooth=False, out=(side, 0, 0))


def paint_side(kind, w=4096, h=512):
    """Photo-matched Tobu 90000 side (90001.jpg, 91003.jpg):
    - 100% CLEAN BARE SATIN SILVER ALUMINUM — ZERO horizontal side stripes!
    - Signature EXTRA-TALL FULL-LENGTH PASSENGER DOOR WINDOWS (y=1.46..2.88) framed with crisp
      deep Royal Blue inner door-glass border accents!
    - Pearl-white front cab corner strip matching the nose cowl."""
    cv = Canvas(Body.SIDE_UV, w, h, metal=0.84)
    U, V = cv.U, cv.V
    cab = kind == 'cab'
    cv.fill(ALUM, 0.26)
    grain = 0.5 + 0.5 * np.sin(V * 360.0) * np.sin(V * 135.0 + 0.5)
    cv.rough = cv.rough + 0.025 * (grain - 0.5)
    # Pearl-white wrap at very front of cab crew-door area (matching 91003.jpg!)
    if cab:
        cv.paint(cv.cover(8.98 - U), PEARL_WHITE, 0.24, 0.08)
    # Passenger doors: EXTRA-TALL full-length windows (y=1.46..2.88) + Royal Blue inner glass border accents!
    for zd in DOORS:
        z0, z1 = zd - DOOR_W / 2, zd + DOOR_W / 2
        outer = np.maximum(np.maximum(z0 - 0.028 - U, U - z1 - 0.028), np.maximum(SILL - 0.02 - V, V - DOOR_TOP - 0.028))
        cv.paint(cv.cover(outer), DOOR_ALUM, 0.18, 0.90)
        for s in (-1, 1):
            zc = zd + s * DOOR_W / 4
            # Tall signature Tobu 90000 door window reaching down to y = 1.46!
            sd = _rr(U, V, zc - 0.195, zc + 0.195, 1.46, 2.86, 0.042)
            # Crisp deep Royal Blue vertical door-glass surround accent (visible along every door in 91003.jpg!)
            cv.paint(cv.cover(sd - 0.026), DOOR_BLUE, 0.24, 0.12)
            cv.paint(cv.cover(sd), RUBBER, 0.45, 0.0)
            T30._window_glass(cv, sd + 0.015, U, V, SIDE_GLASS)
        inside = np.maximum(np.maximum(z0 - U, U - z1), np.maximum(SILL - V, V - DOOR_TOP))
        for zl, wl in ((zd, 0.014), (z0 + 0.006, 0.010), (z1 - 0.006, 0.010)):
            cv.paint(cv.cover(np.maximum(np.abs(U - zl) - wl / 2, inside)), RUBBER, 0.55, 0.0)
    # Clean passenger windows (dark frames, bare aluminum surround)
    wins = [(zb - BAY_W / 2, zb + BAY_W / 2, 2) for zb in BAYS] + [(-END_WIN[1], -END_WIN[0], 1)]
    if not cab:
        wins.append((END_WIN[0], END_WIN[1], 1))
    for z0, z1, panes in wins:
        y0, y1 = WIN
        sd_open = _rr(U, V, z0, z1, y0, y1, 0.045)
        cv.paint(cv.cover(sd_open), SASH, 0.34, 0.30)
        pane = [(z0 + 0.016, (z0 + z1) / 2 - 0.018), ((z0 + z1) / 2 + 0.018, z1 - 0.016)] if panes == 2 else [(z0 + 0.016, z1 - 0.016)]
        for a, b in pane:
            sd = _rr(U, V, a, b, y0 + 0.016, y1 - 0.016, 0.036)
            T30._window_glass(cv, sd + 0.020, U, V, SIDE_GLASS)
            cv.paint(cv.cover(np.abs(sd + 0.020) - 0.003), RUBBER, 0.55, 0.0)
    if cab:
        cz0, cz1, cy0, cy1 = CREW_DOOR
        sd = _rr(U, V, cz0, cz1, cy0, cy1, 0.030)
        cv.paint(cv.cover(np.abs(sd) - 0.005), (0.14, 0.14, 0.15), 0.55, 0.2)
        sdw = _rr(U, V, cz0 + 0.08, cz1 - 0.08, 1.94, 2.76, 0.038)
        cv.paint(cv.cover(sdw), RUBBER, 0.45, 0.0)
        T30._window_glass(cv, sdw + 0.014, U, V, SIDE_GLASS)
        # Small crisp bright-orange side badge/number near cab door (visible in 91003.jpg!)
        badge = _rr(U, V, 8.15, 8.38, 2.66, 2.75, 0.008)
        cv.paint(cv.cover(badge), (0.94, 0.36, 0.14), 0.30, 0.05)
    cv.paint((np.clip((1.08 - V) / 0.10, 0, 1) ** 2 * 0.18).astype(np.float32), (0.40, 0.40, 0.42), 0.6)
    return cv


def paint_face(body, w=2048, h=1440):
    """Photo-matched Tobu 90000 front face (90001.jpg, 91003.jpg):
    - Thick PEARL-WHITE outer C-frame (left, right, roof brow) wrapping back onto the cab cheeks
    - Glossy BLACK upper half (y=1.94..3.42, |x|<=1.16) with 3 distinct window panes:
        left narrow pane, center-left emergency exit door, right wide driver windscreen
      + top-mounted 4-cluster multi-dot LED brow lightbar (white inner headlamps + red outer taillamps)
    - Razor-thin metallic silver horizontal trim line at y=1.94
    - SOLID DEEP ROYAL BLUE (#0c187a) lower half (y=1.10..1.94, |x|<=1.16) — ZERO extra stripes or lower lamps!
    - Matte medium-grey horizontal bumper strip (y=0.98..1.10)."""
    nose = body.nose
    cv = Canvas(Body.FACE_UV, w, h, metal=0.10)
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

    # 1. Thick PEARL-WHITE outer C-frame & cab side cheek cowl
    cv.fill(PEARL_WHITE, 0.22)

    # 2. Inner rectangular-with-rounded-top face cutout (|x| <= 1.15, tapering slightly near bottom to 1.17)
    w_in = 1.155
    front_only = 9.48 - Z

    # Matte medium-grey horizontal lower bumper bar (y = 0.98..1.11, |x| <= 1.24)
    sd_bumper = np.maximum(np.maximum(np.abs(X) - 1.24, V - 1.11), front_only)
    cv.paint(cv.cover(sd_bumper, aa), BUMPER_GREY, 0.42, 0.20)
    # Dark coupler pocket recess at bottom center of bumper
    sd_cp = np.maximum(np.abs(X) - 0.36, V - 1.05)
    cv.paint(cv.cover(sd_cp, aa), (0.06, 0.065, 0.075), 0.70, 0.1)

    # 3. SOLID DEEP ROYAL BLUE lower half (y = 1.11..1.94, |x| <= 1.155) — ZERO stripes, ZERO lower lamps!
    sd_blue = np.maximum(np.maximum(np.abs(X) - w_in, np.maximum(1.11 - V, V - 1.94)), front_only)
    cv.paint(cv.cover(sd_blue, aa), ROYAL_BLUE, 0.16, 0.14)

    # 4. Glossy BLACK upper half (y = 1.94..3.41, |x| <= 1.155, cleanly rounded top corners inside white brow!)
    sd_black = np.maximum(_rr(X, V, -w_in, w_in, 1.94, 3.41, 0.14), front_only)
    # Square off bottom corners of black mask where it meets royal blue at y = 1.94
    sd_black_bot = np.maximum(np.maximum(np.abs(X) - w_in, np.maximum(1.94 - V, V - 2.25)), front_only)
    sd_black = np.minimum(sd_black, sd_black_bot)
    cv.paint(cv.cover(sd_black, aa), BLACK, 0.08, 0.05)

    # Razor-thin silver-white horizontal trim line at y = 1.94 between black upper half and royal blue lower half!
    sd_trim = np.maximum(np.abs(V - 1.94) - 0.009, np.abs(X) - w_in)
    cv.paint(cv.cover(sd_trim, aa), (0.82, 0.84, 0.88), 0.25, 0.55)

    # 5. THREE DISTINCT WINDOW PANES inside the black upper half (matching 90001.jpg & 91003.jpg!):
    #   Pane 1 (viewer's left narrow pane):       x = -1.11..-0.67, y = 1.98..3.25
    #   Pane 2 (center-left emergency exit door): x = -0.59..-0.02, y = 1.98..3.25
    #   Pane 3 (viewer's right wide driver pane): x = +0.06..+1.11, y = 1.98..2.94
    panes = (
        (-1.11, -0.67, 1.98, 3.24, 0.030),
        (-0.59, -0.02, 1.98, 3.24, 0.030),
        (0.06, 1.11, 1.98, 2.94, 0.035),
    )
    for x0, x1, y0, y1, r in panes:
        sdw = _rr(X, V, x0, x1, y0, y1, r)
        a_win = cv.cover(sdw, aa)
        cv.paint(a_win, (0, 0, 0), 0.03, 0.0)
        cv.rgb = cv.rgb + T30._cab_interior(V) * a_win[..., None]
        # Crisp thin dark-metallic frame around each window pane
        cv.paint(cv.cover(np.abs(sdw) - 0.006, aa), (0.15, 0.16, 0.18), 0.35, 0.25)

    # Vertical emergency exit door seams running STRAIGHT DOWN through the Royal Blue lower half (x = -0.63 and x = +0.02)!
    for sx in (-0.63, 0.02):
        sd_seam = np.maximum(np.abs(X - sx) - 0.006, np.maximum(1.11 - V, V - 3.28))
        cv.paint(cv.cover(sd_seam, aa), (0.03, 0.04, 0.14), 0.45, 0.10)

    # 6. Top-mounted 4-CLUSTER MULTI-DOT LED BROW LIGHTBAR housing & unlit dot accents (y = 3.31..3.40):
    # Subtle silver-rimmed visor strip along y = 3.31..3.40
    for gx0, gx1 in ((-1.04, -0.74), (-0.58, -0.04), (0.06, 0.60), (0.74, 1.04)):
        sd_pod = _rr(X, V, gx0, gx1, 3.315, 3.395, 0.014)
        cv.paint(cv.cover(sd_pod, aa), (0.04, 0.045, 0.055), 0.20, 0.25)
        cv.paint(cv.cover(np.abs(sd_pod) - 0.004, aa), (0.28, 0.30, 0.34), 0.28, 0.55)
    # Paint subtle individual unlit outer LED dots inside the inner headlamp bars (matching 91003.jpg's 6 unlit + 4 lit dots!)
    for dot_x in (-0.54, -0.49, -0.44, -0.39, -0.34, 0.36, 0.41, 0.46, 0.51, 0.56):
        sd_dot = np.hypot(X - dot_x, V - 3.355) - 0.015
        cv.paint(cv.cover(sd_dot, aa), (0.36, 0.40, 0.44), 0.18, 0.45)

    # Subtle recessed step-bar brackets under right windscreen on royal blue (visible in 91003.jpg!)
    for hx in (0.24, 0.56, 0.88):
        sd_step = _rr(X, V, hx - 0.10, hx + 0.10, 1.66, 1.695, 0.006)
        cv.paint(cv.cover(sd_step, aa), (0.02, 0.04, 0.22), 0.30, 0.2)

    return cv


def _load(name):
    path = os.path.join(SIGNS, name)
    return bpy.data.images.load(path) if os.path.exists(path) else None


def add_materials(m, tex_dir):
    os.makedirs(tex_dir, exist_ok=True)
    m.add('t9_alum', '#c2c7cc', metallic=0.84, roughness=0.26)
    m.add('t9_jamb', '#b4b9be', metallic=0.82, roughness=0.28)
    m.add('t9_roof', '#c4c7cc', metallic=0.35, roughness=0.52)       # clean light pearl-silver roof (91003.jpg)
    m.add('t9_white', '#eaedf0', metallic=0.06, roughness=0.24)      # pure pearl-white boat-prow skirt fins!
    m.add('t9_under', '#222428', roughness=0.85)
    m.add('t9_sill', '#b4b8bc', metallic=0.90, roughness=0.36)
    m.add('t9_chrome', '#e0e4e8', metallic=1.0, roughness=0.12)
    m.add('t9_black', '#0c0d10', roughness=0.42)
    m.add('t9_rubber', '#18191c', roughness=0.78)
    m.add('t9_plate', '#a9aba9', metallic=0.2, roughness=0.6)
    m.add('t9_bellows', '#2c2c2e', roughness=0.80)
    m.add('t9_skirt_bar', '#54585e', metallic=0.35, roughness=0.50)  # dark-grey horizontal center bar between white fins
    m.add('t9_head', '#f4f9ff', metallic=0.30, roughness=0.08)       # bright crisp white top-brow LED lightbars
    m.add('t9_tail', '#6c080e', roughness=0.18)                      # outer top-brow red LED taillamp clusters
    m.add('t9_sidelamp', '#8f1f1b', roughness=0.25)
    m.add('t9_letter', '#eef4ff', roughness=0.32)
    m.mats['kb_frame'] = m.add('t9_frame', '#3a3a3c', metallic=0.3, roughness=0.5)
    m.mats['kb_bellows'] = m.mats['t9_bellows']
    halves = [paint_side(kind) for kind in ('cab', 'middle')]
    cv = Canvas(Body.SIDE_UV, halves[0].w, 2 * halves[0].h)
    cv.rgb = np.concatenate([c.rgb for c in halves], axis=0)
    cv.rough = np.concatenate([c.rough for c in halves], axis=0)
    cv.metal = np.concatenate([c.metal for c in halves], axis=0)
    img, mr = cv.image('t9_side', os.path.join(tex_dir, 'side.png'))
    m.mats['t9_side'] = BD.textured_material('t9_side', img, mr)
    cv = paint_face(Body('cab'))
    img, mr = cv.image('t9_face', os.path.join(tex_dir, 'face.png'))
    m.mats['t9_face'] = BD.textured_material('t9_face', img, mr)
    boxes = {}
    pieces = [(k, _load(k + '.png')) for k in ('led_front', 'led_side')]
    if all(im is not None for _, im in pieces):
        im, b = BD._atlas('t9_led', pieces, os.path.join(tex_dir, 'led.png'))
        T30._emissive(m, 't9_led', im)
        boxes.update(b)
    p = os.path.join(SIGNS, 'numbers.json')
    if os.path.exists(p):
        with open(p) as f:
            boxes['_numbers'] = json.load(f)
    return boxes


def build(part, kind):
    Body(kind).build(part)
    T50.form_roof(part, ROOF, (CAB_JOIN, CAB_ROOF) if kind == 'cab' else None)
    for v in part.bm.verts:
        if v.co.z > 3.42:
            v.co.z = crossfall(v.co.x, v.co.z)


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
            part.face_uv(pts, mat, uvs, out=(0, -0.05, 1))


def _fan_on_face(part, mat, outline, lift):
    cx = sum(p[0] for p in outline) / len(outline)
    cy = sum(p[1] for p in outline) / len(outline)
    c = _on_face(cx, cy, lift)
    n = len(outline)
    for k in range(n):
        a, b = outline[k], outline[(k + 1) % n]
        part.face_uv([c, _on_face(*a, lift), _on_face(*b, lift)], mat, [(0, 0)] * 3, smooth=False, out=(0, -0.05, 1))


def cab_fittings(part, boxes, number):
    # Right-windscreen unified full-colour LED ('急行 東上線') directly above the right driver pane (91003.jpg!)
    if 'led_front' in boxes:
        _quad_on_face(part, 't9_led', 0.12, 1.04, 2.98, 3.21, boxes['led_front'], 0.006)
    # SIGNATURE TOP-MOUNTED 4-CLUSTER MULTI-DOT LED LIGHTBAR (y = 3.33..3.38 — ZERO lower lamps!):
    # Inner white LED headlamp clusters (4 bright LED dots per side right near center, matching 90001.jpg & 91003.jpg!)
    for s in (-1, 1):
        hx0, hx1 = sorted((s * 0.08, s * 0.30))
        _fan_on_face(part, 't9_head', _rr_outline(hx0, hx1, 3.33, 3.385, 0.012), 0.012)
        # Outer red LED taillamp clusters (x = ±0.76..1.02)
        tx0, tx1 = sorted((s * 0.76, s * 1.02))
        _fan_on_face(part, 't9_tail', _rr_outline(tx0, tx1, 3.33, 3.385, 0.012), 0.012)
    # Single diagonal wiper parked on lower-right of right windscreen (matching 91003.jpg!)
    px, py = 0.88, 1.88
    tx, ty = 0.38, 2.34
    z0 = face_z(px, py)
    part.cylinder('t9_black', (px, py, z0 + 0.016), 0.018, 0.032, axis='z', segments=10)
    part.beam('t9_black', (px, py, z0 + 0.032), (tx, ty, face_z(tx, ty) + 0.028), 0.014, 0.012)
    # Crisp white car number ('91003' / '90003') at upper-left of deep Royal Blue lower half (90001.jpg & 91003.jpg!)
    tris, size = T30.number_tris(boxes, number)
    if tris:
        sx = 0.34 / size[0]
        for t in tris:
            part.face_uv([_on_face(-1.08 + x * sx, 1.78 + y * 0.68, 0.006) for x, y in t], 't9_letter', [(0, 0)] * 3,
                         smooth=False, out=(0, -0.05, 1))


def side_fittings(part, boxes, kind, number):
    cab = kind == 'cab'
    for side in (-1, 1):
        x = side * HW
        zc, yc, w, h = SIDE_SIGN
        if 'led_side' in boxes:
            u0, v0, u1, v1 = boxes['led_side']
            part.box('t9_black', *sorted((x - side * 0.004, x + side * 0.010)), yc - h / 2 - 0.018, yc + h / 2 + 0.018,
                     zc - w / 2 - 0.022, zc + w / 2 + 0.022, bevel=0.005, segments=1)
            xs = x + side * 0.0115
            for i in range(4):
                za, zb = zc - w / 2 + w * i / 4, zc - w / 2 + w * (i + 1) / 4
                pts = [(xs, yc - h / 2, za), (xs, yc - h / 2, zb), (xs, yc + h / 2, zb), (xs, yc + h / 2, za)]
                uvs = [(u0 + (u1 - u0) * ((1 - (p[2] - (zc - w / 2)) / w) if side > 0 else ((p[2] - (zc - w / 2)) / w)),
                        v0 + (v1 - v0) * (p[1] - (yc - h / 2)) / h) for p in pts]
                part.face_uv(pts, 't9_led', uvs, out=(side, 0, 0))
        lz, ly, lr = SIDE_LAMP
        lz *= -side
        part.box('t9_alum', *sorted((x, x + side * 0.012)), ly - lr - 0.010, ly + lr + 0.010, lz - lr - 0.010, lz + lr + 0.010, bevel=0.005, segments=1)
        part.cylinder('t9_sidelamp', (x + side * 0.017, ly, lz), lr, 0.012, axis='x', segments=14)
        for zd in DOORS:
            part.box('t9_sill', *sorted((x - side * 0.025, x + side * 0.010)), BOTTOM - 0.02, SILL + 0.003, zd - DOOR_W / 2 - 0.025, zd + DOOR_W / 2 + 0.025)
    if cab:
        cz0, cz1, cy0, cy1 = CREW_DOOR
        for side in (-1, 1):
            x = side * HW
            part.cylinder('t9_chrome', (x + side * 0.042, 1.90, cz0 - 0.07), 0.011, 1.25, axis='y', segments=10)
            part.box('t9_sill', *sorted((x - side * 0.09, x + side * 0.025)), 0.70, 0.74, cz0 + 0.06, cz1 - 0.06, bevel=0.005, segments=1)

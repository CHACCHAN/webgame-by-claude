"""
Body shell of the Tobu 80000 series (東武80000系, 2025 東武アーバンパークライン / TOBU URBAN PARK LINE).

Photo-matched against Wikimedia Commons photographs (81502, 81501, 81505, 85501/85502/85503 head-on lineup):
- Kinki Sharyo smooth satin aluminum 20 m × 2,770 mm body with ZERO waist stripes: ONLY the upper roof cantrail
  Future Blue (#0062d6) over thin Bright Lime-Green (#6cc420) band, with silver-bezel side LED embedded inside it.
- Faceted 3D aerodynamic nose: sharp vertical Future Blue side pillars tapering slightly toward roof, sleek rounded
  Future Blue roof brow, asymmetric 2-pane black windscreen (left emergency exit door + right wide driver pane with
  single diagonal wiper), HIGH-MOUNTED top-visor LED headlamps (outer) & red taillamps (inner) flanking the centered
  destination LED, crisp 'TOBU URBAN PARK LINE' + '81501' on the black apron, and the signature asymmetric Future Blue
  + Bright Lime-Green diagonal wedges above bright metallic silver lower nose & recessed horizontal silver bumper beam.
Material prefix `t8_`.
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
BOTTOM = 0.96
EAVE = 3.34
SHOULDER = 0.30
ROOF = 3.620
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
FACE_Z = 9.96           # forward-jutting chin peak near y = 1.44
CAB_JOIN = 9.20
R_SIDE, R_TOP = 0.15, 0.28
CREW_DOOR = (8.58, 9.16, 1.09, 2.89)
SIDE_SIGN = (0.0, 3.16, 0.96, 0.15)
SIDE_LAMP = (-3.60, 3.16, 0.032)

# Photo-matched 80000 series colours (sRGB floats, sampled from 81502 & 85501/02/03 sunlit photos)
ALUM = (0.68, 0.70, 0.72)               # realistic satin brushed aluminum side skin
DOOR_ALUM = (0.76, 0.78, 0.80)          # slightly brighter brushed door leaves
SILVER_NOSE = (0.84, 0.86, 0.88)        # bright metallic silver-white lower nose & bevel cheeks
BUMPER_SILVER = (0.72, 0.74, 0.77)      # horizontal metallic silver bumper bar
FBLUE = (0.00, 0.39, 0.85)              # Tobu Urban Park Line Future Blue (#0063d9)
BGREEN = (0.43, 0.77, 0.13)             # Tobu Urban Park Line Bright Lime-Green (#6ec421)
BLACK = (0.025, 0.028, 0.034)           # deep glossy black front windscreen/apron mask
SIDE_GLASS = (0.080, 0.098, 0.112)
RUBBER = (0.040, 0.042, 0.048)
SASH = (0.14, 0.15, 0.17)

SIGNS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'textures', 'tobu80000')


def half_profile(amp=1.0):
    return T50.Body80000And90000.half_profile(amp)


def ring(amp=1.0):
    half = half_profile(amp)
    right = [(-x, y, -nx, ny) for x, y, nx, ny in half]
    return right + list(reversed(half[:-1]))


def skin_height(x, y):
    """81505 at Tone Canal: the rear aerial clears the blue shoulder.
    The 83505 end view fixes the break near |x| = 1.215. A quadratic
    crossfall takes another 49 mm off this point (estimated), blending
    out above the lamp seats and leaving the centre and drip edge fixed.
    """
    drop = (T50.SECTION_CROWN - ROOF) * (x / 1.215) ** 2
    return T50.skin_height(y, ROOF) - drop * K.smoothstep(3.42, T50.SECTION_CROWN, y)


def roof_half():
    return [(x, skin_height(x, y)) for x, y, _nx, _ny in half_profile(1.0)]


def face_z(x, y):
    """Photo-matched Tobu 80000 3D faceted aerodynamic nose (81502.jpg, 85501/02/03.jpg):
    - Gentle aerodynamic horizontal curve across the windscreen & lower nose
    - Raked upper windscreen leaning smoothly back ~18 cm toward the rounded Future Blue roof brow
    - Crisp forward-jutting chin peak near y = 1.44, angling cleanly back to the silver bumper beam (y = 0.96..1.14)"""
    nx = abs(x) / HW
    bulge = 0.13 * (nx ** 1.85)
    # Upper windscreen rake above y = 1.80
    rake_up = 0.17 * max(0.0, y - 1.75) / 1.90
    # Slight forward chin jut at y = 1.44, stepping back below y = 1.44 down to bumper
    chin = 0.035 * max(0.0, 1.0 - abs(y - 1.44) / 0.34)
    lower_tuck = 0.11 * max(0.0, (1.42 - y) / 0.46)
    return FACE_Z - bulge - rake_up + chin - lower_tuck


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


class Body(T50.Body80000And90000):
    FACE_UV = (-2.35, 2.35, 0.94, 3.72)
    # 81505: Future Blue continues around the cantrail right up to the
    # break of slope. The inner edge above the visible tangent is estimated.
    CANTRAIL = 1.215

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
                elif cy >= EAVE and abs(cx) > self.CANTRAIL:
                    # Use the existing solid blue of the side atlas. This
                    # leaves the window UVs, central roof and all names intact.
                    part.face_uv(pts, self.side_mat, [self.side_uv(0, 3.22)] * 4, out=out, smooth=True)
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
                    # 83505, 106975. The blue stops at the silver flashing
                    # (9.686 to 9.705 m). Its outer face leaves the last
                    # 15 mm of the first fillet exposed at the gangway.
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
                if k == 0 and cy > EAVE + 0.08 and abs(c.x) <= self.CANTRAIL:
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
    """Photo-matched Tobu 80000 side (81502.jpg, 81505.jpg, 85501/02/03.jpg):
    100% clean satin brushed aluminum below y=3.00 — ZERO waist stripes, ZERO door bars!
    ONLY the Future Blue + thin Bright Lime-Green roof cantrail band + vertical blue/green cab front corner!"""
    cv = Canvas(Body.SIDE_UV, w, h, metal=0.86)
    U, V = cv.U, cv.V
    cab = kind == 'cab'
    cv.fill(ALUM, 0.28)
    grain = 0.5 + 0.5 * np.sin(V * 360.0) * np.sin(V * 140.0 + 0.7)
    cv.rough = cv.rough + 0.03 * (grain - 0.5)
    z_end = CAB_JOIN + 0.01 if cab else 9.90
    # ONLY the roof-edge band: Future Blue (3.11..3.34) directly over thin Bright Lime-Green (3.01..3.11)!
    cv.paint(cv.cover(np.maximum(np.maximum(3.11 - V, V - 3.34), U - z_end)), FBLUE, 0.24, 0.12)
    cv.paint(cv.cover(np.maximum(np.maximum(3.01 - V, V - 3.11), U - z_end)), BGREEN, 0.26, 0.08)
    # Subtle slim vertical green + blue accent on the very front edge of cab crew door (visible in 81502.jpg!)
    if cab:
        cv.paint(cv.cover(np.maximum(np.maximum(9.15 - U, U - z_end), np.maximum(1.12 - V, V - 3.01))), FBLUE, 0.24, 0.12)
        cv.paint(cv.cover(np.maximum(np.maximum(9.10 - U, U - 9.15), np.maximum(1.12 - V, V - 3.01))), BGREEN, 0.26, 0.08)
    # Bare brushed aluminum passenger doors
    for zd in DOORS:
        z0, z1 = zd - DOOR_W / 2, zd + DOOR_W / 2
        outer = np.maximum(np.maximum(z0 - 0.028 - U, U - z1 - 0.028), np.maximum(SILL - 0.02 - V, V - DOOR_TOP - 0.028))
        cv.paint(cv.cover(outer), DOOR_ALUM, 0.20, 0.92)
        for s in (-1, 1):
            zc = zd + s * DOOR_W / 4
            sd = _rr(U, V, zc - 0.19, zc + 0.19, 1.98, 2.86, 0.048)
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
        sd_open = _rr(U, V, z0, z1, y0, y1, 0.050)
        cv.paint(cv.cover(sd_open), SASH, 0.34, 0.30)
        pane = [(z0 + 0.016, (z0 + z1) / 2 - 0.018), ((z0 + z1) / 2 + 0.018, z1 - 0.016)] if panes == 2 else [(z0 + 0.016, z1 - 0.016)]
        for a, b in pane:
            sd = _rr(U, V, a, b, y0 + 0.016, y1 - 0.016, 0.040)
            T30._window_glass(cv, sd + 0.020, U, V, SIDE_GLASS)
            cv.paint(cv.cover(np.abs(sd + 0.020) - 0.003), RUBBER, 0.55, 0.0)
    if cab:
        cz0, cz1, cy0, cy1 = CREW_DOOR
        sd = _rr(U, V, cz0, cz1, cy0, cy1, 0.032)
        cv.paint(cv.cover(np.abs(sd) - 0.004), (0.14, 0.14, 0.15), 0.55, 0.2)
        sdw = _rr(U, V, cz0 + 0.08, cz1 - 0.08, 1.96, 2.74, 0.042)
        cv.paint(cv.cover(sdw), RUBBER, 0.45, 0.0)
        T30._window_glass(cv, sdw + 0.014, U, V, SIDE_GLASS)
    cv.paint((np.clip((1.08 - V) / 0.10, 0, 1) ** 2 * 0.22).astype(np.float32), (0.38, 0.38, 0.40), 0.6)
    return cv


def paint_face(body, w=2048, h=1440):
    """Photo-matched Tobu 80000 face (85501/85502/85503 head-on & 81502 3/4):
    - Future Blue outer frame + rounded roof brow + cab side wrap
    - Trapezoidal black upper mask with asymmetric 2-pane windscreen (left emergency door + right wide driver pane)
      and top visor strip for high-mounted LED headlamps + red taillamps + centered LED
    - Signature asymmetric Future Blue (left->center) + Bright Lime-Green (center->right) diagonal wedges
      over bright satin metallic silver-white lower nose & horizontal silver bumper beam with dark coupler notch."""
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

    # 1. Base Future Blue outer shell (side pillars + roof brow + cab side wrap!)
    cv.fill(FBLUE, 0.22)
    # Brushed metallic silver lower bumper strip across bottom (y = 0.96..1.14) wrapping around corners
    cv.paint(cv.cover(V - 1.14, aa), BUMPER_SILVER, 0.28, 0.65)
    # Dark central coupler cutout in the silver bumper beam (|x| <= 0.44, y <= 1.14)
    sd_notch = np.maximum(np.abs(X) - 0.44, V - 1.14)
    cv.paint(cv.cover(sd_notch, aa), (0.04, 0.045, 0.052), 0.65, 0.1)

    # 2. Inner face width tapers gently upward (wider bottom, sleek tapered top — look at 85501/02/03!)
    # Outer blue pillars narrow sharply toward bottom outer corners by silver triangular bevel facets!
    # Left & right bevel edges of the inner face:
    # Above y=1.54: half-width tapers from 1.18 at y=1.54 to 1.07 at y=3.36
    # Below y=1.54: silver lower nose expands OUTWARD to ±1.32 at y=1.14 (creating the faceted silver cheek bevels!)
    w_upper = 1.16 - 0.09 * np.clip((V - 1.56) / 1.80, 0.0, 1.0)
    w_silver = 1.16 + 0.17 * np.clip((1.62 - V) / 0.48, 0.0, 1.0)
    # Only paint inner front silver on the front-facing cheek (not wrapping past z = 9.48 on sides!)
    front_zone = 9.42 - Z

    # 3. Bright metallic silver-white lower nose (y = 1.14..1.66 inside w_silver, expanding cleanly into bottom corners)
    sd_silver = np.maximum(np.maximum(np.abs(X) - w_silver, np.maximum(1.14 - V, V - 1.66)), front_zone)
    cv.paint(cv.cover(sd_silver, aa), SILVER_NOSE, 0.22, 0.55)
    # Thin crisp metallic shadow crease along y = 1.14 bumper step
    cv.paint(cv.cover(np.maximum(np.abs(V - 1.145) - 0.008, np.abs(X) - 1.34), aa), (0.20, 0.22, 0.25), 0.5, 0.2)

    # 4. SIGNATURE ASYMMETRIC FUTURE BLUE + BRIGHT LIME-GREEN LOWER WEDGES (traced directly from 85501/02/03.jpg!):
    # Shallow V-bottom of black apron:
    #   Left half  (X <= +0.02): y_black_bot = 1.46 - 0.14 * (X - 0.02) / 1.16  -> (-1.14, 1.60) to (+0.02, 1.46)
    #   Right half (X >  +0.02): y_black_bot = 1.46 + 0.16 * (X - 0.02) / 1.14  -> (+0.02, 1.46) to (+1.16, 1.62)
    y_blk_bot = np.where(X <= 0.02, 1.46 - 0.14 * (X - 0.02) / 1.16, 1.46 + 0.16 * (X - 0.02) / 1.14)

    # Future Blue wedge (viewer's LEFT -> CENTER-RIGHT):
    # Top edge = y_blk_bot; bottom edge slopes down-right from (-1.16, 1.60) -> (-0.50, 1.38) then flat at 1.38 to (+0.48, 1.38)
    y_blue_bot = np.where(X <= -0.50, 1.38 - 0.22 * (X + 0.50) / 0.66, 1.38)
    sd_blue_wedge = np.maximum(
        np.maximum(y_blue_bot - V, V - y_blk_bot),
        np.maximum(-1.18 - X, X - 0.52),
    )
    # Taper blue wedge right-end cleanly along diagonal up to (+0.52, 1.38) -> (+0.02, 1.46)
    y_blue_right = 1.46 - 0.16 * (X - 0.02) / 0.50
    sd_blue_wedge = np.maximum(sd_blue_wedge, V - y_blue_right)
    cv.paint(cv.cover(sd_blue_wedge, aa), FBLUE, 0.22, 0.12)

    # Bright Lime-Green wedge (CENTER -> VIEWER'S RIGHT):
    # Sharp upward-sweeping lime-green triangle from (+0.02, 1.46) -> (+0.50, 1.37) -> (+1.16, 1.62)!
    y_green_bot = np.where(X <= 0.50, 1.46 - 0.09 * (X - 0.02) / 0.48, 1.37 + 0.25 * (X - 0.50) / 0.66)
    sd_green_wedge = np.maximum(
        np.maximum(y_green_bot - V, V - y_blk_bot),
        np.maximum(0.02 - X, X - 1.18),
    )
    cv.paint(cv.cover(sd_green_wedge, aa), BGREEN, 0.24, 0.08)

    # 5. Glossy Black Upper Mask (from y_blk_bot up to y = 3.35, inside tapered w_upper!)
    sd_mask = np.maximum(np.maximum(np.abs(X) - w_upper, y_blk_bot - V), V - 3.35)
    # Softly round top-left and top-right corners of black mask
    top_corner = _rr(X, V, -1.07, 1.07, 1.20, 3.35, 0.12)
    sd_mask = np.where(V > 3.12, np.maximum(sd_mask, top_corner), sd_mask)
    cv.paint(cv.cover(sd_mask, aa), BLACK, 0.09, 0.05)

    # 6. Asymmetric 2-Pane Windscreen (81502 & 85501/02/03 photos!):
    # Left narrow emergency exit door glass (-1.04..-0.54, y=1.96..3.04)
    sd_win_l = _rr(X, V, -1.04, -0.54, 1.96, 3.04, 0.045)
    # Right wide driver panoramic glass (-0.44..+1.04, y=1.98..3.04)
    sd_win_r = _rr(X, V, -0.44, 1.04, 1.98, 3.04, 0.045)
    for sdw in (sd_win_l, sd_win_r):
        a_win = cv.cover(sdw, aa)
        cv.paint(a_win, (0, 0, 0), 0.03, 0.0)
        cv.rgb = cv.rgb + T30._cab_interior(V) * a_win[..., None]
        # Subtle thin grey metallic glass bezel
        cv.paint(cv.cover(np.abs(sdw) - 0.005, aa), (0.14, 0.15, 0.17), 0.35, 0.25)

    # Crisp dark vertical emergency exit door seam running straight down through the silver nose (x = -0.495)!
    sd_seam = np.maximum(np.abs(X + 0.495) - 0.005, np.maximum(1.14 - V, V - 3.08))
    cv.paint(cv.cover(sd_seam, aa), (0.12, 0.13, 0.15), 0.50, 0.1)

    # 7. High-mounted top-visor dark lamp housings flanking the center LED (y = 3.16..3.31)
    for s in (-1, 1):
        lx0, lx1 = sorted((s * 0.64, s * 1.04))
        sd_lp = _rr(X, V, lx0, lx1, 3.16, 3.31, 0.020)
        cv.paint(cv.cover(sd_lp, aa), (0.04, 0.045, 0.055), 0.22, 0.2)
        cv.paint(cv.cover(np.abs(sd_lp) - 0.005, aa), (0.24, 0.26, 0.30), 0.30, 0.45)

    # Subtle silver metallic highlight line along top visor divider (y = 3.09)
    cv.paint(cv.cover(np.maximum(np.abs(V - 3.095) - 0.004, np.abs(X) - 1.06), aa), (0.26, 0.28, 0.32), 0.35, 0.4)

    # Seamlessly composite crisp transparent-RGBA 'TOBU URBAN PARK LINE' wordmark directly onto glossy black apron!
    bp = os.path.join(SIGNS, 'brand_front.png')
    if os.path.exists(bp):
        bim = bpy.data.images.load(bp)
        bw, bh = bim.size[0], bim.size[1]
        arr = np.array(bim.pixels[:], dtype=np.float32).reshape(bh, bw, 4)
        bpy.data.images.remove(bim)
        # Map x in [-1.02, -0.14], y in [1.66, 1.77] into brand RGBA array (bottom-to-top matches Blender pixels!)
        bx0, bx1, by0, by1 = -1.02, -0.14, 1.66, 1.77
        m_in = (X >= bx0) & (X <= bx1) & (V >= by0) & (V <= by1)
        if np.any(m_in):
            ix = np.clip(((X[m_in] - bx0) / (bx1 - bx0) * (bw - 1)).astype(np.int32), 0, bw - 1)
            iy = np.clip(((V[m_in] - by0) / (by1 - by0) * (bh - 1)).astype(np.int32), 0, bh - 1)
            rgba = arr[iy, ix]
            al = rgba[:, 3:4]
            cv.rgb[m_in] = cv.rgb[m_in] * (1.0 - al) + rgba[:, :3] * al
            cv.rough[m_in] = cv.rough[m_in] * (1.0 - al[:, 0]) + 0.25 * al[:, 0]
    return cv


def _load(name):
    path = os.path.join(SIGNS, name)
    return bpy.data.images.load(path) if os.path.exists(path) else None


def add_materials(m, tex_dir):
    os.makedirs(tex_dir, exist_ok=True)
    m.add('t8_alum', '#adb3b8', metallic=0.86, roughness=0.28)
    m.add('t8_jamb', '#9ea4aa', metallic=0.84, roughness=0.30)
    m.add('t8_roof', '#8c9096', metallic=0.45, roughness=0.58)
    m.add('t8_under', '#222428', roughness=0.85)
    m.add('t8_sill', '#a8aeb4', metallic=0.9, roughness=0.36)
    m.add('t8_chrome', '#dcdfe2', metallic=1.0, roughness=0.14)
    m.add('t8_black', '#0b0c0f', roughness=0.42)
    m.add('t8_rubber', '#18191c', roughness=0.78)
    m.add('t8_plate', '#a4a8ac', metallic=0.25, roughness=0.58)
    m.add('t8_bellows', '#2c2c2e', roughness=0.80)
    m.add('t8_skirt', '#b2b8be', metallic=0.30, roughness=0.44)      # smooth light-silver-grey 80000 wedge skirt
    m.add('t8_head', '#f2f7ff', metallic=0.35, roughness=0.10)      # cool-white high-mounted LED headlamps
    m.add('t8_tail', '#68080c', roughness=0.18)                     # high-mounted red LED taillamps (85503 photo)
    m.add('t8_sidelamp', '#8f1f1b', roughness=0.25)
    m.add('t8_letter', '#f2f6ff', roughness=0.32)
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
    pieces = [(k, _load(k + '.png')) for k in ('led_front', 'led_side')]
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
    for v in part.bm.verts:
        if v.co.z > 3.42:
            v.co.z = skin_height(v.co.x, v.co.z)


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
    # Centered unified top full-colour LED ('急行 アーバンパークライン') between the high-mounted lamps
    if 'led_front' in boxes:
        _quad_on_face(part, 't8_led', -0.56, 0.56, 3.15, 3.32, boxes['led_front'], 0.006)
    # HIGH-MOUNTED top-visor LED headlamps (outer ±0.86..1.02) & red taillamps (inner ±0.66..0.82) — ZERO lower lamps!
    for s in (-1, 1):
        hx0, hx1 = sorted((s * 0.86, s * 1.02))
        tx0, tx1 = sorted((s * 0.66, s * 0.82))
        _fan_on_face(part, 't8_head', _rr_outline(hx0, hx1, 3.18, 3.29, 0.016), 0.012)
        _fan_on_face(part, 't8_tail', _rr_outline(tx0, tx1, 3.18, 3.29, 0.016), 0.012)
    # Single diagonal wiper parked on lower-right of the driver windscreen (matching 81502 & 85501/02/03!)
    px, py = 0.44, 1.91
    tx, ty = 0.96, 2.46
    z0 = face_z(px, py)
    part.cylinder('t8_black', (px, py, z0 + 0.016), 0.018, 0.032, axis='z', segments=10)
    part.beam('t8_black', (px, py, z0 + 0.032), (tx, ty, face_z(tx, ty) + 0.028), 0.014, 0.012)
    # White car number ('81501' / '85501') on viewer's RIGHT of the black apron (matching 81502 & 85501/02/03!)
    tris, size = T30.number_tris(boxes, number)
    if tris:
        sx = 0.36 / size[0]
        for t in tris:
            part.face_uv([_on_face(0.64 + x * sx, 1.66 + y * 0.72, 0.006) for x, y in t], 't8_letter', [(0, 0)] * 3,
                         smooth=False, out=(0, 0.15, 1))


def side_fittings(part, boxes, kind, number):
    cab = kind == 'cab'
    for side in (-1, 1):
        x = side * HW
        zc, yc, w, h = SIDE_SIGN
        if 'led_side' in boxes:
            u0, v0, u1, v1 = boxes['led_side']
            # Sleek silver bezel embedded right inside the Future Blue + Bright Green upper band (matching 05.jpg!)
            part.box('t8_alum', *sorted((x - side * 0.004, x + side * 0.010)), yc - h / 2 - 0.022, yc + h / 2 + 0.022,
                     zc - w / 2 - 0.028, zc + w / 2 + 0.028, bevel=0.005, segments=1)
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

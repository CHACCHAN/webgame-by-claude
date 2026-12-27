"""
Body shell of the Tobu 50000 series (東武50000系: 50000型 東上線 / 50050型 伊勢崎線 / 50090型 TJライナー).

Forensically photo-matched against Wikimedia Commons photographs:
  - Tobu 51001, 51002 Kawagoeshi, 50001 Shiki, 51007 (Tojo Line 50000型)
  - 51051F, Tobu57054-Side.jpg (Isesaki Line 50050型, exact pixel-measured pure side)
  - 50090 TJ-Liner 50092, 51094, 51095 platform close-up (50090型 TJライナー)
Key real-world details reproduced with pixel-measured fidelity:
  1. Bright clean satin Hitachi A-train aluminum body (metallic=0.58, stays bright silver day & night!).
  2. Thin, sharp bare silver aluminum front perimeter lip (~9 cm, R_SIDE=0.095, R_TOP=0.175) framing the bold
     black asymmetric 2-pane windscreen + vivid Shuttle Orange lower half (on 50090 TJ: Royal Blue + satin
     silver-white band at top of orange with white '50092' & glowing cyan 'TJライナー' LED).
  3. Two separate chrome-rimmed rounded-rectangle black lamp pods enclosing circular HID/LED projector headlamps
     inside parabolic reflector bowls (inboard) + smoked red taillamps (outboard).
  4. Exact photo-measured side vertical Shuttle Orange blocks (ZERO horizontal roof stripe!):
     - Cab car: wide orange block between crew door & Door 1 (7.96..8.56), FULL 0.66 m WIDE orange number panel
       hugging Door 1 (5.88..6.54, with white car number reading left-to-right on BOTH sides!), crisp 0.34 m
       vertical orange blocks flanking Doors 2 & 3, and FULL 0.66 m WIDE '—TOBU' orange panel hugging Door 4
       (-6.54..-5.88) + rear-end block (-8.48..-8.14).
     - Middle car (Tobu57054-Side.jpg): 0.34 m vertical orange blocks flanking Doors 1-3 + FULL 0.66 m WIDE
       number panel hugging Door 4 (+5.88..+6.54) + front-end block (+8.14..+8.48).
     - 50090 TJ Liner: Royal Blue waist stripe at exact photo height y = 1.72..1.84 directly beneath windows!
Material prefix `t5_`.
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

HW = 1.385              # 2,770 mm Hitachi A-train smooth aluminum body
BOTTOM = 0.98
EAVE = 3.34
SHOULDER = 0.28
SECTION_CROWN = 3.68    # datum of the original shoulder arcs and the face UVs
ROOF = 3.620            # rail to bare skin, see fitdata/tobu
SILL = 1.13
DOOR_TOP = 2.98
DOOR_W = 1.30
DOOR_DEPTH = 0.026
DOORS = (-7.25, -2.42, 2.42, 7.25)
WIN = (1.90, 2.92)
WIN_DEPTH = 0.020
BAYS = (-4.835, 0.0, 4.835)
BAY_W = 1.98
END_WIN = (8.55, 9.18)
TJ_STRIPE = (1.72, 1.84)    # exact photo height directly beneath windows & orange blocks (51094 / 51095)!
GUTTER = 0.010
END = 9.75
END_R = 0.06
FACE_Z = 9.84
CAB_JOIN = 9.36
CAB_BULGE = 0.055
R_SIDE, R_TOP = 0.095, 0.175  # sharp thin silver aluminum perimeter bezel (51001/51007/51051/51094)
CREW_DOOR = (8.64, 9.22, 1.08, 2.90)
SIDE_SIGN = (0.0, 3.12, 0.84, 0.16)
SIDE_LAMP = (-1.10, 3.12, 0.032)

# Photo-matched bright clean satin Hitachi A-train colours (sRGB floats)
ALUMINIUM = (0.86, 0.875, 0.89)          # bright satin silver aluminum (51002 / 57054-Side)
DOOR_ALUM = (0.90, 0.91, 0.92)           # clean brushed aluminum door leaves
ORANGE = (1.00, 0.47, 0.035)             # vivid Tobu 50000 Shuttle Orange (non-metallic vinyl film!)
TJ_BLUE = (0.16, 0.18, 0.54)             # 50090 TJ Liner deep Royal Blue-Indigo (51094 / 51095)
TJ_SILVER = (0.86, 0.875, 0.895)         # 50090 front light silver-white stripe below blue (51094.jpg)
BLACK = (0.024, 0.026, 0.032)
SIDE_GLASS = (0.082, 0.096, 0.108)
RUBBER = (0.038, 0.040, 0.046)
SASH = (0.11, 0.12, 0.135)

SIGNS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'textures', 'tobu50000')


def _roof_geometry(r):
    a = HW - r
    b = EAVE - SECTION_CROWN
    rr = (r * r - a * a - b * b) / (2 * b + 2 * r)
    theta = math.atan2(EAVE - (SECTION_CROWN - rr), a)
    return rr, theta


def half_profile(amp=1.0, *, shoulder=SHOULDER, breaks=TJ_STRIPE):
    pts = []
    for x, y in ((HW - 0.028, BOTTOM), (HW - 0.010, 1.005), (HW - 0.002, 1.035), (HW, 1.07)):
        pts.append((x, y, 1.0, 0.0))
    ys = {SILL, DOOR_TOP, WIN[0], WIN[1], *breaks, EAVE}
    for y in np.arange(1.12, EAVE - 0.02, 0.12):
        if all(abs(y - k) > 0.03 for k in ys):
            ys.add(float(y))
    for y in sorted(ys):
        pts.append((HW, y, 1.0, 0.0))
    g = GUTTER * amp
    for dx, dy in ((g, 0.004), (g, 0.020), (0.3 * g, 0.026)):
        pts.append((HW + dx, EAVE + dy, 1.0, 0.0))
    r = shoulder
    rr, theta = _roof_geometry(r)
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
        pts.append((0.0 if k == nr else x, SECTION_CROWN - rr + rr * math.sin(a), math.cos(a), math.sin(a)))
    return pts


def ring(amp=1.0):
    half = half_profile(amp)
    right = [(-x, y, -nx, ny) for x, y, nx, ny in half]
    return right + list(reversed(half[:-1]))


def skin_height(y, crown):
    """Retain the cantrail and lamp seats. Ease into the new rise over 80 mm,
    then scale linearly to keep the curvature of the broad upper sheet.
    """
    start, blend = 3.42, .08
    h = max(0., y-start)
    rise = h*h/(2*blend) if h < blend else h-blend/2
    return y + (crown-SECTION_CROWN)*rise/(SECTION_CROWN-start-blend/2)


def form_roof(part, crown, cab=None):
    """Form the skin before adding any fittings. This also takes the radiused
    ends with it, preserving UVs and keeping the shoulder continuous at the joints.
    """
    for v in part.bm.verts:
        if v.co.z <= 3.42:
            continue
        height = crown
        if cab is not None:
            join, front = cab
            height += (front-crown)*K.smoothstep(join, join+.30, -v.co.y)
        v.co.z = skin_height(v.co.z, height)


def roof_half():
    return [(x, skin_height(y, ROOF)) for x, y, _nx, _ny in half_profile(1.0)]


def face_z(x, y):
    return FACE_Z - CAB_BULGE * (x / HW) ** 2 - 0.030 * max(0.0, y - 2.0) / 1.65


def corner_radius(y):
    return R_SIDE + (R_TOP - R_SIDE) * K.smoothstep(3.08, 3.52, y)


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
    SIDE_UV = (-9.90, 9.90, 0.95, 3.38)
    FACE_UV = (-2.15, 2.15, 0.95, 3.72)

    def __init__(self, kind):
        self.kind = kind
        self.cab = kind == 'cab'
        self.n = len(ring(1.0))
        self.half = (self.n + 1) // 2
        self.nose = Nose() if self.cab else None
        self.side_mat = 't5_side'

    opening_layout = DOORS, BAYS, BAY_W, END_WIN

    def openings(self):
        doors, bays, width, end = self.opening_layout
        out = []
        for zd in doors:
            out.append((zd - DOOR_W / 2, zd + DOOR_W / 2, SILL, DOOR_TOP, DOOR_DEPTH, 'door'))
        for zb in bays:
            out.append((zb - width / 2, zb + width / 2, WIN[0], WIN[1], WIN_DEPTH, 'win'))
        out.append((-end[1], -end[0], WIN[0], WIN[1], WIN_DEPTH, 'win'))
        if not self.cab:
            out.append((end[0], end[1], WIN[0], WIN[1], WIN_DEPTH, 'win'))
        return out

    def side_uv(self, z, y):
        u0, u1, v0, v1 = self.SIDE_UV
        return ((z - u0) / (u1 - u0), ((y - v0) / (v1 - v0) + (0.0 if self.cab else 1.0)) / 2)

    def face_uv(self, u, y):
        u0, u1, v0, v1 = self.FACE_UV
        return ((u - u0) / (u1 - u0), (y - v0) / (v1 - v0))

    @staticmethod
    def zone(x, y):
        return 't5_roof' if y > EAVE + 0.03 else 't5_alum'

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
                     't5_under', [(0, 0)] * 4, smooth=False, out=(0, -1, 0))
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
            part.face_uv(pts, 't5_alum', [(0, 0)] * len(pts), smooth=False, out=(0, 0, sign))
        b0, b1 = cols[0], cols[self.n - 1]
        for k in range(steps):
            part.face_uv([b0[k], b1[k], b1[k + 1], b0[k + 1]], 't5_under', [(0, 0)] * 4, smooth=False, out=(0, -1, 0))
        BD.bellows(part, z_end, sign, half_gap=0.25, w=1.10, y0=1.13, y1=3.05)
        for s in (-1, 1):
            part.box('t5_plate', *sorted((s * 0.98, s * 1.30)), 1.12, 2.32, *sorted((z_end, z_end + sign * 0.235)), bevel=0.01, segments=1)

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
                    part.face_uv(pts, 't5_roof', [(0, 0)] * 4, out=c - out_c)
                    continue
                uvs = [(u_col[i][k], pts[0][1]), (u_col[i + 1][k], pts[1][1]), (u_col[i + 1][k + 1], pts[2][1]), (u_col[i][k + 1], pts[3][1])]
                part.face_uv(pts, 't5_face', [self.face_uv(u, v) for u, v in uvs], out=c - out_c)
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
                part.face_uv(pts, 't5_face', [self.face_uv(u, v) for u, v in uvs], out=(0, 0.25, 1))
        bottom = nose.full_row(0)
        c = (0.0, BOTTOM, CAB_JOIN)
        prev = bottom[0]
        for p in bottom[1:]:
            q = (p[0], BOTTOM, p[2])
            if (Vector(q) - Vector(prev)).length > 1e-7:
                part.face_uv([c, prev, q], 't5_under', [(0, 0)] * 3, smooth=False, out=(0, -1, 0))
            prev = q

    def opening(self, part, z0, z1, y0, y1, depth, kind, side):
        x0 = side * HW
        x1 = side * (HW - depth)
        sweep = [y for x, y, _, _ in ring(1.0)[self.half - 1:] if abs(x - HW) < 0.005 and y0 - 1e-6 <= y <= y1 + 1e-6]
        ys = sorted(set([y0, y1] + sweep))
        jamb = 't5_jamb'
        for zj, facing in ((z0, 1), (z1, -1)):
            for ya, yb in zip(ys[:-1], ys[1:]):
                part.face_uv([(x0, ya, zj), (x0, yb, zj), (x1, yb, zj), (x1, ya, zj)], jamb, [(0, 0)] * 4, smooth=False, out=(0, 0, facing))
        part.face_uv([(x0, y1, z0), (x0, y1, z1), (x1, y1, z1), (x1, y1, z0)], jamb, [(0, 0)] * 4, smooth=False, out=(0, -1, 0))
        part.face_uv([(x0, y0, z0), (x0, y0, z1), (x1, y0, z1), (x1, y0, z0)], 't5_sill' if kind == 'door' else jamb, [(0, 0)] * 4,
                     smooth=False, out=(0, 1, 0))
        yl = sorted(set([y0, y1] + [y for y in (TJ_STRIPE[0], TJ_STRIPE[1], 2.0, 2.88) if y0 < y < y1]))
        zl = [z0, (z0 + z1) / 2, z1] if kind == 'door' else [z0, z1]
        for ya, yb in zip(yl[:-1], yl[1:]):
            for za, zb in zip(zl[:-1], zl[1:]):
                pts = [(x1, ya, za), (x1, yb, za), (x1, yb, zb), (x1, ya, zb)]
                part.face_uv(pts, self.side_mat, [self.side_uv(p[2], p[1]) for p in pts], smooth=False, out=(side, 0, 0))


class Body80000And90000(Body):
    """80000 and 90000 used the section and opening grid from 23b01d11.
    Preserve those cuts when the 50000 livery or its side panels change.
    These are mesh boundaries, distinct from the painted window outlines.
    """
    opening_layout = ((-7.23, -2.41, 2.41, 7.23), (-4.82, 0., 4.82), 2.04, (8.55, 9.15))

    @staticmethod
    def half_profile(amp):
        return half_profile(amp, shoulder=.30, breaks=(1.54, 1.66))


def paint_side(kind, variant='tojo', w=4096, h=512):
    """Exact pixel-measured Tobu 50000 / 50050 / 50090 side livery (51002.jpg, 50001.jpg, 57054-Side.jpg, 51094/51095.jpg):
    - Bright clean satin aluminum skin (metallic=0.58, bright silver day & night!)
    - Cab car: wide orange block between crew door & Door 1 (7.96..8.56), FULL 0.66 m WIDE orange panel hugging
      Door 1 (5.88..6.54, carrying white car number decal!), 0.34 m vertical orange blocks flanking Doors 2 & 3,
      FULL 0.66 m WIDE orange '—TOBU' panel hugging Door 4 (-6.54..-5.88), and rear-end block (-8.48..-8.14).
    - Middle car: 0.34 m vertical orange blocks flanking Doors 1-3 + FULL 0.66 m WIDE orange number panel hugging
      Door 4 (+5.88..+6.54) + front-end block (+8.14..+8.48).
    - 50090 TJ Liner: crisp Royal Blue waist stripe at y = 1.72..1.84 directly beneath windows & orange blocks."""
    cv = Canvas(Body.SIDE_UV, w, h, metal=0.58)
    U, V = cv.U, cv.V
    cab = kind == 'cab'
    cv.fill(ALUMINIUM, 0.28)
    grain = 0.5 + 0.5 * np.sin(V * 280.0) * np.sin(V * 97.0 + 0.6)
    cv.rough = cv.rough + 0.025 * (grain - 0.5)
    z_end = CAB_JOIN + 0.01 if cab else 9.90

    y0, y1 = WIN
    if cab:
        blocks = [
            # Rear end behind Door 4 (-8.48..-8.14)
            (-8.48, -8.14),
            # WIDE rear door '—TOBU' orange block hugging Door 4 (-6.54..-5.88, matching 51002.jpg & 51095.jpg!)
            (-6.54, -5.88),
            # Flanking Door 3 (-2.42) & Door 2 (+2.42) — exact pixel-measured 0.34 m vertical Shuttle Orange blocks
            (-3.76, -3.42),
            (-1.41, -1.07),
            (1.07, 1.41),
            (3.42, 3.76),
            # FULL WIDE front-door car-number orange block hugging Door 1 (+5.88..+6.54, matching 51001/51002/50001/51007/51094!)
            (5.88, 6.54),
            # WIDE front orange block between Door 1 and Crew Door (+7.96..+8.56, matching 51002/50001/51007/51094!)
            (7.96, 8.56),
        ]
    else:
        blocks = [
            (-8.48, -8.14),
            (-6.22, -5.88),
            (-3.76, -3.42),
            (-1.41, -1.07),
            (1.07, 1.41),
            (3.42, 3.76),
            # FULL WIDE number block hugging Door 4 (+5.88..+6.54, exact Tobu57054-Side.jpg Orange #7!)
            (5.88, 6.54),
            (8.14, 8.48),
        ]
    for za, zb in blocks:
        blk = np.maximum(np.maximum(za - U, U - zb), np.maximum(y0 - V, V - y1))
        cv.paint(cv.cover(blk), ORANGE, 0.22, 0.0)

    # 50090 TJ Liner: continuous Royal Blue waist pinstripe directly beneath windows (y=1.72..1.84, stopping at doors!)
    if variant == 'tj':
        cv.paint(cv.cover(np.maximum(np.maximum(TJ_STRIPE[0] - V, V - TJ_STRIPE[1]), U - z_end)), TJ_BLUE, 0.26, 0.04)

    # Bare satin aluminum passenger doors (cleanly interrupting TJ stripe)
    for zd in DOORS:
        z0, z1 = zd - DOOR_W / 2, zd + DOOR_W / 2
        outer = np.maximum(np.maximum(z0 - 0.028 - U, U - z1 - 0.028), np.maximum(SILL - 0.02 - V, V - DOOR_TOP - 0.028))
        cv.paint(cv.cover(outer), DOOR_ALUM, 0.20, 0.64)
        for s in (-1, 1):
            zc = zd + s * DOOR_W / 4
            sd = _rr(U, V, zc - 0.19, zc + 0.19, 1.96, 2.86, 0.045)
            cv.paint(cv.cover(sd), RUBBER, 0.45, 0.0)
            T30._window_glass(cv, sd + 0.015, U, V, SIDE_GLASS)
        inside = np.maximum(np.maximum(z0 - U, U - z1), np.maximum(SILL - V, V - DOOR_TOP))
        for zl, wl in ((zd, 0.014), (z0 + 0.006, 0.010), (z1 - 0.006, 0.010)):
            cv.paint(cv.cover(np.maximum(np.abs(U - zl) - wl / 2, inside)), RUBBER, 0.55, 0.0)

    # Passenger windows with dark anodized frames & realistic horizontal sash bar (Tobu57054-Side.jpg / 51002.jpg)
    wins = [(zb - BAY_W / 2, zb + BAY_W / 2, 2) for zb in BAYS] + [(-END_WIN[1], -END_WIN[0], 1)]
    if not cab:
        wins.append((END_WIN[0], END_WIN[1], 1))
    for z0, z1, panes in wins:
        sd_open = _rr(U, V, z0, z1, y0, y1, 0.045)
        cv.paint(cv.cover(sd_open), SASH, 0.34, 0.25)
        pane = [(z0 + 0.015, (z0 + z1) / 2 - 0.016), ((z0 + z1) / 2 + 0.016, z1 - 0.015)] if panes == 2 else [(z0 + 0.015, z1 - 0.015)]
        for a, b in pane:
            sd = _rr(U, V, a, b, y0 + 0.015, y1 - 0.015, 0.036)
            T30._window_glass(cv, sd + 0.018, U, V, SIDE_GLASS)
            cv.paint(cv.cover(np.abs(sd + 0.018) - 0.003), RUBBER, 0.52, 0.0)
            bar = np.maximum(np.abs(V - 2.60) - 0.011, sd + 0.018)
            cv.paint(cv.cover(bar), SASH, 0.36, 0.25)

    # Crew door (recessed stainless frame + tall narrow window matching 51002.jpg!)
    if cab:
        cz0, cz1, cy0, cy1 = CREW_DOOR
        sd = _rr(U, V, cz0, cz1, cy0, cy1, 0.028)
        cv.paint(cv.cover(np.abs(sd) - 0.006), (0.16, 0.17, 0.18), 0.50, 0.2)
        sdw = _rr(U, V, cz0 + 0.09, cz1 - 0.09, 1.94, 2.78, 0.036)
        cv.paint(cv.cover(sdw), RUBBER, 0.45, 0.0)
        T30._window_glass(cv, sdw + 0.014, U, V, SIDE_GLASS)

    cv.paint((np.clip((1.06 - V) / 0.10, 0, 1) ** 2 * 0.20).astype(np.float32), (0.42, 0.42, 0.44), 0.6)
    return cv


def paint_face(body, variant='tojo', w=2048, h=1440):
    """Photo-exact Tobu 50000 / 50050 / 50090 front face (50001.jpg, 51001.jpg, 51007.jpg, 51051F.JPG, 51094.jpg):
    Thin sharp bare silver aluminum perimeter frame (~9 cm) wrapping all 4 sides around bold glossy black
    asymmetric 2-pane windscreen & vivid Shuttle Orange lower nose with chrome-rimmed twin black lamp pods."""
    nose = body.nose
    cv = Canvas(Body.FACE_UV, w, h, metal=0.56)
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

    # Bright satin bare aluminum outer perimeter frame (wraps all 4 sides cleanly!)
    cv.fill(ALUMINIUM, 0.26)

    # Bold wide recessed inner face leaving a crisp ~9 cm bare silver outer border (matches 50001/51007/51094!)
    # Stay strictly on front plane (Z > 9.54) so top corners never bleed onto curved roof shoulder!
    bot_y = 1.07 + 0.10 * (1.0 - np.clip((np.abs(X) - 0.36) / 0.10, 0.0, 1.0))
    sd_inner = np.maximum(_rr(X, V, -1.255, 1.255, 1.07, 3.44, 0.16), 9.56 - Z)
    sd_inner = np.maximum(sd_inner, bot_y - V)

    # Lower half (y <= 1.89): VIVID SHUTTLE ORANGE (non-metallic!)
    sd_lower = np.maximum(sd_inner, V - 1.89)
    cv.paint(cv.cover(sd_lower, aa), ORANGE, 0.20, 0.0)

    # Upper half (y >= 1.89): DEEP GLOSSY BLACK
    sd_upper = np.maximum(sd_inner, 1.89 - V)
    cv.paint(cv.cover(sd_upper, aa), BLACK, 0.09, 0.04)

    # Crisp metallic-silver dark bevel rim around inner recessed face
    cv.paint(cv.cover(np.abs(sd_inner) - 0.008, aa), (0.12, 0.13, 0.15), 0.32, 0.35)

    # 50090 TJ Liner: Royal Blue band (1.77..1.89) + light satin silver-white band (1.67..1.77) matching 51094.jpg!
    if variant == 'tj':
        cv.paint(cv.cover(np.maximum(sd_inner, np.maximum(1.77 - V, V - 1.89)), aa), TJ_BLUE, 0.24, 0.04)
        cv.paint(cv.cover(np.maximum(sd_inner, np.maximum(1.67 - V, V - 1.77)), aa), TJ_SILVER, 0.24, 0.25)

    # Asymmetric 2-pane black windscreen (left narrow emergency door + right wide driver pane)
    sd_wleft = _rr(X, V, -1.19, -0.64, 2.02, 3.31, 0.055)
    a_wl = cv.cover(sd_wleft, aa)
    cv.paint(a_wl, (0, 0, 0), 0.03, 0.0)
    cv.rgb = cv.rgb + T30._cab_interior(V) * a_wl[..., None]
    cv.paint(cv.cover(np.abs(sd_wleft) - 0.006, aa), (0.16, 0.17, 0.19), 0.35, 0.30)

    sd_wright = _rr(X, V, -0.50, 1.19, 2.02, 3.04, 0.05)
    a_wr = cv.cover(sd_wright, aa)
    cv.paint(a_wr, (0, 0, 0), 0.03, 0.0)
    cv.rgb = cv.rgb + T30._cab_interior(V) * a_wr[..., None]
    cv.paint(cv.cover(np.abs(sd_wright) - 0.006, aa), (0.16, 0.17, 0.19), 0.35, 0.30)

    # Crisp dark emergency door vertical seam running straight down through orange panel (x = -0.575)
    em_seam = np.maximum(np.abs(X + 0.575) - 0.005, np.maximum(sd_inner, V - 3.38))
    cv.paint(cv.cover(em_seam, aa), (0.14, 0.12, 0.10), 0.45, 0.1)

    # TWO SEPARATE chrome-rimmed rounded-rectangle black lamp pods (51001/51007/51051/51094!)
    for s in (-1, 1):
        ax0, ax1 = sorted((s * 0.65, s * 1.18))
        sd_pod = _rr(X, V, ax0, ax1, 1.19, 1.47, 0.045)
        cv.paint(cv.cover(sd_pod, aa), BLACK, 0.12, 0.08)
        # Bright metallic chrome outer bezel around each black lamp housing!
        cv.paint(cv.cover(np.abs(sd_pod) - 0.010, aa), (0.52, 0.54, 0.58), 0.22, 0.75)
        # Subtle dark-chrome circular reflector bowl surrounding the inboard HID/LED projector headlamp
        sd_bowl = np.hypot(X - s * 0.80, V - 1.335) - 0.088
        cv.paint(cv.cover(np.abs(sd_bowl) - 0.008, aa), (0.38, 0.40, 0.44), 0.20, 0.70)

    return cv


def _load(name):
    path = os.path.join(SIGNS, name)
    return bpy.data.images.load(path) if os.path.exists(path) else None


def add_materials(m, tex_dir, variant='tojo'):
    os.makedirs(tex_dir, exist_ok=True)
    m.add('t5_alum', '#d8dce0', metallic=0.58, roughness=0.28)
    m.add('t5_jamb', '#c4c8cc', metallic=0.60, roughness=0.28)
    m.add('t5_roof', '#9a9ea2', metallic=0.40, roughness=0.56)
    m.add('t5_under', '#242426', roughness=0.85)
    m.add('t5_sill', '#b8bcc0', metallic=0.75, roughness=0.34)
    m.add('t5_chrome', '#e2e5e8', metallic=1.0, roughness=0.12)
    m.add('t5_black', '#0c0d0f', roughness=0.42)
    m.add('t5_rubber', '#18181a', roughness=0.80)
    m.add('t5_plate', '#b0b4b8', metallic=0.25, roughness=0.56)
    m.add('t5_bellows', '#2c2c2e', roughness=0.80)
    m.add('t5_head', '#fff8e8', metallic=0.30, roughness=0.08)
    m.add('t5_tail', '#54080c', roughness=0.18)
    m.add('t5_sidelamp', '#b01818', roughness=0.22)
    m.add('t5_letter', '#f2f4f8' if variant == 'tj' else '#141518', roughness=0.32)
    m.add('t5_skirt', '#7e8388', metallic=0.28, roughness=0.48)
    m.mats['kb_frame'] = m.add('t5_frame', '#3a3a3c', metallic=0.3, roughness=0.5)
    m.mats['kb_bellows'] = m.mats['t5_bellows']

    halves = [paint_side(kind, variant) for kind in ('cab', 'middle')]
    cv = Canvas(Body.SIDE_UV, halves[0].w, 2 * halves[0].h)
    cv.rgb = np.concatenate([c.rgb for c in halves], axis=0)
    cv.rough = np.concatenate([c.rough for c in halves], axis=0)
    cv.metal = np.concatenate([c.metal for c in halves], axis=0)
    img, mr = cv.image('t5_side', os.path.join(tex_dir, 'side.png'))
    m.mats['t5_side'] = BD.textured_material('t5_side', img, mr)

    cv = paint_face(Body('cab'), variant)
    img, mr = cv.image('t5_face', os.path.join(tex_dir, 'face.png'))
    m.mats['t5_face'] = BD.textured_material('t5_face', img, mr)

    boxes = {}
    suf = '' if variant == 'tojo' else '_' + variant
    pieces = [(k, _load(k + suf + '.png')) for k in ('led_type', 'led_dest', 'led_side')]
    if all(im is not None for _, im in pieces):
        im, b = BD._atlas('t5_led', pieces, os.path.join(tex_dir, 'led.png'))
        T30._emissive(m, 't5_led', im)
        boxes.update(b)

    # Non-emissive crisp side orange-panel decals (car number & '—TOBU' mark, reading left-to-right on BOTH sides!)
    num_cab, num_mid = {
        'tojo': ('51007', '52007'),
        'isesaki': ('51051', '52051'),
        'tj': ('50092', '52092'),
    }[variant]
    d_pieces = [(k, _load(f)) for k, f in (('num_cab', f'side_num_{num_cab}.png'), ('num_mid', f'side_num_{num_mid}.png'), ('tobu', 'side_tobu.png'))]
    if all(im is not None for _, im in d_pieces):
        dim, db = BD._atlas('t5_decal', d_pieces, os.path.join(tex_dir, 'decal.png'))
        mat = bpy.data.materials.new('t5_decal')
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = nt.nodes['Principled BSDF']
        bsdf.inputs['Roughness'].default_value = 0.22
        bsdf.inputs['Metallic'].default_value = 0.0
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = dim
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
        m.mats['t5_decal'] = mat
        boxes.update(db)

    p = os.path.join(SIGNS, 'numbers.json')
    if os.path.exists(p):
        with open(p) as f:
            boxes['_numbers'] = json.load(f)
    return boxes


def build(part, kind):
    Body(kind).build(part)
    form_roof(part, ROOF)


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


def cab_fittings(part, boxes, number, variant='tojo'):
    if 'led_type' in boxes:
        _quad_on_face(part, 't5_led', -0.44, 0.12, 3.09, 3.30, boxes['led_type'], 0.005)
    if 'led_dest' in boxes:
        _quad_on_face(part, 't5_led', 0.16, 0.98, 3.08, 3.31, boxes['led_dest'], 0.005)
    # Compact round/oval HID/LED projector headlamp (inboard) + smoked red taillamp (outboard) inside each dark pod
    for s in (-1, 1):
        hx0, hx1 = sorted((s * 0.73, s * 0.87))
        tx0, tx1 = sorted((s * 0.94, s * 1.10))
        _fan_on_face(part, 't5_head', _rr_outline(hx0, hx1, 1.28, 1.39, 0.045), 0.010)
        _fan_on_face(part, 't5_tail', _rr_outline(tx0, tx1, 1.28, 1.39, 0.024), 0.010)
    # Parallel horizontal wipers resting on lower windscreen sill
    for px, tx in ((0.18, -0.46), (0.88, 0.24)):
        py, ty = 1.98, 2.13
        z0 = face_z(px, py)
        part.cylinder('t5_black', (px, py, z0 + 0.016), 0.018, 0.032, axis='z', segments=10)
        part.beam('t5_black', (px, py, z0 + 0.032), (tx, ty, face_z(tx, ty) + 0.026), 0.013, 0.012)
    # Front car number: black on upper-left of orange panel (50000/50050), white inside royal-blue band (50090 TJ)!
    tris, size = T30.number_tris(boxes, number)
    if tris:
        sx = 0.36 / size[0]
        ny = 1.785 if variant == 'tj' else 1.72
        for t in tris:
            part.face_uv([_on_face(-1.14 + x * sx, ny + y * 0.68, 0.005) for x, y in t], 't5_letter', [(0, 0)] * 3,
                         smooth=False, out=(0, 0.15, 1))


def side_fittings(part, boxes, kind, number):
    cab = kind == 'cab'
    # Crisp white car-number & '—TOBU' decals over the wide door-adjacent orange blocks (oriented left-to-right on BOTH sides!)
    decals = []
    if cab:
        if 'num_cab' in boxes:
            decals.append(('num_cab', 5.88, 6.54, WIN[0], WIN[1]))
        if 'tobu' in boxes:
            decals.append(('tobu', -6.54, -5.88, WIN[0], WIN[1]))
    else:
        if 'num_mid' in boxes:
            decals.append(('num_mid', 5.88, 6.54, WIN[0], WIN[1]))
    for key, z0, z1, y0, y1 in decals:
        u0, v0, u1, v1 = boxes[key]
        for side in (-1, 1):
            x = side * (HW + 0.0025)
            pts = [(x, y0, z0), (x, y0, z1), (x, y1, z1), (x, y1, z0)]
            ua, ub = (u0, u1) if side < 0 else (u1, u0)
            uvs = [(ua, v0), (ub, v0), (ub, v1), (ua, v1)]
            part.face_uv(pts, 't5_decal', uvs, smooth=False, out=(side, 0, 0))

    for side in (-1, 1):
        x = side * HW
        zc, yc, w, h = SIDE_SIGN
        if 'led_side' in boxes:
            u0, v0, u1, v1 = boxes['led_side']
            part.box('t5_black', *sorted((x - side * 0.004, x + side * 0.010)), yc - h / 2 - 0.018, yc + h / 2 + 0.018,
                     zc - w / 2 - 0.022, zc + w / 2 + 0.022, bevel=0.005, segments=1)
            xs = x + side * 0.0115
            for i in range(4):
                za, zb = zc - w / 2 + w * i / 4, zc - w / 2 + w * (i + 1) / 4
                pts = [(xs, yc - h / 2, za), (xs, yc - h / 2, zb), (xs, yc + h / 2, zb), (xs, yc + h / 2, za)]
                uvs = [(u0 + (u1 - u0) * ((1 - (p[2] - (zc - w / 2)) / w) if side > 0 else ((p[2] - (zc - w / 2)) / w)),
                        v0 + (v1 - v0) * (p[1] - (yc - h / 2)) / h) for p in pts]
                part.face_uv(pts, 't5_led', uvs, out=(side, 0, 0))
        lz, ly, lr = SIDE_LAMP
        lz *= -side
        part.box('t5_alum', *sorted((x, x + side * 0.012)), ly - lr - 0.010, ly + lr + 0.010, lz - lr - 0.010, lz + lr + 0.010, bevel=0.005, segments=1)
        part.cylinder('t5_sidelamp', (x + side * 0.017, ly, lz), lr, 0.012, axis='x', segments=14)
        for zd in DOORS:
            part.box('t5_sill', *sorted((x - side * 0.025, x + side * 0.010)), BOTTOM - 0.02, SILL + 0.003, zd - DOOR_W / 2 - 0.025, zd + DOOR_W / 2 + 0.025)
    if cab:
        cz0, cz1, cy0, cy1 = CREW_DOOR
        for side in (-1, 1):
            x = side * HW
            # Twin vertical chrome crew-door grab rails (very visible on 51002.jpg!)
            part.cylinder('t5_chrome', (x + side * 0.042, 1.90, cz0 - 0.06), 0.011, 1.25, axis='y', segments=10)
            part.cylinder('t5_chrome', (x + side * 0.042, 1.90, cz1 + 0.05), 0.011, 1.25, axis='y', segments=10)
            part.box('t5_sill', *sorted((x - side * 0.09, x + side * 0.025)), 0.70, 0.74, cz0 + 0.06, cz1 - 0.06, bevel=0.005, segments=1)

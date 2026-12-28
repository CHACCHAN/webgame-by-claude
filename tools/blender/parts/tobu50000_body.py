"""Aluminium section, paint and signs for Tobu 50000 / 50050 / 50090.
The section before forming and Body80000And90000 also supply the later Tobu vehicles.
The new five-digit units are built by tobu35_side and the 50000 cab script.
See fitdata/tobu-early-face for reference images and dimensional choices.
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

P = 't5_'
HW = 1.385              # reference cross-section before widening the Tojo bodies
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


def _load(name):
    path = os.path.join(SIGNS, name)
    return bpy.data.images.load(path) if os.path.exists(path) else None


def add_materials(m, tex_dir, shape):
    from tobu35_paint import maps

    variant = shape.variant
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

    maps(m, shape, tex_dir)
    boxes = {}
    suf = '' if variant == 'tojo' else '_' + variant
    pieces = [(k, _load(k + suf + '.png')) for k in ('led_type', 'led_dest', 'led_side')]
    if all(im is not None for _, im in pieces):
        im, b = BD._atlas('t5_led', pieces, os.path.join(tex_dir, 'led.png'))
        T30._emissive(m, 't5_led', im)
        boxes.update(b)

    # Non-emissive crisp side orange-panel decals (car number & '—TOBU' mark, reading left-to-right on BOTH sides!)
    numbers = {
        'tojo': ('51007', '52007', '50007'),
        'isesaki': ('51051', '52051', '50051'),
        'tj': ('50092', '52092', '51092'),
    }[variant]
    d_pieces = [(n, _load(f'side_num_{n}.png')) for n in numbers]+[('tobu', _load('side_tobu.png'))]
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

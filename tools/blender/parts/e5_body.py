"""
JR East E5 series: the body shells of the three cars the game shows (E523 = car 1, E525 = a pantograph car, E514 =
car 10, Gran Class), lofted from the sections of e5_shape along z; the recessed doors; the gangway ends with the
full-circumference hood (全周幌) and the inter-car dampers; and the painted atlas (livery, windows, doors, the canopy's
glass, the nose cover's seams, the lower body's covers) drawn with numpy texel by texel from the 3D position under
each texel.

  add_materials(m, tex_dir, shells)  plain materials, the painted atlas (e5_body.png + _mr), the sign material
  Shell(kind).build(part)            kind 'e523' | 'e525' | 'e514'; part: body_n1000.UVPart
  hood(part, z_end, sign)            the car's half of the gangway hood, and the damper
  cab_fittings(part, kind)           head lamp pods, wipers, side displays, car numbers (JR mark), service logos
  set_variant(name)                  e5 (JR East) or h5 (JR Hokkaido): belt colour, logos, sign textures

Figures (see e5_shape for the body's): ja.wikipedia 新幹線E5系・H5系電車 (2026-11-03): normal doors 975 mm clear
(wheelchair cars 1,230), seat pitch 1,040 mm (ordinary), 1,300 mm (Gran Class), E523 29 seats (6 rows), E525 85
(17 rows), E514 18 (6 rows); doors only at the 新函館北斗 end on the Gran Class car; doors at both ends on ordinary cars;
crew door then a passenger door behind the cab (an equipment room in between, so both stand well back).
Measured on photos (Commons: "JRE Series-E5-E523-1 Outside-Door.jpg" (CC0), "E525-101.jpg", "E526-101.jpg",
"E525-1.jpg", "JRE E523-1.jpg", "E5 S11 Sendai 20090725.JPG", "H523-1 omiya 20160327.jpg"):
- door outline 1.05 × 1.86 m (sill 1.30, top 3.16), corner radius 0.10; crew door 0.70 wide; door windows
  0.40 × 0.58 (passenger, narrow, round ends) and 0.40 × 0.60 (crew); a drip strip over each door;
- side windows 0.40 × 0.45 m (2.17–2.62 m), corner radius 0.08, one per seat row;
- pink stripe 1.90–2.08 m (also across the doors); side destination display 0.60 × 0.17 m at 2.93 m beside a door;
- lower body: a long seam at 1.02 m (the top of the hinged cover panels), panels 1.2–1.6 m long with louvre grilles
  over the equipment; the carbon bogie covers round each bogie; skirt bottom 0.30 m above the rail;
- the gangway: dark rubber hood all round the section between the cars, a damper (black cylinder, plated rod) low
  on each side.
Layouts along the car (z, game car frame; estimates from the photos with a projective fit, ±0.3 m):
  E523: crew door −0.45, passenger door −1.70, 6 windows from −3.25 at 1.04 m, rear door −10.0;
  E514: crew door −0.45, passenger door −1.70, 6 windows from −3.90 at 1.07 m, no rear door;
  E525: doors +7.95 (toilet end, pantograph above) and −11.40, 17 windows from +6.60 at 1.04 m.
"""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Vector

import train_kit as K
import e5_shape as S
import body_n1000 as BD

P = 'e5_'
SILL = 1.30
DOOR_DEPTH = 0.018
END_R = 0.14            # rounding of a gangway end's edges

# paint (sRGB): sampled on daylight photos (p24, q09, p02 of the list) and the colour names' published swatches
GREEN = (0.185, 0.585, 0.500)       # 常盤グリーン: a deeper teal-green (U15 / U19 daylight; wiki #489a83)
WHITE = (0.850, 0.862, 0.866)       # 飛雲ホワイト
PINK = (0.870, 0.215, 0.555)        # つつじ / はやてピンク
GLASS = (0.040, 0.050, 0.058)       # tinted cab glass
SIDE_GLASS = (0.105, 0.118, 0.125)  # saloon windows (≤ 0.30 sRGB for the game's night glow)
GLASS_REFL = (.092, .149, .189)     # dark smoked glazing (02, 03, 10)
GLASS_METAL = .31
LAMP_BAND = (.060, .077, .101)
FRAME = (.14, .17, .19)
GASKET = (0.10, 0.105, 0.11)
SEAM = (0.30, 0.31, 0.32)
UNDER = (0.16, 0.16, 0.165)
COVER = (0.78, 0.79, 0.795)         # the lower cover panels: the same white, a touch duller
GRILLE = (0.42, 0.43, 0.44)

# ---------------------------------------------------------------- line variants
# e5: JR East (はやぶさ, 東北新幹線). h5: JR Hokkaido's H5 (北海道新幹線): the same cars, the belt 彩香パープル
# (ja.wikipedia: #6c5098; sampled on "H5系 ロゴマーク.JPG" in daylight ≈ #774397: we take between), the doors' insides
# 萌黄 (moegi: their cabin side, not seen on our closed doors), its own logo on cars 1, 3, 5, 7 and 10 (all three
# of ours: car 7 is H525-101), numbers H5xx.
VARIANT = 'e5'
BELT = {'e5': (0.870, 0.215, 0.555), 'h5': (0.440, 0.300, 0.600)}
JAMB = {'e5': '#30a090', 'h5': '#30a090'}   # (moegi is the leaves' cabin side: not seen on our closed doors)
# service logos as decals on the green (e5_textures.py draws them; zc, yc, width, height in the car's frame):
# E5: cars 1 and 10 only (ja.wikipedia: 先頭車両の両側面), between the rear door and the gangway ("JRE Series-E5-E523-1
# Outside-Door.jpg"); H5: the end cars at the same place (the real ones show an upright version of the logo there:
# we use the one drawing, scaled to fit), the middle car's beside its pantograph-end door ("H525-101 omiya
# 20160327.jpg": ≈ 2.2 × 1.0 m from 0.45 m behind the door, its foot just over the belt)
LOGOS = {
    'e5': {'e523': (-11.30, 2.71, 0.47, 0.58), 'e514': (-11.30, 2.71, 0.47, 0.58)},
    'h5': {'e523': (-11.30, 2.62, 1.30, 0.59), 'e514': (-11.30, 2.62, 1.30, 0.59), 'e525': (10.02, 2.63, 2.20, 1.00)},
}


def set_variant(name):
    global VARIANT, PINK
    if name not in BELT:
        raise ValueError(f'unknown variant {name}')
    VARIANT = name
    PINK = BELT[name]


def tex_dir_variant():
    return SIGNS if VARIANT == 'e5' else os.path.join(SIGNS, VARIANT)


LAYOUT = {
    'e523': dict(cab=True, doors=((-0.45, 0.70, 'crew'), (-1.70, 1.05, 'pass'), (-10.00, 1.05, 'pass')),
                 windows=tuple(-3.25 - 1.04 * k for k in range(6)), display=(-2.75, 1)),
    'e514': dict(cab=True, doors=((-0.45, 0.70, 'crew'), (-1.70, 1.05, 'pass')),
                 windows=tuple(-3.90 - 1.07 * k for k in range(6)), display=(-2.75, 1)),
    'e525': dict(cab=False, doors=((7.95, 1.05, 'pass'), (-11.40, 1.05, 'pass')),
                 windows=tuple(6.60 - 1.04 * k for k in range(17)), display=(6.95, -1)),
}
KINDS = ('e523', 'e525', 'e514')
DOOR_H = (SILL, 3.163)
WIN_Y = (2.17, 2.62)
WIN_W = 0.40

# ---------------------------------------------------------------- texture atlas layout
ATLAS = int(os.environ.get("E5_ATLAS", "4096"))     # E5_ATLAS=2048 for quick check renders
STRIP = {k: i for i, k in enumerate(KINDS)}       # each car: a horizontal strip, a third of the atlas
U_RANGE = {'e523': (-12.30, 14.02), 'e514': (-12.30, 14.02), 'e525': (-12.30, 12.30)}
_SEG_W = {'bottom': 0.05, 'inner': 0.25, 'skirt': 1.0, 'corner': 1.0, 'lside': 1.0, 'cusp': 1.0, 'uside': 1.0, 'roof': 0.55}


def _vk():
    """texture v (0..1 within a strip) for each half-section point, from the body section's weighted arc length"""
    pts = S.half_section(_body_params())
    v = [0.0]
    for k in range(1, S.HALF_N):
        (x0, y0), (x1, y1) = pts[k - 1], pts[k]
        seg = S.SEGMENTS[k]
        L = max(math.hypot(x1 - x0, y1 - y0), 0.004)
        v.append(v[-1] + L * _SEG_W[seg])
    v = np.array(v)
    return v / v[-1]


def _body_params():
    p = dict(S.BODY)
    p['hc'] = 0.12
    return p


VK = _vk()
CAP_UV_END = 2.6


def _ring_v(z, pts, cab):
    """Give the cap its own arc lengths. The body's 1.43 m upper side
    contracts to ~35 mm at the cover. Keeping its body UVs made the first
    pixel of that strip sample a coarse mip across the paint break."""
    d = S.NOSE_TIP - z
    if not cab or d >= CAP_UV_END:
        return VK
    arc = np.r_[0., np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    t = np.clip((d - .93) / (CAP_UV_END - .93), 0., 1.)
    t = t*t*(3.-2.*t)
    return (1.-t) * arc / arc[-1] + t * VK

# The atlas's u runs along z, stretched towards a cab's tip, where the sections close up fast and the front face
# would otherwise get a few texel columns: u ∝ z + TIP_C·ln(1 + d / TIP_D0) (≈ 11× the density at the tip).
TIP_C, TIP_D0 = 0.5, 0.05


def u_metric(z, cab):
    if not cab:
        return z
    d = np.maximum(S.NOSE_TIP - np.asarray(z, float), -0.02)
    return z - TIP_C * np.log1p(d / TIP_D0)


_ZG = np.linspace(-13.0, S.NOSE_TIP + 0.05, 40000)
_MG = u_metric(_ZG, True)


def z_of_metric(m, cab):
    return np.asarray(m, float) if not cab else np.interp(m, _MG, _ZG)
J_SILL = S.SEGMENTS.index('lside') + S.L_SILL               # the lower side's sill point: y = 1.30 on the body
J_TOP = S.SEGMENTS.index('uside') + 5                       # upper side fraction 0.974: y = 3.163


section_points = S.section_points


def _normals2d(pts):
    """outward 2D normals of a half section (x ≥ 0), from neighbouring points"""
    out = []
    n = len(pts)
    for j in range(n):
        a = pts[max(j - 1, 0)]
        b = pts[min(j + 1, n - 1)]
        tx, ty = b[0] - a[0], b[1] - a[1]
        L = math.hypot(tx, ty) or 1.0
        out.append((ty / L, -tx / L))        # walking up the left side, the outside is on the right
    return out


class Shell:
    def __init__(self, kind):
        self.kind = kind
        L = LAYOUT[kind]
        self.cab = L['cab']
        self.doors = L['doors']
        self.z_rear = -S.END
        self.z_front = S.NOSE_TIP if self.cab else S.END
        self.grid = None     # [(z, [(x, y)])] for painting
        self.ring_v = {}

    # -------------------------------------------------------------- stations along z
    def stations(self):
        """[(z, inset)]: inset > 0 rounds a gangway end"""
        zs = set()
        z_body_front = S.NOSE_TIP - S.NOSE_LEN if self.cab else S.END - END_R
        z = -S.END + END_R
        while z < z_body_front - 1e-6:
            zs.add(round(z, 5))
            z += 0.6
        zs.add(round(z_body_front, 5))
        for zc, w, _ in self.doors:
            zs.add(round(zc - w / 2, 5))
            zs.add(round(zc + w / 2, 5))
        out = sorted(zs)
        # drop stations closer than 5 cm to a door edge (keep the door's)
        edges = {round(zc + s * w / 2, 5) for zc, w, _ in self.doors for s in (-1, 1)}
        keep = []
        for z in out:
            if z not in edges and any(abs(z - e) < 0.05 for e in edges):
                continue
            keep.append(z)
        st = [(z, 0.0) for z in keep]
        # the rounded ends
        rear = []
        for k in range(1, 5):
            phi = (math.pi / 2) * k / 4
            rear.append((-S.END + END_R * (1 - math.sin(phi)), END_R * (1 - math.cos(phi))))
        st = list(reversed(rear)) + st
        if self.cab:
            # the nose: dense near the tip and where the canopy and the cusp change quickly
            # (fine over the canopy bubble and its valleys, whose foot and flanks turn quickly)
            ds = []
            d = S.NOSE_LEN - 0.25
            while d > 2.0:
                ds.append(d)
                d -= 0.25 if d > S.BUB_D[1] - 0.15 else (0.085 if d > 3.6 else 0.14)
            ds += list(np.linspace(2., .64, 17)) + list(np.geomspace(.56, .003, 23))
            ds += [S.CAP_D + e for e in (-.017, -.010, -.005, .005, .010, .017)]
            for d in ds:
                st.append((S.NOSE_TIP - d, 0.0))
        else:
            for k in range(1, 5):
                phi = (math.pi / 2) * k / 4
                st.append((S.END - END_R * (1 - math.sin(phi)), END_R * (1 - math.cos(phi))))
        st.sort(key=lambda s: s[0])
        return st

    # -------------------------------------------------------------- the loft
    def rings(self):
        out = []
        for z, inset in self.stations():
            d = S.NOSE_TIP - z if self.cab else 99.0
            pts = section_points(d, self.cab)
            if inset > 0:
                nrm = _normals2d(pts)
                pts = [(max(x - nx * inset, 0.0) if j not in (0, len(pts) - 1) else 0.0, y - ny * inset)
                       for j, ((x, y), (nx, ny)) in enumerate(zip(pts, nrm))]
            out.append((z, pts))
        return out

    def uv(self, z, j):
        m0, m1 = (u_metric(z_, self.cab) for z_ in U_RANGE[self.kind])
        s = STRIP[self.kind]
        u = float((u_metric(z, self.cab) - m0) / (m1 - m0))
        v = (s + 0.004 + 0.992 * self.ring_v.get(z, VK)[j]) / 3.0
        return (min(max(u, 0.0), 1.0), v)

    def in_door(self, za, zb, j):
        if not (J_SILL <= j < J_TOP):
            return None
        for zc, w, _ in self.doors:
            if za >= zc - w / 2 - 1e-6 and zb <= zc + w / 2 + 1e-6:
                return (zc, w)
        return None

    def build(self, part):
        mat = P + 'body_' + self.kind
        R = self.rings()
        self.grid = R
        self.ring_v = {z: _ring_v(z, pts, self.cab) for z, pts in R}
        n = S.HALF_N
        if self.cab:
            first, last = [min(range(len(R)), key=lambda i: abs(S.NOSE_TIP - R[i][0] - d))
                           for d in (8.08, 6.97)]
            edge = S.HALF_N - 1 - 9
            _lamp_well(part, R, first, last, edge)
        for i in range(len(R) - 1):
            (za, A), (zb, Bp) = R[i], R[i + 1]
            for j in range(n - 1):
                if self.cab and first <= i < last and j >= edge:
                    continue
                door = self.in_door(za, zb, j)
                for side in (1, -1):
                    pa = (side * A[j][0], A[j][1], za)
                    pb = (side * Bp[j][0], Bp[j][1], zb)
                    pc = (side * Bp[j + 1][0], Bp[j + 1][1], zb)
                    pd = (side * A[j + 1][0], A[j + 1][1], za)
                    quad = [pa, pd, pc, pb] if side > 0 else [pa, pb, pc, pd]
                    if _area(quad) < 1e-9:
                        continue
                    uvs = [self.uv(p[2], jj) for p, jj in zip(quad, ([j, j + 1, j + 1, j] if side > 0 else [j, j, j + 1, j + 1]))]
                    if door:
                        self._door_leaf(part, mat, quad, uvs, side, j, A, Bp, za, zb)
                        continue
                    part.face_uv(quad, mat, uvs)
        # door jambs, heads and sills
        for zc, w, _ in self.doors:
            self._door_frame(part, zc, w, R)
        self._end_wall(part, R[0], -1)
        if self.cab:
            self._tip(part, R[-1])
        else:
            self._end_wall(part, R[-1], 1)

    def _door_leaf(self, part, mat, quad, uvs, side, j, A, Bp, za, zb):
        """a face of the side, set into the opening by DOOR_DEPTH along the section's normal"""
        nA = _normals2d(A)
        nB = _normals2d(Bp)
        out = []
        for p in quad:
            jj = j if abs(p[1] - A[j][1]) < 1e-6 or abs(p[1] - Bp[j][1]) < 1e-6 else j + 1
            nx, ny = (nA if abs(p[2] - za) < 1e-6 else nB)[jj]
            out.append((p[0] - side * nx * DOOR_DEPTH, p[1] - ny * DOOR_DEPTH, p[2]))
        part.face_uv(out, mat, uvs, smooth=False)

    def _door_frame(self, part, zc, w, R):
        z0, z1 = zc - w / 2, zc + w / 2
        zs = [z for z, _ in R]
        i0 = min(range(len(zs)), key=lambda i: abs(zs[i] - z0))
        i1 = min(range(len(zs)), key=lambda i: abs(zs[i] - z1))
        mat = P + 'jamb'
        for side in (1, -1):
            for i, facing in ((i0, 1), (i1, -1)):
                z, pts = R[i]
                nrm = _normals2d(pts)
                for j in range(J_SILL, J_TOP):
                    a = (side * pts[j][0], pts[j][1], z)
                    b = (side * pts[j + 1][0], pts[j + 1][1], z)
                    ai = (a[0] - side * nrm[j][0] * DOOR_DEPTH, a[1] - nrm[j][1] * DOOR_DEPTH, z)
                    bi = (b[0] - side * nrm[j + 1][0] * DOOR_DEPTH, b[1] - nrm[j + 1][1] * DOOR_DEPTH, z)
                    part.face_uv([a, b, bi, ai], mat, [(0, 0)] * 4, smooth=False, out=(0, 0, facing))
            for j, up in ((J_SILL, 1), (J_TOP, -1)):
                for i in range(i0, i1):
                    (za, A), (zb, Bp) = R[i], R[i + 1]
                    nA, nB = _normals2d(A), _normals2d(Bp)
                    a = (side * A[j][0], A[j][1], za)
                    b = (side * Bp[j][0], Bp[j][1], zb)
                    ai = (a[0] - side * nA[j][0] * DOOR_DEPTH, a[1] - nA[j][1] * DOOR_DEPTH, za)
                    bi = (b[0] - side * nB[j][0] * DOOR_DEPTH, b[1] - nB[j][1] * DOOR_DEPTH, zb)
                    part.face_uv([a, b, bi, ai], mat if up < 0 else P + 'sill', [(0, 0)] * 4, smooth=False, out=(0, up, 0))

    def _end_wall(self, part, ring, sign):
        """the flat gangway end: a ladder of quads between the pairs of points at the same height"""
        z, pts = ring
        j0 = S.SEGMENTS.index('skirt')
        for j in range(j0, S.HALF_N - 1):
            a, b = pts[j], pts[j + 1]
            q = [(a[0], a[1], z), (b[0], b[1], z), (-b[0], b[1], z), (-a[0], a[1], z)]
            if _area(q) < 1e-9:
                continue
            part.face_uv(q, P + 'end', [(0, 0)] * 4, smooth=False, out=(0, 0, sign))

    def _tip(self, part, ring):
        """close the nose: a fan from the first section to the tip point"""
        z, pts = ring
        tip = (0.0, S.nose_params(0.0)['yt'], S.NOSE_TIP)
        mat = P + 'body_' + self.kind
        for j in range(S.HALF_N - 1):
            # the tip's uv on each triangle: between its two ring points (one shared uv swept the whole atlas column)
            ut = self.uv(S.NOSE_TIP, j)
            uvt = (ut[0], (self.uv(z, j)[1] + self.uv(z, j + 1)[1]) / 2)
            for side in (1, -1):
                a = (side * pts[j][0], pts[j][1], z)
                b = (side * pts[j + 1][0], pts[j + 1][1], z)
                tri = [a, b, tip] if side > 0 else [b, a, tip]
                uvs = [self.uv(z, j), self.uv(z, j + 1), uvt] if side > 0 else [self.uv(z, j + 1), self.uv(z, j), uvt]
                if _area(tri) < 1e-10:
                    continue
                part.face_uv(tri, mat, uvs)


def _area(pts):
    p = [Vector(q) for q in pts]
    a = Vector((0.0, 0.0, 0.0))
    for i in range(1, len(p) - 1):
        a += (p[i] - p[0]).cross(p[i + 1] - p[0])
    return a.length / 2


# ---------------------------------------------------------------- gangway hood and dampers

def hood(part, z_end, sign, gap=0.25, inset=0.035, folds=3):
    """the car's half of the full-circumference hood: a rubber band round the section from the end to the gap's middle"""
    pts = section_points(99.0, False)
    nrm = _normals2d(pts)
    j0 = S.SEGMENTS.index('corner')
    ring = [(x - nx * (inset + END_R * 0.6), y - ny * (inset + END_R * 0.6)) for (x, y), (nx, ny) in zip(pts[j0:], nrm[j0:])]
    zs = [z_end + sign * gap * k / (2 * folds) for k in range(2 * folds + 1)]
    mat = P + 'hood'
    for k in range(len(zs) - 1):
        ea = 0.012 if k % 2 else 0.0
        eb = 0.012 if (k + 1) % 2 else 0.0
        for j in range(len(ring) - 1):
            for side in (1, -1):
                (xa, ya), (xb, yb) = ring[j], ring[j + 1]
                (nxa, nya), (nxb, nyb) = nrm[j0 + j], nrm[j0 + j + 1]
                p1 = (side * (xa + nxa * ea), ya + nya * ea, zs[k])
                p2 = (side * (xb + nxb * ea), yb + nyb * ea, zs[k])
                p3 = (side * (xb + nxb * eb), yb + nyb * eb, zs[k + 1])
                p4 = (side * (xa + nxa * eb), ya + nya * eb, zs[k + 1])
                c = Vector([(p1[i] + p3[i]) / 2 for i in range(3)])
                part.face_uv([p1, p2, p3, p4], mat, [(0, 0)] * 4, smooth=True, out=(c.x, c.y - 2.0, 0))
    # damper: a black cylinder on a bracket each side, low on the end (photos E525-1 / E526-101)
    for side in (1, -1):
        x = side * 1.38
        part.box(P + 'frame', min(x, x + side * 0.12), max(x, x + side * 0.12), 0.92, 1.10, *sorted((z_end, z_end - sign * 0.06)))
        part.cylinder(P + 'damper', (x + side * 0.06, 1.01, z_end + sign * 0.11), 0.055, 0.22, axis='z', segments=12)
        part.cylinder(P + 'chrome', (x + side * 0.06, 1.01, z_end + sign * 0.23), 0.022, 0.06, axis='z', segments=8)


# ---------------------------------------------------------------- painting


class Paint:
    """texel → 3D position lookup for one car's strip, and painting helpers (sRGB floats)"""

    def __init__(self, shell, start, h, w=ATLAS):
        self.shell = shell
        self.w, self.h = w, h
        R = shell.grid
        zs = np.array([z for z, _ in R])
        G = np.array([pts for _, pts in R], np.float32)        # (ns, HALF_N, 2)
        cab = shell.cab
        m0, m1 = (u_metric(z_, cab) for z_ in U_RANGE[shell.kind])
        u = (np.arange(w) + 0.5) / w
        Z = z_of_metric(m0 + u * (m1 - m0), cab)
        v = (start + np.arange(h) + 0.5) / (ATLAS // 3)
        vl = np.clip((v - 0.004) / 0.992, 0, 1)
        i0 = np.clip(np.searchsorted(zs, Z) - 1, 0, len(zs) - 2)
        a = np.clip((Z - zs[i0]) / np.maximum(zs[i0 + 1] - zs[i0], 1e-6), 0, 1).astype(np.float32)
        # Invert the very same v coordinates the loft uses. Only the nose
        # needs a separate inverse for each column.
        indices = np.arange(S.HALF_N)
        jf = np.broadcast_to(np.interp(vl, VK, indices), (w, h)).copy()
        if cab:
            for k in np.flatnonzero(zs[i0 + 1] > S.NOSE_TIP - CAP_UV_END):
                lo, hi = shell.ring_v[zs[i0[k]]], shell.ring_v[zs[i0[k]+1]]
                jf[k] = np.interp(vl, lo + a[k] * (hi - lo), indices)
        j0 = np.clip(np.floor(jf).astype(int), 0, S.HALF_N - 2)
        b = (jf - j0).astype(np.float32)
        # bilinear in (station, ring index): arrays (w, h, 2)
        i = i0[:, None]
        A00, A01 = G[i, j0], G[i, j0 + 1]
        A10, A11 = G[i + 1, j0], G[i + 1, j0 + 1]
        aa = a[:, None, None]
        bb = b[..., None]
        P2 = (A00 * (1 - aa) * (1 - bb) + A10 * aa * (1 - bb) + A01 * (1 - aa) * bb + A11 * aa * bb)
        self.X = np.ascontiguousarray(P2[..., 0].T)     # (h, w)
        self.Y = np.ascontiguousarray(P2[..., 1].T)
        self.Z = np.broadcast_to(Z[None, :].astype(np.float32), (h, w))
        self.J = jf.T.astype(np.float32)
        self.D = (S.NOSE_TIP - self.Z) if shell.cab else np.full((h, w), 99.0, np.float32)
        dz = np.gradient(Z)                                   # metres per texel column (finer at the tip)
        self.px = np.maximum(dz, 1e-4)[None, :].astype(np.float32)
        self.rgb = np.zeros((h, w, 3), np.float32)
        self.rough = np.full((h, w), 0.22, np.float32)
        self.metal = np.zeros((h, w), np.float32)

    def cover(self, sd, aa=None):
        return np.clip(0.5 - sd / (aa if aa is not None else self.px), 0.0, 1.0)

    def paint(self, alpha, colour, rough=None, metal=None):
        if not np.any(alpha):
            return
        a = alpha[..., None]
        self.rgb = self.rgb * (1 - a) + np.array(colour, np.float32) * a
        if rough is not None:
            self.rough = self.rough * (1 - alpha) + rough * alpha
        if metal is not None:
            self.metal = self.metal * (1 - alpha) + metal * alpha


def _smax(terms, r):
    """a soft maximum of signed distances (rounds the corners where they meet by about r)"""
    t = np.stack(terms) / r
    m = t.max(0)
    return r * (m + np.log(np.exp(t - m).sum(0)))


def _sd_box(px, py, cx, cy, w, h, r):
    return BD._sd_round_rect(px, py, cx, cy, w, h, r)


def paint_car(shell, start, h):
    """the strip of one car: livery, windows, doors, lower covers, the nose's glass and seams"""
    pt = Paint(shell, start, h)
    X, Y, Z, D, J = pt.X, pt.Y, pt.Z, pt.D, pt.J
    L = LAYOUT[shell.kind]
    side = J >= S.SEGMENTS.index('skirt') - 0.5             # outer surface (not the underside)
    # base: green above the line, white below, the pink stripe between
    gl = S.green_line_a(np.clip(D[:1], 0, 30)).astype(np.float32) if shell.cab else np.full_like(Y, S.STRIPE[0])
    sw = S.stripe_width_a(np.clip(D[:1], 0, 30)).astype(np.float32) if shell.cab else np.full_like(Y, S.STRIPE[1] - S.STRIPE[0])
    pt.rgb[:] = WHITE
    pt.rough[:] = 0.24
    pt.metal[:] = 0.0
    aa_y = 0.004
    pt.paint(np.clip(0.5 + (Y - gl) / aa_y, 0, 1) * (sw > 0), PINK, 0.24, 0.0)
    pt.paint(np.clip(0.5 + (Y - gl - sw) / aa_y, 0, 1), GREEN, 0.26, 0.12)
    # underside
    under = ~side & (D > 2.8) if shell.cab else ~side
    pt.paint(under.astype(np.float32), UNDER, 0.8, 0.0)
    # lower body covers: panel seams and grilles (between the bogie covers)
    _lower_covers(pt, shell)
    _roof_sheet(pt)
    # saloon windows
    for zc in L['windows']:
        _window(pt, zc, WIN_Y, WIN_W)
    # doors
    for zc, w, kind in L['doors']:
        _door(pt, zc, w, kind)
    # side destination display frame
    zc, _ = L['display']
    sd = _sd_box(Z, Y, zc, 2.935, 0.64, 0.21, 0.025)
    pt.paint(pt.cover(sd) * side, (0.05, 0.05, 0.055), 0.3, 0.0)
    if shell.cab:
        _nose(pt)
    # the gangway end's edge: a fine seam where the rounding starts
    for ze in (-S.END + END_R, S.END - END_R) if not shell.cab else (-S.END + END_R,):
        sd = np.abs(Z - ze) - 0.003
        pt.paint(pt.cover(sd) * side * (Y > 0.31), SEAM, 0.4)
    return pt


def _window(pt, zc, ys, w, r=0.08):
    X, Y, Z = pt.X, pt.Y, pt.Z
    cy, h = (ys[0] + ys[1]) / 2, ys[1] - ys[0]
    sd = _sd_box(Z, Y, zc, cy, w + 0.05, h + 0.05, r + 0.025)
    pt.paint(pt.cover(sd) * (X > 1.0), GASKET, 0.5, 0.0)
    sd = _sd_box(Z, Y, zc, cy, w, h, r)
    pt.paint(pt.cover(sd) * (X > 1.0), SIDE_GLASS, 0.06, 0.0)


def _door(pt, zc, w, kind):
    X, Y, Z = pt.X, pt.Y, pt.Z
    y0, y1 = DOOR_H
    side = X > 1.0
    # the gap round the leaf
    sd = np.abs(_sd_box(Z, Y, zc, (y0 + y1) / 2, w, y1 - y0, 0.10)) - 0.004
    pt.paint(pt.cover(sd) * side, (0.06, 0.06, 0.065), 0.6, 0.0)
    # its window
    if kind == 'pass':
        sd = _sd_box(Z, Y, zc, 2.67, 0.40, 0.58, 0.16)
    else:
        sd = _sd_box(Z, Y, zc, 2.68, 0.40, 0.60, 0.06)
    pt.paint(pt.cover(sd - 0.02) * side, GASKET, 0.5, 0.0)
    pt.paint(pt.cover(sd) * side, SIDE_GLASS, 0.06, 0.0)
    if kind == 'crew':
        # recessed hand holds beside the crew door (two vertical slots)
        for s in (-1, 1):
            sd = _sd_box(Z, Y, zc + s * (w / 2 + 0.11), 1.95, 0.035, 0.85, 0.017)
            pt.paint(pt.cover(sd) * side, (0.03, 0.03, 0.035), 0.6, 0.0)
            sd = np.abs(_sd_box(Z, Y, zc + s * (w / 2 + 0.11), 2.05, 0.10, 1.12, 0.03)) - 0.002
            pt.paint(pt.cover(sd) * side, SEAM, 0.5)
    # step plate under the door (the sill's edge)
    sd = _sd_box(Z, Y, zc, y0 - 0.025, w - 0.06, 0.03, 0.01)
    pt.paint(pt.cover(sd) * side, (0.62, 0.63, 0.64), 0.3, 0.8)
    # drip strip over the door: painted shadow line (the strip itself is geometry)
    sd = _sd_box(Z, Y, zc, y1 + 0.065, w + 0.10, 0.012, 0.005)
    pt.paint(pt.cover(sd) * side, (0.12, 0.30, 0.27), 0.4)


def _lower_covers(pt, shell):
    """the hinged cover panels of the lower body and the bogie covers (photos E525-1, E526-101, H523-1)"""
    X, Y, Z = pt.X, pt.Y, pt.Z
    side = (X > 1.0) & (Y > 0.29) & (Y < 1.30)
    if shell.cab:
        body_front = S.NOSE_TIP - 11.0            # the nose's own skin runs back to here
    else:
        body_front = S.END - 0.25
    zb = (-S.BOGIE_Z, S.BOGIE_Z)
    # bogie covers: z ± 1.75 round each bogie, a seam all round
    for zc in zb:
        if shell.cab and zc > 0:
            continue
        sd = np.abs(_sd_box(Z, Y, zc, 0.66, 3.5, 0.72, 0.06)) - 0.003
        pt.paint(pt.cover(sd) * side, SEAM, 0.4)
    # long seam at the top of the cover panels, from the rear bogie cover to the front one
    z0 = -S.BOGIE_Z + 1.75
    z1 = (S.BOGIE_Z - 1.75) if not shell.cab else body_front
    sd = np.maximum(np.abs(Y - 1.02) - 0.003, np.maximum(z0 - Z, Z - z1))
    pt.paint(pt.cover(sd) * side, SEAM, 0.4)
    # panels: alternate plain lids and grilles (deterministic pattern)
    k = 0
    z = z0 + 0.05
    while z < z1 - 0.9:
        wpan = (1.55, 1.25, 1.40, 1.10)[k % 4]
        za, zb2 = z, min(z + wpan, z1 - 0.05)
        sd = np.abs(_sd_box(Z, Y, (za + zb2) / 2, 0.66, zb2 - za - 0.02, 0.68, 0.03)) - 0.0025
        pt.paint(pt.cover(sd) * side, SEAM, 0.4)
        if k % 3 == 1:
            # a louvre grille in the panel
            gz, gw = (za + zb2) / 2, (zb2 - za) * 0.62
            sd = _sd_box(Z, Y, gz, 0.72, gw, 0.30, 0.02)
            inside = pt.cover(sd) * side
            pt.paint(inside, GRILLE, 0.6)
            slats = (np.sin((Y - 0.57) / 0.022 * math.pi) > 0.25).astype(np.float32)
            pt.paint(inside * slats, (0.22, 0.23, 0.24), 0.7)
        elif k % 3 == 2:
            # a recessed handle
            sd = _sd_box(Z, Y, zb2 - 0.15, 0.86, 0.10, 0.035, 0.012)
            pt.paint(pt.cover(sd) * side, (0.25, 0.26, 0.27), 0.5)
        z = zb2 + 0.02
        k += 1


def _roof_sheet(pt):
    """Flush centre walkways and terminal access panel. Widths and spacing
    estimated from the E514 exhibit (05/06, solve at y=3.65), not a drawing.
    On the E525 the cable fairing crosses the same sheet. No commuter ribs."""
    X, Y, Z = pt.X, pt.Y, pt.Z
    cab = pt.shell.cab
    on = (Y > 3.44) & (Z < (-1.58 if cab else 11.99)) & (Z > -12.0)
    # Pair of 0.29 m darker anti-slip runs; outer rolled joints of the sheet.
    walk = pt.cover(np.abs(X - .295) - .145, .012) * on
    pt.paint(walk, (.155, .505, .44), .53, .04)
    for x, w in ((.74, .004), (.98, .006)):
        pt.paint(pt.cover(abs(X-x) - w, .012) * on, (.122, .422, .365), .32, .10)
    for z in ((-1.58, -10.83) if cab else (-10.83, 10.83)):
        pt.paint(pt.cover(abs(Z-z) - .005) * (Y > 3.32), (.121, .383, .325), .37)
    z = -11.46
    hatch = _sd_box(X, Z, 0, z, 1.32, .94, .05)
    pt.paint(pt.cover(hatch-.055) * on, (.145, .407, .337), .49)
    pt.paint(pt.cover(hatch-.018) * on, (.49, .235, .165), .36)
    pt.paint(pt.cover(hatch) * on, (.55, .60, .575), .35, .42)
    pt.paint(pt.cover(abs(hatch+.065)-.008) * on, (.155, .21, .22), .37)
    pt.paint(pt.cover(_sd_box(X, Z, .859, -11.78, .295, .26, .016)) * on, (.825, .585, .127), .43)
    fastener = np.hypot(X - .565, (Z-z+.126) % .252 - .126)
    pt.paint(pt.cover(fastener-.015) * (hatch < 0) * on, (.18,.20,.20), .38)


def _nose(pt):
    """Nose and visor. Plan from 06, heights and widths from the head-on views.
    A dark continuous surround sweeps up the sides of the windscreen."""
    X, Y, D, J = pt.X, pt.Y, pt.D, pt.J
    up = J >= S.SEGMENTS.index('roof')
    vis = up & (D > 5.25) & (D < 9.8)
    # Narrow shoulder of the side lights tapers into the fairing behind the cab.
    front = 5.61 + .64 * X**2
    rear = 8.12 + 1.08 * np.clip((X-.46)/.15, 0, 1)
    sd = _smax([(front-D)*.54, (D-rear)*.48, X-.845, 2.215-Y,
                Y-3.02+.14*X**2], .062)
    pt.paint(pt.cover(sd-.027,.009) * vis, FRAME, .25, .20)
    pt.paint(pt.cover(sd-.011,.009) * vis, GASKET, .40, .04)
    pt.paint(pt.cover(sd,.008) * vis, GLASS_REFL, .085, GLASS_METAL)
    bar = pt.cover(abs(D-7.027-.28*X**2)-.024) * (X < .545) * vis
    pt.paint(pt.cover(7.03-D) * vis * (sd < 0) * (X < .55), LAMP_BAND, .12, .28)
    pt.paint(bar, FRAME, .25, .18)
    # Angled side mullion with a slim rubber return on either side.
    mullion = abs(X - pillar_x(D))
    pt.paint(pt.cover(mullion-.024,.008) * vis * (sd<.01), GASKET, .37, .07)
    pt.paint(pt.cover(mullion-.012,.007) * vis * (sd<.01), FRAME, .31, .22)
    # The rubber in the sunken joint between cover and fixed shell.
    pt.paint(pt.cover(np.abs(D - S.CAP_D) - .0065), (.025, .030, .032), .58, 0.)
    pt.paint(pt.cover(X-.002, .005) * (D < S.CAP_D), SEAM, .41, 0.)
    # Recess behind the rolled edge, then the row of bolted covers and vents.
    cut = _sd_box(D,J,2.88,S.SEGMENTS.index('corner')+4.5,1.25,2.3,.22)
    pt.paint(pt.cover(cut, .065), (.16, .175, .19), .64)
    side = (X > 1.36) & (J < S.SEGMENTS.index('cusp')) & (Y > .16)
    sd = abs(_sd_box(D,Y,3.48,.405,.72,.39,.032)) - .005
    pt.paint(pt.cover(sd) * side, SEAM, .4)
    # H523-1 (10). Panel extent and pitches estimated; the two louvre
    # fields are shorter than a plain access panel.
    edges = [4., 5.27, 6.31, 7.91, 9.26, 10.98]
    for k, (a,b) in enumerate(zip(edges,edges[1:])):
        cen = .5*(a+b)
        sd = _sd_box(D,Y,cen,.55,b-a-.013,.66,.018)
        pt.paint(pt.cover(abs(sd)-.005) * side, SEAM, .39)
        if k in (1, 3):
            grill = pt.cover(_sd_box(D,Y,cen,.56,b-a-.14,.48,.019)) * side
            pt.paint(grill, (.18,.20,.21), .58)
            pt.paint(grill * pt.cover(abs((Y-.015) % .055 - .0275)-.011,.008), (.59,.61,.62), .4, .35)
        else:
            pt.paint(pt.cover(_sd_box(D,Y,a+.18,.745,.092,.039,.012)) * side, GRILLE, .52)
    for y in (.25,.84):
        holes = np.hypot((D-4.) % .24 - .12, Y-y)
        pt.paint(pt.cover(holes-.012) * side * (D>4.) * (D<11.), (.24,.26,.26), .46)


# ---------------------------------------------------------------- materials


SIGNS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'textures', 'e5')


def add_materials(m, tex_dir, shells):
    """plain materials and the body atlas (painted from the built shells)"""
    os.makedirs(tex_dir, exist_ok=True)
    m.add(P + 'end', '#2f8f7d', roughness=0.4)
    m.add(P + 'hood', '#2a2b2d', roughness=0.85)
    m.add(P + 'jamb', JAMB[VARIANT], roughness=0.35)
    m.add(P + 'sill', '#9ea2a6', metallic=0.8, roughness=0.35)
    m.add(P + 'frame', '#3a3b3d', metallic=0.3, roughness=0.5)
    m.add(P + 'damper', '#151516', roughness=0.4)
    m.add(P + 'chrome', '#d0d3d6', metallic=1.0, roughness=0.2)
    m.add(P + 'lamp', '#eef0f0', metallic=0.5, roughness=0.06)
    m.add(P + 'dark', '#141516', roughness=0.5)
    m.add(P + 'drip', '#2c9381', roughness=0.3)
    for name, fn, rough, metal in (('signs', 'e5_signs.png', 0.3, 0.0), ('logo', 'e5_logo.png', 0.26, 0.12)):
        path = os.path.join(tex_dir_variant(), fn)
        if not os.path.exists(path):
            m.add(P + name, '#202122', roughness=0.3)
            continue
        img = bpy.data.images.load(path)
        sm = bpy.data.materials.new(P + name)
        sm.use_nodes = True
        nt = sm.node_tree
        bsdf = nt.nodes.get('Principled BSDF')
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = img
        nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
        bsdf.inputs['Roughness'].default_value = rough
        bsdf.inputs['Metallic'].default_value = metal       # (the logo's ground matches the green paint's)
        m.mats[P + name] = sm
    rgb = np.zeros((ATLAS, ATLAS, 3), np.float32)
    mr = np.zeros((ATLAS, ATLAS, 4), np.float32)
    mr[..., 3] = 1
    mr[..., 0] = 1
    # Evaluate a strip in small batches. All masks are pointwise, and only
    # the u coordinate (which spans the full row) needs a finite difference.
    height = ATLAS // 3
    for kind in KINDS:
        for row in range(0, height, 128):
            pt = paint_car(shells[kind], row, min(128, height-row))
            r0 = STRIP[kind]*height + row
            rgb[r0:r0 + pt.h] = pt.rgb
            mr[r0:r0 + pt.h, :, 1] = pt.rough
            mr[r0:r0 + pt.h, :, 2] = pt.metal
            del pt
    img = _save_image(P + 'atlas', rgb, os.path.join(tex_dir, 'e5_body.png'))
    del rgb
    img2 = _save_image(P + 'atlas_mr', mr, os.path.join(tex_dir, 'e5_body_mr.png'), data=True)
    del mr
    # The white (roughness .24) and green (.26) meet under a continuous
    # coat, even in front of the bogie where the return is almost level.
    mat = BD.textured_material(P + 'body', img, img2, min_seam_roughness=.27)
    for kind in KINDS:
        m.mats[P + 'body_' + kind] = mat
    m.mats[P + 'body'] = mat
    return mat


def _save_image(name, arr, path, data=False):
    h, w = arr.shape[:2]
    rgba = np.ones((h, w, 4), np.float32)
    np.clip(arr, 0, 1, out=rgba[..., :arr.shape[2]])
    if arr.shape[2] == 3:
        rgba[..., 3] = 1
    img = bpy.data.images.new(name, w, h, alpha=False)
    if data:
        img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    return img


# ---------------------------------------------------------------- fittings on the shell: lamps, wipers, signs
# Lamp positions: bundle.json. Rounded to existing x and y for TrainInfo.lamps.
LAMP_Y = 2.84
LENS_R = .052
BEZEL_R = .064
LED = (0.60, 0.15, 2.935)           # side display panel: width, height, centre height (inside its painted frame)
NUMBER_H = 0.075                    # body number's letter height


def top_y(x, d, cab=True):
    """the shell's top surface height at (x, d)"""
    pts = section_points(d, cab)
    j0 = S.SEGMENTS.index('uside')
    top = pts[j0:]
    xs = np.array([p[0] for p in top])[::-1]
    ys = np.array([p[1] for p in top])[::-1]
    return float(np.interp(abs(x), xs, ys))


def side_x(kind, z, y):
    """the shell's side (x ≥ 0) at height y, at z"""
    cab = LAYOUT[kind]['cab']
    d = S.NOSE_TIP - z if cab else 99.0
    pts = section_points(min(d, 99.0), cab)
    j0, j1 = S.SEGMENTS.index('lside'), S.SEGMENTS.index('roof')
    seg = pts[j0:j1]
    ys = np.array([p[1] for p in seg])
    xs = np.array([p[0] for p in seg])
    o = np.argsort(ys)
    return float(np.interp(y, ys[o], xs[o]))


def pillar_x(d):
    return .552 + .026 * np.clip((d-5.85)/2.35, 0, 1)


def lamp_centres():
    """Game frame. Keep lamp spacing and height; fit depth from the two outer lamps."""
    return [(x, LAMP_Y, S.NOSE_TIP-7.55) for x in (-.24, -.08, .08, .24)]


def _face(part, mat, q, out, smooth=True):
    part.face_uv([tuple(p) for p in q], P + mat, [(.5,.5)] * len(q), out=tuple(out), smooth=smooth)


def _lamp_well(part, rings, first, last, edge):
    """Connect the opening in the actual shell to a radiused reveal, then
    to a dark tray behind the four optics. No glass-coloured skin across it."""
    def point(i, j):
        z, sec = rings[i]
        x, y = sec[-1-abs(j)]
        return (-x if j < 0 else x, y, z)

    w = S.HALF_N-1-edge
    outline = ([point(first,j) for j in range(-w, w)] +
               [point(i,w) for i in range(first,last)] +
               [point(last,j) for j in range(w,-w,-1)] +
               [point(i,-w) for i in range(last,first,-1)])
    a = np.array(outline)
    centre = np.array([0., 2.80, (rings[first][0]+rings[last][0])*.5])
    lateral = a[:,(0,2)] / [.456,.505] - [0, centre[2]/.505]
    uv = lateral / np.sum(lateral**6,axis=1)[:,None]**(1/6)
    for rx, rz, drop, mat in ((.447,.461,.005,'frame'), (.427,.433,.015,'dark'),
                              (.407,.407,.195,'dark')):
        b = np.array([(x*rx, top_y(x*rx, S.NOSE_TIP-centre[2]-z*rz)-drop, centre[2]+z*rz)
                      for x,z in uv])
        for j in range(len(a)):
            direction = (0,1,.22) if drop < .02 else centre - a[j]
            _face(part, mat, [a[j-1], a[j], b[j], b[j-1]], direction, drop < .02)
        a = b
    for j in range(len(a)):
        _face(part, 'dark', [a[j-1], a[j], centre-[0,.20,0]], (0,1,.22), False)


def _lamp_pod(part, c, seg=24):
    """Four separate bezels with an inset, convex lens and a black mask."""
    c = np.array(c)
    a = np.array((0., .196116, .980581))
    e1 = np.array((1., 0., 0.))
    e2 = np.cross(a, e1)
    r = np.array([e1*math.cos(t)+e2*math.sin(t) for t in np.linspace(0,2*math.pi,seg,endpoint=False)])
    old = c + a*.006 + r*.018
    _face(part, 'lamp', old, a)
    for radius, offset, mat, facing in ((.036,.001,'lamp',0), (LENS_R,-.008,'lamp',0),
            (.055,.006,'dark',-1), (.060,.009,'chrome',0), (BEZEL_R,.006,'chrome',0),
            (.069,-.006,'frame',1), (.070,-.256,'dark',1)):
        ring = c + r*radius + a*offset
        for k in range(seg):
            _face(part, mat, [old[k-1],old[k],ring[k],ring[k-1]], r[k]*facing if facing else a)
        old = ring


def _visor(part):
    # Stand the gasket off the swept glazing. The lower corners carry the
    # wipers, two narrow arms and blades following the glass at their own lift.
    xs = np.linspace(-.53,.53,29)
    _strip_on_top(part, 'dark', [(x,5.61+.64*x*x) for x in xs], .035, .009)
    _strip_on_top(part, 'frame', [(x,7.015+.24*x*x) for x in xs], .024, .008)
    for s in (-1,1):
        ds = np.linspace(5.84,8.37,30)
        _strip_on_top(part, 'dark', [(s*pillar_x(d),d) for d in ds], .030, .010)
        _strip_on_top(part, 'frame', [(s*pillar_x(d),d) for d in ds], .014, .016)
        arm = [(s*(.532-.071*t),5.83+1.065*t) for t in np.linspace(0,1,15)]
        blade = [(s*(.49-.043*t),6.09+.97*t) for t in np.linspace(0,1,15)]
        _strip_on_top(part, 'dark', blade, .023, .017)
        _strip_on_top(part, 'frame', arm, .018, .033)
        x, d = arm[0]
        centre = np.array([x, top_y(x,d), S.NOSE_TIP-d])
        ring = np.array([(math.sin(t)*.035,0,math.cos(t)*.035) for t in np.arange(16)*math.pi/8])
        lo, hi = centre+ring-[0,.026,0], centre+ring+[0,.045,0]
        _face(part, 'frame', hi, (0,1,0), False)
        for j in range(len(lo)):
            _face(part, 'dark', [lo[j-1],lo[j],hi[j],hi[j-1]], ring[j])


def _top_normal(x, d):
    e = 0.02
    fx = (top_y(x + e, d) - top_y(x - e, d)) / (2 * e)
    fd = (top_y(x, d + e) - top_y(x, d - e)) / (2 * e)
    n = np.array((-fx, 1.0, fd))            # z = TIP − d: ∂y/∂z = −∂y/∂d
    return n / np.linalg.norm(n)


def _strip_on_top(part, mat, pts_xd, w, lift):
    """a thin strip lying on the top surface along [(x, d)]"""
    rows = []
    for k, (x, d) in enumerate(pts_xd):
        x1, d1 = pts_xd[min(k + 1, len(pts_xd) - 1)]
        x0, d0 = pts_xd[max(k - 1, 0)]
        t = np.array((x1 - x0, d0 - d1))
        t /= np.linalg.norm(t)
        side = np.array((-t[1], t[0])) * w / 2
        n = _top_normal(x, d)
        row = []
        for s in (-1, 1):
            xx, zz = x + s * side[0], S.NOSE_TIP - d + s * side[1]
            row.append(np.array((xx, top_y(xx, S.NOSE_TIP - zz), zz)) + n * lift)
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        q = [tuple(a[0]), tuple(a[1]), tuple(b[1]), tuple(b[0])]
        _face(part, mat, q, (0,1,.23))


def _decal_side(part, mat, kind, zc, yc, w, h, uv_box, side, nz=4, ny=2, lift=0.004, smooth=False):
    """a sign on the car's side at (zc, yc) following its section, reading from outside; uv_box = (u0, v0, u1, v1)"""
    u0, v0, u1, v1 = uv_box
    cols = []
    for i in range(nz + 1):
        f = i / nz
        z = zc + w / 2 - w * f if side > 0 else zc - w / 2 + w * f     # text runs towards −z on the left side
        col = []
        for j in range(ny + 1):
            g = j / ny
            y = yc - h / 2 + h * g
            x = side * (side_x(kind, z, y) + lift)
            col.append(((x, y, z), (u0 + (u1 - u0) * f, v0 + (v1 - v0) * g)))
        cols.append(col)
    for a, b in zip(cols, cols[1:]):
        for j in range(ny):
            q = [a[j], b[j], b[j + 1], a[j + 1]]
            part.face_uv([p for p, _ in q], mat, [uv for _, uv in q], smooth=smooth, out=(side, 0.0, 0.0))


def _atlas_uv(px0, py0, px1, py1, W=1024, H=512):
    """the sign atlas's pixel box → uv box (v up from the image's bottom)"""
    return (px0 / W, 1 - py1 / H, px1 / W, 1 - py0 / H)


NUMBER_ROW = {'e523': 0, 'e525': 1, 'e514': 2}
NUMBER_PX = {'e5': {'e523': 244, 'e525': 296, 'e514': 244},       # the JR mark and the number (e5_textures prints
             'h5': {'e523': 250, 'e525': 303, 'e514': 250}}       # their widths in pixels)


def cab_fittings(part, kind):
    """lamps and wipers on a cab's canopy; side displays and body numbers on every car"""
    L = LAYOUT[kind]
    if L['cab']:
        for c in lamp_centres():
            _lamp_pod(part, c)
        _visor(part)
    # side destination displays (both sides) and the body number under the window band
    zc, _ = L['display']
    for side in (1, -1):
        _decal_side(part, P + 'signs', kind, zc, LED[2], LED[0], LED[1], _atlas_uv(0, 0, 768, 192), side)
    door_z = [z for z, w, k in L['doors'] if k == 'pass'][0]
    door_w = [w for z, w, k in L['doors'] if k == 'pass'][0]
    px = NUMBER_PX[VARIANT][kind]                    # the text's extent in its atlas row (8 px margin each side)
    th = NUMBER_H * 64 / 36                 # the row's 64 px hold 36 px of capital height
    w = px / 64 * th
    row = NUMBER_ROW[kind]
    uv = _atlas_uv(0, 256 + 64 * row, px, 256 + 64 * row + 64)
    for side in (1, -1):
        z = door_z - door_w / 2 - 0.15 - w / 2
        _decal_side(part, P + 'signs', kind, z, 1.62, w, th, uv, side)
    # the service logo
    lg = LOGOS[VARIANT].get(kind)
    if lg:
        for side in (1, -1):
            _decal_side(part, P + 'logo', kind, lg[0], lg[1], lg[2], lg[3], (0.0, 0.0, 1.0, 1.0), side, nz=10,
                        ny=14, lift=0.0025, smooth=True)

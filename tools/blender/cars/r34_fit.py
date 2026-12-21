"""
Fittings cut into or laid on the R34's body: front grille / intake / ducts and the bonnet vent (boolean cutters whose
walls and backs bring their own materials), headlamps and indicators (lenses laid on the nose by ray casts), the
round tail lamps, plates, reverse and fog lamps, the V-spec chin spoiler and rear diffuser, the tailpipe.

Positions (head-on and tail-on photos scaled from the 1,785 mm width; list in the scratch dir): headlamps |x| 0.46 ..
0.84, y 0.64 .. 0.74; grille |x| <= 0.43, y 0.62 .. 0.70; lower intake |x| <= 0.45, y 0.21 .. 0.43; tail lamps: outer
dia 0.204 at |x| 0.72, inner dia 0.166 at |x| 0.51, centres y 0.845.
"""
import math

import bmesh
import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

import r34_kit as K
import r34_shell as SH

AX = {'x': 0, 'y': 1, 'z': 2}


# ---------------------------------------------------------------- outlines


def rounded_poly(pts, r, seg=4):
    """a closed polygon [(u, v)] with rounded corners (radius r, at most 45 % of the shorter neighbour edge)"""
    out = []
    n = len(pts)
    for i in range(n):
        p0, p1, p2 = (np.array(pts[k % n], float) for k in (i - 1, i, i + 1))
        a, b = p0 - p1, p2 - p1
        la, lb = np.linalg.norm(a), np.linalg.norm(b)
        rr = min(r, la * 0.45, lb * 0.45)
        if rr < 1e-5:
            out.append(tuple(p1))
            continue
        q0, q2 = p1 + a / la * rr, p1 + b / lb * rr
        for k in range(seg + 1):
            t = k / seg
            out.append(tuple((1 - t) ** 2 * q0 + 2 * t * (1 - t) * p1 + t * t * q2))
    return out


def resample(poly, n):
    P = np.array(list(poly) + [poly[0]], float)
    seg = np.linalg.norm(np.diff(P, axis=0), axis=1)
    L = np.concatenate([[0], np.cumsum(seg)])
    out = []
    for k in range(n):
        s = L[-1] * k / n
        i = int(np.clip(np.searchsorted(L, s, side='right') - 1, 0, len(seg) - 1))
        t = (s - L[i]) / max(seg[i], 1e-9)
        out.append(tuple(P[i] + (P[i + 1] - P[i]) * t))
    return out


def mirror_u(poly):
    return [(-u, v) for u, v in reversed(poly)]


def dedupe(poly):
    out = []
    for p in poly:
        if not out or math.hypot(p[0] - out[-1][0], p[1] - out[-1][1]) > 1e-6:
            out.append(p)
    if math.hypot(out[0][0] - out[-1][0], out[0][1] - out[-1][1]) < 1e-6:
        out.pop()
    return out


def lift3(axis, u, v, a):
    """(u, v) in the view plane of `axis` + the coordinate a along it -> game point"""
    if axis == 'z':
        return (u, v, a)
    if axis == 'x':
        return (a, v, u)
    return (u, a, v)


def fix(f, want):
    """turn a face to face `want` (game frame)"""
    if f is None:
        return
    f.normal_update()
    if np.dot(np.array(K.G(f.normal)), want) < 0:
        f.normal_flip()


class Surface:
    """ray casts onto a body mesh (game frame)"""

    def __init__(self, obj):
        self.bvh = K.bvh_of(obj)

    def onto(self, u, v, axis, side, lift=0.0, far=4.0):
        """the surface point seen at (u, v) looking along -side*axis; lifted along the normal (towards the viewer)"""
        o = lift3(axis, u, v, side * far)
        d = [0.0, 0.0, 0.0]
        d[AX[axis]] = -side
        loc, nrm, _, _ = self.bvh.ray_cast(K.B(*o), K.B(*d))
        if loc is None:
            return None
        p, n = np.array(K.G(loc)), np.array(K.G(nrm))
        if np.dot(n, d) > 0:
            n = -n
        return p + n * lift



class Unrolled:
    """
    The nose's surface unrolled round its corners: at height y, s is the distance round the horizontal section (s = x
    up to x = S0 on the front, then the arc length on, round the wing's corner and back along the side). Sections are
    ray-cast fans from inside the nose (left half), cached by height.
    """
    S0 = 0.43

    def __init__(self, surf, zc=1.40, n=360, dy=0.002):
        self.surf, self.zc, self.n, self.dy = surf, zc, n, dy
        self.cache = {}

    def section(self, k):
        if k in self.cache:
            return self.cache[k]
        y = k * self.dy
        P, N = [], []
        for i in range(self.n + 1):
            phi = math.radians(82.0) * i / self.n
            d = np.array([math.sin(phi), 0.0, math.cos(phi)])
            loc, nrm, _, _ = self.surf.bvh.ray_cast(K.B(0.0, y, self.zc), K.B(*d))
            if loc is None:
                continue
            p, nn = np.array(K.G(loc)), np.array(K.G(nrm))
            if np.dot(nn, d) < 0:
                nn = -nn
            P.append(p)
            N.append(nn)
        P, N = np.array(P), np.array(N)
        i0 = int(np.argmax(P[:, 0] >= self.S0))
        t = (self.S0 - P[i0 - 1, 0]) / (P[i0, 0] - P[i0 - 1, 0])
        p0 = P[i0 - 1] + (P[i0] - P[i0 - 1]) * t
        n0 = N[i0 - 1] + (N[i0] - N[i0 - 1]) * t
        P, N = np.vstack([p0, P[i0:]]), np.vstack([n0, N[i0:]])
        sv = self.S0 + np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
        self.cache[k] = (sv, P, N)
        return self.cache[k]

    def _pair(self, y):
        f = y / self.dy
        k = int(math.floor(f))
        return self.section(k), self.section(k + 1), f - k

    def s_of(self, kind, a, y):
        """s of a point given by its head-on x ('x') or, on the side, its station z ('z')"""
        out = []
        for sv, P, _ in self._pair(y)[:2]:
            if kind == 'x':
                if a <= self.S0:
                    out.append(a)
                    continue
                i = int(np.argmax(P[:, 0] >= a))
                t = (a - P[i - 1, 0]) / (P[i, 0] - P[i - 1, 0])
            else:
                i = int(np.argmax(P[:, 2] <= a))
                t = (P[i - 1, 2] - a) / (P[i - 1, 2] - P[i, 2])
            out.append(sv[i - 1] + (sv[i] - sv[i - 1]) * t)
        f = self._pair(y)[2]
        return out[0] + (out[1] - out[0]) * f

    def at(self, s, y, lift=0.0):
        """the surface point (game frame) at (s, y) on the left half, lifted along the normal; and the normal"""
        if s <= self.S0:
            hit = self.surf.onto(s, y, 'z', 1)
            loc, nrm, _, _ = self.surf.bvh.ray_cast(K.B(s, y, 4.0), K.B(0, 0, -1.0))
            n = np.array(K.G(nrm)) if nrm is not None else np.array((0, 0, 1.0))
            if n[2] < 0:
                n = -n
            return (hit + n * lift if hit is not None else None), n
        A, Bq, f = self._pair(y)
        ps, ns = [], []
        for sv, P, N in (A, Bq):
            i = int(np.clip(np.searchsorted(sv, s) - 1, 0, len(sv) - 2))
            t = float(np.clip((s - sv[i]) / max(sv[i + 1] - sv[i], 1e-9), 0, 1))
            ps.append(P[i] + (P[i + 1] - P[i]) * t)
            ns.append(N[i] + (N[i + 1] - N[i]) * t)
        p = ps[0] + (ps[1] - ps[0]) * f
        n = ns[0] + (ns[1] - ns[0]) * f
        n /= np.linalg.norm(n)
        return p + n * lift, n


def head_lamps(part, surf):
    """Roll the clear cover onto a thin seal. Sample the surface on the circular features instead of
    stretching a fan of triangles across the corner of the wing. Each cell has its own depth profile,
    all in the one headlight material. No overlapping panes or transparent pass."""
    U = Unrolled(surf)
    outline = [(U.s_of(k, a, y), y) for k, a, y in HEADLAMP]
    edge = resample(rounded_poly(outline, 0.012), 136)
    n = len(edge)
    # The seal widens at the inboard end. Excluding it from the lit area keeps the headlamp
    # anchor centred after the projector and reflector relief adds area at this end.
    lens = [(x + 0.006 * np.clip((0.495 - x) / 0.045, 0, 1), y) for x, y in edge]
    points = [Vector(p) for p in lens]
    bounds = [(i, (i + 1) % n) for i in range(n)]
    # Radius in the reflector, height in mm. The recess just inside the bezel falls back onto the
    # reflector, then rises at the centre to form the projector or the high beam's small shield.
    depths = [([0, 0.24, 0.43, 0.49, 0.54, 0.63, 0.87, 0.96, 1.05], [10, 9, 5, 4, 7, 2, 3, 6, 3]),
              ([0, 0.16, 0.24, 0.57, 0.86, 0.96, 1.05], [6, 5, 2, 2, 4, 6, 3]),
              ([0, 0.25, 0.60, 0.85, 0.96, 1.05], [7, 6, 5, 5, 7, 4])]
    for (x, y, rx, ry), (radii, _) in zip(OPTICS, depths):
        points.append(Vector((x, y)))
        for r in radii[1:]:
            for a in np.linspace(0, math.tau, 28 if r >= 0.49 else 16, endpoint=False):
                points.append(Vector((x + r * rx * math.cos(a), y + r * ry * math.sin(a))))
    # Finer spacing along the sharp bend. Constrain the outer edges, then keep only the triangles
    # of the traced lens. The same triangulation serves both handed units.
    for x in np.r_[np.arange(0.455, 0.813, 0.020), np.arange(0.813, 0.906, 0.008), np.arange(0.91, 1.12, 0.019)]:
        for y in np.arange(0.614, 0.76, 0.016):
            if all(math.hypot((x - cx) / rx, (y - cy) / ry) > 1.11 for cx, cy, rx, ry in OPTICS):
                points.append(Vector((x, y)))
    xy, _, tris, _, _, _ = delaunay_2d_cdt(points, bounds, [], 1, 1e-7)
    if not tris:
        raise ValueError('No surface inside headlamp outline')
    u0, v0, u1, v1 = LAMP_BOX
    xyz, uv = [], []
    for x, y in xy:
        h = 3 + 1.5 * math.exp(-((x - 0.85) / 0.055) ** 2)
        for (cx, cy, rx, ry), (radii, profile) in zip(OPTICS, depths):
            r = math.hypot((x - cx) / rx, (y - cy) / ry)
            if r < radii[-1]:
                h = np.interp(r, radii, profile)
        # The clear cover softens the step between the recess and each protruding chrome bezel.
        xyz.append(U.at(x, y, 0.003 + (h - 3) * 0.00058)[0])
        uv.append(((x - u0) / (u1 - u0), (y - v0) / (v1 - v0)))
    seal = np.stack([[U.at(x, y, h)[0] for x, y in offset_poly(path, d)] for path, d, h in
                     [(edge, -0.006, -0.001), (edge, -0.004, 0.003), (lens, 0, 0.0035), (lens, 0.002, 0.001)]], axis=1)
    for side in (1, -1):
        mirror = np.array([side, 1.0, 1.0])
        verts = [part.bm.verts.new(K.B(*(p * mirror))) for p in xyz]
        for tri in tris:
            ids = tri if side == 1 else tri[::-1]
            face = part.bm.faces.new([verts[i] for i in ids])
            face.material_index = part.slot('headlight')
            face.smooth = True
            for loop, i in zip(face.loops, ids):
                loop[part.uv].uv = uv[i]
        part.grid(seal * mirror, 'trim', closed_u=True, flip=side > 0)


def patch(part, surf, poly, axis, side, mat, lift=0.002, rings=3, uv_box=None, centre=None):
    """a lens / plate laid on the surface over the closed outline `poly`: concentric rings towards the centre"""
    poly = np.array(poly, float)
    c = np.array(centre if centre is not None else poly.mean(axis=0))
    grid = [[c + (p - c) * (k / rings) for p in poly] for k in range(rings, 0, -1)]
    P = [[surf.onto(q[0], q[1], axis, side, lift) for q in ring] for ring in grid]
    cp = surf.onto(c[0], c[1], axis, side, lift)
    u0, v0, u1, v1 = uv_box if uv_box is not None else (*poly.min(axis=0), *poly.max(axis=0))
    uvf = lambda q: ((q[0] - u0) / (u1 - u0), (q[1] - v0) / (v1 - v0))
    want = np.zeros(3)
    want[AX[axis]] = side
    n = len(poly)
    for j in range(rings):
        for i in range(n):
            i2 = (i + 1) % n
            if j + 1 < rings:
                q = [P[j][i], P[j][i2], P[j + 1][i2], P[j + 1][i]]
                uv = [uvf(grid[j][i]), uvf(grid[j][i2]), uvf(grid[j + 1][i2]), uvf(grid[j + 1][i])]
            else:
                q = [P[j][i], P[j][i2], cp]
                uv = [uvf(grid[j][i]), uvf(grid[j][i2]), uvf(c)]
            if any(p is None for p in q):
                continue
            fix(part.face([tuple(p) for p in q], mat, smooth=True, uvs=uv), want)


def prism(mats, poly, axis, a0, a1, back='grille', wall='trim', tile=0.14):
    """
    A boolean cutter: the outline extruded along `axis` from a0 (inside the body) to a1 (outside). Cut with
    material transfer, its sides become the opening's walls (`wall`) and the a0 cap its back (`back`, UVs tiled).
    """
    part = K.Part('cutter')
    poly = list(poly)
    lo = np.array(poly).min(axis=0)
    p0 = [lift3(axis, u, v, a0) for u, v in poly]
    p1 = [lift3(axis, u, v, a1) for u, v in poly]
    part.face(p0, back, smooth=False, uvs=[((u - lo[0]) / tile, (v - lo[1]) / tile) for u, v in poly])
    part.face(p1[::-1], wall, smooth=False)
    n = len(poly)
    for i in range(n):
        i2 = (i + 1) % n
        part.face([p0[i], p1[i], p1[i2], p0[i2]], wall, smooth=False)
    bmesh.ops.remove_doubles(part.bm, verts=part.bm.verts, dist=1e-7)
    bmesh.ops.recalc_face_normals(part.bm, faces=part.bm.faces)
    return part.build(mats, merge_dist=0)


def inset_quad(q, l=0.0, r=0.0, b=0.0, t=0.0):
    """a quad [(lower left), (lower right), (upper right), (upper left)] with its sides moved inwards"""
    (x0, y0), (x1, y1), (x2, y2), (x3, y3) = q
    return [(x0 + l, y0 + b), (x1 - r, y1 + b), (x2 - r, y2 - t), (x3 + l, y3 - t)]


def bevel_cutter(mats, surf, outer, inner, axis, side, depth, back_a, bevel='paint', wall='trim', back='grille',
                 tile=0.14):
    """
    A boolean cutter for an opening with chamfered edges: at the body surface the outline is `outer`, sloping in to
    `inner` (same vertex count and order) `depth` below the surface (chamfer faces: `bevel`), then straight walls
    (`wall`) to the back at the coordinate `back_a` along `axis` (cap: `back`). The surface is found by ray casts
    (`surf`, the uncut body), so the chamfer starts exactly on it.
    """
    outer, inner = np.array(outer, float), np.array(inner, float)
    k = AX[axis]
    zs = []
    for u, v in outer:
        hit = surf.onto(u, v, axis, side)
        zs.append(hit[k] if hit is not None else np.nan)
    zs = np.array(zs)
    zs = np.where(np.isnan(zs), np.nanmax(zs * side) * side, zs)
    ext = outer + (outer - inner) * (0.012 / depth)            # the chamfer carried on 12 mm outside the surface
    rings = [[lift3(axis, u, v, back_a) for u, v in inner],
             [lift3(axis, u, v, a - side * depth) for (u, v), a in zip(inner, zs)],
             [lift3(axis, u, v, a + side * 0.012) for (u, v), a in zip(ext, zs)],
             [lift3(axis, u, v, a + side * 0.4) for (u, v), a in zip(ext, zs)]]
    part = K.Part('cutter')
    lo = inner.min(axis=0)
    part.face(rings[0], back, smooth=False, uvs=[((u - lo[0]) / tile, (v - lo[1]) / tile) for u, v in inner])
    part.face(rings[3][::-1], bevel, smooth=False)
    n = len(outer)
    for r, mat in ((0, wall), (1, bevel), (2, bevel)):
        A, B_ = rings[r], rings[r + 1]
        for i in range(n):
            i2 = (i + 1) % n
            part.face([A[i], B_[i], B_[i2], A[i2]], mat, smooth=False)
    bmesh.ops.remove_doubles(part.bm, verts=part.bm.verts, dist=1e-7)
    bmesh.ops.recalc_face_normals(part.bm, faces=part.bm.faces)
    return part.build(mats, merge_dist=0)



def offset_poly(poly, d):
    """the closed outline moved inwards by d (mitred corners)"""
    P = np.array(poly, float)
    n = len(P)
    area = 0.5 * sum(P[i, 0] * P[(i + 1) % n, 1] - P[(i + 1) % n, 0] * P[i, 1] for i in range(n))
    sg = 1.0 if area > 0 else -1.0
    out = []
    for i in range(n):
        a, b, c = P[i - 1], P[i], P[(i + 1) % n]
        e0, e1 = (b - a) / np.linalg.norm(b - a), (c - b) / np.linalg.norm(c - b)
        n0, n1 = sg * np.array([-e0[1], e0[0]]), sg * np.array([-e1[1], e1[0]])     # inward normals
        m = n0 + n1
        m /= np.linalg.norm(m)
        out.append(tuple(b + m * d / max(0.3, float(np.dot(m, n0)))))
    return out


def naca_cutter(mats, surf, tri, depth):
    """
    A NACA duct: a ramp sunk into the bonnet, flush at its point (tri[2]) and `depth` deep at the open rear edge
    (tri[0] .. tri[1]); the cutter's floor and walls become the duct's carbon (trim)
    """
    part = K.Part('cutter')
    P = [np.array(p, float) for p in resample(list(tri), 24)]
    zt, zr = tri[2][1], tri[0][1]
    bot, top = [], []
    for x, z in P:
        hit = surf.onto(x, z, 'y', 1)
        y = hit[1] if hit is not None else 0.85
        f = float(np.clip((zt - z) / (zt - zr), 0.0, 1.0))
        bot.append((x, y - 0.002 - depth * f ** 1.4, z))
        top.append((x, y + 0.3, z))
    part.face(bot, 'trim', smooth=False)
    part.face(top[::-1], 'trim', smooth=False)
    n = len(P)
    for i in range(n):
        i2 = (i + 1) % n
        part.face([bot[i], top[i], top[i2], bot[i2]], 'trim', smooth=False)
    bmesh.ops.remove_doubles(part.bm, verts=part.bm.verts, dist=1e-7)
    bmesh.ops.recalc_face_normals(part.bm, faces=part.bm.faces)
    return part.build(mats, merge_dist=0)

def slab(part, ring, y0, y1, mat):
    """a closed slab over a plan outline [(x, z)] between heights y0 and y1"""
    bm = bmesh.new()
    vs = [bm.verts.new(K.B(x, y0, z)) for x, z in ring]
    f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    for v in (e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)):
        v.co.z += (y1 - y0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    part.merge(bm, mat)


# ---------------------------------------------------------------- the nose

# The nose's layout, measured: the outlines traced on the head-on photo (r29, P&S museum) and the front 3/4 (r07),
# carried back onto the fitted body and through the inverse FFD into this design frame (fitdata/r34/lamps.json,
# tools/lampback.py); left half (+x), (x, y) seen head-on.
# The head lamps: slanted "eyes" whose top edge is the bonnet's leading edge (SH.BONNET_EDGE) rising to the wing's
# corner; the inner end a near-vertical edge beside the grille; the outer end wraps round the corner and runs back
# along the wing's side to a D-shaped end at z 1.875, its top edge dropping towards the corner (side photo r36,
# rear 3/4 r11). Points: ('x', x, y)
# on the front (head-on x), ('z', z, y) on the side (station z); laid on the body unrolled (Unrolled, s by y)
HEADLAMP = [('x', 0.452, 0.712), ('x', 0.50, 0.726), ('x', 0.55, 0.735), ('x', 0.60, 0.743), ('x', 0.65, 0.749),
            ('x', 0.70, 0.755), ('x', 0.75, 0.760), ('x', 0.80, 0.762), ('x', 0.835, 0.757),
            ('z', 2.06, 0.742), ('z', 2.00, 0.751), ('z', 1.94, 0.756), ('z', 1.905, 0.757),
            ('z', 1.884, 0.748), ('z', 1.877, 0.730), ('z', 1.875, 0.705), ('z', 1.877, 0.680), ('z', 1.886, 0.656),
            ('z', 1.899, 0.639), ('z', 1.924, 0.631), ('z', 1.96, 0.630), ('z', 2.03, 0.632), ('z', 2.08, 0.637),
            ('x', 0.835, 0.646), ('x', 0.80, 0.646), ('x', 0.70, 0.635), ('x', 0.60, 0.623), ('x', 0.50, 0.609),
            ('x', 0.456, 0.602), ('x', 0.444, 0.608), ('x', 0.447, 0.660)]
# the lens's box in unrolled coordinates (s, y): the headlight texture spans it (r34_textures.LAMP_BOX)
LAMP_BOX = (0.444, 0.602, 1.118, 0.765)
# Centre and radii of the projector, high beam and clearance reflector in that same frame.
OPTICS = [(0.558, 0.677, 0.067, 0.050), (0.714, 0.694, 0.074, 0.051), (0.886, 0.697, 0.055, 0.041)]
# the grille: a wide recessed slot under a narrow body-coloured bar below the bonnet's edge
GRILLE = [(-0.402, 0.524), (0.402, 0.524), (0.412, 0.650), (-0.412, 0.650)]
# the big central intake (intercooler behind) under the bumper's brow; corner order (lower inner/left, lower
# outer/right, upper outer/right, upper inner/left). Chamfers (l, r, b, t): the sill and pillars slope in, no
# chamfer at the top (the brow's underside)
INTAKE = [(-0.415, 0.262), (0.415, 0.262), (0.415, 0.412), (-0.415, 0.412)]
INTAKE_BEVEL = dict(l=0.022, r=0.022, b=0.030, t=0.0)
# the outer mesh openings under the indicators: a strip tapering towards the intake (left half)
MESH = [(0.505, 0.344), (0.500, 0.290), (0.776, 0.284), (0.781, 0.384), (0.695, 0.391), (0.611, 0.382),
        (0.545, 0.367)]
MESH_BEVEL = 0.010
# the clear indicator lenses (ribbed, amber bulb behind) between the lamps and the mesh openings, in black bezels;
# the top edge rises a little outwards (head-on r29)
INDICATOR = [(0.672, 0.449), (0.800, 0.452), (0.800, 0.516), (0.672, 0.513)]
PLATE_F = (-0.255, 0.252)      # centre x (car's right, -x: off-centre as on Japanese cars), bottom edge y
# (z, y) on the bumper's side: a pocket whose front edge is a long angled face (the crease from the bumper's corner
# down to the wheel), the black slot at its back
BRAKE_DUCT = [(1.730, 0.255), (1.905, 0.245), (1.955, 0.535), (1.755, 0.500)]
BRAKE_BEVEL = dict(l=0.006, r=0.060, b=0.006, t=0.014)
# the V-spec II's NACA duct in the carbon bonnet, car's left (x, z): the open rear edge, the point forward
NACA = [(0.350, 1.320), (0.467, 1.320), (0.427, 1.480)]
NACA_DEPTH = 0.026


INTAKE_BACK = 2.17


def front_cutters(mats, surf):
    """surf: the uncut shell (the chamfers start on its surface)"""
    rp = lambda q, r: rounded_poly(q, r)
    # the grille in a body-coloured frame: a chamfer sloping in to the opening (head-on r29: the "nostril" surround)
    cs = [bevel_cutter(mats, surf, rp(inset_quad(GRILLE, l=-0.010, r=-0.010, b=-0.010), 0.02),
                       rp(inset_quad(GRILLE, l=0.008, r=0.008, b=0.006, t=0.004), 0.02), 'z', 1, 0.022,
                       SH.nose_z(0.0, 0.59) - 0.045),
          bevel_cutter(mats, surf, rp(INTAKE, 0.03), rp(inset_quad(INTAKE, **INTAKE_BEVEL), 0.03), 'z', 1, 0.045,
                       INTAKE_BACK),
          naca_cutter(mats, surf, NACA, NACA_DEPTH)]
    o = resample(rp(MESH, 0.015), 40)
    i = [tuple(p) for p in offset_poly(o, MESH_BEVEL)]
    # the side openings are dark right up to their outline (the photo's traced edge): black chamfers
    cs.append(bevel_cutter(mats, surf, o, i, 'z', 1, 0.03, 2.12, bevel='trim'))
    cs.append(bevel_cutter(mats, surf, mirror_u(o), mirror_u(i), 'z', 1, 0.03, 2.12, bevel='trim'))
    o, i = rp(BRAKE_DUCT, 0.025), rp(inset_quad(BRAKE_DUCT, **BRAKE_BEVEL), 0.025)
    for s in (1, -1):
        cs.append(bevel_cutter(mats, surf, o if s > 0 else o[::-1], i if s > 0 else i[::-1], 'x', s, 0.045, s * 0.66))
    return cs


def grille(part):
    """Black rolled frame within the painted chamfer. The badge stands free of the recessed mesh.
    Lower down the intercooler's fine dark fins sit behind a row of flatter cooling tubes."""
    z = SH.nose_z(0.0, 0.59) - 0.045
    outer = rounded_poly(inset_quad(GRILLE, l=0.007, r=0.007, b=0.005, t=0.003), 0.02)
    profile = [(-0.003, 0.008), (0.003, 0.012), (0.006, 0.010), (0.008, 0)]
    frame = np.stack([[(x, y, z + h) for x, y in offset_poly(outer, d)] for d, h in profile], axis=1)
    part.grid(frame, 'trim', closed_u=True)
    part.box('trim', -0.037, 0.037, 0.549, 0.617, z - 0.001, z + 0.012, bevel=0.004, segments=1)
    gtr_badge(part, lambda x, y: np.array([x * 0.0012, 0.583 + y * 0.0012, z + 0.012]), 1)
    for y in np.linspace(0.298, 0.406, 10):
        profile = [(0, -0.003), (0.006, -0.002), (0.007, 0), (0.006, 0.002), (0, 0.003)]
        part.grid(np.array([[(x, y + dy, INTAKE_BACK + dz) for dz, dy in profile]
                            for x in (-0.386, 0.386)]), 'cooler')
    for x in (-0.377, -0.125, 0.125, 0.377):
        part.box('trim', x - 0.004, x + 0.004, 0.293, 0.411, INTAKE_BACK, INTAKE_BACK + 0.009)
    for side in (1, -1):
        # A short dividing vane in each of the smaller side ducts.
        part.grid(np.array([[(x * side, y, z) for y, z in ((0.319, 2.12), (0.321, 2.153),
                                                           (0.324, 2.156), (0.327, 2.153), (0.331, 2.12))]
                            for x in (0.514, 0.763)]), 'trim', flip=side < 0)


def splitter(part, surf):
    """Sweep a closed blade round the chin. Its upper edge seats just inside the painted bumper."""
    # Trace the joint across the face at a set height, then from below where it rises under the brake ducts.
    half = [surf.onto(x, 0.164 + 0.016 * (x / 0.78) ** 4, 'z', 1)
            for x in (0, 0.245, 0.46, 0.58, 0.66, 0.72, 0.78)]
    half += [surf.onto(x, z, 'y', -1) for x, z in (
        (0.801, 2.2025), (0.821, 2.1948), (0.830, 2.191), (0.835, 2.188), (0.838, 2.184),
        (0.840, 2.178), (0.840, 2.170), (0.837, 2.151), (0.827, 2.060), (0.825, 1.970),
        (0.812, 1.870), (0.812, 1.810))]
    path = np.array([(-x, h, z) for x, h, z in half[:0:-1]] + half)
    # Bisect the directions in plan so the short segments at the corner carry as much weight as the long ones.
    edges = np.diff(path[:, (0, 2)], axis=0)
    edges /= np.linalg.norm(edges, axis=1)[:, None]
    tangents = np.vstack((edges[0], edges[1:] + edges[:-1], edges[-1]))
    z0, turn, end = half[0][2], 2.145, half[-1][2]
    # Keep the front extremity fixed. It sets the quantisation range for all the trim.
    reach = SH.nose_z(0, 0.16) + 0.040 - z0
    rows = []
    for (x, h, z), (dx, dz) in zip(path, tangents):
        nx, nz = np.array([-dz, dx]) / math.hypot(dx, dz)
        # The shelf narrows around the corners and rises towards the wheel.
        base = 0.106 + 0.067 * max(0, (turn - z) / (turn - end)) ** 1.4
        t = SH._sstep((z - turn) / (z0 - turn))
        w = 0.013 + (reach - 0.013) * t
        deck = base + 0.014 + 0.005 * t
        # A 3 mm bevel on each edge of the blade, then the return up into the paint by 6 mm.
        profile = [(w - 0.003, base), (w, base + 0.003), (w, deck - 0.003), (w - 0.003, deck),
                   (0.001, deck), (-0.003, deck + 0.004), (0, h + 0.006)]
        row = [(x + d * nx, y, z + d * nz) for d, y in profile]
        # Fold the underside back in towards the rear centre without crossing at the tight corners.
        xi, zi = 0.72 * x, end + 0.72 * (z - end)
        rows.append([(xi, (base + h) * 0.5, zi), *row])
    verts = part.grid(np.array(rows), 'trim', closed_v=True)
    # Split the normals along the shelf and underside, keeping the front bevels smooth.
    for a, b in zip(verts, verts[1:]):
        for j in (0, 1, 4, 5, 7):
            part.bm.edges.get((a[j], b[j])).smooth = False
    for cap in (verts[0], verts[-1][::-1]):
        part.bm.faces.new(cap).material_index = part.slot('trim')


def front_fittings(part, surf):
    """lamps laid on the nose, the plate and intercooler in the intake, vent fins, the splitter"""
    head_lamps(part, surf)
    for s in (1, -1):
        # indicator: clear lens with the amber bulb behind
        ind = resample(rounded_poly(INDICATOR if s > 0 else mirror_u(INDICATOR), 0.01), 28)
        bezel = resample(rounded_poly(offset_poly(INDICATOR if s > 0 else mirror_u(INDICATOR), -0.011), 0.02), 32)
        patch(part, surf, bezel, 'z', 1, 'trim', lift=0.002, rings=3)
        # the clear ribbed lens (indicator texture: the amber bulb only a faint glow behind it)
        patch(part, surf, ind, 'z', 1, 'lens_clear', lift=0.005, rings=3)
    grille(part)
    # Number plate off-centre on the existing bracket.
    z = SH.nose_z(PLATE_F[0], 0.36) + 0.006
    w, h = 0.330, 0.165
    x0, y0 = PLATE_F[0] - w / 2, PLATE_F[1]
    part.box('trim', PLATE_F[0] - 0.05, PLATE_F[0] + 0.05, 0.31, 0.42, INTAKE_BACK + 0.001, z - 0.006)
    part.box('trim', x0 - 0.004, x0 + w + 0.004, y0 - 0.004, y0 + h + 0.004, z - 0.008, z - 0.002)
    fix(part.face([(x0, y0, z), (x0 + w, y0, z), (x0 + w, y0 + h, z), (x0, y0 + h, z)], 'plate', smooth=False,
                  uvs=[(0, 0), (1, 0), (1, 1), (0, 1)]), np.array((0, 0, 1.0)))
    for x in (x0 + 0.22 * w, x0 + 0.78 * w):
        part.cylinder('badge', (x, y0 + h - 0.018, z + 0.0015), 0.006, 0.004, axis='z', segments=8, smooth=False)
    splitter(part, surf)


# ---------------------------------------------------------------- the tail

# (x, y, lens radius): the red lenses traced on the tail-on (r37) and rear 3/4 photos (r38, r11), ellipses fitted
# (tools/lamptrace.py) and carried back onto the body (lampback.py); the outer lamps sit higher than the inner ones
TAIL_LAMPS = [(0.690, 0.832, 0.102), (0.485, 0.806, 0.078)]
TAIL_YAW = [math.radians(15.0), math.radians(10.0)]       # turned outwards (round lenses seen narrower than tall)
PLATE_R = [(-0.19, 0.315), (0.19, 0.315), (0.19, 0.515), (-0.19, 0.515)]


def rear_cutters(mats):
    return [prism(mats, rounded_poly(PLATE_R, 0.02), 'z', -2.27, -2.7, back='trim', wall='paint')]


def tail_lamp(part, surf, x, y, R, centre_mat, yaw):
    """A section through the round lamp, swept in its own tilted plane. The lip beds into the curved
    wing, the seal steps back under it and the annular lens rolls over at both edges. The smaller optic
    in the centre has its own recess and dome. Share vertices around the sweep for continuous highlights."""
    sg = 1 if x > 0 else -1
    c = surf.onto(x, y, 'z', -1)
    ex = np.array((math.cos(yaw), 0.0, sg * math.sin(yaw)))
    ey = np.array((0.0, 1.0, 0.0))
    out = np.cross(ey, ex)
    hole = 0.51 if R > 0.09 else 0.545
    # radius, distance out of the panel (m), material of the span to the next ring
    profile = [(R + 0.014, 0.000, 'paint'), (R + 0.011, 0.005, 'paint'), (R + 0.008, 0.006, 'paint'),
               (R + 0.006, 0.005, 'trim'), (R + 0.005, 0.002, 'trim'), (R + 0.002, 0.003, 'chrome'),
               (R, 0.006, 'taillight'), (R * 0.984, 0.011, 'taillight'), (R * 0.94, 0.016, 'taillight'),
               (R * 0.83, 0.019, 'taillight'), (R * 0.68, 0.021, 'taillight'), (R * 0.59, 0.020, 'taillight'),
               (R * hole, 0.017, 'trim'), (R * (hole - 0.03), 0.014, 'trim'), (R * (hole - 0.06), 0.016, centre_mat),
               (R * (hole - 0.08), 0.020, centre_mat), (R * 0.36, 0.023, centre_mat), (R * 0.21, 0.025, centre_mat)]
    segs = 44 if R > 0.09 else 36
    angle = np.arange(segs) * (2 * math.pi / segs)
    rays = np.cos(angle)[:, None] * ex + np.sin(angle)[:, None] * ey
    points = np.stack([c + r * rays + (h + 0.0006) * out for r, h, _ in profile], axis=1)
    for row in points:
        # The base must close against the sheet metal even where it turns under the C pillar.
        p = row[0]
        hit = surf.onto(p[0], p[1], 'z', -1)
        if hit is not None:
            p[2] = hit[2] + 0.001

    def uv(i, j):
        r, _, mat = profile[j]
        scale = 0.48 * r / (R * (hole - 0.06 if mat == centre_mat else 1.0))
        return (0.5 + sg * scale * math.cos(angle[i]), 0.5 + scale * math.sin(angle[i]))

    verts = part.grid(points, None, closed_u=True, flip=True, mats=lambda i, j: profile[j][2], uv=uv)
    centre = part.bm.verts.new(K.B(*(c + 0.026 * out)))
    for i in range(segs):
        k = (i + 1) % segs
        face = part.bm.faces.new((verts[k][-1], verts[i][-1], centre))
        face.smooth = True
        face.material_index = part.slot(centre_mat)
        for loop, coord in zip(face.loops, (uv(k, -1), uv(i, -1), (0.5, 0.5))):
            loop[part.uv].uv = coord


def small_lamp(part, surf, x, y, width, height, mat):
    """The lid and bumper lamps are fixed trim. Roll their edges down into a dark seal, carrying
    the curve of the underlying panel across the lamp, including the lid's upper crease."""
    def distances(w):
        return [-0.003, 0, 0.002, 0.005, w / 2, w - 0.005, w - 0.002, w, w + 0.003]

    grid, coords = [], []
    for u in distances(width):
        row, uv = [], []
        for v in distances(height):
            dx, dy = min(u, width - u), min(v, height - v)
            # A rounded rectangle with a 7 mm outer radius.
            a, b = max(0, 0.007 - dx), max(0, 0.007 - dy)
            k = max(0, 1 - (0.007 - min(dx, dy)) / max(math.hypot(a, b), 1e-6))
            px = u + math.copysign(k * a, width / 2 - u)
            py = v + math.copysign(k * b, height / 2 - v)
            lift = np.interp(min(dx, dy), [-0.003, 0, 0.002, 0.005, height / 2], [-0.001, 0.001, 0.002, 0.00306, 0.004])
            if min(dx, dy) <= 0:
                lift -= 0.003 * k
            p = surf.onto(x + px - width / 2, y + py - height / 2, 'z', -1)
            row.append(p - np.array([0, 0, lift]))
            uv.append((px / width, py / height))
        grid.append(row)
        coords.append(uv)

    part.grid(np.array(grid), mat, flip=True, uv=lambda i, j: coords[i][j],
              mats=lambda i, j: 'trim' if i in (0, 7) or j in (0, 7) else mat)


def boot_badges(part, surf):
    """Roundel and raised two-colour GT-R in place of the two rectangular blocks on the lid (r37).
    Letter outlines in mm looking at the rear, centred on the original badge position."""
    x, y = -0.270, 0.790
    z = surf.onto(x, y, 'z', -1)[2]
    part.lathe([(0.016, 0.003), (0.016, -0.003), (0.014, -0.005), (0.011, -0.005), (0.010, -0.002)],
               'badge', (x, y, z), axis='z', segments=20, flip=True)
    part.box('badge', x - 0.019, x + 0.019, y - 0.004, y + 0.004, z - 0.006, z - 0.002, bevel=0.001, segments=1)

    gtr_badge(part, lambda u, v: surf.onto(-0.290 - u * 0.001, 0.712 + v * 0.001, 'z', -1), -1)


def gtr_badge(part, surface, side):
    """Hand-drawn outlines shared by the boot and grille badges."""
    def letter(outline, mat='badge', lift=0.004):
        pts = [surface(u, v) for u, v in outline]
        front = [p + (0, 0, side * lift) for p in pts]
        fix(part.face(front, mat, smooth=False), (0, 0, side))
        if mat == 'badge':
            part.grid(np.array(list(zip(pts, front))), mat, smooth=False, closed_u=True)

    letter([(-2, 23), (-22, 23), (-28, 19), (-29, 11), (-25, 6), (-2, 6), (-1, 16),
            (-15, 16), (-16, 12), (-8, 12), (-8, 10), (-20, 10), (-22, 12), (-21, 17), (-18, 19), (-3, 19)])
    letter([(1, 23), (30, 23), (29, 18), (18, 18), (17, 6), (10, 6), (11, 18), (0, 18)])
    letter([(-25, 4), (13, 4), (20, 1), (22, -5), (20, -10), (14, -13), (26, -24), (10, -24),
            (-1, -14), (-7, -14), (-8, -24), (-20, -24), (-18, -1), (-25, -1)])
    letter([(-21, 2), (13, 2), (18, 0), (20, -5), (18, -9), (10, -12), (21, -22), (11, -22),
            (0, -12), (-9, -12), (-10, -22), (-18, -22), (-16, 0), (-21, 0)], 'badge_red', 0.005)
    letter([(-8, -2), (7, -2), (10, -4), (9, -7), (6, -8), (-9, -8)], 'trim', 0.006)


def rear_fittings(part, surf_body, surf_bumper):
    for (x, y, R), yaw in zip(TAIL_LAMPS, TAIL_YAW):
        for s in (1, -1):
            tail_lamp(part, surf_body, s * x, y, R, 'lens_reflex' if x > 0.6 else 'lens_turn', yaw)
    small_lamp(part, surf_body, 0.0, 0.9445, 0.184, 0.029, 'lens_red')
    # Reverse lamp on the left, fog lamp on the right.
    small_lamp(part, surf_bumper, 0.2675, 0.4985, 0.135, 0.071, 'lens_clear')
    small_lamp(part, surf_bumper, -0.2675, 0.4985, 0.135, 0.071, 'lens_red')
    boot_badges(part, surf_body)
    # plate on the recess back
    z = -2.27 - 0.003
    w, h, y0 = 0.330, 0.165, 0.332
    fix(part.face([(w / 2, y0, z), (-w / 2, y0, z), (-w / 2, y0 + h, z), (w / 2, y0 + h, z)], 'plate', smooth=False,
                  uvs=[(0, 0), (1, 0), (1, 1), (0, 1)]), np.array((0, 0, -1.0)))
    for x in (-w * 0.28, w * 0.28):
        part.cylinder('badge', (x, y0 + h - 0.018, z - 0.0015), 0.006, 0.004, axis='z', segments=8, smooth=False)
    diffuser(part)


def diffuser(part):
    """V-spec rear diffuser: a black undertray below the bumper with fins, notched round the tailpipe"""
    zf = lambda x: -2.30 + 0.10 * (x / 0.86) ** 2
    # Both outboard tabs end inside the painted fins. At 0.78 m they broke through the back corners.
    end = 0.66
    xs = np.linspace(0.0, 0.36, 7)
    edge = [(x, zf(x)) for x in xs] + [(0.40, -1.90), (0.64, -1.90), (end, zf(end))]
    ring = edge[::-1] + [(-x, z) for x, z in edge[1:]] + [(-end, -1.85), (end, -1.85)]
    slab(part, dedupe(ring), 0.235, 0.247, 'trim')
    for x in (-0.36, -0.18, 0.0, 0.18, 0.36):
        part.box('trim', x - 0.004, x + 0.004, 0.17, 0.236, zf(x) + 0.01, -1.95)


EXHAUST = (0.52, 0.272, -2.29)          # the tailpipe's mouth: in the recess under the bumper's lower edge (r37)


def exhaust(mats, parent):
    """the stock single tailpipe, car's left, under the bumper"""
    part = K.Part('exhaust')
    x, y, z = EXHAUST
    prof = [(0.040, 0.30), (0.046, 0.06), (0.054, 0.02), (0.057, 0.003), (0.057, 0.0), (0.052, -0.002),
            (0.049, 0.0), (0.047, 0.08)]
    part.lathe(prof[:-1], 'chrome', (x, y, z), axis='z', segments=24, flip=True)
    part.lathe(prof[-2:], 'trim', (x, y, z), axis='z', segments=24, flip=True)
    part.cylinder('trim', (x, y, z + 0.05), 0.0375, 0.004, axis='z', segments=16)
    o = part.build(mats)
    o.parent = parent
    return o

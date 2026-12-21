"""
Parts added onto the R34's finished shell: the adjustable rear wing on two stays, door mirrors on their sails, wipers
and washer nozzles, door handles, side repeaters and the bonnet / door / lid / fuel-lid shut lines, and a basic
interior seen through the glass (lining of the cabin, dash, steering wheel on the right, front buckets, rear bench,
console, parcel shelf).

Wing (tail-on photo, 1999 V-Spec 1): span 1.55 m, stays at |x| 0.47, top of the plane at y 1.21, chord over the
lid's rear half with the black adjustable flap behind. Mirrors: housing about 0.17 x 0.10 x 0.11 m on a black sail at
the window's front corner.
"""
import itertools
import math

import bmesh
import numpy as np
from mathutils import Matrix

import r34_fit as FIT
import r34_kit as K
import r34_shell as SH


class Surfaces:
    """ray casts against several meshes, nearest hit"""

    def __init__(self, *objs):
        self.s = [FIT.Surface(o) for o in objs]

    def onto(self, u, v, axis, side, lift=0.0):
        best = None
        for s in self.s:
            p = s.onto(u, v, axis, side, lift)
            if p is not None and (best is None or p[FIT.AX[axis]] * side > best[FIT.AX[axis]] * side):
                best = p
        return best


def quad(part, q, mat, want, smooth=False, uvs=None):
    FIT.fix(part.face([tuple(p) for p in q], mat, smooth=smooth, uvs=uvs), np.asarray(want, float))


def loft(part, sections, mat, smooth=True, cap0=True, cap1=True, mats=None):
    """faces between closed sections (lists of points of equal length); normals away from each section's centre"""
    for i in range(len(sections) - 1):
        A, Bs = np.array(sections[i]), np.array(sections[i + 1])
        c = 0.5 * (A.mean(axis=0) + Bs.mean(axis=0))
        n = len(A)
        for j in range(n):
            j2 = (j + 1) % n
            q = [A[j], A[j2], Bs[j2], Bs[j]]
            m = mats(i, j) if mats else mat
            quad(part, q, m, np.mean(q, axis=0) - c, smooth=smooth)
    for S, other, on in ((sections[0], sections[1], cap0), (sections[-1], sections[-2], cap1)):
        if on:
            S = np.array(S)
            quad(part, S, mat, S.mean(axis=0) - np.array(other).mean(axis=0))


# ---------------------------------------------------------------- wing

WING_X = 0.775
# the wing stands over the lid's rear part (SH.TAIL_Z). -0.03 (2026-11-18, tools/gate/r34wing.py: the wing moved along
# the car against the outlines): the side view r36, r38 and the tail-on want it further forward than -0.085, the rear
# 3/4 r11 further back; at -0.03 each of the four is as good as or better than with the old tail
WING_DZ = -0.03
STAY_X = 0.47


def airfoil(n=14):
    """closed section (chord c 0..1 from the leading edge, y offset) for a cambered plane, ccw from the trailing edge"""
    up, lo = [], []
    for k in range(n + 1):
        c = 0.5 - 0.5 * math.cos(math.pi * k / n)
        t = 0.12 * (1.4845 * math.sqrt(c) - 0.63 * c - 1.758 * c * c + 1.4215 * c ** 3 - 0.5075 * c ** 4)
        camber = 0.035 * math.sin(math.pi * c)
        up.append((c, camber + t / 2))
        lo.append((c, camber - t / 2))
    return up[::-1] + lo[1:-1]


def wing(part, deck_y):
    foil = airfoil()
    xs = list(np.linspace(-WING_X, WING_X, 17))
    secs = []
    for x in xs:
        t = abs(x) / WING_X
        chord = 0.25 - 0.03 * max(0.0, (t - 0.85) / 0.15) ** 2
        le_z = -1.86 + WING_DZ - 0.012 * t * t
        y0 = 1.152 - 0.018 * max(0.0, (t - 0.80) / 0.20) ** 1.5
        sec = []
        for c, yo in foil:
            # the plane tilts nose-down slightly (rear edge higher): angle of attack for downforce
            sec.append((x, y0 + yo * chord + 0.03 * c, le_z - c * chord))
        secs.append(sec)
    loft(part, secs, 'paint', smooth=True)
    # adjustable flap (black) on top of the trailing edge
    fx = np.linspace(-WING_X + 0.035, WING_X - 0.035, 9)
    fsecs = []
    for x in fx:
        sec = []
        for c, yo in airfoil(8):
            sec.append((x, 1.194 + yo * 0.075 + 0.045 * c, -2.06 + WING_DZ - c * 0.075))
        fsecs.append(sec)
    loft(part, fsecs, 'trim', smooth=True)
    # rounded pods closing the plane's tips
    for s in (1, -1):
        pod = []
        for k in range(1, 10):
            a = math.pi * k / 10
            x = s * (WING_X - 0.03 + 0.06 * (0.5 - 0.5 * math.cos(a)))
            r = math.sin(a)
            sec = []
            for j in range(16):
                b = 2 * math.pi * j / 16
                sec.append((x, 1.17 + 0.03 * r * math.sin(b) + 0.012 * math.cos(b),
                            -1.99 + WING_DZ + 0.14 * r * math.cos(b)))
            pod.append(sec)
        loft(part, pod, 'paint', smooth=True)
        # Short end brackets support the flap above the trailing edge.
        x = s * (WING_X - 0.040)
        part.box('trim', x - 0.004, x + 0.004, 1.145, 1.217, -2.107 + WING_DZ, -2.065 + WING_DZ,
                 bevel=0.002, segments=1)
    # stays: tapered blades from the lid to the plane
    for s in (1, -1):
        x = s * STAY_X
        secs = []
        for y, zc, ch, w in ((deck_y(x, -1.98 + WING_DZ) - 0.01, -1.99 + WING_DZ, 0.17, 0.034),
                             (1.05, -1.975 + WING_DZ, 0.13, 0.028), (1.155, -1.965 + WING_DZ, 0.10, 0.024)):
            sec = []
            for j in range(10):
                a = 2 * math.pi * j / 10
                sec.append((x + w / 2 * math.sin(a), y, zc + ch / 2 * math.cos(a)))
            secs.append(sec)
        loft(part, secs, 'paint', smooth=True, cap0=False, cap1=False)


# ---------------------------------------------------------------- mirrors, wipers, handles, lines


def corner_poly(pts, radii, seg=4):
    """a closed polygon with its own radius at each corner"""
    out = []
    n = len(pts)
    for i in range(n):
        p0, p1, p2 = (np.array(pts[k % n], float) for k in (i - 1, i, i + 1))
        a, b = p0 - p1, p2 - p1
        la, lb = np.linalg.norm(a), np.linalg.norm(b)
        rr = min(radii[i], la * 0.45, lb * 0.45)
        q0, q2 = p1 + a / la * rr, p1 + b / lb * rr
        for k in range(seg + 1):
            t = k / seg
            out.append(tuple((1 - t) ** 2 * q0 + 2 * t * (1 - t) * p1 + t * t * q2))
    return out


def mirror(part, surf, s):
    """door mirror: a body-coloured wedge on a short black foot at the window's front corner, glass at the back"""
    hit = surf.onto(0.47, 0.925, 'x', s)
    xs = abs(hit[0]) if hit is not None else 0.80
    # black sail on the window's front corner
    sail = [(0.735, 0.935), (0.43, 0.935), (0.45, 0.975), (0.66, 1.055), (0.73, 1.06)]
    if s < 0:
        sail = sail[::-1]
    FIT.patch(part, surf, FIT.resample(sail, 20), 'x', s, 'trim', lift=0.003, rings=2)
    # foot
    x0, x1 = xs - 0.036, xs + 0.06
    part.box('trim', min(s * x0, s * x1), max(s * x0, s * x1), 0.952, 0.992, 0.425, 0.505, bevel=0.008)
    # housing: sections across the mirror's span, from the foot out to the rounded outer end
    secs = []
    n = 9
    for k in range(n):
        t = k / (n - 1)
        x = xs + 0.045 + 0.175 * t
        zb, zf = 0.382 + 0.008 * t, 0.535 - 0.050 * t ** 1.3
        yb, yt = 0.952 + 0.012 * t, 1.088 - 0.012 * t
        if t > 0.75:                                   # round the outer end off
            e = (t - 0.75) / 0.25
            c = 1 - 0.55 * e ** 2
            zm, ym = 0.5 * (zb + zf), 0.5 * (yb + yt)
            zf, yb, yt = zm + (zf - zm) * c, ym + (yb - ym) * c, ym + (yt - ym) * c
            zb = zb + (zm - zb) * 0.35 * e ** 2
            x = xs + 0.045 + 0.175 * (0.75 + 0.25 * math.sin(e * math.pi / 2))
        loop = corner_poly([(zb, yb), (zf, yb + 0.012), (zf, yt - 0.01), (zb, yt)], [0.008, 0.03, 0.04, 0.008], 4)
        loop = FIT.resample(loop, 28)
        secs.append([(s * x, y, z) for z, y in loop])
    # Keep the same profile, sharing the crown's normals across the painted housing.
    part.grid(np.array(secs), 'paint', closed_v=True, flip=s < 0)
    quad(part, secs[0], 'paint', (-s, 0, 0))
    quad(part, secs[-1], 'paint', (s, 0, 0))
    # the glass on the flat back
    xa, xb = xs + 0.06, xs + 0.18
    gl = FIT.rounded_poly([(xa, 0.966), (xb, 0.972), (xb, 1.070), (xa, 1.074)], 0.012)
    pts = [(s * x, y, 0.382 + 0.008 * (x - xs - 0.045) / 0.175 - 0.002) for x, y in gl]
    c = np.mean(np.array(pts), axis=0)
    for a, b in zip(pts, pts[1:] + pts[:1]):
        quad(part, [a, b, tuple(c)], 'chrome', (0, 0, -1))


def frames(part, glass):
    """black frames round the glass: door sashes and the quarter window's surround, the windscreen's and the
    backlight's ceramic border"""
    bm = bmesh.new()
    bm.from_mesh(glass.data)
    bm.transform(glass.matrix_world)
    bm.normal_update()
    for e in bm.edges:
        if len(e.link_faces) != 1:
            continue
        f = e.link_faces[0]
        a, b = np.array(K.G(e.verts[0].co)), np.array(K.G(e.verts[1].co))
        n = np.array(K.G(f.normal))
        c = np.array(K.G(f.calc_center_median()))
        d = b - a
        L = np.linalg.norm(d)
        if L < 1e-6:
            continue
        inward = np.cross(n, d / L)
        if np.dot(inward, c - a) < 0:
            inward = -inward
        w = 0.042 if abs(n[0]) < 0.55 else 0.024
        lift = n * 0.0025
        ext = d / L * 0.004          # overlap neighbours at the corners
        # Carry the outer edge of the seal onto the pillar. Even before
        # quantisation an elevated edge exactly above the join shows daylight.
        lip = -inward * 0.005 + n * 0.0015
        q = [a - ext + lip, b + ext + lip, b + ext + inward * w + lift, a - ext + inward * w + lift]
        quad(part, q, 'trim', n)
    bm.free()


def wipers(part, surf):
    for (x0, x1, z, px) in ((-0.64, -0.05, 0.855, -0.04), (-0.07, 0.55, 0.892, 0.46)):
        # blade: a low ridge lying on the glass
        n = 8
        pts = [(x0 + (x1 - x0) * k / n, z) for k in range(n + 1)]
        top = [surf.onto(x, zz, 'y', 1, 0.014) for x, zz in pts]
        for w, lift in ((0.010, 0.014),):
            for a, b, pa, pb in zip(top[:-1], top[1:], pts[:-1], pts[1:]):
                if a is None or b is None:
                    continue
                fa = surf.onto(pa[0], pa[1] + 0.009, 'y', 1, 0.003)
                fb = surf.onto(pb[0], pb[1] + 0.009, 'y', 1, 0.003)
                ra = surf.onto(pa[0], pa[1] - 0.009, 'y', 1, 0.003)
                rb = surf.onto(pb[0], pb[1] - 0.009, 'y', 1, 0.003)
                if any(p is None for p in (fa, fb, ra, rb)):
                    continue
                quad(part, [fa, fb, b, a], 'trim', (0, 0.6, 1))
                quad(part, [a, b, rb, ra], 'trim', (0, 0.6, -1))
        # arm from the pivot (on the cowl) to the blade's middle
        xm = 0.5 * (x0 + x1)
        arm = [(px, 0.80), (xm + 0.04 * np.sign(px - xm), z + 0.01)]
        for k in range(6):
            t0, t1 = k / 6, (k + 1) / 6
            p0 = (arm[0][0] + (arm[1][0] - arm[0][0]) * t0, arm[0][1] + (arm[1][1] - arm[0][1]) * t0)
            p1 = (arm[0][0] + (arm[1][0] - arm[0][0]) * t1, arm[0][1] + (arm[1][1] - arm[0][1]) * t1)
            d = np.array(p1) - np.array(p0)
            nrm = np.array((-d[1], d[0])) / np.linalg.norm(d) * 0.007
            q = [surf.onto(*(np.array(p) + o), 'y', 1, 0.02) for p, o in ((p0, -nrm), (p1, -nrm), (p1, nrm), (p0, nrm))]
            if all(p is not None for p in q):
                quad(part, q, 'trim', (0, 1, 0))
        pv = surf.onto(px, 0.80, 'y', 1)
        part.cylinder('trim', (px, (pv[1] if pv is not None else 0.98) + 0.012, 0.80), 0.016, 0.024, axis='y',
                      segments=10)
    # washer nozzles on the bonnet's rear edge
    for x in (-0.22, 0.22):
        p = surf.onto(x, 0.95, 'y', 1)
        if p is not None:
            part.box('trim', x - 0.012, x + 0.012, p[1] - 0.004, p[1] + 0.009, 0.94, 0.965, bevel=0.003)


def handles(part, surf):
    for s in (1, -1):
        rec = FIT.rounded_poly([(-0.42, 0.826), (-0.21, 0.826), (-0.21, 0.866), (-0.42, 0.866)], 0.014)
        lever = FIT.rounded_poly([(-0.405, 0.836), (-0.24, 0.836), (-0.24, 0.857), (-0.405, 0.857)], 0.009)
        if s < 0:
            rec, lever = rec[::-1], lever[::-1]
        FIT.patch(part, surf, FIT.resample(rec, 24), 'x', s, 'trim', lift=0.0012, rings=2)
        FIT.patch(part, surf, FIT.resample(lever, 24), 'x', s, 'paint', lift=0.006, rings=2)
        # side repeater behind the front wheel
        rep = FIT.rounded_poly([(0.80, 0.708), (0.87, 0.708), (0.87, 0.732), (0.80, 0.732)], 0.01)
        if s < 0:
            rep = rep[::-1]
        FIT.patch(part, surf, FIT.resample(rep, 20), 'x', s, 'amber', lift=0.002, rings=2)


def door_line(part, surf, stations):
    """the low character line on the doors (y ~0.52) from the front wheel arch to the rear one: a small ridge whose
    upper face tilts up (it catches the sky, a light line on photos) above a long shallow face back into the side"""
    prof = [(0.540, 0.0006), (0.535, 0.0006), (0.522, 0.0049),
            (0.519, 0.0050), (0.496, 0.0006), (0.488, 0.0006)]
    # Match the shell stations across the step into the front wing. Offset along X so
    # each row stays on its station and the smooth ridge keeps the door seam's UVs.
    end, fade = 0.985, 0.060
    zs = np.r_[-end, stations[np.abs(stations) < end - 0.005], end]
    taper = SH.bump(zs, -end + fade, end - fade, fade)
    for s in (1, -1):
        rows = []
        for z, t in zip(zs, taper):
            rows.append([surf.onto(z, y, 'x', s) + (s * (0.0006 + t * (lift - 0.0006)), 0, 0)
                         for y, lift in prof])
        part.grid(np.array(rows), 'paint', flip=s < 0)


def arch_lips(part, surf):
    """the wheel arches' rolled lips: a low bead round each opening, standing on the wing's own surface, and the
    flange turned in behind it (the cut-out alone left a paper edge and an arch that read as a hole in a flat side)"""
    # (beyond the opening, proud): 4 mm proud at most; at 7.4 mm the car was 1,804 mm over the rear lips (gate)
    prof = [(0.034, 0.0004), (0.024, 0.0015), (0.013, 0.0035), (0.004, 0.0040)]
    for (zc, yc, r) in (SH.ARCH_F, SH.ARCH_R):
        for s in (1, -1):
            rows = []
            for a in np.radians(np.linspace(-22, 202, 113)):
                ca, sa = math.cos(a), math.sin(a)
                at = lambda rad, x: np.array((x, yc + rad * sa, zc + rad * ca))
                # The foot of the bead has to bridge the sharp roll under the rear sill.
                # Tuck it back against the panel at the ends, keeping the crown at 4 mm.
                extra = 0.0
                if zc < 0:
                    foot = yc + (r + prof[0][0]) * sa
                    # 0.235 mm keeps the old length of the details mesh after the fitted
                    # displacement. Both arches share its position quantisation bounds.
                    extra = np.interp(foot, (0.205, 0.22, 0.25, 0.34), (0, 0.0015, 0.0015, 0.000235))
                row = [surf.onto(zc + (r + d) * ca, yc + (r + d) * sa, 'x', s,
                                 lift + extra * (1 - lift / prof[-1][1])) for d, lift in prof]
                # not across a vent or a seam: the lip lies on one sheet
                if any(p is None for p in row) or max(p[0] * s for p in row) - min(p[0] * s for p in row) > 0.016:
                    rows.append(None)
                    continue
                x = row[-1][0]
                row += [at(r - 0.003, x - s * 0.0015), at(r - 0.004, x - s * 0.010), at(r - 0.002, x - s * 0.036)]
                rows.append(row)
            # Share the normals around each uninterrupted run, keeping the breaks at panel seams.
            for valid, run in itertools.groupby(rows, key=lambda row: row is not None):
                if valid:
                    strip = list(run)
                    if len(strip) > 1:
                        part.grid(np.array(strip), 'paint', flip=s > 0)


def _shut_map(paint):
    """One neutral rounded corner, rotated/reflected/reused on every panel. A straight run reads
    only across a leg (zero UV derivative along it). Mipmaps integrate the shadow as it goes subpixel.
    The shoulder feathers into the paint. White outside, including (0, 0) on all other paint parts."""
    from car_common import new_image
    t = np.arange(256) + 0.5 - 128  # millimetres
    u, v = np.meshgrid(t, t)
    d = np.abs(np.hypot(np.minimum(u - 18, 0), np.minimum(v - 18, 0)) - 18)
    # Recess and softer edge occlusion. End each leg with a short fade for the open ends.
    depth = (0.67 * np.exp(-(d / 1.86) ** 4) + 0.17 * np.exp(-(d / 3.4) ** 2))
    fade = np.clip((100 - np.maximum(u, v)) * 0.125, 0, 1)
    value = 1 - depth * fade
    nt = paint.node_tree
    image = nt.nodes.new('ShaderNodeTexImage')
    # Car paint uses this image name to identify the panel shadow through GLTFLoader.
    image.image = new_image('panel_seams', np.repeat(value[..., None], 3, -1))
    base = nt.nodes['Principled BSDF'].inputs['Base Color']
    multiply = nt.nodes.new('ShaderNodeMix')
    multiply.name = 'Panel shadow'
    multiply.data_type = 'RGBA'
    multiply.blend_type = 'MULTIPLY'
    multiply.inputs[0].default_value = 1
    multiply.inputs[6].default_value = base.default_value
    nt.links.new(image.outputs['Color'], multiply.inputs[7])
    nt.links.new(multiply.outputs[2], base)


def _shut_uv(X, Y, Z):
    """Pick a chart by face centre, before the fitted displacement. Its two coordinates measure
    inwards from adjacent edges. Use both legs at a corner, one leg along a straight edge."""
    a = abs(X)

    def leg(d, end):
        return d, max(0.042, 0.096 - end)

    def corner(u, v):
        return min(0.090, u), min(0.090, v)

    if a > 0.71 and -0.72 < Z < 0.816 and 0.16 < Y < 0.995:
        # Follow the sill at the bottom, the ridge half-way up and the window seal at the top.
        def door(x, y, z):
            if Z > 0.05:
                d = 0.735 - (y - 0.24) / 46 - z
                end = 0.94
            else:
                d = z + 0.615 + (y - 0.24) / 92 - 0.29 * max(0, y - 0.64) ** 2
                end = 1.003
            return corner(d, y - 0.24) if Y < 0.47 else leg(d, end - y)
        return door
    if X < -0.80 and -1.8 < Z < -1.48 and 0.66 < Y < 0.91:
        return lambda x, y, z: (0.092 - abs(z + 1.64), 0.078 - abs(y - 0.79))
    if Z > 2.11 and a < 0.55 and 0.65 < Y < 0.77:
        return lambda x, y, z: leg(y - float(SH.BONNET_EDGE(x)) + 0.004, 0.461 - x)
    if 0.82 < Z < 2.19 and Y > 0.732 and a < 0.815:
        def bonnet(x, y, z):
            edge = 0.735 + (z - 0.875) * 0.016 + max(0, z - 1.50) * 0.032
            if Z > 1.15:
                return leg(edge - x, y - 0.753 + max(0, 2.08 - z))
            return corner(edge - x, z - 0.875)
        return bonnet
    if Z < -1.433 and Y > 0.60 and a < 0.71:
        # Unroll the rear face into the deck at the swept lip. Both faces then read the same curve.
        def boot(x, y, z):
            height = y + z - SH.lamp_face_z(x, y)
            shoulder = 0.92 + 0.40 * (x - 0.39) - 0.64 * (x - 0.39) ** 2
            width = 0.64 + (-z - 1.53) * 0.0106 - max(0, -z - 2.0) * 0.046
            if Z > -1.92:
                return corner(width - x, -1.53 - z)
            if a > 0.495:
                return corner(width - x, height - shoulder)
            if Y > 0.79:
                return corner(x - 0.375, shoulder - height)
            return corner(0.375 - x, y - 0.672)
        return boot
    return None


def shut_lines(paint, parts):
    _shut_map(paint)
    for name, obj in parts:
        if name not in ('shell', 'details', 'fittings'):
            continue
        mesh = obj.data
        uv = mesh.uv_layers.active.data
        for f in mesh.polygons:
            if mesh.materials[f.material_index] != paint:
                continue
            # Painted lamp surrounds and handle levers must not read the optics' UVs.
            for i in f.loop_indices:
                uv[i].uv = (0, 0)
            if name == 'fittings' or (name == 'details' and not 0.485 < f.center.z < 0.545):
                continue
            chart = _shut_uv(*K.G(f.center))
            if chart is None:
                continue
            coords = []
            for i in f.loop_indices:
                x, y, z = K.G(mesh.vertices[mesh.loops[i].vertex_index].co)
                coords.append(chart(abs(x), y, z))
            us, vs = zip(*coords)
            if max(us) < -0.016 or max(vs) < -0.016 or min(min(us), min(vs)) > 0.035:
                continue
            for i, (u, v) in zip(f.loop_indices, coords):
                uv[i].uv = (0.5 + max(-0.11, min(u, 0.11)) / 0.256, 0.5 + max(-0.11, min(v, 0.11)) / 0.256)
        mesh.update()


# ---------------------------------------------------------------- interior


def rbox(part, mat, centre, size, rot_x=0.0, bevel=0.01):
    """a bevelled box rotated about x (game frame), for seats"""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(size[0], size[2], size[1]), verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, profile=0.5, affect='EDGES',
                        clamp_overlap=True)
    m = Matrix.Translation(K.B(*centre)) @ Matrix.Rotation(rot_x, 4, 'X')   # rot_x < 0 leans the top back
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    part.merge(bm, mat, smooth=True)


# Seat the back of the arm rest 20 mm into the door card.
ARM_REST_X = 0.795


def lining(part, grid, classify):
    """The inner face of the cabin. Keep the 25 mm reveal by the windows."""
    P, named, us, vs, S = grid
    zs = S[:, 0, 2]
    nr = S.shape[1]
    # Under the belt line, a 25 mm skin left the arm rests in midair and cast bands
    # through the paint in low sun. Ease the deeper cards back into the pillars.
    card = SH.bump(zs, -0.70, 0.56, 0.20)
    rows = [i for i in range(len(us)) if -1.52 < zs[i] < 0.86]
    rows = rows[::2] + ([rows[-1]] if (len(rows) - 1) % 2 else [])
    cols = list(range(4, nr, 2)) + ([nr - 1] if (nr - 1 - 4) % 2 else [])
    for i, i1 in zip(rows[:-1], rows[1:]):
        for j, j1 in zip(cols[:-1], cols[1:]):
            if all(classify(a, b) == 'glass' for a in range(i, i1) for b in range(j, j1)):
                continue
            # keep clear of the wheel arches: down to the sill only between the arches (the door cards: with glass
            # one can see through, a door without its card shows the paint's own back)
            zq = 0.5 * (zs[i] + zs[i1])
            if j < (6 if -0.95 < zq < 0.80 else 18):
                continue
            for sg in (1, -1):
                q = []
                for (a, b) in ((i, j), (i1, j), (i1, j1), (i, j1)):
                    p = S[a, b].copy()
                    p[0] *= sg
                    d = np.array((-p[0], 0.72 - p[1], 0.0))
                    nd = np.linalg.norm(d)
                    inside = p + d / max(nd, 1e-6) * 0.025
                    if vs[b] <= 10:
                        inside[0] += (sg * (ARM_REST_X - 0.020) - inside[0]) * card[a]
                    q.append(inside)
                c = np.mean(q, axis=0)
                # grey lining over the belt (roof, pillars), dark door cards under it
                quad(part, q, 'c_lining' if c[1] > 0.97 else 'interior', np.array((0.0, 0.72, c[2])) - c, smooth=True)

    # Continue the inner skin to the edges of the glass. The coarse bands
    # above are inset 25 mm and otherwise leave the back of each pillar open.
    def inner(i, j, offset):
        x, y, z = S[i, j]
        d = np.array((-x, 0.72 - y, 0.0))
        return S[i, j] + d * (offset / max(1e-6, np.linalg.norm(d)))

    def strip(a, b, material='interior'):
        for v, w, r, s in zip(a, a[1:], b[1:], b):
            if np.linalg.norm(np.cross(w - v, s - v)) < 1e-8:
                continue
            for sign in (-1, 1):
                face = [p * (sign, 1, 1) for p in (v, w, r, s)]
                center = np.mean(face, axis=0)
                quad(part, face, material, np.array((0, 0.72, center[2])) - center)

    # Each reveal starts on a sampled edge, long straight runs use every
    # second station. The direction across the roof is on the finer grid.
    for j in (12, 13, 14, 15):
        col = int(np.argmin(np.abs(vs - j)))
        run = []
        for i in range(rows[0], rows[-1] + 1):
            split = (classify(i, col - 1) == 'glass') != (classify(i, col) == 'glass')
            if split:
                run.append(i)
            if run and (not split or i == rows[-1]):
                samples = run[::2] + [run[-1] + 1]
                strip([inner(k, col, 0.003) for k in samples],
                      [inner(k, col, 0.031) for k in samples])
                run = []
    # Close against the cowl, the two upper headers and the parcel shelf.
    for i in range(rows[0], rows[-1] + 1):
        if (classify(i - 1, nr - 2) == 'glass') == (classify(i, nr - 2) == 'glass'):
            continue
        cols = [int(np.argmin(np.abs(vs - v))) for v in (15, 16, 17)]
        lip = [inner(i, j, 0.004) for j in cols]
        if zs[i] > 0.60:
            bottom = [np.array((p[0], 0.835, 0.79)) for p in lip]
        elif zs[i] < -1.20:
            bottom = [np.array((p[0], 0.955, -1.46)) for p in lip]
        else:
            bottom = [inner(i, j, 0.033) for j in cols]
        strip(lip, bottom)
    for z, target, level in ((0.82, 0.79, 0.835), (-1.48, -1.46, 0.955)):
        i = int(np.argmin(np.abs(zs - z)))
        lip = [inner(i, int(np.argmin(np.abs(vs - v))), 0.025) for v in (12, 13, 14, 15)]
        strip(lip, [np.array((p[0], level, target)) for p in lip])


def interior(part):
    # floor and bulkheads
    part.box('c_carpet', -0.815, 0.815, 0.20, 0.25, -0.95, 0.80)
    part.box('c_carpet', -0.495, 0.495, 0.235, 0.25, -1.40, -0.95)
    for sx in (-1, 1):                                                   # rear wheel tubs
        part.box('interior', min(sx * 0.52, sx * 0.60), max(sx * 0.52, sx * 0.60), 0.25, 0.62, -1.40, -0.95)
    part.box('interior', -0.815, 0.815, 0.25, 0.62, 0.70, 0.80)          # foot well wall / firewall
    for sx in (-1, 1):
        # the rear quarters' trim, from the wheel tubs up to the lining under the quarter windows, and the wall
        # between the door card and the dash's end
        quad(part, [(sx * 0.60, 0.62, -0.95), (sx * 0.60, 0.62, -1.40), (sx * 0.822, 0.895, -1.40),
                    (sx * 0.822, 0.895, -0.95)], 'interior', (-sx, 1.0, 0.0))
        quad(part, [(sx * 0.60, 0.25, -0.95), (sx * 0.83, 0.25, -0.95), (sx * 0.822, 0.895, -0.95),
                    (sx * 0.60, 0.62, -0.95)], 'interior', (0.0, 0.0, 1.0))
        quad(part, [(sx * 0.815, 0.25, 0.80), (sx * 0.815, 0.25, 0.70), (sx * 0.812, 0.875, 0.70),
                    (sx * 0.812, 0.875, 0.80)], 'interior', (-sx, 0.0, 0.0))
    part.box('interior', -0.52, 0.52, 0.25, 0.95, -1.40, -1.30)          # behind the rear seat
    part.box('c_plastic', -0.66, 0.66, 0.95, 0.975, -1.52, -1.24)        # parcel shelf, from the seat back's top
    # dash: a deep slab under the windscreen with the binnacle on the right (driver)
    part.box('c_dash', -0.805, 0.805, 0.62, 0.86, 0.46, 0.84, bevel=0.03)
    part.box('trim', -0.11, 0.11, 0.62, 0.82, 0.40, 0.47)                # centre stack
    part.box('c_plastic', -0.11, 0.11, 0.25, 0.48, -0.55, 0.45, bevel=0.02)   # console


def furnish(mesh):
    """the furniture, from car_common (a hayate_kit Mesh): high-backed front buckets in grey cloth, the rear bench
    for two, the three-spoke wheel on the right, the instruments' hood, lever, hand brake, mirror, the doors' arm
    rests and the shelf's speakers"""
    import car_common as CC
    for x in (-0.37, 0.37):
        CC.seat(mesh, x, 0.25, -0.34, width=0.50, length=0.50, h=0.15, back=0.60, recline=16.0, headrest='bucket',
                bolster=1.25)
    CC.bench(mesh, -0.51, 0.51, 0.25, -1.02, length=0.42, h=0.15, back=0.62, recline=22.0)
    CC.steering_wheel(mesh, (-0.37, 0.80, 0.37), tilt=22.0, R=0.180)
    CC.binnacle(mesh, -0.37, 0.850, 0.47, width=0.38, height=0.078, depth=0.20)
    CC.gear_lever(mesh, 0.0, 0.48, 0.14)
    CC.hand_brake(mesh, 0.055, 0.48, -0.38)
    CC.inside_mirror(mesh, 1.217, 0.165)
    for s in (1, -1):
        CC.arm_rest(mesh, s * ARM_REST_X, 0.60, -0.30, 0.22, s)
    CC.shelf_speakers(mesh, 0.975, -1.38)


# ---------------------------------------------------------------- assembly


def build(mats, parent, shell, bumper, glass, grid, classify):
    out = []
    surf = FIT.Surface(shell)
    deck = lambda x, z: surf.onto(x, z, 'y', 1)[1]
    w = K.Part('wing')
    wing(w, deck)
    out.append(('wing', w.build(mats, sharp=58)))
    d = K.Part('details')
    both = Surfaces(shell, glass) if glass is not None else surf
    for s in (1, -1):
        mirror(d, surf, s)
    wipers(d, both)
    if glass is not None:
        frames(d, glass)
    handles(d, surf)
    arch_lips(d, Surfaces(shell, bumper))
    door_line(d, surf, grid[-1][:, 0, 2])
    out.append(('details', d.build(mats, merge_dist=0)))
    import car_common as CC
    import hayate_kit as HK
    for n in ('c_lining', 'c_carpet', 'c_plastic', 'c_dash'):
        CC.material_for(mats, n)
    cab = K.Part('interior')
    lining(cab, grid, classify)
    interior(cab)
    out.append(('interior', cab.build(mats, merge_dist=0)))
    fur = HK.Mesh('furniture')
    furnish(fur)
    out.append(('interior', CC.build(fur, parent, mats)))
    for _, o in out:
        o.parent = parent
    return out

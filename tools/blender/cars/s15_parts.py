"""
The S15's separate parts: wheels (the spec-R's 16" five-spoke, 205/55R16, discs, calipers), arch liners, lamp internals,
plates, mirrors, door handles, wipers, badges (drawn as our own shapes), the Aero wing (option), exhaust, and a basic
interior. All in the game frame (s15_kit.Part).
"""
import math

import numpy as np
from mathutils import Vector

import s15_kit as K
import s15_body as BD
import s15_features as FT
from s15_kit import lerp


class Surface:
    """ray casts against the finished shell (game frame)"""

    def __init__(self, bvh):
        self.bvh = bvh

    def hit(self, origin, direction):
        loc, n, _, _ = self.bvh.ray_cast(K.B(*origin), K.B(*direction) - K.B(0, 0, 0))
        if loc is None:
            return None, None
        return Vector(K.G(loc)), Vector(K.G(n))

    def side(self, z, y, s=1):
        return self.hit((s * 2.0, y, z), (-s, 0, 0))

    def top(self, x, z):
        return self.hit((x, 3.0, z), (0, -1, 0))


# ---------------------------------------------------------------- wheels

TYRE_W = 0.205
RIM_R = 0.2032          # 16" bead seat
SPOKE_FACE = .058


def rim(p, s, seg=64):
    """A rolled outer flange over the rim protector, a dull inner barrel, and the
    spec-R's five curved spokes rising from their recessed centre."""
    def turn(profile, mat, count=seg, centre=(0, 0, 0), smooth=True):
        # Revolve faces the increasing radius along +x. Keep the outer face on each side.
        path = [(r, s * x) for r, x in profile]
        p.revolve(mat, path[::-1] if s > 0 else path, centre, seg=count, smooth=smooth)

    lip = [(.221, .095), (.220, .099), (.218, .101), (.214, .1015), (.210, .100),
           (.206, .097), (.198, .091), (.191, .084)]
    turn(lip[:5], 'rim_cut')
    turn(lip[4:], 'rim')
    turn([lip[-1], (.184, .061), (.181, -.080), (.193, -.095)], 'rim_barrel')
    hub = [(.075, .033), (.075, .059), (.071, .065), (.062, .067), (.036, .067), (.032, .070)]
    turn(hub, 'rim', 32)
    turn([hub[-1], (.029, .071), (.027, .070)], 'rim_barrel', 32)
    turn([(.027, .070), (.026, .073), (.021, .075), (0., .076)], 'rim_cut', 32)
    for k in range(5):
        a = math.tau * k / 5
        _spoke(p, s, a)
        a += math.pi / 5
        centre = (0., .050 * math.cos(a), .050 * math.sin(a))
        turn([(.015, .066), (.013, .069), (.010, .068)], 'rim_barrel', 10, centre)
        turn([(.0098, .067), (.0098, .078), (.008, .080), (0., .080)], 'chrome', 6, centre, False)


def _spoke(p, s, base):
    """The sides sweep together, flare gently at both roots and roll over into the dish."""
    rows = []
    for t in (0., .13, .36, .62, .81, .935, 1.):
        r = .060 + .139 * t
        angle = base + s * .30 * t ** 1.30
        half = .024 + .018 * t + .007 * (1 - t) ** 3 + .009 * t ** 10
        depth = SPOKE_FACE + .003 + .032 * t ** 1.5
        profile = [(-half + .002, .026), (-half, .009), (-half + .0015, .005),
                   (-half + .006, .002), (0., 0.), (half - .006, .002),
                   (half - .0015, .005), (half, .009), (half - .002, .026)]
        rows.append([(s * (depth - d), r * math.cos(angle + u / r), r * math.sin(angle + u / r)) for u, d in profile])
    p.grid(rows, 'rim', closed_u=True, flip=s > 0)


def wheels(root, mats, count):
    """four pivots with spin children. Tyre, disc and caliper come from the shared kit (car_common: a profiled
    205/55R16 with its own texture set; Ø280 vented discs with bare iron four-pot calipers in front, ahead of the axle
    as r14 shows them through the spokes; Ø258 discs with a floating caliper at the rear, its place not seen on any
    photo); the five-spoke rim is this car's own"""
    import car_common as CC
    import hayate_kit as HK
    nodes, made, info = {}, [], None
    for name, zc, s in (('fl', BD.AXLE_F, 1), ('fr', BD.AXLE_F, -1), ('rl', BD.AXLE_R, 1), ('rr', BD.AXLE_R, -1)):
        front = name[0] == 'f'
        x = s * (BD.TRACK_F if front else BD.TRACK_R) / 2
        pivot = K.empty(f'wheel_{name}', (x, BD.TYRE_R, zc), root)
        spin = K.empty(f'spin_{name}', (0, 0, 0), pivot)
        ps = K.Part(f'wheel_{name}_rim')
        rim(ps, s)
        t = HK.Mesh(f'tyre_{name}')
        # the bead lies under the rim's lip
        info = CC.tyre(t, BD.TYRE_R, RIM_R + 0.002, TYRE_W, 0.164, grooves=4)
        r_disc = 0.140 if front else 0.129
        thick = 0.026 if front else 0.012
        CC.brake_disc(t, r_disc, -0.033, thick=thick, r_hat=0.078, hat=0.060, vented=front, seg=48)
        c = HK.Mesh(f'caliper_{name}')
        if front:
            CC.caliper(c, r_disc, -0.033, thick=thick, kind='4pot', angle=78.0, colour='cal_iron')
        else:
            CC.caliper(c, r_disc, -0.033, thick=thick, kind='floating', angle=62.0, colour='cal_iron')
        if s < 0:
            t, c = CC.turned(t), c.mirrored()
        count['wheels'] = count.get('wheels', 0) + ps.tris() + t.tris() + c.tris()
        ps.build(spin, mats)
        made += [(t, spin), (c, pivot)]
        nodes[name] = pivot
    mats['tire'] = CC.tyre_material(info, 'NOCTURNE', '205/55R16 89V')
    for mesh, parent in made:
        CC.build(mesh, parent, mats)
    return nodes


# ---------------------------------------------------------------- arch liners

def liners(p):
    for zc in (BD.AXLE_F, BD.AXLE_R):
        for s in (1, -1):
            r = BD.ARCH_R + 0.004
            rows = []
            for i in range(25):
                t = math.radians(-12 + (192 + 12) * i / 24)
                rows.append([(s * x, BD.TYRE_R + r * math.sin(t), zc + r * math.cos(t)) for x in (0.47, 0.70, 0.835)])
            p.grid(rows, 'trim', out=lambda c, zc=zc: (0, BD.TYRE_R - c[1], zc - c[2]))
            # inner wall
            ring = [(s * 0.47, BD.TYRE_R + r * math.sin(math.radians(-12 + 204 * i / 24)), zc + r * math.cos(math.radians(-12 + 204 * i / 24)))
                    for i in range(25)]
            for i in range(24):
                q = [(s * 0.47, BD.TYRE_R - 0.06, zc), ring[i], ring[i + 1]]
                p.face(q if s > 0 else q[::-1], 'trim', smooth=False)


# ---------------------------------------------------------------- lamps

def _loop(points, pitch):
    """Even station spacing around a lamp, including the long straight sides."""
    poly = np.array(points + points[:1])
    lengths = np.r_[0., np.linalg.norm(np.diff(poly, axis=0), axis=1).cumsum()]
    t = np.linspace(0., lengths[-1], math.ceil(lengths[-1] / pitch), endpoint=False)
    return list(zip(np.interp(t, lengths, poly[:, 0]), np.interp(t, lengths, poly[:, 1])))


def _optics(p, surf, side, end):
    """Lay the raised borders on the cut shell before fitting. The main lens faces remain
    the game's light anchors. x and y are in the same projection as the optical maps."""
    def at(x, y, lift):
        pt, _ = surf.hit((side * x, y, end * 3.), (0, 0, -end))
        return (pt.x, pt.y, pt.z + end * lift)

    def band(rows, mats, closed=True):
        for a, b, mat in zip(rows, rows[1:], mats):
            p.grid([a, b], mat, closed_u=closed, out=lambda c: (0, 0, end))

    def casing(poly, pitch, section, mats):
        line = _loop(poly, pitch)
        band([[at(x, y, height) for x, y in K.offset_poly(line, delta)] for delta, height in section], mats)

    # Work in metres on the body for the gasket. The outer corner is nearly edge-on
    # in the projection, and the rear lamp cut stops at z = -1.90 on the flank.
    outline = FT.headlamp() if end > 0 else FT.tail_lamp()[0]
    edge = []
    for x, y in _loop(K.offset_poly(outline, -.0035), .013):
        pt, n = surf.hit((side * x, y, end * 3.), (0, 0, -end))
        if end < 0 and pt.z > -1.9:
            pt, n = surf.side(-1.9, y, side)
        edge.append((pt, n))
    rim = [[], [], [], []]
    for i, (pt, normal) in enumerate(edge):
        tangent = edge[(i + 1) % len(edge)][0] - edge[i - 1][0]
        n = (edge[i - 1][1] + normal * 2 + edge[(i + 1) % len(edge)][1]).normalized()
        outward = n.cross(tangent).normalized() * (side * end)
        if end > 0:
            height = .0012 + .0021 * K.smoothstep(.43, .51, abs(pt.x))
        else:
            height = .0007 + .0025 * K.smoothstep(.785, .726, abs(pt.x))
        for row, (d, h) in zip(rim, ((.0038, -.0005), (.002, height * .85), (-.001, height), (-.004, -.0005))):
            row.append(pt + outward * d + n * h)
    for a, b, mat in zip(rim, rim[1:], ('trim', 'smoke', 'trim')):
        p.grid([a, b], mat, closed_u=True, flip=side * end > 0)
    if end > 0:
        # Shallow ellipsoid reflector, smoked projector shroud and the reflector of
        # the turn lamp. Narrow highlights keep the dark housing between the cells.
        for k, ((cx, cy), (rx, ry)) in enumerate(FT.HEAD_OPTICS):
            a = np.linspace(0., math.tau, 32, endpoint=False)
            section = [(1.03, .0004), (.99, .0023), (.945, .003), (.90, .0009)]
            band([[at(cx + rx * r * math.cos(t), cy + ry * r * math.sin(t), h) for t in a] for r, h in section],
                 ['smoke', 'satin', 'smoke'])
            if k == 0:
                band([[at(cx + rx * r * math.cos(t), cy + ry * r * math.sin(t), h) for t in a]
                      for r, h in ((.76, .0006), (.72, .0026), (.685, .0006))], ['satin', 'smoke'])
        # Pair of short vanes in the narrow inboard corner.
        for y in (.612, .628):
            band([[at(x, y + dy + .17 * (x - .355), h) for x in (.355, .365, .375)]
                  for dy, h in ((-.0015, .0003), (0., .002), (.0015, .0003))], ['smoke', 'satin'], False)
        return

    _, _, divider, reverse, _ = FT.tail_lamp()
    # Two returns onto the black divider, one in each colour of the moulded lens.
    for line, x0, x1, direction, mat in ((divider[:3], .427, .813, -1, 'ruby'),
                                          (divider[3:][::-1], .475, .807, 1, 'honey')):
        xs = np.linspace(x0, x1, 34)
        ys = np.interp(xs, *zip(*line))
        band([[at(x, y + direction * dy, h) for x, y in zip(xs, ys)]
              for dy, h in ((-.0028, .0003), (-.001, .0029), (.001, .003), (.0028, .0005))],
             ['smoke', mat, mat], False)
    # The raised bezel is unlit. Only the original lens and its inner flutes define
    # the bounds from which rearOptics.ts finds the reversing lamp's centre.
    casing(reverse, .006, [(.0015, .0004), (.0001, .002), (-.002, .003), (-.004, .0004)],
           ['ruby', 'chrome', 'satin'])
    inner = K.offset_poly(reverse, -.005)
    for x in np.arange(.396, .471, .0058):
        ys = [y0 + (y1 - y0) * (x - x0) / (x1 - x0)
              for (x0, y0), (x1, y1) in zip(inner, inner[1:] + inner[:1]) if min(x0, x1) <= x < max(x0, x1)]
        if len(ys) < 2 or max(ys) - min(ys) < .004:
            continue
        band([[at(x + dx, y, h) for y in np.linspace(min(ys), max(ys), 4)]
              for dx, h in ((-.0025, .0004), (-.0006, .0019), (.0025, .0005))],
             ['lens_clear', 'lens_inner'], False)


def optics(p, surf):
    for side in (1, -1):
        for end in (1, -1):
            _optics(p, surf, side, end)


def head_units(p, info):
    d = Vector((0, 0.25, 1)).normalized()    # the lamps look forward and a little up
    for i, (pt, n) in enumerate(info['head']):
        if pt is None:
            continue
        s = 1 if pt.x > 0 else -1
        projector = i % 2 == 0
        # set back so nothing pokes through the (opaque) lens: the lens texture draws the units (lamp review
        # 2026-11-10: the shroud's rim showed as a bold white ring)
        back = pt - d * 0.062
        if projector:
            # projector: a chrome shroud, the lens (glows) in front
            _axis_cyl(p, 'chrome', back, d, 0.034, 0.030)
            _axis_cyl(p, 'trim', back + d * 0.030, d, 0.031, 0.004)
            _axis_cyl(p, 'headlight', back + d * 0.033, d, 0.027, 0.010, uv=True)
        else:
            # high beam: a reflector bowl and its bulb
            _axis_cyl(p, 'chrome', back, d, 0.032, 0.022, r2=0.020)
            _axis_cyl(p, 'headlight', back + d * 0.012, d, 0.011, 0.010, uv=True)


def _axis_cyl(p, mat, base, d, r, length, r2=None, seg=20, uv=False):
    """a capped cylinder (or cone) from `base` along unit vector d"""
    d = Vector(d).normalized()
    a = d.orthogonal().normalized()
    b = d.cross(a)
    r2 = r if r2 is None else r2
    ring0 = [base + (a * math.cos(2 * math.pi * k / seg) + b * math.sin(2 * math.pi * k / seg)) * r2 for k in range(seg)]
    ring1 = [base + d * length + (a * math.cos(2 * math.pi * k / seg) + b * math.sin(2 * math.pi * k / seg)) * r for k in range(seg)]
    for k in range(seg):
        k2 = (k + 1) % seg
        p.face([tuple(ring0[k]), tuple(ring0[k2]), tuple(ring1[k2]), tuple(ring1[k])], mat, smooth=True)
    uvs = [(0.5 + 0.5 * math.cos(2 * math.pi * k / seg), 0.5 + 0.5 * math.sin(2 * math.pi * k / seg)) for k in range(seg)] if uv else None
    p.face([tuple(v) for v in ring1], mat, smooth=False, uvs=uvs)


def fog_units(p, info):
    for pt, n in info['fog']:
        if pt is None:
            continue
        base = pt - Vector((0, 0, 0.040))
        _axis_cyl(p, 'chrome', base, (0, 0, 1), 0.040, 0.016, r2=0.026)
        _axis_cyl(p, 'chrome', base + Vector((0, 0, 0.016)), (0, 0, 1), 0.034, 0.006)
        _axis_cyl(p, 'lens_clear', base + Vector((0, 0, 0.020)), (0, 0, 1), 0.011, 0.004)
        _axis_cyl(p, 'trim', base + Vector((0, 0, 0.002)), (0, 0, 1), 0.047, 0.004)


def plate(p, pt, n, rear):
    """a white plate (330 × 165 mm) standing off the bumper by a bracket"""
    if pt is None:
        return
    s = -1 if rear else 1
    c = pt + Vector((0, 0, s * 0.006))
    # textured face: u across, v up
    w, h = 0.165, 0.0825
    pts = [(c.x - w * s, c.y - h, c.z + s * 0.0001), (c.x + w * s, c.y - h, c.z + s * 0.0001), (c.x + w * s, c.y + h, c.z + s * 0.0001),
           (c.x - w * s, c.y + h, c.z + s * 0.0001)]
    p.face(pts, 'plate', smooth=False, uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
    # Seat the plate edge 1 mm into the bracket. The printed face
    # stays clear on both bumpers, even after quantization.
    p.grid([pts, [(x, y, z - s * .002) for x, y, z in pts]], 'trim', smooth=False, closed_u=True, flip=True)
    z0, z1 = sorted((c.z - s * .014, c.z - s * .001))
    p.box('trim', c.x - w - .008, c.x + w + .008, c.y - h - .008, c.y + h + .008, z0, z1, bevel=.003)


# ---------------------------------------------------------------- body fittings

# door mirrors, measured on the photos (r48 rear-on, r43 front, r41 / r10 3/4: back-projected through the solved
# cameras): the painted housing reaches from x 0.76 to 0.98, y 0.875 to 1.01, centred about z 0.40, on a painted
# sail at the door's front corner. Built as their own object ('mirrors'): the fitted body field moves them rigidly
# with the door (s15_ffd, ffd_rigid) instead of squeezing their measured size.
MIRROR_ANCHOR = (0.43, 0.86)            # (z, y) of the sail's foot on the door skin


def mirrors(p, surf):
    """returns the left anchor (game frame) on the door skin; the right one mirrors it"""
    anchor = None
    for s in (1, -1):
        hit, n = surf.side(MIRROR_ANCHOR[0], MIRROR_ANCHOR[1], s)
        if hit is None:
            continue
        bx = hit.x
        if s == 1:
            anchor = (bx, MIRROR_ANCHOR[1], MIRROR_ANCHOR[0])
        # the sail: a painted wedge on the door's front corner, under the A-pillar foot
        p.oriented_box('paint', (bx - s * 0.004, 0.925, 0.47), (0.040, 0.115, 0.140), rot=(0.25, 0, 0), bevel=0.012)
        p.oriented_box('trim', (bx + s * 0.017, 0.900, 0.43), (0.042, 0.050, 0.060), bevel=0.008)
        # the housing: a rounded box, the glass on its rear face; toed in a little, the outer end swept back
        hc = (bx + s * 0.135, 0.943, 0.405)
        rot = (0, s * 0.10, 0)
        # Give the housing's back and inner two bevel strips the mirror finish.
        pod = K.Part('pod')
        pod.oriented_box('paint', hc, (0.215, 0.135, 0.110), rot=rot, bevel=0.048, seg=4)
        pod.bm.normal_update()
        rear = K.game_rot(*rot) @ Vector((0, 0, -1))
        p.merge(pod.bm, mat_of=lambda f: 'chrome' if f.normal.dot(K.B(*rear)) > 0.75 else 'paint')
    return anchor


def door_handles(p, surf):
    # The shoulder curves in both directions. A flat escutcheon at
    # the centre depth sinks through the door at its lower corners.
    for s in (1, -1):
        pull = K.Part('pull')
        pull.oriented_box('trim', (-s * .001, .835, -.27), (.008, .040, .125), bevel=.003)
        pull.oriented_box('paint', (s * .006, .838, -.27), (.014, .024, .115), bevel=.006)
        for v in pull.bm.verts:
            hit, _ = surf.side(-v.co.y, v.co.z, s)
            v.co.x += hit.x
        p.merge(pull.bm, mat_of=lambda f: pull.slots[f.material_index])


def _blade(p, surf, path, width):
    """Sweep the existing wiper as one piece. Its narrow lower edge seats
    in the glass, even between stations and after position quantization."""
    section = [(-.0015, -.001), (.0015, -.001), (.002, .005), (width / 2, .008),
               (width / 2, .013), (.003, .016), (-.003, .016), (-width / 2, .013),
               (-width / 2, .008), (-.002, .005)]
    hits = [surf.top(x, z) for x, z in path]
    rows = []
    for i, (hit, normal) in enumerate(hits):
        tangent = hits[min(i + 1, len(hits) - 1)][0] - hits[max(i - 1, 0)][0]
        across = normal.cross(tangent).normalized()
        rows.append([hit + across * a + normal * h for a, h in section])
    p.grid(rows, 'trim', closed_u=True)
    p.face(rows[0][::-1], 'trim', smooth=False)
    p.face(rows[-1], 'trim', smooth=False)
    return [hit + n * .012 for hit, n in hits]


def wipers(p, surf):
    for x0, x1 in ((-0.50, 0.12), (0.06, 0.62)):
        path = []
        for t in np.linspace(0, 1, 13):
            x = lerp(x0, x1, t)
            path.append((x, 0.92 - 0.18 * (abs(x) / 0.70) ** 2.2 - 0.02 * t))
        blade = _blade(p, surf, path, .014)
        base, n = surf.top(x0, path[0][1] + .06)
        _beam(p, 'trim', base - n * .002, blade[0], .020, .016)
    for s in (1, -1):
        hit, n = surf.top(s * 0.24, 1.13)
        if hit is not None:
            p.oriented_box('trim', tuple(hit + n * 0.004), (0.018, 0.012, 0.028), bevel=0.004)


def rear_wiper(p, surf):
    """the rear wiper along the backlight's base (r48, r30): the pivot just left of the centre, the blade to the left"""
    path = [(x, -1.60 + 0.57 * x * x) for x in np.linspace(.06, .58, 13)]
    blade = _blade(p, surf, path, .012)
    hit, n = surf.top(0.05, -1.675 + 0.0014 + 0.03)
    _beam(p, 'trim', hit + n * 0.010, blade[len(blade) // 2], 0.016, 0.012)
    p.oriented_box('trim', tuple(hit + n * 0.008), (0.03, 0.02, 0.03), bevel=0.006)


def _frame(n):
    """(ex, ey, ez) for a badge on a surface with outward normal n: ex to the viewer's right, ey up"""
    ez = Vector(n).normalized()
    ex = Vector((0, 1, 0)).cross(ez)
    if ex.length < 1e-6:
        ex = Vector((1, 0, 0))
    ex.normalize()
    ey = ez.cross(ex)
    return ex, ey, ez


def _place(p, bm, mat, c, frame, scale=1.0, lift=0.001):
    """merge a bmesh drawn in its own (X right, Y up, Z out) frame onto a surface point c"""
    ex, ey, ez = frame
    for v in bm.verts:
        X, Y, Z = v.co
        q = Vector(c) + ex * (X * scale) + ey * (Y * scale) + ez * (Z * scale + lift)
        v.co = K.B(*q)
    p.merge(bm, mat, smooth=False)


def text_bm(text, height, extrude=0.0012, shear=0.0):
    """a text in Blender's built-in font as a bmesh (X along the text, Y up, centred), scaled to the cap height"""
    import bmesh
    import bpy
    cu = bpy.data.curves.new('badge_txt', 'FONT')
    cu.body = text
    cu.size = 1.0
    cu.shear = shear
    cu.extrude = extrude
    cu.resolution_u = 2
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    ob = bpy.data.objects.new('badge_txt', cu)
    bpy.context.scene.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    bm = bmesh.new()
    bm.from_mesh(me)
    ev.to_mesh_clear()
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    ys = [v.co.y for v in bm.verts]
    k = height / max(1e-6, max(ys) - min(ys))
    for v in bm.verts:
        v.co = Vector((v.co.x * k, v.co.y * k, v.co.z))
    return bm


def badges(p, surf):
    """the badges, as our own shapes: the maker's ring-and-bar emblem, the model's script and the key cylinder on the
    boot lid (r48), the "S" mark on the bonnet's point (r43 / r10), "spec R" on the rear quarters (r14)"""
    import bmesh
    rear = lambda x, y: surf.hit((x, y, -4.0), (0, 0, 1))
    hit, n = rear(0.0, 0.833)
    if hit is not None:
        fr = _frame(n)
        # the ring: an annulus, the bar across it
        bm = bmesh.new()
        outer = [bm.verts.new((0.026 * math.cos(2 * math.pi * k / 28), 0.026 * math.sin(2 * math.pi * k / 28), 0.003)) for k in range(28)]
        inner = [bm.verts.new((0.0205 * math.cos(2 * math.pi * k / 28), 0.0205 * math.sin(2 * math.pi * k / 28), 0.003)) for k in range(28)]
        for k in range(28):
            k2 = (k + 1) % 28
            bm.faces.new([outer[k], outer[k2], inner[k2], inner[k]])
        _place(p, bm, 'chrome', hit, fr)
        p.oriented_box('chrome', tuple(hit + n * 0.0025), (0.074, 0.015, 0.004), bevel=0.0015)
        bm = text_bm('NISSAN', 0.0065, extrude=0.0)
        _place(p, bm, 'trim', hit, fr, lift=0.0047)
    hit, n = rear(0.0, 0.772)
    if hit is not None:
        bm = text_bm('Silvia', 0.034, extrude=0.0012, shear=0.35)
        _place(p, bm, 'chrome', hit, _frame(n), lift=0.0015)
    hit, n = rear(-0.232, 0.811)
    if hit is not None:
        p.cylinder('chrome', tuple(hit + n * 0.002), 0.017, 0.006, 'z', seg=16)
        p.oriented_box('trim', tuple(hit + n * 0.0055), (0.004, 0.016, 0.002))
    # the bonnet's "S" mark: a sharp-cornered bolt on the point of the bonnet
    hit, n = surf.top(0.0, 1.987)
    if hit is not None:
        bolt = [(0.010, 0.024), (-0.011, 0.003), (0.003, 0.003), (-0.010, -0.024), (0.011, -0.003), (-0.003, -0.003)]
        bm = bmesh.new()
        top = [bm.verts.new((u, v, 0.003)) for u, v in bolt]
        bot = [bm.verts.new((u, v, 0.0)) for u, v in bolt]
        bmesh.ops.triangle_fill(bm, edges=[bm.edges.new((top[i], top[(i + 1) % 6])) for i in range(6)], use_beauty=True)
        for i in range(6):
            i2 = (i + 1) % 6
            bm.faces.new([bot[i], bot[i2], top[i2], top[i]])
        _place(p, bm, 'chrome', hit, _frame(n))
    # "spec R" on both rear quarters, ahead of the rear arch
    for s in (1, -1):
        hit, n = surf.side(-0.715, 0.496, s)
        if hit is None:
            continue
        fr = _frame(n)
        bm = text_bm('spec', 0.011, extrude=0.0008, shear=0.3)
        _place(p, bm, 'chrome', hit - fr[0] * 0.006, fr)
        bm = text_bm('R', 0.014, extrude=0.0008, shear=0.3)
        _place(p, bm, 'reflector', hit + fr[0] * 0.026, fr)


def _beam(p, mat, a, b, w, h):
    a, b = Vector(a), Vector(b)
    d = b - a
    L = d.length
    if L < 1e-6:
        return
    c = (a + b) / 2
    yaw = math.atan2(d.x, d.z)
    pitch = -math.asin(max(-1, min(1, d.y / L)))
    p.oriented_box(mat, tuple(c), (w, h, L), rot=(pitch, yaw, 0), bevel=min(w, h) * 0.3)


def spoiler(p, surf):
    """the factory rear wing: a mainplane on two stands, a high-mount stop lamp under its middle"""
    # a low pedestal wing: ~9 cm uprights, the blade just above the boot lid
    ztr, zle = -2.200, -2.010
    span = 0.62
    hit, n = surf.top(0.50, -2.10)
    deck = hit.y if hit is not None else 0.96
    yb = deck + 0.090
    rows = []
    for x in np.linspace(-span, span, 15):
        f = abs(x) / span
        drop = 0.020 * max(0.0, (f - 0.85) / 0.15) ** 2
        y = yb - drop
        sec = []
        for t, dy in ((0.0, 0.0), (0.12, 0.012), (0.5, 0.017), (0.88, 0.009), (1.0, 0.0), (0.88, -0.007), (0.5, -0.010),
                      (0.12, -0.007)):
            z = lerp(zle, ztr, t)
            sec.append((x, y + dy + 0.022 * t, z))
        rows.append(sec)
    p.grid(rows, 'paint', closed_u=True, flip=True)
    for x in (-span, span):
        row = rows[0] if x < 0 else rows[-1]
        c = tuple(sum(np.array(v) for v in row) / len(row))
        for k in range(len(row)):
            q = [c, row[k], row[(k + 1) % len(row)]]
            p.face(q if x > 0 else q[::-1], 'paint', smooth=False)
    for s in (1, -1):
        x = s * 0.50
        hit, n = surf.top(x, -2.10)
        y0 = hit.y - 0.01 if hit is not None else deck - 0.01
        p.oriented_box('paint', (x, (y0 + yb + 0.01) / 2, -2.105), (0.030, yb + 0.01 - y0, 0.12), rot=(0.10, 0, 0), bevel=0.010)
    p.oriented_box('reflector', (0, yb - 0.004, -2.12), (0.22, 0.014, 0.022), bevel=0.005)


def exhaust(p):
    # two round tips side by side on the left (+x), as on the stock S15; measured on the rear-on photo (r48): centres
    # x 0.36 / 0.445, y 0.275, about 72 mm across (the fitted field lowers them ~17 mm, hence y 0.292 here)
    for x in (0.362, 0.448):
        # the tips just peek out under the bumper
        p.revolve('chrome', [(0.033, -2.10), (0.036, -2.205), (0.032, -2.21), (0.028, -2.17)], (x, 0.292, 0), 'z', seg=20)
        p.cylinder('trim', (x, 0.292, -2.175), 0.028, 0.004, 'z', seg=16)
    p.box('trim', 0.32, 0.49, 0.25, 0.32, -2.10, -1.90, bevel=0.02)


# ---------------------------------------------------------------- interior

def interior(p, surf):
    """the cabin's tub (laid out 0.4 m behind where it sits: s15.py moves it forward): floor and tunnel, dash, door
    cards, parcel shelf, headliner. What stands in it comes from the shared kit (furnish)"""
    m = 'interior'
    # floor and tunnel
    p.box('c_carpet', -0.74, 0.74, 0.20, 0.23, -1.25, 0.46)
    p.box('c_plastic', -0.12, 0.12, 0.23, 0.42, -1.10, 0.55, bevel=0.05)
    # dash: a wedge under the windshield, the centre stack
    p.oriented_box('c_dash', (0, 0.80, 0.30), (1.45, 0.16, 0.42), rot=(0.25, 0, 0), bevel=0.04)
    p.oriented_box('c_dash', (0, 0.62, 0.20), (1.40, 0.24, 0.18), bevel=0.03)
    p.oriented_box('c_plastic', (0, 0.62, 0.08), (0.24, 0.30, 0.22), bevel=0.03)
    for s in (1, -1):
        # door cards
        p.box(m, s * 0.70 - 0.02, s * 0.70 + 0.02, 0.30, 0.88, -0.67, 0.36, bevel=0.01)
        p.box(m, s * 0.66 - 0.02, s * 0.66 + 0.02, 0.32, 0.88, -1.28, -0.66, bevel=0.01)
        # Wrap the rear card in to the parcel shelf over the wheel tub.
        p.face([(s * 0.61, 0.69, -1.85), (s * 0.65, 0.69, -1.245),
                (s * 0.67, 0.885, -1.245), (s * 0.61, 0.93, -1.85)][::s], m, smooth=False)
        p.face([(s * 0.61, 0.91, -1.83), (s * 0.67, 0.88, -1.245),
                (s * 0.645, 0.927, -1.245), (s * 0.595, 0.98, -1.83)][::s], m, smooth=False)
        # Follow the actual cut lines. The cabin is moved forward 400 mm in
        # s15.py, so take this out after sampling the unscaled, unwarped shell.
        def point(x, y, z):
            return (s * x, y, z - 0.40)

        def side(z, y):
            pos, _ = surf.side(z, y)
            return point(pos.x - 0.012, y, z)

        def top(x, z, inset=0.015):
            pos, _ = surf.top(x, z)
            return point(x, pos.y - inset, z)

        def span(a, b):
            for l, r, lo, hi in zip(a, a[1:], b, b[1:]):
                p.face([l, r, hi, lo][::s], m, smooth=False)

        outline = FT.dlo()
        # Keep the sash and lower sill just inside the side glass perimeter.
        upper = [side(*outline[i]) for i in (0, 1, 2, 4, 5, 6, 11, 16, 21, 25, 26, 27, 28, 29, 30)]
        lower = [side(*outline[i]) for i in (0, -7, -14, -22, -29, 33, 32, 31)]
        card = [point(0.69 if z > -0.68 else 0.65, 0.858, z + 0.40) for _, _, z in lower]
        span(lower, card)
        span([card[0], lower[0]], [point(0.69, 0.82, 0.745), point(0.72, 0.87, 0.758)])
        # Tie the A-pillar to the header, and the lower reveal to the dash.
        # Allow for the chord across the lower, steeply curved post.
        a_post = [top(BD.XRAIL(z) - 0.072, z, 0.023 if .50 < z < .75 else 0.015) for z in (0.80, 0.68, 0.55, 0.40, 0.30)]
        span(upper[:5], a_post)
        sill = [top(x, 0.96 - 0.18 * (x / 0.70) ** 2.2) for x in (0, 0.22, 0.44, 0.60)] + [a_post[0]]
        dash = [point(x, 0.80, 0.78) for x in (0, 0.22, 0.44, 0.60, 0.69)]
        span(sill, dash)
        p.face([a_post[0], dash[-1], card[0], upper[0]][::s], m, smooth=False)
        # The roof runs back to the bowed top edge of the backlight.
        hatch = [top(x, z) for x, z in ((0, -0.99), (0.28, -0.95), (0.49, -0.87), (0.58, -0.96),
                                         (0.60, -1.11), (0.60, -1.29), (0.60, -1.43))]
        # Retain the old headliner's crown and its clearance below the roof.
        bows = np.linspace(-1.10, -0.16, 7) + 0.40
        mid = [top(0.0, 0.315)] + [point(0.0, min(BD.YTOP(z), BD.YRAIL(z) + 0.05) - 0.035, z)
                                    for z in bows[-1:0:-1]] + [hatch[0]]
        rail = [a_post[-1]] + upper[4:10] + [hatch[2]]
        span(rail, mid)
        p.face(hatch[:3][::s], m, smooth=False)
        # Quarter trim and parcel shelf over the rear tubs.
        shoulder = [point(0.64, 0.938, -1.13), point(0.62, 0.937, -1.29), point(0.60, 0.923, -1.44)]
        span(upper[9:], [hatch[2], hatch[3], hatch[4], hatch[5], shoulder[1], shoulder[0]])
        p.face([upper[-1], shoulder[0], card[-1], lower[-1]][::s], m, smooth=False)
        p.face([hatch[5], hatch[6], shoulder[2], shoulder[1]][::s], m, smooth=False)
        p.face([card[-1], shoulder[0], shoulder[1], shoulder[2], point(0.59, 0.90, -1.42)][::s], m, smooth=False)
        back = [top(x, -1.65 + 0.57 * x * x) for x in (0, 0.22, 0.44)] + [hatch[6]]
        span(back, [point(x, 0.914, -1.41) for x in (0, 0.22, 0.44, 0.60)])
    # parcel shelf, with a backing below it and a toe board behind the dash
    p.box(m, -0.62, 0.62, 0.90, 0.93, -1.85, -1.55)
    p.face([(-0.61, 0.23, -1.25), (0.61, 0.23, -1.25), (0.61, 0.91, -1.52),
            (-0.61, 0.91, -1.52)], m, smooth=False)
    p.face([(-0.70, 0.23, 0.38), (-0.705, 0.835, 0.38), (0.705, 0.835, 0.38),
            (0.70, 0.23, 0.38)], m, smooth=False)


def furnish(mesh):
    """car_common's furniture, in the car's own frame (right-hand drive): the spec-R's one-piece sport seats, the rear
    bench under the shelf, wheel, the instruments' hood, lever and hand brake on the tunnel, the mirror at the
    windscreen's top (1.196 up, 0.292 ahead of the middle)"""
    import car_common as CC
    for x in (-0.37, 0.37):
        CC.seat(mesh, x, 0.23, -0.48, width=0.50, length=0.50, h=0.19, back=0.56, recline=18.0, headrest='bucket',
                bolster=1.2)
    CC.bench(mesh, -0.49, 0.49, 0.23, -1.06, length=0.38, h=0.24, back=0.48, recline=24.0, places=2)
    CC.steering_wheel(mesh, (-0.37, 0.80, 0.34), tilt=19.0, R=0.180)
    CC.binnacle(mesh, -0.37, 0.865, 0.44, width=0.38, height=0.075, depth=0.20, drop=0.02)
    CC.gear_lever(mesh, 0.0, 0.42, 0.20)
    CC.hand_brake(mesh, 0.06, 0.42, -0.22)
    CC.inside_mirror(mesh, 1.119, 0.310)

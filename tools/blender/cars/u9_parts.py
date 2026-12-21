"""
Parts of the U9: materials, the shell with its wheel arches, and the wheels. (Openings, glass, lamps, aero parts and
the small details: u9_details.)
"""
import math
import os
from collections import Counter

import bmesh
import bpy
from mathutils import Vector

import u9_kit as K
import u9_body as BD

TEX = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'textures', 'u9')


def _img(name):
    p = os.path.join(TEX, name)
    return bpy.data.images.load(p) if os.path.exists(p) else None


def materials(paint='#1b1d22'):
    m = K.Mats()
    # the Xtreme's dark paint (the game recolours it) with a clear coat
    m.add('paint', paint, metallic=0.55, roughness=0.30, coat=1.0)
    m.add('glass', '#0b1016', metallic=0.1, roughness=0.04)
    m.add('trim', '#0e0f11', metallic=0.2, roughness=0.55)
    m.add('carbon', '#141518', metallic=0.35, roughness=0.32, coat=0.6)
    m.add('chrome', '#d8dade', metallic=1.0, roughness=0.08)
    m.add('headlight', '#dfe6ee', metallic=0.4, roughness=0.1, image=_img('headlamp.png'), emissive='#fff4e0')
    m.add('taillight', '#3a0506', roughness=0.25, image=_img('taillamp.png'), emissive='#ff1a10')
    m.add('lens_smoke', '#1f1016', metallic=0.24, roughness=0.19)
    m.add('lens_ruby', '#651420', metallic=0.32, roughness=0.21)
    m.add('rim', '#2c2e32', metallic=1.0, roughness=0.34)          # dark graphite forged wheels
    m.add('rimface', '#c4c7cc', metallic=1.0, roughness=0.2)       # their machined spoke faces and lip
    m.add('rim_edge', '#6c727c', metallic=0.90, roughness=0.27)
    m.add('brake', '#b3141a', metallic=0.2, roughness=0.4)           # red calipers (c00, c14, c32)
    m.add('disc', '#8a8886', metallic=1.0, roughness=0.36)
    m.add('under', '#101112', roughness=0.9)
    m.add('interior', '#1e1f22', roughness=0.85)
    m.add('grille', '#060607', roughness=0.7)
    m.add('plate', '#6c7076', metallic=0.3, roughness=0.45)        # the number plate (blank)
    m.add('lightstrip', '#3a0506', roughness=0.25, emissive='#ff2010', strength=1.5)   # the engine cover's strips
    m.cut = bpy.data.materials.new('_cut')
    import car_common as CC
    for name in ('c_dash', 'c_plastic', 'c_carpet'):        # the cabin's swatches (car_common)
        CC.material_for(m.mats, name)
    return m


# ------------------------------------------------------------------ wheel arches
ARCH_R = {'f': 0.415, 'r': 0.42}       # the tyres (r 0.363) fill the arches: ~5 cm round them


def arch_outline(axle):
    """the arch opening (z, y) round the axle: a circle, run down below the floor"""
    zc = BD.AXLE if axle == 'f' else -BD.AXLE
    r = ARCH_R[axle]
    pts = []
    n = 48
    a0 = math.radians(-10)
    for k in range(n + 1):
        a = a0 + (math.pi - 2 * a0) * k / n
        pts.append((zc + r * math.cos(a), BD.WHEEL_Y + r * math.sin(a)))
    pts.append((zc - r * math.cos(a0) - 0.02, -0.3))
    pts.append((zc + r * math.cos(a0) + 0.02, -0.3))
    return pts


def arch_cutters(mats):
    out = []
    for axle in ('f', 'r'):
        ol = arch_outline(axle)
        for s in (1, -1):
            x0 = 0.66 if axle == "f" else 0.64     # inside the tyres' inner faces (0.73 / 0.69)
            pts = [(s * x0, y, z) for z, y in ol]
            out.append(K.prism3(f'cut_arch_{axle}{s}', pts, (s, 0, 0), 0.0, 0.9, mats['under'], mats['under']))
    return out


def finish_shell(shell, mats):
    """Close the ends only after taking the projection surface for the lamps."""
    bm = bmesh.new()
    bm.from_mesh(shell.data)
    # A cut almost through a ring vertex leaves a sliver that turns
    # over when its endpoints round to the same depth in the GLB.
    rim = [v for v in bm.verts if any(not f.smooth for f in v.link_faces)]
    bmesh.ops.remove_doubles(bm, verts=rim, dist=.0004)

    for z in (BD.ZN, BD.ZT):
        # The upper part of each collapsed station folds over itself.
        top = BD.C0(z)
        cap = [v for v in bm.verts if abs(v.co.y + z) < 1e-6 and v.co.z > top - 1e-6]
        bmesh.ops.pointmerge(bm, verts=cap, merge_co=K.B(0, top, z))
        foot = [v for v in bm.verts if abs(v.co.y + z) < 1e-6 and v.co.z < BD.YB(z) + 1e-6]
        bmesh.ops.pointmerge(bm, verts=foot, merge_co=min(foot, key=lambda v: v.co.z).co.copy())

    # The shoulder valley also doubles back along the centre line.
    dip = BD.C2(BD.ZT)
    points = [v for v in bm.verts if abs(v.co.y + BD.ZT) < 1e-6 and abs(v.co.z - dip) < .007]
    bmesh.ops.pointmerge(bm, verts=points, merge_co=K.B(0, dip, BD.ZT))

    # Keep the sharp fold where the valley reaches the deck.
    bm.normal_update()
    for e in points[0].link_edges:
        if e.calc_face_angle(0.) > math.radians(70):
            e.smooth = False
    _roof_returns(bm, list(shell.data.materials).index(mats['trim']))
    bm.to_mesh(shell.data)
    bm.free()


def _roof_returns(bm, roof):
    # The roof trim and glass go into separately quantised meshes.
    # Turn the trim in under the glass and deck across the rounding gap.
    loops = [l for f in bm.faces if f.material_index == roof for l in f.loops
             if l.link_loop_radial_next.face.material_index != roof]
    count = Counter(l.vert for l in loops)

    def key(l, v):
        # The A-pillar and roof meet at one corner. Turn each side
        # under its own pane instead of crossing the returns there.
        return v, l.link_loop_radial_next.face if count[v] > 1 else None

    rim = [(key(l, l.vert), key(l, l.link_loop_next.vert)) for l in loops]
    along = {}
    for a, b in rim:
        d = (b[0].co - a[0].co).normalized()
        for k in (a, b):
            along[k] = along.get(k, Vector()) + d
    lip = {}
    for k, t in along.items():
        v = k[0]
        # Keep the width of the return through a corner.
        width = .004 / max(.7, t.length * .5)
        # Drop below the pane first. A shallow ramp breaks through
        # the glass where the two meshes round in opposite directions.
        across = t.cross(v.normal).normalized()
        base = v.co - v.normal * .00055
        lip[k] = bm.verts.new(v.co), bm.verts.new(base + across * .0008), bm.verts.new(base + across * width)
    for a, b in rim:
        for i in range(2):
            f = bm.faces.new([lip[b][i], lip[a][i], lip[a][i + 1], lip[b][i + 1]])
            f.material_index = roof
            f.smooth = True


def body_shell(body, mats, count):
    shell = BD.shell('shell', mats).build(body, weld=0)
    whole = shell.copy()
    whole.data = shell.data.copy()
    bpy.context.scene.collection.objects.link(whole)
    bvh = K.bvh_of(whole)
    K.boolean(shell, arch_cutters(mats))
    finish_shell(shell, mats)
    K.drop_unused_slots(shell)
    count['shell'] = K.obj_tris(shell)
    me = whole.data
    bpy.data.objects.remove(whole)
    bpy.data.meshes.remove(me)
    return shell, bvh


def build_all(root, mats, ffd=True):
    """ffd: True = the fitted field in fitdata/u9/ffd.json (when present), False = none, or a Lattice"""
    count = {}
    body = K.empty('body', root)
    shell, bvh = body_shell(body, mats, count)
    import u9_details as DT
    DT.build(body, mats, shell, bvh, count)
    if ffd is not False:
        import u9_ffd as FF
        FF.apply_to_body(body, None if ffd is True else ffd)
        wing_span(body)
    cabin(body, mats, count)            # after the fit's field: laid out under the fitted glass
    wheels(root, mats, count)
    finish(root, body, mats, count)
    return count


WING_SPAN = 1.99       # over the end plates, measured on c18 (the necks 0.90 m apart there)


def wing_span(body):
    """The fit's field was solved on photos whose masks leave the wing out, and up there it squeezes whatever it
    is given: the wing came out 1.84 m wide. c18 (from straight behind) shows its end plates 1,154 px apart where
    this one's stood 1,070, and the swan necks wider apart by the same share: the wing gets its width back."""
    for o in body.children_recursive:
        if o.type == 'MESH' and o.name == 'wing':
            half = max(abs(v.co.x) for v in o.data.vertices)
            k = WING_SPAN / 2 / half
            for v in o.data.vertices:
                v.co.x *= k
            o.data.update()
            print(f'WING span {2 * half:.3f} -> {WING_SPAN} x {k:.4f}')


# ------------------------------------------------------------------ wheels
# 21-inch forged wheels: 275/35 R21 front, 325/30 R21 rear (U9); the Xtreme's semi-slicks on the same sizes (estimate)
TYRE_W = {'f': 0.275, 'r': 0.325}
RIM_W = {'f': 0.241, 'r': 0.292}
RIM_R = 0.2667          # 21" bead seat
TYRE_R = BD.WHEEL_R
SEG = 48


def _lathe(part, prof, mat, seg=SEG, uv_v=None, u_rep=1.0):
    rows = []
    uvs = []
    for k in range(seg + 1):
        a = 2 * math.pi * k / seg
        rows.append([(x, r * math.sin(a), r * math.cos(a)) for x, r in prof])
        if uv_v:
            uvs.append([(u_rep * k / seg, v) for v in uv_v])
    vs = [[part.vert(p) for p in row] for row in rows[:-1]]
    vs.append(vs[0])
    idx = part.slot(mat)
    for k in range(seg):
        for j in range(len(prof) - 1):
            q = [vs[k][j], vs[k][j + 1], vs[k + 1][j + 1], vs[k + 1][j]]
            try:
                f = part.bm.faces.new(q)
            except ValueError:
                continue
            f.material_index = idx
            f.smooth = True
            if uv_v:
                quv = [uvs[k][j], uvs[k][j + 1], uvs[k + 1][j + 1], uvs[k + 1][j]]
                for loop, uv in zip(f.loops, quv):
                    loop[part.uv].uv = uv


def fix_out(part):
    part.bm.normal_update()
    for f in part.bm.faces:
        g = K.G(f.calc_center_median())
        radial = Vector((0, g.y, g.z))
        n = K.G(f.normal)
        if radial.length > 1e-6 and abs(n.normalized().dot(radial.normalized())) > 0.3:
            if n.dot(radial) < 0:
                f.normal_flip()
        elif n.x * g.x < 0:
            f.normal_flip()


def _bm(part):
    bm = part.bm
    part.bm = bmesh.new()
    return bm


def _orient(part, out):
    part.bm.normal_update()
    o = K.B(*out) - K.B(0, 0, 0)
    for f in part.bm.faces:
        if f.normal.dot(o) < -0.2:
            f.normal_flip()


def _spoke(part, mats, xo, a0):
    """Sweep both halves of one forged Y. They share the face, back and
    root of the split, so there are no end caps across the machined face."""
    sp = K.Part('spoke')
    rim = mats['rim']

    def section(r, a, side, off, hw, fork=False):
        t = (r - .06) / (RIM_R - .06)
        face = xo - .010 - .034 * (1 - t) ** 1.6
        # The new inside wall starts at the centre line of the trunk.
        # Ease its bevel in as the two arms part.
        roll = .0024
        outside = off + hw
        inside = off - hw
        bead = min(roll, (r - .14) * .32) if fork else 0
        xy = [(-.032, inside), (-.032, outside + .001),
              (-.0048, outside), (-.001, outside - .0007), (0, outside - roll), (0, inside + bead)]
        if fork:
            xy += [(-.001, inside + bead * .3), (-.0048, inside)]
        return [(face + dx, r * math.sin(a) + side * u * math.cos(a),
                 r * math.cos(a) - side * u * math.sin(a)) for dx, u in xy]

    end = RIM_R - .007
    for side in (1, -1):
        trunk = [section(.065 + .075 * k / 3, a0, side, .012 - .002 * k / 3, .012 - .002 * k / 3)
                 for k in range(4)]
        roots = sp.grid(trunk, rim)
        sp.face(roots[0], rim, smooth=False)
        branch = []
        for t in (0., .11, .29, .51, .75, 1.):
            r = .14 + (end - .14) * t
            a = a0 + side * (.217 * end - .010) * t ** 1.25 / r
            branch.append(section(r, a, side, .010, .010 + .0045 * t, fork=True))
        tips = sp.grid(branch, rim, closed=True)
        sp.face(tips[-1], rim, smooth=False)

    bmesh.ops.remove_doubles(sp.bm, verts=sp.bm.verts, dist=1e-6)
    assert all(e.is_manifold for e in sp.bm.edges)
    bmesh.ops.recalc_face_normals(sp.bm, faces=sp.bm.faces)
    sp.bm.normal_update()
    bright = sp.slot(mats['rimface'])
    edge = sp.slot(mats['rim_edge'])
    for f in sp.bm.faces:
        if not f.smooth:
            continue
        nx = K.G(f.normal).x
        if nx > .935:
            f.material_index = bright
        elif nx > .22:
            f.material_index = edge
    part.absorb(sp)


def rim(part, mats, w):
    """the Xtreme's forged wheel (c14 / c17): five spokes, each splitting into two arms toward the rim; dark graphite,
    the spoke faces and the lip machined bright; a deep barrel; the centre cap"""
    xo = w / 2 + 0.012
    # Keep the wheel colour cells in their original order.
    for key in ('rimface', 'rim_edge', 'rim'):
        part.slot(mats[key])
    # One turned profile from the bead protector past the rolled lip and
    # down the inside of the barrel. Its normal turns in towards the axle.
    lip = K.Part('lip')
    section = [(-.018, .006), (-.004, .016), (.0004, .0145),
               (.002, .0115), (.002, .006), (.0007, .001),
               (-.007, -.008), (-.025, -.016)]
    profile = [(xo + x, RIM_R + r) for x, r in section]
    profile += [(-w / 2 + .010, RIM_R - .020), (-w / 2 - .004, RIM_R + .012)]
    _lathe(lip, profile, mats['rim'], seg=72)
    edge = lip.slot(mats['rim_edge'])
    machined = lip.slot(mats['rimface'])
    for f in lip.bm.faces:
        p = K.G(f.calc_center_median())
        r = math.hypot(p.y, p.z)
        if p.x > xo - .003 and RIM_R - .004 < r < RIM_R + .013:
            f.material_index = machined
        elif p.x > xo - .009:
            f.material_index = edge
    part.absorb(lip)
    for i in range(5):
        _spoke(part, mats, xo, 2 * math.pi * i / 5)
    hub = K.Part('hub')
    _lathe(hub, [(xo - 0.07, 0.072), (xo - 0.046, 0.072), (xo - 0.040, 0.064), (xo - 0.038, 0.0)], mats['rim'], seg=30)
    fix_out(hub)
    part.absorb(hub)
    cap = K.Part('cap')
    _lathe(cap, [(xo - 0.039, 0.044), (xo - 0.032, 0.041), (xo - 0.030, 0.035),
                 (xo - 0.033, 0.031), (xo - 0.031, 0.0)], mats['rimface'], seg=24)
    fix_out(cap)
    edge = cap.slot(mats['rim_edge'])
    for f in cap.bm.faces:
        p = K.G(f.calc_center_median())
        if math.hypot(p.y, p.z) < 0.035:
            f.material_index = edge
    part.absorb(cap)


def wheels(root, mats, count):
    """four pivots with spin children. Tyre, disc and caliper come from the shared kit (car_common: profiled tyres
    with their own texture set, big vented discs, red fixed calipers behind the axle as c00 / c14 / c32 show them);
    the forged rim is this car's own"""
    import car_common as CC
    import hayate_kit as HK
    total, made, info = 0, [], None
    for key, z, track, axle in (('fl', BD.AXLE, BD.TRACK_F, 'f'), ('fr', BD.AXLE, BD.TRACK_F, 'f'),
                                ('rl', -BD.AXLE, BD.TRACK_R, 'r'), ('rr', -BD.AXLE, BD.TRACK_R, 'r')):
        s = 1 if key[1] == 'l' else -1
        pivot = K.empty(f'wheel_{key}', root, loc=(s * track / 2, BD.WHEEL_Y, z))
        spin = K.empty(f'spin_{key}', pivot)
        ps = K.Part(f'wheel_{key}_rim')
        rim(ps, mats, RIM_W[axle])
        t = HK.Mesh(f'tyre_{key}')
        # the bead lies under the rim's lip (its crest at RIM_R + 0.016 stays proud of the sidewall's foot)
        # 12 mm over the tread's width at the sidewalls' bulge, as the tyre the photos were fitted with (the outline
        # of c12 / c32 lost that strip with the plain width)
        got = CC.tyre(t, TYRE_R, RIM_R + 0.002, TYRE_W[axle] + 0.012, RIM_W[axle] - 0.006, grooves=3)
        # Roll the outer sidewall back behind the rim protector. Use the kit's existing
        # rings, keeping the tyre's envelope, tread, UVs and the bead seat unchanged.
        for v in t.bm.verts:
            if v.co.x > 0 and abs(math.hypot(v.co.y, v.co.z) - (got['r_rim'] + 0.022)) < 1e-5:
                v.co.x -= 0.0018
        info = info or got
        r_disc = 0.205 if axle == 'f' else 0.195
        x_face = RIM_W[axle] / 2 + 0.012 - 0.14 + 0.018            # the old rotor's outer face
        CC.brake_disc(t, r_disc, x_face, thick=0.036, r_hat=0.100, hat=0.032, vented=True)
        c = HK.Mesh(f'caliper_{key}')
        CC.caliper(c, r_disc, x_face, thick=0.036, kind='4pot', angle=-40.0 if axle == 'f' else -35.0, colour='cal_red')
        if s < 0:
            bmesh.ops.scale(ps.bm, vec=(-1, 1, 1), verts=ps.bm.verts)
            for f in ps.bm.faces:
                f.normal_flip()
            t, c = CC.turned(t), c.mirrored()
        total += ps.tris() + t.tris() + c.tris()
        ps.build(spin, sharp=52)
        made += [(t, spin), (c, pivot)]
    mats.mats['tire'] = CC.tyre_material(info, 'NOCTURNE', '275/35ZR21 103Y')
    for mesh, parent in made:
        CC.build(mesh, parent, mats.mats)
    count['wheels'] = total


def cabin(body, mats, count):
    """The cabin (the car had none): a tub and car_common's furniture for two, left-hand drive. Laid out by
    proportion under the glass (windscreen header 1.31 up at z 0.4, its base about 0.92 up at z 1.5; side glass from
    0.92 up, back to z -0.95), not measured on a photo of the inside: it is there to be seen through the glass."""
    import car_common as CC
    import hayate_kit as HK
    tub = K.Part('interior')
    it, dash, pl, carpet = mats['interior'], mats['c_dash'], mats['c_plastic'], mats['c_carpet']
    # The floor follows the toe board between the two front wheel housings.
    floor = [(-0.62, 0.74), (0.80, 0.74), (0.94, 0.55), (1.29, 0.55)]
    for (z, x), (z1, x1) in zip(floor, floor[1:]):
        tub.face([(-x, 0.20, z), (x, 0.20, z), (x1, 0.20, z1), (-x1, 0.20, z1)], carpet, smooth=False, out=(0, 1, 0))
    tub.face([(-0.55, 0.20, 1.29), (0.55, 0.20, 1.29), (0.55, 0.78, 1.29), (-0.55, 0.78, 1.29)],
             it, smooth=False, out=(0, 0, -1))
    for s in (1, -1):
        tub.face([(0.76 * s, 0.20, -0.62), (0.76 * s, 0.20, 0.95), (0.76 * s, 0.90, 0.95), (0.76 * s, 0.90, -0.62)], it,
                 smooth=False, out=(-s, 0, 0))
    # The fitted flank narrows from x=0.90 at the top of the door card to
    # x=0.702 at the glass. Tuck the bulkhead behind the belt on both sides.
    for (y, x), (y1, x1) in [((0.20, 0.76), (0.90, 0.76)), ((0.90, 0.76), (1.05, 0.684))]:
        tub.face([(-x, y, -0.62), (x, y, -0.62), (x1, y1, -0.62), (-x1, y1, -0.62)], it, smooth=False, out=(0, 0, 1))
    # Follow the lower edge of the fitted glazing over the door cards and
    # close the cabin behind the headrests, below the roof's trailing edge.
    # Fitted glass edge, a few millimetres inside the side and below the screen.
    belt = [(-0.949, 0.635, 1.075), (-0.742, 0.684, 1.048), (-0.490, 0.741, 1.015),
            (-0.284, 0.778, 0.994), (-0.074, 0.792, 0.994), (0.314, 0.813, 0.993),
            (0.653, 0.827, 0.985), (0.804, 0.819, 0.979), (0.952, 0.797, 0.970),
            (1.048, 0.774, 0.957), (1.190, 0.718, 0.924), (1.244, 0.706, 0.916),
            (1.323, 0.607, 0.916), (1.424, 0.477, 0.933), (1.504, 0.355, 0.946),
            (1.557, 0.235, 0.944), (1.582, 0.0, 0.936)]
    for s in (1, -1):
        for (z, x, y), (z1, x1, y1) in zip(belt, belt[1:]):
            tub.face([(s * x, y, z), (s * x1, y1, z1), (s * min(x1, 0.735), 0.825, z1),
                      (s * min(x, 0.735), 0.825, z)], it, smooth=False, out=(-s, 0, 0))
        tub.face([(s * 0.57, 0.805, -0.96), (s * 0.740, 0.805, -0.605),
                  (s * 0.740, 0.20, -0.605), (s * 0.57, 0.20, -0.96)], it, smooth=False, out=(-s, 0, 0))
    tub.face([(-0.55, 0.22, -0.96), (0.55, 0.22, -0.96), (0.565, 1.185, -0.96),
              (-0.565, 1.185, -0.96)], it, smooth=False, out=(0, 0, 1))
    for s in (-1, 1):
        # Return the floor inside the wheel housing before the toe board.
        for (z, x), (z1, x1) in zip(floor[1:], floor[2:]):
            tub.face([(s * x, 0.20, z), (s * x1, 0.20, z1),
                      (s * x1, 0.78, z1), (s * x, 0.78, z)], it, smooth=False, out=(-s, 0, -1))
        # Small return at the glass corner just behind each headrest.
        tub.face([(s * 0.55, 0.990, -0.96), (s * 0.565, 1.185, -0.96),
                  (s * 0.583, 1.187, -0.944), (s * 0.635, 1.075, -0.949)],
                 it, smooth=False, out=(-s, 0, 1))
    # Taper the lower corners at the wheel arches. Keep the dash top
    # out to the belt so no light leaks past the windscreen's bottom.
    block = K.Part('dash')
    block.box(dash, (0.0, 0.79, 1.20), (1.50, 0.20, 0.56), bevel=0.05, seg=2)
    for v in block.bm.verts:
        w = max(0.0, min(1.0, (0.89 - v.co.z) / 0.046))
        v.co.x *= 1 - 0.225 * w
    tub.absorb(block)
    block.bm.free()
    tub.box(pl, (0.0, 0.31, 0.20), (0.22, 0.22, 1.50), bevel=0.03, seg=1)
    tub.box(pl, (0.0, 0.62, 0.86), (0.26, 0.40, 0.20), bevel=0.03, seg=1)
    count['interior'] = tub.tris()
    tub.build(body)
    fur = HK.Mesh('furniture')
    for x in (-0.36, 0.36):
        CC.seat(fur, x, 0.20, 0.20, width=0.48, length=0.50, h=0.14, back=0.56, recline=24.0, headrest='bucket',
                bolster=1.4, cloth='c_leather', insert='c_red')
    CC.steering_wheel(fur, (0.36, 0.74, 0.78), tilt=20.0, R=0.175)
    CC.binnacle(fur, 0.36, 0.895, 0.93, width=0.36, height=0.07, depth=0.20)
    CC.inside_mirror(fur, 1.214, 0.460)
    count['furniture'] = fur.tris()
    CC.build(fur, body, mats.mats)


def _wheel_wells(body, made, trim):
    # Fan the cut faces from inside their perimeters, with the panel
    # UVs intact. A diagonal spanning the bent arch edge turns over.
    # Do this after consolidation so each wall gets one box projection.
    # The arch cutters are the flat faces in the underbody swatch.
    added = 0
    _, u, v = trim.where['under']
    hw = trim.cell / trim.n / 2
    for o in made:
        if o.parent != body:
            continue
        bm = bmesh.new()
        bm.from_mesh(o.data)
        layer = bm.loops.layers.uv.active
        walls = []
        for f in bm.faces:
            if not f.smooth:
                x, y = f.loops[0][layer].uv
                if abs(x - u) < hw and abs(y - v) < hw:
                    walls.append(f)
        # Keep a crease at the body and at the large inner end walls.
        for f in walls:
            for e in f.edges:
                if len(f.verts) > 10 or any(g.smooth for g in e.link_faces):
                    e.smooth = False
        for f in walls:
            f.smooth = True
        polygons = [f for f in walls if len(f.verts) > 4]
        added += 2 * len(polygons)
        bmesh.ops.poke(bm, faces=polygons, center_mode='MEAN')
        bm.to_mesh(o.data)
        bm.free()
    return added


def finish(root, body, mats, count):
    """after the body's last deformation (car_common): what hangs under the floor of an electric car (the battery
    case, a drive unit, shafts and arms at each axle), the plain materials into two painted atlases, every corner's
    share of the sky. The carbon keeps its clear coat and the engine cover's strips their light: materials of
    their own."""
    import car_common as CC
    import hayate_kit as HK
    CC.underseal([o for o in body.children_recursive if o.type == 'MESH'], mats.mats)
    ub = HK.Mesh('underbody')
    # the battery's case lies above the sills' lower edge (0.14 up at the rear, 0.185 at the front)
    CC.underbody(ub, 0.195, BD.AXLE, -BD.AXLE, BD.TRACK_F, BD.TRACK_R, BD.WHEEL_Y, tip=(0.5, 0.2, -2.4), layout='EV')
    count['underbody'] = ub.tris()
    CC.build(ub, body, mats.mats)
    trim = CC.Atlas('trim')
    rim_atlas = CC.Atlas('rim', size=2048, fill=('#8a8c8f', 0.32, 0.85))
    disc_rgb, disc_orm, disc_nrm = CC.disc_maps()
    rim_atlas.region('disc', disc_rgb, 0.34, 0.92, orm=disc_orm, normal=disc_nrm)
    made = CC.consolidate(root, trim, rim_atlas, own=('tire', 'carbon', 'lightstrip'))
    count['shell'] += _wheel_wells(body, made, trim)
    tyres = [o for o in root.children_recursive
             if o.type == 'MESH' and any(mm and mm.name == 'tire' for mm in o.data.materials)]
    CC.bake_ao(root, made + tyres)

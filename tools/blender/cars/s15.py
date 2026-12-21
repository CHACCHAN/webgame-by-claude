"""
Nissan Silvia spec-R (S15, 1999-2002, stock; the plain grade without the Aero wing, --wing adds it) for TOUGE NOCTURNE,
built in Blender with Python.

  ~/.local/bin/blender -t 4 --background --factory-startup --python frontend/tools/blender/cars/s15.py -- \
      --out s15.glb [--render <dir> --views a,b --samples N --size WxH] [--night] [--cam cams.json] [--paint #rrggbb]

Plate texture from s15_textures.py. Lens maps are generated with the car in the measured projection planes.
Game contract (render/CarModel.ts): metres, +Y up, +Z forward, ground at y = 0, origin midway between the axles;
nodes body, wheel_fl/fr/rl/rr (pivots at the wheel centres) with spin_* children; materials by name (paint, glass,
trim, chrome, headlight, taillight, tire, rim, brake + own ones).
"""
import math
import os
import sys
import time

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bmesh  # noqa: E402
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402
from mathutils.geometry import barycentric_transform  # noqa: E402

import s15_kit as K  # noqa: E402
import s15_body as BD  # noqa: E402
import s15_features as FT  # noqa: E402
import s15_parts as PT  # noqa: E402
import s15_ffd as FFD  # noqa: E402



def args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    opt = {'out': None, 'render': None, 'views': 'front34,rear34,side,front,rear,top', 'samples': 24, 'size': (1280, 720),
           'paint': '#9a9ea4', 'night': False, 'wing': False, 'cam': None, 'backface': False, 'sil': None, 'silout': None, 'silnames': None, 'silhide': ''}
    i = 0
    while i < len(argv):
        k = argv[i].lstrip('-')
        if k in ('night', 'backface', 'wing'):
            opt[k] = True
            i += 1
            continue
        v = argv[i + 1]
        if k == 'size':
            v = tuple(int(t) for t in v.split('x'))
        elif k == 'samples':
            v = int(v)
        opt[k] = v
        i += 2
    return opt


# game frame: eye, target, lens (mm, 36 mm sensor)
VIEWS = {
    'front34': ((4.3, 1.30, 5.9), (0.0, 0.58, 0.30), 48),
    'rear34': ((-4.1, 1.40, -6.0), (0.0, 0.62, -0.30), 48),
    'side': ((8.0, 0.75, 0.0), (0.0, 0.62, 0.0), 42),
    'sider': ((-8.0, 0.75, 0.0), (0.0, 0.62, 0.0), 42),
    'front': ((0.0, 0.85, 7.0), (0.0, 0.62, 0.0), 56),
    'rear': ((0.0, 0.95, -7.0), (0.0, 0.62, 0.0), 56),
    'top': ((0.0, 12.0, 0.001), (0.0, 0.0, 0.0), 30),
    'wheel': ((1.75, 0.42, 2.05), (0.80, 0.31, 1.2625), 45),
    'low34': ((3.0, 0.55, 4.6), (0.0, 0.55, 0.6), 30),
    'corner': ((2.2, 1.3, 3.6), (0.55, 0.6, 1.8), 35),
    'rcorner': ((2.2, 1.5, -3.8), (0.5, 0.75, -1.9), 35),
    'cabin': ((2.6, 1.6, -0.2), (0.0, 0.8, -0.4), 30),
    'night34': ((4.6, 1.2, 6.8), (0.0, 0.5, 0.6), 38),
    'nightrear': ((-3.8, 1.2, -6.4), (0.0, 0.6, -0.8), 38),
}


def plate_image():
    """Draw the existing plate with host Pillow. Pack the PNG directly into the blend."""
    import shutil
    import subprocess

    script = os.path.join(HERE, 's15_textures.py')
    for py in dict.fromkeys(('/usr/bin/python3', shutil.which('python3'))):
        if not py or not os.path.isfile(py):
            continue
        proc = subprocess.run([py, '-E', '-B', script, '--plate-stdout'], capture_output=True)
        if proc.returncode:
            continue
        data = proc.stdout
        plate = bpy.data.images.new('plate.png', 512, 256, alpha=False)
        plate.source = 'FILE'
        plate.filepath_raw = '//plate.png'
        plate.pack(data=data, data_len=len(data))
        return plate
    # Preserve the existing workflow on a machine without host Pillow.
    path = os.path.join(os.path.dirname(HERE), 'textures', 's15', 'plate.png')
    if os.path.isfile(path):
        return bpy.data.images.load(path)
    raise RuntimeError('S15 plate requires host python3 with Pillow and Noto Sans CJK')


def _ridge(q, width):
    return np.exp(-(q / width) ** 2)


def _rear_maps():
    """The same r48 measurements as tail_uv: six by three rounded cells, plain fluted return
    outboard, a separate amber chamber above the black divider."""
    import car_common as CC
    x, y = np.meshgrid(.33 + .5 * (np.arange(960) + .5) / 960, .725 + .17 * (np.arange(320) + .5) / 320)
    row = ((y - .725) / .006) % 1
    prism = ((x + .11 * y) / .007) % 1
    flutes = .21 * row + .13 * _ridge(row - .69, .12) - .22 * _ridge(row - .18, .095)
    red = .606 + .16 * prism + flutes + .075 * np.cos(48 * x) + .07 * _ridge(y - .77, .025)
    red *= .68 + .32 * np.clip((.816 - y) / .018, 0, 1)
    red -= .15 * _ridge(y - .738, .0015)
    u, v = (x - .49) / .035, (y - .737) / .021
    px, py = u % 1 * 2 - 1, v % 1 * 2 - 1
    r = (np.abs(px) ** 3.25 + np.abs(py) ** 3.25) ** (1 / 3.25)
    a = np.arctan2(py, px)
    facets = .5 + .5 * np.cos(12 * a)
    cell = .37 + .26 * facets * r + .22 * (3.5 * r % 1)
    cell += .53 * _ridge(np.hypot(px, py - .12), .34) + .19 * _ridge(r - .67, .068)
    cell = np.where(r < .82, cell, .96 - .18 * _ridge(r - 1, .055))
    cell -= .24 * _ridge(r - .78, .069)
    red = np.where((u >= 0) & (u < 6) & (v >= 0) & (v < 3), cell, red)
    red = np.clip(red, .12, 1)
    colour = np.stack((red, .085 * red + .37 * red ** 7, .056 * red + .23 * red ** 6), -1)
    # The turn signal's warm metal reflector is seen through vertical prism cuts.
    x, y = x[::2], y[::2]
    rib = ((x + .26 * y) / .0067) % 1
    gold = .50 + .24 * rib + .13 * _ridge(rib - .75, .13) + .12 * ((y / .007) % 1)
    gold += .13 * np.sin(174 * y + .24 * np.sin(68 * x)) + .12 * np.cos(51 * x)
    gold += .18 * _ridge(y - .851, .002) - .17 * _ridge(y - .883, .004)
    gold = np.clip(gold, .18, 1)
    amber = np.stack((1.08 * gold, .47 * gold + .24 * gold ** 4, .12 * gold + .17 * gold ** 5), -1)
    return CC.new_image('taillight', colour), CC.new_image('amber', amber)


def _head_map():
    """Smoked high beam, projector and turn lamp. Keep the projector shroud dim behind the cover."""
    import car_common as CC
    u, v = np.meshgrid(.33 + .46 * (np.arange(896) + .5) / 896, .58 + .125 * (np.arange(240) + .5) / 240)
    y = v - .024 * (u - .56)
    shade = .132 + .055 * ((u + y * .22) / .005 % 1) + .085 * np.cos(y * 151)
    shade += .18 * _ridge(y - .603, .002) + .16 * _ridge(y - .667, .003)
    rgb = shade[..., None] * [.8, .89, 1.04]
    for i, ((cx, cy), (rx, ry)) in enumerate(FT.HEAD_OPTICS):
        x, y = (u - cx) / rx, (v - cy) / ry
        r, a = np.hypot(x, y), np.arctan2(y, x)
        if i == 0:
            blue = .14 + .32 * _ridge(r, .51) + .23 * _ridge(y + .40, .12) + .31 * _ridge(r - .62, .045)
            blue += .45 * _ridge(np.hypot(x + .23, y - .30), .13) + .25 * _ridge(y - .31, .06)
            blue = np.where(r < .70, blue, .16 + .36 * _ridge(r - .87, .055))
            optic = blue[..., None] * [.72, .87, 1.07]
        else:
            silver = .17 + .19 * ((a * 12 / np.pi) % 1) + .14 * (r * 4 % 1) + .16 * np.cos(2 * a + .53)
            silver += .27 * _ridge(r - .84, .028) + .18 * _ridge(y + .45, .08)
            optic = silver[..., None] * [.90, .96, 1.05]
            bulb = .20 + .74 * _ridge(r, .15)
            optic = np.where((r < .28)[..., None], bulb[..., None] * ([1.12, .61, .17] if i == 2 else [1, 1, 1]), optic)
        rgb = np.where((r < 1)[..., None], optic, rgb)
    return CC.new_image('headlight', rgb)


def materials(paint):
    m = K.Materials()
    red, amber = _rear_maps()
    m.add('paint', paint, metallic=0.55, roughness=0.32, coat=1.0)
    m.add('trim', '#0d0e10', roughness=0.6)
    m.add('glass', '#0b1016', metallic=0.1, roughness=0.04)
    m.add('chrome', '#d8dade', metallic=1.0, roughness=0.12)
    m.add('amber', '#d66a12', roughness=0.18, metallic=.28, image=amber)
    m.add('smoke', '#23262e', metallic=.56, roughness=.19)
    m.add('satin', '#777f89', metallic=.93, roughness=.23)
    m.add('ruby', '#770816', metallic=.29, roughness=.15)
    m.add('honey', '#a55214', metallic=.32, roughness=.16)
    # metal is metal (lamp review 2026-11-10): the reverse lamps' and the turn lamps' chrome reflectors behind clear
    # lenses, the alloys, discs and the bare calipers are metallic 1
    m.add('lens_clear', '#b4b8bd', roughness=0.2, metallic=1.0)
    m.add('lens_inner', '#868a90', roughness=0.42, metallic=1.0)   # the reverse lamps' fluted reflector inside the rim
    m.add('taillight', '#ffffff', roughness=0.25, image=red)
    m.add('interior', '#2a2b2e', roughness=0.85)
    m.add('headlight', '#ffffff', roughness=0.25, metallic=0.5, image=_head_map())
    m.add('rim', '#c3c6cb', metallic=1.0, roughness=0.34)   # light-silver alloy
    m.add('rim_cut', '#c9cdd0', metallic=.94, roughness=.24)
    m.add('rim_barrel', '#474a50', metallic=.57, roughness=.52)
    m.add('brake', '#55575b', roughness=0.55, metallic=1.0)   # bare cast-iron calipers
    m.add('disc', '#7b7c80', metallic=1.0, roughness=0.40)
    m.add('plate', '#ffffff', roughness=0.4, image=plate_image())
    m.add('reflector', '#9a0c0a', roughness=0.25)
    import car_common as CC
    for name in ('c_dash', 'c_plastic', 'c_carpet'):        # the cabin's swatches (car_common)
        CC.material_for(m.mats, name)
    return m


def tail_uv(bm):
    """planar UVs on the tail lenses: u from the inner tip to the outer end, v up"""
    uvl = bm.loops.layers.uv.verify()
    for f in bm.faces:
        if f.material_index not in (FT.TAIL, FT.AMBER, FT.CLEAR):
            continue
        for lp in f.loops:
            x, y, z = K.G(lp.vert.co)
            # The small side repeater shares the amber insert.
            lp[uvl].uv = ((abs(x) - 0.33) / 0.50, (y - 0.725) / 0.17) if z < -1 else (.53, .78)


def corner_normals(bm, limit=38.0):
    """per-corner normals: area-weighted over the faces round each vertex that lie within `limit` degrees of the
    corner's own face (big flat n-gons stay flat, small faces follow them; shut lines, sockets and arch lips stay crisp)"""
    cosl = math.cos(math.radians(limit))
    bm.normal_update()
    area = {f: max(1e-9, f.calc_area()) for f in bm.faces}
    out = []
    for f in bm.faces:
        fn = f.normal
        for lp in f.loops:
            n = Vector()
            for g in lp.vert.link_faces:
                if g.normal.dot(fn) >= cosl:
                    n += g.normal * area[g]
            out.append(tuple(n.normalized() if n.length > 1e-12 else fn))
    return out


def head_uv(bm):
    """planar UVs on the headlamp lenses (front view): u from the inner tip to the outer end, v up"""
    uvl = bm.loops.layers.uv.verify()
    for f in bm.faces:
        if f.material_index != FT.HEAD:
            continue
        for lp in f.loops:
            x, y, z = K.G(lp.vert.co)
            lp[uvl].uv = ((abs(x) - 0.33) / 0.46, (y - 0.580) / 0.125)


def night(m, on=True):
    def glow(name, colour, strength):
        mat = m[name]
        nt = mat.node_tree
        p = nt.nodes['Principled BSDF']
        p.inputs['Emission Strength'].default_value = strength if on else 0.0
        tex = [n for n in nt.nodes if n.type == 'TEX_IMAGE']
        if tex:
            mix = nt.nodes.new('ShaderNodeMix')
            mix.data_type = 'RGBA'
            mix.blend_type = 'MULTIPLY'
            mix.inputs['Factor'].default_value = 1.0
            mix.inputs[6].default_value = K.srgb(colour)
            nt.links.new(tex[0].outputs['Color'], mix.inputs[7])
            nt.links.new(mix.outputs[2], p.inputs['Emission Color'])
        else:
            p.inputs['Emission Color'].default_value = K.srgb(colour)
    glow('headlight', '#fff4e0', 25.0)
    glow('taillight', '#ff1a10', 6.0)
    for s in (1, -1):
        lamp = bpy.data.objects.new(f'beam{s}', bpy.data.lights.new(f'beam{s}', 'SPOT'))
        lamp.data.energy = 900
        lamp.data.spot_size = math.radians(55)
        lamp.data.spot_blend = 0.6
        lamp.data.color = (1.0, 0.95, 0.85)
        lamp.location = K.B(s * 0.60, 0.70, 2.0)
        lamp.rotation_euler = (K.B(s * 0.4, 0.0, 12.0) - K.B(s * 0.6, 0.7, 2.0)).to_track_quat('-Z', 'Y').to_euler()
        bpy.context.scene.collection.objects.link(lamp)
    red = bpy.data.objects.new('tailglow', bpy.data.lights.new('tailglow', 'AREA'))
    red.data.energy = 30
    red.data.color = (1.0, 0.1, 0.06)
    red.data.size = 1.4
    red.location = K.B(0, 0.85, -2.35)
    red.rotation_euler = (K.B(0, 0.2, -4.0) - K.B(0, 0.85, -2.35)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(red)


def backface_check():
    """diagnostic: every back face renders bright red (the game culls back faces)"""
    for mat in bpy.data.materials:
        if not mat.use_nodes or mat.name.startswith('sc_'):
            continue
        nt = mat.node_tree
        out = nt.nodes.get('Material Output')
        src = out.inputs['Surface'].links[0].from_socket if out.inputs['Surface'].links else None
        if src is None:
            continue
        geo = nt.nodes.new('ShaderNodeNewGeometry')
        em = nt.nodes.new('ShaderNodeEmission')
        em.inputs['Color'].default_value = (1, 0, 0, 1)
        em.inputs['Strength'].default_value = 3
        mix = nt.nodes.new('ShaderNodeMixShader')
        nt.links.new(geo.outputs['Backfacing'], mix.inputs[0])
        nt.links.new(src, mix.inputs[1])
        nt.links.new(em.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], out.inputs['Surface'])


def reshade(shell, lattice, rest):
    """the shell's corner normals again (after the displacement field moved it)"""
    me = shell.data
    bm = bmesh.new()
    bm.from_mesh(me)
    cn = corner_normals(bm)
    bm.free()
    # Keep continuous reflections over the doors, glazing and arches.
    # Do not let the area or triangulation of a cut steer the shading.
    reference = BD.shell(subdiv=2, arches=False)
    coords = np.array([K.G(v.co) for v in reference.verts])
    for v, delta in zip(reference.verts, lattice.body_displacement(coords)):
        v.co += K.B(*delta)
    reference.normal_update()
    normals = {v: v.normal.copy() for v in reference.verts}
    bmesh.ops.triangulate(reference, faces=list(reference.faces))
    reference.normal_update()
    tree = BVHTree.FromBMesh(reference)
    reference.faces.ensure_lookup_table()

    def sample(co):
        pt, _, index, _ = tree.find_nearest(co)
        vs = reference.faces[index].verts
        return barycentric_transform(pt, *(v.co for v in vs), *(normals[v] for v in vs)).normalized()

    for f in me.polygons:
        if f.material_index not in (FT.PAINT, FT.GLASS):
            continue
        glass = f.material_index == FT.GLASS
        for i in f.loop_indices:
            k = me.loops[i].vertex_index
            co = me.vertices[k].co.copy()
            x, y, z = rest[co[:]]
            # At the shoulder and glass base take the tangent on the
            # panel's own side of the break, never across the corner.
            if y < .17:
                continue
            if abs(x) > .7:
                h = y - BD.YW(z)
                if -.035 < h < .010:
                    # At the lamps the shoulder runs out and the next
                    # row of the panel is further down the wing.
                    end = K.smoothstep(-.16, 0., FT.shoulder_end(z))
                    co.z -= (.012 + .020 * end) * K.smoothstep(.010 * end, -.010, h) * K.smoothstep(-.035, -.022, h)
            if glass and abs(x) > .61 and y < BD.Y10(z) + .035:
                co.z += .025
            smooth = sample(co)
            if abs(x) > .70:
                # The two rows across the turned edge span 90 degrees.
                radial = K.B(0, BD.TYRE_R - y, math.copysign(BD.AXLE_F, z) - z)
                d = radial.length - BD.ARCH_R
                radius = FT.roll_radius(y)
                if radius and -.001 < d < radius * .7:
                    angle = math.pi * (.5 if d < radius * .12 else .25)
                    smooth = (smooth * math.cos(angle) + radial.normalized() * math.sin(angle)).normalized()
            # Inclination on the folds, including their fade at each end.
            if y < .69:
                slope = (FT.pressing(x, y + .001, z) - FT.pressing(x, y - .001, z)) / .002
                smooth.z -= smooth.dot(slope)
                smooth.normalize()
            if smooth.dot(f.normal) > .70:
                cn[i] = tuple(smooth)
    reference.free()
    me.normals_split_custom_set(cn)


def prepare_trim(mesh):
    """Use vertex order for the bevels before consolidation numbers vertices by first use."""
    bm = mesh.bm
    # The tank bevel and the small ring at the centre of the steering
    # wheel have edges shorter than one 14-bit position step. Collapse
    # them before quantization, keeping separate parts separate.
    narrow = [e for e in bm.edges if e.calc_length() < .00027]
    if narrow:
        bmesh.ops.collapse(bm, edges=narrow)
        bm.normal_update()
    bm.verts.index_update()
    ordered = sorted(bm.faces, key=lambda f: tuple(v.index for v in f.verts))
    rank = {f: i for i, f in enumerate(ordered)}
    bm.faces.sort(key=rank.__getitem__)


def finish(root, body, mats, count):
    """after the body's last deformation (car_common): the underside (a front engine driving the rear wheels on arms,
    the silencer across the car behind the axle with its two tips on the left, the tank ahead of the axle), the plain
    materials into two painted atlases, every corner's share of the sky"""
    import car_common as CC
    import hayate_kit as HK
    CC.underseal([o for o in body.children_recursive if o.type == 'MESH'], mats)
    ub = HK.Mesh('underbody')
    CC.underbody(ub, 0.20, BD.AXLE_F, BD.AXLE_R, BD.TRACK_F, BD.TRACK_R, BD.TYRE_R, tip=(0.405, 0.275, -2.10),
                 layout='FR', axle='irs', twin=True, twin_gap=0.043, silencer='across')
    prepare_trim(ub)
    count['underbody'] = ub.tris()
    CC.build(ub, body, mats)
    trim = CC.Atlas('trim')
    rim = CC.Atlas('rim', size=2048, fill=('#8a8c8f', 0.32, 0.85))
    disc_rgb, disc_orm, disc_nrm = CC.disc_maps()
    rim.region('disc', disc_rgb, 0.34, 0.92, orm=disc_orm, normal=disc_nrm)
    made = CC.consolidate(root, trim, rim, own=('tire', 'plate'))
    tyres = [o for o in root.children_recursive
             if o.type == 'MESH' and any(mm and mm.name == 'tire' for mm in o.data.materials)]
    CC.bake_ao(root, made + tyres)


def build(o):
    t0 = time.time()
    m = materials(o['paint'])
    root = K.empty('s15')
    body = K.empty('body', parent=root)
    count = {}
    bm = BD.shell()
    holes = FT.cut_all(bm, log=lambda s: print('CUT', s, round(time.time() - t0, 1)))
    tail_uv(bm)
    head_uv(bm)
    for f in bm.faces:
        f.smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bvh = BVHTree.FromBMesh(bm)
    cn = corner_normals(bm)
    me = bpy.data.meshes.new('body_shell')
    bm.to_mesh(me)
    bm.free()
    me.normals_split_custom_set(cn)
    for name in FT.MATS:
        me.materials.append(m[name])
    shell = bpy.data.objects.new('body_shell', me)
    bpy.context.scene.collection.objects.link(shell)
    shell.parent = body
    count['shell'] = K.tris_of(shell)
    surf = PT.Surface(bvh)
    parts = K.Part('body_parts')
    PT.optics(parts, surf)
    PT.fog_units(parts, holes)
    PT.plate(parts, *holes['plate_f'], rear=False)
    PT.plate(parts, *holes['plate_r'], rear=True)
    PT.door_handles(parts, surf)
    PT.wipers(parts, surf)
    PT.rear_wiper(parts, surf)
    PT.badges(parts, surf)
    count['parts'] = parts.tris()
    parts.build(body, m.mats)
    mir = K.Part('mirrors')
    anchor = PT.mirrors(mir, surf)
    count['mirrors'] = mir.tris()
    mo = mir.build(body, m.mats)
    if anchor is not None:
        mo['ffd_rigid'] = list(anchor)         # moved as a whole with the door by the fitted field (s15_ffd)
        print('MIRROR anchor', [round(v, 3) for v in anchor])
    if o.get('wing'):           # the Aero grades' boot-lid wing (the plain spec-R has none)
        wing = K.Part('spoiler')
        PT.spoiler(wing, surf)
        count['spoiler'] = wing.tris()
        wing.build(body, m.mats)
    ex = K.Part('exhaust')
    PT.exhaust(ex)
    count['exhaust'] = ex.tris()
    ex.build(body, m.mats)
    cab = K.Part('interior')
    PT.interior(cab, surf)
    for v in cab.bm.verts:          # (the cabin sits 0.4 m further forward than the interior was first laid out)
        v.co.y -= 0.40
    count['interior'] = cab.tris()
    cab.build(body, m.mats)
    import car_common as CC
    import hayate_kit as HK
    fur = HK.Mesh('furniture')
    PT.furnish(fur)
    prepare_trim(fur)
    count['furniture'] = fur.tris()
    CC.build(fur, body, m.mats)
    PT.wheels(root, m.mats, count)
    L = None
    if o.get('ffd', True) is not False:
        # the fitted displacement field (fitdata/s15/ffd.json, from the photo silhouettes) on every body mesh
        rest = [K.G(v.co) for v in shell.data.vertices]
        L = FFD.apply_to_body(body, None if o.get('ffd', True) is True else o['ffd'])
        if L is not None:
            rest = {v.co[:]: p for v, p in zip(shell.data.vertices, rest)}
            print('FFD', L.seg.tolist(), 'max', round(float(abs(L.c).max()), 4))
    finish(root, body, m.mats, count)
    if L is not None:
        # Consolidating the trim changes the loops at every panel joint.
        # Set the split normals on the final topology.
        reshade(shell, L, rest)
    for k, v in count.items():
        print(f'TRIS {k} {v}')
    print('TRIS total', sum(count.values()))
    used = {mt.name for ob in bpy.data.objects if ob.type == 'MESH' for mt in ob.data.materials}
    print('MATERIALS', len(used), sorted(used))
    print('BUILD', round(time.time() - t0, 1), 's')
    return root, m


def sil_render(camfile, outdir, names=None):
    """silhouette and material-id renders from solved photo cameras (the carfit/silrender.py format and output)"""
    import json
    import random
    from mathutils import Matrix
    cams = json.load(open(camfile))['cams']
    names = names.split(',') if names else list(cams)
    os.makedirs(outdir, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'Standard'
    sc.display.render_aa = 'OFF'
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sh = sc.display.shading
    sh.light = 'FLAT'
    sh.show_object_outline = False
    cam = bpy.data.objects.new('silcam', bpy.data.cameras.new('silcam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.clip_start = 0.05
    cam.data.clip_end = 1000
    cam.data.sensor_fit = 'HORIZONTAL'
    cam.data.sensor_width = 36
    random.seed(7)
    palette = {mt.name: (random.random(), random.random(), random.random(), 1) for mt in bpy.data.materials}
    for name in names:
        c = cams[name]
        W, H = c[7]
        yaw, pitch, roll = c[3:6]
        d = Vector((math.sin(yaw) * math.cos(pitch), math.sin(pitch), math.cos(yaw) * math.cos(pitch)))
        r = d.cross(Vector((0, 1, 0))).normalized()
        u = r.cross(d)
        cr, sr = math.cos(roll), math.sin(roll)
        r, u = cr * r + sr * u, -sr * r + cr * u
        M = Matrix((K.B(*r), K.B(*u), -K.B(*d))).transposed()
        cam.matrix_world = Matrix.Translation(K.B(*c[:3])) @ M.to_4x4()
        cam.data.lens = c[6] * 36 / W
        sc.render.resolution_x, sc.render.resolution_y = int(W), int(H)
        sc.render.resolution_percentage = 100
        sh.color_type = 'SINGLE'
        sh.single_color = (1, 1, 1)
        sc.render.filepath = os.path.join(outdir, f'{name}_sil.png')
        bpy.ops.render.render(write_still=True)
        for mt in bpy.data.materials:
            mt.diffuse_color = palette[mt.name]
        sh.color_type = 'MATERIAL'
        sc.render.filepath = os.path.join(outdir, f'{name}_ids.png')
        bpy.ops.render.render(write_still=True)
        print('SIL', name)


def main():
    o = args()
    K.clear_scene()
    root, m = build(o)
    if o['out']:
        K.export_glb(o['out'], root)
        print('GLB', o['out'], os.path.getsize(o['out']))
    if o['sil']:
        for n in filter(None, o['silhide'].split(',')):
            ob = bpy.data.objects.get(n)
            if ob is not None:
                ob.hide_render = True
        sil_render(o['sil'], o['silout'], o['silnames'])
    if o['render']:
        K.scene(night=o['night'])
        if o['night']:
            night(m)
        if o['backface']:
            backface_check()
        os.makedirs(o['render'], exist_ok=True)
        cams = {}
        if o['cam']:
            import json
            cams = json.load(open(o['cam']))
        for v in o['views'].split(','):
            if v in cams:
                K.render_cam(cams[v], os.path.join(o['render'], f'{v}.png'), samples=max(8, o['samples'] // 2))
                continue
            K.render(VIEWS[v], os.path.join(o['render'], f'{v}.png'), size=o['size'], samples=o['samples'])


if __name__ == '__main__':
    main()

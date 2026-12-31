"""
Building blocks for our own train models in Blender (bpy / bmesh, run by `blender --background --python <train>.py`).

Everything is written in the game's car frame (render/TrainModel.ts): metres, +x = the car's left, +y up (0 = rail
top / road), +z forward, origin halfway between the bogie centres. `B()` turns that into Blender's frame so the glTF
exporter (+Y up) gives the game's axes back: Blender (x, y, z) = game (x, -z, y).

A car is an empty named car0 / car1 / car2 (the nodes TrainModel looks for) with its parts as children:
- the body shell: a cross-section (`Section`) swept along the car, its ends rounded with a bevel; a cab end can be
  raked and bulged; paint zones by height (`Section.zone`) on the sides and the ends;
- decals: thin plates laid on the shell (windows, doors, masks, lamps), projected along x (sides) or z (ends) so they
  follow its curves;
- boxes and cylinders for the roof equipment, the underfloor and the bogies.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree


def B(x, y, z):
    """game car frame → Blender"""
    return Vector((x, -z, y))


def G(v):
    """Blender → game car frame"""
    return v.x, v.z, -v.y


def srgb(hex_colour):
    """'#rrggbb' → linear RGBA (Blender's colour inputs are linear)"""
    h = hex_colour.lstrip('#')
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


def smoothstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


class Materials:
    """Principled materials by name (exported as glTF PBR; no textures, no transmission)."""

    def __init__(self):
        self.mats = {}

    def add(self, name, colour, metallic=0.0, roughness=0.5, emissive=None, strength=1.0):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        p = m.node_tree.nodes.get('Principled BSDF')
        p.inputs['Base Color'].default_value = srgb(colour)
        p.inputs['Metallic'].default_value = metallic
        p.inputs['Roughness'].default_value = roughness
        if emissive:
            p.inputs['Emission Color'].default_value = srgb(emissive)
            p.inputs['Emission Strength'].default_value = strength
        self.mats[name] = m
        return m

    def __getitem__(self, name):
        return self.mats[name]


class Part:
    """A mesh under construction (a bmesh with its own material slots)."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.slots = []

    def slot(self, mat):
        if mat not in self.slots:
            self.slots.append(mat)
        return self.slots.index(mat)

    def face(self, pts, mat, smooth=False):
        """a face from game-frame points"""
        vs = [self.bm.verts.new(B(*p)) for p in pts]
        f = self.bm.faces.new(vs)
        f.material_index = self.slot(mat)
        f.smooth = smooth
        return f

    def box(self, mat, x0, x1, y0, y1, z0, z1, bevel=0.0, segments=2):
        """an axis-aligned box (game frame), optionally with rounded edges"""
        bm = bmesh.new()
        r = bmesh.ops.create_cube(bm, size=1.0)
        sx, sy, sz = x1 - x0, y1 - y0, z1 - z0
        cx, cy, cz = (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2
        for v in r['verts']:
            gx, gy, gz = v.co.x * sx + cx, v.co.y * sy + cy, v.co.z * sz + cz
            v.co = B(gx, gy, gz)
        if bevel > 0:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, sx / 2.01, sy / 2.01, sz / 2.01), segments=segments,
                            profile=0.5, affect='EDGES', clamp_overlap=True)
        self.merge(bm, mat, smooth=bevel > 0)

    def cylinder(self, mat, centre, radius, length, axis='x', segments=16, cap=True):
        """a cylinder along a game axis"""
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=segments, radius1=radius, radius2=radius, depth=length)
        # create_cone runs along Blender z (= game y): turn it onto the wanted game axis
        rot = {'y': Matrix.Identity(4), 'x': Matrix.Rotation(math.pi / 2, 4, 'Y'), 'z': Matrix.Rotation(math.pi / 2, 4, 'X')}[axis]
        bmesh.ops.transform(bm, matrix=Matrix.Translation(B(*centre)) @ rot, verts=bm.verts)
        self.merge(bm, mat, smooth=True)

    def beam(self, mat, a, b, w, h):
        """a square beam from a to b (game frame), w × h across"""
        a, b = B(*a), B(*b)
        d = b - a
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=(w, d.length, h), verts=bm.verts)
        q = Vector((0, 1, 0)).rotation_difference(d.normalized())
        bmesh.ops.transform(bm, matrix=Matrix.Translation((a + b) / 2) @ q.to_matrix().to_4x4(), verts=bm.verts)
        self.merge(bm, mat)

    def merge(self, bm, mat, smooth=False):
        """append another bmesh's faces with one material"""
        idx = self.slot(mat)
        vmap = {}
        for v in bm.verts:
            vmap[v] = self.bm.verts.new(v.co)
        for f in bm.faces:
            nf = self.bm.faces.new([vmap[v] for v in f.verts])
            nf.material_index = idx
            nf.smooth = smooth
        bm.free()

    def build(self, parent, mats):
        mesh = bpy.data.meshes.new(self.name)
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=1e-5)
        self.bm.normal_update()
        self.bm.to_mesh(mesh)
        self.bm.free()
        for m in self.slots:
            mesh.materials.append(mats[m])
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        obj.parent = parent
        return obj


class Section:
    """
    Half cross-section of the body, from the bottom of the side up to the roof's centre line: [(x, y)], x ≥ 0
    decreasing to 0 at the top. `zone(y, ny)` names the paint at a height (ny: how much the face points up).
    """

    def __init__(self, half, zone):
        self.half = half
        self.zone = zone

    def ring(self):
        """the full section, right bottom (−x) over the roof to left bottom (+x)"""
        left = self.half
        right = [(-x, y) for x, y in self.half]
        return right + list(reversed(left[:-1]))


class Shell:
    """
    The body: `section` swept from z = rear to z = front; each end is closed and rounded (`bevel` m), a cab end
    can lean back above `rake_from` (`rake` m per m of height) and bulge forward in the middle (`bulge` m).
    """

    def __init__(self, section, rear, front):
        self.section = section
        self.rear = rear
        self.front = front
        self.bvh = None

    def build(self, part, ends):
        """ends: {'front'|'rear': dict(bevel, segments, rake, rake_from, bulge)}"""
        bm = bmesh.new()
        ring = self.section.ring()
        n = len(ring)
        rings = {}
        for key, z in (('rear', self.rear), ('front', self.front)):
            rings[key] = [bm.verts.new(B(x, y, z)) for x, y in ring]
        # the sides and the roof
        for i in range(n - 1):
            bm.faces.new([rings['rear'][i], rings['rear'][i + 1], rings['front'][i + 1], rings['front'][i]])
        # the end caps: a ladder of quads across the section (pairs at the same height)
        half = len(self.section.half)
        for key in ('front', 'rear'):
            r = rings[key]
            for i in range(half - 1):
                a, b = r[i], r[n - 1 - i]
                c, d = r[n - 2 - i], r[i + 1]
                vs = [a, b, c, d] if c is not d else [a, b, c]
                if key == 'front':
                    vs.reverse()
                bm.faces.new(vs)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.normal_update()
        # round the ends: bevel the edges between each cap and the sides
        for key, z in (('front', self.front), ('rear', self.rear)):
            opt = ends[key]
            edges = []
            for e in bm.edges:
                if not all(abs(G(v.co)[2] - z) < 1e-6 for v in e.verts) or len(e.link_faces) != 2:
                    continue
                if any(any(abs(G(v.co)[2] - z) > 1e-6 for v in f.verts) for f in e.link_faces):
                    edges.append(e)
            bmesh.ops.bevel(bm, geom=edges, offset=opt['bevel'], segments=opt['segments'], profile=0.5, affect='EDGES',
                            clamp_overlap=True)
        # lean back and bulge the cab ends
        hw = max(x for x, _ in self.section.half)
        for v in bm.verts:
            x, y, z = G(v.co)
            for key, sign, zend in (('front', 1, self.front), ('rear', -1, self.rear)):
                opt = ends[key]
                w = smoothstep(zend - sign * opt['bevel'] * 1.05, zend, z) if sign > 0 else smoothstep(zend + opt['bevel'] * 1.05, zend, z)
                if w <= 0:
                    continue
                dz = 0.0
                if opt.get('rake'):
                    dz -= max(0.0, y - opt['rake_from']) * opt['rake'] * w
                if opt.get('bulge'):
                    dz += opt['bulge'] * max(0.0, 1 - (x / hw) ** 2) * w
                v.co = B(x, y, z + sign * dz)
        bm.normal_update()
        # paint by height and slope
        for f in bm.faces:
            c = f.calc_center_median()
            _, y, _ = G(c)
            ny = f.normal.z
            f.material_index = part.slot(self.section.zone(y, ny))
            f.smooth = True
        self.bvh = BVHTree.FromBMesh(bm)
        # keep a copy for projecting decals, then hand the faces to the part
        idx_mats = list(part.slots)
        vmap = {}
        for v in bm.verts:
            vmap[v] = part.bm.verts.new(v.co)
        for f in bm.faces:
            nf = part.bm.faces.new([vmap[v] for v in f.verts])
            nf.material_index = f.material_index
            nf.smooth = True
        bm.free()
        return idx_mats

    def hit(self, origin, direction):
        """first hit on the shell of a ray (game frame) → (point, normal) in the game frame, or None"""
        loc, nrm, _, _ = self.bvh.ray_cast(B(*origin), B(*direction))
        if loc is None:
            return None
        return Vector(G(loc)), Vector(G(nrm))


def decal(part, shell, mat, outline, along, lift=0.004, grid=(6, 4), from_side=1):
    """
    A plate laid on the shell: `outline` is a rectangle (u0, u1, v0, v1) in the plane across the projection axis
    `along` ('x': u = z, v = y, seen from the side +x·from_side; 'z': u = x, v = y, seen from the end
    +z·from_side), split into a grid so it follows curves, `lift` m off the surface.
    """
    u0, u1, v0, v1 = outline
    nu, nv = grid
    pts = []
    for j in range(nv + 1):
        row = []
        for i in range(nu + 1):
            u = u0 + (u1 - u0) * i / nu
            v = v0 + (v1 - v0) * j / nv
            if along == 'x':
                origin, d = (from_side * 5.0, v, u), (-from_side, 0, 0)
            else:
                origin, d = (u, v, from_side * 30.0), (0, 0, -from_side)
            h = shell.hit(origin, d)
            if h is None:
                row.append(None)
                continue
            p, n = h
            if n.dot(Vector(d)) > 0:
                n = -n
            row.append(tuple(p + n * lift))
        pts.append(row)
    for j in range(nv):
        for i in range(nu):
            q = [pts[j][i], pts[j][i + 1], pts[j + 1][i + 1], pts[j + 1][i]]
            if any(p is None for p in q):
                continue
            # face outward, towards the side or end the decal is laid from (u runs against the view on +x and −z)
            if (along == 'x' and from_side > 0) or (along == 'z' and from_side < 0):
                q.reverse()
            part.face(q, mat, smooth=True)


def _laid(shell, u, v, along, from_side, lift):
    """the point (u, v) of a decal's plane laid on the shell, `lift` m off it (None where the ray misses)"""
    if along == 'x':
        origin, d = (from_side * 5.0, v, u), (-from_side, 0, 0)
    else:
        origin, d = (u, v, from_side * 30.0), (0, 0, -from_side)
    hit = shell.hit(origin, d)
    if hit is None:
        return None
    p, n = hit
    if n.dot(Vector(d)) > 0:
        n = -n
    return tuple(p + n * lift)


def rounded_rect(part, shell, mat, cx, cy, w, h, r, along, from_side=1, lift=0.004, segments=4, rings=4):
    """
    A rounded rectangle decal (lamp housings, masks): centre (cx = z or x, cy = y), size, corner radius; in
    concentric rings so a large one follows the shell's curves.
    """
    r = min(r, w / 2, h / 2)
    corners = [(cx + w / 2 - r, cy + h / 2 - r, 0), (cx - w / 2 + r, cy + h / 2 - r, 90), (cx - w / 2 + r, cy - h / 2 + r, 180), (cx + w / 2 - r, cy - h / 2 + r, 270)]
    outline = []
    for ox, oy, a0 in corners:
        for s in range(segments + 1):
            a = math.radians(a0 + 90 * s / segments)
            outline.append((ox + r * math.cos(a), oy + r * math.sin(a)))
    grid = [[_laid(shell, cx + (u - cx) * k / rings, cy + (v - cy) * k / rings, along, from_side, lift) for u, v in outline] for k in range(1, rings + 1)]
    c = _laid(shell, cx, cy, along, from_side, lift)
    # outward: u runs against the view on +x and −z
    flip = (along == 'x' and from_side > 0) or (along == 'z' and from_side < 0)
    n = len(outline)

    def put(pts):
        if any(p is None for p in pts):
            return
        part.face(list(reversed(pts)) if flip else pts, mat, smooth=True)

    for k in range(n):
        put([c, grid[0][k], grid[0][(k + 1) % n]])
        for j in range(rings - 1):
            put([grid[j][k], grid[j + 1][k], grid[j + 1][(k + 1) % n], grid[j][(k + 1) % n]])


def car_empty(name, z_offset=0.0):
    e = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(e)
    e.location = B(0, 0, z_offset)
    return e


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _tile_noise(h, w, cu, cv, seed=1):
    rng = np.random.default_rng(seed)
    g = rng.random((cv, cu), np.float32)
    u = (np.arange(w) + 0.5) / w * cu
    v = (np.arange(h) + 0.5) / h * cv
    iu, fu = np.floor(u).astype(int) % cu, u % 1.0
    iv, fv = np.floor(v).astype(int) % cv, v % 1.0
    iu1, iv1 = (iu + 1) % cu, (iv + 1) % cv
    fu, fv = fu * fu * (3 - 2 * fu), fv * fv * (3 - 2 * fv)
    a = g[iv][:, iu] * (1 - fu) + g[iv][:, iu1] * fu
    b = g[iv1][:, iu] * (1 - fu) + g[iv1][:, iu1] * fu
    return (a * (1 - fv)[:, None] + b * fv[:, None]).astype(np.float32)


def _make_nrm_image(name, hm, scale=0.004):
    h, w = hm.shape
    gx = (np.roll(hm, -1, axis=1) - np.roll(hm, 1, axis=1)) / (2.0 * scale)
    gy = (np.roll(hm, -1, axis=0) - np.roll(hm, 1, axis=0)) / (2.0 * scale)
    n = np.stack([-gx, -gy, np.ones_like(hm)], axis=-1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    rgba = np.ones((h, w, 4), np.float32)
    rgba[..., :3] = np.clip(n * 0.5 + 0.5, 0.0, 1.0)
    img = bpy.data.images.new(name, w, h, alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(rgba.ravel())
    img.pack()
    return img


def _shared_gear_normals():
    """three compact shared 512px normal maps for railway cast/painted steel, brushed metal & rubber"""
    n = 512
    hm_cast = (_tile_noise(n, n, 96, 96, 11) * 0.55 + _tile_noise(n, n, 240, 240, 12) * 0.30 +
               _tile_noise(n, n, 18, 18, 13) * 0.15) * 0.00055
    hm_brushed = (_tile_noise(n, n, 20, 220, 21) * 0.70 + _tile_noise(n, n, 48, 320, 22) * 0.30) * 0.00024
    hm_rubber = (_tile_noise(n, n, 140, 140, 31) * 0.60 + _tile_noise(n, n, 28, 28, 32) * 0.40) * 0.00075
    return {
        'cast': _make_nrm_image('tr_nrm_cast', hm_cast, 0.0035),
        'brushed': _make_nrm_image('tr_nrm_brushed', hm_brushed, 0.0035),
        'rubber': _make_nrm_image('tr_nrm_rubber', hm_rubber, 0.0035),
    }


def _is_emissive_or_lamp(mat):
    if mat is None:
        return True
    low = mat.name.lower()
    if any(k in low for k in ('led', 'lamp', 'tail', 'sidelamp', 'sign', 'logo', 'number', 'glass', 'lens')):
        return True
    if mat.use_nodes:
        p = mat.node_tree.nodes.get('Principled BSDF')
        if p is not None and p.inputs['Emission Strength'].default_value > 0.01:
            return True
    return False


def _wire_train_ao(mat):
    """multiply vertex colour `Col` into Base Color of a train material (idempotent)"""
    if not mat.use_nodes:
        return
    nt = mat.node_tree
    if any(n.type == 'VERTEX_COLOR' for n in nt.nodes):
        return
    p = nt.nodes.get('Principled BSDF')
    if p is None:
        return
    col = nt.nodes.new('ShaderNodeVertexColor')
    col.layer_name = 'Col'
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1.0
    bc = p.inputs['Base Color']
    if bc.is_linked:
        src = bc.links[0].from_socket
        nt.links.remove(bc.links[0])
        nt.links.new(src, mix.inputs[6])
    else:
        mix.inputs[6].default_value = tuple(bc.default_value)
    nt.links.new(col.outputs['Color'], mix.inputs[7])
    nt.links.new(mix.outputs[2], bc)


def _auto_uv_box(obj, scale=1.8):
    """box-project UVs onto any polygon whose UVs are still all (0, 0), leaving textured body faces untouched"""
    me = obj.data
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    uv = me.uv_layers.active.data
    M = obj.matrix_world
    R = M.to_3x3()
    for poly in me.polygons:
        has_uv = False
        for li in poly.loop_indices:
            u, v = uv[li].uv
            if abs(u) > 1e-6 or abs(v) > 1e-6:
                has_uv = True
                break
        if has_uv:
            continue
        n = (R @ poly.normal).normalized()
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            co = M @ me.vertices[me.loops[li].vertex_index].co
            if ax >= ay and ax >= az:
                uv[li].uv = (co.y * scale, co.z * scale)
            elif ay >= ax and ay >= az:
                uv[li].uv = (co.x * scale, co.z * scale)
            else:
                uv[li].uv = (co.x * scale, co.y * scale)


def _prune_materials(me):
    used = {p.material_index for p in me.polygons}
    if len(used) < len(me.materials):
        remap, kept = {}, []
        for idx, mat in enumerate(me.materials):
            if idx in used:
                remap[idx] = len(kept)
                kept.append(mat)
        new_idx = [remap[p.material_index] for p in me.polygons]
        me.materials.clear()
        for mat in kept:
            me.materials.append(mat)
        me.polygons.foreach_set('material_index', new_idx)


def _hemisphere(n=14):
    out = []
    g = (1 + 5 ** 0.5) / 2
    for i in range(n):
        r = math.sqrt((i + 0.5) / n)
        a = 2 * math.pi * i / g
        out.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(max(0.0, 1 - r * r)))))
    return out


def finalize_train(roots, rays=14):
    """upgrade every train GLB before export:
    1. add shared procedural PBR normal relief to solid industrial gear/bogie/roof/underfloor materials;
    2. split emissive/lamp/sign materials away from AO-baked meshes so lamps & LEDs never receive COLOR_0;
    3. bake fast ray-traced sky-occlusion vertex AO (`Col`) across all 3 cars + ground plane y=0."""
    bpy.context.view_layer.update()
    all_meshes = [o for r in roots for o in r.children_recursive if o.type == 'MESH']
    if not all_meshes:
        return
    nrms = _shared_gear_normals()
    # 1. Enhance solid non-emissive materials with tactile industrial PBR normals + subtle coat where appropriate
    seen_mats = set()
    for o in all_meshes:
        for mat in o.data.materials:
            if mat is None or mat in seen_mats:
                continue
            seen_mats.add(mat)
            if _is_emissive_or_lamp(mat):
                continue
            if mat.use_nodes:
                nt = mat.node_tree
                p = nt.nodes.get('Principled BSDF')
                if p is not None and not p.inputs['Normal'].is_linked and not p.inputs['Base Color'].is_linked:
                    low = mat.name.lower()
                    met = p.inputs['Metallic'].default_value
                    rgh = p.inputs['Roughness'].default_value
                    kind = 'rubber' if ('rubber' in low or 'bellows' in low or 'hood' in low or rgh >= 0.78) else (
                           'brushed' if met >= 0.65 else 'cast')
                    tn = nt.nodes.new('ShaderNodeTexImage')
                    tn.image = nrms[kind]
                    nm = nt.nodes.new('ShaderNodeNormalMap')
                    nm.inputs['Strength'].default_value = 0.35 if kind == 'brushed' else 0.45
                    nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
                    nt.links.new(nm.outputs['Normal'], p.inputs['Normal'])
            _wire_train_ao(mat)

    # 2. Split emissive/lamp/sign faces out of AO meshes so emissives never receive COLOR_0
    for o in list(all_meshes):
        me = o.data
        mats = list(me.materials)
        flags = [_is_emissive_or_lamp(m) for m in mats]
        if not (any(flags) and any(not f for f in flags)):
            _prune_materials(me)
            continue
        em_bm, ao_bm, src = bmesh.new(), bmesh.new(), bmesh.new()
        src.from_mesh(me)
        suv = src.loops.layers.uv.active
        crease = src.verts.layers.float.get('crease_ao')
        if crease is not None:
            shadow = ao_bm.verts.layers.float.new('crease_ao')
        panel = src.faces.layers.float.get('panel_ao')
        if panel is not None:
            finish = ao_bm.faces.layers.float.new('panel_ao')
        paint = src.faces.layers.int.get('panel_rgb')
        if paint is not None:
            tint = ao_bm.faces.layers.int.new('panel_rgb')
        for dst, want_em in ((em_bm, True), (ao_bm, False)):
            duv = dst.loops.layers.uv.new('UVMap')
            vmap = {}
            for f in src.faces:
                fl = flags[f.material_index] if f.material_index < len(flags) else True
                if fl != want_em:
                    continue
                vs = []
                for v in f.verts:
                    if v not in vmap:
                        vmap[v] = dst.verts.new(v.co)
                        if crease is not None and not want_em:
                            vmap[v][shadow] = v[crease]
                    vs.append(vmap[v])
                try:
                    nf = dst.faces.new(vs)
                except ValueError:
                    continue
                nf.material_index = f.material_index
                nf.smooth = f.smooth
                if panel is not None and not want_em:
                    nf[finish] = f[panel]
                if paint is not None and not want_em:
                    nf[tint] = f[paint]
                if suv is not None:
                    for l0, l1 in zip(f.loops, nf.loops):
                        l1[duv].uv = l0[suv].uv
            for e in src.edges:
                if not e.smooth and e.verts[0] in vmap and e.verts[1] in vmap:
                    ne = dst.edges.get((vmap[e.verts[0]], vmap[e.verts[1]]))
                    if ne is not None:
                        ne.smooth = False
        src.free()
        if len(em_bm.faces) == 0 or len(ao_bm.faces) == 0:
            em_bm.free()
            ao_bm.free()
            _prune_materials(me)
            continue
        ao_bm.to_mesh(me)
        ao_bm.free()
        me.update()
        me2 = bpy.data.meshes.new(o.name + '_em')
        em_bm.to_mesh(me2)
        em_bm.free()
        for mat in mats:
            me2.materials.append(mat)
        o2 = bpy.data.objects.new(o.name + '_em', me2)
        bpy.context.scene.collection.objects.link(o2)
        o2.parent = o.parent
        o2.matrix_parent_inverse = o.matrix_parent_inverse.copy()
        o2.matrix_basis = o.matrix_basis.copy()
        _prune_materials(me)
        _prune_materials(me2)
    bpy.context.view_layer.update()

    all_meshes = [o for r in roots for o in r.children_recursive if o.type == 'MESH']
    for o in all_meshes:
        _auto_uv_box(o, scale=1.8)

    # 3. Combined 3-car + rail-plane BVH for authentic bogie, underfloor, gangway & door-recess sky occlusion
    verts, polys = [], []
    for o in all_meshes:
        me = o.data
        M = o.matrix_world
        base = len(verts)
        verts.extend(M @ v.co for v in me.vertices)
        for p in me.polygons:
            polys.append([base + i for i in p.vertices])
    # ground / ballast plane at game y = 0 (Blender z = 0)
    base = len(verts)
    verts.extend(Vector(c) for c in ((-30, -120, 0), (30, -120, 0), (30, 120, 0), (-30, 120, 0)))
    polys.append([base, base + 1, base + 2, base + 3])
    bvh = BVHTree.FromPolygons(verts, polys, all_triangles=False)
    dirs = _hemisphere(rays)

    for o in all_meshes:
        mats_o = [m for m in o.data.materials if m is not None]
        if not mats_o or any(_is_emissive_or_lamp(m) for m in mats_o):
            continue
        is_body = o.name.endswith('_body')
        # body shells get gentle crevice occlusion (floor 0.60 so exterior sides never falsely trip night window glow);
        # bogies / underfloor / roof gear get deep mechanical contrast (floor 0.28)
        far, low, power = (1.6, 0.60, 0.65) if is_body else (2.4, 0.28, 0.85)
        me = o.data
        M = o.matrix_world
        R = M.to_3x3()
        cols = np.ones((len(me.loops), 4), np.float32)
        cache = {}
        normals = me.corner_normals
        for li, loop in enumerate(me.loops):
            nrm = normals[li].vector
            key = (loop.vertex_index, round(nrm.x, 1), round(nrm.y, 1), round(nrm.z, 1))
            c = cache.get(key)
            if c is None:
                n = (R @ nrm).normalized()
                p = M @ me.vertices[loop.vertex_index].co + n * 0.015
                t = n.orthogonal().normalized()
                b = n.cross(t)
                hit = 0.0
                for d in dirs:
                    w_ = t * d.x + b * d.y + n * d.z
                    loc, _, _, dist = bvh.ray_cast(p, w_, far)
                    if loc is not None:
                        hit += 1.0 - 0.55 * dist / far
                c = max(0.0, 1.0 - hit / rays)
                c = cache[key] = low + (1.0 - low) * (c ** power)
            cols[li, :3] = c
        _write_train_ao(me, cols)


def _write_train_ao(me, cols):
    # The sky rays start 15 mm off the face. A 6-9 mm fold's own
    # shadow is lost there. Only explicitly marked vertices carry
    # that extra occlusion. It is folded into Col, no extra GLB map.
    crease = me.attributes.get('crease_ao')
    if crease is not None:
        shade = np.empty(len(me.vertices), np.float32)
        indices = np.empty(len(me.loops), np.int32)
        crease.data.foreach_get('value', shade)
        me.loops.foreach_get('vertex_index', indices)
        cols[:, :3] *= 1-shade[indices, None]
    # The two sides of a finish boundary can share all their vertices.
    # Apply the panel finish to face corners before exporting Col.
    panel = me.attributes.get('panel_ao')
    if panel is not None:
        shade = np.empty(len(me.polygons), np.float32)
        counts = np.empty(len(me.polygons), np.int32)
        panel.data.foreach_get('value', shade)
        me.polygons.foreach_get('loop_total', counts)
        cols[:, :3] *= 1-np.repeat(shade, counts)[:, None]
    # Small painted fittings share the surrounding material. Three
    # linear factors, 8 bits each. Zero leaves the face untouched.
    paint = me.attributes.get('panel_rgb')
    if paint is not None:
        rgb = np.empty(len(me.polygons), np.int32)
        counts = np.empty(len(me.polygons), np.int32)
        paint.data.foreach_get('value', rgb)
        me.polygons.foreach_get('loop_total', counts)
        rgb[rgb == 0] = 0xffffff
        factor = ((rgb[:, None] >> [16, 8, 0]) & 255).astype(np.float32) / 255
        cols[:, :3] *= np.repeat(factor, counts, axis=0)
    attr = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    attr.data.foreach_set('color', cols.ravel())
    me.color_attributes.active_color = attr
    me.color_attributes.render_color_index = me.color_attributes.find('Col')
    me.update()


def export_glb(path, roots):
    """finalize (PBR normals + sky-occlusion AO) and export the cars (empties car0..car2) to a GLB, +Y up"""
    finalize_train(roots)
    bpy.ops.object.select_all(action='DESELECT')
    for r in roots:
        r.select_set(True)
        for c in r.children_recursive:
            c.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
                              export_materials='EXPORT', export_extras=False, export_cameras=False, export_lights=False)


def stage_render(path, cars, camera='front34', size=(1280, 720), samples=48):
    """a quick look: sky, ground, sun, a camera on the leading car"""
    scene = bpy.context.scene
    world = bpy.data.worlds.new('sky') if not scene.world else scene.world
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes.get('Background') or nt.nodes.new('ShaderNodeBackground')
    sky = nt.nodes.new('ShaderNodeTexSky')
    try:
        sky.sky_type = 'MULTIPLE_SCATTERING'
    except TypeError:
        pass
    sky.sun_elevation = math.radians(35)
    sky.sun_rotation = math.radians(150)
    nt.links.new(sky.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 0.09
    out = nt.nodes.get('World Output') or nt.nodes.new('ShaderNodeOutputWorld')
    nt.links.new(bg.outputs['Background'], out.inputs['Surface'])
    # ground
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=120)
    me = bpy.data.meshes.new('ground')
    bm.to_mesh(me)
    g = bpy.data.objects.new('ground', me)
    scene.collection.objects.link(g)
    gm = bpy.data.materials.new('ground')
    gm.use_nodes = True
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = srgb('#7d7b76')
    gm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.9
    me.materials.append(gm)
    # sun
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 1.5
    sun.data.angle = math.radians(2)
    sun.rotation_euler = (math.radians(50), 0, math.radians(-35))
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    views = {
        # game frame: eye, target, lens
        'front34': ((6.5, 2.4, 17.5), (0, 1.9, 5.0), 40),
        'side': ((24.0, 2.2, -9.0), (0, 1.9, -9.0), 28),
        'front': ((0.0, 2.1, 21.0), (0, 1.9, 8.0), 50),
        'rear34': ((-6.0, 3.2, -52.0), (0, 1.8, -36.0), 40),
        'roof': ((7.5, 9.0, 10.0), (0, 2.5, -2.0), 32),
        'under': ((4.5, 0.6, 12.0), (0, 0.6, 5.0), 30),
    }
    eye, target, lens = views[camera]
    cam.location = B(*eye)
    d = B(*target) - B(*eye)
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = lens
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.device = 'CPU'
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.exposure = 0.0
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)

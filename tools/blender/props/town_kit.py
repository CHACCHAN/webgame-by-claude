"""
Kirifuri's lakeside buildings, in the game's frame (metres, +Y up, +Z towards the front).

The hotel repeats 66 lake-facing bays. Bake each distinct module once at the right height with
copies above, below and either side for occlusion. Assemble the building from the baked modules,
sharing their UVs. A few variants give each bay different weathering.

The lower left square of each map holds the bake. In the strips above and to the right,
town_strip.py paints individual rooms and signs. Each room has one cell, with a gutter, shared by
the panes looking into it. The base map shows the curtains and glass in daylight. Emissive RGB
holds the colour at night. Its alpha byte is 8 for a permanent light, or 16..255 for a room
that lights below the chosen threshold. The buildings are opaque.

The hotel uses one material. Keep its main node and exactly one of sign_0 or sign_1 before
merging meshes. The second set includes the lake-side drive as well as the signs.
"""
import json
import math
import os
import random
import shutil
import subprocess

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

import prop_kit as K
import prop_bake as PB

HERE = os.path.dirname(os.path.abspath(__file__))
CELL = 16           # a room's cell in the strip: px of the smallest map
GAP = 2            # px of the smallest map left empty between the baked atlas and the strips (no bleeding either way)
# WebP discards the RGB of fully transparent pixels. Keep permanent lights below every
# room ID, with a non-zero alpha. The runtime reads this as data, never as opacity.
ALWAYS = 8
G2B = K.G2B
B2G = G2B.inverted()


def _painter():
    """Prefer isolated system Python. Some Blender hosts have Pillow and NumPy in the user site only."""
    candidates = ('/usr/bin/python3', shutil.which('python3'))
    for flags in (('-I', '-B'), ('-E', '-P', '-B')):
        for exe in dict.fromkeys(candidates):
            if not exe or not os.path.isfile(exe):
                continue
            cmd = [exe, *flags]
            try:
                if subprocess.run([*cmd, '-c', 'import numpy, PIL.Image'], capture_output=True).returncode == 0:
                    return cmd
            except OSError:
                continue
    raise SystemExit('Town textures need a host python3 with Pillow and NumPy.')


def gmat(x=0.0, y=0.0, z=0.0, yaw=0.0, sx=1.0):
    """a placement in the game's frame: turned `yaw` about +Y, then moved to (x, y, z); sx = -1 mirrors across x"""
    return Matrix.Translation((x, y, z)) @ Matrix.Rotation(yaw, 4, 'Y') @ Matrix.Diagonal((sx, 1.0, 1.0, 1.0))


# ---------------------------------------------------------------------------------------------------- open geometry
# faces as quads with outward winding (prop_kit's M.quad: the winding gives the normal), game frame

def face_pz(m, mat, x0, x1, y0, y1, z):
    m.quad(mat, [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)])


def face_nz(m, mat, x0, x1, y0, y1, z):
    m.quad(mat, [(x1, y0, z), (x0, y0, z), (x0, y1, z), (x1, y1, z)])


def face_px(m, mat, x, y0, y1, z0, z1):
    m.quad(mat, [(x, y0, z1), (x, y0, z0), (x, y1, z0), (x, y1, z1)])


def face_nx(m, mat, x, y0, y1, z0, z1):
    m.quad(mat, [(x, y0, z0), (x, y0, z1), (x, y1, z1), (x, y1, z0)])


def face_py(m, mat, x0, x1, y, z0, z1):
    m.quad(mat, [(x0, y, z1), (x1, y, z1), (x1, y, z0), (x0, y, z0)])


def face_ny(m, mat, x0, x1, y, z0, z1):
    m.quad(mat, [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)])


def cuboid(m, mat, x0, x1, y0, y1, z0, z1, faces='fblrtd'):
    """a box as open faces: f(ront +z) b(ack -z) l(eft -x) r(ight +x) t(op) d(own); leave out what nothing sees"""
    if 'f' in faces:
        face_pz(m, mat, x0, x1, y0, y1, z1)
    if 'b' in faces:
        face_nz(m, mat, x0, x1, y0, y1, z0)
    if 'r' in faces:
        face_px(m, mat, x1, y0, y1, z0, z1)
    if 'l' in faces:
        face_nx(m, mat, x0, y0, y1, z0, z1)
    if 't' in faces:
        face_py(m, mat, x0, x1, y1, z0, z1)
    if 'd' in faces:
        face_ny(m, mat, x0, x1, y0, z0, z1)


def opening(m, mat, x0, x1, y0, y1, hole, depth, z=0.0, reveal=None):
    """a +Z wall panel x0..x1 × y0..y1 at z around a hole (hx0, hx1, hy0, hy1), and the hole's reveals `depth` deep"""
    hx0, hx1, hy0, hy1 = hole
    reveal = reveal or mat
    if hx0 > x0:
        face_pz(m, mat, x0, hx0, y0, y1, z)
    if x1 > hx1:
        face_pz(m, mat, hx1, x1, y0, y1, z)
    if hy0 > y0:
        face_pz(m, mat, hx0, hx1, y0, hy0, z)
    if y1 > hy1:
        face_pz(m, mat, hx0, hx1, hy1, y1, z)
    zb = z - depth
    face_px(m, reveal, hx0, hy0, hy1, zb, z)
    face_nx(m, reveal, hx1, hy0, hy1, zb, z)
    face_py(m, reveal, hx0, hx1, hy0, zb, z)
    face_ny(m, reveal, hx0, hx1, hy1, zb, z)


def ring(m, mat, x0, x1, y0, y1, t, z0, z1, outer=False):
    """a rectangular frame (outer x0..x1 × y0..y1, `t` wide) from z0 to z1: its front, its inner faces (and its outer ones)"""
    ix0, ix1, iy0, iy1 = x0 + t, x1 - t, y0 + t, y1 - t
    face_pz(m, mat, x0, ix0, y0, y1, z1)
    face_pz(m, mat, ix1, x1, y0, y1, z1)
    face_pz(m, mat, ix0, ix1, y0, iy0, z1)
    face_pz(m, mat, ix0, ix1, iy1, y1, z1)
    face_px(m, mat, ix0, iy0, iy1, z0, z1)
    face_nx(m, mat, ix1, iy0, iy1, z0, z1)
    face_py(m, mat, ix0, ix1, iy0, z0, z1)
    face_ny(m, mat, ix0, ix1, iy1, z0, z1)
    if outer:
        face_nx(m, mat, x0, y0, y1, z0, z1)
        face_px(m, mat, x1, y0, y1, z0, z1)
        face_py(m, mat, x0, x1, y1, z0, z1)
        face_ny(m, mat, x0, x1, y0, z0, z1)


def bar(m, mat, x0, x1, y0, y1, z0, z1):
    """a bar standing out of a +Z surface: front, top, bottom and ends (no back)"""
    cuboid(m, mat, x0, x1, y0, y1, z0, z1, 'flrtd')


# ---------------------------------------------------------------------------------------------------- the kit

class Kit:
    def __init__(self, name, seed=1):
        self.name = name
        self.rnd = random.Random(seed)
        self.mods = {}        # key → dict(m, y, tile, panes, obj)
        self.places = []      # (key, game matrix, rooms {slot: room}, node)
        self.rooms = []       # every room, in order of creation
        self.signs = []       # dict(pts, w, h, node, image, lit, rough)

    # -- rooms
    def room(self, style, kind='room', light=None):
        """
        A room behind one or more panes. Style describes the interior and determines the default light colour.
        Permanent lights keep their own alpha byte when the room threshold changes.
        """
        r = dict(style=style, kind=kind, seed=self.rnd.randrange(1 << 30), light=light, id=ALWAYS)
        if kind == 'room':
            r['id'] = self.rnd.randrange(16, 256)
        self.rooms.append(r)
        return r

    # -- modules
    def module(self, key, y=0.0, tile=None):
        """
        a new module: an M built in its own frame; `y` its height in the bake yard (what it has on the building);
        tile (dx, dy): it repeats every dx along x and every dy up (neighbour copies shade its edges in the bake)
        """
        m = K.M(f'{self.name}__{key}')
        self.mods[key] = dict(m=m, y=y, tile=tile, panes=[], obj=None)
        return m

    def pane(self, key, pts, slot='a', style='hotel', kind='room', sub=(0.0, 1.0, 0.0, 1.0), light=None):
        """
        glass in module `key`: corners (game frame, the module's own) bottom-left, bottom-right, top-right, top-left
        as seen from outside; `slot` names the room behind it (panes of one slot share the room); sub = the part of the
        room's window (u0, u1, v0, v1) this pane shows (a curtain runs on across a sash's two panes)
        """
        xf = self.mods[key]['m'].stack[-1]          # (inside `with m.at(...)`: the panes go with the geometry)
        self.mods[key]['panes'].append(dict(pts=[tuple(xf @ Vector(p)) for p in pts], slot=slot, style=style, kind=kind, sub=sub,
                                            light=light))

    def place(self, key, mat, rooms=None, node=0):
        """
        a copy of module `key` at `mat` (game frame); rooms: {slot: room} for the panes (a slot not given gets a room
        of its own, of the style and kind its panes were given)
        """
        # Give bulbs and downlights a dedicated strip cell. Tiny lit patches baked with a
        # dilation margin would otherwise cast specks of light on unrelated UV islands.
        md = self.mods[key]
        if 'lamps' not in md:
            md['lamps'] = True
            m = md['m']
            bulbs = [f for f in m.bm.faces if m.slots[f.material_index].name == 'lamp']
            for f in bulbs:
                assert len(f.verts) == 4
                self.pane(key, [tuple(v.co) for v in f.verts], slot='bulb', style='bulb', kind='always')
            if bulbs:
                bmesh.ops.delete(m.bm, geom=bulbs, context='FACES')
        rooms = dict(rooms or {})
        for p in self.mods[key]['panes']:
            if p['slot'] not in rooms:
                if p['style'] == 'bulb':
                    rooms[p['slot']] = dict(style='bulb', kind='always', seed=0, light='warm_white', id=ALWAYS)
                    self.rooms.append(rooms[p['slot']])
                else:
                    rooms[p['slot']] = self.room(p['style'], p['kind'], p['light'])
        self.places.append((key, mat, rooms, node))
        return rooms

    def sign(self, pts, w, h, image, node=0, lit=False, rough=0.5, ppm=None, at=None):
        """
        a painted face (bottom-left, bottom-right, top-right, top-left as seen from the front; the building's frame, or a
        module's frame placed by the matrix `at`), w × h metres, showing `image` (a file of paint_town.py); node: the sign
        set (0 = the body, k ≥ 1 = node sign_<k-1>); ppm: its px per metre in the base colour map (default: build()'s
        sign_ppm). Signs of the same picture and size share their texels.
        """
        if at is not None:
            pts = [at @ Vector(p) for p in pts]
        self.signs.append(dict(pts=[tuple(p) for p in pts], w=w, h=h, node=node, image=image, lit=lit, rough=rough, ppm=ppm))

    def node_name(self, node):
        return self.name if node == 0 else f'sign_{node - 1}'

    # -- the strips
    def _layout(self, grid, size, sign_ppm):
        """
        cells for the rooms (top strip) and rectangles for the signs (what is left of the top strip, then the right
        strip), in px of the smallest map (y down from the image's top); returns the strips' width and the layout
        """
        used = {id(r) for _, _, rooms, _ in self.places for r in rooms.values()}
        per_row = grid // CELL
        rows = math.ceil(len(used) / per_row)
        cells = {id(r): (i % per_row * CELL, i // per_row * CELL)
                 for i, r in enumerate(r for r in self.rooms if id(r) in used)}

        # Both sides of a sign can use one rectangle. Keep the first occurrence for equal areas.
        keys = [(s['image'], s['w'], s['h'], s['ppm'] or sign_ppm) for s in self.signs]
        order = sorted(dict.fromkeys(keys), key=lambda key: -key[1] * key[2])
        for width in range(max(CELL, rows * CELL), grid // 2):
            # Fit the signs under the rooms, then rotated clockwise down the right strip.
            shelves = [dict(x=0, y=rows * CELL, w=grid, h=width - rows * CELL, turn=False, dx=0, dy=0, row=0),
                       dict(x=grid - width, y=width, w=width, h=grid - width, turn=True, dx=0, dy=0, row=0)]
            rects = {}
            for key in order:
                _, w, h, ppm = key
                pw = max(4, round(w * ppm * grid / size)) + 2
                ph = max(4, round(h * ppm * grid / size)) + 2
                for shelf in shelves:
                    a, b = (ph, pw) if shelf['turn'] else (pw, ph)
                    if a > shelf['w'] or b > shelf['h']:
                        continue
                    if shelf['dx'] + a > shelf['w']:
                        shelf['dy'] += shelf['row']
                        shelf['dx'], shelf['row'] = 0, 0
                    if shelf['dy'] + b > shelf['h']:
                        continue
                    rects[key] = (shelf['x'] + shelf['dx'], shelf['y'] + shelf['dy'], a, b, shelf['turn'])
                    shelf['dx'] += a
                    shelf['row'] = max(shelf['row'], b)
                    break
                if key not in rects:
                    break
            if len(rects) == len(order):
                return width, cells, [rects[key] for key in keys]
        raise SystemExit(f'{self.name}: the rooms and signs do not fit the strips')

    # -- bake, assemble, paint, export
    def build(self, out, size=1024, orm_size=512, normal_size=512, emit_size=512, sign_ppm=48, near=0.12, wide=1.2, edge=0.02,
              max_len=6.0, margin=0.003, sharp=30.0):
        """
        everything after the modules and placements are given: bake the modules into the atlas, put the building
        together, paint the strips (panes, signs) and give back the objects to export. sign_ppm: the signs' px per metre
        in the base colour map.
        """
        py = _painter()
        out = os.path.abspath(out)
        grid = emit_size
        if any(n % grid for n in (size, orm_size, normal_size)):
            raise ValueError('The town maps must be integral multiples of the emissive map.')
        R, cells, rects = self._layout(grid, size, sign_ppm)
        fit = 1.0 - (R + GAP) / grid
        # 1. the yard: each module built, stood at a place of its own; its neighbours as plain occluders
        objs, occluders = [], []
        x, z, row_d = 0.0, 0.0, 0.0
        for md in self.mods.values():
            m = md['m']
            bm = m.bm
            xs = [v.co.x for v in bm.verts] or [0.0]
            zs = [v.co.z for v in bm.verts] or [0.0]
            w = max(xs) - min(xs)
            d = max(zs) - min(zs)
            if x + w > 160.0:
                x, z, row_d = 0.0, z + row_d + 14.0, 0.0
            px, pz = x - min(xs), z - min(zs)
            x += w + 8.0 + (2 * md['tile'][0] if md['tile'] else 0.0)
            row_d = max(row_d, d)
            raw = bm.copy()  # the occluder, before build() frees the bmesh
            ob = m.build(sharp=sharp)
            ob.location = K.B(px, md['y'], pz)
            md['obj'] = ob
            objs.append(ob)
            if md['tile']:
                dx, dy = md['tile']
                for ox, oy in ((dx, 0), (-dx, 0), (0, dy), (0, -dy)):
                    if not (ox or oy) or (oy and md['y'] + oy < -0.01):
                        continue
                    me = bpy.data.meshes.new('occ')
                    raw.to_mesh(me)
                    me.transform(G2B)
                    oc = bpy.data.objects.new('occ', me)
                    bpy.context.scene.collection.objects.link(oc)
                    oc.location = K.B(px + ox, md['y'] + oy, pz)
                    occluders.append(oc)
            raw.free()
        print(f'TOWN {self.name}: {len(objs)} modules, {len(self.places)} placed, '
              f'{len(cells)} cells, {len(self.signs)} sign faces, strips {R} px of {grid}')
        # Bake the square at its final pixel density. town_strip pads it on the top and right
        # without resampling. Scale the modules' UVs once, before adding the panes and signs.
        mat = PB.finish(objs, out, self.name, size=round(size * fit), orm_size=round(orm_size * fit),
                        normal_size=round(normal_size * fit), near=near, wide=wide, edge=edge, max_len=max_len, margin=margin)
        for ob in objs:
            uv = ob.data.uv_layers['atlas'].data
            co = np.empty(len(uv) * 2, dtype=np.float32)
            uv.foreach_get('uv', co)
            uv.foreach_set('uv', co * fit)
        for oc in occluders:
            bpy.data.objects.remove(oc)
        # 2. the building: copies of the modules, the panes, the signs
        bms = {}

        def bm_for(node):
            if node not in bms:
                b = bmesh.new()
                b.loops.layers.uv.new('atlas')
                bms[node] = b
            return bms[node]

        for key, gm, rooms, node in self.places:
            md = self.mods[key]
            b = bm_for(node)
            n0 = len(b.verts)
            f0 = len(b.faces)
            b.from_mesh(md['obj'].data)
            b.verts.ensure_lookup_table()
            b.faces.ensure_lookup_table()
            mb = G2B @ gm @ B2G
            bmesh.ops.transform(b, matrix=mb, verts=b.verts[n0:])
            if gm.to_3x3().determinant() < 0:
                bmesh.ops.reverse_faces(b, faces=b.faces[f0:], flip_multires=False)
            for p in md['panes']:
                self._quad(b, [gm @ Vector(c) for c in p['pts']], _cell_uv(cells[id(rooms[p['slot']])], p['sub'], grid))
        for i, s in enumerate(self.signs):
            b = bm_for(s['node'])
            x0, y0, w, h, turn = rects[i]
            self._quad(b, [Vector(c) for c in s['pts']], _rect_uv(x0 + 1, y0 + 1, w - 2, h - 2, turn, grid))
        objects = []
        for node in sorted(bms):
            b = bms[node]
            me = bpy.data.meshes.new(self.node_name(node))
            b.to_mesh(me)
            b.free()
            me.materials.append(mat)
            ob = bpy.data.objects.new(self.node_name(node), me)
            bpy.context.scene.collection.objects.link(ob)
            ob['tris'] = sum(len(p.vertices) - 2 for p in me.polygons)
            objects.append(ob)
        for o in objs:
            bpy.data.objects.remove(o)
        # 3. the strips, painted into every map (host python + PIL)
        tex = os.path.join(out, 'tex')
        layout = dict(grid=grid, R=R, gap=GAP, cell=CELL, always=ALWAYS,
                      rooms=[dict(r, x=cells[id(r)][0], y=cells[id(r)][1]) for r in self.rooms if id(r) in cells],
                      signs=[dict(image=s['image'], lit=s['lit'], rough=s['rough'], rect=rects[i]) for i, s in enumerate(self.signs)])
        lay = os.path.join(tex, f'{self.name}_layout.json')
        with open(lay, 'w') as f:
            json.dump(layout, f)
        images = sorted({s['image'] for s in self.signs})
        if images:
            subprocess.run([*py, os.path.join(HERE, 'paint_town.py'), tex, *images], check=True)
        subprocess.run([*py, os.path.join(HERE, 'town_strip.py'), tex, self.name, lay], check=True)
        _attach_emit(mat, os.path.join(tex, f'{self.name}_emit.png'))
        for node in mat.node_tree.nodes:
            if node.type == 'TEX_IMAGE' and node.image:
                node.image.reload()
        tris = sum(o['tris'] for o in objects)
        print(f'TRIS {self.name}: {tris} ({", ".join(f"{o.name} {o["tris"]}" for o in objects)})')
        return objects

    @staticmethod
    def _quad(b, pts, uvs):
        layer = b.loops.layers.uv['atlas']
        vs = [b.verts.new(G2B @ p) for p in pts]
        f = b.faces.new(vs)
        f.smooth = False
        f.material_index = 0
        for lp, uv in zip(f.loops, uvs):
            lp[layer].uv = uv


def _cell_uv(cell, sub, grid):
    """a pane's corners in its room's cell: the cell's middle (CELL - 2 px), the pane's share `sub` of it"""
    x0, y0 = cell
    a, b = x0 + 1, x0 + CELL - 1          # px, y down from the top
    t, d = y0 + 1, y0 + CELL - 1
    u0, u1, v0, v1 = sub
    xa, xb = a + (b - a) * u0, a + (b - a) * u1
    yb, yt = d - (d - t) * v0, d - (d - t) * v1   # (v up)
    return [(xa / grid, 1 - yb / grid), (xb / grid, 1 - yb / grid), (xb / grid, 1 - yt / grid), (xa / grid, 1 - yt / grid)]


def _rect_uv(x0, y0, w, h, turn, grid):
    """a sign's corners (bottom-left, bottom-right, top-right, top-left of the sign) in its rectangle (px, y down)"""
    if not turn:
        pts = [(x0, y0 + h), (x0 + w, y0 + h), (x0 + w, y0), (x0, y0)]
    else:   # turned a quarter: the sign's bottom runs down the rectangle's left side
        pts = [(x0, y0), (x0, y0 + h), (x0 + w, y0 + h), (x0 + w, y0)]
    return [(x / grid, 1 - y / grid) for x, y in pts]


def _attach_emit(mat, path):
    """the material's emission from the painted emissive map (prop_bake made one only if a module glows)"""
    nt = mat.node_tree
    p = nt.nodes.get('Principled BSDF')
    if p.inputs['Emission Color'].is_linked:
        return
    n = nt.nodes.new('ShaderNodeTexImage')
    n.image = K.load_image(path, srgb_colour=True)
    n.image.name = f'{mat.name}_emit'
    nt.links.new(n.outputs['Color'], p.inputs['Emission Color'])
    p.inputs['Emission Strength'].default_value = 1.0


# ---------------------------------------------------------------------------------------------------- surfaces

def _rows(h, w, joint='#2a2622', amount=0.5, relief=0.6, shade=0.0, offset=True):
    """joints every `h` m up and every `w` m along the wall (alternate rows shifted): tiles, blocks, siding"""
    def fn(g, ch):
        x, y, z = g.xyz(g.pos())
        rowf = g.math('DIVIDE', z, h)
        ri = g.math('FLOOR', rowf)
        r = g.math('FRACT', rowf)
        along = g.add(x, y)
        cf = g.math('DIVIDE', along, w)
        if offset:
            cf = g.add(cf, g.mul(g.math('MODULO', ri, 2.0), 0.5))
        c = g.math('FRACT', cf)
        jt = g.math('MAXIMUM', g.step(r, 0.08, 0.0), g.step(c, 0.03, 0.0))
        if shade:
            n = g.new('ShaderNodeTexWhiteNoise', noise_dimensions='1D')
            g.put(n.inputs['W'], g.add(g.mul(ri, 31.7), g.math('FLOOR', cf)))
            ch['base'] = g.mix(ch['base'], g.rgb((0, 0, 0)), g.mul(n.outputs['Value'], shade))
        ch['base'] = g.mix(ch['base'], g.rgb(joint), g.mul(jt, amount))
        ch['height'] = g.add(ch['height'], g.mul(jt, -relief))
    return fn


def _seams(spacing, amount=0.35, relief=0.9, light='#ffffff'):
    """standing seams (瓦棒) or ribs running down a slope or a wall: a lit ridge every `spacing` m along"""
    def fn(g, ch):
        x, y, z = g.xyz(g.pos())
        c = g.math('FRACT', g.math('DIVIDE', g.add(x, y), spacing))
        rib = g.step(g.math('ABSOLUTE', g.math('SUBTRACT', c, 0.5)), 0.08, 0.02)
        ch['base'] = g.mix(ch['base'], g.rgb(light), g.mul(rib, amount * 0.35))
        ch['height'] = g.add(ch['height'], g.mul(rib, relief))
    return fn


def _kawara(row=0.235, col=0.265):
    """桟瓦: courses up the roof (by height), every tile's wave across, every tile a shade of its own"""
    def fn(g, ch):
        x, y, z = g.xyz(g.pos())
        rowf = g.math('DIVIDE', z, row * 0.42)            # (row × sin of a 4-in-10 roof's pitch)
        ri = g.math('FLOOR', rowf)
        r = g.math('FRACT', rowf)
        # Tile waves run down each slope from the ridge. x + y would print a plaid on all four faces.
        nx = g.xyz(g.normal())[0]
        along = g.lerp(x, y, g.step(g.math('ABSOLUTE', nx), 0.08, 0.27))
        cf = g.math('DIVIDE', along, col)
        ci = g.math('FLOOR', cf)
        c = g.math('FRACT', cf)
        n = g.new('ShaderNodeTexWhiteNoise', noise_dimensions='1D')
        g.put(n.inputs['W'], g.add(g.mul(ri, 37.17), ci))
        wave = g.math('SINE', g.mul(c, 6.2832))
        ch['base'] = g.mix(ch['base'], g.rgb((0, 0, 0)), g.mul(n.outputs['Value'], 0.12))
        # the S-curve of each tile: a lit crest and a dark trough running down the slope
        ch['base'] = g.mix(ch['base'], g.rgb((1, 1, 1)), g.mul(g.sat(wave), 0.047))
        ch['base'] = g.mix(ch['base'], g.rgb((0, 0, 0)), g.mul(g.sat(g.mul(wave, -1.0)), 0.3))
        lap = g.step(r, 0.2, 0.0)
        ch['base'] = g.mix(ch['base'], g.rgb('#111213'), g.mul(lap, 0.59))
        ch['height'] = g.add(ch['height'], g.add(g.mul(g.math('SUBTRACT', 1.0, r), 0.9), g.mul(wave, 0.5)))
    return fn


def _slats(spacing, gap=0.42):
    """an aluminium balcony's front of upright bars: the dark of the balcony seen between them"""
    def fn(g, ch):
        x, y, z = g.xyz(g.pos())
        c = g.math('FRACT', g.math('DIVIDE', g.add(x, y), spacing))
        dark = g.step(c, gap, gap - 0.08)
        ch['base'] = g.mix(ch['base'], g.rgb('#1b1c1d'), g.mul(dark, 0.92))
        ch['rough'] = g.lerp(ch['rough'], 0.9, dark)
        ch['metal'] = g.lerp(ch['metal'], 0.0, dark)
        ch['height'] = g.add(ch['height'], g.mul(dark, -1.0))
    return fn


def _louvre(h=0.05):
    def fn(g, ch):
        z = g.xyz(g.pos())[2]
        r = g.math('FRACT', g.math('DIVIDE', z, h))
        ch['base'] = g.mix(ch['base'], g.rgb((0, 0, 0)), g.mul(g.step(r, 0.45, 0.0), 0.55))
        ch['height'] = g.add(ch['height'], g.mul(r, 0.8))
    return fn


def _grille(r0=0.20):
    """an outdoor unit's fan behind its grille: a dark disc with rings, on the unit's front (local x 0.08..0.48)"""
    def fn(g, ch):
        x, y, z = g.xyz(g.pos())
        rings = g.math('FRACT', g.math('DIVIDE', g.add(x, z), 0.02))
        ch['base'] = g.mix(ch['base'], g.rgb('#1a1c1e'), g.mul(g.step(rings, 0.5, 0.2), 0.25))
    return fn


def surfaces(**colours):
    """the town's materials (procedural, baked): real building materials in their real colours"""
    c = dict(wall='#cbbfa9', trim='#e2ded4', plinth='#5b5650', alu='#9a9d9f', bronze='#4b4037', roof='#55595c',
             dark='#24211f', render='#c8c1b2')
    c.update(colours)
    S = dict(
        # cement render / painted concrete (the walls' colour), the trims' paint, a granite or stone plinth
        wall=PB.surface('wall', c['wall'], roughness=0.9, vary=0.07, mottle=0.25, mottle_scale=1.4, grain=0.35, grain_scale=60,
                        dirt=0.6, streak=0.75, streak_scale=4.0, foot=0.6, foot_h=0.5, foot_colour='#5e574a', moss=0.12),
        render=PB.surface('render', c['render'], roughness=0.92, vary=0.08, mottle=0.3, mottle_scale=1.2, grain=0.45, grain_scale=50,
                          dirt=0.6, streak=0.7, streak_scale=3.5, foot=0.7, foot_h=0.6, foot_colour='#5e574a', moss=0.15),
        trim=PB.surface('trim', c['trim'], roughness=0.8, vary=0.05, mottle=0.2, mottle_scale=2.0, grain=0.25, grain_scale=60, dirt=0.65,
                        streak=0.85, streak_scale=5.0, foot=0.4, foot_h=0.4),
        plinth=PB.surface('plinth', c['plinth'], roughness=0.55, vary=0.1, mottle=0.5, mottle_scale=5, mottle_colour='#3e3a36', grain=0.3,
                          grain_scale=90, dirt=0.5, foot=0.8, foot_h=0.3, foot_colour='#3f3a31', moss=0.2),
        concrete=PB.surface('concrete', '#9b9890', roughness=0.9, vary=0.12, mottle=0.4, mottle_scale=3, grain=0.6, grain_scale=70,
                            dirt=0.6, streak=0.6, foot=0.6, foot_h=0.3, moss=0.3),
        # aluminium sash (silver, or the bronze anodising of the 1980s), painted steel
        alu=PB.surface('alu', c['alu'], metallic=0.75, roughness=0.42, vary=0.04, dirt=0.45, streak=0.3, dust=0.25),
        bronze=PB.surface('bronze', c['bronze'], metallic=0.6, roughness=0.45, vary=0.05, dirt=0.4, streak=0.3, dust=0.25),
        steel=PB.surface('steel', '#7c8184', metallic=0.55, roughness=0.55, vary=0.08, dirt=0.5, streak=0.4, rust=0.25, wear=0.2),
        steel_dark=PB.surface('steel_dark', '#34383b', metallic=0.4, roughness=0.6, vary=0.08, dirt=0.5, streak=0.4, rust=0.3, wear=0.25,
                              wear_colour='#6a5a48'),
        dark=PB.surface('dark', c['dark'], roughness=0.6, vary=0.06, dirt=0.4),
        # roofs: いぶし瓦 (smoked clay tiles), a flat roof's waterproofing
        kawara=PB.surface('kawara', c['roof'], roughness=0.55, metallic=0.15, vary=0.1, mottle=0.35, mottle_scale=1.3,
                          mottle_colour='#3b3e41', dirt=0.45, streak=0.25, moss=0.35, dust=0.15, custom=_kawara()),
        membrane=PB.surface('membrane', '#7d7f7a', roughness=0.85, vary=0.12, mottle=0.45, mottle_scale=0.6, mottle_colour='#5d605a',
                            dirt=0.7, dust=0.45, moss=0.2),
        # white goods on the walls: outdoor units, water heaters, meter boxes
        white=PB.surface('white', '#d9d8d2', roughness=0.45, vary=0.04, dirt=0.55, streak=0.45, dust=0.35, rust=0.08),
        grille=PB.surface('grille', '#cfcec8', roughness=0.5, vary=0.03, dirt=0.5, dust=0.3, custom=_grille()),
        louvre=PB.surface('louvre', '#8d918f', roughness=0.6, metallic=0.3, dirt=0.6, custom=_louvre()),
        pit=PB.surface('pit', '#0b0c0d', roughness=0.9, dirt=0.0, vary=0.0),
        rubber=PB.surface('rubber', '#151617', roughness=0.85, dirt=0.3),
    )
    return S


# ---------------------------------------------------------------------------------------------------- parts

def sash(kit, key, m, mat, x0, x1, y0, y1, z, n=2, t=0.045, depth=0.06, slot='a', style='hotel', kind='room', light=None,
         transom=None, sill=None, glass_in=0.03, lean=False):
    """
    an aluminium window in a hole x0..x1 × y0..y1 whose glass lies at z - glass_in: the frame, n - 1 meeting stiles, a
    transom bar at height `transom` (its light above is the same room), the panes (registered for the room `slot`);
    lean: the stiles, the transom and the sill as their front faces only (a façade of many: seen from afar)
    """
    bars = 'f' if lean else 'flrtd'
    ring(m, mat, x0, x1, y0, y1, t, z - depth, z)
    gz = z - glass_in
    ix0, ix1, iy0, iy1 = x0 + t, x1 - t, y0 + t, y1 - t
    for k in range(1, n):
        xm = ix0 + (ix1 - ix0) * k / n
        cuboid(m, mat, xm - t * 0.6, xm + t * 0.6, iy0, iy1, gz - 0.01, z - 0.005, bars)
    ty = None
    if transom is not None:
        ty = iy0 + transom
        cuboid(m, mat, ix0, ix1, ty - t * 0.5, ty + t * 0.5, gz - 0.01, z - 0.005, bars)
    W, H = ix1 - ix0, iy1 - iy0
    for k in range(n):
        a, b = ix0 + W * k / n, ix0 + W * (k + 1) / n
        if ty is None:
            parts = [(iy0, iy1)]
        else:
            parts = [(iy0, ty), (ty, iy1)]
        for ya, yb in parts:
            kit.pane(key, [(a, ya, gz), (b, ya, gz), (b, yb, gz), (a, yb, gz)], slot=slot, style=style, kind=kind, light=light,
                     sub=((a - ix0) / W, (b - ix0) / W, (ya - iy0) / H, (yb - iy0) / H))
    if sill:
        cuboid(m, sill, x0 - 0.04, x1 + 0.04, y0 - 0.04, y0, z, z + 0.09, 'ft' if lean else 'flrtd')


def outdoor_unit(m, S, x, y, z, w=0.80, h=0.56, d=0.28, fan=False):
    """an air conditioner's outdoor unit standing with its back to a +Z wall at (x .. x + w, y .., z ..): casing, the fan's
    grille on the left two-thirds, the side louvres, the pipes' cover down to the ground (left to the caller)"""
    cuboid(m, S['white'], x, x + w, y, y + h, z, z + d, 'lrtd')
    face_pz(m, S['grille'], x, x + w * 0.66, y, y + h, z + d)
    face_pz(m, S['white'], x + w * 0.66, x + w, y, y + h, z + d)
    # The house has a fan visible through its grille from the road.
    face_pz(m, S['alu'], x + w * 0.71, x + w * 0.95, y + h * 0.15, y + h * 0.52, z + d + 0.009)
    if fan:
        cx, cy, zz = x + 0.33 * w, y + h * 0.50, z + d + 0.012
        r = 0.39 * h
        m.quad(S['steel_dark'], [(cx + r * math.cos(i * math.pi / 8), cy + r * math.sin(i * math.pi / 8), zz) for i in range(16)])
        for k in range(-4, 5):
            half = r * math.sqrt(1 - (k / 5)**2)
            line = cy + r * k / 5
            face_pz(m, S['alu'], cx - half, cx + half, line - 0.006, line + 0.006, zz + 0.004)
        face_pz(m, S['alu'], cx - 0.008, cx + 0.008, cy - r, cy + r, zz + 0.006)
        face_pz(m, S['steel'], cx - 0.041, cx + 0.041, cy - 0.041, cy + 0.041, zz + 0.009)


def water_heater(m, S, x, y, z, w=0.47, h=0.62, d=0.22):
    """a wall-hung gas water heater (給湯器): the casing, its flue grille near the top, pipes down under it"""
    cuboid(m, S['white'], x, x + w, y, y + h, z, z + d, 'flrtd')
    face_pz(m, S['louvre'], x + w * 0.2, x + w * 0.8, y + h * 0.72, y + h * 0.9, z + d + 0.004)
    for k in range(3):
        xp = x + w * (0.25 + 0.25 * k)
        m.tube(S['alu'], [(xp, y - 0.38, z), (xp, y - 0.38, z + 0.10), (xp, y, z + 0.10)], 0.014, seg=4, cap0=False, cap1=False)


def gas_cylinders(m, S, x, z, n=2, r=0.185, h=1.25):
    """LP gas cylinders (50 kg) on a concrete pad against a +Z wall at x, chained to it"""
    cuboid(m, S['concrete'], x - 0.05, x + n * 0.42 + 0.05, 0.0, 0.08, z, z + 0.5, 'flrt')
    for k in range(n):
        cx = x + 0.21 + k * 0.42
        m.lathe(S['steel'], [(0.0, 0.08), (r * 0.9, 0.08), (r, 0.14), (r, h - 0.22), (r * 0.82, h - 0.12), (0.06, h - 0.07),
                             (0.06, h), (0.0, h)], seg=8, cx=cx, cz=z + 0.24)
        m.tube(S['steel_dark'], [(cx, h, z + 0.24), (cx, h + 0.13, z + 0.24), (cx, h + 0.13, z)], 0.015, seg=4, cap0=False, cap1=False)
    cuboid(m, S['steel_dark'], x, x + n * 0.42, 0.83, 0.861, z, z + 0.44, 'flr')


# ---------------------------------------------------------------------------------------------------- walls of a house

class Face:
    """
    one face of a building inside a module: `with face:` puts what is drawn in the face's frame (x along the face, left
    to right seen from outside, centred on `at`; y up; z out of the wall), turned to look along `facing` (+z, -z, +x, -x)
    """
    TURN = {'+z': 0.0, '-z': math.pi, '+x': math.pi / 2, '-x': -math.pi / 2}

    def __init__(self, m, facing, at, width):
        self.m, self.width = m, width
        self.matrix = K.move(*at) @ K.rot_y(self.TURN[facing])
        self.w0, self.w1 = -width / 2, width / 2

    def __enter__(self):
        self.ctx = self.m.at(self.matrix)
        self.ctx.__enter__()
        return self

    def __exit__(self, *a):
        self.ctx.__exit__(*a)

    def wall(self, mat, y0, y1, holes=(), depth=0.12, x0=None, x1=None, reveal=None):
        """the wall band y0..y1 (x0..x1, default the face's width) with holes (hx0, hx1, hy0, hy1) inside the band"""
        x0 = self.w0 if x0 is None else x0
        x1 = self.w1 if x1 is None else x1
        x = x0
        for hx0, hx1, hy0, hy1 in sorted(holes):
            if hx0 > x:
                face_pz(self.m, mat, x, hx0, y0, y1, 0.0)
            opening(self.m, mat, hx0, hx1, y0, y1, (hx0, hx1, hy0, hy1), depth, reveal=reveal)
            x = hx1
        if x1 > x:
            face_pz(self.m, mat, x, x1, y0, y1, 0.0)


def hip_roof(m, mat, x0, x1, z0, z1, y, pitch, t=0.18, soffit=None, fascia=None, inset=0.0):
    """
    a hipped roof (寄棟) over the rectangle x0..x1 × z0..z1 (the eaves' line) from height y (the soffit) up at `pitch`
    (rise per run); its slab t thick at the eaves (fascia), the soffit under the overhang `inset` deep (0: none)
    """
    a, b = (x1 - x0) / 2, (z1 - z0) / 2
    cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
    yt = y + t
    if a >= b:
        r = b
        ridge = [(cx - a + r, yt + r * pitch, cz), (cx + a - r, yt + r * pitch, cz)]
    else:
        r = a
        ridge = [(cx, yt + r * pitch, cz - b + r), (cx, yt + r * pitch, cz + b - r)]
    e = [(x0, yt, z1), (x1, yt, z1), (x1, yt, z0), (x0, yt, z0)]       # front-left, front-right, back-right, back-left
    if a >= b:
        rl, rr = ridge
        m.quad(mat, [e[0], e[1], rr, rl])
        m.quad(mat, [e[2], e[3], rl, rr])
        m.quad(mat, [e[1], e[2], rr])
        m.quad(mat, [e[3], e[0], rl])
    else:
        rb, rf = ridge
        m.quad(mat, [e[0], e[1], rf])
        m.quad(mat, [e[2], e[3], rb])
        m.quad(mat, [e[1], e[2], rb, rf])
        m.quad(mat, [e[3], e[0], rf, rb])
    fa = fascia or mat
    face_pz(m, fa, x0, x1, y, yt, z1)
    face_nz(m, fa, x0, x1, y, yt, z0)
    face_px(m, fa, x1, y, yt, z0, z1)
    face_nx(m, fa, x0, y, yt, z0, z1)
    if inset:
        so = soffit or fa
        i = inset
        m.quad(so, [(x0, y, z0), (x1, y, z0), (x1 - i, y, z0 + i), (x0 + i, y, z0 + i)])
        m.quad(so, [(x1, y, z1), (x0, y, z1), (x0 + i, y, z1 - i), (x1 - i, y, z1 - i)])
        m.quad(so, [(x1, y, z0), (x1, y, z1), (x1 - i, y, z1 - i), (x1 - i, y, z0 + i)])
        m.quad(so, [(x0, y, z1), (x0, y, z0), (x0 + i, y, z0 + i), (x0 + i, y, z1 - i)])
    return ridge, e


def ridge_tiles(m, mat, pts, r=0.12, seg=8):
    """the ridge's or a hip's row of capping tiles: a half-buried round over the line pts"""
    m.tube(mat, [(p[0], p[1] - r * 0.25, p[2]) for p in pts], r, seg=seg)


def gutter(m, mat, a, b, r=0.06):
    """a half-round eaves gutter from a to b (game points at its rim)"""
    arc = [(r * math.cos(math.radians(t)), r * math.sin(math.radians(t))) for t in range(180, 361, 45)]
    arc += [(r * 0.85 * math.cos(math.radians(t)), r * 0.85 * math.sin(math.radians(t))) for t in range(360, 179, -45)]
    m.sweep(mat, [a, b], arc)


def downpipe(m, mat, pts, r=0.032):
    m.tube(mat, pts, r, seg=6)

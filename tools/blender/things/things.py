"""
The small loose things of Shinjuku's streets, all of them in one GLB (`frontend/src/game/city/things/` draws them):

  node frontend/tools/blender-models.cjs things [--render <dir>]     → frontend/public/models/things/things.glb
  blender -b --factory-startup --python things.py -- --out <dir> | --render <dir> [--only bicycle,pot]

A thing of the game is put together from parts (which ones, in what colour, with which cell of the picture: `LOOKS` in
the game's `looks.ts`). Every part is drawn at three levels of detail, a node each: `<part>-<level>`, and what is thinner
than a pixel or see-through (spokes, wire, the net, film) as `<part>-<level>-thin`: that is blended, not cut out.
Vertex colour: how open a corner is to the sky, its flags / 255, how loose it hangs (`thing_kit.py`). The colours come from
one picture for all, `frontend/tools/city/things-atlas.cjs`, which is not in the GLB.

  thing_kit.py   tubes, turned shapes, boxes, sheets; the light that reaches a corner; Blender's side
  cycle.py       bicycles       shopfront.py   boards, posters, lit stands, banners, umbrellas
  yard.py        crates, barrels, tubs, refuse, cones, poles       plants.py   pots and what grows in them
  goods.py       what is delivered, sold, sat on, cleaned with     scooter.py  a scooter and its box
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import numpy as np  # noqa: E402

import cycle  # noqa: E402
import goods  # noqa: E402
import plants  # noqa: E402
import scooter  # noqa: E402
import shopfront  # noqa: E402
import yard  # noqa: E402
from thing_kit import CELLS, CUT, FRONTEND, SHIFT, SIZE, Geo, clear_scene, export_glb, openness, to_object  # noqa: E402

LEVELS = 3


def bicycle(g, L):
    cycle.wheel(g, cycle.REAR, L)
    cycle.wheel(g, cycle.FRONT, L)
    cycle.frame(g, L)
    cycle.drive(g, L)
    cycle.metal(g, L)
    cycle.bars(g, L)


def bicycle_thin(g, L):
    cycle.spokes(g, cycle.REAR, L)
    cycle.spokes(g, cycle.FRONT, L)


def child(g, L):
    cycle.child_seat(g, L)
    cycle.battery(g, L)


#: name: what is solid, what is thin, whose shade falls on it too, does it stand on the ground?
PARTS = {
    'bicycle': (bicycle, bicycle_thin, ('basket',), True),
    'basket': (cycle.basket, cycle.basket_wires, ('bicycle',), True),
    'hamper': (cycle.tub, None, ('bicycle',), True),
    'guard': (cycle.dress_guard, None, ('bicycle',), True),
    'child': (child, None, ('bicycle',), True),
    'board': (shopfront.board, None, (), True),
    'poster': (shopfront.poster, None, (), True),
    'lit': (shopfront.lit, None, (), True),
    'flag': (shopfront.flag, None, (), True),
    'cloth': (shopfront.flag_cloth, None, (), True),
    'rack': (shopfront.rack, None, (), True),
    'umbrellas': (shopfront.umbrellas, lambda g, L: shopfront.umbrellas(g, L, True), ('rack',), True),
    'clay': (plants.pot_clay, None, (), True),
    'glazed': (plants.pot_glazed, None, (), True),
    'square': (plants.pot_plastic, None, (), True),
    'low': (plants.plant_low, None, (), True),
    'ivy': (plants.plant_ivy, None, (), True),
    'tub': (plants.tub, None, (), True),
    'shrub': (plants.shrub, None, (), True),
    'trough': (plants.planter, None, (), True),
    'row': (plants.plant_row, None, (), True),
    'crate': (yard.crate, None, (), True),
    'bottles': (yard.bottles, None, ('crate',), True),
    'keg': (yard.keg, None, (), True),
    'bucket': (yard.bucket, None, (), True),
    'bin': (yard.bin_, None, (), True),
    'sack0': (lambda g, L: yard.sack(g, L, *yard.BAGS[0]), None, (), True),
    'sack1': (lambda g, L: yard.sack(g, L, *yard.BAGS[1]), None, (), True),
    'net': (yard.net_hem, yard.net, (), True),
    'fallen': (yard.fallen_hem, yard.fallen, (), True),
    'foam': (yard.foam, None, (), True),
    'carton': (yard.carton, None, (), True),
    'cone': (yard.cone, None, (), True),
    'bar': (yard.bar, None, (), False),
    'post': (yard.post, None, (), True),
    'scooter': (scooter.scooter, None, (), True),
    'chest': (scooter.chest, None, ('scooter',), True),
    'case': (goods.case, None, (), True),
    'tray': (goods.tray, None, (), True),
    'greens': (goods.greens, None, ('tray',), True),
    'dolly': (goods.dolly, None, (), True),
    'cage': (goods.cage, None, ('load',), True),
    'load': (goods.load, None, ('cage',), True),
    'mop': (goods.mop, None, (), True),
    'pail': (goods.pail, None, (), True),
    'hose': (goods.hose, None, (), True),
    'stool': (goods.stool, None, (), True),
    'table': (goods.table, None, (), True),
    'gas': (goods.gas, None, (), True),
    'gacha': (goods.gacha, None, (), True),
    'wagon': (goods.wagon, None, (), True),
    'rail': (goods.rail, None, (), True),
    'menu': (goods.menu, None, (), True),
    'ash': (goods.ash, None, (), True),
    'horse': (goods.horse, None, (), True),
    'litter0': (lambda g, L: goods.litter(g, L, 0), None, (), True),
    'litter1': (lambda g, L: goods.litter(g, L, 1), None, (), True),
}


def build(only=None):
    """every part at every level: {(name, level, thin): (Geo, how open its corners are)}"""
    geos = {}
    for name, (solid, thin, _, _) in PARTS.items():
        if only and name not in only:
            continue
        for L in range(LEVELS):
            for k, f in ((False, solid), (True, thin)):
                if not f:
                    continue
                g = Geo()
                f(g, L)
                if g.count():
                    geos[name, L, k] = g
    out = {}
    for (name, L, thin), g in geos.items():
        _, _, others, ground = PARTS[name]
        P, N, *_ , F = g.arrays()
        near = []
        for n in (name, *others):
            o = geos.get((n, L, False))
            if o:
                q, *_, f = o.arrays()
                near.append(q[(f & CUT) == 0])
        near = np.concatenate(near) if near else np.zeros((0, 3, 3))
        rays = 48 if L == 0 else 32
        shade = openness(P, N, near, rays=rays, ground=ground)
        # (a leaf's shade is worked out from where it is in its plant)
        shade = np.where((F & CUT)[:, None] > 0, 0.4 + 0.6 * shade, shade)
        if thin:
            shade = 0.5 + 0.5 * shade
        out[name, L, thin] = (g, shade)
    return out


def node(name, L, thin):
    return f'{name}-{L}' + ('-thin' if thin else '')


def args():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    o = {'out': None, 'render': None, 'only': None, 'level': 0}
    for i, k in enumerate(a):
        if k.startswith('--') and k[2:] in o:
            o[k[2:]] = a[i + 1]
    return o


# ------------------------------------------------------------------------------------------------ a look at them

#: kind: parts, colour (linear), cell its picture is taken from instead of `<x>0`
SHOWN = [
    ('bicycle', ('bicycle', 'basket'), (0.62, 0.64, 0.66), None), ('bicycle black', ('bicycle', 'hamper'), (0.02, 0.02, 0.025), ('steel', 'black')), ('mama', ('bicycle', 'hamper', 'child', 'guard'), (0.22, 0.03, 0.03), None),
    ('board', ('board',), (1, 1, 1), ('board0', 'board3')), ('poster', ('poster',), (1, 1, 1), None), ('lit', ('lit',), (1, 1, 1), ('lit0', 'lit4')), ('flag', ('flag', 'cloth'), (1, 1, 1), None), ('umbrellas', ('rack', 'umbrellas'), (0.05, 0.07, 0.16), None),
    ('pot', ('clay', 'low'), (1, 1, 1), ('leaf0', 'leaf1')), ('pot', ('glazed', 'low'), (0.03, 0.08, 0.22), ('leaf0', 'leaf2')), ('pot', ('square', 'low'), (0.75, 0.74, 0.7), None), ('ivy', ('clay', 'ivy'), (1, 1, 1), ('leaf0', 'leaf7')),
    ('olive', ('tub', 'shrub'), (0.5, 0.5, 0.48), ('leaf0', 'leaf4')), ('conifer', ('tub', 'shrub'), (0.10, 0.045, 0.02), ('leaf0', 'leaf3')), ('broad', ('tub', 'shrub'), (0.05, 0.05, 0.05), ('leaf0', 'leaf5')), ('planter', ('trough', 'row'), (0.35, 0.12, 0.05), ('leaf0', 'leaf6')),
    ('crate', ('crate', 'bottles'), (0.85, 0.52, 0.02), None), ('crate', ('crate', 'bottles'), (0.6, 0.03, 0.02), ('crate0', 'crate1')), ('crate', ('crate',), (0.72, 0.62, 0.42), ('crate0', 'crate2')), ('keg', ('keg',), (1, 1, 1), None), ('bucket', ('bucket',), (0.05, 0.2, 0.62), None), ('bin', ('bin',), (0.5, 0.62, 0.75), None),
    ('sack', ('sack0',), (1, 1, 1), None), ('sack', ('sack1',), (1, 1, 1), ('bag0', 'bag1')), ('net', ('net', 'heap'), (0.05, 0.25, 0.7), None), ('fallen', ('fallen',), (0.05, 0.25, 0.7), None), ('foam', ('foam',), (1, 1, 1), None), ('carton', ('carton',), (1, 1, 1), None),
    ('cone', ('cone',), (1, 1, 1), None), ('cone', ('cone',), (0.62, 0.02, 0.01), ('cone', 'cone1')), ('bar', ('bar',), (1, 1, 1), None), ('post', ('post',), (1, 1, 1), None),
    ('scooter', ('scooter', 'chest'), (0.62, 0.02, 0.015), None), ('scooter', ('scooter',), (0.55, 0.57, 0.6), None), ('cage', ('cage', 'load'), (1, 1, 1), None), ('dolly', ('dolly',), (0.03, 0.12, 0.40), None),
    ('case', ('case',), (1, 1, 1), None), ('case', ('case',), (1, 1, 1), ('case0', 'case3')), ('tray', ('tray',), (0.02, 0.20, 0.45), None), ('tray', ('tray', 'greens'), (0.75, 0.32, 0.02), None),
    ('wagon', ('wagon',), (0.6, 0.02, 0.02), None), ('wagon', ('wagon',), (0.03, 0.16, 0.05), ('goods0', 'goods2')), ('rail', ('rail',), (1, 1, 1), None), ('gacha', ('gacha',), (1, 1, 1), None), ('gacha', ('gacha',), (1, 1, 1), ('gacha0', 'gacha1')), ('menu', ('menu',), (1, 1, 1), None),
    ('stool', ('stool',), (0.45, 0.02, 0.015), None), ('table', ('table',), (0.6, 0.5, 0.4), None), ('stool', ('stool',), (0.02, 0.02, 0.02), None), ('ash', ('ash',), (1, 1, 1), None), ('gas', ('gas',), (0.62, 0.64, 0.62), None), ('mop', ('mop',), (0.03, 0.25, 0.12), None), ('pail', ('pail',), (0.05, 0.2, 0.62), None), ('hose', ('hose',), (0.05, 0.35, 0.10), None),
    ('horse', ('horse',), (1, 1, 1), None), ('litter', ('litter0',), (1, 1, 1), None), ('litter', ('litter1',), (1, 1, 1), None),
]


def material(name, cut, colour):
    """the shared picture as the game's shader reads it, near enough for a look"""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t, n, link = m.node_tree, m.node_tree.nodes, m.node_tree.links.new
    bsdf = n['Principled BSDF']
    img = n.new('ShaderNodeTexImage')
    img.image = bpy.data.images.load(os.path.join(FRONTEND, 'public', 'models', 'things', 'things.webp'), check_existing=True)
    img.image.alpha_mode = 'CHANNEL_PACKED'
    sur = n.new('ShaderNodeTexImage')
    sur.image = bpy.data.images.load(os.path.join(FRONTEND, 'public', 'models', 'things', 'things-n.webp'), check_existing=True)
    sur.image.colorspace_settings.name = 'Non-Color'
    sur.image.alpha_mode = 'CHANNEL_PACKED'
    col = n.new('ShaderNodeVertexColor')
    col.layer_name = 'Color'
    sep, sep2 = n.new('ShaderNodeSeparateColor'), n.new('ShaderNodeSeparateColor')
    link(col.outputs['Color'], sep.inputs[0]), link(sur.outputs['Color'], sep2.inputs[0])

    def math_(op, a, b=0.0, c=0.0):
        q = n.new('ShaderNodeMath')
        q.operation = op
        for i, v in enumerate((a, b, c)):
            if hasattr(v, 'links'):
                link(v, q.inputs[i])
            elif i < len(q.inputs):
                q.inputs[i].default_value = v
        return q.outputs[0]

    odd = math_('MODULO', math_('ROUND', math_('MULTIPLY', sep.outputs[1], 255.0)), 2.0)
    weight = math_('MULTIPLY', odd, math_('MAXIMUM', math_('MULTIPLY_ADD', img.outputs['Alpha'], 2.0, -1.0), 0.0))
    if cut:
        weight = odd
    mix = n.new('ShaderNodeMix')
    mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
    link(weight, mix.inputs['Factor']), link(img.outputs['Color'], mix.inputs[6])
    mix.inputs[7].default_value = (*colour, 1)
    dark = n.new('ShaderNodeMix')
    dark.data_type, dark.blend_type = 'RGBA', 'MULTIPLY'
    dark.inputs['Factor'].default_value = 0.45
    link(mix.outputs[2], dark.inputs[6]), link(sep.outputs[0], dark.inputs[7])
    link(dark.outputs[2], bsdf.inputs['Base Color'])
    link(sep2.outputs[2], bsdf.inputs['Roughness'])
    link(math_('MAXIMUM', math_('MULTIPLY_ADD', sur.outputs['Alpha'], 2.0, -1.0), 0.0), bsdf.inputs['Metallic'])
    if cut:
        link(math_('GREATER_THAN', img.outputs['Alpha'], 0.5) if cut == 1 else img.outputs['Alpha'], bsdf.inputs['Alpha'])
    return m


def show(folder, only, level):
    """a sheet of all of them in daylight on asphalt"""
    os.makedirs(folder, exist_ok=True)
    rows = [s for s in SHOWN if not only or s[0].split()[0] in only]
    need = {p for s in rows for p in s[1] if p != 'heap'} | ({'sack0', 'sack1'} if any('heap' in s[1] for s in rows) else set())
    made = build(need)
    clear_scene()
    sc = bpy.context.scene
    x, z, high, line = 0.0, 0.0, 0.0, []
    size = lambda parts: np.concatenate([made[p, level, k][0].arrays()[0].reshape(-1, 3) for p in parts for k in (False, True) if (p, level, k) in made])
    placed = []
    for name, parts, colour, swap in rows:
        P = size([p for p in parts if p != 'heap'])
        # bicycles are shown from the side
        side_ = 'bicycle' in parts
        wide = np.ptp(P[:, 2]) if side_ else np.ptp(P[:, 0])
        if x + wide > (6.0 if len(rows) > 6 else 99):
            line.append(high)
            x, z, high = 0.0, z + 2.1, 0.0
        placed.append((name, parts, colour, swap, x + wide / 2, z, side_))
        x += wide + 0.22
        high = max(high, P[:, 1].max())
    for i, (name, parts, colour, swap, px, pz, side_) in enumerate(placed):
        mats = {}
        for p in parts:
            items = [(p, (0, 0, 0), 1.0, 0.0)] if p != 'heap' else [(f'sack{k % 2}', (h[0], 0, h[1]), h[2], k * 1.7) for k, h in enumerate(yard.HEAP)]
            for q, at, s, a in items:
                for thin in (False, True):
                    if (q, level, thin) not in made:
                        continue
                    g, shade = made[q, level, thin]
                    cut = 2 if thin else 1 if (g.arrays()[5] & CUT).any() else 0
                    if cut not in mats:
                        mats[cut] = material(f'{name}{i}{cut}', cut, colour)
                    ob = to_object(f'{name}{i}{q}{at}{thin}', g, shade, mats[cut])
                    if swap:
                        dx, dy = (np.subtract(CELLS[swap[1]][:2], CELLS[swap[0]][:2])) / SIZE
                        me = ob.data
                        uv, col = me.uv_layers[0].data, me.color_attributes[0].data
                        for lo in me.loops:
                            if int(round(col[lo.vertex_index].color[1] * 255)) & SHIFT:
                                uv[lo.index].uv = (uv[lo.index].uv[0] + dx, uv[lo.index].uv[1] - dy)
                    t = math.pi / 2 * (1 if side_ else 0) + a
                    ob.rotation_euler = (0, 0, t)
                    ob.scale = (s, s, s)
                    ob.location = (px + at[0], pz - at[2], 0)
    # ---- ground, sun, sky, camera
    bpy.ops.mesh.primitive_plane_add(size=60)
    ground = bpy.context.object
    gm = bpy.data.materials.new('ground')
    gm.use_nodes = True
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.13, 0.13, 0.135, 1)
    gm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.9
    ground.data.materials.append(gm)
    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy, sun.angle = 3.4, 0.02
    so = bpy.data.objects.new('sun', sun)
    so.rotation_euler = (math.radians(48), 0, math.radians(35))
    sc.collection.objects.link(so)
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.68, 0.9, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.75
    sc.world = w
    X = [p[4] for p in placed]
    cx, back = (min(X) + max(X)) / 2, max(p[5] for p in placed)
    span = max(X) - min(X) + (2.2 if len(rows) > 1 else 1.4)
    cam = bpy.data.cameras.new('cam')
    cam.lens = 60
    co = bpy.data.objects.new('cam', cam)
    from mathutils import Vector
    aim = Vector((cx, back * 0.42, 0.45))
    dist = max(span * 1.75, 3.0) + back * 0.6
    co.location = aim + Vector((dist * 0.16, -dist * 0.90, dist * (0.42 if back else 0.25)))
    co.rotation_euler = (aim - co.location).to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(co)
    sc.camera = co
    r = sc.render
    r.engine = 'CYCLES'
    sc.cycles.device, sc.cycles.samples, sc.cycles.use_denoising = 'CPU', 24, True
    sc.view_settings.view_transform = 'AgX'
    r.resolution_x, r.resolution_y = 1800, 1100 if back else 900
    r.image_settings.file_format = 'JPEG'
    r.image_settings.quality = 90
    r.filepath = os.path.join(folder, f'things-{level}{"-" + only[0] if only else ""}.jpg')
    bpy.ops.render.render(write_still=True)
    print(f'SHEET {r.filepath}')


def main():
    o = args()
    only = o['only'].split(',') if o['only'] else None
    if o['render']:
        show(o['render'], only, int(o['level']))
        return
    if not o['out']:
        raise SystemExit('usage: blender --background --factory-startup --python things.py -- --out <dir> | --render <dir> [--only <kinds>] [--level 0|1|2]')
    made = build()
    clear_scene()
    m = bpy.data.materials.new('things')
    objs = [to_object(node(*k), g, shade, m) for k, (g, shade) in made.items()]
    for name in PARTS:
        print(f'TRIS {name}: ' + ', '.join(f'{made[name, L, False][0].count() if (name, L, False) in made else 0}' + (f' + {made[name, L, True][0].count()}' if (name, L, True) in made else '') for L in range(LEVELS)))
    path = os.path.join(o['out'], 'things.glb')
    export_glb(path, objs)
    print(f'PROP things: {len(objs)} nodes, {os.path.getsize(path) / 1024:.0f} KiB raw')


main()

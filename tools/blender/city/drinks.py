"""
The lit windows of the machines that sell drinks: sample bottles and cans on their shelves behind the pane, seen straight
from the front, one row a picture (frontend/tools/city/signs/print.js puts the rows, the prices and the case together).

    /opt/blender/blender -b -t 4 -P tools/blender/city/drinks.py -- <out dir> [samples] [font.ttc]

Writes window-<machine>-<row>.png, 696 x 204 px for 0.906 x 0.266 m of shelf. Units: cm. Every name on them is invented.
"""
import math
import random
import sys

import bmesh
import bpy

ARGS = sys.argv[sys.argv.index('--') + 1:]
OUT, SPP = ARGS[0], int(ARGS[1]) if len(ARGS) > 1 else 48
FONT = ARGS[2] if len(ARGS) > 2 else '/usr/share/fonts/opentype/noto/NotoSansCJK-Black.ttc'
WIDE, HIGH, DEEP = 90.6, 26.6, 12
_mats = {}


def lin(h):
    return [((int(h[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 for i in (1, 3, 5)] + [1]


def mat(c, rough=.3, metal=0.0, coat=0.0, glow=0.0):
    k = (c, rough, metal, coat, glow)
    if k not in _mats:
        m = bpy.data.materials.new('m')
        m.use_nodes = True
        p = m.node_tree.nodes['Principled BSDF']
        p.inputs['Base Color'].default_value = lin(c)
        p.inputs['Roughness'].default_value, p.inputs['Metallic'].default_value, p.inputs['Coat Weight'].default_value = rough, metal, coat
        p.inputs['Coat Roughness'].default_value = .06
        p.inputs['Emission Color'].default_value, p.inputs['Emission Strength'].default_value = lin(c), glow
        _mats[k] = m
    return _mats[k]


def turned(x, y, z, profile, m, n=36):
    """a body of revolution round (x, y), its foot at z: (radius, height) upwards"""
    v = [(x + r * math.cos(i / n * math.tau), y + r * math.sin(i / n * math.tau), z + h) for r, h in profile for i in range(n)]
    f = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(profile) - 1) for i in range(n)]
    f.append(tuple((len(profile) - 1) * n + i for i in range(n)))
    me = bpy.data.meshes.new('t')
    me.from_pydata(v, [], f)
    o = bpy.data.objects.new('t', me)
    bpy.context.collection.objects.link(o)
    me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = True


def letters(text, x, y, z, r, size, m, upright):
    """a word on the front of a round thing: its middle at the height z"""
    cs = list(text) if upright else [text]
    for k, c in enumerate(cs):
        cu = bpy.data.curves.new('w', 'FONT')
        cu.font, cu.body, cu.size, cu.align_x, cu.align_y = bpy.data.fonts.load(FONT, check_existing=True), c, size, 'CENTER', 'CENTER'
        cu.resolution_u = 3
        o = bpy.data.objects.new('w', cu)
        bpy.context.collection.objects.link(o)
        bpy.context.view_layer.update()
        me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(o)
        b = bmesh.new()
        b.from_mesh(me)
        for _ in range(3):
            long = [e for e in b.edges if e.calc_length() > size * .18]
            if not long:
                break
            bmesh.ops.subdivide_edges(b, edges=long, cuts=1)
            bmesh.ops.triangulate(b, faces=b.faces)
        up = z + ((len(cs) - 1) / 2 - k) * size * 1.02
        for v in b.verts:
            a = v.co.x / r
            v.co = (x + math.sin(a) * (r + .03), y - math.cos(a) * (r + .03), up + v.co.y)
        b.to_mesh(me)
        b.free()
        me.materials.append(m)
        w = bpy.data.objects.new('w', me)
        bpy.context.collection.objects.link(w)


def box(x0, x1, y0, y1, z0, z1, m):
    me = bpy.data.meshes.new('b')
    v = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    me.from_pydata(v, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
    me.materials.append(m)
    bpy.context.collection.objects.link(bpy.data.objects.new('b', me))


# what is on the shelves: form, colour of the drink or the can, label, second colour, ink, word, cap
GOODS = {
    'tea': ('pet', '#7f8a22', '#1f6b35', '#d9d27a', '#f6f4e2', '山彦茶', '#f2f2ee'), 'roast': ('pet', '#7a4312', '#e9e0c6', '#7a2a12', '#5a2010', 'ほうじ', '#efe9da'), 'oolong': ('pet', '#6b3410', '#3a1a12', '#c8a04a', '#e8cf8a', '烏龍', '#1c1412'),
    'barley': ('pet', '#8a4a14', '#f0b52a', '#c2271c', '#7a1a10', '麦茶', '#f4f1e6'), 'water': ('pet', '#cfe4ee', '#2f8fd0', '#ffffff', '#ffffff', '湧水', '#ffffff'), 'clear': ('pet', '#d6e8ee', '#e9f4f8', '#1f5fb0', '#1f5fb0', '朧の水', '#2f7fd0'),
    'lemon': ('pet', '#efe39a', '#ffd400', '#1a8a4a', '#0a6a34', 'レモン', '#ffe14a'), 'cider': ('pet', '#cfe6ea', '#1a9a5a', '#ffffff', '#ffffff', 'サイダ', '#1a9a5a'), 'grape': ('pet', '#4a1a4e', '#5a2a86', '#c9a0e0', '#ffffff', 'ぶどう', '#f0f0f0'),
    'orange': ('pet', '#f08a14', '#f07a10', '#ffffff', '#ffffff', 'みかん', '#f07a10'), 'sport': ('pet', '#dfe8ea', '#1f5fc4', '#ffffff', '#ffffff', '走る水', '#1f5fc4'), 'cola': ('pet', '#1a0a06', '#c2141c', '#ffffff', '#ffffff', 'コーラ', '#c2141c'),
    'milk': ('short', '#c79a6a', '#f1e6d2', '#7a4a24', '#5a2f14', 'ラテ', '#e9ddc4'), 'cocoa': ('short', '#5a2f1a', '#6a3418', '#e8cf9a', '#f6e8c8', 'ココア', '#f0e4c8'), 'hot tea': ('short', '#7f7a22', '#24603a', '#e6d98a', '#f6f4e2', '緑茶', '#e07a1a'), 'yuzu': ('short', '#e8c04a', '#f7d64a', '#c2441c', '#a03010', 'ゆず', '#f0a01a'),
    'black': ('can', '#141416', '#141416', '#c8a04a', '#e9d9a6', '夜霧', ''), 'fine': ('can', '#8a1c1c', '#8a1c1c', '#e8d9b0', '#f6ecd0', '微糖', ''), 'gold': ('can', '#b88a2c', '#b88a2c', '#3a1c0a', '#3a1c0a', '金の豆', ''), 'blue': ('can', '#16407a', '#16407a', '#d6dde4', '#f0f4f8', '無糖', ''),
    'corn': ('can', '#f2c21a', '#f2c21a', '#2a8a3a', '#1f6a2c', 'コーン', ''), 'azuki': ('can', '#a82a3a', '#a82a3a', '#f4e6d2', '#ffffff', 'しるこ', ''), 'silver': ('can', '#b9bec2', '#b9bec2', '#1f4f9c', '#1f4f9c', 'ブラック', ''), 'energy': ('can', '#10301c', '#10301c', '#8adf2a', '#8adf2a', '力水', ''),
    'coffee bottle': ('neck', '#2a1a14', '#2a1a14', '#d8b46a', '#f0dca8', '珈琲', '#c9a04a'), 'white bottle': ('neck', '#e9e4d6', '#e9e4d6', '#7a3a1c', '#6a2c14', '牛乳珈琲', '#6a3a20'),
}
COLD, HOT = ['tea', 'roast', 'oolong', 'barley', 'water', 'clear', 'lemon', 'cider', 'grape', 'orange', 'sport', 'cola'], ['milk', 'cocoa', 'hot tea', 'yuzu', 'black', 'fine', 'gold', 'blue', 'corn', 'azuki', 'silver']
MIX = ['black', 'fine', 'blue', 'silver', 'coffee bottle', 'white bottle', 'energy', 'lemon', 'grape', 'cider']


def put(x, name, d):
    form, body, label, second, ink, word, cap = GOODS[name]
    y, r = -DEEP + 5.2, 3.15
    if form in ('pet', 'short'):
        k = 1 if form == 'pet' else .7
        H = 19.6 * k
        turned(x, y, 0, [(r * .86, 0), (r, .5), (r, H * .10), (r * .97, H * .11), (r, H * .13), (r, H * .64), (r * .95, H * .67), (r * .82, H * .76), (r * .52, H * .87), (1.35, H * .90), (1.35, H * .93)], mat(body, .12, 0, 1, .06))
        h0, h1 = H * .15, H * (.62 if d.random() < .7 else .55)
        turned(x, y, 0, [(r + .03, h0), (r + .03, h1), (r - .1, h1 + .01)], mat(label, .32, 0, .4))
        turned(x, y, 0, [(r + .05, h0 + (h1 - h0) * .06), (r + .05, h0 + (h1 - h0) * .2), (r, h0 + (h1 - h0) * .21)], mat(second, .32, 0, .4))
        turned(x, y, 0, [(1.62, H * .925), (1.66, H * .93), (1.62, H * .995), (1.4, H), (.01, H)], mat(cap, .4))
        up = len(word) <= 3
        letters(word, x, y, (h0 + h1) / 2 + .7, r, (h1 - h0) * (.72 / max(2, len(word))), mat(ink, .4), up)
    elif form == 'can':
        H = d.choice([10.4, 10.4, 12.2]) if len(word) else 10.4
        r = 2.65 if H < 11 else 3.25
        steel = mat('#c4c8ca', .22, 1)
        turned(x, y, 0, [(r * .8, 0), (r * .84, .3), (r * .98, .9)], steel)
        turned(x, y, 0, [(r, .9), (r, H - .8)], mat(body, .25, .55, .5))
        turned(x, y, 0, [(r * .98, H - .8), (r * .86, H - .25), (r * .87, H), (r * .8, H - .1), (.01, H - .3)], steel)
        turned(x, y, 0, [(r + .02, H * .14), (r + .02, H * .24), (r - .1, H * .245)], mat(second, .3, .3, .5))
        letters(word, x, y, H * .56, r, H * (.52 / max(2, len(word))) * 1.15, mat(ink, .4), len(word) <= 3)
    else:
        H, r = 16.4, 3.2
        turned(x, y, 0, [(r * .88, 0), (r, .5), (r, H * .62), (r * .9, H * .72), (r * .55, H * .82), (1.75, H * .84)], mat(body, .28, .5, .5))
        turned(x, y, 0, [(1.9, H * .85), (1.9, H * .985), (1.6, H), (.01, H)], mat(cap, .3, .6))
        turned(x, y, 0, [(r + .02, H * .1), (r + .02, H * .17), (r - .1, H * .172)], mat(second, .3, .4, .5))
        letters(word[:2], x, y, H * .4, r, H * .19, mat(ink, .4), True)


def shelf(name, goods, n, d):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear()
    white = mat('#eef2f4', .5)
    box(-WIDE / 2 - 1, WIDE / 2 + 1, 0, .2, -1, HIGH + 1, white)
    box(-WIDE / 2 - 1, WIDE / 2 + 1, -DEEP - 1, 0, -1, 0, mat('#d9dee1', .25))
    box(-WIDE / 2 - 1, WIDE / 2 + 1, -DEEP - 1, 0, HIGH + 1.2, HIGH + 1.4, white)
    for s in (-1, 1):
        box(s * (WIDE / 2 + 1), s * (WIDE / 2 + .8), -DEEP - 1, 0, -1, HIGH + 1.2, white)
    # what stands there: as in a real one the same drink two or three times beside itself, the tall ones together
    row, step = [], WIDE / n
    while len(row) < n:
        g = d.choice(goods)
        if row and row[-1] == g:
            continue
        row += [g] * d.choice([1, 1, 2, 2, 3])
    for i, g in enumerate(row[:n]):
        put(-WIDE / 2 + step * (i + .5), g, d)
    s = bpy.context.scene
    # a tube over each shelf's front edge, one upright at each side
    for at, sx, sy, e, rot in (((0, -DEEP + .5, HIGH + 1), WIDE, 1.2, 5200, (.35, 0, 0)), ((-WIDE / 2 - .5, -DEEP, HIGH / 2), 1.2, HIGH, 420, (0, -1.2, 0)), ((WIDE / 2 + .5, -DEEP, HIGH / 2), 1.2, HIGH, 420, (0, 1.2, 0)), ((0, -80, 30), 120, 60, 26000, (1.25, 0, 0))):
        l = bpy.data.lights.new('l', 'AREA')
        l.shape, l.size, l.size_y, l.energy, l.color = 'RECTANGLE', sx, sy, e, (.94, .98, 1)
        o = bpy.data.objects.new('l', l)
        o.location, o.rotation_euler = at, rot
        o.visible_camera = False
        s.collection.objects.link(o)
    s.render.engine, s.cycles.samples, s.cycles.use_denoising, s.cycles.max_bounces = 'CYCLES', SPP, True, 6
    s.render.resolution_x, s.render.resolution_y = 696, 204
    s.view_settings.view_transform = 'Standard'
    s.world = bpy.data.worlds.new('w')
    cam = bpy.data.cameras.new('c')
    cam.type, cam.ortho_scale = 'ORTHO', WIDE
    o = bpy.data.objects.new('c', cam)
    # (a hand's breadth of slope: the tops of the cans show)
    o.location, o.rotation_euler = (0, -100, HIGH / 2 + 5), (math.radians(87.2), 0, 0)
    s.collection.objects.link(o)
    s.camera = o
    s.render.filepath = '%s/window-%s.png' % (OUT, name)
    bpy.ops.render.render(write_still=True)
    print('WINDOW', name, flush=True)


for m, rows in enumerate(((COLD, COLD, HOT), (COLD, MIX, HOT), (COLD, COLD, COLD), (MIX, HOT, MIX), (COLD, MIX, COLD))):
    for r, goods in enumerate(rows):
        shelf('%d-%d' % (m, r), goods, 10 if r == 0 else 11, random.Random(100 * m + r))

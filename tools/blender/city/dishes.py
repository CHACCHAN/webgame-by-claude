"""
Dishes as a menu shows them, photographed from the front and above: modelled from numbers, rendered with Cycles on
nothing (alpha), for the menus, posters and sample cases on the city's shop fronts (frontend/tools/city/signs/print.js).

    /opt/blender/blender -b -t 4 -P tools/blender/city/dishes.py -- <out dir> [name,name] [px] [samples]

Units: cm / 10 (a bowl is 2 wide). The same script gives the same pictures.
"""
import math
import random
import sys

import bpy
from mathutils import Matrix, Vector

ARGS = sys.argv[sys.argv.index('--') + 1:]
OUT, ONLY = ARGS[0], ARGS[1].split(',') if len(ARGS) > 1 and ARGS[1] != '-' else None
PX, SPP = int(ARGS[2]) if len(ARGS) > 2 else 384, int(ARGS[3]) if len(ARGS) > 3 else 96
R = random.Random(5)
_mats = {}


def rgb(h):
    return [((int(h[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 if int(h[i:i + 2], 16) > 10 else int(h[i:i + 2], 16) / 255 / 12.92 for i in (1, 3, 5)] + [1]


def mat(name, a, b=None, rough=.5, scale=6, bump=0.0, sss=0.0, glass=0.0, coat=0.0, detail=6, lo=.35, hi=.65):
    """two colours mixed by noise, its relief, light that goes into it"""
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    p = t.nodes['Principled BSDF']
    p.inputs['Roughness'].default_value = rough
    p.inputs['Subsurface Weight'].default_value = sss
    p.inputs['Subsurface Radius'].default_value = (.25, .1, .05)
    p.inputs['Transmission Weight'].default_value = glass
    p.inputs['Coat Weight'].default_value = coat
    p.inputs['Coat Roughness'].default_value = .08
    n, c = t.nodes.new('ShaderNodeTexNoise'), t.nodes.new('ShaderNodeTexCoord')
    n.inputs['Scale'].default_value, n.inputs['Detail'].default_value = scale, detail
    t.links.new(c.outputs['Object'], n.inputs['Vector'])
    if b:
        q = t.nodes.new('ShaderNodeValToRGB')
        q.color_ramp.elements[0].position, q.color_ramp.elements[1].position = lo, hi
        q.color_ramp.elements[0].color, q.color_ramp.elements[1].color = rgb(a), rgb(b)
        t.links.new(n.outputs[0], q.inputs[0])
        t.links.new(q.outputs[0], p.inputs['Base Color'])
    else:
        p.inputs['Base Color'].default_value = rgb(a)
    if bump:
        u = t.nodes.new('ShaderNodeBump')
        u.inputs['Strength'].default_value, u.inputs['Distance'].default_value = 1, bump
        t.links.new(n.outputs[0], u.inputs['Height'])
        t.links.new(u.outputs[0], p.inputs['Normal'])
    _mats[name] = m
    return m


def put(o, m, smooth=True, soft=0):
    o.data.materials.clear()
    o.data.materials.append(m)
    if smooth and o.type == 'MESH':
        for p in o.data.polygons:
            p.use_smooth = True
    if soft:
        s = o.modifiers.new('s', 'SUBSURF')
        s.levels = s.render_levels = soft
    return o


def turned(profile, m, n=64, at=(0, 0, 0), scale=(1, 1, 1)):
    """a body of revolution: (radius, height) from the outside in"""
    v, f = [], []
    for r, z in profile:
        for i in range(n):
            a = i / n * math.tau
            v.append((r * math.cos(a), r * math.sin(a), z))
    for j in range(len(profile) - 1):
        for i in range(n):
            k = (i + 1) % n
            f.append((j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i))
    f.append(tuple((len(profile) - 1) * n + i for i in range(n)))
    me = bpy.data.meshes.new('t')
    me.from_pydata(v, [], f)
    o = bpy.data.objects.new('t', me)
    bpy.context.collection.objects.link(o)
    o.location, o.scale = at, scale
    return put(o, m)


def ball(m, at, s, rot=(0, 0, 0), sub=3, rough=0.0, cut=None):
    """an egg shape, roughened by `rough`; `cut`: a plane height (own units) under which it is flat"""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=1)
    o = bpy.context.object
    for v in o.data.vertices:
        if rough:
            v.co *= 1 + rough * (R.random() - .5)
        if cut is not None and v.co.z > cut:
            v.co.z = cut
    o.location, o.scale, o.rotation_euler = at, s if hasattr(s, '__len__') else (s, s, s), rot
    return put(o, m)


def slab(m, at, s, rot=(0, 0, 0), bevel=.03, bend=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.object
    o.scale, o.location, o.rotation_euler = s, at, rot
    bpy.context.view_layer.update()
    b = o.modifiers.new('b', 'BEVEL')
    b.width, b.segments = bevel, 3
    return put(o, m)


def disc(m, at, r, h, rot=(0, 0, 0), sx=1.0):
    return put_turn([(0.001, 0), (r * .92, 0), (r, h * .25), (r, h * .75), (r * .92, h), (0.001, h)], m, at, rot, sx)


def put_turn(profile, m, at, rot=(0, 0, 0), sx=1.0, n=32):
    o = turned(profile, m, n, at, (sx, 1, 1))
    o.rotation_euler = rot
    return o


def rope(m, pts, r):
    c = bpy.data.curves.new('c', 'CURVE')
    c.dimensions, c.bevel_depth, c.bevel_resolution, c.resolution_u = '3D', r, 3, 6
    s = c.splines.new('NURBS')
    s.points.add(len(pts) - 1)
    for p, q in zip(s.points, pts):
        p.co = (*q, 1)
    s.use_endpoint_u, s.order_u = True, 4
    o = bpy.data.objects.new('c', c)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(m)
    return o


WHITE = lambda: mat('china', '#e9e6df', rough=.12, coat=.5)
BLACK = lambda: mat('lacquer', '#17120f', rough=.14, coat=.6)
RED = lambda: mat('redware', '#7a1a12', rough=.16, coat=.6)
BLUE = lambda: mat('blueware', '#23395f', '#c9ccca', rough=.14, coat=.5, scale=2.5)
GREEN = lambda: mat('negi', '#5f8f2c', '#a9c069', rough=.5, sss=.2, scale=9)


def bowl(m, r=1.0, h=.62):
    turned([(r * .38, 0), (r * .42, .06), (r * .78, h * .42), (r * .97, h * .88), (r, h), (r * .965, h), (r * .93, h * .86), (r * .73, h * .42), (.001, h * .2)], m)


def plate(m, r=1.25, h=.12, sx=1.0):
    turned([(r * .6, 0), (r * .7, .02), (r, h), (r * .985, h + .02), (r * .72, .055), (.001, .05)], m, scale=(sx, 1, 1))


def fill(m, r, z):
    turned([(r, z), (.001, z + .001)], m)


def onions(n, r0, z, at=(0, 0), size=.045):
    for _ in range(n):
        a, r = R.random() * math.tau, r0 * R.random() ** .6
        put_turn([(size, 0), (size, size * .8), (size * .5, size * .8), (size * .5, 0)], GREEN(), (at[0] + r * math.cos(a), at[1] + r * math.sin(a), z + R.random() * .05),
                 (R.random() * 2.5, R.random() * 2.5, 0), n=12)


def egg(at, rot=(0, 0, 0)):
    """half an egg, soft"""
    a = ball(mat('white', '#efe4d2', '#e6cfae', rough=.25, sss=.3, scale=2), at, (.21, .27, .21), rot, 4, cut=.08)
    ball(mat('yolk', '#e07a10', '#f0a024', rough=.12, sss=.3, scale=3, coat=.4), Vector(at) + Matrix.Rotation(0, 3, 'X') @ Vector((0, 0, .02)), (.115, .14, .035), rot, 3)
    return a


def ramen(broth=('#7d3d12', '#a05a1c')):
    bowl(RED(), 1.05, .66)
    fill(mat('broth' + broth[0], *broth, rough=.06, coat=1, scale=5), .97, .53)
    noodle = mat('noodle', '#e8c878', '#d9b059', rough=.28, sss=.25, coat=.3)
    for i in range(46):
        y, a = -.62 + i * .024, R.random() * .3
        rope(noodle, [(x * .13 - .75 + R.random() * .06, y + math.sin(x * .8 + a) * .05 + (R.random() - .5) * .05, .53 + .07 * math.sin(x * .9 + i * 1.7) + .02) for x in range(12)], .021)
    pork, fat = mat('pork', '#a0623c', '#d9a987', rough=.35, sss=.25, scale=3.2, coat=.4), mat('fat', '#e6c5a6', rough=.3, sss=.3, coat=.4)
    for k, (x, y) in enumerate(((-.48, .28), (-.22, .42), (.05, .5))):
        disc(pork, (x, y, .60 + k * .035), .33, .05, (.35, .1, 0))
        put_turn([(.335, 0), (.35, .02), (.335, .055), (.31, .03)], fat, (x, y, .60 + k * .035), (.35, .1, 0))
    egg((.5, .3, .66), (.25, -.1, .4)), egg((.72, .02, .64), (.25, .1, -.2))
    for k in range(3):
        slab(mat('nori', '#0d1a10', '#142619', rough=.55, scale=30, bump=.01), (.45 + k * .1, .68 + k * .03, .85), (.42, .012, .62), (-.12, .1, -.3 + k * .06), .004)
    for k in range(9):
        slab(mat('menma', '#b9793a', '#8f5522', rough=.4, coat=.4), (-.75 + R.random() * .25, -.05 + k * .035, .62 + R.random() * .05), (.3, .05, .05), (0, .1, R.random() * .8), .012)
    onions(60, .22, .62, (.05, -.05))


def soba():
    slab(BLACK(), (0, 0, .06), (2.3, 1.6, .12), bevel=.03)
    slab(mat('bamboo', '#c9a463', '#a9813f', rough=.6, scale=20), (-.3, 0, .15), (1.5, 1.35, .04))
    n = mat('sobanoodle', '#6f5a45', '#8c7560', rough=.4, sss=.15, scale=9)
    for i in range(120):
        a, r = R.random() * math.tau, .52 * R.random() ** .5
        x, y, z = -.3 + r * math.cos(a), r * math.sin(a) * .85, .2 + .28 * (1 - r / .55) * R.random()
        w = R.random() * math.tau
        rope(n, [(x + math.cos(w + t * 1.1) * .17, y + math.sin(w + t * 1.1) * .15, z + .03 * math.sin(t * 3)) for t in range(6)], .017)
    for _ in range(26):
        slab(mat('nori', '#0d1a10', '#142619', rough=.55, scale=30), (-.3 + R.gauss(0, .15), R.gauss(0, .13), .5 + R.random() * .06), (.17, .02, .006), (R.random(), R.random(), R.random() * 3), .002)
    turned([(.2, .12), (.26, .3), (.28, .55), (.26, .55), (.22, .3), (.001, .2)], BLUE(), at=(.85, .1, 0))
    turned([(.25, .46), (.001, .461)], mat('tsuyu', '#2a1206', rough=.05, coat=1), at=(.85, .1, 0))


def rice(x, y, z, r, h, seed=0):
    ball(mat('rice', '#efece2', '#ddd8ca', rough=.45, sss=.35, scale=26, bump=.05), (x, y, z), (r, r, h), sub=5, rough=.035)


def curry():
    plate(WHITE(), 1.25, .16, 1.15)
    rice(-.5, .05, .08, .62, .3)
    turned([(.72, .1), (.66, .15), (.4, .19), (.001, .2)], mat('roux', '#5a2a0a', '#7c3e10', rough=.12, coat=.8, scale=4, bump=.02), at=(.45, -.05, 0), scale=(1.05, 1.1, 1))
    for _ in range(7):
        slab(mat('carrot', '#d4611a', '#e88033', rough=.3, coat=.5) if R.random() < .5 else mat('potato', '#dfb45c', '#c79a3e', rough=.35, coat=.4), (.45 + R.uniform(-.4, .4), R.uniform(-.45, .35), .22),
             (.2, .17, .14), (R.random(), R.random(), R.random() * 3), .04)
    crust = mat('crust', '#b56a24', '#e0a452', rough=.65, scale=14, bump=.1)
    for k in range(5):
        slab(crust, (-.33 + k * .17, .18 + k * .01, .36), (.15, .62, .16), (0, .22, -.1), .05)
        slab(mat('meat', '#d9b08c', '#c29672', rough=.5, scale=5), (-.262 + k * .17, .18 + k * .01, .355), (.012, .54, .1), (0, .22, -.1), .005)
    for _ in range(18):
        ball(mat('pickle', '#a81e12', '#c23a1a', rough=.3, coat=.5), (-1 + R.gauss(0, .06), -.35 + R.gauss(0, .08), .2 + R.random() * .05), (.05, .02, .02), (0, 0, R.random() * 3), 1)


def gyoza():
    plate(WHITE(), 1.25, .1, 1.2)
    skin = mat('skin', '#e6cda0', '#d8b57c', rough=.3, sss=.3, coat=.4, scale=3)
    for k in range(6):
        x = -.72 + k * .29
        ball(skin, (x, 0, .2), (.16, .52, .19), (.0, 0, .06), 4)
        ball(mat('fried', '#8a4512', '#c47a2c', rough=.35, scale=7, bump=.02, coat=.4), (x, -.03, .29), (.145, .47, .13), (0, 0, .06), 4)
        for j in range(7):
            ball(skin, (x + .02, -.42 + j * .14, .36 - abs(j - 3) * .035), (.03, .055, .07), (.3, .2, .3), 2)
    onions(12, .15, .1, (.95, .35))
    turned([(.2, .05), (.3, .14), (.28, .14), (.001, .09)], WHITE(), at=(1.05, -.45, 0))
    turned([(.27, .13), (.001, .131)], mat('shoyu', '#2c0f05', rough=.05, coat=1), at=(1.05, -.45, 0))


def karaage():
    plate(BLUE(), 1.2, .14)
    c = mat('karaage', '#a0561c', '#dc9a48', rough=.5, scale=9, bump=.12, coat=.2)
    for x, y, z in ((-.45, -.1, .24), (0, -.25, .24), (.42, -.08, .24), (-.22, .25, .26), (.24, .22, .27), (-.02, .02, .55)):
        ball(c, (x, y, z), (.3 + R.random() * .05, .24 + R.random() * .05, .2 + R.random() * .04), (R.random(), R.random(), R.random() * 3), 5, .06)
    leaf = mat('leafy', '#3f7f1e', '#7fb03a', rough=.4, sss=.2, scale=4, bump=.03)
    for k in range(6):
        ball(leaf, (-.75 + k * .05, .55 - k * .07, .2), (.24, .2, .04), (R.random() - .3, R.random() - .5, R.random() * 3), 3, .12)
    ball(mat('lemon', '#e8c412', '#f0d648', rough=.35, scale=20, bump=.02, sss=.2), (.82, -.32, .2), (.2, .28, .16), (.2, -.5, .6), 4, cut=.2)


def tonkatsu():
    plate(WHITE(), 1.3, .1, 1.15)
    crust, meat = mat('crust', '#b56a24', '#e0a452', rough=.65, scale=14, bump=.1), mat('meat', '#e0bd9c', '#cfa582', rough=.45, scale=5, sss=.2)
    for k in range(7):
        slab(crust, (-.75 + k * .2, -.1, .22), (.17, .85 - abs(k - 3) * .06, .24), (0, .18, 0), .06)
        slab(meat, (-.668 + k * .2, -.1, .22), (.012, .74 - abs(k - 3) * .06, .15), (0, .18, 0), .005)
    cab = mat('cabbage', '#cfe0a0', '#e9efcf', rough=.4, sss=.35, scale=6)
    for _ in range(240):
        a, r = R.random() * math.tau, .42 * R.random() ** .5
        x, y, z = -.35 + r * math.cos(a), .62 + r * math.sin(a) * .5, .1 + .36 * (1 - r / .45) * R.random()
        w = R.random() * 6
        rope(cab, [(x + math.cos(w) * t * .05, y + math.sin(w) * t * .05, z + .03 * math.sin(t * 2 + w)) for t in range(5)], .011)
    ball(mat('tomato', '#b51a0c', '#cf3a1a', rough=.15, coat=.6), (.72, .5, .22), .17)


def gyudon():
    bowl(BLUE(), 1.0, .7)
    rice(0, 0, .56, .88, .13)
    beef = mat('beef', '#6b3a1e', '#a0683f', rough=.35, coat=.5, scale=5, bump=.03)
    for _ in range(46):
        a, r = R.random() * math.tau, .72 * R.random() ** .5
        x, y = r * math.cos(a), r * math.sin(a)
        ball(beef, (x, y, .70 + .1 * (1 - r) + R.random() * .06), (.24, .13, .025), (R.uniform(-.5, .5), R.uniform(-.5, .5), R.random() * 3), 3, .12)
    on = mat('onion', '#d9b27a', '#c08a4a', rough=.25, sss=.4, coat=.4)
    for _ in range(26):
        a, r = R.random() * math.tau, .7 * R.random() ** .5
        rope(on, [(r * math.cos(a) + math.cos(a + t * .5) * .13, r * math.sin(a) + math.sin(a + t * .5) * .13, .84) for t in range(4)], .022)
    ball(mat('yolk', '#e07a10', '#f0a024', rough=.12, sss=.3, scale=3, coat=.4), (.05, -.1, .92), (.19, .19, .13), sub=4)
    onions(30, .2, .88, (-.35, .2))


def sashimi():
    slab(BLACK(), (0, 0, .06), (2.4, 1.5, .12), bevel=.04)
    for k in range(60):
        a = R.random() * 6
        rope(mat('daikon', '#e9ebe4', rough=.3, sss=.5), [(-.8 + R.random() * 1.6 + t * .06 * math.cos(a), .35 + R.gauss(0, .1) + t * .05 * math.sin(a), .16 + R.random() * .2) for t in range(4)], .012)
    for x0, a, b in ((-.85, '#8f1220', '#b32a34'), (-.1, '#e0683a', '#f0a07a'), (.62, '#e9dcd6', '#dba9a4')):
        for k in range(5):
            slab(mat('fish' + a, a, b, rough=.2, sss=.35, coat=.6, scale=2.4), (x0 + k * .11, -.05, .3 + .02 * k), (.09, .5, .3), (.1, .55, .1), .03)
    for k in range(3):
        ball(mat('shiso', '#27501c', '#4c7a2c', rough=.5, bump=.02, scale=12), (-.95 + k * .74, .28, .36), (.2, .26, .015), (.9, .1, .2), 3)
    ball(mat('wasabi', '#8fb050', '#a3bf66', rough=.6, bump=.02, scale=20), (1.02, -.45, .19), (.11, .11, .09), sub=3)


def yakitori():
    slab(mat('plank', '#1d1a18', '#2a2623', rough=.4, scale=3), (0, 0, .05), (2.5, 1.5, .1), bevel=.03)
    for i in range(4):
        y = -.45 + i * .3
        rope(mat('stick', '#c9a66b', rough=.6), [(-1.15, y, .17), (0, y + .02, .22), (1.05, y + .03, .2)], .018)
        for k in range(5):
            m = mat('chicken', '#8a4212', '#c2762e', rough=.2, coat=.9, scale=6, bump=.05) if (k + i) % 3 else mat('leek', '#c7cf8c', '#8fa34e', rough=.3, coat=.6, scale=5)
            ball(m, (-.6 + k * .31, y + .015, .23), (.165, .125, .11), (R.random() * .5, R.random() * .4, R.random() * .5), 4, .05)


def beer():
    lager = mat('lager', '#d97e06', '#eea21c', rough=.04, coat=1, scale=1.2, sss=.35)
    lager.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value = rgb('#e08a10')
    lager.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = .35
    turned([(.40, 0), (.45, .05), (.44, 1.18), (.001, 1.19)], lager)
    foam = mat('foam', '#fbf6e8', '#efe6cf', rough=.5, sss=.4, scale=22, bump=.015, coat=.3)
    turned([(.44, 1.16), (.445, 1.46), (.42, 1.55), (.26, 1.62), (.001, 1.63)], foam)
    rope(mat('handle', '#e6d2a8', rough=.05, coat=1, sss=.4), [(.42, 0, 1.24), (.74, 0, 1.26), (.8, 0, .74), (.72, 0, .3), (.42, 0, .28)], .062)
    for _ in range(26):
        a = -1.57 + R.uniform(-1.1, 1.1)
        ball(mat('drop', '#f6e0b0', rough=.02, coat=1), (.447 * math.cos(a), .447 * math.sin(a), R.uniform(.1, 1.1)), (.012, .012, .02), sub=1)


def coffee():
    turned([(.3, 0), (.62, .06), (.68, .1), (.64, .1), (.3, .05), (.001, .05)], WHITE())
    turned([(.2, .05), (.34, .18), (.4, .46), (.375, .46), (.32, .2), (.001, .1)], WHITE())
    turned([(.37, .41), (.001, .411)], mat('coffee', '#24100a', '#4a2412', rough=.06, coat=1, scale=2))
    rope(WHITE(), [(.38, 0, .4), (.58, 0, .42), (.58, 0, .2), (.34, 0, .2)], .035)
    slab(mat('sponge', '#8a5222', '#b57a3a', rough=.7, scale=18, bump=.03), (1.05, .15, .27), (.7, .42, .36), (0, 0, -.35), .03)
    slab(mat('cream', '#efe6d4', rough=.35, sss=.4), (1.05, .15, .5), (.72, .44, .1), (0, 0, -.35), .04)
    ball(mat('berry', '#9a1220', '#c4202c', rough=.2, coat=.6), (.95, .1, .62), (.12, .12, .13), sub=3)
    turned([(.35, .02), (.72, .07), (.76, .11), (.7, .1), (.3, .06), (.001, .06)], WHITE(), at=(1.05, .15, 0))


DISHES = dict(ramen=ramen, miso=lambda: ramen(('#a0602a', '#c98a48')), soba=soba, curry=curry, gyoza=gyoza, karaage=karaage, tonkatsu=tonkatsu, gyudon=gyudon, sashimi=sashimi, yakitori=yakitori, beer=beer, coffee=coffee)
# name: what the camera looks at, how far it stands, how high it looks from (degrees)
AIM = {'beer': ((0, 0, .75), 5.4, 12), 'coffee': ((.42, .05, .2), 5.2, 32)}

for name, make in DISHES.items():
    if ONLY and name not in ONLY:
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear()
    R.seed(name)
    make()
    s = bpy.context.scene
    s.render.engine, s.cycles.samples, s.cycles.use_denoising, s.cycles.max_bounces = 'CYCLES', SPP, True, 8
    s.render.film_transparent, s.render.resolution_x, s.render.resolution_y = True, PX, PX
    s.render.image_settings.color_mode = 'RGBA'
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = 'AgX - Punchy'
    s.view_settings.exposure = .55
    w = s.world = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value, w.node_tree.nodes['Background'].inputs[1].default_value = (1, .96, .9, 1), .55
    for at, e, size, c in (((-2.5, 3, 4), 420, 2.4, (1, .93, .82)), ((3.5, -1.5, 3), 120, 2, (1, .97, .92)), ((-3, -3, 2), 60, 2, (.95, .97, 1))):
        l = bpy.data.lights.new('l', 'AREA')
        l.energy, l.size, l.color = e, size, c
        o = bpy.data.objects.new('l', l)
        o.location = at
        o.rotation_euler = (Vector((0, 0, .3)) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
        s.collection.objects.link(o)
    aim, far, up = AIM.get(name, ((0, 0, .2), 5.6, 38))
    cam = bpy.data.cameras.new('c')
    cam.lens = 60
    o = bpy.data.objects.new('c', cam)
    a = math.radians(up)
    o.location = (aim[0], aim[1] - far * math.cos(a), aim[2] + far * math.sin(a))
    o.rotation_euler = (math.pi / 2 - a, 0, 0)
    s.collection.objects.link(o)
    s.camera = o
    s.render.filepath = '%s/%s.png' % (OUT, name)
    bpy.ops.render.render(write_still=True)
    print('DISH', name, flush=True)

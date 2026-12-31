"""Render the E233 for comparison with the photographs, using only original geometry.
Use blender -t 4 -b --factory-startup --python-exit-code 1 -P .../render.py --
--variant chuo --dir ... --shots p00,p06,p08,screen,cab [--src <stock tools/blender>]
"""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
here = Path(__file__).resolve().parent
sys.path.insert(0, str(here))
import clicks

args = sys.argv[sys.argv.index('--') + 1:]


def arg(flag, default=None):
    return args[args.index(flag) + 1] if flag in args else default


sys.path.insert(0, arg('--src', str(here.parents[1])))
import e233 as E
if hasattr(E, 'car_meshes'):
    E.main()  # The archived builder instead runs on import.
import showcase as S
import train_kit as K

VIEWS = {
    'screen': ((-1.7, 2.35, 13.4), (-.05, 2.70, 9.70), 37),
    'blade': ((1.62, 2.21, 11.55), (.40, 2.26, 9.72), 43),
    'lamp': ((-1.43, 3.06, 10.92), (-.798, 3.32, 9.56), 70),
    'lower': ((-1.34, .82, 12.44), (0, .913, 9.74), 30),
    'rear': ((1.82, .61, -52.39), (0., .71, -49.74), 34),
    'slots': ((1.37, .90, 11.27), (.91, .56, 9.74), 55),
    'step': ((4.6, 1.29, 5.75), (1.42, 1.66, 6.09), 41),
    'gap': ((4.80, 1.52, -9.5), (1.1, 1.7, -10.), 25),
    'jumper': ((3.45, .75, -10.93), (.85, .90, -10.), 38),
    'windows': ((5.58, 2.77, 1.17), (1.475, 2.22, .49), 37),
    'crew': ((-4.59, 2.18, 7.89), (-1.47, 2.12, 8.15), 36),
    'cab': ((-8.32, 2.45, 9.33), (-1.36, 2.04, 6.24), 30),
    'corner': ((-3.61, 2.56, 12.74), (-.7, 1.89, 9.6), 29),
    'roof': ((1.92, 5.49, 12.38), (0, 3.29, 8.91), 40),
    **E.VIEWS_T,
}


def lights(active):
    S.headlamps(active == 'head', material='e3_head')
    if tail := bpy.data.materials.get('e3_tail'):
        p = tail.node_tree.nodes.get('Principled BSDF')
        p.inputs['Emission Color'].default_value = (1, .01, .006, 1)
        p.inputs['Emission Strength'].default_value = 12 if active == 'tail' else 0


def photo(key, path, samples, width):
    if key in clicks.SIDE_FRAME:
        x, y, w, h = clicks.SIDE_FRAME[key]
        key = 'p'+key[1:]
    else:
        x, y, w, _ = clicks.CROP[key]
        h = clicks.HEIGHT[key]
    a, b, z, yaw, pitch, roll, f, (W, H) = solved[key]
    rear = key in ('p01', 'p03', 'p04', 'p06', 'p07', 'p11')
    if rear:
        a, z, yaw = -a, -40 - z, yaw + math.pi
    d = Vector((math.sin(yaw) * math.cos(pitch), math.sin(pitch), math.cos(yaw) * math.cos(pitch)))
    r = d.cross(Vector((0, 1, 0))).normalized()
    u = r.cross(d)
    co, si = math.cos(roll), math.sin(roll)
    cam = sc.camera
    cam.location = K.B(a, b, z)
    cam.rotation_euler = Matrix((K.B(*(co*r + si*u)), K.B(*(co*u - si*r)), K.B(*-d))).transposed().to_euler()
    cam.data.sensor_fit = 'HORIZONTAL'
    cam.data.lens = f * cam.data.sensor_width / w
    cam.data.shift_x = (x + w/2 - W/2) / w
    cam.data.shift_y = (H/2 - y - h/2) / w
    S.light_from((a, b, z), Vector((a, b, z)) + d, 35)
    lights('tail' if key in ('p06', 'p07', 'p10', 'p11') else 'head')
    sc.cycles.samples = samples
    sc.render.resolution_x, sc.render.resolution_y = width, round(width * h / w)
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)

S.scene()
for name in ('rails', 'railheads'):
    if rail := bpy.data.objects.get(name):
        for vertex in rail.data.vertices:
            vertex.co.x += -.184 if vertex.co.x > 0 else .184
sc = bpy.context.scene
sc.render.threads_mode = 'FIXED'
sc.render.threads = 4
# Cycles ignores the material backface flag that glTF/three use. Honour it for these checks.
if (glass := bpy.data.materials.get('e3_cab_glass')) and glass.use_backface_culling:
    nt = glass.node_tree
    alpha = nt.nodes['Principled BSDF'].inputs['Alpha']
    mask = nt.nodes.new('ShaderNodeMath')
    mask.operation = 'SUBTRACT'
    mask.inputs[0].default_value = alpha.default_value
    nt.links.new(nt.nodes.new('ShaderNodeNewGeometry').outputs['Backfacing'], mask.inputs[1])
    mask.use_clamp = True
    nt.links.new(mask.outputs[0], alpha)
solved = json.loads((here / 'solved/cams.json').read_text())['cams']
out = Path(arg('--dir'))
out.mkdir(parents=True, exist_ok=True)
for name in arg('--shots', 'head').split(','):
    path = str(out / (name + '.png'))
    if name in clicks.SIDE_FRAME:
        photo(name, path, E.SAMPLES, E.SIZE[0])
    elif name in solved:
        photo(name, path, E.SAMPLES, E.SIZE[1])
    else:
        sc.camera.data.sensor_fit = 'AUTO'
        sc.camera.data.shift_x = sc.camera.data.shift_y = 0
        lights('head' if name in ('head', 'front34') else '')
        S.render(VIEWS[name], path, size=E.SIZE, samples=E.SAMPLES)

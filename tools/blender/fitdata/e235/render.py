"""Blender -t 4 -b --factory-startup --python-exit-code 1 -P .../render.py --
--variant yamanote --dir ... --shots p11,p07,p01,p04,p05,glass,gap [--src <stock tools/blender>]
The input pictures stay outside Blender. Crop coordinates are in original source pixels.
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
# An optional second rendering of g05 uses the interpolated wire height.
# It is never saved to the GLB and never used for the ordinary comparison.
if arg('--at-contact'):
    assert arg('--shots') == 'g05' and not arg('--standard') and not arg('--out') and not arg('--src')
    sys.path.insert(0,str(here.parents[1]/'parts'))
    import e235_roof
    from functools import partial
    e235_roof.pantograph = partial(e235_roof.pantograph, height=float(arg('--at-contact')))
import e235 as E  # constructs the consist with --variant, optionally writes --out
import showcase as S
import train_kit as K

HEIGHTS = dict(p11=2570, p07=2600, p15=2340, p13=1455, p19=1900, p01=1870, p04=824, p05=1150)
VIEWS = {
    'glass': ((-1.32, 2.53, 13.2), (-.02, 2.69, 9.65), 38),
    'blade': ((1.92, 2.48, 11.51), (.43, 2.34, 9.75), 46),
    'cells': ((-.49, 3.23, 11.43), (-.805, 3.32, 9.76), 66),
    'shelf': ((-1.85, .82, 12.65), (0, 1.1, 9.8), 36),
    'electric': ((-1.49, .67, -52.98), (0, .65, -49.8), 43),
    'step': ((4.38, 1.12, 5.36), (1.42, 1.68, 6.19), 42),
    'gap': ((5.12, 1.77, -9.5), (1.32, 1.72, -10.), 24),
    'jumper': ((3.23, .7, -10.54), (.885, 1.05, -10.), 40),
    'windows': ((5.58, 2.77, 1.17), (1.475, 2.22, .49), 37),
    'end': ((-3.61, 2.56, 12.74), (-.7, 1.89, 9.6), 29),
}


def photo(key, path, samples, width):
    x, y, w, _ = clicks.CROP[key]
    h = HEIGHTS[key]
    a, b, z, yaw, pitch, roll, f, (W, H) = solved[key]
    rear = key in ('p13', 'p19', 'p04')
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
    E.lamps('rear34' if key in ('p04', 'p19') else 'head')
    sc.cycles.samples = samples
    sc.render.resolution_x, sc.render.resolution_y = width, round(width * h / w)
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


S.scene()
E.narrow_gauge()
sc = bpy.context.scene
sc.render.threads = 4
# Cycles ignores the material backface flag that glTF/three use. Honour it for these checks.
if (glass := bpy.data.materials.get('e_cab_glass')) and glass.use_backface_culling:
    nt = glass.node_tree
    alpha = nt.nodes['Principled BSDF'].inputs['Alpha']
    mask = nt.nodes.new('ShaderNodeMath')
    mask.operation = 'SUBTRACT'
    mask.inputs[0].default_value = alpha.default_value
    nt.links.new(nt.nodes.new('ShaderNodeNewGeometry').outputs['Backfacing'], mask.inputs[1])
    mask.use_clamp = True
    nt.links.new(mask.outputs[0], alpha)
solved = json.loads((here / 'solved/cams.json').read_text())['cams']
gear_data = json.loads((here/'gear/cams.json').read_text())
out = Path(arg('--dir'))
out.mkdir(parents=True, exist_ok=True)
stock = set(arg('--standard', '').split(',')) - {''}
for name in list(filter(None, arg('--shots', 'p11').split(','))) + sorted(stock):
    path = str(out / (name + '.png'))
    if name.startswith('strip_'):
        x, y, w, h = clicks.STRIP[name[6:]]
        z = (clicks.SCAN_X-x-w/2)/clicks.SCAN_PPZ
        height = 1.155 + (clicks.SCAN_Y-y-h/2)/clicks.SCAN_PPY
        cam = sc.camera
        cam.data.type = 'ORTHO'
        cam.data.sensor_fit = 'HORIZONTAL'
        cam.data.ortho_scale = w/clicks.SCAN_PPZ
        cam.data.shift_x = cam.data.shift_y = 0
        sc.render.pixel_aspect_x = clicks.SCAN_PPY/clicks.SCAN_PPZ
        eye, at = (16., height, z), (0., height, z)
        cam.location = K.B(*eye)
        cam.rotation_euler = (K.B(*at)-K.B(*eye)).to_track_quat('-Z', 'Y').to_euler()
        S.light_from(eye, at, 35)
        sc.cycles.samples = E.SAMPLES
        scale = max(E.SIZE)/max(w,h)
        sc.render.resolution_x = round(w*scale)
        sc.render.resolution_y = round(h*scale)
        sc.render.filepath = path
        bpy.ops.render.render(write_still=True)
        cam.data.type = 'PERSP'
        sc.render.pixel_aspect_x = 1
    elif name in gear_data:
        from gear.views import set_camera
        eye, at = set_camera(K, sc, gear_data[name], name, max(E.SIZE))
        S.light_from(eye, at, 35)
        E.lamps(name)
        sc.cycles.samples = E.SAMPLES
        sc.render.filepath = path
        bpy.ops.render.render(write_still=True)
        sc.camera.data.type = 'PERSP'
        sc.render.pixel_aspect_x = sc.render.pixel_aspect_y = 1.
    elif name in solved:
        photo(name, path, E.SAMPLES, E.SIZE[1])
    else:
        sc.camera.data.sensor_fit = 'AUTO'
        sc.camera.data.shift_x = sc.camera.data.shift_y = 0
        E.lamps(name)
        size, samples = ((1280, 720), 12) if name in stock else (E.SIZE, E.SAMPLES)
        S.render(VIEWS.get(name) or E.VIEW_SET[name], path, size=size, samples=samples)

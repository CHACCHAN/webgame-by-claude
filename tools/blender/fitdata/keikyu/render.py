"""Render the New 1000 for comparison with the photographs, using only original geometry.
Use blender -t 4 -b --factory-startup --python-exit-code 1 -P .../render.py --
--dir ... --shots k00,k06,k08,screen,crew [--src <stock tools/blender>]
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
import sides

args = sys.argv[sys.argv.index('--') + 1:]


def arg(flag, default=None):
    return args[args.index(flag) + 1] if flag in args else default


sys.path.insert(0, arg('--src', str(here.parents[1])))
import keikyu1000 as E
prefix = 'kb_'
import showcase as S
import train_kit as K

VIEWS = {
    'head': ((0., 2., 22.4), (0., 1.96, 8.6), 76),
    'front34': ((-5.2, 1.53, 13.71), (0., 1.96, 6.88), 38),
    'screen': ((-1.70, 2.35, 12.6), (-.05, 2.70, 8.55), 38),
    'driver': ((1.18, 2.67, 10.84), (.37, 2.36, 7.74), 52),
    'pilot': ((-1.34, .82, 11.2), (0., .815, 8.6), 30),
    'cover': ((1.80, 2.15, 9.77), (.61, 1.84, 8.66), 54),
    'number': ((-1.72, 1.37, 10.63), (-.8, 1.53, 8.59), 55),
    'under': ((1.63, .36, 10.52), (.14, .87, 8.51), 48),
    'tail': ((-.49, 1.24, -46.41), (-.86, 1.36, -44.65), 66),
    'lamp': ((-1.28, 3.04, 10.12), (-.83, 3.19, 8.32), 70),
    'step': ((4.27, 1.29, 5.71), (1.42, 1.57, 5.3), 42),
    'windows': ((5.58, 2.77, 3.35), (1.4, 2.22, 2.6), 37),
    'crew': ((-4.70, 2.18, 7.98), (-1.39, 2.07, 7.07), 36),
    'gap': ((4.80, 1.52, -8.5), (1.1, 1.7, -9.), 25),
    'jumper': ((3.45, .75, -9.36), (.85, .90, -9.), 38),
    'roof': ((1.92, 5.49, 11.28), (0, 3.29, 7.81), 40),
    'flank': ((10.9, 2.43, -13.), (1.38, 1.85, -13.74), 30),
    'rear': ((1.82, .61, -47.39), (0., .71, -44.74), 34),
    'radio': ((2.65, 5.3, 9.4), (-0.1, 3.79, 6.2), 36),
    'vent': ((-2.11, 5.15, 4.2), (-0.16, 3.76, 3.58), 36),
    'cu': ((3.32, 5.66, 3.36), (0, 3.75, -0.42), 32),
    'guide': ((2.02, 5.52, -3.1), (0.15, 3.82, -1.31), 42),
    'pan': ((4, 4.62, -11.96), (0, 4.25, -11.28), 41),
    'wire': ((-2.84, 5.73, -27.72), (0, 3.8, -24.96), 31),
    'motor': ((4.73, 1.15, 7.4), (1, 0.62, 6.3), 30),
    'springs': ((2.77, 0.69, 4.02), (1.04, 0.46, 4.98), 57),
    'bracket': ((-2.97, 0.52, -11.55), (-1.19, 0.63, -11.98), 49),
    'power': ((5.22, 0.79, 1.47), (1.14, 0.58, 0.55), 33),
    'battery': ((5.74, 0.71, -18.42), (1.16, 0.57, -18.05), 28),
    'equipment': ((-6.84, 1.08, -34.53), (-1.17, 0.59, -36.51), 22),
}


def lights(active):
    S.headlamps(active == 'head', material=prefix+'lamp')
    if tail := bpy.data.materials.get(prefix+'tail'):
        p = tail.node_tree.nodes.get('Principled BSDF')
        p.inputs['Emission Color'].default_value = (1, .01, .006, 1)
        p.inputs['Emission Strength'].default_value = 12 if active == 'tail' else 0


def equipment(key, path, samples):
    """Separate views of the mountain side. Approximate scale at the
    equipment face, not a camera fit to the cab or the whole car.
    For the bogie the two journal centres are the scale reference.
    """
    distance, centre_y, z, scale, x = {
        # distance to plane, height, longitudinal centre, pixels/m, plane
        'bg00': (5.7, .629, .846, (1310-119)/3.347*(4000/1400), -1.233),
        'bg01': (4.8, .638, -18+1.254, (967-26)/2.9, -1.255),
        'bg02': (3.1, .456, -2.304, (711-132)/1.45, -1.234),
        'bg03': (2.5, .484, -6., (1285-285)/2.1*(3360/1570), -1.182)
    }[key]
    _,_,w,h = clicks.frame(key)
    size = min(1600, w)
    lights('')
    lens = distance * scale / w * 36
    sc.camera.data.sensor_fit = 'HORIZONTAL'
    S.render(((x-distance, centre_y, z), (x, centre_y, z), lens), path,
             size=(size, round(size*h/w)), samples=samples, sun_offset=21.)


def profile(key, path, samples):
    """Approximate the side scans by orthographic elevation. Reproduce
    axle pitch and step height separately. 'a' is the same side of the
    consist for the two motors and the trailer. Car 2 faces backwards.
    """
    side, axes, _, (top, step), *_ = sides.CARS[key]
    W, H = clicks.SIZE[key]
    sx = (sum(axes[2:])-sum(axes[:2]))/24
    sy = (step-top)/1.85
    cx = sum(axes)/4
    car = 2 if key.startswith(('c1404','c1024')) else 1 if key.startswith(('c1018','c1023')) else 0
    sign = -1 if key.endswith('a') else 1
    if car != 1:
        assert side == (-sign if car == 2 else sign)
    z = -18*car + sign*(W/2-cx)/sx
    y = 1.14+(step-H/2)/sy
    eye, centre = (-sign*21., y, z), (0., y, z)
    lights('')
    cam = sc.camera.data
    cam.type, cam.sensor_fit = 'ORTHO', 'HORIZONTAL'
    cam.ortho_scale = W/sx
    sc.render.pixel_aspect_y = max(1., sx/sy)
    sc.render.pixel_aspect_x = max(1., sy/sx)
    try:
        S.render((eye, centre, 55), path, size=(W, H), samples=samples)
    finally:
        cam.type = 'PERSP'
        sc.render.pixel_aspect_x = sc.render.pixel_aspect_y = 1.


def photo(key, path, samples, width):
    x, y, w, h = clicks.frame(key)
    key = key.lstrip('s')
    a, b, z, yaw, pitch, roll, f, (W, H) = solved[key]
    rear = key in ('k04', 'k05', 'k08', 'k09', 'k12', 'k13')
    if rear:
        a, z, yaw = -a, -36 - z, yaw + math.pi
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
    lights('tail' if key in ('k05', 'k08', 'k13') else '' if key in ('k04', 'k12') else 'head')
    sc.cycles.samples = samples
    sc.render.resolution_x, sc.render.resolution_y = width, round(width * h / w)
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)

S.scene()
sc = bpy.context.scene
sc.render.threads_mode = 'FIXED'
sc.render.threads = 4
# Cycles ignores the material backface flag that glTF/three use. Honour it for these checks.
if (glass := bpy.data.materials.get(prefix+'cab_glass')) and glass.use_backface_culling:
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
    sc.camera.data.shift_x = sc.camera.data.shift_y = 0
    if name in clicks.HARDWARE:
        equipment(name, path, E.SAMPLES)
    elif name in sides.CARS:
        profile(name, path, E.SAMPLES)
    elif name.startswith('s') and name[1:] in solved:
        # A narrow side crop can exceed 3,000 px in height. Keep the
        # same angular framing and cap the working set for both versions.
        _, _, w, h = clicks.frame(name)
        photo(name, path, E.SAMPLES, min(E.SIZE[1], int(E.SIZE[0] * w / h)))
    elif name in solved:
        photo(name, path, E.SAMPLES, E.SIZE[1])
    else:
        sc.camera.data.sensor_fit = 'AUTO'
        lights('head' if name in ('head', 'front34') else 'tail' if name == 'tail' else '')
        S.render(VIEWS[name], path, size=E.SIZE, samples=E.SAMPLES)

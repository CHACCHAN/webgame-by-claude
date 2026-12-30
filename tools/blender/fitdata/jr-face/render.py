"""Original meshes only. --variant musashino|sobu|joban|tozai|kinkou|boso|nambu
--dir output --shots head,corner,j00 [--src OLD/tools/blender] [--size 1200x750] [--samples 12].
Camera parameters use the game frame and native pixels. See README.md.
"""
import argparse
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
here = Path(__file__).resolve().parent
parser = argparse.ArgumentParser()
parser.add_argument('--variant', required=True)
parser.add_argument('--src', type=Path, default=here.parents[1])
parser.add_argument('--dir', type=Path, required=True)
parser.add_argument('--shots', default='head,corner')
parser.add_argument('--size', default='1200x750')
parser.add_argument('--samples', type=int, default=12)
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
args.dir.mkdir(parents=True, exist_ok=True)
sys.path[:0] = [str(args.src), str(args.src / 'parts')]
if args.variant == 'kinkou':
    from e231_kinkou_build import build
    build()
    prefix = 'kn_'
elif args.variant in ('nambu', 'boso'):
    import jr209  # importing builds all three cars
    prefix = 'j9_'
else:
    import e231
    prefix = 'ek_'
import showcase as S
import train_kit as K

VIEWS = {
    'head': ((0., 2.12, 26.), (0., 1.99, 9.8), 86),
    'corner': ((-4.0, 2.44, 15.28), (-.31, 1.86, 8.2), 35),
    'screen': ((1.65, 2.45, 13.16), (.05, 2.68, 9.7), 37),
    'blade': ((-1.39, 2.31, 11.26), (-.32, 2.35, 9.72), 37),
    'lamp': ((1.45, 1.45, 10.87), (.84, 1.42, 9.75), 43),
    'upper': ((-1.41, 3.07, 10.94), (-.70, 3.25, 9.62), 44),
    'skirt': ((-1.36, .84, 12.33), (0., .897, 9.74), 31),
    'coupler': ((.68, .70, 10.9), (-.01, .808, 9.94), 39),
    'rear': ((1.91, .61, -52.57), (0., .78, -49.74), 34),
    'step': ((4.73, 1.33, 5.75), (1.42, 1.72, 6.4), 40),
    'gap': ((4.89, 1.61, -9.43), (1.1, 1.71, -10.), 25),
    'jumper': ((3.52, .79, -10.93), (.85, .89, -10.), 38),
    'windows': ((5.05, 2.67, 1.25), (1.475, 2.24, .57), 37),
    'crew': ((-4.72, 2.16, 7.89), (-1.47, 2.12, 8.33), 36),
    'cab': ((-8.32, 2.45, 9.33), (-1.36, 2.04, 6.24), 30),
    'roofbox': ((4.32, 6.08, 1.96), (0., 3.97, -.52), 36),
    'bogie': ((4.76, .63, 7.62), (.54, .505, 6.9), 36),
    'floor': ((-4.77, .59, -2.11), (-1.05, .56, -2.40), 37),
    'inverter': ((4.89, .54, -20.41), (1.12, .59, -20.88), 39),
    'roof': ((1.92, 5.49, 12.38), (0., 3.29, 8.91), 40),
}


def lamps(mode):
    S.headlamps(mode == 'head', material=prefix + ('head' if prefix == 'j9_' else 'lamp'))
    if tail := bpy.data.materials.get(prefix + 'tail'):
        node = tail.node_tree.nodes.get('Principled BSDF')
        node.inputs['Emission Color'].default_value = (1, .01, .006, 1)
        node.inputs['Emission Strength'].default_value = 12 if mode == 'tail' else 0


def photo(key, path):
    frame = json.loads((here / 'cameras.json').read_text())[key]
    assert frame['variant'] == args.variant
    x, y, w, h = frame['crop']
    a, b, z, yaw, pitch, roll, f, (W, H) = frame['camera']
    if frame.get('rear'):
        a, z, yaw = -a, -40 - z, yaw + math.pi
    d = Vector((math.sin(yaw) * math.cos(pitch), math.sin(pitch), math.cos(yaw) * math.cos(pitch)))
    r = d.cross(Vector((0, 1, 0))).normalized()
    u = r.cross(d)
    co, si = math.cos(roll), math.sin(roll)
    cam = scene.camera
    cam.location = K.B(a, b, z)
    cam.rotation_euler = Matrix((K.B(*(co*r + si*u)), K.B(*(co*u - si*r)), K.B(*-d))).transposed().to_euler()
    cam.data.sensor_fit = 'HORIZONTAL'
    cam.data.lens = f * cam.data.sensor_width / w
    cam.data.shift_x = (x + w/2 - W/2) / w
    cam.data.shift_y = (H/2 - y - h/2) / w
    S.light_from((a, b, z), Vector((a, b, z)) + d, 35)
    lamps(frame.get('lamps'))
    scene.cycles.samples = args.samples
    scale = min(size[0] / w, size[1] / h)
    scene.render.resolution_x, scene.render.resolution_y = round(w * scale), round(h * scale)
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


S.scene()
# Showcase uses standard gauge. Move both rails in to suit the JR running gear.
for name in ('rails', 'railheads'):
    if rail := bpy.data.objects.get(name):
        for vertex in rail.data.vertices:
            vertex.co.x += -.184 if vertex.co.x > 0 else .184
scene = bpy.context.scene
scene.render.threads_mode = 'FIXED'
scene.render.threads = 4
# Match the outward/inward faces of the glass as drawn by the game.
for suffix in ('cab_glass', 'cover'):
    glass = bpy.data.materials.get(prefix+suffix)
    if not glass or not glass.use_backface_culling:
        continue
    nt = glass.node_tree
    alpha = nt.nodes['Principled BSDF'].inputs['Alpha']
    mask = nt.nodes.new('ShaderNodeMath')
    mask.operation = 'SUBTRACT'
    mask.inputs[0].default_value = alpha.default_value
    nt.links.new(nt.nodes.new('ShaderNodeNewGeometry').outputs['Backfacing'], mask.inputs[1])
    mask.use_clamp = True
    nt.links.new(mask.outputs[0], alpha)
size = tuple(int(t) for t in args.size.split('x'))
for name in args.shots.split(','):
    path = str(args.dir / (name + '.png'))
    if name in VIEWS:
        scene.camera.data.sensor_fit = 'AUTO'
        scene.camera.data.shift_x = scene.camera.data.shift_y = 0
        lamps('head' if name in ('head', 'corner') else '')
        S.render(VIEWS[name], path, size=size, samples=args.samples)
    else:
        photo(name, path)

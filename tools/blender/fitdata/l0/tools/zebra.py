"""Inspect the reflected lines on the L0 shell, without trim or livery.

blender -b -t 4 --factory-startup --python-exit-code 1 -P tools/zebra.py -- BLENDER_SOURCE OUT [SHAPE.json]
"""
import json
import math
import sys
from pathlib import Path

import bpy

src, dest, *shape = sys.argv[sys.argv.index('--') + 1:]
sys.dont_write_bytecode = True
sys.path[:0] = [src, str(Path(src)/'parts')]

import train_kit as K
import body_n1000 as BD
import l0_body as LB
import l0_shape as S

if shape:
    S.load_shape(json.loads(Path(shape[0]).read_text()))
K.clear_scene()
body = BD.UVPart('car0_body', sharp=40.)
shell = LB.Shell('end')
shell.build(body)
mat = K.Materials().add('check', '#ffffff')
nodes = mat.node_tree.nodes
links = mat.node_tree.links
geo = nodes.new('ShaderNodeNewGeometry')
ref = nodes.new('ShaderNodeVectorMath')
ref.operation = 'REFLECT'
links.new(geo.outputs['Incoming'], ref.inputs[0])
links.new(geo.outputs['Normal'], ref.inputs[1])
dot = nodes.new('ShaderNodeVectorMath')
dot.operation = 'DOT_PRODUCT'
links.new(ref.outputs[0], dot.inputs[0])
val = dot.outputs['Value']
for op, v in [('MULTIPLY', 9 * math.pi), ('SINE', 0.), ('MULTIPLY', 2.8),
              ('ADD', .5), ('MAXIMUM', .012), ('MINIMUM', .77)]:
    node = nodes.new('ShaderNodeMath')
    node.operation = op
    links.new(val, node.inputs[0])
    node.inputs[1].default_value = v
    val = node.outputs[0]
emit = nodes.new('ShaderNodeEmission')
links.new(val, emit.inputs['Color'])
links.new(emit.outputs[0], nodes.get('Material Output').inputs['Surface'])
body.build(K.car_empty('car0'), {LB.P + k: mat for k in ('body', 'end')})

scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.render.threads_mode = 'FIXED'
scene.render.threads = 4
scene.cycles.use_denoising = False
scene.cycles.samples = 4
scene.cycles.max_bounces = 0
scene.view_settings.view_transform = 'Standard'
scene.render.resolution_x, scene.render.resolution_y = 960, 540
scene.render.resolution_percentage = 100
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
scene.collection.objects.link(cam)
scene.camera = cam
Path(dest).mkdir(parents=True, exist_ok=True)
for name, eye, at, lens, axis in [
        ('tip', (1., 1.48, 29.), (0., .91, 20.1), 95, (1., .1, 0.)),
        ('turn', (5., 2.12, 25.), (.1, .96, 19.62), 57, (.06, 1., .2)),
        ('shoulder', (-4., 1.4, 19.), (-.5, 1., 18.83), 31, (.02, 1., .2)),
        ('rise', (5., 4., 25.), (0., 1.92, 11.), 48, (0., 1., .4))]:
    dot.inputs[1].default_value = K.B(*axis).normalized()
    cam.location = K.B(*eye)
    cam.rotation_euler = (K.B(*at) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = lens
    scene.render.filepath = str(Path(dest) / f'{name}.png')
    bpy.ops.render.render(write_still=True)

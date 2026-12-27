"""Paired close views of the driver in a representative right-hand-drive seat.
blender -t 4 -b --factory-startup --python-exit-code 1 -P driver_review.py -- <folder>
"""
import math
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import car_common as CC
import driver
import fitkit
import hayate_kit
import panelkit


def fixture():
    soup = panelkit.Soup()
    seat = (-.37, .230, -.720, .165, 20.)
    wheel = ((-.370, .765, .000), 25., .186)
    m = hayate_kit.Mesh('cab')
    CC.seat(m, *seat[:3], width=.50, length=.52, h=seat[3], back=.56, recline=seat[4], headrest='bucket', bolster=1.25)
    CC.steering_wheel(m, wheel[0], tilt=wheel[1], R=wheel[2])
    fitkit.add_mesh(soup, m, group='cabin', deg=45)
    driver.sit(soup, seat, wheel, 1.188)
    print('Driver triangles', sum(len(i['T']) for i in soup.items if i['node'] == 'driver'))
    return soup


def build(soup):
    looks = {**CC.SWATCHES, **driver.LOOKS}
    for it in soup.items:
        mat = it['mat']
        me = bpy.data.meshes.new(it['group'])
        me.from_pydata(panelkit.B(it['P']).tolist(), [], it['T'].tolist())
        me.shade_smooth()
        me.normals_split_custom_set_from_vertices(panelkit.B(it['N']).tolist())
        obj = bpy.data.objects.new(it['group'], me)
        bpy.context.scene.collection.objects.link(obj)
        if not bpy.data.materials.get(mat):
            colour, rough, metal = looks.get(mat, ('#777777', .6, 0))
            m = bpy.data.materials.new(mat)
            m.use_nodes = True
            p = m.node_tree.nodes.get('Principled BSDF')
            p.inputs['Base Color'].default_value = (*CC._to_lin(np.array(CC.srgb_f(colour))), 1)
            p.inputs['Roughness'].default_value = rough
            p.inputs['Metallic'].default_value = metal
        me.materials.append(bpy.data.materials[mat])


def render(folder):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build(fixture())
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = 4
    sc.cycles.samples = 9
    sc.cycles.use_denoising = True
    sc.render.resolution_x = sc.render.resolution_y = 680
    sc.world = bpy.data.worlds.new('Sky')
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes['Background']
    bg.inputs[0].default_value = (.75, .85, 1, 1)
    bg.inputs[1].default_value = .72
    light = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN'))
    light.data.energy = 3
    light.data.angle = math.radians(7)
    light.rotation_euler = (math.radians(50), 0, math.radians(-40))
    sc.collection.objects.link(light)
    cam = bpy.data.objects.new('Camera', bpy.data.cameras.new('Camera'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    views = {
        'face': ((-.62, 1.12, .35), (-.37, 1.035, -.71), 24),
        'profile': ((-1.3, 1.06, -.695), (-.37, 1.035, -.71), 24),
        'front': ((-.9, 1.15, 1.6), (-.37, .88, -.35), 40),
        'side': ((-2.3, 1., -.1), (-.37, .85, -.3), 30),
        'hands': ((-.37, 1.25, -.45), (-.37, .76, 0), 60),
    }
    for name, (eye, target, angle) in views.items():
        cam.location = Vector((eye[0], -eye[2], eye[1]))
        cam.rotation_euler = (Vector((target[0], -target[2], target[1])) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        cam.data.angle = math.radians(angle)
        sc.render.filepath = str(folder / f'driver-{name}.png')
        bpy.ops.render.render(write_still=True)


render(Path(sys.argv[sys.argv.index('--') + 1]).resolve())

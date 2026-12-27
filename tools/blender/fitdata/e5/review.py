"""Blender -t 4 -b --factory-startup -P review.py -- decoded.glb OUT 0,3,8,10,zebra
The camera is shifted, not re-aimed, to render the same crop as the reference.
Pass 'deck' for the roof in 06, 'chase' or 'roof' for the in-service views.
No photograph is read here. Put 'zebra' last as it replaces the body paint.
"""
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
import train_kit as K
import showcase as studio


def reflected_stripes(mat):
    """Emission from the direction of a perfect reflection of the incident ray."""
    nt = mat.node_tree
    nt.nodes.clear()
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    reflection = nt.nodes.new('ShaderNodeVectorMath')
    reflection.operation = 'REFLECT'
    nt.links.new(geo.outputs['Incoming'], reflection.inputs[0])
    nt.links.new(geo.outputs['Normal'], reflection.inputs[1])
    dot = nt.nodes.new('ShaderNodeVectorMath')
    dot.operation = 'DOT_PRODUCT'
    dot.inputs[1].default_value = (9., 13., 31.)
    nt.links.new(reflection.outputs[0], dot.inputs[0])
    sine = nt.nodes.new('ShaderNodeMath')
    sine.operation = 'SINE'
    nt.links.new(dot.outputs['Value'], sine.inputs[0])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (.021, .029, .043, 1.)
    ramp.color_ramp.elements[1].position = .12
    nt.links.new(sine.outputs[0], ramp.inputs[0])
    emission = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(ramp.outputs[0], emission.inputs[0])
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(emission.outputs[0], out.inputs[0])


def render_pose(sc, key, path):
    crop = 'roof_crop' if key == 'deck' else 'crop'
    if key == 'deck':
        key = '6'
    obs = json.loads((HERE/'observations.json').read_text())[key]
    c = json.loads((HERE/'bundle.json').read_text())['cameras'][key]
    w, h = obs['size']
    x, y, cw, ch = obs[crop]
    eye = c[:3]
    yaw, pitch, roll, f = c[3:]
    d = K.B(math.sin(yaw)*math.cos(pitch), math.sin(pitch), math.cos(yaw)*math.cos(pitch))
    r = d.cross(Vector((0,0,1))).normalized()
    u = r.cross(d)
    cr, sr = math.cos(roll), math.sin(roll)
    camera = sc.camera
    camera.location = K.B(*eye)
    camera.rotation_euler = Matrix((cr*r+sr*u, -sr*r+cr*u, -d)).transposed().to_euler()
    camera.data.sensor_fit = 'HORIZONTAL'
    camera.data.lens = 36*f/cw
    camera.data.shift_x = (x+(cw-w)*.5)/cw
    camera.data.shift_y = -(y+(ch-h)*.5)/cw
    studio.light_from(eye, (0.,1.5,7.), -41 if eye[0] < 0 else 41)
    sc.cycles.samples = 5
    sc.render.resolution_x, sc.render.resolution_y = cw, ch
    sc.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def main():
    src, out, poses = sys.argv[sys.argv.index('--')+1:]
    out = Path(out).resolve()
    out.mkdir(exist_ok=True, parents=True)
    K.clear_scene()
    bpy.ops.import_scene.gltf(filepath=str(Path(src).resolve()), import_pack_images=True)
    studio.scene(z0=-85, z1=45)
    sc = bpy.context.scene
    sc.render.threads = 4
    studio.headlamps(True, material='e5_lamp', strength=5.)
    views = {
        'zebra': ((6.3,5.,23.), (.15,1.55,9.5), 49),
        'low': ((4.8,1.7,18.), (0.,.95,12.), 54),
        'chase': ((0.,7.5,-6.25), (0.,2.90,6.), 37),
        'roof': ((9.,8.5,-6.), (0.,3.8,-16.), 40),
    }
    for key in poses.split(','):
        path = out / f'{key}.png'
        if key.isdigit() or key == 'deck':
            render_pose(sc, key, path)
            continue
        sc.camera.data.shift_x = sc.camera.data.shift_y = 0
        sc.camera.data.sensor_fit = 'AUTO'
        if key == 'zebra':
            reflected_stripes(bpy.data.materials['e5_body'])
        size = (1920,1080) if key == 'chase' else (1280,720)
        studio.render(views[key], str(path), size=size, samples=5)


main()

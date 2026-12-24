"""
Check pictures of one of the town's vehicles as its GLB has it (Cycles; the game's own pictures are taken with
frontend/tools/city-look.cjs): `<vehicle>.py -- --render <dir> [--views front,side,…]`
"""
import math
import os

import bmesh
import bpy
from mathutils import Vector

import prop_kit as K
from prop_kit import B

# (path traced: for the sheets; else quickly, for a look while modelling)
FINE = bool(os.environ.get('FINE'))
VIEWS = {
    # the eye (m, for a vehicle of 4.4 m), what it looks at, lens
    'front34': ((-3.9, 1.55, 5.4), (0.05, 0.72, 0.1), 52), 'rear34': ((3.9, 1.7, -5.4), (0, 0.74, -0.1), 52), 'left34': ((3.9, 1.55, 5.4), (0, 0.72, 0.1), 52),
    'side': ((13.0, 1.0, 0.0), (0, 0.86, 0), 85), 'front': ((0, 1.0, 13.0), (0, 0.86, 0), 135), 'rear': ((0, 1.0, -13.0), (0, 0.86, 0), 135),
    'top': ((0.001, 14.0, 0), (0, 0, 0), 85), 'driver': ((-1.6, 1.45, 4.4), (0, 0.8, 1.0), 42), 'nose': ((-0.9, 0.95, 4.2), (-0.35, 0.62, 2.0), 60), 'low': ((-1.7, 0.42, 3.6), (-0.55, 0.26, 1.9), 50), 'tail': ((1.0, 1.1, -4.4), (0.3, 0.75, -2.0), 60),
}


def surfaces(ob, colour, night):
    for m in ob.data.materials:
        nt = m.node_tree
        p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
        t = next(n for n in nt.nodes if n.type == 'TEX_IMAGE')
        t.image.alpha_mode = 'CHANNEL_PACKED'
        for s in ('Base Color', 'Alpha', 'Metallic', 'Roughness', 'Emission Color', 'Emission Strength'):
            for l in list(p.inputs[s].links):
                nt.links.remove(l)
        p.inputs['Alpha'].default_value = 1.0
        m.surface_render_method = 'DITHERED'
        kind = m.name.split('.')[0]
        att = nt.nodes.new('ShaderNodeVertexColor')
        att.layer_name = ob.data.color_attributes[0].name
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(att.outputs['Color'], sep.inputs[0])

        def math_(op, a, b):
            n = nt.nodes.new('ShaderNodeMath')
            n.operation = op
            for i, v in enumerate((a, b)):
                if isinstance(v, (int, float)):
                    n.inputs[i].default_value = v
                else:
                    nt.links.new(v, n.inputs[i])
            return n.outputs[0]

        if kind == 'paint':
            mix = nt.nodes.new('ShaderNodeVectorMath')
            mix.operation = 'MULTIPLY_ADD'
            mix.inputs[0].default_value = K.srgb(colour)[:3]
            nt.links.new(t.outputs['Alpha'], mix.inputs[1]), nt.links.new(t.outputs['Color'], mix.inputs[2])
            nt.links.new(mix.outputs[0], p.inputs['Base Color'])
            p.inputs['Roughness'].default_value, p.inputs['Coat Weight'].default_value, p.inputs['Coat Roughness'].default_value = 0.42, 1.0, 0.05
        else:
            nt.links.new(t.outputs['Color'], p.inputs['Base Color'])
            p.inputs['Roughness'].default_value = {'gloss': 0.06, 'matte': 0.65, 'lamp': 0.1}[kind]
        if kind == 'lamp' and night:
            geo = nt.nodes.new('ShaderNodeNewGeometry')
            pos = nt.nodes.new('ShaderNodeSeparateXYZ')
            nt.links.new(geo.outputs['Position'], pos.inputs[0])
            front = math_('LESS_THAN', pos.outputs['Y'], 0.0)
            col = nt.nodes.new('ShaderNodeMix')
            col.data_type = 'RGBA'
            nt.links.new(front, col.inputs['Factor'])
            col.inputs[6].default_value, col.inputs[7].default_value = (1.0, 0.03, 0.02, 1), (1.0, 0.93, 0.82, 1)
            nt.links.new(col.outputs[2], p.inputs['Emission Color'])
            nt.links.new(math_('MULTIPLY', math_('MULTIPLY', t.outputs['Alpha'], sep.outputs['Red']), math_('ADD', math_('MULTIPLY', front, 5.0), 1.6)), p.inputs['Emission Strength'])
        elif kind in ('gloss', 'matte'):
            nt.links.new(t.outputs['Color'], p.inputs['Emission Color'])
            glow = math_('ADD', math_('MULTIPLY', sep.outputs['Green'], 8.0 if night else 0.0), sep.outputs['Blue'])   # (`LAMPS.cabin` in TrafficView.ts)
            nt.links.new(math_('MULTIPLY', math_('MULTIPLY', math_('SUBTRACT', 1.0, t.outputs['Alpha']), glow), 3.0), p.inputs['Emission Strength'])


def scene(glb, colour, night):
    K.clear_scene()
    bpy.ops.import_scene.gltf(filepath=glb)
    ob = next(o for o in bpy.context.scene.objects if o.type == 'MESH')
    surfaces(ob, colour, night)
    sc = bpy.context.scene
    world = bpy.data.worlds.new('sky')
    sc.world, world.use_nodes = world, True
    nt = world.node_tree
    bg = nt.nodes.get('Background')
    if night:
        bg.inputs['Color'].default_value, bg.inputs['Strength'].default_value = (0.02, 0.026, 0.045, 1), 1.0
    else:
        # a pale sky over a darker horizon with a row of houses in it: something for the paint and the glass to mirror
        co, sep, ramp = nt.nodes.new('ShaderNodeTexCoord'), nt.nodes.new('ShaderNodeSeparateXYZ'), nt.nodes.new('ShaderNodeValToRGB')
        nt.links.new(co.outputs['Generated'], sep.inputs[0]), nt.links.new(sep.outputs['Z'], ramp.inputs[0]), nt.links.new(ramp.outputs[0], bg.inputs['Color'])
        e = ramp.color_ramp.elements
        e[0].position, e[0].color, e[1].position, e[1].color = 0.0, (0.1, 0.1, 0.1, 1), 1.0, (0.55, 0.68, 0.95, 1)
        for at, c in ((0.499, (0.13, 0.13, 0.13, 1)), (0.505, (0.22, 0.21, 0.2, 1)), (0.56, (0.30, 0.3, 0.3, 1)), (0.60, (0.85, 0.9, 1.0, 1))):
            q = e.new(at)
            q.color = c
        bg.inputs['Strength'].default_value = 1.0
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=60)
    me = bpy.data.meshes.new('ground')
    bm.to_mesh(me)
    me.materials.append(K.material('ground', '#3c3c3d' if night else '#6d6c69', roughness=0.85))
    sc.collection.objects.link(bpy.data.objects.new('ground', me))
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy, sun.data.angle = (0.0 if night else 2.6), math.radians(3)
    sun.rotation_euler = (math.radians(48), 0, math.radians(-150))
    sc.collection.objects.link(sun)
    if night:
        for x, y, z, p in ((-5, 7.5, 5, 700), (6, 7.5, -6, 700)):
            l = bpy.data.objects.new('l', bpy.data.lights.new('l', 'AREA'))
            l.data.energy, l.data.size, l.data.color, l.location = p, 0.6, (1.0, 0.86, 0.68), B(x, y, z)
            sc.collection.objects.link(l)
    return ob


def shoot(path, eye, at, lens, size, samples=40, night=False):
    sc = bpy.context.scene
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera, cam.location, cam.data.lens = cam, B(*eye), lens
    cam.rotation_euler = (B(*at) - B(*eye)).to_track_quat('-Z', 'Y').to_euler()
    r = sc.render
    r.threads_mode, r.threads = 'FIXED', 4
    if FINE:
        r.engine = 'CYCLES'
        sc.cycles.samples, sc.cycles.use_denoising, sc.cycles.device = samples, True, 'CPU'
    else:
        r.engine, sc.eevee.taa_render_samples = 'BLENDER_EEVEE', 32
    sc.view_settings.view_transform, sc.view_settings.exposure = 'AgX', (0.6 if night else 0.35)
    r.resolution_x, r.resolution_y = size
    r.filepath = path
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)


def views(glb, out, v, names=None, size=(960, 540)):
    os.makedirs(out, exist_ok=True)
    names = (names or 'front34,rear34,side,night,nightrear').split(',')
    long = v.design().body.c.p[:, 0].max() * 2 if not hasattr(v, 'LENGTH') else v.LENGTH
    for dark in (False, True):
        todo = [n for n in names if n.startswith('night') == dark]
        if not todo:
            continue
        ob = scene(glb, v.PAINTS[0], dark)
        high = max((ob.matrix_world @ Vector(c)).z for c in ob.bound_box)
        k = max(long / 4.4, high / 1.85)
        for n in todo:
            eye, at, lens = VIEWS[{'night': 'front34', 'nightleft': 'left34', 'nightrear': 'rear34'}.get(n, n)]
            if n in ('nose', 'driver', 'low', 'tail'):
                more = (long - 4.4) / 2 * (-1 if n == 'tail' else 1)
                eye, at = (*eye[:2], eye[2] + more), (*at[:2], at[2] + more)
            elif k > 1.2:
                # (stepped back from a long or a tall one, and looking at its middle)
                to = Vector((at[0], 0.46 * high, at[2]))
                eye, at = tuple(to + (Vector(eye) - Vector(at)) * k), to
            shoot(os.path.join(out, f'{v.NAME}_{n}.png'), eye, at, lens, size, night=dark)

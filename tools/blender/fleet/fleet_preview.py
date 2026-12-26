"""
Pictures of a vehicle straight from its parts, without the game (Cycles, a few seconds): what it is shaped like, not what it looks like
in the street. Used by `fleet.py --render <dir>`.
"""
import math

import bpy
import numpy as np

import fleet_looks as FL
import panelkit as pk


def scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 10
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 6
    sc.render.threads_mode, sc.render.threads = 'FIXED', 3
    sc.view_settings.view_transform = 'AgX'
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    sky = nt.nodes.new('ShaderNodeTexSky')
    sky.sun_elevation, sky.sun_rotation, sky.sun_intensity = math.radians(38), math.radians(215), 0.4
    nt.links.new(sky.outputs[0], nt.nodes['Background'].inputs[0])
    nt.nodes['Background'].inputs[1].default_value = 0.16
    return sc


ATLAS = [None]


def material(name, paint, printed=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    q, b = FL.L[name], m.node_tree.nodes['Principled BSDF']
    c = paint if q['paint'] else q['c']
    b.inputs['Base Color'].default_value = (*c, 1)
    b.inputs['Roughness'].default_value = q['r']
    b.inputs['Metallic'].default_value = q['m']
    if q['g'] > 0.8:
        b.inputs['Coat Weight'].default_value, b.inputs['Coat Roughness'].default_value = 1.0, 0.03
    if q['see']:
        nt = m.node_tree
        mix, tr, gl, fr, out = (nt.nodes.new(f'ShaderNode{t}') for t in ('MixShader', 'BsdfTransparent', 'BsdfGlossy', 'Fresnel', 'OutputMaterial'))
        dark, mix2 = nt.nodes.new('ShaderNodeBsdfDiffuse'), nt.nodes.new('ShaderNodeMixShader')
        dark.inputs[0].default_value = (*q['c'], 1)
        gl.inputs['Roughness'].default_value = 0.02
        fr.inputs[0].default_value = 1.5
        mix.inputs[0].default_value = q['see']
        nt.links.new(tr.outputs[0], mix.inputs[1]); nt.links.new(dark.outputs[0], mix.inputs[2])
        nt.links.new(fr.outputs[0], mix2.inputs[0]); nt.links.new(mix.outputs[0], mix2.inputs[1]); nt.links.new(gl.outputs[0], mix2.inputs[2])
        nt.links.new(mix2.outputs[0], out.inputs[0])
        nt.nodes['Material Output'].is_active_output = False
        out.is_active_output = True
    elif printed:
        nt = m.node_tree
        t, mx = nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeMix')
        t.image, t.interpolation = ATLAS[0], 'Linear'
        mx.data_type = 'RGBA'
        if q['paint'] == 2:
            nt.links.new(t.outputs[1], mx.inputs[0])
            mx.inputs[6].default_value = (*c, 1)
        else:
            mx.blend_type, mx.inputs[0].default_value, mx.inputs[6].default_value = 'MULTIPLY', 1, (*c, 1)
        nt.links.new(t.outputs[0], mx.inputs[7]); nt.links.new(mx.outputs[2], b.inputs['Base Color'])
    elif q['paint'] or name in ('piano', 'trim'):
        nt = m.node_tree
        a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'seam'
        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type, mx.blend_type = 'RGBA', 'MULTIPLY'
        mx.inputs[0].default_value, mx.inputs[6].default_value = 1, (*c, 1)
        step = nt.nodes.new('ShaderNodeMath'); step.operation, step.inputs[1].default_value = 'GREATER_THAN', 0.0023 / 0.02
        nt.links.new(a.outputs[0], step.inputs[0]); nt.links.new(step.outputs[0], mx.inputs[7]); nt.links.new(mx.outputs[2], b.inputs['Base Color'])
    return m


def build(v, paint, atlas=None):
    mats = {}
    if atlas:
        ATLAS[0] = bpy.data.images.load(atlas)
        ATLAS[0].alpha_mode = 'CHANNEL_PACKED'
    for i, it in enumerate(v.soup.items):
        P, N, T = it['P'], it['N'], it['T']
        me = bpy.data.meshes.new(f'{i}')
        me.vertices.add(len(P)); me.vertices.foreach_set('co', pk.B(P).astype(np.float32).ravel())
        me.loops.add(T.size); me.loops.foreach_set('vertex_index', T.astype(np.int32).ravel())
        me.polygons.add(len(T))
        me.polygons.foreach_set('loop_start', np.arange(0, T.size, 3, dtype=np.int32)); me.polygons.foreach_set('loop_total', np.full(len(T), 3, np.int32))
        me.polygons.foreach_set('use_smooth', np.ones(len(T), bool))
        me.update(calc_edges=True)
        c = me.color_attributes.new('seam', 'FLOAT_COLOR', 'POINT')
        d = np.clip(it['uv'][:, 2] / 0.02, 0, 1)
        c.data.foreach_set('color', np.stack([d, d, d, np.ones(len(d))], 1).astype(np.float32).ravel())
        printed = bool(atlas) and it['uv'][:, :2].max() > 0
        if printed:
            u = me.uv_layers.new(name='uv')
            q = it['uv'][T.ravel(), :2].copy()
            q[:, 1] = 1 - q[:, 1]
            u.data.foreach_set('uv', q.astype(np.float32).ravel())
        key = (it['mat'], printed)
        if key not in mats:
            mats[key] = material(it['mat'], paint, printed)
        me.materials.append(mats[key])
        me.normals_split_custom_set_from_vertices(pk.B(N).astype(np.float32).tolist())
        o = bpy.data.objects.new(f'{i}', me)
        bpy.context.scene.collection.objects.link(o)
    bpy.ops.mesh.primitive_plane_add(size=60)
    g = bpy.data.materials.new('ground'); g.use_nodes = True
    g.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.09, 0.09, 0.09, 1)
    g.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.8
    bpy.context.object.data.materials.append(g)


def shoot(path, eye, at, fov=30, size=(800, 450), long=4.6):
    sc = bpy.context.scene
    # (the views are for a car of 4.6 m; a truck and a bus are looked at from as much farther off)
    k = max(1.0, long / 4.6)
    eye, at = [eye[0] * k, eye[1] * (1 + (k - 1) * 0.4), eye[2] * k], [at[0], at[1] * (1 + (k - 1) * 0.7), at[2]]
    from mathutils import Vector
    cam = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', cam); sc.collection.objects.link(o)
    e, a = Vector(pk.B(np.array(eye, float)).tolist()), Vector(pk.B(np.array(at, float)).tolist())
    o.location = e
    o.rotation_euler = (a - e).to_track_quat('-Z', 'Y').to_euler()
    cam.angle = math.radians(fov)
    sc.camera = o
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.render.filepath = path
    sc.render.image_settings.file_format = 'JPEG'
    bpy.ops.render.render(write_still=True)


VIEWS = {
    'f34': ((4.2, 1.5, 5.4), (0, 0.75, 0.2), 32), 'r34': ((4.2, 1.6, -5.4), (0, 0.8, -0.2), 32), 'side': ((9.5, 1.3, 0.0), (0, 0.85, 0), 30), 'front': ((0.0, 1.3, 9.0), (0, 0.8, 0), 20),
    'rear': ((0.0, 1.3, -9.0), (0, 0.8, 0), 20), 'near': ((2.3, 1.45, 2.9), (0.3, 0.75, 0.9), 45), 'nearr': ((2.2, 1.3, -3.0), (0.3, 0.8, -1.2), 45), 'top': ((3.0, 6.0, 3.5), (0, 0.8, 0), 36), 'corner': ((2.9, 1.9, -3.6), (0.74, 0.98, -1.85), 16), 'door': ((2.9, 1.4, 0.3), (0.0, 1.0, 0.0), 60),
}

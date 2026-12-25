"""The scene of `light-proof.ts` in Cycles, and what it says against ours.

blender -b -P tools/city/light-proof.py -- <dir> [samples] [width]
    every surface matt in the colour the game's workers take it for, the lit fronts and signs as shining rectangles, the street
    lamps with the lamp field's own fall-off, the sky as the game draws it: place.f32 (x, y, z, normal per pixel), light.npy
    (irradiance / pi that is not straight from a lamp), lamps.npy (what is), colour.npy, shine.npy
python light-proof.py compare <dir> [exposure]      (numpy, pillow) after `light-proof.ts ours`: figures and the pictures
"""
import json
import os
import sys


def agx(rgb):
    """three.js' AgX (what the game's tone curve is), linear in, display out"""
    import numpy as np

    to2020 = np.array([[0.6274, 0.0691, 0.0164], [0.3293, 0.9195, 0.0880], [0.0433, 0.0113, 0.8956]]).T
    of2020 = np.array([[1.6605, -0.1246, -0.0182], [-0.5876, 1.1329, -0.1006], [-0.0728, -0.0083, 1.1187]]).T
    inset = np.array([[0.856627153315983, 0.137318972929847, 0.11189821299995], [0.0951212405381588, 0.761241990602591, 0.0767994186031903], [0.0482516061458583, 0.101439036467562, 0.811302368396859]]).T
    outset = np.array([[1.1271005818144368, -0.1413297634984383, -0.14132976349843826], [-0.11060664309660323, 1.157823702216272, -0.11060664309660294], [-0.016493938717834573, -0.016493938717834257, 1.2519364065950405]]).T
    v = rgb @ to2020.T @ inset.T
    v = np.clip((np.log2(np.maximum(v, 1e-10)) + 12.47393) / (4.026069 + 12.47393), 0, 1)
    x2 = v * v
    x4 = x2 * x2
    v = 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + 0.4298 * x2 + 0.1191 * v - 0.00232
    v = np.maximum(v @ outset.T, 0) ** 2.2 @ of2020.T
    v = np.clip(v, 0, 1)
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * np.maximum(v, 1e-9) ** (1 / 2.4) - 0.055)


def compare(folder, exposure):
    import numpy as np
    from PIL import Image

    load = lambda n: np.load(os.path.join(folder, n))
    light, lamps, colour, shine = load('light.npy'), load('lamps.npy'), load('colour.npy'), load('shine.npy')
    h, w = light.shape[:2]
    ours = np.fromfile(os.path.join(folder, 'ours.f32'), np.float32).reshape(h, w, 3) / np.pi
    known = (ours[..., 0] >= 0) & (shine.max(-1) < 1e-3) & (colour.max(-1) > 1e-3)
    grey = np.array([0.2126, 0.7152, 0.0722])
    a, b = (light @ grey), (ours @ grey)
    # (a path tracer's figure per pixel is noisy: 8 x 8 pixels together)
    n = 8
    H, W = h // n * n, w // n * n
    sum8 = lambda v: v[:H, :W].reshape(H // n, n, W // n, n).sum((1, 3))
    k = sum8(known.astype(float))
    A, B = sum8(a * known)[k > 32] / k[k > 32], sum8(b * known)[k > 32] / k[k > 32]
    r = np.log2(np.maximum(B, 1e-6) / np.maximum(A, 1e-6))
    level = 2 ** np.median(r)
    out = r - np.median(r)
    print(f'{len(r)} patches; ours / Cycles in the middle {level:.2f}; within a factor 1.4: {100 * np.mean(np.abs(r) < np.log2(1.4)):.0f} % (level taken off: {100 * np.mean(np.abs(out) < np.log2(1.4)):.0f} %), within 2: {100 * np.mean(np.abs(r) < 1):.0f} %')
    print(f'light and dark: Cycles from {np.percentile(A, 5):.4f} to {np.percentile(A, 95):.4f}, ours from {np.percentile(B, 5):.4f} to {np.percentile(B, 95):.4f}; correlation of the stops {np.corrcoef(np.log2(np.maximum(A, 1e-6)), np.log2(np.maximum(B, 1e-6)))[0, 1]:.3f}')
    both = [np.where((ours[..., :1] >= 0), colour * (v + lamps), 0) + shine for v in (light, np.maximum(ours, 0))]
    Image.fromarray(np.uint8(np.concatenate([agx(v * exposure) for v in both], 1) * 255 + 0.5)).save(os.path.join(folder, 'cycles-ours.png'))
    # (the light alone, on white: where it falls and in which colour)
    white = [np.where(ours[..., :1] >= 0, 0.4 * v, 0) for v in (light, np.maximum(ours, 0))]
    Image.fromarray(np.uint8(np.concatenate([agx(v * exposure) for v in white], 1) * 255 + 0.5)).save(os.path.join(folder, 'cycles-ours-light.png'))


def render(folder, samples, width):
    import bpy
    import numpy as np
    import OpenImageIO as oiio
    from mathutils import Matrix, Vector

    load = lambda n, t=np.float32: np.fromfile(os.path.join(folder, n), t)
    view = json.load(open(os.path.join(folder, 'view.json')))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    turn = lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)

    def mesh(name, at, index, colour, material):
        m = bpy.data.meshes.new(name)
        m.vertices.add(len(at))
        m.vertices.foreach_set('co', turn(at).ravel())
        m.loops.add(len(index))
        m.loops.foreach_set('vertex_index', index.astype(np.int32))
        m.polygons.add(len(index) // 3)
        m.polygons.foreach_set('loop_start', np.arange(0, len(index), 3, dtype=np.int32))
        m.polygons.foreach_set('loop_total', np.full(len(index) // 3, 3, dtype=np.int32))
        c = m.attributes.new('tint', 'FLOAT_COLOR', 'FACE')
        c.data.foreach_set('color', np.concatenate([colour, np.ones((len(colour), 1), np.float32)], 1).ravel())
        m.update()
        m.materials.append(material)
        o = bpy.data.objects.new(name, m)
        scene.collection.objects.link(o)
        return o

    def material(name, shines):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        t = m.node_tree
        t.nodes.clear()
        out, tint = t.nodes.new('ShaderNodeOutputMaterial'), t.nodes.new('ShaderNodeAttribute')
        tint.attribute_name = 'tint'
        if shines:
            e, side, mix, none = t.nodes.new('ShaderNodeEmission'), t.nodes.new('ShaderNodeNewGeometry'), t.nodes.new('ShaderNodeMixShader'), t.nodes.new('ShaderNodeBsdfTransparent')
            t.links.new(tint.outputs['Color'], e.inputs['Color'])
            t.links.new(side.outputs['Backfacing'], mix.inputs['Fac'])
            t.links.new(e.outputs[0], mix.inputs[1])
            t.links.new(none.outputs[0], mix.inputs[2])
            t.links.new(mix.outputs[0], out.inputs['Surface'])
            m.cycles.emission_sampling = 'FRONT'
        else:
            d = t.nodes.new('ShaderNodeBsdfDiffuse')
            t.links.new(tint.outputs['Color'], d.inputs['Color'])
            t.links.new(d.outputs[0], out.inputs['Surface'])
        return m

    mesh('town', load('at.f32').reshape(-1, 3), load('index.u32', np.uint32), load('colour.f32').reshape(-1, 3), material('matt', False))
    r = load('rects.f32').reshape(-1, 10)
    along = np.stack([-r[:, 4], np.zeros(len(r)), r[:, 3]], 1) * r[:, 5:6]
    up = np.stack([np.zeros(len(r)), r[:, 6], np.zeros(len(r))], 1)
    # (a hand before the wall it is drawn on; seen from its front counterclockwise)
    mid = r[:, 0:3] + np.stack([r[:, 3], np.zeros(len(r)), r[:, 4]], 1) * 0.04
    corner = np.stack([mid + along - up, mid - along - up, mid - along + up, mid + along + up], 1).reshape(-1, 3)
    quad = (np.arange(len(r))[:, None] * 4 + np.array([[0, 1, 2, 0, 2, 3]])).ravel()
    mesh('shines', corner, quad, np.repeat(r[:, 7:10], 2, 0), material('shines', True))

    # the street lamps, with the lamp field's fall-off: a table by distance and by the sine under the horizontal
    l = load('lamps.f32').reshape(-1, 5)
    fall = load('fall.f32').reshape(64, 128)
    table = bpy.data.images.new('fall', 128, 64, float_buffer=True)
    table.colorspace_settings.name = 'Non-Color'
    table.pixels.foreach_set(np.repeat(fall[..., None], 4, 2).astype(np.float32).ravel())
    table.update()
    lights = []
    for x, y, z, power, cool in l:
        lamp = bpy.data.lights.new('lamp', 'POINT')
        # (4 pi W give a face turned to it at 1 m the irradiance 1)
        lamp.energy, lamp.shadow_soft_size, lamp.color = 4 * np.pi * float(power), 0.1, (0.922, 0.896, 1) if cool else (1, 0.694, 0.423)
        lamp.use_nodes = True
        t = lamp.node_tree
        t.nodes.clear()
        out, e, path, geo, sep, pack, tex, inv, far, clip = (t.nodes.new(n) for n in ('ShaderNodeOutputLight', 'ShaderNodeEmission', 'ShaderNodeLightPath', 'ShaderNodeNewGeometry', 'ShaderNodeSeparateXYZ', 'ShaderNodeCombineXYZ', 'ShaderNodeTexImage', 'ShaderNodeMath', 'ShaderNodeMath', 'ShaderNodeMath'))
        tex.image, tex.extension = table, 'EXTEND'
        far.operation, far.inputs[1].default_value = 'DIVIDE', 26
        inv.operation, inv.inputs[1].default_value = 'MULTIPLY', -1
        clip.operation, clip.inputs[1].default_value = 'GREATER_THAN', 0.02
        t.links.new(path.outputs['Ray Length'], far.inputs[0])
        t.links.new(far.outputs[0], pack.inputs['X'])
        t.links.new(geo.outputs['Incoming'], sep.inputs[0])
        t.links.new(sep.outputs['Z'], inv.inputs[0])
        t.links.new(inv.outputs[0], pack.inputs['Y'])
        t.links.new(pack.outputs[0], tex.inputs['Vector'])
        t.links.new(tex.outputs['Color'], e.inputs['Strength'])
        t.links.new(e.outputs[0], out.inputs[0])
        o = bpy.data.objects.new('lamp', lamp)
        o.location = (x, -z, y)
        scene.collection.objects.link(o)
        lights.append(o)

    # the sky: 32 ways round x 16 steps of the height
    sky = load('sky.f32').reshape(16, 32, 3)
    img = bpy.data.images.new('sky', 32, 16, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(np.concatenate([sky, np.ones((16, 32, 1), np.float32)], 2).astype(np.float32).ravel())
    img.update()
    world = scene.world = bpy.data.worlds.new('sky')
    world.use_nodes = True
    t = world.node_tree
    t.nodes.clear()
    out, bg, co, sep, ang, div, wrap, pack, tex, above, mul = (t.nodes.new(n) for n in ('ShaderNodeOutputWorld', 'ShaderNodeBackground', 'ShaderNodeTexCoord', 'ShaderNodeSeparateXYZ', 'ShaderNodeMath', 'ShaderNodeMath', 'ShaderNodeMath', 'ShaderNodeCombineXYZ', 'ShaderNodeTexImage', 'ShaderNodeMath', 'ShaderNodeVectorMath'))
    ang.operation, div.operation, wrap.operation, above.operation, mul.operation = 'ARCTAN2', 'DIVIDE', 'FRACT', 'GREATER_THAN', 'SCALE'
    div.inputs[1].default_value, above.inputs[1].default_value = 2 * np.pi, 0
    neg = t.nodes.new('ShaderNodeMath')
    neg.operation, neg.inputs[1].default_value = 'MULTIPLY', -1
    tex.image, tex.extension, tex.interpolation = img, 'EXTEND', 'Closest'
    t.links.new(co.outputs['Generated'], sep.inputs[0])
    t.links.new(sep.outputs['Y'], neg.inputs[0])
    t.links.new(neg.outputs[0], ang.inputs[0])
    t.links.new(sep.outputs['X'], ang.inputs[1])
    t.links.new(ang.outputs[0], div.inputs[0])
    t.links.new(div.outputs[0], wrap.inputs[0])
    t.links.new(wrap.outputs[0], pack.inputs['X'])
    t.links.new(sep.outputs['Z'], pack.inputs['Y'])
    t.links.new(pack.outputs[0], tex.inputs['Vector'])
    t.links.new(sep.outputs['Z'], above.inputs[0])
    t.links.new(tex.outputs['Color'], mul.inputs[0])
    t.links.new(above.outputs[0], mul.inputs['Scale'])
    t.links.new(mul.outputs[0], bg.inputs['Color'])
    t.links.new(bg.outputs[0], out.inputs[0])

    told = view['told']
    if max(told['sun']) > 0:
        s = bpy.data.lights.new('sun', 'SUN')
        most = max(told['sun'])
        s.energy, s.color, s.angle = most, [v / most for v in told['sun']], 0.01
        o = bpy.data.objects.new('sun', s)
        k = told['key']
        o.rotation_mode = 'QUATERNION'
        o.rotation_quaternion = Vector((k[0], -k[2], k[1])).to_track_quat('Z', 'Y')
        scene.collection.objects.link(o)

    cam = bpy.data.objects.new('eye', bpy.data.cameras.new('eye'))
    f, a = view['from'], view['at']
    way = Vector((a[0] - f[0], -(a[2] - f[2]), a[1] - f[1])).normalized()
    side = way.cross(Vector((0, 0, 1))).normalized()
    top = side.cross(way)
    cam.matrix_world = Matrix.Translation((0, 0, f[1])) @ Matrix((side, top, -way)).transposed().to_4x4()
    cam.data.sensor_fit, cam.data.angle = 'VERTICAL', np.radians(view['fov'])
    cam.data.clip_end = 2000
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.engine = 'CYCLES'
    c = scene.cycles
    c.device, c.samples, c.use_denoising, c.max_bounces, c.diffuse_bounces, c.use_light_tree, c.sample_clamp_indirect = 'CPU', samples, False, 8, 6, True, 4
    c.use_adaptive_sampling = False
    scene.render.threads_mode, scene.render.threads = 'FIXED', 4
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = width, width * 9 // 16, 100
    scene.render.filter_size = 0.01
    layer = scene.view_layers[0]
    layer.use_pass_position = layer.use_pass_normal = layer.use_pass_diffuse_direct = layer.use_pass_diffuse_indirect = layer.use_pass_diffuse_color = layer.use_pass_emit = True
    scene.render.image_settings.media_type = 'MULTI_LAYER_IMAGE'
    scene.render.image_settings.file_format = 'OPEN_EXR_MULTILAYER'
    scene.render.image_settings.color_depth = '32'

    def shot(name):
        scene.render.filepath = os.path.join(folder, name)
        bpy.ops.render.render(write_still=True)
        i = oiio.ImageInput.open(scene.render.filepath if scene.render.filepath.endswith('.exr') else scene.render.filepath + '.exr')
        found, k = {}, 0
        while i.seek_subimage(k, 0):
            px = i.read_image(k, 0, 0, i.spec().nchannels, oiio.FLOAT)
            found.update({n.split('.', 1)[1]: px[..., j] for j, n in enumerate(i.spec().channelnames)})
            k += 1
        i.close()

        def part(key, last='RGB'):
            return np.stack([found[f'{key}.{e}'] for e in last], -1)

        return part

    p = shot('all')
    place, normal = p('Position', 'XYZ'), p('Normal', 'XYZ')
    back = lambda v: np.stack([v[..., 0], v[..., 2], -v[..., 1]], -1)
    np.concatenate([back(place), back(normal)], -1).astype(np.float32).tofile(os.path.join(folder, 'place.f32'))
    direct, again = p('Diffuse Direct'), p('Diffuse Indirect')
    np.save(os.path.join(folder, 'colour.npy'), p('Diffuse Color')), np.save(os.path.join(folder, 'shine.npy'), p('Emission'))
    straight = direct
    if len(lights) or max(told['sun']) > 0:
        # (the lamps' own light, and the sun's, are other parts of the game: without them once more)
        for o in [*lights, *(o for o in scene.objects if o.name.startswith('sun'))]:
            o.hide_render = True
        straight = shot('rest')('Diffuse Direct')
    np.save(os.path.join(folder, 'light.npy'), straight + again), np.save(os.path.join(folder, 'lamps.npy'), np.maximum(direct - straight, 0))


if 'compare' in sys.argv[:2]:
    compare(sys.argv[2], float(sys.argv[3]) if len(sys.argv) > 3 else 1)
else:
    own = sys.argv[sys.argv.index('--') + 1:]
    render(own[0], int(own[1]) if len(own) > 1 else 96, int(own[2]) if len(own) > 2 else 640)

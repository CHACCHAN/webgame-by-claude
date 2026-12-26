"""
Building a motorcycle (`<id>.py`) out of its parts: the looks of its small materials, the materials the game
drives, one atlas for everything plain, the shade of the sky, the nodes of render/BikeModel.ts, the export. The counterpart of
the cars' nextkit.py, whose pieces it uses.

  blender -t 4 --background --factory-startup --python tools/blender/bikes/<id>.py -- --out <file.glb> [--parts <dir> [--only a,b]] [--flat]

Nodes: <id> > body > (rider, steer > wheel_f > spin_f, wheel_r > spin_r). Parts are told in the bike's frame, straight ahead;
what belongs to `steer` is turned into its frame here, what turns with a wheel is told in the wheel's own.
"""
import glob
import math
import os
import sys
import time

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [p for p in (HERE, os.path.join(os.path.dirname(HERE), 'cars')) if p not in sys.path]

import car_common as CC
import cast
import fitkit as fk
import nextkit as NK
import panelkit as pk

LIVE = {'paint', 'livery_silver', 'glass', 'lamp_cover', 'headlight', 'taillight', 'tire', 'plate'}
PAINTS = ('paint', 'livery_silver')
DIAL_LIGHT = 0.10                                     # the instruments' own light, beside a road under street lamps
EXTRA = ('NS', 'chart')                                                         # what the rider's suit needs beside its mesh (rider.py)
# plain materials of the atlas beside the cars': colour, roughness, metalness
LOOKS = {
    'wheel': ('#1d1e20', 0.36, 0.55), 'wheel_lip': ('#a7abaf', 0.24, 0.95), 'carrier': ('#b59554', 0.40, 0.75), 'disc_edge': ('#6c6e70', 0.42, 0.9), 'bobbin': ('#c3c6c9', 0.26, 1.0),
    'bolt': ('#a9acaf', 0.30, 1.0), 'bolt_black': ('#17181a', 0.42, 0.6), 'steel': ('#b4b7ba', 0.28, 1.0), 'axle': ('#c2c5c8', 0.22, 1.0), 'hole': ('#050506', 0.9, 0.0),
    'caliper': ('#b3935a', 0.42, 0.65), 'fork_foot': ('#26272a', 0.46, 0.55), 'fork_in': ('#c79a45', 0.13, 1.0), 'fork_out': ('#7a5b3c', 0.30, 0.90), 'fork_cap': ('#8d6c49', 0.32, 0.9), 'fork_ring': ('#b4b7ba', 0.28, 1.0),
    'yoke': ('#8f9397', 0.40, 0.90), 'yoke_low': ('#3a3c3f', 0.50, 0.7), 'clip_on': ('#1b1c1e', 0.44, 0.5), 'bar_end': ('#141517', 0.42, 0.4), 'lever': ('#b9bdc1', 0.34, 0.95), 'perch': ('#1a1b1d', 0.46, 0.5),
    'switch': ('#121315', 0.56, 0.0), 'switch_grey': ('#8f9296', 0.5, 0.0), 'switch_red': ('#b3151a', 0.45, 0.0), 'switch_amber': ('#c97a12', 0.4, 0.0), 'reservoir': ('#17181a', 0.40, 0.1),
    'hose': ('#101113', 0.55, 0.0), 'rubber': ('#0d0d0e', 0.80, 0.0), 'sprocket': ('#54565a', 0.42, 0.9), 'chain': ('#8b8172', 0.36, 0.95), 'chain_pin': ('#a39a89', 0.32, 1.0), 'roller': ('#141312', 0.55, 0.5),
    'alloy': ('#a9adb1', 0.40, 0.90), 'alloy_cast': ('#96999d', 0.52, 0.85), 'alloy_dark': ('#37393c', 0.48, 0.7), 'engine': ('#232427', 0.50, 0.55), 'engine_grey': ('#55585c', 0.50, 0.7),
    'plastic': ('#111214', 0.62, 0.0), 'plastic_cover': ('#17181a', 0.50, 0.0), 'plastic_matt': ('#0e0f10', 0.78, 0.0), 'plastic_gloss': ('#0c0d0e', 0.28, 0.0), 'dark': ('#060607', 0.92, 0.0),
    'silencer': ('#b9bcbe', 0.30, 1.0), 'silencer_end': ('#8d9093', 0.34, 1.0), 'pipe': ('#1c1b1b', 0.50, 0.6), 'header': ('#8d7f6e', 0.36, 0.95), 'weld': ('#6d665d', 0.5, 0.9), 'clamp': ('#9ea1a4', 0.32, 1.0),
    'seat': ('#141416', 0.72, 0.0), 'mirror_glass': ('#e8ecee', 0.03, 1.0), 'logo_dark': ('#5a2a2c', 0.34, 0.2),
}


class Bike:
    """
    name, colours {paint: …, livery_silver: …}, front (running.Front with .head), rear (the rear wheel's centre), parts {name:
    function(soup)}, looks {material: (colour, roughness, metalness)}, pictures(atlas), lamps() → (headlight, taillight) images,
    tyres = [(running.Tyre, front?, [(word, from, to)…])…], plate = the plate's picture, materials(m, material): its own live
    ones, live = their names, toned = those of them that carry the baked light as vertex colours (a painted wheel), lettering() → `nextkit.lettered(…)` for the paint, dials() = the instruments' picture, rider: `rider.Rider` (its parts, looks and materials join the bike's).
    """

    def __init__(self, name, colours, front, rear, parts, lamps, tyres, looks=None, pictures=None, plate=None, live=(), materials=None, lettering=None, rider=None, tyre_shade=0.38, paint=(0.24, 0.45), toned=(), dials=None):
        self.name, self.colours, self.front, self.rear, self.parts, self.lamps, self.tyres = name, colours, front, rear, parts, lamps, tyres
        self.looks, self.pictures, self.live, self.materials, self.lettering, self.rider = looks or {}, pictures, set(live), materials, lettering, rider
        self.plate = plate or NK.picture_of_plate(name)
        self.dials = dials
        self.tyre_shade, self.finish, self.toned = tyre_shade, paint, set(toned)
        if rider:
            self.parts, self.looks, self.live = {**parts, **rider.parts()}, {**rider.looks(), **self.looks}, self.live | rider.live


def image_material(name, colour, orm=None, normal=None, rough=0.6, metal=0.0, coat=0.0, strength=1.0, tint='#ffffff'):
    """a material with its own maps (already Blender images); the occlusion travels in the ORM's red channel"""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    p.inputs['Roughness'].default_value, p.inputs['Metallic'].default_value, p.inputs['Coat Weight'].default_value = rough, metal, coat
    if coat:
        p.inputs['Coat Roughness'].default_value = 0.05
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = colour
    nt.links.new(t.outputs['Color'], p.inputs['Base Color'])
    if orm is not None:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = orm
        s = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(t.outputs['Color'], s.inputs['Color'])
        nt.links.new(s.outputs['Green'], p.inputs['Roughness'])
        nt.links.new(s.outputs['Blue'], p.inputs['Metallic'])
        g = CC._gltf_ao_node(nt)
        nt.links.new(s.outputs['Red'], g.inputs['Occlusion'])
    if normal is not None:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = normal
        n = nt.nodes.new('ShaderNodeNormalMap')
        n.inputs['Strength'].default_value = strength
        nt.links.new(t.outputs['Color'], n.inputs['Color'])
        nt.links.new(n.outputs['Normal'], p.inputs['Normal'])
    return m


def node(name, parent=None, origin=(0.0, 0.0, 0.0), rows=None):
    """an empty in the game's frame at a place told in its parent's frame; rows: its own axes (x, y, z) in that frame"""
    from mathutils import Matrix
    e = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(e)
    if parent is not None:
        e.parent = parent
    M = np.eye(4)
    if rows is not None:
        # Blender's axes (x, −z, y) of the game's: B(v) = (v.x, −v.z, v.y)
        C = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)
        M[:3, :3] = C @ np.asarray(rows, float).T @ C.T
    M[:3, 3] = pk.B(np.asarray(origin, float))
    e.matrix_basis = Matrix(M.tolist())
    return e


def nodes_of(bike):
    F = bike.front
    n = {}
    n['root'] = node(bike.name)
    n['body'] = node('body', n['root'])
    rows = np.stack([np.array([1.0, 0, 0]), F.axis, F.ahead])
    n['steer'] = node('steer', n['body'], F.head, rows)
    n['wheel_f'] = node('wheel_f', n['steer'], F.local(F.axle), rows.T)                      # (upright again)
    n['spin_f'] = node('spin_f', n['wheel_f'])
    n['wheel_r'] = node('wheel_r', n['body'], bike.rear)
    n['spin_r'] = node('spin_r', n['wheel_r'])
    return n


def materials(bike):
    m = {}
    head, tail = bike.lamps()
    seams = pk.seam_image(CC.new_image, decal=bike.lettering() if bike.lettering else None)
    bike.seams = seams
    for k, colour in bike.colours.items():
        m[k] = NK.material(k, colour, bike.finish[0], bike.finish[1] if k == 'paint' else 0.75, coat=1.0)
        m[k].node_tree.nodes['Principled BSDF'].inputs['Coat Roughness'].default_value = 0.03
        pk.paint_material(m[k], seams)
    m['glass'] = NK.material('glass', '#20262b', 0.05)
    m['lamp_cover'] = NK.material('lamp_cover', '#f4f6f7', 0.04)
    m['lamp_cover'].node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = 0.08
    m['lamp_cover'].surface_render_method = 'BLENDED'
    m['headlight'] = NK.material('headlight', '#dfe6ee', 0.12, 0.4, CC.new_image('headlight_map', head), emissive='#fff4e0')
    m['taillight'] = NK.material('taillight', '#7a0a08', 0.22, 0.0, CC.new_image('taillight_map', tail), emissive='#ff1a10')
    m['plate'] = NK.material('plate', '#f2f2ee', 0.4, image=bpy.data.images.load(bike.plate))
    import running
    c, n, o = running.tyre_maps(bike.tyres, CC.text_mask)
    m['tire'] = image_material('tire', CC.new_image('bike_tyre_base', c), CC.new_image('bike_tyre_orm', o, False), CC.new_image('bike_tyre_nrm', n, False), 0.8)
    if bike.dials:
        # the instruments are lit from behind: next to nothing by day, all one reads of them by night
        x = m['dial_face'] = NK.material('dial_face', '#ffffff', 0.32, image=CC.new_image('dial_face', bike.dials()))
        p = x.node_tree.nodes['Principled BSDF']
        x.node_tree.links.new(next(n for n in x.node_tree.nodes if n.type == 'TEX_IMAGE').outputs['Color'], p.inputs['Emission Color'])
        p.inputs['Emission Strength'].default_value = DIAL_LIGHT
    if bike.materials:
        bike.materials(m, NK.material)
    if bike.rider:
        bike.rider.materials(m, NK.material)
    return m


def make_soup(bike, only=None, cache=None):
    """every part; cache: a folder that keeps them (<part>.npz), `only` then names those to be made anew"""
    soup = pk.Soup()
    if cache:
        os.makedirs(cache, exist_ok=True)
    for name, make in bike.parts.items():
        kept = cache and os.path.join(cache, name + '.npz')
        if kept and only and name not in only and os.path.exists(kept):
            soup.items += read(kept)
            continue
        if only and not cache and name not in only:
            continue
        part, t = pk.Soup(), time.time()
        make(part)
        print('TRIS', name, part.tris(), '%.1f s' % (time.time() - t), flush=True)
        if kept:
            write(part.items, kept)
        soup.items += part.items
    return soup


def read(path):
    d, items, k = np.load(path), [], 0
    while f'{k}_P' in d:
        mat, nd, group = (str(v) for v in d[f'{k}_m'])
        items.append(dict(mat=mat, node=nd, group=group, P=d[f'{k}_P'], N=d[f'{k}_N'], T=d[f'{k}_T'], uv=d[f'{k}_uv'] if f'{k}_uv' in d else None, **{x: d[f'{k}_{x}'] for x in EXTRA if f'{k}_{x}' in d}))
        k += 1
    return items


def write(items, path):
    o = {}
    for k, i in enumerate(items):
        o.update({f'{k}_P': i['P'], f'{k}_N': i['N'], f'{k}_T': i['T'], f'{k}_m': np.array([i['mat'], i['node'], i['group']])})
        if i['uv'] is not None:
            o[f'{k}_uv'] = i['uv']
        o.update({f'{k}_{x}': i[x] for x in EXTRA if x in i})
    np.savez(path, **o)


def folded(soup, paints):
    """
    A panel's rolled edges and folds in a group of their own (`<group>_fold`). Thinned together with the panel its corners lend
    the panel's own large triangles their turned normals: a ragged light band along every edge.
    """
    out = []
    for i in soup.items:
        parts = cast.apart((i['P'], i['N'], i['T'])) if i['mat'] in paints else None
        if parts is None:
            out.append(i)
            continue
        for (p, u), name in zip(parts, (i['group'], (i['group'] or i['mat']) + '_fold')):
            if len(p[2]):
                out.append({**i, 'P': p[0], 'N': p[1], 'T': p[2], 'uv': None if i['uv'] is None else i['uv'][u], 'group': name})
    soup.items = out


def build(bike, only=None, cache=None, shade=True):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    t0 = time.time()
    if bike.rider:
        bike.rider.cache = cache
    soup = make_soup(bike, only, cache)
    live = LIVE | bike.live | set(bike.colours) | ({'dial_face'} if bike.dials else set())
    folded(soup, set(bike.colours))
    mats = materials(bike)
    trim = CC.Atlas('trim')
    used = {i['mat'] for i in soup.items}
    NK.pictures(trim, used)
    if bike.pictures:
        bike.pictures(trim)
    known = {**CC.SWATCHES, **NK.LOOKS, **LOOKS, **bike.looks}
    nodes = nodes_of(bike)
    nodes['rider'] = node('rider', nodes['body'])
    nodes['head'] = node('head', nodes['rider'])                               # (the helmet: not drawn for the rider's own eyes)
    F = bike.front
    for it in soup.items:
        if it['node'] == 'steer':
            it['P'], it['N'] = F.local(it['P']), F.turned(it['N'])
        if it['mat'] not in live and it['mat'] not in trim.where:
            if it['mat'] not in known:
                print('NO LOOK for', it['mat'])
            trim.swatch(it['mat'], *known.get(it['mat'], ('#ff00ff', 0.5, 0.0)))
    made = pk.emit(soup, nodes, lambda n: mats[n], {k: trim for k in nodes}, live)
    for (nd, key, group), o in made.items():
        if nd != 'body':                                                       # (a mesh named like a moving node is not merged by the game)
            o.name = o.data.name = ('part_' if (group or key).startswith(('wheel', 'spin', 'steer', 'body')) else '') + f'{group or key}_of_{nd}'
    bpy.context.view_layer.update()
    print('TRIS total', soup.tris(), 'in', len(made), 'meshes', '%.0f s' % (time.time() - t0), flush=True)
    if shade:
        k, bvh = shade_all(made, bike.tyre_shade, live - bike.toned - {'dial_face'}, tuple(bike.colours))
        if bike.lettering:
            pk.tone(bike.seams, k)
        print('shaded', '%.0f s' % (time.time() - t0), flush=True)
        if bike.rider:
            bike.rider.shaded(soup, bvh)
            print('rider', '%.0f s' % (time.time() - t0), flush=True)
    return nodes['root'], mats, made


def shade_all(made, low, live, paints=PAINTS):
    clear = ('glass', 'lamp_cover')
    skip = set(paints + clear + ('plate', 'headlight', 'taillight', 'tire', 'mirror_glass')) | live      # (a mirror shows the road behind, whatever stands round it)
    bvh = pk.tree([o for (n, k, g), o in made.items() if k not in clear], skip=clear)
    share = pk.shade_paint([o for (n, k, g), o in made.items() if k in paints], bvh, rays=28) if any(k in paints for n, k, g in made) else 1.0
    parts = [(n, o) for (n, k, g), o in made.items() if k not in skip and g != 'letters']
    shade_dense([(o, low if n.startswith(('wheel', 'spin')) else 0.14) for n, o in parts], bvh)
    for (n, k, g), o in made.items():                                          # (a hair above their panel: unshaded, but with the colours the game merges them by)
        if k == 'mirror_glass' or g == 'letters' and k not in skip and k not in clear:
            at = o.data.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
            at.data.foreach_set('color', np.ones(4 * len(o.data.loops), np.float32))
            o.data.color_attributes.active_color = at
            o.data.color_attributes.render_color_index = o.data.color_attributes.find('Col')
    return share, bvh


def shade_dense(objects, bvh, cell=0.010, power=0.9, rays=20):
    """
    `panelkit.shade_parts` for nets far denser than the light on them changes: the sky's share is measured at one corner a cell
    and direction (the six sides of a cube) and mixed between them, trilinear in space, by the square of the normal in direction.
    """
    PN = [pk.mesh_arrays(o)[:2] for o, _ in objects]
    if not PN:
        return
    P, N = np.concatenate([p for p, n in PN]), np.concatenate([n for p, n in PN])
    ax = np.abs(N).argmax(1)
    side = ax * 2 + (N[np.arange(len(N)), ax] < 0)
    code = lambda q, d: ((((q[:, 0] + 512) * 1024 + q[:, 1] + 512) * 1024 + q[:, 2] + 512) * 6 + d)
    _, first = np.unique(code(np.floor(P / cell).astype(np.int64), side), return_index=True)
    print('SHADE %d corners from %d places' % (len(P), len(first)), flush=True)
    S = pk.sky_share(bvh, P[first], N[first], rays, 0.55, 0.004)

    def corners(P, N):
        g = P / cell - 0.5
        q = np.floor(g).astype(np.int64)
        f = g - q
        for k in range(8):
            o = np.array([k & 1, (k >> 1) & 1, k >> 2])
            w = np.where(o, f, 1 - f).prod(1)
            for a in range(3):
                yield code(q + o, a * 2 + (N[:, a] < 0)), w * N[:, a] ** 2

    keys, val, wgt = [], [], []
    for k, w in corners(P[first], N[first]):
        keys.append(k); val.append(w * S); wgt.append(w)
    keys, inv = np.unique(np.concatenate(keys), return_inverse=True)
    V, W = np.bincount(inv, np.concatenate(val)), np.bincount(inv, np.concatenate(wgt))
    s, t = np.zeros(len(P)), np.zeros(len(P))
    for k, w in corners(P, N):
        i = np.minimum(np.searchsorted(keys, k), len(keys) - 1)
        ok = keys[i] == k
        w = np.where(ok, w * np.minimum(W[i] * 4, 1), 0)
        s += w * V[i] / np.maximum(W[i], 1e-9)
        t += w
    s = np.where(t > 1e-6, s / np.maximum(t, 1e-9), 1.0)
    b = 0
    for (o, low), (p, _) in zip(objects, PN):
        c = np.ones((len(p), 4), np.float32)
        c[:, :3] = (low + (1 - low) * np.clip(s[b:b + len(p)], 0, 1) ** power)[:, None]
        b += len(p)
        me = o.data
        at = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        at.data.foreach_set('color', c.ravel())
        me.color_attributes.active_color = at
        me.color_attributes.render_color_index = me.color_attributes.find('Col')
        me.update()


def main(bike):
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    opt = lambda k, d=None: argv[argv.index(k) + 1] if k in argv else d
    only = opt('--only')
    root, mats, made = build(bike, only.split(',') if only else None, opt('--parts'), '--flat' not in argv)
    if opt('--out'):
        NK.export(opt('--out'), root)

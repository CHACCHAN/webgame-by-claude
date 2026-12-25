"""
A closed forest seen from above, as a tile: what the land far off is covered with where single trees no longer fit
(`farCanopy` / `farCedar` in frontend/tools/surfaces/nature.json → render/terrainMaterial.ts). Our own trees (the species scripts beside this
one), planted crown by crown over a square that repeats, looked at straight down: their colour, the way their crowns' skin faces, how high
it stands and how much of the sky it sees.

    blender --background --factory-startup --python canopy.py -- <mixed|cedar> <out dir>
writes <kind>_c.png, _n.png, _r.png, _h.png, _a.png for `own:canopy/<kind>`.
"""
import importlib
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import numpy as np  # noqa: E402

import nature_kit as K  # noqa: E402

SIDE, SIZE = 90.0, 1024
KINDS = {
    # what came by itself: broadleaves of every age, a pine or a planted tree gone wild among them
    'mixed': dict(seed=5, room=(3.5, 5.4), of=[('buna', 0.5, (0.7, 1.1)), ('zoki', 0.32, (0.85, 1.25)), ('akamatsu', 0.08, (0.8, 1.05)), ('sugi', 0.1, (0.7, 1.0))]),
    # what was planted: cedars and cypresses of one age, close
    'cedar': dict(seed=8, room=(2.6, 3.5), of=[('sugi', 0.62, (0.82, 1.08)), ('hinoki', 0.3, (0.85, 1.08)), ('buna', 0.08, (0.55, 0.8))]),
}


def material(name, kind, png=None):
    """what a pass sees: 'c' the leaves' colour by the crown's own shade, 'n' the crown's skin, 'h' its height, 'a' the open sky"""
    m, nt, out = K._nodes(name)
    N, Lk = nt.nodes.new, nt.links.new
    em, tex = N('ShaderNodeEmission'), N('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(png)
    if kind == 'c':
        attr, sep, mul = N('ShaderNodeAttribute'), N('ShaderNodeSeparateColor'), N('ShaderNodeVectorMath')
        attr.attribute_name, mul.operation = 'Color', 'SCALE'
        # (the dark by the trunk is that of a crown seen from beside it: from above one looks at its tip, the lightest of it)
        lift = N('ShaderNodeMapRange')
        lift.inputs['To Min'].default_value = 0.78
        Lk(attr.outputs['Color'], sep.inputs['Color']), Lk(tex.outputs['Color'], mul.inputs[0]), Lk(sep.outputs['Red'], lift.inputs['Value']), Lk(lift.outputs['Result'], mul.inputs['Scale'])
        # (no two crowns of one green)
        info, hue, var = N('ShaderNodeObjectInfo'), N('ShaderNodeHueSaturation'), N('ShaderNodeMapRange')
        var.inputs['To Min'].default_value, var.inputs['To Max'].default_value = 0.62, 1.42
        turn = N('ShaderNodeMapRange')
        turn.inputs['To Min'].default_value, turn.inputs['To Max'].default_value = 0.47, 0.515
        spin = N('ShaderNodeMath')
        spin.operation = 'FRACT'
        times = N('ShaderNodeMath')
        times.operation, times.inputs[1].default_value = 'MULTIPLY', 7.31
        Lk(info.outputs['Random'], times.inputs[0]), Lk(times.outputs[0], spin.inputs[0]), Lk(spin.outputs[0], turn.inputs['Value'])
        Lk(info.outputs['Random'], var.inputs['Value']), Lk(var.outputs['Result'], hue.inputs['Value']), Lk(turn.outputs['Result'], hue.inputs['Hue'])
        Lk(mul.outputs['Vector'], hue.inputs['Color']), Lk(hue.outputs['Color'], em.inputs['Color'])
    elif kind == 'n':
        geo, enc = N('ShaderNodeNewGeometry'), N('ShaderNodeVectorMath')
        enc.operation = 'MULTIPLY_ADD'
        enc.inputs[1].default_value = enc.inputs[2].default_value = (0.5, 0.5, 0.5)
        Lk(geo.outputs['Normal'], enc.inputs[0]), Lk(enc.outputs['Vector'], em.inputs['Color'])
    elif kind == 'h':
        geo, sep, k = N('ShaderNodeNewGeometry'), N('ShaderNodeSeparateXYZ'), N('ShaderNodeMath')
        k.operation, k.inputs[1].default_value = 'MULTIPLY', 1 / 24
        Lk(geo.outputs['Position'], sep.inputs[0]), Lk(sep.outputs['Z'], k.inputs[0]), Lk(k.outputs[0], em.inputs['Color'])
    else:
        ao = N('ShaderNodeAmbientOcclusion')
        ao.inputs['Distance'].default_value, ao.samples = 7.0, 6
        Lk(ao.outputs['AO'], em.inputs['Color'])
    gt, mix, tr = N('ShaderNodeMath'), N('ShaderNodeMixShader'), N('ShaderNodeBsdfTransparent')
    gt.operation, gt.inputs[1].default_value = 'GREATER_THAN', 0.4
    Lk(tex.outputs['Alpha'], gt.inputs[0]), Lk(gt.outputs[0], mix.inputs['Fac']), Lk(tr.outputs[0], mix.inputs[1]), Lk(em.outputs[0], mix.inputs[2]), Lk(mix.outputs[0], out.inputs['Surface'])
    return m


def main():
    kind, out = sys.argv[sys.argv.index('--') + 1:][:2]
    os.makedirs(out, exist_ok=True)
    plan, rng = KINDS[kind], K.Rng(KINDS[kind]['seed'])
    # the trees, and what each wears
    kits = {}
    for sid, *_ in plan['of']:
        S = importlib.import_module(sid).SPECIES
        col, nrm = K.compose(K.bake_twigs(S, out), S.get('alpha_gain', 1.5))
        bark = K.bark_band(S['bark_height'], S['bark_colour'], S['seed'], S.get('bark_relief', 2.0))[0]
        png = K.save_png(os.path.join(out, f'_{sid}.png'), np.concatenate([col, bark], axis=0))
        trees = [K.Tree(S['recipe'], S['seed'] * 100 + k) for k in range(min(3, S['variants']))]
        kits[sid] = (png, [(t.lod0(), t.radius) for t in trees])
    K.clear_scene()
    sc = bpy.context.scene
    # crown by crown over the square, which is as wide as it repeats
    spots, tries = [], 0
    while tries < 60000 and len(spots) < 2000:
        tries += 1
        u, sid, size = rng.u(), None, 1.0
        for name, share, span in plan['of']:
            if u < share or name == plan['of'][-1][0]:
                sid, size = name, rng.u(*span)
                break
            u -= share
        x, y = rng.u(0, SIDE), rng.u(0, SIDE)
        room = plan['room'][0] + (plan['room'][1] - plan['room'][0]) * rng.u() * size
        if all(math.hypot((x - q[0] + SIDE / 2) % SIDE - SIDE / 2, (y - q[1] + SIDE / 2) % SIDE - SIDE / 2) > (room + q[2]) / 2 for q in spots):
            spots.append((x, y, room, sid, size, rng.u(0, 6.283), int(rng.u(0, 2.999)), rng.u(-1.5, 1.5)))
    meshes = {sid: [K.to_object(f'{sid}{k}', arrays) for k, (arrays, _) in enumerate(ts)] for sid, (_, ts) in kits.items()}
    for obs in meshes.values():
        for ob in obs:
            ob.hide_render = True
    placed = 0
    for x, y, _, sid, size, yaw, v, dy in spots:
        v %= len(meshes[sid])
        r = kits[sid][1][v][1] * size
        for ox in (-SIDE, 0, SIDE):
            for oy in (-SIDE, 0, SIDE):
                if -r < x + ox < SIDE + r and -r < y + oy < SIDE + r:
                    ob = bpy.data.objects.new('t', meshes[sid][v].data)
                    ob.location, ob.rotation_euler, ob.scale = (x + ox, y + oy, dy), (0, 0, yaw), (size, size, size)
                    sc.collection.objects.link(ob)
                    placed += 1
    print(f'CANOPY {kind}: {len(spots)} trees, {placed} placed, one to {SIDE * SIDE / len(spots):.1f} m2')
    K.ortho_camera((SIDE / 2, SIDE / 2, 120), (0, 0, -1), 'Y', SIDE)
    mats = {(p, sid): material(f'{p}{sid}', p, png) for sid, (png, _) in kits.items() for p in 'cnha'}
    got = {}
    for p in 'cnha':
        for sid, obs in meshes.items():
            for ob in obs:
                ob.data.materials.clear()
                ob.data.materials.append(mats[p, sid])
        K.setup_cycles(SIZE, SIZE, 24, raw=p != 'c')
        sc.render.threads = 4
        sc.render.filepath = os.path.join(out, f'_{p}.png')
        bpy.ops.render.render(write_still=True)
        got[p] = K.load_png(sc.render.filepath)
    # what shows between the crowns is the wood's floor in deep shade
    a = got['c'][..., 3:]
    floor = {'c': (0.16, 0.17, 0.08), 'n': (0.5, 0.5, 1.0), 'h': (0.02,) * 3, 'a': (0.12,) * 3}
    high = got['h'][..., :1] / max(float(np.percentile(got['h'][..., 0], 97)), 1e-3)
    got['c'][..., :3] *= np.clip(0.55 + 0.55 * high, 0.55, 1.2)
    for p in 'cnha':
        rgb = got[p][..., :3] * a + np.array(floor[p]) * (1 - a)
        K.save_png(os.path.join(out, f'{kind}_{p}.png'), np.dstack([rgb, np.ones(a.shape[:2])]))
    K.save_png(os.path.join(out, f'{kind}_r.png'), np.full((8, 8, 4), 0.92))
    print('CANOPY', kind, 'covered', round(float(a.mean()), 3))


main()

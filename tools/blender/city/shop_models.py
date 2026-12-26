"""
The shops' rooms and the houses' halls as models, for the glass fronts near the player: what `rooms_shops.py` and `rooms_lobbies.py` build, drawn in fewer faces, only the
faces somebody before the window can see, the lamps' light baked into the corners of every face (Cycles). The colour comes from
the painted pictures (`room_paint.py`: packages, prints, floors and walls), which all rooms share: so what stands on a shelf is as
sharp from a step before the glass as it is printed, and a room weighs some hundred kilobytes.

    /opt/blender/blender -b -t 4 -P tools/blender/city/shop_models.py -- --out <dir> [--only name,name] [--samples N] [--rays N]

<dir>/tex gets the painted pictures, <dir>/models/<name>.npz the faces. `shop_pack.py` packs them for the game
(`frontend/src/game/city/rooms/`). With <dir>/people (`frontend/tools/city/room-people.ts`, `room_people.py`) people stand in them, each a
group of his own (`rooms_people.py`): the game shows whom a shop's dice say. So does it with what stands at the window (`rooms_fronts.py`).

Three lights are kept apart, so that no two shops need be lit alike: `over`, the lamps under the ceiling; `rest`, whatever else
shines (fridges, lit prints, lamps over a counter), which a closed shop leaves on; `sky`, how much a face sees of a white sky before the
window (one number). Each is the light a white matt surface sends back there, at the exposure the room's picture has (`interiors.develop`).
"""
import math
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True

import bpy                                                                                                      # noqa: E402
import numpy as np                                                                                              # noqa: E402
from mathutils import Vector                                                                                    # noqa: E402
from mathutils.bvhtree import BVHTree                                                                           # noqa: E402

import room_kit as kit                                                                                          # noqa: E402
import room_parts as parts                                                                                      # noqa: E402
import interiors                                                                                                # noqa: E402
import rooms_fronts                                                                                             # noqa: E402
import rooms_people                                                                                             # noqa: E402

OVERHEAD = 2.02             # m: lamps from here up are the room's own light (`over`)
FINE = {'floor': .16, 'wall': .24, 'part': .30}     # m: how far apart the light is asked for on large faces
RAYS = 2_000_000
SAMPLES = 512
SHADE = (.30, .75)          # m from somebody's feet: the floor has his shade up to here … none from here on
BODY = 10 ** 7              # so often a face of somebody counts as seen
SHUT = -.4                  # m: how far the walls run on before the opening (kit.Room.shell)


# ------------------------------------------------------------------------------------------------ fewer faces

def outline(profile, off):
    """a turned shape's outline without the points that move it by less than `off` of its size"""
    p = list(profile)
    size = max(max(r for r, _ in p) * 2, max(z for _, z in p) - min(z for _, z in p), 1e-6)
    i = 1
    while i < len(p) - 1:
        (r0, z0), (r1, z1), (r2, z2) = p[i - 1:i + 2]
        far = abs((r2 - r0) * (z0 - z1) - (r0 - r1) * (z2 - z0)) / max(math.hypot(r2 - r0, z2 - z0), 1e-9)
        if far < off * size:
            p.pop(i)
        else:
            i += 1
    return p


def lighten():
    """the kit's shapes in fewer faces (what is smaller than a pixel from a step before the window)"""
    full, corners = kit._turned, kit._round_box.__wrapped__

    def turned(profile, seg, smooth=True):
        size = max(r for r, _ in profile) * 2
        return full(outline(profile, .05), 5 if size < .03 else 6 if seg <= 10 else 8 if seg <= 14 else 12, smooth)
    kit._turned = parts._turned = turned
    kit._round_box = lambda n: corners(1)
    for k, p in {'bottle': [(.5, 0), (.5, .62), (.24, .88), (.24, 1), (0, 1)], 'can': [(.5, 0), (.5, 1), (0, 1)], 'cup': [(.36, 0), (.5, 1), (0, 1)],
                 'jar': [(.5, 0), (.5, .78), (.44, 1), (0, 1)], 'pump': [(.5, 0), (.5, .66), (.12, .74), (.16, 1), (0, 1)], 'roll': [(.45, 0), (.5, .5), (.3, .9), (0, 1)]}.items():
        kit.SHAPES[k] = full(p, 6)
    kit.SHAPES['bag'] = bag()
    kit.Pen.box = plain_box(kit.Pen.box)
    kit.Pen.tube = plain_tube(kit.Pen.tube)
    leaf, sword, frond = parts._leaf(2, .35, .5), parts._leaf(2, .10, .13), flat_leaf(3, .65, .10)
    parts.leaves.__defaults__ = (leaf, *parts.leaves.__defaults__[1:])
    parts.LEAF, parts.SWORD, parts.FROND, parts.BLOOM = leaf, sword, frond, bloom()


def bag():
    """a filled bag: flat above and below, full in the middle; four faces before, the same behind"""
    v, f, uv = [], [], []
    rows = ((0, .06, 1.0), (.22, .46, .96), (.78, .46, .96), (1, .03, 1.0))
    for s in (-1, 1):
        base = len(v)
        for z, d, w in rows:
            v += [(-.5 * w, s * d * .25, z), (0, s * d * 1.05, z), (.5 * w, s * d * .25, z)]
        for j in range(3):
            for i in range(2):
                a = base + j * 3 + i
                q = (a, a + 1, a + 4, a + 3)
                c = [(i / 2, rows[j][0]), ((i + 1) / 2, rows[j][0]), ((i + 1) / 2, rows[j + 1][0]), (i / 2, rows[j + 1][0])]
                f.append(q if s < 0 else q[::-1])
                uv.append(c if s < 0 else c[::-1])
    return kit.Shape(v, f, uv, True)


def flat_leaf(n, bend, wide):
    v, f, uv = [], [], []
    for i in range(n + 1):
        t = i / n
        w = wide * (math.sin(math.pi * min(1, .12 + .88 * t)) ** .8) * .5 if i < n else .01
        y, z = -bend * t * t, t * (1 - .25 * bend * t)
        v += [(-w, y, z), (w, y, z)]
        if i:
            a = (i - 1) * 2
            f.append((a, a + 1, a + 3, a + 2))
            uv.append([(0, 0), (1, 0), (1, 1), (0, 1)])
    return kit.Shape(v, f, uv, True)


def bloom():
    """a flower's head: six round petals bent up round a middle"""
    v, f, uv = [(0, 0, .18)], [], []
    n = 6
    for k in range(n * 2):
        a, out = math.pi * k / n, k % 2 == 0
        v.append(((.5 if out else .42) * math.cos(a), (.5 if out else .42) * math.sin(a), .50 if out else .40))
    for k in range(n):
        a = 1 + 2 * k
        f.append((0, a, a + 1, 1 + (2 * k + 2) % (2 * n)))
        uv.append([(0, 0), (1, 0), (1, 1), (0, 1)])
    return kit.Shape(v, f, uv, True)


def plain_box(box):
    def draw(self, sk, x0, x1, y0, y1, z0, z1, r=0.0, n=2, grain=0):
        # (a rounded edge of less than a centimetre is a pixel's width from two metres off)
        box(self, sk, x0, x1, y0, y1, z0, z1, 0.0 if r < .012 else r, 1, grain)
    return draw


def plain_tube(tube):
    def draw(self, sk, pts, r, seg=6):
        p = np.asarray(pts, float)
        if len(p) > 5:
            keep = np.unique(np.round(np.linspace(0, len(p) - 1, max(4, len(p) // 2))).astype(int))
            p, r = p[keep], np.broadcast_to(np.asarray(r, float), (len(p),))[keep]
        thick = float(np.max(r))
        tube(self, sk, p, r, 3 if thick < .006 else 4 if thick < .014 else 6 if thick < .05 else 10)
    return draw


# ------------------------------------------------------------------------------------------------ the faces

def faces(room):
    """every face of the room: corners (n, 4, 3), their normals, uv, colour, material's slot"""
    P, N, UV, C, S = [], [], [], [], []
    for v, f, uv, c, slot, smooth in room.parts:
        q = v[f]
        n = np.cross(q[:, 2] - q[:, 0], q[:, 3] - q[:, 1])
        size = np.linalg.norm(n, axis=1)
        ok = size > 1e-9
        q, n, uv, c, f = q[ok], n[ok], uv[ok], c[ok], f[ok]
        if not len(q):
            continue
        if smooth:
            at = np.zeros_like(v)
            for k in range(4):
                np.add.at(at, f[:, k], n)
            corner = at[f]
        else:
            corner = np.repeat(n[:, None], 4, axis=1)
        P.append(q), N.append(corner), UV.append(uv), C.append(c), S.append(np.full(len(q), slot, np.int32))
    P, N, UV, C, S = (np.concatenate(x).astype(np.int32 if x is S else np.float32) for x in (P, N, UV, C, S))
    return P, N / np.maximum(np.linalg.norm(N, axis=2), 1e-9)[..., None], UV, C, S


def divided(P, N, UV, C, S, slots, room):
    """large faces in pieces, so that the light on them can change from place to place"""
    a = np.linalg.norm(P[:, 1] - P[:, 0], axis=1).clip(np.linalg.norm(P[:, 2] - P[:, 3], axis=1))
    b = np.linalg.norm(P[:, 3] - P[:, 0], axis=1).clip(np.linalg.norm(P[:, 2] - P[:, 1], axis=1))
    # (a print stays whole: the game turns its lettering back in a shop that lies the other way round)
    lamp = np.array([s.split(':')[0] in ('lamp', 'glow', 'led', 'lit', 'screen', 'mirror') or s.startswith('prints/') for s in slots])[S]
    big = a * b > .8
    step = np.where(big, np.where(P[..., 2].max(axis=1) < .02, FINE['floor'], FINE['wall']), FINE['part'])
    na = np.where(lamp, 1, np.ceil(np.minimum(a, 99) / step - .15)).clip(1).astype(int)
    nb = np.where(lamp, 1, np.ceil(np.minimum(b, 99) / step - .15)).clip(1).astype(int)
    out = [[x[(na == 1) & (nb == 1)]] for x in (P, N, UV, C, S)]
    for i in np.nonzero((na > 1) | (nb > 1))[0]:
        s, t = np.linspace(0, 1, na[i] + 1), np.linspace(0, 1, nb[i] + 1)
        w = np.stack([(1 - s)[None] * (1 - t)[:, None], s[None] * (1 - t)[:, None], s[None] * t[:, None], (1 - s)[None] * t[:, None]], axis=-1)       # (nb+1, na+1, 4)

        def cells(x):
            g = np.einsum('jik,kc->jic', w, x[i]).astype(np.float32)
            return np.stack([g[:-1, :-1], g[:-1, 1:], g[1:, 1:], g[1:, :-1]], axis=2).reshape(-1, 4, x.shape[2])
        n = na[i] * nb[i]
        for k, x in enumerate((cells(P), cells(N), cells(UV), np.repeat(C[i:i + 1], n, axis=0), np.repeat(S[i:i + 1], n))):
            out[k].append(x)
    return [np.concatenate(x) for x in out]


def seen(P, S, slots, room, rays):
    """how often each face is what a ray meets that comes through the window from where people stand and cars drive, and how much oftener from before than from behind"""
    g = np.random.default_rng(3)
    clear = np.array([s.split(':')[0] in ('glass', 'steam') for s in slots])[S]
    keep = np.nonzero(~clear)[0]
    tree = BVHTree.FromPolygons(P[keep].reshape(-1, 3).tolist(), np.arange(len(keep) * 4).reshape(-1, 4).tolist())
    # (the window's places alike often, the eyes: 0.7 to 25 m off, by the logarithm, from aside as from straight before it, 0.9 to 2.6 m up)
    x, z = g.uniform(-room.w / 2, room.w / 2, rays), g.uniform(0.02, room.h - .01, rays)
    off, a, up = np.exp(g.uniform(math.log(.7), math.log(25), rays)), np.radians(g.uniform(-82, 82, rays)), g.uniform(.9, 2.6, rays)
    way = np.stack([np.sin(a) * off, np.cos(a) * off, z - up], axis=1)
    way /= np.linalg.norm(way, axis=1)[:, None]
    at, met = np.full(rays, -1), tree.ray_cast
    for i, (p, w) in enumerate(zip(np.stack([x, np.full(rays, SHUT + .01), z], axis=1).tolist(), way.tolist())):
        hit = met(p, w)[2]
        if hit is not None:
            at[i] = hit
    way, at = way[at >= 0], keep[at[at >= 0]]
    n = np.cross(P[:, 2] - P[:, 0], P[:, 3] - P[:, 1])
    side = np.where((n[at] * way).sum(axis=1) < 0, 1, -1)
    return np.bincount(at, minlength=len(P)), np.bincount(at, side, minlength=len(P))


def looked_at(P, S, slots, room, Q, tries=36):
    """
    which of somebody's faces Q one sees before what stands in the room (P), and whether from before or from behind: rays aimed at each, for
    a face is smaller than a finger and hardly met by chance; what is left out would be a hole in him
    """
    g, m = np.random.default_rng(4), len(Q)
    clear = np.array([s.split(':')[0] in ('glass', 'steam') for s in slots])[S]
    all_ = np.concatenate([P[~clear], Q])
    tree, first = BVHTree.FromPolygons(all_.reshape(-1, 3).tolist(), np.arange(len(all_) * 4).reshape(-1, 4).tolist()), len(all_) - m
    s, t = g.uniform(.15, .85, (tries, m, 1)), g.uniform(.15, .85, (tries, m, 1))
    to = Q[:, 0] * (1 - s) * (1 - t) + Q[:, 1] * s * (1 - t) + Q[:, 2] * s * t + Q[:, 3] * (1 - s) * t
    # (through a place of the window from which an eye 1.5 m before it is neither under the street nor over a van's roof)
    at = np.stack([g.uniform(-room.w / 2, room.w / 2, (tries, m)), np.full((tries, m), SHUT + .01), g.uniform(.05, room.h - .05, (tries, m))], axis=-1)
    way = to - at
    up = at[..., 2] - way[..., 2] / np.maximum(way[..., 1], .05) * 1.5
    n = np.cross(Q[:, 2] - Q[:, 0], Q[:, 3] - Q[:, 1])
    times, side = np.zeros(m, np.int64), np.zeros(m, np.int64)
    front = (n[None] * way).sum(axis=-1) < 0
    for i, k in zip(*np.nonzero((up > .4) & (up < 3.2))):
        hit = tree.ray_cast(at[i, k].tolist(), way[i, k].tolist())
        if hit[2] == first + k or (hit[0] is not None and (hit[0] - Vector(to[i, k])).length < .012):
            times[k] += 1
            side[k] += 1 if front[i, k] else -1
    return times, side


# ------------------------------------------------------------------------------------------------ the light

def lamps(mesh_object):
    """every shining material twice: under the ceiling and elsewhere, each with its strength's socket"""
    m = mesh_object.data
    n = len(m.polygons)
    slot, z = np.zeros(n, np.int32), np.zeros(n * 3, np.float32)
    m.polygons.foreach_get('material_index', slot)
    m.polygons.foreach_get('center', z)
    z = z.reshape(-1, 3)[:, 2]
    groups = {'over': [], 'rest': []}
    for k, mat in enumerate(list(m.materials)):
        if mat.name.split(':')[0] not in ('lamp', 'glow', 'led', 'lit', 'screen'):
            continue
        twin = mat.copy()
        m.materials.append(twin)
        slot[(slot == k) & (z > OVERHEAD)] = len(m.materials) - 1
        for name, x in (('rest', mat), ('over', twin)):
            e = [q for q in x.node_tree.nodes if q.type == 'EMISSION'][0].inputs['Strength']
            groups[name].append((e, e.default_value))
    m.polygons.foreach_set('material_index', slot)
    for o in bpy.context.scene.objects:
        if o.type == 'LIGHT':
            groups['over' if o.location.z > OVERHEAD else 'rest'].append((o.data, o.data.energy))
    return groups


def switch(groups, on):
    for name, all_ in groups.items():
        for what, value in all_:
            v = value if name in on else 0.0
            if hasattr(what, 'energy'):
                what.energy = v
            else:
                what.default_value = v


def window(room):
    """a white sky before the opening, as a sheet that shines inwards"""
    w, h, y = room.w / 2, room.h, SHUT - .02
    m = bpy.data.meshes.new('sky')
    m.from_pydata([(-w, y, 0), (w, y, 0), (w, y, h), (-w, y, h)], [], [(3, 2, 1, 0)])
    x = kit._Nodes('sky')
    e = x.node('ShaderNodeEmission')
    e.inputs['Strength'].default_value = 1.0
    x.link(e.outputs[0], x.out.inputs[0])
    m.materials.append(x.m)
    o = bpy.data.objects.new('sky', m)
    bpy.context.scene.collection.objects.link(o)
    return o


def gather(P, samples):
    """
    the light at every corner (n, 4, 3) of the faces P, as a white matt sheet there would send it back. A corner is asked for a little
    inside its face: a board's corners stand in the posts that hold it, and are dark there
    """
    n = len(P)
    a, c = P[:, 1] - P[:, 0], P[:, 3] - P[:, 0]
    nor = np.cross(P[:, 2] - P[:, 0], P[:, 3] - P[:, 1])
    nor /= np.maximum(np.linalg.norm(nor, axis=1), 1e-12)[:, None]
    mid = P.mean(axis=1, keepdims=True)
    to = mid - P
    d = np.linalg.norm(to, axis=2, keepdims=True)
    Q = P + to * np.minimum(.30, .025 / np.maximum(d, 1e-6)) + nor[:, None] * .0012
    del a, c
    mesh = bpy.data.meshes.new('ask')
    mesh.vertices.add(n * 4)
    mesh.vertices.foreach_set('co', Q.astype(np.float32).ravel())
    mesh.loops.add(n * 4)
    mesh.loops.foreach_set('vertex_index', np.arange(n * 4, dtype=np.int32))
    mesh.polygons.add(n)
    mesh.polygons.foreach_set('loop_start', np.arange(n, dtype=np.int32) * 4)
    mesh.update(calc_edges=True)
    x = kit._Nodes('white')
    b = x.node('ShaderNodeBsdfDiffuse')
    b.inputs[0].default_value = (1, 1, 1, 1)
    x.link(b.outputs[0], x.out.inputs[0])
    mesh.materials.append(x.m)
    col = mesh.color_attributes.new('light', 'FLOAT_COLOR', 'CORNER')
    mesh.color_attributes.active_color = col
    o = bpy.data.objects.new('ask', mesh)
    s = bpy.context.scene
    s.collection.objects.link(o)
    # (what no ray at all may meet, Cycles does not bake: there is no smoke here for the one that is left)
    for ray in ('camera', 'diffuse', 'glossy', 'transmission', 'shadow'):
        setattr(o, 'visible_' + ray, False)
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    k = s.cycles
    k.device, k.samples, k.use_adaptive_sampling, k.seed = 'CPU', samples, False, 5
    k.max_bounces, k.diffuse_bounces, k.glossy_bounces, k.transmission_bounces, k.transparent_max_bounces = 6, 4, 2, 2, 10
    k.caustics_reflective = k.caustics_refractive = False
    k.sample_clamp_indirect, k.blur_glossy, k.use_light_tree = 6.0, 0.6, True

    def ask():
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, target='VERTEX_COLORS', use_clear=True)
        px = np.zeros(n * 16, np.float32)
        mesh.color_attributes['light'].data.foreach_get('color', px)
        return px.reshape(n, 4, 4)[..., :3].copy()
    return ask


def shared(P, N, light):
    """corners at one place that look one way have one light: the mean (pieces of one wall meet without a seam)"""
    key = np.concatenate([np.round(P.reshape(-1, 3) * 500), np.round(N.reshape(-1, 3) * 6)], axis=1).astype(np.int32)
    _, back = np.unique(key, axis=0, return_inverse=True)
    back = back.ravel()
    n = np.bincount(back)
    v = np.stack([np.bincount(back, light.reshape(-1, 3)[:, k]) / n for k in range(3)], axis=1)
    return v[back].reshape(light.shape).astype(np.float32)


# ------------------------------------------------------------------------------------------------ all of it

def exposure(room, mean):
    """what the room's picture is exposed with"""
    path = os.path.join(bpy.app.tempdir, 'look.exr')
    room.camera()
    kit.render(room, [512, 256], 24, path)
    return interiors.develop(kit.layers(path), mean)[1]


def lit_by(P, N, k, groups, sky, samples):
    ask, light = gather(P, samples), {}
    for what in ('over', 'rest', 'sky'):
        switch(groups, (what,))
        sky.hide_render = what != 'sky'
        light[what] = shared(P, N, ask()) * (1 if what == 'sky' else k)
    return light


def turn(back, P, N, UV):
    """a sheet seen from behind is turned over: the light is that of the side one sees"""
    P[back], N[back], UV[back] = P[back][:, ::-1], -N[back][:, ::-1], UV[back][:, ::-1]


def main():
    a = sys.argv[sys.argv.index('--') + 1:]
    opt = {'out': None, 'only': None, 'samples': SAMPLES, 'rays': RAYS}
    opt.update({k.lstrip('-'): v for k, v in zip(a[::2], a[1::2])})
    out = os.path.abspath(opt['out'])
    os.makedirs(os.path.join(out, 'models'), exist_ok=True)
    tex = kit.paint(out)
    lighten()
    for name, kind, w, h, d, mean, build in kit.ROOMS:
        if kind not in ('shop', 'hall') or (opt['only'] and name not in opt['only'].split(',')):
            continue
        t = time.time()
        kit.clear()
        room = kit.Room(name, kind, w, h, d, tex)
        build(room)
        P, N, UV, C, S = faces(room)
        all_, rays = len(P), int(opt['rays'])
        P, N, UV, C, S = divided(P, N, UV, C, S, room.slots, room)
        cut = len(P)
        n, side = seen(P, S, room.slots, room, rays)
        turn(side < 0, P, N, UV)
        ok = n > rays * 1e-6
        P, N, UV, C, S, n = (x[ok] for x in (P, N, UV, C, S, n))
        # ---- the people: those always there stand in the room when its light is worked out, the others come after it
        crew = os.path.join(out, 'people')
        who = rooms_people.groups(name) if os.path.exists(crew) else []

        def body(one):
            """somebody's faces that one sees (each often: nobody has holes from afar), his group after them"""
            alone = kit.Room(name, kind, w, h, d, tex)
            alone.slots = room.slots
            rooms_people.stand(alone, crew, [one])
            p = faces(alone)
            m, side = looked_at(P, S, room.slots, room, p[0])
            turn(side < 0, *p[:3])
            return [x[m > 0] for x in (*p, np.full(len(m), BODY), np.full(len(m), one[0]))]
        folk, some = [body(one) for one in who], [w for w in who if w[0] != rooms_people.STAFF]
        rooms_people.stand(room, crew, [w for w in who if w[0] == rooms_people.STAFF])
        # ---- what stands at the window: two sets of five pieces, each lit as it is with its own set there
        sets = []
        for q in range(2 if name in rooms_fronts.FRONTS else 0):
            pieces, mine = rooms_fronts.display(room, q), []
            for g, piece, _ in pieces:
                mine.append([*divided(*faces(piece), room.slots, room), g])
            at = np.cumsum([len(P)] + [len(m[0]) for m in mine])
            m, side = seen(np.concatenate([P] + [f[0] for f in mine]), np.concatenate([S] + [f[4] for f in mine]), room.slots, room, rays // 2)
            for i, f in enumerate(mine):
                m_, side_ = m[at[i]:at[i + 1]] * 2, side[at[i]:at[i + 1]]
                turn(side_ < 0, *f[:3])
                mine[i] = [*(x[m_ > rays * 1e-6] for x in (*f[:5], m_)), np.full(int((m_ > rays * 1e-6).sum()), f[5])]
                mine[i] = [np.concatenate(x) for x in zip(mine[i], *(body((f[5], p)) for p in pieces[i][1].folk))]
            whole = kit.Room('%s set %d' % (name, q), kind, w, h, d, tex)
            whole.slots = room.slots
            for g, piece, _ in pieces:
                whole.parts += piece.parts
                rooms_people.stand(whole, crew, [(g, p) for p in piece.folk])
            sets.append((whole, mine, pieces))
        t1 = time.time()
        room.build()
        k = exposure(room, mean)
        crowd = kit.Room(name + ' people', kind, w, h, d, tex)
        rooms_people.stand(crowd, crew, some)
        G = np.zeros(len(P), np.int64)
        for f in folk:
            if f[6][0] == rooms_people.STAFF:
                P, N, UV, C, S, n, G = (np.concatenate([x, y]) for x, y in zip((P, N, UV, C, S, n, G), f))
        groups, sky = lamps(bpy.data.objects[name]), window(room)
        light = lit_by(P, N, k, groups, sky, int(opt['samples']))
        # ---- the others, and the floor under each as his shade makes it: a sheet over it, which at its edge has the floor's own light
        base, all__ = {what: x for what, x in light.items()}, [[P, N, UV, C, S, n, G]]
        floor = np.nonzero((P[..., 2].max(axis=1) < .004) & (N[..., 2].min(axis=1) > .9))[0]

        def after(parts, up):
            """light on what comes into the room after it: (faces …, group) and (weight of the shade at every corner of the floor, group)"""
            late = [[*f, np.zeros(len(f[0]), int), np.ones((len(f[0]), 4))] for f in parts[0]]
            for x, g in parts[1]:
                near = x.max(axis=1) > 0
                at = floor[near]
                late.append([P[at] + np.array([0, 0, up], np.float32), N[at], UV[at], C[at], S[at], n[at], np.full(len(at), g), at, x[near] ** 2 * (3 - 2 * x[near])])
            late = [np.concatenate(x) for x in zip(*late)]
            more = lit_by(late[0].astype(np.float32), late[1].astype(np.float32), k, groups, sky, int(opt['samples']))
            for what, x in base.items():
                light[what] = np.concatenate([light[what], x[late[7]] + (more[what] - x[late[7]]) * late[8][..., None]]).astype(np.float32)
            all__.append(late[:7])
        if some:
            crowd.build()
            far = [(np.linalg.norm(P[floor][..., :2] - rooms_people.feet(p, crew), axis=2), g) for g, p in some]
            after(([f for f in folk if f[6][0] != rooms_people.STAFF], [(np.clip((SHADE[1] - x) / (SHADE[1] - SHADE[0]), 0, 1), g) for x, g in far]), .004)
            bpy.data.objects.remove(bpy.data.objects[crowd.name])
        for whole, mine, pieces in sets:
            whole.build()
            far = [(np.hypot(np.maximum(np.abs(P[floor][..., 0] - x) - .5, 0), np.maximum(P[floor][..., 1] - rooms_fronts.DEEP, 0)), g) for g, _, x in pieces]
            after((mine, [(np.clip(1 - x / .4, 0, 1), g) for x, g in far]), .006)
            bpy.data.objects.remove(bpy.data.objects[whole.name])
        room_n = len(P)
        P, N, UV, C, S, n, G = (np.concatenate(x).astype(x[0].dtype) for x in zip(*all__))
        print('MODEL %-10s %6d faces, %6d in pieces, %6d seen, %6d with who and what may be there; exposure %.3g; %.0f + %.0f s' % (name, all_, cut, room_n, len(P), k, t1 - t, time.time() - t1), flush=True)
        np.savez_compressed(os.path.join(out, 'models', name + '.npz'), P=P, N=N, UV=UV, C=C, S=S, seen=n, slots=np.array(room.slots), size=np.array([w, h, d]), exposure=k * kit.UNIT, G=G, **light)


if __name__ == '__main__':
    main()

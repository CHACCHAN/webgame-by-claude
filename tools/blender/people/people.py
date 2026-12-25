"""
The people of Shinjuku's streets: builds `public/models/people/` (the shapes, the atlas, the clips) and their sheets.

    blender -b -P tools/blender/people/people.py -- --work <folder> [--out <folder>] [--sheet <folder>] [--only <slot>[:<name>],…]

`--work` keeps the draped clothes and the laid shapes between runs (half an hour of draping, five minutes of rays); only
what is missing there, or named by `--only`, is made anew. `--sheet` draws them (people_sheet.py). Everything is made here from numbers: bodies of measured
proportions (people_body.py), clothes cut and draped over them (people_clothes.py), one net of tubes laid over each piece
(people_fit.py, people_shapes.py), gaits by the textbook (people_walk.py). No scan, no photograph, nobody's likeness.
"""
import argparse
import gzip
import json
import os
import pickle
import sys
import time

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import people_body as B  # noqa: E402
import people_clothes as C  # noqa: E402
import people_kit as K  # noqa: E402
import people_shapes as S  # noqa: E402
import people_walk as W  # noqa: E402
from people_fit import LEVELS, SLOTS, TUBES, grid, order, outwards  # noqa: E402

#: the atlas' width and height
SIZE = (2048, 2048)


# ---- making the shapes

def garment(name, folder):
    """drapes what a shape needs if it is not there yet"""
    path = f'{folder}/{name.replace(":", "-")}.npz'
    if not os.path.exists(path):
        v, q = C.cut(name)
        np.savez(path, v=v, q=q)
        print('draped', name, flush=True)


def shapes(work, only, part=None):
    """{slot: [shape]}: levels with places, normals, uv, class, bones, shares; and the squares of the atlas"""
    cloth, kept = f'{work}/cloth', f'{work}/shapes'
    os.makedirs(cloth, exist_ok=True)
    os.makedirs(kept, exist_ok=True)
    out, count = {}, 0
    for slot, names in S.SHAPES.items():
        out[slot] = []
        for name in names:
            path = f'{kept}/{slot}-{name.replace(":", "-")}.pickle'
            count += 1
            if part and count % part[1] != part[0]:
                continue
            if os.path.exists(path) and slot not in only and f'{slot}:{name}' not in only:
                out[slot].append(pickle.load(open(path, 'rb')))
                continue
            t = time.time()
            if slot == 'top':
                garment(f'{S.sexof(name)}:{S.TOPS[name]}', cloth)
            elif slot == 'skirt' or slot == 'bottom' and not name.endswith('bare'):
                garment(name, cloth)
            made = S.make(slot, name, cloth)
            keep = dict(slot=slot, name=name, tubes={})
            for tube, skin in made['tubes'].items():
                levels = []
                for l in skin.levels:
                    p = l['P'].reshape(-1, 3)
                    cls, bones, w = skin.weigh(p)
                    levels.append(dict(P=l['P'].astype(np.float32), N=l['N'].astype(np.float32), uv=l['uv'].astype(np.float32), cls=cls, bones=bones, w=w.astype(np.float32)))
                keep['tubes'][tube] = dict(levels=levels, normal=skin.normal.astype(np.float32), ao=skin.ao.astype(np.float32), b=skin.b.astype(np.float32), c=skin.c.astype(np.float32), bright=skin.bright.astype(np.float32))
                print(f'{slot} {name} {tube}: gap {skin.gap * 1000:.1f} mm, missed {skin.cover.missed * 100:.1f} %', flush=True)
            pickle.dump(keep, open(path, 'wb'))
            print(f'{slot} {name} {time.time() - t:.0f} s', flush=True)
            out[slot].append(keep)
    return out


# ---- the atlas

def pack(made, size=SIZE):
    """places every square on shelves; returns {(slot, name, tube): (x, y, w, h)} and the pictures (rows from v = 0 up)"""
    # (a head without its ears is painted like the one that has them)
    items = [(slot, s['name'], tube, *t['ao'].shape) for slot, list_ in made.items() for s in list_ if not s['name'].endswith('-under') for tube, t in s['tubes'].items()]
    items.sort(key=lambda i: (-i[3], -i[4], i[0], i[1], i[2]))
    gap, where, shelves = 4, {}, []
    for slot, name, tube, h, w in items:
        for shelf in shelves:
            if shelf[1] >= h and shelf[2] + w + gap <= size[0]:
                break
        else:
            y = shelves[-1][0] + shelves[-1][1] + gap if shelves else 0
            if y + h > size[1]:
                raise SystemExit(f'the atlas is full at {slot} {name} {tube}')
            shelf = [y, h, 0]
            shelves.append(shelf)
        where[slot, name, tube] = (shelf[2], shelf[0], w, h)
        shelf[2] += w + gap
    for s in made['head']:
        if s['name'].endswith('-under'):
            where['head', s['name'], 'head'] = where['head', s['name'].removesuffix('-under'), 'head']
    used = shelves[-1][0] + shelves[-1][1]
    a, b = np.zeros((size[1], size[0], 3), np.float32), np.zeros((size[1], size[0], 3), np.float32)
    a[:] = (.5, .5, 1)
    b[:] = (0, 0, .5)
    for slot, list_ in made.items():
        for s in list_:
            for tube, t in s['tubes'].items():
                x, y, w, h = where[slot, s['name'], tube]
                sheet = TUBES[tube].sheet
                one = np.stack([t['normal'][..., 0] * .5 + .5, t['normal'][..., 1] * .5 + .5, np.clip(t['ao'], 0, 1.1) / 1.1], -1)
                two = np.stack([t['b'], t['c'], t['bright'] * .5], -1)
                for img, tile in ((a, one), (b, two)):
                    # (its edges go on into the gap, so that a smaller picture of it does not mix with its neighbours)
                    p = np.pad(tile, ((2, 2), (2, 2), (0, 0)), 'edge')
                    if not sheet:
                        p[2:-2, :2], p[2:-2, -2:] = tile[:, -2:], tile[:, :2]
                    y0, x0 = max(y - 2, 0), max(x - 2, 0)
                    q = p[y0 - (y - 2):, x0 - (x - 2):]
                    q = q[:size[1] - y0, :size[0] - x0]
                    img[y0:y0 + q.shape[0], x0:x0 + q.shape[1]] = q
    return where, a, b, used


# ---- the file the game reads

#: 0.1 mm a step
STEP = 1e4
#: where the slots' vertices lie: slots that are drawn twice (the hands) are stored once
STORES = [k for k in dict.fromkeys(t.slot for t in TUBES.values())]


def store(made, where):
    """
    `people.bin`: a line of JSON, then the blocks it names (little endian). A slot's vertices are those of its tubes one
    after the other (`TUBES`' order), ring by ring; a shape that lacks a tube has it drawn together in one point.
    """
    blocks, listed, flips = [], [], {}

    def block(name, a):
        blocks.append((name, a))
    for name, t in TUBES.items():
        for list_ in made.values():
            for s in list_:
                if name in s['tubes']:
                    k = [outwards(l, grid(name, i)) for i, l in enumerate(s['tubes'][name]['levels'])]
                    if flips.setdefault(name, k[0]) != k[0] or any(x != k[0] for x in k[:3]):
                        raise SystemExit(f'{s["name"]} {name}: its faces look inwards {k}')
    for l in range(LEVELS):
        P, N, B_, C_, W_ = [], [], [], [], []
        for slot in STORES:
            tubes = [n for n, t in TUBES.items() if t.slot == slot]
            for s in made[slot]:
                for n in tubes:
                    r, c = len(TUBES[n].rings[l]), TUBES[n].columns[l] + 1
                    if n in s['tubes']:
                        v = s['tubes'][n]['levels'][l]
                        p, m = v['P'].reshape(-1, 3), v['N'].reshape(-1, 3)
                        cls, bones, w = v['cls'], v['bones'], v['w']
                    else:
                        p, m = np.zeros((r * c, 3)), np.tile([0, 1.0, 0], (r * c, 1))
                        cls, bones, w = np.zeros(r * c, int), np.zeros((r * c, 3), int), np.tile([1.0, 0, 0], (r * c, 1))
                    P.append(p), N.append(m), C_.append(cls), B_.append(bones), W_.append(w)
        P, N, C_, B_, W_ = (np.concatenate(x) for x in (P, N, C_, B_, W_))
        block(f'place{l}', np.round(P * STEP).astype('<i2'))
        # a normal on an octahedron
        n = N / np.abs(N).sum(1)[:, None]
        o = np.where((n[:, 1] >= 0)[:, None], n[:, [0, 2]], (1 - np.abs(n[:, [2, 0]])) * np.where(n[:, [0, 2]] >= 0, 1, -1))
        block(f'normal{l}', np.round(o * 127).astype('i1'))
        block(f'bones{l}', (B_[:, 0] + 32 * B_[:, 1] + 1024 * B_[:, 2]).astype('<u2'))
        block(f'class{l}', C_.astype('u1'))
        block(f'share{l}', np.round(W_[:, :2] * 255).astype('u1'))
    # the clips: a row a frame (the first once more at the end), three texels a bone
    figures, rows, at, bodies, overs = {}, [], 0, [], []
    clips = {s: W.clips(B.JOINTS[s], s) for s in 'mw'}

    def lay(m):
        """bones × frames × 3 × 4 → frames × (3 · bones) × 4"""
        nonlocal at
        m = np.concatenate([m, m[:, :1]], 1)
        rows.append(np.moveaxis(m, 0, 1).reshape(m.shape[1], -1, 4))
        first, at = at, at + 3 * len(m)
        return first
    for sex, c in clips.items():
        arm = {k: {n: m for n, m in c[k]} for k in ('arm_l', 'arm_r')}
        head = {n: m for n, m in c['head']}
        for name, stride, speed, m in c['body']:
            bodies.append(dict(sex=sex, name=name, stride=round(stride, 4), speed=speed, at=lay(np.concatenate([m, arm['arm_l'][name], arm['arm_r'][name], head[name]]))))
        names = [n for n, *_ in c['body']]
        for n in arm['arm_l']:
            if n not in names:
                overs.append(dict(sex=sex, part='arm', name=n, at=lay(np.concatenate([arm['arm_l'][n], arm['arm_r'][n]]))))
        for n in head:
            if n not in names:
                overs.append(dict(sex=sex, part='head', name=n, at=lay(head[n])))
        j = B.JOINTS[sex]
        figures[sex] = dict(high=round(float(j['top'][1]), 4), eye=round(float(j['head'][1] + .057), 4), grip=[round(float(x), 4) for x in c['figure'].grip])
    block('clips', np.concatenate(rows, 1).astype('<f2'))
    head = dict(
        about="the people of Shinjuku's streets: tools/blender/people/people.py", atlas=[SIZE[0], int(where['used'])], step=STEP, clip=[at, W.FRAMES + 1], body=len(W.BODY), arm=len(W.ARM), head=len(W.HEAD),
        tubes=[dict(name=n, slot=t.slot, mirrored=t.mirrored, flip=flips.get(n, 1), rings=[len(r) for r in t.rings], columns=list(t.columns), v=[[round(float(rowed(n, made, r)), 5) for r in rr] for rr in t.rings]) for n, t in TUBES.items()],
        slots=STORES, shapes={k: S.SHAPES[k] for k in STORES},
        squares={k: [{t: list(where[k, s['name'], t]) for t in s['tubes']} for s in made[k]] for k in STORES},
        figures=figures, clips=bodies, overs=overs, blocks=[],
    )
    body, pos = [], 0
    for name, a in blocks:
        # (columns of alike numbers side by side pack better)
        q = a if a.ndim == 1 or name == 'clips' else a.T
        raw = np.ascontiguousarray(q).tobytes()
        raw += b'\0' * (-len(raw) % 4)
        head['blocks'].append(dict(name=name, type=a.dtype.str.lstrip('|<'), at=pos, count=int(a.size), of=1 if a.ndim == 1 else a.shape[-1]))
        body.append(raw)
        pos += len(raw)
    line = json.dumps(head, separators=(',', ':'), ensure_ascii=False).encode()
    line += b' ' * (-(len(line) + 4) % 4)
    return len(line).to_bytes(4, 'little') + line + b''.join(body)


def rowed(tube, made, r):
    """a ring's place in its square (0 … 1 of the square's height), as people_fit.Skin.level lays it"""
    h = next(s['tubes'][tube]['ao'].shape[0] for list_ in made.values() for s in list_ if tube in s['tubes'])
    return 1.2 / h if r < 0 else 1 - 1.2 / h if r > 1 else (3 + np.clip(r, 0, 1) * (h - 6)) / h


# ---- posing (as the game's shader does it), for the sheets

class Poser:
    def __init__(self):
        self.clips = {s: W.clips(B.JOINTS[s], s) for s in 'mw'}

    def bones(self, sex, body, frame, left=None, right=None, look=None):
        """the matrices of a pose: {class: bones × 3 × 4}"""
        c = self.clips[sex]
        pick = lambda rows, n: next(r[-1] for r in rows if r[0] == n)
        full = lambda m: np.concatenate([m, np.broadcast_to([[0, 0, 0, 1.0]], m.shape[:-2] + (1, 4))], -2)
        b = full(pick(c['body'], body)[:, frame])
        chest = b[W.BODY.index('chest')]
        rel = {1: pick(c['arm_l'], left or body)[:, frame], 2: pick(c['arm_r'], right or body)[:, frame], 3: pick(c['head'], look or body)[:, frame]}
        out = {0: b}
        for k, m in rel.items():
            r = np.zeros((32, 4, 4))
            r[:len(m)] = chest @ full(m)
            r[31] = chest
            out[k] = r
        return out

    def place(self, bones, level, side):
        """the vertices of a tube in a pose"""
        P, N = level['P'].reshape(-1, 3).astype(float), level['N'].reshape(-1, 3).astype(float)
        cls, idx, w = level['cls'].copy(), level['bones'].copy(), level['w']
        if side < 0:
            P, N = P * (-1, 1, 1), N * (-1, 1, 1)
            legs = (cls == 0) & True
            for k in range(3):
                m = legs & (idx[:, k] >= 3) & (idx[:, k] <= 6)
                idx[m, k] += 4
            cls[level['cls'] == 1] = 2
        out, nor = np.zeros_like(P), np.zeros_like(N)
        for c in np.unique(cls):
            m = cls == c
            M = bones[c][idx[m]]
            T = (M * w[m][..., None, None]).sum(1)
            out[m] = np.einsum('nij,nj->ni', T[:, :3, :3], P[m]) + T[:, :3, 3]
            nor[m] = np.einsum('nij,nj->ni', T[:, :3, :3], N[m])
        return out, nor


class Stage:
    """dressed and posed figures in Blender, lit and painted from the atlas as in the game"""

    def __init__(self, made, where, one, two, used):
        import bpy
        self.bpy, self.made, self.where, self.poser = bpy, made, where, Poser()
        K.empty_scene()
        self.images = []
        self.high = one.shape[0]
        for name, px in (('one', one), ('two', two)):
            im = bpy.data.images.new(name, px.shape[1], px.shape[0], float_buffer=True, is_data=True)
            im.pixels.foreach_set(np.concatenate([px, np.ones(px.shape[:2] + (1,), np.float32)], -1).ravel())
            im.update()
            self.images.append(im)
        self.paints = {}

    def paint(self, a, b, c, rough, ends=False):
        """`ends`: hair, which is not there where the second colour would be"""
        key = a, b, c, rough, ends
        if key in self.paints:
            return self.paints[key]
        m = self.bpy.data.materials.new('p')
        m.use_nodes = True
        t = m.node_tree
        N, L = t.nodes, t.links
        p = N['Principled BSDF']
        p.inputs['Roughness'].default_value = rough
        p.inputs['Specular IOR Level'].default_value = .35
        tex = []
        for im in self.images:
            n = N.new('ShaderNodeTexImage')
            n.image, n.interpolation = im, 'Linear'
            tex.append(n)
        s1, s2 = N.new('ShaderNodeSeparateColor'), N.new('ShaderNodeSeparateColor')
        L.new(tex[0].outputs[0], s1.inputs[0])
        L.new(tex[1].outputs[0], s2.inputs[0])

        def math_(op, x, y):
            n = N.new('ShaderNodeMath')
            n.operation = op
            for i, v in enumerate((x, y)):
                if isinstance(v, (int, float)):
                    n.inputs[i].default_value = v
                else:
                    L.new(v, n.inputs[i])
            return n.outputs[0]
        # z from x and y
        x, y = math_('SUBTRACT', math_('MULTIPLY', s1.outputs[0], 2), 1), math_('SUBTRACT', math_('MULTIPLY', s1.outputs[1], 2), 1)
        z = math_('SQRT', math_('MAXIMUM', math_('SUBTRACT', math_('SUBTRACT', 1, math_('MULTIPLY', x, x)), math_('MULTIPLY', y, y)), .01), 0)
        joined = N.new('ShaderNodeCombineColor')
        L.new(s1.outputs[0], joined.inputs[0])
        L.new(s1.outputs[1], joined.inputs[1])
        L.new(math_('ADD', math_('MULTIPLY', z, .5), .5), joined.inputs[2])
        nm = N.new('ShaderNodeNormalMap')
        nm.uv_map = 'uv'
        L.new(joined.outputs[0], nm.inputs['Color'])
        L.new(nm.outputs[0], p.inputs['Normal'])

        def mix(x, y, f):
            n = N.new('ShaderNodeMix')
            n.data_type = 'RGBA'
            for i, v in ((6, x), (7, y)):
                if isinstance(v, tuple):
                    n.inputs[i].default_value = (*v, 1)
                else:
                    L.new(v, n.inputs[i])
            L.new(f, n.inputs[0])
            return n.outputs[2]
        col = mix(K.srgb(a) if ends else mix(K.srgb(a), K.srgb(b), s2.outputs[0]), K.srgb(c), s2.outputs[1])
        if ends:
            L.new(math_('LESS_THAN', s2.outputs[0], .5), p.inputs['Alpha'])
            m.surface_render_method = 'DITHERED'
        shade = math_('MULTIPLY', math_('MULTIPLY', s1.outputs[2], 1.1), math_('MULTIPLY', s2.outputs[2], 2))
        n = N.new('ShaderNodeVectorMath')
        n.operation = 'SCALE'
        L.new(col, n.inputs[0])
        L.new(shade, n.inputs['Scale'])
        L.new(n.outputs[0], p.inputs['Base Color'])
        self.paints[key] = m
        return m

    def figure(self, look, at=(0, 0, 0), yaw=0.0, level=0, clip='walk', frame=0, left=None, right=None, gaze=None):
        """look: {slot: (shape, colour A, B, C, roughness)}"""
        bpy, sex = self.bpy, look['sex']
        bones = self.poser.bones(sex, clip, frame, left, right, gaze)
        c, s = np.cos(yaw), np.sin(yaw)
        for slot, it in look.items():
            if slot in ('sex', 'scale') or it is None:
                continue
            name, *cols, rough = it
            store = 'hand' if slot.startswith('hand') else slot
            shape = next(x for x in self.made[store] if x['name'] == name)
            for tube, side in order():
                if tube not in shape['tubes'] or slot == 'hand_l' and side < 0 or slot == 'hand_r' and side > 0:
                    continue
                l = shape['tubes'][tube]['levels'][level]
                P, N = self.poser.place(bones, l, side)
                tri = grid(tube, level)
                if outwards(shape['tubes'][tube]['levels'][level], tri) * side < 0:
                    tri = tri[:, ::-1]
                a, b, d = P[tri[:, 0]], P[tri[:, 1]], P[tri[:, 2]]
                tri = tri[np.linalg.norm(np.cross(b - a, d - a), axis=1) > 1e-10]
                g = look.get('scale', (1, 1))
                P = P * (g[0] * g[1], g[0], g[0] * g[1])
                P = np.stack([P[:, 0] * c + P[:, 2] * s, P[:, 1], P[:, 2] * c - P[:, 0] * s], -1) + at
                o = K.blend(f'{slot}-{tube}', P, tri, self.paint(*cols, rough, slot == 'hair'))
                me = o.data
                x, y, w, h = self.where[store, name, tube]
                uv = l['uv'].reshape(-1, 2)
                co = np.empty(len(me.loops), int)
                me.loops.foreach_get('vertex_index', co)
                layer = me.uv_layers.new(name='uv')
                q = np.stack([(x + uv[co, 0] * w) / one_w, (y + uv[co, 1] * h) / self.high], -1) if (one_w := self.images[0].size[0]) else None
                layer.data.foreach_set('uv', q.astype(np.float32).ravel())
                n = np.stack([N[:, 0] * c + N[:, 2] * s, N[:, 1], N[:, 2] * c - N[:, 0] * s], -1)
                me.normals_split_custom_set_from_vertices([(v[0], -v[2], v[1]) for v in n / np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]])


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--work', required=True)
    p.add_argument('--out')
    p.add_argument('--sheet')
    p.add_argument('--pictures', default='front,back,heads,walk', help='which of the sheets')
    p.add_argument('--only', default='')
    p.add_argument('--part', help='i/n: only makes every n-th shape (several of these at once share the work)')
    a = p.parse_args(sys.argv[sys.argv.index('--') + 1:])
    part = tuple(int(x) for x in a.part.split('/')) if a.part else None
    made = shapes(a.work, set(filter(None, a.only.split(','))), part)
    if part:
        sys.exit()
    where, one, two, used = pack(made)
    print('atlas', SIZE, 'used rows', used, flush=True)
    if a.out:
        os.makedirs(a.out, exist_ok=True)
        used = (used + 15) // 16 * 16
        data = store(made, dict(where, used=used))
        with open(f'{a.out}/people.bin', 'wb') as f:
            f.write(gzip.compress(data, 9, mtime=0))
        # (the two pictures as bytes, rows from v = 0; `frontend/tools/people-atlas.cjs` makes WebP of them)
        for name, px in (('cloth', one), ('dye', two)):
            np.round(np.clip(px[:used], 0, 1) * 255).astype(np.uint8).tofile(f'{a.work}/{name}-{SIZE[0]}x{used}.rgb')
        print('people.bin', os.path.getsize(f'{a.out}/people.bin'), 'bytes', flush=True)
    if a.sheet:
        import people_sheet
        people_sheet.sheet(Stage(made, where, one, two, used), a.sheet, a.pictures.split(','))

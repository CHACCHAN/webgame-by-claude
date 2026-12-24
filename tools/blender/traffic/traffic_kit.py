"""
The town's own vehicles in Blender: from a vehicle's numbers (`traffic_shape.py`, the vehicle's own script) to its GLB.

  1. `pictures`: small scenes of what a flat texture cannot say by itself (a wheel, a lamp's inside, a grille, the seats
     behind the glass) are rendered head-on;
  2. the painter (`traffic_paint.py`, the host's python with PIL and cv2) lays them and everything drawn into one texture;
  3. the body's two charts are cut along the edges of windows, lamps and trim and bent onto its surface; wheels, mirrors
     and the like are added; all goes into one file with the four parts the traffic knows (paint, gloss, matte, lamp).

Frame: the game's (`prop_kit.py`): metres, +Y up, +Z ahead, +X left.
"""
import importlib.util
import json
import math
import os
import shutil
import struct
import subprocess
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.geometry import delaunay_2d_cdt

HERE = os.path.dirname(os.path.abspath(__file__))
for _d in (HERE, os.path.join(HERE, '..', 'props')):
    if _d not in sys.path:
        sys.path.insert(0, _d)

import prop_kit as K  # noqa: E402
from prop_kit import M, B, move, rot_x, rot_y, rot_z  # noqa: E402,F401
from traffic_shape import *  # noqa: E402,F403
from traffic_shape import dense, inside, untangle  # noqa: E402,F401

FINISHES = ('paint', 'gloss', 'matte', 'lamp')


class Kit:
    """collects a vehicle's triangles: per finish the corners' place, normal, place in the texture and shine"""

    def __init__(self, design):
        self.d = design
        self.bags = {f: [[], [], [], []] for f in FINISHES}
        self.skins = {}

    # ------------------------------------------------------------------------------------------ the body
    def shell(self, turn=9.0, most=0.32, cols=(0.0, 0.3, 0.58, 0.82), rows=(), extra=(), clear=0.012):
        """
        The body: `cols` = shares of the half width at which the front, the roof and the back get rows of corners, `rows` =
        [(y0, y1, step along)] of the side.
        """
        d, body = self.d, self.d.body
        # where the edges of regions cross the line between the charts, both get a corner there
        s0 = np.linspace(0, body.length, 1600)
        line = body.seam(s0)
        cross = list(extra)
        for r in d.regions:
            poly = r.poly
            if r.chart == 'over':
                for x, s in poly:
                    if abs(abs(x) - np.interp(s, s0, line[:, 0])) < 1.5e-3:
                        cross.append(s)
                gap = np.abs(poly[:, 0]) - np.interp(poly[:, 1], s0, line[:, 0])
                for i in np.where(gap * np.roll(gap, -1) < 0)[0]:
                    j = (i + 1) % len(poly)
                    if min(abs(gap[i]), abs(gap[j])) > 1.5e-3:
                        cross.append(poly[i, 1] + (poly[j, 1] - poly[i, 1]) * gap[i] / (gap[i] - gap[j]))
        cross = sorted(cross)
        cross = [c for i, c in enumerate(cross) if i == 0 or c - cross[i - 1] > 2e-3]
        st = body.stations(turn, most, cross)
        seam = body.seam(st)
        bad = np.abs(body.side(seam[:, 2], seam[:, 1]) - seam).max(1)
        if bad[1:-1].max() > 4e-3:
            for i in np.where(bad > 4e-3)[0]:
                print(f'NOTE the charts do not meet at s {st[i]:.3f}: {1000 * bad[i]:.1f} mm, {np.round(seam[i], 3)}')
        r45 = [body.seam(st, a) for a in (67.5, 90.0)]
        # ---- over: rows across at every station
        half = [r45[0][:, 0], r45[1][:, 0]] + [r45[1][:, 0] * c for c in sorted(cols, reverse=True) if c]
        pts = np.stack([np.stack([x, st], 1) for x in half + ([0 * st] if 0.0 in cols else []) + [-x for x in half[::-1]]])
        edge = np.concatenate([np.stack([seam[:, 0], st], 1), np.stack([-seam[::-1, 0], st[::-1]], 1)])
        self._chart('over', edge, np.concatenate([seam, seam[::-1] * [-1, 1, 1]]), pts, clear)
        # ---- the side(s)
        low = self._sill(seam)
        edge = np.concatenate([seam[:, [2, 1]], low])
        place = np.concatenate([seam, np.full((len(low), 3), np.nan)])
        r = [body.seam(st, a)[:, [2, 1]] for a in (45 - 22.5, 0.0)]
        z1, z0 = seam[:, 2].max(), seam[:, 2].min()
        for y0, y1, step in rows:
            for y in (y0, y1):
                n = int(np.ceil((z1 - z0) / step))
                r.append(np.stack([np.linspace(z0, z1, n + 1), np.full(n + 1, y)], 1))
        for chart in (('left', 'right') if d.split else ('side',)):
            self._chart(chart, edge, place, r, clear)

    def _sill(self, seam):
        """the body's lower edge from the back to the front, with the arches cut out"""
        d, z, out = self.d, seam[-1, 2], []
        y0, y1 = seam[-1, 1], seam[0, 1]
        front = seam[0, 2]
        low = (lambda q: np.interp(q, [z, z + 0.12, front - 0.12, front], [y0, d.sill, d.sill, y1])) if not callable(d.sill) else d.sill
        q = z
        for cz, cy, r in sorted(d.arches):
            ya, yb = float(low(cz - r)), float(low(cz + r))
            before, after = (math.sqrt(max(0.0, r * r - (y - cy) ** 2)) for y in (ya, yb))
            out += [(a, float(low(a))) for a in np.linspace(q, cz - before, max(2, int((cz - before - q) / 0.3) + 1))[1:]]
            a0 = math.atan2(ya - cy, -before)
            a0 = a0 if a0 > 0 else a0 + 2 * math.pi
            a1 = math.atan2(yb - cy, after)
            n = max(6, round((a0 - a1) / math.radians(12.3)))
            out += [(cz + r * math.cos(a0 + (a1 - a0) * k / n), cy + r * math.sin(a0 + (a1 - a0) * k / n)) for k in range(1, n + 1)]
            q = cz + after
        out += [(a, float(low(a))) for a in np.linspace(q, front, max(2, int((front - q) / 0.3) + 1))[1:-1]]
        self.low = np.array([(z, y0)] + out + [(front, y1)])
        return np.array(out)

    def _chart(self, chart, edge, place, pts, clear):
        d, body = self.d, self.d.body
        kind = 'over' if chart == 'over' else 'side'
        regions = [r for r in d.regions if r.chart == chart or (r.chart == 'side' and kind == 'side')]
        verts, lines = [tuple(p) for p in edge], [(i, (i + 1) % len(edge)) for i in range(len(edge))]
        for r in regions:
            poly = [p for i, p in enumerate(r.poly) if np.hypot(*(p - r.poly[i - 1])) > 1e-4]
            n = len(verts)
            verts += [tuple(p) for p in poly]
            lines += [(n + i, n + (i + 1) % len(poly)) for i in range(len(poly))]
        # The rows of corners keep off the lines and off each other. Neighbours are joined, along a row and (a grid) across
        # them, or triangles would reach over a row to the next one: teeth in the light on a rounded edge.
        V = np.array(verts)
        a, b = V[[l[0] for l in lines]], V[[l[1] for l in lines]]
        ab, free = b - a, np.zeros((0, 2))
        cross = lambda u, v: u[..., 0] * v[..., 1] - u[..., 1] * v[..., 0]

        def join(i, j):
            if i < 0 or j < 0:
                return
            q, p = np.array(verts[i]), np.array(verts[j])
            if not np.any((cross(p - q, a - q) * cross(p - q, b - q) < 0) & (cross(ab, q - a) * cross(ab, p - a) < 0)):
                lines.append((i, j))

        ids = []
        for row in pts:
            room, ids = inside(edge, row), ids + [[]]
            for i, p in enumerate(row):
                t = np.clip(np.sum((p - a) * ab, 1) / np.maximum(np.sum(ab * ab, 1), 1e-12), 0, 1)
                if not room[i] or np.min(np.sum((a + ab * t[:, None] - p) ** 2, 1)) < clear * clear or (len(free) and np.min(np.sum((free - p) ** 2, 1)) < (0.8 * clear) ** 2):
                    ids[-1].append(-1)
                    continue
                free = np.concatenate([free, [p]])
                verts.append(tuple(p))
                ids[-1].append(len(verts) - 1)
                join(ids[-1][-2] if i else -1, ids[-1][-1])
        if kind == 'over':
            for r0, r1 in zip(ids[:-1], ids[1:]):
                for i, j in zip(r0, r1):
                    join(i, j)
        out, _, faces, orig, _, _ = delaunay_2d_cdt([Vector(v) for v in verts], lines, [], 0, 1e-5, True)
        out, tri = np.array([tuple(v) for v in out]), np.array(faces)
        mid = out[tri].mean(1)
        good = inside(edge, mid)
        tri, mid = tri[good], mid[good]
        a, b, c = out[tri[:, 0]], out[tri[:, 1]], out[tri[:, 2]]
        area = 0.5 * ((b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0])
        tri, mid, area = tri[np.abs(area) > 1e-8], mid[np.abs(area) > 1e-8], area[np.abs(area) > 1e-8]
        which = np.full(len(tri), -1)
        for i, r in enumerate(regions):
            which[inside(r.poly, mid)] = i
        # ---- onto the surface
        P = body.over(out[:, 0], out[:, 1]) if kind == 'over' else body.side(out[:, 0], out[:, 1])
        N = body.normal(kind, out[:, 0], out[:, 1])
        for i, o in enumerate(orig):
            for k in o:
                if k < len(place) and not np.isnan(place[k][0]):
                    p = place[k]
                    P[i], s = p * [np.sign(p[0]), 1, 1], None
                    N[i] = self._edge_normal(P[i])
        if kind == 'over':
            left = out[:, 0] >= 0
            P[:, 0], N[:, 0] = np.where(left, 1, -1) * np.abs(P[:, 0]), np.where(left, 1, -1) * N[:, 0]
        for side in ((1,) if kind == 'over' else (1, -1)):
            if (chart == 'left' and side < 0) or (chart == 'right' and side > 0):
                continue
            Q, m = P * [side, 1, 1], N * [side, 1, 1]
            uv = np.stack(d.sheets[chart].px(out[:, 0], out[:, 1]), 1) / np.array(d.size)
            # (the way round: as the normals say)
            t = tri.copy()
            g = np.cross(Q[t[:, 1]] - Q[t[:, 0]], Q[t[:, 2]] - Q[t[:, 0]])
            back = np.sum(g * m[t].mean(1), 1) < 0
            t[back] = t[back][:, [0, 2, 1]]
            for i in range(-1, len(regions)):
                f = t[which == i]
                if not len(f):
                    continue
                finish, shine, own, at = ('paint', None, None, uv) if i < 0 else (regions[i].finish, regions[i].shine, regions[i].own, uv)
                if own:
                    at = np.stack(d.sheets[own[0]].px(*own[1](out[:, 0], out[:, 1], side)), 1) / np.array(d.size)
                self.put(finish, Q[f], m[f], at[f], shine)

    def _edge_normal(self, p):
        """on the line between the charts both must say the same"""
        n = self.d.body.normal('side', np.array([p[2]]), np.array([p[1]]))[0]
        return n

    def put(self, finish, P, N, uv, shine=None):
        """triangles (n, 3, 3) with their normals, places in the texture (n, 3, 2)"""
        shine = shine or (STEADY if finish == 'lamp' else PLAIN)
        n = len(P)
        for bag, v in zip(self.bags[finish], (P, N, uv, np.broadcast_to(np.array(shine, float), (n, 3, 3)))):
            bag.append(np.asarray(v, float).reshape(n * 3, -1))

    # ------------------------------------------------------------------------------------------ parts
    def skin(self, finish, sheet, shine=None, plane=None):
        """
        A material for parts: its finish and where in the texture it lies: the middle of a sheet, or by `plane`, a function
        from a corner's place to the sheet's (a, b).
        """
        key = f'{finish}|{sheet}|{shine}|{id(plane) if plane else 0}'
        m = bpy.data.materials.get(key) or bpy.data.materials.new(key)
        self.skins[key] = (finish, sheet, shine, plane)
        return m

    def take(self, m, sharp=38.0, mirror=False):
        """a finished M; mirror: and once more on the other side"""
        ob = m.build(sharp=sharp)
        me = ob.data
        me.calc_loop_triangles()
        lt = np.empty(len(me.loop_triangles) * 3, int)
        me.loop_triangles.foreach_get('loops', lt)
        mat = np.empty(len(me.loop_triangles), int)
        me.loop_triangles.foreach_get('material_index', mat)
        vi = np.empty(len(me.loops), int)
        me.loops.foreach_get('vertex_index', vi)
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get('co', co)
        cn = np.empty(len(me.loops) * 3)
        me.corner_normals.foreach_get('vector', cn)
        co, cn = co.reshape(-1, 3)[:, [0, 2, 1]] * [1, 1, -1], cn.reshape(-1, 3)[:, [0, 2, 1]] * [1, 1, -1]
        P, N, tri = co[vi][lt].reshape(-1, 3, 3), cn[lt].reshape(-1, 3, 3), None
        for i, slot in enumerate(me.materials):
            f = mat == i
            if not f.any():
                continue
            finish, sheet, shine, plane = self.skins[slot.name]
            s = self.d.sheets[sheet]
            p, n = P[f], N[f]
            for side in ((1, -1) if mirror else (1,)):
                q = p * [side, 1, 1]
                if plane:
                    a, b = plane(q[..., 0], q[..., 1], q[..., 2])
                    uv = np.stack(s.px(a, b), -1) / np.array(self.d.size)
                else:
                    uv = np.broadcast_to((np.array([s.x + s.w / 2, s.y + s.h / 2]) / np.array(self.d.size)), (*q.shape[:2], 2))
                m2 = n * [side, 1, 1]
                if side < 0:
                    q, m2, uv = q[:, ::-1], m2[:, ::-1], uv[:, ::-1]
                self.put(finish, q, m2, uv, shine)
        bpy.data.objects.remove(ob)
        return self

    def count(self):
        return sum(len(np.concatenate(b[0])) // 3 if b[0] else 0 for b in self.bags.values())

    # ------------------------------------------------------------------------------------------ the file
    def write(self, path, texture, extras):
        """one mesh, a primitive a finish; corners alike are one"""
        parts, blob, views, accs = [], b'', [], []

        def view(b, target=None):
            nonlocal blob
            blob += b'\0' * (-len(blob) % 4)
            views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(b), **({'target': target} if target else {})})
            blob += b
            return len(views) - 1

        def acc(a, kind, comp, **more):
            accs.append({'bufferView': view(a.tobytes(), 34963 if kind == 'SCALAR' else 34962), 'componentType': comp, 'count': len(a), 'type': kind, **more})
            return len(accs) - 1

        for i, f in enumerate(FINISHES):
            P, N, T, C = (np.concatenate(b) for b in self.bags[f])
            T = np.clip(T, 0, 1)
            key = np.concatenate([np.round(P * 1e5), np.round(N * 500), np.round(T * 2e5), np.round(C * 255)], 1).astype(np.int64)
            _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
            inv = inv.ravel()
            # (in the order they came, so that a change in one part leaves the others' numbers alone)
            order = np.argsort(first)
            rank = np.empty(len(order), int)
            rank[order] = np.arange(len(order))
            pick, idx = first[order], rank[inv]
            t = idx.reshape(-1, 3)
            t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
            p = P[pick].astype('<f4')
            n = N[pick] / np.maximum(np.linalg.norm(N[pick], axis=1, keepdims=True), 1e-9)
            attrs = {
                'POSITION': acc(p, 'VEC3', 5126, min=p.min(0).tolist(), max=p.max(0).tolist()),
                'NORMAL': acc(n.astype('<f4'), 'VEC3', 5126),
                'TEXCOORD_0': acc(T[pick].astype('<f4'), 'VEC2', 5126),
                'COLOR_0': acc(np.c_[C[pick]].astype('<f4'), 'VEC3', 5126),
            }
            parts.append({'attributes': attrs, 'indices': acc(t.ravel().astype('<u4'), 'SCALAR', 5125), 'material': i})
            print(f'  {f}: {len(t)} triangles, {len(p)} corners')
        image = view(open(texture, 'rb').read())
        mats = [{'name': f, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': r}, 'doubleSided': True}
                for f, r in zip(FINISHES, (0.35, 0.08, 0.7, 0.12))]
        doc = {
            'asset': {'version': '2.0', 'generator': 'tools/blender/traffic'}, 'scene': 0,
            'scenes': [{'nodes': [0], 'extras': extras}], 'nodes': [{'mesh': 0, 'name': extras['id']}],
            'meshes': [{'name': extras['id'], 'primitives': parts}], 'materials': mats,
            'textures': [{'source': 0, 'sampler': 0}], 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}],
            'images': [{'bufferView': image, 'mimeType': 'image/png', 'name': extras['id']}],
            'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}],
        }
        blob += b'\0' * (-len(blob) % 4)
        doc['buffers'][0]['byteLength'] = len(blob)
        j = json.dumps(doc, separators=(',', ':')).encode()
        j += b' ' * (-len(j) % 4)
        with open(path, 'wb') as fh:
            fh.write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(j) + 8 + len(blob)))
            fh.write(struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(blob), b'BIN\0') + blob)
        print(f'TRIS {extras["id"]}: {self.count()}')

    # ------------------------------------------------------------------------------------------ what every vehicle has
    def wheel(self, z, x, r, width, rim, dish=0.02, sheet='wheel', seg=24, hub=0.05, twin=0.0, tread='rubber'):
        """
        A pair of wheels: x = the tyre's outer face, rim = the rim's radius; the sheet shows wheel and tyre from the side,
        its middle the hub. twin: m from this tyre's middle to a second one inside.
        """
        face = self.skin('matte', sheet, plane=lambda px, py, pz: (pz - z, py - r))
        dark = self.skin('matte', tread)
        for at in ((0.0, twin) if twin else (0.0,)):
            m, o = M('wheel'), x - at
            h, i = r - rim, o - width
            prof = [(rim - 0.004, o - 0.012), (rim + 0.3 * h, o - 0.001), (rim + 0.72 * h, o - 0.004), (r - 0.012, o - 0.016), (r, o - 0.034)]
            ring = lambda rr, xx: [(xx, r + rr * math.sin(2 * math.pi * k / seg), z + rr * math.cos(2 * math.pi * k / seg)) for k in range(seg)]
            rings = [ring(*q) for q in prof]
            if not at:
                m.loft(face, [ring(hub, o - dish - 0.004), ring(rim * 0.62, o - dish - 0.012), ring(rim - 0.022, o - dish * 0.6 - 0.018), *rings], cap0=True, cap1=False)
                m.loft(dark, [rings[-1], ring(r, i + 0.034), ring(r - 0.03, i + 0.004), ring(rim, i)], cap0=False, cap1=False)
            else:
                m.loft(dark, [ring(r - 0.03, o - 0.004), ring(r, o - 0.034), ring(r, i + 0.034), ring(r - 0.03, i + 0.004), ring(rim, i)], cap0=False, cap1=False)
            self.take(m, sharp=60, mirror=True)
        self.feet = getattr(self, 'feet', []) + [(x - (width + twin) / 2, z, (width + twin) / 2)]
        self.radius = r
        return self

    def housings(self, inner, sheet='dark'):
        """the dark hollows round the wheels, from behind the arches' edges to `inner` (x)"""
        m, d = M('housing'), self.d
        dark = self.skin('matte', sheet)
        for cz, cy, r in d.arches:
            pts = [(z, y) for z, y in self.low if abs(math.hypot(z - cz, y - cy) - r) < 2e-3]
            pts = [pts[0], *pts[2:-2:2], pts[-1]]
            # (a little wider than the arch: its edge shows before it)
            out = [(d.body.side(np.array([z]), np.array([y]))[0][0] - 0.012, cy + (y - cy) * 1.022, cz + (z - cz) * 1.022) for z, y in pts]
            m.loft(dark, [out, [(inner, y, z) for _, y, z in out]], close=False, cap0=False, cap1=False)
            m.quad(dark, [(inner, y, z) for _, y, z in out])
        return self.take(m, mirror=True)

    def lips(self, by=0.015, sheet='body'):
        """the arches' edges, turned inwards: painted, black where they end in a black sill"""
        m, d = M('lips'), self.d
        trim = [r.poly for r in d.regions if r.chart != 'over' and r.finish == 'matte']
        for cz, cy, r in d.arches:
            pts = [(z, y) for z, y in self.low if abs(math.hypot(z - cz, y - cy) - r) < 2e-3]
            out = [d.body.side(np.array([z]), np.array([y]))[0] for z, y in pts]
            # (a hair before the hollow behind them, `housings`)
            deep = [(q[0] - by, cy + (q[1] - cy) * 0.988, cz + (q[2] - cz) * 0.988) for q in out]
            beside = np.array([(z + (z - cz) * 0.02, y + 0.004) for z, y in pts])
            black = np.any([inside(q, beside) for q in trim], 0) if trim else np.zeros(len(beside), bool)
            black, i = black[:-1] | black[1:], 0
            while i < len(black):
                j = i
                while j < len(black) and black[j] == black[i]:
                    j += 1
                m.loft(self.skin('matte', 'dark') if black[i] else self.skin('paint', sheet, FOLD), [[tuple(q) for q in out[i:j + 1]], deep[i:j + 1]], close=False, cap0=False, cap1=False)
                i = j
        return self.take(m, mirror=True)

    def under(self, y, inner, sheet='dark', by=0.012):
        """the floor at the height y: a little inside the body's lower edge all round, `inner` (x) beside the wheels"""
        d, B, m = self.d, self.d.body, M('floor')
        across = np.linspace(0, 1, 5)

        def end(s):
            w = B.seam(np.array([s]))[0, 0]
            return B.over(across * w, np.full(5, s))[:, [2, 0]]
        low = np.array([q for q in self.low[1:-1] if all(math.hypot(q[0] - cz, q[1] - cy) > r - 2e-3 for cz, cy, r in d.arches)])
        side = B.side(low[:, 0], low[:, 1])[:, [2, 0]]
        round_ = np.concatenate([end(B.length), side, end(0.0)[::-1]])              # (z, half the width) from the back to the front
        z = np.maximum.accumulate(round_[:, 0] + np.arange(len(round_)) * 1e-5)
        cuts = sorted({*z.tolist(), *(cz + k * r for cz, _, r in d.arches for k in (-1, 1))})
        cuts = [cuts[0] + by, *(c for c in cuts if cuts[0] + 2 * by < c < cuts[-1] - 2 * by), cuts[-1] - by]
        dark = self.skin('matte', sheet)
        for a, b in zip(cuts[:-1], cuts[1:]):
            if b - a < 1e-3:
                continue
            c = (a + b) / 2
            tight = any(abs(c - cz) < r for cz, _, r in d.arches)
            u, v = (inner, inner) if tight else (max(float(np.interp(q, z, round_[:, 1])) - by, 0.02) for q in (a, b))
            m.quad(dark, [(u, y, a), (v, y, b), (-v, y, b), (-u, y, a)])
        return self.take(m)

    def plate(self, at, out, sheet, w=0.33, h=0.165, var=None):
        """a number plate: its middle, and the direction it looks (the game's frame)"""
        o, c = Vector(out).normalized(), Vector(at)
        side = Vector((0, 1, 0)).cross(o).normalized()       # (to the right of whoever reads it: its left is +a)
        up = o.cross(side)
        pl = lambda x, y, z: ((x - c.x) * side.x + (y - c.y) * side.y + (z - c.z) * side.z, (x - c.x) * up.x + (y - c.y) * up.y + (z - c.z) * up.z)
        m = M('plate')
        face, edge = self.skin('matte', sheet, plane=pl), self.skin('matte', 'dark')
        q = [c + side * (a * w / 2) + up * (b * h / 2) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        m.quad(face, [tuple(p + o * 0.008) for p in q])
        m.loft(edge, [[tuple(p) for p in q], [tuple(p + o * 0.008) for p in q]], cap0=False, cap1=False)
        ob = self.take(m)
        return ob

    def on(self, chart, a, b, lift=0.0, side=1):
        """a point over the surface"""
        body, kind = self.d.body, 'over' if chart == 'over' else 'side'
        P = (body.over if kind == 'over' else body.side)(np.array([a]), np.array([b]))[0] + body.normal(kind, np.array([a]), np.array([b]))[0] * lift
        if kind == 'over' and a < 0:
            P = P * [-1, 1, 1]
        return Vector(P * [side, 1, 1])

    def rod(self, pts, w, h, sheet='dark', finish='matte', sharp=30, mirror=False):
        """a flat bar along points"""
        m = M('rod')
        m.sweep(self.skin(finish, sheet), [tuple(p) for p in pts], [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)])
        return self.take(m, sharp=sharp, mirror=mirror)

    def glass(self, at, size, foot, turn=0.0, sheet='body', finish='paint', deep=1.0, mirror=True, n=2):
        """an outside mirror: its housing's middle, (width, height, depth), and where its foot stands"""
        m = M('mirror')
        w, h, t = size
        shell, black, face = self.skin(finish, sheet), self.skin('matte', 'dark'), self.skin('gloss', 'mirror')
        with m.at(move(*at) @ rot_y(turn)):
            ring = lambda k, z: [(x * k, y * k, z) for x, y in rounded(w, h, min(w, h) * 0.32, n)]
            m.loft(shell, [ring(0.45, t * 0.52), ring(0.80, t * 0.40), ring(0.98, t * 0.08), ring(1.0, -t * 0.42)], cap1=False)
            m.loft(black, [ring(1.0, -t * 0.42), ring(0.93, -t * 0.47)], cap0=False, cap1=False)
            m.quad(face, ring(0.93, -t * 0.47))
        f, c = Vector(foot), Vector(at)
        g = c + (f - c) * 0.18
        d = 0.35 * t
        m.loft(black, [[(q.x + a, q.y, q.z + b) for a, b in ((-d * k, -d * k), (d * k, -d * k), (d * k, d * k), (-d * k, d * k))] for q, k in ((f, 1.25), (g, 0.8))])
        return self.take(m, sharp=42, mirror=mirror)

    def handles(self, at, long=0.184, sheet='body', finish='paint', out=0.024):
        """door handles: [(z, y)] of their middles, on both sides"""
        for z, y in at:
            m, h = M('handle'), long / 2
            p = [self.on('side', z + a, y + 0.004 * (a > 0), o) for a, o in ((-h, -0.004), (-h + 0.014, out - 0.002), (h - 0.014, out), (h, -0.004))]
            m.sweep(self.skin(finish, sheet), [tuple(q) for q in p], [(-0.011, -0.006), (0.011, -0.006), (0.011, 0.006), (-0.011, 0.006)], up=(1, 0, 0))
            self.take(m, sharp=30, mirror=True)
        return self

    def wiper(self, root, mid, tip):
        """a wiper lying on the glass: the (x, s) of its axle, of the middle of the blade, of the blade's outer end"""
        (x0, s0), (x1, s1), (x2, s2) = root, mid, tip
        self.rod([self.on('over', x0, s0, 0.012), self.on('over', x1, s1, 0.030)], 0.016, 0.010)
        self.rod([self.on('over', 2 * x1 - x2, 2 * s1 - s2, 0.012), self.on('over', x1, s1 + 0.004, 0.014), self.on('over', x2, s2, 0.012)], 0.012, 0.016)
        return self


def rounded(w, h, r, n=2):
    """a rounded rectangle about the origin, counter-clockwise"""
    return [tuple(p) for p in round_poly([(-w / 2, -h / 2, r), (w / 2, -h / 2, r), (w / 2, h / 2, r), (-w / 2, h / 2, r)], n)]


# ---------------------------------------------------------------------------------------------------- the pictures

def plain(name, colour, rough=0.6, metal=0.0, coat=0.0, glow=None, strength=1.0, see=0.0):
    """a surface for the pictures"""
    m = K.material(name, colour, metal, rough, emit_colour=glow, emit_strength=strength)
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Coat Weight'].default_value = coat
    p.inputs['Transmission Weight'].default_value = see
    return m


def snapshot(path, objects, centre, look, wide, high, px, light='even', samples=64, dark=1.0, near=0.0, up=(0, 1, 0)):
    """
    The objects head-on, without perspective: `look` = the way the camera looks (the game's frame), wide × high m round
    `centre`, px a metre. light 'even': the same from all sides, so that a matt thing looks as bright as its colour, less
    what hides it; 'room': from above, for what is bright metal; 'hall': from all of the upper half, for a mirror that looks
    ahead (the bowl of a lamp).
    """
    if os.environ.get('KEEP') and os.path.exists(path):       # (while modelling: only what was deleted is made again)
        for ob in objects:
            bpy.data.objects.remove(ob)
        return
    scene = bpy.context.scene
    world = scene.world or bpy.data.worlds.new('w')
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out, bg = nt.nodes.new('ShaderNodeOutputWorld'), nt.nodes.new('ShaderNodeBackground')
    nt.links.new(bg.outputs[0], out.inputs[0])
    bg.inputs['Strength'].default_value = dark
    if light != 'even':
        geo, sep, ramp, up_ = nt.nodes.new('ShaderNodeTexCoord'), nt.nodes.new('ShaderNodeSeparateXYZ'), nt.nodes.new('ShaderNodeValToRGB'), nt.nodes.new('ShaderNodeMapRange')
        nt.links.new(geo.outputs['Generated'], sep.inputs[0]), nt.links.new(sep.outputs['Z'], up_.inputs['Value']), nt.links.new(up_.outputs[0], ramp.inputs[0]), nt.links.new(ramp.outputs[0], bg.inputs['Color'])
        up_.inputs['From Min'].default_value = 0.0 if light == 'room' else -1.0
        e, steps = ramp.color_ramp.elements, ((0.0, 0.06), (0.44, 0.10), (0.5, 0.55), (0.62, 0.95), (1.0, 1.5)) if light == 'room' else ((0.0, 0.20), (0.42, 0.28), (0.52, 0.80), (1.0, 1.1))
        for (at, v), q in zip(steps, [e[0], *(e.new(k[0]) for k in steps[1:-1]), e[len(steps) - 1]]):
            q.position, q.color = at, (v, v, v, 1)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    d = Vector(look).normalized()
    c = Vector(centre) - d * 20
    cam.location = B(*c)
    cam.rotation_euler = (B(*centre) - B(*c)).to_track_quat('-Z', 'Y').to_euler()
    cam.data.type, cam.data.ortho_scale = 'ORTHO', max(wide, high)
    cam.data.clip_start, cam.data.clip_end = 20 - near if near else 0.1, 100
    scene.camera = cam
    r = scene.render
    r.engine, r.threads_mode, r.threads = 'CYCLES', 'FIXED', 4
    scene.cycles.samples, scene.cycles.use_denoising, scene.cycles.device = samples, True, 'CPU'
    scene.cycles.max_bounces = 6
    r.resolution_x, r.resolution_y, r.resolution_percentage = max(8, round(wide * px)), max(8, round(high * px)), 100
    r.film_transparent = True
    r.image_settings.file_format, r.image_settings.color_mode, r.image_settings.color_depth = 'PNG', 'RGBA', '16'
    scene.view_settings.view_transform, scene.view_settings.exposure, scene.view_settings.look = 'Standard', 0.0, 'None'
    r.filepath = path
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)
    for ob in objects:
        bpy.data.objects.remove(ob)


# ---------------------------------------------------------------------------------------------------- the whole way

def host_python():
    """the machine's python3 with PIL, numpy and cv2 (in some places they are installed for the user only)"""
    for c in ('/usr/bin/python3', shutil.which('python3')):
        for flags in (['-I'], []):
            if c and os.path.exists(c) and subprocess.run([c, *flags, '-c', 'import PIL, numpy, cv2'], capture_output=True).returncode == 0:
                return [c, *flags]
    raise SystemExit('traffic_paint: no python3 with PIL, numpy and cv2 on this machine')


def painted(name, work, design):
    """the painter's picture (`<name>.py`'s `paint`), made by the host's python"""
    r = subprocess.run([*host_python(), os.path.join(HERE, 'traffic_paint.py'), name, work], capture_output=True, text=True)
    if r.returncode:
        raise SystemExit('traffic_paint.py failed:\n' + r.stdout + r.stderr)
    if r.stdout.strip():
        print(r.stdout.strip())
    return os.path.join(work, 'texture.png')


def run(v):
    """v: the vehicle's module: `NAME`, `design()`, `pictures(work)` and `parts(kit)`; `paint(art)` is the painter's"""
    argv, opt = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [], {}
    for i in range(0, len(argv) - 1, 2):
        opt[argv[i].lstrip('-')] = argv[i + 1]
    if 'out' not in opt and 'render' not in opt:
        raise SystemExit('usage: blender -t 4 --background --factory-startup --python <script> -- --out <file.glb> | --render <dir> [--work <dir>] [--views a,b]')
    import tempfile
    # (WORK=<dir> KEEP=1: while modelling, only the pictures that are not there are rendered)
    keep = opt.get('work') or (os.environ.get('WORK') and os.path.join(os.environ['WORK'], v.NAME, 'work'))
    work = keep or tempfile.mkdtemp(prefix=f'{v.NAME}-')
    os.makedirs(work, exist_ok=True)
    K.clear_scene()
    if not (keep and os.path.exists(os.path.join(work, 'pictures.done'))):
        v.pictures(work)
        open(os.path.join(work, 'pictures.done'), 'w').close()
        K.clear_scene()
    design = v.design()
    texture = painted(v.NAME, work, design)
    kit = Kit(design)
    v.parts(kit)
    extras = {'id': v.NAME, 'source': stamp(v.NAME), 'popUps': False, **v.EXTRAS}
    if 'turns' not in extras:
        extras['turns'] = turns(design)
    # what differs from one to the next: [the rectangle of the texture, the step to the next one, how many, whether the second
    # one is a taxi's that has a fare (2: a part drawn as it is from afar too, the lamp on its roof)]
    if getattr(v, 'VARIANTS', None):
        w, h = design.size
        for p, q, n, _ in v.VARIANTS:
            a, b = design.sheets[p], design.sheets[q]
            for k in range(2, n):
                c = design.sheets[f'{p[:-1]}{k}']
                if (c.x - a.x, c.y - a.y, c.w, c.h) != (k * (b.x - a.x), k * (b.y - a.y), a.w, a.h) or c.x + c.w > w or c.y + c.h > h:
                    raise SystemExit(f'{v.NAME}: picture {p[:-1]}{k} does not lie where the game looks for it, {k} steps on from {p}')
        extras['variants'] = [[*(round(x, 6) for x in (a.x / w, a.y / h, (a.x + a.w) / w, (a.y + a.h) / h, (b.x - a.x) / w, (b.y - a.y) / h)), n, free]
                              for a, b, n, free in ((design.sheets[p], design.sheets[q], n, free) for p, q, n, free in v.VARIANTS)]
    fr = sorted(kit.feet, key=lambda f: -f[1])
    extras['feet'] = [[round(m * x, 4), round(z, 4), round(w, 4)] for x, z, w in (fr[0], fr[-1]) for m in (1, -1)]
    out = opt.get('out') or os.path.join(work, f'{v.NAME}.glb')
    kit.write(out, texture, extras)
    if 'render' in opt:
        import traffic_studio
        traffic_studio.views(out, opt['render'], v, opt.get('views'))
    if not keep:
        shutil.rmtree(work, ignore_errors=True)


def turns(design):
    """where the indicators lie: front left and right, rear left and right: the middle of the largest lens that blinks at that corner"""
    B, best = design.body, {}
    for r in design.regions:
        a, b = r.poly, np.roll(r.poly, -1, 0)
        w = a[:, 0] * b[:, 1] - b[:, 0] * a[:, 1]
        c = ((a + b) * w[:, None]).sum(0) / (3 * w.sum())
        if r.shine != BLINK or (r.chart == 'over' and c[0] < 0) or r.chart == 'right':
            continue
        at = (B.over if r.chart == 'over' else B.side)(c[:1], c[1:])[0] + 0.015 * B.normal('over' if r.chart == 'over' else 'side', c[:1], c[1:])[0]
        end = 1 if at[2] > 0 else -1
        # (a lamp at the corner before one on the wing)
        size = abs(w.sum()) * (1 if abs(at[2]) > 0.75 * abs(B.c.p[:, 0]).max() else 0.01)
        if size > best.get(end, (0,))[0]:
            best[end] = size, [round(float(v), 3) for v in at]
    return [[m * best[e][1][0], *best[e][1][1:]] for e in (1, -1) for m in (1, -1)]


def stamp(name):
    """what the model was made from: a change of one of these files is another model"""
    import hashlib
    h = hashlib.sha256()
    for f in ('traffic_shape.py', 'traffic_kit.py', 'traffic_paint.py', 'traffic_scenes.py', f'{name}.py'):
        h.update(open(os.path.join(HERE, f), 'rb').read())
    return h.hexdigest()[:16]

"""
The kit under `relief.py`: what sticks out of Shinjuku's houses, modelled twice and baked once (Blender 5, Cycles).

A part is built in the game's own axes, in metres: x to the right as one stands before the wall, y up, z out of the wall
(the wall's face is z = 0; for what stands on a floor or a roof y = 0 is that floor). It has
  - a fine model (`h…`: every wire of a fan's grille, folds, seams, screws), made of procedural materials whose dirt lies
    where occlusion and rain put it, and
  - a plain one (`l…`), 10 … 600 triangles, whose faces each get a rectangle of one atlas for all parts and which says
    at which levels of detail a face is there (`lod=(first, last)`, 0 near … 2 far).
`bake` throws the fine models onto the plain ones: colour + how much of the thing's own colour goes over it (or, for a
card of bars, where there is something at all), the normal, roughness, metal and how open a place is to the sky.
`write` packs corners and pictures for `src/game/city/relief/`.
"""
import json
import math
import os
import struct

import bpy
import numpy as np

SIZE = int(os.environ.get('SIZE', '2048'))          # (smaller only for a trial of a few parts)
PAD = 3
GAP = 9.0                     # m between two parts on the baking table

# flags of a corner
CUT, TINT, LIT, BOTH, SWAY, GLASS = 1, 2, 4, 8, 16, 32


def lin(h):
    v = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in v]


def unit(v):
    v = np.asarray(v, float)
    return v / max(1e-12, np.linalg.norm(v))


def rot(ax=0, ay=0, az=0):
    """degrees; about x, then y, then z"""
    a, b, c = (math.radians(t) for t in (ax, ay, az))
    X = np.array([[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]])
    Y = np.array([[math.cos(b), 0, math.sin(b)], [0, 1, 0], [-math.sin(b), 0, math.cos(b)]])
    Z = np.array([[math.cos(c), -math.sin(c), 0], [math.sin(c), math.cos(c), 0], [0, 0, 1]])
    return Z @ Y @ X


def curve(pts, n=8):
    """a smooth way through points"""
    P = [np.asarray(p, float) for p in pts]
    out = []
    for i in range(len(P) - 1):
        a, b, c, d = P[max(0, i - 1)], P[i], P[i + 1], P[min(len(P) - 1, i + 2)]
        for k in range(n):
            t = k / n
            out.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [P[-1]]


# ------------------------------------------------------------------------------------------------------- materials

class Mat:
    """
    colour (sRGB hex), rough, metal; tint: the thing's own colour is laid over it (bake it near white);
    vary: brightness wandering; dirt: dark in the creases; run: rain's streaks on upright faces; rust; wear: pale edges;
    grain: fine relief (m · 1e-3) at `scale` per metre; fibre stretches it
    """

    def __init__(self, name, colour, rough=0.5, metal=0.0, tint=0.0, vary=0.08, dirt=0.6, run=0.35, rust=0.0, wear=0.0, grain=0.0, scale=140.0,
                 fibre=None, dirt_colour='#2a2620', spots=0.0, bands=None, image=None):
        self.name, self.tint = name, tint
        m = self.m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = self.nt = m.node_tree
        for n in list(nt.nodes):
            nt.nodes.remove(n)
        N = nt.nodes.new

        def sock(v, inp):
            if isinstance(v, bpy.types.NodeSocket):
                nt.links.new(v, inp)
            else:
                inp.default_value = v

        def math_(op, a, b=0.0, clamp=False):
            n = N('ShaderNodeMath')
            n.operation, n.use_clamp = op, clamp
            sock(a, n.inputs[0]), sock(b, n.inputs[1])
            return n.outputs[0]

        def mix(a, b, t):
            n = N('ShaderNodeMix')
            n.data_type = 'RGBA'
            sock(t, n.inputs[0]), sock(a, n.inputs[6]), sock(b, n.inputs[7])
            return n.outputs[2]

        def lerp(a, b, t):
            return math_('ADD', math_('MULTIPLY', a, math_('SUBTRACT', 1.0, t)), math_('MULTIPLY', b, t))

        def step(x, lo, hi):
            n = N('ShaderNodeMapRange')
            n.interpolation_type = 'SMOOTHSTEP'
            sock(x, n.inputs['Value'])
            flip = lo > hi
            n.inputs['From Min'].default_value, n.inputs['From Max'].default_value = (hi, lo) if flip else (lo, hi)
            n.inputs['To Min'].default_value, n.inputs['To Max'].default_value = (1, 0) if flip else (0, 1)
            return n.outputs[0]
        geo = N('ShaderNodeNewGeometry')
        sep = N('ShaderNodeSeparateXYZ')
        nt.links.new(geo.outputs['Normal'], sep.inputs[0])
        up = sep.outputs[2]
        upright = math_('SUBTRACT', 1.0, math_('ABSOLUTE', up), True)

        def noise(scale_, detail=4.0, rough_=0.6, stretch=(1, 1, 1), seed=0.0, distort=0.0):
            mp = N('ShaderNodeMapping')
            nt.links.new(geo.outputs['Position'], mp.inputs['Vector'])
            mp.inputs['Scale'].default_value = (stretch[0], stretch[2], stretch[1])
            mp.inputs['Location'].default_value = (seed * 7.3, seed * 3.1, seed * 5.7)
            n = N('ShaderNodeTexNoise')
            nt.links.new(mp.outputs[0], n.inputs['Vector'])
            n.inputs['Scale'].default_value, n.inputs['Detail'].default_value, n.inputs['Roughness'].default_value, n.inputs['Distortion'].default_value = scale_, detail, rough_, distort
            return n.outputs[0]

        def ao(d, samples=6, inside=False):
            n = N('ShaderNodeAmbientOcclusion')
            n.samples, n.inside = samples, inside
            n.inputs['Distance'].default_value = d
            return n.outputs['AO']
        near, wide = ao(0.045), ao(0.28, 8)
        cav, shade = math_('SUBTRACT', 1.0, near, True), math_('SUBTRACT', 1.0, wide, True)
        big, mid = noise(2.2, 5.0, 0.62, seed=1), noise(17.0, 5.0, 0.65, seed=2)
        rgb = N('ShaderNodeRGB')
        rgb.outputs[0].default_value = (*lin(colour), 1)
        col = rgb.outputs[0]
        if image is not None:
            uv, tex = N('ShaderNodeUVMap'), N('ShaderNodeTexImage')
            uv.uv_map, tex.image, tex.extension = 'src', image, 'EXTEND'
            nt.links.new(uv.outputs[0], tex.inputs[0])
            col = tex.outputs[0]
        if bands is not None:
            # a second colour in bands: (hex, socket builder)
            col = mix(col, (*lin(bands[0]), 1), bands[1](self, dict(math=math_, step=step, noise=noise, geo=geo, N=N, nt=nt)))
        k = math_('ADD', math_('MULTIPLY', math_('SUBTRACT', big, 0.5), 2.4 * vary), math_('MULTIPLY', math_('SUBTRACT', mid, 0.5), 1.2 * vary))
        black, white = (0, 0, 0, 1), (1, 1, 1, 1)
        col = mix(col, black, math_('MULTIPLY', k, -1.0, True))
        col = mix(col, white, math_('MULTIPLY', k, 0.35, True))
        r = math_('ADD', rough, math_('MULTIPLY', math_('SUBTRACT', big, 0.5), 0.25))
        me = metal
        fine = noise(scale, 3.0, 0.6, stretch=fibre or (1, 1, 1), seed=3)
        height = math_('MULTIPLY', fine, grain * 1e-3)
        if fibre:
            col = mix(col, black, math_('MULTIPLY', step(fine, 0.62, 0.3), 0.22))
        dc = (*lin(dirt_colour), 1)
        if wear:
            bev = N('ShaderNodeBevel')
            bev.samples = 6
            bev.inputs['Radius'].default_value = 0.004
            dot = N('ShaderNodeVectorMath')
            dot.operation = 'DOT_PRODUCT'
            nt.links.new(bev.outputs[0], dot.inputs[0]), nt.links.new(geo.outputs['Normal'], dot.inputs[1])
            e = math_('MULTIPLY', step(math_('SUBTRACT', 1.0, dot.outputs['Value']), 0.02, 0.2), math_('MULTIPLY', step(mid, 0.42, 0.62), wear))
            col = mix(col, (0.5, 0.49, 0.46, 1), e)
        if rust:
            drive = math_('ADD', math_('ADD', math_('MULTIPLY', noise(8.0, 6.0, 0.7, seed=4, distort=0.9), 0.75), math_('MULTIPLY', cav, 0.45)), math_('MULTIPLY', noise(60.0, 3.0, 0.6, seed=5), 0.12))
            q = step(drive, 1.02 - 0.75 * rust, 1.12 - 0.75 * rust)
            halo = math_('MULTIPLY', step(math_('ADD', math_('MULTIPLY', noise(8.0, 6.0, 0.7, stretch=(1, 0.12, 1), seed=4), 0.75), math_('MULTIPLY', cav, 0.4)), 0.9 - 0.75 * rust, 1.2 - 0.75 * rust), 0.45)
            col = mix(col, (0.19, 0.085, 0.032, 1), halo)
            deep = mix((0.055, 0.02, 0.009, 1), (0.2, 0.075, 0.022, 1), step(noise(70.0, 4.0, 0.7, seed=6), 0.3, 0.72))
            col = mix(col, deep, q)
            r = lerp(r, 0.93, q)
            me = math_('MULTIPLY', me, math_('SUBTRACT', 1.0, q, True))
            height = math_('ADD', height, math_('MULTIPLY', math_('MULTIPLY', q, noise(160.0, 3.0, 0.7, seed=7)), 0.0012))
        if spots:
            q = math_('MULTIPLY', step(noise(26.0, 5.0, 0.72, seed=8, distort=1.0), 0.56, 0.72), spots)
            col = mix(col, dc, q)
            r = lerp(r, 0.85, q)
        if run:
            s = noise(26.0, 5.0, 0.7, stretch=(1, 0.045, 1), seed=9)
            s2 = noise(70.0, 3.0, 0.6, stretch=(1, 0.03, 1), seed=10)
            q = math_('MULTIPLY', math_('ADD', step(s, 0.47, 0.75), math_('MULTIPLY', step(s2, 0.5, 0.72), 0.5)), math_('MULTIPLY', upright, math_('ADD', 0.35, math_('MULTIPLY', shade, 1.2))))
            q = math_('MULTIPLY', q, run, True)
            col = mix(col, dc, math_('MULTIPLY', q, 0.62))
            r = lerp(r, 0.8, math_('MULTIPLY', q, 0.7))
        if dirt:
            q = math_('ADD', math_('MULTIPLY', step(cav, 0.08, 0.7), 0.85), math_('MULTIPLY', shade, 0.35))
            q = math_('MULTIPLY', math_('MULTIPLY', q, math_('ADD', 0.45, mid)), dirt, True)
            col = mix(col, dc, q)
            r = lerp(r, 0.9, q)
            me = math_('MULTIPLY', me, math_('SUBTRACT', 1.0, math_('MULTIPLY', q, 0.8), True))
            # what settles on top
            q = math_('MULTIPLY', step(up, 0.55, 0.95), math_('MULTIPLY', step(mid, 0.3, 0.7), 0.55 * dirt))
            col = mix(col, (0.13, 0.115, 0.095, 1), q)
            r = lerp(r, 0.95, q)
        bump = N('ShaderNodeBump')
        bump.inputs['Strength'].default_value, bump.inputs['Distance'].default_value = 1.0, 1.0
        nt.links.new(height, bump.inputs['Height'])
        bsdf = self.bsdf = N('ShaderNodeBsdfPrincipled')
        sock(col, bsdf.inputs['Base Color']), sock(r, bsdf.inputs['Roughness']), sock(me, bsdf.inputs['Metallic'])
        nt.links.new(bump.outputs[0], bsdf.inputs['Normal'])
        comb = N('ShaderNodeCombineColor')
        sock(math_('MULTIPLY', r, 1.0, True), comb.inputs[0]), sock(math_('MULTIPLY', me, 1.0, True), comb.inputs[1]), sock(tint, comb.inputs[2])
        wide2 = ao(0.3, 12)
        self.em = N('ShaderNodeEmission')
        self.out = N('ShaderNodeOutputMaterial')
        one = N('ShaderNodeRGB')
        one.outputs[0].default_value = (1, 1, 1, 1)
        self.of = {'colour': col, 'surface': comb.outputs[0], 'open': wide2, 'hit': one.outputs[0]}

    def show(self, what):
        links = self.nt.links
        if what in self.of:
            links.new(self.of[what], self.em.inputs[0])
            links.new(self.em.outputs[0], self.out.inputs[0])
        else:
            links.new(self.bsdf.outputs[0], self.out.inputs[0])


# ----------------------------------------------------------------------------------------------------------- parts

class Hi:
    """polygons of one material"""

    def __init__(self):
        self.v, self.f, self.uv = [], [], []

    def add(self, verts, faces, uv=None):
        o = len(self.v)
        self.v += [tuple(p) for p in verts]
        self.f += [[o + i for i in f] for f in faces]
        self.uv += uv if uv is not None else [None] * len(faces)


class Face:
    __slots__ = ('p', 'n', 'st', 'chart', 'flags', 'lod')

    def __init__(self, p, n, st, chart, flags, lod):
        self.p, self.n, self.st, self.chart, self.flags, self.lod = p, n, st, chart, flags, lod


class Chart:
    def __init__(self, w, h, dense, cut):
        self.w, self.h, self.dense, self.cut = w, h, dense, cut
        self.faces, self.x, self.y, self.turn = [], 0, 0, False


class Part:
    all = []

    def __init__(self, name, wall=True, far=140, size=None, floor=False):
        self.name, self.wall, self.far, self.floor = name, wall, far, floor
        self.hi, self.faces, self.charts, self.shared = {}, [], [], {}
        self.M, self.o = np.eye(3), np.zeros(3)
        Part.all.append(self)

    # ---- where the next pieces go
    def at(self, o=(0, 0, 0), M=None):
        self.o, self.M = np.asarray(o, float), np.eye(3) if M is None else M
        return self

    def P(self, p):
        return self.M @ np.asarray(p, float) + self.o

    # ---- the fine model
    def _hi(self, mat, bevel):
        return self.hi.setdefault((mat.name, round(bevel, 5)), (mat, bevel, Hi()))[2]

    def hbox(self, c, s, mat, bevel=0.002, r=None):
        R = np.eye(3) if r is None else r
        c, h = np.asarray(c, float), np.asarray(s, float) / 2
        v = [self.P(c + R @ (h * np.array([x, y, z]))) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
        self._hi(mat, bevel).add(v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])

    def htube(self, pts, r, mat, n=12, caps=True, bevel=0.0):
        """`r`: one radius or one for each point"""
        P = [self.P(p) for p in pts]
        R = [r] * len(P) if np.isscalar(r) else list(r)
        rings, t0 = [], None
        for i, p in enumerate(P):
            t = unit(P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)])
            if t0 is None:
                a = unit(np.cross(t, [0, 1, 0] if abs(t[1]) < 0.9 else [1, 0, 0]))
            else:
                a = unit(a - t * (a @ t))
            b, t0 = np.cross(t, a), t
            rings.append([p + R[i] * (math.cos(2 * math.pi * k / n) * a + math.sin(2 * math.pi * k / n) * b) for k in range(n)])
        v = [q for g in rings for q in g]
        f = [(i * n + k, (i + 1) * n + k, (i + 1) * n + (k + 1) % n, i * n + (k + 1) % n) for i in range(len(P) - 1) for k in range(n)]
        f = [q[::-1] for q in f]
        if caps:
            f += [tuple(range(n))[::-1], tuple((len(P) - 1) * n + k for k in range(n))]
        self._hi(mat, bevel).add(v, f)

    def hcyl(self, a, b, r, mat, n=24, bevel=0.0, r1=None):
        self.htube([a, b], [r, r if r1 is None else r1], mat, n, True, bevel)

    def hring(self, c, R, r, mat, axis='z', seg=40, n=8, a0=0, a1=360):
        c = np.asarray(c, float)
        ex, ey = {'z': ([1, 0, 0], [0, 1, 0]), 'y': ([1, 0, 0], [0, 0, 1]), 'x': ([0, 0, 1], [0, 1, 0])}[axis]
        ex, ey = np.array(ex, float), np.array(ey, float)
        pts = [c + R * (math.cos(math.radians(a0 + (a1 - a0) * k / seg)) * ex + math.sin(math.radians(a0 + (a1 - a0) * k / seg)) * ey) for k in range(seg + 1)]
        self.htube(pts, r, mat, n, a1 - a0 < 360)

    def hlathe(self, prof, mat, c=(0, 0, 0), axis='y', seg=40, bevel=0.0):
        """a profile of (radius, height) turned about an axis"""
        c = np.asarray(c, float)
        ex, ey, ez = {'z': ([1, 0, 0], [0, 1, 0], [0, 0, 1]), 'y': ([0, 0, 1], [1, 0, 0], [0, 1, 0]), 'x': ([0, 1, 0], [0, 0, 1], [1, 0, 0])}[axis]
        ex, ey, ez = (np.array(q, float) for q in (ex, ey, ez))
        v = [self.P(c + ez * h + r * (math.cos(2 * math.pi * k / seg) * ex + math.sin(2 * math.pi * k / seg) * ey)) for r, h in prof for k in range(seg)]
        f = [(i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k) for i in range(len(prof) - 1) for k in range(seg)]
        self._hi(mat, bevel).add(v, f)

    def hplate(self, outline, z0, z1, mat, bevel=0.002):
        """an outline in x, y (counter-clockwise from the front) between two depths"""
        n = len(outline)
        v = [self.P((x, y, z)) for z in (z0, z1) for x, y in outline]
        f = [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
        self._hi(mat, bevel).add(v, f)

    def hsheet(self, fn, nu, nv, mat, both=False):
        """a surface fn(s, t) → x, y, z, its front where s goes right and t goes up"""
        v = [self.P(fn(i / nu, j / nv)) for j in range(nv + 1) for i in range(nu + 1)]
        f = [(j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i) for j in range(nv) for i in range(nu)]
        uv = [[(i / nu, j / nv), ((i + 1) / nu, j / nv), ((i + 1) / nu, (j + 1) / nv), (i / nu, (j + 1) / nv)] for j in range(nv) for i in range(nu)]
        self._hi(mat, 0).add(v, f, uv)

    def hpic(self, c, w, h, mat, z=0.0):
        x, y = c
        self.hsheet(lambda s, t: (x + (s - 0.5) * w, y + (t - 0.5) * h, z), 1, 1, mat)

    # ---- the plain model
    def _chart(self, w, h, dense, cut, share):
        if share is not None and share in self.shared:
            return self.shared[share], False
        ch = Chart(max(w, 0.004), max(h, 0.004), dense, cut)
        self.charts.append(ch)
        if share is not None:
            self.shared[share] = ch
        return ch, True

    def _face(self, p, st, chart, new, n=None, flags=0, lod=(0, 2)):
        p = [self.P(q) for q in p]
        if n is None:
            g = np.cross(p[1] - p[0], p[2] - p[0])
            n = [unit(g)] * len(p)
        else:
            n = [unit(self.M @ np.asarray(q, float)) for q in n]
        f = Face(p, n, st, chart, flags, lod)
        self.faces.append(f)
        if new:
            chart.faces.append(f)
        if flags & BOTH:
            self.faces.append(Face(p[::-1], [-q for q in n[::-1]], st[::-1], chart, flags, lod))

    def lquad(self, a, b, c, d, dense=1.0, flags=0, lod=(0, 2), share=None):
        a, b, c, d = (np.asarray(q, float) for q in (a, b, c, d))
        w, h = max(np.linalg.norm(b - a), np.linalg.norm(c - d)), max(np.linalg.norm(d - a), np.linalg.norm(c - b))
        ch, new = self._chart(w, h, dense, bool(flags & CUT), share)
        self._face([a, b, c, d], [(0, 0), (1, 0), (1, 1), (0, 1)], ch, new, None, flags, lod)

    def lbox(self, c, s, faces='lrtbf', dense=1.0, lod=(0, 2), r=None, flags=0, share=None, less=None):
        """faces: l(−x) r(+x) t(+y) b(−y) f(+z) k(−z); `less`: {face: density}; `share`: boxes of one key show the same picture"""
        R = np.eye(3) if r is None else r
        c, h = np.asarray(c, float), np.asarray(s, float) / 2
        q = lambda x, y, z: c + R @ (h * np.array([x, y, z]))
        F = {'f': ((-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)), 'k': ((1, -1, -1), (-1, -1, -1), (-1, 1, -1), (1, 1, -1)),
             'r': ((1, -1, 1), (1, -1, -1), (1, 1, -1), (1, 1, 1)), 'l': ((-1, -1, -1), (-1, -1, 1), (-1, 1, 1), (-1, 1, -1)),
             't': ((-1, 1, 1), (1, 1, 1), (1, 1, -1), (-1, 1, -1)), 'b': ((-1, -1, -1), (1, -1, -1), (1, -1, 1), (-1, -1, 1))}
        for k in faces:
            self.lquad(*(q(*v) for v in F[k]), dense=dense * (less or {}).get(k, 1.0), flags=flags, lod=lod, share=None if share is None else (share, k))

    def ltube(self, pts, r, n=6, dense=1.0, lod=(0, 2), caps='', flags=0, share=None, arc=(0, 360), up=None):
        """a tube along points, `n` sides, one chart; `arc`: only so much of its round (degrees, from the frame's first axis)"""
        P = [np.asarray(p, float) for p in pts]
        R = [r] * len(P) if np.isscalar(r) else list(r)
        rings, nor, long = [], [], [0.0]
        a = None
        part = (arc[1] - arc[0]) / 360
        for i, p in enumerate(P):
            t = unit(P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)])
            if a is None:
                a = unit(np.cross(t, np.asarray(up, float) if up is not None else [0, 1, 0] if abs(t[1]) < 0.9 else [1, 0, 0]))
            else:
                a = unit(a - t * (a @ t))
            b = np.cross(t, a)
            d = [math.cos(math.radians(arc[0] + (arc[1] - arc[0]) * k / n)) * a + math.sin(math.radians(arc[0] + (arc[1] - arc[0]) * k / n)) * b for k in range(n + 1)]
            rings.append([p + R[i] * q for q in d]), nor.append(d)
            if i:
                long.append(long[-1] + np.linalg.norm(p - P[i - 1]))
        L = long[-1]
        ch, new = self._chart(2 * math.pi * max(R) * part, L, dense, bool(flags & CUT), share)
        for i in range(len(P) - 1):
            for k in range(n):
                self._face([rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]],
                           [(k / n, long[i] / L), ((k + 1) / n, long[i] / L), ((k + 1) / n, long[i + 1] / L), (k / n, long[i + 1] / L)], ch, new,
                           [nor[i][k], nor[i][k + 1], nor[i + 1][k + 1], nor[i + 1][k]], flags, lod)
        for end in caps:
            ring, t = (rings[0], unit(P[0] - P[1])) if end == 'a' else (rings[-1], unit(P[-1] - P[-2]))
            self.lfan(ring[:n] if part >= 1 else ring, t, dense, lod, flags, None if share is None else (share, end))

    def lfan(self, ring, normal, dense=1.0, lod=(0, 2), flags=0, share=None):
        """a flat polygon"""
        ring = [np.asarray(p, float) for p in ring]
        n = np.asarray(normal, float)
        ex = unit(np.cross([0, 1, 0] if abs(n[1]) < 0.9 else [0, 0, -1], n))
        ey = np.cross(n, ex)
        s, t = np.array([p @ ex for p in ring]), np.array([p @ ey for p in ring])
        w, h = np.ptp(s), np.ptp(t)
        st = list(zip((s - s.min()) / max(w, 1e-6), (t - t.min()) / max(h, 1e-6)))
        if np.cross(ring[1] - ring[0], ring[2] - ring[0]) @ n < 0:
            ring, st = ring[::-1], st[::-1]
        ch, new = self._chart(w, h, dense, bool(flags & CUT), share)
        for i in range(1, len(ring) - 1):
            self._face([ring[0], ring[i], ring[i + 1]], [st[0], st[i], st[i + 1]], ch, new, None, flags, lod)

    def lplate(self, outline, z0, z1, dense=1.0, lod=(0, 2), sides=True, back=False, flags=0):
        self.lfan([(x, y, z1) for x, y in outline], (0, 0, 1), dense, lod, flags)
        if back:
            self.lfan([(x, y, z0) for x, y in outline], (0, 0, -1), dense * 0.5, lod, flags)
        if sides:
            n = len(outline)
            for i in range(n):
                (ax, ay), (bx, by) = outline[i], outline[(i + 1) % n]
                self.lquad((ax, ay, z1), (ax, ay, z0), (bx, by, z0), (bx, by, z1), dense * 0.6, flags, lod)

    def lsheet(self, fn, nu, nv, dense=1.0, lod=(0, 2), flags=0, share=None, size=None):
        """a bent sheet: smooth, one chart"""
        G = [[np.asarray(fn(i / nu, j / nv), float) for i in range(nu + 1)] for j in range(nv + 1)]
        w = size[0] if size else sum(np.linalg.norm(G[0][i + 1] - G[0][i]) for i in range(nu))
        h = size[1] if size else sum(np.linalg.norm(G[j + 1][nu // 2] - G[j][nu // 2]) for j in range(nv))
        ch, new = self._chart(w, h, dense, bool(flags & CUT), share)

        def nrm(i, j):
            du = G[j][min(i + 1, nu)] - G[j][max(i - 1, 0)]
            dv = G[min(j + 1, nv)][i] - G[max(j - 1, 0)][i]
            return unit(np.cross(du, dv))
        for j in range(nv):
            for i in range(nu):
                c = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
                self._face([G[b][a] for a, b in c], [(a / nu, b / nv) for a, b in c], ch, new, [nrm(a, b) for a, b in c], flags, lod)

    # ---- both at once
    def box(self, c, s, mat, faces='lrtbf', bevel=0.002, dense=1.0, lod=(0, 2), r=None, share=None, less=None, flags=0):
        self.hbox(c, s, mat, bevel, r), self.lbox(c, s, faces, dense, lod, r, flags, share, less)

    def tube(self, pts, r, mat, n=6, dense=1.0, lod=(0, 2), caps='', share=None, fine=16, flags=0):
        self.htube(pts, r, mat, fine), self.ltube(pts, r, n, dense, lod, caps, flags, share)


# ----------------------------------------------------------------------------------------------------------- atlas

def pack(parts, size=SIZE):
    """rectangles on shelves, as many pixels a metre as fit"""
    charts = [(p, c) for p in parts for c in p.charts]

    def lay(ppm):
        rs = []
        for p, c in charts:
            w, h = max(3, round(c.w * ppm * c.dense)), max(3, round(c.h * ppm * c.dense))
            turn = h > w                               # (all lie: the shelves are low)
            if turn:
                w, h = h, w
            if w + 2 * PAD > size:
                return None
            rs.append([h + 2 * PAD, w + 2 * PAD, turn, c])
        rs.sort(key=lambda r: (-r[0], -r[1]))
        # a skyline: the lowest place each fits into
        sky = [(0, 0, size)]
        for r in rs:
            h, w, turn, c = r
            best = None
            for i in range(len(sky)):
                x, y, span, k = sky[i][0], sky[i][1], sky[i][2], i
                while span < w and k + 1 < len(sky):
                    k += 1
                    y, span = max(y, sky[k][1]), span + sky[k][2]
                if span >= w and y + h <= size and (best is None or (y + h, x) < best[:2]):
                    best = (y + h, x, y, i)
            if best is None:
                return None
            top, x, y, i = best
            c.x, c.y, c.turn, c.pw, c.ph = x + PAD, y + PAD, turn, w - 2 * PAD, h - 2 * PAD
            new, left = [(x, top, w)], x + w
            out = sky[:i]
            for a, b, s in sky[i:]:
                if a + s <= left:
                    continue
                if a < left:
                    a, s = left, a + s - left
                new.append((a, b, s))
            out += new
            # equal heights together
            sky = []
            for q in out:
                if sky and sky[-1][1] == q[1]:
                    sky[-1] = (sky[-1][0], q[1], sky[-1][2] + q[2])
                else:
                    sky.append(q)
        return True
    lo, hi = 40.0, 1500.0
    while hi - lo > 2:
        m = (lo + hi) / 2
        if lay(m):
            lo = m
        else:
            hi = m
    lay(lo)
    used = sum(c.pw * c.ph for _, c in charts) / size / size
    print(f'ATLAS {len(charts)} charts, {lo:.0f} px/m, {used * 100:.0f} % in use')
    return lo


def uv_of(f, size=SIZE):
    """corners' places in the picture, from its lower left"""
    c, out = f.chart, []
    for s, t in f.st:
        a, b = (t, s) if c.turn else (s, t)
        out.append(((c.x + a * c.pw) / size, (c.y + b * c.ph) / size))
    return out


# ------------------------------------------------------------------------------------------------------------ bake

def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.render.threads_mode, sc.render.threads = 'FIXED', int(os.environ.get('THREADS', '4'))
    sc.world = bpy.data.worlds.new('w')
    return sc


ROW = {}                       # the places (x, y) of parts that are looked at in a row (`look`), not baked


def place(p, i, across=8):
    """game axes → the baking table"""
    ox, oy, oz = ((i % across) * GAP, (i // across) * GAP, 0) if not ROW else (ROW[i][0], 0, ROW[i][1])
    return lambda v: (v[0] + ox, -v[2] + oy, v[1] + oz)


def build_hi(parts):
    objs = []
    for i, p in enumerate(parts):
        put = place(p, i)
        for (name, bevel), (mat, _, h) in p.hi.items():
            me = bpy.data.meshes.new(f'{p.name}-{name}')
            me.from_pydata([put(v) for v in h.v], [], h.f)
            if any(h.uv):
                uv = me.uv_layers.new(name='src')
                k = 0
                for f, q in zip(h.f, h.uv):
                    for j in range(len(f)):
                        uv.data[k].uv = q[j] if q else (0, 0)
                        k += 1
            me.materials.append(mat.m)
            for poly in me.polygons:
                poly.use_smooth = True
            me.set_sharp_from_angle(angle=math.radians(35))
            ob = bpy.data.objects.new(me.name, me)
            bpy.context.scene.collection.objects.link(ob)
            if bevel:
                m = ob.modifiers.new('b', 'BEVEL')
                m.width, m.segments, m.limit_method, m.angle_limit, m.harden_normals = bevel, 2, 'ANGLE', math.radians(35), True
            objs.append(ob)
        # the wall behind it, the floor under it: only what they take of the sky
        for on, corners in ((p.wall, [(-2, -2, -0.001), (3, -2, -0.001), (3, 4, -0.001), (-2, 4, -0.001)]), (p.floor, [(-3, -0.001, -3), (-3, -0.001, 3), (3, -0.001, 3), (3, -0.001, -3)])):
            if not on and not ROW or ROW and i:
                continue
            me = bpy.data.meshes.new(p.name + '-ground')
            quad = [put(v) for v in corners] if not ROW else [(-99, 0.001, 0), (99, 0.001, 0), (99, 0.001, 9), (-99, 0.001, 9)] if corners[0][2] == -0.001 else [(-99, 0.001, 0), (-99, -9, 0), (99, -9, 0), (99, 0.001, 0)]
            me.from_pydata(quad, [], [(0, 1, 2, 3)])
            bpy.context.scene.collection.objects.link(bpy.data.objects.new(me.name, me))
    return objs


def shown(p):
    """the faces that are baked; to look at: all of the near level"""
    return [q for q in p.faces if q.lod[0] == 0] if ROW else [q for c in p.charts for q in c.faces]


def build_lo(parts):
    v, f, uv, nor = [], [], [], []
    for i, p in enumerate(parts):
        put = place(p, i)
        for q in shown(p):
            o = len(v)
            v += [put(x) for x in q.p]
            f.append(tuple(range(o, o + len(q.p))))
            uv += uv_of(q)
            nor += [(n[0], -n[2], n[1]) for n in q.n]
    me = bpy.data.meshes.new('plain')
    me.from_pydata(v, [], f)
    layer = me.uv_layers.new(name='atlas')
    for k, q in enumerate(uv):
        layer.data[k].uv = q
    for poly in me.polygons:
        poly.use_smooth = True
    me.normals_split_custom_set([unit(n) for n in nor])
    ob = bpy.data.objects.new('plain', me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def bake(parts, mats, samples=24, only=None):
    """→ {pass: RGBA array, its first row at the bottom}"""
    sc = bpy.context.scene
    hi, lo = build_hi(parts), build_lo(parts)
    m = bpy.data.materials.new('target')
    m.use_nodes = True
    tex = m.node_tree.nodes.new('ShaderNodeTexImage')
    m.node_tree.nodes.active = tex
    lo.data.materials.append(m)
    bpy.ops.object.select_all(action='DESELECT')
    for o in hi:
        o.select_set(True)
    lo.select_set(True)
    bpy.context.view_layer.objects.active = lo
    out = {}
    for what, n in (('colour', samples), ('surface', max(8, samples // 2)), ('open', samples * 2), ('hit', 4), ('normal', max(8, samples // 2))):
        if only and what not in only:
            continue
        img = bpy.data.images.new(what, SIZE, SIZE, alpha=True, float_buffer=True)
        img.colorspace_settings.name = 'Non-Color'
        tex.image = img
        for mt in mats:
            mt.show(what)
        sc.cycles.samples, sc.cycles.use_denoising = n, False
        a = dict(use_selected_to_active=True, cage_extrusion=0.014, max_ray_distance=0.15, margin=0 if what == 'hit' else PAD + 1, use_clear=True)
        if what == 'normal':
            bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT', **a)
        else:
            bpy.ops.object.bake(type='EMIT', **a)
        q = np.empty(SIZE * SIZE * 4, dtype=np.float32)
        img.pixels.foreach_get(q)
        out[what] = q.reshape(SIZE, SIZE, 4).copy()
        print('BAKED', what, flush=True)
    return out


def look(parts, mats, home, samples=32, bearing=35.0):
    """the parts side by side before a wall in daylight: the fine models, then the plain ones with what was baked"""
    sc, x = bpy.context.scene, 0.0
    for i, p in enumerate(parts):
        v = np.array([q for _, _, h in p.hi.values() for q in h.v])
        lo, hi = v[:, 0].min(), v[:, 0].max()
        ROW[i] = x - lo, (0 if p.floor else 0.25) - float(v[:, 1].min())
        x += hi - lo + 0.35
    top, low = max(float(np.array([q for _, _, h in p.hi.values() for q in h.v])[:, 1].max()) + ROW[i][1] for i, p in enumerate(parts)), 0.0
    for m in mats:
        m.show('normal')
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    cam.data.type, cam.data.ortho_scale = 'ORTHO', max(x + 0.2, 0.5)
    a = math.radians(bearing)
    mid = np.array([(x - 0.35) / 2, -0.2, (top + low) / 2])
    cam.location = mid + 12 * np.array([math.sin(a) * 0.96, -math.cos(a) * 0.96, 0.24])
    from mathutils import Vector
    cam.rotation_euler = (Vector(mid) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = cam
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sc.collection.objects.link(sun)
    sun.data.energy, sun.data.angle = 3.2, 0.02
    sun.rotation_euler = (math.radians(48), 0, math.radians(-38))
    sc.world.use_nodes = True
    sc.world.node_tree.nodes['Background'].inputs[0].default_value = (0.5, 0.62, 0.8, 1)
    sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.8
    sc.view_settings.view_transform = 'AgX'
    W = 2200
    sc.render.resolution_x, sc.render.resolution_y = W, int(min(1600, W * (top - low + 0.5) / (x + 0.2)))
    sc.cycles.samples, sc.cycles.use_denoising = samples, False
    for what in ('fine', 'plain'):
        for o in [o for o in sc.objects if o.type == 'MESH']:
            bpy.data.objects.remove(o)
        if what == 'fine':
            build_hi(parts)
        else:
            f = os.path.join(home, 'colour.png')
            if not os.path.exists(f):
                break
            build_hi([p for p in parts])
            for o in [o for o in sc.objects if o.type == 'MESH' and not o.name.endswith('-ground')]:
                bpy.data.objects.remove(o)
            ob = build_lo(parts)
            m = bpy.data.materials.new('baked')
            m.use_nodes = True
            nt = m.node_tree
            t, b = nt.nodes.new('ShaderNodeTexImage'), nt.nodes['Principled BSDF']
            t.image = bpy.data.images.load(f)
            t.image.alpha_mode = 'CHANNEL_PACKED'
            nt.links.new(t.outputs[0], b.inputs['Base Color'])
            b.inputs['Roughness'].default_value = 0.7
            cut = m.copy()
            nt = cut.node_tree
            r = nt.nodes.new('ShaderNodeMath')
            r.operation, r.inputs[1].default_value = 'GREATER_THAN', 0.5
            nt.links.new([n for n in nt.nodes if n.type == 'TEX_IMAGE'][0].outputs[1], r.inputs[0]), nt.links.new(r.outputs[0], nt.nodes['Principled BSDF'].inputs['Alpha'])
            ob.data.materials.append(m), ob.data.materials.append(cut)
            for poly, c in zip(ob.data.polygons, [q.chart.cut for p in parts for q in shown(p)]):
                poly.material_index = int(c)
        sc.render.filepath = os.path.join(home, what + '.png')
        bpy.ops.render.render(write_still=True)
        print('LOOKED', what, flush=True)


def spread(rgb, there, steps=24):
    """colours run out over what is empty, so that a cut-out's edge does not go dark"""
    rgb, there = rgb.copy(), there.copy()
    for _ in range(steps):
        if there.all():
            break
        s, w = np.zeros_like(rgb), np.zeros(there.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            t = np.roll(there, (dy, dx), (0, 1))
            s += np.roll(rgb, (dy, dx), (0, 1)) * t[..., None]
            w += t
        new = (~there) & (w > 0)
        rgb[new] = s[new] / w[new][:, None]
        there |= new
    return rgb


def pictures(b, parts, home, into=False):
    """`into`: only these parts' places, in the pictures which lie there"""
    srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - 0.055)
    hit = b['hit'][..., 0] > 0.5
    # (its share of a texel: four samples)
    cover = np.clip(b['hit'][..., 0], 0, 1)
    # (an outline cut at half of it goes in steps: a little of the neighbours takes them away)
    soft = lambda q, a: (np.roll(q, 1, a) + 2 * q + np.roll(q, -1, a)) / 4
    cover = (cover + soft(soft(cover, 0), 1)) / 2
    col, surf, nor, opn = spread(b['colour'][..., :3], hit), spread(b['surface'][..., :3], hit), spread(b['normal'][..., :3], hit), spread(b['open'][..., :3], hit)
    alpha = np.clip(surf[..., 2], 0, 1)
    for p in parts:
        for c in p.charts:
            if c.cut:
                s = np.s_[c.y - PAD:c.y + c.ph + PAD, c.x - PAD:c.x + c.pw + PAD]
                alpha[s] = cover[s]
    A = np.dstack([srgb(np.clip(col, 0, 1)), alpha])
    k = np.clip(opn[..., 0], 0, 1)
    # (a gap between the two: what a packed picture gets wrong by a step or two must not turn paint into metal)
    metal = surf[..., 1] > 0.5
    B = np.dstack([nor[..., 0], nor[..., 1], np.clip(surf[..., 0], 0.04, 1), np.where(metal, 0.54 + 0.46 * k, 0.46 * k)])
    for name, q in (('colour', A), ('surface', B)):
        if into:
            old = bpy.data.images.load(os.path.join(home, f'{name}.png'))
            old.colorspace_settings.name = 'Non-Color'
            old.alpha_mode = 'CHANNEL_PACKED'
            was = np.empty(SIZE * SIZE * 4, dtype=np.float32)
            old.pixels.foreach_get(was)
            was = was.reshape(SIZE, SIZE, 4)
            for c in (c for p in parts for c in p.charts):
                s = np.s_[c.y - PAD:c.y + c.ph + PAD, c.x - PAD:c.x + c.pw + PAD]
                was[s] = q[s]
            q = was
        img = bpy.data.images.new(name + '-out', SIZE, SIZE, alpha=True)
        img.colorspace_settings.name = 'Non-Color'
        img.alpha_mode = 'CHANNEL_PACKED'
        img.pixels.foreach_set(np.clip(q, 0, 1).astype(np.float32).ravel())
        img.filepath_raw, img.file_format = os.path.join(home, f'{name}.png'), 'PNG'
        img.save()


# ----------------------------------------------------------------------------------------------------------- write

def octa(n):
    n = np.asarray(n, float) / max(1e-9, np.abs(n).sum())
    x, y = n[0], n[1]
    if n[2] < 0:
        x, y = (1 - abs(n[1])) * (1 if n[0] >= 0 else -1), (1 - abs(n[0])) * (1 if n[1] >= 0 else -1)
    return max(0, min(65535, round((x * 0.5 + 0.5) * 65535))), max(0, min(65535, round((y * 0.5 + 0.5) * 65535)))


UNIT = 4000.0                 # steps a metre: ±8 m


def write(parts, path, stamp=''):
    """a head in JSON, then for every corner of every triangle 16 bytes: x y z flags | normal | u v (16 bits each), level after level"""
    head, body, at = {'stamp': stamp, 'parts': []}, bytearray(), 0
    for p in parts:
        lo, hi, levels = np.full(3, 1e9), np.full(3, -1e9), []
        for L in range(3):
            n = 0
            for f in p.faces:
                if not f.lod[0] <= L <= f.lod[1]:
                    continue
                uv, k = uv_of(f), len(f.p)
                for i in range(1, k - 1):
                    # (the way round that its normals say: a tube wound the other way shows the inside of its far half, black)
                    round_ = np.cross(f.p[i] - f.p[0], f.p[i + 1] - f.p[0]) @ (f.n[0] + f.n[i] + f.n[i + 1]) >= 0
                    for j in (0, i, i + 1) if round_ else (0, i + 1, i):
                        q = f.p[j]
                        lo, hi = np.minimum(lo, q), np.maximum(hi, q)
                        x, y, z = (max(0, min(65535, round(c * UNIT) + 32768)) for c in q)
                        a, b = octa(f.n[j])
                        body += struct.pack('<8H', x, y, z, f.flags, a, b, round(uv[j][0] * 65535), round((1 - uv[j][1]) * 65535))
                    n += 1
            levels.append([at, n])
            at += n
        head['parts'].append({'name': p.name, 'far': p.far, 'levels': levels, 'low': [round(float(c), 3) for c in lo], 'high': [round(float(c), 3) for c in hi]})
        print(f'PART {p.name:10s} {levels[0][1]:4d} {levels[1][1]:4d} {levels[2][1]:4d}  {lo.round(2)} {hi.round(2)}')
    text = json.dumps(head, separators=(',', ':')).encode()
    text += b' ' * (-(len(text) + 4) % 16)
    with open(path, 'wb') as f:
        f.write(struct.pack('<I', len(text)) + text + body)
    print(f'WROTE {at} triangles, {len(text) + len(body)} bytes')

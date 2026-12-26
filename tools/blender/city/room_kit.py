"""
Building blocks for the rooms behind the city's windows: Blender 5 (bpy), run headless by interiors.py.

Frame (metres): x to the right as seen from the street, y into the room, z up. The opening is the plane y = 0, x = 0 its
middle, z = 0 the floor. A part stands with its back at y = 0 and looks to -y; `Pen.at`, `Room.left`, `Room.right` and
`Room.back` put it into its place.

A skin is (material, colour): the material is a finish ('satin'), a painted surface with a finish ('planks/semi') or a
lamp (`lamp(2700, 3000)`); the colour goes along as a face attribute, so a room of a thousand colours has a dozen
materials. Light is photometric (cd/m2, cd): a television, a lit sign and a ceiling panel keep the proportions they have
in life, and the exposure is found afterwards, on the finished picture (interiors.develop).

The meshes are numpy arrays until `Room.build`: a shop has some hundred thousand faces.
"""
import functools
import json
import math
import os
import random
import shutil
import subprocess

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
UNIT = 0.01         # Cycles' radiance for 1 cd/m2: a lit wall is then near 1, where the denoiser and the clamp work well
WHITE_K = 4500      # the white balance of every picture


# ------------------------------------------------------------------------------------------------ colour

@functools.lru_cache(maxsize=None)
def lin(c):
    """'#rrggbb' -> linear rgb"""
    if not isinstance(c, str):
        return tuple(float(v) for v in c)
    v = [int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in v)


def _white(t):
    """XYZ of a black body of t kelvin (Kim et al.), Y = 1"""
    if t <= 4000:
        x = -0.2661239e9 / t ** 3 - 0.2343589e6 / t ** 2 + 0.8776956e3 / t + 0.179910
    else:
        x = -3.0258469e9 / t ** 3 + 2.1070379e6 / t ** 2 + 0.2226347e3 / t + 0.240390
    if t <= 2222:
        y = -1.1063814 * x ** 3 - 1.34811020 * x ** 2 + 2.18555832 * x - 0.20219683
    elif t <= 4000:
        y = -0.9549476 * x ** 3 - 1.37418593 * x ** 2 + 2.09137015 * x - 0.16748867
    else:
        y = 3.0817580 * x ** 3 - 5.87338670 * x ** 2 + 3.75112997 * x - 0.37001483
    return np.array([x / y, 1.0, (1 - x - y) / y])


@functools.lru_cache(maxsize=None)
def kelvin(t):
    """a lamp of t kelvin as the camera balanced for WHITE_K sees it: linear rgb of luminance 1"""
    brad = np.array([[0.8951, 0.2664, -0.1614], [-0.7502, 1.7135, 0.0367], [0.0389, -0.0685, 1.0296]])
    d65 = np.array([0.95047, 1.0, 1.08883])
    adapt = np.linalg.inv(brad) @ np.diag((brad @ d65) / (brad @ _white(WHITE_K))) @ brad
    m = np.array([[3.2404542, -1.5371385, -0.4985314], [-0.9692660, 1.8760108, 0.0415560], [0.0556434, -0.2040259, 1.0572252]])
    c = np.clip(m @ adapt @ _white(t), 0.0, None)
    return tuple(c / (c @ np.array([0.2126, 0.7152, 0.0722])))


def skin(material, colour='#ffffff'):
    return material, lin(colour)


def lamp(t, nits):
    """a surface that gives light: colour temperature, cd/m2"""
    return 'lamp:%d:%g' % (t, nits), (1.0, 1.0, 1.0)


def glow(colour, nits):
    """the same in a colour (neon, coloured LEDs)"""
    return 'glow:%s:%g' % (colour, nits), (1.0, 1.0, 1.0)


def led(colour, nits):
    """a small light that is seen but lights nothing: buttons, numbers, standby lamps (as lamps they only made noise)"""
    return 'led:%s:%g' % (colour, nits), (1.0, 1.0, 1.0)


# ------------------------------------------------------------------------------------------------ shapes, unit size

class Shape:
    """points, quads and (u, v) of every quad's corner; goods are stamped from these"""

    def __init__(self, v, f, uv, smooth):
        self.v = np.asarray(v, dtype=np.float32)
        self.f = np.asarray(f, dtype=np.int32)
        self.uv = np.asarray(uv, dtype=np.float32)
        self.smooth = smooth


def _box_shape():
    """x, y in -.5...5, z in 0..1; the front (-y) shows the whole cell, the other sides its left edge"""
    v = [(x, y, z) for z in (0, 1) for y in (-.5, .5) for x in (-.5, .5)]
    f = [(0, 1, 5, 4), (1, 3, 7, 5), (3, 2, 6, 7), (2, 0, 4, 6), (4, 5, 7, 6), (2, 3, 1, 0)]
    front = [(0, 0), (1, 0), (1, 1), (0, 1)]
    side = [(0, 0), (.06, 0), (.06, 1), (0, 1)]
    top = [(0, .94), (.06, .94), (.06, 1), (0, 1)]
    return Shape(v, f, [front, side, side, side, top, top], False)


def _flat_shape():
    """the same box lying: its top shows the cell (a magazine, a tray of food), read from -y"""
    s = _box_shape()
    uv = np.array(s.uv)
    uv[4] = [(0, 0), (1, 0), (1, 1), (0, 1)]
    for k in (0, 1, 2, 3):
        uv[k] = [(0, 0), (.06, 0), (.06, .06), (0, .06)]
    return Shape(s.v, s.f, uv, False)


def _turned(profile, seg, smooth=True):
    """a turned shape: [(radius, height)] from the bottom; u is seen from the front, v is the height"""
    v, f, uv = [], [], []
    a = [2 * math.pi * k / seg for k in range(seg)]
    for r, z in profile:
        v += [(r * math.sin(t), -r * math.cos(t), z) for t in a]
    for i in range(len(profile) - 1):
        for k in range(seg):
            k2 = (k + 1) % seg
            f.append((i * seg + k, i * seg + k2, (i + 1) * seg + k2, (i + 1) * seg + k))
            z0, z1 = profile[i][1], profile[i + 1][1]
            u0, u1 = 0.5 + 0.48 * math.sin(a[k]), 0.5 + 0.48 * math.sin(a[k] + 2 * math.pi / seg)
            uv.append([(u0, z0), (u1, z0), (u1, z1), (u0, z1)])
    return Shape(v, f, uv, smooth)


def _bag_shape():
    """a filled bag standing up: flat seams above and below, full in the middle"""
    nu, nv = 6, 7
    v, f, uv = [], [], []
    for s in (-1, 1):
        base = len(v)
        for j in range(nv + 1):
            t = j / nv
            for i in range(nu + 1):
                u = i / nu
                full = (1 - abs(2 * u - 1) ** 2.6) * (1 - abs(2 * t - 1) ** 3.2)
                dent = 1 + 0.12 * math.sin(7 * u + 11 * t)
                v.append(((u - .5) * (1 - 0.06 * full), s * 0.5 * full * dent, t))
        for j in range(nv):
            for i in range(nu):
                a = base + j * (nu + 1) + i
                q = (a, a + 1, a + nu + 2, a + nu + 1)
                f.append(q if s < 0 else q[::-1])
                c = [(i / nu, j / nv), ((i + 1) / nu, j / nv), ((i + 1) / nu, (j + 1) / nv), (i / nu, (j + 1) / nv)]
                uv.append(c if s < 0 else c[::-1])
    return Shape(v, f, uv, True)


@functools.lru_cache(maxsize=None)
def _round_box(n):
    """a box with round edges, as (corner sign, direction from the corner's centre): fits every size and radius"""
    m = 2 * n + 2                                   # lines of the grid on one side: the two quarter arcs, the flat between
    t = []
    for k in range(n + 1):
        t.append((-1, math.tan(math.radians(-45 + 45 * k / n))))
    for k in range(n + 1):
        t.append((1, math.tan(math.radians(45 * k / n))))
    sign, way, f = [], [], []
    for axis in range(3):
        for s in (-1, 1):
            base = len(sign)
            a, b = [(1, 2), (2, 0), (0, 1)][axis]
            for j in range(m):
                for i in range(m):
                    sg, d = [0, 0, 0], [0.0, 0.0, 0.0]
                    sg[axis], d[axis] = s, float(s)
                    sg[a], d[a] = t[i]
                    sg[b], d[b] = t[j]
                    q = math.sqrt(sum(x * x for x in d))
                    sign.append(sg)
                    way.append([x / q for x in d])
            for j in range(m - 1):
                for i in range(m - 1):
                    p = base + j * m + i
                    q = (p, p + 1, p + m + 1, p + m)
                    f.append(q if s > 0 else q[::-1])
    return np.array(sign, np.float32), np.array(way, np.float32), np.array(f, np.int32)


SHAPES = {
    'box': _box_shape(),
    'flat': _flat_shape(),
    'bag': _bag_shape(),
    'bottle': _turned([(.42, 0), (.5, .02), (.5, .60), (.46, .70), (.24, .87), (.22, .90), (.25, .905), (.25, .995), (0, 1)], 9),
    'can': _turned([(.42, 0), (.5, .03), (.5, .92), (.42, 1), (0, .985)], 9),
    'cup': _turned([(.36, 0), (.48, .93), (.5, .94), (.5, 1), (0, 1)], 10),
    'jar': _turned([(.46, 0), (.5, .04), (.5, .74), (.44, .80), (.46, .81), (.46, 1), (0, 1)], 9),
    'pump': _turned([(.46, 0), (.5, .03), (.5, .62), (.38, .70), (.16, .73), (.16, .84), (.10, .85), (.10, .93), (.24, .94), (.24, 1), (0, 1)], 9),
    'roll': _turned([(.42, 0), (.5, .10), (.5, .55), (.36, .85), (0, 1)], 8),
}


# ------------------------------------------------------------------------------------------------ placing and drawing

def _matrix(x, y, z, rot, pitch, roll, k):
    a, b, c = math.radians(rot), math.radians(pitch), math.radians(roll)
    rz = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]])
    rx = np.array([[1, 0, 0], [0, math.cos(b), -math.sin(b)], [0, math.sin(b), math.cos(b)]])
    ry = np.array([[math.cos(c), 0, math.sin(c)], [0, 1, 0], [-math.sin(c), 0, math.cos(c)]])
    m = np.eye(4)
    m[:3, :3] = rz @ rx @ ry * k
    m[:3, 3] = (x, y, z)
    return m


class Pen:
    """draws into a room's mesh from its own place and direction"""

    def __init__(self, room, m):
        self.room, self.m = room, m

    @property
    def rng(self):
        return self.room.random

    def at(self, x=0.0, y=0.0, z=0.0, rot=0.0, pitch=0.0, roll=0.0, k=1.0):
        """a pen at (x, y, z), turned about z, then tipped about its own x and y (degrees)"""
        return Pen(self.room, self.m @ _matrix(x, y, z, rot, pitch, roll, k))

    def loose(self, x=0.0, y=0.0, z=0.0, rot=0.0, by=4.0):
        """as `at`, but as people leave things: turned a little"""
        return self.at(x, y, z, rot + self.rng.uniform(-by, by))

    def world(self, p):
        return self.m[:3, :3] @ np.asarray(p, float) + self.m[:3, 3]

    # -- the one way into the mesh
    def add(self, sk, v, f, uv=None, smooth=False, rgb=None, grain=0):
        """v (n, 3), f (k, 4) quads; uv (k, 4, 2), else metres laid on from the side a face looks to"""
        v = np.asarray(v, np.float32).reshape(-1, 3)
        f = np.asarray(f, np.int32).reshape(-1, 4)
        if uv is None:
            uv = self._metres(v, f, grain)
        w = v @ self.m[:3, :3].T.astype(np.float32) + self.m[:3, 3].astype(np.float32)
        mat, colour = sk
        c = np.broadcast_to(np.asarray(colour if rgb is None else rgb, np.float32), (len(f), 3))
        self.room.parts.append((w, f, np.asarray(uv, np.float32).reshape(-1, 4, 2), c, self.room.slot(mat), smooth))

    def _metres(self, v, f, grain):
        a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
        n = np.abs(np.cross(b - a, c - a))
        axis = n.argmax(axis=1)
        p = v[f]                                            # (k, 4, 3)
        off = np.array([self.rng.random() * 7, self.rng.random() * 7], np.float32)
        # looking along x: (y, z), along y: (x, z), along z: (x, y); grain 1 turns the picture a quarter
        u = np.where(axis[:, None] == 0, p[..., 1], p[..., 0])
        w = np.where(axis[:, None] == 2, p[..., 1], p[..., 2])
        return np.stack([w, u] if grain else [u, w], axis=2) + off

    # -- solids
    def box(self, sk, x0, x1, y0, y1, z0, z1, r=0.0, n=2, grain=0):
        """a box; r: the radius of its edges"""
        if r <= 0:
            s = SHAPES['box']
            v = (s.v + (.5, .5, 0)) * (x1 - x0, y1 - y0, z1 - z0) + (x0, y0, z0)
            self.add(sk, v, s.f, grain=grain)
            return
        sign, way, f = _round_box(n)
        half = np.array([(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2])
        r = min(r, half.min() * 0.999)
        v = sign * (half - r) + way * r + ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
        self.add(sk, v, f, smooth=True, grain=grain)

    def block(self, sk, x, y, z, w, d, h, r=0.0, n=2, grain=0):
        """a box from the middle of its foot"""
        self.box(sk, x - w / 2, x + w / 2, y - d / 2, y + d / 2, z, z + h, r, n, grain)

    def turn(self, sk, x, y, z, profile, seg=16, k=1.0, smooth=True):
        """a turned solid: [(radius, height)] from below"""
        s = _turned(profile, seg)
        q = np.array([[(p[0] * 0.9, p[1]) for p in c] for c in s.uv], np.float32)
        self.add(sk, s.v * k + (x, y, z), s.f, uv=q, smooth=smooth)

    def cyl(self, sk, x, y, z0, z1, r0, r1=None, seg=16):
        r1 = r0 if r1 is None else r1
        a, b = _turned([(r0, z0), (r1, z1)], seg), None
        self.add(sk, a.v + (x, y, 0), a.f, smooth=True)
        for r, z, up in ((r0, z0, False), (r1, z1, True)):
            if r > 1e-4:
                b = _turned([(r, z), (0, z)], seg)
                self.add(sk, b.v + (x, y, 0), b.f if up else b.f[:, ::-1])

    def rod(self, sk, a, b, r, seg=8):
        """a round bar between two points"""
        self.tube(sk, [a, b], r, seg)

    def tube(self, sk, pts, r, seg=6):
        """a pipe or cable through the points; r may be a list"""
        p = np.asarray(pts, float)
        r = np.broadcast_to(np.asarray(r, float), (len(p),))
        t = np.gradient(p, axis=0) if len(p) > 1 else np.array([[0, 0, 1.0]])
        t /= np.linalg.norm(t, axis=1)[:, None] + 1e-12
        ref = np.array([0, 0, 1.0]) if abs(t[0][2]) < 0.9 else np.array([1.0, 0, 0])
        a = np.arange(seg) * 2 * math.pi / seg
        rings = []
        u = np.cross(t[0], ref)
        for i in range(len(p)):
            u = u - t[i] * (u @ t[i])
            u /= np.linalg.norm(u) + 1e-12
            w = np.cross(t[i], u)
            rings.append(p[i] + r[i] * (np.cos(a)[:, None] * u + np.sin(a)[:, None] * w))
        n = len(p)
        i, k = np.meshgrid(np.arange(n - 1), np.arange(seg), indexing='ij')
        k2 = (k + 1) % seg
        f = np.stack([i * seg + k, i * seg + k2, (i + 1) * seg + k2, (i + 1) * seg + k], axis=-1).reshape(-1, 4)
        self.add(sk, np.concatenate(rings), f, smooth=True)

    def ball(self, sk, x, y, z, rx, ry=None, rz=None, seg=14):
        ry, rz = ry or rx, rz or rx
        rows = max(4, seg // 2)
        prof = [(math.sin(math.pi * i / rows), -math.cos(math.pi * i / rows)) for i in range(rows + 1)]
        s = _turned(prof, seg)
        self.add(sk, s.v * (rx, ry, rz) + (x, y, z), s.f, smooth=True)

    # -- surfaces
    def quad(self, sk, a, b, c, d, uv=None):
        """a flat face, seen from the side where a, b, c, d run counter-clockwise"""
        self.add(sk, [a, b, c, d], [(0, 1, 2, 3)], None if uv is None else [uv])

    def panel(self, sk, x0, x1, z0, z1, y=0.0, grain=0):
        """a face looking to -y"""
        self.add(sk, [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], [(0, 1, 2, 3)], grain=grain)

    def sheet(self, sk, pts, uv=None):
        """a smooth surface through a grid of points (rows, columns, 3)"""
        p = np.asarray(pts, float)
        n, m = p.shape[:2]
        j, i = np.meshgrid(np.arange(n - 1), np.arange(m - 1), indexing='ij')
        a = j * m + i
        f = np.stack([a, a + 1, a + m + 1, a + m], axis=-1).reshape(-1, 4)
        self.add(sk, p.reshape(-1, 3), f, uv=uv, smooth=True)

    # -- pictures
    def pic(self, name, x, z, w=None, h=None, y=0.0, k=None, by='prints/matte', flat=False, thick=0.0, back='#d8d5cc'):
        """
        one of the prints, its middle at (x, z), looking to -y (flat: lying, z is then y and y the height).
        k: which design (else any); by: the material, e.g. `lit(4000, 600)`; thick: on a board
        """
        cells = self.room.tex['prints'][name]
        u0, v0, u1, v1, ratio = cells[self.rng.randrange(len(cells)) if k is None else k % len(cells)]
        if w is None:
            w = h * ratio
        if h is None:
            h = w / ratio
        uv = [[(u0, v0), (u1, v0), (u1, v1), (u0, v1)]]
        x0, x1 = x - w / 2, x + w / 2
        if flat:
            if thick:
                self.box(skin('matte', back), x0, x1, z - h / 2, z + h / 2, y, y + thick)
            y += thick + 0.0015
            self.add((by, (1, 1, 1)), [(x0, z - h / 2, y), (x1, z - h / 2, y), (x1, z + h / 2, y), (x0, z + h / 2, y)], [(0, 1, 2, 3)], uv)
            return w, h
        if thick:
            self.box(skin('matte', back), x0, x1, y - thick, y, z - h / 2, z + h / 2)
        y -= thick + 0.002
        self.add((by, (1, 1, 1)), [(x0, y, z - h / 2), (x1, y, z - h / 2), (x1, y, z + h / 2), (x0, y, z + h / 2)], [(0, 1, 2, 3)], uv)
        return w, h

    def strip(self, name, x0, x1, z0, z1, y, k=None, metres=0.9, by='prints/satin'):
        """a print repeated along x (price rails)"""
        cells = self.room.tex['prints'][name]
        x = x0
        while x < x1 - 1e-4:
            u0, v0, u1, v1, _ = cells[self.rng.randrange(len(cells)) if k is None else k]
            e = min(x1, x + metres)
            ue = u0 + (u1 - u0) * (e - x) / metres
            self.add((by, (1, 1, 1)), [(x, y, z0), (e, y, z0), (e, y, z1), (x, y, z1)], [(0, 1, 2, 3)], [[(u0, v0), (ue, v0), (ue, v1), (u0, v1)]])
            x = e

    # -- many at once
    def stamp(self, sk, shape, pos, size, yaw=None, cell=None, rgb=None, turn=None):
        """
        one shape many times: pos (n, 3) the foot, size (n, 3), yaw (n) degrees or turn (n, 3, 3), cell (n, 4) of the
        goods sheet, rgb (n, 3) linear
        """
        s = SHAPES[shape] if isinstance(shape, str) else shape
        pos = np.asarray(pos, np.float32).reshape(-1, 3)
        n, m, q = len(pos), len(s.v), len(s.f)
        if not n:
            return
        size = np.broadcast_to(np.asarray(size, np.float32), (n, 3))
        v = s.v[None] * size[:, None]
        if yaw is not None:
            a = np.radians(np.broadcast_to(np.asarray(yaw, np.float32), (n,)))
            c, d = np.cos(a)[:, None], np.sin(a)[:, None]
            v = np.stack([v[..., 0] * c - v[..., 1] * d, v[..., 0] * d + v[..., 1] * c, v[..., 2]], axis=2)
        if turn is not None:
            v = np.einsum('nij,nmj->nmi', np.asarray(turn, np.float32), v)
        v = (v + pos[:, None]).reshape(-1, 3)
        f = (s.f[None] + (np.arange(n) * m)[:, None, None]).reshape(-1, 4)
        uv = np.broadcast_to(s.uv[None], (n, q, 4, 2))
        if cell is not None:
            cell = np.asarray(cell, np.float32).reshape(-1, 4)
            uv = cell[:, None, None, :2] + uv * (cell[:, None, None, 2:] - cell[:, None, None, :2])
        c = np.repeat(np.broadcast_to(np.asarray(sk[1] if rgb is None else rgb, np.float32), (n, 3)), q, axis=0)
        self.add(sk, v, f, uv=uv.reshape(-1, 4, 2), smooth=s.smooth, rgb=c)

    # -- lamps that are not surfaces
    def spot(self, x, y, z, to, cd, t=3000, cone=50.0, blend=0.6, size=0.03):
        """a spotlight: candela in its middle, full angle of the cone in degrees"""
        self.room.lights.append(('SPOT', self.world((x, y, z)), self.world(to), cd, t, cone, blend, size))

    def bulb(self, x, y, z, cd, t=2700, size=0.05):
        """a small lamp shining all round; its body is drawn by whoever hangs it there"""
        self.room.lights.append(('POINT', self.world((x, y, z)), None, cd, t, 0, 0, size))


# ------------------------------------------------------------------------------------------------ the room

SIZES = {'shop': (5.6, 2.8), 'hall': (5.6, 2.8), 'office': (7.2, 2.7), 'home': (3.4, 2.5)}      # opening: width, height
ROOMS = []          # (name, kind, w, h, d, mean brightness, builder), in the order of the atlas


def room(name, kind, d, mean):
    """registers a builder; mean: the linear brightness the finished picture is exposed for"""
    def keep(fn):
        ROOMS.append((name, kind, *SIZES[kind], d, mean, fn))
        return fn
    return keep


class Room(Pen):
    def __init__(self, name, kind, w, h, d, tex):
        super().__init__(self, np.eye(4))
        self.name, self.kind, self.w, self.h, self.d, self.tex = name, kind, w, h, d, tex
        self.random = random.Random('room ' + name)
        self.parts, self.slots, self.lights = [], [], []

    def slot(self, mat):
        if mat not in self.slots:
            self.slots.append(mat)
        return self.slots.index(mat)

    # -- against the walls: x runs to the right of whoever looks at that wall
    def back(self, x=0.0, z=0.0, off=0.0):
        return self.at(x, self.d - off, z)

    def left(self, y, z=0.0, off=0.0):
        return self.at(-self.w / 2 + off, y, z, 90)

    def right(self, y, z=0.0, off=0.0):
        return self.at(self.w / 2 - off, y, z, -90)

    def facing(self, x, y, z=0.0):
        """back to the street, looking into the room"""
        return self.at(x, y, z, 180)

    def shell(self, floor, walls, ceiling, left=None, right=None, back=None, turned=False):
        """
        the six sides but one. The walls run on for 0.4 m before the opening: the picture's edge then lies on wall, not
        on the dark outside
        """
        w, h, d, a = self.w / 2, self.h, self.d, -0.4
        self.add(floor, [(-w, a, 0), (w, a, 0), (w, d, 0), (-w, d, 0)], [(0, 1, 2, 3)], grain=1 if turned else 0)
        self.add(ceiling, [(-w, d, h), (w, d, h), (w, a, h), (-w, a, h)], [(0, 1, 2, 3)])
        self.add(left or walls, [(-w, a, 0), (-w, d, 0), (-w, d, h), (-w, a, h)], [(0, 1, 2, 3)])
        self.add(right or walls, [(w, d, 0), (w, a, 0), (w, a, h), (w, d, h)], [(0, 1, 2, 3)])
        if back is not False:                           # (False: the room draws its own back wall)
            self.add(back or walls, [(-w, d, 0), (w, d, 0), (w, d, h), (-w, d, h)], [(0, 1, 2, 3)])

    # -- into Blender
    def build(self):
        scene = bpy.context.scene
        mesh = bpy.data.meshes.new(self.name)
        nv = np.cumsum([0] + [len(p[0]) for p in self.parts])
        f = np.concatenate([p[1] + nv[i] for i, p in enumerate(self.parts)])
        n = len(f)
        mesh.vertices.add(int(nv[-1]))
        # every part a hair (at most 0.2 mm) off its place, each its own way: two faces in one plane stand in each other's
        # shadow, and Cycles draws them black
        hair = ((np.arange(len(self.parts))[:, None] * (0.8191725, 0.6710436, 0.5497005)) % 1 - 0.5) * 4e-4
        mesh.vertices.foreach_set('co', np.concatenate([p[0] + o for p, o in zip(self.parts, hair)]).astype(np.float32).ravel())
        mesh.loops.add(n * 4)
        mesh.loops.foreach_set('vertex_index', f.astype(np.int32).ravel())
        mesh.polygons.add(n)
        mesh.polygons.foreach_set('loop_start', np.arange(n, dtype=np.int32) * 4)
        mesh.polygons.foreach_set('material_index', np.concatenate([np.full(len(p[1]), p[4], np.int32) for p in self.parts]))
        mesh.polygons.foreach_set('use_smooth', np.concatenate([np.full(len(p[1]), p[5], bool) for p in self.parts]))
        uv = mesh.uv_layers.new(name='uv')
        uv.uv.foreach_set('vector', np.concatenate([p[2] for p in self.parts]).ravel())
        tint = mesh.attributes.new('tint', 'FLOAT_COLOR', 'FACE')
        c = np.concatenate([p[3] for p in self.parts])
        tint.data.foreach_set('color', np.concatenate([c, np.ones((n, 1), np.float32)], axis=1).astype(np.float32).ravel())
        for name in self.slots:
            mesh.materials.append(material(name, self.tex))
        mesh.update(calc_edges=True)
        scene.collection.objects.link(bpy.data.objects.new(self.name, mesh))
        for k, (kind, p, to, cd, t, cone, blend, size) in enumerate(self.lights):
            li = bpy.data.lights.new('l%d' % k, kind)
            li.color = [min(1.0, c) for c in np.array(kelvin(t)) / max(kelvin(t))]
            li.energy = cd * UNIT * 4 * math.pi * max(kelvin(t))    # (Blender: watts all round; cd in the middle)
            li.shadow_soft_size = size
            o = bpy.data.objects.new('l%d' % k, li)
            o.location = p
            if kind == 'SPOT':
                li.spot_size, li.spot_blend = math.radians(cone), blend
                way = np.asarray(to) - p
                o.rotation_euler = Vector(way).to_track_quat('-Z', 'Y').to_euler()
            scene.collection.objects.link(o)
        return n

    def camera(self):
        """on the axis of the opening, as far before it as the room is deep: the picture's edges are the opening's"""
        scene = bpy.context.scene
        cam = bpy.data.cameras.new('cam')
        o = bpy.data.objects.new('cam', cam)
        o.location, o.rotation_euler = (0, -self.d, self.h / 2), (math.pi / 2, 0, 0)
        cam.sensor_fit = 'HORIZONTAL'
        cam.sensor_width, cam.lens = self.w * 5, self.d * 5
        cam.clip_start, cam.clip_end = self.d - 0.35, self.d * 4
        scene.collection.objects.link(o)
        scene.camera = o


# ------------------------------------------------------------------------------------------------ materials

# roughness, metallic, specular level
FINISH = {'matte': (0.85, 0, 0.3), 'satin': (0.5, 0, 0.45), 'semi': (0.30, 0, 0.5), 'gloss': (0.10, 0, 0.5), 'polish': (0.045, 0, 0.55),
          'steel': (0.34, 1, 0.5), 'chrome': (0.10, 1, 0.5), 'cloth': (0.95, 0, 0.15), 'leaf': (0.45, 0, 0.4), 'skin': (0.42, 0, 0.45)}
_images = {}


def _image(path, data):
    if path not in _images:
        img = bpy.data.images.load(path)
        img.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
        img.alpha_mode = 'CHANNEL_PACKED'
        _images[path] = img
    return _images[path]


class _Nodes:
    """a few lines to wire a material"""

    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        self.nt = self.m.node_tree
        self.nt.nodes.clear()
        self.out = self.node('ShaderNodeOutputMaterial')

    def node(self, kind, **props):
        n = self.nt.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def link(self, a, b):
        self.nt.links.new(a, b)

    def math(self, op, a, b):
        n = self.node('ShaderNodeMath', operation=op)
        for i, x in enumerate((a, b)):
            if isinstance(x, (int, float)):
                n.inputs[i].default_value = x
            else:
                self.link(x, n.inputs[i])
        return n.outputs[0]

    def times(self, a, b):
        """colour x colour"""
        n = self.node('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY')
        n.inputs['Factor'].default_value = 1.0
        for s, x in ((n.inputs[6], a), (n.inputs[7], b)):
            if isinstance(x, tuple):
                s.default_value = (*x[:3], 1.0)
            else:
                self.link(x, s)
        return n.outputs[2]

    def picture(self, path, metres=None, repeat=False):
        n = self.node('ShaderNodeTexImage', interpolation='Linear', extension='REPEAT' if repeat else 'EXTEND')
        n.image = _image(path, False)
        uv = self.node('ShaderNodeUVMap', uv_map='uv')
        if metres:
            m = self.node('ShaderNodeMapping')
            m.inputs['Scale'].default_value = (1 / metres[0], 1 / metres[1], 1)
            self.link(uv.outputs[0], m.inputs[0])
            self.link(m.outputs[0], n.inputs[0])
        else:
            self.link(uv.outputs[0], n.inputs[0])
        return n

    def shine(self, colour, strength, lights=True, printed=False):
        """
        light: what the camera sees of it goes to layers of its own, so the bright edges neither trouble the denoiser
        nor bleed into the surfaces beside them; every other ray meets the lamp itself. 'lamp' is the light, 'cover' how
        much of the pixel it fills, 'paper' how bright the white of a lit print is (interiors.picture keeps that in hand)
        """
        e = self.node('ShaderNodeEmission')
        e.inputs['Strength'].default_value = strength
        aov = self.node('ShaderNodeOutputAOV', aov_name='lamp')
        self.link(self.times(colour, (strength, strength, strength)), aov.inputs['Color'])
        self.node('ShaderNodeOutputAOV', aov_name='cover').inputs['Value'].default_value = 1.0
        self.node('ShaderNodeOutputAOV', aov_name='paper').inputs['Value'].default_value = strength if printed else 0.0
        if isinstance(colour, tuple):
            e.inputs['Color'].default_value = (*colour, 1.0)
        else:
            self.link(colour, e.inputs['Color'])
        path, m = self.node('ShaderNodeLightPath'), self.node('ShaderNodeMixShader')
        # (mixed, not multiplied into the strength: Cycles then still knows how strong the lamp is and samples it so)
        self.link(path.outputs['Is Camera Ray'] if lights else self.math('SUBTRACT', 1.0, path.outputs['Is Glossy Ray']), m.inputs[0])
        self.link(e.outputs[0], m.inputs[1])
        self.link(m.outputs[0], self.out.inputs[0])
        self.m.cycles.emission_sampling = 'FRONT' if lights else 'NONE'


def material(name, tex):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    x = _Nodes(name)
    head, *rest = name.split(':')
    folder = tex['dir']
    if head == 'lamp':
        x.shine(kelvin(int(rest[0])), float(rest[1]) * UNIT)
    elif head in ('glow', 'led'):
        c = np.array(lin(rest[0]))
        x.shine(tuple(float(v) for v in c / (c @ (0.2126, 0.7152, 0.0722))), float(rest[1]) * UNIT, head == 'glow')
    elif head in ('lit', 'screen'):
        # a print with light behind it (white paper gives the level asked for)
        pic = x.picture(os.path.join(folder, 'prints.png'))
        x.shine(x.times(pic.outputs[0], kelvin(int(rest[0]))), float(rest[1]) * UNIT, head == 'lit', True)
    elif head == 'glass':
        # a pane: what is behind it, and a weak mirror
        t, g, m = x.node('ShaderNodeBsdfTransparent'), x.node('ShaderNodeBsdfAnisotropic'), x.node('ShaderNodeMixShader')
        g.inputs['Roughness'].default_value = 0.02
        t.inputs['Color'].default_value = (0.93, 0.95, 0.94, 1)
        lw = x.node('ShaderNodeLayerWeight')
        lw.inputs['Blend'].default_value = 0.35
        x.link(x.math('ADD', x.math('MULTIPLY', lw.outputs['Fresnel'], 0.7), 0.03), m.inputs[0])
        x.link(t.outputs[0], m.inputs[1])
        x.link(g.outputs[0], m.inputs[2])
        x.link(m.outputs[0], x.out.inputs[0])
    elif head == 'mirror':
        g = x.node('ShaderNodeBsdfAnisotropic')
        g.inputs['Color'].default_value = (0.86, 0.89, 0.88, 1)
        g.inputs['Roughness'].default_value = 0.01
        x.link(g.outputs[0], x.out.inputs[0])
    elif head in ('paperlight', 'frost', 'sheer'):
        # what lets light through and spreads it: shoji paper, frosted panes, thin curtains
        d, t, m = x.node('ShaderNodeBsdfDiffuse'), x.node('ShaderNodeBsdfTranslucent'), x.node('ShaderNodeMixShader')
        a = x.node('ShaderNodeAttribute', attribute_name='tint')
        x.link(a.outputs[0], d.inputs[0])
        x.link(a.outputs[0], t.inputs[0])
        m.inputs[0].default_value = {'paperlight': 0.5, 'frost': 0.45, 'sheer': 0.5}[head]
        x.link(d.outputs[0], m.inputs[1])
        x.link(t.outputs[0], m.inputs[2])
        last = m
        if head != 'paperlight':
            c, m2 = x.node('ShaderNodeBsdfTransparent'), x.node('ShaderNodeMixShader')
            m2.inputs[0].default_value = {'frost': 0.35, 'sheer': 0.45}[head]
            x.link(m.outputs[0], m2.inputs[1])
            x.link(c.outputs[0], m2.inputs[2])
            last = m2
        x.link(last.outputs[0], x.out.inputs[0])
    elif head == 'steam':
        # a card of vapour: more in its middle, in wisps
        uv = x.node('ShaderNodeUVMap', uv_map='uv')
        nz = x.node('ShaderNodeTexNoise')
        nz.inputs['Scale'].default_value, nz.inputs['Detail'].default_value = 5.0, 3.0
        geo = x.node('ShaderNodeNewGeometry')
        x.link(geo.outputs['Position'], nz.inputs['Vector'])
        sep = x.node('ShaderNodeSeparateXYZ')
        x.link(uv.outputs[0], sep.inputs[0])
        fall = 1.0
        for k in (0, 1):
            s = x.math('MULTIPLY', x.math('MULTIPLY', sep.outputs[k], x.math('SUBTRACT', 1.0, sep.outputs[k])), 4.0)
            fall = x.math('MULTIPLY', fall, s)
        a = x.math('MULTIPLY', fall, x.math('MULTIPLY', x.math('MAXIMUM', x.math('SUBTRACT', nz.outputs[0], 0.36), 0.0), float(rest[0])))
        d, t, m = x.node('ShaderNodeBsdfDiffuse'), x.node('ShaderNodeBsdfTransparent'), x.node('ShaderNodeMixShader')
        d.inputs[0].default_value = (0.8, 0.8, 0.8, 1)
        x.link(a, m.inputs[0])
        x.link(t.outputs[0], m.inputs[1])
        x.link(d.outputs[0], m.inputs[2])
        x.link(m.outputs[0], x.out.inputs[0])
    else:
        surface, _, finish = name.rpartition('/')
        rough, metal, spec = FINISH[finish]
        p = x.node('ShaderNodeBsdfPrincipled')
        a = x.node('ShaderNodeAttribute', attribute_name='tint')
        colour, gloss = a.outputs[0], None
        if surface in ('goods', 'prints'):
            colour = x.times(colour, x.picture(os.path.join(folder, surface + '.png')).outputs[0])
        else:
            surface = surface.split('@')[0]                 # (whose: `rooms_people.py`)
            if not surface:
                surface = {'cloth': 'weave'}.get(finish, 'grunge')
            su, sv, mean = tex['surfaces'][surface]
            pic = x.picture(os.path.join(folder, 'surf_%s.png' % surface), (su, sv), True)
            # the picture only varies the skin's colour: divided by its own mean
            colour = x.times(x.times(colour, pic.outputs[0]), tuple(1 / m for m in mean))
            gloss = pic.outputs[1]
        x.link(colour, p.inputs['Base Color'])
        p.inputs['Metallic'].default_value = metal
        p.inputs['Specular IOR Level'].default_value = spec
        if gloss is not None and finish not in ('cloth', 'matte'):
            k = 0.3 if metal else 1.0           # (metal is all mirror: every spot on it shows)
            x.link(x.math('MULTIPLY', x.math('ADD', x.math('MULTIPLY', gloss, k), 1 - 0.5 * k), rough), p.inputs['Roughness'])
        else:
            p.inputs['Roughness'].default_value = rough
        if finish == 'cloth':
            p.inputs['Sheen Weight'].default_value = 0.25
        last = p
        if finish == 'leaf':
            t, m = x.node('ShaderNodeBsdfTranslucent'), x.node('ShaderNodeMixShader')
            x.link(colour, t.inputs[0])
            m.inputs[0].default_value = 0.25
            x.link(p.outputs[0], m.inputs[1])
            x.link(t.outputs[0], m.inputs[2])
            last = m
        x.link(last.outputs[0], x.out.inputs[0])
    return x.m


def lit(t, nits):
    """the material of a print with light behind it"""
    return 'lit:%d:%g' % (t, nits)


def screen(nits, t=6500):
    """the same for small displays: seen, but not counted as a lamp"""
    return 'screen:%d:%g' % (t, nits)


# ------------------------------------------------------------------------------------------------ paint, scene, render

def host_python():
    """the system's python with PIL and numpy, as a command (alone if it can be, else with the user's packages)"""
    for c in ('/usr/bin/python3', shutil.which('python3')):
        for flags in (['-I'], []):
            if c and os.path.exists(c) and subprocess.run([c, *flags, '-c', 'import PIL, numpy'], capture_output=True, env=_clean_env()).returncode == 0:
                return [c, *flags]
    raise SystemExit('no python3 with PIL and numpy on this host')


def _clean_env():
    """Blender's own python paths would send the host's python to the wrong library"""
    return {k: v for k, v in os.environ.items() if not k.startswith('PYTHON')}


def host(script, *args):
    r = subprocess.run([*host_python(), os.path.join(HERE, script), *args], capture_output=True, text=True, env=_clean_env())
    if r.returncode:
        raise SystemExit('%s failed:\n%s%s' % (script, r.stdout, r.stderr))
    return r.stdout


def paint(out):
    """the painted textures, made anew when their script is newer"""
    d = os.path.join(out, 'tex')
    book = os.path.join(d, 'tex.json')
    if not os.path.exists(book) or os.path.getmtime(book) < os.path.getmtime(os.path.join(HERE, 'room_paint.py')):
        host('room_paint.py', d)
    with open(book) as f:
        tex = json.load(f)
    tex['dir'] = d
    return tex


def clear():
    """an empty scene for the next room"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _images.clear()
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.world = bpy.data.worlds.new('night')
    s.world.node_tree.nodes.clear()
    return s


def render(room, px, samples, path, bare=False):
    """
    the room as (px[0], px[1]) pixels, a multilayer EXR in linear light: the denoised picture of the surfaces, and the
    layers of what shines by itself (_Nodes.shine). bare: how much of a pixel is covered at all is told, too (`layers`)
    """
    s = bpy.context.scene
    c, r = s.cycles, s.render
    c.device = 'CPU'
    c.samples, c.use_adaptive_sampling, c.seed = samples, False, 7
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.transparent_max_bounces = 6, 4, 3, 2, 10
    c.caustics_reflective = c.caustics_refractive = False
    c.sample_clamp_indirect, c.blur_glossy = 6.0, 0.6
    c.use_light_tree = True
    c.use_denoising, c.denoiser = True, 'OPENIMAGEDENOISE'
    c.denoising_input_passes, c.denoising_prefilter = 'RGB_ALBEDO_NORMAL', 'ACCURATE'
    r.resolution_x, r.resolution_y, r.resolution_percentage = px[0], px[1], 100
    ratio = (room.w / px[0]) / (room.h / px[1])         # how wide a pixel is for its height
    r.pixel_aspect_x, r.pixel_aspect_y = max(1.0, ratio), max(1.0, 1 / ratio)
    r.use_persistent_data = False
    r.film_transparent = bare
    layer = s.view_layers[0]
    for name, kind in (('lamp', 'COLOR'), ('cover', 'VALUE'), ('paper', 'VALUE')):
        if name not in [a.name for a in layer.aovs]:
            a = layer.aovs.add()
            a.name, a.type = name, kind
    f = r.image_settings
    if hasattr(f, 'media_type'):
        f.media_type = 'MULTI_LAYER_IMAGE'
    f.file_format, f.color_depth, f.exr_codec = 'OPEN_EXR_MULTILAYER', '16', 'ZIP'
    s.view_settings.view_transform = 'Raw'
    r.use_file_extension = False
    r.filepath = path
    bpy.ops.render.render(write_still=True)


def layers(path, bare=False):
    """a rendered room's layers (surfaces, lamp, cover, paper: _Nodes.shine) as float arrays, rows from the top; bare: how much of each pixel is covered after them"""
    import OpenImageIO as oiio
    img, found, k = oiio.ImageInput.open(path), {}, 0
    while img.seek_subimage(k, 0):                      # one part of the file per layer
        spec = img.spec()
        px = np.asarray(img.read_image(k, 0, 0, spec.nchannels, 'float'), np.float32).reshape(spec.height, spec.width, spec.nchannels)
        for part, names in (('Combined', 'RGB'), ('lamp', 'RGB'), ('cover', 'X'), ('paper', 'X'), ('alpha', 'A')):
            at = [i for c in names for i, n in enumerate(spec.channelnames) if n.endswith('%s.%s' % ('Combined' if part == 'alpha' else part, c))]
            if len(at) == len(names):
                found[part] = px[..., at]
        k += 1
    img.close()
    return [found[k] for k in ('Combined', 'lamp', 'cover', 'paper') + (('alpha',) if bare else ())]

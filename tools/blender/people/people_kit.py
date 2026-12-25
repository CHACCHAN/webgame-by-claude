"""
What the people of Shinjuku's streets are modelled with (people.py): solid shapes as distance fields on a grid of
millimetres (numpy), joined softly and turned into meshes by Blender's own OpenVDB; draping by Blender's cloth; rays.

Axes are the game's: x to the figure's left, y up, z forward; metres; the ground at y = 0.
"""
import math
import os

import numpy as np

try:
    import bpy
    from mathutils import Vector
except ImportError:
    # (cutting, draping and sculpting need no Blender: `people.py` says what runs where)
    bpy = None


def smin(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def step(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def curve(xs, ys):
    """a smooth curve through points (monotone cubic: no overshoot), as a function; ys may have columns"""
    x, y = np.asarray(xs, float), np.asarray(ys, float)
    flat = y.ndim == 1
    if flat:
        y = y[:, None]
    h = np.diff(x)
    d = np.diff(y, axis=0) / h[:, None]
    m = np.zeros_like(y)
    for c in range(y.shape[1]):
        for i in range(1, len(x) - 1):
            if d[i - 1, c] * d[i, c] > 0:
                w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
                m[i, c] = (w1 + w2) / (w1 / d[i - 1, c] + w2 / d[i, c])
        m[0, c], m[-1, c] = d[0, c], d[-1, c]

    def f(q):
        q = np.asarray(q, float)
        i = np.clip(np.searchsorted(x, q, 'right') - 1, 0, len(x) - 2)
        t = np.clip((q - x[i]) / h[i], 0, 1)[..., None]
        a = (1 + 2 * t) * (1 - t) ** 2 * y[i] + t * (1 - t) ** 2 * h[i][..., None] * m[i]
        a = a + t * t * (3 - 2 * t) * y[i + 1] + t * t * (t - 1) * h[i][..., None] * m[i + 1]
        return a[..., 0] if flat else a
    return f


def rot(axis, a):
    c, s = math.cos(a), math.sin(a)
    return np.array({'x': [[1, 0, 0], [0, c, -s], [0, s, c]], 'y': [[c, 0, s], [0, 1, 0], [-s, 0, c]], 'z': [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[axis], float)


class Field:
    """a distance field on a grid: `add` joins a shape softly, `cut` takes one away"""

    def __init__(self, lo, hi, h):
        self.h = h
        self.lo = np.asarray(lo, float)
        self.n = np.ceil((np.asarray(hi, float) - self.lo) / h).astype(int) + 1
        self.d = np.full(self.n, 0.5, np.float32)

    def copy(self):
        f = Field.__new__(Field)
        f.h, f.lo, f.n, f.d = self.h, self.lo, self.n, self.d.copy()
        return f

    def box(self, lo, hi):
        a = np.clip(np.floor((np.asarray(lo, float) - self.lo) / self.h).astype(int), 0, self.n)
        b = np.clip(np.ceil((np.asarray(hi, float) - self.lo) / self.h).astype(int) + 1, 0, self.n)
        s = tuple(slice(int(i), int(j)) for i, j in zip(a, b))
        axes = [self.lo[k] + self.h * np.arange(int(a[k]), int(b[k])) for k in range(3)]
        return s, np.meshgrid(*axes, indexing='ij', sparse=True)

    def whole(self):
        return self.box(self.lo, self.lo + self.h * self.n)[1]

    def add(self, shape, k=0.0, extra=0.0):
        """shape: (function of x, y, z; lower corner; upper corner)"""
        f, lo, hi = shape
        m = k * 3 + extra + 4 * self.h
        s, p = self.box(np.asarray(lo) - m, np.asarray(hi) + m)
        if min(x.stop - x.start for x in s) > 0:
            self.d[s] = smin(self.d[s], f(*p).astype(np.float32), k)
        return self

    def cut(self, shape, k=0.0):
        f, lo, hi = shape
        m = k * 3 + 4 * self.h
        s, p = self.box(np.asarray(lo) - m, np.asarray(hi) + m)
        if min(x.stop - x.start for x in s) > 0:
            self.d[s] = smax(self.d[s], -f(*p).astype(np.float32), k)
        return self

    def at(self, p):
        """the field at points (n × 3), between the grid's points"""
        q = (np.asarray(p, float) - self.lo) / self.h
        i = np.clip(np.floor(q).astype(int), 0, self.n - 2)
        f = np.clip(q - i, 0, 1)
        out = 0
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1):
                    w = (f[..., 0] if a else 1 - f[..., 0]) * (f[..., 1] if b else 1 - f[..., 1]) * (f[..., 2] if c else 1 - f[..., 2])
                    out = out + w * self.d[i[..., 0] + a, i[..., 1] + b, i[..., 2] + c]
        return out

    def mesh(self, iso=0.0):
        """its surface as quads that look outwards: a point in every cell it crosses, in the middle of where it crosses the edges"""
        d, n = self.d - iso, self.d.shape
        into = d < 0
        where = np.zeros([k - 1 for k in n])
        count = np.zeros_like(where)
        at = np.zeros(where.shape + (3,))
        for axis in range(3):
            u, v = [k for k in range(3) if k != axis]
            lo = tuple(slice(0, -1) if k == axis else slice(None) for k in range(3))
            hi = tuple(slice(1, None) if k == axis else slice(None) for k in range(3))
            a, b = d[lo], d[hi]
            e = np.argwhere(into[lo] != into[hi])
            f = a[tuple(e.T)] / (a[tuple(e.T)] - b[tuple(e.T)])
            p = e.astype(float)
            p[:, axis] += f
            for i in (0, 1):
                for k in (0, 1):
                    c = e.copy()
                    c[:, u] -= i
                    c[:, v] -= k
                    ok = ((c >= 0) & (c < np.array(where.shape))).all(1)
                    np.add.at(at, tuple(c[ok].T), p[ok])
                    np.add.at(count, tuple(c[ok].T), 1)
        cells = np.argwhere(count > 0)
        number = np.full(where.shape, -1)
        number[tuple(cells.T)] = np.arange(len(cells))
        v_ = at[tuple(cells.T)] / count[tuple(cells.T)][:, None] * self.h + self.lo
        faces = []
        for axis in range(3):
            u, v = (axis + 1) % 3, (axis + 2) % 3
            lo = tuple(slice(0, -1) if k == axis else slice(None) for k in range(3))
            hi = tuple(slice(1, None) if k == axis else slice(None) for k in range(3))
            e = np.argwhere(into[lo] != into[hi])
            e = e[(e[:, u] > 0) & (e[:, v] > 0) & (e[:, u] < where.shape[u]) & (e[:, v] < where.shape[v])]
            out = into[lo][tuple(e.T)]
            c = []
            for i, k in ((1, 1), (0, 1), (0, 0), (1, 0)):
                q = e.copy()
                q[:, u] -= i
                q[:, v] -= k
                c.append(number[tuple(q.T)])
            c = np.stack(c, -1)
            faces.append(np.where(out[:, None], c, c[:, ::-1]))
        return v_, np.vstack(faces).astype(np.int32)


# ---- shapes: (function, lower corner, upper corner)

def ball(c, r):
    c = np.asarray(c, float)
    return (lambda x, y, z: np.sqrt((x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2) - r), c - r, c + r


def egg(c, r, turn=None):
    """an ellipsoid (half axes r), turned by a matrix"""
    c, r = np.asarray(c, float), np.asarray(r, float)
    m = np.eye(3) if turn is None else np.asarray(turn).T

    def f(x, y, z):
        px, py, pz = x - c[0], y - c[1], z - c[2]
        q = [m[i, 0] * px + m[i, 1] * py + m[i, 2] * pz for i in range(3)]
        k0 = np.sqrt((q[0] / r[0]) ** 2 + (q[1] / r[1]) ** 2 + (q[2] / r[2]) ** 2)
        k1 = np.sqrt((q[0] / r[0] ** 2) ** 2 + (q[1] / r[1] ** 2) ** 2 + (q[2] / r[2] ** 2) ** 2)
        return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
    e = np.full(3, r.max())
    return f, c - e, c + e


def rod(a, b, ra, rb=None):
    """a round bar from a to b, its radius going from ra to rb"""
    a, b, rb = np.asarray(a, float), np.asarray(b, float), ra if rb is None else rb
    ab, L2 = b - a, float(np.sum((b - a) ** 2)) or 1e-12

    def f(x, y, z):
        px, py, pz = x - a[0], y - a[1], z - a[2]
        t = np.clip((px * ab[0] + py * ab[1] + pz * ab[2]) / L2, 0, 1)
        return np.sqrt((px - t * ab[0]) ** 2 + (py - t * ab[1]) ** 2 + (pz - t * ab[2]) ** 2) - (ra + (rb - ra) * t)
    m = max(ra, rb)
    return f, np.minimum(a, b) - m, np.maximum(a, b) + m


def box(c, half, r=0.0, turn=None):
    c, half = np.asarray(c, float), np.asarray(half, float)
    m = np.eye(3) if turn is None else np.asarray(turn).T

    def f(x, y, z):
        px, py, pz = x - c[0], y - c[1], z - c[2]
        q = [np.abs(m[i, 0] * px + m[i, 1] * py + m[i, 2] * pz) - half[i] + r for i in range(3)]
        out = np.sqrt(np.maximum(q[0], 0) ** 2 + np.maximum(q[1], 0) ** 2 + np.maximum(q[2], 0) ** 2)
        return out + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - r
    e = np.full(3, float(np.linalg.norm(half)))
    return f, c - e, c + e


def trunk(ys, rows, n=2.3):
    """A body of level slices: rows of (half width, front, back) at the heights ys; between ellipse and box by `n`."""
    g, lo, hi = curve(ys, rows), min(ys), max(ys)
    m = np.max(np.abs(np.asarray(rows)), axis=0)

    def f(x, y, z):
        q = g(np.clip(y, lo, hi))
        a, zf, zb = q[..., 0], q[..., 1], q[..., 2]
        # (the widest place lies a little behind the middle)
        c = (zf + zb) / 2
        b = np.maximum((zf - zb) / 2, 1e-4)
        u, w = np.abs(x) / np.maximum(a, 1e-4), np.abs(z - c) / b
        rho = np.maximum((u ** n + w ** n) ** (1 / n), 1e-6)
        r = np.sqrt(x ** 2 + (z - c) ** 2)
        d = np.where(rho > 1e-3, r * (1 - 1 / rho), -np.minimum(a, b))
        d = np.maximum(d, -np.minimum(a, b))
        return smax(d, np.maximum(lo - y, y - hi), 0.012)
    return f, (-m[0], lo, -m[2]), (m[0], hi, m[1])


def limb(pts, rows, turn=None, n=2.0):
    """
    A limb along a line of points: rows of (half width across, front, back) at each; across = level and at right angles
    to the way it goes. `turn` (rad per point): how far the cross-section is turned about the limb's axis.
    """
    P = np.asarray(pts, float)
    seg = np.linalg.norm(np.diff(P, axis=0), axis=1)
    s = np.r_[0, np.cumsum(seg)]
    R = curve(s, rows)
    T = curve(s, turn) if turn is not None else None
    fine = np.linspace(0, s[-1], max(8, int(s[-1] / 0.012)))
    C = curve(s, P)(fine)
    D = np.gradient(C, fine, axis=0)
    D /= np.linalg.norm(D, axis=1)[:, None]
    m = float(np.max(np.abs(np.asarray(rows))))

    def f(x, y, z):
        x, y, z = np.broadcast_arrays(x, y, z)
        shape, best, near = x.shape, np.full(x.shape, 1e9), np.zeros(x.shape)
        # (nearest place on the axis: over its short straight pieces)
        for i in range(len(C) - 1):
            a, ab = C[i], C[i + 1] - C[i]
            L2 = float(ab @ ab)
            t = np.clip(((x - a[0]) * ab[0] + (y - a[1]) * ab[1] + (z - a[2]) * ab[2]) / L2, 0, 1)
            d2 = (x - a[0] - t * ab[0]) ** 2 + (y - a[1] - t * ab[1]) ** 2 + (z - a[2] - t * ab[2]) ** 2
            k = d2 < best
            best = np.where(k, d2, best)
            near = np.where(k, fine[i] + t * (fine[i + 1] - fine[i]), near)
        c, d = curve(fine, C)(near), curve(fine, D)(near)
        q = R(near)
        # across: x made square to the axis; ahead: square to both
        ux = np.stack([1 - d[..., 0] * d[..., 0], -d[..., 0] * d[..., 1], -d[..., 0] * d[..., 2]], -1)
        ux /= np.linalg.norm(ux, axis=-1)[..., None]
        uz = np.cross(ux, -d)
        if T is not None:
            a = T(near)[..., None]
            ux, uz = ux * np.cos(a) + uz * np.sin(a), uz * np.cos(a) - ux * np.sin(a)
        p = np.stack([x, y, z], -1) - c
        u, w = np.sum(p * ux, -1), np.sum(p * uz, -1)
        b = np.where(w > 0, q[..., 1], q[..., 2])
        rho = np.maximum((np.abs(u / q[..., 0]) ** n + np.abs(w / b) ** n) ** (1 / n), 1e-6)
        r = np.sqrt(u * u + w * w)
        low = np.minimum(q[..., 0], b)
        out = np.maximum(np.where(rho > 1e-3, r * (1 - 1 / rho), -low), -low)
        along = np.sum(p * d, -1)
        return np.where(np.abs(along) > 1e-4, np.sqrt(np.maximum(out, 0) ** 2 + along ** 2) + np.minimum(out, 0), out).reshape(shape)
    return f, P.min(0) - m, P.max(0) + m


# ---- meshes

class Rays:
    """rays against a mesh (Embree, through trimesh; not in Blender)"""

    def __init__(self, v, q):
        import trimesh
        from trimesh.ray.ray_pyembree import RayMeshIntersector
        self.v = np.asarray(v, float)
        self.t = np.vstack([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]) if q.shape[1] == 4 else np.asarray(q)
        self.r = RayMeshIntersector(trimesh.Trimesh(self.v, self.t, process=False))

    def first(self, o, d):
        """per ray how far it goes (nan: it meets nothing) and the triangle it meets (−1)"""
        t = self.r.intersects_first(o, d)
        out, k = np.full(len(o), np.nan), t >= 0
        a, b, c = (self.v[self.t[t[k], i]] for i in range(3))
        n = np.cross(b - a, c - a)
        w = np.sum(d[k] * n, -1)
        out[k] = np.maximum(np.sum((a - o[k]) * n, -1) / np.where(np.abs(w) < 1e-15, 1e-15, w), 0)
        return out, t

    def normal(self, t):
        a, b, c = self.v[self.t[t]]
        n = np.cross(b - a, c - a)
        return n / max(np.linalg.norm(n), 1e-15)


def normals(v, q):
    """a normal per vertex, by area"""
    a, b, c, d = (v[q[:, i]] for i in range(4)) if q.shape[1] == 4 else (v[q[:, 0]], v[q[:, 1]], v[q[:, 2]], v[q[:, 2]])
    n = np.cross(c - a, d - b) if q.shape[1] == 4 else np.cross(b - a, c - a)
    out = np.zeros_like(v)
    for i in range(q.shape[1]):
        np.add.at(out, q[:, i], n)
    return out / np.maximum(np.linalg.norm(out, axis=1), 1e-12)[:, None]


def smooth(v, q, turns=4, k=0.5):
    """each vertex towards the middle of its neighbours, and back (Taubin: it does not shrink)"""
    n = len(v)
    e = np.vstack([q[:, [i, (i + 1) % q.shape[1]]] for i in range(q.shape[1])])
    e = np.vstack([e, e[:, ::-1]])
    count = np.maximum(np.bincount(e[:, 0], minlength=n), 1)[:, None]
    for t in range(turns):
        for w in (k, -k * 1.04):
            s = np.stack([np.bincount(e[:, 0], weights=v[e[:, 1], c], minlength=n) for c in range(3)], -1)
            v = v + w * (s / count - v)
    return v


def blend(name, v, q, mat=None, shade=True):
    """a Blender object of a mesh in the game's axes"""
    me = bpy.data.meshes.new(name)
    me.from_pydata([(p[0], -p[2], p[1]) for p in v], [], [tuple(int(i) for i in f) for f in q])
    me.update()
    if shade:
        me.shade_smooth()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    if mat is not None:
        me.materials.append(mat)
    return o


def back(o, evaluated=False):
    """(vertices, faces as lists) of a Blender object, in the game's axes"""
    me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh() if evaluated else o.data
    v = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', v)
    v = v.reshape(-1, 3)
    return np.stack([v[:, 0], v[:, 2], -v[:, 1]], -1)


def empty_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.world = bpy.data.worlds.new('w')
    return s


def paint(name, rgb, rough=0.8, **more):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Roughness'].default_value = rough
    for k, x in more.items():
        b.inputs[k].default_value = x
    return m


def srgb(hexa):
    c = [int(hexa.lstrip('#')[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def stage(eye, at, lens=60, size=(900, 1100), samples=24, light=1.0, ground=True, threads=4):
    """an overcast studio: a large soft key from the left, a little fill, grey ground"""
    s = bpy.context.scene
    if os.environ.get('CYCLES'):
        s.render.engine = 'CYCLES'
        s.cycles.samples = samples
        s.cycles.use_denoising = True
    else:
        # (on the graphics card: a picture a second)
        s.render.engine = 'BLENDER_EEVEE'
        s.eevee.taa_render_samples = max(32, samples)
        s.eevee.use_fast_gi = True
    s.render.threads_mode, s.render.threads = 'FIXED', threads
    s.render.resolution_x, s.render.resolution_y = size
    s.view_settings.view_transform = 'AgX'
    if not s.world.use_nodes:
        s.world.use_nodes = True
    bg = s.world.node_tree.nodes.get('Background') or s.world.node_tree.nodes.new('ShaderNodeBackground')
    bg.inputs[0].default_value = (0.62, 0.68, 0.78, 1)
    bg.inputs[1].default_value = 0.55 * light
    if 'key' not in bpy.data.objects:
        k = bpy.data.lights.new('key', 'AREA')
        k.energy, k.size = 260 * light, 2.5
        o = bpy.data.objects.new('key', k)
        o.location = (2.6, -3.4, 3.6)
        o.rotation_euler = (Vector((0, 0, 0.9)) - o.location).to_track_quat('-Z', 'Y').to_euler()
        s.collection.objects.link(o)
        if ground:
            me = bpy.data.meshes.new('ground')
            me.from_pydata([(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [], [(0, 1, 2, 3)])
            g = bpy.data.objects.new('ground', me)
            me.materials.append(paint('ground', (0.3, 0.3, 0.3), 0.9))
            s.collection.objects.link(g)
    cam = bpy.data.objects.get('cam')
    if not cam:
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
        s.collection.objects.link(cam)
    cam.data.lens = lens
    e, a = Vector((eye[0], -eye[2], eye[1])), Vector((at[0], -at[2], at[1]))
    cam.location = e
    cam.rotation_euler = (a - e).to_track_quat('-Z', 'Y').to_euler()
    s.camera = cam
    return s


def shoot(path):
    s = bpy.context.scene
    s.render.image_settings.file_format = 'JPEG' if path.endswith('.jpg') else 'PNG'
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)

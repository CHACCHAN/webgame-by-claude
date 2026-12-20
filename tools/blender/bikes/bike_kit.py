"""
Building blocks for the motorcycles of TOUGE NOCTURNE (nsr250r, ninjah2, hayabusa) and their rider: coordinates,
curves, materials, mesh parts (lofts, tubes, revolves), graphics cut into surfaces, the node tree, the GLB export.

Game frame: metres, +x = the bike's left, +y up (0 = ground), +z forward, origin on the ground midway between the two
tyre contact points. Blender frame: (x, -z, y), so the glTF exporter (+Y up) gives the game frame back.

Node contract (render/BikeModel.ts): root > body (frame, engine, bodywork, swingarm, exhaust, lamps; the rider as its
child node `rider`) > steer (forks, yokes, bars, front mudguard; origin on the steering axis at the head stock, local +Y
= the steering axis) > wheel_f (front axle) > spin_f (tyre, rim, discs; spins about local X); body > wheel_r > spin_r.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree


def B(x, y, z):
    """game → Blender"""
    return Vector((x, -z, y))


def G(v):
    """Blender → game"""
    return v[0], v[2], -v[1]


def srgb(h):
    h = h.lstrip('#')
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


def smoothstep(a, b, x):
    if b == a:
        return 1.0 if x >= a else 0.0
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    return a + (b - a) * t


def V(*a):
    return np.array(a[0] if len(a) == 1 else a, float)


def unit(v):
    v = np.asarray(v, float)
    n = np.linalg.norm(v)
    return v / n if n > 1e-12 else v


# ---------------------------------------------------------------- curves

class Pchip:
    """monotone cubic through (t, v) points; clamped outside"""

    def __init__(self, pts):
        pts = sorted(pts)
        self.t = [p[0] for p in pts]
        self.v = [p[1] for p in pts]
        n = len(pts)
        h = [self.t[i + 1] - self.t[i] for i in range(n - 1)]
        d = [(self.v[i + 1] - self.v[i]) / h[i] for i in range(n - 1)]
        m = [0.0] * n
        if n == 2:
            m = [d[0], d[0]]
        else:
            m[0], m[-1] = d[0], d[-1]
            for i in range(1, n - 1):
                if d[i - 1] * d[i] <= 0:
                    m[i] = 0.0
                else:
                    w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
                    m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
        self.m, self.h = m, h

    def __call__(self, t):
        T, Vv = self.t, self.v
        if t <= T[0]:
            return Vv[0]
        if t >= T[-1]:
            return Vv[-1]
        lo, hi = 0, len(T) - 1
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if T[mid] <= t:
                lo = mid
            else:
                hi = mid
        h = self.h[lo]
        s = (t - T[lo]) / h
        h00 = 2 * s ** 3 - 3 * s ** 2 + 1
        h10 = s ** 3 - 2 * s ** 2 + s
        h01 = -2 * s ** 3 + 3 * s ** 2
        h11 = s ** 3 - s ** 2
        return h00 * Vv[lo] + h10 * h * self.m[lo] + h01 * Vv[hi] + h11 * h * self.m[hi]


def catmull(pts, n, closed=False):
    """n points along a centripetal Catmull-Rom spline through 2D/3D points, evenly spaced by arc length"""
    P = [np.array(p, float) for p in pts]
    if closed:
        P = [P[-1]] + P + [P[0], P[1]]
    else:
        P = [2 * P[0] - P[1]] + P + [2 * P[-1] - P[-2]]
    dense = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        t0 = 0.0
        t1 = t0 + max(np.linalg.norm(p1 - p0), 1e-6) ** 0.5
        t2 = t1 + max(np.linalg.norm(p2 - p1), 1e-6) ** 0.5
        t3 = t2 + max(np.linalg.norm(p3 - p2), 1e-6) ** 0.5
        for k in range(24):
            t = t1 + (t2 - t1) * k / 24
            a1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * p1
            a2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2
            a3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
            b1 = (t2 - t) / (t2 - t0) * a1 + (t - t0) / (t2 - t0) * a2
            b2 = (t3 - t) / (t3 - t1) * a2 + (t - t1) / (t3 - t1) * a3
            dense.append((t2 - t) / (t2 - t1) * b1 + (t - t1) / (t2 - t1) * b2)
    dense.append(P[-2])
    D = np.array(dense)
    seg = np.linalg.norm(np.diff(D, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    want = np.linspace(0, s[-1], n + (0 if not closed else 1))
    out = np.stack([np.interp(want, s, D[:, k]) for k in range(D.shape[1])], axis=1)
    if closed:
        out = out[:-1]
    return [tuple(p) for p in out]


def resample(pts, n, closed=False):
    """n points evenly spaced along a polyline"""
    P = np.array(pts, float)
    if closed:
        P = np.vstack([P, P[:1]])
    seg = np.linalg.norm(np.diff(P, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    want = np.linspace(0, s[-1], n + (1 if closed else 0))
    out = np.stack([np.interp(want, s, P[:, k]) for k in range(P.shape[1])], axis=1)
    return [tuple(p) for p in (out[:-1] if closed else out)]


def round_poly(pts, r, seg=4):
    """a closed 2D polygon with its corners rounded (radius r, or a list of radii)"""
    n = len(pts)
    rs = r if isinstance(r, (list, tuple)) else [r] * n
    out = []
    for i in range(n):
        p0, p1, p2 = np.array(pts[i - 1], float), np.array(pts[i], float), np.array(pts[(i + 1) % n], float)
        a, b = p0 - p1, p2 - p1
        la, lb = np.linalg.norm(a), np.linalg.norm(b)
        if rs[i] <= 0 or la < 1e-9 or lb < 1e-9:
            out.append(tuple(p1))
            continue
        a, b = a / la, b / lb
        ang = math.acos(max(-1.0, min(1.0, float(a @ b))))
        t = min(rs[i] / max(1e-6, math.tan(ang / 2)), la * 0.45, lb * 0.45)
        q0, q2 = p1 + a * t, p1 + b * t
        for k in range(seg + 1):
            s = k / seg
            q = (1 - s) ** 2 * q0 + 2 * s * (1 - s) * p1 + s * s * q2
            out.append(tuple(q))
    return out


def inside(poly, x, y):
    c = False
    n = len(poly)
    j = n - 1
    for i in range(n):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi:
            c = not c
        j = i
    return c


def seg_dist(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    L = dx * dx + dy * dy
    t = 0.0 if L < 1e-12 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / L))
    return math.hypot(px - ax - t * dx, py - ay - t * dy)


def poly_dist(poly, x, y, closed=True):
    n = len(poly)
    rng = range(n) if closed else range(n - 1)
    return min(seg_dist(x, y, *poly[i], *poly[(i + 1) % n]) for i in rng)


def offset_poly(poly, d):
    """a closed 2D polygon offset by d (positive = outwards)"""
    n = len(poly)
    area = sum(poly[i][0] * poly[(i + 1) % n][1] - poly[(i + 1) % n][0] * poly[i][1] for i in range(n))
    sgn = 1.0 if area > 0 else -1.0
    out = []
    for i in range(n):
        p0, p1, p2 = np.array(poly[i - 1], float), np.array(poly[i], float), np.array(poly[(i + 1) % n], float)
        t0, t1 = unit(p1 - p0), unit(p2 - p1)
        n0 = np.array([t0[1], -t0[0]]) * sgn
        n1 = np.array([t1[1], -t1[0]]) * sgn
        m = n0 + n1
        m = n0 if np.linalg.norm(m) < 1e-6 else unit(m)
        c = max(0.35, float(m @ n0))
        out.append(tuple(p1 + m * d / c))
    return out


def ellipse2d(cx, cy, a, b, n, a0=0.0, a1=360.0, rot=0.0):
    out = []
    cr, sr = math.cos(math.radians(rot)), math.sin(math.radians(rot))
    for i in range(n):
        t = math.radians(a0 + (a1 - a0) * i / n)
        x, y = a * math.cos(t), b * math.sin(t)
        out.append((cx + x * cr - y * sr, cy + x * sr + y * cr))
    return out


def frame_along(path):
    """parallel-transport frames (tangent, normal, binormal) along a 3D polyline"""
    P = [np.array(p, float) for p in path]
    n = len(P)
    T = []
    for i in range(n):
        a = P[max(0, i - 1)]
        b = P[min(n - 1, i + 1)]
        T.append(unit(b - a))
    ref = np.array([0, 1.0, 0]) if abs(T[0][1]) < 0.9 else np.array([1.0, 0, 0])
    N = [unit(np.cross(np.cross(T[0], ref), T[0]))]
    for i in range(1, n):
        b = np.cross(T[i - 1], T[i])
        if np.linalg.norm(b) < 1e-9:
            N.append(N[-1])
            continue
        b = unit(b)
        ang = math.acos(max(-1.0, min(1.0, float(T[i - 1] @ T[i]))))
        v = N[-1]
        v = v * math.cos(ang) + np.cross(b, v) * math.sin(ang) + b * (b @ v) * (1 - math.cos(ang))
        N.append(unit(v - T[i] * (v @ T[i])))
    Bn = [np.cross(t, nn) for t, nn in zip(T, N)]
    return P, T, N, Bn


def rot_matrix(axis, ang):
    """3x3 numpy rotation about a unit axis (game frame)"""
    a = unit(axis)
    c, s = math.cos(ang), math.sin(ang)
    x, y, z = a
    return np.array([[c + x * x * (1 - c), x * y * (1 - c) - z * s, x * z * (1 - c) + y * s],
                     [y * x * (1 - c) + z * s, c + y * y * (1 - c), y * z * (1 - c) - x * s],
                     [z * x * (1 - c) - y * s, z * y * (1 - c) + x * s, c + z * z * (1 - c)]])


# ---------------------------------------------------------------- materials & PBR helpers

LIVE_MATERIALS = {'paint', 'accent', 'glass', 'headlight', 'taillight'}


def srgb_f(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))


def new_image(name, arr, colour=True):
    """pack an (h, w, 3) float32 numpy array (row 0 = bottom, 0..1) into a Blender image"""
    h, w = arr.shape[:2]
    rgba = np.ones((h, w, 4), np.float32)
    rgba[..., :3] = np.clip(arr, 0.0, 1.0)
    old = bpy.data.images.get(name)
    if old is not None:
        bpy.data.images.remove(old)
    img = bpy.data.images.new(name, w, h, alpha=False)
    if not colour:
        img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(rgba.ravel())
    img.pack()
    return img


def tile_noise(h, w, cu, cv, seed=1):
    """tileable smooth value noise (h, w) in 0..1"""
    rng = np.random.default_rng(seed)
    g = rng.random((cv, cu), dtype=np.float32)
    u = (np.arange(w) + 0.5) / w * cu
    v = (np.arange(h) + 0.5) / h * cv
    iu, fu = np.floor(u).astype(int) % cu, u % 1.0
    iv, fv = np.floor(v).astype(int) % cv, v % 1.0
    fu = fu * fu * (3 - 2 * fu)
    fv = fv * fv * (3 - 2 * fv)
    a = g[iv][:, iu]
    b = g[iv][:, (iu + 1) % cu]
    c = g[(iv + 1) % cv][:, iu]
    d = g[(iv + 1) % cv][:, (iu + 1) % cu]
    return (a * (1 - fu) + b * fu) * (1 - fv)[:, None] + (c * (1 - fu) + d * fu) * fv[:, None]


def normal_from_height(hm, du, dv, wrap_u=True, wrap_v=True):
    """tangent-space normal map (OpenGL +Y up) from height field in metres"""
    hu = (np.roll(hm, -1, 1) - np.roll(hm, 1, 1)) / (2.0 * du)
    if not wrap_u:
        hu[:, 0] = hu[:, 1]
        hu[:, -1] = hu[:, -2]
    hv = (np.roll(hm, -1, 0) - np.roll(hm, 1, 0)) / (2.0 * dv)
    if not wrap_v:
        hv[0, :] = hv[1, :]
        hv[-1, :] = hv[-2, :]
    n = np.stack([-hu, -hv, np.ones_like(hm, np.float32)], axis=-1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return (n * 0.5 + 0.5).astype(np.float32)


def _wire_vertex_ao(nt, p, base_socket):
    """multiply vertex colour `Col` (baked sky occlusion) into Principled Base Color"""
    col = nt.nodes.new('ShaderNodeVertexColor')
    col.layer_name = 'Col'
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1.0
    if base_socket is not None:
        nt.links.new(base_socket, mix.inputs[6])
    else:
        mix.inputs[6].default_value = tuple(p.inputs['Base Color'].default_value)
    nt.links.new(col.outputs['Color'], mix.inputs[7])
    nt.links.new(mix.outputs[2], p.inputs['Base Color'])


def _gltf_ao_node(nt):
    grp = bpy.data.node_groups.get('glTF Material Output')
    if grp is None:
        grp = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        grp.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    gn = nt.nodes.new('ShaderNodeGroup')
    gn.node_tree = grp
    return gn


class Materials:
    """Principled materials by name (exported as glTF PBR; no transmission, no alpha)"""

    def __init__(self):
        self.mats = {}

    def add(self, name, colour, metallic=0.0, roughness=0.5, emissive=None, strength=0.0, coat=0.0,
            coat_rough=0.06, image=None, orm=None, normal=None, normal_strength=1.0, vertex_ao=None):
        old = bpy.data.materials.get(name)
        if old is not None:
            bpy.data.materials.remove(old)
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        p = nt.nodes.get('Principled BSDF')
        p.inputs['Base Color'].default_value = srgb(colour)
        p.inputs['Metallic'].default_value = metallic
        p.inputs['Roughness'].default_value = roughness
        if coat:
            p.inputs['Coat Weight'].default_value = coat
            p.inputs['Coat Roughness'].default_value = coat_rough
        if emissive:
            p.inputs['Emission Color'].default_value = srgb(emissive)
            p.inputs['Emission Strength'].default_value = strength
        use_ao = (name not in LIVE_MATERIALS and name != 'visor' and not emissive) if vertex_ao is None else vertex_ao
        base_out = None
        if image is not None:
            t = nt.nodes.new('ShaderNodeTexImage')
            t.image = image
            base_out = t.outputs['Color']
        if use_ao:
            _wire_vertex_ao(nt, p, base_out)
        elif base_out is not None:
            nt.links.new(base_out, p.inputs['Base Color'])
        if orm is not None:
            to = nt.nodes.new('ShaderNodeTexImage')
            to.image = orm
            sep = nt.nodes.new('ShaderNodeSeparateColor')
            nt.links.new(to.outputs['Color'], sep.inputs['Color'])
            nt.links.new(sep.outputs['Green'], p.inputs['Roughness'])
            nt.links.new(sep.outputs['Blue'], p.inputs['Metallic'])
            gn = _gltf_ao_node(nt)
            nt.links.new(sep.outputs['Red'], gn.inputs[0])
        if normal is not None:
            tn = nt.nodes.new('ShaderNodeTexImage')
            tn.image = normal
            nm = nt.nodes.new('ShaderNodeNormalMap')
            nm.inputs['Strength'].default_value = normal_strength
            nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
            nt.links.new(nm.outputs['Normal'], p.inputs['Normal'])
        m.diffuse_color = srgb(colour)
        self.mats[name] = m
        return m

    def __getitem__(self, k):
        return self.mats[k]


# ---------------------------------------------------------------- procedural PBR maps for bikes

def pbr_carbon(n=512, seed=11):
    """fine 3K twill carbon fibre weave (base, orm, normal) under a glossy clear coat"""
    v, u = np.mgrid[0:n, 0:n].astype(np.float32) / n
    cells = 64.0
    cu = (u * cells) % 4.0
    cv = (v * cells) % 4.0
    diag = (np.floor(cu) + np.floor(cv)) % 4.0
    warp = (diag < 2.0).astype(np.float32)
    fu = cu % 1.0
    fv = cv % 1.0
    arch_u = np.sin(np.pi * fu)
    arch_v = np.sin(np.pi * fv)
    h = warp * (0.65 * arch_u + 0.25 * np.sin(np.pi * ((cu % 2.0) / 2.0))) + \
        (1.0 - warp) * (0.65 * arch_v + 0.25 * np.sin(np.pi * ((cv % 2.0) / 2.0)))
    h = h * 0.00010
    nrm = normal_from_height(h, 0.08 / n, 0.08 / n)
    tone = 0.048 + 0.036 * warp + 0.018 * (h / 0.00011)
    base = np.stack([tone * 0.98, tone * 1.0, tone * 1.04], axis=-1)
    ao = np.clip(0.84 + 0.16 * (h / 0.00011), 0.72, 1.0)
    rough = np.clip(0.14 + 0.06 * (1.0 - warp), 0.10, 0.24)
    metal = np.full_like(rough, 0.15)
    orm = np.stack([ao, rough, metal], axis=-1)
    return new_image('bike_carbon_base', base), new_image('bike_carbon_orm', orm, False), new_image('bike_carbon_nrm', nrm, False)


def pbr_leather(name='leather', colour='#1a1b1f', perforated=False, n=512, seed=17, matte=False):
    """realistic satin-matte cowhide racing leather (optional micro-perforations or matte stretch Kevlar)"""
    n1 = tile_noise(n, n, 96, 96, seed)
    n2 = tile_noise(n, n, 240, 240, seed + 1)
    n3 = tile_noise(n, n, 14, 14, seed + 2)
    pebble = (0.48 * n1 + 0.36 * n2 + 0.16 * n3)
    hm = pebble * (0.00018 if matte else 0.00015)
    perf = np.zeros((n, n), np.float32)
    if perforated:
        v, u = np.mgrid[0:n, 0:n].astype(np.float32) / n
        sp = 64.0
        fu = (u * sp) % 1.0 - 0.5
        fv = (v * sp + 0.5 * (np.floor(u * sp) % 2.0)) % 1.0 - 0.5
        d = np.hypot(fu, fv)
        perf = np.clip((0.23 - d) / 0.06, 0.0, 1.0)
        hm -= perf * 0.00038
    nrm = normal_from_height(hm, 0.14 / n, 0.14 / n)
    c = np.array(srgb_f(colour), np.float32)
    var = 0.90 + 0.16 * pebble
    base = np.clip(c[None, None, :] * var[..., None] * (1.0 - 0.70 * perf[..., None]), 0.01, 1.0)
    ao = np.clip(0.90 + 0.10 * pebble - 0.48 * perf, 0.32, 1.0)
    base_r = 0.80 if matte else 0.62
    rough = np.clip(base_r + 0.12 * (1.0 - pebble) + 0.20 * perf, 0.48, 0.96)
    metal = np.zeros_like(rough)
    orm = np.stack([ao, rough, metal], axis=-1)
    return new_image(f'{name}_base', base), new_image(f'{name}_orm', orm, False), new_image(f'{name}_nrm', nrm, False)


def pbr_helmet_livery(base_col='#e8e8e5', accent_col='#cc1e24', trim_col='#16181e', w=1024, h=512):
    """high-res smooth equirectangular MotoGP helmet racing graphics (zero polygon stair-stepping).
    UV convention: u = (az + pi) / (2*pi) where u=0.5 is front (+f), u=0/1 is rear (-f);
    v = (el + pi/2) / pi where v=1 is crown top, v=0.5 is equator, v=0 is bottom."""
    V, U = np.mgrid[0:h, 0:w].astype(np.float32)
    U = (U + 0.5) / w
    V = (V + 0.5) / h
    az = (U - 0.5) * 2.0 * math.pi          # -pi..+pi, 0 = front
    el = (V - 0.5) * math.pi                # -pi/2..+pi/2
    aaz = np.abs(az)

    c_base = np.array(srgb_f(base_col), np.float32)
    c_acc = np.array(srgb_f(accent_col), np.float32)
    c_trim = np.array(srgb_f(trim_col), np.float32)
    c_carb = np.array([0.045, 0.048, 0.055], np.float32)

    img = np.empty((h, w, 3), np.float32)
    img[:] = c_base
    rough = np.full((h, w), 0.09, np.float32)
    metal = np.full((h, w), 0.18, np.float32)

    def blend_mask(mask, col, r=None, mt=None):
        m = np.clip(mask, 0.0, 1.0)
        img[:] = img * (1.0 - m[..., None]) + col[None, None, :] * m[..., None]
        if r is not None:
            rough[:] = rough * (1.0 - m) + r * m
        if mt is not None:
            metal[:] = metal * (1.0 - m) + mt * m

    # subtle 3K carbon weave texture for jaw & upper-rear aero zones
    cu = (U * 140.0) % 4.0
    cv = (V * 70.0) % 4.0
    weave = (((np.floor(cu) + np.floor(cv)) % 4.0) < 2.0).astype(np.float32)
    carb_tex = c_carb[None, None, :] * (0.82 + 0.36 * weave[..., None])

    # 1. Dynamic upper temple-to-rear sweeping aero swoosh (smooth Bezier-like curve in (aaz, el))
    t_s = np.clip((aaz - math.radians(52)) / math.radians(128), 0.0, 1.0)
    el_mid = math.radians(25) - math.radians(10) * (t_s ** 1.35) + math.radians(7) * np.sin(math.pi * t_s)
    hw = math.radians(10.5) * (1.0 - 0.42 * (t_s ** 1.6)) * np.clip((aaz - math.radians(50)) / math.radians(18), 0.0, 1.0)
    d1 = np.abs(el - el_mid)
    swoosh = np.clip((hw - d1) / math.radians(1.1), 0.0, 1.0)
    pin1 = np.clip((hw + math.radians(2.2) - d1) / math.radians(0.8), 0.0, 1.0) * (1.0 - swoosh)
    blend_mask(pin1, c_trim, r=0.14, mt=0.20)
    blend_mask(swoosh, c_acc, r=0.11, mt=0.35)

    # 2. Lower jaw-to-nape aerodynamic speed slash
    t_j = np.clip((aaz - math.radians(38)) / math.radians(142), 0.0, 1.0)
    el_jaw = -math.radians(26) + math.radians(14) * (t_j ** 1.2)
    hw_j = math.radians(7.0) * (1.0 - 0.35 * t_j) * np.clip((aaz - math.radians(36)) / math.radians(16), 0.0, 1.0)
    d2 = np.abs(el - el_jaw)
    jaw_band = np.clip((hw_j - d2) / math.radians(1.0), 0.0, 1.0)
    jaw_pin = np.clip((hw_j + math.radians(1.8) - d2) / math.radians(0.8), 0.0, 1.0) * (1.0 - jaw_band)
    blend_mask(jaw_pin, c_trim, r=0.14, mt=0.20)
    blend_mask(jaw_band, c_acc, r=0.11, mt=0.35)

    # 3. Crown central twin racing crest + carbon spine strip running front-to-back over top
    in_crown = np.clip((el - math.radians(40)) / math.radians(4.0), 0.0, 1.0)
    # lateral angular distance from symmetry plane on crown
    lat_c = np.cos(el) * np.sin(aaz)
    c_strip = np.clip((0.18 - lat_c) / 0.014, 0.0, 1.0) * in_crown
    c_side = np.clip((0.26 - lat_c) / 0.012, 0.0, 1.0) * (1.0 - np.clip((0.205 - lat_c) / 0.010, 0.0, 1.0)) * in_crown
    img[:] = img * (1.0 - c_strip[..., None]) + carb_tex * c_strip[..., None]
    rough[:] = rough * (1.0 - c_strip) + 0.14 * c_strip
    blend_mask(c_side, c_acc, r=0.11, mt=0.35)

    # 4. Sleek carbon lower chin/jaw spoiler zone & lower rubber trim band
    chin_m = np.clip((-math.radians(38) - el) / math.radians(2.0), 0.0, 1.0) * np.clip((math.radians(52) - aaz) / math.radians(6.0), 0.0, 1.0)
    img[:] = img * (1.0 - chin_m[..., None]) + carb_tex * chin_m[..., None]
    rough[:] = rough * (1.0 - chin_m) + 0.18 * chin_m
    bot_trim = np.clip((-math.radians(56) - el) / math.radians(1.5), 0.0, 1.0)
    blend_mask(bot_trim, np.array([0.025, 0.026, 0.030], np.float32), r=0.72, mt=0.0)

    # 5. Subtle brow racing accent bar just above the eyeport
    brow = np.clip((math.radians(48) - aaz) / math.radians(4.0), 0.0, 1.0) * \
           np.clip((el - math.radians(26)) / math.radians(1.0), 0.0, 1.0) * \
           np.clip((math.radians(33) - el) / math.radians(1.0), 0.0, 1.0)
    blend_mask(brow, c_acc, r=0.11, mt=0.35)

    ao = np.ones((h, w), np.float32)
    orm = np.stack([ao, rough, metal], axis=-1)
    return new_image('rider_helm_base', img), new_image('rider_helm_orm', orm, False)


def pbr_metal(name, colour, roughness=0.30, metallic=1.0, style='cast', n=512, seed=23):
    """fine satin cast aluminium or ultra-fine brushed stainless/alloy"""
    if style == 'brushed':
        streak = tile_noise(n, n, 32, 320, seed) * 0.65 + tile_noise(n, n, 64, 420, seed + 1) * 0.35
        hm = streak * 0.000022
        var = 0.965 + 0.07 * streak
        rv = roughness + (streak - 0.5) * 0.055
    else:
        grain = tile_noise(n, n, 180, 180, seed) * 0.65 + tile_noise(n, n, 360, 360, seed + 1) * 0.35
        macro = tile_noise(n, n, 24, 24, seed + 2)
        hm = (grain * 0.75 + macro * 0.25) * 0.000045
        var = 0.94 + 0.10 * (grain * 0.5 + macro * 0.5)
        rv = roughness + (0.5 - grain) * 0.08
    nrm = normal_from_height(hm, 0.12 / n, 0.12 / n)
    c = np.array(srgb_f(colour), np.float32)
    base = np.clip(c[None, None, :] * var[..., None], 0.01, 1.0)
    ao = np.clip(0.95 + 0.05 * (hm / max(1e-6, hm.max())), 0.85, 1.0)
    orm = np.stack([ao, np.clip(rv, 0.05, 0.95), np.full_like(rv, metallic)], axis=-1)
    return new_image(f'{name}_base', base), new_image(f'{name}_orm', orm, False), new_image(f'{name}_nrm', nrm, False)


def pbr_radiator(n=512):
    """aluminium radiator fin core: fine horizontal louver fins + vertical coolant tubes"""
    v, u = np.mgrid[0:n, 0:n].astype(np.float32) / n
    tubes = np.clip((np.abs(((u * 14.0) % 1.0) - 0.5) - 0.36) / 0.05, 0.0, 1.0)
    fins = 0.5 + 0.5 * np.sin(v * np.pi * 160.0)
    hm = (tubes * 0.8 + (1.0 - tubes) * fins * 0.45) * 0.0012
    nrm = normal_from_height(hm, 0.18 / n, 0.18 / n)
    val = 0.09 + 0.16 * tubes + 0.09 * (1.0 - tubes) * fins
    base = np.stack([val * 0.96, val * 0.98, val * 1.02], axis=-1)
    ao = np.clip(0.32 + 0.68 * (tubes * 0.9 + (1.0 - tubes) * fins * 0.65), 0.25, 1.0)
    rough = np.clip(0.52 - 0.15 * tubes, 0.25, 0.85)
    metal = np.full_like(rough, 0.85)
    orm = np.stack([ao, rough, metal], axis=-1)
    return new_image('bike_rad_base', base), new_image('bike_rad_orm', orm, False), new_image('bike_rad_nrm', nrm, False)


def pbr_mesh(n=512):
    """dark honeycomb intake grille mesh (base, orm, normal)"""
    v, u = np.mgrid[0:n, 0:n].astype(np.float32) / n
    sx, sy = 22.0, 22.0 * 0.866
    gx = (u * sx) % 1.0 - 0.5
    gy = (v * sy) % 1.0 - 0.5
    gx2 = ((u * sx + 0.5) % 1.0) - 0.5
    gy2 = ((v * sy + 0.5) % 1.0) - 0.5
    d1 = np.maximum(np.abs(gx), np.abs(gx) * 0.5 + np.abs(gy) * 0.866)
    d2 = np.maximum(np.abs(gx2), np.abs(gx2) * 0.5 + np.abs(gy2) * 0.866)
    d = np.minimum(d1, d2)
    wire = np.clip((d - 0.34) / 0.06, 0.0, 1.0)
    hm = wire * 0.0018
    nrm = normal_from_height(hm, 0.08 / n, 0.08 / n)
    val = 0.025 + 0.17 * wire
    base = np.stack([val, val, val * 1.03], axis=-1)
    ao = np.clip(0.18 + 0.82 * wire, 0.18, 1.0)
    rough = np.clip(0.65 - 0.30 * wire, 0.28, 0.85)
    metal = np.clip(0.1 + 0.75 * wire, 0.0, 0.9)
    orm = np.stack([ao, rough, metal], axis=-1)
    return new_image('bike_mesh_base', base), new_image('bike_mesh_orm', orm, False), new_image('bike_mesh_nrm', nrm, False)


def pbr_sport_tyre(w=1024, h=512, seed=31):
    """motorcycle sport tyre PBR set: v=0..0.22 left sidewall, 0.22..0.78 curved tread crown, 0.78..1.0 right sidewall"""
    V, U = np.mgrid[0:h, 0:w].astype(np.float32)
    U = (U + 0.5) / w
    V = (V + 0.5) / h
    in_tread = (V > 0.22) & (V < 0.78)
    t = np.clip((V - 0.22) / 0.56, 0.0, 1.0) - 0.5     # -0.5 left shoulder .. +0.5 right shoulder
    at = np.abs(t)
    hm = np.zeros((h, w), np.float32)
    # swept sport-tyre water grooves (alternating long & short swept slashes off the centre line)
    cut = np.zeros((h, w), np.float32)
    for k, (u_off, t0, t1, slant, gw) in enumerate((
            (0.00, 0.04, 0.42, 0.36, 0.024),
            (0.50, 0.04, 0.42, 0.36, 0.024),
            (0.25, 0.14, 0.44, 0.26, 0.018),
            (0.75, 0.14, 0.44, 0.26, 0.018))):
        sgn = 1.0 if k % 2 == 0 else -1.0
        st = t * sgn
        ph = (U * 6.0 + u_off - st * slant * 3.0) % 1.0
        d = np.minimum(ph, 1.0 - ph)
        in_span = in_tread & (st > t0) & (st < t1)
        taper = np.clip(np.minimum((st - t0) / 0.04, (t1 - st) / 0.04), 0.0, 1.0)
        g = np.clip((gw * taper - d) / 0.006, 0.0, 1.0) * in_span
        cut = np.maximum(cut, g * 0.0045)
    hm -= cut
    # sidewall mould ribs, bead lip & radial serrations
    for v0, wd, hh in ((0.03, 0.008, 0.0006), (0.06, 0.006, 0.0005), (0.18, 0.007, 0.0005), (0.205, 0.005, 0.0004)):
        for vv in (v0, 1.0 - v0):
            hm += np.clip((wd - np.abs(V - vv)) / 0.003, 0.0, 1.0) * hh
    ser = (((U * 180.0) % 1.0) < 0.5) & (((V > 0.14) & (V < 0.175)) | ((V > 0.825) & (V < 0.86)))
    hm += ser.astype(np.float32) * 0.00025
    grain = tile_noise(h, w, 160, 80, seed)
    hm += grain * 0.00012
    nrm = normal_from_height(hm, 0.32 / w, 0.26 / h, wrap_u=True, wrap_v=False)
    # colour: darker clean sidewalls, slightly scrubbed greyer centre tread, dusty groove bottoms
    dust = tile_noise(h, w, 16, 8, seed + 1)
    base = np.empty((h, w, 3), np.float32)
    base[:] = srgb_f('#161618')
    scrub = in_tread.astype(np.float32) * np.clip(1.0 - (at / 0.44) ** 2, 0.0, 1.0) * (1.0 - np.clip(cut / 0.002, 0.0, 1.0))
    base += (scrub * 0.038 + grain * 0.008)[..., None]
    low = np.clip(cut / 0.004, 0.0, 1.0)
    base = base * (1.0 - 0.55 * low[..., None]) + np.array(srgb_f('#2c2722'), np.float32) * (low * 0.22)[..., None]
    rough = np.where(in_tread, 0.84 + 0.08 * scrub, 0.72 + 0.06 * dust).astype(np.float32)
    rough = np.clip(rough + low * 0.12, 0.55, 0.98)
    ao = np.clip(1.0 - 0.65 * low, 0.30, 1.0)
    orm = np.stack([ao, rough, np.zeros_like(rough)], axis=-1)
    return new_image('bike_tyre_base', base), new_image('bike_tyre_orm', orm, False), new_image('bike_tyre_nrm', nrm, False)


def add_common_pbr(m):
    """add shared realistic PBR textures & rider materials to a bike's Materials registry"""
    cb, co, cn = pbr_carbon()
    m.add('carbon', '#18191c', metallic=0.15, roughness=0.18, coat=1.0, coat_rough=0.04, image=cb, orm=co, normal=cn, normal_strength=0.28)
    tb, to, tn = pbr_sport_tyre()
    m.add('tire', '#161618', metallic=0.0, roughness=0.85, image=tb, orm=to, normal=tn, normal_strength=1.0)
    rb, ro, rn = pbr_radiator()
    m.add('radiator', '#232426', metallic=0.85, roughness=0.5, image=rb, orm=ro, normal=rn, normal_strength=0.9)
    mb, mo, mn = pbr_mesh()
    m.add('mesh', '#1a1b1e', metallic=0.5, roughness=0.5, image=mb, orm=mo, normal=mn, normal_strength=0.9)
    sb, so, sn = pbr_leather('seat_leather', '#141416', perforated=False, seed=41)
    m.add('seat', '#141416', roughness=0.62, image=sb, orm=so, normal=sn, normal_strength=0.38)
    gb, go, gn = pbr_leather('grip_rubber', '#121214', perforated=True, seed=43)
    m.add('grip', '#121214', roughness=0.82, image=gb, orm=go, normal=gn, normal_strength=0.55)
    m.add('rider_carbon', '#16171a', metallic=0.15, roughness=0.20, coat=0.9, image=cb, orm=co, normal=cn, normal_strength=0.25)
    m.add('rider_titanium', '#787e88', metallic=0.95, roughness=0.28)
    stb, sto, stn = pbr_leather('r_stretch', '#121317', perforated=False, seed=47, matte=True)
    m.add('rider_stretch', '#121317', roughness=0.84, image=stb, orm=sto, normal=stn, normal_strength=0.45)
    m.add('rider_glove', '#141518', roughness=0.66, image=sb, orm=so, normal=sn, normal_strength=0.38)
    m.add('rider_boot', '#16171b', roughness=0.48, coat=0.25, image=sb, orm=so, normal=sn, normal_strength=0.32)
    m.add('rider_slider', '#26282e', roughness=0.44, coat=0.18)
    m.add('visor', '#070b14', metallic=0.48, roughness=0.025, coat=1.0, coat_rough=0.018, vertex_ao=False)
    m.add('visor_trim', '#0e0f12', roughness=0.72)
    m.add('shock_spring', '#d8a418', metallic=0.25, roughness=0.22, coat=0.8)
    m.add('shock_body', '#b8943a', metallic=1.0, roughness=0.22)
    m.add('brake_line', '#7e8288', metallic=0.9, roughness=0.35)
    m.add('brake_pad', '#1d1c1b', roughness=0.9)
    m.add('fluid', '#d8c474', roughness=0.18, coat=0.6)
    m.add('reflector_red', '#b81016', metallic=0.25, roughness=0.15, coat=0.9)
    m.add('kill_red', '#cc1818', roughness=0.35)


def set_rider_pbr(m, suit='#191b20', trim='#d8d8d4', helmet='#e8e8e5', helmet2='#262a34'):
    """replace rider suit/trim/helmet materials with matte-satin grained/perforated cowhide + UV MotoGP helmet"""
    b1, o1, n1 = pbr_leather('r_suit', suit, perforated=False, seed=51)
    b2, o2, n2 = pbr_leather('r_perf', suit, perforated=True, seed=53)
    b3, o3, n3 = pbr_leather('r_trim', trim, perforated=False, seed=55)
    hb, ho = pbr_helmet_livery(helmet, helmet2, '#14161c')
    m.add('rider_suit', suit, roughness=0.66, image=b1, orm=o1, normal=n1, normal_strength=0.42)
    m.add('rider_perf', suit, roughness=0.70, image=b2, orm=o2, normal=n2, normal_strength=0.58)
    m.add('rider_trim', trim, roughness=0.62, image=b3, orm=o3, normal=n3, normal_strength=0.36)
    m.add('rider_helmet', helmet, metallic=0.20, roughness=0.09, coat=1.0, coat_rough=0.025, image=hb, orm=ho)
    m.add('rider_helmet2', helmet2, metallic=0.35, roughness=0.12, coat=1.0, coat_rough=0.03)


# ---------------------------------------------------------------- mesh parts

class Part:
    """a mesh under construction (bmesh in the Blender frame, faces given in the game frame)"""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new('UVMap')
        self.slots = []

    def slot(self, mat):
        if mat not in self.slots:
            self.slots.append(mat)
        return self.slots.index(mat)

    def tris(self):
        return sum(len(f.verts) - 2 for f in self.bm.faces)

    def face(self, pts, mat, smooth=True):
        vs = [self.bm.verts.new(B(*p)) for p in pts]
        try:
            f = self.bm.faces.new(vs)
        except ValueError:
            return None
        f.material_index = self.slot(mat)
        f.smooth = smooth
        return f

    def grid(self, rows, mat, smooth=True, closed_u=False, closed_v=False, flip=False, mats=None):
        """quads over rows[j][i] (game frame); mats(i, j) → material name per quad"""
        nj, ni = len(rows), len(rows[0])
        vs = [[self.bm.verts.new(B(*p)) for p in row] for row in rows]
        faces = []
        for j in range(nj - (0 if closed_v else 1)):
            j2 = (j + 1) % nj
            for i in range(ni - (0 if closed_u else 1)):
                i2 = (i + 1) % ni
                q = [vs[j][i], vs[j][i2], vs[j2][i2], vs[j2][i]]
                if flip:
                    q.reverse()
                if len(set(q)) < 3:
                    continue
                try:
                    f = self.bm.faces.new(q)
                except ValueError:
                    continue
                f.material_index = self.slot(mats(i, j) if mats else mat)
                f.smooth = smooth
                faces.append(f)
        return faces, vs

    def cap(self, ring_verts, mat, flip=False, smooth=False, centre=None):
        """close a ring of BMVerts with a fan around its centre (or one n-gon)"""
        ring = list(ring_verts)
        if flip:
            ring.reverse()
        out = []
        if centre is None:
            try:
                f = self.bm.faces.new(ring)
                f.material_index = self.slot(mat)
                f.smooth = smooth
                out.append(f)
            except ValueError:
                pass
            return out
        c = self.bm.verts.new(B(*centre))
        for i in range(len(ring)):
            try:
                f = self.bm.faces.new([ring[i], ring[(i + 1) % len(ring)], c])
                f.material_index = self.slot(mat)
                f.smooth = smooth
                out.append(f)
            except ValueError:
                pass
        return out

    def loft(self, rings, mat, closed=True, cap0=False, cap1=False, smooth=True, mats=None, flip=False, cap_centre=True):
        """surface through rings (lists of game points of equal length); closed = each ring is a loop"""
        faces, vs = self.grid(rings, mat, smooth=smooth, closed_u=closed, flip=flip, mats=mats)
        for capk, j in ((cap0, 0), (cap1, len(rings) - 1)):
            if capk:
                ctr = tuple(np.mean(np.array(rings[j]), axis=0)) if cap_centre else None
                faces.extend(self.cap(vs[j], capk if isinstance(capk, str) else mat, flip=(j == 0) != flip, centre=ctr))
        return faces

    def tube(self, path, radius, mat, seg=12, cap0=True, cap1=True, smooth=True, ry=None, twist_ref=None, mats=None):
        """a tube along a 3D path; radius (and optional ry for an elliptical section) as numbers or per-point lists.
        The section's ry axis follows parallel transport from twist_ref (or an up-ish vector)."""
        P, T, N, Bn = frame_along(path)
        if twist_ref is not None:
            ref = np.array(twist_ref, float)
            N = [unit(ref - t * (ref @ t)) if np.linalg.norm(ref - t * (ref @ t)) > 1e-6 else nn for t, nn in zip(T, N)]
            Bn = [np.cross(t, nn) for t, nn in zip(T, N)]
        n = len(P)
        rx = radius if isinstance(radius, (list, tuple, np.ndarray)) else [radius] * n
        rys = (ry if isinstance(ry, (list, tuple, np.ndarray)) else [ry] * n) if ry is not None else rx
        rings = []
        for i in range(n):
            ring = []
            for k in range(seg):
                t = 2 * math.pi * k / seg
                ring.append(tuple(P[i] + Bn[i] * math.cos(t) * rx[i] + N[i] * math.sin(t) * rys[i]))
            rings.append(ring)
        return self.loft(rings, mat, closed=True, cap0=cap0, cap1=cap1, smooth=smooth, mats=mats, flip=True)

    def revolve(self, mat, profile, centre, axis=(1, 0, 0), seg=32, smooth=True, cap0=False, cap1=False, mat_of=None,
                phase=0.0, arc=None):
        """revolve a profile [(r, a)] (radius, position along the axis) about a game-frame axis through centre;
        arc=(a0, a1) in radians for a partial revolve"""
        ax = unit(axis)
        ref = np.array([0, 1.0, 0]) if abs(ax[1]) < 0.9 else np.array([0, 0, 1.0])
        e1 = unit(np.cross(ax, ref))
        e2 = np.cross(ax, e1)
        c = np.array(centre, float)
        full = arc is None
        nseg = seg if full else seg + 1
        rows = []
        for i in range(nseg):
            t = (2 * math.pi * i / seg + phase) if full else arc[0] + (arc[1] - arc[0]) * i / seg
            d = e1 * math.cos(t) + e2 * math.sin(t)
            rows.append([tuple(c + ax * a + d * r) for (r, a) in profile])
        vs = [[self.bm.verts.new(B(*p)) for p in r] for r in rows]
        faces = []
        for i in range(seg if full else seg):
            i2 = (i + 1) % nseg
            for k in range(len(profile) - 1):
                q = [vs[i][k], vs[i][k + 1], vs[i2][k + 1], vs[i2][k]]
                if len(set(q)) < 3:
                    continue
                try:
                    f = self.bm.faces.new(q)
                except ValueError:
                    continue
                f.material_index = self.slot(mat_of(k) if mat_of else mat)
                f.smooth = smooth
                faces.append(f)
        if full:
            for capk, k in ((cap0, 0), (cap1, len(profile) - 1)):
                if capk:
                    ring = [vs[i][k] for i in range(seg)]
                    ctr = tuple(c + ax * profile[k][1])
                    self.cap(ring, capk if isinstance(capk, str) else mat, flip=(k != 0), centre=ctr)
        return faces

    def box(self, mat, x0, x1, y0, y1, z0, z1, bevel=0.0, seg=2, matrix=None, smooth=None):
        """an axis-aligned box (game frame), optionally bevelled, optionally moved by a 4x4 game-frame matrix"""
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        sx, sy, sz = x1 - x0, y1 - y0, z1 - z0
        cx, cy, cz = (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2
        for v in bm.verts:
            v.co = B(v.co.x * sx + cx, v.co.z * sy + cy, -v.co.y * sz + cz)
        if bevel > 0:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, sx / 2.01, sy / 2.01, sz / 2.01), segments=seg,
                            profile=0.5, affect='EDGES', clamp_overlap=True)
        if matrix is not None:
            M = np.array(matrix)
            for v in bm.verts:
                g = M[:3, :3] @ np.array(G(v.co)) + M[:3, 3]
                v.co = B(*g)
        self.merge(bm, mat, smooth=(bevel > 0) if smooth is None else smooth)

    def obox(self, mat, centre, size, axes=None, bevel=0.0, seg=2):
        """an oriented box: centre, size (sx, sy, sz) along axes (3 game vectors; default x, y, z)"""
        A = np.eye(3) if axes is None else np.array([unit(a) for a in axes]).T
        M = np.eye(4)
        M[:3, :3] = A
        M[:3, 3] = centre
        self.box(mat, -size[0] / 2, size[0] / 2, -size[1] / 2, size[1] / 2, -size[2] / 2, size[2] / 2, bevel=bevel, seg=seg,
                 matrix=M)

    def cylinder(self, mat, a, b, r, seg=16, cap=True, r2=None, smooth=True):
        """a cylinder (or cone) from point a to point b"""
        a, b = np.array(a, float), np.array(b, float)
        L = np.linalg.norm(b - a)
        prof = [(0.0, 0.0), (r, 0.0), (r if r2 is None else r2, L), (0.0, L)] if cap else [(r, 0.0), (r if r2 is None else r2, L)]
        faces = self.revolve(mat, prof, a, axis=b - a, seg=seg, smooth=smooth)
        return faces

    def merge(self, bm, mat=None, smooth=False, mat_of=None):
        vmap = {v: self.bm.verts.new(v.co) for v in bm.verts}
        for f in bm.faces:
            try:
                nf = self.bm.faces.new([vmap[v] for v in f.verts])
            except ValueError:
                continue
            nf.material_index = self.slot(mat_of(f) if mat_of else mat)
            nf.smooth = smooth
        bm.free()

    def mirror_x(self, faces=None):
        """duplicate (the given or all) faces mirrored to the other side (x → -x), keeping materials"""
        src = list(self.bm.faces) if faces is None else list(faces)
        vmap = {}
        for f in src:
            vs = []
            for v in f.verts:
                if v not in vmap:
                    vmap[v] = self.bm.verts.new(Vector((-v.co.x, v.co.y, v.co.z)))
                vs.append(vmap[v])
            try:
                nf = self.bm.faces.new(list(reversed(vs)))
                nf.material_index = f.material_index
                nf.smooth = f.smooth
            except ValueError:
                pass

    def transform(self, M, faces=None):
        """apply a 4x4 game-frame matrix (numpy) to all verts (or the verts of faces)"""
        vs = self.bm.verts if faces is None else {v for f in faces for v in f.verts}
        M = np.array(M)
        for v in vs:
            g = np.array(G(v.co))
            g = M[:3, :3] @ g + M[:3, 3]
            v.co = B(*g)

    def build(self, parent, mats, sharp=40.0, weld=True, name=None):
        """the object under `parent`, its mesh data in the parent's local frame"""
        mesh = bpy.data.meshes.new(name or self.name)
        if weld:
            bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=1e-5)
        self.bm.normal_update()
        self.bm.to_mesh(mesh)
        self.bm.free()
        for m in self.slots:
            mesh.materials.append(mats[m])
        obj = bpy.data.objects.new(name or self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        if parent is not None:
            bpy.context.view_layer.update()
            mesh.transform(parent.matrix_world.inverted())
            obj.parent = parent
            obj.matrix_parent_inverse = Matrix.Identity(4)
            obj.matrix_basis = Matrix.Identity(4)
        smooth_by_angle(obj, sharp)
        return obj


def smooth_by_angle(obj, angle_deg):
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    lim = math.radians(angle_deg)
    bm.normal_update()
    for e in bm.edges:
        if len(e.link_faces) != 2:
            e.smooth = False
            continue
        f1, f2 = e.link_faces
        e.smooth = f1.smooth and f2.smooth and f1.normal.angle(f2.normal, 0.0) <= lim
    bm.to_mesh(me)
    bm.free()


# ---------------------------------------------------------------- graphics cut into a surface (projections)

PROJ = {
    'side': (2, 1, 0),     # u = z, v = y, seen along x
    'front': (0, 1, 2),    # u = x, v = y, seen along z
    'top': (0, 2, 1),      # u = x, v = z, seen along y
}


def _uv(co, proj):
    g = G(co)
    a, b, _ = PROJ[proj]
    return g[a], g[b]


def _facing(f, proj, side):
    n = G(f.normal)
    return n[PROJ[proj][2]] * side


def _bbox_uv(f, proj):
    us = [_uv(v.co, proj) for v in f.verts]
    return min(p[0] for p in us), max(p[0] for p in us), min(p[1] for p in us), max(p[1] for p in us)


def cut_outline(bm, poly, proj, side=1, keep=None, margin=0.03, closed=True, min_facing=0.05):
    """cut the edges of a 2D polygon (in a projection plane) into the faces of bm that face the viewer"""
    a, b, w = PROJ[proj]
    n = len(poly)
    lo_u, hi_u = min(p[0] for p in poly) - margin, max(p[0] for p in poly) + margin
    lo_v, hi_v = min(p[1] for p in poly) - margin, max(p[1] for p in poly) + margin
    cand = set()
    for f in bm.faces:
        if _facing(f, proj, side) <= min_facing or (keep is not None and not keep(f)):
            continue
        u0, u1, v0, v1 = _bbox_uv(f, proj)
        if u1 < lo_u or u0 > hi_u or v1 < lo_v or v0 > hi_v:
            continue
        cand.add(f)
    rng = range(n) if closed else range(n - 1)
    for i in rng:
        (u0, v0), (u1, v1) = poly[i], poly[(i + 1) % n]
        du, dv = u1 - u0, v1 - v0
        L = math.hypot(du, dv)
        if L < 1e-6:
            continue
        eu0, eu1 = min(u0, u1) - margin, max(u0, u1) + margin
        ev0, ev1 = min(v0, v1) - margin, max(v0, v1) + margin
        geom = []
        for f in cand:
            if not f.is_valid:
                continue
            fu0, fu1, fv0, fv1 = _bbox_uv(f, proj)
            if fu1 < eu0 or fu0 > eu1 or fv1 < ev0 or fv0 > ev1:
                continue
            geom.append(f)
        if not geom:
            continue
        edges = {e for f in geom for e in f.edges}
        verts = {v for f in geom for v in f.verts}
        co = [0.0, 0.0, 0.0]
        co[a], co[b] = u0, v0
        no = [0.0, 0.0, 0.0]
        no[a], no[b] = -dv / L, du / L
        res = bmesh.ops.bisect_plane(bm, geom=list(verts) + list(edges) + geom, dist=1e-6, plane_co=B(*co),
                                     plane_no=B(*no) - B(0, 0, 0))
        for g in res['geom']:
            if isinstance(g, bmesh.types.BMFace):
                cand.add(g)
    bm.faces.ensure_lookup_table()


def faces_in(bm, poly, proj, side=1, keep=None, min_facing=0.05):
    out = []
    for f in bm.faces:
        if _facing(f, proj, side) <= min_facing:
            continue
        if keep is not None and not keep(f):
            continue
        u, v = _uv(f.calc_center_median(), proj)
        if inside(poly, u, v):
            out.append(f)
    return out


def paint_region(part, poly, proj, mat, side=1, keep=None, min_facing=0.05, cut=True):
    """cut a polygon's outline into a Part and give the faces inside it material `mat`; returns those faces"""
    if cut:
        cut_outline(part.bm, poly, proj, side, keep, min_facing=min_facing)
    fs = faces_in(part.bm, poly, proj, side, keep, min_facing)
    idx = part.slot(mat)
    for f in fs:
        f.material_index = idx
    return fs


def subdivide_to(part, max_edge):
    """split long edges so cut graphics follow the surface"""
    for _ in range(4):
        long_e = [e for e in part.bm.edges if e.calc_length() > max_edge]
        if not long_e:
            break
        bmesh.ops.subdivide_edges(part.bm, edges=long_e, cuts=1, use_grid_fill=True)
    bmesh.ops.triangulate(part.bm, faces=[f for f in part.bm.faces if len(f.verts) > 4])


# ---------------------------------------------------------------- surfaces (ray casts)

def bvh_of_parts(parts):
    bm = bmesh.new()
    for p in parts:
        tmp = p.bm.copy()
        vmap = {v: bm.verts.new(v.co) for v in tmp.verts}
        for f in tmp.faces:
            try:
                bm.faces.new([vmap[v] for v in f.verts])
            except ValueError:
                pass
        tmp.free()
    bm.normal_update()
    t = BVHTree.FromBMesh(bm)
    bm.free()
    return t


class Surface:
    def __init__(self, tree):
        self.tree = tree

    def hit(self, origin, direction, dist=10.0):
        loc, nrm, _, _ = self.tree.ray_cast(B(*origin), (B(*direction) - B(0, 0, 0)).normalized(), dist)
        if loc is None:
            return None
        return np.array(G(loc)), np.array(G(nrm))

    def on(self, origin, direction, lift=0.0):
        h = self.hit(origin, direction)
        if h is None:
            return None
        p, n = h
        if n @ np.array(direction, float) > 0:
            n = -n
        return tuple(p + n * lift)


def decal(part, surf, poly, plane, mat, lift=0.0015, n=None, direction=None):
    """a flat 2D polygon (in a projection plane: 'side' → (z, y) seen from -x/+x by direction) laid onto a surface by
    ray casts; triangulated by ear clipping of the resampled outline plus interior grid points (Delaunay via bmesh)"""
    import bmesh as _bm
    from mathutils.geometry import delaunay_2d_cdt
    pts = list(poly)
    if n:
        pts = resample(pts, n, closed=True)
    us = [p[0] for p in pts]
    vs = [p[1] for p in pts]
    step = max(0.004, min(max(us) - min(us), max(vs) - min(vs)) / 6)
    inner = []
    u = min(us) + step / 2
    while u < max(us):
        v = min(vs) + step / 2
        while v < max(vs):
            if inside(pts, u, v) and poly_dist(pts, u, v) > step * 0.4:
                inner.append((u, v))
            v += step
        u += step
    from mathutils import Vector as _V
    allp = [_V(p) for p in pts] + [_V(p) for p in inner]
    edges = [(i, (i + 1) % len(pts)) for i in range(len(pts))]
    res = delaunay_2d_cdt(allp, edges, [], 2, 1e-7)
    verts2, faces2 = res[0], res[2]
    a, b, w = PROJ[plane]
    d = np.zeros(3)
    d[w] = 1.0
    dirv = np.array(direction, float) if direction is not None else d
    o3 = []
    for p in verts2:
        g = np.zeros(3)
        g[a], g[b] = p[0], p[1]
        g[w] = -dirv[w] * 2.0
        o3.append(surf.on(tuple(g), tuple(dirv), lift))
    for f in faces2:
        q = [o3[i] for i in f]
        if any(x is None for x in q):
            continue
        cen = np.mean(np.array(q), axis=0)
        # wind the face towards the viewer (against the ray)
        nrm = np.cross(np.array(q[1]) - q[0], np.array(q[2]) - q[0])
        if nrm @ dirv > 0:
            q = q[::-1]
        part.face(q, mat, smooth=True)


# ---------------------------------------------------------------- nodes, scene, export

def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def node(name, parent=None, origin=(0, 0, 0), y_axis=None):
    """an empty at a game-frame origin; y_axis: the node's local +Y (game) → Blender local Z (glTF converts back)"""
    e = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(e)
    M = Matrix.Identity(4)
    if y_axis is not None:
        yb = (B(*y_axis) - B(0, 0, 0)).normalized()            # Blender local Z
        xb = Vector((1, 0, 0))                                  # game x stays x
        xb = (xb - yb * xb.dot(yb)).normalized()
        zb = yb
        yb2 = zb.cross(xb)
        M = Matrix((xb, yb2, zb)).transposed().to_4x4()
    M.translation = B(*origin)
    if parent is not None:
        bpy.context.view_layer.update()
        e.parent = parent
        e.matrix_parent_inverse = Matrix.Identity(4)
        e.matrix_basis = parent.matrix_world.inverted() @ M
    else:
        e.matrix_basis = M
    bpy.context.view_layer.update()
    return e


def export_glb(path, root):
    bpy.ops.object.select_all(action='DESELECT')
    root.select_set(True)
    for c in root.children_recursive:
        c.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
                              export_materials='EXPORT', export_extras=False, export_cameras=False, export_lights=False,
                              export_image_format='AUTO')


def tris_of(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def report(root):
    """triangles per object and in all, materials used"""
    tot = 0
    used = set()
    rows = []
    for o in root.children_recursive:
        if o.type == 'MESH':
            t = tris_of(o)
            tot += t
            rows.append((o.name, o.parent.name if o.parent else '', t))
            used.update(m.name for m in o.data.materials)
    for n, p, t in sorted(rows, key=lambda r: -r[2]):
        print(f'TRIS {n:24s} {p:10s} {t}')
    print('TRIS total', tot)
    print('MATERIALS', len(used), sorted(used))
    return tot, sorted(used)


def lamp_report(root):
    out = {}
    for o in root.children_recursive:
        if o.type != 'MESH':
            continue
        names = [ms.name for ms in o.data.materials]
        for p in o.data.polygons:
            n = names[p.material_index] if p.material_index < len(names) else ''
            if n in ('headlight', 'taillight', 'indicator'):
                for vi in p.vertices:
                    g = G(o.matrix_world @ o.data.vertices[vi].co)
                    out.setdefault(n, []).append(g)
    res = {}
    for k, pts in out.items():
        lo = [min(p[i] for p in pts) for i in range(3)]
        hi = [max(p[i] for p in pts) for i in range(3)]
        res[k] = ([round((a + b) / 2, 3) for a, b in zip(lo, hi)], [round(b - a, 3) for a, b in zip(lo, hi)])
        print('LAMP', k, 'centre', res[k][0], 'size', res[k][1])
    return res


# ---------------------------------------------------------------- auto-UV, live/AO split & sky-occlusion bake

def auto_uv_box(obj, scale=5.0):
    """assign box-projected UVs (metres × scale) to any face whose UVs are all still (0, 0)"""
    me = obj.data
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    uv = me.uv_layers.active.data
    M = obj.matrix_world
    R = M.to_3x3()
    for poly in me.polygons:
        has_uv = False
        for li in poly.loop_indices:
            u, v = uv[li].uv
            if abs(u) > 1e-6 or abs(v) > 1e-6:
                has_uv = True
                break
        if has_uv:
            continue
        n = (R @ poly.normal).normalized()
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            co = M @ me.vertices[me.loops[li].vertex_index].co
            if ax >= ay and ax >= az:
                uv[li].uv = (co.y * scale, co.z * scale)
            elif ay >= ax and ay >= az:
                uv[li].uv = (co.x * scale, co.z * scale)
            else:
                uv[li].uv = (co.x * scale, co.y * scale)


def _hemisphere(n):
    out = []
    g = (1 + 5 ** 0.5) / 2
    for i in range(n):
        r = math.sqrt((i + 0.5) / n)
        a = 2 * math.pi * i / g
        out.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(max(0.0, 1 - r * r)))))
    return out


def _occluders(objects, skip=('glass', 'visor'), ground=None):
    verts, polys = [], []
    for o in objects:
        me = o.data
        names = [m.name if m else '' for m in me.materials]
        M = o.matrix_world
        base = len(verts)
        verts.extend(M @ v.co for v in me.vertices)
        for p in me.polygons:
            if p.material_index < len(names) and names[p.material_index] in skip:
                continue
            polys.append([base + i for i in p.vertices])
    if ground is not None:
        base = len(verts)
        verts.extend(Vector(c) for c in ((-12, -12, ground), (12, -12, ground), (12, 12, ground), (-12, 12, ground)))
        polys.append([base, base + 1, base + 2, base + 3])
    return BVHTree.FromPolygons(verts, polys, all_triangles=False)


def _ancestors(o):
    out = []
    p = o.parent
    while p is not None:
        out.append(p)
        p = p.parent
    return out


def _wheel_root(o):
    for a in [o] + _ancestors(o):
        if a.name in ('wheel_f', 'wheel_r', 'spin_f', 'spin_r'):
            return a.parent if a.name.startswith('spin_') and a.parent else a
    return None


def _uses_vertex_ao(mat):
    if mat is None or not mat.use_nodes:
        return False
    return any(n.type == 'VERTEX_COLOR' for n in mat.node_tree.nodes)


def _prune_materials(me):
    """drop unused material slots while preserving every polygon's material assignment
    (NOTE: me.materials.clear() resets polygon material_index to 0 in Blender, so remap AFTER clear!)"""
    used = {p.material_index for p in me.polygons}
    if len(used) < len(me.materials):
        remap, kept = {}, []
        for idx, mat in enumerate(me.materials):
            if idx in used:
                remap[idx] = len(kept)
                kept.append(mat)
        new_idx = [remap[p.material_index] for p in me.polygons]
        me.materials.clear()
        for mat in kept:
            me.materials.append(mat)
        me.polygons.foreach_set('material_index', new_idx)


def _split_live_materials(root):
    """ensure no mesh mixes non-AO materials (LIVE_MATERIALS, visor, emissives) with AO-baked materials,
    so non-AO primitives never receive an unused COLOR_0 vertex attribute and AO meshes get clean AO"""
    bpy.context.view_layer.update()
    for o in [x for x in root.children_recursive if x.type == 'MESH']:
        me = o.data
        mats = list(me.materials)
        is_no_ao = [not _uses_vertex_ao(m) for m in mats]
        has_no_ao = any(is_no_ao)
        has_ao = any(not flag for flag in is_no_ao)
        if not (has_no_ao and has_ao):
            _prune_materials(me)
            continue
        no_ao_bm = bmesh.new()
        ao_bm = bmesh.new()
        src = bmesh.new()
        src.from_mesh(me)
        suv = src.loops.layers.uv.active
        for dst, want_no_ao in ((no_ao_bm, True), (ao_bm, False)):
            duv = dst.loops.layers.uv.new('UVMap')
            vmap = {}
            for f in src.faces:
                flag = is_no_ao[f.material_index] if f.material_index < len(is_no_ao) else True
                if flag != want_no_ao:
                    continue
                vs = []
                for v in f.verts:
                    if v not in vmap:
                        vmap[v] = dst.verts.new(v.co)
                    vs.append(vmap[v])
                try:
                    nf = dst.faces.new(vs)
                except ValueError:
                    continue
                nf.material_index = f.material_index
                nf.smooth = f.smooth
                if suv is not None:
                    for l0, l1 in zip(f.loops, nf.loops):
                        l1[duv].uv = l0[suv].uv
            for e in src.edges:
                if not e.smooth and e.verts[0] in vmap and e.verts[1] in vmap:
                    ne = dst.edges.get((vmap[e.verts[0]], vmap[e.verts[1]]))
                    if ne is not None:
                        ne.smooth = False
        src.free()
        if len(ao_bm.faces) == 0 or len(no_ao_bm.faces) == 0:
            no_ao_bm.free()
            ao_bm.free()
            _prune_materials(me)
            continue
        # keep primary faces on `o`; for `rider`, keep AO suit on `rider` and parent visor under `rider`
        if o.name == 'rider':
            ao_bm.to_mesh(me)
            ao_bm.free()
            me.update()
            me2 = bpy.data.meshes.new(o.name + '_visor')
            no_ao_bm.to_mesh(me2)
            no_ao_bm.free()
            for mat in mats:
                me2.materials.append(mat)
            o2 = bpy.data.objects.new(o.name + '_visor', me2)
            bpy.context.scene.collection.objects.link(o2)
            o2.parent = o
        else:
            no_ao_bm.to_mesh(me)
            no_ao_bm.free()
            me.update()
            me2 = bpy.data.meshes.new(o.name + '_det')
            ao_bm.to_mesh(me2)
            ao_bm.free()
            for mat in mats:
                me2.materials.append(mat)
            o2 = bpy.data.objects.new(o.name + '_det', me2)
            bpy.context.scene.collection.objects.link(o2)
            o2.parent = o.parent
            o2.matrix_parent_inverse = o.matrix_parent_inverse.copy()
            o2.matrix_basis = o.matrix_basis.copy()
        _prune_materials(me)
        _prune_materials(me2)
    bpy.context.view_layer.update()


def finalize_bike(root, rays=20, reach=0.45, floor=0.28, power=0.82):
    """split non-AO vs AO meshes, assign clean box UVs where missing, and bake ray-traced sky-occlusion AO
    into vertex colour `Col` on every mesh whose materials read `Col`"""
    _split_live_materials(root)
    meshes = [o for o in root.children_recursive if o.type == 'MESH']
    for o in meshes:
        auto_uv_box(o, scale=5.0)
    # exclude thin inner fairing backings from occluders so outer panels never self-occlude dark
    occ_meshes = [o for o in meshes if not o.name.endswith('_inner')]
    everything = _occluders(occ_meshes, ground=0.0)
    wheels_bvh = {}
    dirs = _hemisphere(rays)
    for o in meshes:
        mats_o = [m for m in o.data.materials if m is not None]
        if not mats_o or not all(_uses_vertex_ao(m) for m in mats_o):
            continue
        wr = _wheel_root(o)
        if wr is not None:
            far, low = 0.28, 0.30
            if wr.name not in wheels_bvh:
                wheels_bvh[wr.name] = _occluders([m for m in meshes if m is wr or wr in _ancestors(m)])
            bvh = wheels_bvh[wr.name]
        else:
            far, low = reach, floor
            bvh = everything
        me = o.data
        M = o.matrix_world
        R = M.to_3x3()
        cols = np.ones((len(me.loops), 4), np.float32)
        cache = {}
        normals = me.corner_normals
        for li, loop in enumerate(me.loops):
            nrm = normals[li].vector
            key = (loop.vertex_index, round(nrm.x, 2), round(nrm.y, 2), round(nrm.z, 2))
            c = cache.get(key)
            if c is None:
                n = (R @ nrm).normalized()
                c = 0.0
                for side in (1.0, -1.0):
                    m_ = n * side
                    p = M @ me.vertices[loop.vertex_index].co + m_ * 0.005
                    t = m_.orthogonal().normalized()
                    b = m_.cross(t)
                    hit = 0.0
                    for d in dirs:
                        w_ = t * d.x + b * d.y + m_ * d.z
                        loc, _, _, dist = bvh.ray_cast(p, w_, far)
                        if loc is not None:
                            hit += 1.0 - 0.6 * dist / far
                    c = max(c, max(0.0, 1.0 - hit / rays))
                    if c > 0.15:
                        break
                c = cache[key] = low + (1.0 - low) * (c ** power)
            cols[li, :3] = c
        attr = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        attr.data.foreach_set('color', cols.ravel())
        me.color_attributes.active_color = attr
        me.color_attributes.render_color_index = me.color_attributes.find('Col')
        me.update()

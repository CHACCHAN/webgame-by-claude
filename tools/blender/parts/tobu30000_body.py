"""Tobu stainless section, materials and the shared train drawing helpers.
See fitdata/tobu-early-face for the new sections cut through the face.
The shoulder curve below is the datum used by the measured roof (fitdata/tobu).
"""
import json
import math
import os

import bpy
import numpy as np
from mathutils import Vector

import body_n1000 as BD

UVPart = BD.UVPart

P = 'tb_'
HW = 1.385
EAVE = 3.34
SHOULDER = .30
ROOF = 3.68
GUTTER = .012
SIDE_GLASS = (.10, .115, .125)
SIGNS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'textures', 'tobu30000')


# ---------------------------------------------------------------- the section


def _roof_geometry():
    r = SHOULDER
    a = HW - r
    b = EAVE - ROOF
    rr = (r * r - a * a - b * b) / (2 * b + 2 * r)
    theta = math.atan2(EAVE - (ROOF - rr), a)
    return rr, theta


def half_profile(amp=1.):
    """From the drip rail to the roof centre, (x, y, nx, ny)."""
    pts = [(HW, EAVE, 1., 0.)]
    # drip rail at the eave (stainless, a small overhang)
    g = GUTTER * amp
    for dx, dy in ((g, 0.004), (g, 0.022), (0.3 * g, 0.028)):
        pts.append((HW + dx, EAVE + dy, 1.0, 0.0))
    r = SHOULDER
    rr, theta = _roof_geometry()
    ns = 8
    y0 = EAVE + 0.028
    for k in range(1, ns + 1):
        t = theta * k / ns
        y = EAVE + r * math.sin(t)
        if y <= y0 + 0.005:
            y = y0 + 0.005 + 0.001 * k
        pts.append((HW - r + r * math.cos(t), y, math.cos(t), math.sin(t)))
    nr = 9
    for k in range(1, nr + 1):
        a = theta + (math.pi / 2 - theta) * k / nr
        x = rr * math.cos(a)
        pts.append((0.0 if k == nr else x, ROOF - rr + rr * math.sin(a), math.cos(a), math.sin(a)))
    return pts


class Canvas(BD.Canvas):
    """body_n1000.Canvas with a metallic channel (blue of the _mr image)"""

    def __init__(self, uv_box, w, h, metal=1.0):
        super().__init__(uv_box, w, h)
        self.metal = np.full((h, w), metal, np.float32)

    def paint(self, alpha, colour, rough=None, metal=None):
        super().paint(alpha, colour, rough)
        if metal is not None:
            self.metal = self.metal * (1 - alpha) + metal * alpha

    def image(self, name, path):
        img, mr = super().image(name, path)
        arr = np.array(mr.pixels[:], np.float32).reshape(self.h, self.w, 4)
        arr[..., 2] = np.clip(self.metal, 0, 1)
        mr.pixels.foreach_set(arr.ravel())
        mr.save()
        return img, mr


def _rr(U, V, z0, z1, y0, y1, r):
    return BD._sd_round_rect(U, V, (z0 + z1) / 2, (y0 + y1) / 2, z1 - z0, y1 - y0, r)


def _window_glass(cv, sd, U, V, base=SIDE_GLASS):
    """glass with the saloon behind it: a faint band of the far side's windows, darker below"""
    g = np.array(base, np.float32)
    far = ((V > 2.05) & (V < 2.80)).astype(np.float32)[..., None] * 0.06
    low = np.clip((2.15 - V) / 0.25, 0, 1)[..., None] * -0.03
    col = np.clip(g + far + low, 0, 0.27)
    a = cv.cover(sd)
    cv.paint(a, (0, 0, 0), 0.05, 0.0)
    cv.rgb = cv.rgb + col * a[..., None]


def _cab_interior(V):
    top = np.array((0.05, 0.053, 0.058), np.float32)
    wall = np.array((0.30, 0.31, 0.33), np.float32)
    desk = np.array((0.07, 0.072, 0.078), np.float32)

    def ss(e0, e1):
        t = np.clip((V - e0) / (e1 - e0), 0, 1)
        return (t * t * (3 - 2 * t))[..., None]
    a = ss(2.25, 2.38)
    b = ss(3.05, 3.15)
    lift = (1.0 - 0.3 * np.clip((V - 2.4) / 0.6, 0, 1))[..., None]
    return (desk * (1 - a) + wall * lift * a) * (1 - b) + top * b


def _load(name):
    path = os.path.join(SIGNS, name)
    return bpy.data.images.load(path) if os.path.exists(path) else None


def _emissive(m, name, img):
    mat = BD.textured_material(name, img, img)
    nt = mat.node_tree
    p = nt.nodes.get('Principled BSDF')
    tex = [n for n in nt.nodes if n.type == 'TEX_IMAGE'][0]
    nt.links.new(tex.outputs['Color'], p.inputs['Emission Color'])
    p.inputs['Emission Strength'].default_value = 1.0
    for n in [n for n in nt.nodes if n.type == 'SEPARATE_COLOR']:
        nt.nodes.remove(n)
    p.inputs['Roughness'].default_value = 0.2
    p.inputs['Metallic'].default_value = 0.0
    m.mats[name] = mat
    return mat


def add_materials(m, tex_dir, shape):
    from tobu35_paint import maps

    variant = shape.variant
    os.makedirs(tex_dir, exist_ok=True)
    m.add('tb_steel', '#cccccf', metallic=1.0, roughness=0.32)
    m.add('tb_jamb', '#c4c4c7', metallic=1.0, roughness=0.28)
    m.add('tb_roof', '#8e8f8c', metallic=0.55, roughness=0.62)
    m.add('tb_under', '#2b2a28', roughness=0.85)
    m.add('tb_sill', '#b4b6b8', metallic=0.9, roughness=0.4)
    m.add('tb_chrome', '#dcdee0', metallic=1.0, roughness=0.14)
    m.add('tb_black', '#0e0e10', roughness=0.5)
    m.add('tb_rubber', '#1a1a1c', roughness=0.8)
    m.add('tb_plate', '#a9aba9', metallic=0.2, roughness=0.6)
    m.add('tb_bellows', '#2c2c2e', roughness=0.8)
    m.add('tb_head', '#d9dbdc', metallic=0.6, roughness=0.15)
    m.add('tb_tail', '#5a0a0e', roughness=0.25)
    m.add('tb_sidelamp', '#8f1f1b', roughness=0.25)
    m.add('tb_letter', '#1a1a1c', roughness=0.4)
    # body_n1000.bellows paints with kb_ names: give them our colours under those names in this train's set
    m.mats['kb_frame'] = m.add('tb_frame', '#3a3a3c', metallic=0.3, roughness=0.5)
    m.mats['kb_bellows'] = m.mats['tb_bellows']
    maps(m, shape, tex_dir)
    boxes = {}
    suffix = '' if variant == 'tojo' else '_' + variant
    pieces = [(k, _load(k + suffix + '.png')) for k in ('led_type', 'led_dest', 'led_side')]
    if all(img is not None for _, img in pieces):
        img, b = BD._atlas('tb_led', pieces, os.path.join(tex_dir, 'led.png'))
        _emissive(m, 'tb_led', img)
        boxes.update(b)
    path = os.path.join(SIGNS, 'numbers.json')
    if os.path.exists(path):
        with open(path) as f:
            boxes['_numbers'] = json.load(f)
    return boxes


def _rr_outline(x0, x1, y0, y1, r, seg=5):
    pts = []
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    w, h = x1 - x0, y1 - y0
    for qx, qy, a in ((1, 1, 0.0), (-1, 1, 90.0), (-1, -1, 180.0), (1, -1, 270.0)):
        ox, oy = cx + qx * (w / 2 - r), cy + qy * (h / 2 - r)
        for k in range(seg + 1):
            t = math.radians(a + 90.0 * k / seg)
            pts.append((ox + r * math.cos(t), oy + r * math.sin(t)))
    return pts


def number_tris(boxes, number):
    """triangles [(x, y) * 3] of a car number's outlines (numbers.json: cap height 0.130 m), even-odd filled"""
    from mathutils import geometry
    data = boxes.get('_numbers', {}).get(number)
    if not data:
        return [], (0.0, 0.0)
    polys = [[tuple(p) for p in c] for c in data['contours']]

    def inside(pt, poly):
        x, y = pt
        hit = False
        for (xa, ya), (xb, yb) in zip(poly, poly[1:] + poly[:1]):
            if (ya > y) != (yb > y) and x < xa + (y - ya) * (xb - xa) / (yb - ya):
                hit = not hit
        return hit

    def area(poly):
        return abs(sum(xa * yb - xb * ya for (xa, ya), (xb, yb) in zip(poly, poly[1:] + poly[:1]))) / 2
    depth = [sum(inside(c[0], o) for j, o in enumerate(polys) if j != i) for i, c in enumerate(polys)]
    outlines = [i for i, d in enumerate(depth) if d % 2 == 0]
    tris = []
    for i in outlines:
        holes = [j for j, d in enumerate(depth) if d % 2 == 1 and inside(polys[j][0], polys[i])
                 and min((area(polys[k]) for k in outlines if inside(polys[j][0], polys[k])), default=0) == area(polys[i])]
        group = [polys[i]] + [polys[j] for j in holes]
        vecs = [[Vector((x, y, 0.0)) for x, y in c] for c in group]
        flat = [v for c in vecs for v in c]
        for tri in geometry.tessellate_polygon(vecs):
            tris.append([(flat[k].x, flat[k].y) for k in tri])
    return tris, tuple(data['size'])

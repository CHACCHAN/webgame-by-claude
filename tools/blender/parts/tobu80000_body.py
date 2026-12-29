"""Tobu 80000. Form of the faceted 81501/85501 cab, see fitdata/tobu-face."""
import math
import os
import sys

import train_kit as K
import body_n1000 as BD
import tobu50000_body as T50
import tobu89_paint as paint
import tobu89_side as side
import tobu89_cab as cab

UVPart = BD.UVPart
P = 't8_'
ART = True
ROOF = 3.620
CAB_JOIN = 9.20
SIGNS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'textures', 'tobu80000')


def half_profile(amp=1.):
    return T50.Body80000And90000.half_profile(amp)


def height(x, y, z):
    # 83505 end view: keep the height correction under the roof ribs.
    drop = (T50.SECTION_CROWN-ROOF)*(x/1.215)**2
    return T50.skin_height(y, ROOF)-drop*K.smoothstep(3.42, T50.SECTION_CROWN, y)


def roof_half():
    return [(x, height(x, y, 0.)) for x, y, nx, ny in half_profile()]


def fold(x):
    # b04: diagonal in the light silver sheet, below the painted chevron.
    return 1.12+.272*max(0., (abs(x)-.65)/.438)


def front(x, y):
    # Long central flat, canted lamp boxes and return across the cheeks.
    y0 = max(0., y-1.43)
    centre = 10.155 - .046*y0 - .009*y0*y0
    u = abs(x)
    shoulder = (u-.535+math.hypot(u-.535, .047))*.5
    return centre - .021*x*x - .325*shoulder - .102*max(0., fold(x)-y)


def edge(y):
    return 1.088 + .099*(y-1.656)


def add_materials(m, tex_dir):
    os.makedirs(tex_dir, exist_ok=True)
    m.add('t8_alum', '#adb3b8', metallic=0.86, roughness=0.28)
    m.add('t8_jamb', '#9ea4aa', metallic=0.84, roughness=0.30)
    m.add('t8_roof', '#8c9096', metallic=0.45, roughness=0.58)
    m.add('t8_under', '#222428', roughness=0.85)
    m.add('t8_sill', '#a8aeb4', metallic=0.9, roughness=0.36)
    m.add('t8_chrome', '#dcdfe2', metallic=1.0, roughness=0.14)
    m.add('t8_black', '#0b0c0f', roughness=0.42)
    m.add('t8_rubber', '#18191c', roughness=0.78)
    m.add('t8_plate', '#a4a8ac', metallic=0.25, roughness=0.58)
    m.add('t8_bellows', '#2c2c2e', roughness=0.80)
    m.add('t8_skirt', '#b2b8be', metallic=0.30, roughness=0.44)
    m.add('t8_head', '#f2f7ff', metallic=0.35, roughness=0.10)
    m.add('t8_tail', '#68080c', roughness=0.18)
    m.add('t8_sidelamp', '#8f1f1b', roughness=0.25)
    m.add('t8_letter', '#f2f6ff', roughness=0.32)
    m.mats['kb_frame'] = m.add('t8_frame', '#3a3a3c', metallic=0.3, roughness=0.5)
    m.mats['kb_bellows'] = m.mats['t8_bellows']
    glass = m.add(P+'cab_glass', '#173337', roughness=.084)
    glass.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = .48
    glass.surface_render_method = 'BLENDED'
    glass.use_backface_culling = True
    return paint.paint(m, sys.modules[__name__], tex_dir)


def build(part, kind):
    side.build(part, sys.modules[__name__], kind)


def cab_fittings(part, boxes, number):
    cab.Cab(part, sys.modules[__name__]).build(boxes, number)


def side_fittings(part, boxes, kind, number):
    side.fittings(part, sys.modules[__name__], boxes, kind, number)

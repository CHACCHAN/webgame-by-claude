"""Tobu 90000. Form of the reverse-rake 91003/90003 cab, see fitdata/tobu-face."""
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
P = 't9_'
ART = False
ROOF = 3.635
CAB_ROOF = 3.6542
CAB_JOIN = 9.16
SIGNS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'textures', 'tobu90000')


def half_profile(amp=1.):
    return T50.Body80000And90000.half_profile(amp)


def height(x, y, z):
    rise = (CAB_ROOF-ROOF)*K.smoothstep(CAB_JOIN, CAB_JOIN+.30, z)
    h = T50.skin_height(y, ROOF+rise)
    return h-.055*(x/1.215)**2*K.smoothstep(3.42, ROOF, h)


def roof_half():
    return [(x, height(x, y, 0.)) for x, y, nx, ny in half_profile()]


def front(x, y):
    # The upper edge projects over the lower blue panel. On the last
    # 270 mm the turn gets progressively tighter, especially outboard.
    skirt = max(0., (1.351-y)/.434)
    centre = 10.087 + .092*(y-2.07) - .094*skirt**2
    return centre - (.092+.054*skirt**2)*x*x


def edge(y):
    return 1.282 - .018*max(0., y-2.07) + .051*max(0., (1.35-y)/.433)**2


def add_materials(m, tex_dir):
    os.makedirs(tex_dir, exist_ok=True)
    m.add('t9_alum', '#c2c7cc', metallic=0.84, roughness=0.26)
    m.add('t9_jamb', '#b4b9be', metallic=0.82, roughness=0.28)
    m.add('t9_roof', '#c4c7cc', metallic=0.35, roughness=0.52)
    m.add('t9_white', '#eaedf0', metallic=0.06, roughness=0.24)
    m.add('t9_under', '#222428', roughness=0.85)
    m.add('t9_sill', '#b4b8bc', metallic=0.90, roughness=0.36)
    m.add('t9_chrome', '#e0e4e8', metallic=1.0, roughness=0.12)
    m.add('t9_black', '#0c0d10', roughness=0.42)
    m.add('t9_rubber', '#18191c', roughness=0.78)
    m.add('t9_plate', '#a9aba9', metallic=0.2, roughness=0.6)
    m.add('t9_bellows', '#2c2c2e', roughness=0.80)
    m.add('t9_skirt_bar', '#54585e', metallic=0.35, roughness=0.50)
    m.add('t9_head', '#f4f9ff', metallic=0.30, roughness=0.08)
    m.add('t9_tail', '#6c080e', roughness=0.18)
    m.add('t9_sidelamp', '#8f1f1b', roughness=0.25)
    m.add('t9_letter', '#eef4ff', roughness=0.32)
    m.mats['kb_frame'] = m.add('t9_frame', '#3a3a3c', metallic=0.3, roughness=0.5)
    m.mats['kb_bellows'] = m.mats['t9_bellows']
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

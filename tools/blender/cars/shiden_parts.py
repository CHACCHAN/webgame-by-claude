"""
The FD3S's parts other than the shell: materials, wheels (stock 17-inch five-spoke, 235/45R17 tyres at the game's
0.31 m radius), brakes, pop-up lamp pods, lamps, rear wing, mirrors, wipers, interior, underside, exhaust, plates.
"""
import math

import bpy
import os

import shiden_details as DETAILS
import shiden_lamps as LAMPS
import shiden_wheels as WHEELS

TEX = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'textures', 'shiden')
MAPS = {'plate': 'plate.png', 'popup_lens': 'popup.png', 'headlight': 'headlight.png'}

MATS = {
    # name: colour, metallic, roughness, (emission colour, strength)
    'paint': ('#e8b800', 0.0, 0.32),
    'glass': ('#10161c', 0.0, 0.05),
    'trim': ('#0d0d0e', 0.0, 0.65),
    'chrome': ('#d8d8d8', 1.0, 0.12),
    'headlight': ('#e8e8e2', 1.0, 0.2),
    'taillight': ('#8a0a0a', 0.0, 0.18),
    'rear_red': ('#9a0c0a', 0.0, 0.23),
    'reverse': ('#d5d7d8', 0.27, 0.22),
    'turn_lens': ('#a5520b', 0.0, 0.20),
    'tire': ('#1a1a1a', 0.0, 0.85),
    'rim': ('#c4c6c8', 0.75, 0.30),     # painted alloy: part diffuse, a pure mirror metal is black at night
    'brake': ('#5c5d60', 1.0, 0.45),
    'popup_lens': ('#dcdcd6', 0.8, 0.15),
    'interior': ('#1e1e20', 0.0, 0.8),
    'amber': ('#c86400', 0.7, 0.25),
    'lens_clear': ('#9a9ea4', 1.0, 0.28),
    'plate': ('#f2f2ee', 0.0, 0.4),
    'gloss_black': ('#08080a', 0.0, 0.12),
    'reflector': ('#9a0c0a', 0.0, 0.25),
}
# metal is metal (lamp review 2026-11-10): chrome, the alloys, discs and calipers, and the lamps' reflectors (the
# combination lamps' housing and bowls, the reverse lamps, the pop-up lamps' reflectors behind the fluted glass) are
# metallic


def srgb(h):
    h = h.lstrip('#')
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


def materials(night=False):
    mats = {}
    lenses = LAMPS.tail_maps()
    for name, (col, met, rough) in MATS.items():
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        p = m.node_tree.nodes['Principled BSDF']
        p.inputs['Base Color'].default_value = srgb(col)
        p.inputs['Metallic'].default_value = met
        p.inputs['Roughness'].default_value = rough
        if name in MAPS or name in lenses:
            img = lenses.get(name) or bpy.data.images.load(os.path.join(TEX, MAPS[name]))
            t = m.node_tree.nodes.new('ShaderNodeTexImage')
            t.image = img
            m.node_tree.links.new(t.outputs['Color'], p.inputs['Base Color'])
        if name == 'paint':
            p.inputs['Coat Weight'].default_value = 0.6
            p.inputs['Coat Roughness'].default_value = 0.05

        mats[name] = m
    return mats


def lamps_on(mats):
    """night check: the lit lenses glow with their maps (as the game does)"""
    for name, s in (('headlight', 6.0), ('taillight', 10.0), ('popup_lens', 20.0)):
        nt = mats[name].node_tree
        p = nt.nodes['Principled BSDF']
        tex = [n for n in nt.nodes if n.type == 'TEX_IMAGE']
        if tex:
            nt.links.new(tex[0].outputs['Color'], p.inputs['Emission Color'])
        p.inputs['Emission Strength'].default_value = s


def fold_pods(root):
    for n in ('popup_l', 'popup_r'):
        o = bpy.data.objects.get(n)
        if o is not None and 'popupClosed' in o:
            o.rotation_euler[0] = o['popupClosed']


def cut(shell):
    LAMPS.cut(shell)
    DETAILS.cut(shell)
    # the floor is undersealed, not body colour
    from shiden_surf import G
    idx = shell.mesh.slot('trim')
    for f in shell.bm.faces:
        c, n = G(f.calc_center_median()), G(f.normal)
        if n[1] < -0.9 and c[1] < 0.27 and abs(c[2]) < 1.75:
            f.material_index = idx


def build(root, body, shell, mats, counts):
    WHEELS.build(root, mats, counts)
    LAMPS.build(body, shell, mats, counts)
    DETAILS.build(body, shell, mats, counts)
    DETAILS.shut_lines(body, mats['paint'])


def finish(root, body, mats, counts):
    """after the body's last deformation: the underside, then the plain materials go into two painted atlases and
    every corner gets its share of the sky (car_common)"""
    import car_common as CC
    import hayate_kit as K
    import shiden_shape as SH
    ub = K.Mesh('underbody')
    tip = DETAILS.EXHAUST_TIP
    # a front-mid rotary: the engine sits behind the front axle; one silencer across the tail, twin pipes on the right
    CC.underbody(ub, 0.16, SH.ZF, SH.ZR, SH.TRACK, SH.TRACK, SH.TYRE_R, tip=tip, layout='FR', axle='irs', twin=True,
                 twin_gap=DETAILS.EXHAUST_GAP, silencer='across', silencer_y=0.245, engine=(-0.34, 0.02))
    counts['underbody'] = ub.tris()
    CC.build(ub, body, mats)
    trim = CC.Atlas('trim')
    rim = CC.Atlas('rim', size=2048, fill=(MATS['rim'][0], MATS['rim'][2], MATS['rim'][1]))
    disc_rgb, disc_orm, disc_nrm = CC.disc_maps()
    rim.region('disc', disc_rgb, 0.34, 0.92, orm=disc_orm, normal=disc_nrm)
    made = CC.consolidate(root, trim, rim)
    tyres = [o for o in root.children_recursive
             if o.type == 'MESH' and any(m and m.name == 'tire' for m in o.data.materials)]
    CC.bake_ao(root, made + tyres)

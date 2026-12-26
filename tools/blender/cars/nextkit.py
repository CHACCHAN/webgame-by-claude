"""
Building a car (`<id>.py`) out of its parts: the looks of its small materials, the materials the game
drives, the atlases, the shade of the sky, the export. A car is a `Car`; r34.py has its own copy of this (the first).

  blender -t 4 --background --factory-startup --python tools/blender/cars/<id>.py -- --out <file.glb> [--parts <dir>]
"""
import glob
import math
import os
import sys

import bpy
import numpy as np

import car_common as CC
import driver
import fitkit as fk
import hayate_kit as HK
import panelkit as pk
import wheelhouse
from fitkit import grid_uv, rgb, smooth

HERE = os.path.dirname(os.path.abspath(__file__))
LIVE = {'paint', 'glass', 'lamp_cover', 'headlight', 'taillight', 'tire', 'plate'}


def picture_of_plate(name):
    """a vehicle's own number plate (`plate_picture.py`)"""
    return os.path.join(os.path.dirname(HERE), 'textures', 'plates', name + '.png')


# plain materials beside car_common's: colour, roughness, metalness
LOOKS = {
    'rubber_seal': ('#0a0a0b', 0.62, 0.0), 'satin_black': ('#0d0e0f', 0.42, 0.0), 'trim_plastic': ('#111214', 0.66, 0.0), 'frit': ('#030304', 0.12, 0.0),
    'carbon_cloth': ('#16181a', 0.30, 0.1), 'bolt': ('#a9acaf', 0.30, 1.0), 'chrome': ('#dcdee0', 0.10, 1.0), 'chrome_tip': ('#bdb7ae', 0.28, 1.0), 'mirror_chrome': ('#dfe3e6', 0.03, 1.0),
    'c_screen': ('#07090c', 0.10, 0.0), 'grille_black': ('#08080a', 0.60, 0.0), 'radiator': ('#1b1c1e', 0.60, 0.45), 'core_alloy': ('#7b7e81', 0.45, 0.85),
    'badge': ('#d4d7da', 0.16, 1.0), 'badge_red': ('#a30d18', 0.22, 0.1),
    'frame_black': ('#070708', 0.74, 0.0),                                  # the surrounds of the side windows: dull, or a low sun draws them lighter than the paint
    'lamp_frit': ('#040405', 0.16, 0.0), 'lamp_black': ('#0c0d0f', 0.16, 0.2), 'lamp_silver': ('#a9adb1', 0.36, 0.75), 'lamp_chrome': ('#e6e9ec', 0.07, 1.0),
}


class Car:
    """
    name, paint (its default colour), wheels {fl: (x, z), …}, y (the wheels' centre), lift (from the surfaces' frame to the
    ground), lines() → the lines every part gets, parts {name: function(soup, L)}, looks {material: (colour, roughness,
    metalness)}, pictures(atlas): its own small pictures, lamps() → (headlight, taillight) images, rim(atlas, materials): the
    wheels' looks and the tyre's material, disc: disc_maps' arguments, plate: the plate's picture, lettering() → `lettered(…)`,
    pivots {node: place} of what moves besides the wheels (pop-up lamps), own: names in `pictures` which the car draws itself,
    pitch: how the body stands on its wheels against the surfaces' frame (radians, positive: nose up), extras {node: {name:
    value}}: what the game reads from a node's own properties (a pop-up lamp's `popupClosed`), bend(P, N) → (P, N): a last
    correction of the body's shape (a car drawn with straight sides that narrows to its ends), before it is lifted.
    """

    def __init__(self, name, paint, wheels, y, lines, parts, lamps, rim, lift=0.0, looks=None, pictures=None, disc=None, plate=None, live=(), materials=None, lettering=None, pivots=None, own=(), pitch=0.0, extras=None, bend=None):
        self.name, self.paint, self.wheels, self.y, self.lines, self.parts, self.lamps, self.rim, self.lift = name, paint, wheels, y, lines, parts, lamps, rim, lift
        self.looks, self.pictures, self.disc = looks or {}, pictures, disc or dict(drilled=False, slotted=False)
        self.plate = plate or picture_of_plate(name)
        self.live, self.materials, self.lettering, self.pivots, self.own, self.pitch, self.extras, self.bend = set(live), materials, lettering, pivots or {}, set(own), pitch, extras or {}, bend


def lettered(marks, h=128):
    """
    The lettering's part of the paint's texture (`panelkit.seam_image`): marks = [(text, (x0, y0, x1, y1), colour, how)]; the
    box in shares of it, colour = what the paint's light is multiplied by, how: `text_mask`'s arguments, shear and wide (its stretch)
    """
    n = int(pk.DECAL * 4 * h)
    out = np.ones((h, n, 3))
    for text, (x0, y0, x1, y1), colour, how in marks:
        i, j, k, m = int(round(x0 * n)), int(round(y0 * h)), int(round(x1 * n)), int(round(y1 * h))
        how = dict(how)
        shear, wide = how.pop('shear', 0.0), how.pop('wide', 1.0)
        W, H = (k - i) * 4, (m - j) * 4                                          # drawn four times as large, then stretched, sheared and shrunk
        a = CC.text_mask(text, int(W / wide), H, **how)
        x = (np.arange(W) + 0.5) / wide - 0.5
        a = np.stack([np.interp(x - shear / wide * (q - H / 2), np.arange(a.shape[1]), r, 0, 0) for q, r in enumerate(a)])
        a = a.reshape(m - j, 4, k - i, 4).mean((1, 3))[..., None]
        out[j:m, i:k] = out[j:m, i:k] * (1 - a) + np.asarray(colour) * a
    return out


def grey(v):
    return np.repeat(np.clip(v, 0, 1)[..., None], 3, -1).astype(np.float32)


def core():
    """the condenser: 80 mm square with eight flat tubes, folded fins between them"""
    U, V = grid_uv(256, 256)
    t = np.abs((V * 8) % 1.0 - 0.5)
    tube = 1 - smooth(0.12, 0.18, t)
    fin = 0.5 + 0.5 * np.cos(2 * math.pi * (U * 32 + 0.5 * np.floor(V * 8)))
    orm = np.stack([0.35 + 0.65 * tube, np.full_like(U, 0.55), np.full_like(U, 0.55)], -1).astype(np.float32)
    return grey(0.16 + 0.24 * tube + (1 - tube) * 0.13 * fin), 0.55, 0.55, orm, fk._normal(tube * 0.0016 + (1 - tube) * fin * 0.0005, 0.080 / 256)


def round_lens(ribs, mirror, bulb=None, waves=0.0009):
    """a round lens in its own square: upright ribs over a bowl of a mirror, dark towards its rim, the bulb in the middle"""
    U, V = grid_uv(192, 192)
    x, y = U * 2 - 1, V * 2 - 1
    r = np.hypot(x, y)
    a = (U * ribs) % 1.0 - 0.5
    bowl = 0.55 + 0.45 * np.cos(np.clip(r, 0, 1) * math.pi * 0.9) + 0.18 * np.cos(3 * np.arctan2(y, x) + 0.6) * smooth(0.25, 0.7, r)
    col = rgb(mirror) * ((0.40 + 0.60 * np.clip(bowl, 0, 1.2)) * (1 - 0.30 * smooth(0.34, 0.5, np.abs(a))))[..., None]
    if bulb:
        k = (1 - smooth(0.16, 0.40, r))[..., None] * 0.85
        col = col * (1 - k) + rgb(bulb) * k
    col = col * (1 - 0.65 * smooth(0.86, 1.0, r))[..., None]
    orm = np.stack([np.ones_like(U), np.full_like(U, 0.10), np.full_like(U, 0.55)], -1).astype(np.float32)
    return np.clip(col, 0, 1).astype(np.float32), 0.10, 0.55, orm, fk._normal((0.25 - a * a) * 4 * waves, 0.080 / 192)


def prisms(colour, across=30, n=192, glow=0.55, metal=0.0, rim=0.88):
    """a round lens in its own square: small square prisms, brighter towards the bulb in its middle, dark at its rim"""
    U, V = grid_uv(n, n)
    x, y = U * 2 - 1, V * 2 - 1
    r = np.hypot(x, y)
    a, b = (U * across) % 1.0 - 0.5, (V * across) % 1.0 - 0.5
    line = 0.26 * np.maximum(smooth(0.30, 0.5, np.abs(a)), smooth(0.30, 0.5, np.abs(b)))
    k = (1 - glow + glow * np.exp(-(r / 0.55) ** 2)) * (1 - line) * (1 - 0.55 * smooth(rim, 1.0, r))
    orm = np.stack([np.ones_like(U), np.full_like(U, 0.12), np.full_like(U, metal)], -1).astype(np.float32)
    return np.clip(rgb(colour) * k[..., None], 0, 1).astype(np.float32), 0.12, metal, orm, fk._normal((0.5 - a * a - b * b) * 0.0009, 0.096 / n)


def pictures(trim, wanted):
    """the small pictures of the body's atlas that the parts use: meshes, lenses"""
    k = fk.diamonds(232, 4, 8, 0.17)
    made = {
        'mesh': lambda: fk.mesh_look(k, 0.088 / 232, 0.0016),
        'mesh_round': lambda: fk.mesh_look(fk.punched(232, 0.0070, 0.0050, 0.056), 0.056 / 232, 0.0012),
        'lens_front': lambda: fk.ribbed(320, 192, 26, 5, '#8e948f', amber=(0.93, 1.05)),
        'lens_clear': lambda: fk.ribbed(256, 144, 22, 3, '#c6cac9'),
        'lens_red': lambda: fk.ribbed(256, 96, 24, 2, '#52050a', metal=0.0),
        'lens_reflex': lambda: fk.ribbed(256, 96, 24, 2, '#52050a', metal=0.0),
        'lens_side': lambda: fk.ribbed(128, 64, 10, 3, '#c25a08', metal=0.0),
        'lens_turn': lambda: fk.ringed(256, 128, 5, '#ff8a10'),
        'lens_stipple': lambda: fk.stippled(192, 15),
    }
    for name, make in made.items():
        if name in wanted:
            trim.region(name, *make())


def material(name, colour, rough, metal=0.0, image=None, coat=0.0, emissive=None):
    x = bpy.data.materials.new(name)
    x.use_nodes = True
    p = x.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = HK.srgb(colour)
    p.inputs['Roughness'].default_value, p.inputs['Metallic'].default_value = rough, metal
    p.inputs['Coat Weight'].default_value = coat
    if emissive:
        p.inputs['Emission Color'].default_value = HK.srgb(emissive)
        p.inputs['Emission Strength'].default_value = 0.0
    if image is not None:
        t = x.node_tree.nodes.new('ShaderNodeTexImage')
        t.image = image
        x.node_tree.links.new(t.outputs['Color'], p.inputs['Base Color'])
    return x


def materials(car):
    """the materials the game swaps or keeps under their own names"""
    m = {}
    head, tail = car.lamps()
    m['paint'] = material('paint', car.paint, 0.32, 0.55, coat=1.0)
    car.seams = pk.seam_image(CC.new_image, decal=car.lettering() if car.lettering else None)
    pk.paint_material(m['paint'], car.seams)
    m['glass'] = material('glass', '#0d1114', 0.05)
    m['lamp_cover'] = material('lamp_cover', '#f4f6f7', 0.04)
    m['lamp_cover'].node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = 0.08
    m['lamp_cover'].surface_render_method = 'BLENDED'
    m['headlight'] = material('headlight', '#dfe6ee', 0.12, 0.4, CC.new_image('headlight_map', head), emissive='#fff4e0')
    m['taillight'] = material('taillight', '#7a0a08', 0.22, 0.0, CC.new_image('taillight_map', tail), emissive='#ff1a10')
    m['plate'] = material('plate', '#f2f2ee', 0.4, image=bpy.data.images.load(car.plate))
    if car.materials:
        car.materials(m, material)
    return m


def make_soup(car, cached=None):
    """every part; cached: a folder of <part>.npz (quick looks while working)"""
    soup = pk.Soup()
    if cached:
        for f in sorted(glob.glob(os.path.join(cached, '*.npz'))):
            d = np.load(f)
            k = 0
            while f'{k}_P' in d:
                mat, node, group = (str(v) for v in d[f'{k}_m'])
                soup.items.append(dict(mat=mat, node=node, group=group, P=d[f'{k}_P'], N=d[f'{k}_N'], T=d[f'{k}_T'], uv=d[f'{k}_uv'] if f'{k}_uv' in d else None))
                k += 1
        return soup
    L = car.lines()
    for name, make in car.parts.items():
        n = soup.tris()
        make(soup, L)
        print('TRIS', name, soup.tris() - n)
    wheelhouse.cut(soup)
    return soup


def build(car, cached=None, shade=True):
    """the whole car into the scene → (root, materials, objects)"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    soup = make_soup(car, cached)
    if car.bend:
        for it in soup.items:
            if it['node'] == 'body':
                it['P'], it['N'] = car.bend(it['P'], it['N'])
    soup.move(car.lift, pitch=car.pitch)
    wheelhouse.check(soup, car.name, car.wheels, car.y)
    live = LIVE | car.live
    mats = materials(car)
    trim = CC.Atlas('trim')
    rim = CC.Atlas('rim', fill=('#8a8c8f', 0.32, 0.85))
    used = {i['mat'] for i in soup.items}
    pictures(trim, used - car.own)
    if car.pictures:
        car.pictures(trim)
    disc = CC.disc_maps(**car.disc)
    disc[1][..., 1] = disc[1][..., 1].clip(0.40, 1.0)
    rim.region('disc', disc[0], 0.34, 0.92, orm=disc[1], normal=disc[2])
    known = {**CC.SWATCHES, **LOOKS, **driver.looks(car.name), **car.looks}
    car.rim(rim, mats)
    root = HK.empty(car.name)
    nodes = {'body': HK.empty('body', parent=root)}
    at = {'body': trim}
    for w, (x, z) in car.wheels.items():
        nodes[f'wheel_{w}'] = HK.empty(f'wheel_{w}', parent=root, loc=(x, car.y, z))
        nodes[f'spin_{w}'] = HK.empty(f'spin_{w}', parent=nodes[f'wheel_{w}'])
        at[f'wheel_{w}'] = at[f'spin_{w}'] = rim
    for it in soup.items:
        if it['node'] not in nodes:                                        # (a pop-up lamp's node: pivots are the car's business)
            nodes[it['node']] = HK.empty(it['node'], parent=root, loc=car.pivots.get(it['node'], (0, 0, 0)))
            at[it['node']] = trim
        a = at[it['node']]
        if it['mat'] not in live and it['mat'] not in a.where:
            a.swatch(it['mat'], *known[it['mat']])
    for node, values in car.extras.items():
        for k, v in values.items():
            nodes[node][k] = v
    made = pk.emit(soup, nodes, lambda n: mats[n], at, live)
    bpy.context.view_layer.update()
    print('TRIS total', soup.tris(), 'in', len(made), 'meshes')
    if shade:
        share = shade_all(made, {n: v['popupClosed'] for n, v in car.extras.items() if 'popupClosed' in v})
        if car.lettering:
            pk.tone(car.seams, share)
    return root, mats, made


def shade_all(made, closed=None):
    """
    The share of the sky every point sees: into the paint's texture coordinate and the other parts' vertex colour. closed {node:
    angle}: a pop-up lamp's paint is shaded as its lid lies in the bonnet, or the lid would be another white by day.
    """
    closed = closed or {}
    dark = pk.PAINTS + ('glass', 'lamp_cover', 'plate', 'headlight', 'taillight', 'popup_lens')
    # (the driver takes no light from his seat: the garage shows it empty)
    solid = lambda *off: pk.tree([o for (n, k, g), o in made.items() if k != 'lamp_cover' and n not in off], skip=('glass', 'lamp_cover'))
    bvh = solid('driver')
    share = pk.shade_paint([o for (n, k, g), o in made.items() if k in pk.PAINTS and n not in closed], bvh)
    parts = [(g, o) for (n, k, g), o in made.items() if not n.startswith(('wheel', 'spin', 'driver')) and k not in dark]
    pk.shade_parts([o for g, o in parts if g != 'cabin'], lambda o: (bvh, 0.16))
    pk.shade_parts([o for g, o in parts if g == 'cabin'], lambda o: (bvh, 0.22), power=0.85, inside=True)
    him = [o for (n, k, g), o in made.items() if n == 'driver']
    if him:
        full = solid()
        pk.shade_parts(him, lambda o: (full, 0.26), power=0.85, inside=True)
    # a wheel is shaded by itself and the arch over it, evenly round (it turns)
    for (n, k, g), o in made.items():
        if n.startswith(('wheel', 'spin')):
            pk.shade_parts([o], lambda o: (bvh, 0.38))
    lids = [o for (n, k, g), o in made.items() if k in pk.PAINTS and n in closed]
    if lids:
        hinges = {n: next(o.parent for (m, k, g), o in made.items() if m == n) for n in closed}
        for turn in (1.0, 0.0):
            for n, h in hinges.items():
                h.rotation_euler.x = closed[n] * turn
            bpy.context.view_layer.update()
            if turn:
                pk.shade_paint(lids, pk.tree([o for (n, k, g), o in made.items() if k != 'lamp_cover'], skip=('glass', 'lamp_cover')))
    return share


def export(path, root):
    bpy.ops.object.select_all(action='DESELECT')
    root.select_set(True)
    for c in root.children_recursive:
        c.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=True, export_materials='EXPORT', export_extras=True,
                              export_cameras=False, export_lights=False, export_image_format='AUTO')


def main(car):
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    opt = lambda k, d=None: argv[argv.index(k) + 1] if k in argv else d
    root, mats, made = build(car, opt('--parts'))
    if opt('--out'):
        export(opt('--out'), root)

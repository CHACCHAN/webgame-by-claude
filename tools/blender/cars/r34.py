"""
Nissan Skyline GT-R V-Spec II (BNR34): panels cut out of an implicit surface (surfkit, panelkit), the
rest fitted into and onto them (fitkit). No outside model, no photo pixels; docs/ASSETS.md lists what was measured where.

  blender -t 4 --background --factory-startup --python tools/blender/cars/r34.py -- --out <file.glb>

Modules: r34_surface (the surfaces and lines), r34_panels (the skin), r34_details (lamps, openings, glass, mirrors, wing),
r34_running (wheels, brakes, liners, underside), r34_cabin (what is seen through the glass).

GLB contract (render/CarModel.ts): node `body`, wheel pivots wheel_fl/fr/rl/rr with spin_* children; paint, glass,
headlight, taillight by name; `lamp_cover` = clear covers over the lamps; atlases `trim` (body) and `rim` (wheels).
"""
import glob
import math
import os
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402
import numpy as np  # noqa: E402

import car_common as CC  # noqa: E402
import driver  # noqa: E402
import fitkit as fk  # noqa: E402
import hayate_kit as HK  # noqa: E402
import panelkit as pk  # noqa: E402
import r34_details  # noqa: E402
import r34_panels  # noqa: E402
import r34_surface as R  # noqa: E402
import wheelhouse  # noqa: E402

NAME, PAINT = 'r34', '#1d4fa8'
TEX = os.path.join(os.path.dirname(HERE), 'textures', 'r34')
LIVE = {'paint', 'glass', 'lamp_cover', 'headlight', 'taillight', 'tire', 'plate'}
WHEELS = {'fl': (0.740, 1.3325), 'fr': (-0.740, 1.3325), 'rl': (0.745, -1.3325), 'rr': (-0.745, -1.3325)}

# plain materials beside car_common's: colour, roughness, metalness
LOOKS = {
    'rubber_seal': ('#0a0a0b', 0.62, 0.0), 'satin_black': ('#0d0e0f', 0.42, 0.0), 'trim_plastic': ('#111214', 0.66, 0.0), 'frit': ('#030304', 0.12, 0.0),
    'carbon_cloth': ('#16181a', 0.30, 0.1), 'bolt': ('#a9acaf', 0.30, 1.0), 'chrome': ('#dcdee0', 0.10, 1.0), 'chrome_tip': ('#bdb7ae', 0.28, 1.0), 'mirror_chrome': ('#dfe3e6', 0.03, 1.0),
    'c_screen': ('#07090c', 0.10, 0.0), 'grille_black': ('#08080a', 0.60, 0.0),
    'frame_black': ('#070708', 0.74, 0.0),                                 # (as in nextkit: dull, or a low sun draws it lighter than the paint)
    'badge': ('#cdd0d3', 0.42, 0.45), 'badge_red': ('#a30d18', 0.22, 0.1),
    'lamp_frit': ('#040405', 0.16, 0.0), 'lamp_black': ('#0c0d0f', 0.16, 0.2), 'lamp_silver': ('#a9adb1', 0.36, 0.75), 'lamp_chrome': ('#e6e9ec', 0.07, 1.0),
}


def pictures(trim):
    """the small pictures of the body's atlas: meshes, lenses"""
    k = fk.diamonds(232, 4, 8, 0.17)
    trim.region('mesh', *fk.mesh_look(k, 0.088 / 232, 0.0016), )
    k = fk.punched(232, 0.0070, 0.0050, 0.056)
    trim.region('mesh_round', *fk.mesh_look(k, 0.056 / 232, 0.0012))
    trim.region('lens_front', *fk.ribbed(320, 192, 26, 5, '#8e948f', amber=(0.93, 1.05)))
    trim.region('lens_clear', *fk.ribbed(256, 144, 22, 3, '#c6cac9'))
    trim.region('lens_red', *fk.ribbed(256, 96, 24, 2, '#52050a', metal=0.0))
    trim.region('lens_reflex', *fk.ribbed(256, 96, 24, 2, '#52050a', metal=0.0))
    trim.region('lens_side', *fk.ribbed(128, 64, 10, 3, '#c25a08', metal=0.0))
    trim.region('lens_turn', *fk.ringed(256, 128, 5, '#ff8a10'))
    trim.region('lens_stipple', *fk.stippled(192, 15))


def lamp_images():
    """the pictures of the two lamp materials the game drives: mirrors in fields, rings of prisms"""
    rng = np.random.default_rng(34)
    U, V = fk.grid_uv(256, 128)
    f = rng.uniform(0.42, 1.0, (4, 18))
    g = f[np.minimum((V * 4).astype(int), 3), (U * 18).astype(int) % 18]
    g = g * (0.86 + 0.14 * np.cos(2 * math.pi * U * 18))
    head = np.repeat(g[..., None], 3, -1)
    U, V = fk.grid_uv(512, 512)
    ring = V < 0.545
    v = np.clip(V / 0.48, 0, 1.2)                                               # the ring from its rim (0) to the well (1)
    prism = 0.5 + 0.5 * np.cos(2 * math.pi * U * 72)
    step = fk.smooth(0.80, 1.0, (v * 6) % 1.0)
    glow = np.exp(-((v - 0.52) / 0.34) ** 2)                                    # the reflector behind it lights the ring's middle most
    a = (0.52 + 0.48 * glow) * (1.0 + 0.16 * (prism - 0.5) * fk.smooth(0.10, 0.30, v) + 0.18 * step)
    a = a * (0.30 + 0.70 * fk.smooth(0.0, 0.06, v))                             # the rim's shadow
    a = np.where(v > 1.0, 0.40, a)                                              # the well's wall
    # the inner lens: small square prisms, the bulb behind them as a soft spot
    d = np.clip((V - 0.56) / 0.42, 0, 1)
    cell = lambda t: np.abs(((t * 8) % 1) - 0.5) * 2
    grid = np.maximum(cell(d * np.cos(U * 2 * math.pi)), cell(d * np.sin(U * 2 * math.pi)))
    b = (0.36 + 0.64 * np.exp(-(d / 0.46) ** 2)) * (1.10 - 0.42 * fk.smooth(0.55, 1.0, grid))
    ringed, inner = np.array([0.700, 0.040, 0.070]), np.array([0.640, 0.036, 0.060])
    tail = np.clip(np.where(ring[..., None], ringed * a[..., None], inner * b[..., None]), 0, 1)
    return head, tail


def materials():
    """the materials the game swaps or keeps under their own names"""
    m = {}

    def make(name, colour, rough, metal=0.0, image=None, coat=0.0, emissive=None):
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
        m[name] = x
    head, tail = lamp_images()
    make('paint', PAINT, 0.32, 0.55, coat=1.0)
    pk.paint_material(m['paint'], pk.seam_image(CC.new_image))
    make('glass', '#0d1114', 0.05)
    make('lamp_cover', '#f4f6f7', 0.04)
    p = m['lamp_cover'].node_tree.nodes['Principled BSDF']
    p.inputs['Alpha'].default_value = 0.08
    m['lamp_cover'].surface_render_method = 'BLENDED'
    make('headlight', '#dfe6ee', 0.12, 0.4, CC.new_image('headlight_map', head), emissive='#fff4e0')
    make('taillight', '#7a0a08', 0.22, 0.0, CC.new_image('taillight_map', tail), emissive='#ff1a10')
    make('plate', '#f2f2ee', 0.4, image=bpy.data.images.load(os.path.join(os.path.dirname(TEX), 'plates', 'r34.png')))
    return m


def parts():
    P = {}
    for mod in ('r34_panels', 'r34_details', 'r34_running', 'r34_cabin'):
        try:
            P.update(__import__(mod).PARTS)
        except ModuleNotFoundError as e:
            if e.name != mod:
                raise
    for gone in ('front_bumper', 'front_lip', 'lamp_panel', 'rear_bumper', 'boot', 'bonnet', 'side_panel'):          # (made with their openings by r34_details)
        if P.get(gone) is r34_panels.PARTS.get(gone):
            P.pop(gone, None)
    return P


def make_soup(cached=None):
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
    L = r34_panels.lines()
    for name, make in parts().items():
        n = soup.tris()
        make(soup, L)
        print('TRIS', name, soup.tris() - n)
    wheelhouse.cut(soup)
    return soup


def build(cached=None, shade=True):
    """the whole car into the scene → (root, materials, objects)"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    soup = make_soup(cached)
    soup.move(R.LIFT)
    wheelhouse.check(soup, NAME, WHEELS, 0.330)
    mats = materials()
    trim = CC.Atlas('trim')
    rim = CC.Atlas('rim', fill=('#8a8c8f', 0.32, 0.85))
    pictures(trim)
    disc = CC.disc_maps(drilled=False, slotted=True)
    disc[1][..., 1] = disc[1][..., 1].clip(0.40, 1.0)
    rim.region('disc', disc[0], 0.34, 0.92, orm=disc[1], normal=disc[2])
    try:
        import r34_running
        r34_running.looks(rim, mats)
    except ModuleNotFoundError:
        pass
    known = {**CC.SWATCHES, **LOOKS, **driver.looks(NAME)}
    root = HK.empty(NAME)
    nodes = {'body': HK.empty('body', parent=root)}
    at = {'body': trim}
    for w, (x, z) in WHEELS.items():
        nodes[f'wheel_{w}'] = HK.empty(f'wheel_{w}', parent=root, loc=(x, 0.330, z))
        nodes[f'spin_{w}'] = HK.empty(f'spin_{w}', parent=nodes[f'wheel_{w}'])
        at[f'wheel_{w}'] = at[f'spin_{w}'] = rim
    nodes['driver'] = HK.empty('driver', parent=root)
    at['driver'] = trim
    for it in soup.items:
        a = at[it['node']]
        if it['mat'] not in LIVE and it['mat'] not in a.where:
            a.swatch(it['mat'], *known[it['mat']])
    made = pk.emit(soup, nodes, lambda n: mats[n], at, LIVE)
    bpy.context.view_layer.update()
    print('TRIS total', soup.tris(), 'in', len(made), 'meshes')
    if shade:
        shade_all(made)
    return root, mats, made


def shade_all(made):
    """the share of the sky every point sees: into the paint's texture coordinate and the other parts' vertex colour"""
    body = [o for (n, k, g), o in made.items() if n == 'body']
    wheels = [o for (n, k, g), o in made.items() if n not in ('body', 'driver')]
    bvh = pk.tree([o for (n, k, g), o in made.items() if k not in ('lamp_cover',) and n != 'driver'], skip=('glass', 'lamp_cover'))
    pk.shade_paint([o for (n, k, g), o in made.items() if k == 'paint'], bvh)
    parts = [(g, o) for (n, k, g), o in made.items() if n == 'body' and k not in ('paint', 'glass', 'lamp_cover', 'plate', 'headlight', 'taillight')]
    pk.shade_parts([o for g, o in parts if g != 'cabin'], lambda o: (bvh, 0.16))
    pk.shade_parts([o for g, o in parts if g == 'cabin'], lambda o: (bvh, 0.22), power=0.85, inside=True)
    pk.shade_parts([o for (n, k, g), o in made.items() if n == 'driver'], lambda o: (pk.tree([o for (n, k, g), o in made.items() if k not in ('glass', 'lamp_cover')]), 0.26), power=0.85, inside=True)
    # a wheel is shaded by itself and the arch over it, evenly round (it turns)
    for o in wheels:
        pk.shade_parts([o], lambda o: (bvh, 0.38))


def export(path, root):
    bpy.ops.object.select_all(action='DESELECT')
    root.select_set(True)
    for c in root.children_recursive:
        c.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=True, export_materials='EXPORT', export_extras=True,
                              export_cameras=False, export_lights=False, export_image_format='AUTO')


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    opt = lambda k, d=None: argv[argv.index(k) + 1] if k in argv else d
    root, mats, made = build(opt('--parts'))
    if opt('--out'):
        export(opt('--out'), root)


if __name__ == '__main__':
    main()

"""
What the car models share (tools/blender/cars/<id>.py call it after their own build, before the export).

The game swaps a car's paint, accent, glass and lamp materials by name and keeps every other material as the GLB has
it; each material of each moving part (body, a pop-up pod, a wheel, a caliper) is a draw call, and one more in every
shadow map. So what is not swapped is gathered here:

  * `Atlas` + `consolidate()`: every plain material of the body (black plastics, chrome, the cabin, the underside, the
    number plate, the small lamps) becomes ONE material `trim` whose texture holds a swatch per old material (and the
    old materials' own images as regions); the wheels' rims, discs and calipers become ONE material `rim` the same
    way. A swatch has its colour, roughness, metalness (base colour + ORM textures with Occlusion) and synthesized
    tangent-space normal-map relief.
  * `bake_ao()`: how much of the sky every corner of these parts sees (rays against the whole car and the ground),
    stored as a vertex colour that the atlas materials multiply into their colour: wheel wells, the underside, the
    cabin and the gaps behind spokes go dark by themselves. A wheel is lit by its own parts only (it turns).
  * `tyre()` + `tyre_material()`: a tyre with a real section (sidewall bulge, rim-protector bead lip, shoulder, grooves
    cut into the tread) and its 2048x1024 texture set (tread blocks and multi-angle sipes, raised lettering and radial
    serrations on the sidewall as a normal map).
  * `brake_disc()`, `caliper()`: a chamfered ventilated disc with radial cooling vanes, scored/drilled/slotted faces,
    rotor-hat bobbins and lug studs; a floating or four-piston caliper with bridge ribs, pad backing plates, bleeder
    nipples and retention pins.
  * `underbody()`: what the chase camera sees under the tail and a low camera under the nose: engine sump, gearbox,
    propshaft, differential with cooling fins, axle or driveshafts, links, coilover struts, the exhaust line with its
    flanges, silencers and heat-tinted outlets, the fuel tank, rails.

Frame: the game's car frame (x = the car's left, y up, z forward; hayate_kit.B turns it into Blender's). The mesh kit
is hayate_kit (the first car's; nothing in it is about that car).
"""
import json
import math
import re

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

import hayate_kit as K

FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
FONT_BLACK = '/usr/share/fonts/opentype/noto/NotoSansCJK-Black.ttc'

# the materials the game takes over by name (render/CarModel.ts LIVE_MATERIALS, the pop-up lens by its own name)
LIVE = {'paint', 'accent', 'glass', 'headlight', 'taillight', 'popup_lens'}
# a mesh found again by its name (CarModel.deriveAnchors: the tailpipe) stays an object of its own
KEEP = re.compile(r'muffler|exhaust|tailpipe', re.I)
WHEEL = re.compile(r'^(wheel_|spin_)')

# swatches of the shared parts: name → (colour, roughness, metalness)
SWATCHES = {
    # underside
    'u_seal': ('#0c0c0d', 0.92, 0.0),        # underseal on the floor and rails
    'u_black': ('#111214', 0.70, 0.1),       # painted arms, axle, crossmembers
    'u_cast': ('#4b4c4b', 0.62, 0.85),       # cast aluminium (sump, gearbox, diff), dull and dusty
    'u_iron': ('#2b2a29', 0.75, 0.7),        # cast iron
    'u_steel': ('#3c3c3d', 0.50, 0.9),       # shafts, links
    'u_exhaust': ('#5d554b', 0.52, 0.95),    # the exhaust's steel, browned by heat
    'u_exhaust_tip': ('#70655c', 0.34, 0.96),  # heat-tinted stainless outlet / muffler end
    'u_zinc': ('#5c6062', 0.55, 0.85),       # tank, heat shields
    'u_rubber': ('#0a0a0a', 0.85, 0.0),      # boots, bushes
    'u_spring': ('#1c1e22', 0.42, 0.25),     # powder-coated coilover springs
    # brakes
    'disc': ('#8a8b8d', 0.34, 1.0),          # (the friction faces take disc_maps() when the atlas has it)
    'disc_edge': ('#55504b', 0.60, 0.9),
    'disc_vent': ('#141312', 0.85, 0.3),
    'disc_hat': ('#33312f', 0.68, 0.8),
    'cal_iron': ('#3d3e40', 0.62, 0.75),     # bare cast-iron caliper
    'cal_red': ('#a3140f', 0.38, 0.1),
    'cal_gold': ('#a8842a', 0.36, 0.55),
    'cal_black': ('#101011', 0.40, 0.2),
    'cal_blue': ('#1a3fa0', 0.38, 0.15),
    'cal_bolt': ('#8f9296', 0.40, 1.0),
    'pad': ('#1c1b1a', 0.9, 0.1),
    'lamp_window': ('#d4d8dc', 0.22, 0.35),  # a plate lamp's clear window (not a lamp lens of the car's own names)
    # cabin (seen through the glass: the tones are apart enough to read as dash, seats and lining in the shade)
    'c_dash': ('#141517', 0.82, 0.0),        # dash top, door tops: soft black
    'c_plastic': ('#232427', 0.60, 0.0),     # consoles, shrouds, seat frames
    'c_carpet': ('#0f0f10', 1.00, 0.0),
    'c_cloth': ('#2b2c31', 0.96, 0.0),       # seat cloth
    'c_cloth2': ('#44464d', 0.96, 0.0),      # the seats' middle panels
    'c_leather': ('#0e0e0f', 0.48, 0.0),     # wheel rim, gaiter, black leather seats
    'c_red': ('#7c1512', 0.80, 0.0),         # a sports seat's panels
    'c_tan': ('#7b5a3c', 0.70, 0.0),
    'c_lining': ('#5a5c60', 0.98, 0.0),      # headliner, pillars
    'c_metal': ('#9a9da1', 0.38, 0.9),       # spokes, lever, headrest posts
    'c_dial': ('#c9cbcd', 0.55, 0.0),        # the dials' rings, as much as shows from outside
}


def srgb_f(hex_colour):
    """'#rrggbb' → sRGB floats"""
    h = hex_colour.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def _to_srgb(lin):
    lin = np.clip(np.asarray(lin, np.float32), 0, 1)
    return np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(lin, 1 / 2.4) - 0.055)


def _to_lin(s):
    s = np.clip(np.asarray(s, np.float32), 0, 1)
    return np.where(s <= 0.04045, s / 12.92, np.power((s + 0.055) / 1.055, 2.4))


def _ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def material_for(mats, name):
    """mats[name], made from SWATCHES when a car's own list has none of that name"""
    if name not in mats:
        colour, rough, metal = SWATCHES[name]
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        p = m.node_tree.nodes.get('Principled BSDF')
        p.inputs['Base Color'].default_value = K.srgb(colour)
        p.inputs['Roughness'].default_value = rough
        p.inputs['Metallic'].default_value = metal
        m.diffuse_color = K.srgb(colour)
        mats[name] = m
    return mats[name]


def build(mesh, parent, mats, sharp_deg=None, name=None):
    """K.Mesh.build with the shared swatches' materials made on demand"""
    for s in mesh.slots:
        material_for(mats, s)
    return mesh.build(parent, mats, sharp_deg=sharp_deg, name=name)


# ---------------------------------------------------------------------------------------------------- images

def new_image(name, arr, colour=True):
    """a packed image from an (h, w, 3) float array, row 0 = bottom (sRGB values for colour, raw data otherwise)"""
    h, w = arr.shape[:2]
    rgba = np.ones((h, w, 4), np.float32)
    rgba[..., :3] = np.clip(arr, 0, 1)
    img = bpy.data.images.new(name, w, h, alpha=False)
    if not colour:
        img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(rgba.ravel())
    img.pack()
    return img


def text_mask(text, w, h, height=0.8, font=None, spacing=1.0, centre=0.5):
    """the text as a coverage mask (h, w), row 0 = bottom: cap height = `height` × h (less if it would not fit the
    width), centred at `centre` × w. Our own lettering: Noto Sans CJK shapes rasterised from Blender's text curves."""
    cu = bpy.data.curves.new('mask_text', 'FONT')
    cu.body = text
    cu.font = bpy.data.fonts.load(font or FONT, check_existing=True)
    cu.size = 1.0
    cu.space_character = spacing
    cu.align_x = 'CENTER'
    cu.resolution_u = 4
    ob = bpy.data.objects.new('mask_text', cu)
    bpy.context.scene.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    me.calc_loop_triangles()
    P = np.array([v.co[:2] for v in me.vertices], np.float64)
    T = np.array([t.vertices[:] for t in me.loop_triangles], np.int64)
    ev.to_mesh_clear()
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    out = np.zeros((h, w), np.float32)
    if not len(T):
        return out
    lo, hi = P.min(0), P.max(0)
    scale = min(height * h / (hi[1] - lo[1]), 0.96 * w / (hi[0] - lo[0]))
    P = (P - (lo + hi) / 2) * scale + np.array([centre * w, h / 2])
    ss = 2                                       # 2 × 2 samples a pixel
    for a, b, c in P[T]:
        x0, x1 = int(max(0, math.floor(min(a[0], b[0], c[0])))), int(min(w, math.ceil(max(a[0], b[0], c[0])) + 1))
        y0, y1 = int(max(0, math.floor(min(a[1], b[1], c[1])))), int(min(h, math.ceil(max(a[1], b[1], c[1])) + 1))
        if x1 <= x0 or y1 <= y0:
            continue
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-12:
            continue
        xs = (np.arange(x0 * ss, x1 * ss) + 0.5) / ss
        ys = (np.arange(y0 * ss, y1 * ss) + 0.5) / ss
        X, Y = np.meshgrid(xs, ys)
        l1 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / d
        l2 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / d
        inside = ((l1 >= 0) & (l2 >= 0) & (l1 + l2 <= 1)).astype(np.float32)
        cov = inside.reshape(y1 - y0, ss, x1 - x0, ss).mean((1, 3))
        out[y0:y1, x0:x1] = np.maximum(out[y0:y1, x0:x1], cov)
    return out


def blur(a, r, wrap_u=True):
    """a box blur of radius r pixels, twice (rows wrap in u when the texture tiles)"""
    if r <= 0:
        return a
    k = 2 * r + 1
    for _ in range(2):
        p = np.pad(a, ((0, 0), (r, r)), mode='wrap' if wrap_u else 'edge')
        c = np.cumsum(np.pad(p, ((0, 0), (1, 0))), 1)
        a = (c[:, k:] - c[:, :-k]) / k
        p = np.pad(a, ((r, r), (0, 0)), mode='edge')
        c = np.cumsum(np.pad(p, ((1, 0), (0, 0))), 0)
        a = (c[k:] - c[:-k]) / k
    return a.astype(np.float32)


def normal_from_height(hm, du, dv, wrap_u=True, wrap_v=False):
    """a tangent-space normal map (OpenGL: +v up) from heights in metres; du, dv: metres per pixel"""
    hu = (np.roll(hm, -1, 1) - np.roll(hm, 1, 1)) / (2 * du)
    if not wrap_u:
        hu[:, 0] = hu[:, 1]
        hu[:, -1] = hu[:, -2]
    if wrap_v:
        hv = (np.roll(hm, -1, 0) - np.roll(hm, 1, 0)) / (2 * dv)
    else:
        hv = np.gradient(hm, axis=0) / dv
    n = np.stack([-hu, -hv, np.ones_like(hm)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return (n * 0.5 + 0.5).astype(np.float32)


def noise(h, w, cells_u, cells_v, seed=1):
    """smooth value noise that tiles in u: (h, w) in 0..1"""
    rng = np.random.default_rng(seed)
    g = rng.random((cells_v + 1, cells_u), dtype=np.float32)
    u = (np.arange(w) + 0.5) / w * cells_u
    v = (np.arange(h) + 0.5) / h * cells_v
    iu, fu = np.floor(u).astype(int) % cells_u, u % 1.0
    iv, fv = np.minimum(np.floor(v).astype(int), cells_v - 1), v % 1.0
    fu, fv = fu * fu * (3 - 2 * fu), fv * fv * (3 - 2 * fv)
    a = g[iv][:, iu]
    b = g[iv][:, (iu + 1) % cells_u]
    c = g[iv + 1][:, iu]
    d = g[iv + 1][:, (iu + 1) % cells_u]
    return (a * (1 - fu) + b * fu) * (1 - fv)[:, None] + (c * (1 - fu) + d * fu) * fv[:, None]


def _tile_noise(h, w, cells_u, cells_v, seed=1):
    """smooth value noise that tiles cleanly in both u and v: (h, w) in 0..1"""
    rng = np.random.default_rng(seed)
    g = rng.random((cells_v, cells_u), dtype=np.float32)
    u = (np.arange(w) + 0.5) / w * cells_u
    v = (np.arange(h) + 0.5) / h * cells_v
    iu, fu = np.floor(u).astype(int) % cells_u, u % 1.0
    iv, fv = np.floor(v).astype(int) % cells_v, v % 1.0
    fu, fv = fu * fu * (3 - 2 * fu), fv * fv * (3 - 2 * fv)
    iu1, iv1 = (iu + 1) % cells_u, (iv + 1) % cells_v
    a = g[iv][:, iu]
    b = g[iv][:, iu1]
    c = g[iv1][:, iu]
    d = g[iv1][:, iu1]
    return (a * (1 - fu) + b * fu) * (1 - fv)[:, None] + (c * (1 - fu) + d * fu) * fv[:, None]


def _gltf_ao_node(nt):
    """glTF Material Output group node (Occlusion socket) so ORM R-channel exports cleanly as glTF occlusionTexture"""
    grp = bpy.data.node_groups.get('glTF Material Output')
    if grp is None:
        grp = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        grp.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    gn = nt.nodes.new('ShaderNodeGroup')
    gn.node_tree = grp
    return gn


# ---------------------------------------------------------------------------------------------------- atlas relief

def _swatch_relief_kind(name):
    """which procedural micro-relief a plain swatch receives (None = stay flat for chrome, glossy calipers, lenses)"""
    low = name.lower()
    if any(k in low for k in ('chrome', 'lamp', 'lens', 'amber', 'reverse', 'indicator', 'reflector',
                              'screen', 'sensor', 'badge', 'dial', 'metal', 'bolt', 'rim', 'vault')):
        return None
    if low.startswith('cal_') and 'iron' not in low:
        return None
    if 'leather' in low:
        return 'leather'
    if 'carpet' in low:
        return 'carpet'
    if any(k in low for k in ('cloth', 'lining', 'c_red', 'c_tan')):
        return 'cloth'
    if any(k in low for k in ('grille', 'radiator', 'disc_vent')):
        return 'grille'
    if 'seal' in low or low == 'under':
        return 'seal'
    if any(k in low for k in ('cast', 'iron', 'brake')):
        return 'cast'
    if any(k in low for k in ('steel', 'exhaust', 'zinc', 'disc_hat', 'disc_edge')):
        return 'brushed'
    if any(k in low for k in ('rubber', 'pad')):
        return 'rubber'
    if any(k in low for k in ('dash', 'plastic', 'clad', 'interior', 'trim')):
        return 'plastic'
    return None


def _synth_swatch_relief(name, c, rough, metal):
    """tileable (normal, ao, roughness) arrays of shape (c, c, ...) for a tactile swatch cell, or None if smooth"""
    kind = _swatch_relief_kind(name)
    if kind is None:
        return None
    seed = sum((k + 1) * ord(ch) for k, ch in enumerate(name.lower())) % 997 + 17
    U, V = np.meshgrid((np.arange(c) + 0.5) / c, (np.arange(c) + 0.5) / c)
    tile_m = 0.06
    ao = np.ones((c, c), np.float32)
    r_mod = np.zeros((c, c), np.float32)

    if kind == 'leather':
        # pebbled automotive leather grain + fine twin-stitch seam accent
        n1 = _tile_noise(c, c, 12, 12, seed)
        n2 = _tile_noise(c, c, 24, 24, seed + 1)
        pebble = 1.0 - np.abs(n1 * 2.0 - 1.0)
        hm = (pebble * 0.65 + n2 * 0.35) * 0.00024
        # subtle fine stitch dimples along one edge of the pattern
        stitch = _ss(0.03, 0.0, np.abs(V - 0.18)) * (0.5 + 0.5 * np.cos(2.0 * np.pi * U * 12.0))
        hm -= stitch * 0.00018
        ao = 0.94 + 0.06 * pebble - 0.08 * stitch
        r_mod = (0.5 - pebble) * 0.05
    elif kind == 'cloth':
        # woven automotive sport upholstery twill + subtle stitching texture
        diag = np.sin(2.0 * np.pi * (U * 14.0 + V * 14.0))
        weft = np.cos(2.0 * np.pi * U * 14.0) * np.cos(2.0 * np.pi * V * 14.0)
        n1 = _tile_noise(c, c, 16, 16, seed)
        weave = 0.5 + 0.30 * diag + 0.20 * weft
        hm = (weave * 0.72 + n1 * 0.28) * 0.00026
        ao = 0.90 + 0.10 * np.clip(weave, 0.0, 1.0)
        r_mod = (0.5 - weave) * 0.04
    elif kind == 'carpet':
        n1 = _tile_noise(c, c, 16, 16, seed)
        n2 = _tile_noise(c, c, 32, 32, seed + 2)
        hm = (n1 * 0.45 + n2 * 0.55) * 0.00042
        ao = 0.86 + 0.14 * n1
        r_mod = (0.5 - n2) * 0.03
    elif kind == 'grille':
        # crisp honeycomb / radiator fin mesh relief
        gx = np.abs(np.sin(np.pi * U * 8.0))
        gy = np.abs(np.sin(np.pi * V * 8.0))
        mesh_h = np.maximum(1.0 - _ss(0.18, 0.32, gx), 1.0 - _ss(0.18, 0.32, gy))
        hm = mesh_h * 0.00065
        ao = 0.55 + 0.45 * mesh_h
        r_mod = (1.0 - mesh_h) * 0.08
    elif kind == 'seal':
        # rubberized underbody stone-chip stipple
        n1 = _tile_noise(c, c, 10, 10, seed)
        n2 = _tile_noise(c, c, 22, 22, seed + 3)
        hm = (n1 * 0.50 + n2 * 0.50) * 0.00048
        ao = 0.86 + 0.14 * n1
        r_mod = (0.5 - n2) * 0.05
    elif kind == 'cast':
        # sand-cast aluminium / cast-iron micro-pitting
        n1 = _tile_noise(c, c, 12, 12, seed)
        n2 = _tile_noise(c, c, 24, 24, seed + 4)
        hm = (n1 * 0.45 + n2 * 0.55) * 0.00028
        ao = 0.91 + 0.09 * n1
        r_mod = (0.5 - n2) * 0.06
    elif kind == 'brushed':
        # directional brushed / turned metal grain
        n1 = _tile_noise(c, c, 4, 28, seed)
        n2 = _tile_noise(c, c, 8, 32, seed + 5)
        hm = (n1 * 0.65 + n2 * 0.35) * 0.00014
        ao = 0.95 + 0.05 * n1
        r_mod = (0.5 - n1) * 0.05
    elif kind == 'rubber':
        n1 = _tile_noise(c, c, 16, 16, seed)
        n2 = _tile_noise(c, c, 28, 28, seed + 6)
        hm = (n1 * 0.50 + n2 * 0.50) * 0.00024
        ao = 0.92 + 0.08 * n1
        r_mod = (0.5 - n2) * 0.04
    else:  # plastic / dash / trim / clad
        n1 = _tile_noise(c, c, 14, 14, seed)
        n2 = _tile_noise(c, c, 28, 28, seed + 7)
        amp = 0.00028 if 'clad' in name.lower() else 0.00016
        hm = (n1 * 0.50 + n2 * 0.50) * amp
        ao = 0.94 + 0.06 * n1
        r_mod = (0.5 - n2) * 0.04

    nrm = normal_from_height(hm.astype(np.float32), tile_m / c, tile_m / c, wrap_u=True, wrap_v=True)
    r_arr = np.clip(rough + r_mod, 0.04, 1.0).astype(np.float32)
    return nrm, np.clip(ao, 0.0, 1.0).astype(np.float32), r_arr


def _synth_region_normal(name, rgb):
    """tangent-space normal map synthesized from an adopted image region's luminance gradients"""
    low = name.lower()
    lum = (0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]).astype(np.float32)
    wrap_u = (low == 'disc')
    if low == 'disc':
        strength, blur_r = 2.4, 1
    elif any(k in low for k in ('grille', 'mesh', 'vent', 'radiator')):
        strength, blur_r = 2.6, 1
    elif any(k in low for k in ('lamp', 'lens', 'amber', 'indicator', 'reverse')):
        strength, blur_r = 0.95, 1
    elif 'plate' in low:
        strength, blur_r = 0.45, 1
    else:
        strength, blur_r = 0.65, 1
    if blur_r > 0:
        lum = blur(lum, blur_r, wrap_u=wrap_u)
    gx = (np.roll(lum, -1, 1) - np.roll(lum, 1, 1)) * 0.5
    if not wrap_u:
        gx[:, 0] = 0.0
        gx[:, -1] = 0.0
    gy = np.gradient(lum, axis=0)
    gy[0, :] = 0.0
    gy[-1, :] = 0.0
    n = np.stack([-gx * strength, -gy * strength, np.ones_like(lum)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return (n * 0.5 + 0.5).astype(np.float32)


def _synth_atlas_normal(atlas):
    """finalize and unit-normalize an Atlas's tangent-space normal map buffer"""
    v = atlas.nrm * 2.0 - 1.0
    mag = np.linalg.norm(v, axis=-1, keepdims=True)
    v = np.where(mag > 1e-5, v / np.maximum(mag, 1e-5), np.array([0.0, 0.0, 1.0], np.float32))
    return (v * 0.5 + 0.5).astype(np.float32)


# ---------------------------------------------------------------------------------------------------- the atlas

class Atlas:
    """
    One texture set for many plain materials: a cell per material (its colour; roughness, metalness and micro-AO in
    the ORM texture; tactile relief in the tangent-space normal map), cells from the top left, and regions for the
    materials that had an image, packed from the bottom left.
    """

    def __init__(self, name, size=2048, cell=64, fill=('#0f1012', 0.7, 0.0)):
        self.name, self.n, self.cell = name, size, cell
        self.base = np.empty((size, size, 3), np.float32)
        self.base[:] = srgb_f(fill[0])
        self.orm = np.empty((size, size, 3), np.float32)
        self.orm[:] = (1.0, fill[1], fill[2])
        self.nrm = np.empty((size, size, 3), np.float32)
        self.nrm[:] = (0.5, 0.5, 1.0)
        self.where = {}
        self._relief = set()
        self._cells = 0
        self._shelf = [0, 0, 0]
        self._material = None

    def has_relief(self, name):
        """whether a cell swatch carries procedural micro-normal relief (and therefore gets non-degenerate cell UVs)"""
        return name in self._relief

    def swatch(self, name, colour, rough=0.6, metal=0.0):
        """colour: '#rrggbb' or sRGB floats"""
        if name in self.where:
            return
        per = self.n // self.cell
        i, j = self._cells % per, self._cells // per
        self._cells += 1
        y1 = self.n - j * self.cell
        y0, x0 = y1 - self.cell, i * self.cell
        assert y0 >= self._shelf[1] + self._shelf[2], f'atlas {self.name} is full'
        col = srgb_f(colour) if isinstance(colour, str) else colour
        self.base[y0:y1, x0:x0 + self.cell] = col
        relief = _synth_swatch_relief(name, self.cell, rough, metal)
        if relief is not None:
            nrm_tile, ao_tile, r_tile = relief
            self.nrm[y0:y1, x0:x0 + self.cell] = nrm_tile
            self.orm[y0:y1, x0:x0 + self.cell, 0] = ao_tile
            self.orm[y0:y1, x0:x0 + self.cell, 1] = r_tile
            self.orm[y0:y1, x0:x0 + self.cell, 2] = metal
            self._relief.add(name)
        else:
            self.orm[y0:y1, x0:x0 + self.cell] = (1.0, rough, metal)
        self.where[name] = ('cell', (x0 + self.cell / 2) / self.n, (y0 + self.cell / 2) / self.n)

    def region(self, name, rgb, rough=0.6, metal=0.0, orm=None, normal=None, pad=4):
        """rgb: (h, w, 3) sRGB floats, row 0 = bottom; the faces' UVs (0..1) are moved into its place"""
        if name in self.where:
            return
        rgb = np.asarray(rgb, np.float32)[..., :3]
        h, w = rgb.shape[:2]
        while w + 2 * pad > self.n or h + 2 * pad > self.n:
            h2, w2 = (h // 2) * 2, (w // 2) * 2
            rgb = (rgb[:h2:2, :w2:2] + rgb[1:h2:2, :w2:2] + rgb[:h2:2, 1:w2:2] + rgb[1:h2:2, 1:w2:2]) / 4
            if orm is not None:
                orm = (orm[:h2:2, :w2:2] + orm[1:h2:2, :w2:2] + orm[:h2:2, 1:w2:2] + orm[1:h2:2, 1:w2:2]) / 4
            if normal is not None:
                normal = (normal[:h2:2, :w2:2] + normal[1:h2:2, :w2:2] + normal[:h2:2, 1:w2:2] + normal[1:h2:2, 1:w2:2]) / 4
            h, w = rgb.shape[:2]
        x, y, rh = self._shelf
        if x + w + 2 * pad > self.n:
            x, y, rh = 0, y + rh, 0
        cells_bottom = self.n - (-(-self._cells // (self.n // self.cell))) * self.cell
        assert y + h + 2 * pad <= cells_bottom, f'atlas {self.name} is full'
        self.base[y:y + h + 2 * pad, x:x + w + 2 * pad] = np.pad(rgb, ((pad, pad), (pad, pad), (0, 0)), mode='edge')
        if orm is None:
            self.orm[y:y + h + 2 * pad, x:x + w + 2 * pad] = (1.0, rough, metal)
        else:
            self.orm[y:y + h + 2 * pad, x:x + w + 2 * pad] = np.pad(orm, ((pad, pad), (pad, pad), (0, 0)), mode='edge')
        nrm_reg = normal if normal is not None else _synth_region_normal(name, rgb)
        self.nrm[y:y + h + 2 * pad, x:x + w + 2 * pad] = np.pad(nrm_reg[..., :3], ((pad, pad), (pad, pad), (0, 0)), mode='edge')
        self.where[name] = ('rect', (x + pad) / self.n, (y + pad) / self.n, (x + pad + w) / self.n, (y + pad + h) / self.n)
        self._shelf = [x + w + 2 * pad, y, max(rh, h + 2 * pad)]

    def adopt(self, mat, name=None):
        """a place for a Blender material: its Principled colour / roughness / metalness, or its image as a region"""
        name = name or mat.name
        if name in self.where:
            return
        p = mat.node_tree.nodes.get('Principled BSDF')
        rough = p.inputs['Roughness'].default_value
        metal = p.inputs['Metallic'].default_value
        sock = p.inputs['Base Color']
        img, tint = None, None
        if sock.is_linked:
            n = sock.links[0].from_node
            if n.type == 'MIX':            # image × colour (whichever of the node's A / B pairs was wired)
                a = next((i for i in n.inputs if i.name == 'A' and i.is_linked), None)
                b = n.inputs[7]
                tint = np.array(b.default_value[:3], np.float32)
                n = a.links[0].from_node if a is not None else None
            if n is not None and n.type == 'TEX_IMAGE':
                img = n.image
        if img is None:
            self.swatch(name, tuple(_to_srgb(np.array(sock.default_value[:3]))), rough, metal)
            return
        w, h = img.size
        px = np.empty(w * h * 4, np.float32)
        img.pixels.foreach_get(px)
        rgb = px.reshape(h, w, 4)[..., :3]
        while max(w, h) > self.n // 2:                     # a picture never takes more than a quarter of the atlas
            rgb = (rgb[0::2, 0::2] + rgb[1::2, 0::2] + rgb[0::2, 1::2] + rgb[1::2, 1::2]) / 4
            h, w = rgb.shape[:2]
        if tint is not None:
            rgb = _to_srgb(_to_lin(rgb) * tint)
        self.region(name, rgb, rough, metal)

    def material(self):
        if self._material is None:
            _free_name(self.name)
            m = bpy.data.materials.new(self.name)
            m.use_nodes = True
            nt = m.node_tree
            p = nt.nodes.get('Principled BSDF')
            base = nt.nodes.new('ShaderNodeTexImage')
            base.image = new_image(f'{self.name}_base', self.base)
            orm = nt.nodes.new('ShaderNodeTexImage')
            orm.image = new_image(f'{self.name}_orm', self.orm, colour=False)
            _tinted_base(nt, p, base)
            sep = nt.nodes.new('ShaderNodeSeparateColor')
            nt.links.new(orm.outputs[0], sep.inputs[0])
            nt.links.new(sep.outputs[1], p.inputs['Roughness'])
            nt.links.new(sep.outputs[2], p.inputs['Metallic'])
            gn = _gltf_ao_node(nt)
            nt.links.new(sep.outputs[0], gn.inputs[0])
            tn = nt.nodes.new('ShaderNodeTexImage')
            tn.image = new_image(f'{self.name}_normal', _synth_atlas_normal(self), colour=False)
            nm = nt.nodes.new('ShaderNodeNormalMap')
            nt.links.new(tn.outputs[0], nm.inputs['Color'])
            nt.links.new(nm.outputs[0], p.inputs['Normal'])
            lin = _to_lin(self.base).mean((0, 1))
            m.diffuse_color = (*lin, 1.0)
            # the autobahn's traffic copies take ONE colour per material, the texture's mean (trafficModels.ts
            # roleOf): above a luminance of 0.08 a material with a metalness map counts as bright metal
            print(f'CC atlas {self.name}: mean luminance {0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]:.3f}')
            self._material = m
        # which swatch was which material of the car's script (glTF extras): the precision gate tells the lenses
        # and the parts inside an atlas apart by it; the game does not read it
        self._material['swatches'] = json.dumps({'size': self.n, 'cell': self.cell / self.n, 'where': {
            k: [v[0]] + [round(x, 5) for x in v[1:]] for k, v in self.where.items()}}, separators=(',', ':'))
        return self._material


def _free_name(name):
    """a material of this name gives it up (Blender would call the new one name.001, and the game goes by names)"""
    old = bpy.data.materials.get(name)
    if old is not None:
        old.name = f'{name}_src'


def _tinted_base(nt, p, tex):
    """base colour = texture × the vertex colour `Col` (the baked sky share): the exporter writes it as COLOR_0"""
    col = nt.nodes.new('ShaderNodeVertexColor')
    col.layer_name = 'Col'
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1.0
    # (a Mix node has an A / B / Result per data type: the colour ones are 6, 7 and 2)
    nt.links.new(tex.outputs['Color'], mix.inputs[6])
    nt.links.new(col.outputs['Color'], mix.inputs[7])
    nt.links.new(mix.outputs[2], p.inputs['Base Color'])


# ---------------------------------------------------------------------------------------------------- consolidation

def _pivot(obj):
    p = obj.parent
    while p is not None and p.type == 'MESH':
        p = p.parent
    return p


def _under_wheel(obj):
    p = obj
    while p is not None:
        if WHEEL.match(p.name):
            return p
        p = p.parent
    return None


def apply_modifiers(root):
    dg = bpy.context.evaluated_depsgraph_get()
    for o in [o for o in root.children_recursive if o.type == 'MESH' and len(o.modifiers)]:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        o.modifiers.clear()
        o.data = me


def _cell_box_uvs(vs, cx, cy, cell_uv, tile=0.08):
    """per-face box-projected UVs strictly inside the safe inner 72% of a swatch cell (non-degenerate tangents, no bleed)"""
    if len(vs) < 3:
        return [(cx, cy)] * len(vs)
    fn = (vs[1].co - vs[0].co).cross(vs[2].co - vs[0].co)
    ax = max(range(3), key=lambda k: abs(fn[k]))
    i0, i1 = ((1, 2), (0, 2), (0, 1))[ax]
    us = [v.co[i0] for v in vs]
    vs_ = [v.co[i1] for v in vs]
    u0, u1 = min(us), max(us)
    v0, v1 = min(vs_), max(vs_)
    su = max(tile, u1 - u0, 1e-5)
    sv = max(tile, v1 - v0, 1e-5)
    um, vm = (u0 + u1) * 0.5, (v0 + v1) * 0.5
    span = cell_uv * 0.72
    return [(cx + (u - um) / su * span, cy + (v - vm) / sv * span) for u, v in zip(us, vs_)]


def consolidate(root, trim, rim, keep=LIVE, own=('tire', 'plate')):
    """
    Move every face whose material is neither swapped by the game (`keep`) nor has a texture set of its own (`own`)
    into one object per moving part, with the atlas material: `rim` for what hangs on a wheel, `trim` for the rest.
    Returns the new objects.
    """
    bpy.context.view_layer.update()
    apply_modifiers(root)
    bpy.context.view_layer.update()
    skip = set(keep) | set(own)
    targets = {}                # (pivot name | object name, atlas name) → dict(bm, uv, parent, atlas, name, obj)
    for o in [o for o in root.children_recursive if o.type == 'MESH']:
        me = o.data
        names = [m.name if m else None for m in me.materials]
        if not any(n and n not in skip for n in names):
            continue
        atlas = rim if _under_wheel(o) is not None else trim
        for m in me.materials:
            if m and m.name not in skip:
                atlas.adopt(m)
        pivot = _pivot(o)
        named = bool(KEEP.search(o.name))
        key = (o.name if named else pivot.name, atlas.name)
        t = targets.get(key)
        if t is None:
            bm = bmesh.new()
            t = targets[key] = dict(bm=bm, uv=bm.loops.layers.uv.new('UVMap'), parent=pivot, atlas=atlas,
                                    name=o.name if named else f'{pivot.name}_{atlas.name}')
        src = bmesh.new()
        src.from_mesh(me)
        suv = src.loops.layers.uv.active
        M = pivot.matrix_world.inverted() @ o.matrix_world
        vmap, moved = {}, []
        cell_uv = atlas.cell / atlas.n
        for f in src.faces:
            n = names[f.material_index] if f.material_index < len(names) else None
            if n is None or n in skip:
                continue
            moved.append(f)
            vs = []
            for v in f.verts:
                if v not in vmap:
                    vmap[v] = t['bm'].verts.new(M @ v.co)
                vs.append(vmap[v])
            try:
                nf = t['bm'].faces.new(vs)
            except ValueError:
                continue
            nf.smooth = f.smooth
            w = atlas.where[n]
            if w[0] == 'cell':
                if atlas.has_relief(n):
                    cuvs = _cell_box_uvs(vs, w[1], w[2], cell_uv)
                    for l1, uv in zip(nf.loops, cuvs):
                        l1[t['uv']].uv = uv
                else:
                    for l1 in nf.loops:
                        l1[t['uv']].uv = (w[1], w[2])
            else:
                for l0, l1 in zip(f.loops, nf.loops):
                    uv = l0[suv].uv if suv is not None else (0.5, 0.5)
                    l1[t['uv']].uv = (w[1] + min(1.0, max(0.0, uv[0])) * (w[3] - w[1]), w[2] + min(1.0, max(0.0, uv[1])) * (w[4] - w[2]))
        # the sharp edges go with the faces
        for e in src.edges:
            if not e.smooth and e.verts[0] in vmap and e.verts[1] in vmap:
                ne = t['bm'].edges.get((vmap[e.verts[0]], vmap[e.verts[1]]))
                if ne is not None:
                    ne.smooth = False
        if len(moved) == len(src.faces):
            src.free()
            bpy.data.objects.remove(o)
            continue
        bmesh.ops.delete(src, geom=moved, context='FACES')
        src.to_mesh(me)
        src.free()
    out = []
    for t in targets.values():
        me = bpy.data.meshes.new(t['name'])
        t['bm'].to_mesh(me)
        t['bm'].free()
        me.materials.append(t['atlas'].material())
        ob = bpy.data.objects.new(t['name'], me)
        bpy.context.scene.collection.objects.link(ob)
        ob.parent = t['parent']
        out.append(ob)
    bpy.context.view_layer.update()
    return out


# ---------------------------------------------------------------------------------------------------- sky share

def _hemisphere(n):
    """n directions over the hemisphere about +z, cosine weighted (a fixed, even pattern)"""
    out = []
    g = (1 + 5 ** 0.5) / 2
    for i in range(n):
        r = math.sqrt((i + 0.5) / n)
        a = 2 * math.pi * i / g
        out.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(max(0.0, 1 - r * r)))))
    return out


def _occluders(objects, skip=('glass',), ground=None):
    verts, polys = [], []
    for o in objects:
        me = o.data
        names = [m.name if m else '' for m in me.materials]
        M = o.matrix_world
        base = len(verts)
        verts.extend(M @ v.co for v in me.vertices)
        for p in me.polygons:
            if p.material_index < len(names) and names[p.material_index] in skip:      # (a mesh with fewer slots than indices)
                continue
            polys.append([base + i for i in p.vertices])
    if ground is not None:
        base = len(verts)
        verts.extend(Vector(c) for c in ((-20, -20, ground), (20, -20, ground), (20, 20, ground), (-20, 20, ground)))
        polys.append([base, base + 1, base + 2, base + 3])
    return BVHTree.FromPolygons(verts, polys, all_triangles=False)


def bake_ao(root, objects, reach=0.55, rays=32, floor=0.16, power=0.9, wheel=(0.38, 0.22)):
    """
    The vertex colour `Col` of `objects`: the share of the sky each corner sees, floor … 1. Occluders: every mesh of
    the car but the glass, and the ground; for what hangs on a wheel, that wheel's own parts only (it turns), with
    the reach and floor of `wheel` (a disc behind its spokes is in half shade, not in the dark).
    A corner that sees nothing is tried from its other side too: a sheet whose faces were wound inwards (a plate
    laid on the bumper) is drawn double-sided by the game and would else be baked as if it were inside the car.
    """
    bpy.context.view_layer.update()
    meshes = [o for o in root.children_recursive if o.type == 'MESH']
    everything = _occluders(meshes, ground=0.0)
    wheels = {}
    dirs = _hemisphere(rays)
    for o in objects:
        w = _under_wheel(o)
        far, low = reach, floor
        if w is None:
            bvh = everything
        else:
            far, low = wheel
            # the pivot of the whole wheel (wheel_xx), also for what hangs on its spin node
            while w.parent is not None and WHEEL.match(w.parent.name):
                w = w.parent
            if w.name not in wheels:
                wheels[w.name] = _occluders([m for m in meshes if m is w or w in _ancestors(m)])
            bvh = wheels[w.name]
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
                    p = M @ me.vertices[loop.vertex_index].co + m_ * 0.004
                    t = m_.orthogonal().normalized()
                    b = m_.cross(t)
                    hit = 0.0
                    for d in dirs:
                        w_ = t * d.x + b * d.y + m_ * d.z
                        loc, _, _, dist = bvh.ray_cast(p, w_, far)
                        if loc is not None:
                            hit += 1.0 - 0.6 * dist / far
                    c = max(c, max(0.0, 1 - hit / rays))
                    if c > 0.12:
                        break
                c = cache[key] = low + (1 - low) * c ** power
            cols[li, :3] = c
        attr = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        attr.data.foreach_set('color', cols.ravel())
        me.color_attributes.active_color = attr
        me.color_attributes.render_color_index = me.color_attributes.find('Col')
        me.update()


def _ancestors(o):
    out = []
    p = o.parent
    while p is not None:
        out.append(p)
        p = p.parent
    return out


# ---------------------------------------------------------------------------------------------------- tyres

def tyre(mesh, r_out, r_rim, width, rim_width, grooves=3, seg=64, repeats=4, mat='tire'):
    """
    A tyre for a LEFT wheel round the origin (outer face +x): inner bead → rim-protector lip → sidewall → shoulder →
    tread with `grooves` cut round it → outer bead. UV: u = round the wheel (`repeats` tiles), v: 0 … 0.25 the inner
    sidewall, 0.25 … 0.75 across the tread (by x), 0.75 … 1 the outer sidewall. Returns what the texture needs to know.
    """
    W, H = width, r_out - r_rim
    hb = rim_width / 2
    T = W / 2 - 0.014                    # half the tread zone (shoulder to shoulder)
    # the sidewall, rim-protector bead lip → sidewall bulge → shoulder (x negative: the inner side)
    side = K.Spline([(-(hb + 0.014), r_rim + 0.022), (-(W / 2 - 0.004), r_rim + 0.34 * H), (-W / 2, r_rim + 0.54 * H),
                     (-(W / 2 - 0.004), r_rim + 0.75 * H), (-(W / 2 - 0.010), r_out - 0.024), (-(T + 0.004), r_out - 0.010),
                     (-T, r_out - 0.0045)])
    # bead seat + subtle rim-protector ridge right above the rim flange
    half = [(-(hb + 0.001), r_rim + 0.004), (-(hb + 0.009), r_rim + 0.010),
            (-(hb + 0.016), r_rim + 0.016)] + [side.at(k / 9) for k in range(10)]
    gw = 0.009 if W < 0.2 else 0.011
    gd = 0.007
    centres = [(-1 + 2 * (k + 1) / (grooves + 1)) * (T - 0.012) * 1.12 for k in range(grooves)]

    def crown(x):
        return r_out - 0.0045 * (x / T) ** 2

    tread = []
    x_prev = -T
    for xc in centres:
        tread.append(((x_prev + xc - gw / 2) / 2, None))
        tread += [(xc - gw / 2, None), (xc - gw / 2 + 0.0012, -gd), (xc + gw / 2 - 0.0012, -gd), (xc + gw / 2, None)]
        x_prev = xc + gw / 2
    tread.append(((x_prev + T) / 2, None))
    tread = [(x, crown(x) + (d or 0.0)) for x, d in tread]
    prof = half + tread + [(-x, r) for x, r in reversed(half)]
    # v: by arc length on the sidewalls, by x across the tread
    L = [0.0]
    for a, b in zip(half[:-1], half[1:]):
        L.append(L[-1] + math.dist(a, b))
    vs = [0.25 * l / L[-1] for l in L] + [0.25 + 0.5 * (x + T) / (2 * T) for x, _ in tread] + [1 - 0.25 * l / L[-1] for l in reversed(L)]
    mesh.lathe(prof, seg, mats=mat, uv=lambda k, u: (u * repeats, vs[k]))
    return dict(tread=2 * T, sidewall=L[-1], round=2 * math.pi * r_out / repeats, grooves=[(x + T) / (2 * T) for x in centres],
                groove=gw / (2 * T), width=W, r_out=r_out, r_rim=r_rim)


def tyre_material(info, brand='NOCTURNE', size='185/60R14 82H', name='tire', w=2048, h=1024):
    """
    The tyre's 2048×1024 texture set from `tyre()`'s layout: sharp chamfered tread blocks, curved drainage channels,
    multi-angle sipes and shoulder slots, a sidewall with crisp raised lettering (a brand of our own and the size),
    velvet-textured radial serration band, rim-protector bead ribs, shoulder wear and fine road dust. Base colour,
    ORM (with Occlusion) and a normal map; the base colour takes the baked sky share (vertex colour).
    """
    U, V = np.meshgrid((np.arange(w) + 0.5) / w, (np.arange(h) + 0.5) / h)
    in_tread = (V > 0.25) & (V < 0.75)
    t = np.clip((V - 0.25) / 0.5, 0.0, 1.0)               # across the tread
    height = np.zeros((h, w), np.float32)                 # metres, 0 = the surface

    # ---- tread: circumferential grooves are geometry; here the chamfered lateral blocks & multi-angle sipes
    pitch = 18
    g = info['grooves']
    gw = info['groove']
    edges = [0.0] + [x for c in g for x in (c - gw / 2, c + gw / 2)] + [1.0]
    ribs = list(zip(edges[0::2], edges[1::2]))
    cut = np.zeros((h, w), np.float32)
    for k, (a, b) in enumerate(ribs):
        bw = max(b - a, 1e-4)
        u_rib = (t - a) / bw                              # 0..1 across this rib
        inside = _ss(a, a + 0.004, t) * (1.0 - _ss(b - 0.004, b, t)) * in_tread.astype(np.float32)
        mid = (a + b) * 0.5
        if k in (0, len(ribs) - 1):
            # outer & inner shoulder blocks: curved sweeping lateral drainage channels + secondary angled sipes
            sweep = 0.26 * (u_rib if k == 0 else (1.0 - u_rib))
            ph = (U * pitch + (0.5 if k else 0.0) + sweep) % 1.0
            reach = (1.0 - _ss(0.76, 0.86, u_rib)) if k == 0 else _ss(0.14, 0.24, u_rib)
            slot = (1.0 - _ss(0.085, 0.125, np.abs(ph - 0.5))) * inside * reach
            cut = np.maximum(cut, slot * 0.0060)
            # fine secondary chamfered sipe bisecting each shoulder block
            ph2 = (U * pitch + (0.0 if k else 0.5) + sweep * 0.85) % 1.0
            sipe = (1.0 - _ss(0.018, 0.032, np.abs(ph2 - 0.5))) * inside
            cut = np.maximum(cut, sipe * 0.0024)
            # subtle longitudinal tie-bar notch near the groove edge
            tie = (1.0 - _ss(0.03, 0.055, np.abs(ph - 0.22))) * inside * (1.0 - reach)
            cut = np.maximum(cut, tie * 0.0028)
        else:
            # inner ribs: dual-angle herringbone sipes, reversing across ribs, plus biting groove-edge notches
            slant = 0.95 if k % 2 else -0.95
            ph = (U * pitch * 1.5 + (t - mid) / bw * slant + 0.25 * k) % 1.0
            sipe = (1.0 - _ss(0.038, 0.062, np.abs(ph - 0.5))) * inside
            cut = np.maximum(cut, sipe * 0.0034)
            # counter-angled micro-sipe for high-grip wet-weather tread realism
            ph_c = (U * pitch * 1.5 - (t - mid) / bw * slant * 0.6 + 0.75 + 0.25 * k) % 1.0
            sipe_c = (1.0 - _ss(0.014, 0.026, np.abs(ph_c - 0.5))) * inside * (1.0 - _ss(0.32, 0.44, np.abs(u_rib - 0.5)))
            cut = np.maximum(cut, sipe_c * 0.0018)
            # chamfered biting notches along both rib edges
            ph_n = (U * pitch * 1.5 + 0.25 * k) % 1.0
            notch = (1.0 - _ss(0.095, 0.135, np.abs(ph_n - 0.5))) * inside * _ss(0.30, 0.38, np.abs(t - mid) / bw)
            cut = np.maximum(cut, notch * 0.0044)
    height -= cut

    groove = np.zeros((h, w), np.float32)
    twi = np.zeros((h, w), np.float32)
    for c in g:
        in_g = (in_tread & (np.abs(t - c) < gw / 2)).astype(np.float32)
        groove = np.maximum(groove, in_g)
        # subtle tread-wear indicator bridge bars inside the circumferential grooves
        twi = np.maximum(twi, in_g * (1.0 - _ss(0.012, 0.020, np.abs(((U * 2.0 + 0.25) % 1.0) - 0.5))))
    height += twi * 0.0016

    # ---- sidewalls: crisp raised lettering on the outer sidewall, velvet radial serrations, rim-protector bead ribs
    px_v = info['sidewall'] / (0.25 * h)                  # metres per pixel across a sidewall
    letters = np.zeros((h, w), np.float32)
    band = int(0.25 * h)
    half_w = w // 2
    rows0 = h - band                                      # outer sidewall rows: v 0.75 (shoulder) … 1 (bead)
    cap1 = min(0.54, 0.024 / (px_v * band))               # brand: 24 mm caps
    cap2 = min(0.28, 0.011 / (px_v * band))               # size: 11 mm
    m1 = text_mask(brand, half_w, band, height=cap1, font=FONT_BLACK, spacing=1.18)
    m2 = text_mask(size, half_w, band, height=cap2, spacing=1.12)
    tile = np.zeros((band, w), np.float32)
    shift = int(band * 0.05)
    tile[:, :half_w] = np.roll(m1, shift, 0)
    tile[:, half_w:] = np.roll(m2, shift, 0)
    letters[rows0:, :] = tile[::-1, ::-1]
    letters = blur(letters, 1)
    height += letters * 0.0010

    # concentric sidewall moulding ribs + rim-protector bead ribs (both sides)
    ribs_spec = (
        (0.766, 0.0045, 0.00075),   # shoulder buttress rib
        (0.782, 0.0022, 0.00045),   # upper decorative ring
        (0.822, 0.0022, 0.00045),   # lower ring framing the serration band
        (0.938, 0.0038, 0.00080),   # rim-protector bead crest
        (0.953, 0.0030, 0.00065),   # bead rib 2
        (0.967, 0.0030, 0.00065),   # bead rib 3
        (0.980, 0.0028, 0.00055),   # bead flange seat rib
    )
    for v0, wd, hh in ribs_spec:
        for vv in (v0, 1.0 - v0):
            rib_m = 1.0 - _ss(wd * 0.35, wd * 0.65, np.abs(V - vv))
            height += rib_m * hh

    # fine radial serrations in a velvet-black band under the shoulder (both sides)
    ser_band = (((V > 0.786) & (V < 0.818)) | ((V < 0.214) & (V > 0.182))).astype(np.float32)
    ser_wave = 0.5 + 0.5 * np.cos(2.0 * np.pi * U * 320.0)
    height += ser_band * ser_wave * 0.00038

    # fine radial bead-seat knurling right next to the rim flange
    knurl_band = ((V > 0.984) | (V < 0.016)).astype(np.float32)
    height += knurl_band * (0.5 + 0.5 * np.cos(2.0 * np.pi * U * 220.0)) * 0.00025

    # fine rubber micro-grain so close-ups break up specular cleanly
    grain = noise(h, w, 96, 48, seed=19)
    height += (grain - 0.5) * 0.00010

    hm = blur(height, 1)
    du = info['round'] / w
    dv = np.where(V[:, :1] < 0.25, px_v, np.where(V[:, :1] > 0.75, px_v, info['tread'] / (0.5 * h)))
    nrm = normal_from_height(hm, du, dv)

    # ---- colour, shoulder wear, dust & roughness
    dust = noise(h, w, 14, 8, seed=7) * 0.55 + noise(h, w, 56, 28, seed=8) * 0.45
    base = np.empty((h, w, 3), np.float32)
    base[:] = srgb_f('#19191b')
    # smooth shoulder wear feathering across crown into scrubbed running rubber
    crown_mask = _ss(0.21, 0.27, V) * (1.0 - _ss(0.73, 0.79, V))
    wear = crown_mask * (1.0 - _ss(0.0002, 0.0012, cut)) * (1.0 - groove)
    base = base * (1.0 - wear[..., None]) + np.array(srgb_f('#28282a'), np.float32) * wear[..., None]
    # velvet-dark contrast in the serrated sidewall band
    base *= (1.0 - 0.12 * ser_band)[..., None]
    # darken tread channels & sipes
    lows = np.clip(cut / 0.0045, 0.0, 1.0)[..., None]
    base = base * (1.0 - 0.58 * lows)
    # fine road dust in grooves, sipes and near the lower sidewall/bead
    bead_dust = ((V > 0.90) | (V < 0.10)).astype(np.float32) * 0.25
    dusty = (np.clip(groove + lows[..., 0], 0.0, 1.0) * 0.48 + (~in_tread) * np.clip(dust - 0.46, 0.0, 1.0) * 0.65 + bead_dust * dust)[..., None]
    dusty = np.clip(dusty, 0.0, 0.85)
    base = base * (1.0 - dusty) + np.array(srgb_f('#3a332b'), np.float32) * dusty * 0.88 + base * dusty * 0.12
    # crisp satin sheen on raised sidewall lettering
    base += (letters * 0.018)[..., None]

    rough = (0.77 + 0.17 * crown_mask + 0.07 * ser_band + (grain - 0.5) * 0.04).astype(np.float32)
    rough = rough - letters * 0.16 + dusty[..., 0] * 0.10
    ao = 1.0 - 0.62 * np.clip(blur(lows[..., 0] + groove * 0.9, 2), 0.0, 1.0) - 0.12 * ser_band * (1.0 - ser_wave)
    orm = np.stack([np.clip(ao, 0.0, 1.0), np.clip(rough, 0.0, 1.0), np.zeros_like(rough)], -1)

    _free_name(name)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes.get('Principled BSDF')
    tb = nt.nodes.new('ShaderNodeTexImage')
    tb.image = new_image(f'{name}_base', base)
    _tinted_base(nt, p, tb)
    to = nt.nodes.new('ShaderNodeTexImage')
    to.image = new_image(f'{name}_orm', orm, colour=False)
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(to.outputs[0], sep.inputs[0])
    nt.links.new(sep.outputs[1], p.inputs['Roughness'])
    nt.links.new(sep.outputs[2], p.inputs['Metallic'])
    gn = _gltf_ao_node(nt)
    nt.links.new(sep.outputs[0], gn.inputs[0])
    tn = nt.nodes.new('ShaderNodeTexImage')
    tn.image = new_image(f'{name}_normal', nrm, colour=False)
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(tn.outputs[0], nm.inputs['Color'])
    nt.links.new(nm.outputs[0], p.inputs['Normal'])
    m.diffuse_color = K.srgb('#1b1b1c')
    return m


def turned(mesh, name=None):
    """a left wheel's part for the right side: turned half round about the vertical (not mirrored: lettering and the
    winding stay right)"""
    out = K.Mesh(name or mesh.name)
    out.merge(mesh)
    out.transform(Matrix.Rotation(math.pi, 4, 'Z'))        # Blender z = the game's y
    return out


# ---------------------------------------------------------------------------------------------------- brakes

def disc_maps(w=1024, h=256, seed=3, drilled=True, slotted=True):
    """
    Full PBR texture set `(rgb, orm, normal)` for the brake rotor friction face (u = once round the disc,
    v = inner → outer edge): crisp concentric lathe turning marks, pad-sweep sheen & heat banding, oxidized rusty
    inner/outer unworn margins, cross-drilled chamfered cooling holes and angled curved gas-evacuation slots.
    """
    rng = np.random.default_rng(seed)
    U, V = np.meshgrid((np.arange(w) + 0.5) / w, (np.arange(h) + 0.5) / h)

    # concentric lathe / pad-sweep turning score marks (multi-frequency radial rings + fine circumferential grain)
    r_coarse = rng.random((h, 1), dtype=np.float32)
    r_fine = np.sin(2.0 * np.pi * V * 46.0 + 0.7) * 0.5 + 0.5
    r_micro = np.sin(2.0 * np.pi * V * 128.0 + 2.1) * 0.5 + 0.5
    u_var = noise(h, w, 24, 12, seed=seed + 11)
    scores = r_coarse * 0.45 + r_fine * 0.35 + r_micro * 0.20

    # swept metal tone + subtle heat-temper golden/blue variation across the pad track
    base_lum = 0.44 + 0.14 * scores + 0.04 * (u_var - 0.5)
    heat = np.exp(-((V - 0.52) / 0.24) ** 2)
    rgb = np.stack([
        base_lum * (1.00 + 0.03 * heat),
        base_lum * (0.99 + 0.01 * heat),
        base_lum * (0.98 + 0.04 * (1.0 - heat)),
    ], -1).astype(np.float32)

    # rusty unworn inner collar (v < 0.10) & outer lip (v > 0.94)
    margin = np.clip(np.maximum((0.105 - V) / 0.055, (V - 0.935) / 0.045), 0.0, 1.0)
    rust_n = noise(h, w, 32, 16, seed=seed + 23)
    rust_col = np.array(srgb_f('#49382c'), np.float32) * (0.85 + 0.30 * rust_n[..., None])
    rgb = rgb * (1.0 - margin[..., None]) + rust_col * margin[..., None]

    # physical heightmap (metres) for crisp tangent-space normal map
    hm = (scores - 0.5) * 0.00022 + margin * 0.00032
    ao = np.ones((h, w), np.float32) * (1.0 - 0.18 * margin)
    rough = (0.24 + 0.14 * (1.0 - scores) + 0.05 * u_var) * (1.0 - margin) + (0.78 + 0.10 * rust_n) * margin
    metal = 0.95 * (1.0 - margin) + 0.32 * margin

    # physical circumference at radius V (approximate 320 mm rotor: inner ~0.50 m, outer ~1.02 m, span ~0.085 m)
    circ_v = 0.50 + 0.52 * V
    span_m = 0.085

    if drilled:
        # 12 curved 3-hole cross-drilled cooling clusters (physically circular in 3D at every radius)
        n_groups = 12
        hole_depth = np.zeros((h, w), np.float32)
        hole_core = np.zeros((h, w), np.float32)
        for v_h, u_off in ((0.27, -0.016), (0.52, 0.0), (0.77, 0.016)):
            du_wrap = ((U * n_groups - (u_off * n_groups) + 0.5) % 1.0 - 0.5) / n_groups
            dx = du_wrap * circ_v
            dy = (V - v_h) * span_m
            dist = np.sqrt(dx * dx + dy * dy)
            # chamfered countersink (radius 4.4 mm → core hole 2.9 mm)
            hole_depth = np.maximum(hole_depth, 1.0 - _ss(0.0026, 0.0044, dist))
            hole_core = np.maximum(hole_core, 1.0 - _ss(0.0022, 0.0031, dist))
        hm -= hole_depth * 0.0018
        rgb = rgb * (1.0 - 0.88 * hole_core[..., None]) + np.array(srgb_f('#111010'), np.float32) * (0.88 * hole_core[..., None])
        ao = np.minimum(ao, 1.0 - 0.84 * hole_core - 0.25 * (hole_depth - hole_core))
        rough = rough * (1.0 - hole_core) + 0.88 * hole_core
        metal = metal * (1.0 - hole_core) + 0.18 * hole_core

    if slotted:
        # 6 curved angled gas-evacuation slots between alternating drill clusters
        n_slots = 6
        u_s = ((U * n_slots + 0.25 - (V - 0.5) * 0.22 + 0.5) % 1.0 - 0.5) / n_slots
        dx_s = np.abs(u_s * circ_v)
        in_span = _ss(0.15, 0.20, V) * (1.0 - _ss(0.84, 0.89, V))
        slot_mask = (1.0 - _ss(0.0011, 0.0022, dx_s)) * in_span
        slot_core = (1.0 - _ss(0.0008, 0.0014, dx_s)) * in_span
        hm -= slot_mask * 0.0012
        rgb = rgb * (1.0 - 0.72 * slot_core[..., None]) + np.array(srgb_f('#181716'), np.float32) * (0.72 * slot_core[..., None])
        ao = np.minimum(ao, 1.0 - 0.72 * slot_core - 0.20 * (slot_mask - slot_core))
        rough = rough * (1.0 - slot_core) + 0.82 * slot_core
        metal = metal * (1.0 - slot_core) + 0.28 * slot_core

    hm = blur(hm.astype(np.float32), 1, wrap_u=True)
    nrm = normal_from_height(hm, 0.76 / w, span_m / h, wrap_u=True)
    orm = np.stack([np.clip(ao, 0.0, 1.0), np.clip(rough, 0.0, 1.0), np.clip(metal, 0.0, 1.0)], -1).astype(np.float32)
    return np.clip(rgb, 0.0, 1.0).astype(np.float32), orm, nrm


def disc_image(w=1024, h=256, seed=3, drilled=True, slotted=True):
    """the friction face sRGB array (u = round the disc, v = inner → outer edge): scored, drilled & slotted"""
    return disc_maps(w=w, h=h, seed=seed, drilled=drilled, slotted=slotted)[0]


def brake_disc(mesh, r_disc, x_face, thick=0.022, r_hat=0.075, hat=0.034, vented=True, seg=56):
    """
    A ventilated brake disc for a LEFT wheel: the outer friction face at x_face (from the wheel's centre plane),
    chamfered perimeter with radial cooling vanes inside the vent channel, stepped rotor hat with floating-rotor
    bobbins and hub lug studs. Materials: disc (its maps: disc_maps()), disc_edge, disc_vent, disc_hat, cal_bolt.
    """
    xi = x_face - thick
    ch = min(0.0014, thick * 0.10)
    r_bore = min(0.030, r_hat * 0.42)
    prof = [(xi, r_hat + 0.004)]
    mats = []

    def step(pt, mat):
        prof.append(pt)
        mats.append(mat)

    step((xi, r_disc - ch), 'disc')
    step((xi + ch, r_disc), 'disc_edge')
    g0 = xi + thick * 0.34
    g1 = xi + thick * 0.66
    if vented and thick > 0.014:
        vc = min(0.0014, (g1 - g0) * 0.22)
        step((g0 - vc, r_disc), 'disc_edge')
        step((g0, r_disc - vc), 'disc_edge')
        step((g0, r_disc - 0.014), 'disc_vent')
        step((g1, r_disc - 0.014), 'disc_vent')
        step((g1, r_disc - vc), 'disc_vent')
        step((g1 + vc, r_disc), 'disc_edge')
    step((x_face - ch, r_disc), 'disc_edge')
    step((x_face, r_disc - ch), 'disc_edge')
    step((x_face, r_hat + 0.002), 'disc')
    # stepped rotor hat with chamfered bobbin shoulder & center bore recess
    step((x_face + 0.003, r_hat), 'disc_hat')
    step((x_face + min(0.009, hat * 0.32), r_hat - 0.003), 'disc_hat')
    step((x_face + min(0.011, hat * 0.38), r_hat - 0.010), 'disc_hat')
    step((x_face + max(0.012, hat - 0.003), r_hat - 0.012), 'disc_hat')
    step((x_face + hat, r_hat - 0.016), 'disc_hat')
    step((x_face + hat, r_bore), 'disc_hat')
    step((x_face + max(0.004, hat - 0.005), max(0.004, r_bore - 0.002)), 'disc_hat')
    step((x_face + max(0.004, hat - 0.005), 0.0), 'disc_hat')

    span = max(r_disc - r_hat, 1e-4)

    def uv(k, u):
        return (u, min(1.0, max(0.0, (prof[k][1] - r_hat) / span)))

    mesh.lathe(prof, seg, mats=lambda k: mats[k], uv=uv)

    # radial cooling vanes inside the vented perimeter channel
    if vented and thick > 0.014:
        n_vanes = 28
        vx0, vx1 = g0 + 0.0005, g1 - 0.0005
        vr0, vr1 = r_disc - 0.0135, r_disc - 0.0018
        vt = 0.0016
        for k in range(n_vanes):
            a = 2.0 * math.pi * k / n_vanes
            v_m = K.Mesh('vane')
            v_m.box('disc_edge', vx0, vx1, vr0, vr1, -vt, vt, smooth=False)
            v_m.warp(lambda p, r0=vr0, r1=vr1: (p[0], p[1], p[2] + (p[1] - r0) / max(r1 - r0, 1e-4) * 0.0045))
            v_m.warp(lambda p, a_=a: K.rot_x(p, a_))
            mesh.merge(v_m)

    # floating-rotor hat mounting bobbins around the stepped collar
    n_bobbins = 10
    r_bob = r_hat - 0.0065
    x_bob = x_face + min(0.006, hat * 0.24)
    if r_bob > r_bore + 0.008:
        for k in range(n_bobbins):
            a = 2.0 * math.pi * k / n_bobbins
            mesh.cylinder('cal_bolt', (x_bob, r_bob * math.cos(a), r_bob * math.sin(a)), 0.0040, 0.0045, axis='x', segments=8)

    # hub flange lug studs on the hat face
    n_lugs = 6 if r_hat >= 0.098 else 5
    r_lug = max(r_bore + 0.012, (r_hat - 0.016 + r_bore) * 0.54)
    if r_lug < r_hat - 0.018:
        for k in range(n_lugs):
            a = 2.0 * math.pi * k / n_lugs
            mesh.cylinder('cal_bolt', (x_face + hat + 0.0025, r_lug * math.cos(a), r_lug * math.sin(a)), 0.0058, 0.006, axis='x', segments=6)


def caliper(mesh, r_disc, x_face, thick=0.022, kind='floating', angle=-62.0, colour='cal_iron'):
    """
    A caliper astride the disc's edge for a LEFT wheel, built at the top and turned `angle`° towards the front
    (negative: behind the axle). `floating`: one piston inboard with twin outer fingers, pad backing plates, slider
    pins and bleeder nipple; `4pot`: a fixed multi-piston monoblock caliper with triple bridge ribs, pad backing
    plates, retention pins, tie bolts, bleeder nipple and crossover tube.
    """
    m = K.Mesh('cal')
    xi = x_face - thick
    if kind == '4pot':
        zl = 0.090
        # outer and inner monoblock housings
        m.box(colour, x_face + 0.006, x_face + 0.040, r_disc - 0.062, r_disc + 0.004, -zl, zl, bevel=0.012, segments=3)
        m.box(colour, xi - 0.040, xi - 0.006, r_disc - 0.062, r_disc + 0.004, -zl, zl, bevel=0.012, segments=3)
        # three sculpted bridge ribs across the rotor edge (twin pad inspection windows between them)
        for z0, z1 in ((-zl, -0.044), (-0.011, 0.011), (0.044, zl)):
            m.box(colour, xi - 0.036, x_face + 0.036, r_disc - 0.003, r_disc + 0.020, z0, z1, bevel=0.006, segments=2)
        # twin outer & inner piston bosses with subtle machined cap rings
        for z in (-0.042, 0.042):
            m.cylinder(colour, (x_face + 0.040, r_disc - 0.031, z), 0.023, 0.007, axis='x', segments=18)
            m.cylinder(colour, (xi - 0.040, r_disc - 0.031, z), 0.022, 0.007, axis='x', segments=14)
        # raised cast maker panel between the outer pistons
        m.box(colour, x_face + 0.039, x_face + 0.0435, r_disc - 0.016, r_disc - 0.001, -0.052, 0.052, bevel=0.0015, segments=1)
        # brake pad friction material + metallic pad backing plates visible through the top bridge windows
        m.box('pad', xi - 0.009, xi - 0.001, r_disc - 0.052, r_disc + 0.001, -0.062, 0.062)
        m.box('pad', x_face + 0.001, x_face + 0.009, r_disc - 0.052, r_disc + 0.001, -0.062, 0.062)
        m.box('u_steel', xi - 0.013, xi - 0.0085, r_disc - 0.052, r_disc + 0.007, -0.064, 0.064, bevel=0.001, segments=1)
        m.box('u_steel', x_face + 0.0085, x_face + 0.013, r_disc - 0.052, r_disc + 0.007, -0.064, 0.064, bevel=0.001, segments=1)
        # horizontal pad retention pins + central anti-rattle spring clip across the bridge windows
        for z in (-0.028, 0.028):
            m.cylinder('cal_bolt', ((xi + x_face) * 0.5, r_disc + 0.009, z), 0.0032, thick + 0.068, axis='x', segments=8)
        m.box('u_steel', xi - 0.012, x_face + 0.012, r_disc + 0.006, r_disc + 0.010, -0.030, 0.030, bevel=0.001, segments=1)
        # structural housing tie bolts
        for z in (-0.072, 0.072):
            m.cylinder('cal_bolt', (x_face + 0.041, r_disc - 0.052, z), 0.0055, 0.006, axis='x', segments=6)
            m.cylinder('cal_bolt', (x_face + 0.041, r_disc - 0.010, z), 0.0050, 0.005, axis='x', segments=6)
        # bleeder nipple + rubber dust cap neatly tucked at the upper outer shoulder
        bx, by, bz = x_face + 0.022, r_disc + 0.018, 0.058
        m.cylinder('cal_bolt', (bx, by, bz), 0.0050, 0.009, axis='y', segments=6)
        m.cylinder('u_rubber', (bx, by + 0.0055, bz), 0.0036, 0.007, axis='y', segments=8)
        # crossover fluid tube hugging the lower edge between inner and outer caliper halves
        tube(m, 'u_steel', [(xi - 0.024, r_disc - 0.056, -0.056), (xi - 0.026, r_disc - 0.068, -0.028),
                            ((xi + x_face) * 0.5, r_disc - 0.070, 0.0),
                            (x_face + 0.026, r_disc - 0.068, 0.028), (x_face + 0.024, r_disc - 0.056, 0.056)],
             0.0032, seg=8)
    else:
        # floating single-piston caliper: arched body with twin outer fingers & center inspection window
        m.box(colour, xi - 0.046, x_face + 0.020, r_disc - 0.048, r_disc + 0.016, -0.042, 0.042, bevel=0.010, segments=3)
        for z0, z1 in ((-0.052, -0.014), (0.014, 0.052)):
            m.box(colour, x_face + 0.007, x_face + 0.025, r_disc - 0.056, r_disc + 0.006, z0, z1, bevel=0.006, segments=2)
        m.box(colour, x_face + 0.007, x_face + 0.023, r_disc - 0.010, r_disc + 0.012, -0.044, 0.044, bevel=0.005, segments=2)
        # inboard piston cylinder & rubber dust boot collar
        m.cylinder(colour, (xi - 0.052, r_disc - 0.024, 0.0), 0.028, 0.030, axis='x', segments=18)
        m.cylinder('u_rubber', (xi - 0.036, r_disc - 0.024, 0.0), 0.026, 0.007, axis='x', segments=14)
        # carrier bracket with dual slider pin boots & hex slide bolts
        m.box('cal_iron', xi - 0.030, xi - 0.008, r_disc - 0.062, r_disc + 0.006, -0.066, 0.066, bevel=0.006, segments=2)
        for z in (-0.056, 0.056):
            m.cylinder('u_rubber', (xi - 0.044, r_disc - 0.012, z), 0.010, 0.036, axis='x', segments=12)
            m.cylinder('cal_bolt', (xi - 0.063, r_disc - 0.012, z), 0.0065, 0.007, axis='x', segments=6)
        # brake pads + metallic backing plates visible through the outer finger window
        m.box('pad', xi - 0.008, xi - 0.001, r_disc - 0.048, r_disc + 0.001, -0.048, 0.048)
        m.box('pad', x_face + 0.001, x_face + 0.008, r_disc - 0.048, r_disc + 0.001, -0.048, 0.048)
        m.box('u_steel', xi - 0.012, xi - 0.0075, r_disc - 0.048, r_disc + 0.005, -0.050, 0.050, bevel=0.001, segments=1)
        m.box('u_steel', x_face + 0.0075, x_face + 0.012, r_disc - 0.048, r_disc + 0.005, -0.050, 0.050, bevel=0.001, segments=1)
        # inboard bleeder nipple + cap
        m.cylinder('cal_bolt', (xi - 0.042, r_disc + 0.015, 0.022), 0.0045, 0.009, axis='y', segments=6)
        m.cylinder('u_rubber', (xi - 0.042, r_disc + 0.020, 0.022), 0.0032, 0.006, axis='y', segments=8)
    a = math.radians(angle)
    m.warp(lambda p: K.rot_x(p, a))
    mesh.merge(m)


# ---------------------------------------------------------------------------------------------------- underside

def underseal(objects, mats, y_max=0.27, z_lim=1.75, src='paint', mat='trim'):
    """the floor is undersealed, not body colour: faces of `src` that look down, lie under y_max and between the
    bumpers get `mat`"""
    for o in objects:
        me = o.data
        names = [m.name if m else '' for m in me.materials]
        if src not in names:
            continue
        if mat not in names:
            me.materials.append(mats[mat])
            names.append(mat)
        i_src, i_mat = names.index(src), names.index(mat)
        M = o.matrix_world
        R = M.to_3x3()
        for p in me.polygons:
            if p.material_index != i_src:
                continue
            c, n = M @ p.center, (R @ p.normal).normalized()
            if n.z < -0.9 and c.z < y_max and abs(c.y) < z_lim:
                p.material_index = i_mat
        me.update()


def tube(mesh, mat, pts, r, seg=10, cap=True):
    """a round tube along game-frame points (r: a radius, or one per point)"""
    pts = [Vector(p) for p in pts]
    rs = list(r) if isinstance(r, (list, tuple)) else [r] * len(pts)
    rings = []
    n_prev = None
    for k, p in enumerate(pts):
        a = pts[max(0, k - 1)]
        b = pts[min(len(pts) - 1, k + 1)]
        t = (b - a).normalized()
        if n_prev is None:
            n = t.orthogonal().normalized()
        else:
            n = (n_prev - t * n_prev.dot(t))
            n = n.normalized() if n.length > 1e-6 else t.orthogonal().normalized()
        n_prev = n
        bnorm = t.cross(n)
        rings.append([tuple(p + (n * math.cos(2 * math.pi * s / seg) + bnorm * math.sin(2 * math.pi * s / seg)) * rs[k]) for s in range(seg)])
    mesh.grid(rings, mat, close_u=True)
    if cap:
        mesh.face(list(reversed(rings[0])), mat, smooth=False, out=tuple(pts[0] - pts[1]))
        mesh.face(rings[-1], mat, smooth=False, out=tuple(pts[-1] - pts[-2]))


def unit_sphere(seg, rings):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    # The sphere operator can return identical geometry with shuffled faces.
    # Stabilise just these small parts before merging. Reordering the entire
    # trim atlas instead costs both meshopt locality and traffic mesh detail.
    rank = {v: i for i, v in enumerate(sorted(bm.verts, key=lambda v: tuple(v.co)))}
    bm.verts.sort(key=rank.__getitem__)
    bm.verts.index_update()
    faces = sorted(bm.faces, key=lambda f: sorted(v.index for v in f.verts))
    bm.faces.sort(key={f: i for i, f in enumerate(faces)}.__getitem__)
    bm.faces.index_update()
    return bm


def ellipsoid(mesh, mat, centre, radii, seg=16, rings=10):
    bm = unit_sphere(seg, rings)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(K.B(*centre)) @ Matrix.Diagonal((radii[0], radii[2], radii[1], 1.0)), verts=bm.verts)
    mesh.merge(bm, mat, smooth=True)
    bm.free()


def can(mesh, mat, centre, rx, ry, length, seg=18, round_end=0.25, across=False):
    """a silencer: an oval can along z with rolled weld seams and rounded ends (`across`: lying across the car,
    along x; rx is then its half depth along z)"""
    if across:
        m = K.Mesh('can')
        can(m, mat, (0.0, 0.0, 0.0), rx, ry, length, seg, round_end)
        m.transform(Matrix.Translation(K.B(*centre)) @ Matrix.Rotation(math.pi / 2, 4, 'Z'))
        mesh.merge(m)
        return
    cx, cy, cz = centre
    prof = [(-0.5, 0.0), (-0.5, 0.55), (-0.5 + round_end * 0.25, 0.88), (-0.5 + round_end * 0.85, 1.04),
            (-0.5 + round_end, 1.0), (0.5 - round_end, 1.0), (0.5 - round_end * 0.85, 1.04),
            (0.5 - round_end * 0.25, 0.88), (0.5, 0.55), (0.5, 0.0)]
    rows = []
    for t, s in prof:
        rows.append([(cx + rx * s * math.cos(2 * math.pi * k / seg), cy + ry * s * math.sin(2 * math.pi * k / seg), cz + t * length) for k in range(seg)])
    mesh.grid(rows, mat, close_u=True, flip=False)


def _coilover(mesh, p_bot, p_top, r_body=0.022, r_spring=0.040, coils=5, body_mat='u_black', rod_mat='u_steel',
              spring_mat='u_spring'):
    """a telescopic damper strut with a helical coil spring between `p_bot` and `p_top` (game frame)"""
    a, b = Vector(p_bot), Vector(p_top)
    axis = b - a
    if axis.length < 0.06:
        return
    d = axis.normalized()
    u = d.orthogonal().normalized()
    v = d.cross(u)
    mid = a + axis * 0.54
    tube(mesh, body_mat, [tuple(a), tuple(mid)], r_body, seg=10)
    tube(mesh, rod_mat, [tuple(mid - d * 0.01), tuple(b)], r_body * 0.45, seg=8, cap=False)
    # lower and upper spring perches
    for frac in (0.28, 0.86):
        c = a + axis * frac
        tube(mesh, 'u_steel', [tuple(c - d * 0.008), tuple(c + d * 0.008)], r_spring + 0.004, seg=12)
    # helical coil spring
    n_pts = coils * 8 + 1
    pts = []
    for i in range(n_pts):
        f = i / (n_pts - 1)
        ang = 2.0 * math.pi * coils * f
        c = a + axis * (0.30 + 0.54 * f)
        pts.append(tuple(c + (u * math.cos(ang) + v * math.sin(ang)) * r_spring))
    # A 12 mm wire behind the rim. Keep the helix and its seating.
    tube(mesh, spring_mat, pts, 0.006, seg=4, cap=False)


def _exhaust_flange(mesh, centre, r=0.044, thick=0.012):
    """a bolted two-bolt exhaust pipe flange collar along z"""
    cx, cy, cz = centre
    mesh.cylinder('u_iron', (cx, cy, cz), r, thick, axis='z', segments=12)
    for sx in (-1, 1):
        mesh.cylinder('cal_bolt', (cx + sx * (r - 0.009), cy, cz), 0.0055, thick + 0.010, axis='z', segments=6)


def underbody(mesh, y0, zf, zr, track_f, track_r, r_tyre, tip, layout='FR', axle='live', twin=False,
              engine=(0.0, 0.32), tank=None, clearance=0.115, rails=0.40, z_ends=(1.75, -1.75), silencer='along',
              twin_gap=0.045, silencer_y=None):
    """
    The underside, hanging under a floor at height y0: engine sump and gearbox (layout FR / AWD: a front engine; EV:
    a flat battery case instead), propshaft, differential, the rear axle (`live`: a rigid axle with trailing links;
    `irs`: driveshafts and arms), front crossmember, arms, coilovers and anti-roll bar, the exhaust from the engine
    to the tailpipe at `tip` (x, y, z: where the car's own tailpipe starts; `twin`: two pipes twin_gap either side of
    it), the fuel tank, floor rails. silencer: the rear one lies `along` the car beside the tank, or `across` it behind
    the axle (then the tank sits ahead of the axle, out of sight); silencer_y: its middle's height when the tail's
    floor is not at the tailpipe's height.
    engine: the sump's (z rear, z front) relative to the front axle; tank: (x0, x1, z0, z1) or None for its usual place.
    """
    low = clearance
    side = 1.0 if tip[0] >= 0 else -1.0                     # the side the exhaust runs on
    if layout == 'EV':
        # the battery case between the axles, ribbed across with side mounting flanges, two drive units & coilovers
        mesh.box('u_zinc', -0.62, 0.62, y0 - 0.035, y0 + 0.01, zr + 0.42, zf - 0.42, bevel=0.012, segments=2)
        for k in range(9):
            z = K.lerp(zr + 0.50, zf - 0.50, k / 8)
            mesh.box('u_black', -0.60, 0.60, y0 - 0.041, y0 - 0.033, z - 0.012, z + 0.012)
            for s in (1, -1):
                mesh.cylinder('cal_bolt', (s * 0.58, y0 - 0.039, z), 0.008, 0.008, axis='y', segments=6)
        for z, trk in ((zf, track_f), (zr, track_r)):
            ellipsoid(mesh, 'u_cast', (0.0, r_tyre + 0.01, z), (0.20, 0.13, 0.15), seg=18, rings=10)
            mesh.box('u_black', -0.40, 0.40, y0 - 0.030, y0 + 0.005, z - 0.19, z - 0.13, bevel=0.010, segments=1)
            mesh.box('u_black', -0.40, 0.40, y0 - 0.030, y0 + 0.005, z + 0.13, z + 0.19, bevel=0.010, segments=1)
            xw = trk / 2 - 0.12
            for s in (1, -1):
                tube(mesh, 'u_steel', [(s * 0.18, r_tyre, z), (s * (trk / 2 - 0.10), r_tyre, z)], 0.017, seg=10, cap=False)
                for xb in (0.24, trk / 2 - 0.16):
                    ellipsoid(mesh, 'u_rubber', (s * xb, r_tyre, z), (0.045, 0.036, 0.036), seg=10, rings=6)
                tube(mesh, 'u_black', [(s * 0.34, y0 - 0.02, z + 0.16), (s * xw, r_tyre - 0.10, z),
                                       (s * 0.34, y0 - 0.02, z - 0.16)], 0.020, seg=10)
                _coilover(mesh, (s * (xw - 0.04), r_tyre - 0.08, z - 0.02),
                          (s * (xw - 0.12), y0 + 0.22, z - 0.04), r_body=0.022, r_spring=0.038)
        return
    # ---- floor rails and crossmembers
    for s in (1, -1):
        mesh.box('u_seal', s * rails - 0.035, s * rails + 0.035, y0 - 0.030, y0 + 0.01, zr + 0.36, zf - 0.34, bevel=0.008, segments=1)
    for z in (zf - 0.62, zf - 1.25, zr + 0.62):
        mesh.box('u_seal', -rails, rails, y0 - 0.022, y0 + 0.01, z - 0.035, z + 0.035, bevel=0.006, segments=1)
    # ---- engine sump, bellhousing and gearbox on the centre line
    e0, e1 = zf + engine[0], zf + engine[1]
    mesh.box('u_cast', -0.13, 0.13, max(low, y0 - 0.075), y0 + 0.02, e0, e1, bevel=0.022, segments=2)
    for k in range(5):                                       # the sump's cooling fins
        x = -0.10 + 0.05 * k
        mesh.box('u_cast', x - 0.006, x + 0.006, max(low - 0.004, y0 - 0.081), y0 - 0.06, e0 + 0.03, e1 - 0.03)
    mesh.cylinder('cal_bolt', (0.0, max(low, y0 - 0.076), e0 + 0.04), 0.011, 0.010, axis='y', segments=6)  # drain plug
    # (they sit up in the tunnel: only their lower third hangs under the floor)
    yg = y0 + 0.045
    mesh.cylinder('u_cast', (0.0, y0 + 0.075, e0 - 0.07), 0.14, 0.14, axis='z', segments=22, radius2=0.125)
    mesh.cylinder('u_cast', (0.0, yg, e0 - 0.42), 0.115, 0.56, axis='z', segments=18, radius2=0.075)
    zg = e0 - 0.70
    # ---- front crossmember, lower wishbone arms, coilover struts, anti-roll bar, steering rack
    mesh.box('u_black', -0.38, 0.38, max(low, y0 - 0.060), y0 - 0.012, zf - 0.07, zf + 0.07, bevel=0.012, segments=2)
    xf = track_f / 2 - 0.115
    yb = r_tyre - 0.105
    for s in (1, -1):
        tube(mesh, 'u_black', [(s * 0.36, y0 - 0.035, zf + 0.02), (s * xf, yb, zf)], [0.024, 0.020], seg=10)
        tube(mesh, 'u_black', [(s * xf, yb, zf - 0.01), (s * (xf - 0.10), y0 - 0.03, zf + 0.26), (s * (rails - 0.02), y0 - 0.02, zf + 0.44)], 0.013, seg=10)
        mesh.cylinder('u_iron', (s * xf, yb + 0.008, zf), 0.022, 0.022, axis='y', segments=10)  # lower ball joint boss
        tube(mesh, 'u_steel', [(s * 0.30, y0 - 0.005, zf - 0.13), (s * (xf - 0.01), r_tyre - 0.02, zf - 0.12)], 0.008, seg=8, cap=False)
        ellipsoid(mesh, 'u_rubber', (s * 0.33, y0 - 0.006, zf - 0.13), (0.06, 0.022, 0.022), seg=10, rings=6)
        _coilover(mesh, (s * (xf - 0.03), yb + 0.02, zf), (s * (xf - 0.13), y0 + 0.22, zf - 0.03),
                  r_body=0.022, r_spring=0.040)
    mesh.cylinder('u_steel', (0.0, y0 - 0.005, zf - 0.13), 0.022, 0.56, axis='x', segments=12, cap=False)
    ya = max(low + 0.015, y0 - 0.05)                         # (never under the ground clearance)
    bar = [(-xf + 0.03, yb + 0.02, zf + 0.03), (-xf + 0.05, ya + 0.005, zf + 0.30), (-0.30, ya, zf + 0.36), (0.30, ya, zf + 0.36),
           (xf - 0.05, ya + 0.005, zf + 0.30), (xf - 0.03, yb + 0.02, zf + 0.03)]
    tube(mesh, 'u_steel', bar, 0.011, seg=8)
    # ---- propshaft and the final drive (with finned diff cover & bolt ring)
    yd = r_tyre + 0.005
    if layout in ('FR', 'AWD'):
        tube(mesh, 'u_steel', [(0.0, yg - 0.02, zg), (0.0, yg - 0.03, (zg + zr) / 2), (0.0, yd, zr + 0.20)], 0.030, seg=14, cap=False)
        dmat = 'u_iron' if axle == 'live' else 'u_cast'
        ellipsoid(mesh, dmat, (0.0, yd, zr), (0.115, 0.125, 0.125), seg=18, rings=10)
        mesh.cylinder(dmat, (0.0, yd, zr + 0.16), 0.06, 0.12, axis='z', segments=14, radius2=0.045)
        # diff cover flange, cooling fins & bolt ring (visible to chase camera)
        mesh.cylinder(dmat, (0.0, yd, zr - 0.105), 0.088, 0.030, axis='z', segments=18)
        for k in range(5):
            fx = -0.050 + 0.025 * k
            mesh.box(dmat, fx - 0.004, fx + 0.004, yd - 0.062, yd + 0.062, zr - 0.126, zr - 0.112)
        for k in range(8):
            a = 2.0 * math.pi * k / 8
            mesh.cylinder('cal_bolt', (0.074 * math.cos(a), yd + 0.074 * math.sin(a), zr - 0.121), 0.0045, 0.006, axis='z', segments=6)
    if layout == 'AWD':
        # the front final drive beside the sump and its shafts
        ellipsoid(mesh, 'u_cast', (-0.16, r_tyre, zf), (0.09, 0.08, 0.10), seg=12, rings=8)
        for s in (1, -1):
            tube(mesh, 'u_steel', [(s * 0.14, r_tyre, zf), (s * (track_f / 2 - 0.10), r_tyre, zf)], 0.015, seg=10, cap=False)
            for x in (0.22, track_f / 2 - 0.16):
                ellipsoid(mesh, 'u_rubber', (s * x, r_tyre, zf), (0.045, 0.036, 0.036), seg=10, rings=6)
    xr = track_r / 2 - 0.11
    if axle == 'live':
        mesh.cylinder('u_black', (0.0, yd, zr), 0.036, 2 * xr, axis='x', segments=14, cap=False)
        for s in (1, -1):
            # trailing links (lower and upper), the damper and the coil spring on its perch
            tube(mesh, 'u_black', [(s * (xr - 0.10), yd - 0.07, zr), (s * (xr - 0.10), y0 - 0.02, zr + 0.52)], 0.015, seg=10)
            tube(mesh, 'u_black', [(s * (xr - 0.28), yd + 0.06, zr), (s * (xr - 0.26), y0 + 0.0, zr + 0.34)], 0.012, seg=10)
            mesh.cylinder('u_black', (s * (xr - 0.16), yd - 0.045, zr - 0.02), 0.058, 0.014, axis='y', segments=14)
            _coilover(mesh, (s * (xr - 0.16), yd - 0.04, zr - 0.02), (s * (xr - 0.16), y0 + 0.18, zr - 0.02),
                      r_body=0.014, r_spring=0.046, coils=5)
            tube(mesh, 'u_steel', [(s * (xr - 0.05), yd - 0.06, zr - 0.07), (s * (xr - 0.08), y0 + 0.06, zr - 0.10)], 0.021, seg=10)
        # the lateral (Panhard) rod behind the axle
        tube(mesh, 'u_black', [(-xr + 0.08, yd - 0.03, zr - 0.10), (xr - 0.10, y0 - 0.005, zr - 0.10)], 0.011, seg=8)
    else:
        # the subframe, driveshafts with their boots, lower wishbones, toe links, coilovers & rear anti-roll bar
        mesh.box('u_black', -0.42, 0.42, yd + 0.085, yd + 0.125, zr + 0.14, zr + 0.21, bevel=0.012, segments=2)
        mesh.box('u_black', -0.40, 0.40, yd + 0.06, yd + 0.10, zr - 0.25, zr - 0.19, bevel=0.012, segments=2)
        for s in (1, -1):
            tube(mesh, 'u_steel', [(s * 0.11, yd, zr), (s * xr, yd, zr)], 0.014, seg=10, cap=False)
            for x in (0.17, xr - 0.07):
                ellipsoid(mesh, 'u_rubber', (s * x, yd, zr), (0.05, 0.04, 0.04), seg=10, rings=6)
            tube(mesh, 'u_black', [(s * 0.30, yd - 0.075, zr + 0.16), (s * (xr + 0.01), yd - 0.115, zr + 0.02)], 0.020, seg=10)
            tube(mesh, 'u_black', [(s * 0.30, yd - 0.075, zr - 0.20), (s * (xr + 0.01), yd - 0.115, zr - 0.03)], 0.020, seg=10)
            tube(mesh, 'u_black', [(s * 0.34, yd - 0.01, zr - 0.24), (s * (xr - 0.01), yd - 0.02, zr - 0.13)], 0.010, seg=8)
            tube(mesh, 'u_black', [(s * (xr + 0.0), yd - 0.09, zr + 0.03), (s * (xr - 0.04), y0 - 0.02, zr + 0.48)], 0.016, seg=10)
            _coilover(mesh, (s * (xr - 0.05), yd - 0.095, zr - 0.01), (s * (xr - 0.12), y0 + 0.22, zr - 0.03),
                      r_body=0.020, r_spring=0.038)
        # rear anti-roll bar linking left and right lower arms
        rbar = [(-(xr - 0.08), yd - 0.08, zr - 0.05), (-(xr - 0.12), yd - 0.05, zr - 0.23),
                (-0.28, yd - 0.04, zr - 0.26), (0.28, yd - 0.04, zr - 0.26),
                (xr - 0.12, yd - 0.05, zr - 0.23), (xr - 0.08, yd - 0.08, zr - 0.05)]
        tube(mesh, 'u_steel', rbar, 0.009, seg=8)
    # ---- exhaust: down from the engine, along the tunnel's side, catalyst + flanges, centre silencer, over the axle,
    # rear silencer(s) and heat-tinted outlet pipes
    xe = side * 0.17
    ye = max(y0 - 0.028, low + 0.03)
    over = max(yd + 0.155, y0 + 0.02) if axle == 'live' else yd + 0.165
    zc = zf - 0.80
    zm = (zc + zr) / 2 - 0.05
    pipe = [(side * 0.12, ye + 0.02, e0 + 0.10), (xe, ye, e0 - 0.16), (xe, ye, zc + 0.15)]
    tube(mesh, 'u_exhaust', pipe, 0.024, seg=12, cap=False)
    _exhaust_flange(mesh, (xe, ye, zc + 0.16))
    can(mesh, 'u_exhaust', (xe, max(ye, low + 0.046), zc), 0.070, 0.040, 0.30, seg=18)
    _exhaust_flange(mesh, (xe, ye, zc - 0.16))
    mesh.box('u_zinc', xe - 0.085, xe + 0.085, ye + 0.044, ye + 0.052, zc - 0.18, zc + 0.18)       # heat shield above it
    tube(mesh, 'u_exhaust', [(xe, ye, zc - 0.15), (xe, ye, zm + 0.20)], 0.024, seg=12, cap=False)
    can(mesh, 'u_exhaust', (xe, max(ye + 0.004, low + 0.054), zm), 0.085, 0.048, 0.42, seg=18)
    _exhaust_flange(mesh, (xe, ye, zm - 0.22))
    zt = tip[2]
    ym = max(low + 0.065, tip[1] + 0.01) if silencer_y is None else silencer_y
    if silencer == 'across':
        # one wide can across the tail, fed from the middle, the pipes leaving its end on the tailpipe's side
        mlen = 0.70
        gap = twin_gap if twin else 0.0
        xm = side * max(0.0, abs(tip[0]) + gap + 0.03 - mlen / 2)
        mz = min(zr - r_tyre - 0.175, zt + 0.30)               # behind the wheel wells
        rise = [(xe, ye, zm - 0.20), (xe, ye + 0.01, zr + 0.34), (xe * 1.25, over, zr + 0.10), (xe * 1.1, over - 0.02, zr - 0.12),
                (xm - side * 0.12, ym + 0.02, mz + 0.14), (xm - side * 0.12, ym, mz + 0.06)]
        tube(mesh, 'u_exhaust', rise, 0.026, seg=12, cap=False)
        can(mesh, 'u_exhaust', (xm, ym, mz), 0.105, 0.078, mlen, seg=20, across=True)
        for dx in ((-twin_gap, twin_gap) if twin else (0.0,)):
            tube(mesh, 'u_exhaust_tip', [(tip[0] + dx, ym, mz - 0.04), (tip[0] + dx, tip[1], mz - 0.13), (tip[0] + dx, tip[1], zt + 0.01)],
                 0.022, seg=12, cap=False)
        if tank is None:
            tank = (-0.36, 0.36, zr + 0.30, zr + 0.62)
    else:
        rx = 0.115 if not twin else 0.15
        xm = side * min(abs(tip[0]), 0.50 - rx)                 # inboard of the wheel well
        mz = zr - 0.30 - 0.5 * max(0.0, (zr - 0.30) - (zt + 0.34))      # the rear silencer's middle, ahead of the tailpipe
        mlen = min(0.44, max(0.26, (zr - 0.20) - (zt + 0.10)))
        mz = min(zr - 0.16 - mlen / 2, max(zt + 0.08 + mlen / 2, mz))
        rise = [(xe, ye, zm - 0.20), (xe, ye + 0.01, zr + 0.34), (xe * 1.25, over, zr + 0.10), (K.lerp(xe, xm, 0.5), over, zr - 0.06),
                (xm, ym + 0.02, mz + mlen / 2 + 0.05), (xm, ym, mz + mlen / 2 - 0.02)]
        tube(mesh, 'u_exhaust', rise, 0.024, seg=12, cap=False)
        can(mesh, 'u_exhaust', (xm, ym, mz), rx, 0.072, mlen, seg=20)
        for dx in ((-twin_gap, twin_gap) if twin else (0.0,)):
            tube(mesh, 'u_exhaust_tip', [(xm + dx, ym, mz - mlen / 2 + 0.02), (tip[0] + dx, tip[1], zt + 0.01)], 0.022, seg=12, cap=False)
    # ---- fuel tank (on the other side of the tailpipe, behind the axle unless told otherwise)
    if tank is None:
        tank = (-side * 0.46, side * 0.02, zr - 0.62, zr - 0.20)
    x0, x1 = sorted(tank[:2])
    z0, z1 = sorted(tank[2:])
    yt = max(low + 0.02, y0 - 0.018)                          # (its ribbed bottom shows just under the floor line)
    mesh.box('u_zinc', x0, x1, yt, y0 + 0.03, z0, z1, bevel=0.03, segments=2)
    for k in range(3):
        z = K.lerp(z0 + 0.07, z1 - 0.07, k / 2)
        mesh.box('u_zinc', x0 + 0.04, x1 - 0.04, yt - 0.006, yt + 0.02, z - 0.02, z + 0.02, bevel=0.005, segments=1)
    for x in (x0 + 0.10, x1 - 0.10):                          # the straps
        mesh.box('u_black', x - 0.014, x + 0.014, yt - 0.004, y0 + 0.03, z0 - 0.006, z1 + 0.006)


# ---------------------------------------------------------------------------------------------------- cabin
#
# What a car's cabin is furnished with (game frame). The glass shows it from outside only, so the parts are the
# ones that make a silhouette through a window: sculpted bolstered seats with stitched inserts and harness eyelets,
# contoured steering wheel with thumb grips and metallic trim, detailed instrument binnacle with needles, pleated
# shift boot, lever and mirror. Upholstery is `pillow`s: boxes blown round.


def pillow(mesh, mat, size, at=(0.0, 0.0, 0.0), fn=None, place=None, cuts=6, n=4.0):
    """
    a pad of `size` (across x, up, along z) centred at `at`, rounded like upholstery (a superellipsoid, exponent n).
    fn(u, v, w, p) → p moves a point (u, v, w = -1..1 across / up / along, p in the pad's own frame, before `at`);
    place(p) → the game frame (a seat back's recline). cuts: rows per side.
    """
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=cuts, use_grid_fill=True)
    for v in bm.verts:
        u, vv, w = 2 * v.co.x, 2 * v.co.z, -2 * v.co.y
        d = (abs(u) ** n + abs(vv) ** n + abs(w) ** n) ** (1.0 / n)
        u, vv, w = u / d, vv / d, w / d
        q = (u * size[0] / 2, vv * size[1] / 2, w * size[2] / 2)
        if fn:
            q = fn(u, vv, w, q)
        q = (q[0] + at[0], q[1] + at[1], q[2] + at[2])
        if place:
            q = place(q)
        v.co = K.B(*q)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh.merge(bm, mat, smooth=True)
    bm.free()


def _recline(origin, deg):
    """place(): a frame leaning back by deg about x through `origin` (its y axis runs up the seat back)"""
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    ox, oy, oz = origin
    return lambda p: (ox + p[0], oy + p[1] * c + p[2] * s, oz - p[1] * s + p[2] * c)


def _sm(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def seat(mesh, x, y, z, width=0.50, length=0.50, h=0.22, back=0.60, recline=20.0, headrest='posts', bolster=1.0,
         cloth='c_cloth', insert='c_cloth2', frame='c_plastic'):
    """
    a front seat: (x, y, z) = the middle of the cushion's rear edge on the floor; the cushion's top is h above the
    floor, the back `back` tall, leaning by `recline` degrees. headrest: 'posts' (a pad on two posts), 'bucket' (the
    back runs up into the head rest in one piece, framed harness slots under it), None. bolster scales side bolsters.
    """
    hw = width / 2
    mesh.box(frame, x - hw + 0.035, x + hw - 0.035, y, y + h - 0.085, z + 0.05, z + length - 0.07, bevel=0.012, segments=2)
    # outboard recliner knob & hinge shroud
    out_s = 1.0 if x >= 0 else -1.0
    mesh.cylinder(frame, (x + out_s * (hw + 0.008), y + h - 0.045, z + 0.065), 0.030, 0.018, axis='x', segments=14)

    def cushion(u, v, w, p):
        up = max(v, 0.0)
        side = _sm(0.46, 0.90, abs(u))
        # sculpted thigh bolsters + subtle front knee-roll crown
        return (p[0], p[1] + up * (bolster * 0.040 * side + 0.018 * max(w, 0.0)) - 0.014 * up * _sm(0.2, 1.0, -w),
                p[2])
    pillow(mesh, cloth, (width, 0.13, length), (x, y + h - 0.065, z + length / 2), cushion, cuts=6)

    def c_pleat(u, v, w, p):
        return (p[0], p[1] + max(v, 0.0) * 0.0035 * math.sin(w * math.pi * 3.5), p[2])
    pillow(mesh, insert, (width * 0.50, 0.026, length * 0.72), (x, y + h - 0.004, z + length * 0.52), c_pleat, cuts=4)
    place = _recline((x, y + h - 0.045, z + 0.045), recline)
    tall = back + (0.20 if headrest == 'bucket' else 0.0)

    def backrest(u, v, w, p):
        t = (v + 1) / 2 * tall / back                      # 0 at the hinge, 1 at the shoulders
        narrow = 1.0 - 0.10 * _sm(0.35, 1.0, t) - (0.36 * _sm(1.02, 1.16, t) if headrest == 'bucket' else 0.0)
        wing = bolster * (0.058 * (1 - _sm(0.32, 0.78, t)) + 0.038 * _sm(0.54, 0.88, t) * (1 - _sm(0.98, 1.08, t)))
        front = (w + 1) / 2
        lumbar = 0.012 * math.sin(min(1.0, max(0.0, t)) * math.pi) * (1.0 - _sm(0.35, 0.75, abs(u)))
        return (p[0] * narrow, p[1], p[2] + front * (wing * _sm(0.46, 0.94, abs(u)) + lumbar) - 0.012 * _sm(0.75, 1.0, t))
    pillow(mesh, cloth, (width * 0.97, tall, 0.115), (0.0, tall / 2, 0.0), backrest, place, cuts=7)

    def b_pleat(u, v, w, p):
        return (p[0], p[1], p[2] + max(w, 0.0) * 0.0035 * math.sin(v * math.pi * 4.5))
    pillow(mesh, insert, (width * 0.48, back * 0.60, 0.024), (0.0, back * 0.43, 0.052), b_pleat, place, cuts=4)
    if headrest == 'posts':
        pillow(mesh, cloth, (0.255, 0.165, 0.105), (0.0, back + 0.115, 0.004), None, place, cuts=4)
        for sx in (-0.062, 0.062):
            tube(mesh, 'c_metal', [place((sx, back - 0.03, 0.0)), place((sx, back + 0.06, 0.0))], 0.006, seg=10, cap=False)
            tube(mesh, frame, [place((sx, back - 0.012, 0.0)), place((sx, back + 0.006, 0.0))], 0.012, seg=10)
    elif headrest == 'bucket':
        # framed harness slots under the head rest: plastic eyelet bezels with dark recesses
        for sx in (-0.085, 0.085):
            px = sx * (width / 0.50)
            pillow(mesh, frame, (0.088, 0.044, 0.034), (px, back * 0.985, 0.045), None, place, cuts=3)
            pillow(mesh, 'c_leather', (0.068, 0.028, 0.036), (px, back * 0.985, 0.048), None, place, cuts=2)
        pillow(mesh, insert, (0.15, 0.12, 0.024), (0.0, back + 0.105, 0.040), None, place, cuts=4)


def bench(mesh, x0, x1, y, z, length=0.44, h=0.21, back=0.50, recline=24.0, places=2, headrests=False,
          cloth='c_cloth', insert='c_cloth2'):
    """the rear seat across x0..x1: (y, z) = the floor under the cushion's rear edge"""
    xc, width = (x0 + x1) / 2, x1 - x0
    pw = width / places

    def cushion(u, v, w, p):
        up = max(v, 0.0)
        # subtle individual seat-place scalloping across the rear bench
        scallop = 0.010 * math.cos(u * math.pi * places)
        return (p[0], p[1] + up * (0.016 * max(w, 0.0) + scallop), p[2])
    pillow(mesh, cloth, (width, 0.13, length), (xc, y + h - 0.065, z + length / 2), cushion, cuts=7)
    place = _recline((xc, y + h - 0.045, z + 0.04), recline)

    def backrest(u, v, w, p):
        front = (w + 1) / 2
        return (p[0], p[1], p[2] + front * 0.014 * _sm(0.60, 0.96, abs(u)))
    pillow(mesh, cloth, (width, back, 0.11), (0.0, back / 2, 0.0), backrest, place, cuts=7)
    for k in range(places):
        px = -width / 2 + pw * (k + 0.5)
        pillow(mesh, insert, (pw * 0.62, 0.026, length * 0.70), (xc + px, y + h - 0.004, z + length * 0.52), cuts=4)
        pillow(mesh, insert, (pw * 0.60, back * 0.62, 0.024), (px, back * 0.46, 0.050), None, place, cuts=4)
        if headrests:
            pillow(mesh, cloth, (0.23, 0.14, 0.095), (px, back + 0.085, 0.0), None, place, cuts=4)


def steering_wheel(mesh, centre, tilt=24.0, R=0.185, r=0.0165, spokes=(0.0, 104.0, -104.0), column=0.30,
                   rim='c_leather', spoke='c_metal', hub='c_plastic', stalks=True):
    """the wheel, facing the driver (-z) and tilted back by `tilt` degrees; spokes: angles from 6 o'clock"""
    c = Vector(centre)
    t = math.radians(tilt)
    d = Vector((0.0, math.sin(t), -math.cos(t)))            # the column's axis, towards the driver
    u = Vector((1.0, 0.0, 0.0))
    w = d.cross(u)                                          # down the wheel's face
    m = K.Mesh('steering')
    # smooth 48-segment rim with ergonomic 10-and-2 thumb grips
    prof = [(r * math.cos(math.radians(90 - 22.5 * k)), R + r * math.sin(math.radians(90 - 22.5 * k))) for k in range(17)]
    rim_m = K.Mesh('rim_ring')
    rim_m.lathe(prof, 48, mats=rim)

    def grip_warp(p):
        # in lathe frame: y = cos(a), z = sin(a), where 12 o'clock is negative z (since w points down the wheel face)
        ang = math.atan2(p[1], -p[2])                       # 0 at 12 o'clock, ±pi/2 at 3/9 o'clock
        thumb = math.exp(-((abs(ang) - math.radians(52.0)) / 0.24) ** 2)
        rad = math.hypot(p[1], p[2])
        if rad < 1e-5:
            return p
        dr = rad - R
        scale = 1.0 + 0.22 * thumb
        nr = R + dr * scale
        return (p[0] * scale, p[1] * nr / rad, p[2] * nr / rad)

    rim_m.warp(grip_warp)
    m.merge(rim_m)
    # crisp 12 o'clock alignment marker ring
    m.cylinder(spoke, (0.0, 0.0, -R), r * 1.04, 0.012, axis='y', segments=14)
    for a in spokes:
        sp = K.Mesh('spoke')
        # a flat sculpted bar, wide at the hub, waisted towards the rim, dished towards the hub
        sp.box(spoke, -0.014, -0.002, -0.5, 0.5, 0.040, R - r * 0.4, bevel=0.003, segments=2)
        sp.warp(lambda p: (p[0] - 0.012 * (1 - (p[2] - 0.04) / (R - 0.04)) ** 2,
                           p[1] * (0.058 - 0.030 * _sm(0.04, R * 0.8, p[2])), p[2]))
        ca, sa = math.cos(math.radians(a)), math.sin(math.radians(a))
        sp.warp(lambda p: (p[0], p[1] * ca - p[2] * sa, p[1] * sa + p[2] * ca))
        m.merge(sp)
    # sculpted center horn pad + metallic bezel ring + column shroud
    m.lathe([(-0.045, 0.060), (0.004, 0.060), (0.018, 0.052), (0.026, 0.034), (0.029, 0.001)], 28, mats=hub)
    m.lathe([(0.021, 0.044), (0.025, 0.044), (0.026, 0.038), (0.022, 0.038)], 24, mats='c_metal')
    m.lathe([(-column, 0.046), (-0.070, 0.044), (-0.045, 0.036)], 18, mats=hub)
    m.warp(lambda p: tuple(c + d * p[0] + u * p[1] + w * p[2]))
    mesh.merge(m)
    if stalks:
        for sx in (-1, 1):
            a = c - d * 0.085 + u * (sx * 0.04)
            b = c - d * 0.075 + u * (sx * 0.165) + w * 0.012
            tip = b + u * (sx * 0.022)
            tube(mesh, hub, [tuple(a), tuple(b), tuple(tip)], [0.008, 0.006, 0.010], seg=10)


def binnacle(mesh, x, y, z, width=0.36, height=0.085, depth=0.20, dials=((-0.085, 0.052), (0.085, 0.052)),
             hood='c_dash', face='c_leather', figure='c_dial', drop=0.0):
    """the instruments' hood on the dash: (x, y, z) = the middle of its foot on the driver's side (the dials' face is
    there, looking back at the driver); the hood runs `depth` forward and down to the dash, which falls by `drop`
    over that length. dials: (x, radius)"""
    n = 22
    rows = []
    for f, sc in ((-0.14, 1.0), (0.0, 1.0), (0.35, 0.92), (0.75, 0.62), (1.0, 0.12)):
        row = []
        for i in range(n + 1):
            a = math.pi * i / n
            row.append((x - math.cos(a) * width / 2 * (0.9 + 0.1 * sc),
                        y - drop * max(f, 0.0) + math.sin(a) ** 0.8 * height * sc, z + depth * f))
        rows.append(row)
    for j in range(len(rows) - 1):
        for i in range(n):
            q = [rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]]
            mesh.face(q, hood, out=(q[0][0] - x, 1.0, 0.0))
    # the lip's underside and the face behind it, leaning back like the wheel
    face_row = [(px, y + (py - y) * 0.86, z + 0.03 + (py - y) * 0.35) for px, py, _ in rows[1]]
    for i in range(n):
        q = [rows[0][i], rows[0][i + 1], face_row[i + 1], face_row[i]]
        mesh.face(q, hood, out=(x - q[0][0], -1.0, 0.0))
    mesh.face(face_row, face, smooth=False, out=(0, 0.3, -1))
    dseg = 28
    for idx, (dx, rad) in enumerate(dials):
        cy = y + height * 0.40
        cz = z + 0.03 + height * 0.40 * 0.35 - 0.004
        # metallic outer gauge bezel + bright inner scale ring + recessed face + red needle
        bezel = [[(x + dx + rr * math.cos(2 * math.pi * i / dseg), cy + rr * math.sin(2 * math.pi * i / dseg) * 0.94,
                   cz + rr * math.sin(2 * math.pi * i / dseg) * 0.33 - 0.002) for rr in (rad * 1.06, rad)] for i in range(dseg)]
        ring = [[(x + dx + rr * math.cos(2 * math.pi * i / dseg), cy + rr * math.sin(2 * math.pi * i / dseg) * 0.94,
                  cz + rr * math.sin(2 * math.pi * i / dseg) * 0.33) for rr in (rad, rad * 0.82)] for i in range(dseg)]
        for i in range(dseg):
            a, b = bezel[i], bezel[(i + 1) % dseg]
            mesh.face([a[0], b[0], b[1], a[1]], 'c_metal', smooth=False, out=(0, 0.3, -1))
            a, b = ring[i], ring[(i + 1) % dseg]
            mesh.face([a[0], b[0], b[1], a[1]], figure, smooth=False, out=(0, 0.3, -1))
        mesh.face([p[1] for p in ring], face, smooth=False, out=(0, 0.3, -1))
        # instrument needle & hub cap
        na = math.radians(-135.0 + 38.0 * (idx % 3))
        ca, sa = math.cos(na), math.sin(na)
        px0, py0, pz0 = x + dx, cy, cz - 0.0025
        px1 = px0 + rad * 0.72 * ca
        py1 = py0 + rad * 0.72 * sa * 0.94
        pz1 = pz0 + rad * 0.72 * sa * 0.33
        tube(mesh, 'c_red', [(px0, py0, pz0), (px1, py1, pz1)], [0.0024, 0.0012], seg=6)
        ellipsoid(mesh, 'c_metal', (px0, py0, pz0), (0.0055, 0.0055, 0.003), seg=8, rings=4)


def gear_lever(mesh, x, y, z, height=0.19, knob='c_metal'):
    """pleated leather gaiter, metallic shift collar, lever and sculpted knob standing on the console at (x, y, z)"""
    # 4-pleat stitched leather gaiter cone around Y (outward normal verified: (x+r cos a, y, z-r sin a))
    seg = 16
    prof = [(0.0, 0.052), (0.010, 0.044), (0.018, 0.048), (0.028, 0.036), (0.037, 0.040),
            (0.048, 0.027), (0.057, 0.031), (0.068, 0.019), (0.078, 0.014)]
    rows = []
    for dy, rr in prof:
        rows.append([(x + rr * math.cos(2 * math.pi * i / seg), y + dy, z - rr * math.sin(2 * math.pi * i / seg)) for i in range(seg)])
    mesh.grid(rows, 'c_leather', close_u=True)
    # base trim bezel ring & reverse-lockout collar
    mesh.cylinder('c_plastic', (x, y + 0.003, z), 0.056, 0.006, axis='y', segments=18)
    tube(mesh, 'c_metal', [(x, y + 0.072, z), (x, y + height - 0.022, z - 0.012)], 0.007, seg=10, cap=False)
    mesh.cylinder('c_metal', (x, y + height - 0.032, z - 0.010), 0.014, 0.016, axis='y', segments=14)
    # sculpted shift knob with top metallic shift-gate cap
    ellipsoid(mesh, knob, (x, y + height, z - 0.014), (0.024, 0.028, 0.024), seg=16, rings=10)
    mesh.cylinder('c_metal', (x, y + height + 0.025, z - 0.014), 0.014, 0.004, axis='y', segments=14)


def hand_brake(mesh, x, y, z, length=0.24):
    tube(mesh, 'c_leather', [(x, y, z), (x, y + 0.03, z + length * 0.55), (x, y + 0.055, z + length)],
         [0.016, 0.018, 0.016], seg=12)
    ellipsoid(mesh, 'c_metal', (x, y + 0.057, z + length + 0.012), (0.012, 0.012, 0.012), seg=12, rings=6)


def inside_mirror(mesh, y, z, x=0.0, width=0.23, stalk=None):
    """the rear-view mirror hanging at the windscreen's top: (y, z) = its middle; stalk: where its stalk ends (y, z), under the glass"""
    pillow(mesh, 'c_plastic', (width, 0.062, 0.030), (x, y, z), cuts=4)
    # reflective inner mirror face looking back towards driver (-z)
    mesh.box('c_metal', x - width * 0.45, x + width * 0.45, y - 0.025, y + 0.025, z - 0.016, z - 0.012, bevel=0.001, segments=1)
    ellipsoid(mesh, 'c_plastic', (x, y + 0.020, z + 0.014), (0.013, 0.013, 0.013), seg=10, rings=6)
    ye, ze = stalk or (y + 0.075, z + 0.055)
    tube(mesh, 'c_plastic', [(x, y + 0.02, z + 0.01), (x, ye, ze)], 0.009, seg=10)


def arm_rest(mesh, x, y, z0, z1, side, mat='c_plastic'):
    """a door's arm rest with its pull: on the door card at x (side: +1 left door; the rest stands in from it)"""
    xi = x - side * 0.035
    pillow(mesh, mat, (0.075, 0.060, z1 - z0), (xi, y, (z0 + z1) / 2), cuts=4)
    tube(mesh, 'c_metal', [(xi - side * 0.025, y + 0.035, z1 - 0.10), (xi - side * 0.040, y + 0.075, z1 - 0.07),
                           (xi - side * 0.025, y + 0.105, z1 - 0.04)], 0.007, seg=10)


def shelf_speakers(mesh, y, z, xs=(-0.42, 0.42), r=0.075):
    """the speakers' grilles on the parcel shelf"""
    for x in xs:
        mesh.cylinder('c_plastic', (x, y + 0.004, z), r, 0.010, axis='y', segments=24)
        mesh.cylinder('c_metal', (x, y + 0.009, z), r * 0.88, 0.004, axis='y', segments=24)
        mesh.cylinder('c_leather', (x, y + 0.011, z), r * 0.80, 0.005, axis='y', segments=24)

"""
Textures painted at build time with numpy (sRGB floats, row 0 = bottom): the lamp lenses (the game lights them through
these maps: bright parts glow), the tyre's tread and sidewall, and the number plate image made by hayate_textures.py.
"""
import os

import bpy
import numpy as np

import hayate_kit as K

TEX_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'textures', 'hayate')


class Canvas:
    def __init__(self, w, h):
        self.w, self.h = w, h
        u = (np.arange(w) + 0.5) / w
        v = (np.arange(h) + 0.5) / h
        self.U, self.V = np.meshgrid(u, v)
        self.rgb = np.zeros((h, w, 3), np.float32)

    def fill(self, c):
        self.rgb[:] = c

    def paint(self, alpha, c):
        a = np.clip(alpha, 0, 1)[..., None]
        self.rgb = self.rgb * (1 - a) + np.array(c, np.float32) * a

    def box(self, u0, u1, v0, v1, soft=0.004):
        """coverage of a box in uv (soft edges)"""
        su = soft
        a = np.clip((self.U - u0) / su + 0.5, 0, 1) * np.clip((u1 - self.U) / su + 0.5, 0, 1)
        b = np.clip((self.V - v0) / su + 0.5, 0, 1) * np.clip((v1 - self.V) / su + 0.5, 0, 1)
        return a * b

    def image(self, name, path=None):
        rgba = np.ones((self.h, self.w, 4), np.float32)
        rgba[..., :3] = np.clip(self.rgb, 0, 1)
        img = bpy.data.images.new(name, self.w, self.h, alpha=False)
        img.pixels.foreach_set(rgba.ravel())
        if path:
            img.filepath_raw = path
            img.file_format = 'PNG'
            img.save()
        img.pack()
        return img


def _srgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def tail_lamp():
    """Each cell has a silvered bowl, then a prismatic red cover. A pale upper row over the two larger
    bulbs, with a smoked sill under them (r08, q02, n32). This picture also modulates emission."""
    from hayate_details import TAIL_XIN, TAIL_XAMBER, TAIL_REV, TAIL_SPLIT
    c = Canvas(512, 224)
    s = TAIL_XIN + (TAIL_XAMBER - TAIL_XIN) * c.U
    x0, x1 = TAIL_REV
    left = np.where(s < x0, TAIL_XIN, np.where(s < x1, x0, x1))
    right = np.where(s < x0, x0, np.where(s < x1, x1, TAIL_XAMBER))
    upper = c.V > TAIL_SPLIT
    x = 2 * (s - left) / (right - left) - 1
    y = 2 * np.where(upper, (c.V - TAIL_SPLIT) / (1 - TAIL_SPLIT), c.V / TAIL_SPLIT) - 1
    # The raised ribs catch thin lines of light across the broad bands of the reflector. Keep a wide
    # dark border on the inside of the cover, still readable when the lamp is only a few pixels high.
    edge = np.maximum(abs(x), abs(y))
    wall = np.interp(edge, [0, 0.56, 0.76, 0.83, 0.94, 1], [1, 0.95, 0.68, 0.85, 0.52, 0.23])
    hot = np.exp(-((1.45 * x) ** 2 + y ** 2) * 4.5)
    narrow = np.exp(-((2.3 * x) ** 2 + y ** 2) * 15)
    r = np.hypot(x, y)
    grooves = np.cos(42 * r) * np.exp(-r * r * 2)
    horizontal = np.cos(2 * np.pi * c.V * 26)
    vertical = np.sin(2 * np.pi * c.U * 52)
    ribs = 0.060 * horizontal + 0.052 * vertical - 0.085 * (vertical < -0.81)
    lower = 0.46 - 0.08 * y + 0.39 * hot + 0.19 * narrow + 0.095 * grooves
    lower += 0.09 * np.cos(18 * x) * np.cos(8 * y)
    upper_red = 0.61 + 0.15 * hot - 0.055 * y + 0.05 * np.cos(28 * x)
    red = (np.where(upper, upper_red, lower) + ribs) * wall * 1.11
    red *= np.interp(c.V, [0, 0.085, 0.095, 1], [0.30, 0.57, 1, 1])
    sparkle = (0.17 * upper + 0.09 * hot + 0.23 * narrow + 0.09 * (horizontal > 0.9)) * red
    c.rgb = np.stack([red, 0.055 * red + sparkle, 0.10 * red + 0.91 * sparkle], -1)
    return c.image('tex_taillight')


def rear_reflector(amber):
    """Fluted cover over a silvered bowl. The turn and reverse lamps both live in the trim atlas."""
    c = Canvas(256, 112) if amber else Canvas(144, 96)
    x, y = c.U * 2 - 1, c.V * 2 - 1
    r = np.hypot((x + (0.27 if amber else 0)) * (1.8 if amber else 1.2), y)
    wall = np.interp(np.maximum(abs(x), abs(y)), [0, 0.68, 0.86, 0.95, 1], [1, 0.90, 0.57, 0.76, 0.22])
    ribs = 0.061 * np.cos(2 * np.pi * c.U * (29 if amber else 17)) + 0.046 * np.cos(2 * np.pi * c.V * 12)
    bulb = 0.31 * np.exp(-r * r * 11) + 0.13 * np.cos(23 * r) * np.exp(-r * r * 2)
    f = (0.67 + 0.13 * np.cos(6.2 * y - 2.2) + ribs + bulb) * wall
    if amber:
        c.rgb = np.stack([f, 0.58 * f ** 1.45, 0.15 * f ** 2], -1)
    else:
        c.rgb = np.stack([f, f * 1.025, f * 1.06], -1)
    return c.image('rear_turn' if amber else 'rear_reverse')


def amber_lamp():
    """corner lamp strip: smoked front (u < 0.52), amber side; u 0.6..1 is also used by the bumper / rear turn lamps.
    Unlit amber as on the photos (n24, r08): a deep orange-amber, darker low down (the reflector's shadow), a fine
    prism grid, not a bright flat orange"""
    c = Canvas(256, 64)
    U, V = c.U, c.V
    c.fill(_srgb('#a8560c'))
    c.paint(c.box(-1, 2, 0.55, 2, soft=0.25) * 0.6, _srgb('#cc7418'))
    c.paint(c.box(-1, 2, -1, 0.35, soft=0.2) * 0.5, _srgb('#6e3208'))
    r = np.sqrt(((np.mod(U * 4, 1.0) - 0.5) / 0.45) ** 2 + ((V - 0.5) / 0.45) ** 2)
    c.paint(np.clip(1 - r, 0, 1) * 0.35, _srgb('#e08a2a'))
    fu = np.mod(U * 64, 1.0)
    fv = np.mod(V * 12, 1.0)
    c.paint(((fu < 0.18) | (fv < 0.16)) * 0.28, _srgb('#4a2006'))
    smoke = c.box(-1, 0.52, -1, 2, soft=0.02)
    c.paint(smoke * 0.92, _srgb('#14110f'))
    c.paint(smoke * c.box(0.08, 0.46, 0.25, 0.75) * 0.25, _srgb('#a85808'))
    edge = np.maximum(c.box(-1, 2, -1, 0.06), c.box(-1, 2, 0.94, 2))
    c.paint(edge, _srgb('#101012'))
    return c.image('tex_amber', None)


def clear_lamp():
    """the front combination lamp's clear part (the clearance lamp; u inboard → outboard, v up), as on r03 / n06: fine
    vertical flutes over a chrome reflector (a bright band along its top, a second, softer one low down), the bulb's
    dark round socket near the inboard end, a light-grey housing rim round the lens"""
    c = Canvas(256, 64)
    U, V = c.U, c.V
    c.fill(_srgb('#aeb5bb'))
    c.paint(c.box(-1, 2, 0.58, 0.86, soft=0.14) * 0.75, _srgb('#eef2f5'))
    c.paint(c.box(0.25, 0.95, 0.16, 0.38, soft=0.12) * 0.55, _srgb('#e2e7eb'))
    c.paint(c.box(-1, 2, 0.40, 0.56, soft=0.10) * 0.35, _srgb('#7d858c'))
    flutes = 0.5 + 0.5 * np.sin(U * 2 * np.pi * 46)
    c.paint(flutes * 0.22, _srgb('#6f777e'))
    c.paint((np.mod(V * 6, 1.0) < 0.08) * 0.18, _srgb('#ffffff'))
    r = np.sqrt(((U - 0.075) / 0.050) ** 2 + ((V - 0.50) / 0.22) ** 2)
    c.paint(np.clip((1.0 - r) / 0.12, 0, 1), _srgb('#2e3236'))
    c.paint(np.clip((0.55 - r) / 0.12, 0, 1), _srgb('#14171a'))
    rim = np.maximum(np.maximum(c.box(-1, 0.018, -1, 2), c.box(0.982, 2, -1, 2)),
                     np.maximum(c.box(-1, 2, -1, 0.07), c.box(-1, 2, 0.93, 2)))
    c.paint(rim, _srgb('#8a8f94'))
    return c.image('tex_headlight', None)


def popup_lens():
    """the rectangular sealed beam's lens: vertical flutes, a horizontal band of prisms, the reflector's glow behind"""
    c = Canvas(256, 192)
    U, V = c.U, c.V
    c.fill(_srgb('#c9d2da'))
    r = np.sqrt(((U - 0.5) / 0.5) ** 2 + ((V - 0.48) / 0.55) ** 2)
    c.paint(np.clip(1 - r, 0, 1) * 0.6, _srgb('#ffffff'))
    flutes = np.abs(np.sin(U * np.pi * 24))
    c.paint((flutes < 0.25) * 0.35, _srgb('#8c96a0'))
    band = c.box(-1, 2, 0.40, 0.58)
    prism = (np.sin(U * 2 * np.pi * 36) > 0.2) * band
    c.paint(prism * 0.45, _srgb('#9aa4ae'))
    c.paint(np.clip(1 - np.sqrt(((U - 0.5) / 0.12) ** 2 + ((V - 0.5) / 0.16) ** 2), 0, 1) * 0.5, _srgb('#ffffff'))
    return c.image('tex_popup_lens', None)


def tyre():
    """multiplier map (the game tints it with its tyre colour): tread blocks and grooves, sidewall ribs and a plain
    lettering band (no brand). u: 1/6 of the way round, v: across the profile (inner bead 0 → outer bead 1)"""
    c = Canvas(512, 256)
    U, V = c.U, c.V
    c.fill((0.80, 0.80, 0.80))
    tread = (V > 0.34) & (V < 0.66)
    # lateral sipes and shoulder blocks
    s1 = (np.abs(((U * 28 + (V > 0.5) * 0.5) % 1.0) - 0.5) < 0.06) & tread
    c.paint(s1 * 0.8, (0.30, 0.30, 0.30))
    sh = ((V > 0.30) & (V < 0.38)) | ((V > 0.62) & (V < 0.70))
    sh_g = (np.abs(((U * 14) % 1.0) - 0.5) < 0.10) & sh
    c.paint(sh_g * 0.9, (0.25, 0.25, 0.25))
    # sidewall: a ring band and plain raised "lettering" blocks on the outer side
    for v0, v1 in ((0.04, 0.06), (0.94, 0.96), (0.80, 0.81)):
        c.paint(c.box(-1, 2, v0, v1), (0.60, 0.60, 0.60))
    letters = (np.abs(((U * 9) % 1.0) - 0.5) < 0.32) & (V > 0.845) & (V < 0.885)
    c.paint(letters * 0.6, (1.0, 1.0, 1.0))
    return c.image('tex_tire', None)


def plate():
    path = os.path.join(TEX_DIR, 'plate.png')
    if not os.path.exists(path):
        return None
    img = bpy.data.images.load(path)
    img.pack()
    return img


def apply(mat, img, multiply=None):
    """base colour from the image (× colour if given); for lamps the emission follows the image too"""
    nt = mat.node_tree
    p = nt.nodes.get('Principled BSDF')
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = img
    t.interpolation = 'Linear'
    if multiply is not None:
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 1.0
        nt.links.new(t.outputs['Color'], mix.inputs['A'])
        mix.inputs['B'].default_value = K.srgb(multiply)
        nt.links.new(mix.outputs['Result'], p.inputs['Base Color'])
    else:
        nt.links.new(t.outputs['Color'], p.inputs['Base Color'])
    return t


def emission_from(mat, tex_node):
    nt = mat.node_tree
    p = nt.nodes.get('Principled BSDF')
    nt.links.new(tex_node.outputs['Color'], p.inputs['Emission Color'])

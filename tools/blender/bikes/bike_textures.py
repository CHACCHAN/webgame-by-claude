"""
High-resolution procedural textures for the motorcycles (deterministic, numpy + Pillow; no photo pixels):

  <python with numpy + Pillow> tools/blender/bikes/bike_textures.py [nsr250r ...]   -> tools/blender/textures/<id>/*.png

Generated per bike:
  nsr250r/   headlight.png, taillight.png, disc.png, disc_nrm.png, dash.png, plate.png
  ninjah2/   headlight.png, taillight.png, disc.png, disc_nrm.png, dash.png, plate.png
  hayabusa/  headlight.png, taillight.png, disc.png, disc_nrm.png, dash.png, plate.png
"""
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'textures')
FONT_PATHS = [
    '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
]


def _font(size):
    for fp in FONT_PATHS:
        if os.path.exists(fp):
            try:
                return ImageFont.truetype(fp, size)
            except Exception:
                pass
    return ImageFont.load_default()


def _save(bike, name, rgb):
    os.makedirs(os.path.join(ROOT, bike), exist_ok=True)
    if isinstance(rgb, Image.Image):
        im = rgb.convert('RGB')
    else:
        im = Image.fromarray(np.clip(rgb * 255 + 0.5, 0, 255).astype(np.uint8), 'RGB')
    im.save(os.path.join(ROOT, bike, name), optimize=True)
    print('wrote', os.path.join(ROOT, bike, name), im.size)


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def _normal_from_h(hm, du, dv, wrap_u=True):
    hu = (np.roll(hm, -1, 1) - np.roll(hm, 1, 1)) / (2.0 * du)
    if not wrap_u:
        hu[:, 0] = hu[:, 1]
        hu[:, -1] = hu[:, -2]
    hv = np.gradient(hm, axis=0) / dv
    n = np.stack([-hu, -hv, np.ones_like(hm)], axis=-1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


# ---------------------------------------------------------------- lamps

def nsr_headlight(w=1024, h=640):
    v, u = np.mgrid[0:h, 0:w].astype(float)
    u = (u + 0.5) / w
    v = 1.0 - (v + 0.5) / h
    aspect = 1.5
    x = (u - 0.48) * aspect
    y = v - 0.51
    r = np.sqrt(x * x + y * y)
    # deep parabolic chrome reflector with stepped radial ribs and bright horizon bounce
    refl = 0.54 + 0.34 * np.exp(-((r - 0.23) / 0.10) ** 2) - 0.24 * smooth(0.36, 0.78, r) + 0.14 * smooth(0.12, -0.42, y)
    refl += 0.07 * np.cos(r * 42.0) * smooth(0.10, 0.35, r) * (1.0 - smooth(0.45, 0.72, r))
    # H4 halogen bulb dome + chrome shield
    shield = smooth(0.082, 0.064, r)
    refl = refl * (1 - shield) + shield * (0.20 + 0.55 * np.exp(-(((x + 0.02) ** 2 + (y - 0.03) ** 2) / 0.0005)))
    refl += 0.42 * np.exp(-((r - 0.090) / 0.011) ** 2)
    # 20 crisp vertical glass prism flutes + mid horizontal optical break
    cols = 20
    f = (u * cols) % 1.0
    ci = np.minimum((u * cols).astype(int), cols - 1)
    sm = np.zeros_like(refl)
    for c in range(cols):
        m = ci[0] == c
        sm[:, m] = refl[:, m].mean(axis=1, keepdims=True)
    refl = 0.42 * refl + 0.58 * sm
    flute = 0.86 + 0.26 * np.sin(np.pi * f) ** 2 - 0.22 * smooth(0.06, 0.0, f) - 0.12 * smooth(0.94, 1.0, f)
    flute -= 0.14 * np.exp(-((v - 0.34) / 0.010) ** 2)
    flute -= 0.08 * np.exp(-((v - 0.68) / 0.008) ** 2)
    val = refl * flute
    val *= 0.30 + 0.70 * smooth(0.97, 0.78, v)
    val *= 0.72 + 0.28 * smooth(0.0, 0.10, v)
    edge = np.minimum(np.minimum(u, 1 - u) * aspect, np.minimum(v, 1 - v))
    val *= 0.22 + 0.78 * smooth(0.010, 0.032, edge)
    val = np.clip(val * 0.72, 0.03, 1.0)
    rgb = np.stack([val * 0.98, val * 0.99, val * 1.0], axis=-1)
    _save('nsr250r', 'headlight.png', rgb)


def nsr_taillight(w=768, h=384):
    """MC21 rectangular red tail lamp with twin reflector bowls and horizontal/vertical prism flutes"""
    v, u = np.mgrid[0:h, 0:w].astype(float)
    u = (u + 0.5) / w
    v = 1.0 - (v + 0.5) / h
    val = 0.26 + 0.06 * smooth(0.0, 1.0, v)
    for cu in (0.28, 0.72):
        r = np.sqrt(((u - cu) * 2.4) ** 2 + ((v - 0.50) * 1.15) ** 2)
        val += 0.48 * np.exp(-(r / 0.32) ** 2) + 0.26 * np.exp(-(r / 0.09) ** 2)
    # prism grid (horizontal ribs + fine vertical flutes)
    val *= (0.86 + 0.14 * np.sin(v * np.pi * 14.0) ** 2) * (0.91 + 0.09 * np.sin(u * np.pi * 44.0) ** 2)
    # centre divider & dark perimeter seal
    val *= 0.60 + 0.40 * smooth(0.008, 0.030, np.abs(u - 0.5))
    edge = np.minimum(np.minimum(u, 1 - u) * 2.0, np.minimum(v, 1 - v))
    val *= 0.22 + 0.78 * smooth(0.012, 0.045, edge)
    r = np.clip(val * 1.18 + 0.06, 0.0, 1.0)
    g = np.clip(val * 0.12 + np.maximum(0.0, val - 0.72) * 0.35, 0.0, 1.0)
    b = np.clip(val * 0.12 + np.maximum(0.0, val - 0.75) * 0.25, 0.0, 1.0)
    _save('nsr250r', 'taillight.png', np.stack([r, g, b], axis=-1))


def h2_headlight(w=1024, h=820):
    v, u = np.mgrid[0:h, 0:w].astype(float)
    x = (u + 0.5) / h - 0.5
    y = 0.5 - (v + 0.5) / h
    r = np.sqrt(x * x + y * y)
    ang = np.arctan2(y, x)
    val = np.full((h, w), 0.04)
    # outer machined dark-chrome shroud + stepped bevel ring
    shroud = smooth(0.47, 0.45, r) * smooth(0.37, 0.39, r)
    val += 0.22 * shroud * (0.7 + 0.3 * np.cos(ang * 2.0 - 0.8))
    ring = smooth(0.425, 0.41, r) * smooth(0.36, 0.375, r)
    val += 0.74 * ring * (0.78 + 0.22 * np.cos(ang - 2.1))
    # optical glass dome lens over LED projector optics
    lens = smooth(0.365, 0.35, r)
    inner = 0.14 + 0.34 * np.exp(-((r - 0.24) / 0.065) ** 2) + 0.12 * smooth(0.0, -0.32, y)
    inner += 0.10 * np.exp(-((r - 0.14) / 0.03) ** 2)
    inner += 0.72 * np.exp(-(r / 0.055) ** 2)
    inner += 0.42 * np.exp(-(((x + 0.13) ** 2 + (y - 0.16) ** 2) / 0.0032))
    val = val * (1 - lens) + inner * lens
    # right strip: LED position fangs with crisp micro-optics
    pos = (u + 0.5) / w > 0.8
    rib = 0.78 + 0.14 * np.sin(v / h * np.pi * 48) ** 2 + 0.06 * np.sin(u / w * np.pi * 120) ** 2
    val[pos] = rib[pos]
    val = np.clip(val, 0.02, 1.0)
    rgb = np.stack([val * 0.94, val * 0.97, val * 1.0], axis=-1)
    _save('ninjah2', 'headlight.png', rgb)


def h2_taillight(w=768, h=384):
    v, u = np.mgrid[0:h, 0:w].astype(float)
    u = (u + 0.5) / w
    v = 1.0 - (v + 0.5) / h
    base = 0.13 + 0.05 * smooth(0.0, 1.0, v)
    cells = np.zeros_like(u)
    hot = np.zeros_like(u)
    for row, (v0, v1) in enumerate(((0.20, 0.46), (0.54, 0.82))):
        n = 7 if row == 0 else 8
        for k in range(n):
            u0 = 0.07 + (0.86 * k + 0.06) / n
            u1 = 0.07 + (0.86 * (k + 1) - 0.06) / n
            du = np.minimum(u - u0, u1 - u) * w
            dv = np.minimum(v - v0, v1 - v) * h
            c = smooth(0.0, 5.0, np.minimum(du, dv))
            cells = np.maximum(cells, c)
            cu, cv = (u0 + u1) / 2, (v0 + v1) / 2
            d = np.hypot((u - cu) * 16.0, (v - cv) * 8.0)
            hot = np.maximum(hot, np.exp(-(d / 0.38) ** 2) * c)
    val = base * (1 - cells) + cells * (0.55 + 0.25 * smooth(0.2, 0.9, v)) + hot * 0.35
    edge = np.minimum(np.minimum(u, 1 - u) * 2.0, np.minimum(v, 1 - v))
    val *= 0.25 + 0.75 * smooth(0.02, 0.06, edge)
    r = np.clip(val * 1.08 + 0.08 * (1 - cells), 0, 1)
    g = np.clip(val * (0.14 + 0.48 * hot), 0, 1)
    b = np.clip(val * (0.15 + 0.42 * hot), 0, 1)
    _save('ninjah2', 'taillight.png', np.stack([r, g, b], axis=-1))


def _bowl(x, y, rx, ry, facets=12):
    r = np.sqrt((x / rx) ** 2 + (y / ry) ** 2)
    a = np.arctan2(y / ry, x / rx)
    face = 0.5 + 0.5 * np.cos(facets * a)
    rings = 0.5 + 0.5 * np.cos(r * np.pi * 6.0)
    val = 0.44 + 0.34 * np.exp(-((r - 0.55) / 0.22) ** 2) * (0.65 + 0.25 * face + 0.10 * rings) + 0.14 * smooth(0.2, -0.6, y / ry)
    val -= 0.12 * smooth(0.78, 1.0, r)
    shield = smooth(0.23, 0.19, r)
    val = val * (1 - shield) + shield * (0.18 + 0.58 * np.exp(-((x / rx + 0.06) ** 2 + (y / ry - 0.07) ** 2) / 0.0035))
    val += 0.36 * np.exp(-((r - 0.23) / 0.028) ** 2)
    inside = smooth(1.0, 0.96, r)
    return val, inside


def hb_headlight(w=640, h=860):
    v, u = np.mgrid[0:h, 0:w].astype(float)
    xm = ((u + 0.5) / w - 0.5) * 0.16
    ym = (1.0 - (v + 0.5) / h) * 0.215 + 0.775
    val = 0.40 + 0.11 * np.sin((ym - 0.775) / 0.215 * np.pi * 11) ** 2 + 0.10 * smooth(0.9, 0.78, ym)
    for cy, rx, ry in ((0.921, 0.070, 0.062), (0.829, 0.058, 0.050)):
        b, ins = _bowl(xm, ym - cy, rx, ry, facets=14)
        val = val * (1 - ins) + (b * 1.14) * ins
        r = np.sqrt((xm / rx) ** 2 + ((ym - cy) / ry) ** 2)
        val -= 0.15 * np.exp(-((r - 1.0) / 0.035) ** 2)
    # specular glass glint across the clear outer cover
    val += 0.16 * np.exp(-(((xm + 0.03) / 0.04) ** 2 + ((ym - 0.94) / 0.03) ** 2))
    val *= 0.88 + 0.12 * smooth(0.775, 0.99, ym)
    val = np.clip(val, 0.03, 1.0)
    rgb = np.stack([val * 0.97, val * 0.985, val * 1.0], axis=-1)
    _save('hayabusa', 'headlight.png', rgb)


def hb_taillight(w=768, h=384):
    v, u = np.mgrid[0:h, 0:w].astype(float)
    u = (u + 0.5) / w
    v = 1.0 - (v + 0.5) / h
    val = 0.28 + 0.07 * smooth(0.0, 1.0, v)
    for cu in (0.30, 0.70):
        r = np.sqrt(((u - cu) * 2.5) ** 2 + ((v - 0.5) * 1.05) ** 2)
        val += 0.48 * np.exp(-(r / 0.30) ** 2) + 0.25 * np.exp(-(r / 0.075) ** 2)
    val *= 0.86 + 0.14 * np.sin(v * np.pi * 22) ** 2
    edge = np.minimum(np.minimum(u, 1 - u) * 3.0, np.minimum(v, 1 - v))
    val *= 0.30 + 0.70 * smooth(0.01, 0.08, edge)
    r = np.clip(val * 1.18 + 0.07, 0, 1)
    g = np.clip(val * 0.13 + np.maximum(0.0, val - 0.72) * 0.30, 0, 1)
    b = np.clip(val * 0.14 + np.maximum(0.0, val - 0.75) * 0.22, 0, 1)
    _save('hayabusa', 'taillight.png', np.stack([r, g, b], axis=-1))


# ---------------------------------------------------------------- brake discs (albedo + normal)

def _disc(bike, holes, w=512, h=320, hole_r=2.5):
    """high-res drilled steel ring tile: albedo (disc.png) + tangent normal map (disc_nrm.png)"""
    v, u = np.mgrid[0:h, 0:w].astype(float)
    u = (u + 0.5) / w
    v = 1.0 - (v + 0.5) / h
    um, vm = u * 74.0, v * 45.0
    rng = np.random.default_rng(7)
    marks = np.interp(v, np.linspace(0, 1, 180), rng.normal(0.0, 1.0, 180))
    fine = np.interp(v, np.linspace(0, 1, 320), rng.normal(0.0, 1.0, 320))
    val = 1.0 + 0.045 * marks + 0.02 * fine
    col = np.array([0.58, 0.595, 0.61])
    hole = np.zeros_like(u)
    rim = np.zeros_like(u)
    hm = (marks * 0.00004 + fine * 0.00002).astype(np.float32)
    for hu, hv in holes:
        for du in (-1.0, 0.0, 1.0):
            d = np.hypot(um - (hu + du) * 74.0, vm - hv * 45.0)
            hmask = smooth(hole_r + 0.45, hole_r - 0.25, d)
            hole = np.maximum(hole, hmask)
            rmask = smooth(hole_r + 1.5, hole_r + 0.6, d) * (1.0 - hmask)
            rim = np.maximum(rim, rmask)
            # chamfered countersink into hole
            hm -= (hmask * 0.0022 + rmask * 0.00035).astype(np.float32)
    # swept pad contact band: slightly darker at very inner/outer edges
    band = 0.86 + 0.14 * smooth(0.05, 0.14, v) * smooth(0.96, 0.88, v)
    shade = (val * band * (1 - hole) * (1 + 0.26 * rim) + hole * 0.06)
    rgb = np.clip(col[None, None, :] * shade[..., None], 0, 1)
    nrm = _normal_from_h(hm, 0.074 / w, 0.045 / h, wrap_u=True)
    _save(bike, 'disc.png', rgb)
    _save(bike, 'disc_nrm.png', nrm)


def nsr_disc():
    """NSR250R MC21 drilled floating disc: three-hole diagonal pattern"""
    _disc('nsr250r', [(0.16, 0.28), (0.44, 0.52), (0.72, 0.76)], hole_r=2.3)


def h2_disc():
    _disc('ninjah2', [(0.17, 0.26), (0.43, 0.46), (0.69, 0.66), (0.93, 0.82)], hole_r=2.5)


def hb_disc():
    _disc('hayabusa', [(0.12, 0.36), (0.37, 0.64), (0.62, 0.36), (0.87, 0.64)], hole_r=2.2)


# ---------------------------------------------------------------- instrument clusters (dash.png)

def _draw_dial(draw, cx, cy, r, bg, fg, accent, ticks, red_from, needle_deg, label='', max_num=None):
    draw.ellipse([cx - r - 5, cy - r - 5, cx + r + 5, cy + r + 5], fill=(35, 37, 40), outline=(90, 94, 100), width=2)
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=bg)
    a0, a1 = 135.0, 405.0
    for i in range(ticks + 1):
        t = i / ticks
        ang = math.radians(a0 + (a1 - a0) * t)
        col = accent if t >= red_from else fg
        major = (i % 2 == 0)
        r0 = r * (0.74 if major else 0.82)
        r1 = r * 0.92
        draw.line([(cx + r0 * math.cos(ang), cy + r0 * math.sin(ang)),
                   (cx + r1 * math.cos(ang), cy + r1 * math.sin(ang))], fill=col, width=4 if major else 2)
        if major and max_num is not None:
            rn = r * 0.58
            val = int(round(max_num * t))
            txt = str(val)
            f = _font(max(12, int(r * 0.16)))
            bb = draw.textbbox((0, 0), txt, font=f)
            tw, th = bb[2] - bb[0], bb[3] - bb[1]
            draw.text((cx + rn * math.cos(ang) - tw / 2, cy + rn * math.sin(ang) - th / 2), txt, fill=col, font=f)
    if label:
        f = _font(max(11, int(r * 0.13)))
        bb = draw.textbbox((0, 0), label, font=f)
        draw.text((cx - (bb[2] - bb[0]) / 2, cy + r * 0.28), label, fill=fg, font=f)
    # needle
    na = math.radians(needle_deg)
    draw.line([(cx - r * 0.16 * math.cos(na), cy - r * 0.16 * math.sin(na)),
               (cx + r * 0.84 * math.cos(na), cy + r * 0.84 * math.sin(na))], fill=(235, 45, 32), width=4)
    draw.ellipse([cx - 9, cy - 9, cx + 9, cy + 9], fill=(28, 30, 34), outline=(140, 145, 150), width=2)


def nsr_dash():
    """NSR250R MC21 3-gauge white-face sponge-mounted instrument cluster"""
    im = Image.new('RGB', (1024, 512), (24, 25, 28))
    d = ImageDraw.Draw(im)
    # dark foam surround
    d.rounded_rectangle([18, 18, 1006, 494], radius=48, fill=(28, 30, 34), outline=(52, 55, 60), width=4)
    _draw_dial(d, 210, 290, 130, (238, 238, 232), (22, 26, 36), (210, 24, 28), 18, 0.85, 165, 'km/h', 180)
    _draw_dial(d, 512, 240, 185, (238, 238, 232), (22, 26, 36), (210, 24, 28), 26, 0.80, 185, 'x1000 r/min', 13)
    _draw_dial(d, 825, 290, 115, (238, 238, 232), (22, 26, 36), (210, 24, 28), 10, 0.78, 255, 'TEMP', None)
    # indicator lights (N, OIL, TURN)
    for x, col in ((340, (40, 200, 75)), (400, (220, 40, 35)), (655, (235, 165, 30))):
        d.ellipse([x - 12, 422, x + 12, 446], fill=col, outline=(70, 72, 76), width=2)
    _save('nsr250r', 'dash.png', im)


def h2_dash():
    """Ninja H2: analog tach (left) + dark inverted multi-function LCD (right)"""
    im = Image.new('RGB', (1024, 512), (18, 19, 22))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([18, 18, 1006, 494], radius=42, fill=(22, 24, 28), outline=(58, 62, 68), width=4)
    _draw_dial(d, 280, 256, 195, (14, 15, 18), (228, 234, 240), (235, 42, 32), 32, 0.86, 175, 'x1000 RPM', 16)
    # right inverted LCD
    d.rounded_rectangle([520, 72, 968, 440], radius=22, fill=(10, 14, 20), outline=(72, 78, 88), width=4)
    f_big = _font(118)
    f_mid = _font(36)
    f_sm = _font(26)
    d.text((575, 110), '0', fill=(215, 238, 255), font=f_big)
    d.text((665, 185), 'km/h', fill=(130, 175, 205), font=f_mid)
    d.text((840, 110), 'N', fill=(85, 230, 95), font=_font(96))
    # boost bar
    d.text((555, 290), 'BOOST', fill=(115, 225, 75), font=f_sm)
    for k in range(12):
        col = (95, 220, 60) if k < 4 else (40, 48, 56)
        d.rectangle([555 + k * 31, 330, 578 + k * 31, 362], fill=col)
    d.text((555, 385), 'KTRC 1   PWR FULL   82C', fill=(140, 170, 195), font=f_sm)
    _save('ninjah2', 'dash.png', im)


def hb_dash():
    """Hayabusa Gen 1: iconic 4-dial analog cluster (340 km/h speedo + tach + fuel/temp)"""
    im = Image.new('RGB', (1024, 512), (20, 21, 24))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([16, 22, 1008, 490], radius=54, fill=(24, 26, 30), outline=(58, 60, 66), width=4)
    _draw_dial(d, 130, 305, 86, (18, 20, 24), (235, 236, 238), (225, 45, 35), 8, 0.85, 220, 'FUEL', None)
    _draw_dial(d, 365, 256, 158, (18, 20, 24), (235, 236, 238), (225, 45, 35), 22, 0.90, 145, 'km/h', 340)
    _draw_dial(d, 665, 256, 158, (18, 20, 24), (235, 236, 238), (225, 45, 35), 24, 0.83, 175, 'x1000 r/min', 12)
    _draw_dial(d, 896, 305, 86, (18, 20, 24), (235, 236, 238), (225, 45, 35), 8, 0.78, 265, 'TEMP', None)
    # small green odometer LCD
    d.rectangle([470, 410, 560, 452], fill=(42, 68, 52), outline=(80, 86, 92), width=2)
    _save('hayabusa', 'dash.png', im)


# ---------------------------------------------------------------- fictional Japanese motorcycle plates

def _plate(bike, code, num, green_border=True):
    """fictional Japanese motorcycle licence plate (朧 region)"""
    w, h = 512, 320
    im = Image.new('RGB', (w, h), (238, 238, 232))
    d = ImageDraw.Draw(im)
    if green_border:
        d.rounded_rectangle([10, 10, w - 10, h - 10], radius=16, outline=(22, 102, 54), width=12)
    else:
        d.rounded_rectangle([10, 10, w - 10, h - 10], radius=16, outline=(180, 182, 176), width=4)
    ink = (20, 96, 50)
    f_top = _font(62)
    f_num = _font(148)
    bb = d.textbbox((0, 0), code, font=f_top)
    d.text(((w - (bb[2] - bb[0])) / 2, 34), code, fill=ink, font=f_top)
    bb2 = d.textbbox((0, 0), num, font=f_num)
    d.text(((w - (bb2[2] - bb2[0])) / 2, 126), num, fill=ink, font=f_num)
    # two mounting bolt heads
    for bx in (110, w - 110):
        d.ellipse([bx - 12, 52, bx + 12, 76], fill=(150, 154, 160), outline=(85, 88, 92), width=2)
    _save(bike, 'plate.png', im)


def nsr_plate():
    _plate('nsr250r', '朧 250', '21-90', green_border=False)


def h2_plate():
    _plate('ninjah2', '朧 1000', '99-82', green_border=True)


def hb_plate():
    _plate('hayabusa', '朧 1300', '13-00', green_border=True)


MAKERS = {
    'nsr250r': [nsr_headlight, nsr_taillight, nsr_disc, nsr_dash, nsr_plate],
    'ninjah2': [h2_headlight, h2_taillight, h2_disc, h2_dash, h2_plate],
    'hayabusa': [hb_headlight, hb_taillight, hb_disc, hb_dash, hb_plate],
}

if __name__ == '__main__':
    for bike in (sys.argv[1:] or list(MAKERS)):
        for fn in MAKERS[bike]:
            fn()

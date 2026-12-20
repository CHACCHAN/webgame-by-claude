#!/usr/bin/env python3
"""Signage textures for the Tobu 80000 series Blender model (tools/blender/tobu80000.py).

2025 Tobu Urban Park Line (東武アーバンパークライン): 急行 アーバンパークライン / URBAN PARK LINE.
Never uses the old '野田線' signage! Also renders crisp front 'TOBU URBAN PARK LINE' brand plate.
Deterministic PIL output using keikyu1000_textures.Matrix + Noto Sans CJK JP (SIL OFL 1.1).
"""
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFont

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import keikyu1000_textures as KT  # noqa: E402
import tobu30000_textures as T30  # noqa: E402

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'textures', 'tobu80000')
WHITE = (244, 248, 255)
RED = (228, 28, 34)
CYAN = (56, 198, 255)
GREEN = (112, 218, 56)
NUMBERS = ('81501', '82501', '85501')


def _text_jp(m, text, x_m, y_m, cw_m, ch_m, pitch_m, colour):
    """Render CJK/katakana text without stretching prolonged-sound mark 'ー' into a square."""
    dx, dy, S = m.cols / m.w_m, m.rows / m.h_m, m.S
    for k, c in enumerate(text):
        xk = x_m + k * pitch_m
        if c == 'ー':
            w_px = max(1, round(cw_m * 0.86 * dx * S))
            h_px = max(1, round(ch_m * 0.16 * dy * S))
            bar = Image.new('L', (w_px, h_px), 255)
            m._paste_cov(bar, xk + cw_m * 0.07, y_m + ch_m * 0.42, colour)
        else:
            m.text_cjk(c, xk, y_m, cw_m, ch_m, pitch_m, colour)


def led_front():
    """Unified center top LED display matching 81502 / 85503 photos:
    left type badge ('急行 / EXPRESS') + right destination ('アーバンパークライン / URBAN PARK LINE')."""
    m = KT.Matrix(1.12, 0.18, 352, 56)
    fw = round(0.32 / 1.12 * 352)
    m.fill(RED, 2, 2, fw, 54)
    m.text_cjk('急行', 0.042, 0.014, 0.100, 0.104, 0.125, WHITE)
    m.text_fit('EXPRESS', 0.040, 0.132, 0.23, 0.028, WHITE)
    _text_jp(m, 'アーバンパークライン', 0.355, 0.022, 0.068, 0.094, 0.072, WHITE)
    m.text_fit('URBAN PARK LINE', 0.44, 0.132, 0.56, 0.028, CYAN)
    m.dots_from_layers()
    return m


def led_side():
    m = KT.Matrix(0.96, 0.15, 384, 60)
    fw = round(0.26 / 0.96 * 384)
    m.fill(RED, 0, 2, fw, 58)
    m.text_cjk('急行', 0.032, 0.012, 0.084, 0.088, 0.102, WHITE)
    m.text_fit('EXPRESS', 0.030, 0.114, 0.20, 0.024, WHITE)
    _text_jp(m, 'アーバンパークライン', 0.295, 0.018, 0.060, 0.082, 0.064, WHITE)
    m.text_fit('URBAN PARK LINE', 0.36, 0.114, 0.50, 0.024, CYAN)
    m.dots_from_layers()
    return m


def brand_front_plate(path):
    """Crisp transparent-RGBA 'TOBU URBAN PARK LINE' front wordmark with blue+green arch icon (81502 / 85501 photos)."""
    w, h = 1024, 128
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    dr = ImageDraw.Draw(im)
    # Small Tobu Urban Park Line dual-arch emblem on far left
    dr.arc((18, 34, 86, 108), start=190, end=350, fill=(24, 140, 250, 255), width=11)
    dr.arc((28, 48, 76, 100), start=195, end=345, fill=(116, 212, 48, 255), width=9)
    font = None
    for cand in (
        '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',
        '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
        '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
    ):
        if os.path.exists(cand):
            font = ImageFont.truetype(cand, 56)
            break
    if font is None:
        font = ImageFont.load_default()
    dr.text((104, 34), 'TOBU URBAN PARK LINE', fill=(242, 246, 252, 255), font=font)
    im.save(path, optimize=True)


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, fn, ppm in (('led_front', led_front, 1400), ('led_side', led_side, 2000)):
        m = fn()
        for on, tail in ((True, '.png'), (False, '_off.png')):
            im = m.render(on, ppm)
            im.save(os.path.join(OUT, f'{name}{tail}'), optimize=True)
    brand_front_plate(os.path.join(OUT, 'brand_front.png'))
    res = {}
    for n in NUMBERS:
        cont, size = T30.number_contours(n)
        res[n] = {'size': [round(size[0], 5), round(size[1], 5)], 'contours': cont}
    with open(os.path.join(OUT, 'numbers.json'), 'w') as f:
        json.dump(res, f, separators=(',', ':'), sort_keys=True)
    print(f'tobu80000 textures written to {OUT}')


if __name__ == '__main__':
    main()

#!/usr/bin/env python3
"""Signage & side-decal textures for the Tobu 50000 series Blender model (tools/blender/tobu50000.py).

Photo-matched against Tobu-Series50000 51001/51002/51007/50001, 51051F/Tobu57054-Side, and 50090 TJ-Liner 51094/51095.
Generates LEDs, vector car numbers, AND crisp side orange-panel white car-number & '—TOBU' mark overlays.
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

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'textures', 'tobu50000')
WHITE = (242, 246, 255)
RED = (232, 28, 32)
ORANGE = (255, 118, 22)
CYAN = (32, 168, 255)
BLUE = (24, 92, 220)
NUMBERS = ('51007', '52007', '50007', '51051', '52051', '50051', '50092', '52092', '51092')


def _text_jp(m, text, x_m, y_m, cw_m, ch_m, pitch_m, colour):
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


def led_type(kind='tojo'):
    m = KT.Matrix(0.54, 0.17, 160, 48)
    if kind == 'tj':
        m.text_cjk('ＴＪ', 0.015, 0.018, 0.084, 0.095, 0.086, CYAN)
        _text_jp(m, 'ライナー', 0.195, 0.028, 0.064, 0.082, 0.072, CYAN)
        m.text_fit('TJ LINER', 0.13, 0.126, 0.28, 0.028, WHITE)
    else:
        m.fill(RED)
        cw, ch, pitch = 0.11, 0.10, 0.18
        m.text_cjk('急行', (0.54 - pitch - cw) / 2, 0.012, cw, ch, pitch, WHITE)
        m.text_fit('EXPRESS', 0.16, 0.128, 0.22, 0.028, WHITE)
    m.dots_from_layers()
    return m


def led_dest(kind='tojo'):
    m = KT.Matrix(0.74, 0.19, 216, 54)
    if kind == 'isesaki':
        cw, ch, pitch = 0.110, 0.106, 0.152
        m.text_cjk('伊勢崎線', (0.74 - 3 * pitch - cw) / 2, 0.014, cw, ch, pitch, WHITE)
        m.text_fit('ISESAKI LINE', 0.17, 0.140, 0.40, 0.028, WHITE)
    else:
        cw, ch, pitch = 0.118, 0.110, 0.195
        m.text_cjk('東上線', (0.74 - 2 * pitch - cw) / 2, 0.014, cw, ch, pitch, WHITE)
        m.text_fit('TOJO LINE', 0.25, 0.140, 0.24, 0.028, WHITE)
    m.dots_from_layers()
    return m


def led_side(kind='tojo'):
    m = KT.Matrix(0.84, 0.16, 336, 64)
    fw = round(0.28 / 0.84 * 336)
    if kind == 'tj':
        m.fill(BLUE, 0, 2, fw, 62)
        m.text_fit('TJ', 0.028, 0.018, 0.085, 0.090, WHITE)
        _text_jp(m, 'ライナー', 0.115, 0.032, 0.038, 0.068, 0.040, WHITE)
        m.text_fit('TJ LINER', 0.035, 0.122, 0.21, 0.025, WHITE)
        m.text_cjk('東上線', 0.36, 0.014, 0.098, 0.098, 0.150, WHITE)
        m.text_fit('TOJO LINE', 0.44, 0.122, 0.24, 0.026, WHITE)
    elif kind == 'isesaki':
        m.fill(RED, 0, 2, fw, 62)
        m.text_cjk('急行', 0.042, 0.014, 0.086, 0.094, 0.106, WHITE)
        m.text_fit('EXPRESS', 0.035, 0.122, 0.21, 0.025, WHITE)
        m.text_cjk('伊勢崎線', 0.31, 0.016, 0.090, 0.092, 0.124, WHITE)
        m.text_fit('ISESAKI LINE', 0.39, 0.122, 0.34, 0.026, WHITE)
    else:
        m.fill(RED, 0, 2, fw, 62)
        m.text_cjk('急行', 0.042, 0.014, 0.086, 0.094, 0.106, WHITE)
        m.text_fit('EXPRESS', 0.035, 0.122, 0.21, 0.025, WHITE)
        m.text_cjk('東上線', 0.36, 0.014, 0.098, 0.098, 0.150, WHITE)
        m.text_fit('TOJO LINE', 0.44, 0.122, 0.24, 0.026, WHITE)
    m.dots_from_layers()
    return m


def _font(size):
    for cand in (
        '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',
        '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
        '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
    ):
        if os.path.exists(cand):
            return ImageFont.truetype(cand, size)
    return ImageFont.load_default()


def _side_orange_panel(text, path, is_tobu=False):
    """Crisp Shuttle-Orange side panel decal with white car number or '—TOBU' mark (51002.jpg / 51095.jpg)."""
    w, h = 256, 384
    im = Image.new('RGB', (w, h), (255, 118, 12))
    dr = ImageDraw.Draw(im)
    if is_tobu:
        # Crisp white '—TOBU' emblem near upper-middle of rear-end orange panel (51002.jpg / 51095.jpg)
        dr.line((22, 92, 76, 92), fill=(246, 248, 252), width=6)
        dr.text((84, 68), 'TOBU', fill=(246, 248, 252), font=_font(44))
    else:
        # White car number near top of wide front-door orange panel (51002.jpg / 51007.jpg / 57054-Side.jpg)
        dr.text((28, 26), text, fill=(246, 248, 252), font=_font(60))
        # Subtle Tobu corporate round crest below number
        dr.ellipse((106, 114, 150, 158), outline=(246, 248, 252), width=5)
        dr.ellipse((116, 124, 140, 148), fill=(246, 248, 252))
    im.save(path, optimize=True)


def main():
    os.makedirs(OUT, exist_ok=True)
    for variant, suf in (('tojo', ''), ('isesaki', '_isesaki'), ('tj', '_tj')):
        for name, fn, ppm in (('led_type', led_type, 1400), ('led_dest', led_dest, 1400), ('led_side', led_side, 2000)):
            m = fn(variant)
            for on, tail in ((True, '.png'), (False, '_off.png')):
                im = m.render(on, ppm)
                im.save(os.path.join(OUT, f'{name}{suf}{tail}'), optimize=True)
    for num in ('51007', '52007', '51051', '52051', '50092', '52092'):
        _side_orange_panel(num, os.path.join(OUT, f'side_num_{num}.png'))
    _side_orange_panel('TOBU', os.path.join(OUT, 'side_tobu.png'), is_tobu=True)
    res = {}
    for n in NUMBERS:
        cont, size = T30.number_contours(n)
        res[n] = {'size': [round(size[0], 5), round(size[1], 5)], 'contours': cont}
    with open(os.path.join(OUT, 'numbers.json'), 'w') as f:
        json.dump(res, f, separators=(',', ':'), sort_keys=True)
    print(f'tobu50000 textures written to {OUT}')


if __name__ == '__main__':
    main()

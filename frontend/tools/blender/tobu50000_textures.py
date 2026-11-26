#!/usr/bin/env python3
"""Signage textures for the Tobu 50000 series Blender model (tools/blender/tobu50000.py).

Photo-matched against Tobu-Series50000 51007.jpg, TOBURAILWAY SERIES50050 51051F.JPG,
and Tobu Railway 50090 TJ-Liner.jpg (Noto Sans CJK JP, SIL OFL 1.1).
Variants:
  tojo    (default) 50000型 東上線: 急行 東上線 / TOJO LINE
  isesaki 50050型 伊勢崎線: 急行 伊勢崎線 / ISESAKI LINE
  tj      50090型 TJライナー: TJライナー 東上線 / TJ LINER
"""
import json
import os
import sys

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
    """Render CJK/katakana text without stretching prolonged-sound mark 'ー' into a square."""
    from PIL import Image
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
        # Real 50090 TJ Liner uses glowing bright cyan-blue 'TJライナー' on black background (Tobu Railway 50090 TJ-Liner.jpg)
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


def main():
    os.makedirs(OUT, exist_ok=True)
    for variant, suf in (('tojo', ''), ('isesaki', '_isesaki'), ('tj', '_tj')):
        for name, fn, ppm in (('led_type', led_type, 1400), ('led_dest', led_dest, 1400), ('led_side', led_side, 2000)):
            m = fn(variant)
            for on, tail in ((True, '.png'), (False, '_off.png')):
                im = m.render(on, ppm)
                im.save(os.path.join(OUT, f'{name}{suf}{tail}'), optimize=True)
    res = {}
    for n in NUMBERS:
        cont, size = T30.number_contours(n)
        res[n] = {'size': [round(size[0], 5), round(size[1], 5)], 'contours': cont}
    with open(os.path.join(OUT, 'numbers.json'), 'w') as f:
        json.dump(res, f, separators=(',', ':'), sort_keys=True)
    print(f'tobu50000 textures written to {OUT}')


if __name__ == '__main__':
    main()

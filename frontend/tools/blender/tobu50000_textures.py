#!/usr/bin/env python3
"""Signage textures for the Tobu 50000 series Blender model (tools/blender/tobu50000.py).

Host python3 + PIL only (deterministic). Follows tobu30000_textures.py using keikyu1000_textures.Matrix
and Noto Sans CJK JP (SIL OFL 1.1).
Variants:
  tojo    (default) 50000型 東上線: 急行 東上線 / TOJO LINE
  isesaki 50050型 伊勢崎線・半蔵門線直通: 急行 伊勢崎線 / ISESAKI LINE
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
BLUE = (32, 102, 225)
NUMBERS = ('51001', '52001', '50001', '51051', '52051', '50051', '51091', '52091', '50091')


def led_type(kind='tojo'):
    m = KT.Matrix(0.56, 0.17, 160, 48)
    if kind == 'tj':
        m.fill(BLUE)
        m.text_cjk('ＴＪ', 0.03, 0.018, 0.092, 0.095, 0.095, WHITE)
        m.text_cjk('ライナー', 0.225, 0.026, 0.066, 0.084, 0.072, WHITE)
        m.text_fit('TJ LINER', 0.15, 0.126, 0.26, 0.028, WHITE)
    else:
        m.fill(RED)
        cw, ch, pitch = 0.11, 0.10, 0.19
        m.text_cjk('急行', (0.56 - pitch - cw) / 2, 0.012, cw, ch, pitch, WHITE)
        m.text_fit('EXPRESS', 0.175, 0.128, 0.21, 0.028, WHITE)
    m.dots_from_layers()
    return m


def led_dest(kind='tojo'):
    m = KT.Matrix(0.76, 0.19, 216, 54)
    if kind == 'isesaki':
        cw, ch, pitch = 0.112, 0.106, 0.155
        m.text_cjk('伊勢崎線', (0.76 - 3 * pitch - cw) / 2, 0.014, cw, ch, pitch, WHITE)
        m.text_fit('ISESAKI LINE', 0.18, 0.140, 0.40, 0.028, WHITE)
    else:
        cw, ch, pitch = 0.118, 0.110, 0.20
        m.text_cjk('東上線', (0.76 - 2 * pitch - cw) / 2, 0.014, cw, ch, pitch, WHITE)
        m.text_fit('TOJO LINE', 0.26, 0.140, 0.24, 0.028, WHITE)
    m.dots_from_layers()
    return m


def led_side(kind='tojo'):
    m = KT.Matrix(0.96, 0.16, 384, 64)
    fw = round(0.30 / 0.96 * 384)
    if kind == 'tj':
        m.fill(BLUE, 0, 2, fw, 62)
        m.text_fit('TJ', 0.035, 0.018, 0.09, 0.092, WHITE)
        m.text_cjk('ライナー', 0.125, 0.030, 0.042, 0.072, 0.042, WHITE)
        m.text_fit('TJ LINER', 0.04, 0.122, 0.22, 0.025, WHITE)
        m.text_cjk('東上線', 0.42, 0.012, 0.104, 0.100, 0.175, WHITE)
        m.text_fit('TOJO LINE', 0.52, 0.122, 0.24, 0.026, WHITE)
    elif kind == 'isesaki':
        m.fill(RED, 0, 2, fw, 62)
        m.text_cjk('急行', 0.048, 0.014, 0.090, 0.096, 0.112, WHITE)
        m.text_fit('EXPRESS', 0.038, 0.122, 0.22, 0.025, WHITE)
        m.text_cjk('伊勢崎線', 0.36, 0.014, 0.096, 0.096, 0.145, WHITE)
        m.text_fit('ISESAKI LINE', 0.46, 0.122, 0.34, 0.026, WHITE)
    else:
        m.fill(RED, 0, 2, fw, 62)
        m.text_cjk('急行', 0.048, 0.014, 0.090, 0.096, 0.112, WHITE)
        m.text_fit('EXPRESS', 0.038, 0.122, 0.22, 0.025, WHITE)
        m.text_cjk('東上線', 0.42, 0.012, 0.104, 0.100, 0.175, WHITE)
        m.text_fit('TOJO LINE', 0.52, 0.122, 0.24, 0.026, WHITE)
    m.dots_from_layers()
    return m


def main():
    os.makedirs(OUT, exist_ok=True)
    for variant, suf in (('tojo', ''), ('isesaki', '_isesaki'), ('tj', '_tj')):
        for name, fn, ppm in (('led_type', led_type, 1400), ('led_dest', led_dest, 1400), ('led_side', led_side, 2000)):
            m = fn(variant)
            for on, tail in ((True, '.png'), (False, '_off.png')):
                im = m.render(on, ppm)
                p = os.path.join(OUT, f'{name}{suf}{tail}')
                im.save(p, optimize=True)
    res = {}
    for n in NUMBERS:
        cont, size = T30.number_contours(n)
        res[n] = {'size': [round(size[0], 5), round(size[1], 5)], 'contours': cont}
    with open(os.path.join(OUT, 'numbers.json'), 'w') as f:
        json.dump(res, f, separators=(',', ':'), sort_keys=True)
    print(f'tobu50000 textures written to {OUT}')


if __name__ == '__main__':
    main()

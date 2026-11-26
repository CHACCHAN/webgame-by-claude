#!/usr/bin/env python3
"""Signage textures for the Tobu 80000 series Blender model (tools/blender/tobu80000.py).

2025 Tobu Urban Park Line (Noda Line): 急行 アーバンパークライン / URBAN PARK LINE.
Deterministic PIL output using keikyu1000_textures.Matrix + Noto Sans CJK JP (SIL OFL 1.1).
"""
import json
import os
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import keikyu1000_textures as KT  # noqa: E402
import tobu30000_textures as T30  # noqa: E402

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'textures', 'tobu80000')
WHITE = (242, 248, 255)
RED = (232, 28, 32)
CYAN = (40, 195, 255)
GREEN = (110, 224, 96)
NUMBERS = ('81501', '82501', '85501')


def led_type():
    m = KT.Matrix(0.54, 0.16, 160, 48)
    m.fill(RED)
    cw, ch, pitch = 0.105, 0.098, 0.18
    m.text_cjk('急行', (0.54 - pitch - cw) / 2, 0.012, cw, ch, pitch, WHITE)
    m.text_fit('EXPRESS', 0.165, 0.122, 0.21, 0.026, WHITE)
    m.dots_from_layers()
    return m


def led_dest():
    m = KT.Matrix(0.76, 0.18, 224, 54)
    cw, ch, pitch = 0.115, 0.106, 0.195
    m.text_cjk('野田線', (0.76 - 2 * pitch - cw) / 2, 0.012, cw, ch, pitch, WHITE)
    m.text_fit('URBAN PARK LINE', 0.12, 0.132, 0.52, 0.028, CYAN)
    m.dots_from_layers()
    return m


def led_side():
    m = KT.Matrix(0.96, 0.16, 384, 64)
    fw = round(0.28 / 0.96 * 384)
    m.fill(RED, 0, 2, fw, 62)
    m.text_cjk('急行', 0.042, 0.014, 0.088, 0.094, 0.108, WHITE)
    m.text_fit('EXPRESS', 0.032, 0.122, 0.21, 0.025, WHITE)
    m.text_cjk('野田線', 0.42, 0.012, 0.102, 0.096, 0.165, WHITE)
    m.text_fit('URBAN PARK LINE', 0.36, 0.122, 0.50, 0.026, CYAN)
    m.dots_from_layers()
    return m


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, fn, ppm in (('led_type', led_type, 1400), ('led_dest', led_dest, 1400), ('led_side', led_side, 2000)):
        m = fn()
        for on, tail in ((True, '.png'), (False, '_off.png')):
            im = m.render(on, ppm)
            im.save(os.path.join(OUT, f'{name}{tail}'), optimize=True)
    res = {}
    for n in NUMBERS:
        cont, size = T30.number_contours(n)
        res[n] = {'size': [round(size[0], 5), round(size[1], 5)], 'contours': cont}
    with open(os.path.join(OUT, 'numbers.json'), 'w') as f:
        json.dump(res, f, separators=(',', ':'), sort_keys=True)
    print(f'tobu80000 textures written to {OUT}')


if __name__ == '__main__':
    main()

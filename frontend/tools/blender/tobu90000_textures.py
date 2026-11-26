#!/usr/bin/env python3
"""Signage textures for the Tobu 90000 series Blender model (tools/blender/tobu90000.py).

2026 Tobu Tojo Line "Watashibune" (Takasebune riverboat) commuter train: 急行 池袋 / 東上線.
Matches 91003.jpg right-windscreen unified full-colour LED ('急行 EXPRESS' red box + '池袋 IKEBUKURO' / '東上線 TOJO LINE').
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

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'textures', 'tobu90000')
WHITE = (244, 248, 255)
RED = (228, 28, 34)
SKY = (120, 205, 255)
NUMBERS = ('91003', '92003', '90003')


def led_front():
    """Unified right-windscreen full-colour LED matching 91003.jpg ('急行 EXPRESS' red badge + '池 袋 IKEBUKURO')."""
    m = KT.Matrix(0.96, 0.24, 300, 76)
    fw = round(0.36 / 0.96 * 300)
    m.fill(RED, 2, 4, fw, 72)
    m.text_cjk('急行', 0.040, 0.022, 0.122, 0.132, 0.152, WHITE)
    m.text_fit('EXPRESS', 0.042, 0.175, 0.27, 0.036, WHITE)
    m.text_cjk('東上線', 0.415, 0.022, 0.130, 0.134, 0.175, WHITE)
    m.text_fit('TOJO LINE', 0.495, 0.175, 0.36, 0.036, SKY)
    m.dots_from_layers()
    return m


def led_side():
    m = KT.Matrix(0.96, 0.16, 384, 64)
    fw = round(0.28 / 0.96 * 384)
    m.fill(RED, 0, 2, fw, 62)
    m.text_cjk('急行', 0.042, 0.014, 0.088, 0.094, 0.108, WHITE)
    m.text_fit('EXPRESS', 0.032, 0.122, 0.21, 0.025, WHITE)
    m.text_cjk('東上線', 0.42, 0.012, 0.102, 0.096, 0.175, WHITE)
    m.text_fit('TOJO LINE', 0.50, 0.122, 0.28, 0.026, SKY)
    m.dots_from_layers()
    return m


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, fn, ppm in (('led_front', led_front, 1400), ('led_side', led_side, 2000)):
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
    print(f'tobu90000 textures written to {OUT}')


if __name__ == '__main__':
    main()

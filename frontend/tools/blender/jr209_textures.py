#!/usr/bin/env python3
"""Signage textures for the JR East 209 series Blender model (tools/blender/jr209.py).

Matched to real Wikimedia Commons photographs of 209-2100 (Boso) and 209-2200 (Nambu):
  boso  (default) 2100番台 房総色: orange LED 2145M + 内房・外房線 / BOSO LINE
  nambu           2200番台 南武線: orange LED 35F   + 南武線 / NAMBU LINE
Deterministic PIL output using keikyu1000_textures.Matrix + Noto Sans CJK JP (SIL OFL 1.1).
"""
import os
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import keikyu1000_textures as KT  # noqa: E402

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'textures', 'jr209')
ORANGE = (255, 118, 22)
GREEN = (128, 232, 68)
YELLOW = (255, 214, 0)
WHITE = (242, 246, 252)

VARIANTS = {
    'boso': dict(run='2145M', run_col=ORANGE, line='内房・外房線', line_en='BOSO LINE', main_col=ORANGE, en_col=GREEN, side_col=ORANGE, suf=''),
    'nambu': dict(run='35F', run_col=ORANGE, line='南武線', line_en='NAMBU LINE', main_col=ORANGE, en_col=GREEN, side_col=YELLOW, suf='_nambu'),
}


def led_run(v):
    m = KT.Matrix(0.36, 0.16, 60, 24)
    run = v['run']
    pitch = min(0.072, 0.30 / max(1, len(run)))
    cw = pitch * 0.82
    total = (len(run) - 1) * pitch + cw
    m.text_latin(run, (0.36 - total) / 2, 0.138, 0.112, cw, pitch, v['run_col'])
    m.dots_from_layers()
    return m


def led_dest(v):
    W, H = 0.86, 0.22
    m = KT.Matrix(W, H, 192, 48)
    text = v['line']
    n = len(text)
    pitch = min(0.155, (W - 0.08) / max(1, n))
    cw = min(0.128, pitch * 0.88)
    total = (n - 1) * pitch + cw
    m.text_cjk(text, (W - total) / 2, 0.016, cw, 0.125, pitch, v['main_col'])
    m.text_fit(v['line_en'], 0.12, 0.162, W - 0.24, 0.036, v['en_col'], track=0.05)
    m.dots_from_layers()
    return m


def led_side(v):
    W, H = 0.64, 0.14
    m = KT.Matrix(W, H, 180, 40)
    text = v['line']
    n = len(text)
    pitch = min(0.112, (W - 0.06) / max(1, n))
    cw = min(0.092, pitch * 0.88)
    total = (n - 1) * pitch + cw
    m.text_cjk(text, (W - total) / 2, 0.008, cw, 0.082, pitch, v['side_col'])
    m.text_fit(v['line_en'], 0.10, 0.102, W - 0.20, 0.025, WHITE, track=0.04)
    m.dots_from_layers()
    return m


def main():
    os.makedirs(OUT, exist_ok=True)
    for key, v in VARIANTS.items():
        suf = v['suf']
        for name, fn, ppm in (('led_type', led_run, 1400), ('led_dest', led_dest, 1400), ('led_side', led_side, 2000)):
            m = fn(v)
            for on, tail in ((True, '.png'), (False, '_off.png')):
                im = m.render(on, ppm)
                im.save(os.path.join(OUT, f'{name}{suf}{tail}'), optimize=True)
    print(f'jr209 textures written to {OUT}')


if __name__ == '__main__':
    main()

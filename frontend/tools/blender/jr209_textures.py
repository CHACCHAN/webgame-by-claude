#!/usr/bin/env python3
"""Signage textures for the JR East 209 series Blender model (tools/blender/jr209.py).

Variants (jr209.py --variant):
  keihin (default) 0番台 京浜東北線: 1024A / 京浜東北線 / Keihin-Tohoku Line (sky blue)
  sobu             500番台 中央・総武緩行線: 1125C / 総武線各駅停車 / Chuo-Sobu Line (canary yellow)
  boso             2100番台 房総色: 2145M / 内房・外房線 / Boso Line (yellow + blue)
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

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'textures', 'jr209')
ORANGE = (255, 110, 18)
GREEN = (115, 224, 52)
SKY = (40, 200, 255)
YELLOW = (255, 214, 0)
WHITE = (242, 246, 255)

VARIANTS = {
    'keihin': dict(run='1024A', line='京浜東北線', line_en='Keihin-Tohoku', col=SKY, suf=''),
    'sobu': dict(run='1125C', line='総武線各駅停車', line_en='Chuo-Sobu Line', col=YELLOW, suf='_sobu'),
    'boso': dict(run='2145M', line='内房・外房', line_en='Boso Line', col=ORANGE, suf='_boso'),
}
NUMBERS = ('209-1', '209-2', '208-1', '209-501', '208-501', '209-2101', '208-2101')


def led_run(v):
    m = KT.Matrix(0.42, 0.17, 64, 24)
    run = v['run']
    pitch, cw = 0.072, 0.060
    total = (len(run) - 1) * pitch + cw
    m.text_latin(run, (0.42 - total) / 2, 0.145, 0.120, cw, pitch, ORANGE)
    m.dots_from_layers()
    return m


def led_dest(v):
    W, H = 0.78, 0.19
    m = KT.Matrix(W, H, 144, 36)
    text = v['line']
    n = len(text)
    pitch = min(0.132, (W - 0.06) / max(1, n))
    cw = min(0.112, pitch * 0.90)
    total = (n - 1) * pitch + cw
    m.text_cjk(text, (W - total) / 2, 0.012, cw, 0.110, pitch, ORANGE)
    m.text_fit(v['line_en'], 0.12, 0.138, W - 0.24, 0.034, GREEN, track=0.04)
    m.dots_from_layers()
    return m


def led_side(v):
    W, H = 0.62, 0.14
    m = KT.Matrix(W, H, 160, 36)
    text = v['line']
    n = len(text)
    pitch = min(0.100, (W - 0.06) / max(1, n))
    cw = min(0.082, pitch * 0.90)
    total = (n - 1) * pitch + cw
    m.text_cjk(text, (W - total) / 2, 0.008, cw, 0.082, pitch, v['col'])
    m.text_fit(v['line_en'], 0.10, 0.100, W - 0.20, 0.026, WHITE, track=0.04)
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
    res = {}
    for n in NUMBERS:
        cont, size = T30.number_contours(n)
        res[n] = {'size': [round(size[0], 5), round(size[1], 5)], 'contours': cont}
    with open(os.path.join(OUT, 'numbers.json'), 'w') as f:
        json.dump(res, f, separators=(',', ':'), sort_keys=True)
    print(f'jr209 textures written to {OUT}')


if __name__ == '__main__':
    main()

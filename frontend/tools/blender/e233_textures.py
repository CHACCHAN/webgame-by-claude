#!/usr/bin/env python3
"""Signage & front-emblem textures for the JR East E233 series Blender model (tools/blender/e233.py).

Photo-matched against Wikimedia Commons photographs of:
  chuo   (default) 0番台    中央線快速:   orange-vermilion, 快速 中央線 / CHUO LINE, run 822T
  keihin           1000番台 京浜東北線:   sky blue, 各駅停車 京浜東北線 / KEIHIN-TOHOKU LINE, run 600B
  keiyo            5000番台 京葉線:       wine red, 快速 京葉線 / KEIYO LINE, run 1135Y
  saikyo           7000番台 埼京線:       emerald green, 各駅停車 埼京線 / SAIKYO LINE, run 1645K
Deterministic PIL output using keikyu1000_textures.Matrix + Noto Sans CJK JP (SIL OFL 1.1).
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFont

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import keikyu1000_textures as KT  # noqa: E402

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'textures', 'e233')
WHITE = (244, 248, 255)
RED = (232, 34, 38)
ORANGE = (255, 118, 24)
SKY = (42, 198, 255)
GREEN = (44, 208, 92)
BLUE = (36, 128, 240)

VARIANTS = {
    'chuo':   dict(run='822T',  type_jp='快速',     type_en='RAPID',   type_bg=RED,   line='中央線',     line_en='CHUO LINE',           en_col=ORANGE, suf=''),
    'keihin': dict(run='600B',  type_jp='各駅停車', type_en='LOCAL',   type_bg=SKY,   line='京浜東北線', line_en='KEIHIN-TOHOKU LINE',  en_col=SKY,    suf='_keihin'),
    'keiyo':  dict(run='1135Y', type_jp='快速',     type_en='RAPID',   type_bg=RED,   line='京葉線',     line_en='KEIYO LINE',          en_col=RED,    suf='_keiyo'),
    'saikyo': dict(run='1645K', type_jp='各駅停車', type_en='LOCAL',   type_bg=GREEN, line='埼京線',     line_en='SAIKYO LINE',         en_col=GREEN,  suf='_saikyo'),
}


def led_run(v):
    m = KT.Matrix(0.36, 0.14, 72, 28)
    run = v['run']
    pitch = min(0.068, 0.30 / max(1, len(run)))
    cw = pitch * 0.80
    total = (len(run) - 1) * pitch + cw
    m.text_latin(run, (0.36 - total) / 2, 0.118, 0.096, cw, pitch, WHITE)
    m.dots_from_layers()
    return m


def led_front(v):
    """Unified E233 full-colour front LED (left train-type badge + right line name, matching E233-0/1000/5000/7000 photos!)."""
    W, H = 1.16, 0.20
    m = KT.Matrix(W, H, 320, 56)
    fw = round(0.36 / W * 320)
    m.fill(v['type_bg'], 2, 2, fw, 54)
    tjp = v['type_jp']
    if len(tjp) == 2:
        m.text_cjk(tjp, 0.050, 0.016, 0.104, 0.108, 0.140, WHITE)
    else:
        m.text_cjk(tjp, 0.022, 0.022, 0.072, 0.098, 0.080, WHITE)
    m.text_fit(v['type_en'], 0.065, 0.140, 0.23, 0.032, WHITE)
    line = v['line']
    n = len(line)
    pitch = min(0.158, 0.72 / max(1, n))
    cw = min(0.128, pitch * 0.86)
    total = (n - 1) * pitch + cw
    x0 = 0.38 + (0.76 - total) / 2
    m.text_cjk(line, x0, 0.016, cw, 0.114, pitch, WHITE)
    m.text_fit(v['line_en'], 0.42, 0.144, 0.68, 0.030, v['en_col'], track=0.04)
    m.dots_from_layers()
    return m


def led_side(v):
    W, H = 0.76, 0.15
    m = KT.Matrix(W, H, 288, 56)
    fw = round(0.24 / W * 288)
    m.fill(v['type_bg'], 0, 2, fw, 54)
    tjp = v['type_jp']
    if len(tjp) == 2:
        m.text_cjk(tjp, 0.030, 0.014, 0.080, 0.082, 0.098, WHITE)
    else:
        m.text_cjk(tjp, 0.012, 0.020, 0.050, 0.072, 0.054, WHITE)
    m.text_fit(v['type_en'], 0.035, 0.110, 0.17, 0.024, WHITE)
    line = v['line']
    n = len(line)
    pitch = min(0.105, 0.46 / max(1, n))
    cw = min(0.086, pitch * 0.86)
    total = (n - 1) * pitch + cw
    x0 = 0.26 + (0.48 - total) / 2
    m.text_cjk(line, x0, 0.012, cw, 0.084, pitch, WHITE)
    m.text_fit(v['line_en'], 0.28, 0.108, 0.44, 0.024, WHITE, track=0.03)
    m.dots_from_layers()
    return m


def front_company_text(path):
    """Crisp transparent-RGBA 'EAST JAPAN RAILWAY COMPANY' lettering for the E233 black lower windscreen strip."""
    w, h = 1024, 96
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    dr = ImageDraw.Draw(im)
    font = None
    for cand in (
        '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',
        '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
        '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
    ):
        if os.path.exists(cand):
            font = ImageFont.truetype(cand, 46)
            break
    if font is None:
        font = ImageFont.load_default()
    dr.text((16, 22), 'EAST JAPAN RAILWAY COMPANY', fill=(238, 242, 248, 255), font=font)
    im.save(path, optimize=True)


def main():
    os.makedirs(OUT, exist_ok=True)
    for key, v in VARIANTS.items():
        suf = v['suf']
        for name, fn, ppm in (('led_run', led_run, 1400), ('led_front', led_front, 1400), ('led_side', led_side, 2000)):
            m = fn(v)
            for on, tail in ((True, '.png'), (False, '_off.png')):
                im = m.render(on, ppm)
                im.save(os.path.join(OUT, f'{name}{suf}{tail}'), optimize=True)
    front_company_text(os.path.join(OUT, 'front_company.png'))
    print(f'e233 textures written to {OUT}')


if __name__ == '__main__':
    main()

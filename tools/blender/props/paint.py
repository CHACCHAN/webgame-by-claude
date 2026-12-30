#!/usr/bin/env python3
"""
Painted textures for the roadside props (host python3 + PIL; run by prop_kit.paint, or by hand):
    python3 -I paint.py <outdir> bus torii
Everything is drawn from numbers here (no photo pixels). Fonts: Noto Sans CJK JP (SIL OFL 1.1) only.
No brands, logos or real names. The drinks machines have a painter of their own: paint_vending.py.

busstop.png  1024 x 1024: round stop sign (0..512 x 0..512), timetable board (512..1024 x 0..640)
pole_tag.png the street light's number plate
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFont

FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
FONT_M = '/usr/share/fonts/opentype/noto/NotoSansCJK-Medium.ttc'


def font(size, medium=False):
    return ImageFont.truetype(FONT_M if medium else FONT, size, index=0)


def centered(d, xy, text, f, fill, anchor='mm'):
    d.text(xy, text, font=f, fill=fill, anchor=anchor)


# ------------------------------------------------------------------------------------------------ bus stop
def bus(out):
    path = os.path.join(out, 'busstop.png')
    img = Image.new('RGB', (1024, 1024), (240, 240, 236))
    d = ImageDraw.Draw(img)
    # --- round sign 512 px = 0.5 m
    d.rectangle([0, 0, 511, 511], fill=(240, 240, 236))
    d.ellipse([4, 4, 507, 507], fill=(31, 78, 153))
    d.ellipse([26, 26, 485, 485], fill=(250, 250, 248))
    # bus pictogram
    bx, by = 256, 118
    d.rounded_rectangle([bx - 56, by - 28, bx + 56, by + 28], 10, fill=(31, 78, 153))
    for k in range(4):
        d.rectangle([bx - 46 + k * 25, by - 18, bx - 28 + k * 25, by - 2], fill=(250, 250, 248))
    d.ellipse([bx - 40, by + 18, bx - 20, by + 38], fill=(31, 78, 153), outline=(250, 250, 248), width=3)
    d.ellipse([bx + 20, by + 18, bx + 40, by + 38], fill=(31, 78, 153), outline=(250, 250, 248), width=3)
    centered(d, (256, 262), '朧峠入口', font(76), (24, 30, 40))
    centered(d, (256, 338), 'おぼろとうげいりぐち', font(30, True), (60, 66, 76))
    d.rounded_rectangle([156, 376, 356, 434], 29, fill=(31, 78, 153))
    centered(d, (256, 405), 'のりば 1', font(34), (255, 255, 255))
    # --- timetable board 512 x 640 at (512, 0)
    ox = 512
    d.rectangle([ox, 0, ox + 511, 639], fill=(248, 248, 244))
    d.rectangle([ox + 8, 8, ox + 503, 631], outline=(40, 70, 130), width=5)
    d.rectangle([ox + 8, 8, ox + 503, 84], fill=(31, 78, 153))
    centered(d, (ox + 150, 46), '朧峠入口', font(44), (255, 255, 255))
    centered(d, (ox + 380, 46), '時刻表', font(36), (255, 245, 200))
    d.rectangle([ox + 20, 96, ox + 490, 132], fill=(220, 228, 240))
    for x, t in ((ox + 60, '時'), (ox + 215, '平日'), (ox + 395, '土日祝')):
        centered(d, (x, 114), t, font(22), (30, 40, 70))
    mins = {6: ('20 50', '40'), 7: ('15 45', '30'), 8: ('10 40', '20 50'), 9: ('30', '35'), 10: ('05 50', '—'), 11: ('40', '25'),
            12: ('20', '—'), 13: ('05 45', '10'), 14: ('30', '—'), 15: ('15 55', '40'), 16: ('35', '—'), 17: ('10 40', '25'),
            18: ('05 50', '—'), 19: ('30', '30'), 20: ('15', '—')}
    for i, (h, (wk, we)) in enumerate(mins.items()):
        y = 148 + i * 31
        if i % 2:
            d.rectangle([ox + 20, y - 14, ox + 490, y + 16], fill=(240, 243, 248))
        centered(d, (ox + 60, y), str(h), font(22), (30, 30, 36))
        centered(d, (ox + 215, y), wk, font(20, True), (30, 30, 36))
        centered(d, (ox + 395, y), we, font(20, True), (170, 40, 40) if we != '—' else (120, 120, 120))
    centered(d, (ox + 256, 616), '運行状況は窓口へ', font(15, True), (90, 96, 110))
    # --- an enamel sign of the local taxi (0.45 x 0.60 m) at (0, 512) .. (384, 1024)
    d.rectangle([0, 512, 383, 1023], fill=(22, 44, 96))
    d.rectangle([10, 522, 373, 1013], outline=(240, 240, 232), width=5)
    for i, ch in enumerate('朧タクシー'):
        centered(d, (120, 580 + i * 84), ch, font(78), (245, 245, 238))
    for i, ch in enumerate('お電話一本'):
        centered(d, (262, 590 + i * 56), ch, font(44), (250, 208, 60))
    d.rectangle([222, 880, 362, 884], fill=(240, 240, 232))
    centered(d, (192, 962), '☎ 27-0127', font(54), (245, 245, 238))
    # --- the town's bear warning (0.64 x 0.48 m) at (512, 640) .. (1024, 1024)
    d.rectangle([512, 640, 1023, 1023], fill=(250, 214, 40))
    d.rectangle([522, 650, 1013, 1013], outline=(20, 20, 20), width=8)
    centered(d, (768, 730), 'クマ出没注意', font(74), (200, 24, 24))
    centered(d, (768, 836), 'この付近で目撃されています', font(31), (20, 20, 20))
    centered(d, (768, 892), '早朝・夕方はとくに注意', font(31), (20, 20, 20))
    centered(d, (768, 968), '朧町役場 農林課', font(28, True), (40, 40, 40))
    img.save(path)


# ------------------------------------------------------------------------------------------------ street light
def pole(out):
    path = os.path.join(out, 'pole_tag.png')
    """the number plate strapped to a lighting pole (85 x 170 mm → 128 x 256 px): what it is, its road, its number"""
    img = Image.new('RGB', (128, 256), (238, 238, 232))
    d = ImageDraw.Draw(img)
    d.rectangle([3, 3, 124, 252], outline=(40, 44, 50), width=2)
    d.rectangle([5, 5, 122, 60], fill=(28, 70, 140))
    centered(d, (64, 20), '道路', font(24), (255, 255, 255))
    centered(d, (64, 44), '照明灯', font(20), (255, 255, 255))
    centered(d, (64, 84), '県道', font(24), (24, 28, 34))
    d.line([(14, 106), (114, 106)], fill=(40, 44, 50), width=2)
    centered(d, (64, 140), '27', font(52), (24, 28, 34))
    d.line([(14, 176), (114, 176)], fill=(40, 44, 50), width=2)
    centered(d, (64, 198), '管理番号', font(17, True), (60, 64, 72))
    centered(d, (64, 226), 'No. 0127', font(20), (24, 28, 34))
    img.save(path)


# ------------------------------------------------------------------------------------------------ curve mirror
def mirror(out):
    """mirror_tag.png: the road office's sticker on the pole (70 x 105 mm); mirror_chui.png: the 注意 plate (400 x 150 mm)"""
    img = Image.new('RGB', (128, 192), (240, 240, 234))
    d = ImageDraw.Draw(img)
    d.rectangle([2, 2, 125, 189], outline=(40, 44, 50), width=2)
    d.rectangle([4, 4, 123, 50], fill=(210, 90, 20))
    centered(d, (64, 26), '道路反射鏡', font(21), (255, 255, 255))
    centered(d, (64, 78), '県道', font(24), (24, 28, 34))
    centered(d, (64, 116), 'M-12', font(34), (24, 28, 34))
    d.line([(14, 142), (114, 142)], fill=(40, 44, 50), width=2)
    centered(d, (64, 164), '破損時は連絡を', font(14, True), (60, 64, 72))
    img.save(os.path.join(out, 'mirror_tag.png'))
    img = Image.new('RGB', (512, 192), (250, 208, 30))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([6, 6, 505, 185], 14, outline=(20, 20, 20), width=7)
    centered(d, (256, 92), '注　意', font(120), (20, 20, 20))
    img.save(os.path.join(out, 'mirror_chui.png'))


# ------------------------------------------------------------------------------------------------ torii
FONT_SERIF = '/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc'


def torii(out):
    """torii_plaque.png: the shrine's name board (扁額, 440 x 660 mm): gilt characters cut into black lacquer, a gilt border"""
    w, h = 320, 480
    img = Image.new('RGB', (w, h), (22, 18, 15))
    d = ImageDraw.Draw(img)
    gold = (196, 150, 58)
    d.rectangle([10, 10, w - 11, h - 11], outline=gold, width=5)
    d.rectangle([20, 20, w - 21, h - 21], outline=(120, 90, 34), width=2)
    f = ImageFont.truetype(FONT_SERIF, 132, index=0)
    for k, ch in enumerate('朧神社'):
        centered(d, (w // 2, 96 + k * 144), ch, f, gold)
    img.save(os.path.join(out, 'torii_plaque.png'))


PAINTERS = {'bus': bus, 'pole': pole, 'mirror': mirror, 'torii': torii}

if __name__ == '__main__':
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    for n in sys.argv[2:]:
        PAINTERS[n](out)

"""Inspect the game.cjs samples in sequence and at the original pixel scale."""
from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

out = Path(sys.argv[1])
page = Image.new('RGB', (1980, 2450), '#101820')
draw = ImageDraw.Draw(page)
font = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'


def label(x, y, text, pt=24):
    draw.text((x, y), text, fill='#eef5f9', font=ImageFont.truetype(font, pt), anchor='lt')


label(24, 20, '霧降湖   /   屋根と車間', 38)
label(24, 77, 'WebGPU   /   Ultra   /   1920 × 1080     朝の走行と急曲線での配置を確認')
for k, (name, title, box) in enumerate([
    ('e235', 'E235 系', (788, 498, 1136, 594)),
    ('keikyu1000', '京急 新1000形', (805, 786, 1153, 882)),
]):
    x = 24 + 972*k
    label(x, 128, title + '   /   標準の追走視点', 26)

    def source(view):
        with Image.open(out / f'{name}-{view}.png') as frame:
            assert frame.size == (1920, 1080)
            return frame.convert('RGB')

    page.paste(source('road').resize((960, 540), Image.Resampling.LANCZOS), (x, 171))
    label(x, 735, '先頭台車の後方 15 m・高さ 7.5 m   /   中央部を等倍表示')
    page.paste(source(0).crop((480, 300, 1440, 1080)), (x, 778))
    label(x, 1580, '走行中の同じ範囲を等倍で比較   /   4 フレームおき・左から右へ')
    strips = []
    for i in range(10):
        strip = source(i).crop(box)
        strips.append(np.asarray(strip.convert('L'), dtype=float))
        y = 1620 + 58*(i//2)
        label(x + 472*(i%2), y+9, f'{i+1:02d}', 20)
        page.paste(strip.crop((0, 22, 348, 74)), (x+51+472*(i%2), y))
    # Same camera in the car frame. Changing daylight and road reflections
    # contribute to this difference as well as any sampling artefacts.
    d = np.abs(np.diff(strips, axis=0))
    print(name, 'adjacent absolute luma changes (8-bit)', 'p50 p95 p99', np.percentile(d, [50, 95, 99]))
    label(x, 1922, '急曲線で再配置   /   車間の外側が開き、内側が重なる')
    page.paste(source('curve').crop((400, 90, 1600, 690)).resize((960, 480), Image.Resampling.LANCZOS), (x, 1961))
page.save(out.parent / 'road.jpg', quality=95, subsampling=0)

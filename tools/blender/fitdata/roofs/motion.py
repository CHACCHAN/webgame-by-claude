"""Compare successive 1920x1080 PNGs from game.cjs.

The fixed train-relative camera advances four 1/60 s updates between samples.
The measurements include illumination, moving shadows and specular reflection
as well as any sampling artefacts. These are not frame-time measurements.
"""
from argparse import ArgumentParser
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from captures import backend

# Coordinates in the output frame. Keep away from the silhouette. The normal
# chase camera and the separate acute curve pose are not consecutive samples.
REGIONS = {
    'tobu30000': {'ribs': (840, 542, 1080, 575), 'fan': (911, 613, 1009, 640), 'bank': (831, 613, 865, 659)},
    'tobu50000': {'fan': (911, 593, 1009, 624), 'bank': (812, 599, 853, 644)},
    'tobu80000': {'fan': (911, 556, 1009, 583), 'bank': (832, 573, 868, 614)},
    'tobu90000': {'fan': (870, 935, 1050, 1014), 'bank': (708, 926, 760, 990)},
    'e231': {'ribs': (830, 489, 1090, 555), 'cover': (890, 800, 1030, 852), 'bank': (751, 773, 816, 887)},
    'e233': {'ribs': (830, 495, 1090, 556), 'cover': (890, 838, 1030, 879), 'bank': (741, 817, 813, 908)},
    'e233-keiyo': {'ribs': (830, 495, 1090, 556), 'cover': (890, 838, 1030, 879), 'bank': (741, 817, 813, 908)},
    'jr209': {'ribs': (830, 490, 1090, 554), 'cover': (892, 811, 1028, 858), 'bank': (753, 807, 810, 884)},
}
RESAMPLE = Image.Resampling.LANCZOS
ACCENT, MUTED = '#72ddd1', '#b0c3d1'
FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-'


def compare(root, name):
    def source(view):
        with Image.open(root/f'{name}-{view}.png') as frame:
            assert frame.size == (1920, 1080), (name, view)
            return frame.convert('RGB')

    def label(x, y, text, pt=22, col=MUTED):
        font = ImageFont.truetype(FONT+('Bold' if pt > 30 else 'Medium')+'.ttc', pt)
        assert font.getlength(text)+x <= page.width
        draw.text((x, y), text, fill=col, font=font, anchor='lt')

    page = Image.new('RGB', (1968, 2048), '#101820')
    draw = ImageDraw.Draw(page)
    title = name.replace('tobu', '東武 ').replace('jr209', '209').replace('e2', 'E2')
    title = 'E233 系　京葉線' if name == 'e233-keiyo' else title+' 系'
    renderer = backend([root/(name+'.json')])
    label(36, 26, title+'　/　霧降湖　夜明け　'+renderer, 40, '#ffffff')
    label(1010, 41, '1920 × 1080   /   初速 18 m/s   /   ゲーム時間を 4 フレームずつ進めて撮影', 22)
    page.paste(source('road').resize((940, 529), RESAMPLE), (36, 103))
    page.paste(source('curve').crop((250, 40, 1670, 840)).resize((940, 529), RESAMPLE), (992, 103))
    label(36, 650, '標準の追走視点')
    label(992, 650, '別の急曲線に置き直したときの車間')
    label(36, 723, '先頭台車の後方 15 m・高さ 7.5 m　/　中央を等倍で表示', 25, ACCENT)
    label(992, 723, '通風部の等倍表示　/　左から右へ約 0.067 秒ずつ進む', 25, ACCENT)
    first = source(0)
    page.paste(first.crop((490, 300, 1430, 1080)), (36, 775))
    regions = REGIONS[name]
    crops = {k: [] for k in regions}
    # Frame the vents. Including the distant roof ribs in the centre
    # calculation put all ten crops on a blank lid on the JR sets.
    vents = [q for k, q in regions.items() if k != 'ribs']
    x0 = min(744, min(q[0] for q in vents)-10)
    y0 = min(q[1] for q in vents)
    y1 = max(q[3] for q in vents)
    y0 = min(932, (y0+y1-148)//2)
    assert all(x0 <= a < c <= x0+432 and y0 <= b < d <= y0+148 for a,b,c,d in vents)
    for i in range(10):
        frame = source(i)
        for key, region in regions.items():
            crops[key].append(np.asarray(frame.crop(region).convert('L'), dtype=np.float32))
        x, y = 992+474*(i%2), 775+158*(i//2)
        label(x, y+9, f'{i+1:02d}', 19)
        page.paste(frame.crop((x0, y0, x0+432, y0+148)), (x+34, y))
    label(36, 1616, '隣り合う 9 組の明るさの差　/　0〜255 の絶対差', 30, ACCENT)
    label(36, 1695, '部位')
    label(376, 1695, '左上と右下の座標')
    label(920, 1695, '中央値')
    label(1120, 1695, '95 % 点')
    label(1320, 1695, '99 % 点')
    label(1550, 1695, '5 × 5 px 平均の 95 % 点')
    for i, (key, data) in enumerate(crops.items()):
        diff = np.diff(data, axis=0)
        local = np.lib.stride_tricks.sliding_window_view(diff, (5, 5), axis=(1, 2)).mean(axis=(-1,-2))
        fields = [*np.percentile(np.abs(diff), [50, 95, 99]), np.percentile(np.abs(local), 95)]
        print(name, key, regions[key], 'p50 p95 p99 avg5-p95', *(f'{v:.2f}' for v in fields))
        y = 1744+55*i
        label(36, y, {'ribs': '縦リブ', 'bank': '肩の通風孔', 'fan': '保護網', 'cover': '上面の通風孔'}[key], 24, '#ffffff')
        label(376, y, str(regions[key]), 23)
        for x, v in zip((920, 1120, 1320, 1550), fields):
            label(x, y, f'{v:.2f}', 24, '#ffffff')
    label(36, 1964, '走行中に変わる反射・影・粒状感を含みます。実時間の描画負荷や、ちらつきだけを表す値ではありません。', 24)
    page.save(root.parent/(name+'-motion.jpg'), quality=96, subsampling=0)


if __name__ == '__main__':
    p = ArgumentParser(description=__doc__)
    p.add_argument('root', type=Path)
    p.add_argument('names', choices=REGIONS, nargs='+')
    args = p.parse_args()
    for train in args.names:
        compare(args.root, train)

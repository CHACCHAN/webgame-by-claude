"""Compare Blender renders (before/, after/) or the game (game-base/, game-final/).
Run in models with the parent directory. Neither sheet contains reference photos.
"""
from argparse import ArgumentParser
from pathlib import Path
import sys

from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'roofs'))
from captures import backend, still_backend

INFO = {
    '30000': ('31612', '縦リブ、3 台の冷房装置、十字を残した通風部と点検蓋'),
    '50000': ('51007', '2 基のファン、端板の孔と肩のルーバー。換気箱は 50050 型のみ'),
    '80000': ('81501', '青い肩、側板と上面の通風孔、アンテナの配置'),
    '90000': ('91003', '車端側の開口、肩の 4 区画の通風孔、両脇の白い機器'),
}


paper, muted, accent = '#f4f6f7', '#b0c3d1', '#72ddd1'


def labels(sheet):
    draw = ImageDraw.Draw(sheet)

    def label(x, y, msg, size, color=paper, bold=False):
        weight = 'Bold' if bold else 'Medium'
        font = ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-'+weight+'.ttc', size)
        assert x+font.getlength(msg) <= sheet.width
        draw.text((x, y), msg, fill=color, font=font, anchor='lt')

    return label


def overview(root, path):
    sheet = Image.new('RGB', (2280, 2204), '#101820')
    label = labels(sheet)
    label(48, 37, '東武 4 系列　屋根と冷房装置', 48, bold=True)
    label(1730, 53, '朧峠　 /　車両制作　　Blender 5.2.3', 27, muted)
    for i, (series, (car, text)) in enumerate(INFO.items()):
        y = 130+i*496
        label(48, y, series+' 系　 /　'+car, 32, bold=True)
        label(1005, y+4, 'v3.9.0', 28, muted, True)
        label(1152, y, '改修案', 30, accent, True)
        label(1280, y+4, text, 26, muted)
        for j, state in enumerate(('before', 'after')):
            x = 48+j*1104
            with Image.open(root/state/series/'chase.png') as image:
                assert image.size == (1920, 1080)
                chase = image.crop((645, 272, 1275, 1080))
                sheet.paste(chase.resize((324, 416), Image.Resampling.LANCZOS), (x, y+52))
            with Image.open(root/state/series/'detail.png') as image:
                assert image.size == (1280, 720)
                sheet.paste(image.resize((740, 416), Image.Resampling.LANCZOS), (x+340, y+52))
    label(48, 2140, '両列とも先頭台車の後方 15 m・高さ 7.5 m の追走視点と、斜め上からの近接。表示範囲と光源は新旧共通です。', 26, muted)
    sheet.save(path, quality=93, subsampling=0)


def game_overview(root, path):
    sheet = Image.new('RGB', (2240, 2270), '#101820')
    label = labels(sheet)
    label(36, 31, '東武 4 系列　 /　ゲーム画面の比較', 46, bold=True)
    views = [
        ('30000', '東上線　/　3 台の冷房装置と縦リブ'),
        ('50000-isesaki', '伊勢崎線　/　50050 型の換気装置と端板'),
        ('80000', 'アーバンパークライン　/　青い肩と 2 か所の開口'),
        ('90000', '東上線　/　片側に寄った通風部とアンテナ'),
    ]
    renderer = still_backend((root/'game-base', root/'game-final'), [series for series, _ in views])
    label(1264, 47, f'エドワーズ　夜明け　 /　1920 × 1080　 /　{renderer}　中画質', 28, muted)
    for i, (series, tag) in enumerate(views):
        top = 125+514*i
        label(36, top, series.split('-')[0]+'系', 32, bold=True)
        label(278, top+3, tag, 26, muted)
        label(970, top+3, 'v3.9.0', 26, muted)
        label(1138, top, '改修案', 30, accent)
        for j, state in enumerate(('game-base', 'game-final')):
            left = 36+j*1102
            for view, box, x, width in [('chase', (715, 381, 1205, 1080), left, 311),
                                        ('detail', (310, 235, 1414, 885), left+326, 754)]:
                with Image.open(root/state/series/f'edwards-dawn-{view}.jpg') as image:
                    assert image.size == (1920, 1080)
                    crop = image.crop(box).resize((width, 444), Image.Resampling.LANCZOS)
                    sheet.paste(crop, (x, top+49))
    label(36, 2202, '同じ視点で追走と斜め上からの近景を比較。改修案のほかの編成と等倍表示は比較ページに収録。', 25, muted)
    sheet.save(path, quality=96, subsampling=0)


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--game', action='store_true', help='use the two game captures instead of Blender')
    args = parser.parse_args()
    (game_overview if args.game else overview)(args.root, args.output)

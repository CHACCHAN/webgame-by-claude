"""Create a shareable comparison from Blender renders only.
Run in models with the parent of before/ and after/. No reference photos required.
"""
from pathlib import Path
import sys

from PIL import Image, ImageDraw, ImageFont

INFO = {
    '30000': ('31612', '縦リブ、3 台の冷房装置、十字を残した通風部と点検蓋'),
    '50000': ('51007', '2 基のファン、端板の孔と肩のルーバー。換気箱は 50050 型のみ'),
    '80000': ('81501', '青い肩、側板と上面の通風孔、アンテナの配置'),
    '90000': ('91003', '車端側の開口、肩の 4 区画の通風孔、両脇の白い機器'),
}


def overview(root, path):
    sheet = Image.new('RGB', (2280, 2204), '#101820')
    draw = ImageDraw.Draw(sheet)
    paper, muted, accent = '#f4f6f7', '#b0c3d1', '#72ddd1'

    def label(x, y, msg, size, color=paper, bold=False):
        weight = 'Bold' if bold else 'Medium'
        font = ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-'+weight+'.ttc', size)
        draw.text((x, y), msg, fill=color, font=font, anchor='lt')

    label(48, 37, '東武 4 系列　屋根と冷房装置', 48, bold=True)
    label(1730, 53, '朧峠　 /　車両制作　　Blender 5.2.3', 27, muted)
    for i, (series, (car, text)) in enumerate(INFO.items()):
        y = 130+i*496
        label(48, y, series+' 系　 /　'+car, 32, bold=True)
        label(423, y+5, text, 27, muted)
        for j, state in enumerate(('before', 'after')):
            x = 48+j*1104
            with Image.open(root/state/series/'chase.png') as image:
                assert image.size == (1920, 1080)
                chase = image.crop((645, 272, 1275, 1080))
                sheet.paste(chase.resize((324, 416), Image.Resampling.LANCZOS), (x, y+52))
            with Image.open(root/state/series/'detail.png') as image:
                assert image.size == (1280, 720)
                sheet.paste(image.resize((740, 416), Image.Resampling.LANCZOS), (x+340, y+52))
            draw.rectangle((x+12, y+64, x+152, y+113), fill='#101820')
            label(x+29, y+76, '改修案' if j else 'v3.9.0', 26, accent if j else paper, True)
    label(48, 2140, '両列とも先頭台車の後方 15 m・高さ 7.5 m の追走視点と、斜め上からの近接。表示範囲と光源は新旧共通です。', 26, muted)
    sheet.save(path, quality=93, subsampling=0)


if __name__ == '__main__':
    overview(Path(sys.argv[1]), Path(sys.argv[2]))

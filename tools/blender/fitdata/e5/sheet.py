"""Make the local review sheets only. Never check in the output (reference pixels).
Run after review.py and compare.py. python3 sheet.py <scratch directory>
"""
import json
from pathlib import Path
import sys

from PIL import Image, ImageDraw, ImageFont, ImageOps

HERE = Path(__file__).resolve().parent
OBS = json.loads((HERE / 'observations.json').read_text())
FILES = json.loads((HERE / 'ref/list.json').read_text())
WORK = Path(sys.argv[1])
FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'


def row(pics, width):
    height = round(width * pics[0].height / pics[0].width)
    return [pic.resize((width, height), Image.Resampling.LANCZOS) for pic in pics]


def sheet(series, indices):
    prefix = 'h5' if series == 'H5' else ''
    width, gutter = 940, 18
    rows = []
    for name in indices:
        key = '6' if name == 'deck' else name
        stats, ref = OBS[key], FILES[int(key)]
        x, y, w, h = stats['roof_crop' if name == 'deck' else 'crop']
        photo = ImageOps.exif_transpose(Image.open(WORK/'ref'/f'{int(key):02d}.jpg'))
        crop = photo.resize(stats['size'], Image.Resampling.LANCZOS).crop((x, y, x+w, y+h))
        views = [Image.open(WORK/(prefix+stage)/f'{name}.png') for stage in ('before', 'after')]
        assert all(v.size == (w, h) for v in views)
        label = '鉄道博物館の展示車。屋根の比較   /   ' if name == 'deck' else ''
        rows.append((row(views + [crop], width),
                     f"{int(key):02d}   {label}{ref['title'][5:]}   /   {ref['author']}   /   {ref['licence']}   /   Wikimedia Commons（トリミング）"))
    canvas = Image.new('RGB', (3*width + 4*gutter, 115+sum(r[0].height+65 for r, _ in rows)), '#101820')
    draw = ImageDraw.Draw(canvas)
    title = ImageFont.truetype(FONT, 34)
    small = ImageFont.truetype(FONT, 23)
    for i, label in enumerate(['変更前    519a489a', '変更後    確認用', '参考写真    撮影位置・画角は推定']):
        draw.text((gutter+i*(width+gutter), 25), series+'   /   '+label, font=title, fill='#d5f9ec')
    y = 92
    for pics, caption in rows:
        for i, pic in enumerate(pics):
            canvas.paste(pic, (gutter+i*(width+gutter),y))
        y += pics[0].height
        draw.text((gutter,y+9), caption, font=small, fill='#cad8e3')
        y += 65
    canvas.save(WORK/f'{series}.jpg', quality=95, subsampling=0)


sheet('E5', ['0','3','8','deck'])
sheet('H5', ['10','2'])

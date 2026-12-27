"""Local proof sheets only. Do not commit sheets that contain photographic references."""
from pathlib import Path
import sys
from PIL import Image, ImageDraw, ImageFont, ImageOps

base = Path(sys.argv[1])
font = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'


def sheet(name, title, references):
    page = Image.new('RGB', (2064, 1604), '#101820')
    pen = ImageDraw.Draw(page)
    def label(x, y, msg, pt, colour='#f1f4f7'):
        pen.text((x, y), msg, fill=colour, font=ImageFont.truetype(font, pt))
    def photo(file, rect, x, y):
        with Image.open(base / file) as im:
            if rect:
                im = im.crop(rect)
            im = ImageOps.contain(im.convert('RGB'), (656, 348), Image.Resampling.LANCZOS)
            page.paste(im, (x + (656 - im.width)//2, y + (348 - im.height)//2))
    label(28, 15, title, 37)
    for i, msg in enumerate(('変更前', '変更後', '実写参考   撮影角度は異なります')):
        label(28 + 676*i, 79, msg, 24, '#a2cddd')
    for i, view in enumerate(('chase', 'hood', 'joint', 'roof')):
        y = 135 + 365*i
        for k, state in enumerate(('before', 'after')):
            rect = (480, 270, 1440, 1080) if view == 'chase' else None
            photo(f'{state}/{name}-{view}.png', rect, 28 + 676*k, y)
        file, rect = references[i]
        photo('ref/' + file + '.jpg', rect, 1380, y)
    page.save(base / (name + '.jpg'), quality=94, subsampling=0)


sheet('e235', 'E235 系    山手線  /  AU737', [
    ('roof-e235-above', (282, 547, 537, 678)), ('roof-e235-above', (353, 486, 570, 568)),
    ('e235-gap', (182, 0, 458, 241)), ('roof-e235-above', (214, 418, 693, 678))])
sheet('keikyu1000', '京急 新1000形    1次車  /  CU-71H', [
    ('Keikyu-Type1000-009', (2500, 560, 3790, 1110)), ('Keikyu-Type1000-1001F-Lot1', (1235, 335, 2080, 635)),
    ('Keikyu-N1000-ALcar', (624, 22, 1024, 321)), ('Keikyu-Type1000-009', (966, 528, 3746, 1568))])

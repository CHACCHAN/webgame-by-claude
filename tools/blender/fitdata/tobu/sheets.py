"""Private comparison sheets. Run in models with the ignored review directory as argv[1].
Never commit the results or a reference photograph. Only procedural geometry goes into a model.
"""
import json
from pathlib import Path
import sys

from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(sys.argv[1]).resolve()
CAMERAS = json.loads(Path(__file__).with_name('cameras.json').read_text())
NOTES = {
    '30000': ('集約分散式 3台 ｜ 垂直な端板・通風孔・点検蓋', '31603　武蔵嵐山付近', '30000-34.jpg'),
    '50000': ('集中式 ｜ 端の縦長の通風口・別置きの換気箱', '51001F　屋根上機器', '50000.jpg'),
    '80000': ('集中式 ｜ 側面の穴列・留め金・カバーの高さ', '81505　運転台側から', '80000-7.jpg'),
    '90000': ('集中式 ｜ 円形の保護網・肩のルーバー 4区画', '東武鉄道　90000系資料 27頁', 'p45.jpg'),
}
PAPER, WHITE, MUTED, CYAN = '#101820', '#f4f6f7', '#b0c3d1', '#72ddd1'
RESAMPLE = Image.Resampling.LANCZOS


def reference(series):
    with Image.open(ROOT / NOTES[series][2]) as im:
        if series == '30000':
            return im.crop((371, 1769, 3236, 2794))
        if series == '80000':
            return im.resize((1810, 1206), RESAMPLE).crop((498, 186, 1098, 426))
        return im.copy()


def frame(series, state, key):
    im = reference(series) if state == 'photo' else Image.open(ROOT / state / series / (key+'.png'))
    if key == 'reference':
        if series == '30000':
            return im.crop((0, round(.14*im.height), round(.82*im.width), round(.86*im.height)))
        if series == '50000':
            return im.crop((0, 0, im.width, round(.70*im.height)))
    return im


def sheet(series):
    page = Image.new('RGB', (2280, 2280), PAPER)
    draw = ImageDraw.Draw(page)

    def label(x, y, txt, size=28, colour=WHITE, weight='Medium'):
        font = ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-'+weight+'.ttc', size)
        draw.text((x, y), txt, fill=colour, font=font, anchor='lt')

    note, source, _ = NOTES[series]
    label(48, 35, '東武'+series+'系    /    屋根と冷房装置', 48, WHITE, 'Bold')
    label(1170, 51, note, 30, CYAN)
    for i, (state, title) in enumerate([('before', 'v3.9.0'), ('after', '改修案'), ('photo', '実車  ｜  '+source)]):
        x = 48 + 736*i
        label(x, 123, title, 28, CYAN if i == 1 else MUTED)
        im = frame(series, state, 'reference')
        fit = ImageOps.contain(im, (712, 350), RESAMPLE)
        page.paste(fit, (x+(712-fit.width)//2, 171+(350-fit.height)//2))
    rms = CAMERAS[series]['rms']
    label(48, 546, f'上段は写真から推定したカメラで撮影。測点の再投影誤差は RMS {rms:.2f} px。実寸の精度を表す値ではありません。', 25, MUTED)
    for key, title, y, h in [('chase', '追走  ｜  先頭台車の後方 15 m・高さ 7.5 m', 612, 491),
                             ('detail', '冷房装置の近接', 1182, 467), ('roof', '屋根と連結部', 1728, 445)]:
        for i, state in enumerate(('before', 'after')):
            x = 48 + 1104*i
            label(x, y, ('v3.9.0' if i == 0 else '改修案')+'    /    '+title, 26, MUTED if i == 0 else CYAN)
            im = frame(series, state, key)
            if key == 'chase':
                # Keep all the vertical field. The screen edges are bare ground.
                im = im.crop((436, 0, 1484, 1080))
                fit = ImageOps.contain(im, (1080, h), RESAMPLE)
                page.paste(fit, (x, y+48))
                # 1:1 central inspection of the rendered grille, without resizing.
                start = {'30000': 242, '50000': 427, '80000': 323, '90000': 313}[series]
                patch = im.crop((227, start, 821, start+h))
                page.paste(patch, (x+486, y+48))
                draw.rectangle((x+499, y+61, x+597, y+99), fill=PAPER)
                label(x+513, y+68, '1 : 1', 22, WHITE)
            else:
                page.paste(ImageOps.fit(im, (1080, h), RESAMPLE), (x, y+48))
    label(48, 2244, '内部確認用   /   写真の出典は tools/blender/fitdata/tobu/ref/list.json   /   写真の画素はモデルに不使用', 21, MUTED)
    page.save(ROOT / f'tobu{series}-review.jpg', quality=95, subsampling=0)


for number in sys.argv[2:] or NOTES:
    sheet(number)

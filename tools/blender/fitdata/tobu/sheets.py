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
    '30000': ('集約分散式 3台 ｜ 縦リブ・円形の通風部・点検蓋', '31603　武蔵嵐山付近', '30000-34.jpg'),
    '50000': ('集中式 ｜ 2基のファン・端板の孔・別置きの換気箱', '51001F　屋根上機器', '50000.jpg'),
    '80000': ('集中式 ｜ 側板の穴列・青い肩・2本のアンテナ', '81505　運転台側から', '80000-7.jpg'),
    '90000': ('集中式 ｜ 円形の保護網・肩のルーバー 4区画', '東武鉄道　90000系資料 27頁', 'p45.jpg'),
}
TOP = {
    '30000': [('overhead', '31607　池袋方', '30000note-31.jpg', (158, 0, 998, 840)),
              ('cooler', '冷房装置の上面', '30000note-51.jpg', (0, 400, 1200, 1600))],
    '50000': [('overhead', '51001　池袋方', '51001-28.jpg', (130, 0, 1010, 880)),
              ('cooler', '冷房装置の上面', '51001-45.jpg', (160, 293, 1200, 1333))],
}
SIDE = {
    '80000': [('canal', '81505　利根運河橋梁', '80000-19.jpg', (1600, 1200), (390, 200, 1050, 464)),
              ('deck', '83505　冷房装置の上面', '80000-106975.jpg', (1320, 880), (470, 120, 1095, 370))],
    '90000': [('wide', '91003　斜め前から', '90000-5.jpg', (1129, 753), (404, 69, 924, 277)),
              ('narrow', '91003　前方から', '90000-9.jpg', (1280, 960), (500, 65, 1080, 297))],
}
UNCERTAIN = {
    '30000': '肩の孔は内側 18 段・外側 12 か所。縦リブ 27 本と間隔 78 mm、高さ 16 mm、孔の深さと中間車の一部は推定です。',
    '50000': '51001 の端板を内側から 9・8・7 段と読み取りました。孔の深さと 50050・50090 型の配置は推定です。',
    '80000': '83505 の冷房器と屋根肩を参照。検測機器は付けていません。先頭車への適用、孔の深さと羽根の枚数は推定です。',
    '90000': '資料で確認できる円形開口は 1 か所です。寸法・羽根の枚数・孔の深さ・90003 のアンテナ周りは推定です。',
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
    extra = 400*len(SIDE.get(series, []))+828*len(TOP.get(series, []))
    page = Image.new('RGB', (2280, 2336+extra), PAPER)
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
    label(48, 546, f'写真から推定した視点。測点の再投影誤差は RMS {rms:.2f} px。実寸の誤差とは異なります。', 25, MUTED)
    for row, (key, source, filename, size, rect) in enumerate(SIDE.get(series, [])):
        y = 612+row*400
        for i, (state, title) in enumerate([('before', 'v3.9.0'), ('after', '改修案'), ('photo', '実車  ｜  '+source)]):
            x = 48+736*i
            label(x, y, title, 28, CYAN if i == 1 else MUTED)
            path = ROOT / filename if state == 'photo' else ROOT / state / series / (key+'.png')
            with Image.open(path) as im:
                if state == 'photo':
                    im = im.resize(size, RESAMPLE).crop(rect)
                page.paste(im.resize((712, 285), RESAMPLE), (x, y+44))
        rms = CAMERAS[series+'-'+key]['rms']
        detail = {'canal': '側板上端から幅 約1.73 m・長さ 約5.22 mと推定',
                  'deck': '開口 2 か所、両肩 6 列 × 4 段　 /　実車写真　レールちゃんねる（Rail_Channel）・2nd-train',
                  'wide': '冷房装置の下端は幅 約2.1 m・長さ 約4.6 mと推定',
                  'narrow': '中央の支柱 2 本と左右の白い機器を照合'}[key]
        label(48, y+349, f'測点の再投影誤差 RMS {rms:.2f} px　 /　'+detail, 24, MUTED)
    for row, (key, source, filename, rect) in enumerate(TOP.get(series, [])):
        y = 612+row*828
        for i, (state, title) in enumerate([('before', 'v3.9.0'), ('after', '改修案'), ('photo', '実車  ｜  '+source)]):
            x = 48+736*i
            label(x, y, title, 28, CYAN if i == 1 else MUTED)
            path = ROOT / filename if state == 'photo' else ROOT / state / series / (key+'.png')
            with Image.open(path) as im:
                assert im.size == (1200, 1600), path
                page.paste(im.crop(rect).resize((712, 712), RESAMPLE), (x, y+44))
        rms = CAMERAS[series+'-'+key]['rms']
        label(48, y+775, f'上方からの照合　 /　測点の再投影誤差 RMS {rms:.2f} px　 /　実車写真  クーピー「東武鉄道 東上線」', 24, MUTED)
    for key, title, y, h in [('chase', '追走  ｜  先頭台車の後方 15 m・高さ 7.5 m', 612, 491),
                             ('detail', '冷房装置の近接', 1182, 467), ('roof', '屋根と連結部', 1728, 445)]:
        y += extra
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
    label(48, 2242+extra, UNCERTAIN[series], 25, CYAN)
    label(48, 2291+extra, '内部確認用   /   写真の出典は tools/blender/fitdata/tobu/ref/list.json   /   写真の画素はモデルに不使用', 21, MUTED)
    page.save(ROOT / f'tobu{series}-review.jpg', quality=95, subsampling=0)


for number in sys.argv[2:] or NOTES:
    sheet(number)

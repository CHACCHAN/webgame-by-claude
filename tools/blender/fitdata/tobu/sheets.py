"""Private comparison sheets. Run in models with the ignored review directory as argv[1].
Never commit the results or a reference photograph. Only procedural geometry goes into a model.
"""
import json
from pathlib import Path
import sys

from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(sys.argv[1]).resolve()
CAMERAS = json.loads(Path(__file__).with_name('cameras.json').read_text())
CAMERAS.update(json.loads(Path(__file__).with_name('ventilator.json').read_text()))
NOTES = {
    '30000': ('集約分散式 3台 ｜ 縦リブ・円形の通風部・点検蓋', '31603　武蔵嵐山付近', '30000-34.jpg'),
    '50000': ('集中式 ｜ ファン2基・端板の孔・形式別の換気装置', '51001F　初期車のみ換気箱あり', '50000.jpg'),
    '80000': ('集中式 ｜ 側板の穴列・青い肩・2本のアンテナ', '81505　運転台側から', '80000-7.jpg'),
    '90000': ('集中式 ｜ 円形の保護網・肩のルーバー 4区画', '東武鉄道　90000系資料 27頁', 'p45.jpg'),
}
TOP = {
    '30000': [('overhead', '31607　池袋方', '30000note-31.jpg', (158, 0, 998, 840)),
              ('cooler', '冷房装置の上面', '30000note-51.jpg', (0, 400, 1200, 1600))],
    '50000': [('overhead', '51001　池袋方', '51001-28.jpg', (130, 0, 1010, 880)),
              ('cooler', '冷房装置の上面', '51001-45.jpg', (160, 293, 1200, 1333)),
              ('vent', '非常換気装置', '51001-46.jpg', (57, 739, 864, 1546)),
              ('hatch', '妻側の低いカバー', '51001-47.jpg', (285, 685, 1050, 1450))],
}
SIDE = {
    '80000': [('canal', '81505　利根運河橋梁', '80000-19.jpg', (1600, 1200), (390, 200, 1050, 464)),
              ('deck', '83505　冷房装置の上面', '80000-106975.jpg', (1320, 880), (470, 120, 1095, 370)),
              ('end', '83505　妻面の折返し', '80000-106975.jpg', (1320, 880), (150, 620, 775, 870))],
    '90000': [('wide', '91003　斜め前から', '90000-5.jpg', (1129, 753), (404, 69, 924, 277)),
              ('narrow', '91003　前方から', '90000-9.jpg', (1280, 960), (500, 65, 1080, 297))],
}
UNCERTAIN = {
    '30000': '31612 に短い箱、34412 にはなし。肩の孔は内側 18 段・外側 12 か所。リブ 27 本、間隔 78 mm、高さ 16 mm は推定です。',
    '50000': '通常は後期の 51007、換気装置と妻側の比較は 51051。実車写真の 51001 にある換気装置は伊勢崎線の 51051 編成にだけ付けました。孔の深さは推定です。',
    '80000': '81501 ほか 2 両の側面で位置を確認。上面は検測機器を除く 83505 を参考にしました。孔の深さと羽根の枚数は推定です。',
    '90000': '91003・92003・90003 の側面から通風孔の向きを確認。資料で確認できる円形開口は 1 か所。孔の深さと羽根の枚数は推定です。',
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


def pair(series, key, photo, model):
    """Save the same crop as the sheet with matched pixel dimensions for the local slider."""
    path = ROOT / 'aligned' / series
    path.mkdir(parents=True, exist_ok=True)
    photo.convert('RGB').resize(model.size, RESAMPLE).save(path / f'{key}-photo.jpg',
                                                          quality=97, subsampling=0)
    model.save(path / f'{key}-model.png')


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
        if state == 'photo':
            pair(series, 'reference', im, frame(series, 'after', 'reference'))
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
                    with Image.open(ROOT / 'after' / series / (key+'.png')) as model:
                        pair(series, key, im, model)
                page.paste(im.resize((712, 285), RESAMPLE), (x, y+44))
        rms = CAMERAS[series+'-'+('deck' if key == 'end' else key)]['rms']
        detail = {'canal': '側板上端から幅 約1.73 m。両側面も参照し、長さ 約5.24 mと推定',
                  'deck': '開口 2 か所、両肩 6 列 × 4 段　 /　実車写真　レールちゃんねる（Rail_Channel）・2nd-train',
                  'end': '82501の妻を比較。写真手前の計測機器は別の車両　 /　レールちゃんねる・2nd-train',
                  'wide': '冷房装置の下端は幅 約2.1 m。両側面も参照し、長さ 約4.78 mと推定',
                  'narrow': '中央の支柱 2 本と左右の白い機器を照合'}[key]
        label(48, y+349, f'測点の再投影誤差 RMS {rms:.2f} px　 /　'+detail, 24, MUTED)
    if series == '50000':
        # The oblique photo shows the early ventilated enclosure. Include
        # the corresponding 50050 view on the interactive comparison as well.
        with Image.open(ROOT/'after'/'50000-isesaki'/'reference.png') as variant:
            pair('50000-isesaki', 'reference', frame(series, 'photo', 'reference'),
                 variant.crop((0, 0, variant.width, round(.70*variant.height))))
    for row, (key, source, filename, rect) in enumerate(TOP.get(series, [])):
        target = '50000-isesaki' if key in ('vent', 'hatch') else series
        y = 612+row*828
        for i, (state, title) in enumerate([('before', 'v3.9.0'), ('after', '改修案'), ('photo', '実車  ｜  '+source)]):
            x = 48+736*i
            if target != series and state != 'photo':
                title += '　 ｜　50050型  51051'
            label(x, y, title, 28, CYAN if i == 1 else MUTED)
            path = ROOT / filename if state == 'photo' else ROOT / state / target / (key+'.png')
            with Image.open(path) as im:
                assert im.size == (1200, 1600), path
                if state == 'photo':
                    with Image.open(ROOT / 'after' / target / (key+'.png')) as model:
                        pair(target, key, im.crop(rect), model.crop(rect))
                page.paste(im.crop(rect).resize((712, 712), RESAMPLE), (x, y+44))
        rms = CAMERAS[target+'-'+key]['rms']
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

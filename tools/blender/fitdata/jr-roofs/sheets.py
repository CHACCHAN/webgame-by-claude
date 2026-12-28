"""Blender comparisons. Run from the models service as in README.md.
The overview uses only our renders. Keep all --private results outside Git.
"""
import argparse
import json
import sys
from pathlib import Path
from typing import NamedTuple

from PIL import Image, ImageDraw, ImageFont, ImageOps

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'roofs'))
from captures import still_backend


class Subject(NamedTuple):
    name: str
    route: str
    detail: str
    hood: tuple
    reference: tuple
    caveat: str


INFO = {
    'e231': Subject('E231 系', '武蔵野線', '冷房装置 約 3.30 m　/　中央 1 区画　/　リブ間隔 約 76 mm',
                    ('231-1.jpg', 'AU725A　武蔵野線'), ('231b-10.png', '川越・八高線　3000 番台'),
                    '装置の位置は MU2 で計測。右列の写真とは番台・装置の長さ・取付位置が異なります。'),
    'e233': Subject('E233 系', '中央線', '冷房装置 4.092 m　/　中央 2 区画　/　リブ間隔 約 81 mm',
                    ('233-0.jpg', 'M-15　上面の穴と端板'), ('233-0.jpg', 'M-15　モハ屋根'),
                    '装置の位置は T37 から推定。写真にある予備パンタグラフは省略。車体の編成番号は T35 です。'),
    'jr209': Subject('209 系', '房総', '冷房装置 約 3.34 m　/　中央 1 区画　/　リブ間隔 約 70 mm',
                    ('209-8.jpg', 'AU720A　連結面側'), ('209-5.jpg', 'クハ　連結面側から'),
                    '車体中心からの距離は台車間隔を 13.3 m と仮定して計測。ゲームの台車間隔は変更していません。'),
}
PAPER, WHITE, MUTED, ACCENT = '#101820', '#f4f6f7', '#b0c3d1', '#72ddd1'
LANCZOS = Image.Resampling.LANCZOS
VERSIONS = [('before', 'v3.9.0', MUTED), ('after', '改修案', ACCENT)]


def label(page, x, y, msg, size=26, colour=WHITE, bold=False):
    weight = 'Bold' if bold else 'Medium'
    font = ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-'+weight+'.ttc', size)
    assert x+font.getlength(msg) < page.width, msg
    ImageDraw.Draw(page).text((x, y), msg, fill=colour, font=font, anchor='lt')


def insert(page, im, x, y, w, h, crop=False):
    fit = (ImageOps.fit if crop else ImageOps.contain)(im, (w, h), LANCZOS)
    page.paste(fit, (x+(w-fit.width)//2, y+(h-fit.height)//2))


def render(root, state, series, key):
    with Image.open(root/state/series/(key+'.png')) as im:
        return im.convert('RGB')


def overview(root, path):
    page = Image.new('RGB', (2280, 1804), PAPER)
    label(page, 48, 37, 'JR 東日本 3 系列　屋根と冷房装置', 48, bold=True)
    label(page, 1730, 53, '朧峠　 /　車両制作　　Blender 5.2.3', 27, MUTED)
    for i, (series, subject) in enumerate(INFO.items()):
        y = 130+i*516
        label(page, 48, y, subject.name+'　 /　'+subject.route, 32, bold=True)
        label(page, 1004, y+4, 'v3.9.0', 28, MUTED, True)
        label(page, 1152, y, '改修案', 30, ACCENT, True)
        label(page, 1280, y+4, subject.detail, 26, MUTED)
        for j, (state, _, _) in enumerate(VERSIONS):
            x = 48+j*1104
            chase = render(root, state, series, 'chase')
            assert chase.size == (1920, 1080)
            insert(page, chase.crop((622, 222, 1298, 1080)), x, y+52, 342, 434)
            insert(page, render(root, state, series, 'hood'), x+358, y+52, 722, 434)
    label(page, 48, 1688, '左は先頭台車から後方 15 m・高さ 7.5 m の追走視点。右は装置の中心を基準に、実車写真から推定した角度で撮影。', 26, MUTED)
    label(page, 48, 1740, 'リブは写真で 27 本と推定。実際の装置は同じ編成内でも異なるため、系列ごとに代表 1 両を掲載しています。', 24, MUTED)
    page.save(path, quality=94, subsampling=0)


def game(root):
    """Four sets also used in the moving tests. All 11 in review.html."""
    shots = [('e231', 'E231系　武蔵野線', '短い装置と1か所の開口'),
             ('e233', 'E233系　中央線', '長い装置と2か所の開口'),
             ('e233-keiyo', 'E233系　京葉線', '縦リブは5本ずつ3群'),
             ('jr209', '209系　房総', '肩の押し出しと千鳥の孔')]
    page = Image.new('RGB', (2280, 2336), PAPER)
    label(page, 48, 42, 'JR 東日本　 /　ゲーム画面の比較', 46, bold=True)
    renderer = still_backend((root/'game-base', root/'game-final'), [name for name, *_ in shots])
    label(page, 1325, 54, f'エドワーズ　夜明け　 /　1920 × 1080　 /　{renderer}　中画質', 28, MUTED)
    for i, (series, title, detail) in enumerate(shots):
        y = 140+525*i
        label(page, 48, y, title, 31, bold=True)
        label(page, 442, y+4, detail, 26, MUTED)
        for j, state in enumerate(('game-base', 'game-final')):
            x = 48+1104*j
            label(page, x if j else 1000, y, '改修案' if j else 'v3.9.0', 28, ACCENT if j else MUTED)
            for key, box, left, w in [('chase', (715, 381, 1205, 1080), x, 311),
                                      ('detail', (310, 235, 1414, 885), x+326, 754)]:
                with Image.open(root/state/series/f'edwards-dawn-{key}.jpg') as image:
                    assert image.size == (1920, 1080)
                    insert(page, image.crop(box), left, y+52, w, 444)
    label(page, 48, 2264, '左右とも先頭台車の後方15 m・高さ7.5 mからの追走と斜め上からの近接。ほかの編成は比較ページに掲載。', 25, MUTED)
    page.save(root/'game-comparison.jpg', quality=96, subsampling=0)


def aligned(root, series, key, photo, image):
    """Offline slider only. Do not include this directory in the repo."""
    assert photo.size == image.size
    path = root/'aligned'/series
    path.mkdir(parents=True, exist_ok=True)
    photo.convert('RGB').save(path/(key+'-photo.jpg'), quality=97, subsampling=0)
    image.save(path/(key+'-model.png'))


def private(root, series, subject):
    cameras = json.loads(Path(__file__).with_name('cameras.json').read_text())
    h = 500 if series == 'e233' else 825
    page = Image.new('RGB', (2280, 2568+h), PAPER)
    label(page, 48, 38, subject.name+'　 /　'+subject.route, 48, bold=True)
    label(page, 1152, 52, subject.detail, 28, ACCENT)
    for key, (filename, title), y, height in [('hood', subject.hood, 130, 504),
                                              ('reference', subject.reference, 778, h)]:
        camera = cameras[series+('-hood' if key == 'hood' else '')]
        with Image.open(root/filename) as original:
            photo = original.convert('RGB').resize(camera['size'], LANCZOS)
        if series == 'e233' and key == 'hood':
            photo = photo.crop((555, 80, 1455, 652))
        for i, (state, name, colour) in enumerate([*VERSIONS, ('photo', '実車  ｜  '+title, MUTED)]):
            x = 48+736*i
            label(page, x, y, name, 28, colour, True)
            im = photo if state == 'photo' else render(root, state, series, key)
            assert im.size == photo.size
            if state == 'after':
                aligned(root, series, key, photo, im)
            insert(page, im, x, y+48, 712, height)
        note = '冷房装置の中心を基準に撮影' if key == 'hood' else '車体を基準に撮影'
        label(page, 48, y+height+68, f"{note}　 /　測点の再投影誤差 RMS {camera['rms']:.2f} px。実寸の誤差とは異なります。", 24, MUTED)
    label(page, 48, 900+h, subject.caveat, 25, ACCENT)
    for j, (key, note) in enumerate([('chase', '追走　15 m 後方・高さ 7.5 m と中央の等倍切り出し'),
                                     ('roof', '斜め上から'), ('joint', '連結面と屋根の折り返し')]):
        y = 974+h+510*j
        for i, (state, name, colour) in enumerate(VERSIONS):
            x = 48+1104*i
            label(page, x, y, name+'    /    '+note, 25, colour)
            im = render(root, state, series, key)
            if key == 'chase':
                insert(page, im.crop((424, 0, 1496, 1080)), x, y+44, 432, 436)
                page.paste(im.crop((644, 414, 1276, 850)), (x+448, y+44))
            else:
                insert(page, im, x, y+44, 1080, 436, crop=True)
    label(page, 48, 2506+h, '内部確認用　 /　実車写真の出典は tools/blender/fitdata/jr-roofs/ref/list.json　 /　写真の画素はモデルに不使用', 22, MUTED)
    page.save(root/(series+'-review.jpg'), quality=95, subsampling=0)


def casings(root):
    """Private comparison of the two covers absent on the default cars."""
    page = Image.new('RGB', (2280, 2324), PAPER)
    cams = json.loads(Path(__file__).with_name('casings.json').read_text())
    label(page, 48, 36, 'JR 東日本　 /　通風孔の異なる冷房装置', 44, bold=True)
    cases = [
        ('e231-sobu', 'E231系　中央・総武線の中間車', '231b-16.png', 'AU725B の上面', 132, 534,
         '中央の開口 1 か所と保護網。両肩に丸穴 8 段、3・7・7・3 列。装置の中心を基準に撮影。'),
        ('e233-saikyo', 'E233系　埼京線の先頭車', 't22.jpg', '中央線 T22 の肩と側面', 922, 236,
         '肩に 15 列ずつ 2 群。外板の型の参照に別路線の装置を使用。上面の奥は反射が強く、孔の細部は推定。'),
    ]
    for series, title, file, ref, y, h, note in cases:
        label(page, 48, y, title, 32, bold=True)
        with Image.open(root/file) as source:
            if series == 'e231-sobu':
                photo = source.resize((960, 720), LANCZOS)
            else:
                photo = source.crop((2044, 801, 3284, 1207))
        for i, (state, name, colour) in enumerate([*VERSIONS, ('photo', '実車　 /　'+ref, WHITE)]):
            x = 48+i*736
            label(page, x, y+58, name, 26, colour, True)
            im = photo if state == 'photo' else render(root, state, series, 'casing')
            assert im.size == photo.size
            if state == 'after':
                aligned(root, series, 'casing', photo, im)
            insert(page, im, x, y+106, 712, h)
        orig = cams[series]
        size = '×'.join(str(d) for d in orig['size'])
        label(page, 48, y+h+128, note, 25, ACCENT)
        label(page, 48, y+h+176, f"元の座標 {size}　 /　再投影誤差 RMS {orig['rms']:.2f} px。写真とは編成や撮影条件が異なります。", 23, MUTED)
    label(page, 48, 1402, '近郊型の先頭車と中間車・ほかの長穴の例　 /　改修案', 32, bold=True)
    for i, (series, view, title) in enumerate([
        ('e231-kinkou', 'detail', 'E231系　近郊型の先頭車'),
        ('e231-kinkou', 'access', 'E231系　近郊型の中間車は別の外板'),
        ('e231-tozai', 'motor', 'E231系　東西線直通の中間車'),
        ('e233-keihin', 'motor', 'E233系　京浜東北線の中間車'),
    ]):
        x, y = 48+1104*(i%2), 1475+391*(i//2)
        label(page, x, y, title, 25, ACCENT if i != 1 else MUTED)
        insert(page, render(root, 'after', series, view), x, y+40, 1080, 313, crop=True)
    label(page, 48, 2270, '内部確認用　 /　実車写真の出典は tools/blender/fitdata/jr-roofs/ref/list.json　 /　写真の画素はモデルに不使用', 22, MUTED)
    page.save(root/'casings-review.jpg', quality=95, subsampling=0)


def keiyo(root):
    """A private comparison only. Photo attribution stays on the page."""
    page = Image.new('RGB', (2280, 1640), PAPER)
    camera = json.loads(Path(__file__).with_name('keiyo.json').read_text())
    x0, y0, w, h = camera['crop']
    label(page, 48, 36, 'E233系　京葉線　 /　先頭車の縦リブと屋上機器', 43, bold=True)
    label(page, 48, 114, '縦リブは 5 本ずつ 3 群。群内の間隔 約 125 mm　 /　群の間 約 188 mm　 /　後部の白い器具 2 個の種類は不明', 26, ACCENT)
    with Image.open(root/'keiyo-0-detail.jpg') as original:
        assert original.size == (4000, 6000)
        photo = original.resize(camera['size'], LANCZOS).crop((x0, y0, x0+w, y0+h))
    for i, (state, name, colour) in enumerate([*VERSIONS, ('photo', '実車　 /　514編成', WHITE)]):
        x = 48+i*736
        label(page, x, 182, name, 27, colour, True)
        im = photo if state == 'photo' else render(root, state, 'e233-keiyo', 'keiyo')
        assert im.size == (w, h)
        if state == 'after':
            aligned(root, 'e233-keiyo', 'keiyo', photo, im)
        insert(page, im, x, 226, 712, 620)
        # The leading edge of the blank band is easier to count in a close crop.
        insert(page, im.crop((552, 471, 956, 721)), x, 878, 712, 438)
    note = f"カメラの再投影誤差 RMS {camera['rms']:.2f} px。写真と車体の表記は別の編成です。"
    label(page, 48, 1350, note+'  先頭の客室扉に約 87 cm の差があります。', 26, MUTED)
    label(page, 48, 1412, '内部確認用　 /　右列は実写の縮小・切り出し。撮影 663highland　2015 年 9 月 14 日　/　CC BY-SA 3.0', 25, MUTED)
    label(page, 48, 1466, 'https://commons.wikimedia.org/wiki/File:150914_Keiyo_Line_at_Koto-ku_Tokyo_Japan01s3.jpg', 24, MUTED)
    label(page, 48, 1518, 'https://creativecommons.org/licenses/by-sa/3.0/　 /　右列の加工画像にも同条件を適用。左 2 列は自作の車両モデル。', 24, MUTED)
    page.save(root/'keiyo-review.jpg', quality=95, subsampling=0)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path)
    parser.add_argument('--overview', type=Path)
    parser.add_argument('--game', action='store_true', help='compare the four sets driven at dawn')
    parser.add_argument('--private', action='store_true')
    parser.add_argument('--casings', action='store_true', help='write an additional private sheet')
    parser.add_argument('--keiyo', action='store_true', help='write the private Keiyo 514 sheet')
    args = parser.parse_args()
    if args.game:
        game(args.root)
    if args.overview:
        overview(args.root, args.overview)
    if args.casings:
        casings(args.root)
    if args.keiyo:
        keiyo(args.root)
    if args.private:
        for train, info in INFO.items():
            private(args.root, train, info)

"""Blender comparisons. Run from the models service as in README.md.
The overview uses only our renders. Keep all --private results outside Git.
"""
import argparse
import json
from pathlib import Path
from typing import NamedTuple

from PIL import Image, ImageDraw, ImageFont, ImageOps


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


def private(root, series, subject):
    cameras = json.loads(Path(__file__).with_name('cameras.json').read_text())
    # Do not allow photos to reach a shareable sheet.
    path = root/'aligned'/series
    path.mkdir(parents=True, exist_ok=True)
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
        photo.save(path/(key+'-photo.jpg'), quality=97, subsampling=0)
        for i, (state, name, colour) in enumerate([*VERSIONS, ('photo', '実車  ｜  '+title, MUTED)]):
            x = 48+736*i
            label(page, x, y, name, 28, colour, True)
            im = photo if state == 'photo' else render(root, state, series, key)
            assert im.size == photo.size
            if state == 'after':
                im.save(path/(key+'-model.png'))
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


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path)
    parser.add_argument('--overview', type=Path)
    parser.add_argument('--private', action='store_true')
    args = parser.parse_args()
    if args.overview:
        overview(args.root, args.overview)
    if args.private:
        for train, info in INFO.items():
            private(args.root, train, info)

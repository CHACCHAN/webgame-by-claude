"""Local review sheets only. No reference pixels in the repository or in the assets.
python3 driver_sheet.py /path/to/proof [driver drivers driver-road r34 s15 raijin supra]
"""
import json
from pathlib import Path
import sys

from PIL import Image, ImageDraw, ImageFont, ImageOps

HERE = Path(__file__).resolve().parent
BG, WHITE, MUTED, GREEN = '#11181e', '#eef3f6', '#bbcad4', '#72d6c3'
FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-{}.ttc'
ROOT = Path(sys.argv[1])
# car, fitdata/<car>/ref/list.json entry, local photo (1280 wide), area in the reference
LAMPS = {
    'r34': ('Skyline GT-R   R34', 'r11', 'r34-r2', (242, 179, 427, 313)),
    's15': ('Silvia   S15', 'r14', 's15-b', (170, 235, 377, 389)),
    'raijin': ('Impreza   GDB', 'r05', 'imp-r', (565, 376, 979, 686)),
    'supra': ('Supra   JZA80', 'r10', 'sup-r', (23, 185, 1078, 824)),
}


def text(im, x, y, value, size=22, color=WHITE, bold=False):
    font = ImageFont.truetype(FONT.format('Bold' if bold else 'Regular'), size, index=0)
    ImageDraw.Draw(im).text((x, y), value, fill=color, font=font, anchor='lt')


def panel(im, x, y, w, h, source, crop=None):
    with Image.open(source) as pic:
        pic = pic.convert('RGB')
        if crop:
            # Crop measurements are in pixels of the reference at width 1280.
            pic = pic.crop(tuple(round(k * pic.width / 1280) for k in crop))
        pic = ImageOps.contain(pic, (w, h), Image.Resampling.LANCZOS)
        im.paste(pic, (x + (w-pic.width)//2, y + (h-pic.height)//2))


def pair(im, y, w, h, name, crop=None):
    for k, stage in enumerate(('before', 'after')):
        panel(im, 24 + (w+12)*k, y, w, h, ROOT / stage / (name + '.png'), crop)


def page(w, n, h, title, subtitle):
    im = Image.new('RGB', (36 + (w+12)*n, h), BG)
    text(im, 24, 21, title, 36, WHITE, True)
    text(im, 24, 75, subtitle, 21, MUTED)
    for k, label in enumerate(('変更前', '変更後', '参考写真')[:n]):
        text(im, 24 + (w+12)*k, 124, label, 24, GREEN if k == 1 else WHITE, True)
    return im


def save(im, name):
    target = ROOT / (name + '.jpg')
    if target.resolve().is_relative_to(HERE.parents[2]):
        raise ValueError('Keep the sheets outside the repository')
    im.save(target, quality=94, subsampling=0)
    print(target)


def driver():
    w = 680
    im = page(w, 2, 4420, '運転手  /  顔・着座・手元', '同じ右ハンドルの座席と照明で比較。設計上の身長 170 cm、目の間隔 64 mm。')
    y = 165
    for view, title in (('face', '顔と襟'), ('profile', '横顔'), ('front', '肩とベルト'),
                        ('side', '横からの姿勢'), ('hands', 'ハンドルを握る手')):
        text(im, 24, y, title, 21, MUTED)
        pair(im, y+32, w, w, 'driver-' + view)
        y += w + 54
        if view == 'face':
            text(im, 24, y, '参考写真   /   ぱくたそ    髪の生え際、目元、頬の起伏の参考。特定の人物の再現はしていません。', 21, MUTED)
            portraits = json.loads((HERE / 'fitdata/driver/ref/list.json').read_text())
            for i, photo in enumerate(portraits):
                panel(im, 24 + i*460, y+36, 452, 452, ROOT / 'ref' / photo['file'], photo['box'])
            y += 515
    save(im.crop((0, 0, im.width, y+6)), 'driver')


def road(detail):
    w, h = 872, 360 if detail else 320
    if detail:
        rows = [(car, time, view) for car in ('r34', 'su7') for time in ('dawn', 'night') for view in ('near', 'far')]
    else:
        rows = [(car, 'dawn', 'near') for car in ('r34', 's15', 'raijin', 'supra', 'hayate', 'shiden', 'su7', 'u9', 'cybertruck')]
    im = page(w, 2, 170 + len(rows)*(h+54), 'フロントガラス越しの運転手   /   ' + ('R34・SU7' if detail else '全9台'),
              '霧降湖  /  WebGPU  /  Ultra  /  1920 × 1080 の中央を同じ範囲で切り出し。距離は車体原点から前方。')
    for i, (car, time, view) in enumerate(rows):
        y = 166 + i*(h+54)
        text(im, 24, y, car.upper() + ('   朝' if time == 'dawn' else '   夜') + ('   3 m' if view == 'near' else '   6 m'), 22, MUTED)
        crop = (80, 100, 1200, 508) if view == 'near' else (321, 211, 959, 474)
        if car == 'cybertruck':
            crop = (80, 0, 1200, 408)
        pair(im, y+34, w, h, '-'.join((car, time, view)), crop)
    save(im, 'driver-road' if detail else 'drivers')


def lamp(car):
    name, key, filename, rect = LAMPS[car]
    ref = ROOT / 'ref' / (filename + '.jpg')
    data = json.loads((HERE / 'fitdata' / car / 'ref/list.json').read_text())
    credit = next(p for p in data if p['file'] == key + '.jpg')
    fitted = car in ('r34', 's15')
    caption = '上2段は写真から計算した位置・画角。' if fitted else '上2段は写真に近い推定の位置・画角。'
    if car == 's15':
        caption += '撮影時は手前のガードレールを除外。'
    if car == 'supra':
        caption += '比較用の車で、変更は運転手のみ。'
    w = 672
    im = page(w, 3, 3840, name + '    /    尾灯', caption + '下2段はゲーム内の別視点。光の条件は実写と異なります。')
    y = 164
    for label, box in (('朝   /   写真に合わせた視点', None), ('同じ画面の拡大', rect)):
        text(im, 24, y, label, 22, MUTED)
        pair(im, y+32, w, 504, car+'-dawn-fit', box)
        panel(im, 24+2*(w+12), y+32, w, 504, ref, box)
        y += 556
    text(im, 24, y, 'Wikimedia Commons    ' + key + '    ' + credit['title'][5:] + '    /    ' + credit['author'] + '    ' + credit['licence'], 19, MUTED)
    y += 62
    w = 1014
    for k, label in enumerate(('変更前', '変更後')):
        text(im, 24 + (w+12)*k, y, label, 24, GREEN if k else WHITE, True)
    y += 42
    for time, label in (('dawn', '朝'), ('night', '夜')):
        text(im, 24, y, label + '   /   後方とレンズ近接', 22, MUTED)
        for i, stage in enumerate(('before', 'after')):
            for j, view in enumerate(('rear34', 'tail')):
                panel(im, 24+i*(w+12), y+36+j*576, w, 570, ROOT / stage / f'{car}-{time}-{view}.png')
        y += 1210
    save(im.crop((0, 0, im.width, y)), car)


for name in sys.argv[2:] or ['driver', 'driver-road', 'drivers', *LAMPS]:
    if name == 'driver':
        driver()
    elif name in ('driver-road', 'drivers'):
        road(name == 'driver-road')
    else:
        lamp(name)

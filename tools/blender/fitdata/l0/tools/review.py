"""Private L0 comparison in .devcontainer/data/review.

Run in models, from frontend. The only sheet suitable for the repository
is game.jpg. Its input is limited to hash-verified game.cjs screenshots.
"""
import hashlib
import json
import math
import sys
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parents[4]
FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
CAMS = {
    'c07': ('前面とふた', (212, 732, 988, 1168)),
    'c12': ('反対側からの下端', (1030, 741, 1630, 1079)),
    'c09': ('側面から先端へ', (1065, 483, 1913, 960)),
    'c04': ('青帯の分岐と台車', (78, 475, 854, 911)),
}
ANGLES = {'front34': '先頭の全景', 'lamps': '点灯した前照灯', 'sidenose': '台車の上と側面の帯',
          'top': '屋根から先端への帯', 'low': '低い位置から'}
ZEBRA = {'tip': '先端を正面から', 'turn': '頬の回り込み', 'shoulder': '肩の丸み', 'rise': '頂部の立ち上がり'}
TRACK = {'head': '正面斜め', 'lamps': '灯具', 'hatch': '肩の点検ふた', 'lip': '台車カバー前端',
         'bay': '台車の切り欠き', 'vent': '通風口', 'top': '上面の青帯', 'side': '側面',
         'saloon': '先頭車の客室窓', 'tail': '反対側の先頭車', 'chase': '追走'}
GAME = {**{'dawn-'+k: '朝　'+v for k, v in TRACK.items()},
        **{'night-'+k: '夜　'+TRACK[k] for k in ('head', 'lamps', 'tail', 'vent', 'saloon', 'chase')},
        'garage': '車庫', **{'motion-'+str(i): '走行　'+str(i+1)+'/9' for i in range(9)}}
POSES = {'race': '後退', 'replay': '録画の再生', 'loop': 'ループ'}
RESAMPLE = Image.Resampling.LANCZOS


def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def rgb(path):
    with Image.open(path) as im:
        return im.convert('RGB')


def verify(root):
    """Compare matrices, not just filenames and driver settings."""
    gold = None
    for folder, api, quality in [('game-before', 'webgpu', 'medium'), ('game-after', 'webgpu', 'medium'),
                                 ('ultra', 'webgpu', 'ultra'), ('webgl2', 'webgl2', 'medium')]:
        base = root.parent/'base' if folder == 'game-before' else ROOT
        shots = json.loads((root/folder/'shots.json').read_text())
        assert (shots['api'], shots['quality']) == (api, quality)
        assert shots['sha256'] == digest(base/'frontend/public/models/trains/l0.glb')
        assert len(shots['photos']) == len(GAME)
        frames = {p['file']: p for p in shots['photos']}
        assert set(frames) == {k+'.jpg' for k in GAME}
        gold = gold or frames
        for name, p in frames.items():
            file = root/folder/name
            assert digest(file) == p['sha256'], file
            assert rgb(file).size == (1920, 1080), file
            if name == 'night-saloon.jpg':
                # 0.84 m pitch. Check the middle of all five panes, including the
                # two furthest from the optical axis, and their four dark gaps.
                light = rgb(file).convert('L')
                def centre(x):
                    box = light.crop((x-20, 520, x+20, 560))
                    return sum(box.histogram()[90:])/1600
                windows = [centre(x) for x in (300, 630, 960, 1290, 1620)]
                gaps = [centre(x) for x in (465, 795, 1125, 1455)]
                print(folder, 'lit areas in five windows and their gaps', windows, gaps)
                assert min(windows) > .70 and max(gaps) < .01, file
            night = name.startswith('night-')
            assert p['tod'] == ('night' if night else 'dawn'), file
            assert p['lights'] == {
                'head': 1 if night else .5 if name == 'garage.jpg' else .6,
                'tail': 3.4 if night else .9, 'rear': int(night),
                'glow': [1.5 if night else 0] * 3,
            }, file
            assert len(p['camera']) == 16 and len(p['cars']) == 3
            # Only the depth convention differs between WebGPU and WebGL.
            actual = p['projection']
            assert len(actual) == 16 and all(math.isfinite(v) for v in actual), file
            focal = 1 / math.tan(math.radians(p['fov']/2))
            assert abs(actual[0]-focal*9/16) < 1e-9 and abs(actual[5]-focal) < 1e-9, file
            for i,v in enumerate(actual):
                if i not in (10,14):
                    assert abs(v-gold[name]['projection'][i]) < 1e-10, (file,i)
            assert all(len(m) == 16 for m in p['cars'])
            for key in ('phase', 'tod', 's', 'speed', 'fov', 'camera', 'cars'):
                assert p.get(key) == gold[name].get(key), (file, key)
        print(folder, shots['tris'], len(frames), 'hashes and camera/vehicle states OK')


@lru_cache(None)
def font(size):
    return ImageFont.truetype(FONT, size)


def label(canvas, xy, text, size=25, colour='#eaf3fb'):
    ImageDraw.Draw(canvas).text(xy, text, font=font(size), fill=colour, anchor='lt')


def sheet(path, title, columns, rows, width, height, footer):
    margin, gap = 36, 18
    full = 2*margin+len(columns)*width+(len(columns)-1)*gap
    canvas = Image.new('RGB', (full, 158+len(rows)*(height+79)+52), '#0d1824')
    dr = ImageDraw.Draw(canvas)
    label(canvas, (margin, 30), 'L0 系', 46, '#78d6ff')
    label(canvas, (margin+167, 33), title, 38)
    for j, column in enumerate(columns):
        x = margin+j*(width+gap)
        tone = ('#b3c2d3', '#80e7d1', '#ffd392')[j]
        dr.line((x, 105, x+width, 105), fill=tone, width=3)
        label(canvas, (x, 122), column, 26, tone)
    y = 169
    for i, (note, views) in enumerate(rows, 1):
        assert len(views) == len(columns)
        label(canvas, (margin, y), f'{i:02}', 24, '#78d6ff')
        label(canvas, (margin+53, y), note, 23)
        for j, (im, box) in enumerate(views):
            # Every column uses the identical box in camera coordinates.
            image = rgb(im)
            if box:
                assert 0 <= box[0] < box[2] <= image.width and 0 <= box[1] < box[3] <= image.height
                image = image.crop(box)
            assert abs(image.width/image.height-width/height) < .01, im
            canvas.paste(image.resize((width, height), RESAMPLE), (margin+j*(width+gap), y+40))
        y += height+79
    label(canvas, (margin, y-12), footer, 21, '#b6c6d8')
    canvas.save(path, quality=94, subsampling=0)


def game_sheet(root):
    rows = []
    for name, line, box in [
        ('dawn-head', '先端の輪郭と前照灯', None),
        ('night-tail', '夜間の尾灯と前面カバー', (90, 236, 1434, 992)),
        ('dawn-lip', '肩から続く段と側板の切り欠き', (300, 254, 1580, 974)),
        ('dawn-vent', '通風口と側面の留め具', None),
        ('dawn-top', '頂部の立ち上がりと青帯', None),
        ('night-saloon', '夜間の先頭車の窓　5か所', None),
    ]:
        rows.append((line, [(root/('game-'+side)/(name+'.jpg'), box) for side in ('before', 'after')]))
    sheet(root/'game.jpg', '先頭部　／　ゲーム内比較', ['変更前　v3.9.0', '改修案'], rows, 832, 468,
          'エドワーズ　　WebGPU 中画質　　1920 × 1080　　同じ車体位置・同じ画角。02 と 03 は中央付近を拡大。')


def references(root):
    ledger = {Path(r['file']).stem: r for r in json.loads((TOOLS.parent/'ref/list.json').read_text())}
    rows, sources = [], {}
    for key, (label_text, box) in CAMS.items():
        meta = ledger[key]
        name = f'photo_{key}.png'
        files = [root/side/name for side in ('before', 'after')]
        dims = [rgb(file).size for file in files]
        assert dims[0] == dims[1] and dims[0][0] == 1920
        ref = rgb(root/'ref'/meta['file'])
        assert list(ref.size) == meta['size']
        photo = root/f'fit-{key}.png'
        ref.resize(dims[0], RESAMPLE).save(photo)
        credit = meta['author']+'　'+meta['licence']
        title = f'{key}　{label_text}　　　撮影　{credit}'
        rows.append((title, [(f, box) for f in [*files, photo]]))
        if key == 'c07':
            for text, box in [('青帯の頂部', (932, 390, 1452, 683)),
                              ('台車上の段と通風口', (885, 519, 1477, 852))]:
                rows.append((f'{key}　{text}　　　撮影　{credit}', [(f, box) for f in [*files, photo]]))
        sources[key] = {'author': credit, 'url': meta['url'], 'image': 'ref/'+meta['file']}
    sheet(root/'private.jpg', '先頭部　／　実車との照合', ['変更前　v3.9.0', '改修案', '実車　比較専用'],
          rows, 640, 360, '写真と同じ推定カメラで描画。写真は縮小と切り抜きのみ。軌道壁に隠れる部分の形や部品の奥行きは推定。')
    return sources

def pages(root, photos):
    views = {}
    def group(key, label, left, right, choices, a, b, headline, photo=False):
        frames = []
        for name, title in choices.items():
            old, new = a.format(name), b.format(name)
            with Image.open(root/old) as first, Image.open(root/new) as second:
                assert first.size == second.size, (old, new)
                w, h = first.size
            frames.append(dict(name=name, title=title, a=old, b=new, w=w, h=h,
                               source=photos.get(name) if photo else None))
        views[key] = dict(label=label, left=left, right=right, frames=frames, note=headline)

    group('game', '実機', '旧版', '改修案', GAME, 'game-before/{}.jpg', 'game-after/{}.jpg',
          'WebGPU 中画質 ／ エドワーズ。走行は約244 km/h、9枚目は追走視点。')
    group('photo', '実車', '実車', '改修案', dict((k, k+'　'+s[0]) for k, s in CAMS.items()),
          'fit-{}.png', 'after/photo_{}.png',
          '左は撮影された車体を横1920画素に縮小、右は推定したカメラで描画。影と軌道壁は異なります。', True)
    group('model', '造形', '旧版', '改修案',
          {**{'photo_'+k: k+'　'+v[0] for k, v in CAMS.items()}, **ANGLES},
          'before/{}.png', 'after/{}.png', 'Blender 5.2.3 ／ 12サンプル。写真に合わせた4方向と近接など5方向。')
    group('lines', '反射縞', '旧版', '改修案', ZEBRA, 'zebra/before/{}.png', 'zebra/after/{}.png',
          '殻だけを表示。先端の丸みと肩へのつながり、頂部の曲率を確認できます。')
    group('ultra', '画質', '中', '最高', GAME, 'game-after/{}.jpg', 'ultra/{}.jpg',
          'どちらも改修案。WebGPU で描画し、影や映り込みの違いを比較。')
    group('api', '描画方式', 'WebGPU', 'WebGL 2', GAME, 'game-after/{}.jpg', 'webgl2/{}.jpg',
          'どちらも改修案の中画質。描画方式による反射や影の違いを確認できます。')
    group('pose', '後退', 'WebGPU', 'WebGL 2', POSES, 'poses-webgpu/l0-{}.jpg', 'poses-webgl2/l0-{}.jpg',
          '編成を約24 m後退。実時間での試験なので左右のタイミングは異なります。')
    template = (TOOLS/'review.html').read_text()
    assert template.count('/*DATA*/') == 1
    data = json.dumps(views, ensure_ascii=False).replace('</', '<\\/')
    (root/'review.html').write_text(template.replace('/*DATA*/', data))
    print(sum(len(g['frames']) for g in views.values()), 'pairs')


if __name__ == '__main__':
    [folder] = sys.argv[1:]
    work = Path(folder).resolve()
    if not work.is_relative_to(ROOT/'.devcontainer/data'):
        raise ValueError('Private sheets must stay in the ignored .devcontainer/data directory')
    verify(work)
    game_sheet(work)
    pages(work, references(work))

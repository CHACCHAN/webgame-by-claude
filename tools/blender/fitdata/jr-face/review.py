"""Private E231 and 209 model comparison inside .devcontainer/data/review.
Only game.jpg, made solely from validated in-game captures, may go in the repository.
Use models and python3 -I. The preparation of image crops is for measurement and comparison only.
"""
import hashlib
import json
import sys
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageOps

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parents[3]
sys.path.insert(0, str(TOOLS))
sys.dont_write_bytecode = True
from clicks import VIEWS, CROPS, SOURCES

FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
RESAMPLE = Image.Resampling.LANCZOS
LINES = {'musashino': ('武蔵野線', 'e231'), 'sobu': ('総武線', 'e231-sobu'),
         'joban': ('常磐線', 'e231-joban'), 'tozai': ('東西線直通', 'e231-tozai'),
         'kinkou': ('近郊形', 'e231-kinkou'), 'boso': ('房総色', 'jr209'),
         'nambu': ('南武線', 'jr209-nambu')}
CAMS = {
    'j00': '武蔵野線 MU2　窓、表示、前照灯と排障器', 'j01': '武蔵野線 MU10　別編成',
    'j04': '総武線 B11　帯の厚さとワイパー', 'j05': '常磐線 104　上野方の連結器',
    'j06': '常磐線 111　上野方のワイパーと窓下端',
    'j08': '東西線 K5　非常扉と下段の灯具', 'j09': '東西線 K4　ワイパーと枠',
    'j11': '東西線 K6　広角で見た非常扉', 'j12': '東西線 K5　望遠',
    'j16': '近郊形 S-13　電連と丸形前照灯', 'j17': '近郊形 K04　基本編成は改修案の付属編成と排障器が異なる',
    'j19': '近郊形 S-31　夜の品川駅', 'j21': '近郊形　正面の曲面',
    'j24': '南武線 ナハ52　下端の開いた排障器', 'j25': '南武線 ナハ54　左軒からの曲面',
    'j28': '房総色 C619　前面の帯と灯箱', 'j30': '房総色 C406　尾灯と電連',
    's00': '武蔵野線 MU2　客扉と丸い車端', 's11': '東西線 K6　客窓と乗務員扉',
    's18': '近郊形 クハE231-8016　乗務員室直後の客窓',
    's25': '南武線 ナハ54　乗務員扉と先頭の客扉',
}
CAMS = {k:v for k,v in CAMS.items() if k in VIEWS or k in CROPS}
assert set(CAMS) == set(VIEWS) | set(CROPS)
DETAIL = {'head': '正面', 'corner': '前方斜め', 'skirt': '排障器と胴受', 'rear': '後尾の開口',
          'coupler': '電気連結器', 'upper': '上部前照灯', 'cab': '先頭車の側面',
          'screen': 'ガラスと仕切り', 'blade': 'ワイパー', 'lamp': '灯具', 'crew': '乗務員室',
          'roofbox': '冷房装置の開口', 'bogie': '前台車とばね',
          'floor': '床下の機器箱と吊り金具', 'inverter': '中間車の床下と点検蓋',
          'step': '敷居', 'gap': 'ほろと配線', 'jumper': 'ジャンパ線', 'windows': '窓枠と桟'}
TRACK = {'head': '前面', 'screen': '運転台', 'lamp': '前照灯', 'beam': '正面', 'coupler': '連結器',
         'corner': '側面と正面', 'gap': '車間', 'door': '客扉', 'tail': '後尾の全景', 'rear': '後尾の連結器',
         'crew': '乗務員扉', 'slots': '排障器の抜き', 'blade': 'ワイパー', 'upper': '屋根の手前', 'chase': '追走'}
GAME = {'garage': '車庫', **{'dawn-'+k: '朝　'+v for k, v in TRACK.items()},
        **{'night-'+k: '夜　'+TRACK[k] for k in ('head', 'screen', 'tail', 'door', 'gap', 'crew', 'chase')},
        **{'motion-'+str(i): '走行　'+str(i+1)+'/9' for i in range(9)}}
POSES = {'race': '後退', 'replay': '録画の再生', 'loop': 'ループ'}
PLANS = {'proposed-wg': ('WebGPU','game-after'), 'proposed-gl': ('WebGL 2','webgl2')}
PLAN_VIEWS = {
    r: (['night-door', 'night-crew', 'night-gap'] +
        ([] if r == 'kinkou' else ['dawn-head', 'dawn-lamp', 'dawn-tail', 'night-head', 'night-tail']))
    for r in ('kinkou','boso','nambu')}
CAMLUT = json.loads((TOOLS/'cameras.json').read_text())


def line(k):
    return CAMLUT[k]['variant']


def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def rgb(path):
    with Image.open(path) as im:
        return im.convert('RGB')


def lit_area(im):
    """Fraction of bright pixels at car-window height in side-on night views."""
    band = im.crop((0, 120, im.width, 600)).convert('L')
    return sum(band.histogram()[90:]) / (band.width * band.height)


def door_light(im, frame, route, former=False, corners=False):
    """Bright pixels on the opaque door seals and beside the first door.
    Reproject each box around the actual fitted geometry of that version.
    """
    import numpy as np
    camera = np.asarray(frame['camera']).reshape(4, 4).T
    car = np.asarray(frame['cars'][0]).reshape(4, 4).T
    view = np.linalg.solve(camera, car)
    focal = im.height / (2*np.tan(np.radians(frame['fov']/2)))

    def crop(x, a, b, low, high, box=False):
        corners = np.array([[-x,y,z,1.] for y in (low, high) for z in (a,b)])
        points = (view @ corners.T).T
        assert np.all(points[:,2] < 0)
        pixels = points[:,:2]*[-focal,focal]/points[:,2:3] + [im.width/2,im.height/2]
        lo, top = np.floor(pixels.min(axis=0)).astype(int)
        hi, bottom = np.ceil(pixels.max(axis=0)).astype(int)
        assert 0 <= lo < hi <= im.width and 0 <= top < bottom <= im.height
        if box:
            return lo,top,hi,bottom
        return im.crop((lo,top,hi,bottom)).convert('L')

    def count(*args):
        return sum(crop(*args).histogram()[90:])

    narrow = route in ('boso','nambu')
    x = 1.40 if narrow else 1.387 if route=='tozai' else 1.475
    z = (7.20 if former else 7.41) if narrow else (6.00 if former else 6.08) if route=='kinkou' else 6.96
    if corners:
        # A painted arc can protrude beyond a chord of the steel rim.
        # Separate those spots from bright metal and from the saloon
        # inside the glass. Unproject the pixels onto the door plane.
        import cv2
        cv2.setNumThreads(1)
        low, high = (1.99, 2.90) if route=='kinkou' else (1.98, 2.84) if narrow else (1.97, 2.86)
        def seat(y):
            wall = 1.4 - .020*(y-1.12)/2.19 if route=='tozai' else x
            return -wall + (.028 if narrow else .032)

        exposed = []
        for c in (z-.325,z+.325):
            lo,top,hi,bottom = crop(x-.025,c-.24,c+.24,1.912,2.958,box=True)
            pane = np.asarray(im.crop((lo,top,hi,bottom)).convert('L'))
            iy, ix = np.nonzero(pane >= 90)
            assert len(ix) > 10000
            surface = np.float32([[b,y] for y in (low,high) for b in (c-.19,c+.19)])
            points = (view @ np.array([[seat(y),y,b,1.] for b,y in surface]).T).T
            screen = points[:,:2]*[-focal,focal]/points[:,2:3] + [im.width/2,im.height/2]
            inverse = cv2.getPerspectiveTransform(screen.astype(np.float32),surface)
            local = (inverse @ np.array([lo+ix+.5,top+iy+.5,np.ones_like(ix)])).T
            b,y = (local[:,:2]/local[:,2:3]).T
            # The outer contour has straight sides and two chords per
            # quarter circle, each at 22.5 degrees to the nearer axis.
            u = np.maximum(0,abs(b-c)-.19+.065)
            v = np.maximum(0,abs(y-(low+high)/2)-(high-low)/2+.065)
            extra = np.maximum(u,v) + np.minimum(u,v)*np.tan(np.pi/8) - .065
            # Report the whole discrepancy as well as the points more
            # than 2 mm (roughly 0.6 px here) beyond the edge.
            exposed.append([int((extra>0).sum()), int((extra>.002).sum())])
        return exposed
    mask = [count(x-.025, c-.054, c+.054, 2.077, 2.754) for c in (z-.65,z,z+.65)]
    if route == 'kinkou':
        # The door button's small label sits inside the window band.
        mask.append(count(x, z+.735, z+.785, 2.145, 2.185))
    if narrow:
        centre, base, size = (6.18, 2.20, .28) if former else (6.36, 2.38, .30)
        extent = .81*size + .005
        mask.append(count(1.403, centre-extent, centre+extent, base-.01, base+size+.01))
    return mask


def lamp_error(im, frame, end, lamp):
    """Compare the image with the centre of the revised 209 lamp.
    Use the position read back from the game's lens on the revised
    car. Measure the core inside a 52 cm box around that same point.
    """
    import numpy as np
    camera = np.asarray(frame['camera']).reshape(4, 4).T
    car = np.asarray(frame['cars'][0 if end == 1 else 2]).reshape(4, 4).T
    target = [*lamp[:3], 1.]
    point = np.linalg.solve(camera, car @ target)
    assert point[2] < 0
    scale = -im.height / (2 * point[2] * np.tan(np.radians(frame['fov']/2)))
    x = im.width/2 + point[0] * scale
    y = im.height/2 - point[1] * scale
    left, top, right, bottom = (round(v + d * scale) for v, d in
                                ((x, -.26), (y, -.26), (x, .26), (y, .26)))
    red = np.asarray(im.crop((left, top, right, bottom)).getchannel('R'))
    iy, ix = np.nonzero(red >= .96 * red.max())
    assert red.max() >= 175 and len(ix) > 30
    dx = (ix.mean() + left + .5 - x) / scale
    dy = (iy.mean() + top + .5 - y) / scale
    return (dx*dx + dy*dy)**.5 * 100


def inspect_signals(root):
    for proposal, (_, normal) in PLANS.items():
        for line in ('boso', 'nambu'):
            trial = json.loads((root/proposal/line/'shots.json').read_text())['proposedLenses']
            for tag, end in (('head', 1), ('tail', -1)):
                pair = sorted(trial[0 if end == 1 else 2])
                assert len(pair)==2 and pair[0][0]<0<pair[1][0]
                name = f'night-{tag}.jpg'
                errors = []
                for capture in (normal, proposal):
                    path = root / capture / line
                    frames = json.loads((path/'shots.json').read_text())['photos']
                    frame = next(f for f in frames if f['file'] == name)
                    image = rgb(path/name)
                    errors.append([lamp_error(image, frame, end, lamp) for lamp in pair])
                print(proposal, line, tag, 'old and proposed offsets (cm)',
                      [[round(e, 2) for e in pair] for pair in errors])
                assert max(errors[1]) < min(errors[0])


def verify(root):
    bright = []
    for route, (_, asset) in LINES.items():
        gold = None
        captures = [('game-before', 'webgpu', 'medium'), ('game-after', 'webgpu', 'medium'),
                    ('ultra', 'webgpu', 'ultra'), ('webgl2', 'webgl2', 'medium')]
        if route in PLAN_VIEWS:
            captures += [('proposed-wg','webgpu','medium'), ('proposed-gl','webgl2','medium')]
        for folder, api, quality in captures:
            base = root.parent/'base' if folder == 'game-before' else ROOT
            shots = json.loads((root/folder/route/'shots.json').read_text())
            assert (shots['api'], shots['quality']) == (api, quality)
            if folder != 'game-before':
                info = shots['adapter'].lower()
                assert info and not any(s in info for s in ('llvmpipe','swiftshader','software'))
            assert shots.get('plan',False) == (folder in PLANS)
            assert shots['sha256'] == digest(base/f'frontend/public/models/trains/{asset}.glb')
            frames = {p['file']: p for p in shots['photos']}
            assert set(frames) == {k+'.jpg' for k in GAME}
            gold = gold or frames
            for name, p in frames.items():
                file = root/folder/route/name
                assert digest(file) == p['sha256'], file
                with Image.open(file) as im:
                    assert im.size == (1920, 1080), file
                    if name in ('night-gap.jpg', 'night-door.jpg'):
                        share = lit_area(im)
                        assert share > .015, (file, 'unlit windows', share)
                        bright.append(share)
                        if name == 'night-door.jpg':
                            leaks = door_light(im, p, route, folder == 'game-before')
                            print(folder, route, 'seal and emblem leaks', leaks)
                            if folder != 'game-before':
                                assert not any(leaks), (file, leaks)
                                specks = door_light(im, p, route, corners=True)
                                print(folder, route, 'outside rim and beyond 2 mm', specks)
                                assert not any(n for _,n in specks), (file, specks)
                if name != 'garage.jpg':
                    expected = [1,1.5,1.5,1.5] if name.startswith('night-') else [.6,0,0,0]
                    assert p.get('lamps') == expected, (file, p.get('lamps'))
                assert len(p['camera']) == len(p['projection']) == 16 and len(p['cars']) == 3
                for i in (0,5,8,9):
                    assert abs(p['projection'][i] - gold[name]['projection'][i]) < 1e-12, file
                assert all(len(m) == 16 for m in p['cars'])
                # Stationary or moving, each pair must use the same world-space camera.
                assert max(abs(a - b) for a, b in zip(p['camera'], gold[name]['camera'])) < 1e-12, file
                for key in ('phase', 'tod', 's', 'speed', 'fov', 'cars'):
                    assert p.get(key) == gold[name].get(key), (file, key)
            print(folder, route, shots['tris'], len(frames), 'hashes and positions matched')
    print('side lighting:', len(bright), f'{min(bright):.2%} to {max(bright):.2%} bright')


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
    label(canvas, (margin, 30), 'E231 系 ・ 209 系', 39, '#78d6ff')
    label(canvas, (margin+371, 33), title, 38)
    for j, column in enumerate(columns):
        x = margin+j*(width+gap)
        tone = ('#b3c2d3', '#80e7d1', '#ffd392')[j]
        dr.line((x, 105, x+width, 105), fill=tone, width=3)
        label(canvas, (x, 122), column, 26, tone)
    y = 169
    for i, (note, views) in enumerate(rows, 1):
        assert len(views) == len(columns)
        label(canvas, (margin, y), f'{i:02}', 24, '#78d6ff')
        width_left = full - 2*margin - 53
        size = next(k for k in range(23, 14, -1) if font(k).getlength(note) <= width_left)
        label(canvas, (margin+53, y), note, size)
        for j, (im, box) in enumerate(views):
            # Every column uses the identical box in camera coordinates.
            image = rgb(im)
            if box:
                assert 0 <= box[0] < box[2] <= image.width and 0 <= box[1] < box[3] <= image.height
                image = image.crop(box)
            picture = ImageOps.pad(image, (width, height), RESAMPLE, color='#101c2b')
            canvas.paste(picture, (margin+j*(width+gap), y+40))
        y += height+79
    label(canvas, (margin, y-12), footer, 21, '#b6c6d8')
    canvas.save(path, quality=94, subsampling=0)


def detail_difference(root):
    # Same camera, tone map, samples and output size, in the two versions.
    # Compare small patches as well as individual pixels. This includes
    # stochastic lighting, altered reflections and edge antialiasing.
    for route in ('musashino', 'boso'):
        for stem in ('roofbox', 'bogie', 'floor', 'inverter'):
            frames = [rgb(root/k/route/(stem+'.png')).convert('L') for k in ('before','after')]
            assert frames[0].size == frames[1].size == (1088,680)
            if stem in ('bogie','floor','inverter'):
                # The upper part of these views includes the changed body.
                frames = [f.crop((0, 232, 1088, 532)) for f in frames]
            for block in (1,4):
                a,b = (f.reduce(block) for f in frames)
                diff = ImageChops.difference(a,b).histogram()
                mae = sum(n*v for v,n in enumerate(diff)) / sum(diff)
                print('camera', route, stem, block, 'mean /255', round(mae,3),
                      'over 24 /255', sum(diff[25:]), 'of', sum(diff))


def game_sheet(root):
    rows = []
    for name, title, stem in [
            ('musashino', '武蔵野線　走行中の先頭車', 'motion-4'),
            ('sobu', '総武線　フロントガラスと運転台', 'dawn-screen'),
            ('joban', '常磐線　先頭の電連と排障器の切欠き', 'dawn-coupler'),
            ('tozai', '地下鉄東西線直通　非常扉、ワイパーと灯具', 'dawn-head'),
            ('kinkou', '上野東京ライン　上部の丸形灯具', 'dawn-upper'),
            ('boso', '房総色　磨いた窓枠と乗務員扉の奥行き', 'dawn-crew'),
            ('boso', '房総色　夜間の客扉の合わせ目と社章', 'night-door'),
            ('nambu', '南武線　車間のほろとホース', 'dawn-gap')]:
        crop = (788, 164, 1684, 668) if stem=='night-door' else None
        rows.append((title, [(root/d/name/(stem+'.jpg'), crop) for d in ('game-before', 'game-after')]))
    sheet(root/'game.jpg', '先頭部と車間　／　ゲーム内比較', ['変更前　屋根改修済み', '改修案'], rows, 896, 504,
          'WebGPU　中画質　／　1920 × 1080　／　エドワーズ　　各組は同じカメラ、時刻、車両位置で撮影。')


def references(root):
    sources = {}
    survey = json.loads((root/'shapes/checks.json').read_text())
    assert set(survey)==set(VIEWS)
    per_route = {r: [] for r in LINES}
    rows, sides = [], []
    for key, text in CAMS.items():
        x, y, w, h = CAMLUT[key]['crop']
        meta = SOURCES['j'+key[1:]]
        files = [root/d/line(key)/(key+'.png') for d in ('before','after')]
        target = rgb(files[1]).size
        assert rgb(files[0]).size == target
        photo = root/f'fit-{key}.png'
        with Image.open(root/'ref'/meta['file']) as image:
            assert list(image.size) == meta['size']
            assert x+w <= image.width and y+h <= image.height
            image.crop((x,y,x+w,y+h)).convert('RGB').resize(target, RESAMPLE).save(photo)
        credit = meta['author']+'　'+meta['licence']
        if key in survey:
            n, rms, _ = survey[key]['checks']
            pair = survey[key]['paired']
            m, previous, _ = pair['before']
            _, now, _ = pair['after']
            text += (f'　共通 {m} 点 RMS {previous:.1f} → {now:.1f} cm 相当'
                     f'　改修案全 {n} 点 {rms:.1f} cm')
        target_rows = sides if key in CROPS else rows
        target_rows.append((f'{text}　　　撮影　{credit}', [(f, None) for f in [*files, photo]]))
        per_route[line(key)].append(target_rows[-1])
        sources[key] = {**meta, 'image':'ref/'+meta['file'], 'sheet':'match-'+line(key)+'.jpg'}
    for route, pictures in per_route.items():
        assert pictures
        sheet(root/('match-'+route+'.jpg'), LINES[route][0]+'　／　実車との照合',
              ['変更前　屋根改修済み', '改修案', '実車　比較専用'], pictures, 700, 708,
              '写真の撮影位置から画角を推定。光、時刻、表示と編成番号は異なります。原画の出典は比較画面の撮影者名から開けます。')
    sheet(root/'private.jpg', f'前面の照合　／　7 仕様 {len(rows)} 方向',
          ['変更前　屋根改修済み', '改修案', '実車　比較専用'], rows, 520, 600,
          '写真から推定した画角で描画。撮影時の編成、表示、照明や背景は異なります。')
    sheet(root/'side.jpg', '乗務員室と客扉　／　4 仕様の側面',
          ['変更前　屋根改修済み', '改修案', '実車　比較専用'], sides, 860, 642,
          '実写の扉位置から側面のカメラを推定。線形や編成の長さ、番台、照明により見え方が変わります。')
    return sources


def pages(root, photos):
    views = {}

    def group(key, label, left, right, choices, headline):
        frames = []
        for name, title, old, new in choices:
            with Image.open(root/old) as a, Image.open(root/new) as b:
                assert a.size == b.size, (old, new)
                w, h = a.size
            frames.append(dict(name=name, title=title, a=old, b=new, w=w, h=h,
                               source=photos[name] if key == 'photo' else None))
        views[key] = dict(label=label, left=left, right=right, frames=frames, note=headline)

    def real(a, b):
        return [(asset+'/'+key, name+'　'+text, f'{a}/{route}/{key}.jpg', f'{b}/{route}/{key}.jpg')
                for route, (name, asset) in LINES.items() for key,text in GAME.items()]

    group('game', '実機', '旧版', '改修案', real('game-before', 'game-after'),
          'WebGPU 中画質 ／ エドワーズ。走行開始時は 116 km/h、9 枚目は追走視点。')
    refs = CAMS
    group('photo', '実車', '実車', '改修案',
          [(k, name, 'fit-'+k+'.png', f'after/{line(k)}/{k}.png') for k,name in refs.items()],
          '実車の写真からカメラの位置と向きを推定して描画。編成札や表示の内容はゲームの短縮編成に合わせています。')
    fits = [('photo_'+k, name, f'before/{line(k)}/{k}.png', f'after/{line(k)}/{k}.png') for k,name in refs.items()]
    for route, (name, _) in LINES.items():
        for key,title in DETAIL.items():
            file = f'{route}/{key}.png'
            if (root/'before'/file).is_file():
                fits.append((file, name+'　'+title, 'before/'+file, 'after/'+file))
    assert len(fits) == len(CAMS) + 59
    group('model', '造形', '旧版', '改修案', fits, f'Blender 5.2.3 ／ 写真照合に使った {len(CAMS)} 方向に車間、乗務員室、灯具などを加えた {len(fits)} 組。')
    group('ultra', '画質', '中', '最高', real('game-after','ultra'),
          'どちらも改修案。WebGPU で描画し、影や映り込みの違いを比較。')
    group('api', '描画方式', 'WebGPU', 'WebGL 2', real('game-after','webgl2'),
          'どちらも改修案の中画質。描画方式による反射や影の違いを確認できます。')
    proposed = [(folder+'/'+route+'/'+key, backend+'　'+LINES[route][0]+'　'+GAME[key],
                 f'{current}/{route}/{key}.jpg', f'{folder}/{route}/{key}.jpg')
                for folder,(backend,current) in PLANS.items()
                for route,keys in PLAN_VIEWS.items() for key in keys]
    group('plan', '照明案', '現行設定', '位置補正案', proposed,
          '同じ改修車両に対し、209 系の発光位置と客扉間隔、近郊形の先頭客扉の位置をブラウザ内でのみ仮調整。')
    group('pose', '後退', 'WebGPU', 'WebGL 2',
          [(car+k, label+'　'+v, f'poses-webgpu/{car}-{k}.jpg', f'poses-webgl2/{car}-{k}.jpg')
           for car,label in [('e231', '武蔵野線'), ('jr209', '房総色')] for k,v in POSES.items()],
          '編成を約 24 m 後退。実時間での試験なので左右のタイミングは異なります。')
    template = (TOOLS/'review.html').read_text()
    assert template.count('/*DATA*/') == 1
    data = json.dumps(views, ensure_ascii=False).replace('</', '<\\/')
    (root/'review.html').write_text(template.replace('/*DATA*/', data))
    print(sum(len(g['frames']) for g in views.values()), 'pairs')


if __name__ == '__main__':
    folder = sys.argv[1]
    work = Path(folder).resolve()
    if not work.is_relative_to(ROOT/'.devcontainer/data'):
        raise ValueError('Private sheets must stay in the ignored .devcontainer/data directory')
    real = references(work)
    detail_difference(work)
    if '--photos' not in sys.argv:
        verify(work)
        inspect_signals(work)
        game_sheet(work)
        pages(work, real)

"""Private Tobu model comparison inside .devcontainer/data/review.
Only game.jpg and lamps.jpg, made solely from validated game captures, may go in the repository.
Use models and python3 -I. The preparation of image crops is for measurement and comparison only.
"""
import gzip
import hashlib
import json
import math
import sys
from functools import lru_cache
from pathlib import Path
from statistics import median

from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageOps, ImageStat

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parents[3]
sys.path.insert(0, str(TOOLS))
sys.dont_write_bytecode = True
from clicks import frame

FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
RESAMPLE = Image.Resampling.LANCZOS
LINES = {
    '3': ('30000系 東上線', 'tobu30000'), '3i': ('30000系 伊勢崎線', 'tobu30000-isesaki'),
    '5': ('50000型 東上線', 'tobu50000'), '5i': ('50050型 伊勢崎線', 'tobu50000-isesaki'),
    '5t': ('50090型 TJライナー', 'tobu50000-tj'),
}
CAMS = {}
for route, pairs in [
        ('3', [('a47', '前照灯と貫通扉'), ('a46', '雨どいと肩'), ('a21', '尾灯と排障器'),
               ('a35', '正面と帯の切替'), ('sa35', '側面のビード、客扉と窓枠')]),
        ('3i', [('a18', '電気連結器と丸灯'), ('a08', '幌と前面の手掛け')]),
        ('5', [('b26', '窓と縁の厚み'), ('b32', '橙色と手掛け'), ('b21', '乗務員室'),
               ('sb26', '扉の厚みと窓枠')]),
        ('5i', [('e51', '標識灯と灯具'), ('e52', '標識灯の面とステップ'), ('e42', '灯具と側面のつながり'),
                ('se52', '一段下降の小窓と固定窓')]),
        ('5t', [('t35', '青・白・橙色の帯'), ('t25', 'ガラスと肩の丸み'), ('t33', '裾と胴受'),
                ('st35', '乗務員扉と青帯')])]:
    for key, name in pairs:
        CAMS[key] = LINES[route][0]+'　'+name
DETAIL = {'head': '正面', 'front34': '前方斜め', 'lower': '排障器と胴受', 'rear': '後尾の開口',
          'wings': '排障器の翼', 'interior': '計器覆い', 'flank': '中間車', 'prow': '先頭部の傾き', 'corner': '外板の折れ筋', 'roof': '屋根と風防の接続', 'cab': '先頭車の側面',
          'hatch': '貫通扉下部', 'screen': 'ガラスと仕切り', 'blade': 'ワイパー', 'lamp': '灯具', 'crew': '乗務員室',
          'step': '敷居', 'gap': 'ほろと転落防止板', 'jumper': 'ジャンパ線', 'windows': '窓枠と桟'}
TRACK = {'beam': '正面', 'head': '前面', 'screen': '運転台', 'lamp': '前照灯', 'coupler': '連結器',
         'corner': '側面と正面', 'gap': '車間', 'door': '客扉', 'tail': '後尾の全景', 'rear': '後尾の連結器',
         'crew': '乗務員扉', 'slots': '排障器の抜き', 'blade': 'ワイパー', 'upper': '屋根の手前', 'chase': '追走',
         'joint': '連結面', 'gangway': '渡り線', 'accessible': '後ろ寄りの客扉', 'red': '尾灯'}
GAME = {**{'dawn-'+k: '朝　'+v for k, v in TRACK.items()}, 'garage': '車庫',
        **{'night-'+k: '夜　'+TRACK[k] for k in ('head', 'screen', 'lamp', 'tail', 'door', 'gap', 'crew', 'chase', 'red')},
        **{'motion-'+str(i): '走行　'+str(i+1)+'/9' for i in range(9)}}
ALIGNED = {t+'-'+k: ('朝　' if t=='dawn' else '夜　')+TRACK[k]
           for t in ('dawn', 'night') for k in ('head', 'lamp', 'red', 'tail')}
ALIGNED.update({k: GAME[k] for k in ('night-door','night-gap')})
POSES = {'race': '後退', 'replay': '録画の再生', 'loop': 'ループ'}
LEDGER = {p['file'].split('.')[0]:p for p in json.loads((TOOLS/'ref/list.json').read_text())}


def line(k):
    return next(name for name, (label, _) in LINES.items() if CAMS[k].startswith(label))


def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def rgb(path):
    with Image.open(path) as im:
        return im.convert('RGB')


def garage_scale(ref, trial):
    """Estimate focal ratio, same camera centre and orientation.
    Fit image features within the central 60 percent of both axes.
    This is a diagnostic for a stale projection in an earlier trial.
    """
    def gray(file):
        with Image.open(file) as im:
            im.draft('RGB', (480, 270))
            return im.convert('L').resize((480, 270), Image.Resampling.BOX)

    target = gray(ref).crop((96, 54, 384, 216))
    source = gray(trial)

    def cost(k):
        affine = (k, 0, 240-144*k, 0, k, 135-81*k)
        pic = source.transform((288, 162), Image.Transform.AFFINE, affine, Image.Resampling.BILINEAR)
        return ImageStat.Stat(ImageChops.difference(pic, target)).mean[0]
    ratio = min((i/100 for i in range(35, 160)), key=cost)
    ratio = min((ratio+i/1000 for i in range(-10, 11)), key=cost)
    return ratio, round(cost(1.), 3), round(cost(ratio), 3)


def garage_trial(root):
    # The earlier check saved the fov field and world transform. A
    # stale projection can still draw a different field of view.
    for folder in ('game-before', 'game-after', 'ultra', 'webgl2'):
        for route in LINES:
            ref = root/folder/route
            trial = root.parent/'stripe-preview'/folder/route
            if not (trial/'previous.json').exists():
                continue

            def garage(path):
                frames = json.loads(path.read_text())['photos']
                return next(f for f in frames if f['file']=='garage.jpg')
            a, b = garage(ref/'shots.json'), garage(trial/'previous.json')
            if max(abs(x-y) for x,y in zip(a['camera'], b['camera'])) > 1e-10 or a['cars'] != b['cars']:
                print('different garage pose', folder, route)
                continue
            ratio, direct, fitted = garage_scale(ref/'garage.jpg', trial/'garage.jpg')
            fov = math.degrees(2*math.atan(math.tan(math.radians(a['fov'])/2)/ratio))
            print('garage previous', folder, route, 'field', b['fov'], 'estimated', round(fov, 2),
                  'ratio', round(ratio, 3), 'MAE', direct, fitted)


def glow_pixels(root):
    """Diagnostic only. Pixel positions are for the locked medium shots.
    JPEG, exposure, backend and the bloom kernel all affect these counts.
    """
    # Old 31612 emitted the saloon rendering through narrow seams in
    # the opaque doors. Keep entirely clear of the nominal window area.
    for folder in ('game-before', 'game-after', 'ultra', 'webgl2'):
        path = root/folder/'3/night-door.jpg'
        with Image.open(path) as original:
            assert original.size == (1920, 1080)
            luma = original.convert('L')
            counts = []
            for x0, x1 in ((724, 751), (975, 1002), (1233, 1260)):
                bins = luma.crop((x0, 221, x1, 506)).histogram()
                counts.append(sum(bins[128:]))
            print('31612 night door bright pixels', folder, counts)
    # 31612 upper waist band near the crew door. Silver paint chips
    # in this solid claret region were visible at 1:1 in the first
    # packed trial. The control images are not needed to check the fix.
    for group in ('game-after', 'ultra', 'webgl2'):
        for src in (root.parent/'stripe-preview', root):
            path = src/group/'3/dawn-door.jpg'
            if src!=root and not path.exists():
                continue
            with Image.open(path) as im:
                green = im.crop((1880, 611, 1914, 655)).getchannel('G')
                print('31612 waist green >=90 px', src.name, group, sum(green.histogram()[90:]))
    # Same new 51007, once with the preset and once with the proposed
    # luminous disc. Report an image displacement, not a lens dimension.
    for key in ('dawn-lamp', 'aligned-dawn-lamp'):
        with Image.open(root/'game-after'/f'5/{key}.jpg') as original:
            crop = original.crop((720, 480, 1350, 894)).convert('L')
            count, x, y = 0, 0, 0
            for i, val in enumerate(crop.tobytes()):
                if val < 248:
                    continue
                count += 1
                x += 720 + i % crop.width
                y += 480 + i // crop.width
            if count:
                print('51007 lamp bright pixels', key, count, 'centre px', round(x/count, 1), round(y/count, 1))
            else:
                print('51007 lamp: no pixels reached threshold', key)


def garage_brightness(root, route):
    # One car has a visible full-frame difference between backends.
    # Separate the silver car side from the unobstructed pavement.
    images = [rgb(root/mode/route/'garage.jpg').convert('L') for mode in ('game-after', 'webgl2')]
    delta = ImageChops.difference(*images)
    for name, rect in [('full', (0, 0, 1920, 1080)), ('sky', (0, 0, 1920, 155)),
                       ('body', (0, 409, 1200, 600)), ('ground', (0, 730, 1920, 1080))]:
        means = [round(ImageStat.Stat(im.crop(rect)).mean[0], 3) for im in [*images, delta]]
        print('garage', route, name, 'mean WebGPU, WebGL 2, absolute difference', *means)


def compare_pixels(images):
    # Preserve all originals. Compare the whole frame after a common
    # JPEG 1/8 decode to make a large difference easy to find for review.
    # Values in 8-bit display codes, not a material or exposure measurement.
    for folder in ('game-before', 'webgl2', 'ultra', 'aligned'):
        errors = []
        for (kind, route, file), image in images.items():
            if folder != kind:
                continue
            target = images['game-after', route, file]
            error = ImageStat.Stat(ImageChops.difference(target, image)).mean[0]
            errors.append((error, route, file))
        errors.sort()
        print('luma MAE vs medium', folder, len(errors), 'p50', round(median(e[0] for e in errors), 3),
              'p95', round(errors[(len(errors)*95-1)//100][0], 3),
              'worst', [(round(e, 3), r, f) for e, r, f in errors[-3:]])


def verify(root):
    downloads = {}
    images = {}
    for route, (_, asset) in LINES.items():
        gold = None
        for folder, api, quality in [('game-before', 'webgpu', 'medium'), ('game-after', 'webgpu', 'medium'),
                                     ('ultra', 'webgpu', 'ultra'), ('webgl2', 'webgl2', 'medium')]:
            base = root.parent/'base' if folder == 'game-before' else ROOT
            shots = json.loads((root/folder/route/'shots.json').read_text())
            assert (shots['api'], shots['quality']) == (api, quality)
            assert shots['sha256'] == digest(base/f'frontend/public/models/trains/{asset}.glb')
            sizes = downloads.setdefault(folder, {})
            delivered = shots['delivery']
            assert shots['sha256'] == delivered['hash']
            dist = base/'frontend/dist/models/trains'
            assert delivered['line'] == (dist/(asset+'.glb')).stat().st_size
            sizes[asset+'.glb'] = delivered['line']
            if delivered['common']:
                uri, length = delivered['uri'], delivered['common']
                assert length == (dist/uri).stat().st_size
                assert sizes.setdefault(uri, length) == length
            frames = {p['file']: p for p in shots['photos']}
            assert len(frames) == len(shots['photos'])
            keys = set(GAME)
            if folder == 'game-after':
                keys.update('aligned-'+k for k in ALIGNED)
            assert set(frames) == {k+'.jpg' for k in keys}
            gold = gold or frames
            for name, p in frames.items():
                file = root/folder/route/name
                assert digest(file) == p['sha256'], file
                with Image.open(file) as im:
                    assert im.size == (1920, 1080), file
                    im.draft('RGB', (240, 135))
                    thumb = im.convert('L').resize((240, 135), Image.Resampling.BOX)
                    lo, hi = thumb.getextrema()
                    assert hi > lo, ('constant frame', file)
                    kind = 'aligned' if name.startswith('aligned-') else folder
                    images[kind, route, name.removeprefix('aligned-')] = thumb
                assert len(p['camera']) == 16 and len(p['cars']) == 3
                assert all(len(m) == 16 for m in p['cars'])
                scale = 1/math.tan(p['fov']*math.pi/360)
                mat = p['projection']
                assert len(mat)==16 and mat[8:10]==[0, 0]
                assert abs(mat[5]-scale)<1e-12 and abs(mat[0]-scale*9/16)<1e-12, file
                name = name.removeprefix('aligned-')
                night = name.startswith('night-')
                assert p['tod'] == ('night' if night else 'dawn')
                assert p['lightLevel'] == (1 if night else .5 if name=='garage.jpg' else .6)
                assert p['interiors'] == [1.5 if night else 0]*3
                # Every paired frame uses the same world-space camera.
                assert max(abs(a - b) for a, b in zip(p['camera'], gold[name]['camera'])) < 1e-12, file
                # WebGPU and WebGL2 use different clip depths, so
                # compare the complete two rows used for screen x/y.
                assert max(abs(mat[i]-gold[name]['projection'][i])
                           for i in range(16) if i%4<2)<1e-12, file
                for key in ('phase', 'tod', 's', 'speed', 'fov', 'cars', 'lightLevel', 'interiors'):
                    assert p.get(key) == gold[name].get(key), (file, key)
            print(folder, route, shots['tris'], len(frames), 'hashes and positions matched')
    assert len(images) == 810
    compare_pixels(images)
    for route in LINES:
        garage_brightness(root, route)
    for name in ['game-after','ultra','webgl2']:
        assert downloads[name] == downloads['game-after']
    for name, files in downloads.items():
        base = root.parent/'base' if name == 'game-before' else ROOT
        dist = base/'frontend/dist/models/trains'
        packed = sum(len(gzip.compress((dist/path).read_bytes(), compresslevel=5, mtime=0)) for path in files)
        print(name, len(files), 'files including shared payloads,', sum(files.values()),
              'bytes, estimated gzip-5 bytes', packed)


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
    label(canvas, (margin, 30), '東武', 46, '#78d6ff')
    label(canvas, (margin+146, 33), title, 38)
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
            picture = ImageOps.pad(image, (width, height), RESAMPLE, color='#101c2b')
            canvas.paste(picture, (margin+j*(width+gap), y+40))
        y += height+79
    label(canvas, (margin, y-12), footer, 21, '#b6c6d8')
    canvas.save(path, quality=94, subsampling=0)


def game_sheet(root):
    rows = []
    for name, title, stem in [
            ('3', '30000系 東上線　走行時の先頭', 'motion-4'),
            ('3', '30000系 東上線　貫通扉とワイパー', 'dawn-screen'),
            ('3', '30000系 東上線　夜間の戸当たりと室内灯', 'night-door'),
            ('3i', '30000系 伊勢崎線　電気連結器と鋼枠', 'dawn-coupler'),
            ('3i', '30000系 伊勢崎線　車間の幌と渡り線', 'dawn-gap'),
            ('5', '50000型 東上線　前面と乗務員室', 'dawn-head'),
            ('5i', '50050型 伊勢崎線　前照灯と標識灯', 'dawn-lamp'),
            ('5i', '50050型 伊勢崎線　夜間の客扉', 'night-door'),
            ('5t', '50090型 TJライナー　貫通扉と帯', 'dawn-beam'),
            ('5t', '50090型 TJライナー　夜の後尾', 'night-tail')]:
        rows.append((title, [(root/d/name/(stem+'.jpg'), None) for d in ('game-before', 'game-after')]))
    sheet(root/'game.jpg', '先頭部と車間　／　ゲーム内比較', ['変更前　屋根改修済み', '改修案'], rows, 896, 504,
          'WebGPU　中画質　／　1920 × 1080　／　エドワーズ　　各組は同じカメラ、時刻、車両位置で撮影。')


def lamps_sheet(root):
    rows = []
    for route, key, note in [
            ('3', 'dawn-lamp', '30000系 東上線　角形の前照灯　　120 × 95 mm'),
            ('3i', 'night-lamp', '30000系 伊勢崎線　丸形の前照灯　　直径 89 mm'),
            ('3i', 'dawn-red', '30000系 伊勢崎線　尾灯　　130 × 87 mm'),
            ('5', 'dawn-lamp', '50000型 東上線　丸形の前照灯　　直径 95 mm'),
            ('5i', 'dawn-red', '50050型 伊勢崎線　尾灯　　128 × 71 mm'),
            ('5t', 'night-tail', '50090型 TJライナー　後尾から見た左右の尾灯')]:
        assert key in ALIGNED
        rows.append((note, [(root/'game-after'/route/(prefix+key+'.jpg'), None)
                            for prefix in ('', 'aligned-')]))
    sheet(root/'lamps.jpg', '改修車の灯具　／　発光位置と形の比較',
          ['現設定', '調整案　撮影時のみ適用'], rows, 768, 432,
          'WebGPU　中画質　／　左右で同じ車体と視点。寸法は右の発光面の推定値。ゲームへの適用は未実施。')


def references(root):
    sources = {}
    rows, sides = [], []
    sets = {route: [] for route in LINES}
    for key, text in CAMS.items():
        x, y, w, h = frame(key)
        meta = LEDGER[key.lstrip('s')]
        files = [root/d/line(key)/(key+'.png') for d in ('before','after')]
        target = rgb(files[1]).size
        assert rgb(files[0]).size == target
        photo = root/f'fit-{key}.png'
        with Image.open(root/'ref'/meta['file']) as image:
            assert list(image.size) == meta['size']
            assert x+w <= image.width and y+h <= image.height
            image.crop((x,y,x+w,y+h)).convert('RGB').resize(target, RESAMPLE).save(photo)
        credit = meta['author']+'　'+meta['license']
        target_rows = sides if key.startswith('s') else rows
        target_rows.append((f'{text}　　　撮影　{credit}', [(f, None) for f in [*files, photo]]))
        route = line(key)
        sets[route].append(target_rows[-1])
        sources[key] = {**meta, 'image':'ref/'+meta['file'], 'sheet': LINES[route][1]+'.jpg'}
    for route, views in sets.items():
        name, asset = LINES[route]
        sheet(root/(asset+'.jpg'), name+'　／　先頭と側面の照合',
              ['変更前　屋根改修済み', '改修案', '実車　比較専用'], views, 760, 910,
              '各行は同じ画角で比較。撮影時の路線名、編成の向き、車号、塗装、乗務員、照明や背景は異なります。')
    sheet(root/'private.jpg', '前面の照合　／　5 編成、15 枚の写真',
          ['変更前　屋根改修済み', '改修案', '実車　比較専用'], rows, 520, 600,
          '写真から推定した画角で描画。撮影時の編成、表示、照明や背景は異なります。')
    sheet(root/'side.jpg', '運転台と客扉　／　4 方向の側面',
          ['変更前　屋根改修済み', '改修案', '実車　比較専用'], sides, 860, 642,
          '正面と同じカメラで側面を比較。線形や編成の長さ、番台、照明により見え方が変わります。')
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
          '実車の写真からカメラの位置と向きを推定して描画。路線名、車号、塗装や年代は写真と異なる場合があります。')
    fits = [('photo_'+k, name, f'before/{line(k)}/{k}.png', f'after/{line(k)}/{k}.png') for k,name in refs.items()]
    for route, (name, _) in LINES.items():
        for key,title in DETAIL.items():
            file = f'{route}/{key}.png'
            if (root/'before'/file).is_file():
                fits.append((file, name+'　'+title, 'before/'+file, 'after/'+file))
    assert len(fits) == 61
    group('model', '造形', '旧版', '改修案', fits, 'Blender 5.2.3 ／ 正面と側面を写真から求めたカメラで照合。車間や乗務員室、灯具などを含めて計 61 組。')
    group('ultra', '画質', '中', '最高', real('game-after','ultra'),
          'どちらも改修案。WebGPU で描画し、影や映り込みの違いを比較。')
    group('api', '描画方式', 'WebGPU', 'WebGL 2', real('game-after','webgl2'),
          'どちらも改修案の中画質。描画方式による反射や影の違いを確認できます。')
    group('lamps', '灯火', '現設定', '位置調整案',
          [(asset+'/'+k, name+'　'+text, f'game-after/{route}/{k}.jpg',
            f'game-after/{route}/aligned-{k}.jpg')
           for route, (name, asset) in LINES.items() for k, text in ALIGNED.items()],
          '同じ改修案で比較。右はブラウザの計測中だけ灯具の位置・形と客室灯の高さを合わせたもの。ゲーム側は未変更。')
    group('pose', '後退', 'WebGPU', 'WebGL 2',
          [(asset+'-'+k, name+'　'+v, f'poses-webgpu/{asset}-{k}.jpg', f'poses-webgl2/{asset}-{k}.jpg')
           for name,asset in (LINES['3'], LINES['5']) for k,v in POSES.items()],
          '東上線仕様で約 24 m 後退。実時間での試験なので左右のタイミングは異なります。')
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
    glow_pixels(work)
    garage_trial(work)
    game_sheet(work)
    lamps_sheet(work)
    pages(work, references(work))

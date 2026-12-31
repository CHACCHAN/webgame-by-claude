"""Private Tobu model comparison inside .devcontainer/data/review.
Only game.jpg, made solely from validated in-game captures, may go in the repository.
Use models and python3 -I. The preparation of image crops is for measurement and comparison only.
"""
import hashlib
import json
import math
import sys
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parents[3]
sys.path.insert(0, str(TOOLS))
sys.dont_write_bytecode = True
from clicks import frame

FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
RESAMPLE = Image.Resampling.LANCZOS
LINES = {'8': ('80000系', 'tobu80000'), '9': ('90000系', 'tobu90000')}
CAMS = {'b00': '80000系　81505　貫通扉と帯', 'b01': '80000系　85503　排障器と連結器',
        'b02': '80000系　85502　窓枠', 'b03': '80000系　相手側の乗務員室',
        'b04': '80000系　81502　上端と銀色の折れ筋', 'b05': '80000系　81501　記念表示は省略',
        'b06': '80000系　利根運河橋梁　裾は一部見えません', 'b08': '80000系　85554　ガラスと表示器',
        'c00': '90000系　91003　灯具と青い外板', 'c01': '90000系　前面の角と腕金',
        'c02': '90000系　曲線を走る後尾', 'p78': '90000系　広角の裾と尾灯',
        'p173': '90000系　外板の傾斜', 'r002': '90000系　90001　貫通扉と排障器',
        'r005': '90000系　91001　正面の扉・手すり', 'r104': '90000系　斜め前',
        'sb04': '80000系　81502　乗務員扉', 'sb06': '80000系　客扉と帯',
        'sc00': '90000系　91003　先頭車の側面', 'sr002': '90000系　90001　乗務員室'}
DETAIL = {'head': '正面', 'front34': '前方斜め', 'lower': '排障器と胴受', 'rear': '後尾の開口',
          'wings': '排障器の翼', 'interior': '計器覆い', 'flank': '中間車', 'prow': '先頭部の傾き', 'corner': '外板の折れ筋', 'roof': '屋根と風防の接続', 'cab': '先頭車の側面',
          'screen': 'ガラスと仕切り', 'blade': 'ワイパー', 'lamp': '灯具', 'crew': '乗務員室',
          'step': '敷居', 'gap': 'ほろと転落防止板', 'jumper': 'ジャンパ線', 'windows': '窓枠と桟'}
TRACK = {'head': '前面', 'screen': '運転台', 'lamp': '前照灯', 'beam': '正面', 'coupler': '連結器',
         'corner': '側面と正面', 'gap': '車間', 'door': '客扉', 'tail': '後尾の全景', 'rear': '後尾の連結器',
         'crew': '乗務員扉', 'slots': '排障器の抜き', 'blade': 'ワイパー', 'upper': '屋根の手前', 'chase': '追走',
         'joint': '連結面', 'gangway': '渡り線', 'accessible': 'フリースペース脇の客扉'}
GAME = {'garage': '車庫', **{'dawn-'+k: '朝　'+v for k, v in TRACK.items()},
        **{'night-'+k: '夜　'+TRACK[k] for k in ('head', 'screen', 'lamp', 'tail', 'door', 'gap', 'crew', 'chase', 'accessible')},
        **{'motion-'+str(i): '走行　'+str(i+1)+'/9' for i in range(9)}}
POSES = {'race': '後退', 'replay': '録画の再生', 'loop': 'ループ'}
LEDGER = {p['file'].split('.')[0]:p for p in json.loads((TOOLS/'ref/list.json').read_text())}


def line(k):
    return next(name for name, (label, _) in LINES.items() if CAMS[k].startswith(label))


def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def rgb(path):
    with Image.open(path) as im:
        return im.convert('RGB')


def verify(root):
    for route, (_, asset) in LINES.items():
        gold = None
        for folder, api, quality in [('game-before', 'webgpu', 'medium'), ('game-after', 'webgpu', 'medium'),
                                     ('ultra', 'webgpu', 'ultra'), ('webgl2', 'webgl2', 'medium')]:
            base = root.parent/'base' if folder == 'game-before' else ROOT
            shots = json.loads((root/folder/route/'shots.json').read_text())
            assert (shots['api'], shots['quality']) == (api, quality)
            assert shots['sha256'] == digest(base/f'frontend/public/models/trains/{asset}.glb')
            frames = {p['file']: p for p in shots['photos']}
            assert set(frames) == {k+'.jpg' for k in GAME}
            gold = gold or frames
            for name, p in frames.items():
                file = root/folder/route/name
                assert digest(file) == p['sha256'], file
                with Image.open(file) as im:
                    assert im.size == (1920, 1080), file
                if name == 'night-door.jpg':
                    # Count bright pixels over the doorway, independently of the
                    # lights recorded by the game. The unlit comparison is optional.
                    def lit(path):
                        band = rgb(path).crop((0, 120, 1920, 600)).convert('L')
                        return sum(band.histogram()[90:]) / (1920 * 480)
                    old = root.parent/'unlit'/folder/route/name
                    share = lit(file)
                    print(folder, route, 'lit door band', share, 'previous', lit(old) if old.exists() else '-')
                    assert share > .01, file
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
                # Stationary or moving, each pair must use the same world-space camera.
                assert max(abs(a - b) for a, b in zip(p['camera'], gold[name]['camera'])) < 1e-12, file
                for key in ('phase', 'tod', 's', 'speed', 'fov', 'cars'):
                    assert p.get(key) == gold[name].get(key), (file, key)
            print(folder, route, shots['tris'], len(frames), 'hashes and positions matched')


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
            ('8', '80000系　走行時の先頭', 'motion-4'),
            ('8', '貫通扉とワイパー、ライトケース', 'dawn-screen'),
            ('8', '連結器と排障器', 'dawn-coupler'),
            ('8', '車間のほろと渡り線', 'dawn-gap'),
            ('9', '90000系　逆勾配と前面の扉', 'dawn-head'),
            ('9', '左右が別の白い排障器と胴受', 'dawn-coupler'),
            ('9', '車端の窓、号車表示と客扉の縁', 'dawn-accessible'),
            ('8', '夜の客扉と車内灯', 'night-door'),
            ('9', '夜の後尾　発光の位置はゲームの現行設定', 'night-tail')]:
        rows.append((title, [(root/d/name/(stem+'.jpg'), None) for d in ('game-before', 'game-after')]))
    sheet(root/'game.jpg', '先頭部と車間　／　ゲーム内比較', ['変更前　屋根改修済み', '改修案'], rows, 896, 504,
          'WebGPU　中画質　／　1920 × 1080　／　エドワーズ　　各組は同じカメラ、時刻、車両位置で撮影。')


def references(root):
    sources = {}
    rows, sides = [], []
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
        credit = meta['author']+'　'+meta['licence']
        target_rows = sides if key.startswith('s') else rows
        target_rows.append((f'{text}　　　撮影　{credit}', [(f, None) for f in [*files, photo]]))
        sources[key] = {**meta, 'image':'ref/'+meta['file']}
    sheet(root/'private.jpg', '前面の照合　／　2 形式 16 方向',
          ['変更前　屋根改修済み', '改修案', '実車　比較専用'], rows, 520, 600,
          '写真から推定した画角で描画。撮影時の編成、表示、照明や背景は異なります。')
    sheet(root/'side.jpg', '運転台と客扉　／　2 形式の側面',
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
          '実車の写真からカメラの位置と向きを推定して描画。行先表示は路線名。号車表示は実車編成での位置です。')
    fits = [('photo_'+k, name, f'before/{line(k)}/{k}.png', f'after/{line(k)}/{k}.png') for k,name in refs.items()]
    for route, (name, _) in LINES.items():
        for key,title in DETAIL.items():
            file = f'{route}/{key}.png'
            if (root/'before'/file).is_file():
                fits.append((file, name+'　'+title, 'before/'+file, 'after/'+file))
    assert len(fits) == 58
    group('model', '造形', '旧版', '改修案', fits, 'Blender 5.2.3 ／ 写真 16 枚との照合に使った正面と側面の 20 視野、車間、乗務員室、灯具など計 58 組。')
    group('ultra', '画質', '中', '最高', real('game-after','ultra'),
          'どちらも改修案。WebGPU で描画し、影や映り込みの違いを比較。')
    group('api', '描画方式', 'WebGPU', 'WebGL 2', real('game-after','webgl2'),
          'どちらも改修案の中画質。描画方式による反射や影の違いを確認できます。')
    group('pose', '後退', 'WebGPU', 'WebGL 2',
          [(asset+'-'+k, name+'　'+v, f'poses-webgpu/{asset}-{k}.jpg', f'poses-webgl2/{asset}-{k}.jpg')
           for name,asset in LINES.values() for k,v in POSES.items()],
          '編成を約 24 m 後退。実時間での試験なので左右のタイミングは異なります。')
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

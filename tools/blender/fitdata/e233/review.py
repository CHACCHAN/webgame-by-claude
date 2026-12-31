"""Private E233 model comparison inside .devcontainer/data/review.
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
from clicks import CROP, HEIGHT, SIDE_FRAME
from doors import inspect, crew

FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
RESAMPLE = Image.Resampling.LANCZOS
LINES = {'chuo': ('中央線', 'e233'), 'keihin': ('京浜東北線', 'e233-keihin'),
         'keiyo': ('京葉線', 'e233-keiyo'), 'saikyo': ('埼京線', 'e233-saikyo')}
CAMS = {'p00': '中央線 T35　前面と運行番号', 'p06': '中央線 T22　前面と乗務員室',
        'p08': '中央線 T23　ワイパー作動中', 'p01': '京浜東北線 113　排障器の切欠き',
        'p05': '京浜東北線 161　運行番号と編成札', 'p09': '京浜東北線 102　取っ手と裾',
        'p10': '京浜東北線 115　後尾の灯具', 'p02': '京葉線 F54　先頭の開口',
        'p07': '京葉線 514　屋根と風防', 'p03': '埼京線 119　斜め前',
        'p04': '埼京線 134　客扉と先頭', 'p11': '埼京線 108　尾灯とワイパー',
        's06': '中央線 T22　側窓と敷居', 's09': '京浜東北線 102　客扉',
        's02': '京葉線 F54　乗務員室の窓', 's04': '埼京線 134　乗務員扉と小窓'}
DETAIL = {'head': '正面', 'front34': '前方斜め', 'lower': '排障器と胴受', 'rear': '後尾の開口',
          'slots': '横穴と機器', 'corner': '外板の折れ筋', 'roof': '屋根と風防の接続', 'cab': '先頭車の側面',
          'screen': 'ガラスと仕切り', 'blade': 'ワイパー', 'lamp': '灯具', 'crew': '乗務員室',
          'step': '敷居', 'gap': 'ほろと転落防止板', 'jumper': 'ジャンパ線', 'windows': '窓枠と桟'}
TRACK = {'head': '前面', 'screen': '運転台', 'lamp': '前照灯', 'beam': '正面', 'coupler': '連結器',
         'corner': '側面と正面', 'gap': '車間', 'door': '客扉', 'tail': '後尾の全景', 'rear': '後尾の連結器',
         'crew': '乗務員扉', 'slots': '排障器の抜き', 'blade': 'ワイパー', 'upper': '屋根の手前', 'chase': '追走',
         'dt71': '電動車の台車', 'truck': '先頭台車', 'sensor': '検出器と乗務員ステップ',
         'return': '後位台車の検出器', 'boxes': '制御車の床下', 'motor': '変換装置の放熱口',
         'tank': '空気タンクと冷却器', 'pickup': '台枠と碍子', 'line': '集電装置', 'band': '腰帯の文字'}
GAME = {'garage': '車庫', **{'dawn-'+k: '朝　'+v for k, v in TRACK.items()},
        **{'night-'+k: '夜　'+TRACK[k] for k in ('head', 'screen', 'tail', 'door', 'gap', 'crew', 'chase', 'truck', 'pickup')},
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
                    with Image.open(file) as im:
                        seals,glass,extras,leaks = inspect(p,im,folder=='game-before')
                    print('seals',seals,'lit',glass,'detached',extras,'outside',leaks)
                    if folder!='game-before':
                        assert seals==[0,0,0] and leaks==[0,0],file
                if name=='night-crew.jpg':
                    with Image.open(file) as im:
                        leak = crew(p,im)
                    print(folder,route,'lit strip at crew door',leak)
                    if folder!='game-before':
                        assert not leak,file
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
    label(canvas, (margin, 30), 'E233 系', 46, '#78d6ff')
    label(canvas, (margin+210, 33), title, 38)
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
            ('chuo', '中央線　走行中の先頭車', 'motion-4'),
            ('chuo', '風防越しの運転台と上段の運行番号', 'dawn-screen'),
            ('keihin', '京浜東北線　外板の折れ筋・連結器・排障器', 'dawn-coupler'),
            ('keiyo', '京葉線　先頭の客扉と乗務員室', 'dawn-door'),
            ('saikyo', '埼京線　車間のほろ、保護板と配線', 'dawn-gap'),
            ('saikyo', '夜の客扉と車内灯', 'night-door'),
            ('saikyo', '夜の尾灯と表示器　発光の中心は調整前', 'night-tail')]:
        rows.append((title, [(root/d/name/(stem+'.jpg'), None) for d in ('game-before', 'game-after')]))
    sheet(root/'game.jpg', '先頭部と車間　／　ゲーム内比較', ['変更前　屋根改修済み', '改修案'], rows, 896, 504,
          'WebGPU　中画質　／　1920 × 1080　／　エドワーズ　　各組は同じカメラ、時刻、車両位置で撮影。')

    rows = []
    for name,title,stem in [
            ('chuo','中央線　DT71A の側ばりと軸箱','dawn-dt71'),
            ('keiyo','京葉線　TR255 と乗務員ステップ','dawn-truck'),
            ('keihin','京浜東北線　ブレーキと配線','dawn-sensor'),
            ('saikyo','埼京線　TR255A の検出器とケーブル','dawn-return'),
            ('chuo','中央線　運転台のある車の空気タンクと機器箱','dawn-boxes'),
            ('saikyo','埼京線　機器箱の並びの違い','dawn-boxes'),
            ('keiyo','京葉線　変換装置の格子','dawn-motor'),
            ('keihin','京浜東北線　PS33D のひじと舟体','dawn-line'),
            ('chuo','中央線　配線と左右の碍子','dawn-pickup')]:
        rows.append((title, [(root/d/name/(stem+'.jpg'), None) for d in ('game-before','game-after')]))
    sheet(root/'game-gear.jpg','走り装置と集電装置　／　ゲーム内比較', ['変更前　屋根改修済み','改修案'], rows, 896, 504,
          'WebGPU　中画質　／　1920 × 1080　／　エドワーズ　　配信モデルのすり面高さは 5.00 m。')


def references(root):
    sources = {}
    rows, sides = [], []
    for key, text in CAMS.items():
        if key in SIDE_FRAME:
            x, y, w, h = SIDE_FRAME[key]
        else:
            x, y, w, _ = CROP[key]
            h = HEIGHT[key]
        meta = LEDGER['p'+key[1:]]
        files = [root/d/line(key)/(key+'.png') for d in ('before','after')]
        target = rgb(files[1]).size
        assert rgb(files[0]).size == target
        photo = root/f'fit-{key}.png'
        with Image.open(root/'ref'/meta['file']) as image:
            assert list(image.size) == meta['size']
            assert x+w <= image.width and y+h <= image.height
            image.crop((x,y,x+w,y+h)).convert('RGB').resize(target, RESAMPLE).save(photo)
        credit = meta['author']+'　'+meta['licence']
        target_rows = sides if key in SIDE_FRAME else rows
        target_rows.append((f'{text}　　　撮影　{credit}', [(f, None) for f in [*files, photo]]))
        sources[key] = {**meta, 'image':'ref/'+meta['file']}
    sheet(root/'private.jpg', '前面の照合　／　4 路線 12 方向',
          ['変更前　屋根改修済み', '改修案', '実車　比較専用'], rows, 520, 600,
          '写真から推定した画角で描画。撮影時の編成、表示、照明や背景は異なります。')
    sheet(root/'side.jpg', '運転台と客扉　／　4 路線の側面',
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
          '実車の写真からカメラの位置と向きを推定して描画。編成札や表示の内容はゲームの短縮編成に合わせています。')
    fits = [('photo_'+k, name, f'before/{line(k)}/{k}.png', f'after/{line(k)}/{k}.png') for k,name in refs.items()]
    for route, (name, _) in LINES.items():
        for key,title in DETAIL.items():
            file = f'{route}/{key}.png'
            if (root/'before'/file).is_file():
                fits.append((file, name+'　'+title, 'before/'+file, 'after/'+file))
    assert len(fits) == 46
    group('model', '造形', '旧版', '改修案', fits, 'Blender 5.2.3 ／ 写真 12 枚との照合に使った正面と側面の 16 視野、車間、乗務員室、灯具など計 46 組。')
    group('ultra', '画質', '中', '最高', real('game-after','ultra'),
          'どちらも改修案。WebGPU で描画し、影や映り込みの違いを比較。')
    group('api', '描画方式', 'WebGPU', 'WebGL 2', real('game-after','webgl2'),
          'どちらも改修案の中画質。描画方式による反射や影の違いを確認できます。')
    group('pose', '後退', 'WebGPU', 'WebGL 2',
          [(k, v, f'poses-webgpu/e233-{k}.jpg', f'poses-webgl2/e233-{k}.jpg') for k,v in POSES.items()],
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

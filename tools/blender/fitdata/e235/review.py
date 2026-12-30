"""Private E235 model comparison inside .devcontainer/data/review.
Only game.jpg and game-gear.jpg, made solely from validated in-game captures, may go in the repository.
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
from clicks import CROP, STRIP
from doors import beyond_seal, seals

FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
RESAMPLE = Image.Resampling.LANCZOS
LINES = {'yamanote': ('山手線', 'e235'), 'sobu': ('横須賀・総武快速線', 'e235-sobu'),
         'chuosobu': ('中央・総武緩行線', 'e235-chuosobu')}
CAMS = {
    'p11': ('山手線　窓枠とワイパー', 2570), 'p07': ('山手線　光学ユニットと下端', 2600),
    'p13': ('F-35　二段電連', 1455), 'p15': ('J-10　電連のない側', 2340),
    'p05': ('山手線　上から見た正面', 1150), 'p01': ('山手線　先頭の開口', 1870),
    'p04': ('山手線　後尾の窓と尾灯', 824), 'p19': ('F-05　電連の奥行き', 1900),
}
DETAIL = {'head': '正面', 'front34': '前方斜め', 'skirt': 'スカートと連結器', 'match_head': '正面遠景',
          'match34': '側面と正面', 'jr': '乗務員室', 'sign': '側面の表示', 'match_sobu': '青帯',
          'glass': 'ガラスと仕切り', 'blade': 'ワイパー', 'cells': '灯具', 'shelf': '裾の溝',
          'step': '敷居', 'gap': 'ほろと転落防止板', 'jumper': 'ジャンパ線', 'windows': '磨いた窓枠',
          'end': '前照灯と乗務員室', 'electric': '二段電連'}
TRACK = {'head': '前面', 'screen': '運転台', 'lamp': '前照灯', 'beam': '正面', 'coupler': '連結器',
         'corner': '側面と正面', 'gap': '車間', 'door': '客扉', 'tail': '後尾の全景', 'rear': '後尾の連結器',
         'upper': '屋根の手前', 'chase': '追走', 'dt80': '動力台車', 'truck': '先頭台車',
         'sensor': '軸箱とケーブル', 'motor': 'モハの電機品', 'boxes': 'クハの機器', 'tank': '動力車の反対側',
         'pickup': '上から見た集電装置', 'line': '横から見た集電装置'}
GAME = {'garage': '車庫', **{'dawn-'+k: '朝　'+v for k, v in TRACK.items()},
        **{'night-'+k: '夜　'+TRACK[k] for k in ('head', 'screen', 'tail', 'door', 'gap', 'chase', 'truck', 'pickup')},
        **{'motion-'+str(i): '走行　'+str(i+1)+'/9' for i in range(9)}}
POSES = {'race': '後退', 'replay': '録画の再生', 'loop': 'ループ'}
LEDGER = {p['file'].split('.')[0]:p for p in json.loads((TOOLS/'ref/list.json').read_text())}


GEAR = {Path(p['file']).stem:p for p in json.loads((TOOLS/'gear/ref/list.json').read_text())
        if Path(p['file']).stem != 'g04'}
assert len(GEAR) == 17


def line(k):
    return 'sobu' if k in ('p13', 'p15', 'p19', 'g01') or k[:-1] in ('tc1','td1','m1') else 'yamanote'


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
                    with Image.open(file) as door:
                        bars, glass = seals(p, door)
                        leaks = beyond_seal(p,door)
                    print(folder, route, 'bright at seals', bars, 'lit panes', glass, 'outside', leaks)
                    if folder != 'game-before':
                        assert not any(bars+leaks), (file,bars,leaks)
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
                # Backend-dependent rounding at world coordinates near 2 km (occasionally one ULP).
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
    label(canvas, (margin, 30), 'E235 系', 46, '#78d6ff')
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
            ('yamanote', '山手線　朝の走行と先頭部', 'motion-4'),
            ('yamanote', '風防越しの運転台、ゴム枠とワイパー', 'dawn-screen'),
            ('sobu', '横須賀・総武快速線　F-35 の後尾と二段電連', 'dawn-rear'),
            ('yamanote', '車間のほろ、転落防止板とジャンパ線', 'dawn-gap'),
            ('chuosobu', '中央・総武緩行線　窓の縁と客扉の敷居', 'dawn-door'),
            ('sobu', '夜の客扉と車内灯', 'night-door'),
            ('sobu', '夜の尾灯と表示器', 'night-tail')]:
        rows.append((title, [(root/d/name/(stem+'.jpg'), None) for d in ('game-before', 'game-after')]))
    sheet(root/'game.jpg', '先頭部と車間　／　ゲーム内比較', ['変更前　v3.9.0', '改修案'], rows, 896, 504,
          'WebGPU　中画質　／　1920 × 1080　／　エドワーズ　　各組は同じカメラ、時刻、車両位置で撮影。')

    rows = []
    for name, title, stem in [
            ('yamanote', '山手線　モハの動力台車と軸ばね', 'dawn-dt80'),
            ('sobu', '横須賀・総武快速線　先頭台車と左右のヨーダンパ', 'dawn-truck'),
            ('chuosobu', '中央・総武緩行線　端のリンクを回り込むケーブル', 'dawn-sensor'),
            ('sobu', '先頭車の床下機器', 'dawn-boxes'),
            ('yamanote', '冷却用の格子と変換装置', 'dawn-motor'),
            ('yamanote', '反対側のタンクと吊り帯', 'dawn-tank'),
            ('yamanote', 'PS33H のひじと舟体', 'dawn-line'),
            ('sobu', '台枠、碍子と平衡棒', 'dawn-pickup')]:
        rows.append((title, [(root/d/name/(stem+'.jpg'), None) for d in ('game-before', 'game-after')]))
    sheet(root/'game-gear.jpg', '走り装置と集電装置　／　ゲーム内比較', ['変更前　v3.9.0', '改修案'], rows, 896, 504,
          'WebGPU　中画質　／　1920 × 1080　／　エドワーズ　　配信モデルのすり面高さは 5.00 m。')


SCAN = {'crew': '乗務員扉と手すり', 'sill': '客扉とステップ', 'window': '大窓の桟と枠',
        'end': '車端側の小窓', 'joint': '車間の保護板、ほろと配線', 'arch': '先頭車横の全景'}


def references(root):
    sources = {}
    for kind in ['face', 'side']:
        rows = []
        keys = list(CAMS) if kind == 'face' else ['strip_'+k for k in SCAN]
        if kind == 'side':
            # The dimension check below bounds this known 111 MP scan. Decode only once.
            Image.MAX_IMAGE_PIXELS = 115_000_000
            strip = Image.open(root/'ref/strip.jpg')
            assert strip.size == (27208,4096)
        for key in keys:
            if kind == 'face':
                text, h = CAMS[key]
                x, y, w, _ = CROP[key]
                meta = LEDGER[key]
                image = Image.open(root/'ref'/meta['file'])
            else:
                text = SCAN[key[6:]]
                x, y, w, h = STRIP[key[6:]]
                meta, image = LEDGER['strip'], strip
            assert list(image.size) == meta['size']
            files = [root/d/line(key)/(key+'.png') for d in ('before','after')]
            target = rgb(files[1]).size
            assert rgb(files[0]).size == target
            photo = root/f'fit-{key}.png'
            image.crop((x,y,x+w,y+h)).convert('RGB').resize(target, RESAMPLE).save(photo)
            credit = meta['author']+'　'+meta['licence']
            rows.append((f'{text}　　　撮影　{credit}', [(f, None) for f in [*files, photo]]))
            sources[key] = {**meta, 'image':'ref/'+meta['file']}
        face = kind == 'face'
        if not face:
            strip.close()
        sheet(root/('private.jpg' if face else 'side.jpg'), '正面の照合' if face else '側面の照合',
              ['変更前　v3.9.0', '改修案', '実車　比較専用'], rows, 520, 600 if face else 490,
              '写真から推定した画角で描画。編成番号、時刻、乗務員と背景は異なります。' if face else
              '連続走査の写真に対し、縦と横を独立に校正した平行投影。奥まった箇所では高さの見え方が異なります。')
    for close in (True, False):
        rows = []
        for key,meta in GEAR.items():
            if key.startswith('g') != close:
                continue
            files = [root/d/line(key)/(key+'.png') for d in ('before','after')]
            target = rgb(files[1]).size
            assert rgb(files[0]).size == target
            photo = root/f'fit-{key}.png'
            with Image.open(root/'ref'/meta['file']) as image:
                assert list(image.size) == meta['size']
                image.convert('RGB').resize(target, RESAMPLE).save(photo)
            text = meta['title']+'　　'+meta['author']+'　'+meta['licence']
            rows.append((text, [(f, None) for f in [*files,photo]]))
            sources[key] = {**meta, 'image':'ref/'+meta['file']}
        sheet(root/('gear.jpg' if close else 'underfloor.jpg'),
              '台車と集電装置' if close else '床下機器と屋根',
              ['変更前　v3.9.0', '改修案', '実車　比較専用'], rows, 680, 456 if close else 213,
              '推定したカメラで比較。最後の写真はすり面が約 4.51 m、モデルは 5 m。' if close else
              '軸距と冷房装置高さを基準にした平行投影。編成番号と隣の車両、架線の高さは異なります。')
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
    refs = {**{k:v[0] for k,v in CAMS.items()}, **{'strip_'+k:v for k,v in SCAN.items()},
            **{k:m['title'] for k,m in GEAR.items()}}
    sources05 = photos['g05']
    photos['g05pose'] = sources05
    group('photo', '実車', '実車', '改修案',
          [(k, name, 'fit-'+k+'.png', f'after/{line(k)}/{k}.png') for k,name in refs.items()] +
          [('g05pose','PS33H　写真の推定すり面高さ 4.512 mでの試算（配信外）','fit-g05.png','pose/g05.png')],
          '正面と機器の接写は推定カメラで照合。走査写真は縦横を別々に合わせた平行投影。実機はすり面 5 m の固定姿勢です。')
    fits = [('photo_'+k, name, f'before/{line(k)}/{k}.png', f'after/{line(k)}/{k}.png') for k,name in refs.items()]
    for route, (name, _) in LINES.items():
        for key,title in DETAIL.items():
            file = f'{route}/{key}.png'
            if (root/'before'/file).is_file():
                fits.append((file, name+'　'+title, 'before/'+file, 'after/'+file))
    assert len(fits) == 58
    group('model', '造形', '旧版', '改修案', fits, 'Blender 5.2.3 ／ 正面の 8 方向、側面の 6 区間、台車・床下と屋根の 17 方向に加えて近接・全景。')
    group('ultra', '画質', '中', '最高', real('game-after','ultra'),
          'どちらも改修案。WebGPU で描画し、影や映り込みの違いを比較。')
    group('api', '描画方式', 'WebGPU', 'WebGL 2', real('game-after','webgl2'),
          'どちらも改修案の中画質。描画方式による反射や影の違いを確認できます。')
    group('pose', '後退', 'WebGPU', 'WebGL 2',
          [(k, v, f'poses-webgpu/e235-{k}.jpg', f'poses-webgl2/e235-{k}.jpg') for k,v in POSES.items()],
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

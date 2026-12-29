"""Private Keikyu model comparison inside .devcontainer/data/review.
Only game.jpg and lamps.jpg (made solely from validated in-game captures) go in the repository.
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
from clicks import frame, HARDWARE
from sides import CARS

FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
RESAMPLE = Image.Resampling.LANCZOS
LINES = {'k': ('新1000形 1次車', 'keikyu1000')}
CAMS = {'k00': '1001編成　前面の分割', 'k01': '上の表示器と灯具',
        'k03': '1001編成　扉と風防の縁', 'k04': '駅構内で見た裾の傾き',
        'k05': '更新前の上部表示と乗務員扉', 'k06': '先頭の連結器まわり',
        'k07': '近距離から見た前面', 'k08': '1016　更新前の表示とワイパーカバー',
        'k09': 'アルミ車　左の編成', 'k11': '1001編成　貫通扉と腰の灯具',
        'k12': '正面のガラスと上部の丸み', 'k13': '1001編成　扉と外板の継ぎ目',
        'k14': '1009編成　排障器', 'k15': '平和島　動作中のワイパーと格納位置',
        'sk00': '1001編成　乗務員扉', 'sk04': 'ホーム側の扉',
        'sk05': '乗務員室と戸袋窓', 'sk07': '側板の巻き込み', 'sk12': '屋根と窓の帯'}
CAMS.update({'c1017a': 'デハ1017 海側　先頭の車号', 'c1018a': 'サハ1018 海側　中間の窓割り',
             'c1401a': 'デハ1401 海側　戸口と窓', 'c1401b': 'デハ1401 山側　車椅子表示',
             'c1404a': 'デハ1404 海側　後尾の車号', 'c1404b': 'デハ1404 山側　乗務員室'})
CAMS.update({'c1023a': 'サハ1023 海側　集電装置と配管', 'c1024a': 'デハ1024 海側　車体と床下の向き'})
CAMS.update({'bg00': '1009　主制御装置の山側', 'bg01': '補助電源装置　8両用',
             'bg02': 'SL-22　電動空気圧縮機', 'bg03': '1009　TH-2100AM台車'})
GEAR = {
        'radio': '乗務員室の上', 'vent': '屋根の排気装置',
        'cu': '冷房装置と取付座', 'guide': '整流板とファン',
        'pan': 'パンタグラフの腕と集電舟', 'wire': '高圧配管と端部の引き回し',
        'motor': '動力台車と排障器', 'springs': '軸箱とコイルばね',
        'bracket': '空気ばねとボルスタアンカー', 'power': '制御機器と配線',
        'battery': '蓄電池と補助電源', 'equipment': '最後尾の床下機器',
}
DETAIL = {'head': '正面', 'front34': '前方斜め', 'screen': 'ガラスと仕切り', 'driver': '運転台と計器覆い',
          'pilot': '排障器と胴受', 'cover': 'ワイパーカバー', 'number': '車両番号と貫通扉', 'under': '連結器の裏',
          'tail': '後尾のカバー', 'lamp': '前照灯', 'step': '敷居', 'windows': '窓枠と桟',
          'crew': '乗務員室', 'gap': 'ほろと転落防止板', 'jumper': 'ジャンパ線',
          'roof': '屋根と風防の接続', 'flank': '中間車', 'rear': '後尾の連結器'}
TRACK = {'head': '前面', 'screen': '運転台', 'lamp': '前照灯', 'beam': '正面', 'coupler': '連結器',
         'corner': '側面と正面', 'gap': '車間', 'door': '客扉', 'tail': '後尾の全景', 'rear': '後尾の連結器',
         'crew': '乗務員扉', 'slots': 'カバーの開口', 'low': '尾灯と通過標識灯', 'upper': '屋根と上の丸み',
         'chase': '追走', 'joint': '連結面', 'gangway': '渡り線', 'window': '固定窓と車号'}
DETAIL.update(GEAR)
TRACK.update(GEAR)
GAME = {'garage': '車庫', **{'dawn-'+k: '朝　'+v for k, v in TRACK.items()},
        **{'night-'+k: '夜　'+TRACK[k] for k in ('head', 'screen', 'lamp', 'tail', 'door', 'gap', 'crew', 'chase', 'low', 'slots', 'window')},
        **{'motion-'+str(i): '走行　'+str(i+1)+'/9' for i in range(9)}}
TEST_LAMPS = dict(head='前面', lamp='左前照灯', tail='最後尾', window='客室の窓', crew='乗務員扉')
TEST_LAMPS.update({'nose-lamp':'右前照灯の奥行き','red-lamp':'尾灯と通過標識灯'})
LAMP_VIEWS = {time+'-'+k:label+'　'+name for time,label in (('dawn','朝'),('night','夜'))
              for k,name in TEST_LAMPS.items()}
POSES = {'race': '後退', 'replay': '録画の再生', 'loop': 'ループ'}
LEDGER = {p['file'].split('.')[0]:p for p in json.loads((TOOLS/'ref/list.json').read_text())}


def line(k):
    assert k in CAMS
    return 'k'


def digest(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def rgb(path):
    with Image.open(path) as im:
        return im.convert('RGB')


def verify(root):
    for route, (_, asset) in LINES.items():
        gold = None
        for folder, api, quality in [('game-before', 'webgpu', 'medium'), ('game-after', 'webgpu', 'medium'),
                                     ('ultra', 'webgpu', 'ultra'), ('webgl2', 'webgl2', 'medium'),
                                     ('current', 'webgpu','medium'), ('proposal','webgpu','medium')]:
            base = root.parent/'base' if folder == 'game-before' else ROOT
            shots = json.loads((root/folder/route/'shots.json').read_text())
            assert (shots['api'], shots['quality']) == (api, quality)
            assert shots['sha256'] == digest(base/f'frontend/public/models/trains/{asset}.glb')
            frames = {p['file']: p for p in shots['photos']}
            if folder in ('current','proposal'):
                assert shots['check'] == folder and len(shots['lenses']['bands'])==3
                assert set(frames) == {k+'.jpg' for k in LAMP_VIEWS} | {'garage.jpg','dawn-chase.jpg','night-chase.jpg'}
                if folder=='current':
                    for name in frames.keys() & gold.keys():
                        for k in ('camera','fov','cars','s','speed','tod'):
                            assert frames[name].get(k)==gold[name].get(k), (folder,name,k)
                    gold=frames
            else:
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
    label(canvas, (margin, 30), '京急', 46, '#78d6ff')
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
    for title, stem in [
            ('斜め前から見たガラスと非常扉', 'dawn-corner'),
            ('表示幕と乗務員室', 'dawn-screen'),
            ('「1000」の開口と奥のワイパー', 'dawn-slots'),
            ('排障器と電気連結器', 'dawn-coupler'),
            ('乗務員扉と窓の形', 'dawn-crew'),
            ('固定窓と中央の桟', 'dawn-window'),
            ('転落防止板と渡り線', 'dawn-gap'),
            ('屋根上の枠と排気装置', 'dawn-radio'),
            ('冷房装置の金網と取付座', 'dawn-cu'),
            ('碍子と集電舟', 'dawn-pan'),
            ('軸箱とコイルばね', 'dawn-springs'),
            ('制御装置と配線', 'dawn-power'),
            ('夜の客扉と車内灯', 'night-door'),
            ('夜の後尾　ゲームの現行発光位置', 'night-tail')]:
        rows.append((title, [(root/d/'k'/(stem+'.jpg'), None) for d in ('game-before', 'game-after')]))
    sheet(root/'game.jpg', '新1000形 1次車　／　ゲーム内比較', ['変更前　屋根改修済み', '改修案'], rows, 896, 504,
          'WebGPU　中画質　／　1920 × 1080　／　エドワーズ　　各組は同じカメラ、時刻、車両位置で撮影。')


def lamp_sheet(root):
    rows = []
    for key in ('dawn-nose-lamp', 'dawn-red-lamp', 'night-head', 'night-red-lamp', 'night-tail', 'night-window'):
        paths = [(root/d/'k'/(key+'.jpg'), None) for d in ('current', 'proposal')]
        rows.append((LAMP_VIEWS[key], paths))
    sheet(root/'lamps.jpg', '新1000形 1次車　／　灯火の位置と窓の範囲',
          ['改修車　現行の発光設定', '改修車　計測位置での点灯試験'], rows, 832, 468,
          '同じ車体で比較。右の設定は撮影用ページのみ。尾灯の発光は現行の仕様に従い片側1枚で表現。')


def references(root):
    sources = {}
    rows, sides, profiles, hardware = [], [], [], []
    for key, text in CAMS.items():
        meta = LEDGER[key.lstrip('s')]
        x, y, w, h = (0, 0, *meta['size']) if key in CARS else frame(key)
        files = [root/d/line(key)/(key+'.png') for d in ('before','after')]
        target = rgb(files[1]).size
        assert rgb(files[0]).size == target
        photo = root/f'fit-{key}.png'
        with Image.open(root/'ref'/meta['file']) as image:
            assert list(image.size) == meta['size']
            assert x+w <= image.width and y+h <= image.height
            image.crop((x,y,x+w,y+h)).convert('RGB').resize(target, RESAMPLE).save(photo)
        credit = meta['author']+'　'+meta['licence']
        target_rows = hardware if key in HARDWARE else profiles if key in CARS else sides if key.startswith('s') else rows
        target_rows.append((f'{text}　　　撮影　{credit}', [(f, None) for f in [*files, photo]]))
        sources[key] = {**meta, 'image':'ref/'+meta['file']}
    sheet(root/'private.jpg', '前面の照合　／　1 次車 14 方向',
          ['変更前　屋根改修済み', '改修案', '実車　比較専用'], rows, 520, 600,
          '写真から推定した画角で描画。撮影時の編成、表示、照明や背景は異なります。')
    sheet(root/'side.jpg', '運転台と客扉　／　5 方向',
          ['変更前　屋根改修済み', '改修案', '実車　比較専用'], sides, 860, 642,
          '正面と同じカメラで側面を比較。線形や編成の長さ、番台、照明により見え方が変わります。')
    sheet(root/'profiles.jpg', '両側の側板　／　車軸と扉を基準にした比較',
          ['変更前　屋根改修済み', '改修案', '実車　計測専用'], profiles, 1120, 371,
          '車軸間隔と扉の高さから縦横の縮尺を別々に推定。先頭・中間・後尾を1001・1002・1008で代表しています。')
    sheet(root/'hardware.jpg', '台車と床下の機器　／　山側からの比較',
          ['変更前　屋根改修済み', '改修案', '実車　計測専用'], hardware, 930, 491,
          '箱の幅と軸間距離から推定した画角。撮影の高さ、反対側の路盤、装置の取付位置は推定です。')
    return sources


def pages(root, photos):
    views = {}
    overlays = json.loads((root/'check/measurements.json').read_text())
    assert len(overlays) == 14

    def group(key, label, left, right, choices, headline):
        frames = []
        for name, title, old, new in choices:
            with Image.open(root/old) as a, Image.open(root/new) as b:
                assert a.size == b.size, (old, new)
                w, h = a.size
            frames.append(dict(name=name, title=title, a=old, b=new, w=w, h=h,
                               source=photos[name] if key == 'photo' else None,
                               marks=overlays.get(name.removeprefix('photo_')) if key in ('photo','model') else None))
        views[key] = dict(label=label, left=left, right=right, frames=frames, note=headline)

    def real(a, b):
        return [(asset+'/'+key, name+'　'+text, f'{a}/{route}/{key}.jpg', f'{b}/{route}/{key}.jpg')
                for route, (name, asset) in LINES.items() for key,text in GAME.items()]

    group('game', '実機', '旧版', '改修案', real('game-before', 'game-after'),
          'WebGPU 中画質 ／ エドワーズ。走行開始時は 116 km/h、9 枚目は追走視点。')
    refs = CAMS
    group('photo', '実車', '実車', '改修案',
          [(k, name, 'fit-'+k+'.png', f'after/{line(k)}/{k}.png') for k,name in refs.items()],
          '14 枚の写真からカメラを推定。真横の 8 枚は車軸間隔と戸口の高さを基にした平行投影です。床下の4枚は外形から推定した画角。行先表示は路線名。前面と幕は更新前を基準にしました。')
    fits = [('photo_'+k, name, f'before/{line(k)}/{k}.png', f'after/{line(k)}/{k}.png') for k,name in refs.items()]
    for route, (name, _) in LINES.items():
        for key,title in DETAIL.items():
            file = f'{route}/{key}.png'
            if (root/'before'/file).is_file():
                fits.append((file, name+'　'+title, 'before/'+file, 'after/'+file))
    assert len(fits) == 61
    group('model', '造形', '旧版', '改修案', fits, 'Blender 5.2.3 ／ 写真 14 枚に合わせた正面と側面の 19 視野、真横 8 枚、床下 4 枚と乗務員室、灯具など計 61 組。')
    group('ultra', '画質', '中', '最高', real('game-after','ultra'),
          'どちらも改修案。WebGPU で描画し、影や映り込みの違いを比較。')
    group('api', '描画方式', 'WebGPU', 'WebGL 2', real('game-after','webgl2'),
          'どちらも改修案の中画質。描画方式による反射や影の違いを確認できます。')
    group('lamp', '灯火案', '現行設定', '計測位置',
          [(asset+'/'+k, name+'　'+text, f'current/{route}/{k}.jpg', f'proposal/{route}/{k}.jpg')
           for route,(name,asset) in LINES.items() for k,text in LAMP_VIEWS.items()],
          '同一の改修案の車両、WebGPU 中画質。右だけ検査中のページ内で灯火位置・寸法と窓の発光範囲を変更。ゲームの設定は変更していません。')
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
    lamp_sheet(work)
    pages(work, references(work))

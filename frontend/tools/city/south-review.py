"""Validate and assemble the south-side captures made with city-look.cjs.

From frontend in models, see docs/realism/koshu/README.md. Optional private
measurements are never read when exporting the game-only plates.
"""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

DOC = Path(__file__).resolve().parents[3] / 'docs/realism'
SOURCE = '出典：国土交通省 PLATEAU（https://www.mlit.go.jp/plateau/）・国土地理院 標高タイルを加工して作成 ／ © OpenStreetMap contributors'
CLOCK = 1798099792


def read_capture(folder, views, width, height, backend, hours=('night', 'dawn'), detail=1):
    data = {}
    running = None
    for text in (folder/'capture.log').read_text().splitlines():
        if text.startswith('the town stands after'):
            running = text.split()[-1]
        if not text.startswith(('night ', 'dawn ', 'rain ')):
            continue
        hour, label, info = text.split(' ', 2)
        name = f'{hour}-{label}'
        assert running == backend and name not in data, name
        obj = json.loads(info)
        assert obj['detail'] == detail and obj['clock'] == CLOCK and not obj['errors'] and not obj['streetErrors'], name
        assert obj['size'] == [width, height] and obj['hour'] == hour, name
        assert obj['near'] and obj['far'] and ((obj['lamps'] > 0) == (hour != 'dawn')), name
        file = folder/(name+'.jpg')
        assert hashlib.sha256(file.read_bytes()).hexdigest() == obj['sha256'], file
        with Image.open(file) as im:
            assert im.size == (width, height), name
        data[name] = obj
    required = set()
    for label, eye, aim, camera in views:
        direction = np.array(aim, float) - np.array(eye, float)
        for hour in hours:
            key = f'{hour}-{label}'
            required.add(key)
            meta = data[key]
            assert meta['fov'] == camera['fov'], key
            assert np.allclose(meta['view'][12:15], np.array(eye, float), atol=.005, rtol=0), key
            assert np.allclose(-np.array(meta['view'][8:11]), direction/np.linalg.norm(direction), atol=.0001, rtol=0), key
    assert set(data) == required, str(folder)
    return data


def compare(root, tag, photo=False, backend='webgpu', rain=False):
    file = 'koshu-photo.json' if photo else 'koshu.json'
    views = json.loads((DOC/'views'/file).read_text())
    paths = ('photo-old', 'photo-'+tag) if photo else ('before', tag)
    if rain:
        paths = 'rain-old', 'rain-'+tag
    hours = ('rain',) if rain else ('night', 'dawn')
    ref, sample = [read_capture(root/folder, views, 1280, 960 if photo else 720, api, hours, 2 if rain else 1)
                   for folder, api in zip(paths, ('webgpu', backend))]
    for key in sample:
        for field in ('view', 'size', 'fov', 'hour', 'clock'):
            assert sample[key][field] == ref[key][field], (key, field)
    print(paths, len(sample), 'matched views')
    return sample


def check_colour(root, tag):
    # On the footbridge, one patch well inside each outer lane, plus
    # two inner lanes and both pavements as controls. R-G is measured
    # on the final JPEG, in code values, never recovered as albedo.
    centres = [(199, 805), (1159, 723), (604, 746), (906, 719), (111, 668), (1161, 587)]
    for hour in ('night', 'dawn'):
        samples = []
        for folder in ('photo-old', 'photo-'+tag):
            with Image.open(root/folder/f'{hour}-overpass.jpg') as im:
                red = np.asarray(im, dtype=np.int16)
                shift = red[:, :, 0] - red[:, :, 1]
                samples.append(np.array([np.median(shift[y-10:y+10, x-15:x+15]) for x, y in centres]))
        change = samples[1] - samples[0]
        print('overpass', hour, 'median R-G, old / new, sides then controls', *samples)
        assert np.min(change[:2]) > 12, change
        assert np.max(abs(change[2:])) < 9, change


def plate(root, tag, number, title, views, dest, total):
    # No reference pictures. Keep the two frames at the same scale and
    # include the credit on each exported plate.
    fonts = Path('/usr/share/fonts/opentype/noto')
    def font(size, weight='Regular'):
        return ImageFont.truetype(str(fonts/f'NotoSansCJK-{weight}.ttc'), size=size)
    def pad(rgb):
        return tuple(bytes.fromhex(rgb))
    w, gutter, margin = 896, 12, 32
    h = round(w * (3/4 if views[0][0] else 9/16))
    canvas = Image.new('RGB', (2*w + 2*margin + gutter, 150 + len(views)*(h+55) + 59), pad('151c24'))
    pen = ImageDraw.Draw(canvas)
    pen.text((margin, 13), title, font=font(40, 'Bold'), fill=pad('f1f3ef'))
    pen.text((canvas.width-margin, 24), f'新宿 ｜ 甲州街道     {number} / {total:02}', font=font(26), anchor='rt', fill=pad('a6bfc9'))
    for i, label in enumerate(['改修前', '改修後']):
        x = margin + i*(w + gutter)
        pen.rectangle((x, 87, x+5, 117), fill=pad('96a9b0' if i == 0 else '6cd7b6'))
        pen.text((x+19, 79), label, font=font(26, 'Bold'), fill=pad('d9e4e7'))
    for row, (photo, angle, text) in enumerate(views):
        y = 141 + row*(h+55)
        pair = ('photo-old', 'photo-'+tag) if photo else ('before', tag)
        if angle.startswith('rain-'):
            pair = 'rain-old', 'rain-'+tag
        for side, folder in enumerate(pair):
            frame = Image.open(root/folder/(angle+'.jpg')).convert('RGB')
            assert abs(frame.width/frame.height - w/h) < 0.001
            canvas.paste(frame.resize((w, h), Image.Resampling.LANCZOS), (margin+side*(w+gutter), y))
        pen.text((margin, y+h+4), text, font=font(21), fill=pad('b4c8ce'))
    pen.text((margin, canvas.height-53), SOURCE, font=font(19), fill=pad('c3ced6'))
    canvas.save(dest, quality=94, subsampling=0, optimize=True)


def main():
    parser = argparse.ArgumentParser(__doc__)
    parser.add_argument('root', type=Path)
    parser.add_argument('tag')
    parser.add_argument('--plates', type=Path)
    parser.add_argument('--backend', choices=['webgpu', 'webgl2'], default='webgpu')
    parser.add_argument('--rain', action='store_true')
    args = parser.parse_args()
    root, tag = args.root, args.tag
    routes = compare(root, tag, False, args.backend)
    photos = compare(root, tag, True, args.backend)
    assert len(routes) + len(photos) == 40
    check_colour(root, tag)
    if args.rain:
        assert args.backend == 'webgpu'
        rain = compare(root, tag, rain=True)
        assert len(rain) == 11
    total = 3 if args.rain else 2
    if args.plates:
        args.plates.mkdir(parents=True, exist_ok=True)
        plate(root, tag, '01', '南口駅舎と向かいのバス乗場', [
            (True, 'night-gate', '南口　切妻の吹き抜けと改札、駅名の取付枠'),
            (True, 'night-counter', 'バス乗場　上階の明かりと折り返す階段'),
        ], args.plates/'south-station.jpg', total)
        plate(root, tag, '02', '甲州街道の車窓', [
            (False, 'dawn-eastbound', '東行き　南口駅舎を左に見ながら、橋の頂点へ'),
            (False, 'night-westbound', '西行き　左のガラス越しに見える乗継階'),
        ], args.plates/'koshu-road.jpg', total)
        if args.rain:
            plate(root, tag, '03', '雨の甲州街道', [
                (False, 'rain-eastbound', '高画質　バス通行帯から南口と街路灯を見る'),
                (False, 'rain-westbound', '高画質　反対車線から見えるバス乗場と路面'),
            ], args.plates/'koshu-rain.jpg', total)


if __name__ == '__main__':
    main()

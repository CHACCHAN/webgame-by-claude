"""Check what lights at Yotsuya from the registered driver and walker views.

In models from frontend: python3 -I tools/city/signal-image.py DIR [...]
where each DIR contains city-look's capture.log and images. Use --extra
when amber, red and go are present as well. Use --split with the
registered Yotsuya split views instead of the close signal set.
With frames taken before the south kerb was lowered, add --before-verge.
"""
import argparse
from hashlib import sha256
import json
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageStat


def project(q, point):
    m = q['view']

    def dot(k):
        return sum((v - m[12 + i]) * m[k + i] for i, v in enumerate(point))

    f = 360 / math.tan(math.radians(q['fov']) / 2) / -dot(8)
    x, y = 640 + dot(0) * f, 360 - dot(4) * f
    assert f > 0 and 0 < x < 1280 and 0 < y < 720
    return x, y


def lamps(q, image, pedestrian, before_verge=False):
    # Centres taken from the game tile, verified in signal-heads.ts.
    angle = (138 if pedestrian else 70) * math.pi / 128
    walk_y = 35.9263 if before_verge else 35.8763
    x, y, z = (507.4214, walk_y, 1413.516) if pedestrian else (504.2485, 38.779, 1408.5139)
    centres = [(0, -.185), (0, .185)] if pedestrian else [(-.36, 0), (0, 0), (.36, 0)]
    return patches(q, image, x, y, z, angle, centres)


def patches(q, image, x, y, z, angle, centres):
    for u, h in centres:
        # The central 100 mm square also checked in citySignalHeads.test.ts.
        polygon = [project(q, (x + math.cos(angle) * (u + a), y + h + b, z - math.sin(angle) * (u + a)))
                   for a, b in [(-.05, -.05), (.05, -.05), (.05, .05), (-.05, .05)]]
        mask = Image.new('L', image.size)
        ImageDraw.Draw(mask).polygon(polygon, 255)
        yield tuple(round(v, 1) for v in ImageStat.Stat(image, mask).mean)


def gaps(directory, q):
    # Sample the former 15 mm slit in three places. Even in the old
    # case a backing plate can hide the sky at this angle.
    angle = 70 * math.pi / 128
    c, s = math.cos(angle), math.sin(angle)
    hits = []
    with Image.open(directory / 'dawn-floor.jpg') as image:
        for start in (-.195, .165, .52):
            count = 0
            for k in range(11):
                for f in (-.018, -.015, -.012):
                    u = start + .003 * k
                    x, y = project(q, (504.2485 + c * u + s * f, 38.574, 1408.5139 - s * u + c * f))
                    r, g, b = image.getpixel((int(x), int(y)))
                    count += b > 170 and b - r > 30
            hits.append(count)
    return hits


def check(directory, extra, before_verge):
    vehicle = {'close', 'three', 'five', 'eight', 'fifteen', 'thirty'}
    walkway = {'walk', 'cross', 'far'}
    lights = {f'{time}-{name}': (1798099792, name in walkway, int(name in walkway))
              for name in vehicle | walkway for time in ('dawn', 'night')}
    if extra:
        lights.update({'dawn-amber': (1798099846, False, 1), 'dawn-red': (1798099863, False, 2),
                       'dawn-go': (1798099863, True, 0)})
    sky = None
    for row in (directory / 'capture.log').read_text().splitlines():
        if not row.startswith(('night ', 'dawn ')):
            continue
        time, name, data = row.split(' ', 2)
        key = f'{time}-{name}'
        if key == 'dawn-floor':
            q = json.loads(data)
            assert sha256((directory / (key + '.jpg')).read_bytes()).hexdigest() == q['sha256']
            sky = sum(gaps(directory, q))
            print(directory.name, 'sky', sky, 'of 99')
        if key not in lights:
            continue
        clock, walking, active = lights.pop(key)
        q = json.loads(data)
        assert q['hour'] == time and q['clock'] == clock and q['detail'] == 3 and q['size'] == [1280, 720]
        assert not q['errors'] and not q['streetErrors']
        path = directory / (key + '.jpg')
        assert sha256(path.read_bytes()).hexdigest() == q['sha256'], path
        with Image.open(path) as image:
            rgb = list(lamps(q, image, walking, before_verge))
        r, g, b = rgb[active]
        hue = min(g, b) - r if active == 0 else r - max(g, b) if walking or active == 2 else min(r, g) - b
        contrast = max(r, g, b) - max(max(light) for i, light in enumerate(rgb) if i != active)
        print(directory.name, key, 'hue', round(hue, 1), 'contrast', round(contrast, 1), rgb)
        assert hue > 0 and contrast > 40, key
    assert not lights, sorted(lights)
    assert sky is not None and (not extra or not sky)


def split(directory):
    # From the simultaneous urban crossing and the close view of the
    # centre post. Both vehicle heads follow controller 345, phase 0.
    views = {'front': (1798099792, 0), 'nose': (1798099792, 0), 'dual': (1798099863, 2),
             'amber': (1798099846, 1), 'marker': (1798099792, 0)}
    needed = {f'{when}-{v}' for v in views for when in ('dawn', 'night')}
    for row in (directory / 'capture.log').read_text().splitlines():
        if not row.startswith(('night ', 'dawn ')):
            continue
        when, name, data = row.split(' ', 2)
        key = f'{when}-{name}'
        if key not in needed:
            continue
        needed.remove(key)
        q = json.loads(data)
        clock, active = views[name]
        assert q['hour'] == when and q['clock'] == clock and q['detail'] == 3 and q['size'] == [1280, 720]
        assert not q['errors'] and not q['streetErrors']
        path = directory / (key + '.jpg')
        assert sha256(path.read_bytes()).hexdigest() == q['sha256'], path
        with Image.open(path) as image:
            if name == 'marker':
                a = math.atan2(1, -.25)
                samples = {'post': list(patches(q, image, 511.08 + .154 * math.sin(a), 32.83,
                                               1394.47 + .154 * math.cos(a), a, [(0, .526), (0, .84)]))}
            else:
                a = 74 * math.pi / 128
                samples = {'median': list(patches(q, image, 509.27475, 38.50074, 1392.01220,
                                                 a, [(-.36, 0), (0, 0), (.36, 0)]))}
                if name != 'amber':
                    samples['left'] = list(lamps(q, image, False))
        for head, rgb in samples.items():
            r, g, b = rgb[active]
            hue = (min(r, g) - b if head == 'post' or active == 1 else
                   min(g, b) - r if active == 0 else r - max(g, b))
            contrast = max(r, g, b) - max(max(light) for i, light in enumerate(rgb) if i != active)
            print(directory.name, key, head, 'hue', round(hue, 1), 'contrast', round(contrast, 1), rgb)
            assert hue > 0 and contrast > 40, (key, head)
    assert not needed, sorted(needed)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument('--extra', action='store_true')
    modes.add_argument('--split', action='store_true')
    parser.add_argument('--before-verge', action='store_true')
    parser.add_argument('directories', nargs='+', type=Path)
    args = parser.parse_args()
    for root in args.directories:
        if args.split:
            split(root)
        else:
            check(root, args.extra, args.before_verge)

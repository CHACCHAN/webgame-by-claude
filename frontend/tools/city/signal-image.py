"""Check what lights at Yotsuya from the registered driver and walker views.

In models from frontend: python3 -I tools/city/signal-image.py DIR [...]
where each DIR contains city-look's capture.log and images. Use --extra
when amber, red and go are present as well.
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


def lamps(q, image, pedestrian):
    # Centres taken from the game tile, verified in signal-heads.ts.
    angle = (138 if pedestrian else 70) * math.pi / 128
    x, y, z = (507.4214, 35.9263, 1413.516) if pedestrian else (504.2485, 38.779, 1408.5139)
    centres = [(0, -.185), (0, .185)] if pedestrian else [(-.36, 0), (0, 0), (.36, 0)]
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


def check(directory, extra):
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
            rgb = list(lamps(q, image, walking))
        r, g, b = rgb[active]
        hue = min(g, b) - r if active == 0 else r - max(g, b) if walking or active == 2 else min(r, g) - b
        contrast = max(r, g, b) - max(max(light) for i, light in enumerate(rgb) if i != active)
        print(directory.name, key, 'hue', round(hue, 1), 'contrast', round(contrast, 1), rgb)
        assert hue > 0 and contrast > 40, key
    assert not lights, sorted(lights)
    assert sky is not None and (not extra or not sky)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--extra', action='store_true')
    parser.add_argument('directories', nargs='+', type=Path)
    args = parser.parse_args()
    for root in args.directories:
        check(root, args.extra)

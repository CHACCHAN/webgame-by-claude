"""Check the direction plates, arrows, prohibition rims and unlit display.

In models from frontend, python3 -I tools/city/gyoen-display-view.py DIR [...]
where each DIR contains city-look's capture.log and JPGs. With --before,
sample the same points without requiring the signs to be there. Display
values are 8-bit channel means or differences, not photometric units.
"""
import argparse
from hashlib import sha256
import json
import math
from pathlib import Path
import runpy

import numpy as np
from PIL import Image


kerb = runpy.run_path(str(Path(__file__).with_name('yotsuya-curb-view.py')))
sample, project = kerb['sample'], kerb['project']


def over(u, h):
    c = 1 / math.hypot(1, .242)
    # Centre of the lettering on the three west-facing signs.
    return 475.334 + (.242 * u - .604) * c, h, 1394 + (u + .242 * .604) * c


def around(x, h, z, depth):
    def position(u, v):
        return x + (4 * depth - u) / math.sqrt(17), h + v, z + (-depth - 4 * u) / math.sqrt(17)
    return position


def arrows(frame, image):
    result = []
    for u, centre in [(-2.994, .195), (.178, 0), (3.215, 0), (6.558, -.215)]:
        xs = np.linspace(-.026, .026, 7) + u + centre
        ys = np.linspace(38.206, 38.371, 11)
        bright = sample(frame, image, over, xs, ys)
        dark = sample(frame, image, over, np.r_[xs - .141, xs + .141], ys)
        result.append(np.median(bright.mean(axis=1)) - np.median(dark.mean(axis=1)))
    return result


def ink(frame, image):
    # Record the weakest contrast in the group of characters at
    # each destination. The station plate has the colours reversed.
    result = []
    for u, v, width, height, n in [(-3.49 + .549, .152, 1.48, .303, 5),
                                   (1.924 - 1.108, .127, 1.519, .474, 3),
                                   (1.924 + 1.108, .127, 1.519, .474, 3),
                                   (6.711 - .455, .137, 1.443, .444, 3)]:
        contrast = []
        for i in range(n):
            xs = u - width / 2 + (i + np.linspace(.04, .96, 33)) * width / n
            ys = 39.624 + v + np.linspace(-.46, .46, 33) * height
            rgb = sample(frame, image, over, xs, ys)
            a, b = np.percentile(rgb.mean(axis=1), [10, 90])
            contrast.append(b - a)
        result.append(min(contrast))
    return result


ISLAND = [(478.19, 1402.04), (482.30, 1400.43)]


def gaps(frame, name):
    # Measure the two horizontal gaps to the near leg from both
    # incoming lanes, with the widest radius of its concrete foot
    # at every height. A positive gap separates the silhouettes.
    result = []
    for h in [37.17, 36.206, 35.44]:
        def bounds(x, z, r, d):
            pos = around(x, h, z, d)
            return sorted(project(frame, pos(u, 0))[0] for u in (-r, r))

        left, right = [bounds(x, z, .321, .147) for x, z in ISLAND]
        pole = bounds(482.57, 1400.96, .14, 0)
        result.extend([pole[0] - left[1], right[0] - pole[1]])
    print(name, 'projected gaps px', np.round(result, 1))
    assert min(result) > 1


def roman(frame, image):
    result = []
    for u, base, width, height in [(-3.49 + .565, -.277, 1.556, .196),
                                   (1.924 - 1.108, -.316, 1.459, .197),
                                   (1.924 + 1.108, -.316, 1.459, .197),
                                   (6.711 - .466, -.316, 1.433, .197)]:
        xs = np.linspace(u - width / 2, u + width / 2, 151)
        ys = 39.624 + base + np.linspace(0, height, 19)
        rgb = sample(frame, image, over, xs, ys)
        a, b = np.percentile(rgb.mean(axis=1), [10, 90])
        result.append(b - a)
    return result


def rims(frame, image, island):
    centres = ISLAND if island else [(476.90, 1412.52)]
    radius = .321 if island else .404
    heights = [37.17, 36.206, 35.44] if island else [38.31, 37.16, 36.226]
    result = []
    for x, z in centres:
        for i, h in enumerate(heights):
            pos = around(x, h, z, .147)
            cells = []
            for a in np.linspace(0, math.tau, 72, endpoint=False):
                u, v = math.cos(a), math.sin(a)
                r = radius * .91 / (1 if i < 2 else max(abs(u), abs(v)))
                cells.append(pos(r * u, r * v))
            rgb = sample(frame, image, lambda j, _: cells[j], range(len(cells)), [0])
            result.append(np.median(rgb[:, 0] - np.maximum(rgb[:, 1], rgb[:, 2])))
    return result


def verge(frame, image):
    # Median rim colour did not catch the lower left corner of this
    # sign behind the hedge. Inspect the four sides separately. At the
    # furthest viewpoint the whole square is just 15 pixels across.
    pos = around(476.90, 36.226, 1412.52, .147)
    r = .404 * .91
    side = np.linspace(-r, r, 51)
    result = []
    for xs, ys in [([-r], side), ([r], side), (side, [-r]), (side, [r])]:
        rgb = sample(frame, image, pos, xs, ys)
        red = rgb[:, 0] - np.maximum(rgb[:, 1], rgb[:, 2])
        result.append(np.mean(red > 8) * 100)
    return result


def display(frame, image):
    face = around(475.86, 39.52, 1413.14, .918)
    # Inactive amber and red lenses either side of the upper bank.
    lenses = []
    for u in [.96, 2.82]:
        rgb = sample(frame, image, face, u + np.linspace(-.084, .084, 15), .302 + np.linspace(-.084, .084, 15))
        lenses.append(np.median(rgb[:, 0]))
    mat = around(475.86, 39.52, 1413.14, .86)
    rgb = sample(frame, image, mat, np.linspace(1.28, 2.5, 55), np.linspace(-.44, .44, 41))
    return [*lenses, np.median(rgb[:, 0]), np.percentile(rgb.mean(axis=1), 95)]


def survey(name):
    # The reference crops have different aspect ratios. Use the
    # vertical field of view, with the principal point at the centre.
    # Locations read from the photographs, independent of the raster
    # measurements above. The two cameras were themselves fitted to
    # the scene, so these are residuals and not survey uncertainties.
    if name == 'guide':
        w, h = 595, 330
        points = [(over(-3.49, 39.624), 144, 160), (over(1.924, 39.624), 290, 159),
                  (over(6.711, 39.624), 437, 158), (over(-2.994, 38.506), 143, 190),
                  (over(.178, 38.506), 248, 187), (over(3.215, 38.506), 331, 187),
                  (over(6.558, 38.506), 438, 187)]
    else:
        w, h = 1200, 802
        face = around(475.86, 39.52, 1413.14, .856)
        points = [(face(1.89, .025), 423, 266), ((477.15, 39.085, 1401.78), 667, 267),
                  ((473.25, 39.085, 1386.12), 1155, 282), (over(6.711, 39.624), 754, 257),
                  (over(1.924, 39.624), 877, 263), (over(-3.49, 39.624), 1022, 269)]
    return w, h, points


def compare(frame, name):
    w, h, points = survey(name)
    residuals = []
    for p, u, v in points:
        x, y = project(frame, p)
        dx, dy = (x - 640) * h / 720 + w / 2 - u, y * h / 720 - v
        residuals.append(math.hypot(dx, dy))
    print(name, 'px', np.round(residuals, 1), 'rms', round(np.sqrt(np.mean(np.square(residuals))), 1))
    assert max(residuals) < (12 if name == 'guide' else 40)


def check(folder, before):
    methods = {
        'far': [arrows], 'mouth': [arrows], 'exit': [arrows],
        'guide': [arrows, ink, roman], 'boards': [arrows, ink, roman],
        'slope': [verge], 'approach': [verge], 'ramps': [verge],
        'notice': [rims, display, verge], 'bikes': [rims], 'align': [verge],
    }
    wanted = {f'{hour}-{name}' for hour in ('dawn', 'night') for name in methods}
    for line in (folder / 'capture.log').read_text().splitlines():
        if not line.startswith(('dawn ', 'night ')):
            continue
        hour, name, data = line.split(' ', 2)
        if name not in methods:
            continue
        key = f'{hour}-{name}'
        wanted.remove(key)
        q = json.loads(data)
        source = folder / (key + '.jpg')
        assert q['sha256'] == sha256(source.read_bytes()).hexdigest() and not q['errors'] and not q['streetErrors']
        assert q['hour'] == hour and q['detail'] == 3 and q['clock'] == 1798099792
        with Image.open(source) as image:
            assert image.size == (1280, 720)
            if name in ('guide', 'align') and hour == 'dawn':
                compare(q, name)
            if name in ('slope', 'approach', 'ramps', 'align', 'bikes') and hour == 'dawn':
                gaps(q, name)
            for method in methods[name]:
                values = method(q, image, name == 'bikes') if method == rims else method(q, image)
                print(folder.name, key, method.__name__, np.round(values, 1))
                if before:
                    continue
                if method == display:
                    assert min(values[:2]) - values[2] > 3 and values[2] < 100 and values[3] < 120
                elif method == verge:
                    assert min(values) > (90 if name == 'notice' else 60)
                else:
                    assert min(values) > 5
    assert not wanted, sorted(wanted)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--before', action='store_true')
    parser.add_argument('folders', nargs='+', type=Path)
    args = parser.parse_args()
    for directory in args.folders:
        check(directory, args.before)

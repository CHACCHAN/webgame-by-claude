"""Check the visible stripes, station sign and regulatory plates at Yotsuya.

In models from frontend, python3 -I tools/city/yotsuya-curb-view.py DIR [...]
where each DIR contains city-look's capture.log and JPGs. With --before,
sample the same points without requiring the new markings to be there.
All comparisons use 8-bit display values, not incident light levels.
"""
import argparse
from hashlib import sha256
import json
import math
from pathlib import Path
import runpy

import numpy as np
from PIL import Image


project = runpy.run_path(str(Path(__file__).with_name('signal-image.py')))['project']


def sample(frame, image, position, across, heights):
    rows = []
    for u in across:
        for v in heights:
            x, y = project(frame, position(u, v))
            rows.append(image.getpixel((int(x), int(y))))
    return np.array(rows, dtype=float)


def zebra(frame, image):
    # Roof view. The slope over these 8 m has little effect on the
    # projection. Stay well inside the white stripes and the gaps.
    angle = 122 / 128 * math.pi
    dx, dz = -math.cos(angle), math.sin(angle)

    def position(u, v):
        return 487.90 + dx * u - dz * v, 32.5, 1385.04 + dz * u + dx * v

    series = []
    for i in range(-8, 9):
        rgb = sample(frame, image, position, [.45 * i + q for q in (-.08, 0, .08)], np.linspace(-.85, .85, 13))
        series.append(np.median(rgb.mean(axis=1)))
    # For the seven inner stripes take the brighter of the neighbouring
    # gaps, so a gap in the shade can never flatter the comparison.
    return [v - max(series[max(i - 1, 1)], series[min(i + 1, 15)]) for i, v in enumerate(series) if i % 2 == 0]


def sign(frame, image):
    # At the plate in yotsuyaCurb.ts, sample the arrow and the blue
    # field on both sides of it, then the five boxes with characters.
    fx, fz = 4 / math.sqrt(17), 1 / math.sqrt(17)

    def position(u, v):
        return 494.42 + fz * (4.39 + u) + fx * .22, 37.64 + v, 1385.37 - fx * (4.39 + u) + fz * .22

    heights = np.linspace(-.32, -.04, 15)
    arrow = sample(frame, image, position, np.linspace(1.16, 1.30, 11), heights)
    field = sample(frame, image, position, [1.033, 1.06, 1.084, 1.37, 1.389, 1.402], heights)
    ink = []
    for i in range(5):
        u = -.695 + i * .328
        rgb = sample(frame, image, position, np.linspace(u, u + .30, 25), np.linspace(.005, .315, 25))
        bottom, top = np.percentile(rgb.mean(axis=1), [10, 90])
        ink.append(top - bottom)
    return np.median(arrow.mean(axis=1)) - np.median(field.mean(axis=1)), ink


def discs(frame, image):
    # Measure the red rims around the three restrictions on the same post.
    fx, fz = 4 / math.sqrt(17), 1 / math.sqrt(17)

    def position(u, v):
        return 481.70 + fz * u + fx * .122, 32.688 + v, 1382.80 - fx * u + fz * .122

    rims = []
    for h in [3.98, 3.11, 2.11]:
        rgb = np.vstack([sample(frame, image, position, [.272 * math.cos(t)], [h + .272 * math.sin(t)])
                         for t in np.linspace(0, 2 * math.pi, 48, endpoint=False)])
        rims.append(np.median(rgb[:, 0] - rgb[:, 1]))
    return rims


def check(folder, before):
    methods = {'above': zebra, 'guide': sign, 'paving': discs}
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
            result = methods[name](q, image)
        if name == 'guide':
            arrow, ink = result
            print(folder.name, key, 'arrow', round(arrow, 1), 'ink', np.round(ink, 1))
            if not before:
                assert arrow > 10 and min(ink) > 5
        else:
            print(folder.name, key, 'white' if name == 'above' else 'red', np.round(result, 1))
            if not before:
                assert min(result) > 5
    assert not wanted, sorted(wanted)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--before', action='store_true')
    parser.add_argument('folders', nargs='+', type=Path)
    args = parser.parse_args()
    for directory in args.folders:
        check(directory, args.before)

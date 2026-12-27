"""Bright areas on car 31612, left side. Input: game.cjs --reflections.

Project the station and height limits from parts/tobu30000_body.py and
tobu30000_roof.py onto the same image for all three readings. No game
materials or lighting settings are modified by this script.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw


# Plane x, lower and upper y, rear and front z (leading cab coordinates,
# metres). Do not include door posts in the lower body and window samples.
PATCHES = {
    'letterboard': (1.385, 3.05, 3.28, -6.30, -.72),
    'window': (1.363, 2.05, 2.84, -5.72, -3.92),
    'stripe': (1.385, 1.67, 1.81, -6.30, -3.17),
    'panel': (1.385, 1.10, 1.54, -6.30, -3.17),
    'cooler': (.83, 3.73, 3.84, -.91, 1.40),
}


def mask(size, matrix, x, low, high, back, front):
    polygon = []
    for y, z in ((low, back), (low, front), (high, front), (high, back)):
        u, v, _, w = matrix @ [x, y, z, 1]
        assert w > 0 and max(abs(u), abs(v)) < w
        polygon.append((round((1+u/w)*size[0]/2-.5), round((1-v/w)*size[1]/2-.5)))
    area = Image.new('1', size)
    ImageDraw.Draw(area).polygon(polygon, 1)
    return np.asarray(area)


def measure(root, reference):
    stem = root/'30000'
    log = json.loads((stem/'reflections.json').read_text())
    assert log['id'] == 'tobu30000'
    assert log['settings'] == dict(quality='ultra', surfaceDetail=3, shadowMapSize=4096,
                                    pixelRatio=1, course='edwards', timeOfDay='dawn')
    reads = {}
    for label in ('normal', 'without', 'restored'):
        cam = log['cameras'][label]
        assert cam['fov'] == 66 and cam['backend'] == reference['backend']
        np.testing.assert_allclose(cam['matrix'], reference['matrix'], atol=1e-6, rtol=0)
        with Image.open(stem/f'edwards-dawn-detail-{label}.png') as im:
            assert im.size == (1920, 1080)
            reads[label] = np.asarray(im.convert('L'), dtype=float)
    print(root.name, 'pixels, mean and % >=240 for normal / without / restored, mean abs return difference')
    matrix = np.array(reference['matrix']).reshape(4, 4).T
    for name, plane in PATCHES.items():
        area = mask((1920, 1080), matrix, *plane)
        a, b, c = [x[area] for x in reads.values()]
        assert len(a) >= 100
        print(f'{name:12s} {len(a):5d}', *[f'{p.mean():6.2f} {100*(p >= 240).mean():6.2f}%' for p in (a, b, c)],
              f'{abs(a-c).mean():.2f}')


if __name__ == '__main__':
    if len(sys.argv) < 2:
        raise SystemExit('usage: reflections.py CAPTURE_DIR [CAPTURE_DIR ...]')
    paths = [Path(arg) for arg in sys.argv[1:]]
    first = json.loads((paths[0]/'30000'/'reflections.json').read_text())['cameras']['normal']
    for path in paths:
        measure(path, first)

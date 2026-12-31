"""Car 31612. Input: game.cjs --reflections or --chase-light.

Project the station and height limits from parts/tobu30000_body.py and
tobu30000_roof.py onto the same image for all three readings. No game
materials or lighting settings are modified by this script.
"""
import json
import argparse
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


def band(frame):
    # 40 columns of plain sheet below the seam in the chase image.
    # Average across the screen before measuring the row modulation.
    strip = frame[989:1069, 940:980]
    row = strip.mean(axis=1)
    residual = row[5:-5]-np.convolve(row, np.ones(11)/11, 'valid')
    return row.mean(), np.sqrt(np.mean(residual**2)), residual


def rings(reads):
    normal = band(reads['normal'])[2]
    print('blank panel, mean, RMS after subtracting the 11-row mean, RMS change from normal')
    for label, frame in reads.items():
        mean, rms, residual = band(frame)
        print(f'{label:12s} {mean:6.2f} {rms:5.2f} {np.sqrt(np.mean((residual-normal)**2)):5.2f}')


def measure(root, reference, chase):
    stem = root/'30000'
    log = json.loads((stem/('chase-light.json' if chase else 'reflections.json')).read_text())
    assert log['id'] == 'tobu30000'
    assert log['settings'] == dict(quality='ultra', surfaceDetail=3, shadowMapSize=4096,
                                    pixelRatio=1, course='edwards', timeOfDay='dawn')
    reads = {}
    view = 'chase' if chase else 'detail'
    normal = log['cameras']['normal']['controls']
    assert all(normal[k] > 0 for k in ('probe', 'shadow', 'occlusion', 'bounce'))
    expected = {'normal': normal, 'without': dict(normal, probe=0)}
    if chase:
        for field in ('shadow', 'occlusion', 'bounce'):
            expected[field] = {**normal, field: 0}
    expected['restored'] = normal
    for label, controls in expected.items():
        cam = log['cameras'][label]
        assert cam['controls'] == controls
        assert cam['fov'] == 66 and cam['backend'] == reference['backend']
        np.testing.assert_allclose(cam['matrix'], reference['matrix'], atol=1e-6, rtol=0)
        with Image.open(stem/f'edwards-dawn-{view}-{label}.png') as im:
            assert im.size == (1920, 1080)
            reads[label] = np.asarray(im.convert('L'), dtype=float)
    if chase:
        print(root.name)
        return rings(reads)
    print(root.name, 'pixels, mean and % >=240 for normal / without / restored, mean abs return difference')
    matrix = np.array(reference['matrix']).reshape(4, 4).T
    for name, plane in PATCHES.items():
        area = mask((1920, 1080), matrix, *plane)
        a, b, c = [x[area] for x in reads.values()]
        assert len(a) >= 100
        print(f'{name:12s} {len(a):5d}', *[f'{p.mean():6.2f} {100*(p >= 240).mean():6.2f}%' for p in (a, b, c)],
              f'{abs(a-c).mean():.2f}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chase', action='store_true', help='measure the plain panel in --chase-light')
    parser.add_argument('paths', type=Path, nargs='+')
    args = parser.parse_args()
    name = 'chase-light.json' if args.chase else 'reflections.json'
    first = json.loads((args.paths[0]/'30000'/name).read_text())['cameras']['normal']
    for path in args.paths:
        measure(path, first, args.chase)

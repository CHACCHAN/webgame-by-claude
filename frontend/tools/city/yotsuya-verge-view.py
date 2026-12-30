"""Check the sightlines to the Yotsuya signals and Gyoen approach signs.

In models from frontend: python3 -I tools/city/yotsuya-verge-view.py DIR [...]
The 19 registered views are captured at dawn and night, on each backend.
"""
import argparse
from hashlib import sha256
import json
import math
from pathlib import Path
import runpy

import numpy as np
from PIL import Image

scripts = Path(__file__).parent
signal = runpy.run_path(str(scripts / 'signal-image.py'))
display = runpy.run_path(str(scripts / 'gyoen-display-view.py'))


def sign(frame, image):
    # The traffic side of the white plate. Project the red annulus,
    # the two blue fields and four positions across the narrow slash.
    def position(u, v, d):
        return 502.45 + (3 * d - u) / math.sqrt(10), 35.43 + v, 1406.78 - (d + 3 * u) / math.sqrt(10)

    def read(uv, d):
        return display['sample'](frame, image, lambda i, _: position(*uv[i], d), range(len(uv)), [0])

    angles = np.arange(72) * math.tau / 72
    rim = read([(.194 * math.cos(a), .194 * math.sin(a)) for a in angles], .154)
    field = read([(s * x, s * y) for s in [-1, 1] for x in [.04, .07, .10] for y in [.04, .07, .10]], .158)
    slash = read([(x, -x) for x in np.linspace(-.09, .09, 11)], .162)

    def red(rgb):
        return np.median(rgb[:, 0] - np.maximum(rgb[:, 1], rgb[:, 2]))
    return red(rim), np.median(field[:, 2] - field[:, 0]), red(slash)


def zebra(frame, image):
    # Cross-section from above, at the last two full white stripes
    # before the missing piece, then the five that cross the tile edge
    # and approach the kerb. Take the brighter adjacent gap.
    a = 202 * math.pi / 128
    c, s = math.cos(a), -math.sin(a)

    def position(u, v):
        return 507.50 + c * v - s * u, 32.91, 1404.06 + s * v + c * u

    levels = []
    for i in range(5, 20):
        rgb = display['sample'](frame, image, position, np.linspace(-1.3, 1.3, 27), np.array([-.06, 0, .06]) + i * .45)
        levels.append(np.median(rgb.mean(axis=1)))
    return [levels[i] - max(levels[i - 1], levels[i + 1]) for i in range(1, 14, 2)]


def verify(folder, before):
    views = json.loads(Path('../docs/realism/views/yotsuya-verge.json').read_text())
    camera = {name: (eye, target, options) for name, eye, target, options in views}
    needed = {t + '-' + name for t in ('dawn', 'night') for name, *_ in views}
    for line in (folder / 'capture.log').read_text().splitlines():
        if not line.startswith(('dawn ', 'night ')):
            continue
        time, label, record = line.split(' ', 2)
        q = json.loads(record)
        name = time + '-' + label
        needed.remove(name)
        path = folder / (name + '.jpg')
        eye, target, options = camera[label]
        m = q['view']
        assert len(m) == 16 and q['finer'] and q['lit']
        assert q['backend'] in ('webgpu', 'webgl2') and q['entry'].endswith('.js')
        assert q['fov'] == options['fov'] and q['cars'] and q['walkers'] and q['far'] and q['near']
        assert math.hypot(eye[0] - m[12], eye[2] - m[14]) < .005
        assert not isinstance(eye[1], str) or abs(float(eye[1]) - m[13]) < .005
        dx, dz = target[0] - m[12], target[2] - m[14]
        assert -(dx * m[8] + dz * m[10]) / (math.hypot(dx, dz) * math.hypot(m[8], m[10])) > .999999
        assert not q['errors'] and not q['streetErrors']
        assert q['hour'] == time and q['clock'] == 1798099792 and q['detail'] == 3
        assert q['sha256'] == sha256(path.read_bytes()).hexdigest()
        with Image.open(path) as image:
            assert image.size == (1280, 720)
            if label in ('light', 'focus', 'eight', 'walk'):
                walking = label == 'walk'
                if walking and not before:
                    # The drop at this end of the crossing also lowered
                    # the base of the walking light by 50 mm.
                    colour = list(signal['patches'](q, image, 507.4214, 35.8763, 1413.516,
                                                    138 * math.pi / 128, [(0, -.185), (0, .185)]))
                else:
                    colour = list(signal['lamps'](q, image, walking))
                active = int(walking)
                r, g, b = colour[active]
                hue = r - max(g, b) if walking else min(g, b) - r
                difference = max(r, g, b) - max(max(c) for j, c in enumerate(colour) if j != active)
                print(folder.name, name, 'lamps', round(hue, 1), round(difference, 1), colour)
                assert hue > 0 and difference > 40, name
            elif label in ('slope', 'approach', 'ramps', 'align'):
                values = display['verge'](q, image)
                print(folder.name, name, 'rim', [round(v, 1) for v in values])
                assert min(values) > 60, name
            if label in ('gate', 'front', 'align', 'slope'):
                values = sign(q, image)
                print(folder.name, name, 'plate', [round(v, 1) for v in values])
            elif label == 'plan':
                values = zebra(q, image)
                print(folder.name, name, 'zebra', [round(v, 1) for v in values])
    assert not needed, sorted(needed)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--before', action='store_true')
    parser.add_argument('folders', nargs='+', type=Path)
    args = parser.parse_args()
    for folder in args.folders:
        verify(folder, args.before)

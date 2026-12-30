"""Measure small details in fire-museum and fire-engine city-look captures.

python3 -I tools/city/fire-views.py path/to/trial2 path/to/pump path/to/after ...
in the models container. The capture directories hold capture.log and JPEGs.
The coordinates are projected with the recorded camera rather than cropped by
eye. Before and after can be compared with the same sampling grid.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re

import numpy as np
from PIL import Image


def frame(x, z, dx, dz):
    width = np.hypot(dx, dz)
    c, s = dx / width, dz / width

    def point(u, h, d):
        return np.stack(np.broadcast_arrays(x + u * c - d * s, 34.3 + h, z + u * s + d * c), axis=-1)
    return point


south = frame(878.99, 1322.24, 33.56, -3.87)
corner = frame(912.55, 1318.37, 4.74, -5.93)
garage = frame(920.98, 1308.12, .75, -17.86)


def cameras():
    root = Path(__file__).resolve().parents[3] / 'docs/realism/views'
    rows = {}
    for view in ('fire-museum', 'fire-engine', 'fire-engine-close', 'fire-visits'):
        for label, eye, aim, options in json.loads((root / (view + '.json')).read_text()):
            assert label not in rows
            rows[label] = (eye, aim, options)
    return rows


def inspect(folder, views):
    print(folder.name)
    seen, builds = set(), set()
    lit = 0
    for line in (folder / 'capture.log').read_text().splitlines():
        match = re.fullmatch(r'(dawn|night|rain) (\w+) (\{.*\})', line)
        if not match:
            continue
        hour, label, row = match.groups()
        key = hour + '-' + label
        assert key not in seen
        seen.add(key)
        info = json.loads(row)
        image = folder / (key + '.jpg')
        assert hashlib.sha256(image.read_bytes()).hexdigest() == info['sha256']
        builds.add((info['entry'], info['backend'], info['detail']))
        assert not info['streetErrors'] and not info['errors'], key
        assert all(info[k] > 0 for k in ('near', 'far', 'cars', 'walkers')), key
        assert info['hour'] == hour and info['size'] == [1280, 720], key
        lit += info['lit'] is True
        view = np.array(info['view']).reshape(4, 4)
        if label in views:
            eye, aim, options = views[label]
            assert info['fov'] == options['fov'] and info['clock'] == options.get('clock', 1798099792), key
            assert hour in options.get('tod', [hour]), key
            for person in options.get('watch', []):
                walkers = [w for w in info['watched'] if w['id'] == person]
                assert len(walkers) == 1, key
                walker = walkers[0]
                assert walker['drawn'] and walker['there'] > .5, key
                assert max(map(abs, walker['ndc'])) <= 1, key
            assert np.hypot(eye[0] - view[3, 0], eye[2] - view[3, 2]) < .005, key
            if isinstance(eye[1], str):
                assert abs(float(eye[1]) - view[3, 1]) < .005, key
            dx, dz = aim[0] - view[3, 0], aim[2] - view[3, 2]
            x, z = -view[2, 0], -view[2, 2]
            assert x * dx + z * dz > .999999 * np.hypot(dx, dz) * np.hypot(x, z), key
        if label not in ('station', 'museum', 'display', 'yard', 'appliance', 'garageopen'):
            continue
        with Image.open(image) as handle:
            pixels = np.asarray(handle.convert('RGB'), dtype=float)
        h, w, _ = pixels.shape
        assert info['size'] == [w, h]
        focal = h * .5 / np.tan(np.deg2rad(info['fov']) * .5)

        def patch(wall, x, y, d, width, height):
            a = np.linspace(-.5, .5, 48)
            points = wall(x + width * a, y + height * a[:, None], d)
            q = (points - view[3, :3]) @ view[:3, :3].T
            assert q[:, :, 2].max() < 0
            px = np.floor(w / 2 - q[:, :, 0] * focal / q[:, :, 2]).astype(int)
            py = np.floor(h / 2 + q[:, :, 1] * focal / q[:, :, 2]).astype(int)
            assert px.min() >= 0 and px.max() < w and py.min() >= 0 and py.max() < h
            return pixels[py, px]

        def contrast(p):
            lum = p @ [.2126, .7152, .0722]
            return round(float(np.diff(np.percentile(lum, [10, 90]))[0]), 1)

        def redness(p):
            excess = p[:, :, 0] - np.maximum(p[:, :, 1], p[:, :, 2])
            return round(float(np.median(excess)), 1)

        if label == 'station':
            print(key, 'letter contrast', [contrast(patch(corner, .36, 3.284 - .412 * i, .115, .29, .29)) for i in range(5)])
        if label == 'museum':
            print(key, 'letter contrast', [contrast(patch(south, 29.475 + (i - 2) * .678, 5.956, .17, .5, .5)) for i in range(5)])
        if label == 'display':
            # Lower part of the fuselage, seen behind the fence.
            print(key, 'red through bars', redness(patch(south, 20.636 - 13.03, 20.35, -1.76, 1.3, .219)))
        if label == 'yard':
            # Project the same five rectangles even when the centre
            # shutter is down and occludes the last two targets.
            def level(u, h, d, width, height):
                p = patch(garage, u, h, d, width, height)
                return round(float(np.median(p @ [.2126, .7152, .0722])), 1)

            print(key, 'ceiling, two column lenses, roof bar, grille', [
                level(8.905, 4.866, -.81, 1.96, .018),
                level(6.015, 4.631, .118, .21, .098),
                level(11.797, 4.631, .118, .21, .098),
                level(8.302, 3.06, -3.152, .399, .129),
                level(8.905, 1.30, -2.734, .697, .338),
            ])
        if label in ('yard', 'appliance', 'garageopen'):
            # The two covers flanking the speaker. The band is
            # visible from all three viewpoints without sampling sky.
            print(key, 'red covers', [redness(patch(garage, 8.905 + .603 * side, .468 + 2.592,
                                                       -2.64 - .512, .399, .129)) for side in (-1, 1)])
    assert seen and len(builds) == 1
    print(len(seen), 'verified frames, finer lighting ready in', lit, 'build', builds.pop())


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('capture', type=Path, nargs='+')
    views = cameras()
    for path in parser.parse_args().capture:
        inspect(path, views)

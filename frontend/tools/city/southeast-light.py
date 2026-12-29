"""Check the night lighting of the southeast corner through the recorded cameras.
From frontend in models: python3 -I tools/city/southeast-light.py "$R/n-pairs" before after gl2
"""
import hashlib
import json
from pathlib import Path
import sys

import numpy as np
from PIL import Image


def capture(root, key):
    for line in (root / 'capture.log').read_text().splitlines():
        if not line.startswith(f'night {key} '):
            continue
        row = json.loads(line.split(' ', 2)[2])
        path = root / f'night-{key}.jpg'
        assert hashlib.sha256(path.read_bytes()).hexdigest() == row['sha256']
        assert row['clock'] == 1798099792 and not row['errors'] and not row['streetErrors']
        with Image.open(path) as image:
            assert list(image.size) == row['size']
            return row, np.asarray(image.convert('RGB'), dtype=np.float32)
    raise ValueError(f'No night capture of {key} in {root}')


def panel(row, rgb, left, right, low, high, depth):
    """Intersect rays through pixel centres with wall 2. Return actual JPEG pixels."""
    w, h = row['size']
    # The capture records the right, up, back and eye vectors in order.
    rightward, up, back, eye = np.reshape(row['view'], (4, 4))[:, :3]
    y, x = np.ogrid[:h, :w]
    focal = h / (2 * np.tan(np.deg2rad(row['fov']) / 2))
    x, y = (x + .5 - w / 2) / focal, (h / 2 - y - .5) / focal
    origin = np.array([-452.55, 36.2, 1033.41])
    along = np.array([-14.70, 0, 4.05])
    along /= np.linalg.norm(along)
    normal = np.cross(along, [0, 1, 0])

    def component(axis):
        return (rightward @ axis) * x + (up @ axis) * y - back @ axis

    t = (depth - (eye - origin) @ normal) / component(normal)
    u = (eye - origin) @ along + component(along) * t
    v = eye[1] - origin[1] + component([0, 1, 0]) * t
    mask = (t > 0) & (u >= left) & (u < right) & (v >= low) & (v < high)
    pixels = rgb[mask]
    assert len(pixels) > 20
    return pixels


def measure(root):
    print(root.name)
    for key in ('southfit', 'glass', 'turn'):
        row, image = capture(root, key)
        windows = [panel(row, image, 8.1, 14.8, 1.95, 2.85, -.18),
                   panel(row, image, 8.1, 14.8, 4.75, 7.12, .358)]
        values = [np.median(p @ [.2126, .7152, .0722]) for p in windows]
        print(f'  {key} shop {values[0]:.1f} gallery {values[1]:.1f} pixels {[len(p) for p in windows]}')
    row, image = capture(root, 'slats')
    # Two groups projected from the south-facing reference picture and the gap between.
    for a, b in ((6.0, 9.05), (9.05, 10.86), (10.86, 12.1)):
        r, g, blue = panel(row, image, a, b, 18.48, 19.57, .269).T
        warm = (r >= 110) & (r - blue >= 36) & (g >= 57)
        print(f'  slats {a:g}..{b:g} warm {warm.sum()}/{len(warm)}')


for name in sys.argv[2:] or ['before', 'after', 'gl2']:
    measure(Path(sys.argv[1]) / name)

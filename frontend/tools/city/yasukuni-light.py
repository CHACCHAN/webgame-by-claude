"""Measure the large sign faces on the two aligned views, never writing a picture.

models, from frontend:
  python3 -I tools/city/yasukuni-light.py "$R/y-pairs" before after gl2
guard-day.jpg and guard-w.jpg in the private folder are optional.
"""
import hashlib
import json
from pathlib import Path
import re
import sys

import numpy as np
from PIL import Image

ROOT = Path(sys.argv[1])
VIEWS = json.loads(Path('../docs/realism/views/yasukuni.json').read_text())
HOURS = ('night', 'dawn')
EXPECTED = {hour + '-' + row[0] for row in VIEWS for hour in HOURS}


def frames(tag):
    records = {}
    backend = None
    for line in (ROOT / tag / 'capture.log').read_text().splitlines():
        if line.startswith('the town stands after '):
            backend = line.split()[-1]
        m = re.match(r'^(night|dawn) (\w+) (\{.+\})$', line)
        if not m:
            continue
        key = m[1] + '-' + m[2]
        row = json.loads(m[3])
        assert backend == ('webgl2' if tag == 'gl2' else 'webgpu'), (key, backend)
        assert not row['streetErrors'] and not row['errors'], key
        assert min(row['cars'], row['walkers'], row['near'], row['far']) > 0, key
        assert key not in records and row['hour'] == m[1], key
        assert row['sha256'] == hashlib.sha256((ROOT / tag / (key + '.jpg')).read_bytes()).hexdigest(), key
        records[key] = row
    assert records.keys() == EXPECTED, records.keys() ^ EXPECTED
    return records


def compare(reference, trial):
    for key, row in trial.items():
        for attr in ('view', 'at', 'size', 'clock', 'hour', 'detail', 'fov'):
            assert row[attr] == reference[key][attr], (key, attr)
    for attr in ('near', 'far', 'draws', 'triangles', 'cars', 'walkers'):
        diff = [row[attr] - reference[key][attr] for key, row in trial.items()]
        print(f'  {attr}: {min(diff)}..{max(diff)}')


# Quads in the 982 by 655 reference images. At shared vertical angle
# the additional game width lands outside the centre of that rectangle.
SAMPLES = [
    ('dawn-bridgefit', 'red', [(405, 203), (470, 191), (470, 261), (405, 269)]),
    ('dawn-bridgefit', 'green', [(520, 267), (549, 261), (549, 299), (520, 302)]),
    ('dawn-bridgefit', 'yellow', [(604, 276), (636, 274), (636, 311), (604, 311)]),
    ('night-avenuefit', 'red', [(341, 32), (405, 46), (405, 198), (341, 190)]),
    ('night-avenuefit', 'green', [(589, 201), (629, 179), (630, 266), (589, 274)]),
    ('night-avenuefit', 'blue', [(437, 192), (496, 192), (496, 498), (437, 498)]),
]


def sample(path, quad, colour):
    with Image.open(path) as image:
        w, h = image.size
        rgb = np.asarray(image.convert('RGB'), dtype=np.float32)
    # Project the screen pixels onto the reference grid. No resampling.
    y, x = np.ogrid[:h, :w]
    x = (x + .5 - w / 2) * 655 / h + 491
    y = (y + .5) * 655 / h
    region = np.ones((h, w), dtype=bool)
    for (u, v), (a, b) in zip(quad, quad[1:] + quad[:1]):
        region &= (x - u) * (b - v) <= (y - v) * (a - u)
    pixels = rgb[region]
    r, g, b = pixels.T
    # A neutral colour and a nearly black pixel fail even if a channel
    # happens to be a little higher after JPEG quantisation.
    contrast = {'red': r - np.maximum(g, b), 'green': g - np.maximum(r, b),
                'blue': b - r, 'yellow': np.minimum(g, r) - b}[colour]
    hit = contrast >= (24 if colour == 'blue' else 40)
    saturated = pixels.min(axis=1) >= 248
    return f'{100 * hit.mean():5.1f}%  white {100 * saturated.mean():5.1f}%  median RGB ' + str(
        np.median(pixels, axis=0).astype(int).tolist())


versions = sys.argv[2:]
assert versions
ref = frames(versions[0])
for version in versions[1:]:
    print(f'{versions[0]} -> {version}: {len(ref)} views')
    compare(ref, frames(version))
for key, colour, quad in SAMPLES:
    print(key, colour)
    source = ROOT / ('guard-day.jpg' if key.startswith('dawn') else 'guard-w.jpg')
    if source.is_file():
        print('  reference', sample(source, quad, colour))
    for version in versions:
        print(f'  {version:>9}', sample(ROOT / version / (key + '.jpg'), quad, colour))

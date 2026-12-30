"""Project the repaired lane divider and test what can see through the portal.

Run in models with python3 -I tools/city/gyoen-tunnel-image.py DIR [...]
on the fixed 1280x720 captures. --report also accepts earlier captures.
"""
import argparse
from hashlib import sha256
import json
import math
from pathlib import Path

from PIL import Image


def frames(root):
    for row in (root / 'capture.log').read_text().splitlines():
        if not row.startswith(('night ', 'dawn ', 'rain ')):
            continue
        time, name, record = row.split(' ', 2)
        key = time + '-' + name
        photo = root / (key + '.jpg')
        q = json.loads(record)
        assert q['hour'] == time and q['clock'] == 1798099792 and q['detail'] == 1
        assert q['near'] and q['far'] and q['cars'] and q['walkers']
        assert not q['errors'] and not q['streetErrors'] and q['size'] == [1280, 720]
        assert sha256(photo.read_bytes()).hexdigest() == q['sha256'], photo
        yield key, q


def divider(row, pixels):
    # Survey points (4983,954) cm to (4293,1065), ending at the
    # diagonal across the cut. Estimate the grade over the last
    # three cells. Allow two pixels for that and for the filtering.
    m = row['view']
    focal = 360 / math.tan(math.radians(row['fov']) / 2)
    hits = 0
    for i in range(1, 60):
        x, z = 433.83 - 5.90588336 * i / 60, 1417.54 + .95007689 * i / 60
        y = 33.244 + .01 * max(x - 430, 0) - .0024 * max(430 - x, 0)

        def dot(k):
            return sum((v - m[12 + j]) * m[k + j] for j, v in enumerate([x, y, z]))

        r = focal / -dot(8)
        u, v = int(640 + r * dot(0)), int(360 - r * dot(4))
        assert r > 0 and 2 <= u < 1278 and 2 <= v < 718
        patch = (pixels[a, b] for a in range(u - 2, u + 3) for b in range(v - 2, v + 3))
        if any(r - b > 40 and g - b > 18 and r - g > 10 for r, g, b in patch):
            hits += 1
    return hits


def region(image, x0, y0, x1, y1):
    pixels = image.load()
    return (pixels[x, y] for y in range(y0, y1) for x in range(x0, x1))


def check(root, report):
    rows = dict(frames(root))
    print(root, len(rows), 'frames')
    with Image.open(root / 'dawn-gap.jpg') as gap:
        # Pale sky through the old horizontal and vertical slits.
        for area in [(520, 329, 680, 387), (665, 46, 690, 194)]:
            light = sum(min(p) > 218 for p in region(gap, *area))
            print('sky', area, light)
            assert report or not light
    if 'dawn-wing' in rows:
        with Image.open(root / 'dawn-wing.jpg') as wing:
            grass = sum(g - r > 6 and g - b > 15 and b < 145
                        for r, g, b in region(wing, 584, 324, 624, 451))
            print('grass', grass)
            assert report or not grass
    for name in ['dawn-wing', 'dawn-drivers', 'dawn-leftLane', 'dawn-entrance',
                 'dawn-front', 'night-drivers', 'rain-leftLane']:
        if name not in rows and report:
            continue
        with Image.open(root / (name + '.jpg')) as image:
            hits = divider(rows[name], image.load())
        print(name, hits, 'of 59')
        assert report or hits == 59


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--report', action='store_true')
    parser.add_argument('directories', nargs='+', type=Path)
    args = parser.parse_args()
    for directory in args.directories:
        check(directory, args.report)

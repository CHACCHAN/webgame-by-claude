"""Relative heights at the two levels of Nishi-Shinjuku Junction.

Run from frontend in the models container:
  python3 -I tools/city/nishi-screen-fit.py /path/to/private/archives
Use Tokyo's 2024 ward LAS files 09LD1666, 1676, 1677, 1687 (CC BY 4.0).
The windows are fixed in map coordinates. Only the statistics and those
windows are saved with the game. A return may be on a vehicle or another
level. Gaps in coverage cannot be taken as gaps in the screen.
"""
import argparse
import json
from pathlib import Path
from runpy import run_path

import numpy as np

HERE = Path(__file__).resolve().parent
CLOUD = run_path(str(HERE / 'tokyo_cloud.py'))
SAMPLES = HERE / 'nishi-screen-sections.json'


def measure(cloud, x, z, dx, dz):
    """At a 4 m length, fit the deck road, then find the screen crest."""
    near = cloud[(np.abs(cloud[:, 0] - x) < 6) & (np.abs(cloud[:, 1] - z) < 6)]
    s, d = (near[:, :2] - [x, z]).dot([[dx, -dz], [dz, dx]]).T
    y = near[:, 2]
    band = np.abs(s) < 2
    pavement = band & (d > -3.6) & (d < -1.3)
    if pavement.sum() < 40:
        return None

    def mode(v):
        h, bins = np.histogram(v, np.arange(35, 78, .08))
        return bins[h.argmax()] + .04

    road = mode(y[pavement])
    floor = pavement & (np.abs(y - road) < .2)
    if floor.sum() < 40:
        return None
    A = np.column_stack((s, d, np.ones_like(s)))
    for cutoff in [.08, .04, .04]:
        if floor.sum() < 30:
            return None
        P = np.linalg.lstsq(A[floor], y[floor], rcond=None)[0]
        h = y - A @ P
        floor = pavement & (np.abs(h) < cutoff)
    if np.max(np.abs(P[:2])) > .16:
        return None
    high = band & (np.abs(d) < .6) & (h > 2.4) & (h < 4.7)
    if high.sum() < 9 or floor.sum() < 30:
        return None
    height = np.percentile(h[high], 93)
    crest = high & (np.abs(h - height) < .09)
    if crest.sum() < 8:
        return None
    return [int(floor.sum()), round(float(P[2]), 3), int(crest.sum()),
            round(float(np.median(d[crest])), 3), round(float(np.median(h[crest])), 3)]


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('directory', type=Path)
    args.add_argument('--print', action='store_true', dest='show',
                      help='print measured rows instead of checking the recorded results')
    options = args.parse_args()
    rows = json.loads(SAMPLES.read_text())
    # Keep the private survey in metres only, never read the model as a
    # reference surface. The strip near x = -2039 straddles two sheets.
    blocks = []
    for suffix in ['1666', '1676', '1677', '1687']:
        points = CLOUD['read'](options.directory / ('09LD' + suffix + '.zip'),
                               [-2184, -1903, 1780, 2215, 40, 74])
        blocks.append(points[:, :3].astype(np.float32))
        del points
    xyz = np.concatenate(blocks)
    del blocks
    found = []
    for row in rows:
        _, x, z, dx, dz, _ = row[:6]
        obs = measure(xyz, x, z, dx, dz)
        if obs is None:
            raise ValueError(f'no reliable returns in section {row[:6]}')
        found.append(row[:6] + obs)
    if options.show:
        print('[\n  ' + ',\n  '.join(json.dumps(t) for t in found) + '\n]')
        return
    for a, b in zip(rows, found):
        if len(a) != len(b) or not np.allclose(a, b, rtol=0, atol=.001):
            raise ValueError(f'changed section {a} -> {b}')
    print(f'{len(rows)} sections, {sum(v[6] for v in rows)} road and '
          f'{sum(v[8] for v in rows)} crest observations')
    for lo, hi in [(2.4, 3.6), (3.6, 4.7)]:
        h = np.array([row[10] for row in rows if lo < row[10] <= hi])
        print(f'{h.size} sections, median {np.median(h):.3f} m, range {min(h):.3f}–{max(h):.3f} m')


if __name__ == '__main__':
    main()

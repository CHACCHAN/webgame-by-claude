"""Measure the corner tree and the pavement at Yotsuya 4-chome.

With tokyo_cloud.py beside this file, in frontend in models:
    python3 -I tools/city/yotsuya-verge.py /path/to/09LD1753.zip

Tokyo Metropolitan Government. 東京都デジタルツイン実現プロジェクト 区部点群データ 2024
https://www.geospatial.jp/ckan/dataset/tokyopc-23ku-2024 (CC BY 4.0).
Derived positions, extents and percentiles only. No point files are bundled.
"""
import argparse
from pathlib import Path
import runpy

import numpy as np


def band(values, lo, hi):
    return (values >= lo) & (values < hi)


def measure(archive):
    cloud = runpy.run_path(str(Path(__file__).with_name('tokyo_cloud.py')))
    assert archive.stem == cloud['tile'](500, 1411)
    data = cloud['read'](archive, [490, 509, 1402, 1418, 32, 47])
    x, z, y = data[:, :3].T

    def feature(label, mask):
        points = np.column_stack([v[mask] for v in [x, z, y]])
        print(label, len(points), np.percentile(points, [0, 5, 50, 95, 100], axis=0).round(3).tolist())

    window = band(x, 493, 507) & band(z, 1403, 1417)
    # The north-east arm of the traffic light is separate from the
    # tree but reaches the same height as the crown.
    crown = window & band(z, 1406.5, 1416.9) & band(y, 37, 42)
    feature('crown', crown)
    feature('trunk area', band(x, 499.9, 500.65) & band(z, 1411, 1412) & band(y, 33.5, 37.5))
    feature('arm', window & band(y, 42, 46))
    feature('panel', (np.hypot(x - 502.44, z - 1406.76) < .51) & band(y, 35, 37))
    feature('shrubs', band(x, 497.6, 501.8) & band(z, 1411, 1413.8) & band(y, 33.5, 34.4))

    # The road falls away from the corner. Look for a step in the
    # lower quartile of each strip. Disregard high returns from the
    # underside of the crown or a parked vehicle.
    for a in np.arange(493, 506, .5):
        side = (abs(x - a) < .25) & band(y, 32.4, 33.14)
        slots = np.arange(1404, 1415.5, .25)
        quartile = []
        for b in slots:
            heights = y[side & (abs(z - b) < .125)]
            quartile.append(np.percentile(heights, 25) if len(heights) else np.nan)
        heights = np.array(quartile)
        lane = np.nanmedian(heights[:7])
        step = np.flatnonzero(heights > lane + .126)
        if not len(step):
            continue
        i = step[0]
        print('rim', a, slots[i], round(lane, 3), round(heights[i], 3))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    measure(parser.parse_args().archive)

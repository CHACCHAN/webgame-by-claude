"""北新宿地区第1街区の集合住宅。東京都デジタルツイン実現プロジェクト 区部点群データ 2024.
https://www.geospatial.jp/ckan/dataset/tokyopc-23ku-2024
https://creativecommons.org/licenses/by/4.0/
In models, from frontend:
  python3 -I tools/city/naruko_front.py /path/to/09LD1627.zip
The city's metre coordinates are the projection used in tokyo_cloud.py.
"""
import argparse
import runpy
from pathlib import Path

import numpy as np


def survey(points):
    x, z, y, _, cls, *_ = points.T
    # Surveyed corners of the long elevation facing Ome Kaido. East is positive s.
    u, v = np.array([34.64, 12.69]) / np.hypot(34.64, 12.69)
    s = (x + 1963.82) * u + (z - 436.73) * v
    d = (z - 436.73) * u - (x + 1963.82) * v
    on_face = (d > -1.4) & (d < .15)
    for lo, hi, roof in [(0, 25, 90), (25, 36.89, 84)]:
        part = (s >= lo) & (s < hi)
        front = part & on_face
        pavement = part & (d > 0) & (d < 8) & (cls == 2)
        print('station', lo, hi, 'paving (m)', np.round(np.quantile(y[pavement], [.1, .5, .9]), 3))
        # Aerial returns gather along slab edges and on the top of the handrail.
        # Distinguish these peaks by their prominence and their pitch over the
        # facade. More than one surface can be in the same horizontal band.
        bins = np.arange(28, roof + .9, .025)
        counts, _ = np.histogram(y[front], bins)
        sums = np.convolve(counts, np.ones(5), mode='same')
        peaks = []
        for k in sums.argsort()[::-1]:
            if sums[k] < 30:
                break
            value = (bins[k] + bins[k + 1]) / 2
            if any(abs(p - value) < .8 for p in peaks):
                continue
            peaks.append(value)
        pairs = []
        for a, b in zip(sorted(peaks), sorted(peaks)[1:]):
            if a < 30 or not .9 < b - a < 1.3:
                continue
            p = front & (abs(y - a) < .10)
            q = front & (abs(y - b) < .10)
            pairs.append([np.median(y[p]), np.median(y[q])])
        if len(pairs) < 10:
            raise ValueError('Not enough consecutive floors')
        levels = np.asarray(pairs)
        print(len(pairs), 'pairs (m)', levels.round(3).tolist())
        print('median pitches', np.median(np.diff(levels, axis=0), axis=0).round(3),
              'rail height', round(np.median(levels[:, 1] - levels[:, 0]), 3))
        lip = front & (abs(y - roof) < .5)
        print('roof', lip.sum(), np.quantile(y[lip], [.1, .5, .9]).round(3))
    for low, high in [(29.25, 29.55), (30.35, 30.6), (31.4, 31.72), (81.0, 81.3), (87.3, 87.6), (90.1, 90.4)]:
        band = on_face & (y > low) & (y < high) & (s > -.3) & (s < 37.2)
        print('level', low, high, band.sum(), 's range', np.quantile(s[band], [.005, .995]).round(2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    args = parser.parse_args()
    cloud = runpy.run_path(str(Path(__file__).with_name('tokyo_cloud.py')))
    survey(cloud['read'](args.archive, (-1966, -1926, 434, 460, 23, 93)))

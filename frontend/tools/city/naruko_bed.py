"""成子坂下の北の歩道。東京都デジタルツイン実現プロジェクト 区部点群データ 2024, 09LD1627.
https://www.geospatial.jp/ckan/dataset/tokyopc-23ku-2024
https://creativecommons.org/licenses/by/4.0/
From frontend, in models:
  python3 -I tools/city/naruko_bed.py /path/to/09LD1627.zip
Only station ranges and height estimates are used by the street model.
"""
import argparse
import runpy
from pathlib import Path

import numpy as np


def survey(points):
    x, z, y, _, cls, r, g, b = points.T
    # The eastern section of the generated pipe. Positive d goes towards the road.
    u, v = np.array([7.21, 2.82]) / np.hypot(7.21, 2.82)
    t = (x + 1938.64) * u + (z - 455.53) * v
    d = (z - 455.53) * u - (x + 1938.64) * v
    patch = (t >= -6.5) & (t <= -1.4)
    A = np.column_stack([t, d, np.ones_like(d)])

    def plane(lo, hi):
        at = (cls == 2) & patch & (d > lo) & (d < hi)
        if at.sum() < 36:
            raise ValueError("Insufficient ground at the edge of the road")
        coeff = np.linalg.lstsq(A[at], y[at], rcond=None)[0]
        dev = y - A @ coeff
        print('ground', lo, hi, at.sum(), 'plane', coeff.round(4),
              'absolute residual 90%', round(np.quantile(abs(dev[at]), .9), 3))
        return dev

    walk, road = plane(-2.6, -1.6), plane(.18, 1.9)
    # Approximate the face of the kerb by the change in height from
    # footway to carriageway. Use returns close to the two planes only.
    band = patch & (d > -.35) & (d < .35) & (walk < .05) & (road > -.06)
    order = np.argsort(d[band])
    mid = np.cumsum((np.minimum(abs(walk[band]), .09) - np.minimum(abs(road[band]), .09))[order])
    if not len(mid):
        raise ValueError("Insufficient returns between kerb and pavement")
    lip = d[band][order[mid.argmin()]]
    print('kerb d', round(lip, 3), 'height', round(np.median(road[band] - walk[band]), 3))
    above = (t > -8) & (t < 1) & (d > -1.7) & (d < .22) & (walk < 1.4)
    for level in (.15, .20, .25, .30, .35):
        at = above & (walk > level)
        print('above', level, at.sum(), 't', np.quantile(t[at], [.02, .98]).round(2),
              'd', np.quantile(d[at], [.02, .50, .98]).round(2),
              'h', np.quantile(walk[at], [.50, .95]).round(2))
    leaves = above & (walk > .25)
    print('colour difference (2G-R-B)/65535, median on shrub and road',
          np.median((2 * g - r - b)[leaves]) / 65535, np.median((2 * g - r - b)[band]) / 65535)
    bins = np.linspace(-6.45, -1.52, 9)
    for lo, hi in zip(bins, bins[1:]):
        at = leaves & (t >= lo) & (t < hi)
        print('t', round((lo + hi)/2, 2), 'n', at.sum(),
              'height 90%', round(np.quantile(walk[at], .9), 2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('zip', type=Path)
    read = runpy.run_path(str(Path(__file__).with_name('tokyo_cloud.py')))['read']
    survey(read(parser.parse_args().zip, [-1950, -1934, 447, 461, 23, 31]))

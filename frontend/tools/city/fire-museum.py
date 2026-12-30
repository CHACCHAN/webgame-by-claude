"""Measure the fire station and museum at Yotsuya 3-chome.

With tokyo_cloud.py beside this file, in frontend in models:
    python3 -I tools/city/fire-museum.py /path/to/09LD1754.zip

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
    assert archive.stem == cloud['tile'](900, 1312)
    data = cloud['read'](archive, [847, 966, 1255, 1365, 31, 118])
    x, z, y = data[:, :3].T
    # u faces the junction, v goes back from the long southern wall.
    c, s = np.array([33.56, 3.87]) / np.hypot(33.56, 3.87)
    u = (x - 899.49) * c - (z - 1319.88) * s
    v = -(x - 899.49) * s - (z - 1319.88) * c
    h = y - 34.3

    def feature(label, u0, u1, v0, v1, h0, h1, along=u, inward=v):
        mask = band(along, u0, u1) & band(inward, v0, v1) & band(h, h0, h1)
        points = np.column_stack([k[mask] for k in (along, inward, h)])
        if len(points):
            print(label, len(points), np.percentile(points, [1, 50, 99], axis=0).round(2).tolist())
        else:
            print(label, 0)

    feature('roof', -.7, 13.7, -.5, 19, 45.7, 46.7)
    feature('crown', -.7, 18.7, -.6, 20, 41.28, 42)
    feature('tower', -.3, 13.4, -.3, .24, 15, 41.8)
    feature('museum', 13, 18.7, .2, 6.4, 10, 11.5)
    feature('west', -20.8, -.25, -.75, 9, 18.5, 19.4)
    feature('garage', 19, 23, 8.05, 17, 10, 11.8)
    feature('exhibit', -19, -6, .4, 6.4, 20.9, 28)
    feature('rotor', -19, -4, -1, 5.5, 22.27, 22.63)
    # Along the engine house (north) and out towards the road (east).
    # Origin at the south end of the PLATEAU ground-floor wall.
    rx, rz = np.array([.75, -17.86]) / np.hypot(.75, 17.86)
    a = (x - 920.98) * rx + (z - 1308.12) * rz
    d = -(x - 920.98) * rz + (z - 1308.12) * rx
    for label, a0, a1, d0, d1, h0, h1 in [
        ('beam', 0, 17.88, -2, 2.4, 13, 14),
        ('pump pavement', 5.3, 16.6, 2, 5, -.3, .5),
        ('pump access', 5.3, 16.6, 2, 5, .5, 2.5),
        ('pump crowns', 5.3, 16.6, 2, 5, 2.5, 10),
    ]:
        feature(label, a0, a1, d0, d1, h0, h1, a, d)
    feature('lane', -20, 0, -3, -1, .1, 1.5)
    feature('east', 23.7, 28, 9, 26, 0, 1.5)
    for a in range(-19, -5):
        feature('display ' + str(a), a, a + 1, .2, 6.5, 20.7, 28)
    for b in range(-1, 19):
        feature('tower ' + str(b), -.8, 19, b, b + 1, 34, 44)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    measure(parser.parse_args().archive)

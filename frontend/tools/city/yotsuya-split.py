"""Height profiles across Yotsuya 4-chome, using Tokyo's own ward LAS.

In frontend, in models with tokyo_cloud.py from f660b842:
    python3 -I tools/city/yotsuya-split.py /path/to/09LD1753.zip

Source: 東京都デジタルツイン実現プロジェクト 区部点群データ 2024
https://www.geospatial.jp/ckan/dataset/tokyopc-23ku-2024 (CC BY 4.0)
Elevations, local coordinates and aggregate measurements derived here.
The LAS file stays local. Returns are not object classifications.
"""
import argparse
from pathlib import Path
import runpy

import numpy as np


def measure(archive):
    cloud = runpy.run_path(str(Path(__file__).with_name('tokyo_cloud.py')))
    assert archive.stem == cloud['tile'](514, 1394.4)
    points = cloud['read'](archive, [420, 568, 1340, 1427, 25, 53])
    x, z, y = points[:, :3].T
    # Fit the road through the crossing, rejecting cars and roofs.
    # Further west the two carriageways descend at different rates.
    road = (x > 470) & (x < 525) & (z > 1380) & (z < 1416) & (y > 31.5) & (y < 33.35)
    columns = np.c_[x[road] - 500, z[road] - 1397, np.ones(road.sum())]
    fit = np.linalg.lstsq(columns, y[road], rcond=None)[0]
    for _ in range(3):
        keep = abs(columns @ fit - y[road]) < .14
        fit = np.linalg.lstsq(columns[keep], y[road][keep], rcond=None)[0]
    h = y - fit[2] - fit[0] * (x - 500) - fit[1] * (z - 1397)
    axis = 1 / np.hypot(1, .25)
    u = (x - 514 - .25 * (z - 1394.4)) * axis
    v = (z - 1394.4 + .25 * (x - 514)) * axis
    print('Returns', len(points), 'grade x z and intercept', fit)
    print('Along u, height in cm at v = -3.6 .. 2.4 by 0.3 (60th percentile)')
    for a in range(-68, 13, 2):
        strip = (abs(u - a) < .45) & (abs(v) < 4) & (h < 2.5)
        sample = [h[strip & (abs(v - t) < .14)] for t in np.arange(-3.6, 2.42, .3)]
        cells = [f'{np.percentile(s, 60) * 100:3.0f}' if len(s) > 1 else '  -' for s in sample]
        print(f'{a:3} ', ' '.join(cells))

    def show(name, area):
        print(name, int(area.sum()), '10th / median / 90th percentile in x z y u v h')
        print(np.percentile(np.c_[x, z, y, u, v, h][area], [10, 50, 90], axis=0).round(3))

    show('Top', (abs(u) < 1) & (abs(v) < 1) & (h > 7))
    show('Arm and lamps', (abs(u) < 1) & (v > -3.8) & (v < 0) & (h > 5.3) & (h < 6.3))
    show('Marker', (abs(u - 8.8) < .55) & (abs(v + .5) < .5) & (h > .5) & (h < 2))
    show('West hedge', (u > -31) & (u < -22) & (abs(v + .84) < .6) & (h < 2))
    show('East hedge', (u > -20) & (u < -11) & (abs(v + .84) < .6) & (h < 2))
    show('Crossing', (u > -9.4) & (u < -6.8) & (abs(v + .84) < .6) & (h < 2))
    show('East island', (u > 2) & (u < 8) & (abs(v + .5) < .8) & (h < 2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    measure(parser.parse_args().archive)

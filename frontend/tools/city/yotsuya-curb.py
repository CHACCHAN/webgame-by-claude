"""The civic centre crossing at Yotsuya 4-chome, using Tokyo's own ward LAS.

In frontend, in models with tokyo_cloud.py from f660b842:
    python3 -I tools/city/yotsuya-curb.py /path/to/09LD1753.zip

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
    x, z, y, intensity, classes = points[:, :5].T

    def show(name, area):
        a = np.c_[x[area], z[area], y[area], intensity[area]]
        print(name, len(a), 'x z y intensity', np.percentile(a, [10, 50, 90], axis=0).round(3).tolist())

    # Bright returns repeat every 90 cm along the white zebra. Fit
    # the direction without using either branch's surveyed kerbs.
    q = (x > 485) & (x < 492.55) & (z > 1382.25) & (z < 1386.35) & (y < 33) & (classes == 2)
    for level in (1000, 1800, 2700):
        band = q & (intensity > level)
        u, v = x[band] - 488, z[band] - 1384
        best = (0,)
        for angle in np.arange(-.12, .31, .001):
            s = u * np.cos(angle) + v * np.sin(angle)
            wave = np.exp(2j * np.pi * s / .9).mean()
            if abs(wave) > best[0]:
                best = abs(wave), angle, np.angle(wave) * (.9 / (2 * np.pi))
        print('period score angle phase', level, len(u), np.round(best, 4))
    show('cross', q & (intensity > 1700))
    for a in (460, 464, 468, 472, 476, 480, 482, 484):
        p = (abs(x - a) < .5) & (classes == 2)
        c = 1376 + (a - 460) * .255
        bins = []
        for j in range(-6, 8):
            values = y[p & (abs(z - (c + j / 5)) < .1)]
            bins.append(np.round(np.median(values), 3) if len(values) else np.nan)
        print('kerb', a, round(c, 2), 'z ± at .2 m', *bins)
    for a in range(449, 481, 2):
        mid = 1393 - (a - 450) * .316
        p = (abs(x - a) < .35) & (abs(z - mid) < 2.7)
        q = p & (y > 35.5) & (y < 37.5)
        high = p & (y > 35.5)
        if not q.any():
            continue
        print('wall', a, int(q.sum()), 'z 10/50/90 y 10/50/90/100',
              *np.round(np.r_[np.percentile(z[q], [10, 50, 90]), np.percentile(y[high], [10, 50, 90, 100])], 2))
    for a, c in ((464, 1377.5), (470.3, 1378.5), (476.6, 1380.3), (470, 1385), (476, 1386)):
        p = (abs(x - a) < 1.8) & (abs(z - c) < 1.6) & (y > 36)
        show('canopy', p)
    show('sign', (x > 493) & (x < 497) & (z > 1378.5) & (z < 1383.8) & (y > 36))
    show('sign-foot', (x > 493) & (x < 497) & (z > 1379) & (z < 1383.8) & (y > 33.4) & (y < 36))
    show('arm', (x > 472) & (x < 477) & (z > 1389) & (z < 1397.8) & (y > 38))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    measure(parser.parse_args().archive)

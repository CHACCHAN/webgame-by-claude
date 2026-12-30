"""Sumitomo Fudosan Shinjuku Grand Tower. Offline measurements only.

東京都デジタルツイン実現プロジェクト 区部点群データ 2024 (CC BY 4.0)
https://www.geospatial.jp/ckan/dataset/tokyopc-23ku-2024
https://office.sumitomo-rd.co.jp/building/detail/shinjyuku/nishishinjuku8_pj
From frontend in models:
  python3 -I tools/city/grand_tower.py /path/to/09LD1627.zip
"""
import argparse
import runpy
from pathlib import Path

import numpy as np


def axes(x, z, y):
    # First follow the direction of edge 1 of the ground polygon.
    u, v = np.array([93.61, 38.42]) / np.hypot(93.61, 38.42)
    s = (x + 1799.35)*u + (z - 496.13)*v
    d = (z - 496.13)*u - (x + 1799.35)*v
    heights = (y > 51) & (y < 199)
    slopes = []
    for name, axis, target, sign in [('south', d, .56, 1), ('north', -d, 101.79, -1)]:
        close = heights & (s > 0) & (s < 24.4) & (abs(axis - target) < .33)
        slope, intercept = np.polyfit(s[close], axis[close], 1)
        print(name, close.sum(), 'slope / intercept', round(slope, 5), round(intercept, 3))
        slopes.append(sign*slope)
    angle = round(np.arctan(np.mean(slopes)), 4)
    c, w = np.cos(angle), np.sin(angle)
    print('rotation and east vector', angle, u*c-v*w, v*c+u*w)
    # Positive m goes east, positive n goes north.
    return s*c + d*w, s*w - d*c


def breaks(heights):
    # Suppress the windows' upper rails. Each floor has a deeper
    # transom, with more returns near it, at least 4.5 m from the next.
    counts, edges = np.histogram(heights, np.arange(46, 209, .02))
    smooth = np.convolve(counts, np.ones(9), mode='same')
    peaks = []
    for index in smooth.argsort()[::-1]:
        if smooth[index] < 28:
            break
        at = (edges[index] + edges[index + 1])/2
        if all(abs(at - h) > 3.55 for h in peaks):
            peaks.append(np.median(heights[abs(heights - at) < .13]))
    return np.sort(peaks)


def bounds(label, x, z, y, mask):
    print(label, mask.sum(), 'm / n / y 5%, 50%, 95%',
          np.quantile(np.stack([x[mask], z[mask], y[mask]]), [.05, .5, .95], axis=1).T.round(3).tolist())


def survey(points):
    x, z, y, _, cls, *_ = points.T
    m, n = axes(x, z, y)
    for label, cross, along, left, right, start, end in [
        ('east', m, n, 23.5, 27, 1, 100), ('south', -n, m, -.4, 1, 1, 24),
        ('north', n, m, 101, 102.4, 1, 24), ('west', m, n, -16, -15.2, 12, 103),
        ('north core', n, m, 110.1, 110.8, -12, -.2)
    ]:
        face = (cross > left) & (cross < right) & (along > start) & (along < end)
        high = face & (y > 55) & (y < 209)
        print(label, 'plane', np.quantile(cross[high], [.05, .5, .95]).round(3))
        if label in ('west', 'north core'):
            continue
        levels = breaks(y[face])
        print(label, 'edges', levels.round(3))
        if len(levels) != 35:
            raise ValueError(f'{label} has {len(levels)} edges')
        step = np.diff(levels)
        print(label, 'pitches and level 30', np.round(
            [np.median(step[:5]), np.median(step[5:25]), step[25], np.median(step[26:])], 3))

    # Check the 7.2 m spacing from the office plan on the tips of the
    # east fins. The centre of one tip is the midpoint of its 5%-95%
    # interval. Use the central 4 m of each candidate bay.
    fins = (m > 24.8) & (m < 27) & (y > 216) & (y < 217.5)
    centers = []
    for k in range(14):
        joint = fins & (abs(n - 4.5 - 7.2*k) < 2)
        centers.append(np.mean(np.quantile(n[joint], [.05, .95])))
    print('east rib centres', np.round(centers, 3))
    print('first rib for a fixed 7.2 m pitch', round(np.mean(centers - np.arange(14)*7.2), 3))

    for title, south, north, height in [('drop-off', 11, 34.4, 32.92), ('lower roof', 34.4, 77.2, 31.64)]:
        zone = (m > -22) & (m < -15.4) & (n > south) & (n < north)
        bounds(title, m, n, y, zone & (abs(y - height) < .09))
    for title, left, right, south, north in [('drive', -24, -21.6, 11, 34.4), ('east walk', 26, 30, 2, 62),
                                              ('west ramp', -22, -18, 65, 75)]:
        bounds(title, m, n, y, (m > left) & (m < right) & (n > south) & (n < north) & (cls == 2))
    # Look for continuous low objects in the east forecourt. Count a
    # bin only if it also contains at least ten surveyed ground returns.
    # These are not classified plant points. A step, railing or wall
    # in the same height band counts too.
    east = (m >= 26.5) & (m < 34.5) & (n >= 3) & (n < 55)
    em, en, ey, ec = (a[east] for a in (m, n, y, cls))
    for a, b in [(3, 21), (21, 55)]:
        samples = []
        for i in range(a, b, 2):
            for j in range(27, 35):
                cell = (en >= i) & (en < i+2) & (abs(em-j) < .5)
                ground = ey[cell & (ec == 2)]
                if len(ground) < 10:
                    continue
                high = ey[cell] - np.median(ground)
                samples.append([len(ground), np.count_nonzero((high > .28) & (high < 1.25))])
        print('east walk by 1 x 2 m cell', a, b, 'cells', len(samples),
              'ground / low returns', np.sum(samples, axis=0),
              'cells with at least five low returns', sum(v >= 5 for _, v in samples))
    for height in [211.62, 213.92, 216.13, 218.43, 220.08, 222, 224.5]:
        bounds(f'roof {height}', m, n, y, abs(y - height) < .08)
    bounds('mast', m, n, y, y > 228)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    args = parser.parse_args()
    cloud = runpy.run_path(str(Path(__file__).with_name('tokyo_cloud.py')))
    survey(cloud['read'](args.archive, (-1822, -1725, 375, 522, 18, 240)))

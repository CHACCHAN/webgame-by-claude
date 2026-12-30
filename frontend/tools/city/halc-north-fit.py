"""The service elevation of the department store facing Shinjuku's west exit.
Run from frontend in fit: "$PY" -I tools/city/halc-north-fit.py .../09LD1639.zip
Only 1-D distances and counts are reported. See docs/realism/halc-north.md for
the survey, the licence and the difference between the two wall alignments.
"""
import argparse
from pathlib import Path
import runpy

import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.signal import find_peaks


def local(x, z, a, b):
    """From a towards b as seen from the street. Positive v faces the street."""
    delta = np.subtract(b, a)
    dx, dz = delta / np.linalg.norm(delta)
    return dx * (x - a[0]) + dz * (z - a[1]), dx * (z - a[1]) - dz * (x - a[0])


def spans(values, count=4, gap=.48):
    if not len(values):
        return []
    a = np.sort(values)
    groups = np.split(a, np.where(np.diff(a) > gap)[0] + 1)
    return [(round(float(g[0]), 3), round(float(g[-1]), 3), len(g)) for g in groups if len(g) >= count]


def drift(u, v, y):
    # Give each metre equal weight. Bright returns from individual details
    # can otherwise dominate the more sparsely sampled wall.
    mask = (v > -.5) & (v < 2) & (y >= 38.5) & (y < 50)
    points = []
    for m in range(60):
        here = mask & (u >= m) & (u < m + 1)
        if np.sum(here) >= 6:
            points.append([m + .5, np.median(v[here])])
    a, b = np.array(points).T
    fit = np.polyfit(a, b, 1)
    for _ in range(4):
        used = np.abs(np.polyval(fit, a) - b) < .165
        fit = np.polyfit(a[used], b[used], 1)
    print('drift u,constant', fit.round(4), 'metres', len(a), 'retained', np.sum(used),
          'residual 5,50,95%', np.percentile(b[used] - np.polyval(fit, a[used]), [5, 50, 95]).round(4))
    return v - np.polyval(fit, u)


def elevation(x, z, y, strength):
    u, v = local(x, z, (-989.35, 813.06), (-1048.16, 801.35))
    d = drift(u, v, y)
    # Use the projection, without the intensity threshold, to find the
    # short returns along the street. Measure only their back-to-front span.
    ahead = (u > 0) & (u < 60) & (d > .21) & (d < .75) & (y > 41) & (y < 42.6)
    for a, b, n in spans(u[ahead], 3, .55):
        keep = ahead & (u >= a - .001) & (u <= b + .001)
        print('projection', a, b, n, 'median u,y,d',
              np.median(np.vstack([u[keep], y[keep], d[keep]]), axis=1).round(3))
    # Group bright horizontal runs. Each peak reports a median height,
    # point count, and the starts and ends of its contiguous groups in u.
    levels = np.arange(40, 70.001, .05)
    for a, b in [(0, 6.6), (6.6, 33.5), (33.5, 43.5), (43.5, 58)]:
        bright = (u >= a) & (u < b) & (y >= 40.5) & (y < 70) & (abs(d) < .42) & (strength > 210)
        hist = np.histogram(y[bright], bins=levels)[0]
        peaks = find_peaks(gaussian_filter1d(hist.astype(float), 1.9), prominence=1.3, distance=10)[0]
        for p in peaks:
            keep = bright & (abs(y - levels[p] - .025) < .22)
            if np.sum(keep) >= 4:
                print('strip', a, b, '%.3f' % np.median(y[keep]), np.sum(keep), spans(u[keep]))


def stair(x, z, y):
    # The return wall is nearly perpendicular to the front. The adjacent
    # building also has an escape on this narrow side of the site.
    a, b = (-1048.16, 801.35), (-1050.35, 813.15)
    u, v = local(x, z, a, b)
    for lo, hi in [(38, 45), (46, 54), (55, 59), (59, 69)]:
        block = (y >= lo) & (y < hi) & (u > 0) & (u < 12) & (v > 0) & (v < 4.8)
        for name, mask, long, across in [
            ('inner', (v < .6) & (u < 6.2), u, v),
            ('outer', (v > 2.5) & (v < 3.7) & (u < 6.2), u, v),
            ('side', (u > 5.9) & (u < 6.9) & (v >= .6) & (v <= 2.5), v, u),
            ('beyond', (u >= 6.9) & (v >= 2.5) & (v < 3.7), u, v),
        ]:
            ok = block & mask
            if np.any(ok):
                print('return', lo, hi, name, np.sum(ok), 'along 5,95%',
                      np.percentile(long[ok], [5, 95]).round(3), 'across 10,50,90%',
                      np.percentile(across[ok], [10, 50, 90]).round(3))
    for name, pts in [
        ('store', [[-1051.89, 810.38], [-1051.19, 806.65]]),
        ('neighbour', [[-1051.88, 802.87], [-1052.66, 806.59]]),
    ]:
        print('stop', name, np.column_stack(local(*np.array(pts).T, a, b)).round(3))


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('archive', type=Path)
    args = ap.parse_args()
    read = runpy.run_path(str(Path(__file__).with_name('tokyo_cloud.py')))['read']
    xy = read(args.archive, [-1088, -982, 778, 831, 31, 96]).T
    elevation(*xy[:4])
    stair(*xy[:3])

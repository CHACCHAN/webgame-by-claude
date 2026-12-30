"""Measure the L Tower crossing, stairs and high points of the approaches.

Source: Tokyo Metropolitan Government, 2024 wards point cloud, CC BY 4.0.
Processing and limits are in docs/realism/l-deck.md. From frontend in models:
python3 -I tools/city/l-deck-fit.py /private/09LD1639.zip
"""
from argparse import ArgumentParser
from pathlib import Path
import runpy

import numpy as np


def frame(points, origin, end):
    d = np.subtract(end, origin)
    dx, dz = d / np.linalg.norm(d)
    basis = np.array([[dx, dz], [-dz, dx]])
    u, v = ((points[:, :2] - origin) @ basis.T).T
    return u, v, lambda a, b: np.array([a, b]) @ basis + origin


def crossing(points):
    u, v, plan = frame(points, (-1091, 866), (-1060, 844))
    y = points[:, 2]
    # The stairs and lift change the outline at the ends. Use only the
    # straight portion. Trim the isolated returns beyond the side panels.
    keep = (y >= 44.32) & (y <= 45.03) & (abs(v + .8) < 4.65) & (u >= 12.75) & (u <= 29.25)
    u, v, y = u[keep], v[keep], y[keep]
    rows = []
    for centre in np.arange(13., 29.1, .5):
        mask = abs(u - centre) < .25
        if mask.sum() < 40:
            raise ValueError(f'Too few returns at {centre}')
        rows.append([centre, *np.percentile(v[mask], [1.5, 98.5]), np.median(y[mask])])
    a, left, right, level = np.array(rows).T
    centre = np.polyfit(a, .5 * (left + right), 1)
    print('centre line at 0, 30 m', *(plan(t, np.polyval(centre, t)).round(3) for t in (0, 30)))
    for name, data in [('left', left), ('right', right), ('surface', level)]:
        slope, intercept = np.polyfit(a, data, 1)
        rms = np.mean((slope * a + intercept - data) ** 2) ** .5
        print('%s slope %.5f intercept %.3f RMS %.4f m' % (name, slope, intercept, rms))
    print('trimmed width p05/50/95', np.percentile(right - left, [5, 50, 95]).round(3))
    # The game uses a straight ramp between flat landings.
    np.testing.assert_allclose(level, 44.5 + (a - 11) * .019, atol=.024)


def cap(points, name, x0, x1, z0, z1):
    x, z, y = points[:, :3].T
    keep = (x > x0) & (x < x1) & (z > z0) & (z < z1) & (y > 47.86) & (y < 48.6)
    cloud = points[keep, :2]
    if len(cloud) < 200:
        raise ValueError(f'Too few returns at {name}')
    # Smallest enclosing rectangle, ignoring 0.5% at each end of each
    # axis. With a pitched roof this is the top of the canopy only.
    fits = []
    for theta in np.arange(-45., 45., .25):
        t = np.deg2rad(theta)
        r = np.array([[np.cos(t), -np.sin(t)], [np.sin(t), np.cos(t)]])
        lo, hi = np.percentile(cloud @ r, [.5, 99.5], axis=0)
        fits.append((np.prod(hi - lo), theta, (hi + lo) @ r.T / 2, hi - lo))
    _, angle, xy, size = min(fits, key=lambda q: q[0])
    print(name, len(cloud), 'centre', xy.round(3), 'dimensions', size.round(3),
          'angle', angle, 'height p10/50/90', np.percentile(y[keep], [10, 50, 90]).round(3))


def halc(points):
    """Cross sections facing outwards from the long south wall."""
    u, v, _ = frame(points, (-1050.46, 845.38), (-989.38, 857.01))
    y = points[:, 2]
    print('HALC distance along wall, number of returns, 2, 98% outward and median height')
    levels = []
    for centre in range(-4, 71):
        # Omit returns from the facade and structures out at the kerb.
        use = ((abs(u - centre) < .5) & (v > 0) & (v < 12)
               & (y >= 44.59) & (y < 45.08))
        if not use.any():
            raise ValueError(f'Missing a section at {centre} m')
        levels.append(np.median(y[use]))
        print('%3d %4d %6.2f %6.2f %6.2f' %
              (centre, use.sum(), *np.percentile(v[use], [2, 98]), levels[-1]))
    print('HALC elevation p05/50/95', np.percentile(levels, [5, 50, 95]).round(3))


def steps(points, name, p, q, width):
    u, v, _ = frame(points, p, q)
    y = points[:, 2]
    keep = (np.abs(v) < width / 4) & (y > 37) & (y < 47.3) & (u > -2) & (u < 16)
    u, y = u[keep], y[keep]
    print(name, 'metres, count, height p10/50/90')
    for distance in range(-1, 16):
        section = y[abs(u - distance) < .22]
        if len(section):
            print('%3d %3d' % (distance, len(section)), np.percentile(section, [10, 50, 90]).round(2))


if __name__ == '__main__':
    parser = ArgumentParser()
    parser.add_argument('archive', type=Path)
    parser.add_argument('--cloud-tool', type=Path, default=Path(__file__).with_name('tokyo_cloud.py'))
    args = parser.parse_args()
    cloud = runpy.run_path(str(args.cloud_tool))
    if args.archive.stem != cloud['tile'](-1071, 852):
        parser.error('Use the original 09LD1639.zip')
    sample = cloud['read'](args.archive, [-1120, -968, 810, 903, 29, 65])
    print(len(sample), 'returns')
    crossing(sample)
    halc(sample)
    cap(sample, 'lift', -1085.1, -1080.5, 867, 872)
    cap(sample, 'north cap', -1072, -1065.5, 839, 845)
    cap(sample, 'east cap', -1019, -1012, 859, 863)
    steps(sample, 'west stair', (-1094.55, 846.67), (-1085.32, 856.08), 2.4)
    steps(sample, 'north stair', (-1076.68, 831.03), (-1066.78, 841.81), 1.95)
    steps(sample, 'north canopy', (-1078.16, 832.35), (-1068.26, 843.13), 1.95)
    steps(sample, 'east stair', (-1027.6, 856.61), (-1013.4, 859.3), 1.8)
    steps(sample, 'east canopy', (-1027.9, 858.11), (-1013.72, 860.8), 1.8)

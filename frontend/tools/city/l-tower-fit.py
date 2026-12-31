"""Shinjuku L Tower. From frontend/ in fit, run
"$PY" tools/city/l-tower-fit.py [--photo path/to/C05.jpg] [--bands=file.json] [--ribbon=frame.jpg].
See docs/realism/l-tower.md for directions and sources.
"""
import json
from argparse import ArgumentParser
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter1d, map_coordinates
from scipy.optimize import least_squares
from scipy.signal import find_peaks, peak_widths

# Centres of the 23 clear strips on the west wall in C05 (metres).
WEST = np.array([149.99, 146.24, 142.45, 138.64, 134.87, 131.16, 127.43, 123.67, 119.90, 116.17,
                 112.47, 108.75, 105.03, 101.30, 97.59, 93.87, 90.14, 86.42, 82.70, 78.94, 75.23, 71.55, 67.83])
# Looking from the station, x=450 on KL01; points read in the original frame.
EAST = np.array([238.1, 278.7, 319.1, 359.8, 400.3, 441.0, 481.6, 522.2, 562.9, 603.6,
                 644.3, 685, 725.7, 766.4, 807.1, 847.8, 888.6, 929.3, 970, 1010.8,
                 1051.5, 1092.2, 1133, 1173.5, 1214.3, 1255.1, 1295.8])


def report(name, centres):
    n = np.arange(len(centres))
    slope, intercept = np.polyfit(n, centres, 1)
    err = centres - np.polyval([slope, intercept], n)
    print(name, len(n), 'first %.3f, step %.3f, RMS %.3f, max %.3f' %
          (intercept, slope, np.mean(err**2)**.5, np.abs(err).max()))
    return slope, intercept


def photo(path):
    """Kita-dori camera from kita-camera.ts, on the long west elevation."""
    from PIL import Image
    with Image.open(path) as source:
        if source.size != (2000, 1500):
            raise ValueError('Expected C05, 2000 × 1500')
        q = np.asarray(source.convert('L'), float)
    az, el, roll = np.deg2rad([26.80912, 15.69, .06])
    f, cx = 1435.18, 988.52
    d = np.arctan((cx - 1000) * np.cos(el) / f)
    ys = np.arange(64, 158, .02)[::-1]
    zs = np.linspace(47, 51, 25)[None, :]
    angle = -np.arctan(338 / 5027)
    x = -1172.93 - zs * np.sin(angle) + 1426.64456
    z = 831.98 + zs * np.cos(angle) - 809.03113
    y = ys[:, None] - 40.29
    u = z * np.cos(az) - x * np.sin(az)
    v = z * np.sin(az) + x * np.cos(az)
    depth = (v * np.cos(d) - u * np.sin(d)) * np.cos(el) + y * np.sin(el)
    h = (u * np.cos(d) + v * np.sin(d)) * f / depth + 1000 - cx
    m = -y * f / (depth * np.cos(el))
    points = [1133 + m * np.cos(roll) + h * np.sin(roll), cx + h * np.cos(roll) - m * np.sin(roll)]
    band = gaussian_filter1d(map_coordinates(q, points, order=1).mean(axis=1), 5)
    i = find_peaks(-band, distance=145, prominence=25)[0]
    widths, _, left, right = peak_widths(-band, i)
    print('C05 mean width at half prominence %.3f m' % np.mean(widths * .02))
    return ys[0] - .01 * (left + right)


def samples(path, view, x, y, z):
    """Luminance along a section of the mesh from a fixed game camera."""
    from PIL import Image
    with Image.open(path) as source:
        if source.size != (1280, 720):
            raise ValueError(f'Expected {view}, 1280 × 720')
        q = np.asarray(source.convert('L'), float)
    views = Path(__file__).resolve().parents[3] / 'docs/realism/views/l-tower.json'
    _, eye, target, cfg = next(row for row in json.loads(views.read_text()) if row[0] == view)
    eye = np.array(eye, float)
    forward = np.array(target, float) - eye
    forward /= np.linalg.norm(forward)
    right = np.cross(forward, [0, 1, 0])
    right /= np.linalg.norm(right)
    up = np.cross(right, forward)
    f = 360 / np.tan(np.deg2rad(.5 * cfg['fov']))
    vectors = np.stack(np.broadcast_arrays(x, y, z), axis=2) - eye
    depth = vectors @ forward
    points = [359.5 - f * (vectors @ up) / depth, 639.5 + f * (vectors @ right) / depth]
    if min(points[0].min(), points[1].min()) < 0 or points[0].max() >= 719 or points[1].max() >= 1279:
        raise ValueError('Probe outside image')
    return map_coordinates(q, points, order=1)


def sill(path):
    """Exposed sliver of a lit room at the corner facing the west walk."""
    # Edge 20, starting at its north end. Probe the old inset pane at
    # 8.7 cm depth. In the new mesh these rays should meet the stone.
    us = np.linspace(.22, 4.6, 200)[None, :]
    dx, dz = np.array([-4.85, 4.76]) / np.hypot(4.85, 4.76)
    x = -1169.72 + dx * us + dz * .087
    z = 879.69 + dz * us - dx * .087
    y = np.linspace(39.12, 39.28, 25)[:, None]
    peak = samples(path, 'elt-foot', x, y, z).max(axis=0)
    print(path, 'West corner: %d/%d over 80, brightest %.1f/255' %
          (np.sum(peak > 80), peak.size, peak.max()))


def ribbon(path):
    """Elevations of the upper west openings in a dawn-elt-ribbon frame."""
    ys = np.arange(98, 159, .02)[::-1]
    zs = np.linspace(41, 50, 49)[None, :]
    angle = -np.arctan(338 / 5027)
    x = -1172.93 - zs * np.sin(angle)
    z = 831.98 + zs * np.cos(angle)
    strip = samples(path, 'elt-ribbon', x, ys[:, None], z)
    band = gaussian_filter1d(strip.mean(axis=1), 5)
    i, properties = find_peaks(-band, distance=120, prominence=4)
    if not i.size:
        raise ValueError('No dark strips found')
    widths, _, left, right = peak_widths(-band, i)
    peaks = ys[0] - .01 * (left + right)
    # Keep the 13 reference centres with at least one storey of
    # clearance on both sides. Count the extra row at the top separately.
    reference = WEST[:13]
    residual = np.min(np.abs(peaks[:, None] - reference), axis=0)
    print(path, 'Highest %.3f m, %d above 152 m, median width %.3f m' %
          (peaks.max(), np.sum(peaks > 152), np.median(widths * .02)))
    print('Detected %d bands, least prominence %.2f/255' % (len(peaks), properties['prominences'].min()))
    print('Nearest to 13 centres in C05, RMS %.3f m, max %.3f m' %
          (np.mean(residual**2)**.5, residual.max()))


def station(path):
    """From KL01, average strips across the east end of the south wing."""
    from PIL import Image
    with Image.open(path) as source:
        if source.size != (1067, 1600):
            raise ValueError('Expected KL01, 1067 × 1600')
        q = np.asarray(source.convert('L'), float)
    y = np.arange(170, 1320, .1)[:, None]
    x = np.arange(407, 535)[None, :]
    v = y + (x - 450) * ((1350 - y) / 1210 * .1)
    points = [v, np.broadcast_to(x, v.shape)]
    band = gaussian_filter1d(map_coordinates(q, points, order=1).mean(axis=1), 8)
    i = find_peaks(-band, distance=280, prominence=18)[0]
    widths, _, left, right = peak_widths(-band, i)
    print('KL01 median width at half prominence %.3f px' % np.median(widths * .1))
    return 170 + .05 * (left + right)


# Coordinates on the stepped east elevation. Skip re-entrant corners,
# hidden by the end of the wing closer to the station. The upper edge of
# the west wall provides another baseline at right angles to the east.
PLAN = np.array([(52.38, 52.3), (52.37, 37.47), (46.41, 30.12), (28.21, 16.25),
                 (22.57, 6.03), (14.85, 0), (0, 52.31)])
ROOF = {
    'KL01': [(391.6, 117.8), (553.6, 133.1), (617, 172), (706, 264),
             (779, 299), (807, 329), (340, 345)],
    'KL02': [(580, 81), (721.8, 111.8), (755.8, 149.1), (377, 262)],
}
END = {
    'KL01': [(392, 233.5), (389, 1296), (553, 248), (552, 1295)],
    'KL02': [(580, 194), (579, 1272), (725, 221), (725, 1265)],
}


def project(name, cam, points):
    xx, zz, eye, theta, scale, cy, roll, tilt = cam
    x, z, y = np.asarray(points).T - np.array([xx, zz, eye])[:, None]
    u = x * np.sin(theta) - z * np.cos(theta)
    d = -(x * np.cos(theta) + z * np.sin(theta))
    v = d * np.sin(tilt) - y * np.cos(tilt)
    depth = d * np.cos(tilt) + y * np.sin(tilt)
    cx = 533.5 if name == 'KL01' else 600.5
    return np.c_[cx + (u * np.cos(roll) - v * np.sin(roll)) * scale / depth,
                 cy + (v * np.cos(roll) + u * np.sin(roll)) * scale / depth]


def calibrate(name):
    # KL02 shows the front steps edge-on. Beyond the second return the
    # background tower obscures the top against an almost identical shade.
    p = PLAN if name == 'KL01' else PLAN[[0, 1, 2, 6]]
    roof = np.c_[p, np.full(len(p), 160.3)]
    end = np.c_[np.repeat(p[:2], 2, axis=0), [149.9, 52.79] * 2]

    def residual(cam):
        a = project(name, cam, roof) - ROOF[name]
        b = project(name, cam, end) - END[name]
        return np.r_[a.ravel(), b.ravel(), cam[6] * 200, cam[7] * 400]

    fit = least_squares(residual, [250, 80, 45, .2, 2200, 1380, 0, 0], loss='soft_l1', f_scale=2)
    errors = fit.fun[:-2]
    print(name, 'roof and windows, %d px coordinates, RMS %.2f, max %.2f' %
          (len(errors), np.mean(errors**2)**.5, np.abs(errors).max()))
    print('predicted east ends at 53.10 m', np.round(project(name, fit.x,
          [[70.05, 55.57, 53.1], [70.05, 30.08, 53.1], [40.45, .81, 53.1]]), 1).tolist())
    return fit.x


if __name__ == '__main__':
    options = ArgumentParser()
    options.add_argument('--photo', type=Path)
    options.add_argument('--station', type=Path)
    options.add_argument('--bands', type=Path)
    options.add_argument('--ribbon', type=Path, action='append', default=[])
    options.add_argument('--sill', type=Path, action='append', default=[])
    args = options.parse_args()
    report('C05 (m)', WEST)
    report('KL01 (px)', EAST)
    for name in ROOF:
        calibrate(name)
    if args.bands:
        mesh = np.asarray(json.loads(args.bands.read_text()))[::-1]
        if mesh.shape != (27, 2):
            raise ValueError('Expected 27 pairs of elevations from l-tower-survey.ts')
        heights = mesh[:, 1] - mesh[:, 0]
        err = mesh[:len(WEST)].mean(axis=1) - WEST
        print('West openings, mean height %.3f m, centres RMS %.3f m, max %.3f m' %
              (heights.mean(), np.mean(err**2)**.5, np.abs(err).max()))
        np.testing.assert_allclose(heights, 1.28, atol=.001)
        np.testing.assert_allclose(err, 0, atol=.125)
    if args.photo:
        np.testing.assert_allclose(photo(args.photo), WEST, atol=.006)
    if args.station:
        np.testing.assert_allclose(station(args.station), EAST, atol=.06)
    for frame in args.ribbon:
        ribbon(frame)
    for frame in args.sill:
        sill(frame)

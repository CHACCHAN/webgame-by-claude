"""Measure the west and south elevations of the Shinjuku Nomura Building.

Run from frontend in fit. Plain invocation reproduces the calculations
from the observations below. Optional --photo path/to/NM04.jpg repeats
the search for window rows. Further arguments can be city-look JPEGs
from nomura-nm04 with the lens shift of docs/realism/nomura.md.
--service path/to/dawn-nomura-service.jpg checks the vent transition.
"""
import argparse
import json
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter1d, map_coordinates
from scipy.optimize import least_squares
from scipy.signal import find_peaks

# Coordinates east and south of (-1408, 768) in metres, absolute y, u, v
# on the original 1067 × 1600 NM04. First the top of the two office wings,
# then the two corners of the projecting south service core below them.
CORNERS = np.array([
    [74.59, -23.88, 242, 414, 372],
    [57.34, 24.81, 242, 632, 43],
    [90.64, 36.82, 242, 816, 222],
    [68.81, 29.77, 242, 696, 96],
    [79.90, 33.65, 242, 766, 170],
    [67.94, 32.19, 219.1, 725, 225],
    [77.77, 35.68, 219.1, 786, 284],
])
# x of the same edges at y=1400, except the right wing's inner corner
# which is hidden behind the narrower service core.
EDGES = np.array([384, 635, 856, 715, 741, 811])
# x at y=1400 of the 34 dark window columns averaged between y=480 and
# y=1390 along converging verticals. The seam at the corner is excluded.
BAYS = {
    'NM04': [386.2, 391.6, 397.3, 402.9, 408.8, 414.7, 420.7, 426.9, 433.0,
             439.3, 445.7, 452.2, 458.8, 465.4, 472.4, 479.2, 486.4, 493.6,
             500.7, 508.3, 515.7, 523.5, 531.5, 539.3, 547.6, 555.8,
             565.5, 573.4, 582.7, 591.6, 601.0, 610.4, 619.6, 628.9],
    'NM05': [387.4, 392.9, 398.6, 403.0, 409.7, 415.6, 421.5, 427.4, 433.6,
             439.6, 446.0, 452.1, 458.7, 465.1, 471.8, 478.6, 485.4, 492.3,
             499.4, 506.5, 513.8, 521.3, 528.9, 536.5, 544.4, 552.3,
             560.4, 568.6, 576.9, 585.5, 594.2, 603.0, 612.0, 621.2],
}
# Estimated heights of 41 regular rows in NM04, above the sign ring.
ROWS = np.array([
    72.96, 76.38, 80.06, 83.66, 87.7, 91.44, 94.88, 98.56, 102.56,
    105.82, 109.52, 113.72, 116.90, 121.16, 124.32, 128.02, 131.72,
    135.38, 139.72, 142.86, 147.18, 150.20, 153.92, 157.64, 161.30,
    165.0, 168.7, 172.4, 176.06, 179.8, 183.46, 187.1, 190.78, 194.5,
    198.12, 201.84, 205.48, 209.22, 212.8, 216.52, 220.26,
])


def project(xzy, camera, centre=(533.5, 800)):
    px, pz, py, yaw, pitch, roll, focal, shift = camera
    x, z, y = (xzy - [px, pz, py]).T
    u = z * np.cos(yaw) - x * np.sin(yaw)
    v = x * np.cos(yaw) + z * np.sin(yaw)
    depth = v * np.cos(pitch) + y * np.sin(pitch)
    u = u * focal / depth
    v = (v * np.sin(pitch) - y * np.cos(pitch)) * focal / depth
    return np.stack([centre[0] + u * np.cos(roll) - v * np.sin(roll),
                     centre[1] + shift + v * np.cos(roll) + u * np.sin(roll)], axis=1)


def intercept(xz, camera, y):
    p, q = [project(np.c_[xz, np.full(len(xz), h)], camera) for h in [38, 235]]
    return p[:, 0] + (y - p[:, 1]) * (q[:, 0] - p[:, 0]) / (q[:, 1] - p[:, 1])


def constraints(camera):
    corners = project(CORNERS[:, :3], camera) - CORNERS[:, 3:]
    edges = intercept(CORNERS[[0, 1, 2, 3, 5, 6], :2], camera, 1400)
    # Regularise a near-level, shifted lens at eye height by the kerb.
    return np.r_[corners.ravel(), edges - EDGES,
                 (camera[2] - 41.3) * 4, camera[5] * 700, camera[7] / 85]


def error(delta):
    return f'RMS {np.sqrt(np.mean(delta**2)):.3f}, max {np.max(np.abs(delta)):.3f}'


def pitch(h):
    n = np.arange(len(h))
    line = np.polyfit(n, h, 1)
    return f'{len(n)} rows, first {line[1]:.3f}, pitch {line[0]:.3f}, {error(h - np.polyval(line, n))} m'


def dark_rows(path, camera, game=False):
    """Averaged luminance on 91 projected verticals. Compare upper-storey
    darkness to the next bright sill, skipping the two corner returns.
    """
    from PIL import Image
    with Image.open(path) as source:
        gray = np.asarray(source.convert('L'), float)
    h = np.arange(43, 242, .02)
    camera = camera.copy()
    if game:
        camera[5] = 0  # The game camera stays level across the image.
    samples = []
    for t in np.linspace(.065, .94, 91):
        x, z = CORNERS[0, :2] * (1 - t) + CORNERS[1, :2] * t
        u, v = project(np.c_[np.full(len(h), x), np.full(len(h), z), h], camera).T
        if game:
            u = (u - 533.5) * gray.shape[0] / 1600 + gray.shape[1] / 2
            v = v * gray.shape[0] / 1600
        samples.append(map_coordinates(gray, [v, u], order=1))
    curve = gaussian_filter1d(np.mean(samples, axis=0), 5)
    peaks = find_peaks(-curve, distance=135, prominence=6)[0]
    rows = h[peaks]
    region = (h >= 71) & (h < 223)
    return rows[(rows > 71) & (rows < 223)], curve[region]


def describe(path, rows, curve, photo=None):
    # A smaller count can mean low contrast or an obstruction. It does
    # not imply a taller storey, so only fit a complete set of 41 rows.
    full = len(rows) == len(ROWS)
    print(path, pitch(rows) if full else f'{len(rows)} dark bands')
    print('  71-223 m, mean luminance by height, p10/50/90', np.percentile(curve, [10, 50, 90]).round(1))
    if photo is not None:
        # Suppress the broad gradient from sun and shade (2 m sigma,
        # 20 mm sampling). Keep the same heights and the same camera.
        a, b = (v - gaussian_filter1d(v, 100) for v in (curve, photo))
        if np.std(a) > 0 and np.std(b) > 0:
            print(f'  local contrast correlation with NM04 {np.corrcoef(a, b)[0, 1]:.3f}')
        if full:
            print('  against NM04', error(rows - ROWS), 'm')


def service(path):
    """Mean brightness of both openings where individual blades disappear.
    Sample their middle halves along seven verticals per opening.
    """
    from PIL import Image
    with Image.open(path) as image:
        gray = np.asarray(image.convert('L'), float)
    views = Path(__file__).resolve().parents[3] / 'docs/realism/views/nomura.json'
    _, eye, target, options = next(v for v in json.loads(views.read_text()) if v[0] == 'nomura-service')
    x, y, z = np.array(eye, float)
    u, v, w = np.array(target, float) - [x, y, z]
    h, width = gray.shape
    focal = .5 * h / np.tan(np.radians(options['fov']) * .5)
    camera = [x, z, y, np.arctan2(w, u), np.arctan2(v, np.hypot(u, w)), 0, focal, 0]
    height = np.arange(64, 80, .02)
    print(path, 'mean luminance, 4 m bands from 64 to 80 m')
    for slot in [.29, .71]:
        values = []
        for t in np.linspace(slot - .023, slot + .023, 7):
            px, pz = CORNERS[5, :2] * (1 - t) + CORNERS[6, :2] * t
            points = np.c_[np.full(len(height), px - 1408), np.full(len(height), pz + 768), height]
            uv = project(points, camera, (width / 2, h / 2))
            if not ((uv > 0) & (uv < [width - 1, h - 1])).all():
                raise ValueError('service point out of frame')
            values.append(map_coordinates(gray, uv.T[::-1], order=1))
        curve = np.mean(values, axis=0).reshape(4, -1)
        print(f'  {slot:.2f}', 'mean', curve.mean(axis=1).round(1), 'std', curve.std(axis=1).round(1))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--photo')
    parser.add_argument('--service', action='append', default=[])
    parser.add_argument('renders', nargs='*')
    args = parser.parse_args()
    cam = least_squares(constraints, [-50, 110, 40, -.56, .24, 0, 1650, 320],
                        loss='soft_l1', f_scale=4).x
    xyz = cam[[0, 2, 1]] + [-1408, 0, 768]
    aim = xyz + 100 * np.array([np.cos(cam[3]), np.tan(cam[4]), np.sin(cam[3])])
    print('NM04', xyz.round(5), 'aim', aim.round(5))
    print('vertical FOV, roll, shift', np.degrees(2 * np.arctan(800 / cam[6])),
          np.degrees(cam[5]), cam[7])
    print('NM04 corner coordinates and edges, 20 ties', error(constraints(cam)[:-3]), 'px')
    for label, x in BAYS.items():
        i = np.arange(len(x))

        def residual(q):
            return q[0] + q[1] * i / (1 + q[2] * i) - x

        fit = least_squares(residual, [x[0], 5, -.006])
        print(label, len(i), 'bays in perspective', error(fit.fun), 'px')
    t = (np.arange(34)[:, None] + .5) / 34
    xz = CORNERS[0, :2] * (1 - t) + CORNERS[1, :2] * t
    print('NM04 west, surveyed 34 bays', error(intercept(xz, cam, 1400) - BAYS['NM04']), 'px')
    print('NM04', pitch(ROWS))
    print('NM04 rounded grid', error(ROWS - (72.8 + 3.69 * np.arange(len(ROWS)))), 'm')
    photo = None
    if args.photo:
        rows, photo = dark_rows(args.photo, cam)
        describe(args.photo, rows, photo)
    for path in args.renders:
        rows, curve = dark_rows(path, cam, True)
        describe(path, rows, curve, photo)
    for path in args.service:
        service(path)


if __name__ == '__main__':
    main()

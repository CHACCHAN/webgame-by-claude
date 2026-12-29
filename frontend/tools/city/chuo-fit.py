"""Fit the west elevation in CH00. Inputs are readings at height 1120 pixels.
Run in the fit container. Neither the photo nor a network connection is needed.
"""
import json
import sys

import numpy as np
from scipy.optimize import least_squares

# Midpoints of the two dark columns, from bottom to top. Every 13th row
# belongs to the taller transfer storey. The first window is partly clipped.
LEFT = [
    1084.3, 961, 852.1, 763.5, 689.8, 627.6, 574.4, 528.4, 487.9, 452.2, 420.6, 391.8, 354,
    326.1, 305.8, 287.3, 270.3, 254.2, 240, 226.2, 213.7, 201.6, 190.4, 180, 170.2, 156.5,
    146.4, 138.5, 131.1, 124, 117.6, 111.2, 105, 99.1, 93.5, 88.5, 83.5, 78.7, 72.2,
    66.4, 62.4, 58.5, 54.6, 50.7, 47.6, 44, 40.9, 37.5, 34.4, 31.6, 28.3, 24.8,
]
RIGHT = [
    1100.2, 967.6, 859.4, 770.1, 695.3, 632.2, 577.8, 531.8, 491.2, 454.7, 422.5, 393.2, 355,
    327, 306.2, 287.9, 270.8, 254.7, 240.2, 226.5, 213.9, 202.1, 190.7, 180.8, 170.9, 157.1,
    147.3, 139.4, 132.2, 124.9, 118.5, 111.7, 105.7, 100, 94.5, 89, 84, 79.2, 72.8,
    66.9, 63, 58.8, 55.1, 51.5, 47.9, 44.3, 41.5, 38.1, 35, 31.9, 28.8, 25.2,
]
# Slits and corners of projecting windows, in the same coordinates.
SLITS = [
    (12, [193, 236, 278, 577, 619, 662], 355),
    (25, [289, 316, 342, 522, 548, 575], 157),
    (38, [332, 350, 368, 497, 515, 534], 71),
]
# Storey, column, left, right, top, bottom. Read the face of the frame,
# excluding the triangular underside in shadow. No right edge marked
# where the projected sky is indistinguishable from the stone.
FRAMES = [
    (4, 2, 158.8, 183.1, 666.8, 707.5),
    (4, 9, 644.3, None, 674.2, 715.6),
    (5, 2, 179.7, 202, 607.3, 641.8),
    (5, 9, 628, None, 613.5, 648.4),
    (6, 2, 197.7, 219, 556, 585.6),
    (6, 9, 615.1, None, 561.4, 591.3),
    (7, 2, 213, 234.4, 511.7, 537.6),
    (7, 9, 602.9, None, 516.1, 542.4),
    (8, 2, 226.3, 247, 473, 495.4),
    (8, 9, 592.5, None, 476.5, 499.5),
    (9, 2, 238.2, 257.9, 438.2, 458),
    (9, 9, 583.4, None, 441.6, 462),
    (10, 2, 248.8, 266.1, 407.3, 425),
    (10, 9, 575.2, None, 410.2, 428.3),
    (11, 2, 258.1, 273.1, 379.5, 395.6),
    (11, 9, 568.1, None, 381.8, 398.6),
]


def project(camera, points):
    """Image plane is perpendicular to the sight line. Z is outward."""
    x, y, z, yaw, pitch, roll, focal, k = camera
    ca, cb, cr = np.cos([yaw, pitch, roll])
    sa, sb, sr = np.sin([yaw, pitch, roll])
    axes = [[ca, 0, sa], [-sa * sb, cb, ca * sb], [sa * cb, sb, -ca * cb]]
    rays = (np.asarray(points) - [x, y, z]) @ np.transpose(axes)
    uv = rays[:, :2] / rays[:, 2:]
    angle = np.array([[cr, sr], [sr, -cr]])
    return [420, 560] + (uv @ angle) * (focal * (1 + k * (uv ** 2).sum(axis=1, keepdims=True)))


def levels(bottom, belt):
    row = np.arange(52)
    return bottom + row * 3.65 + (row // 13 + 0.5 * (row % 13 == 12)) * (belt - 3.65)


def target(shape):
    bottom, belt, recess, width, height = shape
    rows = levels(bottom, belt)
    columns = [(u, rows[j], -recess) for u in (-7.5, 7.5) for j in range(52)]
    slits = [((i - 5.5) * 3, rows[j], -recess) for j, _, _ in SLITS for i in (0, 1, 2, 9, 10, 11)]
    frames = [((i - 5.5) * 3 + dx * width, rows[j] + dy * height, 0)
              for j, i, *_ in FRAMES for dx, dy in ((-.5, .5), (.5, -.5))]
    return np.array(columns + slits + frames)


def readings(camera, points):
    coords = project(camera, points)
    columns = coords[:104, 1] - np.r_[LEFT, RIGHT]
    slits = coords[104:122] - np.array([(x, y) for _, xs, y in SLITS for x in xs])
    frames = coords[122:] - np.array([p for _, _, a, b, t, u in FRAMES for p in ((a, t), (b, u))], dtype=float)
    return columns, slits.ravel(), frames[np.isfinite(frames)]


start = np.array([-2, 0.6, 28.7, .054, .82, 0, 760, 0, 8, 5.9, .48, 1.55, 2.02])
scale = np.array([4, 1.2, 2, .12, .12, .03, 80, .015, 2, .8, .4, .4, .45])


def residual(params):
    a, b, c = readings(params[:8], target(params[8:]))
    return np.r_[a, b * .65, c, (params - start) / scale]


result = least_squares(residual, start, loss='soft_l1', f_scale=2, x_scale='jac')
if not result.success:
    raise RuntimeError(result.message)
print(np.round(result.x, 5))


def compare(mode, points):
    assert points.shape == (154, 3)
    groups = readings(result.x[:8], points)
    for label, r in zip(('vents', 'slits', 'frames', 'overall'), (*groups, np.concatenate(groups))):
        rms, maximum = np.sqrt(np.mean(r ** 2)), np.max(abs(r))
        print(mode, label, len(r), round(rms, 3), round(maximum, 3))


compare('fit', target(result.x[8:]))
if len(sys.argv) > 1:
    with open(sys.argv[1], encoding='utf8') as file:
        mesh = json.load(file)
    for name in ('near', 'far'):
        compare(name, np.array(mesh[name]))

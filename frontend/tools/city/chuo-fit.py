"""Fit the west elevation in CH00 and check the eight X bracings in CH05.
Reported residuals are at image height 1120 pixels.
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


# East end, CH05. For measuring, the four corners at 1120 px high
# were mapped onto (0…549) × (0…2159). This made it easier to separate
# the diagonal members from the windows behind them. The lowest crossbar
# is hidden by a tree. Only crossbar ends are used to set the projection.
RECT = [(0, 0), (549, 0), (549, 2159), (0, 2159)]
IMAGE = [(473, 74), (544, 216), (592, 1017), (521, 1017)]
LEFT_BEAM = [(176, 55), (187, 221), (195, 403), (206, 600), (223, 812),
             (234, 1047), (250, 1309), (262, 1601)]
RIGHT_BEAM = [(349, 55), (364, 221), (383, 401), (404, 596), (425, 809),
              (450, 1045), (478, 1308), (511, 1604)]
JOINT = [(268, 137), (281, 310), (295, 500), (310, 703),
         (330, 927), (352, 1174), (377, 1450), (404, 1762)]


def homography(points, target):
    a, b = [], []
    for (x, y), (u, v) in zip(points, target, strict=True):
        a.extend([[x, y, 1, 0, 0, 0, -x*u, -y*u], [0, 0, 0, x, y, 1, -x*v, -y*v]])
        b.extend((u, v))
    return np.append(np.linalg.lstsq(a, b, rcond=None)[0], 1).reshape((3, 3))


def project_2d(matrix, points):
    projected = np.c_[points, np.ones(len(points))] @ matrix.T
    return projected[:, :2]/projected[:, 2:]


def street_camera():
    # An approximate 3-D pose for a game view of CH05. Long and short
    # sides in metres, with the axes along the building. The lens shift,
    # roll and eye height are not uniquely recoverable from this view.
    l, w = 59.36/2, 45.55/2
    points = np.array(
        [[l+.71, 6.24+(52-i*6)*3.68, 9.06*side] for side in [1, -1] for i in range(8)]
        + [[l+.66, 6.24+(49-i*6)*3.68, 0] for i in range(8)]
        + [[l, 205.4, w], [-l, 205.4, w], [l, 205.4, -w], [l, 6.24, w]])
    corners = np.array([[473, 74], [263, 182], [544, 216], [521, 1017]])
    controls = project_2d(homography(RECT, IMAGE), LEFT_BEAM + RIGHT_BEAM + JOINT)
    target = np.r_[controls, corners]

    def project(k, xyz=points):
        x, z, yaw, pitch, roll, f, cx, cy = k
        a, p, r = np.radians([yaw, pitch, roll])
        right = np.array([np.sin(a), 0, -np.cos(a)])
        forward = np.array([-np.cos(a)*np.cos(p), np.sin(p), -np.sin(a)*np.cos(p)])
        up = np.cross(right, forward)
        delta = xyz - np.array([x, 1.5, z])
        scale = f/(delta @ forward)
        u, v = (delta @ right)*scale, -(delta @ up)*scale
        return np.stack((cx + u*np.cos(r) - v*np.sin(r), cy + v*np.cos(r) + u*np.sin(r)), axis=1)

    def residual(k):
        dv = project(k) - target
        dv[-4:] *= 2
        return np.r_[dv.ravel(), (k[6]-373)/8, (k[7]-560)/35, k[4]/.65]

    fit = least_squares(residual, [85, 168, 60, 22, 0, 930, 373, 560], x_scale='jac')
    if not fit.success:
        raise RuntimeError(fit.message)
    k = fit.x
    axis = np.arctan2(-11.4, 58.25)
    c, s = np.cos(axis), np.sin(axis)
    x, z = np.array([[c, -s], [s, c]]) @ k[:2] + [-1458.17, 895.25]
    angle = axis + np.radians(k[2])
    aim = [x - 140*np.cos(angle), 40.8 + 140*np.tan(np.radians(k[3])), z - 140*np.sin(angle)]
    print('CH05', np.round([x, 40.8, z], 2), np.round(aim, 2), round(np.degrees(np.arctan(560/k[5]))*2, 2))
    print('CH05 3-D fit', np.round(k, 2), 'RMS', round(np.sqrt(np.mean((project(k)-target)**2)), 2))

    def check_screen(mode, screen):
        # Upper edge of the southern row, measured after fitting the street
        # camera. Its position follows these two corners, not vice versa.
        xy = project(k, np.asarray(screen))
        error = xy - [[297, 150], [429, 82]]
        print(mode, 'CH05 enclosure', np.round(xy, 2).ravel(), 'RMS', round(np.sqrt(np.mean(error**2)), 2))
        assert np.max(np.abs(error)) < 2

    return check_screen


def compare_braces(mode, mesh):
    original = homography(RECT, IMAGE)
    expected = project_2d(original, LEFT_BEAM + RIGHT_BEAM)
    girders = np.array(mesh['girders'])[:, :8, :2].reshape((-1, 2))
    # 50 mm difference between junctions and girder faces is neglected.
    camera = homography(girders, expected)
    ends = project_2d(camera, girders) - expected
    hubs = np.array(mesh['hubs'])[:, :2]
    assert hubs.shape == (8, 2)
    check = project_2d(camera, hubs) - project_2d(original, JOINT)
    for label, errors in [('beam ends', ends), ('X centres', check)]:
        print(mode, label, errors.size, round(np.sqrt(np.mean(errors**2)), 3), round(np.max(abs(errors)), 3))


compare('fit', target(result.x[8:]))
check_screen = street_camera()
if len(sys.argv) > 1:
    with open(sys.argv[1], encoding='utf8') as file:
        mesh = json.load(file)
    for name in ('near', 'far'):
        compare(name, np.array(mesh[name]))
        compare_braces(name, mesh['braces'][name])
        check_screen(name, mesh['braces'][name]['screen'])

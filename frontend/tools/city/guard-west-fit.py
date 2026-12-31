"""Reproject sighted features behind the viaduct. Data and limitations in
docs/realism/guard-west.md. No picture files are loaded; pixel centres are
measured from the top left. Distances and absolute heights are in metres.
"""
import json
import sys

import numpy as np
from scipy.optimize import least_squares


blocks = {b['id']: b for b in json.load(open(sys.argv[1]))}
DRUM = '-2_1/4/26'
WEDGE = '-2_1/4/7'
LOW = '-2_1/4/17'
CORNER = '-2_1/8/23'
NORTH = '-2_1/4/0'
GLASS = '-3_1/1/10'
STEPS = '-3_1/11/16'
WEST = '-3_1/10/4'
BEHIND = '-3_1/9/0'


def rim(name, index, height):
    x, z = blocks[name]['ring'][index]
    return x, height, z


def top(name, level):
    return [[x, r['top'][0], z] for r in blocks[name]['roofs']
            if r['top'][0] >= level for x, z in r['ring']]


# Each pair is a visible corner, or an extreme of the roof facing the lens.
# The near corners locate the camera. The towers help separate focal length
# from tilt. Roof edges in the survey include parapets but not their aerials.
night = [
    (rim(DRUM, 1, 79.65), (1157, 577)),
    (rim(DRUM, 0, 79.65), (1250, 573)),
    (rim(WEDGE, 3, 66.2), (1276, 708)),
    (rim(WEDGE, 2, 66.2), (1394, 728)),
    (rim(CORNER, 1, 78.1), (766, 631)),
    (rim(CORNER, 0, 78.1), (881, 625)),
    ((STEPS, 155, 0), (634, 414)),
    ((STEPS, 155, 1), (712, 385)),
    ((STEPS, 155, 2), (987, 459)),
    ((WEST, 236, 0), (1061, 273)),
    ((WEST, 236, 1), (1288, 199)),
    ((WEST, 236, 2), (1328, 222)),
    ((BEHIND, 236, 1), (1428, 261)),
    ((BEHIND, 236, 2), (1495, 302)),
]

# Oblique view in daylight. The cap of the left-hand pier and the little
# sign against the railway are estimates. This is a framing aid, not part
# of an independent check on their sizes.
cross = [
    (rim(GLASS, 2, 169.9), (965, 94)),
    (rim(GLASS, 1, 169.9), (1263, 70)),
    ((GLASS, 169, 2), (1344, 173)),
    (rim(WEDGE, 3, 77.0), (233, 42)),
    (rim(WEDGE, 2, 77.0), (490, 168)),
    (rim(LOW, 4, 55.3), (607, 312)),
    (rim(NORTH, 4, 70.8), (2023, 0)),
]


def lens(p, wh):
    x, z, yaw, pitch, roll, f, y = p
    a, b, c = np.deg2rad([yaw, pitch, roll])
    centre = np.array(wh) * 0.5

    def uv(pts):
        vx, h, vz = (np.array(pts) - [x, y, z]).T
        along = vx * np.sin(a) - vz * np.cos(a)
        right = vx * np.cos(a) + vz * np.sin(a)
        up = h * np.cos(b) - along * np.sin(b)
        depth = along * np.cos(b) + h * np.sin(b)
        u = (right * np.cos(c) + up * np.sin(c)) / depth
        v = (right * np.sin(c) - up * np.cos(c)) / depth
        return np.array([u, v]).T * f + centre
    return uv


def point(uv, obj):
    if isinstance(obj[0], str):
        name, level, index = obj
        out = uv(top(name, level))
        return out[np.argmin(out[:, index % 2] * (1 if index < 2 else -1))]
    return uv(obj)


def fit(wh, marks, guess, scale):
    def scores(p):
        uv = lens(p, wh)
        return np.array([point(uv, obj) - target for obj, target in marks])

    def error(p):
        return np.r_[scores(p).ravel(), 12 * (p - guess) / scale]
    result = least_squares(error, guess, x_scale='jac', loss='soft_l1', f_scale=12)
    print('eye x z, yaw pitch roll, focal, height', np.round(result.x, 3))
    diff = scores(result.x)
    print('RMS per axis, peak', np.round([np.sqrt(np.mean(diff**2)), np.max(np.abs(diff))], 2))
    for (_, target), row in zip(marks, diff):
        print(' ', target, *np.round(row, 1))
    p = result.x
    flat = p.copy()
    flat[4] = 0
    print('RMS and maximum per axis at zero roll',
          np.round([np.sqrt(np.mean(scores(flat)**2)), np.max(np.abs(scores(flat)))], 2))
    x, z, a, b, _, f, y = p
    aim = [x + 100 * np.sin(np.radians(a)), y + 100 * np.tan(np.radians(b)), z - 100 * np.cos(np.radians(a))]
    print('eye', np.round([x, y, z], 3), 'target', np.round(aim, 3),
          'vertical 16:9 fov (crop or fit)',
          np.round(2 * np.degrees(np.arctan(np.array([wh[0] * 9 / 16, wh[1]]) / (2*f))), 3))


def actual(file, frame, marks, size):
    # Re-read the camera from city-look, including terrain height,
    # corrected aim, aspect and rounding. Three puts right, up,
    # backwards and eye in the four columns of matrixWorld.
    record = next(json.loads(line[len(frame) + 1:]) for line in open(file)
                  if line.startswith(frame + ' '))
    matrix = np.asarray(record['view']).reshape(4, 4).T
    w, h = record['size']
    f = h * 0.5 / np.tan(np.radians(record['fov']) * 0.5)
    centre = np.array([w, h]) * 0.5

    def project(pts):
        local = (np.asarray(pts) - matrix[:3, 3]) @ matrix[:3, :3]
        return local[..., :2] / -local[..., 2:] * [f, -f] + centre

    # The much longer lens across the crossing cuts off both near signs
    # and tower caps in a 16:9 vertical crop. Keep its complete height.
    scale = h / size[1] if frame == 'dawn cross' else w / size[0]
    diff = np.array([point(project, obj) - centre - (target - np.asarray(size) / 2) * scale
                     for obj, target in marks])
    print(frame, 'game RMS per axis and peak, px', np.round(
        [np.sqrt(np.mean(diff**2)), np.max(np.abs(diff))], 2))


if __name__ == '__main__':
    fit((2000, 1333), night, [-842, 709, -110, 12.55, 0, 1730, 34.7],
        [15, 9, 12, 7, 0.5, 280, 1.2])
    fit((2200, 1467), cross, [-864, 739, -75.8, 8.7, 0, 3930, 33.1],
        [5, 4, 5, 7, 0.5, 180, 1.0])
    if len(sys.argv) > 2:
        actual(sys.argv[2], 'night overpass', night, (2000, 1333))
        actual(sys.argv[2], 'dawn cross', cross, (2200, 1467))

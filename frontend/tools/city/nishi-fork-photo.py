"""Fit the upper-fork view to 1200 x 800 pixel measurements from photo 43.
In models, from frontend: python3 -I tools/city/nishi-fork-photo.py

Angles in radians. No image is read, resampled or embedded. S, D and
elevations are those in nishi-fork-fit.py. The rendered road rises less
steeply, so estimate the closest view from its surface separately.
"""
from math import atan, cos, sin, tan, pi
from pathlib import Path
import json
import numpy as np

# Each control is a centre or a point on a horizontal edge, never the
# position of an individual return. S, D, pavement y, height, x, y.
TARGETS = [
    ('left disc', 7.29, -4.978, 62.42, 4.911, 277, 362),
    ('right disc', 7.42, 4.406, 62.45, 4.894, 925, 355),
    ('left display', 7.99, -2.16, 62.48, 8.84, 470, 91),
    ('right display', 8.04, 1.91, 62.49, 8.82, 746, 91),
    ('plate centre', 32.39, -.816, 64.64, 2.878, 629, 533),
    ('top lens', 30.98, -.73, 64.52, 1.638, 628, 578),
    ('cushion top', 29.8, -.77, 64.42, .92, 627, 606),
    ('nose crown', 26.43, -.60, 64.11, .858, 628, 608),
    ('nose foot', 26.43, -.60, 64.11, .02, 628, 640),
    ('limit', 40.24, -7.29, 65.27, 5.74, 442, 454),
    ('left arrow', 40.35, -7.54, 65.27, 6.94, 442, 432),
]


def project(q, scene):
    s, d, y, yaw, pitch, focal = q
    x, z, h = (scene - [s,d,y]).T
    along = x*cos(yaw) + z*sin(yaw)
    scale = focal/(along*cos(pitch) + h*sin(pitch))
    return np.column_stack([600 + scale*(z*cos(yaw)-x*sin(yaw)),
                            400 - scale*(h*cos(pitch)-along*sin(pitch))])


def solve(scene, pixels, omit=-1):
    q = np.array([-11., .1, 62.5, 0., .2, 1300.])
    step = np.diag([.0001, .0001, .0001, 1e-6, 1e-6, .001])
    keep = np.arange(len(pixels)) != omit
    for _ in range(40):
        current = project(q, scene)
        j = np.column_stack([((project(q+h, scene)-current)[keep]/h.sum()).flatten() for h in step])
        correction, _, rank, _ = np.linalg.lstsq(j, (pixels-current)[keep].flatten(), rcond=None)
        if rank != len(q):
            raise ValueError('camera controls do not constrain the fit')
        q += correction
        if np.linalg.norm(correction) < 1e-6:
            return q
    raise ValueError('camera fit failed to converge')


def world(s, d, y):
    dx, dz = .8221020879655908, -.5693401065818356
    return [round(-2021.855+dx*s-dz*d, 3), f'{y:.3f}', round(1971.18+dz*s+dx*d, 3)]


def camera(q):
    s, d, y, yaw, pitch, f = q
    eye = world(s, d, y)
    aim = world(s+30*cos(yaw), d+30*sin(yaw), y+30*tan(pitch))
    return ['gantry-photo', eye, aim, {'clock': 1798098528, 'fov': round(360*atan(400/f)/pi, 4),
                                       'tod': ['dawn', 'night']}]


def main():
    values = np.array([row[1:] for row in TARGETS])
    scene = np.column_stack([values[:, :2], values[:, 2]+values[:, 3]])
    pixels = values[:, 4:]
    q = solve(scene, pixels)
    missed = np.zeros(len(pixels))
    for i in range(len(pixels)):
        other = solve(scene, pixels, i)
        missed[i] = np.linalg.norm(project(other, scene)[i]-pixels[i])

    # Keep the distance, heading and field of view. The deck height
    # under the camera is 61.83 m. Aim from 1.52 m above that deck and
    # change only the pitch to account for the difference in grade.
    eye = q.copy()
    eye[2] = 63.35
    game = scene.copy()
    game[:, 2] = np.array([62.245]*4 + [62.46]*5 + [62.48]*2) + values[:, 3]
    for _ in range(5):
        p = project(eye, game)
        up = eye.copy()
        up[4] += .00001
        v = (project(up, game)-p)/.00001
        eye[4] += np.sum((pixels-p)*v)/np.sum(v*v)
    residual = np.linalg.norm(project(q, scene)-pixels, axis=1)
    detour = np.linalg.norm(project(eye, game)-pixels, axis=1)
    print('S, D, height, yaw, pitch, focal length', q.round(5).tolist())
    print('pitch for game deck', round(float(eye[4]), 6))
    for (name, *_), a, b in zip(TARGETS, project(q, scene), project(eye, game)):
        print(name, 'photo model', a.round(1).tolist(), 'game model', b.round(1).tolist())
    for title, values in [('fit', residual), ('hold one out', missed), ('game', detour)]:
        print(f'{title} in pixels, mean {values.mean():.2f} maximum {values.max():.2f}')
    # On a 1280 by 720 frame the source image covers the middle
    # 1080 by 720: take x to 100 + .9*x, y to .9*y.
    path = Path(__file__).resolve().parents[3] / 'docs/realism/views/nishi-gantry.json'
    saved = json.loads(path.read_text())
    candidate = camera(eye)
    if [row for row in saved if row[0] == candidate[0]] != [candidate]:
        raise ValueError(f'check saved view against {candidate}')
    print(json.dumps(candidate))


if __name__ == '__main__':
    main()

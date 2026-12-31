"""Intersect independent sight lines to the L0 panels and blue points.

python3 -B tools/cross.py [--omit c09]
Input pixels are those of marks.json, at the working width of 1920.
Left and right marks with the same absolute index constrain one point,
mirrored about the centre. Zero fixes the centre. The shell stays out of
the solve. In particular a stripe need not meet the current upper deck.
"""
import argparse
import json
from pathlib import Path

import numpy as np

from measure import C, S

DATA = Path(__file__).resolve().parents[1]
CAMS = {key: value for f in ('cams.json', 'c09.json')
        for key, value in json.loads((DATA / f).read_text())['cams'].items()}
MARKS = json.loads((DATA / 'marks.json').read_text())

# Numbers denote homologous corners, not distances. None omits an
# observation with no confident correspondence on another car.
PAIRS = {
    'face': {'c07': [-1, 1], 'c12': [-1, 1]},
    'lip': {'c07': [-2, -1, 0, 1, 2], 'c12': [-2, -1, 0, 1, 2]},
    'hatch': {'c07': [1, 2, 3, 4], 'c12': [-2, -1, -3], 'c09': [-2, -3]},
    'stripes': {'c07': [0, -1, 1, -2, -3, 2, 3, 4, 5, 6, 7],
                'c12': [-6, -7, -4, -5, -2, -3, 0, 2, 3],
                'c09': [-6, -4, -2, 0], 'c04': [6, 7, 4, 5]},
    'ridge': {'c07': [-1, 0, 1], 'c12': [-1, 0, 1]},
    'swoosh': {'c07': [1, 2], 'c12': [-1, -2], 'c09': [-1, -2], 'c04': [1, 2, None, None, None, None]},
    'grille': {'c04': [1, 2, 3, 4], 'c07': [1, 2, 3, 4]},
}


def sightings(omit=None):
    groups = {}
    for field, maps in PAIRS.items():
        for camera, ids in maps.items():
            if camera == omit:
                continue
            for index, pixel in zip(ids, MARKS[camera][field], strict=True):
                if index is None:
                    continue
                sign = int(np.sign(index))
                groups.setdefault((field, abs(index)), []).append((camera, sign, pixel))
    return groups


def project(xyd, camera, sign):
    *c, (w, h) = CAMS[camera]
    x, y, d = xyd
    return C.project(c, [[x*sign, y, S.NOSE_TIP-d]], w, h)[0, :2]


def misses(xyd, rays):
    return np.array([project(xyd, camera, sign) - pixel for camera, sign, pixel in rays])


def intersect(rays):
    # Solve the two plane equations per sight line. Reweight by inverse
    # depth to minimise errors in pixels instead of world distances.
    planes = []
    for camera, sign, (u, v) in rays:
        *cam, (w, h) = CAMS[camera]
        d, r, up = C.basis(*cam[3:6])
        a = np.array([cam[6]*r - (u-w/2)*d, cam[6]*up + (v-h/2)*d])
        b = a @ cam[:3]
        a[:, 0] *= sign
        planes.append((a, b, d * [sign, 1., 1.], d @ cam[:3]))
    x = np.array([0., 2., 12.])
    for _ in range(5):
        ab = np.vstack([np.column_stack([a, b])/max(d @ x - t, 1.) for a, b, d, t in planes])
        x = np.linalg.lstsq(ab[:, :3], ab[:, 3], rcond=None)[0]
    return np.array([*x[:2], S.NOSE_TIP - x[2]])


def height(x, d):
    upper = S.section(d)[S.J_WIDE:][::-1]
    return np.interp(abs(x), *upper.T, right=np.nan)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--omit', choices=CAMS)
    args = p.parse_args()
    print('name      x      y      d     y-top (mm)   RMS (px)     reprojection errors (px)')
    for (field, i), rays in sightings(args.omit).items():
        if len(rays) < 2:
            continue
        x, y, d = point = intersect(rays)
        miss = np.linalg.norm(misses(point, rays), axis=1)
        rms = np.sqrt(np.mean(miss**2))
        dh = 1000*(y-height(x, d)) if field in ('hatch', 'stripes', 'ridge') else np.nan
        print(f'{field+str(i):8} {x:.3f}  {y:.3f}  {d:6.3f}  {dh:7.1f}     {rms:.2f}      ',
              ' '.join(f'{c}:{e:.1f}' for (c, _, _), e in zip(rays, miss)))


if __name__ == '__main__':
    main()

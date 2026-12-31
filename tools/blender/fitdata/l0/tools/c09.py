"""Recover c09 without moving the sensors or forcing two different end cars to match.

    python3 -B tools/c09.py OUT.json
    python3 -B tools/sil.py overlay OUT.json c09 ROOT ROOT/c09-overlay.png

The visible flank is the right one (negative x). The lamp seen to the
right of the camera window still belongs to positive x. Keep these two
observations separate. Check independent roof stripes after the solve.
"""
import json
import sys
from pathlib import Path

import numpy as np

import cam as C

DATA = Path(__file__).resolve().parents[1]


def solve():
    anchors = json.loads((DATA/'cams.json').read_text())['points']
    photo = json.loads((DATA/'annot.json').read_text())['c09']
    w, h = photo['size']
    points, pixels = [], []
    for label, uv in photo['pts'].items():
        key = label.rsplit('_', 1)[0]
        # The side doors and blue chevron are held out.
        if key.startswith(('bt', 'bl', 'door')):
            continue
        points.append(anchors[key])
        pixels.append(uv)
    # Edges of the upper blue band where the first two bellows cut
    # through it. The widths of the cars constrain transverse position.
    for key, top, bottom in [
            ('J1', (868, 477), (867, 490)),
            ('J2', (588, 395), (586, 404))]:
        z = anchors[key][2]
        points.extend([(-1.34, 2.63, z), (-1.39, 2.40, z)])
        pixels.extend([top, bottom])
    pixels = np.array(pixels)
    points = np.array(points)
    scale = np.array([1.5] * (len(points)-4) + [3.] * 4)
    focal = photo['f_exif']

    def residuals(cam):
        xyz = C.project(cam, points, w, h)
        err = (xyz[:, :2] - pixels) / scale[:, None]
        return np.r_[err.ravel(), (cam[6]/focal-1)/photo['f_sig'], cam[5]/0.04]

    best = None
    for f in (focal, 2*focal, 0.7*focal):
        c, _ = C.from_pnp(points, pixels, w, h, f)
        if c is None:
            continue
        cam, cost = C.lm(residuals, c)
        uvz = C.project(cam, points, w, h)
        if cam[0] < 0 and cam[2] > 21 and cam[6] > 0 and np.all(uvz[:, 2] > 0):
            if best is None or cost < best[0]:
                best = cost, cam, uvz
    if best is None:
        raise ValueError('no fit with the full train ahead of the camera')
    cost, cam, uvz = best
    err = np.linalg.norm(uvz[:, :2] - pixels, axis=1)
    rms = np.sqrt(np.mean(err ** 2))
    print('c09', cam.round(4), 'RMS', round(rms, 2), 'px', err.round(1))
    if rms > 3.5:
        raise ValueError('check the side and positions of the landmarks')
    return {'cams': {'c09': [*cam.round(8), [w, h]]}, 'rms': {'c09': round(float(rms), 6)}}


if __name__ == '__main__':
    Path(sys.argv[1]).write_text(json.dumps(solve(), indent=2)+'\n')

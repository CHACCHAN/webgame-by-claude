"""Look for broken transverse lid seams in the 1920 x 1080 game stills.
The sample band is +/- 2 pixels around the upper surface. Reference the
brighter of two adjacent clear bands: the slotted panel can enter one
side, as can the second seam of the 90000. JPEG, grain, swatches, slopes
and shadows all affect this test. This measures visibility, not accuracy.
Run in models: OPENBLAS_NUM_THREADS=1 python3 -B seams.py ROOT/game-final ...
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image


# Half width, naked arch crown, shoulder fall, transverse joints in the
# leading car frame. On 30000 compare the middle and the nearest of three.
LIDS = {
    '30000': (.83, 4.039, .158, (.14, -5.105)),
    '50000': (.90, 4.041, .166, (-1.23, .75)),
    '80000': (.865, 4.056, .261, (-1.10, 1.10)),
    '90000': (.94, 4.0993, .238, (-1.095, -.865)),
}
CAMERAS = {
    'chase': ([0., 7.5, -8.1], [0., 3.68, 1.]),
    'offset': ([.035, 7.5, -8.1], [.035, 3.68, 1.]),
    'detail': ([3.5, 5.9, 4.6], [0., 3.70, 0.]),
}


def project(series, z, view, cameras=None):
    """Reproject the 12 chords per half cover as in barrel(). For
    early stills without saved poses, assume 66 degrees and zero roll.
    """
    w, h, drop, _ = LIDS[series]
    eye, at = CAMERAS[view]
    # Stay between the fasteners at the sides.
    x = np.linspace(-.34, .34, 401)
    k = np.abs(x)*12/w
    i = k.astype(int)
    y = h+.004-drop*(i*i+(k-i)*(2*i+1))/144
    if cameras is not None:
        matrix = np.array(cameras[view]['matrix']).reshape(4, 4).T
        u, v, _, w = matrix @ np.vstack((x, y, np.full_like(x,z), np.ones_like(x)))
        assert (w > 0).all()
        return np.array([960*(1+u/w), 540*(1-v/w)])
    eye = np.array(eye)
    d = at-eye
    d /= np.linalg.norm(d)
    a = np.cross(d, [0, 1, 0])
    a /= np.linalg.norm(a)
    camera = np.array([a, np.cross(a, d), d])
    u, v, depth = (np.stack((x, y, np.full_like(x, z)), 1)-eye).dot(camera.T).T
    f = 540/np.tan(np.radians(33))
    return np.array([960+f*u/depth, 540-f*v/depth])


def contrast(image, series, z, view, cameras):
    u, v = project(series, z, view, cameras)
    order = np.argsort(u)
    u, v = u[order], v[order]
    columns = np.arange(int(np.ceil(u[0])), int(u[-1]))
    y = np.interp(columns+.5, u, v).astype(int)
    assert y.min() >= 5 and y.max() < image.shape[0]-5
    values = image[y[:, None]+np.arange(-5, 6), columns[:, None]]
    light = np.maximum(values[:, :3].mean(1), values[:, -3:].mean(1))
    return light-values[:, 3:8].min(1)


def measure(path, narrow=False, nominal=False):
    print(path, 'series view Z columns visible(%) longest_gap(px) median std')
    for series, (_, _, _, joints) in LIDS.items():
        poses = path/series/'edwards-dawn.json'
        cameras = None
        if not nominal and poses.exists():
            data = json.loads(poses.read_text())
            assert data['id'] == 'tobu'+series
            cameras = data['cameras']
        if narrow and series == '90000':
            joints = (-1.055, -.905)
        for view in CAMERAS:
            if cameras is not None:
                diff = [project(series, z, view, cameras)-project(series, z, view) for z in joints]
                error = np.linalg.norm(diff, axis=1).max()
                print('projection', series, view, 'vs nominal max px', round(error, 3))
            with Image.open(path/series/f'edwards-dawn-{view}.jpg') as source:
                assert source.size == (1920, 1080)
                image = np.asarray(source.convert('L'), dtype=np.float32)
            for z in joints:
                diff = contrast(image, series, z, view, cameras)
                visible = diff > 15
                marked = np.flatnonzero(np.r_[True, visible, True])
                longest = np.diff(marked).max()-1
                print(series, view, z, diff.size, round(100*visible.mean()), longest,
                      round(float(np.median(diff)), 1), round(float(diff.std()), 1))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('path', nargs='+', type=Path)
    parser.add_argument('--narrow', action='store_true', help='90000 before 230 mm spacing (69b04e39)')
    parser.add_argument('--nominal', action='store_true', help='assume 66 degrees and zero roll')
    args = parser.parse_args()
    for path in args.path:
        measure(path, args.narrow, args.nominal)

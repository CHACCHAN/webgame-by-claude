"""Joint pinhole fit in metres. No images needed. From this directory: python3 solve.py
(numpy, scipy). Pixel origin upper left, x right, y down, principal point at image centre.
Indices are zero-based in ref/list.json. The two signs name the car's x sides, not the
near/far sides. Pin heights and distances from the tip are estimates with priors,
*not* surveyed dimensions. Outline and stripe samples are traced separately.
"""
from pathlib import Path
import json

import numpy as np

HERE = Path(__file__).resolve().parent
OBS = json.loads((HERE / 'observations.json').read_text())
# Positive half in (x, height above rail, distance behind tip); prior sigma in m.
# Only body dimensions and game datums fixed. Widen uncertain priors (doors, cabin).
PINS = {
    'gap':   ([1.658, 1.99, 26.5], [0, .045, 0]),  # inter-car bellows at belt
    'door':  ([1.60, 3.16, 14.45], [0, .05, .65]),  # crew door, top centre
    'sill':  ([1.675, 1.30, 14.45], [0, .015, .65]),
    'lamp':  ([.24, 2.84, 7.6], [.025, .08, .50]),  # outer lens centres
    'foot':  ([.55, 2.28, 6.2], [.06, .12, .45]),  # wiper pivots
    'side':  ([.82, 2.47, 8.85], [.10, .2, .55]),  # aft extremity of side glass
    'rear':  ([.64, 2.86, 8.9], [.10, .15, .45]),  # aft upper corner
    'belt':  ([1.20, 1.59, 4.9], [.18, .12, 1.0]),  # belt's point
    'tip':   ([0, 1.06, 0], [0, .08, 0]),  # centre of paint break
    'peak':  ([0, 1.60, 1.33], [0, .12, .55]),  # cover joint on centreline
    'seam':  ([1.07, 1.06, 1.14], [.07, .08, .4]),  # joint at colour break
    'base':  ([.52, .55, .65], [.09, .09, .38]),  # end of straight lower joint
    'notch': ([0, .46, .92], [0, .10, .55]),  # central recess
}
KEYS = list(PINS)


def project(cam, points, size):
    """Camera = eye xyz, yaw/pitch/roll (rad), focal length px. Input x,y,d."""
    a, b, c = cam[3:6]
    d = np.array([np.sin(a)*np.cos(b), np.sin(b), np.cos(a)*np.cos(b)])
    r = np.array([-np.cos(a), 0., np.sin(a)])
    u = np.cross(r, d)
    m = np.array([np.cos(c)*r + np.sin(c)*u, np.sin(c)*r - np.cos(c)*u, d])
    q = (points * [1, 1, -1] + [0, 0, 14] - cam[:3]) @ m.T
    return q[..., :2] * cam[6] / q[..., 2:] + np.array(size) / 2, q[..., 2]


def solve():
    from scipy.optimize import least_squares
    # Focal priors from Exif, sensor size and where known sensor crop. Unknown
    # framing after cropping is absorbed by attitude and uncertainty in f.
    cam0, ix, sign, xy, sigma = [], [], [], [], []
    for i, v in OBS.items():
        x, y, z = v['eye']
        cam0.append([x, y, z, np.pi, 0., v['roll'], v['f']])
        keys = v['pins'].keys()
        ix.append([KEYS.index(k.rstrip('+-')) for k in keys])
        sign.append(np.array([[-1 if k.endswith('-') else 1, 1, 1] for k in keys]))
        xy.append(np.array(list(v['pins'].values())))
        std = dict(gap=4, door=7, sill=6, lamp=2, foot=3, side=10, rear=5, belt=11, tip=11, peak=4, seam=3, base=5, notch=7)
        sigma.append(np.array([std[k.rstrip('+-')] for k in keys])[:,None] * (.52 if i == '8' else 1))
    cam0 = np.array(cam0)
    prior, uncertainty = np.array(list(PINS.values())).transpose(1,0,2)
    free = uncertainty > 0
    initial = np.r_[cam0.ravel(), prior[free]]

    def split(x):
        points = prior.copy()
        points[free] = x[cam0.size:]
        return x[:cam0.size].reshape(cam0.shape), points

    def residual(x, show=False):
        cams, pts = split(x)
        res = [(pts-prior)[free]/uncertainty[free], (pts[1,2]-pts[2,2])/.005]
        for k, (i,v) in enumerate(OBS.items()):
            c = cams[k]
            uv, _ = project(c, pts[ix[k]] * sign[k], v['size'])
            err = uv - xy[k]
            if 'crown' in v:
                top, _ = project(c, np.array([[0, 3.65, 14.6]]), v['size'])
                res.append((top[0,1]-v['crown']) / (2 if i=='8' else 5))
            if show:
                print(i, c.round(4), 'pin rms px', round(np.sqrt((err**2).sum(1).mean()),2))
                print(' ', ' '.join(f'{name} {a:.0f},{b:.0f}' for name,(a,b) in zip(v['pins'],err)))
            res.extend([(err / sigma[k]).ravel(), (c[6]/v['f'] - 1) / (.18 if i in ('8','9') else .07),
                        (c[5]-v['roll'])/.055, (c[1]-v['eye'][1]) / (4 if i == '6' else 1.2)])
        return np.hstack(res)

    sol = least_squares(residual, initial, x_scale='jac', loss='soft_l1', f_scale=2, max_nfev=250)
    residual(sol.x, True)
    cams, pts = split(sol.x)
    pins = dict(zip(KEYS, pts.round(5).tolist()))
    for name,p in pins.items():
        print(name, p)
    return dict(pins=pins, cameras=dict(zip(OBS, cams.round(9).tolist())))


if __name__ == '__main__':
    (HERE / 'bundle.json').write_text(json.dumps(solve(), indent=1) + '\n')

"""Side fairing measurements at the original, fixed working cameras.
Check the visible polylines by distance to the nearest projected segment,
not by equating partially obscured ends. Print signed width clearance for
the two lines of fasteners. Run with python3 -B tools/fairing.py.
"""
import numpy as np
from cross import C, S, MARKS, CAMS


def closest(path, pts):
    delta = np.diff(path, axis=0)
    ap = np.array(pts)[:, None, :] - path[:-1]
    t = np.clip(np.sum(ap*delta, axis=-1)/np.sum(delta*delta, axis=-1), 0., 1.)
    return np.linalg.norm(ap-t[:, :, None]*delta, axis=2).min(axis=1)


def run():
    ds = np.linspace(*S.BAY, 301)
    ribs = [S.section(d) for d in ds]
    for label, x, y in [('rail', 1.428, S.BAY_TOP(ds)), ('sill', 1.411, S.BAY_LOW(ds))]:
        under = np.array([np.interp(h, p[:, 1], p[:, 0]) for h, p in zip(y, ribs)])
        print(label, 'minimum clearance %.1f mm at d=%.3f' % ((x-under.max())*1000., ds[under.argmax()]))
        for camera, sign in [('c07', 1), ('c12', -1), ('c09', -1)]:
            path = np.column_stack([np.full(len(ds), x*sign), y, S.NOSE_TIP-ds])
            *cam, size = CAMS[camera]
            uv = C.project(cam, path, *size)[:, :2]
            delta = closest(uv, MARKS[camera][label])
            print(camera, 'RMS %.2f px' % np.mean(delta**2)**.5, delta.round(1))


if __name__ == '__main__':
    run()

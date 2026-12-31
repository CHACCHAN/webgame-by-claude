"""L0 side stripes. Solve the two points on the fixed shell and check
the flanks against independent column readings on c04, c07 and c12.

    python3 -B tools/side_ink.py

Old and new *paint* both use the current shell. All distances in metres
behind the fitted tip, residuals in pixels at an image width of 1920.
"""
import json

import numpy as np

from cross import C, S, DATA, CAMS, sightings, misses

TIP = (12.75, 2.14)
SPLIT = (14.1, 2.27)
OLD = (
    (TIP, (13.5, 2.30), (14.4, 2.44), (15.2, 2.56), (16.2, 2.625), (17., 2.63)),
    (SPLIT, (15., 2.335), (16., 2.385), (17., 2.40)),
    (SPLIT, (15., 2.284), (16., 2.285)),
    (TIP, (13.4, 2.17), (14.1, 2.205), (15., 2.20), (16., 2.20)),
)
OLD = [[(d - S.REF_TIP + S.NOSE_TIP, y) for d, y in curve] for curve in OLD]
EDGES = json.loads((DATA/'side_edges.json').read_text())


def side(d, y):
    xs, ys = S.section(d).T
    return np.array([np.interp(y, ys, xs), y, d])


def apex(index):
    rays = sightings()['swoosh', index]
    old = OLD[index-1][0]

    def residuals(a):
        return misses(side(*a), rays).reshape(-1)

    p, _ = C.lm(residuals, np.array(old), steps=10, eps=np.full(2, .0001))
    print('tip' if index == 1 else 'fork', 'd y', p.round(3), ' '.join(r[0] for r in rays))
    for label, a in [('old', old), ('new', S.SIDE_INK[index-1][0])]:
        print(label, np.linalg.norm(misses(side(*a), rays), axis=1).round(1))


def error(camera, rows, curves):
    *cam, size = CAMS[camera]
    lines = S.side_ink(curves)
    paths = []
    for i, edge in enumerate(curves):
        ds = np.linspace(edge[0][0], 20., 161)
        xyz = np.array([side(d, y) for d, y in zip(ds, lines(ds)[i])])
        xyz[:, 2] = S.NOSE_TIP - ds
        if camera == 'c12':
            xyz[:, 0] *= -1
        paths.append(C.project(cam, xyz, *size)[:, :2])

    def closest(p, q):
        ab = np.diff(p, axis=0)
        aq = q-p[:-1]
        t = np.clip(np.sum(aq*ab, axis=1)/np.sum(ab*ab, axis=1), 0., 1.)
        return np.min(np.linalg.norm(aq-t[:, None]*ab, axis=1))

    return np.array([closest(paths[i], (u, v))
                     for u, *vs in rows
                     for i, v in zip((0, 3) if len(vs) == 2 else range(4), vs, strict=True)])


if __name__ == '__main__':
    apex(1)
    apex(2)
    for key, rows in EDGES.items():
        for label, curves in [('old', OLD), ('new', S.SIDE_INK)]:
            e = error(key, rows, curves)
            print(key, label, 'n=%d RMS %.2f max %.2f' % (len(e), np.mean(e**2)**.5, e.max()))
    d = np.linspace(S.SWOOSH_TIP[0], 28., 5000)
    top, high, low, bottom = S.side_lines(d)
    fork = d > S.FORK[0]
    assert np.all(top >= bottom)
    assert np.all((top > high)[fork] & (high > low)[fork] & (low > bottom)[fork])
    assert np.array_equal(high[~fork], low[~fork])

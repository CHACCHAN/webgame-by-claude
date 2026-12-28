"""Fit the rising upper deck and the chevron together.

python3 -B tools/fit_rise.py PRIVATE_REVIEW out.json
Keep the cameras, stripe widths, side, floor and length of the cab fixed.
The high view on c09 and the grazing view of the tips on c04
disagree with the c07/c12 pair. Print errors on all of them.
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np

from cross import C, S, CAMS, height, misses, sightings
from profile import SPANS

X = np.array([0., .22, .30, .47, .61, .69, .92, .97])
# The table and chevron on v3.9.0 (d measured from the physical nose).
OLD = np.array([1.657, 1.807, 2.233, 2.58, 3.116])
BEFORE = np.array([6.6 - S.REF_TIP + S.NOSE_TIP, 3.3, 0.])
RAYS = sightings()


def sections(controls):
    """Keep the preceding cap solution and replace just the rise heights."""
    table = np.array(S._NOSE)
    table[6:11, 1] = controls
    return table


def tips(params):
    return np.polynomial.polynomial.polyval(X, params)


def edges(root):
    obs = {}
    for camera, spans in SPANS.items():
        mask = cv2.imread(str(root/'masks'/f'{camera}.png'), 0)
        for k in ('rise', 'crest'):
            step = 5 if camera == 'c12' else 11
            xs = np.concatenate([np.arange(a, b, step) for a, b in spans[k]])
            ink = mask[:, xs] == 255
            if not ink.any(axis=0).all():
                raise ValueError('Unmarked columns in '+camera)
            obs[camera, k] = xs, ink.argmax(axis=0)
    return obs


EDGES = json.loads((Path(__file__).resolve().parents[1]/'stripe_edges.json').read_text())


def edge_errors(xyz, chevron, widths):
    # A mark records where the colour changes in a row of the image.
    # Compare with the closest point on the projected edge, rather than
    # horizontally across an almost level curve on c04.
    both = np.r_[-widths[:0:-1], widths[1:]]
    ds = S.NOSE_TIP-xyz[:, 0, 2]
    half = xyz[:, xyz.shape[1]//2::-1]
    deck = np.array([np.interp(abs(both), *row[:, :2].T) for row in half])
    d = np.linspace(np.polynomial.polynomial.polyval(abs(both), chevron), 15., 61)
    xyz = np.empty((*d.shape, 3))
    xyz[:, :, 0] = both
    xyz[:, :, 1] = np.array([np.interp(t, ds, y) for t, y in zip(d.T, deck.T)]).T
    xyz[:, :, 2] = S.NOSE_TIP-d
    distances = {}
    for camera, rows in EDGES.items():
        *cam, size = CAMS[camera]
        uv = C.project(cam, xyz.reshape(-1, 3), *size)[:, :2].reshape(*d.shape, 2)
        marks = [(start+j, x, y) for y, start, *cols in rows
                 for j, x in enumerate(cols)]
        which, u, v = np.array(marks).T
        projected = uv[:, which.astype(int)]
        ab = np.diff(projected, axis=0)
        ap = np.stack([u, v], axis=-1) - projected[:-1]
        t = np.clip(np.sum(ab*ap, axis=2)/np.sum(ab*ab, axis=2), 0., 1.)
        delta = ap-t[:, :, None]*ab
        nearest = np.argmin(np.sum(delta*delta, axis=2), axis=0)
        distances[camera] = delta[nearest, np.arange(len(marks))]
    return distances


def upper_deck():
    # Sample longitudinal lines on the shoulder and crown. The outer edge
    # at each column is the upper envelope of their projections. At a
    # fold a single projected polyline may cross the column more than once.
    xyz = []
    for d in np.linspace(1.2, 19., 90):
        # Use the untrimmed shell from before the bogie bay and vents.
        half = S.half_section(S.NOSE.params(d))[S.J_WIDE::2]
        ring = np.vstack([half, half[-2::-1]*[-1., 1.]])
        xyz.append(np.column_stack([ring, np.full(len(ring), S.NOSE_TIP-d)]))
    return np.stack(xyz)


def height_errors(obs, xyz):
    errors = {}
    for camera, cam in CAMS.items():
        if camera not in SPANS:
            continue
        uv = C.project(cam[:7], xyz.reshape(-1, 3), *cam[7])[:, :2].reshape(*xyz.shape[:2], 2)
        x, y = uv.transpose(2, 0, 1)
        for k in ('rise', 'crest'):
            xs, expected = obs[camera, k]
            i, a, b = np.nonzero((xs[:, None, None] < x[1:]) != (xs[:, None, None] < x[:-1]))
            q = (xs[i]-x[a, b])/(x[a+1, b]-x[a, b])
            out = np.full(len(xs), np.inf)
            np.minimum.at(out, i, y[a, b] + q*(y[a+1, b]-y[a, b]))
            if not np.isfinite(out).all():
                raise ValueError('No projected shoulder for '+camera)
            errors[camera, k] = out-expected
    return errors


def paint_errors(params, ridge):
    groups = {key: [] for key in CAMS}
    for name, xs, ds in (('stripes', X, tips(params)), ('ridge', [0., .584], [ridge]*2)):
        for j, (x, d) in enumerate(zip(xs, ds)):
            rays = RAYS[name, j]
            err = misses((x, height(x, d), d), rays)
            for (key, _, _), dist in zip(rays, err):
                groups[key].append(dist)
    return {k: np.array(v) for k, v in groups.items()}


def robust(r, s):
    # Linear growth of the squared objective for large residuals.
    return r/np.sqrt(1.+abs(r)/s)


def report(obs, control, params, ridge):
    S.set_nose(sections(control).tolist())
    print('height', control.round(4), 'chevron', params.round(4), 'ridge', round(ridge, 3))
    print('d', tips(params).round(3))
    xyz = upper_deck()
    for (c, part), v in height_errors(obs, xyz).items():
        print(c, part, 'RMS %.2f' % np.mean(v**2)**.5)
    for key, errs in edge_errors(xyz, params, X).items():
        distances = np.linalg.norm(errs, axis=1)
        print(key, 'edges n=%d RMS %.2f p95 %.2f' % (len(errs), np.mean(distances**2)**.5, np.percentile(distances, 95)))
    for key, errs in paint_errors(params, ridge).items():
        distances = np.linalg.norm(errs, axis=1)
        print(key, 'blue n=%d RMS %.2f' % (len(errs), np.mean(distances**2)**.5), distances.round(1))


def fit(root):
    cv2.setNumThreads(1)
    obs = edges(root)
    report(obs, OLD, BEFORE, 13.39)

    def unpack(a):
        c = np.r_[OLD[:4] + np.array([.040, .065, .036, .039])*np.tanh(a[:4]), 3.10]
        return c, np.array([5.8, 3.85, 0.]) + np.array([.46, .65, .50])*np.tanh(a[4:7]), 13.39+.15*np.tanh(a[7])

    def residuals(a):
        control, params, ridge = unpack(a)
        S.set_nose(sections(control).tolist())
        xyz = upper_deck()
        e = [robust(v, 4.)/2.25 for v in height_errors(obs, xyz).values()]
        for key, v in edge_errors(xyz, params, X).items():
            e.append(robust(v.reshape(-1), 2.5)/(4. if key in ('c04', 'c09') else 2.75))
        for key, v in paint_errors(params, ridge).items():
            e.append(robust(v.reshape(-1), 4.)/(3.2 if key in ('c09', 'c04') else 1.95))
        grade = np.diff(np.r_[1.5443, control])/np.diff([3.2, 5.2, 7.6, 10., 12.4, 14.2])
        return np.concatenate([*e, np.diff(grade[:4])/.043, a])

    x, _ = C.lm(residuals, np.zeros(8), steps=15, eps=np.full(8, .0003))
    control, params, ridge = unpack(x)
    report(obs, control, params, ridge)
    return dict(nose=sections(control).round(4).tolist(), chevron=params.round(4).tolist(), ridge=round(ridge, 3))


if __name__ == '__main__':
    Path(sys.argv[2]).write_text(json.dumps(fit(Path(sys.argv[1])), indent=2)+'\n')

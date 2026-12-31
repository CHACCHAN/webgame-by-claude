"""Reproject the delivered, quantised E233 meshes into the measured pictures.
Run after check.cjs with the directory containing its *.glb.json files.
"""
import json
from pathlib import Path
import sys

from survey import cameras, clicks, np, OBS, CHECK, TRAIN, REAR
from details import BLADES

LINE = {'chuo': ('p00', 'p06', 'p08'), 'keihin': ('p01', 'p05', 'p09', 'p10'),
        'keiyo': ('p02', 'p07'), 'saikyo': ('p03', 'p04', 'p11')}


def envelope(uv, floor):
    # Subpixel vertical sweep. Include vertical segments and both sides of
    # discontinuities between neighbouring triangles, without fitting a curve.
    step = .125
    a = uv.reshape(-1, 2)
    b = np.roll(uv, -1, axis=1).reshape(-1, 2)
    x0, x1 = a[:, 0], b[:, 0]
    lo = np.ceil(np.minimum(x0, x1) / step).astype(int)
    hi = np.floor(np.maximum(x0, x1) / step).astype(int)
    start, stop = lo.min(), hi.max() + 1
    sign = -1 if floor else 1
    ys = np.full(stop-start, np.inf)
    for (x, y), (u, v), l, r in zip(a, b, lo, hi):
        if l > r:
            continue
        ind = np.arange(l, r+1)
        y0 = min(y*sign, v*sign) if x == u else (y+(v-y)*(ind*step-x)/(u-x))*sign
        np.minimum(ys[l-start:r+1-start], y0, out=ys[l-start:r+1-start])
    i, = np.where(np.isfinite(ys))
    return np.stack(((i+start)*step, sign*ys[i]), axis=1)


def stats(seq):
    a = np.asarray(seq)
    return len(a), round(float(np.sqrt(np.mean(np.square(a)))), 2), round(float(np.max(a)), 2)


def report(folder):
    shapes = {}
    for line, keys in LINE.items():
        fn = 'e233' + ('-'+line if line != 'chuo' else '') + '.glb.json'
        data = json.loads((folder / fn).read_text())
        for k in keys:
            shapes[k] = data['2' if k in REAR else '0']
    # Correspondence error at physical parts that exist after the rebuild.
    # These include asymmetric and independently positioned equipment.
    for label, keys in (('estimate', TRAIN), ('reserved', CHECK)):
        all_errors = {}
        for k in keys:
            c, item = cameras[k], shapes[k]
            d = {n: np.linalg.norm(uv-c.project(item['points'][n]))*c.mm()*.1 for n, uv in OBS[k].items()}
            print(k, stats(list(d.values())), 'worst', max(d, key=d.get))
            for n, e in d.items():
                all_errors.setdefault(n, []).append(e)
        for group, members in (
                ('all', ('',)),
                ('screen', ('top', 'base', 'brow', 'arch')),
                ('colour and sill', ('lip', 'notch', 'foot', 'waist')),
                ('pilot', ('step', 'bar', 'skirt', 'heel')),
                ('holes and equipment', ('slot', 'sensor')),
                ('pivots', ('pivot', 'spare')),
                ('parked blades', ('rub', 'tip')),
                ('rear arrays', ('tail',))):
            vals = [e for n, row in all_errors.items() if n.startswith(members) for e in row]
            if vals:
                print(label, group, stats(vals))

    # The blade on the right of the image is nearly vertical. Quantify
    # its two ends separately from the diagonal arm in the first survey.
    for label, keys in (('estimate', TRAIN), ('reserved', CHECK)):
        errors = []
        for k in keys:
            if k in BLADES:
                c, item = cameras[k], shapes[k]
                for point, mark in zip(('bladeLow', 'bladeHigh'), BLADES[k]):
                    d = c.project(item['points'][point])-clicks.native(k, mark)[:2]
                    errors.append(np.linalg.norm(d)*c.mm()*.1)
        print(label, 'right blade ends', stats(errors))

    # Features shared with the old mesh, evaluated without using landmarks
    # that are present only on the newer train. The closest point on the
    # projected edge includes both the rolled undercut and the side folds.
    for title, mats, floor, prefixes in (
            ('valance edge', ['e3_face'], True, ('foot', 'notch')),
            ('pilot top', ['e3_skirt_white', 'e3_skirt_dark'], False, ('step', 'bar')),
            ('pilot bottom', ['e3_skirt_white', 'e3_skirt_dark'], True, ('heel',))):
        for build in ('before', 'after'):
            errors = {}
            for k in (*TRAIN, *CHECK):
                c, item = cameras[k], shapes[k]
                pts = np.concatenate([np.array(item[build][m]) for m in mats])
                if title.startswith('pilot'):
                    # The dark rubber of the cab seat and the set plate use
                    # the same materials as the two colours of the pilot.
                    pts = pts[pts[:, :, 1].max(axis=1) < .70]
                    assert len(pts) > 0
                edge = envelope(c.project(pts.reshape(-1, 3)).reshape(-1, 3, 2), floor)
                for n, uv in OBS[k].items():
                    if n.startswith(prefixes):
                        errors[k+'/'+n] = np.linalg.norm(edge-uv, axis=1).min()*c.mm()*.1
            subset = [e for n, e in errors.items() if n.partition('/')[0] in CHECK]
            print(title, build, stats(list(errors.values())), 'worst', max(errors, key=errors.get),
                  'reserved', stats(subset))


if __name__ == '__main__':
    report(Path(sys.argv[1]))

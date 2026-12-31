"""Compare packed car points with the withheld photo marks, in the image.
The units are face-plane equivalent cm. They include camera resection error.
Run check.cjs first. The photos themselves are unnecessary for this test.
"""
from collections import defaultdict
import json
from pathlib import Path
import sys

import numpy as np

from clicks import HERE, SOURCES, VIEWS, CROPS, HEADS
from survey import observations, pinhole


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


def project(cam, pts):
    return pinhole(cam[:-1], np.asarray(pts).reshape(-1, 3), cam[-1])


def paired_error(key, view, marks, cam, cm, factor, points):
    """Decompose a pair of tail lights without refitting the camera.
    A common displacement in the image affects the midpoint but cancels
    in the separation. The headlamp comparison is a scale diagnostic
    only, since the headlamps have already been used for calibration.
    """
    if 'tail1' not in marks or 'tail2' not in marks:
        return
    def span(pair):
        return np.linalg.norm(pair[1]-pair[0])

    names = ('tail1', 'tail2')
    seen = np.array([marks[name] for name in names])
    made = project(cam, [points[name] for name in names])
    centre = (made-seen).mean(axis=0)*cm
    dx = (made[1]-seen[1] - (made[0]-seen[0]))*cm/2
    # For equal weighting of left and right, the mean squared point
    # error is exactly the sum of these two squared magnitudes.
    assert np.isclose(centre@centre + dx@dx, np.square((made-seen)*cm).sum()/2)
    x, y, z = HEADS[view['shape']]
    lights = project(cam, [(-x, y, z), (x, y, z)])
    observed = np.array(view['heads'])*factor
    width = span(made)-span(seen)
    adjusted = span(made)*span(observed)/span(lights) - span(seen)
    print('pair', key, 'tail midpoint %+.2f %+.2f cm' % tuple(centre),
          'width %+.2f cm' % (width*cm), 'at headlamp scale %+.2f cm' % (adjusted*cm))


def evaluate(folder, name):
    details, contours, common = {}, defaultdict(dict), defaultdict(dict)
    stations = json.loads((HERE/'cameras.json').read_text())
    assert set(stations) == set(VIEWS) | set(CROPS)
    by_variant, observations_by_photo = {}, {}
    for key, view in VIEWS.items():
        car = view['variant']
        if name and name != car:
            continue
        if car not in by_variant:
            by_variant[car] = json.loads((folder/(car+'.json')).read_text())
        item = by_variant[car]['2' if view.get('rear') else '0']
        record = stations[key]
        cam = record['camera']
        width = SOURCES[key]['size'][0]
        factor = width / view.get('width', width)
        cm = np.linalg.norm(np.array(cam[:3])-[0., 2., 9.74])*100 / cam[6]
        points, pixels, _ = observations(view)
        hold = view.get('held', False)
        rms = stats(np.linalg.norm(project(cam, points)-pixels*factor, axis=1)*cm)
        marks = {n: np.array(pix)*factor for n, pix in view['check'].items()}
        offsets = {}
        for n, pixels in marks.items():
            v = item['points'][n]
            pix = project(cam, [v])[0]
            d = pix-pixels
            assert np.isfinite(d).all()
            offsets[n] = np.linalg.norm(d)*cm
            details[key+'/'+n] = offsets[n]
            if n in item['former']:
                old = item['former'][n]
                other = project(cam, [old])[0]
                common['before'][key+'/'+n] = np.linalg.norm(other-pixels)*cm
                common['after'][key+'/'+n] = offsets[n]
            if '--detail' in sys.argv:
                print(key, n, 'x %.3f y %.3f z %.3f' % tuple(v),
                      'delta cm %+.1f %+.1f' % tuple(d*cm))
        paired_error(key, view, marks, cam, cm, factor, item['points'])
        checked = stats(list(offsets.values()))
        observations_by_photo[key] = dict(controls=rms, checks=checked, worst=max(offsets, key=offsets.get))
        print(key, car, 'reserved' if hold else 'shape', 'controls', rms,
              'checks', checked, 'worst', observations_by_photo[key]['worst'])
        # Compare the rolled lower edge and both sides of the pilot.
        # The dark rubber and the bolted brackets may share the pilot
        # finish. Isolate just the leading plate in space on both models.
        for build in ('before', 'after'):
            plate = np.asarray(item[build])
            plate = plate[(plate[:, :, 1].max(axis=1) < .81) &
                          (plate[:, :, 2].min(axis=1) > 9.25)]
            assert len(plate)
            pts = project(cam, plate).reshape(-1,3,2)
            for label, bottom, prefixes in [('upper', False, ('notch','shoulder')), ('lower', True, ('tip', 'fold'))]:
                edge = envelope(pts, bottom)
                for n, uv in marks.items():
                    if n.startswith(prefixes):
                        contours[build+' '+label][key+'/'+n] = np.linalg.norm(edge-uv, axis=1).min()*cm
    def summary(title, errors):
        held = [e for k, e in errors.items() if VIEWS[k.split('/')[0]].get('held')]
        print(title, stats(list(errors.values())), 'worst', max(errors, key=errors.get),
              'reserved', stats(held) if held else '—')
    summary('front and skirt', details)
    for label, starts in (
            ('trim', ('top','bottom','band','door','foot')),
            ('lights', ('tail',)),
            ('cab', ('visor','desk','run','dest')),
            ('set plate', ('tag','lowerTag')),
            ('wipers', ('pivot','blade','arm')),
            ('skirt', ('notch','shoulder','fold','tip'))):
        sample = {n:e for n,e in details.items() if n.split('/')[1].startswith(starts)}
        if sample:
            summary(label, sample)
    for build, errors in common.items():
        summary(build+' fittings', errors)
        for label, prefixes in (('display', ('run','dest')), ('wiper', ('pivot','blade')), ('light', ('tail',))):
            subset = {n:e for n,e in errors.items() if n.split('/')[1].startswith(prefixes)}
            if subset:
                summary(build+' '+label, subset)
    # A route with many observations must not conceal a worse result
    # on one of the less represented variants. Keep the two columns
    # paired, drawing from exactly the same clicks in each photograph.
    def paired(group):
        a, b = common['before'], common['after']
        assert a.keys() == b.keys()
        names = [n for n in a if n.split('/')[0] in group]
        return {'before':stats([a[k] for k in names]), 'after':stats([b[k] for k in names]),
                'closer':sum(int(b[k] < a[k]) for k in names)}

    for key, record in observations_by_photo.items():
        record['paired'] = paired({key})
    for variant in by_variant:
        group = {k for k in observations_by_photo if VIEWS[k]['variant'] == variant}
        print('route', variant, json.dumps(paired(group)))
    for label, samples in contours.items():
        summary(label, samples)
    if '--report' in sys.argv:
        assert not name, 'report needs all views'
        (folder/'checks.json').write_text(json.dumps(observations_by_photo, indent=2)+'\n')


if __name__ == '__main__':
    evaluate(Path(sys.argv[1]), next((a for a in sys.argv[2:] if not a.startswith('--')), None))

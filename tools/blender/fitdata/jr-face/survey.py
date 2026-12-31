"""Calibrate the original views against the JR envelope, without photos.
Project the held-out landmarks with the recovered camera. Report distances
in equivalent face-plane centimetres. See README.md for limitations.
"""
import json
import math
import runpy
import sys

import numpy as np
from scipy.optimize import least_squares

from clicks import HERE, SOURCES, VIEWS, SIDE, HEADS, CROPS, SIDE_VIEW

sys.path.insert(0, str(HERE.parents[1]/'fit'))
from camera import basis, pinhole


def observations(view):
    shape = view['shape']
    hw, roof, top, sill, doors = SIDE[shape]
    h, y, z = HEADS[shape]
    points = [(0, roof, 9.54), (0, 1.003, 10.02), (0, .754, 10.02), (-h, y, z), (h, y, z)]
    pixels = [view['cap'], *view['ports'], *view['heads']]
    weights = [1.6, 1., 1., 1., 1.]
    for z, row in zip(doors, view['doors']):
        inset = .044 if hw > 1.4 else -.009 if shape == 'tozai' else 0.
        for x, y, px, py in ((hw, top, *row[:2]), (hw-inset, sill, *row[2:])):
            points.append((view['sign']*x, y, z))
            pixels.append((px, py))
            weights.append(1.9)
    keep = [i for i, v in enumerate(pixels) if v and v[0] is not None]
    return np.array(points)[keep], np.array([pixels[i] for i in keep]), np.array(weights)[keep]


def camera(key):
    side_view = key == 's18'
    src, view = (SOURCES['j18'], SIDE_VIEW) if side_view else (SOURCES[key], VIEWS[key])
    size = src['size']
    points, pixels, weights = observations(view)
    pixels = pixels * size[0]/view.get('width', size[0])
    f0 = math.hypot(*size) * src['equivalent_mm']/43.27 if src['equivalent_mm'] else view['f0']
    focal_spread = .21 if src['equivalent_mm'] else .46
    origin = np.array([-1.475, 2., 0.]) if side_view else np.array([0., 2., 9.74])
    centre = pixels.mean(axis=0) if side_view else pixels[:5].mean(axis=0)
    scale = (np.max(pixels[:, 1])-np.min(pixels[:, 1]))/2.90
    if side_view:
        scale = (pixels[0, 0]-pixels[-1, 0]) / 13.49
    dist = f0/scale

    def model(x):
        t, p, range_, dx, dy, roll, f = x
        eye = origin + range_*np.array([math.sin(t)*math.cos(p), math.sin(p), math.cos(t)*math.cos(p)])
        return [*eye, math.pi+t+dx, -p+dy, roll, f]

    def error(x):
        cam = model(x)
        err = (pinhole(cam, points, size) - pixels) / weights[:, None]
        return np.r_[err.flatten()/max(2., .018*scale), (x[-1]/f0-1)/focal_spread, x[5]/.045]

    start = np.r_[-1.68 if side_view else view['sign']*.27, 0., dist, (centre-np.array(size)*.5)/f0, 0., f0]
    fit = least_squares(error, start, x_scale='jac', bounds=(
        [-2.47 if side_view else -1.52, -.71, 3., -1.15, -1.15, -.29, .3*f0],
        [1.52, .91, 650., 1.15, 1.15, .29, 3*f0]))
    cam = model(fit.x)
    offset = pinhole(cam, points, size) - pixels
    scale = cam[-1] / np.linalg.norm(origin-cam[:3])
    rms = np.sqrt((offset**2).sum()/len(offset))*100/scale
    print(key, view['variant'], len(offset), 'RMS %.2f cm' % rms,
          'eye', np.round(cam[:3], 3), 'f %.0f px' % cam[-1], 'distance %.1f m' % fit.x[2])
    if '--detail' in sys.argv:
        print(np.round(offset*100/scale, 2))
    return dict(variant=view['variant'], crop=CROPS[key] if side_view else view['crop'], lamps=view['lamps'],
                rear=view.get('rear', False), camera=[*cam, size])


def on_plane(key, frame):
    """Read landmarks in a plane near the local skin. Used to estimate
    the model, never treated as measured depth."""
    view, cam = VIEWS[key], frame['camera']
    d, right, up = basis(*cam[3:6])
    w, h = cam[-1]
    scale = w / view.get('width', w)
    for name, (u, v) in view['check'].items():
        ray = d + right*((u*scale-w/2)/cam[6]) - up*((v*scale-h/2)/cam[6])
        surface = 9.8 if name.startswith(('notch', 'shoulder', 'tip')) else 9.95 if name == 'fold' else HEADS[view['shape']][2]
        x, y, _ = np.asarray(cam[:3]) + ray*((surface-cam[2])/ray[2])
        print(key, name, '%.3f %.3f @ %.3f' % (x, y, surface))


if __name__ == '__main__':
    result = {key: camera(key) for key in VIEWS}
    if '--plane' in sys.argv:
        for key, frame in result.items():
            on_plane(key, frame)
    for side_key, rect in CROPS.items():
        result[side_key] = (camera(side_key) if side_key == 's18' else
                            dict(result['j'+side_key[1:]], crop=rect))
    if '--keep' in sys.argv:
        cad = runpy.run_path(str(HERE.parents[1]/'parts/jr_cab.py'))
        sections = {key.lower(): cad[key] for key in ('LIGHTS', 'MASK', 'WIPERS')}
        (HERE / 'sections.json').write_text(json.dumps(sections, indent=2)+'\n')
        (HERE / 'cameras.json').write_text(json.dumps(result, indent=2)+'\n')

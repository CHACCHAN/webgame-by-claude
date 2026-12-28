"""Check the height of the 30000 roof with the front survey cameras.
This does not modify clicks, solutions or meshes. Run in fit with
"$PY" .../roof_check.py "$R". See README for measurement conventions.
"""
import json
import sys
from pathlib import Path
from types import SimpleNamespace

sys.dont_write_bytecode = True
import survey as S
import ba
import cv2
import camera
import numpy as np

KEYS = tuple(k for k in S.cameras if k.startswith('a'))
CROPS = {
    'a47': (1350, 1840, 2349, 610, 1340),
    'a46': (1420, 1960, 2330, 530, 1340),
    'a18': (2640, 2700, 2400, 730, 1380),
    'a08': (2450, 2740, 1910, 714, 1260),
    'a21': (300, 2580, 2380, 1320, 1320),
    'a35': (230, 2580, 2380, 640, 1340),
}


def refit(focal_error, radial=False, exclude_top=False, tight=False):
    """Change the EXIF prior's weight, optionally estimate one extra
    parameter per lens. Keep the roof, gutters and rails out of the fit.
    """
    src = S.clicks
    observations = {k: {n: p for n, p in src.OBS[k].items()
                        if not (exclude_top and n.startswith('atop'))} for k in KEYS}
    # The sill height, door opening and vehicle width are from the
    # specification. The seam visible on an image need not be at
    # the theoretical dimension. Compare with a much tighter prior.
    points = dict(src.P)
    if tight:
        for part in ('ad', 'as'):
            for door in range(4):
                key = part+str(door)
                p, error = points[key]
                points[key] = p, (.0005, .0005, error[2])
    test = SimpleNamespace(
        P=points, SIZE=src.SIZE, OBS=observations, WHEEL=set(),
        F0={k: (f, e*focal_error) for k, (f, e) in src.F0.items() if k in KEYS},
        K1=set(KEYS) if radial else set())
    # Start each time at the published solution. Save nothing to disk.
    subject = SimpleNamespace(
        middle=src.MIDDLE, clicks=test, option=lambda n, default: default,
        solved=lambda n, **opts: json.loads((S.HERE/'solved'/(n+'.json')).read_text()),
        save=lambda *args: None)
    r = ba.solve(subject, start='solved', say=lambda *args: None)
    print('refit', focal_error, 'k1', radial, 'omit upper', exclude_top,
          'rms mm', [round(r['rms'][k][1], 1) for k in KEYS])
    return {k: camera.Photo(k, [*r['cams'][k], src.SIZE[k]], k1=r['k1'][k],
                            middle=src.MIDDLE) for k in KEYS}


def cross(cam, pixel, axis, value):
    origin, ray = cam.ray(pixel)
    return origin+ray*((value-origin[axis])/ray[axis])


def brow(cam):
    # z at the front tangent of the rolled roof. Bracket the uncertain
    # depth between the first ring of the face and another 10 cm back.
    xy = S.OBS[cam.key]['top']
    return np.array([cross(cam, xy, 2, z)[1] for z in (9.58, 9.68, 9.78)])


def mm(a):
    return np.rint(1000*np.asarray(a)).astype(int).tolist()


def report(label, cameras):
    data = np.stack([brow(cameras[k]) for k in KEYS])
    print(label, 'brow mm', mm(data[:, 1]), 'median by plane', mm(np.median(data, axis=0)))
    print('focal px', [round(cameras[k].f) for k in KEYS], 'k1', [round(cameras[k].k1, 4) for k in KEYS])
    return data[:, 1]


def strips(root):
    """Private guide for picking rain gutters along each straight side.
    60 px per m along the length and 500 px per m in height. Two-colour
    edge marks show y=3.10,3.20,…,3.50. Head end at the left.
    """
    if root.resolve().name != 'review' or '.devcontainer' not in root.resolve().parts:
        raise ValueError('Private frames stay in the ignored review folder')
    cv2.setNumThreads(1)
    width, height = 1121, 251
    v, u = np.indices((height, width))
    bands = []
    for k in KEYS:
        cam = S.cameras[k]
        with_image = cv2.imread(str(root/'ref'/(k+'.jpg')))
        assert with_image.shape[1] == cam.W
        a, b, w, h, out = CROPS[k]
        rails = cv2.resize(with_image[b:b+h, a:a+w], (out, round(out*h/w)),
                           interpolation=cv2.INTER_AREA)
        cv2.imwrite(str(root/('meas-ss'+k+'.png')), rails)
        xyz = np.stack([np.full_like(u, np.sign(cam.C[0])*1.395, dtype=float),
                        3.55-v/500., 9.35-u/60.], -1)
        uv = cam.project(xyz.reshape(-1, 3)).reshape(height, width, 2).astype(np.float32)
        band = cv2.remap(with_image, uv, None, cv2.INTER_LINEAR)
        for y in range(25, height, 50):
            for x in range(21, width, 60):
                band[y-1, x-2:x+3] = (30, 30, 30)
                band[y, x-2:x+3] = (0, 255, 255)
        cv2.putText(band, k, (5, 19), cv2.FONT_HERSHEY_SIMPLEX, .55, (0, 255, 255), 1)
        bands.append(band)
        del with_image
    cv2.imwrite(str(root/'gutter.png'), np.vstack(bands))


if __name__ == '__main__':
    if '--crops' in sys.argv:
        strips(Path(sys.argv[1]))
    print('order', *KEYS)
    print('prior px', [S.clicks.F0[k] for k in KEYS])
    report('survey', S.cameras)
    report('strong', refit(.25))
    report('weak', refit(4.))
    report('radial', refit(1., True))
    report('omit', refit(1., True, True))
    report('fixed door', refit(1., True, True, True))

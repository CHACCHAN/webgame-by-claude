"""Rebuild cameras.json in models with OPENBLAS_NUM_THREADS=2 python3 cameras.py.
Measurements are on reference photos, never on a render. Body positions are from
the existing procedural shells. The fit measures registration, not manufacturing accuracy.
"""
import json
from pathlib import Path

import cv2
import numpy as np

import deck
import hood_camera
import measure
import overhead


def estimate(world, uv, cx, cy, low, high):
    coords = np.array(world, float)
    image = np.array(uv, float)

    def solve(f):
        k = np.array([[f, 0, cx], [0, f, cy], [0, 0, 1.]])
        success, r, t = cv2.solvePnP(coords, image, k, None, flags=cv2.SOLVEPNP_SQPNP)
        if not success:
            return float('inf'), None, None
        r, t = cv2.solvePnPRefineLM(coords, image, k, None, r, t)
        rot = cv2.Rodrigues(r)[0]
        eye = -rot.T @ t[:, 0]
        projected = cv2.projectPoints(coords, r, t, k, None)[0][:, 0]
        err = np.sqrt(np.mean(((projected-image)**2).sum(axis=1)))
        return err, eye, rot

    f = min(range(low, high), key=lambda f: solve(f)[0])
    return f, *solve(f)


def side_50000():
    # cooler.jpg, side doors and window in a 700 x 448 picture. All points are
    # on one side, so this pose has higher depth uncertainty than the 31603 view.
    world, uv = [], []
    for z, u, v, bottom in [(-7.90, 200, 165, 396), (-6.60, 324, 170, 376),
                            (-3.07, 547, 185, 340), (-1.77, 604, 188, 330)]:
        world.extend([(-1.385, y, z) for y in (2.98, 1.13)])
        uv.extend([(u, v), (u, bottom)])
    for z, u, v, bottom in [(-9.18, 28, 154, 303), (-8.55, 116, 159, 299),
                            (-5.875, 383, 173, 282), (-3.795, 511, 180, 275)]:
        world.extend([(-1.385, y, z) for y in (2.92, 1.90)])
        uv.extend([(u, v), (u, bottom)])
    return estimate(world, uv, 350, 224, 240, 2000)


def front_80000():
    # 81505, scaled to 905 x 603. Four sliding door openings, cab lamps, brow, coupler.
    world, uv = [], []
    for z, a, b, v, bottom in [(7.23, 453, 474, 215, 422), (2.41, 388, 404, 234, 415),
                                (-2.41, 337, 349, 250, 411), (-7.23, 295, 306, 263, 407)]:
        for dz, u in [(-.65, a), (.65, b)]:
            world.extend([(-1.385, y, z+dz) for y in (2.98, 1.13)])
            uv.extend([(u, v), (u, bottom)])
    world.extend([(-.94, 3.235, 9.77), (.94, 3.235, 9.77), (0, 3.62, 9.78), (0, .84, 10.02)])
    uv.extend([(549, 161), (792, 161), (666, 118), (676, 454)])
    return estimate(world, uv, 452.5, 301.5, 550, 6000)


def canal_80000():
    # Same 81505 from the opposite side at Tone Canal. Original 1600 x 1200.
    world, uv = [], []
    for z, a, b, v, bottom in [(7.23, 528, 591, 370, 558), (2.41, 740, 783, 404, 560),
                                (-2.41, 887, 918, 430, 561), (-7.23, 997, 1021, 447, 563)]:
        for dz, u in [(.65, a), (-.65, b)]:
            world.extend([(1.385, y, z+dz) for y in (2.98, 1.13)])
            uv.extend([(u, v), (u, bottom)])
    world.extend([(-.94, 3.235, 9.77), (.94, 3.235, 9.77), (0, 3.62, 9.78), (0, .84, 10.02)])
    uv.extend([(184, 318), (379, 306), (300, 274), (280, 584)])
    return estimate(world, uv, 800, 600, 330, 4200)


def front_90000(wide):
    """91003 in both views. Fit the same four doorways and front outline.
    Withhold all four aerials and the AC from the pose estimate.
    """
    if wide:
        cx, cy = 564.5, 376.5  # 90000-5 at 1129 x 753
        doors = [(604, 631, 277, 270, 516), (517, 538, 307, 301, 513),
                 (451, 467, 329, 325, 511), (398, 412, 348, 345, 510)]
        front = [(748, 196), (852, 196), (910, 196), (1007, 197),
                 (872, 161), (883, 567)]
    else:
        cx, cy = 640, 480  # 90000-9 at 1280 x 960
        doors = [(631, 650, 318, 315, 641), (569, 585, 330, 327, 625),
                 (515, 529, 340, 338, 614), (470, 482, 350, 348, 605)]
        front = [(766, 240), (900, 241), (976, 241), (1106, 242),
                 (922, 192), (939, 738)]
    world, uv = [], []
    for z, (a, b, va, vb, bottom) in zip((7.23, 2.41, -2.41, -7.23), doors):
        for dz, u, v in [(-.65, a, va), (.65, b, vb)]:
            world.extend([(-1.385, y, z+dz) for y in (2.98, 1.13)])
            uv.extend([(u, v), (u, bottom)])
    for x in (-.89, -.19, .19, .89):
        world.append((x, 3.3575, 9.952-.085*(abs(x)/1.385)**1.9))
    world.extend([(0, 3.6542, 9.68), (0, .84, 10.02)])
    return estimate(world, uv+front, cx, cy, 1000, 15000)


def save(series, result, crop, size):
    f, rms, eye, rot = result
    width, height, cx, cy = crop
    print(series, 'px RMS', round(rms, 2), 'f', f, 'eye', eye.round(2))
    return dict(rms=rms, eye=eye.tolist(), axes=rot.tolist(), lens=f*36/width,
                shift=[.5-cx/width, (cy-height/2)/width], size=size)


if __name__ == '__main__':
    focal = min(range(1400, 14000, 5), key=lambda f: measure.fit(f)[0])
    data = {
        '30000': save(30000, (focal, *measure.fit(focal)[:3]), (1320, 472, (2653-371)*1320/2865, 0), (1320, 472)),
        '50000': save(50000, side_50000(), (700, 448, 350, 224), (1400, 896)),
        '80000': save(80000, front_80000(), (300, 120, 452.5-249, 301.5-93), (1200, 480)),
        '80000-canal': save('80000-canal', canal_80000(), (660, 264, 800-390, 600-200), (1320, 528)),
        '80000-deck': save('80000-deck', deck.fit(estimate), (625, 250, 660-470, 440-120), (1250, 500)),
        '90000': save(90000, estimate(hood_camera.obj, hood_camera.uv, 207.5, 102, 150, 800),
                      (415, 204, 207.5, 102), (1245, 612)),
        '90000-wide': save('90000-wide', front_90000(True), (520, 208, 564.5-404, 376.5-69), (1040, 416)),
        '90000-narrow': save('90000-narrow', front_90000(False), (580, 232, 640-500, 480-65), (1160, 464)),
    }
    for series in ('30000', '50000'):
        for view, fit in [('overhead', overhead.front), ('cooler', overhead.close)]:
            w, result = fit(series, estimate)
            name = series+'-'+view
            # Blender's automatic sensor fit uses the long side of the portrait.
            h = w*4/3
            data[name] = save(name, result, (h, w, h/2, w/2), (1200, 1600))
    Path(__file__).with_name('cameras.json').write_text(json.dumps(data, indent=2)+'\n')

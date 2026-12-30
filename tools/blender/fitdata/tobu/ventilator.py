"""Ventilator and adjacent hatch on the first batch of the 50000 family.

Use independent side stations (stations.py), two ends of the same pattern
of cabinet and the near plate on the cooler. 51001-46/47 have no number
in the frame. Treat applying this geometry to 51051 as an estimate.
"""
import argparse
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from cameras import estimate, save


# Marks in the 750 x 1000 frames. Near arc, feet, far arc, rectangular
# flange and its raised hatch. Image 47 looks back towards the cooler.
MARKS = [
    [(99, 762), (280, 728), (460, 765), (132, 837), (434, 843),
     (166, 637), (329, 611), (490, 641),
     (335, 421), (548, 422), (383, 321), (573, 324),
     (370, 366), (514, 366), (409, 284), (537, 284)],
    [(197, 196), (323, 168), (446, 187), (215, 251), (428, 246),
     (191, 132), (309, 108), (421, 124),
     (273, 822), (605, 806), (246, 554), (524, 542),
     (324, 727), (547, 715), (295, 519), (488, 514),
     (128, 60), (283, 15), (438, 52), (128, 95), (441, 87)],
]
START = np.array([.61, .52, 4.0, .093, .51, .34, 3.80, .11])
SIGMA = np.array([.08, .08, .08, .06, .08, .07, .07, .07])


def shape(dims, sign, length=.83, floor=3.62):
    w, foot, h, fall, flange, top, level, inset = dims
    pts = []

    def across(x, y, z):
        pts.extend([(-sign*x, y, z), (sign*x, y, z)])

    for end in (1, -1):
        z = -4.73+sign*end*length/2
        pts.extend([(-sign*w, h-fall, z), (0., h, z), (sign*w, h-fall, z)])
        if end == 1:
            across(foot, floor, z)

    for end in (1, -1):
        across(flange, floor+.02, -8.465+sign*end*.735)
    for end in (1, -1):
        across(top, level, -8.465+sign*end*(.735-inset))
    if sign == -1:
        pts.extend([(.90, 3.875, -2.87), (0, 4.041, -2.87), (-.90, 3.875, -2.87)])
        across(.90, 3.609, -2.87)
    return np.array(pts)


def projected(cam, points):
    f, t = cam[0], cam[4:]
    r = cv2.Rodrigues(cam[1:4])[0]
    pos = points @ r.T + t
    assert np.all(pos[:, 2] > 0), "point behind camera"
    return pos[:, :2]*f/pos[:, 2:]+[375, 500]


def initial():
    cameras = []
    for s, marks in zip((1, -1), MARKS):
        f, _, eye, rot = estimate(shape(START, s), marks, 375, 500, 400, 4200)
        cameras.append(np.r_[f, cv2.Rodrigues(rot)[0].ravel(), -rot @ eye])
    return np.array(cameras)


def fit(init, length=.83, floor=3.62):
    """Fit two pinhole cameras and eight dimensions to 37 image points.
    Use loose dimensional priors (one sigma worth three pixels) to limit
    the ambiguity in height. Vary the assumed length and base height.
    """
    def error(x):
        delta = []
        for sign, cam, marks in zip((1, -1), x[8:].reshape(2, 7), MARKS):
            delta.append((projected(cam, shape(x[:8], sign, length, floor))-marks).ravel())
        return np.concatenate([*delta, 3*(x[:8]-START)/SIGMA])

    x = np.concatenate([START, init.ravel()])
    lam = .001
    for _ in range(45):
        e = error(x)
        g = np.array([(error(x+dx)-e)/1e-6 for dx in np.eye(len(x))*1e-6])
        m = g @ g.T
        step = np.linalg.solve(m+lam*np.diag(m.diagonal()), g @ e)
        new = error(x-step)
        if new @ new < e @ e:
            x -= step
            if np.linalg.norm(step) < 1e-7:
                break
            lam /= 3
        else:
            lam *= 10
    return x[:8], x[8:].reshape(2, 7)


def independent(dims):
    # Register photo 45 on the ends of its much larger AC cabinet.
    # Compare the vent silhouette with and without a common translation.
    ac = json.loads(Path(__file__).with_name('cameras.json').read_text())['50000-cooler']
    r = np.array(ac['axes'])
    cam = np.r_[1000*ac['lens']/36, cv2.Rodrigues(r)[0].ravel(), -r @ ac['eye']]
    marks = [(244, 135), (327, 122), (420, 139), (255, 179), (403, 181),
             (241, 98), (319, 87), (406, 103)]
    diff = projected(cam, shape(dims, 1)[:8])-marks
    print('45 offset, raw and centred RMS px', diff.mean(0).round(2),
          round(rms(diff), 2), round(rms(diff-diff.mean(0)), 2))


def rms(e):
    return np.sqrt(np.mean((e**2).sum(1)))


def levels(path):
    # Independent scale on 57054. About three pixels between dark lines.
    with Image.open(path) as img:
        assert img.size == (1280, 476)
        gray = np.asarray(img.convert('L'), float)
    scale = (775-474)/5.26
    for a, b in [(350, 364), (371, 385)]:
        line = gray[146:162, a:b].mean(1)
        gaps = 147+np.flatnonzero((line[1:-1] < line[2:]) & (line[1:-1] < line[:-2]))
        print('57054, gap rows px', gaps, 'pitch mm', round(1000*np.mean(np.diff(gaps))/scale, 1))
    print('side length mm, outer edges', round(1000*(391-344)/scale))
    for positions in [[564, 554, 549, 544, 539, 534, 528, 523, 518],
                      [686, 695, 700, 705, 710, 715, 720, 726, 731]]:
        print('axial centres of groups at AC shoulder mm',
              (1000*abs(np.array(positions)-624.5)/scale).round().astype(int))


if __name__ == '__main__':
    args = argparse.ArgumentParser()
    args.add_argument('--side', type=Path)
    args.add_argument('--save', action='store_true')
    opt = args.parse_args()
    if opt.side:
        levels(opt.side)
    init = initial()
    for length, floor in [(.808, 3.62), (.85, 3.62), (.83, 3.64), (.83, 3.62)]:
        dims, cams = fit(init, length, floor)
        print('length, foot height', length, floor, 'estimated dimensions mm', np.rint(dims*1000).astype(int))
    views = {}
    old = [.61, .61, 3.991, .045, .51, .316, 3.784, 0]
    new = [.59, .505, 4.04, .11, .50, .335, 3.865, .165]
    for s, cam, marks, key in zip((1, -1), cams, MARKS, ('vent', 'hatch')):
        rot = cv2.Rodrigues(cam[1:4])[0]
        eye = -rot.T@cam[4:]
        was, now, err = [rms(projected(cam, shape(d, s))-marks) for d in (old, new, dims)]
        print(key, 'old and new RMS px', round(was, 2), round(now, 2))
        views['50000-isesaki-'+key] = save(key, (cam[0], err, eye, rot), (1000, 750, 500, 375), (1200, 1600))
    for dim in (old, new):
        independent(dim)
    if opt.save:
        Path(__file__).with_name('ventilator.json').write_text(json.dumps(views, indent=2)+'\n')

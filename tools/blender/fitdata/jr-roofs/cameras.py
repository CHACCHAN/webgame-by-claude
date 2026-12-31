"""Solve the JR reference cameras in models. OPENBLAS_NUM_THREADS=2.
X across the train, Y up, Z towards the nearer end of the unit in the
photograph. The reference frame and its relation to the train are in README.
Image measurements are hand landmarks. Do not copy reference pixels.
"""
import json
from pathlib import Path

import cv2
import numpy as np


def fit(points, width, height, low=320, high=10000):
    xyz, uv = (a.copy() for a in np.split(np.asarray(points, dtype=float), [3], axis=1))

    def try_f(f):
        intr = np.array([[f, 0, width/2], [0, f, height/2], [0, 0, 1.]])
        ok, r, t = cv2.solvePnP(xyz, uv, intr, None, flags=cv2.SOLVEPNP_SQPNP)
        if not ok:
            return float('inf'), None, None
        r, t = cv2.solvePnPRefineLM(xyz, uv, intr, None, r, t)
        rot = cv2.Rodrigues(r)[0]
        residual = cv2.projectPoints(xyz, r, t, intr, None)[0][:, 0] - uv
        return np.mean((residual**2).sum(axis=1))**.5, -rot.T @ t[:, 0], rot

    best = min(range(low, high, 25), key=lambda f: try_f(f)[0])
    focal = min(range(max(low, best-25), min(high, best+26)), key=lambda f: try_f(f)[0])
    rms, eye, rot = try_f(focal)
    return dict(size=[width, height], f=focal, rms=rms, eye=eye.tolist(), axes=rot.tolist())


def rays(camera, pixels, y):
    w, h = camera['size']
    uv = (np.asarray(pixels, float)-[w/2, h/2])/camera['f']
    d = np.c_[uv, np.ones(len(uv))] @ camera['axes']
    eye = np.array(camera['eye'])
    return (eye + d*((y-eye[1])/d[:, 1:2]))[:, [0, 2]]


def e233():
    # M-15, at 1171 x 781. The motor car faces away from us.
    marks = [
        (-1.475, 3.28, 9.70, 686, 700), (-1.475, 3.28, -9.70, 143, 43),
        (0, 3.62, -9.70, 216, 19), (1.475, 3.28, -9.70, 307, 24),
    ]
    for z, a, b, lo, hi in [
        (7.41, (500, 514), (574, 599), (513, 708), None),
        (2.47, (331, 302), (373, 351), (342, 439), (378, 484)),
        (-2.47, (229, 171), (258, 206), (244, 271), (265, 304)),
        (-7.41, (164, 90), (183, 111), (173, 184), (190, 207)),
    ]:
        for sign, top, foot in [(-1, a, lo), (1, b, hi)]:
            u = z + sign*.65
            marks.append((-1.475, 2.98, u, *top))
            if foot:
                marks.append((-1.45, 1.14, u, *foot))
    return fit(marks, 1171, 781)


def e231():
    # Converted E231-0 (E231-3003). Photo 231b-10 at 600 x 800.
    marks = [
        (-1.475, 3.24, 9.3, 236, 400), (1.475, 3.24, 9.3, 565, 380),
        (-1.4, 1.18, 9.82, 261, 647), (1.4, 1.18, 9.82, 563, 622),
        (0., 3.655, 9.31, 408, 344), (0., .84, 10., 427, 676),
        (-.79, 1.367, 9.82, 326, 613), (.79, 1.367, 9.82, 500, 595),
        (-1.475, 3.24, -9.70, 23, 60), (1.475, 3.24, -9.70, 186, 49),
    ]
    return fit(marks, 600, 800)


def jr209():
    # The coupling end of the 209 cab car is nearest. 209-5, 600 x 840.
    marks = [
        (-1.4, 3.26, 9.69, 17, 744), (1.4, 3.26, 9.69, 496, 802),
        (0., 3.67, 9.69, 247, 730),
        (-1.4, 3.26, -9.34, 394, 39), (1.4, 3.26, -9.34, 506, 39),
        (0., 3.67, -9.67, 456, 20),
        (0., 3.87, 7.54, 320, 451),
    ]
    return fit(marks, 600, 840)


# Landmarks at the edges of the air conditioner, independent of openings.
# For E233: 3000 x 2000 frame, crop at (555,80).
def hood(series, adjust=0.):
    if series == 'e231':
        w, z, h, b = 1.04, 1.65, 4.044, 3.59
        edge = h-.249-adjust
        size, offset = (970, 647), (0, 0)
        marks = [
            (-w, b, z, 378, 529), (w, b, z, 844, 461),
            (-w, edge, z, 378, 485), (w, edge, z, 844, 423),
            (0, h, z, 613, 378), (0, h, -z, 354, 196),
            (-w, b, -z, 128, 316), (-w, edge, -z, 128, 286),
        ]
    elif series == 'jr209':
        w, z, h, b = 1., 1.67, 4.078, 3.602
        edge = h-.267-adjust
        size, offset = (840, 600), (0, 0)
        marks = [
            (-w, b, z, 176, 527), (w, b, z, 671, 528),
            (-w, edge, z, 173, 503), (w, edge, z, 666, 505),
            (0, h, z, 411, 444), (0, h, -z, 487, 42),
            (-w, edge, -z, 336, 86), (w, edge, -z, 655, 75),
        ]
    else:
        w, z, h, b = 1.07, 2.05, 4.0085, 3.557
        edge = h-.259-adjust
        size, offset = (3000, 2000), (555, 80)
        marks = [
            (-w, b, z, 336, 499), (w, b, z, 814, 431),
            (-w, edge, z, 336, 462), (w, edge, z, 809, 396),
            (0, h, z, 571, 354), (0, h, -z, 316, 148),
            (-w, b, -z, 113, 265), (-w, edge, -z, 113, 234),
        ]
    pts = np.array(marks)
    pts[:, 3:] += offset
    camera = fit(pts, *size, low=size[0]//2, high=18000)
    camera['origin'] = offset
    return camera, (w, h, h-edge)


if __name__ == '__main__':
    data = {}
    for series, cam, corners, h in [
        ('jr209', jr209(), [(320, 213), (482, 217), (360, 129), (485, 132)], 3.63),
        ('e231', e231(), [(150, 172), (314, 164), (112, 126)], 3.62),
        ('e233', e233(), [(347, 225), (533, 199), (261, 132)], 3.59),
    ]:
        data[series] = cam
        close, section = hood(series)
        data[series+'-hood'] = close
        print('hood', series, 'f', close['f'], 'RMS px', round(close['rms'], 2), 'eye', np.round(close['eye'], 2))
        print(series, 'f', cam['f'], 'RMS px', round(cam['rms'], 2), 'eye', np.round(cam['eye'], 2))
        print('AC lower corners x,z', rays(cam, corners, h).round(3))
    Path(__file__).with_name('cameras.json').write_text(json.dumps(data, indent=2)+'\n')

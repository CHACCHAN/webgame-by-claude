"""Reproject the perforation edges onto the fitted hoods (coordinates in cameras.py).
The outer edges locate the camera. The holes and the beads play no part in that fit.
Run from models (OPENBLAS_NUM_THREADS=1). No photographs required.
"""
import numpy as np

import cameras

# Punched fields, then shoulder grille corners. In order to avoid a second
# crop offset, E233 coordinates are in the full 3000 x 2000 frame.
FIELDS = {
    'jr209': ([
        [(350, 319), (365, 299), (388, 282), (425, 269), (466, 269), (489, 281),
         (517, 309), (511, 344), (478, 370), (450, 381), (391, 383), (363, 370), (347, 339)],
    ], [(286, 261), (352, 242), (210, 469), (285, 451),
        (523, 440), (622, 463), (546, 235), (623, 253)]),
    'e231': ([
        [(444, 344), (464, 323), (506, 312), (544, 308), (586, 310), (621, 320),
         (642, 330), (630, 345), (588, 354), (543, 361), (491, 361), (462, 359)],
    ], [(288, 353), (365, 313), (409, 451), (496, 403)]),
    'e233': ([
        [(826, 268), (845, 254), (873, 246), (911, 242), (946, 245), (973, 251),
         (992, 266), (960, 274), (911, 278), (838, 281)],
        [(875, 311), (888, 296), (925, 286), (974, 281), (1009, 283), (1034, 294),
         (1049, 306), (1003, 316), (919, 325), (892, 325)],
    ], [(711, 287), (776, 254), (803, 383), (881, 343)]),
}


def sheet(camera, pixels, w, h, drop):
    y = h
    for _ in range(20):
        xz = cameras.rays(camera, pixels, y)
        y = h - drop * (xz[:, :1]/w)**2
    assert np.isfinite(xz).all()
    return xz


def fit_field(xz):
    # Unweighted algebraic circle. Describes the extent of the stepped holes,
    # not the diameter of a fan or the geometry of its four corners.
    x, z, a = np.linalg.lstsq(np.c_[2*xz, np.ones(len(xz))], (xz**2).sum(axis=1), rcond=None)[0]
    r = (a+x*x+z*z)**.5
    errors = np.linalg.norm(xz - [x, z], axis=1) - r
    return np.array([x, z, r*2, np.mean(errors**2)**.5])


# First and last ridges of a field of 27. Sag at x=1 m is estimated,
# vary it from 30 to 80 mm. The endpoint picks are uncertain by 1-3 px.
RIBS = [
    ('jr209', cameras.jr209, 3.67, [(96, 701), (419, 747)]),
    ('e231', cameras.e231, 3.655, [(159, 179), (316, 168)]),
    ('e233', cameras.e233, 3.62, [(415, 289), (606, 259)]),
]


if __name__ == '__main__':
    np.set_printoptions(precision=3, suppress=True)
    for series, func, h, ribs in RIBS:
        points, bank = FIELDS[series]
        for offset in (-.025, 0., .025):
            cam, sect = cameras.hood(series, offset)
            print(series, 'edge drop change', offset, 'rms px', round(cam['rms'], 2))
            for v in points:
                print('  centres x,z, diameter, radial RMS m', fit_field(sheet(cam, v, *sect)))
            s = sheet(cam, bank, *sect)
            print('  bank |x|,z m', np.c_[abs(s[:, 0]), s[:, 1]].T)
        cam = func()
        for drop in [.030, .050, .080]:
            r = sheet(cam, ribs, 1., h, drop)
            print('  sag', drop, 'width, pitch mm', round(np.diff(r[:, 0])[0]*1000),
                  round(np.diff(r[:, 0])[0]*1000/26, 1), ' z ends m', r[:, 1])
        if series == 'e233':
            # Same photograph. An independent scale from the 2.14 m casing.
            frame = np.array(ribs) * [3000/1171, 2000/781]
            hood_cam, _ = cameras.hood(series)
            r = sheet(hood_cam, frame, 1., h, .05)
            print('  hood scale pitch mm', round(np.diff(r[:, 0])[0]*1000/26, 1))

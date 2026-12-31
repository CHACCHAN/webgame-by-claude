"""Two independent estimates of the roof camber, using cameras.json.

No source photographs needed. The absolute y and roll of a car end are
poorly known. Fit both as nuisance parameters. On the close-ups instead
use the row of rib tips: should lie at constant distance from the hood.
Numbers in m unless labelled, camera coordinates as in cameras.py.
"""
import json
from pathlib import Path

import numpy as np

from openings import sheet

# Type, estimated longitudinal plane, edge pixels of car ends.
ENDS = [
    ('jr209', 9.7, [
        (58.11, 725.36), (81.37, 725.36), (105.59, 725.84), (128.38, 727.26),
        (182.99, 732.01), (208.63, 734.39), (257.06, 740.08), (291.25, 743.88),
        (337.78, 751.48), (378.62, 759.55),
    ]),
    ('e233', 9.7, [
        (750.36, 648.4), (771.05, 639.2), (791.75, 630.39), (810.52, 623.49),
        (849.23, 610.84), (878.36, 601.64), (902.5, 594.75), (936.61, 586.32),
        (963.05, 582.1), (994.48, 577.5), (1033.18, 572.14),
    ]),
    ('e231', -10.25, [
        (43.84, 44.62), (52.77, 42.75), (65.85, 40.67), (87.44, 37.97),
        (101.15, 36.93), (112.98, 36.31), (144.13, 36.93), (159.7, 38.6),
        (173.61, 40.05),
    ]),
    ('e231', 9.3, [
        (274.08, 366.03), (304.54, 358.25), (332.97, 353.17), (357, 348.43),
        (382.05, 345.05), (408.11, 341.32), (436.54, 339.97), (473.77, 340.98),
        (497.46, 342), (522.17, 344.03),
    ]),
]

# Type, nominal crown, half hood length, pixels at the ends of the beads.
TIPS = [
    ('e231', 3.655, 1.65, [
        (426, 549), (536, 517), (660, 492), (774, 485),
        (859, 488),
    ]),
    ('jr209', 3.67, 1.67, [
        (189, 580), (274, 573), (411, 566), (548, 572),
        (627, 579),
    ]),
    ('e233', 3.62, 2.046, [
        (923, 592), (1010, 565), (1099, 546), (1304, 528),
        (1356, 529),
    ]),
]


def end(camera, pixels, z):
    eye = np.array(camera['eye'])
    uv = (np.array(pixels)-np.array(camera['size'])/2)/camera['f']
    d = np.c_[uv, np.ones(len(uv))] @ camera['axes']
    x, y, _ = (eye + d*(z-eye[2])/d[:, 2:]).T
    fit = np.polyfit(x, y, 2)
    return -fit[0], np.std(np.polyval(fit, x)-y)


def tips(camera, pixels, crown, half_length, sag):
    p = sheet(camera, pixels, 1., crown, sag)
    z = p[:, 1]
    return np.std(z), np.mean(z)-half_length


if __name__ == '__main__':
    cameras = json.loads(Path(__file__).with_name('cameras.json').read_text())
    for series, z, points in ENDS:
        print(series, 'end z m, drop at 1 m and RMS in mm')
        for dz in [-.1, 0., .1]:
            drop, err = end(cameras[series], points, z+dz)
            print(f'  {z+dz:+.2f} {drop*1000:.1f} {err*1000:.2f}')
    for series, h, half, points in TIPS:
        cam = cameras[series+'-hood']
        print(series, 'tip height change, drop at 1 m, gap, RMS in mm')
        for dy in [-.010, 0., .010]:
            options = []
            for mm in range(20, 162, 2):
                err, gap = tips(cam, points, h+dy, half, mm*.001)
                options.append((err, mm, gap))
            for err, mm, gap in [min(options), options[30]]:
                print(f'  {dy*1000:+.0f} {mm} {gap*1000:.1f} {err*1000:.1f}')

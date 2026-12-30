"""Keiyo 514, private source keiyo-0-detail.jpg, listed in ref/list.json.
Coordinates relative to the 1040 x 900 crop at (320,1056) of a 1600 x 2400 frame.
Two low marks fall below it. The near car has no roof collector. X is right, Z towards the driving end.
The camera uses neither the beads nor the separate fittings as constraints.
Run with OPENBLAS_NUM_THREADS=1 python3 -B keiyo.py [--save].
"""
import json
import sys
from pathlib import Path

import numpy as np

from cameras import fit, rays
from openings import sheet

CROP = [320, 1056, 1040, 900]
SHIFT = np.array(CROP[:2])
BODY = [
    (-1.475, 3.28, -9.75, 191, 124), (0, 3.62, -9.75, 284, 96),
    (-1.40, 3.28, 9.88, 715, 760), (1.40, 3.28, 9.88, 1026, 762),
    (-1.30, 1., 9.88, 704, 991), (1.30, 1., 9.88, 1001, 983),
]
# Rounded AC outline and cab: these corners are approximate. Use the
# longitudinal door stations measured on T37 (a different train).
COVER = [
    (0, 4.0085, 1.236, 565, 344), (-1.07, 3.74, 1.236, 470, 374), (1.07, 3.74, 1.236, 647, 370),
    (0, 4.0085, -2.856, 447, 226), (-1.07, 3.74, -2.856, 361, 251), (1.07, 3.74, -2.856, 529, 246),
]
DOORS = [(-1.475, 2.98, z+u, x, y) for z, a, b in [
    (-7.41, (217, 180), (241, 206)), (-2.47, (320, 310), (351, 340)),
    (2.47, (449, 454), (487, 500)), (6.09, (562, 600), (610, 654)),
] for u, (x, y) in [(-.65, a), (.65, b)]]

# Highlight axes, not the grey edges of the outer ledges. Averaged over
# 42 transverse profiles at z=6.36..8.11, 2..4.8 and -5.94..-3.65 m, then
# marked at the middle profile. None of the three crosses a transverse gap.
BEADS = [
    [(679.5, 612.6), (692.2, 610.3), (704.8, 608.3), (717.4, 606.5), (730.0, 605.0),
     (748.9, 603.1), (761.2, 602.2), (773.6, 601.6), (786.0, 601.2), (798.1, 601.0),
     (816.1, 601.2), (827.7, 601.6), (839.4, 602.3), (850.4, 603.1), (861.4, 604.2)],
    [(546.4, 461.8), (558.0, 459.9), (569.7, 458.2), (581.2, 456.7), (592.8, 455.5),
     (610.0, 454.0), (621.2, 453.4), (632.4, 452.9), (643.6, 452.7), (654.8, 452.7),
     (671.0, 453.1), (681.5, 453.6), (692.1, 454.3), (702.4, 455.2), (712.9, 456.3)],
    [(328.2, 214.8), (337.8, 213.4), (347.4, 212.2), (357.1, 211.2), (366.7, 210.3),
     (381.3, 209.4), (390.7, 209.0), (400.2, 208.8), (409.4, 208.8), (418.7, 209.0),
     (432.7, 209.6), (441.4, 210.2), (450.3, 210.9), (459.0, 211.8), (467.5, 212.9)],
]
# Ends on either side of the two transverse gaps and just behind the cab.
CUTS = [
    [(286, 172), (318, 165), (349, 166), (380, 165)],
    [(297, 182), (341, 176), (379, 175), (402, 177)],
    [(613, 540), (664, 531), (728, 524), (785, 523)],
    [(633, 563), (686, 552), (728, 548), (805, 550)],
    [(736, 674), (786, 664), (837, 659), (925, 667)],
]


def solve(focal=None):
    marks = np.array(BODY+COVER+DOORS)
    marks[:, 3:] += SHIFT
    low, high = (2250, 4300) if focal is None else (focal, focal+1)
    return fit(marks, 1600, 2400, low, high)


def report(camera):
    print(f"f={camera['f']} RMS={camera['rms']:.2f} px")
    for marks in BEADS:
        xz = sheet(camera, marks+SHIFT, 1., 3.63, .08)
        intervals = np.diff(xz[:, 0])*1000
        regular = np.median(np.delete(intervals, [4, 9]))
        broad = np.median(intervals[[4, 9]])
        assert 110 < regular < 140 and 165 < broad < 210
        print(f'  {len(marks)} beads at {xz[:, 1].mean():+.2f} m: {regular:.1f} mm, groups {broad:.1f} mm')
    breaks = [np.median(sheet(camera, marks+SHIFT, 1., 3.63, .08)[:, 1]) for marks in CUTS]
    print('  bead breaks Z:', np.round(breaks, 2))
    for marks, h in [([(798, 698)], 3.60), ([(892, 668), (762, 530)], 3.68),
                     ([(320, 169), (411, 169)], 3.65), ([(320, 106)], 3.84)]:
        print('  X,Z:', rays(camera, marks+SHIFT, h).round(2).tolist())


if __name__ == '__main__':
    pose = solve()
    report(pose)
    # EXIF 46 mm equivalent. Unknown crop, so test a full-width 36 mm
    # sensor on the long edge as well as fitting the focal distance.
    report(solve(3067))
    if '--save' in sys.argv:
        pose['crop'] = CROP
        Path(__file__).with_suffix('.json').write_text(json.dumps(pose, indent=2)+'\n')

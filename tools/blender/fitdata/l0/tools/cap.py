"""Measure the visible nose on c07, c12 and c09 independently of the old masks.

    python3 -B tools/cap.py [--shape ...]
Photo source and credits in ../ref/list.json. Marks relative to the crop
origins in AT. They stop where the platform hides the lower lip.
For a steep edge a vertical residual is misleading. Intersect each ray
from inside the face in the image with the projected ring grid and take
the last intersection. Distances here are radial in the working image.
"""
import argparse
from pathlib import Path

import numpy as np

from cross import S, C, CAMS
import sil

LOW = [(62, 536), (77, 558), (100, 607), (120, 639), (151, 686), (175, 711),
       (200, 730), (225, 749), (255, 767), (282, 782), (317, 796), (354, 809),
       (398, 823), (445, 838), (489, 851), (537, 864), (586, 874), (610, 879)]
HIGH = [(58, 470), (74, 425), (96, 390), (126, 351), (158, 320), (200, 286),
        (237, 261), (291, 230), (346, 203), (413, 172), (480, 148), (558, 109),
        (628, 83), (690, 51), (735, 29)]

# c12 has a view below the right lamp where the near side is obscured.
# c09 shows only the far cheek. The dimensions are of the original files.
END = [(686, 719), (715, 718), (753, 717), (796, 715), (804, 701),
       (811, 681), (815, 659), (818, 632), (816, 610), (807, 589)]
CHECK = [(716, 459), (737, 445), (761, 424), (775, 405), (782, 381), (782, 359),
         (777, 341), (765, 324), (750, 309), (728, 294), (695, 277), (657, 261)]
AT = {
    'c07': ((460., 958.), (755, 2223), (5472, 3648)),
    'c12': ((1421., 980.), (1739, 986), (3171, 2061)),
    'c09': ((1823., 907.), (3650, 1710), (4487, 2524)),
}


def radial(xyz, marks, camera):
    *cam, size = CAMS[camera]
    pixel = C.project(cam, xyz.reshape(-1, 3), *size)[:, :2].reshape(*xyz.shape[:-1], 2)
    centre, offset, raw_size = AT[camera]
    dst = (np.array(marks) + offset)*size/raw_size
    grid = pixel - centre
    start = np.concatenate([grid[:-1].reshape(-1, 2), grid[:, :-1].reshape(-1, 2)])
    end = np.concatenate([grid[1:].reshape(-1, 2), grid[:, 1:].reshape(-1, 2)])
    result = []
    for target in dst - centre:
        tangent = np.array([-target[1], target[0]])
        a, b = start @ tangent, end @ tangent
        ok = (a < 0) != (b < 0)
        hit = start[ok] + ((a[ok] / (a[ok]-b[ok]))[:, None]) * (end[ok]-start[ok])
        radius = np.linalg.norm(target)
        result.append(np.max(hit @ target)/radius - radius)
    return np.array(result)


def prow():
    ds = np.r_[0., np.geomspace(0.003, 2.4, 48), 2.49, 2.58, 2.67, 2.76, 2.85]
    out = []
    for d in ds:
        half = S.section(d)
        if not d:
            half[:] = [0., S.top_y(0.)]
        ring = np.vstack([half, half[-2::-1] * [-1, 1]])
        out.append(np.column_stack([ring, np.full(len(ring), S.NOSE_TIP - d)]))
    return np.array(out)


def report(xyz):
    for key, marks, camera in [('lip', LOW, 'c07'), ('shoulder', HIGH, 'c07'),
                               ('end', END, 'c12'), ('check', CHECK, 'c09')]:
        r = radial(xyz, marks, camera)
        print(f'{key} RMS {np.mean(r**2)**.5:.2f} max {max(abs(r)):.2f} px', r.round(1))


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--shape', type=Path)
    args = p.parse_args()
    if args.shape:
        if not args.shape.is_file():
            p.error(f'missing {args.shape}')
        sil.load_shape(args.shape)
    report(prow())

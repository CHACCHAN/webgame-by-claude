"""Compare two static viewpoints from views.json in 8-bit luma.

Run in models with one or more game capture directories. Not a measure of
temporal aliasing: the images also include parallax, exposure, grain and JPEG.
Use the same 1920x1080 settings, course, camera and crops for each revision.
"""
from pathlib import Path
import sys

import numpy as np
from PIL import Image

# Candidate 0f739c84, 1920 x 1080. Hold the same integer displacement
# for the fan and its adjacent grille: one 90000 slot pitch nearly matches
# the camera motion, so minimising on that bank alone gives a false zero.
# Final field = pixel offset, estimated from the aperture at that depth.
REGIONS = {
    '30000': {'fan': (915, 803, 1005, 841, 6), 'bank': (847, 802, 883, 872, 6),
              'ribs': (884, 642, 1039, 727, 4)},
    '50000': {'fan': (927, 616, 992, 635, 4), 'bank': (1018, 613, 1044, 657, 4)},
    '80000': {'fan': (927, 615, 992, 640, 4), 'bank': (878, 617, 900, 654, 4)},
    '90000': {'fan': (909, 633, 1011, 668, 4), 'bank': (854, 643, 877, 704, 4)},
}


def read(path):
    with Image.open(path) as im:
        assert im.size == (1920, 1080), path
        return np.asarray(im.convert('L'), dtype=np.float32)


def measure(root):
    print(root.name, 'series / crop / RMS of difference after mean removal (native, 5x5 mean) / original contrast')
    for series, regions in REGIONS.items():
        base = read(root / series / 'edwards-dawn-chase.jpg')
        moved = read(root / series / 'edwards-dawn-offset.jpg')
        for key, (left, top, right, bottom, shift) in regions.items():
            a = base[top:bottom, left:right]
            b = moved[top:bottom, left+shift:right+shift]
            delta = a-b
            local = np.lib.stride_tricks.sliding_window_view(delta, (5, 5)).mean(axis=(-1, -2))
            print(f'{series} {key:5} {delta.std():6.2f} {local.std():6.2f} {a.std():6.2f}')


if __name__ == '__main__':
    if len(sys.argv) < 2:
        raise SystemExit('usage: offset.py CAPTURE_DIR [CAPTURE_DIR ...]')
    for arg in sys.argv[1:]:
        measure(Path(arg))

"""Compare two static viewpoints from views.json in 8-bit luma.

Run in models with one or more game capture directories. Not a measure of
temporal aliasing: the images also include parallax, exposure, grain and JPEG.
Use the same 1920x1080 settings, course, camera and crops for each revision.
"""
from pathlib import Path
import sys

import numpy as np
from PIL import Image

# Small crops within the nearest complete fan and adjacent ventilation bank.
# Last column: horizontal displacement in pixels after a 35 mm camera move,
# chosen once on the 94777cee captures by least squared error over 0..12 px.
REGIONS = {
    '30000': {'fan': (915, 812, 1005, 846, 6), 'bank': (844, 810, 884, 877, 6),
              'ribs': (880, 654, 1040, 723, 4)},
    '50000': {'fan': (929, 600, 991, 619, 4), 'bank': (1014, 601, 1046, 638, 4)},
    '80000': {'fan': (922, 617, 998, 644, 4), 'bank': (878, 624, 900, 654, 4)},
    '90000': {'fan': (916, 517, 1004, 542, 3), 'bank': (882, 521, 898, 560, 3)},
}


def read(path):
    with Image.open(path) as im:
        assert im.size == (1920, 1080), path
        return np.asarray(im.convert('L'), dtype=np.float32)


def measure(root):
    print(root.name, 'series / crop / RMS after mean removal / contrast (standard deviation)')
    for series, regions in REGIONS.items():
        base = read(root / series / 'edwards-dawn-chase.jpg')
        moved = read(root / series / 'edwards-dawn-offset.jpg')
        for key, (left, top, right, bottom, shift) in regions.items():
            a = base[top:bottom, left:right]
            b = moved[top:bottom, left+shift:right+shift]
            print(f'{series} {key:5} {(a-b).std():6.2f} {a.std():6.2f}')


if __name__ == '__main__':
    if len(sys.argv) < 2:
        raise SystemExit('usage: offset.py CAPTURE_DIR [CAPTURE_DIR ...]')
    for arg in sys.argv[1:]:
        measure(Path(arg))

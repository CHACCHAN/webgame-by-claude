"""Isolated dark pixels on otherwise uninterrupted portions of the hoods.

Use the 1920 x 1080 WebGL 2 shots in README.md, including the original JPEG
encoding on Edwards. A count is specific to a viewpoint, backend and light.
It is a comparison of pictures, not proof of holes in the underlying surface.
"""
from argparse import ArgumentParser
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw


def spots(path, corners):
    with Image.open(path) as frame:
        assert frame.size == (1920, 1080)
        mask = Image.new('1', frame.size)
        ImageDraw.Draw(mask).polygon(corners, fill=1)
        y, x = np.nonzero(mask)
        a = np.array(frame.convert('L'), dtype=np.int16)
    # Compare to all four neighbours. Exclude lines and edges by also
    # requiring the centre to be darker than the darkest neighbour.
    adj = np.array([a[y+u, x+v] for u, v in [(1, 0), (-1, 0), (0, 1), (0, -1)]])
    diff = adj-a[y, x]
    dark = (diff.min(axis=0) > 12) & (diff.mean(axis=0) > 52)
    print(path.name, 'pixels', x.size, 'isolated dark', dark.sum())
    return np.c_[x[dark]+.5, y[dark]+.5]


def lid(points):
    # Project each column boundary (mm) onto the 66 degree vertical field
    # of view of the "detail" probe. Assume zero roll on the runway.
    eye = np.array([3.5, 5.9, 4.6])
    fwd = [0, 3.7, 0]-eye
    fwd /= np.linalg.norm(fwd)
    right = np.cross(fwd, [0, 1, 0])
    right /= np.linalg.norm(right)
    camera = np.array([right, np.cross(right, fwd), fwd])
    f = 540/np.tan(np.radians(33))

    def project(x, z):
        i = x*12/.865
        a = int(i)
        y = 4.056-.261*(a*a+(i-a)*(2*a+1))/144
        u, v, d = camera @ ([x, y, z]-eye)
        return np.array([960+f*u/d, 540-f*v/d])

    cols = [464+i*41+d for i in range(6) for d in (0, 25)]
    distances = []
    for mm in cols:
        a, b = project(mm/1000, 1), project(mm/1000, -1)
        normal = np.array([b[1]-a[1], a[0]-b[0]])
        distances.append(abs((points-a) @ normal)/np.linalg.norm(normal))
    best = np.min(distances, axis=0)
    print('80000 within 0.5 px of the twelve projected edges', (best < .5).sum())


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--game', type=Path, help='Edwards shots, folder containing 80000/')
    parser.add_argument('--motion', type=Path, help='Kirifuri shots, folder for tobu50000 and tobu80000')
    opt = parser.parse_args()
    if opt.game:
        # |x| 0.39..0.71 m, longitudinal station ±1 m. No bolt or seam here.
        lid(spots(opt.game/'80000'/'edwards-dawn-detail.jpg',
                  [(912, 554), (953, 585), (1111, 502), (1075, 479)]))
    if opt.motion:
        for car, mask in [
            (50000, [(821, 684), (1100, 684), (1118, 816), (802, 816)]),
            (80000, [(821, 662), (1099, 662), (1119, 795), (801, 795)]),
        ]:
            for i in range(10):
                spots(opt.motion/f'tobu{car}-{i}.png', mask)
    if not opt.game and not opt.motion:
        parser.error('specify --motion and/or --game')

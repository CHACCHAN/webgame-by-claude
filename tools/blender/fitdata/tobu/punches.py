"""Measure the punched cover in 30000note-51.jpg (31607, Coupy).
Use the privately held 1200 x 1600 reference. The curved scan lines
either side of the horizontal bar are picked in image coordinates. The
assumed brightness of the metal and the shadow in each slot affect widths.
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image

from cameras import estimate
from overhead import close, plane


def measure(photo):
    with Image.open(photo) as im:
        assert im.size == (1200, 1600), im.size
        light = np.asarray(im.convert('L'), dtype=float)
    cam = close('30000', estimate)

    def mm(x, y):
        pts = np.array([x, y]).T*.625  # camera solved at 750 x 1000
        p = plane(cam, pts, 4.039)
        for _ in range(12):
            p = plane(cam, pts, 4.039-.158*(p[:, 0:1]/.83)**2)
        return p*1000

    # Parallel to the centre bar. On the left, count the peaks above
    # their neighbours 3 px away. The last slot is bounded by the skin.
    pitch, widths, middle = [], [], []
    for d in (-14, -11, -8, -6, 6, 8, 11, 14):
        x = np.arange(849)
        centre = round(668.6-.33*d)
        y = (785+d+.00061*(x-670)**2-.022*(x-670)).round().astype(int)
        a = np.mean([light[y+i, x] for i in (-1, 0, 1)], axis=0)
        u = np.arange(510, centre-9)
        peaks = u[(a[u] > a[u-1]) & (a[u] >= a[u+1]) &
                  (a[u]-np.maximum(a[u-3], a[u+3]) > 10)]
        steps = np.diff(mm(peaks, y[peaks])[:, 0])
        pitch.extend(steps)
        print(f'row {d:+d} px: {len(peaks)} webs between {len(peaks)+1} holes',
              f'from x={peaks[0]} to {peaks[-1]}, mean pitch {np.mean(steps):.2f} mm')

        # Approximate width by the integrated light above the adjacent
        # openings. Limit this to the centre where the finish is similar.
        white = a[centre-3:centre+4].mean()
        xp = np.arange(centre-40, centre+41)
        scale = np.median(np.diff(mm(xp, y[xp])[:, 0]))
        base = np.repeat([a[centre-9:centre-7].mean(), a[centre+8:centre+10].mean()], [10, 9])
        middle.append(np.sum((a[centre-9:centre+10]-base)/(white-base))*scale)
        for j in (-3, -2, -1, 1, 2, 3):
            p = round(centre+np.sign(j)*5.3+10*j)
            shade = .5*(a[p-5:p-2].mean()+a[p+3:p+6].mean())
            widths.append(np.sum(a[p-3:p+4]-shade)/(white-shade)*scale)

    # The other direction. Follow the long slots through the transverse bar.
    across = []
    for j in (-6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5):
        y = np.arange(774, 798)
        cx = 668.6-.33*(y-785)
        x = np.rint(cx+10*j).astype(int)
        a = light[y, x]
        white = light[y, np.rint(cx).astype(int)].mean()
        p = 7+np.argmax(a[7:17])
        base = np.linspace(a[p-6:p-3].mean(), a[p+4:p+7].mean(), 7)
        scale = np.median(np.diff(mm(cx+10*j, y)[:, 1]))
        across.append(np.sum((a[p-3:p+4]-base)/(white-base))*scale)
    for label, values in [('pitch', pitch), ('web', widths), ('middle', middle), ('cross', across)]:
        print(label, len(values), 'measurements, mm [min, median, max]',
              np.round(np.percentile(values, [0, 50, 100]), 2))

    # On the right the reflection covers some slots. Use the outermost
    # two visible peaks to check the count for the same four upper rows.
    for d, a, b in [(-14, 688, 817), (-11, 687, 816), (-8, 686, 816), (-6, 686, 815)]:
        x = np.array([a, b])
        y = np.rint(785+d+.00061*(x-670)**2-.022*(x-670))
        span = np.diff(mm(x, y)[:, 0])[0]
        print(f'right {d:+d} px: {span:.1f} mm, {span/np.mean(pitch):.2f} intervals')

    # Trace the slot centre lines on the two units and pick the largest
    # dark-to-light change (inside to cover). The upper edge on the left
    # is relatively free of glare. The lower edge over the hub and the
    # right half include highlights from the impeller, so do not fit them.
    f, _, eye, axes = cam[1]
    for u, v in [(669, 785), (800, 381)]:
        cx, cz = mm(np.array([u]), np.array([v]))[0]/1000
        ends = []
        z = np.arange(223)*.002
        for j in range(15):
            x = cx-(.02465+.0233*j)
            line = np.c_[np.full_like(z, x), np.full_like(z, 4.039-.158*(x/.83)**2), cz-z]
            rays = (line-eye) @ axes.T
            uv = [600, 800]+1.6*f*rays[:, :2]/rays[:, 2:]
            col, row = np.rint(uv).astype(int).T
            a = light[row, col]
            loc = np.arange(30, 212)
            delta = sum(a[loc+i]-a[loc-i] for i in range(2, 10))/8
            ends.append(round(1000*z[loc[np.argmax(delta)]]))
        print('centre', u, v, 'upper left slot ends (mm)', ends)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('photo', type=Path)
    measure(parser.parse_args().photo)

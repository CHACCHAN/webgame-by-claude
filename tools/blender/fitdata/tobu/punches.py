"""Measure the punched cover in 30000note-51.jpg (31607, Coupy).
Use the privately held 1200 x 1600 reference. The curved scan lines
either side of the horizontal bar are picked in image coordinates. The
assumed brightness of the metal and the shadow in each slot affect widths.
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image

from cameras import estimate
from guard80000 import sample
from overhead import close, plane


def measure(photo):
    with Image.open(photo) as im:
        assert im.size == (1200, 1600), im.size
        light = np.asarray(im.convert('L'), dtype=float)
    cam = close('30000', estimate)

    def mm(x, y, lift=0.):
        pts = np.array([x, y]).T*.625  # camera solved at 750 x 1000
        p = plane(cam, pts, 4.039)
        for _ in range(12):
            p = plane(cam, pts, 4.039+lift-.158*(p[:, 0:1]/.83)**2)
        return p*1000

    # Nearest joint on the intact lid and the rolled end plate. The
    # bright spots lie on the metal just beside the seam, not in its
    # shadow. Take the lateral pitch relative to each middle fastener.
    for row in [[(384, 1006), (612, 970), (845, 992)],
                [(251, 1315), (515, 1270), (785, 1293)]]:
        loc = mm(*np.array(row).T)
        print('fasteners lateral pitch (mm)', np.diff(loc[:, 0]).round(2))

    # Estimate apparent full width at half depth across the nearest
    # crease. Stay between the specular highlights of the fasteners.
    # Interpolate the 50% crossings on each side of the trough.
    widths = []
    for u in [*range(520, 581, 5), *range(640, 741, 5)]:
        rows = np.arange(947, 997)
        a = light[rows, u-1:u+2].mean(1)
        m = int(a.argmin())
        if m < 12 or m > len(a)-13:
            raise ValueError('crease outside search range')
        cuts = []
        for s in (-1, 1):
            side = a[m+s*np.arange(13)]
            level = (a[m]+np.median(side[9:]))/2
            j = int(np.flatnonzero(side > level)[0])
            t = (level-side[j-1])/(side[j]-side[j-1])
            cuts.append(rows[m]+s*(j-1+t))
        ends = mm(np.array([u, u]), np.array(cuts))
        widths.append(ends[1, 1]-ends[0, 1])
    print('seam shadow (mm), n, p10 / p50 / p90', len(widths), np.quantile(widths, [.1, .5, .9]).round(2))

    # Nearest end plate. On each of the left-hand sunlit strips
    # locate the trough, then the greatest sustained drop to the end.
    gaps = []
    raised = []
    for u, y in [(230, 1314), (268, 1300), (296, 1294), (324, 1288),
                 (352, 1282), (394, 1275), (420, 1271), (449, 1267),
                 (480, 1264), (498, 1263)]:
        rows = np.arange(y-8, y+31)
        a = light[rows, u-2:u+3].mean(1)
        centre = int(np.argmin(a[:16]))
        sample = np.arange(centre+10, centre+21)
        edge = sample[np.argmax(a[sample-2]-a[sample+2])]
        recent = mm(np.array([u, u]), rows[[centre, edge]])
        gaps.append(recent[1, 1]-recent[0, 1])
        high = mm(np.array([u]), rows[[centre]], .004)
        raised.append(recent[1, 1]-high[0, 1])
    print('end return (mm)', np.round(gaps, 1), 'median', round(float(np.median(gaps)), 1))
    print('return with +4 mm crease (mm)', np.round(raised, 1), 'median', round(float(np.median(raised)), 1))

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


def contrast(label, read):
    """Mean slot brightness as a fraction of adjacent lid brightness.
    Positive z is away from the viewer. The rectangular windows do not
    cross the shaft or either horizontal edge of the cover.
    """
    for side, tag in ((1, 'far'), (-1, 'near')):
        x = np.arange(55, 193, 2)
        x = np.r_[-x[::-1], x]
        plate = read(x, side*np.arange(420, 473, 2)[:, None])
        for r, low, high in (('inner', 60, 175), ('outer', 235, 305)):
            slots = read(x, side*np.arange(low, high, 2)[:, None])
            print(label, tag, r, 'panel', round(plate.mean(), 1), 'grille', round(slots.mean(), 1),
                  'ratio', round(slots.mean()/plate.mean(), 3), 'sd', round(slots.std(), 1),
                  'above panel %', round(100*(slots>plate.mean()).mean(), 1))


def from_game(root, view):
    path = root/'30000'
    data = json.loads((path/'edwards-dawn.json').read_text())
    assert data['id'] == 'tobu30000'
    camera = data['cameras'][view]
    assert camera['fov'] == 66
    matrix = np.array(camera['matrix']).reshape(4, 4).T
    with Image.open(path/f'edwards-dawn-{view}.jpg') as image:
        assert image.size == (1920, 1080)
        pixels = np.array(image.convert('L'), dtype=float)

    def read(x, z):
        x, z = np.broadcast_arrays(x*.001, z*.001)
        world = np.stack([x, 4.039-.158*(x/.83)**2, z-4.16, np.ones_like(x)], axis=-1)
        clip = world @ matrix.T
        assert (clip[..., 3] > 0).all()
        uv = clip[..., :2]/clip[..., 3:]*[960, -540]+[959.5, 539.5]
        return sample(pixels, *np.moveaxis(uv, -1, 0))

    return read


def from_photo(photo):
    with Image.open(photo) as im:
        assert im.size == (1200, 1600)
        pixels = np.array(im.convert('L'), dtype=float)
    # 31607 is seen from the opposite end. Turn each fan to face
    # the viewer and register the centres on the observed crossbars.
    _, (f, _, eye, axes) = close('30000', estimate)
    for station, u, v in [(4.155, 669, 785), (1.085, 800, 381)]:
        def project(x, z):
            x, z = np.broadcast_arrays(x*.001, z*.001)
            world = np.stack([x, 4.039-.158*(x/.83)**2, station-z], axis=-1)
            rays = (world-eye) @ axes.T
            return [600, 800]+1.6*f*rays[..., :2]/rays[..., 2:]
        delta = [u, v]-project(0, 0)
        contrast('31607 '+str(u),
                 lambda x, z: sample(pixels, *np.moveaxis(project(x,z)+delta, -1, 0)))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('photo', type=Path)
    parser.add_argument('--game', type=Path, nargs='+', help='compare light levels across the nearest fan')
    args = parser.parse_args()
    measure(args.photo)
    from_photo(args.photo)
    for path in args.game or []:
        for view in ('chase', 'offset'):
            contrast(str(path)+' '+view, from_game(path, view))

"""Lid seams, screw rows and the shadow under the louvres of 51001.

Image 45, 1200 by 1600. Use the nine casing points fitted by overhead.close,
not the fasteners, to obtain the camera. The opposite screw row is partly
obscured by a cable. Work with spacings to suppress a common registration
offset. None of the measurements establishes the actual pressing depth.
"""
import argparse
import json
from pathlib import Path
from statistics import mean, median


# Back to front. None of these points was used to find the camera.
LEFT = [(337, 398), (338, 441), (342, 536), (343, 571), (345, 654),
        (348, 747), (352, 854), (354, 909), (359, 1095), (363, 1204)]
RIGHT = {2: (845, 540), 3: (858, 574), 4: (892, 656), 6: (971, 854),
         7: (992, 907), 8: (1067, 1089), 9: (1111, 1196)}
SEAM = [(348, 591), (351, 680), (353, 728), (356, 802), (367, 1123), (369, 1170)]
CROSS = [
    [(369, 542), (483, 510), (603, 499), (719, 512), (829, 546)],
    [(380, 865), (528, 820), (673, 806), None, (947, 858)],
    [(406, 1217), (575, 1168), (756, 1149), (930, 1164), (1101, 1209)],
]
# 7 dark lip edges per row on the left. The first two sections are
# farther away. The other five cross the near pair of banks.
SLOTS = {
    452: [360, 371, 382, 393, 405, 416, 428],
    501: [362, 374, 385, 397, 409, 421, 433],
    905: [381, 396, 412, 427, 442, 458, 474],
    924: [382, 398, 413, 428, 444, 460, 476],
    980: [385, 401, 417, 433, 449, 465, 482],
    1018: [387, 403, 419, 436, 452, 469, 485],
    1029: [388, 404, 420, 436, 453, 470, 487],
}


def positions(camera, extra=0):
    r, eye = camera['axes'], camera['eye']
    f = camera['lens']*1600/36

    def point(uv, lift=9):
        ray = [(uv[0]-600)/f, (uv[1]-800)/f, 1.]
        dx, dy, dz = [sum(a*b for a, b in zip(ray, col)) for col in zip(*r)]
        x = 0.
        for _ in range(20):
            y = 4.041+.001*lift-(.166+extra)*(x/.90)**2
            distance = (y-eye[1])/dy
            x = eye[0]+distance*dx
        return x*1000, (eye[2]+distance*dz)*1000

    def report(label, samples):
        print(label, 'mm, range', round(min(samples), 2), round(max(samples), 2),
              'median', round(median(samples), 2))

    print('assumed shoulder drop (mm)', 166+extra*1000)
    left = list(map(point, LEFT))
    pairs = [(a[1]-b[1])/2 for a,b in zip(left[5:], left[4::-1])]
    print('half longitudinal spacings, inner to outer (mm)', [round(x, 2) for x in pairs])
    report('half width between screw rows', [(point(p)[0]-left[i][0])/2 for i,p in RIGHT.items()])
    # Measure from the neighbouring row rather than the assumed centre line.
    report('screw row to seam', [point(p, 2)[0]-median(x for x,z in left) for p in SEAM])
    pitch = []
    for row in CROSS:
        x0 = point(row[2])[0]
        pitch.extend((point(p)[0]-x0)/(i-2) for i,p in enumerate(row) if p and i != 2)
    report('transverse screw pitch', pitch)
    pitch = [(point((xs[-1], v), 10)[0]-point((xs[0], v), 10)[0])/6
             for v, xs in SLOTS.items()]
    report('pitch of 7 louvres', pitch)


def appearance(path):
    # Estimate the width at half contrast. Restrict each search to its
    # own period. A broad gradient across the metal is counted as well.
    from PIL import Image
    with Image.open(path) as source:
        assert source.size == (1200, 1600)
        image = source.convert('L')
    print(path)
    for side in ('far', 'near'):
        ratios, widths = [], []
        for v, xs in SLOTS.items():
            if (v < 700) != (side == 'far'):
                continue
            pitch = (xs[-1]-xs[0])/6
            for x in xs:
                lo, hi = round(x-.45*pitch), round(x+.45*pitch)
                def read(u):
                    return image.getpixel((u, v))

                centre = min(range(lo, hi+1), key=read)
                base = mean(max(read(centre+d*step) for step in range(2, round(pitch)))
                            for d in (-1, 1))
                value = read(centre)
                threshold = (value+base)/2
                a = b = centre
                while a > centre-pitch and read(a-1) <= threshold:
                    a -= 1
                while b < centre+pitch and read(b+1) <= threshold:
                    b += 1
                widths.append((b+1-a)/pitch)
                ratios.append(value/base)
        print(side, len(ratios), 'median dark/light', round(median(ratios), 3),
              'median half-contrast width/pitch', round(median(widths), 3))


def pitch(label, read):
    """Spacing of the wires, in mm. Average spectra of traces normal
    to each set. Report peak amplitude and check the two halves separately.
    """
    import numpy as np

    t = np.arange(-240., 241.)
    steps = np.arange(16., 38.01, .05)
    weight = np.hanning(len(t))
    basis = np.exp(2j*np.pi*t[:, None]/steps)*weight[:, None]
    for horizontal in (True, False):
        for sign in (1, -1):
            offset = sign*np.arange(66, 231, 6)[:, None]
            levels = read(t, offset, 10) if horizontal else read(offset, t, 3)
            # Suppress the slow variation on the sides of the well and
            # ignore the brace at z=0 on a lengthwise trace.
            filt = np.hanning(37)
            smooth = np.array([np.convolve(row, filt/filt.sum(), 'same') for row in levels])
            window = np.ones_like(t) if horizontal else np.clip((abs(t)-35)/20, 0, 1)
            signal = (levels-smooth)*window
            amplitudes = abs(signal@basis)*2/(weight@window)
            avg = np.median(amplitudes, axis=0)
            j = np.argmax(avg)
            peaks = steps[np.argmax(amplitudes, axis=1)]
            print(label, 'across' if horizontal else 'along', sign,
                  'peak mm', round(float(steps[j]), 2), 'amplitude', round(float(avg[j]), 2),
                  'within 1 mm', int(np.sum(abs(peaks-steps[j]) < 1)), '/', len(offset))


def grille(photo, folders, model=False, delta=0.):
    """Register the position of each grille using only the rim points.
    Sample from the curved sheet, as in the chase view. The angles of
    view differ, so this compares regions and not individual wires.
    """
    import numpy as np
    from PIL import Image
    from cameras import estimate
    from fans import FanView, contrast, sample
    from openings import EDGES
    from overhead import close, plane

    with Image.open(photo) as im:
        assert im.size == (1200, 1600)
        pixels = np.array(im.convert('L'), dtype=float)
    cam = close('50000', estimate, delta)
    f, _, eye, axes = cam[1]

    def height(x):
        return 4.041-(.166+delta)*(x/.90)**2

    for index, points in enumerate(EDGES['50000']):
        if model:
            # The native cooler view uses this same camera. No fit to
            # the photograph's marks for the two known model centres.
            cx, cz = 0., (1.24, -1.72)[index]
        else:
            rim = plane(cam, points, height(0.))
            for _ in range(12):
                rim = plane(cam, points, height(rim[:, :1]))
            x, z = rim.T
            cx, cz, _ = np.linalg.lstsq(
                np.c_[2*x, 2*z, np.ones_like(x)], x*x+z*z, rcond=None)[0]

        def read(x, z, depth=0):
            x, z = np.broadcast_arrays(cx+x*.001, cz-z*.001)
            rays = (np.stack([x, height(x)-depth*.001, z], axis=-1)-eye) @ axes.T
            uv = [600, 800]+1.6*f*rays[..., :2]/rays[..., 2:]
            return sample(pixels, *np.moveaxis(uv, -1, 0))

        label = ('50000 model' if model else '51001')+' fan '+str(index+1)
        pitch(label, read)
        if not delta:
            contrast(label, read)
    for path in folders:
        for view in ('chase', 'offset'):
            contrast(str(path)+' '+view, FanView(path, '50000', view).read)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('images', nargs='*', type=Path)
    parser.add_argument('--sensitivity', action='store_true')
    parser.add_argument('--fan', type=Path, help='compare the two grilles in 51001-45.jpg')
    parser.add_argument('--model', type=Path, help='check pitch against a 50000 cooler render')
    parser.add_argument('--game', type=Path, nargs='+', help='game directories to compare with --fan')
    args = parser.parse_args()
    if args.game and not args.fan:
        parser.error('--game requires --fan')
    if args.fan:
        grille(args.fan, args.game or [])
        if args.sensitivity:
            for change in (-.04, .04):
                print('extra drop', change)
                grille(args.fan, [], delta=change)
    if args.model:
        grille(args.model, [], model=True)
    positions(json.loads(Path(__file__).with_name('cameras.json').read_text())['50000-cooler'])
    if args.sensitivity:
        from cameras import estimate
        from overhead import close
        for change in (-.04, .04):
            _, (f, _, eye, rot) = close('50000', estimate, change)
            positions(dict(lens=f*36/1000, eye=eye, axes=rot), change)
    for image in args.images:
        appearance(image)

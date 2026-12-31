"""Reference measurements for the Sompo tower. Optional arguments after
the script name: local paths to SP01, C05 or in-game JPEGs to measure
fin width and tone. For direct position errors, supply C05 before the renders.
Run in fit from frontend. Units are metres, original pixels in each photo.
SP01 shows all nineteen ribs. SP03 shows the silhouette of the first rib.
The west bays visible in C05 use the camera in sign-ring-fit.ts.
"""
import sys

import numpy as np
from scipy.optimize import least_squares

# SP01, brightest ridge in a 13 px high band at y = 350.
RIBS = np.array([140, 150, 159, 169, 179, 189, 199, 210, 220, 231,
                 242, 253, 265, 276, 288, 300, 311, 325, 339])
# SP03, steep edge between the deep brown side and the first white fin.
# (y, x). The last 40 pixels are hidden by a tree.
PROFILE = np.array([
    [520, 607], [640, 607], [720, 607], [800, 607], [880, 607],
    [920, 607], [960, 608], [1000, 610], [1040, 613], [1080, 617],
    [1120, 621], [1160, 627], [1200, 633], [1240, 640], [1280, 647],
    [1320, 654], [1360, 662],
])
# C05. Ridges nearest the south corner, after excluding the facade of
# the Nomura building in front. The columns are consecutive, in order.
RIDGES = [
    (12, [399, 427, 455, 482, 510, 537, 564]),
    (213, [376, 405, 434, 462, 491, 519, 548]),
    (400, [354, 384, 414, 444, 474, 503, 532]),
    (600, [324, 356, 387, 419, 450, 481, 512]),
]
# Centres of the dark band from the top of C05 down to the technical
# storey. The pitch increases abruptly below the last recorded row.
BANDS = np.array([38, 68, 100, 131, 162, 194, 226, 257, 290, 322,
                  357, 390, 424, 459, 492, 527, 562, 597, 632, 668])


def bend(t, transition):
    """Parabolic at the vertical tangent, straight near the footing."""
    t = np.clip(t, 0, 1)
    return np.where(t < transition, t * t / transition, 2 * t - transition) / (2 - transition)


def silhouette(params):
    start, join, width, x0 = params
    y, x = PROFILE.T
    return x0 + width * bend((y - start) / (1407 - start), join) - x


def project_c05(x, z, y):
    a, tilt, roll = np.radians([26.80912, 15.69, .06])
    f, cx = 1435.18, 988.52
    delta = np.arctan((cx - 1000) * np.cos(tilt) / f)
    x, z, y = x + 146.64456, z - 41.03113, y - 40.29
    u = z * np.cos(a) - x * np.sin(a)
    v = x * np.cos(a) + z * np.sin(a)
    depth = (v * np.cos(delta) - u * np.sin(delta)) * np.cos(tilt) + y * np.sin(tilt)
    h = (u * np.cos(delta) + v * np.sin(delta)) * f / depth - (cx - 1000)
    m = -y * f / (depth * np.cos(tilt))
    return (cx + h * np.cos(roll) - m * np.sin(roll), 1133 + m * np.cos(roll) + h * np.sin(roll))


def c05(width=54, inset=.59, depth=0):
    x0, z0, x1, z1 = 17.63, 9.74, -.71, 61.80
    dx, dz = x1 - x0, z1 - z0
    length = np.hypot(dx, dz)
    y = np.arange(55.8, 229.7, .1)
    t = bend((124 - y) / (124 - 55.8), .64)

    def at(s):
        x = x0 + (dx * s - dz * depth) / length
        z = z0 + (dz * s + dx * depth) / length
        return project_c05(x + (6.34 - 18.59 * s / length - x) * t,
                           z + (6.15 + 50.90 * s / length - z) * t, y)

    residuals = []
    for k in range(7):
        u, v = at(inset + (12 + k) * width / 18)
        for yy, row in RIDGES:
            residuals.append(np.interp(yy, v[::-1], u[::-1]) - row[k])
    _, v = at(inset + 17.5 * width / 18)
    heights = np.interp(BANDS, v[::-1], y[::-1])
    return np.array(residuals), heights


# SP03, point correspondences between the two service-core corners,
# the top of the eastern ribs and the outside of the skirt.
CORNERS = np.array([
    [.79, 71.34, 236.9, 434, 126], [19.01, 77.63, 236.9, 559, 35],
    [28.32, 72.39, 229.7, 608, 107], [47.3, 19.41, 229.7, 789, 391],
    [38.70, 76.18, 55.8, 676, 1407], [-12.89, 57.35, 55.8, 365, 1423],
])


def project_sp03(xzy, cam):
    px, pz, py, bearing, tilt, roll, f, shift = cam
    x, z, y = (xzy - [px, pz, py]).T
    u = z * np.cos(bearing) - x * np.sin(bearing)
    v = x * np.cos(bearing) + z * np.sin(bearing)
    d = v * np.cos(tilt) + y * np.sin(tilt)
    a = u * f / d
    b = (v * np.sin(tilt) - y * np.cos(tilt)) * f / d
    return np.array([533.5 + a * np.cos(roll) - b * np.sin(roll),
                     800 + shift + b * np.cos(roll) + a * np.sin(roll)]).T


def tie_sp03(cam):
    pred = project_sp03(CORNERS[:, :3], cam) - CORNERS[:, 3:]
    front = []
    for x, z, expected in [(.79, 71.34, 418), (19.01, 77.63, 554), (47.3, 19.41, 795), (28.32, 72.39, 608)]:
        pos = project_sp03(np.array([[x, z, y] for y in [236.9, 87]]), cam)
        front.append(np.interp(845, pos[:, 1], pos[:, 0]) - expected)
    return np.r_[pred.flatten(), front, (cam[2] - 38) * 4, cam[5] * 420, cam[7] / 30]


def profile_sp03(cam, start, join=.64, stride=1):
    # Project the same breakpoints as sompoSkin.ts. The old wall was
    # one inclined plane per triangle, ending abruptly at 112.4 m.
    if join is None:
        y = np.array([55.8, start, 229.7])
        t = np.array([1., 0., 0.])
    else:
        i = np.arange(41)[::stride]
        y = 55.8 + 4.15 * i + 1.5 * (i >= 7)
        y = np.r_[y[y < start], start, 229.7]
        t = bend((start - y) / (start - 55.8), join)
    p = np.stack([28.32 + 10.18 * t, 72.39 + 3.19 * t, y], axis=-1)
    u, v = project_sp03(p, cam).T
    return np.interp(PROFILE[:, 0], v[::-1], u[::-1]) - PROFILE[:, 1]


def fin_width(y, subject):
    """Measure FWHM between the neighbouring troughs. Express apparent
    width in units where the pitch between centres is three metres.
    Exclude each group's first and last peak; they lack two neighbours.
    """
    rows = [(350, RIBS)] if subject == 'SP01' else RIDGES
    width, centre = [], []
    offset = np.zeros(len(rows))
    game = subject == 'render'
    if game:
        # Use the predicted camera to find the correct peak. Measure the
        # centre and width directly, without constraining the two edges.
        offsets, _ = c05()
        offset = offsets.reshape((-1, 4)).mean(axis=0)
    for j, (row, ref) in enumerate(rows):
        p = np.asarray(ref) + offset[j]
        if game:
            scale = y.shape[0] / 1500
            p = y.shape[1] / 2 + (p - 1000) * scale
            row = round(row * scale)
        radius = 4 if subject == 'SP01' else 2
        line = y[row - radius:row + radius + 1].mean(axis=0)
        for k in range(1, len(p) - 1):
            u, step = p[k], (p[k + 1] - p[k - 1]) / 2
            x = np.arange(round(u - .6 * step), round(u + .6 * step) + 1)
            candidates = x[np.abs(x - u) <= .31 * step]
            peak = candidates[np.argmax(line[candidates])]
            low = max(line[x[0]:peak].min(), line[peak + 1:x[-1] + 1].min())
            high = line[peak]
            if high - low < 33:
                print('missing or obscured rib at %s, %s; skipping widths' % (round(u), row))
                return None
            level = (low + high) / 2

            def edge(d):
                for i in range(1, len(x)):
                    n = peak + d * i
                    if line[n] < level:
                        t = (level - line[n]) / (line[n - d] - line[n])
                        return i - t
                raise ValueError('unresolved edge')

            left, right = edge(-1), edge(1)
            width.append(3 * (right + left) / step)
            mid = peak + (right - left) / 2
            centre.append((mid - y.shape[1] / 2) / scale + 1000 if game else mid)
    print(subject, 'apparent widths', len(width), 'quartiles', np.percentile(width, [25, 50, 75]).round(4))
    return np.asarray(centre)


def tone(filename):
    """C05. Sample five rectangles containing several fins and bays.
    For an in-game capture allow for the wider viewport at the same
    vertical field of view. Compare percentiles, not individual pixels.
    """
    from PIL import Image
    with Image.open(filename) as image:
        rgb = np.asarray(image.convert('RGB'), dtype=float)
    h, w, _ = rgb.shape
    scale = h / 1500
    y = rgb @ [.2126, .7152, .0722]
    if (w, h) == (600, 1195):
        return 'SP01', fin_width(y, 'SP01')
    if (w, h) != (2000, 1500) and 9 * w != 16 * h:
        raise ValueError('use the full SP01 or C05 photograph, or the dawn sompo-circle view')
    results = []
    for row, left, right in [(52, 393, 503), (196, 377, 492), (384, 356, 474),
                             (598, 324, 450), (766, 292, 420)]:
        x0, x1 = (round(w / 2 + (x - 1000) * scale) for x in [left, right])
        y0, y1 = (round((row + dx) * scale) for dx in [-37, 37])
        results.append(np.percentile(y[y0:y1, x0:x1], [10, 50, 90]))
    print(filename, 'C05 median by rectangle Y10/50/90', np.median(results, axis=0).round(1))
    subject = 'C05' if w == 2000 and h == 1500 else 'render'
    return subject, fin_width(y, subject)


def report(name, errors):
    print(name, len(errors), 'RMS %.3f max %.3f px' % (np.mean(errors ** 2) ** .5, np.max(np.abs(errors))))


if __name__ == '__main__':
    i = np.arange(len(RIBS))

    def pitch(q):
        return (q[0] + q[1] * i) / (1 + q[2] * i) - RIBS

    report('SP01 spacing', least_squares(pitch, [140, 10, 0]).fun)
    fit = least_squares(silhouette, [890, .65, 65, 607])
    print('SP03 start, transition, widening, x0', fit.x)
    report('SP03 profile', fit.fun)
    report('SP03 rounded profile', silhouette([891, .64, 63, 607]))
    cam = least_squares(tie_sp03, [120, 240, 38, -2.06, .28, 0, 1600, 250], max_nfev=300).x
    print('SP03 camera', cam.round(5))
    report('SP03 control coordinates', tie_sp03(cam)[:16])
    for name, args in [('survey', (112.4, None)), ('street', (124, .64)), ('distance', (124, .64, 2))]:
        d = profile_sp03(cam, *args)
        report('SP03 ' + name, d)
        report('SP03 ' + name + ' relative to upright', d - np.mean(d[:5]))
    errors, levels = c05()
    report('C05 ridges', errors)
    print('C05 offsets by row', errors.reshape((-1, 4)).mean(axis=0))
    print('C05 levels', levels.round(2))
    print('C05 step %.3f m' % np.median(-np.diff(levels)))
    measured = None
    for filename in sys.argv[1:]:
        subject, centres = tone(filename)
        if subject == 'C05':
            measured = centres
        elif subject == 'render' and centres is not None and measured is not None:
            report('C05 measured against render', centres - measured)

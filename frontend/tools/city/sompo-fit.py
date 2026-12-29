"""Reference measurements for the Sompo tower. No images are loaded.
Run in fit from frontend. Units are metres, original pixels in each photo.
SP01 shows all nineteen ribs. SP03 shows the silhouette of the first rib.
The west bays visible in C05 use the camera in sign-ring-fit.ts.
"""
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
    errors, levels = c05()
    report('C05 ridges', errors)
    print('C05 offsets by row', errors.reshape((-1, 4)).mean(axis=0))
    print('C05 levels', levels.round(2))
    print('C05 step %.3f m' % np.median(-np.diff(levels)))

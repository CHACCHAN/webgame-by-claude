"""Compare both rooflines with NM04 and NM05 from docs/realism/nomura.md.

In frontend run bun tools/city/kita-fit.ts --caps=/path/to/caps.json, then
in fit run "$PY" tools/city/kita-roof.py /path/to/caps.json. Coordinates
come from the game. Append 1280 × 720 kita-head or kita-west JPEGs to compare
contrast. Use --plates centres.json before.jpg after.jpg [gl2.jpg] for the
directory. Only readings, no source photos, are needed here.
"""
import json
import runpy
import sys
from pathlib import Path

import numpy as np
from scipy.optimize import least_squares

nomura = runpy.run_path(str(Path(__file__).with_name('nomura-fit.py')))
project = nomura['project']

# x on the beam, top and bottom in the near arc, then the same along
# the opposite arc. Gaps avoid the street furniture and tree canopies.
BEAM = {
    'NM04': ([80, 200, 330, 430, 510, 605, 735], [1426, 1420, 1417, 1416, 1417, 1418, 1421],
             [1463, 1460, 1456, 1456, 1458, 1458, 1462],
             [185, 315, 405, 535, 660, 720], [1528, 1536, 1540, 1542, 1542, 1542],
             [1543, 1550, 1553, 1556, 1555, 1555]),
    'NM05': ([180, 355, 435, 510, 620, 750, 990], [1453, 1453, 1453, 1454, 1455, 1458, 1469],
             [1485, 1484, 1483, 1484, 1486, 1488, 1498],
             [166, 260, 365, 505, 625, 695], [1513, 1518, 1522, 1526, 1527, 1527],
             [1527, 1531, 1535, 1539, 1539, 1539]),
}
# The bright edge in front of the last vertical windows. Keep these
# points out of the camera fit. The ends are behind the leaves.
TOP = {
    'NM04': {'west': [(642, 1529), (650, 1530), (658, 1531)],
             'east': [(694, 1529), (702, 1530), (710, 1530)]},
    'NM05': {'west': [(642, 1513), (650, 1513), (654, 1514)],
             'east': [(686, 1513), (690, 1513), (694, 1513)]},
}


def trace(cam, u, radius, y, far):
    """A column of pixels defines a plane through the eye. At a fixed
    height its trace cuts the circle of the sign ring in two points.
    """
    x, z, eye, a, t, r, f, _ = cam
    ux = (u - 533.5) / f
    factor = np.sin(t) * np.sin(r) + np.cos(t) * ux
    nx = -np.sin(a) * np.cos(r) - np.cos(a) * factor
    nz = np.cos(a) * np.cos(r) - np.sin(a) * factor
    cx, cz = -1.85, 52.7
    h = (cx - x) * nx + (cz - z) * nz + (y - eye) * (np.cos(t) * np.sin(r) - ux * np.sin(t))
    n = np.hypot(nx, nz)
    h /= n
    dist = np.sqrt(np.maximum(0, radius**2 - h**2))
    x0, z0 = cx - nx * h / n, cz - nz * h / n
    if far:
        dist = -dist
    points = np.c_[x0 - nz * dist / n, z0 + nx * dist / n, np.full(len(u), y)]
    return project(points, cam)[:, 1]


def survey(source):
    a, top, bottom, b, high, low = map(np.asarray, BEAM[source])

    def residual(cam):
        return np.r_[nomura['constraints'](cam),
                     trace(cam, a, 27.31, 44.5, False) - top,
                     trace(cam, a, 26.69, 43.72, False) - bottom,
                     trace(cam, b, 26.69, 44.5, True) - high,
                     trace(cam, b, 27.31, 43.72, True) - low]

    if source == 'NM05':
        nomura['CORNERS'][:, 3:] = [[411, 352], [627, 28], [815, 206], [690, 78],
                                   [759, 156], [720, 213], [780, 267]]
        nomura['EDGES'][:] = [384, 634, 847, 705, 735, 805]
    result = least_squares(residual, [-50, 110, 40, -.56, .24, 0, 1650, 320], loss='soft_l1', f_scale=4)
    # The three values between them are priors on eye height, roll and shift.
    print(source, 'tower', nomura['error'](result.fun[:20]), 'beam', nomura['error'](result.fun[23:]))
    return result.x


def height_at(points, x):
    """Highest edge seen in this column of the projected top rectangle."""
    hits = []
    for i, (u, v) in enumerate(points):
        s, t = points[i - 1]
        if min(u, s) <= x <= max(u, s) and u != s:
            hits.append(v + (t - v) * (x - u) / (s - u))
    return min(hits)


def frame_points(path, name, vectors, origin=None, camera='kita'):
    """Project relative directions or world points in one fixed game view."""
    from PIL import Image
    views = Path(__file__).resolve().parents[3] / f'docs/realism/views/{camera}.json'
    eye, aim, options = next(v[1:] for v in json.loads(views.read_text()) if v[0] == name)
    eye = np.asarray(eye, float)
    rays = np.asarray(vectors, float)
    if origin is None:
        rays = rays - eye
    elif np.linalg.norm(eye - origin) > .001:
        raise ValueError('Zoom must have the same eye as C05')
    forward = np.asarray(aim, float) - eye
    forward /= np.linalg.norm(forward)
    right = np.cross(forward, [0, 1, 0])
    right /= np.linalg.norm(right)
    f = 360 / np.tan(np.deg2rad(options['fov']) / 2)
    points = rays @ np.stack([right, np.cross(forward, right)]).T
    points *= (f / (rays @ forward))[:, None]
    with Image.open(path) as frame:
        if frame.size != (1280, 720) or not path.name.endswith('-' + name + '.jpg'):
            raise ValueError(f'Expected a 1280 × 720 {name} frame')
        q = np.asarray(frame.convert('L'), float)
    return q, points + [640, 360]


def contrast(caps, path):
    """Look on opposite sides of the 50 measured edges in a kita-head
    frame. Contrast includes background detail and the light of the scene.
    """
    q, points = frame_points(path, 'kita-head', caps['rays'], caps['eye'])
    values = []
    for x, y in np.rint(points).astype(int):
        left = q[y-1:y+2, x-6:x-3].mean()
        right = q[y-1:y+2, x+4:x+7].mean()
        values.append(abs(left - right))
    print(path, len(values), 'edges, mean %.2f, median %.2f / 255' % (np.mean(values), np.median(values)))


def joint(path):
    """Look along the mid-course joint in the west end from the other pavement.
    The 80 mm band spans elevations 41.71 through 41.79 m.
    """
    ends = [[-1374.138, 41.75, 807.878], [-1373.446, 41.75, 805.410]]
    q, ((x1, y1), (x0, y0)) = frame_points(path, 'kita-west', ends)
    xs = np.arange(round(x0) + 7, round(x1) - 6)
    ys = np.rint(y0 + (xs - x0) * (y1 - y0) / (x1 - x0)).astype(int)
    row = q[ys[:, None] + np.arange(-7, 8), xs[:, None]]
    outside = np.median(row[:, [0, 1, 2, 12, 13, 14]], axis=1)
    shade = outside - row[:, 4:11].min(axis=1)
    delta = np.abs(np.diff(shade))
    print(path, len(xs), 'columns, mean %.2f, adjacent mean %.2f, p95 %.2f / 255' %
          (np.mean(shade), np.mean(delta), np.quantile(delta, .95)))


def plates(file, before, after, *other):
    """Median sRGB luma in the middle 3 × 3 pixels of each enamel plate.
    The plate centres come from kita-garden-fit.ts --centres.
    """
    centres = json.loads(Path(file).read_text())
    if len(centres) != 20:
        raise ValueError('Expected 20 plate centres')
    shot = Path(before).name
    if any(Path(p).name != shot for p in (after, *other)):
        raise ValueError('Expected the same view and lighting')
    name = Path(shot).stem.split('-', 1)[1]

    def values(path):
        q, points = frame_points(Path(path), name, centres, camera='kita-garden')
        if np.any(points < 1) or np.any(points >= [1278, 718]):
            raise ValueError('Every plate must be in frame')
        return np.array([np.median(q[y-1:y+2, x-1:x+2]) for x, y in np.rint(points).astype(int)])

    new = values(after)
    for path in (before, *other):
        delta = np.abs(new - values(path))
        print(shot, Path(path).parent.name, '20 plates, median %.2f, max %.2f / 255' %
              (np.median(delta), np.max(delta)))


def main(file, images):
    caps = json.loads(Path(file).read_text())
    for source in ('NM04', 'NM05'):
        cam = survey(source)
        for name, readings in TOP[source].items():
            cap = np.asarray(caps[name])
            x, z = (cap[:, :2] - cap[:, :2].mean(axis=0)).T
            q = project(cap[np.argsort(np.arctan2(z, x))], cam)
            diff = np.array([height_at(q, u) - v for u, v in readings])
            print(source, name, 'roof', nomura['error'](diff), 'px')
    for path in images:
        if path.endswith('-kita-west.jpg'):
            joint(Path(path))
        else:
            contrast(caps, Path(path))


if __name__ == '__main__':
    if sys.argv[1] == '--plates':
        plates(*sys.argv[2:])
    else:
        main(sys.argv[1], sys.argv[2:])

"""Station-facing HALC façade. Distances in metres, heights above sea level.
In fit from frontend: "$PY" tools/city/halc-fit.py [--las archive.zip]
[--frames private/ha-after-views.log]. See docs/realism/halc.md for sources,
labels and the limits of the camera fit. No image files are needed.
"""
import argparse
import json
from pathlib import Path
import runpy

import numpy as np
from scipy.optimize import least_squares


# u points along the long, flat wall towards the station. v faces the bus loop.
D = np.array([61.08, 11.63])
D /= np.linalg.norm(D)
WALL = np.array([D, [-D[1], D[0]]])
ORIGIN = np.array([-1050.46, 845.38])


def point(u, v, y):
    x, z = np.array([u, v]) @ WALL + ORIGIN
    return np.array([x, y, z])


def project(p, wh, xyz):
    u, v, y, yaw, pitch, roll, f = p
    a, b, c = np.radians([yaw, pitch, roll])
    h, k, d = xyz.T - np.array([[u], [v], [y]])
    depth = h * np.sin(a) - k * np.cos(a)
    right = h * np.cos(a) + k * np.sin(a)
    up = d * np.cos(b) - depth * np.sin(b)
    depth = depth * np.cos(b) + d * np.sin(b)
    return np.column_stack([right * np.cos(c) + up * np.sin(c),
                            right * np.sin(c) - up * np.cos(c)]) * f / depth[:, None] + np.array(wh) / 2


# The corners of the main tower, its overhanging head, the perforated
# wall, the green net and the parapet. HA01 is read at 1280 × 853.
L, R, FRONT, BACK, TOP, SEAT = 4.21, 22.31, .18, -9.06, 87.74, 76.45
NW, SE, END = (-39.33, -22.8), (62.18, 0), (69.01, -6.0)
ROOF, SILL = 69.82, 59.19
NET_L, NET_R = (26.42, -7.36, 79.43), (55.38, -7.36, 79.43)

VIEWS = {
    'front': ((1280, 853), [-27, 61, 40.3, 27, 13, 0, 840], [
        ((L, BACK, TOP), (624, 144)), ((L, FRONT, TOP), (663, 81)),
        ((R, FRONT, TOP), (854, 128)), ((L, BACK, SEAT), (624, 255)),
        ((L, FRONT, SEAT), (664, 203)), ((R, FRONT, SEAT), (860, 242)),
        ((*NW, ROOF), (53, 317)), ((*NW, SILL), (27, 448)),
        ((*SE, ROOF), (1230, 365)), (NET_L, (858, 263)), (NET_R, (1092, 301)),
    ]),
    'bus': ((1600, 1067), [12, 155, 40.4, 0, 6, 0, 2180], [
        ((L, FRONT, TOP), (683, 224)), ((R, FRONT, TOP), (939, 232)),
        ((L, FRONT, SEAT), (682, 387)), ((R, FRONT, SEAT), (938, 392)),
        ((*NW, ROOF), (120, 533)), ((*NW, SILL), (120, 666)),
        ((*SE, ROOF), (1482, 503)), ((*END, ROOF), (1552, 528)),
        (NET_L, (986, 384)), (NET_R, (1355, 392)),
    ]),
    'corner': ((1600, 1201), [91, 64, 58, -45, .5, 0, 1320], [
        ((L, FRONT, TOP), (324, 54)), ((R, FRONT, TOP), (546, 45)),
        ((R, BACK, TOP), (652, 49)), ((L, FRONT, SEAT), (328, 243)),
        ((R, FRONT, SEAT), (548, 247)), ((R, BACK, SEAT), (657, 242)),
        ((*NW, ROOF), (183, 303)), ((*SE, ROOF), (1203, 436)), ((*END, ROOF), (1437, 425)),
        (NET_L, (704, 198)), (NET_R, (1149, 207)),
    ]),
}


def solve(name, spec, debug=False):
    size, start, marks = spec
    xyz, pixels = (np.array(a) for a in zip(*marks))
    sigma = [30, 42, 1.8 if name != 'corner' else 12, 15, 9, .8, start[-1] * .32]

    def error(p):
        return np.r_[(project(p, size, xyz) - pixels).ravel(), (p - start) / sigma * 4]

    p = least_squares(error, start, x_scale='jac', loss='soft_l1', f_scale=6).x
    delta = project(p, size, xyz) - pixels
    print(name, 'uvy yaw pitch roll f', p.round(3))
    print('RMS per axis, worst', round(np.sqrt((delta**2).mean()), 2), round(np.abs(delta).max(), 2))
    u, v, y = p[:3]
    a, b = np.radians(p[3:5])
    target = point(u + 100 * np.sin(a), v - 100 * np.cos(a), y + 100 * np.tan(b))
    fov = np.degrees(2 * np.arctan(size[1] / (2 * p[-1])))
    print('eye, aim, fov', point(u, v, y).round(3), target.round(3), round(fov, 3))
    if debug:
        print(np.column_stack([xyz, pixels, delta]).round(1))
    return p


def windows(path, camera):
    from PIL import Image
    from scipy.ndimage import gaussian_filter1d
    from scipy.signal import find_peaks

    image = np.asarray(Image.open(path).convert("L"))
    assert image.shape == (1067, 1600), 'Use the original HA03'
    outline = np.array([NW, (-19.28, -8.87), (-11.91, -4.33), (-5.65, -1.43), (0., 0.), SE])
    arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(outline, axis=0), axis=1))]
    at = np.arange(0, arc[-1], .025)
    u, v = (np.interp(at, arc, c) for c in outline.T)
    profile = []
    for h in np.linspace(59.75, 67.5, 53):
        x, y = project(camera, (1600, 1067), np.column_stack([u, v, np.full_like(u, h)])).T
        profile.append(image[y.round().astype(int), x.round().astype(int)])
    dark = -gaussian_filter1d(np.mean(profile, axis=0), 4)
    minima = find_peaks(dark, distance=52, prominence=39)[0]
    print('distance along façade', arc.round(2), 'dark strips', len(minima))
    print('s locations', at[minima].round(3))
    # Omit the advertising panels on the flat face.
    for a, b in [(1, 24.4), (24.4, arc[-2]), (arc[-2] + 18, arc[-2] + 49)]:
        keep = at[minima][(at[minima] > a) & (at[minima] < b)]
        fit = np.polyfit(np.arange(len(keep)), keep, 1)
        delta = keep - np.polyval(fit, np.arange(len(keep)))
        print('s', round(a, 2), round(b, 2), 'n', len(keep), 'pitch, phase', fit.round(3),
              'RMS (m)', round(np.sqrt(np.mean(delta**2)), 3))


def scan(path):
    reader = runpy.run_path(str(Path(__file__).with_name("tokyo_cloud.py")))["read"]
    x, z, y = reader(path, [-1095, -963, 777, 867, 28, 112]).T[:3]
    u, v = ((np.column_stack([x, z]) - ORIGIN) @ WALL.T).T
    flat = (u >= 0) & (u <= 62) & (v >= -1.8) & (v < 2.8)
    for a, b in [(44, 46), (46, 49), (49, 52), (58, 60), (69.6, 70.4), (70.4, 73)]:
        keep = flat & (y >= a) & (y < b)
        peaks, counts = np.unique(y[keep].round(1), return_counts=True)
        h = peaks[counts.argmax()]
        where = keep & (np.abs(y - h) < .11)
        print('wall', a, b, 'count', keep.sum(), 'peak, n', h, counts.max(),
              'v p10/50/90', np.percentile(v[where], [10, 50, 90]).round(3))
    for a, b in [(1, 4), (26, 60)]:
        keep = (u > a) & (u < b) & (v > -5) & (v < -2) & (y > 68) & (y < 70)
        print('roof', a, b, keep.sum(), np.percentile(y[keep], [10, 50, 90]).round(3))
    cap = (u >= 3) & (u < 24) & (v > -11) & (v < 1.6) & (y > 86) & (y < 88.1)
    print('head', cap.sum(), 'p02.5/50/97.5 u, v, y')
    print(np.percentile([u[cap], v[cap], y[cap]], [2.5, 50, 97.5], axis=1).round(3))
    for a in range(-31, -7, 3):
        net = (u > 26.3) & (u < 55.5) & (v >= a) & (v < a + 3) & (y > 73)
        print('net at v', a, 'to', a + 3, net.sum(), np.percentile(y[net], [10, 50, 95]).round(3))


def actual(frames, name, spec):
    # Extend each reference horizontally to fit the complete height.
    (w, h), _, marks = spec
    record = frames["dawn hal-" + name]
    matrix = np.array(record["view"]).reshape(4, 4).T
    points = np.array([point(*coords) for coords, _ in marks])
    local = (points - matrix[:3, 3]) @ matrix[:3, :3]
    fw, fh = record["size"]
    f = fh * .5 / np.tan(np.radians(record["fov"]) * .5)
    xy = local[:, :2] * [-f, f] / local[:, 2:]
    target = (np.array([pixel for _, pixel in marks]) - np.array([w, h]) * .5) * fh / h
    delta = xy - target
    print(name, fw, fh, 'RMS per axis and worst (px)', np.round(
        [np.sqrt(np.mean(delta**2)), np.abs(delta).max()], 2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--las", type=Path)
    parser.add_argument("--ha03", type=Path)
    parser.add_argument("--frames", type=Path)
    parser.add_argument("--details", action="store_true")
    args = parser.parse_args()
    if args.las:
        scan(args.las)
    cameras = {k: solve(k, desc, args.details) for k, desc in VIEWS.items()}
    if args.ha03:
        windows(args.ha03, cameras["bus"])
    if args.frames:
        frames = {}
        for line in args.frames.read_text().splitlines():
            if line.startswith("dawn hal-"):
                key, raw = line.split(" {", 1)
                frames[key] = json.loads("{" + raw)
        for name, desc in VIEWS.items():
            actual(frames, name, desc)

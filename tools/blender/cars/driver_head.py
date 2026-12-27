"""An original face for the road cars, measured in mm in the driver's frame.
Approximate adult dimensions from the project's AIST head and face reference:
232 high, 161 across the ears, 147 across the cheeks, 114 at the jaw, eye
spacing 64, nose breadth 37, mouth 50. The intervening sections, profile,
expression, cut and small asymmetries are estimates. No portrait data.
"""
import math

import numpy as np


# y, half width, face before features, widest section's z, nape.
# Closer rows at the chin, nostrils and eye socket. Do not cut holes for
# the features: the nose, cheeks and the bridge are in the same surface.
SECTIONS = np.array([
    (-112,  8, 58,  52,  44), (-108, 24, 69,  43,  22), (-100, 37, 76,  30,   0),
    (-89, 48, 77,  19, -20), (-78, 54, 76,   9, -42), (-69, 57, 78,   4, -54),
    (-62, 60, 79,   1, -60), (-54, 62, 80,  -2, -69), (-47, 65, 79,  -4, -76),
    (-41, 67, 78,  -6, -80), (-38, 68, 78,  -7, -82), (-34, 69, 78,  -8, -84),
    (-30, 70, 78,  -9, -87), (-24, 72, 78, -10, -91), (-16, 73, 79, -11, -94),
    ( -9, 73, 79, -12, -96), ( -3, 72, 79, -13, -98), (  2, 72, 79, -13, -99),
    (  7, 72, 79, -13,-100), ( 13, 72, 80, -13,-101), ( 20, 73, 81, -13,-102),
    ( 29, 74, 81, -13,-103), ( 42, 75, 80, -13,-102), ( 56, 74, 77, -14, -99),
    ( 70, 70, 72, -14, -93), ( 86, 62, 62, -14, -81), (100, 49, 48, -14, -65),
    (110, 34, 32, -14, -50), (117, 17, 10, -14, -33), (120,  1,-12, -14, -16)
], float)


def feature(x, y):
    """Relief in the forward direction. A relaxed, closed mouth and level gaze."""
    u = abs(x)
    def bump(cx, cy, w, h):
        return np.exp(-((u - cx) / w)**2 - ((y - cy) / h)**2)

    hollow = -7.0 * bump(31, 5, 20, 10) - 1.9 * bump(31, -8, 16, 5)
    cheek = 4.4 * bump(42, -18, 22, 18) - 1.6 * bump(48, -46, 13, 15)
    root = 4.6 * bump(25, 18, 22, 8) + 4.1 * bump(0, 10, 13, 19)
    bridge = 11.5 * bump(0, -16, 9, 24) + 13.4 * bump(0, -30, 10.5, 9)
    wing = 9.6 * bump(12, -33, 6.4, 6.8) - 2.1 * bump(19, -34, 3, 7)
    lips = 2.4 * bump(0, -56, 22, 12) - 1.3 * bump(0, -46, 3, 7)
    crease = -1.4 * bump(20 - (y + 35) * .37, -48, 4.5, 16)
    return hollow + cheek + root + bridge + wing + lips + crease


def surface(a, y):
    width, front, mid, rear = (np.interp(y, SECTIONS[:, 0], col) for col in SECTIONS.T[1:])
    x = width * np.sin(a)
    t = np.cos(a)
    # A fuller frontal plane over the cheekbones, a round occiput.
    flat = .36 * np.exp(-((y + 4) / 69)**2)
    z = np.where(t >= 0, mid + (front - mid) * t * (1 + flat * (1 - t*t)) + feature(x, y) * t,
                 mid + (mid - rear) * t)
    return np.stack(np.broadcast_arrays(x, y, z), -1)


def grid(points, wrap=False, reverse=False):
    rows, cols, _ = points.shape
    n = np.arange(rows * cols).reshape(rows, cols)
    if wrap:
        n = np.column_stack((n, n[:, :1]))
    a, b, d, e = n[:-1, :-1], n[:-1, 1:], n[1:, :-1], n[1:, 1:]
    faces = np.stack((a, b, e, a, e, d), -1).reshape(-1, 3)
    return points.reshape(-1, 3), faces[:, ::-1] if reverse else faces


def add(soup, centre, axes, mat, name, points, faces, scale=.001):
    points = centre + points @ axes * scale
    a, b, c = points[faces].transpose(1, 0, 2)
    normals = np.zeros_like(points)
    f = np.cross(b - a, c - a)
    # Equal face weights keep narrow creases visible beside long triangles.
    unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-14)
    for j in range(3):
        np.add.at(normals, faces[:, j], unit(f))
    soup.add(mat, (points, unit(normals), faces), node='driver', group=name)


def meet(points, triangles):
    """Barycentric z on the actual face, so no feature floats across a crease."""
    front = points[triangles]
    front = front[(front[:, :, 2].min(1) > 12) & (np.ptp(front[:, :, 1], axis=1) > 0)]
    a, b, c = front.transpose(1, 0, 2)
    e, f = b - a, c - a
    det = e[:, 0] * f[:, 1] - e[:, 1] * f[:, 0]

    def at(x, y):
        u, v = x - a[:, 0], y - a[:, 1]
        p = (u * f[:, 1] - v * f[:, 0]) / det
        q = (v * e[:, 0] - u * e[:, 1]) / det
        i = np.argmax(np.minimum(np.minimum(p, q), 1 - p - q))
        assert min(p[i], q[i], 1 - p[i] - q[i]) > -.001
        return a[i, 2] + p[i] * e[i, 2] + q[i] * f[i, 2]
    return at


def head(soup, centre, axes):
    def put(mat, name, rows, wrap=False, reverse=False):
        add(soup, centre, axes, mat, name, *grid(np.asarray(rows), wrap, reverse))

    half = np.arcsin(np.array([0, 5, 9, 13, 18, 24, 31, 38, 45, 52, 59, 65, 69, 72]) / 72)
    angles = np.r_[-half[:0:-1], half, np.linspace(np.pi/2, 1.5*np.pi, 8)[1:-1]]
    skull = surface(angles[None, :], SECTIONS[:, :1])
    p, t = grid(skull, wrap=True)
    # Cap each pole. Hide the seam inside the hair and under the chin.
    cap = np.array([(0, i, i + 1) for i in range(1, len(angles) - 1)])
    t = np.vstack([t, cap[:, ::-1], cap + len(p) - len(angles)])
    add(soup, centre, axes, 'd_skin', 'head', p, t)
    at = meet(p, t)

    def stroke(mat, name, line):
        rows = [[(x, y, at(x, y) + h) for x, y, h in row] for row in line]
        put(mat, name, rows, reverse=rows[0][0][0] > rows[0][-1][0])

    for s in (-1, 1):
        # Ear root, helix, inner rim and concha. Front edge turns towards the cheek.
        a = np.arange(12) * (math.pi / 6)
        ear = []
        for k, rise in ((1, -7), (.97, 3), (.83, 6), (.64, 3), (.39, -1), (.05, -3)):
            y = k * (29*np.sin(a) + 2*np.cos(a)) - 7
            z = k * (15*np.cos(a) - 4*np.sin(a)) - 11
            ear.append(np.stack([s*(74 + rise + .14*(z + 11) + .035*y), y, z], 1))
        put('d_skin', 'head', ear, True, reverse=s > 0)

        def eyelid(u, fraction, rise):
            arch = max(.025, 1 - u*u)**.76
            return (s*(32 + 14.5*u), 4.5 + u*1.15 + .35*s + arch*fraction, rise)

        u = np.linspace(-1, 1, 11)
        stroke('d_shirt', 'eyes', [[eyelid(q, y, d) for q in u] for y, d in
                                   ((-3, .65), (0, 1.5), (3.3, .65))])
        stroke('d_eye', 'eyes', [[eyelid(q, y, d) for q in u] for y, d in
                                ((2, 1.75), (3.7, 1.45))])
        stroke('d_skin', 'head', [[eyelid(q, y, d) for q in u] for y, d in
                                 ((3.75, 1.55), (5.3, 1.7), (7.5, -.35))])
        stroke('d_eye', 'eyes', [[eyelid(q*w, y, 2.05) for q in np.linspace(-1, 1, 5)]
                                for y, w in ((-3.1, .18), (-1.9, .31), (.4, .34), (3, .28))])

        def brow(u, edge):
            h = 18 + 3 * math.sin(math.pi * u) - 1.4*u + .65*s
            return s * (14 + 38*u), h + edge * (1.4 + 1.1 * math.sin(math.pi*u) - 1.28*u), 1.08
        stroke('d_hair', 'brows', [[brow(u, edge) for u in np.linspace(0, 1, 10)] for edge in (-1, 1)])
        stroke('d_eye', 'mouth', [[(s*(10 + 3.2*u), -36.5 + u + d*(1.25 - u*u), .85)
                                  for u in np.linspace(-1, 1, 6)] for d in (-1, 1)])

    def lip(u, row):
        t = 1 - .966*u*u
        y = -57 + .4*u*u + .5*u + .45*math.sin(2*math.pi*u)
        height = (-5.3, -2.1, -.35, .35, 2.3, 4.6 - 1.4*math.exp(-60*u*u))[row]
        return 25*u, y + t*height, .45 + t*(0, 2.5, .84, .84, 2.25, 0)[row]
    mouth = [[lip(u, r) for u in np.linspace(-1, 1, 15)] for r in range(6)]
    stroke('d_lip', 'mouth', mouth[:3])
    stroke('d_lip', 'mouth', mouth[3:])
    stroke('d_eye', 'mouth', mouth[2:4])

    # Taper to the temples and nape. The part is off centre, so the front
    # locks spend longer sweeping across one side than the other.
    def crop(a, t):
        phase = a + .64 * t
        edge = np.interp(abs(a), [0, .5, .96, 1.20, 1.32, 1.62, 1.89, 2.20, math.pi],
                         [66, 62, 43, -6, 13, 24, 14, -41, -59])
        edge += (2.2*np.sin(a*19) + 3*np.sin(a*11) + 5*np.sin(a*4 + .6)) * np.clip(1.6 - abs(a), 0, 1)
        lat = np.arcsin((edge - 13)/108)
        y = 13 + 106 * np.sin(lat + (math.pi/2 - lat)*t)
        points = surface(phase, y)
        root = np.array([0, 15, -13])
        normal = points - root
        normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
        part = np.exp(-((a - .45)/.11)**2)
        height = (4.5 + 6.5*t + (2.8*np.sin(a*17 + t*2) + 2.4*np.sin(a*8) - 7*part) * (1-t*t))
        height = np.where(t == 0, -2., height)
        return points + normal * height[..., None]
    a = np.linspace(-math.pi, math.pi, 42, endpoint=False)
    hair = [crop(a, t) for t in (0., .025, .07, .14, .26, .43, .62, .81, .98)]
    p, t = grid(np.asarray(hair), wrap=True)
    cap = np.array([(0, i, i + 1) for i in range(1, len(a) - 1)])
    add(soup, centre, axes, 'd_hair', 'hair', p, np.vstack((t, cap + len(p) - len(a))))
    # Short, pointed locks break the hairline. Their roots lie within the cap.
    for i, angle in enumerate(np.linspace(-1., .98, 16)):
        bend = -.115 if angle > .45 else .07
        tip = crop(np.array([angle]), 0.)[0] + np.array([0, -6 - 4*math.sin(i*4), 2.6])
        lock = []
        for t, w, up in ((0., .014, .0), (.055, .068, 1.8), (.21, .085, 2.3), (.41, .05, -3.5)):
            q = angle + t * bend * 3 + w*np.arange(-1, 2)
            pts = crop(q, t)
            if not t:
                pts = tip + np.arange(-1, 2)[:, None] * np.array([.5, 0., 0.])
            else:
                pts[1] += up*np.array([math.sin(angle), .6, math.cos(angle)])
            lock.append(pts)
        put('d_hair', 'hair', lock)

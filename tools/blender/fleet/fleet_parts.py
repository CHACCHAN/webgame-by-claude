"""
What a town vehicle has besides its skin: wheels, lamps with an inside, grilles, plates, mirrors, wipers, handles, a cabin with those
who sit in it. Every function takes the vehicle (`fleet_kit.Vehicle`) and measures; half-shapes are made on the left and mirrored.
"""
import json
import math
import os

import numpy as np

import fleet_kit as F
import fleet_looks as FL
import panelkit as pk
import surfkit as sk
from fleet_kit import BLIND, fine, poly
from fleet_looks import PICKS

ATLAS = {}


def load_atlas(folder):
    ATLAS.update(json.load(open(os.path.join(folder, 'atlas.json'))))


def on(cell, a, b, first=1):
    """places in a cell of the atlas: a, b 0 … 1 from its lower left corner; a strip's first picture only"""
    u0, v0, u1, v1, step = ATLAS[cell]
    if step and first:
        u1 = u0 + step
    m = 0.0004
    return np.stack([u0 + m + np.asarray(a, float) * (u1 - u0 - 2 * m), v1 - m - np.asarray(b, float) * (v1 - v0 - 2 * m)], -1)


CROWD = [False]                                                              # those who ride in a bus and its seats: behind glass, and twenty of them


def n_(a, b):
    """so many steps near by, so many from a dozen metres on"""
    return b if not fine() else round((a + 2 * b) / 3) if CROWD[0] else a


def box(v, mat, c, size, r=0.004, turn=None, **k):
    v.add(mat, pk.bevel_box(c, size, r, n_(2, 1) if r > 0.012 else 1, turn), **k)


def quad(c, right, up, w, h):
    """a flat picture: its middle, the directions of its right and its top as one looks at it"""
    c, right, up = np.asarray(c, float), pk.unit(right), pk.unit(up)
    P = np.array([c + right * w / 2 * a + up * h / 2 * b for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    n = np.cross(right, up)
    return (P, np.broadcast_to(n, P.shape).copy(), np.array([(0, 1, 2), (0, 2, 3)])), np.array([(0, 0), (1, 0), (1, 1), (0, 1)], float)


def picture(v, mat, cell, c, right, up, w, h, pick=0, **k):
    part, uv = quad(c, right, up, w, h)
    v.add(mat, part, uv=on(cell, uv[:, 0], uv[:, 1]), pick=pick, **k)


# ---------------------------------------------------------------------------------------------------- lamps, grilles

def mean_normal(p, edge):
    for ring in p.rings:
        k = [e is edge for e in ring['E']]
        if any(k):
            return pk.unit(ring['N'][k].mean(0)), ring['P'][k]
    raise ValueError('no such edge')


def bowl(v, c, axis, r, deep=0.6, mat='mirror', bulb='bulb', sx=1.0, both=True):
    """a round reflector with its bulb"""
    axis = pk.unit(np.asarray(axis, float))
    m = n_(6, 3)
    q = np.linspace(0, 1, m + 1)
    pr = [(0.10 * r + (r - 0.10 * r) * math.sin(a * math.pi / 2), -r * deep * math.cos(a * math.pi / 2) ** 1.3) for a in q]
    part = pk.lathe([(a, b) for a, b in pr][::-1], c, axis, n_(28, 12), sx=sx)
    v.add(mat, part, both=both)
    if bulb:
        v.add(bulb, ball(np.asarray(c, float) - axis * r * deep * 0.72, r * 0.26, n_(10, 6)), both=both)


def ball(c, r, n=12, squash=(1, 1, 1)):
    a = np.linspace(0, math.pi, n // 2 + 1)
    b = np.arange(n) * 2 * math.pi / n
    A, B = np.meshgrid(a, b, indexing='ij')
    N = np.stack([np.sin(A) * np.cos(B), np.cos(A), np.sin(A) * np.sin(B)], -1)
    T = pk.grid_tris(len(a), n, False, True)[:, ::-1]
    s = np.asarray(squash, float)
    P = N * r * s
    fn = np.cross(P.reshape(-1, 3)[T[:, 1]] - P.reshape(-1, 3)[T[:, 0]], P.reshape(-1, 3)[T[:, 2]] - P.reshape(-1, 3)[T[:, 0]])
    if (fn * N.reshape(-1, 3)[T].sum(1)).sum() < 0:
        T = T[:, ::-1]
    return P.reshape(-1, 3) + np.asarray(c, float), pk.unit((N / s).reshape(-1, 3)), T


def eye(v, c, axis, r, both=True):
    """a projector: a glass eye in a dark throat with a bright ring"""
    axis = pk.unit(np.asarray(axis, float))
    c = np.asarray(c, float)
    v.add('chrome', pk.lathe([(r * 1.32, 0.004), (r * 1.18, 0.010), (r * 1.06, 0.0), (r * 1.02, -0.02)], c, axis, n_(28, 12)), both=both)
    a = np.linspace(0, math.pi / 2, n_(7, 4))
    v.add('lens', pk.lathe([(r * math.cos(q), r * 0.55 * math.sin(q) - 0.008) for q in a], c, axis, n_(28, 12), deg=80), both=both)


def cover(v, chart, outline, mat='glass_lamp', sunk=0.0015, uv=None, both=True):
    """a lamp's glass, flush with the skin"""
    return v.panel('cover', chart, [(outline, BLIND)], mat=mat, sunk=sunk, both=both)


CAP_F = lambda v: sk.Globe((0.0, 0.62, v.joints[0] - 0.25), 1, 0.8)
CAP_R = lambda v: sk.Globe((0.0, 0.90, v.joints[1] + 0.45), -1, 0.8)


def wider(v, P, by=1.06):
    """an outline a little larger, on the skin: what closes an opening from behind reaches past its walls"""
    c = P.mean(0)
    return pk.snap(v.s.body, c + (P - c) * by)


def behind_skin(v, c, axis, r, by=0.005):
    """the place `c` of a ring of radius `r` about `axis`, drawn back until the whole ring lies behind the skin (where that leans back into the bonnet
    or runs round the corner, a sickle of a reflector stood on the paint)"""
    a = pk.unit(np.asarray(axis, float))
    u = pk.unit(np.cross(a, (0, 1, 0)))
    q = np.linspace(0, 2 * math.pi, 16, endpoint=False)[:, None]
    ring, c = r * (np.cos(q) * u + np.sin(q) * np.cross(u, a)), np.array(c, float)
    for _ in range(60):
        if (v.s.body(c + ring) < -by).all():
            break
        c[2] -= 0.003
    return c


def head_lamp(v, p, edge, outline, kind='bowl', deep=0.075, inside='lamp_dark'):
    """a head lamp in its opening. kinds: 'bowl' one large reflector and the indicator beside it; 'eyes' two projectors under a bright line"""
    cover(v, CAP_F(v), outline)
    P = np.asarray(outline)
    x0, x1, y0, y1 = P[:, 0].min(), P[:, 0].max(), P[:, 1].min(), P[:, 1].max()
    zat = lambda x, y: float(P[np.argmin((P[:, 0] - x) ** 2 * 1.0 + (P[:, 1] - y) ** 2 * 0.2), 2])
    h = y1 - y0
    # What looks straight ahead stands as far back as the skin at its outer edge. The bottom is the skin once more, pushed in the way the opening
    # looks until it lies behind all of them: a flat one stood before the reflectors, one drawn in along the skin's normals shrank round the corner.
    begin = len(v.soup.items)
    def bottom():
        out = v.s.body.normal(P).mean(0) * [1, 0, 1]
        out = pk.unit(out)
        Q = np.concatenate([it['P'][it['T']].reshape(-1, 3) for it in v.soup.items[begin:] if it['P'][it['T']][:, :, 0].mean() > 0])
        d = deep
        while d < 0.30 and (v.s.body(Q + out * (d - 0.008)) <= 0).any():
            d += 0.005
        v.recess(p, edge, d, inside, to=-out, shrink=1.0)
        at = len(v.soup.items)
        v.panel('inside', CAP_F(v), [(wider(v, P), BLIND)], mat=inside)
        for it in v.soup.items[at:]:
            it['P'] = it['P'] - out * [np.sign(it['P'][it['T']][:, :, 0].mean()), 1, 1] * d
    if kind == 'bowl':
        # as many reflectors as there is room for beside the indicator at the outer end
        y, r = y0 + h * 0.52, min(h * 0.43, (x1 - x0) * 0.30)
        x = x0 + r * 1.18
        for k in range(2):
            z = min(zat(x + r, y), zat(x - r, y)) - 0.014
            if k and (x + r * 1.2 > x1 - 0.055 or z < zat(x - 2.3 * r, y) - 0.09):
                x -= 2.3 * r
                break
            z = behind_skin(v, (x, y, z + 0.004), (0, 0, 1), r * 1.15)[2] - 0.004
            bowl(v, (x, y, z), (0, 0, 1), r)
            v.add('chrome', pk.lathe([(r * 1.13, -0.008), (r * 1.10, 0.004), (r * 1.02, 0.004), (r, -0.004)], (x, y, z), (0, 0, 1), n_(28, 12)), both=True)
            x += 2.3 * r if k == 0 else 0
        x2 = min(x1 - 0.045, x + r + h * 0.34)
        bowl(v, behind_skin(v, (x2, y + h * 0.05, zat(x2, y) - 0.045), (0.45, 0, 1), h * 0.24), (0.45, 0, 1), h * 0.24, mat='amber', bulb=None)
        bottom()
    elif kind == 'eyes':
        # (a lamp that climbs round the corner has its eyes one higher than the other: each in the middle of the height there is where it stands)
        def tall(x, half):
            near = P[np.abs(P[:, 0] - x) < half, 1]
            mid = (near.min() + near.max()) / 2
            return near[near > mid].min(), near[near < mid].max()
        eyes = []
        for k in range(2):
            x, r = x0 + h * (0.55 + 0.98 * k), h * 0.27
            if x + r * 1.4 > x1:
                continue
            top_, low_ = tall(x, r)
            r = min(r, (top_ - low_) * 0.34)
            y = (top_ + low_) / 2
            # (behind the skin all round the ring, above it too, where the skin leans back into the bonnet)
            z = min([zat(x - r * 1.35, y), zat(x + r * 1.35, y)] + [float(v.s.at_front(x + a * r * 1.35, min(y + b * r * 1.35, top_ - 0.004))[2]) for a, b in ((0, 1), (0.7, 0.7), (-0.7, 0.7))]) - 0.016
            eye(v, (x, y, z), (0, 0, 1), r)
            eyes.append((x, r))
        bottom()
        # the line of light along its upper edge
        top = P[P[:, 1] > y0 + h * 0.35]
        top = top[np.argsort(top[:, 0])]
        q = [[x, top[np.abs(top[:, 0] - x) < 0.02, 1].max() - 0.030] for x in np.linspace(x0 + 0.03, x1 - 0.075, 12) if (np.abs(top[:, 0] - x) < 0.02).any()]
        # (behind the skin as it is there, wherever the lamp's edge is)
        q = np.array([[x, y, float(v.s.at_front(x, y)[2])] for x, y in q])
        q[:, 2] = np.minimum(q[:, 2], np.interp(q[:, 0], q[[0, -1], 0], q[[0, -1], 2]) + 0.03) - 0.024
        q[:, 2] = np.minimum(q[:, 2], [float(v.s.at_front(x, y + 0.012)[2]) - 0.011 for x, y, _ in q])
        v.add('drl', pk.sweep(q, (0, 1, 0), pk.circle(0.0075, 6), deg=60), both=True)
        x2 = x1 - 0.05
        if len(eyes) > 1 and eyes[-1][0] + eyes[-1][1] * 1.4 > x2 - 0.03:
            # (no room beyond the second eye: between the two)
            x2 = (eyes[0][0] + eyes[0][1] + eyes[1][0] - eyes[1][1]) / 2
        top_, low_ = tall(x2, 0.03)
        y = low_ + (top_ - low_) * 0.36
        box(v, 'amber', behind_skin(v, (x2, y, zat(x2, low_ + (top_ - low_) * 0.4) - 0.045), (0, 0, 1), 0.032), (0.05, min(0.022, (top_ - low_) * 0.3), 0.02), both=True)


def fog(v, p, edge, outline, r=0.036):
    P = np.asarray(outline)
    v.recess(p, edge, 0.045, 'trim', 'trim', to=(0, 0, -1), shrink=0.95)
    c = P.mean(0) - [0, 0, 0.022]
    bowl(v, c, (0.05, 0, 1), r, bulb=None, mat='clear')


def grille(v, p, edge, outline, bars=4, mat='piano', badge=True, back='comb', chrome=False):
    """an opening across the middle: a mesh at its bottom, bars before it, a badge of nobody"""
    P = np.asarray(outline)
    end, n = v.recess(p, edge, 0.05, 'trim', to=(0, 0, -1), shrink=0.97)
    mesh_floor(v, end, back)
    y0, y1 = P[:, 1].min(), P[:, 1].max()
    zat = lambda x: float(v.s.at_front(x, (y0 + y1) / 2)[2])
    for k in range(bars):
        y = y0 + (y1 - y0) * (k + 0.5) / bars
        near = P[np.abs(P[:, 1] - y) < 0.012]
        x1 = near[:, 0].max() - 0.004
        x = np.linspace(-x1, x1, n_(15, 7))
        path = np.array([[a, y, zat(abs(a)) - 0.016] for a in x])
        h = min(0.011, (y1 - y0) / bars * 0.30)
        v.add('chrome' if chrome and k == bars - 1 else mat, pk.sweep(path, (0, 1, 0), [(-0.010, -h), (0.007, -h * 0.7), (0.010, 0), (0.007, h * 0.7), (-0.010, h)], deg=50))
    if badge:
        y = (y0 + y1) / 2
        z = zat(0.0) + 0.001
        r = min(0.045, (y1 - y0) * 0.42)
        v.add('chrome', pk.lathe([(r, -0.008), (r * 1.0, 0.004), (r * 0.86, 0.007), (r * 0.80, 0.003), (r * 0.78, -0.004)], (0, y, z), (0, 0, 1), n_(28, 12), sx=1.25))
        v.add('satin', pk.bevel_box((0, y, z), (r * 0.42, r * 1.62, 0.008), 0.003, 1, pk.rot((0, 0, 1), 20)))


def mesh_floor(v, end, cell='comb', size=(0.30, 0.15), way=1):
    """a mesh from the atlas over the bottom of an opening: in whole tiles, as the texture does not repeat"""
    Q = np.asarray(end)
    z = Q[:, 2].mean()
    x1, y0, y1 = Q[:, 0].max(), Q[:, 1].min(), Q[:, 1].max()
    w, h = size
    outline2 = np.vstack([[0, Q[0, 1]], Q[:, :2], [0, Q[-1, 1]]]) if Q[:, 0].min() < 0.01 else Q[:, :2]
    for i in range(int(math.ceil(x1 / w))):
        for j in range(int(math.ceil((y1 - y0) / h))):
            a = np.array([[i * w, y0 + j * h], [(i + 1) * w, y0 + j * h], [(i + 1) * w, y0 + (j + 1) * h], [i * w, y0 + (j + 1) * h]])
            c = clip(outline2, a[0], a[2])
            if len(c) < 3:
                continue
            P = np.column_stack([c, np.interp(c[:, 0], np.sort(Q[:, 0]), Q[np.argsort(Q[:, 0]), 2])])
            part = pk.polygon(P, (0, 0, way))
            uv = on(cell, (part[0][:, 0] - a[0, 0]) / w, (part[0][:, 1] - a[0, 1]) / h)
            v.add('mesh', part, uv=uv, both=True)


def clip(P, lo, hi):
    """a flat polygon cut to a box"""
    P = [tuple(q) for q in P]
    for k in (0, 1):
        for s, lim in ((1, lo[k]), (-1, -hi[k])):
            out = []
            for i in range(len(P)):
                a, b = P[i - 1], P[i]
                fa, fb = s * a[k] - lim, s * b[k] - lim
                if (fa >= 0) != (fb >= 0):
                    t = fa / (fa - fb)
                    out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
                if fb >= 0:
                    out.append(b)
            P = out
            if not P:
                return np.zeros((0, 2))
    q = np.array(P)
    keep = np.linalg.norm(q - np.roll(q, 1, 0), axis=1) > 1e-6
    return q[keep]


def mouth(v, p, edge, outline, back='slats', to=-1):
    """to: 1 for one in the tail"""
    end, n = v.recess(p, edge, 0.07, 'trim', to=(0, 0, to), shrink=0.95)
    mesh_floor(v, end, back, (0.16, 0.16), -to)


def tail_lamp(v, p, edge, outline, parts=(('red_on', 0.0, 0.50, 'prisms'), ('amber', 0.52, 0.75, 'ribs'), ('clear', 0.77, 1.0, 'ribs')), deep=0.030, chart=None):
    """
    A lamp behind: its opening, and in it, one over the other (shares of its height from the top), the glasses with their prisms before
    a reflector; a clear cover over all of it.
    """
    P = np.asarray(outline)
    y0, y1 = P[:, 1].min(), P[:, 1].max()
    chart = chart or CAP_R(v)
    v.recess(p, edge, deep, 'lamp_dark', to=(0.25, 0, 1), shrink=0.98)
    # (its bottom goes round the corner as the skin does: a flat one stood before the glasses in the middle)
    v.panel('behind', chart, [(wider(v, P), BLIND)], mat='lamp_dark', sunk=deep)
    Q = chart.uv(P)
    for mat, a, b, cell in parts:
        lo, hi = y1 - (y1 - y0) * b, y1 - (y1 - y0) * a
        # the outline's part between two heights
        ring = band(P, lo + 0.002, hi - 0.002)
        if len(ring) < 4:
            continue
        ring = shrink_in(level(v, ring), 0.006)
        q = v.panel('glass', chart, [(ring, F.raw(0.003, 0.010))], mat=None, sunk=0.010)
        c, x0, x1 = q.P.mean(0), q.P[:, 0].min(), q.P[:, 0].max()
        # across: along the skin round the corner
        t = np.hypot(q.P[:, 0] - x0, q.P[:, 2] - q.P[np.argmin(q.P[:, 0]), 2])
        uv = on(cell, t / max(t.max(), 1e-3), (q.P[:, 1] - lo) / (hi - lo))
        v.add(mat, (q.P, q.N, q.T), uv=uv, both=True)
    cover(v, chart, outline, mat='glass_lamp')


def patch(v, mat, cell, x, y, w, h, out=0.002, view='r', mirror=True):
    """what is stuck flush on the front or the tail, round its curve: a reflector, a row of diodes; x: the middle of its left one"""
    m = max(3, int(w / n_(0.03, 0.10)) + 1)
    A, B = np.meshgrid(np.linspace(0, 1, m), np.linspace(0, 1, 3), indexing='ij')
    see = v.s.at_tail if view == 'r' else v.s.at_front
    P = see(x + (A.ravel() - 0.5) * w, y + (B.ravel() - 0.5) * h)
    n = v.s.body.normal(P)
    v.add(mat, laid(P + n * out, n, pk.grid_tris(m, 3)), uv=on(cell, A.ravel(), B.ravel()), both=mirror)


def behind(v, reflex=None, stop=None, pipe=None):
    """what every tail has: a red reflector low at each corner (x, y), the third brake light in the middle (y, width), the exhaust's end (x, y)"""
    if reflex:
        patch(v, 'reflex', 'reflex', reflex[0], reflex[1], 0.115, 0.028)
    if stop:
        patch(v, 'trim', 'white', 0.0, stop[0], stop[1] + 0.02, 0.030, mirror=False)
        patch(v, 'red_stop', 'ribs', 0.0, stop[0], stop[1], 0.018, out=0.0045, mirror=False)
    if pipe:
        z = float(np.nanmin(v.s.at_tail(np.full(6, abs(pipe[0])), v.hem + np.linspace(0.04, 0.20, 6))[:, 2]))
        c = np.array([pipe[0], pipe[1], z + 0.05])
        v.add('satin', pk.lathe([(0.020, -0.012), (0.024, -0.010), (0.024, 0.16)][::-1], c, (0, 0, 1), n_(14, 6)))
        v.add('hole', pk.lathe([(0.020, -0.011), (0.0, 0.02)], c, (0, 0, 1), n_(14, 6)))


def tail_dress(v, bar=None, badge=None, name=None, valance=None, eco=None, sensors=None, fin=None):
    """what makes a tail gate that of a car somebody sells: the ledge over the plate (y, half its width, height, material) with the dark gap for a
    hand under it, the badge (y), the name (x of its middle, y, cell), the black insert at the bumper's foot (y0, y1, half widths below and above),
    a round sticker in the window (x, y), the bumper's distance sensors (y, x …), the aerial on the roof (z)"""
    s = v.s
    if bar:
        y, half, h, mat = bar
        t = np.linspace(-1, 1, n_(21, 7))
        P = s.at_tail(t * half, np.full(len(t), y))
        N = s.body.normal(P)
        P = P - N * (0.016 * np.abs(t) ** 14)[:, None]
        prof = np.array([(-0.003, -h / 2), (0.011, -h / 2 + 0.003), (0.017, -h * 0.12), (0.012, h / 2 - 0.004), (-0.003, h / 2)])
        V = (P[:, None] + N[:, None] * prof[None, :, :1] + np.array([0, 1.0, 0]) * prof[None, :, 1:]).reshape(-1, 3)
        v.add(mat, facing(pk.facet(V, pk.grid_tris(len(t), len(prof)), 40), (0, 0, -1)))
        patch(v, 'hole', 'white', 0.0, y - h / 2 - 0.007, half * 1.5, 0.015, out=0.0015, mirror=False)
        if badge is None:
            badge = y
            lift = 0.017
        else:
            lift = 0.001
    if badge:
        lift = lift if bar else 0.001
        c = s.at_tail(0.0, badge)
        c = c.reshape(-1, 3)[0]
        n = s.body.normal(c[None])[0]
        c = c + n * lift
        r = 0.030
        v.add('chrome', pk.lathe([(r, -0.006), (r, 0.003), (r * 0.86, 0.006), (r * 0.80, 0.003), (r * 0.78, -0.003)], c, n, n_(24, 10), sx=1.25))
        v.add('chrome', pk.bevel_box(c, (r * 0.42, r * 1.62, 0.009), 0.003, 1, pk.rot((0, 0, 1), -20)))
    if name:
        x, y, cell, w = name
        A, B = np.meshgrid(np.linspace(0, 1, 3), np.linspace(0, 1, 2), indexing='ij')
        P = s.at_tail(x + (0.5 - A.ravel()) * w, y + (B.ravel() - 0.5) * w * 0.20)
        n = s.body.normal(P)
        v.add('letter', laid(P + n * 0.0015, n, pk.grid_tris(3, 2)), uv=on(cell, A.ravel(), B.ravel()))
    if valance:
        y0, y1, low, high = valance
        m, k = n_(15, 7), n_(6, 4)
        A, B = np.meshgrid(np.linspace(-1, 1, m), np.linspace(0, 1, k), indexing='ij')
        P = s.at_tail(A.ravel() * (low + (high - low) * B.ravel()), y0 + (y1 - y0) * B.ravel())
        n = s.body.normal(P)
        v.add('trim', laid(P + n * 0.0030, n, pk.grid_tris(m, k)))
    if eco:
        x, y = eco
        a = np.linspace(0, 2 * math.pi, n_(22, 10), endpoint=False)
        r = 0.031
        X_, Y_ = np.concatenate([[0], np.cos(a)]), np.concatenate([[0], np.sin(a)])
        P = s.at_tail(x - X_ * r, y + Y_ * r)
        n = s.body.normal(P)
        T = np.array([(0, i + 1, (i + 1) % len(a) + 1) for i in range(len(a))])
        v.add('print', laid(P - n * 0.0022, n, T), uv=on('eco', 0.5 + 0.47 * X_, 0.5 + 0.47 * Y_))
    if sensors and fine():
        for x in sensors[1:]:
            c = s.at_tail(x, sensors[0]).reshape(-1, 3)[0]
            n = s.body.normal(c[None])[0]
            v.add('piano', pk.lathe([(0.0125, -0.002), (0.0115, 0.0012), (0.0085, 0.0018), (0.0, 0.0012)], c, n, 12), both=True)
    if fin is not None:
        t = np.linspace(0, 1, n_(9, 5))
        rows = []
        for q in t:
            z = fin + 0.075 - 0.150 * q
            h, w = 0.052 * math.sin(min(1.0, q * 1.15) * math.pi / 2) ** 1.6 * (1 if q < 0.99 else 0.86), 0.004 + 0.018 * math.sin(math.pi * min(1.0, 0.12 + q * 0.75))
            y = float(np.asarray(s.on_top(0.0, z)).reshape(-1)[1])
            rows.append([(-w, y - 0.004, z), (-w * 0.55, y + h * 0.55, z), (0, y + h, z), (w * 0.55, y + h * 0.55, z), (w, y - 0.004, z)])
        V = np.array(rows, float).reshape(-1, 3)
        k = len(V) - 5
        T = np.concatenate([pk.grid_tris(len(t), 5), [(k, k + 1, k + 2), (k, k + 2, k + 4), (k + 2, k + 3, k + 4)]])
        fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
        out = np.stack([V[T].mean(1)[:, 0], np.full(len(T), 0.002), np.where(np.arange(len(T)) >= len(T) - 3, -1.0, 0.0)], 1)
        T = np.where(((fn * out).sum(1) < 0)[:, None], T[:, ::-1], T)
        v.add('paint', pk.facet(V, T, 50))


def band(P, lo, hi):
    """a closed outline in space cut to the heights lo … hi"""
    out = []
    n = len(P)
    for i in range(n):
        a, b = P[i - 1], P[i]
        for lim in sorted((lo, hi), key=lambda q: abs(q - a[1])):
            if (a[1] - lim) * (b[1] - lim) < 0:
                out.append(a + (b - a) * (lim - a[1]) / (b[1] - a[1]))
        if lo <= b[1] <= hi:
            out.append(b)
    return np.array(out)


def level(v, P, step=0.012):
    """the level cuts of such a part follow the skin round the corner (as straight lines through the body half an indicator was gone)"""
    out = []
    for a, b in zip(P, np.roll(P, -1, 0)):
        out.append(a[None])
        k = int(np.linalg.norm(b - a) / step)
        if abs(a[1] - b[1]) < 1e-6 and k > 1:
            Q = a + (b - a) * (np.arange(1, k) / k)[:, None]
            n = v.s.body.normal(Q)
            n[:, 1] = 0
            out.append(pk.snap(v.s.body, Q, pk.unit(n), 6))
    return np.concatenate(out)


def shrink_in(P, d):
    c = P.mean(0)
    r = np.linalg.norm(P - c, axis=1, keepdims=True)
    return c + (P - c) * np.maximum(0, 1 - d / np.maximum(r, 1e-3))


def tail_window(v, outline, tint='glass_dark', sunk=0.004, low=0.05, wide=0.05, wiper=True):
    """the pane in a tail gate; `outline` its half, from the top's middle to the bottom's"""
    P = np.array(outline)
    P[0, 0] = P[-1, 0] = 0
    s = v.s
    loop = sk.chain((s.middle(P[-1][1], P[0][1], 'r', 40), F.CUT), (P, F.REST), near=0.02)
    chart = CAP_R(v)
    v.panel('gate_glass', chart, loop, mat=tint, sunk=sunk)
    v.frit('gate_frit', chart, loop, wide, low)
    if wiper:
        a, b = s.at_tail(0.02, P[-1][1] + 0.03) + [0, 0, -0.022], s.at_tail(0.36, P[-1][1] + 0.05) + [0, 0, -0.018]
        v.add('trim', pk.sweep(np.linspace(a, b, 5), (0, 1, 0), [(-0.006, -0.006), (0.006, -0.006), (0.006, 0.006), (-0.006, 0.006)]))
        v.add('trim', ball(a + [0, -0.01, 0.006], 0.022, n_(12, 6)))


# ---------------------------------------------------------------------------------------------------- wheels

def tyre(v, node, c, R, w, rim, out=1):
    """the tyre's rounded shoulders, three grooves round its tread"""
    h = w / 2
    s = R - rim
    if fine():
        side = [(rim - 0.004, h * 0.80), (rim + 0.008, h * 0.90), (rim + s * 0.40, h), (rim + s * 0.70, h * 0.985), (R - 0.022, h * 0.93), (R - 0.008, h * 0.82), (R - 0.0015, h * 0.68)]
        groove = [(R, h * 0.40), (R - 0.007, h * 0.38), (R - 0.007, h * 0.24), (R, h * 0.22)]
        far = [(R - 0.007, h * 0.82), (R - 0.022, h * 0.95), (rim, h * 0.95)]
    else:
        side = [(rim - 0.004, h * 0.82), (rim + s * 0.45, h), (R - 0.012, h * 0.88)]
        groove = [(R, h * 0.60)]
        far = [(R - 0.012, h * 0.9), (rim, h * 0.95)]
    pr = side + groove + [(a, -b) for a, b in [*reversed(groove), *far]]
    # (the outside is on the left of the profile: from the tread to the rim; the other way round one looked into the tyre from outside, at spokes that stood out of it)
    part = pk.lathe(pr[::-1], c, (out, 0, 0), n_(40, 18), deg=38)
    v.add('tyre', part, node=node)


def wheel(v, node, c, R, w, kind, out):
    rim = R * v.rim
    c = np.asarray(c, float)
    ax = np.array([out, 0.0, 0.0])
    tyre(v, node, c, R, w, rim, out)
    h = w / 2
    n = n_(40, 18)
    metal = {'cap': 'cap', 'steel': 'steel', 'alloy': 'alloy', 'dark': 'alloy_dark'}[kind]
    # the well of the rim, seen from outside
    v.add(metal, pk.lathe([(rim - 0.001, h * 0.82), (rim - 0.003, h * 0.90), (rim - 0.012, h * 0.90), (rim - 0.018, h * 0.70), (rim - 0.030, h * 0.55), (rim - 0.032, h * 0.05)], c, ax, n, deg=40), node=node)
    v.add('disc', pk.lathe([(rim * 0.80, h * 0.02), (rim * 0.42, h * 0.02), (rim * 0.40, h * 0.10)], c, ax, n), node=node)
    v.add('hole', pk.lathe([(rim, -h * 0.02), (0.0, -h * 0.02)], c, ax, n_(20, 10)), node=node)
    face = h * 0.62
    if kind in ('alloy', 'dark'):
        spokes = v.spokes
        k = n_(5, 2)
        for i in range(spokes):
            a = i * 2 * math.pi / spokes
            for tw in ((-0.10, 0.10) if v.twin else (0.0,)):
                rows = []
                for q in np.linspace(0, 1, k + 1):
                    r = rim * (0.20 + 0.76 * q)
                    b = a + tw * (0.4 + 1.6 * q)
                    e1 = np.array([0, math.sin(b), math.cos(b)])
                    e2 = np.array([0, math.cos(b), -math.sin(b)]) * out
                    wide = (0.026 - 0.008 * q) * (0.72 if v.twin else 1.15) * R / 0.32
                    top = face - 0.030 * (1 - q) ** 2 + 0.010 * q
                    rows.append([c + e1 * r + e2 * wide * s + ax * (top - d) for s, d in ((-1.25, 0.034), (-1.0, 0.004), (-0.8, 0.0), (0.8, 0.0), (1.0, 0.004), (1.25, 0.034))])
                part = pk.loft(np.array(rows), closed=False, deg=32)
                v.add(metal, facing(part, ax), node=node)
        v.add(metal, pk.lathe([(rim * 0.24, face - 0.040), (rim * 0.235, face - 0.018), (rim * 0.17, face - 0.012), (rim * 0.15, face - 0.020), (0.0, face - 0.018)], c, ax, n_(24, 12), deg=40), node=node)
    else:
        # a pressed cover or a steel disc with openings
        holes = 9 if kind == 'cap' else 10
        prof = [(rim - 0.016, face + 0.012), (rim * 0.90, face + 0.016), (rim * 0.84, face + 0.006), (rim * 0.70, face + 0.004), (rim * 0.60, face + 0.012), (rim * 0.40, face + 0.018), (rim * 0.30, face + 0.004), (rim * 0.20, face + 0.010), (0.0, face + 0.014)]
        v.add(metal, pk.lathe(prof, c, ax, n, deg=50), node=node)
        for i in range(holes):
            a = i * 2 * math.pi / holes
            e1, e2 = np.array([0, math.sin(a), math.cos(a)]), np.array([0, math.cos(a), -math.sin(a)]) * out
            m = 8
            th = np.arange(m) * 2 * math.pi / m
            rr, ww = rim * 0.77, rim * (0.062 if kind == 'cap' else 0.05)
            P = np.array([c + ax * (face + 0.0065) + e1 * (rr + math.cos(t) * rim * 0.055) + e2 * math.sin(t) * ww * 1.6 for t in th])
            v.add('hole', pk.polygon(P, ax), node=node)
        for i in range(5 if kind == 'steel' else 0):
            a = (i + 0.5) * 2 * math.pi / 5
            v.add('chrome', pk.lathe([(0.011, 0), (0.010, 0.014), (0, 0.016)], c + ax * (face + 0.008) + np.array([0, math.sin(a), math.cos(a)]) * rim * 0.31, ax, 6), node=node)


def laid(P, n, T):
    """what lies flush on the skin, its triangles turned the way its normals look (`facing` turns both: a sheet with its normals known came out looking into the car, and was not drawn)"""
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    return P, n, np.where(((fn * n[T[:, 0]]).sum(1) < 0)[:, None], T[:, ::-1], T)


def facing(part, way):
    P, N, T = part
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    if (fn @ np.asarray(way, float)).sum() < 0:
        return P, -N, T[:, ::-1]
    return part


def wheels(v, axles, track, R, w, kind='cap', rim=0.66, spokes=5, twin=False, rear=None):
    """four wheels; `track` = half the distance between the middles of the tyres"""
    v.rim, v.spokes, v.twin = rim, spokes, twin
    v.wheel = dict(R=R, w=w, at=[(s * (track if i == 0 or rear is None else rear), R, z) for i, z in enumerate(axles) for s in (1, -1)])
    for i, (x, y, z) in enumerate(v.wheel['at']):
        wheel(v, f'wheel{i}', (x, y, z), R, w, kind, 1 if x > 0 else -1)


def houses(v, axles, R, inner=0.46):
    """the dark over the wheels"""
    for (zc, yc, Ra) in v.s.arches:
        r = Ra + 0.012
        x1 = float(v.s.at_side(zc, yc + Ra + 0.02)[0]) - 0.012
        a = np.linspace(-0.55, math.pi + 0.55, n_(26, 12))
        q = np.stack([np.zeros(len(a)), yc + r * np.sin(a), zc + r * np.cos(a)], 1)
        rows = np.stack([q + [x1, 0, 0], q + [x1 - 0.10, 0, 0], q + [inner, 0, 0]])
        c = np.array([0, yc, zc])
        P, N, T = pk.facet(rows.reshape(-1, 3), pk.grid_tris(3, len(a)), 60)
        if ((c - P) * N)[:, 1:].sum() < 0:
            N, T = -N, T[:, ::-1]
        v.add('under', (P, N, T), both=True)
        w = np.vstack([rows[2], [[inner, yc - 0.05, zc]]])
        v.add('hole', pk.polygon(rows[2], (1, 0, 0)), both=True)


def floor(v, hem, dip=0.02):
    """the underside, as wide as the body, broken at the wheels"""
    P = v.low
    y = hem + dip
    cuts = [(z - R - 0.01, z + R + 0.01) for z, _, R in v.s.arches]
    z = np.linspace(v.s.zmin + 0.04, v.s.zmax - 0.05, 60)
    half = np.interp(-z, -P[:, 2], P[:, 0]) - 0.025
    for lo, hi in cuts:
        half = np.where((z > lo) & (z < hi), np.minimum(half, 0.46), half)
    V = np.concatenate([np.stack([-half, np.full(60, y), z], 1), np.stack([half, np.full(60, y), z], 1)])
    T = np.concatenate([[(i, i + 1, 60 + i), (i + 1, 61 + i, 60 + i)] for i in range(59)])
    N = np.tile([0.0, -1.0, 0.0], (120, 1))
    fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    T = T[:, ::-1] if fn[:, 1].sum() > 0 else T
    v.add('under', (V, N, T))


# ---------------------------------------------------------------------------------------------------- on the outside

def rim_of(v, outline, mat='satin', r=0.006, out=0.001, shut=False):
    """a bright bead along an opening's edge; `outline` as the opening's (half of one that crosses the middle)"""
    P = np.asarray(outline)
    keep = np.linspace(0, len(P) - 1, max(6, len(P) // n_(5, 14))).astype(int)
    P = P[keep]
    n = v.s.body.normal(P)
    v.add(mat, pk.sweep(P + n * out, n.mean(0), pk.circle(r, n_(6, 4)), closed=shut, deg=70), both=True)


def bright(v, hole, mat='chrome', r=0.0045, whole=False):
    """the bright moulding under the side windows, or all round them; `hole` as `Car.window` returns it"""
    P = np.asarray(hole[0][0])
    t = np.roll(P, -1, 0) - np.roll(P, 1, 0)
    under = (np.abs(t[:, 1]) < 0.45 * np.abs(t[:, 2])) & (P[:, 1] < (P[:, 1].min() + P[:, 1].max()) / 2)
    if whole:
        keep = P[np.linspace(0, len(P), max(24, len(P) // n_(3, 9)), endpoint=False).astype(int)]
    else:
        first = next(i for i in range(len(P)) if under[i] and not under[i - 1])
        run = [i % len(P) for i in range(first, first + len(P))]
        run = run[:next((k for k, i in enumerate(run) if not under[i]), len(run))]
        keep = P[run][np.linspace(0, len(run) - 1, max(6, len(run) // n_(4, 12))).astype(int)]
    n = v.s.body.normal(keep)
    v.add(mat, pk.sweep(keep + n * 0.0015, n.mean(0), pk.circle(r, n_(6, 4)), closed=whole, deg=70), both=True)


def decal(v, cell, z, y, w, h, pick=0, mat='letter', both=True):
    """what is written on a door: a picture laid on the skin, to be read from its side on both"""
    m, k = max(2, int(w / n_(0.09, 0.3)) + 1), 3
    for left in ((True, False) if both else (True,)):
        a = np.linspace(0, 1, m)
        A, B = np.meshgrid(a, np.linspace(0, 1, k), indexing='ij')
        P = v.s.at_side(z + (0.5 - A.ravel()) * w * (1 if left else -1), y + (B.ravel() - 0.5) * h)
        n = v.s.body.normal(P)
        T = pk.grid_tris(m, k)
        part = laid(P + n * 0.0012, n, T)
        v.add(mat, part, uv=on(cell, A.ravel(), B.ravel()), pick=pick, mirror=not left)


def decal_right(v, cell, z, y, w, h, pick=0, mat='letter'):
    """… on the right side only"""
    m = 2
    A, B = np.meshgrid(np.linspace(0, 1, m), np.linspace(0, 1, m), indexing='ij')
    P = v.s.at_side(z - (0.5 - A.ravel()) * w, y + (B.ravel() - 0.5) * h)
    n = v.s.body.normal(P)
    v.add(mat, laid(P + n * 0.0012, n, pk.grid_tris(m, m)), uv=on(cell, A.ravel(), B.ravel()), pick=pick, mirror=True)


def handle(v, z, y, long=0.17, mat='paint', both=True):
    """a door handle: a bar on its two feet, a dark hollow behind it"""
    s = v.s
    zz = np.linspace(z - long / 2, z + long / 2, n_(7, 4))
    P = s.at_side(zz, np.full(len(zz), y))
    n = s.body.normal(P)
    hump = np.array([0.012, 0.030, 0.034, 0.035, 0.034, 0.030, 0.012])
    hump = hump if fine() else np.interp(np.linspace(0, 1, len(zz)), np.linspace(0, 1, 7), hump)
    v.add(mat, pk.sweep(P + n * hump[:, None], n[len(n) // 2], [(-0.013, -0.008), (0.013, -0.008), (0.014, 0.002), (0.008, 0.008), (-0.008, 0.008), (-0.014, 0.002)], deg=55), both=both)
    if fine():
        a = np.arange(14) * 2 * math.pi / 14
        q = s.at_side(z + np.cos(a) * long * 0.30, y + np.sin(a) * 0.024)
        v.add('trim', pk.facet(q + s.body.normal(q) * 0.0012, [(0, i, i + 1) for i in range(1, 13)], 90, flip=False), both=both)


def number(v, c, up, right, kind, w=0.33, h=0.165):
    """a number plate: its blank, district and class above, the kana and four digits below, each chosen by the vehicle's dice"""
    n = np.cross(pk.unit(right), pk.unit(up))
    c, up, right = np.asarray(c, float), pk.unit(up), pk.unit(right)
    turn = np.stack([right, up, n], 1)
    v.add('trim', pk.bevel_box(c - n * 0.004, (w + 0.010, h + 0.010, 0.006), 0.002, 1, turn))
    at = lambda x, y, d=0.0008: c + right * w * x + up * h * y + n * d
    picture(v, 'plate', f'plate_{kind}', at(0, 0, 0.0004), right, up, w, h)
    if not fine():
        d = 0.003
    else:
        d = 0.0012
    picture(v, 'plate', f'area_{kind}', at(0.0, 0.285, d), right, up, w * 0.52, h * 0.22, pick=PICKS['area'])
    picture(v, 'plate', f'kana_{kind}', at(-0.415, -0.14, d), right, up, h * 0.24, h * 0.24, pick=PICKS['kana'])
    x = -0.255
    for k in range(4):
        picture(v, 'plate', f'digit_{kind}', at(x, -0.15, d), right, up, w * 0.155, h * 0.51, pick=PICKS[f'd{k + 1}'])
        x += 0.162
        if k == 1:
            picture(v, 'plate', f'dash_{kind}', at(x - 0.045, -0.15, d), right, up, w * 0.06, h * 0.51)
            x += 0.052


def plates(v, front, rear, kind='white', lean=0.0):
    s = v.s
    for (x, y), view in ((front, 'f'), (rear, 'r')):
        P = (s.at_front if view == 'f' else s.at_tail)(np.array([x, x, x + 0.16]), np.array([y - 0.07, y + 0.07, y]))
        z = (P[:, 2].max() if view == 'f' else P[:, 2].min())
        k = 1 if view == 'f' else -1
        up = pk.unit(P[1] - P[0])
        up = up if up[1] > 0 else -up
        number(v, (x, y, z + k * 0.012), (0, up[1], up[2] * 0.6), (k, 0, 0), kind)


def wing_mirror(v, at, mat='trim', stalk=0.13):
    """the mirror on the wing, on a stalk, as Tokyo's taxis have it"""
    x, z = at
    P = v.s.on_top(x, z)
    c = P + [0.030, stalk + 0.045, 0.015]
    v.add(mat, pk.tube(np.array([P - [0, 0.01, 0], P + [0.004, stalk * 0.55, 0.006], c - [0.0, 0.035, 0.0]]), [0.014, 0.010, 0.012], n_(8, 5)), both=True)
    shell(v, c, (0.165, 0.110, 0.075), mat)


def shell(v, c, size, mat='paint', glass=True, turn=0.0, indicator=False):
    """a mirror's housing: rounded before, flat behind with its glass"""
    w, h, d = size
    c = np.asarray(c, float)
    m, k = n_(20, 10), n_(6, 3)
    a = np.arange(m) * 2 * math.pi / m
    sup = lambda t, e: np.sign(np.cos(t)) * np.abs(np.cos(t)) ** e
    ring = np.stack([sup(a, 0.62) * w / 2, np.sign(np.sin(a)) * np.abs(np.sin(a)) ** 0.62 * h / 2], 1)
    rows = []
    for q in np.linspace(0, 1, k + 1):
        t = q * math.pi / 2
        rows.append(np.column_stack([ring * (0.18 + 0.82 * math.cos(t) ** 0.55 if q < 1 else 0.10), np.full(m, d * math.sin(t))]))
    rows = np.array(rows)
    M = pk.rot((0, 1, 0), turn)
    rows = rows @ M.T + c
    part = facing_out(pk.loft(rows, True, (False, True), 50), c)
    v.add(mat, part, both=True)
    back = rows[0]
    v.add('trim', pk.polygon(back, -M @ np.array([0, 0, 1.0])), both=True)
    inner = (rows[0] - c) * 0.86 + c - M @ np.array([0, 0, 0.0015])
    v.add('chrome', pk.polygon(inner, -M @ np.array([0, 0, 1.0])), both=True)
    if indicator:
        v.add('amber', pk.bevel_box(c + M @ np.array([w * 0.36, -h * 0.05, d * 0.45]), (w * 0.30, 0.012, 0.03), 0.004, 1, M), both=True)


def facing_out(part, c):
    P, N, T = part
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    if (fn * (P[T].mean(1) - c)).sum() < 0:
        return P, -N, T[:, ::-1]
    return part


def door_mirror(v, z, y, size=(0.20, 0.145, 0.10), out=0.10, mat='paint', indicator=True):
    """the mirror on the door, in the window's front corner"""
    P = v.s.at_side(z, y)
    c = P + [out + size[0] * 0.42, size[1] * 0.42, 0.0]
    v.add('trim', pk.tube(np.array([P - [0.02, 0, 0], P + [out * 0.6, 0.012, 0.004], c - [size[0] * 0.25, size[1] * 0.25, -0.02]]), [0.022, 0.020, 0.024], n_(8, 5)), both=True)
    shell(v, c, size, mat, turn=-6.0, indicator=indicator)


def wipers(v, reach=0.56, x=(0.52, -0.10), lift=0.05):
    """two arms at rest along the windscreen's foot"""
    s = v.s
    y0 = float(v.L['cowl'][0][1])
    for x0 in x:
        q = np.linspace(0, 1, n_(7, 3))
        xs = x0 - reach * q
        ys = np.interp(np.abs(xs), v.L['cowl'][:, 0], v.L['cowl'][:, 1]) + lift * (0.25 + 0.75 * np.sin(q * 2.0))
        P = s.at_front(np.abs(xs), ys)
        P[:, 0] = xs
        n = s.body.normal(P)
        v.add('trim', pk.sweep(P + n * 0.018, (0, 1, 0), [(-0.007, -0.005), (0.007, -0.005), (0.007, 0.005), (-0.007, 0.005)]))
        v.add('rubber', pk.sweep(P + n * 0.007, (0, 1, 0), [(-0.003, -0.004), (0.003, -0.004), (0.003, 0.004), (-0.003, 0.004)]))


def arch_trim(v, wide=0.050, out=0.009, mat='trim'):
    """black plastic round the wheel openings"""
    for zc, yc, R in v.s.arches:
        a = np.linspace(-0.42, math.pi + 0.42, n_(36, 14))
        rows = []
        for r, d in ((R - 0.004, -0.030), (R - 0.004, out), (R + 0.004, out + 0.004), (R + wide - 0.006, out + 0.002), (R + wide, out - 0.004), (R + wide + 0.001, -0.004)):
            z, y = zc + r * np.cos(a), np.maximum(yc + r * np.sin(a), v.hem + 0.004)
            P = v.s.at_side(zc + max(r, R + 0.008) * np.cos(a), y)
            P[:, 2], P[:, 0] = z, P[:, 0] + d
            rows.append(P)
        part = pk.facet(np.array(rows).reshape(-1, 3), pk.grid_tris(len(rows), len(a)), 40)
        v.add(mat, facing(part, (1, 0, 0)), both=True)


def rails(v, x=0.60, z0=0.10, z1=-1.45, mat='satin'):
    """two rails along the roof"""
    z = np.linspace(z0, z1, n_(14, 7))
    P = np.array([v.s.on_top(x, q) for q in z]) + [0, 0.030, 0]
    P[0, 1] -= 0.026
    P[-1, 1] -= 0.026
    v.add(mat, pk.sweep(P, (1, 0, 0), [(-0.010, -0.014), (0.010, -0.014), (0.012, 0.006), (0.006, 0.012), (-0.006, 0.012), (-0.012, 0.006)], deg=45), both=True)


def sill_strip(v, y=0.262, mat='trim', h=0.030, a=None, b=None):
    """a dark strip along the sill"""
    f, r = v.s.arches
    zz = np.linspace(f[0] - f[2] - 0.03, r[0] + r[2] + 0.03, n_(24, 8))
    P = v.s.at_side(zz, np.full(len(zz), y))
    v.add(mat, pk.sweep(P + [0.002, 0, 0], (0, 1, 0), [(-0.004, -h), (0.006, -h * 0.8), (0.009, 0), (0.006, h * 0.8), (-0.004, h)], deg=50), both=True)


def roof_lamp(v, z=0.02, w=0.40, h=0.105, d=0.13):
    """the taxi's lamp: a lit block on a dark foot, its firm's name before and behind"""
    y = float(v.s.on_top(0.0, z)[1])
    box(v, 'trim', (0, y + 0.012, z), (w * 0.92, 0.03, d * 0.95), 0.008)
    c = np.array([0, y + 0.028 + h / 2, z])
    part = pk.bevel_box(c, (w, h, d), 0.022, n_(3, 1))
    v.add('roof_lamp', part, uv=np.broadcast_to(on('roof', 0.02, 0.05), (len(part[0]), 2)))
    for k in (1, -1):
        picture(v, 'roof_lamp', 'roof', c + [0, 0, k * (d / 2 + 0.0012)], (k, 0, 0), (0, 1, 0), w * 0.88, h * 0.74, pick=PICKS['firm'])


# ---------------------------------------------------------------------------------------------------- the cabin

def cushion(v, mat, c, size, lean=0.0, r=0.05, **k):
    """an upholstered block"""
    w, h, d = size
    v.add(mat, pk.bevel_box(c, size, min(r, min(size) * 0.45), n_(2, 1), pk.rot((1, 0, 0), lean)), **k)


def seat(v, x, z, floor, mat='seat', w=0.48, high=0.60, lean=-14, rest=True, covers=False, depth=0.48):
    """a seat whose hip point is at (x, floor + 0.36, z)"""
    y = floor + 0.28
    cushion(v, mat, (x, y, z + 0.10), (w, 0.14, depth), -6)
    cushion(v, 'trim', (x, floor + 0.10, z + 0.08), (w * 0.8, 0.18, depth * 0.85), r=0.02)
    a = math.radians(lean)
    b = np.array([x, y + 0.05 + high / 2 * math.cos(a), z - 0.16 + high / 2 * math.sin(a)])
    cushion(v, mat, b, (w, high, 0.12), lean)
    if covers:
        cushion(v, 'cover_white', b + [0, 0.12, 0.004], (w * 0.92, high * 0.62, 0.126), lean, r=0.04)
    if rest:
        t = b + np.array([0, (high / 2 + 0.10) * math.cos(a), (high / 2 + 0.10) * math.sin(a)])
        cushion(v, 'cover_white' if covers else mat, t, (0.25, 0.17, 0.09), lean, r=0.035)


def bench(v, z, floor, wide, mat='seat', high=0.58, lean=-16, covers=False):
    y = floor + 0.28
    cushion(v, mat, (0, y, z + 0.10), (wide, 0.14, 0.50), -6)
    a = math.radians(lean)
    b = np.array([0, y + 0.05 + high / 2 * math.cos(a), z - 0.18 + high / 2 * math.sin(a)])
    cushion(v, mat, b, (wide, high, 0.13), lean)
    if covers:
        cushion(v, 'cover_white', b + [0, 0.12, 0.004], (wide * 0.97, high * 0.60, 0.136), lean, r=0.04)
    for x in (wide * 0.32, -wide * 0.32):
        cushion(v, 'cover_white' if covers else mat, b + np.array([x, (high / 2 + 0.07) * math.cos(a), (high / 2 + 0.07) * math.sin(a)]), (0.25, 0.13, 0.08), lean, r=0.03)


def steering(v, c, r=0.185, lean=62):
    """a steering wheel: ring, hub, three spokes; lean = degrees from the level"""
    a = math.radians(lean)
    ax = np.array([0, math.cos(a), -math.sin(a)])                            # towards the driver
    e1, e2, _ = pk.basis(ax)
    m = n_(28, 12)
    t = np.arange(m) * 2 * math.pi / m
    ring = np.asarray(c, float) + np.cos(t)[:, None] * e1 * r + np.sin(t)[:, None] * e2 * r
    v.add('trim', pk.sweep(ring, ax, pk.circle(0.014, n_(7, 4)), closed=True, deg=70))
    v.add('trim', pk.lathe([(0.055, -0.03), (0.055, 0.0), (0.04, 0.014), (0, 0.018)], c, ax, n_(14, 8)))
    for q in (0.0, math.pi, -math.pi / 2):
        d = e1 * math.cos(q) + e2 * math.sin(q)
        v.add('trim', pk.tube(np.array([np.asarray(c) + d * 0.04, np.asarray(c) + d * (r - 0.006)]), 0.013, 6))


def cabin(v, floor, front, rear, wheel, dash, wide=None, bench=True, covers=False, seat_mat='seat', lining='lining', driver=True, back=None, rows=(), passenger=None, sit=0.36):
    """
    The inside: a dark floor and sides, the dashboard under the windscreen, the front seats, a bench, the roof's lining.
    sit: how high above the floor the hips are (in a low car less than in a van, or the heads come through the roof).
    front, rear: z of the hip points; wheel: the steering wheel's middle; dash: its (height, z of its rear edge).
    """
    s = v.s
    half = lambda z, y: float(s.at_side(z, y)[0])
    wide = wide or half(front, floor + 0.35) - 0.09
    belt = float(np.interp(0.0, [0], [1.0])) if False else 0.98
    z0, z1 = dash[1] + 0.25, (back if back is not None else rear - 0.42)
    m = n_(12, 6)
    zz = np.linspace(z1, z0, m)
    # floor and the doors' insides up to the windows
    y1 = v.belt if hasattr(v, 'belt') else 1.0
    row = []
    for y, inn in ((floor, 0.10), (floor + 0.25, 0.075), (y1 - 0.12, 0.070), (y1 + 0.005, 0.045)):
        row.append(np.array([[half(z, max(y, floor + 0.1)) - inn, y, z] for z in zz]))
    wall = pk.facet(np.array(row).reshape(-1, 3), pk.grid_tris(4, m), 50)
    wall = facing(wall, (-1, 0, 0))
    v.add('cabin', wall, both=True)
    P = np.array([[-wide - 0.05, floor, z1], [wide + 0.05, floor, z1], [wide + 0.05, floor, z0], [-wide - 0.05, floor, z0]])
    v.add('cabin', pk.polygon(P, (0, 1, 0)))
    # the roof's lining, under the roof's own points
    ys = lambda x, z: float(s.on_top(x, z)[1]) - 0.045
    xs = np.linspace(-0.58, 0.58, n_(9, 5))
    zr = np.linspace(max(z1, float(v.L['tail_top'][-1][2]) + 0.10), float(v.L['top'][-1][2]) - 0.03, n_(9, 5))
    G = np.array([[[x, ys(abs(x), z), z] for x in xs] for z in zr])
    v.add(lining, facing(pk.facet(G.reshape(-1, 3), pk.grid_tris(len(zr), len(xs)), 60), (0, -1, 0)))
    # the dashboard: from the windscreen's foot back to its edge and down
    top, edge = dash
    zf = float(v.L['cowl'][0][2]) - 0.02
    n = n_(9, 5)
    xs = np.linspace(-1, 1, n)
    rows_ = []
    for k, (y, z, w) in enumerate(((v.L['cowl'][0][1] - 0.02, zf, 0.95), (top + 0.03, (zf + edge) / 2, 0.97), (top + 0.02, edge + 0.04, 1.0), (top - 0.02, edge, 1.0), (top - 0.12, edge + 0.02, 1.0), (top - 0.30, edge + 0.16, 1.0))):
        rows_.append(np.array([[x * w * (wide + 0.05), y, z - 0.05 * x * x * (1 if k < 2 else 0.2)] for x in xs]))
    v.add('cabin', facing(pk.facet(np.array(rows_).reshape(-1, 3), pk.grid_tris(len(rows_), n), 40), (0, 0.6, -1)))
    sx, sy, sz = wheel
    box(v, 'cabin', (-sx, top + 0.035, edge + 0.07), (0.34, 0.07, 0.12), 0.02)
    picture(v, 'print_glow', 'dials', (-sx, top + 0.030, edge + 0.0085), (-1, 0, 0), (0, 1, 0), 0.27, 0.055)
    picture(v, 'print_glow', 'dials', (0.0, top - 0.015, edge - 0.004), (-1, 0, 0), (0, 1, 0), 0.20, 0.10)
    steering(v, (-sx, sy, sz))
    low = floor + sit - 0.36
    for x in (sx, -sx):
        seat(v, x, front, low, seat_mat, covers=covers)
    if bench:
        bench_(v, rear, low, wide * 2 - 0.10, seat_mat, covers=covers)
    for z in rows:
        bench_(v, z, low, wide * 2 - 0.10, seat_mat)
    # what hangs from the windscreen's top
    y, z = float(v.L['top'][-1][1]), float(v.L['top'][-1][2])
    box(v, 'trim', (0, y - 0.09, z + 0.03), (0.22, 0.06, 0.03), 0.012)
    if driver:
        import fleet_people as P_
        P_.driver(v, (-sx, low + 0.36, front), wheel=(-sx, sy, sz))
        if passenger:
            for (x, z, pick) in passenger:
                P_.passenger(v, (x, low + 0.36, z), pick)


bench_ = bench

"""Small parts the remodelled bikes share (game frame, numpy; the cars' kit does the geometry)."""
import math

import numpy as np

import fitkit as fk
import panelkit as pk
import skinkit as K
import surfkit as sk


def some(part, keep):
    """the triangles `keep` of a panel, as a panel"""
    T = part.T[keep]
    u = np.unique(T)
    no = np.full(len(part.P), -1)
    no[u] = np.arange(len(u))
    q = pk.Panel()
    q.P, q.N, q.T, q.d = part.P[u], part.N[u], no[T], part.d[u]
    return q


def split_tones(soup, part, second, name, first_mat='paint', second_mat='livery_silver', mirror=False, both=None):
    """a panel in two colours: a triangle belongs to the second one where second(its middle) says so"""
    both = (not mirror and name not in ('flank', 'scoop', 'exit')) if both is None else both
    s = second(part.P[part.T].mean(1))
    for mat, k in ((first_mat, ~s), (second_mat, s)):
        if k.any():
            q = some(part, k)
            soup.add(mat, q, uv=np.stack([np.ones(len(q.P)), pk.seam_v(q.d)], 1), group=name, mirror=mirror, both=both)
    print('PART', name, len(part.T), 'triangles, normals over 2 deg off on %.1f %%' % (part.over * 100 if hasattr(part, 'over') else 0))


def screw(soup, body, at, r=0.0065, h=0.0022, both=True, mat='bolt', mirror=False, group='screws'):
    """a button-head screw with a socket, on a body at a point"""
    c = np.asarray(at, float)
    n = body.normal(c[None])[0]
    prof = [(0.0, h * 0.35), (r * 0.36, h * 0.35), (r * 0.40, h * 0.95), (r * 0.62, h), (r * 0.90, h * 0.62), (r, 0.0), (r * 1.02, -0.002)]
    part = pk.lathe(prof[::-1], c, n, 16)
    soup.add(mat, part, both=both, mirror=mirror, group=group)


class Tilted:
    """a chart round the axis of a `skins.Round`: (z, angle from the bike's left up · scale) ↔ the ray across"""

    def __init__(self, form, scale=0.16, reach=0.6):
        self.y0, self.tilt, self.s, self.reach = form.y0, form.tilt, scale, reach

    def uv(self, P):
        return np.stack([P[:, 2], np.arctan2(P[:, 1] - self.y0 - self.tilt * P[:, 2], P[:, 0]) * self.s], 1)

    def rays(self, Q):
        a = Q[:, 1] / self.s
        return np.stack([0 * a, self.y0 + self.tilt * Q[:, 0], Q[:, 0]], 1), np.stack([np.cos(a), np.sin(a), 0 * a], 1)


class Ringed:
    """a chart round a wheel's circle (`skins.Torus`): (bearing round the axle · scale, angle about the circle · scale)"""

    def __init__(self, form, along=0.30, across=0.14, reach=0.3):
        self.axle, self.core, self.a, self.b, self.reach = form.axle, form.core, along, across, reach

    def uv(self, P):
        h, l = P[:, 1] - self.axle[0], P[:, 2] - self.axle[1]
        return np.stack([np.arctan2(h, l) * self.a, np.arctan2(np.hypot(h, l) - self.core, P[:, 0]) * self.b], 1)

    def rays(self, Q):
        t, s = Q[:, 0] / self.a, Q[:, 1] / self.b
        up = np.stack([0 * t, np.sin(t), np.cos(t)], 1)
        return np.array([0, self.axle[0], self.axle[1]]) + up * self.core, up * np.sin(s)[:, None] + np.stack([np.cos(s), 0 * s, 0 * s], 1)

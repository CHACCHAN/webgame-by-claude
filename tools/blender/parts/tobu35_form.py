"""Panel work in metres, local a across / y upright / d normal offset.
Loops run counterclockwise from the top right. A return or a sill is
drawn between two loops on a curved sheet, including the wall thickness.
"""
import math

from mathutils import Vector

import tobu35_paint as P


def mix(a, b, t):
    return tuple(x + (y-x)*t for x, y in zip(a, b))


def outline(bounds, r=0., d=0., n=3, inset=0., spans=(1, 1)):
    a, b, lo, hi = bounds
    corners = ((b, hi, 1, 1), (a, hi, -1, 1), (a, lo, -1, -1), (b, lo, 1, -1))
    radii = r if isinstance(r, tuple) else (r,)*4
    edges = []
    for j, ((x, y, u, v), radius) in enumerate(zip(corners, radii)):
        R = max(0., radius-inset)
        cx, cy = x-u*(R+inset), y-v*(R+inset)
        arc = []
        for k in range(n+1):
            t = .5*math.pi*(j + k/n)
            arc.append((cx+R*math.cos(t), cy+R*math.sin(t), d))
        edges.append(arc)
    loop = []
    for i, arc in enumerate(edges):
        loop.extend(arc)
        steps = spans[i % 2]
        loop.extend(mix(arc[-1], edges[(i+1) % 4][0], k/steps) for k in range(1, steps))
    return loop


def rect(bounds, d=0.):
    a, b, lo, hi = bounds
    return [(a, lo, d), (b, lo, d), (b, hi, d), (a, hi, d)]


def circle(x, y, r, d, n, ry=None):
    return [(x + r*math.cos(i*math.tau/n), y + (ry or r)*math.sin(i*math.tau/n), d) for i in range(n)]


def clean(coords):
    return [v for i, v in enumerate(coords) if any(abs(x-y) > 1e-6 for x, y in zip(v, coords[i-1]))]


class Skin:
    def __init__(self, part, shape, point, ccw=True, side=None):
        self.part, self.shape, self.p = part, shape, shape.p
        self.point, self.ccw, self.side = point, ccw, side

    def paint(self, key, pts):
        if key in P.COATS:
            return self.p+'face', P.panel_uv(key, [self.point(*xyz) for xyz in pts])
        if key == 'side':
            # The 50000 middle car repeats the cab car's saloon end at
            # both ends. Reuse the full-density negative-z strip only
            # beyond the last door. Never span the fold with a polygon.
            if self.shape.old:
                return self.p+key, [P.side_uv(x, y, self.side) for x, y, _ in pts]
            fold = self.shape.doors[-1]+.65
            reflect = not self.side and min(x for x, _, _ in pts) >= fold-1e-6
            return self.p+key, [P.side_uv(-x if reflect else x, y, None) for x, y, _ in pts]
        return self.p+key, [(0, 0)]*len(pts)

    def face(self, key, coords, smooth=False, flip=False, uvs=None):
        pts = clean(coords)
        if len(pts) < 3:
            return
        if self.ccw == flip:
            pts.reverse()
            if uvs:
                uvs = list(reversed(uvs))
        slot, tex = self.paint(key, pts)
        self.part.face_uv([self.point(*p) for p in pts], slot, uvs or tex, smooth=smooth)

    def tile(self, key, bounds, d=0., **kwargs):
        self.face(key, rect(bounds, d), **kwargs)

    def label(self, key, box, bounds, d, inverse=False, steps=1):
        a, b, lo, hi = bounds
        u0, v0, u1, v1 = box
        if inverse:
            u0, u1 = u1, u0
        for i in range(steps):
            x, u = mix((a, u0), (b, u1), i/steps)
            z, v = mix((a, u0), (b, u1), (i+1)/steps)
            self.tile(key, (x, z, lo, hi), d, uvs=[(u, v0), (v, v0), (v, v1), (u, v1)])

    def link(self, key, outer, inner, smooth=False, loop=True, flip=False):
        assert len(outer) == len(inner)
        for j in range(0 if loop else 1, len(outer)):
            self.face(key, [outer[j-1], outer[j], inner[j], inner[j-1]], smooth, flip)

    def cap(self, key, ring, smooth=False, flip=False):
        pts = clean(ring)
        center = tuple(sum(row)/len(row) for row in zip(*pts))
        for j, p in enumerate(pts):
            self.face(key, [pts[j-1], p, center], smooth, flip)

    def moulding(self, bounds, r, steps, rim=None, n=3, spans=(1, 1), fill=None):
        """From rim (optional) toward centre. Steps are (material, inset,
        stand-off). Negative stand-off sinks a panel into the body."""
        for key, inset, d in steps:
            pts = outline(bounds, r, d, n, inset, spans)
            if rim:
                self.link(key, rim, pts, smooth=True)
            rim = pts
        if fill:
            self.cap(fill, rim)
        return rim

    def slab(self, key, bounds, z0, z1, bottom=False):
        a, b = rect(bounds, z0), rect(bounds, z1)
        self.link(key, a, b)
        self.face(key, b)
        if bottom:
            self.face(key, a, flip=True)

    def boss(self, key, x, y, r, d0, d1, n=8, r1=None):
        a = circle(x, y, r, d0, n)
        b = circle(x, y, r1 or r, d1, n)
        self.link(key, a, b, smooth=True)
        self.face(key, b)

    def rail(self, key, path, r, n=6):
        tube(self.part, self.p+key, [self.point(*q) for q in path], r, n)


def tube(part, mat, points, r, n=6):
    """Parallel transport around each bend. Ends go into their mountings."""
    points = [Vector(p) for p in points]
    axes = [(b-a).normalized() for a, b in zip(points, points[1:])]
    tangent = axes[0].orthogonal().normalized()
    prev = None
    for pt, a, b in zip(points, axes[:1]+axes, axes+axes[-1:]):
        axis = (a+b).normalized()
        v = axis.cross(tangent).normalized()
        tangent = v.cross(axis)
        ring = [pt + r*(tangent*math.cos(math.tau*j/n) + v*math.sin(math.tau*j/n)) for j in range(n)]
        if prev:
            for j in range(n):
                part.face([prev[j-1], prev[j], ring[j], ring[j-1]], mat, smooth=True)
        prev = ring

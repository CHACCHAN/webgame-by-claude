"""
The Cybertruck's outer skin: a dozen planes folded out of sheet steel (published size 5,683 x 2,027 x 1,791 mm, wheelbase
3,635 mm). A panel's body is the common inside of the planes it has (`Planes`), the folds inside a sheet rolled with a small
radius; where two sheets meet at an edge each ends in its own plane, a gap between them.

The planes are the present model's, which were fitted to seven photographs through solved cameras (fitdata/cybertruck/
shape.json); the windows' outline, the joints and the black parts are measured anew in the photographs named in docs/ASSETS.md.
Frame: the game's car frame, metres: x to the car's left, y up, z forward, the ground y = 0, z = 0 midway between the axles.
"""
import numpy as np

import surfkit as sk
from panelkit import unit

SW = 1.0140                                                                # half the width of the sides
WHEELBASE, AXLE = 3.635, 1.8175
R_TYRE = 0.4390
FOLD = 0.0140                                                              # radius of a fold: narrower strips than 5 mm sparkle


def _through(a, b, c, out):
    a, b, c = (np.array(v, float) for v in (a, b, c))
    n = unit(np.cross(b - a, c - a)[None])[0]
    n = n if n @ np.array(out, float) > 0 else -n
    return n, float(n @ a)


def _across(p, q, out):
    """the plane across the whole car through two places (y, z) of the side view"""
    return _through((0, *p), (1, *p), (0, *q), out)


PLANE = dict(
    side=(np.array([1.0, 0, 0]), SW),
    upper=_through((SW, 1.0550, 2.3620), (SW, 1.3530, -2.9760), (0.7870, 1.7700, 0.3030), (1, 0.3, 0)),       # belt → roof edge
    lower=_through((SW, 0.5160, 2.4080), (SW, 0.6190, -2.4450), (1.0060, 0.3880, 2.4080), (1, 0, 0)),         # below the lower fold
    hood=_across((0.9900, 2.5400), (1.2270, 1.8970), (0, 1, 0)),
    screen=_across((1.2272, 1.8967), (1.7701, 0.3027), (0, 1, 0)),
    roof=_across((1.7701, 0.3027), (1.3530, -2.9880), (0, 1, 0)),
    face=_across((0.6380, 2.5710), (0.9360, 2.5480), (0, 0, 1)),
    corner=_through((0.6600, 0.6380, 2.5710), (0.6600, 0.9360, 2.5480), (SW, 0.6380, 2.3980), (0.4, 0, 1)),
    tail=_across((0.6930, -2.9300), (1.2230, -2.9770), (0, 0, -1)),
)


class Planes(sk.Body):
    """the common inside of some of the planes above (and of their mirror images), shrunk by r and swollen again: every fold a roll"""

    def __init__(self, *names, r=FOLD, more=()):
        P = [PLANE[k] for k in names] + list(more)
        self.N, self.d, self.r = np.array([p[0] for p in P]), np.array([p[1] for p in P]), r
        n = len(P)
        sets = [(i,) for i in range(n)] + [(i, j) for i in range(n) for j in range(i)] + [(i, j, k) for i in range(n) for j in range(i) for k in range(j)]
        self.sets = [(list(s), np.linalg.inv(self.N[list(s)] @ self.N[list(s)].T)) for s in sets
                     if abs(np.linalg.det(self.N[list(s)] @ self.N[list(s)].T)) > 1e-6]

    def _split(self, P):
        """distance and direction from the shrunk solid"""
        P = np.array(P, float)
        shape = P.shape
        P = P.reshape(-1, 3)
        s = np.where(P[:, :1] < 0, -1.0, 1.0)
        X = P * np.hstack([s, np.ones((len(P), 2))])
        h = X @ self.N.T - self.d + self.r
        k = h.argmax(1)
        dist, n = h[np.arange(len(k)), k].copy(), self.N[k].copy()
        out = dist > 0
        done = ~out
        for idx, G in self.sets:
            t = np.nonzero(~done)[0]
            if not len(t):
                break
            lam = h[np.ix_(t, idx)] @ G
            Q = lam @ self.N[idx]                                             # P − its foot
            ok = (lam > -1e-12).all(1) & ((h[t] - Q @ self.N.T) < 1e-9).all(1)
            j = t[ok]
            l = np.linalg.norm(Q[ok], axis=1)
            dist[j], n[j] = l, Q[ok] / np.maximum(l, 1e-12)[:, None]
            done[j] = True
        n = n * np.hstack([s, np.ones((len(P), 2))])
        return (dist - self.r).reshape(shape[:-1]), n.reshape(shape)

    def __call__(self, P):
        return self._split(P)[0]

    def normal(self, P, h=None):
        return self._split(P)[1]

    def seen(self, u, v, axis, side=1, far=2.6, near=0.0, steps=60):
        """the surface over places of a view: 'x' takes (z, y), 'y' (x, z), 'z' (x, y)"""
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        P = np.zeros(u.shape + (3,))
        a, (i, j) = 'xyz'.index(axis), {'x': (2, 1), 'y': (0, 2), 'z': (0, 1)}[axis]
        P[..., i], P[..., j] = u, v
        P[..., a] = 9.0 * side
        k = self.N[:, a] * side
        P0 = P.copy()
        P0[..., a] = 0.0
        X = P0 * np.where(P0[..., :1] < 0, [[-1.0, 1, 1]], [[1.0, 1, 1]]) if a else P0
        with np.errstate(divide='ignore', invalid='ignore'):
            t = np.where(k > 1e-9, (self.d - X @ self.N.T) / np.where(k > 1e-9, k, 1), np.inf)
        P[..., a] = t.min(-1) * side
        for _ in range(12):
            d, n = self._split(P)
            P[..., a] -= d / np.where(np.abs(n[..., a]) > 0.05, n[..., a], 1.0)
        return P


def meet(*names, **at):
    """the place where planes meet: three planes, or two and a coordinate (x=, y= or z=), or one and two coordinates"""
    A = [PLANE[k][0] for k in names] + [np.eye(3)['xyz'.index(k)] for k in at]
    b = [PLANE[k][1] for k in names] + list(at.values())
    return np.linalg.solve(np.array(A), np.array(b))


def along(a, b, n=2):
    """a straight line from place to place"""
    return np.linspace(np.asarray(a, float), np.asarray(b, float), n)


def fold(a, b, z0, z1, step=0.05):
    """the edge of two planes from z0 to z1"""
    p, q = meet(a, b, z=z0), meet(a, b, z=z1)
    return along(p, q, max(2, int(np.linalg.norm(q - p) / step) + 1))


# ---------------------------------------------------------------------------------------------- from the drawing board to the car
# Everything is drawn with sides that run straight along the car. Its corners solved from eight photographs together (a camera, a
# crop, a bent lens and a ride height each) say how the real one differs: it narrows by 50 mm towards the tail and by 25 mm towards
# the nose, its belt hangs 30 and 20 mm lower at both ends, the roof is 28 mm lower over the belt. The published width (2,027 mm)
# goes over the flares, the published height (1,791 mm) wants the body 29 mm up on its springs.

LIFT = 0.0290


def _ease(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def _high(y, z):
    """how high a place at (y, z) of the drawing really lies"""
    t, f = _ease(-2.25, -2.50, z), _ease(2.15, 2.35, z)
    y0, c, b, yb = Y_LOW + t * (0.640 - Y_LOW) + f * (0.660 - Y_LOW), 0.0240 * t + 0.0090 * f, -0.0034 * z * z, belt(z)
    return y + np.where(y > yb, b - 0.047 * (y - yb), c + (b - c) * np.clip((y - y0) / (yb - y0), 0.0, 1.0))


def true(P, N):
    """places and normals of the drawing → of the car"""
    x, y, z = np.asarray(P, float).T
    wide = lambda q: (1.0045 - 0.0049 * (q - 0.15) ** 2) / SW
    a, da, e = wide(z), -0.0098 * (z - 0.15) / SW, 1e-4
    up, along_ = (_high(y + e, z) - _high(y - e, z)) / (2 * e), (_high(y, z + e) - _high(y, z - e)) / (2 * e)
    n = np.stack([N[:, 0] / a, N[:, 1] / up, N[:, 2]], 1)
    n[:, 2] -= x * da * n[:, 0] + along_ * n[:, 1]
    return np.stack([x * a, _high(y, z), z], 1), n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


# ---------------------------------------------------------------------------------------------- the side windows' lines
# heights measured in a photograph from straight beside the car (1.5 mm a pixel): the steel strip under the roof's edge, 55 mm
# at the peak and wider forwards and backwards, the strip between the glass and the belt, 66 mm in front, 88 mm at the rear

Z_PEAK, Z_BASE = 0.3030, 1.8970
DOORS = (1.1700, 0.0900, -0.9200)                                          # the joints: front door's front edge, between the doors, rear door's rear edge
Y_LOW = 0.3880                                                             # the lower edge of the doors


def belt(z):
    return 1.0550 + (2.3620 - z) * (1.3530 - 1.0550) / (2.3620 + 2.9760)


def crease(z):
    return 0.5160 + (2.4080 - z) * (0.6190 - 0.5160) / (2.4080 + 2.4450)


def edge(z):
    """height of the roof's edge"""
    return meet('upper', 'hood' if z > Z_BASE else 'screen' if z > Z_PEAK else 'roof', z=z)[1]


def sill(z):
    """height of the side glass' lower line"""
    return belt(z) + 0.0814 - 0.0082 * z


def head(z):
    """height of the side glass' upper line"""
    return edge(z) - (0.0545 + 0.0098 * (z - Z_PEAK) if z > Z_PEAK else 0.0560 + 0.0090 * (Z_PEAK - z))


def _tip():
    a, b = 1.6, 2.2
    for _ in range(50):
        m = 0.5 * (a + b)
        a, b = (m, b) if head(m) > sill(m) else (a, m)
    return a


Z_TIP = _tip()                                                             # the front end of the side glass
Z_END = -0.8900                                                            # its rear end


def on_upper(y, z):
    return meet('upper', y=y, z=z)

"""
Leather on a body (numpy only): a triangle net that lies on a body is given more length than the body's skin has, where the
joints bunch it, and falls into folds. Position-based: every edge is drawn to its rest length, the net's bending is a
smoothing of its displacement, and no point goes deeper than the body gives way.

`Net(P, T)` has what the steps need of a net; `split(net, f)` halves its edges on the body `f`; `drape(...)` makes the folds.
Everything is worked out for all points at once and in the same order every time: the same folds on every build.
"""
import numpy as np


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


class Net:
    def __init__(self, P, T):
        self.P, self.T = P, T
        E = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1)
        n = len(P)
        key = E[:, 0].astype(np.int64) * n + E[:, 1]
        u, inv = np.unique(key, return_inverse=True)
        self.E = np.stack([u // n, u % n], 1)
        self.of = inv.reshape(3, -1).T                                         # a triangle's edges 01, 12, 20
        a, b = self.E.T
        i, j, e = np.concatenate([a, b]), np.concatenate([b, a]), np.tile(np.arange(len(u)), 2)
        o = np.argsort(i, kind='stable')
        i, j, e = i[o], j[o], e[o]
        val = np.bincount(i, minlength=n)
        first = np.concatenate([[0], np.cumsum(val)[:-1]])
        slot = np.arange(len(i)) - first[i]
        m = int(val.max())
        self.nb = np.tile(np.arange(n)[:, None], (1, m))                       # neighbours, padded with the point itself
        self.ne = np.zeros((n, m), int)                                        # the edge to each
        self.on = np.zeros((n, m), np.float32)
        self.nb[i, slot], self.ne[i, slot], self.on[i, slot] = j, e, 1
        self.val = val

    def normals(self, P):
        a, b, c = (P[self.T[:, k]] for k in range(3))
        g = np.cross(b - a, c - a)
        N = np.zeros_like(P)
        for k in range(3):
            for d in range(3):
                N[:, d] += np.bincount(self.T[:, k], g[:, d], len(P))
        return unit(N)

    def mean(self, X):
        """the neighbours' mean of a value per point"""
        w = self.on / np.maximum(self.val, 1)[:, None]
        return np.einsum('ij,ij...->i...', w, X[self.nb])


def split(net, extra=()):
    """every edge halved → the finer net and, for each value per point in `extra`, its values on the finer net"""
    n, (a, b) = len(net.P), net.E.T
    m = n + net.of
    t = net.T
    T = np.concatenate([np.stack([t[:, 0], m[:, 0], m[:, 2]], 1), np.stack([t[:, 1], m[:, 1], m[:, 0]], 1), np.stack([t[:, 2], m[:, 2], m[:, 1]], 1), m])
    up = lambda X: np.concatenate([X, (X[a] + X[b]) / 2])
    return Net(up(net.P), T), [up(X) for X in extra]


def noise(P, size, seed):
    """a smooth value of about ±1 at points: the sum of a few dozen plane waves of about `size` from crest to crest"""
    r = np.random.RandomState(seed)
    K = unit(r.normal(size=(40, 3))) * (2 * np.pi / size) * r.uniform(0.7, 1.4, (40, 1))
    return np.cos(P @ K.T + r.uniform(0, 2 * np.pi, 40)).sum(1) / np.sqrt(20)


def drape(net, P0, N0, rest, give, steps, start=None, ramp=0.5, bend=0.35, damp=0.90, press=2e-5, hold=None, over=1.45, seed=1, shake=4e-4, skin=None):
    """
    net: a Net on the body's skin; P0, N0: the skin's points and normals; rest: each edge's length in the leather; give: how
    deep (m) each point may go into the body; start: positions to begin with; ramp: share of the steps over which the rest
    lengths grow from the skin's own; bend: 0…1, how much of the displacement's roughness goes at a step; press: m a step the
    leather is pressed to the body; hold: 0 = free … 1 = pinned, per point; skin(P) → (distance, gradient) asked again now and then.
    """
    f4 = np.float32
    nb, ne, on = net.nb, net.ne, net.on
    L0 = np.linalg.norm(P0[net.E[:, 0]] - P0[net.E[:, 1]], axis=1)
    now = L0 if start is None else np.minimum(rest, np.maximum(L0, np.linalg.norm(start[net.E[:, 0]] - start[net.E[:, 1]], axis=1)))
    P = (P0 + N0 * (shake * noise(P0, 0.05, seed))[:, None] if start is None else start).astype(f4)
    A, n, g = P0.astype(f4), N0.astype(f4), give.astype(f4)
    off = np.zeros(len(P), f4)
    free = (1 - hold).astype(f4)[:, None] if hold is not None else f4(1)
    w = on / np.maximum(net.val, 1)[:, None].astype(f4)
    old = P.copy()
    up = max(1, int(steps * ramp))
    for k in range(steps):
        t = min(1.0, (k + 1) / up)
        r = (now + (rest - now) * t).astype(f4)
        Q = P + (P - old) * f4(damp if k < steps * 0.85 else 0.6)
        old = P
        d = Q[nb] - Q[:, None]
        l = np.sqrt(np.einsum('ijk,ijk->ij', d, d) + f4(1e-12))
        c = on * (1 - r[ne] / l) * f4(0.5)
        Q = Q + np.einsum('ij,ijk->ik', c * w, d) * f4(over * 2)
        D = Q - A
        lap = np.einsum('ij,ijk->ik', w, D[nb]) - D
        lap2 = np.einsum('ij,ijk->ik', w, lap[nb]) - lap
        Q = Q - lap2 * f4(bend * 0.5) - n * f4(press)
        h = np.einsum('ij,ij->i', Q - A, n) + off
        Q = Q + n * np.maximum(-g - h, 0)[:, None]
        P = A + (Q - A) * free if hold is not None else Q
        if skin is not None and k % 150 == 149:
            dist, G = skin(P.astype(float))
            A, n, off = P.copy(), G.astype(f4), dist.astype(f4)
            # the displacement that bends is told from the skin's own points again
            A = P0.astype(f4)
            off = (dist - np.einsum('ij,ij->i', P.astype(float) - P0, G)).astype(f4)
    return P.astype(float)

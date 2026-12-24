"""
The rider's leathers as one net with its maps (numpy only): the skin of rider_form.Figure with rider_suit's folds in it, charts
that unroll trunk, legs and arms along their (bent) middle lines, and the pictures worked out for every texel from the same
functions the net was cut from: colour panels, seams with their two rows of stitches, ribbed stretch panels, perforation, the
folds finer than the net, the light the valleys and the armpits lose.

  suit = Suit(fig, folds, cut)          cut: what the leathers look like (`Cut`)
  net = suit.net(step)                  → P, N, T; `suit.thinned` may put another one over it (Blender's decimation)
  mesh = suit.charted(P, T)             → vertices split along the charts' borders, uv, normals
  maps = suit.bake(mesh, sky)           → colour, normal, ORM (h, w, 3), row 0 = bottom
"""
import math
from concurrent.futures import ThreadPoolExecutor

import numpy as np

import cast as c
import nets
from rider_form import SPINE, ramp, unit, v3

TAU = 2 * math.pi
W, H = 2048, 1024
DENS = 868.0                                                                    # texels a metre
PAD = 5


class Bent:
    """a chart round a limb with a joint in it: metres round it (0 = out of the bend, + = outwards) and along its middle line"""

    def __init__(self, a, j, b, R, radii, reach=0.12, side=v3(1, 0, 0)):
        u1, u2 = unit(j - a), unit(b - j)
        w = math.acos(np.clip(u1 @ u2, -1, 1))
        d = min(R * math.tan(w / 2), 0.9 * min(np.linalg.norm(j - a), np.linalg.norm(b - j)))
        R = d / math.tan(w / 2)
        X = unit(np.cross(u1, u2))
        p1, m = j - u1 * d, unit(u2 - u1)
        O = j + m * R / math.cos(w / 2)
        t = np.linspace(0, w, 40)
        arc = O + (p1 - O) * np.cos(t)[:, None] + np.cross(X, p1 - O) * np.sin(t)[:, None]
        pts = np.concatenate([[a - u1 * reach], [a], arc, [b], [b + u2 * reach]])
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
        n = 400
        at = np.linspace(0, s[-1], n)
        self.C = np.stack([np.interp(at, s, pts[:, k]) for k in range(3)], 1)
        self.T = unit(np.gradient(self.C, axis=0))
        self.h = s[-1] / (n - 1)
        self.s0 = reach                                                        # (the way along counts from a)
        self.joint = s[1] - reach + np.linalg.norm(p1 - a) + R * w / 2
        self.F = np.cross(self.T, X)
        if self.F[np.argmin(np.linalg.norm(self.C - j, axis=1))] @ (u1 - u2) < 0:
            self.F = -self.F
        S = np.cross(self.T, self.F)
        self.S = S if (S @ side).mean() > 0 else -S
        self.radii = np.asarray(radii, float)
        k = np.linspace(-reach, s[-1] - reach, 400)
        speed = 1 + 0.45 * np.exp(-((k - self.joint) / (R * w / 2 + 0.02)) ** 2)
        self.k, self.v = k, np.concatenate([[0], np.cumsum((speed[1:] + speed[:-1]) / 2 * np.diff(k))])
        self.v -= np.interp(0, k, self.v)

    def at(self, P):
        """→ (metres round, metres along, bearing)"""
        i = np.empty(len(P), int)
        for a in range(0, len(P), 50000):
            Q = P[a:a + 50000]
            i[a:a + 50000] = (-2 * Q @ self.C.T + (self.C * self.C).sum(1)[None]).argmin(1)
        x = i + ((P - self.C[i]) * self.T[i]).sum(1) / self.h
        n = len(self.C)
        for _ in range(3):
            x = np.clip(x, 0, n - 1.001)
            k = x.astype(int)
            f = (x - k)[:, None]
            C, T = self.C[k] * (1 - f) + self.C[k + 1] * f, self.T[k] * (1 - f) + self.T[k + 1] * f
            x = x + np.clip(((P - C) * T).sum(1) / self.h * 0.7, -6, 6)
        d = P - C
        F, S = self.F[k] * (1 - f) + self.F[k + 1] * f, self.S[k] * (1 - f) + self.S[k + 1] * f
        b = np.arctan2((d * S).sum(1), (d * F).sum(1))
        s = np.clip(x, 0, n - 1) * self.h - self.s0
        return b * np.interp(s, self.radii[:, 0], self.radii[:, 1]), s, b

    def uv(self, x, s):
        return x, np.interp(s, self.k, self.v)

    def turn(self, s):
        """half a turn, in metres round"""
        return math.pi * np.interp(s, self.radii[:, 0], self.radii[:, 1])


class Straight:
    """the trunk's chart: metres round (0 = the middle of the back, + = left) and along the spine"""

    def __init__(self, fig):
        self.fig = fig
        self.radii = np.array([(-0.10, 0.125), (0.0, 0.140), (0.10, 0.132), (0.18, 0.122), (0.30, 0.135), (0.42, 0.140), (0.50, 0.118), (0.56, 0.085), (0.66, 0.066)])

    def at(self, P):
        s, x, y, _ = self.fig.spine_of(P)
        s = s * SPINE
        b = np.arctan2(x, y)
        return b * np.interp(s, self.radii[:, 0], self.radii[:, 1]), s, b

    def uv(self, x, s):
        return x, s

    def turn(self, s):
        return math.pi * np.interp(s, self.radii[:, 0], self.radii[:, 1])


# where the charts lie in the picture (metres): (left, bottom), the way along runs to the right; × −1: it runs to the left
PLACES = {('trunk', 0): (0.105, 0.580, 1), ('leg', 0): (0.800, 0.330, 1), ('leg', 1): (1.690, 0.880, -1), ('arm', 0): (1.745, 0.980, 1), ('arm', 1): (1.745, 0.615, 1)}


class Suit:
    def __init__(self, fig, folds, cut):
        self.fig, self.folds, self.cut = fig, folds, cut
        B = fig.bones
        self.charts = {'trunk': Straight(fig),
                       'leg': Bent(B.hip, B.knee, B.ankle, 0.110, [(-0.12, 0.092), (0.0, 0.094), (0.13, 0.090), (0.30, 0.074), (0.42, 0.066), (0.52, 0.060), (0.60, 0.062), (0.72, 0.050), (0.85, 0.044)]),
                       'arm': Bent(B.shoulder, B.elbow, B.wrist, 0.080, [(-0.12, 0.062), (0.0, 0.060), (0.12, 0.054), (0.28, 0.047), (0.36, 0.048), (0.44, 0.042), (0.56, 0.036)])}

    # ------------------------------------------------------------------ the net
    def surface(self, P):
        return self.fig.all(P) - self.folds.height(P)

    def net(self, step=0.009, gone=None):
        """gone(P): places the helmet, the gloves and the boots cover"""
        B = self.fig.bones
        pts = np.stack([B.hip, B.knee, B.ankle, B.shoulder, B.elbow, B.wrist, B.c7, B.at(-0.16)[0]])
        lo, hi = pts.min(0) - 0.17, pts.max(0) + 0.17
        lo[0] = -hi[0]
        P, N, T = nets.mesh(self.surface, lo, hi, step)
        if gone is not None:
            T = T[~gone(P[T].mean(1))]
            u = np.unique(T)
            no = np.full(len(P), -1)
            no[u] = np.arange(len(u))
            P, N, T = P[u], N[u], no[T]
        return P, N, T

    def settle(self, P, rounds=2):
        """points put back onto the skin → points, the net's own normals, the body's (without folds)"""
        f, e = self.surface, np.eye(3) * 0.0012
        grad = lambda g, P: np.stack([g(P + e[k]) - g(P - e[k]) for k in range(3)], -1) / 0.0024
        for _ in range(rounds):
            g = grad(f, P)
            P = P - np.clip(f(P), -0.004, 0.004)[:, None] * g / np.maximum((g * g).sum(1, keepdims=True), 0.2)
        return P, unit(grad(f, P)), unit(grad(self.fig.all, P))

    # ------------------------------------------------------------------ charts
    def part(self, P):
        """which part of the suit a place belongs to: 0 trunk, 1 leg, 2 arm"""
        Q = np.concatenate([np.abs(P[:, :1]), P[:, 1:]], 1)
        f = self.fig
        return np.stack([f.trunk(Q), f.leg(Q), np.minimum(f.arm(Q), f.cup(Q))], 1).argmin(1)

    def place(self, name, P, right):
        """points of one part, told on their own side → texel places (x, y) in metres of the picture"""
        ch = self.charts[name]
        Q = P if name == 'trunk' else np.concatenate([np.where(right, -P[:, 0], P[:, 0])[:, None], P[:, 1:]], 1)
        x, s, b = ch.at(Q)
        return ch, x, s, b

    def charted(self, P, N, NS, T):
        mid = P[T].mean(1)
        part = self.part(mid)
        right = mid[:, 0] < 0
        out = []
        for name, k in (('trunk', 0), ('leg', 1), ('arm', 2)):
            for side in ((0,) if name == 'trunk' else (0, 1)):
                t = T[(part == k) & (True if name == 'trunk' else right == bool(side))]
                if not len(t):
                    continue
                u, inv = np.unique(t, return_inverse=True)
                t = inv.reshape(-1, 3)
                ch, x, s, b = self.place(name, P[u], bool(side))
                turn = 2 * ch.turn(s)
                # a triangle across the cut at the back of the chart: its corners on the far side are taken one turn on
                X = x[t]
                far = X - X[:, :1]
                shift = np.where(far > turn[t] / 2, -1, np.where(far < -turn[t] / 2, 1, 0))
                key = t * 3 + shift + 1
                w, inv = np.unique(key, return_inverse=True)
                vi, sh = w // 3, w % 3 - 1
                U, V = ch.uv(x[vi] + sh * turn[vi], s[vi])
                ox, oy, way = PLACES[(name, side)]
                uv = np.stack([(ox + way * V) * DENS / W, (oy + way * U) * DENS / H], 1)
                t = inv.reshape(-1, 3)
                out.append(dict(P=P[u][vi], N=N[u][vi], NS=NS[u][vi], T=t, uv=uv, part=name, side=side))
                if uv.min() < 0 or uv.max() > 1:
                    print('SUIT', name, side, 'leaves its picture: %s … %s' % (np.round(uv.min(0), 3), np.round(uv.max(0), 3)))
        return out

    # ------------------------------------------------------------------ the pictures
    def bake(self, charts, sky=None, threads=4):
        """sky(P, N) → share of the sky's light at points"""
        rgb, orm, nrm = np.zeros((H, W, 3), np.float32), np.zeros((H, W, 3), np.float32), np.zeros((H, W, 3), np.float32)
        nrm[:] = (0.5, 0.5, 1)
        orm[:] = (1, 0.5, 0)
        done = np.zeros((H, W), bool)
        cover = np.zeros((H, W), np.int16)
        for ch in charts:
            y, x, tri, bary = raster(ch['uv'], ch['T'])
            cover[y, x] += 1
            t = ch['T'][tri]
            mix = lambda A: (A[t] * bary[..., None]).sum(1)
            P, N, NS = mix(ch['P']), unit(mix(ch['N'])), unit(mix(ch['NS']))
            sk_ = mix(ch['sky'][:, None])[:, 0] if ch.get('sky') is not None else np.ones(len(P))
            # the frame three.js makes of the texture's own directions
            A, B_, C = (ch['P'][ch['T'][:, k]] for k in range(3))
            a, b, d = (ch['uv'][ch['T'][:, k]] for k in range(3))
            e1, e2, d1, d2 = B_ - A, C - A, b - a, d - a
            det = d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]
            n = np.cross(e1, e2)
            n2 = np.maximum((n * n).sum(1), 1e-30)[:, None]
            g1, g2 = np.cross(e2, n) / n2, np.cross(n, e1) / n2                 # gradients of the two edge shares in the plane
            gu, gv = g1 * d1[:, :1] + g2 * d2[:, :1], g1 * d1[:, 1:] + g2 * d2[:, 1:]
            k = 1 / np.maximum(np.maximum(np.linalg.norm(gu, axis=1), np.linalg.norm(gv, axis=1)), 1e-12)[:, None]
            Tt, Bt = gu * k, gv * k
            size = 60000
            jobs = [slice(i, i + size) for i in range(0, len(P), size)]

            def work(j):
                p, m = P[j], NS[j]
                e = 0.00035
                # height and look at the place, the height a hair beside it in the two directions of the skin
                t1 = unit(np.cross(m, np.where(np.abs(m[:, 1:2]) < 0.9, v3(0, 1, 0), v3(1, 0, 0))))
                t2 = np.cross(m, t1)
                h0, look = self.cut.height(self, ch, p, True)
                f0 = self.folds.height(p)
                hs = [self.cut.height(self, ch, p + d_ * e, False)[0] + self.folds.height(p + d_ * e) for d_ in (t1, t2)]
                n_ = unit(m - t1 * ((hs[0] - h0 - f0) / e)[:, None] - t2 * ((hs[1] - h0 - f0) / e)[:, None])
                M = np.stack([Tt[tri[j]], Bt[tri[j]], N[j]], 2)
                q = np.linalg.solve(M, n_[..., None])[..., 0]
                q[:, 2] = np.maximum(q[:, 2], 0.12)
                return unit(q), f0 + h0, look

            with ThreadPoolExecutor(threads) as ex:
                parts = list(ex.map(work, jobs))
            q, h, look = (np.concatenate(v) for v in zip(*parts))
            nrm[y, x] = q * 0.5 + 0.5
            hm = np.full((H, W), np.nan, np.float32)
            hm[y, x] = h
            low = sunk(hm, 9)[y, x] + 0.6 * sunk(hm, 3)[y, x]
            shade = np.clip(1 - low / 0.0042, 0.25, 1.0)
            light = np.clip(sk_, 0.05, 1) * shade
            rgb[y, x] = np.clip(look[:, :3] * (0.72 + 0.28 * shade)[:, None], 0, 1)
            orm[y, x] = np.stack([light, look[:, 3], look[:, 4]], 1)
            done[y, x] = True
        twice = int((cover > 1).sum())
        print('SUIT %.1f %% of the picture used, %d texels twice' % (100 * done.mean(), twice), flush=True)
        for A in (rgb, orm, nrm):
            spread(A, done.copy(), PAD)
        return rgb, nrm, orm


def raster(uv, T):
    """the texels whose middles lie in the triangles → (row, column, triangle, shares)"""
    p = uv[T] * (W, H) - 0.5
    lo, hi = np.floor(p.min(1)).astype(int), np.ceil(p.max(1)).astype(int)
    size = (hi - lo).max(1) + 1
    out = []
    for a, b in ((0, 8), (8, 14), (14, 22), (22, 36), (36, 64), (64, 140), (140, 400)):
        k = np.nonzero((size > a) & (size <= b))[0]
        for q in range(0, len(k), max(1, 4000000 // (b * b))):
            i = k[q:q + max(1, 4000000 // (b * b))]
            g = np.arange(b)
            X, Y = lo[i, 0][:, None, None] + g[None, None], lo[i, 1][:, None, None] + g[None, :, None]
            A, B, C = p[i, 0], p[i, 1], p[i, 2]
            d = (B[:, 1] - C[:, 1]) * (A[:, 0] - C[:, 0]) + (C[:, 0] - B[:, 0]) * (A[:, 1] - C[:, 1])
            d = np.where(np.abs(d) < 1e-12, 1e-12, d)
            s = lambda v: v[:, None, None]
            l1 = (s(B[:, 1] - C[:, 1]) * (X - s(C[:, 0])) + s(C[:, 0] - B[:, 0]) * (Y - s(C[:, 1]))) / s(d)
            l2 = (s(C[:, 1] - A[:, 1]) * (X - s(C[:, 0])) + s(A[:, 0] - C[:, 0]) * (Y - s(C[:, 1]))) / s(d)
            l3 = 1 - l1 - l2
            ok = (l1 >= -1e-6) & (l2 >= -1e-6) & (l3 >= -1e-6)
            n, r, m = np.nonzero(ok)
            X, Y = np.broadcast_to(X, ok.shape)[ok], np.broadcast_to(Y, ok.shape)[ok]
            keep = (X >= 0) & (Y >= 0) & (X < W) & (Y < H)
            out.append((Y[keep], X[keep], i[n[keep]], np.stack([l1[ok], l2[ok], l3[ok]], 1)[keep]))
    y, x, t, b = (np.concatenate(v) for v in zip(*out))
    _, first = np.unique(y.astype(np.int64) * W + x, return_index=True)
    return y[first], x[first], t[first], b[first]


def box(a, r):
    """a running mean over 2 r + 1 texels both ways"""
    for ax in (0, 1):
        q = np.cumsum(np.pad(a, [(r + 1, r) if k == ax else (0, 0) for k in (0, 1)]), axis=ax, dtype=np.float64)
        a = (np.take(q, np.arange(2 * r + 1, q.shape[ax]), ax) - np.take(q, np.arange(0, q.shape[ax] - 2 * r - 1), ax)) / (2 * r + 1)
    return a


def sunk(h, r):
    """how far a texel lies under its neighbourhood's middle height"""
    on = ~np.isnan(h)
    v = np.where(on, h, 0.0).astype(np.float64)
    w = box(box(on.astype(np.float64), r), r)
    return np.maximum(np.where(on, box(box(v, r), r) / np.maximum(w, 1e-6) - v, 0.0), 0.0)


def spread(A, on, n):
    """the used texels' values carried on into the empty ones around them"""
    for _ in range(n):
        s, k = np.zeros_like(A), np.zeros(on.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            m = np.roll(on, (dy, dx), (0, 1))
            s += np.where(m[..., None], np.roll(A, (dy, dx), (0, 1)), 0)
            k += m
        new = ~on & (k > 0)
        A[new] = s[new] / k[new][:, None]
        on |= new

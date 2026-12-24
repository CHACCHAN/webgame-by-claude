"""
The rider's leathers as one net with its maps (numpy only): the skin of rider_form.Figure with rider_suit's folds in it, charts
that unroll trunk, legs and arms along their (bent) middle lines, and the pictures worked out for every texel from the same
functions the net was cut from: colour panels, seams with their two rows of stitches, ribbed stretch panels, perforation, the
folds finer than the net, the light the valleys and the armpits lose.

  suit = Suit(fig, folds, cut)          cut: what the leathers look like (`Cut`)
  net = suit.net(step)                  → P, N, T; `suit.thinned` may put another one over it (Blender's decimation)
  mesh = suit.charted(P, N, T)          → cut along the seams between trunk, legs and arms: vertices, uv, normals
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
PLACES = {('trunk', 0): (0.105, 0.580, 1), ('leg', 0): (0.800, 0.330, 1), ('leg', 1): (1.690, 0.868, -1), ('arm', 0): (1.765, 0.980, 1), ('arm', 1): (1.765, 0.612, 1)}
# what the trunk's chart draws out more than DRAWN times (the shoulders before and behind the armhole, the seat) is laid flat along
# the nearest of these directions (told for the left side) into the free corner FREE of the picture
FLAT = ((0.137, 0.500, 0.855), (0.575, 0.792, -0.206), (-0.308, -0.749, 0.587), (0.052, -0.727, -0.685))
SEAT = (0.0, -0.314, -0.949)
FREE, DRAWN = (1.435, 0.010, 2.350, 0.415), 1.7


class Suit:
    # the share of the folds' height that is in the net itself: its triangles are half a fold wide, and a fold in full height
    # on so few of them looks crumpled; the light on it comes from the picture, which has all of it
    IN_NET = 0.62

    def __init__(self, fig, folds, cut):
        self.fig, self.folds, self.cut = fig, folds, cut
        B = fig.bones
        self.charts = {'trunk': Straight(fig),
                       'leg': Bent(B.hip, B.knee, B.ankle, 0.110, [(-0.12, 0.092), (0.0, 0.094), (0.13, 0.090), (0.30, 0.074), (0.42, 0.066), (0.52, 0.060), (0.60, 0.062), (0.72, 0.050), (0.85, 0.044)]),
                       'arm': Bent(B.shoulder, B.elbow, B.wrist, 0.080, [(-0.12, 0.062), (0.0, 0.060), (0.12, 0.054), (0.28, 0.047), (0.36, 0.048), (0.44, 0.042), (0.56, 0.036)])}

    # ------------------------------------------------------------------ the net
    def surface(self, P):
        return self.fig.all(P) - self.IN_NET * self.folds.height(P)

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
    def between(self, P):
        """< 0 on the trunk, > 0 on a limb; < 0 on a leg, > 0 on an arm"""
        Q = np.concatenate([np.abs(P[:, :1]), P[:, 1:]], 1)
        f = self.fig
        leg, arm = f.leg(Q), np.minimum(f.arm(Q), f.cup(Q))
        return f.trunk(Q) - np.minimum(leg, arm), leg - arm

    def cut_up(self, P, N, T):
        """the net cut along the seams between its parts, so that a border is the seam's line and not the triangles' zigzag
        → (name, side, (P, N, T)) for every part"""
        trunk, limbs = c.split((P, N, T), lambda P: self.between(P)[0], snap=0.3)
        legs, arms = c.split(limbs, lambda P: self.between(P)[1])
        out = [('trunk', 0, trunk)]
        for name, p in (('leg', legs), ('arm', arms)):
            right, left = c.split(p, lambda P: P[:, 0])
            out += [(name, 0, left), (name, 1, right)]
        return out

    def place(self, name, P, right):
        """points of one part, told on their own side → texel places (x, y) in metres of the picture"""
        ch = self.charts[name]
        Q = P if name == 'trunk' else np.concatenate([np.where(right, -P[:, 0], P[:, 0])[:, None], P[:, 1:]], 1)
        x, s, b = ch.at(Q)
        return ch, x, s, b

    def charted(self, P, N, T):
        out = []
        for name, side, (p, _, t) in self.cut_up(P, N, T):
            if not len(t):
                continue
            p, n, ns = self.settle(p, 1)
            ch, x, s, b = self.place(name, p, bool(side))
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
            q = dict(P=p[vi], N=n[vi], NS=ns[vi], T=inv.reshape(-1, 3), uv=uv, part=name, side=side)
            out += [q] if name != 'trunk' else self.flattened(q)
            if uv.min() < 0 or uv.max() > 1:
                print('SUIT', name, side, 'leaves its picture: %s … %s' % (np.round(uv.min(0), 3), np.round(uv.max(0), 3)))
        return out

    def flattened(self, q):
        """the trunk's chart → what stays of it, and its drawn-out places as flat pieces of their own"""
        P, T = q['P'], q['T']
        A = P[T]
        n = np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0])
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-15)
        mid = A.mean(1)
        wide = drawn(A, q['uv'][T] * (W, H) / DENS)
        ways = [(unit(v3(*d) * (s, 1, 1)), s) for d in FLAT for s in (1, -1)] + [(unit(v3(*SEAT)), 0)]
        up = self.fig.spine_of(mid)[0]
        k = np.stack([(n @ d) - 2.0 * ((np.sign(mid[:, 0]) != s) | (up < 0.60) if s else (up > 0.12)) for d, s in ways], 1)
        best = k.argmax(1)
        label = np.where((wide > DRAWN) & (1 / np.maximum(k.max(1), 1e-3) < wide), best, -1)
        # single triangles go with their neighbours
        E = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), axis=1)
        o = np.lexsort(E.T)
        same = (E[o][1:] == E[o][:-1]).all(1)
        a, b = o[:-1][same] % len(T), o[1:][same] % len(T)
        for _ in range(4):
            votes = np.zeros((len(T), len(ways) + 1), int)
            np.add.at(votes, (a, label[b]), 1)
            np.add.at(votes, (b, label[a]), 1)
            top = votes.argmax(1)
            label = np.where(votes.max(1) >= 2, np.where(top == len(ways), -1, top), label)
        pieces, sizes = [], []
        for i, (d, s) in enumerate(ways):
            t = T[label == i]
            if not len(t):
                continue
            u, inv = np.unique(t, return_inverse=True)
            e = unit(np.cross(v3(0, 1, 0), d))
            m = np.stack([P[u] @ e, P[u] @ np.cross(d, e)], 1)
            if np.ptp(m[:, 1]) > np.ptp(m[:, 0]):
                m = np.stack([m[:, 1], -m[:, 0]], 1)
            m -= m.min(0)
            pieces.append((u, inv.reshape(-1, 3), m))
            sizes.append(m.max(0))
        for size in (1.0, 0.94, 0.88, 0.82, 0.76, 0.70, 0.60, 0.50):
            at = shelves([m * size for m in sizes], FREE)
            if at is not None:
                break
        else:
            raise ValueError('the flat pieces of the suit do not fit')
        print('SUIT %d flat pieces at %.2f of the size' % (len(pieces), size))
        out = []
        for (u, t, m), o in zip(pieces, at):
            out.append(dict(P=P[u], N=q['N'][u], NS=q['NS'][u], T=t, uv=(m * size + o) * DENS / (W, H), part='trunk', side=0))
        t = T[label == -1]
        u, inv = np.unique(t, return_inverse=True)
        return [dict(P=P[u], N=q['N'][u], NS=q['NS'][u], T=inv.reshape(-1, 3), uv=q['uv'][u], part='trunk', side=0)] + out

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
        out = []
        for A in (rgb, nrm, orm):
            on = done.copy()
            spread(A, on, PAD)
            out.append(filled(A, on))
        return out


def drawn(A, B):
    """how many times longer a triangle's skin A (n, 3, 3) is than its picture B (n, 3, 2), in the direction where it is most"""
    e1, e2, d1, d2 = A[:, 1] - A[:, 0], A[:, 2] - A[:, 0], B[:, 1] - B[:, 0], B[:, 2] - B[:, 0]
    n = np.cross(e1, e2)
    L = np.maximum(np.linalg.norm(e1, axis=1), 1e-12)
    X = e1 / L[:, None]
    Y = np.cross(n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-18), X)
    J = np.stack([np.stack([L, (e2 * X).sum(1)], 1), np.stack([0 * L, (e2 * Y).sum(1)], 1)], 1)
    D = np.stack([d1, d2], 2)
    D[np.abs(np.linalg.det(D)) < 1e-12] = np.eye(2) * 1e-6
    return np.linalg.svd(J @ np.linalg.inv(D), compute_uv=False)[:, 0]


def shelves(sizes, box, gap=0.009):
    """places for rectangles in a box (x0, y0, x1, y1), the highest first, row by row; None: no room"""
    x, y, row, at = box[0], box[1], 0.0, [None] * len(sizes)
    for i in sorted(range(len(sizes)), key=lambda i: -sizes[i][1]):
        w, h = sizes[i]
        if x + w > box[2]:
            x, y, row = box[0], y + row + gap, 0.0
        if y + h > box[3] or x + w > box[2]:
            return None
        at[i], x, row = np.array([x, y]), x + w + gap, max(row, h)
    return at


def filled(A, on):
    """the unused texels take the mean of the used ones around them: a dark ground would show at the borders from afar"""
    A, w = A * on[..., None], on.astype(np.float32)[..., None]
    low = []
    a, k = A.copy(), w
    while min(a.shape[:2]) > 1:
        low.append((a, k))
        a, k = (np.add.reduceat(np.add.reduceat(m, np.arange(0, m.shape[0], 2), 0), np.arange(0, m.shape[1], 2), 1) for m in (a * 1.0, k))
    a = a / np.maximum(k, 1e-6)
    for b, k in low[::-1]:
        up = np.repeat(np.repeat(a, 2, 0), 2, 1)[:b.shape[0], :b.shape[1]]
        a = np.where(k > 0, b / np.maximum(k, 1e-6), up)
    return a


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

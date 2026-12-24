"""
The rider's one-piece racing leathers (numpy only): how the leather lies on rider_form's body.

`Folds(fig).height(P)`: metres the leather stands off the smooth body at the body's points P. Bunched leather falls into
rolls with round crests and tight valleys that fan out from the joint they are bent about, wander, run into one another and
end; where it is pulled there are a few long, shallow drags. Told for the left side; the right side has the same places with
other dice: worn leather is not a mirror image. The heights are exact at any scale: the game's net takes them at its points,
the normal map at every texel.
"""
import numpy as np

from rider_form import ramp, unit, v3


def noise(P, size, seed, waves=24):
    """a smooth value of about ±1: a few dozen plane waves of about `size` from crest to crest"""
    r = np.random.RandomState(seed)
    K = unit(r.normal(size=(waves, 3))) * (2 * np.pi / size) * r.uniform(0.7, 1.4, (waves, 1))
    return np.cos(P @ K.T + r.uniform(0, 2 * np.pi, waves)).sum(-1) / np.sqrt(waves / 2)


class Fan:
    """
    The folds on the inside of a bent joint: they radiate from a line through `pivot` along the axis the joint bends about.
    a, b: from the joint along the two limbs; wave: from crest to crest (m) at `reach` from the pivot; amp: the crests' height;
    near, far: distances from the pivot between which they stand; open: how far (share of the half angle between the limbs)
    they go beyond the limbs' own lines; side: how far along the axis.
    """

    def __init__(self, pivot, a, b, amp, wave, reach, near, far, open=1.0, side=0.09, forks=2, soft=0.42, mid=0.0):
        self.o, self.amp, self.wave, self.reach, self.near, self.far, self.side, self.forks, self.soft, self.mid = pivot, amp, wave, reach, near, far, side, forks, soft, mid
        a, b = unit(a), unit(b)
        self.i = unit(a + b)
        self.x = unit(np.cross(a, b))
        self.j = np.cross(self.x, self.i)
        self.half = float(np.arccos(np.clip(a @ b, -1, 1))) / 2 * open

    def __call__(self, P, seed):
        """→ height, how much of a say it has there"""
        V = P - self.o
        u, v, q = V @ self.i, V @ self.j, V @ self.x
        rho, phi = np.hypot(u, v), np.arctan2(v, u)
        on = (rho > self.near * 0.6) & (rho < self.far) & (np.abs(phi) < self.half * 1.12)
        out, say = np.zeros(len(P)), np.zeros(len(P))
        if on.any():
            out[on], say[on] = self._folds(P[on], u[on], v[on], q[on], rho[on], phi[on], seed)
        return out, say

    def _folds(self, P, u, v, q, rho, phi, seed):
        s = self.reach * phi
        r = np.random.RandomState(seed)
        turn = 2 * np.pi * s / self.wave + r.uniform(0, 6.28) + 1.1 * noise(P, 0.10, seed + 1) + 0.35 * noise(P, 0.04, seed + 2)
        for _ in range(self.forks):                                      # two rolls run into one
            turn = turn + r.choice((-1, 1)) * np.arctan2(q - r.uniform(-0.6, 0.6) * self.side, s - r.uniform(-0.7, 0.7) * self.reach * self.half)
        say = ramp(self.near * 0.6, self.near * 1.5, rho) * (1 - ramp(self.far * 0.72, self.far, rho))
        say = say * ramp(self.half * 1.12, self.half * 0.72, np.abs(phi)) * (1 - ramp(0.55, 1.0, np.abs(q - self.mid) / self.side) * 0.75)
        return self.amp * (1 + 0.45 * noise(P, 0.075, seed + 3)) * say * ((0.5 + 0.5 * np.cos(turn)) ** self.soft - 0.42), say


class Drag:
    """long shallow ridges side by side from a to b: pulled leather. n of them, `apart` m, the way `across`"""

    def __init__(self, a, b, across, amp=0.0022, n=3, apart=0.030, wide=0.011):
        self.a, self.L, self.u = a, float(np.linalg.norm(b - a)), unit(b - a)
        self.c = unit(across - self.u * (across @ self.u))
        self.d = np.cross(self.u, self.c)
        self.amp, self.n, self.apart, self.wide = amp, n, apart, wide

    def __call__(self, P, seed):
        V = P - self.a
        t, c = V @ self.u / self.L, V @ self.c
        on = (t > -0.12) & (t < 1.12) & (np.abs(c) < self.n * self.apart)
        out = np.zeros(len(P))
        if on.any():
            out[on] = self._ridges(P[on], seed)
        return out, np.zeros(len(P))

    def _ridges(self, P, seed):
        r = np.random.RandomState(seed)
        V = P - self.a
        t, c, d = V @ self.u / self.L, V @ self.c, V @ self.d
        out = 0
        for k in range(self.n):
            at = (k - (self.n - 1) / 2) * self.apart * r.uniform(0.7, 1.3) + r.uniform(-0.2, 0.2) * self.apart
            t0, t1 = r.uniform(-0.05, 0.25), r.uniform(0.7, 1.05)
            bow = r.uniform(-0.25, 0.25) * self.apart + r.uniform(-0.6, 0.6) * self.apart * (t - 0.5)
            w = self.wide * r.uniform(0.8, 1.35) * (1 + 0.5 * np.clip(t, 0, 1))
            g = np.exp(-((c - at - bow * 4 * t * (1 - t)) / w) ** 2)
            out = out + r.uniform(0.6, 1.0) * g * ramp(t0 - 0.05, t0 + 0.25, t) * (1 - ramp(t1 - 0.35, t1 + 0.05, t))
        return self.amp * out * np.exp(-(np.maximum(np.abs(d) - 0.05, 0) / 0.03) ** 2)


class Folds:
    def __init__(self, fig, seed=5):
        B = fig.bones
        self.seed = seed
        x = v3(1, 0, 0)
        c7, up, back = B.at(1.0)
        s3, u3, b3 = B.at(0.30)
        s6, u6, b6 = B.at(0.62)
        s0, u0, b0 = B.at(0.0)
        w1, w2, u1, u2 = fig.w1, fig.w2, fig.u1, fig.u2
        out = B.shoulder + unit(x * 0.8 + back * 0.5) * 0.05
        self.parts = [
            # bent joints
            Fan(B.elbow + fig.tip * 0.012, -w1, w2, 0.0085, 0.027, 0.085, 0.030, 0.165, 1.05, 0.060, 2),
            Fan(B.knee + fig.kneecap * 0.010, -u1, u2, 0.0100, 0.036, 0.155, 0.070, 0.270, 1.25, 0.080, 3),
            Fan(B.hip - u0 * 0.01, u1, u0, 0.0080, 0.038, 0.120, 0.050, 0.200, 0.95, 0.085, 2),
            Fan(B.shoulder + back * 0.02, w1, -up * 0.8 - x * 0.5, 0.0048, 0.037, 0.100, 0.055, 0.190, 1.10, 0.110, 2),
            Fan(B.shoulder + back * 0.01, w1, -x * 0.9 - back * 0.25 - up * 0.2, 0.0048, 0.036, 0.090, 0.050, 0.160, 1.05, 0.110, 2),
            Fan(v3(0, 0, 0) + s3 + b3 * 0.075, u6, -u0, 0.0060, 0.040, 0.170, 0.105, 0.300, 0.80, 0.200, 3, 0.55),
            # rings: over the boot, over the glove, under the shoulder's armour
            Fan(B.ankle - u2 * 0.215 + fig.kneecap * 0.30, -u2 * 0.35 - fig.kneecap, u2 * 0.35 - fig.kneecap, 0.0045, 0.030, 0.30, 0.10, 0.50, 0.75, 0.10, 2, 0.5),
            Fan(B.wrist - w2 * 0.075 + fig.tip * 0.25, -w2 * 0.35 - fig.tip, w2 * 0.35 - fig.tip, 0.0035, 0.024, 0.25, 0.10, 0.40, 0.65, 0.08, 2, 0.5),
            Fan(B.shoulder + w1 * 0.115 - x * 0.22, x - w1 * 0.32, x + w1 * 0.32, 0.0030, 0.030, 0.25, 0.12, 0.40, 0.80, 0.10, 2, 0.6),
            # pulled leather
            Drag(B.shoulder - up * 0.075 - back * 0.02 - x * 0.01, s6 + b6 * 0.09 + x * 0.075 + u6 * 0.05, u6, 0.0026, 3, 0.034, 0.010),
            Drag(B.hip + x * 0.09 + b0 * 0.02 - u0 * 0.01, s0 + b0 * 0.05 - u0 * 0.11 + x * 0.02, u0, 0.0022, 3, 0.036, 0.012),
            Drag(B.hip + u1 * 0.10 + x * 0.05, B.knee - u1 * 0.10 + x * 0.06, np.cross(u1, x), 0.0020, 2, 0.050, 0.016),
            Drag(B.elbow + w2 * 0.05 + x * 0.045, B.wrist - w2 * 0.05 + fig.tip * 0.03, fig.tip, 0.0020, 2, 0.030, 0.009),
            Drag(out + w1 * 0.05, B.elbow - w1 * 0.05 + fig.tip * 0.03, np.cross(w1, x), 0.0018, 2, 0.036, 0.012),
            Drag(s0 + b0 * 0.11 + u0 * 0.07 + x * 0.02, B.hip + x * 0.085 + u0 * 0.085, u0, 0.0020, 3, 0.026, 0.009),
        ]
        self.fig = fig

    def height(self, P):
        P = np.asarray(P, float)
        m = np.where(P[..., :1] < 0, -1.0, 1.0)
        Q = P * np.concatenate([m, np.ones_like(m), np.ones_like(m)], -1)
        left = P[..., 0] >= 0
        h = 0.0006 * noise(P, 0.095, self.seed) + 0.00004 * noise(P, 0.022, self.seed + 1, 40)
        for side, on in ((0, left), (1, ~left)):
            if on.any():
                q = Q[on]
                g, w = np.zeros(len(q)), np.zeros(len(q))
                for k, p in enumerate(self.parts):
                    a, b = p(q, self.seed + 31 * k + 1009 * side)
                    g += a
                    w += b
                g = g / np.maximum(w, 1.0)
                h[on] += g * ramp(0.0, 0.03, np.abs(q[..., 0]))          # the two sides' dice meet in the middle
        return h


# ---------------------------------------------------------------------------------------------------- how the suit is cut

MAIN, LIGHT, ACCENT, CLOTH, RIBS, HOOK = range(6)


class Layers:
    """panels laid over one another: which one a place shows, how far the nearest seam in sight is"""

    def __init__(self, n):
        self.k, self.seam, self.rib, self.dots = np.zeros(n, int), np.full(n, 0.5), np.zeros(n), np.zeros(n, bool)
        self.ribbed = np.zeros(n, bool)

    def patch(self, d, label, rib=None, dots=False):
        """d: the distance from its edge (m, negative inside)"""
        on = d < 0
        self.k[on] = label
        self.seam = np.where(on, -d, np.minimum(self.seam, d))
        self.ribbed[on], self.dots[on] = rib is not None, dots
        if rib is not None:
            self.rib[on] = rib[on]
        return self

    def line(self, d):
        self.seam = np.minimum(self.seam, np.abs(d))
        return self


def weave(P, size=0.0048):
    """the stretch cloth's knit, told in space: as fine where a chart is drawn out as anywhere else"""
    a, b, c = np.cos(2 * np.pi / size * P).T
    return 0.00016 * (a * b + b * c + c * a)


def _poly(u, v, pts):
    from cast import flat2
    return flat2(u, v, pts)


def _oval(u, v, c, r):
    a, b = (u - c[0]) / r[0], (v - c[1]) / r[1]
    q = np.hypot(a, b)
    return (q - 1) * min(r)


def _between(s, a, b):
    return np.maximum(a - s, s - b)


class Cut:
    """
    The panels of a one-piece racing suit: colours main, light, accent (hex); everything else follows. `height` gives how far
    a place stands off the leather (m: seams, stitches, pleats, holes) and what it looks like (colour, roughness, metalness).
    """

    def __init__(self, main, light, accent, cloth='#16171a', ribs='#121316', hook='#0c0c0d', thread='#8d9096', seed=3):
        rgb = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
        self.colour = np.stack([rgb(q) for q in (main, light, accent, cloth, ribs, hook)])
        self.rough = np.array([0.47, 0.50, 0.48, 0.86, 0.60, 0.92])
        self.thread, self.seed = rgb(thread), seed

    # -- the panels, over (metres round, metres along); the trunk from the hips up, legs and arms from their joints down
    def trunk(self, L, x, s, b, r):
        a = np.abs(x)
        L.patch(_poly(a, s, [(0.168, 0.00), (0.31, 0.00), (0.31, 0.37), (0.225, 0.385), (0.186, 0.27)]), CLOTH)
        L.patch(_poly(a, s, [(-0.3, 0.012), (0.094, 0.012), (0.101, 0.16), (0.116, 0.30), (0.118, 0.395), (-0.3, 0.395)]), MAIN, dots=False)
        L.patch(np.maximum(a - 0.080, _between(s, 0.034, 0.128)), RIBS, rib=s / 0.0135)
        L.patch(_poly(a, s, [(0.0915, 0.012), (0.1035, 0.012), (0.111, 0.16), (0.126, 0.30), (0.127, 0.41), (0.1135, 0.41), (0.1130, 0.30), (0.0985, 0.16)]), LIGHT)
        L.patch(0.398 + 0.030 * np.minimum(a / 0.16, 1.4) - s, LIGHT)
        L.patch(np.maximum(0.428 + 0.030 * np.minimum(a / 0.16, 1.4) - s, s - (0.452 + 0.030 * np.minimum(a / 0.16, 1.4))), ACCENT)
        wide = 0.082 - 0.020 * ramp(0.39, 0.60, s)
        q = np.hypot(np.maximum(a - wide + 0.03, 0), np.maximum(np.abs(s - 0.490) - 0.100, 0)) - 0.03
        L.patch(q, MAIN)
        L.patch(np.maximum(a - 0.021, np.abs(s - 0.490) - 0.128), LIGHT)
        L.patch(0.553 - s, CLOTH)
        return L

    def leg(self, L, x, s, b, r):
        t = np.abs(b)
        L.patch(np.maximum((2.20 - t) * r, _between(s, 0.300, 0.640)), CLOTH, rib=None)
        L.patch(np.maximum(np.maximum(b + 0.95, -2.55 - b) * r, s - 0.27), CLOTH)
        L.patch(_poly(x, s, [(0.052, -0.06), (0.185, -0.06), (0.176, 0.20), (0.128, 0.335), (0.074, 0.305), (0.056, 0.17)]), LIGHT)
        L.patch(_poly(x, s, [(0.090, -0.06), (0.130, -0.06), (0.122, 0.21), (0.103, 0.268), (0.090, 0.21)]), ACCENT)
        L.patch(np.maximum(np.abs(x) - 0.069, _between(s, 0.268, 0.352)), RIBS, rib=s / 0.0140)
        L.patch(_oval(x, s, (0.006, 0.448), (0.080, 0.090)), MAIN)
        L.patch(_oval(x, s, (0.040, 0.462), (0.046, 0.056)), HOOK)
        L.patch(_poly(x, s, [(0.012, 0.565), (0.098, 0.555), (0.088, 0.80), (0.026, 0.80)]), LIGHT)
        L.patch(_poly(x, s, [(0.040, 0.560), (0.066, 0.558), (0.062, 0.80), (0.048, 0.80)]), ACCENT)
        L.line(np.where(_between(s, 0.62, 0.90) < 0, (b + 1.95) * r, 0.5))
        return L

    def arm(self, L, x, s, b, r):
        t = np.abs(b)
        L.patch(np.maximum((2.05 - t) * r, _between(s, 0.055, 0.470)), CLOTH)
        L.patch(np.maximum((t - 2.05) * r, _between(s, 0.082, 0.178)), LIGHT)
        L.patch(np.maximum((t - 2.05) * r, _between(s, 0.112, 0.146)), ACCENT)
        L.patch(np.maximum(np.abs(x) - 0.054, _between(s, 0.196, 0.262)), RIBS, rib=s / 0.0130)
        L.patch(_oval(x, s, (0.0, 0.338), (0.055, 0.072)), MAIN)
        L.patch(_poly(x, s, [(-0.030, 0.425), (0.030, 0.425), (0.024, 0.62), (-0.022, 0.62)]), LIGHT)
        L.patch(_poly(x, s, [(-0.010, 0.425), (0.010, 0.425), (0.008, 0.62), (-0.008, 0.62)]), ACCENT)
        L.line(s - 0.018)
        return L

    def height(self, suit, ch, P, full):
        part, side = ch['part'], bool(ch['side'])
        chart, x, s, b = suit.place(part, P, side)
        r = chart.turn(s) / np.pi
        L = getattr(self, part)(Layers(len(P)), x, s, b, r)
        # where two parts are sewn together
        Q = np.concatenate([np.abs(P[:, :1]), P[:, 1:]], 1)
        f = suit.fig
        d = np.sort(np.stack([f.trunk(Q), f.leg(Q), np.minimum(f.arm(Q), f.cup(Q))], 1), axis=1)
        L.line((d[:, 1] - d[:, 0]) * 0.75)
        e = L.seam
        h = -0.0013 * np.exp(-(e / 0.0013) ** 2) + 0.0006 * ramp(0.0, 0.004, e) * (1 - ramp(0.004, 0.011, e))
        run = (x + s) / 0.0048
        stitch = np.maximum(np.exp(-((e - 0.0038) / 0.0007) ** 2), 0.8 * np.exp(-((e - 0.0066) / 0.0007) ** 2)) * (np.cos(2 * np.pi * run) > -0.45)
        stitch = np.where(L.k == HOOK, 0, stitch)
        h = h + 0.0005 * stitch
        pleat = np.abs(np.cos(np.pi * L.rib)) ** 0.55
        h = h + np.where(L.ribbed, 0.0032 * (pleat - 0.75) * ramp(0.001, 0.008, e), 0.0)
        cloth = L.k == CLOTH
        h = h + np.where(cloth, weave(P), 0.000025 * noise(P, 0.011, self.seed, 24))
        if not full:
            return h, None
        c = self.colour[L.k]
        c = c * (1 - 0.60 * np.exp(-(e / 0.0014) ** 2))[:, None]
        t = (0.55 * stitch * (L.k != CLOTH))[:, None]
        c = c * (1 - t) + self.thread * t
        c = c * np.where(L.ribbed, 0.55 + 0.45 * pleat, 1.0)[:, None]
        # leather that has been worn: a little paler where it rubs, uneven in its shine
        n = noise(P, 0.050, self.seed + 7, 20)
        c = c * (1 + 0.030 * n)[:, None]
        rough = self.rough[L.k] + 0.03 * n + 0.10 * np.exp(-(e / 0.004) ** 2)
        return h, np.concatenate([np.clip(c, 0, 1), np.clip(rough, 0.2, 1)[:, None], np.zeros((len(P), 1))], 1)

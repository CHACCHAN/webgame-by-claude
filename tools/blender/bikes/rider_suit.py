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


def noise(P, size, seed, waves=40):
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
        V = P - self.o
        u, v, q = V @ self.i, V @ self.j, V @ self.x
        rho, phi = np.hypot(u, v), np.arctan2(v, u)
        s = self.reach * phi
        r = np.random.RandomState(seed)
        turn = 2 * np.pi * s / self.wave + r.uniform(0, 6.28) + 1.1 * noise(P, 0.10, seed + 1) + 0.35 * noise(P, 0.04, seed + 2)
        for _ in range(self.forks):                                      # two rolls run into one
            turn = turn + r.choice((-1, 1)) * np.arctan2(q - r.uniform(-0.6, 0.6) * self.side, s - r.uniform(-0.7, 0.7) * self.reach * self.half)
        high = self.amp * (1 + 0.45 * noise(P, 0.075, seed + 3))
        high = high * ramp(self.near * 0.6, self.near * 1.5, rho) * (1 - ramp(self.far * 0.72, self.far, rho))
        high = high * ramp(self.half * 1.12, self.half * 0.72, np.abs(phi)) * (1 - ramp(0.55, 1.0, np.abs(q - self.mid) / self.side) * 0.75)
        return high * ((0.5 + 0.5 * np.cos(turn)) ** self.soft - 0.42)


class Drag:
    """long shallow ridges side by side from a to b: pulled leather. n of them, `apart` m, the way `across`"""

    def __init__(self, a, b, across, amp=0.0022, n=3, apart=0.030, wide=0.011):
        self.a, self.L, self.u = a, float(np.linalg.norm(b - a)), unit(b - a)
        self.c = unit(across - self.u * (across @ self.u))
        self.d = np.cross(self.u, self.c)
        self.amp, self.n, self.apart, self.wide = amp, n, apart, wide

    def __call__(self, P, seed):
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
            Fan(B.hip - u0 * 0.01, u1, u0, 0.0110, 0.034, 0.120, 0.050, 0.220, 1.05, 0.110, 3),
            Fan(B.shoulder + back * 0.02, w1, -up * 0.8 - x * 0.5, 0.0060, 0.030, 0.100, 0.055, 0.190, 1.10, 0.110, 2),
            Fan(B.shoulder + back * 0.01, w1, -x * 0.9 - back * 0.25 - up * 0.2, 0.0060, 0.030, 0.090, 0.050, 0.160, 1.05, 0.110, 2),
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
        h = 0.0008 * noise(P, 0.075, self.seed) + 0.00022 * noise(P, 0.022, self.seed + 1, 60)
        for side, on in ((0, left), (1, ~left)):
            if on.any():
                q = Q[on]
                g = sum(p(q, self.seed + 31 * k + 1009 * side) for k, p in enumerate(self.parts))
                h[on] += g * ramp(0.0, 0.03, np.abs(q[..., 0]))          # the two sides' dice meet in the middle
        return h

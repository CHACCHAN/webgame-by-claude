"""
What is worn below the waist, cut and settled like the tops (people_cut.py): trousers (one leg and half a seat; the other
half is its mirror image), skirts (a ring of rows) and bare legs in the trousers' net. Trousers are cut to the length they
are sold in and dropped from a hand higher, so that what is too long comes to lie on the shoes in folds.
"""
import math

import numpy as np

import people_body as B
import people_cut as C
import people_kit as K
from people_cut import DROP, INNER, LEG, OUTER, SEAT, SUB, WAIST, Net, even_out, kept, path

SOLE = B.SOLE
step = K.step

#: girths (m) at thigh, knee and hem; the hem's height over the ground, how much longer than that it is cut; room at waist
#: and seat; what is worn on the feet; the cloth: weight, stiffness, how it bends, spare cloth
TROUSERS = {
    'm:slacks': dict(girth=(.610, .445, .375), low=.042, long=.002, ease=(.006, .015), shoe='leather', mass=.28, stiff=1.6, bend=3.0, grow=.004),
    'm:jeans': dict(girth=(.590, .435, .385), low=.034, long=.020, ease=(.006, .010), shoe='sneaker', mass=.42, stiff=3.0, bend=6.0, grow=.006),
    'm:wide': dict(girth=(.700, .620, .580), low=.032, long=.004, ease=(.006, .020), shoe='sneaker', mass=.30, stiff=1.6, bend=2.4, grow=.004),
    'm:tapered': dict(girth=(.610, .430, .330), low=.078, long=.004, ease=(.006, .014), shoe='sneaker', mass=.28, stiff=1.6, bend=3.0, grow=.006),
    'w:slim': dict(girth=(.545, .375, .300), low=.096, long=.004, ease=(.004, .007), shoe='sneaker', mass=.36, stiff=2.4, bend=6.0, grow=.004),
    'w:flow': dict(girth=(.690, .720, .760), low=.040, long=.004, ease=(.004, .016), shoe='sneaker', mass=.20, stiff=1.0, bend=.8, grow=.004),
    'w:straight': dict(girth=(.580, .450, .420), low=.044, long=.002, ease=(.004, .011), shoe='pump', mass=.26, stiff=1.6, bend=2.6, grow=.004),
}
BARE = ('m:bare', 'w:bare')

#: the hem's height, its girth, how far the seat's width goes down before it flares, pleats and their depth; the cloth
SKIRTS = {
    'w:flare': dict(low=.400, hem=1.40, folds=10, deep=.026, firm=.14, ease=(.004, .012), mass=.22, stiff=1.0, bend=1.2, grow=.000),
    'w:tight': dict(low=.455, hem=.93, folds=0, deep=0, ease=(.004, .009), mass=.34, stiff=2.4, bend=7.0, grow=.000),
    'w:pleats': dict(low=.480, hem=1.35, folds=20, deep=.013, firm=.20, ease=(.004, .012), mass=.26, stiff=1.6, bend=4.0, grow=.000),
    'w:long': dict(low=.190, hem=1.32, folds=11, deep=.021, firm=.10, ease=(.004, .013), mass=.18, stiff=.9, bend=.8, grow=.004),
}


def fork(sex):
    """how high the trousers' crotch hangs"""
    return B.JOINTS[sex]['hip'][1] - (.098 if sex == 'm' else .092)


def girdle(sex):
    """how high the waistband's upper edge sits"""
    return B.JOINTS[sex]['spine'][1] - (.022 if sex == 'm' else .010)


class Trousers:
    def __init__(self, name):
        self.name, self.sex = name, name.split(':')[0]
        self.bare = name in BARE
        self.t = TROUSERS['m:slacks' if self.sex == 'm' else 'w:slim'] if self.bare else TROUSERS[name]
        self.build()

    def build(self):
        t, S, sex = self.t, SUB, self.sex
        j = B.JOINTS[sex]
        ys, mid, skin = C.girths(sex)
        yc, top = fork(sex), girdle(sex)
        nO, nI, nS, nL = OUTER * S, INNER * S, SEAT * S, LEG * S
        M = nO + nI
        f = kept(f'legs-{sex}', lambda: B.body(sex, .006, arms=False))
        d = self.dummy = C.Dummy(f)
        waist, seat = (.0, .0) if self.bare else t['ease']
        room = lambda y: seat + (waist - seat) * step(yc + .08, top - .01, y)
        fine = np.linspace(0, np.pi, 181)

        # ---- the seat: half a ring from the front's middle round the side to the back's
        ring_y = yc + .034
        rows = np.linspace(0, 1, nS + 1)
        P = np.zeros((nS + 1, nO + 1, 3))
        for i, q in enumerate(rows):
            y = ring_y + (top - ring_y) * q
            r = np.array([np.interp(np.clip(y, ys[0], ys[-1]), ys, skin[:, k]) for k in range(skin.shape[1])])
            r = np.interp(fine, C.THETA, np.r_[r, r[:1]]) + room(y)
            c = np.interp(y, ys, mid)
            arc = np.r_[0, np.cumsum(np.hypot(np.diff(r * np.sin(fine)), np.diff(r * np.cos(fine))))]
            th = np.interp(np.linspace(0, arc[-1], nO + 1), arc, fine)
            r = np.interp(th, fine, r)
            P[i] = np.stack([r * np.sin(th), 0 * th + y, c + r * np.cos(th)], -1)
        P[:, 0, 0] = P[:, -1, 0] = 0
        self.seat = P

        # ---- the seam between the legs: from the back's middle under the body to the front's
        a, b = P[0, -1], P[0, 0]
        z = np.array([a[2], a[2] + .020, (a[2] + b[2]) / 2 - .006, b[2] - .020, b[2]])
        y = np.array([a[1], yc + .012, yc, yc + .014, b[1]])
        seam = path(np.stack([0 * z, y, z], -1), nI)

        # ---- the leg: rings from that loop down to the hem
        loop = np.vstack([P[0], seam[1:-1]])  # nO + nI places, front middle → outside → back middle → between the legs
        g = K.curve([-yc, -yc + .10, -j['knee'][1], -.04], np.array([t['girth'][0], t['girth'][0], t['girth'][1], t['girth'][2]]) / (2 * np.pi))
        axis = K.curve([-j['hip'][1], -j['knee'][1], -j['ankle'][1], .1], [j['hip'] + (.004, 0, -.004), j['knee'] + (.002, 0, 0), j['ankle'] + (0, 0, .010), j['ankle'] * (1, 0, 1) + (0, -.1, .012)])
        ang = np.radians(-90) + 2 * np.pi * (np.arange(M) + nI / 2) / M
        hem = t['low'] - t.get('long', 0) if not self.bare else j['ankle'][1] - .060
        L = np.zeros((nL + 1, M, 3))
        L[0] = loop
        for i in range(1, nL + 1):
            q = i / nL
            y = loop[:, 1] + (hem - loop[:, 1]) * q
            y0 = yc + (hem - yc) * q
            c, r = axis(-y0), g(-y0)
            if self.bare:
                r = .02
            ring = np.stack([c[0] + r * np.sin(ang), y0 + 0 * ang, c[2] + r * np.cos(ang)], -1)
            k = step(0, .22, q)
            p = loop * (1 - k) + ring * k
            p[:, 1] = y * (1 - k) + y0 * k
            L[i] = p
        ease = (lambda p: 0 * p[..., 1] + .0) if self.bare else (lambda p: 0 * p[..., 1] + .005)
        if self.bare:
            # (the skin itself, along rays from the leg's axis)
            for i in range(1, nL + 1):
                q = i / nL
                y = np.maximum(loop[:, 1] + (hem - loop[:, 1]) * q, 0)
                k = step(0, .16, q)
                y = y * (1 - k) + (yc + (hem - yc) * q) * k
                a, s_ = j['ankle'], 1 if sex == 'm' else .905
                # (the heel and the instep are the shoe's: from over the ankle down it goes on as it is there, and a little narrower)
                yr = np.maximum(y, .108 * s_)
                c = axis(-yr)
                L[i] = self._ray(np.stack([c[..., 0] if c.ndim > 1 else c[0] + 0 * y, yr, c[..., 2]], -1), ang) - np.stack([0 * y, yr - y, 0 * y], -1)
                mid = np.array([a[0], 0, a[2]])
                flat = (L[i] - mid) * (1, 0, 1)
                r = np.linalg.norm(flat, axis=1)[:, None]
                low = step(.085 * s_, .060 * s_, y)[..., None]
                L[i] = L[i] + flat / np.maximum(r, 1e-6) * (np.minimum(r, .0335 * s_) * (1 - .16 * step(.056 * s_, .034 * s_, y)[..., None]) - r) * low
            L[1:14] = even_out(np.concatenate([L[:15], L[:15, :2]], 1), 20, lambda p: d.on(p, 0, 4))[1:14, :M]
        else:
            L[1:] = d.out(L[1:], ease)
        L[1:, :, 0] = np.maximum(L[1:, :, 0], .0025)
        self.leg = np.concatenate([L, L[:, :1]], 1)

        # ---- sewn
        N = Net()

        def ring_key(k):
            k %= M
            return ('s', 0, k) if k <= nO else ('fork', k)
        self.parts = {
            'seat': N.panel([[('s', i, k) for k in range(nO + 1)] for i in range(nS + 1)], P, 1),
            'leg': N.panel([[ring_key(k) if i == 0 else ('l', i, k % M) for k in range(M + 1)] for i in range(nL + 1)], self.leg, -1),
        }
        self.v, self.q = N.mesh()
        self.mid = np.unique(np.r_[self.parts['seat'][:, 0], self.parts['seat'][:, -1], self.parts['leg'][0, nO:]])

    def _ray(self, c, ang):
        s = np.linspace(.012, .16, 90)
        D = np.stack([np.sin(ang), 0 * ang, np.cos(ang)], -1)
        p = c[:, None] + D[:, None] * s[None, :, None]
        d = self.dummy.f.at(p)
        d = np.where(p[..., 0] < .0015, 1, d)
        k = np.maximum(np.argmax(d > 0, 1), 1)
        n = np.arange(len(c))
        a, b = d[n, k - 1], d[n, k]
        r = s[k - 1] + (s[k] - s[k - 1]) * np.clip(-a / np.maximum(b - a, 1e-6), 0, 1)
        return c + D * r[:, None]

    def settle(self, say=None):
        if self.bare:
            return self.v
        import people_solve as X
        t, sex = self.t, self.sex
        yc, top = fork(sex), girdle(sex)

        def solid():
            f = K.Field((-.10, -.02, -.24), (.34, top + .10, .24), .005)
            B.torso(f, sex, caps=False)
            f.add(B.leg(sex), .035)
            return B.shoe(f, sex, t['shoe'])
        f = kept(f'stand-{sex}-{t["shoe"]}', solid)
        v = self.v
        # laid on shorter than it is cut: the hem over the shoes
        hem = v[:, 1].min()
        up = np.maximum(.085 - hem, 0) * step(yc - .18, hem, v[:, 1])
        start = v + np.stack([0 * up, up, 0 * up], -1)
        hold = step(top - .045, top - .022, v[:, 1])
        limit = np.full(len(v), .0022)
        seat = np.unique(self.parts['seat'])
        limit[seat] = 0
        limit[self.mid] = 0
        return X.settle(v, self.q, [X.Solid(f)], [v], hold, grids=list(self.parts.values()), stiff=t['stiff'], bend=t['bend'], grow=t['grow'], mass=t['mass'],
                        down=.4, still=1.1, say=say, start=start, limit=limit, mid=self.mid)


class Skirt:
    def __init__(self, name):
        self.name, self.sex, self.t = name, name.split(':')[0], SKIRTS[name]
        self.build()

    def build(self):
        t, S, sex = self.t, SUB, self.sex
        j = B.JOINTS[sex]
        ys, mid, skin = C.girths(sex)
        top, hip = girdle(sex) + .004, j['hip'][1] - .012
        n, m = WAIST * S, DROP * S
        P = np.zeros((m + 1, n, 3))
        th0 = np.linspace(0, 2 * np.pi, n, endpoint=False)
        full = np.linspace(-np.pi, np.pi, 145)
        env = np.stack([C.hull_line(ys, skin[:, k]) for k in range(skin.shape[1])], -1)
        rh = np.array([np.interp(hip, ys, env[:, k]) for k in range(env.shape[1])])
        around = 0
        for i in range(m + 1):
            y = t['low'] + (top - t['low']) * i / m
            # (over the hips it follows the body up into the waist, under them it hangs from their widest place)
            r = np.array([np.interp(np.clip(y, hip, ys[-1]), ys, (skin if y > hip + .02 else env)[:, k]) for k in range(env.shape[1])])
            r = r + t['ease'][1] + (t['ease'][0] - t['ease'][1]) * step(hip + .04, top - .01, y)
            r = np.r_[r, r[:1]]
            c = np.interp(np.clip(y, hip, 9), ys, mid)
            x, z = r * np.sin(full), r * np.cos(full)
            # (below the hips: from the hips' own line to a circle of the hem's girth)
            k = np.clip((hip - y) / (hip - t['low']), 0, 1)
            if k > 0:
                round_ = t['hem'] / (2 * np.pi)
                kk = k ** .9
                # (wider than deep, as the hips are)
                x, z = x * (1 - kk) + 1.15 * round_ * np.sin(full) * kk, z * (1 - kk) + .84 * round_ * np.cos(full) * kk
                c = c * (1 - kk) + (j['hip'][2] + .004) * kk
            arc = np.r_[0, np.cumsum(np.hypot(np.diff(x), np.diff(z)))]
            around = arc[-1]
            at = np.linspace(0, arc[-1], n, endpoint=False) + arc[-1] / 2
            at = at % arc[-1]
            x, z = np.interp(at, arc, x), np.interp(at, arc, z)
            if t['folds']:
                a = np.cos(th0 * t['folds'] + .5) if t['folds'] < 16 else 1 - 4 * np.abs(((th0 * t['folds'] / (2 * np.pi)) % 1) - .5)
                w = t['deep'] * a * step(top - .05, t['low'], y) * (1.0 if t['folds'] < 16 else 1.3)
                e = np.hypot(x, z)
                x, z = x * (1 + w / e), z * (1 + w / e)
            P[i] = np.stack([x, 0 * x + y, z + c], -1)
        self.dummy = C.Dummy(kept(f'under-{sex}', lambda: self.under()))
        P = self.dummy.out(P, .003)
        P = np.concatenate([P, P[:, :1]], 1)
        N = Net()
        self.parts = {'skirt': N.panel([[(i, k % n) for k in range(n + 1)] for i in range(m + 1)], P, 1)}
        self.v, self.q = N.mesh()

    def under(self):
        """what it hangs over: the legs, and between them what keeps it from falling in there (the slip under it does that)"""
        f = B.body(self.sex, .006, arms=False)
        return f.add(K.trunk((.10, .30, .45, .60, .70, .80), ((.10, .012, -.050), (.10, .034, -.056), (.10, .058, -.044), (.11, .071, -.062), (.12, .078, -.084), (.13, .080, -.120)), 2.6), .01)

    def settle(self, say=None):
        import people_solve as X
        t = self.t
        f = self.dummy.f
        top = self.v[:, 1].max()
        # (folds stay where they were pressed or cut: without it all the spare cloth falls into two or three of them)
        hold = np.maximum(step(top - .035, top - .012, self.v[:, 1]), t.get('firm', 0))
        return X.settle(self.v, self.q, [X.Solid(f)], [self.v], hold, grids=list(self.parts.values()), stiff=t['stiff'], bend=t['bend'], grow=t['grow'], mass=t['mass'], down=.3, still=1.0, say=say)

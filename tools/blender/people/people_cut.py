"""
What the people wear, cut like the real thing: a pattern of panels (front, back, two sleeves, a trouser leg, a skirt), each
a grid of points, sewn together where they share points. The pattern is laid round the body with the arms lifted, with the
room its kind has (girths as such things are sold); then Blender's cloth lets it settle while the arms come down, the cuffs
slide up to the wrists and the trousers come to rest on the shoes, so that its folds lie where they lie on somebody.

The game's own grid is every `SUB`th point of the pattern: what the solver found is the model, without a second surface laid
over it, and what lies between the game's points becomes the picture of its folds (people_lay.py).

    blender -b -P people_cut.py -- <folder> <garment> …      drapes them and keeps them there (<sex>-<kind>.npz)
"""
import math
import os
import sys
import time

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import people_body as B  # noqa: E402
import people_kit as K  # noqa: E402

SOLE = B.SOLE
#: how many of the solver's points go on one of the game's
SUB = 3
step = K.step


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1), 1e-9)[..., None]


# ---------------------------------------------------------------- the nets (counted in the game's columns and rows)

#: a top: columns from the middle of the front to the armhole, under the arm, from the armhole to the middle of the back;
#: rows from the hem to the armhole's foot, up the armhole; columns of a half neck; rows of a sleeve
FRONT, UNDER, BACK, LOW, HOLE, NECK, SLEEVE = 11, 6, 11, 24, 9, 5, 24
#: so many rows of a shirt lie inside the trousers' band
TUCKED = 6
#: a sleeve's columns: down the armhole's front, under it, up its back
ROUND = 2 * HOLE + UNDER
HALF = FRONT + UNDER + BACK
#: trousers: columns of a leg from the middle of the front round the outside to the middle of the back, and between the
#: legs; rows from the crotch to the waist, from the crotch to the hem
OUTER, INNER, SEAT, LEG = 22, 6, 9, 32
#: a skirt's columns and rows
WAIST, DROP = 48, 24


class Net:
    """points by name: panels ask for the point they mean, and two that ask for the same get the same (a seam)"""

    def __init__(self):
        self.ids, self.at, self.faces = {}, [], []

    def point(self, key, p):
        if key not in self.ids:
            self.ids[key] = len(self.at)
            self.at.append(p)
        return self.ids[key]

    def panel(self, keys, P, turn=1):
        """keys: rows × columns of names (None: no point); P: their places. Returns their numbers"""
        r, c = len(keys), len(keys[0])
        n = np.full((r, c), -1)
        for i in range(r):
            for k in range(c):
                if keys[i][k] is not None:
                    n[i, k] = self.point(keys[i][k], P[i, k])
        for i in range(r - 1):
            for k in range(c - 1):
                f = [n[i, k], n[i, k + 1], n[i + 1, k + 1], n[i + 1, k]]
                if min(f) < 0 or len(set(f)) < 4:
                    continue
                self.faces.append(f if turn > 0 else f[::-1])
        return n

    def mesh(self):
        return np.array(self.at, float), np.array(self.faces, int)


class Dummy:
    """a solid one can lay cloth on: how far a place is from it, and the nearest place `ease` m outside it"""

    def __init__(self, field):
        self.f = field

    def slope(self, p, e=.004):
        g = np.stack([self.f.at(p + e * u) - self.f.at(p - e * u) for u in np.eye(3)], -1) / (2 * e)
        return g / np.maximum(np.linalg.norm(g, axis=-1), 1e-6)[..., None]

    def on(self, p, ease, turns=8):
        p = np.array(p, float)
        for _ in range(turns):
            d = self.f.at(p) - (ease(p) if callable(ease) else ease)
            p = p - self.slope(p) * np.clip(d, -.03, .03)[..., None]
        return p

    def out(self, p, ease, turns=6):
        """only what lies nearer than `ease` is moved"""
        p = np.array(p, float)
        for _ in range(turns):
            d = self.f.at(p) - (ease(p) if callable(ease) else ease)
            p = p - self.slope(p) * np.clip(np.minimum(d, 0), -.03, 0)[..., None]
        return p


_kept = {}


def kept(name, make):
    """a solid's distances, worked out once (PEOPLE_KEEP = a folder; thrown away when the body's script changes)"""
    import people_solve as X
    where = os.environ.get('PEOPLE_KEEP')
    if where:
        os.makedirs(where, exist_ok=True)
        import hashlib
        text = b''.join(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), n), 'rb').read() for n in ('people_body.py', 'people_kit.py'))
        path_ = f'{where}/{name}-{hashlib.sha256(text).hexdigest()[:12]}.npz'
        if os.path.exists(path_):
            z = np.load(path_)
            f = K.Field.__new__(K.Field)
            f.d, f.lo, f.h = z['d'], z['lo'], float(z['h'])
            f.n = np.array(f.d.shape)
            return f
    f = make()
    f.d = X.distances(f)
    if where:
        np.savez(path_, d=f.d, lo=f.lo, h=f.h)
    return f


def dummy(sex, deg=40, arms=True):
    key = sex, deg, arms
    if key not in _kept:
        j = B.spread(sex, deg)
        f = kept(f'dummy-{sex}-{deg}-{int(arms)}', lambda: B.body(sex, .006, joints=j, arms=arms))
        _kept[key] = Dummy(f), j
    return _kept[key]


def path(points, n, shape=None):
    """n + 1 places along a smooth line through points, evenly far from each other (`shape`: 0 … 1 → 0 … 1)"""
    P = np.asarray(points, float)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    f = K.curve(s / s[-1], P)
    fine = f(np.linspace(0, 1, 400))
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(fine, axis=0), axis=1))]
    t = np.linspace(0, 1, n + 1)
    t = shape(t) if shape else t
    return np.stack([np.interp(t * d[-1], d, fine[:, k]) for k in range(3)], -1)


def from_middle(points, n):
    """as `path`, for a line that begins on the body's middle and goes on beyond it as its own mirror image"""
    P = np.asarray(points, float)
    fine = path(np.vstack([P[:0:-1] * (-1, 1, 1), P]), 1200)
    fine = fine[np.argmin(np.abs(fine[:, 0])):]
    fine[0, 0] = 0
    return path(fine[::12], n) if len(fine) > 40 else path(P, n)


def coons(low, high, left, right):
    """a surface between four lines: `low`, `high` (columns × 3), `left`, `right` (rows × 3)"""
    r, c = len(left), len(low)
    u, v = np.linspace(0, 1, c)[None, :, None], np.linspace(0, 1, r)[:, None, None]
    a = low[None] * (1 - v) + high[None] * v
    b = left[:, None] * (1 - u) + right[:, None] * u
    q = low[0] * (1 - u) * (1 - v) + low[-1] * u * (1 - v) + high[0] * (1 - u) * v + high[-1] * u * v
    return a + b - q


def even_out(P, turns, keep):
    """moves the inner points of a grid towards the middle of their neighbours; `keep` lays it back on its surface"""
    for t in range(turns):
        m = (P[:-2, 1:-1] + P[2:, 1:-1] + P[1:-1, :-2] + P[1:-1, 2:]) / 4
        P[1:-1, 1:-1] = P[1:-1, 1:-1] * .4 + m * .6
        if t % 4 == 3 or t == turns - 1:
            P[1:-1, 1:-1] = keep(P[1:-1, 1:-1])
    return P


# ---------------------------------------------------------------- the trunk round a body

THETA = np.linspace(-np.pi, np.pi, 145)


def girths(sex, _k={}):
    """how far the trunk's skin is from its axis, by height and bearing (0 ahead, + to the left), hollows spanned level by level"""
    if sex in _k:
        return _k[sex]
    f = K.Field((-.30, B.JOINTS[sex]['hip'][1] - .12, -.24), (.30, B.JOINTS[sex]['neck'][1], .24), .006)
    B.torso(f, sex, caps=False)
    rows = np.array(B._TRUNK[sex])
    ys = np.arange(B.JOINTS[sex]['hip'][1] - .09, B.JOINTS[sex]['shoulder'][1] + .002, .012)
    mid = np.interp(ys, rows[:, 0] + SOLE, (rows[:, 2] + rows[:, 3]) / 2)
    th = THETA[:-1]
    r = np.zeros((len(ys), len(th)))
    s = np.linspace(.02, .26, 97)
    D = np.stack([np.sin(th), 0 * th, np.cos(th)], -1)
    for i, y in enumerate(ys):
        p = np.array([0, y, mid[i]]) + D[:, None] * s[None, :, None]
        d = f.at(p)
        k = np.argmax(d > 0, 1)
        k = np.where((d > 0).any(1), np.maximum(k, 1), len(s) - 1)
        a, b = d[np.arange(len(th)), k - 1], d[np.arange(len(th)), k]
        r[i] = s[k - 1] + (s[k] - s[k - 1]) * np.clip(-a / np.maximum(b - a, 1e-6), 0, 1)
        # (a string round it: the hull)
        x, z = r[i] * np.sin(th), r[i] * np.cos(th)
        sup = np.max(x[:, None] * np.sin(th) + z[:, None] * np.cos(th), 0)
        ang = th[None] - th[:, None]
        with np.errstate(divide='ignore'):
            r[i] = np.min(np.where(np.cos(ang) > .15, sup[None] / np.cos(ang), 9), 1)
    _k[sex] = ys, mid, r
    return _k[sex]


def hull_line(y, r):
    """the upper hull of r over y (what hangs from the widest places)"""
    out, k = r.copy(), [0]
    for i in range(1, len(y)):
        while len(k) > 1 and (r[k[-1]] - r[k[-2]]) * (y[i] - y[k[-2]]) <= (r[i] - r[k[-2]]) * (y[k[-1]] - y[k[-2]]):
            k.pop()
        k.append(i)
    return np.interp(y, y[k], r[k])


#: Every top. ease: room (m) over the skin at hem, hip, waist, chest, shoulder; hang: 0 follows the waist, 1 falls straight
#: from the breast; flare: how much wider the hem of what is longer than the hips; hem: its height over the ground;
#: drop: how far the shoulder's seam lies out on the arm; deep: how far the armhole reaches under the arm's own; neck: how
#: much wider than the neck, how low before and behind; sleeve: girths at the upper arm, elbow, cuff, where it ends (1
#: elbow, 2 wrist), how far the cuff is pushed up (m); belt: the height of the trousers' edge it is put into; open: None, or half the width it gapes at (height, m) places, above
#: `button`; then the cloth: weight, stiffness, how it bends, spare cloth, how firmly it keeps the form it was cut in
#: (`set`: its sleeves).
TOPS = {
    'm:suit': dict(ease=(.026, .020, .018, .016, .009), hang=.45, flare=.0, hem=.790, drop=.006, deep=.030, neck=(.010, .030, -.006), sleeve=(.356, .314, .262), end=2.03, push=.004, set=.30, button=1.03, open=[(1.03, .0), (1.12, .030), (1.25, .062), (1.36, .074), (1.43, .078)], mass=.45, stiff=3.0, bend=16, grow=.000, firm=.10, pad=.006),
    'm:coat': dict(ease=(.050, .036, .034, .028, .015), hang=.7, flare=.030, hem=.545, drop=.016, deep=.042, neck=(.014, .040, -.004), sleeve=(.396, .350, .296), end=2.05, push=.004, set=.22, button=1.10, open=[(1.10, .0), (1.20, .034), (1.30, .060), (1.43, .080)], mass=.55, stiff=2.6, bend=14, grow=.000, firm=.06, pad=.006),
    'm:shirt': dict(ease=(.012, .014, .020, .020, .007), hang=.30, flare=.0, hem=.985, drop=.008, deep=.034, neck=(.006, .016, -.004), sleeve=(.374, .318, .218), end=2.0, push=.028, mass=.18, stiff=1.1, bend=.9, grow=.004, belt=1.035),
    'm:oxford': dict(ease=(.026, .026, .032, .024, .008), hang=.95, flare=.0, hem=.790, drop=.016, deep=.040, neck=(.008, .022, -.004), sleeve=(.376, .324, .226), end=2.0, push=.030, mass=.20, stiff=1.1, bend=1.2, grow=.012),
    'm:tee': dict(ease=(.028, .028, .038, .024, .008), hang=1, flare=.0, hem=.800, drop=.022, deep=.040, neck=(.016, .030, .006), sleeve=(.400, .390, .390), end=.78, push=.0, mass=.22, stiff=.9, bend=.8, grow=.010),
    'm:knit': dict(ease=(.020, .032, .044, .030, .012), hang=.95, flare=.0, hem=.830, drop=.030, deep=.052, neck=(.014, .026, .004), sleeve=(.400, .334, .222), end=2.03, push=.044, mass=.40, stiff=.8, bend=2.2, grow=.012, rib=.060),
    'm:hoodie': dict(ease=(.022, .040, .054, .038, .014), hang=1, flare=.0, hem=.815, drop=.044, deep=.064, neck=(.020, .034, .000), sleeve=(.440, .374, .232), end=2.05, push=.060, mass=.42, stiff=.9, bend=3.0, grow=.014, rib=.060),
    'm:blouson': dict(ease=(.018, .040, .052, .038, .015), hang=1, flare=.0, hem=.850, drop=.026, deep=.056, neck=(.014, .030, .000), sleeve=(.430, .372, .236), end=2.04, push=.050, mass=.35, stiff=1.6, bend=5, grow=.016, rib=.055),
    'm:parka': dict(ease=(.030, .042, .054, .040, .016), hang=1, flare=.004, hem=.800, drop=.030, deep=.060, neck=(.016, .034, .000), sleeve=(.432, .378, .280), end=2.04, push=.034, button=.0, open=[(.80, .072), (1.0, .066), (1.2, .058), (1.36, .056), (1.43, .062)], mass=.35, stiff=1.4, bend=4, grow=.014),
    'w:blouse': dict(ease=(.010, .012, .022, .018, .006), hang=.35, flare=.0, hem=.925, drop=.008, deep=.032, neck=(.012, .034, .002), sleeve=(.350, .320, .192), end=1.98, push=.036, mass=.14, stiff=.7, bend=.4, grow=.008, belt=.984),
    'w:tee': dict(ease=(.022, .022, .036, .018, .006), hang=.95, flare=.0, hem=.770, drop=.026, deep=.038, neck=(.022, .040, .006), sleeve=(.380, .370, .370), end=.88, push=.0, mass=.20, stiff=.8, bend=.7, grow=.010),
    'w:knit': dict(ease=(.018, .032, .046, .026, .010), hang=1, flare=.0, hem=.775, drop=.040, deep=.056, neck=(.018, .034, .004), sleeve=(.384, .332, .206), end=2.06, push=.050, mass=.38, stiff=.8, bend=2.0, grow=.012, rib=.055),
    'w:crop': dict(ease=(.016, .026, .042, .024, .009), hang=.85, flare=.0, hem=.880, drop=.034, deep=.052, neck=(.014, .028, .004), sleeve=(.372, .322, .200), end=2.05, push=.044, mass=.36, stiff=.8, bend=1.8, grow=.012, rib=.050),
    'w:jacket': dict(ease=(.024, .018, .016, .014, .008), hang=.30, flare=.0, hem=.735, drop=.004, deep=.028, neck=(.012, .034, -.004), sleeve=(.316, .284, .236), end=2.00, push=.003, set=.30, button=.975, open=[(.975, .0), (1.06, .030), (1.18, .058), (1.28, .068), (1.335, .072)], mass=.40, stiff=2.6, bend=12, grow=.000, firm=.10, pad=.003),
    'w:cardigan': dict(ease=(.022, .032, .042, .024, .010), hang=1, flare=.006, hem=.720, drop=.030, deep=.050, neck=(.018, .040, .002), sleeve=(.360, .312, .204), end=2.03, push=.044, button=.0, open=[(.72, .085), (.90, .070), (1.08, .060), (1.22, .058), (1.32, .064)], mass=.34, stiff=.8, bend=1.6, grow=.012, rib=.040),
    'w:coat': dict(ease=(.050, .036, .032, .024, .012), hang=.7, flare=.026, hem=.390, drop=.018, deep=.044, neck=(.016, .040, -.002), sleeve=(.368, .332, .284), end=2.04, push=.004, set=.22, button=1.04, open=[(1.04, .0), (1.12, .026), (1.22, .052), (1.33, .070)], mass=.50, stiff=2.2, bend=10, grow=.000, firm=.05, pad=.003),
    'w:hoodie': dict(ease=(.022, .038, .054, .034, .012), hang=1, flare=.0, hem=.725, drop=.050, deep=.064, neck=(.022, .036, .000), sleeve=(.410, .360, .212), end=2.08, push=.060, mass=.40, stiff=.9, bend=2.6, grow=.014, rib=.055),
}


class Top:
    """the pattern of a top, laid round the body with the arms lifted"""

    DEG = 40

    def __init__(self, name):
        self.name, self.t = name, TOPS[name]
        self.sex = name.split(':')[0]
        self.stand = B.JOINTS[self.sex]
        self.dummy, self.j = dummy(self.sex, self.DEG)
        self.build()

    # ---- the outlines

    def gape(self, y):
        """half of how far the front stands open at a height"""
        o = self.t.get('open')
        if not o:
            return 0 * np.asarray(y, float)
        return np.interp(y, [q[0] + SOLE for q in o], [q[1] for q in o])

    def closed(self, y):
        return not self.t.get('open') or y < self.t['button'] + SOLE

    def neckline(self):
        """the neck's seam: places from the middle of the front over the shoulder to the middle of the back (left half)"""
        t, n, k = self.t, self.j['neck'], 1 if self.sex == 'm' else .87
        wide, low, back = t['neck']
        r = (.0590 if self.sex == 'm' else .0510) + wide
        th = np.radians([0, 32, 66, 92, 125, 155, 180])
        # (deep before, over the slope of the shoulder at the sides, a little under the nape behind)
        y = np.array([-.038 * k - low, -.026 * k - low * .80, .004 - low * .25, .022, .020 + .2 * back, .010 + back, .006 + back])
        rr = np.array([.99, 1.00, 1.02, 1.02, .98, .95, .95]) * r + low * np.array([.22, .30, .10, 0, 0, 0, 0])
        P = np.stack([rr * np.sin(th), n[1] + y, n[2] + .008 + rr * np.cos(th)], -1)
        # (on the slope of the shoulder, not in it)
        P = self.dummy.out(P, .004)
        P[[0, -1], 0] = 0
        return P

    def build(self):
        t, j, S, m = self.t, self.j, SUB, self.sex == 'm'
        s, d = j['shoulder'], self.dummy
        ys, mid, skin = girths(self.sex)
        hip, waist, chest, top = j['hip'][1], j['spine'][1], j['chest'][1] + .05, self.stand['shoulder'][1]
        # (cut a little shorter than it will hang, and shorter still at the sides: the armhole's foot sinks with the arm)
        hem = t['hem'] + .026
        sides = t.get('side', .016 if t.get('open') and t['bend'] > 8 else .040)
        room = K.curve(np.r_[min(hem, hip - .04) - .01, hip, waist, chest, top + .02], np.array(t['ease']))
        ease = lambda p: room(np.clip(p[..., 1], min(hem, hip - .04), top + .02))
        # ---- how wide it is round the trunk
        y0 = np.arange(hem - .02, top + .012, .012)
        r = np.stack([np.interp(np.clip(y0, ys[0], ys[-1]), ys, skin[:, k]) for k in range(skin.shape[1])], -1)
        # (under the hips it falls from them)
        env = np.stack([hull_line(y0, r[:, k]) for k in range(r.shape[1])], -1)
        r = r * (1 - t['hang']) + env * t['hang']
        r = r + room(np.clip(y0, min(hem, hip - .04), top + .02))[:, None] + t['flare'] * np.clip((hip - y0) / .35, 0, 1.4)[:, None] ** 1.2
        if t.get('rib'):
            # (gathered into its band)
            r = r - .012 * (1 - step(hem + t['rib'] - .01, hem + t['rib'] + .05, y0))[:, None]
        r = np.hstack([r, r[:, :1]])
        centre = lambda y: np.interp(y, ys, mid)
        wide = lambda th, y: self._bilinear(y0, THETA, r, y, th)

        # ---- the armhole of the left side: tip, front, under, back
        # (with the arms lifted the shoulder is drawn together: the seam that reaches over it when they hang is longer)
        out = t['drop'] + .022
        tip = d.on(s + (.022 + out, .062 - .30 * out, -.004), ease)
        ux = .5
        under_y = s[1] - (.078 if m else .070) - t['deep']
        under = np.array([wide(np.array([np.pi / 2]), np.array([under_y]))[0] + .004 + .15 * out, under_y, centre(under_y) - .004])
        fr, bk = (.066 if m else .056) + .3 * ease(s[None])[0], (.070 if m else .060) + .3 * ease(s[None])[0]
        front = [np.array([s[0] + .002 + .7 * out, s[1] + .030, s[2] + .8 * fr]), np.array([s[0] - .020 + .4 * out, s[1] - .035, s[2] + 1.02 * fr]), np.array([s[0] - .012 + .2 * out, under_y + .034, s[2] + .82 * fr])]
        back = [np.array([s[0] + .004 + .7 * out, s[1] + .030, s[2] - .8 * bk]), np.array([s[0] - .010 + .4 * out, s[1] - .030, s[2] - 1.00 * bk]), np.array([s[0] - .008 + .2 * out, under_y + .036, s[2] - .74 * bk])]
        front, back = (list(d.on(np.array(q), ease)) for q in (front, back))
        loop = path([tip, *front, under, *back[::-1], tip], 480)
        L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(loop, axis=0), axis=1))]
        u = L[np.argmin(np.linalg.norm(loop - under, axis=1))]
        w = .052 if m else .046
        put = lambda q: np.stack([np.interp(q, L, loop[:, k]) for k in range(3)], -1)
        nh, nu = HOLE * S, UNDER * S
        self.hole_f, self.hole_u, self.hole_b = put(np.linspace(0, u - w, nh + 1)), put(np.linspace(u - w, u + w, nu + 1)), put(np.linspace(u + w, L[-1], nh + 1))
        hole = np.vstack([self.hole_f, self.hole_u[1:], self.hole_b[1:-1]])

        # ---- the panels over the armhole's foot
        neck = self.neckline()
        side_n = 3  # the neckline's point on the shoulder
        nf, nb, a = FRONT * S, BACK * S, NECK * S
        fy, by = self.hole_f[-1][1] - .012, self.hole_b[0][1] - .012
        seam_ = d.on(path([neck[side_n], (neck[side_n] + tip) / 2 + (0, .004, 0), tip], nf - a), lambda p: np.minimum(ease(p), .012 + t.get('pad', 0)))
        seam_[0], seam_[-1] = neck[side_n], tip

        def front_edge(y):
            x = self.gape(y)
            return x
        # front: the chest's line from the edge to the armhole, the edge up to the neckline, the neckline and the shoulder
        nl = from_middle(neck[:side_n + 1], 200)
        if t.get('open'):
            # (where the edge meets the neckline)
            k = np.argmin(np.abs(nl[:, 0] - self.gape(nl[:, 1])))
            nl = nl[k:]
        nl = path(nl, a)
        cy = np.linspace(fy, nl[0][1], nh + 1)
        cx = front_edge(cy)
        cx[-1] = nl[0][0]
        ch = np.stack([cx, cy, np.zeros(nh + 1)], -1)
        ang = np.linspace(0, 1, nh + 1)
        ch[:, 2] = np.linspace(centre(fy) + wide(np.array([0.0]), np.array([fy]))[0], nl[0][2], nh + 1)
        ch[:-1] = self._ahead(ch[:-1], ease)
        ch[-1] = nl[0]
        # (taut over the pit of the throat and between the breasts)
        ch[:, 2] = hull_line(cy, ch[:, 2])
        A = self.hole_f[::-1]

        def across(a, b, n):
            """round the trunk from the middle to the armhole's foot, as wide as the trunk is there (rays from ahead miss its sides)"""
            ta, tb = (np.arctan2(q[0], q[2] - centre(q[1])) for q in (a, b))
            ra, rb = (np.hypot(q[0], q[2] - centre(q[1])) for q in (a, b))
            t = np.linspace(0, 1, 101)
            th, y = ta + (tb - ta) * t, a[1] + (b[1] - a[1]) * t
            r = wide(th, y)
            r = r + (ra - r[0]) * (1 - step(0, .5, t)) + (rb - r[-1]) * step(.5, 1, t)
            q = path(np.stack([r * np.sin(th), y, centre(y) + r * np.cos(th)], -1), n)
            q[0], q[-1] = a, b
            return q
        low = across(ch[0], A[0], nf)
        P = coons(low, np.vstack([nl, seam_[1:]]), ch, A)
        F_ = even_out(P, 60, lambda q: d.on(q, ease, 3))
        # back
        nb_ = from_middle(neck[side_n:][::-1], a)
        ch = np.stack([np.zeros(nh + 1), np.linspace(by, nb_[0][1], nh + 1), np.full(nh + 1, -.16)], -1)
        ch = self._behind(ch, ease)
        ch[-1] = nb_[0]
        A = self.hole_b
        low = across(ch[0], A[0], nb)
        P = coons(low, np.vstack([nb_, seam_[1:]]), ch, A)
        G_ = even_out(P, 60, lambda q: d.on(q, ease, 3))
        # (the shoulder blades hold it off the hollow of the back)

        # ---- the trunk below: from the ring under the panels down to the hem
        ring = np.vstack([F_[0], self.hole_u[1:-1], G_[0][::-1]])  # from the front's middle to the back's (left half)
        nr = LOW * S
        rows, half = np.linspace(0, 1, nr + 1), len(ring)
        th1 = np.arctan2(ring[:, 0], ring[:, 2] - centre(ring[:, 1]))
        r1 = np.hypot(ring[:, 0], ring[:, 2] - centre(ring[:, 1]))
        T_ = np.zeros((nr + 1, half, 3))
        for i, q in enumerate(rows):
            low_ = hem + sides * np.clip((np.abs(ring[:, 0]) / np.abs(ring[:, 0]).max()), 0, 1) ** 2.2
            y = low_ + (ring[:, 1] - low_) * q
            # columns spread evenly over the girth further down
            yy = hem + (ring[:, 1].mean() - hem) * q
            fine = np.linspace(0, np.pi, 181)
            rr = wide(fine, np.full(181, yy))
            arc = np.r_[0, np.cumsum(np.hypot(np.diff(rr * np.sin(fine)), np.diff(rr * np.cos(fine))))]
            even = np.interp(np.linspace(0, arc[-1], half), arc, fine)
            f = step(1.0, .55, q)
            th = th1 * (1 - f) + even * f
            x0 = float(self.gape(yy))
            if x0:
                # (it begins where the front's edge hangs)
                a0 = math.asin(min(.9, x0 / rr[0]))
                th = a0 + (th - th[0]) * (np.pi - a0) / (np.pi - th[0])
            rad = wide(th, y)
            k = step(.80, 1.0, q)
            rad = rad * (1 - k) + r1 * k
            T_[i] = np.stack([rad * np.sin(th), y, centre(y) + rad * np.cos(th)], -1)
        T_[-1] = ring
        # (what is under the panels' lower line is as wide as they are there)

        # ---- the sleeve
        n_sl = SLEEVE * S
        e_, w_ = j['elbow'], j['wrist']
        axis = K.curve([-.3, 0, 1, 2, 2.6], [s - .3 * (e_ - s), s, e_, w_, w_ + (j['hand'] - w_) * .85])
        end = t['end'] + (t['push'] / .245 if t['end'] > 1.5 else 0)
        self.axis, self.end = axis, end
        g = K.curve([0, .35, 1, 2, 2.6], np.array([t['sleeve'][0], t['sleeve'][0], t['sleeve'][1], t['sleeve'][2], t['sleeve'][2]]) / (2 * np.pi))
        cap = .52
        nc = 6 * S
        q = np.r_[np.linspace(0, cap, nc + 1), np.linspace(cap, end, n_sl - nc + 1)[1:]]
        frame = lambda v: self._frame(axis, v)
        c_, t_, up_, ah_ = frame(np.array([cap]))
        # the bearing of each of the armhole's points round the arm (0 up and out, a quarter turn ahead)
        rel = hole - axis(np.array([.05]))
        phi = np.unwrap(np.arctan2(rel @ ah_[0], rel @ up_[0]))
        even = np.arange(len(hole)) / len(hole) * 2 * np.pi
        phi = phi - phi[0]
        phi = phi * (2 * np.pi / (phi[-1] + (2 * np.pi - phi[-1]))) if phi[-1] < 2 * np.pi else phi
        Q = np.zeros((n_sl + 1, len(hole), 3))
        for i, v in enumerate(q):
            k = np.clip(v / cap, 0, 1)
            a_ = phi * (1 - step(0, 1.2, k)) + even * step(0, 1.2, k)
            c, tt, up, ah = (x[0] for x in frame(np.array([max(v, .0)])))
            ring_ = c + g(np.array([max(v, .0)]))[0] * (up * np.cos(a_)[:, None] + ah * np.sin(a_)[:, None])
            if v < cap:
                c1, t1, up1, ah1 = c_[0], t_[0], up_[0], ah_[0]
                a1 = phi * (1 - step(0, 1.2, 1.0)) + even * step(0, 1.2, 1.0)
                to = c1 + g(np.array([cap]))[0] * (up1 * np.cos(a1)[:, None] + ah1 * np.sin(a1)[:, None])
                Q[i] = hole * (1 - k) + to * k
            else:
                Q[i] = ring_
        Q[1:nc] = d.out(Q[1:nc], lambda p: .7 * ease(p) + .002)
        Q = np.concatenate([Q, Q[:, :1]], 1)

        # ---- sewn together
        N = Net()
        self.parts = {}
        for side in (1, -1):
            f = np.array([side, 1, 1])
            tag = 'l' if side > 0 else 'r'
            mid_ = lambda i, y: ('low', i, 0) if self.closed(y) else ('low', i, 0, tag)

            def low_key(i, k):
                if k == 0:
                    return mid_(i, T_[i][0][1])
                return ('low', i, k, '') if k == half - 1 else ('low', i, k, tag)
            keys = [[low_key(i, k) for k in range(half)] for i in range(nr + 1)]
            self.parts['low_' + tag] = N.panel(keys, T_ * f, side)

            def front_key(i, k):
                if i == 0:
                    return low_key(nr, k)
                if k == 0:
                    return ('cf', i) if self.closed(F_[i][0][1]) else ('cf', i, tag)
                if i == nh and k >= a:
                    return 'seam', k, tag
                if k == nf:
                    return 'hf', nh - i, tag
                return 'f', i, k, tag

            def back_key(i, k):
                if i == 0:
                    return low_key(nr, half - 1 - k)
                if k == 0:
                    return 'cb', i
                if i == nh and k >= a:
                    return 'seam', k, tag
                if k == nb:
                    return 'hb', i, tag
                return 'b', i, k, tag
            self.parts['front_' + tag] = N.panel([[front_key(i, k) for k in range(nf + 1)] for i in range(nh + 1)], F_ * f, side)
            self.parts['back_' + tag] = N.panel([[back_key(i, k) for k in range(nb + 1)] for i in range(nh + 1)], G_ * f, -side)

            def sleeve_key(i, k):
                k = k % len(hole)
                if i:
                    return 'sl', i, k, tag
                if k == 0:
                    return 'seam', nf, tag
                if k < nh:
                    return 'hf', k, tag
                if k <= nh + nu:
                    return low_key(nr, nf + k - nh)
                return 'hb', k - nh - nu, tag
            self.parts['sleeve_' + tag] = N.panel([[sleeve_key(i, k) for k in range(len(hole) + 1)] for i in range(n_sl + 1)], Q * f, side)
        self.v, self.q = N.mesh()

    @staticmethod
    def _bilinear(ys, xs, a, y, x):
        i = np.clip(np.searchsorted(ys, y) - 1, 0, len(ys) - 2)
        x = (np.asarray(x) + np.pi) % (2 * np.pi) - np.pi
        k = np.clip(np.searchsorted(xs, x) - 1, 0, len(xs) - 2)
        f, g = np.clip((y - ys[i]) / (ys[i + 1] - ys[i]), 0, 1), np.clip((x - xs[k]) / (xs[k + 1] - xs[k]), 0, 1)
        return a[i, k] * (1 - f) * (1 - g) + a[i + 1, k] * f * (1 - g) + a[i, k + 1] * (1 - f) * g + a[i + 1, k + 1] * f * g

    def _ahead(self, P, ease, way=1):
        """the places' depth so that they lie on the breast (`way` −1: the back)"""
        P = np.array(P, float)
        z = np.linspace(.26, -.05, 125) * way
        q = np.repeat(P[..., None, :], len(z), -2)
        q[..., 2] = z
        e = ease(P)
        d = self.dummy.f.at(q) - np.asarray(e)[..., None]
        k = np.argmax(d < 0, -1)
        k = np.maximum(k, 1)
        a, b = np.take_along_axis(d, (k - 1)[..., None], -1)[..., 0], np.take_along_axis(d, k[..., None], -1)[..., 0]
        # (what lies beside the body, where nothing is met, stays where it was laid)
        P[..., 2] = np.where((d < 0).any(-1) & (d[..., 0] >= 0), z[k - 1] + (z[k] - z[k - 1]) * np.clip(a / np.maximum(a - b, 1e-6), 0, 1), P[..., 2])
        return P

    def _behind(self, P, ease):
        return self._ahead(P, ease, -1)

    @staticmethod
    def _frame(axis, v):
        c = axis(v)
        t = unit(axis(v + .01) - axis(v - .01))
        # up and out: square to the arm in its own upright plane; ahead: square to both
        ah = np.array([0, 0, 1.0]) - t * t[..., 2:3]
        ah = unit(ah)
        up = np.cross(ah, t)
        return c, t, up * np.sign(up[..., 1:2] + 1e-9), ah


    # ---- how it is held while it settles

    def carry(self):
        """how much each point goes with the arm as it comes down, and how far along the sleeve it lies (0 … 2.4; −1: no sleeve)"""
        w, at, side = np.zeros(len(self.v)), np.full(len(self.v), -1.0), np.sign(self.v[:, 0])
        n = SLEEVE * SUB
        for tag in 'lr':
            ids = self.parts['sleeve_' + tag]
            for i in range(n + 1):
                w[ids[i]] = np.maximum(w[ids[i]], step(-.12, .16, i / n))
                at[ids[i]] = i / n
        return w, at, side

    def posed(self, deg, up):
        """the pattern with the arms lifted by `deg` (Top.DEG as it was cut) and the cuffs pushed up by the share `up`"""
        w, at, side = self.carry()
        s0, s1 = self.j['shoulder'], B.spread(self.sex, deg)['shoulder']
        d = unit(self.j['wrist'] - self.j['elbow'])
        p = self.v * np.stack([side, np.ones_like(side), np.ones_like(side)], -1)
        p = p - d * (self.t['push'] * up * step(.35, 1.0, at))[:, None]
        t = -np.radians(self.DEG - deg) * w
        q = p - s0
        c, n = np.cos(t), np.sin(t)
        p = np.stack([q[:, 0] * c - q[:, 1] * n, q[:, 0] * n + q[:, 1] * c, q[:, 2]], -1) + s0 + (s1 - s0) * w[:, None]
        return p * np.stack([side, np.ones_like(side), np.ones_like(side)], -1)

    def tuck(self):
        """a shirt that is put into the trousers is wider than their band: where each point of its lowest rows lies then (flat before, what is
        too much laid into folds at the sides and behind), and how much shorter its threads round the body are for it, by place"""
        t, v, S = self.t, self.v, SUB
        ys, mid, skin = girths(self.sex)
        sk = np.hstack([skin, skin[:, :1]])
        to, less, row = v.copy(), np.ones(len(v)), np.full(len(v), 1000)
        for tag, side in (('l', 1), ('r', -1)):
            low = self.parts['low_' + tag]
            for i, ids in enumerate(low[:TUCKED + 4 * S]):
                p = v[ids]
                a = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p[:, [0, 2]], axis=0), axis=1))]
                y = t['belt'] - (.033 if self.sex == 'm' else .046) + .0036 * min(i, TUCKED - 1)
                c, th = np.interp(y, ys, mid), np.linspace(0, np.pi, 721)
                r = self._bilinear(ys, THETA, sk, np.full(721, y), th * side) + .0015
                # (its folds, not all alike; none beside the buttons)
                n, far = 21, step(.35, .9, th)
                r = r + .0030 * far * np.cos(n * th + side * 1.7 * np.sin(2.3 * th + side) + (0 if side > 0 else 2.1))
                q = np.stack([r * np.sin(th), c + r * np.cos(th)], -1)
                b = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
                w = .10 + step(.05, .16, a[1:]) * (1 + .25 * np.sin(a[1:] * 31 + side))
                d = np.diff(a)
                k = np.clip(1 - w * (a[-1] - b[-1]) / (w * d).sum(), .35, 1.2)
                at = np.r_[0, np.cumsum(d * k)] * b[-1] / (d * k).sum()
                less[ids], row[ids] = np.r_[k[0], (k[1:] + k[:-1]) / 2, k[-1]], i
                to[ids] = np.stack([side * np.interp(at, b, q[:, 0]), np.full(len(ids), y), np.interp(at, b, q[:, 1])], -1)
        self.tight = 1 - (1 - less) * (1 - step(TUCKED + S, TUCKED + 3 * S, row))
        self.row = row
        return to

    def warp(self, pairs, L, kind):
        """the lengths of a tucked shirt's threads: near the band those round the body are laid together"""
        i, j = pairs[:, 0], pairs[:, 1]
        v, c = self.v, self.tight
        ys, mid, _ = girths(self.sex)
        low = np.maximum(self.row[i], self.row[j]) < 1000
        a = np.arctan2(v[:, 0], v[:, 2] - np.interp(v[:, 1], ys, mid))
        r = np.hypot(v[:, 0], v[:, 2] - np.interp(v[:, 1], ys, mid))
        turn = np.abs((a[i] - a[j] + np.pi) % (2 * np.pi) - np.pi)
        h = np.minimum(turn * (r[i] + r[j]) / 2, L)
        return np.where(low, np.sqrt(np.maximum(L ** 2 - h ** 2, 0) + (h * (c[i] + c[j]) / 2) ** 2), L)

    def hold(self):
        """how firmly each point keeps the place the pattern has it in"""
        t, v = self.t, self.v
        h = np.full(len(v), t.get('firm', 0.0))
        line = self.neckline()
        # the neckline's seam; the cuffs
        d = np.min(np.linalg.norm((np.abs(v) * (1, 0, 0) + v * (0, 1, 1))[:, None] - np.vstack([from_middle(line[:4], 30), from_middle(line[3:][::-1], 30)])[None], axis=-1), 1)
        h = np.maximum(h, 1 - step(.006, .034, d))
        for tag in 'lr':
            ids = self.parts['sleeve_' + tag]
            if t.get('set'):
                # (a tailor's sleeve is lined and falls straight)
                h[ids] = np.maximum(h[ids], t['set'] * np.linspace(0, 1, len(ids))[:, None] ** .5)
            if t['push']:
                h[ids[-1]] = 1
                for i in range(1, 4 if not t.get('rib') else 7):
                    h[ids[-1 - i]] = np.maximum(h[ids[-1 - i]], .55)
        if t.get('open'):
            # (the edges of a front hang from the shoulder: only a breath of help against falling inwards)
            for tag in 'lr':
                for part in ('low_', 'front_'):
                    e = self.parts[part + tag][:, :3]
                    h[e] = np.maximum(h[e], .06 if t['mass'] < .4 else .22)
        if t.get('belt'):
            for tag in 'lr':
                h[self.parts['low_' + tag][:TUCKED]] = 1
        if t.get('pad'):
            s = self.j['shoulder'] + (.01, .03, 0)
            h = np.maximum(h, .5 * (1 - step(.05, .11, np.linalg.norm(np.abs(v) * (1, 0, 0) + v * (0, 1, 1) - s, axis=1))))
        return h

    def body(self):
        """what it lies on: the body in its trousers, and the left arm, which turns about the shoulder"""
        import people_solve as X
        low = self.t['hem'] < .95

        def rump():
            f = B.body(self.sex, .006, arms=False)
            if low:
                rows = np.array(B._TRUNK[self.sex])
                k = rows[:, 0] < B.JOINTS[self.sex]['spine'][1] - SOLE + .02
                f.add(K.trunk(rows[k, 0] + SOLE, rows[k, 1:] + np.array([.008, .008, -.008]), 2.25), .02)
                B.both(f, B.leg(self.sex, .012), .03)
            return f
        f = kept(f'rump-{self.sex}-{int(low)}', rump)
        a = kept(f'arm-{self.sex}', lambda: B.arms(self.sex, h=.005))
        S = B.JOINTS[self.sex]['shoulder']
        a.lo = a.lo - S
        n, out = 9, [X.Solid(f)]
        for side in (1, -1):
            way = [((B.spread(self.sex, self.DEG * (1 - k / (n - 1)))['shoulder']) * (side, 1, 1), self.DEG * (1 - k / (n - 1))) for k in range(n)]
            out.append(X.Solid(a, way, side))
        # (arms and trunk grown together, once the arms are down)
        out.append(X.Solid(kept(f'whole-{self.sex}', lambda: B.body(self.sex, .006)), since=1.0))
        return out

    def settle(self, say=None):
        import people_solve as X
        t, n = self.t, 9
        # (the arms come down evenly, the cuffs go up in the second half)
        poses = [self.posed(self.DEG * (1 - k / (n - 1)), step(.30, 1.0, k / (n - 1))) for k in range(n)]
        if t.get('belt'):
            # (and it goes into the trousers in the first half)
            to = self.tuck()
            low = (self.row < TUCKED)[:, None]
            poses = [np.where(low, p + (to - p) * step(0, .55, k / (n - 1)), p) for k, p in enumerate(poses)]
        return X.settle(self.v, self.q, self.body(), poses, self.hold(), grids=list(self.parts.values()), stiff=t['stiff'], bend=t['bend'], grow=t['grow'], mass=t['mass'], say=say, warp=self.warp if t.get('belt') else None)


def make(name):
    import people_legs as L
    return Top(name) if name in TOPS else L.Skirt(name) if name in L.SKIRTS else L.Trousers(name)


def drape(job):
    out, name = job
    t = time.time()
    g = make(name)
    v = g.settle()
    np.savez(f'{out}/{name.replace(":", "-")}.npz', v=v, q=g.q, cut=g.v, **{f'part_{k}': p for k, p in g.parts.items()})
    return f'{name} {len(v)} points {time.time() - t:.0f} s, from {v.min(0).round(2).tolist()} to {v.max(0).round(2).tolist()}'


def settle(names, folder, jobs=4):
    """settles garments, some at a time, and keeps them in a folder"""
    from multiprocessing import get_context

    import people_cut
    os.makedirs(folder, exist_ok=True)
    for sex in {n[0] for n in names}:
        dummy(sex, Top.DEG), kept(f'whole-{sex}', lambda: B.body(sex, .006))
    with get_context('spawn').Pool(min(jobs, len(names))) as pool:
        for line in pool.imap_unordered(people_cut.drape, [(folder, n) for n in names]):
            print(line, flush=True)


if __name__ == '__main__':
    # people_cut.py <folder> <garment> …
    settle(sys.argv[2:], sys.argv[1])

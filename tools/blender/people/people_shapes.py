"""
Every shape somebody can wear, laid over by its tubes (people_fit.py): which way the rays run, what is painted on it, and
which bones carry it. A shape is a dict: slot, name, and per tube a `Skin`; the weights come from the places alone, so
that whatever is worn together moves together.
"""
import math
import os
import pickle
import sys

import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import people_body as B  # noqa: E402
import people_clothes as C  # noqa: E402
import people_kit as K  # noqa: E402
import people_walk as W  # noqa: E402
from people_fit import SPLIT, TUBES, Cover, Skin, blur, unit  # noqa: E402

SOLE = B.SOLE
#: what moves a vertex: the body's bones, an arm's (relative to the chest; the left one's, of which the right one is the mirror image), the head's (relative to the chest); 31 = the chest itself
CLASS = {'body': 0, 'arm': 1, 'right arm': 2, 'head': 3}
BONE = {n: i for i, n in enumerate(W.BODY)}
UPPER, FORE, HAND, HANG, NECK, HEAD, CHEST = 0, 1, 2, 3, 0, 1, 31
step = K.step


def sexof(kind):
    return kind.split(':')[0]


# ---- weights: functions of places (n × 3) → class, bones (n × 3), shares (n × 3)

def shares(cls, *pairs):
    """the three strongest of (bone, share) pairs"""
    n = max(np.size(w) for _, w in pairs)
    w = np.stack([np.broadcast_to(np.asarray(w, float), (n,)) for _, w in pairs], -1)
    b = np.stack([np.broadcast_to(np.asarray(b, int), (n,)) for b, _ in pairs], -1)
    k = np.argsort(-w, axis=1, kind='stable')[:, :3]
    w, b = np.take_along_axis(w, k, 1), np.take_along_axis(b, k, 1)
    if w.shape[1] < 3:
        w, b = np.pad(w, ((0, 0), (0, 3 - w.shape[1]))), np.pad(b, ((0, 0), (0, 3 - b.shape[1])))
    return np.broadcast_to(np.asarray(cls, int), (n,)).copy(), b, w / np.maximum(w.sum(1), 1e-9)[:, None]


def panels(p, long):
    """the two hinges of the skirt nearest to a place, and how it is shared between them (`long`: one that ends under the knee)"""
    a = (np.arctan2(p[:, 0] / .145, (p[:, 2] + .01) / .10) / (math.pi / 4)) % 8
    i = np.floor(a).astype(int) % 8
    first = BONE['long_0' if long else 'skirt_0']
    return first + i, first + (i + 1) % 8, a - np.floor(a)


def body_weights(sex, swing=.6, long=False):
    """a top's trunk, a skirt: chest, spine, pelvis; below the waist the hinges take over (a woman's top as a skirt under it does)"""
    j = B.JOINTS[sex]
    ys, yc, hip, sh = j['spine'][1], j['chest'][1], j['hip'][1], j['shoulder']
    low = hip - (.07 if sex == 'm' else .13)

    def f(p):
        y = p[:, 1]
        chest, pelvis = step(ys + .05, yc + .03, y), 1 - step(ys - .08, ys + .05, y)
        fall = swing * step(ys - .03, low, y)
        a, b, t = panels(p, long)
        spine = np.clip(1 - chest - pelvis, 0, 1)
        cls, bones, w = shares(CLASS['body'], (BONE['chest'], chest), (BONE['spine'], spine), (BONE['pelvis'], pelvis * (1 - fall)), (a, pelvis * fall * (1 - t)), (b, pelvis * fall * t))
        # round the armhole it goes with the arm
        lift = .5 * step(.105 if sex == 'm' else .092, sh[0] + .01, np.abs(p[:, 0])) * step(yc + .05, sh[1] - .02, y)
        k = lift > .02
        if k.any():
            c2, b2, w2 = shares(CLASS['arm'], (CHEST, 1 - lift), (UPPER, lift))
            c2 = np.where(p[:, 0] > 0, CLASS['arm'], CLASS['arm'] + 1)
            cls[k], bones[k], w[k] = c2[k], b2[k], w2[k]
        return cls, bones, w
    return f


def along_arm(sex, p):
    """0 at the shoulder, 1 at the elbow, 2 at the wrist, 3 at the finger tips"""
    j = B.JOINTS[sex]
    line = K.curve([-.2, 0, 1, 2, 3], [j['shoulder'] + (0, .06, 0), j['shoulder'], j['elbow'], j['wrist'], j['hand']])
    s = np.linspace(-.2, 3, 257)
    d = np.linalg.norm(p[:, None] * (1, 1, 1) - line(s)[None], axis=-1)
    return s[d.argmin(1)]


def arm_weights(sex):
    def f(p):
        s = along_arm(sex, p)
        hand = step(1.88, 2.06, s)
        fore = step(.80, 1.20, s) * (1 - hand)
        inner = (1 - step(-.18, .26, s)) * .9 + .55 * step(.0, -.045, p[:, 0] - B.JOINTS[sex]['shoulder'][0]) * (1 - step(.15, .45, s))
        chest = np.clip(inner, 0, 1)
        return shares(CLASS['arm'], (CHEST, chest), (UPPER, np.clip(1 - chest - fore - hand, 0, 1)), (FORE, fore), (HAND, hand))
    return f


def leg_weights(sex, shoe_on=.45):
    j = B.JOINTS[sex]

    def f(p):
        y, x = p[:, 1], p[:, 0]
        pelvis = step(j['hip'][1] - .10, j['hip'][1] + .06, y)
        shin = 1 - step(j['knee'][1] - .075, j['knee'][1] + .075, y)
        foot = shoe_on * (1 - step(j['ankle'][1] - .01, j['ankle'][1] + .10, y))
        thigh = (1 - pelvis) * (1 - shin)
        left = step(-.022, .022, x)
        return shares(CLASS['body'], (BONE['pelvis'], pelvis), (BONE['thigh_l'], thigh * left), (BONE['thigh_r'], thigh * (1 - left)), (BONE['shin_l'], shin * (1 - foot) * left), (BONE['foot_l'], shin * foot * left))
    return f


def shoe_weights(sex):
    j = B.JOINTS[sex]
    return lambda p: shares(CLASS['body'], (BONE['foot_l'], 1 - step(j['ball'][2] - .025, j['ball'][2] + .015, p[:, 2])), (BONE['toe_l'], step(j['ball'][2] - .025, j['ball'][2] + .015, p[:, 2])))


def head_weights(sex, falls=False):
    j = B.JOINTS[sex]

    def f(p):
        y, z = p[:, 1] - j['head'][1], p[:, 2]
        low = -.030 - .055 * step(.0, .05, z)
        head = step(low - .035, low + .015, y)
        chest = 1 - step(-.055, .0, p[:, 1] - j['neck'][1])
        if falls:
            # hair that lies on the shoulders goes partly with them
            chest = step(-.10, -.26, y) * .85
            head = 1 - chest
        neck = np.clip(1 - head - chest, 0, 1)
        return shares(CLASS['head'], (HEAD, head), (NECK, neck), (CHEST, chest))
    return f


def rigid(cls, bone):
    return lambda p: shares(CLASS[cls] if isinstance(cls, str) else cls, (bone, np.ones(len(p))))


# ---- ways of rays

def along(points, ahead=(0, 0, 1.0), turn=1):
    """rays square to a line: v by its length; th = 0 looks to `ahead`, + to its left (turn = −1: a line that runs up)"""
    P = np.asarray(points, float)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    C_ = K.curve(s / s[-1], P)
    fine = np.linspace(0, 1, 241)
    at = C_(fine)
    T = unit(np.gradient(at, axis=0))
    a = np.asarray(ahead, float)
    a = np.broadcast_to(a, T.shape) if a.ndim == 1 else K.curve(s / s[-1], a)(fine)
    Z = unit(a - T * np.sum(a * T, -1)[..., None])
    X = np.cross(Z, T) * turn

    def way(v, u, th=None):
        g = lambda A: np.stack([np.interp(v, fine, A[:, c]) for c in range(3)], -1)
        th = u * 2 * np.pi - np.pi if th is None else th
        return g(at), g(X) * np.sin(th)[..., None] + g(Z) * np.cos(th)[..., None]
    way.length = float(s[-1])
    return way


def level(th):
    return np.stack([np.sin(th), 0 * th, np.cos(th)], -1)


UP = np.array([0, 1.0, 0])


# ---- drawing on them

def line(d, w=.0015, soft=.0028):
    """1 on a line (d = distance to it)"""
    return 1 - step(w, w + soft, np.abs(d))


def within(d, soft=.0025):
    """1 where d < 0"""
    return step(soft, -soft, d)


def noise(shape, cells, seed, ends=False):
    """soft noise −1 … 1 over a square (it goes round across)"""
    rng = np.random.default_rng(seed)
    a = rng.uniform(-1, 1, (cells[0] + 2, cells[1]))
    r, c = np.linspace(0, cells[0], shape[0]), np.arange(shape[1]) / shape[1] * cells[1]
    i, k = np.floor(r).astype(int), np.floor(c).astype(int)
    f, g = (r - i)[:, None], (c - k)[None]
    f, g = f * f * (3 - 2 * f), g * g * (3 - 2 * g)
    k1 = (k + 1) % cells[1]
    return a[i][:, k] * (1 - f) * (1 - g) + a[i + 1][:, k] * f * (1 - g) + a[i][:, k1] * (1 - f) * g + a[i + 1][:, k1] * f * g


class Ink:
    """gathers what is painted: relief (m), shares of the second and third colour, shade, brightness"""

    def __init__(self, shape):
        self.h, self.b, self.c, self.ao, self.bright = (np.zeros(shape), np.zeros(shape), np.zeros(shape), np.ones(shape), np.ones(shape))

    def seam(self, d, deep=.0012, dark=.22, w=.0012):
        """a sewn line"""
        k = line(d, w, .0045)
        self.h -= deep * k
        self.ao *= 1 - dark * line(d, w, .003)
        return self

    def plate(self, mask, high=.002, dark=.20):
        """a piece of cloth on top of another: it stands `high`, its edge throws a little shade"""
        self.h += high * mask
        edge = blur(mask, 1.2, 1.2) * (1 - mask)
        self.ao *= 1 - np.clip(edge * 2.2, 0, 1) * dark
        return self

    def dot(self, d, r, bright=.5, high=.0015):
        k = within(d - r, .0018)
        self.bright += (bright - self.bright) * k
        self.h += high * k
        return self

    def marks(self):
        return dict(h=self.h, b=self.b, c=self.c, ao=self.ao, bright=self.bright)


# ---- tops

def waist(sex):
    """where trousers and skirts end"""
    return B.JOINTS[sex]['spine'][1] - .010


def trunk_way(sex, kind, tucked=False):
    t, j = C.TOPS[f'{sex}:{kind}'], B.JOINTS[sex]
    rows = np.array(C._HULL[sex])
    ys = rows[:, 0] + SOLE
    mid = lambda y: np.interp(y, ys, (rows[:, 2] + rows[:, 3]) / 2)
    hem, chest = waist(sex) - .012 if tucked else t['hem'] + .004, j['shoulder'][1] - (.13 if sex == 'm' else .115)
    c0 = np.array([0, chest, mid(chest)])
    n, stands = j['neck'], 'collar' in t

    def way(v, u):
        th = TUBES['trunk'].around(u)
        flat = level(th)
        y = hem + (chest - hem) * np.clip(v / .60, 0, 1)
        O = np.stack([0 * y, y, mid(y)], -1)
        # fanned over the shoulders to where the collar is sewn on, or to the neckline's edge
        s = C.seam(sex, dict(t, wide=t.get('wide', .004) + (C.collar_foot(t) + .003 if stands else .004)), th.ravel()).reshape(th.shape + (3,)) - (0 if stands else np.array([0, .003, 0]))
        d = s - c0
        across = np.hypot(d[..., 0], d[..., 2])
        e1 = np.arctan2(d[..., 1], across)
        to = np.stack([d[..., 0], 0 * across, d[..., 2]], -1) / np.maximum(across, 1e-6)[..., None]
        f = np.clip((v - .60) / (.32 if stands else .40), 0, 1)
        az = unit(flat * (1 - f)[..., None] + to * f[..., None])
        e = (e1 * f)[..., None]
        D = az * np.cos(e) + UP * np.sin(e)
        if stands:
            g = np.clip((v - .92) / .08, 0, 1)
            high = np.maximum(C.collar(t, th.ravel()).reshape(th.shape) - .003, .001)
            k = v > .92
            O[k] = np.stack([0 * high, s[..., 1] + high * g, np.full(high.shape, n[2] + .010)], -1)[k]
            D[k] = flat[k]
        return O, D
    return way


def trunk_hull(sex, kind):
    """the trunk's own solid as a tailor's dummy has it: body and ease, shoulders, collar, without sleeves; a distance"""
    t, j, m = C.TOPS[f'{sex}:{kind}'], B.JOINTS[sex], sex == 'm'
    rows = np.array(C._HULL[sex])
    ys = rows[:, 0] + SOLE
    e = np.interp(ys, [t['hem'], j['hip'][1], j['spine'][1], j['chest'][1] + .05, j['shoulder'][1]], t['ease'])
    solid = [K.trunk(ys, rows[:, 1:] + np.stack([e, e, -e], -1), 2.3)[0]]
    n, s, pad = j['neck'], j['shoulder'], t.get('pad', 0)
    rod = K.rod(n + (.030, .006, .004), s + (pad * 1.2 - .02, .002 + pad * .8, -.002), (.030 if m else .025) + t['ease'][4], (.028 if m else .024) + t['ease'][4])
    solid += [rod[0], B.mirror(rod)[0], K.ball(n + (0, .02, -.0), .095 if not t.get('hood') else .15)[0]]
    if t.get('hood'):
        solid.append(K.egg(n + (0, -.03, -.075), (.12, .11, .08))[0])
    return lambda p: np.min([f(p[..., 0], p[..., 1], p[..., 2]) for f in solid], 0)


def reach(hull, O, D, room, top=.42, by=.008):
    """how far a ray goes until it is `room` m (a number, or a function of the place) outside the hull"""
    far, last, on = np.full(O.shape[:-1], .01), np.full(O.shape[:-1], -.05), np.ones(O.shape[:-1], bool)
    for r in np.arange(.01 + by, top, by):
        p = O + D * r
        d = hull(p) - (room(p) if callable(room) else room)
        go = on & (d < 0)
        end = on & ~go
        far = np.where(go, r, np.where(end, r - by + by * np.clip(-last / np.maximum(d - last, 1e-6), 0, 1), far))
        last, on = d, go
    return far


def sleeve_way(sex, kind):
    t, j = C.TOPS[f'{sex}:{kind}'], B.JOINTS[sex]
    s, axis = j['shoulder'], C.sleeve_axis(sex)
    inn = .050 if sex == 'm' else .044
    end = t['end']
    down = [axis(q) for q in ([.30, .62, end - .006] if end < 1.5 else [.30, .70, 1.0, 1.5, end - .012])]
    head = [s + (-inn, -.016, 0), s + (-.012, -.022, 0), s + (.008, -.050, 0)]
    if end >= 1.5:
        return along(head + down), None
    # a short sleeve, then the bare arm down to the wrist
    a = along(head + down)
    b = along([axis(end - .03), axis(1.0), axis(1.5), axis(2.03)])
    cut = .5

    def way(v, u):
        lower = v > cut
        Oa, Da = a(np.clip(v / (6 / 13), 0, 1), u)
        Ob, Db = b(np.clip((v - 7 / 13) / (6 / 13), 0, 1), u)
        k = lower[..., None]
        return np.where(k, Ob, Oa), np.where(k, Db, Da)
    return way, cut


def lapels(x, y, top, button, open_, wide, notch=.70):
    """A tailored front: how far a place is outside the opening, outside the lapel; the notch's line."""
    t = np.clip((y - button) / (top - button), 0, 1.15)
    edge = open_ * t ** .85
    lap = edge + wide * np.where(t < notch, (t / notch) ** .75, 1 - .35 * step(notch, notch + .02, t))
    ax = np.abs(x)
    nick = line(y - (button + (top - button) * notch) - (ax - edge) * .35, .0008, .0025) * (ax > edge + wide * .38) * (ax < lap + .002)
    return ax - edge, ax - lap, nick, t


def top_marks(sex, kind, cover, cloth):
    """what is on a trunk"""
    t, j, m = C.TOPS[f'{sex}:{cloth}'], B.JOINTS[sex], sex == 'm'
    P, v, ink = cover.P, cover.v[:, None] * np.ones_like(cover.P[..., 0]), Ink(cover.P.shape[:2])
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    th = TUBES['trunk'].around(cover.u)[None] * np.ones_like(x)
    front, back = np.cos(th) > .1, np.cos(th) < -.1
    n, k = j['neck'], 1 if m else .905
    s = lambda h: h * k + SOLE            # heights as on the man
    hem = t['hem']
    band = step(.915, .925, v) if 'collar' in t else 0 * v
    if kind in ('suit', 'coat', 'jacket', 'wcoat'):
        button = {'suit': s(1.005), 'coat': s(1.05), 'jacket': s(1.03), 'wcoat': s(1.08)}[kind]
        wide = {'suit': .066, 'coat': .076, 'jacket': .056, 'wcoat': .078}[kind]
        open_ = {'suit': .064, 'coat': .058, 'jacket': .062, 'wcoat': .060}[kind]
        top = n[1] - .035
        a, lap, nick, q = lapels(x, y, top, button, open_, wide)
        f = front & (y > button - .004)
        inner = within(a, .002) * f
        ink.plate((1 - inner) * within(lap, .002) * f, .0035, .35)
        ink.h -= .0045 * inner
        ink.ao *= 1 - .38 * inner * step(-.022, 0, a)
        ink.h -= .002 * nick * f
        ink.ao *= 1 - .4 * nick * f
        ink.b = np.maximum(ink.b, inner)
        # the front's edge down to the hem, curving away
        low = np.clip((button - y) / (button - hem), 0, 1)
        double = kind == 'wcoat'
        d = x + (.050 if double else .004) + .055 * low ** 4
        if not double or True:
            ink.seam(np.where(front & (y < button), d, 9), .0030, .45, .0014)
        rows = {'suit': [0, -.100], 'coat': [0, -.120, -.240], 'jacket': [0], 'wcoat': [0, -.115, -.230]}[kind]
        for r in rows:
            for bx in ((-.045, .045) if double else (.008,)):
                ink.dot(np.where(front, np.hypot(x - bx, y - (button + r - .008)), 9), .0095, .42)
        # pockets: two flaps low, one strip on the chest
        py = {'suit': s(.905), 'coat': s(.885), 'jacket': s(.930), 'wcoat': s(.905)}[kind]
        for side in (1, -1):
            px, py_ = side * x - .118 * k, y - py - .10 * (side * x - .118 * k)
            box = np.maximum(np.abs(px) - .062 * k, np.abs(py_) - .022)
            ink.plate(within(np.where(front, box, 9), .002), .0028, .35)
        if kind in ('suit', 'coat'):
            box = np.maximum(np.abs(x - .092) - .048, np.abs(y - s(1.225) - .12 * (x - .092)) - .011)
            ink.plate(within(np.where(front, box, 9), .002), .0022, .28)
        # darts, side seams, the back's middle seam and its vent
        ink.seam(np.where(front & (y < s(1.17)) & (y > py + .03), np.abs(x) - .078 * k, 9), .0010, .10)
        ink.seam(np.where(back, x, 9), .0010, .14)
        ink.seam(np.where(back & (y < hem + (.22 if kind == 'suit' else .34)), x - .004, 9), .0040, .55, .0016)
        for side in (1, -1):
            ink.seam(np.where(back, side * x - .125 * k + .03 * np.clip(s(1.2) - y, 0, .2), 9), .0010, .12)
        if kind == 'wcoat':
            # a belt, tied before
            belt = within(np.abs(y - s(1.035) - .008 * np.sin(6 * x)) - .021, .002)
            ink.plate(belt, .0060, .45)
            knot = within(np.where(front, np.hypot((x + .012) * .8, y - s(1.035)) - .026, 9), .003)
            ink.plate(knot, .0070, .4)
            for bx, sl in ((-.030, .10), (.012, -.06)):
                ink.plate(within(np.where(front & (y < s(1.03)) & (y > s(.86)), np.abs(x - bx - sl * (y - s(1.03))) - .016, 9), .002), .0035, .35)
        if m:
            # the shirt's collar over the coat's own: a finger's breadth behind, all of it before
            up = np.clip((v - .92) / .08, 0, 1) * band
            shirt = np.where(front | (np.abs(th) < 1.9), 1, 0) * step(.02, .10, up) + step(.60, .66, up) * (np.abs(th) >= 1.9)
            shirt = np.clip(shirt, 0, 1) * (band > .5)
            ink.b = np.maximum(ink.b, shirt)
            ink.ao *= 1 - .35 * line(up - .62, .01, .06) * (np.abs(th) >= 1.9)
            # its two points
            q = np.abs(x)
            leaf = np.maximum(np.maximum((n[1] - .020 - y) - .052 * k, q - .064 * k), .012 - q + .55 * (n[1] - .028 - y))
            ink.plate(within(np.where(front, leaf, 9), .002) * inner, .0030, .45)
            # the tie: a knot, the blade
            ky = n[1] - .052
            wt = np.where(y > ky - .034, .0165 - .10 * np.clip(ky - y, 0, .04), .0130 + .055 * np.clip(ky - .034 - y, 0, .4))
            tie = within(np.where(front & (y < ky + .012), q - wt, 9), .0018) * inner
            ink.plate(tie, .0045, .45)
            ink.c = np.maximum(ink.c, tie)
            ink.seam(np.where(front & (tie > .5), y - (ky - .034), 9), .003, .4)
        else:
            # what is worn under it closes at the neck
            ink.seam(np.where(front & (inner > .5), y - (n[1] - .100), 9), .0014, .16)
    elif kind == 'shirt':
        ink.seam(np.where(front & (v < .93), np.abs(x + .001) - .0165, 9), .0009, .13)
        ink.h += .0012 * within(np.where(front & (v < .93), np.abs(x) - .0165, 9), .002)
        for i in range(7):
            ink.dot(np.where(front, np.hypot(x, y - (n[1] - .095 - .088 * i)), 9), .0052, .74, .0010)
        q = np.abs(x)
        leaf = np.maximum(np.maximum((n[1] - .020 - y) - .060, q - .072), .006 - q + .50 * (n[1] - .022 - y))
        ink.plate(np.maximum(within(np.where(front, leaf, 9), .002), band * step(.93, .945, v)), .0030, .42)
        ink.seam(np.where(back, y - s(1.345), 9), .0010, .15)
        box = np.maximum(np.abs(x - .088) - .055, np.abs(y - s(1.205)) - .060)
        ink.plate(within(np.where(front, box, 9), .002), .0012, .18)
        ky = n[1] - .050
        wt = np.where(y > ky - .034, .0165 - .10 * np.clip(ky - y, 0, .04), .0130 + .055 * np.clip(ky - .034 - y, 0, .4))
        ink.c = within(np.where(front & (y < ky + .012), q - wt, 9), .0018)
    elif kind in ('blouse',):
        ink.seam(np.where(front, np.abs(x) - .014, 9), .0008, .12)
        for i in range(6):
            ink.dot(np.where(front, np.hypot(x, y - (n[1] - .115 - .080 * i)), 9), .0046, .78, .0010)
        ink.seam((v - .965) * .4, .0012, .20)
        ink.b = step(.962, .968, v)
    elif kind in ('knit', 'cardigan'):
        rib = t.get('rib', .05)
        ink.seam(y - (hem + rib), .0014, .14, .002)
        lowrib = within(y - (hem + rib), .003)
        ink.h += .0009 * np.sin(cover.u[None] * 2 * np.pi * 60) * np.maximum(lowrib, step(.955, .965, v))
        ink.seam((v - .958) * .42, .0016, .22, .002)
        ink.b = 0 * v
        if kind == 'cardigan':
            q = np.clip((n[1] - .06 - y) / (n[1] - .06 - hem), 0, 1)
            w = .052 - .020 * q + .034 * q ** 3
            inner = within(np.where(front, np.abs(x) - w, 9), .002)
            edge = within(np.where(front, np.abs(np.abs(x) - w - .015) - .015, 9), .002)
            ink.b = inner
            ink.h -= .006 * inner
            ink.ao *= 1 - .45 * inner * step(-.024, 0, np.abs(x) - w)
            ink.plate(edge, .0022, .35)
            for i in range(5):
                ink.dot(np.where(front, np.hypot(x + w + .015, y - (n[1] - .19 - .085 * i)), 9), .0070, .55)
        else:
            # a shirt's or a vest's edge at the neck
            ink.b = step(.990, .996, v)
    elif kind == 'tee':
        ink.seam((v - .952) * .42, .0014, .16, .002)
        ink.seam(y - (hem + .020), .0008, .10)
        for side in (1, -1):
            ink.seam(np.where(y > j['shoulder'][1] - .08, side * th - 1.62, 9) * .10, .0008, .10)
    elif kind == 'hoodie':
        rib = .055
        ink.seam(y - (hem + rib), .0016, .16, .002)
        ink.h += .0010 * np.sin(cover.u[None] * 2 * np.pi * 56) * within(y - (hem + rib), .003)
        # the pouch, the strings, the hood's edge
        q = np.maximum(np.maximum(np.abs(x) - .145 * k, y - s(1.075)), np.abs(x) - .145 * k + .85 * np.clip(y - s(.955), 0, .2))
        pouch = within(np.where(front & (y > hem + rib + .004), q, 9), .002)
        ink.plate(pouch, .0030, .35)
        for side in (1, -1):
            wave = side * (.030 + .010 * np.sin((n[1] - y) * 22 + side))
            cord = within(np.where(front & (y < n[1] - .055) & (y > n[1] - .215), np.abs(x - wave) - .0036, 9), .0016)
            ink.plate(cord, .0045, .40)
            ink.b = np.maximum(ink.b, cord)
        ink.ao *= 1 - .30 * band * step(.985, 1, v)
        ink.seam((v - .922) * .5, .0040, .45, .003)
    elif kind in ('blouson', 'rider'):
        rib = .05
        ribs = within(y - (hem + rib), .003)
        ink.seam(y - (hem + rib), .0024, .25, .002)
        ink.h += .0012 * np.sin(cover.u[None] * 2 * np.pi * 56) * ribs
        zip_ = within(np.where(front, np.abs(x) - .0050, 9), .0016)
        ink.h -= .0020 * zip_
        ink.ao *= 1 - .3 * line(np.where(front, np.abs(x) - .0085, 9), .0008, .003)
        ink.bright += (.55 - ink.bright) * zip_
        for side in (1, -1):
            px, py = side * x - .125, y - s(.985) - .35 * 0
            slit = np.maximum(np.abs(px * .92 + py * .38) - .0045, np.abs(py * .92 - px * .38) - .075)
            ink.seam(np.where(front, np.maximum(slit, 0), 9), .0030, .45, .0018)
            ink.seam(np.where(y > j['shoulder'][1] - .11, side * th - 1.62, 9) * .10, .0012, .14)
        ink.b = ribs
        if kind == 'rider':
            # shoulders in the second colour, a band that throws light back round the chest
            ink.b = np.maximum(ribs * 0, step(s(1.262), s(1.268), y + .012 * np.cos(2 * th)))
            ink.seam(y + .012 * np.cos(2 * th) - s(1.265), .0014, .2)
            ink.c = within(np.abs(y - s(1.170)) - .024, .002)
            ink.seam(np.abs(y - s(1.170)) - .026, .0010, .16)
        ink.seam((v - .922) * .5, .0025, .35, .003)
    return ink.marks()


def sleeve_marks(sex, kind, cover, cloth):
    t = C.TOPS[f'{sex}:{cloth}']
    P, ink = cover.P, Ink(cover.P.shape[:2])
    v = cover.v[:, None] * np.ones_like(P[..., 0])
    long = cover.way.length if hasattr(cover.way, 'length') else .55
    end = (1 - v) * long
    if t['end'] < 1.5:
        # (the arm below a short sleeve is skin)
        ink.b = step(.495, .505, v)
        ink.ao *= 1 - .55 * step(.46, .50, v) * (1 - step(.54, .66, v))
        ink.seam(np.where(v < .46, (v - .425) * .6, 9), .0008, .10)
        return ink.marks()
    if kind in ('shirt', 'blouse'):
        ink.plate(within(end - .062, .002), .0014, .24)
    elif kind in ('suit', 'jacket', 'coat', 'wcoat'):
        for i in range(3 if kind != 'coat' else 2):
            ink.dot(np.hypot((np.abs(cover.u[None] - .13)) * .26, end - .030 - .018 * i), .0060, .45)
        if kind == 'wcoat':
            ink.plate(within(np.abs(end - .075) - .014, .002), .0030, .35)
    elif kind in ('knit', 'cardigan', 'hoodie', 'blouson', 'rider'):
        cuff = within(end - .062, .003)
        ink.seam(end - .062, .0020, .22, .002)
        ink.h += .0010 * np.sin(cover.u[None] * 2 * np.pi * 26) * cuff
        if kind == 'blouson':
            ink.b = cuff
        if kind == 'rider':
            ink.b = 1 - step(.30, .31, v + .02 * np.cos(cover.u[None] * 2 * np.pi))
            ink.c = within(np.abs(v - .44) * long - .017, .002)
    # the head of the sleeve is sewn in
    ink.seam((v - .075) * long, .0016, .18, .002)
    return ink.marks()


#: name → (the cloth it is cut from, tucked into the trousers)
TOPS = {
    'm:suit': 'suit', 'm:shirt': 'shirt', 'm:knit': 'knit', 'm:tee': 'tee', 'm:hoodie': 'hoodie', 'm:blouson': 'blouson', 'm:rider': 'blouson', 'm:coat': 'coat',
    'w:blouse': 'blouse', 'w:knit': 'knit', 'w:tee': 'tee', 'w:jacket': 'jacket', 'w:cardigan': 'cardigan', 'w:coat': 'coat', 'w:hoodie': 'hoodie',
}


def bare_mesh(sex, _kept={}):
    """the body's skin, fine enough for an arm or a leg"""
    if sex not in _kept:
        f = B.body(sex, .0045, hands=False, feet=False)
        v, q = f.mesh()
        _kept[sex] = (K.smooth(v, q, 2), q)
    return _kept[sex]


def top(name, folder):
    sex, kind = name.split(':')
    cloth = TOPS[name]
    d = np.load(f'{folder}/{sex}-{cloth}.npz')
    mesh = (d['v'], d['q'])
    j, t = B.JOINTS[sex], C.TOPS[f'{sex}:{cloth}']
    paint = 'wcoat' if name == 'w:coat' else kind
    tucked = kind in ('shirt', 'blouse')
    hull = trunk_hull(sex, cloth)
    # (by the shoulder what is further out than that is the inside of a sleeve; below, a loose garment hangs as it likes)
    sh = j['shoulder']
    room = lambda p: .030 + .085 * (1 - step(sh[1] - .42, sh[1] - .27, p[..., 1]))
    c = Cover('trunk', (240, 224), trunk_way(sex, cloth, tucked), .5, lambda O, D: reach(hull, O, D, room)).meet(mesh)
    # Under the arms the cloth has no side of its own (there it goes over into the sleeve): the dummy's, a little wider.
    clean = reach(hull, c.O, c.D, 0)
    at = c.O + c.D * clean[..., None]
    th = TUBES['trunk'].around(c.u)[None]
    side = step(.50, .82, np.abs(np.sin(th))) * step(sh[1] - .36, sh[1] - .25, at[..., 1])
    # (nor where the hand hangs against the hip: there it goes over into the cuff)
    cuff = c.hit & (c.P[..., 1] < sh[1] - .22) & C.of_sleeve(sex, cloth, c.P.reshape(-1, 3)).reshape(c.hit.shape)
    side = np.maximum(side, np.clip(2.2 * blur(cuff.astype(float), 4, 5), 0, 1))
    d = np.where(c.hit, c.r, clean + .040) - clean
    d = np.where(d > .010, .010 + .006 * (1 - np.exp(-np.maximum(d - .010, 0) / .006)), d)
    c.r = c.r * (1 - side) + (clean + blur(d, 3, 2)) * side
    if tucked:
        # it falls a little over the belt and goes in behind it
        w, y = waist(sex), c.O[..., 1]
        low = c.v[:, None] < .60
        c.r = c.r + low * (.007 * np.exp(-((y - w - .050) / .030) ** 2) - .020 * (1 - step(w - .006, w + .024, y)))
    c.P = c.O + c.D * c.r[..., None]
    cloth_n = c.N
    c.slopes()
    c.N = unit(cloth_n * (1 - side)[..., None] + c.N * side[..., None])
    marks = top_marks(sex, paint, c, cloth)
    # (over the shoulder the trunk dives under the head of the sleeve, and the sleeve under the trunk: one line, the seam)
    dive = step(sh[0] - .024, sh[0] + .012, np.abs(c.P[..., 0])) * step(sh[1] - .10, sh[1] - .04, c.P[..., 1])
    c.r = c.r - .022 * dive
    c.P = c.O + c.D * c.r[..., None]
    trunk = Skin(c, marks, turn_in=.014, weigh=body_weights(sex, 1.0 if sex == 'w' else .75 if kind == 'coat' else .45))
    way, cut = sleeve_way(sex, cloth)
    c = Cover('sleeve', (96, 160), way, .100)
    c.meet((0, cut, mesh), (cut, 1, bare_mesh(sex))) if cut else c.meet(mesh)
    marks = sleeve_marks(sex, paint, c, cloth)
    # (and the cuff into the hip: from the elbow on no ring is much wider to one side than to the others)
    most = np.where(c.v[:, None] > .45, 1.25 * np.median(c.r, 1, keepdims=True), .095)
    over = step(.0, .010, c.r - most) * (c.v[:, None] > .45)
    c.r = np.minimum(np.minimum(c.r, most), .095) - .020 * (1 - step(.0, .075, c.v[:, None]))
    c.P = c.O + c.D * c.r[..., None]
    if over.any():
        own = c.N
        c.slopes()
        over = np.clip(1.5 * blur(over, 2, 2), 0, 1)[..., None]
        c.N = unit(own * (1 - over) + c.N * over)
    sleeve = Skin(c, marks, turn_in=.012 if not cut else .002, weigh=arm_weights(sex))
    return dict(slot='top', name=name, tubes={'trunk': trunk, 'sleeve': sleeve})


# ---- trousers, legs, skirts

def seat_way(sex):
    j = B.JOINTS[sex]
    lo, hi = j['hip'][1] - .078, j['spine'][1] - .010
    rows = np.array(B._TRUNK[sex])
    mid = lambda y: np.interp(y, rows[:, 0] + SOLE, (rows[:, 2] + rows[:, 3]) / 2)

    def way(v, u):
        y = lo + (hi - lo) * v
        return np.stack([0 * y, y, mid(y)], -1), level(u * 2 * np.pi - np.pi)
    return way


def leg_way(sex, low):
    j = B.JOINTS[sex]
    h, k, a = j['hip'], j['knee'], j['ankle']
    foot = np.array([a[0], min(low + .004, a[1] - .02), a[2] + .012])
    return along([h + (0, .015, 0), h + (.002, -.16, .002), k + (0, .12, 0), k, k + (0, -.18, 0), foot + (0, max(.10 - (foot[1] - SOLE), .03), 0), foot])


def middle(O, D):
    """no further than the plane between the legs"""
    x = O[..., 0]
    return np.where(D[..., 0] < -1e-3, (x - .0025) / np.maximum(-D[..., 0], 1e-3), .30)


#: how wide a trouser leg ends: to its sides, before, behind (m from the middle of the ankle); how high over it that begins
HEMS = {'m:slacks': (.061, .084, .070, .20), 'm:jeans': (.060, .080, .068, .17), 'm:wide': (.088, .108, .092, .24), 'w:slim': (.0455, .060, .054, .17), 'w:flow': (.098, .118, .104, .26)}


def bottom(name, folder):
    sex, kind = name.split(':')
    j = B.JOINTS[sex]
    bare = kind == 'bare'
    if bare:
        mesh, low = bare_mesh(sex), j['ankle'][1] - .045
    else:
        d = np.load(f'{folder}/{sex}-{kind}.npz')
        mesh, low = (d['v'], d['q']), C.TROUSERS[name][1]
    tubes = {}
    if not bare:
        c = Cover('seat', (224, 64), seat_way(sex), .34).meet(mesh)
        # (what is worn over it lies outside it)
        c.r = c.r - .012 * step(j['hip'][1] - .03, j['hip'][1] + .05, c.O[..., 1])
        c.P = c.O + c.D * c.r[..., None]
        ink = Ink(c.r.shape)
        x, y = c.P[..., 0], c.P[..., 1]
        th = c.u[None] * 2 * np.pi - np.pi
        front, back = np.cos(th) > 0, np.cos(th) < 0
        top_ = c.O[-1, 0, 1]
        belt = within(top_ - .036 - y, .002)
        ink.plate(belt, .0022, .35)
        ink.b = belt
        ink.dot(np.where(front, np.maximum(np.abs(x) - .018, np.abs(y - top_ + .018) - .014) + .001, 9), .0, 1.9, .002)
        ink.seam(np.where(front & (y < top_ - .036), x - .004, 9), .0014, .20)
        ink.seam(np.where(back & (y < top_ - .036), x, 9), .0014, .20)
        for side in (1, -1):
            ink.seam(np.where(front & (y > top_ - .19) & (y < top_ - .036), side * x - .150 + .22 * (top_ - .036 - y), 9), .0016, .30)
            if kind == 'jeans':
                box = np.maximum(np.abs(side * x - .078) - .062, np.abs(y - (top_ - .165)) - .068 + .012 * (1 - np.abs(side * x - .078) / .062))
                ink.plate(within(np.where(back, box, 9), .002), .0016, .30)
            elif kind != 'flow':
                ink.seam(np.where(back & (np.abs(side * x - .080) < .058), y - (top_ - .115), 9), .0020, .35)
        if kind == 'jeans':
            ink.bright *= 1 + .10 * np.exp(-((th - .55) / .35) ** 2) + .10 * np.exp(-((th + .55) / .35) ** 2)
        tubes['seat'] = Skin(c, ink.marks(), weigh=leg_weights(sex))
    c = Cover('leg', (128, 256), leg_way(sex, low), .30, middle, gaps=.22).meet(mesh)
    y, th = c.O[..., 1], c.u[None] * 2 * np.pi - np.pi
    if not bare:
        # Its end hangs over the shoe as it was cut (draped, it lay crumpled on top of it): straight down from the calf.
        a, before, behind, high = HEMS[name]
        t = 1 / np.sqrt((np.sin(th) / a) ** 2 + (np.cos(th) / np.where(np.cos(th) > 0, before, behind)) ** 2)
        k = 1 - step(low + .02, high, y)
        # (it breaks over the instep: two soft folds)
        t = t + .0045 * np.exp(-(th / .9) ** 2) * np.sin((y - low) * 2 * np.pi / .062) * step(low + .01, low + .04, y) * step(low + .16, low + .08, y)
        cloth_n = c.N
        c.r = c.r * (1 - k) + t * k
        c.P = c.O + c.D * c.r[..., None]
        c.slopes()
        c.N = unit(cloth_n * (1 - k)[..., None] + c.N * k[..., None])
    c.r = np.minimum(c.r, middle(c.O, c.D))
    c.P = c.O + c.D * c.r[..., None]
    ink = Ink(c.r.shape)
    y = c.P[..., 1]
    if bare:
        # socks to under the knee; their edge
        high = j['knee'][1] - .075
        ink.b = within(y - high, .002)
        ink.seam(y - high, .0010, .12)
    else:
        end = y - low
        ink.seam(end - .030, .0008, .10)
        if kind in ('slacks', 'wide', 'flow'):
            crease = np.exp(-(np.angle(np.exp(1j * (th - .06))) / .10) ** 2) + np.exp(-(np.angle(np.exp(1j * (th - np.pi + .06))) / .10) ** 2)
            ink.h += (.0016 if kind != 'flow' else .0026) * crease * step(j['hip'][1] - .02, j['hip'][1] - .16, y)
        for at in (1.62, -1.62):
            ink.seam((th - at) * .062, .0012 if kind != 'jeans' else .0022, .14 if kind != 'jeans' else .26)
        if kind == 'jeans':
            k_ = np.exp(-(th / .75) ** 2)
            ink.bright *= 1 + .30 * k_ * np.exp(-((y - j['knee'][1] - .13) / .20) ** 2) + .12 * k_ + .10 * noise(c.r.shape, (24, 10), 5)
            ink.bright *= 1 + .12 * line((np.abs(th) - 1.62) * .062, .001, .006) + .14 * line(end - .008, .003, .006)
    tubes['leg'] = Skin(c, ink.marks(), turn_in=.014 if not bare else .001, weigh=leg_weights(sex, .45 if not bare else 1.0))
    return dict(slot='bottom', name=name, tubes=tubes)


# tops that hang over a skirt (a blouse is tucked in, a coat is wide enough)
OVER = ('hoodie', 'cardigan', 'knit', 'tee', 'jacket')


def skirt(name, folder):
    sex, kind = name.split(':')
    j = B.JOINTS[sex]
    d = np.load(f'{folder}/{sex}-{kind}.npz')
    _, hip, hem, low, pleats, _, _, _, _ = C.SKIRTS[name]
    lo, hi = low + .004, j['spine'][1] - .010
    rows = np.array(B._TRUNK[sex])
    mid = lambda y: np.interp(y, [low, *(rows[:, 0] + SOLE)], [(hem[1] + hem[2]) / 2, *((rows[:, 2] + rows[:, 3]) / 2)])

    def way(v, u):
        y = lo + (hi - lo) * v
        return np.stack([0 * y, y, mid(y)], -1), level(u * 2 * np.pi - np.pi)
    c = Cover('skirt', (320, 160), way, .45).meet((d['v'], d['q']))
    c.r = c.r - .012 * step(j['hip'][1] - .05, j['hip'][1] + .04, c.O[..., 1])
    # Under a top that hangs over it, it keeps within its cloth (they were draped apart, and it came through at the hems);
    # below that it may fall out again.
    most, y = np.full((160, 80), np.inf), None
    for t in OVER:
        m = np.load(f'{folder}/{sex}-{t}.npz')
        o = Cover('skirt', (80, 160), way, .30).meet((m['v'], m['q']))
        r, y = np.where(o.hit, o.r, np.inf), o.O[..., 1]
        for i in range(158, -1, -1):
            r[i] = np.where(o.hit[i], r[i], r[i + 1] + 1.1 * (y[i + 1] - y[i]))
        most = np.minimum(most, r)
    most = blur(np.repeat(np.where(np.isfinite(most), most, .45), 4, 1), 2, 6) - .012
    within_ = np.clip(blur(step(.0, .004, c.r - most), 2, 4), 0, 1)[..., None]
    c.r, own = np.minimum(c.r, most), c.N
    c.P = c.O + c.D * c.r[..., None]
    c.slopes()
    c.N = unit(own * (1 - within_) + c.N * within_)
    ink, y = Ink(c.r.shape), c.P[..., 1]
    th = c.u[None] * 2 * np.pi - np.pi
    band = within(hi - .032 - y, .002)
    ink.plate(band, .0018, .30)
    ink.b = 0 * band
    ink.seam(y - (low + .024), .0007, .09)
    if kind == 'tight':
        ink.seam(np.where(np.cos(th) < 0, c.P[..., 0], 9), .0012, .16)
        ink.seam(np.where((np.cos(th) < 0) & (y < low + .17), c.P[..., 0] - .004, 9), .0040, .55, .0016)
    if pleats:
        a = (np.arctan2(c.P[..., 0], c.P[..., 2] + .02) * pleats / (2 * np.pi)) % 1
        if kind == 'pleats':
            ink.ao *= 1 - .30 * np.exp(-(((a + .5) % 1 - .5) / .10) ** 2) * step(hi - .10, low + .10, y)
    return dict(slot='skirt', name=name, tubes={'skirt': Skin(c, ink.marks(), turn_in=.010, tight=.20, weigh=body_weights(sex, 1.0, kind in ('flare', 'long')))})


# ---- shoes and hands

def shoe(name):
    sex, kind = name.split(':')
    j, m = B.JOINTS[sex], sex == 'm'
    f = K.Field((.03, -.02, -.16), (.18, .24, .26), .0022)
    C.shoe(f, sex, kind)
    v, q = f.mesh()
    v = K.smooth(v, q, 1)
    z0, z1 = v[:, 2].min() + .001, v[:, 2].max() - .001
    x = lambda z: j['ball'][0] + (z - j['ball'][2]) * .05
    ax = [np.array([x(z), .030, z]) for z in np.linspace(z0, z1, 7)]
    c = Cover('shoe', (112, 96), along(ax, UP), .20).meet((v, q))
    if kind != 'boot':
        # (what stands higher than the ankle is inside the trousers: narrower than these are there)
        a, k = j['ankle'], 1 - .26 * step(.080, .120, c.P[..., 1])
        c.P[..., 0], c.P[..., 2] = a[0] + (c.P[..., 0] - a[0]) * k, a[2] + (c.P[..., 2] - a[2]) * k
    ink = Ink(c.r.shape)
    y, z = c.P[..., 1], c.P[..., 2]
    thick = {'leather': .026, 'sneaker': .030, 'pump': .022, 'boot': .028}[kind]
    sole = within(y - thick * .86, .0015)
    ink.b = sole
    ink.seam(y - thick * .86, .0014, .45)
    a, b = j['ankle'], j['ball']
    top_ = np.abs(c.P[..., 0] - x(z))
    if kind == 'sneaker':
        lace = (z > a[2] + .055) & (z < b[2] - .005) & (y > .035)
        k = within(np.where(lace, top_ - .017, 9), .002) * (.5 + .5 * np.sign(np.sin(z * 2 * np.pi / .017)))
        ink.c = k
        ink.h += .0016 * k
        ink.seam(np.where(y > thick, z - (b[2] + .035) + top_ * .5, 9), .0010, .22)
    elif kind == 'leather':
        ink.seam(np.where(y > thick, z - (b[2] + .012), 9), .0010, .25)
        ink.seam(np.where((y > thick) & (z < b[2]), top_ - .020, 9), .0010, .22)
    elif kind == 'pump':
        # the foot's skin above the opening
        ink.c = within(-(y - (thick + .016 + .30 * np.clip(a[2] + .02 - z, 0, .1) + .10 * np.clip(z - b[2] + .01, 0, .1))), .002) * (z < b[2] + .030)
    return dict(slot='shoes', name=name, tubes={'shoe': Skin(c, ink.marks(), closed=(True, True), weigh=shoe_weights(sex))})


def hand(name):
    """`m:rest`: hanging, the fingers a little bent; `m:grip`: round a handle, a shaft, a telephone"""
    sex, kind = name.split(':')
    j, s = B.JOINTS[sex], 1.0 if sex == 'm' else .905
    curl = 1.0 if kind == 'rest' else 2.7
    w = j['wrist']
    tubes = {}
    for part, size in (('palm', (80, 96)), ('thumb', (40, 48))):
        f = K.Field(w + (-.11, -.24, -.07), w + (.08, .05, .16), .0020)
        lines = hand_parts(f, sex, curl, part)
        v, q = f.mesh()
        v = K.smooth(v, q, 1)
        pts, ahead = lines
        c = Cover(part, size, along(pts, ahead), .065).meet((v, q), outside=part == 'palm')
        ink = Ink(c.r.shape)
        t = c.v[:, None]
        if part == 'palm':
            ink.ao *= 1 - .10 * step(.45, .60, t)
        nail = step(.90, .93, t) * (np.abs(c.u[None] - .5) < .18)
        ink.bright += .10 * nail
        # (a little redder over the knuckles and at the tips)
        for at_, how in ((.40, .34), (.66, .24), (.95, .26)) if part == 'palm' else ((.55, .24), (.95, .26)):
            ink.c = np.maximum(ink.c, how * np.exp(-((t - at_) / .055) ** 2) * np.ones(c.r.shape))
        tubes[part] = Skin(c, ink.marks(), closed=(False, True), tight=.22, weigh=arm_weights(sex))
    return dict(slot='hand', name=name, tubes=tubes)


def hand_parts(f, sex, curl, part):
    """the palm with its fingers, or the thumb alone (as people_body.hand builds them); returns the line inside it and its front"""
    j, s = B.JOINTS[sex], 1.0 if sex == 'm' else .905
    w, d = j['wrist'], unit(j['hand'] - j['wrist'])
    ahead = unit(np.array([0, 0, 1.0]) - d * d[2])
    out = np.cross(ahead, d)
    out *= np.sign(out[0])
    at = lambda along_, across, up: w + s * (d * along_ + ahead * across + out * up)
    r = lambda v: v * s
    if part == 'thumb':
        grip = curl > 2
        p = [(.004, .014, -.004), (.052, .045, -.014), (.084, .048, -.022), (.108, .044, -.030)] if not grip else [(.004, .014, -.006), (.050, .038, -.026), (.074, .026, -.046), (.088, .006, -.052)]
        f.add(K.rod(at(*p[0]), at(*p[1]), r(.0125), r(.0112)), .010)
        f.add(K.rod(at(*p[1]), at(*p[2]), r(.0104), r(.0090)), .004)
        f.add(K.rod(at(*p[2]), at(*p[3]), r(.0092), r(.0072)), .004)
        e = np.array(p[3]) + unit(np.array(p[3]) - np.array(p[2])) * .006
        return [at(*p[0]), at(*p[1]), at(*p[2]), at(*e)], ahead
    f.add(K.rod(at(-.035, 0, 0), at(.01, 0, 0), r(.0235), r(.0235)), .01)
    for i, a in enumerate((.029, .010, -.009, -.027)):
        f.add(K.rod(at(.012, a * .55, .001), at(.082 - .004 * abs(i - 1), a, .004), r(.0145), r(.0112 - .0005 * i)), .014)
    f.add(K.egg(at(.038, .026, -.012), (r(.013), r(.026), r(.015))), .014)
    mid = []
    for i, (a, long) in enumerate(((.029, .072), (.010, .080), (-.009, .075), (-.027, .058))):
        p = np.array([.082 - .004 * abs(i - 1), a, .004])
        a0 = np.radians(12 + 4 * i) * curl
        row = [p]
        for k, share in enumerate((.46, .30, .24)):
            q = p + long * share * np.array([np.cos(a0), .02 * (1.5 - i) * (k == 0), -np.sin(a0)])
            f.add(K.rod(at(*p), at(*q), r(.0092 - .0009 * k - .0005 * i), r(.0084 - .0009 * k - .0005 * i)), .004)
            p, a0 = q, a0 + np.radians(26 + 5 * i) * min(curl, 2.2)
            row.append(p)
        mid.append(row)
    m = np.array(mid)
    tip = m[1][3] + unit(m[1][3] - m[1][2]) * .009
    line_ = [np.array([-.020, 0, 0]), np.array([.035, .002, .001]), *(m[:, k].mean(0) for k in (0, 1, 2)), tip * (1, 0, 1) + m[:, 3].mean(0) * (0, 1, 0)]
    return [at(*p) for p in line_], ahead


# ---- heads

def head_middle(sex):
    return B.JOINTS[sex]['head'] + (0, .045 if sex == 'm' else .042, -.004)


def head_way(sex):
    j, n = B.JOINTS[sex], B.JOINTS[sex]['neck']
    h0, n0, n1 = head_middle(sex), n + (0, -.045, .012), n + (0, .012, .012)

    def way(v, u):
        th = TUBES['head'].around(u)
        flat = level(th)
        q0 = C.seam(sex, dict(wide=.034, low=.055), th.ravel()).reshape(th.shape + (3,))
        d0 = unit(q0 - n0)
        e = np.radians(-14 - 14 * np.cos(th))[..., None]
        d1 = flat * np.cos(e) + UP * np.sin(e)
        lo = np.radians(-62 + 6 * np.cos(th))
        f = np.clip((v - .16) / .84, 0, 1)
        e = (lo + (np.pi / 2 - lo) * f)[..., None]
        D = flat * np.cos(e) + UP * np.sin(e)
        O = np.broadcast_to(h0, D.shape).copy()
        a, b = np.clip(v / .08, 0, 1)[..., None], np.clip((v - .08) / .08, 0, 1)[..., None]
        low = v < .16
        Ol = np.where(b > 0, n1 * (1 - b) + h0 * b, n0 * (1 - a) + n1 * a)
        Dl = np.where(b > 0, d1 * (1 - b) + D * b, d0 * (1 - a) + d1 * a)
        O[low], D[low] = Ol[low], unit(Dl)[low]
        return O, D
    return way


def skull(sex, features=True, old=False, trunk=True, _kept={}):
    key = sex, features, old, trunk
    if key not in _kept:
        j = B.JOINTS[sex]
        n = j['neck']
        f = K.Field((-.15, n[1] - .13, -.16), (.15, j['top'][1] + .02, .15), .0019) if trunk else K.Field((-.10, j['head'][1] - .40, -.14), (.10, j['top'][1] + .02, .14), .0024)
        if trunk:
            B.torso(f, sex)
            f.add(B.neck(sex), .03)
        else:
            f.add(K.rod(n + (0, -.30, .004), j['head'] + (0, 0, -.012), .054 if sex == 'm' else .045))
        g = K.Field(j['head'] + (-.10, -.09, -.13), j['head'] + (.10, .20, .14), .0019)
        B.head(g, sex, features=features, old=old, ears=False)
        f.add((lambda x, y, z: np.where(True, g.at(np.stack(np.broadcast_arrays(x, y, z), -1)), 0), g.lo + .004, g.lo + (g.n - 2) * g.h), .012)
        v, q = f.mesh()
        _kept[key] = (K.smooth(v, q, 1), q)
    return _kept[key]


#: where hair grows, as half the opening of the face (rad) by the height over the head's middle (m of arc): 4 cm over the
#: brows at its middle, level to over the eyes; it falls to the temples and to a sideburn
HAIRLINE = [(-.120, 2.60), (-.078, 2.25), (-.040, 1.98), (-.026, 1.92), (-.020, 1.50), (.000, 1.35), (.016, 1.13), (.029, 1.01), (.039, .97), (.049, .90), (.057, .77), (.064, .56), (.069, .30), (.071, .0)]
#: … and where a short cut stands off the skin: over the ear and behind it
OVER_EAR = [(-.082, 2.42), (-.045, 2.12), (.010, 2.02), (.026, 1.93), (.034, 1.47), (.040, 1.12), (.047, .98), (.054, .90), (.061, .77), (.067, .56), (.071, .30), (.073, .0)]


def arc(P, sex):
    """a place on a head as (angle round, height as arc over the middle)"""
    d = P - head_middle(sex)
    flat = np.hypot(d[..., 0], d[..., 2])
    e = np.arctan2(d[..., 1], flat)
    return np.arctan2(d[..., 0], d[..., 2]), np.where(e > 0, e * .10, d[..., 1])


def within_hair(th, g, opening):
    """how far (m) a place lies inside the hair's border over the face (0 outside)"""
    half = K.curve([p[0] for p in opening], [p[1] for p in opening])
    hs, side = np.linspace(opening[0][0], opening[-1][0], 200), np.abs((th + np.pi) % (2 * np.pi) - np.pi)
    top = np.interp(side, half(hs)[::-1], hs[::-1])
    dv = np.where(side < half(hs).max(), g - top, 1.0)
    du = np.where(g < opening[-1][0], (side - half(np.clip(g, hs[0], hs[-1]))) * .088, 1.0)
    dv, du = np.maximum(dv, 0), np.maximum(du, 0)
    return np.where((dv < .9) & (du < .9), dv * du / np.maximum(np.hypot(dv, du), 1e-6), np.minimum(dv, du))


def ear(sex, old):
    """
    the left ear, a leaf over its own plane: from its root in the head over the rolled rim, the trough, the inner ridge down
    into the bowl. A man's is 63 × 33 mm; it leans back, and its hind edge stands off the head
    """
    j, k = B.JOINTS[sex]['head'], (1.0 if sex == 'm' else .915) * (1.04 if old else 1)
    S = np.array([1, 1, 1]) if sex == 'm' else np.array([.945, .930, .942])
    mid = j + S * (.0788, .0405, -.0125)
    t = K.rot('y', -.38) @ K.rot('x', -.17)
    # (its plane's axes: out of the head, up, back; turned with its hind edge outwards)
    out, up, back = (t @ np.array(e, float) for e in ((1, 0, 0), (0, 1, 0), (0, 0, -1)))

    def way(v, u):
        a = np.asarray(u, float) * 2 * np.pi
        v, a = np.broadcast_arrays(np.asarray(v, float), a)
        c, s_ = np.cos(a), np.sin(a)
        # (its outline: broad above, narrow at the lobe, flat before; c: back, s: up)
        wide = np.where(c > 0, .0185 - .0050 * np.clip(-s_, 0, 1), .0130 - .0025 * np.clip(-s_, 0, 1))
        high = np.where(s_ > 0, .0315, .0315)
        q = np.interp(v, [0, .22, .42, .68, 1], [.86, 1.0, .86, .52, 0])
        x, y = wide * c * q, high * s_ * q
        hind = np.clip(.5 + .5 * c + .35 * np.clip(s_, 0, 1), 0, 1)
        lobe = np.clip((-s_ - .72) / .28, 0, 1)
        # (what stands over the plane: the rim, rolled; the trough; the ridge; the bowl, open to the front; the lobe is flat)
        rim = np.exp(-((q - .90) / .085) ** 2) * (.0030 + .0038 * hind) * (1 - .55 * lobe)
        trough = -np.exp(-((q - .74) / .09) ** 2) * .0022 * hind * (1 - lobe)
        ridge = np.exp(-((q - .56) / .11) ** 2) * .0040 * hind * (1 - lobe)
        d = np.sqrt(((x + .0015) / .0085) ** 2 + ((y + .0015) / .0125) ** 2)
        bowl = -.0092 * np.clip(1.25 - d, 0, 1) ** .8
        # (the little flap before it)
        flap = .0042 * np.exp(-(((x + .0105) / .0036) ** 2 + ((y + .0035) / .0060) ** 2))
        h = np.where(v < .22, np.interp(v, [0, .10, .22], [-.0165, -.0060, .0010]), rim + trough + ridge + bowl + flap + .0010 * lobe)
        O = mid + k * (back * x[..., None] + up * y[..., None] + out * h[..., None])
        return O, out + .45 * (back * c[..., None] + up * s_[..., None]) * np.clip(q * 1.4 - .4, 0, 1)[..., None]
    c = Cover('ear', (64, 48), way).lay(lambda v, u: 0 * v * u)
    ink = Ink(c.r.shape)
    a, v = c.u[None] * 2 * np.pi, c.v[:, None]
    q = np.interp(v, [0, .22, .42, .68, 1], [.86, 1.0, .86, .52, 0])
    hind = np.clip(.5 + .5 * np.cos(a) + .35 * np.clip(np.sin(a), 0, 1), 0, 1)
    ink.ao *= 1 - .48 * np.exp(-((q - .74) / .07) ** 2) * hind * (v > .3)
    ink.ao *= 1 - .66 * np.clip(1 - q / .50, 0, 1) ** .7
    ink.ao *= 1 - .45 * step(.16, .02, v)
    # (thin and full of blood: redder than the face)
    ink.c = .22 * np.exp(-((q - .92) / .12) ** 2) + .09
    return Skin(c, ink.marks(), closed=(False, True), tight=.16, weigh=head_weights(sex), hollow=.6)


#: a head's square: the face is the one place somebody looks at from 70 cm
HEAD_SQUARE = (336, 384)


def head(name):
    """`…-under`: the same without ears, for whom the hair covers them"""
    sex, kind = name.split(':')
    kind, _, under = kind.partition('-')
    j, m = B.JOINTS[sex], sex == 'm'
    old, young = kind == 'old', kind == 'young'
    c = Cover('head', HEAD_SQUARE, head_way(sex), .30).meet(skull(sex, True, old))
    # (how many texels lie where the numbers for blurs were found: a square of 256)
    kx, ky = HEAD_SQUARE[0] / 256, HEAD_SQUARE[1] / 256
    ink, P = Ink(c.r.shape), c.P
    S = np.array([1, 1, 1]) if m else np.array([.945, .930, .942])
    p = (P - j['head']) / S
    x, y, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]
    face = (z > .02) & (c.v[:, None] > .2)
    F = lambda d: np.where(face, d, 9)
    spot = lambda d, w: np.exp(-(d / w) ** 2)
    round_ = lambda q: np.maximum(q, 0)
    # (single hairs: strokes that run up and down)
    hairs = .62 * noise(c.r.shape, (13, 236), 17) + .38 * noise(c.r.shape, (24, 190), 18)
    # ---- brows: nearly level, a little higher over the eye's outer half, broad at a third of their length and thin outside;
    # they fade at every edge (single hairs are finer than a texel: strokes of them only broke the brow into beads)
    by = (.0758 if m else .0768) + .0024 * step(.012, .038, x) - .0044 * step(.040, .055, x)
    thick = np.interp(x, [.008, .019, .034, .048, .057], [.0030, .0046, .0043, .0030, .0014]) * (1 if m else .74)
    brow = step(1.25, .45, np.abs(y - by) / thick) * step(.0070, .0185, x) * step(.0590, .0450, x) * (.90 + .10 * hairs) * face
    ink.b = np.maximum(ink.b, brow * ((.94 if m else .80) if not old else .60))
    ink.h += .0005 * brow
    # ---- eyes: between two lids of different curves the ball with its iris; the upper lid throws a shade on it
    # (seen from a few metres an eye is a dark stroke in a hollow: that much must be left of it when the picture gets small)
    ex, ey = x - .0318, y - .0564 - .075 * (x - .0318)
    wide = .0142
    up = (.0050 if not old else .0042) * round_(1 - np.abs((ex + .0012) / wide) ** 2.4) - (.0006 * step(.004, .013, ex) if old else 0)
    lo = (.0036 if not old else .0032) * round_(1 - np.abs((ex - .0014) / wide) ** 2.1)
    in_ = np.abs(ex) < wide + .001
    eye = within(F(np.where(in_, np.maximum(ey - up, -ey - lo), 9)), .0010)
    lit = step(.0002, .0040, up - ey) * (1 - .55 * step(.0085, .0140, np.abs(ex)))
    # (over 1.6 the skin's colour gives way to the white of an eye, as bright as what is above that says: `PeopleView.ts`)
    ink.bright += (1.60 + .36 * lit - ink.bright) * eye
    dx, dy = ex, ey - .0007
    r_ = np.hypot(dx, dy)
    iris = within(F(r_ - .0060), .0009) * eye
    ink.bright += ((.13 + .10 * step(.0020, .0052, r_) * step(.003, -.004, dy)) * (.55 + .45 * lit) * (1 - .45 * step(.0048, .0060, r_)) - ink.bright) * iris
    ink.bright += (.03 - ink.bright) * within(F(r_ - .0024), .0008) * eye
    # (the light over the street in it, on the same side of both eyes)
    glint = within(np.hypot(p[..., 0] - np.sign(p[..., 0]) * .0318 - .0017, dy - .0021) - .0007, .0008) * iris
    ink.bright += (1.90 - ink.bright) * glint * .85
    # the inner corner, the wet edge of the lower lid
    ink.c = np.maximum(ink.c, .55 * spot(ex + .0132, .0016) * spot(ey, .0016) * face)
    ink.c = np.maximum(ink.c, .30 * line(F(ey + lo + .0009), .0004, .0010) * in_)
    # lashes: the upper lid's dark edge, thicker outwards; a hint of the lower ones
    reach_ = within(np.abs(ex - .0006) - wide, .0016)
    lash = line(F(ey - up - .0004), (.0008 if m else .0011) + (.0005 if m else .0008) * step(-.006, .010, ex), .0010) * reach_
    ink.bright *= 1 - (.86 if m else .92) * lash
    ink.bright *= 1 - .22 * line(F(ey + lo + .0022), .0003, .0010) * step(-.006, .008, ex) * reach_
    # the lid's fold over them, and the light on the lid between
    fold = up + (.0034 if m else .0040) * (1 - .45 * step(.004, -.013, ex))
    crease = line(F(ey - fold), .0002, .0012) * within(np.abs(ex - .001) - wide * 1.02, .0040)
    ink.ao *= 1 - (.26 if not old else .34) * crease
    ink.h -= .0007 * crease
    ink.ao *= 1 - .13 * np.exp(-(((ex + .003) / .017) ** 2 + ((ey - .0105) / .0050) ** 2)) * face
    ink.ao *= 1 - .13 * np.exp(-(((x - .0150) / .0060) ** 2 + ((y - .0600) / .0085) ** 2)) * face
    # under the eye a soft bag, more of it with the years
    bag_ = -ey - lo - .0050 - .10 * ex
    ink.ao *= 1 - (.05 if young else .08 if not old else .13) * line(F(bag_), .0002, .0026) * within(np.abs(ex + .002) - .0120, .0050)
    # ---- the nose: a breath of shade beside its bridge and under its tip, the wings' fold, the openings
    f_ = np.clip((.056 - y) / .034, 0, 1)
    ink.ao *= 1 - .06 * spot(x - .0120 - .0040 * f_, .0045) * within(np.abs(y - .040) - .014, .008) * face
    ink.ao *= 1 - .13 * spot(x, .0120) * spot(y - .0100, .0042) * face
    ink.ao *= 1 - .16 * spot(np.hypot(x - .0105, (y - .0235) * .9) - .0068, .0014) * (x > .0105) * face
    ink.ao *= 1 - .55 * within(F(np.hypot((x - .0056) * .85, (y - .0168) * 1.7) - .0022), .0016) * (z > .085)
    # what is a little redder than the rest: broad and faint (the third colour is the lips', which is darker too)
    red = (.045 * spot(x - .040, .024) * spot(y - .026, .018) + .045 * spot(x, .0115) * spot(y - .026, .0090) + .03 * spot(x, .014) * spot(y + .040, .010)) * step(.020, .055, z)
    # ---- lips: the upper one with its bow and in its own shade, the lower one full in the light; their edge is no line
    yl = y + .0062
    upper = .0060 * round_(1 - (x / .0238) ** 1.6) - .0013 * spot(x, .0036) + .0004 * spot(x - .0062, .0030)
    lower = .0078 * round_(1 - (x / .0212) ** 2.2)
    edge = F(np.where(yl > 0, yl - upper, -yl - lower) + .8 * round_(x - .0205))
    lip = step(.0014, -.0026, edge)
    ink.c = np.maximum(ink.c, np.maximum(lip * ((.30 if young else .26) if m else (.58 if not old else .44)) * (1 - .45 * step(.010, .023, x)), red * face))
    ink.ao *= 1 - (.12 if m else .10) * lip * step(-.0004, .0010, yl)
    ink.bright *= 1 + .07 * spot(x, .0095) * spot(yl + .0040, .0020) * lip
    ink.h += .0005 * lip * (1 - spot(yl, .0014))
    bow = yl - .0010 * (x / .0225) ** 2 + .0005 * spot(x, .0040)
    ink.ao *= 1 - .50 * line(F(bow), .0002, .0012) * within(x - .0215, .0040)
    ink.ao *= 1 - .22 * np.exp(-(((x - .0238) / .0026) ** 2 + ((yl - .0002) / .0022) ** 2)) * face
    ink.ao *= 1 - .13 * spot(x, .0135) * spot(y + .0205, .0040) * face
    # (the two little ridges from the nose down to the lip)
    ink.ao *= 1 - .07 * spot(x, .0026) * within(np.abs(y - .0065) - .0045, .0030) * face
    if m:
        # a shaved beard's shade
        beard = step(.020, -.004, y) * step(.010, .050, z) * (1 - lip) * step(-.075, -.045, y)
        ink.b = np.maximum(ink.b, beard * (.02 if young else .05) * (1 + .5 * hairs))
    if not young:
        # from the nose's wing to the corner of the mouth
        way_ = x - .0185 - np.clip((.0215 - y) / .0245, 0, 1) * .0130
        ink.ao *= 1 - (.05 if not old else .13) * line(F(way_), .0003, .0030) * within(np.abs(y - .010) - .012, .006)
    if old:
        for q in (.090, .098, .106):
            ink.seam(F(np.hypot(y - q - .03 * x - .0012 * np.sin(x * 160 + q * 900), .16 * np.maximum(x - .018, 0))), .0006, .05)
        ink.bright *= 1 + .04 * noise(c.r.shape, (20, 26), 3) * (1 - eye)
        ink.seam(F(np.hypot(ey - .3 * (ex - .014), .3 * np.maximum(np.abs(ex - .020) - .005, 0))), .0006, .07)
    # (skin is not of one colour: blood under it, here more, there less)
    ink.bright *= 1 + .025 * blur(noise(c.r.shape, (9, 11), 12), 2 * ky, 2 * kx) * (1 - eye)
    # ---- under the hair the skin is the hair's colour, and as dark as hair lies in its own shade; the border is of single
    # hairs, wanders a little, and before it a finger's breadth of short ones
    th, g = arc(P, sex)
    wander = .0030 * noise(c.r.shape, (5, 15), 41) + .0012 * noise(c.r.shape, (9, 47), 42)
    # (m from a line 12 mm before the border: that much lies on the skin's side of it)
    before = within_hair(th, g, [(h - .012, max(w - .13, .02)) for h, w in HAIRLINE[:-1]] + [(HAIRLINE[-1][0] - .012, .0)])
    deep = np.where(before > .001, before - .012 + wander, -1) / .008
    grown = step(-.30, .55, deep - .50 + .60 * hairs) * step(0, .30, deep) * (g > -.10) * (p[..., 1] > -.045)
    near = np.clip(np.where(before > .001, before - .004 + wander, 0) / .012, 0, 1)
    roots = near ** 2 * (.40 + .42 * hairs).clip(0, .8) * (g > -.02)
    behind = spot(np.abs(th) - 1.66, .22) * within(np.abs(g + .006) - .034, .004)
    ink.bright *= 1 - .30 * grown * (1 - behind) * (0 if old else 1)
    ink.b = np.maximum(ink.b, np.maximum(grown * ((.97 + .03 * hairs) if not old else (.42 + .22 * hairs)), roots * (1 if not old else .5)) * (1 - behind))
    # (the root of the ear lies in the shade of it)
    if not under:
        ink.ao *= 1 - .30 * spot(np.abs(th) - 1.80, .10) * within(np.abs(g + .008) - .026, .010) * (c.v[:, None] > .16)
    # (the neck's rays graze it under the jaw: no wrinkles from that)
    soft = (step(.24, .17, c.v) * step(.0, .03, c.v))[:, None, None]
    c.N = unit(c.N * (1 - soft) + blur(c.N, 5 * ky, 7 * kx) * soft)
    # (light goes into skin and comes out beside it: under one hard lamp every cheekbone threw a black crescent, so what
    # lies closer together than two centimetres is lit alike by more than half)
    c.N = unit(.36 * c.N + .64 * blur(c.N, 13 * ky, 9 * kx))
    tubes = {'head': Skin(c, ink.marks(), closed=(False, True), tight=.24, weigh=head_weights(sex), hollow=.12)}
    if not under:
        tubes['ear'] = ear(sex, old)
    return dict(slot='head', name=name, tubes=tubes)


# ---- hair

TOP = .1 * np.pi / 2


def hair_way(sex, low, opening):
    """low: the lowest edge, one number or (before, beside, behind); the opening of the face closes at `SPLIT`"""
    h0 = head_middle(sex)
    op = K.curve([q[0] for q in opening], [q[1] for q in opening])
    ends = K.curve([0, .5, 1], [low, low, low] if np.ndim(low) == 0 else low)
    top = opening[-1][0]

    def rise(v, u):
        lo = ends(np.clip(1 - np.abs(np.asarray(u, float) - .5) * 2, 0, 1))
        return np.where(v < SPLIT, lo + (top - lo) * v / SPLIT, top + (TOP - top) * (v - SPLIT) / (1 - SPLIT))

    def way(v, u):
        g = rise(v, u)
        a = np.where(v < SPLIT - 1e-6, op(g), 0)
        th = a + u * (2 * np.pi - 2 * a)
        e = np.maximum(g, 0) / .10
        D = level(th) * np.cos(e)[..., None] + UP * np.sin(e)[..., None]
        O = h0 + np.stack([0 * g, np.minimum(g, 0), 0 * g], -1)
        return O, D

    def place(v, u):
        g = rise(v, u)
        return np.where(v < SPLIT - 1e-6, op(g), 0) * (1 - 2 * u) + 2 * np.pi * u, g
    way.place = place
    return way


def crown_of(q):
    """how high the opening of the face goes"""
    return q['open'][-1][0]


def by_side(th, front, side, back):
    c = np.cos(th)
    f, b = np.clip(c, 0, 1) ** 1.4, np.clip(-c, 0, 1) ** 1.4
    return front * f + back * b + side * (1 - f - b)


def lump(P, size, seed, turns=10):
    """soft lumps all round a head (about −1.6 … 1.6), `size` (m, by axis) from one to the next"""
    rng, out = np.random.default_rng(seed), 0
    for _ in range(turns):
        d = unit(rng.normal(size=3)) / np.asarray(size, float)
        out = out + np.sin(P @ d * 2 * np.pi + rng.uniform(0, 2 * np.pi))
    return out / np.sqrt(turns / 2)


#: Each: lowest edge, the opening of the face by height, thickness (m) before, beside, behind by height, locks (how many,
#: how deep), tufts (how far one from the next, how high), how far the lower part falls free, seed. `fringe`, `ends`: how
#: broad the locks are whose tips end over the forehead and at the bottom, and how far up the gaps between them reach;
#: without: the hair ends in single hairs, over `thins` m.
SHORT = (-.08, -.02, .03, .088, .115, TOP)
HAIR = {
    'm:short': dict(low=-.082, open=OVER_EAR, g=SHORT, front=(.004, .004, .006, .012, .030, .031), side=(.001, .003, .007, .021, .028, .031), back=(.001, .003, .010, .024, .029, .031), locks=(15, .0030), tuft=(.050, .0060), seed=1, thins=.009),
    'm:parted': dict(low=-.082, open=OVER_EAR, g=SHORT, front=(.004, .004, .006, .015, .036, .034), side=(.001, .004, .009, .024, .031, .034), back=(.001, .005, .013, .026, .031, .034), locks=(13, .0030), tuft=(.070, .0030), seed=2, part=.45, thins=.009),
    'm:messy': dict(low=-.088, open=[(-.088, 2.30), (-.050, 2.05), (-.018, 1.90), (.000, 1.66), (.012, 1.28), (.024, 1.00), (.033, .66), (.038, .0)], g=(-.09, -.02, .03, .07, .11, TOP), front=(.006, .009, .013, .022, .034, .035), side=(.003, .012, .021, .028, .034, .035), back=(.003, .012, .022, .029, .034, .035), locks=(12, .0045), tuft=(.052, .0070), seed=3, fringe=(.017, .017), ends=(.014, .010)),
    'm:thin': dict(low=-.080, open=[(-.080, 2.40), (-.045, 2.12), (.010, 1.99), (.024, 1.88), (.034, 1.50), (.060, 1.14), (.085, .95), (.104, .70), (.116, .0)], g=(-.08, -.02, .03, .07, .11, TOP), front=(.002, .003, .003, .003, .004, .005), side=(.001, .005, .009, .009, .006, .005), back=(.001, .006, .011, .011, .007, .005), locks=(20, .0012), tuft=(.05, .0012), seed=4, thins=.026),
    'w:bob': dict(low=-.118, open=[(-.118, .86), (-.06, .78), (.0, .80), (.024, .74), (.034, .46), (.040, .0)], g=(-.12, -.04, .02, .07, .11, TOP), front=(.012, .014, .014, .018, .024, .025), side=(.014, .020, .023, .024, .025, .025), back=(.012, .024, .028, .027, .025, .025), locks=(15, .0024), tuft=(.080, .0022), seed=5, falls=.9, fringe=(.015, .008), ends=(.016, .006)),
    'w:medium': dict(low=(-.165, -.128, -.190), open=[(-.185, 1.05), (-.12, .84), (-.04, .82), (.020, .94), (.046, .90), (.057, .70), (.065, .40), (.069, .0)], g=(-.19, -.10, -.02, .06, .11, TOP), front=(.012, .012, .012, .012, .026, .028), side=(.022, .020, .020, .023, .027, .028), back=(.034, .026, .026, .027, .027, .028), locks=(12, .0036), tuft=(.080, .0030), seed=6, falls=.9, part=-.35, fringe=(.020, .010), ends=(.018, .022)),
    'w:long': dict(low=-.330, open=[(-.330, 1.95), (-.22, 1.72), (-.14, 1.22), (-.06, .82), (.016, .84), (.030, .58), (.040, .0)], g=(-.33, -.22, -.13, -.04, .05, TOP), front=(.012, .012, .012, .012, .016, .026), side=(.012, .010, .012, .019, .022, .026), back=(.068, .054, .028, .027, .026, .026), locks=(13, .0030), tuft=(.090, .0024), seed=7, falls=.95, fringe=(.015, .012), ends=(.018, .036)),
    'w:tied': dict(low=-.062, open=[(-.062, 2.60), (-.030, 2.10), (.008, 1.98), (.022, 1.86), (.027, 1.36), (.030, 1.02), (.034, .74), (.039, .42), (.043, .0)], g=(-.06, -.02, .03, .07, .11, TOP), front=(.003, .005, .012, .015, .021, .022), side=(.002, .005, .010, .015, .020, .022), back=(.004, .008, .013, .018, .021, .022), locks=(24, .0020), tuft=(.080, .0016), seed=8, tail='pony', fringe=(.011, .020), thins=.008),
    'w:bun': dict(low=-.062, open=[(-.062, 2.60), (-.030, 2.10), (.008, 1.98), (.024, 1.90), (.032, 1.44)] + OVER_EAR[5:], g=(-.06, -.02, .03, .07, .11, TOP), front=(.003, .004, .008, .014, .023, .024), side=(.002, .006, .010, .016, .022, .024), back=(.004, .008, .013, .019, .023, .024), locks=(22, .0022), tuft=(.080, .0016), seed=9, tail='bun', thins=.008),
    'w:perm': dict(low=-.088, open=[(-.088, 1.95), (-.05, 1.50), (-.02, 1.22), (.02, 1.04), (.044, .92), (.056, .70), (.064, .38), (.068, .0)], g=(-.09, -.02, .03, .07, .11, TOP), front=(.008, .012, .016, .022, .032, .034), side=(.010, .022, .028, .032, .034, .034), back=(.010, .022, .031, .035, .035, .034), locks=(11, .0060), tuft=(.040, .0050), seed=10, curls=1, fringe=(.016, .012), ends=(.016, .010)),
    'm:cap': dict(low=-.082, open=[(-.082, 2.42), (-.045, 2.12), (.008, 2.00), (.018, 1.90), (.024, 1.55), (.029, 1.1), (.033, .6), (.035, .0)], g=(-.08, -.02, .03, .07, .11, TOP), front=(.004, .004, .008, .016, .022, .024), side=(.001, .005, .011, .016, .022, .024), back=(.001, .006, .014, .018, .023, .024), locks=(17, .0018), seed=11, tail='visor', cap=.036),
    'w:beanie': dict(low=-.160, open=[(-.160, 1.10), (-.10, .86), (-.03, .86), (.018, .94), (.028, .74), (.035, .45), (.038, .0)], g=(-.16, -.06, .02, .05, .11, TOP), front=(.010, .010, .010, .016, .022, .036), side=(.016, .018, .020, .024, .026, .036), back=(.020, .022, .024, .026, .030, .038), locks=(12, .0030), seed=12, falls=.9, cap=.036, knit=1, ends=(.018, .022)),
}


#: texels of a head of hair: across, down
HAIR_SQUARE = (336, 192)


def hair(name):
    """
    Hair is a shell round the head that ends where its texels are marked (`b`, the game leaves those pixels out): in the
    tips of its locks, or in single hairs over a scalp of the hair's own colour (`head`). `c`: a hat, a hair tie.
    """
    sex = sexof(name)
    q = HAIR[name]
    way = hair_way(sex, q['low'], q['open'])
    c = Cover('hair', HAIR_SQUARE, way, .40).meet(skull(sex, False, trunk=False))
    lowest = np.min(q['low'])
    th, g = (np.array(a) for a in np.broadcast_arrays(*way.place(c.v[:, None], c.u[None])))
    bottom = np.broadcast_to(way.place(np.zeros((1, 1)), c.u[None])[1], g.shape)
    skin = c.r.copy()
    thick = by_side(th, *(K.curve(q['g'], q[k])(g) for k in ('front', 'side', 'back')))
    r = skin + thick
    if q.get('falls'):
        # hair that hangs falls straight from where the head is widest
        at = np.abs(g - .006).argmin(0)
        wide = (skin + thick)[at[0]] if np.ndim(at) == 0 else np.array([(skin + thick)[at[k], k] for k in range(c.w)])
        long = K.step(.0, -.05, g)
        r = r * (1 - long * q['falls']) + np.maximum(wide[None] * .97, r) * long * q['falls']
    ink = Ink(r.shape)
    u, v = c.u[None], c.v[:, None]
    rng = np.random.default_rng(q['seed'])
    crown, fringe = crown_of(q), q.get('fringe')
    # locks: ridges that run down from the crown, no two alike, each with a way of its own
    n, deep = q['locks']
    # (long smooth hair bends less: it would lie in rings)
    warp = (1.15 * noise(r.shape, (4, 7), q['seed']) + .4 * noise(r.shape, (9, 13), q['seed'] + 1)) * (.42 if q.get('falls') else 1)
    a = th * n / (2 * np.pi) + warp + rng.uniform()
    own = rng.uniform(.35, 1.25, 97)[np.floor(a).astype(int) % 97]
    ridge = (np.abs(np.sin(a * np.pi)) ** .7 - .62) * own
    a2 = th * n * 2.3 / (2 * np.pi) + 1.6 * warp + rng.uniform()
    ridge2 = (np.abs(np.sin(a2 * np.pi)) ** .8 - .6) * rng.uniform(.2, 1.3, 211)[np.floor(a2).astype(int) % 211]
    fade = step(TOP, TOP - .05, g) * (.35 + .65 * step(-.02, .03, thick - .006) + .3)
    size, high = q.get('tuft', (.05, 0))
    # (tufts: what breaks the outline)
    P = c.O + c.D * r[..., None]
    tuft = lump(P, (size, size, size * 1.5), q['seed'] + 31) + .45 * lump(P, (size * .42, size * .5, size * .6), q['seed'] + 32)
    r = r + high * tuft * step(.003, .016, thick)
    ink.bright *= 1 + .10 * tuft.clip(-1.5, 1.5) * min(high / .004, 1)
    if q.get('curls'):
        curl = noise(r.shape, (11, 17), 21) + .6 * noise(r.shape, (19, 29), 22)
        r = r + deep * curl * fade
        ink.ao *= 1 + .22 * curl.clip(-1, 0)
    else:
        r = r + deep * (ridge + .45 * ridge2) * fade
        ink.ao *= 1 - .26 * np.exp(-(ridge + .62) / .16) * min(deep / .003, 1.2) * fade
    if 'part' in q:
        # a parting: a line from the front to the crown
        d = (np.angle(np.exp(1j * (th - q['part'])))) * np.cos(np.clip(g, 0, TOP) / .10) * .09
        up = step(.070, .092, g) * (np.cos(th) > 0)
        r = r - .010 * np.exp(-(d / .010) ** 2) * up
        ink.ao *= 1 - .35 * line(d, .0008, .004) * up
    cap = q.get('cap')
    hat = None
    if cap:
        edge = .10 * np.arctan2(cap + .003 * np.cos(th), .0885 + .0165 * np.cos(th) ** 2) if not q.get('knit') else cap + .004 * np.cos(th)
        hat = step(-.002, .002, g - edge)
        smooth_ = skin + K.curve([0, .06, TOP], [.011, .019, .023] if not q.get('knit') else [.013, .020, .042])(np.clip(g, 0, TOP))
        if not q.get('knit'):
            # (its front stands up stiffly)
            smooth_ = smooth_ + .011 * np.exp(-(np.angle(np.exp(1j * th)) / .75) ** 2) * np.exp(-((g - .092) / .034) ** 2)
        r = np.where(hat > .5, smooth_, np.minimum(r, smooth_ - .003 + .02 * step(edge, edge - .03, g)))
    # how the edges lie: hair combed off the face rises from its line, a fringe hangs a finger's breadth before the skin
    rim = np.minimum(u, 1 - u)
    if hat is None:
        close = np.maximum(step(.0, .032, rim), step(crown - .012, crown + .010, g))
        lie = .0070 * step(1.05, .5, np.abs(np.angle(np.exp(1j * th)))) if fringe else .0015
        r = np.where(g > -.02, skin + lie + np.maximum(r - skin - lie, 0) * np.maximum(close, step(-.02, -.06, g)), r)
    c.lay(np.maximum(r, skin + .001))
    # single hairs, as far as a texel shows them
    fine = noise(r.shape, (6, 160), q['seed'] + 40) * .6 + noise(r.shape, (10, 72), q['seed'] + 60) * .5
    # (combed back off the face it lies in strands: smooth it would be a cap)
    ink.h += (.0014 if q.get('tail') in ('pony', 'bun') else .0008) * fine
    ink.bright *= 1 + (.36 if q.get('tail') in ('pony', 'bun') else .26) * fine
    if not q.get('curls'):
        # the locks' backs catch the light, and round the crown runs the band where straight hair shines
        ink.bright *= 1 + .34 * np.clip(ridge + .2, -.4, .5) * fade
        ink.bright *= 1 + .45 * np.exp(-((g - .104 - .010 * warp) / .017) ** 2) * (.75 + .5 * fine).clip(0, 1.4)
    # ---- where it ends
    side_, away = np.abs((th + np.pi) % (2 * np.pi) - np.pi), within_hair(th, g, q['open'])

    def tips(size, long_, seed):
        """how far up the gaps between the locks' ends reach"""
        def locks(size, seed):
            # (they lie a little aslant, and run out in points)
            at = (th * .088 + .22 * g) / size + .8 * noise(r.shape, (3, 9), seed)
            k = np.floor(at).astype(int)
            lock, one = np.abs(at - k - .5) * 2, np.random.default_rng(seed + 4).uniform(.25, 1, 128)
            # (and no two locks are of one length)
            return one[k % 128] * lock ** 1.15 + .45 * np.random.default_rng(seed + 8).uniform(0, 1, 128)[k % 128]
        return long_ * (.72 * locks(size, seed) + .42 * locks(size * .37, seed + 50))
    single = .40 * noise(r.shape, (6, 160), q['seed'] + 21) + .25 * noise(r.shape, (11, 78), q['seed'] + 22)
    bare = lambda d, over_: step(.42, -.42, d / over_ - .5 + single)
    if fringe:
        front = step(1.05, .62, side_)
        cut = step(.0034, -.0034, away - tips(*fringe, q['seed'] + 5) * front - .0025 * (1 - front) - .0036 * fine)
        if 'thins' in q:
            cut = cut * front + bare(away, q['thins']) * (1 - front)
    else:
        cut = bare(away, q.get('thins', .008))
    if 'ends' in q:
        cut = np.maximum(cut, step(.0034, -.0034, g - bottom - tips(*q['ends'], q['seed'] + 15) - .0036 * fine))
    else:
        cut = np.maximum(cut, bare(g - bottom, .014))
    if hat is not None:
        cut = cut * (1 - hat)
        ink.c = hat
        ink.h *= 1 - hat
        ink.bright = ink.bright * (1 - hat) + hat
        ink.ao = ink.ao * (1 - hat) + hat
        ink.ao *= 1 - .5 * np.exp(-(np.clip(edge - g, 0, 1) / .006)) * (1 - hat)
        if q.get('knit'):
            turn = within(np.abs(g - edge - .024) - .024, .002)
            ink.plate(turn, .0045, .35)
            ink.h += .0012 * np.sin(u * 2 * np.pi * 64) * hat
        else:
            for k in range(6):
                ink.seam(np.where(hat > .5, np.angle(np.exp(1j * (th - k * np.pi / 3))) * .07, 9), .0010, .14)
            ink.dot(np.where(hat > .5, (TOP - g), 9), .008, .85)
    ink.b = cut
    tubes = {'hair': Skin(c, ink.marks(), closed=(False, True), turn_in=.010, tight=.22, weigh=head_weights(sex, lowest < -.2))}
    if q.get('tail'):
        tubes['tail'] = tail(sex, q['tail'], q['seed'])
    return dict(slot='hair', name=name, tubes=tubes)


def tail(sex, kind, seed):
    h0 = head_middle(sex)
    if kind == 'visor':
        # a stiff leaf round its middle (as a telephone: the rays go out in its own plane), bowed down to its sides: it leaves
        # the cap from temple to temple, 7 cm deep, its corners round
        mid, ahead, up = h0 + (0, .0400, .100), unit(np.array([0, -.20, 1.0])), unit(np.array([0, 1.0, .20]))

        def r(v, u):
            th = u * 2 * np.pi - np.pi
            deep = np.where(np.cos(th) > 0, .072, .046)
            s = (np.abs(np.sin(th) / .080) ** 2.15 + np.abs(np.cos(th) / deep) ** 2.15) ** (-1 / 2.15)
            return s * np.interp(v, [0, .24, .76, 1], [0, 1, 1, 0])

        def way(v, u):
            th = u * 2 * np.pi - np.pi
            x, z = r(v, u) * np.sin(th), r(v, u) * np.cos(th)
            # (flat where it is sewn on, bent the more the farther out)
            out = np.clip((z + .100 - np.sqrt(np.maximum(.105 ** 2 - (1.15 * x) ** 2, 0))) / .060, 0, 1)
            y = np.interp(v, [0, .24, .26, .74, .76, 1], [1, 1, .9, -.9, -1, -1]) * .0022 - 4.6 * x ** 2 * out
            return mid + up * y[..., None], np.array([1.0, 0, 0]) * np.sin(th)[..., None] + ahead * np.cos(th)[..., None]
        c = Cover('tail', (64, 64), way).lay(r)
        ink = Ink(c.r.shape)
        ink.c += 1
        return Skin(c, ink.marks(), closed=(True, True), weigh=head_weights(sex), tight=.02)
    if kind == 'bun':
        p = [h0 + (0, .072, -.050), h0 + (0, .100, -.071), h0 + (0, .128, -.092)]
        prof = K.curve([0, .2, .55, .85, 1], [.018, .034, .038, .024, .002])
    else:
        p = [h0 + (0, .036, -.080), h0 + (0, .040, -.118), h0 + (0, -.010, -.148), h0 + (0, -.090, -.150), h0 + (0, -.170, -.140), h0 + (0, -.215, -.134)]
        prof = K.curve([0, .10, .3, .65, .92, 1], [.012, .015, .024, .022, .010, .001])
    way = along(p, (1.0, 0, 0))
    c = Cover('tail', (64, 96), way)
    lock = noise((96, 64), (4, 9), seed + 5)
    c.lay(lambda v, u: prof(v * np.ones_like(u)) * (1 + .16 * lock))
    ink = Ink(c.r.shape)
    fine = noise(c.r.shape, (6, 32), seed + 71)
    ink.h += .0009 * fine
    ink.bright *= 1 + .16 * fine
    ink.ao *= 1 + .25 * np.minimum(lock, 0)
    if kind == 'pony':
        ink.c = within(np.abs(c.v[:, None] - .085) - .035, .01)
    return Skin(c, ink.marks(), closed=(False, True), weigh=head_weights(sex))


# ---- what is carried

def box_skin(tube, size, middle_, half, round_=5.0, weigh=None, marks=None, taper=0.0, lean=0.0, bow=0.0):
    """A bag: a box with soft edges round a vertical line; half = (across, high, along)."""
    a, h, b = half
    e = min(.018, a * .45)
    prof_r = [0, 1 - e / max(a, b), 1, 1, 1 - e / max(a, b), 0]
    prof_y = [-h, -h, -h + e, h - e, h, h]
    vs = [0, .115, .140, .860, .885, 1]
    m = np.asarray(middle_, float)

    def way(v, u):
        th = u * 2 * np.pi - np.pi
        y = np.interp(v, vs, prof_y)
        return m + np.stack([lean * y, y, 0 * y], -1), level(th)

    def r(v, u):
        th = u * 2 * np.pi - np.pi
        y = np.interp(v, vs, prof_y) / h
        k = 1 - taper * (y * .5 + .5)
        s = (np.abs(np.sin(th) / (a * k)) ** round_ + np.abs(np.cos(th) / (b * k)) ** round_) ** (-1 / round_)
        bulge = 1 + bow * (1 - y ** 2) * np.abs(np.sin(th)) ** 2
        # (its ends are inset by the edge's own radius)
        q = np.interp(v, vs, prof_r)
        rim = np.interp(v, vs, [0, 1, 1, 1, 1, 0])
        return np.where(q >= 1, s * bulge, np.maximum(s * bulge - e * (1 - (q - prof_r[1]) / max(1 - prof_r[1], 1e-6)).clip(0, 1), 0) * rim if True else 0)
    c = Cover(tube, size, way).lay(r)
    ink = Ink(c.r.shape)
    if marks:
        marks(ink, c.P - m, c)
    return Skin(c, ink.marks(), closed=(True, True), tight=.12, weigh=weigh)


def ribbon(points, outward, wide, thick, weigh, colour=1.0):
    """a strap: `outward` = where its flat side looks, per point"""
    way = along(points, outward)

    def r(v, u):
        th = u * 2 * np.pi - np.pi
        return 1 / np.sqrt((np.sin(th) / wide) ** 2 + (np.cos(th) / thick) ** 2)
    c = Cover('strap', (16, 128), way).lay(r)
    ink = Ink(c.r.shape)
    ink.b += colour
    ink.bright *= 1 - .12 * within(np.abs(np.abs(c.u[None] - .5) - .25) - .10, .05)
    return Skin(c, ink.marks(), tight=.05, weigh=weigh)


def on_trunk(sex, x, y, front, off):
    """a place on the clothed trunk at a width and height, `off` m over the body's hull; and the way outwards there"""
    rows = np.array(C._HULL[sex])
    g = K.curve(rows[:, 0] + SOLE, rows[:, 1:] + np.array([off, off, -off]))
    a, zf, zb = g(y)
    c, b, n = (zf + zb) / 2, (zf - zb) / 2, 2.3
    q = min(abs(x) / a, .995)
    dz = b * (1 - q ** n) ** (1 / n)
    p = np.array([x, y, c + dz * front])
    N = np.array([np.sign(x) * (abs(x) / a) ** (n - 1) / a, 0, front * (dz / b) ** (n - 1) / b])
    return p, unit(N)


def worn(sex, folder, _kept={}):
    """rays against everything a strap can lie on: all tops of a sex, and the bare neck and shoulders"""
    if sex not in _kept:
        _kept[sex] = []
        for slot, name in [('top', n) for n in TOPS if sexof(n) == sex] + [('head', f'{sex}:young')]:
            path = f'{os.path.dirname(folder)}/shapes/{slot}-{name.replace(":", "-")}.pickle'
            P = pickle.load(open(path, 'rb'))['tubes']['trunk' if slot == 'top' else 'head']['levels'][0]['P'].astype(float)
            n = TUBES['trunk' if slot == 'top' else 'head'].columns[0] + 1
            i, k = np.divmod(np.arange((len(P.reshape(-1, 3)) // n - 1) * (n - 1)), n - 1)
            a = i * n + k
            _kept[sex].append(K.tree(P.reshape(-1, 3), np.concatenate([np.stack([a, a + 1, a + n + 1], -1), np.stack([a, a + n + 1, a + n], -1)])).ray_cast)
    return _kept[sex]


def lie(sex, folder, o, d, off=.005):
    """
    Where a strap lies on whoever wears it: a ray from outside at `o` the way `d` meets the thickest top there is there (they
    differ by a centimetre), `off` m before it; and the way outwards. (Laid over the bare body with room for a coat it stood
    three centimetres off everybody.)
    """
    d = unit(np.asarray(d, float))
    hits = [h for h in (cast(Vector(o), Vector(d), 1.5) for cast in worn(sex, folder)) if h[0] is not None]
    if not hits:
        raise SystemExit(f'nothing for a strap to lie on at {o}')
    p, n, _, _ = min(hits, key=lambda h: h[3])
    n = np.array(n) * -np.sign(np.dot(np.array(n), d))
    return np.array(p) + n * off, n


def grip(sex):
    """where a hanging hand holds a handle"""
    j, s = B.JOINTS[sex], 1.0 if sex == 'm' else .905
    w, d = j['wrist'], unit(j['hand'] - j['wrist'])
    ahead = unit(np.array([0, 0, 1.0]) - d * d[2])
    out = np.cross(ahead, d)
    out *= np.sign(out[0])
    return w + s * (d * .100 - out * .020), d, ahead, out


def bag(name, folder):
    sex, kind = name.split(':')
    j = B.JOINTS[sex]
    # (what is carried hangs in the right hand)
    g = grip(sex)[0] * (-1, 1, 1)
    hang = rigid('right arm', HANG)
    if kind == 'briefcase':
        mid = g + (0, -.075 - .140, 0)

        def marks(ink, p, c):
            x, y, z = p[..., 0], p[..., 1], p[..., 2]
            ink.seam(y - .115, .0016, .30)
            ink.plate(within(np.maximum(np.abs(z) - .150, np.abs(y + .030) - .085), .002), .0022, .30)
            ink.seam(np.where(np.abs(z) < .150, y - .040, 9), .0012, .25)
            ink.c = within(np.maximum(np.abs(np.abs(z) - .095) - .009, np.abs(y - .115) - .011), .0015)
        case = box_skin('case', (128, 96), mid, (.042, .140, .195), 6, hang, marks, bow=.10)
        pts = [mid + (0, .135, -.075), mid + (0, .185, -.070), mid + (0, .213, -.030), mid + (0, .213, .030), mid + (0, .185, .070), mid + (0, .135, .075)]
        strap = ribbon(pts, (1.0, 0, 0), .0075, .0075, hang, .6)
    elif kind in ('tote', 'shopper'):
        h = (.055, .165, .165) if kind == 'tote' else (.060, .170, .130)
        mid = g + (0, -.150 - h[1], 0)

        def marks(ink, p, c):
            x, y, z = p[..., 0], p[..., 1], p[..., 2]
            ink.seam(y - h[1] + .030, .0014, .22)
            if kind == 'tote':
                ink.plate(within(np.maximum(np.abs(z) - .075, np.abs(y + .035) - .070), .002), .0016, .22)
            else:
                ink.seam(np.abs(np.abs(p[..., 2]) - h[2] * .5) * (np.abs(x) < h[0] * .9) + 9 * (np.abs(x) >= h[0] * .9) * 0 + 9 * (np.abs(z) > h[2]), .0010, .10)
                ink.b = 0 * y
        case = box_skin('case', (128, 96), mid, h, 7 if kind == 'shopper' else 4, hang, marks, taper=-.06, bow=.12)
        w = .055
        pts = [mid + (0, h[1] - .03, -w), mid + (0, h[1] + .08, -w * .9), mid + (0, h[1] + .148, -.018), mid + (0, h[1] + .148, .018), mid + (0, h[1] + .08, w * .9), mid + (0, h[1] - .03, w)]
        strap = ribbon(pts, (1.0, 0, 0), .010 if kind == 'tote' else .005, .004, hang)
    elif kind == 'shoulder':
        # across the body: the bag on the right hip, the strap over the left shoulder
        y = j['hip'][1] + .030
        # (clear of a jacket's hem, which swings with the steps)
        mid = np.array([-(.234 if sex == 'm' else .222), y, -.020])
        both_ = lambda p: shares(CLASS['body'], (BONE['chest'], step(y + .12, y + .36, p[:, 1])), (BONE['pelvis'], 1 - step(y + .12, y + .36, p[:, 1])))

        def marks(ink, p, c):
            x, y_, z = p[..., 0], p[..., 1], p[..., 2]
            ink.plate(within(-(y_ + .015) , .002) * (x < .0), .0030, .35)
            ink.c = within(np.maximum(np.abs(z) - .014, np.abs(y_ + .012) - .010), .0015) * (x < 0)
        case = box_skin('case', (128, 96), mid, (.038, .090, .125), 4, rigid('body', BONE['pelvis']), marks, bow=.12)
        pts, out = [mid + (.010, .070, .098)], [np.array([-1.0, 0, .3])]
        # (over the chest and the back it lies on what is worn; towards the hip it hangs free of the hem)
        m = sex == 'm'
        high = y + (.475 if m else .440)
        at, over = (-.155, y + .09), (.106 if m else .094, high + .055)
        way_ = lambda f: (at[0] + (over[0] - at[0]) * f, at[1] + (over[1] - at[1]) * f)
        for f, off in ((0, .014), (.16, .010), (.32, .007), (.48, .005), (.64, .005), (.80, .005), (.94, .005)):
            p, n_ = lie(sex, folder, (*way_(f), .6), (0, 0, -1), off)
            pts.append(p), out.append(n_)
        for z, turn in ((.040, -.5), (.0, 0), (-.045, .5)):
            p, n_ = lie(sex, folder, (over[0], high + .5, z - turn * .5), (0, -1, turn))
            pts.append(p), out.append(n_)
        for f, off in ((.92, .005), (.72, .005), (.50, .006), (.26, .009), (0, .014)):
            p, n_ = lie(sex, folder, (*way_(f), -.6), (0, 0, 1), off)
            pts.append(p), out.append(n_)
        pts.append(mid + (.010, .070, -.098)), out.append(np.array([-1.0, 0, -.3]))
        strap = ribbon(pts, np.array(out), .013, .0035, both_)
    else:
        big = kind == 'cube'
        h = (.150, .225, .078) if not big else (.200, .215, .150)
        y1 = j['shoulder'][1] + .035
        back = -(.140 if sex == 'm' else .128)
        mid = np.array([0, y1 - h[1], back - h[2]])

        def marks(ink, p, c):
            x, y, z = p[..., 0], p[..., 1], p[..., 2]
            rear = z < 0
            if big:
                ink.seam(np.where(rear, y - h[1] + .055, 9), .0020, .35)
                ink.c = within(np.abs(y + .060) - .013, .002)
                for s in (1, -1):
                    ink.seam(np.where(rear, x - s * (h[0] - .022), 9), .0016, .25)
            else:
                ink.plate(within(np.where(rear, np.maximum(np.abs(x) - .115, np.abs(y + .085) - .105), 9), .002), .0040, .40)
                ink.seam(np.where(rear, np.maximum(np.abs(x) - .110, 0) + np.abs(y - .010), 9), .0016, .35)
                d = np.where(rear, y - (h[1] - .070) - .35 * np.maximum(np.abs(x) - .08, 0) * -1, 9)
                ink.seam(d, .0020, .40)
                ink.c = within(np.where(rear, np.maximum(np.abs(x - .095) - .004, np.abs(y - .0) - .016), 9), .0012)
        case = box_skin('case', (128, 96), mid, h, 4 if not big else 9, rigid('body', BONE['chest']), marks, taper=.10 if not big else 0, bow=0)
        pts, out = [], []
        s_, k_ = (1, 1) if sex == 'm' else (.9, .928)
        # up from the pack over the left shoulder, down the chest, round the ribs under the arm to the pack's lower corner, behind
        # the back, and the same on the right
        left = [((.085 * s_, y1 - .040, back - .010), (0, .5, -1))]
        left += [lie(sex, folder, (.104 * s_, y1 + .5, z - turn * .5), (0, -1, turn)) for z, turn in ((-.060, .5), (-.015, .1), (.030, -.4))]
        left += [lie(sex, folder, (x * s_, yy * k_ + SOLE, .6), (0, 0, -1)) for x, yy in ((.108, 1.390), (.112, 1.330), (.118, 1.270), (.128, 1.210), (.142, 1.160))]
        for a, yy in ((50, 1.118), (80, 1.090), (115, 1.070)):
            q = np.radians(a)
            left.append(lie(sex, folder, (.6 * math.sin(q), yy * k_ + SOLE, .6 * math.cos(q)), (-math.sin(q), 0, -math.cos(q))))
        left.append((np.array([.120 * s_, y1 - .375, back - .004]), np.array([0, 0, -1.0])))
        for p, n_ in left:
            pts.append(np.asarray(p, float)), out.append(np.asarray(n_, float))
        flip = np.array([-1, 1, 1])
        for p, n_ in left[::-1]:
            pts.append(np.asarray(p, float) * flip), out.append(np.asarray(n_, float) * flip)
        strap = ribbon(pts, np.array(out), .020, .005, rigid('body', BONE['chest']))
    return dict(slot='bag', name=name, tubes={'case': case, 'strap': strap})


def mask(name):
    sex = sexof(name)
    h0, S = head_middle(sex), 1 if sex == 'm' else .94
    j = B.JOINTS[sex]['head']
    skin = skull(sex, False)

    def way(v, u):
        th = (u - .5) * 2 * 1.42
        y = j[1] + S * (-.046 + .086 * v + .0 * u) * (1 - 0) + 0
        # (it narrows to the ears)
        side = step(.45, 1.35, np.abs(th))
        y = y * (1 - .55 * side) + (j[1] + .012 * S) * .55 * side
        return np.stack([0 * y, y, 0 * y + h0[2]], -1), level(th)
    # (one mask for young and old, over whichever nose stands out further; it is stretched from the tip of the nose to the
    # cheeks and the chin, and shows nothing of what lies between)
    c, aged = (Cover('mask', (96, 64), way, .22).meet(skull(sex, True, q)) for q in (False, True))
    face = np.maximum(c.r, aged.r)
    out = face
    for axis, n in ((0, 9), (1, 4)):
        out = np.max([np.take(out, np.clip(np.arange(out.shape[axis]) + i, 0, out.shape[axis] - 1), axis) for i in range(-n, n + 1)], 0)
    c.lay(np.maximum(blur(out, 6, 3, False), face + .0015) + .0030)
    ink = Ink(c.r.shape)
    for q in (.33, .55, .77):
        ink.seam((c.v[:, None] - q) * .09 * np.ones_like(c.r), .0016, .09)
    ink.seam((c.v[:, None] - .95) * .09 * np.ones_like(c.r), .0010, .15)
    return dict(slot='face', name=name, tubes={'mask': Skin(c, ink.marks(), weigh=rigid('head', HEAD), tight=.2)})


def glasses(name):
    """a wire: from the left ear to the hinge, round the glass (twelve corners), over the nose, and the same on the right"""
    sex = sexof(name)
    j, S = B.JOINTS[sex]['head'], np.array([1, 1, 1]) if sex == 'm' else np.array([.945, .930, .942])
    # (a glass is 47 × 36 mm, a little fuller above; it lies round the face)
    turn = np.radians(24 - 30 * np.arange(13))
    x, y = .0375 + .0235 * np.sign(np.cos(turn)) * np.abs(np.cos(turn)) ** .82, .0550 + .0178 * np.sign(np.sin(turn)) * np.abs(np.sin(turn)) ** .82
    front = lambda x: .1020 - 5.4 * (x - .0125) ** 2
    ring = np.stack([x, y, front(x)], -1)
    nose = ring[8]
    half = np.array([(.0790, .0600, .000), *ring, ring[-1], nose, nose, ])
    pts = j + S * np.concatenate([half, half[::-1] * (-1, 1, 1)])
    # (over to the nose the line goes unseen: as thick as nothing)
    thick = np.r_[1, np.ones(13), 0, 0, 1]
    thick = .00135 * np.r_[thick, thick[::-1]]
    n = len(pts) - 1
    T = unit(np.array([pts[min(i + 1, n)] - pts[max(i - 1, 0)] for i in range(n + 1)]))

    def way(v, u):
        s = v * n
        i = np.minimum(np.floor(s).astype(int), n - 1)
        f = (s - i)[..., None]
        t = unit(T[i] * (1 - f) + T[i + 1] * f)
        th = u * 2 * np.pi - np.pi
        Z = np.broadcast_to(np.array([0, 0, 1.0]), t.shape)
        Z = unit(Z - t * np.sum(Z * t, -1)[..., None] + np.array([1e-4, 0, 0]))
        return pts[i] * (1 - f) + pts[i + 1] * f, np.cross(Z, t) * np.sin(th)[..., None] + Z * np.cos(th)[..., None]
    c = Cover('wire', (16, 160), way).lay(lambda v, u: np.interp(v, np.linspace(0, 1, n + 1), thick) + 0 * u)
    ink = Ink(c.r.shape)
    ink.b += 1
    return dict(slot='face', name=name, tubes={'wire': Skin(c, ink.marks(), weigh=rigid('head', HEAD), tight=.02)})


def telephone(name):
    sex = sexof(name)
    g, d, ahead, out = grip(sex)
    mid = g + d * -.012 - out * .004 + ahead * .012
    half = (.0368, .0045, .0745)

    def way(v, u):
        th = u * 2 * np.pi - np.pi
        y = np.interp(v, [0, .24, .26, .74, .76, 1], [-1, -1, -.9, .9, 1, 1]) * half[1]
        return mid - out * y[..., None], d * np.sin(th)[..., None] + ahead * np.cos(th)[..., None]

    def r(v, u):
        th = u * 2 * np.pi - np.pi
        s = (np.abs(np.sin(th) / half[0]) ** 9 + np.abs(np.cos(th) / half[2]) ** 9) ** (-1 / 9)
        return s * np.interp(v, [0, .24, .76, 1], [0, 1, 1, 0])
    c = Cover('thing', (64, 64), way).lay(r)
    ink = Ink(c.r.shape)
    p = c.P - mid
    a, b = np.abs(p @ d), np.abs(p @ ahead)
    ink.b = within(np.maximum(a - half[0] + .003, b - half[2] + .004), .0012) * (c.v[:, None] < .25)
    return dict(slot='thing', name=name, tubes={'thing': Skin(c, ink.marks(), closed=(True, True), weigh=rigid('arm', HAND), tight=.02)})


#: everything there is, slot by slot, in the order the game numbers it (0 = nothing)
SHAPES = {
    'head': ['m:young', 'm:grown', 'm:old', 'w:young', 'w:old', 'm:young-under', 'm:grown-under', 'm:old-under', 'w:young-under', 'w:old-under'],
    'hair': list(HAIR),
    'top': list(TOPS),
    'hand': ['m:rest', 'm:grip', 'w:rest', 'w:grip'],
    'bottom': ['m:slacks', 'm:jeans', 'm:wide', 'w:slim', 'w:flow', 'w:bare'],
    'skirt': ['w:flare', 'w:tight', 'w:pleats', 'w:long'],
    'shoes': ['m:leather', 'm:sneaker', 'w:pump', 'w:sneaker', 'w:leather', 'w:boot'],
    'bag': ['m:briefcase', 'm:tote', 'm:shoulder', 'm:pack', 'm:cube', 'm:shopper', 'w:tote', 'w:shoulder', 'w:pack', 'w:shopper'],
    'face': ['m:mask', 'w:mask', 'm:glasses', 'w:glasses'],
    'thing': ['m:telephone', 'w:telephone'],
}


def make(slot, name, folder):
    if slot == 'head':
        return head(name)
    if slot == 'hair':
        return hair(name)
    if slot == 'top':
        return top(name, folder)
    if slot == 'hand':
        return hand(name)
    if slot == 'bottom':
        return bottom(name, folder)
    if slot == 'skirt':
        return skirt(name, folder)
    if slot == 'shoes':
        return shoe(name)
    if slot == 'bag':
        return bag(name, folder)
    if slot == 'face':
        return mask(name) if name.endswith('mask') else glasses(name)
    return telephone(name)

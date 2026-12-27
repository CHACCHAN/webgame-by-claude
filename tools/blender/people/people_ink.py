"""
What every shape is made with: the weights (which bones carry a place; from the places alone, so that whatever is worn
together moves together) and the ink (what is painted on a square of the atlas: relief, colours, shade).
"""
import math

import numpy as np

import people_body as B
import people_kit as K
import people_walk as W
from people_fit import blur, unit  # noqa: F401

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


def falls(sex):
    """by height: how much of what hangs from the waist goes with the hinges (at the hips it still lies on the body, or every hem over them stood out)"""
    j = B.JOINTS[sex]
    return lambda y: step(j['spine'][1] - .03, j['hip'][1] - (.16 if sex == 'm' else .24), y)


_WALKER = {}


def loose(sex, p, long=False):
    """how much of the hinges' turns a garment of these places takes (eight bearings)"""
    if sex not in _WALKER:
        _WALKER[sex] = W.clips(B.JOINTS[sex], sex)['figure']
    out = _WALKER[sex].loose(p, falls(sex), .21 if long else .48)
    print('takes', sex, 'long' if long else '', np.round(out, 2))
    return out


def body_weights(sex, swing=.6, long=False):
    """a top's trunk, a skirt: chest, spine, pelvis; below the waist the hinges take over (a woman's top as a skirt under it does); `swing`: how much, a number or `loose`"""
    j = B.JOINTS[sex]
    ys, yc, hip, sh = j['spine'][1], j['chest'][1], j['hip'][1], j['shoulder']
    down = falls(sex)

    def f(p):
        y = p[:, 1]
        chest, pelvis = step(ys + .05, yc + .03, y), 1 - step(ys - .08, ys + .05, y)
        a, b, t = panels(p, long)
        first = BONE['long_0' if long else 'skirt_0']
        fall = np.minimum((swing if np.ndim(swing) == 0 else np.take(swing, a - first) * (1 - t) + np.take(swing, b - first) * t) * down(y), 1)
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


def arm_weights(sex, short=False):
    """`short`: a sleeve that ends over the elbow hangs from the upper arm alone, whatever the forearm does"""
    def f(p):
        s = along_arm(sex, p)
        hand = step(1.88, 2.06, s)
        # (a corner outside, where the elbow is, and a wider bend in its crook)
        out = step(.020, -.030, p[:, 2] - np.interp(s, [0, 1, 2], [B.JOINTS[sex][k][2] for k in ('shoulder', 'elbow', 'wrist')]))
        fore = step(.80 + .10 * out, 1.18 - .08 * out, s) * (1 - hand) * (not short)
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
        # (at the fork the cloth is common to both legs; a hand's breadth further down each thigh has its own, and they pass each other)
        near = .0028 + .0272 * step(j['hip'][1] - .175, j['hip'][1] - .085, y)
        left = step(-near, near, x)
        return shares(CLASS['body'], (BONE['pelvis'], pelvis), (BONE['thigh_l'], thigh * left), (BONE['thigh_r'], thigh * (1 - left)), (BONE['shin_l'], shin * (1 - foot) * left), (BONE['foot_l'], shin * foot * left))
    return f


def shoe_weights(sex):
    """the foot and its toes; what goes up round the ankle bends with the shin"""
    j = B.JOINTS[sex]

    def f(p):
        toe = step(j['ball'][2] - .025, j['ball'][2] + .015, p[:, 2])
        shin = step(j['ankle'][1] - .02, j['ankle'][1] + .08, p[:, 1]) * (1 - toe)
        return shares(CLASS['body'], (BONE['foot_l'], (1 - toe) * (1 - shin)), (BONE['toe_l'], toe), (BONE['shin_l'], shin))
    return f


def head_weights(sex, falls=False):
    j = B.JOINTS[sex]

    def f(p):
        y, z = p[:, 1] - j['head'][1], p[:, 2]
        low = -.030 - .055 * step(.0, .05, z)
        head = step(low - .035, low + .015, y)
        chest = 1 - step(-.055, .0, p[:, 1] - j['neck'][1])
        # (the foot of the neck lies on the shoulders: turning with the neck it would come through what is worn)
        up, wide = p[:, 1] - j['neck'][1], np.hypot(p[:, 0], z - j['neck'][2] - .010) * (1 if sex == 'm' else 1.12)
        # (at the front that ends below the throat: what stands out further up is the chin)
        chest = np.maximum(chest, step(.066, .083, wide) * step(.055, .020, up + .050 * step(-.015, .025, z)))
        if falls:
            # hair that lies on the shoulders goes partly with them
            chest = step(-.10, -.26, y) * .85
            head = 1 - chest
        neck = np.clip(1 - head - chest, 0, 1)
        return shares(CLASS['head'], (HEAD, head), (NECK, neck), (CHEST, chest))
    return f


def rigid(cls, bone):
    return lambda p: shares(CLASS[cls] if isinstance(cls, str) else cls, (bone, np.ones(len(p))))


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

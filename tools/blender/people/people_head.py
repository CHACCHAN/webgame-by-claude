"""
Heads: a dozen faces, each a set of proportions round the means of Japanese adults (AIST's head and face survey: a man's head
23.2 cm high, 16.1 wide, 18.9 long, 14.7 over the cheekbones, 11.4 at the jaw's corners, the eyes 6.4 cm apart and 2.9 wide,
the nose 5.3 long and 3.7 wide, the mouth 5.0; a woman's 21.8, 15.3, 17.8, 13.9, 10.5, 6.1, 2.9, 5.0, 3.4, 4.7). Nobody's
likeness: numbers, drawn apart from each other. Sculpted from soft solids on a grid of 1.1 mm: skull, brows, sockets, balls
with their lids over them, nose with wings and openings, lips, chin, ears; laid over by the head's tube (people_fit.py).
Lengths in metres from the head's joint (its middle, 5 cm over the chin), on a man's head; a woman's is scaled.
"""
import hashlib
import inspect
import math
import os

import numpy as np

import people_body as B
import people_kit as K
import people_lay as L
from people_fit import TUBES, Cover, Skin, blur, unit
from people_ink import Ink, head_weights, line, noise, within

step = K.step
UP = np.array([0, 1.0, 0])


def level(th):
    return np.stack([np.sin(th), 0 * th, np.cos(th)], -1)


#: how a face differs from the mean: `wide` cheekbones, `jaw` its corners, `long` the lower face, `chin` its breadth, `eye`
#: opening, `slant`, `apart`, `fold` of the upper lid (0 none … 1), `nose` its length, `wing` breadth, `bridge` height, `tip`,
#: `lips` fullness, `mouth` breadth, `cheek` flesh, `brow` thickness and how it lies, `age` 0 … 1, `up` paint (0 … 1), `beard` its shade, `arch` of the brows
FACES = {
    'm:a': dict(age=.10, cheek=1.1),
    'm:b': dict(age=.14, wide=1.05, jaw=1.10, long=.98, eye=.84, slant=.02, wing=1.10, bridge=-.0014, cheek=2.3, brow=1.20, arch=1.3, mouth=1.02, beard=1.3),
    'm:c': dict(age=.12, wide=.955, jaw=.92, long=1.06, eye=1.08, fold=.9, bridge=.0018, nose=1.05, lips=.95, cheek=.7, brow=.9, arch=.7, chin=.94, beard=.5),
    'm:d': dict(age=.45, wide=1.02, jaw=1.05, eye=.86, cheek=1.7, wing=1.07, brow=1.10, lips=.90, long=1.01, beard=1.9),
    'm:e': dict(age=.55, wide=.98, jaw=.96, long=1.04, eye=.88, cheek=.55, bridge=.0012, nose=1.05, brow=.95, lips=.84, beard=1.6),
    'm:f': dict(age=.06, wide=1.02, jaw=.97, long=.96, eye=1.02, slant=.03, fold=.2, bridge=-.0010, nose=.95, wing=1.02, cheek=1.9, brow=.85, arch=.6, lips=1.12, mouth=.97, chin=.95, beard=.3),
    'm:g': dict(age=.65, wide=1.05, jaw=1.10, long=1.02, eye=.80, slant=-.03, wing=1.12, nose=1.06, cheek=2.0, brow=1.25, arch=1.3, lips=.95, mouth=1.05, beard=1.7),
    'm:h': dict(age=.30, wide=.975, jaw=1.08, long=1.045, eye=.93, slant=.01, fold=.75, apart=.97, wing=.97, nose=1.03, bridge=.0008, cheek=1.0, brow=1.35, arch=.8, lips=1.02, mouth=1.06, chin=1.08, beard=2.2),
    'm:old': dict(age=.95, wide=1.0, jaw=1.02, eye=.76, cheek=.4, nose=1.08, wing=1.10, brow=1.1, lips=.74, slant=-.05, beard=.8),
    'w:a': dict(age=.05, up=.7, fold=.8, eye=1.08, lips=1.05, jaw=.97),
    'w:b': dict(age=.10, up=.45, wide=1.045, jaw=1.03, eye=.94, cheek=1.25, bridge=-.0010, wing=1.05, lips=1.0, fold=.3),
    'w:c': dict(age=.12, up=1.0, wide=.965, jaw=.93, long=1.03, eye=1.14, fold=1.0, bridge=.0014, lips=1.10, cheek=.85, arch=1.3, chin=.92, slant=.03),
    'w:d': dict(age=.45, up=.8, wide=1.0, jaw=1.0, eye=.98, fold=.7, cheek=.90, lips=.94),
    'w:e': dict(age=.06, up=.9, wide=1.03, jaw=.95, long=.955, eye=1.0, slant=.04, fold=.1, bridge=-.0013, nose=.95, cheek=1.6, arch=.5, lips=1.12, mouth=.95, chin=.9),
    'w:f': dict(age=.28, up=.55, wide=.97, jaw=1.02, long=1.05, eye=.90, slant=-.02, fold=.5, bridge=.0010, nose=1.06, cheek=.75, arch=1.2, lips=.90, mouth=1.04, chin=1.06),
    'w:g': dict(age=.16, up=.25, wide=1.055, jaw=.99, long=.985, eye=.88, slant=.05, fold=.05, apart=1.03, bridge=-.0016, nose=.97, wing=1.09, cheek=1.9, arch=.7, lips=.96, mouth=1.0, chin=.97),
    'w:h': dict(age=.68, up=.6, wide=.985, jaw=1.03, long=1.03, eye=.87, slant=-.04, fold=.6, nose=1.04, bridge=.0006, cheek=1.15, arch=1.1, lips=.84, mouth=1.03),
    'w:old': dict(age=.92, up=.4, wide=1.02, jaw=1.05, eye=.80, fold=.4, cheek=.6, wing=1.06, nose=1.05, lips=.75, slant=-.06),
}
MEAN = dict(wide=1.0, jaw=1.0, long=1.0, chin=1.0, eye=1.0, slant=0.0, apart=1.0, fold=.45, nose=1.0, wing=1.0, bridge=0.0, tip=1.0, lips=1.0, mouth=1.0, cheek=1.0, brow=1.0, arch=1.0, age=.1, up=0.0, beard=1.0)
#: a woman's head against a man's
SMALL = np.array([.950, .940, .942])

#: the eye: its middle, the ball (a little bigger than one is: what is seen of it reaches further round than 12 mm go)
EYE = np.array([.0318, .0575, .0668])
BALL = .0136

#: a man's head from the side and from before, by height: half its width, where it is widest, how far it goes to the front and
#: to the back, how square it is before (the exponent of its section: under the cheekbones it runs to the mouth like a bow's head)
SECTIONS = np.array([
    (-.0545, .0115, .0590, .0690, .0470, 2.0), (-.0510, .0200, .0545, .0780, .0320, 2.0), (-.0455, .0285, .0480, .0822, .0190, 2.0), (-.0380, .0368, .0390, .0826, .0050, 1.95),
    (-.0270, .0445, .0270, .0795, -.0130, 1.90), (-.0150, .0505, .0150, .0822, -.0300, 1.86), (.0000, .0556, .0080, .0842, -.0480, 1.86), (.0150, .0608, .0060, .0838, -.0660, 1.90),
    (.0300, .0670, .0060, .0812, -.0800, 2.0), (.0450, .0718, .0040, .0800, -.0890, 2.15), (.0580, .0740, .0010, .0810, -.0940, 2.3), (.0660, .0750, -.0020, .0836, -.0960, 2.35),
    (.0750, .0764, -.0050, .0868, -.0978, 2.35), (.0880, .0784, -.0085, .0886, -.0993, 2.3), (.1000, .0795, -.0100, .0888, -.0997, 2.25)])
#: over its last section the head closes like an egg up to here
CROWN = .1780


def relief(t, sex):
    """
    What stands over that plain head and lies under it, in metres. Two lists: before (across, up, how high, how wide, how tall) and
    at the sides (ahead, up, …). Small hills on one surface, not solids joined to it: those swell where they meet it
    """
    m, a, c, w = sex == 'm', t['age'], t['cheek'], t['wide']
    low = lambda y: y if y > .02 else .02 + (y - .02) * t['long']
    old = max(a - .3, 0) / .65
    front = [
        (.0485 * w, .0360, .0034 if m else .0026, .0150, .0110 if m else .0130),                                   # the cheekbone
        (.0300, .0270, .0008 + .0010 * (c - 1) + (0 if m else .0014) - .0008 * old, .0130, .0140),  # the cheek's flesh before it
        (.0430, low(.0060), (-.0022 if m else -.0004) * (1 + (.6 if m else 3) * old) + (.0034 if m else .0024) * (c - 1), .0130, .0170),               # the hollow under the bone
        (0, low(-.0405), .0022 if m else .0014, .0125 * t['chin'], .0085),                          # the chin
        (0, low(-.0245), -.0020, .0170, .0052),                                                     # under the lip
        (.0270, low(-.0370), -.0014 if m else -.0006, .0075, .0080),                                # beside the chin
        (.0250, .1040, .0012, .0170, .0160),                                                        # the forehead's two hills
        (0, .1240, .0008, .0350, .0140),
        (.0580, .0860, -.0018, .0100, .0160),                                                       # where the temple begins
        (.0340, .0735, .0026 if m else .0006, .0150, .0050), (.0130, .0725, .0022 if m else .0004, .0075, .0050),  # the ridge under the brows
        (.0200, .0045, -.0010 - .0010 * old, .0060, .0100),
    ] + ([] if m else [(.0340, low(-.0100), .0018 * (1 - 1.6 * old) + .0010 * (c - 1.4), .0170, .0170), (.0200, low(-.0360), .0008, .0100, .0080)])   # a woman's cheek runs down full to the chin
    side = [
        (.0290, .0360, (.0024 if m else .0014) * w, .0220, .0085),                                                    # the cheekbone's bow to the ear
        (.0080, low(-.0050), .0028 if m else -.0004, .0170, .0190), (.0040, low(-.0190), .0016 if m else -.0008, .0110, .0080),  # the jaw's muscle, its corner
        (.0400, .0820, -.0022, .0180, .0170),                                                       # the temple
        (.0360, low(.0060), (-.0016 if m else -.0008) + .0022 * (c - 1), .0160, .0170),
        (.0300, low(-.0300), .0030 * old, .0140, .0100),                                            # what sinks to the jaw's edge
    ]
    return front, side


def of(name):
    sex = name[0]
    t = dict(MEAN)
    if sex == 'w':
        t.update(jaw=.92, chin=.74, long=.935, eye=1.20, brow=.62, lips=1.06, bridge=-.0012, wing=.86, cheek=1.55, nose=.95, tip=.92)
    for k, v in FACES[name].items():
        t[k] = v * t[k] if k in ('jaw', 'chin', 'brow', 'lips', 'wing', 'cheek', 'eye', 'long', 'nose', 'tip') and sex == 'w' else v
    return t


def lids(t, ex):
    """how high the upper and the lower lid's edge stand at a width from the eye's middle (towards the ear +)"""
    a, e = t['age'], t['eye']
    w = .0141
    q = np.clip(np.abs(ex + .0012) / (w + .0012), 0, 1)
    up = (.0047 * e) * (1 - q ** 2.1) - .0012 * a * step(.002, .013, ex)
    q = np.clip(np.abs(ex - .0018) / (w - .0018 * np.sign(ex - .0018)), 0, 1)
    lo = -(.0040 * (.75 + .25 * e)) * (1 - q ** 2.1)
    tilt = (.095 + t['slant']) * ex
    return up + tilt, lo + tilt


def block(t, sex):
    """the head without features, by its sections; the lower face longer or shorter, cheekbones and jaw by the face's numbers"""
    y0, a, zc, zf, zb, n = SECTIONS.T.copy()
    L, w, jw = t['long'], t['wide'], t['jaw']
    a = a * np.interp(y0, [-.055, -.040, -.027, .000, .015, .045, .066, .088], [t['chin'], .6 * t['chin'] + .4 * jw, jw, jw, .5 * (jw + w), w, .7 * w + .3, 1])
    # (the flesh of the cheeks; it sinks with the years)
    c, old = t['cheek'], t['age']
    a = a + np.interp(y0, [-.027, 0, .015, .030, .045], [.0008, .0022, .0020, .0008, 0]) * (c - 1)
    if sex == 'w':
        # (no ridge over the eyes, the forehead rounder and upright)
        zf = zf + np.interp(y0, [.058, .066, .075, .088, .100], [0, -.0008, -.0022, -.0010, .0004])
    y = np.where(y0 < .020, .020 + (y0 - .020) * L, y0)
    front, side = relief(t, sex)
    hills = lambda list_, A, B: sum(h * np.exp(-((A - x) / w_) ** 2 - ((B - y_) / h_) ** 2) for x, y_, h, w_, h_ in list_)
    row = K.curve(y, np.stack([a, zc, zf - zc, zc - zb, n], -1))
    top, low = y[-1], y[0]

    def f(X, Y, Z):
        q = row(np.clip(Y, low, top))
        a, zc, ff, bb, n = (q[..., i] for i in range(5))
        d = Z - zc
        ahead = d > 0
        n = np.where(ahead, n, 2.1)
        r = (np.abs(X) / a) ** n + (np.abs(d) / np.where(ahead, ff, bb)) ** n
        # (over the last section it closes like an egg, under the first one round the chin)
        k = 2.12
        over = np.clip(Y - top, 0, None) / (CROWN - top)
        rho = (r ** (k / n) + over ** k) ** (1 / k)
        far = np.sqrt(X * X + d * d + np.clip(Y - top, 0, None) ** 2)
        out = far * (1 - 1 / np.maximum(rho, 1e-3))
        out = out - hills(front, np.abs(X), Y) * step(.015, .040, Z) - hills(side, Z, Y) * step(.022, .050, np.abs(X))
        return np.where(Y < low, np.maximum(out, low - Y), np.maximum(out, -.030))
    return f, np.array([-.085, low - .004, -.105]), np.array([.085, CROWN + .004, .095])


def spline(pts, n=9):
    """points between points, smoothly"""
    p = np.asarray(pts, float)
    return K.curve(np.linspace(0, 1, len(p)), p)(np.linspace(0, 1, n))


class Face:
    def __init__(self, name):
        self.name, self.sex, self.t = name, name[0], of(name)
        self.j = B.JOINTS[self.sex]['head']
        self.S = np.array([1.0, 1, 1]) if self.sex == 'm' else SMALL

    def at(self, x, y, z):
        return np.array([x, y, z], float)

    def nose(self):
        """the nose's height, tip and length: dorsum by height, as sections of its own"""
        t = self.t
        b, long = t['bridge'], .0530 * t['nose']
        root, tip = .0655, .0655 - long + .0085
        return dict(root=root, tip=tip, base=tip - .0085, b=b)

    def sculpt(self, h=.0011, features=True):
        """the field of a man's head in its own frame; without `features`: what hair and masks lie on"""
        t, at = self.t, self.at
        m, a = self.sex == 'm', t['age']
        f = K.Field((-.092, -.165, -.112), (.092, .186, .128), h)
        egg, rod, ball = K.egg, K.rod, K.ball
        both = B.both
        w, jw, L = t['wide'], t['jaw'], t['long']
        low = lambda y: y if y > .02 else .02 + (y - .02) * L       # the lower face, longer or shorter
        f.add(block(t, self.sex))
        # ---- the neck behind and under the jaw
        n = B.JOINTS[self.sex]['neck'] - self.j
        q = n / self.S
        rn = (.0570 if m else .0470) / self.S[0]
        mid = K.curve([q[1] - .09, q[1] - .03, q[1] + .02, -.034, .022, .06], [q[2] - .004, q[2] + .001, q[2] + .006, -.012, -.026, -.036])
        wide = K.curve([q[1] - .09, q[1] - .03, q[1] + .02, -.034, .022, .06], [1.25, 1.08, 1.0, .97, .95, .80] if m else [1.25, 1.06, .96, .90, .90, .78])

        def column(X, Y, Z):
            d = Z - mid(Y)
            # (broader from front to back than across, the more the higher up)
            x = X / (.88 + .12 * step(q[1] + .02, q[1] - .05, Y))
            return (np.sqrt(x * x + d * d) - wide(Y) * rn) * .94
        f.add((column, at(-.075, -.17, -.10), at(.075, .050, .05)), .013)
        # (from behind the ear to the breastbone; the throat)
        both(f, K.limb(spline([at(.0415, .0040, -.036), at(.0345, -.0480, -.006), q + (.011, -.034, .050)]), np.linspace(.0100, .0070, 9)[:, None] * np.ones((9, 3))), .020)
        if m:
            f.add(ball(q + (0, .010, .0545), .0070), .016)
        f.add(egg(at(0, -.0400, .0300), np.array([.0300, .0110, .0300])), .014)
        if not features:
            return f
        # ---- the brows' ridge, the sockets: deepest beside the root of the nose
        both_cut(f, egg(at(.0215, .0630, .0890), np.array([.0085, .0080, .0098 + .0015 * a]), K.rot('y', .25)), .010)
        both_cut(f, egg(at(.0335, .0600, .0935), np.array([.0170, .0105, .0112 + .0024 * a]), K.rot('y', .32)), .010)
        # ---- the nose: a roof from between the eyes down to its tip, the tip, wings, the wall between the openings
        N = self.nose()
        b, y1, y0 = N['b'], N['tip'], N['base']
        tp, wg = t['tip'] * (1 if m else .92), t['wing']
        ys = np.array([y0 - .0005, y0 + .0035, y1, y1 + .0065, y1 + .0140, y1 + .0230, N['root'] - .0060, N['root'] + .0040])
        half = np.array([.0085 * wg, .0125 * wg, .0140 * wg, .0135, .0120, .0105, .0095, .0090])
        dorsum = np.array([.0895, .0965 + .5 * b, .1000 + .6 * b, .0982 + .8 * b, .0938 + b, .0892 + b, .0862 + b, .0850 + .3 * b])
        roof = K.curve(ys, np.stack([half, dorsum], -1))

        def nose(X, Y, Z):
            g = roof(np.clip(Y, ys[0], ys[-1]))
            deep = g[..., 1] - .0700
            r = ((np.abs(X) / g[..., 0]) ** 1.75 + (np.abs(np.maximum(Z - .0700, 0)) / deep) ** 1.75) ** (1 / 1.75)
            d = np.sqrt(X * X + np.maximum(Z - .07, 0) ** 2) * (1 - 1 / np.maximum(r, 1e-2))
            d = np.maximum(d, -.012)
            return np.maximum(np.maximum(d, .066 - Z), np.maximum(ys[0] - Y, Y - ys[-1]))
        f.add((nose, at(-.02, ys[0], .062), at(.02, ys[-1], .104)), .0055)
        f.add(egg(at(0, y1 + .0002, .0935 + b * .6), np.array([.0090 * tp, .0080 * tp, .0088 * tp])), .0045)
        both(f, egg(at(.0116 * wg, y1 - .0018, .0868 + b * .3), np.array([.0060, .0066, .0094]) * wg, K.rot('y', .40)), .0064)
        f.add(egg(at(0, y0 + .0010, .0905 + b * .4), np.array([.0032, .0042, .0085])), .003)
        both_cut(f, rod(at(.0060 * wg, y0 - .0040, .0935 + b * .4), at(.0064 * wg, y0 + .0055, .0890), .0024, .0016), .0014)
        # (the crease round the wing)
        both_cut(f, K.limb(spline([at(.0160 * wg, y1 + .0052, .0840), at(.0196 * wg, y1 - .0010, .0822), at(.0176 * wg, y1 - .0082, .0815)], 7), np.full((7, 3), .0009)), .0036)
        # ---- mouth: the teeth's arch under it, two lips, the line between them
        l, mw = t['lips'], .0240 * t['mouth'] * (1 if m else .96)
        ym = low(-.0088)
        f.add(egg(at(0, ym + .001, .0665), np.array([.0290, .0230, .0205])), .014)
        def bow(pts, thick):
            """a roll across the face: by the width, its height, its depth, how thick it is"""
            pts, thick = np.asarray(pts, float), np.asarray(thick, float)
            way = K.curve(np.r_[pts[:, 0], .06], np.column_stack([np.r_[pts[:, 1], pts[-1, 1]], np.r_[pts[:, 2], pts[-1, 2] - .02], np.r_[thick, thick[-1]]]))

            def g(X, Y, Z):
                e = way(np.abs(X))
                return np.sqrt((Y - e[..., 0]) ** 2 + (Z - e[..., 1]) ** 2 + np.maximum(np.abs(X) - mw + .001, 0) ** 2) * .92 - e[..., 2]
            return g, at(-mw - .001, pts[:, 1].min() - .007, .070), at(mw + .001, pts[:, 1].max() + .007, .097)
        k = l ** .5
        f.add(bow([(0, ym + .0034 * k, .0868), (.0055, ym + .0042 * k, .0868), (.0130, ym + .0032, .0842), (.0195, ym + .0018, .0797), (mw, ym + .0002, .0748)], np.array([.0044, .0046, .0040, .0028, .0012]) * k), .0032)
        f.add(bow([(0, ym - .0054 * k, .0852), (.0060, ym - .0053 * k, .0848), (.0135, ym - .0042, .0822), (.0195, ym - .0024, .0783), (mw, ym - .0008, .0746)], np.array([.0054, .0054, .0044, .0026, .0010]) * k), .0034)
        cut = bow([(0, ym - .0007, .0918), (.0055, ym + .0002, .0914), (.0140, ym - .0003, .0880), (.0200, ym - .0005, .0833), (mw, ym - .0008, .0785)], [.0007, .0007, .0007, .0007, .0008])
        f.cut(cut, .0022)
        both_cut(f, ball(at(mw + .0004, ym - .0002, .0795), .0008), .0035)
        # the groove from the nose to the lip
        f.cut(rod(at(0, y0 - .0030, .0890), at(0, ym + .0105, .0905), .0019, .0024), .0040)
        # ---- the folds of age
        if a > .3:
            k = (a - .3) / .65
            both_cut(f, K.limb(spline([at(.0205 * wg, y1 - .001, .0845), at(.0270, .0080, .0830), at(.0330, ym + .001, .0765)]), np.full((9, 3), .0005 + .0008 * k)), .0060)
            both_cut(f, K.limb(spline([at(.0200, .0465, .0800), at(.0300, .0405, .0795), at(.0410, .0440, .0735)]), np.full((9, 3), .0004 + .0006 * k)), .0050)
        # ---- eyes: the balls, and lids over them with an opening
        s, p = f.box((-.062, .030, .05), (.062, .088, .115))
        x, y, z = np.abs(p[0]) - EYE[0] * t['apart'], p[1] - EYE[1], p[2] - EYE[2]
        r = np.sqrt(x * x + y * y + z * z)
        up, lo = lids(t, x)
        skin = K.smin(f.d[s], r - (BALL + .0020), .0085)
        # the fold over the upper lid, and what hangs over it
        fold = up + .0022 + .0016 * t['fold'] - .0008 * a
        deep = (.0004 + .0010 * t['fold']) * step(.0165, .0120, np.abs(x + .001))
        shell = np.abs(skin) - .0009
        groove = np.maximum(np.abs(y - fold) - .0005, shell)
        skin = np.where(z > 0, K.smax(skin, -groove - (.0009 - deep), .0014), skin)
        # the opening: what lies between the two edges, down to the ball
        open_ = np.minimum(np.minimum(up - y, y - lo) * .95, .0141 - np.abs(x))
        skin = K.smax(skin, np.minimum(open_, z - np.where(np.abs(x) < .0100, 0, .0080 - .55 * (np.abs(x) - .0100))), .0009)
        d = np.minimum(skin, r - BALL)
        # (the inner corner's flesh, and the outer one's end)
        d = K.smin(d, np.sqrt((x + .0128) ** 2 + (y + .0010) ** 2 + ((z - .0062) * .8) ** 2) - .0024, .0016)
        f.d[s] = K.smin(d, np.sqrt((x - .0134) ** 2 + (y - .0012) ** 2 + (z - .0040) ** 2) - .0022, .0016).astype(np.float32)
        return f

    def world(self, v):
        return v * self.S + self.j


def both_cut(f, shape, k):
    f.cut(shape, k)
    f.cut(B.mirror(shape), k)


# ---------------------------------------------------------------- laid over by its tube

#: a head's square: the one place somebody looks at from 70 cm
SQUARE = (512, 512)


def head_middle(sex):
    return B.JOINTS[sex]['head'] + (0, .045 if sex == 'm' else .042, -.004)


def neckline(sex, th):
    """where the bare neck ends under what is worn: round its foot, deepest before"""
    m = sex == 'm'
    n, r, k = B.JOINTS[sex]['neck'], (.098 if m else .089), 1 if m else .88
    c, s = np.cos(th), np.sin(th)
    away = np.abs(np.arctan2(s, c))
    y = K.curve([0, .7, 1.5, 2.3, math.pi], [-.113 * k, -.072 * k, .002 * k, .005 * k, -.008 * k])(away)
    r = r + .055 * (K.curve([0, .7, 1.3, 1.8, 2.4, math.pi], [.25, .55, .66, .55, .42, .40])(away) - 1)
    return np.stack([r * 1.02 * s, n[1] + y, n[2] + .010 + r * c * (1.02 + .12 * (c > 0) * c)], -1)


def head_way(sex):
    """from the breastbone's hollow up the neck (v to .16), then out of the head's middle from under the chin to the crown"""
    n = B.JOINTS[sex]['neck']
    h0, n0, n1 = head_middle(sex), n + (0, -.045, .012), n + (0, .012, .012)

    def way(v, u):
        th = TUBES['head'].around(u)
        flat = level(th)
        d0 = unit(neckline(sex, th) - n0)
        e = np.radians(-14 - 14 * np.cos(th))[..., None]
        d1 = flat * np.cos(e) + UP * np.sin(e)
        # (behind no lower than the hair's edge: a ray straight down there comes out of the nape's foot, under those of the neck)
        lo = np.radians(-60 - 7 * np.cos(th) + 11 * np.cos(th) ** 2)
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


_kept = {}


def fine(name):
    """a face's own mesh, in the world"""
    if name not in _kept:
        f = Face(name)
        v, q = f.sculpt().mesh()
        _kept[name] = (f.world(K.smooth(v, q, 1)), q)
    return _kept[name]


def slender(sex):
    """the bare neck: broader from front to back than across (clothes lie on a rounder one: `people_body.neck`)"""
    return B.neck(sex, np.array([[0, 0, 0], [-.0040, 0, 0], [-.0075, 0, 0], [-.0075, 0, 0]]) * (1 if sex == 'm' else .85))


def _shelf(key):
    """where a skull is kept between runs (PEOPLE_KEEP), until what it is made by changes"""
    if not os.environ.get('PEOPLE_KEEP'):
        return None
    here = os.path.dirname(os.path.abspath(__file__))
    text = ''.join(inspect.getsource(o) for o in (block, Face, skull, slender)) + ''.join(open(os.path.join(here, n)).read() for n in ('people_body.py', 'people_kit.py')) + repr((SECTIONS.tolist(), sorted(of(f'{key[0]}:a').items())))
    return f"{os.environ['PEOPLE_KEEP']}/skull-{key[0]}-{int(key[1])}-{hashlib.sha256(text.encode()).hexdigest()[:12]}.npz"


def skull(sex, trunk=True):
    """the head without a face, on its neck; `trunk`: and on its shoulders"""
    key = sex, trunk
    if key not in _kept:
        keep = _shelf(key)
        if keep and os.path.exists(keep):
            _kept[key] = tuple(np.load(keep)[k] for k in 'vq')
            return _kept[key]
        f = Face(f'{sex}:a')
        j, n = f.j, B.JOINTS[sex]['neck']
        g = f.sculpt(.0019, features=False)
        w = K.Field((-.15, n[1] - .13, -.16), (.15, B.JOINTS[sex]['top'][1] + .02, .15), .0022) if trunk else K.Field((-.10, j[1] - .40, -.14), (.10, B.JOINTS[sex]['top'][1] + .02, .14), .0022)
        if trunk:
            B.torso(w, sex)
            w.add(slender(sex), .026)
        else:
            w.add(K.rod(n + (0, -.30, .004), j + (0, 0, -.012), .050 if sex == 'm' else .042))
        lo, hi = g.lo + .004, g.lo + (g.n - 2) * g.h
        w.add((lambda x, y, z: g.at((np.stack(np.broadcast_arrays(x, y, z), -1) - j) / f.S), f.world(lo), f.world(hi)), .012)
        v, q = w.mesh()
        _kept[key] = (K.smooth(v, q, 2), q)
        if keep:
            np.savez(keep, v=_kept[key][0], q=q)
    return _kept[key]


# ---- where hair grows

#: as half the opening of the face (rad) by the height over the head's middle (m of arc): 4 cm over the brows at its middle,
#: level to over the eyes; it falls to the temples and to a sideburn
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


# ---- ears

def ear(name):
    """
    the left ear, a leaf over its own plane: from its root in the head over the rolled rim, the trough, the inner ridge down
    into the bowl. A man's is 63 × 33 mm; it leans back, and its hind edge stands off the head
    """
    f = Face(name)
    j, k = f.j, (1.0 if f.sex == 'm' else .915) * (1 + .05 * f.t['age'])
    p = f.world(np.array([.0, .0400, -.0125]))
    far, _ = K.Rays(*fine(name)).first(p[None], np.array([[1.0, 0, 0]]))
    mid = p + (float(far[0]) + .0010, 0, 0)
    t = K.rot('y', -.38) @ K.rot('x', -.17)
    # (its plane's axes: out of the head, up, back; turned with its hind edge outwards)
    out, up, back = (t @ np.array(e, float) for e in ((1, 0, 0), (0, 1, 0), (0, 0, -1)))

    def way(v, u):
        a = np.asarray(u, float) * 2 * np.pi
        v, a = np.broadcast_arrays(np.asarray(v, float), a)
        c, s_ = np.cos(a), np.sin(a)
        # (its outline: broad above, narrow at the lobe, flat before; c: back, s: up)
        wide = np.where(c > 0, .0185 - .0050 * np.clip(-s_, 0, 1), .0130 - .0025 * np.clip(-s_, 0, 1))
        q = np.interp(v, [0, .22, .42, .68, 1], [.86, 1.0, .86, .52, 0])
        x, y = wide * c * q, .0315 * s_ * q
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
    c = Cover('ear', (80, 64), way).lay(lambda v, u: 0 * v * u)
    ink = Ink(c.r.shape)
    a, v = c.u[None] * 2 * np.pi, c.v[:, None]
    q = np.interp(v, [0, .22, .42, .68, 1], [.86, 1.0, .86, .52, 0])
    hind = np.clip(.5 + .5 * np.cos(a) + .35 * np.clip(np.sin(a), 0, 1), 0, 1)
    ink.ao *= 1 - .48 * np.exp(-((q - .74) / .07) ** 2) * hind * (v > .3)
    ink.ao *= 1 - .66 * np.clip(1 - q / .50, 0, 1) ** .7
    ink.ao *= 1 - .45 * step(.16, .02, v)
    # (thin and full of blood: redder than the face)
    ink.c = .20 * np.exp(-((q - .92) / .12) ** 2) + .08
    return Skin(c, ink.marks(), closed=(False, True), tight=.16, weigh=head_weights(f.sex), hollow=.6)


# ---- a face

def paint(name, P, above=True):
    """what is painted on a face at places P (rows × columns × 3, in the world): relief, shares, shade, brightness; `above`: not the neck"""
    f, shape = Face(name), P.shape[:2]
    sex, t, m = f.sex, f.t, f.sex == 'm'
    a, up_ = t['age'], t['up']
    ink = Ink(shape)
    seed = sum(map(ord, name))
    p = (P - f.j) / f.S
    x, y, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]
    face = (z > .02) & above
    F = lambda d: np.where(face, d, 9)
    spot = lambda d, w: np.exp(-(d / w) ** 2)
    round_ = lambda q: np.maximum(q, 0)
    N_ = f.nose()
    nt, nb, wg = N_['tip'], N_['base'], t['wing']
    long = lambda y: y if y > .02 else .02 + (y - .02) * t['long']
    ym = long(-.0088)
    # (single hairs: strokes that run up and down)
    hairs = .62 * noise(shape, (17, 330), 17 + seed) + .38 * noise(shape, (30, 250), 18 + seed)
    # ---- the skin itself: blood under it here more, there less; a cloud of a shade; a few moles
    mottle = blur(noise(shape, (16, 22), 12 + seed), 2, 2)
    fine_ = blur(noise(shape, (90, 130), 13 + seed), .7, .7)
    ink.bright *= 1 + .030 * mottle + .022 * fine_ * (1 + a)
    ink.h += .00005 * fine_
    red = .060 * spot(x - .042, .021) * spot(y - .020, .017) + .070 * spot(x, .0125) * spot(y - nt, .0090) + .035 * spot(x, .014) * spot(y - long(-.040), .010) + .035 * spot(x - .032, .013) * spot(y - .0660, .0050)
    # (a photograph shows more of it than one would paint: cheeks, nose, chin and lids)
    red = 1.35 * red + .045 * spot(x - EYE[0], .020) * spot(y - EYE[1] - .003, .011)
    red = red * (1 + .8 * up_ * spot(x - .044, .016) * spot(y - .026, .014)) * step(.020, .055, z) * (1 + .35 * mottle)
    rng = np.random.default_rng(seed)
    for _ in range(rng.integers(3, 7)):
        mx, my, w = rng.uniform(-.055, .055), rng.uniform(-.045, .10), rng.uniform(.0005, .0011)
        ink.bright *= 1 - rng.uniform(.25, .55) * step(w * 1.6, w * .6, np.hypot(p[..., 0] - mx, y - my)) * face
    if a > .6:
        for _ in range(12):
            mx, my, w = rng.uniform(-.07, .07), rng.uniform(-.02, .12), rng.uniform(.0015, .0045)
            ink.bright *= 1 - rng.uniform(.05, .14) * step(w * 1.7, w * .5, np.hypot(p[..., 0] - mx, y - my) * (1 + .3 * fine_)) * (z > 0)
    # ---- brows: nearly level, a little higher over the eye's outer half, broad at a third of their length and thin outside,
    # of strokes that lie outwards
    # (its tail ends no lower than it begins beside the nose: with lower ones everybody looked worried)
    # (nor much higher than that at its bow: with 4.5 mm between them everybody frowned)
    by = (.0756 if m else .0788) + (.0031 if m else .0024) * t['arch'] * step(.012, .040, x) - ((.0036 if m else .0032) * t['arch'] + .0004) * step(.041, .058, x) + .06 * t['slant'] * x
    thick = np.interp(x, [.009, .017, .030, .046, .057], [.0029, .0044, .0043, .0030, .0010]) * t['brow'] * (1 if m else 1.0)
    lie = noise(shape, (110, 90), 31 + seed) * .9 + .16 * np.sin((x * 1.15 + (y - by) * (1.6 + 40 * np.clip(x - .012, 0, .03))) * 2 * np.pi / .0021 + 7 * noise(shape, (60, 60), 32 + seed))
    brow = step(1.35, .30, np.abs(y - by) / thick + .30 * lie) * step(.0074, .0195, x + .0016 * lie) * step(.0590, .0470, x) * (z > .03)
    ink.b = np.maximum(ink.b, brow * ((.95 if m else .86) - .30 * step(.6, .95, a)))
    ink.h += .0003 * brow * (1 + lie)
    # ---- eyes: b and c together say "no skin": the ball's own light and dark stand in the brightness (half of it, 0 … 1)
    ex, ey = x - EYE[0] * t['apart'], y - EYE[1]
    up, lo = lids(t, ex)
    in_ = np.abs(ex) < .0146
    eye = within(F(np.where(in_, np.maximum(ey - up, lo - ey), 9)), .0006)
    lit = step(.0000, .0036, up - ey)
    # (its white is no whiter than the skin round it: it lies in the lids' shade, and a bright one stares like a doll's)
    white = (.58 - .08 * a) * (.36 + .64 * lit) * (1 - .30 * step(.0070, .0145, np.abs(ex)))
    dx, dy = ex + .0002 * np.sign(p[..., 0]), ey - .0004
    r_ = np.hypot(dx, dy)
    ray = np.sin(np.arctan2(dy, dx) * 23 + 4 * fine_) * .02
    # (dark brown: up to a quarter the shader takes it for the iris' brown, over a half for the white)
    iris = (.058 + .7 * ray + .075 * step(.0018, .0050, r_) * step(.003, -.004, dy)) * (.50 + .50 * lit) * (1 - .55 * step(.0050, .0061, r_))
    ink.bright = ink.bright * (1 - eye) + 2 * eye * np.where(r_ < .0024, .012, white + (iris - white) * within(r_ - .0060, .0007))
    ink.b, ink.c = np.maximum(ink.b, eye), np.maximum(ink.c, eye)
    # the inner corner (as light as the skin beside it, not a hole), the wet edge of the lower lid
    skin = 1 - eye
    corner = within(np.hypot((ex + .0140) * .9, ey - lo - .0004) - .0022, .0012) * face
    ink.eye, ink.corner = eye, corner
    ink.c = np.maximum(ink.c, .60 * spot(ex + .0142, .0017) * spot(ey - lo + .0004, .0018) * face * skin)
    ink.c = np.maximum(ink.c, .30 * line(F(lo - ey - .0007), .0004, .0008) * in_ * skin)
    # lashes: the upper lid's dark edge, thicker outwards (and with paint); a hint of the lower ones
    reach_ = within(np.abs(ex - .0008) - .0142, .0014)
    lash = line(F(ey - up - .0004), (.0008 if m else .0011 + .0004 * up_) + (.0004 if m else .0006 + .0006 * up_) * step(-.006, .010, ex), .0008) * reach_
    ink.bright *= 1 - (.90 if m else .94) * lash * (1 - eye * .6)
    ink.bright *= 1 - (.18 + .22 * up_) * line(F(lo - ey - .0016), .0003, .0009) * step(-.006, .008, ex) * reach_ * skin
    # (painted lids: a breath of brown up to the fold)
    fold = up + .0022 + .0016 * t['fold'] - .0008 * a
    ink.bright *= 1 - .20 * up_ * within(np.maximum(up - ey, ey - fold - .0012), .0020) * reach_ * skin * face
    ink.ao *= 1 - (.16 + .26 * t['fold']) * line(F(ey - fold), .0002, .0010) * within(np.abs(ex - .001) - .0140, .0035)
    # under the eye thinner skin: a shade darker, more of it with the years
    ink.bright *= 1 - (.05 + .08 * a) * spot((lo - ey - .0055) / .0050, 1) * within(np.abs(ex + .003) - .0110, .0060) * face
    # (and all round it: from some metres off an eye is a dark place, not a line)
    ink.bright *= 1 - (.07 + .05 * a) * spot(ex / .0200, 1) * spot((ey - .0030) / .0120, 1) * skin * face
    # ---- lips
    l = t['lips'] ** .5
    yl, w = y - ym, .0231 * t['mouth'] * (1 if m else .96)
    upper = (.0074 * l) * round_(1 - (x / w) ** 1.7) - .0012 * spot(x, .0032) + .0004 * spot(x - .0060, .0028)
    lower = (.0092 * l) * round_(1 - (x / (w * .93)) ** 2.3)
    edge = F(np.where(yl > 0, yl - upper, -yl - lower) + .8 * round_(x - w * .92))
    lip = step(.0012, -.0020, edge + .0005 * fine_)
    tone = (.80 - .18 * a) if m else (.70 + .26 * up_ - .16 * a)
    ink.c = np.maximum(ink.c, np.maximum(lip * tone * (1 - .30 * step(.010, .023, x)) * (1 + .10 * fine_), np.where(eye > .5, 0, red * (z > .0))))
    # (upright lines in them)
    ink.h -= .00010 * lip * np.abs(np.sin(x * 2 * np.pi / .0021 + 2 * fine_))
    ink.bright *= 1 - .45 * line(F(yl + .0004 - .0008 * spot(x, .0040)), .0002, .0009) * within(x - w * .98, .0030)
    # ---- nose: the openings are dark, the crease round the wings
    ink.bright *= 1 - .75 * within(F(np.hypot((x - .0062 * wg) * .85, (y - nb - .0010) * 1.5) - .0020), .0014) * (z > .080)
    # ---- the years: from the nose's wing to the mouth, over the forehead, beside the eyes
    if a > .25:
        q = np.clip((nt - y) / (nt - ym), 0, 1)
        ink.ao *= 1 - .16 * a * line(F(x - .0205 * wg - q * .0115), .0003, .0026) * within(np.abs(y - (nt + ym) / 2) - .0130, .005)
        for h, s_ in ((.090, .4), (.0985, 1.0), (.107, .8)):
            d = np.hypot(y - h - .03 * x - .0010 * np.sin(x * 160 + h * 900), .16 * round_(x - .026))
            ink.seam(F(d), .0002 + .0005 * a * s_, .10 * a * s_, .0004)
        for s_ in (-.35, 0, .35):
            d = np.hypot(ey - s_ * (ex - .012) + .001, .25 * round_(np.abs(ex - .0215) - .0055))
            ink.seam(F(d), .0005 * a, .10 * a, .0004)
    if m:
        # a shaved beard's shade: single dots so close that they are a tint
        beard = step(.018, -.002, y) * step(.004, .050, z) * (1 - lip) * step(-.080, -.050, y) * (1 - .6 * spot(x - .040, .012) * spot(y - .006, .012))
        ink.b = np.maximum(ink.b, np.where(eye > .5, 0, beard * .105 * t['beard'] * (1 + .6 * fine_).clip(.3, 2)))
    # ---- under the hair the skin is the hair's colour, and as dark as hair lies in its own shade; the border is of single
    # hairs, wanders a little, and before it a finger's breadth of short ones
    th, g = arc(P, sex)
    wander = .0030 * noise(shape, (5, 15), 41 + seed) + .0012 * noise(shape, (9, 47), 42 + seed)
    before = within_hair(th, g, [(h - .012, max(w_ - .13, .02)) for h, w_ in HAIRLINE[:-1]] + [(HAIRLINE[-1][0] - .012, .0)])
    deep = np.where(before > .001, before - .012 + wander, -1) / .008
    grown = step(-.30, .55, deep - .50 + .60 * hairs) * step(0, .30, deep) * (g > -.10) * (y > -.045)
    near = np.clip(np.where(before > .001, before - .004 + wander, 0) / .012, 0, 1)
    roots = near ** 2 * (.40 + .42 * hairs).clip(0, .8) * (g > -.02)
    behind = spot(np.abs(th) - 1.66, .22) * within(np.abs(g + .006) - .034, .004)
    old = step(.7, .9, a)
    # (on an old man's crown it is skin: painted grey it looked like a bathing cap)
    grown = grown * (1 - .85 * old * np.maximum(step(2.0, 1.2, np.abs(th)) * step(.035, .065, g), step(.085, .125, g)))
    roots = roots * (1 - .7 * old)
    # (as dark as it lies under what is combed over it: lighter it was a band round the forehead)
    ink.bright *= 1 - .60 * grown * (1 - behind) * (1 - old)
    ink.b = np.maximum(ink.b, np.maximum(grown * ((.97 + .03 * hairs) * (1 - old) + (.42 + .22 * hairs) * old), roots * (1 - .5 * old)) * (1 - behind) * skin)
    return ink


def head(name):
    """`…-under`: the same without ears, for whom the hair covers them"""
    name, _, under = name.partition('-')
    f = Face(name)
    sex, t, m = f.sex, f.t, f.sex == 'm'
    a, up_ = t['age'], t['up']
    c = Cover('head', SQUARE, head_way(sex), .30)
    mesh, neck = fine(name), skull(sex)
    c.meet((0, .10, neck), (.10, 1, mesh), outside=True)
    # where the neck's own mesh goes over into the head's: one line
    j = (1 - step(.0, .035, np.abs(c.v - .10)))[:, None]
    r = c.r * (1 - j) + blur(c.r, 12, 2) * j
    # (on the shoulders it goes no further out than the clothes' openings: a ray along them comes out at their end)
    foot_ = neckline(sex, TUBES['head'].around(c.u)) - (0, 0, B.JOINTS[sex]['neck'][2] + .010)
    P = c.O + c.D * r[..., None] - (0, 0, B.JOINTS[sex]['neck'][2] + .010)
    r = r * np.where(c.v[:, None] < .10, np.minimum(1, 1.02 * np.hypot(foot_[:, 0], foot_[:, 2])[None] / np.maximum(np.hypot(P[..., 0], P[..., 2]), 1e-6)), 1)
    # (its foot goes under what is worn, further than the coarser nets of that and of this are off)
    r = r - (.011 + .005 * step(.5, 1.2, np.abs(TUBES['head'].around(c.u))))[None] * step(.036, .004, c.v)[:, None]
    c.r = r
    c.P = c.O + c.D * r[..., None]
    P, N0 = c.P, c.N
    ink = paint(name, P, c.v[:, None] > .2)
    # (the plain head in the neck's mesh is somebody else's: it would stand out of a narrow cheek)
    v_, q_ = neck
    ao = L.shade(P, N0, [mesh, (v_, q_[v_[q_][:, :, 1].max(1) < f.j[1] - .075])], reach=.034, rays=48, lift=.0010)
    # (under the chin light comes up from the breast and the collar)
    chin = step(-.35, -.75, N0[..., 1]) * step(f.j[1] - .02, f.j[1] - .05, P[..., 1])
    own = .30 + .22 * chin + (.70 - .22 * chin) * np.clip(ao * 1.10, 0, 1)
    # (down on the neck the rays start in its own mesh)
    foot = step(.25, .17, c.v)[:, None]
    ink.ao = np.maximum((own * (1 - foot) + np.maximum(own, .90) * foot) * ink.ao, .72 * ink.corner)
    # (light goes into skin and comes out beside it: what lies closer together than a centimetre is lit alike by a third)
    s_ = .34 * (1 - ink.eye)[..., None]
    low = step(.20, .13, c.v)[:, None, None]
    N = unit(c.N * (1 - low) + blur(c.N, 8, 12) * low)
    c.N = unit(N * (1 - s_) + blur(N, 11, 9) * s_)
    tubes = {'head': Skin(c, ink.marks(), closed=(False, True), tight=.24, weigh=head_weights(sex), hollow=0)}
    if not under:
        tubes['ear'] = ear(name)
    return dict(slot='head', name=name + ('-under' if under else ''), tubes=tubes)


if __name__ == '__main__':
    import sys
    np.savez(sys.argv[2], **{k + n: x for k in sys.argv[3:] for n, x in zip('vq', Face(k).sculpt().mesh())})

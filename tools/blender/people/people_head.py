"""
Heads: a dozen faces, each a set of proportions round the means of Japanese adults (AIST's head and face survey: a man's head
23.2 cm high, 16.1 wide, 18.9 long, 14.7 over the cheekbones, 11.4 at the jaw's corners, the eyes 6.4 cm apart and 2.9 wide,
the nose 5.3 long and 3.7 wide, the mouth 5.0; a woman's 21.8, 15.3, 17.8, 13.9, 10.5, 6.1, 2.9, 5.0, 3.4, 4.7). Nobody's
likeness: numbers, drawn apart from each other. Sculpted from soft solids on a grid of 1.1 mm: skull, brows, sockets, balls
with their lids over them, nose with wings and openings, lips, chin, ears; laid over by the head's tube (people_fit.py).
Lengths in metres from the head's joint (its middle, 5 cm over the chin), on a man's head; a woman's is scaled.
"""
import math

import numpy as np

import people_body as B
import people_kit as K
from people_fit import unit

step = K.step

#: how a face differs from the mean: `wide` cheekbones, `jaw` its corners, `long` the lower face, `chin` its breadth, `eye`
#: opening, `slant`, `apart`, `fold` of the upper lid (0 none … 1), `nose` its length, `wing` breadth, `bridge` height, `tip`,
#: `lips` fullness, `mouth` breadth, `cheek` flesh, `brow` thickness and how it lies, `age` 0 … 1, `up` paint (0 … 1)
FACES = {
    'm:a': dict(age=.10),
    'm:b': dict(age=.12, wide=1.04, jaw=1.06, eye=.88, slant=.02, wing=1.08, bridge=-.0012, cheek=1.2, brow=1.15),
    'm:c': dict(age=.15, wide=.96, jaw=.94, long=1.05, eye=1.08, fold=.9, bridge=.0018, nose=1.05, lips=.9, cheek=.7, brow=.9),
    'm:d': dict(age=.42, wide=1.01, jaw=1.03, eye=.92, cheek=1.0, wing=1.05, brow=1.05, lips=.88),
    'm:e': dict(age=.50, wide=.98, jaw=.97, long=1.03, eye=.90, cheek=.75, bridge=.0010, nose=1.04, brow=.95, lips=.82),
    'm:old': dict(age=.95, wide=.99, jaw=.99, long=1.0, eye=.76, cheek=.45, wing=1.10, nose=1.07, brow=.85, lips=.72, slant=-.05),
    'w:a': dict(age=.05, up=.7, fold=.8, eye=1.10, lips=1.05),
    'w:b': dict(age=.10, up=.5, wide=1.05, jaw=1.05, eye=.98, cheek=1.2, bridge=-.0010, wing=1.04, lips=1.0, fold=.3),
    'w:c': dict(age=.12, up=1.0, wide=.96, jaw=.92, long=1.02, eye=1.18, fold=1.0, bridge=.0014, lips=1.12, cheek=.8, chin=.92, slant=.03),
    'w:d': dict(age=.45, up=.8, wide=1.0, jaw=1.0, eye=1.0, fold=.7, cheek=.85, lips=.92),
    'w:old': dict(age=.92, up=.4, wide=1.02, jaw=1.04, eye=.80, fold=.4, cheek=.6, wing=1.06, nose=1.05, lips=.75, slant=-.06),
}
MEAN = dict(wide=1.0, jaw=1.0, long=1.0, chin=1.0, eye=1.0, slant=0.0, apart=1.0, fold=.45, nose=1.0, wing=1.0, bridge=0.0, tip=1.0, lips=1.0, mouth=1.0, cheek=1.0, brow=1.0, age=.1, up=0.0)
#: a woman's head against a man's
SMALL = np.array([.950, .940, .942])

#: the eye: its middle, the ball
EYE = np.array([.0320, .0580, .0772])
BALL = .0121


def of(name):
    sex = name[0]
    t = dict(MEAN)
    if sex == 'w':
        t.update(jaw=.97, chin=.88, eye=1.06, brow=.72, lips=1.06, bridge=-.0006, wing=.95, cheek=1.08)
    for k, v in FACES[name].items():
        t[k] = v * t[k] if k in ('jaw', 'chin', 'brow', 'lips', 'wing', 'cheek') and sex == 'w' else v
    return t


def lids(t, ex):
    """how high the upper and the lower lid's edge stand at a width from the eye's middle (towards the ear +)"""
    a, e = t['age'], t['eye']
    w = .0147
    q = np.clip(np.abs(ex + .0008) / w, 0, 1)
    up = (.0049 * e) * (1 - q ** 2.5) - .0011 * a * step(.002, .013, ex)
    q = np.clip(np.abs(ex - .0016) / w, 0, 1)
    lo = -(.0037 * (.75 + .25 * e)) * (1 - q ** 2.2)
    tilt = (.085 + t['slant']) * ex
    return up + tilt, lo + tilt


class Face:
    def __init__(self, name):
        self.name, self.sex, self.t = name, name[0], of(name)
        self.j = B.JOINTS[self.sex]['head']
        self.S = np.array([1.0, 1, 1]) if self.sex == 'm' else SMALL

    def at(self, x, y, z):
        return np.array([x, y, z], float)

    def sculpt(self, h=.0011):
        """the field of a man's head in its own frame"""
        t, at = self.t, self.at
        m, a = self.sex == 'm', t['age']
        f = K.Field((-.092, -.165, -.112), (.092, .186, .128), h)
        egg, rod, ball = K.egg, K.rod, K.ball
        both = B.both
        w, jw = t['wide'], t['jaw']
        L = t['long']
        low = lambda y: y if y > .02 else .02 + (y - .02) * L       # the lower face, longer or shorter
        # ---- the skull: brain case, forehead, back
        f.add(egg(at(0, .0880, -.0055), np.array([.0785, .0905, .0935])))
        f.add(egg(at(0, .0980, .0230), np.array([.0660, .0600, .0650])), .030)
        f.add(egg(at(0, .0420, -.0420), np.array([.0630, .0560, .0530])), .030)
        # temples go in a little beside the brows
        both_cut(f, egg(at(.0835, .0800, .0500), np.array([.0130, .0220, .0260])), .018)
        # ---- the face's block: height, half breadth, front, back
        face = np.array([(-.0540, .0140, .0700, .0420), (-.0480, .0230 * t['chin'], .0775, .0340), (-.0380, .0335 * (.5 + .5 * jw), .0800, .0200), (-.0230, .0450 * jw, .0800, .0010), (-.0060, .0535 * jw, .0800, -.0140), (.0150, .0600 * (.4 + .6 * w), .0800, -.0240), (.0400, .0645 * w, .0805, -.0280), (.0660, .0625 * (.6 + .4 * w), .0820, -.0280), (.0820, .0600, .0830, -.0260)])
        face[:, 0] = [low(y) for y in face[:, 0]]
        f.add(K.trunk(face[:, 0], face[:, 1:], 2.30), .014)
        # the jaw: its corner under the ear, the edge that runs to the chin
        g0, g1, g2 = at(.0520 * jw, low(-.0010), -.0080), at(.0415 * jw, low(-.0270), .0260), at(.0170 * t['chin'], low(-.0440), .0640)
        both(f, rod(g0, g1, .0095, .0080), .012)
        both(f, rod(g1, g2, .0080, .0085), .012)
        # cheekbones, the cheeks' flesh (it sinks with the years)
        both(f, egg(at(.0510 * w, .0390, .0480), np.array([.0165, .0110, .0230]), K.rot('y', -.55)), .016)
        c = t['cheek']
        both(f, egg(at(.0350, .0100 - .006 * a, .0555 + .0035 * (c - 1)), np.array([.0205, .0240, .0195]) * (1 + .10 * (c - 1))), .015)
        if a > .6:
            both_cut(f, egg(at(.0530, .0120, .0560), np.array([.0110, .0190, .0130])), .012)
        # chin
        f.add(egg(at(0, low(-.0400), .0720), np.array([.0165 * t['chin'], .0120, .0135])), .010)
        f.cut(egg(at(0, low(-.0215), .0920), np.array([.0150, .0040, .0060])), .007)
        # ---- brows and sockets
        ridge = .0072 if m else .0052
        both(f, rod(at(.0120, .0725, .0800), at(.0440, .0735, .0660), ridge, ridge * .9), .012)
        f.add(ball(at(0, .0725, .0790), .0085), .012)
        both_cut(f, egg(at(.0310, .0590, .0980), np.array([.0190, .0125, .0125 + .002 * a]), K.rot('y', .30)), .009)
        # the bridge between them
        b = t['bridge']
        nose = .0300 + .0530 * (1 - t['nose']) * .8
        f.add(K.limb([at(0, .0690, .0800 + b * .5), at(0, .0580, .0835 + b), at(0, .0440, .0905 + b), at(0, nose + .004, .0975 + b * .6)], np.array([(.0085, .0060, .0060), (.0066, .0055, .0055), (.0070, .0058, .0058), (.0084, .0066, .0066)]), n=2.0), .007)
        # ---- nose: the tip, the wings, the wall between the openings
        tp = t['tip'] * (1 if m else .93)
        wg = t['wing']
        f.add(egg(at(0, nose - .0005, .0985 + b * .6), np.array([.0092 * tp, .0080 * tp, .0080 * tp])), .005)
        both(f, egg(at(.0112 * wg, nose - .0070, .0905 + b * .3), np.array([.0062, .0062, .0088]) * wg, K.rot('y', .35)), .0042)
        f.add(egg(at(0, nose - .0100, .0945 + b * .4), np.array([.0034, .0048, .0085])), .003)
        both_cut(f, rod(at(.0056 * wg, nose - .0155, .0975), at(.0060 * wg, nose - .0040, .0905), .0025, .0020), .0016)
        # (the crease round the wing)
        both_cut(f, rod(at(.0178 * wg, nose - .0030, .0868), at(.0170 * wg, nose - .0105, .0862), .0010, .0010), .0030)
        # ---- mouth: the teeth's arch under it, two lips, the line between them
        l, mw = t['lips'], .0250 * t['mouth'] * (1 if m else .97)
        y0 = low(-.0062)
        f.add(egg(at(0, y0 + .001, .0725), np.array([.0310, .0225, .0165])), .014)
        both(f, egg(at(.0060, y0 + .0036, .0885), np.array([.0135 * mw / .025, .0042 * l, .0050 * (.7 + .3 * l)]), K.rot('z', -.16)), .0042)
        both(f, egg(at(.0055, y0 - .0052, .0872), np.array([.0130 * mw / .025, .0054 * l, .0060 * (.7 + .3 * l)]), K.rot('z', .10)), .0042)
        f.cut(K.limb([at(-mw, y0 + .0012, .0800), at(-mw * .55, y0 - .0004, .0925), at(0, y0 - .0010, .0955), at(mw * .55, y0 - .0004, .0925), at(mw, y0 + .0012, .0800)], np.full((5, 3), .0009)), .0020)
        both_cut(f, ball(at(mw + .0015, y0 + .0010, .0815), .0022), .0045)
        # the groove from the nose to the lip
        f.cut(rod(at(0, nose - .0125, .0975), at(0, y0 + .0085, .0945), .0021, .0026), .0038)
        # ---- the folds of age
        if a > .3:
            k = (a - .3) / .65
            both_cut(f, K.limb([at(.0190, nose - .001, .0880), at(.0255, .0130, .0865), at(.0310, y0 + .003, .0800)], np.full((3, 3), .0006 + .0009 * k)), .0050)
            both_cut(f, K.limb([at(.0190, .0480, .0880), at(.0300, .0430, .0868), at(.0415, .0465, .0800)], np.full((3, 3), .0005 + .0007 * k)), .0045)
        # ---- eyes: the balls, and lids over them with an opening
        X, Y, Z = f.box((-.06, .035, .05), (.06, .085, .11))[1]
        s, p = f.box((-.06, .035, .05), (.06, .085, .11))
        ap = t['apart']
        x, y, z = np.abs(p[0]) - EYE[0] * ap, p[1] - EYE[1], p[2] - EYE[2]
        r = np.sqrt(x * x + y * y + z * z)
        up, lo = lids(t, x)
        # (> 0 in the opening)
        open_ = np.minimum(np.minimum(up - y, y - lo) * .92, (.0150 - np.abs(x)) * .8)
        lid = np.maximum(np.abs(r - (BALL + .0011)) - .0010, open_)
        lid = np.maximum(lid, -(z - .001))
        # the fold over the upper lid
        d = f.d[s]
        shell = K.smin(np.maximum(d, open_ * 1.0 + .0004 - 9 * (z < 0)), lid, .0042)
        fold = up + .0030 + .0014 * t['fold'] - .0010 * a
        groove = np.sqrt((y - fold) ** 2 + (r - BALL - .0032) ** 2) - .0005
        shell = K.smax(shell, np.where((np.abs(x) < .0150) & (z > 0), -groove, -1.0), .0012 + .0014 * t['fold'])
        ball_ = r - BALL
        f.d[s] = np.minimum(shell, ball_).astype(np.float32)
        # ---- neck (the trunk's own takes over below)
        n = B.JOINTS[self.sex]['neck'] - self.j
        q = n / self.S
        rn = (.0575 if m else .0492) / self.S[0]
        f.add(K.limb([q + (0, -.06, 0), q + (0, .02, .006), at(0, -.030, -.012), at(0, .030, -.024)], np.array([[1.14 * rn, rn, rn], [rn, rn, rn], [.95 * rn, .97 * rn, rn], [.95 * rn, .95 * rn, rn]])), .016)
        # the two muscles from behind the ear to the breastbone, the throat
        both(f, K.limb([at(.0560, .0080, -.030), at(.0420, -.0500, -.004), q + (.012, -.030, .056)], np.array([[.010, .010, .010], [.011, .010, .010], [.008, .007, .007]])), .012)
        if m:
            f.add(ball(q + (0, .012, .0555), .0080), .012)
        return f

    def world(self, v):
        return v * self.S + self.j


def both_cut(f, shape, k):
    f.cut(shape, k)
    f.cut(B.mirror(shape), k)


if __name__ == '__main__':
    import sys
    np.savez(sys.argv[2], **{k + n: x for k in sys.argv[3:] for n, x in zip('vq', Face(k).sculpt().mesh())})

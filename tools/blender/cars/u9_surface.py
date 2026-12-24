"""
The Yangwang U9's body as two fair sheets (meshkit.Skin). The lines were traced in up to ten of 39 photographs that were solved
together (cameras, lines and wheels at once); a sheet without needless bends was laid through them (tools' working files are not
kept; the result is `fitdata/u9/skin.npz` and `lines.json`). The published figures (length 4,966, width 2,029, height 1,295,
wheelbase 2,900 mm) hold the scale. docs/ASSETS.md lists the sources.

BASE carries all that is painted below the glass, HOUSE windscreen, roof, side windows and engine cover. What is finer than the
sheets' triangles is laid on them as folds: the steps in the bonnet (BONNET), the pocket beside it (FENDER), the panel let into
the door (DOOR).

Frame: the game's car frame, origin on the ground between the axles, +x the car's left, +z ahead.
"""
import json
import os

import numpy as np

import meshkit as mk
import surfkit as sk

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, 'fitdata', 'u9')
WHEELBASE, TRACK, R_TYRE, AXLE = 2.900, 1.720, 0.360, 1.450

_d = json.load(open(os.path.join(DATA, 'lines.json')))
LINE = {k: np.array(v, float) for k, v in _d['lines'].items()}
AT = {k: np.array(v, float) for k, v in _d['points'].items()}
BASE, HOUSE = mk.load(os.path.join(DATA, 'skin.npz'), 'body', 'house')

# the door's lower edge = the front and upper edge of the black blade behind it (side view: z, y), rear top → front
BLADE = np.array([(-0.2850, 0.6900), (-0.2777, 0.6792), (-0.1945, 0.5919), (-0.1154, 0.4972), (-0.0360, 0.4084), (0.0306, 0.3575), (0.1376, 0.3287), (0.3374, 0.2970), (0.6041, 0.2609), (0.8173, 0.2236),
                  (0.9497, 0.2144), (1.0900, 0.2080)])


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def table(pts, k=0, v=2):
    """one coordinate of a line as a function of another, straight on beyond its ends"""
    p = np.asarray(pts, float)
    p = p[np.argsort(p[:, k])]
    a, b = p[:, k], p[:, v]
    lo, hi = (b[1] - b[0]) / (a[1] - a[0]), (b[-1] - b[-2]) / (a[-1] - a[-2])
    return lambda q: np.interp(q, a, b) + np.minimum(q - a[0], 0) * lo + np.maximum(q - a[-1], 0) * hi


BSE = mk.fair(np.vstack([AT['BFI'], LINE['BSE'][1:-2], LINE['BSE2'][:1]]), 0.05)           # the bonnet's side edge, front → rear
SCO = mk.fair(LINE['SCO'], 0.06)                                                           # the crest outside the pocket
RDG = mk.fair(LINE['RDG'], 0.10)                                                           # the step along the bonnet
edge_x, crest_x = table(BSE), table(SCO)
step_x = table(np.vstack([[0.150, 0, 2.420], RDG[::4], [0.213, 0, 1.60]]))
blade_y = table(np.c_[0 * BLADE[:, 0], BLADE[:, 1], BLADE[:, 0]], 2, 1)
blade_z = table(np.c_[0 * BLADE[:7, 0], BLADE[:7, 1], BLADE[:7, 0]], 1, 2)


def steps(x, y, z):
    """the bonnet: outside a line on each side it lies a little higher, a shallow groove along the line, the middle raised again; its side edge falls away"""
    s = x - step_x(z)
    w = 1 - smooth((z - 2.24) / 0.22)
    d = w * (-0.0095 * smooth(-s / 0.045) + 0.0050 * smooth((-s - 0.045) / 0.10))
    e = np.clip(1 - (edge_x(z) - x) / 0.014, 0, 1.2)
    return d - 0.0042 * e * e * (y > 0.45)


def pocket(x, y, z):
    """the hollow in the wing beside the bonnet: a steep flank under a crest, deepest at the bonnet's edge, running out to the rear"""
    u = (2.200 - z) / 0.520
    deep = 0.046 * np.where(u < 0.35, smooth(u / 0.35), 1 - smooth((u - 0.35) / 0.55))
    a, b = edge_x(z), crest_x(z)
    t = (b - x) / np.maximum(b - a, 0.02)                                   # 0 at the crest, 1 at the bonnet
    k = np.clip(t / 0.62, 0, 1)
    k = np.sqrt(k * k + 0.0016) - 0.04                                      # the crest itself stays crisp
    return -deep * np.where(t > 0, smooth(k ** 0.75), 0.0) * (y > 0.45)


def _soft(a, b, k):
    """the smaller of two, its edge rounded"""
    return 0.5 * (a + b - np.sqrt((a - b) ** 2 + k * k))


def let_in(x, y, z):
    """the panel let into the door behind a crease that runs down from the strip: flush at the strip and at the blade, 5 cm deep at its lower front corner, a sloping ledge under it"""
    q = 0.712 + 0.458 * (0.492 - y) - z                                     # how far behind the crease
    d = _soft(_soft(floor_of(y, z), q * 1.45, 0.005), ledge_of(y, z), 0.006)
    return -np.maximum(d, 0) * (y < 0.66)


def floor_of(y, z):
    """the depth the let-in panel wants of its own accord"""
    return 0.057 * np.clip((z - 0.060) / 0.690, 0, 1.05) * np.clip((0.622 - y) / 0.272, 0, 1.4)


def ledge_of(y, z):
    return _soft((y - blade_y(z) - 0.024) * 0.60, (z - blade_z(np.clip(y, 0.33, 0.70)) - 0.030) * 0.30, 0.010)


# ---- the hollow behind the black blade: a face that leans in from its front edge and goes under the quarter's edge, a ledge under it
FIN_FRONT = np.array([(-0.4200, 0.7010), (-0.4120, 0.6900), (-0.3480, 0.5910), (-0.2890, 0.5010), (-0.2300, 0.4120), (-0.2080, 0.3720), (-0.2060, 0.3510), (-0.2200, 0.3360), (-0.2520, 0.3290)])
FIN_LOW = np.array([(-0.2520, 0.3290), (-0.4000, 0.3170), (-0.5690, 0.3075), (-0.7350, 0.2965), (-0.8300, 0.2930)])
NTR = LINE['NTR']
fin_z = table(np.c_[0 * FIN_FRONT[:7, 0], FIN_FRONT[:7, 1], FIN_FRONT[:7, 0]], 1, 2)
fin_y = table(np.c_[0 * FIN_LOW[:, 0], FIN_LOW[:, 1], FIN_LOW[:, 0]], 2, 1)
quarter_z = table(mk.fair(NTR, 0.04)[::6], 1, 2)


def face_of(y, z):
    return 0.097 * np.clip((fin_z(y) - z) / (fin_z(y) - quarter_z(y) + 0.060), 0, 1.3)


def sole_of(y, z):
    return (y - fin_y(z)) * 0.84


def hollow(x, y, z):
    return -np.maximum(_soft(face_of(y, z), sole_of(y, z), 0.008), 0)


# ---- the sill: a groove under the blade, its lower lip a thin blade that stands out more and more towards the rear
SHUT = np.array([(-0.4199, 0.7003), (-0.3804, 0.6533), (-0.2883, 0.5324), (-0.1960, 0.4179), (-0.1431, 0.3572), (-0.1033, 0.3234), (-0.0501, 0.2920), (0.0031, 0.2727), (0.0966, 0.2557), (0.2704, 0.2284), (0.5386, 0.1972), (0.8077, 0.1760), (1.0103, 0.1620), (1.1200, 0.1560)])
groove_top = table(np.array([(0, 0.2616, -0.6905), (0, 0.2765, -0.5571), (0, 0.2835, -0.3971), (0, 0.2790, -0.1970), (0, 0.2620, -0.0400), (0, 0.2380, 0.1500), (0, 0.1990, 0.5386), (0, 0.1740, 0.8077), (0, 0.1500, 1.1000)]), 2, 1)
groove_low = table(np.array([(0, 0.2180, -0.6309), (0, 0.2080, -0.4644), (0, 0.2030, 0.0695), (0, 0.1850, 0.5386), (0, 0.1640, 0.8077), (0, 0.1400, 1.1000)]), 2, 1)


def sill(x, y, z):
    w = 0.25 + 0.75 * smooth((0.62 - z) / 0.70)
    a, b = groove_top(z), groove_low(z)
    m = np.maximum(a - b, 0.004)
    t = np.clip((a - y) / m, 0, 1)
    d = -0.026 * w * smooth(t / 0.45) * (1 - smooth((t - 0.55) / 0.45))
    return d + 0.009 * w * smooth((b - y + 0.008) / 0.020)


# ---- the field between the rear lamps and the crease behind the wheel: flat to hollow over a crisp crease
_TOP = np.vstack([[0.9000, 0.7880], [0.8700, 0.7660], [0.8100, 0.7490], LINE['WDU'][:-1, :2], AT['WIU'][:2]])
_CREASE = np.vstack([[0.9200, 0.7900], [0.9200, 0.7700], [0.9170, 0.7200], mk.fair(LINE['WDC'][:-1], 0.04)[::3, :2], AT['WIU'][:2]])
_FIELD = sk.Poly(np.vstack([_CREASE, _TOP[::-1]]))


def field(x, y, z):
    d = np.zeros(len(x))
    k = np.flatnonzero((z < -1.85) & (x > 0.30) & (y > 0.56) & (y < 0.82))
    if len(k):
        P = np.stack([x[k], y[k]], 1)
        a, b = (sk.to_segments(P, q[:-1], q[1:]) for q in (_CREASE, _TOP))
        d[k] = np.where(_FIELD.sd(P[:, 0], P[:, 1]) < 0, np.maximum(_soft(_soft(0.50 * a, 0.34 * b, 0.012), 0.024 + 0 * a, 0.012), 0), 0.0)
    return -d


BONNET, FENDER, DOOR = BASE.with_folds(steps), BASE.with_folds(pocket), BASE.with_folds(let_in)
FIN, SILL, STERN = BASE.with_folds(hollow), BASE.with_folds(sill), BASE.with_folds(field)
BODY = BASE


def where(f, g, lo, hi, n=26):
    """for every place along a line the share of the way from lo to hi at which f grows over g (bisection): where two faces of a fold meet"""
    a, b = np.array(lo, float), np.array(hi, float)
    for _ in range(n):
        m = 0.5 * (a + b)
        up = f(m) > g(m)
        a, b = np.where(up, a, m), np.where(up, m, b)
    return 0.5 * (a + b)

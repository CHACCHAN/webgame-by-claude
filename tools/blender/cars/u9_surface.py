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
    crease = 0.712 + 0.458 * (0.492 - y)
    q = crease - z
    H = 0.057 * np.clip((z - 0.060) / 0.690, 0, 1.05)
    floor = H * np.clip((0.622 - y) / 0.272, 0, 1.4)
    wall = q * 1.45
    ledge = (y - blade_y(z) - 0.024) * 0.60
    side = (z - blade_z(np.clip(y, 0.33, 0.70)) - 0.030) * 0.30
    d = _soft(_soft(floor, wall, 0.005), _soft(ledge, side, 0.010), 0.006)
    return -np.maximum(d, 0) * (y < 0.66)


BONNET, FENDER, DOOR = BASE.with_folds(steps), BASE.with_folds(pocket), BASE.with_folds(let_in)
BODY = BASE

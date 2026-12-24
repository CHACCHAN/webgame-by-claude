"""
The remodelled Hayabusa's bodywork (numpy only): skins fitted to photographs (fitdata/hayabusa/skins.json; how: docs/CAR_REMODEL.md),
the stylists' folds, intakes and lamps on top of them, and the lines the panels are cut along.

Frame: metres, +z ahead, +x the bike's left, y up from the road, z = 0 midway between the tyres' contacts. Lines of the
flank are told as (z, y), the way the photographs were laid out square from the side; everything else as points in space.
"""
import math
import os

import numpy as np

import cast
import fitkit as fk
import panelkit as pk
import skinkit as K
import skins as sn
import surfkit as sk
from panelkit import CUT, Edge, raw

HERE = os.path.dirname(os.path.abspath(__file__))
FORMS = sn.load(os.path.join(HERE, 'fitdata', 'hayabusa', 'skins.json'), sk.curve)
ROLL = raw(0.0028, 0.011)          # a moulding's edge that shows: rolled over, then a flange
HEM = raw(0.0010, 0.0045, flat=True)   # a fold that ends over the next part
THIN = raw(0.0016, 0.006, flat=True)
JOINT = Edge(gap=0.0011, depth=0.004)       # a bike's shut lines are finer than a car's


def soft(v, r):
    """max(v, 0) with a round corner of ± r that ends where it ends"""
    return np.where(v <= -r, 0.0, np.where(v >= r, v, (v + r) ** 2 / (4 * r)))


def bank(v, w, r):
    """0 → 1 from an edge (v = 0, rounded by r) over the width w, levelling out"""
    q = np.minimum(soft(v, r) / w, 1.0)
    return 1 - (1 - q) ** 2


BLUNT = 0.011


class Fairing:
    """the nose and the flanks: a skin, and depths laid along its normal"""

    def __init__(self, *reliefs):
        self.f, self.reliefs = FORMS['fairing'], reliefs
        t = np.linspace(*self.f.skin.s, 200)
        c = self.f.skin.slope(t, np.zeros_like(t))[1]
        self.tip = lambda y: np.interp(y, t, c)                                  # how blunt the nose is on the middle plane

    def __call__(self, x, y, z):
        f = self.f
        # the middle plane's profile is the one of the lamp's clear cover, which stands out of the paint: the paint itself is blunt there
        x = np.sqrt(x * x + BLUNT * BLUNT)
        d = f.front(y) - z
        u = np.sqrt(np.maximum(d, 1e-9))
        w = f.skin(y, u)
        ws, wt = f.skin.slope(y, u)
        e = 1e-4
        fy = (f.front(y + e) - f.front(y - e)) / (2 * e)
        c = self.tip(y)
        ahead = d < 0
        q = np.where(ahead, c * c * d, w * np.abs(w))
        wz = -wt / (2 * u)
        wy = ws - wz * fy
        # its slope, so that the value is close to a distance in metres
        g = np.sqrt(np.where(ahead, 4 * x * x + (c * c) ** 2 * (1 + fy * fy), 4 * x * x + 4 * w * w * (wz * wz + wy * wy)))
        out = (x * x - q) / np.maximum(np.sqrt(g * g + np.abs(x * x - q) * 0.8), 1e-3)
        for r in self.reliefs:
            out = out + r(x, y, z)
        return out


# ------------------------------------------------------------------------------------------------ the flank's openings

SCOOP_EDGE = sk.Curve((0.36, 0.350), (0.405, 0.372), (0.42, 0.384), (0.445, 0.395), (0.49, 0.410), (0.54, 0.425), (0.59, 0.440), (0.64, 0.455), (0.67, 0.464), (0.72, 0.478))     # z over y
SCOOP_LOW = sk.Curve((0.0, 0.520), (0.04, 0.505), (0.10, 0.487), (0.16, 0.468), (0.22, 0.450), (0.28, 0.431), (0.34, 0.413), (0.372, 0.404), (0.42, 0.392))                      # y over z
SCOOP_TOP = sk.Curve((0.05, 0.572), (0.10, 0.604), (0.15, 0.636), (0.20, 0.663), (0.25, 0.682), (0.30, 0.693), (0.335, 0.699), (0.36, 0.701), (0.40, 0.697), (0.44, 0.685), (0.465, 0.667), (0.50, 0.640))


def scoop(x, y, z):
    """how far the flank behind the side intake lies under the flank ahead of it"""
    z0, z1 = 0.09, SCOOP_EDGE(y)
    q = np.maximum((z - z0) / (z1 - z0), 0.0)
    a = 0.043 * np.where(q < 1, q ** 1.5, 1 + 1.5 * (q - 1))
    over = SCOOP_TOP(z) + 0.013 * sk.ramp(0.335, 0.40, z)                         # it begins under the overhang, not at its edge
    return a * bank(y - SCOOP_LOW(z), 0.090, 0.0035) * bank(over - y, np.interp(z, [0.24, 0.38], [0.080, 0.050]), 0.006)


EXIT_EDGE = sk.Curve((0.17, 0.232), (0.222, 0.247), (0.26, 0.262), (0.31, 0.279), (0.36, 0.290), (0.41, 0.297), (0.45, 0.302))
EXIT_LOW = sk.Curve((0.05, 0.295), (0.08, 0.276), (0.136, 0.245), (0.18, 0.226), (0.246, 0.219), (0.30, 0.215))
EXIT_TOP = sk.Curve((0.10, 0.385), (0.19, 0.398), (0.246, 0.402), (0.2955, 0.395), (0.33, 0.385))


def exit_(z0):
    def f(x, y, z):
        a0, z1 = z0(y), EXIT_EDGE(y)
        q = np.maximum((z - a0) / (z1 - a0), 0.0)
        a = np.minimum(0.026, 0.75 * (z1 - a0)) * np.where(q < 1, q ** 1.4, 1 + 1.4 * (q - 1))
        return a * bank(y - EXIT_LOW(z), 0.055, 0.003) * bank(EXIT_TOP(z) + 0.009 * sk.ramp(0.262, 0.285, z) - y, 0.044, 0.007)
    return f


EXIT_Z = {1: sk.Curve((0.15, 0.205), (0.22, 0.2175), (0.25, 0.2255), (0.29, 0.236), (0.33, 0.2400), (0.45, 0.2400)), -1: sk.Curve((0.15, 0.09), (0.45, 0.09))}      # where it begins: left (ahead of the generator's cover), right

# ------------------------------------------------------------------------------------------------ the nose

CREASE = sk.Curve((0.80, 0.078), (0.838, 0.0845), (0.866, 0.0900), (0.895, 0.0955), (0.922, 0.1020), (0.948, 0.1095), (0.972, 0.1185), (0.995, 0.1290), (1.015, 0.1400), (1.035, 0.1520), (1.06, 0.168))     # x over y


def crease(x, y, z):
    """the sharp fold beside the lamp, from the screen's corner down to the lamp's flank, and the shoulder outside of it"""
    s = (x - CREASE(y)) * 1.2
    k = sk.ramp(0.805, 0.885, y) * sk.ramp(1.042, 0.985, y) * sk.ramp(0.50, 0.60, z)
    r = 0.0090
    return k * (0.0078 * np.exp(-(np.sqrt(s * s + r * r) - r) / 0.017) - 0.0040 * np.exp(-((s - 0.040) / 0.027) ** 2))


# the recess with the air intake and the indicator, seen from the side (z, y): its rim, the lens, the way in for the air
OVAL = np.array([(0.690, 0.866), (0.677, 0.852), (0.678, 0.826), (0.690, 0.798), (0.706, 0.772), (0.724, 0.748), (0.748, 0.728), (0.780, 0.716), (0.815, 0.710), (0.850, 0.703), (0.878, 0.700),
                 (0.889, 0.712), (0.880, 0.732), (0.862, 0.758), (0.840, 0.782), (0.812, 0.806), (0.780, 0.830), (0.750, 0.848), (0.718, 0.862)])
LENS = np.array([(0.712, 0.846), (0.704, 0.834), (0.708, 0.812), (0.720, 0.788), (0.736, 0.762), (0.756, 0.738), (0.775, 0.725), (0.788, 0.728), (0.793, 0.746), (0.789, 0.772), (0.777, 0.800), (0.758, 0.824), (0.735, 0.841)])
INTAKE = np.array([(0.774, 0.824), (0.788, 0.806), (0.800, 0.778), (0.804, 0.752), (0.803, 0.738), (0.795, 0.738), (0.787, 0.756), (0.780, 0.782), (0.770, 0.806), (0.762, 0.822), (0.766, 0.828)])


def fold_line(n=60):
    y = np.linspace(1.030, 0.86, n)
    return BODY.seen(CREASE(y), y, 'z', 1, far=1.0, near=0.55)


def dense(pts, step=0.002):
    return sk.through(np.asarray(pts, float), step=step, closed=True)


OVAL_P = sk.Poly(dense(OVAL, 0.007))


def oval_ring(d):
    """the recess' rim moved inwards by d, over (z, y)"""
    q = dense(OVAL, 0.003)
    t = np.gradient(np.concatenate([q[-1:], q, q[:1]]), axis=0)[1:-1]
    n = np.stack([-t[:, 1], t[:, 0]], 1) / np.linalg.norm(t, axis=1, keepdims=True)
    if OVAL_P.sd(*(q + n * 0.004)[:1].T, far=0.25)[0] > 0:
        n = -n
    return q + n * d


def bowl(x, y, z):
    """the recess' depth under the skin: a step round its rim, a channel from the chin back to the intake"""
    d = -OVAL_P.sd(z, y, far=0.25)                                               # inwards from the rim
    e = 0.012 * bank(d, 0.016, 0.0026) + 0.007 * bank(d - 0.010, 0.030, 0.004)
    # the channel: deeper and deeper from the chin back to the mesh, which stands across it from its floor out to the lens
    a = sk.ramp(0.905, 0.812, z) * sk.ramp(0.768, 0.806, z)
    m = np.interp(z, [0.76, 0.80, 0.84, 0.88], [0.784, 0.778, 0.752, 0.724])
    h = np.interp(z, [0.76, 0.80, 0.84, 0.88], [0.040, 0.038, 0.030, 0.018])
    e = e + 0.036 * a * np.exp(-(np.abs(y - m) / h) ** 3) * bank(d - 0.003, 0.028, 0.004)
    return np.where(d > -0.004, e, 0.0)


ENVELOPE = Fairing(crease)
BODY = sk.Body(ENVELOPE)
BOWL = sk.Body(Fairing(crease, bowl))
SCOOP = sk.Body(Fairing(crease, scoop))
EXIT = {s: sk.Body(Fairing(crease, exit_(EXIT_Z[s]))) for s in (1, -1)}


def side(pts, body=None, step=0.003, smooth=True):
    """a line of the flank, told as (z, y), on the body's left side"""
    return pk.on(body or BODY, np.asarray(pts, float), 'x', 1, step=step, smooth=smooth, far=0.6, near=-0.02)


def space(pts, body=None, step=0.003):
    return K.space_line(np.asarray(pts, float), body or BODY, step=step)


# the lines of the fairing
RIM = [(0.260, 0.942, 0.658), (0.280, 0.920, 0.655), (0.298, 0.897, 0.630), (0.313, 0.880, 0.600), (0.321, 0.862, 0.565), (0.322, 0.843, 0.528)]          # the cockpit's edge from the mirror back to the shut line
TOP = [(0.528, 0.8425), (0.50, 0.831), (0.470, 0.820), (0.433, 0.804), (0.405, 0.791), (0.378, 0.771), (0.356, 0.754), (0.334, 0.7415), (0.306, 0.732), (0.279, 0.7245), (0.246, 0.7165), (0.215, 0.7065), (0.190, 0.694), (0.142, 0.662),
       (0.092, 0.628), (0.040, 0.592), (0.015, 0.572)]                                                                                                        # and on along the flank's upper edge
REAR = [(0.015, 0.572), (0.000, 0.553), (-0.013, 0.532), (-0.028, 0.505), (-0.041, 0.479), (-0.054, 0.450), (-0.0625, 0.420), (-0.066, 0.385), (-0.066, 0.350), (-0.063, 0.318), (-0.058, 0.286), (-0.048, 0.250), (-0.034, 0.215), (-0.018, 0.182), (-0.006, 0.156)]
FOOT = [(-0.006, 0.156), (0.06, 0.148), (0.15, 0.141), (0.24, 0.136), (0.33, 0.133), (0.395, 0.137)]
ARCH = [(0.395, 0.137), (0.422, 0.150), (0.434, 0.175), (0.438, 0.215), (0.440, 0.255), (0.4455, 0.292), (0.466, 0.340), (0.5125, 0.384), (0.587, 0.438), (0.640, 0.499), (0.685, 0.560), (0.713, 0.606), (0.735, 0.632)]
SHUT = [(0.528, 0.8425), (0.531, 0.822), (0.5435, 0.788), (0.556, 0.760), (0.565, 0.733), (0.576, 0.708), (0.592, 0.690), (0.620, 0.6745), (0.660, 0.663), (0.700, 0.650), (0.735, 0.632)]
CHIN = [(0.205, 0.632, 0.738), (0.186, 0.6485, 0.765), (0.165, 0.660, 0.790), (0.137, 0.667, 0.818), (0.108, 0.672, 0.845), (0.080, 0.675, 0.868), (0.052, 0.678, 0.888), (0.026, 0.683, 0.906), (0.0, 0.686, 0.914)]
SCREEN_BASE = [(0.0, 0.985, 0.773), (0.020, 0.987, 0.770), (0.039, 0.991, 0.763), (0.061, 1.000, 0.744), (0.087, 1.011, 0.718), (0.119, 1.024, 0.694), (0.153, 1.038, 0.672), (0.183, 1.050, 0.652)]
MIRROR_FOOT = [(0.183, 1.050, 0.652), (0.205, 1.036, 0.644), (0.226, 1.012, 0.642), (0.243, 0.985, 0.648), (0.254, 0.960, 0.656), (0.260, 0.942, 0.658)]
LAMP_TOP = [(0.0, 0.929, 0.821), (0.015, 0.9325, 0.815), (0.032, 0.9355, 0.808), (0.050, 0.9373, 0.801), (0.0660, 0.9385, 0.797)]                       # under the cowl's brow, to a sharp corner
LAMP_SIDE = [(0.0660, 0.9385, 0.797), (0.0690, 0.922, 0.806), (0.0708, 0.902, 0.816), (0.0708, 0.885, 0.825), (0.0688, 0.865, 0.835), (0.0645, 0.845, 0.850), (0.0578, 0.820, 0.868), (0.0475, 0.790, 0.888),
             (0.0365, 0.765, 0.903), (0.0245, 0.744, 0.915), (0.0125, 0.732, 0.919), (0.0, 0.7285, 0.920)]
# where the two colours of a two-tone bike meet (the 1999 model's copper and silver), over (z, y)
TONE_NOSE = [(0.581, 0.8685), (0.607, 0.856), (0.635, 0.836), (0.662, 0.8165), (0.690, 0.8025), (0.704, 0.7965)]                                          # cockpit's edge → the recess
TONE_CHIN = [(0.788, 0.7170), (0.794, 0.7055), (0.802, 0.692), (0.809, 0.676), (0.815, 0.655)]                                                                             # the recess → the chin's edge
TONE_WEDGE = [(0.772, 0.640), (0.735, 0.657), (0.696, 0.666), (0.662, 0.683), (0.629, 0.711), (0.600, 0.728), (0.567, 0.7385), (0.534, 0.7445), (0.520, 0.744), (0.5115, 0.738), (0.5125, 0.728), (0.520, 0.722),
              (0.538, 0.714), (0.576, 0.678), (0.6035, 0.639), (0.631, 0.606), (0.653, 0.5785), (0.690, 0.548)]                                            # the copper blade that points back from the wheel's arch
TONE_FIELD = [(0.279, 0.7285), (0.300, 0.7195), (0.318, 0.7115), (0.335, 0.7055)]                                                                            # from the flank's upper edge to where the intake's overhang begins
TONE_CRESCENT = [(0.4270, 0.568), (0.4400, 0.5600), (0.455, 0.549), (0.472, 0.533), (0.490, 0.514), (0.508, 0.494), (0.5205, 0.473), (0.5280, 0.449), (0.5250, 0.4255), (0.5045, 0.4050), (0.466, 0.390), (0.422, 0.383), (0.367, 0.3890),
                 (0.29, 0.4140), (0.18, 0.4440), (0.07, 0.4700), (-0.018, 0.4860), (-0.06, 0.4940)]                                                            # ahead of the intake, under it and back

# ------------------------------------------------------------------------------------------------ tank, seat, tail, mudguard, screen


def lines(form):
    return sk.Body(form)


TANK_F, SEAT_F, TAIL_F, GUARD_F, SCREEN_F = (FORMS[k] for k in ('tank', 'seat', 'tail', 'guard', 'screen'))
TANK = sk.Body(TANK_F)
TANK_LOW = [(0.171, 0.838, 0.294), (0.193, 0.820, 0.262), (0.215, 0.801, 0.227), (0.233, 0.780, 0.184), (0.247, 0.758, 0.140), (0.232, 0.735, 0.092), (0.210, 0.708, 0.044), (0.200, 0.687, 0.017), (0.200, 0.665, -0.007), (0.192, 0.645, -0.044),
            (0.190, 0.625, -0.083), (0.193, 0.606, -0.130), (0.194, 0.594, -0.175), (0.193, 0.597, -0.200), (0.188, 0.615, -0.221), (0.180, 0.645, -0.236), (0.168, 0.675, -0.250), (0.150, 0.690, -0.270)]
TANK_REAR = [(0.150, 0.690, -0.270), (0.142, 0.712, -0.245), (0.139, 0.735, -0.218), (0.135, 0.764, -0.203), (0.123, 0.790, -0.205), (0.100, 0.808, -0.214), (0.060, 0.818, -0.226), (0.0, 0.822, -0.231)]
TANK_FRONT = [(0.0, 0.912, 0.302), (0.040, 0.908, 0.302), (0.080, 0.898, 0.302), (0.115, 0.885, 0.301), (0.145, 0.865, 0.299), (0.171, 0.838, 0.294)]
TANK_TONE = [(0.0, 0.962, -0.110), (0.060, 0.958, -0.104), (0.120, 0.950, -0.085), (0.167, 0.935, -0.060), (0.195, 0.910, -0.027), (0.210, 0.888, 0.011), (0.221, 0.864, 0.043), (0.222, 0.840, 0.073), (0.219, 0.817, 0.102), (0.222, 0.793, 0.134), (0.236, 0.768, 0.166)]

SEAT = sk.Body(SEAT_F)
SEAT_LOW = [(0.0, 0.806, -0.222), (0.040, 0.803, -0.221), (0.080, 0.792, -0.220), (0.112, 0.772, -0.220), (0.134, 0.748, -0.222), (0.143, 0.727, -0.230), (0.148, 0.717, -0.262), (0.158, 0.713, -0.316), (0.171, 0.711, -0.360), (0.187, 0.716, -0.403), (0.193, 0.727, -0.446),
            (0.195, 0.746, -0.492), (0.195, 0.771, -0.529), (0.187, 0.791, -0.546), (0.161, 0.814, -0.559), (0.120, 0.829, -0.561), (0.060, 0.838, -0.560), (0.0, 0.840, -0.559)]


def tail_shape(x, y, z):
    """the skin of tail and hump in one; its far end, the tail lamp, a full flat oval under a round cap"""
    w = sk.ramp(-1.004, -1.048, z)
    h = y - 0.8225
    u, v = np.abs(x / 0.1370) + 1e-6, np.abs(h / 0.0500) + 1e-6
    q = (u ** 2.25 + v ** 2.25) ** (1 / 2.25)
    oval = (q - 1) / np.hypot((u / q) ** 1.25 / 0.1370, (v / q) ** 1.25 / 0.0500) + 0.25 * soft(-1.030 - z, 0.012)
    f = np.where(w < 1, TAIL_F(x, y, np.maximum(z, -1.03)), oval) * (1 - w) + oval * w
    f = cast.smax(f, ((-1.084 + 1.7 * x * x + 5.0 * h * h) - z) * 0.85, 0.040)
    # its underside: flat towards the end, where the lamp closes it (ahead of that it is open)
    under = np.interp(z, [-1.10, -1.0, -0.94, -0.90], [0.750, 0.750, 0.70, 0.55]) - y
    return sk.smax(f, under, 0.020)


def hump_shape(x, y, z):
    """the single seat's hump: the same skin cut off by a front that leans back"""
    face = z - (-0.5555 - 0.10 * (y - 0.835) - 0.9 * np.maximum(y - 0.90, 0) ** 2 - 0.55 * x * x)
    return sk.smax(tail_shape(x, y, z), face, 0.030)


def deck_shape(x, y, z):
    """the tail under the hump and the seat: level with their joints"""
    return tail_shape(x, y, z)


TAIL, HUMP = sk.Body(tail_shape), sk.Body(hump_shape)
TAIL_LOW = [(0.200, 0.557, -0.285), (0.215, 0.561, -0.302), (0.232, 0.578, -0.367), (0.244, 0.591, -0.446), (0.230, 0.609, -0.519), (0.213, 0.631, -0.592), (0.209, 0.658, -0.659), (0.206, 0.681, -0.726), (0.195, 0.703, -0.804), (0.181, 0.723, -0.878), (0.163, 0.737, -0.946),
            (0.140, 0.755, -1.000), (0.112, 0.770, -1.050)]
TAIL_FRONT = [(0.167, 0.702, -0.372), (0.172, 0.689, -0.356), (0.179, 0.662, -0.335), (0.189, 0.632, -0.311), (0.195, 0.601, -0.290), (0.196, 0.575, -0.279), (0.200, 0.557, -0.285)]
TAIL_TOP = [(0.160, 0.816, -0.566), (0.182, 0.795, -0.552),                       # from the corner where seat, hump and tail meet
            (0.198, 0.767, -0.528), (0.201, 0.756, -0.514), (0.203, 0.737, -0.477), (0.197, 0.725, -0.444), (0.184, 0.712, -0.408), (0.167, 0.702, -0.372)]
HUMP_SIDE = [(0.160, 0.816, -0.566), (0.178, 0.816, -0.582), (0.198, 0.823, -0.610), (0.214, 0.838, -0.645), (0.222, 0.856, -0.690), (0.221, 0.870, -0.735), (0.210, 0.878, -0.775), (0.194, 0.884, -0.803), (0.172, 0.894, -0.834),
             (0.150, 0.905, -0.858), (0.115, 0.917, -0.882), (0.070, 0.926, -0.898), (0.0, 0.931, -0.905)]
HUMP_FOOT = [(0.0, 0.838, -0.5555), (0.060, 0.835, -0.557), (0.100, 0.831, -0.560), (0.135, 0.823, -0.564), (0.160, 0.816, -0.566)]


def lamp_edge(n=60):
    """where the tail lamp begins, round the tail's end from the top to its underside"""
    a = np.linspace(math.pi / 2, -math.pi / 2, n)
    z = np.interp(np.degrees(a), [-90, -60, -30, 0, 30, 60, 90], [-1.060, -1.056, -1.042, -1.032, -1.036, -1.046, -1.050])
    c = np.stack([0 * a, TAIL_F.y0 + TAIL_F.tilt * z, z], 1)
    return TAIL.shoot(c, np.stack([np.cos(a), np.sin(a), 0 * a], 1), 0.0, 0.4)


SLOT = [(0.752, -0.655), (0.744, -0.628), (0.730, -0.595), (0.716, -0.560), (0.704, -0.532), (0.694, -0.516), (0.684, -0.528), (0.676, -0.560), (0.6745, -0.600), (0.680, -0.632), (0.697, -0.656), (0.720, -0.674), (0.742, -0.679), (0.754, -0.670)]      # (y, z)

GUARD_END = math.radians(127.0)
GUARD = sk.Body(GUARD_F)
# the fold the mudguard's hood ends in, above the plates on the fork legs, from behind the leg to the corner of the front lip
# (x, y, z; three photographs, two pairs of rays agree within 3 mm), and the lip across the tyre
GUARD_FOLD = [(.1580, .4760, .692), (.1565, .4890, .705), (.1545, .4925, .720), (.1510, .4940, .740), (.1435, .4932, .760), (.1372, .4912, .777), (.1305, .4886, .795), (.1240, .4860, .813), (.1180, .4832, .831), (.1125, .4795, .8485),
              (.1077, .4750, .866), (.1033, .4705, .884), (.0982, .4656, .901), (.0921, .4598, .919), (.0853, .4542, .9365), (.0782, .4486, .954), (.0712, .4425, .971), (.0643, .4364, .988), (.0595, .4312, 1.000)]
GUARD_LIP = [(.0595, .4312, 1.0000), (.0560, .4300, 1.0100), (.0490, .4283, 1.0215), (.0400, .4265, 1.0315), (.0290, .4250, 1.0390), (.0150, .4240, 1.0440), (0.0, .4235, 1.0455)]


_FOLD = [sk.Curve(np.array(GUARD_FOLD)[:, [2, k]]) for k in (0, 1)]


def flap(x, y, z):
    """the plate under the fold, bolted to the fork leg's lower end: flat from the fold down, 3 mm behind the hood's edge"""
    w = np.clip(z, 0.692, 1.0)
    return x - (_FOLD[0](w) - 0.0030 + 0.085 * np.minimum(y - _FOLD[1](w), 0) - 0.30 * (z - w))


FLAP = sk.Body(flap)
FLAP_LOW = [(1.0120, .4312), (1.0020, .4280), (.988, .4265), (.965, .4275), (.944, .4272), (.920, .4258), (.896, .4243), (.874, .4230), (.858, .4185), (.846, .4120), (.835, .4025), (.827, .3920), (.820, .3790), (.813, .3640), (.806, .3480), (.799, .3330), (.791, .3210),
            (.779, .3135), (.765, .3105), (.752, .3135), (.742, .3230), (.732, .3460), (.723, .3720), (.715, .3980), (.708, .4240), (.700, .4500), (.692, .4740)]      # (z, y), steered
SCREEN = sk.Body(SCREEN_F)

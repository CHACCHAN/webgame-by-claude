"""
The motorway's lorry: a tractor with a high cab and its trailer of three axles, 16.50 × 2.55 × 4.00 m. The cab is the two-ton lorry's
(`truck.py`) grown to the measures of a long-distance one: every height goes where such a cab has it, by a smooth line. The hauliers are invented.
"""
import numpy as np

import fleet_kit as F
import fleet_parts as X
import panelkit as pk
import truck as T
from fleet_kit import fine

LONG, HALF = 16.50, 8.25
FRONT, REAR, WHEEL = 6.80, 3.05, 0.500
WIDE, DEEP = 1.465, 1.50                                                     # how much wider and longer than the small cab
# (height of the small cab → of this one: hem, step, over the wheel, waist, the windows' top, the crown)
LOW = np.array([0.31, 0.45, 0.72, 0.86, 1.23, 1.60, 1.99, 2.10, 2.19])
HIGH = np.array([0.36, 0.60, 1.02, 1.24, 1.93, 2.45, 2.92, 3.38, 3.72])


def _slopes():
    d = np.diff(HIGH) / np.diff(LOW)
    m = np.concatenate([[d[0]], 2 * d[:-1] * d[1:] / (d[:-1] + d[1:]), [d[-1]]])
    return m


M = _slopes()


def lift(y):
    """the new height and how steeply it grows there: a smooth line that never turns back"""
    y = np.asarray(y, float)
    i = np.clip(np.searchsorted(LOW, y) - 1, 0, len(LOW) - 2)
    h = LOW[i + 1] - LOW[i]
    t = (y - LOW[i]) / h
    inside = (t >= 0) & (t <= 1)
    a, b, p, q = HIGH[i], HIGH[i + 1], M[i] * h, M[i + 1] * h
    v = a * (1 + 2 * t) * (1 - t) ** 2 + p * t * (1 - t) ** 2 + b * t * t * (3 - 2 * t) + q * t * t * (t - 1)
    s = (6 * t * (t - 1) * a + (1 - 4 * t + 3 * t * t) * p + 6 * t * (1 - t) * b + (3 * t * t - 2 * t) * q) / h
    low, high = HIGH[0] + (y - LOW[0]) * M[0], HIGH[-1] + (y - LOW[-1]) * M[-1]
    return np.where(inside, v, np.where(t < 0, low, high)), np.where(inside, s, np.where(t < 0, M[0], M[-1]))


def sink(y):
    """… and back"""
    g = np.linspace(0.0, 2.6, 2601)
    return np.interp(y, lift(g)[0], g)


class Grown:
    """the small cab's shape asked in the big one's measures"""

    def __init__(self, s, dz):
        self.s, self.dz = s, dz
        self.arches = []

    def at_side(self, z, y):
        return grown(np.atleast_2d(self.s.at_side((np.asarray(z, float) - self.dz) / DEEP, sink(y))), self.dz)[0]

    def on_top(self, x, z):
        return grown(np.atleast_2d(self.s.on_top(x / WIDE, (z - self.dz) / DEEP)), self.dz)[0]


def grown(P, dz):
    return np.stack([P[:, 0] * WIDE, lift(P[:, 1])[0], P[:, 2] * DEEP + dz], 1)


def build():
    v = T.cab('lorry', inside=False)
    dz = FRONT - T.AXLE * DEEP
    for it in v.soup.items:
        s = lift(it['P'][:, 1])[1]
        it['P'], it['N'] = grown(it['P'], dz), pk.unit(it['N'] / np.stack([np.full(len(s), WIDE), s, np.full(len(s), DEEP)], 1))
    v.s = Grown(v.s, dz)
    v.L = {k: grown(q, dz) for k, q in v.L.items() if k in ('cowl', 'top', 'tail_top')}
    nose, back = 0.76 * DEEP + dz, -0.735 * DEEP + dz
    # ---- inside: the driver high up, a bunk behind him
    v.belt = 1.905
    X.cabin(v, floor=1.42, front=6.95, rear=6.0, wheel=(0.62, 2.02, 7.42), dash=(1.96, 7.60), wide=0.98, seat_mat='seat_grey', back=back + 0.10, bench=False)
    X.box(v, 'cabin_grey', (0, 2.45, back + 0.09), (2.05, 1.75, 0.03), 0.004)
    X.cushion(v, 'seat_blue', (0, 1.98, back + 0.45), (1.95, 0.16, 0.62))
    if fine():
        for x in (0.0, 0.45, 0.85):
            X.box(v, 'marker', (x, 3.30, 7.42 - 0.16 * x), (0.12, 0.05, 0.06), 0.012, both=x > 0)
    X.box(v, 'plate', (0, 0.62, nose - 0.002), (0.52, 0.11, 0.012), 0.003)
    # ---- the sides behind the cab's doors that lead the air round, the frame
    for y, x in ((2.32, 1.18),):
        X.box(v, 'paint', (x, y, back - 0.24), (0.05, 2.30, 0.46), 0.02, both=True)
    X.box(v, 'under', (0.42, 0.86, 3.65), (0.09, 0.26, 5.2), 0.004, both=True)
    X.box(v, 'trim', (0, 1.13, REAR), (0.92, 0.10, 0.90), 0.02)
    X.box(v, 'trim', (1.02, 0.72, 4.75), (0.42, 0.58, 1.15), 0.05, both=True)
    X.box(v, 'galva', (1.235, 0.72, 4.75), (0.02, 0.46, 0.95), 0.01, both=True)
    X.wheels(v, (FRONT, REAR), 1.045, WHEEL, 0.300, kind='steel', rim=0.57, rear=1.075)
    for i in (2, 3):
        x, y, z = v.wheel['at'][i]
        s = 1 if x > 0 else -1
        X.tyre(v, f'wheel{i}', (x - s * 0.335, y, z), WHEEL, 0.285, WHEEL * 0.57, s)
    guard(v, FRONT, 0.60, 1.225, 0.62)
    guard(v, REAR, 0.60, 1.235, 0.52)
    v.add('under', pk.tube(np.array([[-0.9, WHEEL, REAR], [0.9, WHEEL, REAR]]), 0.10, X.n_(10, 6)))
    # ---- the trailer
    z0, z1 = -HALF, 5.30
    T.cargo(v, 1.275, 1.150, 4.000, z0, z1, writing=('sped', 6.40, 1.30))
    X.box(v, 'under', (0.48, 0.98, (z0 + 4.2) / 2), (0.10, 0.34, 4.2 - z0 - 0.3), 0.004, both=True)
    for z in (3.9, 1.6, -0.4, -2.4, -7.6):
        X.box(v, 'under', (0, 1.02, z), (2.40, 0.14, 0.08), 0.004)
    X.box(v, 'galva', (0.80, 0.62, 1.75), (0.13, 0.90, 0.13), 0.01, both=True)
    X.box(v, 'galva', (0.80, 0.17, 1.75), (0.24, 0.03, 0.24), 0.005, both=True)
    # what keeps cyclists out from under it, the pallets' box
    X.box(v, 'trim', (1.13, 0.76, 0.55), (0.24, 0.62, 1.40), 0.03, both=True)
    for y in (1.00, 0.72, 0.46):
        X.box(v, 'galva', (1.235, y, -1.65), (0.028, 0.11, 2.70), 0.008, both=True)
    for z in (-0.45, -1.6, -2.85):
        X.box(v, 'galva', (1.205, 0.76, z), (0.03, 0.70, 0.05), 0.004, both=True)
    for z in (-3.75, -5.06, -6.37):
        for s in (1, -1):
            X.wheel(v, 'body', (s * 1.045, WHEEL, z), WHEEL, 0.370, 'steel', s)
        v.add('under', pk.tube(np.array([[-0.9, WHEEL, z], [0.9, WHEEL, z]]), 0.075, X.n_(8, 5)))
        guard(v, z, 0.585, 1.245, 0.72, 0.55)
    # ---- its end: the bar, the flaps, the lamps in one row, reflecting strips
    X.box(v, 'galva', (0, 0.52, z0 + 0.12), (2.36, 0.13, 0.08), 0.015)
    X.box(v, 'under', (0.62, 0.78, z0 + 0.20), (0.07, 0.44, 0.08), 0.004, both=True)
    X.box(v, 'rubber', (1.03, 0.58, -7.05), (0.44, 0.66, 0.014), 0.003, both=True)
    X.box(v, 'trim', (0.96, 0.95, z0 + 0.05), (0.56, 0.17, 0.10), 0.012, both=True)
    for x, mat, cell in ((1.15, 'red_on', 'prisms'), (0.97, 'amber', 'ribs'), (0.79, 'clear', 'ribs')):
        X.picture(v, mat, cell, (x, 0.95, z0 - 0.0015), (-1, 0, 0), (0, 1, 0), 0.165, 0.140, both=True)
    X.box(v, 'reflex', (0.90, 0.52, z0 + 0.077), (0.30, 0.06, 0.012), 0.003, both=True)
    X.box(v, 'plate', (0, 0.95, z0 + 0.02), (0.52, 0.11, 0.012), 0.003)
    for z in np.arange(z0 + 0.8, z1 - 0.4, 2.9):
        X.box(v, 'marker', (1.262, 1.11, float(z)), (0.02, 0.045, 0.11), 0.006, both=True)
    return v


def guard(v, z, r, out, inn, half=1.35):
    """a bent sheet over a wheel"""
    a = np.linspace(np.pi / 2 - half, np.pi / 2 + half, X.n_(16, 7))
    rows = np.array([[[x, WHEEL + r * np.sin(t), z + r * np.cos(t)] for t in a] for x in (out, inn)])
    q = X.facing(pk.facet(rows.reshape(-1, 3), pk.grid_tris(2, len(a)), 60), (0, 1, 0))
    v.add('trim', q, both=True)
    v.add('trim', (q[0] - q[1] * 0.012, -q[1], q[2][:, ::-1]), both=True)


PAINT = (0.62, 0.63, 0.64)

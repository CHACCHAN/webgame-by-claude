"""
Azalea (オオムラサキツツジ, Rhododendron × pulchrum) in the planting strips along Tokyo's kerbs: clipped twice a year with
hedge shears, whose cut is the shape: a level top, upright sides, an edge between them a hand's breadth round, a dense
skin of small leaves in whorls, and under it a bare, dark foot of stems. Planted 0.8–1 m apart the bushes close to one
hedge. (Photographs looked at: Wikimedia Commons "Around Yebisu Garden Place", "Suitengudori-1", "Shared-use path in
Nishiarai, Tokyo"; no pixel of them is in here.)

The town's planting turns every bush its own way and sets one into the next at 0.62 m (`city/planting.ts`), so the
hull is round in plan: a row of such drums has a straight top and a side that swells by a hand from bush to bush.

    blender --background --factory-startup --python tsutsuji.py -- --out <file.glb> [--render <dir>]
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402

import nature_kit as K  # noqa: E402
from barks import smooth  # noqa: E402
from twigs import Twig, along, curve, srgb  # noqa: E402

GREEN, LIGHT, YOUNG, BRONZE, WOOD = srgb('#365320'), srgb('#547231'), srgb('#849748'), srgb('#7d6a33'), srgb('#5a4836')


def whorl(tw, rng, p, way, size, young=0.0):
    """the end of a shoot from above: a star of five to seven small hairy leaves, smaller ones within"""
    turn = math.atan2(way[1], way[0]) + rng.n(0.3)
    n = 5 + int(rng.u(0, 2.99))
    for ring, (count, k, lift) in enumerate(((n, 1.0, 0.18), (3, 0.55, 0.55))):
        for i in range(count):
            a = turn + 2 * math.pi * (i + 0.5 * ring) / count + rng.n(0.16)
            d = np.array([math.cos(a), math.sin(a), lift + rng.n(0.12)])
            length = size * k * rng.u(0.72, 1.16)
            q = 1 + rng.n(0.14)
            f = min(1.0, young * rng.u(0.4, 1.0) + 0.3 * ring)
            c0, c1 = (GREEN + (YOUNG - GREEN) * f * 0.75) * q, (LIGHT + (YOUNG - LIGHT) * f) * q
            if rng.u() < 0.006:
                c0, c1 = BRONZE * q, BRONZE * q
            # (its face up to the light: the lift leans it back)
            tw.blade(p + np.array([0, 0, 0.004 * ring]) + d * 0.003, d, np.array([-d[0] * d[2], -d[1] * d[2], 1.0]) + 0.16 * rng.vec(), length, length * rng.u(0.4, 0.5), c0, c1,
                     shape='oval', fold=rng.u(0.05, 0.28), curl=rng.u(0.02, 0.3), segs=5, thickness=0.6)


def tuft(young):
    def twig(rng):
        """a palm's breadth of the clipped skin, 0.28 m: short shoots side by side, every one with its whorl"""
        tw = Twig()
        main = curve(rng, (0, 0, 0), (rng.n(0.05), 1, 0), 0.225, 7, bend=(rng.u(-0.2, 0.2), 0, 0), wiggle=0.4)
        tw.stem(main, 0.0024, 0.001, WOOD)
        whorl(tw, rng, main[-1], (0, 1, 0), 0.036, young)
        n = 15
        for i in range(n):
            t = 0.03 + 0.88 * (i + rng.u(0.25, 0.75)) / n
            p, d = along(main, t)
            side = np.array([d[1], -d[0], 0]) * (1 if i % 2 else -1)
            ang = math.radians(60 + rng.n(9))
            length = (0.112 - 0.055 * t) * (rng.u(0.85, 1.15) if i % 3 else rng.u(0.35, 0.5))
            way = d * math.cos(ang) + side * math.sin(ang) + np.array([0, 0, 0.12 + rng.n(0.1)])
            sh = curve(rng, p, way, length, 4, bend=d * 0.4, wiggle=0.3)
            tw.stem(sh, 0.0014, 0.0008, WOOD, sides=4)
            whorl(tw, rng, sh[-1], sh[-1] - sh[-2], 0.037 * rng.u(0.8, 1.1), young if rng.u() < 0.6 else 0.0)
            if length > 0.06:
                q, e = along(sh, 0.5)
                whorl(tw, rng, q + np.array([0, 0, -0.006]), e, 0.034)
        return tw.result(anchored=True)
    return twig


# ------------------------------------------------------------------------------------------------ the shears' cut (m)
TOP, OUT, FOOT, EDGE = 0.665, 0.62, 0.05, 0.05


class Cut:
    """one bush's outline: the shears waver by a finger's breadth"""

    def __init__(self, rng):
        self.a = [rng.u(0, 2 * math.pi) for _ in range(8)]

    def top(self, x, z):
        return TOP + 0.010 * np.sin(8 * x + self.a[0]) + 0.010 * np.sin(9 * z + self.a[1])

    def out(self, az, y):
        r = OUT * (1 + 0.025 * np.sin(2 * az + self.a[2]) + 0.02 * np.sin(5 * az + self.a[3]))
        # (cut upright, a little in at the foot, where the shade has thinned the leaves)
        return r * (0.94 + 0.06 * np.clip(y / 0.3, 0, 1) ** 0.7)

    def under(self, P):
        """how deep points lie under the top and behind the side (m)"""
        return self.top(P[:, 0], P[:, 2]) - P[:, 1], self.out(np.arctan2(P[:, 2], P[:, 0]), P[:, 1]) - np.hypot(P[:, 0], P[:, 2])

    def wave(self, P):
        """−1 … 1, soft patches a hand wide: denser here, thinner there"""
        a = self.a
        return (np.sin(13 * P[:, 0] + 7 * P[:, 1] + a[4]) + np.sin(12 * P[:, 2] - 9 * P[:, 1] + a[5]) + np.sin(17 * P[:, 1] + 6 * P[:, 0] - 8 * P[:, 2] + a[6])) / 3


def laid(rng, trunk):
    """the leaves: tufts laid in the cut, on the top, round the edge, down the side, some in the dark behind them"""
    cut = trunk.cut = Cut(rng)
    gold = math.pi * (3 - math.sqrt(5))
    sites = []

    def put(at, axis, face, size, cell, far, hold=0.5, aspect=0.8, flex=0.25):
        """`at`: where the tuft lies, `hold`: at which part of its length (1 = its tip); `far`: it stands for its neighbours from lod1 on"""
        axis = K.unit(axis)
        nrm = K.unit(face - axis * np.dot(face, axis))
        side, phase = K.unit(np.cross(nrm, axis)), rng.u()

        def one(length):
            return K.Site(at - axis * (length * hold), axis, side, nrm, length, length * aspect, cell, (0.1, 0.1 + flex), phase, trunk, 0.1 * rng.u(0.4, 1.4))
        s = one(size)
        s.far = one(size * 1.5) if far else None
        sites.append(s)

    level = lambda a: np.array([math.cos(a), 0, math.sin(a)])
    # the top: half of the tufts lie in it, the others stand and end at the cut
    n = 140
    for i in range(n):
        a, r = i * gold + rng.n(0.1), (OUT - 0.03) * math.sqrt((i + 0.5) / n)
        x, z, turn = r * math.cos(a), r * math.sin(a), rng.u(0, 2 * math.pi)
        lies = i % 2 == 0
        up = math.radians(rng.u(5, 24) if lies else rng.u(38, 66))
        axis = level(turn) * math.cos(up) + K.UP * math.sin(up)
        at = np.array([x, cut.top(x, z) - rng.u(0.0, 0.014) - (0.012 if lies else 0), z])
        put(at, axis, K.UP + 0.25 * rng.vec(), 0.2 * rng.u(0.85, 1.15), 'twig1' if rng.u() < 0.7 else 'twig0', i % 3 == 0, hold=0.6 if lies else 0.95)
    # the edge
    n = 47
    for i in range(n):
        a = 2 * math.pi * (i + rng.u(0.1, 0.9)) / n
        o, w = level(a), level(a + math.pi / 2)
        r = cut.out(a, TOP) - 0.022
        turn = rng.n(0.9)
        axis = (K.UP - 0.2 * o) * math.cos(turn) + w * math.sin(turn) + 0.2 * o
        put(o * r + K.UP * (cut.top(r * o[0], r * o[2]) - 0.03 - rng.u(0, 0.02)), axis, o + K.UP + 0.3 * rng.vec(), 0.19 * rng.u(0.85, 1.15), 'twig1' if i % 2 else 'twig0', i % 3 == 0, hold=0.72)
    # the side
    n = 268
    for i in range(n):
        a, h = i * gold + rng.n(0.06), (i * 0.754877666 + rng.u(0, 0.04)) % 1
        # (thinner towards the foot)
        y = FOOT + 0.06 + (TOP - FOOT - 0.12) * h ** 0.85
        o, w = level(a), level(a + math.pi / 2)
        turn = rng.n(0.75)
        axis = K.UP * math.cos(turn) + w * math.sin(turn) + o * rng.u(0.05, 0.5)
        put(o * (cut.out(a, y) - rng.u(0.004, 0.034)) + K.UP * y, axis, o + 0.35 * rng.vec(), 0.2 * rng.u(0.8, 1.15), 'twig0' if rng.u() < 0.8 else 'twig1', i % 3 == 0, hold=0.62)
    # behind them, in the dark
    n = 92
    for i in range(n):
        a, y = i * gold, 0.1 + 0.5 * ((i * 0.754877666) % 1)
        o, w, turn = level(a), level(a + math.pi / 2), rng.u(0, 2 * math.pi)
        put(o * (cut.out(a, y) - rng.u(0.07, 0.11)) + K.UP * y, K.UP * math.cos(turn) + w * math.sin(turn), o + 0.2 * rng.vec(), 0.23, 'twig0', False)
    # a few shoots the shears have missed or that have grown since
    for i in range(9):
        a, r = rng.u(0, 2 * math.pi), OUT * 0.92 * math.sqrt(rng.u())
        x, z = r * math.cos(a), r * math.sin(a)
        put(np.array([x, cut.top(x, z) + rng.u(0.012, 0.045), z]), K.UP + 0.35 * rng.vec(), level(rng.u(0, 6.28)) + 0.3 * K.UP, 0.13, 'twig1', i % 3 == 0, hold=1.0, aspect=0.6, flex=0.5)
    return sites


def light(trunk, P):
    """how much of the sky reaches a point of the bush, and the way out of it"""
    cut = trunk.cut
    top, side = cut.under(P)
    r = np.hypot(P[:, 0], P[:, 2])[:, None] + 1e-6
    o = P * np.array([1, 0, 1]) / r
    # (soft over the edge)
    wt, ws = np.exp(-np.clip(top, -0.02, 1) / EDGE), np.exp(-np.clip(side, -0.02, 1) / EDGE)
    t = wt / (wt + ws)
    deep = np.maximum(np.minimum(top, side), 0)
    high = np.clip(P[:, 1] / TOP, 0, 1)
    # (the side sees half the sky and less of it the lower it lies: the road and the next bush stand there)
    sky = t + (1 - t) * (0.52 + 0.34 * high ** 1.3) * (1 + 0.16 * cut.wave(P))
    ao = sky * (0.3 + 0.7 * np.exp(-deep / 0.06))
    n = K.UP * t[:, None] + o * (1 - t[:, None])
    # (a row is one body: its bushes' sides do not turn from light to dark one by one)
    n = n + 0.85 * K.UP * (1 - t[:, None])
    return np.clip(ao, 0, 1), n / np.linalg.norm(n, axis=1, keepdims=True)


def stem(p, d, length, H):
    """a stem ends a finger's length under the cut"""
    t = 0.0
    while t < length and p[1] + d[1] * t < TOP - 0.09 and math.hypot(*(p + d * (t + 0.02))[[0, 2]]) < OUT - 0.07:
        t += 0.02
    return t


RECIPE = {
    'trunk': dict(height=0.12, vary=0.1, radius=0.02, segs=2, hidden=True, lean=0.0, wiggle=0.0),
    # the stems, from the stool out to all sides; the shade has taken their leaves
    'levels': [dict(n=17, span=(0.84, 0.99), angle=lambda f, r: 66 - 54 * f + r.n(4), length=lambda f, p, r: 0.9, droop=-0.12, wiggle=0.35, segs=3, radius_per_m=0.014, rmin=0.0065, tip=0.0045,
                    flex=0.2)],
    'envelope': stem,
    'leaf': dict(laid=laid, card_segs=1),
    'light': light,
    'twig_r': 0.0062,
    'clump1': 0, 'clump2': 0, 'lod1_twigs': 0, 'lod2_every': 1, 'lod2_grow': 1.0, 'lod2_up': 0.5, 'clump_sway': 0.15,
    'volume_normal': 0.62,
}

BARK = smooth('#6a5a48', '#463a2f', '#857b69')

SPECIES = dict(id='tsutsuji', seed=101, variants=3, recipe=RECIPE, twigs={'twig0': tuft(0.05), 'twig1': tuft(0.35)}, twig_ao=0.01, alpha_gain=1.3,
               bark_height=BARK[0], bark_colour=BARK[1], veil=0.008, impostor=None)

if __name__ == '__main__':
    K.run(SPECIES)

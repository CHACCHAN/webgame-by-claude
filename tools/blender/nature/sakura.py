"""
Cherry (ソメイヨシノ, Prunus × yedoensis) in summer leaf, as along canals and side streets: a short dark trunk with its
rows of pale lenticels, parted at a little over man's height into a few crooked limbs that reach out further than the
tree is tall; a low, wide umbrella of hanging pointed leaves, a few of them already turning.

    blender --background --factory-startup --python sakura.py -- --out <file.glb> [--render <dir>]
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402

import nature_kit as K  # noqa: E402
from barks import lenticels  # noqa: E402
from twigs import Twig, bunch, curve, srgb, unit  # noqa: E402

GREEN, LIGHT, WOOD, STALK = srgb('#344b26'), srgb('#4d6735'), srgb('#54413a'), srgb('#7d4a36')
YELLOW = srgb('#8c8b38')


def leaf(tw, rng, p, d, up, size, k):
    """a pointed leaf on a reddish stalk, its tip hanging"""
    stalk = curve(rng, p, d, size * rng.u(0.2, 0.3), 2, bend=(0, -0.2, -0.2))
    tw.stem(stalk, 0.0009, 0.0008, STALK, sides=3)
    warm = rng.n(0.08)
    k = k * np.array([1 + warm, 1, 1 - warm])
    a, b = GREEN * k, LIGHT * k
    if rng.u() < 0.012:
        # (the cherry's first leaves turn in high summer: a few, and dull; brighter ones look like fruit from the street)
        a = b = YELLOW * k
    e = unit(stalk[-1] - stalk[-2])
    tw.blade(stalk[-1], e, up, size, size * rng.u(0.46, 0.54), a, b, shape='drip', fold=rng.u(0.08, 0.4), curl=rng.u(0.0, 0.4), segs=6, thickness=0.85)


def twig(shoots, width, depth, step):
    """the end of a bough, 0.9 m long: a leading shoot, side shoots of unequal length"""

    def make(rng):
        tw = Twig()

        def blade(p, d, up, k):
            leaf(tw, rng, p, d, up, 0.088 * rng.u(0.65, 1.15), k)

        bunch(tw, rng, blade, WOOD, length=0.9, shoots=shoots, width=width, depth=depth, step=step, forks=2, stem=(0.0058, 0.002))
        return tw.result(anchored=True)

    return make


def umbrella(p, d, length, H):
    """the tree's outline: a low dome, wider than it is high, never quite round; whatever grows ends there"""

    def inside(q):
        az = math.atan2(q[2], q[0])
        k = 1 + 0.07 * math.sin(2 * az + 0.8) + 0.05 * math.sin(3 * az + 2.1) + 0.04 * math.sin(5 * az)
        r, y = math.hypot(q[0], q[2]) / (3.95 * k), (q[1] - 3.35) / 3.5
        return r * r + y * y < 1 if y > 0 else r < 1

    t = 0.0
    while t < length and inside(p + d * (t + 0.1)):
        t += 0.1
    return min(length, t + 0.35 * abs(math.sin(31 * (p[0] - p[2]) + 13 * p[1])))


RECIPE = {
    # the stem ends in its fork
    'trunk': dict(height=3.3, vary=0.05, radius=0.165, segs=8, sides=12, rep=3.3, taper=0.16, tip=0.05, lean=0.07, wiggle=0.05, flare=0.18, flare_h=0.24, collar=0.3, root_h=0.6),
    'levels': [
        # a few crooked limbs, reaching out as much as up
        dict(n=7, span=(0.72, 0.985), angle=lambda f, r: 60 - 40 * f + r.n(4), length=lambda f, p, r: (4.7 - 0.7 * f) * r.u(0.94, 1.08),
             droop=0.18, upturn=0.1, wiggle=0.5, segs=8, radius=0.6, rmin=0.05, tip=0.014, flex=0.12),
        # boughs, more to the sides than upwards
        dict(n=lambda p, r: int(p.length / 0.44), span=(0.2, 0.98), angle=lambda f, r: 48 + r.n(8), length=lambda f, p, r: (2.4 - 1.2 * f) * r.u(0.8, 1.15),
             droop=0.2, upturn=0.1, wiggle=0.5, segs=5, radius=0.55, rmin=0.012, tip=0.007, flex=0.22),
        dict(n=lambda p, r: max(3, int(p.length / 0.38)), span=(0.25, 0.98), angle=lambda f, r: 46 + r.n(9), length=lambda f, p, r: (1.0 - 0.35 * f) * r.u(0.7, 1.15),
             droop=0.25, upturn=0.0, wiggle=0.4, segs=3, radius_per_m=0.008, rmin=0.004, tip=0.003, flex=0.3, min=0.25),
    ],
    'envelope': umbrella,
    'leaf': dict(level=3, tips=[2], mode='radial', per_m=3.2, size=0.84, aspect=0.86, angle=42, rise=-0.06, face_up=0.8, face_out=0.65, face_rand=0.6,
                 bend=0.22, fold=0.5, start=0.12, cells=['twig0', 'twig0', 'twig1'], tip_scale=1.0, flex=0.3, clear=2.6, lone=(0.15, 0.42), afloat=0.16),
    'clump1': 3, 'clump2': 2, 'lod1_twigs': 3, 'lod1_grow': 1.0, 'lod2_every': 1, 'lod2_grow': 1.0, 'lod1_branch_r': 0.036, 'lod2_branch_r': 0.06,
    'clump_mass': dict(fill=1.9, ragged=0.32, holes=4), 'clump_trim': 8, 'limb_bark': True,
    'canopy': dict(cell=0.24, soft=0.45, fill=0.36), 'inner_dark': 0.16, 'volume_normal': 0.7,
}

BARK = lenticels('#6b5d55', '#4a403c', '#7f746d', '#a08a6e', 420, (3, 13), (1.1, 2.3), old=0.35)

SPECIES = dict(id='sakura', seed=85, variants=3, recipe=RECIPE, twigs={'twig0': twig(12, 0.62, 0.18, 0.034), 'twig1': twig(8, 0.58, 0.16, 0.036)}, twig_ao=0.065, alpha_gain=1.25,
               bark_height=BARK[0], bark_colour=BARK[1], bark_relief=2.0, veil=0.008, impostor=(224, 208))

if __name__ == '__main__':
    K.run(SPECIES)

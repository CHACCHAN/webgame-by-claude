"""
Zelkova (ケヤキ, Zelkova serrata) beside a wide Tokyo avenue: the broom. A grey, smooth trunk that parts three to four
metres up into a handful of limbs, all of them rising steeply and fanning out evenly, each splitting again and again
into fine twigs: a vase that opens into a flat dome. Small leaves in two ranks; the sky shows through at the rim.

    blender --background --factory-startup --python keyaki.py -- --out <file.glb> [--render <dir>]
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402

import nature_kit as K  # noqa: E402
import timber  # noqa: E402
from barks import footed, lenticels  # noqa: E402
from twigs import Twig, bunch, srgb  # noqa: E402

GREEN, LIGHT, WOOD = srgb('#37522a'), srgb('#526d38'), srgb('#5b4a3c')


def twig(shoots, width, depth, step):
    """a bunch of thin zigzag shoots 0.95 m long, forked over and over: small pointed leaves"""

    def make(rng):
        tw = Twig()

        def leaf(p, d, up, k):
            length = 0.052 * rng.u(0.65, 1.2)
            warm = rng.n(0.09)
            q = k * np.array([1 + warm, 1, 1 - warm])
            tw.blade(p + d * 0.004, d, up, length, length * 0.46, GREEN * q, LIGHT * q, shape='drip', fold=rng.u(0.05, 0.4), curl=rng.u(-0.05, 0.35), segs=5,
                     thickness=0.85)

        bunch(tw, rng, leaf, WOOD, shoots=shoots, width=width, depth=depth, step=step, forks=3, stem=(0.0046, 0.0013))
        return tw.result(anchored=True)

    return make


def broom(p, d, length, H):
    """the tree's outline: straight up and outwards from the fork, a flat dome on top; whatever grows ends there"""
    k = H / 4.6

    def inside(q):
        y, r = q[1] / k, math.hypot(q[0], q[2])
        return r < (0.62 * (y - 2.6) if y < 8.6 else 3.9 * math.sqrt(max(0.0, 1 - ((y - 8.6) / 4.1) ** 2)))

    t = 0.0
    while t < length and inside(p + d * (t + 0.1)):
        t += 0.1
    # (no line drawn with a ruler: some shoots reach out a little)
    return min(length, t + 0.3 * abs(math.sin(37 * (p[0] + p[2]) + 11 * p[1])))


RECIPE = {
    # the stem ends where it has parted into its limbs
    'trunk': dict(height=4.6, vary=0.07, radius=0.2, segs=9, sides=12, rep=3.3, taper=0.2, tip=0.04, flare=0.0, way=timber.bole(0.05, 0.055, 0.07, 1.4)),
    'wood': dict(levels=(0,), roots=(4, 7), root=0.13, ground=0.0, under=0.35, flare=0.2, oval=0.07, flutes=0.055, eyes=(2, 5), eye=0.06, healed=True, merged=True, stubs=(0, 2), dead=0.15, scars=(1.7, 3.2), step=0.4, step1=1.1),
    'levels': [
        # the limbs: steep, evenly spread, the last ones nearly upright (none flatter than the outline's side: it would stay bare)
        dict(n=7, span=(0.68, 0.985), angle=lambda f, r: min(30, 33 - 21 * f + r.n(2.5)), length=lambda f, p, r: (6.4 - 0.5 * f) * r.u(0.95, 1.05),
             droop=0.02, upturn=0.1, wiggle=0.16, segs=8, radius=0.62, rmin=0.05, tip=0.016, flex=0.12),
        # they fork upwards all the way, the longer the lower
        dict(n=lambda p, r: int(p.length / 0.58), span=(0.2, 0.98), angle=lambda f, r: 28 + r.n(4), length=lambda f, p, r: (3.4 - 2.1 * f) * r.u(0.85, 1.12),
             droop=0.03, upturn=0.12, wiggle=0.22, segs=5, radius=0.6, rmin=0.012, tip=0.007, flex=0.22),
        # the fine twigs
        dict(n=lambda p, r: max(3, int(p.length / 0.5)), span=(0.32, 0.98), angle=lambda f, r: 35 + r.n(8), length=lambda f, p, r: (1.3 - 0.45 * f) * r.u(0.75, 1.15),
             droop=0.12, upturn=0.05, wiggle=0.25, segs=3, radius_per_m=0.0075, rmin=0.004, tip=0.003, flex=0.3, min=0.3),
    ],
    'envelope': broom,
    'leaf': dict(level=3, tips=[2], mode='radial', per_m=2.7, size=0.84, aspect=0.86, angle=38, rise=0.03, face_up=0.6, face_out=0.8, face_rand=0.6,
                 bend=0.18, fold=0.5, start=0.12, cells=['twig0', 'twig0', 'twig1'], tip_scale=1.0, flex=0.3, clear=3.0, lone=(0.15, 0.42), afloat=0.16),
    'clump1': 3, 'clump2': 2, 'lod1_twigs': 6, 'lod1_grow': 1.0, 'lod2_every': 1, 'lod2_grow': 1.0, 'lod1_branch_r': 0.036, 'lod2_branch_r': 0.06,
    'clump_mass': dict(fill=1.9, ragged=0.34, holes=4), 'clump_trim': 8, 'limb_bark': True,
    'canopy': dict(cell=0.26, soft=0.5, fill=0.32), 'inner_dark': 0.17, 'volume_normal': 0.7,
}

BARK = footed(lenticels('#83776a', '#574c42', '#978c7d', '#53463b', 620, (1.2, 3.8), (0.9, 1.6), old=0.22, peel='#866b57', peeled=0.045, streaks=True,
                        scales=1.0))

SPECIES = dict(id='keyaki', seed=73, variants=3, recipe=RECIPE, twigs={'twig0': twig(16, 0.64, 0.18, 0.02), 'twig1': twig(10, 0.6, 0.16, 0.022)}, twig_ao=0.06, alpha_gain=1.3,
               bark_height=BARK[0], bark_colour=BARK[1], bark_relief=1.4, veil=0.008, impostor=(176, 256))

if __name__ == '__main__':
    K.run(SPECIES)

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
from barks import lenticels  # noqa: E402
from twigs import Twig, along, curve, srgb  # noqa: E402

GREEN, LIGHT, WOOD = srgb('#3c5e24'), srgb('#648436'), srgb('#5b4a3c')


def leaves(tw, rng, pts, n, size, t0=0.08):
    """small pointed leaves in two flat ranks along a thin zigzag twig, the largest towards its end"""
    for i in range(n):
        t = 1.0 if i == n - 1 else t0 + (1 - t0) * (i + rng.u(0.35, 0.65)) / n
        p, d = along(pts, min(t, 0.999))
        side = np.array([d[1], -d[0], 0]) * (1 if i % 2 else -1)
        ang = math.radians(8 if i == n - 1 else 54 + rng.n(9))
        ld = d * math.cos(ang) + side * math.sin(ang) + np.array([0, 0, rng.n(0.14)])
        length = size * rng.u(0.78, 1.15) * (0.65 + 0.35 * math.sin(math.pi * min(1, 0.25 + t * 0.6)))
        k = 1 + rng.n(0.13)
        nrm = np.array([rng.n(0.24), rng.n(0.24), 1.0])
        tw.blade(p + ld * 0.004, ld, nrm, length, length * 0.44, GREEN * k, LIGHT * k, shape='drip', fold=rng.u(0.05, 0.3), curl=rng.u(-0.05, 0.22), segs=6,
                 thickness=0.85)


def twig(rng):
    """a spray 0.9 m long, forked over and over in one plane, its shoots of unequal length, some three hundred leaves"""
    tw = Twig()
    main = curve(rng, (0, 0, 0), (rng.n(0.05), 1, 0), 0.84, 12, bend=(rng.n(0.2), 0, 0), wiggle=0.35)
    tw.stem(main, 0.0046, 0.0013, WOOD)
    leaves(tw, rng, main, 20, 0.06, 0.2)
    n = 14
    for i in range(n):
        t = 0.05 + 0.8 * (i + rng.u(0.2, 0.8)) / n
        p, d = along(main, t)
        side = np.array([d[1], -d[0], 0]) * (1 if i % 2 else -1)
        ang = math.radians(42 + rng.n(9))
        length = 0.4 * (1 - 0.5 * t) * rng.u(0.7, 1.15)
        sh = curve(rng, p, d * math.cos(ang) + side * math.sin(ang), length, 7, bend=d * 0.4, wiggle=0.45)
        tw.stem(sh, 0.0022, 0.001, WOOD, sides=4)
        leaves(tw, rng, sh, max(4, int(length / 0.022)), 0.055)
        for j in range(1 + (length > 0.3) if length > 0.17 else 0):
            q, e = along(sh, rng.u(0.15, 0.4) + 0.3 * j)
            s2 = np.array([e[1], -e[0], 0]) * (1 if (i + j) % 2 else -1)
            sub = curve(rng, q, e * 0.74 + s2 * 0.67, length * rng.u(0.35, 0.65), 5, bend=e * 0.3, wiggle=0.35)
            tw.stem(sub, 0.0016, 0.0009, WOOD, sides=3)
            leaves(tw, rng, sub, max(3, int(length * 0.5 / 0.023)), 0.05)
    return tw.result(anchored=True)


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
    'trunk': dict(height=4.6, vary=0.07, radius=0.2, segs=9, sides=12, rep=3.3, taper=0.2, tip=0.04, lean=0.03, wiggle=0.02, flare=0.36, flare_h=0.42, collar=0.4),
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
    'leaf': dict(level=3, tips=[2], mode='radial', per_m=2.7, size=0.84, aspect=0.8, angle=38, rise=0.03, face_up=0.6, face_out=0.8, face_rand=0.6,
                 bend=0.12, start=0.12, cells=['twig0', 'twig1'], tip_scale=1.0, flex=0.3, clear=3.0, lone=(0.15, 0.42), afloat=0.16),
    'clump1': 3, 'clump2': 2, 'lod1_twigs': 6, 'lod1_grow': 1.0, 'lod2_every': 1, 'lod2_grow': 1.0, 'lod1_branch_r': 0.036, 'lod2_branch_r': 0.06,
    'clump_pick': 'full', 'clump_mirror': True, 'clump_trim': 14, 'limb_bark': True,
    'canopy': dict(cell=0.26, soft=0.5, fill=0.32), 'inner_dark': 0.3, 'volume_normal': 0.7,
}

BARK = lenticels('#8b8880', '#6d6b64', '#a8a69b', '#6a5d50', 620, (1.2, 3.4), (0.9, 1.5), peel='#9b7a5f', peeled=0.07, streaks=True)

SPECIES = dict(id='keyaki', seed=73, variants=3, recipe=RECIPE, twigs={'twig0': twig, 'twig1': twig}, twig_ao=0.018, alpha_gain=1.3,
               bark_height=BARK[0], bark_colour=BARK[1], bark_relief=1.4, veil=0.008, impostor=(176, 256))

if __name__ == '__main__':
    K.run(SPECIES)

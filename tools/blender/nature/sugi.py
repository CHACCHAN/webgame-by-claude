"""
Japanese cedar (杉, Cryptomeria japonica): the tree of the planted mountain forests. A dead-straight trunk with
fibrous red-brown bark, a narrow cone of boughs that sag and turn up at their tips, foliage in dense spiky cords.

    blender --background --factory-startup --python sugi.py -- --out <file.glb> [--render <dir>]
(through `node tools/blender-models.cjs nature sugi`, which adds the textures to the GLB.)
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402

import nature_kit as K  # noqa: E402
from barks import strips  # noqa: E402
from twigs import Twig, along, curve, srgb  # noqa: E402

GREEN, TIP, OLD, WOOD = srgb('#27421d'), srgb('#4f7030'), srgb('#5a4a26'), srgb('#4a3423')


def twig(rng):
    """a spray 0.55 m long: the leader and side shoots, all clothed in short awl needles that point forwards"""
    tw = Twig()
    main = curve(rng, (0, 0, 0), (rng.n(0.05), 1, 0), 0.55, 8, bend=(rng.n(0.15), 0, 0), wiggle=0.15)
    tw.stem(main, 0.0045, 0.0015, WOOD)
    axes = [(main, 1.0)]
    n = 15
    for i in range(n):
        t = 0.08 + 0.84 * (i + rng.u(0.2, 0.8)) / n
        p, d = along(main, t)
        sgn = 1 if i % 2 else -1
        side = np.array([d[1], -d[0], 0]) * sgn
        length = (0.2 * (1 - t) + 0.06) * rng.u(0.8, 1.2)
        ang = math.radians(48 + rng.n(8))
        sh = curve(rng, p, d * math.cos(ang) + side * math.sin(ang) + np.array([0, 0, rng.n(0.25)]), length, 5, bend=d * 0.5, wiggle=0.12)
        tw.stem(sh, 0.002, 0.001, WOOD)
        axes.append((sh, 0.9))
        # the longer shoots fork once more
        for j in range(int(length / 0.045)):
            q, e = along(sh, 0.25 + 0.6 * (j + rng.u()) / max(1, int(length / 0.045)))
            s2 = np.array([e[1], -e[0], 0]) * (1 if j % 2 else -1)
            axes.append((curve(rng, q, e * 0.75 + s2 * 0.6 + np.array([0, 0, rng.n(0.3)]), rng.u(0.035, 0.07), 3, bend=e * 0.4), 0.8))
    for pts, k in axes:
        # the oldest needles, near the base of the spray, go brown
        old = rng.u() < 0.08
        tw.needles(rng, pts, 0.014 * k, 0.0044, OLD if old else GREEN, OLD * 1.3 if old else TIP, spacing=0.0036, lean=38, thickness=0.75)
    return tw.result()


def crown(f):
    """bough length by its place up the crown (0 = lowest bough … 1 = the tip)"""
    low = 0.72 + 0.28 * min(1.0, f / 0.14)
    # The leader is narrow, with the new shoots reaching up around it.
    return (3.2 * (1 - f) ** 0.72 + 0.3) * low * (1 - 0.23 * f ** 3)


RECIPE = {
    'trunk': dict(height=17.0, vary=0.1, radius=0.27, segs=20, sides=12, rep=2.0, taper=1.08, lean=0.035, wiggle=0.012, flare=0.42, collar=0.24),
    'levels': [
        # the boughs: out and a little down, sagging under their own weight, the tips turned up; steeper near the top
        dict(n=138, span=(0.28, 0.99), bias=0.86, angle=lambda f, r: 101 - 60 * f ** 1.34 + r.n(8), length=lambda f, p, r: crown(f) * r.u(0.77, 1.11),
             droop=0.64, droop_by=lambda f: 1 - 0.8 * f, upturn=0.64, wiggle=0.23, segs=6, radius_per_m=0.0125, tip=0.004, flex=0.5),
        # the laterals: left and right in the bough's plane, shorter towards its tip
        dict(n=lambda p, r: max(2, int(p.length / 0.29)), span=(0.05, 0.95), planar=True, angle=lambda f, r: 47 + r.n(10),
             length=lambda f, p, r: p.length * 0.44 * (1 - 0.72 * f) * r.u(0.7, 1.12), droop=0.12, wiggle=0.1, segs=3, radius_per_m=0.008,
             rmin=0.003, tip=0.002, flex=0.3, lift=0.29, twist=0.16, min=0.12),
    ],
    'leaf': dict(level=2, tips=[1], mode='fan', per_m=3.7, size=1.0, aspect=0.67, angle=42, roll=34, bend=0.3, start=0.04,
                 cells=['twig0', 'twig1'], tip_scale=1.04, flex=0.25,
                 more_by=lambda h: 1 + 1.1 * min(1.0, max(0.0, (h - 0.55) / 0.3)),
                 size_by=lambda h: 1 - 0.45 * max(0.0, (h - 0.72) / 0.28) ** 1.3),
    'clump1': 1, 'clump2': 1, 'clump_end': 0.46, 'lod1_twigs': 10, 'lod2_every': 2, 'lod2_grow': 1.35,
    'inner_dark': 0.34, 'volume_normal': 0.72,
}

BARK = strips('#2a1f18', '#5b4535', '#6f665c')

SPECIES = dict(id='sugi', seed=11, variants=3, recipe=RECIPE, twigs={'twig0': twig, 'twig1': twig}, twig_ao=0.02, alpha_gain=2.1,
               bark_height=BARK[0], bark_colour=BARK[1], bark_relief=2.2, impostor=(128, 384))

if __name__ == '__main__':
    K.run(SPECIES)

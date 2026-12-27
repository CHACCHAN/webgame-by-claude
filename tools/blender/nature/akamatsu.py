"""
Japanese red pine (赤松, Pinus densiflora): on the ridges and the dry, rocky slopes. A bare, leaning trunk that is
seldom straight, orange-red bark in plates, the crown high up and flat-topped, the long needles in tufts at the ends
of upturned shoots.

    blender --background --factory-startup --python akamatsu.py -- --out <file.glb> [--render <dir>]
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402

import nature_kit as K  # noqa: E402
from barks import plates  # noqa: E402
from twigs import Twig, along, curve, srgb  # noqa: E402

GREEN, TIP, OLD, WOOD = srgb('#2c4a20'), srgb('#5d7f3a'), srgb('#7a6032'), srgb('#6b4630')


def twig(rng):
    """
    a shoot 0.6 m long whose side shoots stand well off it, bare inside, every one of them ending in a star of long needles
    as wide as a hand: some touch, some leave air between them. (Needles all along the shoots, pressed to them, made tufts
    like the leaves of a magnolia from twenty metres; shoots packed close, one solid leaf of the whole twig.)
    """
    tw = Twig()
    main = curve(rng, (0, 0, 0), (rng.n(0.06), 1, 0), 0.54, 12, bend=(rng.n(0.1), 0, 0), wiggle=0.12)
    tw.stem(main, 0.007, 0.0028, WOOD)
    ends = [main]
    for t0, count, reach, wide in ((0.2, 3, 0.29, 70), (0.46, 4, 0.25, 60), (0.72, 3, 0.18, 52)):
        for i in range(count):
            p, d = along(main, t0 + rng.n(0.05))
            sgn = 1 if i % 2 else -1
            side = np.array([d[1], -d[0], 0]) * sgn
            ang = math.radians(wide + rng.n(10) - (26 if i > 1 else 0))
            sh = curve(rng, p, d * math.cos(ang) + side * math.sin(ang) + np.array([0, 0, rng.n(0.4)]), reach * rng.u(0.72, 1.15), 10, bend=d * 0.45, wiggle=0.2)
            tw.stem(sh, 0.004, 0.0022, WOOD)
            ends.append(sh)
            if i < 2:
                q, e = along(sh, 0.42 + rng.n(0.06))
                s2 = np.array([e[1], -e[0], 0]) * (sgn if rng.u() < 0.6 else -sgn)
                fork = curve(rng, q, e * 0.7 + s2 * rng.u(0.6, 1.0) + np.array([0, 0, rng.n(0.4)]), reach * rng.u(0.42, 0.62), 10, bend=e * 0.3, wiggle=0.15)
                tw.stem(fork, 0.0028, 0.0018, WOOD)
                ends.append(fork)
    for pts in ends:
        n = len(pts)
        tw.needles(rng, pts[n - 5:], 0.085, 0.0023, GREEN, TIP, spacing=0.0017, lean=66, thickness=0.7, vary=0.22)
        tw.needles(rng, pts[n - 2:], 0.1, 0.0023, GREEN * 1.1, TIP, spacing=0.0009, lean=30, thickness=0.7, vary=0.22)
        # (last year's needles, further in and few)
        tw.needles(rng, pts[n - 7:n - 4], 0.075, 0.0022, OLD, OLD * 1.2, spacing=0.008, lean=72, thickness=0.6, vary=0.2)
    return tw.result(anchored=True)


RECIPE = {
    'trunk': dict(height=14.5, vary=0.14, radius=0.23, segs=18, sides=11, rep=2.0, taper=0.66, lean=0.09, wiggle=0.058, straighten=0.05,
                  flare=0.35, collar=0.37, tip=0.03),
    'levels': [
        # the limbs: only the upper half of the trunk carries any; long ones low, a flat top
        dict(n=22, span=(0.5, 0.99), bias=0.85, angle=lambda f, r: 84 - 34 * f + r.n(8), length=lambda f, p, r: (4.4 - 2.3 * f) * r.u(0.75, 1.15),
             droop=0.12, upturn=0.5, wiggle=0.55, segs=6, radius_per_m=0.017, tip=0.009, flex=0.4),
        # the shoots: turned up towards the light
        dict(n=lambda p, r: max(3, int(p.length / 0.24)), span=(0.25, 0.97), angle=lambda f, r: 55 + r.n(12),
             length=lambda f, p, r: min(1.3, p.length * 0.42) * (1 - 0.35 * f) * r.u(0.7, 1.15), droop=-0.45, wiggle=0.3, segs=3,
             radius_per_m=0.012, rmin=0.005, tip=0.004, flex=0.35, min=0.25),
    ],
    'leaf': dict(level=2, tips=[1], mode='radial', per_m=4.6, size=0.84, aspect=0.86, angle=44, rise=0.35, face_up=1.0, face_out=0.4,
                 face_rand=0.6, bend=0.05, start=0.35, cells=['twig0', 'twig1'], tip_scale=1.2, flex=0.25),
    'clump1': 1, 'clump2': 1, 'lod1_twigs': 6, 'lod2_every': 1, 'lod2_grow': 1.18, 'lod1_branch_r': 0.03,
    'inner_dark': 0.4, 'volume_normal': 0.65,
}

BARK = plates('#2a1a14', '#7a4a31', '#96603d', '#6e6257')

SPECIES = dict(id='akamatsu', seed=47, variants=3, recipe=RECIPE, twigs={'twig0': twig, 'twig1': twig}, twig_ao=0.02, alpha_gain=1.5,
               bark_height=BARK[0], bark_colour=BARK[1], bark_relief=2.4, impostor=(160, 288))

if __name__ == '__main__':
    K.run(SPECIES)

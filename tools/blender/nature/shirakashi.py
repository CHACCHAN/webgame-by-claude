"""
White oak (シラカシ, Quercus myrsinifolia), the evergreen of hedges and side streets, clipped to a column: a slim, straight,
nearly smooth grey trunk and a dense narrow crown of dark, long, pointed leaves on short twigs, the young ones lighter.

    blender --background --factory-startup --python shirakashi.py -- --out <file.glb> [--render <dir>]
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402

import nature_kit as K  # noqa: E402
from barks import lined  # noqa: E402
from twigs import Twig, along, curve, srgb, unit  # noqa: E402

GREEN, LIGHT, YOUNG, WOOD, STALK = srgb('#29451f'), srgb('#46672e'), srgb('#7f9a45'), srgb('#4c463a'), srgb('#6f7a40')


def leaf(tw, rng, p, d, size, young=0.0):
    """a long narrow leaf, stiff, a little folded along its rib"""
    stalk = curve(rng, p, d, size * rng.u(0.12, 0.2), 2)
    tw.stem(stalk, 0.0009, 0.0008, STALK, sides=3)
    k = 1 + rng.n(0.13)
    f = young * rng.u(0.2, 1.0) + (0.3 if rng.u() < 0.1 else 0.0)
    a, b = GREEN * k + (YOUNG - GREEN) * f * 0.7, LIGHT * k + (YOUNG - LIGHT) * f
    tw.blade(stalk[-1], unit(stalk[-1] - stalk[-2]), np.array([rng.n(0.36), rng.n(0.36), 1.0]), size, size * rng.u(0.26, 0.32), a, b, shape='lance',
             fold=rng.u(0.1, 0.4), curl=rng.u(0.0, 0.25), segs=6, thickness=0.5)


def whorl(tw, rng, pts, n, size):
    """leaves along a shoot, crowded at its end, pointing forward and outward"""
    for i in range(n):
        t = 0.12 + 0.88 * ((i + rng.u(0.2, 0.8)) / n) ** 0.8
        p, d = along(pts, min(t, 0.999))
        side = np.array([d[1], -d[0], 0]) * (1 if i % 2 else -1)
        ang = math.radians(62 - 40 * t ** 2 + rng.n(11))
        leaf(tw, rng, p + np.array([0, 0, 0.004 * (i % 4)]), d * math.cos(ang) + side * math.sin(ang) + np.array([0, 0, rng.n(0.2)]), size * rng.u(0.76, 1.1), young=0.7 * t ** 4)
    leaf(tw, rng, pts[-1], unit(pts[-1] - pts[-2]), size * 0.9, 0.8)


def twig(rng):
    """a leafy spray 0.6 m long with side shoots, as the shears leave it: many short ones"""
    tw = Twig()
    main = curve(rng, (0, 0, 0), (rng.n(0.05), 1, 0), 0.5, 8, bend=(rng.u(-0.15, 0.15), 0, 0), wiggle=0.25)
    tw.stem(main, 0.0042, 0.0016, WOOD)
    whorl(tw, rng, main, 20, 0.1)
    n = 11
    for i in range(n):
        t = 0.03 + 0.8 * (i + rng.u(0.2, 0.8)) / n
        p, d = along(main, t)
        side = np.array([d[1], -d[0], 0]) * (1 if i % 2 else -1)
        ang = math.radians(42 + rng.n(7))
        length = 0.23 * (1 - 0.45 * t) * rng.u(0.75, 1.15)
        sh = curve(rng, p, d * math.cos(ang) + side * math.sin(ang), length, 5, bend=d * 0.4, wiggle=0.3)
        tw.stem(sh, 0.002, 0.0011, WOOD, sides=4)
        whorl(tw, rng, sh, max(6, int(length / 0.017)), 0.092)
    return tw.result(anchored=True)


def column(p, d, length, H):
    """the clipped outline: a column, a little fuller below the middle, rounded at the top"""
    y = p[1] / H
    half = 0.98 * min(1.0, 0.62 + (y - 0.3) * 2.6) if y < 0.45 else 0.98 - 0.3 * ((y - 0.45) / 0.55) ** 1.6 if y < 0.92 else 0.6
    r = math.hypot(p[0] + d[0] * length, p[2] + d[2] * length)
    # (the shears cut what sticks out, not quite evenly)
    k = half * (1 + 0.1 * math.sin(3 * math.atan2(p[2], p[0]) + 5 * y) + 0.06 * math.sin(23 * p[1]))
    return length if r <= k else max(0.22, length * k / r)


RECIPE = {
    'trunk': dict(height=7.0, vary=0.06, radius=0.078, segs=12, sides=9, rep=3.3, taper=0.75, tip=0.01, lean=0.02, wiggle=0.025, flare=0.4, flare_h=0.25, collar=0.3, root_h=0.6),
    'levels': [
        # many short, thin boughs, steep: the tree has been cut back to them every year
        dict(n=72, span=(0.33, 0.985), angle=lambda f, r: 54 - 24 * f + r.n(6), length=lambda f, p, r: (1.3 - 0.45 * f) * r.u(0.85, 1.12),
             droop=-0.35, upturn=0.15, wiggle=0.3, segs=4, radius=0.36, rmin=0.011, tip=0.005, flex=0.2),
        dict(n=lambda p, r: max(3, int(p.length / 0.21)), span=(0.26, 0.97), angle=lambda f, r: 48 + r.n(8), length=lambda f, p, r: (0.5 - 0.2 * f) * r.u(0.75, 1.15),
             droop=-0.15, upturn=0.0, wiggle=0.25, segs=2, radius_per_m=0.009, rmin=0.004, tip=0.003, flex=0.25, min=0.15),
    ],
    'envelope': column,
    'leaf': dict(level=2, tips=[1], mode='radial', per_m=6.4, size=0.56, aspect=0.74, angle=42, rise=0.12, face_up=0.45, face_out=0.95, face_rand=0.5,
                 bend=0.12, start=0.25, cells=['twig0', 'twig1'], tip_scale=1.0, flex=0.25, clear=2.3, lone=(0.15, 0.24)),
    'clump1': 1, 'clump2': 1, 'lod1_twigs': 2, 'lod1_grow': 0.95, 'lod2_every': 1, 'lod2_grow': 1.0, 'lod1_branch_r': 0.035,
    'clump_mass': dict(fill=2.3, ragged=0.3, holes=3), 'clump_trim': 8, 'limb_bark': True,
    'canopy': dict(cell=0.18, soft=0.3, fill=0.5), 'inner_dark': 0.2, 'volume_normal': 0.72,
}

BARK = lined('#6a6a62', '#4b4c45', '#8f9183')

SPECIES = dict(id='shirakashi', seed=101, variants=3, recipe=RECIPE, twigs={'twig0': twig, 'twig1': twig}, twig_ao=0.018, alpha_gain=1.25,
               bark_height=BARK[0], bark_colour=BARK[1], bark_relief=1.6, veil=0.008, impostor=(104, 304))

if __name__ == '__main__':
    K.run(SPECIES)

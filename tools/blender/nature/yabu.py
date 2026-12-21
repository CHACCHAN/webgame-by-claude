"""
A thicket shrub (藪: an evergreen like hisakaki or aoki; on the autobahn it passes for the hedge bushes of the
embankments): many stems from one stool, glossy dark leaves all the way down.

    blender --background --factory-startup --python yabu.py -- --out <file.glb> [--render <dir>]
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

GREEN, LIGHT, WOOD = srgb('#234a1b'), srgb('#467329'), srgb('#4a3d2c')


def twig(rng):
    """Short side shoots break up the outline of a single long comb of overlapping blades."""
    tw = Twig()
    main = curve(rng, (0, 0, 0), (rng.n(0.06), 1, 0), 0.43, 10, bend=(rng.n(0.26), 0, 0), wiggle=0.20)
    tw.stem(main, 0.004, 0.0016, WOOD)
    shoots = [(main, 13)]
    for t, side in [(0.18, 1), (0.34, -1), (0.58, 1)]:
        p, d = along(main, t + rng.n(0.03))
        s = np.array([d[1], -d[0], 0]) * side
        shoot = curve(rng, p, d * 0.8 + s * rng.u(0.45, 0.9), rng.u(0.095, 0.16), 4, bend=d * 0.34)
        tw.stem(shoot, 0.0026, 0.001, WOOD)
        shoots.append((shoot, 5))
    for shoot, count in shoots:
        for i in range(count):
            t = 0.999 if i == count - 1 else 0.1 + 0.9 * (i + rng.u(0.2, 0.8)) / count
            p, d = along(shoot, t)
            side = np.array([d[1], -d[0], 0]) * (1 if i % 2 else -1)
            ang = math.radians(rng.n(8) + (0 if i == count - 1 else 73 - 38 * t))
            ld = d * math.cos(ang) + side * math.sin(ang) + np.array([0, 0, rng.n(0.24)])
            length = rng.u(0.07, 0.108) * (1 - 0.28 * t ** 3)
            k = rng.u(0.72, 1.16)
            young = t > 0.80
            tw.blade(p, ld, (rng.n(0.36), rng.n(0.20), 1), length, length * rng.u(0.38, 0.56),
                     (LIGHT * 0.72 if young else GREEN) * k, LIGHT * k * (1.12 if young else 0.94),
                     shape='ovate', fold=rng.u(0.15, 0.32), curl=rng.u(0.06, 0.36), segs=8, thickness=0.87 if young else 0.66)
    return tw.result()


RECIPE = {
    'trunk': dict(height=0.2, vary=0.0, radius=0.03, segs=2, hidden=True, lean=0.0, wiggle=0.0),
    'levels': [
        # the stems
        dict(n=14, span=(0.8, 0.98), angle=lambda f, r: r.u(6, 58), length=lambda f, p, r: r.u(0.8, 1.6), droop=-0.25, wiggle=0.5, segs=4,
             radius_per_m=0.012, rmin=0.008, tip=0.004, flex=0.5),
        dict(n=lambda p, r: max(3, int(p.length / 0.15)), span=(0.12, 0.97), angle=lambda f, r: 52 + r.n(12),
             length=lambda f, p, r: r.u(0.28, 0.6) * (1 - 0.3 * f), droop=0.1, wiggle=0.3, segs=2, radius_per_m=0.01, rmin=0.003, tip=0.002,
             flex=0.4, min=0.15),
    ],
    'leaf': dict(level=2, tips=[1], mode='radial', per_m=5.4, size=0.5, aspect=0.8, angle=45, face_up=1.0, face_out=0.7, face_rand=0.5, bend=0.20,
                 start=0.1, cells=['twig0', 'twig1'], tip_scale=1.1, flex=0.3),
    'clump1': 0, 'clump2': 0, 'lod1_twigs': 3, 'lod2_every': 1, 'lod2_grow': 1.05, 'clump_sway': 0.3,
    'inner_dark': 0.3, 'volume_normal': 0.75, 'ground_ao': 0.3,
}

BARK = smooth('#6b5f4c', '#463d30', '#8b8872')

SPECIES = dict(id='yabu', seed=89, variants=3, recipe=RECIPE, twigs={'twig0': twig, 'twig1': twig}, twig_ao=0.015, alpha_gain=1.3,
               bark_height=BARK[0], bark_colour=BARK[1], impostor=None)

if __name__ == '__main__':
    K.run(SPECIES)

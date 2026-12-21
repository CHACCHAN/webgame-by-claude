"""
Fern (シダ): the floor of the cedar forest and the damp banks of the cuttings. A rosette of arching fronds, each a
card of one frond modelled pinna by pinna.

    blender --background --factory-startup --python shida.py -- --out <file.glb> [--render <dir>]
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

GREEN, TIP, STALK = srgb('#2c5520'), srgb('#52802f'), srgb('#4c4a22')


def frond(rng):
    """the stalk with its pinnae left and right, longest a third of the way up, each pinna toothed into lobes"""
    tw = Twig()
    main = curve(rng, (0, 0, 0), (rng.n(0.04), 1, 0), 0.72, 12, bend=(rng.n(0.12), 0, 0), wiggle=0.05)
    tw.stem(main, 0.004, 0.001, STALK, sides=5)
    # Leave space between successive pinnae even after filtering the cutout. The leaflets
    # overlap their own midrib, and the shorter ones merge into the tapered tip.
    n = 15
    for i in range(n):
        for sign in (-1, 1):
            t = 0.14 + 0.84 * (i + 0.44 + 0.14 * sign + rng.n(0.05)) / n
            p, d = along(main, t)
            size = 0.19 * math.sin(math.pi * (t - 0.12) ** 0.66) ** 1.08
            side = np.array([d[1], -d[0], 0]) * sign
            pd = d * (0.24 + t ** 2 + rng.n(0.05)) + side + np.array([0, 0, rng.n(0.14)])
            pin = curve(rng, p, pd, size * rng.u(0.9, 1.08), 6, bend=d * 0.36)
            k = rng.u(0.74, 1.05) * (0.74 + 0.34 * t)
            tw.stem(pin, 0.0026, 0.0009, STALK * k, sides=4)
            m = max(4, int(size / 0.013))
            for j in range(m):
                q, e = along(pin, (j + 0.34) / m)
                w = 0.0205 * (1 - 0.65 * (j / m) ** 1.7) * (1 - 0.5 * t ** 4)
                for edge in (-1, 1):
                    ld = e * (0.48 + j / m) + np.array([e[1], -e[0], 0]) * edge
                    tw.blade(q, ld, (rng.n(0.18), rng.n(0.18), 1), w, w * 0.98, GREEN * k, TIP * k,
                             shape='ovate', fold=0.17, curl=0.12, segs=4, thickness=0.88)
    return tw.result()


RECIPE = {
    'trunk': dict(height=0.06, vary=0.0, radius=0.01, segs=2, hidden=True, lean=0.0, wiggle=0.0),
    'levels': [
        dict(n=9, span=(0.9, 0.99), angle=lambda f, r: r.u(28, 62), length=lambda f, p, r: 0.03, segs=1, radius_per_m=0.01, rmin=0.001, tip=0.001,
             flex=0.0, min=0.01),
    ],
    'leaf': dict(level=9, tips=[1], mode='fan', face='up', size=0.8, aspect=0.5, roll=14, bend=0.55, card_segs=4, cells=['twig0', 'twig1'], flex=0.8),
    'clump1': 0, 'clump2': 0, 'lod1_twigs': 2, 'lod2_every': 1, 'lod2_grow': 1.1, 'clump_sway': 0.5,
    'inner_dark': 0.6, 'volume_normal': 0.25, 'normal_up': 0.36, 'ground_ao': 0.5,
}

BARK = smooth('#6a6a58', '#4a4a3c', '#8a8a70')

SPECIES = dict(id='shida', seed=79, variants=3, recipe=RECIPE, twigs={'twig0': frond, 'twig1': frond}, twig_ao=0.01, alpha_gain=1.4,
               bark_height=BARK[0], bark_colour=BARK[1], impostor=None)

if __name__ == '__main__':
    K.run(SPECIES)

"""
Pampas grass (ススキ, Miscanthus sinensis) and the tall weeds that go with it: what grows along the guardrails and
at the road's edge where nobody mows. Long arching blades taller than the rail, pale plumes above them.

    blender --background --factory-startup --python susuki.py -- --out <file.glb> [--render <dir>]
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402

import nature_kit as K  # noqa: E402
from twigs import Twig, along, curve, srgb  # noqa: E402

GREEN, TIP, DRY, PLUME = srgb('#4a6a26'), srgb('#7d9440'), srgb('#a3975c'), srgb('#b5a379')


def bunch(plumes):
    def twig(rng):
        tw = Twig()
        # Older blades bow out from a sheath. Leave the middle ones tall.
        for i in range(9):
            side = (i - 4) / 4
            lean = 0.32 * side + rng.n(0.06)
            d = np.array([math.sin(lean), math.cos(lean), rng.n(0.16)])
            dry = abs(side) > 0.45 and rng.u() < 0.46
            k = rng.u(0.77, 1.1)
            base = (side * 0.032, 0, rng.n(0.008))
            length = rng.u(0.84, 1.06) - 0.27 * abs(side)
            tw.blade(base, d, (rng.n(0.38), 0, 1), length, rng.u(0.019, 0.025), (DRY * 0.46 if dry else GREEN) * k,
                     (DRY if dry else TIP) * k, shape='lance', fold=0.3, curl=rng.u(0.16, 0.48), segs=8, thickness=0.8)
        for i in range(plumes):
            side = 1 if i else -1
            st = curve(rng, (side * 0.014, 0, 0), (0.075 * side, 1, 0), rng.u(1.0, 1.14), 10,
                       bend=(side * rng.u(0.06, 0.24), 0, 0), wiggle=0.05)
            tw.stem(st, 0.006, 0.0036, DRY * 0.69, sides=5)
            # Spikelets share the stem. One long, curved side of the panicle
            # hangs out into the wind, the other is much shorter.
            for j in range(9):
                t = (j + rng.u(0.12, 0.86)) / 9
                p, e = along(st, 0.83 + 0.17 * t)
                q = np.array([e[1], -e[0], 0]) * side
                a = rng.u(0.02, 0.39) if j % 2 else -rng.u(0.05, 0.24)
                f = curve(rng, p, e + q * a, (0.23 - 0.135 * t) * rng.u(0.85, 1.1), 6,
                          bend=q * (0.28 + 0.55 * (1 - t)) - e * 0.36)
                tw.stem(f, 0.0025, 0.001, DRY, sides=3)
                k = rng.u(0.78, 1.08)
                tw.needles(rng, f, 0.014, 0.004, PLUME * (0.7 * k), PLUME * k, spacing=0.0038, lean=21, flat=0.4, thickness=0.65)
        return tw.result()

    return twig


RECIPE = {
    'trunk': dict(height=0.08, vary=0.0, radius=0.01, segs=2, hidden=True, lean=0.0, wiggle=0.0),
    'levels': [
        dict(n=7, span=(0.9, 0.99), angle=lambda f, r: r.u(6, 30), length=lambda f, p, r: 0.04, segs=1, radius_per_m=0.01, rmin=0.001, tip=0.001,
             flex=0.0, min=0.01),
    ],
    'leaf': dict(level=9, tips=[1], mode='fan', face='up', size=1.27, aspect=0.53, roll=29, bend=0.24, card_segs=4, cells=['twig0', 'twig1'], flex=1.0),
    'clump1': 0, 'clump2': 0, 'lod1_twigs': 0, 'lod1_grow': 0.85, 'lod2_every': 1, 'lod2_grow': 0.84, 'clump_sway': 0.8,
    'inner_dark': 0.7, 'volume_normal': 0.4, 'normal_up': 0.15, 'ground_ao': 0.5,
}

SPECIES = dict(id='susuki', seed=73, variants=3, recipe=RECIPE, twigs={'twig0': bunch(0), 'twig1': bunch(1)}, twig_ao=0.015, alpha_gain=1.5, impostor=None)

if __name__ == '__main__':
    K.run(SPECIES)

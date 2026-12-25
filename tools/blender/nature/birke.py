"""
Silver birch (Birke, Betula pendula): the light edges of the autobahn's forests and the copses in the fields. A slender
white trunk with dark lenticels and black cracked patches, limbs that rise steeply and end in long hanging twigs,
small leaves that let the sky through.

    blender --background --factory-startup --python birke.py -- --out <file.glb> [--render <dir>]
"""
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402

import nature_kit as K  # noqa: E402
from barks import birch  # noqa: E402
from twigs import Twig, bunch, curve, srgb  # noqa: E402

GREEN, LIGHT, WOOD = srgb('#44652b'), srgb('#66843d'), srgb('#3a2c26')


def twig(shoots, width, depth, step):
    """a handful of whips 0.9 m long that hang together, small triangular leaves on thin stalks"""

    def make(rng):
        tw = Twig()

        def leaf(p, d, up, k):
            stalk = curve(rng, p, d, 0.014, 2)
            tw.stem(stalk, 0.0014, 0.0011, WOOD, sides=3)
            length = 0.048 * rng.u(0.7, 1.2)
            warm = rng.n(0.09)
            q = k * np.array([1 + warm, 1, 1 - warm])
            tw.blade(stalk[-1], d, up, length, length * 0.8, GREEN * q, LIGHT * q, shape='ovate', fold=rng.u(0.0, 0.35), curl=rng.u(-0.05, 0.3), segs=4,
                     thickness=0.9)

        bunch(tw, rng, leaf, WOOD, length=0.95, shoots=shoots, width=width, depth=depth, step=step, forks=1, stem=(0.0035, 0.0014))
        return tw.result(anchored=True)

    return make


RECIPE = {
    'trunk': dict(height=15.55, vary=0.115, radius=0.17, segs=18, sides=10, rep=1.6, taper=0.8, lean=0.06, wiggle=0.03, flare=0.4, collar=0.26, tip=0.01),
    'levels': [
        # the limbs: steeply up, arching over at their ends
        dict(n=26, span=(0.27, 0.98), angle=lambda f, r: 44 - 20 * f + r.n(6), length=lambda f, p, r: (4.3 - 2.3 * f) * r.u(0.8, 1.15),
             droop=0.4, wiggle=0.4, segs=6, radius=0.38, rmin=0.012, tip=0.005, flex=0.5),
        # the twigs: they hang straight down
        dict(n=lambda p, r: max(3, int(p.length / 0.24)), span=(0.2, 0.98), angle=lambda f, r: 68 + r.n(12),
             length=lambda f, p, r: r.u(0.8, 1.8) * (1 - 0.3 * f), droop=1.7, wiggle=0.3, segs=4, radius_per_m=0.005, rmin=0.003, tip=0.002,
             flex=0.6, min=0.3),
    ],
    'leaf': dict(level=2, tips=[1], mode='radial', per_m=3.4, size=1.0, aspect=0.66, angle=20, rise=-0.3, face_up=0.25, face_out=1.0,
                 face_rand=0.6, bend=0.12, fold=0.45, start=0.08, cells=['twig0', 'twig0', 'twig1'], tip_scale=1.1, flex=0.35),
    'clump1': 2, 'clump2': 2, 'lod1_twigs': 8, 'lod2_every': 4, 'lod2_grow': 2.0, 'lod1_branch_r': 0.02,
    'canopy': dict(cell=0.24, soft=0.5, fill=0.32), 'inner_dark': 0.24, 'volume_normal': 0.7,
}

BARK = birch()

SPECIES = dict(id='birke', seed=67, variants=3, recipe=RECIPE, twigs={'twig0': twig(10, 0.5, 0.15, 0.03), 'twig1': twig(7, 0.46, 0.13, 0.032)}, twig_ao=0.05, alpha_gain=1.3,
               bark_height=BARK[0], bark_colour=BARK[1], bark_relief=1.6, impostor=(128, 320))

if __name__ == '__main__':
    K.run(SPECIES)

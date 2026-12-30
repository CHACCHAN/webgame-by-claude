"""
Beech (ブナ, Fagus crenata; on the autobahn it stands for Fagus sylvatica): the natural forest above the plantations
and the young trees along the road's edge. A smooth grey trunk blotched with lichen, never quite straight, its foot run out
into roots, with the eyes and stubs of limbs it has let go of; it forks into rising limbs, a broad rounded crown, leaves in two
ranks on zigzag twigs, laid out in level sheets. The game plants it 0.25 m deep and more on a slope: the soil is at GROUND.

    blender --background --factory-startup --python buna.py -- --out <file.glb> [--render <dir>]
"""
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402

import nature_kit as K  # noqa: E402
import timber  # noqa: E402
from barks import lichened  # noqa: E402
from twigs import Twig, bunch, srgb  # noqa: E402

GREEN, LIGHT, WOOD = srgb('#2f4f1b'), srgb('#4f7527'), srgb('#4b4034')


def twig(shoots, width, depth, step):
    """a bunch of shoots 0.95 m long: pointed ovate leaves of 5–8 cm, their faces every way about the light"""

    def make(rng):
        tw = Twig()

        def leaf(p, d, up, k):
            length = 0.06 * rng.u(0.7, 1.2)
            # (some have the yellow of the shade in them, some the blue of the sky)
            warm = rng.n(0.09)
            tone = np.array([1 + warm, 1, 1 - warm]) * k
            tw.stem([p, p + d * 0.012], 0.0016, 0.0012, WOOD, sides=3)
            tw.blade(p + d * 0.008, d, up, length, length * 0.62, GREEN * tone, LIGHT * tone, shape='ovate', fold=rng.u(0.05, 0.4), curl=rng.u(-0.05, 0.35),
                     segs=4, thickness=0.92)

        bunch(tw, rng, leaf, WOOD, shoots=shoots, width=width, depth=depth, step=step)
        return tw.result(anchored=True)

    return make


def crown(f):
    """limb length by its place up the trunk: the lowest reach far out, the top ones are short"""
    return 6.4 - 3.4 * f ** 1.4


GROUND = 0.4


def bole(rng, H):
    """the trunk: it goes its way in long slow bends and gives way a little at every fork"""
    lean = rng.vec() * [0.09, 0, 0.09]
    pts = timber.sweep(rng, [0.0, -0.6, 0.0], K.UP + lean * 0.5, lean, H + 0.6, 24, bend=0.6, wander=0.085, kink=0.1, every=1.7, dense=1.15)
    for k in (0, 2):
        pts[:, k] -= np.interp(GROUND, pts[:, 1], pts[:, k])
    return pts


RECIPE = {
    'trunk': dict(height=14.0, vary=0.12, radius=0.22, segs=16, sides=12, rep=2.0, taper=0.95, flare=0.0, way=bole),
    'wood': dict(levels=(0,), roots=(4, 6), root=0.24, ground=GROUND, flare=0.16, oval=0.06, flutes=0.03, eyes=(6, 10), eye=0.07, stubs=(2, 4), dead=0.35,
                 scars=(0.9, 7.0), step=0.5, step1=1.3),
    'levels': [
        # the limbs: they rise steeply, as thick as the trunk itself at the fork, and arch outwards
        dict(n=15, span=(0.27, 0.95), angle=lambda f, r: 56 - 26 * f + r.n(9), length=lambda f, p, r: crown(f) * r.u(0.75, 1.2),
             droop=0.05, droop_by=lambda f: 1 - f, wiggle=1.0, segs=8, radius=0.5, rmin=0.03, tip=0.012, flex=0.35),
        # the branches: all round the limb
        dict(n=lambda p, r: max(4, int(p.length / 0.27)), span=(0.16, 0.98), angle=lambda f, r: 54 + r.n(13),
             length=lambda f, p, r: min(3.0, p.length * 0.46) * (1 - 0.4 * f) * r.u(0.6, 1.25), droop=0.25, upturn=0.15, wiggle=0.6, segs=5,
             radius_per_m=0.011, rmin=0.004, tip=0.003, flex=0.35, min=0.3),
    ],
    'leaf': dict(level=2, tips=[1], mode='radial', per_m=3.9, size=0.95, aspect=0.86, angle=48, face_up=0.75, face_out=0.6, face_rand=0.6,
                 bend=0.22, fold=0.55, start=0.12, cells=['twig0', 'twig0', 'twig1'], tip_scale=1.05, flex=0.3),
    'clump_mass': dict(fill=1.9, ragged=0.34, holes=4), 'clump_trim': 8,
    'clump1': 2, 'clump2': 2, 'lod1_twigs': 7, 'lod1_grow': 0.97, 'lod2_every': 3, 'lod2_grow': 1.66, 'lod1_branch_r': 0.04,
    # light and shade by the crown's own leaf masses: a lit head to each bough, the dark between them
    'canopy': dict(cell=0.24, soft=0.5, fill=0.4), 'inner_dark': 0.16, 'volume_normal': 0.72,
}

BARK = lichened('#7a776e', '#45423b', '#b2b2a6', metres=2.0, girth=1.3, hoary=0.6)

SPECIES = dict(id='buna', seed=31, variants=3, recipe=RECIPE, twigs={'twig0': twig(17, 0.6, 0.18, 0.027), 'twig1': twig(11, 0.6, 0.16, 0.03)}, twig_ao=0.07, alpha_gain=1.25,
               bark_height=BARK[0], bark_colour=BARK[1], bark_relief=1.2, impostor=(192, 256))

if __name__ == '__main__':
    K.run(SPECIES)

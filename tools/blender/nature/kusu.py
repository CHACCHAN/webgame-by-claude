"""
Camphor (クスノキ, Cinnamomum camphora), the evergreen of wide avenues and station squares: a stout furrowed trunk, a few
heavy limbs, and on their ends dense rounded puffs of small glossy leaves, light green, one beside and above the other
like a cumulus cloud; a little sky and wood between them.

    blender --background --factory-startup --python kusu.py -- --out <file.glb> [--render <dir>]
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402

import nature_kit as K  # noqa: E402
import timber  # noqa: E402
from barks import footed, furrowed  # noqa: E402
from twigs import Twig, bunch, curve, srgb, unit  # noqa: E402

GREEN, LIGHT, WOOD, STALK = srgb('#3d592a'), srgb('#627b3c'), srgb('#6b6a3c'), srgb('#8d9a4c')
RED, OLD = srgb('#a8472c'), srgb('#b98f34')


def leaf(tw, rng, p, d, up, size, k):
    """a small stiff leaf on a long thin stalk; the light catches some of them full on"""
    stalk = curve(rng, p, d, size * rng.u(0.2, 0.32), 2, bend=(0, 0, 0.1))
    tw.stem(stalk, 0.0009, 0.0008, STALK, sides=3)
    warm = rng.n(0.08)
    k = k * np.array([1 + warm, 1, 1 - warm])
    a, b = GREEN * k, LIGHT * k
    # new leaves lighter, a glint here and there; an old leaf turns red before it falls, at any time of the year
    f = 0.5 * rng.u() if rng.u() < 0.16 else 0.0
    a, b = a + (LIGHT * 1.1 - a) * f, b + (srgb('#86a052') - b) * f
    if rng.u() < 0.012:
        a, b = (RED, OLD) if rng.u() < 0.6 else (OLD, OLD)
    tw.blade(stalk[-1], unit(stalk[-1] - stalk[-2]), up, size, size * rng.u(0.44, 0.52), a, b, shape='oval', fold=rng.u(0.05, 0.3),
             curl=rng.u(-0.05, 0.25), segs=6, thickness=0.6)


def twig(shoots, width, depth, step):
    """a bushy spray 0.8 m long, its many short shoots thick with leaves towards their ends: the skin of a puff"""

    def make(rng):
        tw = Twig()

        def blade(p, d, up, k):
            leaf(tw, rng, p, d, up, 0.07 * rng.u(0.7, 1.15), k)

        bunch(tw, rng, blade, WOOD, length=0.8, shoots=shoots, width=width, depth=depth, step=step, forks=3, stem=(0.0055, 0.002))
        return tw.result(anchored=True)

    return make


def cloud(p, d, length, H):
    """the outline the limbs stay in: a broad egg, its widest part below the middle"""
    k = H / 6.4

    def inside(q):
        az, y = math.atan2(q[2], q[0]), q[1] / k
        r = math.hypot(q[0], q[2]) / (1 + 0.08 * math.sin(2 * az + 1.1) + 0.06 * math.sin(3 * az))
        h = (y - 6.4) / (5.0 if y > 6.4 else 3.3)
        return r < 3.6 * math.sqrt(max(0.0, 1 - h * h))

    t = 0.0
    while t < length and inside(p + d * (t + 0.1)):
        t += 0.1
    # (what is short already, the shoots of a puff, is no concern of the outline)
    return length if length < 1.1 else min(length, max(t, 0.7))


RECIPE = {
    'trunk': dict(height=6.4, vary=0.07, radius=0.225, segs=11, sides=12, rep=3.3, taper=0.42, tip=0.045, flare=0.0, way=timber.bole(0.07, 0.07, 0.1, 1.5)),
    'wood': dict(levels=(0,), roots=(5, 8), root=0.17, ground=0.0, under=0.35, flare=0.24, oval=0.08, flutes=0.06, eyes=(2, 4), eye=0.07, healed=True, merged=True, stubs=(0, 2), dead=0.2, scars=(1.6, 3.4), step=0.42, step1=1.2),
    'levels': [
        # heavy limbs, the lower ones out and up, the last ones carrying the top
        dict(n=11, span=(0.5, 0.985), angle=lambda f, r: 64 - 44 * f + r.n(4), length=lambda f, p, r: (4.3 + 0.2 * f) * r.u(0.94, 1.08),
             droop=-0.12, upturn=0.2, wiggle=0.45, segs=7, radius=0.55, rmin=0.05, tip=0.02, flex=0.1),
        # each parts into a few that carry a puff apiece
        dict(n=lambda p, r: max(3, int(p.length / 0.56)), span=(0.32, 0.99), angle=lambda f, r: 48 - 16 * f + r.n(6), length=lambda f, p, r: (1.9 - 0.8 * f) * r.u(0.85, 1.12),
             droop=-0.15, upturn=0.15, wiggle=0.45, segs=5, radius=0.55, rmin=0.018, tip=0.009, flex=0.2),
        # the puff: short shoots all round the end
        dict(n=lambda p, r: 6 + int(r.u(0, 2)), span=(0.42, 0.99), angle=lambda f, r: 74 - 42 * f + r.n(8), length=lambda f, p, r: r.u(0.42, 0.66),
             droop=-0.1, upturn=0.1, wiggle=0.3, segs=3, radius_per_m=0.012, rmin=0.005, tip=0.003, flex=0.25),
    ],
    'envelope': cloud,
    'leaf': dict(level=3, tips=[2], mode='radial', per_m=3.2, size=0.8, aspect=0.84, angle=46, rise=0.08, face_up=0.7, face_out=0.8, face_rand=0.45,
                 bend=0.24, fold=0.5, start=0.2, cells=['twig0', 'twig0', 'twig1'], tip_scale=1.0, flex=0.25, clear=2.9, lone=(0.15, 0.36), afloat=0.1),
    'clump1': 2, 'clump2': 2, 'lod1_twigs': 2, 'lod1_grow': 0.92, 'lod2_every': 1, 'lod2_grow': 1.05, 'lod1_branch_r': 0.036, 'lod2_branch_r': 0.07,
    'clump_mass': dict(fill=2.3, ragged=0.3, holes=3), 'clump_trim': 8, 'limb_bark': True,
    'canopy': dict(cell=0.22, soft=0.36, fill=0.5), 'inner_dark': 0.15, 'volume_normal': 0.75,
}

BARK = footed(furrowed('#463b30', '#6b5e50', '#84786a'), moss=0.35)

SPECIES = dict(id='kusu', seed=91, variants=3, recipe=RECIPE, twigs={'twig0': twig(17, 0.6, 0.17, 0.026), 'twig1': twig(11, 0.56, 0.15, 0.028)}, twig_ao=0.06, alpha_gain=1.25,
               bark_height=BARK[0], bark_colour=BARK[1], bark_relief=1.3, veil=0.008, impostor=(192, 256))

if __name__ == '__main__':
    K.run(SPECIES)

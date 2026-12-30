"""
Ginkgo (イチョウ, Ginkgo biloba) as it stands beside Tokyo's avenues: one straight trunk to the very top, a narrow cone
of short boughs that point upwards, cut back every few winters so that no bough reaches further than the kerb. The fan
leaves sit in rosettes on short spurs along straight shoots; corky bark with long lens-shaped cracks.

    blender --background --factory-startup --python icho.py -- --out <file.glb> [--render <dir>]
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402

import nature_kit as K  # noqa: E402
import timber  # noqa: E402
from barks import footed, corky  # noqa: E402
from twigs import Twig, bunch, curve, srgb, unit  # noqa: E402

GREEN, LIGHT, STALK, WOOD = srgb('#4a6127'), srgb('#6c8236'), srgb('#92a34e'), srgb('#7a6c5a')


def fan(rng):
    """the outline of one leaf, polar round the end of its stalk: a fan of 120°, a notch in the middle, a wavy hem"""
    out, notch = [], rng.u(0.62, 0.86)
    open_ = rng.u(54, 66)
    for i in range(15):
        f = i / 14 * 2 - 1                                  # -1 … 1 across the fan
        r = 1.0 - 0.10 * f * f + 0.035 * math.sin(9 * f + rng.u(0, 1)) + rng.n(0.012)
        if i == 7:
            r = notch
        elif i in (6, 8):
            r *= 0.985
        # (the blade is pleated along its veins)
        out.append((f * open_ + (2.5 if i == 8 else -2.5 if i == 6 else 0), r * (0.9 if i in (0, 14) else 1), 0.05 * (i % 2)))
    return out


def rosette(tw, rng, p, way, up, n, size, k):
    """a short spur along `way` with `n` leaves on long stalks round its end, their faces about `up`"""
    end = p + way * rng.u(0.006, 0.014)
    tw.stem([p, end], 0.0026, 0.0022, WOOD, sides=4)
    side = unit(np.cross(way, up))
    for i in range(n):
        a = math.radians((i + 0.5) / n * 200 - 100 + rng.n(14))
        d = unit(way * math.cos(a) + side * math.sin(a) + unit(up) * rng.n(0.4))
        ln = size * rng.u(0.7, 1.15)
        # (the stalks give way under the blades: these hang)
        stalk = curve(rng, end, d, ln * rng.u(0.85, 1.25), 3, bend=(rng.n(0.3), rng.n(0.3) - 0.25, 0))
        tw.stem(stalk, 0.0012, 0.001, STALK, sides=3)
        warm = rng.n(0.07)
        q = k * (1 + rng.n(0.1)) * np.array([1 + warm, 1, 1 - warm])
        e = unit(stalk[-1] - stalk[-2])
        tw.plate(stalk[-1], e, unit(up) + 0.55 * rng.vec(), ln, fan(rng), GREEN * q, LIGHT * q, curl=rng.u(-0.05, 0.3), thickness=0.85)


def twig(shoots, width, depth, step):
    """a bunch of long shoots 0.95 m long with a rosette at every spur"""

    def make(rng):
        tw = Twig()

        def spur(p, d, up, k):
            rosette(tw, rng, p, d, up, 3 + (rng.u() < 0.5), 0.05, k)

        bunch(tw, rng, spur, WOOD, shoots=shoots, width=width, depth=depth, step=step, forks=1, stem=(0.0052, 0.0022))
        return tw.result(anchored=True)

    return make


def reach(f):
    """bough length by its place up the trunk: a lean cone, its lowest boughs cut a little shorter"""
    return min(1.15 + 3.6 * f, 2.05 - 1.62 * max(f - 0.2, 0) ** 1.1 / 0.8 ** 1.1)


RECIPE = {
    'trunk': dict(height=10.2, vary=0.1, radius=0.155, segs=16, sides=12, rep=3.3, taper=0.8, tip=0.012, flare=0.0,
                  way=timber.bole(0.03, 0.03, 0.04, 1.6)),
    'wood': dict(levels=(0,), roots=(4, 6), root=0.08, ground=0.0, under=0.35, flare=0.2, oval=0.06, flutes=0.06, eyes=(4, 8), eye=0.05, healed=True, merged=True, stubs=(1, 3), dead=0.0, scars=(1.5, 3.6), step=0.45, step1=1.4),
    'levels': [
        # the boughs: up at a steep angle all round, the higher the steeper
        dict(n=50, span=(0.265, 0.975), angle=lambda f, r: 60 - 32 * f + r.n(6), length=lambda f, p, r: reach(f) * r.u(0.72, 1.16),
             droop=-0.12, upturn=0.25, wiggle=0.22, segs=5, radius=0.36, rmin=0.014, tip=0.007, flex=0.3),
        # the shoots on them
        dict(n=lambda p, r: max(2, int(p.length / 0.26)), span=(0.15, 0.94), angle=lambda f, r: 46 + r.n(10),
             length=lambda f, p, r: r.u(0.4, 0.8) * (1.1 - 0.45 * f), droop=-0.1, upturn=0.2, wiggle=0.15, segs=3,
             radius_per_m=0.011, rmin=0.004, tip=0.004, flex=0.3, min=0.25),
    ],
    'leaf': dict(level=2, tips=[1], mode='radial', per_m=3.4, size=0.9, aspect=0.62, angle=34, rise=0.12, face_up=0.4, face_out=0.9, face_rand=0.7,
                 bend=0.12, fold=0.5, start=0.1, cells=['twig0', 'twig0', 'twig1'], tip_scale=1.0, flex=0.25, clear=2.6, lone=(0.15, 0.34), afloat=0.16),
    'clump1': 2, 'clump2': 2, 'lod1_twigs': 5, 'lod1_grow': 1.0, 'lod2_every': 2, 'lod2_grow': 1.3, 'lod1_branch_r': 0.034,
    'clump_mass': dict(fill=2.0, ragged=0.36, holes=4, roll=30), 'clump_trim': 8, 'limb_bark': True,
    'canopy': dict(cell=0.2, soft=0.34, fill=0.42), 'inner_dark': 0.16, 'volume_normal': 0.7,
}

BARK = footed(corky('#2e251d', '#756450', '#97866f'))

SPECIES = dict(id='icho', seed=71, variants=3, recipe=RECIPE, twigs={'twig0': twig(9, 0.6, 0.17, 0.06), 'twig1': twig(6, 0.55, 0.15, 0.065)}, twig_ao=0.06, alpha_gain=1.25,
               bark_height=BARK[0], bark_colour=BARK[1], bark_relief=2.4, veil=0.008, impostor=(128, 320))

if __name__ == '__main__':
    K.run(SPECIES)

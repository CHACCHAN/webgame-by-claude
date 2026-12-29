"""
Coppice wood (雑木) beside the road: what stands along a pass on photographs. Hornbeam, oak and maple that were cut
once and came again from the stool: three to six thin stems from one knobbly foot, no two as thick, that sweep out of it, turn
up within the first metre and lean out of the bank towards the light over the road, crooked, bare below but for dead twigs, their
leaves in thin level sheets that let the sky through. The stems lean to the model's front (+Z): the planting turns that
side to the road, and sinks the model by 0.42 of its size (`plantOverhang`): the soil is at GROUND.

    blender --background --factory-startup --python zoki.py -- --out <file.glb> [--render <dir>]
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402

import nature_kit as K  # noqa: E402
import timber  # noqa: E402
from barks import lichened  # noqa: E402
from twigs import Twig, bunch, srgb  # noqa: E402

GREEN, LIGHT, WOOD = srgb('#35561c'), srgb('#5a7f2c'), srgb('#4a4136')


def twig(shoots, width, depth, step):
    """a loose bunch of shoots a metre long: pointed leaves of 4–6 cm (hornbeam, konara oak)"""

    def make(rng):
        tw = Twig()

        def leaf(p, d, up, k):
            length = 0.053 * rng.u(0.7, 1.25)
            warm = rng.n(0.1)
            tone = np.array([1 + warm, 1, 1 - warm]) * k
            tw.stem([p, p + d * 0.01], 0.0015, 0.0011, WOOD, sides=3)
            tw.blade(p + d * 0.007, d, up, length, length * 0.56, GREEN * tone, LIGHT * tone, shape='drip', fold=rng.u(0.05, 0.4), curl=rng.u(-0.05, 0.35),
                     segs=4, thickness=0.95)

        bunch(tw, rng, leaf, WOOD, shoots=shoots, width=width, depth=depth, step=step)
        return tw.result(anchored=True)

    return make


GROUND = 0.42


def stems(n, stool, rng):
    """the clump: one stem leads, the others are thinner and shorter; each leaves the stool on its own side and is at its own slant"""
    turn, out = rng.u(0, 2 * math.pi), []
    for i in range(n):
        q = turn + (i + rng.u(-0.28, 0.28)) * 2 * math.pi / n
        side = np.array([math.cos(q), 0.0, math.sin(q)])
        size = 1.0 if i == 0 else rng.u(0.45, 0.95)
        length = 11.5 * rng.u(0.88, 1.06) * (0.6 + 0.4 * size)
        lean = side * rng.u(0.02, 0.13) + np.array([rng.n(0.09), 0.0, 0.31 + rng.n(0.09)])
        # (some rise from it almost straight, some creep out of it like a pistol's grip)
        flat = rng.u() ** 1.4
        pts = timber.sweep(rng, side * 0.1 + K.UP * (GROUND - 0.05 - 0.09 * flat), side * (0.35 + 1.7 * flat) + K.UP, lean, length, 22,
                           bend=rng.u(0.35, 0.8), wander=0.12, kink=0.17, every=1.1, rise=0.45)
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
        rad = 0.108 * size * (1 - 0.9 * (s / s[-1]) ** 1.05) + 0.004
        out.append((pts, rad * (1 + 0.75 * np.exp(-s / 0.2))))
    return out


RECIPE = {
    # the stool: a knob in the ground that the stems come out of
    'trunk': dict(height=0.5, vary=0.1, radius=0.17, segs=4, sides=9, rep=1.0, taper=0.6, tip=0.04, lean=0.0, wiggle=0.0, flare=0.6, flare_h=0.25),
    'wood': dict(levels=(1,), stool=0.2, ground=GROUND, oval=0.08, flutes=0.06, rep=1.0, eyes=(2, 5), eye=0.026, stubs=(1, 4), dead=0.6, scars=(0.7, 5.2), step=0.36, step1=1.4),
    'levels': [
        # the stems
        dict(n=lambda p, r: 3 + int(r.u(0, 3.6)), way=stems),
        # the limbs, from half-way up, towards the light on every side
        dict(n=lambda p, r: int(round(9.6 * (p.length / 11.5) ** 2)), span=(0.4, 0.97), angle=lambda f, r: 58 - 22 * f + r.n(10), length=lambda f, p, r: (3.9 - 2.3 * f) * r.u(0.65, 1.25),
             droop=0.12, upturn=0.12, wiggle=0.8, segs=6, radius=0.45, rmin=0.012, tip=0.006, flex=0.3, min=0.4),
        # the twigs they carry their leaves on
        dict(n=lambda p, r: max(2, int(p.length / 0.36)), span=(0.22, 0.98), angle=lambda f, r: 50 + r.n(12), length=lambda f, p, r: (1.25 - 0.5 * f) * r.u(0.6, 1.25),
             droop=0.25, upturn=0.1, wiggle=0.5, segs=3, radius_per_m=0.009, rmin=0.004, tip=0.003, flex=0.3, min=0.3),
    ],
    'leaf': dict(level=3, tips=[2], mode='radial', per_m=3.3, size=0.95, aspect=0.86, angle=44, face_up=0.9, face_out=0.4, face_rand=0.5,
                 bend=0.2, fold=0.5, start=0.15, cells=['twig0', 'twig1'], tip_scale=1.05, flex=0.3),
    'clump_mass': dict(fill=1.9, ragged=0.34, holes=4), 'clump_trim': 8,
    'clump1': 2, 'clump2': 2, 'lod1_twigs': 6, 'lod1_grow': 1.0, 'lod2_every': 2, 'lod2_grow': 1.35, 'lod1_branch_r': 0.03, 'lod2_branch_r': 0.05,
    'canopy': dict(cell=0.24, soft=0.5, fill=0.36), 'inner_dark': 0.2, 'volume_normal': 0.72,
}

BARK = lichened('#6b665b', '#3d3930', '#a3a296', metres=1.0, girth=0.6, hoary=0.42)

SPECIES = dict(id='zoki', seed=57, variants=4, recipe=RECIPE, twigs={'twig0': twig(15, 0.6, 0.18, 0.026), 'twig1': twig(10, 0.6, 0.16, 0.028)}, twig_ao=0.07, alpha_gain=1.25,
               bark_height=BARK[0], bark_colour=BARK[1], bark_relief=1.3, impostor=(192, 224))

if __name__ == '__main__':
    K.run(SPECIES)

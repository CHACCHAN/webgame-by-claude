"""
Plane (スズカケノキ, Platanus × acerifolia) beside a Tokyo avenue, cut back hard every winter to the same places: a thick
trunk in tight grey-brown scales with pale flecks where some have come off, a few short limbs that end in knobbed fists, and from every fist a tuft of
straight shoots with very large lobed leaves. A blunt, lumpy crown; the wood shows between the tufts.

    blender --background --factory-startup --python suzukake.py -- --out <file.glb> [--render <dir>]
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402

import nature_kit as K  # noqa: E402
import timber  # noqa: E402
from barks import footed, mottled  # noqa: E402
from twigs import Twig, bunch, curve, srgb, unit  # noqa: E402

GREEN, LIGHT, VEIN, STALK, WOOD = srgb('#3f5d2c'), srgb('#58753f'), srgb('#7c9056'), srgb('#8f9a55'), srgb('#7d7250')

# half of a leaf's outline round the end of its stalk: (degrees off its axis, distance), five toothed lobes
HALF = [(0, 1.0), (9, 0.80), (13, 0.84), (21, 0.55), (27, 0.50), (33, 0.67), (39, 0.76), (48, 0.93), (56, 0.71), (62, 0.68), (73, 0.47),
        (83, 0.53), (96, 0.64), (108, 0.49), (122, 0.38), (146, 0.20), (176, 0.05)]


def lobed(rng):
    """a leaf's outline, its lobes never quite alike, each folded a little along its rib"""
    out = []
    for side in (-1, 1):
        k = [1 + rng.n(0.06) for _ in range(4)]
        pts = [(side * a, r * k[0 if a < 25 else 1 if a < 70 else 2] * (1 + rng.n(0.015)), 0.0 if a in (0, 48, 96) else 0.045) for a, r in HALF]
        out.append(pts)
    return out[0][::-1] + out[1][1:]


def leaf(tw, rng, p, way, up, size, shade=1.0):
    """one big leaf on its long stalk"""
    stalk = curve(rng, p, way, size * rng.u(0.45, 0.7), 3, bend=(rng.n(0.35), rng.n(0.35) - 0.2, rng.n(0.3)))
    tw.stem(stalk, 0.0021, 0.0016, STALK, sides=4)
    warm = rng.n(0.07)
    k = shade * (1 + rng.n(0.11)) * np.array([1 + warm, 1, 1 - warm])
    e = unit(stalk[-1] - stalk[-2] + 0.25 * rng.vec())
    tw.plate(stalk[-1], e, unit(up) + 0.5 * rng.vec(), size, lobed(rng), GREEN * k, LIGHT * k, curl=rng.u(-0.05, 0.35), thickness=0.8,
             veins=((0, 0.92, 0.03), (48, 0.82, 0.025), (-48, 0.82, 0.025), (96, 0.55, 0.02), (-96, 0.55, 0.02)), vein=VEIN * k)


def twig(shoots, width, depth, step):
    """the end of a year's shoot and its side shoots, 1 m long: leaves of every size, each its own way about the light"""

    def make(rng):
        tw = Twig()

        def blade(p, d, up, k):
            leaf(tw, rng, p, d, up, 0.105 * rng.u(0.5, 1.2), k)

        bunch(tw, rng, blade, WOOD, length=1.0, shoots=shoots, width=width, depth=depth, step=step, forks=1, stem=(0.0068, 0.0028))
        return tw.result(anchored=True)

    return make


RECIPE = {
    'trunk': dict(height=6.2, vary=0.06, radius=0.19, segs=11, sides=12, rep=3.3, taper=0.34, tip=0.05, flare=0.0, way=timber.bole(0.045, 0.045, 0.08, 1.1)),
    'wood': dict(levels=(0,), roots=(4, 7), root=0.1, ground=0.0, under=0.35, flare=0.18, oval=0.08, flutes=0.05, burls=(6, 11), burl=0.09, sides=24, eyes=(2, 5), eye=0.07, healed=True, merged=True, stubs=(0, 2), dead=0.0, scars=(1.0, 2.9), step=0.3, step1=1.1),
    'levels': [
        # the limbs: thick, short, none longer than the last cut left it, each with its fist
        dict(n=17, span=(0.45, 0.985), angle=lambda f, r: 58 - 32 * f + r.n(5), length=lambda f, p, r: (1.9 - 0.9 * f) * r.u(0.84, 1.12),
             droop=-0.1, upturn=0.28, wiggle=0.4, segs=5, radius=0.44, rmin=0.045, tip=0.04, knob=0.068, flex=0.1),
        # the shoots of the year: a tuft from each fist, a few along the limb
        dict(n=lambda p, r: 9 + int(r.u(0, 3)), span=(0.24, 0.92), bias=0.42, angle=lambda f, r: 24 + 40 * r.u() + 12 * (1 - f), length=lambda f, p, r: r.u(0.8, 1.35) * (0.66 + 0.34 * f),
             droop=-0.3, wiggle=0.15, segs=4, radius_per_m=0.0125, rmin=0.008, tip=0.005, flex=0.35),
    ],
    'leaf': dict(level=2, mode='radial', per_m=3.0, size=0.92, aspect=0.74, angle=30, rise=0.05, face_up=0.5, face_out=0.85, face_rand=0.6,
                 bend=0.16, fold=0.5, start=0.12, cells=['twig0', 'twig0', 'twig1'], tip_scale=0.95, flex=0.3, clear=2.9, lone=(0.15, 0.36), afloat=0.16),
    'clump1': 2, 'clump2': 2, 'lod1_twigs': 2, 'lod1_grow': 1.0, 'lod2_every': 2, 'lod2_grow': 1.35, 'lod1_branch_r': 0.05, 'lod2_branch_r': 0.05,
    'clump_mass': dict(fill=1.9, ragged=0.32, holes=4), 'clump_trim': 8, 'limb_bark': True,
    'canopy': dict(cell=0.22, soft=0.4, fill=0.4), 'inner_dark': 0.16, 'volume_normal': 0.7,
}

BARK = footed(mottled('#7f7565', '#958b7b', '#b5ab8f', '#827c64', '#5f5347', flecks=0.22), much=0.4)

SPECIES = dict(id='suzukake', seed=84, variants=3, recipe=RECIPE, twigs={'twig0': twig(7, 0.66, 0.2, 0.075), 'twig1': twig(4, 0.6, 0.16, 0.08)}, twig_ao=0.08, alpha_gain=1.2,
               bark_height=BARK[0], bark_colour=BARK[1], bark_relief=1.2, veil=0.008, impostor=(168, 256))

if __name__ == '__main__':
    K.run(SPECIES)

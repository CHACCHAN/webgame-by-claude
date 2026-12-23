"""
Plane (スズカケノキ, Platanus × acerifolia) beside a Tokyo avenue, cut back hard every winter to the same places: a thick
trunk in patches of cream, olive and grey, a few short limbs that end in knobbed fists, and from every fist a tuft of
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
from barks import camouflage  # noqa: E402
from twigs import Twig, along, curve, srgb, unit  # noqa: E402

GREEN, LIGHT, VEIN, STALK, WOOD = srgb('#4a6f27'), srgb('#6f943c'), srgb('#93ab5c'), srgb('#8f9a55'), srgb('#7d7250')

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


def leaf(tw, rng, p, way, size, shade=1.0):
    """one big leaf on its long stalk"""
    stalk = curve(rng, p, way, size * rng.u(0.45, 0.65), 3, bend=(rng.n(0.3), rng.n(0.3), -0.1))
    tw.stem(stalk, 0.0021, 0.0016, STALK, sides=4)
    k = shade * (1 + rng.n(0.11))
    e = unit(stalk[-1] - stalk[-2] + np.array([rng.n(0.2), rng.n(0.2), 0]))
    tw.plate(stalk[-1], e, np.array([rng.n(0.3), rng.n(0.3), 1.0]), size, lobed(rng), GREEN * k, LIGHT * k, curl=rng.u(-0.05, 0.2), thickness=0.8,
             veins=((0, 0.92, 0.035), (48, 0.82, 0.03), (-48, 0.82, 0.03), (96, 0.55, 0.022), (-96, 0.55, 0.022)), vein=VEIN * k)


def twig(rng):
    """the end of a year's shoot, 1 m long: leaves by turns left and right, the largest in the middle, small ones at the tip"""
    tw = Twig()
    main = curve(rng, (0, 0, 0), (rng.n(0.04), 1, 0), 0.82, 10, bend=(rng.n(0.12), 0, 0), wiggle=0.25)
    tw.stem(main, 0.0068, 0.0028, WOOD)
    n = 13
    order = list(range(n))
    for i in order:
        t = 0.1 + 0.9 * (i + rng.u(0.35, 0.65)) / n
        p, d = along(main, min(t, 0.999))
        side = np.array([d[1], -d[0], 0]) * (1 if i % 2 else -1)
        ang = math.radians(68 - 40 * t ** 3 + rng.n(9))
        size = 0.125 * (1.0 - 0.55 * max(0.0, t - 0.55) / 0.45) * (0.75 + 0.25 * min(1, t / 0.25)) * rng.u(0.85, 1.12)
        leaf(tw, rng, p + np.array([0, 0, 0.012 * (i % 3)]), unit(d * math.cos(ang) + side * math.sin(ang) + np.array([0, 0, 0.12 + rng.n(0.12)])), size)
    leaf(tw, rng, main[-1], unit(main[-1] - main[-2]), 0.06, 1.1)
    # one or two side shoots
    for i in range(3):
        p, d = along(main, 0.12 + 0.17 * i + rng.u(0, 0.06))
        side = np.array([d[1], -d[0], 0]) * (1 if i % 2 else -1)
        sh = curve(rng, p, d * 0.76 + side * 0.65, rng.u(0.2, 0.3), 5, bend=d * 0.3, wiggle=0.2)
        tw.stem(sh, 0.0036, 0.002, WOOD, sides=4)
        for j in range(4):
            q, e = along(sh, 0.3 + 0.23 * j)
            s2 = np.array([e[1], -e[0], 0]) * (1 if j % 2 else -1)
            a = math.radians(62 - 14 * j + rng.n(9))
            leaf(tw, rng, q, unit(e * math.cos(a) + s2 * math.sin(a) + np.array([0, 0, 0.1])), 0.095 * rng.u(0.8, 1.1))
    return tw.result(anchored=True)


RECIPE = {
    'trunk': dict(height=6.2, vary=0.06, radius=0.19, segs=11, sides=12, rep=3.3, taper=0.34, tip=0.05, lean=0.02, wiggle=0.022, flare=0.28, flare_h=0.4, collar=0.36),
    'levels': [
        # the limbs: thick, short, none longer than the last cut left it, each with its fist
        dict(n=17, span=(0.45, 0.985), angle=lambda f, r: 58 - 32 * f + r.n(5), length=lambda f, p, r: (1.9 - 0.9 * f) * r.u(0.84, 1.12),
             droop=-0.1, upturn=0.28, wiggle=0.4, segs=5, radius=0.44, rmin=0.045, tip=0.04, knob=0.068, flex=0.1),
        # the shoots of the year: a tuft from each fist, a few along the limb
        dict(n=lambda p, r: 9 + int(r.u(0, 3)), span=(0.24, 0.92), bias=0.42, angle=lambda f, r: 24 + 40 * r.u() + 12 * (1 - f), length=lambda f, p, r: r.u(0.8, 1.35) * (0.66 + 0.34 * f),
             droop=-0.3, wiggle=0.15, segs=4, radius_per_m=0.0125, rmin=0.008, tip=0.005, flex=0.35),
    ],
    'leaf': dict(level=2, mode='radial', per_m=3.0, size=0.92, aspect=0.6, angle=30, rise=0.05, face_up=0.5, face_out=0.85, face_rand=0.6,
                 bend=0.12, start=0.12, cells=['twig0', 'twig1'], tip_scale=0.95, flex=0.3, clear=2.9, lone=(0.15, 0.36), afloat=0.16),
    'clump1': 2, 'clump2': 2, 'lod1_twigs': 2, 'lod1_grow': 1.0, 'lod2_every': 2, 'lod2_grow': 1.35, 'lod1_branch_r': 0.05, 'lod2_branch_r': 0.05,
    'clump_pick': 'full', 'clump_mirror': True, 'clump_trim': 14, 'limb_bark': True,
    'canopy': dict(cell=0.22, soft=0.4, fill=0.4), 'inner_dark': 0.26, 'volume_normal': 0.7,
}

BARK = camouflage('#8f8b6c', '#8b8676', '#c4bc9e', '#76695a')

SPECIES = dict(id='suzukake', seed=84, variants=3, recipe=RECIPE, twigs={'twig0': twig, 'twig1': twig}, twig_ao=0.03, alpha_gain=1.2,
               bark_height=BARK[0], bark_colour=BARK[1], bark_relief=1.2, veil=0.008, impostor=(168, 256))

if __name__ == '__main__':
    K.run(SPECIES)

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
from barks import corky  # noqa: E402
from twigs import Twig, along, curve, srgb, unit  # noqa: E402

GREEN, LIGHT, STALK, WOOD = srgb('#477529'), srgb('#7ca244'), srgb('#8ba052'), srgb('#7a6c5a')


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


def rosette(tw, rng, p, way, n, size):
    """a short spur along `way` with `n` leaves on long stalks round its end"""
    end = p + way * rng.u(0.006, 0.014)
    tw.stem([p, end], 0.0026, 0.0022, WOOD, sides=4)
    side = np.array([way[1], -way[0], 0])
    for i in range(n):
        a = math.radians((i + 0.5) / n * 170 - 85 + rng.n(9))
        d = unit(way * math.cos(a) + side * math.sin(a) + np.array([0, 0, rng.n(0.25)]))
        ln = size * rng.u(0.75, 1.15)
        stalk = curve(rng, end, d, ln * rng.u(0.85, 1.25), 3, bend=(rng.n(0.25), rng.n(0.25), 0))
        tw.stem(stalk, 0.0012, 0.001, STALK, sides=3)
        k = 1 + rng.n(0.11)
        e = unit(stalk[-1] - stalk[-2])
        tw.plate(stalk[-1], e, np.array([rng.n(0.32), rng.n(0.32), 1.0]), ln, fan(rng), GREEN * k, LIGHT * k, curl=rng.u(-0.05, 0.22), thickness=0.85)


def shoot(tw, rng, pts, n, size, r0, r1):
    """a straight long shoot with a rosette at every spur, by turns left and right, and one at its end"""
    tw.stem(pts, r0, r1, WOOD)
    for i in range(n):
        t = 0.06 + 0.9 * (i + rng.u(0.3, 0.7)) / n
        p, d = along(pts, t)
        s = np.array([d[1], -d[0], 0]) * (1 if i % 2 else -1)
        rosette(tw, rng, p, unit(d * rng.u(0.25, 0.6) + s), 4 + (rng.u() < 0.5), size * (1 - 0.2 * t))
    rosette(tw, rng, pts[-1], unit(pts[-1] - pts[-2]), 5, size * 0.85)


def twig(rng):
    """a shoot 0.95 m long with a few side shoots, a hundred and fifty leaves"""
    tw = Twig()
    main = curve(rng, (0, 0, 0), (rng.n(0.04), 1, 0), 0.86, 10, bend=(rng.n(0.12), 0, 0), wiggle=0.12)
    shoot(tw, rng, main, 12, 0.047, 0.0052, 0.0022)
    n = 5
    for i in range(n):
        p, d = along(main, 0.1 + 0.52 * (i + rng.u(0.25, 0.75)) / n)
        s = np.array([d[1], -d[0], 0]) * (1 if i % 2 else -1)
        a = math.radians(42 + rng.n(6))
        ln = rng.u(0.2, 0.32) * (1 - 0.06 * i)
        shoot(tw, rng, curve(rng, p, d * math.cos(a) + s * math.sin(a), ln, 5, bend=d * 0.35, wiggle=0.1), max(2, int(ln / 0.075)), 0.045, 0.003, 0.0018)
    return tw.result(anchored=True)


def reach(f):
    """bough length by its place up the trunk: a lean cone, its lowest boughs cut a little shorter"""
    return min(1.15 + 3.6 * f, 2.05 - 1.62 * max(f - 0.2, 0) ** 1.1 / 0.8 ** 1.1)


RECIPE = {
    'trunk': dict(height=10.2, vary=0.1, radius=0.155, segs=16, sides=12, rep=3.3, taper=0.8, lean=0.02, wiggle=0.012, straighten=0.03,
                  flare=0.35, flare_h=0.4, collar=0.28, tip=0.012),
    'levels': [
        # the boughs: up at a steep angle all round, the higher the steeper
        dict(n=50, span=(0.265, 0.975), angle=lambda f, r: 60 - 32 * f + r.n(6), length=lambda f, p, r: reach(f) * r.u(0.72, 1.16),
             droop=-0.12, upturn=0.25, wiggle=0.22, segs=5, radius=0.36, rmin=0.014, tip=0.007, flex=0.3),
        # the shoots on them
        dict(n=lambda p, r: max(2, int(p.length / 0.26)), span=(0.15, 0.94), angle=lambda f, r: 46 + r.n(10),
             length=lambda f, p, r: r.u(0.4, 0.8) * (1.1 - 0.45 * f), droop=-0.1, upturn=0.2, wiggle=0.15, segs=3,
             radius_per_m=0.011, rmin=0.004, tip=0.004, flex=0.3, min=0.25),
    ],
    'leaf': dict(level=2, tips=[1], mode='radial', per_m=3.4, size=0.9, aspect=0.47, angle=34, rise=0.12, face_up=0.4, face_out=0.9, face_rand=0.7,
                 bend=0.05, start=0.1, cells=['twig0', 'twig1'], tip_scale=1.0, flex=0.25, clear=2.6, lone=(0.15, 0.34), afloat=0.16),
    'clump1': 2, 'clump2': 2, 'lod1_twigs': 5, 'lod1_grow': 1.0, 'lod2_every': 2, 'lod2_grow': 1.3, 'lod1_branch_r': 0.034,
    'clump_pick': 'full', 'clump_mirror': True, 'clump_trim': 14, 'limb_bark': True,
    'canopy': dict(cell=0.2, soft=0.34, fill=0.42), 'inner_dark': 0.22, 'volume_normal': 0.7,
}

BARK = corky('#40372f', '#81766a', '#a59a8a')

SPECIES = dict(id='icho', seed=71, variants=3, recipe=RECIPE, twigs={'twig0': twig, 'twig1': twig}, twig_ao=0.02, alpha_gain=1.25,
               bark_height=BARK[0], bark_colour=BARK[1], bark_relief=2.4, veil=0.008, impostor=(128, 320))

if __name__ == '__main__':
    K.run(SPECIES)

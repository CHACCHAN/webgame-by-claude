"""
A blanket of creepers (葛: kudzu, Pueraria montana; beside a German motorway it passes for bramble): what closes over a cutting
once nobody mows it. Runners along the ground, side shoots over one another, and a roof of leaves in threes held flat to the
light; the blanket lies along its slope (`PlantLook.drape`), knee high at most.

    blender --background --factory-startup --python kuzu.py -- --out <file.glb> [--render <dir>]
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402

import nature_kit as K  # noqa: E402
from barks import smooth  # noqa: E402
from twigs import Twig, along, curve, srgb, unit  # noqa: E402

GREEN, LIGHT, YOUNG, DRY, STALK = srgb('#34541f'), srgb('#5b7c30'), srgb('#86984a'), srgb('#8a7a3c'), srgb('#6a6a3a')


def three(tw, rng, p, way, size, young, k):
    """a leaf of three: two broad ones to the sides, a rounder one on a stalk of its own ahead"""
    side = np.array([way[1], -way[0], 0])
    face = np.array([rng.n(0.26), rng.n(0.26), 1.0])
    base = GREEN + (YOUNG - GREEN) * young * 0.8
    edge = LIGHT + (YOUNG - LIGHT) * young
    if rng.u() < 0.05:
        base, edge = base * 0.5 + DRY * 0.5, DRY
    for turn, reach, ahead in ((0.0, 1.0, 0.36), (74.0, 0.88, 0.05), (-74.0, 0.88, 0.05)):
        a = math.radians(turn + rng.n(6))
        d = way * math.cos(a) + side * math.sin(a) + np.array([0, 0, rng.n(0.1)])
        length = size * reach * rng.u(0.9, 1.1)
        q = p + way * (size * ahead)
        if turn == 0:
            tw.stem([p, q], 0.0012, 0.001, STALK, sides=3)
        # (each half stands up a little from its midrib, the tip hangs)
        tw.blade(q, d, face + 0.12 * rng.vec(), length, length * rng.u(0.74, 0.9), base * k, edge * k, shape='ovate',
                 fold=rng.u(0.1, 0.34), curl=rng.u(0.05, 0.34), segs=7, thickness=0.72 + 0.2 * young)


def twig(rng):
    """0.8 m of a runner from above: its leaves left and right on long stalks, the small young ones at its end"""
    tw = Twig()
    main = curve(rng, (0, 0, 0), (rng.n(0.06), 1, 0), 0.74, 12, bend=(rng.n(0.4), 0, 0), wiggle=0.5)
    tw.stem(main, 0.0034, 0.0014, STALK)
    n = 15
    order = sorted(range(n), key=lambda i: (i * 7) % n)      # (which leaf lies over which)
    for z, i in enumerate(order):
        t = 0.03 + 0.95 * (i + rng.u(0.25, 0.75)) / n
        p, d = along(main, min(t, 0.999))
        s = np.array([d[1], -d[0], 0]) * (1 if i % 2 else -1)
        ang = math.radians((62 - 40 * t) + rng.n(12)) if i < n - 1 else 0.0
        way = unit(d * math.cos(ang) + s * math.sin(ang))
        stalk = rng.u(0.03, 0.2) * (1 - 0.72 * t)
        q = p + way * stalk + np.array([0, 0, 0.012 + 0.0035 * z])
        tw.stem([p, p + way * stalk * 0.5 + np.array([0, 0, 0.012]), q], 0.0016, 0.0011, STALK, sides=3)
        young = max(0.0, (t - 0.74) / 0.26)
        three(tw, rng, q, way, 0.108 * (1 - 0.45 * young) * rng.u(0.76, 1.16), young, rng.u(0.7, 1.2))
    return tw.result(anchored=True)


RECIPE = {
    'trunk': dict(height=0.16, vary=0.0, radius=0.02, segs=2, hidden=True, lean=0.0, wiggle=0.0),
    'levels': [
        # the runners: from the hump in the middle out and down, their ends in the grass
        dict(n=17, span=(0.55, 0.99), turn=137.5, angle=lambda f, r: r.u(52, 84), length=lambda f, p, r: r.u(0.75, 1.85), droop=0.62, wiggle=0.6, segs=6,
             radius_per_m=0.005, rmin=0.004, tip=0.002, flex=0.25),
        # their side shoots, left and right, one over the other
        dict(n=lambda p, r: max(2, int(p.length / 0.25)), span=(0.12, 0.95), planar=True, lift=0.2, angle=lambda f, r: 60 + r.n(12),
             length=lambda f, p, r: r.u(0.3, 0.62) * (1 - 0.35 * f), droop=0.1, upturn=0.1, wiggle=0.4, segs=3, radius_per_m=0.004, rmin=0.002, tip=0.001,
             flex=0.3, min=0.15),
    ],
    # (`rise`: every spray lifts itself off what is under it; nearly flat to the sky, no two alike)
    'leaf': dict(level=2, tips=[1], mode='radial', per_m=3.4, size=0.62, aspect=0.86, angle=34, rise=0.1, face_up=1.6, face_out=0.25, face_rand=0.42, bend=0.2,
                 start=0.05, cells=['twig0', 'twig1'], tip_scale=1.05, flex=0.3),
    'clump1': 1, 'clump2': 1, 'lod1_twigs': 4, 'lod1_grow': 1.02, 'lod2_every': 1, 'lod2_grow': 1.08,
    'inner_dark': 0.62, 'volume_normal': 0.34, 'normal_up': 0.42, 'ground_ao': 0.45,
}

BARK = smooth('#6b5f4c', '#463d30', '#8b8872')

SPECIES = dict(id='kuzu', seed=137, variants=3, recipe=RECIPE, twigs={'twig0': twig, 'twig1': twig}, twig_ao=0.03, alpha_gain=1.3,
               bark_height=BARK[0], bark_colour=BARK[1], impostor=None)

if __name__ == '__main__':
    K.run(SPECIES)

"""
Azalea (オオムラサキツツジ, Rhododendron × pulchrum) in the planting strips along Tokyo's kerbs: clipped twice a year to a
low cushion, flat on top with rounded shoulders, its skin a dense carpet of small leaves in whorls; a few new shoots
stand out of the cut. Planted 0.8–1 m apart the cushions close to a hedge.

    blender --background --factory-startup --python tsutsuji.py -- --out <file.glb> [--render <dir>]
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402

import nature_kit as K  # noqa: E402
from barks import smooth  # noqa: E402
from twigs import Twig, along, curve, srgb  # noqa: E402

GREEN, LIGHT, YOUNG, BRONZE, WOOD = srgb('#33521f'), srgb('#527230'), srgb('#84994a'), srgb('#7d6a33'), srgb('#5a4836')


def whorl(tw, rng, p, way, size, young=0.0):
    """the end of a shoot from above: a star of five to seven small hairy leaves, smaller ones within"""
    turn = math.atan2(way[1], way[0]) + rng.n(0.3)
    n = 5 + int(rng.u(0, 2.99))
    for ring, (count, k, lift) in enumerate(((n, 1.0, 0.18), (3, 0.55, 0.55))):
        for i in range(count):
            a = turn + 2 * math.pi * (i + 0.5 * ring) / count + rng.n(0.16)
            d = np.array([math.cos(a), math.sin(a), lift + rng.n(0.12)])
            length = size * k * rng.u(0.72, 1.16)
            q = 1 + rng.n(0.14)
            f = min(1.0, young * rng.u(0.4, 1.0) + 0.3 * ring)
            c0, c1 = (GREEN + (YOUNG - GREEN) * f * 0.75) * q, (LIGHT + (YOUNG - LIGHT) * f) * q
            if rng.u() < 0.006:
                c0, c1 = BRONZE * q, BRONZE * q
            # (its face up to the light: the lift leans it back)
            tw.blade(p + np.array([0, 0, 0.004 * ring]) + d * 0.003, d, np.array([-d[0] * d[2], -d[1] * d[2], 1.0]) + 0.16 * rng.vec(), length, length * rng.u(0.4, 0.5), c0, c1,
                     shape='oval', fold=rng.u(0.05, 0.28), curl=rng.u(0.02, 0.3), segs=5, thickness=0.6)


def twig(rng):
    """a palm's breadth of the clipped skin, 0.28 m: short shoots side by side, every one with its whorl"""
    tw = Twig()
    main = curve(rng, (0, 0, 0), (rng.n(0.05), 1, 0), 0.225, 7, bend=(rng.u(-0.2, 0.2), 0, 0), wiggle=0.4)
    tw.stem(main, 0.0024, 0.001, WOOD)
    whorl(tw, rng, main[-1], (0, 1, 0), 0.036, 0.35)
    n = 11
    for i in range(n):
        t = 0.06 + 0.84 * (i + rng.u(0.25, 0.75)) / n
        p, d = along(main, t)
        side = np.array([d[1], -d[0], 0]) * (1 if i % 2 else -1)
        ang = math.radians(56 + rng.n(8))
        length = (0.105 - 0.05 * t) * (rng.u(0.85, 1.15) if i % 3 else rng.u(0.35, 0.5))
        way = d * math.cos(ang) + side * math.sin(ang) + np.array([0, 0, 0.12 + rng.n(0.1)])
        sh = curve(rng, p, way, length, 4, bend=d * 0.4, wiggle=0.3)
        tw.stem(sh, 0.0014, 0.0008, WOOD, sides=4)
        whorl(tw, rng, sh[-1], sh[-1] - sh[-2], 0.038 * rng.u(0.85, 1.1), 0.35 if rng.u() < 0.25 else 0.0)
        if length > 0.07:
            q, e = along(sh, 0.5)
            whorl(tw, rng, q + np.array([0, 0, -0.006]), e, 0.034)
    return tw.result(anchored=True)


def skin(q, H):
    """how far out a point is: 1 = on the shears' cut, a round-shouldered cushion, nearly flat on top"""
    high = 0.7 * H / 0.12
    az = math.atan2(q[2], q[0])
    r = math.hypot(q[0], q[2]) / (0.6 * (1 + 0.05 * math.sin(2 * az + 1.0) + 0.03 * math.sin(3 * az)))
    y = max(0.0, q[1] - 0.12) / (high - 0.12)
    # (the cut waves by a finger's breadth)
    return (r ** 4 + y ** 4) ** 0.25 + 0.025 * math.sin(17 * q[0] + 3) * math.sin(19 * q[2] + 1)


def inside(q, H):
    # (the skirt goes a little into the soil: no bush hovers over its bed)
    return q[1] > -0.05 and skin(q, H) < 1


def way(p, H):
    """the way out of the cushion at a point"""
    e = 0.02
    n = np.array([skin(p + d * e, H) - skin(p - d * e, H) for d in np.eye(3)])
    return n / (np.linalg.norm(n) + 1e-9)


def cushion(p, d, length, H):
    """every shoot ends a hand's breadth under the cut, the stems from the stool deeper"""
    t, end = 0.0, 0.8 if math.hypot(p[0], p[2]) < 0.05 else 0.93
    while t < length and p[1] + d[1] * (t + 0.02) > 0.02 and skin(p + d * (t + 0.02), H) < end:
        t += 0.02
    return min(length, t)


RECIPE = {
    'trunk': dict(height=0.12, vary=0.13, radius=0.02, segs=2, hidden=True, lean=0.0, wiggle=0.0),
    'levels': [
        # the stems, from the stool out to all sides of the cushion
        # (most of the skin is on its sides)
        dict(n=62, span=(0.85, 0.99), angle=lambda f, r: 90 - 84 * f ** 1.8 + r.n(3), length=lambda f, p, r: 1.2, droop=-0.05, wiggle=0.3, segs=3,
             radius_per_m=0.011, rmin=0.004, tip=0.003, flex=0.35),
        # they part over and over near the surface
        dict(n=lambda p, r: max(5, int(p.length / 0.08)), span=(0.42, 0.98), angle=lambda f, r: 58 + r.n(12),
             length=lambda f, p, r: r.u(0.14, 0.26), droop=-0.05, wiggle=0.3, segs=2, radius_per_m=0.008, rmin=0.002, tip=0.0015, flex=0.3, min=0.04),
    ],
    'envelope': cushion,
    'leaf': dict(level=2, tips=[1], mode='radial', per_m=6.0, size=0.25, aspect=0.8, angle=74, tip_angle=62, way=way, shears=inside, face_rand=0.4, bend=0.1,
                 start=0.35, cells=['twig0', 'twig1'], tip_scale=0.95, flex=0.25, card_segs=1, clear=-0.08),
    'twig_r': 0.0062,
    'clump1': 0, 'clump2': 0, 'lod1_twigs': 4, 'lod2_every': 1, 'lod2_grow': 1.02, 'lod2_up': 0.7, 'clump_sway': 0.15,
    'canopy': dict(cell=0.055, soft=0.1, fill=0.55, reach=0.7, lift=0.3), 'inner_dark': 0.22, 'volume_normal': 0.72, 'ground_ao': 0.35,
}

BARK = smooth('#6a5a48', '#463a2f', '#857b69')

SPECIES = dict(id='tsutsuji', seed=101, variants=3, recipe=RECIPE, twigs={'twig0': twig, 'twig1': twig}, twig_ao=0.01, alpha_gain=1.3,
               bark_height=BARK[0], bark_colour=BARK[1], veil=0.008, impostor=None)

if __name__ == '__main__':
    K.run(SPECIES)

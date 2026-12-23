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
from barks import furrowed  # noqa: E402
from twigs import Twig, along, curve, srgb, unit  # noqa: E402

GREEN, LIGHT, WOOD, STALK = srgb('#476d25'), srgb('#83a541'), srgb('#6b6a3c'), srgb('#8d9a4c')
RED, OLD = srgb('#a8472c'), srgb('#b98f34')


def leaf(tw, rng, p, d, size, young=0.0):
    """a small stiff leaf on a long thin stalk; the light catches some of them full on"""
    stalk = curve(rng, p, d, size * rng.u(0.2, 0.32), 2, bend=(0, 0, 0.1))
    tw.stem(stalk, 0.0009, 0.0008, STALK, sides=3)
    k = 1 + rng.n(0.14)
    a, b = GREEN * k, LIGHT * k
    # new leaves lighter, a glint here and there; an old leaf turns red before it falls, at any time of the year
    f = min(1.0, max(0.0, young * rng.u(0.3, 1.0) + (0.45 if rng.u() < 0.14 else 0.0)))
    a, b = a + (LIGHT * 1.1 - a) * f, b + (srgb('#a9c35c') - b) * f
    if rng.u() < 0.012:
        a, b = (RED, OLD) if rng.u() < 0.6 else (OLD, OLD)
    tw.blade(stalk[-1], unit(stalk[-1] - stalk[-2]), np.array([rng.n(0.34), rng.n(0.34), 1.0]), size, size * rng.u(0.44, 0.52), a, b, shape='oval', fold=rng.u(0.05, 0.3),
             curl=rng.u(-0.05, 0.25), segs=6, thickness=0.6)


def tuft(tw, rng, pts, n, size):
    """leaves close together towards the end of a shoot, all round it"""
    for i in range(n):
        t = 0.15 + 0.85 * ((i + rng.u(0.2, 0.8)) / n) ** 0.7
        p, d = along(pts, min(t, 0.999))
        side = np.array([d[1], -d[0], 0]) * (1 if i % 2 else -1)
        ang = math.radians(76 - 50 * t ** 2 + rng.n(12))
        leaf(tw, rng, p + np.array([0, 0, 0.005 * (i % 4)]), d * math.cos(ang) + side * math.sin(ang) + np.array([0, 0, rng.n(0.2)]), size * rng.u(0.75, 1.12), young=0.75 * t ** 3)
    leaf(tw, rng, pts[-1], unit(pts[-1] - pts[-2]), size * 0.8, 0.8)


def twig(rng):
    """a bushy spray 0.75 m long, its many short shoots ending level with each other: the skin of a puff"""
    tw = Twig()
    main = curve(rng, (0, 0, 0), (rng.n(0.05), 1, 0), 0.63, 9, bend=(rng.u(-0.15, 0.15), 0, 0), wiggle=0.3)
    tw.stem(main, 0.0055, 0.002, WOOD)
    tuft(tw, rng, main, 22, 0.079)
    n = 15
    for i in range(n):
        t = 0.03 + 0.82 * (i + rng.u(0.2, 0.8)) / n
        p, d = along(main, t)
        side = np.array([d[1], -d[0], 0]) * (1 if i % 2 else -1)
        ang = math.radians(50 + rng.n(8))
        length = 0.31 * (1 - 0.5 * t) * rng.u(0.75, 1.1)
        sh = curve(rng, p, d * math.cos(ang) + side * math.sin(ang), length, 5, bend=d * 0.45, wiggle=0.35)
        tw.stem(sh, 0.0026, 0.0013, WOOD, sides=4)
        tuft(tw, rng, sh, max(6, int(length / 0.021)), 0.074)
    return tw.result(anchored=True)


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
    'trunk': dict(height=6.4, vary=0.07, radius=0.225, segs=11, sides=12, rep=3.3, taper=0.42, tip=0.045, lean=0.035, wiggle=0.04, flare=0.42, flare_h=0.45, collar=0.4),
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
    'leaf': dict(level=3, tips=[2], mode='radial', per_m=3.2, size=0.78, aspect=0.78, angle=46, rise=0.08, face_up=0.7, face_out=0.8, face_rand=0.45,
                 bend=0.22, start=0.2, cells=['twig0', 'twig1'], tip_scale=1.0, flex=0.25, clear=2.9, lone=(0.15, 0.36), afloat=0.1),
    'clump1': 2, 'clump2': 2, 'lod1_twigs': 2, 'lod1_grow': 0.92, 'lod2_every': 1, 'lod2_grow': 1.05, 'lod1_branch_r': 0.036, 'lod2_branch_r': 0.07,
    'clump_pick': 'full', 'clump_mirror': True, 'clump_trim': 14, 'limb_bark': True,
    'canopy': dict(cell=0.22, soft=0.36, fill=0.5), 'inner_dark': 0.2, 'volume_normal': 0.75,
}

BARK = furrowed('#4c4136', '#7a6d5d', '#938775')

SPECIES = dict(id='kusu', seed=91, variants=3, recipe=RECIPE, twigs={'twig0': twig, 'twig1': twig}, twig_ao=0.02, alpha_gain=1.25,
               bark_height=BARK[0], bark_colour=BARK[1], bark_relief=1.7, veil=0.008, impostor=(192, 256))

if __name__ == '__main__':
    K.run(SPECIES)

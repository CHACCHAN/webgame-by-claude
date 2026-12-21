"""
Grass (草): a piece of turf. Short tillers fill in at the foot of taller blades, with a few old straw-coloured
leaves and the occasional seed head. The different roots run across the card so neighbouring pieces knit together.

    blender --background --factory-startup --python kusa.py -- --out <file.glb> [--render <dir>]
"""
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402

import nature_kit as K  # noqa: E402
from barks import smooth  # noqa: E402
from twigs import Twig, curve, srgb  # noqa: E402

GREEN, TIP, DRY = srgb('#273719'), srgb('#7c8d4c'), srgb('#967a49')


def blade(tw, rng, base, length, outer):
    """An older blade bends away from the tuft. Follow the bend and twist in the baked normal."""
    side = -1 if rng.u() < 0.5 else 1
    lean = rng.u(0.10, 0.39) if outer else rng.u(0.01, 0.18)
    turn = rng.u(0.45, 1.18) if outer else rng.u(0.08, 0.51)
    t = np.linspace(0, 1, 10)
    angle = side * (lean + turn * t ** 1.6)
    tangent = np.column_stack([np.sin(angle), np.cos(angle), rng.n(0.12) - t * rng.u(0.03, 0.27)])
    spine = np.empty_like(tangent)
    spine[0] = base
    spine[1:] = base + np.cumsum(tangent[1:], axis=0) * (length / (len(t) - 1))
    across = np.column_stack([np.cos(angle), -np.sin(angle), np.zeros_like(t)])
    out = np.cross(across, tangent)
    roll = rng.n(0.25) + rng.n(0.35) * t
    width = rng.u(0.0052, 0.0088) * (1 - 0.995 * t ** 1.8)
    dry = outer and rng.u() < 0.26
    k = rng.u(0.65, 1.1)
    foot, tip = (DRY * 0.31, DRY) if dry else (GREEN, TIP)
    c = k * (foot + (tip - foot) * t[:, None])
    verts = np.arange(len(t) - 1)[:, None, None] * 2
    # Both halves meet on a fold, so the highlight turns partway across the blade.
    for s in (-1, 1):
        a = (roll + s * 0.19)[:, None]
        edge = across * np.cos(a) + out * np.sin(a)
        pts = np.stack([spine, spine + s * width[:, None] * edge], axis=1)
        normals = np.cross(edge[:, None], np.gradient(pts, axis=0))
        normals /= np.linalg.norm(normals, axis=2, keepdims=True)
        colours = np.empty((len(t), 2, 4))
        colours[:, 0, :3] = c * 1.08
        colours[:, 1, :3] = c * 0.92
        colours[:, :, 3] = 0.56 if dry else 0.92
        tris = verts + np.array([[0, 1, 3], [0, 3, 2]])
        tw._add(pts, normals, colours, tris if s > 0 else tris[:, :, ::-1])


def bunch(seed_heads):
    def twig(rng):
        tw = Twig()
        for i in range(7):
            x = (i - 3) * 0.037 + rng.n(0.006)
            tall = rng.u(0.23, 0.42) if 1 < i < 5 else rng.u(0.12, 0.27)
            for j in range(5):
                # The outer, older blades lie over, the new shoots grow straight up through them.
                outer = j < 2
                length = tall * (rng.u(0.42, 0.74) if outer else rng.u(0.67, 1.08))
                base = (x + rng.n(0.006), 0, rng.n(0.012))
                blade(tw, rng, base, length, outer)
        for i in range(seed_heads):
            # a stalk with a seed head above the blades
            st = curve(rng, (rng.n(0.035), 0, 0), (rng.n(0.1), 1, 0), rng.u(0.35, 0.4), 6, wiggle=0.1)
            tw.stem(st, 0.0026, 0.0019, DRY * 0.77, sides=5)
            tw.needles(rng, st[5:], 0.011, 0.0035, DRY, DRY * 1.2, spacing=0.004, lean=19, flat=0.6, thickness=0.72)
        arrays, width, length = tw.result()
        # Keep the roots at the bottom of the cell even for a wide spray of leaves.
        scale = length * 0.65 / width
        arrays[0][:, 0] *= scale
        normals = arrays[1]
        normals[:, 0] /= scale
        normals /= np.linalg.norm(normals, axis=1, keepdims=True)
        return arrays, length * 0.65, length

    return twig


RECIPE = {
    # no stem: the "branches" are stubs at the root that only say which way each bunch leans
    'trunk': dict(height=0.06, vary=0.0, radius=0.01, segs=2, hidden=True, lean=0.0, wiggle=0.0),
    'levels': [
        dict(n=5, span=(0.9, 0.99), angle=lambda f, r: r.u(8, 37), length=lambda f, p, r: 0.03, segs=1, radius_per_m=0.01, rmin=0.001, tip=0.001,
             flex=0.0, min=0.01),
    ],
    'leaf': dict(level=9, tips=[1], mode='fan', face='up', size=0.44, aspect=1.18, roll=12, bend=0.23, card_segs=3, cells=['twig0', 'twig1'], flex=0.48),
    'clump1': 0, 'clump2': 0, 'lod1_twigs': 2, 'lod2_every': 1, 'lod2_grow': 1.05, 'clump_sway': 0.4,
    'inner_dark': 0.72, 'volume_normal': 0.24, 'normal_up': 0.11, 'ground_ao': 0.7,
}

BARK = smooth('#6a6a58', '#4a4a3c', '#8a8a70')

SPECIES = dict(id='kusa', seed=71, variants=3, recipe=RECIPE, twigs={'twig0': bunch(0), 'twig1': bunch(1)}, twig_ao=0.016, alpha_gain=1.35,
               bark_height=BARK[0], bark_colour=BARK[1], impostor=None)

if __name__ == '__main__':
    K.run(SPECIES)

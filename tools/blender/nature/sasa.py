"""
Bamboo grass (笹, Sasa veitchii, kumazasa): knee-high thickets on the slopes and under the trees. Thin canes, each
with a hand of broad leaves at its top; the leaves' edges dry to a pale margin.

    blender --background --factory-startup --python sasa.py -- --out <file.glb> [--render <dir>]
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

GREEN, TIP, MARGIN, CANE = srgb('#2d501f'), srgb('#597933'), srgb('#a09965'), srgb('#676d35')


def leaf(tw, rng, p, d, length, old):
    """A tapered blade with a raised midrib. Only part of an older leaf dries along its edge."""
    side = np.array([d[1], -d[0], 0])
    t = np.linspace(0, 1, 11)[:, None]
    x = np.array([-1, -0.86, -0.35, -0.07, 0, 0.07, 0.35, 0.86, 1])
    half = length * rng.u(0.09, 0.124) * (0.04 + np.sin(np.pi * t ** 0.73) ** 0.82)
    roll = rng.n(0.29) + rng.n(0.52) * t
    bow = rng.n(0.11) * t * (1 - t) + rng.n(0.125) * t ** 3
    spine = p + length * (d * t + side * bow)
    pts = spine[:, None] + side * (x * half * np.cos(roll))[..., None]
    pts[:, :, 2] += length * (rng.n(0.07) * t - rng.u(0.04, 0.19) * t ** 2)
    pts[:, :, 2] += half * (x * np.sin(roll) + 0.13 * np.abs(x) + 0.04 * (x == 0))
    normals = np.cross(np.gradient(pts, axis=1), np.gradient(pts, axis=0))
    normals /= np.linalg.norm(normals, axis=2, keepdims=True)
    green = GREEN + (TIP - GREEN) * t
    c = green[:, None] * (1 + 0.26 * (x == 0) + 0.08 * x)[None, :, None]
    if old:
        dry = np.clip((t - rng.u(0.12, 0.64)) * 2.5, 0, 1)
        edge = dry * (np.abs(x) == 1) * (0.83 + x * rng.n(0.15))
        c += (MARGIN - c) * np.clip(edge, 0, 1)[..., None]
    colour = np.empty((*c.shape[:2], 4))
    colour[:, :, :3] = c * rng.u(0.72, 1.12)
    colour[:, :, 3] = 0.76 if old else 0.94
    w = len(x)
    quads = np.arange((len(t) - 1) * w).reshape(-1, w)[:, :-1]
    tris = quads[:, :, None, None] + np.array([[0, 1, w + 1], [0, w + 1, w]])
    tw._add(pts, normals, colour, tris)


def hand(rng):
    """Alternate blades partway up the shoot and a younger folded tip."""
    tw = Twig()
    main = curve(rng, (0, 0, 0), (rng.n(0.04), 1, 0), 0.21, 8, bend=(rng.n(0.16), 0, 0), wiggle=0.05)
    tw.stem(main, 0.0036, 0.0018, CANE, sides=5)
    angles = (-77, 64, -53, 45, -26, 28, -6) if rng.u() < 0.5 else (68, -57, 52, -44, 34, -26, 13, -5)
    for i, a in enumerate(angles):
        p, d = along(main, min(0.999, 0.24 + 0.76 * i / (len(angles) - 1) + rng.n(0.025)))
        ang = math.radians(a + rng.n(7))
        ld = d * math.cos(ang) + np.array([d[1], -d[0], 0]) * math.sin(ang)
        leaf(tw, rng, p, ld, rng.u(0.135, 0.213), i < 5 and rng.u() < 0.76)
    arrays, _, length = tw.result()
    # Centre the stem on the card's attachment and keep it at the bottom of the cell.
    pos, normals = arrays[:2]
    pos[:, 0] -= pos[:5, 0].mean()
    scale = 0.318 * length / np.abs(pos[:, 0]).max()
    pos[:, 0] *= scale
    normals[:, 0] /= scale
    normals /= np.linalg.norm(normals, axis=1, keepdims=True)
    return arrays, 0.66 * length, length


RECIPE = {
    'trunk': dict(height=0.06, vary=0.0, radius=0.01, segs=2, hidden=True, lean=0.0, wiggle=0.0),
    'levels': [
        # the canes
        dict(n=12, span=(0.9, 0.99), angle=lambda f, r: r.u(4, 38), length=lambda f, p, r: r.u(0.35, 0.72), droop=0.25, wiggle=0.2, segs=3,
             radius_per_m=0.006, rmin=0.003, tip=0.002, flex=0.7, min=0.1),
    ],
    'leaf': dict(level=1, mode='radial', per_m=3.0, size=0.395, aspect=1.0, angle=55, rise=0.2, face_up=1.0, face_out=0.5, face_rand=0.5, bend=0.25,
                 start=0.45, cells=['twig0', 'twig1'], tip_scale=1.1, flex=0.3),
    'twig_r': 0.002,
    'clump1': 0, 'clump2': 0, 'lod1_twigs': 3, 'lod2_every': 1, 'lod2_grow': 1.1, 'clump_sway': 0.6,
    'inner_dark': 0.55, 'volume_normal': 0.52, 'normal_up': 0.28, 'ground_ao': 0.4,
}

BARK = smooth('#7a8048', '#5a6034', '#9a9a70')

SPECIES = dict(id='sasa', seed=83, variants=3, recipe=RECIPE, twigs={'twig0': hand, 'twig1': hand}, twig_ao=0.01, alpha_gain=1.3,
               bark_height=BARK[0], bark_colour=BARK[1], impostor=None)

if __name__ == '__main__':
    K.run(SPECIES)

"""
Nissan Silvia spec-R (S15): panels cut out of an implicit surface (surfkit, panelkit), the rest fitted
into and onto them (fitkit, skinkit). No outside model, no photo pixels; docs/ASSETS.md lists what was measured where.

  blender -t 4 --background --factory-startup --python tools/blender/cars/s15.py -- --out <file.glb> [--parts <dir>]

Modules: s15_surface (the surfaces and lines), s15_panels (the skin), s15_details (lamps, openings, glass, mirrors), s15_running
(wheels, brakes, liners, underside), s15_cabin (what is seen through the glass). The GLB's contract: render/CarModel.ts.
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import numpy as np  # noqa: E402

import fitkit as fk  # noqa: E402
import nextkit as NK  # noqa: E402
import s15_cabin  # noqa: E402
import s15_details as D  # noqa: E402
import s15_panels as P  # noqa: E402
import s15_running  # noqa: E402
from fitkit import grid_uv, rgb, smooth  # noqa: E402
from nextkit import core, grey, round_lens  # noqa: E402

LOOKS = {
    'lamp_dark': ('#26282b', 0.28, 0.5), 'c_stop': ('#3a0508', 0.25, 0.0),
}


def amber():
    """the turn signal's field: fine prisms, a round reflector glowing through its middle"""
    U, V = grid_uv(320, 80)
    a, b = (U * 60) % 1.0 - 0.5, (V * 13) % 1.0 - 0.5
    r = np.hypot((U - .58) * 3.5, V - .48)
    glow = .85 + .20 * np.exp(-(r / .42)**2) + .12 * np.exp(-((r - .36) / .08)**2)
    glow *= .70 + .30 * smooth(0, .095, np.minimum(V, 1 - V))
    line = 0.16 * np.maximum(smooth(0.30, 0.5, np.abs(a)), smooth(0.30, 0.5, np.abs(b)))
    col = rgb('#ff5906') * (glow * (1 - line))[..., None]
    orm = np.stack([np.ones_like(U), np.full_like(U, 0.14), np.zeros_like(U)], -1).astype(np.float32)
    return np.clip(col, 0, 1).astype(np.float32), 0.14, 0.0, orm, fk._normal((0.5 - a * a - b * b) * 0.00052, 0.280 / 320)


def pictures(trim):
    trim.region('core', *core())
    trim.region('lens_fog', *round_lens(16, '#d3d7d8'))
    trim.region('lens_blink', *round_lens(12, '#c9ccc9', bulb='#c07a26'))
    trim.region('lens_amber', *amber())


def lamps():
    """what the game lights: the high beam's facets (lower half) with the projector's lens (upper half); the tail's red field over D.RED_BOX"""
    U, V = grid_uv(256, 256)
    rng = np.random.default_rng(15)
    f = rng.uniform(0.62, 1.0, (4, 9))
    face = f[np.minimum((V * 2 * 4).astype(int), 3), (U * 9).astype(int) % 9] * (0.80 + 0.20 * np.cos(2 * math.pi * U * 9)) * (0.34 + 0.30 * np.exp(-((U - 0.5) / 0.22) ** 2))
    x, y = U * 2 - 1, (V - 0.75) * 4
    r = np.hypot(x, y)
    ball = (0.26 + 0.74 * np.exp(-(x * x * 0.8 + (y - 0.12) ** 2 * 1.3) / 0.30) + 0.18 * np.exp(-((x + 0.45) ** 2 + (y - 0.50) ** 2) / 0.03)) * (1 - 0.75 * smooth(0.78, 1.0, r))
    lens = np.where((V < 0.5)[..., None], grey(face), np.clip(ball, 0, 1)[..., None] * np.array([0.92, 0.97, 1.0]))
    U, V = grid_uv(512, 128)
    (x0, y0), (x1, y1) = D.RED_BOX
    x, y = x0 + (x1 - x0) * U, y0 + (y1 - y0) * V
    field = np.zeros_like(U)
    for cx in 0.4975 + 0.0293 * np.arange(4):                                # twelve small mirrors beside the reversing lamp
        for cy in 0.7355 + 0.0213 * np.arange(3):
            field = np.maximum(field, (1 - smooth(0.0085, 0.0125, np.abs(x - cx))) * (1 - smooth(0.0060, 0.0095, np.abs(y - cy))))
    glow = np.exp(-((x - 0.672) / 0.055) ** 2 - ((y - 0.752) / 0.045) ** 2)
    mesh = np.cos(2 * math.pi * x / 0.0040) * np.cos(2 * math.pi * y / 0.0040)
    # The twelve facets sit in one red chamber, above a rolled bottom edge.
    rim = .72 + .28 * smooth(0., .11, np.minimum(V, 1 - V))
    a = np.clip((.69 + .19 * field + .27 * glow) * (1 + .095 * mesh) * rim, 0, 1)
    tail = np.clip(np.array([.885, .018, .039]) * a[..., None] + np.array([.065, .008, .004]) * (field * a)[..., None], 0, 1)
    return lens.astype(np.float32), tail.astype(np.float32)


PARTS = {**P.PARTS, **D.PARTS, **s15_running.PARTS, **s15_cabin.PARTS}           # (the panels with openings are made by s15_details)

CAR = NK.Car('s15', '#f5cf30', {'fl': (0.740, 1.2625), 'fr': (-0.740, 1.2625), 'rl': (0.735, -1.2625), 'rr': (-0.735, -1.2625)}, 0.3100, P.lines, PARTS, lamps, s15_running.looks,
             looks=LOOKS, pictures=pictures, lettering=lambda: NK.lettered(D.LETTERING))

if __name__ == '__main__':
    NK.main(CAR)

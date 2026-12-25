"""
Mazda RX-7 (FD3S, the last series, 1998-12 … 2002-08), the remodelled one: panels cut out of an implicit surface (surfkit,
panelkit), the rest fitted into and onto them (fitkit, skinkit). No outside model, no photo pixels; docs/ASSETS.md lists what
was measured where.

  blender -t 4 --background --factory-startup --python tools/blender/cars/shiden_next.py -- --out <file.glb> [--parts <dir>]

Modules: shiden_surface (the surfaces and lines), shiden_panels (the skin), shiden_fittings (lamps, pop-up lamps, openings,
rear wing, glass, mirrors), shiden_running (wheels, brakes, liners, underside), shiden_cabin (what is seen through the glass).
The GLB's contract: render/CarModel.ts. (shiden.py and the other shiden_* modules build the present model.)
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import numpy as np  # noqa: E402

import car_common as CC  # noqa: E402
import fitkit as fk  # noqa: E402
import nextkit as NK  # noqa: E402
import shiden_cabin  # noqa: E402
import shiden_fittings as F  # noqa: E402
import shiden_panels as P  # noqa: E402
import shiden_running  # noqa: E402
import shiden_surface as S  # noqa: E402
from fitkit import grid_uv, rgb, smooth  # noqa: E402

LOOKS = {
    'lamp_dark': ('#101113', 0.30, 0.2), 'tail_black': ('#0b0c0d', 0.22, 0.0), 'lamp_window': ('#cfd2cf', 0.30, 0.0), 'lens_ball_amber': ('#c06a14', 0.14, 0.0),
    'badge': ('#cdd0d3', 0.42, 0.45),                                      # satin: a mirror's strokes show nothing but the dark road
    'gloss_black': ('#0c0d0e', 0.16, 0.0),
    'c_panel': ('#1a1b1d', 0.35, 0.30), 'c_cloth': ('#1b1c1f', 0.96, 0.0), 'c_cloth2': ('#26272b', 0.96, 0.0), 'c_lining': ('#3a3b3d', 0.98, 0.0),
}


def pictures(trim):
    trim.region('core', *NK.core())
    trim.region('lens_fog', *NK.round_lens(16, '#d3d7d8'))
    trim.region('lens_amber', *NK.round_lens(20, '#d8790f', bulb='#8a4206', waves=0.0007))
    trim.region('lens_indicator', *NK.prisms('#c05a0c', across=26, glow=0.5))
    trim.region('reverse', *fk.ribbed(192, 72, 22, 3, '#c9cccb'))
    trim.region('rear_red', *fk.ribbed(320, 20, 60, 1, '#6a080d', metal=0.0))


def position_lamp():
    """the clear round lamp in the nose: a plain dished mirror round the bulb's cap, the sky's edge in it"""
    U, V = grid_uv(224, 224)
    x, y = U * 2 - 1, V * 2 - 1
    r = np.hypot(x, y)
    t = np.arctan2(y, x)
    v = 0.36 + 0.34 * smooth(0.30, 0.75, r) - 0.24 * smooth(0.80, 0.98, r) + 0.20 * smooth(-0.1, 0.5, y) * (1 - smooth(0.55, 0.80, r)) - 0.26 * np.exp(-((r - 0.40) / 0.09) ** 2)
    v = v + 0.16 * np.cos(2 * t + 0.4) * smooth(0.35, 0.7, r) + 0.07 * np.cos(5 * t) * smooth(0.5, 0.8, r)
    return np.clip(v, 0.03, 1)[..., None] * np.array([0.95, 0.98, 1.0])


def tail_lens(colour):
    """a round lens of the tail: fine rings round the middle, small prisms, brighter before the bulb, a dark rim"""
    U, V = grid_uv(256, 256)
    x, y = U * 2 - 1, V * 2 - 1
    r = np.hypot(x, y)
    ring = 0.5 + 0.5 * np.cos(r * 2 * math.pi * 13)
    a, b = (U * 26) % 1.0 - 0.5, (V * 26) % 1.0 - 0.5
    grid = np.maximum(smooth(0.30, 0.5, np.abs(a)), smooth(0.30, 0.5, np.abs(b)))
    glow = 0.42 + 0.46 * np.exp(-(r / 0.46) ** 2) + 0.10 * np.exp(-(((x + 0.3) ** 2 + (y - 0.35) ** 2) / 0.10))
    v = glow * np.where(r < 0.58, 0.80 + 0.20 * ring, 1 - 0.22 * grid) * (1 - 0.45 * np.exp(-((r - 0.58) / 0.018) ** 2)) * (1 - 0.70 * smooth(0.90, 1.0, r))
    return rgb(colour) * v[..., None]


def lamps():
    """what the game lights besides the pop-up lamps: the clear lamp in the nose; the tail's two red round lenses"""
    red = tail_lens('#a80d12')
    return np.clip(position_lamp(), 0, 1).astype(np.float32), np.clip(np.hstack([red, red[:, ::-1]]), 0, 1).astype(np.float32)


def sealed_beam():
    """the pop-up lamp, 187 x 114 mm: a glass with upright flutes over a rectangular bowl, wide pillows in its middle band"""
    U, V = grid_uv(288, 176)
    x, y = (U * 2 - 1) * 1.62, V * 2 - 1
    r = np.hypot(x, y)
    f = np.random.default_rng(13).uniform(0.68, 1.0, (3, 28))
    band = np.where(np.abs(y + 0.04) < 0.34, 1, np.where(y > 0, 2, 0))
    n = np.where(band == 1, 14, 28)
    a = (U * n) % 1.0 - 0.5
    cell = f[band, (U * n).astype(int) % 28]
    bowl = 0.32 + 0.58 * np.exp(-((r - 0.12) / 0.66) ** 2) + 0.12 * np.exp(-((r - 1.05) / 0.14) ** 2)
    rim = np.maximum(np.abs(U * 2 - 1) ** 9, np.abs(y) ** 8)
    v = cell * bowl * (1 - 0.36 * smooth(0.28, 0.5, np.abs(a))) * (1 - 0.55 * smooth(0.55, 1.0, rim)) * (1 - 0.32 * (1 - smooth(0.0, 0.02, np.abs(np.abs(y + 0.04) - 0.34))))
    return (np.clip(v, 0, 1)[..., None] * np.array([0.95, 0.98, 1.0])).astype(np.float32)


def materials(m, material):
    m['popup_lens'] = material('popup_lens', '#e6ebef', 0.10, 0.35, CC.new_image('popup_map', sealed_beam()), emissive='#fff4e0')


PARTS = {**P.PARTS, **F.PARTS, **shiden_running.PARTS, **shiden_cabin.PARTS}     # (the panels with openings are made by shiden_fittings)
PARTS.pop('lid')                                                                  # (it belongs to the pop-up lamps)
HINGE = (F.HINGE[0], F.HINGE[1] + S.LIFT, F.HINGE[2])

CAR = NK.Car('shiden', '#f5c400', {'fl': (0.730, 1.2125), 'fr': (-0.730, 1.2125), 'rl': (0.730, -1.2125), 'rr': (-0.730, -1.2125)}, shiden_running.WHEEL_Y, P.lines, PARTS, lamps, shiden_running.looks,
             plate=NK.PLATE, lift=S.LIFT, looks=LOOKS, pictures=pictures, live=('popup_lens',), materials=materials,
             pivots={'popup_l': HINGE, 'popup_r': (-HINGE[0], *HINGE[1:])}, extras={'popup_l': {'popupClosed': F.CLOSED}, 'popup_r': {'popupClosed': F.CLOSED}})

if __name__ == '__main__':
    NK.main(CAR)

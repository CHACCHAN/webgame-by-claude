"""
Toyota Supra RZ (JZA80), the remodelled one: panels cut out of an implicit surface (surfkit, panelkit), the rest fitted into and
onto them (fitkit, skinkit). No outside model, no photo pixels; docs/ASSETS.md lists what was measured where.

  blender -t 4 --background --factory-startup --python tools/blender/cars/supra_next.py -- --out <file.glb> [--parts <dir>]

Modules: supra_surface (the surfaces and lines), supra_panels (the skin), supra_fittings (lamps, openings, glass, rear wing,
mirrors), supra_running (wheels, brakes, liners, underside), supra_cabin (what is seen through the glass). The GLB's contract:
render/CarModel.ts. (supra.py and the other supra_* modules build the present model.)
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import numpy as np  # noqa: E402

import fitkit as fk  # noqa: E402
import nextkit as NK  # noqa: E402
import supra_cabin  # noqa: E402
import supra_fittings as F  # noqa: E402
import supra_panels as P  # noqa: E402
import supra_running  # noqa: E402
import supra_surface as S  # noqa: E402
from fitkit import grid_uv, rgb, smooth  # noqa: E402

LOOKS = {
    'lamp_dark': ('#26282b', 0.28, 0.5), 'lamp_base': ('#4e5154', 0.34, 0.45), 'lens_ball': ('#15181b', 0.06, 0.0), 'lamp_window': ('#cfd2cf', 0.30, 0.0),
    'badge': ('#cdd0d3', 0.42, 0.45),                                        # satin: a mirror's strokes show nothing but the night's black sky
}


def flutes():
    """the slanted flutes on the headlamp cover's inside, 12 cm long, 20 mm high: they run out into points at their lower ends"""
    n = 21
    U, V = grid_uv(384, 64)
    t = (U * n + (1 - V) * 1.3) % 1.0
    tooth = V > 0.10 + 0.42 * np.abs(t - 0.5) * 2
    k = np.where(tooth, 0.42 + 0.50 * t, 0.62) * (1 - 0.35 * smooth(0.90, 1.0, V))
    k = np.where(tooth & (t < 0.10), 0.26, k)
    orm = np.stack([np.ones_like(U), np.full_like(U, 0.20), np.full_like(U, 0.70)], -1).astype(np.float32)
    return NK.grey(k * 0.92), 0.20, 0.70, orm, fk._normal(np.where(tooth, t, 0.5) * 0.0016, 0.120 / 384)


def indicator():
    """the turn signal in the bumper: upright ribs, the bulb's amber over its inner two thirds, clear beyond"""
    U, V = grid_uv(288, 96)
    a = (U * 36) % 1.0 - 0.5
    k = smooth(0.58, 0.70, U)[..., None]
    col = rgb('#c06a12') * (1 - k) + rgb('#b9bdbb') * k
    glow = 0.62 + 0.38 * np.exp(-((U - 0.34) / 0.22) ** 2 - ((V - 0.5) / 0.55) ** 2)
    col = col * (glow * (1 - 0.30 * smooth(0.30, 0.5, np.abs(a))) * (1 - 0.35 * smooth(0.40, 0.5, np.abs(V - 0.5))))[..., None]
    orm = np.stack([np.ones_like(U), np.full_like(U, 0.12), np.zeros_like(U)], -1).astype(np.float32)
    return np.clip(col, 0, 1).astype(np.float32), 0.12, 0.0, orm, fk._normal((0.25 - a * a) * 0.0012, 0.147 / 288)


def pictures(trim):
    trim.region('core', *NK.core())
    trim.region('lamp_flutes', *flutes())
    trim.region('lens_indicator', *indicator())
    trim.region('lens_amber', *NK.prisms('#c2610d', 28))
    trim.region('lens_clear', *NK.prisms('#cfd3d2', 28, glow=0.35, metal=0.3))


def lamps():
    """what the game lights: the inner lamp's bowl behind upright flutes (lower half) with the projector's ball (upper half); one round red lens"""
    U, V = grid_uv(256, 256)
    x, y = U * 2 - 1, (V - 0.25) * 4
    r = np.hypot(x, y)
    rng = np.random.default_rng(80)
    f = rng.uniform(0.60, 1.0, (5, 22))
    rib = np.abs((U * 22) % 1.0 - 0.5)
    bowl = f[np.minimum((V * 2 * 5).astype(int) % 5, 4), (U * 22).astype(int) % 22] * (1 - 0.40 * smooth(0.28, 0.5, rib)) * (0.40 + 0.42 * np.exp(-((r - 0.15) / 0.50) ** 2)) * (1 - 0.45 * smooth(0.88, 1.0, r))
    y = (V - 0.75) * 4
    r = np.hypot(x, y)
    ball = (0.10 + 0.22 * np.exp(-(x * x * 0.8 + (y - 0.10) ** 2 * 1.2) / 0.35) + 0.50 * np.exp(-((x + 0.38) ** 2 + (y - 0.46) ** 2) / 0.025) + 0.26 * smooth(0.55, 0.86, y) * (1 - smooth(0.86, 0.98, r))) * (1 - 0.7 * smooth(0.86, 1.0, r))
    lens = np.where((V < 0.5)[..., None], NK.grey(bowl), np.clip(ball, 0, 1)[..., None] * np.array([0.90, 0.96, 1.0]))
    red, *_ = NK.prisms('#8d0a10', 30, 256, glow=0.45)
    return lens.astype(np.float32), red


PARTS = {**P.PARTS, **F.PARTS, **supra_running.PARTS, **supra_cabin.PARTS}       # (the panels with openings are made by supra_fittings)

CAR = NK.Car('supra', '#eeeeee', {'fl': (0.760, 1.275), 'fr': (-0.760, 1.275), 'rl': (0.7625, -1.275), 'rr': (-0.7625, -1.275)}, 0.3180, P.lines, PARTS, lamps, supra_running.looks,
             plate=NK.PLATE, lift=S.LIFT, pitch=S.PITCH, looks=LOOKS, pictures=pictures, own=('lens_clear',))

if __name__ == '__main__':
    NK.main(CAR)

"""
Subaru Impreza WRX STI (GDB, 2002-11 … 2003-09): panels cut out of an implicit surface (surfkit,
panelkit), the rest fitted into and onto them (fitkit, skinkit). No outside model, no photo pixels; docs/ASSETS.md lists what
was measured where.

  blender -t 4 --background --factory-startup --python tools/blender/cars/raijin.py -- --out <file.glb> [--parts <dir>]

Modules: raijin_surface (the surfaces and lines), raijin_panels (the skin), raijin_fittings (lamps, openings, bonnet scoop,
rear wing, glass, mirrors), raijin_running (wheels, brakes, liners, underside), raijin_cabin (what is seen through the glass).
The GLB's contract: render/CarModel.ts.
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import numpy as np  # noqa: E402

import fitkit as fk  # noqa: E402
import nextkit as NK  # noqa: E402
import raijin_cabin  # noqa: E402
import raijin_fittings as F  # noqa: E402
import raijin_panels as P  # noqa: E402
import raijin_running  # noqa: E402
import raijin_surface as S  # noqa: E402
import surfkit as sk  # noqa: E402
from fitkit import grid_uv, rgb, smooth  # noqa: E402

LOOKS = {
    'lamp_dark': ('#26282b', 0.28, 0.5), 'lamp_window': ('#cfd2cf', 0.30, 0.0), 'lens_ball_clear': ('#dfe5e8', 0.08, 0.2), 'lens_ball_amber': ('#f38018', 0.14, 0.0),
    'lamp_clear': ('#5a0a0e', 0.16, 0.0),                                  # the high stop lamp (rearOptics.ts reads this name on this car as a stop lamp)
    'badge_blue': ('#14306f', 0.18, 0.1),
    'c_panel': ('#85878a', 0.42, 0.50), 'c_cloth': ('#1b1c1f', 0.96, 0.0), 'c_cloth2': ('#27478c', 0.96, 0.0), 'c_lining': ('#7b7c79', 0.98, 0.0),
}


def indicator():
    """the amber field in the headlamp: fine upright ribs over a mirror, brighter round the bulb, whose ring shows"""
    U, V = grid_uv(256, 136)
    a = (U * 40) % 1.0 - 0.5
    wave = 0.5 + 0.5 * np.sin(2 * math.pi * (U * 3.1 + V * 1.3)) * np.sin(2 * math.pi * (V * 1.7 - U * 0.8) + 1.0)
    e = np.hypot((U - 0.60) * 1.88, V - 0.58)
    glow = 0.60 + 0.16 * wave + 0.34 * np.exp(-(e / 0.30) ** 2) - 0.22 * np.exp(-((e - 0.20) / 0.022) ** 2)
    col = rgb('#e07c12') * np.clip(glow * (1 - 0.12 * smooth(0.30, 0.5, np.abs(a))), 0, 1.15)[..., None]
    orm = np.stack([np.ones_like(U), np.full_like(U, 0.12), np.full_like(U, 0.15)], -1).astype(np.float32)
    return np.clip(col, 0, 1).astype(np.float32), 0.12, 0.15, orm, fk._normal((0.25 - a * a) * 0.0006, 0.163 / 256)


def pictures(trim):
    trim.region('core', *NK.core())
    trim.region('lens_amber', *indicator())


def lamps():
    """what the game lights: the headlamp's fluted bowl (lower half) with the inner lens (upper half); the tail's red field with its round lens and the clear chamber"""
    U, V = grid_uv(256, 256)
    # the bowl: upright flutes of a mirror; each shows a bright streak at a place of its own, broken once or twice on its way up, and is dark beside it
    x, y = U * 2 - 1, (V - 0.25) * 4
    r = np.hypot(x * 1.05, y)
    rng = np.random.default_rng(31)
    n = 17
    i, a = np.minimum((U * n).astype(int), n - 1), (U * n) % 1.0 - 0.5
    cut_ = np.sort(rng.uniform(0.12, 0.90, (n, 2)), 1)
    v = V * 2
    j = (v > cut_[i, 0]).astype(int) + (v > cut_[i, 1]).astype(int)
    at, wide, amp, low = rng.uniform(-0.22, 0.22, (n, 3)), rng.uniform(0.16, 0.34, (n, 3)), rng.uniform(0.34, 1.0, (n, 3)), rng.uniform(0.10, 0.34, (n, 3))
    bowl = low[i, j] + amp[i, j] * 0.72 * np.exp(-((a - at[i, j]) / wide[i, j]) ** 2)
    bowl = bowl * (1 - 0.45 * smooth(0.42, 0.5, np.abs(a))) * (0.70 + 0.36 * np.exp(-((r - 0.42) / 0.40) ** 2)) * (1 - 0.60 * np.exp(-(r / 0.13) ** 2))
    x = U * 2 - 1
    y = (V - 0.75) * 4
    r = np.hypot(x, y)
    ball = (0.14 + 0.30 * np.exp(-(x * x * 0.8 + (y - 0.10) ** 2 * 1.2) / 0.35) + 0.46 * np.exp(-((x + 0.38) ** 2 + (y - 0.46) ** 2) / 0.030) + 0.26 * smooth(0.55, 0.86, y) * (1 - smooth(0.86, 0.98, r))) * (1 - 0.65 * smooth(0.86, 1.0, r))
    head = np.where((V < 0.5)[..., None], NK.grey(bowl), np.clip(ball, 0, 1)[..., None] * np.array([0.92, 0.97, 1.0]))

    U, V = grid_uv(768, 384)                                               # (metres along the lamp and up: raijin_fittings.lens_uv)
    s, h = U * 0.545 - 0.225, 0.150 - (1 - V) * 0.265
    along = lambda x: np.interp(x, F._o[:, 0], F._l) - F.ALONG0
    X, Y = np.interp(s + F.ALONG0, F._l, F._o[:, 0]), h + 0.7720
    d = sk.Poly(np.array(F.WHITE)).sd(X.ravel(), Y.ravel(), 0.6).reshape(X.shape)
    clear = 1 - smooth(-0.0012, 0.0006, d)
    # the red field: small prisms, brighter in front of its bulb, dark lines where its chambers part
    a, b = (s / 0.0036) % 1.0 - 0.5, (h / 0.0036) % 1.0 - 0.5
    line = 0.17 * np.maximum(smooth(0.28, 0.5, np.abs(a)), smooth(0.28, 0.5, np.abs(b)))
    glow = 0.76 + 0.20 * np.exp(-((s - 0.020) / 0.085) ** 2 - ((h + 0.020) / 0.040) ** 2) + 0.16 * np.exp(-((s - 0.170) / 0.060) ** 2 - ((h + 0.010) / 0.060) ** 2)
    red = glow * (1 - line)
    (cx, cy), rb = F.BRAKE
    q = np.hypot(s - along(cx), h - (cy - 0.7720)) / rb                    # the round lens: rings, a bright middle, a dark rim
    ring = 0.5 + 0.5 * np.cos(q * 2 * math.pi * 11)
    lens = (.69 + .31 * np.exp(-(q / .48) ** 2)) * (.87 + .13 * ring)
    red = np.where(q < 1, lens, red) * (1 - 0.39 * np.exp(-((q - 1.0) / 0.035) ** 2))
    tail = np.stack([0.98 * red, 0.018 * red + 0.012 * red ** 3, 0.044 * red], -1)
    # the clear chamber: two mirrors round their bulbs, faint upright facets
    m = np.zeros_like(s)
    for (bx, by), _ in F.BULBS:
        e = np.hypot((s - along(bx)) * 0.9, (h - (by - 0.7720)) * 1.1)
        m = np.maximum(m, 0.34 * np.exp(-(e / 0.016) ** 2) + 0.30 * np.exp(-((e - 0.030) / 0.010) ** 2))
    g = np.random.default_rng(12).uniform(0.86, 1.0, 64)[np.clip((s / 0.0085 + 26).astype(int), 0, 63)]
    # Bright silver floor under the two clear windows. The side facing a
    # filament shows an extra, narrower reflection in each vertical flute.
    ribs = (.5 + .5 * np.cos(s * (2 * math.pi / .0065)))**4
    white = (.70 + m + .15*ribs) * g * (1 - .48 * smooth(-.005, 0., d))
    tail = tail * (1 - clear[..., None]) + np.stack([white, white, white * 0.99], -1) * clear[..., None]
    return np.clip(head, 0, 1).astype(np.float32), np.clip(tail, 0, 1).astype(np.float32)


PARTS = {**P.PARTS, **F.PARTS, **raijin_running.PARTS, **raijin_cabin.PARTS}    # (the panels with openings are made by raijin_fittings)

CAR = NK.Car('raijin', '#1d4fa8', {'fl': (0.7425, 1.2625), 'fr': (-0.7425, 1.2625), 'rl': (0.7400, -1.2625), 'rr': (-0.7400, -1.2625)}, 0.3200, P.lines, PARTS, lamps, raijin_running.looks,
             lift=S.LIFT, looks=LOOKS, pictures=pictures)

if __name__ == '__main__':
    NK.main(CAR)

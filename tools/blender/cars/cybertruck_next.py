"""
Tesla Cybertruck, the remodelled one: flat sheets cut from the planes measured before (fitdata/cybertruck) along the real joints
(panelkit), everything else built onto them in facets (fitkit, skinkit). No outside model, no photo pixels; docs/ASSETS.md lists
what was measured where.

  blender -t 4 --background --factory-startup --python tools/blender/cars/cybertruck_next.py -- --out <file.glb> [--parts <dir>]

Modules: cybertruck_surface (the planes and where they meet), cybertruck_panels (the steel), cybertruck_fittings (light bar, lamps,
bumpers, flares, glass, bed cover, tail, mirrors, wiper), cybertruck_running (wheels, tyres, brakes, wheel houses, underside),
cybertruck_cabin (what is seen through the glass). The GLB's contract: render/CarModel.ts. (cybertruck.py and the other
cybertruck_* modules build the present model.)
"""
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import numpy as np  # noqa: E402

import cybertruck_cabin  # noqa: E402
import cybertruck_fittings as F  # noqa: E402
import cybertruck_panels as P  # noqa: E402
import cybertruck_running  # noqa: E402
import cybertruck_surface as S  # noqa: E402
import nextkit as NK  # noqa: E402
from fitkit import grid_uv, rgb, smooth  # noqa: E402

LOOKS = {
    'clad': ('#1f2022', 0.74, 0.0), 'gloss_black': ('#08090a', 0.12, 0.0), 'u_seal': ('#060607', 0.92, 0.0),
    'indicator': ('#6e4213', 0.24, 0.0), 'lens_ruby': ('#4a0709', 0.18, 0.0), 'reflector': ('#6a0a0c', 0.16, 0.0), 'reverse': ('#aeb6bd', 0.16, 0.10),
    'vault': ('#17181a', 0.62, 0.0), 'vault_seam': ('#0b0b0c', 0.80, 0.0), 'vault_trim': ('#1c1d1f', 0.60, 0.0),
    'c_liner': ('#141517', 0.95, 0.0), 'c_dash': ('#26282b', 0.85, 0.0), 'c_pale': ('#a3a3a0', 0.62, 0.0), 'c_seat': ('#3f4144', 0.70, 0.0), 'c_seat2': ('#4c4e51', 0.74, 0.0),
}


def lamps():
    """what the game lights. Headlight: the milky bar (left half), the lit cells of the lower lamps (right half). Tail: rearOptics' truckBar"""
    U, V = grid_uv(512, 64)
    bar = rgb('#e2e7f2') * (0.90 + 0.10 * np.sin(np.pi * V))[..., None]
    x, y = np.clip((U - 0.5) * 2, 0, 1) * 6, V
    c = np.abs(x - np.floor(x) - 0.5) * 2                                   # six cells: dark frames, a bright field that falls off to its edges
    cell = (1 - smooth(0.74, 0.90, c)) * (1 - smooth(0.70, 0.95, np.abs(y - 0.5) * 2)) * (0.78 + 0.22 * np.exp(-((x - np.floor(x) - 0.42) / 0.16) ** 2))
    low = rgb('#1e2125') * (1 - cell)[..., None] + rgb('#dfe4ea') * cell[..., None]
    head = np.where((U < 0.5)[..., None], bar, low)
    U, V = grid_uv(1024, 64)
    a = np.abs(U - 0.25) / 0.25                                             # the line over the tailgate: bright over the middle, dimmer outside
    k = (1 - smooth(0.34, 0.42, np.abs(V - 0.5)))[..., None]
    line = rgb('#0c0404') * (1 - k) + np.where((a < 0.405)[..., None], np.array([56, 9, 7]) / 255, np.array([30, 6, 5]) / 255) * k
    u = np.clip((U - 0.5) * 2, 0, 1)
    band = lambda t, a, b, s=0.02: smooth(a - s, a + s, t) * (1 - smooth(b - s, b + s, t))
    side = band(u, 0.05, 0.95)
    up, down = (band(V, 0.71, 0.93) * side)[..., None], (band(V, 0.06, 0.65) * side)[..., None]
    corner = rgb('#0e0404') * (1 - up - down) + np.array([58, 11, 8]) / 255 * up + np.array([62, 12, 9]) / 255 * down
    tail = np.where((U < 0.5)[..., None], line, corner)
    return head.astype(np.float32), np.clip(tail, 0, 1).astype(np.float32)


PARTS = {**P.PARTS, **F.PARTS, **cybertruck_running.PARTS, **cybertruck_cabin.PARTS}

CAR = NK.Car('cybertruck', '#b9bdc0', cybertruck_running.WHEELS, cybertruck_running.WHEEL_Y, P.lines, PARTS, lamps, cybertruck_running.looks, looks=LOOKS, lift=S.LIFT, bend=S.true, disc=dict(drilled=False, slotted=False), plate=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'textures', 'r34', 'plate.png'))

if __name__ == '__main__':
    NK.main(CAR)

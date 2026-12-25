"""
Xiaomi SU7 Max, the remodelled one: panels cut out of one fair sheet that was laid through lines traced in the photographs (meshkit,
panelkit), the rest fitted into and onto them (fitkit, skinkit). No outside model, no photo pixels; docs/ASSETS.md lists what
was measured where.

  blender -t 4 --background --factory-startup --python tools/blender/cars/su7_next.py -- --out <file.glb> [--parts <dir>]

Modules: su7_surface (the sheet and the lines), su7_panels (the skin), su7_fittings (lamps, mouth, glass, mirrors, sills),
su7_tail (tail lamp, valance, outlets), su7_running (wheels, brakes, liners, underside), su7_cabin (what is seen through the
glass). The GLB's contract: render/CarModel.ts. (su7.py and the other su7_* modules build the present model.)
"""
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import numpy as np  # noqa: E402

import nextkit as NK  # noqa: E402
import su7_cabin  # noqa: E402
import su7_fittings as F  # noqa: E402
import su7_panels as P  # noqa: E402
import su7_running  # noqa: E402
import su7_tail as TL  # noqa: E402
import surfkit as sk  # noqa: E402
from fitkit import grid_uv, rgb, smooth  # noqa: E402

LOOKS = {
    'gloss_black': ('#08090a', 0.10, 0.0), 'u_seal': ('#060607', 0.92, 0.0), 'badge': ('#d9dbde', 0.18, 0.85), 'badge_red': ('#9c1219', 0.28, 0.2), 'lamp_bronze': ('#5a5650', 0.42, 0.70),
    'reflector': ('#6a0a0c', 0.16, 0.0), 'reverse': ('#aeb6bd', 0.16, 0.10), 'lens_seal': ('#0a0a0b', 0.40, 0.0),
    'c_liner': ('#141517', 0.95, 0.0), 'c_dash': ('#24272b', 0.78, 0.0), 'c_pale': ('#8f8f8c', 0.62, 0.0), 'c_seat': ('#96948f', 0.62, 0.0), 'c_seat2': ('#7d7b77', 0.68, 0.0),
}


def lamps():
    """what the game lights: below plain white (the light guide) and half as bright (the wedges), above them the projectors' faces; the tail's light guide"""
    U, V = grid_uv(256, 256)
    (u0, v0), (u1, v1) = F.EYE
    x, y = (U - u0) / (u1 - u0) * 2 - 1, (V - v0) / (v1 - v0) * 2 - 1
    r = (np.abs(x) ** 4 + np.abs(y) ** 4) ** 0.25                           # a square lens: a dark rim, a bright middle, a bright corner
    eye = (0.14 + 0.72 * np.exp(-(x * x * 1.1 + (y + 0.15) ** 2 * 1.8) / 0.45) + 0.18 * np.exp(-((x + 0.45) ** 2 + (y - 0.45) ** 2) / 0.02)) * (1 - 0.85 * smooth(0.78, 0.96, r))
    plain = np.where(U < 0.5, 0.96, 0.44)
    head = np.where((V < 0.5)[..., None], NK.grey(plain), np.clip(eye, 0, 1)[..., None] * np.array([0.93, 0.97, 1.0]))
    # ---- the tail: u from tip to tip, v from the lamp's lower edge to its upper one
    L = P.lines()
    low, up = sk.resample(L['lamp_low'], 0.010), sk.resample(L['lamp_up'], 0.004)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(low, axis=0), axis=1))]
    high = np.sqrt(((low[:, None] - up[None]) ** 2).sum(-1)).min(1)
    U, V = grid_uv(1536, 128)
    at = np.interp(np.abs(U - 0.5), (0, 0.25, 0.4960), (0, TL.KINK, TL.LENGTH))
    H = np.interp(at / TL.LENGTH * s[-1], s, high)
    h = V * H                                                              # metres over the lower edge
    band = lambda a, b, soft=0.0016: smooth(a - soft, a + soft, h) * (1 - smooth(b - soft, b + soft, h))
    k = smooth(TL.KINK - 0.02, TL.KINK + 0.12, at)
    foot = band(0.0180, 0.0460 - 0.0135 * k)                                # the straight guide, slimmer where the ring begins
    ring = band(np.maximum(H - 0.0260, 0.018), H - 0.0110) * smooth(TL.KINK - 0.05, TL.KINK - 0.01, at)
    lit = np.maximum(foot, ring) * (1 - smooth(TL.LENGTH - 0.050, TL.LENGTH - 0.030, at))
    grain = 0.90 + 0.10 * np.cos(h / 0.0042 * 2 * np.pi)                    # the guide's fine level lines
    lines = 0.10 * band(0.0495, 0.0512, 0.0006) + 0.10 * band(0.0545, 0.0562, 0.0006)
    t = np.clip(lit * grain + lines * (at < TL.KINK), 0, 1)[..., None]
    halo = (0.10 * np.exp(-np.maximum(np.abs(h - 0.5 * H) - 0.22 * H, 0) / 0.010))[..., None]
    tail = rgb('#16080a') * (1 - t) + rgb('#ff3524') * np.maximum(t, halo * (1 - t) * 0.6)
    return head.astype(np.float32), np.clip(tail, 0, 1).astype(np.float32)


PARTS = {**P.PARTS, **F.PARTS, **TL.PARTS, **su7_running.PARTS, **su7_cabin.PARTS}

CAR = NK.Car('su7', '#35b6cf', su7_running.WHEELS, su7_running.WHEEL_Y, P.lines, PARTS, lamps, su7_running.looks, looks=LOOKS, disc=dict(drilled=True, slotted=False), plate=NK.PLATE)

if __name__ == '__main__':
    NK.main(CAR)

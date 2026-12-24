"""
Yangwang U9, the remodelled one: panels cut out of fair sheets that were laid through lines traced in the photographs (meshkit,
panelkit), the rest fitted into and onto them (fitkit, skinkit). No outside model, no photo pixels; docs/ASSETS.md lists what
was measured where.

  blender -t 4 --background --factory-startup --python tools/blender/cars/u9_next.py -- --out <file.glb> [--parts <dir>]

Modules: u9_surface (the sheets and lines), u9_panels (the skin), u9_fittings (lamps, openings, glass, mirrors, the flank's
black parts), u9_tail (buttresses, engine cover, wing, tail lamp, diffuser), u9_running (wheels, brakes, liners, underside),
u9_cabin (what is seen through the glass). The GLB's contract: render/CarModel.ts. (u9.py and the other u9_* modules build
the present model.)
"""
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import numpy as np  # noqa: E402

import car_common as CC  # noqa: E402
import nextkit as NK  # noqa: E402
import u9_cabin  # noqa: E402
import u9_fittings as F  # noqa: E402
import u9_panels as P  # noqa: E402
import u9_running  # noqa: E402
import u9_tail as TL  # noqa: E402
from fitkit import grid_uv, rgb, smooth  # noqa: E402

LOOKS = {
    'gloss_black': ('#08090a', 0.10, 0.0), 'u_seal': ('#060607', 0.92, 0.0), 'trim_silver': ('#b9bcc0', 0.26, 0.90), 'cowl_grey': ('#6f7377', 0.50, 0.10), 'badge': ('#d9dbde', 0.18, 0.85), 'badge_red': ('#8e1016', 0.30, 0.10),
    'u9_reflex': ('#4a0508', 0.14, 0.0), 'u9_fog': ('#3a0406', 0.12, 0.0), 'rib_clear': ('#b9bec1', 0.12, 0.35),
    'c_liner': ('#17181a', 0.95, 0.0), 'c_dash_pale': ('#6d736e', 0.80, 0.0), 'c_seat': ('#1b2420', 0.60, 0.0), 'c_seat2': ('#59605b', 0.66, 0.0), 'c_belt': ('#8f1216', 0.70, 0.0),
}


def twill(n=160, tows=10):
    """carbon cloth, two over two: ten tows of 4 mm across the picture's 40 mm, light along one way, dark along the other"""
    U, V = grid_uv(n, n)
    i, j = np.floor(U * tows).astype(int), np.floor(V * tows).astype(int)
    over = ((i + j) % 4) < 2                                                # (wraps round at ten tows: 10 is not a multiple of 4, so the step is laid over both ways)
    a, b = (U * tows) % 1.0 - 0.5, (V * tows) % 1.0 - 0.5
    across = np.where(over, a, b)
    along = np.where(over, b, a)
    k = np.where(over, 1.0, 0.55) * (1 - 1.1 * across ** 2) * (1 - 0.35 * np.abs(along))
    return NK.grey(0.062 + 0.110 * k)


def materials(m, material):
    m['carbon'] = material('carbon', '#141517', 0.24, 0.35, CC.new_image('carbon_map', twill(tows=12)))
    m['lightstrip'] = material('lightstrip', '#3a0506', 0.25, emissive='#ff2010')


def lamps():
    """what the game lights: plain white for the guide lines with the four projectors' faces above it; the tail's upright lines over their long one"""
    U, V = grid_uv(256, 256)
    (u0, v0), (u1, v1) = F.EYE
    x, y = (U - u0) / (u1 - u0) * 2 - 1, (V - v0) / (v1 - v0) * 2 - 1
    r = (np.abs(x) ** 4 + np.abs(y) ** 4) ** 0.25                           # a projector's square lens: a dark rim, a bright middle, the light's cut across it
    eye = (0.16 + 0.74 * np.exp(-(x * x * 0.9 + (y + 0.10) ** 2 * 2.2) / 0.42) + 0.20 * np.exp(-((x + 0.45) ** 2 + (y - 0.45) ** 2) / 0.02)) * (1 - 0.85 * smooth(0.78, 0.96, r))
    head = np.where((V < 0.5)[..., None], NK.grey(np.full_like(U, 0.96)), np.clip(eye, 0, 1)[..., None] * np.array([0.93, 0.97, 1.0]))
    # ---- the tail: u along the deck's edge from the middle, v from the lens' foot up
    w, h = 1536, 128
    U, V = grid_uv(w, h)
    s = (U - 0.004) / 0.992 * TL.LENGTH                                    # metres from the middle
    up = V * 0.106                                                         # metres over the foot
    v = lambda a: a * 0.106
    d = np.full_like(U, 9.0)
    for q in TL.DASHES:
        lean = 0.0073 * np.clip((v(0.906) - up) / v(0.55), 0, 1)
        d = np.minimum(d, np.hypot(np.maximum(np.abs(s - q - lean) - 0.0016, 0), np.maximum(np.maximum(v(0.358) - up, up - v(0.906)), 0)))
    y = np.abs(up - v(0.226))
    run = np.minimum(np.hypot(np.maximum(np.maximum(0.066 - s, s - 0.700), 0), np.maximum(y - 0.0022, 0)), np.hypot(np.maximum(np.maximum(0.722 - s, s - TL.LENGTH), 0), np.maximum(y - 0.0022, 0)))
    rise = np.hypot(np.maximum(np.abs(s - 0.0575) - 0.0018, 0), np.maximum(np.maximum(v(0.30) - up, up - v(0.90)), 0))
    a = np.clip((s - 0.0575) / 0.0085, 0, 1)                                 # the round corner between the riser and the long line
    bend = np.where((s > 0.054) & (s < 0.0665) & (up < v(0.31)), np.maximum(np.abs(np.hypot(s - 0.0665, up - v(0.226) - 0.0085) - 0.0087) - 0.0020, 0), 9.0)
    line = lambda e, soft: 1 - smooth(0.0, soft, e)
    lit = np.maximum(line(d, 0.0011), np.maximum(line(run, 0.0012), np.maximum(line(rise, 0.0012), line(bend, 0.0012))))
    halo = 0.16 * np.exp(-np.minimum(d, np.minimum(run, rise)) / 0.0045)
    p = (np.abs((s * 110) % 1.0 - 0.5) + np.abs((up * 110) % 1.0 - 0.5))   # the black field's small pyramids
    field = 0.030 + 0.020 * p
    t = np.clip(lit + halo * (1 - lit), 0, 1)[..., None]
    tail = rgb('#120304') * (field / 0.045)[..., None] * (1 - t) + rgb('#ff3a26') * t
    tail = np.where((s < 0.041)[..., None], rgb('#060607'), tail)
    del a
    return head.astype(np.float32), np.clip(tail, 0, 1).astype(np.float32)


PARTS = {**P.PARTS, **F.PARTS, **TL.PARTS, **u9_running.PARTS, **u9_cabin.PARTS}       # (the panels with openings are made by u9_fittings)

CAR = NK.Car('u9', '#9e1a2a', u9_running.WHEELS, u9_running.WHEEL_Y, P.lines, PARTS, lamps, u9_running.looks, looks=LOOKS, disc=dict(drilled=True, slotted=False), live=('carbon', 'lightstrip'), materials=materials)

if __name__ == '__main__':
    NK.main(CAR)

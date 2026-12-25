"""
Toyota Sprinter Trueno 3-door GT-APEX (AE86, the late version of 1985–87), the remodelled one: panels cut out of an implicit
surface (surfkit, panelkit), the rest fitted into and onto them (fitkit, skinkit). No outside model, no photo pixels;
docs/ASSETS.md lists what was measured where.

  blender -t 4 --background --factory-startup --python tools/blender/cars/hayate_next.py -- --out <file.glb> [--parts <dir>]

Modules: hayate_surface (the surfaces and lines), hayate_panels (the skin), hayate_fittings (bumpers, lamps with the pop-up pods,
openings, glass, mirrors), hayate_running (wheels, brakes, liners, underside), hayate_cabin (what is seen through the glass). The
GLB's contract: render/CarModel.ts. (hayate.py and the other hayate_* modules build the present model.)
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import numpy as np  # noqa: E402

import car_common as CC  # noqa: E402
import fitkit as fk  # noqa: E402
import hayate_cabin  # noqa: E402
import hayate_fittings as F  # noqa: E402
import hayate_panels as P  # noqa: E402
import hayate_running  # noqa: E402
import hayate_surface as S  # noqa: E402
import nextkit as NK  # noqa: E402
import panelkit as pk  # noqa: E402
import surfkit as sk  # noqa: E402
from fitkit import grid_uv, rgb, smooth  # noqa: E402

LOOKS = {'bumper_black': ('#101113', 0.60, 0.0), 'badge_white': ('#dcdcd8', 0.38, 0.0)}


def look(U, colour, rough, metal, height, step):
    orm = np.stack([np.ones_like(U), np.full_like(U, rough), np.full_like(U, metal)], -1).astype(np.float32)
    return np.clip(colour, 0, 1).astype(np.float32), rough, metal, orm, fk._normal(height, step)


def squares(U, V, nx, ny, depth=0.24):
    """small square prisms: (how bright, their relief)"""
    a, b = (U * nx) % 1.0 - 0.5, (V * ny) % 1.0 - 0.5
    return 1 - depth * np.maximum(smooth(0.30, 0.5, np.abs(a)), smooth(0.30, 0.5, np.abs(b))), ((0.25 - a * a) + (0.25 - b * b)) * 0.0010


def indicator():
    """the turn signal in the bumper, 185 x 65 mm: deep amber, two cells of small squares, brighter before each bulb"""
    U, V = grid_uv(288, 96)
    k, h = squares(U, V, 44, 15)
    glow = 0.50 + 0.50 * np.exp(-((np.abs(U - 0.5) - 0.25) / 0.17) ** 2 - ((V - 0.5) / 0.60) ** 2)
    seam = 1 - 0.55 * (1 - smooth(0.004, 0.010, np.abs(U - 0.5)))
    return look(U, rgb('#cf6410') * (glow * k * seam)[..., None], 0.12, 0.0, h, 0.185 / 288)


def corner():
    """the lamp on the flank, 215 x 55 mm: its front third smoky and clear, the rest a dark amber"""
    U, V = grid_uv(288, 80)
    k, h = squares(U, V, 52, 14)
    a = (U * 52) % 1.0 - 0.5
    t = smooth(0.335, 0.345, U)[..., None]
    col = rgb('#4b4e51') * (1 - 0.40 * smooth(0.30, 0.5, np.abs(a)))[..., None] * (1 - t) + rgb('#5e2a08') * k[..., None] * t
    return look(U, col * (1 - 0.5 * (1 - smooth(0.004, 0.012, np.abs(U - 0.34))))[..., None], 0.14, 0.0, h, 0.215 / 288)


def smoked():
    """the brown see-through panel over the raised lamp"""
    U, V = grid_uv(192, 96)
    k, h = squares(U, V, 60, 26, 0.16)
    return look(U, rgb('#2b211a') * (k * (0.75 + 0.55 * V))[..., None], 0.16, 0.0, h * 0.5, 0.2 / 192)


def garnish():
    """the red band over the lamps, from the car's middle outwards: fine dark lines near its edges, one darker cell"""
    U, V = grid_uv(512, 64)
    k, h = squares(U, V, 180, 11, 0.20)
    line = 1 - 0.80 * (1 - smooth(0.012, 0.030, np.abs(V - 0.90))) - 0.60 * (1 - smooth(0.012, 0.030, np.abs(V - 0.10)))
    cell = 1 - 0.42 * smooth(0.634, 0.640, U) * (1 - smooth(0.715, 0.721, U))
    return look(U, rgb('#7a0c12') * (k * line * cell * (0.86 + 0.14 * V))[..., None], 0.12, 0.0, h, 0.76 / 512)


def reversing():
    """the clear cell at the lamp's inner end: upright ribs before a mirror"""
    U, V = grid_uv(96, 128)
    a = (U * 15) % 1.0 - 0.5
    glow = 0.55 + 0.45 * np.exp(-((U - 0.5) / 0.45) ** 2 - ((V - 0.5) / 0.50) ** 2)
    return look(U, rgb('#c2c5c4') * (glow * (1 - 0.42 * smooth(0.26, 0.5, np.abs(a))))[..., None], 0.12, 0.25, (0.25 - a * a) * 0.0013, 0.072 / 96)


def amber():
    """the tail's turn signal round the corner, its upper quarter smoked"""
    U, V = grid_uv(224, 128)
    k, h = squares(U, V, 48, 23)
    glow = 0.62 + 0.38 * np.exp(-((U - 0.36) / 0.30) ** 2 - ((V - 0.40) / 0.45) ** 2)
    t = smooth(0.735, 0.750, V)[..., None]
    return look(U, rgb('#b8540d') * (glow * k)[..., None] * (1 - t) + rgb('#4a2a12') * k[..., None] * t, 0.12, 0.0, h, 0.205 / 224)


def pictures(trim):
    trim.region('core', *NK.core())
    trim.region('lens_indicator', *indicator())
    trim.region('lens_corner', *corner())
    trim.region('lens_smoke', *smoked())
    trim.region('lens_band', *garnish())
    trim.region('lens_clear', *reversing())
    trim.region('lens_amber', *amber())


def lamps():
    """what the game lights besides the pop-up lamps: the side lamps in the bumper (left half) and the dark red cells of the tail"""
    U, V = grid_uv(256, 128)
    u = np.clip(U * 2, 0, 1)
    a = (u * 34) % 1.0 - 0.5
    side = (0.34 + 0.52 * np.exp(-((u - 0.34) / 0.26) ** 2 - ((V - 0.5) / 0.55) ** 2)) * (1 - 0.40 * smooth(0.26, 0.5, np.abs(a)))
    U, V = grid_uv(256, 128)
    k, _ = squares(U, V, 62, 23)
    glow = 0.58 + 0.42 * np.exp(-((np.abs(U - 0.5) - 0.24) / 0.20) ** 2 - ((V - 0.40) / 0.42) ** 2)
    t = smooth(0.735, 0.750, V)[..., None]
    red = rgb('#8f0b10') * (glow * k)[..., None] * (1 - t) + rgb('#34090c') * k[..., None] * t
    return NK.grey(side), np.clip(red, 0, 1).astype(np.float32)


def sealed_beam():
    """the pop-up lamp, 201 x 143 mm: a glass with upright flutes over a rectangular bowl, wide pillows in its middle band"""
    U, V = grid_uv(256, 192)
    x, y = (U * 2 - 1) * 1.40, V * 2 - 1
    r = np.hypot(x, y)
    rng = np.random.default_rng(86)
    f = rng.uniform(0.66, 1.0, (3, 30))
    band = np.where(np.abs(y + 0.05) < 0.30, 1, np.where(y > 0, 2, 0))
    n = np.where(band == 1, 15, 30)
    a = (U * n) % 1.0 - 0.5
    cell = f[band, (U * n).astype(int) % 30]
    bowl = 0.34 + 0.56 * np.exp(-((r - 0.10) / 0.62) ** 2) + 0.12 * np.exp(-((r - 0.95) / 0.12) ** 2)
    edge = np.maximum(np.abs(U * 2 - 1) ** 8, np.abs(y) ** 8)
    v = cell * bowl * (1 - 0.38 * smooth(0.28, 0.5, np.abs(a))) * (1 - 0.55 * smooth(0.55, 1.0, edge)) * (1 - 0.35 * (1 - smooth(0.0, 0.02, np.abs(np.abs(y + 0.05) - 0.30))))
    return (np.clip(v, 0, 1)[..., None] * np.array([0.95, 0.98, 1.0])).astype(np.float32)


def materials(m, material):
    m['accent'] = material('accent', '#17181a', 0.40, 0.10, coat=0.7)          # the gloss black under the two-tone's edge
    pk.paint_material(m['accent'], CAR.seams)
    m['popup_lens'] = material('popup_lens', '#e6ebef', 0.10, 0.35, CC.new_image('popup_map', sealed_beam()), emissive='#fff4e0')


INK = (0.075, 0.080, 0.092)


def lettering():
    """what is written on the tail in dark grey: at (0, 0) APEX TWIN CAM 16, over it TOYOTA and SPRINTER, on top TRUENO in outlines"""
    out = NK.lettered([
        ('APEX', (0.0, 0.0, 0.46, 0.27), INK, dict(height=0.74, spacing=1.02, shear=0.26, wide=1.18)),
        ('TWIN CAM 16', (0.44, 0.02, 1.0, 0.205), INK, dict(height=0.66, spacing=1.0, shear=0.26)),
        ('TOYOTA', (0.0, 0.455, 0.56, 0.61), INK, dict(height=0.80, spacing=1.0, shear=0.20, wide=1.25)),
        ('SPRINTER', (0.0, 0.30, 0.56, 0.44), INK, dict(height=0.72, spacing=1.0, shear=0.20, wide=1.18)),
    ])
    h, n, _ = out.shape
    x0, y0, x1, y1, w, t = 0.0, 0.64, 0.86, 1.0, 0.1960, 0.0520               # its box in the picture, its size on the car
    j, i = np.mgrid[int(round(y0 * h)):h, 0:int(round(x1 * n))]
    k = 3                                                                      # samples each way in a pixel
    q = np.stack([((i[..., None] + (np.arange(k * k) % k + 0.5) / k) / (x1 * n) - 0.5) * w, ((j[..., None] + (np.arange(k * k) // k + 0.5) / k - y0 * h) / (h - y0 * h) - 0.5) * t], -1)
    q[..., 0] -= q[..., 1] * 0.20                                              # the letters lean
    d = np.full(q.shape[:-1], 1.0)
    for o in F.word('TRUENO', 0.1800, 0.0385):
        d = np.minimum(d, sk.Poly(np.asarray(o)[:, :2]).sd(q[..., 0].ravel(), q[..., 1].ravel(), 1.0).reshape(q.shape[:-1]))
    a = (np.abs(d - 0.00140) < 0.00135).mean(-1)[..., None]                    # (just outside: the joints of a letter's pieces do not show)
    out[j, i] = out[j, i] * (1 - a) + np.asarray(INK) * a
    return out


PARTS = {**P.PARTS, **F.PARTS, **hayate_running.PARTS, **hayate_cabin.PARTS}     # (the panels with openings are made by hayate_fittings)
HINGE = (F.HINGE[0], F.HINGE[1] + S.LIFT, F.HINGE[2])

CAR = NK.Car('hayate', '#e8e6e1', {'fl': (0.678, 1.200), 'fr': (-0.678, 1.200), 'rl': (0.673, -1.200), 'rr': (-0.673, -1.200)}, 0.3000, P.lines, PARTS, lamps, hayate_running.looks,
             plate=NK.PLATE, lift=S.LIFT, looks=LOOKS, pictures=pictures, live=('accent', 'popup_lens'), materials=materials, lettering=lettering,
             pivots={'popup_l': HINGE, 'popup_r': (-HINGE[0], *HINGE[1:])}, extras={'popup_l': {'popupClosed': F.CLOSED}, 'popup_r': {'popupClosed': F.CLOSED}},
             own=('lens_indicator', 'lens_corner', 'lens_smoke', 'lens_band', 'lens_clear', 'lens_amber'))

if __name__ == '__main__':
    NK.main(CAR)

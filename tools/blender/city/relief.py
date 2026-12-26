"""
What sticks out of Shinjuku's houses: units and their pipes, rails, meters, stairs, tanks, washing (`relief_kit.py` says how a
part is made and baked). All our own; no maker's name on anything.

  blender -b --factory-startup -P tools/blender/city/relief.py -- --out <dir> [--samples 24] [--only ac,duct] [--again ac,duct]
  (--again: only these parts' pictures anew, laid into those which lie in <dir>: right as long as no face changed its size)
  blender … -- --out <dir> --only hose,fan --look [--samples 32]
  (--look: no bake; the fine models in a row and, if <dir> holds these parts' pictures, the plain ones with them under it → <dir>/fine.png, plain.png)
  → <dir>/relief.bin, colour.png, surface.png; then `node frontend/tools/city/relief-pictures.cjs <dir>` makes the game's files.
"""
import math
import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from relief_kit import BOTH, CUT, LIT, SIZE, SWAY, TINT, GLASS, Mat, Part, bake, build_hi, clear, curve, look, pack, pictures, rot, unit, write  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
opt = lambda k, d=None: args[args.index(k) + 1] if k in args else d
OUT, ONLY = opt('--out', '/tmp/relief'), opt('--only')
sin, cos, pi = math.sin, math.cos, math.pi
clear()

# ------------------------------------------------------------------------------------------------------- materials
M = {}


def mat(key, *a, **k):
    M[key] = Mat(key, *a, **k)
    return M[key]


CASE = mat('case', '#e9e7e0', 0.42, tint=1, vary=0.05, dirt=0.75, run=0.4, grain=0.05, scale=700)
CASE2 = mat('case2', '#dcdad3', 0.5, tint=1, vary=0.06, dirt=0.9, run=0.5)
PVC = mat('pvc', '#e6e4dd', 0.46, tint=1, vary=0.07, dirt=0.6, run=0.55, grain=0.04, scale=500)
STEEL = mat('steel', '#e4e4e2', 0.5, tint=1, vary=0.08, dirt=0.6, run=0.35, rust=0.42, wear=0.35, grain=0.08, scale=400)
ALU = mat('alu', '#e2e2e0', 0.36, tint=1, vary=0.05, dirt=0.55, run=0.25, grain=0.03, scale=900, fibre=(0.03, 1, 1))
ZINC = mat('zinc', '#a3a7a8', 0.46, vary=0.16, dirt=0.6, run=0.3, rust=0.3, grain=0.06, scale=300)
RUSTY = mat('rusty', '#8d8f8e', 0.55, vary=0.16, dirt=0.7, run=0.4, rust=0.62, grain=0.1, scale=300)
INOX = mat('inox', '#c4c6c6', 0.3, metal=1, vary=0.08, dirt=0.5, run=0.45, grain=0.03, scale=600, fibre=(0.02, 1, 1))
DARK = mat('dark', '#17191a', 0.6, vary=0.1, dirt=0.3, run=0.1)
RUBBER = mat('rubber', '#232323', 0.82, vary=0.12, dirt=0.4, run=0.1)
CABLE = mat('cable', '#1b1c1d', 0.62, vary=0.15, dirt=0.35, run=0.1)
FINS = mat('fins', '#8f9292', 0.5, vary=0.1, dirt=0.8, run=0.2)
TAPE = mat('tape', '#d8d3c4', 0.62, tint=1, vary=0.12, dirt=0.7, run=0.6, spots=0.25, grain=0.15, scale=160)
GREYPVC = mat('greypvc', '#8d9293', 0.52, vary=0.08, dirt=0.6, run=0.4)
BLADE = mat('blade', '#5e6365', 0.5, vary=0.08, dirt=0.5, run=0.0)
GLASSY = mat('glassy', '#141a1d', 0.12, vary=0.05, dirt=0.3, run=0.15)
FROST = mat('frost', '#c9d4d3', 0.28, tint=1, vary=0.05, dirt=0.35, run=0.45)
BOARD = mat('board', '#d9d7ce', 0.72, tint=1, vary=0.06, dirt=0.6, run=0.5, spots=0.12, grain=0.1, scale=300)
FRP = mat('frp', '#d5d6cd', 0.42, vary=0.07, dirt=0.75, run=0.75, spots=0.15, grain=0.1, scale=250)
PAINT = mat('paint', '#e6e5df', 0.45, tint=1, vary=0.06, dirt=0.7, run=0.5, rust=0.3, wear=0.25, grain=0.12, scale=220)
CLOTH = mat('cloth', '#f1f0ec', 0.92, tint=1, vary=0.05, dirt=0.12, run=0.0, grain=0.25, scale=900)
WHITE = mat('white', '#e8e8e4', 0.5, vary=0.04, dirt=0.4, run=0.2)
CERAMIC = mat('ceramic', '#e2ded2', 0.22, vary=0.05, dirt=0.5, run=0.3)
TILE = mat('rooftile', '#e6e4e0', 0.42, tint=1, vary=0.2, dirt=0.7, run=0.5, spots=0.25, grain=0.2, scale=180)
WOOD = mat('wood', '#e0d6c8', 0.62, tint=1, vary=0.14, dirt=0.6, run=0.4, grain=0.35, scale=120, fibre=(1, 0.05, 1))
RED = mat('red', '#a3271c', 0.5, vary=0.06, dirt=0.5, run=0.3)
BRASS = mat('brass', '#8a6a35', 0.4, metal=1, vary=0.1, dirt=0.6, run=0.2)
LENS = mat('lens', '#e9e0cc', 0.4, vary=0.02, dirt=0.15, run=0.0)
OPAL = mat('opal', '#f0efea', 0.4, tint=1, vary=0.02, dirt=0.15, run=0.0)
CREAM = mat('cream', '#cfc9b2', 0.48, vary=0.07, dirt=0.7, run=0.6, rust=0.3, wear=0.2, grain=0.1, scale=240)
MESHM = mat('meshm', '#6d7274', 0.55, vary=0.08, dirt=0.5, run=0.1)
POLY = mat('poly', '#6b5a48', 0.25, vary=0.1, dirt=0.4, run=0.4)


# ------------------------------------------------------------------------------------------------- shapes used often

def grille(p, x, y, z, R, mat_=DARK, wires=15, spokes=8, r=0.0016, curl=0.5, deep=0.1, blades=3):
    """a fan behind its wires, in a face at z"""
    p.hlathe([(R + 0.012, 0.001), (R + 0.01, 0.006), (R, 0.004), (R - 0.004, -0.01), (R - 0.008, -deep), (0.0, -deep)], DARK, (x, y, z), 'z', 48)
    for b in range(blades):
        a0 = 2 * pi * b / blades + 0.4
        p.hsheet(lambda s, t: (x + (0.05 + t * (R - 0.03)) * cos(a0 + (s - 0.5) * (1.55 - 0.2 * t) + t * 0.5), y + (0.05 + t * (R - 0.03)) * sin(a0 + (s - 0.5) * (1.55 - 0.2 * t) + t * 0.5), z - 0.035 - s * 0.05), 14, 8, BLADE)
    p.hlathe([(0.058, -0.06), (0.056, -0.022), (0.03, -0.014), (0, -0.013)], BLADE, (x, y, z), 'z', 24)
    for k in range(1, wires + 1):
        p.hring((x, y, z + 0.004), R * k / wires, r, mat_, 'z', 48, 6)
    for k in range(spokes):
        a = 2 * pi * k / spokes
        p.htube([(x + q * R * cos(a + curl * q), y + q * R * sin(a + curl * q), z + 0.006) for q in np.linspace(0.12, 1.0, 9)], r * 1.5, mat_, 6)
    p.hlathe([(0.052, 0.002), (0.05, 0.009), (0.03, 0.011), (0, 0.011)], mat_, (x, y, z), 'z', 24)


def louvres(p, c, w, h, n, mat_, back=DARK, deep=0.012, z=None, lean=0.6):
    x, y, z = c
    p.hbox((x, y, z - deep - 0.004), (w, h, 0.004), back, 0)
    for k in range(n):
        yy = y - h / 2 + (k + 0.5) * h / n
        p.hbox((x, yy, z - deep / 2), (w, 0.0022, deep * 1.25), mat_, 0, rot(math.degrees(lean)))


def screw(p, x, y, z, r=0.0045, m=ZINC):
    p.hlathe([(r, 0), (r, 0.0018), (r * 0.6, 0.003), (0, 0.003)], m, (x, y, z), 'z', 10)


# ------------------------------------------------------------------------------------------------------------ parts

def ac():
    """the outdoor unit of one room's air conditioner; its back is at z = 0, it stands on y = 0"""
    p = Part('ac', far=150)
    W, H, D, b = 0.78, 0.545, 0.285, 0.028
    y = b + H / 2
    p.hbox((0, y, D / 2), (W, H, D), CASE, 0.012)
    p.hbox((0, b + H - 0.004, D / 2), (W + 0.012, 0.026, D + 0.012), CASE, 0.008)
    fx, R = -0.115, 0.222
    # the mouth: the casing steps in round it
    p.hlathe([(R + 0.03, 0.0), (R + 0.022, 0.004), (R + 0.012, 0.002), (R + 0.008, -0.012)], CASE, (fx, y - 0.006, D), 'z', 56)
    grille(p, fx, y - 0.006, D, R + 0.006, DARK, 17, 10)
    # seams, the service cover's edge, its handle, plates
    p.hbox((0.155, y - 0.01, D + 0.0004), (0.003, H - 0.05, 0.002), DARK, 0)
    p.hbox((0.27, b + H - 0.055, D + 0.0004), (0.2, 0.0025, 0.002), DARK, 0)
    p.hbox((0.27, b + 0.09, D + 0.0006), (0.12, 0.045, 0.0012), WHITE, 0)
    for k in range(4):
        p.hbox((0.262, b + 0.102 - k * 0.0085, D + 0.0016), (0.085 - 0.012 * (k % 3), 0.0022, 0.0006), DARK, 0)
    p.hbox((0.27, y + 0.03, D - 0.002), (0.07, 0.022, 0.012), DARK, 0.004)
    # the fins on its left side and the slits on the right, the cover over the valves
    louvres(p, (0, 0, 0), 0.001, 0.001, 1, CASE)
    for k in range(38):
        p.hbox((-W / 2 - 0.0005, y, 0.03 + k * 0.0062), (0.006, H - 0.09, 0.0016), FINS, 0)
    p.hbox((-W / 2 + 0.004, y, 0.03 + 19 * 0.0062), (0.004, H - 0.085, 0.24), DARK, 0)
    for k in range(5):
        p.hbox((-W / 2 - 0.002, b + 0.06 + k * (H - 0.11) / 4, 0.145), (0.006, 0.007, 0.245), CASE, 0.001)
    p.box((W / 2 + 0.026, b + 0.185, 0.115), (0.052, 0.27, 0.13), CASE, 'rtf', 0.012, lod=(0, 1))
    # pipes out of the cover, down and back to the wall
    p.tube([(W / 2 + 0.03, b + 0.09, 0.1), (W / 2 + 0.032, b + 0.03, 0.09), (W / 2 + 0.035, b + 0.012, 0.05), (W / 2 + 0.037, b + 0.012, 0.0)], 0.017, TAPE, 5, 0.7, (0, 0))
    for x in (-0.25, 0.25):
        p.box((x, b / 2 + 0.002, D / 2), (0.05, b + 0.004, D + 0.05), RUBBER, 'lrtf', 0.003, 0.5, (0, 0), share='foot')
    p.lbox((0, y + 0.004, D / 2), (W, H + 0.01, D), 'lrtbf', 1.0, (0, 2), None, 0, None, {'f': 1.35, 'b': 0.35, 'r': 0.8, 't': 0.7})


def ac2():
    """a taller unit with two fans, for a shop or an office"""
    p = Part('ac2', far=190)
    W, H, D, b = 0.95, 1.34, 0.33, 0.05
    p.hbox((0, b + H / 2, D / 2), (W, H, D), CASE2, 0.012)
    p.hbox((0, b + H - 0.004, D / 2), (W + 0.014, 0.03, D + 0.014), CASE2, 0.008)
    for y in (b + 0.36, b + 0.94):
        grille(p, -0.12, y, D, 0.262, DARK, 18, 10, 0.0018, deep=0.12)
    p.hbox((0.205, b + H / 2, D + 0.0004), (0.003, H - 0.06, 0.002), DARK, 0)
    p.hbox((0, b + H / 2 - 0.02, D + 0.0004), (W - 0.03, 0.003, 0.002), DARK, 0)
    p.hbox((0.34, b + 0.62, D + 0.0008), (0.15, 0.09, 0.0014), WHITE, 0)
    for k in range(6):
        p.hbox((0.33, b + 0.65 - k * 0.011, D + 0.0018), (0.1 - 0.015 * (k % 3), 0.003, 0.0006), DARK, 0)
    p.hbox((0.34, b + 0.75, D - 0.002), (0.09, 0.026, 0.012), DARK, 0.004)
    for x, y in ((0.225, 0.1), (0.455, 0.1), (0.225, 1.28), (0.455, 1.28), (-0.455, 0.1), (-0.455, 1.28)):
        screw(p, x, b + y - 0.03, D, 0.006)
    for k in range(44):
        p.hbox((-W / 2 - 0.0005, b + H / 2, 0.03 + k * 0.0062), (0.006, H - 0.1, 0.0016), FINS, 0)
    p.hbox((-W / 2 + 0.004, b + H / 2, 0.165), (0.004, H - 0.095, 0.28), DARK, 0)
    for k in range(9):
        p.hbox((-W / 2 - 0.002, b + 0.06 + k * (H - 0.12) / 8, 0.165), (0.006, 0.007, 0.285), CASE2, 0.001)
    for x in (-0.31, 0.31):
        p.box((x, b / 2, D / 2), (0.07, b, D + 0.06), ZINC, 'lrtf', 0.003, 0.5, (0, 0), share='foot')
    p.tube([(W / 2, b + 0.16, 0.1), (W / 2 + 0.08, b + 0.15, 0.1), (W / 2 + 0.1, b + 0.1, 0.09), (W / 2 + 0.1, b + 0.02, 0.03), (W / 2 + 0.1, b + 0.02, 0.0)], 0.024, TAPE, 5, 0.6, (0, 0))
    p.lbox((0, b + H / 2 + 0.004, D / 2), (W, H + 0.012, D), 'lrtbf', 0.8, (0, 2), None, 0, None, {'f': 1.25, 'b': 0.3, 't': 0.6})


def bracket():
    """what carries a unit on a wall: two triangles of angle steel and two rails; its top is y = 0"""
    p = Part('bracket', far=90)
    for x in (-0.3, 0.3):
        p.box((x, -0.02, 0.2), (0.04, 0.04, 0.4), RUSTY, 'lrtbf', 0.002, 0.8, (0, 1), share='arm')
        p.box((x, -0.21, 0.02), (0.04, 0.42, 0.004), RUSTY, 'lrf', 0.001, 0.8, (0, 1), share='leg')
        # the strut from the leg's foot to the arm's end
        a, e = np.array([x, -0.4, 0.02]), np.array([x, -0.03, 0.37])
        c, l = (a + e) / 2, np.linalg.norm(e - a)
        p.box(c, (0.03, 0.03, l), RUSTY, 'lrtb', 0.001, 0.8, (0, 1), rot(-math.degrees(math.atan2(e[1] - a[1], e[2] - a[2]))), share='strut')
        for y in (-0.08, -0.36):
            p.hlathe([(0.011, 0), (0.011, 0.007), (0.006, 0.008), (0.006, 0.014), (0, 0.014)], ZINC, (x, y, 0.023), 'z', 6)
    for z in (0.09, 0.33):
        p.box((0, 0.012, z), (0.78, 0.024, 0.036), RUSTY, 'lrtbf', 0.002, 0.7, (0, 1), share='rail')


def duct():
    """the cover over a unit's pipes, a metre of it; stands on y = 0"""
    p = Part('duct', far=110)
    prof = [(-0.036, 0), (-0.036, 0.035), (-0.028, 0.05), (-0.012, 0.056), (0.012, 0.056), (0.028, 0.05), (0.036, 0.035), (0.036, 0)]
    for (a, c), (e, g) in zip(prof, prof[1:]):
        p.hsheet(lambda s, t: (a + (e - a) * s, t, c + (g - c) * s), 1, 1, PVC)
    p.hbox((0, 0.004, 0.028), (0.08, 0.05, 0.062), PVC, 0.006)
    p.lsheet(lambda s, t: ([-0.036, -0.036, -0.012, 0.012, 0.036, 0.036][round(s * 5)], t, [0, 0.035, 0.056, 0.056, 0.035, 0][round(s * 5)]), 5, 1, 1.0, (0, 1), size=(0.14, 1.0))
    p.lbox((0, 0.5, 0.027), (0.07, 1, 0.054), 'lrf', 0.35, (2, 2))
    p.lbox((0, 0.004, 0.03), (0.08, 0.05, 0.064), 'lrtbf', 1.0, (0, 0))


def ductend():
    """the cap where the pipes go into the wall; its middle is the hole"""
    p = Part('ductend', far=100)
    p.hplate([(-0.045, -0.07), (0.045, -0.07), (0.05, 0.03), (0.036, 0.062), (0, 0.075), (-0.036, 0.062), (-0.05, 0.03)], 0, 0.066, PVC, 0.012)
    p.hbox((0, 0.0, 0.0665), (0.07, 0.0015, 0.0015), DARK, 0)
    p.lplate([(-0.045, -0.07), (0.045, -0.07), (0.05, 0.035), (0, 0.073), (-0.05, 0.035)], 0, 0.066, 1.2, (0, 1))


def lagged():
    """pipes wound in tape with their hose beside, a metre; not quite straight"""
    p = Part('lagged', far=90)
    way = lambda y: (0.008 * sin(2 * pi * y), y, 0.036 + 0.004 * sin(4 * pi * y))
    ys = np.linspace(0, 1, 61)
    # every winding of the tape lies a little over the one before
    p.htube([way(y) for y in ys], [0.03 + 0.0022 * ((y * 20) % 1) for y in ys], TAPE, 20)
    hose = lambda y: (0.044 + 0.006 * sin(2 * pi * y + 1), y, 0.016 + 0.003 * sin(2 * pi * y))
    hs = np.linspace(0, 1, 240)
    p.htube([hose(y) for y in hs], [0.0095 + 0.0011 * sin(2 * pi * y * 60) for y in hs], GREYPVC, 10)
    p.hbox((0.01, 0.5, 0.034), (0.11, 0.016, 0.07), ZINC, 0.001)
    p.ltube([way(y) for y in (0, 0.25, 0.5, 0.75, 1)], 0.0305, 6, 1.0, (0, 0))
    p.ltube([way(0), way(1)], 0.032, 4, 0.5, (1, 1))
    p.ltube([hose(y) for y in (0, 0.33, 0.66, 1)], 0.0105, 4, 1.0, (0, 0))
    p.lbox((0.01, 0.5, 0.034), (0.112, 0.017, 0.072), 'lrtbf', 1.0, (0, 0))


def hood():
    """the deep square hood of a kitchen's fan; its middle is the hole"""
    p = Part('hood', far=140)
    W, H, D = 0.27, 0.27, 0.2
    p.hplate([(-W / 2 - 0.02, -H / 2 - 0.02), (W / 2 + 0.02, -H / 2 - 0.02), (W / 2 + 0.02, H / 2 + 0.02), (-W / 2 - 0.02, H / 2 + 0.02)], 0, 0.006, INOX, 0.001)
    side = [(0, H / 2), (0, -H / 2), (0.07, -H / 2), (D, -H / 2 + 0.05), (D, H / 2 - 0.06), (D - 0.09, H / 2)]
    for x in (-W / 2, W / 2):
        p.hsheet(lambda s, t: (0, 0, 0), 1, 1, INOX) if False else None
        n = len(side)
        p._hi(INOX, 0.001).add([p.P((x + q, y, z)) for q in (-0.001, 0.001) for z, y in side], [tuple(range(n)), tuple(range(n, 2 * n))[::-1]] + [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)])
    for (z0, y0), (z1, y1) in zip(side[3:] + side[:1], side[4:] + side[1:1]):
        p.hsheet(lambda s, t: (-W / 2 + W * s, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t), 1, 1, INOX)
    p.hbox((0, -H / 2 + 0.03, 0.07), (W - 0.004, 0.002, 0.13), DARK, 0)
    for k in range(9):
        p.hbox((-W / 2 + 0.02 + k * 0.029, -H / 2 + 0.02, 0.06), (0.002, 0.004, 0.13), ZINC, 0)
    screw(p, -W / 2 - 0.01, H / 2 + 0.008, 0.006), screw(p, W / 2 + 0.01, H / 2 + 0.008, 0.006), screw(p, -W / 2 - 0.01, -H / 2 - 0.008, 0.006), screw(p, W / 2 + 0.01, -H / 2 - 0.008, 0.006)
    for x, s in ((-W / 2, -1), (W / 2, 1)):
        ring = [(x, y, z) for z, y in side]
        p.lfan(ring, (s, 0, 0), 1.0, (0, 1), 0, 'flank')
    p.lquad((-W / 2, -H / 2 + 0.05, D), (W / 2, -H / 2 + 0.05, D), (W / 2, H / 2 - 0.06, D), (-W / 2, H / 2 - 0.06, D), 1.0, 0, (0, 1))
    p.lquad((-W / 2, H / 2 - 0.06, D), (W / 2, H / 2 - 0.06, D), (W / 2, H / 2, D - 0.09), (-W / 2, H / 2, D - 0.09), 1.0, 0, (0, 1))
    p.lquad((-W / 2, H / 2, D - 0.09), (W / 2, H / 2, D - 0.09), (W / 2, H / 2, 0), (-W / 2, H / 2, 0), 0.8, 0, (0, 1))
    p.lquad((-W / 2, -H / 2, 0), (W / 2, -H / 2, 0), (W / 2, -H / 2, 0.07), (-W / 2, -H / 2, 0.07), 0.7, 0, (0, 0))
    p.lquad((-W / 2, -H / 2, 0.07), (W / 2, -H / 2, 0.07), (W / 2, -H / 2 + 0.05, D), (-W / 2, -H / 2 + 0.05, D), 0.7, 0, (0, 1))
    p.lbox((0, 0, 0.003), (W + 0.04, H + 0.04, 0.007), 'lrtbf', 0.6, (0, 0), None, 0, None, {'f': 1})
    p.lbox((0, 0, D / 2 - 0.02), (W, H, D - 0.03), 'lrtbf', 0.4, (2, 2))


def vent():
    """the round cap of a bathroom's or a room's air; its middle is the hole"""
    p = Part('vent', far=100)
    p.hlathe([(0.088, 0), (0.088, 0.006), (0.078, 0.01), (0.078, 0.03)], PVC, (0, 0, 0), 'z', 40)
    # half a dome, open below behind slats
    p.hsheet(lambda s, t: (0.076 * cos(pi * s) * (1 - 0.35 * t ** 2.5), 0.076 * sin(pi * s) * (1 - 0.35 * t ** 2.5) * 1.0 - 0.0, 0.03 + 0.04 * t), 24, 8, PVC)
    p.hlathe([(0.05, 0.07), (0, 0.072)], PVC, (0, 0.0, 0), 'z', 32)
    for k in range(7):
        y = -0.07 + k * 0.0135
        w = 2 * math.sqrt(max(0, 0.074 ** 2 - y ** 2))
        p.hbox((0, y, 0.045), (w, 0.002, 0.034), PVC, 0, rot(38))
    p.hlathe([(0.074, 0.018), (0, 0.018)], DARK, (0, 0, 0), 'z', 32)
    n = 10
    ring = [(0.08 * cos(2 * pi * k / n), 0.08 * sin(2 * pi * k / n), 0.0) for k in range(n)]
    mid = [(x * 0.94, y * 0.94, 0.045) for x, y, _ in ring]
    top = [(x * 0.62, y * 0.62, 0.07) for x, y, _ in ring]
    for a, b, d in ((ring, mid, 0.9), (mid, top, 1.0)):
        for k in range(n):
            q = (k + 1) % n
            p.lquad(a[k], a[q], b[q], b[k], d, 0, (0, 0))
    p.lfan(top, (0, 0, 1), 1.2, (0, 0))
    p.lbox((0, 0, 0.034), (0.14, 0.14, 0.068), 'lrtbf', 0.7, (1, 2))


def pipe():
    """a metre of a downpipe, its middle 6 cm off the wall"""
    p = Part('pipe', far=170)
    p.htube([(0, 0, 0.06), (0, 1, 0.06)], 0.0375, PVC, 28)
    p.ltube([(0, 0, 0.06), (0, 1, 0.06)], 0.0378, 8, 0.7, (0, 0))
    p.ltube([(0, 0, 0.06), (0, 1, 0.06)], 0.039, 5, 0.35, (1, 1))
    p.ltube([(0, 0, 0.06), (0, 1, 0.06)], 0.043, 3, 0.25, (2, 2))


def clamp():
    """what holds a downpipe: a ring with its bolt and the sleeve where two pieces meet"""
    p = Part('clamp', far=60)
    p.hlathe([(0.039, -0.012), (0.0415, -0.012), (0.0415, 0.012), (0.039, 0.012)], ZINC, (0, 0, 0.06), 'y', 28)
    p.hbox((0, 0, 0.012), (0.012, 0.02, 0.026), ZINC, 0.001)
    p.hbox((0.052, 0, 0.06), (0.028, 0.02, 0.006), ZINC, 0.001)
    p.hcyl((0.056, 0, 0.05), (0.056, 0, 0.074), 0.004, ZINC, 8)
    p.hlathe([(0.0375, 0.06), (0.0425, 0.062), (0.0425, 0.13), (0.0375, 0.132)], PVC, (0, 0, 0.06), 'y', 28)
    p.ltube([(0, -0.012, 0.06), (0, 0.012, 0.06)], 0.043, 8, 1.2, (0, 0))
    p.lbox((0.054, 0, 0.06), (0.028, 0.02, 0.012), 'rtbf', 1.0, (0, 0))
    p.lbox((0, 0, 0.012), (0.012, 0.02, 0.028), 'lrt', 0.8, (0, 0))
    p.ltube([(0, 0.06, 0.06), (0, 0.131, 0.06)], 0.0436, 8, 0.9, (0, 0))


def swan():
    """from the gutter in to the wall: the bend at a downpipe's head; its lower end is (0, 0, 0.06), its upper (0, 0.42, 0.42)"""
    p = Part('swan', far=110)
    way = curve([(0, 0, 0.06), (0, 0.07, 0.065), (0, 0.14, 0.13), (0, 0.27, 0.35), (0, 0.34, 0.415), (0, 0.42, 0.42)], 6)
    p.htube(way, 0.0375, PVC, 24)
    for q, t in ((0.02, 0), (0.39, 1)):
        p.hlathe([(0.0375, -0.02), (0.042, -0.02), (0.042, 0.02), (0.0375, 0.02)], PVC, (0, q, 0.06 if not t else 0.42), 'y', 24)
    p.ltube([(0, 0, 0.06), (0, 0.09, 0.075), (0, 0.31, 0.4), (0, 0.42, 0.42)], 0.0385, 7, 0.8, (0, 1))


def shoe():
    """a downpipe's foot: it turns out over the ground or into its grating"""
    p = Part('shoe', far=70)
    way = curve([(0, 0.24, 0.06), (0, 0.12, 0.062), (0, 0.05, 0.095), (0, 0.025, 0.17)], 6)
    p.htube(way, 0.039, PVC, 24, False)
    p.htube([way[-1], way[-1] - 0.02 * unit(np.array(way[-1]) - np.array(way[-2]))], 0.033, DARK, 20)
    p.ltube([way[0], way[7], way[12], way[-1]], 0.0395, 8, 0.8, (0, 0), 'e')


def meter():
    """an electricity meter on its board: the smart ones, grey with a small window"""
    p = Part('meter', far=70)
    p.box((0, 0.0, 0.009), (0.23, 0.38, 0.018), CREAM, 'lrtbf', 0.003, 0.7, (0, 1))
    p.hbox((0, 0.02, 0.06), (0.165, 0.225, 0.085), CASE2, 0.014)
    p.hbox((0, 0.055, 0.103), (0.12, 0.07, 0.004), GLASSY, 0.002)
    p.hbox((0, 0.055, 0.1052), (0.06, 0.02, 0.0006), GREYPVC, 0)
    p.hbox((0, -0.035, 0.1032), (0.09, 0.028, 0.001), WHITE, 0)
    for k in range(22):
        p.hbox((-0.038 + k * 0.0036, -0.032, 0.1042), (0.0012 + 0.001 * (k % 3 == 0), 0.014, 0.0005), DARK, 0)
    p.hbox((0, -0.125, 0.045), (0.15, 0.05, 0.055), CASE2, 0.006)
    p.hring((0.03, -0.125, 0.0735), 0.006, 0.002, RED, 'z', 14, 6)
    p.lbox((0, 0.02, 0.06), (0.165, 0.225, 0.086), 'lrtbf', 1.0, (0, 1), None, 0, None, {'f': 1.7})
    p.lbox((0, -0.125, 0.045), (0.15, 0.052, 0.056), 'lrbf', 1.0, (0, 0))
    # its two leads go down, bend and end in a cover on the wall: they never hang in the air
    for x in (-0.04, 0.045):
        way = curve([(x, -0.14, 0.045), (x, -0.27, 0.042), (x, -0.325, 0.03), (x, -0.345, 0.0)], 5)
        p.htube(way, 0.013, GREYPVC, 14), p.ltube([way[0], way[5], way[10], way[-1]], 0.0135, 5, 0.6, (0, 0), share='lead')
    p.box((0.002, -0.345, 0.011), (0.15, 0.06, 0.022), CREAM, 'lrtbf', 0.006, 0.8, (0, 0))


def gas():
    """a gas meter with its pipes, on the wall; the middle of its body"""
    p = Part('gas', far=80)
    p.hbox((0, 0, 0.13), (0.23, 0.2, 0.14), CREAM, 0.018)
    p.hbox((0, -0.115, 0.13), (0.2, 0.04, 0.12), CREAM, 0.014)
    p.hbox((0.0, 0.045, 0.202), (0.15, 0.06, 0.008), DARK, 0.003)
    p.hbox((-0.012, 0.047, 0.2065), (0.08, 0.02, 0.0008), WHITE, 0)
    for k in range(6):
        p.hbox((-0.044 + k * 0.0125, 0.047, 0.2072), (0.0055, 0.012, 0.0005), DARK if k < 4 else RED, 0)
    p.hbox((0.055, 0.047, 0.207), (0.014, 0.014, 0.002), RED, 0.001)
    p.hbox((0, -0.03, 0.2006), (0.1, 0.045, 0.0008), WHITE, 0)
    for k in range(4):
        p.hbox((-0.005, -0.017 - k * 0.0095, 0.2012), (0.075 - 0.02 * (k % 2), 0.0022, 0.0004), DARK, 0)
    p.lbox((0, -0.018, 0.13), (0.23, 0.236, 0.142), 'lrtbf', 1.0, (0, 1), None, 0, None, {'f': 1.6})
    for x, y1 in ((-0.075, 0.36), (0.075, 0.3)):
        p.tube([(x, 0.09, 0.13), (x, y1 - 0.05, 0.13), (x, y1, 0.1), (x, y1, 0.0)], 0.0165, STEEL, 6, 0.8, (0, 0))
        p.hlathe([(0.024, 0), (0.024, 0.022), (0.019, 0.024)], BRASS, (x, 0.1, 0.13), 'y', 6)
    p.hbox((-0.075, 0.2, 0.15), (0.012, 0.06, 0.008), RED, 0.001)


def pull():
    """a pull box on its conduit"""
    p = Part('pull', far=80)
    p.hbox((0, 0, 0.055), (0.2, 0.2, 0.11), PVC, 0.004)
    p.hbox((0, 0, 0.112), (0.208, 0.208, 0.006), PVC, 0.002)
    for x in (-0.09, 0.09):
        for y in (-0.09, 0.09):
            screw(p, x, y, 0.115)
    p.lbox((0, 0, 0.058), (0.206, 0.206, 0.115), 'lrtbf', 0.9, (0, 1), None, 0, None, {'f': 1.3})


def conduit():
    """a metre of thin pipe for wires, with two clips"""
    p = Part('conduit', far=80)
    p.htube([(0, 0, 0.022), (0, 1, 0.022)], 0.014, PVC, 14)
    for y in (0.22, 0.78):
        p.hbox((0, y, 0.02), (0.05, 0.016, 0.034), ZINC, 0.002)
        p.lbox((0, y, 0.02), (0.05, 0.016, 0.036), 'lrtbf', 0.8, (0, 0), share='clip')
    p.ltube([(0, 0, 0.022), (0, 1, 0.022)], 0.0145, 5, 0.7, (0, 0))
    p.ltube([(0, 0, 0.022), (0, 1, 0.022)], 0.0155, 3, 0.4, (1, 1))


def cables():
    """black cables down a wall, a metre: three that do not run quite straight, in clips"""
    p = Part('cables', far=90)
    rng = np.random.default_rng(5)
    for i, (x, r) in enumerate(((-0.02, 0.007), (0.0, 0.0095), (0.024, 0.006))):
        a = rng.uniform(0, 6.28, 3)
        way = lambda y, x=x, a=a: (x + 0.007 * sin(2 * pi * y + a[0]) + 0.004 * sin(4 * pi * y + a[1]), y, 0.014 + 0.005 * sin(2 * pi * y + a[2]))
        p.htube([way(y) for y in np.linspace(0, 1, 41)], r, CABLE, 10)
        p.ltube([way(y) for y in (0, 0.25, 0.5, 0.75, 1)], r * 1.05, 4, 0.6, (0, 0), share=f'c{i}')
    p.ltube([(0, 0, 0.014), (0, 1, 0.014)], 0.022, 3, 0.3, (1, 1))
    for y in (0.3, 0.8):
        p.box((0.002, y, 0.013), (0.075, 0.012, 0.024), ZINC, 'lrtbf', 0.002, 0.8, (0, 0), share='clip')


def bars(p, w, h, z, n, mat_, thick=0.012, deep=0.016, y0=0.0, share='bar', lod=(0, 0), dense=0.6):
    for k in range(n):
        x = -w / 2 + (k + 0.5) * w / n
        p.box((x, y0 + h / 2, z), (thick, h, deep), mat_, 'lrfk', 0.001, dense, lod, share=share)


def grate():
    """bars before a window, a metre by a metre; y = 0 is its foot, x the middle"""
    p = Part('grate', far=120)
    for y in (0.06, 0.94):
        p.box((0, y, 0.05), (1.0, 0.026, 0.02), ALU, 'lrtbfk', 0.002, 0.7, (0, 0), share='rail')
    bars(p, 0.98, 1.0, 0.066, 8, ALU, 0.016, 0.012)
    for x in (-0.44, 0.44):
        for y in (0.06, 0.94):
            p.box((x, y, 0.02), (0.02, 0.02, 0.04), ALU, 'lrtb', 0.001, 0.4, (0, 0), share='stay')
    p.lquad((-0.5, 0, 0.08), (0.5, 0, 0.08), (0.5, 1, 0.08), (-0.5, 1, 0.08), 0.6, CUT | TINT | BOTH, (1, 2))


def sillrail():
    """a low rail before a window on an upper floor, a metre of it; y = 0 is the sill"""
    p = Part('sillrail', far=130)
    for y, t in ((0.5, 0.03), (0.34, 0.016), (0.19, 0.016), (0.05, 0.02)):
        p.box((0, y, 0.2), (1.0, t, t), STEEL, 'lrtbfk', 0.002, 0.7, (0, 0), share=f'rail{t}')
    for x in (-0.33, 0.0, 0.33):
        p.box((x, 0.27, 0.2), (0.012, 0.46, 0.012), STEEL, 'lrfk', 0.001, 0.6, (0, 0), share='post')
    for y in (0.5, 0.05):
        for x in (-0.49, 0.49):
            p.box((x, y, 0.1), (0.014, 0.014, 0.2), STEEL, 'lrtb', 0.001, 0.6, (0, 0), share='stay')
    p.lquad((-0.5, 0.0, 0.215), (0.5, 0.0, 0.215), (0.5, 0.52, 0.215), (-0.5, 0.52, 0.215), 0.6, CUT | TINT | BOTH, (1, 2))


def ornate():
    """a rail of wrought iron with scrolls, as blocks of the seventies have, a metre of it"""
    p = Part('ornate', far=170)
    for y, t in ((0.62, 0.034), (0.5, 0.014), (0.05, 0.02)):
        p.box((0, y, 0), (1.0, t, t if t < 0.03 else 0.04), STEEL, 'tbfk', 0.002, 0.7, (0, 0), share=f'r{y}')
    for k in range(8):
        x = -0.4375 + k * 0.125
        p.box((x, 0.31, 0), (0.012, 0.62, 0.012), STEEL, 'lrfk', 0.001, 0.6, (0, 0), share='bar')
        s = 1 if k % 2 else -1
        for y, r in ((0.36, 0.036), (0.2, 0.036)):
            a = [(x + 0.0625 + s * (y > 0.3 and 1 or -1) * (r * (1 - q * 0.85)) * cos(q * 7.2 + 1.4), y + (r * (1 - q * 0.85)) * sin(q * 7.2 + 1.4) * 1.3, 0.0) for q in np.linspace(0, 1, 26)]
            if k < 7:
                p.htube(a, 0.0045, STEEL, 6)
    p.lquad((-0.5, 0.0, 0.018), (0.5, 0.0, 0.018), (0.5, 0.64, 0.018), (-0.5, 0.64, 0.018), 0.9, CUT | TINT | BOTH, (1, 2))
    # (the scrolls near by: a card behind the bars)
    p.lquad((-0.5, 0.08, 0.0), (0.5, 0.08, 0.0), (0.5, 0.49, 0.0), (-0.5, 0.49, 0.0), 1.1, CUT | TINT | BOTH, (0, 0))


def rail():
    """a metre of a balcony's rail of aluminium: bars from the slab to a flat hand rail; its middle line is z = 0"""
    p = Part('rail', far=230)
    p.box((0, 1.1, 0), (1.0, 0.036, 0.06), ALU, 'tbfk', 0.006, 0.8, (0, 0), share='top')
    p.box((0, 0.98, 0), (1.0, 0.026, 0.026), ALU, 'tbfk', 0.002, 0.6, (0, 0), share='mid')
    p.box((0, 0.09, 0), (1.0, 0.032, 0.026), ALU, 'tbfk', 0.002, 0.6, (0, 0), share='low')
    bars(p, 1.0, 0.87, 0, 8, ALU, 0.012, 0.018, 0.105)
    p.box((-0.5, 0.55, 0), (0.036, 1.1, 0.036), ALU, 'lrfk', 0.003, 0.7, (0, 0))
    p.box((-0.5, 0.012, 0), (0.09, 0.024, 0.075), ALU, 'lrtfk', 0.003, 0.7, (0, 0))
    p.lquad((-0.5, 0, 0.032), (0.5, 0, 0.032), (0.5, 1.12, 0.032), (-0.5, 1.12, 0.032), 0.65, CUT | TINT | BOTH, (1, 2))


def halfrail():
    """a metre of rail on a parapet: a hand rail over two thin ones on posts"""
    p = Part('halfrail', far=170)
    p.box((0, 0.42, 0), (1.0, 0.034, 0.058), ALU, 'tbfk', 0.006, 0.8, (0, 0), share='top')
    p.box((0, 0.28, 0), (1.0, 0.018, 0.018), ALU, 'tbfk', 0.002, 0.6, (0, 0), share='mid')
    p.box((0, 0.15, 0), (1.0, 0.018, 0.018), ALU, 'tbfk', 0.002, 0.6, (0, 0), share='mid')
    p.box((-0.5, 0.21, 0), (0.034, 0.42, 0.034), ALU, 'lrfk', 0.003, 0.7, (0, 0))
    p.box((-0.5, 0.008, 0), (0.09, 0.016, 0.08), ALU, 'lrtfk', 0.002, 0.7, (0, 0))
    p.lquad((-0.5, 0, 0.03), (0.5, 0, 0.03), (0.5, 0.44, 0.03), (-0.5, 0.44, 0.03), 0.65, CUT | TINT | BOTH, (1, 2))


def glassrail():
    """a metre of a balcony's front of clouded glass between posts"""
    p = Part('glassrail', far=230)
    p.box((0, 1.1, 0), (1.0, 0.04, 0.064), ALU, 'tbfk', 0.006, 0.8, (0, 1), share='top')
    p.box((0, 0.05, 0), (1.0, 0.05, 0.036), ALU, 'tbfk', 0.002, 0.6, (0, 1), share='low')
    p.box((-0.5, 0.55, 0), (0.044, 1.1, 0.04), ALU, 'lrfk', 0.003, 0.7, (0, 1))
    p.hbox((0, 0.58, 0), (0.965, 1.0, 0.009), FROST, 0.001)
    p.lquad((-0.48, 0.075, 0.006), (0.48, 0.075, 0.006), (0.48, 1.08, 0.006), (-0.48, 1.08, 0.006), 0.35, GLASS, (0, 1))
    p.lquad((0.48, 0.075, -0.006), (-0.48, 0.075, -0.006), (-0.48, 1.08, -0.006), (0.48, 1.08, -0.006), 0.35, GLASS, (0, 1))
    p.lbox((0, 0.56, 0), (1.0, 1.12, 0.05), 'tfk', 0.35, (2, 2))


def slatrail():
    """a metre of a balcony's front of lying slats, as newer blocks have"""
    p = Part('slatrail', far=230)
    p.box((0, 1.1, 0), (1.0, 0.036, 0.06), ALU, 'tbfk', 0.004, 0.8, (0, 0), share='top')
    for k in range(9):
        p.box((0, 0.1 + k * 0.108, 0), (1.0, 0.078, 0.014), ALU, 'tbfk', 0.002, 0.5, (0, 0), share='slat')
    p.box((-0.5, 0.55, -0.025), (0.04, 1.1, 0.036), ALU, 'lrfk', 0.003, 0.7, (0, 0))
    p.lquad((-0.5, 0, 0.032), (0.5, 0, 0.032), (0.5, 1.12, 0.032), (-0.5, 1.12, 0.032), 0.5, CUT | TINT | BOTH, (1, 2))


def screen():
    """the board between two flats' balconies, which one breaks through in a fire; x runs out from the wall, y = 0 the floor"""
    p = Part('screen', wall=False, far=170)
    W, H = 1.0, 1.85
    p.hbox((W / 2, 0.06 + H / 2, 0), (W - 0.04, H - 0.04, 0.008), BOARD, 0.001)
    for x in (0.015, W - 0.015):
        p.hbox((x, 0.06 + H / 2, 0), (0.03, H, 0.034), ALU, 0.002)
    for y in (0.075, 0.06 + H - 0.015):
        p.hbox((W / 2, y, 0), (W, 0.03, 0.034), ALU, 0.002)
    for s in (1, -1):
        # what it says on it (a red frame, lines of small letters)
        p.hbox((W / 2, 1.28, s * 0.0045), (0.4, 0.17, 0.0012), WHITE, 0)
        p.hbox((W / 2, 1.335, s * 0.0053), (0.36, 0.03, 0.0008), RED, 0)
        for k in range(3):
            for j in range(11 - 2 * (k == 2)):
                p.hbox((W / 2 - 0.16 + j * 0.032, 1.298 - k * 0.028, s * 0.0053), (0.021, 0.0145, 0.0006), DARK, 0)
    p.lbox((W / 2, 0.06 + H / 2, 0), (W, H, 0.034), 'lrtbfk', 0.5, (0, 0), None, 0, None, {'f': 1.0, 'k': 1.0})
    p.lbox((W / 2, 0.06 + H / 2, 0), (W, H, 0.034), 'fk', 0.35, (1, 2))


def arm():
    """what carries the washing's pole, on a wall or under a slab: a plate and an arm with three rings; the pole lies at (0, 0, 0.62)"""
    p = Part('arm', far=70)
    p.box((0, 0.03, 0.008), (0.045, 0.3, 0.016), ALU, 'lrtbf', 0.003, 0.8, (0, 0))
    a, e = np.array([0, 0.15, 0.02]), np.array([0, -0.01, 0.66])
    p.box((a + e) / 2, (0.014, 0.034, np.linalg.norm(e - a)), ALU, 'lrtb', 0.003, 0.8, (0, 0), rot(math.degrees(math.atan2(a[1] - e[1], e[2] - a[2]))))
    p.tube([(0, -0.1, 0.02), (0, 0.055, 0.33)], 0.007, ALU, 4, 0.7, (0, 0))
    for z in (0.62, 0.45):
        p.hring((0, 0.0, z), 0.024, 0.006, ALU, 'x', 20, 8)
        p.lbox((0, 0.0, z), (0.012, 0.056, 0.056), 'lrtbf', 0.7, (0, 0))


def pole():
    """a metre of the pole the washing hangs on, along x"""
    p = Part('pole', wall=False, far=110)
    p.htube([(-0.5, 0, 0), (0.5, 0, 0)], 0.0155, INOX, 16)
    p.ltube([(-0.5, 0, 0), (0.5, 0, 0)], 0.016, 5, 0.7, (0, 1), 'ae')


def folds(x, y, k, a=0.02):
    return a * (sin(x * 21 + k) * 0.5 + sin(x * 47 + 2 * k + y * 3) * 0.25 + sin(x * 9 + 1.7 * k) * 0.45) * (0.35 + 0.65 * min(1, max(0, -y * 2)))


def hanger(p, x):
    p.htube([(x - 0.2, -0.13, 0), (x, -0.055, 0), (x + 0.2, -0.13, 0)], 0.004, GREYPVC, 8)
    p.htube([(x, -0.055, 0), (x, 0.0, 0)] + [(x + 0.018 * sin(q), 0.018 + 0.0 - 0.018 * cos(q) + 0.0, 0) for q in np.linspace(0.4, 4.2, 10)], 0.002, ZINC, 6)


def garment(p, pieces, box, k, flags=0, dense=0.62, z=0.034, wave=0.6):
    """what hangs, fine; its plain twin is one cut-out round `box` (x0, y0, x1, y1), a little before it, that hangs in the same large folds: its outline is the cloth's own at every distance"""
    for fn, nu, nv, m in pieces:
        p.hsheet(fn, nu, nv, m)
    x0, y0, x1, y1 = box

    def at(s, t):
        x, y = x0 + (x1 - x0) * s, y0 + (y1 - y0) * t
        return x, y, z + wave * folds(x, y, k, 0.022)
    key = f'g{k:.2f}'
    for n, m, lod in ((5, 4, (0, 0)), (2, 2, (1, 1)), (1, 1, (2, 2))):
        p.lsheet(at, n, m, dense, lod, CUT | BOTH | SWAY | flags, key, (x1 - x0, y1 - y0))


def torso(L, w, k, neck=0.07, thick=0.02):
    """a shirt's body on its hanger: shoulders that fall away from the neck, a hem that is not quite level → its front and its back"""
    def face(side):
        def at(s, t):
            a = 2 * s - 1
            half = w * (1.04 - 0.1 * t + 0.05 * (1 - t) ** 3)
            x = a * half
            top = -0.052 - 0.3 * max(0, abs(x) - neck) - (0.055 * max(0, 1 - (x / neck) ** 2) if side > 0 else 0.015 * max(0, 1 - (x / neck) ** 2))
            y = -L + 0.012 * sin(9 * x + k) + (top + L) * t
            belly = thick * (1 - a * a) ** 0.5 * (0.5 + 0.5 * (1 - t))
            q = folds(x, y, k, 0.03) * (1 - 0.6 * t)
            return x, y, side * belly + q * (1 if side > 0 else 0.8)
        return at if side > 0 else (lambda s, t: at(1 - s, t))
    return face


def sleeve(side, w, long, k, wide=0.15, fall=66):
    """from the shoulder's tip it falls beside the body"""
    d = np.array([cos(math.radians(fall)) * side, -sin(math.radians(fall))])
    top, low = np.array([side * (w - 0.035), -0.105]), np.array([side * (w - 0.01), -0.105 - wide * 1.5])

    def at(s, t):
        q = 1 - t
        a = top + d * long * q
        b = low + d * long * q * 0.93
        c = b + (a - b) * s if side > 0 else a + (b - a) * s
        return c[0], c[1], 0.012 * sin(pi * s) + folds(c[0] * 1.5, -0.3 - q, k + 3, 0.016) + 0.02 * q * long
    return at


def shirt(p, k, colour, long=0.68, w=0.23, arm=0.2, flags=0, cuffs=None, hood=False):
    f = torso(long, w, k)
    pieces = [(f(1), 44, 40, colour), (f(-1), 24, 16, colour)]
    for side in (-1, 1):
        at = sleeve(side, w, arm, k + side, 0.105 if arm > 0.4 else 0.125, 80 if arm > 0.4 else 58)
        pieces.append((at, 10, 24, colour))
        if cuffs:
            pieces.append((lambda s, t, at=at: tuple(np.asarray(at(s, t * 0.09)) + np.array([0, -0.001, 0.004])), 10, 4, cuffs))
    if hood:
        pieces.append((lambda s, t: ((s - 0.5) * 0.24 * (1 - 0.25 * t), -0.24 + 0.2 * t, 0.03 + 0.03 * sin(pi * s) * sin(pi * (0.2 + 0.7 * t))), 14, 12, colour))
    # the hem's seam, a pocket or the row of buttons
    pieces.append((lambda s, t: tuple(np.asarray(f(1)(0.015 + 0.97 * s, 0.028 + 0.005 * t)) + np.array([0, 0, 0.0022])), 30, 1, C[4] if colour in (C[1],) else C[3]))
    if arm > 0.4 and not hood:
        for q in range(6):
            pieces.append((lambda s, t, q=q: tuple(np.asarray(f(1)(0.5 + 0.02 * (s - 0.5), 0.12 + q * 0.14 + 0.014 * t)) + np.array([0, 0, 0.003])), 3, 3, WHITE))
    r = w + arm * (0.32 if arm > 0.4 else 0.62) + 0.06
    garment(p, pieces, (-r, -long - 0.03, r, 0.035), k, flags)
    hanger(p, 0)


def trousers(p, k, colour, long=0.98, w=0.2, flags=0):
    """by the waist from two pegs"""
    def leg(side):
        def at(s, t):
            q = 1 - t
            a, b = (0.02 * q * (q > 0.24), w + 0.03 * q) if side > 0 else (-w - 0.03 * q, -0.02 * q * (q > 0.24))
            x = a + (b - a) * s
            return x, -0.03 - long * q + 0.01 * sin(8 * x + k), 0.02 * sin(pi * s) + folds(x * 1.3, -0.1 - q, k + side, 0.02)
        return at
    pieces = [(leg(-1), 18, 40, colour), (leg(1), 18, 40, colour), (lambda s, t: ((s - 0.5) * 2 * w * 1.01, -0.075 + 0.045 * t, 0.026 + 0.006 * sin(pi * s)), 16, 3, colour)]
    for x in (-w * 0.75, w * 0.75):
        p.hbox((x, -0.012, 0.02), (0.012, 0.075, 0.03), M['peg'], 0.002)
    garment(p, pieces, (-w - 0.05, -long - 0.06, w + 0.05, 0.035), k, flags)


def towel(p, x, w, long, k, colour, back=0.8, peg=True):
    """cloth over the pole: its front hangs lower than its back, both in loose folds, two pegs"""
    B = long * back
    L = long + B + 0.05

    def at(s, t):
        q, X = t * L, x + (s - 0.5) * w
        wave = lambda h: folds(X, -h, k, 0.017)
        if q < long:
            h = long - q
            return X + 0.012 * sin(3 * h + k) * h, -h + 0.006 * sin(17 * X + k), 0.019 + wave(h) + 0.012 * h
        if q < long + 0.05:
            a = (q - long) / 0.05 * pi
            return X, 0.018 * sin(a), 0.019 * cos(a)
        h = q - long - 0.05
        return X, -h + 0.006 * sin(15 * X + k), -0.019 - wave(h) * 0.8 - 0.01 * h
    p.hsheet(at, 34, 60, colour)
    # (its hem and a woven band over it)
    p.hsheet(lambda s, t: tuple(np.asarray(at(0.004 + 0.992 * s, 0.012 + 0.006 * t)) + np.array([0, 0, 0.0025])), 34, 1, colour)
    p.hsheet(lambda s, t: tuple(np.asarray(at(0.002 + 0.996 * s, 0.05 + 0.022 * t)) + np.array([0, 0, 0.0018])), 34, 2, colour)
    ts = [0, 0.5 * long / L, 0.96 * long / L, (long + 0.025) / L, (long + 0.07) / L, 1]
    pick = lambda vs: (lambda s, t: at(s, vs[round(t * (len(vs) - 1))]))
    p.lsheet(pick(ts), 4, 5, 0.5, (0, 0), BOTH | SWAY, f't{x}', (w, L)), p.lsheet(pick([0, (long + 0.025) / L, 1]), 1, 2, 0.5, (1, 2), BOTH | SWAY, f't{x}', (w, L))
    if peg:
        for q in (x - w * 0.36, x + w * 0.36):
            p.hbox((q, -0.012, 0.0), (0.011, 0.07, 0.058), M['peg'], 0.002)


def stripes(hex_, period, across=True, share=0.35, seed=0.0):
    def mask(m, g):
        s = g['N']('ShaderNodeSeparateXYZ')
        g['nt'].links.new(g['geo'].outputs['Position'], s.inputs[0])
        v = s.outputs[2 if across else 0]
        return g['step'](g['math']('PINGPONG', g['math']('ADD', v, seed), period / 2), period / 2 * share, period / 2 * share - 0.002)
    return (hex_, mask)


C = [mat(f'cloth{i}', c, 0.93, vary=0.05, dirt=0.1, run=0, grain=0.2, scale=1100, bands=b) for i, (c, b) in enumerate((
    ('#e9e9e6', None), ('#39465e', None), ('#8fa7bd', stripes('#e8e9ea', 0.05)), ('#c3b7a6', None), ('#2a2b2e', None), ('#e7e2d6', stripes('#9a4b46', 0.16, True, 0.2)), ('#7d8f86', None), ('#d9a9a4', None)))]


PEG = mat('peg', '#7fa3bd', 0.5)


def wash1():
    """shirts on hangers, a metre and a half of pole; the pole is y = 0"""
    p = Part('wash1', wall=False, far=120)
    for x, a, args in ((-0.6, 58, dict(k=0.3, colour=CLOTH, long=0.7, w=0.245, flags=TINT)), (-0.3, 44, dict(k=1.9, colour=C[1], long=0.66, w=0.23)), (0.02, 64, dict(k=3.1, colour=C[2], long=0.74, w=0.24, arm=0.52)),
                       (0.34, 50, dict(k=4.4, colour=CLOTH, long=0.62, w=0.22, flags=TINT)), (0.65, 57, dict(k=5.2, colour=C[3], long=0.68, w=0.25, arm=0.5, hood=True, cuffs=C[3]))):
        p.at((x, 0, 0), rot(0, a)), shirt(p, **args), p.at()


def wash2():
    """towels over the pole, a pair of trousers"""
    p = Part('wash2', wall=False, far=120)
    towel(p, -0.5, 0.36, 0.66, 0.4, CLOTH, 0.82), towel(p, -0.12, 0.34, 0.58, 2.3, C[5], 0.9), towel(p, 0.24, 0.33, 0.7, 4.1, CLOTH, 0.7)
    p.at((0.62, 0, 0), rot(0, 24)), trousers(p, 6.6, C[1]), p.at()


def wash3():
    """a sheet over the pole; small things on a rack of pegs"""
    p = Part('wash3', wall=False, far=120)
    towel(p, -0.32, 0.86, 1.02, 0.7, CLOTH, 0.86)
    X, W, D, Y = 0.5, 0.52, 0.26, -0.2
    for z in (-D / 2, D / 2):
        p.htube([(X - W / 2, Y, z), (X + W / 2, Y, z)], 0.0065, PEG, 8)
    for x in (X - W / 2, X, X + W / 2):
        p.htube([(x, Y, -D / 2), (x, Y, D / 2)], 0.0055, PEG, 8)
    for x in (X - W / 2, X + W / 2):
        for z in (-D / 2, D / 2):
            p.htube([(x, Y, z), (X, -0.035, 0)], 0.0022, WHITE, 6)
    p.hring((X, 0.0, 0), 0.018, 0.0035, PEG, 'x', 16, 6)
    # what hangs there: socks in pairs, small towels, underwear
    def sock(x, z, c, k, long=0.3):
        def at(s, t):
            q = 1 - t
            foot = max(0, q - 0.55) / 0.45
            return x + (s - 0.5) * 0.085 + 0.05 * foot ** 1.5, Y - 0.035 - long * q, z + folds(x + s * 0.08, -q, k, 0.008)
        p.hsheet(at, 6, 16, c), p.hbox((x, Y - 0.022, z), (0.009, 0.045, 0.02), PEG, 0.002)

    def cloth(x, z, w, long, c, k):
        p.hsheet(lambda s, t: (x + (s - 0.5) * w * (1 - 0.06 * sin(pi * t)), Y - 0.035 - long * (1 - t) - 0.02 * sin(pi * s) * t, z + folds(x + s * w, -1 + t, k, 0.014)), 18, 16, c)
        for q in (x - w * 0.4, x + w * 0.4):
            p.hbox((q, Y - 0.022, z), (0.009, 0.045, 0.02), PEG, 0.002)
    F, K = D / 2, -D / 2
    cloth(X - 0.13, F, 0.24, 0.34, C[7], 1.1), sock(X + 0.06, F, C[4], 0.5), sock(X + 0.145, F, C[4], 1.5), sock(X + 0.23, F, C[0], 2.5, 0.22)
    cloth(X + 0.12, K, 0.27, 0.42, C[0], 2.1), sock(X - 0.22, K, C[1], 3.5), sock(X - 0.13, K, C[1], 4.5), sock(X - 0.045, K, C[3], 5.5, 0.2)
    for sd, z in ((1, F), (-1, K)):
        x0, x1, y0, y1 = X - W / 2 - 0.05, X + W / 2 + 0.06, Y - 0.5, -0.02
        at = (lambda s, t: (x0 + (x1 - x0) * s, y0 + (y1 - y0) * t, z + 0.028)) if sd > 0 else (lambda s, t: (x1 + (x0 - x1) * s, y0 + (y1 - y0) * t, z - 0.028))
        p.lsheet(at, 2, 2, 0.62, (0, 0), CUT | BOTH | SWAY, f'rack{sd}', (x1 - x0, y1 - y0)), p.lsheet(at, 1, 1, 0.62, (1, 2) if sd > 0 else (1, 1), CUT | BOTH | SWAY, f'rack{sd}', (x1 - x0, y1 - y0))
    p.lquad((X - W / 2, Y, D / 2), (X + W / 2, Y, D / 2), (X + W / 2, Y, -D / 2), (X - W / 2, Y, -D / 2), 0.4, CUT | BOTH, (0, 0))


def futon():
    """bedding over a rail or a parapet, its hanging face at z = 0.05"""
    p = Part('futon', wall=False, far=170)
    def at(s, t):
        q = t * 1.36
        x = (s - 0.5) * 1.0
        b = 0.018 * sin(s * pi * 6) * sin(t * pi * 5) + 0.01 * sin(s * 23)
        if q < 0.62:
            return x, -0.62 + q, 0.05 + b + 0.02 * sin(q * 4)
        a = (q - 0.62) / 0.12
        if a < 1:
            return x, 0.05 * sin(a * pi), 0.05 * cos(a * pi) + b
        return x, -(q - 0.74), -0.05 - b
    p.hsheet(at, 40, 50, C[3]), p.lsheet(at, 5, 10, 0.5, (0, 0)), p.lsheet(at, 1, 6, 0.3, (1, 2))


def hatch():
    """the way down through a balcony's floor in a fire, seen from below; y = 0 is the ceiling"""
    p = Part('hatch', wall=False, far=90)
    p.hbox((0, -0.018, 0), (0.72, 0.036, 0.72), CASE2, 0.004)
    p.hbox((0, -0.037, 0), (0.62, 0.004, 0.62), CASE2, 0.002)
    p.hbox((0.0, -0.041, 0.24), (0.12, 0.006, 0.03), INOX, 0.002)
    for x in (-0.2, 0.2):
        p.hcyl((x - 0.03, -0.039, -0.318), (x + 0.03, -0.039, -0.318), 0.007, INOX, 12)
    p.hbox((0.0, -0.0395, 0.02), (0.2, 0.0012, 0.12), WHITE, 0), p.hbox((0.0, -0.0402, 0.06), (0.2, 0.0006, 0.026), RED, 0)
    for k in range(3):
        p.hbox((0.0, -0.0402, 0.03 - k * 0.022), (0.15 - 0.03 * k, 0.0006, 0.007), DARK, 0)
    p.lbox((0, -0.02, 0), (0.72, 0.042, 0.72), 'lrbfk', 0.6, (0, 1), None, 0, None, {'b': 0.8})


def stairs():
    """half a storey of steel stairs, 2.4 m long along x, 1.5 m high, 0.9 m wide (z), with its rails; starts at (0, 0)"""
    p = Part('stairs', wall=False, far=260)
    n, W, L, H = 8, 0.9, 2.4, 1.5
    for i in range(n):
        x, y = (i + 0.5) * L / n, (i + 1) * H / n
        p.box((x, y - 0.018, W / 2), (L / n + 0.02, 0.036, W - 0.06), STEEL, 'lrtb', 0.002, 0.55, (0, 1), share='tread')
        for k in range(6):
            p.hbox((x - 0.1 + k * 0.04, y + 0.0008, W / 2), (0.012, 0.003, W - 0.12), STEEL, 0.001)
    a = math.degrees(math.atan2(H, L))
    l = math.hypot(L, H)
    for z in (0.015, W - 0.015):
        p.box((L / 2, H / 2 + 0.05, z), (l + 0.1, 0.22, 0.012), STEEL, 'tbfk', 0.002, 0.6, (0, 2), rot(0, 0, a), share='cheek')
        for h, r in ((1.02, 0.019), (0.62, 0.011)):
            p.tube([(0, h + 0.1, z), (L, H + h + 0.1, z)], r, STEEL, 5, 0.5, (0, 0), 'ae', share=f'rail{h}')
        for k in range(5):
            x = 0.06 + k * (L - 0.12) / 4
            p.tube([(x, x / L * H + 0.08, z), (x, x / L * H + 1.1, z)], 0.013, STEEL, 4, 0.4, (0, 0), share='post')
        p.lquad((0, 0.12, z), (L, H + 0.12, z), (L, H + 1.16, z), (0, 1.16, z), 0.35, CUT | TINT | BOTH, (1, 2), share='side')


def landing():
    """a landing of those stairs: a plate a metre long (x) and 1.9 m wide (z), rails on its far end and front"""
    p = Part('landing', wall=False, far=260)
    W = 1.9
    p.box((0.5, -0.02, W / 2), (1.0, 0.04, W), STEEL, 'lrtbfk', 0.002, 0.45, (0, 2))
    p.box((0.5, -0.1, W - 0.01), (1.0, 0.14, 0.012), STEEL, 'fk', 0.002, 0.5, (0, 1)), p.box((0.99, -0.1, W / 2), (0.012, 0.14, W), STEEL, 'lr', 0.002, 0.5, (0, 1))
    for h, r in ((1.1, 0.019), (0.7, 0.011), (0.36, 0.011)):
        p.tube([(0, h, W - 0.015), (0.985, h, W - 0.015)], r, STEEL, 5, 0.5, (0, 0), share=f'f{h}'), p.tube([(0.985, h, W), (0.985, h, 0)], r, STEEL, 5, 0.5, (0, 0), share=f's{h}')
    for x, z in ((0.02, W - 0.015), (0.5, W - 0.015), (0.985, W - 0.015), (0.985, W / 2), (0.985, 0.02)):
        p.tube([(x, 0, z), (x, 1.1, z)], 0.014, STEEL, 4, 0.4, (0, 0), share='post')
    p.lquad((0, 0, W - 0.015), (1, 0, W - 0.015), (1, 1.13, W - 0.015), (0, 1.13, W - 0.015), 0.35, CUT | TINT | BOTH, (1, 2))
    p.lquad((0.985, 0, W), (0.985, 0, 0), (0.985, 1.13, 0), (0.985, 1.13, W), 0.35, CUT | TINT | BOTH, (1, 2))


def tank():
    """a water tank of plastic panels on its frame, 2 × 1.5 × 1.5 m over 0.6 m legs; its middle"""
    p = Part('tank', wall=False, floor=True, far=420)
    W, D, H, b = 2.0, 1.5, 1.5, 0.6
    for sx in (-1, 0, 1):
        for sz in (-1, 1):
            p.box((sx * (W / 2 - 0.05), b / 2, sz * (D / 2 - 0.08)), (0.09, b, 0.09), ZINC, 'lrfk', 0.003, 0.35, (0, 1), share='leg')
    for z in (-1, 1):
        p.box((0, b - 0.06, z * (D / 2 - 0.08)), (W + 0.1, 0.12, 0.08), ZINC, 'lrtbfk', 0.003, 0.35, (0, 1), share='beam')
    p.hbox((0, b + H / 2, 0), (W - 0.02, H - 0.02, D - 0.02), FRP, 0.004)
    # panels: half a metre wide, a pressed cross in each, flanges between them
    def panels(M_, w, h):
        nx, ny = round(w / 0.5), round(h / 0.5)
        for i in range(nx):
            for j in range(ny):
                cx, cy = -w / 2 + (i + 0.5) * w / nx, -h / 2 + (j + 0.5) * h / ny
                for a in (45, -45):
                    p.hbox(M_ @ np.array([cx, cy, 0.0]), (0.52, 0.055, 0.03), FRP, 0.012, M_ @ rot(0, 0, a))
                p.hlathe([(0.075, 0.0), (0.07, 0.016), (0, 0.018)], FRP, M_ @ np.array([cx, cy, 0.0]), 'z', 20) if M_ is F0 else None
        for i in range(nx + 1):
            p.hbox(M_ @ np.array([-w / 2 + i * w / nx, 0, 0.012]), (0.03, h, 0.03), FRP, 0.004, M_)
        for j in range(ny + 1):
            p.hbox(M_ @ np.array([0, -h / 2 + j * h / ny, 0.012]), (w, 0.03, 0.03), FRP, 0.004, M_)
    F0 = rot()
    for ang, w, d in ((0, W, D / 2), (180, W, D / 2), (90, D, W / 2), (270, D, W / 2)):
        R = rot(0, ang)
        p.at(R @ np.array([0, 0, d]) + np.array([0, b + H / 2, 0]), R), panels(F0, w, H)
    p.at((0, b + H, 0), rot(-90)), panels(F0, W, D), p.at()
    p.hlathe([(0.3, 0), (0.3, 0.09), (0.27, 0.12), (0, 0.13)], FRP, (0.5, b + H, 0.3), 'y', 32)
    p.lbox((0, b + H / 2, 0), (W + 0.03, H + 0.03, D + 0.03), 'lrtfk', 0.42, (0, 2), None, 0, None, {'t': 0.6})
    p.ltube([(0.5, b + H, 0.3), (0.5, b + H + 0.12, 0.3)], 0.3, 10, 0.3, (0, 1), 'e')
    # its ladder, the pipes
    for x in (W / 2 - 0.42, W / 2 - 0.08):
        p.tube([(x, 0.0, D / 2 + 0.09), (x, b + H + 0.5, D / 2 + 0.09)], 0.013, ZINC, 4, 0.3, (0, 0), share='string')
    for k in range(8):
        p.tube([(W / 2 - 0.42, 0.25 + k * 0.29, D / 2 + 0.09), (W / 2 - 0.08, 0.25 + k * 0.29, D / 2 + 0.09)], 0.01, ZINC, 4, 0.3, (0, 0), share='rung')
    p.tube([(-W / 2 - 0.1, 0.05, 0.3), (-W / 2 - 0.1, b + H - 0.25, 0.3), (-W / 2, b + H - 0.2, 0.3)], 0.035, TAPE, 6, 0.35, (0, 1))
    p.tube([(-0.5, b, 0.2), (-0.5, 0.12, 0.2), (-0.5, 0.1, -0.9)], 0.03, TAPE, 6, 0.3, (0, 0))


def tankr():
    """a round tank of stainless steel on its frame"""
    p = Part('tankr', wall=False, floor=True, far=420)
    R, H, b = 0.7, 1.7, 0.5
    prof = [(0, 0), (R - 0.02, 0.0), (R, 0.02)]
    for k in range(6):
        y = 0.05 + k * (H - 0.1) / 6
        prof += [(R, y), (R + 0.012, y + 0.02), (R + 0.012, y + 0.045), (R, y + 0.065)]
    prof += [(R, H - 0.02), (R - 0.03, H), (0.25, H + 0.13), (0.24, H + 0.15), (0, H + 0.17)]
    p.hlathe([(r, y + b) for r, y in prof], INOX, (0, 0, 0), 'y', 64)
    p.ltube([(0, b, 0), (0, b + H, 0)], R + 0.006, 14, 0.45, (0, 0)), p.ltube([(0, b, 0), (0, b + H, 0)], R + 0.006, 8, 0.3, (1, 2))
    p.ltube([(0, b + H, 0), (0, b + H + 0.14, 0)], [R, 0.24], 14, 0.4, (0, 0), 'e'), p.ltube([(0, b + H, 0), (0, b + H + 0.14, 0)], [R, 0.24], 8, 0.3, (1, 2), 'e')
    for k in range(4):
        a = pi / 4 + k * pi / 2
        p.box((R * 0.8 * cos(a), b / 2, R * 0.8 * sin(a)), (0.08, b, 0.08), ZINC, 'lrfk', 0.003, 0.35, (0, 1), share='leg')
    p.box((0, b - 0.04, 0), (R * 1.5, 0.08, R * 1.5), ZINC, 'lrbfk', 0.003, 0.3, (0, 1))
    p.tube([(R + 0.08, 0.04, 0), (R + 0.08, b + H - 0.3, 0), (R, b + H - 0.26, 0)], 0.03, TAPE, 6, 0.35, (0, 1))
    for x in (-0.17, 0.17):
        p.tube([(x, 0, R + 0.1), (x, b + H + 0.3, R + 0.1)], 0.012, ZINC, 4, 0.3, (0, 0), share='string')
    for k in range(7):
        p.tube([(-0.17, 0.25 + k * 0.3, R + 0.1), (0.17, 0.25 + k * 0.3, R + 0.1)], 0.009, ZINC, 4, 0.3, (0, 0), share='rung')


def tower():
    """a cooling tower of plastic: a bottle on a basin, its fan on top"""
    p = Part('tower', wall=False, floor=True, far=420)
    R = 0.95
    p.hlathe([(0, 0.35), (R * 0.75, 0.35), (R, 0.5), (R, 0.68), (R + 0.02, 0.7), (R + 0.02, 0.73), (R, 0.74)], FRP, (0, 0, 0), 'y', 56)
    p.hlathe([(R - 0.1, 0.74), (R - 0.1, 1.1)], DARK, (0, 0, 0), 'y', 56)
    for k in range(9):
        p.hring((0, 0.77 + k * 0.038, 0), R - 0.04, 0.006, FRP, 'y', 56, 6)
    for k in range(28):
        a = 2 * pi * k / 28
        p.hbox((cos(a) * (R - 0.03), 0.92, sin(a) * (R - 0.03)), (0.012, 0.36, 0.012), FRP, 0)
    p.hlathe([(R, 1.1), (R + 0.02, 1.12), (R, 1.14), (R * 0.93, 1.5), (R * 0.72, 1.86), (R * 0.68, 1.9), (R * 0.68, 2.05), (R * 0.7, 2.06), (R * 0.66, 2.06), (R * 0.64, 1.95), (0, 1.95)], FRP, (0, 0, 0), 'y', 56)
    for k in range(12):
        a = 2 * pi * k / 12
        p.htube([(cos(a) * r, y, sin(a) * r) for r, y in ((R + 0.003, 1.14), (R * 0.93 + 0.003, 1.5), (R * 0.72 + 0.003, 1.86))], 0.012, FRP, 6)
    for k in range(7):
        p.hring((0, 2.065, 0), R * 0.66 * (k + 1) / 7, 0.004, ZINC, 'y', 48, 5)
    rings = [(R * 0.8, 0.36), (R + 0.01, 0.52), (R + 0.01, 0.73), (R - 0.02, 0.75), (R - 0.02, 1.1), (R + 0.01, 1.12), (R * 0.93, 1.5), (R * 0.7, 1.88), (R * 0.69, 2.06)]
    p.ltube([(0, y, 0) for _, y in rings], [r for r, _ in rings], 16, 0.35, (0, 0), 'e', up=(1, 0, 0)), p.ltube([(0, rings[i][1], 0) for i in (0, 1, 5, 6, 8)], [rings[i][0] for i in (0, 1, 5, 6, 8)], 9, 0.22, (1, 2), 'e', up=(1, 0, 0))
    for k in range(4):
        a = pi / 4 + k * pi / 2
        p.box((R * 0.7 * cos(a), 0.18, R * 0.7 * sin(a)), (0.08, 0.36, 0.08), ZINC, 'lrfk', 0.003, 0.3, (0, 0), share='leg')
    p.tube([(R, 0.5, 0.2), (R + 0.25, 0.48, 0.2), (R + 0.3, 0.4, 0.2), (R + 0.3, 0.0, 0.2)], 0.05, TAPE, 7, 0.35, (0, 1))


def vrf():
    """a big outdoor unit for a whole building, 1.24 wide, 1.66 high: slits all round, two fans on top; its middle"""
    p = Part('vrf', wall=False, floor=True, far=420)
    W, H, D, b = 1.24, 1.6, 0.77, 0.1
    p.hbox((0, b + H / 2, 0), (W, H, D), CASE2, 0.01)
    for ang, w, d in ((0, W, D / 2), (180, W, D / 2), (90, D, W / 2), (270, D, W / 2)):
        p.at(rot(0, ang) @ np.array([0, 0, d]) + np.array([0, b, 0]), rot(0, ang))
        n = 2 if w > 1 else 1
        for i in range(n):
            cx = -w / 2 + (i + 0.5) * w / n
            pw = w / n - 0.07
            p.hbox((cx, 1.05, -0.004), (pw, 0.9, 0.012), DARK, 0.001)
            for k in range(46):
                p.hbox((cx - pw / 2 + (k + 0.5) * pw / 46, 1.05, 0.004), (0.0022, 0.9, 0.008), FINS, 0)
            for k in range(8):
                p.hbox((cx, 0.62 + k * 0.123, 0.009), (pw + 0.01, 0.008, 0.008), CASE2, 0.001)
            p.hbox((cx, 0.3, 0.001), (pw + 0.03, 0.52, 0.004), CASE2, 0.002)
            screw(p, cx - pw / 2, 0.08, 0.003, 0.006), screw(p, cx + pw / 2, 0.08, 0.003, 0.006)
        p.hbox((-w / 4, 0.42, 0.004), (0.16, 0.07, 0.0014), WHITE, 0)
        for k in range(4):
            p.hbox((-w / 4 - 0.01, 0.44 - k * 0.013, 0.0052), (0.11 - 0.02 * (k % 2), 0.004, 0.0006), DARK, 0)
    p.at((0, b + H, 0), rot(-90))
    for x in (-0.3, 0.3):
        p.hlathe([(0.3, 0), (0.29, 0.07), (0.28, 0.07)], CASE2, (x, 0, 0), 'z', 40)
        grille(p, x, 0, 0.065, 0.28, DARK, 12, 8, 0.002, deep=0.14, blades=4)
    p.at()
    for x in (-0.5, 0.5):
        p.box((x, b / 2, 0), (0.12, b, D + 0.1), ZINC, 'lrfk', 0.003, 0.3, (0, 1), share='foot')
    p.lbox((0, b + H / 2, 0), (W, H, D), 'lrtfk', 0.55, (0, 2), None, 0, None, {'t': 0.3})
    for x in (-0.3, 0.3):
        p.ltube([(x, b + H, 0), (x, b + H + 0.07, 0)], 0.295, 10, 0.55, (0, 1), 'e', share='fan', up=(1, 0, 0))


def cubicle():
    """the cabinet with a building's transformer: cream steel, doors with vents, a warning"""
    p = Part('cubicle', wall=False, floor=True, far=420)
    W, H, D = 2.0, 2.2, 1.3
    p.hbox((0, H / 2 + 0.06, 0), (W, H, D), CREAM, 0.006), p.hbox((0, H + 0.08, 0.02), (W + 0.12, 0.06, D + 0.16), CREAM, 0.006)
    p.hbox((0, 0.03, 0), (W - 0.02, 0.08, D - 0.02), ZINC, 0.003)
    for ang, w, d in ((0, W, D / 2), (180, W, D / 2), (90, D, W / 2), (270, D, W / 2)):
        p.at(rot(0, ang) @ np.array([0, 0.06, d]), rot(0, ang))
        n = 2 if w > 1.5 else 1
        for i in range(n):
            cx, pw = -w / 2 + (i + 0.5) * w / n, w / n - 0.05
            for x in (cx - pw / 2, cx + pw / 2):
                p.hbox((x, H / 2, 0), (0.004, H - 0.12, 0.003), DARK, 0)
            for y in (0.07, H - 0.07):
                p.hbox((cx, y, 0), (pw, 0.004, 0.003), DARK, 0)
            for y in (0.35, H - 0.32):
                for k in range(8):
                    p.hbox((cx, y - 0.1 + k * 0.026, 0.004), (pw * 0.55, 0.012, 0.012), CREAM, 0.002, rot(30)), p.hbox((cx, y - 0.112 + k * 0.026, 0.0005), (pw * 0.55, 0.008, 0.002), DARK, 0)
            p.hbox((cx + pw * 0.4 * (-1 if i else 1), H * 0.5, 0.02), (0.03, 0.2, 0.03), ZINC, 0.006)
            p.hbox((cx, H * 0.66, 0.001), (0.3, 0.2, 0.002), WHITE, 0.0005)
            for k, (a, hh, mm) in enumerate(((0.24, 0.05, RED), (0.2, 0.028, DARK), (0.22, 0.028, DARK))):
                for j in range(4):
                    p.hbox((cx - a * 0.375 + j * a / 4, H * 0.66 + 0.055 - k * 0.055, 0.0024), (a / 4 * 0.78, hh * 0.8, 0.0006), mm, 0)
    p.at()
    p.lbox((0, H / 2 + 0.05, 0), (W, H + 0.1, D), 'lrfk', 0.42, (0, 2)), p.lbox((0, H + 0.08, 0.02), (W + 0.12, 0.062, D + 0.16), 'lrtbfk', 0.25, (0, 2))


def aerial():
    """an old television aerial on its mast, stayed; the mast's foot"""
    p = Part('aerial', wall=False, floor=True, far=260)
    p.tube([(0, 0, 0), (0, 2.6, 0)], 0.016, ZINC, 5, 0.4, (0, 2))
    p.tube([(-0.55, 2.45, 0), (0.75, 2.45, 0)], 0.008, ZINC, 4, 0.5, (0, 1), share='boom')
    for k in range(9):
        p.tube([(-0.5 + k * 0.15, 2.45, -0.17 + 0.006 * k), (-0.5 + k * 0.15, 2.45, 0.17 - 0.006 * k)], 0.004, ZINC, 3, 0.4, (0, 1), share='rod')
    for s in (-1, 1):
        p.tube([(-0.5, 2.45, 0), (-0.62, 2.45 + s * 0.16, 0)], 0.006, ZINC, 3, 0.4, (0, 0))
    p.box((0.05, 2.37, 0.03), (0.07, 0.09, 0.05), GREYPVC, 'lrtbf', 0.004, 0.7, (0, 0))
    for k in range(3):
        a = 2 * pi * k / 3 + 0.4
        p.tube([(0, 1.7, 0), (cos(a) * 1.0, 0.02, sin(a) * 1.0)], 0.003, ZINC, 3, 0.2, (0, 1), share='stay')


def dish():
    """a satellite dish on its arm, looking south and up; its mount on a wall or a rail is the origin"""
    p = Part('dish', wall=False, far=180)
    e = math.radians(38)
    p.tube([(0, 0, 0), (0, 0.02, 0.14), (0, 0.2, 0.17)], 0.018, ZINC, 5, 0.5, (0, 1))
    Rm = rot(-38)
    p.at((0, 0.24, 0.19), Rm)
    p.hlathe([(0.225, 0.045), (0.215, 0.041), (0.15, 0.02), (0.08, 0.006), (0, 0.0)], WHITE, (0, 0, 0), 'z', 48), p.hlathe([(0, -0.006), (0.08, 0.0), (0.15, 0.014), (0.218, 0.036), (0.225, 0.045)], WHITE, (0, 0, 0), 'z', 48)
    n = 14
    ring = lambda r, z: [(r * cos(2 * pi * k / n), r * sin(2 * pi * k / n), z) for k in range(n)]
    a, c = ring(0.225, 0.045), ring(0.11, 0.01)
    for k in range(n):
        q = (k + 1) % n
        p.lquad(a[k], a[q], c[q], c[k], 0.9, 0, (0, 0), share=f'in{k}'), p.lquad(a[q], a[k], c[k], c[q], 0.7, 0, (0, 0), share=f'out{k}')
    p.lfan(c, (0, 0, 1), 0.9, (0, 0)), p.lfan([(x, y, z - 0.004) for x, y, z in c], (0, 0, -1), 0.6, (0, 0))
    p.lfan(a[::2], (0, 0, 1), 0.7, (1, 2)), p.lfan([(x, y, z - 0.004) for x, y, z in a[::2]], (0, 0, -1), 0.5, (1, 2))
    p.tube([(0, -0.2, 0.03), (0, -0.2, 0.12), (0, -0.03, 0.27)], 0.008, ZINC, 4, 0.5, (0, 0)), p.box((0, 0.0, 0.27), (0.05, 0.06, 0.07), GREYPVC, 'lrtbfk', 0.006, 0.8, (0, 1))
    p.at()


def rod():
    """a lightning rod"""
    p = Part('rod', wall=False, floor=True, far=300)
    p.tube([(0, 0, 0), (0, 1.8, 0)], 0.03, ZINC, 6, 0.3, (0, 2)), p.tube([(0, 1.8, 0), (0, 3.6, 0)], 0.019, ZINC, 5, 0.3, (0, 2))
    p.htube([(0, 3.6, 0), (0, 3.95, 0)], [0.012, 0.002], BRASS, 10), p.ltube([(0, 3.6, 0), (0, 3.95, 0)], [0.012, 0.002], 4, 0.6, (0, 1))
    p.box((0, 0.015, 0), (0.26, 0.03, 0.26), ZINC, 'lrtfk', 0.003, 0.4, (0, 0))


def cell():
    """a telephone company's mast on a roof: three panels, their boxes"""
    p = Part('cell', wall=False, floor=True, far=420)
    p.tube([(0, 0, 0), (0, 4.2, 0)], 0.057, STEEL, 8, 0.3, (0, 2))
    for k in range(3):
        R = rot(0, 120 * k + 20)
        p.at((0, 0, 0), R)
        p.box((0, 3.35, 0.27), (0.27, 1.45, 0.11), CASE, 'lrtbfk', 0.03, 0.4, (0, 2), share='panel')
        for y in (2.85, 3.85):
            p.box((0, y, 0.13), (0.05, 0.05, 0.24), ZINC, 'lrtb', 0.002, 0.4, (0, 0), share='stay')
        p.box((0, 2.2, 0.17), (0.28, 0.42, 0.12), CASE2, 'lrtbf', 0.008, 0.4, (0, 1), share='radio')
        p.tube([(0.05, 2.62, 0.25), (0.06, 2.5, 0.23), (0.05, 2.4, 0.2)], 0.012, CABLE, 4, 0.3, (0, 0), share='lead')
    p.at()
    p.box((0, 0.02, 0), (0.6, 0.04, 0.6), ZINC, 'lrtfk', 0.003, 0.3, (0, 1))


def mushroom():
    """a roof's exhaust: a hat of sheet steel on a pipe"""
    p = Part('mushroom', wall=False, floor=True, far=200)
    p.hlathe([(0.13, 0), (0.13, 0.42)], ZINC, (0, 0, 0), 'y', 32), p.hlathe([(0.0, 0.38), (0.24, 0.38), (0.25, 0.4), (0.25, 0.46), (0.2, 0.53), (0.08, 0.57), (0, 0.575)], ZINC, (0, 0, 0), 'y', 36)
    p.ltube([(0, 0, 0), (0, 0.4, 0)], 0.132, 8, 0.5, (0, 1)), p.ltube([(0, 0.39, 0), (0, 0.46, 0), (0, 0.56, 0)], [0.25, 0.25, 0.09], 10, 0.6, (0, 2), 'e', up=(1, 0, 0))


def boxes():
    """the letter boxes of a small block: three by two, stainless"""
    p = Part('boxes', far=60)
    W, H, D = 0.93, 0.52, 0.2
    p.hbox((0, 0, D / 2), (W, H, D), INOX, 0.003)
    for i in range(3):
        for j in range(2):
            x, y = -0.31 + i * 0.31, -0.13 + j * 0.26
            p.hbox((x, y, D + 0.004), (0.296, 0.246, 0.008), INOX, 0.003), p.hbox((x, y + 0.075, D + 0.0085), (0.24, 0.03, 0.002), DARK, 0.0005), p.hbox((x, y + 0.082, D + 0.011), (0.244, 0.03, 0.004), INOX, 0.001, rot(-14))
            p.hbox((x - 0.07, y + 0.02, D + 0.0086), (0.09, 0.022, 0.0012), WHITE, 0.0002), p.hlathe([(0.016, 0), (0.016, 0.012), (0.012, 0.016), (0, 0.016)], DARK, (x + 0.09, y - 0.04, D + 0.008), 'z', 20)
    p.lbox((0, 0, D / 2 + 0.004), (W, H, D + 0.008), 'lrtbf', 0.6, (0, 2), None, 0, None, {'f': 1.4})


def post():
    """one house's letter box on its wall"""
    p = Part('post', far=60)
    p.hbox((0, 0, 0.06), (0.36, 0.26, 0.12), PAINT, 0.008), p.hbox((0, 0.075, 0.121), (0.28, 0.04, 0.006), PAINT, 0.002, rot(-8)), p.hbox((0, 0.05, 0.1205), (0.28, 0.006, 0.002), DARK, 0)
    p.hbox((0.12, -0.06, 0.122), (0.02, 0.02, 0.006), ZINC, 0.003)
    p.lbox((0, 0, 0.061), (0.36, 0.26, 0.124), 'lrtbf', 0.8, (0, 1), None, 0, None, {'f': 1.4})


def canopy():
    """a roof of aluminium over a door, 1.6 × 0.85 m, hung from two rods; y = 0 is its underside at the wall"""
    p = Part('canopy', far=150)
    W, D = 1.6, 0.85
    p.box((0, 0.03, D / 2), (W, 0.055, D), ALU, 'lrtbf', 0.004, 0.55, (0, 2))
    for k in range(9):
        p.hbox((-W / 2 + 0.1 + k * 0.175, 0.002, D / 2), (0.006, 0.004, D - 0.06), DARK, 0)
    p.hbox((0, 0.035, D + 0.004), (W + 0.02, 0.075, 0.016), ALU, 0.004)
    p.hbox((0, 0.08, 0.02), (W, 0.05, 0.02), ALU, 0.003)
    for x in (-0.66, 0.66):
        p.tube([(x, 0.06, D - 0.18), (x, 0.55, 0.02)], 0.008, INOX, 4, 0.5, (0, 0), share='rod'), p.box((x, 0.56, 0.008), (0.05, 0.09, 0.016), INOX, 'lrtbf', 0.003, 0.7, (0, 0), share='plate')


def eaves():
    """a metre of a small roof over a window: folded sheet metal falling outward over a boarded soffit, a flashing where it meets the wall, a bracket"""
    p = Part('eaves', far=150)
    D, T = 0.46, 0.055
    p.at((0, 0.1, 0), rot(14))
    # the metal, its two folds, its nose with the drip
    p.hbox((0, 0.0, D / 2), (1.0, 0.008, D), PAINT, 0.001), p.hbox((0, -T / 2, D), (1.0, T, 0.01), PAINT, 0.003), p.hbox((0, -T - 0.002, D + 0.006), (1.0, 0.008, 0.014), PAINT, 0.002)
    for x in (-0.25, 0.25):
        p.hbox((x, 0.012, D / 2), (0.014, 0.018, D), PAINT, 0.003)
    # the boards under it
    p.hbox((0, -T + 0.012, D / 2), (1.0, 0.01, D - 0.03), SOFFIT, 0.001)
    for z in (0.12, 0.235, 0.35):
        p.hbox((0, -T + 0.0065, z), (1.0, 0.002, 0.005), DARK, 0)
    for x in (-0.4975, 0.4975):
        p.hbox((x, -T / 2, D / 2), (0.005, T, D), PAINT, 0.001)
    p.lbox((0, -T / 2 + 0.002, D / 2), (1.0, T + 0.004, D + 0.012), 'lrtbf', 0.75, (0, 2))
    p.at()
    p.hbox((0, 0.135, 0.006), (1.0, 0.075, 0.012), PAINT, 0.002), p.lbox((0, 0.135, 0.006), (1.0, 0.075, 0.012), 'tf', 0.5, (0, 1))
    p.box((0.36, -0.06, 0.014), (0.028, 0.2, 0.028), PAINT, 'lrbf', 0.002, 0.5, (0, 1), share='leg')
    a, b = np.array([0.36, -0.13, 0.03]), np.array([0.36, -0.045, 0.33])
    p.htube([a, b], 0.0125, PAINT, 8), p.ltube([a, b], 0.0145, 4, 0.5, (0, 1))


def lamp():
    """a lamp by a door: a globe of clouded glass in a dark bracket"""
    p = Part('lamp', far=90)
    p.box((0, 0, 0.012), (0.1, 0.16, 0.024), PAINT, 'lrtbf', 0.004, 0.9, (0, 0)), p.tube([(0, 0.03, 0.02), (0, 0.06, 0.07), (0, 0.055, 0.1)], 0.011, PAINT, 5, 0.6, (0, 0))
    p.hlathe([(0.03, 0.0), (0.05, 0.004), (0.052, 0.016), (0.03, 0.03), (0, 0.032)], PAINT, (0, 0.03, 0.1), 'y', 24), p.hlathe([(0.0, -0.1), (0.03, -0.098), (0.045, -0.085), (0.048, 0.0)], LENS, (0, 0.03, 0.1), 'y', 28)
    p.ltube([(0, -0.072, 0.1), (0, 0.03, 0.1)], [0.044, 0.05], 8, 1.0, (0, 1), 'a', LIT), p.ltube([(0, 0.03, 0.1), (0, 0.062, 0.1)], [0.053, 0.03], 8, 1.0, (0, 1), 'e')


def camera():
    """a camera looking down the street"""
    p = Part('camera', far=50)
    p.box((0, 0, 0.01), (0.08, 0.1, 0.02), CASE2, 'lrtbf', 0.004, 0.9, (0, 0)), p.tube([(0, 0, 0.02), (0, -0.01, 0.09)], 0.014, CASE2, 6, 0.7, (0, 0))
    p.at((0.0, -0.035, 0.12), rot(14, 40))
    p.hcyl((0, 0, -0.07), (0, 0, 0.1), 0.036, CASE2, 24, 0.003), p.hbox((0, 0.032, 0.03), (0.085, 0.006, 0.2), CASE2, 0.002), p.hcyl((0, 0, 0.1), (0, 0, 0.102), 0.03, GLASSY, 24)
    p.ltube([(0, 0, -0.07), (0, 0, 0.1)], 0.036, 8, 0.9, (0, 0), 'ae'), p.lbox((0, 0.032, 0.03), (0.085, 0.007, 0.2), 'lrtbfk', 0.8, (0, 0))
    p.at()


def gutter():
    """a metre of a gutter under the eaves, half round, 12 cm wide; its back rim is y = 0, z = 0"""
    p = Part('gutter', wall=False, far=200)
    r = 0.056
    arc = lambda s, q: (r + r * cos(pi + pi * s) * 1.0) * 1.0
    p.hsheet(lambda s, t: (s - 0.5, -(r + 0.0) * sin(pi * t) * 1.1, 0.0 + r - r * cos(pi * t)), 1, 24, PVC), p.hsheet(lambda s, t: (s - 0.5, -(r - 0.003) * sin(pi * (1 - t)) * 1.1, r - (r - 0.003) * cos(pi * (1 - t))), 1, 24, CASE2)
    p.htube([(-0.5, 0.0, 2 * r), (0.5, 0.0, 2 * r)], 0.0052, PVC, 10)
    for x in (-0.25, 0.25):
        p.hsheet(lambda s, t: (x + (s - 0.5) * 0.02, -(r + 0.004) * sin(pi * t) * 1.12, r - (r + 0.004) * cos(pi * t)), 1, 20, ZINC)
        p.box((x, 0.012, 0.045), (0.02, 0.006, 0.11), ZINC, 'tf', 0.001, 0.6, (0, 0), share='hook')
    p.lsheet(lambda s, t: (s - 0.5, -r * sin(pi * t) * 1.1 - 0.002, r - (r + 0.002) * cos(pi * t)), 1, 7, 0.8, (0, 0), size=(1.0, 0.2)), p.lsheet(lambda s, t: (s - 0.5, -r * sin(pi * t) * 1.1 - 0.002, r - (r + 0.002) * cos(pi * t)), 1, 3, 0.4, (1, 2), size=(1.0, 0.2))
    p.lsheet(lambda s, t: (s - 0.5, -(r - 0.004) * sin(pi * (1 - t)) * 1.0, r - (r - 0.004) * cos(pi * (1 - t))), 1, 4, 0.35, (0, 0), size=(1.0, 0.18))


def pantile(p, x, W, mat_, lod=(0, 0)):
    """the front of one glazed tile: a trough and a roll, its face turned down; y = 0 the eave's edge"""
    wave = lambda s: 0.026 * (cos(2 * pi * min(1, max(0, (s - 0.0) / 0.62))) * -0.5 - 0.5) if s < 0.62 else 0.024 * sin(pi * (s - 0.62) / 0.38)
    at = lambda s, t: (x + (s - 0.5) * W, wave(s) + 0.018 + 0.1 * t, 0.0 - 0.3 * t + 0.0)
    p.hsheet(at, 24, 2, mat_)
    p.hsheet(lambda s, t: (x + (s - 0.5) * W, wave(s) + 0.018 - 0.052 * (1 - t), 0.002), 24, 2, mat_)
    p.hlathe([(0.034, 0), (0.034, 0.012), (0.028, 0.016), (0.014, 0.013), (0, 0.015)], mat_, (x + 0.31 * W, -0.012 + 0.02, 0.0), 'z', 24)


def tiles():
    """the edge of a tiled roof, 1.06 m of it: four tiles' faces with their round ends"""
    p = Part('tiles', wall=False, far=200)
    W = 0.265
    for k in range(4):
        pantile(p, -0.3975 + k * W, W, TILE)
    wave = lambda s: 0.026 * (cos(2 * pi * min(1, max(0, s / 0.62))) * -0.5 - 0.5) if s < 0.62 else 0.024 * sin(pi * (s - 0.62) / 0.38)
    pts = [0, 0.16, 0.31, 0.46, 0.62, 0.71, 0.81, 0.91]
    xs = [(-0.53 + (k + s) * W, wave(s) + 0.018) for k in range(4) for s in pts] + [(0.53, 0.018)]
    n = len(xs) - 1
    for lod, idx in (((0, 0), range(n + 1)), ((1, 2), [0, n])):
        idx = list(idx)
        for a, b in zip(idx, idx[1:]):
            f = lambda i: xs[i]
            (ax, ay), (bx, by) = f(a), f(b)
            if lod[0]:
                ay = by = 0.03
            sh = None if lod[0] else ('s', a % 8, a // 8)
            p.lquad((ax, ay - 0.055, 0.004), (bx, by - 0.055, 0.004), (bx, by, 0.004), (ax, ay, 0.004), 1.0, 0, lod)
            p.lquad((ax, ay, 0.004), (bx, by, 0.004), (bx, by + 0.1, -0.3), (ax, ay + 0.1, -0.3), 0.55, 0, lod)
    for k in range(4):
        c = (-0.53 + (k + 0.81) * W, 0.008)
        ring = [(c[0] + 0.034 * cos(2 * pi * q / 8), c[1] + 0.034 * sin(2 * pi * q / 8), 0.017) for q in range(8)]
        p.lfan(ring, (0, 0, 1), 1.2, (0, 0))
        for q in range(8):
            a, b = ring[q], ring[(q + 1) % 8]
            p.lquad((a[0], a[1], 0.0), (b[0], b[1], 0.0), b, a, 0.6, 0, (0, 0), share='rim')


def ridge():
    """a metre of a tiled ridge: flat courses under a round cap; its foot is y = 0"""
    p = Part('ridge', wall=False, far=200)
    for k, w in enumerate((0.26, 0.235, 0.21)):
        p.hbox((0, 0.02 + k * 0.036, 0), (1.0, 0.03, w), TILE, 0.004)
    for k in range(4):
        p.hsheet(lambda s, t: (-0.5 + (k + s) * 0.25 - 0.0, 0.112 + 0.075 * sin(pi * t) + 0.004 * s, 0.085 * cos(pi * t) * 1.0), 2, 18, TILE), p.hsheet(lambda s, t: (-0.5 + (k + 0.86 + s * 0.14) * 0.25, 0.114 + 0.084 * sin(pi * t), 0.094 * cos(pi * t)), 1, 18, TILE)
    p.lbox((0, 0.056, 0), (1.0, 0.112, 0.25), 'lrfk', 0.6, (0, 2)), p.lsheet(lambda s, t: (s - 0.5, 0.112 + 0.08 * sin(pi * t), 0.09 * cos(pi * t)), 1, 6, 0.7, (0, 0), size=(1.0, 0.27)), p.lsheet(lambda s, t: (s - 0.5, 0.112 + 0.08 * sin(pi * t), 0.09 * cos(pi * t)), 1, 2, 0.35, (1, 2), size=(1.0, 0.27))
    p.lfan([(0.5, 0.112, 0.09), (0.5, 0.175, 0.05), (0.5, 0.192, 0), (0.5, 0.175, -0.05), (0.5, 0.112, -0.09)], (1, 0, 0), 0.6, (0, 1)), p.lfan([(-0.5, 0.112, 0.09), (-0.5, 0.175, 0.05), (-0.5, 0.192, 0), (-0.5, 0.175, -0.05), (-0.5, 0.112, -0.09)], (-1, 0, 0), 0.6, (0, 1))


def hook():
    """where the wire from the pole takes hold of a house: a bracket, two insulators"""
    p = Part('hook', far=70)
    p.box((0, 0, 0.012), (0.06, 0.12, 0.024), ZINC, 'lrtbf', 0.003, 0.9, (0, 0)), p.box((0, 0.02, 0.09), (0.3, 0.03, 0.03), ZINC, 'lrtbfk', 0.002, 0.8, (0, 0)), p.box((0, 0.02, 0.05), (0.03, 0.03, 0.07), ZINC, 'lrtb', 0.002, 0.6, (0, 0))
    for x in (-0.11, 0.0, 0.11):
        p.hlathe([(0.0, 0.0), (0.022, 0.0), (0.026, 0.012), (0.014, 0.024), (0.024, 0.036), (0.024, 0.052), (0.012, 0.062), (0, 0.062)], CERAMIC, (x, 0.035, 0.09), 'y', 20), p.ltube([(x, 0.035, 0.09), (x, 0.065, 0.09), (x, 0.097, 0.09)], [0.025, 0.018, 0.02], 6, 0.9, (0, 0), 'e', share='ins', up=(1, 0, 0))


def heater():
    """a gas water heater on the wall with its pipes; the middle of its body"""
    p = Part('heater', far=110)
    W, H, D = 0.35, 0.6, 0.22
    p.hbox((0, 0, D / 2), (W, H, D), CASE, 0.01), p.hbox((0, 0.02, D + 0.001), (W - 0.02, 0.003, 0.002), DARK, 0)
    p.hbox((0.02, 0.2, D + 0.012), (0.2, 0.085, 0.028), INOX, 0.004), p.hbox((0.02, 0.2, D + 0.024), (0.17, 0.06, 0.006), DARK, 0.002)
    for k in range(5):
        p.hbox((0.02, 0.178 + k * 0.011, D + 0.0275), (0.17, 0.002, 0.004), INOX, 0)
    p.hbox((-0.08, -0.16, D + 0.0012), (0.1, 0.1, 0.001), WHITE, 0)
    for k in range(6):
        p.hbox((-0.085, -0.125 - k * 0.013, D + 0.0019), (0.075 - 0.02 * (k % 2), 0.0035, 0.0005), DARK, 0)
    for k in range(6):
        p.hbox((0.08, -0.2 - k * 0.011, D + 0.0006), (0.1, 0.004, 0.002), DARK, 0)
    p.lbox((0, 0, D / 2), (W, H, D), 'lrtbf', 0.75, (0, 2), None, 0, None, {'f': 1.25}), p.lbox((0.02, 0.2, D + 0.012), (0.2, 0.085, 0.03), 'lrtbf', 1.1, (0, 0))
    for x, m_, r in ((-0.11, TAPE, 0.017), (-0.05, TAPE, 0.014), (0.02, GREYPVC, 0.012), (0.09, STEEL, 0.012)):
        p.tube([(x, -H / 2, 0.1), (x, -H / 2 - 0.2, 0.1), (x, -H / 2 - 0.27, 0.06), (x, -H / 2 - 0.27, 0.0)], r, m_, 5, 0.6, (0, 0))


def door(name, panel, mat_, wide=0.88, tall=2.05):
    """a front door in its frame: opens to the street; y = 0 its threshold"""
    p = Part(name, far=160)
    F, W, H = 0.05, wide, tall
    for x in (-W / 2 - F / 2, W / 2 + F / 2):
        p.box((x, H / 2 + F / 2, 0.035), (F, H + F, 0.07), ALU, 'lrf', 0.003, 0.7, (0, 1), share='jamb')
    p.box((0, H + F / 2, 0.035), (W, F, 0.07), ALU, 'btf', 0.003, 0.7, (0, 1)), p.box((0, 0.012, 0.045), (W, 0.024, 0.09), INOX, 'tf', 0.003, 0.7, (0, 0))
    p.hbox((0, H / 2 + 0.012, 0.02), (W - 0.008, H - 0.028, 0.04), mat_, 0.002)
    panel(p, W, H, 0.04)
    p.lquad((-W / 2, 0.02, 0.043), (W / 2, 0.02, 0.043), (W / 2, H, 0.043), (-W / 2, H, 0.043), 0.85, 0, (0, 1)), p.lquad((-W / 2 - F, 0, 0.07), (W / 2 + F, 0, 0.07), (W / 2 + F, H + F, 0.07), (-W / 2 - F, H + F, 0.07), 0.4, 0, (2, 2))
    return p


def handle(p, x, y, z, long=0.0, m=None):
    m = m or DARK
    if long:
        p.hbox((x, y, z + 0.045), (0.022, long, 0.018), m, 0.005)
        for s in (-1, 1):
            p.hbox((x, y + s * (long / 2 - 0.05), z + 0.02), (0.018, 0.03, 0.04), m, 0.003)
        p.lbox((x, y, z + 0.04), (0.024, long, 0.03), 'lrtbf', 0.9, (0, 0)), [p.hbox((x, y + s * (long / 2 + 0.05), z + 0.004), (0.034, 0.05, 0.01), INOX, 0.004) for s in (-1, 1)]
    else:
        p.hbox((x, y, z + 0.006), (0.05, 0.2, 0.012), INOX, 0.004), p.htube([(x, y, z + 0.01), (x, y, z + 0.05), (x - 0.12 * np.sign(x), y, z + 0.055)], 0.0095, INOX, 12), p.hlathe([(0.014, 0), (0.014, 0.006), (0, 0.007)], ZINC, (x, y - 0.06, z + 0.012), 'z', 16)
        p.lbox((x, y, z + 0.006), (0.05, 0.2, 0.014), 'lrtbf', 1.0, (0, 0)), p.lbox((x - 0.06 * np.sign(x), y, z + 0.055), (0.14, 0.02, 0.02), 'lrtbfk', 0.8, (0, 0))


def door1():
    """a house's: grooves of wood grain, a slit of glass, a long bar"""
    def panel(p, W, H, z):
        for x in (-0.25, -0.08, 0.09, 0.26):
            p.hbox((x, H / 2, z), (0.006, H - 0.05, 0.004), DARK, 0.001)
        p.hbox((0.16 + 0.015, H * 0.55, z + 0.002), (0.09, 1.35, 0.008), ALU, 0.002), p.hbox((0.175, H * 0.55, z + 0.0045), (0.066, 1.32, 0.005), GLASSY, 0.001)
        handle(p, -0.35, 1.0, z, 0.55)
    door('door1', panel, WOOD)


def door2():
    """a house's of the eighties: pressed frames in aluminium, a knob"""
    def panel(p, W, H, z):
        for x in (-0.2, 0.2):
            for y0, y1 in ((0.15, 0.8), (0.95, 1.9)):
                cy, h = (y0 + y1) / 2, y1 - y0
                p.hbox((x, cy, z), (0.3, h, 0.008), PAINT, 0.004), p.hbox((x, cy, z + 0.002), (0.25, h - 0.05, 0.012), PAINT, 0.006), p.hbox((x, cy, z + 0.006), (0.2, h - 0.1, 0.009), PAINT, 0.004)
        handle(p, 0.36, 1.0, z)
    door('door2', panel, PAINT)


def door3():
    """a flat's of steel: a letter slot, a spy hole, its closer, the number"""
    def panel(p, W, H, z):
        p.hbox((0, 0.92, z + 0.003), (0.3, 0.06, 0.008), INOX, 0.003), p.hbox((0, 0.925, z + 0.008), (0.25, 0.03, 0.005), INOX, 0.002, rot(-10)), p.hlathe([(0.012, 0), (0.011, 0.004), (0.005, 0.005), (0, 0.005)], BRASS, (0, 1.5, z), 'z', 16)
        p.hbox((0.02, 1.68, z + 0.001), (0.12, 0.05, 0.003), WHITE, 0.001)
        for k in range(3):
            p.hbox((-0.012 + k * 0.03, 1.68, z + 0.0028), (0.016, 0.026, 0.0008), DARK, 0)
        p.box((-0.27, H - 0.07, z + 0.03), (0.24, 0.05, 0.06), ALU, 'lrtbf', 0.006, 0.8, (0, 0))
        handle(p, 0.36, 0.98, z)
    door('door3', panel, PAINT, 0.82, 1.98)


def bell():
    """the bell with its eye, and the name on the wall beside a door"""
    p = Part('bell', far=40)
    p.box((0, 0, 0.012), (0.1, 0.14, 0.024), CASE2, 'lrtbf', 0.005, 1.6, (0, 0)), p.hlathe([(0.02, 0), (0.019, 0.003), (0, 0.004)], GLASSY, (0, 0.035, 0.024), 'z', 24), p.hbox((0.0, -0.035, 0.026), (0.04, 0.03, 0.004), WHITE, 0.003)
    for k in range(4):
        p.hbox((0, 0.0 - k * 0.004, 0.0245), (0.035, 0.0015, 0.001), DARK, 0)


def fence():
    """a metre of an aluminium fence on a garden wall, 0.75 m high"""
    p = Part('fence', wall=False, far=130)
    for y in (0.08, 0.62):
        p.box((0, y, 0), (1.0, 0.034, 0.024), ALU, 'tbfk', 0.002, 0.6, (0, 0), share='rail')
    bars(p, 1.0, 0.72, 0.016, 8, ALU, 0.018, 0.012, 0.0), p.box((-0.5, 0.36, -0.02), (0.04, 0.74, 0.03), ALU, 'lrtfk', 0.003, 0.6, (0, 0))
    p.lquad((-0.5, 0, 0.026), (0.5, 0, 0.026), (0.5, 0.75, 0.026), (-0.5, 0.75, 0.026), 0.6, CUT | TINT | BOTH, (1, 2))


def gate():
    """one leaf of a front yard's gate, 0.6 × 1.15 m, hung on its left"""
    p = Part('gate', wall=False, far=130)
    W, H = 0.6, 1.15
    for x in (0.02, W - 0.02):
        p.box((x, H / 2, 0), (0.04, H, 0.032), ALU, 'lrtfk', 0.003, 0.7, (0, 0), share='stile')
    for y in (0.05, 0.62, H - 0.03):
        p.box((W / 2, y, 0), (W - 0.08, 0.04, 0.026), ALU, 'tbfk', 0.003, 0.7, (0, 0), share='rail')
    for k in range(5):
        x = 0.095 + k * 0.1025
        p.box((x, H / 2, 0), (0.018, H - 0.1, 0.014), ALU, 'lrfk', 0.001, 0.5, (0, 0), share='bar')
    p.box((W - 0.05, 0.75, 0.03), (0.03, 0.12, 0.04), INOX, 'lrtbf', 0.004, 0.9, (0, 0))
    p.lquad((0, 0, 0.018), (W, 0, 0.018), (W, H, 0.018), (0, H, 0.018), 0.6, CUT | TINT | BOTH, (1, 2))


def shed():
    """two metres of a roof for bicycles or a car: posts, a beam, brown plastic between ribs, falling to the front; its back is z = 0"""
    p = Part('shed', wall=False, floor=True, far=230)
    D, H = 1.9, 2.1
    for x in (-0.96,):
        p.box((x, H / 2, 0.08), (0.08, H, 0.08), ALU, 'lrfk', 0.004, 0.4, (0, 2)), p.box((x, H + 0.06, D / 2), (0.06, 0.1, D), ALU, 'lrtbf', 0.004, 0.4, (0, 1), rot(4))
    p.at((0, H + 0.14, 0), rot(4))
    p.hbox((0, 0, D / 2), (2.0, 0.006, D), POLY, 0.001), p.lbox((0, 0, D / 2), (2.0, 0.008, D), 'tb', 0.3, (0, 2))
    for k in range(5):
        p.box((-1 + k * 0.5, 0.008, D / 2), (0.032, 0.03, D), ALU, 'lrtbf', 0.003, 0.35, (0, 1), share='rib')
    for z in (0.02, D - 0.01):
        p.box((0, 0.0, z), (2.0, 0.06, 0.04), ALU, 'lrtbfk', 0.004, 0.4, (0, 2), share='beam')
    p.at()


def case():
    """the case over a window's roller shutter, a metre of it; y = 0 its underside"""
    p = Part('case', far=130)
    p.hbox((0, 0.12, 0.1), (1.0, 0.24, 0.2), ALU, 0.008), p.hbox((0, 0.045, 0.2005), (1.0, 0.003, 0.002), DARK, 0), p.hbox((0, 0.002, 0.1), (0.96, 0.006, 0.05), DARK, 0)
    p.lbox((0, 0.12, 0.1), (1.0, 0.24, 0.2), 'lrtbf', 0.55, (0, 2), None, 0, None, {'f': 1.2, 'b': 0.7})


def shutters():
    """the wooden or metal case the night's shutters slide into, beside a window: 0.8 × 1.2 m, scaled"""
    p = Part('shutters', far=130)
    p.hbox((0, 0.6, 0.06), (0.8, 1.2, 0.12), PAINT, 0.004)
    for k in range(13):
        p.hbox((0, 0.05 + k * 0.0915, 0.121), (0.76, 0.006, 0.006), PAINT, 0.002)
    for x in (-0.385, 0.385):
        p.hbox((x, 0.6, 0.124), (0.03, 1.2, 0.012), PAINT, 0.002)
    p.lbox((0, 0.6, 0.062), (0.8, 1.2, 0.124), 'lrtbf', 0.55, (0, 2), None, 0, None, {'f': 1.2})


def sill():
    """a metre of a window's sill of aluminium, falling outward; its back upper edge is the origin"""
    p = Part('sill', far=90)
    p.hsheet(lambda s, t: (s - 0.5, -0.022 * (1 - t), 0.075 * (1 - t)), 1, 1, ALU), p.hbox((0, -0.034, 0.0755), (1.0, 0.024, 0.003), ALU, 0.001), p.hbox((0, -0.035, 0.035), (1.0, 0.004, 0.07), ALU, 0)
    p.lquad((-0.5, -0.022, 0.077), (0.5, -0.022, 0.077), (0.5, 0, 0), (-0.5, 0, 0), 0.7, 0, (0, 1)), p.lquad((-0.5, -0.046, 0.077), (0.5, -0.046, 0.077), (0.5, -0.022, 0.077), (-0.5, -0.022, 0.077), 0.7, 0, (0, 1)), p.lquad((-0.5, -0.046, 0), (0.5, -0.046, 0), (0.5, -0.046, 0.077), (-0.5, -0.046, 0.077), 0.5, 0, (0, 0))


def swing():
    """two steel arms with their plates that carry a sign out over the street, 0.3 m apart from the wall to the sign"""
    p = Part('swing', far=110)
    for y in (0.0,):
        p.box((0, y, 0.16), (0.05, 0.05, 0.32), STEEL, 'lrtb', 0.003, 0.7, (0, 1)), p.box((0, y, 0.006), (0.14, 0.14, 0.012), STEEL, 'lrtbf', 0.002, 0.7, (0, 1))
        for a in (-0.045, 0.045):
            for q in (-0.045, 0.045):
                p.hlathe([(0.01, 0), (0.01, 0.008), (0.005, 0.009), (0.005, 0.016), (0, 0.016)], ZINC, (a, y + q, 0.012), 'z', 6)


def shaft():
    """the flush door before a flat's pipes and meters, beside its own on the gallery: louvres, a key's plate; y = 0 the floor"""
    p = Part('shaft', far=120)
    W, H, z = 0.42, 1.94, 0.022
    p.hbox((0, H / 2, 0.006), (W + 0.05, H + 0.05, 0.012), PAINT, 0.003), p.hbox((0, H / 2, 0.012), (W + 0.004, H + 0.004, 0.0125), DARK, 0), p.hbox((0, H / 2, z / 2), (W, H, z), PAINT, 0.003)
    for y0 in (0.16, 1.62):
        p.hbox((0, y0 + 0.08, z), (0.26, 0.17, 0.004), DARK, 0.002)
        for k in range(7):
            p.hbox((0, y0 + 0.012 + k * 0.0225, z + 0.002), (0.25, 0.012, 0.006), PAINT, 0.001, rot(-28))
    p.hbox((W / 2 - 0.045, 1.0, z + 0.001), (0.04, 0.1, 0.004), INOX, 0.004), p.hbox((W / 2 - 0.045, 1.0, z + 0.004), (0.022, 0.06, 0.004), DARK, 0.004), p.hlathe([(0.008, 0), (0.008, 0.002), (0, 0.0025)], INOX, (W / 2 - 0.045, 0.92, z + 0.001), 'z', 16)
    p.hbox((-0.06, 1.36, z + 0.0006), (0.1, 0.035, 0.0012), WHITE, 0)
    for k in range(4):
        p.hbox((-0.093 + k * 0.022, 1.36, z + 0.0013), (0.013, 0.018, 0.0005), DARK, 0)
    for y in (0.22, 1.72):
        p.hcyl((-W / 2, y - 0.05, z), (-W / 2, y + 0.05, z), 0.006, INOX, 12)
    p.lquad((-W / 2 - 0.025, -0.025, z), (W / 2 + 0.025, -0.025, z), (W / 2 + 0.025, H + 0.025, z), (-W / 2 - 0.025, H + 0.025, z), 0.85, 0, (0, 2))
    p.lbox((0, H / 2, z / 2), (W + 0.05, H + 0.05, z), 'lrt', 0.3, (0, 0))


def tube():
    """a lamp under a gallery's ceiling (y = 0), as long as x: a white case with the clouded cover of its tube"""
    p = Part('tube', wall=False, far=110)
    p.box((0, -0.018, 0), (0.64, 0.036, 0.13), CASE2, 'lrfk', 0.004, 0.7, (0, 0))
    p.hsheet(lambda s, t: ((s - 0.5) * 0.6, -0.036 - 0.036 * sin(pi * t), -0.052 * cos(pi * t)), 2, 24, OPAL)
    for x in (-0.3, 0.3):
        p.hbox((x, -0.05, 0), (0.012, 0.03, 0.1), CASE2, 0.004)
    p.lbox((0, -0.053, 0), (0.6, 0.036, 0.104), 'lrfkb', 0.7, (0, 1), None, LIT)


# ------------------------------------------------------------------------- what fills the walls of the lanes (12-26)

IRON = mat('iron', '#9da2a2', 0.44, vary=0.22, dirt=0.7, run=0.55, rust=0.2, spots=0.25, grain=0.05, scale=90, dirt_colour='#1d1712')
GREASE = mat('grease', '#3a2f24', 0.4, vary=0.3, dirt=0.8, run=0.9, spots=0.5, grain=0.2, scale=200, dirt_colour='#0f0b07')
HOSE = mat('hose', '#dfe4e0', 0.42, tint=1, vary=0.1, dirt=0.5, run=0.1)
BOTTLE = mat('bottle', '#9ea3a4', 0.5, vary=0.08, dirt=0.6, run=0.45, rust=0.34, wear=0.2, grain=0.1, scale=250)
TIN = mat('tin', '#b9b8b0', 0.6, tint=1, vary=0.2, dirt=0.7, run=0.7, rust=0.6, spots=0.3, grain=0.12, scale=200)
BAMBOO = mat('bamboo', '#a9925f', 0.55, vary=0.2, dirt=0.4, run=0.1, grain=0.2, scale=200, fibre=(1, 0.05, 1))
SHAFT = mat('shaft', '#8fa9b8', 0.4, vary=0.06, dirt=0.5, run=0.1, wear=0.1)
SOFFIT = mat('soffit', '#cbc7bb', 0.75, vary=0.08, dirt=0.5, run=0.0, spots=0.2, grain=0.1, scale=200)
STRAW = mat('straw', '#9c7c43', 0.85, vary=0.3, dirt=0.5, run=0, grain=0.6, scale=500, fibre=(1, 0.04, 1))


def flange(p, y, R=0.2, z=0.28, m=IRON):
    """a ring of angle iron where two lengths of a duct are bolted together"""
    for x, s in ((-R - 0.012, 1), (R + 0.012, -1)):
        p.hbox((x, y, z), (0.026, 0.034, 2 * R - 0.004), ZINC, 0.001)
    for q in (z - R - 0.012, z + R + 0.012):
        p.hbox((0, y, q), (2 * R + 0.05, 0.034, 0.026), ZINC, 0.001)
    for k in range(5):
        p.hlathe([(0.008, 0), (0.008, 0.005), (0, 0.006)], ZINC, (-R + 0.02 + k * (2 * R - 0.04) / 4, y, z + R + 0.025), 'z', 6)


def iron():
    """a metre of a kitchen's duct of sheet iron, 0.4 m square, 8 cm off the wall; its flange at y = 0, its strap to the wall in the middle"""
    p = Part('iron', far=230)
    R, z = 0.2, 0.28
    # (each face is creased from corner to corner, so that it does not drum)
    for a in range(4):
        c, q = cos(a * pi / 2), sin(a * pi / 2)
        at = lambda s, t, c=c, q=q: (lambda x, d: (x * c + d * q, t, z - x * q + d * c))((s - 0.5) * 2 * R, R + 0.012 * max(0, 1 - 2 * max(abs(s - 0.5), abs(t - 0.5))))
        p.hsheet(at, 16, 16, IRON)
    flange(p, 0.0), flange(p, 1.0)
    for x in (-R - 0.004, R + 0.004):
        p.hbox((x, 0.5, z), (0.008, 1.0, 0.03), IRON, 0.001)
    p.hbox((0, 0.55, z + R + 0.018), (2 * R + 0.12, 0.04, 0.005), ZINC, 0.001)
    for x in (-R - 0.045, R + 0.045):
        p.hbox((x, 0.55, (z + R) / 2 + 0.01), (0.036, 0.04, z + R + 0.02), ZINC, 0.001)
    p.lbox((0, 0.5, z), (2 * R + 0.004, 1.0, 2 * R + 0.02), 'lrf', 0.55, (0, 2)), p.lbox((0, 0.5, z), (2 * R + 0.004, 1.0, 2 * R + 0.004), 'k', 0.2, (0, 0))
    p.lbox((0, 0.0, z), (2 * R + 0.052, 0.036, 2 * R + 0.056), 'lrtbf', 0.6, (0, 1)), p.lbox((0, 0.55, (z + R) / 2 + 0.012), (2 * R + 0.13, 0.042, z + R + 0.024), 'lrtbf', 0.5, (0, 1))


def elbow():
    """where such a duct comes out of the wall and turns up: its upper end is y = 0, the hole in the wall 0.75 to 0.35 m under it"""
    p = Part('elbow', far=230)
    R, z = 0.2, 0.28
    out = [(0.08 + 0.4 * cos(a), -0.35 - 0.4 * sin(a)) for a in np.linspace(0, pi / 2, 9)]          # the outer curve, from the front down to the bottom (z, y)
    side = [(0.08, -0.35), (0.0, -0.35), (0.0, -0.75)] + out[::-1] + [(0.48, 0), (0.08, 0)]
    for x in (-R, R):
        n = len(side)
        p._hi(IRON, 0.001).add([p.P((x + q, y, a)) for q in (-0.0015, 0.0015) for a, y in side], [tuple(range(n)), tuple(range(n, 2 * n))[::-1]] + [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)])
    curve_ = [(0.0, -0.75)] + out[::-1] + [(0.48, 0)]
    for (a, b), (c, d) in zip(curve_, curve_[1:]):
        p.hsheet(lambda s, t: (-R + 2 * R * s, b + (d - b) * t, a + (c - a) * t), 2, 1, IRON)
    p.hsheet(lambda s, t: (-R + 2 * R * s, -0.35, 0.08 * t), 1, 1, IRON), p.hsheet(lambda s, t: (R - 2 * R * s, -0.35 + 0.35 * t, 0.08), 1, 1, IRON)
    # seams across the bend, a collar on the wall, a door for cleaning with its grease
    for a in np.linspace(0.25, pi / 2 - 0.2, 4):
        p.hbox((0, -0.35 - 0.402 * sin(a), 0.08 + 0.402 * cos(a)), (2 * R + 0.012, 0.012, 0.012), IRON, 0.002, rot(math.degrees(a)))
    for x in (-R - 0.03, R + 0.03):
        p.hbox((x, -0.55, 0.012), (0.06, 0.4, 0.004), ZINC, 0.001)
    for y in (-0.78, -0.32):
        p.hbox((0, y, 0.013), (2 * R + 0.12, 0.06, 0.006), ZINC, 0.001)
    p.hbox((0.0, -0.17, 0.484), (0.24, 0.2, 0.012), IRON, 0.003), p.hbox((0.0, -0.17, 0.492), (0.1, 0.014, 0.014), ZINC, 0.003)
    for x in (-0.09, 0.09):
        p.htube(curve([(x, -0.27, 0.486), (x + 0.008, -0.36, 0.484), (x - 0.004, -0.45, 0.47)], 5), 0.007, GREASE, 8)
    for x, n in ((-R - 0.0015, (-1, 0, 0)), (R + 0.0015, (1, 0, 0))):
        ring = [(x, -0.35, 0.08), (x, -0.35, 0.0), (x, -0.75, 0.0)] + [(x, y, a) for a, y in out[::-2]] + [(x, 0, 0.48), (x, 0, 0.08)]
        p.lfan(ring, n, 0.55, (0, 1), 0, f'side{x > 0}')
    q = [(0.0, -0.75)] + out[::-2] + [(0.482, 0)]
    for (a, b), (c, d) in zip(q, q[1:]):
        p.lquad((-R, b, a), (R, b, a), (R, d, c), (-R, d, c), 0.6, 0, (0, 1))
    p.lbox((0, -0.55, 0.008), (2 * R + 0.12, 0.52, 0.015), 'lrtbf', 0.4, (0, 0))
    p.lbox((0, -0.375, 0.24), (2 * R, 0.75, 0.48), 'lrfb', 0.3, (2, 2))


def cowl():
    """the hat on such a duct's upper end (y = 0): a pyramid of sheet iron on four straps"""
    p = Part('cowl', far=260)
    R, z = 0.2, 0.28
    flange(p, 0.0)
    for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        p.hbox((a * (R - 0.01), 0.1, z + b * (R - 0.01)), (0.03, 0.24, 0.004), ZINC, 0.001)
        p.box((a * (R - 0.01), 0.1, z + b * (R - 0.01)), (0.03, 0.24, 0.03), ZINC, 'lrf', 0, 0.4, (0, 0), share='strap')
    p.hbox((0, 0.0, z), (2 * R - 0.02, 0.004, 2 * R - 0.02), GREASE, 0)
    H = 0.33
    c = [(-H, 0.2, z + H), (H, 0.2, z + H), (H, 0.2, z - H), (-H, 0.2, z - H)]
    for i in range(4):
        a, b = np.array(c[i]), np.array(c[(i + 1) % 4])
        e = np.array([0, 0.36, z])
        p.hsheet(lambda s, t: a + (b - a) * (s * (1 - t) + 0.5 * t) + (e - (a + b) / 2) * t, 8, 8, IRON)
        p.hsheet(lambda s, t: a + (b - a) * s + np.array([0, -0.03 * (1 - t), 0]), 4, 1, IRON)
        p.lfan([a, b, e], unit(np.cross(b - a, e - a)), 0.5, (0, 2), 0, f'roof{i}'), p.lquad(a + [0, -0.03, 0], b + [0, -0.03, 0], b, a, 0.5, 0, (0, 1))
    p.hsheet(lambda s, t: (-H + 2 * H * s, 0.171, z - H + 2 * H * t), 6, 6, GREASE), p.lquad((-H, 0.17, z - H), (H, 0.17, z - H), (H, 0.17, z + H), (-H, 0.17, z + H), 0.5, 0, (0, 2))
    p.lbox((0, 0.0, z), (2 * R + 0.05, 0.036, 2 * R + 0.05), 'lrtbf', 0.6, (0, 2))


def fan():
    """a kitchen's fan in its square of steel: three leaves half open, black with grease; its middle is the hole"""
    p = Part('fan', far=120)
    W, D = 0.36, 0.13
    p.hbox((0, 0, 0.004), (W + 0.05, W + 0.05, 0.008), ZINC, 0.002)
    for x, y, w, h in ((-W / 2, 0, 0.012, W), (W / 2, 0, 0.012, W), (0, W / 2, W, 0.012), (0, -W / 2, W, 0.012)):
        p.hbox((x, y, D / 2), (w, h, D), ZINC, 0.002)
    p.hbox((0, 0, 0.012), (W, W, 0.004), DARK, 0), grille(p, 0, 0, 0.055, 0.145, GREASE, 5, 6, 0.0022, 0.2, 0.05, 4)
    for k in range(3):
        y = 0.12 - 0.115 * k
        p.hsheet(lambda s, t: ((s - 0.5) * (W - 0.02), y - 0.115 * (1 - t) * cos(0.95), 0.045 + 0.115 * (1 - t) * sin(0.95) - 0.0), 10, 8, GREASE if k else ZINC)
    for x in (-0.07, 0.02, 0.1):
        p.htube(curve([(x, -W / 2, 0.11), (x + 0.004, -W / 2 - 0.02, 0.1), (x, -W / 2 - 0.045, 0.02)], 4), 0.006, GREASE, 8)
    p.lbox((0, 0, 0.005), (W + 0.05, W + 0.05, 0.01), 'lrtbf', 0.7, (0, 1), None, 0, None, {'f': 0.6}), p.lbox((0, 0, D / 2), (W, W, D), 'lrtbf', 0.8, (0, 2), None, 0, None, {'f': 1.3})


def bottles():
    """two bottles of gas on a slab, chained to the wall, the regulator over them; y = 0 the ground, the wall is z = 0"""
    p = Part('bottles', floor=True, far=150)
    p.box((0, 0.045, 0.25), (0.86, 0.09, 0.46), BOARD, 'lrtf', 0.01, 0.4, (0, 1))
    y0, r, h = 0.09, 0.184, 0.98
    body = [(0.0, 0.03), (r * 0.8, 0.03), (r * 0.97, 0.07), (r, 0.12), (r, h - 0.16), (r * 0.96, h - 0.08), (r * 0.78, h - 0.02), (r * 0.3, h + 0.01), (0, h + 0.012)]
    for i, x in enumerate((-0.2, 0.2)):
        c = (x, y0, 0.25)
        p.hlathe(body, BOTTLE, c, 'y', 48)
        p.hlathe([(r * 0.82, 0.0), (r * 0.82, 0.07), (r * 0.79, 0.07), (r * 0.79, 0.0)], BOTTLE, c, 'y', 40)
        p.hlathe([(r * 0.62, h - 0.02), (r * 0.62, h + 0.14), (r * 0.59, h + 0.14), (r * 0.59, h - 0.02)], BOTTLE, c, 'y', 40)
        p.hlathe([(0.022, h), (0.022, h + 0.06), (0.032, h + 0.062), (0.032, h + 0.09), (0.012, h + 0.1), (0, h + 0.1)], BRASS, c, 'y', 16)
        # its band of letters, a date
        p.hlathe([(r + 0.0008, 0.62), (r + 0.0008, 0.74)], WHITE, c, 'y', 48)
        p.hlathe([(r + 0.0012, 0.665), (r + 0.0012, 0.7)], RED, c, 'y', 48)
        for lod, m in (((0, 0), 12), ((1, 1), 8), ((2, 2), 5)):
            p.ltube([(x, y0 + 0.03, 0.25), (x, y0 + h - 0.09, 0.25)], r * (1.01 if m > 6 else 1.04), m, 0.55, lod, share='body')
            p.ltube([(x, y0 + h - 0.09, 0.25), (x, y0 + h - 0.015, 0.25), (x, y0 + h + 0.01, 0.25)], [r * 1.01, r * 0.74, 0.02], m, 0.55, lod, share='neck')
        p.ltube([(x, y0 + h - 0.02, 0.25), (x, y0 + h + 0.14, 0.25)], r * 0.625, 9, 0.6, (0, 1), flags=BOTH, share='collar')
    # the chain, the hoses to the regulator, the pipe into the wall
    p.htube(curve([(-0.42, 0.86, 0.01), (-0.37, 0.84, 0.34), (-0.2, 0.83, 0.44), (0, 0.82, 0.41), (0.2, 0.83, 0.44), (0.37, 0.84, 0.34), (0.42, 0.86, 0.01)], 8), 0.006, ZINC, 8)
    p.ltube([(-0.42, 0.86, 0.01), (-0.38, 0.84, 0.33), (-0.2, 0.83, 0.442), (0, 0.82, 0.41), (0.2, 0.83, 0.442), (0.38, 0.84, 0.33), (0.42, 0.86, 0.01)], 0.008, 3, 0.4, (0, 0))
    p.box((0, 1.36, 0.05), (0.13, 0.12, 0.07), BOTTLE, 'lrtbf', 0.02, 0.8, (0, 1))
    for x in (-0.2, 0.2):
        way = curve([(x, 1.15, 0.25), (x * 0.9, 1.27, 0.2), (x * 0.5, 1.33, 0.08), (x * 0.25, 1.35, 0.05)], 5)
        p.htube(way, 0.008, RED if x < 0 else CABLE, 8), p.ltube([way[0], way[5], way[10], way[-1]], 0.009, 4, 0.5, (0, 0), share='hose')
    p.tube([(0, 1.42, 0.05), (0, 1.66, 0.05), (0, 1.69, 0.0)], 0.014, STEEL, 5, 0.6, (0, 0))


def hose():
    """a tap on its pipe out of the ground, a garden hose wound over a hook beside it; y = 0 the ground"""
    p = Part('hose', floor=True, far=90)
    p.htube([(-0.2, 0, 0.05), (-0.2, 0.62, 0.05)], 0.017, PVC, 14), p.ltube([(-0.2, 0, 0.05), (-0.2, 0.62, 0.05)], 0.018, 5, 0.6, (0, 1))
    p.htube(curve([(-0.2, 0.6, 0.05), (-0.2, 0.61, 0.12), (-0.2, 0.585, 0.165), (-0.2, 0.55, 0.17)], 5), 0.013, INOX, 12), p.hlathe([(0.026, 0), (0.028, 0.012), (0.01, 0.018), (0.01, 0.04)], INOX, (-0.2, 0.618, 0.1), 'y', 16)
    p.lbox((-0.2, 0.6, 0.11), (0.045, 0.075, 0.13), 'lrtf', 1.0, (0, 0))
    p.hbox((0.12, 0.98, 0.05), (0.03, 0.05, 0.1), ZINC, 0.004)
    rng = np.random.default_rng(11)
    pts = []
    for i in range(7):
        R, dx, dy = 0.17 + rng.uniform(-0.02, 0.03), rng.uniform(-0.015, 0.015), rng.uniform(-0.03, 0.02)
        for k in range(24):
            a = pi / 2 + 2 * pi * k / 24
            pts.append((0.12 + dx + R * cos(a) * 0.86, 0.80 + dy + R * sin(a) * 1.12, 0.035 + 0.011 * i + 0.006 * sin(3 * a)))
    pts += [(0.09, 0.6, 0.11), (0.02, 0.35, 0.12), (-0.05, 0.12, 0.13), (-0.03, 0.02, 0.17), (0.12, 0.012, 0.2), (0.24, 0.012, 0.17)]
    p.htube(curve(pts, 2), 0.0095, HOSE, 10)
    p.lquad((-0.08, 0.52, 0.1), (0.34, 0.52, 0.1), (0.34, 1.04, 0.1), (-0.08, 1.04, 0.1), 1.0, CUT | BOTH | TINT, (0, 1))
    way = [pts[-6], pts[-5], pts[-4], pts[-3], pts[-2], pts[-1]]
    p.ltube(way, 0.0105, 4, 0.6, (0, 0))


def loops():
    """a cable too long by some metres, wound and tied to the wall under a small grey box; the box's middle"""
    p = Part('loops', far=90)
    rng = np.random.default_rng(23)
    p.box((0, 0, 0.035), (0.15, 0.19, 0.07), CASE2, 'lrtbf', 0.008, 0.9, (0, 1)), p.hbox((0.0, 0.03, 0.0705), (0.08, 0.03, 0.001), WHITE, 0), screw(p, -0.05, -0.075, 0.07), screw(p, 0.05, -0.075, 0.07)
    for i in range(6):
        R, a0 = rng.uniform(0.13, 0.19), rng.uniform(0, 6)
        w = rng.uniform(0.75, 1.0)
        pts = [(rng.uniform(-0.004, 0.004) + R * w * cos(a) + 0.012 * sin(2 * a + a0), -0.3 + rng.uniform(-0.003, 0.003) - (0.19 - R) * 0.4 + R * sin(a), 0.014 + 0.007 * i + 0.006 * sin(2 * a + a0)) for a in np.linspace(0, 2 * pi, 40)]
        p.htube(pts, 0.0048 if i % 3 else 0.0068, CABLE if i != 2 else TAPE, 8)
    p.hbox((0.0, -0.13, 0.03), (0.02, 0.03, 0.05), ZINC, 0.002), p.hbox((0.0, -0.468, 0.03), (0.014, 0.03, 0.05), WHITE, 0.002)
    for x in (-0.04, 0.0, 0.045):
        p.htube(curve([(x, -0.09, 0.03), (x * 1.3, -0.16, 0.03), (x * 2.4, -0.25, 0.03)], 5), 0.0045, CABLE, 8)
    p.lquad((-0.215, -0.52, 0.06), (0.215, -0.52, 0.06), (0.215, -0.09, 0.06), (-0.215, -0.09, 0.06), 1.0, CUT | BOTH, (0, 1))


def bundle():
    """a metre of what lies along the walls of a lane, seven cables and a pipe tied together, upright; clips at both ends"""
    p = Part('bundle', far=130)
    rng = np.random.default_rng(41)
    for i, (x, z, r, m) in enumerate(((-0.045, 0.02, 0.013, CABLE), (-0.02, 0.018, 0.009, CABLE), (0.002, 0.024, 0.016, GREYPVC), (0.03, 0.018, 0.0085, CABLE), (0.047, 0.02, 0.012, CABLE), (-0.03, 0.043, 0.0075, TAPE), (0.018, 0.047, 0.01, CABLE), (0.038, 0.04, 0.006, CABLE))):
        a = rng.uniform(0, 6.28, 4)
        way = lambda y: (x + 0.009 * sin(2 * pi * y + a[0]) + 0.004 * sin(6 * pi * y + a[1]), y, z + 0.006 * sin(2 * pi * y + a[2]) + 0.003 * sin(4 * pi * y + a[3]))
        p.htube([way(y) for y in np.linspace(0, 1, 41)], r, m, 10)
    for y in (0.04, 0.52):
        p.hbox((0.0, y, 0.033), (0.135, 0.018, 0.062), ZINC, 0.003)
    p.lsheet(lambda s, t: ([-0.066, -0.048, 0.0, 0.05, 0.066][round(s * 4)], t, [0.0, 0.044, 0.062, 0.05, 0.0][round(s * 4)]), 4, 1, 0.8, (0, 0), size=(0.2, 1.0), share='all'), p.lsheet(lambda s, t: ([-0.066, 0.0, 0.066][round(s * 2)], t, [0.0, 0.058, 0.0][round(s * 2)]), 2, 1, 0.8, (1, 2), size=(0.2, 1.0), share='all')
    p.lbox((0, 0.52, 0.034), (0.137, 0.019, 0.066), 'lrtbf', 0.7, (0, 0))


def tin():
    """a piece of ribbed sheet nailed over what was there before, 0.9 by 0.6 m; its middle"""
    p = Part('tin', far=130)
    W, H = 0.9, 0.6

    def at(s, t):
        q = (s * 9) % 1
        rib = 0.014 * (1 if 0.12 < q < 0.42 else 0 if q > 0.54 or q < 0.02 else (q - 0.02) / 0.1 if q <= 0.12 else (0.54 - q) / 0.12)
        return (s - 0.5) * W, (t - 0.5) * H + 0.004 * sin(20 * s), 0.004 + rib + 0.01 * max(0, 0.12 - t) * sin(5 * s) ** 2
    p.hsheet(at, 180, 10, TIN)
    for k in range(9):
        for y in (-0.25, 0.25):
            if (k * 5 + (y > 0)) % 3:
                p.hlathe([(0.011, 0), (0.009, 0.004), (0, 0.006)], RUSTY, ((k + 0.72) / 9 * W - W / 2, y, 0.005), 'z', 10)
    p.lsheet(lambda s, t: ((s - 0.5) * W, (t - 0.5) * H, 0.014), 1, 1, 0.75, (0, 2)), p.lbox((0, 0, 0.007), (W, H, 0.014), 'lrtb', 0.4, (0, 0))


def louvre():
    """a louvre of aluminium before a machine room's air, 0.6 by 0.6 m; its middle"""
    p = Part('louvre', far=130)
    W = 0.6
    for x, y, w, h in ((-W / 2, 0, 0.04, W + 0.041), (W / 2, 0, 0.04, W + 0.041), (0, W / 2, W - 0.04, 0.04), (0, -W / 2, W - 0.04, 0.04)):
        p.hbox((x, y, 0.02), (w, h, 0.04), ALU, 0.003)
    p.hbox((0, 0, 0.001), (W, W, 0.002), DARK, 0)
    for k in range(9):
        p.hsheet(lambda s, t: ((s - 0.5) * W, -W / 2 + (k + 0.15) * W / 9 + 0.055 * t, 0.034 - 0.03 * t), 2, 2, ALU), p.hbox((0, -W / 2 + (k + 0.15) * W / 9, 0.035), (W, 0.006, 0.004), ALU, 0)
    p.lbox((0, 0, 0.02), (W + 0.08, W + 0.08, 0.04), 'lrtbf', 0.6, (0, 2), None, 0, None, {'f': 1.3})


def broom():
    """what stands by a back door: a broom of bamboo, a mop, a clear umbrella somebody left; they lean on the wall, y = 0 the ground"""
    p = Part('broom', floor=True, far=80)
    lean = lambda x, y, l=1.5: (x, y, 0.022 + 0.2 * (1 - y / l))
    p.tube([lean(-0.17, 0.3), lean(-0.19, 0.9), lean(-0.21, 1.48)], 0.0115, BAMBOO, 6, 1.0, (0, 1), fine=12)
    for y in (0.52, 0.81, 1.08, 1.33):
        p.hlathe([(0.0115, -0.004), (0.0135, 0.0), (0.0115, 0.004)], BAMBOO, lean(-0.17 - 0.034 * (y - 0.3), y), 'y', 12)
    for k in range(90):
        a = -0.5 + k / 89
        r = np.random.default_rng(k)
        p.htube([lean(-0.17 + 0.02 * a, 0.36), lean(-0.165 + 0.09 * a, 0.2), lean(-0.16 + 0.22 * a + r.uniform(-0.01, 0.01), 0.005 + r.uniform(0, 0.03))], 0.0035, STRAW, 5)
    p.hbox(lean(-0.17, 0.35), (0.035, 0.05, 0.03), RED, 0.004)
    p.tube([lean(0.06, 0.16), lean(0.04, 0.76), lean(0.02, 1.36)], 0.011, SHAFT, 6, 0.8, (0, 1), fine=12), p.hbox(lean(0.062, 0.15), (0.2, 0.03, 0.04), GREYPVC, 0.006)
    p.htube([lean(0.024, 1.24), lean(0.02, 1.38)], 0.013, GREYPVC, 12)
    for k in range(46):
        r = np.random.default_rng(100 + k)
        x = 0.062 + (k / 45 - 0.5) * 0.19
        p.htube([lean(x, 0.15), lean(x + r.uniform(-0.02, 0.02), 0.07), lean(x + r.uniform(-0.03, 0.03), 0.006)], 0.006, TAPE, 5)
    # (the two heads are cards, the umbrella a thin cone with its crook)
    for x0, x1, y1 in ((-0.28, -0.05, 0.4), (-0.045, 0.17, 0.2)):
        a, b = lean(0, 0.0), lean(0, y1)
        p.lquad((x0, 0.0, a[2] + 0.022), (x1, 0.0, a[2] + 0.022), (x1, y1, b[2] + 0.012), (x0, y1, b[2] + 0.012), 1.0, CUT | BOTH, (0, 1))
    u, R = [lean(x, y) for x, y in ((0.232, 0.02), (0.227, 0.16), (0.22, 0.4), (0.21, 0.66), (0.206, 0.74))], [0.005, 0.02, 0.03, 0.02, 0.009]
    p.htube(u, R, FROST, 16), p.ltube(u, [q * 1.04 for q in R], 7, 0.9, (0, 1))
    for k in range(8):
        a = 2 * pi * k / 8
        p.htube([(x + q * cos(a), y, z + q * sin(a)) for (x, y, z), q in zip(u, R)], 0.0016, INOX, 5)
    p.hlathe([(0.0315, -0.012), (0.033, 0.0), (0.0315, 0.012)], WHITE, lean(0.2185, 0.45), 'y', 16)
    way = curve([lean(0.206, 0.72), lean(0.203, 0.86), lean(0.2, 0.93), lean(0.222, 0.968), lean(0.246, 0.935), lean(0.247, 0.9)], 3)
    p.htube(way, 0.0075, WHITE, 10), p.ltube(way[::3] + [way[-1]], 0.0085, 5, 0.8, (0, 1))


def closure():
    """a black sleeve on the telephones' cable by a pole, along x: 0.6 m, its middle"""
    p = Part('closure', wall=False, far=110)
    prof = [(0.0, -0.31), (0.022, -0.31), (0.03, -0.27), (0.066, -0.24), (0.07, -0.22), (0.07, 0.22), (0.066, 0.24), (0.03, 0.27), (0.022, 0.31), (0.0, 0.31)]
    p.hlathe(prof, RUBBER, (0, 0, 0), 'x', 28)
    for x in (-0.17, 0.0, 0.17):
        p.hlathe([(0.07, x - 0.012), (0.075, x - 0.01), (0.075, x + 0.01), (0.07, x + 0.012)], RUBBER, (0, 0, 0), 'x', 28)
    p.hbox((0, -0.07, 0), (0.42, 0.03, 0.02), RUBBER, 0.004)
    p.ltube([(-0.31, 0, 0), (-0.235, 0, 0), (0.235, 0, 0), (0.31, 0, 0)], [0.024, 0.073, 0.073, 0.024], 8, 0.5, (0, 1)), p.ltube([(-0.29, 0, 0), (0.29, 0, 0)], 0.066, 4, 0.3, (2, 2))


ALL = [ac, ac2, bracket, duct, ductend, lagged, hood, vent, pipe, clamp, swan, shoe, meter, gas, pull, conduit, cables, grate, sillrail, ornate, rail, halfrail, glassrail, slatrail, screen, arm, pole, wash1, wash2, wash3,
       futon, hatch, stairs, landing, tank, tankr, tower, vrf, cubicle, aerial, dish, rod, cell, mushroom, boxes, post, canopy, eaves, lamp, camera, gutter, tiles, ridge, hook, heater, door1, door2, door3, bell, fence, gate, shed, case, shutters, sill, swing, shaft, tube,
       iron, elbow, cowl, fan, bottles, hose, loops, bundle, tin, louvre, broom, closure]
names = ONLY.split(',') if ONLY else None
for f in ALL:
    if not names or f.__name__ in names:
        f()
os.makedirs(OUT, exist_ok=True)
pack(Part.all)
if '--look' in args:
    look(Part.all, list(M.values()), OUT, int(opt('--samples', '32')), float(opt('--from', '35')))
    sys.exit()
write(Part.all, os.path.join(OUT, 'relief.bin'))
if '--plain' not in args:
    some = [p for p in Part.all if not opt('--again') or p.name in opt('--again').split(',')]
    pictures(bake(some, list(M.values()), int(opt('--samples', '24'))), some, OUT, bool(opt('--again')))

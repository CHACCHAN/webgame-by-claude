"""
The same concrete pole with a house-side transformer, its rack and insulated jumper wires.
The two taps begin at the top saddles. Three tails return to the lower distribution bundle.

    blender -t 4 --background --factory-startup --python utility_pole_transformer.py -- --out <dir> [--render <dir>]
"""
import os
import sys
from math import pi, sqrt

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import prop_kit as K  # noqa: E402
import prop_bake as PB  # noqa: E402
from utility_pole import SEATS, bake, pole, radius, strap, surfaces, tie  # noqa: E402

TANK_X, TANK_Z = 0.548, 0.008
BOTTOM, LID = 8.018, 8.921
BUSHINGS = (-0.134, 0.134)


def rack(m, s):
    # Strapped angle racks, one above and one below, with return lips and a gusset.
    y0 = BOTTOM
    for y in (y0 - 0.036, LID - 0.167):
        strap(m, s, y, 0.093)
        for u in (-0.171, 0.171):
            m.box(s['zinc'], 0.045, 0.19, y - 0.057, y + 0.046, min(u - 0.024, 0), max(u + 0.024, 0))
            m.box(s['dark'], 0.162, 0.354, y - 0.051, y + 0.048, u - 0.027, u + 0.027)
            m.bolt(s['bands'], (0.279, y, u + (0.03 if u > 0 else -0.03)), (0, 0, 1 if u > 0 else -1), r=0.019, h=0.021)
    for u in (-0.168, 0.168):
        m.box(s['zinc'], 0.142, 0.81, y0 - 0.066, y0, u - 0.03, u + 0.03)
        tie(m, s['zinc'], (0.126, y0 - 0.384, u * 0.67), (0.645, y0 - 0.041, u), 0.044, 0.036)
    strap(m, s, y0 - 0.382, 0.077)
    m.box(s['zinc'], 0.088, 0.173, y0 - 0.416, y0 - 0.344, -0.145, 0.145)


def tank(m, s):
    x, z = TANK_X, TANK_Z
    y0, y1 = BOTTOM, LID
    m.lathe(s['shell'], [(0.262, y0), (0.285, y0 + 0.018), (0.304, y0 + 0.046), (0.306, y1 - 0.061), (0.31, y1 - 0.04)],
            seg=20, cx=x, cz=z)
    # Welded end rings, cover seam, overhanging lid, lug bolts and two lifting ears.
    for y, r, h, mat in ((y0 + 0.039, 0.313, 0.032, 'cap'), (y0 + 0.136, 0.31, 0.016, 'cap'),
                         (y1 - 0.08, 0.313, 0.021, 'cap'), (y1 - 0.045, 0.322, 0.018, 'black')):
        m.cyl(s[mat], (x, y, z), (x, y + h, z), r, seg=20)
    m.lathe(s['cap'], [(0.334, y1 - 0.029), (0.334, y1 - 0.007), (0.314, y1 + 0.009), (0.255, y1 + 0.021)], seg=20, cx=x, cz=z)
    for j in range(10):
        a = (j + 0.5) * 2 * pi / 10
        with m.at(K.move(x, y1, z) @ K.rot_y(a)):
            m.box(s['zinc'], 0.304, 0.351, -0.085, 0.012, -0.02, 0.02)
            m.bolt(s['dark'], (0.332, 0.012, 0), (0, 1, 0), r=0.012, h=0.014)
    for d in (-1, 1):
        u = z + d * 0.301
        m.box(s['shell'], x - 0.051, x + 0.051, y1 - 0.217, y1 - 0.13, u - 0.028, u + 0.028)
        m.torus(s['cap'], (x, y1 - 0.122, u + d * 0.027), 0.046, 0.012, axis='z', seg=12, tube=5)
    # A shallow corrugation of the tank, ending below the seam.
    for j in range(13):
        a = (j - 6) * 0.218
        with m.at(K.move(x, 0, z) @ K.rot_y(a)):
            m.box(s['shell'], 0.30, 0.327, y0 + 0.179, y1 - 0.204, -0.012, 0.012, bevel=0.008, seg=1)
    # Cable nipples and top porcelain bushings
    for a in BUSHINGS:
        u = x + a
        m.cyl(s['dark'], (u, y1 + 0.015, z), (u, y1 + 0.056, z), 0.069, seg=10)
        m.lathe(s['glaze'], [(0.042, y1 + 0.056), (0.043, y1 + 0.088), (0.068, y1 + 0.08), (0.067, y1 + 0.091),
                            (0.035, y1 + 0.126), (0.035, y1 + 0.146), (0.057, y1 + 0.139), (0.06, y1 + 0.156), (0.029, y1 + 0.193)],
                seg=10, cx=u, cz=z)
        m.cyl(s['black'], (u, y1 + 0.182, z), (u, y1 + 0.24, z), 0.029, seg=8)


def jumpers(m, s):
    # Each tap runs through one covered fitting above the tank to the corresponding bushing.
    y = 9.51
    strap(m, s, y, 0.065)
    m.box(s['zinc'], 0.048, 0.897, y - 0.035, y + 0.035, 0.062, 0.128)
    for k, (key, u) in enumerate((('crown', 0.353), ('house', 0.78))):
        m.box(s['zinc'], u - 0.05, u + 0.05, y - 0.052, y + 0.052, 0.116, 0.263)
        m.cyl(s['dark'], (u, y - 0.095, 0.242), (u, y + 0.134, 0.242), 0.054, seg=10)
        for yb in (y - 0.097, y + 0.106):
            m.cyl(s['bands'], (u, yb, 0.242), (u, yb + 0.027, 0.242), 0.060, seg=10)
        m.cyl(s['black'], (u, y + 0.132, 0.242), (u, y + 0.182, 0.242), 0.05, 0.025, seg=10)
        m.cyl(s['black'], (u, y - 0.14, 0.242), (u, y - 0.092, 0.242), 0.027, 0.05, seg=10)
        m.bolt(s['bands'], (u, y, 0.294), (0, 0, 1), r=0.018, h=0.016)
        a, b, c = SEATS[key]
        m.cyl(s['black'], (a, b, c + 0.043), (a, b, c + 0.143), 0.027, seg=8)
        start = (a, b, c + 0.102)
        elbow = ((0.345, 10.84, 0.402), (1.017, 10.321, 0.446))[k]
        ctrl = ((0.22, b + 0.006, c + 0.15), (1.107, b - 0.007, 0.52))[k]
        path = K.bezier(start, ctrl, (elbow[0] + (-0.045 if not k else 0.101), elbow[1] + 0.152, elbow[2]), elbow, 8)
        path += K.bezier(elbow, (elbow[0] + (0.08 if not k else -0.11), elbow[1] - 0.25, elbow[2]),
                         (u, y + 0.39, 0.242), (u, y + 0.167, 0.242), 8)[1:]
        m.tube(s['lead'], path, 0.012, seg=6, cap0=False, cap1=False)
        x = TANK_X + BUSHINGS[k]
        path = K.bezier((u, y - 0.114, 0.242), (u, y - 0.258, 0.242), (x, LID + 0.39, TANK_Z), (x, LID + 0.213, TANK_Z), 9)
        m.tube(s['lead'], path, 0.013, seg=6, cap0=False, cap1=False)


def tails(m, s):
    # Three individual insulated tails. Stagger the runs so their paths stay legible.
    sx, sy, sz = SEATS['service']
    y0a = BOTTOM + 0.313
    for k in range(3):
        x0 = TANK_X + (k - 1) * 0.113
        ring = TANK_Z + sqrt(0.306**2 - (x0 - TANK_X)**2)
        m.cyl(s['cap'], (x0, y0a, ring - 0.035), (x0, y0a, ring + 0.038), 0.045, seg=10)
        m.cyl(s['black'], (x0, y0a, ring + 0.032), (x0, y0a, ring + 0.112), 0.037, 0.026, seg=9)
        start = (x0, y0a, ring + 0.099)
        end = (sx, sy, sz + (k - 1) * 0.042)
        via = (x0 + (k - 1) * 0.043, 7.817, 0.446 + 0.067 * k)
        path = K.bezier(start, (x0, y0a, ring + 0.225), (via[0], 8.064, via[2]), via, 7)
        path += K.bezier(via, (via[0], 7.596, via[2]), (sx + 0.099 * (k - 1), sy + 0.167, end[2]), end, 8)[1:]
        m.tube(s['lead'], path, 0.014, seg=6, cap0=False, cap1=False)


def conduit(m, s):
    # An anchored sleeve follows the rear of the shaft to below grade.
    def sleeve(y):
        return (0.071, y, -sqrt(radius(y)**2 - 0.071**2) - 0.023)

    path = [sleeve(y) for y in (-0.045, 2.5, 5, 7.52)]
    path += K.bezier(path[-1], (0.071, 7.86, -0.155), (0.272, 7.832, -0.226), (0.336, 8.136, -0.16), 9)[1:]
    m.tube(s['dark'], path, 0.017, seg=7)
    for y in (0.73, 1.83, 3.58, 4.52, 6.46, 7.43):
        xx, _, zz = sleeve(y)
        m.box(s['bands'], xx - 0.032, xx + 0.032, y - 0.022, y + 0.022, zz - 0.024, zz + 0.045)


def build(out):
    s = surfaces()
    s.update(
        shell=PB.surface('enamel', '#a1afa7', metallic=0.31, roughness=0.42, mottle=0.48, mottle_colour='#758481',
                         grain=0.09, streak=0.35, wear=0.18),
        cap=PB.surface('cover', '#96a19a', metallic=0.37, roughness=0.38, mottle=0.4, mottle_scale=37, streak=0.17),
        lead=PB.surface('insulation', '#252824', roughness=0.46, vary=0.015),
    )
    m = pole('utility_pole_transformer', s)
    rack(m, s)
    tank(m, s)
    jumpers(m, s)
    tails(m, s)
    conduit(m, s)
    return bake(out, m)


SPEC = K.Spec('utility_pole_transformer.glb', build, [
    dict(name='main', eye=(10.3, 6.4, 17.8), target=(0.06, 5.61, 0), lens=59, size=(360, 720)),
    dict(name='transformer', eye=(3.2, 7.02, 5), target=(0.345, 8.52, 0.02), lens=48),
])

if __name__ == '__main__':
    K.run(SPEC)

"""
Tapered concrete utility pole, shared by the plain and transformer models. Ground at (0, 0, 0),
road on -X, houses on +X, line along Z. Keep both models at native scale, including the buried foot.
Only the transformer leads belong to the model. The continuous wires between poles use SEATS below.

    blender -t 4 --background --factory-startup --python utility_pole.py -- --out <dir> [--render <dir>]
"""
import os
import sys
from math import cos, pi, sin

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import prop_kit as K  # noqa: E402
import prop_bake as PB  # noqa: E402

BASE, TIP = -0.38, 10.775
ARM, CROWN = 10.27, 10.82
OUT, FRONT, PIN = 1.133, 0.18, 0.36

# Centre of each wire or bundle in game metres. The saddles run parallel to +Z.
SEATS = {
    'road': (-OUT, ARM + PIN, FRONT),
    'crown': (0, CROWN + PIN, 0),
    'house': (OUT, ARM + PIN, FRONT),
    'service': (0.44, 7.19, 0.164),
    'communications': (-0.454, 5.78, 0.148),
}


def guard_stripes(g, ch):
    # Paint across the curved road-facing sheet. Blender Y is the game's -Z.
    _, depth, height = g.xyz(g.pos())
    phase = g.mul(g.add(height, g.mul(depth, 0.87)), 2 * pi / 0.306)
    stripe = g.step(g.math('SINE', phase), -0.045, 0.045)
    colour = g.mix(g.rgb('#242421'), g.rgb('#e3a926'), stripe)
    age = g.step(g.noise(42, stretch=(1, 0.2, 1)), 0.42, 0.71)
    ch['base'] = g.mix(colour, g.rgb('#6d6856'), g.mul(age, 0.29))


def flecks(dark, pale, scale):
    # Keep the mortar grains and zinc spangle in the albedo as the normal map is half the size.
    def finish(g, ch):
        pattern = g.step(g.noise(scale, rough=0.64), 0.28, 0.72)
        ch['base'] = g.mix(ch['base'], g.mix(g.rgb(dark), g.rgb(pale), pattern), 0.82)

    return finish


def surfaces():
    return dict(
        shaft=PB.surface('concrete', '#a7a498', roughness=0.87, vary=0.09, mottle=0.29, mottle_colour='#716f65',
                         streak=0.38, streak_scale=18, foot=0.79, foot_h=0.74, foot_colour='#514834',
                         grain=0.53, grain_scale=68, fibre=(1, 0.45, 1)),
        foot=PB.surface('mortar', '#928b7d', roughness=0.88, grain=0.85, grain_scale=66, custom=flecks('#504d45', '#a69d8e', 48)),
        bands=PB.surface('banding', '#a09f99', metallic=0.70, roughness=0.41, grain=0.09, custom=flecks('#646763', '#b7b9b1', 42)),
        zinc=PB.surface('galvanised', '#aaaead', metallic=0.63, roughness=0.54, grain=0.14, custom=flecks('#777b78', '#c2c4bd', 29)),
        dark=PB.surface('steel', '#444944', metallic=0.59, roughness=0.49),
        socket=PB.surface('recess', '#242623', metallic=0.25, roughness=0.73, vary=0.015),
        glaze=PB.surface('porcelain', '#d1d9ce', roughness=0.225, dirt=0.19, vary=0.02, rough_vary=0.04),
        black=PB.surface('boot', '#272d2c', roughness=0.58, vary=0.015),
        guard=PB.surface('guard', roughness=0.56, grain=0.12, grain_scale=129, custom=guard_stripes),
    )


def radius(y):
    return 0.181 - 0.008 * y


def strap(m, s, y, h=0.046, clasp=True):
    r = radius(y)
    m.cyl(s['bands'], (0, y - h / 2, 0), (0, y + h / 2, 0), r + 0.010, seg=16, caps=(False, False))
    if clasp:
        m.box(s['dark'], -0.040, 0.040, y - h * 0.62, y + h * 0.62, -r - 0.033, -r + 0.005)
        m.bolt(s['bands'], (0, y, -r - 0.033), (0, 0, -1), r=0.015, h=0.012)


def shaft(m, s):
    # Thin ring of set mortar where the cast shaft enters the ground. Foundation below Y=0.
    with m.dense(1.35):
        m.lathe(s['foot'], [(0.28, BASE), (0.28, 0.005), (0.26, 0.044), (0.201, 0.066)], seg=20)
    m.cyl(s['socket'], (0, 0.047, 0), (0, 0.069, 0), 0.198, seg=20, caps=(False, True))
    m.lathe(s['shaft'], [(radius(BASE), BASE), (radius(0.5), 0.5), (radius(TIP), TIP)], seg=20)
    m.cyl(s['dark'], (0, TIP - 0.015, 0), (0, TIP + 0.018, 0), 0.108, seg=16)
    m.cyl(s['zinc'], (0, TIP + 0.018, 0), (0, CROWN, 0), 0.107, 0.081, seg=16)
    # The climbing steps alternate on the -Z and +Z sides. Each seats in the concrete.
    for i in range(13):
        y = 2.39 + 0.535 * i
        d = 1 if i % 2 else -1
        r = radius(y)
        m.cyl(s['dark'], (0, y, d * (r - 0.015)), (0, y, d * (r + 0.145)), 0.013, seg=6, caps=(False, False))
        m.cyl(s['bands'], (0, y, d * (r + 0.145)), (0, y, d * (r + 0.161)), 0.022, seg=6, caps=(False, True))
    # A shallow curved guard, two binders and visible lip. Road side -X.
    angles = [(i / 10 - 0.5) * 2.68 for i in range(11)]
    section = [(-cos(t) * r, sin(t) * r) for r, arc in ((0.187, angles), (0.187 * 0.951, reversed(angles))) for t in arc]
    with m.dense(1.5):
        m.loft(s['guard'], [[(x, y, z) for x, z in section] for y in (0.465, 1.485)])
    for y in (0.506, 1.444):
        # The stainless straps have to tighten onto the shaft on the unguarded face.
        band = []
        for i in range(-10, 10):
            t = i * pi / 10
            r = 0.193 if abs(i) <= 5 else radius(y) + 0.004
            band.append((-cos(t) * r, sin(t) * r))
        m.loft(s['bands'], [[(x, v, z) for x, z in band] for v in (y - 0.015, y + 0.015)], cap0=False, cap1=False)
        m.box(s['dark'], radius(y) - 0.003, radius(y) + 0.019, y - 0.021, y + 0.021, -0.028, 0.028)


def tie(m, mat, a, b, width, thick):
    w, t = width / 2, thick / 2
    m.sweep(mat, [a, b], [(-t, -w), (t, -w), (t, w), (-t, w)], up=(0, 1, 0))


def strut(m, s, y, a, b, z, depth, h):
    # rolled channel with two short returns at the open back
    t = 0.009
    m.box(s['zinc'], a, b, y - h + t, y - t, z + depth / 2 - t, z + depth / 2)
    for y0 in (y - h, y - t):
        m.box(s['zinc'], a, b, y0, y0 + t, z - depth / 2, z + depth / 2)
    face = z + depth / 2
    for end in (a + 0.024, b - 0.024):
        m.cyl(s['socket'], (end, y - h / 2, face - 0.001), (end, y - h / 2, face + 0.0015), 0.011, seg=7, caps=(False, True))


def pin(m, s, coord):
    x, y, z = coord
    bottom = y - PIN
    m.cyl(s['dark'], (x, bottom - 0.004, z), (x, bottom + 0.079, z), 0.024, seg=8)
    m.lathe(s['bands'], [(0.066, bottom), (0.066, bottom + 0.011), (0.043, bottom + 0.025)], seg=10, cx=x, cz=z)
    # The ceramic is revolved as one piece with overhung skirts and a narrow tie groove.
    profile = [(0.032, 0.054), (0.040, 0.072), (0.040, 0.104), (0.084, 0.085), (0.087, 0.093), (0.064, 0.125),
               (0.039, 0.14), (0.039, 0.171), (0.094, 0.15), (0.098, 0.162), (0.058, 0.201),
               (0.046, 0.202), (0.046, 0.238), (0.096, 0.22), (0.100, 0.232), (0.06, 0.278),
               (0.048, 0.28), (0.048, 0.310), (0.063, 0.324), (0.061, 0.342), (0.027, 0.348)]
    m.lathe(s['glaze'], [(r, bottom + v) for r, v in profile], seg=12, cx=x, cz=z)
    m.cyl(s['dark'], (x, y, z - 0.052), (x, y, z + 0.052), 0.019, seg=8, caps=(False, False))
    # The binding wires wrap around the neck below the saddle.
    for d in (-1, 1):
        half = [(x, y + 0.017, z + 0.034), (x + d * 0.030, y + 0.013, z + 0.028), (x + d * 0.054, y - 0.061, z + 0.022),
                (x + d * 0.054, y - 0.061, z - 0.022), (x + d * 0.030, y + 0.013, z - 0.028), (x, y + 0.017, z - 0.034)]
        m.tube(s['bands'], half, 0.006, seg=5, cap0=False, cap1=False)
    m.cyl(s['bands'], (x, y - 0.072, z), (x, y - 0.056, z), 0.054, seg=12, caps=(False, False))


def head(m, s):
    # Arm seat and a pair of diagonal braces from a lower collar to the arm web.
    strap(m, s, ARM - 0.053, 0.08)
    strap(m, s, ARM - 0.853, 0.067)
    strut(m, s, ARM, -1.286, 1.286, FRONT, 0.10, 0.108)
    for d in (-1, 1):
        x = d * 0.069
        m.box(s['zinc'], x - 0.024, x + 0.024, ARM - 0.111, ARM + 0.009, 0.06, 0.214)
        m.bolt(s['dark'], (x, ARM - 0.056, 0.230), (0, 0, 1), r=0.016, h=0.012, washer=0.025)
        m.box(s['zinc'], x - 0.024, x + 0.024, ARM - 0.903, ARM - 0.803, 0.075, 0.196)
        tie(m, s['zinc'], (x, ARM - 0.865, 0.207), (d * 0.91, ARM - 0.057, 0.207), 0.055, 0.017)
        m.bolt(s['dark'], (x, ARM - 0.853, 0.213), (0, 0, 1), r=0.014, h=0.012)
        m.bolt(s['dark'], (d * 0.91, ARM - 0.055, 0.230), (0, 0, 1), r=0.016, h=0.017, washer=0.023)
        m.bolt(s['dark'], (d * OUT, ARM - 0.108, FRONT), (0, -1, 0), r=0.026, h=0.025, stud=0.022)
        # Adjacent spare fixing holes.
        for u in (0.332, 0.475, 0.618):
            m.cyl(s['socket'], (d * u, ARM - 0.054, 0.229), (d * u, ARM - 0.054, 0.231), 0.014, seg=8, caps=(False, True))
    for key in ('road', 'crown', 'house'):
        pin(m, s, SEATS[key])


def brackets(m, s):
    for key, sgn in (('communications', -1), ('service', 1)):
        x, y, z = SEATS[key]
        y0 = y - 0.073
        strap(m, s, y0 - 0.044, 0.066)
        r = radius(y)
        m.box(s['zinc'], -0.064, 0.064, y0 - 0.078, y0 - 0.012, r - 0.018, z + 0.034)
        a, b = sorted((-0.095 * sgn, x + sgn * 0.084))
        strut(m, s, y0, a, b, z, 0.088, 0.082)
        m.bolt(s['dark'], (0, y0 - 0.041, z + 0.044), (0, 0, 1), r=0.016, h=0.018, washer=0.024)
        m.box(s['dark'], x - 0.035, x + 0.035, y0, y - 0.027, z - 0.029, z + 0.029)
        # The entry and exit boots close the clamp around the continuing cable.
        m.cyl(s['black'], (x, y, z - 0.082), (x, y, z + 0.082), 0.039, seg=10)
        for end in (-1, 1):
            m.cyl(s['black'], (x, y, z + end * 0.081), (x, y, z + end * 0.103), 0.039, 0.034, seg=10, caps=(False, True))
        for u in (-0.055, 0.055):
            m.cyl(s['bands'], (x, y, z + u - 0.009), (x, y, z + u + 0.009), 0.045, seg=10, caps=(False, False))
        tie(m, s['zinc'], (sgn * 0.085, y0 - 0.222, z + 0.025), (x, y0 - 0.049, z + 0.025), 0.028, 0.012)
        strap(m, s, y0 - 0.213, 0.031, False)
        m.box(s['bands'], sgn * 0.083 - 0.021, sgn * 0.083 + 0.021, y0 - 0.238, y0 - 0.195, r - 0.031, z + 0.037)
        m.bolt(s['dark'], (x, y0 - 0.043, z + 0.044), (0, 0, 1), r=0.012, h=0.012)


def pole(name, s):
    m = K.M(name)
    shaft(m, s)
    head(m, s)
    brackets(m, s)
    return m


def bake(out, m):
    ob = m.build(sharp=37)
    PB.finish([ob], out, m.name, size=1024, orm_size=512, normal_size=512, near=0.065, wide=0.45, edge=0.009)
    # Unwrapping splits the long shaft faces. Report the actual exported count.
    ob['tris'] = len(ob.data.loop_triangles)
    return [ob]


def build(out):
    return bake(out, pole('utility_pole', surfaces()))


SPEC = K.Spec('utility_pole.glb', build, [
    dict(name='main', eye=(-10.3, 6.4, 17.8), target=(0, 5.61, 0), lens=59, size=(360, 720)),
    dict(name='head', eye=(-3, 9.24, 6.4), target=(0, 10.35, 0.103), lens=68),
    dict(name='foot', eye=(-3, 1.6, 1.9), target=(0, 0.98, 0), lens=51),
])

if __name__ == '__main__':
    K.run(SPEC)

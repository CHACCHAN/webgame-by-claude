"""
Rockfall fence (落石防護柵). One 3 m bay. Weathering steel H-post on a gusseted shoe, five wire ropes
and net clipped to its mountain side. The game masks the net with its wire mesh texture.

    blender -t 4 --background --factory-startup --python rockfall_fence.py -- --out <dir> [--render <dir>]
"""
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import roadside_kit as R  # noqa: E402
from roadside_kit import K  # noqa: E402

H = 2.0


def build(out):
    mt = R.mats()
    rust = mt['rust']
    m = K.M('rockfall_fence')
    # Rolled flanges with a short fillet where they meet the web, seated on an octagonal base.
    half = [(-0.075, -0.075), (-0.066, -0.075), (-0.066, -0.013), (-0.057, -0.004),
            (0.057, -0.004), (0.066, -0.013), (0.066, -0.075), (0.075, -0.075)]
    section = half + [(x, -z) for x, z in reversed(half)]
    m.prism(rust, [(x, 1.5 + z) for x, z in section], 0.021, H, cap0=False)
    plate = [(-0.133, 1.393), (-0.11, 1.37), (0.11, 1.37), (0.133, 1.393)]
    m.prism(rust, plate + [(x, 3 - z) for x, z in reversed(plate)], -0.005, 0.021, cap0=False)
    for sign in (-1, 1):
        # Triangular stiffener on each flange. Its root and underside are inside the shoe.
        R.sheet(m, rust, [[(sign * x, y, z) for z in (1.493, 1.507)]
                          for x, y in [(0.122, 0.021), (0.074, 0.193)]], flip=sign < 0)
        for z in (1.493, 1.507):
            m.quad(rust, [(sign * 0.074, 0.021, z), (sign * 0.122, 0.021, z), (sign * 0.074, 0.193, z)],
                   flip=(z < 1.5) == (sign > 0))
        for z in (1.406, 1.594):
            m.cyl(mt['bare'], (sign * 0.1, 0.021, z), (sign * 0.1, 0.046, z), 0.017, seg=6, caps=(False, True))

    # Endpoints are the low points between two posts. Open tubes meet the next bay continuously.
    for k in range(5):
        y = 0.215 + k * 0.425
        m.tube(mt['rope'], [(0.085, y - 0.024, 0), (0.085, y, 1.5), (0.085, y - 0.024, 3)],
               0.009, seg=4, cap0=False, cap1=False)
        R.sheet(m, mt['grating'], [[(x, y + dy, z) for x, dy in
                                    [(0.075, -0.03), (0.098, -0.012), (0.098, 0.012), (0.075, 0.03)]]
                                   for z in (1.469, 1.531)])

    # The same little sag on the net. Its UVs are rebuilt in the module frame at load time.
    R.sheet(m, mt['net'], [[(0.096, y - sag, z) for y in (0.08, H - 0.04)]
                           for z, sag in [(0, 0.024), (1.5, 0), (3, 0.024)]])
    return [m.build(sharp=40)]


SPEC = K.Spec('rockfall_fence.glb', build, [
    dict(name='main', eye=(-4.5, 1.8, -1.0), target=(0, 1.0, 1.5), lens=38),
    dict(name='shoe', eye=(-0.62, 0.38, 0.95), target=(0, 0.15, 1.49), lens=46),
])

if __name__ == '__main__':
    K.run(SPEC)

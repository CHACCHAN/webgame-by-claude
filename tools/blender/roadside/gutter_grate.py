"""
Gutter grating (グレーチング). Bearing bars and longitudinal ties carried by a folded angle frame, 0.5 × 1 m.
x −0.25..0.25, z 0..1. Top at TOP above the origin for the check render.

    blender -t 4 --background --factory-startup --python gutter_grate.py -- --out <dir> [--render <dir>]
"""
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import roadside_kit as R  # noqa: E402
from roadside_kit import K  # noqa: E402

TOP = 0.06


def build(out):
    mt = R.mats()
    s = mt['grating']
    m = K.M('gutter_grate')
    with m.at(K.move(0, TOP, 0)):
        # Mitre the corners. The inner edge slopes to the bars. No coplanar plates or unseen faces under the grate.
        corners = [(-1, -1), (1, -1), (1, 1), (-1, 1), (-1, -1)]
        for (a, b), (c, d) in zip(corners, corners[1:]):
            R.sheet(m, s, [[(i * (0.25 - r), y, 0.5 + j * (0.5 - r))
                            for r, y in [(0, -0.052), (0, -0.003), (0.003, 0), (0.016, 0),
                                         (0.02, -0.004), (0.02, -0.05)]] for i, j in [(a, b), (c, d)]], flip=True)
        # The narrow, worn lands are exposed zinc. The bearing bars end inside the frame.
        for k in range(1, 20):
            z = k * 0.05
            R.sheet(m, mt['bare'], [[(x, y, z + dz) for dz, y in
                                     [(-0.003, -0.048), (-0.003, -0.006), (0, -0.003),
                                      (0.003, -0.006), (0.003, -0.048)]] for x in (-0.231, 0.231)], flip=True)
        for x in (-0.126, 0, 0.126):
            R.sheet(m, s, [[(x + dx, y, z) for dx, y in [(-0.006, -0.016), (-0.006, -0.009),
                                                        (0, -0.005), (0.006, -0.009), (0.006, -0.016)]]
                           for z in (0.019, 0.981)])
        m.quad(mt['pit'], [(-0.231, -0.05, 0.019), (-0.231, -0.05, 0.981),
                           (0.231, -0.05, 0.981), (0.231, -0.05, 0.019)])
    return [m.build(sharp=38)]


SPEC = K.Spec('gutter_grate.glb', build, [
    dict(name='main', eye=(-0.6, 1.06, -0.56), target=(0, 0.018, 0.45), lens=45),
])

if __name__ == '__main__':
    K.run(SPEC)

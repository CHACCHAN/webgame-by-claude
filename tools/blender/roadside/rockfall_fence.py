"""
Rockfall fence (落石防護柵), one bay of 3 m: the middle post at z = 1.5 let into the wall, half a spacer bar at either end, the net.
Tokyo Rope's catalogue (https://www.tokyorope.co.jp/product/catalog/pdf/rakuseki_s.pdf, p. 3-4), type RF-7: 2.0 m high, seven ropes, middle post
H-200 x 100 x 5.5 x 8 with its flange to the road, spacers of flat steel 4.5 x 65 x 980, two over one another half way between
the posts, U-bolts M12 x 40 x 60, net of 3.2 mm wire on the mountain side. The ropes (18 mm) are drawn by the game (`FENCE` in
render/roadside.ts): thinner than a pixel from some way off, they need a shader of their own.

    blender -t 4 --background --factory-startup --python rockfall_fence.py -- --out <dir> [--render <dir>]
"""
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import roadside_kit as R  # noqa: E402
from roadside_kit import K  # noqa: E402


def build(out):
    mt = R.mats()
    m = K.M('rockfall_fence')
    R.h_post(m, mt['brown'], 1.5, 0.100, 0.050, 0.008, 0.0055, 0.008)
    # (the U-bolts' nuts, on the inside of the flange the ropes lie against, beside the web)
    for y in R.ROPES:
        for dy in (-0.026, 0.026):
            R.stud(m, mt['bare'], (0.092, y + dy, 1.524), 0.012, 0.0095)
    R.half_spacer(m, mt, 0, 1)
    R.half_spacer(m, mt, 3, -1)
    R.sheet(m, mt['net'], [[(R.NET_X, y, z) for y in (0.02, 1.97)] for z in (0, 1.5, 3)])
    return [m.build(sharp=40)]


SPEC = K.Spec('rockfall_fence.glb', build, [
    dict(name='main', eye=(-4.5, 1.8, -1.0), target=(0, 1.0, 1.5), lens=38),
    dict(name='foot', eye=(-0.75, 0.55, 0.75), target=(0, 0.2, 1.49), lens=46),
])

if __name__ == '__main__':
    K.run(SPEC)

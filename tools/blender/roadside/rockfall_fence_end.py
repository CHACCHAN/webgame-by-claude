"""
The end of a rockfall fence (端末支柱): half a bay from the last spacer (z = 0) to the end post at z = 1.5. The other end of a fence takes
this module backwards. Type RF-7 as in rockfall_fence.py: post H-175 x 175 x 7.5 x 11, the ropes through its web, each on a fitting
25 x 500 with its nut behind, and two braces, channels 125 x 65 x 6 x 8 at 35 degrees, one on each flange. How high the braces are
bolted on is taken from the catalogue's photograph of an RF-7 (p. 3; its drawing shows the RF-10).

    blender -t 4 --background --factory-startup --python rockfall_fence_end.py -- --out <dir> [--render <dir>]
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import roadside_kit as R  # noqa: E402
from roadside_kit import K  # noqa: E402

POST = 1.5
BRACE = 1.45        # where the braces' line meets the post's


def build(out):
    mt = R.mats()
    m = K.M('rockfall_fence_end')
    R.h_post(m, mt['brown'], POST, 0.0875, 0.0875, 0.011, 0.0075, 0.013)
    R.half_spacer(m, mt, 0, 1)

    # where a rope is, t metres before the post: from the web it comes out to the line it has on the middle posts
    def rope(t, y):
        return (R.ROPE_X * t / POST, y, POST - t)
    for y in R.ROPES:
        for t0, t1, r0, r1 in [(0.004, 0.31, 0.0125, 0.0125), (0.31, 0.42, 0.022, 0.022), (0.42, 0.5, 0.019, 0.011)]:
            m.cyl(mt['bare'], rope(t0, y), rope(t1, y), r0, r1, seg=6, caps=(t0 == 0.31, t0 == 0.31))
        m.box(mt['bare'], -0.03, 0.03, y - 0.03, y + 0.03, POST + 0.00375, POST + 0.013)
        m.cyl(mt['bare'], (0, y, POST + 0.013), (0, y, POST + 0.036), 0.021, seg=6, caps=(False, True))

    a = math.radians(35)
    down, across = (-math.cos(a), -math.sin(a)), (-math.sin(a), math.cos(a))     # (y, z), along a brace and over its width
    channel = [(-0.0625, 0), (0.0625, 0), (0.0625, 0.065), (0.0545, 0.065), (0.0545, 0.006), (-0.0545, 0.006), (-0.0545, 0.065), (-0.0625, 0.065)]
    for side in (-1, 1):
        def at(t, w, u):
            return (side * (0.0875 + u), BRACE + down[0] * t + across[0] * w, POST + down[1] * t + across[1] * w)
        m.loft(mt['brown'], [[at(t, w, u) for w, u in channel] for t in (-0.10, (BRACE + 0.1) / math.cos(a))], cap0=True, cap1=False)
        for t in (-0.045, 0.045):
            m.cyl(mt['bare'], at(t, 0, 0.006), at(t, 0, 0.021), 0.017, seg=6, caps=(False, True))

    R.sheet(m, mt['net'], [[(R.NET_X * t / POST + 0.012 * (1 - t / POST), y, POST - t) for y in (0.02, 1.97)] for t in (POST, 0.0875)])
    return [m.build(sharp=40)]


SPEC = K.Spec('rockfall_fence_end.glb', build, [
    dict(name='main', eye=(-3.6, 1.7, 2.6), target=(0, 0.95, 0.8), lens=40),
    dict(name='head', eye=(-1.0, 1.9, 2.3), target=(0, 1.45, 1.3), lens=46),
])

if __name__ == '__main__':
    K.run(SPEC)

"""
Guardrail (ガードレール, Gr-C-4E). A four-metre span with a pressed W beam, lap, six splice bolts and one post.
Both joining sections sit exactly on the module boundaries so the span can be bent on either side of a hairpin.

    blender -t 4 --background --factory-startup --python guardrail.py -- --out <dir> [--render <dir>]
"""
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import roadside_kit as R  # noqa: E402
from roadside_kit import K  # noqa: E402


def build(out):
    mt = R.mats()
    m = K.M('guardrail')
    # Follow the outside of the lap, including its two exposed edges. No hidden sheet behind it to z-fight.
    lap = 0.006
    stations = [(0, 0), (0.003, lap), (0.296, lap), (0.299, 0), (1.0, 0), (2.0, 0), (3.0, 0), (4.0, 0)]
    R.sheet(m, mt['galvanised'], [[(R.BEAM_X + x - step, R.BEAM_Y + y, z) for x, y in R.W_BEAM]
                                   for z, step in stations])
    for z in (0.064, 0.236):
        for y, x in ((0.097, -0.05), (-0.097, -0.05), (0, -0.012)):
            R.bolt(m, mt['bare'], R.BEAM_X + x - lap, R.BEAM_Y + y, z)
    R.support(m, mt, 2.0)
    return [m.build(sharp=42)]


SPEC = K.Spec('guardrail.glb', build, [
    dict(name='main', eye=(-4.2, 1.5, -1.6), target=(0, 0.5, 2.0), lens=38),
    dict(name='splice', eye=(-0.7, 0.91, -0.37), target=(-0.05, 0.612, 0.145), lens=53),
    dict(name='post', eye=(0.88, 1.02, 1.22), target=(0.026, 0.57, 2.05), lens=48),
])

if __name__ == '__main__':
    K.run(SPEC)

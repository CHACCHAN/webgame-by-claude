"""
Guardrail (ガードレール, Gr-C-4E): four metres of it with the post in the middle, where one beam ends and the next begins, as on the
road: the beam that comes first in the traffic's direction (+z) lies over the next one, six bolts through both and the post's bracket.
At z = 0 and z = 4 it is one plain section, half way between two posts, so the lengths join without a seam however the road bends.
The figures: roadside_kit.py.

    blender -t 4 --background --factory-startup --python guardrail.py -- --out <dir> [--render <dir>]
"""
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import roadside_kit as R  # noqa: E402
from roadside_kit import K  # noqa: E402

POST = 2.0


def build(out):
    mt = R.mats()
    m = K.M('guardrail')
    # Each beam lies straight from post to post, half a sheet before the line at the end that is on top, half a sheet behind it at the other.
    half = R.LAP / 2
    first = R.beam(m, mt['galvanised'], [(z, -half * z / POST) for z in (0, 1.0, POST - 0.165, POST + 0.165)])
    R.beam(m, mt['galvanised'], [(z, half * (4 - z) / POST) for z in (POST - 0.165, POST + 0.165, 3.0, 4.0)])
    R.butt(m, mt['galvanised'], first[-1])
    R.splice(m, mt, POST, lambda y: R.BEAM_X - half + (0 if y else 0.0477), True)
    R.support(m, mt, POST)
    return [R.finish(m)]


SPEC = K.Spec('guardrail.glb', build, [
    dict(name='main', eye=(-4.2, 1.5, -1.6), target=(0, 0.5, 2.0), lens=38),
    dict(name='splice', eye=(-0.9, 0.98, 2.95), target=(-0.08, 0.58, 2.05), lens=48),
    dict(name='post', eye=(0.88, 1.02, 1.22), target=(0.026, 0.57, 2.0), lens=48),
])

if __name__ == '__main__':
    K.run(SPEC)

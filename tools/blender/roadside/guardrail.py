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

def build(out):
    mt = R.mats()
    m = K.M('guardrail')
    R.length(m, mt)
    return [R.finish(m)]


SPEC = K.Spec('guardrail.glb', build, [
    dict(name='main', eye=(-4.2, 1.5, -1.6), target=(0, 0.5, 2.0), lens=38),
    dict(name='splice', eye=(-0.9, 0.98, 2.95), target=(-0.08, 0.58, 2.05), lens=48),
    dict(name='post', eye=(0.88, 1.02, 1.22), target=(0.026, 0.57, 2.0), lens=48),
])

if __name__ == '__main__':
    K.run(SPEC)

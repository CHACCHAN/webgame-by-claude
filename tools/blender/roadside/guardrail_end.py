"""
The end of a guardrail (袖ビーム): half a length of beam to the last post, and over it the end plate: flat, its upper and lower edge
folded back round a soft bend, taller past the post, and turned back on itself at a radius of 100 mm. z = 0 joins a length of the
rail half way between two posts, the last post stands at z = 2, the plate ends at z = 2.5. The other end of a rail takes this module backwards.
Measured on the same drawing as the rail (roadside_kit.py): 660 long, 160 of it before the post, 356 high, 200 deep with 50 of return.

    blender -t 4 --background --factory-startup --python guardrail_end.py -- --out <dir> [--render <dir>]
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import roadside_kit as R  # noqa: E402
from roadside_kit import K  # noqa: E402

POST = 2.0
FACE = R.BEAM_X - R.LAP          # the plate lies on the beam's crests
TALL = 0.178


def lerp(a, b, k):
    return a + (b - a) * k


def plate(u):
    """Half the plate's section u metres from its edge over the beam: (behind the face, over the middle), from the flat out to the raw edge."""
    k = min(1, max(0, (u - 0.32) / 0.09))
    k = k * k * (3 - 2 * k)
    fold, deep = lerp(0.143, 0.160, k), lerp(0.060, 0.030, k)
    # the straight lip from (0, fold) to (deep, TALL), its corner taken off with a bend
    dx, dy = deep, TALL - fold
    turn = math.atan2(dx, dy)
    r = 0.022
    cut = r * math.tan(turn / 2)
    bend = [(r * (1 - math.cos(turn * i / 4)), fold - cut + r * math.sin(turn * i / 4)) for i in range(5)]
    return bend + [(dx, TALL)]


def build(out):
    mt = R.mats()
    m = K.M('guardrail_end')
    R.beam(m, mt['galvanised'], [(0, 0), (1.0, 0), (POST - 0.165, 0), (POST + 0.165, 0)])
    # the way of the face: along the rail, round, and a little way back
    flat, r = 0.56, 0.1
    way = [(u, 0, 0) for u in (0, 0.16, 0.32, 0.342, 0.365, 0.388, 0.41, flat)]
    way += [(flat + r * math.sin(a), r * (1 - math.cos(a)), a) for a in (math.pi * k / 9 for k in range(1, 10))]
    way += [(flat - 0.05, 2 * r, math.pi)]
    rows, edges = [], []
    for along, off, a in way:
        half = plate(along if a == 0 else 1)
        # (the free corner is rounded off: the last 20 mm of the return)
        section = [(x, -y) for x, y in reversed(half)] + half
        rows.append([(FACE + off + x * math.cos(a), R.BEAM_Y + y, POST - 0.16 + along - x * math.sin(a)) for x, y in section])
        edges.append(math.cos(a))
    R.sheet(m, mt['galvanised'], rows)
    R.butt(m, mt['galvanised'], rows[0], forwards=False)
    R.splice(m, mt, POST, lambda y: FACE, False)
    R.support(m, mt, POST)
    return [R.finish(m)]


SPEC = K.Spec('guardrail_end.glb', build, [
    dict(name='main', eye=(-1.7, 1.1, 3.9), target=(-0.02, 0.5, 2.0), lens=52),
    dict(name='nose', eye=(-0.9, 0.95, 3.3), target=(0, 0.58, 2.3), lens=50),
    dict(name='back', eye=(1.5, 1.2, 3.2), target=(0, 0.55, 2.1), lens=48),
])

if __name__ == '__main__':
    K.run(SPEC)

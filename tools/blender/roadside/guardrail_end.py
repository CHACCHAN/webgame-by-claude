"""
Guardrail terminal (袖ビーム). The corrugations flatten into a rolled end returning behind the last post.
Module z = 0..0.8. The other end of a run uses this same module backwards.

    blender -t 4 --background --factory-startup --python guardrail_end.py -- --out <dir> [--render <dir>]
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import roadside_kit as R  # noqa: E402
from roadside_kit import K  # noqa: E402


def build(out):
    mt = R.mats()
    m = K.M('guardrail_end')
    # Carry the crest radius into the roll. The outer runout of each wave fades before the tight return, so
    # the inside never folds through the outside. Explicit tangents keep the incoming seam square to the span.
    rows = [[(R.BEAM_X + x, R.BEAM_Y + y, z) for x, y in R.W_BEAM] for z in (0, 0.32)]
    cx, cz = R.BEAM_X, 0.32
    prev = 0
    for angle, radius, depth in [(15, 0.42, 1), (30, 0.42, 0.92), (45, 0.42, 0.72), (60, 0.42, 0.48),
                                 (75, 0.42, 0.25), (90, 0.42, 0.1), (115, 0.054, 0), (140, 0.054, 0),
                                 (165, 0.054, 0), (190, 0.054, 0)]:
        a = math.radians(angle)
        cx += radius * (math.cos(prev) - math.cos(a))
        cz += radius * (math.sin(a) - math.sin(prev))
        row = []
        for x, y in R.W_BEAM:
            d = x * depth + (1 - depth) * (-0.012 + max(0, x))
            h = y * (0.85 + 0.15 * depth)
            row.append((cx + d * math.cos(a), R.BEAM_Y + h, cz - d * math.sin(a)))
        rows.append(row)
        prev = a
    R.sheet(m, mt['galvanised'], rows)
    R.support(m, mt, 0.27)
    for y in (-0.097, 0.097):
        R.bolt(m, mt['bare'], R.BEAM_X - 0.05, R.BEAM_Y + y, 0.082)
    return [m.build(sharp=42)]


SPEC = K.Spec('guardrail_end.glb', build, [
    dict(name='main', eye=(-1.8, 1.21, 1.95), target=(0.064, 0.54, 0.42), lens=60),
])

if __name__ == '__main__':
    K.run(SPEC)

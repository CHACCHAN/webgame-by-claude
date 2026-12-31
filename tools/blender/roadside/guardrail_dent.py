"""
A length of guardrail somebody has run into: guardrail.py with the beam behind the post pushed back by a bumper over a metre and a half. The
sheet has folded where it could: the two waves are pressed flat there (the section grows taller by what the waves lose), the lower one more
than the upper, with a few creases across. At z = 0 and 4 and round the post it is the plain length (the paint that is gone: roadside.ts).

    blender -t 4 --background --factory-startup --python guardrail_dent.py -- --out <dir> [--render <dir>]
"""
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import roadside_kit as R  # noqa: E402
from roadside_kit import K  # noqa: E402

MIDDLE, WIDE, DEEP = 3.02, 0.80, 0.062


def push(z):
    """0 to 1: steep where the bumper met the beam, running out behind it"""
    t = (z - MIDDLE) / WIDE
    if abs(t) >= 1:
        return 0.0
    t = t + 0.22 * (1 - t * t)
    return (1 - t * t) ** 1.5


# creases across the sheet: (z, how far it stands out of the hollow there)
CREASES = [(2.46, 0.004), (2.70, -0.007), (2.88, 0.006), (3.06, -0.005), (3.27, 0.007), (3.52, -0.004)]


def section(z):
    k = push(z)
    out = []
    for x, y in R.W_BEAM:
        low = 1 - 0.45 * y / 0.175                       # the lower wave took more of it
        flat = min(1, k * low) * 0.62
        fold = sum(d * max(0, 1 - abs(z - at) / 0.09) for at, d in CREASES) * math.cos(9 * y + 3 * z)
        out.append((x + (0.026 - x) * flat + DEEP * k * (0.62 + 0.38 * low) + fold, y * (1 + 0.05 * k) - 0.012 * k))
    return out


def build(out):
    mt = R.mats()
    m = K.M('guardrail_dent')
    R.length(m, mt, (1.835, 2.165, 2.30, 2.38, 2.46, 2.54, 2.62, 2.70, 2.79, 2.88, 2.97, 3.06, 3.16, 3.27, 3.38, 3.52, 3.68, 3.84, 4.0), section)
    return [R.finish(m, sharp=30)]


SPEC = K.Spec('guardrail_dent.glb', build, [
    dict(name='main', eye=(-2.4, 1.2, 4.6), target=(-0.05, 0.58, 2.9), lens=48),
    dict(name='side', eye=(-0.9, 1.05, 4.4), target=(-0.05, 0.6, 2.8), lens=42),
])

if __name__ == '__main__':
    K.run(SPEC)

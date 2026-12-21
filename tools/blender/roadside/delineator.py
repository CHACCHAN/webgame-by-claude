"""
Delineator (視線誘導標). White tube and socket, two-sided reflector in a chamfered dark bezel.
The game supplies the lens colour and returns the headlights to their driver. Lens axis ±z, height 0.985 m.

    blender -t 4 --background --factory-startup --python delineator.py -- --out <dir> [--render <dir>]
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
    m = K.M('delineator')
    m.lathe(mt['post_white'], [(0.03, -0.2), (0.03, 0.872)], seg=10, caps=(False, False))
    m.lathe(mt['bare'], [(0.032, 0.862), (0.032, 0.883), (0.022, 0.895), (0.022, 0.934)],
            seg=10, caps=(False, False))
    # Rolled rims on both sides of a single hollow drum. The discs sit just inside its lip.
    with m.at(K.move(0, 0.985, 0) @ K.rot_x(math.pi / 2)):
        rim = [(0.049, -0.026), (0.056, -0.029), (0.063, -0.021)]
        m.lathe(mt['grating'], rim + [(r, -z) for r, z in reversed(rim)], seg=16, caps=(False, False))
    for sign in (-1, 1):
        ring = [(0.05 * math.cos(k * math.pi / 8), 0.985 + 0.05 * math.sin(k * math.pi / 8), sign * 0.026)
                for k in range(16)]
        m.quad(mt['reflector'], ring, flip=sign < 0)
    return [m.build(sharp=42)]


SPEC = K.Spec('delineator.glb', build, [
    dict(name='main', eye=(-0.5, 0.95, -1.4), target=(0, 0.565, 0), lens=44, size=(420, 720)),
    dict(name='rim', eye=(-0.205, 1.117, -0.41), target=(0, 0.954, 0), lens=65),
])

if __name__ == '__main__':
    K.run(SPEC)

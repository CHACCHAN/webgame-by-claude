"""
Suzuki GSX1300R Hayabusa of 1999 (copper and silver), remodelled: painted panels cut from skins fitted to photographs
(busa_body.py, busa_panels.py), the running gear (busa_gear.py, running.py), frame, engine and exhaust (busa_frame.py), lamps,
instruments, screen and mirrors (busa_face.py).

  BLENDER=<bin> node frontend/tools/blender-models.cjs nextbikes hayabusa
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [p for p in (HERE, os.path.join(os.path.dirname(HERE), 'cars')) if p not in sys.path]

import numpy as np

import bikenext as B
import busa_gear as G
import busa_panels as BP
import fitkit as fk

SIZES = [(G.TYRE_F, True, [('KAGURA SV56', 0.05, 0.36), ('120/70ZR17', 0.42, 0.62), ('TUBELESS RADIAL', 0.68, 0.96)]),
         (G.TYRE_R, False, [('KAGURA SV56', 0.05, 0.36), ('190/50ZR17', 0.42, 0.62), ('TUBELESS RADIAL', 0.68, 0.96)])]


def lamps():
    U, V = fk.grid_uv(256, 256)
    head = np.stack([0.7 + 0 * U] * 3, -1).astype(np.float32)
    tail = np.stack([0.45 + 0 * U, 0.02 + 0 * U, 0.02 + 0 * U], -1).astype(np.float32)
    return head, tail


def pictures(trim):
    import running as R
    trim.region('disc', *R.disc_picture(0.1245, 0.160))


PARTS = {'nose': BP.nose, 'flank': BP.flank, 'tank': BP.tank, 'seat': BP.seat, 'tail': BP.tail, 'guard': BP.guard, 'screen': BP.screen,
         'wheels': G.wheels, 'discs': G.discs, 'feet': G.feet, 'brakes': G.brakes, 'front': G.front, 'bars': G.bars, 'drive': G.drive}
BIKE = B.Bike('hayabusa', {'paint': '#b9845f', 'livery_silver': '#c8c3ba'}, G.F, G.REAR, PARTS, lamps, SIZES, pictures=pictures)

if __name__ == '__main__':
    B.main(BIKE)

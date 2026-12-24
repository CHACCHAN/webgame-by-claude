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
import busa_face as FA
import busa_frame as FR
import busa_gear as G
import busa_panels as BP
import rider_next as RN
from rider_form import Pose

SIZES = [(G.TYRE_F, True, [('KAGURA SV56', 0.05, 0.36), ('120/70ZR17', 0.42, 0.62), ('TUBELESS RADIAL', 0.68, 0.96)]),
         (G.TYRE_R, False, [('KAGURA SV56', 0.05, 0.36), ('190/50ZR17', 0.42, 0.62), ('TUBELESS RADIAL', 0.68, 0.96)])]


def pictures(trim):
    import running as R
    import nextkit as NK
    trim.region('disc', *R.disc_picture(0.1245, 0.160))
    trim.region('core', *NK.core())
    trim.region('dial_face', *FA.dial_picture())


def materials(m, material):
    """the marks' own material: a paint scheme may give them another colour"""
    m['logo2'] = material('logo2', '#5e2c30', 0.32, 0.25, coat=0.0)


LOOKS = {'logo3': ('#d8d5ce', 0.35, 0.3), 'mirror_shell': ('#131416', 0.42, 0.0), 'lamp_silver': ('#c9ccd0', 0.16, 1.0), 'lamp_chrome': ('#dfe2e6', 0.07, 1.0), 'lamp_black': ('#0b0b0c', 0.55, 0.0),
         'needle': ('#e2542a', 0.4, 0.0), 'lens_turn_solid': ('#d9730c', 0.12, 0.0), 'grip': ('#0e0e0f', 0.82, 0.0)}
PARTS = {'nose': BP.nose, 'flank': BP.flank, 'tank': BP.tank, 'seat': BP.seat, 'tail': BP.tail, 'guard': BP.guard,
         'lamp': FA.lamp, 'screen': FA.screen, 'mirrors': FA.mirrors, 'dash': FA.dash, 'liner': FA.linings, 'filler': FA.filler, 'screws': FA.screws, 'letters': FA.letters,
         'wheels': G.wheels, 'discs': G.discs, 'feet': G.feet, 'brakes': G.brakes, 'front': G.front, 'bars': G.bars, 'drive': G.drive,
         'frame': FR.frame, 'cover': FR.cover, 'swingarm': FR.swingarm, 'rests': FR.rests, 'exhaust': FR.exhaust, 'engine': FR.engine, 'radiator': FR.radiator, 'plastics': FR.plastics, 'plate': FR.plate, 'indicators': FR.indicators}
# 1.74 m of him, bent over the tank: hips over the seat's middle, the hands on the clip-ons, the balls of his feet on the pegs
POSE = Pose(hip=(0.905, -0.400), lean=(44, 17), head=(38, 2), grip=(0.275, 0.9015, 0.3625), bar=(0.847, -0.376, -0.371), peg=(0.255, 0.354, -0.298), knee=0.262, elbow=0.375, toe=12.0, out=12.0)
RIDER = RN.Rider(POSE, G.BAR, ('#1b1f2c', '#cfd2d8', '#1e2f6b'), ('#ecece8', '#1e2f6b', '#14161c'))
BIKE = B.Bike('hayabusa', {'paint': '#b9845f', 'livery_silver': '#c8c3ba'}, G.F, G.REAR, PARTS, lambda: (FA.lamp_pictures(), FA.tail_picture()), SIZES, looks=LOOKS, pictures=pictures, live=('logo2',), materials=materials, rider=RIDER)

if __name__ == '__main__':
    B.main(BIKE)

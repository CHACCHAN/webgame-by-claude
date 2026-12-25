"""
Kawasaki Ninja H2 of 2015 (mirror coat), remodelled: its faceted panels as cages whose corners were read on three photographs with their
cameras solved together (h2_body.py, cage.py), screen, mirrors, instrument, seat and tail (h2_parts.py), the running gear (h2_gear.py,
running.py), the frame of tubes, engine, compressor and exhaust (h2_frame.py).

  BLENDER=<bin> node frontend/tools/blender-models.cjs nextbikes ninjah2
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [p for p in (HERE, os.path.join(os.path.dirname(HERE), 'cars')) if p not in sys.path]

import numpy as np

import bikenext as B
import h2_body as H
import h2_frame as FR
import h2_gear as G
import h2_parts as P
import rider_next as RN
from rider_form import Pose

SIZES = [(G.TYRE_F, True, [('KAGURA SV56', 0.05, 0.36), ('120/70ZR17', 0.42, 0.62), ('TUBELESS RADIAL', 0.68, 0.96)]),
         (G.TYRE_R, False, [('KAGURA SV56', 0.05, 0.36), ('200/55ZR17', 0.42, 0.62), ('TUBELESS RADIAL', 0.68, 0.96)])]


def pictures(trim):
    import running as R
    import nextkit as NK
    trim.region('disc', *R.disc_picture(0.1295, 0.165))
    trim.region('core', *NK.core())
    trim.region('dial_face', P.dial_picture(), 0.30, 0.0)


LOOKS = {
    'black_gloss': ('#0a0b0c', 0.13, 0.0), 'lime': ('#5fd41c', 0.30, 0.0), 'green': ('#2f9a1c', 0.24, 0.55), 'gold': ('#8f6f3c', 0.24, 1.0), 'mesh': ('#2a2c2f', 0.50, 0.7),
    'liner': ('#0b0c0d', 0.80, 0.0), 'screen_edge': ('#14181c', 0.20, 0.0), 'seat_seam': ('#1d1e21', 0.70, 0.0), 'lens_red': ('#8f0d10', 0.14, 0.0), 'lens_turn': ('#d9730c', 0.12, 0.0), 'lens_turn_solid': ('#d9730c', 0.12, 0.0),
    'mirror_shell': ('#121315', 0.40, 0.0), 'lamp_silver': ('#c9ccd0', 0.16, 1.0), 'lamp_chrome': ('#d4d8dc', 0.09, 1.0), 'lamp_black': ('#0b0b0c', 0.45, 0.0), 'steel_dark': ('#2a2b2e', 0.40, 0.8),
    'wheel': ('#141517', 0.34, 0.45), 'wheel_lip': ('#17181a', 0.32, 0.45), 'carrier': ('#1b1c1e', 0.40, 0.6), 'caliper': ('#b4b7bb', 0.30, 0.95), 'fork_out': ('#a7abb0', 0.26, 1.0), 'fork_in': ('#26272a', 0.14, 1.0),
    'fork_cap': ('#a7abb0', 0.28, 1.0), 'fork_foot': ('#1b1c1e', 0.44, 0.5), 'yoke': ('#1d1e20', 0.38, 0.6), 'engine': ('#17181a', 0.52, 0.45), 'engine_grey': ('#1d1e20', 0.50, 0.45), 'alloy_dark': ('#1b1c1f', 0.42, 0.6),
    'silencer': ('#8a7f70', 0.28, 1.0), 'silencer_end': ('#1a1b1d', 0.38, 0.6), 'grip': ('#0e0e0f', 0.82, 0.0), 'seat': ('#131315', 0.74, 0.0), 'chain': ('#77705f', 0.36, 0.95),
}
PARTS = {'upper': H.upper, 'recess': H.recess, 'lamp': H.lamp, 'lips': H.lips, 'side': H.side, 'fins': H.fins, 'duct': H.duct, 'tank': H.tank, 'covers': H.covers, 'belly': H.belly,
         'screen': P.screen, 'mirrors': P.mirrors, 'dash': P.dash, 'guard': P.guard, 'seat': P.seat, 'tail': P.tail, 'rear_end': P.rear_end, 'letters': P.letters,
         'wheels': G.wheels, 'discs': G.discs, 'feet': G.feet, 'brakes': G.brakes, 'front': G.front, 'bars': G.bars, 'drive': G.drive,
         'frame': FR.frame, 'engine': FR.engine, 'exhaust': FR.exhaust, 'swingarm': FR.swingarm, 'rests': FR.rests, 'radiator': FR.radiator, 'plastics': FR.plastics}
# 1.74 m of him: hips on the seat behind the tank, hands on the bars, the balls of his feet on the rests
u = G.BAR[1] - G.BAR[0]
u = u / np.linalg.norm(u)
POSE = Pose(hip=(0.921, -0.325), lean=(42, 17), head=(38, 2), grip=tuple(G.BAR[0] + u * 0.103), bar=tuple(u), peg=(0.245, 0.397, -0.274), knee=0.262, elbow=0.375, toe=12.0, out=12.0)
RIDER = RN.Rider(POSE, G.BAR, ('#16181c', '#55c81e', '#8b9096'), ('#17191d', '#55c81e', '#c9ccd0'))
BIKE = B.Bike('ninjah2', {'paint': '#64686e'}, G.F, G.REAR, PARTS, lambda: (P.lamp_pictures(), P.tail_picture()), SIZES, looks=LOOKS, pictures=pictures, rider=RIDER)

if __name__ == '__main__':
    B.main(BIKE)

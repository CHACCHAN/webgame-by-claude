"""
Honda NSR250R (MC21) of 1990, remodelled: the cowl's sections and lines as they were measured on photographs, now cut into panels with real
gaps (nsr_body.py, cuts.py), lamps, screen, mirrors, the three instruments (nsr_parts.py), the running gear (nsr_gear.py, running.py), the
frame of two spars, the arched swingarm, engine and chambers (nsr_frame.py).

  BLENDER=<bin> node frontend/tools/blender-models.cjs nextbikes nsr250r
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [p for p in (HERE, os.path.join(os.path.dirname(HERE), 'cars')) if p not in sys.path]

import numpy as np
import panelkit as pk

pk.PAINTS = ('paint', 'livery_red', 'accent2')                                   # (the fields a paint scheme recolours carry the seams' texture)

import bikenext as B
import nsr_body as H
import nsr_frame as FR
import nsr_gear as G
import nsr_parts as P
import rider_next as RN
from rider_form import Pose

SIZES = [(G.TYRE_F, True, [('KAGURA SV56', 0.05, 0.36), ('110/70R17', 0.42, 0.62), ('TUBELESS RADIAL', 0.68, 0.96)]),
         (G.TYRE_R, False, [('KAGURA SV56', 0.05, 0.36), ('150/60R17', 0.42, 0.62), ('TUBELESS RADIAL', 0.68, 0.96)])]


def pictures(trim):
    import running as R
    import nextkit as NK
    trim.region('disc', *R.disc_picture(0.0960, 0.1380))
    trim.region('core', *NK.core())
    trim.region('dial_face', P.dial_picture(), 0.34, 0.0)


def materials(m, material):
    m['rim'] = material('rim', '#d01420', 0.26, 0.0, coat=0.0)


LOOKS = {
    'liner': ('#0b0c0d', 0.80, 0.0), 'screen_edge': ('#22272c', 0.20, 0.0), 'seat': ('#141416', 0.76, 0.0), 'seat_seam': ('#1f2023', 0.70, 0.0), 'lens_red': ('#8f0d10', 0.14, 0.0),
    'lens_turn_solid': ('#d9730c', 0.12, 0.0), 'mirror_shell': ('#101113', 0.34, 0.0), 'lamp_black': ('#0b0b0c', 0.45, 0.0), 'steel_dark': ('#2a2b2e', 0.40, 0.8), 'mark_navy': ('#14204c', 0.30, 0.0),
    'mark_white': ('#eeeeea', 0.30, 0.0), 'mark_red': ('#d0121c', 0.30, 0.0), 'frame': ('#d9dcdf', 0.36, 0.80), 'carrier': ('#b7ab8c', 0.34, 1.0), 'caliper': ('#2a2826', 0.40, 0.5), 'fork_low': ('#d6d9dc', 0.30, 0.85), 'fork_in': ('#d5d9dd', 0.10, 1.0),
    'fork_foot': ('#b9bdc2', 0.34, 1.0), 'yoke': ('#b9bdc2', 0.30, 1.0), 'yoke_low': ('#8f9398', 0.42, 0.9), 'engine': ('#4b4d50', 0.48, 0.7), 'engine_grey': ('#6a6c6f', 0.52, 0.7), 'alloy_dark': ('#3a3c40', 0.42, 0.6),
    'chamber': ('#17171a', 0.46, 0.35), 'weld': ('#26262a', 0.44, 0.4), 'silencer': ('#dfe2e5', 0.33, 0.80), 'silencer_end': ('#a4a8ad', 0.36, 1.0), 'spring': ('#a5131b', 0.34, 0.0), 'gold': ('#a98a46', 0.28, 1.0),
    'grip': ('#0e0e0f', 0.82, 0.0), 'chain': ('#8d8472', 0.36, 0.95), 'rubber': ('#101011', 0.85, 0.0),
}
PARTS = {'upper': H.upper, 'sides': H.sides, 'bolts': H.bolts, 'tank': H.tank, 'tail': H.tail, 'seat': H.seat,
         'lamps': P.lamps, 'screen': P.screen, 'mirrors': P.mirrors, 'dash': P.dash, 'cockpit': P.cockpit, 'indicators': P.indicators, 'rear_end': P.rear_end, 'letters': P.letters,
         'wheels': G.wheels, 'discs': G.discs, 'feet': G.feet, 'brakes': G.brakes, 'front': G.front, 'bars': G.bars, 'drive': G.drive, 'guard': G.guard,
         'frame': FR.frame, 'engine': FR.engine, 'exhaust': FR.exhaust, 'swingarm': FR.swingarm, 'rests': FR.rests, 'radiator': FR.radiator, 'plastics': FR.plastics}
# 1.74 m of him: hips well back on the thin seat, hands on the low bars, the balls of his feet on the rests
u = G.BAR[1] - G.BAR[0]
u = u / np.linalg.norm(u)
POSE = Pose(hip=(0.892, -0.375), lean=(44, 18), head=(39, 2), grip=tuple(G.BAR[0] + u * 0.100), bar=tuple(u), peg=(0.214, 0.359, -0.236), knee=0.255, elbow=0.360, toe=12.0, out=12.0)
RIDER = RN.Rider(POSE, G.BAR, ('#1a1c22', '#e4e4df', '#c8161d'), ('#ecece8', '#c8161d', '#1a2d6b'))
BIKE = B.Bike('nsr250r', {'paint': '#f2f2ee', 'livery_red': '#d0121c', 'accent2': '#173ca0'}, G.F, G.REAR, PARTS, lambda: (P.lamp_pictures(), P.tail_picture()), SIZES, looks=LOOKS, pictures=pictures,
              live=('rim',), materials=materials, toned=('rim',), rider=RIDER)

if __name__ == '__main__':
    B.main(BIKE)

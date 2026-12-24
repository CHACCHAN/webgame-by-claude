"""
The Xiaomi SU7 Max's body as one fair sheet (meshkit.Skin). The lines were traced in five photographs of one car that were solved
together (cameras, lines and wheels at once), what runs level across or along the car was given its shape from above by the
published length and by the outlines of the side, front and rear views; a sheet without needless bends was laid through them
(tools' working files are not kept; the result is `fitdata/su7/skin.npz` and `lines.json`). The published figures (length 4,997,
width 1,963, height 1,440 without the sensor on the roof, wheelbase 3,000 mm) hold the scale. docs/ASSETS.md lists the sources.

LINE: lines seen in several photographs; PLACE: outlines read off one and laid on the sheet by its rays.
Frame: the game's car frame, origin on the ground between the axles, +x the car's left, +z ahead.
"""
import json
import os

import numpy as np

import meshkit as mk

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, 'fitdata', 'su7')
WHEELBASE, AXLE, R_TYRE = 3.000, 1.500, 0.352

_d = json.load(open(os.path.join(DATA, 'lines.json')))
LINE = {k: np.array(v, float) for k, v in _d['lines'].items()}
AT = {k: np.array(v, float) for k, v in _d['points'].items()}
PLACE = {k: np.array(v, float) for k, v in _d['places'].items()}
BASE, = mk.load(os.path.join(DATA, 'skin.npz'), 'body')
NOSE_Z, TAIL_Z = 2.485, -2.512                                              # the published length, split as the side photograph shows it

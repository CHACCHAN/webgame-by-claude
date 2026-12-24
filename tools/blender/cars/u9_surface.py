"""
The Yangwang U9's body as two fair sheets (meshkit.Skin). The lines were traced in up to ten of 39 photographs that were solved
together (cameras, lines and wheels at once); a sheet without needless bends was laid through them (tools' working files are not
kept; the result is `fitdata/u9/skin.npz` and `lines.json`). The published figures (length 4,966, width 2,029, height 1,295,
wheelbase 2,900 mm) hold the scale. docs/ASSETS.md lists the sources.

BODY carries all that is painted below the glass, HOUSE windscreen, roof, side windows and engine cover. What is finer than the
sheets' triangles is laid on them as folds: the step in the bonnet, the hollow beside it, the door's hollow, the leaning fin.

Frame: the game's car frame, origin on the ground between the axles, +x the car's left, +z ahead.
"""
import json
import os

import numpy as np

import meshkit as mk

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, 'fitdata', 'u9')
WHEELBASE, TRACK, R_TYRE, AXLE = 2.900, 1.720, 0.360, 1.450

_d = json.load(open(os.path.join(DATA, 'lines.json')))
LINE = {k: np.array(v, float) for k, v in _d['lines'].items()}
AT = {k: np.array(v, float) for k, v in _d['points'].items()}
BASE, HOUSE = mk.load(os.path.join(DATA, 'skin.npz'), 'body', 'house')
BODY = BASE

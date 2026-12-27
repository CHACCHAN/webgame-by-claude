"""
poke.py <folder of the built arrays> <id> [id …]: which parts of a town vehicle's lamps stand out of its skin, in mm.
The folder is the one the vehicle's build writes <id>.npz and <id>.json into. {} for both levels (f fine, r rough) is right; a wing mirror's
'chrome' is outside by nature.
"""
import importlib
import sys
from pathlib import Path

import without_blender  # noqa: F401
import fleet_looks
import numpy as np

LAMPS = ('lens', 'mirror', 'bulb', 'drl', 'chrome', 'amber', 'lamp_dark', 'clear', 'red_on', 'prisms', 'lamp_white')

if len(sys.argv) < 3:
    sys.exit(__doc__)
for id in sys.argv[2:]:
    z, names = np.load(Path(sys.argv[1]) / f'{id}.npz'), list(fleet_looks.L)
    shape = importlib.import_module('saloon' if id == 'cab' else id).SHAPE
    for level in 'fr':
        P, look, out = z[f'{level}_P'], z[f'{level}_U'][:, 4].astype(int), {}
        for i in np.unique(look):
            if names[i] not in LAMPS:
                continue
            k = (look == i) & (np.abs(P[:, 0]) > 0.42) & (np.abs(P[:, 2]) > 1.3) & (P[:, 1] > 0.5)      # the corners, where the lamps are
            d = shape.body(P[k]) if k.any() else np.zeros(0)
            if (d > 0.002).any():
                out[names[i]] = (round(float(d.max() * 1000), 1), int((d > 0.002).sum()), [round(float(q), 2) for q in P[k][d.argmax()]])
        print(id, level, out)

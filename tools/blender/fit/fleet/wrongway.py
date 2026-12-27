"""
wrongway.py (inside Blender): parts of a town vehicle whose triangles look the other way than their normals: they are not
drawn, or lit from behind.
  blender -b -t 4 --factory-startup --python-exit-code 1 -P tools/blender/fit/fleet/wrongway.py -- <folder of the built arrays> <id> [id …]
"all right", or per part the share that is right and the lines of the script it comes from. The folder is asked for its atlas.json only.
"""
import importlib
import os
import sys
import traceback
from pathlib import Path

import numpy as np

FLEET = Path(os.environ.get('FLEET') or Path(__file__).resolve().parents[2] / 'fleet')
sys.path[:0] = [str(FLEET), str(FLEET.parent / 'cars')]
sys.dont_write_bytecode = True
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
if len(args) < 2:
    sys.exit(__doc__)

import fleet_kit as F  # noqa: E402
import fleet_parts as X  # noqa: E402

X.load_atlas(args[0])
F.set_level(False)
put = F.Vehicle.add
for id in args[1:]:
    seen = {}

    def add(self, mat, part, both=False, mirror=False, **k):
        P, N, T = (np.asarray(q) for q in (part[:3] if isinstance(part, (tuple, list)) else (part.P, part.N, part.T)))      # loose triangles, or a Panel
        if len(T):
            T = T.astype(int)
            f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
            right = float(((f * N[T].mean(1)).sum(1) > 0)[np.linalg.norm(f, axis=1) > 1e-9].mean())
            if right < 0.7:
                seen[(mat, tuple(f'{q.name}:{q.lineno}' for q in traceback.extract_stack()[-4:-1]))] = round(right, 2)
        return put(self, mat, part, both=both, mirror=mirror, **k)

    F.Vehicle.add = add
    importlib.import_module(id).build()
    F.Vehicle.add = put
    print('WAY', id, seen or 'all right', flush=True)

"""
parts.py (inside Blender): single parts of a car as arrays, in seconds instead of the whole car's minutes. soft.py and
cmp.py then draw them (--src parts), and `<id>.py -- --parts <folder>` builds a car out of them.

  blender -b -t 4 --factory-startup --python-exit-code 1 -P tools/blender/fit/parts.py -- <id> [part … | module:part …]

No name: the list of the car's parts. `all`: every part. `panels:door` / `panels:*`: straight from <id>_panels.py (…_fittings,
_running, _cabin) even where the car's own list wraps it. The files go to FIT_HOME/<id>/parts/<part>.npz ({i}_P, _N, _T, _uv,
_m = material, node, group; in the parts' own frames) and place.json (lift, pitch, wheels, pivots). A part that fails says
why and the others go on. The car's lines are kept until its surface or its lines() change.
For other families: any script that can write triangles P (n,3,3) with np.savez is drawn with --src npz:<file>.
"""
import hashlib
import importlib
import json
import os
import pickle
import sys
import time
import traceback
from pathlib import Path

import numpy as np

KITS = Path(os.environ.get('FIT_KITS') or Path(__file__).resolve().parent.parent / 'cars')
sys.path.insert(0, str(KITS))
sys.dont_write_bytecode = True


def lines(name, make, keep):
    """the car's lines, worked out again only when their sources have changed"""
    key = hashlib.sha1(b''.join((KITS / f).read_bytes() for f in (f'{name}_surface.py', f'{name}_panels.py', 'surfkit.py', 'panelkit.py'))).hexdigest()
    if keep.exists():
        old, L = pickle.loads(keep.read_bytes())                                     # (our own file, written below)
        if old == key:
            return L
    L = make()
    keep.write_bytes(pickle.dumps((key, L)))
    return L


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if not argv:
        sys.exit(__doc__)
    import panelkit as pk
    name, *want = argv
    m = importlib.import_module(name)
    car = getattr(m, 'CAR', None)                                                    # (r34.py is older than nextkit.Car: module:part names, wheels at 0.33 m)
    if not want:
        print('PART', ' '.join(car.parts) if car else 'no CAR in this script: name module:part, e.g. panels:*')
        return
    out = Path(os.environ.get('FIT_HOME') or '~/fit').expanduser() / name / 'parts'
    out.mkdir(parents=True, exist_ok=True)
    wheels, y = (car.wheels, car.y) if car else (m.WHEELS, 0.330)
    (out / 'place.json').write_text(json.dumps(dict(lift=getattr(car, 'lift', getattr(m, 'LIFT', 0.0)), pitch=getattr(car, 'pitch', 0.0), wheels={k: [x, y, z] for k, (x, z) in wheels.items()},
                                                    pivots={k: list(map(float, v)) for k, v in (car.pivots if car else {}).items()})))
    jobs = {}
    for w in list(car.parts) if want == ['all'] and car else want:
        if ':' in w:
            module, part = w.split(':')
            parts = importlib.import_module(f'{name}_{module}').PARTS
            jobs.update(parts if part == '*' else {part: parts[part]})
        else:
            jobs[w] = car.parts[w]
    t = time.time()
    L = lines(name, car.lines if car else importlib.import_module(name + '_panels').lines, out.parent / 'lines.pkl')
    print(f'PART lines {time.time() - t:.1f} s')
    for k, v in L.items():
        if np.isnan(v).any():
            print('PART line', k, 'leaves the surface at', int(np.isnan(v).any(1).sum()), 'of', len(v), 'points')
    failed = 0
    for part, make in jobs.items():
        t, soup = time.time(), pk.Soup()
        try:
            make(soup, L)
        except Exception:                                                            # the next part all the same
            failed += 1
            print('PART', part, 'FAILED\n  ' + '\n  '.join(traceback.format_exc().splitlines()[-9:]), flush=True)
            continue
        if getattr(car, 'bend', None):
            for it in soup.items:
                if it['node'] == 'body':
                    it['P'], it['N'] = car.bend(it['P'], it['N'])
        d = {}
        for i, it in enumerate(soup.items):
            d.update({f'{i}_{k}': it[k] for k in ('P', 'N', 'T', 'uv') if it[k] is not None})
            d[f'{i}_m'] = np.array([it['mat'], it['node'], it['group'] or part])
        np.savez(out / f'{part}.npz', **d)
        print('PART', part, soup.tris(), f'triangles {time.time() - t:.1f} s', flush=True)
    if failed:
        sys.exit(f'PART {failed} of {len(jobs)} failed')


main()

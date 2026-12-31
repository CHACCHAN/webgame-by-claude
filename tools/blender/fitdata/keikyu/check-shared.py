"""Build each neighbour's parts in isolation, once on the base, once on the candidate.
blender -b --factory-startup --python-exit-code 1 -P check-shared.py -- <tools/blender> <report.json>
Compare both JSON files. No project modules are imported from the caller's tree.
"""
from hashlib import sha256
import json
from pathlib import Path
import sys

sys.dont_write_bytecode = True
src = Path(sys.argv[-2]).resolve()
sys.path[:0] = [str(src / 'parts'), str(src)]
import train_kit as K
import e231_bogie as b231
import e231_coupler as c231
import e231_roof as r231
import e235_bogie as b235
import e235_coupler as c235
import e235_roof as r235
import e235_underfloor as u235
import tobu30000_bogie as tb
import tobu30000_coupler as tc
import tobu30000_roof as tr
import tobu30000_underfloor as tu
import tobu_modern_roof as modern


results = {}


def check(build, *args, **kwargs):
    name = f'{build.__module__}.{build.__name__} {args} {kwargs}'
    part = K.Part(name)
    build(part, *args, **kwargs)
    # Ignore enumeration order and which loop is first on a face.
    # Keep winding, materials, smooth flags and coordinates to 1 µm.
    def face_key(f):
        points = [tuple(round(c * 1_000_000) for c in v.co) for v in f.verts]
        loop = min(tuple(points[i:] + points[:i]) for i in range(len(points)))
        return part.slots[f.material_index], f.smooth, loop
    bm = part.bm
    assert name not in results and bm.faces, name
    digest = sha256()
    for face in sorted(map(face_key, bm.faces)):
        digest.update(repr(face).encode('ascii'))
    results[name] = [len(bm.verts), len(bm.edges), len(bm.faces), digest.hexdigest()]
    bm.free()


for kind in ('DT61G', 'TR246', 'TR246M'):
    check(b231.bogie, 6.9, kind)
for cp in (c231, c235):
    check(cp.front_coupler)
    check(cp.intercar_coupler, 10.0)
for roof in (r231, r235):
    check(roof.pantograph, -7.2)
for motor in (True, False):
    check(b235.bogie, 6.9, motor, parking=not motor)
    check(tb.bogie, -6.9, motor, facing=-1)
check(u235.underfloor_cab)
check(u235.underfloor_motor)
check(tc.front, 10.0)
check(tc.intercar_coupler, 10.0)
for kind in ('cab', 'middle'):
    check(tu.underfloor, kind)
    check(tr.roof, kind)
    for style in ('50000', '80000', '90000'):
        check(modern.roof, kind, style)
Path(sys.argv[-1]).write_text(json.dumps(results, sort_keys=True, indent=2) + '\n')
print('Generated', len(results), 'parts;', sum(s[2] for s in results.values()), 'faces')

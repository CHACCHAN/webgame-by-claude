"""Build each E233 call to E231 parts with defaults. Compare the geometry
and shading with the same unmodified modules from the former roof tree.
blender -t 4 -b --factory-startup --python-exit-code 1 -P shared.py -- OLD/tools/blender
"""
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import sys

sys.dont_write_bytecode = True
now = Path(__file__).resolve().parents[2]
before = Path(sys.argv[sys.argv.index('--')+1])
sys.path[:0] = [str(now), str(now/'parts')]
import train_kit as kit


def load(source, name):
    spec = spec_from_file_location('JR_' + name, source/'parts'/(name+'.py'))
    module = module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def geometry(modules, kind):
    bg, uf = modules
    gear = kit.Part('old' if modules == old else 'new')
    if kind == 'M':
        uf.underfloor_m(gear)
    else:
        uf.underfloor_tc(gear, car=kind)
    for zc, facing in ((6.9,1), (-6.9,-1)):
        bg.bogie(gear, zc, 'DT61G' if kind == 'M' else 'TR246M' if zc>0 else 'TR246', facing=facing)
    bm = gear.bm
    faces = [(gear.slots[f.material_index], f.smooth, tuple(tuple(v.co) for v in f.verts))
             for f in bm.faces]
    edges = [(e.smooth, tuple(tuple(v.co) for v in e.verts)) for e in bm.edges]
    bm.free()
    return faces, edges


names = ('e231_bogie','e231_underfloor')
old = [load(before,n) for n in names]
new = [load(now,n) for n in names]
for kind in ('E231','M','E230'):
    former, current = geometry(old,kind), geometry(new,kind)
    assert former == current, kind
    print('E233 defaults', kind, len(current[0]), 'faces,', len(current[1]), 'edges identical')

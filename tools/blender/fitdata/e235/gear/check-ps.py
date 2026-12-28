"""Check 1701 contact heights analytically, 69 with the Blender mesh.
The geometry used in the game is the 5.00 m one. This is not a
simulation of live motion, suspension or the contact force.
"""
from collections import Counter
from itertools import combinations
from math import hypot
from pathlib import Path
import sys

from mathutils.bvhtree import BVHTree

sys.dont_write_bytecode = True
HOME = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(HOME/'parts'), str(HOME)]
import train_kit as K
import roof_n1000 as R
import e235_body as B
import e235_panto as P
import e235_roof as RF

R.set_roof_profile([(x,y) for x,y,*_ in B.half_profile()])
JOINS = {frozenset((k,w)) for k, others in {
    'roof': ['plinths','feeds'],
    'plinths': ['frame','feeds'],
    'frame': ['feeds','shaft','knee cranks'],
    'shaft': ['lower','knee cranks'],
    'lower': ['knee'],
    'knee': ['upper','knee cranks'],
    'knee cranks': ['balance','drawbar'],
    'upper': ['carrier'],
    'balance': ['carrier'],
    'carrier': ['shoes'],
    'shoes': ['horns']
}.items() for w in others}


def linkage():
    gaps = []
    last = None
    for n in range(1701):
        top = (3950+n)*.001
        a,b,c,d = P.pivots(top)
        assert abs(hypot(a, b-P.SHAFT) - 1.2351) < 1.e-8
        assert abs(hypot(c-a, d-b) - 1.4925) < 1.e-8
        assert abs(d+.1125-top) < 1.e-8
        assert (last is None or b>last) and b<top
        last = b
        u,v = c-a,d-b
        t = min(1.,max(0.,(-a*u+(P.SHAFT-b)*v)/(u*u+v*v)))
        gaps.append(hypot(a+u*t,b+v*t-P.SHAFT)-.0195-.031)
    print('upper tube to main shaft, mm', len(gaps), 1.e3*min(gaps))
    assert min(gaps)>.006


def trees(part, offsets):
    part.bm.verts.index_update()
    v = [p.co.copy() for p in part.bm.verts]
    f = [[p.index for p in face.verts] for face in part.bm.faces]
    part.bm.free()
    starts = list(offsets.values())+[len(f)]
    return max(p.z for p in v), {name: BVHTree.FromPolygons(v,f[i:j])
                               for name,i,j in zip(offsets, starts, starts[1:])}


def roof():
    part = K.Part('cover')
    z = RF.AC_Z['middle']
    RF.roof_sheet(part,False,z,B.END,B.CAB_JOIN)
    RF.air_conditioner(part,z)
    # Include the skin below the ribs. Only the raised plinths and the
    # feet of the cable clips are allowed to penetrate it.
    mm = R._Mesh(part)
    xs = [x for x,y,*_ in B.half_profile() if y>=3.40]
    xs = sorted(set(xs+[-x for x in xs]))
    for a,b in zip(xs,xs[1:]):
        mm.face([mm.v((x,R.roof_profile_y(x),u)) for x,u in
                 ((a,-9.75),(b,-9.75),(b,-4.),(a,-4.))], 'e_roof')
    return trees(part,{'roof':0})[1]


def clearance():
    failed,checks = Counter(), Counter()
    still = roof()
    for n in range(69):
        height = (3950+n*25)*.001
        part, offsets = K.Part('trial'), {}
        tris = P.pantograph(part,*RF.PANTOGRAPH,height=height,groups=offsets)
        top, movable = trees(part,offsets)
        if n in (0,42,68):
            print(height, top, tris, P.pivots(height))
        assert abs(top-height)<1.e-6
        sample = {**still, **movable}
        for a,b in combinations(sample,2):
            if frozenset((a,b)) in JOINS:
                continue
            checks[a,b] += 1
            hits = sample[a].overlap(sample[b])
            if hits:
                if not failed[a,b]:
                    print('first contact', a, b, height, len(hits), hits[:6])
                failed[a,b] += 1
    print(len(checks),'pairs,',sum(checks.values()),'checks,',sum(failed.values()),'contacts')
    assert not failed, failed


def compare_prior(path):
    """Require exact equality across the extraction of the common arms.
    Use e0cc94e0:tools/blender/parts/e235_panto.py as the input.
    """
    from importlib.util import module_from_spec, spec_from_file_location
    spec = spec_from_file_location('old_ps33h',path)
    old = module_from_spec(spec)
    spec.loader.exec_module(old)

    def signature(module,y):
        part, groups = K.Part('trial'), {}
        n = module.pantograph(part,*RF.PANTOGRAPH,height=y,groups=groups)
        part.bm.verts.index_update()
        xyz = [tuple(v.co) for v in part.bm.verts]
        faces = [(part.slots[f.material_index],f.smooth,tuple(v.index for v in f.verts)) for f in part.bm.faces]
        part.bm.free()
        return n,groups,xyz,faces

    for y in (P.FOLDED,4.5117,4.91,P.WORK,5.65):
        trial = signature(P,y)
        assert signature(old,y) == trial
        print('PS33H identical',y,len(trial[2]),'vertices',len(trial[3]),'faces')


if '--prior' in sys.argv:
    compare_prior(sys.argv[sys.argv.index('--prior')+1])
linkage()
clearance()

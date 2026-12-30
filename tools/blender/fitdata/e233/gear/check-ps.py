"""Check 1706 contact heights analytically, 70 with the Blender mesh.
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
import e233_body as B
import e233_panto as P
import e231_roof as RF

RF.set_roof_profile(B,crown=3.620)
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
    for n in range(1706):
        top = (3945+n)*.001
        a,b,c,d = P.pivots(top)
        assert abs(hypot(a, b-P.SHAFT) - 1.25551) < 1.e-8
        assert abs(hypot(c-a, d-b) - 1.47584) < 1.e-8
        assert abs(d+.11449-top) < 1.e-8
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
    # The 4 variants share the deck at the pantograph end except for
    # the pitch of the beads. Include each roof once in the same tree.
    for variant in ('chuo','keihin','keiyo','saikyo'):
        RF.roof_set(part,False,variant,B.END,B.RIB_END,P.STATION,collector=lambda *args,**kw:0)
    # Include the skin below the ribs. Only the raised plinths and the
    # feet of the cable clips are allowed to penetrate it.
    mm = R._Mesh(part)
    xs = [x for x,_ in RF._PROFILE]
    xs = sorted(set(xs+[-x for x in xs]))
    for a,b in zip(xs,xs[1:]):
        mm.face([mm.v((x,RF.roof_profile_y(x),u)) for x,u in
                 ((a,-9.75),(b,-9.75),(b,-4.),(a,-4.))], 'e_roof')
    return trees(part,{'roof':0})[1]


def clearance():
    failed,checks = Counter(), Counter()
    still = roof()
    for n in range(70):
        height = (min(5650,3945+n*25))*.001 if n!=42 else 5.0
        part, offsets = K.Part('trial'), {}
        tris = P.pantograph(part,*P.STATION,height=height,groups=offsets)
        top, movable = trees(part,offsets)
        if n in (0,42,69):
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


linkage()
clearance()

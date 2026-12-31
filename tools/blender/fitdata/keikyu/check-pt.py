"""PT7117-A folding and clearance. Use models' Blender, 4 threads.
Check the actual generated faces, both directions, without a scene.
The delivered car uses the raised position. The intermediate heights
are geometric checks of the builder, not a simulated live mechanism.
"""
from collections import Counter
from itertools import combinations
from math import hypot
from pathlib import Path
import sys

from mathutils.bvhtree import BVHTree

sys.dont_write_bytecode = True
BASE = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(BASE/'parts'), str(BASE)]
import train_kit as K
import pt7117a_n1000 as PT
import roof_n1000
import body_n1000 as BD

roof_n1000.set_roof_profile([(x, y) for x, y, *_ in BD.half_profile()])
# Exclude only the intended assemblies, such as the carrier pinned to
# the upper tube, the two arms joined by the knee and damping hardware
# attached to the frame. Never exclude the two long tubes from one another.
CONTACT = {
    'base': ['shaft', 'equipment', 'damper', 'push', 'cables'],
    'shaft': ['lower', 'pivots'],
    'equipment': ['head', 'cables'],
    'lower': ['pivots', 'damper'],
    'pivots': ['upper', 'balance', 'push'],
    'upper': ['headPin'],
    'headPin': ['head'],
    'balance': ['head'],
    'head': ['horns'],
}
JOINS = {frozenset((k,v)) for k,parts in CONTACT.items() for v in parts}
assert frozenset(('lower','upper')) not in JOINS


def distance_to_shaft(a, b):
    # Project the lower shaft onto the upper tube, with both radii.
    u, y = a
    dx, dy = b[0]-u, b[1]-y
    t = max(0, min(1, -(u*dx+y*dy)/(dx**2+dy**2)))
    return hypot(u+t*dx, y+t*dy)-.034-.028


def linkage():
    gap = []
    last = None
    for index in range(951):
        top = (4050+index)/1000.
        ku, ky, hu, hy = PT.pivots(top)
        assert abs(hypot(ku, ky-PT.P_SHAFT_Y)-1.07)<1.e-8
        assert abs(hypot(hu-ku, hy+PT.P_LUG-ky)-1.30)<1.e-8
        assert (last is None or ky>last) and ky<top
        last = ky
        gap.append(distance_to_shaft((ku, ky-PT.P_SHAFT_Y), (hu, hy+PT.P_LUG-PT.P_SHAFT_Y)))
    assert min(gap)>.005
    print(len(gap),'heights, shaft to upper tube clearance >=',round(min(gap)*1000,3),'mm')
    print('working knee and head stations',PT.P_Z+ku,PT.P_Z+hu)


def pieces(end, height):
    offsets = {}
    part = K.Part('pt')
    PT.pantograph(part, end*PT.P_Z, height=height, knee=end, lowered=height==4.05, groups=offsets)
    offsets['cables'] = len(part.bm.faces)
    PT.pantograph_gear(part, end*PT.P_Z, knee=end)
    part.bm.verts.index_update()
    v = [v.co.copy() for v in part.bm.verts]
    assert abs(max(p.z for p in v)-height)<1.e-6
    f = [[p.index for p in face.verts] for face in part.bm.faces]
    part.bm.free()
    i = list(offsets.values())+[len(f)]
    return {name:BVHTree.FromPolygons(v, f[i[j]:i[j+1]]) for j,name in enumerate(offsets)}


def clear():
    failures, checks = Counter(), Counter()
    for end in (1,-1):
        for i in range(39):
            height = (4050+25*i)/1000.
            groups = pieces(end, height)
            for a, b in combinations(groups, 2):
                if frozenset((a,b)) in JOINS:
                    continue
                checks[a,b] += 1
                overlaps = groups[a].overlap(groups[b])
                if not overlaps:
                    continue
                if failures[a,b]==0:
                    print('first collision',a,b,end,height,len(overlaps),overlaps[:3])
                failures[a,b] += 1
    print('pairs',len(checks),'assemblies per pair',min(checks.values()),
          'checks',sum(checks.values()),'failed',sum(failures.values()))
    assert not failures, failures


linkage()
clear()

"""Check animated leg clearance against the moving pronotum and the two closed forewings.
Run in Blender. The first argument after -- can be a different version of the model sources.
"""
from collections import defaultdict
from functools import cache
from pathlib import Path
import sys

import numpy as np
from mathutils.bvhtree import BVHTree

sys.dont_write_bytecode = True
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
sys.path.insert(0, args[0] if args else str(Path(__file__).resolve().parents[2]))
import roach_body as B
import roach_legs as L
import roach_rig as R


def tree(p, co):
    return BVHTree.FromPolygons(co, [f for f, _ in p.faces])


def parts(k):
    rest = R.leg_frames(1, k, 0., rest=True)
    # Rigid weights. Express each part in its bone's frame once.
    result = {}
    for p in L.build_leg(k, rest):
        key = p.name.split('_')[0]
        origin, *axes = rest[key]
        result[key] = p, (np.asarray(p.co) - origin) @ np.asarray(axes).T
    return result


def surface(p, co):
    # Avoid building BVHs where the enclosing boxes don't even meet.
    return co.min(axis=0), co.max(axis=0), cache(lambda: tree(p, co))


def touch(a, b):
    lo1, hi1, get1 = a
    lo2, hi2, get2 = b
    if (lo1 > hi2).any() or (lo2 > hi1).any():
        return False
    return bool(get1().overlap(get2()))


def contacts(n=192):
    shell = {}
    for p in [B.build_pronotum()] + [B.build_tegmen(side)[0] for side in (1, -1)]:
        shell[p.name] = surface(p, np.array(p.co))
    hits = defaultdict(set)
    geometry = {k: parts(k) for k in R.LEGS}
    for frame in range(n + 1):
        t = frame / n
        rot, d = R.body_pose(t)
        for side, label in [(1, 'L'), (-1, 'R')]:
            previous = {}
            for k, parts_by_bone in geometry.items():
                fr = R.leg_frames(side, k, t)
                leg = {}
                for key, (p, coords) in parts_by_bone.items():
                    o, X, Y, Z = fr[key]
                    world = o + coords @ np.array([side * X, Y, Z])
                    co = R.THORAX_PIVOT + (world - R.THORAX_PIVOT - d) @ rot
                    name = f'{label}{k}_{key}'
                    leg[name] = surface(p, co)
                    for neighbour, other in previous.items():
                        if touch(leg[name], other):
                            hits[(name, neighbour)].add(frame)
                    if key in ('femur', 'tibia'):
                        for part, fixed in shell.items():
                            if touch(leg[name], fixed):
                                hits[(name, part)].add(frame)
                previous = leg
    print(f'{n + 1} poses, adjacent legs and knee segments against closed shell')
    for pair in sorted(hits):
        print(*pair, len(hits[pair]))
    print('affected phases', len(set().union(*hits.values())))
    return hits


if __name__ == '__main__':
    hits = contacts()
    if not args and hits:
        raise RuntimeError('legs overlap, see the samples above')

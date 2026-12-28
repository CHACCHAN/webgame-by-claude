"""Check sampled triangle contacts on the delivered skin, after packed.cjs with ROACH_POSES set.
Blender --python posture.py -- [before/rig.json] after/rig.json
"""
from collections import defaultdict
from functools import cache
import json
from pathlib import Path
import sys

from mathutils.bvhtree import BVHTree
import numpy as np


def surface(points, faces):
    # Most parts don't even meet in projection. Construct BVHs only as needed.
    return points.min(axis=0), points.max(axis=0), cache(lambda: BVHTree.FromPolygons(points, faces, all_triangles=True))


def touch(a, b):
    lo1, hi1, get1 = a
    lo2, hi2, get2 = b
    if (lo1 > hi2).any() or (lo2 > hi1).any():
        return False
    return bool(get1().overlap(get2()))


def contacts(file):
    data = json.loads(Path(file).read_text())
    names = data['names']
    track = np.array(data['track']).reshape(-1, len(names), 4, 4).transpose(0, 1, 3, 2)
    assert len(track) == 193
    parts = {name: (names.index(name), np.array(p['xyz']), p['faces']) for name, p in data['parts'].items()}
    assert len(parts) == 34  # 30 leg parts, two closed tegmina, head and pronotum
    hits = defaultdict(set)

    for i, matrices in enumerate(track):
        def mesh(name):
            bone, xyz, faces = parts[name]
            mat = matrices[bone]
            co = (xyz @ mat[:3, :3].T + mat[:3, 3]) * (38 / 3.4)
            return surface(co, faces)

        shell = {name: mesh(name) for name in ('head', 'thorax', 'wing_L', 'wing_R')}
        for side in ('L', 'R'):
            last = {}
            for k in (1, 2, 3):
                leg = {}
                for key in ('coxa', 'femur', 'tibia', 'tarsus1', 'tarsus2'):
                    name = f'leg_{side}{k}_{key}'
                    leg[name] = mesh(name)
                    for neighbour, other in last.items():
                        if touch(leg[name], other):
                            hits[(name, neighbour)].add(i)
                    if key in ('femur', 'tibia'):
                        for part, fixed in shell.items():
                            if touch(leg[name], fixed):
                                hits[(name, part)].add(i)
                last = leg
    print(f'{file}: {len(track)} poses, adjacent legs and knee segments against closed shell and head')
    for pair in sorted(hits):
        print(*pair, len(hits[pair]))
    print('affected phases', len(set().union(*hits.values())), flush=True)
    return hits


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:]
    for reference in args[:-1]:
        contacts(reference)
    if contacts(args[-1]):
        raise RuntimeError('legs overlap, see the samples above')

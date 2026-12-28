"""Check sampled triangle contacts on the delivered skin, after packed.cjs with ROACH_POSES set.
Blender --python posture.py -- [before/rig.json] after/rig.json
"""
from collections import defaultdict
from functools import cache
import json
from math import radians
from pathlib import Path
import sys

from mathutils import Matrix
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


def turns(rest, name, steps):
    # Same as findWings / poseWings in RoachModel.ts. Express the world rotation
    # at the resting hinge in its own frame, then let the animated parent carry it.
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from roach_rig import flight_angles

    local = np.array(rest[name]).reshape(4, 4).T[:3, :3]
    inv = np.linalg.inv(local)
    side = 1 if name.endswith('_L') else -1
    across = np.argmax(np.abs(local[0]))
    for phase in range(steps):
        both = flight_angles(1, phase / steps)
        a = both['hind' if name.startswith('hind') else 'tegmen']
        sweep, lift, twist = map(radians, (-side * a['sweep'], a['lift'], side * a['twist']))
        turn = Matrix.Rotation(sweep, 3, 'Y') @ Matrix.Rotation(lift, 3, 'X') @ Matrix.Rotation(twist, 3, 'Z')
        rotate = inv @ np.array(turn) @ local
        rotate[:, across] *= a.get('unfold', 1)
        yield rotate


def contacts(file):
    data = json.loads(Path(file).read_text())
    names = data['names']
    track = np.array(data['track']).reshape(-1, len(names), 4, 4).transpose(0, 1, 3, 2)
    assert len(track) == 193
    parts = {name: (names.index(name), np.array(p['xyz']), p['faces']) for name, p in data['parts'].items()}
    assert len(parts) == 36  # 30 leg parts, 4 wings, head and pronotum
    hits = defaultdict(set)

    # A full beat can start at any point in a stride. This independent grid is
    # a geometric diagnostic, not a frequency measured in a live race.
    beats = 16
    wings = {name: list(turns(data['restWings'], name, beats)) for name in data['restWings']}
    assert len(wings) == 4
    flight = defaultdict(set)
    for i, matrices in enumerate(track):
        def mesh(name, turn=None):
            bone, xyz, faces = parts[name]
            mat = matrices[bone]
            linear = mat[:3, :3] if turn is None else mat[:3, :3] @ turn
            co = (xyz @ linear.T + mat[:3, 3]) * (38 / 3.4)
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
            if i % 12 == 0 and i != 192:
                legs = [mesh(n) for n in parts if n.startswith('leg_' + side)]
                for name, rotations in wings.items():
                    if not name.endswith(side):
                        continue
                    for j, turn in enumerate(rotations):
                        wing = mesh(name, turn)
                        if any(touch(leg, wing) for leg in legs):
                            flight[name].add((i, j))
    print(f'{file}: {len(track)} poses, adjacent legs and knee segments against closed shell and head')
    for pair in sorted(hits):
        print(*pair, len(hits[pair]))
    print('affected phases', len(set().union(*hits.values())), flush=True)
    print(f'Legs and beating wings, {beats * 16} pairs per side', {k: len(flight[k]) for k in sorted(wings)}, flush=True)
    return hits


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:]
    for reference in args[:-1]:
        contacts(reference)
    if contacts(args[-1]):
        raise RuntimeError('legs overlap, see the samples above')

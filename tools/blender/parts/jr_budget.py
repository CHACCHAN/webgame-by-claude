"""Visibility and triangle accounting for E231 / 209 only."""
import collections
import math

from mathutils import Vector
from mathutils.bvhtree import BVHTree


def _axes():
    # Keep the view from just above the ground and the screen-filling
    # view of either end, as well as the player's eye.
    for deg in (0, 9, -9, 24, -24, 48, -48):
        y = math.tan(math.radians(deg))
        for i in range(12):
            t = math.pi*i/6
            yield Vector((math.sin(t), math.cos(t), y)).normalized()
    yield Vector((0, 0, 1))


def _exposed(p, bvh, directions):
    for d in directions:
        if d.z < 0:
            # A line of sight that reaches the ground before it has left
            # the vehicle envelope is not a view from the road.
            stop = -p.z / d.z
            if abs(p.x+d.x*stop) < 1.50 and abs(p.y+d.y*stop) < 10:
                continue
        if bvh.ray_cast(p+d*.00003, d, 24)[0] is None:
            return True
    return False


def report(root):
    vertices, faces = [], []
    for obj in root.children:
        me = obj.data
        base = len(vertices)
        vertices.extend(v.co.copy() for v in me.vertices)
        for f in me.polygons:
            mat = me.materials[f.material_index].name
            if mat.endswith(('glass', 'cover')):
                continue
            faces.append(tuple(i+base for i in f.vertices))
    bvh = BVHTree.FromPolygons(vertices, faces)
    dirs = tuple(_axes())
    for obj in root.children:
        count = collections.defaultdict(lambda: [0, 0, 0, 0])
        me = obj.data
        for f in me.polygons:
            mat = me.materials[f.material_index].name
            p = f.center
            label = 'roof' if p.z > 3.6 else 'gear' if p.z < 1.05 else 'shell'
            tally = count[label+' '+mat]
            size = len(f.vertices)-2
            tally[0] += size
            if label == 'shell' and (abs(p.y) > 9.3 or abs(p.x)<1.27):
                continue
            if not _exposed(p, bvh, dirs):
                tally[1] += size
                if all(not _exposed(me.vertices[i].co.lerp(p, .09), bvh, dirs) for i in f.vertices):
                    tally[2] += size
            if label == 'roof' and len(f.vertices) == 4:
                a, b, c, d = (me.vertices[i].co for i in f.vertices)
                if any(abs((u-v).length-.006) < 1e-6 for u,v in ((a,b), (b,c), (c,d), (d,a))):
                    tally[3] += size
        for key in sorted(count):
            print('JR-FACE', obj.name, key, *count[key], flush=True)

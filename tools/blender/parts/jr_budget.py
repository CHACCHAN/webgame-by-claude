"""Visibility and triangle accounting for E231 / 209 only."""
import bmesh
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


def _return(f):
    """Return on the edge of a hole in the arch. A thin punched sheet
    without the 6 mm returns leaves the outline and liner at full resolution.
    Keep the holes in the vertical walls at their original depth.
    """
    if len(f.verts) != 4:
        return False
    n = 0
    for e in f.edges:
        d = e.verts[1].co - e.verts[0].co
        if abs(d.x)<1e-6 and abs(d.y)<1e-6 and abs(abs(d.z)-.006)<1e-6:
            n += 1
    return n == 2


def _candidates(obj, bm):
    body = obj.name.endswith('_body')
    for face in bm.faces:
        p = face.calc_center_median()
        mat = obj.data.materials[face.material_index].name
        if body:
            # Avoid nose, skirts, light slots, roof and passenger
            # windows. Only small solid fittings buried in the side skin.
            if abs(p.y)<9.58 and abs(p.x)>1.27 and 1.02<p.z<3.10 and mat.endswith(
                    ('_sill', '_chrome', '_steel', '_jamb', '_black', '_frame', '_end')):
                yield face, p, False
        elif p.z<1.04:
            # A shallow slot under the floor exposes the top of the
            # cabinet behind its mountings, at a narrow range of angles.
            if mat == 'eu_box' and p.z > .865:
                continue
            # Keep the inter-car cable runs complete. The coupler is
            # allowed to lose its buried faces, but not the jumper rings.
            # The wheel treads, web and flanges are part of the low
            # silhouette even where the side frame hides them.
            wheel = .49 < abs(p.x) < .625 and 5.3 < abs(p.y) < 8.55
            if not wheel and not (abs(p.y)>9.49 and abs(p.x)>.60):
                yield face, p, False
        elif mat in ('er_ac','er_light') and abs(p.y)<3 and p.z>3.77 and _return(face):
            yield face, p, True


def _edge_visible(face, centre, bvh, directions):
    # A lid or a row of braces can hide the middle of a large panel
    # and each inset corner. A gap just beyond a lid still needs the
    # backing sheet. Probe the perimeter to within 1 mm on these parts.
    if face.calc_area() < .003:
        return False
    points = [v.co for v in face.verts]
    points.extend(e.verts[0].co.lerp(e.verts[1].co,.5) for e in face.edges)
    for v in points:
        t = min(.12, .001 / max(.001, (centre-v).length))
        if _exposed(v.lerp(centre,t), bvh, directions):
            return True
    return False


def slim(root):
    """Both trucks are rigid children of the car. Use each car's local
    space, independent of its neighbours and position on the track.
    """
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
    savings = dict(thin=0, covered=0)
    for obj in root.children:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        remove = []
        for f, p, thin in _candidates(obj, bm):
            if not thin and (_exposed(p, bvh, dirs)
                             or any(_exposed(v.co.lerp(p,.12), bvh, dirs) for v in f.verts)
                             or (p.z<1.04 and _edge_visible(f,p,bvh,dirs))):
                continue
            remove.append(f)
            savings['thin' if thin else 'covered'] -= len(f.verts)-2
        bmesh.ops.delete(bm, geom=remove, context='FACES')
        bm.normal_update()
        bm.to_mesh(obj.data)
        bm.free()
        obj.data.update()
    return savings

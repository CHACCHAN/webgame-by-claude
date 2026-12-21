"""The five kinds of support vehicle parked on the Edwards apron.

Build from frontend with node tools/blender-models.cjs props airfield_service.
In prop_kit coordinates the cab looks down -X, +Y is up and Z follows each axle.
All five origins are on the ground. The three trucks and the two carts share
tyres and brake assemblies sized to each chassis. Nothing turns at runtime.
"""
import math
import os
import sys

import bpy
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(__file__))
import prop_kit as K


def palette():
    surfaces = {
        'steel':   ('#c1c6ca', 0.72, 0.36),
        'brushed': ('#949a9f', 0.65, 0.45),
        'chrome':  ('#d4d9dc', 0.94, 0.20),
        'iron':    ('#454950', 0.58, 0.51),
        'trim':    ('#292c30', 0.03, 0.56),
        'black':   ('#101318', 0.00, 0.68),
        'tyre':    ('#252528', 0.00, 0.81),
        'glass':   ('#1c2c37', 0.34, 0.14),
        'white':   ('#e3e7e8', 0.05, 0.34),
        'red':     ('#c12724', 0.08, 0.33),
        'amber':   ('#ef7913', 0.17, 0.21),
        'stop':    ('#9f1116', 0.24, 0.21),
        'lamp':    ('#d4dfdf', 0.41, 0.20),
        'lime':    ('#c0d928', 0.06, 0.33),
        'yellow':  ('#ebb219', 0.07, 0.32),
    }
    return {k: K.material('service_' + k, *v) for k, v in surfaces.items()}


def wheels(m, s, axles, offset, r, width):
    """Section of a pressed wheel. Profile depths are relative to the outer
    half-width. The bulge outside the tread blends back into a dished rim."""
    small = r < 0.32
    count = 16 if small else 24 if r < 0.56 else 28
    angle = math.tau / count
    for x in axles:
        m.cyl(s['iron'], (x, r, -offset), (x, r, offset), 0.31*r, seg=8, caps=(False, False))
        for hand in (-1, 1):
            def point(radius, depth, a=0):
                return x + r*radius*math.cos(a), r + r*radius*math.sin(a), hand*(offset + width*depth/2)

            def section(key, profile, loop=False, caps=(True, True)):
                rings = [[point(rad, d, i*angle) for i in range(count)] for rad, d in profile]
                m.loft(s[key], rings, cap0=caps[0], cap1=caps[1], loop=loop)

            seat = 0.56 if r > 0.50 else 0.62
            section('tyre', [(seat-0.025, -0.91), (0.93, -0.95), (1, -0.74), (1, 0.74),
                             (0.959, 0.94), (0.805, 1.01), (seat-0.025, 0.92)], loop=True)
            section('brushed', [(seat, -0.85), (seat, 0.98), (seat-0.028, 1.01), (seat-0.07, 0.92),
                                (seat-0.09, 0.53)], caps=(True, False))
            # The dish and its centre are set inside the lip. Leave a slim shadow ring.
            m.cyl(s['iron'], point(0, 0.34), point(0, 0.53), r*(seat-0.08), seg=count, caps=(False, True))
            m.cyl(s['steel'], point(0, 0.49), point(0, 0.71), r*(seat-0.125), r*(seat-0.18),
                  seg=count, caps=(False, True))
            m.cyl(s['trim' if small else 'iron'], point(0, 0.67), point(0, 0.98), 0.188*r, 0.16*r,
                  seg=10, caps=(False, True))
            if small:
                continue
            studs = 8 if r > 0.50 else 6
            for i in range(studs):
                a = math.tau*i/studs
                # Ferrules sit proud of the dish, ventilation slots recessed between them.
                m.cyl(s['chrome'], point(0.236, 0.66, a), point(0.236, 0.85, a),
                      r*0.043, seg=5, caps=(False, True))
                b = a + math.pi/studs
                m.cyl(s['black'], point(seat-0.234, 0.68, b), point(seat-0.234, 0.723, b),
                      r*0.057, seg=6, caps=(False, True))


def cavities(ob):
    """Short-range visibility at the shading normals. Carry it in U on the raw
    GLB only. The packer combines it with roughness and metalness per corner."""
    me = ob.data
    me.calc_loop_triangles()
    tree = BVHTree.FromPolygons([v.co for v in me.vertices], [t.vertices for t in me.loop_triangles],
                                all_triangles=True)
    uv = me.uv_layers.new(name='cavities')
    normals = me.corner_normals
    samples = 32
    sky = []
    for i in range(samples):
        a = 2.39996323*i
        r = math.sqrt((i+0.5)/samples)
        sky.append((r*math.cos(a), r*math.sin(a), math.sqrt(1-r*r)))
    cache = {}
    for corner in me.loops:
        n = normals[corner.index].vector
        key = (corner.vertex_index, *n)
        if key not in cache:
            origin = me.vertices[corner.vertex_index].co + 0.002*n
            u = n.orthogonal().normalized()
            v = n.cross(u)
            obscured = 0.0
            for x, y, z in sky:
                direction = x*u + y*v + z*n
                hit, other, _, distance = tree.ray_cast(origin, direction, 0.54)
                if hit is not None and other.dot(direction) < 0:
                    obscured += 1.0/(1+13*distance*distance)
            cache[key] = 1.0 - 0.85*obscured/samples
        uv.data[corner.index].uv = (cache[key], 0.0)


def build(out):
    import service_escort
    import service_ground
    import service_rescue
    import service_tanker

    vehicles = [
        ('Escort', service_escort.build, (-1.68, 1.68), 1.09, 0.42, 0.24),
        ('Rescue', service_rescue.build, (-3.18, 1.70, 3.22), 1.42, 0.61, 0.43),
        ('Tanker', service_tanker.build, (-5.65, 2.45, 3.90), 1.23, 0.53, 0.32),
        ('Tug', service_ground.tug, (-1.22, 1.22), 0.90, 0.37, 0.22),
        ('Cart', service_ground.cart, (-0.88, 0.88), 0.69, 0.24, 0.16),
    ]
    objects = []
    s = palette()
    for name, body, axles, track, r, width in vehicles:
        m = K.M(name)
        body(m, s)
        wheels(m, s, axles, track, r, width)
        ob = m.build()
        cavities(ob)
        print('SERVICE', name, ob['tris'])
        objects.append(ob)
    return objects



def render_views(folder):
    """Two 60 mm views of each uncombined model, including the rear working
    side. Leave nine percent clear above and below, even for the tow bar."""
    from mathutils import Vector
    from tempfile import TemporaryDirectory

    with TemporaryDirectory() as root:
        views = []
        for ob in list(bpy.context.scene.objects):
            path = os.path.join(root, ob.name + '.glb')
            K.export_glb(path, [ob])
            pts = [v.co.copy() for v in ob.data.vertices]
            centre = (Vector([max(p[i] for p in pts) for i in range(3)]) +
                      Vector([min(p[i] for p in pts) for i in range(3)])) * 0.5
            for label, direction in [('front', (-0.71, 1, 0.398)), ('rear', (0.82, -1, 0.318))]:
                target = centre.copy()
                n = Vector(direction).normalized()
                right = Vector((0, 0, 1)).cross(n).normalized()
                up = n.cross(right).normalized()
                for _ in range(3):
                    dots = [((p-target).dot(right), (p-target).dot(up), (p-target).dot(n)) for p in pts]
                    d = max(max(abs(x)/0.90, abs(y)*1.90/0.82)*120/36 + z for x, y, z in dots)
                    for axis, v in enumerate([right, up]):
                        f = [p[axis]/(d-p[2]) for p in dots]
                        target += v*(max(f) + min(f))*d/2
                views.append((os.path.join(folder, ob.name + '_' + label + '.png'), path, target + n*d, target))
        for png, glb, cam, at in views:
            K.render_glb(glb, os.path.abspath(png), (cam.x, cam.z, -cam.y), (at.x, at.z, -at.y),
                         lens=60, samples=28, size=(1152, 606), ground=35)


if __name__ == '__main__':
    out, previews = K.parse_args()
    K.run(K.Spec('airfield_service.glb', build, []), out=out)
    if previews:
        render_views(previews)

"""
Parts laid on the Impreza's shell (after the boolean cuts): lamps, shut lines, door handles, side markers, the fuel
lid, grilles, fog lamps, number plates and the tailpipe. Decals are projected along a frame's direction onto the
shell (ray casts on its BVH), so they follow its curves; the left side is built and mirrored.
"""
import math

import bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

import raijin_data as D
import raijin_kit as K
import raijin_shell as SH


class Frame:
    """a projection plane: origin o, axes W (outward / along) and V, rays along d into the shell"""

    def __init__(self, o, d, W, V):
        self.o, self.d, self.W, self.V = Vector(o), Vector(d).normalized(), Vector(W).normalized(), Vector(V).normalized()
        # does a counter-clockwise (w, v) outline face the viewer?
        self.ccw_out = self.W.cross(self.V).dot(-self.d) > 0

    def ray(self, w, v):
        p = self.o + self.W * w + self.V * v
        return tuple(p - self.d * 0.6), tuple(self.d)

    @staticmethod
    def lamp(spec):
        (o, yaw, end) = spec
        s, c = math.sin(yaw), math.cos(yaw)
        if end == 'front':
            return Frame(o, (-s, 0, -c), (c, 0, -s), (0, 1, 0))
        return Frame(o, (-s, 0, c), (c, 0, s), (0, 1, 0))

    @staticmethod
    def side(x=2.0):
        """seen from the left: w = z (forward), v = y (rays start outside the car)"""
        return Frame((x, 0, 0), (-1, 0, 0), (0, 0, 1), (0, 1, 0))

    @staticmethod
    def top():
        """seen from above: w = x, v = z"""
        return Frame((0, 2.5, 0), (0, -1, 0), (1, 0, 0), (0, 0, 1))

    @staticmethod
    def rear():
        """seen from behind: w = x (left), v = y"""
        return Frame((0, 0, -3.0), (0, 0, 1), (1, 0, 0), (0, 1, 0))

    @staticmethod
    def front():
        return Frame((0, 0, 3.0), (0, 0, -1), (1, 0, 0), (0, 1, 0))


def _laid(surf, frame, w, v, lift):
    o, d = frame.ray(w, v)
    return surf.on(o, d, lift)


def patch(part, surf, frame, outline, mat, box=None, rings=5, lift=0.004, dome=0.0, centre=None):
    """a filled outline laid on the shell (concentric rings round `centre`); UVs over `box` (w0, w1, v0, v1)"""
    n = len(outline)
    cw = centre or (sum(p[0] for p in outline) / n, sum(p[1] for p in outline) / n)
    rows = []
    for k in range(rings + 1):
        t = k / rings
        row = []
        for w, v in outline:
            pw, pv = cw[0] + (w - cw[0]) * t, cw[1] + (v - cw[1]) * t
            row.append((pw, pv, lift + dome * (1 - t * t)))
        rows.append(row)
    pts = [[_laid(surf, frame, w, v, l) for w, v, l in row] for row in rows]

    def uv(w, v):
        if box is None:
            return (0.5, 0.5)
        return ((w - box[0]) / (box[1] - box[0]), (v - box[2]) / (box[3] - box[2]))

    faces = []
    for k in range(rings):
        for i in range(n):
            j = (i + 1) % n
            if k == 0:
                q = [(0, i), (1, i), (1, j)]
            else:
                q = [(k, i), (k + 1, i), (k + 1, j), (k, j)]
            ps = [pts[a][b] for a, b in q]
            if any(p is None for p in ps):
                continue
            uvs = [uv(rows[a][b][0], rows[a][b][1]) for a, b in q]
            if not frame.ccw_out:
                ps, uvs = ps[::-1], uvs[::-1]
            faces.append(part.face(ps, mat, uvs=uvs))
    # one welded surface (the details part is built unwelded): smooth normals over the lens, else every quad shades
    # flat and the cover's reflections break up into blocks
    # Weld in traversal order. A set of BMVerts orders by their current addresses.
    vertices = list(dict.fromkeys(v for f in faces for v in f.verts))
    bmesh.ops.remove_doubles(part.bm, verts=vertices, dist=1e-6)
    return pts


def mirror(part):
    """add the mirror image (x → −x) of everything in the part"""
    bm = part.bm
    faces = list(bm.faces)
    vmap = {}
    for f in faces:
        vs = []
        for v in f.verts:
            if v not in vmap:
                co = v.co.copy()
                co.x = -co.x
                vmap[v] = bm.verts.new(co)
            vs.append(vmap[v])
        uvs = [l[part.uv].uv.copy() for l in f.loops]
        try:
            nf = bm.faces.new(list(reversed(vs)))
        except ValueError:
            continue
        nf.material_index = f.material_index
        nf.smooth = f.smooth
        for l, uv in zip(nf.loops, reversed(uvs)):
            l[part.uv].uv = uv


# ---------------------------------------------------------------------------------------------------------------
def _cover(part, surf, frame, outline, mat, box, centre):
    """Keep the measured lens (also the live lamp's anchor). Fold a gasket over the edge
    and locate the bright rings on its actual triangles, including the corner's compound curve."""
    cover = patch(part, surf, frame, outline, mat, box, rings=6, lift=.004, dome=.012, centre=centre)
    lip = 'lens_lip' if mat == 'taillight' else 'reflector_rim'
    rim = [(Vector(p), (Vector(p) - Vector(q)).normalized()) for p, q in zip(cover[-1], cover[-2])]
    rows = [[p + dr * radial - frame.d * lift for p, radial in rim]
            for dr, lift in ((.003, -.007), (.003, -.0003), (0., .0014),
                             (-.003, .0027), (-.0052, -.0002))]
    part.grid(rows, 'trim', closed_u=True, flip=not frame.ccw_out,
              mats=lambda i, j: ('under', 'trim', lip, lip)[j])
    uv, xyz = [], []
    for tri in part.bm.calc_loop_triangles():
        if tri[0].face.material_index == part.slot(mat):
            for loop in tri:
                u, v = loop[part.uv].uv
                uv.append(Vector((box[0] + (box[1] - box[0]) * u, box[2] + (box[3] - box[2]) * v, 0)))
                xyz.append(Vector(K.G(loop.vert.co)))
    tree = BVHTree.FromPolygons(uv, [(i, i + 1, i + 2) for i in range(0, len(uv), 3)], all_triangles=True)

    def surface(w, v, lift):
        pt, _, index, _ = tree.find_nearest((w, v, 0))
        j = index * 3
        return barycentric_transform(pt, *uv[j:j + 3], *xyz[j:j + 3]) - frame.d * lift

    def ring(bowl, section, labels, shear=0, scale=1, count=32, cap=False):
        x, y, radius = bowl
        angles = [math.tau * k / count for k in range(count)]
        rows = [[surface(x + radius * r * (math.cos(a) / scale + shear * math.sin(a)),
                         y + radius * r * math.sin(a), lift) for a in angles] for r, lift in section]
        part.grid(rows, labels[0], closed_u=True, flip=not frame.ccw_out, mats=lambda i, j: labels[j])
        if cap:
            part.face(rows[-1] if frame.ccw_out else rows[-1][::-1], labels[-1])
    return ring, surface


def lamps(part, surf):
    """head lamps (lens, amber indicator cover), tail lamps (lens, clear strip): left side"""
    hf = Frame.lamp(D.HEAD_FRAME)
    k = D.HEAD_SCALE
    kv = D.HEAD_VSCALE
    out = D.scaled(D.closed_spline(D.HEAD_OUTLINE, 3), k, kv)
    b = D.HEAD_BOX
    box = (b[0] * k, b[1] * k, b[2] * k * kv, b[3] * k * kv)
    ring, _ = _cover(part, surf, hf, out, 'headlight', box, (0., -.02))
    for bowl in (D.HEAD_PROJECTOR, D.HEAD_HIGH):
        ring(bowl, [(1.043, .0003), (1.02, .0031), (.98, .004), (.939, .0031), (.917, .0004)],
             ['lamp_smoke', 'reflector_rim', 'chrome', 'lamp_smoke'], .2, .97)
    ring(D.HEAD_PROJECTOR, [(.735, .0008), (.69, .0047), (.645, .0044), (.63, .0006)],
         ['lamp_smoke', 'chrome', 'reflector_rim'], .2, .97)
    tf = Frame.lamp(D.TAIL_FRAME)
    k = D.TAIL_SCALE
    out = D.scaled(D.closed_spline(D.TAIL_OUTLINE, 3), k)
    box = tuple(b * k for b in D.TAIL_BOX)
    ring, surface = _cover(part, surf, tf, out, 'taillight', box, (.02, .02))
    ring(D.TAIL_ROUND2, [(1.06, .0003), (1.034, .003), (.992, .0048), (.965, .0044), (.927, .0007)],
         ['lens_lip', 'lens_ruby', 'lens_ruby', 'lens_lip'], .21, 1.03, 40)
    # A bevel on the land between the clear cover and red plastic. The measured wedge runs clockwise.
    clear = D.closed_spline(D.TAIL_CLEAR, 3)
    rows = [[], [], [], []]
    for i, (w, v) in enumerate(clear):
        tangent = (Vector(clear[(i + 1) % len(clear)]) - Vector(clear[i - 1])).normalized()
        for row, (dr, h) in zip(rows, ((.0025, .0003), (.001, .0027), (-.0007, .0025), (-.002, .0003))):
            row.append(surface(w - dr * tangent.y, v + dr * tangent.x, h))
    part.grid(rows, 'lens_lip', closed_u=True, flip=tf.ccw_out,
              mats=lambda i, j: ('lens_ruby', 'lens_lip', 'reflector_rim')[j])
    for bulb, amber in zip(D.TAIL_BULBS, D.TAIL_BULB_AMBER):
        if amber:
            # Amber glass is outside the red emission mask of the combination lamp.
            ring(bulb, [(.6, .0008), (.54, .003), (.39, .0055), (.21, .006)],
                 ['reflector_rim', 'indicator', 'indicator'], count=16, cap=True)


def lips(part, rows):
    """the body-colour lip spoiler round the front bumper (left side); the rear bumper rolls under without one"""
    ib, il = sum(SH.SEGS[:SH.IDX['sill_b']]), sum(SH.SEGS[:SH.IDX['low']])
    up = Vector((0, 1, 0))
    for sub, extra in ((rows[-15:], -0.002),):
        profs = []
        pts = [Vector(r[ib]) for r in sub]
        for j, r in enumerate(sub):
            t = pts[min(j + 1, len(pts) - 1)] - pts[max(j - 1, 0)]
            n = Vector((t.z, 0, -t.x)).normalized()
            p = pts[j]
            if n.dot(Vector((p.x, 0, p.z))) < 0:
                n = -n
            delta = max(0.0, (Vector(r[il]) - p).dot(n))
            out = max(0.006, delta + extra)
            profs.append([tuple(p + up * 0.035), tuple(p + n * out + up * 0.012), tuple(p + n * (out + 0.004) - up * 0.004),
                          tuple(p - n * 0.03 - up * 0.008)])
        bm = bmesh.new()
        vs = [[bm.verts.new(K.B(*q)) for q in prof] for prof in profs]
        for j in range(len(vs) - 1):
            for k in range(4):
                bm.faces.new([vs[j][k], vs[j][(k + 1) % 4], vs[j + 1][(k + 1) % 4], vs[j + 1][k]])
        bm.faces.new(vs[0])
        bm.faces.new(vs[-1][::-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        part.merge(bm, 'paint', smooth=True)


def _shut_map(paint):
    """One millimetre per texel. A corner for the panel edges, the centre door joint
    and the branch where the bumper meets the lower corner of the boot lid."""
    import numpy as np
    from car_common import new_image
    axis = np.arange(256) + .5
    x, y = np.meshgrid(axis, axis)
    u, v = x - 128, y - 184
    corner = abs(np.hypot(np.minimum(u - 16, 0), np.minimum(v - 16, 0)) - 16)
    t = np.minimum(np.hypot(x - 64, np.minimum(y - 56, 0)), abs(y - 56))
    u, v = x - 184, y - 56
    lid = abs(np.hypot(np.maximum(u + 25, 0), np.minimum(v - 25, 0)) - 25)
    bumper = np.where(u >= -3, abs(v - np.maximum(-5, 14 - .17 * u)), 100)
    joint = np.where(x < 112, t, np.minimum(lid, bumper))
    d = np.where(y < 128, joint, corner)
    depth = .67 * np.exp(-(d / 1.295) ** 4) + .17 * np.exp(-(d / 2.47) ** 2)
    extent = np.maximum(abs(y - 56), np.where(x < 112, abs(x - 64), abs(u) * .75))
    fade = np.where(y < 128, (63 - extent) / 10, np.minimum(246 - x, 250 - y) / 8)
    fade = np.clip(fade, 0, 1)
    nt = paint.node_tree
    image = nt.nodes.new('ShaderNodeTexImage')
    image.image = new_image('panel_seams', np.repeat((1 - depth * fade)[..., None], 3, -1))
    base = nt.nodes['Principled BSDF'].inputs['Base Color']
    multiply = nt.nodes.new('ShaderNodeMix')
    multiply.name = 'Panel shadow'
    multiply.data_type = 'RGBA'
    multiply.blend_type = 'MULTIPLY'
    multiply.inputs[0].default_value = 1
    multiply.inputs[6].default_value = base.default_value
    nt.links.new(image.outputs['Color'], multiply.inputs[7])
    nt.links.new(multiply.outputs[2], base)


def _panel_uv(u, v, origin=(.128, .184)):
    return ((origin[0] + u) / .256, (origin[1] + v) / .256)


def _panel_chart(X, Y, Z, nose):
    a = abs(X)

    def line(d, end=.05):
        return d, max(.032, .062 - end)

    if X < -.79 and abs(Z + 1.505) < .128 and abs(Y - .871) < .099:
        # Fold the four corners of the fuel door onto the same round, at 5 mm width.
        return lambda x, y, z: (.66 * (.080 - math.copysign(1, Z + 1.505) * (z + 1.505)),
                                .66 * (.059 - math.copysign(1, Y - .871) * (y - .871)))
    if a > .735 and -1.215 < Z < .895 and .204 < Y < 1.02:
        def doors(x, y, z):
            sill = y - .268
            if Z > .26:
                d = .812 + .007 * sill + .030 * max(0, y - .70) + .36 * max(0, y - .885) - z
                end = min(.938 - y, x - .742)
            elif Z < -.58:
                d = math.hypot(z - SH.REAR_AXLE, y - .335) - .415
                if y > .683:
                    d = (z + min(1.132, 1.037 + 1.19 * (y - .683), 1.075 + .506 * (y - .715),
                                  1.118 + .072 * (y - .8))) * .91
                end = min(.997 - y, x - .752)
            else:
                d = z + .272 + .0185 * sill + .045 * max(0, y - .70)
                if Y < .33:
                    if abs(Z + .272) > .063:
                        return line(sill)
                    return d, sill, (.064, .056)
                end = .986 - y
            if Y < .46:
                return min(.042, d), min(.042, sill)
            return line(d, end)
        return doors
    if Z > 1.497 and a > .668 and .37 < Y < .684:
        return lambda x, y, z: line(y - .5 - .18 * (z - 1.55) - .245 * max(z - 1.66, 0)
                                    - .16 * max(z - 1.76, 0), min(z - 1.522, 1.91 - z))
    if Z > .89 and Y > .60:
        return nose
    if Z < -1.43 and Y > .54:
        def trunk(x, y, z):
            if Z > -1.932 and Y > .895:
                return line(.676 - x, -1.465 - z)
            d = x - .398 - .021 * (y - .70) - .070 * max(0, y - .83)
            if Y > .838 and Z < -1.89:
                if a > .540:
                    return .676 - x, min(.054, y - .958 + max(0, z + 1.945))
                return d, min(.054, .958 - y)
            if Z < -2.02 and a < .475:
                if Y > .785:
                    return line(d)
                if a < .307:
                    return line(y - .676)
                return d, y - .676, (.184, .056)
            if Z < -2.035 or a > .741:
                y0 = .671 + max(0, .019 - .17 * d)
                y0 -= .187 * max(0, z + 2.04) + .105 * max(0, z + 1.74)
                return line(y - y0, -1.54 - z)  # down to the wheel opening, including its rolled lip
            return None
        return trunk
    return None


def shut_lines(body, paint, rows):
    """Measure signed distances on the cut shell before fitting it. Along a straight run
    keep one UV axis fixed so the view down the gap does not blur it at oblique angles."""
    _shut_map(paint)
    ib = sum(SH.SEGS[:SH.IDX['belt']])
    edge = [(row[ib][0], row[ib][2] - .65 * row[ib][1]) for row in rows[-15:]]
    edge.insert(0, (.666, .955 - .65 * .92))

    def bonnet(x, y, z):
        # Project the leading edge in a tilted plane so the surface turns down with the nose.
        v = z - .65 * y
        best = 10
        for (a, b), (c, d) in zip(edge, edge[1:]):
            dx, dy = c - a, d - b
            t = max(0, min(1, ((x - a) * dx + (v - b) * dy) / (dx * dx + dy * dy)))
            dist = math.hypot(x - a - t * dx, v - b - t * dy)
            if dist < abs(best):
                best = math.copysign(dist, (v - b) * dx - (x - a) * dy)
        return best, max(.032, .062 + .952 - z)

    for obj in body.children_recursive:
        if obj.type != 'MESH' or paint.name not in obj.data.materials:
            continue
        mesh = obj.data
        layer = mesh.uv_layers.active or mesh.uv_layers.new(name='UVMap', do_init=False)
        slot = mesh.materials.find(paint.name)
        for f in mesh.polygons:
            if f.material_index != slot:
                continue
            rolled = obj.name == 'details' and layer.data[f.loop_start].uv.y < 0
            for i in f.loop_indices:
                layer.data[i].uv = (0, 0)
            if obj.name != 'body_shell' and not rolled:
                continue
            chart = _panel_chart(*K.G(f.center), bonnet)
            if not chart:
                continue
            coords = []
            for j in f.vertices:
                x, y, z = K.G(mesh.vertices[j].co)
                coords.append(chart(abs(x), y, z))
            if coords[0] is None:
                continue
            us, vs = zip(*(q[:2] for q in coords))
            lo, hi = min(us), max(us)
            if len(coords[0]) == 3:
                origin = coords[0][2]
                if lo > .031 or hi < -.031:
                    if min(vs) > .036 or max(vs) < -.018:
                        continue
                left, right = (-.054, .040) if origin[0] < .1 else (-.065, .065)
                for i, (u, v, _) in zip(f.loop_indices, coords):
                    layer.data[i].uv = _panel_uv(max(left, min(right, u)), max(-.05, min(.05, v)), origin)
            else:
                if hi < -.015 or max(vs) < -.015 or min(lo, min(vs)) > .030 or min(vs) > .071:
                    continue
                # Away from the bend, only the distance across the line varies.
                for i, (u, v) in zip(f.loop_indices, coords):
                    if lo > .025:
                        u = .036
                    if min(vs) > .025 and max(vs) <= .058:
                        v = .036
                    layer.data[i].uv = _panel_uv(max(-.122, min(.108, u)), max(-.054, min(.070, v)))
        mesh.update()


def trunk_lip(part, surf):
    """Rolled shoulder between the deck lid and the rear lamps."""
    rear = Frame.rear()
    path = [(0.676, 1.000), (.675, .968), (.672, .962), (.663, .960), (.60, .958), (.45, .958),
            (.429, .955), (.416, .948), (.410, .940), (.402, .86), (.400, .75), (.398, .700),
            (.395, .690), (.385, .681), (.37, .676), (.22, .676), (0., .676)]
    roll = ((-.0016, .0011), (.0016, .0013), (.003, .0021), (.006, .0023), (.011, -.0003))
    line = [path[0]]
    for a, b in zip(path, path[1:]):
        n = math.ceil(math.dist(a, b) / .025)
        line.extend(Vector(a).lerp(Vector(b), j / n) for j in range(1, n + 1))
    rows = []
    for i, (w, v) in enumerate(line):
        delta = (Vector(line[min(i + 1, len(line) - 1)]) - Vector(line[max(0, i - 1)])).normalized()
        rows.append([_laid(surf, rear, w + d * delta.y, v - d * delta.x, h)
                     for d, h in roll])
    # Mark the lip for projection with the same UVs as the shell.
    uv = [(0, -1)] * len(roll)
    part.grid(rows, 'paint', flip=True, uvs=[uv] * len(rows))


def _handle(part, surf, lines, zc, yc, mat, half_length, half_height, radius, lift, dome=0.):
    """The backplate and pull straddle the shoulder. Follow its actual stations,
    especially where the rear door meets the flare. A fan from the centre cuts
    straight through the paint along the two long sides of the backplate."""
    end = half_length - radius
    arc = [(end + radius * math.sin(a), half_height - radius * (1 - math.cos(a)))
           for a in (0., math.pi / 6, math.pi / 3, math.pi / 2)]
    straight = [(z - zc, half_height) for kind, z in SH.stations()
                if kind == 'mid' and abs(z - zc) < end - .003]
    rows = []
    for dz, span in [(-z, h) for z, h in reversed(arc)] + straight + arc:
        z = zc + dz
        row = []
        # Keep the middle row off the ends of even the shortest section after quantization.
        shoulder = lines.mid('shoulder', z)[1]
        mid = yc if dome else max(yc - span + .002, min(yc + span - .002, shoulder))
        crown = dome * (1 - (dz / half_length) ** 2)
        for y, rise in ((yc - span, 0.), (mid, crown), (yc + span, 0.)):
            x = surf.hit((2., y, z), (-1, 0, 0))[0].x
            row.append((x + lift + rise, y, z))
        rows.append(row)
    part.grid(rows, mat)
    # Return the open edges into the door. Keep a sharp break at the rim.
    # At 2 mm the right rear edge stays inside after fitting. A deeper return
    # pulls the backplate into the door when the traffic model is simplified.
    rim = [r[0] for r in reversed(rows)] + [rows[0][1]] + [r[-1] for r in rows] + [rows[-1][1]]
    part.grid([[(x - lift - .002, y, z) for x, y, z in rim], rim], mat, closed_u=True)


def side_details(part, surf):
    """door handles, side marker (left side)"""
    side = Frame.side()
    lines = SH.Lines()
    for zc, yc in ((-0.035, 0.858), (-0.965, 0.885)):
        _handle(part, surf, lines, zc, yc, 'under', .105, .025, .022, .0025)
        _handle(part, surf, lines, zc, yc - .001, 'paint', .085, .014, .012, .009, .003)
    # side marker on the wing behind the front wheel
    oval = [(0.90 + 0.036 * math.cos(math.radians(a)), 0.655 + 0.016 * math.sin(math.radians(a))) for a in range(0, 360, 30)]
    patch(part, surf, side, oval, 'indicator', rings=2, lift=0.004, dome=0.003)


def grilles(part, srf):
    """Full-width parts are built after mirroring the corners. A second mesh in the same
    plane would make the honeycomb flicker and double the stars on the badge."""
    import raijin_cuts as CU

    def front_z(x, y, inset):
        h = srf.hit((x, y, 3.0), (0, 0, -1))
        return max(1.996, (h[0].z if h else 2.02) - inset)

    # the mesh 25 mm inside the opening's mouth, following the nose's curve in plan
    gc = (0.0, 0.614)
    ctr = (gc[0], gc[1], front_z(*gc, 0.025))
    ring = [(x, y, front_z(x, y, 0.025)) for x, y in CU.GRILLE]
    for i in range(len(ring)):
        a, b = ring[i], ring[(i + 1) % len(ring)]
        part.face([ctr, a, b], 'grille', uvs=[(ctr[0] * 9, ctr[1] * 9), (a[0] * 9, a[1] * 9), (b[0] * 9, b[1] * 9)])
    emblem(part, ctr[2] + 0.004)
    z = 2.085
    part.face([(x, y, z) for x, y in CU.INTAKE], 'grille', uvs=[(x * 4, y * 4) for x, y in CU.INTAKE])
    part.box('trim', -0.42, 0.42, 0.352, 0.372, 2.086, 2.125, bevel=0.004, segments=1)


def fog_covers(part, srf):
    import raijin_cuts as CU
    # Fog lamps at the intake's outer ends (left, mirrored with the rest).
    _disc(part, Vector((0.336, 0.408, 2.098)), (0, 0, 1), 0.038, 0.030, 'chrome', 'lamp_clear')
    # the corner pocket: a body-colour cover 5 mm inside the bumper's surface (following its curve, so the pocket's
    # black wall reads as a panel gap), a vertical black duct near its inner end
    m = CU.fog_frame(1)
    ax = (m.to_3x3() @ Vector((0, 0, 1))).normalized()

    def depth(x, y):
        """frame z of the bumper's (uncut) surface at frame (x, y), less the cover's inset"""
        p = m @ Vector((x, y, 0.6))
        h = srf.hit(tuple(p), tuple(-ax))
        return max(0.034, (h[0] - m @ Vector((x, y, 0.0))).dot(ax) - 0.005) if h else 0.034

    cov = [(x * 0.975, y * 0.96) for x, y in CU.FOG]
    c0 = (sum(p[0] for p in cov) / len(cov), sum(p[1] for p in cov) / len(cov))
    rings = []
    for t in (1.0, 0.8, 0.6, 0.4, 0.2, 0.05):
        rg = [(c0[0] + (x - c0[0]) * t, c0[1] + (y - c0[1]) * t) for x, y in cov]
        rings.append([tuple(m @ Vector((x, y, depth(x, y)))) for x, y in rg])
    part.grid(rings, 'paint', closed_u=True)        # one welded grid: smooth shading over the cover
    part.face(rings[-1], 'paint')
    duct = CU.round_poly([(-0.046, -0.058), (-0.022, -0.058), (-0.022, 0.044), (-0.046, 0.044)], 0.008)
    front = [tuple(m @ Vector((x, y, depth(x, y) + 0.0015))) for x, y in duct]
    back = [tuple(m @ Vector((x, y, depth(x, y) - 0.03))) for x, y in duct]
    part.face(front, 'under')
    n = len(duct)
    for i in range(n):
        j = (i + 1) % n
        part.face([front[j], front[i], back[i], back[j]], 'under')


def emblem(part, z):
    """the Subaru oval on the grille (its back at z): a chrome ring round a dark field with the six stars"""
    cx, cy, a, b = 0.0, 0.616, 0.062, 0.036
    seg = 32
    ring = lambda k, s: [(cx + a * k * math.cos(2 * math.pi * i / seg), cy + b * k * math.sin(2 * math.pi * i / seg), z + s)
                         for i in range(seg)]
    outer, inner, back = ring(1.0, 0.012), ring(0.84, 0.014), ring(1.0, 0.0)
    for i in range(seg):
        j = (i + 1) % seg
        part.face([outer[i], outer[j], inner[j], inner[i]], 'chrome')
        part.face([back[i], back[j], outer[j], outer[i]], 'chrome')
    part.face(inner, 'trim')

    def star(sx, sy, r, zz):
        pts = []
        for k in range(8):
            rr = r if k % 2 == 0 else r * 0.38
            t = math.pi / 2 + math.pi * k / 4
            pts.append((cx + sx + rr * math.cos(t), cy + sy + rr * math.sin(t), zz))
        part.face(pts, 'chrome')
    zs = z + 0.0145
    star(-0.026, 0.004, 0.0105, zs)
    for sx, sy in ((0.004, 0.012), (0.016, -0.004), (0.030, 0.008), (0.036, -0.012), (0.022, -0.016)):
        star(sx, sy, 0.0065, zs)


def _disc(part, centre, axis, r, depth, rim_mat, lens_mat, seg=20):
    """a round lamp: a reflector cup (rim_mat) with a domed lens (lens_mat) facing along axis"""
    axis = Vector(axis).normalized()
    t = axis.orthogonal().normalized()
    b = axis.cross(t)
    ring = lambda rad, off: [tuple(Vector(centre) + axis * off + (t * math.cos(2 * math.pi * k / seg) + b * math.sin(2 * math.pi * k / seg)) * rad) for k in range(seg)]
    rows = [ring(r * f, lift) for f, lift in ((.8, -depth), (1., 0.), (.96, .003), (.86, .004),
                                             (.78, .006), (.57, .010), (.29, .012))]
    part.grid(rows, rim_mat, closed_u=True, mats=lambda i, j: (rim_mat, rim_mat, 'reflector_rim',
              'lamp_smoke', lens_mat, lens_mat)[j])
    part.face(rows[-1], lens_mat)


def plates(part, surf, clean):
    """front plate on a mount in front of the central intake, rear plate on the bumper (a few mm proud)"""
    pw, ph = D.PLATE
    zs = [clean.hit((x, y, 4.0), (0, 0, -1)) for x in (-pw / 2, 0, pw / 2) for y in (0.37 - ph / 2, 0.37, 0.37 + ph / 2)]
    zf = max(h[0].z for h in zs if h) + 0.004
    q = [(pw / 2, 0.37 - ph / 2, zf), (-pw / 2, 0.37 - ph / 2, zf), (-pw / 2, 0.37 + ph / 2, zf), (pw / 2, 0.37 + ph / 2, zf)]
    # seen from the front, +x is on the right: counter-clockwise from the bottom left (−x)…
    part.face([q[1], q[0], q[3], q[2]], 'plate', uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
    part.box('trim', -pw / 2 - 0.006, pw / 2 + 0.006, 0.37 - ph / 2 - 0.006, 0.37 + ph / 2 + 0.006, zf - 0.016, zf - 0.002)
    part.box('trim', -0.12, 0.12, 0.33, 0.41, 2.084, zf - 0.015)
    yr = 0.475
    zs = [surf.hit((x, y, -4.0), (0, 0, 1)) for x in (-pw / 2, 0, pw / 2) for y in (yr - ph / 2, yr, yr + ph / 2)]
    zr = min(h[0].z for h in zs if h) - 0.006
    q = [(pw / 2, yr - ph / 2, zr), (-pw / 2, yr - ph / 2, zr), (-pw / 2, yr + ph / 2, zr), (pw / 2, yr + ph / 2, zr)]
    # seen from behind, +x is on the left
    part.face([q[0], q[1], q[2], q[3]], 'plate', uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
    part.box('trim', -pw / 2 - 0.006, pw / 2 + 0.006, yr - ph / 2 - 0.006, yr + ph / 2 + 0.006,
             zr + 0.002, zr + 0.03, bevel=.004)
    # The plate lamps sit in shade under a shallow rolled overhang.
    part.box('paint', -.191, .191, .568, .594, zr + .008, zr + .045, bevel=.009, segments=3)
    for x in (-.105, .105):
        part.box('lamp_smoke', x - .033, x + .033, .565, .570, zr + .005, zr + .016, bevel=.002)
        part.cylinder('reflector_rim', (x, yr + .061, zr - .0005), .0065, .003, axis='z', segments=12)
        part.cylinder('chrome', (x, yr + .061, zr - .002), .004, .0015, axis='z', segments=6, smooth=False)


EXHAUST = (0.455, 0.272, -2.20)          # the tip's middle (it is 0.20 long)


def exhaust(part):
    """the single big round tip under the left of the rear bumper"""
    c = EXHAUST
    part.cylinder('chrome', c, 0.052, 0.20, axis='z', segments=24, cap=False)
    # the inside of the tip, seen from behind, and a dark plug further in
    part.cylinder('under', (c[0], c[1], c[2] + 0.005), 0.046, 0.19, axis='z', segments=24, cap=False, flip=True)
    part.cylinder('under', (c[0], c[1], c[2] + 0.07), 0.047, 0.004, axis='z', segments=16, cap=True)
    # a roll at the tip's mouth
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=False, segments=24, radius1=0.052, radius2=0.044, depth=0.004)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(K.B(c[0], c[1], c[2] - 0.102)) @ Matrix.Rotation(math.pi / 2, 4, 'X'),
                        verts=bm.verts)
    part.merge(bm, 'chrome', smooth=True)


# ---------------------------------------------------------------------------------------------------------------
def _deck(surf, x, z):
    h = surf.hit((x, 3.0, z), (0, -1, 0))
    return h[0].y if h else 1.0


def _lid_edge(surf, x):
    """z of the trunk lid's rear edge at column x: the last point before the deck drops away"""
    z, y = -1.90, _deck(surf, x, -1.90)
    while z > -2.30:
        y2 = _deck(surf, x, z - 0.002)
        if y2 < y - 0.004:
            return z
        z, y = z - 0.002, y2
    return z


def _wing_span(part, x0, x1, upper, lower, front, rear):
    """Loft the blade right into the upright. Its top is also the upright's
    crown, and its underside traces the cutout in the inboard face."""
    bm = bmesh.new()

    def row(x, section):
        return [bm.verts.new(K.B(x, y, z)) for z, y in section]

    def bridge(a, b):
        for i in range(len(a)):
            bm.faces.new([a[i - 1], b[i - 1], b[i], a[i]])

    foil = upper + lower[:0:-1]
    edge = row(0., foil)
    for x in (.25, .48, x0):
        end = row(x, foil)
        bridge(edge, end)
        edge = end

    lead, tail = row(x0, front), row(x0, rear)
    inner = lead + edge[1:len(upper)] + tail
    outer = row(x1, front + [(z, y - .001) for z, y in upper[1:]] + rear)
    bridge(inner, outer)
    # Include the first top segment and the blunt trailing edge in the cutout.
    underside = [edge[1], edge[0]] + list(reversed(edge[len(upper) - 1:]))
    inside = bm.faces.new(lead + underside + tail)
    outside = bm.faces.new(outer[::-1])
    bm.normal_update()
    for side, radius in ((outside, .0026), (inside, .001)):
        bmesh.ops.bevel(bm, geom=list(side.edges), offset=radius, segments=2,
                        profile=.5, affect='EDGES', clamp_overlap=True)
    # Keep the edge bevel from bending the reflection across the whole
    # upright. A wider inset folds at the two tips of the cutout.
    bm.normal_update()
    sides = [f for f in bm.faces if abs(f.normal.x) > .999]
    rim = bmesh.ops.inset_individual(bm, faces=sides, thickness=.0007, use_even_offset=True)
    # Tessellate the sides and their narrow rims in the original plane before fitting the body.
    bmesh.ops.triangulate(bm, faces=sides + rim['faces'])
    # The bevel can emit faces in a different order on each build. Keep
    # the same triangle order for meshopt and the traffic simplifier.
    order = sorted(bm.faces, key=lambda f: sorted(tuple(v.co) for v in f.verts))
    for index, face in enumerate(order):
        face.index = index
    bm.faces.sort()
    part.merge(bm, 'paint', smooth=True)


def wing(part, surf):
    """the STI's big rear wing: two broad swept uprights standing on the trunk lid's edges, the blade at about roof
    height between them, flush with the uprights' tops (one inverted U with rounded corners, as on the photos); a raised
    base along the lid's rear edge with the high-mount stop lamp in its rear face (left half + mirror)"""
    x0, x1 = 0.572, 0.628
    xm = (x0 + x1) / 2
    db = lambda z: _deck(surf, xm, z)
    # blade: a cambered airfoil, leading edge (front, low) → trailing edge (rear, high)
    le, te = (-1.735, 1.268), (-2.035, 1.318)
    upper, lower = [], []
    for k in range(13):
        t = (1 - math.cos(math.pi * k / 12)) / 2
        z = le[0] + (te[0] - le[0]) * t
        y = le[1] + (te[1] - le[1]) * t + 0.016 * math.sin(math.pi * t)      # camber
        th = 0.060 * (1.4845 * math.sqrt(t) - 0.63 * t - 1.758 * t * t + 1.4215 * t ** 3 - 0.5075 * t ** 4) / 0.6 + 0.007 * t
        upper.append((z, y + th * 0.6))
        lower.append((z, y - th * 0.4))
    # upright: long foot on the lid, the front edge sweeping up and back to the blade's nose, the top along the blade's
    # upper surface (flush), the rear edge from the trailing edge down and forward to the lid
    front = [(-1.955, db(-1.95) - 0.012), (-1.500, db(-1.50) - 0.012), (-1.515, db(-1.50) + 0.012),
             (-1.560, db(-1.56) + 0.040), (-1.620, db(-1.62) + 0.085), (-1.680, 1.212), (-1.715, 1.250)]
    rear = [(-2.042, 1.300), (-2.036, 1.240), (-1.975, db(-1.95) + 0.045)]
    _wing_span(part, x0, x1, upper, lower, front, rear)
    # raised base along the lid's rear edge (found on the shell: where the deck drops away), between the uprights
    secs = []
    for x in (0.0, 0.15, 0.30, 0.42, 0.50, 0.58):
        ze = _lid_edge(surf, x) + 0.004
        zf = ze + 0.17
        d0, d1 = _deck(surf, x, zf), _deck(surf, x, ze)
        r = [(ze - .010, d1 - .012), (ze - .010, d1 + .021), (ze - .009, d1 + .025),
             (ze - .005, d1 + .027), (ze + .012, d1 + .030), (zf - .02, d0 + .004), (zf, d0 - .006)]
        secs.append((x, r))
    # The lower edge overhangs the curved lid. Return it underneath.
    base = [[(x, y, z) for z, y in section] for x, section in secs]
    part.grid(base, 'paint', closed_u=True)
    part.face(base[-1], 'paint', smooth=False)
    # The lamp follows the base's back face. Only the clear facets carry the live STOP swatch.
    rows = []
    for i in range(10):
        for x in ((.016 * i, .016 * i + .0146) if i else (0., .0146)):
            z, y = Vector(secs[0][1][0]).lerp(Vector(secs[1][1][0]), x / .15)
            rows.append([(x, y + .012 + h, z - lift) for h, lift in
                         ((-.002, -.001), (0., .002), (.002, .003), (.009, .004),
                          (.016, .003), (.018, .002), (.020, -.001))])
    rows.append([(0.16, y, z) for _, y, z in rows[-1]])
    part.grid(rows, 'lens_lip', mats=lambda i, j: 'lamp_clear' if j % 2 == 0 and i in (2, 3)
              else 'lamp_smoke' if i in (0, 5) else 'lens_lip')


def door_mirror(part, surf):
    """the door mirror: a body-coloured housing (squarish, flat back with the glass) on a short black arm from the black
    triangular sail in the front corner of the door glass (left side)"""
    side = Frame.side()
    # the sail: a black triangle laid on the glass's front corner
    patch(part, surf, side, [(0.858, 0.936), (0.600, 0.944), (0.640, 0.968), (0.760, 1.008)], 'trim', rings=2,
          lift=0.006)
    import car_common as CC
    bm = CC.unit_sphere(20, 12)
    c = Vector((0.940, 0.990, 0.560))
    hx, hy, hz = 0.122, 0.066, 0.100

    def sweep(x):
        return 0.009 * (x / hx + 1)               # the outer end sweeps back a little less

    for v in bm.verts:
        x, y, z = v.co.x, v.co.z, -v.co.y      # Blender sphere → game axes
        # a superellipsoid: boxy like the real housing (a rounded box, flat glass face)
        sx = math.copysign(abs(x) ** 0.5, x)
        sy = math.copysign(abs(y) ** 0.55, y)
        sz = math.copysign(abs(z) ** 0.7, z)
        gx, gy, gz = sx * hx, sy * hy, sz * hz
        gz = max(gz, -0.052)                      # flat back for the glass
        gz += sweep(gx) if gz < 0 else 0
        gy -= 0.012 * (gx / hx)                   # the outer end drops slightly
        v.co = K.B(c.x + gx, c.y + gy, c.z + gz)
    part.merge(bm, 'paint', smooth=True)
    # Follow the same plane out to the tip (17 mm adrift with a square-on mirror).
    gl = [(c.x + 0.106 * math.copysign(abs(math.cos(math.radians(a))) ** 0.5, math.cos(math.radians(a))),
           c.y + 0.056 * math.copysign(abs(math.sin(math.radians(a))) ** 0.55, math.sin(math.radians(a))))
          for a in range(0, 360, 20)]
    pts = [(x, y - 0.012 * ((x - c.x) / hx), c.z - 0.053 + sweep(x - c.x)) for x, y in gl]
    part.face(pts[::-1], 'chrome')
    part.grid([pts, [(x, y, z + 0.002) for x, y, z in pts]], 'chrome', closed_u=True)
    # the arm from the sail
    part.beam('trim', (0.759, 0.968, 0.730), (0.860, 0.982, 0.610), 0.046, 0.040)


def hood_scoop(part, surf):
    """the STI's bonnet scoop: lofted along z on the hood, open at the front (dark slot)"""
    z_rear, z_front = 1.02, 1.52
    nz = 10
    rows = []
    for k in range(nz + 1):
        t = k / nz
        z = z_rear + (z_front - z_rear) * t
        hw = 0.255 + 0.060 * t
        h = 0.074 * min(1.0, (t / 0.65)) ** 0.9 + 0.004
        base_c = _deck(surf, 0.0, z)
        top = max(base_c + h, base_c + 0.004)
        sec = []
        foot = _deck(surf, hw, z) + 0.004
        # At the shallow end the corner used to double back through the side.
        r = min(0.03, h * 0.6 + 0.004, top - foot - 0.002)
        sec.append((hw + 0.01, _deck(surf, hw + 0.01, z) - 0.01))
        sec.append((hw, foot))
        for a in range(0, 91, 30):
            ang = math.radians(a)
            sec.append((hw - r + r * math.cos(ang), top - r + r * math.sin(ang)))
        sec.append((0.0, top + 0.004))
        full = sec + [(-x, y) for x, y in reversed(sec[:-1])]
        rows.append([(x, y, z) for x, y in full])
    # The section goes from +x over the crown to -x, the rows towards +z.
    # Paint is single-sided in the game. Close the 8 mm rise at the rear.
    part.grid(rows, 'paint')
    part.face(rows[0][::-1], 'paint', smooth=False)
    # front: a frame round the slot, the slot recessed and dark
    front = rows[-1]
    inner = []
    cy = sum(p[1] for p in front) / len(front)
    for x, y, z in front:
        inner.append((x * 0.93, cy + (y - cy) * 0.72 + 0.003, z))
    # Run the jambs down into the bonnet, as the outer skirt does.
    for i in (0, -1):
        x, _, z = inner[i]
        inner[i] = (x, _deck(surf, x, z) - 0.006, z)
    back = [(x, y, z - 0.07) for x, y, z in inner]
    # The paint and the dark lining use different quantization grids. Tuck
    # the lining behind the lip so the sky cannot show through their join.
    lining = [(x + .2 * (u - x), y + .2 * (v - y), z - .0005)
              for (x, y, z), (u, v, _) in zip(inner, front)]
    n = len(front)
    for i in range(n - 1):
        part.face([front[i], front[i + 1], inner[i + 1], inner[i]], 'paint')
        part.face([lining[i], lining[i + 1], back[i + 1], back[i]], 'under')
    part.face(back, 'under')


def wipers(part, surf):
    """two black wiper arms with blades resting on the screen's lower edge (right-hand drive)"""
    for x0, x1, zoff in ((-0.62, -0.03, 0.05), (-0.02, 0.50, 0.035)):
        pts = []
        for k in range(7):
            x = x0 + (x1 - x0) * k / 6
            h = surf.hit((x, 3.0, 0.80 - zoff * 0.3), (0, -1, 0))
            pts.append(Vector((x, h[0].y + 0.012, 0.80 - zoff * 0.3)) if h else None)
        pts = [p for p in pts if p]
        for a, b in zip(pts, pts[1:]):
            part.beam('trim', tuple(a), tuple(b), 0.012, 0.016, up=(0, 1, 0.4))
        # the arm: from the pivot on the cowl up to the blade's middle
        piv = Vector((x1 - 0.02, 0.0, 0.905))
        h = surf.hit((piv.x, 3.0, piv.z), (0, -1, 0))
        if h:
            piv.y = h[0].y + 0.02
            mid = pts[len(pts) // 2] + Vector((0, 0.012, 0))
            part.beam('trim', tuple(piv), tuple(mid), 0.014, 0.012, up=(0, 1, 0.3))
            # The screen drops by 28 mm across the pivot. Seat its bottom rim on that slope.
            foot, cap = [], []
            for i in range(10):
                a = 2 * math.pi * i / 10
                x, z = piv.x + .018 * math.sin(a), piv.z + .018 * math.cos(a)
                foot.append((x, _deck(surf, x, z) - .002, z))
                cap.append((x, piv.y + .010, z))
            part.grid([foot, cap], 'trim', closed_u=True)
            part.face(cap, 'trim', smooth=False)
            part.face(foot[::-1], 'trim', smooth=False)


def nozzles(part, surf):
    for x in (0.30,):
        h = surf.hit((x, 3.0, 1.02), (0, -1, 0))
        if h:
            p = h[0]
            part.box('trim', x - 0.012, x + 0.012, p.y - 0.004, p.y + 0.012, 1.005, 1.035, bevel=0.005)


def arch_lips(part, surf):
    """the wide wings' rolled lips round the wheel openings (left side)"""
    import raijin_cuts as CU
    lines = SH.Lines()
    for key, zc in (('front', SH.FRONT_AXLE), ('rear', SH.REAR_AXLE)):
        R = CU.ARCH_R[key]
        yc = CU.ARCH_Y
        rows = []
        a0 = math.degrees(math.asin((0.215 - yc) / R))
        n = 26
        for k in range(n + 3):
            # Fade into the sill over the last two intervals at each end.
            end_step = min(k, n + 2 - k)
            blend = min(1., end_step / 2)
            a = math.radians(a0 + (180 - 2 * a0) * (k - 1) / n)
            ca, sa = math.cos(a), math.sin(a)

            def station(dr):
                rr = R + dr
                z, y = zc + rr * ca, yc + rr * sa
                # Follow the turn under the sill at both ends. Below sill_b
                # the ray can pick up the floor, 90 mm inboard.
                if end_step < 3:
                    sill = lines.mid('sill_b', zc + math.copysign(rr, ca))[1]
                    y = sill + .003 + end_step * .024
                    z = zc + math.copysign(math.sqrt(rr ** 2 - (y - yc) ** 2), ca)
                return y, z

            ring = []
            # 4.5 mm proud at most (it was 10: the car measured 1,760 mm over the lips, the catalogue says 1,740 and
            # the sheet alone is 1,741)
            # the return into the arch stands 2 mm inside the opening's radius, at the sheet's place just outside the
            # opening: a ray at the opening's own radius met the sheet's edge at one station and the well's inner
            # wall at the next (the saw-toothed edge the lips had)
            x_in = None
            for dr, dx in ((0.050, -0.002), (0.022, 0.003), (0.008, 0.0045)):
                y, z = station(dr)
                h = surf.hit((2.0, y, z), (-1, 0, 0))
                if h is None:
                    ring = None
                    break
                # Tuck the end section into the sill so no cut edge hangs above it.
                ring.append((h[0].x - .002 + blend * (dx + .002), y, z))
                x_in = h[0].x
            if ring:
                # Fold the inner edge back through the liner even between stations.
                lip = .004 * blend - .002
                ring.append((x_in + lip, *station(-lip)))
                ring.append((x_in - .014, *station(.003)))
                rows.append(ring)
        # Continue each bumper joint over the lip, with the chart used by the shell.
        uv = [(0, -1)] * len(rows[0])
        part.grid(rows, 'paint', uvs=[uv] * len(rows))


def _torus(part, mat, centre, axis, R, r, seg=28, rseg=8):
    axis = Vector(axis).normalized()
    t = axis.orthogonal().normalized()
    b = axis.cross(t)
    rows = []
    for i in range(seg + 1):
        a = 2 * math.pi * i / seg
        radial = t * math.cos(a) + b * math.sin(a)
        c = Vector(centre) + radial * R
        rows.append([tuple(c + (radial * math.cos(2 * math.pi * j / rseg) + axis * math.sin(2 * math.pi * j / rseg)) * r)
                     for j in range(rseg + 1)])
    part.grid(rows, mat, flip=True)


def interior(part):
    """a basic cabin seen through the glass: tub (inward faces), dash, steering wheel (right-hand drive), seats"""
    M = 'interior'
    zf, zr = 0.85, -0.87
    # floor, door cards, headliner, parcel shelf, the back of the cabin (faces point into the cabin)
    part.face([(-0.72, 0.30, zr), (0.72, 0.30, zr), (0.72, 0.30, zf), (-0.72, 0.30, zf)][::-1], M, smooth=False)
    for s in (1, -1):
        x = s * 0.745
        q = [(x, 0.30, zr), (x, 0.30, zf), (x, 0.955, zf), (x, 0.955, zr)]
        part.face(q if s > 0 else q[::-1], M, smooth=False)
        # arm rest strip on the door card
        xi = s * 0.745 - s * 0.05
        part.box(M, min(x, xi), max(x, xi), 0.62, 0.66, -0.95, 0.65)
    # The pillars and headers seen through the other window. The one-sided
    # paint cannot double as an interior. Run the lining between the same
    # belt, sash and frit lines as the shell, inside its rubber seals.
    lines = SH.Lines()
    for side in (1, -1):
        def edge(name, z):
            x, y = lines.mid(name, z)
            if name == 'gl_t':
                return side * (x - 0.009), y + 0.001, z
            if name == 'gl_b':
                return side * (x - 0.008), y - 0.007, z
            # The cloth is below the roof bow and the rails.
            return side * x, min(y - 0.012, 1.35), z

        def span(a, b, zs):
            for z, z1 in zip(zs, zs[1:]):
                q = [a(z), b(z), b(z1), a(z1)]
                part.face(q[::side], M, smooth=False)

        def waist(z):
            return edge('gl_b', z)

        def card(z):
            return side * 0.739, 0.920, z

        def shoulder(z):
            return edge('gl_t', z)

        def rail(z):
            x, y, _ = edge('frit', z)
            return x + side * 0.022, y, z

        def centre(z):
            return edge('centre', z)

        # A/C pillars continue through the roof rails and into the parcel shelf.
        stations = [SH.C_BASE, -1.04, SH.REAR_HEADER, -0.82, -0.70, -0.50, -0.32, SH.HEADER,
                    0.0, 0.22, 0.40, 0.58, 0.72, SH.A_BASE]
        span(card, waist, stations)
        part.face([(side * 0.745, 0.72, -0.87), card(-0.87), card(SH.C_BASE),
                   (side * 0.68, 0.985, -1.12), (side * 0.70, 0.72, -1.12)][::side], M, smooth=False)
        span(shoulder, rail, stations)
        span(rail, centre, [z for z in stations if SH.REAR_HEADER <= z <= SH.HEADER])
        # The cut follows the crown of each screen instead of a straight
        # chord. Turn the roof lining up into the header.
        for z in (SH.HEADER, SH.REAR_HEADER):
            row = SH.section(lines, ('mid', z))
            edge_row = [(side * x, min(y - 0.002, 1.36), zz) for x, y, zz in row[-7::2]]
            lip = [tuple(K.lerp(a, b, i / 3) for a, b in zip(rail(z), centre(z))) for i in range(4)]
            for i in range(3):
                part.face([lip[i], edge_row[i], edge_row[i + 1], lip[i + 1]][::side], M, smooth=False)
        # The quarter panel narrows as it meets the boot lid. Tuck the
        # lining under the rear corner before it turns onto the shelf.
        def quarter(z):
            half_width = K.lerp(0.59, 0.68, K.smoothstep(SH.BACKLIGHT_LOW, -1.19, z))
            return side * half_width, 0.985, z

        span(quarter, rail, [SH.BACKLIGHT_LOW, -1.3, -1.19, SH.C_BASE])
        part.face([waist(SH.C_BASE), shoulder(SH.C_BASE), rail(SH.C_BASE), (side * 0.68, 0.985, SH.C_BASE)][::side],
                  M, smooth=False)
        for z, h, depth in ((SH.BACKLIGHT_LOW, 0.985, SH.BACKLIGHT_LOW), (SH.A_BASE, 0.90, 0.83)):
            end = quarter(z) if z == SH.BACKLIGHT_LOW else (side * 0.68, h, depth)
            part.face([rail(z), centre(z), (0.0, h, depth), end][::side], M, smooth=False)
        part.face([waist(SH.A_BASE), shoulder(SH.A_BASE), rail(SH.A_BASE), (side * 0.68, 0.90, 0.83)][::side],
                  M, smooth=False)
    part.face([(-0.70, 1.0, -1.48), (-0.70, 1.0, -1.12), (0.70, 1.0, -1.12), (0.70, 1.0, -1.48)], M, smooth=False)
    # Keep the low rear bulkhead ahead of the arches. Only the part above
    # the tubs reaches back to the parcel shelf.
    part.face([(-0.72, 0.30, zr), (0.72, 0.30, zr), (0.72, 0.71, zr), (-0.72, 0.71, zr)], M, smooth=False)
    part.face([(-0.72, 0.71, zr), (0.72, 0.71, zr), (0.72, 1.0, -1.12), (-0.72, 1.0, -1.12)], M, smooth=False)
    # dash: a block with a sloped top (the instruments' hood, the wheel and the seats: `furnish`)
    part.box('c_dash', -0.72, 0.72, 0.55, 0.86, 0.50, zf, bevel=0.03)
    part.box('c_dash', -0.72, 0.72, 0.80, 0.93, 0.62, zf, bevel=0.04)
    part.box('c_plastic', -0.10, 0.10, 0.32, 0.72, 0.20, 0.62, bevel=0.03)          # centre stack
    part.box('c_plastic', -0.10, 0.10, 0.30, 0.50, -0.62, 0.20, bevel=0.02)         # the tunnel's console
    part.box('c_carpet', -0.72, 0.72, 0.30, 0.305, zr, zf)


def furnish(mesh):
    """the furniture, from car_common (a hayate_kit Mesh): the STI's high-backed front buckets (blue-black cloth: the
    kit's grey with the darker panels), the rear bench for three, the three-spoke wheel on the right with the
    instruments' hood behind it, lever, hand brake, mirror, the shelf's speakers"""
    import car_common as CC
    for x in (-0.37, 0.37):
        CC.seat(mesh, x, 0.30, -0.28, width=0.50, length=0.50, h=0.20, back=0.62, recline=15.0, headrest='bucket',
                bolster=1.2)
    CC.bench(mesh, -0.635, 0.635, 0.30, -0.91, length=0.43, h=0.20, back=0.56, recline=22.0, places=3)
    CC.steering_wheel(mesh, (-0.37, 0.905, 0.37), tilt=22.0, R=0.182)
    CC.binnacle(mesh, -0.37, 0.925, 0.60, width=0.38, height=0.075, depth=0.20)
    CC.gear_lever(mesh, 0.0, 0.50, 0.08)
    CC.hand_brake(mesh, 0.055, 0.50, -0.36)
    CC.inside_mirror(mesh, 1.255, -0.005)
    CC.shelf_speakers(mesh, 1.0, -1.32)

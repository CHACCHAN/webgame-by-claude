"""
The S15's surface features, cut into the subdivided shell (s15_body.shell): glass and its black bands, the B-pillar,
shut lines, the lamp openings, the bumper openings and the plate recesses. Outlines are drawn in side, front, rear or
top projection (game frame) and cut into the faces that face that way (s15_kit.region / groove).
"""
import math
from itertools import combinations

import bmesh
import numpy as np
from mathutils import Vector

import s15_kit as K
import s15_body as BD
from s15_kit import lerp

# material slots of the shell
MATS = ['paint', 'trim', 'glass', 'chrome', 'amber', 'lens_clear', 'taillight', 'interior', 'headlight', 'lens_inner']
PAINT, TRIM, GLASS, CHROME, AMBER, CLEAR, TAIL, INTERIOR, HEAD, CLEAR_IN = range(len(MATS))


def mirror_x(poly):
    """a polygon drawn for x >= 0 (u = x) and its mirror image, as one polygon running over both halves"""
    # A repeated centre point has a zero-length edge. Its offset puts
    # a triangular tooth of black trim into each end of the glass.
    return list(poly) + [(-u, v) for u, v in reversed(poly) if u != 0]


def both(poly):
    """the polygon for the left side and its mirror for the right (u = x)"""
    return [poly, [(-u, v) for u, v in reversed(poly)]]


def gc(f):
    return K.G(f.calc_center_median())


def gn(f):
    return K.G(f.normal)


def setmat(faces, idx):
    for f in faces:
        f.material_index = idx


# ---------------------------------------------------------------- outlines (game frame)

def belt():
    return [(-1.07, 0.984), (-0.95, 0.950), (-0.865, 0.932)] + [
        (z, BD.Y10(z) + 0.014) for z in np.linspace(-0.75, 0.65, 29)]


def dlo():
    """the side glass outline (z, y): belt from the A-pillar base back to the quarter glass, up and along the rail"""
    # (measured on a side-on photo: frameless door glass from z 0.65 at the belt, the quarter glass to a point at z -1.08)
    # At the rake of the A-pillar a side cut can run over the crown and
    # right into the windscreen seal. Keep ~40 mm of the rail between cuts.
    lower = belt()
    front = [lower[-1], (0.600, 0.986), (0.512, 1.073), (0.450, 1.131), (0.397, 1.165), (0.300, 1.198)]
    top = [(z, BD.YRAIL(z) - 0.028) for z in np.linspace(0.24, -0.62, 20)]
    rear = [(-0.75, 1.183), (-0.865, 1.149), (-0.98, 1.098), (-1.04, 1.050), (-1.083, 1.000)]
    return front + top + rear + lower[:-1]


def b_pillar():
    """the black strip between the door glass and the quarter glass (side view)"""
    # Cross both edges. Stopping at the chord of the curved rail leaves
    # a sliver of glass over the post. Only glass inside the cut becomes trim.
    return [(-0.5545, 1.225), (-0.6145, 1.225), (-0.630, 0.85), (-0.570, 0.85)]


def windshield():
    """top view (x, z) of the windshield glass, x >= 0 half; the cowl edge at the bottom"""
    pts = []
    # cowl (base), centre → corner
    for x in np.linspace(0.0, 0.62, 9):
        pts.append((x, 0.98 - 0.18 * (x / 0.70) ** 2.2))
    # side edge up the A-pillar (inboard of the rail)
    for i in range(1, 25):
        z = lerp(0.80, 0.30, i / 24)
        pts.append((BD.XRAIL(z) - 0.062 - 0.02 * (1 - i / 24), z))
    # header, corner → centre
    for x in np.linspace(BD.XRAIL(0.29) - 0.06, 0.0, 9):
        pts.append((x, 0.27 + 0.035 * (1 - (x / 0.62) ** 2)))
    pts = K.round_poly(pts, 0.0)
    return mirror_x(pts)


def backlight():
    """top view (x, z) of the rear window, x >= 0: its top and bottom edges run at constant heights (~1.225 and ~0.966)
    across the crowned roof and deck, straight in the rear view, so in plan they bow rearwards at the centre
    (ray hits on r30: bottom centre z -1.675, corners (0.62, -1.44) and (0.51, -0.86))"""
    top = [(0.0, -1.000), (0.15, -0.988), (0.30, -0.950), (0.42, -0.902), (0.50, -0.861)]
    side = [(0.578, -0.925), (0.600, -1.10), (0.612, -1.30), (0.622, -1.44)]
    bottom = [(x, -1.675 + 0.57 * x * x) for x in (0.58, 0.45, 0.30, 0.15, 0.0)]
    pts = K.round_poly(top + side + bottom, [0, 0, 0, 0, 0.05, 0.03, 0, 0, 0.04, 0.02, 0, 0, 0, 0], 3)
    return mirror_x(pts)


def headlamp():
    """front view (x, y) of the headlamp opening, x >= 0: a long lens under the bonnet's edge, its top edge nearly
    level, ~10 cm tall, a blunt rounded inner end beside the grille and a rounder, taller outer end.
    Lamp review 2026-11-10: the lens outlines traced on r43 (right lamp) and r10 (left lamp), carried back onto the
    fitted body through the solved cameras and averaged here. The old lens ran out to a low pointed tip at x 0.285 and
    its top edge fell 3-4 cm too low over the inner half; on both photos the inner end is blunt at x ~0.34, as tall as
    the middle"""
    upper = [(0.345, 0.636), (0.372, 0.656), (0.42, 0.672), (0.47, 0.678), (0.52, 0.681), (0.60, 0.687), (0.67, 0.694),
             (0.72, 0.698), (0.752, 0.694)]
    end = [(0.775, 0.680), (0.785, 0.652), (0.780, 0.622), (0.764, 0.603)]
    lower = [(0.70, 0.590), (0.62, 0.586), (0.52, 0.587), (0.42, 0.590), (0.375, 0.594), (0.350, 0.604), (0.340, 0.620)]
    return K.round_poly(upper + end + lower, [0.010] + [0.0] * 7 + [0.015, 0.015, 0.015, 0.02, 0.02] + [0.0] * 4
                        + [0.008, 0.010, 0.010], 3)


HEAD_UNITS = ((0.559, 0.629), (0.428, 0.634))     # the projector low beam, the high-beam reflector (front view)
# The map and its raised trim share the same centres and radii, including the turn lamp.
HEAD_OPTICS = ((HEAD_UNITS[0], (.035, .036)), (HEAD_UNITS[1], (.060, .030)), ((.689, .640), (.031, .030)))


def fog_pod():
    """front view: the oval recess round the fog lamp, the lamp at its inboard end (triangulated on r10 / r43)"""
    return K.round_poly([(0.455, 0.352), (0.475, 0.405), (0.55, 0.420), (0.650, 0.410), (0.690, 0.362), (0.665, 0.305),
                         (0.600, 0.292), (0.490, 0.290)], [0.035, 0.03, 0.03, 0.035, 0.03, 0.03, 0.03, 0.035], 4)


FOG_LAMP = (0.528, 0.357)               # the round fog lamp's centre (front view, x >= 0), radius ~0.04
PLATE_F = 0.415                          # the front plate's centre height (it hangs over the mouth's upper half)


def intake():
    """front view: the wide shallow mouth under the bonnet's point (x >= 0 half, mirrored): a flat top hidden behind the
    plate, rounded D-shaped ends, the bottom on the chin's crease (triangulated on r10 / r43)"""
    half = [(0.0, 0.272), (0.24, 0.272), (0.292, 0.282), (0.326, 0.315), (0.338, 0.362), (0.330, 0.410), (0.305, 0.438),
            (0.26, 0.449), (0.0, 0.453)]
    half = K.round_poly(half, [0, 0.03, 0.02, 0.0, 0.02, 0.02, 0.02, 0.02, 0], 3)
    return mirror_x(half)


def plate_front():
    return K.round_poly([(-0.18, 0.33), (0.18, 0.33), (0.18, 0.50), (-0.18, 0.50)], 0.015, 2)


def tail_lamp():
    """rear view (x, y), x >= 0, measured on the rear-on photo r48 (rays onto the fitted body, field undone): the S15's
    swept wedge, a black bezel round it; returns (outline, amber band above the divider, divider, reverse lamp)"""
    sweep = [(0.334, 0.731), (0.353, 0.751), (0.377, 0.777), (0.410, 0.810), (0.446, 0.843), (0.487, 0.870), (0.527, 0.885)]
    top = [(0.580, 0.892), (0.657, 0.893), (0.736, 0.887), (0.790, 0.876)]
    end = [(0.812, 0.852), (0.823, 0.808), (0.817, 0.769), (0.792, 0.733)]
    bottom = [(0.746, 0.728), (0.642, 0.727), (0.499, 0.728), (0.387, 0.727)]
    outer = K.round_poly(sweep + top + end + bottom, [0.006, 0, 0, 0, 0, 0.015, 0.02, 0, 0, 0, 0.02, 0.02, 0, 0, 0.02,
                                                      0, 0, 0, 0.012], 3)
    amber = [(0.40, 0.95), (0.40, 0.87), (0.47, 0.852), (0.52, 0.836), (0.65, 0.830), (0.87, 0.827), (0.87, 0.95)]
    divider = [(0.40, 0.817), (0.65, 0.812), (0.87, 0.806), (0.87, 0.827), (0.65, 0.830), (0.52, 0.836), (0.47, 0.852),
               (0.40, 0.87)]
    # the reverse lamp (lamp review 2026-11-10: both lamps traced on r48, carried back onto the body and averaged): a
    # wedge, its inner edge parallel to the lens's sweep, a sharp tip at the inner bottom, the outer end round
    rev = K.round_poly([(0.383, 0.752), (0.395, 0.745), (0.420, 0.745), (0.448, 0.748), (0.466, 0.753), (0.476, 0.766),
                        (0.478, 0.780), (0.474, 0.791), (0.458, 0.794), (0.439, 0.792), (0.421, 0.784), (0.403, 0.772)],
                       [0.004, 0.004, 0, 0, 0.008, 0.004, 0, 0.007, 0.004, 0, 0, 0.004], 3)
    return outer, amber, divider, rev, sweep


def plate_rear():
    """the recess the rear plate sits in (rear view, r48)"""
    return K.round_poly([(-0.200, 0.378), (0.200, 0.378), (0.203, 0.585), (-0.203, 0.585)], 0.025, 3)


# ---------------------------------------------------------------- sockets (lamp housings, openings)

# Centre height, slope, signed width (negative for a downward-facing
# step), depth. The crease on the doors falls 34 mm from rear to front.
FOLDS = {
    'side': [(.4325, -.0185, .012, .006)],
    'front': [(.268, 0., .014, .010)],
    'rear': [(.656, 0., -.020, .015), (.518, 0., .010, .005)],
}


def pressing(x, y, z):
    """Offset of the folded skin, also sampled for its tangent."""
    if abs(x) > .6 and abs(z) < .91:
        axis = K.B(-math.copysign(1., x), 0, 0)
        fade = K.smoothstep(.91, .80, abs(z))
        folds = FOLDS['side']
    elif z > 1.6:
        axis = K.B(0, 0, -1)
        fade = K.smoothstep(.35, .42, abs(x)) * K.smoothstep(.80, .69, abs(x))
        folds = FOLDS['front']
    elif z < -1.95:
        axis = K.B(0, 0, 1)
        fade = K.smoothstep(.807, .63, abs(x))
        folds = FOLDS['rear']
    else:
        return Vector()
    depth = 0.
    for h, slope, w, amount in folds:
        dy = y - h - z * slope
        depth += amount * K.smoothstep(-.75 * w, .75 * w, dy) * K.smoothstep(.067, .75 * abs(w), abs(dy))
    return axis * (depth * fade)


def creases(bm):
    """Cut supports for the rounded step. Evaluate the same section on
    the door seams and on the bumper corners as in the middle."""
    def cut(proj, extent, sides, keep):
        for h, slope, w, _ in FOLDS[proj]:
            offsets = (-.75 * w, -.25 * w, .25 * w, .75 * w, math.copysign(.04, w), math.copysign(.067, w))
            for dy in offsets:
                line = [(u, h + slope * u + dy) for u in (-extent, extent)]
                for s in sides:
                    K.cut_outline(bm, line, proj, s, keep=keep, closed=False)

    cut('side', .91, (1, -1), lambda f: abs(gc(f)[0]) > .6)
    cut('front', .80, (1,), lambda f: gc(f)[2] > 1.6)
    cut('rear', .86, (-1,), lambda f: gc(f)[2] < -1.95)
    for v in bm.verts:
        v.co += pressing(*K.G(v.co))
    bm.normal_update()


def socket(bm, faces, direction, depth, shrink=0.0, wall=TRIM, back=TRIM, steps=1, walls=None):
    """delete the faces and sink their rim into the body along `direction` (game frame); close the back
    (walls: a material per step, e.g. a body-coloured return before the black)"""
    faces = [f for f in faces if f.is_valid]
    if not faces:
        return None
    fs = set(faces)
    rim = [e for f in faces for e in f.edges if sum(1 for g in e.link_faces if g in fs) == 1]
    rim = list(dict.fromkeys(rim))
    bmesh.ops.delete(bm, geom=faces, context='FACES_ONLY')
    loose = [e for e in bm.edges if not e.link_faces]
    rim = [e for e in rim if e.is_valid and e.link_faces]
    bmesh.ops.delete(bm, geom=[e for e in loose if e.is_valid and e not in rim], context='EDGES')
    d = K.B(*direction) - K.B(0, 0, 0)
    d.normalize()
    edges = rim
    for k in range(steps):
        ext = bmesh.ops.extrude_edge_only(bm, edges=edges)
        nv = [g for g in ext['geom'] if isinstance(g, bmesh.types.BMVert)]
        ne = [g for g in ext['geom'] if isinstance(g, bmesh.types.BMEdge)]
        nf = [g for g in ext['geom'] if isinstance(g, bmesh.types.BMFace)]
        c = sum((v.co for v in nv), Vector()) / max(1, len(nv))
        for v in nv:
            v.co += d * depth / steps
            v.co += (c - v.co) * shrink / steps
        for f in nf:
            f.material_index = wall if walls is None else walls[k]
            f.smooth = False
        edges = [e for e in ne if len(e.link_faces) == 1]
    fill = bmesh.ops.holes_fill(bm, edges=edges, sides=0)
    for f in fill['faces']:
        f.material_index = back
        f.smooth = False
    return fill['faces']


def roll_radius(y):
    return .0045 * K.smoothstep(.24, .31, y)


def arches(bm):
    """Roll the painted edge into the black wheel well without changing the opening."""
    well = []
    for f in bm.faces:
        x, y, z = gc(f)
        if not 0.55 < abs(x) < 0.99:
            continue
        zc = math.copysign(BD.AXLE_F, z)
        if math.hypot(y - BD.TYRE_R, z - zc) > BD.ARCH_R + .001:
            continue
        # The boolean leaves tiny triangles of the wing within a millimetre
        # of the cylinder too. Only its barrel is parallel to the axle.
        if abs(gn(f)[0]) < .001 and all(abs(math.hypot(v.co.z - BD.TYRE_R, -v.co.y - zc)
                                              - BD.ARCH_R) < .0005 for v in f.verts):
            well.append(f)
        elif all(abs(abs(v.co.x) - .6) < .00001 for v in f.verts):
            well.append(f)
    setmat(well, TRIM)

    # A bevel with overlap clamping on the whole boolean cut measured
    # ~1 micron at the crown. Turn only the visible edge, fading out at
    # the sill. Make room in the wing for the roll by sliding the points
    # close to its edge along the skin. Leave the barrel radius alone.
    ws = set(well)
    rim = [e for e in bm.edges if len(e.link_faces) == 2 and sum(f in ws for f in e.link_faces) == 1]
    lip = {v for e in rim for v in e.verts}
    move = {}
    for v in bm.verts:
        x, y, z = K.G(v.co)
        if abs(x) < .72 or y <= .24:
            continue
        r = K.B(0, y - BD.TYRE_R, z - math.copysign(BD.AXLE_F, z))
        if abs(r.length - BD.ARCH_R) > .022:
            continue
        n = sum((f.normal for f in v.link_faces if f not in ws), Vector())
        if abs(n.x) < .5:
            continue
        radius = roll_radius(y)
        along = r.normalized() * (radius * K.smoothstep(.022, .001, r.length - BD.ARCH_R))
        along.x = -n.dot(along) / n.x
        move[v] = along, K.B(-math.copysign(radius, x), 0, 0)

    mid, inner = {}, {}
    for v, (along, across) in move.items():
        if v in lip:
            inner[v] = bm.verts.new(v.co + across)
            mid[v] = bm.verts.new(v.co + (along + across) * (1 - math.sqrt(.5)))
        v.co += along

    tubes = [f for f in well if any(v in inner for v in f.verts)]
    loops = [[inner.get(v, v) for v in f.verts] for f in tubes]
    bmesh.ops.delete(bm, geom=tubes, context='FACES_ONLY')
    for loop in loops:
        bm.faces.new(loop).material_index = TRIM
    for e in rim:
        a, b = e.verts
        if a in inner or b in inner:
            for u, w in (({}, mid), (mid, inner)):
                quad = [u.get(a, a), u.get(b, b), w.get(b, b), w.get(a, a)]
                bm.faces.new(list(dict.fromkeys(quad))).material_index = PAINT
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


# ---------------------------------------------------------------- applying them

def shoulder_end(z):
    """Distance beyond the shoulder's support, stop just short of each lamp."""
    return max(z - 1.65, -1.90 - z)


def shoulder(bm):
    """One support below the shoulder. Without it the highlight on the
    crest runs down the side to the arches and the door crease."""
    splits = {}
    for e in list(bm.edges):
        a, b = e.verts
        mid = (a.co + b.co) * .5
        if abs(mid.x) < .70 or shoulder_end(-mid.y) > 0 or mid.z < .46:
            continue
        if not any(f.material_index == PAINT for f in e.link_faces):
            continue
        ha, hb = (v.co.z - BD.YW(-v.co.y) + .018 for v in (a, b))
        if min(ha, hb) < -.002 and max(ha, hb) > .002:
            _, v = bmesh.utils.edge_split(e, a, ha / (ha - hb))
            for f in e.link_faces:
                splits.setdefault(f, []).append(v)
    for f, points in splits.items():
        if len(points) == 2:
            bmesh.utils.face_split(f, *points)
    bm.normal_update()


def order_for_dissolve(bm):
    """Recreate the cut shell before assigning UVs and corner normals.

    Plane cuts can leave the same polygons in different storage orders.
    Limited dissolve breaks ties by edge order, so start each polygon
    at its lowest vertex index and build its edges in a repeatable order.
    """
    bm.verts.index_update()
    points = [tuple(v.co) for v in bm.verts]
    polygons = []
    for f in bm.faces:
        loop = [v.index for v in f.verts]
        first = loop.index(min(loop))
        polygons.append((loop[first:] + loop[:first], f.material_index))
    bm.clear()
    vertices = [bm.verts.new(co) for co in points]
    for indices, slot in sorted(polygons):
        bm.faces.new([vertices[i] for i in indices]).material_index = slot
    bm.normal_update()


def cut_all(bm, log=print):
    bm.faces.ensure_lookup_table()
    for f in bm.faces:
        f.material_index = PAINT
    # underside: dark
    for f in bm.faces:
        c, n = gc(f), gn(f)
        if n[1] < -0.55 and c[1] < 0.36:
            f.material_index = TRIM
    arches(bm)
    log('arches')
    side = lambda f: abs(gc(f)[0]) > 0.45
    upper = lambda f: gc(f)[1] > 0.84 and gn(f)[1] > 0.30
    # --- glass
    for s in (1, -1):
        # belt seal: a thin black band under the side glass
        poly = dlo()
        K.cut_outline(bm, poly, 'side', s, keep=side)
        glass = K.faces_in(bm, poly, 'side', s, keep=side)
        setmat(glass, GLASS)
        # Follow the glass, including the rising end under the quarter
        # window. Close the seal at both ends instead of tinting a whole
        # triangle at the end of an open groove.
        top = belt()
        bottom = [(z, y - 0.011) for z, y in top]
        K.cut_outline(bm, [top[0], *bottom, top[-1]], 'side', s, keep=side, closed=False)
        setmat(K.faces_in(bm, top + bottom[::-1], 'side', s, keep=side), TRIM)
        # Run the cut past the belt to meet the glass without a sliver.
        # Below the opening the door and quarter panel keep their paint.
        pillar = K.region(bm, b_pillar(), 'side', s, keep=side)
        setmat((f for f in pillar if f.material_index == GLASS), TRIM)
    log('glass sides')
    ws = windshield()
    frame = K.region(bm, ws, 'top', 1, keep=upper)
    setmat(frame, TRIM)
    inner = K.offset_poly(ws, -0.028)
    setmat(K.region(bm, inner, 'top', 1, keep=upper), GLASS)
    bl = backlight()
    setmat(K.region(bm, bl, 'top', 1, keep=upper), TRIM)
    setmat(K.region(bm, K.offset_poly(bl, -0.035), 'top', 1, keep=upper), GLASS)
    log('glass front/rear')
    # cowl panel (black) between the bonnet's rear edge and the windshield
    cowl = mirror_x([(x, 0.98 - 0.18 * (x / 0.70) ** 2.2) for x in np.linspace(0, 0.62, 9)] +
                    [(x, 1.039 - 0.18 * (x / 0.70) ** 2.2) for x in np.linspace(0.64, 0, 9)])
    setmat(K.region(bm, cowl, 'top', 1, keep=lambda f: gc(f)[1] > 0.8 and gn(f)[1] > 0.5 and f.material_index == PAINT), TRIM)
    # --- shut lines
    def joint(line, proj, width, s, keep):
        # A later cut (notably the fuel lid) may split any of these faces.
        # Set the material now so the new pieces all inherit it.
        strip = K.groove(bm, line, proj, width, s, keep=keep)
        setmat((f for f in strip if f.material_index == PAINT), TRIM)

    for s in (1, -1):
        door = [(0.637, BD.Y10(0.637) + 0.008), (0.700, BD.Y10(0.70) - 0.004), (0.703, 0.80), (0.706, 0.64),
                (0.705, 0.45), (0.700, 0.30), (0.685, 0.272), (0.64, 0.262), (-0.56, 0.262),
                (-0.600, 0.275), (-0.615, 0.32), (-0.618, BD.Y10(-0.618) + 0.0085)]
        joint(door, 'side', 0.0045, s, keep=lambda f: abs(gc(f)[0]) > 0.6)
        # Continue the bumper joints on the panel itself, from the lamp
        # gasket right over the rolled lip. Keep clear of the fuel flap.
        front = [(1.752, .647), (1.725, .640), (1.685, .598), (1.630, .555), (1.56, .468)]
        rear = [(-1.49, .537), (-1.545, .60), (-1.62, .68), (-1.80, .713), (-2.05, .720), (-2.20, .720)]
        if s < 0:
            rear[2:3] = [(-1.610, .666), (-1.634, .674), (-1.660, .674), (-1.684, .682), (-1.707, .698)]
        for line in (front, rear):
            joint(line, 'side', .004, s, keep=lambda f: abs(gc(f)[0]) > .6)
    # bonnet: along the fenders and across the cowl
    for s in (1, -1):
        line = [(s * .635, .885), (s * .681, .870), (s * .714, .870)]
        line += [(s * (BD.X10(z) - .060), z) for z in np.linspace(.900, 1.88, 17)]
        joint(line, 'top', .0045, 1, keep=lambda f: gc(f)[1] > .64 and gn(f)[1] > .3)
    # Cross the inner ends of the lamp gaskets. The lens cuts below
    # trim the line flush at both ends.
    nose = [(x, .618 - .018 * (abs(x) / .30) ** 1.5) for x in np.linspace(-.30, .30, 13)]
    joint([(-.368, .600), *nose, (.368, .600)], 'front', .0045, 1, keep=lambda f: gc(f)[2] > 1.9)
    # One mitred joint across the deck and along both sides of the lid.
    deck = [(x, -1.708 + .57 * x * x) for x in np.linspace(-.645, .645, 25)]
    flank = [(.66, -1.95), (.645, -2.10), (.60, -2.19)]
    lid = [(-x, z) for x, z in reversed(flank)] + deck + flank
    joint(lid, 'top', .0045, 1, keep=lambda f: gc(f)[1] > .85 and gn(f)[1] > .3)
    # the boot lid's trailing face runs between the lamps' swept bezels down to the bumper's top line under the lamps
    joint([(x, 0.720) for x in np.linspace(-0.84, 0.84, 30)], 'rear', 0.004, -1, keep=lambda f: gc(f)[2] < -2.0)
    # fuel lid (right side)
    fuel = K.round_poly([(-1.683, 0.685), (-1.488, 0.685), (-1.488, 0.815), (-1.683, 0.815)], 0.024, 3)
    joint(fuel + [fuel[0]], 'side', 0.004, -1, keep=lambda f: gc(f)[0] < -0.6)
    creases(bm)
    # the amber side markers behind the front arches (triangulated on r10 / r43)
    for s in (1, -1):
        mk = K.round_poly([(0.873, 0.533), (0.849, 0.531), (0.836, 0.565), (0.860, 0.567)], 0.006, 2)
        setmat(K.region(bm, mk, 'side', s, keep=lambda f: abs(gc(f)[0]) > 0.6 and 0.75 < gc(f)[2] < 0.95), AMBER)
    log('shut lines')
    # --- lamps and openings: sockets; record the lamp centres for the parts
    from mathutils.bvhtree import BVHTree
    bvh = BVHTree.FromBMesh(bm)

    def surf(x, y, z0=4.0):
        loc, n, _, _ = bvh.ray_cast(K.B(x, y, z0), K.B(0, 0, -1) - K.B(0, 0, 0))
        return (Vector(K.G(loc)), Vector(K.G(n))) if loc else (None, None)

    info = {'head': [], 'fog': []}
    for s_, poly in zip((1, -1), both(headlamp())):
        for xx, yy in HEAD_UNITS:
            p, n = surf(s_ * xx, yy)
            info['head'].append((p, n))
        kp = lambda f, s_=s_: gc(f)[0] * s_ > 0.2 and gc(f)[2] > 1.4
        K.region(bm, poly, 'front', 1, keep=kp, min_facing=0.03)
        K.cut_outline(bm, K.offset_poly(poly, -0.007), 'front', 1, keep=kp, min_facing=0.03)
        lens = K.faces_in(bm, poly, 'front', 1, keep=kp, min_facing=0.03)
        inner = set(K.faces_in(bm, K.offset_poly(poly, -0.007), 'front', 1, keep=kp, min_facing=0.03))
        setmat([f for f in lens if f not in inner], TRIM)
        setmat(inner, HEAD)
        K.sink(bm, list(inner), 0.003)
    for s_, poly in zip((1, -1), both(fog_pod())):
        p, n = surf(s_ * FOG_LAMP[0], FOG_LAMP[1])
        info['fog'].append((p, n))
        fs = K.region(bm, poly, 'front', 1, keep=lambda f, s_=s_: gc(f)[0] * s_ > 0.3 and gc(f)[2] > 1.7)
        socket(bm, fs, (0, 0, -1), 0.04, 0.10, wall=TRIM, back=TRIM)
    # the plate hangs in front of the mouth's upper half: its depth from the face just above the mouth
    pf, nf_ = surf(0.0, 0.48)
    if pf is not None:
        pf = Vector((0.0, PLATE_F, pf.z))
    info['plate_f'] = (pf, nf_)
    # the mouth: a body-coloured return (the chin's shelf shows at its bottom), then black
    fs = K.region(bm, intake(), 'front', 1, keep=lambda f: gc(f)[2] > 1.8 and gc(f)[1] < 0.5)
    socket(bm, fs, (0, 0, -1), 0.11, 0.06, wall=TRIM, back=TRIM, steps=3, walls=[PAINT, TRIM, TRIM])
    holes = info
    outer, amber, divider, rev, sweep = tail_lamp()
    for s, poly in zip((1, -1), both(outer)):
        kp = lambda f, s=s: gc(f)[0] * s > 0.2 and gc(f)[2] < -1.9
        lens = K.region(bm, poly, 'rear', -1, keep=kp, min_facing=0.08)
        K.cut_outline(bm, K.offset_poly(poly, -0.007), 'rear', -1, keep=kp, min_facing=0.08)
        lens = K.faces_in(bm, poly, 'rear', -1, keep=kp, min_facing=0.08)
        inner = set(K.faces_in(bm, K.offset_poly(poly, -0.007), 'rear', -1, keep=kp, min_facing=0.08))
        setmat([f for f in lens if f not in inner], TRIM)
        setmat(inner, TAIL)
        mir = (lambda q: q) if s > 0 else (lambda q: [(-u, v) for u, v in reversed(q)])
        # the bezel is wider along the swept inner edge
        sw = [(s * u, v) for u, v in sweep]
        setmat(K.groove(bm, sw, 'rear', 0.016, -1, keep=lambda f: f.material_index == TAIL, min_facing=0.08), TRIM)
        for q, mat in ((amber, AMBER), (divider, TRIM), (rev, CLEAR)):
            K.cut_outline(bm, mir(q), 'rear', -1, keep=lambda f: f.material_index == TAIL, min_facing=0.08)
            setmat(K.faces_in(bm, mir(q), 'rear', -1, keep=lambda f: f.material_index == TAIL, min_facing=0.08), mat)
        # inside the reverse lamp's bright clear rim: the grey, fluted reflector (r48)
        ri = K.offset_poly(mir(rev), -0.005)
        K.cut_outline(bm, ri, 'rear', -1, keep=lambda f: f.material_index == CLEAR, min_facing=0.08)
        setmat(K.faces_in(bm, ri, 'rear', -1, keep=lambda f: f.material_index == CLEAR, min_facing=0.08), CLEAR_IN)
    # rear bumper: the plate recess
    pr = K.region(bm, plate_rear(), 'rear', -1, keep=lambda f: gc(f)[2] < -2.0)
    backing = socket(bm, pr, (0, 0, 1), 0.016, 0.0, wall=PAINT, back=PAINT)
    bvh = BVHTree.FromBMesh(bm)
    loc, n, _, _ = bvh.ray_cast(K.B(0.0, 0.485, -4.0), K.B(0, 0, 1) - K.B(0, 0, 0))
    # A stamped recess has a flat back. A single polygon spanning
    # different depths of the bumper fold can pierce the plate diagonally.
    for f in backing:
        for v in f.verts:
            v.co.y = loc.y
    info['plate_r'] = (Vector(K.G(loc)), Vector(K.G(n)))
    log('lamps and openings')
    # Weld intersections within about one 14-bit position step (0.27 mm)
    # and discard the resulting single-edge tabs on the closed skin.
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.00030)
    tabs = [f for f in bm.faces if len(f.verts) == 3 and sum(e.is_boundary for e in f.edges) == 2]
    if tabs:
        bmesh.ops.delete(bm, geom=tabs, context='FACES')
    order_for_dissolve(bm)
    n0 = len(bm.faces)
    # Keep the transverse sections in the doors and their glazing.
    # A single n-gon can otherwise stretch for a metre along the belt,
    # folding through its neighbours when the fitted field is applied.
    sections = {round(z, 4) for z in BD.stations()}

    def section(e):
        a, b = (v.co for v in e.verts)
        return abs(a.y - b.y) < 1e-5 and round(-a.y, 4) in sections and abs(a.x) > .55 and a.z > .24

    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(1.1), use_dissolve_boundaries=False, verts=list(bm.verts),
                             edges=[e for e in bm.edges if not section(e)], delimit={'MATERIAL'})
    log(f'dissolve {n0} -> {len(bm.faces)} faces')
    # Use the same triangles for fitting the details and for export.
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    # At a lamp corner a cut can double back on itself. Triangulating
    # it makes a pair of opposite faces on the same three vertices.
    # Drop both sides of that tab before export discards just one.
    twins = []
    for e in bm.edges:
        if len(e.link_faces) > 2:
            for a, b in combinations(e.link_loops, 2):
                if a.vert != b.vert and set(a.face.verts) == set(b.face.verts):
                    twins.extend((a.face, b.face))
    if twins:
        bmesh.ops.delete(bm, geom=list(dict.fromkeys(twins)), context='FACES')
    # Add the support to the final facets. Splitting the undivided
    # quarter panel instead leaves a long chord over the rear arch.
    shoulder(bm)
    log(f'non-manifold: {sum(not e.is_manifold for e in bm.edges)} edges, {sum(not v.is_manifold for v in bm.verts)} vertices')
    return holes

"""
The AE86's pop-up headlamps: each pod (painted lid, black box, the rectangular 200 x 142 mm lamp) is built in its
folded position from the hull's own lid faces, then swung up about its hinge; the empty `popup_l` / `popup_r` sits on
the hinge axis and folds the pod flush into the bonnet when turned by its `popupClosed` angle about local +X
(CarVisual.useModelPods). Under each lid a dark recess so the bonnet shows no hole with the lamps up.
"""
import math

from mathutils import Vector

import hayate_kit as K
import hayate_body as BD

CLOSED = 0.36           # rad: raised, the lamp rises ~11 cm and the lid tilts up ~12° at the front (photo of open lamps)
FACE_H = 0.165          # height of the pod's front face (lamp 142 mm + bezel)
LAMP_W, LAMP_H = 0.200, 0.142
TUB_FLOOR = 0.510


def _hinge(lid):
    """hinge line: just below the lid's rear edge (y, z)"""
    rear = [row[-1] for row in lid]              # i = last is the rear column (z = Z_LID)
    y = min(p[1] for p in rear) - 0.030
    z = BD.Z_LID - 0.004
    return y, z


def _rot(p, a, hy, hz):
    return K.rot_x(p, a, (0.0, hy, hz))


def build(side=1):
    """(pod Mesh in the raised position relative to the hinge, tub Mesh, hinge position) for the left side (+x)"""
    lid = BD.lid_grid()                          # rows j: h7 (outer) → h9 (inner); i: front (Z_NOSE) → rear (Z_LID)
    hy, hz = _hinge(lid)
    # face direction in the folded state: from the lid's front edge down and back, so it is vertical when raised
    fd = (0.0, -math.cos(CLOSED), -math.sin(CLOSED))
    pod = K.Mesh('pod')
    # the lid (paint): the hull's faces, outward
    pod.grid(lid, 'paint')
    lid_front = [row[0] for row in lid]   # outer → inner along the front edge
    # the lid overhangs the lamp face: a short painted lip turns down, the face starts set back under it
    # closed, the lid shows a black front edge ~3 cm deep (part of the dark band across the nose)
    lip = [(p[0], p[1] - 0.004, p[2] - 0.002) for p in lid_front]
    pod.grid([lid_front, lip], 'paint')
    rear = [row[-1] for row in lid]
    outer, inner = lid[0], lid[-1]
    # the lamp: a rectangle on the front face, slightly proud, with its bezel ring
    cx = (lid_front[0][0] + lid_front[-1][0]) / 2 + 0.008
    top = lid_front[len(lid) // 2]
    nface = Vector((0.0, -math.sin(CLOSED), math.cos(CLOSED)))      # folded face normal (forward-down)
    down = Vector(fd)
    c = Vector((cx, top[1] - .030, top[2] - .026)) + down * (FACE_H * 0.56) + nface * 0.004
    xa = Vector((1, 0, 0))
    r = 0.012

    def rect(w, h, lift):
        pts = []
        for (sx, sy, a0) in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
            for k in range(4):
                a = math.radians(a0 + 90 * k / 3)
                ox = sx * (w / 2 - r) + r * math.cos(a)
                oy = sy * (h / 2 - r) + r * math.sin(a)
                pts.append(tuple(c + xa * ox - down * oy + nface * lift))
        return pts
    outer_r = rect(LAMP_W + 0.016, LAMP_H + 0.016, 0.0)
    lens_r = rect(LAMP_W, LAMP_H, 0.006)
    n = len(outer_r)
    for k in range(n):
        pod.face([outer_r[k], outer_r[(k + 1) % n], lens_r[(k + 1) % n], lens_r[k]], 'trim', out=tuple(nface), smooth=False)
    # the lens with UVs across it (the reflector / lens pattern texture)
    uv = []
    for p in lens_r:
        d = Vector(p) - c
        uv.append((0.5 + d.dot(xa) / LAMP_W, 0.5 - d.dot(down) / LAMP_H))
    pod.face(lens_r, 'popup_lens', uvs=uv, out=tuple(nface))

    # Surround the ring with a single plate. The black face used to run
    # through the lamp and the bottom corners of the ring hung below it.
    span = LAMP_W / 2 + .008 - r
    xs = [outer[0][0] - .014, cx + span, cx, cx - span, inner[0][0] + .010]
    bottom = [.70, *xs[1:]]                      # tuck the lower outside corner inside the bumper

    def across(widths, depth):
        return [tuple(c + xa * (x - cx) + down * depth - nface * .005) for x in widths]

    def plate(points):
        pod.face(points, 'trim', out=tuple(nface), smooth=False)

    front, fbot = across(xs, -.092), across(bottom, .088)
    tuck = [(x, y - .002, z - .016) for x, y, z in lip]
    # Carry the inner return up to the front corner under the overhang.
    x, y, z = lid_front[-1]
    tuck[-1] = (x + .006, y, z - .014)
    pod.grid([lip, tuck, front], 'trim')
    # Each rounded corner has four samples. Fan its three short edges
    # to the corresponding plate corner, then fill the straight runs.
    corners = [front[0], front[-1], fbot[-1], fbot[0]]
    for j, p in enumerate(corners):
        i = j * 4
        for k in range(i, i + 3):
            plate([p, outer_r[k], outer_r[k + 1]])
        a, b = outer_r[i + 3], outer_r[(i + 4) % n]
        if j % 2:
            plate([p, corners[(j + 1) % 4], b, a])
        else:
            edge = front if j == 0 else fbot[::-1]
            plate([edge[0], edge[1], a])
            plate(edge[1:-1] + [b, a])
            plate([edge[-2], edge[-1], b])

    # Close each cheek against the *same* edges as the lip, front and base.
    rbot = [(x, hy - .075, hz + .028) for x in bottom]
    pod.grid([fbot, rbot], 'trim')
    pod.grid([rbot, rear], 'trim')
    for edge, j, s in ((outer, 0, 1), (inner, -1, -1)):
        centre = (.747 if s > 0 else .368, .702, 1.807)
        # The cheek turns in underneath the painted edge. The return
        # masks the fine crack from quantising paint and trim separately.
        if s > 0:
            pod.face([edge[0], lip[j], tuck[j]], 'trim', out=(s, 0, 0))
        seam = [tuck[j] if s > 0 else lip[j]] + [(x, y - .001, z) for x, y, z in edge[1:-1]] + [edge[-1]]
        inside = [tuck[j]] + [(x - .006 * s, y, z) for x, y, z in seam[1:-1]] + [edge[-1]]
        pod.grid([edge, seam, inside], 'trim', flip=s > 0)
        rim = inside + [rbot[j], fbot[j], front[j]]
        for a, b in zip(rim, rim[1:] + rim[:1]):
            pod.face([a, b, centre], 'trim', out=(s, 0, 0))

    # raise it: rotate by −CLOSED about the hinge, then make it relative to the hinge empty
    hinge = (cx, hy, hz)
    pod.warp(lambda p: _rot(p, -CLOSED, hy, hz))
    pod.warp(lambda p: (p[0] - hinge[0], p[1] - hinge[1], p[2] - hinge[2]))

    # the recess under the lid (in the body): walls from the hole's outline down to a floor
    tub = K.Mesh('tub')
    # Keep the well inboard of the bumper and behind the hinge's arc.
    rim = BD.lid_grid(fixed=True)
    reach = hz - .032
    floor = []
    for edge, x, s in ((rim[0], .721, 1), (rim[-1], .341, -1)):
        lower = [(x, TUB_FLOOR, p[2] - .008) for p in edge]
        lower[-1] = (x, TUB_FLOOR, reach)
        shoulder = [(p[0], p[1] - .012, p[2]) for p in edge]
        # End the well behind the sill and the recessed grille. Its leading
        # edge otherwise cuts through the fascia as a narrow vertical strip.
        if s > 0:
            z = edge[0][2] - .016
            shoulder[0] = (edge[0][0], edge[0][1] - .012, z)
            lower[0] = (x, TUB_FLOOR, z)
        else:
            # The inner front seam runs to the corner of the sill.
            shoulder[0] = (edge[0][0], BD.SILL_Y, BD.Z_NOSE - BD.SILL_INSET)
            lower[0] = (edge[0][0] + .002, TUB_FLOOR, BD.Z_NOSE - .037)
            lower[1] = (edge[0][0] + .002, TUB_FLOOR, lower[1][2])
        shoulder[-1] = (edge[-1][0], edge[-1][1] - .004, reach)
        tub.grid([edge, shoulder, lower], 'interior', flip=s < 0, smooth=False)
        floor.append(lower)
    rear = [row[-1] for row in rim]
    back = [(p[0], p[1] - .004, reach) for p in rear]
    tub.grid([rear, back], 'interior', smooth=False)
    tub.face(back + [floor[1][-1], floor[0][-1]], 'interior', out=(0, 0, 1), smooth=False)
    tub.grid(floor, 'interior', smooth=False)
    return pod, tub, hinge

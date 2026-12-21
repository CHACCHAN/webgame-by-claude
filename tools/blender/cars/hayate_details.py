"""
Details laid on the AE86 body: the slim grille and corner lamps under the bonnet's edge, the bumper lamps, grille and
number plates, the tail lamp band, the side stripes and shut lines, door handles and mirrors, window frames and
rubbers, the cowl and wipers, the tailpipe. Positions measured on the reference photos (hayate.py) or estimated.

All built for the left half (+x) where they are symmetric (mirrored by the caller) unless the name says otherwise.
"""
import math

from mathutils import Vector

import hayate_kit as K
import hayate_body as BD



def _ray_x(bvh, y, z, x0=1.4):
    h = K.hit(bvh, (x0, y, z), (-1, 0, 0))
    return h


def _ray_z(bvh, x, y, front=True):
    s = 1 if front else -1
    h = K.hit(bvh, (x, y, s * 3.0), (0, 0, -s))
    return h


def patch(mesh, bvh, mat, u_range, v_range, along, side=1, nu=6, nv=3, lift=0.003, uv=True, uv_box=(0, 1, 0, 1)):
    """
    a rectangle laid on the body by rays: along 'z' (from the front/rear: u = x, v = y), 'x' (from the side: u = z,
    v = y); side = +1 from +z / +x, −1 from −z
    """
    u0, u1 = u_range
    v0, v1 = v_range
    pts = []
    for j in range(nv + 1):
        row = []
        for i in range(nu + 1):
            u = K.lerp(u0, u1, i / nu)
            v = K.lerp(v0, v1, j / nv)
            if along == 'z':
                h = K.hit(bvh, (u, v, side * 3.0), (0, 0, -side))
            else:
                h = K.hit(bvh, (side * 1.4, v, u), (-side, 0, 0))
            if h is None:
                row.append(None)
                continue
            p, n = h
            d = Vector((0, 0, -side)) if along == 'z' else Vector((-side, 0, 0))
            if n.dot(d) > 0:
                n = -n
            row.append(tuple(p + n * lift))
        pts.append(row)
    a, b, c, d_ = uv_box
    out = (0, 0, side) if along == 'z' else (side, 0, 0)
    for j in range(nv):
        for i in range(nu):
            q = [pts[j][i], pts[j][i + 1], pts[j + 1][i + 1], pts[j + 1][i]]
            if any(p is None for p in q):
                continue
            uvs = None
            if uv:
                uq = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
                fu = (lambda t: K.lerp(a, b, t)) if not (along == 'x' and side > 0) and not (along == 'z' and side < 0) else (lambda t: K.lerp(b, a, t))
                uvs = [(K.lerp(a, b, ii / nu) if not (along == 'z' and side < 0) else K.lerp(b, a, ii / nu), K.lerp(c, d_, jj / nv)) for ii, jj in uq]
            mesh.face(q, mat, uvs=uvs, out=out)
    return pts


# ---------------------------------------------------------------- front


def nose(mesh):
    """slim grille between the pods, corner lamps on the fender corners"""
    # grille: a recessed black slot with five horizontal slats, x 0…0.352 (left half)
    zf = BD.Z_NOSE - 0.024
    y0, y1 = 0.712, 0.752
    xg = 0.352
    mesh.box('trim', -0.001, xg, y0 - 0.004, y0, zf - 0.03, zf + 0.004)
    mesh.box('trim', -0.001, xg, y1, y1 + 0.004, zf - 0.03, zf + 0.004)
    mesh.box('trim', xg, xg + 0.006, y0 - 0.004, y1 + 0.004, zf - 0.03, zf + 0.004)
    # back wall (dark) and the slats
    mesh.face([(0, y0, zf - 0.03), (xg, y0, zf - 0.03), (xg, y1, zf - 0.03), (0, y1, zf - 0.03)], 'interior', out=(0, 0, 1))
    for k in range(4):
        y = K.lerp(y0 + 0.007, y1 - 0.007, k / 3)
        mesh.box('trim', 0.0, xg, y - 0.0025, y + 0.0025, zf - 0.014, zf + 0.001, bevel=0.001, segments=1)
    # The corner light spans a recessed front panel and the side of the wing.
    # Sweep the bezel and lens together: nearest points can jump between the
    # two faces and turn the old strip back through the nose.
    stations = [(0, 0., t) for t in (0., .16, .5, .84)]
    stations.extend((1, math.pi * k / 12, 1.) for k in range(7))
    stations.extend((2, math.pi / 2, t) for t in (.16, .5, .84, 1.))
    radius = .011
    # Height fraction, edge roll and standoff from the sheet metal.
    # Roll the top return down under the folded lid. The two amber
    # rows and the visible leading edge of the bezel stay in place.
    profile = [(0, -.006, -.004), (0, -.004, .006), (0, 0, .008),
               (1, 0, .008), (1, .004, .006), (1, -.003, .002), (1, -.011, -.003)]
    rows, uvs = [], []
    for v, offset, depth in profile:
        row, uv = [], []
        for region, a, t in stations:
            s = math.sin(a)
            back = .119 * t if region == 2 else 0
            z = BD.Z_NOSE - radius + (radius + depth) * math.cos(a) - back
            # Taper under the folded lid, then follow the wing along the side.
            top = .738 + .009 * s + .044 * back
            bottom = .708 - .014 * (t if region == 0 else 1.) + .034 * back
            y = K.lerp(bottom, top, v) + offset
            x6, y6 = BD.HULL('h6', z)
            x7, y7 = BD.HULL('h7', z)
            x = K.lerp(x6, x7, max(0, min(1, (y - y6) / (y7 - y6))))
            x += (radius + depth) * s - radius
            if region == 0:
                x = K.lerp(.630, x, t)
                z -= .007 * (1 - t)
            row.append((x, y, z))
            # The original atlas has the amber section on u=.6..1.
            arc = .134 * (t if region == 0 else 1.) + .019 * a + back
            uv.append((.6 + .4 * arc / .283, v))
        rows.append(row)
        uvs.append(uv)
    mesh.grid(rows, lambda i, j: 'amber' if j == 2 else 'trim', uvs=uvs)
    mesh.grid([rows[-1], rows[0]], 'trim', smooth=False)
    for k, out in ((0, (-1, 0, 0)), (-1, (0, 0, -1))):
        mesh.face([row[k] for row in rows], 'trim', out=out, smooth=False)


# front combination lamp (late model): inner end, amber / clear junction (x on the bumper's face), how far the clear
# lens runs round the corner (degrees of the corner's arc); top, the amber's and the clear's bottom (before
# BD.front_drop)
LAMP_X = (0.390, 0.565)
LAMP_WRAP = 45.0
LAMP_Y = (0.580, 0.492, 0.501)


def _bumper_frame(fpath):
    """the front bumper's plan path by arc length: s(x) on the face, and at(s) -> (point (x, z), outward normal), the
    normal blended between the path's vertices as the bumper's sweep makes it"""
    P = [tuple(p) for p in fpath]
    n = len(P)
    S = [0.0]
    for a, b in zip(P[:-1], P[1:]):
        S.append(S[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    N = []
    for i in range(n):
        a, b = P[max(0, i - 1)], P[min(n - 1, i + 1)]
        tx, tz = b[0] - a[0], b[1] - a[1]
        l = math.hypot(tx, tz)
        N.append((-tz / l, tx / l))

    def at(s):
        i = max(0, min(n - 2, next((k for k in range(n - 1) if S[k + 1] >= s), n - 2)))
        t = (s - S[i]) / max(1e-9, S[i + 1] - S[i])
        p = (K.lerp(P[i][0], P[i + 1][0], t), K.lerp(P[i][1], P[i + 1][1], t))
        nx, nz = K.lerp(N[i][0], N[i + 1][0], t), K.lerp(N[i][1], N[i + 1][1], t)
        l = math.hypot(nx, nz)
        return p, (nx / l, nz / l)

    def s_of_x(x):
        for k in range(n - 1):
            if P[k][0] <= x <= P[k + 1][0]:
                return K.lerp(S[k], S[k + 1], (x - P[k][0]) / max(1e-9, P[k + 1][0] - P[k][0]))
        return S[-1]
    return at, s_of_x


def _face_out(y):
    """the bumper face's offset from the plan path at height y (BD.F_BUMPER_PROFILE, the black face below the groove)"""
    prof = [(o, h) for o, h in BD.F_BUMPER_PROFILE if 0.30 <= h <= 0.590]
    prof.sort(key=lambda q: q[1])
    for (o0, h0), (o1, h1) in zip(prof[:-1], prof[1:]):
        if h0 <= y <= h1:
            return K.lerp(o0, o1, (y - h0) / (h1 - h0))
    return prof[0][0] if y < prof[0][1] else prof[-1][0]


def bumper_front(mesh, bvh):
    """lamps and grille on the black face of the front bumper, the plate (right of centre on the real car)"""
    fpath, _ = BD.bumper_paths()

    def face_z(x, out=-0.010):
        # the bumper's black face z at x (left half, in front of the corner)
        for a, b in zip(fpath[:-1], fpath[1:]):
            if a[0] <= x <= b[0]:
                t = (x - a[0]) / max(1e-9, b[0] - a[0])
                return K.lerp(a[1], b[1], t) + out
        return fpath[-1][1] + out
    # the late (1985-87) combination lamps, one unit from the grille's end round the corner just under the bar: the
    # amber turn lamp inboard, the clear clearance lamp outboard (a fluted clear lens over a chrome reflector, the bulb
    # socket at its inboard end), in a black bezel. Lamp review (2026-11-10, r03 + n06, both late cars; n44 / n24 show
    # the early amber-only bumper). Measured within the bumper, not by rays: rays from the solved cameras land on the
    # face 3-4 cm low and 10-15 cm towards the right in its middle (the TRUENO letters, the bar's groove and the far
    # lamp land off the same way as the lamp, while the wheels and the silhouette fit). The cross-ratio of both lamps' inner ends and junctions gives inner end / junction 0.69 on both photos; the
    # scale from the plate on n06 (inner ends 0.42 apart from the centre) and from the clear lens reaching the corner
    # on r03 (0.38): 0.39, the grille's old width. The clear lens runs round the corner (n06: to ~45 degrees); the
    # lamp's top ~1 cm under the bar's groove (r03), 8.8 cm tall (the old 5.5 cm lens's height on both photos as the
    # ruler), the clear part 7.9 cm, its bottom rising round the corner (its top stays level: the bar's groove does).
    at, s_of_x = _bumper_frame(fpath)
    s_a, s_j = s_of_x(LAMP_X[0]), s_of_x(LAMP_X[1])
    s_c = s_of_x(BD.F_PLAN_CORNER) + BD.F_PLAN_R * math.radians(LAMP_WRAP)
    top, bot_a, bot_c = LAMP_Y

    def edges(s, mat, grow=0.0):
        if mat == 'amber' or (mat == 'trim' and s < s_j):
            return bot_a - grow, top + grow
        k = K.smoothstep(s_c - 0.050, s_c, s)
        return bot_c - grow + 0.012 * k * k, top + grow

    def lens(s0, s1, n, mat, lift, grow=0.0, uv=None):
        cols = []
        for c in range(n + 1):
            s = K.lerp(s0, s1, c / n)
            (px, pz), (nx, nz) = at(s)
            ys = edges(s, mat, grow)
            cols.append([(px + nx * (_face_out(y) + lift), y, pz + nz * (_face_out(y) + lift)) for y in ys])
        rows = [[col[j] for col in cols] for j in (0, 1)]
        uvs = [[(uv[0] + (uv[1] - uv[0]) * c / n, j) for c in range(n + 1)] for j in (0, 1)] if uv else None
        mesh.grid(rows, mat, uvs=uvs)
    lens(s_a, s_j - 0.0015, 6, 'amber', 0.005, uv=(0.6, 1.0))
    lens(s_j + 0.0015, s_c, 14, 'headlight', 0.005, uv=(0.0, 1.0))
    # the bezel round both lenses (and the slit between them): black, whatever the bumper's colour
    lens(s_a - 0.003, s_j, 6, 'trim', 0.0035, grow=0.003)
    lens(s_j, s_c + 0.003, 14, 'trim', 0.0035, grow=0.003)
    # central grille: a recessed slot with four horizontal slats, out to the lamps' bezel
    y0, y1 = 0.492, 0.570
    xg = LAMP_X[0] - 0.009
    zc = face_z(0.0)
    mesh.face([(0.0, y0, zc - 0.03), (xg, y0, zc - 0.03), (xg, y1, zc - 0.03), (0.0, y1, zc - 0.03)], 'interior', out=(0, 0, 1))
    for (a, b) in (((0, y0), (xg, y0)), ((xg, y0), (xg, y1)), ((xg, y1), (0, y1))):
        mid = ((a[0] + b[0]) / 2 - xg / 2, (a[1] + b[1]) / 2 - (y0 + y1) / 2, 0)
        mesh.face([(a[0], a[1], face_z(a[0])), (b[0], b[1], face_z(b[0])), (b[0], b[1], zc - 0.03), (a[0], a[1], zc - 0.03)], 'trim',
                  out=(-mid[0], -mid[1], 0), smooth=False)
    for k in range(4):
        y = K.lerp(y0 + 0.016, y1 - 0.016, k / 3)
        mesh.box('trim', 0.0, xg, y - 0.005, y + 0.005, zc - 0.026, face_z(xg) - 0.004, bevel=0.002, segments=1)


def plate(mesh, centre, w, h, face, uv_box, mat='plate'):
    """a number plate: thin plate (texture) on a black holder; face: +1 front, −1 rear"""
    cx, cy, cz = centre
    hw, hh = w / 2, h / 2
    s = face
    mesh.box('trim', cx - hw - 0.01, cx + hw + 0.01, cy - hh - 0.01, cy + hh + 0.01, cz - 0.006, cz + 0.006)
    z = cz + s * 0.0065
    u0, u1, v0, v1 = uv_box
    q = [(cx - hw, cy - hh, z), (cx + hw, cy - hh, z), (cx + hw, cy + hh, z), (cx - hw, cy + hh, z)]
    uv = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    if s < 0:
        q = [q[1], q[0], q[3], q[2]]
        for x in (cx - w * 0.28, cx + w * 0.28):
            mesh.cylinder('badge', (x, cy + hh - 0.018, z - 0.0015), 0.006, 0.004, axis='z', segments=8, smooth=False)
    mesh.face(q, mat, uvs=uv, out=(0, 0, s))


def plates(mesh, bvh):
    """front plate on the bumper's black face (a little to the right of centre), rear plate in the tail garnish"""
    W, H = 0.33, 0.165
    for cx, cy, s in ((-0.08, 0.400, 1), (0.0, 0.594, -1)):
        zs = []
        for dx in (-W / 2, 0.0, W / 2):
            for dy in (-H / 2, H / 2):
                h = K.hit(bvh, (cx + dx, cy + dy, s * 3.0), (0, 0, -s))
                if h is not None:
                    zs.append(h[0].z if hasattr(h[0], 'z') else h[0][2])
        z = (max(zs) if s > 0 else min(zs)) + s * 0.010
        plate(mesh, (cx, cy, z), W, H, s, (0, 1, 0, 1))


# ---------------------------------------------------------------- rear

# Rear layout measured on the rear-on photo r06 (scaled by the plate, heights from the bumper top) and checked on r08
# / q02: lenses 0.592-0.718 m from x 0.285 round the corner, split at mid height (bright red above, smoked red below);
# cells at x 0.43 / 0.51 (the clear reverse lamp in the lower part of the middle cell, a brighter red one above it);
# the outer cell from x 0.614 round the corner amber above, smoked below; the black garnish between the lamps carries
# TOYOTA (0.706 m) and the plate (centre 0.594 m).
# Lamp review 2026-11-10 (r08 / q02 traced and carried back onto the body, near and far lamps averaged: the two
# cameras' roll errors cancel): the lenses reach 3 cm lower, 0.562-0.716 (only a thin black edge between them and the
# bumper on the photos), and the split between the rows is at 65 % of the height (the upper, lettered row is the
# narrower one); the reverse lamp sits inside the lower row's middle cell with red round it.
# Set the assembly on its gasket 1.25 mm outboard and 1.75 mm lower. The area centre of the red
# faces (the game's light anchor) stays in place after cutting the reverse lamp out of them.
TAIL_Y = (0.56025, 0.71425)
TAIL_SPLIT = 0.65
TAIL_XIN = 0.28625
TAIL_XAMBER = 0.61525
TAIL_REV = (0.43325, 0.51425)


def tail(mesh, bvh):
    """The rear combination lamp. Work in distance along the sheet, including the amber corner. One
    continuous black carrier under separate moulded lenses. The reverse lamp has its own aperture,
    so none of the tail light's live faces sit behind the silver reflector."""
    y0, y1 = TAIL_Y
    ys = K.lerp(y0, y1, TAIL_SPLIT)
    patch(mesh, bvh, 'trim', (0.0, TAIL_XIN - 0.004), (BD.Y_RBUMP + 0.005, BD.Y_BAND - 0.006), 'z', side=-1, nu=5, nv=6,
          lift=0.006, uv=False)
    # Start of the rolled corner on the tail panel, at the height of the lamps (h4 to h6).
    corner = BD.HULL('h5', BD.Z_TAIL)[0]
    end = corner + BD.TAIL_R * math.radians(58)

    def point(s, y, lift):
        # Smooth up to the tangent at the seam, then keep the depth normal to the rounded corner.
        a = max(0, s - corner) / BD.TAIL_R
        x = min(s, corner) + (BD.TAIL_R + lift) * math.sin(a)
        z = BD.Z_TAIL + BD.TAIL_R * (1 - math.cos(a))
        return x, y, BD.tail_warp((x, y, z))[2] - lift * math.cos(a)

    def unit(mat, left, right, bottom, top):
        # Shared vertices across each crown and its rounded shoulders. The rim of every lens meets
        # the carrier, whose own return extends into the surrounding panel.
        w, h = right - left, top - bottom
        carrier = mat == 'trim'
        cols = [0, 0.0015, 0.004, w / 2, w - 0.004, w - 0.0015, w]
        if right > corner:
            cols = cols[:4] + [corner - left + i * 0.006 for i in range(6)] + cols[4:]
        rows = [0, 0.0015, 0.004, h / 2, h - 0.004, h - 0.0015, h]
        if h < 0.015:
            rows = [0, 0.0015, h / 2, h - 0.0015, h]
        grid, uvs = [], []
        for v in rows:
            line, tex = [], []
            for u in cols:
                dx, dy = min(u, w - u), min(v, h - v)
                # Pull the corners into a 4 mm radius in plan and ease the edge in section.
                q = math.hypot(max(0, 0.004 - dx), max(0, 0.004 - dy))
                k = max(0, q - 0.004) / max(q, 1e-6)
                s = left + u + math.copysign(k * max(0, 0.004 - dx), w / 2 - u)
                y = bottom + v + math.copysign(k * max(0, 0.004 - dy), h / 2 - v)
                crown = 16 * (u / w) * (1 - u / w) * (v / h) * (1 - v / h)
                d = min(dx, dy)
                if carrier:
                    lift = -0.002 if d < 0.001 else (0.003 if d < 0.003 else 0.004)
                else:
                    lift = (0.0036 if d < 0.001 else (0.006 if d < 0.003 else 0.0068)) + 0.002 * crown
                line.append(point(s, y, lift - 0.003 * k))
                if mat == 'taillight':
                    tex.append(((s - TAIL_XIN) / (TAIL_XAMBER - TAIL_XIN), (y - y0) / (y1 - y0)))
                else:
                    tex.append((u / w, v / h))
            grid.append(line)
            uvs.append(tex)
        mesh.grid(grid, mat, uvs=uvs, flip=True)

    unit('trim', TAIL_XIN - 0.008, end + 0.006, y0 - 0.010, y1 + 0.010)
    x0, x1 = TAIL_REV
    for bottom, top in ((y0, ys - 0.0025), (ys + 0.0025, y1)):
        unit('taillight', TAIL_XIN + 0.002, x0 - 0.005, bottom, top)
        unit('taillight', x1 + 0.003, TAIL_XAMBER, bottom, top)
        unit('lens_amber', TAIL_XAMBER + 0.005, end, bottom, top)
    unit('taillight', x0, x1, ys + 0.0025, y1)
    unit('taillight', x0, x1, y0, y0 + 0.025)
    unit('reverse', x0, x1, y0 + 0.027, ys - 0.012)
    unit('taillight', x0, x1, ys - 0.010, ys - 0.0025)


# ---------------------------------------------------------------- sides


STRIPE_Y = (0.585, 0.645)


def stripe(mesh, bvh):
    """the black side stripe above the two-tone line (a body-colour band between them, as on the GT-APEX), in the
    accent colour: along the doors between the arches and on the rear quarter behind the rear arch"""
    y0, y1 = STRIPE_Y
    ym = (y0 + y1) / 2
    gap = .274                        # tuck the upper corners under the flares, outside the cut
    for zf, zr in ((BD.ZF - gap, BD.ZR + gap), (BD.ZR - gap, BD.Z_TAIL + 0.13)):
        n = max(4, int(abs(zf - zr) / 0.05))
        path = [(1.2, ym, K.lerp(zf, zr, k / n)) for k in range(n + 1)]
        K.lay_strip(mesh, bvh, path, y1 - y0, 'accent', lift=0.0015, direction=(-1, 0, 0))


def _panel_map(materials):
    """A round corner for door, filler flap and hatch, and a square junction at
    the pop-up lids. Both paint colours use the same millimetre-scale profile."""
    import numpy as np
    import car_common as CC
    t = np.arange(256) + .5
    x, y = np.meshgrid(t, t)
    # 0.75 texel/mm leaves room for the wide roof triangles. The junction
    # uses 1 texel/mm. Place both far enough from (0, 0) to leave it white.
    u, v = (x - 96) / .75, (y - 180) / .75
    r = 16
    corner = abs(np.hypot(np.minimum(u - r, 0), np.minimum(v - r, 0)) - r)
    u, v = x - 88, y - 52
    joint = np.minimum(abs(v), np.hypot(u, np.minimum(v, 0)))
    d = np.where(y < 116, joint, corner)
    shade = .67 * np.exp(-(d / 1.80) ** 4) + .17 * np.exp(-(d / 3.26) ** 2)
    fade = np.where(y < 116, np.minimum(x, np.minimum(252 - x, 110 - y)),
                    np.minimum(250 - x, 250 - y))
    mask = 1 - shade * np.clip(fade * .1, 0, 1)
    image = CC.new_image('panel_seams', np.repeat(mask[..., None], 3, -1))
    for name in ('paint', 'accent'):
        nt = materials[name].node_tree
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = image
        base = nt.nodes['Principled BSDF'].inputs['Base Color']
        mul = nt.nodes.new('ShaderNodeMix')
        mul.data_type = 'RGBA'
        mul.blend_type = 'MULTIPLY'
        mul.inputs[0].default_value = 1
        mul.inputs[6].default_value = base.default_value
        nt.links.new(tex.outputs['Color'], mul.inputs[7])
        nt.links.new(mul.outputs[2], base)


def _panel_chart(obj, X, Y, Z):
    """Distances into a panel, in the body loft's frame before the front drop and fit."""
    a = abs(X)

    def leg(d):
        return d, .036

    if obj in ('popup_l_pod', 'popup_r_pod'):
        # The lid spans exactly the missing h7..h9 faces, even after folding.
        def lid(x, y, z):
            edge = BD.HULL('h7', z)[0] - x if a > .56 else x - .36
            return edge, z - BD.Z_LID, True
        return lid
    # Select by face centre, but interpolate the distances from its corners.
    if obj in ('hull', 'details') and a > .701 and -.612 < Z < .84 and .21 < Y < .932:
        # At the foot of the A-pillar the door gap meets the bonnet.
        # Address both on the same T as the pop-up lids. The outer half
        # of the bonnet gap used to vanish here.
        on_wing = obj == 'hull' and Z > BD.Z_COWL and Y > .80 and a < BD.HULL('h7', Z)[0]

        def door(x, y, z):
            if Z > .12:
                gap = .758 - .36 * max(0, y - .744) - z
                if on_wing:
                    return -gap, x - BD.HULL('h8', z)[0], True
            else:
                gap = z + .517 - .018 * (y - .26)
            return y - .262, gap
        return door
    if obj == 'hull' and X < -.702 and abs(Z + 1.78) < .13 and abs(Y - .775) < .115:
        def filler(x, y, z):
            return (.0675 - math.copysign(1, Z + 1.78) * (z + 1.78),
                    .0525 - math.copysign(1, Y - .775) * (y - .775))
        return filler
    if obj in ('hull', 'greenhouse') and Z < -.84 and Y > .736:
        if obj == 'greenhouse' and a > .690:
            return None
        def hatch(x, y, z):
            gap = .626 - x - .060 * (z + 1.92)
            if Z < -1.97:
                return gap, y - BD.Y_BAND - .002
            return -.881 - z - .015 * (1 - (x / .56) ** 2), gap
        return hatch
    if obj == 'hull' and Z > .69 and Y > .688:
        if Z < BD.Z_LID:
            if a > BD.HULL('h7', Z)[0]:
                return None
            if a > .36 and Z > 1.52:
                return lambda x, y, z: (BD.HULL('h8', z)[0] - x, BD.Z_LID - z, True)
            if a > .60:
                return lambda x, y, z: leg(BD.HULL('h8', z)[0] - x)
        elif a < .36:
            return lambda x, y, z: leg(.36 - x)
        elif a > .74:
            return lambda x, y, z: leg(BD.HULL('h7', z)[1] + BD.lid_lift(z) - y)
    return None


def gaps(body, materials):
    """Replace raised trim ribbons by a shared paint shadow. Work with the pods closed
    and address both the base metal and the separate stripe at the door openings."""
    import bpy
    _panel_map(materials)
    pods = [(o, o.rotation_euler.x) for o in body.children if o.name in ('popup_l', 'popup_r')]
    for hinge, _ in pods:
        hinge.rotation_euler.x = hinge['popupClosed']
    bpy.context.view_layer.update()
    for obj in body.children_recursive:
        if obj.type != 'MESH':
            continue
        mesh = obj.data
        slots = {i for i, m in enumerate(mesh.materials) if m.name in ('paint', 'accent')}
        if not slots:
            continue
        layer = mesh.uv_layers.active or mesh.uv_layers.new(name='UVMap', do_init=False)
        mat = obj.matrix_world
        for f in mesh.polygons:
            if f.material_index not in slots:
                continue
            for i in f.loop_indices:
                layer.data[i].uv = (0, 0)
            chart = _panel_chart(obj.name, *K.G(mat @ f.center))
            if not chart:
                continue
            coords = []
            for j in f.vertices:
                x, y, z = K.G(mat @ mesh.vertices[j].co)
                coords.append(chart(abs(x), y, z))
            us, vs = zip(*(p[:2] for p in coords))
            if len(coords[0]) == 3:
                # The T across the bonnet is square where it meets the lid opening.
                if min(vs) > .018:
                    coords = [(u, .036) for u in us]
                elif min(us) > .018 or max(us) < -.018:
                    coords = [(v, .036) for v in vs]
                else:
                    for i, (u, v, _) in zip(f.loop_indices, coords):
                        layer.data[i].uv = ((.088 + max(-.065, min(.15, u))) / .256,
                                            (.052 + min(.046, max(-.04, v))) / .256)
                    continue
            us, vs = zip(*coords)
            if max(us) < -.018 or max(vs) < -.018 or min(min(us), min(vs)) > .034:
                continue
            for i, (u, v) in zip(f.loop_indices, coords):
                if min(vs) > .026:
                    v = .048
                elif min(us) > .026:
                    u, v = v, .048
                layer.data[i].uv = ((.096 + .75 * max(-.12, min(.19, u))) / .256,
                                    (.180 + .75 * max(-.078, min(.078, v))) / .256)
        mesh.update()
    for hinge, angle in pods:
        hinge.rotation_euler.x = angle
    bpy.context.view_layer.update()


def handle(mesh, bvh):
    """door handle: a black pull in a shallow recess at the door's rear top"""
    z0, z1, y = -0.43, -0.31, 0.80
    patch(mesh, bvh, 'trim', (z0, z1), (y - 0.017, y + 0.017), 'x', side=1, nu=3, nv=1, lift=0.0015, uv=False)
    h = K.hit(bvh, (1.4, y, (z0 + z1) / 2), (-1, 0, 0))
    if h:
        x = h[0].x
        mesh.box('trim', x, x + 0.012, y - 0.006, y + 0.012, z0 + 0.008, z1 - 0.008, bevel=0.003, segments=1)


def mirror(mesh):
    """door mirror at the window's front lower corner: a black housing on a short arm, glass facing back"""
    # base on the door (triangle sail), arm, housing
    tri = [(0.935, 0.66), (0.935, 0.50), (1.035, 0.60)]
    outer = [(0.752 - 0.007 * (y - 0.935) / 0.1, y, z) for y, z in tri]
    inner = [(0.722, y, z) for y, z in tri]
    mesh.face(outer, 'trim', out=(1, 0, 0))
    mesh.face(inner, 'trim', out=(-1, 0, 0))
    for k in range(3):
        a, b = k, (k + 1) % 3
        mid = Vector(((tri[a][0] + tri[b][0]) / 2 - 0.98, 0, (tri[a][1] + tri[b][1]) / 2 - 0.59))
        mesh.face([outer[a], outer[b], inner[b], inner[a]], 'trim', out=(0, mid.x, mid.z), smooth=False)
    # r02 / n06: the head sits just above the belt at the window's front corner, ~0.155 m out, ~0.105 m tall
    w, h, d = 0.155, 0.105, 0.080
    cz = 0.565
    cx, cy = 0.870, BD.g_glass_bottom(cz)[1] + 0.018 + h / 2
    mesh.box('trim', 0.744, 0.80, cy - 0.032, cy - 0.002, 0.545, 0.585, bevel=0.006, segments=1)
    m = K.Mesh('mirror')
    m.box('trim', cx - w / 2, cx + w / 2, cy - h / 2, cy + h / 2, cz - d / 2, cz + d / 2, bevel=0.022, segments=3)
    # the housing leans back at the outer end
    m.warp(lambda p: (p[0], p[1], p[2] - 0.12 * (p[0] - 0.79) * (1 if p[2] > cz else 0.4)))
    mesh.merge(m)
    gz = cz - d / 2 - 0.0015 - 0.12 * (0.0)
    q = []
    for (sx, sy) in ((1, -1), (-1, -1), (-1, 1), (1, 1)):
        x = cx + sx * (w / 2 - 0.012)
        y = cy + sy * (h / 2 - 0.012)
        q.append((x, y, gz - 0.12 * (x - 0.79) * 0.4))
    mesh.face(q, 'chrome', out=(0, 0, -1))


# ---------------------------------------------------------------- glasshouse trim


def _surround(mesh, rows, side, first, last, half):
    """One continuous gasket from the centre around the side and back.
    At a corner both offsets apply, so the two legs share a mitre."""
    centre = len(rows) - 1
    profile = [[], [], [], []]

    front, rear = (.015, half) if first == 0 else (half, .015)

    def add(j, i):
        p = Vector(rows[j][i])
        fwd = (Vector(rows[j][i - 1]) - p).normalized() if i else (p - Vector(rows[j][i + 1])).normalized()
        aft = (Vector(rows[j][i + 1]) - p).normalized()
        out = (Vector(rows[j - 1][i]) - p).normalized()
        inside = (Vector(rows[j + 1][i]) - p).normalized() if j < centre else -out
        normal = (aft - fwd).cross(inside - out).normalized()
        for row, d, h in zip(profile, (-1, -.87, .87, 1), (-.001, .0025, .0025, -.001)):
            q = p + normal * h
            if i == first:
                q += (fwd if d < 0 else aft) * abs(d) * front
            if i == last:
                q += (aft if d < 0 else fwd) * abs(d) * rear
            if j == side:
                q += (out if d < 0 else inside) * abs(d) * half
            if j == centre:
                q.x = 0
            row.append(tuple(q))

    for j in range(centre, side, -1):
        add(j, first)
    for i in range(first, last + 1):
        add(side, i)
    for j in range(side + 1, centre + 1):
        add(j, last)
    mesh.grid(profile, 'trim')


def window_trim(mesh, bvh):
    """black frames: door window sash and quarter window surround, windscreen and hatch rubbers, belt mouldings"""
    rows, kinds, cols = BD.greenhouse_grid()
    j_g1, j_gq, j_g2 = kinds.index('g1'), kinds.index('gq'), kinds.index('g2')
    j_edge = kinds.index('edge')

    def strip(pts, w=0.022, lift=0.0018):
        K.lay_strip(mesh, bvh, pts, w, 'trim', lift=lift)
    # the door's black sash (gq → g2) is in the greenhouse; the drip rail along its top, knots 0..2
    seq = [i for i, c in enumerate(cols) if c[0] <= 1] + [i for i, c in enumerate(cols) if c[0] == 2][:1]
    strip([rows[j_g2][i] for i in seq], 0.012)
    # quarter window: the rubber along its top edge (the C-pillar's lower edge) to the tip, knots 3 → tip
    seq = [i for i, c in enumerate(cols) if c[0] == 3] + [i for i, c in enumerate(cols) if c[0] == 4][:1]
    strip([rows[j_gq][i] for i in seq], 0.014)
    # Follow both sides of the crease. A nearest-point tangent can lie
    # under the quarter glass and leave the belt moulding half as wide.
    belt = [[], [], []]
    for i in range(seq[-1] + 1):
        p = Vector(rows[j_g1][i])
        up = (Vector(rows[j_g2][i]) - p).normalized()
        down = (Vector(rows[0][i]) - p).normalized()
        n = Vector((up.y - down.y, down.x - up.x, 0)).normalized()
        # The 12 mm trim below the crease already covers the lower edge.
        for line, offset, h in zip(belt, (.008 * down, Vector(), .004 * up), (.001, .002, .001)):
            line.append(tuple(p + offset + h * n))
    mesh.grid(belt, 'trim')
    _surround(mesh, rows, j_edge, 0, BD.G_COUNTS[0], .011)
    start = sum(BD.G_COUNTS[:4])
    _surround(mesh, rows, j_edge + 1, start, start + BD.G_GLASS_END, .013)
    return rows, kinds, cols


def _skin_y(bvh, x, z):
    return K.hit(bvh, (x, 2, z), (0, -1, 0))[0].y


def cowl(mesh, bvh):
    """The cowl follows the curve where the windscreen meets the bonnet."""
    zc = BD.Z_COWL
    rows = [[], [], [], [], []]
    for k in range(9):
        x = .70 * k / 8
        # The centre of the bowed glass meets the bonnet further forward.
        bend = zc + .029 - .025 * (k / 8) ** 2
        for row, z, h in zip(rows, (zc + .071, zc + .069, bend, zc + .002, zc - .005),
                             (-.001, .002, .002, .002, -.001)):
            row.append((x, _skin_y(bvh, x, z) + h, z))
    mesh.grid(rows, 'trim')
    # Washer nozzle on the bonnet. The other comes from mirroring.
    x, z = .26, zc + .17
    y = BD.HULL('h9', z)[1] + .004
    mesh.box('trim', x - .012, x + .012, y - .004, y + .012, z - .012, z + .012, bevel=.004, segments=1)


def wipers(mesh, bvh):
    """Two blades parked towards +x. Build this pair *after* mirroring."""
    def bar(path):
        # Cross sections in the yz plane, seated on the curved glass.
        rows = [[], [], [], []]
        for x, z, base, top, foot, width in path:
            for row, (h, dz) in zip(rows, ((base, -foot), (base, foot), (top, width), (top, -width))):
                row.append((x, _skin_y(bvh, x, z + dz) + h, z + dz))
        mesh.grid(rows + rows[:1], 'trim')
        for i, side in ((0, -1), (-1, 1)):
            mesh.face([row[i] for row in rows], 'trim', out=(side, 0, 0), smooth=False)

    def blade(x):
        return BD.Z_COWL - .016 - .029 * (x / .67) ** 2 + .008 * x

    for px, cx, length in ((-.586, -.268, .46), (-.064, .258, .50)):
        pz = BD.Z_COWL + .035
        mesh.cylinder('trim', (px, _skin_y(bvh, px, pz) + .008, pz), .012, .024, axis='y', segments=8)
        bar([(x, blade(x), -.0005, .011 - .004 * ((x - cx) / (length / 2)) ** 2, .002, .005)
             for x in (cx + length * (k / 8 - .5) for k in range(9))])
        bar([(K.lerp(px, cx, t), K.lerp(pz, blade(cx), t ** 1.6), .009, .018, w, w)
             for t, w in ((0, .009), (.25, .008), (.5, .006), (.75, .005), (1, .005))])


EXHAUST = (0.44, 0.255)     # the tailpipe's x and y


def exhaust(mesh):
    """single tailpipe under the rear bumper, left side (as on the photos of RHD cars); the mesh name has 'exhaust'"""
    x, y = EXHAUST
    z0, z1 = BD.Z_RBUMP - 0.035, BD.Z_RBUMP + 0.35
    prof = [(z1, 0.022), (z0 + 0.03, 0.024), (z0, 0.0275), (z0 - 0.002, 0.024), (z0 + 0.04, 0.020)]
    m = K.Mesh('pipe')
    # lathe about x then turn onto z
    m.lathe([(a, r) for a, r in prof], 18, mats='chrome')
    m.warp(lambda p: (x + p[2], y + p[1], p[0]))
    mesh.merge(m)
    return (x, y, z0)


# ---------------------------------------------------------------- lettering (our own: Noto Sans CJK shapes)

FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
FONT_BLACK = '/usr/share/fonts/opentype/noto/NotoSansCJK-Black.ttc'    # the heavy badges (TRUENO, APEX)


def text_polys(text, spacing=1.0, extrude=0.0, font=None):
    """the text as polygons (font units, centred; extruded sides if extrude > 0): [[(u, v, w)]] and the cap height"""
    import bpy
    cu = bpy.data.curves.new('lettering', 'FONT')
    cu.body = text
    cu.font = bpy.data.fonts.load(font or FONT, check_existing=True)
    cu.size = 1.0
    cu.space_character = spacing
    cu.align_x = 'CENTER'
    cu.extrude = extrude
    cu.resolution_u = 3
    ob = bpy.data.objects.new('lettering', cu)
    bpy.context.scene.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    polys = [[tuple(me.vertices[i].co) for i in p.vertices] for p in me.polygons]
    ev.to_mesh_clear()
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    us = [p[0] for q in polys for p in q]
    vs = [p[1] for q in polys for p in q]
    cu_, cv = (min(us) + max(us)) / 2, (min(vs) + max(vs)) / 2
    polys = [[(p[0] - cu_, p[1] - cv, p[2]) for p in q] for q in polys]
    return polys, max(vs) - min(vs), max(us) - min(us)


def letters(mesh, text, centre, height, u_axis, normal, mat='chrome', spacing=1.0, depth=0.0025, font=None):
    """raised letters: cap height `height` m, centred at `centre` on a plane with the given normal; u_axis = reading
    direction"""
    polys, h, w = text_polys(text, spacing, extrude=0.5, font=font)
    s = height / h
    c, U, N = Vector(centre), Vector(u_axis).normalized(), Vector(normal).normalized()
    V = N.cross(U).normalized()
    for q in polys:
        pts = [tuple(c + U * (p[0] * s) + V * (p[1] * s) + N * ((p[2] + 0.5) * depth)) for p in q]
        # the font mesh's faces are oriented; the (U, V, N) frame is right-handed, so the order is kept
        mesh.face(pts, mat, smooth=False)
    return w * s


def _on_hatch(bvh, x, y, lift=0.0):
    """the hatch panel's surface point and normal at (x, y), seen from behind"""
    h = K.hit(bvh, (x, y, -3.0), (0, 0, 1))
    if h is None:
        return Vector((x, y, BD.Z_TAIL)), Vector((0, 0, -1))
    p, n = h
    n = -n if n.z > 0 else n
    return p + n * lift, n


def badges(mesh, bvh):
    """TOYOTA on the rear garnish; the hatch panel's lettering (r06: APEX / TWIN CAM 16 left, TRUENO right, ~0.79 m)
    and the hatch lock; all our own shapes in Noto Sans (asymmetric: built for both halves at once)"""
    y = 0.706
    h = K.hit(bvh, (0.0, y, -3.0), (0, 0, 1))
    z = (h[0].z if h else BD.Z_TAIL) - 0.007
    letters(mesh, 'TOYOTA', (0.0, y, z), 0.030, (-1, 0, 0), (0, 0, -1), mat='badge', spacing=1.15)
    # badges in a painted silver (the rim's material reads as the real satin chrome; polished chrome mirrors the
    # ground and goes dark), the big ones in the heavy weight like the real logos
    for text, x, yy, hgt, sp, fnt in (('TRUENO', -0.495, 0.792, 0.027, 1.12, FONT_BLACK),
                                      ('APEX', 0.530, 0.792, 0.026, 1.10, FONT_BLACK),
                                      ('TWIN CAM 16', 0.380, 0.789, 0.012, 1.05, FONT)):
        p, n = _on_hatch(bvh, x, yy, 0.0005)
        U = Vector((-1, 0, 0))
        U = (U - n * U.dot(n)).normalized()
        letters(mesh, text, tuple(p), hgt, tuple(U), tuple(n), mat='badge', spacing=sp, depth=0.0015, font=fnt)
    # TRUENO on a black plaque in the middle of the bumper grille (r04, n44: ~0.18 m wide)
    fpath, _ = BD.bumper_paths()
    zf = fpath[0][1] - 0.012
    yb = 0.531
    mesh.box('trim', -0.105, 0.105, yb - 0.02, yb + 0.02, zf - 0.02, zf + 0.004, bevel=0.002, segments=1)
    letters(mesh, 'TRUENO', (0.0, yb, zf + 0.0045), 0.026, (1, 0, 0), (0, 0, 1), mat='badge', spacing=1.12, depth=0.0015,
            font=FONT_BLACK)
    # the hatch lock: a chrome ring with a dark core
    p, n = _on_hatch(bvh, 0.0, 0.866)
    mesh.cylinder('chrome', tuple(p + n * 0.003), 0.0135, 0.008, axis='z', segments=14)
    mesh.cylinder('trim', tuple(p + n * 0.0075), 0.007, 0.002, axis='z', segments=10)

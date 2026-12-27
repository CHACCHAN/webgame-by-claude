"""Pressed roof panels in the train frame. All secondary dimensions in metres are estimates.
See fitdata/tobu/ref/list.json. Keep the continuous skin of these cars, especially the A-train
aluminium shoulders. Their body models already include the drip lip at 3.34 m.
"""
import math

import roof_n1000 as RN


def strip(mm, mat, lo, hi, ref):
    """Two lines of a folded sheet. Keep edges sharp and orient each panel independently."""
    a = [mm.v(p) for p in lo]
    b = [mm.v(p) for p in hi]
    for i in range(1, len(a)):
        mm.face([a[i-1], a[i], b[i], b[i-1]], mat, ref=ref)


def shell(mm, mat, y, xs, z0, z1, bottom):
    """Barrel between two upright end plates. No lower fan of triangles across the roof."""
    lines = [[(x, y(x), z) for x in xs] for z in (z0, z1)]
    ref = (0, bottom, (z0+z1)/2)
    strip(mm, mat, *lines, ref)
    for x in (xs[0], xs[-1]):
        strip(mm, mat, [(x, bottom, z0), (x, bottom, z1)],
              [(x, y(x), z0), (x, y(x), z1)], ref)
    for line in lines:
        strip(mm, mat, line, [(x, bottom, z) for x, _, z in line], ref)


def ribbon(mm, mat, y, xs, z0, z1, lift):
    """Skin following the crown. Pass the same stations as the parent panel."""
    strip(mm, mat, [(x, y(x)+lift, z0) for x in xs],
          [(x, y(x)+lift, z1) for x in xs], (0, 0, z0))


def slot(mm, mat, x, y, z, w, h):
    """A short punched slot on a vertical side. w along the car, h up."""
    r = min(h*.35, w*.20)
    corners = [(-w/2+r, -h/2), (w/2-r, -h/2), (w/2, -h/2+r), (w/2, h/2-r),
               (w/2-r, h/2), (-w/2+r, h/2), (-w/2, h/2-r), (-w/2, -h/2+r)]
    mm.face([mm.v((x, y+dy, z+dz)) for dz, dy in corners], mat, ref=(0, y, z))


def edges(mm, kind, skin, ac, metal, dark, cab_join, lip):
    """Open rain channel just above the existing drip lip, end flashing and cab joint.
    Stop at the start of the car-end radius. Bellows on a Tobu only surround the doorway.
    """
    z0, z1 = -9.683, cab_join if kind == 'cab' else 9.683
    for side in (-1, 1):
        x = (1.385 + lip) * side
        # Two folded edges and the floor of the channel, open towards the sky.
        profile = [(1.382, 3.365), (1.385+lip, 3.365), (1.385+lip, 3.394),
                   (1.381+lip, 3.394), (1.381+lip, 3.371), (1.381, 3.371)]
        for i, (a, b) in enumerate(zip(profile, profile[1:])):
            ref = (x - side*.002, 3.369 if i else 3.38, 0)
            strip(mm, (skin, skin, ac, metal, dark)[i],
                  [(side*u, v, z0) for u, v in (a, b)],
                  [(side*u, v, z1) for u, v in (a, b)], ref)
        # Cap the folded return at the two ends.
        for z in (z0, z1):
            mm.face([mm.v((side*u, v, z)) for u, v in profile], skin, ref=(x, 3.36, 0))
    # Use the actual body vertices across the shoulder. A chord between widely
    # spaced samples would disappear into the round sheet.
    xs = sorted({s*x for x, y in RN._PROFILE if y > 3.379 for s in (-1, 1)})
    y = RN.roof_profile_y
    for z, sign in ((z0, 1), (z1, -1)):
        ribbon(mm, metal, y, xs, z, z+sign*.014, .003)
        ribbon(mm, skin, y, xs, z+sign*.014, z+sign*.048, .006)
        ribbon(mm, metal, y, xs, z+sign*.048, z+sign*.054, .003)
        strip(mm, skin, [(x, y(x)+.002, z+sign*.014) for x in xs],
              [(x, y(x)+.006, z+sign*.014) for x in xs], (0, 3.4, 0))


def barrel(width, top, drop):
    """Return stations and the exact piecewise linear surface used by the grilles."""
    xs = [width*i/12 for i in range(-12, 13)]

    def height(i):
        return top - drop*(i/12)**2

    def y(x):
        q = min(abs(x)*12/width, 12)
        i = math.floor(q)
        return height(i) + (height(i+1)-height(i))*(q-i)
    return xs, y


def subspan(xs, a, b):
    return [a] + [x for x in xs if a+1e-6 < x < b-1e-6] + [b]


def radio(mm, ac, metal, z):
    """Short train radio on a round mounting, 31607 and 51001 viewed from above."""
    h = RN.roof_profile_y(0)
    RN.lathe(mm, metal, (0, h-.006, z), (0, 1, 0),
             [(.126, 0), (.126, .019), (.108, .028), (.101, .094), (.098, .099), (0, .099)],
             seg=20, cap0=False)
    RN.cyl(mm, ac, (0, h+.093, z), (0, h+.112, z), .073, seg=16, caps=(False, True))
    for s in (-1, 1):
        RN.cyl(mm, metal, (s*.054, h+.11, z), (s*.054, h+.126, z), .012, seg=6)
    # Tapered post and the flag turned back towards the air conditioner.
    prof = [(.047, .105), (.037, .314), (.024, .332), (-.162, .332),
            (-.174, .322), (-.167, .281), (-.039, .265), (-.048, .105)]
    faces = [[(x, h+y, z+u) for u, y in prof] for x in (-.024, .024)]
    for side in faces:
        mm.face([mm.v(p) for p in side], ac, ref=(0, h+.17, z))
    for i in range(len(prof)-1):
        # Use a point inside the horizontal flange for its underside.
        centre = (0, h+.299, z-.06) if 2 <= i <= 5 else (0, h+.16, z)
        strip(mm, ac, faces[0][i:i+2], faces[1][i:i+2], centre)


def end_flashing(mm, mat, kind, height):
    """Folded weather cap at a gangway end. The lower edge meets the body."""
    xs = sorted({s*x for x, h in RN._PROFILE if h > 3.49 for s in (-1, 1)})
    y = RN.roof_profile_y
    for s in ((-1,) if kind == 'cab' else (-1, 1)):
        for z, ref in ((9.686, 9.705), (9.705, 9.686)):
            strip(mm, mat, [(x, y(x)-.015, s*z) for x in xs],
                  [(x, y(x)+height, s*z) for x in xs], (0, 3.5, s*ref))
        ribbon(mm, mat, y, xs, s*9.686, s*9.705, height)


def fan(mm, mats, y, xs, z, radius, style):
    """Guard and impeller in a round well cut through the curved deck.
    The matching outer rectangle replaces a piece of the barrel on each side of the centre line.
    Each radial segment starts at a vertex of the surrounding deck.
    """
    AC, METAL, DARK = mats
    punched = style == '30000'
    margin = 6 if punched else 4
    right = xs[-margin-1]
    quarter = xs[margin:-margin-1]
    edge = [(x, -right) for x in quarter]
    edge += [(right, x) for x in quarter]
    edge += [(-x, right) for x in quarter]
    edge += [(-right, -x) for x in quarter]
    floor = y(0)-(.155 if punched else .173)

    def ring(r, lift, base=False):
        line = []
        for x, u in edge:
            k = r/math.hypot(x, u)
            line.append((x*k, floor if base else y(x*k)+lift, z+u*k))
        return line+[line[0]]

    prev = [(x, y(x), z+u) for x, u in edge+[edge[0]]]
    for r, h, mat in ((radius+.016, 0, AC), (radius+.009, .006, AC),
                      (radius, .006, AC), (radius-.005, -.004, METAL)):
        cur = ring(r, h)
        strip(mm, mat, prev, cur, (0, floor-.4, z))
        prev = cur
    bottom = ring(radius-.005, 0, True)
    # A well's inside faces point to the shaft, not out of the cabinet.
    for i, (a, b) in enumerate(zip(prev, prev[1:])):
        mm.face([mm.v(v) for v in (a, b, bottom[i+1], bottom[i])], AC,
                ref=(2*a[0], floor, z+2*(a[2]-z)))
    RN.disc(mm, DARK, (0, floor, z), (0, 1, 0), radius, seg=64)
    for k in range(7):
        angle = 2*math.pi*k/7
        blade = [(.14, 0, .05), (.77, .23, .075), (.94, .14, .068),
                 (.94, -.23, .041), (.71, -.41, .027), (.14, -.47, .034)]
        vs = [mm.v((radius*r*math.cos(angle+a), floor+h, z+radius*r*math.sin(angle+a)))
              for r, a, h in blade]
        for i in range(1, len(vs)-1):
            mm.face([vs[0], vs[i], vs[i+1]], 'tu_light', ref=(0, floor-.5, z))
    RN.lathe(mm, AC, (0, floor, z), (0, 1, 0),
             [(.094, 0), (.094, .091), (.074, .107), (0, .11)], seg=20, cap0=False)
    if punched:
        # Stamped slits stop at an uncut cross. The slot ends step around the
        # circular cutout on 31607, distinct from the welded wire guard of 51001.
        for i in range(-16, 17):
            x = radius*i/16.5
            half = math.sqrt(radius**2-x**2)
            RN.beam(mm, AC, (x, y(x), z-half), (x, y(x), z+half),
                    .026 if i == 0 else .005, .006, caps=False)
        ribbon(mm, AC, y, subspan(xs, -radius, radius), z-.011, z+.011, .004)
        return
    # Pressed ribs carry a darker fine mesh. In chase, the wires are only
    # a fraction of a pixel across. A bright wire against the black well
    # flickers, so keep the bright finish on the supporting frame alone.
    for k in range(-19, 20):
        x = k*radius/20
        half = math.sqrt(radius**2-x**2)
        rib = style != '50000' and k % 7 == 0
        h = y(x)+(.001 if rib else -.006)
        RN.beam(mm, AC if rib else 'tu_light', (x, h, z-half), (x, h, z+half),
                .022 if rib else .006, .008 if rib else .005, caps=False)
    for k in range(-15, 16):
        u = k*radius/16
        half = math.sqrt(radius**2-u**2)
        xx = subspan(xs, -half, half)
        rib = style != '50000' and k % 6 == 0
        width = .017 if rib else .003
        ribbon(mm, AC if rib else METAL, y, xx, z+u-width, z+u+width, .006 if rib else -.003)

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

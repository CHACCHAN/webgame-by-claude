"""
E5 series underfloor: what shows between and below the full-length skirts. The skirts (the body's lower side, down
to ≈ 0.13 m near the front bogie) hide nearly all the equipment from the side, so this is the equipment's underside and
ends as a low camera sees them, the snow plough under the nose, and the bar couplers at the gangway ends.

Figures: skirt bottom ≈ 0.30 m (side photos, see e5_shape); the plough: head-on and 3/4 photos ("E5系 U19編成",
the Omiya 3/4 views): a light grey blade ≈ 2.8 m wide under the coupler cover. Tip ≈ 1.3 m back,
lower edge ≈ 0.08 m above the rail (projected outline estimates, fitdata/e5). Equipment boxes, couplers: our own estimates (Shinkansen bar couplers between cars, the
coupler face at ±12.5).
"""
import math

import train_kit as K  # noqa: F401
import roof_n1000 as RN
import e5_shape as S

P = 'e5_'


def add_materials(m):
    m.add(P + 'equip', '#3c3e41', metallic=0.2, roughness=0.65)
    m.add(P + 'plough', '#a3a5a9', metallic=0.3, roughness=0.55)
    m.add(P + 'coupler', '#55585b', metallic=0.5, roughness=0.5)


def _equipment(mm, z0, z1):
    """boxes hanging from the floor (y 1.0) between the skirts, with gaps between them"""
    y_top = 1.0
    zs = [z0]
    rng = [2.3, 1.6, 2.8, 1.9, 2.4, 1.5, 2.6]
    k = 0
    while zs[-1] < z1 - 1.0:
        zs.append(min(z1, zs[-1] + rng[k % len(rng)]))
        k += 1
    for k, (a, b) in enumerate(zip(zs, zs[1:])):
        depth = 0.42 + 0.12 * ((k * 7) % 3) / 2
        hw = 1.05 if k % 2 == 0 else 0.85
        RN.box(mm, P + 'equip', -hw, hw, y_top - depth, y_top - 0.001, a + 0.12, b - 0.12, skip=('+y',))
    # the main air pipe and cable ducts along the car, under the floor's edges
    for x in (-1.25, 1.25):
        RN.cyl(mm, P + 'coupler', (x, 0.88, z0), (x, 0.88, z1), 0.035, seg=6, caps=(False, False))


def _coupler(mm, sign):
    """a bar coupler between the cars, from the draft gear under the floor to its face at the coupler line"""
    zf = sign * S.COUPLER
    zi = sign * (S.END - 0.9)
    y = 0.98
    RN.box(mm, P + 'coupler', -0.22, 0.22, y - 0.14, y + 0.12, min(zi, zi + sign * 0.5), max(zi, zi + sign * 0.5))
    RN.box(mm, P + 'coupler', -0.08, 0.08, y - 0.07, y + 0.07, min(zi + sign * 0.5, zf - sign * 0.06),
           max(zi + sign * 0.5, zf - sign * 0.06))
    RN.box(mm, P + 'coupler', -0.20, 0.20, y - 0.15, y + 0.15, min(zf, zf - sign * 0.06), max(zf, zf - sign * 0.06))


def _plough(mm):
    """Swept pilot with a rounded lip and two sets of four counterbores (02, 03, 10)."""
    for side in (-1, 1):
        def vertex(x, y, offset=0.):
            return mm.v((side*x, y, S.NOSE_TIP - S.blade(x, y) - offset))

        def line(x):
            foot = .077 + .033 * x
            return [vertex(x, y, t) for y, t in (
                (foot, .070), (foot, .012), (foot+.012, .0), (.134, .0),
                (.235, .0), (.27 + .18 * max(0., 1-(x/.36)**2), .0),
                (.31 + .18 * max(0., 1-(x/.36)**2), .065), (.24, .115))]

        def join(a, b, ref, skip=False):
            for k in range(len(a)):
                if skip and k == 3:
                    continue
                j = (k+1) % len(a)
                mm.face([a[k], b[k], b[j], a[j]], P + ('plough' if k < 6 else 'equip'),
                        smooth=k in (2, 3, 4), ref=ref)

        xs = [0., .10, .20, .30, .43, .54] + [.62 + .105*i for i in range(5)] + [1.12, 1.22, 1.32, 1.395]
        lines = [line(x) for x in xs]
        for k, (a, b) in enumerate(zip(lines, lines[1:])):
            x = (xs[k]+xs[k+1]) * .5
            ref = (side*x, .18, S.NOSE_TIP - S.blade(x, .18) - .05)
            bore = 6 <= k < 10
            join(a, b, ref, skip=bore)
            if not bore:
                continue
            # Quad corners and midpoints join the circular mouth to the blade.
            border = [b[3], vertex(x, .134), a[3], vertex(xs[k], .1845),
                      a[4], vertex(x, .235), b[4], vertex(xs[k+1], .1845)]
            rings = [border]
            for radius, inset in ((.031, 0.), (.027, .006), (.026, .048)):
                rings.append([vertex(x + radius*math.cos(t), .1845 + radius*math.sin(t), inset)
                              for t in ((-1-i)*math.pi/4 for i in range(8))])
            for j, (outer, inner) in enumerate(zip(rings, rings[1:])):
                for i in range(8):
                    # Ring angles decrease on the positive half. Reverse there for forward faces.
                    mm.face([outer[i-1], outer[i], inner[i], inner[i-1]][::-side],
                            P + ('plough' if j < 2 else 'equip'), smooth=j != 1, ref=ref if j == 0 else None)
            mm.face(rings[-1], P + 'dark', ref=(ref[0], .18, ref[2]-.06))
        mm.face(lines[-1], P + 'equip', ref=ref)


def underfloor(gear, kind):
    mm = RN._Mesh(gear)
    cab = kind in ('e523', 'e514')
    z0 = -S.BOGIE_Z + 1.75
    z1 = S.BOGIE_Z - 1.75
    _equipment(mm, z0, z1)
    _coupler(mm, -1)
    if cab:
        _plough(mm)
    else:
        _coupler(mm, 1)
    return mm.tris

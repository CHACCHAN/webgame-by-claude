"""Tobu central air conditioning. Photo index and assumptions in fitdata/tobu/.
The 50000 ventilator, the punched sides of 81505 and the fan cover in the 90000 technical presentation
use separate layouts. Keep the cab and single-arm equipment in the car frame.
"""
import math

import roof_n1000 as RN
import tobu_roof_details as D

AC = 'tmr_ac'
DARK = 'tmr_dark'
METAL = 'tmr_metal'

MATERIALS = [
    (AC, '#c2c5c8', 0.65, 0.38),
    (DARK, '#17181a', 0.0, 0.72),
    (METAL, '#4d5156', 0.6, 0.45),
]


def add_materials(m):
    for name, colour, metallic, roughness in MATERIALS:
        if name not in m.mats:
            m.add(name, colour, metallic=metallic, roughness=roughness)
    RN.add_materials(m)
    return 0


def set_roof_profile(half):
    RN.set_roof_profile(half)


def roof_y(x):
    return RN.roof_profile_y(x)


def _tris(part):
    return sum(len(f.verts) - 2 for f in part.bm.faces)


# Half-width, half-length, crown over rail and fall to the shoulder.
# Only the crown comes from the series specifications (fitdata/tobu).
# The 81505 side is low relative to the crown. Keep its measured top edge.
CASES = {'50000': (.96, 2.32, 4.050, .194),
         '80000': (.98, 2.38, 4.065, .256),
         '90000': (.98, 2.38, 4.1083, .195)}


def _fan(mm, y, xs, z, radius):
    """Guard and impeller in a round well cut through the curved deck.
    The matching outer rectangle replaces a piece of the barrel between x=±8/12 w.
    Each radial segment starts at a vertex of the surrounding deck.
    """
    right = xs[-5]
    edge = [(x, -right) for x in xs[4:-5]]
    edge += [(right, x) for x in xs[4:-5]]
    edge += [(-x, right) for x in xs[4:-5]]
    edge += [(-right, -x) for x in xs[4:-5]]
    floor = y(0)-.173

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
        D.strip(mm, mat, prev, cur, (0, floor-.4, z))
        prev = cur
    bottom = ring(radius-.005, 0, True)
    # A well's inside faces point to the shaft, not out of the cabinet.
    for i, (a, b) in enumerate(zip(prev, prev[1:])):
        mm.face([mm.v(v) for v in (a, b, bottom[i+1], bottom[i])], METAL,
                ref=(2*a[0], floor, z+2*(a[2]-z)))
    RN.disc(mm, DARK, (0, floor, z), (0, 1, 0), radius, seg=64)
    for k in range(7):
        angle = 2*math.pi*k/7
        blade = [(.14, 0, .05), (.77, .23, .075), (.94, .14, .068),
                 (.94, -.23, .041), (.71, -.41, .027), (.14, -.47, .034)]
        vs = [mm.v((radius*r*math.cos(angle+a), floor+h, z+radius*r*math.sin(angle+a)))
              for r, a, h in blade]
        for i in range(1, len(vs)-1):
            mm.face([vs[0], vs[i], vs[i+1]], METAL, ref=(0, floor-.5, z))
    RN.lathe(mm, METAL, (0, floor, z), (0, 1, 0),
             [(.094, 0), (.094, .091), (.074, .107), (0, .11)], seg=20, cap0=False)
    # Pressed ribs carry a darker fine mesh. In chase, the wires are only
    # a fraction of a pixel across. A bright wire against the black well
    # flickers, so keep the bright finish on the supporting frame alone.
    for k in range(-19, 20):
        x = k*radius/20
        half = math.sqrt(radius**2-x**2)
        rib = k % 7 == 0
        h = y(x)+(.001 if rib else -.006)
        RN.beam(mm, AC if rib else METAL, (x, h, z-half), (x, h, z+half),
                .026 if rib else .006, .008 if rib else .005, caps=False)
    for k in range(-15, 16):
        u = k*radius/16
        half = math.sqrt(radius**2-u**2)
        xx = D.subspan(xs, -half, half)
        rib = k % 6 == 0
        width = .017 if rib else .003
        D.ribbon(mm, AC if rib else METAL, y, xx, z+u-width, z+u+width, .006 if rib else -.003)


def _side(mm, style, s, w, length, top, base):
    x = s*w
    for end in (-1, 1):
        if style == '50000':
            # 51003, and the close side view of car 3: tall bank at the end,
            # then three shorter rows and a small rectangular inspection plate.
            for j in range(3):
                for i in range(6):
                    D.slot(mm, DARK, x+s*.003, top-.027-i*.029, end*(length-.11-.133*j), .105, .015)
            for j in range(9):
                for i in range(3):
                    D.slot(mm, DARK, x+s*.003, top-.03-i*.029, end*(1.31-j*.073), .061, .016)
            RN.box(mm, AC, *sorted((x, x+s*.009)), base+.012, base+.116,
                   *sorted((end*.39, end*.60)), skip=('-x' if s > 0 else '+x',))
        else:
            rows = 4 if style == '80000' else 5
            for i in range(rows):
                for j in range(21-i%2):
                    z = (.76 if style == '80000' else .59) + (j+.5*(i%2))*.069
                    D.slot(mm, DARK, x+s*.003, top-.029-i*.028, end*z, .050, .017)
        catch = .625 if style == '80000' else .425
        for a in (catch, length-.071):
            z = end*a
            RN.box(mm, METAL, *sorted((x, x+s*.003)), base, top, z-.004, z+.004)
            for h in (base+.037, top-.022):
                RN.cyl(mm, AC, (x, h, z-.025), (x+s*.008, h, z-.025), .01,
                       seg=6, caps=(False, True))
        # Catch folded down over the bottom flange.
        z = end*(catch+.04)
        RN.box(mm, METAL, *sorted((x, x+s*.016)), base+.012, base+.079, z-.026, z+.026)
        RN.box(mm, AC, *sorted((x+s*.016, x+s*.024)), base+.017, base+.067, z-.02, z+.02)


def _central_ac(mm, style):
    w, length, top, drop = CASES[style]
    xs, y = D.barrel(w, top-.009, drop)  # allow for the standing seam
    base = roof_y(w)+.02
    # The plinth and lower edges follow the car's own roof radius.
    D.shell(mm, METAL, lambda x: roof_y(x)+.045, xs[1:-1], -length+.04, length-.04, base-.05)
    for s in (-1, 1):
        x = s*w
        D.strip(mm, AC, [(x, h, -length) for h in (base, y(w))],
                [(x, h, length) for h in (base, y(w))], (0, base, 0))
        RN.box(mm, AC, *sorted((x-s*.028, x+s*.014)), base, base+.021, -length, length)
        _side(mm, style, s, w, length, y(w), base)
        z = s*length
        D.strip(mm, AC, [(u, roof_y(u)+.02, z) for u in xs],
                [(u, y(u), z) for u in xs], (0, base, 0))
        for u in (-.78, -.38, 0, .38, .78):
            h = roof_y(u)+.066
            RN.cyl(mm, METAL, (u, h, z), (u, h, z+s*.008), .011, seg=8, caps=(False, True))
        # Flange at the end plate, plus the join of the two service panels.
        for at in (length-.185, .075):
            ze = s*at
            # The upstand shades the joint at low angles.
            D.ribbon(mm, METAL, y, xs, ze-.010, ze+.010, .004)
            D.strip(mm, METAL, [(x, y(x), ze+.010) for x in xs],
                    [(x, y(x)+.009, ze+.010) for x in xs], (0, base, ze+.03))
            D.ribbon(mm, AC, y, xs, ze+.010, ze+.033, .009)
            for x in (-.88, -.51, .51, .88):
                RN.cyl(mm, METAL, (x, y(x)-.002, ze+.021), (x, y(x)+.014, ze+.021),
                       .010, seg=8, caps=(False, True))
        # Rolled lower edge on the service cover and its two catches.
        for at in (-.147, .147):
            x = s*(w-.022)
            xx = D.subspan(xs, *sorted((x-.022, x+.022)))
            D.ribbon(mm, METAL, y, xx, at-.038, at+.038, .003)
            RN.cyl(mm, AC, (x, y(x)+.007, at-.028), (x, y(x)+.007, at+.028), .011, seg=8)
        RN.box(mm, AC, *sorted((s*(w-.005), s*(w+.012))), y(w)-.012, y(w)+.006,
               -length+.013, length-.013)
        # Two continuous outer shoulders beside the centre strip.
        D.ribbon(mm, AC, y, xs[:5] if s < 0 else xs[-5:], -length, length, 0)
    # 90000: one visible opening, four banks of eight shoulder louvres beside it
    # and an unbroken cover on the other side of the centre seam (Tobu slide 27).
    # The top layouts of 50000/80000 are estimates; their sides are documented.
    middle = xs[4:-4]
    span = middle[-1]
    fans = [1.13] if style == '90000' else [-1.13, 1.13]
    start = -length
    for z in fans:
        D.ribbon(mm, AC, y, middle, start, z-span, 0)
        _fan(mm, y, xs, z, .626 if style == '90000' else .455)
        start = z+span
        for side in (-1, 1):
            for i in range(8):
                x = side*(.68+i*.038)
                xx = D.subspan(xs, x-.011, x+.011)
                for j in range(4):
                    za = z-.94+j*.477
                    D.ribbon(mm, METAL, y, xx, za, za+.435, .004)
                    # Bright turned lip on the uphill edge.
                    u = x-side*.013
                    D.strip(mm, AC, [(u, y(u)+.001, a) for a in (za, za+.435)],
                            [(u+side*.005, y(u)+.009, a) for a in (za, za+.435)], (0, base, z))
    D.ribbon(mm, AC, y, middle, start, length, 0)


def _ventilator(mm):
    """Twin-bank ventilator on the first 50000 set, cooler.jpg (estimate)."""
    z = -4.52
    xs, y = D.barrel(.61, 3.991, .045)
    base = roof_y(.61)-.01
    D.shell(mm, AC, y, xs, z-.415, z+.415, base)
    for side in (-1, 1):
        x = side*.61
        for dz in (-.186, .186):
            for i in range(6):
                h = y(.61)-.045-(5-i)*.044
                D.slot(mm, DARK, x+side*.003, h, z+dz, .32, .021)
                RN.box(mm, AC, *sorted((x, x+side*.023)), h+.006, h+.014, z+dz-.16, z+dz+.16)


def _end_cover(mm):
    """Tapered cover at the non-driving end of the 50000 cab car, cooler.jpg."""
    foot = roof_y(.40)-.01
    profile = [(-9.00, foot), (-8.89, 3.789), (-8.84, 3.803),
               (-7.61, 3.803), (-7.56, 3.79), (-7.44, foot)]
    for s in (-1, 1):
        mm.face([mm.v((s*.40, h, z)) for z, h in profile], AC, ref=(0, 3.71, -8.3))
        for z in (-8.82, -8.24, -7.6):
            RN.box(mm, METAL, *sorted((s*.40, s*.42)), foot, foot+.078, z-.016, z+.016)
    D.strip(mm, AC, [(-.4, h, z) for z, h in profile], [(.4, h, z) for z, h in profile],
            (0, 3.69, -8.27))


def roof(part, kind, style='50000'):
    n0 = _tris(part)
    mm = RN._Mesh(part)
    join = {'50000': 9.36, '80000': 9.20, '90000': 9.16}[style]
    D.edges(mm, kind, 't'+style[0]+'_roof', AC, METAL, DARK, join, .010)
    first = len(mm.bm.verts)
    _central_ac(mm, style)
    # Move only the complete unit, after its faces have been oriented locally.
    # Blender Y points towards the tail. Ray estimates for the cab cars only.
    if kind == 'cab' and style != '90000':
        dz = -.78 if style == '50000' else .82
        mm.bm.verts.ensure_lookup_table()
        for i in range(first, len(mm.bm.verts)):
            mm.bm.verts[i].co.y -= dz
    if style == '50000':
        _ventilator(mm)
        if kind == 'cab':
            _end_cover(mm)

    if kind == 'cab':
        # Train radio antenna & signal flare post matching real photos
        if style == '90000':
            # Tobu 90000 (01.jpg / 02.jpg): centered white-grey cylindrical antenna + small dark mast + left white cap
            ya = roof_y(0.0)
            RN.cyl(mm, AC, (0.0, ya - 0.02, 8.20), (0.0, ya + 0.34, 8.20), 0.068, seg=14)
            RN.cyl(mm, AC, (-0.72, roof_y(0.72) - 0.02, 8.55), (-0.72, roof_y(0.72) + 0.22, 8.55), 0.055, seg=12)
            RN.cyl(mm, DARK, (0.35, roof_y(0.35) - 0.02, 7.65), (0.35, roof_y(0.35) + 0.28, 7.65), 0.032, seg=10)
        elif style == '80000':
            # Tobu 80000 (02.jpg / 03.jpg): sleek low-profile antenna pod + signal flare
            ya = roof_y(0.0)
            RN.cyl(mm, AC, (0.0, ya - 0.02, 8.15), (0.0, ya + 0.26, 8.15), 0.065, seg=14)
            RN.cyl(mm, DARK, (-0.52, roof_y(0.52) - 0.02, 7.80), (-0.52, roof_y(0.52) + 0.24, 7.80), 0.030, seg=10)
        else:
            # Tobu 50000 (03.jpg / 04.jpg): inverted-L radio antenna near center-right + cylindrical flare left
            ya = roof_y(0.10)
            RN.box(mm, AC, 0.02, 0.14, ya - 0.02, ya + 0.32, 8.35, 8.43)
            RN.box(mm, AC, 0.02, 0.14, ya + 0.25, ya + 0.32, 8.25, 8.48)
            RN.cyl(mm, DARK, (-0.55, roof_y(0.55) - 0.02, 7.90), (-0.55, roof_y(0.55) + 0.26, 7.90), 0.036, seg=10)
    else:
        # Middle M car: single-arm pantograph at rear end (-7.60, knee -1) + HV gear
        save = RN.P_SHAFT_Y, RN.P_LOWERED
        # Lengthen the bearing blocks to the original pivot. Keep the moving
        # pantograph, its link angles and the 5 m contact strips in place.
        RN.P_SHAFT_Y = 3.895
        RN.P_LOWERED = 4.080
        try:
            RN.pantograph(part, -7.60, height=5.0, knee=-1)
            RN.pantograph_gear(part, -7.60, knee=-1, side=-1, z_end=-9.75, z_mid=0.0)
        finally:
            RN.P_SHAFT_Y, RN.P_LOWERED = save
    return _tris(part) - n0

"""Folded E233 pilot and end beam. Stations read in fitdata/e233/survey.py.
The returns, support sections and wall thickness are estimates. The long
slots are through holes at both outer ends of the short consist. The notch
for the small box above them changes sides between cars.
"""
import math

import e231_coupler as CP
from e233_cab import interp, sheet, strip

WHITE, DARK = 'e3_skirt_white', 'e3_skirt_dark'
THICK = .019
TOP = .637
NOTCH = (.904, 1.034, .590)
# longitudinal position of the straight face at each bend, and the
# rotary press return on the bottom. Height is above the top of rail.
CURVE = ((0, 9.984), (.366, 9.938), (.52, 9.83), (.703, 9.802),
         (.797, 9.782), (1.056, 9.704), (1.139, 9.666), (1.203, 9.612),
         (1.252, 9.528), (1.284, 9.418), (1.305, 9.229), (1.312, 9.128))
# The lower centre point is seen on the silhouette, above the
# very bottom of the return when viewed from a high station.
FOLD = ((.157, -.049), (.166, -.036), (.180, -.023), (.197, -.012),
        (.219, -.005), (.242, -.001), (.270, 0.), (.305, 0.))
OUTER = [x for x, z in CURVE if x >= 1.056]


def surface(s, x, y, inset=0):
    # The wing ends turn back under the car far more sharply than
    # the slotted area. Avoid folding the inner sheet over at that bend.
    u = max(0., (x-1.056)/(1.312-1.056))
    tip = max(0., (.295-y)/.138)
    dx = (.128*tip + .027*(TOP-y))*u + inset*u
    z = interp(CURVE, x) + interp(FOLD, y)
    return (s*(x-dx), y, z-inset*(1.-u*.87))


def build(part, flip):
    for s in (-1, 1):
        notch = s == (-1 if flip else 1)

        def p(x, y, t=0):
            return surface(s, x, y, t)

        def plate(points, mat=WHITE, smooth=False):
            for t, d in ((0, 1), (THICK, -1)):
                sheet(part, [p(x, y, t) for x, y in points], mat, (s*d*.32, 0, d), smooth)

        def hem(points, out, mat=WHITE):
            strip(part, [p(x, y) for x, y in points], [p(x, y, THICK) for x, y in points], mat, out, False)

        # Centre is dark. The diagonal seam runs from the top of the
        # crease down to the first line of the rolled bottom.
        plate([(0, .305), (.366, .305), (.366, .451), (0, .451)], DARK)
        plate([(.366, .305), (.52, .451), (.366, .451)], DARK)
        hem([(0, .451), (.366, .451), (.52, .451)], (0, 1, 0), DARK)
        plate([(.366, .305), (.52, .305), (.52, .451)])
        plate([(.52, .305), (.703, .305), (.703, TOP), (.52, .451)])
        hem([(.52, .451), (.703, TOP)], (-s, 1, 0))
        # Lower return. Keep the colour split at x .366 through the fold.
        xs = [0, .366, .52, .703, .797] + OUTER
        for a, b in zip(xs, xs[1:]):
            mat = DARK if a < .366 else WHITE
            for (y, _), (h, _) in zip(FOLD, FOLD[1:]):
                plate([(a, y), (b, y), (b, h), (a, h)], mat, True)
            hem([(a, .157), (b, .157)], (0, -1, 0), mat)
        for a, b in zip(OUTER, OUTER[1:]):
            plate([(a, .305), (b, .305), (b, TOP), (a, TOP)], smooth=True)
            hem([(a, TOP), (b, TOP)], (0, 1, 0))
        hem([(OUTER[-1], y) for y, z in FOLD] + [(OUTER[-1], TOP)], (s, 0, -1))
        plate([(.703, .305), (.797, .305), (.797, TOP), (.703, TOP)])
        hem([(.703, TOP), (.797, TOP)], (0, 1, 0))

        # Cut both capsule-shaped apertures, turn their wall from the face
        # into the shadow. Both axes are in a single facet of the wing.
        top = NOTCH[2] if notch else TOP
        if s > 0:
            for y, bottom, high in ((.476, .305, .5055), (.535, .5055, top)):
                a, b, r = .797+.016, 1.056-.016, .016
                plate([(a, bottom), (b, bottom), (b, y-r), (a, y-r)])
                plate([(a, y+r), (b, y+r), (b, high), (a, high)])
                for direction, x in ((1, b), (-1, a)):
                    arc = [(x+direction*r*math.cos(k*math.pi/8), y+r*math.sin(k*math.pi/8))
                           for k in range(-4, 5)]
                    edge = x+direction*r
                    for i in range(8):
                        anchor = (edge, bottom if i < 4 else high)
                        pts = [anchor, arc[i], arc[i+1]]
                        if i == 0:
                            pts.insert(1, (x, bottom))
                        if i == 7:
                            pts.append((x, high))
                        plate(pts)
                    for i in range(8):
                        hem(arc[i:i+2], (-direction, (3.5-i)*.5, 0), 'e3_frame')
                hem([(a, y-r), (b, y-r)], (0, 1, 0), 'e3_frame')
                hem([(a, y+r), (b, y+r)], (0, -1, 0), 'e3_frame')
        else:
            plate([(.797, .305), (1.056, .305), (1.056, top), (.797, top)])

        if notch:
            a, b, y = NOTCH
            for l, r in ((.797, a), (b, 1.056)):
                plate([(l, y), (r, y), (r, TOP), (l, TOP)])
                hem([(l, TOP), (r, TOP)], (0, 1, 0))
            hem([(a, TOP), (a, y)], (s, 0, 0))
            hem([(a, y), (b, y)], (0, 1, 0))
            hem([(b, y), (b, TOP)], (-s, 0, 0))
            c = s*.969
            part.box('e3_frame', c-.041, c+.041, .596, .911, 9.639, 9.695, .006, 1)
            part.box('e3_under', c-.052, c+.052, .643, .784, 9.657, 9.716, .012, 1)
            part.cylinder('e3_black', (c, .706, 9.719), .039, .023, 'z', 14)
            part.cylinder('e3_black', (c, .706, 9.733), .028, .011, 'z', 14)
            part.box('e3_frame', c-.039, c+.039, .775, .796, 9.658, 9.741, .005, 1)
            for dx in (-.039, .039):
                part.cylinder('e3_sill', (c+dx, .66, 9.719), .0065, .008, 'z', 6)
        else:
            hem([(.797, TOP), (1.056, TOP)], (0, 1, 0))


def coupler(part, zf):
    """Retain the tight-lock head, hoses, louvred boxes and rear pad.
    The carrier drops twice beside the shank. Posts land on the
    returns behind the skirt and clear both through slots.
    """
    CP._head(part, zf, .88)
    CP._draft_gear(part, zf, .88)
    CP._hoses(part)
    CP._back_plate(part)
    # One extrusion around both changes in level. Adjacent chamfered
    # boxes leave two coincident faces on either side of each step.
    contour = [(-.458, .754), (.458, .754), (.458, .608), (.604, .608),
               (.604, .533), (.376, .533), (.376, .653), (-.376, .653),
               (-.376, .533), (-.604, .533), (-.604, .608), (-.458, .608)]
    CP._plate_z(part, CP.GR, contour, 9.67, 9.774, ch=.005)
    CP._box(part, CP.DK, -.619, .619, .382, .653, 9.256, 9.361)
    CP._box(part, CP.GR, -.129, .129, .754, .776, 9.679, 9.759, ch=.004)
    for s in (-1, 1):
        CP._louvre_box(part, s*.53, zf)
        CP._box(part, CP.DK, s*.454, s*.605, .605, .776, 9.522, 9.671)
        CP._box(part, CP.DK, s*.589, s*.629, .607, .964, 9.600, 9.646)
        CP._bolt(part, s*.54, .57, 9.777, r=.010, h=.005, mat=CP.GR)
        part.beam(CP.DK, (s*.30, .699, 9.678), (s*.22, .56, 9.44), .04, .030)
        # Horizontal channels join the stays behind the pilot.
        CP._box(part, CP.DK, .67*s, 1.167*s, .426, .875, 9.352, 9.413)
        CP._box(part, CP.DK, .77*s, 1.141*s, .566, .593, 9.397, 9.647)
        for x, z, mat in ((.858, 9.715, CP.GR), (1.115, 9.621, CP.DK)):
            c = s*x
            CP._box(part, mat, c-.024, c+.024, .600, .973, z-.028, z+.021)
            CP._box(part, mat, c-.033, c+.033, .611, .634, z-.021, z+.030)
            CP._box(part, mat, c-.053, c+.053, .921, .947, z-.055, z+.046)
            part.beam(CP.DK, (c, .704, z), (c-s*.073, .97, 9.391), .027, .033)

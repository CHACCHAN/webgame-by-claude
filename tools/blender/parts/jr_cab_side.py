"""E231 / straight-sided 209. Shared pressings, stepped window returns,
and wiring at the car ends. Axial locations in fitdata/jr-face/side.py.
Depths, rear of the folds, cable runs and small radii are estimated.
"""
import math

from coupler_n1000 import _Piece, _emit
from tobu30000_body import _rr_outline


def bays(doors, cab):
    for a, b in zip(doors, doors[1:]):
        z = (a+b)/2
        # A single narrow fixed pane next to the driving cab. Long doorside
        # windows have an off-centre vertical partition on these E231s.
        if b-a > 4.8:
            yield z-1.04, z+1.04, z-.29
        else:
            r = .38 if b-a < 4 else .815
            yield z-r, z+r, None
    yield -9.60, -8.82, None
    if not cab:
        yield 8.82, 9.60, None


def sheet(part, material, points, normal, smooth=False):
    part.face_uv(points, material, [(0, 0)]*len(points), smooth=smooth, out=normal)


def rolled(part, prefix, side, edge, rect, radius, seat, depth=0., steps=3):
    """The lip sits above a recess for a saloon window, on a door leaf
    for a smaller light. The first three surfaces roll from the outside
    of the sheet onto the black rubber. Tuck the rubber under the glazing.
    """
    a, b, low, high = rect

    def loop(inset, proud):
        return [(side*(edge(y)-seat+proud), y, z) for z, y in
                _rr_outline(a+inset, b-inset, low+inset, high-inset, radius-inset, seg=steps)]

    row = loop(0, 0)
    if depth:
        # The underlying rectangular punch is closed at the four corners.
        for q, (z, y) in enumerate(((b, high), (a, high), (a, low), (b, low))):
            corner = (side*edge(y), y, z)
            for j in range(q*(steps+1), q*(steps+1)+steps):
                sheet(part, prefix+'steel', [corner, row[j], row[j+1]], (side, 0, 0))
        profile = ((.007, .007, 'sill'), (.013, .006, 'chrome'),
                   (.018, -.006, 'jamb'), (.026, -depth-.004, 'black'))
    else:
        profile = ((.006, .006, 'sill'), (.012, .005, 'chrome'), (.019, -.003, 'black'))
    for taper, lift, mat in profile:
        next_row = loop(taper, lift)
        for i in range(len(row)):
            pts = [row[i-1], row[i], next_row[i], next_row[i-1]]
            sheet(part, prefix+mat, pts, (side, 0, 0), smooth=mat != 'chrome')
        row = next_row


def recess(part, body, prefix, edge, side, a, b, win, depth):
    """Sloping, uninterrupted glass recessed into the stainless skin.
    Project the original side image at its own z,y and keep the same
    material for the game's interior shader.
    """
    lo, hi = win

    def pos(z, y, d=0):
        return (side*(edge(y)-d), y, z)

    outer = [pos(z, y) for z, y in ((a, lo), (b, lo), (b, hi), (a, hi))]
    inner = [pos(p[2], p[1], depth) for p in outer]
    for i, out in enumerate(((0, 0, 1), (0, 1, 0), (0, 0, -1), (0, -1, 0))):
        sheet(part, prefix+'jamb', [outer[i-1], outer[i], inner[i], inner[i-1]], out)
    part.face_uv(inner, body.side_mat, [body.side_uv(p[2], p[1]) for p in inner],
                 out=(side, 0, 0), smooth=False)


def stile(part, mat, side, edge, a, b, y0, y1, inner, outer):
    """Extrude a stile around the lower bend of the wide sides."""
    prev = None
    # Straight 209 sides and the inclined 800 series walls need no
    # intermediate vertices above the lower roll. Preserve each break in
    # the six-centimetre roll of the wide cars.
    steps = [y0] + [h for h in (1.12, 1.25, 1.42, 1.54, 1.68, 1.80) if y0 < h < y1] + [y1]
    for i in reversed(range(1, len(steps)-1)):
        lo, y, hi = steps[i-1:i+2]
        linear = edge(lo)+(edge(hi)-edge(lo))*(y-lo)/(hi-lo)
        if abs(edge(y)-linear)<.0001:
            del steps[i]
    for y in steps:
        x = side*(edge(y)+outer)
        back = side*(edge(y)+inner)
        row = [(back, y, a), (x, y, a), (x, y, b), (back, y, b)]
        if prev:
            for i, facing in enumerate(((-side, 0, 0), (0, 0, -1), (side, 0, 0), (0, 0, 1))):
                sheet(part, mat, [prev[i-1], prev[i], row[i], row[i-1]], facing)
        else:
            sheet(part, mat, row, (0, -1, 0))
        prev = row
    sheet(part, mat, prev, (0, 1, 0))


def openings(part, body, prefix, edge, doors, windows, win, door_light, depth, sill, width,
             top, setback, crew):
    """209 already opens the side panels in its shell sweep. E231 receives
    that recess here, using an offset of the outer plane including its lean.
    """
    punched = prefix == 'j9_'
    for side in (-1, 1):
        def box(mat, x0, x1, y0, y1, z0, z1, bevel=0):
            part.box(prefix+mat, *sorted((side*x0, side*x1)), y0, y1, z0, z1, bevel=bevel, segments=1)

        for a, b, divider in windows:
            if not punched:
                recess(part, body, prefix, edge, side, a, b, win, depth)
            rolled(part, prefix, side, edge, (a, b, *win), .095, 0., depth)
            if divider is None:
                continue
            lo, hi = win[0]+.016, win[1]-.016
            stile(part, prefix+'frame', side, edge, divider-.021, divider+.021, lo, hi, -depth-.003, -.007)
            stile(part, prefix+'sill', side, edge, divider-.021, divider-.014, lo, hi, -.012, -.004)
            x = edge(lo)
            box('black', x-depth-.003, x-.008, lo+.003, lo+.034, divider-.080, divider+.080)
            if punched:
                p, q = (a+.015, divider-.018) if divider-a > 1 else (divider+.018, b-.015)
                box('frame', x-depth-.003, x-.009, 2.356, 2.404, p, q)
                box('jamb', x-.010, x-.003, 2.387, 2.398, p, q)

        for z in doors:
            a, b = z-width/2, z+width/2
            x = edge(sill)
            for centre in (z-width/4, z+width/4):
                rolled(part, prefix, side, edge, (centre-.19, centre+.19, *door_light),
                       .065, setback, steps=2)
            stile(part, prefix+'black', side, edge, z-.009, z+.009,
                    sill+.013, top-.013, -setback-.004, -setback+.008)
            for e in (a, b):
                stile(part, prefix+'chrome', side, edge, e-.006, e+.006,
                        sill-.009, top-.007, -.011, .006)
            box('jamb', x-.045, x+.009, sill-.078, sill-.009, a-.023, b+.023)
            box('sill', x-.045, x+.026, sill-.022, sill+.006, a-.014, b+.014, .004)
            for dx in (.003, .015):
                box('frame', x+dx, x+dx+.005, sill+.002, sill+.010, a+.005, b-.005)

        if crew:
            a, b, lo, hi = crew
            for e in (a, b):
                stile(part, prefix+'frame', side, edge, e-.013, e+.013, lo, hi, -.007, .006)
                stile(part, prefix+'sill', side, edge, e-.007, e+.007, lo, hi, .004, .013)
            x = edge(lo)
            box('sill', x-.03, x+.023, lo-.014, lo+.009, a-.038, b+.038, .004)
            for y in (lo+.055, lo+.089, lo+.123):
                x = edge(y)
                box('frame', x-.004, x+.008, y-.009, y+.009, a+.134, b-.134)
                box('sill', x+.004, x+.014, y+.003, y+.011, a+.134, b-.134)

    for end in ((-1,) if crew else (-1, 1)):
        gangway(part, prefix, end, edge(2.))


def gangway(part, prefix, sign, hw):
    """Finger guards outside the fabric bellows. Full height on the 209,
    two shorter buffers at the whistle and waist bands on the wide car.
    """
    def box(mat, x0, x1, y0, y1, z0, z1, bevel=0):
        a, b = sorted((sign*(9.75+z0), sign*(9.75+z1)))
        part.box(prefix+mat, *sorted((x0, x1)), y0, y1, a, b, bevel=bevel, segments=1)

    for side in (-1, 1):
        wall = hw-.131
        box('frame', side*.584, side*.62, 1.13, 3.10, .012, .048)
        box('sill', side*.572, side*.592, 1.15, 3.10, .039, .061)
        box('frame', side*(wall-.081), side*(wall+.026), 1.24, 3.06, -.008, .039)
        segments = ((1.31, 2.97),) if prefix == 'j9_' else ((1.31, 1.99), (2.22, 2.99))
        for a, b in segments:
            box('bellows', side*(wall-.036), side*(wall+.019), a, b, .020, .224, .018)
            box('black', side*(wall-.027), side*(wall+.015), a+.026, b-.026, .19, .241, .014)
        for height in (1.36, 1.90, 2.32, 2.93):
            box('steel', side*(wall-.069), side*(wall-.004), height-.016, height+.016, .024, .076)
    box('jamb', -.55, .55, 1.108, 1.156, .011, .23)


def jumpers(part, prefix):
    """One set per joint, hung beside the existing MR and BP hoses."""
    cables = _Piece(angle=46)
    for side in (-1, 1):
        for i, x in enumerate((.812, .901, .99)):
            r = .016 + .002*i
            arc = [(side*(x+.049*math.sin(t)), .872-(.392+.043*i)*math.sin(t),
                    -10+.352*math.cos(t)) for t in (math.pi*j/12 for j in range(13))]
            cables.tube(prefix+'under', arc, r, n=7, cap=False)
            for z in (-10.35, -9.65):
                part.box(prefix+'frame', side*x-.041, side*x+.041, .851, 1.025, z-.047, z+.047)
                part.cylinder(prefix+'steel', (side*x, .848, z), .032, .053, 'y', 8, cap=False)
    _emit(part, cables)

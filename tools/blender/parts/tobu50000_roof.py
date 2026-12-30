"""50000 family roof details. Car frame, dimensions in metres, estimates.

51001-45/46/47, car 3 and 57054, see fitdata/tobu/ventilator.py.
Never infer the fittings on an individual car from its livery colour.
"""
import math

import roof_n1000 as RN
import tobu_roof_details as D
from roof_sheet import join_rows


def _punch(mm, steel, dark, rim, bottom):
    """Eight corners at the mouth, four on the floor of the recess.
    Bridge the mitres with triangles to keep the small dark floor flat.
    """
    ref = tuple(sum(d)/4 for d in zip(*bottom))
    mm.face([mm.v(p) for p in bottom], dark, ref=(0, *ref[1:]))
    centre = tuple(sum(d)/12 for d in zip(*rim, *bottom))
    for i in range(4):
        a, b = rim[2*i:2*i+2]
        for face in ((rim[2*i-1], a, bottom[i]), (a, b, bottom[(i+1) % 4], bottom[i])):
            inside = tuple(2*sum(d)/len(face)-c for d, c in zip(zip(*face), centre))
            mm.face([mm.v(p) for p in face], steel, ref=inside)


def casing(mm, mats, side, width, length, base, top):
    """One side of the cooler. Car 3: a single column on the inboard
    side of a joint and eight more beyond it. Two tall columns at each end.
    """
    ac, steel, dark = mats
    x = side*width
    inside = (0, base, 0)
    # Across the long panel keep the top and bottom edges unsplit to
    # agree with the roof. The short ends of the cut-outs share their
    # stations with the adjacent webs on both sides.
    low, high = base+.030, top-.010
    groups = [(1.065, 3)] + [(1.230+i*.090, 3) for i in range(8)]
    groups += [(length-.143, 6), (length-.058, 6)]
    stops = [-length]

    def column(z, ys):
        return [(y, mm.v((x, y, z))) for y in ys]

    def edge(ys):
        return [(z, mm.v((x, h, z))) for z, h in ys]

    previous = column(-length, [low, high])
    for z, count in sorted((s*t, n) for t, n in groups for s in (-1, 1)):
        a, b = z-.035, z+.035
        assert stops[-1] < a < b < length
        stops.extend([a, b])
        heights = [top-(.052 if count == 3 else .031)-.029*i for i in reversed(range(count))]
        assert low < heights[0]-.008 and heights[-1]+.008 < high
        ys = [low, *(h+d for h in heights for d in (-.004, .004)), high]
        join_rows(mm, ac, previous, column(a, ys), inside)
        previous = column(b, ys)
        prior = edge([(a, low), (b, low)])
        for h in heights:
            lower = [(a, h-.004), (a+.004, h-.008), (b-.004, h-.008), (b, h-.004)]
            upper = [(t, 2*h-y) for t, y in lower]
            join_rows(mm, ac, prior, edge(lower), inside)
            prior = edge(upper)
            profile = lower[1:]+list(reversed(upper))+lower[:1]
            rim = [(x, y, t) for t, y in profile]
            bottom = [(x-side*.012, h+v, z+u) for u, v in
                      [(-.030, -.005), (.030, -.005), (.030, .005), (-.030, .005)]]
            _punch(mm, steel, dark, rim, bottom)
        join_rows(mm, ac, prior, edge([(a, high), (b, high)]), inside)
    join_rows(mm, ac, previous, column(length, [low, high]), inside)
    for h, outer in ((low, base), (high, top)):
        join_rows(mm, ac, edge([(z, h) for z in [*stops, length]]),
                  edge([(-length, outer), (length, outer)]), inside)

    for end in (-1, 1):
        # Vertical split between the single slot and the bank of eight.
        z = end*1.169
        RN.box(mm, steel, *sorted((x, x+side*.004)), base, top, z-.004, z+.004)
        RN.box(mm, ac, *sorted((x, x+side*.009)), base+.026, base+.170,
               *sorted((end*.69, end*.94)), skip=('-x' if side > 0 else '+x',))
        for t, y, start in [(.71, base+.098, .009), (.92, base+.098, .009),
                            (1.145, base+.080, 0), (1.36, base+.080, 0), (2.21, base+.080, 0)]:
            RN.cyl(mm, steel, (x+side*start, y, end*t), (x+side*(start+.009), y, end*t),
                   .009, seg=6, caps=(False, True))


def ventilator(mm, mats, z):
    """Flared ventilator of the early 50050. 57054 has five gaps in
    each of the two banks. Five folded blades shelter a recessed grille.
    """
    ac, steel, dark = mats
    foot, lip = 3.620, 3.930
    a, b = z-.415, z+.415
    inside = (0, 3.83, z)
    xs = [.555*i/10 for i in range(11)]
    arc = [(x, 4.040-.090*(x/.555)**2) for x in xs]
    arc.extend([(.577, 3.941), (.590, lip)])
    section = [(-x, h) for x, h in arc[:0:-1]]+arc
    ends = [[(x, h, t) for x, h in section] for t in (a, b)]
    # Match the side panel divisions only at the edge of the rounded lid.
    D.strip(mm, ac, *[end[1:-1] for end in ends], inside)
    for i, j in ((0, 1), (-1, -2)):
        x = section[i][0]
        stops = [a, z-.362, z-.022, z+.022, z+.362, b]
        join_rows(mm, ac, [(t, mm.v((x, lip, t))) for t in stops],
                  [(t, mm.v((*section[j], t))) for t in (a, b)], inside)
    D.strip(mm, ac, [(-.505, foot, t) for t in stops],
            [(.505, foot, t) for t in stops], inside)
    RN.box(mm, steel, -.468, .468, 3.586, foot, a+.012, b-.012, skip=('+y', '-y'))
    for s, cap in zip((-1, 1), ends):
        t = cap[0][2]
        outline = cap+[(.505, foot, t), (-.505, foot, t)]
        mm.face([mm.v(p) for p in outline], ac, ref=inside)
        # Four studs low on each end. The cross bar has three supports.
        for x in (-.405, -.102, .102, .405):
            RN.cyl(mm, steel, (x, foot+.026, t-.002*s), (x, foot+.026, t+.014*s),
                   .011, seg=6, caps=(False, True))
        for x in (-.296, 0, .296):
            RN.box(mm, steel, x-.010, x+.010, 3.966, 3.994, *sorted((t-.002*s, t+.036*s)))
        RN.cyl(mm, ac, (-.303, 3.970, t+.035*s), (.303, 3.970, t+.035*s), .008, seg=8)
    for s in (-1, 1):
        def point(y, t, lift=0):
            return (s*(.505+.085*(y-foot)/(lip-foot)+lift), y, t)

        lo, hi = 3.654, 3.897

        def border(t):
            ys = (foot, lip) if t in (a, b) else (foot, lo, hi, lip)
            return [(y, mm.v(point(y, t))) for y in ys]

        for u, v in [(a, z-.362), (z-.022, z+.022), (z+.362, b)]:
            join_rows(mm, ac, border(u), border(v), inside)
        for u, v in [(z-.362, z-.022), (z+.022, z+.362)]:
            for p, q in [(foot, lo), (hi, lip)]:
                D.strip(mm, ac, [point(p, u), point(p, v)], [point(q, u), point(q, v)], inside)
            corners = [(lo, u), (lo, v), (hi, v), (hi, u)]
            D.recess(mm, steel, dark, [point(*pt) for pt in corners],
                     [point(h, t, -.03) for h, t in corners], inside)
            for i in range(5):
                h = 3.694+i*.048
                # Open below each blade. The rolled lip sits about 9 mm
                # proud of the sloping side; the back meets the dark well.
                fold = [(h+.007, -.031), (h, .002), (h-.008, .009), (h-.017, .009)]
                D.strip(mm, ac, [point(y, u, lift) for y, lift in fold],
                        [point(y, v, lift) for y, lift in fold], point(h-.030, (u+v)/2, -.020))


def end_cover(mm, mats):
    """Low cover on 51xxx. Rounded bends, sloping end faces, three
    fasteners on each flange. Shape under the cap is not visible.
    """
    ac, steel, dark = mats
    z = -8.465
    RN.box(mm, dark, -.405, .405, 3.585, 3.626, z-.716, z+.716, skip=('+y', '-y'))
    # The mounting plate follows the crown below it.
    xs, y = D.barrel(.50, 3.64, .009)
    D.shell(mm, ac, y, xs, z-.735, z+.735, 3.624)
    inside = (0, 3.670, z)
    previous = None
    for w, half, h, r in [(.436, .706, 3.627, .016), (.349, .588, 3.847, .024),
                           (.343, .578, 3.859, .023), (.335, .570, 3.865, .022)]:
        coords = [(-w+r, -half), (w-r, -half), (w, -half+r), (w, half-r),
                  (w-r, half), (-w+r, half), (-w, half-r), (-w, -half+r)]
        row = [mm.v((x, h, z+t)) for x, t in coords]
        if previous is not None:
            for i in range(8):
                mm.face([previous[i-1], previous[i], row[i], row[i-1]], ac, ref=inside)
        previous = row
    mm.face(row, ac, ref=inside)
    for s in (-1, 1):
        x = s*.465
        for end in (-1, 0, 1):
            t = z+end*.635
            RN.cyl(mm, steel, (x, 3.629, t), (x, 3.659, t), .022, seg=6, caps=(False, True))
            if end:
                # Small lifting eyes and the cleats under the end washers.
                loop = [(x, 3.675+.021*math.sin(i*math.pi/6), t+.020*math.cos(i*math.pi/6))
                        for i in range(12)]
                RN.tube(mm, steel, loop, .005, seg=5, n0=(1, 0, 0), closed=True)
                RN.box(mm, steel, *sorted((s*.497, s*.518)), 3.611, 3.634, t-.035, t+.035)

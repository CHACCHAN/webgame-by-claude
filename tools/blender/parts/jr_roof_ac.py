"""The three JR East cooler lengths. See fitdata/jr-roofs for stations, photos,
AU726A dimensions and uncertainties. All in metres. Local +u points towards the
perforated end on either side of the car centre. The top is punched sheet over
a recessed dark chamber. A single fan is visible on the screened variant.
"""
import math
from typing import NamedTuple

from roof_n1000 import _Mesh, box, lathe, tube
from roof_sheet import join_rows

SHEET, CAP, BOTTOM, STEEL = 'er_ac', 'er_light', 'er_dark', 'er_metal'


class Hood(NamedTuple):
    length: float
    half: float
    top: float
    drop: float
    joint: float
    fields: tuple
    shoulder: tuple
    foot: float
    slotted: bool = False


# Half width and depth of the arch, joint, centre(s) of the punched
# fields and extent of the shoulder grilles are estimated from the photos.
AU720 = Hood(3.34, 1.00, 4.086, .267, .140, (.92,), (.464, .827, .226, 1.596), .024)
AU725 = Hood(3.30, 1.04, 4.0515, .249, -.110, (.73,), (.466, .863, -.028, 1.546), .022)
AU726 = Hood(4.092, 1.07, 4.0165, .259, .082, (.57, 1.416), (.478, .859, .160, 1.974), .0269)
# On the higher E231 roof, use the same rise over the roof sheet.
AU726_HIGH = AU726._replace(top=4.0515)


# The two narrow banks in the long cover and the round holes of the
# short one are grouped by their visible housing, not the machinery inside.
SLOTS_LONG = AU726._replace(length=4.10, joint=0., shoulder=(.482, .899, .053, 1.971), slotted=True)
SLOTS_SHORT = AU725._replace(fields=(.779,), shoulder=(.457, .876, .071, 1.541), slotted=True)


def slots_around_vents(hood):
    """k15, k48, k114, s1034, h1100: two banks of fifteen columns.
    B42's motor car: three, seven, seven, three. Their heights across
    the arch and the thickness of the dividing lands are estimates.
    """
    left, right, first, last = hood.shoulder
    short = len(hood.fields) == 1
    counts = [3, 7, 7, 3] if short else [15, 15]
    step = (last-first-(len(counts)-1)*.024)/sum(counts)
    slots = []
    a = first
    for n in counts:
        for i in range(n):
            slots.append((a+.007, a+step-.007))
            a += step
        a += .024
    columns = 8 if short else 10
    width = (right-left)/columns
    for j in range(columns):
        x = left+width*j
        yield x+.004, x+width-.004, slots


def short_opening(x):
    """Half width across +u of the clipped fan window in 231-4."""
    return .404-max(0., abs(x)-.302)


def screen(mm, hood, z, crown, quad):
    """Single fan visible through the dark guard in 231-4. Blade shape,
    pitch and the coarse wire spacing are estimates. Both sets of wires
    follow the arch. Keep the cross wires clear after quantisation.
    """
    u = hood.fields[0]
    y = crown(0)
    for x in (-.394, .394):
        lo, hi = u-short_opening(x), u+short_opening(x)
        quad(STEEL, [(x, crown(x), z(lo)), (x, crown(x), z(hi)),
                     (x, y-.167, z(hi)), (x, y-.167, z(lo))], (2*x, y-.08, z(u)))
    def blade(a, radius, rise):
        return radius*math.cos(a), y+rise, z(u+radius*math.sin(a))
    for k in range(4):
        a = math.pi*k/2
        for i in range(4):
            r0 = .074+i*.072
            r1 = r0+.072
            def path(r, side):
                return blade(a+.38*(r/.36)**2+.36*side, r, -.084-side*.016)
            quad(SHEET, [path(r0, -1), path(r1, -1), path(r1, 1), path(r0, 1)], (0, y-.34, z(u)), True)
    lathe(mm, STEEL, (0, y-.17, z(u)), (0, 1, 0),
          [(.091, 0), (.091, .096), (.07, .104), (.045, .104), (.037, .107), (0, .107)],
          seg=16, cap0=False)
    # The two bars across the opening sit beneath the wire guard.
    for d in (-1, 1):
        tube(mm, STEEL, [(x, crown(x)-.040, z(u+.173*d)) for x in (-.399, -.2, 0, .2, .399)],
             .010, seg=6, caps=(False, False))
    for i in range(-15, 16):
        x = i*.025
        du = short_opening(x)+.004
        tube(mm, STEEL, [(x, crown(x)-.009, z(u+a*du)) for a in (-1, 1)],
             .0029, seg=4, caps=(False, False))
        b = .398-max(0., abs(x)-.312)
        tube(mm, STEEL, [(a, crown(a)-.018, z(u+x)) for a in (-b, -.67*b, -.33*b, 0, .33*b, .67*b, b)],
             .0029, seg=4, caps=(False, False))


def stepped(hood):
    """Irregular pitch at the pressed beads of the large round openings.
    The end of each file steps inwards. The two long fields in the E233
    are flatter on their inboard faces. Sizes of the individual cuts are
    estimates (most are only a few pixels in the inspection images).
    """
    pair = len(hood.fields) == 2
    if pair:
        count, gap, spacing = 11, .021, .034
    elif hood == AU720:
        count, gap, spacing = 14, .014, .026
    else:
        count, gap, spacing = 14, .016, .0278
    for i in range(count):
        # The short covers have three longitudinal beads right through
        # the opening. Keep extra land on each side of the outer two.
        start = gap + i*spacing + (.012 if not pair and i >= 7 else 0)
        stop = start + spacing - .006
        n = [5, 5, 5, 5, 5, 5, 4, 4, 4, 3, 3, 3, 2, 2][i]
        slots = []
        for u in hood.fields:
            if pair:
                # Slightly clipped inner edges and chamfered outer corners.
                size = (.342, .342, .339, .338, .336, .334, .325, .296, .271, .23, .194)[i]
                span = .350
                a, b = (u-size, u+span) if u == hood.fields[0] else (u-span, u+size)
                for k in range(8):
                    lo, hi = max(a, u+(k-4)*.0875+.004), min(b, u+(k-3)*.0875-.004)
                    if hi-lo > .020:
                        slots.append((lo, hi))
            else:
                step = .076 if hood == AU720 else .080
                for k in range(-n, n):
                    pad = .007 if k in (-3, 2) else .0035
                    slots.append((u+step*k+pad, u+step*(k+1)-pad))
        yield start, stop, slots


def shoulder(hood):
    """Three files on each side. The middle one of AU720 has much
    larger holes. The transverse dividers on the two shorter units are narrower within each bay.
    """
    left, right, first, last = hood.shoulder
    pair = len(hood.fields) == 2
    rows = 10 if pair else 8
    pitch = (last-first)/rows
    start = left
    for group, scale in enumerate((.37, .26, .37)):
        end = start + (right-left)*scale
        coarse = group == 1 and hood == AU720
        count = (2 if coarse else 3) if group == 1 else 5
        dx = (end-start-.009)/count
        for j in range(count):
            x0 = start + .007 + dx*j
            slots = []
            for k in range(rows):
                a, b = first + k*pitch + .008, first + (k+1)*pitch - .008
                if coarse or pair:
                    slots.append((a, b))
                else:
                    n = 3
                    for l in range(n):
                        slots.append((a+(b-a)*l/n+.0028, a+(b-a)*(l+1)/n-.0028))
            yield x0, x0+dx-.005, slots
        start = end


def side_slots(hood, lower, row=0):
    if hood.slotted:
        if lower:
            span = hood.length/2
            count = 19 if len(hood.fields) == 2 else 14
            step = (span-.21)/count
            for i in range(count-(row%2)):
                start = .125+(i+(row%2)*.5)*step
                yield start+.14*step, start+.86*step
        return
    if hood == AU720:
        # Naha 53 photo 6. 4/3/8/6 in the outer rows and 4/3/7/6 in
        # between. The two upper files in 209-8 continue the stagger.
        for i, (first, count) in enumerate([(-1.535,4), (-.026,3), (.343,8), (1.112,6)]):
            if row % 2:
                first += -.0425 if i % 2 else .0425
                if i == 2:
                    count -= 1
            for k in range(count):
                u = first + .085*k + (0. if lower else .042)
                yield u-.033, u+.033
        return
    # E231-0 near the hatch: four at the plain end, then three,
    # seven and five on the perforated half. See 231-1 and 231b-17.
    if len(hood.fields) == 2:
        groups = [(4, -.915, -.721), (3, .023, .137), (6, .230, .504),
                  (6, .575, .83), (3, .866, .968)]
    else:
        groups = [(4, -.94, -.7), (3, -.145, .014), (7, .124, .532), (5, .625, .937)]
    span = hood.length/2
    for n, a, b in groups:
        if lower and len(hood.fields) == 1 and a >= -.15:
            n += 1
        d = (b-a)*span / n
        for i in range(n):
            yield (a*span + (i+.13)*d, a*span + (i+.87)*d)


def build(part, roof, hood, zc, direction):
    """One cooler. direction = +1 on a motor car and -1 on a cab car."""
    mm = _Mesh(part)
    half, length = hood.half, hood.length/2
    rim = hood.shoulder[1]+.026
    window = hood == SLOTS_SHORT
    assert direction in (-1, 1) and rim < half-.080

    def z(u):
        return zc + direction*u

    def crown(x):
        # The transverse seam has the last 8 mm of the published height.
        # Ease the folded edge into a steep wall over the last 25 mm.
        edge = max(0, (abs(x)-half+.025)/.025)
        return hood.top - .008 - hood.drop*(x/half)**2 - .021*edge**3

    def skin(x, u, h=0):
        return (x, crown(x)+h, z(u))

    def floor(x):
        return roof(x) + hood.foot

    verts = {}

    def vertex(p):
        if p not in verts:
            verts[p] = mm.v(p)
        return verts[p]

    def quad(mat, points, ref, smooth=False):
        mm.face([vertex(p) for p in points], mat, ref=ref, smooth=smooth)

    def file(point, a, b, slots, mat, breaks):
        """Cut a column of rectangular holes in a ruled panel. Skin and
        inner faces of the cut meet at the same vertex. Leave a dark space
        below the lip, clear of the sheet even after vertex quantisation.
        """
        mid = (a+b)/2

        def tile(lo, hi, h, material):
            assert hi > lo
            if window and point is skin and h == 0:
                # Follow the two mid-edge vertices of each round punch.
                for x, xx in ((a, mid), (mid, b)):
                    quad(material, [point(x, lo), point(x, hi), point(xx, hi), point(xx, lo)],
                         point(mid, (lo+hi)/2, -.04))
                return
            quad(material, [point(a, lo, h), point(a, hi, h), point(b, hi, h), point(b, lo, h)],
                 point(mid, (lo+hi)/2, h-.04), smooth=not slots and h == 0)

        if point is skin and window and abs(mid) < .394:
            def limit(x, sign):
                return hood.fields[0] + sign*short_opening(x)
            for sign in (-1, 1):
                ua, ub = limit(a, sign), limit(b, sign)
                # The external panels, the folded reveal and the inner tub.
                ref = point(mid, sign*length, -.08)
                quad(mat, [point(a, ua), point(b, ub), point(b, sign*length), point(a, sign*length)], ref, True)
                quad(STEEL, [point(a, ua), point(b, ub), (b, crown(0)-.167, z(ub)), (a, crown(0)-.167, z(ua))],
                     point(mid, sign*length, -.1))
            quad(BOTTOM, [(x, crown(0)-.167, z(limit(x, sign)))
                          for x, sign in ((a, -1), (b, -1), (b, 1), (a, 1))], point(mid, 0, -.3))
            return

        def row(x):
            us = [-length, *breaks.get(round(x, 7), ()), length]
            return [(u, vertex(point(x, u))) for u in us]

        if not slots:
            # Match the two columns of punches independently. A long
            # unsplit edge here showed a row of dark pixels on a Tobu lid.
            join_rows(mm, mat, row(a), row(b), point(mid, 0, -.04), smooth=True)
            return

        def oval(lo, hi):
            # Round punches in 231-4. Join the corners of the surrounding
            # cell to an octagonal lip with a 6 mm return inside.
            span = (hi-lo)/2
            centre = (hi+lo)/2
            cuts, rim, inside = [], [], []
            for i in range(8):
                t = i*math.pi/4
                c, s = math.cos(t), math.sin(t)
                x, u = mid+(b-a)*.465*c, centre+span*.93*s
                cuts.append(point(b if c>.1 else a if c<-.1 else mid,
                                  hi if s>.1 else lo if s<-.1 else centre))
                rim.append(point(x, u))
                inside.append(point(x, u, -.006))
            for i in range(8):
                # Do not put a vertex on two identical edges when c or
                # s is ±1. Keep a thin land even on the axes.
                quad(mat, [cuts[i-1], cuts[i], rim[i], rim[i-1]], point(mid, centre, -.06))
                rx, ry, rz = rim[i]
                sx, sy, sz = rim[i-1]
                cx, cy, cz = point(mid, centre, .003)
                quad(mat, [rim[i-1], rim[i], inside[i], inside[i-1]], (rx+sx-cx, ry+sy-cy, rz+sz-cz))

        start = -length
        for lo, hi in slots:
            tile(start, lo, 0, mat)
            if window and point is skin:
                oval(lo, hi)
                start = hi
                continue
            for x, other in ((a, b), (b, a)):
                quad(mat, [point(x, lo, 0), point(x, hi, 0), point(x, hi, -.006), point(x, lo, -.006)],
                     point(2*x-other, (lo+hi)/2, -.003))
            for u, other in ((lo, hi), (hi, lo)):
                quad(mat, [point(a, u, 0), point(b, u, 0), point(b, u, -.006), point(a, u, -.006)],
                     point(mid, 2*u-other, -.003))
            start = hi
        tile(start, length, 0, mat)

    def panel(point, cuts, lines, material):
        edge = lines[0]
        columns = [(a, b, slots) for a, b, slots in cuts]
        # Do not split a column of holes to insert a seam.
        for a in lines[1:]:
            assert not any(u < a < v for u, v, _ in columns)
        # Endpoints for the unpunched webs. Round only the lookup key:
        # a derived subdivision can be an ulp away from a column edge.
        breaks = {}
        for a, b, slots in columns:
            stops = [u for lo, hi in slots for u in
                     ((lo, (lo+hi)/2, hi) if window and point is skin else (lo, hi))]
            breaks[round(a, 7)] = breaks[round(b, 7)] = stops
        if window and point is skin:
            breaks[-.394] = breaks[.394] = [hood.fields[0]+s*short_opening(.394) for s in (-1, 1)]
        columns.extend((a, a, []) for a in lines[1:])
        spans = []
        for a, b, holes in sorted(columns):
            assert a >= edge-1e-6 and b >= a and b <= lines[-1]+1e-6
            n = int((a-edge)/.055)+1
            for k in range(n):
                lo = edge + (a-edge)*k/n
                hi = edge + (a-edge)*(k+1)/n
                if hi-lo > .0001:
                    file(point, lo, hi, [], material((lo+hi)/2), breaks)
                    spans.append((lo, hi))
            if b > a:
                file(point, a, b, holes, material((a+b)/2), breaks)
                spans.append((a, b))
            edge = b
        return spans

    def arch_material(x):
        return CAP if abs(x) >= rim and hood != AU720 and not hood.slotted else SHEET

    files = [] if window else list(stepped(hood))
    files.extend(slots_around_vents(hood) if hood.slotted else shoulder(hood))
    width = half-rim-.028
    for i in (() if hood.slotted else (0, 1)):
        # The nearest file clears the 22 mm latch even on the narrow cap.
        if hood == AU720:
            x, dx = .893+.026*i, .021
        else:
            x, dx = rim+width*(.20+.44*i), width*.23
        assert x-rim >= .023
        files.append((x, x+dx, list(side_slots(hood, False, i))))
    edges = [rim, half-.025, half-.012, half-.005, half]
    if window:
        edges = [.302, .394] + edges
        screen(mm, hood, z, crown, quad)
    spans = panel(skin, files+[(-b, -a, cuts) for a, b, cuts in files],
                  [-x for x in edges[::-1]]+[0]+edges, arch_material)
    # One liner under the whole field of holes. A liner only as wide
    # as each file leaves a view of the roof beneath the webs between
    # files. Keep the screened fan and its deeper tub open in the middle.
    # The same end vertices meet the liners of the two vertical walls.
    u0, u1 = -length+.012, length-.012
    start = .394 if window else 0.
    edge = half-.021
    count = math.ceil((edge-start)/.055)
    for side in (-1, 1):
        def across(x):
            return [skin(x*side, u, -.021) for u in (u0, u1)]
        pair = across(start)
        for i in range(1, count+1):
            x = start+(edge-start)*i/count
            last, pair = pair, across(x)
            quad(BOTTOM, [*last, *reversed(pair)], (side*x, floor(x)-.1, zc))
        x = side*edge
        quad(BOTTOM, [*pair, (x, floor(half), z(u1)), (x, floor(half), z(u0))],
             (0, floor(half), zc))

    # The centre seam and two turned ends. A folded hem stands clear of
    # the returned edge, running only across the width of the access cover.
    for a, b in spans:
        x = (a+b)/2
        for d in (-1, 1):
            u = length*d
            ref = x, floor(x), z(u-.1*d)
            quad(arch_material(x), [skin(a, u), skin(b, u), (b, floor(b), z(u)), (a, floor(a), z(u))], ref)
            # Flexible dark mounting bed, a little inset at the end.
            u -= .019*d
            quad(BOTTOM, [(a, roof(a)-.005, z(u)), (b, roof(b)-.005, z(u)),
                          (b, floor(b), z(u)), (a, floor(a), z(u))], ref)
        if abs(x) > rim:
            continue
        for u, du in ((hood.joint, .013), (-length+.032, .009), (length-.032, .009)):
            height = .008 if u == hood.joint else .005
            quad(SHEET, [skin(a, u-du, height), skin(a, u+du, height),
                         skin(b, u+du, height), skin(b, u-du, height)], skin(x, u, -.04), True)
            for sign in (-1, 1):
                edge = u+sign*du
                quad(STEEL, [skin(a, edge, height), skin(b, edge, height), skin(b, edge), skin(a, edge)],
                     skin(x, u))

    for d in (-1, 1):
        def wall(y, u, h=0):
            return ((half+h)*d, y, z(u))

        h0 = floor(half)
        count = 4 if hood.slotted else 3
        dy = (crown(half)-h0)/(count+1.1)
        assert dy >= .018
        if hood == AU720:
            # 209-2200 side view: ~5 px between rows over a 569 px casing.
            middle = crown(half)-.084
            rows = [(y-.010, y+.010, list(side_slots(hood, True, i)))
                    for i, y in enumerate((middle-.028, middle, middle+.028))]
        else:
            rows = [(h0+dy*(i+.7), h0+dy*(i+1.27), list(side_slots(hood, True, i))) for i in range(count)]
        panel(wall, rows, [h0, crown(half)], lambda y: arch_material(half))
        x = d*(half-.020)
        za, zb = z(-length+.019), z(length-.019)
        quad(BOTTOM, [(x, roof(x)-.005, za), (x, h0+.002, za),
                      (x, h0+.002, zb), (x, roof(x)-.005, zb)], (0, h0, zc))
        # Narrow return at the foot.
        quad(CAP, [wall(h0, -length), wall(h0, length), wall(h0, length, -.036),
                   wall(h0, -length, -.036)], wall(h0+.04, 0))

        # Three stamped transverse ribs in each end plate.
        beads = [(.080, .794), (.169, .686), (.255, .506)]
        for y, span in (beads[:2] if hood.slotted else beads):
            span *= half
            h = floor(0)+y
            assert h+.012 < crown(span)
            uu = z(length*d)
            mid = uu+direction*d*.009
            for side in (-1, 1):
                quad(SHEET, [(-span, h+.009*side, uu), (span, h+.009*side, uu),
                             (span-.022, h, mid), (-span+.022, h, mid)], (0, h, uu))

        # Thin cover rails, latch knuckles, and the separate panel in the sill.
        x = rim*d
        y = crown(x)
        tube(mm, SHEET, [(x, y, za), (x, y, zb)], .007, seg=6)
        for u in [-.79, -.31, .22, .69]:
            uz = z(length*u)
            box(mm, STEEL, x-.022, x+.022, y-.012, y+.009, uz-.046, uz+.046)
            tube(mm, SHEET, [(x, y+.008, uz-.035), (x, y+.008, uz+.035)], .009, seg=7)
        # Naha 53: the catches are at x=255 and 349 of the 800 px view.
        catches = (-.930, -.379) if hood == AU720 else (-.665*length, -.292*length)
        for u in catches:
            uz = z(u)
            x = d*half
            box(mm, STEEL, x-.008, x+.008, h0+.020, crown(x)-.018, uz-.016, uz+.016)
            box(mm, SHEET, x-.012, x+.012, h0+.038, crown(x)-.026, uz-.008, uz+.008)
        edges = (-1.034, -.311) if hood == AU720 else (-.706*length, -.232*length)
        for u in edges:
            uz = z(u)
            x = d*half
            box(mm, STEEL, x-.003, x+.003, h0, crown(x), uz-.003, uz+.003)

    # The single-field cover has three beads. The outer two fit between
    # the seventh and eighth files. The double cover has one on centre.
    if window:
        return mm.tris
    xs = [0.]
    if len(hood.fields) == 1:
        gap = .199 if hood == AU720 else .2136
        xs += [-gap, gap]
    lo, hi = hood.joint+.020, length-.048
    for x in xs:
        def ridge(t, u):
            return skin(x+t, u, .006 if abs(t) < .006 else 0.)
        # The land is 18 mm wide. Leave 2.5 mm on each side so the
        # foot cannot snap to the neighbouring cut after compression.
        for a, b in ((-.0065, -.003), (-.003, .003), (.003, .0065)):
            quad(SHEET, [ridge(a, lo), ridge(a, hi), ridge(b, hi), ridge(b, lo)], skin(x, lo, -.05))

    return mm.tris

"""The three JR East cooler lengths. See fitdata/jr-roofs for stations, photos,
AU726A dimensions and uncertainties. All in metres. Local +u points towards the
perforated end on either side of the car centre. The top is punched sheet over
a recessed dark chamber. The unseen machinery and fan blades are omitted.
"""
from typing import NamedTuple

from roof_n1000 import _Mesh, box, tube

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


# Half width and depth of the arch, joint, centre(s) of the punched
# fields and extent of the shoulder grilles are estimated from the photos.
AU720 = Hood(3.34, 1.00, 4.086, .267, .140, (.92,), (.464, .827, .226, 1.596), .024)
AU725 = Hood(3.30, 1.04, 4.0515, .249, -.110, (.73,), (.466, .863, -.028, 1.546), .022)
AU726 = Hood(4.092, 1.07, 4.0165, .259, .082, (.57, 1.416), (.478, .859, .160, 1.974), .0269)
# On the higher E231 roof, use the same rise over the roof sheet.
AU726_HIGH = AU726._replace(top=4.0515)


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


def side_slots(hood, lower):
    # E231-0 near the hatch: four at the plain end, then three,
    # seven and five on the perforated half. See 231-1 and 231b-17.
    if len(hood.fields) == 2:
        groups = [(4, -.915, -.721), (3, .023, .137), (6, .230, .504),
                  (6, .575, .83), (3, .866, .968)]
    elif hood == AU720:
        groups = [(4, -.94, -.69), (3, -.215, -.016), (8, .145, .53), (7, .588, .945)]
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

    def quad(mat, points, ref, smooth=False):
        vs = []
        for p in points:
            if p not in verts:
                verts[p] = mm.v(p)
            vs.append(verts[p])
        mm.face(vs, mat, ref=ref, smooth=smooth)

    def file(point, a, b, slots, mat):
        """Cut a column of rectangular holes in a ruled panel. Skin and
        inner faces of the cut meet at the same vertex. Leave a dark space
        below the lip, clear of the sheet even after vertex quantisation.
        """
        mid = (a+b)/2

        def tile(lo, hi, h, material):
            assert hi > lo
            quad(material, [point(a, lo, h), point(a, hi, h), point(b, hi, h), point(b, lo, h)],
                 point(mid, (lo+hi)/2, h-.04), smooth=not slots and h == 0)

        start = -length
        for lo, hi in slots:
            tile(start, lo, 0, mat)
            for x, other in ((a, b), (b, a)):
                quad(mat, [point(x, lo, 0), point(x, hi, 0), point(x, hi, -.006), point(x, lo, -.006)],
                     point(2*x-other, (lo+hi)/2, -.003))
            for u, other in ((lo, hi), (hi, lo)):
                quad(mat, [point(a, u, 0), point(b, u, 0), point(b, u, -.006), point(a, u, -.006)],
                     point(mid, 2*u-other, -.003))
            start = hi
        # A continuous dark liner catches oblique lines of sight as well
        # as vertical ones, including the clearances between adjacent cuts.
        tile(-length+.012, length-.012, -.021, BOTTOM)
        tile(start, length, 0, mat)

    def panel(point, cuts, lines, material):
        edge = lines[0]
        columns = [(a, b, slots) for a, b, slots in cuts]
        # Do not split a column of holes to insert a seam.
        for a in lines[1:]:
            assert not any(u < a < v for u, v, _ in columns)
        columns.extend((a, a, []) for a in lines[1:])
        spans = []
        for a, b, holes in sorted(columns):
            assert a >= edge-1e-6 and b >= a and b <= lines[-1]+1e-6
            n = int((a-edge)/.055)+1
            for k in range(n):
                lo = edge + (a-edge)*k/n
                hi = edge + (a-edge)*(k+1)/n
                if hi-lo > .0001:
                    file(point, lo, hi, [], material((lo+hi)/2))
                    spans.append((lo, hi))
            if b > a:
                file(point, a, b, holes, material((a+b)/2))
                spans.append((a, b))
            edge = b
        return spans

    def arch_material(x):
        return CAP if abs(x) >= rim and hood != AU720 else SHEET

    files = [*stepped(hood), *shoulder(hood)]
    width = half-rim-.028
    for i in range(2):
        x = rim+width*(.08+.49*i)
        files.append((x, x+width*.31, list(side_slots(hood, False))))
    edges = [rim, half-.025, half-.012, half-.005, half]
    spans = panel(skin, files+[(-b, -a, cuts) for a, b, cuts in files],
                  [-x for x in edges[::-1]]+[0]+edges, arch_material)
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
        dy = (crown(half)-h0)/4.1
        assert dy >= .020
        rows = [(h0+dy*(i+.7), h0+dy*(i+1.27), list(side_slots(hood, True))) for i in range(3)]
        panel(wall, rows, [h0, crown(half)], lambda y: arch_material(half))
        x = d*(half-.020)
        za, zb = z(-length+.019), z(length-.019)
        quad(BOTTOM, [(x, roof(x)-.005, za), (x, h0+.002, za),
                      (x, h0+.002, zb), (x, roof(x)-.005, zb)], (0, h0, zc))
        # Narrow return at the foot.
        quad(CAP, [wall(h0, -length), wall(h0, length), wall(h0, length, -.036),
                   wall(h0, -length, -.036)], wall(h0+.04, 0))

        # Three stamped transverse ribs in each end plate.
        for y, span in [(.080, .794), (.169, .686), (.255, .506)]:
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
        for u in (-.665, -.292):
            uz = z(length*u)
            x = d*half
            box(mm, STEEL, x-.008, x+.008, h0+.020, crown(x)-.018, uz-.016, uz+.016)
            box(mm, SHEET, x-.012, x+.012, h0+.038, crown(x)-.026, uz-.008, uz+.008)
        for u in (-.706, -.232):
            uz = z(length*u)
            x = d*half
            box(mm, STEEL, x-.003, x+.003, h0, crown(x), uz-.003, uz+.003)

    # The single-field cover has three beads. The outer two fit between
    # the seventh and eighth files. The double cover has one on centre.
    xs = [0.]
    if len(hood.fields) == 1:
        gap = .199 if hood == AU720 else .2136
        xs += [-gap, gap]
    lo, hi = hood.joint+.020, length-.048
    for x in xs:
        def ridge(t, u):
            return skin(x+t, u, .006 if abs(t) < .006 else 0.)
        for a, b in ((-.008, -.003), (-.003, .003), (.003, .008)):
            quad(SHEET, [ridge(a, lo), ridge(a, hi), ridge(b, hi), ridge(b, lo)], skin(x, lo, -.05))

    return mm.tris

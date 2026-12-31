"""First series aluminium cab. See fitdata/keikyu for the measurements.
The individual panes, emergency door, pierced covers and lamp openings
follow one bowed surface. All dimensions are metres in the car frame.
"""
import math
from mathutils import Vector, geometry

import train_kit as K
import shape_n1000 as S
from shape_n1000 import at, steps, rect

FWD = (0, 0, 1)
BACK = (0, 0, -1)
UP = (0, 1, 0)
DOWN = (0, -1, 0)


def closed(poly):
    return [*poly, poly[0]]


def sub(a, b):
    return tuple(x-y for x, y in zip(a, b))


def inside(p, poly):
    x, y = p
    result = False
    for i, (x0, y0) in enumerate(poly):
        x1, y1 = poly[i-1]
        if (y0 > y) != (y1 > y) and (x-x0) < (x1-x0)*(y-y0)/(y1-y0):
            result = not result
    return result


def triangles(contour, holes=(), spacing=.078):
    """Constrained triangulation on the drawing plane. Keep the profile
    samples on every joint and punch out the individual wiper slots.
    Keep Steiner points clear of the sampled perimeter.
    """
    def bounds(poly):
        x, y = zip(*poly)
        return min(x), max(x), min(y), max(y)

    def contains(pt, ring, box):
        x, y = pt
        return box[0] < x < box[1] and box[2] < y < box[3] and inside(pt, ring)

    rings = [contour, *holes]
    boxes = list(map(bounds, rings))
    verts, edges = [], []
    for ring in rings:
        n = len(verts)
        verts.extend(Vector(p) for p in ring)
        edges.extend((n+i, n+((i+1) % len(ring))) for i in range(len(ring)))
    x0, x1, y0, y1 = boxes[0]
    if spacing:
        for y in steps(y0, y1, math.ceil((y1-y0)/spacing))[1:-1]:
            for x in steps(x0, x1, math.ceil((x1-x0)/spacing))[1:-1]:
                p = Vector((x, y))
                if not inside(p, contour) or any(contains(p, q, b) for q, b in zip(holes, boxes[1:])):
                    continue
                if all((p-geometry.intersect_point_line(p, verts[i], verts[j])[0]).length > .002
                       for i, j in edges if min(verts[i].x, verts[j].x)-.01 <= x <= max(verts[i].x, verts[j].x)+.01
                       and min(verts[i].y, verts[j].y)-.01 <= y <= max(verts[i].y, verts[j].y)+.01):
                    verts.append(p)
    pts, _, faces, *_ = geometry.delaunay_2d_cdt(verts, edges, [], 1, 1.e-6)
    for face in faces:
        a, b, c = [pts[i] for i in face]
        p = (a+b+c)/3
        if not any(contains(p, h, box) for h, box in zip(holes, boxes[1:])):
            yield a, b, c


class Cab:
    def __init__(self, part):
        self.part = part

    def emit(self, points, mat, out=FWD, smooth=True, uv=None):
        p = []
        for v in points:
            if not p or math.dist(p[-1], v) > 1.e-5:
                p.append(v)
        if len(p) > 2 and math.dist(p[0], p[-1]) <= 1.e-5:
            p.pop()
        if len(p) < 3:
            return
        tex = [uv(*q) for q in p] if uv else [(0., 0.)]*len(p)
        self.part.face_uv(p, 'kb_'+mat, tex, smooth=smooth, out=out)

    def strip(self, a, b, mat, out=FWD, smooth=True, uv=None):
        assert len(a) == len(b)
        for i in range(1, len(a)):
            self.emit((a[i-1], a[i], b[i], b[i-1]), mat, out, smooth, uv)

    def shell(self, outline, mat, depth=0., holes=(), spacing=.078):
        for tri in triangles(outline, holes, spacing):
            self.emit([at(x, y, depth) for x, y in tri], mat)

    def face(self, row, mat, depth, out=FWD):
        centre = at(*(sum(p[i] for p in row)/len(row) for i in (0, 1)), depth)
        pts = [at(x, y, depth) for x, y in row]
        for i, v in enumerate(pts):
            self.emit([centre, pts[i-1], v], mat, out)

    def rim(self, contour, start, end, mat, inward=False):
        a = [at(x, y, start) for x, y in contour]
        b = [at(x, y, end) for x, y in contour]
        area = sum(contour[i-1][0]*y-contour[i-1][1]*x for i, (x, y) in enumerate(contour))
        sign = -1 if (area < 0) != inward else 1
        for i, (x, y) in enumerate(contour):
            u, v = contour[i-1]
            self.emit([a[i-1], a[i], b[i], b[i-1]], mat, (sign*(y-v), sign*(u-x), 0))

    def rectangle(self, x0, x1, y0, y1, depth, mat, n=5, uv=None, back=False):
        xs = steps(x0, x1, n)
        self.strip([at(x, y0, depth) for x in xs], [at(x, y1, depth) for x in xs],
                   mat, BACK if back else FWD, True, uv)

    def join(self, body):
        """Turn the wall and roof into the rim of the black surround.
        The verticals return more tightly than the crown. Every strip
        starts on the same vertices as the body sweep.
        """
        import body_n1000 as B
        ring = body.ring
        def section(p):
            x, y, nx, ny = p
            h = S.nose_edge(y) if y <= B.EAVE else x
            # The additional height of the aluminium car forms a red lip
            # above the measured brow. It thins towards the roof corners.
            a = .043 + ny*(.046 + .025*max(0., 1-(x/1.04)**2))
            u = math.copysign(h, x) if y <= B.EAVE else x - nx*a
            v = y - ny*a
            reach = .211-.053*ny
            row = [(x, y, B.CAB_JOIN)]
            for t in steps(0, .5*math.pi, 9):
                f = math.cos(t)
                px, py = u+(x-u)*f, v+(y-v)*f
                row.append((px, py, S.height(px, py) - reach*(1-math.sin(t))))
            assert row[1][2] > B.CAB_JOIN
            return row
        cols = [section(p) for p in ring]
        for i, b in enumerate(cols[1:]):
            a = cols[i]
            norm = (ring[i][2], ring[i][3], .45)
            self.strip(a, b, 'red', norm)
        # Mirror the profile from the belt to the roof tangent. The
        # upper rim is parameterised on exactly this polygon.
        outline = [col[-1] for col in cols]
        self.arch = [(p, q[2:]) for p, q in zip(outline, ring) if q[1] >= B.EAVE]
        self.upper = [p[1] for p in outline[:body.half] if S.SILL <= p[1] <= B.EAVE]
        self.lower = [p[1] for p in outline[:body.half] if p[1] <= S.FOOT]
        assert self.upper[0] == S.SILL and self.lower[-1] == S.FOOT
        self.toes = (cols[0], cols[-1])
        self.cover_y = [p[1] for p in outline[:body.half] if S.FOOT <= p[1] <= S.SILL]
        self.screen()
        self.cowl()
        self.apron()

    @staticmethod
    def belt():
        xs = (-1.372, S.HINGE, S.LEAF, 1.292, 1.372)
        return [x for a, b in zip(xs, xs[1:]) for x in steps(a, b, math.ceil((b-a)/.066))[:-1]]+[xs[-1]]

    def screen(self):
        # A single, genuinely open mask. Offset the whole arched
        # profile, so both panes follow the roof to the last corner.
        left, right = -1.372, 1.372
        lip = [(x, y) for (x, y, _), _n in self.arch]
        border = ([(x, S.SILL) for x in self.belt()] +
                  [(right, y) for y in self.upper[1:-1]] + lip[::-1] +
                  [(left, y) for y in self.upper[-2:0:-1]])

        def pane(side, inset):
            u = .053+inset
            low = S.SILL+(.031 if side < 0 else .020)+inset
            end = S.LEAF+side*u
            arch = [(x-u*nx+.079*max(0., -nx), y-u*ny) for (x, y, _), (nx, ny) in self.arch]
            # Intersect the offset roof with the upright edge of the leaf.
            a, b = next((p, q) for p, q in zip(arch, arch[1:]) if p[0] <= end < q[0])
            top = a[1]+(b[1]-a[1])*(end-a[0])/(b[0]-a[0])
            row = [pt for pt in arch if (pt[0]-end)*side > 0]
            if side < 0:
                row.reverse()
            col = [(end, y) for y in steps(low, top, 17)]
            foot = [(x, low) for x in steps(row[-1][0], end, 10 if side < 0 else 23)]
            return col + row + [(row[-1][0], y) for y in steps(row[-1][1], low, 13)[1:-1]] + foot[:-1]

        holes = [pane(side, 0.) for side in (-1, 1)]
        self.shell(border, 'under', holes=holes, spacing=.061)
        for side, opening in zip((-1, 1), holes):
            # Bonded glass in a lipped rubber reveal. Extrude the back
            # skin and the cut edge in addition to the front sheet.
            outer = [at(x, y) for x, y in opening]
            seal = [at(x, y, .006) for x, y in pane(side, .005)]
            hole = pane(side, .012)
            lip = [at(x, y, .004) for x, y in hole]
            self.strip(closed(outer), closed(seal), 'bellows')
            self.strip(closed(seal), closed(lip), 'letter')
            self.rim(hole, .004, -.038, 'letter', True)
            front = -.009
            back = front-S.GLASS
            # Seat 3 mm under the seal. The painted rim and the glass
            # are quantized in different meshes at delivery.
            sheet = pane(side, .009)
            self.rim(sheet, front, back, 'cab_glass')
            for tri in triangles(sheet, spacing=.081):
                for depth, facing in ((front, FWD), (back, BACK)):
                    self.emit([at(x, y, depth) for x, y in tri], 'cab_glass', facing)
        # Reveal of the emergency door as it crosses the brow.
        for x, w in ((S.LEAF, .012), (S.HINGE, .006)):
            top = 3.514 if x == S.LEAF else 3.309
            left = [at(x-w/2, y, .004) for y in steps(S.SILL, top, 14)]
            right = [at(x+w/2, y, .004) for y in steps(S.SILL, top, 14)]
            self.strip(left, right, 'letter', FWD, False)
        for i in range(10):
            self.part.cylinder('kb_hinge', at(-1.34, 2.11+i*.116, .002),
                               .0055, .008, axis='z', segments=6)

    def cowl(self):
        # A dark recess carries the wiper gear. The raised cover in
        # front has 22 actual openings, with the wall thickness visible.
        xs = self.belt()
        a = [(x, S.FOOT) for x in xs]
        b = [(x, S.SILL) for x in xs]
        c = [(xs[-1], y) for y in self.cover_y[1:-1]]
        d = [(xs[0], y) for y in self.cover_y[1:-1]]
        outline = a+c+b[::-1]+d[::-1]
        self.shell(outline, 'under', -.055, spacing=.095)
        self.rim(outline, -.055, 0., 'red')
        # Fill the two radiused lower corners with red paint.
        for side in (-1, 1):
            x0, x1 = sorted((side*1.253, side*1.372))
            self.rectangle(x0, x1, S.FOOT, S.SILL, .0, 'red', 4)
        r = S.COVER_RADIUS
        for x0, x1 in ((-1.372, S.LEAF-.004), (S.LEAF+.004, 1.372)):
            plate = rect((x0+x1)/2, (S.FOOT+S.SILL)/2, x1-x0, S.SILL-S.FOOT, r, 6,
                         math.ceil((x1-x0)/.054), 4)
            # Only the two outer bottom corners are round.
            for i, (x, y) in enumerate(plate):
                if not (abs(x) > 1.372-r-.00001 and y < S.FOOT+r+.00001):
                    if x < x0+r+.00001:
                        x = x0
                    if x > x1-r-.00001:
                        x = x1
                    if y < S.FOOT+r+.00001:
                        y = S.FOOT
                    if y > S.SILL-r-.00001:
                        y = S.SILL
                    plate[i] = (x, y)
            plate = list(dict.fromkeys((round(x, 7), round(y, 7)) for x, y in plate))
            slots = list(S.vents()) if x0 > -1. else []
            self.shell(plate, 'face', .025, slots, .052)
            self.rim(plate, .025, .011, 'face')
            for outline in slots:
                self.rim(outline, .025, .011, 'frame', True)
            # Recessed return below the lower edge.
            x0 = max(x0, -1.372+r)
            x1 = min(x1, 1.372-r)
            row = [at(x, S.FOOT, .011) for x in steps(x0, x1, 28)]
            self.strip(row, [at(x, S.FOOT, 0.) for x, *_ in row], 'frame', DOWN, False)
        # The extra stroke on the upper left of the 1 is paint.
        self.face([(.201, 1.906), (.252, 1.906), (.26, 1.931), (.218, 1.931)], 'letter', .0264)

    def apron(self):
        # Complete perimeter from one side through the notch to the
        # other. Include the round returns and a floor behind the gear.
        xs = steps(.338, S.nose_edge(S.BASE), 18)
        notch = [(x, S.bottom(x)) for x in [.0, .10, .19, .285]+[.285+.053*math.sin(t)
                 for t in steps(0, math.pi/2, 5)[1:]]]
        centres = [(-x, y) for x, y in reversed(notch[1:])] + notch
        foot = [(-x, S.BASE) for x in reversed(xs)] + centres + [(x, S.BASE) for x in xs]
        rows = [(S.nose_edge(y), y) for y in self.lower[1:-1]]
        line = (foot + rows + [(x, S.FOOT) for x in reversed(self.belt())] +
                [(-x, y) for x, y in rows[::-1]])
        # The lenses sit inside their own rolled recesses.
        cx, cy, w, h = S.OVAL
        holes = [rect(s*cx, cy, w+.09, h+.09, .126, 6, 5) for s in (-1, 1)]
        self.shell(line, 'red', holes=holes)
        for s, hole in zip((-1, 1), holes):
            self.oval(s, hole)
        # The returns under the aperture and into the dark draft-gear bay.
        front = [at(x, y) for x, y in foot]
        rear = [(x, y, 8.14) for x, y in foot]
        for i in range(1, len(front)):
            ax, ay, _ = front[i-1]
            x, y, _ = front[i]
            self.emit([front[i-1], front[i], rear[i], rear[i-1]], 'under',
                      (y-ay, ax-x, 0.), False)
        for a, b in zip(rear, rear[1:]):
            self.emit([a, b, (b[0], S.BASE, 8.14), (a[0], S.BASE, 8.14)], 'under', FWD, False)
        # Connect the rounded return under the cheeks to the flat floor.
        for side, arc in zip((-1, 1), self.toes):
            x = side*xs[-1]
            edge = (x, S.BASE, 8.14)
            self.emit([arc[0], edge, (x, S.BASE, arc[0][2])], 'under', DOWN, False)
            for a, b in zip(arc, arc[1:]):
                self.emit([edge, a, b], 'under', DOWN, False)
        self.emit([(-xs[-1], S.BASE, self.toes[0][0][2]), (xs[-1], S.BASE, self.toes[1][0][2]),
                   rear[-1], rear[0]], 'under', DOWN, False)
        # Lower reveal of the emergency door. The left vertical follows
        # the hinge line all the way up to the black border.
        for x in (S.LEAF, S.HINGE):
            self.rectangle(x-.0045, x+.0045, 1.155, S.FOOT, .004, 'letter', 1)
            if x == S.HINGE:
                self.rectangle(x-.0026, x+.0026, S.FOOT, S.SILL, .027, 'letter', 1)
        self.rectangle(S.HINGE, S.LEAF+.0045, 1.150, 1.159, .004, 'letter', 16)
        self.rectangle(S.HINGE+.007, S.LEAF-.004, 1.14, 1.149, .006, 'red', 16)

    def wrap(self, a, b, mat, out=FWD):
        self.strip(closed([at(*p) for p in a]), closed([at(*p) for p in b]), mat, out)

    def optic(self, x, y, rx, ry, mat, depth, crown, n=16):
        def points(r, lift):
            return [(x+rx*r*math.cos(t), y+ry*r*math.sin(t), lift)
                    for t in steps(0, math.tau, n)[:-1]]
        a, b = points(1., depth), points(.80, depth+crown*.69)
        self.wrap(a, b, mat)
        self.wrap(b, [(x, y, depth+crown)]*n, mat)

    def oval(self, side, hole):
        cx, y, w, h = S.OVAL
        cx *= side

        def ring(delta, lift):
            return [(x, u, lift) for x, u in rect(cx, y, w+2*delta, h+2*delta, .081+delta, 6, 5)]

        a = [(x, u, 0.) for x, u in hole]
        for delta, lift, mat in ((.039, .0042, 'red'), (.032, .006, 'red'),
                                 (.006, .006, 'red'), (0., .0026, 'red'),
                                 (-.005, 0., 'letter'), (-.009, -.005, 'bellows')):
            b = ring(delta, lift)
            self.wrap(a, b, mat)
            a = b
        opening = [(p[0], p[1]) for p in a]
        self.rim(opening, -.005, -.081, 'letter', True)
        self.shell(opening, 'letter', -.081, spacing=.057)
        # The clear fascia is separate from the fluted lens and the
        # vertically stacked red emitters visible in k05 and k08.
        sheet = [(p, q) for p, q, _ in ring(-.006, -.007)]
        for tri in triangles(sheet, spacing=.057):
            for z, out in ((-.007, FWD), (-.013, BACK)):
                self.emit([at(x, u, z) for x, u in tri], 'cab_glass', out)
        self.rim(sheet, -.007, -.013, 'cab_glass')
        x = side*S.TAIL[0]
        a = rect(x, y, .188, .128, .022, 4, 3)
        b = rect(x, y, .177, .116, .017, 4, 3)
        self.wrap([(p, q, -.032) for p, q in a], [(p, q, -.036) for p, q in b], 'hinge')
        self.face(b, 'bellows', -.039)
        self.rim(a, -.032, -.081, 'frame')
        for v in (-.028, .028):
            self.optic(x, y+v, .027, .025, 'tail', -.034, .009, 12)
        x = side*S.MARKER[0]
        lens = rect(x, y, .078, .112, .009, 3)
        self.face(lens, 'sill', -.034)
        self.rim(lens, -.034, -.081, 'frame')
        for dx in steps(-.030, .030, 6):
            self.rectangle(x+dx-.003, x+dx+.003, y-.051, y+.051, -.031, 'sidelamp', 1)

    def header(self, boxes):
        for key, x, w, h in S.SIGNS:
            x0, y0 = x-w/2, S.SIGN_Y-h/2
            u0, v0, u1, v1 = boxes[key]

            def uv(x, y, z):
                return u0+(u1-u0)*(x-x0)/w, v0+(v1-v0)*(y-y0)/h
            # Slightly curved roll cassette. Retain the atlas names for
            # the running number and service and route indicators.
            rim = rect(x, S.SIGN_Y, w+.032, h+.038, .011, 3, 6)
            self.rim(rim, -.061, -.195, 'frame')
            self.shell(rim, 'under', -.062, spacing=.08)
            self.rectangle(x0, x0+w, y0, y0+h, -.053, 'led', 9, uv)
        cx, y, w, h = S.LAMP
        for side in (-1, 1):
            x = cx*side
            # The lit rectangle on k06 and k07 is the original reflector.
            # The small round unit on k00 belongs to a later refit.
            a = rect(x, y, .220, .154, .021, 4, 4)
            self.rim(a, -.055, -.187, 'frame')
            self.face(a, 'hinge', -.056)
            for dx in (-.102, .102):
                self.optic(x+dx, y, .0045, .0045, 'sill', -.055, .004, 8)

            def ring(add, lift):
                return [(u, v, lift) for u, v in rect(x, y, w+2*add, h+2*add, .022+add, 5, 4, 3)]

            row = ring(.012, -.055)
            for margin, d, mat in ((.009, -.046, 'frame'), (.005, -.042, 'sill'),
                                   (0., -.040, 'chrome'), (-.004, -.045, 'chrome')):
                rim = ring(margin, d)
                self.wrap(row, rim, mat)
                row = rim
            # Convex lens in front of the silvered return. Use the same
            # lamp material on the ribs and the face for showcase lighting.
            for margin, lift in ((-.011, -.040), (-.018, -.037)):
                inner = ring(margin, lift)
                self.wrap(row, inner, 'lamp')
                row = inner
            self.face([(u, v) for u, v, _ in row], 'lamp', -.037)
            for dx in steps(-.059, .059, 11):
                self.part.beam('kb_lamp', at(x+dx, y-.038, -.036), at(x+dx, y+.038, -.036), .0024, .004)
        # The shelf shields the driver's eyes from the light.
        self.part.box('kb_under', -1.31, 1.31, 3.028, 3.063, 7.50, 8.22)
        self.rectangle(-1.263, 1.263, 3.029, 3.378, -.207, 'bellows', 25)

    def wipers(self):
        # Usually parked below the cover (k00–08). k15 catches the
        # two arms in motion. The door has its own short drive.
        for side, pivot, length in ((1, -1.185, .635), (1, -.29, .737), (-1, 1.192, .674)):
            x = pivot
            arms = []
            for delta in (0., .065):
                z = S.height(x, 1.821+delta)
                self.part.cylinder('kb_hinge', (x, 1.821+delta, z-.021), .025, .054, 'z', 10)
                self.part.cylinder('kb_sill', (x, 1.821+delta, z-.009), .013, .032, 'z', 8)
                arms.append((x, 1.821+delta))
            for i, (a, y) in enumerate(arms):
                for u, v in zip(steps(0., .72, 6), steps(0., .72, 6)[1:]):
                    def point(r):
                        return at(a+side*length*r, y+(.094-.041*i)*r, -.018)
                    self.part.beam('kb_frame', point(u), point(v), .016, .014)
            # Blade spring and rubber channel, parked horizontally.
            for j, mat in enumerate(('hinge', 'letter')):
                points = [at(x+side*length*t, 1.957+.012*j-.036*(2*t-1)**2, -.030+.010*j)
                          for t in steps(.1, 1., 10)]
                for a, b in zip(points, points[1:]):
                    self.part.beam('kb_'+mat, a, b, .014, .011)
            self.part.beam('kb_frame', at(x+side*length*.69, 1.884, -.018),
                           at(x+side*length*.71, 1.96, -.018), .035, .021)
        # Small washer fitting visible on the door sill.
        self.part.cylinder('kb_sill', at(-.933, 2.081, -.048), .010, .054, 'y', 10)
        self.part.cylinder('kb_letter', at(-.933, 2.107, -.048), .017, .017, 'y', 10)

    def desk(self):
        # In the driver's left-hand driving position, the one-handle
        # control and instrument binnacle from k10. No occupant.
        box, beam, cyl = self.part.box, self.part.beam, self.part.cylinder
        box('kb_hinge', -1.387, 1.387, 1.12, 3.191, 6.64, 6.72)
        box('kb_under', -1.39, 1.39, 1.13, 1.18, 6.69, 8.32)
        box('kb_under', -1.38, 1.38, 1.54, 1.66, 7.96, 8.42)
        for side in (-1, 1):
            a, b = sorted((1.314*side, 1.361*side))
            box('kb_hinge', a, b, 1.17, 1.87, 6.73, 8.06)
            box('kb_hinge', a, b, 2.85, 3.205, 6.73, 8.06)
            box('kb_hinge', a, b, 1.87, 2.85, 6.73, 6.780)
            box('kb_hinge', a, b, 1.87, 2.85, 7.108, 7.412)
            box('kb_hinge', a, b, 1.87, 2.85, 7.936, 8.06)
            for z in (7.238, 7.414):
                u = side*1.310
                box('kb_frame', u-.016, u+.016, 1.79, 3.10, z-.038, z+.038)
            for h in (1.836, 2.89):
                box('kb_frame', a-.004, b+.004, h, h+.05, 6.78, 7.82)
        box('kb_bellows', -1.245, 1.245, 3.19, 3.45, 6.64, 6.72)
        # Centre access door and partition frame.
        box('kb_sill', -.605, .10, 1.19, 3.14, 6.72, 6.77)
        box('kb_skirt', -.563, .058, 1.24, 3.09, 6.77, 6.80)
        box('kb_under', -.508, .003, 1.95, 2.93, 6.8, 6.81)
        box('kb_letter', -.487, -.017, 1.97, 2.91, 6.81, 6.815)
        box('kb_sill', -.567, -.53, 1.87, 1.904, 6.80, 6.837)
        # Driver's seat, rails and the speedometer visor.
        cyl('kb_frame', (.807, 1.431, 7.249), .071, .54, 'y', 10)
        box('kb_under', .558, 1.059, 1.653, 1.796, 7.04, 7.55, .062)
        box('kb_under', .598, 1.018, 1.69, 2.278, 6.99, 7.126, .057)
        box('kb_frame', .006, 1.312, 1.184, 2.032, 7.704, 8.196)
        box('kb_hinge', -.035, 1.307, 1.98, 2.061, 7.586, 8.225, .021)
        box('kb_under', .23, 1.20, 2.055, 2.186, 7.91, 8.189, .029)
        box('kb_frame', .037, .305, 2.055, 2.217, 7.912, 8.199, .022)
        for x in (.78, .96):
            cyl('kb_sill', (x, 2.123, 7.902), .053, .022, 'z', 12)
            cyl('kb_letter', (x, 2.123, 7.887), .048, .012, 'z', 12)
        cyl('kb_sill', (.81, 2.126, 7.696), .018, .156, 'y', 10)
        cyl('kb_under', (.81, 2.202, 7.696), .019, .237, 'x', 10)
        for a, b in (((1.273, 2.025, 8.214), (1.238, 2.174, 8.18)),
                     ((1.238, 2.174, 8.18), (1.121, 2.251, 8.061))):
            beam('kb_chrome', a, b, .014, .014)
        # Black enclosure behind the lower apron and lamp buckets.
        box('kb_under', -1.31, 1.31, .974, 1.693, 8.035, 8.158)

    def fittings(self, boxes):
        self.header(boxes)
        self.wipers()
        self.desk()

    def skirt(self):
        """Rolled sheet with an opening to the top, a real inside return
        and two separate service hatches. The last two bends can be seen
        in k00/k06 where the low edge is turned up to clear the corners.
        """
        part = self.part

        def p(x, y, amount=0.):
            slope = .134*abs(x)+3.98*max(0., abs(x)-.974)
            return (x, y, S.skirt_z(x, y)+amount*math.hypot(1., slope))

        centre = [0., .11, .22, .33, .433, .51, .55]+[
            .55+.09*math.sin(a) for a in steps(0, math.pi/2, 8)[1:]]
        outer = [.660, .690, .72, .79, .86, .93, .974, 1.0, 1.028, 1.054,
                 1.079, 1.107, 1.13, 1.16, 1.18, 1.205, 1.23, 1.243, 1.27, 1.285]
        positive = centre + outer
        xs = [-x for x in positive[:0:-1]] + positive
        for a, b in zip(xs, xs[1:]):
            inner = abs((a+b)/2) < S.MOUTH
            y = S.skirt_mouth if inner else lambda _: S.TOP
            a0, b0 = S.skirt_floor(a), S.skirt_floor(b)
            for d, norm in ((0., FWD), (-S.PLATE, BACK)):
                self.emit([p(a, a0, d), p(b, b0, d), p(b, y(b), d), p(a, y(a), d)], 'skirt', norm)
            for row, normal in (((a0, b0), DOWN), ((y(a), y(b)), UP)):
                self.emit([p(a, row[0]), p(b, row[1]), p(b, row[1], -S.PLATE), p(a, row[0], -S.PLATE)],
                          'skirt', normal, False)

        for sign in (-1, 1):
            x = sign*S.MOUTH
            self.emit([p(x, .452), p(x, S.TOP), p(x, S.TOP, -S.PLATE), p(x, .452, -S.PLATE)],
                      'skirt', (-sign, 0., 0.), False)
            # Side wrap, rising to the bolted stay.
            x = sign*positive[-1]
            prev = [p(x, y, d) for d in (0., -S.PLATE) for y in (S.skirt_floor(x), S.TOP)]
            for w, z, y in ((1.298, 8.304, .434), (1.309, 8.246, .452), (1.311, 8.012, .582)):
                row = [(sign*(w+d), v, z) for d in (0., -S.PLATE) for v in (y, S.TOP)]
                for i, j, norm in ((0, 1, (sign, 0., 0.)), (2, 3, (-sign, 0., 0.)), (0, 2, DOWN), (1, 3, UP)):
                    self.emit([prev[i], prev[j], row[j], row[i]], 'skirt', norm, j-i == 1)
                prev = row
            self.emit([prev[0], prev[1], prev[3], prev[2]], 'skirt', BACK, False)
            x = 1.26*sign
            part.beam('kb_hinge', (x, .74, 8.02), (x, .963, 7.88), .029, .064)
            for z in (8.038, 8.225):
                part.cylinder('kb_sill', (sign*1.31, .90, z), .012, .012, 'x', 8)
            # Recessed joint under the coupler.
            self.emit([p(sign*(.433+u), v, .0019) for u, v in
                       ((-.003, S.PILOT), (.003, S.PILOT), (.003, .362), (-.003, .362))], 'hinge', FWD, False)
            # The two hinges are at the inner edge and the catches
            # outboard. On the previous model they were interchanged.
            def hatch(width, height, radius):
                row = rect(.939*sign, .608, width, height, radius, 4, 14, 4)
                return [(x, y+max(0., abs(x)-1.104)*.92*(.946-y)/.676) for x, y in row]
            h = hatch(.49, .676, .021)
            seal, front = [[p(x, y, d) for x, y in h] for d in (.0014, .008)]
            for i, (x, y) in enumerate(h):
                u, v = h[i-1]
                self.emit([seal[i-1], seal[i], front[i], front[i-1]], 'hinge', (y-v, u-x, 0.), False)
            # Draw the cover's rim in three dimensions and avoid
            # projecting a straight line across the two panel bends.
            inner = hatch(.478, .664, .017)
            self.strip(closed(front), closed([p(x, y, .010) for x, y in inner]), 'frame')
            for tri in triangles(inner, spacing=.03):
                self.emit([p(x, y, .010) for x, y in tri], 'skirt')
            r = sign*.699
            for y in (.387, .84):
                z = S.skirt_z(r, y)
                part.box('kb_skirt', r-.029, r+.029, y-.045, y+.045, z-.002, z+.021)
                part.cylinder('kb_sill', (r, y, z+.026), .012, .09, 'y', 10)
                for dy in (-.027, .027):
                    part.cylinder('kb_skirt', (r, y+dy, z+.026), .015, .026, 'y', 10)
                    for dx in (-.021, .021):
                        part.cylinder('kb_hinge', (r+dx, y+dy, z+.022), .0045, .005, 'z', 6)
            for y in (.386, .836):
                x = sign*1.139
                part.beam('kb_hinge', p(x-sign*.03, y, .021), p(x+sign*.039, y, .021), .029, .024)
                for dx in (-.021, .029):
                    part.cylinder('kb_sill', p(x+sign*dx, y, .032), .012, .022, 'z', 8)
                part.beam('kb_under', p(x-sign*.035, y-.006, .036),
                          p(x+sign*.023, y+.008, .036), .008, .010)

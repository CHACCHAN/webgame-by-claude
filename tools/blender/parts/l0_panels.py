"""L0 nose fittings in the game frame. See fitdata/l0/marks.json.

Positions refer to the fitted tip (not the reference length used by the
paint atlas). Clearances, widths of gaps and bolt diameters are estimates.
Every sample is cast on the *triangulated* body, including the last fan.
"""
import math

from mathutils import Vector

import l0_shape as S


def steps(n):
    return (i/n for i in range(n+1))


def outline(vertices, bend=.022, step=.04):
    """A closed polygon with radiused corners, sampled in the given chart."""
    v = [Vector(p) for p in vertices]
    arcs = []
    for i, p in enumerate(v):
        a, b = v[i-1]-p, v[(i+1) % len(v)]-p
        r = min(bend, .45*a.length, .45*b.length)
        arcs.append([p + a.normalized()*(r*(1-t)**2) + b.normalized()*(r*t*t) for t in steps(4)])
    for i, arc in enumerate(arcs):
        yield from arc
        p, q = arc[-1], arcs[(i+1) % len(arcs)][0]
        n = math.ceil((p-q).length/step)
        for j in range(1, n):
            yield p.lerp(q, j/n)


class Panels:
    def __init__(self, part, shell):
        self.part = part
        self.shell = shell
        # A white portion of the upper deck. No new material on either cab.
        self.white = shell.uv(S.NOSE_TIP-3., S.HALF_N-3)

    def face(self, pts, mat, out, smooth=True):
        if mat == 'body':
            uv = [self.white]*len(pts)
        else:
            # The normal-only finishes need local UVs too. World box
            # projection would put the two cabs up to 140 tiles apart,
            # preventing quantisation of *all* the fasteners' UVs.
            # Use the same metal grain on both cabs. Keep each plane
            # entirely within one tile so nothing wraps within a face.
            axis = max(range(3), key=lambda k: abs(out[k]))
            u, v = [k for k in range(3) if k != axis]
            def coordinate(k):
                a = [p[k] for p in pts]
                lo, hi = min(a), max(a)
                scale = .48 if k == 2 else .30
                anchor = math.floor((hi+lo)*scale+.5)
                if max(abs(lo*scale-anchor), abs(hi*scale-anchor)) > .5:
                    anchor = (hi+lo)*scale/2
                return [.5+x*scale-anchor for x in a]

            uv = list(zip(coordinate(u), coordinate(v)))
        self.part.face_uv(pts, 'l0_'+mat, uv, smooth=smooth, out=out)

    def cast(self, centre, out):
        n = Vector(out).normalized()
        hit = self.shell.hit(Vector(centre) + n*4., -n)
        if hit is None:
            raise ValueError(f'L0 outside shell at {centre} along {out}')
        p, normal = hit
        if normal.dot(n) < 0:
            normal.negate()
        return p, normal

    def front(self, x, y):
        return self.cast((x, y, S.NOSE_TIP), (0., 0., 1.))

    def top(self, x, d):
        return self.cast((x, 1., S.NOSE_TIP-d), (0., 1., 0.))

    def side(self, sign, d, y):
        return self.cast((0., y, S.NOSE_TIP-d), (sign, 0., 0.))

    def seam(self, path, width=.004, mat='end', lift=.003, closed=False):
        """Narrow strip swept on the local tangent plane, including around an edge."""
        path = list(path)
        edges = []
        for i, (p, n) in enumerate(path):
            a = path[i-1][0] if closed or i else p
            b = path[(i+1) % len(path)][0] if closed or i+1 < len(path) else p
            tangent = (p-a).normalized() + (b-p).normalized()
            edge = n.cross(tangent).normalized() * (width/2)
            c = p + n*lift
            edges.append((c-edge, c+edge))
        for i in range(0 if closed else 1, len(path)):
            a, b = edges[i-1]
            c, d = edges[i]
            self.face([a, b, d, c], mat, path[i][1])

    def fastener(self, hit, radius=.007, large=False):
        """Flush heads. On the large sockets the bevel catches the sky."""
        p, n = hit
        u = n.orthogonal().normalized()
        v = n.cross(u)
        count = 10 if large else 6
        angles = [i*math.tau/count for i in range(count)]
        unit = [radius*(math.cos(t)*u + math.sin(t)*v) for t in angles]
        c = p + .0033*n
        rim = [c + r for r in unit]
        if large:
            well = [c + .74*r - .001*n for r in unit]
            head = [c + .55*r + .002*n for r in unit]
            for i in range(count):
                self.face([rim[i-1], rim[i], well[i], well[i-1]], 'end', n)
                self.face([well[i-1], well[i], head[i], head[i-1]], 'reflector', n)
            self.face(head, 'end', n, False)
        else:
            # Each head has the same brushed finish in its own plane.
            # The shallow countersink shares the centre and the six
            # corners. Box projection by face would split them at every
            # change of axis, particularly along the shoulder.
            uv = [(.5 + radius*1.8*math.cos(t), .5 + radius*1.8*math.sin(t)) for t in angles]
            for i in range(count):
                self.part.face_uv([rim[i-1], rim[i], c-.0013*n], 'l0_reflector',
                                  [uv[i-1], uv[i], (.5, .5)], smooth=True, out=n)

    def window(self, cx, cy, w, h, r, mat):
        """Grid across the rounded glass. Long chords across a curved edge
        used to dip below the cab skin, leaving white bites in the gasket."""
        hw, hh = w/2, h/2
        cols = max(4, math.ceil((w-2*r)/.028))
        xs = [-hw+r*(1-math.cos(t*math.pi/2)) for t in steps(3)]
        xs += [(hw-r)*(2*i/cols-1) for i in range(1, cols)]
        xs += [-x for x in xs[3::-1]]
        grid = []
        for x in xs:
            dx = max(0., abs(x)-hw+r)
            dy = hh-r + math.sqrt(max(0., r*r-dx*dx))
            grid.append([self.front(cx+x, cy+dy*(2*t-1))[0] for t in steps(4)])
        z = Vector((0., 0., 1.))
        def put(p):
            return p + .0045*z

        for a, b in zip(grid, grid[1:]):
            for j in range(4):
                self.face([put(p) for p in (a[j], b[j], b[j+1], a[j+1])], mat, z)
        rim = [c[0] for c in grid] + grid[-1][1:-1] + [c[-1] for c in grid[::-1]] + grid[0][-2:0:-1]
        seal = []
        for p in rim:
            # Distance from the inner rectangle, so the gasket is just as
            # thick around the corners as along the straight runs.
            x, y = p.x-cx, p.y-cy
            v = Vector((x-min(hw-r, max(-hw+r, x)), y-min(hh-r, max(-hh+r, y)), 0.)).normalized()
            seal.append((put(p), p+.004*v+.005*z, p+.007*v-.001*z))
        for i, row in enumerate(seal):
            for j, name in enumerate(('hood', 'end')):
                prev = seal[i-1]
                self.face([prev[j], row[j], row[j+1], prev[j+1]], name, z)

    def optics(self, x, y, radius, mat):
        """A flat centre for the game's ray-fitted light and two turned lips."""
        p, n = self.front(x, y)
        u = Vector((0., 1., 0.)).cross(n).normalized()
        v = n.cross(u)
        unit = [u*math.cos(a) + v*math.sin(a) for a in (i*math.tau/20 for i in range(20))]
        inner = [p + .010*n + radius*d for d in unit]
        self.face(inner, mat, n, False)
        for scale, lift, name in ((1.11, .011, 'reflector'), (1.24, .0045, 'camera')):
            outer = [p + lift*n + (scale*radius)*d for d in unit]
            for i in range(len(unit)):
                self.face([inner[i-1], inner[i], outer[i], outer[i-1]], name, n)
            inner = outer

    def lamps(self):
        x0, x1, y0, y1, r = S.LAMP_WIN
        for s in (1, -1):
            self.window(s*(x0+x1)/2, (y0+y1)/2, x1-x0, y1-y0, r, 'glass')
            for x in S.HEAD_X:
                self.optics(s*x, S.HEAD_Y, S.HEAD_R, 'tail' if x == S.TAIL_X else 'lamp')
        for x, y, w, h in (S.CAM_WIN, S.CAM_LOW):
            self.window(x, y, w, h, .012, 'camera')
            self.optics(x, y, w*.21, 'lens')

    def faceplate(self):
        """The narrow vertical extension contains the lower camera (c07)."""
        edge = [(-.669, .925), (.669, .925), (.669, .691), (.145, .691),
                (.145, .479), (-.145, .479), (-.145, .691), (-.669, .691)]
        self.seam((self.front(x, y) for x, y in outline(edge, bend=.028, step=.028)),
                  width=.0036, mat='reflector', closed=True)
        for x in (-.462, -.380, 0., .380, .462):
            self.fastener(self.front(x, .955), .016, True)
        for i in range(-13, 14):
            x = .047*i
            for y in (.906, .706):
                self.fastener(self.front(x, y), .0042)
        for s in (-1, 1):
            for y in (.76, .813, .865):
                for x in (.108, .165, .648):
                    self.fastener(self.front(s*x, y), .0042)
            for y in (.525, .579, .633):
                self.fastener(self.front(s*.126, y), .0042)
        for x in (-.072, -.024, .024, .072):
            self.fastener(self.front(x, .496), .0042)

    def flank_line(self, sign, a, b, n, **kwargs):
        def along(t):
            p = a.lerp(b, t)
            return self.side(sign, S.NOSE_TIP-p.z, p.y)

        self.seam((along(t) for t in steps(n)), **kwargs)

    def bonnet(self):
        """A joint wraps across the back of the lid, with a pair of
        lengthwise joints meeting the left and right ends of its lip."""
        def joint(t):
            return 1.274 + .105*math.cos(t)**2

        self.seam((self.front(.49*(2*t-1), .925) for t in steps(36)), width=.0055, lift=.005)
        for s in (1, -1):
            def transverse(t):
                return self.cast((0., .948, S.NOSE_TIP-joint(t)), (s*math.cos(t), math.sin(t), 0.))

            a = -.025
            b = math.pi/2
            self.seam((transverse(a+(b-a)*t) for t in steps(58)), width=.0056)

            self.shoulder(s, transverse(a)[0])

            # The radial chart is inside the lid. Casting up from above
            # the nose would skip its steeply descending last 30 cm.
            x0, x1 = s*.490, s*.554
            p = self.front(x0, .925)[0]
            # Meet the actual transverse joint, also when a fit changes
            # the camber. Along this cut x decreases towards the crown.
            left, right = a, b
            for _ in range(14):
                mid = (left+right)/2
                if abs(transverse(mid)[0].x) > abs(x1):
                    left = mid
                else:
                    right = mid
            q = transverse((left+right)/2)[0]
            d0, y0 = .73, .87
            def angle(h):
                return math.atan2(h.y-y0, h.z-S.NOSE_TIP+d0)
            lo, hi = angle(p), angle(q)
            def longitudinal(t):
                theta = lo + t*(hi-lo)
                x = x0 + (x1-x0)*math.sin(.5*math.pi*t)
                return self.cast((x, y0, S.NOSE_TIP-d0), (0., math.sin(theta), math.cos(theta)))

            self.seam((longitudinal(t) for t in steps(52)), width=.0046)
            self.fastener(self.top(s*.524, 1.251), .014, True)
        self.fastener(self.top(0., 1.224), .014, True)

    def shoulder(self, sign, bonnet):
        """Access hatch wrapped over the shoulder. A rectangle in a side
        elevation would fold, since one edge is almost on the crown."""
        start, stop = 2.655, 4.43

        def skin(d, w):
            t = (d-start)/(stop-start)
            a = self.top(sign*(1.107 + .035*t), d)[0]
            b = self.side(sign, d, 1.110 + .250*t)[0]
            # Cast normal to the chord. The width shrinks towards the
            # back but both ends of the arc follow the measured curves.
            return self.cast(a.lerp(b, w/.365), (sign*(a.y-b.y), abs(b.x-a.x), 0.))

        edge = [(start, 0.), (stop, 0.), (stop, .365), (start, .365)]
        self.seam((skin(*v) for v in outline(edge, bend=.052, step=.032)),
                  .0043, mat='end', closed=True)
        for w in (.023, .342):
            for t in steps(16):
                self.fastener(skin(start+.044 + (stop-start-.088)*t, w), .0056)
        for d in (start+.026, stop-.026):
            for t in steps(3):
                self.fastener(skin(d, .081 + .203*t), .0056)
        # A narrow flush lifting point just inboard of the joint.
        edge = [(.931, 3.04), (.955, 3.04), (.955, 3.123), (.931, 3.123)]
        self.seam((self.top(x*sign, d) for x, d in outline(edge, bend=.010)),
                  .0038, mat='reflector', closed=True)
        # Connect at t=1/2 of the quadratic bends, on the actual
        # rounded corner, to avoid short breaks in the longitudinal joint.
        self.flank_line(sign, bonnet, skin(start+.013, .352)[0], 26, width=.0035)

        self.ledge(sign, skin(stop-.013, .352)[0])

    def ledge(self, sign, hatch):
        """The white folded sill above the dark access panels on c07.
        Returns turn into the recessed skin. The two lines of fasteners
        follow the flats, not the surface behind them."""
        start, stop = S.BAY
        side = Vector((sign, 0., 0.))

        def rib(d):
            top, low = float(S.BAY_TOP(d)), float(S.BAY_LOW(d))
            z = S.NOSE_TIP-d
            a = self.side(sign, d, top+.033)[0] - .006*side
            b = self.side(sign, d, low-.04)[0] - .006*side
            # The crown of the folded panel stands proud of both flanges.
            h = (top+low)/2
            section = [(1.421, top+.030), (1.428, top+.022), (1.428, top-.022),
                       (1.424, top-.026), (1.424, top-.032), (1.442, h+.016),
                       (1.443, h-.008), (1.404, low+.028), (1.404, low+.022),
                       (1.411, low+.017), (1.411, low-.020), (1.399, low-.034)]
            return [a, *(Vector((sign*x, y, z)) for x, y in section), b]

        def join(a, b, mat):
            for p, q, u, v in zip(a, a[1:], b, b[1:]):
                n = Vector((sign*(p.y-q.y), sign*(q.x-p.x), 0.))
                self.face([p, q, v, u], mat, n)

        # The leading edge is a pressed transition from the curved
        # shoulder, rather than an exposed slab the full depth of the bay.
        first = rib(start)
        def run_in(t):
            w = t*t*(3.-2.*t)
            row = []
            for q in first:
                d = start - (1.-t)*(.264+.121*(q.y-1.25))
                p = self.side(sign, d, q.y)[0] - .004*side
                row.append(p.lerp(Vector((q.x, q.y, p.z)), w))
            return row

        last = run_in(0.)
        for i in range(1, 7):
            row = run_in(i/6)
            join(last, row, 'body')
            last = row
        for t in (.5, .78):
            section = run_in(t)
            for a, b in ((2, 3), (10, 11)):
                self.fastener((section[a].lerp(section[b], .5), side), .007)

        borders = [start, *S.BAY_JOINTS, stop]
        for a, b in zip(borders, borders[1:]):
            prev = rib(a)
            for i in range(1, 7):
                row = rib(a + (b-a)*i/6)
                join(prev, row, 'body')
                prev = row
            # c07: about 16 fasteners between two joints.
            for t in steps(round((b-a-.065)/.078)):
                d = a+.0325+(b-a-.065)*t
                z = S.NOSE_TIP-d
                for x, y in ((1.428, S.BAY_TOP(d)), (1.411, S.BAY_LOW(d))):
                    self.fastener((Vector((sign*x, y, z)), side), .010)
        self.face(rib(stop), 'end', (0., 0., -1.), False)
        for d in S.BAY_JOINTS:
            # A narrow recessed-looking seal over the fold.
            x, y = rib(d-.003), rib(d+.003)
            join([p+.003*side for p in x[2:-2]], [p+.003*side for p in y[2:-2]], 'end')

        # Continuation from the back corner of the hatch.
        edge = self.side(sign, start-.243, float(S.BAY_TOP(start)))[0]
        self.flank_line(sign, hatch, edge, 30, width=.0042)
        for t in steps(9):
            p = hatch.lerp(edge, .08+.84*t)
            for y in (p.y-.060, 1.162+.114*t):
                self.fastener(self.side(sign, S.NOSE_TIP-p.z, y), .0055)
        lower = self.side(sign, 4.429, 1.100)[0]
        self.flank_line(sign, lower, self.side(sign, start-.211, 1.237)[0], 28, width=.0035)
        # The little bolted cover just below the shoulder in c07 is
        # partly behind the guideway. Its lower limit is estimated.
        plate = [(4.376, .862), (4.376, 1.078), (4.537, 1.089), (4.537, .862)]
        self.seam((self.side(sign, d, y) for d, y in outline(plate, bend=.012)),
                  .0032, mat='reflector', closed=True)
        for d in (4.394, 4.519):
            for y in (1.050, .979, .889):
                self.fastener(self.side(sign, d, y), .008)
        self.covers(sign)

    def covers(self, sign):
        """A deeper inner skin remains visible through two openings.
        Width of the aft cutout and everything near the belly are estimates."""
        side = Vector((sign, 0., 0.))
        def outer(d, v):
            h = float(S.BAY_LOW(d))-.053
            w = (d-S.BAY[0])/(S.BAY[1]-S.BAY[0])
            x = 1.391 - .022*w - .049*v - .018*v*v
            return Vector((x*sign, h-.296*v, S.NOSE_TIP-d))

        def panel(a, b):
            # Fold the sides back to the cab. The same flat is also the
            # bearing surface for the exposed heads of the cover screws.
            args = (0., .058, .82, 1.)
            p, q = [[outer(d, v) for v in args] for d in (a, b)]
            n = Vector((sign, -.20, 0.)).normalized()
            for i, (u, v, x, y) in enumerate(zip(p, p[1:], q, q[1:])):
                self.face([u, v, y, x], 'reflector' if i == 0 else 'end', n)
            for d, section in ((a, p), (b, q)):
                f = 1. if d == a else -1.
                for u, v in zip(section, section[1:]):
                    m = self.side(sign, d, u.y)[0]-.004*side
                    k = self.side(sign, d, v.y)[0]-.004*side
                    out = (0., 0., f)
                    self.face([u, m, k, v], 'end', out, False)
                if b-a > .11:
                    self.fastener((outer(d+.042*f, .74), n), .012)
            for i, out in ((0, 1.), (-1, -1.)):
                u, v = p[i], q[i]
                self.face([u, v, v-.119*side, u-.119*side], 'hood', (0., out, 0.), False)
            if b-a > .11:
                for t in steps(max(2, round((b-a-.106)/.238))):
                    self.fastener((outer(a+.053+t*(b-a-.106), .21), n), .010)
            else:
                self.fastener((outer((a+b)/2, .14), n), .0095)

        def opening(a, b):
            # Back plate follows the recessed shell. Its edges overlap
            # the turned-in flanges, keeping out any sliver of white.
            ds = [a-.015 + (b-a+.03)*t for t in steps(8)]
            rows = []
            for t in steps(6):
                row = []
                for d in ds:
                    y = outer(d, t).y
                    row.append(self.side(sign, d, y)[0] + .005*side)
                rows.append(row)
            for p, q in zip(rows, rows[1:]):
                for u, v, x, y in zip(p, p[1:], q, q[1:]):
                    self.face([u, v, y, x], 'camera', side)
            for d, f in ((a, -1.), (b, 1.)):
                self.seam(((outer(d+.014*f, t), side) for t in steps(5)),
                          .026, mat='body', lift=.005)
            # The top edge of the access opening is rolled inwards.
            self.seam(((outer(d, 0.), side) for d in ds), .021, mat='reflector')
            for z in (0., 1.):
                p, q = outer(a, z), outer(b, z)
                self.face([p, q, q-.132*side, p-.132*side], 'hood', (0., 2*z-1, 0.), False)

        # The sheet below the taper rolls over onto the first dark
        # cover. Use the same side profile as the panel, including the
        # lean towards the belly. Its two exposed corners catch the sun.
        last = None
        for t in steps(7):
            d = 5.688+(6.19-5.688)*t
            row = []
            for v in (0., .3, .7, 1.):
                q = outer(d, v)
                p = self.side(sign, d, q.y)[0]-.005*side
                row.append(p.lerp(q, t*t*(3.-2.*t)))
            if last:
                for a, b, u, v in zip(last, last[1:], row, row[1:]):
                    self.face([a, b, v, u], 'body', side)
                for i, y in ((0, 1.), (-1, -1.)):
                    a, b = last[i], row[i]
                    self.face([a, b, b-.100*side, a-.100*side], 'end', (0., y, 0.), False)
            last = row
        self.seam(((outer(6.19, t), side) for t in steps(6)), .016, lift=.004)
        for v in (.12, .77):
            self.fastener((outer(6.19, v)+.005*side, side), .016, True)

        # A local doubler with a scalloped edge and two larger sockets
        # at the front of the opening. Keep the bolt heads on the lip.
        def pad(t, bottom):
            d = 6.263+.831*t
            v = -.106 if not bottom else .086+.118*math.sin(math.pi*t)**2
            return outer(d, v)+side*(.014+.012*math.sin(math.pi*t)**2)

        p, q = pad(0., False), pad(0., True)
        for i in range(1, 11):
            u, v = pad(i/10, False), pad(i/10, True)
            self.face([p, q, v, u], 'body', side)
            self.face([p, u, u-.045*side, p-.045*side], 'body', (0., 1., 0.))
            self.face([q, v, v-.046*side, q-.046*side], 'reflector', (0., -1., 0.))
            p, q = u, v
        for t in (0., 1.):
            p, q = pad(t, False), pad(t, True)
            self.face([p, q, q-.046*side, p-.045*side], 'body', (0., 0., 1.-2*t))
        for t in (.081, .919):
            self.fastener((pad(t, True).lerp(pad(t, False), .40), side), .021, True)
        for a, b in ((6.19, 7.15), (7.80, 8.75), (8.76, 9.60), (9.61, 10.54),
                     (10.55, 11.44), (11.45, 12.135), (12.442, 12.54)):
            panel(a, b)
        opening(7.15, 7.80)
        opening(12.135, 12.442)
        # Short, pale elbow visible in the first opening in c07.
        # Its unseen end returns into the dark backing plate.
        last = None
        for t in steps(9):
            a = t*.64*math.pi
            cen = outer(7.12+.412*math.sin(a), .52-.094*math.sin(a)) - side*(.025+.052*(1.-math.cos(a)))
            normal = Vector((sign*.412*math.cos(a), 0., -.052*math.sin(a))).normalized()
            row = [cen+.022*(math.cos(q)*normal+Vector((0., math.sin(q), 0.)))
                   for q in (i*math.tau/7 for i in range(7))]
            if last:
                for i, p in enumerate(row):
                    self.face([last[i-1], last[i], p, row[i-1]], 'body', p-cen)
            last = row

    def grille(self, sign):
        """Four slots, seen nearly edge-on in c07. The top and bottom
        ones are shorter. A turned white lip frames the dark reveal."""
        side = Vector((sign, 0., 0.))
        def rim(u, y):
            d = S.grille_d(y)+u
            w = min(1.445, 1.453 - .290*(y-1.68)**2 - .052*max(0., y-1.79))
            return Vector((sign*w, y, S.NOSE_TIP-d))

        def back(u, y):
            p = self.side(sign, S.grille_d(y)+u, y)[0]
            return p+.006*side

        slots = [(1.620, 1.672, .095), (1.693, 1.790, .113),
                 (1.809, 1.903, .113), (1.923, 1.958, .091)]
        y0, y1 = 1.577, 2.003
        prev = y0
        def flange(left, right, foot, head):
            self.face([rim(left, foot), rim(right, foot),
                       rim(right, head), rim(left, head)], 'body', side)

        for a, b, width in slots:
            flange(-.156, .156, prev, a)
            for s in (-1, 1):
                flange(s*width, s*.156, a, b)
            # The inset varies across the vent. Following it with one
            # quad leaves a small white island in the third slot.
            xs = [width*(2*t-1) for t in steps(6)]
            ys = [a+(b-a)*t for t in steps(3)]
            rows = [[back(u*.91, y+.004*(1.-2.*(y-a)/(b-a))) for u in xs] for y in ys]
            for p, q in zip(rows, rows[1:]):
                for r, l, h, k in zip(p, p[1:], q, q[1:]):
                    self.face([r, l, k, h], 'camera', side)
            for j, y in ((0, a), (-1, b)):
                for i, u in enumerate(xs[1:]):
                    self.face([rim(xs[i], y), rim(u, y), rows[j][i+1], rows[j][i]],
                              'body' if j == 0 else 'end', (0., 1 if j == 0 else -1, 0.), False)
            for j in (0, -1):
                for i, y in enumerate(ys[1:]):
                    self.face([rim(xs[j], ys[i]), rim(xs[j], y), rows[i+1][j], rows[i][j]],
                              'end', (0., 0., -1 if j == 0 else 1), False)
            prev = b
        flange(-.156, .156, prev, y1)
        border = [(-.156, y0), (.156, y0), (.156, y1), (-.156, y1)]
        path = list(outline(border, bend=.008, step=.048))
        self.seam(((rim(u, y), side) for u, y in path), width=.0035, mat='reflector', closed=True)
        for i, (u, y) in enumerate(path):
            v, z = path[i-1]
            outward = Vector((0., v-u, z-y))
            self.face([rim(v, z), rim(u, y), back(u, y)-.008*side, back(v, z)-.008*side],
                      'body', outward, False)
        for y in (y0+.021, y1-.021):
            for u in (-.127, -.042, .042, .127):
                self.fastener((rim(u, y), side), .0065)

    def ports(self, sign):
        """Paired triangular mouths below the end of the stripe, c07.
        Angle of the lips and the depth in the wall's shadow are estimates."""
        side = Vector((sign, 0., 0.))
        for a, b, c in (((15.59, 1.324), (16.002, 1.437), (16.263, 1.196)),
                        ((16.638, 1.026), (15.933, 1.162), (16.422, .887))):
            a, b, c = Vector(a), Vector(b), Vector(c)

            def point(t, f, lift):
                v = a.lerp(b.lerp(c, t), f)
                return self.side(sign, *v)[0] + lift*side

            tip = point(.5, 0., .004)
            prev = None
            for t in steps(10):
                row = [tip] + [point(t, i/5, .0045) for i in range(1, 6)]
                row.extend([point(t, .968, .024), point(t, 1.03, .031), point(t, 1.1, -.004)])
                if prev:
                    self.face([tip, prev[1], row[1]], 'camera', side)
                    for i in range(1, len(row)-1):
                        n = side if i != 5 else tip-row[5]
                        self.face([prev[i], prev[i+1], row[i+1], row[i]],
                                  'camera' if i < 5 else 'body', n)
                else:
                    self.face(row[5:], 'body', (0., 1., 0.), False)
                prev = row
            self.face(prev[5:], 'body', (0., -1., 0.), False)

        # A small screwed inspection plate aft of the vent (c04).
        front, rear = 13.18, 13.62
        edge = [(front, 1.298), (front, 1.715), (rear, 1.715), (rear, 1.298)]
        self.seam((self.side(sign, d, y) for d, y in outline(edge)), .0035, mat='reflector', closed=True)
        for t in steps(5):
            for y in (1.327, 1.69):
                self.fastener(self.side(sign, front+.027+t*(rear-front-.054), y), .005)
        for d in (front+.027, rear-.027):
            for t in steps(3):
                self.fastener(self.side(sign, d, 1.398+.220*t), .005)

    def ridge(self):
        """Transverse row across the blue stripes and a pair of
        longitudinal joints. Pitch and diameter estimated on c07."""
        d = 13.313
        edge = [(-.619, d-.043), (.619, d-.043), (.619, d+.043), (-.619, d+.043)]
        self.seam((self.top(*v) for v in outline(edge, bend=.025)), .004, closed=True)
        for t in steps(16):
            hit = self.top(.584*(2*t-1), d)
            p, n = hit
            u = Vector((0., 0., 1.)).cross(n).normalized()
            v = n.cross(u)
            rim = [math.cos(a)*u + math.sin(a)*v for a in (i*math.tau/8 for i in range(8))]
            lip = [p + .0025*n + e*.019 for e in rim]
            head = [p + .009*n + e*.015 for e in rim]
            for i in range(len(rim)):
                self.face([lip[i-1], lip[i], head[i], head[i-1]], 'end', n)
            self.face(head, 'hood', n, False)
        for s in (1, -1):
            self.seam((self.top(s*.695, d-.52+1.88*t) for t in steps(38)), .0035)
            for t in steps(17):
                self.fastener(self.top(s*.655, d-.465+1.77*t), .0075)


def build(part, shell):
    surface = Panels(part, shell)
    surface.lamps()
    surface.faceplate()
    surface.bonnet()
    surface.ridge()
    for s in (-1, 1):
        surface.grille(s)
        surface.ports(s)

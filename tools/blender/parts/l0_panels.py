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
        uv = self.white if mat == 'body' else (0., 0.)
        self.part.face_uv(pts, 'l0_'+mat, [uv]*len(pts), smooth=smooth, out=out)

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
            # Keep the many small fasteners cheap. A shallow countersink
            # gives a light and a shaded side even on a white shell.
            for i in range(count):
                self.face([rim[i-1], rim[i], c-.0013*n], 'reflector', n, False)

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

"""Early painted-aluminium cars, measured on the RailFile scans in
fitdata/keikyu/sides.py. Crew windows are actual openings. Passenger
glass keeps the reflection and parallax shader on kb_side_{cab,middle}.
"""
import math

from cab_n1000 import triangles
from shape_n1000 import rect

START = 6.55
BAND_END = 7.314
WIDE = (1.497, 3.906)
END = (6.907, 8.449)
MID = (WIDE[0]+WIDE[1])/2
GAP = .075
DOOR_WIN = (.35, .905)
SIDE_NUMBER = 2.70


# The cab's side texture ends at z=7.998, leaving a clean margin.
# Put the access sign in that margin for both flanks. A single stamp
# on the body itself would mirror the figure on one side of the train.
BADGE = (8.406, 2.632, .52)
BADGE_POS = (4.55, 2.804, .157, .174)


def badge_pixels(canvas):
    """Draw the small blue and white wheelchair plaque with strokes.
    The two small photos of the original show only one, at this height.
    No newer second sticker below it.
    """
    import numpy as np
    cx, cy, size = BADGE
    pad = size*.64
    use = (abs(canvas.U-cx) < pad) & (abs(canvas.V-cy) < pad)
    x = .5+(canvas.U[use]-cx)/size
    y = .5-(canvas.V[use]-cy)/size
    dot = np.hypot(x-.391, y-.186) - .089
    ring = abs(np.hypot(x-.386, y-.641)-.238)-.042
    # Leave the rim open behind the seated figure.
    sd = np.minimum(dot, np.where((x>.346) & (y<.634), 1., ring))
    for x0, y0, x1, y1 in ((.39,.31,.435,.567), (.42,.41,.593,.41),
                           (.435,.567,.665,.567), (.665,.567,.786,.788), (.786,.788,.869,.749)):
        dx, dy = x1-x0, y1-y0
        t = np.clip(((x-x0)*dx+(y-y0)*dy)/(dx*dx+dy*dy), 0., 1.)
        sd = np.minimum(sd, np.hypot(x-x0-dx*t, y-y0-dy*t)-.041)
    white = canvas.cover(sd, canvas.px/size)[:, None]
    canvas.rgb[use] = (.045, .388, .676)*(1-white)+(.97, .97, .965)*white
    canvas.rough[use] = .37


def fixed_windows(cab):
    for u in (-MID, MID):
        yield u-WIDE[1]+MID, u+WIDE[1]-MID
    yield -END[1], -END[0]
    if not cab:
        yield END


class Side:
    def __init__(self, part, side):
        import body_n1000 as B
        self.b, self.part, self.s = B, part, side
        self.normal = (self.s, 0., 0.)

    def row(self, poly, lift):
        return [(self.s*(self.b.HW+lift), y, z) for z, y in poly]

    def face(self, points, mat, out=None, uv=None):
        self.part.face_uv(points, 'kb_'+mat, uv or [(0, 0)]*len(points), smooth=False, out=out or self.normal)

    def trim(self, a, b, mat):
        for i, q in enumerate(a):
            self.face([a[i-1], q, b[i], b[i-1]], mat)

    def edge(self, poly, start, end, mat, inward=False):
        a, b = self.row(poly, start), self.row(poly, end)
        d = -1 if inward else 1
        for i, (z, y) in enumerate(poly):
            u, v = poly[i-1]
            self.face([a[i-1], a[i], b[i], b[i-1]], mat, (0., d*(u-z), d*(y-v)))

    def sheet(self, outline, mat, lift, holes=(), body=None):
        for tri in triangles(outline, holes, spacing=None):
            pts = self.row(tri, lift)
            self.face(pts, mat, uv=[body.side_uv(z, y) for z, y in tri] if body else None)

    def box(self, mat, za, zb, ya, yb, lo, hi, rounding=0.):
        a, b = sorted((self.s*(self.b.HW+lo), self.s*(self.b.HW+hi)))
        self.part.box('kb_'+mat, a, b, ya, yb, min(za, zb), max(za, zb), rounding, 1)

    def cab_pane(self, z, y, w, h, r, lift):
        def frame(edge):
            return rect(z, y, w-edge*2, h-edge*2, max(.012, r-edge), 5)
        outer, bead, inner = frame(0.), frame(.011), frame(.024)
        self.trim(self.row(outer, lift), self.row(bead, lift+.003), 'sill')
        self.trim(self.row(bead, lift+.003), self.row(inner, lift-.003), 'bellows')
        self.edge(inner, lift-.003, lift-.043, 'frame', True)
        f, b = lift-.010, lift-.020
        sheet = frame(.021)  # 3 mm under the bead, as on the screen
        for tri in triangles(sheet, spacing=None):
            self.face(self.row(tri, f), 'cab_glass')
            self.face(self.row(tri, b), 'cab_glass', (-self.s, 0., 0.))
        self.edge(sheet, f, b, 'cab_glass')
        return outer

    def grab(self, z, a, b, lift):
        x = self.s*(self.b.HW+lift)
        self.part.cylinder('kb_chrome', (x, (a+b)/2, z), .010, b-a, 'y', 10)
        for y in (a+.007, b-.007):
            self.part.cylinder('kb_sill', (x-self.s*.026, y, z), .009, .052, 'x', 8)
            self.part.cylinder('kb_sill', (x-self.s*.049, y, z), .016, .009, 'x', 8)

    def crew(self, body):
        self.badge(body)
        b = self.b
        za, zb = START, b.CAB_JOIN
        ys = sorted(y for x, y, *_ in body.ring if abs(x-b.HW) < .00001 and b.SILL <= y <= b.DOOR_TOP)
        assert ys[0] == b.SILL and ys[-1] == b.DOOR_TOP
        border = [(zb, y) for y in ys] + [(za, y) for y in ys[::-1]]
        x0, x1, y0, y1 = b.CREW_DOOR
        z, y = (x0+x1)/2, (y0+y1)/2
        door = rect(z, y, x1-x0, y1-y0, .052, 5)
        panel = rect(z, y, x1-x0-.018, y1-y0-.022, .043, 5)
        z0, z1 = b.SMALL_WINDOW
        small = self.cab_pane((z0+z1)/2, 2.398, z1-z0, .916, .052, 0.)
        window = self.cab_pane(z+.007, 2.363, .376, .853, .055, -.031)
        self.sheet(border, 'side_cab', 0., [door, small], body)
        self.edge(door, 0., -.037, 'red', True)
        self.trim(self.row(door, -.037), self.row(panel, -.031), 'bellows')
        self.sheet(panel, 'red', -.031, [window])
        self.box('sill', z-.162, z+.177, 2.406, 2.428, -.061, -.054)
        self.box('sill', x0, x1, y0-.012, y0, -.052, .005)
        self.box('frame', z-.16, z-.044, 1.198, 1.224, -.031, -.027)
        # Two short step grips and a hand at the sliding sash.
        for end in (x0+.039, x1-.039):
            self.grab(end, 1.308, 1.618, .020)
            self.grab(end, 2.128, 2.428, .020)
        self.box('hinge', x0+.019, x0+.062, 1.781, 1.865, -.031, -.017, .005)
        self.box('chrome', x0+.041, x0+.171, 1.824, 1.843, -.012, .015, .004)
        self.part.cylinder('kb_sill', (self.s*(b.HW-.008), 1.837, x0+.042), .016, .033, 'x', 12)
        self.part.cylinder('kb_sill', (self.s*(b.HW-.022), 1.717, x0+.042), .017, .023, 'x', 10)

    def trim_window(self, z, width, y0, y1, r, x, depth):
        # Rubber proud of the red paint with a narrow polished return.
        def hoop(inset, lift):
            return self.row(rect(z, (y0+y1)/2, width-2*inset, y1-y0-2*inset,
                                 r-inset, 3), x+lift)
        outer = hoop(.0, .001)
        bevel = hoop(.006, .005)
        self.trim(outer, bevel, 'sill')
        self.trim(bevel, hoop(depth, .002), 'bellows')

    def fittings(self, cab):
        b = self.b
        # Full-height black 75 mm mullion. A single outer gasket surrounds
        # both panes, with a rolled aluminium rail on the inner edge.
        for centre in (-MID, MID):
            self.trim_window(centre, WIDE[1]-WIDE[0], *b.WIN, .043, 0., .017)
            self.box('frame', centre-GAP/2, centre+GAP/2, b.WIN[0]+.016, b.WIN[1]-.016, .0, .005)
            self.box('under', centre-.011, centre+.011, b.WIN[0]+.012, b.WIN[1]-.012, .005, .010)
        for sign in ((-1,) if cab else (-1, 1)):
            self.trim_window(sign*sum(END)/2, END[1]-END[0], *b.WIN, .045, 0., .017)
        for centre in b.DOORS:
            for direction in (-1, 1):
                z = centre+direction*b.DOOR_W/4
                w, h = DOOR_WIN
                self.trim_window(z, w, 1.945, 1.945+h, .064, -b.DOOR_DEPTH, .014)
                end = centre+direction*b.DOOR_W/2
                self.box('frame', end, end-.013*direction, b.SILL, b.DOOR_TOP, -.035, -.019)
                self.box('sill', end, end-.008*direction, b.SILL, b.DOOR_TOP, -.019, .001)
            self.box('under', centre-.017, centre+.017, b.SILL+.01, b.DOOR_TOP, -.035, -.024)
            a, d = centre-b.DOOR_W/2, centre+b.DOOR_W/2
            self.box('sill', a, d, b.SILL-.020, b.SILL+.006, -.036, .006)
            self.box('frame', a, d, b.SILL+.006, b.SILL+.009, -.017, -.010)
            self.box('sill', a+.002, d-.002, b.DOOR_TOP-.013, b.DOOR_TOP, -.034, .001)
            # Drain outlet at each end of the sill.
            for z in (a+.025, d-.025):
                self.box('under', z-.013, z+.013, b.SILL-.014, b.SILL-.006, .006, .007)
        for z in (-3.63, 3.63):
            self.part.cylinder('kb_frame', (self.s*(b.HW+.006), 3.113, z), .031, .014, 'x', 10)
            self.part.cylinder('kb_chrome', (self.s*(b.HW+.017), 3.113, z), .021, .011, 'x', 10)

    def badge(self, body):
        z, y, w, h = BADGE_POS
        a, b, size = BADGE
        corners = [(-.5,-.5), (.5,-.5), (.5,.5), (-.5,.5)]
        self.face(self.row([(z-self.s*w*u, y+h*v) for u,v in corners], .0015),
                  'side_cab', uv=[body.side_uv(a+size*u, b+size*v) for u,v in corners])

    def serial(self, number):
        """Bare-metal car number below the large pair of windows (c1017a).
        Four simple plate shapes including the trailer's 2, upright on
        the flank unlike the slanted three digits on the front.
        """
        def ring(dz, y, a, b):
            def oval(u, v):
                return [(dz+u*math.cos(i*math.pi/7), y+v*math.sin(i*math.pi/7)) for i in range(14)]
            self.trim(self.row(oval(a, b), .0022), self.row(oval(a-.014, b-.014), .0022), 'sill')

        for i, n in enumerate(number):
            z, y = self.s*(SIDE_NUMBER-(i-1.5)*.119), 1.275
            if n == '0':
                ring(z, y, .049, .064)
            elif n == '8':
                ring(z, y+.029, .043, .035)
                ring(z, y-.028, .048, .037)
            elif n == '1':
                self.box('sill', z-.008, z+.008, y-.063, y+.063, -.001, .003)
            else:
                assert n == '2'
                # Bent top rail, diagonal and flat foot of the 2.
                def outline(inner):
                    d = .014 if inner else 0.
                    pts = [(-.044+d, .019)]
                    for j in range(11):
                        t = math.pi-3.69*j/10
                        pts.append(((.044-d)*math.cos(t), .027+(.037-d)*math.sin(t)))
                    pts += [(-.044+d*2, -.050+d*.2), (-.044+d*2, -.064+d), (.044, -.064+d)]
                    return self.row([(z-self.s*u, y+v) for u, v in pts], .0022)
                outer, inner = outline(False), outline(True)
                for i in range(1, len(outer)-1):
                    self.face([outer[i-1], outer[i], inner[i], inner[i-1]], 'sill')
                self.box('sill', z-.044, z+.044, y-.064, y-.050, -.001, .003)


def gangway(part, sign):
    """Narrow anti-fall shields, grab irons and jumper cabinets on each
    end. The shields follow the end that carries them when the cars turn.
    k02 shows the detail at the upper fold and the separation of the two
    shields. Both cable colours and the inner wall are estimates.
    """
    end = 8.75*sign

    def block(mat, x0, x1, y0, y1, a, b):
        zs = sorted((end+sign*a, end+sign*b))
        part.box('kb_'+mat, *sorted((x0, x1)), y0, y1, *zs)

    for side in (-1, 1):
        def blade(u, z, y):
            return (side*u, y, end+sign*z)
        # Bent sheet with return, central thickening and two fixings.
        points = [(1.313, -.008), (1.336, -.008), (1.368, .027), (1.379, .050),
                  (1.379, .139), (1.369, .166), (1.353, .166), (1.353, .051)]
        for i, ab in enumerate(points):
            p, q = ab
            a, b = points[i-1]
            hull = [blade(a, b, 1.134), blade(p, q, 1.134), blade(p, q, 2.324), blade(a, b, 2.324)]
            part.face_uv(hull, 'kb_bellows', [(0, 0)]*4, out=(side*((p+a)/2-1.352), 0., sign*((q+b)/2-.069)))
        for y, norm in ((1.134, -1.), (2.324, 1.)):
            for i, (p, q) in enumerate(points):
                part.face_uv([blade(1.358, .049, y), blade(*points[i-1], y), blade(p, q, y)], 'kb_bellows',
                             [(0, 0)]*3, out=(0., norm, 0.), smooth=False)
        for y in (1.16, 2.28):
            block('frame', 1.257*side, 1.348*side, y-.024, y+.024, -.012, .04)
        for y in (2.52, 2.91, 3.26):
            row = [blade(a, d, y) for a, d in ((.96, 0.), (.96, .060), (1.172, .060), (1.172, 0.))]
            for a, b in zip(row, row[1:]):
                part.beam('kb_red', a, b, .013, .013)
        # Hinged boxes behind the shields, then straps and flanges on
        # the inner bellows, seen over the side shields from the platform.
        block('red', .857*side, 1.106*side, 1.82, 2.736, -.007, .111)
        block('under', .866*side, 1.10*side, 1.84, 2.722, .109, .114)
        block('red', .872*side, 1.094*side, 1.846, 2.716, .114, .126)
        for y in (1.565, 2.129, 2.731):
            block('frame', .590*side, .606*side, y, y+.032, .016, .232)
        block('frame', .605*side, .634*side, 1.122, 3.135, -.005, .036)
        for y in (1.239, 2.024, 3.048):
            part.cylinder('kb_sill', blade(.619, .041, y), .012, .018, 'z', 6)

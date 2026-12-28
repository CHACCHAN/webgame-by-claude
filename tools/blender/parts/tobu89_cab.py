"""Bent cab sheets and real apertures for the two current Tobu families.

The same parting lines describe the glass edge and its rubber bead. All
front panels are in car (x, y), conformed to the series' own developed
surface. The fairing runs from the outer edge of that surface back to
the actual roof and sides. See fitdata/tobu-face for image measurements.
"""
import math

import roof_n1000 as RN
import tobu30000_body as T30
import tobu89_paint as paint
import tobu89_side as side

FWD = (0., 0., 1.)
UP = (0., 1., 0.)
DOWN = (0., -1., 0.)
LAMP_BACK = -.032


def between(a, b, t):
    return tuple(x+(y-x)*t for x, y in zip(a, b))


def across(a, b, n):
    return [a+(b-a)*i/n for i in range(n+1)]


class Cab:
    def __init__(self, part, src):
        self.part, self.src, self.art = part, src, src.ART
        self.p, self.mm = src.P, RN._Mesh(part)
        self.edge = src.edge
        self.foot, self.waist = (1.12, 1.656) if self.art else (.918, 2.07)
        self.brow = 3.37 if self.art else 3.356

    def point(self, x, y, lift=0.):
        return x, y, self.src.front(x, y) + lift

    def sheet(self, pts, mat, out=FWD, smooth=True, uv=None):
        poly = []
        for q in pts:
            if not poly or math.dist(q, poly[-1]) > .00001:
                poly.append(q)
        if len(poly) > 2 and math.dist(poly[0], poly[-1]) < .00001:
            poly.pop()
        if len(poly) < 3:
            return
        if uv:
            tex = [uv(x, y, z) for x, y, z in poly]
        elif mat in paint.COATS and (self.art or mat != 'white'):
            tex = [paint.solid(mat)] * len(poly)
            mat = 'face'
        else:
            tex = [(0., 0.)] * len(poly)
        self.part.face_uv(poly, self.p+mat, tex, smooth=smooth, out=out)

    def strip(self, a, b, mat, out=FWD, smooth=True, uv=None):
        assert len(a) == len(b)
        for i in range(1, len(a)):
            self.sheet([a[i-1], a[i], b[i], b[i-1]], mat, out, smooth, uv)

    def panel(self, x0, x1, y0, y1, mat, lift=0., uv=None, n=6):
        xs = across(x0, x1, n)
        self.strip([self.point(x, y0, lift) for x in xs], [self.point(x, y1, lift) for x in xs],
                   mat, uv=uv)

    def wrap(self, rect, mat, tex, lift, n=8):
        x0, x1, y0, y1 = rect
        u0, v0, u1, v1 = tex

        def uv(x, y, z):
            return (u0+(x-x0)*(u1-u0)/(x1-x0), v0+(y-y0)*(v1-v0)/(y1-y0))
        self.panel(*rect, mat, lift, uv, n)

    def columns(self, y):
        w = self.edge(y)
        if self.art:
            return (-w, -w+.010, -.582, -.476, w-.017, w)
        return (-w, -w+.042, -.764, -.654, -.052, .052, w-.038, w)

    def join_rows(self, a, b, mat, out=FWD):
        # Triangle zipper between two increasing sequences. Even where
        # their splits differ, every edge has a twin (also after packing).
        i = j = 0
        while i+1 < len(a) or j+1 < len(b):
            if j+1 == len(b) or i+1 < len(a) and a[i+1][0] < b[j+1][0]:
                self.sheet([a[i], a[i+1], b[j]], mat, out)
                i += 1
            else:
                self.sheet([a[i], b[j], b[j+1]], mat, out)
                j += 1

    def grid(self):
        # Every window is one column wide, with the same edges as the
        # adjoining mask. The 80000 has an offset escape door. The
        # 90000 has an additional pane on the other side of that door.
        if self.art:
            ys = (1.656, 1.785, 2.021, 2.438, 2.82, 3.099, 3.154, 3.37)
            panes = {1: (1.785, 3.099), 3: (2.021, 3.099)}
            divisions = (1, 6, 3, 14, 1)
        else:
            ys = (2.07, 2.49, 2.906, 2.944, 3.066, 3.164, 3.356)
            panes = {1: (2.07, 2.906), 3: (2.07, 2.944), 5: (2.07, 2.906)}
            divisions = (1, 5, 2, 6, 2, 11, 1)

        def edge(i, y, depth=0.):
            a, b = self.columns(y)[i:i+2]
            return [self.point(x, y, depth) for x in across(a, b, divisions[i])]

        def station(y):
            row = [p for k in range(len(divisions)) for p in edge(k, y)[:-1]]
            return row + [edge(len(divisions)-1, y)[-1]]

        self.brow_row = station(ys[-2])
        if self.art:
            half = self.beam8()
            self.join_rows([self.point(x, self.waist) for x in [-q for q in half[:0:-1]]+half],
                           station(ys[1]), 'enamel')
        else:
            self.join_rows(self.under_row(1.821), station(self.waist), 'navy')

        for i in range(len(divisions)):
            limits = panes.get(i)
            perimeter = []
            for lo, hi in zip(ys, ys[1:]):
                if hi == self.brow or self.art and lo == self.waist:
                    continue
                if limits and lo >= limits[0] and hi <= limits[1]:
                    if not perimeter:
                        perimeter += edge(i, lo)
                    a, b = edge(i, lo), edge(i, hi)
                    perimeter.append(b[-1])
                    for d, out in ((-.010, FWD), (-.023, (0., 0., -1.))):
                        # Give both surfaces of the warped pane the
                        # same diagonal. Reversed winding alone lets the
                        # exporter choose different ones near the bend.
                        a, b = edge(i, lo, d), edge(i, hi, d)
                        for k in range(1, len(a)):
                            self.sheet([a[k-1], a[k], b[k]], 'cab_glass', out)
                            self.sheet([a[k-1], b[k], b[k-1]], 'cab_glass', out)
                else:
                    self.strip(edge(i, lo), edge(i, hi), 'enamel')
            if not limits:
                continue
            lo, hi = limits
            perimeter.extend(edge(i, hi)[-2::-1])
            perimeter.extend(edge(i, y)[0] for y in reversed(ys) if lo < y < hi)
            self.gasket(perimeter)

        # A small metal rail over the break between the glazing and the
        # coloured sheet, including the bottom edge of the gangway pane.
        if not self.art:
            self.panel(-1.28, 1.28, 2.067, 2.083, 'frame', .006, n=24)
        return ys

    def gasket(self, rim):
        # Step back from the rolled lip to the recessed pane. The inside
        # of the reveal hides the edge also at oblique viewing angles.
        a, b = min(p[0] for p in rim), max(p[0] for p in rim)
        lo, hi = min(p[1] for p in rim), max(p[1] for p in rim)
        centre = ((a+b)/2, (lo+hi)/2)

        def offset(delta, depth):
            return [(x + (centre[0]-x)*2*delta/(b-a), y + (centre[1]-y)*2*delta/(hi-lo), z+depth)
                    for x, y, z in rim]

        inner = offset(.012, -.010)
        lip = offset(.004, .005)
        back = offset(0., -.023)
        glass = offset(0., -.010)
        for j, pt in enumerate(rim):
            sideway = (centre[0]-pt[0], centre[1]-pt[1], .15)
            for before, after, mat, out in ((rim, lip, 'frame', FWD), (lip, inner, 'rubber', sideway),
                                             (glass, back, 'cab_glass', (-sideway[0], -sideway[1], 0.)),
                                             (inner, back, 'rubber', sideway)):
                self.sheet([before[j-1], before[j], after[j], after[j-1]], mat, out, False)

    @staticmethod
    def beam8():
        return [0., .20, .40, .496, .532, .582, .65, .76, .87, 1.002, 1.088]

    def under_beam(self, x, y):
        # r002: the centre of the buffer beam steps back relative to
        # the corners and is relieved behind the drawbar.
        t = max(0., min(1., (1.114-y)/.033))
        notch = max(0., min(1., (.315-abs(x))/.075))
        h = y+max(0., 1.011-y)*notch*.91
        setback = t*.122*max(0., min(1., (.876-abs(x))/.054))
        return self.point(x, h, -setback)

    def under_row(self, y):
        w = self.edge(y)
        t = max(0., min(1., (1.096-y)/.178))
        opening = 1.075 + .248*(1-math.sqrt(1-t*t))
        half = [0., .12, .24, .315, .44, .565, .694, .82, .878, .97, 1.07, opening, w]
        return [self.under_beam(x, y) for x in [-u for u in half[:0:-1]] + half]

    def chin(self):
        if self.art:
            # The two colours intersect just above the bottom corners.
            # Form the folds as separate paint panels, including the
            # change in the slope of the metal where the escape door ends.
            half = self.beam8()
            xs = [-x for x in half[:0:-1]] + half
            for x0, x1 in zip(xs, xs[1:]):
                def line(x):
                    return [self.point(x, y) for y in (
                        self.foot,
                        1.392 + .264*max(0., (abs(x)-.532)/.556),
                        1.486 + .170*abs(x)/1.088,
                        self.waist)]
                a, b = line(x0), line(x1)
                bend0, bend1 = [self.point(x, self.src.fold(x)) for x in (x0, x1)]
                self.sheet([a[0], b[0], bend1, bend0], 'silver', smooth=False)
                self.sheet([bend0, bend1, b[1], a[1]], 'silver')
                self.sheet([a[2], b[2], b[3], a[3]], 'enamel')
                if 0. <= x0 < .532:
                    q, r = [self.point(x, 1.486-.094*x/.532) for x in (x0, x1)]
                    self.sheet([a[1], b[1], r, q], 'blue')
                    self.sheet([q, r, b[2], a[2]], 'lime')
                else:
                    self.sheet([a[1], b[1], b[2], a[2]], 'blue' if x1 <= 0. else 'lime')
            return (self.foot, 1.392, self.waist)
        ys = (.918, .954, 1.016, 1.081, 1.114, 1.194, 1.348, 1.60, 1.821, 2.07)
        for lo, hi in zip(ys, ys[1:]):
            if hi == self.waist:
                continue
            # Lower fillet of the blue overlaps the ends of the grey beam.
            a, b = self.under_row(lo), self.under_row(hi)
            for i in range(1, len(a)):
                metal = hi <= 1.081 and i not in (1, len(a)-1)
                self.sheet([a[i-1], a[i], b[i], b[i-1]], 'skirt_bar' if metal else 'navy',
                           smooth=hi > 1.114 or hi <= 1.081)
        return ys

    def cheek(self, sign, y):
        # Fold the silver strip away from the black glass. At the foot
        # of the 80000 it flares out into the two triangular cheeks.
        x = self.edge(max(self.waist, y)) if self.art else self.edge(y)
        a = self.point(sign*x, y)
        if self.art:
            t = min(1., max(0., (1.656-y)/.536))
            b = self.point(sign*(x+.067+.123*t), y, -.019*t)
            c = self.point(sign*(x+.077+.156*t), y, -.042*t-.004)
            d = (sign*1.354, y, c[2]-.070)
        else:
            b = self.point(sign*(x+.011), y, -.002)
            c = (sign*(x+.028), y, b[2]-.014)
            d = (sign*(1.353+.017*max(0., (1.16-y)/.242)), y, c[2]-.046)
        outer = side.HW if y >= .992 else (1.367 if y <= .918 else 1.38)
        q = (sign*outer, min(y, side.EAVE), side.JOIN)
        e = (sign*(outer-.005), y, min(d[2]-.061, side.JOIN+.14))
        f = (sign*outer, y, min(e[2]-.012, side.JOIN+.056))
        return [a, b, c, d, e, f, q]

    def jamb(self, pts, mat, smooth):
        # Cut the access door out of the folded cheek. A strip placed
        # above this surface disappeared at the twisted corner in b04.
        def split(poly, axis, cut):
            lower, upper = [], []
            for i, a in enumerate(poly):
                b = poly[i-1]
                if (a[axis]-cut)*(b[axis]-cut) < 0:
                    p = between(b, a, (cut-b[axis])/(a[axis]-b[axis]))
                    lower.append(p)
                    upper.append(p)
                if a[axis] <= cut:
                    lower.append(a)
                if a[axis] >= cut:
                    upper.append(a)
            return lower, upper

        out = (-.82, 0., 1.)
        for face in (pts[:3], [pts[2], pts[3], pts[0]]):
            if min(p[0] for p in face) >= -1.314 or max(p[0] for p in face) <= -1.322:
                self.sheet(face, mat, out, smooth)
                continue
            before, right = split(face, 0, -1.314)
            left, centre = split(before, 0, -1.322)
            seam, rest = split(centre, 1, 3.117)
            for piece in (left, right, rest):
                self.sheet(piece, mat, out, smooth)
            self.sheet(seam, 'rubber', out, False)

    def fairing(self, ys):
        outline = []
        for sign in (-1, 1):
            rows = [self.cheek(sign, y) for y in ys]
            for j, (a, b) in enumerate(zip(rows, rows[1:])):
                for k in range(len(a)-1):
                    if self.art:
                        mat = ('white' if ys[j] >= self.waist else 'silver') if k < 2 else 'blue'
                    else:
                        mat = 'white'
                    field = [a[k], a[k+1], b[k+1], b[k]]
                    if self.art and sign < 0 and ys[j] < 3.117 and k < 4:
                        self.jamb(field, mat, k != 1)
                    else:
                        self.sheet(field, mat, (sign*.82, .06, 1.), not self.art or k != 1)

            edge = rows[-1]
            # The roof path and the upper arc share one column at the
            # side. Match the exact profile supplied to the roof maker.
            profile = [(sign*x, y, side.JOIN) for x, y, nx, ny in side.section(self.src, side.JOIN, 0.)
                       if y >= side.EAVE]
            prev = edge
            leading = [edge[0]]
            for i, end in enumerate(profile[1:], 1):
                row = self.shoulder(i, len(profile)-1, sign, end)
                leading.append(row[0])
                for k in range(6):
                    if self.art:
                        mat = 'blue'
                        if k < 2 and i <= 4:
                            mat = 'white'
                    else:
                        mat = 'white'
                    self.sheet([prev[k], row[k], row[k+1], prev[k+1]], mat, (sign*.53, 1., .70))
                prev = row
            outline.extend(leading if sign < 0 else leading[-2::-1])
        self.shield(outline)

    def shoulder(self, index, n, s, end):
        # At the first section the white strip lies on the side.
        # Follow that strip up the corner and roll it over into the cap.
        # A second arch, outside the glass, supports the longitudinal
        # return. Keep the extrusion's original gutter coordinates aft.
        t = index/n
        u = min(1., t*5.)
        v = max(0., (t-.2)/.8)
        if self.art:
            x = 1.258 - .141*u - 1.117*v
            y = 3.37+.104*u+.071*(1-(min(x, 1.117)/1.117)**2)
            w = .075*max(.0, 1-t*5.) + .002
            dx, dy = w*(1-.39*u), w*.44*u
            apex = 3.620
        else:
            x = self.edge(self.brow)-.060*(1-math.sqrt(max(0., 1-u*u)))
            x *= 1-v
            y = self.brow+.086*u+.073*(1.-(min(1., x/1.199))**2)
            dx, dy = .028*(1.-u*.47), .016*u
            apex = 3.6542

        a = self.point(s*x, y)
        # The end on the centreline must be shared by the two halves.
        dx *= 1.-v
        b = self.point(s*(x+dx*.86), y+dy*.86, -.002)
        c = self.point(s*(x+dx), y+dy, -.009)
        t1 = min(1., t/.326)
        theta = t1*math.pi*.5
        start = self.brow
        drop = .091 if self.art else .096
        outer_x = 1.354 - .224*(1.-math.cos(theta))
        outer_y = start+(apex-drop-start)*math.sin(theta)
        if t > .326:
            outer_x = 1.13*(1-t)/.674
            outer_y = apex-drop*(outer_x/1.13)**2
        # The gentle shoulder starts straight, becomes progressively
        # rounder towards the crown, then runs back tangent to the roof.
        z = c[2]-(.07 if self.art else .046)-.074*t1
        d = (s*outer_x, outer_y, z)
        blend = min(1., t1*1.28)
        z_e = min(z-.043, side.JOIN+.14+(z-side.JOIN-.14)*.62*blend)
        z_f = min(z_e-.014, side.JOIN+.056+(z-side.JOIN-.056)*.31*blend)
        e = (s*((1-blend)*1.38+blend*(outer_x*.625+abs(end[0])*.375)),
             outer_y*.63+end[1]*.37, z_e)
        f = (s*((1-blend)*1.385+blend*(outer_x*.23+abs(end[0])*.77)),
             outer_y*.22+end[1]*.78, z_f)
        if self.art:
            # Outboard of the lit boxes a flat bevel dies out into
            # the curved rail. Its upper surface is tangent to the roof.
            weight = max(0., min(1., (u-.63)/.37))
            c = between(c, between(a, d, .20), weight)
            b = between(b, between(a, c, .21), weight)
        return [a, b, c, d, e, f, end]

    def line(self, mat, start, end, width, lift=.004, count=6):
        x, y = start
        u, v = end
        length = math.hypot(u-x, v-y)
        dx, dy = (v-y)*width/(2*length), (x-u)*width/(2*length)
        left, right = [], []
        for i in range(count+1):
            a, b = between(start, end, i/count)
            left.append(self.point(a-dx, b-dy, lift))
            right.append(self.point(a+dx, b+dy, lift))
        self.strip(left, right, mat, smooth=False)

    def hatch(self):
        if self.art:
            # b04: the outer jamb continues down the side of the silver
            # facet. The right jamb has one hinge at each end.
            self.line('rubber', (-.523, 1.122), (-.523, 1.691), .012, .009, 5)
            self.line('rubber', (-.523, 1.748), (-.523, 3.114), .012, .009, 10)
            self.line('rubber', (-1.315, 3.114), (-.523, 3.114), .010, .009, 10)
            self.line('rubber', (-1.088, 1.125), (-.523, 1.125), .009, .006, 12)
            for y in (1.282, 2.931):
                z = self.src.front(-.533, y)
                RN.cyl(self.mm, self.p+'frame', (-.534, y-.085, z+.011), (-.534, y+.085, z+.011), .012, seg=8)
                RN.cyl(self.mm, self.p+'sill', (-.534, y-.071, z+.014), (-.534, y+.071, z+.014), .010, seg=8)
            self.line('frame', (-1.217, 3.164), (1.217, 3.164), .012, .006, 28)
            for s in (-1, 1):
                self.line('frame', (s*.646, 3.164), (s*.646, 3.523), .016, .007)
            return
        # A slim bead of light on the stepped metal frame and a separate
        # dark seal outside it. The top of the door takes a bank of LEDs.
        for x in (-.728, .0):
            self.line('rubber', (x, 1.117), (x, 3.472), .018, .007, 22)
            self.line('frame', (x-.011, 2.071), (x-.011, 3.468), .012, .008, 9)
        self.line('rubber', (-.728, 1.117), (.0, 1.117), .014, .009, 12)
        self.panel(-.719, -.011, 3.062, 3.086, 'frame', .006, n=8)
        self.panel(-.711, -.008, 3.071, 3.081, 'jamb', .008, n=8)

    def optic(self, x, y, rx, ry, mat, segments=10):
        # Spun cup, bevel, recessed lens. Each row follows the cab rake.
        outline = [(rx*math.cos(i*math.tau/segments), ry*math.sin(i*math.tau/segments))
                   for i in range(segments+1)]
        last = None
        for scale, depth, surface in ((1.20, .004, ''), (1.06, .019, 'frame'),
                                      (.84, .021, 'chrome'), (.78, .015, 'black')):
            row = [self.point(x+u*scale, y+v*scale, LAMP_BACK+depth) for u, v in outline]
            if last:
                self.strip(last, row, 'frame' if not self.art and surface == 'chrome' else surface, smooth=False)
            last = row
        self.sheet(last[:-1], mat, smooth=False)

    def shield(self, outline):
        # The brow is one continuous sheet above the lights. Both
        # surfaces follow the roof opening exactly. The visible cups and
        # bezels behind it must never set the normals for the game lights.
        def move(row, d):
            return [(x, y, z+d) for x, y, z in row]
        back = (0., 0., -1.)
        for d, mat, out in ((0., 'cab_glass', FWD), (-.006, 'cab_glass', back),
                            (LAMP_BACK, 'enamel', FWD)):
            self.join_rows(move(self.brow_row, d), move(outline, d), mat, out)
        for row, out in ((outline, DOWN), (self.brow_row, UP),
                         ([self.brow_row[0], outline[0]], (1., 0., 0.)),
                         ([self.brow_row[-1], outline[-1]], (-1., 0., 0.))):
            self.strip(row, move(row, -.006), 'cab_glass', out, False)
            self.strip(move(row, -.006), move(row, LAMP_BACK), 'black', out, False)

    def lamps(self, boxes):
        if self.art:
            for sign in (-1, 1):
                self.optic(sign*1.035, 3.321, .054, .062, 'head', 20)
                x = sign*.83
                self.panel(x-.094, x+.094, 3.273, 3.365, 'black', LAMP_BACK+.006, n=3)
                for i in range(7):
                    for j in range(3):
                        u = x+(i-3)*.024
                        y = 3.321+(j-1)*.023
                        self.panel(u-.008, u+.008, y-.008, y+.008, 'tail', LAMP_BACK+.011, n=1)
            self.wrap((-.573, .573, 3.205, 3.425), 'led', boxes['led_front'], LAMP_BACK+.014, 14)
        else:
            for sign in (-1, 1):
                for first, count, step, r in ((.122, 10, .055, .024), (.852, 4, .056, .024)):
                    mid = sign*(first+.5*(count-1)*step)
                    a, b = mid-count*.5*step-.008, mid+count*.5*step+.008
                    self.panel(a, b, 3.309, 3.397, 'black', LAMP_BACK+.005, n=count)
                    for i in range(count):
                        mat = ('head' if i < 4 else 'screen') if first < .5 else 'tail'
                        self.optic(sign*(first+i*step), 3.353, r, r, mat, 12)
            self.wrap((.121, 1.081, 2.964, 3.15), 'led', boxes['led_front'], .011, 12)
            self.panel(-1.17, -.819, 2.955, 3.15, 'screen', .008, n=5)

    def lettering(self, boxes, number):
        if self.art:
            self.wrap((-.986, .113, 1.691, 1.748), 'face', boxes['brand'], .009, 30)
            left, bottom, width, height = .701, 1.684, .368, .103
        else:
            left, bottom, width, height = -1.128, 1.945, .302, .081
        tris, size = T30.number_tris(boxes, number)
        for tri in tris:
            self.sheet([self.point(left+x*width/size[0], bottom+y*height/size[1], .006) for x, y in tri],
                       'letter', smooth=False)

    def rod(self, mat, a, b, w=.017, h=.014, depth=.053, n=4):
        prev = self.point(*a, depth)
        for i in range(1, n+1):
            pt = self.point(*between(a, b, i/n), depth)
            RN.beam(self.mm, self.p+mat, prev, pt, w, h, up=(0, 0, 1))
            prev = pt

    def wiper(self, a, b, blade, *, small=False):
        # Follower link alongside the driven arm and a separate blade,
        # parked on the outboard edge (80000) or across the sill (90000).
        x, y = a
        r = .021 if small else .035
        RN.cyl(self.mm, self.p+'rubber', self.point(x, y, -.007), self.point(x, y, .051), r, seg=10)
        RN.cyl(self.mm, self.p+'frame', self.point(x, y, .05), self.point(x, y, .071), r*.62, seg=8)
        self.rod('black', a, b, .015 if small else .023, .014, .051)
        if not small:
            end = (b[0]+.026, b[1]+.007)
            self.rod('frame', (x+.046, y+.005), end, .011, .012, .049)
            self.rod('black', a, (x+.051, y+.004), .025, .018, .047, 1)
            self.rod('rubber', b, end, .026, .024, .045, 1)
        RN.cyl(self.mm, self.p+'frame', self.point(*b, .024), self.point(*b, .064), .016, seg=8)
        self.rod('black', *blade, .024 if not small else .015, .010, .027, 5)
        self.rod('rubber', *blade, .013, .021, .011, 5)
        for fraction in (.29, .72):
            self.rod('frame', between(*blade, fraction), b, .009, .012, .038, 2)

    def hardware(self):
        if self.art:
            self.wiper((.511, 1.832), (1.048, 2.392), ((1.055, 2.082), (1.085, 2.811)))
            grips = ((-.174, .209), (.727, 1.036))
            y = 1.835
        else:
            self.wiper((.907, 1.901), (.464, 2.221), ((.106, 2.225), (.862, 2.216)))
            self.wiper((-1.185, 2.126), (-1.036, 2.312), ((-1.054, 2.097), (-1.026, 2.594)), small=True)
            grips = ((-1.101, -.767), (.072, .688), (1.015, 1.257))
            y = 1.886
        for a, b in grips:
            for x in (a+.04, b-.04):
                RN.cyl(self.mm, self.p+'frame', self.point(x, y, -.006), self.point(x, y, .051), .011, seg=6)
            # A bent box grip. The stand-offs reach its rear surface.
            colour = 'black' if self.art else 'navy'
            last = None
            for x in [a, a+.012, *across(a+.021, b-.021, 5), b-.012, b]:
                t = min(1., (x-a)/.018, (b-x)/.018)
                r = .014 if self.art else .008+.010*t
                ring = [self.point(x, y+h, d) for h, d in
                        ((-r, .043), (-r, .056), (-r*.65, .060), (r*.65, .060), (r, .056), (r, .043))]
                if last:
                    for i, out in enumerate(((0, 0, -1), DOWN, DOWN, FWD, UP, UP)):
                        self.sheet([last[i-1], ring[i-1], ring[i], last[i]], colour, out)
                if x == a or x == b:
                    self.sheet(ring, colour, (-1 if x == a else 1, 0, 0), False)
                last = ring

    def desk(self):
        # b09: large instrument binnacle and a smaller canted monitor.
        # Internal equipment of 91003 is an estimate. Avoid an unshaded
        # duplicate of the bright aluminium skin inside the windscreen.
        def box(mat, x0, x1, y0, y1, z0, z1):
            RN.box(self.mm, self.p+mat, x0, x1, y0, y1, z0, z1)
        box('under', -1.368, 1.368, 1.11, 3.348, 7.968, 8.004)
        box('under', -1.367, 1.367, 3.279, 3.312, 8., 9.457)
        box('frame', -1.346, 1.346, 1.103, 1.124, 7.985, 9.468)
        box('under', -1.205, 1.205, 3.279, 3.312, 9.45, 9.731)
        box('frame', -1.178, 1.178, 1.103, 1.124, 9.46, 9.716)
        for s in (-1, 1):
            box('under', *sorted((s*1.339, s*1.353)), 1.112, 3.328, 7.984, 8.589)
            box('under', *sorted((s*1.329, s*1.355)), 1.123, 3.311, 9.219, 9.486)
            box('frame', *sorted((s*.506, s*1.221)), 1.922, 2.798, 8., 8.026)
            box('black', *sorted((s*.543, s*1.185)), 1.958, 2.753, 8.023, 8.035)
        box('frame', -.394, .414, 1.148, 3.104, 8., 8.02)
        box('under', -.361, .378, 1.183, 3.067, 8.017, 8.034)
        box('black', -.296, .313, 1.991, 2.896, 8.031, 8.039)
        box('frame', -.18, 1.297, 1.12, 1.995, 9.33, 9.669)
        box('black', -.21, 1.294, 1.962, 2.031, 9.14, 9.682)
        self.part.box(self.p+'frame', -.166, .941, 1.986, 2.256, 9.24, 9.683, bevel=.057, segments=2)
        self.part.box(self.p+'under', .937, 1.249, 2.001, 2.189, 9.27, 9.58, bevel=.036, segments=1)
        box('black', -.017, .796, 2.006, 2.185, 9.669, 9.697)
        for x in (.001, .199, .397, .595):
            for h in (2.052, 2.124):
                box('frame', x, x+.157, h, h+.034, 9.695, 9.705)
        box('under', .138, .801, 1.454, 1.597, 8.39, 8.976)
        self.part.box(self.p+'under', .17, .772, 1.54, 2.34, 8.355, 8.534, bevel=.064, segments=2)
        box('black', -.41 if self.art else .05, 1.20, 2.978 if self.art else 2.80, 3.246, 9.41, 9.57)

    def build(self, boxes, number):
        lower, upper = self.chin(), self.grid()
        self.fairing((*lower, *upper[1:]))
        self.hatch()
        self.lamps(boxes)
        self.lettering(boxes, number)
        self.desk()
        self.hardware()

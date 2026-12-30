"""Long sides, recessed door leaves, rolled window frames and gangway fittings.
The roof above the gutter is the surveyed section used by tobu_modern_roof.
Stations in metres in each car's local frame. See fitdata/tobu-face.
"""
import math

import body_n1000 as BD
import roof_n1000 as RN
import tobu30000_body as T30
import tobu89_paint as paint
from tobu89_paint import END, side_uv


HW = 1.385
LOW = .918
EAVE = 3.34
JOIN = 9.395
FILLET = .06
LOWER = [(HW-.018, LOW), (HW-.004, LOW+.025), (HW, LOW+.074)]
# The roof ventilator seats and end flashing are fixed against these
# coordinates. Only the cab roof of the 90000 rises above them.


def section(src, z, gutter=1.):
    pts = [(x, y, 1., 0.) for x, y in LOWER]
    pts += [(x, src.height(x, y, z), nx, ny) for x, y, nx, ny in src.half_profile(gutter) if y >= EAVE]
    return pts


def _ring(src, z, gutter):
    h = section(src, z, gutter)
    return [(-x, y, -nx, ny) for x, y, nx, ny in h] + list(reversed(h[:-1]))


def _shell(part, src, cab, pts, out, *, smooth=True, wall=False):
    y = sum(p[1] for p in pts) / len(pts)
    x = abs(sum(p[0] for p in pts) / len(pts))
    if wall:
        name = 'alum'
    elif y > EAVE+.030 and (not src.ART or x <= 1.215):
        name = 'roof'
    elif y >= EAVE and src.ART:
        part.face_uv(pts, src.P+'side', [side_uv(cab, 0., 3.235)] * len(pts), out=out, smooth=smooth)
        return
    elif y < 1.065:
        name = 'alum'
    else:
        part.face_uv(pts, src.P+'side', [side_uv(cab, z, y) for x, y, z in pts], out=out, smooth=smooth)
        return
    part.face_uv(pts, src.P+name, [(0., 0.)] * len(pts), out=out, smooth=smooth)


def _end(part, src, cab, sign):
    # Fold the same edge as the long panels round to the end sheet.
    # Keep its last 45 mm unpainted under the roof flashing.
    p = src.P
    rings = []
    datum = sign*(END-FILLET)
    for i in range(4):
        a = i*math.pi/6
        z = datum + sign*FILLET*math.sin(a)
        inset = FILLET*(1-math.cos(a))
        r = [(x-nx*inset, y-ny*inset, z) for x, y, nx, ny in _ring(src, datum, 0.)]
        if rings:
            prev = rings[-1]
            for k in range(len(r)-1):
                poly = [prev[k], r[k], r[k+1], prev[k+1]]
                _shell(part, src, cab, poly, (r[k][0], r[k][1]-2, sign), wall=i > 1)
            part.face_uv([prev[0], r[0], r[-1], prev[-1]], p+'under', [(0., 0.)]*4,
                         out=(0, -1, 0), smooth=False)
        rings.append(r)
    for i in range(len(r)//2):
        poly = [r[i], r[-1-i], r[-2-i]]
        if poly[-1] != r[i+1]:
            poly.append(r[i+1])
        _shell(part, src, cab, poly, (0, 0, sign), smooth=False, wall=True)
    z = sign*END
    BD.bellows(part, z, sign, half_gap=.25, w=1.135, y0=1.083, y1=3.025, folds=5, depth=.047)
    mm = RN._Mesh(part)
    # r007: half width fall guards, with daylight above and four folds
    # visible beyond. Feet and the cable sockets come off the end sheet.
    for hand in (-1, 1):
        def box(mat, x0, x1, y0, y1, a, b):
            RN.box(mm, p+mat, *sorted((hand*x0, hand*x1)), y0, y1, *sorted((z+sign*a, z+sign*b)))
        box('jamb', 1.184, 1.256, 1.138, 2.529, -.008, .027)
        box('plate', 1.211, 1.236, 1.166, 2.506, .026, .198)
        box('rubber', 1.215, 1.232, 1.164, 2.504, .197, .221)
        for h in (1.24, 1.831, 2.427):
            box('frame', 1.183, 1.269, h-.028, h+.028, .015, .047)
            RN.cyl(mm, p+'chrome', (hand*1.255, h, z+sign*.03), (hand*1.277, h, z+sign*.03), .011, seg=6)
        box('under', .855, 1.159, .843, .977, -.115, .038)
        for x in (.898, 1.027, 1.118):
            RN.cyl(mm, p+'sill', (hand*x, .881, z+sign*.026), (hand*x, .881, z+sign*.079), .039, seg=8)
        # b10, a narrow hose attached high on the end.
        RN.tube(mm, p+'sill', [(hand*x, y, z+sign*.043) for x, y in
                ((.96, 3.297), (.988, 3.197), (.986, 2.997), (.92, 2.854), (.92, 2.602))], .015, seg=6)
        for h, x in ((3.17, .986), (2.654, .92)):
            box('frame', x-.029, x+.029, h-.015, h+.015, -.002, .061)


def jumpers(part):
    # Once per joint, from the sockets to the corresponding ones
    # of the next car. The lowest conductor still clears the rails.
    mm = RN._Mesh(part)
    for hand in (-1, 1):
        for x, drop, offset in ((.898, .39, .038), (1.027, .617, .046), (1.118, .57, -.038)):
            pts = []
            for i in range(-6, 7):
                a = i*math.pi/12
                pts.append((hand*(x+offset*math.cos(a)), .881-drop*math.cos(a)**1.45, -10+.19*math.sin(a)))
            RN.tube(mm, 'cp_rubber', pts, .024, seg=6, caps=(False, False))


class Side:
    """One outside wall in local (z, y). A station joins the exact
    rectangle of its cut-out. The corner fans turn that rectangle
    into the section for the seal, reveal and rolled metal bead.
    """

    def __init__(self, part, src, cab, side):
        self.part, self.src, self.cab, self.s = part, src, cab, side
        self.p = src.P
        self.mm = RN._Mesh(part)

    def panel(self, points, mat='side', smooth=False, flip=False):
        pts = [(self.s*(HW+d), y, z) for z, y, d in points]
        if mat in paint.COATS:
            uv = [paint.solid(mat)]*len(pts)
            name = 'face'
        else:
            name = mat
            uv = [side_uv(self.cab, z, y) for z, y, d in points] if name == 'side' else [(0., 0.)]*len(pts)
        self.part.face_uv(pts, self.p+name, uv, smooth=smooth, out=(-self.s if flip else self.s, 0, 0))

    def rect(self, z0, z1, y0, y1, d=0., mat='side'):
        self.panel([(z0, y0, d), (z1, y0, d), (z1, y1, d), (z0, y1, d)], mat)

    def opening(self, outline, d, layers, base='side', mat='side', seg=2, close=True):
        # Each layer steps into the opening and changes offset from the
        # outside of the car. No coplanar duplicate under the pane.
        a, b, lo, hi, r = outline

        def loop(inset, depth):
            return [(z, y, depth) for z, y in T30._rr_outline(
                a+inset, b-inset, lo+inset, hi-inset, max(r-inset, .006), seg=seg)]

        prev = loop(0., d)
        for i, corner in enumerate(((b, hi, d), (a, hi, d), (a, lo, d), (b, lo, d))):
            start = i*(seg+1)
            for j in range(start, start+seg):
                self.panel([corner, prev[j], prev[j+1]], base)
        for inset, depth, finish in layers:
            row = loop(inset, depth)
            for j in range(len(row)):
                self.panel([prev[j-1], prev[j], row[j], row[j-1]], finish, smooth=False)
            prev = row
        if close:
            self.panel(prev, mat)
        return prev

    def box(self, name, a, b, y0, y1, z0, z1):
        RN.box(self.mm, self.p+name, *sorted((self.s*(HW+a), self.s*(HW+b))), y0, y1, z0, z1)

    def window(self, a, b, lo, hi, kind):
        self.opening((a, b, lo, hi, .074), 0., [
            (.006, .002, 'sill'), (.012, -.009, 'jamb'), (.021, -.016, 'rubber')], seg=4)
        if kind == 'bay':
            z = (a+b)*.5
            self.box('frame', -.017, -.007, lo+.020, hi-.017, z-.031, z+.031)
            self.box('black', -.012, -.004, lo+.025, hi-.020, z-.012, z+.012)

    def reveal(self, a, b, lo, hi, radius, depth, inset_z, inset_y, metal, jamb):
        cut = self.opening((a, b, lo, hi, radius), 0., [
            (.006, .002, 'sill'), (.013, depth, jamb)], close=False)
        left, right, bottom, top = a+inset_z, b-inset_z, lo+inset_y, hi-inset_y
        corners = [(z, y, depth) for z, y in
                   ((right, top), (left, top), (left, bottom), (right, bottom))]
        for i, corner in enumerate(corners):
            k = i*3
            for j in range(k, k+2):
                self.panel([corner, cut[j], cut[j+1]], metal)
            self.panel([corner, cut[k+2], cut[(k+3) % 12], corners[(i+1) % 4]], metal)
        return left, right, bottom, top

    def fill_around(self, outer, inner, d, mat):
        a, b, lo, hi = outer
        z0, z1, y0, y1 = inner
        self.rect(a, b, lo, y0, d, mat)
        self.rect(a, b, y1, hi, d, mat)
        self.rect(a, z0, y0, y1, d, mat)
        self.rect(z1, b, y0, y1, d, mat)

    def door(self, a, b, lo, hi):
        mid = (a+b)*.5
        # Passenger door frame, two separate leaves and a projecting rubber seal.
        d = -.026
        left, right, bottom, top = self.reveal(a, b, lo, hi, .059, d, .049, .052, 'side', 'jamb')
        art = self.src.ART
        for i, (z0, z1, y0, y1, r) in enumerate(paint.door_panes(art, mid)):
            x0, x1 = (left, mid) if not i else (mid, right)
            # r007: below the tall pane the colour ends on a radius.
            extra = 0 if art else .051
            aperture = z0-extra, z1+extra, y0-extra, y1+extra
            self.fill_around((x0, x1, bottom, top), aperture, d, 'side')
            layers = [] if art else [(extra, d+.001, 'sky' if mid < -7 else 'indigo')]
            layers += [(extra+.009, d+.003, 'sill'), (extra+.017, d-.006, 'rubber')]
            self.opening((*aperture, r+extra), d, layers, seg=4 if art else 5)
        self.box('rubber', d, d+.009, lo+.012, hi-.012, mid-.011, mid+.011)
        self.box('sill', d-.001, .009, lo-.018, lo+.004, a-.01, b+.01)
        self.box('chrome', .002, .011, lo-.004, lo+.002, a+.008, b-.008)
        self.box('rubber', d+.002, d+.008, lo+.061, lo+.172, mid+.026, mid+.038)

    def crew(self, a, b, lo, hi):
        d = -.015
        metal = 'alum' if self.src.ART else 'white'
        frame = self.reveal(a, b, lo, hi, .032, d, .05, .061, metal, 'rubber')
        opening = (a+.105, b-.102, 2.058, 2.823)
        self.fill_around(frame, opening, d, metal)
        pane = self.opening((*opening, .038), d, [(.011, d+.005, 'chrome'), (.026, d-.013, 'rubber')],
                            base=metal, mat='cab_glass', seg=4)
        inner = [(z, y, h-.011) for z, y, h in pane]
        self.panel(inner, 'cab_glass', flip=True)
        for i in range(len(pane)):
            self.panel([pane[i-1], pane[i], inner[i], inner[i-1]], 'cab_glass')
        self.box('chrome', -.008, .026, hi+.009, hi+.044, a-.016, b+.016)
        self.box('sill', -.012, .026, lo-.038, lo-.005, a-.036, b+.036)
        for z in (a-.034, b+.041):
            y0, y1 = (1.269, 2.516) if z < a else (1.36, 1.618)
            pts = [(self.s*(HW+u), y, z) for u, y in
                   ((-.009, y0), (.034, y0), (.042, y0+.024), (.042, y1-.022), (.031, y1), (-.006, y1))]
            RN.tube(self.mm, self.p+'chrome', pts, .011, seg=7)
            for y in (y0, y1):
                self.box('sill', -.004, .008, y-.026, y+.026, z-.024, z+.024)
        for y in (1.345, 1.967):
            self.box('jamb', d, .022, y-.033, y+.033, a+.028, a+.091)
            self.box('chrome', .015, .037, y-.016, y+.016, a+.043, a+.183)
        for y in (1.433, 2.68):
            self.box('sill', d, .015, y-.049, y+.049, b-.028, b+.014)
        self.box('sill', -.092, .012, .711, .737, a+.073, b-.062)
        self.box('chrome', .008, .016, .719, .741, a+.073, b-.062)
        for z in (a+.117, b-.11):
            self.box('sill', -.079, .008, .831, .847, z-.038, z+.038)
            self.box('jamb', -.054, -.022, .733, LOW+.008, z-.012, z+.012)
        if not self.src.ART:
            self.box('jamb', -.018, .009, .665, .703, b-.187, b-.026)
            self.box('jamb', -.018, .006, .667, .855, b-.049, b-.022)
            self.rect(b-.178, b-.023, .666, .709, .011, 'brass')
            self.rect(b-.05, b-.019, .7, .851, .008, 'brass')

    def build(self, z0, z1):
        prev = z0
        for a, b, lo, hi, kind in sorted(paint.openings(self.cab)):
            self.rect(prev, a, LOWER[-1][1], EAVE)
            self.rect(a, b, LOWER[-1][1], lo)
            self.rect(a, b, hi, EAVE)
            if kind == 'crew':
                self.crew(a, b, lo, hi)
            elif kind == 'door':
                self.door(a, b, lo, hi)
            else:
                self.window(a, b, lo, hi, kind)
            prev = b
        self.rect(prev, z1, LOWER[-1][1], EAVE)

    def notice(self, boxes, key, z, y, width):
        # The text and pictograms read normally on either side. Do not
        # bake them into the mirrored UVs of the coloured aluminium.
        w = width/2
        x = self.s*(HW+.0027)
        u0, v0, u1, v1 = boxes[key]
        pts = [(x, y+dy, z-self.s*dz) for dz, dy in ((-w, -w), (w, -w), (w, w), (-w, w))]
        self.part.face_uv(pts, self.p+'face', [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], out=(self.s, 0, 0))

    def operator(self):
        # Thin blue TOBU lettering beside the door, r007, 81501a.
        # Keep the strokes on the metal, without a separate decal.
        def stroke(path, w=.009):
            pts = [(-6.17-self.s*(x+.25*y), 2.79+y) for x, y in path]
            for a, b in zip(pts, pts[1:]):
                length = math.dist(a, b)
                dz, dy = (b[1]-a[1])*w/(2*length), (a[0]-b[0])*w/(2*length)
                self.panel([(z+s*dz, y+s*dy, .0027) for (z, y), s in
                            ((a, 1.), (b, 1.), (b, -1.), (a, -1.))], 'badge')

        def arc(x, y, r, h, a, b):
            return [(x+r*math.cos(t), y+h*math.sin(t))
                    for t in [math.radians(a+(b-a)*i/10) for i in range(11)]]
        stroke([(-.253, .008), (-.078, .008)], .006)
        stroke([(-.054, .008), (.248, .008)], .005)
        stroke([(-.066, -.109), (-.066, .092)], .006)
        stroke([(-.099, .035), (-.015, .035)])
        stroke(arc(.022, -.005, .031, .041, 0, 360), .013)
        stroke([(.083, -.046), (.083, .036)], .013)
        for h in (.016, -.024):
            stroke(arc(.083, h, .049, .020, -90, 90))
        stroke([(.162, .036), (.162, -.018), *arc(.192, -.022, .03, .025, 180, 360),
                (.222, .036)], .012)

    def fittings(self, boxes, number):
        src, sign = self.src, self.s
        art = src.ART
        # The display is to the right of the centre window on both sides.
        z = -sign*(.473 if art else .437)
        y, w, h = 3.131, .564, .132
        self.box('jamb', -.004, .009, y-h*.5-.011, y+h*.5+.011, z-w*.5-.01, z+w*.5+.01)
        self.box('rubber', .007, .014, y-h*.5-.003, y+h*.5+.003, z-w*.5-.003, z+w*.5+.003)
        x = sign*(HW+.016)
        u0, v0, u1, v1 = boxes['led_side']
        pts = [(x, y+dy*h, z-sign*dz*w) for dz, dy in ((-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5))]
        self.part.face_uv(pts, self.p+'led', [(u0, v0), (u1, v0), (u1, v1), (u0, v1)], out=(sign, 0, 0))
        z = sign*.464
        self.box('sill', -.004, .011, y-.083, y+.074, z-.034, z+.034)
        for h, r, mat in ((.039, .026, 'sidelamp'), (-.013, .021, 'chrome'), (-.062, .013, 'frame')):
            RN.cyl(self.mm, self.p+mat, (x-sign*.007, y+h, z), (x+sign*.013, y+h, z), r, seg=8)
        if self.cab and not art:
            self.box('sill', -.012, .018, 3.074, 3.091, 8.583, 9.224)
        if art:
            # Serrated lens on the cantrail by the vestibule, b10.
            for hand in (1, -1):
                z = 9.128 if hand > 0 and self.cab else hand*9.51
                for dx, radius, mat in ((.017, .079, 'jamb'), (.031, .061, 'frame'), (.045, .053, 'chrome')):
                    RN.cyl(self.mm, self.p+mat, (sign*(HW+dx-.019), 3.123, z),
                           (sign*(HW+dx), 3.123, z-hand*.004), radius, seg=10, r2=radius*.91)
        # On the bodyside the lettering reads left-to-right even on the
        # opposite side. On the cab it sits below the end display.
        if number:
            tris, size = T30.number_tris(boxes, number)
            centre = 6.14 if art or self.cab else 8.297
            width = .397 if art else .472
            for tri in tris:
                self.panel([(centre - sign*(u*width/size[0]-width*.5), 2.737+v*.835, .0027) for u, v in tri],
                           'badge' if art else 'orange')
        self.operator()
        position = {'81501':'5', '82501':'4', '85501':'1',
                    '91003':'10', '92003':'9', '90003':'1'}[number]
        if art:
            self.notice(boxes, position, -8.23 if self.cab else -8.028, 2.755, .148)
            for z, key in ((-8.224, 'wheelchair'), (-8.431, 'stroller')):
                self.notice(boxes, key, z, 3.139, .128)
        else:
            for z, key in ((-8.069, position), (-8.266, 'wheelchair'), (-8.463, 'stroller')):
                self.notice(boxes, key, z, 2.779, .145)
            if self.cab:
                # Recessed square hatch and indicator just ahead of the
                # crew door. The hinges and handle are on the door itself.
                self.rect(9.247, 9.381, 1.263, 1.459, .002, 'silver')
                self.rect(9.251, 9.377, 1.267, 1.455, .003, 'white')
                self.panel([(9.288, 1.418, .005), (9.344, 1.418, .005), (9.316, 1.369, .005)], 'orange')
                self.box('frame', .001, .008, 1.315, 1.35, 9.339, 9.36)


def build(part, src, kind):
    cab = kind == 'cab'
    a, b = -(END-FILLET), JOIN if cab else END-FILLET
    # Retain the gutter, curved shoulder, seams and equipment seats.
    # The long flats share just a handful of stations. The thin shell
    # at the waist is cut separately for the recessed openings.
    stations = [a, a+.05, -4.5, 0., 4.5, b-.05, b]
    if cab:
        stations[-2:-1] = [src.CAB_JOIN-.045, src.CAB_JOIN]
    rings = [_ring(src, z, 0. if z in (a, b, src.CAB_JOIN) else 1.) for z in stations]
    for k, (za, zb) in enumerate(zip(stations, stations[1:])):
        left, right = rings[k:k+2]
        for i in range(len(left)-1):
            if i == len(LOWER)-1 or i == len(left)-len(LOWER)-1:
                continue
            xa, ya, nx, ny = left[i]
            xb, yb = left[i+1][:2]
            xc, yc = right[i+1][:2]
            xd, yd = right[i][:2]
            pts = [(xa, ya, za), (xb, yb, za), (xc, yc, zb), (xd, yd, zb)]
            if cab and za >= src.CAB_JOIN and ya > EAVE and (not src.ART or abs(xa) > 1.215):
                name = 'blue' if src.ART else 'white'
                part.face_uv(pts, src.P+'face', [paint.solid(name)]*4, out=(nx, ny, 0))
            else:
                _shell(part, src, cab, pts, (nx, ny, 0))
    w = LOWER[0][0]
    part.face_uv([(-w, LOW, a), (w, LOW, a), (w, LOW, b), (-w, LOW, b)], src.P+'under',
                 [(0., 0.)]*4, smooth=False, out=(0, -1, 0))
    for s in (-1, 1):
        Side(part, src, cab, s).build(a, b)
    _end(part, src, cab, -1)
    if not cab:
        _end(part, src, cab, 1)


def fittings(part, src, boxes, kind, number):
    for side in (-1, 1):
        Side(part, src, kind == 'cab', side).fittings(boxes, number)

"""Rolled side sheets, door and glazing pockets, ends and couplings.
See fitdata/tobu-early-face, especially a35 and a48. Joints at ±10 m
stay on the original three-car bogie grid, including the longer 50090 cab.
"""
import math

import body_n1000 as BD
import tobu30000_body as T30
from tobu35_form import Skin, outline, tube
from tobu35_paint import label


def run(part, mat, pts, out, smooth=True):
    part.face_uv(pts, mat, [(0., 0.)]*len(pts), smooth=smooth, out=out)


def section(s, gutter):
    belt = [(s.hw-.019, s.lo, 1., 0.), (s.hw, s.lo+.045, 1., 0.)]
    return belt+list(s.profile(gutter))


def crown(part, s, z0, z1):
    # Long extrusions are independent of the window cuts. Taper only
    # the gutters at each end, leaving the measured upper arc unbroken.
    spans = [(z0, 0.), (z0+.047, 1.), (z1-.042, 1.), (z1, 0.)]
    for hand in (-1, 1):
        for (a, ga), (b, gb) in zip(spans, spans[1:]):
            A, B = section(s, ga), section(s, gb)
            for k, (x, y, nx, ny) in enumerate(A[:-1]):
                if k == 1:
                    continue
                slot = s.steel if k == 0 else 'jamb' if k < 5 else 'roof'
                pts = [(hand*node[0], node[1], z)
                       for node, z in ((A[k], a), (A[k+1], a), (B[k+1], b), (B[k], b))]
                out = (hand*(A[k+1][1]-y), x-A[k+1][0], 0.)
                if k < 5:
                    # Around the gutter lip the outward direction turns
                    # through >90 degrees as the overhang falls to zero.
                    dx = A[k+1][0]+B[k+1][0]-x-B[k][0]
                    out = (hand*2*(A[k+1][1]-y), -dx, 0.)
                run(part, s.p+slot, pts, out, k >= 5)
    w = s.hw-.019
    run(part, s.p+'under', [(-w, s.lo, z0), (w, s.lo, z0), (w, s.lo, z1), (-w, s.lo, z1)], (0, -1, 0), False)


def end_wall(part, s, sign):
    wall = sign*9.75
    p = s.p
    for hand in (-1, 1):
        side = section(s, 0.)
        last = None
        for j in range(4):
            angle = j*math.pi/6
            z = sign*(9.69+.06*math.sin(angle))
            inset = .06*(1-math.cos(angle))
            line = [(hand*(x-inset*nx), y-inset*ny, z) for x, y, nx, ny in side]
            if last:
                for i in range(len(line)-1):
                    x, y, nx, ny = side[i]
                    run(part, p+('roof' if ny else s.steel), [last[i], last[i+1], line[i+1], line[i]],
                        (hand*nx, ny, sign))
                run(part, p+'under', [last[0], line[0], (0, s.lo, z), (0, s.lo, last[0][2])], (0, -1, 0))
            last = line
        center = (0., 2.05, wall)
        for a, b in zip(line, line[1:]):
            run(part, p+s.steel, [a, b, center], (0, 0, sign), False)
        run(part, p+s.steel, [line[0], center, (0., s.lo, wall)], (0, 0, sign), False)
        # Inset anti-fall shields. A slight clearance separates paired
        # rubber tips so that the ends do not fight on a straight.
        sheet = Skin(part, s, lambda x, y, d: (hand*x, y, wall+sign*d), sign == hand)
        sheet.slab('jamb', (1.216, 1.326, 1.149, 2.53), -.014, .018)
        sheet.slab('plate', (1.262, 1.287, 1.172, 2.507), .017, .196)
        sheet.slab('rubber', (1.264, 1.286, 1.169, 2.51), .195, .224)
        sheet.slab('under', (.831, 1.187, .786, s.lo+.004), -.086, .019, True)
        for h in (1.23, 1.849, 2.46):
            sheet.slab('frame', (1.244, 1.321, h-.019, h+.019), .017, .038)
        for x in sockets(s):
            sheet.boss('sill', x, .864, .043, .016, .076, n=7, r1=.038)
        if s.old:
            sheet.rail('jamb', [(.875, 3.275, 0.), (.875, 3.218, .047),
                                (.894, 2.73, .047), (.894, 2.675, 0.)], .017)
            sheet.slab('plate', (.69, .774, .758, s.lo), -.108, .039, True)
    BD.bellows(part, wall, sign, half_gap=.249, w=1.104, y0=s.sill-.039, y1=3.042, folds=5, depth=.044)


def sockets(s):
    return (.89, 1.007, 1.116) if s.old else (.909, 1.107)


def jumpers(part, s):
    # Car ahead carries both ends of a cable. Drop and lateral bow
    # vary, as on a48. Brackets belong to their respective bodies.
    for hand in (-1, 1):
        for i, x in enumerate(sockets(s)):
            points = []
            for k in range(-5, 6):
                t = k*math.pi/10
                u, v = math.cos(t), math.sin(t)
                points.append((hand*(x+(.053, -.027, .048)[i]*u),
                               .864-(.378, .493, .425)[i]*u**1.36, -10.+.189*v))
            tube(part, 'cp_rubber', points, .022, n=6)


class Side(Skin):
    def __init__(self, part, s, hand, cab):
        super().__init__(part, s, lambda z, y, d: (hand*(s.hw+d), y, z), hand < 0, cab)
        self.hand = hand

    def window(self, bounds, pair):
        s = self.shape
        a, b, lo, hi = bounds
        n = 3 if s.old else 2
        self.moulding(bounds, .102, (
            ('side', 0., 0.), ('jamb', .012, .006), ('sill', .023, -.019),
            ('black', .031, -.023)), rim=outline(bounds, 0., n=n), n=n, fill='side')
        # e52: the early 50050 has a fixed centre bay. The bays on
        # either side have an opening light with an extra cross rail.
        if pair and (not s.narrow or abs(a+b)>1.):
            mid = (a+b)*.5
            self.slab('black', (mid-.026, mid+.026, lo+.028, hi-.028), -.027, -.015)
            self.slab('jamb' if s.old else 'frame', (mid-.021, mid+.021, lo+.023, hi-.023), -.0149, -.004)
            if s.old:
                self.slab('jamb', (mid+.021, b-.027, hi-.149, hi-.124), -.026, -.009)
            elif s.narrow:
                self.slab('frame', (mid+.021, b-.028, 2.371, 2.408), -.026, -.008)
                self.slab('black', (mid+.021, b-.028, 2.408, 2.416), -.025, -.014)

    def leaf(self, bounds, depth, opening, crew=False):
        s = self.shape
        n = 3 if s.old or crew else 2
        pane = opening[:4]
        steps = [('side', 0., depth)]
        if crew:
            steps.extend([('jamb', .024, depth+.021), ('sill', .035, depth+.021)])
        steps.append(('black', .046 if crew else .011, depth-.009))
        rim = self.moulding(pane, opening[4], steps, rim=outline(bounds, 0., depth, n), n=n)
        if crew:
            edge = [(z, y, depth-.023) for z, y, _ in rim]
            self.link('rubber', rim, edge, True)
            self.cap('cab_glass', edge, flip=True)
        self.cap('cab_glass' if crew else 'side', rim)

    def reveal(self, bounds, crew):
        a, b, lo, hi = bounds
        d = -.024 if crew else -.033
        n = 3 if self.shape.old else 2
        edge = outline(bounds, 0., n=n)
        self.moulding(bounds, .07, (
            ('side', .002, 0.), ('jamb', .012, .007),
            ('sill', .025, d+.006), ('rubber', .033, d)), edge, n)
        # An inset square gives the paired leaves straight joining
        # edges. Fill the small crescents with metal, flush at the back.
        rim = outline(bounds, .07, d, n, .033)
        self.link('sill', rim, outline(bounds, 0., d, n, .069))
        return (a+.069, b-.069, lo+.069, hi-.069), d

    def door(self, bounds):
        s = self.shape
        a, b, lo, hi = bounds
        (l, r, u, v), d = self.reveal(bounds, False)
        mid = (a+b)*.5
        for (zl, zr), pane in zip(((l, mid-.014), (mid+.014, r)), s.panes(mid)):
            self.leaf((zl, zr, u, v), d, pane)
        self.slab('rubber', (mid-.014, mid+.014, u, v), d-.002, d+.007)
        for hand in (-1, 1):
            left = hand == self.hand
            art = label(3, 177, 190, 252) if left else label(211, 177, 382, 252)
            z = mid+hand*.239
            w = .079 if s.old else .068
            self.label('face', art, (z-w, z+w, 2.18, 2.262), d-.007, self.hand > 0)
            if s.old:
                self.tile('label', (z-.078, z+.078, 2.412, 2.564), d-.007)
            # The black vertical bead on a48 stops short of the top
            # and of the threshold.
            edge = mid+hand*.616
            if s.old:
                self.slab('rubber', (edge-.006, edge+.006, 1.87, 2.628), d-.001, d+.009)
        self.slab('sill', (a-.019, b+.019, lo-.010, lo+.026), -.033, .014)
        self.slab('jamb', (a+.061, b-.061, lo+.021, lo+.036), -.031, .022)
        if s.old:
            self.slab('jamb', (a-.018, b+.018, hi+.016, hi+.035), -.001, .023)
            for y in (lo+.046, lo+.06):
                self.slab('chrome', (a+.06, b-.06, y, y+.007), d, d+.017)

    def crew(self, bounds):
        s = self.shape
        a, b, lo, hi = bounds
        field, d = self.reveal(bounds, True)
        self.leaf(field, d, (a+.105, b-.105, 1.951, hi-.145, .05), True)
        rails = (a-.048, b+.044) if s.old else (a+.066,)
        for z in rails:
            self.rail('chrome', [(z, 1.267, 0.), (z, 1.271, .025), (z, 1.293, .043),
                                 (z, 2.506, .043), (z, 2.521, .025), (z, 2.522, 0.)], .012, n=7)
            for y in (1.267, 2.522):
                self.boss('jamb', z, y, .023, 0., .013)
        for y in (1.396, 1.858):
            self.slab('plate', (a+.074, a+.133, y-.054, y+.037), d-.001, d+.009)
            self.boss('black', a+.103, y-.032, .012, d+.008, d+.012)
            self.rail('chrome', [(a+.102, y, d), (a+.112, y, .018), (a+.219, y, .018)], .011)
        self.label('face', label(270, 94, 493, 163),
                   (a-.23, a-.073, 2.573, 2.614), .0017, self.hand > 0)
        self.slab('sill', (a+.092, b-.091, .696, .732), -.136, .027, True)
        for z in (a+.107, b-.107):
            self.slab('under', (z-.013, z+.013, .73, s.lo+.008), -.117, -.056, True)
        for y in (.708, .72):
            self.tile('rub', (a+.112, b-.111, y, y+.004), .0278)
        self.slab('sill', (a, b, lo-.016, lo+.031), -.039, .009)
        if s.old:
            self.slab('jamb', (a-.02, b+.02, hi+.014, hi+.037), 0., .026)

    def bead(self, a, b, y):
        # The weld bead ends on the jamb instead of passing over a door.
        left = [(a, y+h, d) for h, d in ((-.011, 0.), (-.004, .0048), (.004, .0048), (.011, 0.))]
        self.link('jamb', left, [(b, u, v) for _, u, v in left], True, loop=False, flip=True)

    def build(self, start, stop):
        s = self.shape
        openings = sorted(s.openings(self.side))
        base = s.lo+.045
        z = start
        for a, b, lo, hi, kind in openings:
            assert z < a < b < stop, (z, a, b, stop)
            self.tile('side', (z, a, base, 3.34))
            self.tile('side', (a, b, base, lo))
            self.tile('side', (a, b, hi, 3.34))
            z = b
            if kind == 'door':
                self.door((a, b, lo, hi))
            elif kind == 'crew':
                self.crew((a, b, lo, hi))
            else:
                self.window((a, b, lo, hi), kind == 'bay')
        self.tile('side', (z, stop, base, 3.34))
        for y in s.beads:
            z = start+.047
            intervals = [(a-.024, b+.024) for a, b, lo, hi, _ in openings if lo < y < hi]
            if y > 3.:
                intervals.append((-.538, .538))
            for a, b in sorted(intervals):
                self.bead(z, a, y)
                z = b
            self.bead(z, stop-.079, y)

    def fittings(self, boxes, number):
        s = self.shape
        h = 3.151 if s.old else 3.119
        w = .476 if s.old else .429
        self.slab('frame', (-w-.022, w+.022, h-.101, h+.101), -.002, .007)
        self.slab('black', (-w-.007, w+.007, h-.089, h+.089), .006, .01)
        self.label('led', boxes['led_side'], (-w, w, h-.08, h+.08), .011, self.hand > 0)
        z = self.hand*(-3.607 if s.old else 1.112)
        self.slab('sill', (z-.053, z+.053, h-.069, h+.069), -.001, .019)
        self.boss('rubber', z, h, .048, .018, .023)
        self.boss('sidelamp', z, h, .036, .022, .039, 10, .024)
        if s.old:
            tris, (width, height) = T30.number_tris(boxes, number)
            self.label('face', label(14, 94, 224, 163), (-6.392, -5.986, 2.762, 2.88), .0018, self.hand > 0)
            scale = .101/height
            for pts in tris:
                coords = [(6.18-self.hand*(x-width*.5)*scale, 2.821+(y-height*.5)*scale, .0019)
                          for x, y in pts]
                run(self.part, self.p+'letter', [self.point(*q) for q in coords], (self.hand, 0, 0), False)
        else:
            self.label('decal', boxes[number], (5.878, 6.538, *s.windows), .0018, self.hand > 0)
            if self.side:
                self.label('decal', boxes['tobu'], (-6.538, -5.878, *s.windows), .0018, self.hand > 0)


def build(part, shape, boxes, kind, number):
    cab = kind == 'cab'
    z0, z1 = -9.69, shape.join if cab else 9.69
    crown(part, shape, z0, z1)
    end_wall(part, shape, -1)
    if not cab:
        end_wall(part, shape, 1)
    for h in (-1, 1):
        side = Side(part, shape, h, cab)
        side.build(z0, z1)
        side.fittings(boxes, number)

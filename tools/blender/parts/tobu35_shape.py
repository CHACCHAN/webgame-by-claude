"""Dimensions used by the front, flank and equipment of each early Tobu set.
Body widths and over-couplers lengths from the operator. Offsets and
colour boundaries estimated in car coordinates, see fitdata/tobu-early-face.
"""
import train_kit as K


class Shape:
    def __init__(self, body, variant):
        self.body = body
        self.p = body.P
        self.old = self.p == 'tb_'
        self.variant = variant
        self.connect = self.old and variant == 'isesaki'
        self.narrow = not self.old and variant == 'isesaki'
        self.tj = variant == 'tj'
        self.end = 10.13 if self.tj else 10.
        self.lengthen = self.end-10.
        self.hw = 1.385 if self.old or self.narrow else 1.4
        self.steel = 'steel' if self.old else 'alum'
        self.join = (9.39 if self.old else 9.36) + self.lengthen
        self.lo = .946 if self.old else .919
        self.sill = 1.15 if self.old else 1.125
        self.top = self.sill+1.85
        self.pitch = 4.82 if self.old else 4.835
        self.windows = (1.918, 2.971) if self.old else (1.90, 2.92)
        self.crew = (8.59, 9.226) if self.old else (8.64+self.lengthen, 9.24+self.lengthen)
        self.beads = (1.203, 1.389, 1.572, 3.098, 3.246) if self.old else ()
        self.doors = [k*self.pitch for k in (-1.5, -.5, .5, 1.5)]
        self.edge = 1.315 if self.old else self.hw-.065
        self.beam = (.824, 1.455) if self.old else (.846, 1.331)
        self.tail = (1.055, 1.455) if self.old else (1.066, 1.331)

    def profile(self, gutter=1.):
        # Keep the roof equipment on the exact crown section. Spread
        # the wider bodies outboard of the fixed fan housing.
        for x, y, nx, ny in self.body.half_profile(gutter):
            if y < 3.34:
                continue
            if not self.old:
                y = self.body.skin_height(y, self.body.ROOF)
            x += (self.hw-1.385)*K.smoothstep(.92, 1.385, x)
            yield x, y, nx, ny

    def front(self, x, y):
        # Smooth FRP cheek. The pilot and the emergency gangway are
        # measured on independent planes.
        if self.old:
            return 9.789-.029*x*x-.003*max(0., y-2.9)
        return self.lengthen+9.789-.059*x*x-.014*max(0., y-2.)

    def top_edge(self, x):
        # The windscreen meets a narrower rolled edge at the brow than
        # at the sides. The last 25 cm bend down over the shoulders.
        u = abs(x)
        if self.old:
            return 3.568-.026*u*u-.109*max(0., (u-1.063)/.252)**2
        return 3.61-.067*u*u-.142*max(0., (u-1.077)/.258)**2

    def openings(self, cab):
        for z in self.doors:
            yield z-.65, z+.65, self.sill, self.top, 'door'
        for z in (-self.pitch, 0., self.pitch):
            w = .962 if self.old else .958
            yield z-w, z+w, *self.windows, 'bay'
        yield -9.37, -8.704, *self.windows, 'end'
        if cab:
            yield *self.crew, self.sill-.01, self.top, 'crew'
        else:
            yield 8.704, 9.37, *self.windows, 'end'

    def blocks(self, cab):
        for z in self.doors:
            for s in (-1, 1):
                w, d = .34, .69
                if abs(z) > 7:
                    # At the opposite pillar the opaque TOBU plate
                    # supplies the wider orange field on cab cars.
                    if s < 0 and z > 0:
                        w = .66
                    if cab and s > 0 and z > 0:
                        w = .58
                    if z*s > 0 and not (cab and z > 0):
                        d = .89
                yield sorted((z+s*d, z+s*(d+w)))

    def panes(self, z):
        for sign in (-1, 1):
            centre = z+sign*.321
            w = .176 if self.old else .187
            yield (centre-w, centre+w, 1.967 if self.old else 1.94, 2.853, .07)

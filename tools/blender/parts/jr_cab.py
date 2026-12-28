"""Cab fronts of the E231-0, -800 and suburban families and the
straight-sided 209. Measurements and estimates in fitdata/jr-face.

The shell and the displays share the original face atlas. Cut the actual
quarter-round and raked nose panels in their own UV interpolation. This
retains the existing roof and stainless joins around the glazed opening.
"""
import math

import numpy as np

# Clear apertures in the moulding. Left to right as seen facing the train.
LIGHTS = {
    'low': ((-1.265, 1.265, 2.223, 3.130),),
    'tozai': ((-1.225, -.605, 2.205, 3.020), (-.459, 1.248, 2.205, 3.099)),
    'kinkou': ((-1.259, 1.259, 2.401, 3.168),),
    '209': ((-1.190, 1.190, 2.200, 3.098),),
}

# Half width, base height, crown height, lower and upper corner radii,
# and fall of the arc at full width. The two bands of the 209 sit inside
# the mask, along with the headlamp and tail light recesses.
MASK = {
    'low': (1.340, 1.925, 3.562, .212, .250, .117),
    'tozai': (1.306, 1.761, 3.576, .091, .205, .112),
    'kinkou': (1.325, 1.921, 3.541, .204, .207, .114),
    '209': (1.262, 1.287, 3.555, .207, .220, .112),
}


def _split(poly, axis, edge, sign):
    inner, outer = [], []
    a = poly[-1]
    for b in poly:
        da, db = sign*(a[axis]-edge), sign*(b[axis]-edge)
        if da*db < 0.:
            t = da/(da-db)
            p = tuple(x+t*(y-x) for x, y in zip(a, b))
            inner.append(p)
            outer.append(p)
        if db >= 0.:
            inner.append(b)
        if db <= 0.:
            outer.append(b)
        a = b
    return outer, inner


def _subtract(poly, rect):
    x0, x1, y0, y1 = rect
    for axis, edge, sign in ((0, x0, 1), (0, x1, -1), (1, y0, 1), (1, y1, -1)):
        if all((p[axis]-edge)*sign <= 0 for p in poly):
            yield poly
            return
    for axis, edge, sign in ((0, x0, 1), (0, x1, -1), (1, y0, 1), (1, y1, -1)):
        outer, poly = _split(poly, axis, edge, sign)
        if len(outer) >= 3:
            yield outer
        if len(poly) < 3:
            break


class Apertures:
    def __init__(self, part, shape):
        self.part = part
        self.rects = LIGHTS[shape]

    def face_uv(self, pts, mat, uvs, **kwargs):
        if not mat.endswith('_face'):
            return self.part.face_uv(pts, mat, uvs, **kwargs)
        polys = [[(*p, *uv) for p, uv in zip(pts, uvs)]]
        for rect in self.rects:
            polys = [result for poly in polys for result in _subtract(poly, rect)]
        for poly in polys:
            self.part.face_uv([p[:3] for p in poly], mat, [p[3:] for p in poly], **kwargs)


def materials(m, prefix):
    glass = m.add(prefix+'cab_glass', '#1d4349', roughness=.092)
    glass.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = .405
    glass.surface_render_method = 'BLENDED'
    glass.use_backface_culling = True
    # Light mineral-grey partition and the roll-up screen, seen through tinted glass.
    m.add(prefix+'cab_panel', '#969d9d', metallic=.08, roughness=.57)


def mask(cv, x, y, aa, shape):
    """Black frit between the perimeter gasket and the clear aperture."""
    half, bot, top, rb, rt, fall = MASK[shape]
    r = np.where(y > 2.71, rt, rb)
    u = np.abs(x)-half+r
    v = np.maximum(bot-y, y-top+fall*(x/half)**2)+r
    d = np.minimum(0., np.maximum(u, v)) + np.hypot(np.maximum(0., u), np.maximum(0., v)) - r
    cv.paint(cv.cover(d, aa), (.086, .089, .092), .34, .08)
    cv.paint(cv.cover(d+.011, aa), (.037, .047, .051), .116, .035)


# Part of face.png wholly inside the large cut-out doubles as the number
# plate atlas. This is artwork from our existing sign generator.
CARD = (-.22, .22, 2.61, 2.81)
TINT = (-.22, .22, 2.46, 2.55)


def visor(cv):
    x0, x1, y0, y1 = TINT
    inside = (cv.U > x0-.015) & (cv.U < x1+.015) & (cv.V > y0-.015) & (cv.V < y1+.015)
    t = np.clip((cv.V[inside]-y0)/(y1-y0), 0., 1.)[:, None]
    cv.rgb[inside] = np.array([.09, .23, .35])*(1.-.81*t)
    cv.rough[inside] = .23
    cv.metal[inside] = .05


def number(cv, short):
    """Hand-constructed stencil on the cab side of the windscreen.
    The C619 and 52 cards refer to our survey views of the two 209s."""
    pattern = {
        'C': ('0111', '1000', '1000', '1000', '1000', '1000', '0111'),
        '6': ('0111', '1000', '1000', '1110', '1001', '1001', '0110'),
        '1': ('0010', '0110', '1010', '0010', '0010', '0010', '0111'),
        '9': ('0110', '1001', '1001', '0111', '0001', '0001', '1110'),
        '5': ('1111', '1000', '1000', '1110', '0001', '0001', '1110'),
        '2': ('0110', '1001', '0001', '0010', '0100', '1000', '1111'),
    }
    bg, fg = ((.038, .31, .25), (.87, .95, .90)) if short else ((.79, .86, .76), (.042, .068, .048))
    u, v = cv.U[0], cv.V[:, 0]
    x0, x1, y0, y1 = CARD
    x = np.where((u >= x0-.012) & (u < x1+.012))[0]
    y = np.where((v >= y0-.012) & (v < y1+.012))[0]
    rect = np.s_[y[0]:y[-1]+1, x[0]:x[-1]+1]
    cv.rough[rect], cv.metal[rect] = .39, 0.
    letters = '52' if short else 'C619'
    u = (u[x]/.021+len(letters)*2.5-.5).astype(np.float32)
    v = ((y1-v[y])/.022-1.05).astype(np.float32)
    strokes = np.zeros((len(y), len(x)), dtype=bool)
    for i, letter in enumerate(letters):
        for row, data in enumerate(pattern[letter]):
            for col, bit in enumerate(data):
                if bit == '1':
                    strokes |= ((np.floor(u) == i*5+col)[None, :] & (np.floor(v) == row)[:, None])
    cv.rgb[rect] = np.where(strokes[..., None], fg, bg)


def plate(cv, image, sample):
    if image is not None:
        rgba, inside = sample(image, cv.U, cv.V, *CARD)
        a = inside[..., None]
        cv.rgb = cv.rgb*(1-a) + rgba[..., :3]*a
        cv.rough = cv.rough*(1-inside) + .39*inside
        cv.metal = cv.metal*(1-inside)


def sheet(part, pts, mat, normal=(0, 0, 1), uv=None, smooth=True):
    coords = [(0., 0.)]*len(pts) if uv is None else [uv(*p) for p in pts]
    part.face_uv(pts, mat, coords, smooth=smooth, out=normal)


def joint(part, a, b, mat, normal=(0, 0, 1), uv=None, smooth=True, closed=True):
    for i in range(0 if closed else 1, len(a)):
        sheet(part, [a[i-1], a[i], b[i], b[i-1]], mat, normal, uv, smooth)


def seq(a, b, n):
    return [a+(b-a)*i/n for i in range(n+1)]


def in_box(cx, cy, w, h):
    return cx-w/2, cx+w/2, cy-h/2, cy+h/2


def texture(rect, uv):
    x0, x1, y0, y1 = rect
    u0, v0, u1, v1 = uv
    return lambda x, y, z: (u0+(x-x0)*(u1-u0)/(x1-x0), v0+(y-y0)*(v1-v0)/(y1-y0))


class Cab:
    def __init__(self, part, bd, shape):
        self.part, self.bd, self.shape = part, bd, shape
        self.p = bd.P if shape != '209' else 'j9_'

    def point(self, x, y, d):
        bd = self.bd
        r = bd.corner_radius(y)
        edge = bd.HW if self.shape == '209' else bd.side_x(y)
        off = max(0., abs(x)-edge+r)
        sag = r-math.sqrt(max(0., r*r-off*off))
        return (x, y, bd.face_z(x, y)-sag+d)

    def box(self, mat, x0, x1, y0, y1, z0, z1, bevel=0.):
        self.part.box(self.p+mat, x0, x1, y0, y1, z0, z1, bevel=bevel, segments=1)

    def panel(self, mat, rect, d, uv=None, nx=6, ny=1):
        x0, x1, y0, y1 = rect
        coords = texture(rect, uv) if uv else None
        prev = None
        for y in seq(y0, y1, ny):
            row = [self.point(x, y, d) for x in seq(x0, x1, nx)]
            if prev:
                joint(self.part, prev, row, self.p+mat, uv=coords, closed=False)
            prev = row

    def pane(self, rect):
        """Bonded windscreen, outside face 6 mm ahead of the moulding.
        The inner surface is culled when observed from trackside.
        """
        x0, x1, y0, y1 = rect
        nx, ny = math.ceil((x1-x0)/.074), 7

        def border(o, d):
            a, b, c, e = x0-o, x1+o, y0-o, y1+o
            return [[self.point(x, c, d) for x in seq(a, b, nx)],
                    [self.point(b, y, d) for y in seq(c, e, ny)],
                    [self.point(x, e, d) for x in seq(b, a, nx)],
                    [self.point(a, y, d) for y in seq(e, c, ny)]]

        prev = border(.020, -.008)
        for delta, d, mat in ((.020, .008, 'black'), (.014, .015, 'frame'),
                              (-.006, .015, 'black'), (-.012, .009, 'black'),
                              (-.012, -.045, 'black'), (.01, -.072, 'under')):
            outer = border(delta, d)
            for i, (a, b) in enumerate(zip(prev, outer)):
                inside = [(0, 1, 0), (-1, 0, 0), (0, -1, 0), (1, 0, 0)][i]
                u, v, _ = inside
                facing = (-u, -v, 0) if delta == .020 else (u, v, 1)
                joint(self.part, a, b, self.p+mat, facing, smooth=False, closed=False)
            prev = outer

        for d, sign in ((.006, 1), (-.006, -1)):
            prev = None
            for y in seq(y0, y1, ny):
                row = [self.point(x, y, d) for x in seq(x0, x1, nx)]
                if prev:
                    joint(self.part, prev, row, self.p+'cab_glass', (0, 0, sign), closed=False)
                prev = row
        for i, (a, b) in enumerate(zip(border(0, .006), border(0, -.006))):
            facing = [(0, -1, 0), (1, 0, 0), (0, 1, 0), (-1, 0, 0)][i]
            joint(self.part, a, b, self.p+'cab_glass', facing, smooth=False, closed=False)

    def gasket(self):
        hw, lo, hi, rb, rt, fall = MASK[self.shape]

        def perimeter(inset, depth):
            # Resample the long edges so that the lip follows both the
            # front curvature and the sweep at its outer arrises.
            out = []
            for side, end, a, b, r, count in (
                (1, -1, -90, 0, rb, 10),
                (1, 1, 0, 90, rt, 34),
                (-1, 1, 90, 180, rt, 10),
                (-1, -1, 180, 270, rb, 34),
            ):
                for deg in seq(a, b, 7):
                    angle = math.radians(deg)
                    x = side*(hw-r) + (r-inset)*math.cos(angle)
                    y = (hi-r if end == 1 else lo+r) + (r-inset)*math.sin(angle)
                    out.append((x, y))
                u, v = out[-1]
                if end == -side:
                    t = hi-rt if end < 0 else lo+rb
                    out.extend((u, y) for y in seq(v, t, count)[1:-1])
                else:
                    out.extend((x, v) for x in seq(u, -u, count)[1:-1])
            return [self.point(x, y - fall*(x/hw)**2*min(1., max(0., (y-3.04)/.22)), depth)
                    for x, y in out]

        a = perimeter(-.004, -.008)
        for inset, depth, mat in ((.002, .008, 'frame'), (.010, .012, 'black'),
                                  (.022, .011, 'black'), (.027, -.004, 'black')):
            b = perimeter(inset, depth)
            joint(self.part, a, b, self.p+mat)
            a = b

    def insert(self, rect, slot, depth):
        """Textured detail from an unused portion of the front atlas."""
        u, v, a, b = self.bd.Body.FACE_UV
        x0, x1, y0, y1 = slot
        self.panel('face', rect, depth, ((x0-u)/(v-u), (y0-a)/(b-a),
                                        (x1-u)/(v-u), (y1-a)/(b-a)))

    def cabin(self):
        part, shape, p, box = self.part, self.shape, self.p, self.box
        high = shape == 'kinkou'
        sill, crown = LIGHTS[shape][-1][2:]
        wide = shape in ('low', 'kinkou')
        left, right = -1.307, 1.307
        back = 7.39 if high else 8.13 if shape == '209' else 7.88
        # Partition with a sliding passage door and smoked lights.
        # Opaque beyond the cabin. The finite three-car model has no saloon.
        box('cab_panel', left-.032, right+.032, 1.58, 3.197, back-.032, back)
        box('black', left-.032, right+.032, 3.171, 3.20, back, 9.703)
        box('under', left-.032, right+.032, 1.96, 2.01, back, 9.68)
        for side in (-1, 1):
            scale = 1.34 if wide else 1.288
            box('under', *sorted((side*scale, side*(scale+.040))), 1.7, 3.18, back, 9.602)
            box('cab_panel', *sorted((side*scale, side*(scale-.020))), 1.94, 3.14, back, 9.440)
            z = 8.79 if high else 9.16 if shape == '209' else 8.745
            box('frame', *sorted((side*scale, side*(scale-.054))), 2.07, 2.87, z-.235, z+.235, .009)
            box('black', *sorted((side*scale, side*(scale-.062))), 2.11, 2.83, z-.201, z+.201, .008)
            for dz in (-.31, .328):
                box('chrome', *sorted((side*scale, side*(scale-.058))), 2.03, 2.95, z+dz, z+dz+.014)
        door = -.70 if shape == 'tozai' else -.49
        box('frame', door-.335, door+.335, 1.95, 3.072, back, back+.035, .008)
        box('cab_panel', door-.306, door+.306, 2.002, 3.056, back+.034, back+.055)
        for start, stop in ((left+.044, door-.359), (door-.248, door+.248), (door+.38, right-.050)):
            z = back+(.055 if start == door-.248 else 0.)
            box('frame', start, stop, 2.155, 2.994, z, z+.022, .010)
            box('black', start+.026, stop-.026, 2.181, 2.968, z+.019, z+.035, .007)
            if stop-start > .68:
                box('under', start+.071, stop-.038, 2.214, 2.918, z+.034, z+.043)
                for frac in (.32, .64):
                    x = start+frac*(stop-start)
                    box('frame', x, x+.014, 2.212, 2.921, z+.042, z+.051)
        for delta in (-.301, .287):
            box('sill', door+delta, door+delta+.010, 2.027, 3.03, back+.056, back+.067)
        part.cylinder(p+'chrome', (door+.266, 2.257, back+.104), .009, .305, axis='y', segments=8)
        for y in (2.108, 2.406):
            box('jamb', door+.254, door+.278, y-.010, y+.010, back+.051, back+.114)

        # Driver's seat, headrest and armrests behind the console.
        z = 8.44 if high else 8.69
        box('under', .405, .871, 2.035, 2.591, z-.195, z-.04, .055)
        box('black', .429, .842, 2.073, 2.559, z-.056, z+.008, .02)
        box('frame', .491, .788, 2.575, 2.693, z-.151, z-.016, .039)
        for x in (.357, .914):
            box('black', x-.023, x+.023, 2.116, 2.169, z-.027, z+.345, .016)
        # Dashboard, binnacle, desk cover, handles and passenger side shelf.
        z = 9.227
        h = sill+(.081 if high else .118)
        box('under', -1.255, 1.255, 2.015, sill-.032, z-.25, 9.632, .015)
        box('black', -1.256, 1.256, sill-.040, sill-.018, 9.375, 9.656, .009)
        box('frame', -.116, 1.163, sill-.04, h, z-.194, z+.214, .032)
        box('black', -.139, 1.183, h-.029, h+.023, z-.216, z+.231, .017)
        for x0, x1, rise in ((.020, .426, .027), (.436, .914, .048), (.920, 1.090, .022)):
            box('under', x0, x1, h+.012, h+rise, z-.055, z+.154, .006)
        for x in (.145, .956):
            part.cylinder(p+'jamb', (x, h+.047, z-.081), .011, .091, axis='y', segments=8)
            part.cylinder(p+'black', (x, h+.091, z-.081), .022, .121, axis='x', segments=10)
        for x in (-.392, -.209):
            box('black', x-.063, x+.063, sill-.029, sill+.071, z+.022, z+.256, .012)
            box('frame', x-.05, x+.05, sill+.062, sill+.091, z+.156, z+.223, .008)
        # Two roller blinds and the dark tint running up into the header.
        bottom = crown - (.226 if high else .161 if shape == 'tozai' else .335)
        for x0, x1 in ((-.424, .380), (.386, 1.182)):
            box('cab_panel', x0, x1, bottom, crown+.006, 9.416, 9.422)
            part.cylinder(p+'sill', ((x0+x1)/2, bottom, 9.42), .009, x1-x0, axis='x', segments=8)
            part.cylinder(p+'frame', ((x0+x1)/2, crown-.02, 9.42), .025, x1-x0, axis='x', segments=8)
            for x in (x0, x1-.018):
                box('black', x, x+.018, crown-.044, 3.18, 9.390, 9.451)
        for x0, x1, _, y in LIGHTS[shape]:
            self.insert((x0, x1, y-.08, y+.004), TINT, -.026)
        # Set number carried on a small card, below the tint. The door
        # glass of the 800 series carries the white characters near its foot.
        tag = self.bd.SET_PLATE
        x, y, w, h = tag
        self.panel('black', in_box(x, y, w+.012, h+.016), -.056)
        self.insert(in_box(*tag), CARD, -.053)
        if shape == 'tozai':
            x0, x1 = LIGHTS[shape][0][:2]
            box('cab_panel', x0-.006, x1+.015, 2.86, 3.037, 9.424, 9.435)
            box('black', -.555, -.494, 1.953, 3.192, 9.486, 9.662, .014)
        for x in (-1.234, 1.234):
            box('black', x-.021, x+.021, sill-.03, crown+.010, 9.572, 9.614)

    def front(self):
        self.gasket()
        for rect in LIGHTS[self.shape]:
            self.pane(rect)
        self.cabin()
